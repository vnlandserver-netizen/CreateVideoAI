const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadTs(relativePath) {
  const source = fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", js)(require, loaded, loaded.exports);
  return loaded.exports;
}

const { createEnvironmentJoint, reconfigureEnvironmentJoint } = loadTs("lib/environment-joints.ts");
const { solveRigidBodyJoints } = loadTs("lib/environment-motion.ts");
const props = [
  { id: "a", type: "crate", x: 10, y: 20, width: 20, height: 20, color: "#f00" },
  { id: "b", type: "block", x: 110, y: 20, width: 20, height: 20, color: "#0f0" },
  { id: "c", type: "panel", x: 10, y: 120, width: 20, height: 20, color: "#00f" }
];
const bodies = props.map((prop) => ({
  id: prop.id,
  x: prop.x,
  y: prop.y,
  width: prop.width,
  height: prop.height,
  velocityX: 0,
  velocityY: 0,
  rotation: 0,
  mass: 1
}));

const distanceJoint = createEnvironmentJoint("distance-1", "distance", props[0], props[1]);
assert.deepEqual(distanceJoint.anchorA, { x: 0, y: 0 }, "distance joint A anchor should use the body center");
assert.deepEqual(distanceJoint.anchorB, { x: 0, y: 0 }, "distance joint B anchor should use the body center");
assert.equal(distanceJoint.restLength, 100, "distance joint should capture the current center spacing");
const unchanged = solveRigidBodyJoints(bodies, [distanceJoint], 8);
for (let index = 0; index < bodies.length; index += 1) {
  assert.ok(Math.abs(unchanged[index].x - bodies[index].x) < 0.001, "new distance joint must not move a body at creation");
  assert.ok(Math.abs(unchanged[index].y - bodies[index].y) < 0.001, "new distance joint must not move a body at creation");
}

const springJoint = createEnvironmentJoint("spring-1", "spring", props[0], props[1]);
assert.equal(springJoint.restLength, 100, "spring joint should capture the current center spacing");
assert.ok(springJoint.stiffness > 0 && springJoint.stiffness < 1, "spring joint should use a compliant stiffness");

for (const type of ["revolute", "weld"]) {
  const joint = createEnvironmentJoint(`${type}-1`, type, props[0], props[1]);
  const centerA = { x: props[0].x + props[0].width / 2, y: props[0].y + props[0].height / 2 };
  const centerB = { x: props[1].x + props[1].width / 2, y: props[1].y + props[1].height / 2 };
  const worldA = { x: centerA.x + joint.anchorA.x, y: centerA.y + joint.anchorA.y };
  const worldB = { x: centerB.x + joint.anchorB.x, y: centerB.y + joint.anchorB.y };
  assert.ok(Math.hypot(worldA.x - worldB.x, worldA.y - worldB.y) < 0.001, `${type} anchors must coincide at creation`);
  assert.equal(joint.restLength, 0, `${type} uses coincident anchors rather than a center-distance constraint`);
}

const hingeReconfigured = reconfigureEnvironmentJoint(distanceJoint, props, { type: "revolute" });
assert.equal(hingeReconfigured.type, "revolute");
assert.equal(hingeReconfigured.restLength, 0, "changing distance to hinge must reset rest length");
const rebound = reconfigureEnvironmentJoint(distanceJoint, props, { bodyB: "c" });
assert.equal(rebound.bodyB, "c");
assert.equal(rebound.restLength, 100, "rebound distance joint must capture the new body spacing");
const reboundHinge = reconfigureEnvironmentJoint(hingeReconfigured, props, { bodyB: "c" });
const cCenter = { x: props[2].x + props[2].width / 2, y: props[2].y + props[2].height / 2 };
const aCenter = { x: props[0].x + props[0].width / 2, y: props[0].y + props[0].height / 2 };
const reboundWorldA = { x: aCenter.x + reboundHinge.anchorA.x, y: aCenter.y + reboundHinge.anchorA.y };
const reboundWorldB = { x: cCenter.x + reboundHinge.anchorB.x, y: cCenter.y + reboundHinge.anchorB.y };
assert.ok(Math.hypot(reboundWorldA.x - reboundWorldB.x, reboundWorldA.y - reboundWorldB.y) < 0.001, "changing a hinge body must recapture a shared world anchor");

const distantProps = [
  { id: "far-a", type: "crate", x: -100, y: -100, width: 16, height: 12, color: "#f00" },
  { id: "far-b", type: "block", x: 1060, y: 600, width: 360, height: 260, color: "#0f0" }
];
const distantJoint = createEnvironmentJoint("distance-far", "distance", distantProps[0], distantProps[1]);
const expectedFarDistance = Math.hypot(1332, 824);
assert.ok(Math.abs(distantJoint.restLength - expectedFarDistance) < 0.001, "joint creation must preserve the full valid scene spacing instead of clamping at 600px");
const distantHinge = createEnvironmentJoint("hinge-far", "revolute", distantProps[0], distantProps[1]);
assert.ok(Math.abs(distantHinge.anchorA.x) <= 700 && Math.abs(distantHinge.anchorA.y) <= 700, "far hinge anchor A must remain within validated local-anchor bounds");
assert.ok(Math.abs(distantHinge.anchorB.x) <= 700 && Math.abs(distantHinge.anchorB.y) <= 700, "far hinge anchor B must remain within validated local-anchor bounds");
const distantBodies = distantProps.map((prop) => ({ id: prop.id, x: prop.x, y: prop.y, width: prop.width, height: prop.height, velocityX: 0, velocityY: 0, mass: 1 }));
const distantSolved = solveRigidBodyJoints(distantBodies, [distantJoint], 8);
assert.ok(distantSolved.every((body, index) => Math.abs(body.x - distantBodies[index].x) < 0.001), "far distance joint must not move bodies at creation");

const studio = fs.readFileSync(path.join(__dirname, "../components/studio.tsx"), "utf8");
assert.ok(studio.includes("createEnvironmentJoint(id, \"distance\", props[0], props[1])"), "Studio joint creation must use the joint factory");
assert.ok((studio.match(/reconfigureEnvironmentJoint\(item, props, \{ (?:type|bodyA|bodyB):/g) ?? []).length >= 3, "Studio type and body selectors must recapture joint geometry");

console.log("Environment joint editor tests passed (stable creation, captured rest spacing, hinge anchors, spring settings, body rebinding and Studio integration).");
