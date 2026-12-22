const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const cache = new Map();
function loadTs(relativePath) {
  const absolutePath = path.join(root, relativePath);
  if (cache.has(absolutePath)) return cache.get(absolutePath).exports;
  const compiled = ts.transpileModule(fs.readFileSync(absolutePath, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
  }).outputText;
  const module = { exports: {} };
  cache.set(absolutePath, module);
  const localRequire = (request) => {
    if (request === "@/lib/beat-metadata") return loadTs("lib/beat-metadata.ts");
    if (request === "@/lib/fight-choreography") return loadTs("lib/fight-choreography.ts");
    if (request === "@/lib/types") return {};
    return require(request);
  };
  new Function("require", "module", "exports", compiled)(localRequire, module, module.exports);
  return module.exports;
}
const choreography = loadTs("lib/fight-choreography.ts");
const beat = {
  id: "hit-1", startFrame: 0, endFrame: 24, actor: "vector", action: "Straight punch", move: "jab",
  target: "raze", effect: "impact", impact: 4, actionType: "attack", targetActor: "raze", reaction: "heavy-recoil",
  contactRatio: 0.5, attackLimb: "right-hand", hitStopFrames: 3
};
assert.equal(choreography.getBeatContactFrame(beat), 12);
assert.deepEqual(choreography.getBeatPhaseFrames(beat), {
  anticipation: 0, windup: 5, drive: 11, contact: 12, followThrough: 15, recovery: 24
});
assert.equal(choreography.getSceneOutputDurationFrames({ durationFrames: 120, beats: [beat] }), 123);
assert.equal(choreography.mapOutputFrameToSourceFrame(11, [beat]), 11);
assert.equal(choreography.mapOutputFrameToSourceFrame(12, [beat]), 12);
assert.equal(choreography.mapOutputFrameToSourceFrame(13, [beat]), 12);
assert.equal(choreography.mapOutputFrameToSourceFrame(15, [beat]), 12);
assert.equal(choreography.mapOutputFrameToSourceFrame(16, [beat]), 13);
assert.equal(choreography.mapSourceFrameToOutputFrame(12, [beat]), 12);
assert.equal(choreography.mapSourceFrameToOutputFrame(13, [beat]), 16);
for (let source = 0; source < 120; source += 1) {
  assert.equal(choreography.mapOutputFrameToSourceFrame(choreography.mapSourceFrameToOutputFrame(source, [beat]), [beat]), source,
    `source/output frame round-trip failed at source frame ${source}`);
}
const sameContactLonger = { ...beat, id: "hit-2", actor: "raze", hitStopFrames: 5 };
assert.equal(choreography.getSceneOutputDurationFrames({ durationFrames: 120, beats: [beat, sameContactLonger] }), 125,
  "simultaneous contacts should share the longest hit-stop, not stack duplicate freezes");
assert.equal(choreography.mapOutputFrameToSourceFrame(18, [beat, sameContactLonger]), 13);
assert.equal(choreography.mapSourceFrameToOutputFrame(13, [beat, sameContactLonger]), 18);
const short = choreography.getBeatPhaseFrames({ ...beat, startFrame: 4, endFrame: 5, contactRatio: 0.68 });
assert.ok(Object.values(short).every(Number.isFinite), "short beat phases should remain finite");
assert.ok(short.anticipation <= short.windup && short.windup <= short.drive && short.drive <= short.contact && short.contact <= short.followThrough && short.followThrough <= short.recovery);
const issues = choreography.analyzeFightChoreography({ durationFrames: 120, beats: [beat, { ...beat, id: "overlap", startFrame: 20, endFrame: 40, move: "roundhouse" }] });
assert.ok(issues.some((issue) => issue.category === "continuity" && issue.message.includes("chồng thời gian")), "overlapping beats should be diagnosed");
const previewSource = fs.readFileSync(path.join(root, "components/animation-preview.tsx"), "utf8");
const studioSource = fs.readFileSync(path.join(root, "components/studio.tsx"), "utf8");
assert.match(previewSource, /handlePointerMove[\s\S]*?const sourceFrame = mapOutputFrameToSourceFrame\(frame, beats\);[\s\S]*?evaluateRigPose\(keyframes, drag\.actor, sourceFrame/, "direct rig dragging on inserted hit-stop frames must evaluate the authored source frame");
assert.match(studioSource, /silhouetteMode=\{silhouetteMode\}/, "Studio must connect the silhouette/staging view to the preview renderer");
assert.match(studioSource, /aria-label="Toggle silhouette view"/, "silhouette mode must have an accessible control label");
const frozenRange = choreography.findHitStopAtOutputFrame(13, [beat]);
assert.deepEqual(frozenRange, { contactFrame: 12, outputContactFrame: 12, holdFrames: 3, outputHoldStart: 13, outputHoldEnd: 15 },
  "the output timeline should identify inserted hit-stop frames explicitly");
assert.equal(choreography.resolveOutputInsertSourceFrame(14, [beat]), 13,
  "inserting on a hit-stop should place new source time after the freeze");
const trimmedHold = choreography.removeHitStopOutputFrame(13, [beat]);
assert.equal(trimmedHold[0].hitStopFrames, 2, "deleting a freeze frame should shorten hit-stop, not delete authored motion");
assert.equal(choreography.getSceneOutputDurationFrames({ durationFrames: 120, beats: trimmedHold }), 122);
const tiedHolds = choreography.removeHitStopOutputFrame(13, [beat, sameContactLonger, { ...beat, id: "hit-3", hitStopFrames: 5 }]);
assert.deepEqual(tiedHolds.map((item) => item.hitStopFrames), [3, 4, 4],
  "removing a shared freeze frame should decrement every beat tied for the maximum hold");
console.log("Fight choreography tests passed (phase timing, hit-stop mapping, simultaneous impacts, round-trip and overlap review).");
