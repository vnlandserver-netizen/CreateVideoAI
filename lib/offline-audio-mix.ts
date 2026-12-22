import type { AudioCueEvent } from "@/lib/audio-cues";
import { createCombatNoiseBuffer, scheduleCombatAudio } from "@/lib/audio-engine";
import { getSceneFrameOffset } from "@/lib/audio-track-timing";

export interface OfflineAudioTrack {
  id: string;
  name: string;
  data: ArrayBuffer;
  volume: number;
  startFrame: number;
  sceneId?: string;
  kind: "music" | "dialogue" | "foley";
}

export interface OfflineAudioScene {
  id: string;
  durationFrames: number;
}

export interface OfflineAudioMixOptions {
  scenes: readonly OfflineAudioScene[];
  tracks: readonly OfflineAudioTrack[];
  events: AudioCueEvent[];
  masterSfxVolume: number;
  fps?: number;
  sampleRate?: number;
  tailSeconds?: number;
}

export interface OfflineAudioMixResult {
  buffer: AudioBuffer;
  warnings: string[];
  durationSeconds: number;
}

function offlineAudioConstructor(): typeof OfflineAudioContext {
  if (typeof window === "undefined") throw new Error("Offline audio rendering is available only in a browser.");
  const constructor = window.OfflineAudioContext ?? (window as Window & { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!constructor) throw new Error("This browser does not support OfflineAudioContext. Use WebM export or a browser with offline audio support.");
  return constructor;
}

/** Render imported tracks and generated combat cues on an exact film-frame clock. */
export async function renderOfflineAudioMix(options: OfflineAudioMixOptions): Promise<OfflineAudioMixResult> {
  const fps = options.fps ?? 30;
  const sampleRate = options.sampleRate ?? 48000;
  const tailSeconds = options.tailSeconds ?? 0.55;
  if (!Number.isFinite(fps) || fps <= 0 || fps > 120) throw new RangeError("Offline audio FPS is invalid.");
  if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000) throw new RangeError("Offline audio sample rate is invalid.");
  if (!Number.isFinite(tailSeconds) || tailSeconds < 0 || tailSeconds > 3) throw new RangeError("Offline audio tail is invalid.");
  if (!Array.isArray(options.scenes) || !Array.isArray(options.tracks) || !Array.isArray(options.events)) {
    throw new TypeError("Offline audio scene, track and event collections must be arrays.");
  }
  if (options.tracks.length > 26) throw new RangeError("Offline audio supports up to 26 tracks.");
  if (options.events.length > 20_000) throw new RangeError("Offline audio contains too many combat sound events.");
  const sceneIds = new Set<string>();
  for (const scene of options.scenes) {
    if (!scene || typeof scene.id !== "string" || !scene.id.trim() || sceneIds.has(scene.id)
      || !Number.isInteger(scene.durationFrames) || scene.durationFrames < 1 || scene.durationFrames > 60 * fps) {
      throw new RangeError("Offline audio scene metadata is invalid or contains duplicate IDs.");
    }
    sceneIds.add(scene.id);
  }
  const filmFrames = options.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0);
  if (!Number.isInteger(filmFrames) || filmFrames < 1 || filmFrames > 60 * fps) throw new RangeError("Offline audio film duration is outside the 1–60 second limit.");
  const filmDuration = filmFrames / fps;
  const durationSeconds = filmDuration + tailSeconds;
  const sampleCount = Math.ceil(durationSeconds * sampleRate);
  const OfflineContext = offlineAudioConstructor();
  const context = new OfflineContext(2, sampleCount, sampleRate);
  const masterGain = context.createGain();
  const compressor = context.createDynamicsCompressor();
  masterGain.gain.value = 0.9;
  compressor.threshold.value = -5;
  compressor.knee.value = 8;
  compressor.ratio.value = 8;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.18;
  masterGain.connect(compressor);
  compressor.connect(context.destination);

  const sfxGain = context.createGain();
  sfxGain.gain.value = Math.max(0, Math.min(1, Number.isFinite(options.masterSfxVolume) ? options.masterSfxVolume : 0.75));
  sfxGain.connect(masterGain);
  const noiseBuffer = createCombatNoiseBuffer(context, 0.65);
  scheduleCombatAudio({ context, sfxGain, noiseBuffer }, options.events, fps, 0);

  const warnings: string[] = [];
  const timedScenes = options.scenes.map(({ id, durationFrames }) => ({ id, durationFrames }));
  let totalAudioBytes = 0;
  for (const candidate of options.tracks as readonly unknown[]) {
    const track = candidate as Partial<OfflineAudioTrack> | null;
    const trackName = typeof track?.name === "string" ? track.name.slice(0, 120) : "Audio track";
    if (!track || typeof track !== "object"
      || typeof track.id !== "string" || !track.id.trim()
      || typeof track.name !== "string" || !track.name.trim()
      || !["music", "dialogue", "foley"].includes(String(track.kind))
      || typeof track.startFrame !== "number" || !Number.isInteger(track.startFrame)
      || typeof track.volume !== "number" || !Number.isFinite(track.volume)) {
      warnings.push(`${trackName}: invalid timing, kind or volume metadata`);
      continue;
    }
    const sceneOffset = track.kind === "foley" && typeof track.sceneId === "string"
      ? getSceneFrameOffset(timedScenes, track.sceneId)
      : track.kind === "foley" ? null : 0;
    if (sceneOffset === null) {
      warnings.push(`${trackName}: unassigned scene`);
      continue;
    }
    if (!(track.data instanceof ArrayBuffer) || track.data.byteLength < 1) {
      warnings.push(`${trackName}: audio data is unavailable`);
      continue;
    }
    if (track.data.byteLength > 12 * 1024 * 1024
      || totalAudioBytes + track.data.byteLength > 72 * 1024 * 1024) {
      warnings.push(`${trackName}: audio data exceeds the offline export size limit`);
      continue;
    }
    totalAudioBytes += track.data.byteLength;
    const startFrame = Math.max(0, track.startFrame + sceneOffset);
    const startAt = startFrame / fps;
    if (startAt >= filmDuration) {
      warnings.push(`${trackName}: outside film range`);
      continue;
    }
    try {
      const decoded = await context.decodeAudioData(track.data.slice(0));
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = decoded;
      source.loop = track.kind === "music";
      gain.gain.value = Math.max(0, Math.min(1, track.volume));
      source.connect(gain);
      gain.connect(masterGain);
      source.start(startAt, 0);
      source.stop(durationSeconds);
    } catch {
      warnings.push(`${trackName}: could not decode`);
    }
  }

  const buffer = await context.startRendering();
  return { buffer, warnings, durationSeconds };
}
