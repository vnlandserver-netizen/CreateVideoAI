import type { RigPose } from "@/lib/types";

export interface CombatPhysicsInput {
  frame: number;
  contactFrame: number;
  direction: 1 | -1;
  impact: number;
  attackerVelocityX?: number;
  attackerVelocityY?: number;
  reaction?: "none" | "block" | "dodge" | "recoil" | "heavy-recoil" | "launch" | "stagger" | "counter";
  family?: "punch" | "kick" | "dash" | "heavy" | "weapon" | "energy" | "other";
}

export interface CombatPhysicsState {
  displacementX: number;
  displacementY: number;
  rotation: number;
  verticalVelocity: number;
  horizontalVelocity: number;
  angularVelocity: number;
  grounded: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const finite = (value: number | undefined, fallback = 0) => typeof value === "number" && Number.isFinite(value) ? value : fallback;

/**
 * Deterministic, bounded 2D impulse response. It models root translation, drag,
 * spring-like balance recovery, angular damping, gravity and a damped ground bounce.
 * It is deliberately not advertised as a general rigid-body or multi-object solver.
 */
export function simulateCombatImpulse(input: CombatPhysicsInput): CombatPhysicsState {
  const age = input.frame - input.contactFrame;
  if (!Number.isFinite(age) || age < 0) return { displacementX: 0, displacementY: 0, rotation: 0, verticalVelocity: 0, horizontalVelocity: 0, angularVelocity: 0, grounded: true };
  const steps = Math.max(0, Math.min(56, Math.floor(age)));
  const impact = clamp(finite(input.impact, 1), 1, 5);
  const direction = input.direction === -1 ? -1 : 1;
  const reaction = input.reaction ?? "recoil";
  const responseScale = reaction === "block" ? 0.34 : reaction === "counter" ? 0.58 : reaction === "dodge" ? 0.2 : 1;
  const familyScale = input.family === "heavy" ? 1.16 : input.family === "weapon" ? 1.08 : input.family === "energy" ? 1.12 : input.family === "kick" ? 1.04 : 1;
  const velocityX = finite(input.attackerVelocityX);
  const velocityY = finite(input.attackerVelocityY);
  const velocityBoost = clamp(Math.hypot(velocityX, velocityY) / 120, 0, 0.22);
  let vx = direction * (1.9 + impact * 1.28 + velocityBoost * 5.5) * responseScale * familyScale;
  const verticalScale = reaction === "launch" ? 1 : reaction === "heavy-recoil" ? 0.72 : reaction === "stagger" ? 0.35 : reaction === "block" ? 0.16 : reaction === "dodge" ? 0.08 : 0.2;
  let vy = -(0.7 + impact * 0.72 + Math.max(0, -velocityY) * 0.045) * verticalScale;
  let x = 0;
  let y = 0;
  let rotation = 0;
  let angularVelocity = -direction * (1.7 + impact * 1.6) * responseScale;
  let grounded = true;

  for (let index = 0; index < steps; index += 1) {
    // Horizontal impulse dissipates through drag while a weak restoring spring
    // gives a controlled balance correction instead of permanent root drift.
    const horizontalAcceleration = -0.026 * x - 0.2 * vx;
    vx = clamp(vx + horizontalAcceleration, -12, 12);
    x = clamp(x + vx, -64, 64);

    // Vertical motion uses frame-space gravity and a damped ground restitution.
    vy = clamp(vy + 0.58, -12, 12);
    y = clamp(y + vy, -72, 0);
    grounded = y === 0;
    if (grounded && vy > 0) {
      vy = -vy * (reaction === "launch" ? 0.24 : 0.14);
      if (Math.abs(vy) < 0.24) vy = 0;
    }

    const angularAcceleration = -rotation * 0.075 - angularVelocity * 0.2;
    angularVelocity = clamp(angularVelocity + angularAcceleration, -8, 8);
    rotation = clamp(rotation + angularVelocity, -22, 22);
  }

  return {
    displacementX: Math.abs(x) < 0.08 ? 0 : x,
    displacementY: Math.abs(y) < 0.08 ? 0 : y,
    rotation: Math.abs(rotation) < 0.08 ? 0 : rotation,
    horizontalVelocity: vx,
    verticalVelocity: vy,
    angularVelocity,
    grounded
  };
}

export function derivePhysicsReactionPose(pose: RigPose, input: CombatPhysicsInput): RigPose {
  const ageValue = input.frame - input.contactFrame;
  if (!Number.isFinite(input.frame) || !Number.isFinite(input.contactFrame) || ageValue < 0 || ageValue > 56) return { ...pose };
  const state = simulateCombatImpulse(input);
  const impact = clamp(finite(input.impact, 1), 1, 5) / 5;
  const age = Math.max(0, input.frame - input.contactFrame);
  const responseScale = input.reaction === "block" ? 0.34 : input.reaction === "counter" ? 0.58 : input.reaction === "dodge" ? 0.2 : 1;
  const squash = clamp(impact * 0.07 * Math.exp(-age / 5.5) * responseScale, 0, 0.07);
  const result: RigPose = {
    ...pose,
    rootX: finite(pose.rootX) + state.displacementX,
    rootY: finite(pose.rootY) + state.displacementY,
    rootRotation: clamp(finite(pose.rootRotation) + state.rotation * 0.34, -180, 180),
    torsoRotation: clamp(finite(pose.torsoRotation) + state.rotation, -180, 180),
    headRotation: clamp(finite(pose.headRotation) - state.rotation * 0.42, -180, 180),
    leftUpperArm: clamp(finite(pose.leftUpperArm) - state.rotation * 0.08, -180, 180),
    rightUpperArm: clamp(finite(pose.rightUpperArm) - state.rotation * 0.08, -180, 180),
    leftThigh: clamp(finite(pose.leftThigh) - state.displacementX * 0.05, -180, 180),
    rightThigh: clamp(finite(pose.rightThigh) - state.displacementX * 0.05, -180, 180),
    deformX: clamp(finite(pose.deformX, 1) - squash * 0.45, 0.82, 1.22),
    deformY: clamp(finite(pose.deformY, 1) + squash, 0.82, 1.22)
  };
  return result;
}
