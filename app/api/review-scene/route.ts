import { NextResponse } from "next/server";
import { z } from "zod";
import { reviewSceneRequestSchema, sceneReviewResultSchema } from "@/lib/ai-scene-schemas";
import { authorizeStudioAi, callGroqJson, readBoundedJson } from "@/lib/server-ai";

export const runtime = "nodejs";
export const maxDuration = 60;

const REVIEW_PASSES = [
  {
    id: "staging-continuity",
    label: "Staging & continuity",
    system: `You are STICKFORGE's staging and continuity supervisor. Review only staging, screen direction, floor contact, character spacing, spatial continuity, position jumps, scene readability and camera-safe composition. Inspect scene.rigKeyframes as sampled current manual rig poses, not just the text beats. Do not rewrite the scene. Return JSON only with score (0-100), summary, issues (severity, beatId, category, problem, recommendation), and strengths. Do not invent facts absent from the scene. Flag teleportation, impossible overlaps, unexplained direction changes, unclear actor/target positions and broken continuity.`,
  },
  {
    id: "combat-choreography",
    label: "Combat choreography",
    system: `You are STICKFORGE's senior fight choreographer. Review only combat logic: attack setup, defense, counter timing, contact, attacker/target roles, target reaction, weight transfer, follow-through, combo variation and tactical cause/effect. Compare actorPose/targetPose and sampled scene.rigKeyframes to verify both fighters visibly execute the described contact and reaction. Do not rewrite the scene. Return JSON only with score (0-100), summary, issues (severity, beatId, category, problem, recommendation), and strengths. Do not invent facts absent from the scene. Flag attacks with no target, hits with no reaction, repeated identical combinations, reactions before contact and physically impossible reversals.`,
  },
  {
    id: "animation-timing-pose",
    label: "Timing & pose readability",
    system: `You are STICKFORGE's animation supervisor. Review pose readability, key-pose contrast, frame timing, anticipation, recovery, silhouette clarity and suitability for fast 27–30 FPS action. Explicitly consider the twelve classical principles: squash/stretch, anticipation, staging, pose-to-pose, follow-through/overlap, slow-in/slow-out, arcs, secondary action, timing, exaggeration, solid drawing and appeal. Inspect actual numeric poses and sampled scene.rigKeyframes; do not judge motion quality from prose alone. For each finding, cite the exact beatId and describe the visible data supporting it. Rig values cannot prove solid drawing or visual appeal; mark these as human-review concerns rather than claiming certainty. Do not rewrite the scene. Return JSON only with score (0-100), summary, issues (severity, beatId, category, problem, recommendation), and strengths. Do not invent facts absent from the scene. Flag beats too short to read, overlong idle windows, unclear poses, effects that obscure silhouettes and contact timings outside beat bounds.`,
  },
  {
    id: "camera-visual-direction",
    label: "Camera & visual direction",
    system: `You are STICKFORGE's cinematographer and visual-development supervisor. Review cameraKeyframes, shot sizes, camera movement, angle changes, x/y framing, zoom, roll, scene environment and prop plan. Check that the first shot establishes geography; camera motion is motivated by action; close-ups are reserved for meaningful details; wide shots preserve spatial clarity; screen direction and the 180-degree axis remain coherent; contact points and both fighters remain in frame; camera moves do not jump or shake arbitrarily; desktop/voxel scenes use their environment props as coherent physical elements. This is a 2D camera, so do not demand true 3D orbit. Do not rewrite the scene. Return JSON only with score (0-100), summary, issues (severity, beatId, category, problem, recommendation), and strengths. Use category camera or environment for these findings. Do not invent facts absent from the scene.`,
  },
] as const;

type ReviewIssue = z.infer<typeof sceneReviewResultSchema>["issues"][number];

export async function POST(request: Request) {
  const body = await readBoundedJson(request, 96 * 1024);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: body.status, headers: { "Cache-Control": "no-store" } });
  const parsed = reviewSceneRequestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid review request." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  const auth = authorizeStudioAi(request, parsed.data.model);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });

  try {
    const user = JSON.stringify({ scene: parsed.data.scene, continuityContext: parsed.data.context ?? "" });
    const settled = await Promise.allSettled(REVIEW_PASSES.map(async (pass) => {
      const raw = await callGroqJson(auth.apiKey, auth.model, pass.system, user, 28_000, 1_700);
      const result = sceneReviewResultSchema.safeParse(raw);
      if (!result.success) throw new Error(`${pass.label} returned invalid review data.`);
      return { pass, review: result.data };
    }));
    const completed = settled.flatMap((entry) => entry.status === "fulfilled" ? [entry.value] : []);
    if (completed.length === 0) {
      const timedOut = settled.some((entry) => entry.status === "rejected" && entry.reason instanceof Error && entry.reason.name === "TimeoutError");
      return NextResponse.json({ error: timedOut ? "All AI review passes timed out. Try again." : "All AI review passes failed. Check Groq quota and model availability." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }

    const severityRank: Record<ReviewIssue["severity"], number> = { critical: 0, major: 1, minor: 2, info: 3 };
    const issueMap = new Map<string, ReviewIssue>();
    for (const item of completed) {
      for (const issue of item.review.issues) {
        const key = `${issue.beatId}:${issue.category}:${issue.problem.toLowerCase().trim()}`;
        const previous = issueMap.get(key);
        if (!previous || severityRank[issue.severity] < severityRank[previous.severity]) issueMap.set(key, issue);
      }
    }
    const issues = [...issueMap.values()].sort((a, b) => severityRank[a.severity] - severityRank[b.severity]).slice(0, 12);
    const score = Math.round(completed.reduce((sum, item) => sum + item.review.score, 0) / completed.length);
    const summaries = completed.map((item) => `${item.pass.label}: ${item.review.summary}`).join(" | ");
    const strengths = [...new Set(completed.flatMap((item) => item.review.strengths))].slice(0, 6);
    const review = { score, summary: summaries.slice(0, 500), issues, strengths };
    return NextResponse.json({ review, model: auth.model, passesCompleted: completed.length, totalPasses: REVIEW_PASSES.length, perspectives: completed.map((item) => item.pass.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError" ? "AI review timed out. Try again." : error instanceof Error ? error.message : "AI review failed.";
    return NextResponse.json({ error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
