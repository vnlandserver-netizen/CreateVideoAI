const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const vm = require("node:vm");

const sourcePath = path.join(__dirname, "..", "lib", "sprite-sheet.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS }
}).outputText;
const mod = { exports: {} };
const sandbox = { exports: mod.exports, module: mod };
vm.runInNewContext(js, sandbox, { filename: sourcePath });
const { getSpriteCellRect } = mod.exports;

assert.equal(typeof getSpriteCellRect, "function");

// Non-divisible dimensions: 10x7 split into 3x2 must cover every source pixel.
const rects = [];
for (let row = 0; row < 2; row += 1) {
  for (let column = 0; column < 3; column += 1) {
    rects.push(getSpriteCellRect(10, 7, 2, 3, row * 3 + column));
  }
}
assert.deepEqual(rects.map(({ sx, sy, sw, sh }) => [sx, sy, sw, sh]), [
  [0, 0, 3, 3], [3, 0, 3, 3], [6, 0, 4, 3],
  [0, 3, 3, 4], [3, 3, 3, 4], [6, 3, 4, 4]
]);

// Every source pixel belongs to exactly one cell (no gaps / overlaps).
const coverage = Array.from({ length: 7 }, () => Array(10).fill(0));
for (const rect of rects) {
  for (let y = rect.sy; y < rect.sy + rect.sh; y += 1) {
    for (let x = rect.sx; x < rect.sx + rect.sw; x += 1) coverage[y][x] += 1;
  }
}
assert(coverage.flat().every((count) => count === 1), "grid must cover every pixel exactly once");

assert.throws(() => getSpriteCellRect(10, 10, 4, 4, 16), /outside the grid/);
assert.throws(() => getSpriteCellRect(2, 2, 4, 4, 0), /too small/);
assert.throws(() => getSpriteCellRect(100, 100, 32, 32, 0), /256 cells/);
assert.throws(() => getSpriteCellRect(Number.NaN, 10, 1, 1, 0), /dimensions/);
assert.throws(() => getSpriteCellRect(10, 10, 1.5, 2, 0), /rows\/columns/);
console.log("Sprite sheet tests passed (pixel coverage, remainder distribution, invalid grid guards).");
