const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "lib/beat-timeline.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
}).outputText;
const loadedModule = { exports: {} };
new Function("require", "module", "exports", compiled)((name) => {
  if (name === "@/lib/types") return {};
  return require(name);
}, loadedModule, loadedModule.exports);
const { findAvailableBeatSlot, updateBeatTiming } = loadedModule.exports;

const beat = (id, startFrame, endFrame) => ({
  id, startFrame, endFrame, actor: "vector", action: "Punch", move: "dash", target: "raze", effect: "flash", impact: 3
});
const beats = [beat("a", 0, 24), beat("b", 48, 72), beat("c", 96, 120)];
assert.deepEqual(findAvailableBeatSlot(beats, 144, 30, 18, 8), { startFrame: 30, endFrame: 48 }, "finds the requested gap");
assert.deepEqual(findAvailableBeatSlot(beats, 144, 60, 18, 8), { startFrame: 72, endFrame: 90 }, "moves to the next free gap");
const beatsWithTail = [...beats, beat("tail", 120, 144)];
assert.deepEqual(findAvailableBeatSlot(beatsWithTail, 144, 130, 18, 8), { startFrame: 24, endFrame: 42 }, "wraps to the earliest available gap");
assert.equal(findAvailableBeatSlot([beat("full", 0, 120)], 120, 90, 18, 8), null, "returns null when no usable gap exists");
assert.equal(findAvailableBeatSlot(beats, 144, 30, Number.POSITIVE_INFINITY, 8), null, "rejects non-finite preferred slot lengths");
assert.equal(findAvailableBeatSlot(beats, 144, 30, 18, Number.NaN), null, "rejects non-finite minimum slot lengths");

const shifted = updateBeatTiming(beats, "b", { startFrame: 26 }, 144);
assert.equal(shifted.ok, true);
assert.equal(shifted.beat.startFrame, 26);
assert.equal(shifted.beat.endFrame, 50, "moving start preserves original beat duration");
assert.equal(updateBeatTiming(beats, "b", { startFrame: 18 }, 144).reason, "overlap", "rejects overlap with previous beat");
assert.equal(updateBeatTiming(beats, "b", { endFrame: 110 }, 144).reason, "overlap", "rejects overlap with next beat");
assert.equal(updateBeatTiming(beats, "missing", { startFrame: 0 }, 144).reason, "missing-beat");
assert.equal(updateBeatTiming(beats, "b", { startFrame: Number.POSITIVE_INFINITY }, 144).reason, "invalid-range", "rejects infinite start frames instead of silently clamping them");
assert.equal(updateBeatTiming(beats, "b", { endFrame: Number.NaN }, 144).reason, "invalid-range", "rejects NaN end frames");
assert.equal(updateBeatTiming(beats, "b", { startFrame: 999 }, 144).beat.endFrame, 144, "clamps finite values to scene range");
console.log("Beat timeline tests passed (free-slot allocation, wraparound, duration preservation, overlap rejection and bounds).");
