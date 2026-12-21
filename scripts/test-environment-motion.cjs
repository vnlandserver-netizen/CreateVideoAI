const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../lib/environment-motion.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = { exports: {} };
vm.runInNewContext(js, { module: loaded, exports: loaded.exports, Number }, { filename: "environment-motion.ts" });
const { getPropActionDirection, evaluatePropMotion } = loaded.exports;

assert.equal(getPropActionDirection(200, 400), 1, "a prop to the actor's right must move right when pushed/thrown");
assert.equal(getPropActionDirection(700, 400), -1, "a prop to the actor's left must move left when pushed/thrown");
assert.equal(getPropActionDirection(400, 400), 1, "equal centers use a deterministic rightward fallback");
assert.equal(getPropActionDirection(Number.NaN, 400), 1, "invalid coordinates must use a safe deterministic fallback");
assert.equal(getPropActionDirection(200, Number.POSITIVE_INFINITY), 1, "invalid prop coordinates must use a safe deterministic fallback");

const thrownEarly = evaluatePropMotion("throw", 8, 1, 400, 250, 40, 40, 4, 416);
const thrownLate = evaluatePropMotion("throw", 55, 1, 400, 250, 40, 40, 4, 416);
assert.ok(thrownEarly.x > 400 && thrownLate.x > thrownEarly.x, "thrown props must travel horizontally away from the actor");
assert.ok(thrownEarly.y < 250, "thrown props must initially rise under a ballistic launch velocity");
assert.ok(thrownLate.y > thrownEarly.y, "gravity must pull a thrown prop back down after launch");
const thrownSettled = evaluatePropMotion("throw", 220, 1, 400, 250, 40, 40, 4, 416);
const thrownLong = evaluatePropMotion("throw", 520, 1, 400, 250, 40, 40, 4, 416);
assert.ok(thrownLong.x >= thrownSettled.x && thrownLong.x - thrownSettled.x < 3, "drag must settle a thrown prop at its displaced position, never pull it back to its origin");
assert.ok(Number.isFinite(thrownLate.rotation) && thrownLate.opacity >= 0 && thrownLate.opacity <= 1, "thrown prop state must remain finite and bounded");
const pushEarly = evaluatePropMotion("push", 12, 1, 400, 350, 40, 40, 3, 416);
const pushLate = evaluatePropMotion("push", 80, 1, 400, 350, 40, 40, 3, 416);
assert.ok(pushLate.x >= pushEarly.x && pushLate.x <= 518, "pushed props must ease outward and settle without snapping back");
const bounceEarly = evaluatePropMotion("bounce", 2, -1, 400, 350, 40, 40, 3, 416);
const bounceLate = evaluatePropMotion("bounce", 70, -1, 400, 350, 40, 40, 3, 416);
assert.ok(bounceEarly.y < 350 && Math.abs(bounceLate.y - 350) < Math.abs(bounceEarly.y - 350), "bounces must decay toward rest");

const invalidDirection = evaluatePropMotion("push", 20, 0, 100, 200, 40, 40, 3);
assert.ok(Number.isFinite(invalidDirection.x) && invalidDirection.x > 100, "an invalid direction value must safely default to a positive direction");

console.log("Environment motion tests passed (direction, bounded ballistic throw, frictional push and damped bounce).");
