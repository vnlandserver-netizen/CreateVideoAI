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
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  cache.set(absolutePath, module);
  const localRequire = (request) => {
    const aliases = {
      "@/lib/types": null,
      "@/lib/beat-metadata": "lib/beat-metadata.ts",
      "@/lib/rig-engine": "lib/rig-engine.ts",
      "@/lib/combat-engine": "lib/combat-engine.ts",
      "@/lib/rig-geometry": "lib/rig-geometry.ts",
      "@/lib/motion-engine": "lib/motion-engine.ts",
      "@/lib/camera": "lib/camera.ts",
      "@/lib/animation-craft-review": "lib/animation-craft-review.ts"
    };
    if (Object.prototype.hasOwnProperty.call(aliases, request)) return aliases[request] ? loadTs(aliases[request]) : {};
    return require(request);
  };
  new Function("require", "module", "exports", js)(localRequire, module, module.exports);
  return module.exports;
}
const { analyzeSceneQuality } = loadTs("lib/scene-quality.ts");
const pose = { rootX: 300, rootY: 416, rootRotation: 0, headRotation: 0, torsoRotation: 0, leftUpperArm: -40, leftForearm: 15, rightUpperArm: 45, rightForearm: -20, leftThigh: -15, leftShin: 10, rightThigh: 15, rightShin: -10 };
const badScene = { id: "s", title: "Test", summary: "Test", durationFrames: 48, beats: [
  { id: "b1", startFrame: 0, endFrame: 4, actor: "vector", action: "Fast punch", move: "direct strike", target: "raze", effect: "flash", impact: 5, actionType: "attack", targetActor: "none", reaction: "none", actorPose: pose, targetPose: pose, vfx: [], sound: "none" },
  { id: "b2", startFrame: 4, endFrame: 14, actor: "vector", action: "Fast punch", move: "direct strike", target: "raze", effect: "flash", impact: 5, actionType: "attack", targetActor: "raze", reaction: "recoil", actorPose: { ...pose, rootX: 700 }, targetPose: pose, vfx: [], sound: "none" }
] };
const report = analyzeSceneQuality(badScene);
assert.ok(report.score < 100);
assert.ok(report.issues.some((issue) => issue.category === "timing"));
assert.ok(report.issues.some((issue) => issue.category === "continuity"));
assert.ok(report.issues.some((issue) => issue.category === "variety"));
assert.ok(report.checks.total > 0 && report.checks.passed < report.checks.total);
assert.equal(report.animationCraft.principles.length, 12, "Engine QA must include the twelve-principle craft review");
assert.ok(report.animationCraft.principles.some((principle) => principle.id === "solid-drawing" && principle.status === "manual-review"), "solid drawing must remain a human-review gate");
const invalidBothAttack = analyzeSceneQuality({ id: "invalid-both", title: "Invalid", summary: "A non-clash beat cannot have both fighters as primary actor", durationFrames: 48, beats: [
  { id: "bad-both-attack", startFrame: 0, endFrame: 24, actor: "both", action: "Double punch", move: "forward strike", target: "opponent", effect: "impact flash", impact: 4, actionType: "attack" }
] });
assert.ok(invalidBothAttack.issues.some((issue) => issue.category === "contact"), "non-clash actor=both attacks must be flagged as invalid contact choreography");
console.log("Scene quality tests passed (timing, contact, continuity, variety and score aggregation).");

const legacyScene = { id: "legacy", title: "Legacy", summary: "Older storyboard without enriched beat metadata", durationFrames: 48, beats: [
  { id: "legacy-hit", startFrame: 0, endFrame: 18, actor: "vector", action: "Fast punch", move: "direct strike", target: "raze torso", effect: "impact flash", impact: 4 },
  { id: "legacy-clash", startFrame: 18, endFrame: 42, actor: "both", action: "Energy collision", move: "opposing bursts", target: "opponent", effect: "shockwave", impact: 5 }
] };
const legacyReport = analyzeSceneQuality(legacyScene);
assert.ok(!legacyReport.issues.some((issue) => issue.beatId === "legacy-hit" && issue.category === "contact"), "legacy attack metadata should be normalized before contact QA");
assert.ok(!legacyReport.issues.some((issue) => issue.beatId === "legacy-clash" && issue.category === "contact"), "legacy simultaneous clash should not be judged as a missing single target");
const intentionalMiss = analyzeSceneQuality({ id: "miss", title: "Intentional miss", summary: "A clean whiff should not require a hit reaction", durationFrames: 48, beats: [
  { id: "missed-punch", startFrame: 0, endFrame: 18, actor: "vector", action: "Punch misses", move: "whiff into empty space", target: "out of range", effect: "speed trail", impact: 2, actionType: "attack", targetActor: "none", reaction: "none", actorPose: pose, targetPose: pose }
] });
assert.ok(!intentionalMiss.issues.some((issue) => issue.beatId === "missed-punch" && issue.category === "contact"), "an explicitly missed attack should not require an opponent hit reaction");
const physicallyConnected = analyzeSceneQuality({ id: "connected", title: "Connected strike", summary: "A compiled punch must physically connect before recoil begins", durationFrames: 48, beats: [
  { id: "connected-punch", startFrame: 0, endFrame: 24, actor: "vector", action: "Heavy punch", move: "direct strike", target: "raze torso", effect: "impact burst", impact: 4, actionType: "attack", targetActor: "raze", reaction: "recoil", trajectory: "direct", contactRatio: 0.68, actorPose: pose, targetPose: { ...pose, rootX: 595 }, vfx: ["impact-burst"], sound: "punch" }
] });
assert.ok(!physicallyConnected.issues.some((issue) => issue.beatId === "connected-punch" && issue.category === "contact"), "the default compiled melee path must overlap the target hurtbox exactly at contact");

const unreachable = analyzeSceneQuality({ id: "unreachable", title: "Unreachable strike", summary: "Manual keys can reveal a miss despite valid AI metadata", durationFrames: 48, beats: [
  { id: "unreachable-punch", startFrame: 0, endFrame: 24, actor: "vector", action: "Punch", move: "direct strike", target: "raze torso", effect: "impact burst", impact: 3, actionType: "attack", targetActor: "raze", reaction: "recoil", trajectory: "direct", contactRatio: 0.68, actorPose: pose, targetPose: { ...pose, rootX: 850 }, vfx: ["impact-burst"], sound: "punch" }
], rigKeyframes: [
  { id: "v0", frame: 0, actor: "vector", label: "Start", easing: "linear", pose: { ...pose, rootX: 90 } },
  { id: "v1", frame: 48, actor: "vector", label: "End", easing: "linear", pose: { ...pose, rootX: 90 } },
  { id: "r0", frame: 0, actor: "raze", label: "Start", easing: "linear", pose: { ...pose, rootX: 870 } },
  { id: "r1", frame: 48, actor: "raze", label: "End", easing: "linear", pose: { ...pose, rootX: 870 } }
] });
assert.ok(unreachable.issues.some((issue) => issue.beatId === "unreachable-punch" && issue.category === "contact"), "scene QA must flag metadata-valid attacks whose compiled/manual hitboxes never touch the target");

const temporalSnap = analyzeSceneQuality({ id: "temporal-snap", title: "Temporal snap", summary: "A manual keyframe jumps across one frame", durationFrames: 48, beats: [], rigKeyframes: [
  { id: "tv0", frame: 0, actor: "vector", label: "Start", easing: "linear", pose: { ...pose, rootX: 300 } },
  { id: "tv1", frame: 1, actor: "vector", label: "Teleport", easing: "linear", pose: { ...pose, rootX: 390, rightUpperArm: 130 } },
  { id: "tv2", frame: 47, actor: "vector", label: "Hold", easing: "linear", pose: { ...pose, rootX: 390, rightUpperArm: 130 } },
  { id: "tr0", frame: 0, actor: "raze", label: "Start", easing: "linear", pose: { ...pose, rootX: 620 } },
  { id: "tr1", frame: 47, actor: "raze", label: "Hold", easing: "linear", pose: { ...pose, rootX: 620 } }
] });
assert.ok(temporalSnap.issues.some((issue) => issue.category === "continuity" && issue.problem.includes("frame-to-frame")), "scene QA must inspect compiled motion on every frame and flag abrupt manual keyframe jumps");
console.log("Scene quality legacy-metadata and intentional-miss regressions passed.");

const validApproach = analyzeSceneQuality({ id: "valid-approach", title: "Approach", summary: "The fighter advances with readable root travel", durationFrames: 48, beats: [
  { id: "approach-beat", startFrame: 0, endFrame: 24, actor: "vector", action: "Approach", move: "close distance to opponent", target: "raze", actionType: "movement", impact: 1 }
] });
assert.ok(!validApproach.issues.some((issue) => issue.beatId === "approach-beat" && issue.category === "choreography"), "compiled approach with real forward travel should pass movement QA");
assert.ok(!validApproach.issues.some((issue) => issue.category === "continuity" && issue.problem.includes("frame-to-frame")), "ordinary generated movement should pass conservative frame-to-frame continuity QA");
const frozenRetreat = analyzeSceneQuality({ id: "frozen-retreat", title: "Retreat", summary: "Authored movement label has no actual translation", durationFrames: 48, beats: [
  { id: "retreat-beat", startFrame: 0, endFrame: 24, actor: "vector", action: "Retreat", move: "back away from raze", target: "raze", actionType: "movement", impact: 1 }
], rigKeyframes: [
  { id: "frozen-v0", frame: 0, actor: "vector", label: "Start", easing: "linear", pose: { ...pose, rootX: 365, facing: 1 } },
  { id: "frozen-v1", frame: 47, actor: "vector", label: "End", easing: "linear", pose: { ...pose, rootX: 365, facing: 1 } },
  { id: "frozen-r0", frame: 0, actor: "raze", label: "Start", easing: "linear", pose: { ...pose, rootX: 595, facing: -1 } },
  { id: "frozen-r1", frame: 47, actor: "raze", label: "End", easing: "linear", pose: { ...pose, rootX: 595, facing: -1 } }
] });
assert.ok(frozenRetreat.issues.some((issue) => issue.beatId === "retreat-beat" && issue.category === "choreography"), "scene QA must reject retreat labels whose rendered rig never moves away");

const missingCameraTimeline = analyzeSceneQuality({ id: "no-camera", title: "No camera plan", summary: "A long action scene must not silently stay in default wide framing", durationFrames: 120, beats: [] });
assert.ok(missingCameraTimeline.issues.some((issue) => issue.category === "camera" && issue.problem.includes("no authored camera timeline")), "long scenes without camera keys must be flagged for staging review");

const missingCameraCoverage = analyzeSceneQuality({ id: "camera-span", title: "Camera span", summary: "Camera keys skip the ending", durationFrames: 48, cameraKeyframes: [
  { frame: 2, x: 480, y: 270, zoom: 1, roll: 0, shot: "wide", angle: "eye-level", move: "static" },
  { frame: 40, x: 500, y: 270, zoom: 1.1, roll: 0, shot: "medium", angle: "eye-level", move: "track" }
], beats: [] });
assert.ok(missingCameraCoverage.issues.some((issue) => issue.category === "camera" && issue.problem.includes("first and final rendered frames")), "scene QA must report incomplete camera frame coverage");

const mismatchedShotZoom = analyzeSceneQuality({ id: "shot-zoom", title: "Shot/zoom mismatch", summary: "Establishing wide shot accidentally zoomed in", durationFrames: 48, cameraKeyframes: [
  { frame: 0, x: 480, y: 270, zoom: 1.8, roll: 0, shot: "wide", angle: "eye-level", move: "static" },
  { frame: 47, x: 480, y: 270, zoom: 1.48, roll: 0, shot: "close-up", angle: "eye-level", move: "static" }
], beats: [] });
assert.ok(mismatchedShotZoom.issues.some((issue) => issue.category === "camera" && issue.problem.includes("wide shot at frame 0")), "scene QA must validate the establishing shot size/zoom pair as well as later camera keys");

const distantComposition = analyzeSceneQuality({ id: "distant-composition", title: "Distant composition", summary: "Both fighters are too small across the scene", durationFrames: 120, cameraKeyframes: [
  { frame: 0, x: 480, y: 270, zoom: 0.55, roll: 0, shot: "extreme-wide", angle: "eye-level", move: "static" },
  { frame: 119, x: 480, y: 270, zoom: 0.55, roll: 0, shot: "extreme-wide", angle: "eye-level", move: "static" }
], beats: [] });
assert.ok(distantComposition.issues.some((issue) => issue.category === "camera" && issue.problem.includes("fighters remain visually small")), "scene QA must flag consistently undersized fighter composition");
const readableComposition = analyzeSceneQuality({ id: "readable-composition", title: "Readable composition", summary: "Medium framing keeps both silhouettes legible", durationFrames: 120, cameraKeyframes: [
  { frame: 0, x: 480, y: 270, zoom: 1.18, roll: 0, shot: "medium", angle: "eye-level", move: "static" },
  { frame: 119, x: 480, y: 270, zoom: 1.18, roll: 0, shot: "medium", angle: "eye-level", move: "static" }
], beats: [] });
assert.ok(!readableComposition.issues.some((issue) => issue.category === "camera" && issue.problem.includes("fighters remain visually small")), "medium composition should pass the character-scale QA gate");
console.log("Scene composition QA regressions passed (small-wide framing is flagged; readable medium framing passes).");

const duckUnderKick = analyzeSceneQuality({ id: "duck-under-kick", title: "Duck under kick", summary: "A defensive evasion must not be audited as an attack", durationFrames: 48, beats: [
  { id: "duck-beat", startFrame: 0, endFrame: 24, actor: "vector", action: "Duck under the counter-kick", move: "fold at hips and slide beneath the incoming leg", target: "raze", effect: "dust", impact: 1, actionType: "defense", trajectory: "backstep", targetActor: "none", reaction: "none" }
] });
assert.ok(!duckUnderKick.issues.some((issue) => issue.beatId === "duck-beat" && issue.category === "contact"), "defensive duck under a counter-kick must not be treated as a hit attempt");

const backhandForcesRetreat = analyzeSceneQuality({ id: "backhand-forces-retreat", title: "Backhand", summary: "The defender retreats; the attacking actor does not", durationFrames: 48, beats: [
  { id: "backhand-beat", startFrame: 0, endFrame: 24, actor: "raze", action: "Wide backhand forces a retreat", move: "load the shoulder and sweep a heavy backhand across", target: "vector head line", effect: "slash trail", impact: 3, actionType: "attack", combatStyle: "heavy", targetActor: "vector", reaction: "dodge", trajectory: "arc", actorPose: pose, targetPose: { ...pose, rootX: 360 }, vfx: ["slash-trail"], sound: "whoosh" }
] });
assert.ok(!backhandForcesRetreat.issues.some((issue) => issue.beatId === "backhand-beat" && issue.category === "choreography"), "an attack outcome phrase about the opponent retreating must not be audited as attacker locomotion");
console.log("Scene quality semantic metadata regressions passed (defensive kick evasion and attack-caused retreat wording).");
