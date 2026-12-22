const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "lib/scene-tools.ts"), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const loadedModule = { exports: {} };
new Function("require", "module", "exports", compiled)((request) => request === "@/lib/types" ? {} : request === "@/lib/frame-rate" ? (() => { const helperSource = fs.readFileSync(path.join(__dirname, "..", "lib/frame-rate.ts"), "utf8"); const helperJs = ts.transpileModule(helperSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText; const helperModule = { exports: {} }; new Function("require", "module", "exports", helperJs)(require, helperModule, helperModule.exports); return helperModule.exports; })() : require(request), loadedModule, loadedModule.exports);
const { duplicateSceneAt, deleteSceneAt, moveSceneTo } = loadedModule.exports;
const makePose = () => ({ rootX: 300, rootY: 400, rootRotation: 0, headRotation: 0, torsoRotation: 0, leftUpperArm: 0, leftForearm: 0, rightUpperArm: 0, rightForearm: 0, leftThigh: 0, leftShin: 0, rightThigh: 0, rightShin: 0 });
const storyboard = {
  title: "Test", logline: "Test", durationSeconds: 10, characters: ["vector", "raze"],
  scenes: [0, 1].map((n) => ({
    id: `scene-${n}`, title: `Scene ${n}`, durationFrames: 120, summary: "Test scene",
    beats: [{ id: `beat-${n}`, startFrame: 0, endFrame: 60, actor: "vector", action: "Punch", move: "dash", target: "raze", effect: "flash", impact: 3,
      vfx: ["impact-burst"], actorPose: makePose(), targetPose: { ...makePose(), rootX: 600 },
      combatZones: { enabled: true, hitRadius: 24, hurtRadius: 26 } }],
    rigKeyframes: [{ id: `key-${n}`, frame: 0, actor: "vector", label: "Start", easing: "linear", pose: makePose(), footLocks: { leftFoot: { x: 290, y: 450 } }, motionCurve: { type: "bezier", control1X: 1, control1Y: 2, control2X: 3, control2Y: 4 } }],
    cameraKeyframes: [{ frame: 0, x: 480, y: 270, zoom: 1, roll: 0, shot: "wide", angle: "eye-level", move: "static" }, { frame: 119, x: 520, y: 270, zoom: 1.2, roll: 0, shot: "medium", angle: "eye-level", move: "track" }],
    environmentProps: [{ id: `prop-${n}`, type: "crate", x: 400, y: 390, width: 80, height: 80, color: "#778899", label: "Crate" }]
  }))
};
let id = 0;
const createId = (kind) => `${kind}-generated-${++id}`;
const duplicated = duplicateSceneAt(storyboard, 0, createId);
assert.equal(duplicated.ok, true);
assert.equal(duplicated.activeIndex, 1);
assert.equal(duplicated.storyboard.durationSeconds, 15);
const original = storyboard.scenes[0];
const copy = duplicated.storyboard.scenes[1];
assert.notEqual(copy.id, original.id);
assert.notEqual(copy.beats[0].id, original.beats[0].id);
assert.notEqual(copy.rigKeyframes[0].id, original.rigKeyframes[0].id);
assert.notEqual(copy.beats[0].vfx, original.beats[0].vfx, "duplicate beat arrays must not share nested references");
assert.notEqual(copy.beats[0].actorPose, original.beats[0].actorPose, "duplicate actor poses must be deep-cloned");
assert.notEqual(copy.beats[0].combatZones, original.beats[0].combatZones, "duplicate combat zones must be deep-cloned");
assert.notEqual(copy.rigKeyframes[0].pose, original.rigKeyframes[0].pose, "duplicate rig poses must be deep-cloned");
assert.notEqual(copy.rigKeyframes[0].footLocks, original.rigKeyframes[0].footLocks, "duplicate foot anchors must be deep-cloned");
assert.notEqual(copy.rigKeyframes[0].motionCurve, original.rigKeyframes[0].motionCurve, "duplicate motion curves must be deep-cloned");
assert.notEqual(copy.environmentProps, original.environmentProps, "duplicate props array must be independent");
assert.notEqual(copy.cameraKeyframes, original.cameraKeyframes, "duplicate camera timeline must be independent");
copy.beats[0].actorPose.rootX = 700;
copy.beats[0].vfx.push("dust");
copy.beats[0].combatZones.hitRadius = 70;
copy.rigKeyframes[0].pose.rootX = 700;
copy.rigKeyframes[0].footLocks.leftFoot.x = 700;
copy.rigKeyframes[0].motionCurve.control1X = 100;
copy.environmentProps[0].x = 700;
copy.cameraKeyframes[0].x = 700;
assert.equal(original.beats[0].actorPose.rootX, 300, "editing a duplicate pose must not mutate the source scene");
assert.deepEqual(original.beats[0].vfx, ["impact-burst"], "editing duplicated VFX must not mutate the source beat");
assert.equal(original.beats[0].combatZones.hitRadius, 24, "editing duplicated hit zones must not mutate the source beat");
assert.equal(original.rigKeyframes[0].pose.rootX, 300, "editing a duplicate rig must not mutate the source rig");
assert.equal(original.rigKeyframes[0].footLocks.leftFoot.x, 290, "editing a duplicate foot lock must not mutate the source keyframe");
assert.equal(original.rigKeyframes[0].motionCurve.control1X, 1, "editing duplicated trajectories must not mutate the source keyframe");
assert.equal(original.environmentProps[0].x, 400, "editing a duplicate prop must not mutate the source scene");
assert.equal(original.cameraKeyframes[0].x, 480, "editing a duplicate camera key must not mutate the source scene");

const fractionalSceneStory = {
  ...storyboard,
  durationSeconds: 10,
  scenes: [
    { ...structuredClone(original), id: "fractional-a", durationFrames: 160,
      beats: [{ ...structuredClone(original.beats[0]), id: "fractional-beat", startFrame: 0, endFrame: 80 }],
      rigKeyframes: [{ ...structuredClone(original.rigKeyframes[0]), id: "fractional-key", frame: 80 }],
      cameraKeyframes: [{ frame: 0, x: 480, y: 270, zoom: 1, roll: 0, shot: "wide", angle: "eye-level", move: "static" }, { frame: 159, x: 500, y: 270, zoom: 1.1, roll: 0, shot: "medium", angle: "eye-level", move: "track" }] },
    { ...structuredClone(storyboard.scenes[1]), id: "fractional-b", durationFrames: 80,
      beats: [{ ...structuredClone(storyboard.scenes[1].beats[0]), id: "fractional-beat-2", startFrame: 0, endFrame: 79 }] }
  ]
};
const fractionalCopy = duplicateSceneAt(fractionalSceneStory, 0, createId);
assert.equal(fractionalCopy.ok, true);
assert.equal(fractionalCopy.storyboard.scenes[1].durationFrames, 160, "fractional scene duplicates should preserve the exact source frame count");
assert.equal(fractionalCopy.storyboard.durationSeconds, 400 / 24, "duplicating a fractional-length scene should preserve frame-accurate project duration");
assert.equal(fractionalCopy.storyboard.scenes[1].beats[0].endFrame, 80, "duplicate beat timing should preserve source frame timing");
assert.equal(fractionalCopy.storyboard.scenes[1].rigKeyframes[0].frame, 80, "duplicate rig timing should preserve source frame timing");
assert.equal(fractionalCopy.storyboard.scenes[1].cameraKeyframes[1].frame, 159, "duplicate camera timeline must remain inside the copied scene");

const moved = moveSceneTo(duplicated.storyboard, 1, 2);
assert.equal(moved.ok, true);
assert.equal(moved.activeIndex, 2);
const deleted = deleteSceneAt(moved.storyboard, 2);
assert.equal(deleted.ok, true);
assert.equal(deleted.storyboard.durationSeconds, 10);
assert.equal(deleteSceneAt({ ...storyboard, scenes: [storyboard.scenes[0]] }, 0).error, "last-scene");
assert.equal(duplicateSceneAt({ ...storyboard, scenes: Array.from({ length: 6 }, (_, i) => ({ ...structuredClone(original), id: `s-${i}` })) }, 0, createId).error, "scene-limit");
const long = { ...storyboard, scenes: Array.from({ length: 5 }, (_, i) => ({ ...structuredClone(original), id: `s-${i}`, durationFrames: 288 })) };
assert.equal(duplicateSceneAt(long, 0, createId).error, "duration-limit");
assert.equal(moveSceneTo(storyboard, -1, 0).error, "invalid-index");
console.log("Scene tools tests passed (deep duplicate isolation, unique IDs, camera/beat/rig timelines, reorder, delete and mutation bounds).");
