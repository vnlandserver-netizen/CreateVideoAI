const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../lib/scene-quality.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
const loaded = { exports: {} };
const beatMetadataSource = fs.readFileSync(path.join(__dirname, "../lib/beat-metadata.ts"), "utf8");
const beatMetadataJs = ts.transpileModule(beatMetadataSource, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
const beatMetadataModule = { exports: {} };
new Function("require", "module", "exports", beatMetadataJs)((request) => request === "@/lib/types" ? {} : require(request), beatMetadataModule, beatMetadataModule.exports);
new Function("require", "module", "exports", js)((request) => request === "@/lib/types" ? {} : request === "@/lib/beat-metadata" ? beatMetadataModule.exports : require(request), loaded, loaded.exports);
const { analyzeSceneQuality } = loaded.exports;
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
console.log("Scene quality legacy-metadata and intentional-miss regressions passed.");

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
