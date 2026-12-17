import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { generateRequestSchema, storyboardSchema } from "@/lib/validators";
import { normalizeStoryboardDuration } from "@/lib/storyboard-normalizer";
import { isAccessCodeConfigured, isGroqApiKeyConfigured } from "@/lib/security";
import { resolveGroqModel, supportsStrictStructuredOutputs } from "@/lib/groq-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Leave headroom above the 45-second upstream Groq timeout on Vercel Functions.
export const maxDuration = 60;

const MAX_REQUEST_BYTES = 16 * 1024;
const GROQ_TIMEOUT_MS = 45_000;
const MAX_COMPLETION_TOKENS = 8_000;

const storyboardJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: { type: "string" },
    logline: { type: "string" },
    durationSeconds: { type: "integer" },
    characters: { type: "array", items: { type: "string", enum: ["vector", "raze"] } },
    scenes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          durationFrames: { type: "integer" },
          summary: { type: "string" },
          beats: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                id: { type: "string" },
                startFrame: { type: "integer" },
                endFrame: { type: "integer" },
                actor: { type: "string", enum: ["vector", "raze", "both"] },
                action: { type: "string" },
                move: { type: "string" },
                target: { type: "string" },
                effect: { type: "string" },
                impact: { type: "integer" }
              },
              required: ["id", "startFrame", "endFrame", "actor", "action", "move", "target", "effect", "impact"]
            }
          }
        },
        required: ["id", "title", "durationFrames", "summary", "beats"]
      }
    }
  },
  required: ["title", "logline", "durationSeconds", "characters", "scenes"]
} as const;

const SYSTEM_PROMPT = `You are STICKFORGE AI, a professional 2D stick-figure animation director and fight choreographer.
Create original stick-figure action scenes inspired by the broad craft of frame-by-frame 2D action animation: readable silhouettes, clever staging, rapid combat, physical follow-through, environmental interaction and precise timing. Do not copy existing characters, scenes, signatures, or copyrighted assets.

The two supplied original characters are fixed:
- VECTOR: slim athletic black stick figure, cyan V-shaped chest core and cyan wrist/ankle accents. Speed, precision, dodging, parries and efficient counters.
- RAZE: broader black stick figure, red-orange chest core and red-orange angular accents. Heavy strikes, pressure, destructive attacks and aggressive momentum.

Output a storyboard that an animation engine can execute. It is NOT a prose-only screenplay. Each beat must describe one visible action with concrete movement, target, effect and impact intensity. Keep the fighters spatially consistent. Every attack must have a reaction or an explicit miss/block. Avoid teleporting unless the movement is explicitly a dash, and show a trail/afterimage. Keep anticipation very short, action fast, and playback at real-time speed. Never use slow motion or speed ramps.

Use 24 FPS. Create 3–6 scenes with 2–6 beats per scene. The sum of all scene durations must equal the requested project duration in frames. Each beat's startFrame and endFrame must be inside its scene duration, startFrame must be less than endFrame, and beats should be ordered without impossible overlaps. Vary attacks: punches, kicks, parries, slides, aerial movement, weaponless clashes, knockback and environmental interaction. Do not force weapons into every scene. Avoid gore. Keep the action readable and filmable by a 2D rig.

Return only data matching the provided JSON Schema. Use characters exactly ["vector", "raze"].`;

type ReadJsonResult = { ok: true; value: unknown } | { ok: false; status: number; error: string };

async function readLimitedJson(request: Request): Promise<ReadJsonResult> {
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader) {
    const declaredLength = Number(lengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
      return { ok: false, status: 413, error: "Request body is too large." };
    }
  }
  if (!request.body) return { ok: false, status: 400, error: "Request body is required." };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_REQUEST_BYTES) {
        await reader.cancel();
        return { ok: false, status: 413, error: "Request body is too large." };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "Unable to read the request body." };
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { ok: true, value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown };
  } catch {
    return { ok: false, status: 400, error: "Request body must be valid UTF-8 JSON." };
  }
}

function hasValidAccessCode(expected: string, provided: string): boolean {
  if (provided.length > 512) return false;
  const expectedBuffer = Buffer.from(expected, "utf8");
  const providedBuffer = Buffer.from(provided, "utf8");
  return expectedBuffer.length === providedBuffer.length && timingSafeEqual(expectedBuffer, providedBuffer);
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415, headers: { "Cache-Control": "no-store" } });
  }

  const isProduction = process.env.NODE_ENV === "production";
  const expectedAccessCode = process.env.STICKFORGE_ACCESS_CODE;

  // A public production deployment must not expose an unmetered Groq endpoint.
  if (isProduction && !isAccessCodeConfigured(expectedAccessCode)) {
    return NextResponse.json(
      { error: "Server security is not configured. Set STICKFORGE_ACCESS_CODE to a non-placeholder random value of at least 16 characters." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (isAccessCodeConfigured(expectedAccessCode) && !hasValidAccessCode(expectedAccessCode, request.headers.get("x-studio-access-code") ?? "")) {
    return NextResponse.json({ error: "Studio access code is missing or incorrect." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!isGroqApiKeyConfigured(apiKey)) {
    return NextResponse.json(
      { error: "Groq is not configured. Add GROQ_API_KEY to .env.local or Vercel Environment Variables." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const requestBody = await readLimitedJson(request);
  if (!requestBody.ok) {
    return NextResponse.json({ error: requestBody.error }, { status: requestBody.status, headers: { "Cache-Control": "no-store" } });
  }

  const parsed = generateRequestSchema.safeParse(requestBody.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { idea, durationSeconds, intensity, model } = parsed.data;
  const selectedModel = resolveGroqModel(model, process.env.GROQ_MODEL);
  const strictStructuredOutput = supportsStrictStructuredOutputs(selectedModel);
  const userPrompt = `Create a production-ready stickman fight storyboard from this brief:\n\n${idea}\n\nRequested total duration: exactly ${durationSeconds} seconds (${durationSeconds * 24} frames at 24 FPS).\nCombat intensity: ${intensity === "extreme" ? "EXTREME / very fast" : "HIGH / fast"}.\nRequired playback: 24 FPS, real-time only, no slow motion.\nCreate 3–6 scenes whose durationFrames sum exactly to ${durationSeconds * 24}. Give every scene 2–6 beats. Make each scene visually distinct and ensure the final scene has a decisive ending or a clear cliffhanger.`;

  try {
    const groqResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: selectedModel,
        temperature: 0.7,
        max_completion_tokens: MAX_COMPLETION_TOKENS,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt }
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "stickforge_storyboard",
            strict: strictStructuredOutput,
            schema: storyboardJsonSchema
          }
        }
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(GROQ_TIMEOUT_MS)
    });

    const payload: unknown = await groqResponse.json().catch(() => null);
    if (!groqResponse.ok) {
      const providerMessage = typeof payload === "object" && payload !== null
        ? (payload as { error?: { message?: unknown } }).error?.message
        : undefined;
      console.error("Groq request failed:", groqResponse.status, typeof providerMessage === "string" ? providerMessage.slice(0, 300) : "Unknown provider error");
      const status = groqResponse.status === 429 ? 429 : 502;
      return NextResponse.json(
        { error: groqResponse.status === 429 ? "Groq rate limit reached. Wait briefly and try again." : "Groq could not generate the storyboard. Verify the selected model and API account, then try again." },
        { status, headers: { "Cache-Control": "no-store" } }
      );
    }

    const content = typeof payload === "object" && payload !== null
      ? (payload as { choices?: Array<{ message?: { content?: unknown } }> }).choices?.[0]?.message?.content
      : undefined;
    if (typeof content !== "string" || !content.trim()) {
      return NextResponse.json({ error: "Groq returned an empty storyboard. Try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }

    let decoded: unknown;
    try {
      decoded = JSON.parse(content);
    } catch {
      console.error("Groq returned non-JSON content.");
      return NextResponse.json({ error: "The AI response could not be parsed. Try generating again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }

    const validated = storyboardSchema.safeParse(decoded);
    if (!validated.success) {
      console.error("Storyboard validation failed:", validated.error.issues.slice(0, 5));
      return NextResponse.json({ error: "The AI storyboard did not pass validation. Generate again or simplify the idea." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }

    const storyboard = normalizeStoryboardDuration(validated.data, durationSeconds);
    return NextResponse.json({ storyboard, model: selectedModel }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return NextResponse.json({ error: "Groq took too long to respond. Try a shorter idea or select a faster model." }, { status: 504, headers: { "Cache-Control": "no-store" } });
    }
    console.error("Unexpected generation error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Unable to reach Groq. Check the server connection and try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
