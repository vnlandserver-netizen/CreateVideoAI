import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeMediaProvider, readMediaJson, safeProviderError } from "@/lib/media-server";

export const runtime = "nodejs";
export const maxDuration = 60;

const schema = z.object({
  prompt: z.string().trim().min(8).max(450),
  duration: z.number().min(0.5).max(12).default(2.5),
  loop: z.boolean().default(false),
  influence: z.number().min(0).max(1).default(0.65)
});

export async function POST(request: Request) {
  const auth = authorizeMediaProvider(request, "ELEVENLABS_API_KEY", "ElevenLabs Foley and sound effects");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  const body = await readMediaJson(request, 16 * 1024);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: body.status, headers: { "Cache-Control": "no-store" } });
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid sound request." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    const response = await fetch("https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128", {
      method: "POST",
      headers: { "xi-api-key": auth.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ text: parsed.data.prompt, duration_seconds: parsed.data.duration, loop: parsed.data.loop, prompt_influence: parsed.data.influence, model_id: "eleven_text_to_sound_v3" }),
      cache: "no-store",
      signal: AbortSignal.timeout(55_000)
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      return NextResponse.json({ error: safeProviderError(payload, `ElevenLabs sound generation failed (${response.status}).`) }, { status: response.status === 429 ? 429 : 502, headers: { "Cache-Control": "no-store" } });
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 128 || bytes.length > 3 * 1024 * 1024) return NextResponse.json({ error: "ElevenLabs returned empty audio or a file larger than the 3 MiB Vercel-safe limit." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    const audioBase64 = Buffer.from(bytes).toString("base64");
    return NextResponse.json({ audioDataUrl: `data:audio/mpeg;base64,${audioBase64}`, mimeType: "audio/mpeg", bytes: bytes.length }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return NextResponse.json({ error: timeout ? "Sound generation timed out. Try a shorter effect." : "Unable to reach ElevenLabs." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
