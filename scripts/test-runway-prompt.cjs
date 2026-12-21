const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "lib/runway-prompt.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS }
}).outputText;
const testModule = { exports: {} };
new Function("module", "exports", compiled)(testModule, testModule.exports);
const { buildRunwayPrompt, RUNWAY_PROMPT_MAX_LENGTH } = testModule.exports;

const short = buildRunwayPrompt("A fighter dodges, then counters.", "Warehouse at night.");
assert.ok(short.includes("A fighter dodges, then counters."));
assert.ok(short.includes("Scene continuity brief: Warehouse at night."));
assert.ok(short.length <= RUNWAY_PROMPT_MAX_LENGTH);

const longUser = "U".repeat(950);
const longContextResult = buildRunwayPrompt(longUser, "A detailed scene context that should be truncated.");
assert.ok(longContextResult.length <= 1000, "combined prompt and scene context must respect provider limit");
assert.ok(longContextResult.startsWith(longUser), "the user-authored prompt must be prioritized over scene context");
assert.ok(longContextResult.length > longUser.length, "some scene context should remain when space is available");

const hugeUser = buildRunwayPrompt("P".repeat(1600), "Context");
assert.equal(hugeUser.length, 1000, "direct helper callers must also be bounded");
assert.ok(hugeUser.startsWith("P".repeat(1000)));

const emojiBoundary = buildRunwayPrompt("A".repeat(999) + "😀", "context");
assert.ok(emojiBoundary.length <= 1000);
const finalCodeUnit = emojiBoundary.charCodeAt(emojiBoundary.length - 1);
assert.ok(!(finalCodeUnit >= 0xd800 && finalCodeUnit <= 0xdbff), "truncation must not leave an unmatched high surrogate");

const route = fs.readFileSync(path.join(root, "app/api/media/video/route.ts"), "utf8");
assert.match(route, /prompt:\s*z\.string\(\)\.trim\(\)\.min\(8\)\.max\(1000\)/, "server must enforce the same 1000 UTF-16 code-unit provider limit");
const panel = fs.readFileSync(path.join(root, "components/media-generation-panel.tsx"), "utf8");
assert.match(panel, /prompt:\s*buildRunwayPrompt\(videoPrompt, sceneContext\)/, "client must bound the combined user prompt and scene context");
assert.match(panel, /maxLength=\{RUNWAY_PROMPT_MAX_LENGTH\}/, "UI must prevent oversized user prompt entry");

console.log("Runway prompt tests passed (1000 UTF-16 limit, context budgeting, and surrogate-safe truncation).");
