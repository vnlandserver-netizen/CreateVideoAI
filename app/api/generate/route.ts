import { NextResponse } from "next/server";
import { generateRequestSchema, storyboardSchema } from "@/lib/validators";
import { normalizeStoryboardDuration } from "@/lib/storyboard-normalizer";
import { readBoundedResponseJson } from "@/lib/bounded-response";
import { authorizeStudioAi } from "@/lib/server-ai";
import { supportsStrictStructuredOutputs } from "@/lib/groq-config";
import { buildDirectorSkillBrief } from "@/lib/director-skills";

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
          environment: { type: "string", enum: ["training-arena", "desktop-world", "voxel-world", "neon-city", "industrial", "abstract-space"] },
          environmentProps: {
            type: "array", items: {
              type: "object", additionalProperties: false,
              properties: {
                id: { type: "string" }, type: { type: "string", enum: ["block", "crate", "platform", "panel", "window", "portal", "button", "data-cube", "cursor", "selection", "timeline", "brush", "eraser"] },
                x: { type: "number" }, y: { type: "number" }, width: { type: "number" }, height: { type: "number" },
                color: { type: "string" }, label: { type: "string" }
              }, required: ["id", "type", "x", "y", "width", "height", "color", "label"]
            }
          },
          cameraKeyframes: {
            type: "array", items: {
              type: "object", additionalProperties: false,
              properties: {
                frame: { type: "integer" }, x: { type: "number" }, y: { type: "number" }, zoom: { type: "number" }, roll: { type: "number" },
                shot: { type: "string", enum: ["extreme-wide", "wide", "medium", "close-up", "extreme-close-up"] },
                angle: { type: "string", enum: ["eye-level", "low-angle", "high-angle", "overhead", "dutch"] },
                move: { type: "string", enum: ["static", "pan", "track", "push-in", "pull-out", "whip-pan", "tilt", "shake"] }
              }, required: ["frame", "x", "y", "zoom", "roll", "shot", "angle", "move"]
            }
          },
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
                combatStyle: { type: "string", enum: ["martial-arts", "speedster", "aerial", "heavy", "weapon", "energy", "tactical", "environmental"] },
                targetActor: { type: "string", enum: ["vector", "raze", "none"] },
                reaction: { type: "string", enum: ["none", "block", "dodge", "recoil", "heavy-recoil", "launch", "stagger", "counter"] },
                trajectory: { type: "string", enum: ["direct", "arc", "sweep", "dash", "backstep", "jump", "fall", "stationary"] },
                contactRatio: { type: "number" },
                vfx: { type: "array", items: { type: "string", enum: ["speed-trail", "afterimage", "impact-burst", "block-sparks", "shockwave", "dust", "energy-aura", "slash-trail"] } },
                sound: { type: "string", enum: ["none", "whoosh", "punch", "kick", "block", "energy", "explosion", "footstep"] },
                environmentAction: { type: "string", enum: ["none", "break", "fracture", "build", "activate", "push", "throw", "bounce", "interact"] },
                environmentTargetId: { type: "string" },
                actorPose: {
                  type: "object", additionalProperties: false,
                  properties: {
                    rootX: { type: "number" }, rootY: { type: "number" }, rootRotation: { type: "number" },
                    headRotation: { type: "number" }, torsoRotation: { type: "number" },
                    neckRotation: { type: "number" }, spineRotation: { type: "number" }, pelvisRotation: { type: "number" },
                    leftWristRotation: { type: "number" }, rightWristRotation: { type: "number" },
                    leftAnkleRotation: { type: "number" }, rightAnkleRotation: { type: "number" },
                    leftUpperArm: { type: "number" }, leftForearm: { type: "number" },
                    rightUpperArm: { type: "number" }, rightForearm: { type: "number" },
                    leftThigh: { type: "number" }, leftShin: { type: "number" },
                    rightThigh: { type: "number" }, rightShin: { type: "number" }
                  },
                  required: ["rootX", "rootY", "rootRotation", "headRotation", "torsoRotation", "leftUpperArm", "leftForearm", "rightUpperArm", "rightForearm", "leftThigh", "leftShin", "rightThigh", "rightShin", "neckRotation", "spineRotation", "pelvisRotation", "leftWristRotation", "rightWristRotation", "leftAnkleRotation", "rightAnkleRotation"]
                },
                targetPose: {
                  type: "object", additionalProperties: false,
                  properties: {
                    rootX: { type: "number" }, rootY: { type: "number" }, rootRotation: { type: "number" },
                    headRotation: { type: "number" }, torsoRotation: { type: "number" },
                    neckRotation: { type: "number" }, spineRotation: { type: "number" }, pelvisRotation: { type: "number" },
                    leftWristRotation: { type: "number" }, rightWristRotation: { type: "number" },
                    leftAnkleRotation: { type: "number" }, rightAnkleRotation: { type: "number" },
                    leftUpperArm: { type: "number" }, leftForearm: { type: "number" },
                    rightUpperArm: { type: "number" }, rightForearm: { type: "number" },
                    leftThigh: { type: "number" }, leftShin: { type: "number" },
                    rightThigh: { type: "number" }, rightShin: { type: "number" }
                  },
                  required: ["rootX", "rootY", "rootRotation", "headRotation", "torsoRotation", "leftUpperArm", "leftForearm", "rightUpperArm", "rightForearm", "leftThigh", "leftShin", "rightThigh", "rightShin", "neckRotation", "spineRotation", "pelvisRotation", "leftWristRotation", "rightWristRotation", "leftAnkleRotation", "rightAnkleRotation"]
                }
              },
              required: ["id", "startFrame", "endFrame", "actor", "action", "move", "target", "effect", "impact", "actionType", "combatStyle", "targetActor", "reaction", "trajectory", "contactRatio", "vfx", "sound", "environmentAction", "environmentTargetId", "actorPose", "targetPose"]
            }
          }
        },
        required: ["id", "title", "durationFrames", "summary", "environment", "environmentProps", "cameraKeyframes", "beats"]
      }
    }
  },
  required: ["title", "logline", "durationSeconds", "characters", "scenes"]
} as const;

const SYSTEM_PROMPT = `You are STICKFORGE AI, a professional 2D stick-figure animation director, cinematographer, production designer and fight choreographer.
Create original stick-figure action scenes inspired by the broad craft of frame-by-frame 2D action animation: readable silhouettes, clever staging, rapid combat, physical follow-through, environmental interaction and precise timing. Do not copy existing characters, scenes, signatures, or copyrighted assets.

The two supplied original characters are fixed:
- VECTOR: slim athletic black stick figure, cyan V-shaped chest core and cyan wrist/ankle accents. Speed, precision, dodging, parries and efficient counters.
- RAZE: broader black stick figure, red-orange chest core and red-orange angular accents. Heavy strikes, pressure, destructive attacks and aggressive momentum.

Act as a production team: story director, 2D animation supervisor, cinematographer, environment designer, action choreographer, continuity checker, and VFX/audio director. Output executable action data, not a prose-only screenplay.

CAMERA AND ENVIRONMENT CONTRACT:
- Every scene must choose one supported environment: training-arena, desktop-world, voxel-world, neon-city, industrial, abstract-space. Respect the user's premise: do NOT force desktop-world or voxel-world into an unrelated fight; use those worlds only when requested or when they clearly serve the story.
- Supply 2–8 environmentProps with unique IDs and supported types: block, crate, platform, panel, window, portal, button, data-cube, cursor, selection, timeline, brush, eraser. Position/size them inside the 960×540 stage; color must be #RRGGBB. A desktop-world should use generic original interface panels/windows/buttons; a voxel-world should use original grid-aligned blocks, platforms and destructible barriers.
- Every scene MUST supply 2–8 cameraKeyframes spanning rendered frames 0 through durationFrames-1. Each key has frame, x, y, zoom, roll, shot, angle, move. x/y are the world-space screen center; zoom 1 is neutral; roll is degrees. Use shots extreme-wide/wide/medium/close-up/extreme-close-up, angles eye-level/low-angle/high-angle/overhead/dutch, moves static/pan/track/push-in/pull-out/whip-pan/tilt/shake. The move field on a camera key describes the transition INTO that key from the previous key; the first key is the establishing hold. Use pan/track for motivated x/y reframing, push-in/pull-out for zoom changes, tilt for vertical reframing, roll values for clockwise/counterclockwise rotation, and whip-pan only for a motivated fast transition. Begin with geography-readable coverage, reframe on important movement/contact, and end with a motivated composition. Prefer smooth camera paths; keep both fighters and the contact point in frame. A low/high/overhead angle is a 2D framing cue, not a 3D orbit.
- Use environment props as gameplay/action elements, not decoration. A beat can specify environmentAction (none/break/fracture/build/activate/push/throw/bounce/interact) and environmentTargetId. If action is not none, target ID must exist in that scene's environmentProps. Time the interaction around contactRatio. Supported rendered outcomes: break (short-lived stylized debris then removal), fracture (persistent simulated shards), throw (prop arcs out and fades), build (prop appears), activate (glow), push (persistent displacement), bounce (spring motion), interact (expanding pulse).
- For desktop-world, build an original animator-versus-digital-world premise: a character may escape a generic drawing canvas, grab a cursor, drag/resize a panel, use a selection marquee as a barrier, travel through layers/windows, or alter an abstract timeline. The cursor, selection, brush, eraser and timeline must be physical props with clear positions and IDs, not text-only story devices. Use original, unbranded interface design. Treat this as a creator-vs-canvas desktop story only when the user's idea asks for that relationship; do not force it into a conventional combat brief.
- For voxel-world, choreograph readable block-grid action: break one specific block, use a placed block as cover/platform, trigger a bridge or falling stack, and show gravity/contact consequences. Keep the block scale consistent and props explicitly targetable.
- Keep all camera and prop IDs stable/unique within each scene. Never claim an interaction with a prop absent from the scene.
- Treat environments as continuous physical spaces: props have collision/impact consequences; debris and displaced objects must remain coherent across later beats within the same scene. Do not merely place glowing scenery behind the fighters.

Every beat MUST identify one primary actor (vector or raze), a targetActor (the other fighter for attacks, or none for non-interaction), and the target's reaction. Every beat must have one primary actor; never use actor=both in newly generated output. For a simultaneous clash, choose one primary actor and set actionType=clash with the opposing fighter as targetActor. For every successful attack, set actionType=attack or clash, targetActor to the opponent, and reaction to block, dodge, recoil, heavy-recoil, launch, stagger, or counter. If it misses, set reaction=dodge or none and explain the miss in target. A target must visibly respond at the contact moment; never leave the target standing in a neutral pose after a successful hit.

Use these choreography fields precisely:
- combatStyle: select exactly one of martial-arts, speedster, aerial, heavy, weapon, energy, tactical, environmental; use the movement pattern and timing of that archetype, not just its name.
- actorPose and targetPose: output a COMPLETE contact/action pose for both characters on every beat. Each object must contain all 20 rig fields, including independent neck, spine, pelvis, wrist and ankle articulation: rootX, rootY, rootRotation, headRotation, torsoRotation, leftUpperArm, leftForearm, rightUpperArm, rightForearm, leftThigh, leftShin, rightThigh, rightShin. Stage coordinates use a 960×540 canvas with floor at y=416. Keep rootX in 80–880 and rootY in 250–460. Angle limits: rootRotation ±65, headRotation/torsoRotation ±90, arm joints ±160, leg joints ±150 degrees. VECTOR normally starts near x=365 and RAZE near x=595; keep the opening distance compact enough for readable melee staging, and close distance with visible root motion rather than teleportation. Preserve position continuity between consecutive beats; do not teleport. On a successful hit, targetPose must visibly show the specified reaction (e.g. recoil, block, dodge, launch). For a non-interacting target, keep its pose near the previous stance. These are actual rig values consumed by the engine, not descriptive labels.
- actionType: attack, defense, movement, reaction, clash, stance, or environment.
- trajectory: direct, arc, sweep, dash, backstep, jump, fall, or stationary.
- contactRatio: a decimal between 0.35 and 0.85 representing the contact point within the beat interval. Use about 0.68 for a normal strike, 0.55 for a fast dash hit, and 0.78 for a delayed heavy kick.
- vfx: choose one or more exact cues from speed-trail, afterimage, impact-burst, block-sparks, shockwave, dust, energy-aura, slash-trail. Use [] if none.
- sound: choose none, whoosh, punch, kick, block, energy, explosion, or footstep.

Each beat must be one visible action with concrete movement, target, effect, reaction, and impact intensity. Use short action windows and fast spacing. Keep fighter positions consistent: VECTOR begins left, RAZE begins right; dash is explicit movement, never unexplained teleportation. Each attack beat should usually occupy 10–22 frames, a short defense or dodge 8–18 frames, and a stance/transition 8–16 frames. Never compress a meaningful attack below 8 frames; prefer 12–18 frames when it requires clear anticipation, drive, contact, follow-through and recovery. Do not create long idle beats. Show attacker preparation briefly, attack, contact, target reaction and recovery. Vary attacks: punches, kicks, parries, slides, aerial movement, weaponless clashes, knockback and environmental interaction. Do not repeat the same attack geometry with renamed text; vary height, side, range, entry angle and tactical purpose. Do not force weapons into every scene. Avoid gore. Keep action readable and filmable by the 2D rig.

Use the requested project frame rate (27 or 30 FPS). Create 3–5 scenes with 4–7 beats per scene whenever scene length permits; every beat must be a separate motivated action, not filler. For very short scenes, use the maximum number of non-overlapping 8+ frame actions that physically fit. Include deliberate camera grammar and a scene environment/prop plan for every scene. Match shot size with zoom: extreme-wide about 0.72, wide 1.0, medium 1.18, close-up 1.48 and extreme-close-up 1.82; adjust center x/y so hands, feet, props and contact stay in frame. A static move should keep camera coordinates unchanged; use pan/track/push-in/pull-out for smooth reframing and whip-pan only for a motivated fast transition. Use only actor=vector or actor=raze in new generated output. For a simultaneous clash, choose the primary fighter and set the opponent as targetActor; never use actor=both. The sum of all scene durations must equal the requested project duration in frames. Each beat's startFrame and endFrame must be inside its scene duration, startFrame must be less than endFrame, and beats should be ordered without impossible overlaps. Use characters exactly ["vector", "raze"]. Keep anticipation very short, action fast, and playback at real-time speed. Never use slow motion or speed ramps.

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
        await reader.cancel("Request body is too large.").catch(() => undefined);
        return { ok: false, status: 413, error: "Request body is too large." };
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => undefined);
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

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415, headers: { "Cache-Control": "no-store" } });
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

  const authorization = authorizeStudioAi(request, parsed.data.model);
  if (!authorization.ok) {
    return NextResponse.json({ error: authorization.error }, { status: authorization.status, headers: { "Cache-Control": "no-store" } });
  }
  const apiKey = authorization.apiKey;
  const { idea, durationSeconds, frameRate, intensity, model, directorSkills } = parsed.data;
  const selectedModel = authorization.model;
  const strictStructuredOutput = supportsStrictStructuredOutputs(selectedModel);
  const requestedFrames = durationSeconds * frameRate;
  const userPrompt = `Create a production-ready animated short storyboard from this brief:\n\n${idea}\n\nRequested total duration: exactly ${durationSeconds} seconds (${requestedFrames} frames at ${frameRate} FPS).\nCombat intensity: ${intensity === "extreme" ? "EXTREME / very fast" : "HIGH / fast"}.\nApply these selected director skill packs:\n${buildDirectorSkillBrief(directorSkills)}\nRequired playback: ${frameRate} FPS, real-time only, no slow motion.\nCreate 3–6 scenes whose durationFrames sum exactly to ${requestedFrames}. Give every scene 4–7 meaningful beats (never pad with idle poses). Make each scene visually distinct and ensure the final scene has a decisive ending or a clear cliffhanger.`;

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

    const boundedPayload = await readBoundedResponseJson(groqResponse, 2 * 1024 * 1024);
    const payload = boundedPayload.ok ? boundedPayload.value : null;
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

    if (!boundedPayload.ok) {
      return NextResponse.json({ error: boundedPayload.reason === "too-large" ? "Groq returned an oversized storyboard response." : "Groq returned an unreadable response. Try generating again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }

    const firstChoice = typeof payload === "object" && payload !== null
      ? (payload as { choices?: Array<{ finish_reason?: unknown; message?: { content?: unknown } }> }).choices?.[0]
      : undefined;
    if (firstChoice?.finish_reason === "length") {
      return NextResponse.json({ error: "The storyboard exceeded the AI output limit. Shorten the story or reduce its duration and try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    const content = firstChoice?.message?.content;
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

    const storyboard = normalizeStoryboardDuration(validated.data, durationSeconds, frameRate);
    return NextResponse.json({ storyboard, model: selectedModel }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return NextResponse.json({ error: "Groq took too long to respond. Try a shorter idea or select a faster model." }, { status: 504, headers: { "Cache-Control": "no-store" } });
    }
    console.error("Unexpected generation error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Unable to reach Groq. Check the server connection and try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
