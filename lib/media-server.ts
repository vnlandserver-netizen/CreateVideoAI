import { isMediaApiKeyConfigured } from "@/lib/security";

export type MediaAuthorization = { ok: true; apiKey: string } | { ok: false; status: number; error: string };
export type MediaProviderEnv = "OPENROUTER_API_KEY" | "RUNWAYML_API_SECRET" | "ELEVENLABS_API_KEY";

export const DEFAULT_OPENROUTER_IMAGE_MODEL = "google/gemini-nano-banana-3";

export function openRouterImageModelSupportsBackground(model: string): boolean {
  return model === DEFAULT_OPENROUTER_IMAGE_MODEL;
}

export const isMediaCredentialConfigured = isMediaApiKeyConfigured;

const MEDIA_KEY_HEADERS: Record<MediaProviderEnv, string> = {
  OPENROUTER_API_KEY: "x-openrouter-api-key",
  RUNWAYML_API_SECRET: "x-runway-api-key",
  ELEVENLABS_API_KEY: "x-elevenlabs-api-key"
};

export function authorizeMediaProvider(request: Request, envName: MediaProviderEnv, provider: string): MediaAuthorization {
  // Keys must come from the current browser's Settings. Do not fall back to a
  // billable server environment key on a public deployment: that would let any
  // anonymous visitor consume the owner's provider quota.
  const provided = request.headers.get(MEDIA_KEY_HEADERS[envName])?.trim();
  if (provided && provided.length > 1024) return { ok: false, status: 400, error: `${provider} API key header is too large.` };
  const apiKey = provided;
  if (!isMediaCredentialConfigured(apiKey)) {
    return { ok: false, status: 401, error: `${provider} API key is missing. Add it in Settings.` };
  }
  return { ok: true, apiKey };
}

export async function readMediaJson(request: Request, maxBytes: number): Promise<{ ok: true; value: unknown } | { ok: false; status: number; error: string }> {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return { ok: false, status: 415, error: "Content-Type must be application/json." };
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    await request.body?.cancel("Request body is too large.").catch(() => undefined);
    return { ok: false, status: 413, error: "Request body is too large." };
  }
  if (!request.body) return { ok: false, status: 400, error: "Request body is required." };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("Request body is too large.").catch(() => undefined);
        return { ok: false, status: 413, error: "Request body is too large." };
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return { ok: false, status: 400, error: "Unable to read request body." };
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return { ok: true, value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown }; }
  catch { return { ok: false, status: 400, error: "Request body must be valid UTF-8 JSON." }; }
}

export function safeProviderError(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const raw = (payload as { error?: unknown }).error;
  if (typeof raw === "string") return raw.slice(0, 300);
  if (raw && typeof raw === "object" && typeof (raw as { message?: unknown }).message === "string") {
    return ((raw as { message: string }).message).slice(0, 300);
  }
  return fallback;
}

export function imageAspectRatio(size: "1024x1024" | "1024x1536" | "1536x1024"): "1:1" | "2:3" | "3:2" {
  if (size === "1024x1024") return "1:1";
  return size === "1024x1536" ? "2:3" : "3:2";
}

export function configuredOpenRouterModel(modelSetting: "OPENROUTER_IMAGE_MODEL" | "OPENROUTER_VISION_MODEL", fallback: string): string {
  const value = process.env[modelSetting]?.trim();
  return value && /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i.test(value) ? value : fallback;
}
