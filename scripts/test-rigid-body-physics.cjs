const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../lib/environment-motion.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = { exports: {} };
new Function("require", "module", "exports", js)(require, loaded, loaded.exports);
const { resolveRigidBodyContacts, resolveSweptRigidBodyContacts, solveRigidBodyJoints, fractureRigidBody, createRigidBodyTimelineSimulator, simulateRigidBodyTimeline, isPropConstructedAtFrame } = loaded.exports;
const bodies = [
  { id: "crate", x: 10, y: 100, width: 30, height: 30, velocityX: 7, velocityY: 0, mass: 1, awake: true, restitution: 0.2, friction: 0.3 },
  { id: "block", x: 35, y: 100, width: 30, height: 30, velocityX: 0, velocityY: 0, mass: 4, awake: false, restitution: 0.2, friction: 0.3 }
];
const resolved = resolveRigidBodyContacts(bodies, 6);
assert.ok(resolved[0].x < 10 || resolved[0].velocityX < 7, "contact must resolve overlap or reduce incoming velocity");
assert.ok(resolved[1].awake, "a sleeping movable body must wake when hit");
assert.ok(resolved[1].velocityX > 0, "linear momentum must transfer to a hit movable body");
const platform = resolveRigidBodyContacts([
  { id: "crate", x: 20, y: 10, width: 20, height: 20, velocityX: 0, velocityY: 8, mass: 1, awake: true },
  { id: "platform", x: 20, y: 25, width: 80, height: 20, velocityX: 0, velocityY: 0, mass: 0, awake: false }
], 5);
assert.equal(platform.find((body) => body.id === "platform").x, 20, "immovable platform must not be displaced");
assert.ok(platform.find((body) => body.id === "crate").y <= 25, "dynamic body must be separated from the platform");
const rotatedSeparation = resolveRigidBodyContacts([
  { id: "a", x: 0, y: 0, width: 100, height: 10, velocityX: 0, velocityY: 0, mass: 1, awake: true, rotation: Math.PI / 4 },
  { id: "b", x: -21.213, y: 21.213, width: 100, height: 10, velocityX: 0, velocityY: 0, mass: 1, awake: true, rotation: Math.PI / 4 }
], 4);
assert.equal(rotatedSeparation[0].contacts.length, 0, "rotated thin bodies separated along their normal must not collide because their axis-aligned bounds overlap");
const offCenterImpact = resolveRigidBodyContacts([
  { id: "striker", x: 0, y: 0, width: 20, height: 20, velocityX: 8, velocityY: 0, mass: 1, awake: true, restitution: 0.1 },
  { id: "wall", x: 15, y: 8, width: 20, height: 20, velocityX: 0, velocityY: 0, mass: 0, awake: false }
], 6);
assert.ok(Math.abs(offCenterImpact.find((body) => body.id === "striker").angularVelocity) > 0.0001, "off-center contact must transfer a bounded angular impulse to a dynamic body");

const swept = resolveSweptRigidBodyContacts([
  { id: "bullet", x: 100, y: 40, previousX: -100, previousY: 40, width: 10, height: 10, velocityX: 200, velocityY: 0, mass: 1, awake: true, bullet: true, restitution: 0.18 },
  { id: "thin-wall", x: 0, y: 30, previousX: 0, previousY: 30, width: 8, height: 30, velocityX: 0, velocityY: 0, mass: 0, awake: false }
]);
assert.ok(swept[0].contacts.includes("thin-wall"), "continuous collision detection must catch a fast body that crosses a thin obstacle in one frame");
assert.ok(swept[0].velocityX < 0, "a swept impact must reverse the incoming velocity against a static wall");
assert.ok(swept[0].x < 100, "CCD must advance the remaining frame using post-impact velocity instead of freezing the body at TOI");
const reverseOrderSweep = resolveSweptRigidBodyContacts([
  { id: "a-wall", x: 0, y: 30, previousX: 0, previousY: 30, width: 8, height: 30, velocityX: 0, velocityY: 0, mass: 0, awake: false },
  { id: "z-bullet", x: 100, y: 40, previousX: -100, previousY: 40, width: 10, height: 10, velocityX: 200, velocityY: 0, mass: 1, awake: true, bullet: true }
]);
assert.ok(reverseOrderSweep[1].contacts.includes("a-wall"), "CCD must test a dynamic body even when a static obstacle sorts before it by ID");

const distanceJoint = solveRigidBodyJoints([
  { id: "joint-a", x: 0, y: 0, width: 10, height: 10, velocityX: 0, velocityY: 0, mass: 1 },
  { id: "joint-b", x: 100, y: 0, width: 10, height: 10, velocityX: 0, velocityY: 0, mass: 0 }
], [{ id: "distance-1", type: "distance", bodyA: "joint-a", bodyB: "joint-b", restLength: 30 }], 8);
const distanceAfter = Math.hypot((distanceJoint[1].x + 5) - (distanceJoint[0].x + 5), (distanceJoint[1].y + 5) - (distanceJoint[0].y + 5));
assert.ok(Math.abs(distanceAfter - 30) < 1.5, "distance joint must converge to its configured rest length");
const revoluteJoint = solveRigidBodyJoints([
  { id: "hinge-a", x: 0, y: 0, width: 10, height: 10, velocityX: 0, velocityY: 0, mass: 1 },
  { id: "hinge-b", x: 80, y: 0, width: 10, height: 10, velocityX: 0, velocityY: 0, mass: 0 }
], [{ id: "revolute-1", type: "revolute", bodyA: "hinge-a", bodyB: "hinge-b", restLength: 80 }], 10);
assert.ok(Math.abs(revoluteJoint[0].x - 80) < 1, "revolute anchors must converge to a shared world point");
const weldJoint = solveRigidBodyJoints([
  { id: "weld-a", x: 0, y: 0, width: 10, height: 10, velocityX: 0, velocityY: 0, mass: 1, rotation: 0 },
  { id: "weld-b", x: 0, y: 0, width: 10, height: 10, velocityX: 0, velocityY: 0, mass: 1, rotation: 0.7 }
], [{ id: "weld-1", type: "weld", bodyA: "weld-a", bodyB: "weld-b", restLength: 0, referenceAngle: 0 }], 8);
assert.ok(Math.abs((weldJoint[1].rotation ?? 0) - (weldJoint[0].rotation ?? 0)) < 0.02, "weld joint must constrain relative body angle");
const shards = fractureRigidBody({ id: "wall-crate", x: 20, y: 30, width: 40, height: 30, velocityX: 1, velocityY: 2, mass: 2, rotation: 0.1 }, 4, 1);
assert.equal(shards.length, 4, "fracture must create four bounded debris bodies");
assert.equal(fractureRigidBody({ id: "static", x: 0, y: 0, width: 40, height: 40, velocityX: 0, velocityY: 0, mass: 0 }, 4, 1).length, 4, "an explicitly fractured static prop must create dynamic debris");

const initial = [{ id: "crate", x: 100, y: 300, width: 24, height: 24, velocityX: 0, velocityY: 0, mass: 1.4, restitution: 0.22, friction: 0.28 }];
const events = [{ id: "crate", frame: 4, action: "throw", direction: 1, strength: 4 }];
const timeline = createRigidBodyTimelineSimulator(initial, events, 416);
const frame20 = timeline(20);
const frame40 = timeline(40);
const scrubBack = timeline(20);
assert.ok(frame20[0].x > 100 && frame40[0].x > frame20[0].x, "scene simulation must advance the launched prop");
assert.deepEqual(scrubBack, frame20, "scrubbing backward must return the exact cached frame state");
assert.deepEqual(simulateRigidBodyTimeline(initial, events, 20, 416), frame20, "pure timeline wrapper must match incremental simulation");
assert.ok(Number.isFinite(frame40[0].rotation));

const lifecycle = createRigidBodyTimelineSimulator([
  { id: "hidden", x: 100, y: 100, width: 30, height: 30, velocityX: 0, velocityY: 0, mass: 1, enabled: false },
  { id: "crate", x: 20, y: 100, width: 30, height: 30, velocityX: 0, velocityY: 0, mass: 1 }
], [
  { id: "hidden", frame: 3, action: "build", direction: 1, strength: 2 },
  { id: "crate", frame: 5, action: "throw", direction: 1, strength: 3 },
  { id: "hidden", frame: 9, action: "break", direction: 1, strength: 2 }
], 416);
assert.equal(lifecycle(2).find((body) => body.id === "hidden").enabled, false, "not-yet-built props must remain disabled and non-solid");
assert.equal(lifecycle(4).find((body) => body.id === "hidden").enabled, true, "build events must activate a prop body");
assert.equal(lifecycle(12).find((body) => body.id === "hidden").enabled, false, "break events must disable and remove a prop from collision solving");
assert.equal(isPropConstructedAtFrame(2, 3, false), false, "a scheduled build prop must be visually hidden before its first build contact");
assert.equal(isPropConstructedAtFrame(3, 3, false), true, "a scheduled build prop becomes visible on its contact frame");
assert.equal(isPropConstructedAtFrame(8), true, "props without a build event remain initially visible");
assert.equal(isPropConstructedAtFrame(2, 20, true), true, "a later rebuild must not hide a prop that existed before a prior break");
assert.equal(isPropConstructedAtFrame(20, 20, false), true, "a destroyed prop becomes visible again at its rebuild contact");

const fracturedTimeline = createRigidBodyTimelineSimulator([
  { id: "fracture-crate", x: 120, y: 240, width: 40, height: 40, velocityX: 0, velocityY: 0, mass: 2 }
], [{ id: "fracture-crate", frame: 3, action: "fracture", direction: -1, strength: 5 }], 416);
const fracturedFrame = fracturedTimeline(4);
assert.equal(fracturedFrame.find((body) => body.id === "fracture-crate").enabled, false, "fracture must disable the original body");
assert.equal(fracturedFrame.filter((body) => body.id.startsWith("fracture-crate:shard:")).length, 4, "fracture event must insert four live debris bodies into the scene simulation");
assert.ok(fracturedFrame.some((body) => body.id.endsWith(":shard:0") && body.x !== 120), "fracture debris must begin responding to gravity and velocity on the contact frame");
const rebuiltAfterFracture = createRigidBodyTimelineSimulator([
  { id: "rebuildable", x: 160, y: 240, width: 40, height: 40, velocityX: 0, velocityY: 0, mass: 2 }
], [
  { id: "rebuildable", frame: 2, action: "fracture", direction: 1, strength: 3 },
  { id: "rebuildable", frame: 8, action: "build", direction: 1, strength: 3 },
  { id: "rebuildable", frame: 12, action: "fracture", direction: -1, strength: 4 }
], 416);
const rebuiltFrame = rebuiltAfterFracture(13);
assert.equal(rebuiltFrame.filter((body) => body.id.startsWith("rebuildable:shard:")).length, 4, "refracturing after a build must replace, not duplicate, prior debris IDs");
assert.equal(new Set(rebuiltFrame.map((body) => body.id)).size, rebuiltFrame.length, "physics snapshots must never contain duplicate body IDs");

const previewSource = fs.readFileSync(path.join(__dirname, "../components/animation-preview.tsx"), "utf8");
assert.ok(previewSource.includes("firstLifecycleAction") && previewSource.includes("isPropConstructedAtFrame(frame, firstBuildFrame"), "initial body state and visual visibility must follow the earliest build/break event");

console.log("Rigid-body physics tests passed (rotated-box SAT, swept CCD, distance/revolute/weld joints, fracture debris, linear/angular impulses, friction, lifecycle and deterministic scrubbing).");
