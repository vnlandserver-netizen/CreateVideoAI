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
                actor: { type: "string", enum: ["vector", "raze"] },
                action: { type: "string" },
                move: { type: "string" },
                target: { type: "string" },
                effect: { type: "string" },
                impact: { type: "integer" },
                actionType: { type: "string", enum: ["attack", "defense", "movement", "reaction", "clash", "stance", "environment"] },
                targetActor: { type: "string", enum: ["vector", "raze", "none"] },
                reaction: { type: "string", enum: ["none", "block", "dodge", "recoil", "heavy-recoil", "launch", "stagger", "counter"] },
                trajectory: { type: "string", enum: ["direct", "arc", "sweep", "dash", "backstep", "jump", "fall", "stationary"] },
                contactRatio: { type: "number" },
                vfx: { type: "array", items: { type: "string", enum: ["speed-trail", "afterimage", "impact-burst", "block-sparks", "shockwave", "dust", "energy-aura", "slash-trail"] } },
                sound: { type: "string", enum: ["none", "whoosh", "punch", "kick", "block", "energy", "explosion", "footstep"] },
                actorPose: {
                  type: "object", additionalProperties: false,
                  properties: {
                    rootX: { type: "number" }, rootY: { type: "number" }, rootRotation: { type: "number" },
                    headRotation: { type: "number" }, torsoRotation: { type: "number" },
                    leftUpperArm: { type: "number" }, leftForearm: { type: "number" },
                    rightUpperArm: { type: "number" }, rightForearm: { type: "number" },
                    leftThigh: { type: "number" }, leftShin: { type: "number" },
                    rightThigh: { type: "number" }, rightShin: { type: "number" }
                  },
                  required: ["rootX", "rootY", "rootRotation", "headRotation", "torsoRotation", "leftUpperArm", "leftForearm", "rightUpperArm", "rightForearm", "leftThigh", "leftShin", "rightThigh", "rightShin"]
                },
                targetPose: {
                  type: "object", additionalProperties: false,
                  properties: {
                    rootX: { type: "number" }, rootY: { type: "number" }, rootRotation: { type: "number" },
                    headRotation: { type: "number" }, torsoRotation: { type: "number" },
                    leftUpperArm: { type: "number" }, leftForearm: { type: "number" },
                    rightUpperArm: { type: "number" }, rightForearm: { type: "number" },
                    leftThigh: { type: "number" }, leftShin: { type: "number" },
                    rightThigh: { type: "number" }, rightShin: { type: "number" }
                  },
                  required: ["rootX", "rootY", "rootRotation", "headRotation", "torsoRotation", "leftUpperArm", "leftForearm", "rightUpperArm", "rightForearm", "leftThigh", "leftShin", "rightThigh", "rightShin"]
                }
              },
              required: ["id", "startFrame", "endFrame", "actor", "action", "move", "target", "effect", "impact", "actionType", "targetActor", "reaction", "trajectory", "contactRatio", "vfx", "sound", "actorPose", "targetPose"]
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

Act as a small production team: story director, combat choreographer, pose director, continuity checker, and VFX/audio director. Output executable action data, not a prose-only screenplay.

Every beat MUST identify one primary actor (vector or raze), a targetActor (the other fighter for attacks, or none for non-interaction), and the target's reaction. Every beat must have one primary actor; never use actor=both in newly generated output. For a simultaneous clash, choose one primary actor and set actionType=clash with the opposing fighter as targetActor. For every successful attack, set actionType=attack or clash, targetActor to the opponent, and reaction to block, dodge, recoil, heavy-recoil, launch, stagger, or counter. If it misses, set reaction=dodge or none and explain the miss in target. A target must visibly respond at the contact moment; never leave the target standing in a neutral pose after a successful hit.

Use these choreography fields precisely:
- actorPose and targetPose: output a COMPLETE contact/action pose for both characters on every beat. Each object must contain all 13 numeric rig fields: rootX, rootY, rootRotation, headRotation, torsoRotation, leftUpperArm, leftForearm, rightUpperArm, rightForearm, leftThigh, leftShin, rightThigh, rightShin. Stage coordinates use a 960×540 canvas with floor at y=416. Keep rootX in 80–880 and rootY in 250–460. Angle limits: rootRotation ±65, headRotation/torsoRotation ±90, arm joints ±160, leg joints ±150 degrees. VECTOR normally starts near x=315 and RAZE near x=665. Preserve position continuity between consecutive beats; do not teleport. On a successful hit, targetPose must visibly show the specified reaction (e.g. recoil, block, dodge, launch). For a non-interacting target, keep its pose near the previous stance. These are actual rig values consumed by the engine, not descriptive labels.
- actionType: attack, defense, movement, reaction, clash, stance, or environment.
- trajectory: direct, arc, sweep, dash, backstep, jump, fall, or stationary.
- contactRatio: a decimal between 0.35 and 0.85 representing the contact point within the beat interval. Use about 0.68 for a normal strike, 0.55 for a fast dash hit, and 0.78 for a delayed heavy kick.
- vfx: choose one or more exact cues from speed-trail, afterimage, impact-burst, block-sparks, shockwave, dust, energy-aura, slash-trail. Use [] if none.
- sound: choose none, whoosh, punch, kick, block, energy, explosion, or footstep.

Each beat must be one visible action with concrete movement, target, effect, reaction, and impact intensity. Use short action windows and fast spacing. Keep fighter positions consistent: VECTOR begins left, RAZE begins right; dash is explicit movement, never unexplained teleportation. Each attack beat should usually occupy 8–20 frames, a short defense or dodge 6–16 frames, and a stance/transition 8–18 frames. Do not create long idle beats. Show attacker preparation briefly, attack, contact, target reaction and recovery. Vary attacks: punches, kicks, parries, slides, aerial movement, weaponless clashes, knockback and environmental interaction. Do not force weapons into every scene. Avoid gore. Keep action readable and filmable by the 2D rig.

Use 24 FPS. Create 3–6 scenes with 2–6 beats per scene. Use only actor=vector or actor=raze in new generated output. For a simultaneous clash, choose the primary fighter and set the opponent as targetActor; never use actor=both. The sum of all scene durations must equal the requested project duration in frames. Each beat's startFrame and endFrame must be inside its scene duration, startFrame must be less than endFrame, and beats should be ordered without impossible overlaps. Use characters exactly ["vector", "raze"]. Keep anticipation very short, action fast, and playback at real-time speed. Never use slow motion or speed ramps.

Return only data matching the provided JSON Schema.`;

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
