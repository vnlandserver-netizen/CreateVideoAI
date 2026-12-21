const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../lib/audio-track-timing.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const testModule = { exports: {} };
new Function("module", "exports", js)(testModule, testModule.exports);
const { clampSceneLocalAudioFrame, getSceneFrameOffset, resolveSceneLocalAudioFrame, getUnassignedAudioTrackIds } = testModule.exports;
const scenes = [
  { id: "scene-1", durationFrames: 120 },
  { id: "scene-2", durationFrames: 240 },
  { id: "scene-3", durationFrames: 96 }
];
assert.equal(getSceneFrameOffset(scenes, "scene-1"), 0);
assert.equal(getSceneFrameOffset(scenes, "scene-2"), 120);
assert.equal(getSceneFrameOffset(scenes, "scene-3"), 360);
assert.equal(resolveSceneLocalAudioFrame(scenes, "scene-3", 40), 400, "scene 3 local frame 40 must map after the first two scenes");
assert.equal(clampSceneLocalAudioFrame(scenes, "scene-3", 999), 95, "timeline dragging must clamp inside the active scene, not the whole film");
assert.equal(resolveSceneLocalAudioFrame(scenes, "scene-3", 999), 455, "local frames must be clamped inside the owner scene");
assert.equal(clampSceneLocalAudioFrame(scenes, "scene-2", -12), 0, "negative timeline frames must clamp to scene start");
assert.equal(resolveSceneLocalAudioFrame(scenes, "missing", 5), null, "deleted scene audio must not silently play at film start");
const reordered = [scenes[2], scenes[0], scenes[1]];
assert.equal(resolveSceneLocalAudioFrame(reordered, "scene-3", 40), 40, "audio must follow the scene ID after scene reorder");
assert.equal(resolveSceneLocalAudioFrame(scenes, "scene-2", Number.NaN), null);
assert.equal(clampSceneLocalAudioFrame(scenes, "missing", 5), null, "audio controls must reject removed scene IDs");
console.log("Audio track timing tests passed (scene-local to film-global offsets, reorder, bounds and deleted-scene safety).");

const audioTracks = [
  { id: "live-1", sceneId: "scene-1" },
  { id: "orphan-1", sceneId: "deleted-scene" },
  { id: "unassigned-1" }
];
assert.deepEqual(getUnassignedAudioTrackIds(scenes, audioTracks), ["orphan-1", "unassigned-1"], "deleted-scene and legacy scene-less Foley clips must remain discoverable for recovery");
assert.deepEqual(getUnassignedAudioTrackIds(scenes, audioTracks.slice(0, 1)), [], "valid scene-bound Foley clips must not be marked unassigned");
