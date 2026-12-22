import type { CharacterId, MotionCurve, RigKeyframe, RigPose } from "@/lib/types";
import { DEFAULT_RIG_POSES, FLOOR_Y } from "@/lib/rig-engine";

export type PosePresetId = "guard" | "punch" | "high-kick" | "crouch" | "airborne" | "recoil";

const PRESET_PATCHES: Record<PosePresetId, Partial<RigPose>> = {
  guard: { torsoRotation: -7, leftUpperArm: -92, leftForearm: -126, rightUpperArm: 86, rightForearm: 118 },
  punch: { torsoRotation: -14, leftUpperArm: -72, leftForearm: -92, rightUpperArm: 112, rightForearm: 132, leftThigh: -24, rightThigh: 32 },
  "high-kick": { torsoRotation: -10, leftUpperArm: -76, leftForearm: -112, rightUpperArm: 90, rightForearm: 106, rightThigh: 98, rightShin: 68, leftThigh: -34, leftShin: -12 },
  crouch: { rootY: FLOOR_Y, rootRotation: -7, torsoRotation: 13, headRotation: -8, leftUpperArm: -72, leftForearm: -92, rightUpperArm: 76, rightForearm: 96, leftThigh: -68, leftShin: 82, rightThigh: 58, rightShin: -88 },
  airborne: { rootY: FLOOR_Y - 90, rootRotation: 8, torsoRotation: -10, leftUpperArm: -118, leftForearm: -86, rightUpperArm: 118, rightForearm: 86, leftThigh: -72, leftShin: -98, rightThigh: 74, rightShin: 104 },
  recoil: { rootX: 0, rootY: FLOOR_Y - 26, rootRotation: 20, torsoRotation: 30, headRotation: -18, leftUpperArm: -142, leftForearm: -130, rightUpperArm: 142, rightForearm: 130, leftThigh: -62, leftShin: -98, rightThigh: 70, rightShin: 104 }
};

export function createPosePreset(actor: CharacterId, preset: PosePresetId, base?: RigPose): RigPose {
  const source = base ?? DEFAULT_RIG_POSES[actor];
  const patch = PRESET_PATCHES[preset];
  const pose = { ...source, ...patch, facing: source.facing ?? (actor === "vector" ? 1 : -1) };
  if (preset === "recoil") pose.rootX = source.rootX - (pose.facing ?? (actor === "vector" ? 1 : -1)) * 34;
  return pose;
}

export function createBezierMotionCurve(actor: CharacterId, style: "arc" | "dash" | "settle" = "arc", facing?: 1 | -1): MotionCurve {
  const direction = facing ?? (actor === "vector" ? 1 : -1);
  if (style === "dash") return { type: "bezier", control1X: direction * 48, control1Y: -4, control2X: -direction * 30, control2Y: 4 };
  if (style === "settle") return { type: "bezier", control1X: direction * 12, control1Y: -20, control2X: -direction * 8, control2Y: 0 };
  return { type: "bezier", control1X: direction * 22, control1Y: -92, control2X: -direction * 18, control2Y: -92 };
}

/** Creates a cyclic gait for the active actor: 12 frames for run and 24 frames for walk at the current source rate. Existing keys are preserved unless they collide. */
export function createWalkCycleKeyframes(
  actor: CharacterId,
  startFrame: number,
  basePose: RigPose,
  createId: () => string,
  mode: "walk" | "run" = "run"
): RigKeyframe[] {
  const cycleFrames = mode === "run" ? 12 : 24;
  const stride = mode === "run" ? 54 : 30;
  const lift = mode === "run" ? 20 : 8;
  const rootOffsets = [0, stride * 0.5, stride, stride * 1.5, stride * 2];
  const leftLeg = mode === "run" ? [-56, -12, 52, 16, -56] : [-34, -12, 34, 12, -34];
  const rightLeg = leftLeg.map((value) => -value);
  const armSwing = mode === "run" ? 48 : 30;
  const frames = [0, Math.round(cycleFrames * 0.25), Math.round(cycleFrames * 0.5), Math.round(cycleFrames * 0.75), cycleFrames];
  return frames.map((offset, index) => {
    const phase = index * Math.PI / 2;
    const pose: RigPose = {
      ...basePose,
      facing: basePose.facing ?? (actor === "vector" ? 1 : -1),
      rootX: Math.max(80, Math.min(880, basePose.rootX + rootOffsets[index] * (basePose.facing ?? (actor === "vector" ? 1 : -1)))),
      rootY: basePose.rootY - Math.abs(Math.sin(phase)) * lift,
      torsoRotation: Math.sin(phase) * (mode === "run" ? 8 : 4),
      leftUpperArm: basePose.leftUpperArm + Math.sin(phase + Math.PI) * armSwing,
      rightUpperArm: basePose.rightUpperArm + Math.sin(phase) * armSwing,
      leftThigh: leftLeg[index],
      rightThigh: rightLeg[index],
      leftShin: Math.max(-145, Math.min(145, Math.abs(leftLeg[index]) * 0.72 * (index % 2 ? -1 : 1))),
      rightShin: Math.max(-145, Math.min(145, Math.abs(rightLeg[index]) * 0.72 * (index % 2 ? 1 : -1)))
    };
    return {
      id: createId(), frame: startFrame + offset, actor,
      label: `${actor.toUpperCase()} ${mode} ${index + 1}`,
      easing: index === 0 || index === frames.length - 1 ? "linear" : "ease-in-out",
      pose,
      ...(index > 0 ? { motionCurve: createBezierMotionCurve(actor, mode === "run" ? "dash" : "arc", basePose.facing) } : {})
    };
  });
}
