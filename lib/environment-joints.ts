import type { EnvironmentJoint, EnvironmentJointType, EnvironmentProp } from "@/lib/types";

type JointBindingChange = Partial<Pick<EnvironmentJoint, "type" | "bodyA" | "bodyB">>;

function centerOf(prop: EnvironmentProp) {
  return { x: prop.x + prop.width / 2, y: prop.y + prop.height / 2 };
}

/**
 * Rebind a joint without introducing an initial positional impulse.
 * Distance/spring joints connect body centers and capture their current spacing.
 * Revolute/weld joints connect a shared world-space midpoint using local anchors.
 */
export function reconfigureEnvironmentJoint(
  joint: EnvironmentJoint,
  props: readonly EnvironmentProp[],
  change: JointBindingChange = {}
): EnvironmentJoint {
  const next: EnvironmentJoint = { ...joint, ...change };
  const a = props.find((prop) => prop.id === next.bodyA);
  const b = props.find((prop) => prop.id === next.bodyB);
  if (!a || !b || a.id === b.id) return next;

  const centerA = centerOf(a);
  const centerB = centerOf(b);
  const distance = Math.min(1600, Math.hypot(centerB.x - centerA.x, centerB.y - centerA.y));

  if (next.type === "revolute" || next.type === "weld") {
    const midpoint = { x: (centerA.x + centerB.x) / 2, y: (centerA.y + centerB.y) / 2 };
    return {
      ...next,
      anchorA: { x: midpoint.x - centerA.x, y: midpoint.y - centerA.y },
      anchorB: { x: midpoint.x - centerB.x, y: midpoint.y - centerB.y },
      restLength: 0,
      ...(next.type === "weld" ? { referenceAngle: Number.isFinite(next.referenceAngle) ? next.referenceAngle : 0 } : {})
    };
  }

  return {
    ...next,
    anchorA: { x: 0, y: 0 },
    anchorB: { x: 0, y: 0 },
    restLength: distance
  };
}

export function createEnvironmentJoint(
  id: string,
  type: EnvironmentJointType,
  bodyA: EnvironmentProp,
  bodyB: EnvironmentProp
): EnvironmentJoint {
  const seed: EnvironmentJoint = {
    id,
    type,
    bodyA: bodyA.id,
    bodyB: bodyB.id,
    anchorA: { x: 0, y: 0 },
    anchorB: { x: 0, y: 0 },
    restLength: 0,
    stiffness: type === "spring" ? 0.32 : 0.82,
    damping: type === "spring" ? 0.56 : 0.35,
    ...(type === "weld" ? { referenceAngle: 0 } : {})
  };
  return reconfigureEnvironmentJoint(seed, [bodyA, bodyB]);
}
