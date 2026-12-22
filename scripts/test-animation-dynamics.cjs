const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../lib/animation-dynamics.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = { exports: {} };
const localRequire = (request) => request === "@/lib/types" ? {} : request === "@/lib/combat-physics" ? (() => { const source = fs.readFileSync(path.join(__dirname, "../lib/combat-physics.ts"), "utf8"); const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText; const module = { exports: {} }; new Function("require", "module", "exports", js)(() => ({}), module, module.exports); return module.exports; })() : require(request);
new Function("require", "module", "exports", js)(localRequire, loaded, loaded.exports);
const { angleDeltaDegrees, samplePoseDynamics, deriveSecondaryMotionPose, getImpactEnvelope } = loaded.exports;

const base = {
  facing: 1, rootX: 300, rootY: 416, rootRotation: 0, headRotation: 0, torsoRotation: 0,
  leftUpperArm: -54, leftForearm: -24, rightUpperArm: 58, rightForearm: 28,
  leftThigh: -18, leftShin: -8, rightThigh: 22, rightShin: 12,
  deformX: 1, deformY: 1
};
const previousPrevious = { ...base, rootX: 290, rootRotation: 170, torsoRotation: 170 };
const previous = { ...base, rootX: 300, rootRotation: -175, torsoRotation: -175 };
const current = { ...base, rootX: 322, rootRotation: -165, torsoRotation: -160 };

assert.equal(angleDeltaDegrees(170, -170), 20, "angle wrapping must use the short signed direction across 180 degrees");
const sample = samplePoseDynamics(previous, current, previousPrevious);
assert.equal(sample.velocityX, 22);
assert.equal(sample.accelerationX, 12);
assert.ok(Number.isFinite(sample.angularVelocity));
const visual = deriveSecondaryMotionPose(previousPrevious, previous, current, "vector", 0.8);
const travelVisual = deriveSecondaryMotionPose(previousPrevious, previous, current, "vector", 0);
assert.notEqual(visual.headRotation, current.headRotation, "head should counter-rotate with body angular velocity");
assert.ok(travelVisual.deformX > 1 && travelVisual.deformY < 1, "fast travel should create bounded horizontal stretch");
assert.ok(visual.deformX < travelVisual.deformX && visual.deformY > travelVisual.deformY, "contact should compress the body relative to the travel stretch");
assert.ok(visual.deformX <= 1.22 && visual.deformY >= 0.82, "secondary deformation must remain within rig storage limits");
assert.ok(Number.isFinite(visual.leftUpperArm) && Number.isFinite(visual.rightUpperArm));
assert.notEqual(visual.neckRotation, current.neckRotation, "neck should lag slightly behind torso acceleration");
assert.notEqual(visual.spineRotation, current.spineRotation, "spine should counter-rotate to avoid a rigid one-piece torso");
assert.notEqual(visual.pelvisRotation, current.pelvisRotation, "pelvis should carry a restrained follow-through offset");
assert.notEqual(visual.leftWristRotation, current.leftWristRotation, "left wrist should continue through the torso turn");
assert.notEqual(visual.rightAnkleRotation, current.rightAnkleRotation, "ankles should react to vertical movement and landing without altering leg IK");
assert.equal(visual.leftThigh, current.leftThigh, "secondary dynamics must not override planted-leg IK channels");
const untouched = deriveSecondaryMotionPose(undefined, undefined, current, "vector", 1);
assert.deepEqual(untouched, current, "the first frame must preserve the authored pose without a velocity sample");
assert.equal(getImpactEnvelope(10, 10, 2), 1);
assert.equal(getImpactEnvelope(11, 10, 2), 0.5);
assert.equal(getImpactEnvelope(12, 10, 2), 0);
assert.equal(getImpactEnvelope(Number.NaN, 10, 2), 0);
const invalidImpact = deriveSecondaryMotionPose(previousPrevious, previous, current, "vector", Number.NaN);
const noImpact = deriveSecondaryMotionPose(previousPrevious, previous, current, "vector", 0);
assert.deepEqual(invalidImpact, noImpact, "non-finite contact intensity must safely behave as no impact");

console.log("Animation dynamics tests passed (velocity, acceleration, angular wrap, secondary overlap, bounded squash/stretch and contact pulse).");
