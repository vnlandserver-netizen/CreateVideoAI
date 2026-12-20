const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const rigSource = fs.readFileSync(path.join(root, "lib/rig-geometry.ts"), "utf8");
const rigJs = ts.transpileModule(rigSource, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const rigModule = { exports: {} };
vm.runInNewContext(rigJs, { module: rigModule, exports: rigModule.exports, require: () => ({}), Math, Number, Object, Array });
const engineSource = fs.readFileSync(path.join(root, "lib/combat-engine.ts"), "utf8");
const engineJs = ts.transpileModule(engineSource, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const engineModule = { exports: {} };
vm.runInNewContext(engineJs, { module: engineModule, exports: engineModule.exports, require: (id) => id === "@/lib/rig-geometry" ? rigModule.exports : ({}), Math, Number, Object, Array });
const { DEFAULT_RIG_POSES } = (() => {
  const source = fs.readFileSync(path.join(root, "lib/rig-engine.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(js, { module: mod, exports: mod.exports, require: (id) => id === "@/lib/rig-geometry" ? { applyFootLocks: (pose) => pose } : { normalizeBeatMetadata: (b) => b }, Math, Number, Object, Array, Map, Set });
  return mod.exports;
})();
const { buildCombatVolumes, detectCombatContact } = engineModule.exports;
assert.equal(buildCombatVolumes(DEFAULT_RIG_POSES.vector, "vector").length, 7);
assert.equal(detectCombatContact(DEFAULT_RIG_POSES.vector, "vector", DEFAULT_RIG_POSES.vector, "vector"), null);
const noContact = detectCombatContact(DEFAULT_RIG_POSES.vector, "vector", DEFAULT_RIG_POSES.raze, "raze");
assert.ok(noContact && noContact.hit === false, "separated rigs should report their nearest gap");
// Regression: the geometrically nearest pair (hand→head) is just outside its
// smaller radius, while another pair (hand→upper body) is overlapping.
const nearMissButActualHit = detectCombatContact(
  { ...DEFAULT_RIG_POSES.vector, rightUpperArm: -105, rightForearm: 135 },
  "vector",
  { ...DEFAULT_RIG_POSES.raze, rootX: 342 },
  "raze"
);
assert.ok(nearMissButActualHit?.hit, "contact detection must prefer any overlapping hitbox/hurtbox pair over a closer non-hit pair");
assert.equal(nearMissButActualHit.targetVolume.kind, "hurtbox", "contact detection should select a real overlapping hurtbox, not the nearest non-contact pair");
console.log("Combat volume tests passed (nearest gap and hit-priority selection).");
