import type { CharacterId, RigPose } from "@/lib/types";
import { derivePhysicsReactionPose } from "@/lib/combat-physics";

export interface PoseDynamics {
  velocityX: number;
  velocityY: number;
  speed: number;
  accelerationX: number;
  accelerationY: number;
  angularVelocity: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const finite = (value: number | undefined, fallback = 0) => typeof value === "number" && Number.isFinite(value) ? value : fallback;

/** Shortest signed angular difference in degrees (-180..180]. */
export function angleDeltaDegrees(from: number, to: number): number {
  const delta = ((to - from + 540) % 360) - 180;
  return delta === -180 && to - from > 0 ? 180 : delta;
}

/** Frame-space motion sample used by secondary animation and motion diagnostics. */
export function samplePoseDynamics(previous: RigPose, current: RigPose, previousPrevious?: RigPose): PoseDynamics {
  const velocityX = finite(current.rootX) - finite(previous.rootX);
  const velocityY = finite(current.rootY) - finite(previous.rootY);
  const previousVelocityX = previousPrevious ? finite(previous.rootX) - finite(previousPrevious.rootX) : velocityX;
  const previousVelocityY = previousPrevious ? finite(previous.rootY) - finite(previousPrevious.rootY) : velocityY;
  return {
    velocityX,
    velocityY,
    speed: Math.hypot(velocityX, velocityY),
    accelerationX: velocityX - previousVelocityX,
    accelerationY: velocityY - previousVelocityY,
    angularVelocity: angleDeltaDegrees(finite(previous.rootRotation), finite(current.rootRotation))
      + angleDeltaDegrees(finite(previous.torsoRotation), finite(current.torsoRotation))
  };
}

/**
 * Add restrained render-only secondary motion. This does not alter the authored
 * rig, IK targets, combat hitboxes or saved keyframes; it only adds visual overlap
 * (head/arm lag) and velocity/impact squash-stretch at draw time.
 */
export function deriveSecondaryMotionPose(
  previousPrevious: RigPose | undefined,
  previous: RigPose | undefined,
  current: RigPose,
  actor: CharacterId,
  impact = 0
): RigPose {
  if (!previous) return { ...current };
  const motion = samplePoseDynamics(previous, current, previousPrevious);
  const facing = current.facing ?? (actor === "vector" ? 1 : -1);
  const speed = clamp(motion.speed / 34, 0, 1);
  const horizontalTravel = clamp(motion.velocityX * facing / 28, -1, 1);
  const verticalTravel = clamp(motion.velocityY / 28, -1, 1);
  const angularLag = clamp(motion.angularVelocity * 0.12, -4.5, 4.5);
  const braking = clamp(-motion.accelerationX * facing / 26, 0, 1);
  const landingPulse = clamp(Math.max(0, motion.accelerationY) / 24, 0, 1);
  const impactPulse = clamp(finite(impact), 0, 1);

  const result: RigPose = { ...current };
  // The head counter-rotates slightly as the torso changes direction; the arms
  // trail the pelvis by a few degrees instead of moving as a perfectly rigid rig.
  result.headRotation = clamp(finite(current.headRotation) - angularLag * 0.62 - horizontalTravel * 1.25 - verticalTravel * 1.1, -180, 180);
  result.neckRotation = clamp(finite(current.neckRotation) - angularLag * 0.3 - horizontalTravel * 0.95 - verticalTravel * 0.7, -90, 90);
  result.spineRotation = clamp(finite(current.spineRotation) - angularLag * 0.36 - horizontalTravel * 0.72, -90, 90);
  result.pelvisRotation = clamp(finite(current.pelvisRotation) + horizontalTravel * 0.32 + braking * 1.2, -90, 90);
  result.leftUpperArm = clamp(finite(current.leftUpperArm) - horizontalTravel * 1.65, -180, 180);
  result.rightUpperArm = clamp(finite(current.rightUpperArm) - horizontalTravel * 1.65, -180, 180);
  result.leftForearm = clamp(finite(current.leftForearm) - horizontalTravel * 0.8, -180, 180);
  result.rightForearm = clamp(finite(current.rightForearm) - horizontalTravel * 0.8, -180, 180);
  // Wrist and ankle pivots add small delayed rotations so the extremities do not
  // stop at exactly the same instant as the torso. Leg segment angles are left
  // untouched here because foot planting/IK owns their contact constraints.
  result.leftWristRotation = clamp(finite(current.leftWristRotation) - horizontalTravel * 2.2 - angularLag * 0.12, -90, 90);
  result.rightWristRotation = clamp(finite(current.rightWristRotation) + horizontalTravel * 2.2 + angularLag * 0.12, -90, 90);
  result.leftAnkleRotation = clamp(finite(current.leftAnkleRotation) - verticalTravel * 1.6 - landingPulse * 2, -45, 45);
  result.rightAnkleRotation = clamp(finite(current.rightAnkleRotation) - verticalTravel * 1.6 - landingPulse * 2, -45, 45);
  result.torsoRotation = clamp(finite(current.torsoRotation) + horizontalTravel * 1.1, -180, 180);

  const baseX = clamp(finite(current.deformX, 1), 0.82, 1.22);
  const baseY = clamp(finite(current.deformY, 1), 0.82, 1.22);
  const stretch = speed * 0.075;
  const impactSquash = impactPulse * 0.085;
  const brakeSquash = braking * 0.035;
  result.deformX = clamp(baseX + stretch - impactSquash + brakeSquash, 0.82, 1.22);
  result.deformY = clamp(baseY - stretch * 0.58 + impactSquash * 0.88 - brakeSquash * 0.5, 0.82, 1.22);
  return result;
}

/** Deterministic two-frame contact envelope; 1 at contact and 0 outside the pulse. */
export function getImpactEnvelope(frame: number, contactFrame: number, radiusFrames = 2): number {
  if (!Number.isFinite(frame) || !Number.isFinite(contactFrame) || !Number.isFinite(radiusFrames) || radiusFrames <= 0) return 0;
  return clamp(1 - Math.abs(frame - contactFrame) / radiusFrames, 0, 1);
}


export interface CombatImpactReactionInput {
  frame: number;
  contactFrame: number;
  direction: 1 | -1;
  impact: number;
  attackerVelocityX?: number;
  attackerVelocityY?: number;
  reaction?: "none" | "block" | "dodge" | "recoil" | "heavy-recoil" | "launch" | "stagger" | "counter";
  family?: "punch" | "kick" | "dash" | "heavy" | "weapon" | "energy" | "other";
}

/**
 * Apply a deterministic, render-only impact response after verified contact.
 * The authored pose, keyframes, IK targets and collision volumes are untouched.
 * The response is deliberately bounded and fades back to the authored pose.
 */
export function deriveCombatImpactReactionPose(pose: RigPose, input: CombatImpactReactionInput): RigPose {
  return derivePhysicsReactionPose(pose, input);
}
