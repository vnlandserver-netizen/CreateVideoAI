const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "lib/rig-geometry.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", js)(mod, mod.exports);
const { DEFAULT_CHARACTER_PROPORTIONS, normalizeCharacterProportions, getRigGeometry, moveRigHandle } = mod.exports;
const pose = {
  rootX: 315, rootY: 416, rootRotation: 0, headRotation: 0, torsoRotation: 0,
  leftUpperArm: -54, leftForearm: -24, rightUpperArm: 58, rightForearm: 28,
  leftThigh: -18, leftShin: -8, rightThigh: 22, rightShin: 12
};
const base = getRigGeometry(pose, "vector", DEFAULT_CHARACTER_PROPORTIONS.vector);
const tall = getRigGeometry(pose, "vector", { ...DEFAULT_CHARACTER_PROPORTIONS.vector, torsoScale: 1.4, legScale: 1.3 });
assert.ok(tall.shoulder.y < base.shoulder.y, "torso scale must alter shoulder placement");
assert.ok(Math.hypot(tall.leftFoot.x - tall.hip.x, tall.leftFoot.y - tall.hip.y) > Math.hypot(base.leftFoot.x - base.hip.x, base.leftFoot.y - base.hip.y), "leg scale must alter leg reach");
const clamped = normalizeCharacterProportions({ headScale: 9, torsoScale: Number.NaN }, "vector");
assert.equal(clamped.headScale, 1.45);
assert.equal(clamped.torsoScale, DEFAULT_CHARACTER_PROPORTIONS.vector.torsoScale);
const legacyPartial = normalizeCharacterProportions({ headScale: 1, torsoScale: 1, armScale: 1, legScale: 1, limbScale: 1 }, "vector");
for (const key of ["upperArmScale", "forearmScale", "upperLegScale", "lowerLegScale", "shoulderWidth", "handScale", "footScale", "neckScale"]) {
  assert.ok(Number.isFinite(legacyPartial[key]), `legacy proportion ${key} must resolve to a finite renderer value`);
}
const previewSource = fs.readFileSync(path.join(root, "components/animation-preview.tsx"), "utf8");
assert.match(previewSource, /normalizeCharacterProportions\(proportions, actor\)/, "canvas rendering must use the same legacy-safe proportions as IK geometry");
const dragged = moveRigHandle(pose, "vector", "rightHand", { x: base.rightHand.x + 10, y: base.rightHand.y - 12 }, undefined, { ...DEFAULT_CHARACTER_PROPORTIONS.vector, armScale: 1.3 });
assert.ok(Number.isFinite(dragged.rightUpperArm) && Number.isFinite(dragged.rightForearm));
console.log("Character proportions tests passed (geometry, IK, finite bounds and safe clamping).");
