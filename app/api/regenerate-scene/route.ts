import { NextResponse } from "next/server";
import { regenerateSceneRequestSchema, regeneratedSceneSchema } from "@/lib/ai-scene-schemas";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { minimumReadableBeatCount } from "@/lib/storyboard-normalizer";
import { authorizeStudioAi, callGroqJson, readBoundedJson } from "@/lib/server-ai";

export const runtime = "nodejs";
export const maxDuration = 60;

const SYSTEM = `You are STICKFORGE's animation director and cinematographer. Regenerate exactly one existing scene while preserving its duration and continuity with neighboring scenes. Inspect supplied rigKeyframes and the existing camera plan. Create 4–7 non-overlapping beats where scene length permits (for scenes under 48 frames, create the maximum that fits) whose frames remain inside the scene; each beat must span at least 8 frames so the motion engine can show anticipation, drive, contact, follow-through and recovery. Use one primary actor per beat. Successful attacks must target the opposing fighter and visibly animate the target. Keep action fast and readable at the project frame rate (27–30 FPS). Never use T-poses or generic arm-only punches. Every attack needs visible root travel, a distinct full-body silhouette, weight transfer, counterbalancing limbs, actual contact, progressive target reaction and recovery. Never leave a target rigid after a hit. Every beat must include the 13 legacy numeric rig channels in actorPose and targetPose; optional neck, pelvis, wrist and ankle channels may be authored when useful. Stage coordinates use 960x540 with floor y=416. Return JSON only: title, summary, environment, environmentProps, cameraKeyframes, beats. Do not add scene IDs. Keep supported environments: training-arena, desktop-world, voxel-world, neon-city, industrial, abstract-space. Create unique prop IDs with supported types block, crate, platform, panel, window, portal, button, data-cube, cursor, selection, timeline, brush, eraser; include x, y, width, height, #RRGGBB color and label. CameraKeyframes must have 2–8 unique records spanning frame 0 through scene.durationFrames-1 with frame, x, y, zoom, roll, shot, angle, move. shots: extreme-wide, wide, medium, close-up, extreme-close-up; angles: eye-level, low-angle, high-angle, overhead, dutch; moves: static, pan, track, push-in, pull-out, whip-pan, tilt, shake. Camera x/y are view center coordinates, zoom 1 is neutral, roll is degrees (positive clockwise, negative counterclockwise). Each key's move describes the transition INTO that key from the previous key; the first key is the establishing hold. Use pan/track for x/y reframing, push-in/pull-out for zoom, tilt for vertical reframing, and whip-pan only when motivated. Every beat must include startFrame, endFrame, actor, action, move, target, effect, impact, actionType, combatStyle, targetActor, reaction, trajectory, contactRatio, vfx, sound, environmentAction, environmentTargetId, actorPose and targetPose. combatStyle must be martial-arts, speedster, aerial, heavy, weapon, energy, tactical or environmental. Use distinct combat styles and avoid repeating generic punch poses. environmentAction may be none, break, fracture, build, activate, push, throw, bounce or interact. Any non-none action must reference an existing scene prop. Use camera coverage that follows action, protects screen direction and frames the contact point. For creator-versus-canvas desktop scenes, stage cursor/selection/timeline/brush/eraser as physical props, with interactions attached to exact prop IDs. Generic original desktop/voxel environments only; do not copy branded interfaces, existing characters, maps, scenes or assets.`;

export async function POST(request: Request) {
  const body = await readBoundedJson(request, 96 * 1024);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: body.status, headers: { "Cache-Control": "no-store" } });
  const parsed = regenerateSceneRequestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid regeneration request." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  const auth = authorizeStudioAi(request, parsed.data.model);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  const scene = parsed.data.scene;
  try {
    const raw = await callGroqJson(auth.apiKey, auth.model, SYSTEM, JSON.stringify({
      sceneToReplace: scene,
      exactDurationFrames: scene.durationFrames,
      continuityContext: parsed.data.context ?? "",
      userInstruction: parsed.data.instruction,
      reviewIssuesToFix: parsed.data.reviewIssues ?? []
    }), 45_000);
    const validated = regeneratedSceneSchema.safeParse(raw);
    if (!validated.success) return NextResponse.json({ error: "Regenerated scene failed validation. Try a more specific instruction." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    const ordered = [...validated.data.beats].sort((a, b) => a.startFrame - b.startFrame);
    const minimumBeats = minimumReadableBeatCount(scene.durationFrames);
    if (ordered.length < minimumBeats || validated.data.environmentProps.length < 2) {
      return NextResponse.json({ error: `AI scene must contain at least ${minimumBeats} readable beats and two environment props. Try again.` }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    const cameraFrames = validated.data.cameraKeyframes.map((key) => key.frame);
    if (cameraFrames.some((frame) => frame >= scene.durationFrames)
      || new Set(cameraFrames).size !== cameraFrames.length
      || !cameraFrames.includes(0)
      || !cameraFrames.includes(scene.durationFrames - 1)) {
      return NextResponse.json({ error: "AI camera plan must use unique keys from frame 0 through the final rendered frame. Try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    const propIds = new Set(validated.data.environmentProps.map((prop) => prop.id));
    if (validated.data.environmentProps.length !== propIds.size || ordered.some((beat) => beat.environmentAction !== "none" && !propIds.has(beat.environmentTargetId))) {
      return NextResponse.json({ error: "AI generated an environment interaction with a missing or duplicate prop ID. Try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    if (ordered.some((beat) => beat.endFrame > scene.durationFrames || beat.endFrame <= beat.startFrame)) {
      return NextResponse.json({ error: "AI generated beat timings outside the existing scene duration. Try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    for (let index = 1; index < ordered.length; index += 1) {
      if (ordered[index].startFrame < ordered[index - 1].endFrame) return NextResponse.json({ error: "AI generated overlapping beats. Try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    const beats = ordered.map((beat, index) => normalizeBeatMetadata({ ...beat, id: `${scene.id}-regen-${Date.now()}-${index}` } as never));
    return NextResponse.json({ scene: { id: scene.id, title: validated.data.title, summary: validated.data.summary, durationFrames: scene.durationFrames, environment: validated.data.environment, environmentProps: validated.data.environmentProps, cameraKeyframes: validated.data.cameraKeyframes, beats }, model: auth.model }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError" ? "Scene regeneration timed out. Try again." : error instanceof Error ? error.message : "Scene regeneration failed.";
    return NextResponse.json({ error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
