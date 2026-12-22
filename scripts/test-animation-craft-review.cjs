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
      "@/lib/camera": "lib/camera.ts",
      "@/lib/motion-engine": "lib/motion-engine.ts"
    };
    if (Object.prototype.hasOwnProperty.call(aliases, request)) return aliases[request] ? loadTs(aliases[request]) : {};
    return require(request);
  };
  new Function("require", "module", "exports", js)(localRequire, module, module.exports);
  return module.exports;
}
const { analyzeAnimationCraft } = loadTs("lib/animation-craft-review.ts");
const studioSource = fs.readFileSync(path.join(root, "components/studio.tsx"), "utf8");
assert.match(studioSource, /Select \$\{beatId\}/, "craft review must expose actionable beat references");
assert.match(studioSource, /Jump to source frame \$\{frame\}/, "craft review must expose clickable source-frame references");
assert.match(studioSource, /mapSourceFrameToOutputFrame\(frame, activeScene\?\.beats \?\? \[\]\)/, "frame evidence must jump through the shared source/output frame mapper");
const neutral = {
  rootX: 320, rootY: 416, rootRotation: 0, headRotation: 0, torsoRotation: 0,
  leftUpperArm: -35, leftForearm: 12, rightUpperArm: 42, rightForearm: -18,
  leftThigh: -12, leftShin: 8, rightThigh: 12, rightShin: -8
};
const target = { ...neutral, rootX: 590, facing: -1 };
const beats = [
  { id: "jab", startFrame: 0, endFrame: 24, actor: "vector", action: "Jab", move: "direct strike", target: "Raze", effect: "impact burst", impact: 4, actionType: "attack", targetActor: "raze", reaction: "block", trajectory: "direct", contactRatio: 0.64, attackLimb: "right-hand", hitStopFrames: 2, vfx: ["impact-burst"], sound: "punch" },
  { id: "roundhouse", startFrame: 24, endFrame: 48, actor: "raze", action: "Roundhouse kick", move: "sweeping arc", target: "Vector", effect: "impact burst", impact: 5, actionType: "attack", targetActor: "vector", reaction: "recoil", trajectory: "sweep", contactRatio: 0.68, attackLimb: "left-foot", hitStopFrames: 3, vfx: ["impact-burst"], sound: "kick" }
];
const keys = [
  { id: "v0", frame: 0, actor: "vector", label: "Guard", easing: "ease-in-out", overlap: true, motionCurve: { type: "bezier", control1X: 20, control1Y: -8, control2X: -8, control2Y: 0 }, pose: { ...neutral, facing: 1, deformX: 1.02, deformY: 0.98 } },
  { id: "v1", frame: 5, actor: "vector", label: "Load", easing: "ease-in", overlap: true, pose: { ...neutral, rootX: 315, torsoRotation: -18, rightUpperArm: 88, rightForearm: -72, leftUpperArm: -64, facing: 1, deformX: 1.08, deformY: 0.92 } },
  { id: "v2", frame: 10, actor: "vector", label: "Drive", easing: "ease-in-out", overlap: true, pose: { ...neutral, rootX: 350, torsoRotation: 16, rightUpperArm: 120, rightForearm: 10, leftUpperArm: -70, facing: 1, deformX: 1.03, deformY: 0.97 } },
  { id: "v3", frame: 15, actor: "vector", label: "Contact", easing: "ease-out", overlap: true, pose: { ...neutral, rootX: 360, torsoRotation: 20, rightUpperArm: 138, rightForearm: 24, facing: 1, deformX: 0.93, deformY: 1.09 } },
  { id: "v4", frame: 20, actor: "vector", label: "Follow", easing: "ease-out", overlap: true, pose: { ...neutral, rootX: 370, torsoRotation: 10, rightUpperArm: 150, rightForearm: 35, headRotation: 8, facing: 1, deformX: 1.01, deformY: 0.99 } },
  { id: "v5", frame: 47, actor: "vector", label: "Recover", easing: "ease-in-out", pose: { ...neutral, rootX: 345, facing: 1 } },
  { id: "r0", frame: 0, actor: "raze", label: "Guard", easing: "ease-in-out", pose: { ...target } },
  { id: "r1", frame: 24, actor: "raze", label: "Guard", easing: "ease-in-out", pose: { ...target, rootX: 585 } },
  { id: "r2", frame: 29, actor: "raze", label: "Load", easing: "ease-in", overlap: true, pose: { ...target, leftThigh: 58, leftShin: -50, torsoRotation: 16, deformX: 1.06, deformY: 0.94 } },
  { id: "r3", frame: 34, actor: "raze", label: "Drive", easing: "ease-in-out", overlap: true, pose: { ...target, rootX: 555, leftThigh: 102, leftShin: -82, torsoRotation: -22 } },
  { id: "r4", frame: 40, actor: "raze", label: "Contact", easing: "ease-out", overlap: true, pose: { ...target, rootX: 550, leftThigh: 112, leftShin: -95, torsoRotation: -24, deformX: 0.92, deformY: 1.1 } },
  { id: "r5", frame: 47, actor: "raze", label: "Follow", easing: "ease-out", overlap: true, pose: { ...target, rootX: 530, leftThigh: 90, leftShin: -70, torsoRotation: -10, headRotation: -8 } }
];
const scene = { id: "craft", title: "Craft review", summary: "Test all principle diagnostics", durationFrames: 48, beats, rigKeyframes: keys, cameraKeyframes: [
  { frame: 0, x: 455, y: 270, zoom: 1.1, roll: 0, shot: "medium", angle: "eye-level", move: "static" },
  { frame: 47, x: 455, y: 270, zoom: 1.15, roll: 0, shot: "medium", angle: "eye-level", move: "track" }
] };
const report = analyzeAnimationCraft(scene);
assert.equal(report.principles.length, 12, "review must include all twelve animation principles");
assert.ok(report.measurablePrinciples >= 9, "most principles with structural signals should be measurable");
assert.ok(Number.isInteger(report.score) && report.score >= 0 && report.score <= 100, "craft score must be bounded");
assert.equal(report.principles.find((item) => item.id === "solid-drawing").status, "manual-review", "solid drawing must not be falsely claimed from line-rig metadata");
assert.equal(report.principles.find((item) => item.id === "appeal").status, "manual-review", "appeal is a human judgment, not a rig-data score");
assert.ok(report.principles.find((item) => item.id === "anticipation").beatIds.includes("jab"), "anticipation evidence must point to the relevant beat");
assert.ok(report.principles.every((item) => item.frames.every((frame) => frame >= 0 && frame < scene.durationFrames)), "all cited frame locations must be within the scene");
assert.ok(report.principles.find((item) => item.id === "arcs").beatIds.includes("roundhouse"), "arc review must identify curved-action beats");
const deterministic = analyzeAnimationCraft(scene);
assert.deepEqual(report, deterministic, "craft review must be deterministic across repeated runs");
const idleScene = { id: "idle", title: "Idle", summary: "No combat", durationFrames: 48, beats: [], rigKeyframes: keys.slice(0, 2) };
const idleReport = analyzeAnimationCraft(idleScene);
assert.equal(idleReport.principles.length, 12);
assert.equal(idleReport.principles.find((item) => item.id === "anticipation").score, null, "non-applicable principles must not be given fabricated scores");
assert.equal(idleReport.principles.find((item) => item.id === "anticipation").status, "not-applicable", "idle scenes should label action-only principles as not applicable");
assert.equal(idleReport.principles.find((item) => item.id === "solid-drawing").score, null);
assert.equal(idleReport.principles.find((item) => item.id === "solid-drawing").status, "manual-review", "visual principles must remain human-reviewed");
assert.equal(idleReport.principles.find((item) => item.id === "appeal").status, "manual-review", "visual appeal must remain human-reviewed even without attack poses");
console.log("Animation craft review tests passed (12 principles, frame-linked evidence, honest manual-review gates, non-applicable handling and deterministic scoring).");
