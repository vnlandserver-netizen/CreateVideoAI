import type { FrameRate, Storyboard } from "@/lib/types";

export const DEFAULT_FRAME_RATE: FrameRate = 30;
export const LEGACY_FRAME_RATE: FrameRate = 24;
export const SUPPORTED_FRAME_RATES: readonly FrameRate[] = [24, 27, 30] as const;

export function normalizeFrameRate(value: unknown, fallback: FrameRate = LEGACY_FRAME_RATE): FrameRate {
  return value === 24 || value === 27 || value === 30 ? value : fallback;
}

export function getStoryboardFrameRate(storyboard?: Pick<Storyboard, "frameRate"> | null): FrameRate {
  return normalizeFrameRate(storyboard?.frameRate, LEGACY_FRAME_RATE);
}

export function secondsToFrames(seconds: number, frameRate: FrameRate): number {
  if (!Number.isFinite(seconds) || seconds < 0) return 0;
  return Math.max(0, Math.round(seconds * frameRate));
}

export function frameToSeconds(frame: number, frameRate: FrameRate): number {
  if (!Number.isFinite(frame)) return 0;
  return frame / frameRate;
}

export function scaleFrameIndex(frame: number, fromRate: FrameRate, toRate: FrameRate): number {
  if (!Number.isFinite(frame)) return 0;
  return Math.max(0, Math.round(frame * toRate / fromRate));
}

/**
 * Convert every frame-addressed object in a storyboard while preserving real-time duration.
 * End frames are exclusive and are scaled as boundaries; key/cel frames are point samples.
 */
export function convertStoryboardFrameRate(storyboard: Storyboard, nextRate: FrameRate): Storyboard {
  const currentRate = getStoryboardFrameRate(storyboard);
  if (currentRate === nextRate) return { ...storyboard, frameRate: nextRate };
  let oldProjectOffset = 0;
  let newProjectOffset = 0;
  const scenes = storyboard.scenes.map((scene) => {
    const oldDuration = scene.durationFrames;
    const newEndOffset = scaleFrameIndex(oldProjectOffset + oldDuration, currentRate, nextRate);
    const newDuration = Math.max(1, newEndOffset - newProjectOffset);
    const scaleLocalPoint = (frame: number) => Math.min(newDuration - 1, scaleFrameIndex(frame, currentRate, nextRate));
    const scaleLocalBoundary = (frame: number) => Math.max(1, Math.min(newDuration, scaleFrameIndex(frame, currentRate, nextRate)));
    const beats = scene.beats.map((beat) => {
      const startFrame = Math.min(newDuration - 1, scaleLocalPoint(beat.startFrame));
      const endFrame = Math.max(startFrame + 1, Math.min(newDuration, scaleLocalBoundary(beat.endFrame)));
      return {
        ...beat,
        startFrame,
        endFrame,
        ...(beat.hitStopFrames !== undefined ? { hitStopFrames: scaleFrameIndex(beat.hitStopFrames, currentRate, nextRate) } : {})
      };
    });
    const rigKeyframes = scene.rigKeyframes?.map((key) => ({ ...key, frame: scaleLocalPoint(key.frame) }));
    const cameraKeyframes = scene.cameraKeyframes?.map((key) => ({ ...key, frame: scaleLocalPoint(key.frame) }));
    const drawingCels = scene.drawingCels?.map((cel) => ({ ...cel, frame: scaleLocalPoint(cel.frame) }));
    const characterStyleKeyframes = scene.characterStyleKeyframes?.map((key) => ({ ...key, frame: scaleLocalPoint(key.frame) }));
    oldProjectOffset += oldDuration;
    newProjectOffset = newEndOffset;
    return {
      ...scene,
      durationFrames: newDuration,
      beats,
      ...(rigKeyframes ? { rigKeyframes } : {}),
      ...(cameraKeyframes ? { cameraKeyframes } : {}),
      ...(drawingCels ? { drawingCels } : {}),
      ...(characterStyleKeyframes ? { characterStyleKeyframes } : {})
    };
  });
  const durationSeconds = newProjectOffset / nextRate;
  return { ...storyboard, frameRate: nextRate, durationSeconds, scenes };
}

export function scaleAudioFrame<T extends { startFrame: number }>(track: T, fromRate: FrameRate, toRate: FrameRate): T {
  return { ...track, startFrame: scaleFrameIndex(track.startFrame, fromRate, toRate) };
}

export interface FrameIndexedEditorState<T extends { startFrame: number }> {
  musicTrack: T | null;
  dialogueTrack: T | null;
  foleyTracks: T[];
  currentFrame: number;
}

/** Keep frame-addressed editor state aligned when undo/redo crosses an FPS change. */
export function convertFrameIndexedEditorState<T extends { startFrame: number }>(
  state: FrameIndexedEditorState<T>,
  fromRate: FrameRate,
  toRate: FrameRate
): FrameIndexedEditorState<T> {
  if (fromRate === toRate) return state;
  return {
    musicTrack: state.musicTrack ? scaleAudioFrame(state.musicTrack, fromRate, toRate) : null,
    dialogueTrack: state.dialogueTrack ? scaleAudioFrame(state.dialogueTrack, fromRate, toRate) : null,
    foleyTracks: state.foleyTracks.map((track) => scaleAudioFrame(track, fromRate, toRate)),
    currentFrame: scaleFrameIndex(state.currentFrame, fromRate, toRate)
  };
}
