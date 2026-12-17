const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const route = fs.readFileSync(path.join(root, "app/api/generate/route.ts"), "utf8");
const timeoutMatch = route.match(/const GROQ_TIMEOUT_MS = (\d+)_000;/);
const durationMatch = route.match(/export const maxDuration = (\d+);/);

assert.ok(timeoutMatch, "Generation route must declare a bounded Groq timeout.");
assert.ok(durationMatch, "Generation route must export the Vercel maxDuration route config.");
const groqTimeoutSeconds = Number(timeoutMatch[1]);
const functionMaxSeconds = Number(durationMatch[1]);
assert.ok(Number.isInteger(groqTimeoutSeconds) && groqTimeoutSeconds > 0, "Groq timeout must be positive.");
assert.ok(Number.isInteger(functionMaxSeconds) && functionMaxSeconds >= 1 && functionMaxSeconds <= 60, "Vercel Hobby-compatible maxDuration must be between 1 and 60 seconds.");
assert.ok(groqTimeoutSeconds < functionMaxSeconds, "Vercel function duration must exceed the upstream Groq timeout to leave response/cleanup headroom.");

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
assert.match(pkg.engines?.node ?? "", />=20\.9\.0/, "Node.js engine requirement must match the Next.js baseline.");
console.log(`Deployment config passed: Groq timeout ${groqTimeoutSeconds}s < Vercel maxDuration ${functionMaxSeconds}s.`);
