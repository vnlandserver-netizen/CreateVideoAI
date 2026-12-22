const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "lib/timeline-operations.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
}).outputText;
const loadedModule = { exports: {} };
new Function("require", "module", "exports", compiled)((request) => request === "@/lib/types" ? {} : require(request), loadedModule, loadedModule.exports);
const { buildTimelineTracks, rippleInsertSceneFrames, rippleDeleteSceneFrames } = loadedModule.exports;
const pose = {
  rootX: 420, rootY: 340, rootRotation: 0, headRotation: 0, torsoRotation: 0,
  leftUpperArm: -30, leftForearm: 10, rightUpperArm: 30, rightForearm: -10,
  leftThigh: -8, leftShin: 12, rightThigh: 8, rightShin: -12
};
const scene = {
  id: "scene-1", title: "Test", durationFrames: 240, summary: "timeline test",
  beats: [
    { id: "b1", startFrame: 0, endFrame: 40, actor: "vector", action: "Punch", move: "jab", target: "raze", effect: "impact", impact: 3 },
    { id: "b2", startFrame: 100, endFrame: 140, actor: "raze", action: "Kick", move: "roundhouse", target: "vector", effect: "trail", impact: 4 }
  ],
  rigKeyframes: [
    { id: "v0", frame: 0, actor: "vector", label: "V0", easing: "linear", pose },
    { id: "v1", frame: 80, actor: "vector", label: "V1", easing: "linear", pose },
    { id: "r0", frame: 0, actor: "raze", label: "R0", easing: "linear", pose },
    { id: "r1", frame: 180, actor: "raze", label: "R1", easing: "linear", pose }
  ],
  drawingCels: [{ id: "cel-v", frame: 60, actor: "vector", strokes: [] }],
  cameraKeyframes: [{ frame: 0, x: 480 }, { frame: 239, x: 500 }],
  characterStyleKeyframes: [{ id: "style-1", frame: 30, actor: "vector", faceStyle: "eyes", handStyle: "fist" }]
};
const keys = scene.rigKeyframes;
const tracks = buildTimelineTracks(scene, keys);
assert.ok(tracks.some((track) => track.id === "vector-keys" && track.markers.length === 2));
assert.ok(tracks.some((track) => track.id === "beats" && track.markers.length === 2));
const inserted = rippleInsertSceneFrames(scene, 90, 5);
assert.ok(!("error" in inserted), "valid ripple insert should succeed");
assert.equal(inserted.scene.durationFrames, 245);
assert.equal(inserted.scene.beats[1].startFrame, 105);
assert.equal(inserted.scene.rigKeyframes.find((key) => key.id === "r1").frame, 185);
assert.equal(inserted.scene.drawingCels[0].frame, 60);
assert.equal(inserted.scene.cameraKeyframes.find((key) => key.frame === 244)?.frame, 244);
const deleted = rippleDeleteSceneFrames(inserted.scene, 20, 24);
assert.ok(!("error" in deleted), "valid ripple delete should succeed");
assert.equal(deleted.scene.durationFrames, 240);
assert.equal(deleted.scene.beats[0].startFrame, 0);
assert.equal(deleted.scene.beats[1].startFrame, 100);
assert.ok(deleted.scene.rigKeyframes.some((key) => key.actor === "vector"));
assert.ok(deleted.scene.rigKeyframes.some((key) => key.actor === "raze"));
assert.ok(deleted.scene.cameraKeyframes.some((key) => key.frame === 0));
assert.ok(deleted.scene.cameraKeyframes.some((key) => key.frame === 239));
assert.ok("error" in rippleInsertSceneFrames(scene, -1, 1));
assert.ok("error" in rippleDeleteSceneFrames(scene, 0, 219), "ripple delete should preserve minimum scene duration");
console.log("Timeline operation tests passed (track indexing, ripple insert/delete and required actor/camera key recovery).");
