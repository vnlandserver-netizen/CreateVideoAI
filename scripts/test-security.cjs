const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "lib/security.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
}).outputText;
const loadedModule = { exports: {} };
new Function("require", "module", "exports", compiled)(require, loadedModule, loadedModule.exports);
const { isAccessCodeConfigured, isGroqApiKeyConfigured } = loadedModule.exports;
assert.equal(isAccessCodeConfigured(undefined), false);
assert.equal(isAccessCodeConfigured("short"), false);
assert.equal(isAccessCodeConfigured("replace_with_at_least_16_random_characters"), false);
assert.equal(isAccessCodeConfigured("your_private_access_code"), false);
assert.equal(isAccessCodeConfigured("use_a_long_random_secret_here"), false);
assert.equal(isAccessCodeConfigured("change_me_to_a_random_secret"), false);
assert.equal(isAccessCodeConfigured("demo_access_code_123456789"), false);
assert.equal(isAccessCodeConfigured("  0123456789abcdef"), false);
assert.equal(isAccessCodeConfigured("0123456789abcdef"), true);
assert.equal(isAccessCodeConfigured("0123456789abcdef0123456789abcdef"), true);
assert.equal(isAccessCodeConfigured("x".repeat(512)), true, "512-character access codes are supported by the request-header guard");
assert.equal(isAccessCodeConfigured("x".repeat(513)), false, "unusable oversized access codes must be rejected during configuration validation");
assert.equal(isGroqApiKeyConfigured(undefined), false);
assert.equal(isGroqApiKeyConfigured("   "), false);
assert.equal(isGroqApiKeyConfigured("gsk_replace_this_with_your_key"), false);
assert.equal(isGroqApiKeyConfigured("gsk_your_real_key_here"), false);
assert.equal(isGroqApiKeyConfigured("gsk_example_api_key_here"), false);
const validTestKey = "gsk_" + "0123456789abcdef0123456789abcdef";
assert.equal(isGroqApiKeyConfigured(validTestKey), true);
console.log("Security config tests passed (minimum length, access-code and Groq-key placeholder rejection, plus whitespace validation).");
