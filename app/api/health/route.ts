import { NextResponse } from "next/server";
import { isAccessCodeConfigured, isGroqApiKeyConfigured } from "@/lib/security";
import { resolveGroqModel } from "@/lib/groq-config";

export const dynamic = "force-dynamic";


export async function GET() {
  const production = process.env.NODE_ENV === "production";
  const accessCode = process.env.STICKFORGE_ACCESS_CODE;
  const accessCodeConfigured = isAccessCodeConfigured(accessCode);
  const model = resolveGroqModel(undefined, process.env.GROQ_MODEL);

  return NextResponse.json({
    status: "ok",
    groqConfigured: isGroqApiKeyConfigured(process.env.GROQ_API_KEY),
    accessCodeRequired: production || accessCodeConfigured,
    accessCodeConfigured,
    securityConfigured: !production || accessCodeConfigured,
    model
  }, { headers: { "Cache-Control": "no-store" } });
}
