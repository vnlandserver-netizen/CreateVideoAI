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
    if (name === "@/lib/camera") return loadTs("lib/camera.ts");
    return require(name);
  }, module, module.exports);
  return module.exports;
}

const { normalizeStoryboardDuration, normalizeGenerationDurationSeconds, minimumReadableBeatCount } = loadTs("lib/storyboard-normalizer.ts");
assert.equal(minimumReadableBeatCount(24), 3, "24-frame scenes can fit exactly three readable beats");
assert.equal(minimumReadableBeatCount(40), 5, "short scenes must request the maximum eight-frame beats that fit");
assert.equal(minimumReadableBeatCount(48), 4, "normal scenes must contain at least four meaningful beats");
assert.equal(minimumReadableBeatCount(47), 5, "short scenes use their full eight-frame capacity");
assert.equal(minimumReadableBeatCount(Number.NaN), 0, "invalid scene lengths must not produce a positive beat requirement");
assert.equal(normalizeGenerationDurationSeconds(6.67), 8, "sub-minimum edited projects must map to the generation API minimum");
assert.equal(normalizeGenerationDurationSeconds(12.4), 12, "generation durations must round to the nearest whole second");
assert.equal(normalizeGenerationDurationSeconds(12.6), 13, "generation durations must round upward when the fraction is at least one half");
assert.equal(normalizeGenerationDurationSeconds(78), 60, "generation durations must respect the API maximum");
assert.equal(normalizeGenerationDurationSeconds(Number.NaN), 20, "invalid UI duration state must fall back to the safe default");

const source = {
  title: "Duration test",
  logline: "A test storyboard with scene durations that do not match the user request.",
  durationSeconds: 99,
  characters: ["raze", "vector"],
  scenes: [
    { id: "same", title: "One", durationFrames: 120, summary: "First", cameraKeyframes: [
      { frame: 0, x: 480, y: 270, zoom: 1, roll: 0, shot: "wide", angle: "eye-level", move: "static" },
      { frame: 119, x: 500, y: 270, zoom: 1.2, roll: 0, shot: "medium", angle: "eye-level", move: "track" }
    ], beats: [
      { id: "repeat", startFrame: -5, endFrame: 75, actor: "vector", action: "Punch", move: "dash", target: "raze", effect: "flash", impact: 4 },
      { id: "repeat", startFrame: 42, endFrame: 500, actor: "raze", action: "Block", move: "guard", target: "vector", effect: "sparks", impact: 2 }
    ] },
    { id: "same", title: "Two", durationFrames: 240, summary: "Second", beats: [
      { id: "b3", startFrame: 0, endFrame: 24, actor: "both", action: "Clash", move: "collision", target: "each other", effect: "shockwave", impact: 5 },
      { id: "b4", startFrame: 220, endFrame: 240, actor: "vector", action: "Finish", move: "burst", target: "raze", effect: "impact", impact: 5 }
    ] },
    { id: "three", title: "Three", durationFrames: 60, summary: "Third", beats: [
      { id: "b5", startFrame: 8, endFrame: 12, actor: "raze", action: "Kick", move: "sweep", target: "vector", effect: "dust", impact: 2 },
      { id: "b6", startFrame: 16, endFrame: 42, actor: "vector", action: "Counter", move: "strike", target: "raze", effect: "spark", impact: 3 }
    ] }
  ]
};

for (const seconds of [8, 12, 20, 30, 45, 60]) {
  const normalized = normalizeStoryboardDuration(source, seconds, 24);
  assert.equal(normalized.durationSeconds, seconds);
  assert.equal(normalized.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0), seconds * 24);
  assert.ok(normalized.scenes.every((scene) => scene.durationFrames >= 24));
  for (const scene of normalized.scenes) {
    assert.ok(scene.beats.length >= 2);
    if (scene.cameraKeyframes.length >= 2) {
      assert.equal(scene.cameraKeyframes[0].frame, 0, "camera timeline must retain its first rendered frame");
      assert.equal(scene.cameraKeyframes.at(-1).frame, scene.durationFrames - 1, "camera timeline must scale to the last rendered frame");
    }
    assert.equal(new Set(scene.beats.map((beat) => beat.id)).size, scene.beats.length);
    assert.ok(scene.beats.every((beat) => beat.startFrame >= 0 && beat.endFrame - beat.startFrame >= 8 && beat.endFrame <= scene.durationFrames), "every normalized beat must retain at least eight frames for readable multi-phase choreography");
    assert.ok(scene.beats.every((beat) => beat.actionType && beat.targetActor && beat.reaction && beat.trajectory && Array.isArray(beat.vfx) && beat.sound), "normalization must enrich legacy beats with executable choreography metadata");
    for (let index = 1; index < scene.beats.length; index += 1) {
      assert.ok(scene.beats[index].startFrame >= scene.beats[index - 1].endFrame, "beats must not overlap after normalization");
    }
  }
  assert.equal(new Set(normalized.scenes.map((scene) => scene.id)).size, normalized.scenes.length);
  assert.deepEqual(normalized.characters, ["vector", "raze"]);
  assert.ok(normalized.scenes.every((scene) => scene.id.length <= 96));
  assert.ok(normalized.scenes.every((scene) => scene.beats.every((beat) => beat.id.length <= 96)));
}


for (const fps of [27, 30]) {
  const normalizedAtRate = normalizeStoryboardDuration(source, 20, fps);
  assert.equal(normalizedAtRate.frameRate, fps, `normalizer must preserve the requested ${fps} FPS rate`);
  assert.equal(normalizedAtRate.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0), 20 * fps, `normalizer must create exact ${fps} FPS project duration`);
  assert.ok(normalizedAtRate.scenes.every((scene) => scene.durationFrames >= fps), `each scene must be at least one second at ${fps} FPS`);
}


const sevenBeatStoryboard = structuredClone(source);
sevenBeatStoryboard.scenes[0].beats = Array.from({ length: 7 }, (_, index) => ({
  id: `seven-${index + 1}`,
  startFrame: index * 16,
  endFrame: index * 16 + 12,
  actor: index % 2 ? "raze" : "vector",
  action: `Beat ${index + 1}`,
  move: index % 2 ? "counter" : "dash",
  target: index % 2 ? "vector" : "raze",
  effect: "impact",
  impact: 3
}));
const sevenBeatNormalized = normalizeStoryboardDuration(sevenBeatStoryboard, 20);
assert.equal(sevenBeatNormalized.scenes[0].beats.length, 7, "normalizer must preserve all seven beats when the normalized scene has enough frames");
assert.deepEqual(sevenBeatNormalized.scenes[0].beats.map((beat) => beat.id), Array.from({ length: 7 }, (_, index) => `seven-${index + 1}`));
const sevenBeatUnsorted = structuredClone(sevenBeatStoryboard);
sevenBeatUnsorted.scenes[0].beats.reverse();
const sortedSevenBeatNormalized = normalizeStoryboardDuration(sevenBeatUnsorted, 20);
assert.equal(sortedSevenBeatNormalized.scenes[0].beats.length, 7, "all seven beats must be considered before applying duration limits");
assert.deepEqual(sortedSevenBeatNormalized.scenes[0].beats.map((beat) => beat.id), Array.from({ length: 7 }, (_, index) => `seven-${index + 1}`), "normalizer must sort all input beats before any reduction");

const longDuplicateIds = structuredClone(source);
const longId = "x".repeat(96);
longDuplicateIds.scenes[0].id = longId;
longDuplicateIds.scenes[1].id = longId;
longDuplicateIds.scenes[0].beats[0].id = longId;
longDuplicateIds.scenes[0].beats[1].id = longId;
const boundedIds = normalizeStoryboardDuration(longDuplicateIds, 20);
assert.ok(boundedIds.scenes.every((scene) => scene.id.length <= 96), "deduplicated scene IDs must stay within the 96-character schema bound");
assert.ok(boundedIds.scenes.every((scene) => scene.beats.every((beat) => beat.id.length <= 96)), "deduplicated beat IDs must stay within the 96-character schema bound");

assert.throws(() => normalizeStoryboardDuration({ ...source, scenes: [source.scenes[0]] }, 8));
assert.throws(() => normalizeStoryboardDuration({ ...source, scenes: source.scenes.slice(0, 2) }, 8), "generated storyboards must contain at least three scenes");
for (const invalidDuration of [Number.NaN, Number.POSITIVE_INFINITY, 7, 61, 8.5]) {
  assert.throws(() => normalizeStoryboardDuration(source, invalidDuration), "normalizer must reject invalid requested project durations");
}
console.log("Storyboard normalizer tests passed (exact duration, minimum scene/beat length, non-overlapping beats, bounded unique IDs and character canon).");
