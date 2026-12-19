const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../lib/environment-motion.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = { exports: {} };
vm.runInNewContext(js, { module: loaded, exports: loaded.exports, Number }, { filename: "environment-motion.ts" });
const { getPropActionDirection } = loaded.exports;

assert.equal(getPropActionDirection(200, 400), 1, "a prop to the actor's right must move right when pushed/thrown");
assert.equal(getPropActionDirection(700, 400), -1, "a prop to the actor's left must move left when pushed/thrown");
assert.equal(getPropActionDirection(400, 400), 1, "equal centers use a deterministic rightward fallback");
assert.equal(getPropActionDirection(Number.NaN, 400), 1, "invalid coordinates must use a safe deterministic fallback");
assert.equal(getPropActionDirection(200, Number.POSITIVE_INFINITY), 1, "invalid prop coordinates must use a safe deterministic fallback");

console.log("Environment motion tests passed (actor-relative push/throw direction and invalid-coordinate fallback).");
