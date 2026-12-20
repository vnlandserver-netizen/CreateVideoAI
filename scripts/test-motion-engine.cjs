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
    if (request === "@/lib/types") return {};
    if (request === "@/lib/beat-metadata") return loadTs("lib/beat-metadata.ts");
    return require(request);
  };
  new Function("require", "module", "exports", compiled)(localRequire, module, module.exports);
  return module.exports;
}

const motion = loadTs("lib/motion-engine.ts");
const metadata = loadTs("lib/beat-metadata.ts");
const base = { rootX: 365, rootY: 416, rootRotation: 0, headRotation: 0, torsoRotation: 0, leftUpperArm: -54, leftForearm: -24, rightUpperArm: 58, rightForearm: 28, leftThigh: -18, leftShin: -8, rightThigh: 22, rightShin: 12 };
const target = { rootX: 595, rootY: 416, rootRotation: 0, headRotation: 0, torsoRotation: 0, leftUpperArm: -58, leftForearm: -28, rightUpperArm: 54, rightForearm: 24, leftThigh: -22, leftShin: -12, rightThigh: 18, rightShin: 8 };

for (const span of [8, 10, 12, 18, 24, 36]) {
  const phases = motion.createMotionPhaseFrames(10, 10 + span, 0.66);
  const values = [phases.anticipation, phases.windup, phases.drive, phases.contact, phases.followThrough, phases.recovery];
  assert.equal(new Set(values).size, 6, `all six motion phases must remain distinct for a ${span}-frame beat`);
  assert.ok(values.every((value, index) => index === 0 || value > values[index - 1]), "motion phases must be strictly chronological");
  assert.equal(values[0], 10);
  assert.equal(values[5], 10 + span);
}

const cases = [
  [{ action: "Cross combo", move: "boxing punches", actor: "vector" }, "martial-arts"],
  [{ action: "Blink strike", move: "rapid dash afterimage", actor: "vector" }, "speedster"],
  [{ action: "Aerial combo", move: "midair spin", actor: "vector" }, "aerial"],
  [{ action: "Heavy smash", move: "ground pound", actor: "raze" }, "heavy"],
  [{ action: "Sword slash", move: "blade parry", actor: "raze" }, "weapon"],
  [{ action: "Charged beam", move: "energy projectile", actor: "vector" }, "energy"],
  [{ action: "Feint", move: "tactical bait counter", actor: "raze" }, "tactical"],
  [{ action: "Break block", move: "environment prop", actor: "vector" }, "environmental"]
];
for (const [beat, expected] of cases) {
  assert.equal(motion.classifyCombatStyle(beat), expected, `${beat.action} should map to ${expected}`);
}
assert.equal(motion.classifyCombatStyle({ combatStyle: "heavy", action: "Punch", move: "jab" }), "heavy", "explicit AI style should take priority over generic wording");
assert.equal(metadata.inferActionType({ action: "Approach", move: "close distance", target: "raze", effect: "none" }), "movement", "approach must be locomotion, not idle stance");
assert.equal(metadata.inferActionType({ action: "Retreat", move: "back away", target: "raze", effect: "none" }), "movement", "retreat must be locomotion, not idle stance");
assert.equal(metadata.inferActionType({ action: "Aerial uppercut", move: "rising strike", target: "raze", effect: "impact" }), "attack", "uppercut remains an attack even when rising");
assert.equal(motion.classifyMotionFamily({ actionType: "movement", action: "Approach", move: "close distance" }), "locomotion", "approach should compile as a locomotion family");
assert.equal(motion.classifyMotionFamily({ actionType: "attack", action: "Uppercut", move: "rising arc", trajectory: "arc" }), "punch", "uppercut must not be reclassified as a jump");
const optionalDeformCurrent = { ...base, deformX: 1.12, deformY: 0.9 };
const legacyPlannedPose = { ...base, rightUpperArm: 112 };
assert.equal(motion.isActionPoseMeaningful(optionalDeformCurrent, legacyPlannedPose, "punch"), true, "optional deformation fields missing from a legacy planned pose must not produce NaN or hide a meaningful arm action");
assert.equal(motion.isActionPoseMeaningful(base, { ...base, deformX: 1.08, deformY: 0.94 }, "punch"), false, "small squash/stretch metadata alone must not be mistaken for a full attack pose");
assert.equal(motion.isRangedBeat({ combatStyle: "energy", action: "Beam", move: "fire projectile" }), true, "energy projectile attacks should not be forced into melee contact fitting");
assert.equal(motion.classifyMotionFamily({ combatStyle: "aerial", action: "Aerial kick", move: "midair roundhouse", trajectory: "sweep" }), "kick", "aerial combat style must not reclassify an aerial kick as a jump");
assert.equal(motion.classifyMotionFamily({ combatStyle: "aerial", action: "Aerial punch", move: "midair jab", trajectory: "direct" }), "punch", "aerial combat style must preserve the attack family for aerial punches");

const heavyBeat = { actor: "raze", action: "Heavy smash", move: "ground pound", combatStyle: "heavy", impact: 5, actionType: "attack" };
const speedBeat = { actor: "vector", action: "Blink strike", move: "rapid dash", combatStyle: "speedster", impact: 4, actionType: "attack" };
const martialBeat = { actor: "vector", action: "Punch", move: "jab", combatStyle: "martial-arts", impact: 3, actionType: "attack" };
const heavyAnticipation = motion.createAnticipationPose("raze", heavyBeat, target, base);
const speedAnticipation = motion.createAnticipationPose("vector", speedBeat, base, target);
assert.ok(Math.abs(heavyAnticipation.torsoRotation) > Math.abs(motion.createAnticipationPose("raze", martialBeat, target, base).torsoRotation), "heavy style should load noticeably more torso weight before impact");
assert.ok(heavyAnticipation.rootY > target.rootY, "heavy style should visibly compress before committing weight");
assert.ok(speedAnticipation.rootX < base.rootX, "speedster style should pull back before a rapid launch");

const heavyFollow = motion.createFollowThroughPose("raze", heavyBeat, target, base);
const martialFollow = motion.createFollowThroughPose("vector", martialBeat, base, target);
assert.ok(Math.abs(heavyFollow.rootX - target.rootX) > Math.abs(martialFollow.rootX - base.rootX), "heavy attacks should have stronger follow-through overshoot");


const airborne = { ...base, rootY: 292, facing: -1 };
const airborneGuard = motion.createGuardPose("vector", airborne, { ...target, rootX: 180 });
const airborneRecovery = motion.createRecoveryPose("vector", airborneGuard, { ...target, rootX: 180 });
const airborneIdle = motion.createGuardIdlePose("vector", airborne, 1.2, { ...target, rootX: 180 });
assert.equal(airborneGuard.rootY, 292, "guard pose must preserve airborne height");
assert.equal(airborneRecovery.rootY, 292, "recovery must not teleport airborne fighters to the floor");
assert.ok(airborneIdle.rootY < 292 && airborneIdle.rootY > 250, "airborne idle should breathe around the current altitude");
assert.equal(airborneGuard.facing, -1, "guard pose should preserve the current facing when the target is directly aligned");

const airborneAerialWindup = motion.createAnticipationPose("vector", {
  actor: "vector", action: "Aerial punch", move: "midair jab", actionType: "attack", combatStyle: "aerial", trajectory: "direct", impact: 3
}, airborne, target);
assert.equal(airborneAerialWindup.rootY, airborne.rootY, "aerial fighting style must not add altitude on every midair attack wind-up");


const curve = motion.motionPathCurve(base, { ...base, rootX: base.rootX + 140, rootY: base.rootY - 65 }, 42);
assert.equal(curve.type, "bezier");
assert.ok([curve.control1X, curve.control1Y, curve.control2X, curve.control2Y].every(Number.isFinite), "motion paths must contain finite Bezier control points");

console.log("Motion 2.1 tests passed (six distinct phases, eight combat styles, ranged handling, anticipation, weight and follow-through).");
