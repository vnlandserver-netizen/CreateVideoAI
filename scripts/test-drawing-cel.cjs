const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../lib/drawing-cel.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = { exports: {} };
new Function("require", "module", "exports", js)((request) => request === "@/lib/types" ? {} : require(request), loaded, loaded.exports);
const { resolveDrawingStrokesAtFrame, resolveRasterDrawingDataAtFrame, resolveRasterLayersAtFrame, resolveRasterLayerBlendsAtFrame, areDrawingCelsTweenCompatible } = loaded.exports;
const stroke = (id, points, color = "#12BFEA", extra = {}) => ({ id, tool: "pen", color, size: 4, points, ...extra });
const cels = [
  { id: "a", actor: "vector", frame: 0, strokes: [stroke("s1", [{ x: 100, y: 100 }, { x: 200, y: 100 }])] },
  { id: "b", actor: "vector", frame: 10, strokes: [stroke("s2", [{ x: 100, y: 200 }, { x: 150, y: 160 }, { x: 200, y: 200 }], "#FF6847")] },
  { id: "c", actor: "raze", frame: 10, strokes: [stroke("s3", [{ x: 400, y: 200 }, { x: 500, y: 200 }])] }
];
assert.equal(resolveDrawingStrokesAtFrame(cels, "vector", 0)[0].points.length, 2, "exact keyed frame should preserve authored points");
const middle = resolveDrawingStrokesAtFrame(cels, "vector", 5);
assert.equal(middle.length, 1);
assert.equal(middle[0].points.length, 32, "different source point counts must be resampled before interpolation");
assert.ok(Math.abs(middle[0].size - 4) < 0.001);
assert.ok(middle[0].points.some((point) => point.y > 100 && point.y < 200), "in-between should produce intermediate positions");
assert.equal(resolveDrawingStrokesAtFrame(cels, "raze", 5).length, 0, "actor cels must never interpolate across characters");
assert.equal(resolveDrawingStrokesAtFrame(cels, "vector", 11).length, 1, "the most recent cel must hold until the next authored key");
const blankVectorExposure = { id: "blank-vector", actor: "vector", frame: 12, strokes: [] };
assert.equal(resolveDrawingStrokesAtFrame([...cels, blankVectorExposure], "vector", 12).length, 0, "an explicit empty vector cel must blank the previous held drawing");
assert.equal(resolveDrawingStrokesAtFrame([...cels, blankVectorExposure], "vector", 13).length, 0, "a blank vector exposure must remain held until another keyed cel");
const rasterDataUrl = "data:image/png;base64,AAAA";
const rasterCels = [
  { id: "raster-first", actor: "vector", frame: 0, strokes: [], rasterDataUrl },
  { id: "raster-blank", actor: "vector", frame: 7, strokes: [], rasterCleared: true },
  { id: "raster-other-actor", actor: "raze", frame: 7, strokes: [], rasterDataUrl: "data:image/png;base64,BBBB" }
];
assert.equal(resolveRasterDrawingDataAtFrame(rasterCels, "vector", 5), rasterDataUrl, "raster cel should hold up to the next explicit exposure");
assert.equal(resolveRasterDrawingDataAtFrame(rasterCels, "vector", 7), undefined, "explicit blank raster cel must stop the previous image from holding");
assert.equal(resolveRasterDrawingDataAtFrame(rasterCels, "raze", 7), "data:image/png;base64,BBBB", "raster exposure resolution must remain actor-specific");
const bezierA = { id: "bezier-a", actor: "vector", frame: 0, strokes: [stroke("curve-a", [{ x: 100, y: 100 }, { x: 200, y: 100 }], "#12BFEA", { tool: "bezier", curveControls: { control1: { x: 120, y: 40 }, control2: { x: 180, y: 40 } } })] };
const bezierB = { id: "bezier-b", actor: "vector", frame: 10, strokes: [stroke("curve-b", [{ x: 100, y: 200 }, { x: 200, y: 200 }], "#12BFEA", { tool: "bezier", curveControls: { control1: { x: 120, y: 260 }, control2: { x: 180, y: 260 } } })] };
assert.equal(areDrawingCelsTweenCompatible(bezierA, bezierB), true, "Bézier curves with handles should interpolate");
const middleBezier = resolveDrawingStrokesAtFrame([bezierA, bezierB], "vector", 5)[0];
assert.ok(middleBezier.curveControls.control1.y > 40 && middleBezier.curveControls.control1.y < 260, "Bézier handles must interpolate between cels");
const incompatible = [cels[0], { ...cels[1], strokes: [{ ...cels[1].strokes[0], tool: "ellipse" }] }];
assert.equal(areDrawingCelsTweenCompatible(incompatible[0], incompatible[1]), false);
assert.equal(resolveDrawingStrokesAtFrame(incompatible, "vector", 5).length, 1, "unrelated tools/silhouettes should hold the previous drawing instead of morphing");

const layeredRasterCels = [
  { id: "layers-a", actor: "vector", frame: 0, strokes: [], rasterLayers: [
    { id: "ink", name: "Ink", visible: true, opacity: 1, dataUrl: "data:image/png;base64,AAAA" },
    { id: "shade", name: "Shading", visible: true, opacity: 0.4, dataUrl: "data:image/png;base64,BBBB" }
  ] },
  { id: "layers-b", actor: "vector", frame: 10, strokes: [], rasterLayers: [
    { id: "ink", name: "Ink", visible: true, opacity: 0.8, dataUrl: "data:image/png;base64,CCCC" },
    { id: "shade", name: "Shading", visible: false, opacity: 0.4, dataUrl: "data:image/png;base64,BBBB" },
    { id: "glow", name: "Glow", visible: true, opacity: 0.6, dataUrl: "data:image/png;base64,DDDD" }
  ] }
];
const layerMix = resolveRasterLayerBlendsAtFrame(layeredRasterCels, "vector", 5);
assert.equal(layerMix.length, 3, "layered raster tween should preserve all layer IDs across the transition");
assert.equal(layerMix.find((layer) => layer.id === "ink").mix, 0.5, "layered cel transition should interpolate alpha at the half frame");
assert.ok(Math.abs(layerMix.find((layer) => layer.id === "glow").opacity - 0.3) < 0.001, "new raster layers should fade in during a tween");
assert.ok(Math.abs(layerMix.find((layer) => layer.id === "shade").opacity - 0.2) < 0.001, "hidden raster layers should fade out during a tween");
assert.equal(resolveRasterLayersAtFrame(layeredRasterCels, "vector", 0).length, 2, "raster paint stack should resolve at the keyed frame");
assert.equal(resolveRasterLayersAtFrame(layeredRasterCels, "vector", 12).length, 3, "raster paint stack should hold after the final key");
const pressureTween = resolveDrawingStrokesAtFrame([
  { id: "pressure-a", actor: "vector", frame: 0, strokes: [stroke("p-a", [{ x: 0, y: 0, pressure: 0.2 }, { x: 100, y: 0, pressure: 0.4 }])] },
  { id: "pressure-b", actor: "vector", frame: 10, strokes: [stroke("p-b", [{ x: 0, y: 100, pressure: 0.8 }, { x: 100, y: 100, pressure: 1 }])] }
], "vector", 5)[0];
assert.ok(pressureTween.points.every((point) => Number.isFinite(point.pressure) && point.pressure >= 0.2 && point.pressure <= 1), "stylus pressure should interpolate without becoming invalid");

console.log("Drawing-cel tests passed (actor isolation, explicit blank exposures, raster layer stack/tween, pressure interpolation, exact keys, arc-length resampling, in-between and incompatible drawing protection).");
