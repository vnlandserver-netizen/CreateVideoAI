import { NextResponse } from "next/server";
import { resolveGroqModel } from "@/lib/groq-config";
import { isGroqApiKeyConfigured } from "@/lib/security";

export const dynamic = "force-dynamic";

function configuredModel(envName: "OPENROUTER_IMAGE_MODEL" | "OPENROUTER_VISION_MODEL", fallback: string): string {
  const value = process.env[envName]?.trim();
  return value && /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i.test(value) ? value : fallback;
}

export async function GET() {
  return NextResponse.json({
    status: "ok",
    browserKeysRequired: true,
    mediaProviders: {
      imageGeneration: false,
      visualQualityAnalysis: false,
      mediaAiProvider: "openrouter",
      imageModel: configuredModel("OPENROUTER_IMAGE_MODEL", "google/gemini-nano-banana-3"),
      visionModel: configuredModel("OPENROUTER_VISION_MODEL", "google/gemini-3.6-flash"),
      videoGeneration: false,
      foleyGeneration: false
    },
    model: resolveGroqModel(undefined, process.env.GROQ_MODEL)
  }, { headers: { "Cache-Control": "no-store" } });
}

/** Verify a browser-entered Groq key without ever returning or persisting it. */
export async function POST(request: Request) {
  const apiKey = request.headers.get("x-groq-api-key")?.trim();
  if (!isGroqApiKeyConfigured(apiKey) || (apiKey?.length ?? 0) > 512) {
    return NextResponse.json({ valid: false, error: "Enter a valid Groq API key." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const response = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000)
    });
    // This endpoint needs only the status code; release the provider body without buffering it.
    await response.body?.cancel().catch(() => undefined);
    if (!response.ok) {
      return NextResponse.json({ valid: false, error: response.status === 401 ? "Groq rejected this API key." : response.status === 429 ? "Groq rate limit reached. Try again shortly." : "Groq could not verify the key right now." }, { status: response.status === 401 ? 401 : 502, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ valid: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ valid: false, error: "Could not reach Groq to verify the key." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
