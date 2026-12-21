const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../lib/character-design.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = { exports: {} };
new Function("require", "module", "exports", js)((request) => request === "@/lib/types" ? {} : {}, loaded, loaded.exports);
const { DEFAULT_CHARACTER_LOOKS, normalizeCharacterLook, evaluateCharacterStyle } = loaded.exports;
const base = normalizeCharacterLook({ accentColor: "#123456", faceStyle: "eyes", handStyle: "open" }, "vector");
const keys = [
  { id: "vector-1", actor: "vector", frame: 12, faceStyle: "angry", handStyle: "fist" },
  { id: "raze-1", actor: "raze", frame: 18, faceStyle: "visor", handStyle: "energy" },
  { id: "vector-2", actor: "vector", frame: 36, faceStyle: "visor", handStyle: "blade" }
];
assert.deepEqual(evaluateCharacterStyle(base, keys, "vector", 0), base, "before first acting key should use base design");
assert.equal(evaluateCharacterStyle(base, keys, "vector", 12).faceStyle, "angry", "acting key should activate at its frame");
assert.equal(evaluateCharacterStyle(base, keys, "vector", 35).handStyle, "fist", "acting key should hold until next key");
assert.equal(evaluateCharacterStyle(base, keys, "vector", 36).handStyle, "blade", "later acting key should replace held style");
assert.equal(evaluateCharacterStyle(base, keys, "raze", 20).faceStyle, "visor", "actor timelines must remain isolated");
assert.equal(evaluateCharacterStyle(base, keys, "raze", 10).faceStyle, "eyes", "other actor keys must not affect the current character");
assert.equal(evaluateCharacterStyle(base, keys, "vector", 10.5).faceStyle, "eyes", "fractional playhead positions should not activate future integer keys");
assert.equal(DEFAULT_CHARACTER_LOOKS.vector.faceStyle, "none");
const malformed = normalizeCharacterLook({ accentColor: "red", faceStyle: "unknown", handStyle: "laser" }, "vector");
assert.deepEqual(malformed, DEFAULT_CHARACTER_LOOKS.vector, "malformed legacy appearance should migrate to safe defaults");
console.log("Character acting-key tests passed (frame activation, hold, replacement, actor isolation and safe legacy defaults).");
