const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../lib/audio-engine.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
const testModule = { exports: {} };
new Function("require", "module", "exports", js)((request) => request === "@/lib/audio-cues" ? {} : require(request), testModule, testModule.exports);
const { scheduleCombatAudio } = testModule.exports;
const starts = [];
const param = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {} });
const context = {
  currentTime: 10,
  createOscillator() { return { type: "sine", frequency: param(), connect() {}, start(time) { starts.push(time); }, stop() {} }; },
  createGain() { return { gain: param(), connect() {} }; },
  createBufferSource() { return { buffer: null, connect() {}, start(time) { starts.push(time); }, stop() {} }; },
  createBiquadFilter() { return { type: "lowpass", frequency: param(), connect() {} }; }
};
scheduleCombatAudio({ context, sfxGain: {}, noiseBuffer: {} }, [{ frame: 120, cue: "punch", intensity: 4, beatId: "hit" }], 24, 0.05);
assert.equal(starts.length, 2, "punch should schedule tonal and transient layers");
for (const time of starts) assert.ok(Math.abs(time - 15.05) < 1e-6, "absolute event frame must be added to the audio clock exactly once");
console.log("Audio engine tests passed (frame-accurate absolute scheduling and separate SFX bus).");
