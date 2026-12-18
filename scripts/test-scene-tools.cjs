const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "lib/scene-tools.ts"), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const loadedModule = { exports: {} };
new Function("require", "module", "exports", compiled)((request) => request === "@/lib/types" ? {} : require(request), loadedModule, loadedModule.exports);
const { duplicateSceneAt, deleteSceneAt, moveSceneTo } = loadedModule.exports;
const storyboard = {
  title: "Test", logline: "Test", durationSeconds: 10, characters: ["vector", "raze"],
  scenes: [0, 1].map((n) => ({
    id: `scene-${n}`, title: `Scene ${n}`, durationFrames: 120, summary: "Test scene",
    beats: [{ id: `beat-${n}`, startFrame: 0, endFrame: 60, actor: "vector", action: "Punch", move: "dash", target: "raze", effect: "flash", impact: 3 }],
    rigKeyframes: [{ id: `key-${n}`, frame: 0, actor: "vector", label: "Start", easing: "linear", pose: { rootX: 300, rootY: 400, rootRotation: 0, headRotation: 0, torsoRotation: 0, leftUpperArm: 0, leftForearm: 0, rightUpperArm: 0, rightForearm: 0, leftThigh: 0, leftShin: 0, rightThigh: 0, rightShin: 0 } }]
  }))
};
let id = 0;
const createId = (kind) => `${kind}-generated-${++id}`;
const duplicated = duplicateSceneAt(storyboard, 0, createId);
assert.equal(duplicated.ok, true);
assert.equal(duplicated.activeIndex, 1);
assert.equal(duplicated.storyboard.durationSeconds, 15);
assert.notEqual(duplicated.storyboard.scenes[1].id, storyboard.scenes[0].id);
assert.notEqual(duplicated.storyboard.scenes[1].beats[0].id, storyboard.scenes[0].beats[0].id);
assert.notEqual(duplicated.storyboard.scenes[1].rigKeyframes[0].id, storyboard.scenes[0].rigKeyframes[0].id);

const fractionalSceneStory = {
  ...storyboard,
  durationSeconds: 10,
  scenes: [
    { ...storyboard.scenes[0], id: "fractional-a", durationFrames: 160,
      beats: [{ ...storyboard.scenes[0].beats[0], id: "fractional-beat", startFrame: 0, endFrame: 80 }],
      rigKeyframes: [{ ...storyboard.scenes[0].rigKeyframes[0], id: "fractional-key", frame: 80 }] },
    { ...storyboard.scenes[1], id: "fractional-b", durationFrames: 80,
      beats: [{ ...storyboard.scenes[1].beats[0], id: "fractional-beat-2", startFrame: 0, endFrame: 79 }] }
  ]
};
const fractionalCopy = duplicateSceneAt(fractionalSceneStory, 0, createId);
assert.equal(fractionalCopy.ok, true);
assert.equal(fractionalCopy.storyboard.scenes[1].durationFrames, 168, "fractional scene duplicates should round up to a whole-second frame count");
assert.equal(fractionalCopy.storyboard.durationSeconds, 17, "duplicating a fractional-length scene should preserve integer-second project duration");
assert.equal(fractionalCopy.storyboard.scenes[1].beats[0].endFrame, 84, "duplicate beat timing should scale with copied scene duration");
assert.equal(fractionalCopy.storyboard.scenes[1].rigKeyframes[0].frame, 84, "duplicate rig timing should scale with copied scene duration");

const moved = moveSceneTo(duplicated.storyboard, 1, 2);
assert.equal(moved.ok, true);
assert.equal(moved.activeIndex, 2);
const deleted = deleteSceneAt(moved.storyboard, 2);
assert.equal(deleted.ok, true);
assert.equal(deleted.storyboard.durationSeconds, 10);
assert.equal(deleteSceneAt({ ...storyboard, scenes: [storyboard.scenes[0]] }, 0).error, "last-scene");
assert.equal(duplicateSceneAt({ ...storyboard, scenes: Array.from({ length: 6 }, (_, i) => ({ ...storyboard.scenes[0], id: `s-${i}` })) }, 0, createId).error, "scene-limit");
const long = { ...storyboard, scenes: Array.from({ length: 5 }, (_, i) => ({ ...storyboard.scenes[0], id: `s-${i}`, durationFrames: 288 })) };
assert.equal(duplicateSceneAt(long, 0, createId).error, "duration-limit");
assert.equal(moveSceneTo(storyboard, -1, 0).error, "invalid-index");
console.log("Scene tools tests passed (duplicate with unique IDs, reorder, delete, duration recalc and mutation bounds).");
