const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const route = fs.readFileSync(path.join(root, "app/api/generate/route.ts"), "utf8");
const engine = fs.readFileSync(path.join(root, "lib/rig-engine.ts"), "utf8");
const preview = fs.readFileSync(path.join(root, "components/animation-preview.tsx"), "utf8");
const studio = fs.readFileSync(path.join(root, "components/studio.tsx"), "utf8");

for (const field of ["actorPose", "targetPose"]) {
  assert.match(route, new RegExp(`${field}: \\{\\s*type: "object"`), `${field} must be requested as a structured AI pose object`);
  assert.match(route, new RegExp(`required: \\[[^\\]]*"${field}"`), `${field} must be required in strict Groq output`);
}
for (const joint of ["rootX", "rootY", "rootRotation", "headRotation", "torsoRotation", "leftUpperArm", "leftForearm", "rightUpperArm", "rightForearm", "leftThigh", "leftShin", "rightThigh", "rightShin"]) {
  assert.ok(route.includes(`${joint}: { type: "number" }`), `AI pose schema must declare numeric ${joint}`);
}
assert.match(route, /targetActor[\s\S]*reaction[\s\S]*contactRatio/, "Combat beats must describe targets, reactions and contact timing");
assert.match(route, /actor: \{ type: "string", enum: \["vector", "raze"\] \}/, "New AI generations must assign one primary acting fighter; legacy actor=both remains a migration-only format.");
assert.match(route, /These are actual rig values consumed by the engine/, "The director prompt must instruct the model to emit executable rig data");
assert.match(route, /never use actor=both in newly generated output/i, "The system prompt must match the single-primary-actor schema");
assert.match(engine, /applyPlannedPose\(actionPose\([\s\S]*beat\.actorPose/, "AI actor poses must be consumed by the keyframe compiler");
assert.match(engine, /const plannedResponse = applyPlannedPose\(heuristicResponse, beat\.targetPose\)/, "AI target reaction poses must be consumed by the keyframe compiler");
assert.match(preview, /drawVfxCue\(ctx, cue/, "Canvas renderer must actually dispatch the generated VFX cues");
assert.match(preview, /progressToContact > 0\.18/, "Impact VFX must be gated around the beat contact moment");
assert.match(studio, /exportScenes\.map\(\(item\) => item\.scene\)/, "Full-film export must include every storyboard scene");
assert.match(studio, /scheduleCombatAudio\(audioBus, audioEvents, 24, 0\.05\)/, "The full audio timeline must be scheduled once against the audio clock");
assert.doesNotMatch(studio, /scheduleCombatAudio\(audioBus, frameAudioEvents/, "Do not reschedule absolute frame offsets from inside the render loop");

assert.match(engine, /hasVisiblePoseChange\(targetCurrent, plannedResponse\)/, "a neutral AI target pose must not erase the generated physical reaction");
assert.match(preview, /getRigGeometry\(attackerPose, attackerId, characterProportions\?\.\[attackerId\]\)/, "VFX contact points must use actual rig geometry");
assert.match(preview, /closestDistance/, "VFX contact placement must choose the nearest attacker/target body points");
assert.doesNotMatch(preview, /if \(isDash\) drawSpeedTrail/, "speed trails must be driven by explicit normalized VFX cues only");


const vfxRenderer = preview.split("function drawVfxCue")[1]?.split("function renderFrame")[0] ?? "";
for (const cue of ["speed-trail", "afterimage", "impact-burst", "block-sparks", "shockwave", "dust", "energy-aura", "slash-trail"]) {
  assert.equal((vfxRenderer.match(new RegExp(`cue === "${cue}"`, "g")) || []).length, 1, `VFX cue ${cue} must have exactly one renderer branch`);
}


const regenBeatRoute = fs.readFileSync(path.join(root, "app/api/regenerate-beat/route.ts"), "utf8");
assert.match(regenBeatRoute, /validated\.data\.actor === "vector" \? "raze" : "vector"/, "shot regeneration must validate against its newly selected actor");
assert.doesNotMatch(regenBeatRoute, /original\.actor === "vector" \? "raze" : "vector"/, "shot regeneration must not validate against the old actor after switching attacker");
assert.match(preview, /evaluateRigPose\(keyframes, "vector", ghostFrame, characterProportions\?\.vector\)/, "onion-skin VECTOR poses must use current proportions and foot-lock geometry");
assert.match(preview, /evaluateRigPose\(keyframes, "raze", ghostFrame, characterProportions\?\.raze\)/, "onion-skin RAZE poses must use current proportions and foot-lock geometry");
assert.match(studio, /speed, characterProportions\]\);/, "character proportion edits must trigger project autosave");


const reviewSchemas = fs.readFileSync(path.join(root, "lib/ai-scene-schemas.ts"), "utf8");
const reviewRoute = fs.readFileSync(path.join(root, "app/api/review-scene/route.ts"), "utf8");
const regenerateSceneRoute = fs.readFileSync(path.join(root, "app/api/regenerate-scene/route.ts"), "utf8");
assert.match(reviewSchemas, /actorPose: poseSchema\.optional\(\), targetPose: poseSchema\.optional\(\)/, "AI review/regeneration context must preserve the beat's numeric pose data");
assert.match(reviewSchemas, /rigKeyframes: z\.array\(reviewKeyframeSchema\)\.max\(64\)\.optional\(\)/, "AI requests must validate a bounded sample of manually edited rig keyframes");
assert.match(studio, /rigKeyframes: sampleAiReviewKeyframes\(activeRigKeyframes\)/, "review and regeneration requests must include sampled current rig keyframes");
assert.match(reviewRoute, /scene\.rigKeyframes/, "AI review agents must be instructed to inspect actual rig keyframes");
assert.match(regenerateSceneRoute, /rigKeyframes as current manual pose references/, "scene regeneration must use current manual rig poses as continuity references");

console.log("AI generation contract passed (strict AI pose schema, actor/target reaction, VFX renderer and full-film audio timeline).");
