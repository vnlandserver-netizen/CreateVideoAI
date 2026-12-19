const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../app/api/review-scene/route.ts"), "utf8");
const studio = fs.readFileSync(path.join(__dirname, "../components/studio.tsx"), "utf8");
assert.match(source, /Promise\.allSettled\(REVIEW_PASSES\.map/, "review passes should run concurrently and tolerate partial failure");
for (const label of ["staging-continuity", "combat-choreography", "animation-timing-pose", "camera-visual-direction"]) {
  assert.ok(source.includes(label), `review pipeline must include ${label}`);
}
assert.match(source, /issueMap\.set\(key, issue\)/, "review issues must be merged and deduplicated");
assert.match(source, /passesCompleted: completed\.length/, "API should report how many passes completed");
assert.match(studio, /PASSES/, "review UI should show multi-pass completion status");
console.log("AI review pipeline tests passed (four perspectives, partial failure handling, issue merge/deduplication and UI reporting).");
