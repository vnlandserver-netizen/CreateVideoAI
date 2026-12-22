const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const cache = new Map();
function loadTs(relativePath) {
  const absolute = path.join(root, relativePath);
  if (cache.has(absolute)) return cache.get(absolute).exports;
  const source = fs.readFileSync(absolute, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
  }).outputText;
  const module = { exports: {} };
  cache.set(absolute, module);
  const localRequire = (request) => {
    if (request === "@/lib/beat-metadata") return loadTs("lib/beat-metadata.ts");
    if (request === "@/lib/fight-choreography") return loadTs("lib/fight-choreography.ts");
    if (request === "@/lib/types") return {};
    return require(request);
  };
  new Function("require", "module", "exports", compiled)(localRequire, module, module.exports);
  return module.exports;
}

const { buildAudioCueEvents } = loadTs("lib/audio-cues.ts");
const scenes = [
  { id: "s1", title: "One", durationFrames: 48, summary: "First", beats: [
    { id: "dash", startFrame: 0, endFrame: 20, actor: "vector", action: "Dash", move: "rush", target: "raze", effect: "speed trail", impact: 2, sound: "whoosh", contactRatio: 0.6 },
    { id: "hit", startFrame: 20, endFrame: 44, actor: "vector", action: "Punch", move: "direct strike", target: "raze", effect: "impact flash", impact: 4, sound: "punch", contactRatio: 0.7 }
  ] },
  { id: "s2", title: "Two", durationFrames: 72, summary: "Second", beats: [
    { id: "blast", startFrame: 10, endFrame: 40, actor: "raze", action: "Energy blast", move: "charged explosion", target: "vector", effect: "shockwave", impact: 5 }
  ] }
];
const events = buildAudioCueEvents(scenes, 24);
assert.deepEqual(events.map((event) => event.cue), ["whoosh", "punch", "explosion"], "audio cues should be inferred when legacy beats omit the new sound field");
assert.equal(events[0].frame, 2, "movement whoosh should occur near the beat start");
assert.equal(events[1].frame, 37, "impact sound should align to contactRatio");
assert.equal(events[2].frame, 48 + 10 + Math.round(30 * 0.68), "second-scene cue must include the cumulative previous-scene frame offset");
assert.equal(buildAudioCueEvents(scenes, 0).length, 0, "invalid FPS must produce no schedule");
console.log("Audio cue tests passed (legacy cue inference, contact synchronization and full-film scene offsets).");
