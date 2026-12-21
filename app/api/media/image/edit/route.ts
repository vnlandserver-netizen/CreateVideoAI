import { NextResponse } from "next/server";
import { z } from "zod";
import { readBoundedResponseJson } from "@/lib/bounded-response";
import { authorizeMediaProvider, configuredOpenRouterModel, DEFAULT_OPENROUTER_IMAGE_MODEL, imageAspectRatio, openRouterImageModelSupportsBackground, readMediaJson, safeProviderError } from "@/lib/media-server";

export const runtime = "nodejs";
export const maxDuration = 60;

const schema = z.object({
  prompt: z.string().trim().min(8).max(5000),
  imageDataUrl: z.string().max(3_450_000),
  size: z.enum(["1024x1024", "1024x1536", "1536x1024", "auto"]).default("1536x1024"),
  quality: z.enum(["low", "medium", "high", "auto"]).default("high"),
  background: z.enum(["auto", "opaque", "transparent"]).default("opaque")
}).superRefine((value, context) => {
  if (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value.imageDataUrl)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["imageDataUrl"], message: "Reference image must be a PNG, JPEG or WebP data URL." });
  }
});

function extractImage(payload: unknown): { base64: string; mimeType: string } | null {
  if (!payload || typeof payload !== "object") return null;
  const item = (payload as { data?: Array<{ b64_json?: unknown; media_type?: unknown; mime_type?: unknown }> }).data?.[0];
  if (!item || typeof item.b64_json !== "string" || item.b64_json.length < 100) return null;
  const rawMime = typeof item.media_type === "string" ? item.media_type : typeof item.mime_type === "string" ? item.mime_type : "image/png";
  const mimeType = ["image/png", "image/jpeg", "image/webp"].includes(rawMime) ? rawMime : "image/png";
  return { base64: item.b64_json, mimeType };
}

export async function POST(request: Request) {
  const auth = authorizeMediaProvider(request, "OPENROUTER_API_KEY", "OpenRouter image editing");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  const body = await readMediaJson(request, 4 * 1024 * 1024);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: body.status, headers: { "Cache-Control": "no-store" } });
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid image edit request." }, { status: 400, headers: { "Cache-Control": "no-store" } });

  const model = configuredOpenRouterModel("OPENROUTER_IMAGE_MODEL", DEFAULT_OPENROUTER_IMAGE_MODEL);
  const supportsBackground = openRouterImageModelSupportsBackground(model);
  if (parsed.data.background === "transparent" && !supportsBackground) {
    return NextResponse.json({ error: "The selected OpenRouter image model does not support native transparent backgrounds. Set OPENROUTER_IMAGE_MODEL=google/gemini-nano-banana-3 or choose an opaque background." }, { status: 422, headers: { "Cache-Control": "no-store" } });
  }
  const match = parsed.data.imageDataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return NextResponse.json({ error: "Reference image data is invalid." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.byteLength < 128 || bytes.byteLength > 2_600_000) return NextResponse.json({ error: "Reference image must be between 128 bytes and 2.6 MiB for Vercel compatibility." }, { status: 413, headers: { "Cache-Control": "no-store" } });

  const prompt = `${parsed.data.prompt}\n\nPreserve the reference subject's identity, silhouette, proportions and established palette unless the edit explicitly changes them. Keep lighting, perspective and object continuity coherent. Do not imitate copyrighted characters, logos or distinctive scenes.`;
  const size = parsed.data.size === "auto" ? "1536x1024" : parsed.data.size;
  try {
    const response = await fetch("https://openrouter.ai/api/v1/images", {
      method: "POST",
      headers: { Authorization: `Bearer ${auth.apiKey}`, "Content-Type": "application/json", "X-Title": "STICKFORGE AI" },
      body: JSON.stringify({
        model,
        prompt,
        resolution: parsed.data.quality === "low" ? "1K" : parsed.data.quality === "high" ? "2K" : "1K",
        aspect_ratio: imageAspectRatio(size),
        ...(supportsBackground ? { background: parsed.data.background } : {}),
        n: 1,
        input_references: [{ type: "image_url", image_url: { url: parsed.data.imageDataUrl } }]
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(55_000)
    });
    const boundedPayload = await readBoundedResponseJson(response, 4_400_000);
    const payload = boundedPayload.ok ? boundedPayload.value : null;
    if (!response.ok) {
      const status = response.status === 429 ? 429 : response.status === 402 ? 402 : 502;
      return NextResponse.json({ error: safeProviderError(payload, `OpenRouter image editing failed (${response.status}). Check that your model supports input references.`) }, { status, headers: { "Cache-Control": "no-store" } });
    }
    if (!boundedPayload.ok) return NextResponse.json({ error: "OpenRouter returned an unreadable or oversized image-edit response. Try standard quality." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    const image = extractImage(payload);
    if (!image) return NextResponse.json({ error: "OpenRouter returned no edited image. Verify that OPENROUTER_IMAGE_MODEL supports input_references." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    if (parsed.data.background === "transparent" && image.mimeType !== "image/png") return NextResponse.json({ error: "Edited transparent output was not returned as PNG. Retry or choose an opaque background." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    if (image.base64.length > 3_900_000) return NextResponse.json({ error: "Edited image is too large for the safe media pipeline payload. Try a lower quality." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ imageDataUrl: `data:${image.mimeType};base64,${image.base64}`, model, size, mimeType: image.mimeType }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return NextResponse.json({ error: timeout ? "Image editing timed out. Try a shorter instruction." : "Unable to reach OpenRouter image editing." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
