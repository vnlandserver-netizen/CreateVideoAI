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
    if (request === "@/lib/fight-choreography") return loadTs("lib/fight-choreography.ts");
    if (request === "@/lib/drawing-cel") return loadTs("lib/drawing-cel.ts");
    if (request === "@/lib/drawing-raster") return { getDrawingRasterImage() { return null; }, drawRasterLayersAtFrame() {}, preloadDrawingRasterCels: async () => undefined };
    if (request === "@/lib/motion-engine") return loadTs("lib/motion-engine.ts");
    if (request === "@/lib/rig-engine") return loadTs("lib/rig-engine.ts");
    if (request === "@/lib/rig-geometry") return loadTs("lib/rig-geometry.ts");
    if (request === "@/lib/combat-engine") return loadTs("lib/combat-engine.ts");
    if (request === "@/lib/camera") return loadTs("lib/camera.ts");
    if (request === "@/lib/environment-motion") return loadTs("lib/environment-motion.ts");
    if (request === "@/lib/animation-dynamics") return loadTs("lib/animation-dynamics.ts");
    if (request === "@/lib/combat-physics") return loadTs("lib/combat-physics.ts");
    if (request === "@/lib/character-design") return loadTs("lib/character-design.ts");
    if (request === "@/lib/types") return {};
    return require(request);
  };
  new Function("require", "module", "exports", compiled)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}

function makeCanvasCounter() {
  const counts = { stroke: 0, fill: 0, ellipse: 0, arc: 0, lineTo: 0, fillRect: 0, strokeRect: 0, roundRect: 0, drawImage: 0 };
  const canvas = {};
  const context = new Proxy({ canvas }, {
    get(target, property) {
      if (property === "createLinearGradient" || property === "createRadialGradient") return () => ({ addColorStop() {} });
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
  canvas.getContext = () => context;
  return { canvas, counts };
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

// Silhouette/staging mode must preserve the character rig while suppressing authored VFX and atmospheric particles.
const normalStagingCanvas = makeCanvasCounter();
renderAnimationFrameToCanvas(normalStagingCanvas.canvas, 18, 24, 0, [{ ...baseBeat, vfx: ["speed-trail", "dust", "energy-aura"] }], keyframes);
const silhouetteCanvas = makeCanvasCounter();
renderAnimationFrameToCanvas(silhouetteCanvas.canvas, 18, 24, 0, [{ ...baseBeat, vfx: ["speed-trail", "dust", "energy-aura"] }], keyframes, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, true);
assert.ok(countMarks(silhouetteCanvas.counts) > 0, "silhouette view must continue rendering character poses");
assert.ok(countMarks(silhouetteCanvas.counts) < countMarks(normalStagingCanvas.counts), "silhouette view must suppress VFX and atmospheric particles so staging remains readable");

const miss = { ...baseBeat, targetActor: "none", reaction: "none", vfx: [] };
const missKeys = engine.compileBeatsToKeyframes([miss], 24);
const missCanvas = makeCanvasCounter();
renderAnimationFrameToCanvas(missCanvas.canvas, 18, 24, 0, [{ ...miss, vfx: ["impact-burst"] }], missKeys);
const missMarks = countMarks(missCanvas.counts);
assert.ok(missMarks > baselineMarks, "explicit visual impact cue can still render for a non-character/environment beat");

// At the exact contact frame, a verified physical overlap should add the new
// localized impact flash/shards; a miss must not get a misleading character-hit flash.
const contactBaseline = makeCanvasCounter();
renderAnimationFrameToCanvas(contactBaseline.canvas, 16, 24, 0, [baseBeat], keyframes);
const impactCanvas = makeCanvasCounter();
renderAnimationFrameToCanvas(impactCanvas.canvas, 16, 24, 0, [{ ...baseBeat, vfx: ["impact-burst"] }], keyframes);
assert.ok(countMarks(impactCanvas.counts) > countMarks(contactBaseline.counts), "a verified hit at its contact frame must render a localized impact accent in addition to its authored VFX");

for (const environment of ["desktop-world", "voxel-world"]) {
  for (const type of ["cursor", "selection", "timeline", "brush", "eraser"]) {
    const sample = makeCanvasCounter();
    renderAnimationFrameToCanvas(sample.canvas, 18, 24, 0, [], keyframes, undefined, undefined, environment, [
      { id: `prop-${type}`, type, x: 430, y: 300, width: 72, height: 52, color: "#37C8F0", label: type.toUpperCase() }
    ]);
    assert.ok(countMarks(sample.counts) > 0, `${environment} must render its ${type} prop without errors`);
  }
}

let drawingOverlayCreations = 0;
const previousDocument = global.document;
global.document = {
  createElement: () => {
    drawingOverlayCreations += 1;
    const layer = new Proxy({}, {
      get(target, property) { return property in target ? target[property] : () => {}; },
      set(target, property, value) { target[property] = value; return true; }
    });
    return { width: 0, height: 0, getContext: () => layer };
  }
};
try {
  const drawingCanvas = makeCanvasCounter();
  const cel = { id: "cel-1", frame: 7, actor: "vector", strokes: [{ id: "stroke-1", tool: "pen", color: "#15C5EF", size: 4, points: [{ x: 120, y: 120 }, { x: 160, y: 140 }] }] };
  renderAnimationFrameToCanvas(drawingCanvas.canvas, 7, 24, 0, [], keyframes, undefined, undefined, undefined, undefined, [cel]);
  renderAnimationFrameToCanvas(drawingCanvas.canvas, 7, 24, 0, [], keyframes, undefined, undefined, undefined, undefined, [cel]);
  assert.equal(drawingCanvas.counts.drawImage, 8, "both actor-specific raster and vector layers must be composited into each rendered frame");
  assert.equal(drawingOverlayCreations, 4, "repeated renders must reuse the four cached actor-specific raster/vector layers");
} finally {
  if (previousDocument === undefined) delete global.document;
  else global.document = previousDocument;
}
console.log("Canvas renderer tests passed (VFX cues, environment props, frame drawing composition and overlay cache). ");
