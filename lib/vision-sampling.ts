import type { AnimationBeat } from "@/lib/types";

/**
 * Select a small, deterministic set of frames for visual QA. Scene endpoints
 * are always retained, high-impact contacts take priority, and remaining slots
 * are spread across the timeline to avoid reviewing only the opening action.
 */
export function selectVisionSampleFrames(
  durationFrames: number,
  beats: readonly Pick<AnimationBeat, "startFrame" | "endFrame" | "contactRatio" | "impact">[] = [],
  maxSamples = 8
): number[] {
  if (!Number.isInteger(durationFrames) || durationFrames <= 0) return [];
  const lastFrame = durationFrames - 1;
  const limit = Math.max(1, Math.min(8, Math.floor(Number.isFinite(maxSamples) ? maxSamples : 8), durationFrames));
  if (limit === 1) return [0];

  const selected = new Set<number>([0, lastFrame]);
  const contacts = beats.map((beat) => ({
    frame: Math.max(0, Math.min(lastFrame, Math.round(beat.startFrame + (beat.endFrame - beat.startFrame) * (beat.contactRatio ?? 0.68)))),
    impact: Number.isFinite(beat.impact) ? beat.impact : 1
  })).sort((a, b) => b.impact - a.impact || a.frame - b.frame);

  for (const contact of contacts) {
    if (selected.size >= limit) break;
    selected.add(contact.frame);
  }

  // Fill the remaining slots using the frame that is currently farthest from
  // every chosen frame. This maximizes temporal coverage without randomness.
  while (selected.size < limit) {
    const chosen = [...selected];
    let bestFrame = -1;
    let bestDistance = -1;
    for (let frame = 1; frame < lastFrame; frame += 1) {
      if (selected.has(frame)) continue;
      const distance = Math.min(...chosen.map((value) => Math.abs(frame - value)));
      if (distance > bestDistance) {
        bestDistance = distance;
        bestFrame = frame;
      }
    }
    if (bestFrame < 0) break;
    selected.add(bestFrame);
  }
  return [...selected].sort((a, b) => a - b);
}
