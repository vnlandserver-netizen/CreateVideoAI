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
assert.match(route, /cameraKeyframes/, "AI generation must author an executable camera timeline");
assert.match(route, /environmentProps/, "AI generation must author environment props");
assert.match(route, /creator-vs-canvas desktop story/i, "AI generation must plan physical animator-tool interactions when requested");
assert.match(preview, /prop.type === "cursor"/, "Canvas renderer must draw physical desktop cursor props");
assert.match(preview, /prop.type === "selection"/, "Canvas renderer must draw selection-marquee props");
assert.match(route, /buildDirectorSkillBrief\(directorSkills\)/, "Generation must apply the selected director skill packs");
assert.match(preview, /applyCameraTransform\(ctx, camera, frame\)/, "Camera keys must be applied by the renderer");
assert.match(preview, /drawEnvironmentProps\(ctx, environmentProps, beats, activeBeatRaw, frame, keyframes, characterProportions, environmentJoints\)/, "Environment interactions must use the actor pose at contact time");
assert.match(preview, /getPropActionDirection\(actorPoseAtContact\.rootX, propCenterX\)/, "Push and throw direction must be relative to the acting character, not screen center");
assert.match(studio, /cameraKeyframes=\{activeScene\?\.cameraKeyframes\}/, "Live preview must receive the active scene camera plan");
assert.match(route, /actor: \{ type: "string", enum: \["vector", "raze"\] \}/, "New AI generations must assign one primary acting fighter; legacy actor=both remains a migration-only format.");
assert.match(route, /These are actual rig values consumed by the engine/, "The director prompt must instruct the model to emit executable rig data");
assert.match(route, /never use actor=both in newly generated output/i, "The system prompt must match the single-primary-actor schema");
assert.match(engine, /beat\.actorPose \? applyPlannedPose\(heuristic, beat\.actorPose\)/, "AI actor poses must be consumed by the keyframe compiler before physical contact fitting");
assert.match(engine, /beat\.targetPose\s*\n?\s*\?\s*\{[\s\S]*?applyPlannedPose\(heuristicResponse, beat\.targetPose\)/, "AI target reaction poses must be consumed by the keyframe compiler");
assert.match(engine, /const horizontalProgressRoot = reactionStep\.rootX;[\s\S]*?reactionStep\.rootX = horizontalProgressRoot;/, "Landing blend must not apply horizontal recoil progress twice and create a one-frame teleport");
assert.match(route, /combatStyle: \{ type: "string", enum: \["martial-arts", "speedster", "aerial", "heavy", "weapon", "energy", "tactical", "environmental"\] \}/, "AI generation must assign an explicit combat archetype");
assert.match(route, /Do not repeat the same attack geometry/, "AI combat brief must require variation in action geometry");
assert.match(preview, /drawVfxCue\(ctx, cue/, "Canvas renderer must actually dispatch the generated VFX cues");
assert.match(preview, /progressToContact > 0\.18/, "Impact VFX must be gated around the beat contact moment");
assert.match(studio, /exportScenes\.map\(\(item\) => item\.scene\)/, "Full-film export must include every storyboard scene");
assert.match(studio, /scheduleCombatAudio\(audioBus, audioEvents, frameRate, 0\.05\)/, "The full audio timeline must be scheduled once against the audio clock");
assert.doesNotMatch(studio, /scheduleCombatAudio\(audioBus, frameAudioEvents/, "Do not reschedule absolute frame offsets from inside the render loop");
assert.match(studio, /exportCanvas\.captureStream\(frameRate\)/, "video capture must use a project FPS media clock to preserve audio synchronization");
assert.match(studio, /getDueExportFrame\(performance\.now\(\) - exportClockStart, frameDurationMs, filmFrames\)/, "the render loop must use the bounded project-FPS wall-clock frame mapper and catch up when rendering is late");
assert.match(studio, /skippedFrames \+= dueFrame - absoluteFrame/, "late rendering must skip overdue frames instead of stretching playback duration");
const exportTiming = fs.readFileSync(path.join(root, "lib/video-export-timing.ts"), "utf8");
assert.match(exportTiming, /Math\.min\(filmFrames - 1/, "delayed rendering must still render the final valid timeline frame");
assert.match(studio, /await waitForAnimationPaint\(\)/, "the export loop must yield to the browser compositor with a background-tab timeout fallback");
assert.match(studio, /function waitForAnimationPaint\(timeoutMs = 250\)/, "the paint wait must not stall forever when a background tab suspends requestAnimationFrame");
assert.match(studio, /const waitMs = nextFrameDeadline - performance\.now\(\)/, "the export loop must wait only for the remainder of its wall-clock frame slot");
assert.match(studio, /renderAnimationFrameToCanvas\(renderCanvas, localFrame/, "the export must render at the logical 960×540 stage resolution");
assert.match(studio, /drawImage\(renderCanvas, 0, 0, exportCanvas\.width, exportCanvas\.height\)/, "the output canvas must upscale the rendered stage to 1920×1080");
assert.doesNotMatch(studio, /captureStream\(0\)|requestFrame\(\)/, "manual canvas frame timestamps must not drift away from the audio timeline under render load");

assert.match(engine, /hasVisiblePoseChange\(DEFAULT_RIG_POSES\[targetActor\], beat\.targetPose\)/, "AI target reaction snapshots must be judged against the neutral rig, not the seeded guard pose");
assert.match(engine, /aiTargetPoseIsMeaningful \? plannedResponse : heuristicResponse/, "a neutral AI target snapshot must preserve the deterministic physical reaction fallback");
assert.match(preview, /getRigGeometry\(attackerPose, attackerId, characterProportions\?\.\[attackerId\]\)/, "VFX contact points must use actual rig geometry");
assert.match(preview, /closestDistance/, "VFX contact placement must choose the nearest attacker/target body points");
assert.doesNotMatch(preview, /if \(isDash\) drawSpeedTrail/, "speed trails must be driven by explicit normalized VFX cues only");


const vfxRenderer = preview.split("function drawVfxCue")[1]?.split("function renderFrame")[0] ?? "";
for (const cue of ["speed-trail", "afterimage", "impact-burst", "block-sparks", "shockwave", "dust", "energy-aura", "slash-trail"]) {
  assert.equal((vfxRenderer.match(new RegExp(`cue === "${cue}"`, "g")) || []).length, 1, `VFX cue ${cue} must have exactly one renderer branch`);
}


const regenBeatRoute = fs.readFileSync(path.join(root, "app/api/regenerate-beat/route.ts"), "utf8");
assert.match(regenBeatRoute, /validated\.data\.actor === "vector" \? "raze" : "vector"/, "shot regeneration must validate against its newly selected actor");
assert.match(regenBeatRoute, /environmentProps: scene\.environmentProps \?\? \[\]/, "beat regeneration must receive scene prop IDs so it cannot invent targets");
assert.match(regenBeatRoute, /cameraKeyframes: scene\.cameraKeyframes \?\? \[\]/, "beat regeneration must receive the existing camera plan for camera-aware continuity");
assert.doesNotMatch(regenBeatRoute, /original\.actor === "vector" \? "raze" : "vector"/, "shot regeneration must not validate against the old actor after switching attacker");
assert.match(preview, /evaluateRigPose\(keyframes, "vector", ghostFrame, characterProportions\?\.vector\)/, "onion-skin VECTOR poses must use current proportions and foot-lock geometry");
assert.match(preview, /evaluateRigPose\(keyframes, "raze", ghostFrame, characterProportions\?\.raze\)/, "onion-skin RAZE poses must use current proportions and foot-lock geometry");
assert.match(studio, /speed, characterProportions, characterLooks, musicTrack, dialogueTrack, foleyTracks\]\);/, "character appearance and imported audio metadata edits must trigger project autosave");
assert.match(studio, /Auto cinematic coverage/, "Director UI must expose beat-aware camera planning");
assert.match(studio, /FrameDrawingEditor/, "Character workshop must expose the integrated frame drawing editor");
assert.match(studio, /FACE DESIGN/, "Character workshop must expose face design controls");
assert.match(studio, /HAND DESIGN/, "Character workshop must expose hand design controls");
assert.match(studio, /drawingCels/, "frame-by-frame drawing cels must be part of the persisted storyboard");
assert.match(studio, /setCharacterLooks\(\{ vector: \{ \.\.\.DEFAULT_CHARACTER_LOOKS\.vector \}, raze: \{ \.\.\.DEFAULT_CHARACTER_LOOKS\.raze \} \}\)/, "loading the demo must reset custom appearance settings");


const reviewSchemas = fs.readFileSync(path.join(root, "lib/ai-scene-schemas.ts"), "utf8");
const reviewRoute = fs.readFileSync(path.join(root, "app/api/review-scene/route.ts"), "utf8");
const regenerateSceneRoute = fs.readFileSync(path.join(root, "app/api/regenerate-scene/route.ts"), "utf8");
assert.match(reviewSchemas, /actorPose: poseSchema\.optional\(\), targetPose: poseSchema\.optional\(\)/, "AI review/regeneration context must preserve the beat's numeric pose data");
assert.match(reviewSchemas, /rigKeyframes: z\.array\(reviewKeyframeSchema\)\.max\(64\)\.optional\(\)/, "AI requests must validate a bounded sample of manually edited rig keyframes");
assert.match(studio, /rigKeyframes: sampleAiReviewKeyframes\(activeRigKeyframes\)/, "review and regeneration requests must include sampled current rig keyframes");
assert.match(reviewRoute, /scene\.rigKeyframes/, "AI review agents must be instructed to inspect actual rig keyframes");
assert.match(reviewRoute, /z\.infer<typeof sceneReviewResultSchema>/, "review issue types must stay aligned with the Zod categories, including camera and environment");
assert.match(regenerateSceneRoute, /Inspect supplied rigKeyframes and the existing camera plan/, "scene regeneration must use current manual rig poses as continuity references");

assert.match(studio, /SHOT_ZOOM\[shot\]/, "Shot size changes must update actual focal zoom");
assert.match(studio, /scene-environment/, "The editor must allow environment switching after generation");

const durationNormalizerSource = fs.readFileSync(path.join(root, "lib/storyboard-normalizer.ts"), "utf8");
assert.match(durationNormalizerSource, /export function normalizeGenerationDurationSeconds/, "The client must normalize edited project lengths before calling the integer-only generation API.");
assert.match(studio, /normalizeGenerationDurationSeconds\(durationSeconds\)/, "Generation must send a valid whole-second duration even when an edited project ends on a partial second.");

console.log("AI generation contract passed (director skills, camera timeline, environment renderer, full-film audio timeline and duration normalization).");

assert.match(fs.readFileSync(path.join(root, "lib/server-ai.ts"), "utf8"), /finish_reason === "length"/, "auxiliary AI calls must report token-truncated output clearly");
assert.match(fs.readFileSync(path.join(root, "app/api/generate/route.ts"), "utf8"), /finish_reason === "length"/, "storyboard generation must report token-truncated output clearly");
