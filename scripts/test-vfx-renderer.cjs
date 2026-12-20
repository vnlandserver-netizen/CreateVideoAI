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
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true
    }
  }).outputText;
  const loaded = { exports: {} };
  cache.set(absolutePath, loaded);
  const ReactStub = { useEffect() {}, useRef() { return { current: null }; } };
  const jsxRuntimeStub = { jsx() { return null; }, jsxs() { return null; }, Fragment: Symbol("Fragment") };
  const localRequire = (request) => {
    if (request === "react") return ReactStub;
    if (request === "react/jsx-runtime") return jsxRuntimeStub;
    if (request === "@/lib/beat-metadata") return loadTs("lib/beat-metadata.ts");
    if (request === "@/lib/motion-engine") return loadTs("lib/motion-engine.ts");
    if (request === "@/lib/rig-engine") return loadTs("lib/rig-engine.ts");
    if (request === "@/lib/rig-geometry") return loadTs("lib/rig-geometry.ts");
    if (request === "@/lib/combat-engine") return loadTs("lib/combat-engine.ts");
    if (request === "@/lib/camera") return loadTs("lib/camera.ts");
    if (request === "@/lib/environment-motion") return loadTs("lib/environment-motion.ts");
    if (request === "@/lib/types") return {};
    return require(request);
  };
  new Function("require", "module", "exports", compiled)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}

function makeCanvasCounter() {
  const counts = { stroke: 0, fill: 0, ellipse: 0, arc: 0, lineTo: 0, fillRect: 0, strokeRect: 0, roundRect: 0 };
  const context = new Proxy({}, {
    get(target, property) {
      if (property === "createLinearGradient") return () => ({ addColorStop() {} });
      if (property in target) return target[property];
      return (..._args) => {
        if (Object.prototype.hasOwnProperty.call(counts, property)) counts[property] += 1;
      };
    },
    set(target, property, value) {
      target[property] = value;
      return true;
    }
  });
  return { canvas: { getContext: () => context }, counts };
}

const { renderAnimationFrameToCanvas } = loadTs("components/animation-preview.tsx");
const engine = loadTs("lib/rig-engine.ts");
const baseBeat = {
  id: "vfx-render-check", startFrame: 0, endFrame: 24, actor: "vector",
  action: "Punch", move: "direct strike", target: "raze torso", effect: "impact flash", impact: 4,
  actionType: "attack", targetActor: "raze", reaction: "recoil", trajectory: "direct",
  contactRatio: 0.68, vfx: [], sound: "none"
};
const keyframes = engine.compileBeatsToKeyframes([baseBeat], 24);
const baseline = makeCanvasCounter();
renderAnimationFrameToCanvas(baseline.canvas, 18, 24, 0, [baseBeat], keyframes);
const countMarks = (counts) => Object.values(counts).reduce((sum, value) => sum + value, 0);
const baselineMarks = countMarks(baseline.counts);

for (const cue of ["speed-trail", "afterimage", "impact-burst", "block-sparks", "shockwave", "dust", "energy-aura", "slash-trail"]) {
  const sample = makeCanvasCounter();
  renderAnimationFrameToCanvas(sample.canvas, 18, 24, 0, [{ ...baseBeat, vfx: [cue] }], keyframes);
  const marks = countMarks(sample.counts);
  assert.ok(marks > baselineMarks, `${cue} must add visible Canvas drawing operations during its active window`);
}

const miss = { ...baseBeat, targetActor: "none", reaction: "none", vfx: [] };
const missKeys = engine.compileBeatsToKeyframes([miss], 24);
const missCanvas = makeCanvasCounter();
renderAnimationFrameToCanvas(missCanvas.canvas, 18, 24, 0, [{ ...miss, vfx: ["impact-burst"] }], missKeys);
const missMarks = countMarks(missCanvas.counts);
assert.ok(missMarks > baselineMarks, "explicit visual impact cue can still render for a non-character/environment beat");


for (const environment of ["desktop-world", "voxel-world"]) {
  for (const type of ["cursor", "selection", "timeline", "brush", "eraser"]) {
    const sample = makeCanvasCounter();
    renderAnimationFrameToCanvas(sample.canvas, 18, 24, 0, [], keyframes, undefined, undefined, environment, [
      { id: `prop-${type}`, type, x: 430, y: 300, width: 72, height: 52, color: "#37C8F0", label: type.toUpperCase() }
    ]);
    assert.ok(countMarks(sample.counts) > 0, `${environment} must render its ${type} prop without errors`);
  }
}
console.log("Canvas renderer tests passed (all eight VFX cues, desktop/voxel environments and creator-tool props render). ");
