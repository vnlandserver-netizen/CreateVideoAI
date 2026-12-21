import { NextResponse } from "next/server";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { regenerateBeatRequestSchema, regeneratedBeatSchema } from "@/lib/ai-scene-schemas";
import { authorizeStudioAi, callGroqJson, readBoundedJson } from "@/lib/server-ai";

export const runtime = "nodejs";
export const maxDuration = 60;

const SYSTEM = `You are STICKFORGE's shot-level combat animator. Regenerate exactly ONE beat inside its existing frame window. Preserve its start/end frames, scene duration, screen direction, character identities and continuity with the previous/next beats. Use existingRigKeyframes as real manually edited pose references; maintain nearby positions and do not overwrite established character proportions or foot-contact logic. Read the full scene context before choosing a new action. The selected beat should become more readable, dynamic and distinct without slowing playback. Return JSON only with actor, action, move, target, effect, impact, actionType, combatStyle, targetActor, reaction, trajectory, contactRatio, vfx, sound, actorPose and targetPose. combatStyle must be martial-arts, speedster, aerial, heavy, weapon, energy, tactical or environmental. Use one primary actor. For an attack/clash, targetActor must be the opposing fighter and targetPose must visibly react at contact. Provide all 13 numeric rig values in both poses. Coordinates use a 960x540 stage with floor y=416; rootX 80-880, rootY 250-460. Angles: rootRotation ±65, headRotation/torsoRotation ±90, arm ±160, leg ±150. Avoid teleportation, repeated action patterns, slow motion, speed ramps or impossible body positions. Give the beat a distinct anticipation, drive, contact, follow-through and recovery; use style-specific movement rather than a generic arm pose. If the selected beat is defensive/movement/stance/environment, do not invent a hit. Choose VFX and sound cues that the Canvas/audio engine supports. Preserve environment interaction continuity: use environmentAction none, break, fracture, build, activate, push, throw, bounce or interact; only reference environmentTargetId values present in the supplied scene. Camera framing comes from the existing cameraKeyframes; do not assume a 3D camera orbit.`;

export async function POST(request: Request) {
  const body = await readBoundedJson(request, 96 * 1024);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: body.status, headers: { "Cache-Control": "no-store" } });
  const parsed = regenerateBeatRequestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid shot regeneration request." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  const auth = authorizeStudioAi(request, parsed.data.model);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  const scene = parsed.data.scene;
  const index = scene.beats.findIndex((beat) => beat.id === parsed.data.beatId);
  if (index < 0) return NextResponse.json({ error: "Selected shot was not found in this scene." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const original = scene.beats[index];
  const previous = scene.beats[index - 1] ?? null;
  const next = scene.beats[index + 1] ?? null;
  try {
    const raw = await callGroqJson(auth.apiKey, auth.model, SYSTEM, JSON.stringify({
      scene: {
        id: scene.id, title: scene.title, summary: scene.summary, durationFrames: scene.durationFrames,
        environment: scene.environment, environmentProps: scene.environmentProps ?? [],
        cameraKeyframes: scene.cameraKeyframes ?? []
      },
      previousBeat: previous,
      selectedBeat: original,
      nextBeat: next,
      existingRigKeyframes: scene.rigKeyframes ?? [],
      continuityContext: parsed.data.context ?? "",
      userInstruction: parsed.data.instruction,
      immutableFrameWindow: { startFrame: original.startFrame, endFrame: original.endFrame }
    }), 45_000, 3_000);
    const validated = regeneratedBeatSchema.safeParse(raw);
    if (!validated.success) return NextResponse.json({ error: "Regenerated shot failed validation. Try a more specific instruction." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    // Validate the regenerated actor, not the old beat's actor: regeneration is
    // allowed to switch who initiates the action while preserving the frame window.
    const opposingActor = validated.data.actor === "vector" ? "raze" : "vector";
    if ((validated.data.actionType === "attack" || validated.data.actionType === "clash") && validated.data.targetActor !== opposingActor) {
      return NextResponse.json({ error: "The regenerated attack did not target the opposing character. Try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    if (validated.data.environmentAction !== "none" && !(scene.environmentProps ?? []).some((prop) => prop.id === validated.data.environmentTargetId)) {
      return NextResponse.json({ error: "The regenerated shot targets a prop that does not exist in this scene." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    const beat = normalizeBeatMetadata({ ...validated.data, id: original.id, startFrame: original.startFrame, endFrame: original.endFrame } as never);
    return NextResponse.json({ beat, model: auth.model, preservedFrames: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError" ? "Shot regeneration timed out. Try again." : error instanceof Error ? error.message : "Shot regeneration failed.";
    return NextResponse.json({ error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
