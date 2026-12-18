import { NextResponse } from "next/server";
import { regenerateSceneRequestSchema, regeneratedSceneSchema } from "@/lib/ai-scene-schemas";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { authorizeStudioAi, callGroqJson, readBoundedJson } from "@/lib/server-ai";

export const runtime = "nodejs";
export const maxDuration = 60;

const SYSTEM = `You are STICKFORGE's combat animation director. Regenerate exactly one existing scene while preserving its duration and continuity with neighboring scenes. Inspect the supplied rigKeyframes as current manual pose references; use them to preserve screen position, character spacing, proportions and contact continuity where the action remains similar. Create 2–6 non-overlapping beats whose frames remain inside the scene. Use one primary actor per beat. Successful attacks must target the opposing fighter and visibly animate the target. Keep action fast and readable at 24 FPS. Every beat must include full 13-channel numeric actorPose and targetPose. Stage coordinates use 960x540 with floor y=416. Return JSON only: title, summary, beats. Do not add scene IDs. Each beat must include startFrame, endFrame, actor, action, move, target, effect, impact, actionType, targetActor, reaction, trajectory, contactRatio, vfx, sound, actorPose and targetPose.`;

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
    if (ordered.some((beat) => beat.endFrame > scene.durationFrames || beat.endFrame <= beat.startFrame)) {
      return NextResponse.json({ error: "AI generated beat timings outside the existing scene duration. Try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    for (let index = 1; index < ordered.length; index += 1) {
      if (ordered[index].startFrame < ordered[index - 1].endFrame) return NextResponse.json({ error: "AI generated overlapping beats. Try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    const beats = ordered.map((beat, index) => normalizeBeatMetadata({ ...beat, id: `${scene.id}-regen-${Date.now()}-${index}` } as never));
    return NextResponse.json({ scene: { id: scene.id, title: validated.data.title, summary: validated.data.summary, durationFrames: scene.durationFrames, beats }, model: auth.model }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError" ? "Scene regeneration timed out. Try again." : error instanceof Error ? error.message : "Scene regeneration failed.";
    return NextResponse.json({ error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
