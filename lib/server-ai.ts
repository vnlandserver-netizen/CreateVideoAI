import { isGroqApiKeyConfigured } from "@/lib/security";
import { resolveGroqModel, type GroqModel } from "@/lib/groq-config";
import { readBoundedResponseJson } from "@/lib/bounded-response";

export type ServerAiSetup = { ok: true; apiKey: string; model: GroqModel } | { ok: false; status: number; error: string };

/**
 * Personal-use mode: the Groq key may be supplied by the current browser in a
 * request header. No shared server-side fallback is used, so a public deployment
 * cannot accidentally expose the owner's provider quota to anonymous visitors.
 * The key is never accepted in the JSON body or query string.
 */
export function authorizeStudioAi(request: Request, requestedModel?: string): ServerAiSetup {
  const provided = request.headers.get("x-groq-api-key")?.trim();
  if (provided && provided.length > 512) return { ok: false, status: 400, error: "Groq API key header is too large." };
  const apiKey = provided;
  if (!isGroqApiKeyConfigured(apiKey)) {
    return { ok: false, status: 401, error: "Groq API key is missing. Add it in Settings before using AI tools." };
  }
  return { ok: true, apiKey, model: resolveGroqModel(requestedModel, process.env.GROQ_MODEL) };
}

export async function readBoundedJson(request: Request, maxBytes: number): Promise<{ ok: true; value: unknown } | { ok: false; status: number; error: string }> {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return { ok: false, status: 415, error: "Content-Type must be application/json." };
  const length = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(length) && length > maxBytes) {
    await request.body?.cancel("Request body is too large.").catch(() => undefined);
    return { ok: false, status: 413, error: "Request body is too large." };
  }
  if (!request.body) return { ok: false, status: 400, error: "Request body is empty." };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel("Request body is too large.").catch(() => undefined); return { ok: false, status: 413, error: "Request body is too large." }; }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return { ok: false, status: 400, error: "Unable to read the request body." };
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return { ok: true, value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown }; }
  catch { return { ok: false, status: 400, error: "Request body must be valid UTF-8 JSON." }; }
}

export async function callGroqJson(apiKey: string, model: GroqModel, system: string, user: string, timeoutMs = 30_000, maxCompletionTokens = 5_000): Promise<unknown> {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, temperature: 0.35, max_completion_tokens: Math.max(256, Math.min(8_000, Math.floor(maxCompletionTokens))), messages: [{ role: "system", content: system }, { role: "user", content: user }], response_format: { type: "json_object" } }),
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs)
  });
  const boundedPayload = await readBoundedResponseJson(response, 1_500_000);
  const payload = boundedPayload.ok ? boundedPayload.value : null;
  if (!response.ok) {
    const providerMessage = typeof payload === "object" && payload !== null ? (payload as { error?: { message?: unknown } }).error?.message : undefined;
    console.error("Groq auxiliary call failed:", response.status, typeof providerMessage === "string" ? providerMessage.slice(0, 240) : "Unknown error");
    throw new Error(response.status === 429 ? "Groq rate limit reached. Try again shortly." : "Groq could not complete the AI task. Check the selected model and API account.");
  }
  if (!boundedPayload.ok) throw new Error(boundedPayload.reason === "too-large" ? "Groq returned an oversized response." : "Groq returned an unreadable response.");
  const firstChoice = typeof payload === "object" && payload !== null
    ? (payload as { choices?: Array<{ finish_reason?: unknown; message?: { content?: unknown } }> }).choices?.[0]
    : undefined;
  if (firstChoice?.finish_reason === "length") throw new Error("Groq reached the response token limit. Shorten the scene or reduce the requested detail, then try again.");
  const content = firstChoice?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new Error("Groq returned an empty response.");
  try { return JSON.parse(content) as unknown; } catch { throw new Error("Groq returned invalid JSON. Try again."); }
}
