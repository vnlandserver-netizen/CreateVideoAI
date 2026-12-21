const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "lib/security.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
}).outputText;
const loadedModule = { exports: {} };
new Function("require", "module", "exports", compiled)(require, loadedModule, loadedModule.exports);
const { isGroqApiKeyConfigured, isMediaApiKeyConfigured } = loadedModule.exports;
assert.equal(isGroqApiKeyConfigured(undefined), false);
assert.equal(isGroqApiKeyConfigured("   "), false);
assert.equal(isGroqApiKeyConfigured("gsk_replace_this_with_your_key"), false);
assert.equal(isGroqApiKeyConfigured("gsk_your_real_key_here"), false);
assert.equal(isGroqApiKeyConfigured("gsk_example_api_key_here"), false);
const validTestKey = "gsk_" + "0123456789abcdef0123456789abcdef";
assert.equal(isGroqApiKeyConfigured(validTestKey), true);
assert.equal(isMediaApiKeyConfigured("   "), false);
assert.equal(isMediaApiKeyConfigured("sk-your-openrouter-key"), false);
assert.equal(isMediaApiKeyConfigured("replace_with_key"), false);
assert.equal(isMediaApiKeyConfigured("x".repeat(1025)), false);
assert.equal(isMediaApiKeyConfigured("or-test-realistic-token-123"), true);
const studio = fs.readFileSync(path.join(root, "components/studio.tsx"), "utf8");
assert.match(studio, /const groqConfigured = isGroqApiKeyConfigured\(groqApiKey\)/, "the UI must not show a placeholder API key as connected");
assert.match(studio, /if \(nextKey && !isGroqApiKeyConfigured\(nextKey\)\)/, "the save action must reject placeholder keys before reporting success");
console.log("Personal API key validation tests passed (empty and placeholder values are rejected).");
