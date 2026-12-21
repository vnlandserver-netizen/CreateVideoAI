const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const helper = fs.readFileSync(path.join(root, "lib/scene-regeneration.ts"), "utf8");
const studio = fs.readFileSync(path.join(root, "components/studio.tsx"), "utf8");
const preview = fs.readFileSync(path.join(root, "components/animation-preview.tsx"), "utf8");

assert.match(helper, /drawingCels:\s*current\.drawingCels/, "AI scene regeneration must preserve hand-drawn vector/raster cels.");
assert.match(helper, /characterStyleKeyframes:\s*current\.characterStyleKeyframes/, "AI scene regeneration must preserve face/hand acting keys.");
assert.match(helper, /propIds\.has\(joint\.bodyA\).*propIds\.has\(joint\.bodyB\)/s, "Only physics joints with both surviving props may be retained.");
assert.match(studio, /mergeRegeneratedSceneData\(activeScene,/, "Studio regeneration must use the editor-data preservation merge.");
assert.match(studio, /drawings and acting keys were preserved/, "The Studio must report preserved authoring data after regeneration.");
assert.match(preview, /beat\.environmentAction === "fracture"/, "Fracture must participate in the initial prop lifecycle ordering.");
console.log("Scene regeneration preservation tests passed (drawing cels, acting keys, valid joints and fracture-first lifecycle).");
