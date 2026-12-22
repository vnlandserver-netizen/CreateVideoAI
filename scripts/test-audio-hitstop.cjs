const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const cache = new Map();
function loadTs(relativePath) {
  const absolutePath = path.join(root, relativePath);
  if (cache.has(absolutePath)) return cache.get(absolutePath).exports;
  const compiled = ts.transpileModule(fs.readFileSync(absolutePath, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
  }).outputText;
  const module = { exports: {} };
  cache.set(absolutePath, module);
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
const hit = { id: "hit", startFrame: 0, endFrame: 24, actor: "vector", action: "Punch", move: "jab", target: "raze", effect: "impact", impact: 4, contactRatio: 0.5, hitStopFrames: 3, sound: "punch" };
const kick = { id: "kick", startFrame: 0, endFrame: 20, actor: "raze", action: "Kick", move: "roundhouse", target: "vector", effect: "trail", impact: 3, contactRatio: 0.5, sound: "kick" };
const scenes = [
  { id: "one", title: "One", durationFrames: 120, summary: "", beats: [hit] },
  { id: "two", title: "Two", durationFrames: 120, summary: "", beats: [kick] }
];
const events = buildAudioCueEvents(scenes, 24);
assert.equal(events.length, 2);
assert.equal(events.find((event) => event.beatId === "hit").frame, 12);
assert.equal(events.find((event) => event.beatId === "kick").frame, 133,
  "following scene sound cues must include preceding scene hit-stop output frames");
console.log("Audio hit-stop sync tests passed (combat cue and scene offsets follow the output timeline).");
