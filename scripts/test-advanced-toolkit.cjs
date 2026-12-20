const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
function loadTs(relative, exports, mocks = {}) {
  const ts = require("typescript");
  const source = fs.readFileSync(path.join(root, relative), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  const sandbox = { module, exports: module.exports, require: (id) => mocks[id] ?? require(id), console, Math, Number, Set, Map, Object, Array };
  vm.runInNewContext(js, sandbox, { filename: relative });
  return exports.reduce((acc, key) => (acc[key] = module.exports[key], acc), {});
}
const rig = loadTs("lib/rig-engine.ts", ["DEFAULT_RIG_POSES"], { "@/lib/beat-metadata": { normalizeBeatMetadata: (beat) => beat }, "@/lib/rig-geometry": { applyFootLocks: (pose) => pose, getRigGeometry() { return {}; }, solveArmToTarget(pose) { return pose; }, solveLegToTarget(pose) { return pose; } }, "@/lib/motion-engine": {}, "@/lib/combat-engine": { detectCombatContact() { return null; } } });
const toolkit = loadTs("lib/animation-toolkit.ts", ["createPosePreset", "createBezierMotionCurve", "createWalkCycleKeyframes"], { "@/lib/types": {}, "@/lib/rig-engine": rig });
const { createPosePreset, createBezierMotionCurve, createWalkCycleKeyframes } = toolkit;
const guard = createPosePreset("vector", "guard");
assert.ok(guard.leftUpperArm !== rig.DEFAULT_RIG_POSES.vector.leftUpperArm);
assert.equal(guard.rootX, rig.DEFAULT_RIG_POSES.vector.rootX);
assert.equal(createBezierMotionCurve("vector", "arc").type, "bezier");
assert.ok(createBezierMotionCurve("vector", "dash", -1).control1X < 0, "motion curves must follow the pose facing after fighters cross");
const walk = createWalkCycleKeyframes("vector", 10, rig.DEFAULT_RIG_POSES.vector, (() => { let i = 0; return () => `k${++i}`; })());
assert.equal(walk.length, 5);
assert.equal(walk[0].frame, 10);
assert.equal(walk[4].frame, 22);
assert.ok(walk.every((key) => key.actor === "vector"));
console.log("Advanced animation toolkit tests passed.");
