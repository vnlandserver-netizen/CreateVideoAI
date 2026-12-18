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
    if (request === "@/lib/beat-metadata") return loadTs("lib/beat-metadata.ts");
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
assert.equal(engine.updatePoseValue(base, "leftUpperArm", 999).leftUpperArm, 160, "joint values should respect rig slider bounds");
assert.equal(engine.updatePoseValue(base, "leftUpperArm", Number.POSITIVE_INFINITY).leftUpperArm, base.leftUpperArm, "non-finite pose values should be ignored");
assert.equal(engine.updatePoseValue(base, "rightForearm", Number.NaN).rightForearm, base.rightForearm, "NaN pose values should not enter project state");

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
assert.ok(Math.hypot(aimedHand.x - handTarget.x, aimedHand.y - handTarget.y) < 2, "arm IK should reach within the constrained editor joint range");
const footTarget = { x: pinnedGeometry.leftFoot.x + 4, y: pinnedGeometry.leftFoot.y - 3 };
const legSolved = geometry.solveLegToTarget(base, "vector", "left", footTarget);
const solvedFoot = geometry.getRigGeometry(legSolved, "vector").leftFoot;
assert.ok(Math.hypot(solvedFoot.x - footTarget.x, solvedFoot.y - footTarget.y) < 0.2, "leg IK should reach a reachable foot target");

const farHandPose = geometry.solveArmToTarget(base, "vector", "right", { x: 4000, y: -2000 });
assert.ok(Math.abs(farHandPose.rightUpperArm) <= 160 && Math.abs(farHandPose.rightForearm) <= 160, "arm IK must stay within the rig editor's ±160° controls");
const farFootPose = geometry.solveLegToTarget(base, "vector", "left", { x: -3000, y: 2500 });
assert.ok(Math.abs(farFootPose.leftThigh) <= 150 && Math.abs(farFootPose.leftShin) <= 150, "leg IK must stay within the rig editor's ±150° controls");
assert.deepEqual(geometry.moveRigHandle(base, "vector", "rightHand", { x: Number.NaN, y: 100 }), base, "non-finite canvas targets must not poison a pose");
assert.deepEqual(geometry.solveArmToTarget(base, "vector", "right", { x: Number.POSITIVE_INFINITY, y: 100 }), base, "invalid IK targets must leave the pose unchanged");
assert.deepEqual(geometry.applyFootLocks(base, "vector", { leftFoot: { x: Number.NaN, y: 0 } }), base, "invalid foot anchors must be ignored");
assert.equal(geometry.nearestRigHandle(pinnedGeometry, { x: Number.NaN, y: 0 }), null, "invalid pointer coordinates must not select a rig handle");

const legacyWideKey = { id: "legacy-wide", frame: 24, actor: "vector", label: "Legacy wide pose", easing: "linear", pose: { ...base, leftUpperArm: 175, rightForearm: -175, leftThigh: 165, rightShin: -165 } };
const normalizedLegacyKey = engine.ensureRigKeyframes([legacyWideKey], [], 120)[0];
assert.equal(normalizedLegacyKey.pose.leftUpperArm, 160, "legacy arm keyframes must be normalized to the editor's slider range");
assert.equal(normalizedLegacyKey.pose.rightForearm, -160, "legacy forearm keyframes must be normalized to the editor's slider range");
assert.equal(normalizedLegacyKey.pose.leftThigh, 150, "legacy leg keyframes must be normalized to the editor's slider range");
assert.equal(normalizedLegacyKey.pose.rightShin, -150, "legacy shin keyframes must be normalized to the editor's slider range");

const collisionPoseA = { ...base, rootX: 470 };
const collisionPoseB = { ...engine.DEFAULT_RIG_POSES.raze, rootX: 500 };
assert.ok(geometry.detectRigCollisions(collisionPoseA, collisionPoseB).length > 0, "collision detector should report overlapping rigs");
assert.equal(geometry.detectRigCollisions(base, engine.DEFAULT_RIG_POSES.raze).length, 0, "collision detector should not report separated default rigs");
const headClash = geometry.detectRigCollisions({ ...base, rootX: 470 }, { ...engine.DEFAULT_RIG_POSES.raze, rootX: 510 });
assert.ok(headClash.some((item) => item.id === "head:head"), "collision diagnostics should detect head-to-head overlap");

const dragged = geometry.moveRigHandle(base, "vector", "rightHand", handTarget);
const draggedHand = geometry.getRigGeometry(dragged, "vector").rightHand;
assert.ok(Math.hypot(draggedHand.x - handTarget.x, draggedHand.y - handTarget.y) < 2, "direct hand manipulation should solve within the constrained editor joint range");

const overlappingBeats = [
  { ...beats[0], id: "same-frame-a", startFrame: 10, endFrame: 24 },
  { ...beats[1], id: "same-frame-b", startFrame: 10, endFrame: 30 }
];
const overlapKeys = engine.compileBeatsToKeyframes(overlappingBeats, 60);
const overlapIds = overlapKeys.map((keyframe) => `${keyframe.actor}:${keyframe.frame}`);
assert.equal(new Set(overlapIds).size, overlapIds.length, "compiler should deduplicate same-actor same-frame keys");

const simultaneousBoth = engine.compileBeatsToKeyframes([{
  id: "legacy-both-explicit-poses", startFrame: 0, endFrame: 24, actor: "both", action: "Simultaneous clash", move: "cross-body impact", target: "opponent", effect: "shockwave", impact: 4,
  actorPose: { ...engine.DEFAULT_RIG_POSES.vector, rootX: 370, rightUpperArm: 140 },
  targetPose: { ...engine.DEFAULT_RIG_POSES.raze, rootX: 610, leftUpperArm: -138 }
}], 48);
assert.equal(simultaneousBoth.find((keyframe) => keyframe.id === "legacy-both-explicit-poses-vector-action").pose.rootX, 370, "legacy actor=both must map actorPose to VECTOR");
assert.equal(simultaneousBoth.find((keyframe) => keyframe.id === "legacy-both-explicit-poses-raze-action").pose.rootX, 610, "legacy actor=both must map targetPose to RAZE");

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
assert.equal(keyframeTools.findSelectedRigKeyframe(keyframes, null, "vector"), null, "clearing selection must not silently pick the nearest keyframe");
assert.equal(keyframeTools.findSelectedRigKeyframe(keyframes, "missing-id", "vector"), null, "stale selection IDs must not fall back to another keyframe");
const explicitKey = keyframes.find((keyframe) => keyframe.actor === "vector");
assert.equal(keyframeTools.findSelectedRigKeyframe(keyframes, explicitKey.id, "vector").id, explicitKey.id, "explicit selected keyframe should be resolved");
assert.equal(keyframeTools.findSelectedRigKeyframe(keyframes, explicitKey.id, "raze"), null, "selection must belong to the active actor");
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

const targetReactionKeys = engine.compileBeatsToKeyframes([
  {
    id: "attack-with-explicit-reaction", startFrame: 0, endFrame: 30, actor: "vector",
    action: "Dash punch", move: "direct burst", target: "raze torso", effect: "cyan impact flash", impact: 5,
    actionType: "attack", targetActor: "raze", reaction: "heavy-recoil", trajectory: "dash",
    contactRatio: 0.62, vfx: ["speed-trail", "impact-burst"], sound: "punch"
  }
], 60);
const targetContact = targetReactionKeys.find((keyframe) => keyframe.id.startsWith("attack-with-explicit-reaction-raze-target-reaction"));
assert.ok(targetContact, "a successful attack must compile a target reaction keyframe");
assert.ok(targetContact.pose.rootX > engine.DEFAULT_RIG_POSES.raze.rootX, "target should be knocked away from the attacking VECTOR");
assert.ok(targetContact.pose.rootY < engine.FLOOR_Y, "heavy recoil should lift the target slightly from the floor");
const attackerContact = targetReactionKeys.find((keyframe) => keyframe.id.startsWith("attack-with-explicit-reaction-vector-contact"));
assert.ok(attackerContact, "attacker should receive an explicit contact pose");

const legacyBothStance = engine.compileBeatsToKeyframes([
  { id: "legacy-both-stance", startFrame: 0, endFrame: 24, actor: "both", action: "Enter combat stance", move: "short weight shift", target: "opponent", effect: "subtle aura", impact: 1 }
], 48);
const legacyVectorStance = legacyBothStance.find((keyframe) => keyframe.id === "legacy-both-stance-vector-action");
const legacyRazeStance = legacyBothStance.find((keyframe) => keyframe.id === "legacy-both-stance-raze-action");
assert.equal(legacyVectorStance.pose.rightUpperArm, engine.DEFAULT_RIG_POSES.vector.rightUpperArm, "legacy actor=both stance must not be forced into a punch pose");
assert.equal(legacyRazeStance.pose.leftUpperArm, engine.DEFAULT_RIG_POSES.raze.leftUpperArm, "legacy actor=both stance must preserve RAZE's default guard pose");

const backwardFacing = engine.compileBeatsToKeyframes([
  { id: "raze-attacks-left", startFrame: 0, endFrame: 24, actor: "raze", action: "Punch", move: "direct strike", target: "vector", effect: "impact", impact: 3, targetActor: "vector", reaction: "recoil", actionType: "attack", trajectory: "direct", contactRatio: 0.68, vfx: ["impact-burst"], sound: "punch" }
], 48);
const razeAction = backwardFacing.find((keyframe) => keyframe.id.startsWith("raze-attacks-left-raze-action"));
assert.ok(razeAction, "RAZE must receive an action keyframe");
assert.ok(razeAction.pose.leftUpperArm < 0, "RAZE should use its inward-facing lead arm when attacking left toward VECTOR");

const aiActorPose = { ...engine.DEFAULT_RIG_POSES.vector, rootX: 374, rootY: 388, torsoRotation: -28, rightUpperArm: 132, rightForearm: 146 };
const aiTargetPose = { ...engine.DEFAULT_RIG_POSES.raze, rootX: 754, rootY: 372, torsoRotation: 42, headRotation: -24, leftUpperArm: -146 };
const aiPoseKeys = engine.compileBeatsToKeyframes([{
  id: "ai-explicit-pose-plan", startFrame: 0, endFrame: 30, actor: "vector", action: "Dash punch",
  move: "direct burst", target: "raze torso", effect: "impact flash", impact: 5,
  actionType: "attack", targetActor: "raze", reaction: "heavy-recoil", trajectory: "dash", contactRatio: 0.62,
  vfx: ["speed-trail", "impact-burst"], sound: "punch", actorPose: aiActorPose, targetPose: aiTargetPose
}], 60);
const plannedActorKey = aiPoseKeys.find((keyframe) => keyframe.id === "ai-explicit-pose-plan-vector-action");
const plannedTargetKey = aiPoseKeys.find((keyframe) => keyframe.id === "ai-explicit-pose-plan-raze-target-reaction");
assert.equal(plannedActorKey.pose.rootX, 374, "AI-authored actor pose should drive the actual rig keyframe");
assert.equal(plannedActorKey.pose.rightUpperArm, 132, "AI-authored limb angles should be consumed by the rig compiler");
assert.equal(plannedTargetKey.pose.rootX, 754, "AI-authored target reaction pose should drive the opponent rig");
assert.equal(plannedTargetKey.pose.torsoRotation, 42, "AI-authored target body rotation should be consumed");
const clampedPlan = engine.compileBeatsToKeyframes([{
  id: "clamped-pose-plan", startFrame: 0, endFrame: 20, actor: "vector", action: "Punch", move: "direct", target: "raze", effect: "impact", impact: 3,
  actorPose: { ...engine.DEFAULT_RIG_POSES.vector, rootX: 999, rightUpperArm: 220 }
}], 30).find((keyframe) => keyframe.id === "clamped-pose-plan-vector-action");
assert.equal(clampedPlan.pose.rootX, 880, "AI pose root coordinates must be clamped to the canvas bounds");
assert.equal(clampedPlan.pose.rightUpperArm, 160, "AI pose joint angles must be clamped to editor limits");
const counterKeys = engine.compileBeatsToKeyframes([{
  id: "target-counter", startFrame: 0, endFrame: 24, actor: "vector", action: "Failed strike", move: "overextended attack", target: "raze", effect: "counter opening", impact: 3,
  targetActor: "raze", reaction: "counter", actionType: "attack", trajectory: "direct", contactRatio: 0.68
}], 36);
const counterPose = counterKeys.find((keyframe) => keyframe.id === "target-counter-raze-target-reaction");
assert.ok(counterPose, "counter reaction must create a target keyframe");
assert.notEqual(counterPose.pose.rightUpperArm, engine.DEFAULT_RIG_POSES.raze.rightUpperArm, "countering target must enter an attack pose instead of remaining neutral");


const neutralTargetPlan = engine.compileBeatsToKeyframes([{
  id: "neutral-target-plan", startFrame: 0, endFrame: 30, actor: "vector", action: "Punch",
  move: "direct strike", target: "raze torso", effect: "impact flash", impact: 4,
  actionType: "attack", targetActor: "raze", reaction: "heavy-recoil", trajectory: "direct",
  contactRatio: 0.68, vfx: ["impact-burst"], sound: "punch",
  actorPose: engine.DEFAULT_RIG_POSES.vector,
  targetPose: engine.DEFAULT_RIG_POSES.raze
}], 48);
const neutralTargetContact = neutralTargetPlan.find((keyframe) => keyframe.id === "neutral-target-plan-raze-target-reaction");
assert.ok(neutralTargetContact.pose.rootX > engine.DEFAULT_RIG_POSES.raze.rootX, "a neutral AI target pose must fall back to a visible knockback response");

console.log("Keyframe tools tests passed (deep clipboard, group paste, relative offsets, group retime, collision and bounds guards).");
