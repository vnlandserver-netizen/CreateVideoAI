const assert = require("node:assert/strict");
const path = require("node:path");
const ts = require("typescript");

const source = require("node:fs").readFileSync(path.join(__dirname, "..", "lib/beat-metadata.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
}).outputText;
const loadedModule = { exports: {} };
new Function("require", "module", "exports", compiled)((name) => {
  if (name === "@/lib/types") return {};
  return require(name);
}, loadedModule, loadedModule.exports);
const { normalizeBeatMetadata } = loadedModule.exports;

const legacyStance = normalizeBeatMetadata({
  id: "stance", startFrame: 0, endFrame: 12, actor: "vector", action: "Enter combat stance", move: "guard", target: "none", effect: "none", impact: 1
});
assert.equal(legacyStance.actionType, "stance");
assert.equal(legacyStance.targetActor, "none", "non-interactive stance beats should not acquire a fake target");
assert.equal(legacyStance.reaction, "none");

const selfTarget = normalizeBeatMetadata({
  id: "self-target", startFrame: 0, endFrame: 12, actor: "vector", action: "Punch", move: "direct", target: "raze", effect: "flash", impact: 3, targetActor: "vector", reaction: "recoil"
});
assert.equal(selfTarget.targetActor, "raze", "an actor must never be normalized as its own target");

const simultaneous = normalizeBeatMetadata({
  id: "clash", startFrame: 0, endFrame: 12, actor: "both", action: "Weapon clash", move: "simultaneous", target: "each other", effect: "sparks", impact: 4, targetActor: "raze"
});
assert.equal(simultaneous.targetActor, "none", "simultaneous clashes must not declare one fighter as its own target");
const explicitNoVfx = normalizeBeatMetadata({
  id: "quiet-hit", startFrame: 0, endFrame: 12, actor: "vector", action: "Punch", move: "direct strike", target: "raze", effect: "none", impact: 2, vfx: []
});
assert.deepEqual(explicitNoVfx.vfx, [], "an explicit empty VFX list must suppress inferred effects");
const inferredLegacyVfx = normalizeBeatMetadata({
  id: "legacy-hit", startFrame: 0, endFrame: 12, actor: "vector", action: "Punch", move: "direct strike", target: "raze", effect: "flash", impact: 2
});
assert.ok(inferredLegacyVfx.vfx.includes("impact-burst"), "legacy beats without a VFX field should infer an effect");

const ambiguousHit = normalizeBeatMetadata({
  id: "hit-with-no-reaction", startFrame: 0, endFrame: 12, actor: "vector", action: "Punch",
  move: "direct strike", target: "raze torso", effect: "impact flash", impact: 3,
  actionType: "attack", targetActor: "raze", reaction: "none"
});
assert.equal(ambiguousHit.reaction, "recoil", "a successful attack cannot silently leave its target without a reaction");

const explicitMiss = normalizeBeatMetadata({
  id: "missed-punch", startFrame: 0, endFrame: 12, actor: "vector", action: "Punch misses",
  move: "overextended swing", target: "out of range; no contact with RAZE", effect: "speed trail", impact: 2,
  actionType: "attack", targetActor: "raze", reaction: "none"
});
assert.equal(explicitMiss.reaction, "none", "an explicitly missed attack may have no contact reaction");


const attackWithoutTarget = normalizeBeatMetadata({
  id: "attack-with-none-target", startFrame: 0, endFrame: 12, actor: "vector", action: "Punch",
  move: "direct strike", target: "raze torso", effect: "impact flash", impact: 3,
  actionType: "attack", targetActor: "none", reaction: "none"
});
assert.equal(attackWithoutTarget.targetActor, "raze", "a successful attack with targetActor=none must recover the opposing target");
assert.equal(attackWithoutTarget.reaction, "recoil", "a recovered successful attack must get a visible target reaction");
const whiffWithoutTarget = normalizeBeatMetadata({
  id: "attack-whiffs", startFrame: 0, endFrame: 12, actor: "vector", action: "Punch",
  move: "overextended swing", target: "misses into empty space", effect: "speed trail", impact: 2,
  actionType: "attack", targetActor: "none", reaction: "none"
});
assert.equal(whiffWithoutTarget.targetActor, "none", "an explicit whiff may remain without a target actor");
assert.equal(whiffWithoutTarget.reaction, "none", "an explicit whiff should not fabricate a hit reaction");


const aerialPunchInference = normalizeBeatMetadata({
  id: "aerial-punch-inference", startFrame: 0, endFrame: 18, actor: "vector",
  action: "Aerial punch", move: "midair jab", target: "raze chest", effect: "impact flash", impact: 3
});
assert.equal(aerialPunchInference.actionType, "attack", "aerial punch language must infer an attack, not generic movement");
assert.equal(aerialPunchInference.trajectory, "direct", "aerial descriptor alone must not force a jump trajectory");
assert.equal(aerialPunchInference.reaction, "recoil", "a real aerial punch must retain its visible target reaction");
const aerialKickInference = normalizeBeatMetadata({
  id: "aerial-kick-inference", startFrame: 0, endFrame: 18, actor: "vector",
  action: "Aerial kick", move: "midair roundhouse", target: "raze torso", effect: "impact flash", impact: 4
});
assert.equal(aerialKickInference.actionType, "attack", "aerial kick language must infer an attack");
assert.equal(aerialKickInference.trajectory, "sweep", "aerial kick must retain its kick arc instead of turning into a jump");
const guardedCounterKick = normalizeBeatMetadata({
  id: "guarded-counter-kick", startFrame: 0, endFrame: 24, actor: "vector",
  action: "Guard and counter-kick", move: "rotating block into kick", target: "raze", effect: "orange arc", impact: 3
});
assert.equal(guardedCounterKick.actionType, "attack", "a deliberate counter-kick after a guard must remain an offensive beat");
assert.equal(guardedCounterKick.targetActor, "raze", "a composite counter-kick must retain its opponent target");
assert.equal(guardedCounterKick.reaction, "recoil", "a composite counter-kick must retain a visible target reaction");
const duckingCounterKick = normalizeBeatMetadata({
  id: "duck-counter-kick", startFrame: 0, endFrame: 24, actor: "vector",
  action: "Duck under the counter-kick", move: "fold and slide underneath", target: "raze", effect: "dust", impact: 1
});
assert.equal(duckingCounterKick.actionType, "defense", "ducking under an opponent's counter-kick must remain defensive");


console.log("Beat metadata tests passed (legacy inference, composite guard-counter precedence, evasion precedence, non-interactive stance and safe target normalization).");
