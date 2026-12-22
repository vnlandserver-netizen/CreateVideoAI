const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const cache = new Map();
function loadTs(relativePath) {
  const absolute = path.join(root, relativePath);
  if (cache.has(absolute)) return cache.get(absolute).exports;
  const source = fs.readFileSync(absolute, "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  cache.set(absolute, module);
  const localRequire = (request) => {
    if (request === "@/lib/frame-rate") return loadTs("lib/frame-rate.ts");
    if (request === "@/lib/project-storage") return loadTs("lib/project-storage.ts");
    if (request === "@/lib/beat-metadata") return loadTs("lib/beat-metadata.ts");
    if (request === "@/lib/rig-geometry") return loadTs("lib/rig-geometry.ts");
    if (request === "@/lib/character-design") return loadTs("lib/character-design.ts");
    if (request === "@/lib/camera") return loadTs("lib/camera.ts");
    if (request === "@/lib/types") return {};
    return require(request);
  };
  new Function("require", "module", "exports", compiled)(localRequire, module, module.exports);
  return module.exports;
}
const projectFile = loadTs("lib/project-file.ts");
const project = {
  storyboard: {
    title: "VECTOR vs RAZE", logline: "First test", durationSeconds: 5, characters: ["vector", "raze"],
    scenes: [{ id: "scene-1", title: "Opening", durationFrames: 120, summary: "Opening fight", beats: [
      { id: "beat-1", startFrame: 0, endFrame: 60, actor: "vector", action: "Dash punch", move: "dash", target: "raze", effect: "impact flash", impact: 4 },
      { id: "beat-2", startFrame: 60, endFrame: 119, actor: "raze", action: "Counter kick", move: "kick", target: "vector", effect: "shockwave", impact: 3 }
    ], rigKeyframes: [], environmentProps: [
      { id: "prop-a", type: "crate", x: 120, y: 200, width: 40, height: 40, color: "#1A9CCB", label: "Crate A" },
      { id: "prop-b", type: "block", x: 220, y: 200, width: 40, height: 40, color: "#DD633F", label: "Block B" }
    ], environmentJoints: [{ id: "joint-a", type: "distance", bodyA: "prop-a", bodyB: "prop-b", restLength: 100, stiffness: 0.82, damping: 0.35 }], drawingCels: [{ id: "cel-1", frame: 24, actor: "vector", rasterLayers: [{ id: "layer-1", name: "Ink", visible: true, opacity: 0.85, dataUrl: "data:image/png;base64,iVBORw0KGgo=" }], strokes: [{ id: "stroke-1", tool: "bezier", color: "#15C5EF", size: 4, points: [{ x: 120, y: 120, pressure: 0.25 }, { x: 160, y: 140, pressure: 0.9 }] }] }], characterStyleKeyframes: [{ id: "acting-1", frame: 48, actor: "vector", faceStyle: "angry", handStyle: "blade" }], shotType: "close-up", transition: "match-cut", animaticStatus: "approved", animaticChecks: { composition: true, screenDirection: true, timing: true, tempSound: true }, shotNotes: "Hold the reaction before the counter." }]
  },
  projectName: "VECTOR vs RAZE — Opening", idea: "Original action", durationSeconds: 5, intensity: "extreme", model: "openai/gpt-oss-20b", speed: "fast",
  audioTracks: { music: { id: "music-1", name: "score.wav", volume: 0.42, startFrame: 0, dataBase64: "AAECAw==" }, dialogue: { id: "dialogue-1", name: "voice.wav", volume: 0.8, startFrame: 8, dataBase64: "BAUGBw==" }, foley: [{ id: "foley-1", name: "impact.wav", volume: 0.9, startFrame: 24, sceneId: "scene-1", dataBase64: "CAkKCw==" }] },
  characterLooks: { vector: { accentColor: "#15C5EF", faceStyle: "eyes", handStyle: "open" }, raze: { accentColor: "#FF6847", faceStyle: "angry", handStyle: "energy" } }
};
const serialized = projectFile.serializeProjectFile(project, "2.1.2", "2026-12-18T00:00:00.000Z");
assert.ok(serialized, "valid project serializes");
const defaultVersionExport = projectFile.serializeProjectFile(project, undefined, "2026-12-22T00:00:00.000Z");
assert.ok(defaultVersionExport, "project export should work without an explicit appVersion");
assert.equal(JSON.parse(defaultVersionExport).appVersion, "2.7.0", "the default project envelope version must follow the current release");
const parsed = projectFile.parseProjectFile(serialized);
assert.equal(parsed.ok, true);
assert.equal(parsed.project.projectName, project.projectName);
assert.equal(parsed.project.storyboard.scenes[0].environmentJoints[0].restLength, 100, "scene physics constraints must survive project import/export");
assert.equal(parsed.project.storyboard.scenes[0].environmentJoints[0].bodyB, "prop-b", "physics body references must remain linked in portable projects");
assert.equal(parsed.project.storyboard.scenes[0].drawingCels[0].strokes[0].points.length, 2, "vector frame cels must survive project import/export");
assert.equal(parsed.project.storyboard.scenes[0].drawingCels[0].rasterLayers[0].dataUrl, "data:image/png;base64,iVBORw0KGgo=", "layered raster cel images must survive portable project import/export");
assert.equal(parsed.project.storyboard.scenes[0].drawingCels[0].strokes[0].points[0].pressure, 0.25, "stylus pressure must survive portable project import/export");
assert.equal(parsed.project.audioTracks.music.dataBase64, "AAECAw==", "music binaries must be embedded in portable files");
assert.equal(parsed.project.audioTracks.dialogue.dataBase64, "BAUGBw==", "dialogue binaries must be embedded in portable files");
assert.equal(parsed.project.audioTracks.foley[0].sceneId, "scene-1", "Foley scene assignment must survive project import/export");
assert.equal(parsed.project.storyboard.scenes[0].drawingCels[0].strokes[0].tool, "bezier", "Bezier vector strokes must survive project import/export");
assert.equal(parsed.project.storyboard.scenes[0].characterStyleKeyframes[0].faceStyle, "angry", "frame-level acting keys must survive project import/export");
assert.equal(parsed.project.storyboard.scenes[0].shotType, "close-up", "shot size must survive project import/export");
assert.equal(parsed.project.storyboard.scenes[0].transition, "match-cut", "shot transition must survive project import/export");
assert.equal(parsed.project.storyboard.scenes[0].animaticStatus, "approved", "animatic approval state must survive project import/export");
assert.equal(parsed.project.storyboard.scenes[0].animaticChecks.tempSound, true, "animatic approval gates must survive project import/export");
assert.equal(parsed.project.storyboard.scenes[0].shotNotes, "Hold the reaction before the counter.", "shot notes must survive project import/export");
assert.equal(parsed.project.characterLooks.vector.faceStyle, "eyes", "character appearance must survive project import/export");
assert.equal(parsed.schemaVersion, 1);
assert.equal(parsed.legacy, false);
const fractionalProject = structuredClone(project);
fractionalProject.storyboard.scenes[0].durationFrames = 121;
fractionalProject.storyboard.scenes[0].beats[1].endFrame = 120;
fractionalProject.storyboard.durationSeconds = 121 / 24;
const fractionalExport = projectFile.serializeProjectFile(fractionalProject, "2.3.0", "2026-12-21T00:00:00.000Z");
assert.ok(fractionalExport, "frame-accurate fractional-second projects must export");
const fractionalImport = projectFile.parseProjectFile(fractionalExport);
assert.equal(fractionalImport.ok, true, "fractional-second project files must import");
assert.equal(fractionalImport.project.durationSeconds, 121 / 24, "fractional project duration must survive portable export/import");
assert.equal(projectFile.projectFilename("VECTOR vs RAZE — Opening"), "vector-vs-raze-opening.stickforge");
assert.equal(projectFile.parseProjectFile("{").ok, false, "malformed JSON must fail");
assert.equal(projectFile.parseProjectFile(JSON.stringify({ format: "stickforge-project", schemaVersion: 999 })).ok, false, "future schema must fail explicitly");
assert.equal(projectFile.parseProjectFile(" ".repeat(projectFile.MAX_PROJECT_FILE_BYTES + 1)).ok, false, "oversized input must be rejected");
assert.ok(projectFile.MAX_PROJECT_FILE_PAYLOAD_BYTES > 100 * 1024 * 1024, "portable project budget must accommodate bounded embedded audio payloads");
assert.equal(projectFile.parseProjectFile(JSON.stringify(project)).legacy, true, "v0.x local autosave shape can be imported");
const invalid = structuredClone(project);
invalid.storyboard.scenes[0].beats[1].startFrame = 30;
assert.equal(projectFile.serializeProjectFile(invalid), null, "invalid projects cannot be exported");
const invalidCel = structuredClone(project);
invalidCel.storyboard.scenes[0].drawingCels[0].strokes[0].points[0].x = 99999;
assert.equal(projectFile.serializeProjectFile(invalidCel), null, "out-of-bounds vector points must be rejected");
const invalidAnimatic = structuredClone(project);
invalidAnimatic.storyboard.scenes[0].animaticStatus = "approved";
invalidAnimatic.storyboard.scenes[0].animaticChecks = { composition: true, screenDirection: false, timing: true, tempSound: true };
assert.equal(projectFile.serializeProjectFile(invalidAnimatic), null, "invalid animatic review state must be rejected if approval is incomplete");
const invalidShotNotes = structuredClone(project);
invalidShotNotes.storyboard.scenes[0].shotNotes = "x".repeat(1201);
assert.equal(projectFile.serializeProjectFile(invalidShotNotes), null, "oversized shot notes must be rejected");
const invalidActingKey = structuredClone(project);
invalidActingKey.storyboard.scenes[0].characterStyleKeyframes[0].frame = 9999;
assert.equal(projectFile.serializeProjectFile(invalidActingKey), null, "out-of-range acting keys must be rejected");
const duplicateActingKey = structuredClone(project);
duplicateActingKey.storyboard.scenes[0].characterStyleKeyframes.push({ ...duplicateActingKey.storyboard.scenes[0].characterStyleKeyframes[0], id: "acting-duplicate-id", frame: 72 });
duplicateActingKey.storyboard.scenes[0].characterStyleKeyframes[1].id = "acting-1";
assert.equal(projectFile.serializeProjectFile(duplicateActingKey), null, "duplicate acting-key IDs must be rejected");
const legacyLook = structuredClone(project);
delete legacyLook.characterLooks;
const legacyLookImport = projectFile.parseProjectFile(JSON.stringify(legacyLook));
assert.equal(legacyLookImport.ok, true, "older autosaves without character look metadata must still migrate");
assert.equal(legacyLookImport.project.characterLooks.vector.faceStyle, "eyes", "legacy character styles must migrate to the improved actor-specific appearance defaults");
const invalidRasterLayer = structuredClone(project);
invalidRasterLayer.storyboard.scenes[0].drawingCels[0].rasterLayers.push({ id: "layer-1", name: "Duplicate", visible: true, opacity: 1 });
assert.equal(projectFile.serializeProjectFile(invalidRasterLayer), null, "duplicate raster layer IDs must be rejected");
const invalidPhysicsJoint = structuredClone(project);
invalidPhysicsJoint.storyboard.scenes[0].environmentJoints[0].bodyB = "missing-prop";
assert.equal(projectFile.serializeProjectFile(invalidPhysicsJoint), null, "physics joints referencing missing props must be rejected");
const distantPhysicsJoint = structuredClone(project);
distantPhysicsJoint.storyboard.scenes[0].environmentProps[0] = { ...distantPhysicsJoint.storyboard.scenes[0].environmentProps[0], x: -100, y: -100, width: 16, height: 12 };
distantPhysicsJoint.storyboard.scenes[0].environmentProps[1] = { ...distantPhysicsJoint.storyboard.scenes[0].environmentProps[1], x: 1060, y: 600, width: 360, height: 260 };
distantPhysicsJoint.storyboard.scenes[0].environmentJoints[0] = { ...distantPhysicsJoint.storyboard.scenes[0].environmentJoints[0], restLength: Math.hypot(1332, 824) };
const distantExport = projectFile.serializeProjectFile(distantPhysicsJoint);
assert.ok(distantExport, "valid long-distance joints must remain portable across the full environment-prop coordinate range");
assert.equal(projectFile.parseProjectFile(distantExport).ok, true, "long-distance constraints must survive portable project import");
const invalidDistantAnchor = structuredClone(distantPhysicsJoint);
invalidDistantAnchor.storyboard.scenes[0].environmentJoints[0].anchorA = { x: 701, y: 0 };
assert.equal(projectFile.serializeProjectFile(invalidDistantAnchor), null, "joint anchors beyond the bounded local-space limit must be rejected");
const duplicatePhysicsJoint = structuredClone(project);
duplicatePhysicsJoint.storyboard.scenes[0].environmentJoints.push({ ...duplicatePhysicsJoint.storyboard.scenes[0].environmentJoints[0] });
assert.equal(projectFile.serializeProjectFile(duplicatePhysicsJoint), null, "duplicate physics joint IDs must be rejected");
const invalidPressure = structuredClone(project);
invalidPressure.storyboard.scenes[0].drawingCels[0].strokes[0].points[0].pressure = 2;
assert.equal(projectFile.serializeProjectFile(invalidPressure), null, "stylus pressure outside 0.08..1 must be rejected");
console.log("Project file tests passed (versioned export/import, vector/pressure/layered-raster/physics-joint/acting-key persistence, legacy import, malformed/future/oversized rejection and safe validation).");
