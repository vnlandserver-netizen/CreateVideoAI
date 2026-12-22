import type { AudioCueEvent } from "@/lib/audio-cues";

export interface CombatAudioScheduler {
  context: BaseAudioContext;
  sfxGain: GainNode;
  noiseBuffer: AudioBuffer;
}

export interface CombatAudioBus extends CombatAudioScheduler {
  context: AudioContext;
  destination: MediaStreamAudioDestinationNode;
  stream: MediaStream;
  masterGain: GainNode;
}

export function createCombatNoiseBuffer(context: BaseAudioContext, durationSeconds: number): AudioBuffer {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 10) {
    throw new RangeError("Combat noise buffer duration must be between 0 and 10 seconds.");
  }
  if (!Number.isFinite(context.sampleRate) || context.sampleRate < 8000 || context.sampleRate > 192000) {
    throw new RangeError("Combat audio context sample rate is invalid.");
  }
  const length = Math.max(1, Math.ceil(context.sampleRate * durationSeconds));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  // A repeatable pseudo-random sequence keeps the synthesized effects deterministic.
  let seed = 0x51f15e;
  for (let index = 0; index < length; index += 1) {
    seed = (seed * 16807) % 2147483647;
    data[index] = (seed / 1073741823.5) - 1;
  }
  return buffer;
}

function scheduleTone(
  context: BaseAudioContext,
  destination: AudioNode,
  startAt: number,
  frequency: number,
  endFrequency: number,
  duration: number,
  amplitude: number,
  type: OscillatorType = "sine"
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(Math.max(20, frequency), startAt);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), startAt + duration);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, amplitude), startAt + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain);
  gain.connect(destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.015);
}

function scheduleNoise(
  context: BaseAudioContext,
  destination: AudioNode,
  noiseBuffer: AudioBuffer,
  startAt: number,
  duration: number,
  amplitude: number,
  filterType: BiquadFilterType = "lowpass",
  cutoff = 1800
) {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  source.buffer = noiseBuffer;
  filter.type = filterType;
  filter.frequency.setValueAtTime(cutoff, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, amplitude), startAt + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  source.start(startAt, 0, duration);
  source.stop(startAt + duration + 0.01);
}

/** Schedule lightweight synthesized combat SFX into a MediaStream audio track. */
export function scheduleCombatAudio(bus: CombatAudioScheduler, events: AudioCueEvent[], fps = 30, leadSeconds = 0.03): void {
  if (!Number.isFinite(fps) || fps <= 0 || !Number.isFinite(leadSeconds) || leadSeconds < 0 || leadSeconds > 0.25) return;
  const { context, sfxGain, noiseBuffer } = bus;
  const baseTime = context.currentTime + leadSeconds;
  for (const event of events) {
    if (!event || !Number.isInteger(event.frame) || event.frame < 0 || !Number.isFinite(event.intensity)) continue;
    const at = baseTime + event.frame / fps;
    if (!Number.isFinite(at)) continue;
    const strength = Math.max(1, Math.min(5, event.intensity)) / 5;
    switch (event.cue) {
      case "whoosh":
        scheduleNoise(context, sfxGain, noiseBuffer, at, 0.16, 0.045 + strength * 0.045, "highpass", 900);
        break;
      case "punch":
        scheduleTone(context, sfxGain, at, 112 - strength * 18, 44, 0.14, 0.10 + strength * 0.12, "sine");
        scheduleNoise(context, sfxGain, noiseBuffer, at, 0.055, 0.035 + strength * 0.045, "highpass", 2800);
        break;
      case "kick":
        scheduleTone(context, sfxGain, at, 88 - strength * 16, 34, 0.19, 0.12 + strength * 0.13, "triangle");
        scheduleNoise(context, sfxGain, noiseBuffer, at, 0.075, 0.035 + strength * 0.04, "lowpass", 1100);
        break;
      case "block":
        scheduleTone(context, sfxGain, at, 520, 180, 0.11, 0.07 + strength * 0.07, "square");
        scheduleNoise(context, sfxGain, noiseBuffer, at, 0.07, 0.04 + strength * 0.04, "highpass", 3600);
        break;
      case "energy":
        scheduleTone(context, sfxGain, at, 180, 720, 0.28, 0.055 + strength * 0.08, "sawtooth");
        break;
      case "explosion":
        scheduleTone(context, sfxGain, at, 68, 26, 0.42, 0.13 + strength * 0.16, "sine");
        scheduleNoise(context, sfxGain, noiseBuffer, at, 0.32, 0.07 + strength * 0.09, "lowpass", 850);
        break;
      case "footstep":
        scheduleTone(context, sfxGain, at, 94, 52, 0.075, 0.035 + strength * 0.04, "triangle");
        break;
    }
  }
}

export async function createCombatAudioBus(volume = 0.75, monitor = false): Promise<CombatAudioBus> {
  const AudioContextConstructor = window.AudioContext;
  if (!AudioContextConstructor) throw new Error("Web Audio is not supported in this browser.");
  const context = new AudioContextConstructor();
  const destination = context.createMediaStreamDestination();
  const masterGain = context.createGain();
  const sfxGain = context.createGain();
  masterGain.gain.value = 1;
  sfxGain.gain.value = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.75));
  sfxGain.connect(masterGain);
  masterGain.connect(destination);
  if (monitor) masterGain.connect(context.destination);
  await context.resume();
  return { context, destination, stream: destination.stream, masterGain, sfxGain, noiseBuffer: createCombatNoiseBuffer(context, 0.65) };
}
