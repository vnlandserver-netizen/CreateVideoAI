const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadTs(relativePath) {
  const source = fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", compiled)((name) => {
    if (name === "@/lib/frame-rate") return loadTs("lib/frame-rate.ts");
    if (name === "@/lib/beat-metadata") return loadTs("lib/beat-metadata.ts");
    if (name === "@/lib/rig-geometry") return loadTs("lib/rig-geometry.ts");
    if (name === "@/lib/camera") return loadTs("lib/camera.ts");
    if (name === "@/lib/character-design") return loadTs("lib/character-design.ts");
    if (name === "@/lib/types") return {};
    return require(name);
  }, module, module.exports);
  return module.exports;
}

const { parseSavedProject, MAX_PROJECT_JSON_BYTES } = loadTs("lib/project-storage.ts");
const rigPose = {
  rootX: 315, rootY: 416, rootRotation: 0, headRotation: 0, torsoRotation: 0,
  leftUpperArm: -54, leftForearm: -24, rightUpperArm: 58, rightForearm: 28,
  leftThigh: -18, leftShin: -8, rightThigh: 22, rightShin: 12
};
const base = {
  storyboard: {
    title: "Saved project", logline: "Test", durationSeconds: 5, characters: ["vector", "raze"],
    scenes: [{ id: "scene-1", title: "Scene", durationFrames: 120, summary: "Test scene", beats: [
      { id: "beat-1", startFrame: 0, endFrame: 40, actor: "vector", action: "Punch", move: "dash", target: "raze", effect: "flash", impact: 3 },
      { id: "beat-2", startFrame: 40, endFrame: 119, actor: "raze", action: "Block", move: "guard", target: "vector", effect: "sparks", impact: 2 }
    ], rigKeyframes: [{ id: "key-1", frame: 0, actor: "vector", label: "Start", easing: "linear", pose: rigPose, footLocks: { leftFoot: { x: 270, y: 416 }, rightFoot: null } }] }]
  },
  projectName: "Project", idea: "Fight idea", durationSeconds: 20, intensity: "extreme", model: "openai/gpt-oss-20b", speed: "fast"
};


const { deleteSceneAt } = loadTs("lib/scene-tools.ts");
const fractionalSceneSet = structuredClone(base.storyboard.scenes[0]);
const firstFractionalScene = { ...structuredClone(fractionalSceneSet), id: "scene-short", durationFrames: 32,
  beats: [{ ...structuredClone(fractionalSceneSet.beats[0]), id: "short-beat-a", startFrame: 0, endFrame: 16 },
    { ...structuredClone(fractionalSceneSet.beats[1]), id: "short-beat-b", startFrame: 16, endFrame: 31 }] };
const secondFractionalScene = { ...structuredClone(fractionalSceneSet), id: "scene-mid-a", durationFrames: 80,
  beats: [{ ...structuredClone(fractionalSceneSet.beats[0]), id: "mid-a-beat-a", startFrame: 0, endFrame: 40 },
    { ...structuredClone(fractionalSceneSet.beats[1]), id: "mid-a-beat-b", startFrame: 40, endFrame: 79 }] };
const thirdFractionalScene = { ...structuredClone(secondFractionalScene), id: "scene-mid-b",
  beats: secondFractionalScene.beats.map((beat, index) => ({ ...beat, id: `mid-b-${index}` })) };
const deletionSource = { ...base.storyboard, scenes: [firstFractionalScene, secondFractionalScene, thirdFractionalScene], durationSeconds: 8 };
const deletionResult = deleteSceneAt(deletionSource, 0);
assert.equal(deletionResult.ok, true, "deleting a scene should succeed");
assert.equal(deletionResult.storyboard.durationSeconds, 160 / 24, "scene deletion must retain the exact remaining frame duration");
const autosavedAfterDelete = { ...base, storyboard: deletionResult.storyboard, durationSeconds: deletionResult.storyboard.durationSeconds };
const reloadedAfterDelete = parseSavedProject(JSON.stringify(autosavedAfterDelete));
assert.ok(reloadedAfterDelete, "a scene deletion must remain loadable from local autosave after refresh");
assert.equal(reloadedAfterDelete.storyboard.durationSeconds, 160 / 24, "reloaded project must preserve the post-delete frame duration");

const parsed = parseSavedProject(JSON.stringify(base));
assert.ok(parsed, "valid project should load");
assert.equal(parsed.storyboard.scenes.length, 1);
assert.equal(parsed.storyboard.scenes[0].rigKeyframes[0].footLocks.leftFoot.x, 270);
assert.equal(parsed.projectName, "Project");
assert.equal(parsed.durationSeconds, 5, "scene frame totals are authoritative over stale duration metadata");
assert.equal(parsed.storyboard.durationSeconds, 5);
assert.equal(parsed.storyboard.scenes[0].beats[0].targetActor, "raze", "legacy beat migration should infer the opponent as the reaction target");
assert.ok(parsed.storyboard.scenes[0].beats[0].vfx.includes("speed-trail"), "legacy effect text should migrate into executable VFX cues");

const poseSnapshotProject = structuredClone(base);
poseSnapshotProject.storyboard.scenes[0].beats[0].actorPose = rigPose;
poseSnapshotProject.storyboard.scenes[0].beats[0].targetPose = { ...rigPose, rootX: 665, torsoRotation: 28 };
const poseSnapshotParsed = parseSavedProject(JSON.stringify(poseSnapshotProject));
assert.ok(poseSnapshotParsed, "projects with AI numeric pose snapshots should restore");
assert.equal(poseSnapshotParsed.storyboard.scenes[0].beats[0].actorPose.rootX, 315, "actor pose snapshot should survive project persistence");
assert.equal(poseSnapshotParsed.storyboard.scenes[0].beats[0].targetPose.rootX, 665, "target pose snapshot should survive project persistence");
const invalidAiPose = structuredClone(poseSnapshotProject);
invalidAiPose.storyboard.scenes[0].beats[0].actorPose.rootX = 1e9;
assert.equal(parseSavedProject(JSON.stringify(invalidAiPose)), null, "out-of-bounds AI rig pose snapshots should be rejected");

const blankDrawingExposure = structuredClone(base);
blankDrawingExposure.storyboard.scenes[0].drawingCels = [{ id: "blank-cel", actor: "vector", frame: 8, strokes: [] }];
assert.ok(parseSavedProject(JSON.stringify(blankDrawingExposure)), "an explicit blank vector cel must remain portable so it can stop an earlier exposure");
const invalidRasterClear = structuredClone(base);
invalidRasterClear.storyboard.scenes[0].drawingCels = [{ id: "bad-raster-clear", actor: "vector", frame: 8, strokes: [], rasterCleared: false }];
assert.equal(parseSavedProject(JSON.stringify(invalidRasterClear)), null, "raster-cleared marker must be a strict boolean true when present");
const conflictingRasterExposure = structuredClone(base);
conflictingRasterExposure.storyboard.scenes[0].drawingCels = [{ id: "conflict-raster", actor: "vector", frame: 8, strokes: [], rasterDataUrl: `data:image/png;base64,${"A".repeat(32)}`, rasterCleared: true }];
assert.equal(parseSavedProject(JSON.stringify(conflictingRasterExposure)), null, "a raster cel cannot be both populated and explicitly blank");

const invalidCombatStyle = structuredClone(base);
invalidCombatStyle.storyboard.scenes[0].beats[0].combatStyle = "teleporting";
assert.equal(parseSavedProject(JSON.stringify(invalidCombatStyle)), null, "unknown combat styles must be rejected during project restore");

const legacy = structuredClone(base);
delete legacy.storyboard.characters;
delete legacy.storyboard.scenes[0].rigKeyframes;
delete legacy.durationSeconds;
delete legacy.intensity;
delete legacy.model;
delete legacy.speed;
const legacyParsed = parseSavedProject(JSON.stringify(legacy));
assert.ok(legacyParsed, "legacy project without rig keys should migrate");
assert.deepEqual(legacyParsed.storyboard.characters, ["vector", "raze"]);
assert.equal(legacyParsed.intensity, "extreme");

const corrupt = structuredClone(base);
corrupt.storyboard.scenes[0].beats[0].endFrame = 121;
assert.equal(parseSavedProject(JSON.stringify(corrupt)), null, "out-of-bounds beat should be rejected");
const overlappingBeats = structuredClone(base);
overlappingBeats.storyboard.scenes[0].beats[1].startFrame = 30;
assert.equal(parseSavedProject(JSON.stringify(overlappingBeats)), null, "overlapping saved beats should be rejected");
const fractionalProjectDuration = structuredClone(base);
fractionalProjectDuration.storyboard.scenes[0].durationFrames = 121;
fractionalProjectDuration.storyboard.scenes[0].beats[1].endFrame = 120;
const fractionalProjectParsed = parseSavedProject(JSON.stringify(fractionalProjectDuration));
assert.ok(fractionalProjectParsed, "valid 24-FPS projects may end on fractional-second durations");
assert.equal(fractionalProjectParsed.durationSeconds, 121 / 24, "project duration must be derived precisely from the total frame count");

const missingPropLabel = structuredClone(base);
missingPropLabel.storyboard.scenes[0].environmentProps = [{ id: "prop-1", type: "crate", x: 400, y: 390, width: 80, height: 80, color: "#778899" }];
const propLabelParsed = parseSavedProject(JSON.stringify(missingPropLabel));
assert.ok(propLabelParsed, "optional environment prop labels must not invalidate a project");

const missingEnvironmentTarget = structuredClone(base);
missingEnvironmentTarget.storyboard.scenes[0].beats[0].environmentAction = "push";
missingEnvironmentTarget.storyboard.scenes[0].beats[0].environmentTargetId = "missing-prop";
assert.equal(parseSavedProject(JSON.stringify(missingEnvironmentTarget)), null, "environment interactions must not restore with a missing target prop");
assert.equal(parseSavedProject("{"), null, "malformed JSON should be rejected");
assert.equal(parseSavedProject(JSON.stringify({ storyboard: { scenes: [] } })), null, "empty scenes should be rejected");
assert.equal(parseSavedProject(" ".repeat(MAX_PROJECT_JSON_BYTES + 1)), null, "oversized local project should be rejected before JSON parsing");
const oversizedUtf8 = structuredClone(base);
oversizedUtf8.unusedMetadata = "é".repeat(Math.floor(MAX_PROJECT_JSON_BYTES / 2) + 1);
assert.equal(parseSavedProject(JSON.stringify(oversizedUtf8)), null, "UTF-8 byte limit must reject multibyte projects that fit the character-count limit");

const tooManyScenes = structuredClone(base);
tooManyScenes.storyboard.scenes = Array.from({ length: 7 }, (_, index) => ({
  ...structuredClone(base.storyboard.scenes[0]),
  id: `scene-${index + 1}`,
  beats: structuredClone(base.storyboard.scenes[0].beats).map((beat, beatIndex) => ({ ...beat, id: `scene-${index + 1}-beat-${beatIndex + 1}` }))
}));
assert.equal(parseSavedProject(JSON.stringify(tooManyScenes)), null, "more than six scenes should be rejected");

const tooLongProject = structuredClone(base);
tooLongProject.storyboard.scenes = Array.from({ length: 6 }, (_, index) => ({
  ...structuredClone(base.storyboard.scenes[0]),
  id: `scene-${index + 1}`,
  durationFrames: 241,
  beats: structuredClone(base.storyboard.scenes[0].beats).map((beat, beatIndex) => ({ ...beat, id: `scene-${index + 1}-beat-${beatIndex + 1}` }))
}));
assert.equal(parseSavedProject(JSON.stringify(tooLongProject)), null, "project duration above 60 seconds should be rejected");

const extremePose = structuredClone(base);
extremePose.storyboard.scenes[0].rigKeyframes[0].pose.leftUpperArm = 540;
assert.equal(parseSavedProject(JSON.stringify(extremePose)), null, "impossible joint angles should be rejected");

const duplicateScene = structuredClone(base);
duplicateScene.storyboard.scenes.push(structuredClone(duplicateScene.storyboard.scenes[0]));
assert.equal(parseSavedProject(JSON.stringify(duplicateScene)), null, "duplicate scene IDs should be rejected");

const duplicateKey = structuredClone(base);
duplicateKey.storyboard.scenes[0].rigKeyframes.push({ ...structuredClone(duplicateKey.storyboard.scenes[0].rigKeyframes[0]), id: "key-2" });
assert.equal(parseSavedProject(JSON.stringify(duplicateKey)), null, "duplicate actor/frame keys should be rejected");

const absurdFootAnchor = structuredClone(base);
absurdFootAnchor.storyboard.scenes[0].rigKeyframes[0].footLocks.leftFoot.x = 1e9;
assert.equal(parseSavedProject(JSON.stringify(absurdFootAnchor)), null, "out-of-stage foot anchors should be rejected");

const fractionalImpact = structuredClone(base);
fractionalImpact.storyboard.scenes[0].beats[0].impact = 2.5;
assert.equal(parseSavedProject(JSON.stringify(fractionalImpact)), null, "non-integer impact values should be rejected");

console.log("Project storage tests passed (legacy migration, foot-lock preservation, uniqueness, resource bounds, pose limits and corrupt-data rejection).");
