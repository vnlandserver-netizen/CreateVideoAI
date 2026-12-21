const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../lib/cinematic-camera.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = { exports: {} };
const rig = {
  compileBeatsToKeyframes: () => [],
  evaluateRigPose: (_keys, actor, frame) => ({ rootX: actor === "vector" ? 300 + frame : 620 - frame, rootY: 416 })
};
new Function("require", "module", "exports", js)((request) => request === "@/lib/rig-engine" ? rig : {}, loaded, loaded.exports);
const { createAutoCinematicCameraPlan } = loaded.exports;
const scene = {
  durationFrames: 240,
  beats: [
    { id: "a", startFrame: 10, endFrame: 60, actor: "vector", targetActor: "raze", actionType: "attack", impact: 5, contactRatio: 0.68, combatStyle: "heavy" },
    { id: "b", startFrame: 70, endFrame: 120, actor: "raze", targetActor: "vector", actionType: "attack", impact: 4, contactRatio: 0.62 },
    { id: "c", startFrame: 140, endFrame: 200, actor: "vector", targetActor: "raze", actionType: "clash", impact: 5, contactRatio: 0.5 }
  ],
  rigKeyframes: []
};
const plan = createAutoCinematicCameraPlan(scene);
assert.ok(plan.length >= 4 && plan.length <= 8);
assert.equal(plan[0].frame, 0, "camera plan must begin with a stage-establishing key");
assert.equal(plan[plan.length - 1].frame, 239, "camera plan must cover the final rendered frame");
assert.ok(plan.every((key, index) => Number.isInteger(key.frame) && key.frame >= 0 && key.frame < 240 && (index === 0 || key.frame > plan[index - 1].frame)));
assert.ok(plan.some((key) => key.shot === "close-up"), "high-impact contacts should receive a decisive close-up");
assert.ok(plan.every((key) => key.zoom >= 0.55 && key.zoom <= 2.2));
console.log("Cinematic camera tests passed (scene coverage, chronological unique keys and motivated impact close-ups).");
