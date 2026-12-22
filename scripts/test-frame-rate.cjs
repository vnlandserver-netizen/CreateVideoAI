const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const cache = new Map();
function loadTs(relative) {
  const filename = path.join(root, relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const source = fs.readFileSync(filename, "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const mod = { exports: {} }; cache.set(filename, mod);
  new Function("require", "module", "exports", js)((request) => request.startsWith("@/") ? loadTs(`${request.slice(2)}.ts`) : require(request), mod, mod.exports);
  return mod.exports;
}
const { DEFAULT_FRAME_RATE, LEGACY_FRAME_RATE, getStoryboardFrameRate, secondsToFrames, frameToSeconds, convertStoryboardFrameRate, scaleAudioFrame, convertFrameIndexedEditorState } = loadTs("lib/frame-rate.ts");
const { DEFAULT_STORYBOARD } = loadTs("lib/default-storyboard.ts");
assert.equal(DEFAULT_FRAME_RATE, 30);
assert.equal(LEGACY_FRAME_RATE, 24);
assert.equal(DEFAULT_STORYBOARD.frameRate, 30);
assert.equal(DEFAULT_STORYBOARD.durationSeconds, 20);
assert.equal(DEFAULT_STORYBOARD.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0), 600);
assert.ok(DEFAULT_STORYBOARD.scenes.every((scene) => scene.durationFrames === 150));
assert.equal(secondsToFrames(10, 27), 270);
assert.equal(secondsToFrames(10, 30), 300);
assert.equal(frameToSeconds(270, 27), 10);
assert.equal(getStoryboardFrameRate({}), 24, "legacy projects without frameRate must remain at 24 FPS until converted");
const fixture = {
  title: "Frame conversion fixture", logline: "Preserve timing", durationSeconds: 2, characters: ["vector", "raze"], frameRate: 24,
  scenes: [{ id: "scene", title: "Scene", durationFrames: 48, summary: "test", beats: [{ id: "beat", startFrame: 12, endFrame: 36, hitStopFrames: 4, actor: "vector", action: "Punch", move: "jab", target: "raze", effect: "impact", impact: 3 }],
    rigKeyframes: [{ id: "key", frame: 24, actor: "vector", label: "pose", easing: "linear", pose: { rootX: 300, rootY: 400, rootRotation: 0, headRotation: 0, torsoRotation: 0, leftUpperArm: 0, leftForearm: 0, rightUpperArm: 0, rightForearm: 0, leftThigh: 0, leftShin: 0, rightThigh: 0, rightShin: 0 } }],
    cameraKeyframes: [{ frame: 24, x: 480, y: 270, zoom: 1, roll: 0, shot: "wide", angle: "eye-level", move: "static" }], drawingCels: [{ id: "cel", frame: 24, actor: "vector", strokes: [] }], characterStyleKeyframes: [{ id: "style", frame: 24, actor: "vector", faceStyle: "eyes", handStyle: "fist" }] }]
};
const converted30 = convertStoryboardFrameRate(fixture, 30);
assert.equal(converted30.frameRate, 30);
assert.equal(converted30.scenes[0].durationFrames, 60);
assert.equal(converted30.durationSeconds, 2);
assert.deepEqual([converted30.scenes[0].beats[0].startFrame, converted30.scenes[0].beats[0].endFrame, converted30.scenes[0].beats[0].hitStopFrames], [15, 45, 5]);
assert.equal(converted30.scenes[0].rigKeyframes[0].frame, 30);
assert.equal(converted30.scenes[0].cameraKeyframes[0].frame, 30);
assert.equal(converted30.scenes[0].drawingCels[0].frame, 30);
assert.equal(converted30.scenes[0].characterStyleKeyframes[0].frame, 30);
assert.equal(scaleAudioFrame({ id: "audio", startFrame: 24 }, 24, 30).startFrame, 30);
const converted27 = convertStoryboardFrameRate(converted30, 27);
assert.equal(converted27.frameRate, 27);
assert.equal(converted27.durationSeconds, 2);
assert.equal(converted27.scenes[0].durationFrames, 54);
console.log("Frame-rate tests passed (30 FPS new-project default, 27/30 duration normalization, legacy 24 FPS compatibility and full frame/audio rescaling).");

const editorState30 = convertFrameIndexedEditorState({
  musicTrack: { id: "music", startFrame: 24 },
  dialogueTrack: { id: "dialogue", startFrame: 12 },
  foleyTracks: [{ id: "foley", startFrame: 48 }],
  currentFrame: 36
}, 24, 30);
assert.deepEqual([
  editorState30.musicTrack.startFrame,
  editorState30.dialogueTrack.startFrame,
  editorState30.foleyTracks[0].startFrame,
  editorState30.currentFrame
], [30, 15, 60, 45], "undoable FPS conversion must scale all audio offsets and the playhead");
const editorState24 = convertFrameIndexedEditorState(editorState30, 30, 24);
assert.deepEqual([
  editorState24.musicTrack.startFrame,
  editorState24.dialogueTrack.startFrame,
  editorState24.foleyTracks[0].startFrame,
  editorState24.currentFrame
], [24, 12, 48, 36], "undoing an FPS conversion must restore audio and playhead frame addresses");
