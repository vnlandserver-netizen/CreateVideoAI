const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../lib/animation-dynamics.ts"), "utf8");
const previewSource = fs.readFileSync(path.join(__dirname, "../components/animation-preview.tsx"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = { exports: {} };
const localRequire = (request) => {
  if (request === "@/lib/types") return {};
  if (request === "@/lib/combat-physics") {
    const physicsSource = fs.readFileSync(path.join(__dirname, "../lib/combat-physics.ts"), "utf8");
    const physicsJs = ts.transpileModule(physicsSource, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
    const physicsModule = { exports: {} };
    new Function("require", "module", "exports", physicsJs)(() => ({}), physicsModule, physicsModule.exports);
    return physicsModule.exports;
  }
  return require(request);
};
new Function("require", "module", "exports", js)(localRequire, loaded, loaded.exports);
const { deriveCombatImpactReactionPose } = loaded.exports;

const base = {
  facing: 1, rootX: 300, rootY: 416, rootRotation: 0, headRotation: 0, torsoRotation: 0,
  leftUpperArm: -54, leftForearm: -24, rightUpperArm: 58, rightForearm: 28,
  leftThigh: -18, leftShin: -8, rightThigh: 22, rightShin: 12, deformX: 1, deformY: 1
};
const input = { frame: 6, contactFrame: 3, direction: 1, impact: 5, attackerVelocityX: 42, attackerVelocityY: -4, reaction: "heavy-recoil", family: "heavy" };
const reaction = deriveCombatImpactReactionPose(base, input);
assert.ok(reaction.rootX > base.rootX, "confirmed contact should push the target in the impact direction");
assert.ok(reaction.rootY < base.rootY, "heavy recoil should lift the target slightly");
assert.notEqual(reaction.torsoRotation, base.torsoRotation, "impact should create a bounded torso recoil");
assert.ok(reaction.deformX >= 0.82 && reaction.deformX <= 1.22);
assert.ok(reaction.deformY >= 0.82 && reaction.deformY <= 1.22);

const opposite = deriveCombatImpactReactionPose(base, { ...input, direction: -1 });
assert.ok(opposite.rootX < base.rootX, "opposite-facing contact should push in the opposite direction");
const blocked = deriveCombatImpactReactionPose(base, { ...input, reaction: "block" });
assert.ok(blocked.rootX - base.rootX < reaction.rootX - base.rootX, "a guarded impact should have a smaller body displacement");
assert.deepEqual(deriveCombatImpactReactionPose(base, { ...input, frame: 2 }), base, "reaction must not appear before the contact frame");
assert.deepEqual(deriveCombatImpactReactionPose(base, { ...input, frame: 64 }), base, "render-only response must settle back to the authored pose");
assert.deepEqual(deriveCombatImpactReactionPose(base, { ...input, frame: Number.NaN }), base, "invalid frame values must safely preserve the authored pose");
const launch = deriveCombatImpactReactionPose(base, { ...input, frame: 8, reaction: "launch" });
assert.ok(launch.rootY < base.rootY, "launch reaction should use a vertical impulse");
const groundedRecovery = deriveCombatImpactReactionPose(base, { ...input, frame: 40, reaction: "launch" });
assert.ok(Math.abs(groundedRecovery.rootY - base.rootY) < 5, "ground contact and damped recovery should return near the authored baseline");
assert.match(previewSource, /if \(verifiedContact\?\.hit\)/, "the Canvas renderer must only apply recoil after verified geometric contact");
assert.match(previewSource, /deriveCombatImpactReactionPose\(/, "the recoil function must be wired into the actual Canvas renderer");
console.log("Combat impact reaction tests passed (direction, weight, block attenuation, bounds and deterministic settling).");
