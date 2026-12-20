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
    if (request === "@/lib/project-storage") return loadTs("lib/project-storage.ts");
    if (request === "@/lib/beat-metadata") return loadTs("lib/beat-metadata.ts");
    if (request === "@/lib/rig-geometry") return loadTs("lib/rig-geometry.ts");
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
    ], rigKeyframes: [] }]
  },
  projectName: "VECTOR vs RAZE — Opening", idea: "Original action", durationSeconds: 5, intensity: "extreme", model: "openai/gpt-oss-20b", speed: "fast"
};
const serialized = projectFile.serializeProjectFile(project, "2.1.2", "2026-12-18T00:00:00.000Z");
assert.ok(serialized, "valid project serializes");
const parsed = projectFile.parseProjectFile(serialized);
assert.equal(parsed.ok, true);
assert.equal(parsed.project.projectName, project.projectName);
assert.equal(parsed.schemaVersion, 1);
assert.equal(parsed.legacy, false);
const fractionalProject = structuredClone(project);
fractionalProject.storyboard.scenes[0].durationFrames = 121;
fractionalProject.storyboard.scenes[0].beats[1].endFrame = 120;
fractionalProject.storyboard.durationSeconds = 121 / 24;
const fractionalExport = projectFile.serializeProjectFile(fractionalProject, "2.1.3", "2026-12-20T00:00:00.000Z");
assert.ok(fractionalExport, "frame-accurate fractional-second projects must export");
const fractionalImport = projectFile.parseProjectFile(fractionalExport);
assert.equal(fractionalImport.ok, true, "fractional-second project files must import");
assert.equal(fractionalImport.project.durationSeconds, 121 / 24, "fractional project duration must survive portable export/import");
assert.equal(projectFile.projectFilename("VECTOR vs RAZE — Opening"), "vector-vs-raze-opening.stickforge");
assert.equal(projectFile.parseProjectFile("{").ok, false, "malformed JSON must fail");
assert.equal(projectFile.parseProjectFile(JSON.stringify({ format: "stickforge-project", schemaVersion: 999 })).ok, false, "future schema must fail explicitly");
assert.equal(projectFile.parseProjectFile(" ".repeat(projectFile.MAX_PROJECT_FILE_BYTES + 1)).ok, false, "oversized input must be rejected");
assert.equal(projectFile.parseProjectFile(JSON.stringify(project)).legacy, true, "v0.x local autosave shape can be imported");
const invalid = structuredClone(project);
invalid.storyboard.scenes[0].beats[1].startFrame = 30;
assert.equal(projectFile.serializeProjectFile(invalid), null, "invalid projects cannot be exported");
console.log("Project file tests passed (versioned export/import, legacy import, malformed/future/oversized rejection, safe filename and project validation).");
