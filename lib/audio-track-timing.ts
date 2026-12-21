export interface TimedScene {
  id: string;
  durationFrames: number;
}

/**
 * Audio clips imported from the scene Audio Timeline store a scene-local frame.
 * Resolve that frame to the absolute film clock at export time so scene reorder
 * operations do not desynchronize audio from the scene it belongs to.
 */
export function getSceneFrameOffset(scenes: readonly TimedScene[], sceneId: string): number | null {
  if (!sceneId) return null;
  let offset = 0;
  for (const scene of scenes) {
    if (!Number.isInteger(scene.durationFrames) || scene.durationFrames < 1) return null;
    if (scene.id === sceneId) return offset;
    offset += scene.durationFrames;
  }
  return null;
}

export function clampSceneLocalAudioFrame(
  scenes: readonly TimedScene[],
  sceneId: string,
  localFrame: number
): number | null {
  if (!Number.isFinite(localFrame)) return null;
  const scene = scenes.find((item) => item.id === sceneId);
  if (!scene || !Number.isInteger(scene.durationFrames) || scene.durationFrames < 1) return null;
  return Math.max(0, Math.min(scene.durationFrames - 1, Math.round(localFrame)));
}

export function resolveSceneLocalAudioFrame(
  scenes: readonly TimedScene[],
  sceneId: string,
  localFrame: number
): number | null {
  const offset = getSceneFrameOffset(scenes, sceneId);
  const boundedLocalFrame = clampSceneLocalAudioFrame(scenes, sceneId, localFrame);
  if (offset === null || boundedLocalFrame === null) return null;
  return offset + boundedLocalFrame;
}


export interface SceneBoundAudioTrack {
  id: string;
  sceneId?: string;
}

/** Return session Foley clip IDs whose owning scene no longer exists. */
export function getUnassignedAudioTrackIds(
  scenes: readonly TimedScene[],
  tracks: readonly SceneBoundAudioTrack[]
): string[] {
  const sceneIds = new Set(scenes.map((scene) => scene.id));
  return tracks
    .filter((track) => !track.sceneId || !sceneIds.has(track.sceneId))
    .map((track) => track.id);
}
