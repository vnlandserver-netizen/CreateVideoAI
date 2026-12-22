const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const cache = new Map();

function load(relativePath) {
  const absolute = path.join(root, relativePath);
  if (cache.has(absolute)) return cache.get(absolute).exports;
  const source = fs.readFileSync(absolute, "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = { exports: {} };
  cache.set(absolute, mod);
  const localRequire = (request) => {
    if (request === "@/lib/audio-engine") return load("lib/audio-engine.ts");
    if (request === "@/lib/audio-track-timing") return load("lib/audio-track-timing.ts");
    return require(request);
  };
  new Function("require", "module", "exports", js)(localRequire, mod, mod.exports);
  return mod.exports;
}

class FakeParam {
  value = 0;
  setValueAtTime(value) { this.value = value; }
  exponentialRampToValueAtTime(value) { this.value = value; }
}
class FakeNode {
  constructor() { this.gain = new FakeParam(); this.frequency = new FakeParam(); this.threshold = new FakeParam(); this.knee = new FakeParam(); this.ratio = new FakeParam(); this.attack = new FakeParam(); this.release = new FakeParam(); this.type = ""; this.loop = false; this.buffer = null; }
  connect() {}
  start(...args) { FakeOfflineContext.starts.push({ type: this.kind, args }); }
  stop(...args) { FakeOfflineContext.stops.push({ type: this.kind, args }); }
}
class FakeOfflineContext {
  static starts = [];
  static stops = [];
  constructor(channels, length, sampleRate) {
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.currentTime = 0;
    this.destination = new FakeNode();
    FakeOfflineContext.starts = [];
    FakeOfflineContext.stops = [];
  }
  createGain() { return new FakeNode(); }
  createDynamicsCompressor() { return new FakeNode(); }
  createBuffer(_channels, length, sampleRate) {
    const channels = Array.from({ length: _channels }, () => new Float32Array(length));
    return { length, sampleRate, getChannelData: (channel) => channels[channel] };
  }
  createOscillator() { const node = new FakeNode(); node.kind = "oscillator"; return node; }
  createBufferSource() { const node = new FakeNode(); node.kind = "buffer-source"; return node; }
  createBiquadFilter() { const node = new FakeNode(); node.kind = "filter"; return node; }
  async decodeAudioData(data) {
    if (new Uint8Array(data)[0] === 255) throw new Error("bad audio");
    return { duration: 2, numberOfChannels: 2, sampleRate: 48000 };
  }
  async startRendering() {
    const channels = Array.from({ length: 2 }, () => new Float32Array(32));
    return { numberOfChannels: 2, length: 32, sampleRate: this.sampleRate, getChannelData: (channel) => channels[channel] };
  }
}

global.window = { OfflineAudioContext: FakeOfflineContext };

(async () => {
  const { renderOfflineAudioMix } = load("lib/offline-audio-mix.ts");
  const result = await renderOfflineAudioMix({
    scenes: [{ id: "scene-a", durationFrames: 24 }, { id: "scene-b", durationFrames: 24 }],
    tracks: [
      { id: "music", name: "music.wav", data: new Uint8Array([1]).buffer, volume: 0.5, startFrame: 0, kind: "music" },
      { id: "voice", name: "voice.wav", data: new Uint8Array([1]).buffer, volume: 0.8, startFrame: 4, kind: "dialogue" },
      { id: "foley", name: "impact.wav", data: new Uint8Array([1]).buffer, volume: 1, startFrame: 3, sceneId: "scene-b", kind: "foley" },
      { id: "orphan", name: "orphan.wav", data: new Uint8Array([1]).buffer, volume: 1, startFrame: 0, kind: "foley" },
      { id: "bad", name: "bad.wav", data: new Uint8Array([255]).buffer, volume: 1, startFrame: 0, kind: "dialogue" }
    ],
    events: [{ frame: 12, cue: "punch", intensity: 4, beatId: "beat-hit" }],
    masterSfxVolume: 0.7,
    fps: 24,
    sampleRate: 48000,
    tailSeconds: 0.55
  });

  assert.equal(result.durationSeconds, 2.55);
  assert.equal(result.buffer.sampleRate, 48000);
  assert.deepEqual(result.warnings.sort(), ["bad.wav: could not decode", "orphan.wav: unassigned scene"].sort());
  const starts = FakeOfflineContext.starts.filter((item) => item.type === "buffer-source").map((item) => item.args[0]).sort((a, b) => a - b);
  assert.ok(starts.some((time) => Math.abs(time - 0.1666667) < 1e-5), "dialogue should begin at its absolute frame offset");
  assert.ok(starts.some((time) => Math.abs(time - 1.125) < 1e-5), "scene-local Foley should begin after its scene offset");
  assert.ok(FakeOfflineContext.starts.some((item) => item.type === "oscillator" && Math.abs(item.args[0] - 0.5) < 1e-6), "combat SFX should be scheduled at the exact frame timestamp");

  await assert.rejects(() => renderOfflineAudioMix({ scenes: [], tracks: [], events: [], masterSfxVolume: 1 }), /film duration/);
  await assert.rejects(() => renderOfflineAudioMix({ scenes: [{ id: "same", durationFrames: 24 }, { id: "same", durationFrames: 24 }], tracks: [], events: [], masterSfxVolume: 1 }), /duplicate IDs/);
  await assert.rejects(() => renderOfflineAudioMix({ scenes: [{ id: "bad", durationFrames: 0 }], tracks: [], events: [], masterSfxVolume: 1 }), /scene metadata/);
  const malformedTracks = await renderOfflineAudioMix({
    scenes: [{ id: "scene-a", durationFrames: 24 }],
    tracks: [null, { id: "wrong-kind", name: "wrong-kind.wav", kind: "video", startFrame: 0, volume: 1, data: new ArrayBuffer(1) }],
    events: [],
    masterSfxVolume: 1
  });
  assert.equal(malformedTracks.warnings.length, 2, "malformed/null tracks must be reported without crashing the export");
  await assert.rejects(() => renderOfflineAudioMix({
    scenes: [{ id: "scene-a", durationFrames: 24 }],
    tracks: Array.from({ length: 27 }, (_, index) => ({ id: `t${index}`, name: `t${index}.wav`, kind: "music", startFrame: 0, volume: 1, data: new ArrayBuffer(1) })),
    events: [], masterSfxVolume: 1
  }), /up to 26 tracks/);
  await assert.rejects(() => renderOfflineAudioMix({
    scenes: [{ id: "scene-a", durationFrames: 24 }], tracks: [],
    events: Array.from({ length: 20_001 }, () => ({ frame: 0, cue: "punch", intensity: 1 })),
    masterSfxVolume: 1
  }), /too many combat sound events/);
  console.log("Offline audio mix tests passed (absolute timing, scene-bound Foley, deterministic SFX scheduling, malformed-track recovery, decode warnings, event/track limits and invalid metadata).");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => { delete global.window; });
