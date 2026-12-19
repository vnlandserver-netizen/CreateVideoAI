import { timingSafeEqual } from "node:crypto";
import { isAccessCodeConfigured } from "@/lib/security";

export type MediaAuthorization = { ok: true; apiKey: string } | { ok: false; status: number; error: string };
export type MediaProviderEnv = "OPENROUTER_API_KEY" | "RUNWAYML_API_SECRET" | "ELEVENLABS_API_KEY";

export const DEFAULT_OPENROUTER_IMAGE_MODEL = "google/gemini-nano-banana-3";

export function openRouterImageModelSupportsBackground(model: string): boolean {
  return model === DEFAULT_OPENROUTER_IMAGE_MODEL;
}

export function isMediaCredentialConfigured(value: string | undefined): value is string {
  const key = value?.trim();
  return Boolean(key && !/(?:^|[_-])(?:replace|your|example|placeholder|todo|demo)(?:[_-]|$)/i.test(key));
}

export function authorizeMediaProvider(request: Request, envName: MediaProviderEnv, provider: string): MediaAuthorization {
  const expected = process.env.STICKFORGE_ACCESS_CODE;
  if (process.env.NODE_ENV === "production" && !isAccessCodeConfigured(expected)) {
    return { ok: false, status: 503, error: "Studio security is not configured. Set STICKFORGE_ACCESS_CODE before using media generation." };
  }
  if (isAccessCodeConfigured(expected)) {
    const provided = request.headers.get("x-studio-access-code") ?? "";
    if (provided.length > 512) return { ok: false, status: 401, error: "Studio access code is missing or incorrect." };
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(provided, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, status: 401, error: "Studio access code is missing or incorrect." };
  }
  const apiKey = process.env[envName]?.trim();
  if (!isMediaCredentialConfigured(apiKey)) {
    return { ok: false, status: 503, error: `${provider} is not configured. Add ${envName} to the server environment.` };
  }
  return { ok: true, apiKey };
}

export async function readMediaJson(request: Request, maxBytes: number): Promise<{ ok: true; value: unknown } | { ok: false; status: number; error: string }> {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return { ok: false, status: 415, error: "Content-Type must be application/json." };
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) return { ok: false, status: 413, error: "Request body is too large." };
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
        await reader.cancel();
        return { ok: false, status: 413, error: "Request body is too large." };
      }
      chunks.push(value);
    }
  } catch {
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

export function configuredOpenRouterModel(envName: "OPENROUTER_IMAGE_MODEL" | "OPENROUTER_VISION_MODEL", fallback: string): string {
  const value = process.env[envName]?.trim();
  return value && /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i.test(value) ? value : fallback;
}
