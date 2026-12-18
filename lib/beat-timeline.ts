import type { AnimationBeat } from "@/lib/types";

export interface BeatSlot { startFrame: number; endFrame: number }
export interface BeatTimingResult { ok: boolean; beat?: AnimationBeat; reason?: "missing-beat" | "invalid-range" | "overlap" }

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Find a free [start, end) range near the playhead, then wrap to the start of the scene. */
export function findAvailableBeatSlot(
  beats: AnimationBeat[],
  durationFrames: number,
  requestedStart: number,
  preferredLength = 18,
  minimumLength = 8
): BeatSlot | null {
  if (
    !Number.isInteger(durationFrames) || durationFrames < 1
    || !Number.isFinite(requestedStart)
    || !Number.isFinite(preferredLength)
    || !Number.isFinite(minimumLength)
    || minimumLength < 1
  ) return null;
  const minLength = Math.max(1, Math.round(minimumLength));
  if (durationFrames < minLength) return null;
  const length = Math.max(minLength, Math.round(preferredLength));
  const sorted = [...beats].sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame);
  const startCandidates = [...new Set([clamp(Math.round(requestedStart), 0, durationFrames - minimumLength), 0])];

  for (const candidate of startCandidates) {
    let cursor = candidate;
    for (const beat of sorted) {
      if (beat.endFrame <= cursor) continue;
      const gap = beat.startFrame - cursor;
      if (gap >= minimumLength) {
        const slotLength = Math.min(length, gap);
        return { startFrame: cursor, endFrame: cursor + slotLength };
      }
      cursor = Math.max(cursor, beat.endFrame);
      if (cursor >= durationFrames) break;
    }
    const available = durationFrames - cursor;
    if (available >= minimumLength) {
      const slotLength = Math.min(length, available);
      return { startFrame: cursor, endFrame: cursor + slotLength };
    }
  }
  return null;
}

/** Update beat timing without allowing empty, out-of-range, or overlapping intervals. */
export function updateBeatTiming(
  beats: AnimationBeat[],
  beatId: string,
  patch: { startFrame?: number; endFrame?: number },
  durationFrames: number
): BeatTimingResult {
  const current = beats.find((beat) => beat.id === beatId);
  if (!current) return { ok: false, reason: "missing-beat" };
  if (!Number.isInteger(durationFrames) || durationFrames < 1) return { ok: false, reason: "invalid-range" };
  const startWasChanged = patch.startFrame !== undefined;
  const endWasChanged = patch.endFrame !== undefined;
  if (startWasChanged && !Number.isFinite(patch.startFrame)) return { ok: false, reason: "invalid-range" };
  if (endWasChanged && !Number.isFinite(patch.endFrame)) return { ok: false, reason: "invalid-range" };
  let startFrame = startWasChanged ? Math.round(patch.startFrame as number) : current.startFrame;
  let endFrame = endWasChanged ? Math.round(patch.endFrame as number) : current.endFrame;
  if (startWasChanged && !endWasChanged) endFrame = startFrame + (current.endFrame - current.startFrame);
  startFrame = clamp(startFrame, 0, Math.max(0, durationFrames - 1));
  endFrame = clamp(endFrame, startFrame + 1, durationFrames);
  if (!Number.isInteger(startFrame) || !Number.isInteger(endFrame) || endFrame <= startFrame || endFrame > durationFrames) {
    return { ok: false, reason: "invalid-range" };
  }
  const overlaps = beats.some((beat) => beat.id !== beatId && startFrame < beat.endFrame && beat.startFrame < endFrame);
  if (overlaps) return { ok: false, reason: "overlap" };
  return { ok: true, beat: { ...current, startFrame, endFrame } };
}
