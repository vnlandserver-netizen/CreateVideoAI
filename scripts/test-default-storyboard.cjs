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
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const module = { exports: {} };
  cache.set(absolutePath, module);
  const localRequire = (request) => {
    if (request.startsWith("@/")) return loadTs(`${request.slice(2)}.ts`);
    return require(request);
  };
  new Function("require", "module", "exports", compiled)(localRequire, module, module.exports);
  return module.exports;
}

const { DEFAULT_STORYBOARD } = loadTs("lib/default-storyboard.ts");
const { compileBeatsToKeyframes, evaluateRigPose, evaluateRigFootLocks, RIG_JOINTS } = loadTs("lib/rig-engine.ts");
const { analyzeSceneQuality } = loadTs("lib/scene-quality.ts");
const { detectCombatContact } = loadTs("lib/combat-engine.ts");
const { createMotionPhaseFrames, classifyMotionFamily } = loadTs("lib/motion-engine.ts");

const wallRunKick = DEFAULT_STORYBOARD.scenes.flatMap((scene) => scene.beats).find((beat) => beat.id === "demo-19");
assert.ok(wallRunKick, "starter wall-run kick must exist");
assert.equal(classifyMotionFamily(wallRunKick), "kick", "a combat kick that breaks a prop must retain kick choreography, not use a generic environment-interaction pose");

assert.equal(DEFAULT_STORYBOARD.durationSeconds, 20);
assert.equal(DEFAULT_STORYBOARD.scenes.length, 4);
assert.equal(DEFAULT_STORYBOARD.frameRate, 30);
assert.equal(DEFAULT_STORYBOARD.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0), 600);
assert.equal(DEFAULT_STORYBOARD.scenes.reduce((sum, scene) => sum + scene.beats.length, 0), 28);
assert.ok(DEFAULT_STORYBOARD.scenes.every((scene) => scene.durationFrames === 150));
assert.ok(DEFAULT_STORYBOARD.scenes.every((scene) => scene.beats.every((beat) => beat.actor === "vector" || beat.actor === "raze")), "default action beats must have a single explicit lead actor");
assert.ok(DEFAULT_STORYBOARD.scenes.every((scene) => scene.cameraKeyframes?.[0]?.frame === 0 && scene.cameraKeyframes.some((key) => key.frame > 0)), "each demo scene must include a planned camera change");
assert.ok(DEFAULT_STORYBOARD.scenes.some((scene) => scene.environmentProps?.length), "demo storyboard must contain interactive set dressing");
function sceneKeysForBreakdown(scene, beat) {
  const keys = compileBeatsToKeyframes(scene.beats, scene.durationFrames);
  return keys.find((key) => key.id === `${beat.id}-${beat.actor}-breakdown`);
}

const craftScores = [];
for (const scene of DEFAULT_STORYBOARD.scenes) {
  const report = analyzeSceneQuality(scene);
  craftScores.push(`${scene.id}:${report.animationCraft.score}/100 (${report.animationCraft.measurablePrinciples}/12 measurable; needs work: ${report.animationCraft.principles.filter((item) => item.score !== null && item.status === "needs-work").map((item) => `${item.name} ${item.score}`).join(", ") || "none"})`);
  assert.equal(report.score, 100, `${scene.id} starter scene should clear all deterministic structural QA checks; got ${report.score}/100: ${report.issues.map((issue) => issue.problem).join(" | ")}`);
  assert.equal(report.animationCraft.principles.length, 12, `${scene.id} must expose all twelve craft diagnostics`);
  assert.equal(report.animationCraft.principles.find((item) => item.id === "solid-drawing").status, "manual-review", `${scene.id} Solid Drawing must remain a human-review gate`);
  assert.equal(report.animationCraft.principles.find((item) => item.id === "appeal").status, "manual-review", `${scene.id} Appeal must remain a human-review gate`);
  assert.ok(!report.issues.some((issue) => issue.severity === "critical" || issue.severity === "major"), `${scene.id} starter scene must not retain critical/major QA issues`);
  for (const beat of scene.beats.filter((candidate) => candidate.actionType === "attack" || candidate.actionType === "clash")) {
    assert.ok(beat.actorPose && beat.targetPose, `${beat.id} starter contact beat must contain explicit portable actor/target snapshots`);
    const phase = createMotionPhaseFrames(beat.startFrame, beat.endFrame, beat.contactRatio);
    const breakdown = sceneKeysForBreakdown(scene, beat);
    assert.ok(breakdown, `${beat.id} must compile a distinct pose-to-pose breakdown key between drive and contact`);
    assert.ok(breakdown.frame > phase.drive && breakdown.frame < phase.contact, `${beat.id} breakdown must be ordered strictly between drive and contact`);
    assert.ok(RIG_JOINTS.every((joint) => Number.isFinite(beat.actorPose[joint.key]) && beat.actorPose[joint.key] >= joint.min && beat.actorPose[joint.key] <= joint.max), `${beat.id} actor snapshot must remain inside editor limits`);
    assert.ok(RIG_JOINTS.every((joint) => Number.isFinite(beat.targetPose[joint.key]) && beat.targetPose[joint.key] >= joint.min && beat.targetPose[joint.key] <= joint.max), `${beat.id} target snapshot must remain inside editor limits`);
  }
}

// Validate physical hit contact at each planned contact phase. Structural metadata
// alone is insufficient: an attack beat must place an allowed limb inside a target hurtbox.
let physicalAttackContacts = 0;
for (const scene of DEFAULT_STORYBOARD.scenes) {
  const sceneKeys = compileBeatsToKeyframes(scene.beats, scene.durationFrames);
  for (const beat of scene.beats.filter((candidate) =>
    (candidate.actionType === "attack" || candidate.actionType === "clash") &&
    candidate.targetActor && candidate.targetActor !== "none"
  )) {
    const phase = createMotionPhaseFrames(beat.startFrame, beat.endFrame, beat.contactRatio);
    const attackerPose = evaluateRigPose(sceneKeys, beat.actor, phase.contact);
    const targetPose = evaluateRigPose(sceneKeys, beat.targetActor, phase.contact);
    const family = classifyMotionFamily(beat);
    const facing = attackerPose.facing ?? (targetPose.rootX >= attackerPose.rootX ? 1 : -1);
    const strikingSide = facing >= 0 ? "right" : "left";
    const strikingVolume = family === "kick" ? `${strikingSide}-foot` : `${strikingSide}-hand`;
    const contact = detectCombatContact(
      attackerPose,
      beat.actor,
      targetPose,
      beat.targetActor,
      beat.combatZones?.hitRadius ?? (24 + Math.max(0, beat.impact - 2) * 3),
      beat.combatZones?.hurtRadius ?? 26,
      undefined,
      undefined,
      [strikingVolume]
    );
    assert.ok(contact?.hit, `${beat.id} must physically intersect a target hurtbox with its ${strikingVolume} at frame ${phase.contact}; nearest gap ${contact?.distance?.toFixed(1) ?? "n/a"} px`);
    physicalAttackContacts += 1;
  }
}
assert.equal(physicalAttackContacts, 13, "the full starter film must validate all 13 explicit fighter-to-fighter attack contacts");

const firstScene = DEFAULT_STORYBOARD.scenes[0];
const keys = compileBeatsToKeyframes(firstScene.beats, firstScene.durationFrames);
for (const actor of ["vector", "raze"]) {
  const opening = keys.find((key) => key.actor === actor && key.frame === 0);
  assert.ok(opening, `${actor} must have a frame-0 key`);
  assert.ok(opening.pose.rightUpperArm >= 110 || opening.pose.leftUpperArm >= 110, `${actor} frame 0 must start with at least one raised guard arm`);
  assert.ok(opening.pose.rightForearm >= 145 || opening.pose.leftForearm >= 145, `${actor} frame 0 must start with a bent raised guard forearm`);
}
// A foot planted behind a moving pelvis must release before the body crosses
// its world-space anchor; otherwise two-bone IK flips the knee to the other branch.
const firstPinnedFrame = Array.from({ length: firstScene.durationFrames }, (_, frame) => frame)
  .find((frame) => evaluateRigFootLocks(keys, "vector", frame)?.leftFoot);
assert.ok(Number.isInteger(firstPinnedFrame), "the rear foot must acquire a world-space plant during the first scene");
const initialAnchor = evaluateRigFootLocks(keys, "vector", firstPinnedFrame)?.leftFoot;
const transitionFrame = Array.from({ length: firstScene.durationFrames - firstPinnedFrame - 1 }, (_, offset) => firstPinnedFrame + offset + 1)
  .find((frame) => {
    const anchor = evaluateRigFootLocks(keys, "vector", frame)?.leftFoot;
    return anchor && Math.hypot(anchor.x - initialAnchor.x, anchor.y - initialAnchor.y) > 1;
  });
assert.ok(Number.isInteger(transitionFrame), "the rear foot must progressively ease its anchor before release");
const releaseFrame = Array.from({ length: firstScene.durationFrames - transitionFrame - 1 }, (_, offset) => transitionFrame + offset + 1)
  .find((frame) => !evaluateRigFootLocks(keys, "vector", frame)?.leftFoot);
assert.ok(Number.isInteger(releaseFrame), "the rear foot must eventually release before the pelvis crosses its anchor");
assert.ok(evaluateRigFootLocks(keys, "vector", firstPinnedFrame + 1)?.leftFoot, "a planted foot must remain anchored before the release transition");
assert.equal(evaluateRigFootLocks(keys, "vector", releaseFrame)?.leftFoot ?? null, null, "a released foot must no longer be exposed as an active pin");

for (const actor of ["vector", "raze"]) {
  const frames = keys.filter((key) => key.actor === actor);
  const xs = frames.map((key) => key.pose.rootX);
  assert.ok(Math.max(...xs) - Math.min(...xs) >= 60, `${actor} must travel across the first scene rather than remaining near spawn`);
}
for (const actor of ["vector", "raze"]) {
  const actorKeys = DEFAULT_STORYBOARD.scenes.flatMap((scene) => compileBeatsToKeyframes(scene.beats, scene.durationFrames).filter((key) => key.actor === actor));
  assert.ok(actorKeys.some((key) => key.pose.rootY < 402), `${actor} should use at least one visibly lowered or airborne full-body pose across the full film`);
  assert.ok(actorKeys.some((key) => Math.abs(key.pose.torsoRotation) >= 12), `${actor} should rotate the torso during the full-film action`);
  assert.ok(actorKeys.every((key) => RIG_JOINTS.every((joint) => Number.isFinite(key.pose[joint.key]) && key.pose[joint.key] >= joint.min && key.pose[joint.key] <= joint.max)), `${actor} keyframes must remain editable and inside rig slider/storage limits`);
}

// Regressions for compiler state hand-off and explicit reaction choreography.
const rhythmScene = DEFAULT_STORYBOARD.scenes[1];
const rhythmKeys = compileBeatsToKeyframes(rhythmScene.beats, rhythmScene.durationFrames);
const idleBeforeNextBeat = rhythmKeys.filter((key) => key.id.startsWith("demo-14-gap-vector-idle-")).sort((a, b) => a.frame - b.frame).at(-1);
const nextAnticipation = rhythmKeys.find((key) => key.id === "demo-14-vector-anticipation");
assert.ok(idleBeforeNextBeat && nextAnticipation, "the beat-gap guard and next anticipation keys must both exist");
for (const joint of ["leftUpperArm", "leftForearm", "rightUpperArm", "rightForearm"]) {
  assert.equal(nextAnticipation.pose[joint], idleBeforeNextBeat.pose[joint], `${joint} must continue from the last rendered idle guard pose, not stale pre-gap state`);
}

const firstSceneKeys = compileBeatsToKeyframes(firstScene.beats, firstScene.durationFrames);
const reactionAnticipation = firstSceneKeys.find((key) => key.id === "demo-07-raze-anticipation");
const reactionContact = firstSceneKeys.find((key) => key.id === "demo-07-raze-contact");
const reactionFollow = firstSceneKeys.find((key) => key.id === "demo-07-raze-follow");
assert.ok(reactionAnticipation && reactionContact && reactionFollow, "reaction beats must compile all phases");
assert.ok(reactionContact.pose.rootX > reactionAnticipation.pose.rootX + 20, "a stagger reaction must move away from the attacker rather than compile as a neutral reset or attack pose");
assert.ok(Math.abs(reactionContact.pose.torsoRotation) >= 20, "a stagger reaction must include a visible torso recoil");
assert.ok(reactionFollow.pose.rootX > reactionContact.pose.rootX + 4, "reaction follow-through must continue the recoil instead of freezing at contact");

const finalScene = DEFAULT_STORYBOARD.scenes[3];
const finalKeys = compileBeatsToKeyframes(finalScene.beats, finalScene.durationFrames);
const launchContact = finalKeys.find((key) => key.id === "demo-27-raze-contact");
const launchFollow = finalKeys.find((key) => key.id === "demo-27-raze-follow");
const landingSamples = finalKeys.filter((key) => key.id.startsWith("demo-27-raze-landing-frame-")).sort((a, b) => a.frame - b.frame).slice(0, 2);
const launchLanding = finalKeys.find((key) => key.id === "demo-27-raze-recover");
assert.ok(launchContact && launchFollow && landingSamples.every(Boolean) && launchLanding, "airborne reaction must contain explicit landing transition samples");
assert.ok(launchContact.pose.rootY < 350 && launchFollow.pose.rootY > launchContact.pose.rootY, "launch follow-through must begin descending before final landing");
assert.ok(landingSamples[0].pose.rootY < landingSamples[1].pose.rootY && landingSamples[1].pose.rootY < launchLanding.pose.rootY, "landing transition frames must descend progressively to the floor");

// Frame-by-frame temporal QA on the four-scene starter film. This is a deterministic
// continuity guard for sudden jumps, not a perceptual image-quality score.
const maxStep = { rootX: 0, rootY: 0, joint: 0 };
for (const scene of DEFAULT_STORYBOARD.scenes) {
  const sceneKeys = compileBeatsToKeyframes(scene.beats, scene.durationFrames);
  for (const actor of ["vector", "raze"]) {
    for (let frame = 1; frame < scene.durationFrames; frame += 1) {
      const previous = evaluateRigPose(sceneKeys, actor, frame - 1);
      const current = evaluateRigPose(sceneKeys, actor, frame);
      maxStep.rootX = Math.max(maxStep.rootX, Math.abs(current.rootX - previous.rootX));
      maxStep.rootY = Math.max(maxStep.rootY, Math.abs(current.rootY - previous.rootY));
      for (const joint of RIG_JOINTS.filter((item) => item.unit === "deg")) {
        const delta = Math.abs(((current[joint.key] - previous[joint.key] + 540) % 360) - 180);
        maxStep.joint = Math.max(maxStep.joint, delta);
      }
    }
  }
}
assert.ok(maxStep.rootX <= 48, `starter film root X must not jump more than 48 px/frame (max ${maxStep.rootX.toFixed(2)})`);
assert.ok(maxStep.rootY <= 45, `starter film root Y must not jump more than 45 px/frame (max ${maxStep.rootY.toFixed(2)})`);
assert.ok(maxStep.joint <= 60, `starter film joint rotation must not jump more than 60°/frame on the shortest angular path (max ${maxStep.joint.toFixed(2)}°)`);

console.log(`Default storyboard tests passed (4 scenes, 600 frames, 28 beats, 100/100 structural QA, craft signals ${craftScores.join("; ")}, Solid Drawing/Appeal human-review gates, idle continuity, 13 physical strike contacts, max step ${maxStep.rootX.toFixed(1)}px X / ${maxStep.rootY.toFixed(1)}px Y / ${maxStep.joint.toFixed(1)}°).`);
