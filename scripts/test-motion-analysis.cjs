const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../lib/motion-analysis.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = { exports: {} };
new Function("require", "module", "exports", js)(require, loaded, loaded.exports);
const { estimateOpticalFlowMotion } = loaded.exports;
const width = 96, height = 54;
const previous = new Uint8ClampedArray(width * height * 4);
const current = new Uint8ClampedArray(width * height * 4);
for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
  const sourceWhite = (x >= 28 && x < 48 && y >= 15 && y < 35) || (x >= 57 && x < 68 && y >= 8 && y < 42);
  const targetWhite = (x >= 30 && x < 50 && y >= 15 && y < 35) || (x >= 59 && x < 70 && y >= 8 && y < 42);
  const a = (y * width + x) * 4;
  previous[a] = previous[a + 1] = previous[a + 2] = sourceWhite ? 245 : 12; previous[a + 3] = 255;
  current[a] = current[a + 1] = current[a + 2] = targetWhite ? 245 : 12; current[a + 3] = 255;
}
const metric = estimateOpticalFlowMotion(previous, current, width, height, 10, 18, 3);
assert.equal(metric.fromFrame, 10);
assert.equal(metric.toFrame, 18);
assert.ok(metric.gridPoints > 0, "textured image regions should be measured");
assert.ok(metric.gridPoints <= 1200, "dense flow summary must stay inside the API sample bound");
assert.ok(metric.dx > 0.3, `rightward motion should produce a positive estimate; got ${metric.dx}`);
assert.ok(metric.magnitude > 0);
assert.ok(metric.confidence >= 0 && metric.confidence <= 1);
const invalid = estimateOpticalFlowMotion(previous, current, 1, 1);
assert.equal(invalid.gridPoints, 0, "invalid image dimensions must fail safely");
const blank = new Uint8ClampedArray(width * height * 4);
const staticMetric = estimateOpticalFlowMotion(blank, blank, width, height);
assert.equal(staticMetric.gridPoints, 0, "flat frames should not produce fabricated motion vectors");
const largeWidth = 192, largeHeight = 108;
const largePrevious = new Uint8ClampedArray(largeWidth * largeHeight * 4);
const largeCurrent = new Uint8ClampedArray(largeWidth * largeHeight * 4);
for (let y = 0; y < largeHeight; y += 1) for (let x = 0; x < largeWidth; x += 1) {
  const a = (y * largeWidth + x) * 4;
  const first = ((x >= 50 && x < 90 && y >= 30 && y < 70) || ((x + y) % 19 < 4));
  const second = ((x >= 53 && x < 93 && y >= 30 && y < 70) || ((x + y - 3) % 19 < 4));
  largePrevious[a] = largePrevious[a + 1] = largePrevious[a + 2] = first ? 238 : 14; largePrevious[a + 3] = 255;
  largeCurrent[a] = largeCurrent[a + 1] = largeCurrent[a + 2] = second ? 238 : 14; largeCurrent[a + 3] = 255;
}
const highResolutionMetric = estimateOpticalFlowMotion(largePrevious, largeCurrent, largeWidth, largeHeight, 20, 28);
assert.ok(highResolutionMetric.gridPoints > 0 && highResolutionMetric.gridPoints <= 1600, "192x108 compatibility analysis must remain within the validated API sample bound");
assert.ok(highResolutionMetric.dx > 0, "the 192x108 flow field should preserve rightward motion direction");
const fastWidth = 640, fastHeight = 360;
const fastPrevious = new Uint8ClampedArray(fastWidth * fastHeight * 4);
const fastCurrent = new Uint8ClampedArray(fastWidth * fastHeight * 4);
const deterministicTexture = (x, y) => {
  let value = (x * 374761393 + y * 668265263) >>> 0;
  value = Math.imul(value ^ (value >>> 13), 1274126177) >>> 0;
  return value >>> 24;
};
for (let y = 0; y < fastHeight; y += 1) for (let x = 0; x < fastWidth; x += 1) {
  const index = (y * fastWidth + x) * 4;
  const first = deterministicTexture(Math.floor(x / 16), Math.floor(y / 16));
  const second = deterministicTexture(Math.floor((x - 16) / 16), Math.floor(y / 16));
  fastPrevious[index] = fastPrevious[index + 1] = fastPrevious[index + 2] = first; fastPrevious[index + 3] = 255;
  fastCurrent[index] = fastCurrent[index + 1] = fastCurrent[index + 2] = second; fastCurrent[index + 3] = 255;
}
const pyramidalMetric = estimateOpticalFlowMotion(fastPrevious, fastCurrent, fastWidth, fastHeight, 30, 36, 16);
assert.ok(pyramidalMetric.gridPoints > 0 && pyramidalMetric.gridPoints <= 1600, "640x360 pyramidal flow must remain within API bounds");
assert.ok(pyramidalMetric.dx > 2, `coarse-to-fine flow must detect a larger rightward translation; got ${pyramidalMetric.dx}`);
assert.ok(pyramidalMetric.magnitude <= 24 && Math.abs(pyramidalMetric.dy) <= 16, "pyramidal flow output must remain bounded");
console.log("Optical-flow tests passed (96x54, 192x108 and 640x360 pyramidal translated textures, confidence bounds, flat frames and invalid input).");
