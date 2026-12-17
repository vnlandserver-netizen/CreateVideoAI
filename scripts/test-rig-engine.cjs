/*
 * Lightweight engine tests without a test-runner dependency.
 * Run after npm install: npm run test:rig
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const cache = new Map();
function loadTs(relativePath) {
  const absolutePath = path.join(root, relativePath);
  if (cache.has(absolutePath)) return cache.get(absolutePath).exports;
  const source = fs.readFileSync(absolutePath, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
  }).outputText;
  const module = { exports: {} };
  cache.set(absolutePath, module);
  const localRequire = (request) => {
    if (request === "@/lib/rig-geometry") return loadTs("lib/rig-geometry.ts");
    if (request === "@/lib/types") return {};
    return require(request);
  };
  new Function("require", "module", "exports", compiled)(localRequire, module, module.exports);
  return module.exports;
}

const engine = loadTs("lib/rig-engine.ts");
const geometry = loadTs("lib/rig-geometry.ts");
const beats = [
  { id: "test-raze-punch", startFrame: 0, endFrame: 24, actor: "raze", action: "Heavy punch", move: "forward burst", target: "vector", effect: "orange impact", impact: 4 },
  { id: "test-vector-dodge", startFrame: 25, endFrame: 48, actor: "vector", action: "Low slide dodge", move: "slide evade", target: "raze", effect: "cyan trail", impact: 2 },
  { id: "test-vector-dash", startFrame: 49, endFrame: 72, actor: "vector", action: "Dash punch", move: "linear burst", target: "raze", effect: "impact flash", impact: 5 },
  { id: "test-clash", startFrame: 73, endFrame: 96, actor: "both", action: "Energy clash", move: "collision", target: "opponent", effect: "shockwave", impact: 4 }
];

const keyframes = engine.compileBeatsToKeyframes(beats, 120);
assert.ok(keyframes.length > 0, "compiler should produce keyframes");
for (const actor of ["vector", "raze"]) {
  const actorKeys = keyframes.filter((keyframe) => keyframe.actor === actor);
  assert.ok(actorKeys.length >= 2, `${actor} should have start and action keys`);
  assert.ok(actorKeys.every((keyframe) => keyframe.frame >= 0 && keyframe.frame <= 120), `${actor} keys should stay within scene bounds`);
  assert.ok(actorKeys.every((keyframe) => Object.values(keyframe.pose).every(Number.isFinite)), `${actor} poses should contain finite numbers`);
  const pose = engine.evaluateRigPose(keyframes, actor, 60);
  assert.ok(Number.isFinite(pose.rootX) && Number.isFinite(pose.rightUpperArm), `${actor} pose evaluator should return finite values`);
}

const base = engine.DEFAULT_RIG_POSES.vector;
const midpoint = engine.interpolatePose(base, { ...base, rootX: 515 }, 0.5);
assert.equal(midpoint.rootX, 415, "root position should interpolate linearly");
const wrappedAngle = engine.interpolatePose({ ...base, rightUpperArm: 170 }, { ...base, rightUpperArm: -170 }, 0.5);
assert.equal(wrappedAngle.rightUpperArm, 180, "angles should take the shortest interpolation path");
assert.equal(engine.applyEasing(0, "ease-in-out"), 0, "easing should preserve the start boundary");
assert.equal(engine.applyEasing(1, "ease-in-out"), 1, "easing should preserve the end boundary");
const clamped = engine.updatePoseValue(base, "rootX", 9999);
assert.equal(clamped.rootX, 880, "root X should stay inside the canvas editor bounds");

const pinnedGeometry = geometry.getRigGeometry(base, "vector");
const lock = { leftFoot: pinnedGeometry.leftFoot, rightFoot: pinnedGeometry.rightFoot };
const requestedRoot = { ...base, rootX: base.rootX + 35 };
const planted = geometry.moveRigHandle(base, "vector", "root", { x: requestedRoot.rootX, y: requestedRoot.rootY }, lock);
const movedRoot = planted;
const plantedGeometry = geometry.getRigGeometry(planted, "vector");
assert.ok(Math.hypot(plantedGeometry.leftFoot.x - lock.leftFoot.x, plantedGeometry.leftFoot.y - lock.leftFoot.y) < 0.1, "left foot IK should preserve its world anchor");
assert.ok(Math.hypot(plantedGeometry.rightFoot.x - lock.rightFoot.x, plantedGeometry.rightFoot.y - lock.rightFoot.y) < 0.1, "right foot IK should preserve its world anchor");
assert.ok(planted.rootX < requestedRoot.rootX, "root drag should clamp when pinned feet would exceed leg reach");

const keyA = { id: "pin-a", frame: 0, actor: "vector", label: "Pinned", easing: "linear", pose: base, footLocks: lock };
const keyB = { id: "pin-b", frame: 24, actor: "vector", label: "Root moved", easing: "linear", pose: movedRoot, footLocks: lock };
const plantedMidpoint = engine.evaluateRigPose([keyA, keyB], "vector", 12);
const plantedMidGeometry = geometry.getRigGeometry(plantedMidpoint, "vector");
assert.ok(Math.hypot(plantedMidGeometry.leftFoot.x - lock.leftFoot.x, plantedMidGeometry.leftFoot.y - lock.leftFoot.y) < 0.1, "foot planting should be maintained during interpolation");

const handTarget = { x: pinnedGeometry.shoulder.x + 15, y: pinnedGeometry.shoulder.y - 58 };
const aimed = geometry.solveArmToTarget(base, "vector", "right", handTarget);
const aimedHand = geometry.getRigGeometry(aimed, "vector").rightHand;
assert.ok(Math.hypot(aimedHand.x - handTarget.x, aimedHand.y - handTarget.y) < 0.2, "arm IK should reach a reachable hand target");
const footTarget = { x: pinnedGeometry.leftFoot.x + 4, y: pinnedGeometry.leftFoot.y - 3 };
const legSolved = geometry.solveLegToTarget(base, "vector", "left", footTarget);
const solvedFoot = geometry.getRigGeometry(legSolved, "vector").leftFoot;
assert.ok(Math.hypot(solvedFoot.x - footTarget.x, solvedFoot.y - footTarget.y) < 0.2, "leg IK should reach a reachable foot target");

const collisionPoseA = { ...base, rootX: 470 };
const collisionPoseB = { ...engine.DEFAULT_RIG_POSES.raze, rootX: 500 };
assert.ok(geometry.detectRigCollisions(collisionPoseA, collisionPoseB).length > 0, "collision detector should report overlapping rigs");
assert.equal(geometry.detectRigCollisions(base, engine.DEFAULT_RIG_POSES.raze).length, 0, "collision detector should not report separated default rigs");
const headClash = geometry.detectRigCollisions({ ...base, rootX: 470 }, { ...engine.DEFAULT_RIG_POSES.raze, rootX: 510 });
assert.ok(headClash.some((item) => item.id === "head:head"), "collision diagnostics should detect head-to-head overlap");

const dragged = geometry.moveRigHandle(base, "vector", "rightHand", handTarget);
const draggedHand = geometry.getRigGeometry(dragged, "vector").rightHand;
assert.ok(Math.hypot(draggedHand.x - handTarget.x, draggedHand.y - handTarget.y) < 0.2, "direct hand manipulation should solve the arm chain");

const overlappingBeats = [
  { ...beats[0], id: "same-frame-a", startFrame: 10, endFrame: 24 },
  { ...beats[1], id: "same-frame-b", startFrame: 10, endFrame: 30 }
];
const overlapKeys = engine.compileBeatsToKeyframes(overlappingBeats, 60);
const overlapIds = overlapKeys.map((keyframe) => `${keyframe.actor}:${keyframe.frame}`);
assert.equal(new Set(overlapIds).size, overlapIds.length, "compiler should deduplicate same-actor same-frame keys");

const neutralBoth = engine.compileBeatsToKeyframes([
  { id: "neutral-both", startFrame: 0, endFrame: 24, actor: "both", action: "Enter combat stance", move: "short weight shift", target: "opponent", effect: "subtle aura", impact: 1 }
], 48);
for (const actor of ["vector", "raze"]) {
  const neutralAction = neutralBoth.find((keyframe) => keyframe.id === `neutral-both-${actor}-action`);
  assert.ok(neutralAction, `${actor} should receive a neutral action key`);
  assert.equal(neutralAction.pose.rootX, engine.DEFAULT_RIG_POSES[actor].rootX, `${actor} should not be moved as if attacking during a stance beat`);
  assert.equal(neutralAction.pose.rootY, engine.FLOOR_Y, `${actor} should remain grounded during a stance beat`);
  assert.equal(neutralAction.pose.rightUpperArm, engine.DEFAULT_RIG_POSES[actor].rightUpperArm, `${actor} should retain a neutral guard pose`);
}

const guardKick = engine.compileBeatsToKeyframes([
  { id: "guard-kick", startFrame: 0, endFrame: 24, actor: "vector", action: "Guard and counter-kick", move: "rotating block into kick", target: "raze", effect: "orange arc", impact: 3 }
], 48);
const guardKickAction = guardKick.find((keyframe) => keyframe.id === "guard-kick-vector-action");
assert.ok(guardKickAction, "guard-and-kick beat should compile an action key");
assert.equal(guardKickAction.pose.rightThigh, 96, "composite guard-and-kick beat should retain the kick pose");
assert.equal(guardKickAction.pose.rightUpperArm, 78, "composite guard-and-kick beat should retain the guard pose");

const migrated = engine.ensureRigKeyframes(undefined, beats, 120);
assert.equal(migrated.length, keyframes.length, "legacy scenes should compile rig keys on demand");
const preserved = engine.ensureRigKeyframes(keyframes, beats, 120);
assert.equal(preserved.length, keyframes.length, "saved keyframes should remain available");
assert.ok(preserved.every((keyframe) => keyframe.pose && Number.isFinite(keyframe.pose.rootX)), "saved keyframes should preserve complete numeric poses");

console.log(`Rig engine tests passed (${keyframes.length} generated keys; IK, planted feet, collisions, direct handles, easing, bounds, overlap and migration).`);

const keyframeTools = loadTs("lib/keyframe-tools.ts");
const copyGroup = keyframeTools.cloneRigKeyframes([keyA, { ...keyB, actor: "raze", frame: 36 }]);
assert.equal(copyGroup.length, 2, "clipboard clone should preserve selected keys");
assert.notEqual(copyGroup[0].pose, keyA.pose, "clipboard clone should deep-copy pose data");
assert.notEqual(copyGroup[0].footLocks.leftFoot, keyA.footLocks.leftFoot, "clipboard clone should deep-copy foot anchors");

let clipboardId = 0;
const pastedGroup = keyframeTools.pasteRigKeyframes(copyGroup, 48, keyframes, 120, () => `paste-${++clipboardId}`);
assert.ok(pastedGroup, "clipboard group should paste into a free timeline range");
assert.equal(pastedGroup.pasted.length, 2, "paste should preserve every copied key");
assert.equal(pastedGroup.pasted[1].frame - pastedGroup.pasted[0].frame, 36, "paste should preserve relative timing");
assert.ok(pastedGroup.pasted.every((keyframe) => keyframe.id.startsWith("paste-")), "pasted keys should receive new IDs");
assert.equal(new Set(pastedGroup.pasted.map((keyframe) => keyframe.id)).size, pastedGroup.pasted.length, "pasted IDs must be unique");
assert.equal(keyframeTools.pasteRigKeyframes(copyGroup, 48, keyframes, 120, () => "duplicate-id"), null, "paste must reject duplicate generated IDs");
assert.equal(keyframeTools.pasteRigKeyframes(copyGroup, Number.NaN, keyframes, 120, () => "valid-id"), null, "paste must reject a non-finite destination frame");

const retimeSelection = keyframeTools.retimeRigKeyframes(copyGroup, [copyGroup[0].id, copyGroup[1].id], 12, 120);
assert.equal(retimeSelection.applied, true, "multi-key retime should succeed when the group has room");
assert.equal(retimeSelection.keyframes.find((keyframe) => keyframe.id === copyGroup[0].id).frame, copyGroup[0].frame + 12, "retime should move the first key");
assert.equal(retimeSelection.keyframes.find((keyframe) => keyframe.id === copyGroup[1].id).frame, copyGroup[1].frame + 12, "retime should move the second key by the same delta");
const blockedRetime = keyframeTools.retimeRigKeyframes([...copyGroup, { ...keyA, id: "occupied", frame: copyGroup[0].frame + 5 }], [copyGroup[0].id], 5, 120);
assert.equal(blockedRetime.applied, false, "retime should reject collisions with stationary keys");
const boundedRetime = keyframeTools.retimeRigKeyframes(copyGroup, [copyGroup[0].id, copyGroup[1].id], 200, 120);
assert.equal(boundedRetime.reason, "out-of-bounds", "retime should reject frames outside the scene");
assert.equal(keyframeTools.retimeRigKeyframes(copyGroup, [copyGroup[0].id], Number.NaN, 120).applied, false, "retime must reject non-finite deltas");

console.log("Keyframe tools tests passed (deep clipboard, group paste, relative offsets, group retime, collision and bounds guards).");
