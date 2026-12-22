import type { AnimationScene, Storyboard } from "@/lib/types";
import { getStoryboardFrameRate } from "@/lib/frame-rate";

export const MAX_SCENES = 6;
export const MAX_FILM_FRAMES = 60 * 30;

export type SceneMutationError = "invalid-index" | "scene-limit" | "duration-limit" | "last-scene";
export type SceneMutationResult =
  | { ok: true; storyboard: Storyboard; activeIndex: number }
  | { ok: false; error: SceneMutationError };

function withRecomputedDuration(storyboard: Storyboard, scenes: AnimationScene[]): Storyboard {
  const totalFrames = scenes.reduce((sum, scene) => sum + scene.durationFrames, 0);
  return {
    ...storyboard,
    durationSeconds: totalFrames / getStoryboardFrameRate(storyboard),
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
  const filmFrameLimit = 60 * getStoryboardFrameRate(storyboard);
  if (totalFrames + source.durationFrames > filmFrameLimit) return { ok: false, error: "duration-limit" };

  // Scene copies preserve their original frame cadence as closely as possible.
  // Project timelines may end on fractional seconds because project FPS is frame-based.
  const duplicate: AnimationScene = structuredClone(source);
  duplicate.id = createId("scene");
  duplicate.title = `${source.title.slice(0, 88)} (copy)`;
  duplicate.beats = duplicate.beats.map((beat) => ({ ...beat, id: createId("beat") }));
  duplicate.rigKeyframes = duplicate.rigKeyframes?.map((keyframe) => ({ ...keyframe, id: createId("keyframe") }));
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
