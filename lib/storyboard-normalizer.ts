import type { AnimationBeat, AnimationScene, Storyboard } from "@/lib/types";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { normalizeCameraKeyframes } from "@/lib/camera";
import { getStoryboardFrameRate, normalizeFrameRate } from "@/lib/frame-rate";
const MIN_BEAT_FRAMES = 8;
const MAX_SCENE_BEATS = 7;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** The generation API accepts whole-second requests from 8 to 60 seconds. */
/** Minimum meaningful AI beat count, given the scene's eight-frame minimum beat window. */
export function minimumReadableBeatCount(durationFrames: number): number {
  if (!Number.isInteger(durationFrames) || durationFrames < MIN_BEAT_FRAMES) return 0;
  return durationFrames < 48
    ? Math.floor(durationFrames / MIN_BEAT_FRAMES)
    : 4;
}

export function normalizeGenerationDurationSeconds(value: number, fallback = 20): number {
  const finiteValue = Number.isFinite(value) ? value : fallback;
  const finiteFallback = Number.isFinite(fallback) ? fallback : 20;
  return clamp(Math.round(Number.isFinite(value) ? finiteValue : finiteFallback), 8, 60);
}

function allocateSceneDurations(scenes: AnimationScene[], totalFrames: number, minimumSceneFrames: number): number[] {
  if (!scenes.length) return [];
  const minimumTotal = scenes.length * minimumSceneFrames;
  if (minimumTotal > totalFrames) {
    throw new Error("Requested duration is too short for the generated scene count.");
  }

  const remaining = totalFrames - minimumTotal;
  const weights = scenes.map((scene) => Math.max(1, scene.durationFrames));
  const weightTotal = weights.reduce((sum, value) => sum + value, 0);
  const exactShares = weights.map((weight) => (remaining * weight) / weightTotal);
  const wholeShares = exactShares.map(Math.floor);
  let leftover = remaining - wholeShares.reduce((sum, value) => sum + value, 0);

  const ranked = exactShares
    .map((share, index) => ({ index, fraction: share - Math.floor(share) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);

  for (let index = 0; index < ranked.length && leftover > 0; index += 1, leftover -= 1) {
    wholeShares[ranked[index].index] += 1;
  }

  return wholeShares.map((share) => minimumSceneFrames + share);
}

function uniqueId(candidate: string, fallback: string, used: Set<string>): string {
  const base = (candidate.trim() || fallback).slice(0, 96);
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let suffix = 2;
  let result = "";
  do {
    const tail = `-${suffix}`;
    result = `${base.slice(0, 96 - tail.length)}${tail}`;
    suffix += 1;
  } while (used.has(result));
  used.add(result);
  return result;
}

function normalizeBeat(beat: AnimationBeat, oldDuration: number, newDuration: number, id: string): AnimationBeat {
  const oldStart = clamp(Number.isFinite(beat.startFrame) ? Math.round(beat.startFrame) : 0, 0, Math.max(0, oldDuration - 1));
  const oldEnd = clamp(Number.isFinite(beat.endFrame) ? Math.round(beat.endFrame) : oldStart + 1, oldStart + 1, Math.max(oldStart + 1, oldDuration));
  const startRatio = oldStart / Math.max(1, oldDuration);
  const endRatio = oldEnd / Math.max(1, oldDuration);
  const startFrame = clamp(Math.round(startRatio * newDuration), 0, newDuration - 1);
  const endFrame = clamp(Math.round(endRatio * newDuration), startFrame + 1, newDuration);
  return normalizeBeatMetadata({ ...beat, id, startFrame, endFrame });
}

/**
 * Fit all generated scenes into the exact requested project duration.
 * Keeps scene proportions, scales beat timing with each scene, and guarantees
 * unique IDs and valid non-empty beat intervals for the editor/compiler.
 */
export function normalizeStoryboardDuration(storyboard: Storyboard, requestedDurationSeconds: number, requestedFrameRate?: number): Storyboard {
  if (!Number.isFinite(requestedDurationSeconds) || !Number.isInteger(requestedDurationSeconds)
    || requestedDurationSeconds < 8 || requestedDurationSeconds > 60) {
    throw new Error("Requested project duration must be an integer between 8 and 60 seconds.");
  }
  const durationSeconds = clamp(requestedDurationSeconds, 8, 60);
  const frameRate = normalizeFrameRate(requestedFrameRate, getStoryboardFrameRate(storyboard));
  const totalFrames = durationSeconds * frameRate;
  const minimumSceneFrames = frameRate;
  const scenes = storyboard.scenes.slice(0, 6);
  if (scenes.length < 3) throw new Error("A generated storyboard must contain at least three scenes.");

  const sceneDurations = allocateSceneDurations(scenes, totalFrames, minimumSceneFrames);
  const usedSceneIds = new Set<string>();
  const normalizedScenes = scenes.map((scene, sceneIndex) => {
    const oldDuration = Math.max(1, Math.round(scene.durationFrames));
    const newDuration = sceneDurations[sceneIndex];
    const sceneId = uniqueId(scene.id, `scene-${sceneIndex + 1}`, usedSceneIds);
    const usedBeatIds = new Set<string>();
    const allPreparedBeats = scene.beats
      .map((beat, beatIndex) => normalizeBeat(
        beat,
        oldDuration,
        newDuration,
        uniqueId(beat.id, `${sceneId}-beat-${beatIndex + 1}`, usedBeatIds)
      ))
      .sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame);

    if (allPreparedBeats.length < 2) {
      throw new Error(`Scene ${sceneIndex + 1} must contain at least two usable beats.`);
    }

    // Never squeeze six choreography phases into tiny intervals. Reduce beat
    // count before retiming so anticipation/contact/follow-through remain visible.
    const minReadableBeatFrames = Math.max(8, Math.round(frameRate / 3));
    const maxReadableBeats = Math.max(2, Math.min(MAX_SCENE_BEATS, Math.floor(newDuration / minReadableBeatFrames)));
    const preparedBeats = allPreparedBeats.length <= maxReadableBeats
      ? allPreparedBeats
      : Array.from({ length: maxReadableBeats }, (_, index) => {
          const sourceIndex = Math.round(index * (allPreparedBeats.length - 1) / (maxReadableBeats - 1));
          return allPreparedBeats[sourceIndex];
        });

    // AI output can contain overlapping beats even when every interval is individually
    // valid. Pack them into a readable, non-overlapping sequence while reserving at
    // least one frame for each remaining beat.
    let cursor = 0;
    const beats = preparedBeats.map((beat, beatIndex) => {
      const remainingBeats = preparedBeats.length - beatIndex - 1;
      const latestEnd = newDuration - remainingBeats * minReadableBeatFrames;
      const latestStart = latestEnd - minReadableBeatFrames;
      const startFrame = clamp(Math.max(beat.startFrame, cursor), cursor, latestStart);
      const endFrame = clamp(Math.max(beat.endFrame, startFrame + minReadableBeatFrames), startFrame + minReadableBeatFrames, latestEnd);
      cursor = endFrame;
      return { ...beat, startFrame, endFrame };
    });

    const cameraKeyframes = (scene.cameraKeyframes ?? []).map((key) => ({
      ...key,
      frame: Math.round((key.frame / Math.max(1, oldDuration - 1)) * Math.max(1, newDuration - 1))
    }));
    return {
      ...scene,
      id: sceneId,
      durationFrames: newDuration,
      beats,
      environment: scene.environment ?? "training-arena",
      environmentProps: scene.environmentProps ?? [],
      cameraKeyframes: normalizeCameraKeyframes(cameraKeyframes, newDuration - 1)
    };
  });

  return {
    ...storyboard,
    durationSeconds,
    frameRate,
    characters: ["vector", "raze"],
    scenes: normalizedScenes
  };
}
