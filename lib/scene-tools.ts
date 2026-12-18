import type { AnimationScene, Storyboard } from "@/lib/types";

export const MAX_SCENES = 6;
export const MAX_FILM_FRAMES = 60 * 24;

export type SceneMutationError = "invalid-index" | "scene-limit" | "duration-limit" | "last-scene";
export type SceneMutationResult =
  | { ok: true; storyboard: Storyboard; activeIndex: number }
  | { ok: false; error: SceneMutationError };

function withRecomputedDuration(storyboard: Storyboard, scenes: AnimationScene[]): Storyboard {
  const totalFrames = scenes.reduce((sum, scene) => sum + scene.durationFrames, 0);
  return {
    ...storyboard,
    durationSeconds: totalFrames / 24,
    scenes
  };
}

export function duplicateSceneAt(
  storyboard: Storyboard,
  index: number,
  createId: (kind: "scene" | "beat" | "keyframe") => string
): SceneMutationResult {
  if (!Number.isInteger(index) || index < 0 || index >= storyboard.scenes.length) {
    return { ok: false, error: "invalid-index" };
  }
  if (storyboard.scenes.length >= MAX_SCENES) return { ok: false, error: "scene-limit" };

  const source = storyboard.scenes[index];
  const totalFrames = storyboard.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0);
  if (totalFrames + source.durationFrames > MAX_FILM_FRAMES) return { ok: false, error: "duration-limit" };

  // Keep project duration on the whole-second grid used by AI generation and
  // project persistence. If a generated scene is a fractional second, the copy
  // is stretched to the next whole-second frame boundary (never shortened).
  const duplicateDurationFrames = Math.ceil(source.durationFrames / 24) * 24;
  if (totalFrames + duplicateDurationFrames > MAX_FILM_FRAMES) return { ok: false, error: "duration-limit" };
  const scale = duplicateDurationFrames / source.durationFrames;
  const duplicate: AnimationScene = {
    ...source,
    id: createId("scene"),
    title: `${source.title.slice(0, 88)} (copy)`,
    durationFrames: duplicateDurationFrames,
    beats: source.beats.map((beat) => ({
      ...beat,
      id: createId("beat"),
      startFrame: Math.max(0, Math.min(duplicateDurationFrames - 1, Math.round(beat.startFrame * scale))),
      endFrame: Math.max(1, Math.min(duplicateDurationFrames, Math.round(beat.endFrame * scale)))
    })),
    rigKeyframes: source.rigKeyframes?.map((keyframe) => ({
      ...keyframe,
      id: createId("keyframe"),
      frame: Math.max(0, Math.min(duplicateDurationFrames, Math.round(keyframe.frame * scale)))
    }))
  };
  const scenes = [...storyboard.scenes];
  const activeIndex = index + 1;
  scenes.splice(activeIndex, 0, duplicate);
  return { ok: true, storyboard: withRecomputedDuration(storyboard, scenes), activeIndex };
}

export function deleteSceneAt(storyboard: Storyboard, index: number): SceneMutationResult {
  if (!Number.isInteger(index) || index < 0 || index >= storyboard.scenes.length) {
    return { ok: false, error: "invalid-index" };
  }
  if (storyboard.scenes.length <= 1) return { ok: false, error: "last-scene" };
  const scenes = storyboard.scenes.filter((_, sceneIndex) => sceneIndex !== index);
  const activeIndex = Math.min(index, scenes.length - 1);
  return { ok: true, storyboard: withRecomputedDuration(storyboard, scenes), activeIndex };
}

export function moveSceneTo(storyboard: Storyboard, fromIndex: number, toIndex: number): SceneMutationResult {
  const lastIndex = storyboard.scenes.length - 1;
  if (![fromIndex, toIndex].every(Number.isInteger)
    || fromIndex < 0 || fromIndex > lastIndex
    || toIndex < 0 || toIndex > lastIndex) {
    return { ok: false, error: "invalid-index" };
  }
  if (fromIndex === toIndex) return { ok: true, storyboard, activeIndex: toIndex };
  const scenes = [...storyboard.scenes];
  const [moved] = scenes.splice(fromIndex, 1);
  scenes.splice(toIndex, 0, moved);
  return { ok: true, storyboard: withRecomputedDuration(storyboard, scenes), activeIndex: toIndex };
}
