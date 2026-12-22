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
    if (request === "@/lib/motion-engine") return loadTs("lib/motion-engine.ts");
    if (request === "@/lib/combat-engine") return loadTs("lib/combat-engine.ts");
    if (request === "@/lib/types") return {};
    return require(request);
  };
  new Function("require", "module", "exports", compiled)(localRequire, module, module.exports);
  return module.exports;
}

const engine = loadTs("lib/rig-engine.ts");
const geometry = loadTs("lib/rig-geometry.ts");
const combat = loadTs("lib/combat-engine.ts");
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
function pinnedGeometryShoulder(pose, rigGeometry) {
  return rigGeometry.getRigGeometry(pose, "vector").shoulder;
}
const midpoint = engine.interpolatePose(base, { ...base, rootX: 515 }, 0.5);
assert.equal(midpoint.rootX, 440, "root position should interpolate linearly");
const wrappedAngle = engine.interpolatePose({ ...base, rightUpperArm: 170 }, { ...base, rightUpperArm: -170 }, 0.5);
assert.equal(wrappedAngle.rightUpperArm, 180, "angles should take the shortest interpolation path");
assert.equal(engine.applyEasing(0, "ease-in-out"), 0, "easing should preserve the start boundary");
assert.equal(engine.applyEasing(1, "ease-in-out"), 1, "easing should preserve the end boundary");
const clamped = engine.updatePoseValue(base, "rootX", 9999);
assert.equal(clamped.rootX, 880, "root X should stay inside the canvas editor bounds");
assert.equal(engine.updatePoseValue(base, "leftUpperArm", 999).leftUpperArm, 180, "joint values should respect canonical editor angle bounds");
const wrappedDrivePose = engine.interpolatePose({ ...base, rightUpperArm: -106 }, { ...base, rightUpperArm: 78 }, 0.72);
assert.ok(wrappedDrivePose.rightUpperArm >= -180 && wrappedDrivePose.rightUpperArm <= 180, "shortest-path interpolation must canonicalize unwrapped angles so autosave accepts the pose");
assert.ok(Math.abs(Math.sin(wrappedDrivePose.rightUpperArm * Math.PI / 180) - Math.sin(-232.72 * Math.PI / 180)) < 1e-9, "canonicalized joint angles must preserve the same rendered orientation");
assert.equal(engine.updatePoseValue(base, "leftUpperArm", Number.POSITIVE_INFINITY).leftUpperArm, base.leftUpperArm, "non-finite pose values should be ignored");
assert.equal(engine.updatePoseValue(base, "rightForearm", Number.NaN).rightForearm, base.rightForearm, "NaN pose values should not enter project state");

const articulatedPose = { ...base, spineRotation: 24, neckRotation: -18, pelvisRotation: 12, leftWristRotation: 28, rightWristRotation: -22, leftAnkleRotation: 16, rightAnkleRotation: -12 };
const articulatedGeometry = geometry.getRigGeometry(articulatedPose, "vector");
assert.ok(Math.hypot(articulatedGeometry.shoulder.x - geometry.getRigGeometry(base, "vector").shoulder.x, articulatedGeometry.shoulder.y - geometry.getRigGeometry(base, "vector").shoulder.y) > 1, "spine flex should visibly articulate the upper torso around the pelvis");
assert.ok(Math.hypot(articulatedGeometry.neck.x - geometry.getRigGeometry(base, "vector").neck.x, articulatedGeometry.neck.y - geometry.getRigGeometry(base, "vector").neck.y) > 1, "neck follow-through should move the neck pivot");
assert.equal(engine.interpolatePose(base, articulatedPose, 1).spineRotation, 24, "spine articulation must interpolate to its authored key");
assert.equal(engine.RIG_JOINTS.length, 30, "the rig editor should expose 30 independently controllable pose and shape channels");
for (const key of ["torsoBend", "shoulderTilt", "headDeformX", "headDeformY", "leftArmCurve", "rightArmCurve", "leftLegCurve", "rightLegCurve", "leftHandSplay", "rightHandSplay"]) {
  assert.ok(engine.RIG_JOINTS.some((joint) => joint.key === key), `${key} should be editable in the rig editor`);
}
const sculptedPose = { ...base, torsoBend: 18, shoulderTilt: -12, headDeformX: 1.2, headDeformY: 0.86, leftArmCurve: 14, rightLegCurve: -12, leftHandSplay: 0.9 };
const sculptedGeometry = geometry.getRigGeometry(sculptedPose, "vector");
assert.ok(Math.hypot(sculptedGeometry.shoulder.x - pinnedGeometryShoulder(base, geometry).x, sculptedGeometry.shoulder.y - pinnedGeometryShoulder(base, geometry).y) > 1, "torso contour bend should shift the shoulder silhouette");
const sculptedMidpoint = engine.interpolatePose(base, sculptedPose, 0.5);
assert.equal(sculptedMidpoint.torsoBend, 9, "torso contour bend should interpolate continuously");
assert.equal(sculptedMidpoint.headDeformX, 1.1, "head width should interpolate from neutral scale");
assert.equal(sculptedMidpoint.leftHandSplay, 0.7, "finger spread should interpolate from neutral spread");
const legacyShapeMidpoint = engine.interpolatePose({ ...base, headDeformX: undefined, headDeformY: undefined }, { ...base, headDeformX: 1.2, headDeformY: 0.8 }, 0);
assert.equal(legacyShapeMidpoint.headDeformX, 1, "legacy poses without shape channels must retain neutral head width");
assert.equal(legacyShapeMidpoint.headDeformY, 1, "legacy poses without shape channels must retain neutral head height");
assert.ok(engine.RIG_JOINTS.some((joint) => joint.key === "spineRotation"), "spine flex should be editable in the rig editor");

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

const handTarget = { x: pinnedGeometry.rightShoulder.x + 15, y: pinnedGeometry.rightShoulder.y - 58 };
const aimed = geometry.solveArmToTarget(base, "vector", "right", handTarget);
const aimedHand = geometry.getRigGeometry(aimed, "vector").rightHand;
assert.ok(Math.hypot(aimedHand.x - handTarget.x, aimedHand.y - handTarget.y) < 2, "arm IK should reach within the constrained editor joint range");
const footTarget = { x: pinnedGeometry.leftFoot.x + 4, y: pinnedGeometry.leftFoot.y - 3 };
const legSolved = geometry.solveLegToTarget(base, "vector", "left", footTarget);
const solvedFoot = geometry.getRigGeometry(legSolved, "vector").leftFoot;
assert.ok(Math.hypot(solvedFoot.x - footTarget.x, solvedFoot.y - footTarget.y) < 0.2, "leg IK should reach a reachable foot target");

const farHandPose = geometry.solveArmToTarget(base, "vector", "right", { x: 4000, y: -2000 });
assert.ok(Math.abs(farHandPose.rightUpperArm) <= 160 && Math.abs(farHandPose.rightForearm) <= 160, "arm IK must stay within its anatomical ±160° solve range");
const farFootPose = geometry.solveLegToTarget(base, "vector", "left", { x: -3000, y: 2500 });
assert.ok(Math.abs(farFootPose.leftThigh) <= 150 && Math.abs(farFootPose.leftShin) <= 150, "leg IK must stay within its anatomical ±150° solve range");
assert.deepEqual(geometry.moveRigHandle(base, "vector", "rightHand", { x: Number.NaN, y: 100 }), base, "non-finite canvas targets must not poison a pose");
assert.deepEqual(geometry.solveArmToTarget(base, "vector", "right", { x: Number.POSITIVE_INFINITY, y: 100 }), base, "invalid IK targets must leave the pose unchanged");
assert.deepEqual(geometry.applyFootLocks(base, "vector", { leftFoot: { x: Number.NaN, y: 0 } }), base, "invalid foot anchors must be ignored");
assert.equal(geometry.nearestRigHandle(pinnedGeometry, { x: Number.NaN, y: 0 }), null, "invalid pointer coordinates must not select a rig handle");

const legacyWideKey = { id: "legacy-wide", frame: 24, actor: "vector", label: "Legacy wide pose", easing: "linear", pose: { ...base, leftUpperArm: 175, rightForearm: -175, leftThigh: 165, rightShin: -165 } };
const normalizedLegacyKey = engine.ensureRigKeyframes([legacyWideKey], [], 120)[0];
assert.equal(normalizedLegacyKey.pose.leftUpperArm, 175, "legacy arm keyframes inside the expanded cyclic editor range must be preserved");
assert.equal(normalizedLegacyKey.pose.rightForearm, -175, "legacy forearm keyframes inside the expanded cyclic editor range must be preserved");
assert.equal(normalizedLegacyKey.pose.leftThigh, 165, "legacy leg keyframes inside the expanded cyclic editor range must be preserved");
assert.equal(normalizedLegacyKey.pose.rightShin, -165, "legacy shin keyframes inside the expanded cyclic editor range must be preserved");
const legacyWithoutFootLocks = engine.ensureRigKeyframes([
  { id: "legacy-no-lock-a", frame: 0, actor: "vector", label: "Old start", easing: "linear", pose: { ...base } },
  { id: "legacy-no-lock-b", frame: 24, actor: "vector", label: "Old settle", easing: "linear", pose: { ...base, rootX: base.rootX + 4 } }
], [], 48);
assert.ok(legacyWithoutFootLocks.every((key) => key.footLocks && (key.footLocks.leftFoot || key.footLocks.rightFoot)), "legacy project keyframes without authored locks should receive automatic grounded foot anchors");

// Generated squash/stretch must change the visible rig silhouette without moving its root.
const deformedPose = { ...base, deformX: 1.16, deformY: 0.84 };
const baseGeometry = geometry.getRigGeometry(base, "vector");
const deformedGeometry = geometry.getRigGeometry(deformedPose, "vector");
assert.deepEqual(deformedGeometry.root, baseGeometry.root, "squash/stretch must remain centered on the root");
assert.ok(deformedGeometry.shoulder.y > baseGeometry.shoulder.y + 10, "vertical squash must visibly compress the torso geometry");
assert.ok(deformedGeometry.leftFoot.x !== baseGeometry.leftFoot.x || deformedGeometry.leftFoot.y !== baseGeometry.leftFoot.y, "squash/stretch must affect the visible limb geometry");
const deformedHandTarget = { x: deformedGeometry.shoulder.x + 15, y: deformedGeometry.shoulder.y - 48 };
const deformedArm = geometry.solveArmToTarget(deformedPose, "vector", "right", deformedHandTarget);
const deformedHand = geometry.getRigGeometry(deformedArm, "vector").rightHand;
assert.ok(Math.hypot(deformedHand.x - deformedHandTarget.x, deformedHand.y - deformedHandTarget.y) < 3, "arm IK must remain accurate under squash/stretch deformation");
const deformedFootTarget = { x: deformedGeometry.leftFoot.x + 3, y: deformedGeometry.leftFoot.y - 2 };
const deformedLeg = geometry.solveLegToTarget(deformedPose, "vector", "left", deformedFootTarget);
const deformedFoot = geometry.getRigGeometry(deformedLeg, "vector").leftFoot;
assert.ok(Math.hypot(deformedFoot.x - deformedFootTarget.x, deformedFoot.y - deformedFootTarget.y) < 2, "leg IK must remain accurate under squash/stretch deformation");

// Automatic anchors must be regenerated when poses move; manual user pins must remain fixed.
const movedPose = { ...base, rootX: base.rootX + 50 };
const oldLeftAnchor = geometry.getRigGeometry(base, "vector").leftFoot;
const automaticKey = { id: "auto-recomputed", frame: 0, actor: "vector", label: "Punch · recovery guard", easing: "linear", pose: movedPose, footLocks: { leftFoot: oldLeftAnchor, rightFoot: null }, footLocksMode: "automatic" };
const recomputedAuto = engine.applyAutomaticFootPlanting([automaticKey])[0];
const expectedMovedFoot = geometry.getRigGeometry(movedPose, "vector").leftFoot;
assert.equal(recomputedAuto.footLocksMode, "automatic", "automatic lock mode must persist after regeneration");
assert.ok(Math.hypot(recomputedAuto.footLocks.leftFoot.x - expectedMovedFoot.x, recomputedAuto.footLocks.leftFoot.y - expectedMovedFoot.y) < 0.1, "automatic foot anchors must update when the rig pose changes");
const manualKey = { ...automaticKey, id: "manual-preserved", label: "Artist pinned pose", footLocksMode: "manual" };
const preservedManual = engine.applyAutomaticFootPlanting([manualKey])[0];
assert.deepEqual(preservedManual.footLocks.leftFoot, oldLeftAnchor, "manual foot anchors must remain unchanged during automatic processing");

// Overlapping action lets root/body lead while head and limbs follow, without missing the end pose.
const overlapFrom = { ...base, headRotation: 0, rightUpperArm: 0 };
const overlapTo = { ...base, rootX: base.rootX + 80, headRotation: 60, rightUpperArm: 120 };
const overlapPlain = engine.interpolatePose(overlapFrom, overlapTo, 0.5);
const overlapLagged = engine.interpolatePoseWithOverlap(overlapFrom, overlapTo, 0.5);
assert.ok(overlapLagged.headRotation < overlapPlain.headRotation, "head should lag behind the leading torso/root during overlap");
assert.ok(overlapLagged.rightUpperArm < overlapPlain.rightUpperArm, "arms should follow the root with a small overlapping-action delay");
const overlapEnd = engine.interpolatePoseWithOverlap(overlapFrom, overlapTo, 1);
assert.equal(overlapEnd.rootX, overlapTo.rootX, "overlap interpolation must reach the authored root position at the end");
assert.equal(overlapEnd.headRotation, overlapTo.headRotation, "overlap interpolation must reach the authored head pose at the end");
assert.equal(overlapEnd.rightUpperArm, overlapTo.rightUpperArm, "overlap interpolation must reach the authored limb pose at the end");
assert.equal(overlapEnd.deformX, 1, "legacy keyframes without squash/stretch metadata default to neutral scale");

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
const simultaneousVectorContact = simultaneousBoth.find((keyframe) => keyframe.id === "legacy-both-explicit-poses-vector-contact");
const simultaneousRazeContact = simultaneousBoth.find((keyframe) => keyframe.id === "legacy-both-explicit-poses-raze-contact");
assert.ok(simultaneousVectorContact && simultaneousRazeContact, "legacy actor=both should compile contact keys for both fighters");
assert.ok(Math.abs(simultaneousVectorContact.pose.rootX - simultaneousRazeContact.pose.rootX) >= 80, "simultaneous clash must preserve left/right staging and prevent fighters crossing through each other");
const vectorClashContact = combat.detectCombatContact(simultaneousVectorContact.pose, "vector", simultaneousRazeContact.pose, "raze", 27, 26, undefined, undefined, [simultaneousVectorContact.pose.facing === 1 ? "right-hand" : "left-hand"]);
const razeClashContact = combat.detectCombatContact(simultaneousRazeContact.pose, "raze", simultaneousVectorContact.pose, "vector", 27, 26, undefined, undefined, [simultaneousRazeContact.pose.facing === 1 ? "right-hand" : "left-hand"]);
assert.ok(vectorClashContact?.hit && razeClashContact?.hit, "simultaneous clash must produce real hand-to-hurtbox contact for both fighters");
assert.notEqual(simultaneousVectorContact.pose.rightUpperArm, engine.DEFAULT_RIG_POSES.vector.rightUpperArm, "VECTOR should commit to the simultaneous clash");
assert.notEqual(simultaneousRazeContact.pose.leftUpperArm, engine.DEFAULT_RIG_POSES.raze.leftUpperArm, "RAZE should commit to the simultaneous clash");

const neutralBoth = engine.compileBeatsToKeyframes([
  { id: "neutral-both", startFrame: 0, endFrame: 24, actor: "both", action: "Enter combat stance", move: "short weight shift", target: "opponent", effect: "subtle aura", impact: 1 }
], 48);
for (const actor of ["vector", "raze"]) {
  const neutralAction = neutralBoth.find((keyframe) => keyframe.id === `neutral-both-stance-${actor}-idle-0`);
  assert.ok(neutralAction, `${actor} should receive a neutral action key`);
  assert.equal(neutralAction.pose.rootX, engine.DEFAULT_RIG_POSES[actor].rootX, `${actor} should not be moved as if attacking during a stance beat`);
  assert.ok(Math.abs(neutralAction.pose.rootY - engine.FLOOR_Y) <= 3, `${actor} should use subtle grounded breathing rather than jump during a stance beat`);
  assert.ok(Math.abs(neutralAction.pose.rightUpperArm) >= 60 || Math.abs(neutralAction.pose.leftUpperArm) >= 60, `${actor} should hold a visible combat guard instead of a relaxed T-pose`);
}

const guardKick = engine.compileBeatsToKeyframes([
  { id: "guard-kick", startFrame: 0, endFrame: 24, actor: "vector", action: "Guard and counter-kick", move: "rotating block into kick", target: "raze", effect: "orange arc", impact: 3 }
], 48);
const guardKickAction = guardKick.find((keyframe) => keyframe.id === "guard-kick-vector-contact");
assert.ok(guardKickAction, "guard-and-kick beat should compile an action key");
assert.ok(guardKickAction.pose.rightThigh > 40, "composite guard-and-kick beat should retain a clear forward kick pose after contact fitting");
assert.ok(guardKickAction.pose.rightUpperArm >= 60, "composite guard-and-kick beat should retain a raised guard arm after contact fitting");

// Locomotion must change world position, not only leg angles; approach and retreat
// need opposite root displacement and must keep their grounded altitude.
const approachKeys = engine.compileBeatsToKeyframes([{
  id: "approach-root-motion", startFrame: 0, endFrame: 24, actor: "vector", action: "Approach", move: "close distance", target: "raze", targetActor: "none", actionType: "movement", impact: 1
}], 48);
const approachStart = approachKeys.find((keyframe) => keyframe.id === "approach-root-motion-vector-anticipation");
const approachContact = approachKeys.find((keyframe) => keyframe.id === "approach-root-motion-vector-contact");
assert.ok(approachStart && approachContact, "approach must compile anticipation and contact keys");
assert.ok(approachContact.pose.rootX > approachStart.pose.rootX + 10, "approach must produce forward root translation");
assert.equal(approachContact.pose.rootY, approachStart.pose.rootY, "grounded approach must preserve floor altitude");
const retreatKeys = engine.compileBeatsToKeyframes([{
  id: "retreat-root-motion", startFrame: 0, endFrame: 24, actor: "vector", action: "Retreat", move: "back away", target: "raze", targetActor: "none", actionType: "movement", impact: 1
}], 48);
const retreatStart = retreatKeys.find((keyframe) => keyframe.id === "retreat-root-motion-vector-anticipation");
const retreatContact = retreatKeys.find((keyframe) => keyframe.id === "retreat-root-motion-vector-contact");
assert.ok(retreatStart && retreatContact, "retreat must compile anticipation and contact keys");
assert.ok(retreatContact.pose.rootX < retreatStart.pose.rootX - 10, "retreat must produce backward root translation");
assert.equal(retreatContact.pose.rootY, retreatStart.pose.rootY, "grounded retreat must preserve floor altitude");

// Older generated landing anchors must remain automatic, while artist-authored
// foot pins remain manual and are never silently regenerated.
const legacyLanding = {
  id: "legacy-target-landing", frame: 24, actor: "vector", label: "Punch · target landing / recovery",
  easing: "ease-in-out", pose: { ...base, rootX: base.rootX + 10 },
  footLocks: { leftFoot: geometry.getRigGeometry(base, "vector").leftFoot, rightFoot: null }
};
const normalizedLanding = engine.applyAutomaticFootPlanting([legacyLanding])[0];
assert.equal(normalizedLanding.footLocksMode, "automatic", "legacy generated target landing keys must be identified as automatic foot locks");
assert.notDeepEqual(normalizedLanding.footLocks.leftFoot, legacyLanding.footLocks.leftFoot, "legacy generated landing anchors must be recomputed from the current landing pose");

const migrated = engine.ensureRigKeyframes(undefined, beats, 120);
assert.equal(migrated.length, keyframes.length, "legacy scenes should compile rig keys on demand");
const preserved = engine.ensureRigKeyframes(keyframes, beats, 120);
assert.ok(preserved.length >= keyframes.length, "automatic gait keys may expand saved timelines without deleting keys");
assert.ok(keyframes.every((original) => preserved.some((keyframe) => keyframe.id === original.id)), "saved keyframes should remain available after automatic gait expansion");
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
const targetContact = targetReactionKeys.find((keyframe) => keyframe.id.startsWith("attack-with-explicit-reaction-raze-reaction"));
assert.ok(targetContact, "a successful attack must compile a target reaction keyframe");
assert.ok(targetContact.pose.rootX > engine.DEFAULT_RIG_POSES.raze.rootX, "target should be knocked away from the attacking VECTOR");
assert.ok(targetContact.pose.rootY < engine.FLOOR_Y, "heavy recoil should lift the target slightly from the floor");
const attackerContact = targetReactionKeys.find((keyframe) => keyframe.id.startsWith("attack-with-explicit-reaction-vector-contact"));
assert.ok(attackerContact, "attacker should receive an explicit contact pose");
const targetBrace = targetReactionKeys.find((keyframe) => keyframe.id.startsWith("attack-with-explicit-reaction-raze-brace"));
const targetReaction = targetReactionKeys.find((keyframe) => keyframe.id.startsWith("attack-with-explicit-reaction-raze-reaction"));
assert.ok(targetBrace && targetReaction, "target must brace at contact and react afterward");
assert.equal(targetBrace.frame, attackerContact.frame, "target must remain braced on the exact contact frame");
assert.equal(targetReaction.frame, attackerContact.frame + 1, "recoil must begin only after physical contact");
const physicalHitRadius = 24 + Math.max(0, 5 - 2) * 3;
const physicalContact = combat.detectCombatContact(attackerContact.pose, "vector", targetBrace.pose, "raze", physicalHitRadius, 26);
assert.ok(physicalContact?.hit, "compiled melee contact pose must physically overlap a target hurtbox");

const legacyBothStance = engine.compileBeatsToKeyframes([
  { id: "legacy-both-stance", startFrame: 0, endFrame: 24, actor: "both", action: "Enter combat stance", move: "short weight shift", target: "opponent", effect: "subtle aura", impact: 1 }
], 48);
const legacyVectorStance = legacyBothStance.find((keyframe) => keyframe.actor === "vector" && keyframe.frame === 24);
const legacyRazeStance = legacyBothStance.find((keyframe) => keyframe.actor === "raze" && keyframe.frame === 24);
assert.ok(legacyVectorStance && legacyRazeStance, "legacy actor=both stance must retain both guard settle keys");
assert.ok(Math.abs(legacyVectorStance.pose.rightUpperArm) >= 60 || Math.abs(legacyVectorStance.pose.leftUpperArm) >= 60, "VECTOR should settle into a combat guard");
assert.ok(Math.abs(legacyRazeStance.pose.rightUpperArm) >= 60 || Math.abs(legacyRazeStance.pose.leftUpperArm) >= 60, "RAZE should settle into a combat guard");

const backwardFacing = engine.compileBeatsToKeyframes([
  { id: "raze-attacks-left", startFrame: 0, endFrame: 24, actor: "raze", action: "Punch", move: "direct strike", target: "vector", effect: "impact", impact: 3, targetActor: "vector", reaction: "recoil", actionType: "attack", trajectory: "direct", contactRatio: 0.68, vfx: ["impact-burst"], sound: "punch" }
], 48);
const razeAction = backwardFacing.find((keyframe) => keyframe.id.startsWith("raze-attacks-left-raze-contact"));
assert.ok(razeAction, "RAZE must receive an action keyframe");
const razeLeadHand = geometry.getRigGeometry(razeAction.pose, "raze").leftHand;
assert.ok(razeLeadHand.x < razeAction.pose.rootX, "RAZE should extend its inward-facing lead hand toward VECTOR");

const aiActorPose = { ...engine.DEFAULT_RIG_POSES.vector, rootX: 374, rootY: 388, torsoRotation: -28, rightUpperArm: 132, rightForearm: 146 };
const aiTargetPose = { ...engine.DEFAULT_RIG_POSES.raze, rootX: 754, rootY: 372, torsoRotation: 42, headRotation: -24, leftUpperArm: -146 };
const aiPoseKeys = engine.compileBeatsToKeyframes([{
  id: "ai-explicit-pose-plan", startFrame: 0, endFrame: 30, actor: "vector", action: "Dash punch",
  move: "direct burst", target: "raze torso", effect: "impact flash", impact: 5,
  actionType: "attack", targetActor: "raze", reaction: "heavy-recoil", trajectory: "dash", contactRatio: 0.62,
  vfx: ["speed-trail", "impact-burst"], sound: "punch", actorPose: aiActorPose, targetPose: aiTargetPose
}], 60);
const plannedActorKey = aiPoseKeys.find((keyframe) => keyframe.id === "ai-explicit-pose-plan-vector-contact");
const plannedTargetKey = aiPoseKeys.find((keyframe) => keyframe.id === "ai-explicit-pose-plan-raze-reaction");
assert.ok(plannedActorKey.pose.rootX !== engine.DEFAULT_RIG_POSES.vector.rootX, "AI-authored pose should affect the actor's compiled contact path");
assert.ok(plannedActorKey.pose.torsoRotation < 0 || plannedActorKey.pose.rightUpperArm > 90, "AI-authored action intent should survive the physical contact solver");
assert.ok(plannedTargetKey.pose.rootX > engine.DEFAULT_RIG_POSES.raze.rootX && plannedTargetKey.pose.rootX < 754, "AI-authored target reaction should be eased progressively instead of teleporting to its final pose");
assert.ok(plannedTargetKey.pose.torsoRotation > 0 && plannedTargetKey.pose.torsoRotation < 42, "AI-authored target body rotation should be eased into the reaction");
const launchContinuity = engine.compileBeatsToKeyframes([{
  id: "launch-continuity", startFrame: 0, endFrame: 30, actor: "vector", action: "Dash punch",
  move: "direct burst", target: "raze torso", effect: "impact", impact: 5,
  actionType: "attack", targetActor: "raze", reaction: "launch", trajectory: "dash", contactRatio: 0.62
}], 60);
let maxLaunchStep = 0;
let previousLaunchPose = null;
for (let frame = 0; frame <= 30; frame += 1) {
  const pose = engine.evaluateRigPose(launchContinuity, "raze", frame);
  if (previousLaunchPose) maxLaunchStep = Math.max(maxLaunchStep, Math.hypot(pose.rootX - previousLaunchPose.rootX, pose.rootY - previousLaunchPose.rootY));
  previousLaunchPose = pose;
}
assert.ok(maxLaunchStep < 40, `launch recoil should distribute root movement over time (max ${maxLaunchStep.toFixed(1)}px/frame)`);
const launchTargetKeys = launchContinuity.filter((keyframe) => keyframe.actor === "raze");
assert.ok(!launchTargetKeys.some((keyframe) => /auto gait/i.test(keyframe.label)), "knockback must not be misclassified as a walking/running step");
for (const keyframe of launchTargetKeys.filter((item) => /progressive target recoil|reaction follow-through/i.test(item.label))) {
  assert.ok(!keyframe.footLocks?.leftFoot && !keyframe.footLocks?.rightFoot, "impact travel must release ground pins instead of dragging feet through a knockback");
}
const landingPose = engine.evaluateRigPose(launchContinuity, "raze", 30);
const landingGeometry = geometry.getRigGeometry(landingPose, "raze");
assert.ok(Math.abs(landingGeometry.leftFoot.y - engine.FLOOR_Y) < 6, "launched fighter's left foot should reach the ground at landing");
assert.ok(Math.abs(landingGeometry.rightFoot.y - engine.FLOOR_Y) < 10, "launched fighter's right foot should reach the ground at landing");

// Aerial style is an attack style, not an unconditional jump command. Once a
// fighter is airborne, an aerial kick/punch/dodge must preserve its altitude.
const aerialCombo = engine.compileBeatsToKeyframes([
  {
    id: "aerial-takeoff", startFrame: 0, endFrame: 18, actor: "vector", action: "Jump", move: "vertical takeoff",
    target: "none", effect: "dust", impact: 2, actionType: "movement", targetActor: "none", reaction: "none", trajectory: "jump"
  },
  {
    id: "aerial-kick", startFrame: 19, endFrame: 42, actor: "vector", action: "Aerial kick", move: "midair roundhouse",
    target: "raze torso", effect: "cyan arc", impact: 4, actionType: "attack", combatStyle: "aerial",
    targetActor: "raze", reaction: "none", trajectory: "sweep"
  },
  {
    id: "aerial-punch", startFrame: 43, endFrame: 66, actor: "vector", action: "Aerial punch", move: "midair jab",
    target: "raze chest", effect: "cyan impact", impact: 3, actionType: "attack", combatStyle: "aerial",
    targetActor: "raze", reaction: "none", trajectory: "direct"
  },
  {
    id: "aerial-dodge", startFrame: 67, endFrame: 90, actor: "vector", action: "Air dodge", move: "midair evade",
    target: "incoming attack", effect: "afterimage", impact: 2, actionType: "movement", combatStyle: "aerial",
    targetActor: "none", reaction: "none", trajectory: "backstep"
  }
], 96);
const takeoff = aerialCombo.find((keyframe) => keyframe.id === "aerial-takeoff-vector-contact");
const aerialKick = aerialCombo.find((keyframe) => keyframe.id === "aerial-kick-vector-contact");
const aerialPunch = aerialCombo.find((keyframe) => keyframe.id === "aerial-punch-vector-contact");
const aerialDodge = aerialCombo.find((keyframe) => keyframe.id === "aerial-dodge-vector-contact");
assert.ok(takeoff && takeoff.pose.rootY < engine.FLOOR_Y - 40, "jump should create a real takeoff height");
assert.ok(aerialKick && aerialKick.pose.rootY < engine.FLOOR_Y - 40, "aerial kick must remain airborne instead of snapping to jump height/floor");
assert.ok(aerialKick.pose.rightThigh > 40, "aerial kick must retain a forward striking leg after contact fitting rather than becoming a generic jump pose");
assert.ok(aerialPunch && aerialPunch.pose.rootY < engine.FLOOR_Y - 40, "aerial punch must preserve the current altitude");
const aerialPunchTarget = engine.evaluateRigPose(aerialCombo, "raze", aerialPunch.frame);
const aerialPunchSide = aerialPunch.pose.facing === -1 ? "left-hand" : "right-hand";
const aerialPunchHit = combat.detectCombatContact(aerialPunch.pose, "vector", aerialPunchTarget, "raze", 30, 26, undefined, undefined, [aerialPunchSide]);
assert.ok(aerialPunchHit?.hit, "aerial punch must make real contact with the opponent after the target's current reaction position is evaluated");
assert.ok(aerialDodge && Math.abs(aerialDodge.pose.rootY - aerialPunch.pose.rootY) < 40, "air dodge must not teleport the fighter to the ground plane");

const aerialLandingRecovery = aerialCombo.find((keyframe) => keyframe.id === "aerial-dodge-vector-recover");
assert.ok(aerialLandingRecovery?.label.includes("landing recovery"), "the final aerial beat should compile a visible landing phase when no next air-combo beat exists");
assert.equal(aerialLandingRecovery.pose.rootY, engine.FLOOR_Y, "the final aerial recovery should settle on the floor plane");
const aerialLandingGeometry = geometry.getRigGeometry(aerialLandingRecovery.pose, "vector");
assert.ok(Math.abs(aerialLandingGeometry.leftFoot.y - engine.FLOOR_Y) < 6 && Math.abs(aerialLandingGeometry.rightFoot.y - engine.FLOOR_Y) < 10, "the final aerial landing should solve both feet onto the floor");


const airborneTarget = { ...engine.DEFAULT_RIG_POSES.raze, rootY: 302 };
const airborneLaunch = engine.createReactionPose("raze", airborneTarget, engine.DEFAULT_RIG_POSES.vector, "launch", 5);
const airborneRecoil = engine.createReactionPose("raze", airborneTarget, engine.DEFAULT_RIG_POSES.vector, "recoil", 4);
assert.ok(airborneLaunch.rootY < airborneTarget.rootY, "launch reaction should add a relative vertical impulse to an airborne target");
assert.ok(airborneLaunch.rootY >= 250, "airborne launch should respect the rig's upper stage bound");
assert.ok(Math.abs(airborneRecoil.rootY - airborneTarget.rootY) <= 3, "ordinary recoil should not snap an airborne target to the floor");

const speedsterPunch = engine.compileBeatsToKeyframes([{
  id: "speedster-punch", startFrame: 0, endFrame: 24, actor: "vector", action: "Speedster punch", move: "rapid straight jab",
  target: "raze chest", effect: "speed trail", impact: 4, actionType: "attack", combatStyle: "speedster",
  targetActor: "raze", reaction: "none", trajectory: "direct"
}], 36).find((keyframe) => keyframe.id === "speedster-punch-vector-contact");
assert.ok(speedsterPunch, "speedster punch should compile a contact pose");
assert.equal(speedsterPunch.pose.rightThigh, 30, "speedster attack style must not replace the punch with a pure dash-running pose");

// Simultaneous clashes can include one airborne fighter and one grounded fighter.
// Each actor must compile its own landing decision without leaking state across actors.
const mixedHeightClash = engine.compileBeatsToKeyframes([
  {
    id: "vector-takeoff-before-clash", startFrame: 0, endFrame: 18, actor: "vector", action: "Jump", move: "vertical takeoff",
    target: "none", effect: "dust", impact: 2, actionType: "movement", targetActor: "none", reaction: "none", trajectory: "jump"
  },
  {
    id: "mixed-height-clash", startFrame: 19, endFrame: 42, actor: "both", action: "Simultaneous energy clash", move: "midair collision",
    target: "each other", effect: "shockwave", impact: 4, actionType: "clash", targetActor: "none", reaction: "none", trajectory: "direct"
  }
], 54);
assert.ok(mixedHeightClash.some((keyframe) => keyframe.id === "mixed-height-clash-vector-recover"), "simultaneous clash must compile recovery for airborne Vector without crashing");
assert.ok(mixedHeightClash.some((keyframe) => keyframe.id === "mixed-height-clash-raze-recover"), "simultaneous clash must compile recovery for grounded Raze without sharing the other actor's landing state");
const vectorClashLanding = mixedHeightClash.find((keyframe) => keyframe.id === "mixed-height-clash-vector-recover");
assert.equal(vectorClashLanding.label.includes("landing recovery"), true, "airborne fighter should enter landing recovery after the clash");
const razeClashRecovery = mixedHeightClash.find((keyframe) => keyframe.id === "mixed-height-clash-raze-recover");
assert.equal(razeClashRecovery.label.includes("landing recovery"), false, "grounded fighter should not be forced through an aerial landing phase");

const speedsterKeys = engine.compileBeatsToKeyframes([{
  id: "speedster-punch", startFrame: 0, endFrame: 24, actor: "vector", action: "Speedster punch", move: "rapid straight jab",
  target: "raze chest", effect: "speed trail", impact: 4, actionType: "attack", combatStyle: "speedster",
  targetActor: "raze", trajectory: "direct"
}], 36);
const speedsterTarget = engine.evaluateRigPose(speedsterKeys, "raze", speedsterPunch.frame);
const speedsterSide = speedsterPunch.pose.facing === -1 ? "left-hand" : "right-hand";
const speedsterHit = combat.detectCombatContact(speedsterPunch.pose, "vector", speedsterTarget, "raze", 30, 26, undefined, undefined, [speedsterSide]);
assert.ok(speedsterHit?.hit, "speedster punch must retain a real strike contact rather than becoming a pure dash pose");
const clampedPlan = engine.compileBeatsToKeyframes([{
  id: "clamped-pose-plan", startFrame: 0, endFrame: 20, actor: "vector", action: "Punch", move: "direct", target: "raze", effect: "impact", impact: 3,
  actorPose: { ...engine.DEFAULT_RIG_POSES.vector, rootX: 999, rightUpperArm: 220 }
}], 30).find((keyframe) => keyframe.id === "clamped-pose-plan-vector-contact");
assert.ok(clampedPlan.pose.rootX >= 80 && clampedPlan.pose.rootX <= 880, "AI pose root coordinates must stay inside the canvas bounds after contact fitting");
assert.ok(Math.abs(clampedPlan.pose.rightUpperArm) <= 160, "AI pose joint angles must stay inside editor limits after contact fitting");
const counterKeys = engine.compileBeatsToKeyframes([{
  id: "target-counter", startFrame: 0, endFrame: 24, actor: "vector", action: "Failed strike", move: "overextended attack", target: "raze", effect: "counter opening", impact: 3,
  targetActor: "raze", reaction: "counter", actionType: "attack", trajectory: "direct", contactRatio: 0.68
}], 36);
const counterPose = counterKeys.find((keyframe) => keyframe.id === "target-counter-raze-reaction");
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
const neutralTargetContact = neutralTargetPlan.find((keyframe) => keyframe.id === "neutral-target-plan-raze-reaction");
assert.ok(neutralTargetContact.pose.rootX > engine.DEFAULT_RIG_POSES.raze.rootX, "a neutral AI target pose must fall back to a visible knockback response");

console.log("Keyframe tools tests passed (deep clipboard, group paste, relative offsets, group retime, collision and bounds guards).");


// Frame-by-frame automatic foot planting: stance feet remain fixed in world space,
// running stays within the IK reach envelope, and anchors are released before takeoff.
function makeFootKey(id, frame, rootX, rootY = engine.FLOOR_Y) {
  return {
    id, frame, actor: "vector", label: id, easing: "linear",
    pose: { ...engine.DEFAULT_RIG_POSES.vector, rootX, rootY }
  };
}
const stanceKeys = engine.applyAutomaticFootPlanting([
  makeFootKey("stance-start", 0, 365), makeFootKey("stance-end", 24, 365)
]);
let stanceDrift = 0;
for (let frame = 0; frame <= 24; frame += 1) {
  const pose = engine.evaluateRigPose(stanceKeys, "vector", frame);
  const locks = engine.evaluateRigFootLocks(stanceKeys, "vector", frame);
  const rig = geometry.getRigGeometry(pose, "vector");
  for (const foot of ["leftFoot", "rightFoot"]) {
    if (locks?.[foot]) stanceDrift = Math.max(stanceDrift, Math.hypot(rig[foot].x - locks[foot].x, rig[foot].y - locks[foot].y));
  }
}
assert.ok(stanceDrift < 0.5, `standing feet should remain planted (max drift ${stanceDrift.toFixed(2)}px)`);

const runKeys = engine.applyAutomaticFootPlanting([
  { ...makeFootKey("run-start", 0, 365), label: "Run forward · start" },
  { ...makeFootKey("run-mid", 12, 430), label: "Run forward · stride" },
  { ...makeFootKey("run-end", 24, 510), label: "Run forward · settle" }
]);
assert.ok(runKeys.some((keyframe) => /auto gait/i.test(keyframe.label)), "large grounded translation should insert intermediate gait keys");
let runFootDrift = 0;
for (let frame = 0; frame <= 24; frame += 1) {
  const pose = engine.evaluateRigPose(runKeys, "vector", frame);
  const locks = engine.evaluateRigFootLocks(runKeys, "vector", frame);
  const rig = geometry.getRigGeometry(pose, "vector");
  for (const foot of ["leftFoot", "rightFoot"]) {
    if (locks?.[foot]) runFootDrift = Math.max(runFootDrift, Math.hypot(rig[foot].x - locks[foot].x, rig[foot].y - locks[foot].y));
  }
}
assert.ok(runFootDrift < 5, `running foot IK drift should stay below 5px (max ${runFootDrift.toFixed(2)}px)`);

const jumpKeys = engine.applyAutomaticFootPlanting([
  makeFootKey("jump-ground", 0, 365),
  makeFootKey("jump-takeoff", 4, 380, 380),
  makeFootKey("jump-apex", 10, 430, 290),
  makeFootKey("jump-land", 18, 500, engine.FLOOR_Y),
  makeFootKey("jump-settle", 24, 500, engine.FLOOR_Y)
]);
let airborneFrames = 0;
for (let frame = 0; frame <= 24; frame += 1) {
  const pose = engine.evaluateRigPose(jumpKeys, "vector", frame);
  const locks = engine.evaluateRigFootLocks(jumpKeys, "vector", frame);
  if (pose.rootY < engine.FLOOR_Y - 14) {
    airborneFrames += 1;
    assert.ok(!locks?.leftFoot && !locks?.rightFoot, `airborne frame ${frame} must release both ground anchors`);
  }
}
assert.ok(airborneFrames > 0, "jump fixture must exercise airborne frames");

// A planted anchor is a world-space constraint, not a point that interpolates across the floor.
const lockA = { leftFoot: { x: 310, y: 416 }, rightFoot: null };
const lockB = { leftFoot: { x: 370, y: 416 }, rightFoot: null };
const lockInterpolation = engine.evaluateRigFootLocks([
  { ...makeFootKey("anchor-a", 0, 365), footLocks: lockA },
  { ...makeFootKey("anchor-b", 12, 390), footLocks: lockB }
], "vector", 6);
assert.equal(lockInterpolation.leftFoot.x, 310, "foot anchor must not slide/interpolate between world-space positions");

// Cubic easing must be deterministic, endpoint-safe and applied between authored keys.
const easing = { x1: 0.42, y1: 0.02, x2: 0.58, y2: 0.98 };
assert.equal(engine.applyCubicBezierEasing(0, easing), 0, "cubic easing must preserve its start endpoint");
assert.equal(engine.applyCubicBezierEasing(1, easing), 1, "cubic easing must preserve its end endpoint");
const easedQuarter = engine.applyCubicBezierEasing(0.25, easing);
const easedThreeQuarter = engine.applyCubicBezierEasing(0.75, easing);
assert.ok(easedQuarter > 0 && easedQuarter < easedThreeQuarter && easedThreeQuarter < 1, "cubic easing should be monotonic for a standard ease curve");
const customKeys = [
  { id: "ease-a", frame: 0, actor: "vector", label: "A", easing: "linear", pose: { ...base } },
  { id: "ease-b", frame: 24, actor: "vector", label: "B", easing: "linear", easingCurve: easing, pose: { ...base, rootX: base.rootX + 120, leftFootRoll: 28, leftToeAngle: 18 } }
];
const customPose = engine.evaluateRigPose(customKeys, "vector", 6);
assert.ok(customPose.rootX > base.rootX && customPose.rootX < base.rootX + 60, "custom cubic easing must affect interpolated rig position");
assert.ok(customPose.leftFootRoll > 0 && customPose.leftToeAngle > 0, "foot roll and toe controls must interpolate for existing and new keys");
const toeStraight = geometry.getRigGeometry({ ...base, leftFootRoll: 0, leftToeAngle: 0 }, "vector");
const toeRolled = geometry.getRigGeometry({ ...base, leftFootRoll: 32, leftToeAngle: 24 }, "vector");
assert.ok(Math.hypot(toeStraight.leftToe.x - toeRolled.leftToe.x, toeStraight.leftToe.y - toeRolled.leftToe.y) > 5,
  "foot roll and toe articulation must visibly change toe geometry");
