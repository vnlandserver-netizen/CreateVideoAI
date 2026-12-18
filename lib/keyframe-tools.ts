import type { CharacterId, RigKeyframe } from "@/lib/types";


/** Return only an explicitly selected keyframe for the active actor. */
export function findSelectedRigKeyframe(
  keyframes: RigKeyframe[],
  selectedId: string | null,
  actor: CharacterId
): RigKeyframe | null {
  if (!selectedId) return null;
  return keyframes.find((keyframe) => keyframe.id === selectedId && keyframe.actor === actor) ?? null;
}

export interface PasteKeyframesResult {
  keyframes: RigKeyframe[];
  pasted: RigKeyframe[];
  offset: number;
}

export interface RetimeKeyframesResult {
  keyframes: RigKeyframe[];
  applied: boolean;
  reason?: "out-of-bounds" | "frame-conflict" | "nothing-selected";
}

export function cloneRigKeyframes(keyframes: RigKeyframe[]): RigKeyframe[] {
  return keyframes
    .map((keyframe) => ({
      ...keyframe,
      pose: { ...keyframe.pose },
      motionCurve: keyframe.motionCurve ? { ...keyframe.motionCurve } : undefined,
      footLocks: keyframe.footLocks ? {
        leftFoot: keyframe.footLocks.leftFoot ? { ...keyframe.footLocks.leftFoot } : keyframe.footLocks.leftFoot,
        rightFoot: keyframe.footLocks.rightFoot ? { ...keyframe.footLocks.rightFoot } : keyframe.footLocks.rightFoot
      } : undefined
    }))
    .sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor));
}

/** Paste a copied group at a playhead frame. If occupied, the group shifts forward as one unit. */
export function pasteRigKeyframes(
  clipboard: RigKeyframe[],
  destinationFrame: number,
  existing: RigKeyframe[],
  durationFrames: number,
  createId: () => string
): PasteKeyframesResult | null {
  if (!clipboard.length || !Number.isFinite(destinationFrame) || !Number.isInteger(durationFrames) || durationFrames < 0) return null;
  const source = cloneRigKeyframes(clipboard);
  if (source.some((keyframe) => !Number.isInteger(keyframe.frame) || keyframe.frame < 0)) return null;
  const origin = Math.min(...source.map((keyframe) => keyframe.frame));
  const offsets = source.map((keyframe) => keyframe.frame - origin);
  const maxOffset = Math.max(...offsets);
  const start = Math.max(0, Math.round(destinationFrame));
  if (start + maxOffset > durationFrames) return null;

  const existingIds = new Set(existing.map((keyframe) => keyframe.id));
  let newIds: string[];
  try {
    newIds = source.map(() => createId());
  } catch {
    return null;
  }
  const generatedIds = new Set<string>();
  for (const id of newIds) {
    if (typeof id !== "string" || !id.trim() || existingIds.has(id) || generatedIds.has(id)) return null;
    generatedIds.add(id);
  }

  const occupied = new Set(existing.map((keyframe) => `${keyframe.actor}:${keyframe.frame}`));
  for (let shift = 0; shift <= durationFrames - start - maxOffset; shift += 1) {
    const pasted = source.map((keyframe, index) => ({
      ...keyframe,
      id: newIds[index],
      frame: start + offsets[index] + shift,
      label: `${keyframe.label} copy`
    }));
    const candidateKeys = new Set<string>();
    const hasConflict = pasted.some((keyframe) => {
      const key = `${keyframe.actor}:${keyframe.frame}`;
      if (occupied.has(key) || candidateKeys.has(key)) return true;
      candidateKeys.add(key);
      return false;
    });
    if (!hasConflict) {
      const keyframes = [...existing, ...pasted].sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor));
      return { keyframes, pasted, offset: shift };
    }
  }
  return null;
}

/** Move a selected group by a shared frame delta, preserving relative timing and actor lanes. */
export function retimeRigKeyframes(
  keyframes: RigKeyframe[],
  selectedIds: string[],
  requestedDelta: number,
  durationFrames: number
): RetimeKeyframesResult {
  const selected = new Set(selectedIds);
  if (!selected.size || !keyframes.some((keyframe) => selected.has(keyframe.id))) {
    return { keyframes, applied: false, reason: "nothing-selected" };
  }
  if (!Number.isFinite(requestedDelta) || !Number.isInteger(durationFrames) || durationFrames < 0) {
    return { keyframes, applied: false, reason: "out-of-bounds" };
  }
  const delta = Math.round(requestedDelta);
  const moving = keyframes.filter((keyframe) => selected.has(keyframe.id));
  const stationary = keyframes.filter((keyframe) => !selected.has(keyframe.id));
  const moved = moving.map((keyframe) => ({ ...keyframe, frame: keyframe.frame + delta }));
  if (moved.some((keyframe) => keyframe.frame < 0 || keyframe.frame > durationFrames)) {
    return { keyframes, applied: false, reason: "out-of-bounds" };
  }
  const occupied = new Set(stationary.map((keyframe) => `${keyframe.actor}:${keyframe.frame}`));
  const candidate = new Set<string>();
  for (const keyframe of moved) {
    const identity = `${keyframe.actor}:${keyframe.frame}`;
    if (occupied.has(identity) || candidate.has(identity)) {
      return { keyframes, applied: false, reason: "frame-conflict" };
    }
    candidate.add(identity);
  }
  const next = [...stationary, ...moved].sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor));
  return { keyframes: next, applied: true };
}
