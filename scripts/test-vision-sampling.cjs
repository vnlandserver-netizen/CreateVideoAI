const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../lib/vision-sampling.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = { exports: {} };
new Function("require", "module", "exports", js)((request) => request === "@/lib/types" ? {} : require(request), loaded, loaded.exports);
const { selectVisionSampleFrames } = loaded.exports;
const beats = [
  { startFrame: 20, endFrame: 40, contactRatio: 0.5, impact: 2 },
  { startFrame: 120, endFrame: 180, contactRatio: 0.6, impact: 5 },
  { startFrame: 300, endFrame: 340, contactRatio: 0.7, impact: 4 }
];
const frames = selectVisionSampleFrames(480, beats, 8);
assert.equal(frames.length, 8, "long scenes should use the full visual review budget");
assert.equal(frames[0], 0);
assert.equal(frames.at(-1), 479);
assert.deepEqual(frames, [...new Set(frames)].sort((a, b) => a - b), "samples must be unique and chronological");
assert.ok(frames.includes(156), "highest-impact contact frame should be retained");
assert.ok(frames.includes(328), "second-highest-impact contact frame should be retained");
assert.ok(selectVisionSampleFrames(3, beats, 8).length === 3, "short scenes should not request duplicate frames");
assert.deepEqual(selectVisionSampleFrames(0, beats, 8), []);
assert.ok(selectVisionSampleFrames(100, beats, 99).length <= 8, "sample count must remain within the API cap");
console.log("Vision sampling tests passed (endpoints, impact priority, temporal coverage and API limits).");
