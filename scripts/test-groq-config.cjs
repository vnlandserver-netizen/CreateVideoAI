const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "lib/groq-config.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
}).outputText;
const loadedModule = { exports: {} };
new Function("require", "module", "exports", compiled)(require, loadedModule, loadedModule.exports);
const { DEFAULT_GROQ_MODEL, GROQ_MODELS, isGroqModel, resolveGroqModel, supportsStrictStructuredOutputs } = loadedModule.exports;

assert.equal(DEFAULT_GROQ_MODEL, "openai/gpt-oss-20b");
assert.equal(resolveGroqModel(undefined, "qwen/qwen3.8-27b"), "qwen/qwen3.8-27b");
assert.equal(resolveGroqModel("not-a-model", "openai/gpt-oss-120b"), "openai/gpt-oss-120b");
assert.equal(resolveGroqModel("not-a-model", "also-not-a-model"), DEFAULT_GROQ_MODEL);
for (const model of GROQ_MODELS) {
  assert.equal(isGroqModel(model), true);
  assert.equal(supportsStrictStructuredOutputs(model), true, `${model} must use strict Structured Outputs`);
}
assert.equal(isGroqModel("unknown/model"), false);
console.log("Groq config tests passed (allowlist, fallback selection and current strict Structured Outputs support).");
