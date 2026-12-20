const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../lib/camera.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const loadedModule = { exports: {} };
vm.runInNewContext(js, { module: loadedModule, exports: loadedModule.exports, Math, Number, Map, Set, Object, Array }, { filename: "camera.ts" });
const { evaluateCamera, cameraWorldToScreen, cameraScreenToWorld, normalizeCameraKeyframes, cameraTimelineSpansScene, DEFAULT_CAMERA_STATE, SHOT_ZOOM } = loadedModule.exports;
const keys = [
  { frame: 0, x: 480, y: 270, zoom: 1, roll: 0, shot: "wide", angle: "eye-level", move: "static" },
  { frame: 24, x: 600, y: 300, zoom: 1.5, roll: 8, shot: "close-up", angle: "low-angle", move: "push-in" }
];
assert.deepEqual(Object.keys(evaluateCamera([], 12)).sort(), Object.keys(DEFAULT_CAMERA_STATE).sort());
const start = evaluateCamera(keys, 0);
const middle = evaluateCamera(keys, 12);
const end = evaluateCamera(keys, 24);
assert.equal(start.x, 480);
assert.ok(middle.x > 480 && middle.x < 600);
assert.ok(middle.zoom > 1 && middle.zoom < 1.5);
const staticKeys = [{ ...keys[0], x: 480, move: "static" }, { ...keys[1], x: 700, move: "static" }];
assert.equal(evaluateCamera(staticKeys, 12).x, 480, "static camera transitions must hold their framing until the next key");
assert.equal(evaluateCamera(staticKeys, 24).x, 700, "static camera cuts should apply exactly on the destination frame");
assert.equal(end.shot, "close-up");
const angleKeys = [
  { ...keys[0], x: 480, y: 270, zoom: 1, roll: 0, angle: "eye-level" },
  { ...keys[1], x: 480, y: 270, zoom: 1, roll: 0, angle: "low-angle", move: "track" }
];
const beforeAngleMidpoint = evaluateCamera(angleKeys, 11);
const afterAngleMidpoint = evaluateCamera(angleKeys, 12);
assert.ok(beforeAngleMidpoint.angleBlend > 0 && beforeAngleMidpoint.angleBlend < 1, "camera angle projection should blend continuously during a move");
assert.ok(afterAngleMidpoint.angleBlend > beforeAngleMidpoint.angleBlend, "angle blend should advance monotonically");
const midpointPointA = cameraWorldToScreen({ x: 480, y: 0 }, beforeAngleMidpoint, 11);
const midpointPointB = cameraWorldToScreen({ x: 480, y: 0 }, afterAngleMidpoint, 12);
assert.ok(Math.abs(midpointPointB.y - midpointPointA.y) < 10, "camera angle should not snap abruptly at the midpoint");
assert.equal(evaluateCamera(angleKeys, 24).angleBlend, 1, "destination camera angle should be fully applied at its key");
assert.equal(evaluateCamera([{ ...keys[0], move: "static" }, { ...keys[1], move: "whip-pan" }], 12).move, "whip-pan", "the destination key defines the incoming transition");
const world = { x: 712, y: 144 };
const shakeKeys = [{ ...keys[0], frame: 0, move: "static" }, { ...keys[1], frame: 24, move: "shake" }];
const impactCamera = evaluateCamera(shakeKeys, 24);
const beforeShake = evaluateCamera(shakeKeys, 8);
const afterShake = evaluateCamera(shakeKeys, 32);
const decayShake = evaluateCamera(shakeKeys, 28);
assert.equal(impactCamera.shakeAmount, 1, "shake should peak at its authored impact key");
assert.equal(beforeShake.shakeAmount, 0, "shake should not contaminate the entire incoming camera transition");
assert.equal(afterShake.shakeAmount, 0, "shake should decay after the short impact accent");
assert.ok(decayShake.shakeAmount > 0 && decayShake.shakeAmount < 1, "shake should fade out smoothly over its short pulse");
const shaken = cameraWorldToScreen(world, impactCamera, 24);
const unshaken = cameraWorldToScreen(world, { ...impactCamera, shakeAmount: 0 }, 24);
assert.ok(Math.abs(shaken.x - unshaken.x) + Math.abs(shaken.y - unshaken.y) > 0.1, "camera shake should visibly offset the world frame");
for (const angleName of ["eye-level", "low-angle", "high-angle", "overhead", "dutch"]) {
  const camera = { ...impactCamera, angle: angleName };
  const screen = cameraWorldToScreen(world, camera, 19);
  const recovered = cameraScreenToWorld(screen, camera, 19);
  assert.ok(Math.abs(recovered.x - world.x) < 1e-8, `${angleName} camera x should invert exactly`);
  assert.ok(Math.abs(recovered.y - world.y) < 1e-8, `${angleName} camera y should invert exactly`);
}
for (const perspective of [
  { yaw: 18, pitch: 9, focalLength: 1000 },
  { yaw: -32, pitch: 24, focalLength: 1400 },
  { yaw: 45, pitch: -18, focalLength: 750 }
]) {
  const camera = { ...impactCamera, ...perspective, shakeAmount: 0 };
  const screen = cameraWorldToScreen(world, camera, 17);
  const recovered = cameraScreenToWorld(screen, camera, 17);
  assert.ok(Number.isFinite(screen.x) && Number.isFinite(screen.y), "3D perspective projection should remain finite");
  assert.ok(Math.abs(recovered.x - world.x) < 1e-6, `3D camera x inverse should be stable for ${JSON.stringify(perspective)}`);
  assert.ok(Math.abs(recovered.y - world.y) < 1e-6, `3D camera y inverse should be stable for ${JSON.stringify(perspective)}`);
}
const perspectiveKeys = [
  { ...keys[0], yaw: -20, pitch: 4, focalLength: 800 },
  { ...keys[1], yaw: 28, pitch: 32, focalLength: 1500, move: "track" }
];
const perspectiveMid = evaluateCamera(perspectiveKeys, 12);
assert.ok(perspectiveMid.yaw > -20 && perspectiveMid.yaw < 28, "camera yaw should interpolate between 3D keyframes");
assert.ok(perspectiveMid.pitch > 4 && perspectiveMid.pitch < 32, "camera pitch should interpolate between 3D keyframes");
assert.ok(perspectiveMid.focalLength > 800 && perspectiveMid.focalLength < 1500, "camera lens should interpolate between 3D keyframes");
assert.equal(SHOT_ZOOM["extreme-wide"], 0.72);
assert.ok(SHOT_ZOOM["extreme-close-up"] > SHOT_ZOOM["close-up"]);
assert.equal(cameraTimelineSpansScene([{ ...keys[0], frame: 0 }, { ...keys[1], frame: 47 }], 48), true);
assert.equal(cameraTimelineSpansScene([{ ...keys[0], frame: 1 }, { ...keys[1], frame: 47 }], 48), false, "camera plan must start on the first rendered frame");
assert.equal(cameraTimelineSpansScene([{ ...keys[0], frame: 0 }, { ...keys[1], frame: 48 }], 48), false, "camera plan must end on the last rendered frame, not one past it");
const normalized = normalizeCameraKeyframes([{ ...keys[0], frame: -4, x: 9000, zoom: 4, roll: 90 }, { ...keys[1], frame: 99 }], 47);
assert.equal(normalized[0].frame, 0);
assert.equal(normalized[0].x, 1260);
assert.equal(normalized[0].zoom, 2.2);
assert.equal(normalized[0].roll, 20);
assert.equal(normalized[1].frame, 47, "camera normalization must clamp to the supplied final-frame index");
console.log("Camera engine tests passed (incoming transition semantics, interpolation, deterministic shake, coordinate inverse, timeline span and bounded keyframe normalization).");
