import type { AnimationScene, SoundCue } from "@/lib/types";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { getSceneOutputDurationFrames, mapSourceFrameToOutputFrame } from "@/lib/fight-choreography";

export interface AudioCueEvent {
  frame: number;
  cue: Exclude<SoundCue, "none">;
  intensity: number;
  beatId: string;
}

/** Convert scene-local combat cues into a deterministic full-film audio timeline. */
export function buildAudioCueEvents(scenes: AnimationScene[], fps = 30): AudioCueEvent[] {
  if (!Number.isFinite(fps) || fps <= 0) return [];
  const events: AudioCueEvent[] = [];
  let sceneOffset = 0;
  for (const scene of scenes) {
    for (const rawBeat of scene.beats) {
      const beat = normalizeBeatMetadata(rawBeat);
      if (beat.sound === "none") continue;
      const span = Math.max(1, beat.endFrame - beat.startFrame);
      const soundFrame = beat.sound === "whoosh" || beat.sound === "footstep"
        ? beat.startFrame + Math.min(2, span - 1)
        : beat.startFrame + Math.round(span * beat.contactRatio);
      events.push({
        frame: sceneOffset + mapSourceFrameToOutputFrame(soundFrame, scene.beats),
        cue: beat.sound,
        intensity: Math.max(1, Math.min(5, beat.impact)),
        beatId: beat.id
      });
    }
    sceneOffset += getSceneOutputDurationFrames(scene);
  }
  return events.sort((a, b) => a.frame - b.frame || a.beatId.localeCompare(b.beatId));
}
