import { NextResponse } from "next/server";
import { isAccessCodeConfigured, isGroqApiKeyConfigured } from "@/lib/security";
import { resolveGroqModel } from "@/lib/groq-config";
import { isMediaCredentialConfigured } from "@/lib/media-server";

export const dynamic = "force-dynamic";

function configuredModel(envName: "OPENROUTER_IMAGE_MODEL" | "OPENROUTER_VISION_MODEL", fallback: string): string {
  const value = process.env[envName]?.trim();
  return value && /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i.test(value) ? value : fallback;
}

export async function GET() {
  const production = process.env.NODE_ENV === "production";
  const accessCode = process.env.STICKFORGE_ACCESS_CODE;
  const accessCodeConfigured = isAccessCodeConfigured(accessCode);
  const model = resolveGroqModel(undefined, process.env.GROQ_MODEL);
  const openRouterConfigured = isMediaCredentialConfigured(process.env.OPENROUTER_API_KEY);

  return NextResponse.json({
    status: "ok",
    groqConfigured: isGroqApiKeyConfigured(process.env.GROQ_API_KEY),
    mediaProviders: {
      imageGeneration: openRouterConfigured,
      visualQualityAnalysis: openRouterConfigured,
      mediaAiProvider: "openrouter",
      imageModel: configuredModel("OPENROUTER_IMAGE_MODEL", "google/gemini-nano-banana-3"),
      visionModel: configuredModel("OPENROUTER_VISION_MODEL", "google/gemini-3.6-flash"),
      videoGeneration: isMediaCredentialConfigured(process.env.RUNWAYML_API_SECRET),
      foleyGeneration: isMediaCredentialConfigured(process.env.ELEVENLABS_API_KEY)
    },
    accessCodeRequired: production || accessCodeConfigured,
    accessCodeConfigured,
    securityConfigured: !production || accessCodeConfigured,
    model
  }, { headers: { "Cache-Control": "no-store" } });
}
