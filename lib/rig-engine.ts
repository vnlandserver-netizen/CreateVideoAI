import type { AnimationBeat, CharacterId, CharacterProportions, CubicBezierEasing, EasingName, FootLocks, ReactionType, RigKeyframe, RigPose } from "@/lib/types";
import { inferReaction, normalizeBeatMetadata } from "@/lib/beat-metadata";
import { detectCombatContact } from "@/lib/combat-engine";
import { applyFootLocks, getRigGeometry, resolveRigFacing, solveArmToTarget, solveLegToTarget } from "@/lib/rig-geometry";
import type { Vec2 } from "@/lib/rig-geometry";
import { classifyCombatStyle, classifyMotionFamily, createAnticipationPose, createFollowThroughPose, createGuardIdlePose, createGuardPose, createMotionPhaseFrames, createRecoveryPose, isActionPoseMeaningful, isRangedBeat, motionPathCurve } from "@/lib/motion-engine";

export const FPS = 30;
export const CANVAS_WIDTH = 960;
export const CANVAS_HEIGHT = 540;
export const FLOOR_Y = 416;

export const DEFAULT_RIG_POSES: Record<CharacterId, RigPose> = {
  vector: {
    rootX: 365, rootY: FLOOR_Y, rootRotation: 0, headRotation: 0, torsoRotation: 0,
    leftUpperArm: -54, leftForearm: -24, rightUpperArm: 58, rightForearm: 28,
    leftThigh: -18, leftShin: -8, rightThigh: 22, rightShin: 12, neckRotation: 0, spineRotation: 0, pelvisRotation: 0,
    leftWristRotation: 0, rightWristRotation: 0, leftAnkleRotation: 0, rightAnkleRotation: 0, leftFootRoll: 0, rightFootRoll: 0, leftToeAngle: 0, rightToeAngle: 0,
    torsoBend: 0, shoulderTilt: 0, headDeformX: 1, headDeformY: 1, leftArmCurve: 0, rightArmCurve: 0, leftLegCurve: 0, rightLegCurve: 0, leftHandSplay: 0.5, rightHandSplay: 0.5
  },
  raze: {
    rootX: 595, rootY: FLOOR_Y, rootRotation: 0, headRotation: 0, torsoRotation: 0,
    leftUpperArm: -58, leftForearm: -28, rightUpperArm: 54, rightForearm: 24,
    leftThigh: -22, leftShin: -12, rightThigh: 18, rightShin: 8, neckRotation: 0, spineRotation: 0, pelvisRotation: 0,
    leftWristRotation: 0, rightWristRotation: 0, leftAnkleRotation: 0, rightAnkleRotation: 0, leftFootRoll: 0, rightFootRoll: 0, leftToeAngle: 0, rightToeAngle: 0,
    torsoBend: 0, shoulderTilt: 0, headDeformX: 1, headDeformY: 1, leftArmCurve: 0, rightArmCurve: 0, leftLegCurve: 0, rightLegCurve: 0, leftHandSplay: 0.5, rightHandSplay: 0.5
  }
};

type RigNumericKey = "rootX" | "rootY" | "rootRotation" | "headRotation" | "torsoRotation" | "neckRotation" | "spineRotation" | "pelvisRotation" | "leftWristRotation" | "rightWristRotation" | "leftAnkleRotation" | "rightAnkleRotation" | "leftUpperArm" | "leftForearm" | "rightUpperArm" | "rightForearm" | "leftThigh" | "leftShin" | "rightThigh" | "rightShin" | "torsoBend" | "shoulderTilt" | "headDeformX" | "headDeformY" | "leftArmCurve" | "rightArmCurve" | "leftLegCurve" | "rightLegCurve" | "leftHandSplay" | "rightHandSplay";


function rigJointDefault(key: RigNumericKey): number {
  if (key === "headDeformX" || key === "headDeformY") return 1;
  if (key === "leftHandSplay" || key === "rightHandSplay") return 0.5;
  return 0;
}

function rigJointValue(pose: RigPose, key: RigNumericKey): number {
  const value = pose[key];
  return typeof value === "number" && Number.isFinite(value) ? value : rigJointDefault(key);
}

export const RIG_JOINTS: Array<{ key: RigNumericKey; label: string; min: number; max: number; unit: "deg" | "px" | "scale" }> = [
  { key: "rootX", label: "Root X", min: 80, max: 880, unit: "px" },
  { key: "rootY", label: "Root Y", min: 250, max: 460, unit: "px" },
  { key: "rootRotation", label: "Root rotation", min: -180, max: 180, unit: "deg" },
  { key: "headRotation", label: "Head", min: -180, max: 180, unit: "deg" },
  { key: "torsoRotation", label: "Torso", min: -180, max: 180, unit: "deg" },
  { key: "neckRotation", label: "Neck follow-through", min: -65, max: 65, unit: "deg" },
  { key: "spineRotation", label: "Spine flex", min: -55, max: 55, unit: "deg" },
  { key: "pelvisRotation", label: "Pelvis counter-rotation", min: -65, max: 65, unit: "deg" },
  { key: "leftUpperArm", label: "Left upper arm", min: -180, max: 180, unit: "deg" },
  { key: "leftForearm", label: "Left forearm", min: -180, max: 180, unit: "deg" },
  { key: "rightUpperArm", label: "Right upper arm", min: -180, max: 180, unit: "deg" },
  { key: "rightForearm", label: "Right forearm", min: -180, max: 180, unit: "deg" },
  { key: "leftWristRotation", label: "Left wrist", min: -100, max: 100, unit: "deg" },
  { key: "rightWristRotation", label: "Right wrist", min: -100, max: 100, unit: "deg" },
  { key: "leftThigh", label: "Left thigh", min: -180, max: 180, unit: "deg" },
  { key: "leftShin", label: "Left shin", min: -180, max: 180, unit: "deg" },
  { key: "rightThigh", label: "Right thigh", min: -180, max: 180, unit: "deg" },
  { key: "rightShin", label: "Right shin", min: -180, max: 180, unit: "deg" },
  { key: "leftAnkleRotation", label: "Left ankle", min: -70, max: 70, unit: "deg" },
  { key: "rightAnkleRotation", label: "Right ankle", min: -70, max: 70, unit: "deg" },
  { key: "torsoBend", label: "Torso contour bend", min: -32, max: 32, unit: "deg" },
  { key: "shoulderTilt", label: "Shoulder line tilt", min: -30, max: 30, unit: "deg" },
  { key: "headDeformX", label: "Head width", min: 0.72, max: 1.35, unit: "scale" },
  { key: "headDeformY", label: "Head height", min: 0.72, max: 1.35, unit: "scale" },
  { key: "leftArmCurve", label: "Left arm arc", min: -24, max: 24, unit: "px" },
  { key: "rightArmCurve", label: "Right arm arc", min: -24, max: 24, unit: "px" },
  { key: "leftLegCurve", label: "Left leg arc", min: -24, max: 24, unit: "px" },
  { key: "rightLegCurve", label: "Right leg arc", min: -24, max: 24, unit: "px" },
  { key: "leftHandSplay", label: "Left finger spread", min: 0, max: 1, unit: "scale" },
  { key: "rightHandSplay", label: "Right finger spread", min: 0, max: 1, unit: "scale" }
];

const clonePose = (pose: RigPose): RigPose => ({ ...pose });
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function applyCubicBezierEasing(progress: number, curve: CubicBezierEasing): number {
  const x = clamp(progress, 0, 1);
  const x1 = clamp(Number.isFinite(curve.x1) ? curve.x1 : 0.25, 0, 1);
  const x2 = clamp(Number.isFinite(curve.x2) ? curve.x2 : 0.75, 0, 1);
  const y1 = clamp(Number.isFinite(curve.y1) ? curve.y1 : 0.1, -1, 2);
  const y2 = clamp(Number.isFinite(curve.y2) ? curve.y2 : 1, -1, 2);
  const sample = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
  const derivative = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * a + 6 * (1 - t) * t * (b - a) + 3 * t ** 2 * (1 - b);
  let t = x;
  for (let iteration = 0; iteration < 8; iteration += 1) {
    const error = sample(t, x1, x2) - x;
    const slope = derivative(t, x1, x2);
    if (Math.abs(error) < 1e-6 || Math.abs(slope) < 1e-6) break;
    t = clamp(t - error / slope, 0, 1);
  }
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 14; iteration += 1) {
    const candidate = sample(t, x1, x2);
    if (Math.abs(candidate - x) < 1e-6) break;
    if (candidate < x) low = t; else high = t;
    t = (low + high) / 2;
  }
  return clamp(sample(t, y1, y2), 0, 1);
}

export function applyEasing(progress: number, easing: EasingName): number {
  const t = clamp(progress, 0, 1);
  switch (easing) {
    case "ease-in": return t * t;
    case "ease-out": return 1 - (1 - t) * (1 - t);
    case "ease-in-out": return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    default: return t;
  }
}

const ANGLE_KEYS = new Set<RigNumericKey>([
  "rootRotation", "headRotation", "torsoRotation", "neckRotation", "spineRotation", "pelvisRotation", "torsoBend", "shoulderTilt",
  "leftWristRotation", "rightWristRotation", "leftAnkleRotation", "rightAnkleRotation",
  "leftUpperArm", "leftForearm", "rightUpperArm", "rightForearm",
  "leftThigh", "leftShin", "rightThigh", "rightShin"
]);

function normalizeAngleForRig(value: number): number {
  const wrapped = ((value + 180) % 360 + 360) % 360 - 180;
  // Keep +180 as +180 at the exact half-turn boundary. Both signs are visually
  // equivalent, but preserving the positive endpoint avoids an unnecessary flip.
  return wrapped === -180 && value > 0 ? 180 : wrapped;
}

function shortestAngleLerp(from: number, to: number, progress: number): number {
  const delta = ((to - from + 540) % 360) - 180;
  // The animation can cross a full-turn boundary (for example -106° → 78° via
  // -282°). Persisting that unwrapped value made project-storage reject the pose
  // (>180°) and the rig editor clamp it on reload, changing the animation. Keep
  // the equivalent angle in the canonical [-180°, 180°] representation instead.
  return normalizeAngleForRig(from + delta * progress);
}

export function interpolatePose(from: RigPose, to: RigPose, progress: number): RigPose {
  const output = { ...from };
  const t = clamp(progress, 0, 1);
  for (const joint of RIG_JOINTS) {
    const key = joint.key;
    const fallback = rigJointDefault(key);
    const fromValue = from[key] ?? fallback;
    const toValue = to[key] ?? fallback;
    output[key] = ANGLE_KEYS.has(key)
      ? shortestAngleLerp(fromValue, toValue, t)
      : lerp(fromValue, toValue, t);
  }
  output.deformX = lerp(from.deformX ?? 1, to.deformX ?? 1, t);
  output.deformY = lerp(from.deformY ?? 1, to.deformY ?? 1, t);
  output.leftFootRoll = lerp(from.leftFootRoll ?? 0, to.leftFootRoll ?? 0, t);
  output.rightFootRoll = lerp(from.rightFootRoll ?? 0, to.rightFootRoll ?? 0, t);
  output.leftToeAngle = lerp(from.leftToeAngle ?? 0, to.leftToeAngle ?? 0, t);
  output.rightToeAngle = lerp(from.rightToeAngle ?? 0, to.rightToeAngle ?? 0, t);
  // Facing is a discrete anatomical orientation, not an angle to interpolate.
  // Switch at the midpoint so the model never collapses through a front-facing pose.
  const facing = t < 0.5 ? from.facing : to.facing ?? from.facing;
  if (facing === 1 || facing === -1) output.facing = facing;
  else delete output.facing;
  return output;
}


/**
 * Generated action keys enable restrained overlapping action. The pelvis/root leads;
 * torso, limbs and head follow with small normalized delays. At t=1 every group
 * reaches the authored destination exactly, so keyframe continuity is preserved.
 */
export function interpolatePoseWithOverlap(from: RigPose, to: RigPose, progress: number): RigPose {
  const t = clamp(progress, 0, 1);
  const output = interpolatePose(from, to, t);
  const delayed = (delay: number) => clamp((t - delay) / (1 - delay), 0, 1);
  const torsoT = delayed(0.025);
  const limbT = delayed(0.055);
  const headT = delayed(0.095);
  output.rootRotation = shortestAngleLerp(from.rootRotation, to.rootRotation, torsoT);
  output.torsoRotation = shortestAngleLerp(from.torsoRotation, to.torsoRotation, torsoT);
  output.headRotation = shortestAngleLerp(from.headRotation, to.headRotation, headT);
  output.neckRotation = shortestAngleLerp(from.neckRotation ?? 0, to.neckRotation ?? 0, delayed(0.11));
  output.spineRotation = shortestAngleLerp(from.spineRotation ?? 0, to.spineRotation ?? 0, delayed(0.045));
  output.pelvisRotation = shortestAngleLerp(from.pelvisRotation ?? 0, to.pelvisRotation ?? 0, torsoT);
  for (const key of ["leftWristRotation", "rightWristRotation", "leftAnkleRotation", "rightAnkleRotation"] as const) {
    output[key] = shortestAngleLerp(from[key] ?? 0, to[key] ?? 0, delayed(0.12));
  }
  for (const key of ["leftUpperArm", "leftForearm", "rightUpperArm", "rightForearm"] as const) {
    output[key] = shortestAngleLerp(from[key], to[key], limbT);
  }
  for (const key of ["leftThigh", "leftShin", "rightThigh", "rightShin"] as const) {
    output[key] = shortestAngleLerp(from[key], to[key], delayed(0.035));
  }
  output.deformX = lerp(from.deformX ?? 1, to.deformX ?? 1, torsoT);
  output.deformY = lerp(from.deformY ?? 1, to.deformY ?? 1, torsoT);
  output.leftFootRoll = lerp(from.leftFootRoll ?? 0, to.leftFootRoll ?? 0, limbT);
  output.rightFootRoll = lerp(from.rightFootRoll ?? 0, to.rightFootRoll ?? 0, limbT);
  output.leftToeAngle = lerp(from.leftToeAngle ?? 0, to.leftToeAngle ?? 0, limbT);
  output.rightToeAngle = lerp(from.rightToeAngle ?? 0, to.rightToeAngle ?? 0, limbT);
  output.headDeformX = lerp(from.headDeformX ?? 1, to.headDeformX ?? 1, headT);
  output.headDeformY = lerp(from.headDeformY ?? 1, to.headDeformY ?? 1, headT);
  output.torsoBend = lerp(from.torsoBend ?? 0, to.torsoBend ?? 0, torsoT);
  output.shoulderTilt = shortestAngleLerp(from.shoulderTilt ?? 0, to.shoulderTilt ?? 0, torsoT);
  for (const key of ["leftArmCurve", "rightArmCurve", "leftLegCurve", "rightLegCurve", "leftHandSplay", "rightHandSplay"] as const) {
    const fallback = key.endsWith("Splay") ? 0.5 : 0;
    output[key] = lerp(from[key] ?? fallback, to[key] ?? fallback, limbT);
  }
  return output;
}

function interpolateKeyframePose(left: RigKeyframe, right: RigKeyframe, rawProgress: number): RigPose {
  const eased = right.easingCurve ? applyCubicBezierEasing(rawProgress, right.easingCurve) : applyEasing(rawProgress, right.easing);
  const pose = right.overlap
    ? interpolatePoseWithOverlap(left.pose, right.pose, eased)
    : interpolatePose(left.pose, right.pose, eased);
  if (right.motionCurve?.type === "bezier") {
    const curve = right.motionCurve;
    const t = eased;
    const inverse = 1 - t;
    const p0x = left.pose.rootX;
    const p0y = left.pose.rootY;
    const p1x = left.pose.rootX + curve.control1X;
    const p1y = left.pose.rootY + curve.control1Y;
    const p2x = right.pose.rootX + curve.control2X;
    const p2y = right.pose.rootY + curve.control2Y;
    const p3x = right.pose.rootX;
    const p3y = right.pose.rootY;
    pose.rootX = inverse ** 3 * p0x + 3 * inverse ** 2 * t * p1x + 3 * inverse * t ** 2 * p2x + t ** 3 * p3x;
    pose.rootY = inverse ** 3 * p0y + 3 * inverse ** 2 * t * p1y + 3 * inverse * t ** 2 * p2y + t ** 3 * p3y;
  }
  return pose;
}


function automaticFootReleaseAmount(
  anchor: Vec2,
  key: "leftFoot" | "rightFoot",
  pose: RigPose,
  actor: CharacterId
): number {
  const facing = resolveRigFacing(pose, actor);
  const localAnchorX = (anchor.x - pose.rootX) * facing;
  const isFrontFoot = (key === "rightFoot" && facing === 1) || (key === "leftFoot" && facing === -1);
  // A fast dash may move 25–30 px per 30 FPS sample. A 90 px release window
  // spreads foot lift over several frames instead of dropping IK in one sample.
  const releaseThreshold = 12;
  const releaseWindow = 96;
  return isFrontFoot
    ? clamp((releaseThreshold - localAnchorX) / releaseWindow, 0, 1)
    : clamp((localAnchorX + releaseThreshold) / releaseWindow, 0, 1);
}

function evaluateFootLocks(
  left: RigKeyframe,
  right: RigKeyframe | null,
  progress: number,
  actor?: CharacterId,
  interpolatedPose?: RigPose,
  preserveAutomaticReleaseContinuity = false
): FootLocks | undefined {
  const source = left.footLocks;
  if (!source && !right?.footLocks) return undefined;
  const output: FootLocks = {};
  const keys = ["leftFoot", "rightFoot"] as const;
  let geometry: ReturnType<typeof getRigGeometry> | null = null;
  for (const key of keys) {
    const from = source?.[key];
    const to = right?.footLocks?.[key];
    const explicitRelease = Boolean(from && right?.footLocks && key in right.footLocks && !to);
    // An authored null marks the start of the release interval. The evaluator
    // blends from the constrained pose at the previous key into the authored
    // free pose; it must not keep solving against a moving IK anchor.
    if (explicitRelease) {
      output[key] = null;
      continue;
    }
    if (from && actor && interpolatedPose && !explicitRelease) {
      // A planted foot must release when the pelvis passes over it. Keeping a
      // world-space pin after the body crosses the anchor forces the two-bone IK
      // solver to switch knee branches, which looks like a one-frame leg flip.
      const releaseAmount = automaticFootReleaseAmount(from, key, interpolatedPose, actor);
      if (releaseAmount > 0) {
        geometry ??= getRigGeometry(interpolatedPose, actor);
        const freeFoot = key === "leftFoot" ? geometry.leftFoot : geometry.rightFoot;
        // At full release, snapping the pin to null removes IK in one frame and
        // can make the knee jump to the alternate two-bone solution. During pose
        // evaluation, keep a temporary target at the unconstrained foot position;
        // this preserves the current bend branch while exerting zero positional
        // correction. The editor-facing evaluator still reports the pin as free.
        output[key] = !preserveAutomaticReleaseContinuity
          ? null
          : {
              x: lerp(from.x, freeFoot.x, releaseAmount),
              y: lerp(from.y, freeFoot.y, releaseAmount)
            };
        continue;
      }
    }
    if (progress >= 1 && right?.footLocks && key in right.footLocks) {
      output[key] = to ?? null;
    } else if (from && right?.footLocks && key in right.footLocks && !to && actor && interpolatedPose) {
      // Releasing an automatic foot pin in one frame makes the shin snap back to
      // its unconstrained angle. Move the anchor toward the interpolated free foot
      // over the interval; at t=1 it becomes null and applies no IK correction.
      geometry ??= getRigGeometry(interpolatedPose, actor);
      const freeFoot = key === "leftFoot" ? geometry.leftFoot : geometry.rightFoot;
      output[key] = {
        x: lerp(from.x, freeFoot.x, clamp(progress, 0, 1)),
        y: lerp(from.y, freeFoot.y, clamp(progress, 0, 1))
      };
    } else if (from) {
      // An unchanged planted anchor is a world-space contact: keep it fixed.
      output[key] = { ...from };
    } else if (to && progress < 1) {
      // The pose evaluator blends the leg joints toward the solved planted pose.
      // Do not feed an interpolated world-space pin to IK here: that can jump
      // between the two valid knee branches as the target crosses the hip axis.
      output[key] = null;
    } else if (progress >= 1 && to) {
      output[key] = { ...to };
    }
  }
  return output;
}

export function evaluateRigFootLocks(keyframes: RigKeyframe[], actor: CharacterId, frame: number): FootLocks | undefined {
  const sorted = keyframes.filter((keyframe) => keyframe.actor === actor).sort((a, b) => a.frame - b.frame);
  if (!sorted.length) return undefined;
  if (frame <= sorted[0].frame) return sorted[0].footLocks;
  if (frame >= sorted[sorted.length - 1].frame) return sorted[sorted.length - 1].footLocks;
  const rightIndex = sorted.findIndex((keyframe) => keyframe.frame >= frame);
  const right = sorted[rightIndex];
  const left = sorted[Math.max(0, rightIndex - 1)];
  if (!right || !left || right.frame === left.frame) return (right ?? left)?.footLocks;
  const progress = (frame - left.frame) / (right.frame - left.frame);
  const pose = interpolateKeyframePose(left, right, progress);
  const locks = evaluateFootLocks(left, right, progress, actor, pose);
  // The released foot is no longer a planted constraint even while its IK pose
  // is easing out. Do not expose the transitional guide as an active foot pin.
  if (right.footLocks) {
    if (left.footLocks?.leftFoot && "leftFoot" in right.footLocks && !right.footLocks.leftFoot && locks) locks.leftFoot = null;
    if (left.footLocks?.rightFoot && "rightFoot" in right.footLocks && !right.footLocks.rightFoot && locks) locks.rightFoot = null;
  }
  return locks;
}

export function evaluateRigPose(
  keyframes: RigKeyframe[],
  actor: CharacterId,
  frame: number,
  proportions?: CharacterProportions
): RigPose {
  const sorted = keyframes.filter((keyframe) => keyframe.actor === actor).sort((a, b) => a.frame - b.frame);
  if (!sorted.length) return clonePose(DEFAULT_RIG_POSES[actor]);
  if (frame <= sorted[0].frame) return applyFootLocks(clonePose(sorted[0].pose), actor, sorted[0].footLocks, proportions);
  if (frame >= sorted[sorted.length - 1].frame) {
    const last = sorted[sorted.length - 1];
    return applyFootLocks(clonePose(last.pose), actor, last.footLocks, proportions);
  }

  const rightIndex = sorted.findIndex((keyframe) => keyframe.frame >= frame);
  const right = sorted[rightIndex];
  const left = sorted[Math.max(0, rightIndex - 1)];
  if (!right || !left || right.frame === left.frame) {
    const chosen = right ?? left;
    return chosen ? applyFootLocks(clonePose(chosen.pose), actor, chosen.footLocks, proportions) : clonePose(DEFAULT_RIG_POSES[actor]);
  }
  const rawProgress = (frame - left.frame) / (right.frame - left.frame);
  const pose = interpolateKeyframePose(left, right, rawProgress);
  const locks = evaluateFootLocks(left, right, rawProgress, actor, pose, true);
  const releasesLeft = Boolean(left.footLocks?.leftFoot && right.footLocks && "leftFoot" in right.footLocks && !right.footLocks.leftFoot);
  const releasesRight = Boolean(left.footLocks?.rightFoot && right.footLocks && "rightFoot" in right.footLocks && !right.footLocks.rightFoot);
  // Keep the bend branch chosen at the source key while a foot remains planted.
  // Using each frame's unconstrained interpolated angles as the IK preference can
  // switch to the alternate knee solution as the hip crosses the target centerline.
  const autoReleaseLeft = !releasesLeft && left.footLocks?.leftFoot
    ? automaticFootReleaseAmount(left.footLocks.leftFoot, "leftFoot", pose, actor)
    : 0;
  const autoReleaseRight = !releasesRight && left.footLocks?.rightFoot
    ? automaticFootReleaseAmount(left.footLocks.rightFoot, "rightFoot", pose, actor)
    : 0;
  const plantsLeft = !left.footLocks?.leftFoot && Boolean(right.footLocks && "leftFoot" in right.footLocks && right.footLocks.leftFoot);
  const plantsRight = !left.footLocks?.rightFoot && Boolean(right.footLocks && "rightFoot" in right.footLocks && right.footLocks.rightFoot);
  const plantProgress = right.easingCurve ? applyCubicBezierEasing(rawProgress, right.easingCurve) : applyEasing(rawProgress, right.easing);
  const hasFootConstraint = Boolean(locks?.leftFoot || locks?.rightFoot);
  const needsSourcePose = hasFootConstraint || releasesLeft || releasesRight || autoReleaseLeft > 0 || autoReleaseRight > 0;
  // Resolve the pose actually displayed at the left key. Reusing the serialized
  // key pose can switch knee branches because that key may itself have been
  // constrained by the preceding interval.
  const branchReference = needsSourcePose
    ? evaluateRigPose(keyframes, actor, left.frame, proportions)
    : undefined;
  if (!releasesLeft && !releasesRight && autoReleaseLeft <= 0 && autoReleaseRight <= 0 && !plantsLeft && !plantsRight) {
    return applyFootLocks(pose, actor, locks, proportions, branchReference);
  }

  // Blend only the releasing leg, not the whole body. This keeps torso, arms,
  // root motion and anticipation on their authored timing while the foot lifts
  // smoothly out of its planted IK constraint.
  const blended = { ...pose };
  const sourcePose = branchReference ?? left.pose;
  const explicitReleaseProgress = applyEasing(rawProgress, "ease-in-out");
  const leftRelease = releasesLeft ? explicitReleaseProgress : autoReleaseLeft;
  const rightRelease = releasesRight ? explicitReleaseProgress : autoReleaseRight;
  if (leftRelease > 0) {
    blended.leftThigh = shortestAngleLerp(sourcePose.leftThigh, pose.leftThigh, leftRelease);
    blended.leftShin = shortestAngleLerp(sourcePose.leftShin, pose.leftShin, leftRelease);
  }
  if (rightRelease > 0) {
    blended.rightThigh = shortestAngleLerp(sourcePose.rightThigh, pose.rightThigh, rightRelease);
    blended.rightShin = shortestAngleLerp(sourcePose.rightShin, pose.rightShin, rightRelease);
  }
  // Planting is the inverse transition: blend from the current free leg angles
  // toward the solved contact pose, then enable the world-space pin at the key.
  if (plantsLeft && right.footLocks?.leftFoot) {
    const planted = solveLegToTarget(pose, actor, "left", right.footLocks.leftFoot, proportions);
    blended.leftThigh = shortestAngleLerp(pose.leftThigh, planted.leftThigh, plantProgress);
    blended.leftShin = shortestAngleLerp(pose.leftShin, planted.leftShin, plantProgress);
  }
  if (plantsRight && right.footLocks?.rightFoot) {
    const planted = solveLegToTarget(pose, actor, "right", right.footLocks.rightFoot, proportions);
    blended.rightThigh = shortestAngleLerp(pose.rightThigh, planted.rightThigh, plantProgress);
    blended.rightShin = shortestAngleLerp(pose.rightShin, planted.rightShin, plantProgress);
  }
  const remainingLocks = { ...(locks ?? {}) };
  if (releasesLeft || autoReleaseLeft > 0 || plantsLeft) remainingLocks.leftFoot = null;
  if (releasesRight || autoReleaseRight > 0 || plantsRight) remainingLocks.rightFoot = null;
  return applyFootLocks(blended, actor, remainingLocks, proportions, branchReference);
}

function actionPose(
  actor: CharacterId,
  beat: AnimationBeat,
  current: RigPose,
  targetPose: RigPose | null
): RigPose {
  const metadata = normalizeBeatMetadata(beat);
  const style = classifyCombatStyle(beat);
  const family = classifyMotionFamily(beat);
  const action = `${beat.action} ${beat.move}`.toLowerCase();
  const pose = clonePose(current);
  const facing = targetPose ? (targetPose.rootX >= current.rootX ? 1 : -1) : current.facing ?? (actor === "vector" ? 1 : -1);
  pose.facing = facing;
  const frontArm = facing > 0 ? "right" : "left";
  const rearArm = facing > 0 ? "left" : "right";
  const frontLeg = facing > 0 ? "right" : "left";
  const rearLeg = facing > 0 ? "left" : "right";
  const power = clamp(beat.impact, 1, 5);
  const hasExplicitActionType = Boolean(beat.actionType);
  const isAttack = hasExplicitActionType
    ? metadata.actionType === "attack" || metadata.actionType === "clash"
    : /\b(punch|kick|sweep|knee|stomp|strike|slash|smash|uppercut|attack|jab|hook|cross)\b/.test(action);
  const isDash = metadata.trajectory === "dash" || ((!hasExplicitActionType || isAttack) && /\b(dash|rush|burst|charge|overdrive|lunge|sprint|blink)\b/.test(action));
  const isDashMovement = isDash && !isAttack;
  const isDodge = metadata.trajectory === "backstep"
    || ((!hasExplicitActionType || metadata.actionType === "defense" || metadata.actionType === "movement") && /\b(dodge|evade|duck|slide|slip|roll|backstep)\b/.test(action));
  const isKick = (!hasExplicitActionType || isAttack) && (/\b(kick|sweep|knee|stomp)\b/.test(action) || metadata.trajectory === "sweep");
  const isUppercut = isAttack && /\b(uppercut|rising (?:punch|strike))\b/.test(action);
  // Composite "guard then counter" beats remain attacks, but preserve the guard
  // arm posture as part of the same key pose instead of replacing it with a loose
  // striking arm. Pure evasion/defense is still classified by actionType first.
  const hasGuardComponent = /\b(block|guard|parry|deflect)\b/.test(action);
  const isCompositeGuardAttack = isAttack && hasGuardComponent
    && /\b(counter[- ]?(?:punch|kick|strike)|counterattack)\b/.test(action);
  const isDefense = metadata.actionType === "defense" || isCompositeGuardAttack
    || (!hasExplicitActionType && hasGuardComponent);
  // An aerial combat style describes how a fighter attacks; it does not mean every
  // beat is a jump. Keep jump impulses separate so aerial punches/kicks remain attacks.
  const isJump = metadata.trajectory === "jump" || ((!hasExplicitActionType || isAttack || metadata.actionType === "movement") && /\b(jump|jumping|leap|takeoff)\b/.test(action));
  const isAirborne = current.rootY < FLOOR_Y - 14;
  const isRetreat = (metadata.actionType === "movement" || !hasExplicitActionType)
    && /\b(retreat|withdraw|back away|fall back|step back)\b/.test(action);
  const isLateralMove = (metadata.actionType === "movement" || !hasExplicitActionType)
    && /\b(strafe|sidestep|circle|orbit)\b/.test(action);
  const isLocomotion = metadata.actionType === "movement"
    || (!hasExplicitActionType && /\b(approach|advance|withdraw|walk|run|sprint|strafe|sidestep|circle|footwork|back away)\b/.test(action));

  // A reaction is its own motion family. Do this before the generic "reset / hold"
  // stance heuristic: descriptions such as "stagger back into a defensive reset"
  // must play a recoil, not teleport straight into a neutral stance.
  if (metadata.actionType === "reaction") {
    const inferredReaction = beat.reaction && beat.reaction !== "none" ? beat.reaction : inferReaction(beat);
    return createReactionPose(actor, current, targetPose ?? current, inferredReaction === "none" ? "stagger" : inferredReaction, power);
  }

  if (metadata.actionType === "stance" || /\b(stance|ready|reset|hold|wait|idle|measure)\b/.test(action) && !isDash && !isDodge) {
    const stance = DEFAULT_RIG_POSES[actor];
    return { ...stance, facing, rootX: current.rootX, rootY: clamp(current.rootY, 250, FLOOR_Y) };
  }

  if (isDodge) {
    pose.rootX = clamp(current.rootX - facing * 62, 90, 870);
    // An air dodge must preserve altitude instead of snapping to the ground plane.
    pose.rootY = isAirborne ? current.rootY : FLOOR_Y - (metadata.trajectory === "backstep" ? 0 : 10);
    pose.rootRotation = -facing * 12;
    pose.torsoRotation = -facing * 18;
    pose.headRotation = facing * 10;
    pose[`${frontArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? 108 : -108;
    pose[`${frontArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? 128 : -128;
    pose[`${rearArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? -105 : 105;
    pose[`${rearArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? -120 : 120;
    return pose;
  }

  if (isDefense && !isKick) {
    pose[`${frontArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? 76 : -76;
    pose[`${frontArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? 112 : -112;
    pose[`${rearArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? -75 : 75;
    pose[`${rearArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? -112 : 112;
    pose.torsoRotation = -facing * 7;
    pose.rootX = clamp(current.rootX - facing * 5, 90, 870);
    return pose;
  }

  if (isLocomotion && !isAttack && !isKick && !isDodge && !isDash && !isJump) {
    const moveDirection = isRetreat ? -facing : isLateralMove ? -facing : facing;
    const distance = /\b(run|sprint)\b/.test(action) ? 66 : isLateralMove ? 34 : 42;
    pose.rootX = clamp(current.rootX + moveDirection * distance, 90, 870);
    pose.rootY = current.rootY;
    pose.torsoRotation = clamp(current.torsoRotation - moveDirection * 7, -70, 70);
    pose[`${frontArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = moveDirection === facing ? 64 : -82;
    pose[`${frontArm}Forearm` as "rightForearm" | "leftForearm"] = moveDirection === facing ? 78 : -102;
    pose[`${rearArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = moveDirection === facing ? -76 : 62;
    pose[`${rearArm}Forearm` as "rightForearm" | "leftForearm"] = moveDirection === facing ? -84 : 72;
    pose[`${frontLeg}Thigh` as "rightThigh" | "leftThigh"] = moveDirection === facing ? 58 : -52;
    pose[`${frontLeg}Shin` as "rightShin" | "leftShin"] = 72;
    pose[`${rearLeg}Thigh` as "rightThigh" | "leftThigh"] = moveDirection === facing ? -48 : 58;
    pose[`${rearLeg}Shin` as "rightShin" | "leftShin"] = -58;
    pose.deformX = 1.02;
    pose.deformY = 0.98;
    return pose;
  }

  if (isDashMovement || metadata.actionType === "movement" && !isAttack && !isKick) {
    const distance = isDash ? 105 : 42;
    pose.rootX = clamp(current.rootX + facing * distance, 90, 870);
    pose.torsoRotation = -facing * 14;
    pose[`${frontArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? 95 : -95;
    pose[`${frontArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? 108 : -108;
    pose[`${rearArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? -115 : 115;
    pose[`${rearArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? -88 : 88;
    pose[`${frontLeg}Thigh` as "rightThigh" | "leftThigh"] = 60;
    pose[`${frontLeg}Shin` as "rightShin" | "leftShin"] = 80;
    pose[`${rearLeg}Thigh` as "rightThigh" | "leftThigh"] = -62;
    pose[`${rearLeg}Shin` as "rightShin" | "leftShin"] = -78;
    if (isJump) pose.rootY = clamp(current.rootY - (isAirborne ? 34 : 72), 250, FLOOR_Y);
    return pose;
  }

  if (isJump && !isKick && !isAttack) {
    pose.rootY = clamp(current.rootY - (isAirborne ? 34 : 82), 250, FLOOR_Y);
    pose.rootRotation = facing * 9;
    pose.leftUpperArm = -105;
    pose.rightUpperArm = 105;
    pose.leftThigh = -65;
    pose.leftShin = -80;
    pose.rightThigh = 65;
    pose.rightShin = 80;
    return pose;
  }

  if (isKick) {
    if (isJump) pose.rootY = clamp(current.rootY - (isAirborne ? 22 : 56), 250, FLOOR_Y);
    pose.rootX = clamp(current.rootX + facing * (isDash ? 58 + power * 5 : 22), 90, 870);
    pose.torsoRotation = -facing * (isDash ? 24 : 12);
    pose[`${frontLeg}Thigh` as "rightThigh" | "leftThigh"] = 96;
    pose[`${frontLeg}Shin` as "rightShin" | "leftShin"] = 62;
    pose[`${rearLeg}Thigh` as "rightThigh" | "leftThigh"] = -38;
    pose[`${rearLeg}Shin` as "rightShin" | "leftShin"] = -16;
    pose[`${frontArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? -88 : 88;
    pose[`${frontArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? -105 : 105;
    if (isDefense) {
      pose[`${frontArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? 78 : -78;
      pose[`${frontArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? 118 : -118;
      pose[`${rearArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? -78 : 78;
      pose[`${rearArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? -118 : 118;
    }
    return pose;
  }

  // An uppercut is an upward strike, not a jump. Give it a small rising body arc
  // and a clearly upward lead-arm path while retaining attack/contact semantics.
  if (isUppercut) {
    pose.rootY = clamp(current.rootY - (isAirborne ? 5 : 14), 250, FLOOR_Y);
    pose.rootX = clamp(current.rootX + facing * 24, 90, 870);
    pose.rootRotation = clamp(current.rootRotation - facing * 8, -65, 65);
    pose.torsoRotation = clamp(current.torsoRotation - facing * 22, -90, 90);
    pose[`${frontArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? 122 : -122;
    pose[`${frontArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? 142 : -142;
    pose[`${rearArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? -70 : 70;
    pose[`${rearArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? -88 : 88;
    pose.deformX = 0.94;
    pose.deformY = 1.08;
    return pose;
  }

  // A jumping punch adds a relative vertical impulse; an aerial-style punch preserves
  // current altitude and remains a punch rather than becoming a generic jump pose.
  if (isJump) pose.rootY = clamp(current.rootY - (isAirborne ? 18 : 54), 250, FLOOR_Y);
  if (style === "aerial" && isAirborne) {
    pose.rootRotation = clamp(current.rootRotation + facing * 7, -65, 65);
    pose.torsoRotation = clamp(current.torsoRotation - facing * 10, -90, 90);
  }
  // Default direct/arc attack: lead arm reaches toward the target, rear arm balances.
  const attackTravel = isDash ? 72 + power * 4 : 34;
  pose.rootX = clamp(current.rootX + facing * Math.min(attackTravel, Math.abs((targetPose?.rootX ?? current.rootX) - current.rootX) * (isDash ? 0.24 : 0.12)), 90, 870);
  pose.torsoRotation = -facing * (isDash ? 25 : metadata.trajectory === "arc" ? 20 : 15);
  pose[`${frontArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? 104 : -104;
  pose[`${frontArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? 122 : -122;
  pose[`${rearArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? -78 : 78;
  pose[`${rearArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? -96 : 96;
  pose[`${frontLeg}Thigh` as "rightThigh" | "leftThigh"] = 30;
  pose[`${rearLeg}Thigh` as "rightThigh" | "leftThigh"] = -26;
  if (metadata.actionType === "environment") pose.rootY = FLOOR_Y - (power >= 4 ? 18 : 6);
  pose.deformX = family === "kick" ? 1.04 : 0.96;
  pose.deformY = family === "kick" ? 0.98 : 1.05;
  if (style === "heavy") {
    pose.deformX = 1.15;
    pose.deformY = 0.86;
    pose.rootX = clamp(pose.rootX + facing * (10 + power * 3), 90, 870);
    pose.rootY = clamp(pose.rootY + 5, 250, 460);
    pose.rootRotation = clamp(pose.rootRotation - facing * 6, -65, 65);
    pose.torsoRotation = clamp(pose.torsoRotation - facing * 10, -90, 90);
  } else if (style === "weapon") {
    pose[`${frontArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? 118 : -118;
    pose[`${frontArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? 142 : -142;
    pose[`${rearArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? -92 : 92;
    pose.torsoRotation = clamp(pose.torsoRotation - facing * 18, -90, 90);
  } else if (style === "energy" && isRangedBeat(beat)) {
    pose[`${frontArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? 92 : -92;
    pose[`${frontArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? 118 : -118;
    pose[`${rearArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? 76 : -76;
    pose[`${rearArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? 104 : -104;
    pose.torsoRotation = clamp(pose.torsoRotation - facing * 8, -90, 90);
  }
  return pose;
}

/**
 * A distinct breakdown/extreme-preparation key between acceleration and contact.
 * It preserves the strike path while adding a brief body compression, head lead
 * and support-limb brace, giving the compiler a true pose-to-pose sequence.
 */
function createBreakdownPose(actor: CharacterId, beat: AnimationBeat, drive: RigPose, strike: RigPose, target?: RigPose | null): RigPose {
  const family = classifyMotionFamily(beat);
  const style = classifyCombatStyle(beat);
  const facing: 1 | -1 = target && Math.abs(target.rootX - drive.rootX) > 0.5
    ? (target.rootX >= drive.rootX ? 1 : -1)
    : drive.facing ?? (actor === "vector" ? 1 : -1);
  const rear = facing > 0 ? "left" : "right";
  const pose = interpolatePose(drive, strike, 0.58);
  const power = clamp(beat.impact, 1, 5);
  const rearUpper = `${rear}UpperArm` as "leftUpperArm" | "rightUpperArm";
  const rearForearm = `${rear}Forearm` as "leftForearm" | "rightForearm";
  const rearThigh = `${rear}Thigh` as "leftThigh" | "rightThigh";
  const rearShin = `${rear}Shin` as "leftShin" | "rightShin";

  pose.rootY = clamp(pose.rootY + 1.2 + power * (style === "heavy" ? 1.05 : 0.48), 250, 460);
  pose.rootX = clamp(pose.rootX - facing * (style === "heavy" ? 3.5 : 1.5), 80, 880);
  pose.rootRotation = clamp(pose.rootRotation - facing * (style === "heavy" ? 2.5 : 1), -65, 65);
  pose.headRotation = clamp(drive.headRotation + (strike.headRotation - drive.headRotation) * 0.42, -90, 90);
  pose.torsoRotation = clamp(pose.torsoRotation - facing * (family === "kick" ? 2.4 : 1.6), -90, 90);

  if (family === "punch" || family === "kick" || family === "clash") {
    pose[rearUpper] = clamp(pose[rearUpper] + (drive[rearUpper] - pose[rearUpper]) * 0.16, -160, 160);
    pose[rearForearm] = clamp(pose[rearForearm] + (drive[rearForearm] - pose[rearForearm]) * 0.18, -160, 160);
    pose[rearThigh] = clamp(pose[rearThigh] + (drive[rearThigh] - pose[rearThigh]) * 0.12, -150, 150);
    pose[rearShin] = clamp(pose[rearShin] + (drive[rearShin] - pose[rearShin]) * 0.12, -150, 150);
  }

  const load = (0.018 + power * 0.006) * (style === "heavy" ? 1.25 : 1);
  pose.deformX = clamp((pose.deformX ?? 1) + load, 0.82, 1.22);
  pose.deformY = clamp((pose.deformY ?? 1) - load * 0.72, 0.82, 1.22);
  return pose;
}

function applyPlannedPose(base: RigPose, planned: RigPose | undefined): RigPose {
  if (!planned) return clonePose(base);
  const pose = { ...base, ...planned };
  for (const joint of RIG_JOINTS) {
    const value = pose[joint.key];
    const fallback = rigJointValue(base, joint.key);
    pose[joint.key] = typeof value === "number" && Number.isFinite(value) ? clamp(value, joint.min, joint.max) : fallback;
  }
  return pose;
}

export function createReactionPose(actor: CharacterId, current: RigPose, attacker: RigPose, reaction: ReactionType, intensity: number): RigPose {
  const pose = clonePose(current);
  const away: 1 | -1 = current.rootX >= attacker.rootX ? 1 : -1;
  pose.facing = away === 1 ? -1 : 1;
  const power = clamp(intensity, 1, 5);
  if (reaction === "none") return pose;
  if (reaction === "counter") {
    return actionPose(actor, {
      id: "reaction-counter", startFrame: 0, endFrame: 12, actor,
      action: "Counter punch", move: "rapid counter strike", target: "attacking opponent",
      effect: "counter impact flash", impact: power, actionType: "attack",
      targetActor: actor === "vector" ? "raze" : "vector", reaction: "none",
      trajectory: "arc", contactRatio: 0.62, vfx: ["speed-trail", "impact-burst"], sound: "punch"
    }, current, attacker);
  }
  if (reaction === "block") {
    pose.leftUpperArm = away > 0 ? -80 : 80;
    pose.leftForearm = away > 0 ? -118 : 118;
    pose.rightUpperArm = away > 0 ? 80 : -80;
    pose.rightForearm = away > 0 ? 118 : -118;
    pose.torsoRotation = -away * 8;
    return pose;
  }
  if (reaction === "dodge") return actionPose(actor, {
    id: "reaction-dodge", startFrame: 0, endFrame: 12, actor, action: "Evade", move: "backstep", target: "incoming attack", effect: "speed trail", impact: power,
    actionType: "movement", targetActor: "none", reaction: "none", trajectory: "backstep", contactRatio: 0.5, vfx: ["speed-trail", "afterimage"], sound: "whoosh"
  }, current, attacker);

  const distance = reaction === "launch" ? 88 + power * 13 : reaction === "heavy-recoil" ? 62 + power * 10 : reaction === "stagger" ? 26 : 40 + power * 7;
  const grounded = current.rootY >= FLOOR_Y - 14;
  const verticalImpulse = reaction === "launch"
    ? (grounded ? 82 + power * 8 : 38 + power * 5)
    : reaction === "heavy-recoil"
      ? (grounded ? 28 + power * 2 : 14 + power * 2)
      : reaction === "stagger"
        ? (grounded ? 4 : 0)
        : (grounded ? 8 : 2);
  pose.rootX = clamp(current.rootX + away * distance, 90, 870);
  // Reactions are relative to the target's current world position. Never replace an
  // airborne target's altitude with a floor-relative absolute coordinate.
  pose.rootY = clamp(current.rootY - verticalImpulse, 250, FLOOR_Y);
  pose.rootRotation = away * (reaction === "launch" ? 34 : 18);
  pose.torsoRotation = away * (reaction === "launch" ? 35 : 26);
  pose.headRotation = -away * 18;
  pose.leftUpperArm = -145;
  pose.leftForearm = -125;
  pose.rightUpperArm = 145;
  pose.rightForearm = 125;
  pose.leftThigh = -72;
  pose.leftShin = -105;
  pose.rightThigh = 70;
  pose.rightShin = 105;
  return pose;
}

function hasVisiblePoseChange(from: RigPose, to: RigPose): boolean {
  const positionChanged = Math.abs(to.rootX - from.rootX) >= 8 || Math.abs(to.rootY - from.rootY) >= 8;
  const jointChanged = RIG_JOINTS
    .filter((joint) => joint.unit === "deg")
    .some((joint) => Math.abs(rigJointValue(to, joint.key) - rigJointValue(from, joint.key)) >= 12);
  return positionChanged || jointChanged;
}

function isIntentionalMiss(beat: AnimationBeat): boolean {
  return /\b(miss(?:es|ed)?|whiff|no contact|out of range|empty space|air punch)\b/i.test(`${beat.action} ${beat.move} ${beat.target}`);
}

function fitMeleeContactPose(
  actor: CharacterId,
  beat: AnimationBeat,
  current: RigPose,
  targetPose: RigPose | null,
  sourcePose: RigPose,
  travelScale = 1
): RigPose {
  const metadata = normalizeBeatMetadata(beat);
  if (!targetPose || metadata.actionType !== "attack" && metadata.actionType !== "clash") return sourcePose;
  if (isIntentionalMiss(beat) || isRangedBeat(beat)) return sourcePose;

  const family = classifyMotionFamily(beat);
  const facing = targetPose.rootX >= current.rootX ? 1 : -1;
  const targetGeometry = getRigGeometry(targetPose, actor === "vector" ? "raze" : "vector");
  const text = `${beat.action} ${beat.move} ${beat.target}`.toLowerCase();
  const targetPoint = /head|chin|face|skull/.test(text)
    ? targetGeometry.head
    : /leg|knee|foot|ankle/.test(text)
      ? targetGeometry.leftKnee
      : /torso|chest|body|core|stomach|rib|ribs/.test(text)
        ? targetGeometry.hip
        : targetGeometry.shoulder;
  const kick = family === "kick";
  const requiredGap = kick ? 98 : 110;
  const availableGap = Math.abs(targetPose.rootX - current.rootX);
  const trajectoryLimit = metadata.trajectory === "dash" ? 300
    : metadata.trajectory === "jump" ? 230
      : metadata.trajectory === "sweep" ? 190
        : metadata.trajectory === "arc" ? 245 : 260;
  // Translation is capped by beat duration; a short jab cannot silently teleport.
  const durationCap = Math.max(0, beat.endFrame - beat.startFrame) * 14;
  const travel = Math.min(Math.max(0, availableGap - requiredGap), trajectoryLimit, durationCap) * clamp(travelScale, 0.25, 1);
  let pose: RigPose = {
    ...sourcePose,
    facing,
    rootX: clamp(current.rootX + facing * travel, 80, 880)
  };
  const frontSide = facing > 0 ? "right" : "left";
  const attackPoints = () => {
    const geometry = getRigGeometry(pose, actor);
    return kick ? [geometry.leftFoot, geometry.rightFoot] : [geometry.leftHand, geometry.rightHand];
  };
  const targetId: CharacterId = actor === "vector" ? "raze" : "vector";
  const hitRadius = beat.combatZones?.hitRadius ?? (24 + Math.max(0, beat.impact - 2) * 3);
  const hurtRadius = beat.combatZones?.hurtRadius ?? 26;

  for (let attempt = 0; attempt <= 8; attempt += 1) {
    pose = kick
      ? solveLegToTarget(pose, actor, frontSide, targetPoint)
      : solveArmToTarget(pose, actor, frontSide, targetPoint);
    const contact = detectCombatContact(
      pose, actor, targetPose, targetId, hitRadius, hurtRadius,
      undefined, undefined,
      [kick ? `${frontSide}-foot` : `${frontSide}-hand`]
    );
    if (contact?.hit) break;
    const nextRoot = pose.rootX + facing * 12;
    const hasSpace = facing > 0 ? nextRoot < targetPose.rootX - 42 : nextRoot > targetPose.rootX + 42;
    if (!hasSpace || nextRoot < 80 || nextRoot > 880) break;
    pose = { ...pose, rootX: nextRoot };
  }
  return pose;
}


function blendPose(from: RigPose, to: RigPose, amount: number): RigPose {
  return interpolatePose(from, to, clamp(amount, 0, 1));
}

function targetFollowThroughPose(target: RigPose, attacker: RigPose, beat: AnimationBeat): RigPose {
  const away: 1 | -1 = target.rootX >= attacker.rootX ? 1 : -1;
  const power = clamp(beat.impact, 1, 5);
  return {
    ...target,
    facing: away === 1 ? -1 : 1,
    rootX: clamp(target.rootX + away * (2 + power * 0.5), 80, 880),
    rootRotation: clamp(target.rootRotation + away * 2, -65, 65),
    torsoRotation: clamp(target.torsoRotation + away * 3, -90, 90),
    headRotation: clamp(target.headRotation - away * 2, -90, 90)
  };
}

function createLandingPose(actor: CharacterId, pose: RigPose, attacker: RigPose): RigPose {
  const away: 1 | -1 = pose.rootX >= attacker.rootX ? 1 : -1;
  const facing: 1 | -1 = away === 1 ? -1 : 1;
  let landing: RigPose = {
    ...pose,
    facing,
    rootY: FLOOR_Y,
    rootRotation: clamp(pose.rootRotation * 0.2, -12, 12),
    torsoRotation: clamp(pose.torsoRotation * 0.3, -18, 18),
    headRotation: clamp(pose.headRotation * 0.35, -14, 14),
    deformX: 1.14,
    deformY: 0.84,
    leftThigh: clamp(pose.leftThigh * 0.28 - 8, -150, 150),
    rightThigh: clamp(pose.rightThigh * 0.28 + 8, -150, 150),
    leftShin: clamp(pose.leftShin * 0.25 - 5, -150, 150),
    rightShin: clamp(pose.rightShin * 0.25 + 5, -150, 150)
  };
  // A landing is not just a root-height change. Solve both legs to the actual
  // floor plane so the feet visibly absorb the impact instead of floating.
  const leftTarget = { x: landing.rootX - 22 * facing, y: FLOOR_Y };
  const rightTarget = { x: landing.rootX + 22 * facing, y: FLOOR_Y };
  landing = solveLegToTarget(landing, actor, "left", leftTarget);
  landing = solveLegToTarget(landing, actor, "right", rightTarget);
  return landing;
}

function addIdleMotion(
  output: RigKeyframe[],
  actor: CharacterId,
  startFrame: number,
  endFrame: number,
  basePose: RigPose,
  targetPose: RigPose | null,
  idPrefix: string
): RigPose {
  // Return the actual final pose so the next beat starts from the pose that was
  // last rendered. Previously the gap keys were emitted but compiler state stayed
  // at the previous action's recovery pose, creating one-frame arm/leg snaps.
  if (endFrame - startFrame < 7) return clonePose(basePose);
  const step = 6;
  let finalPose = clonePose(basePose);
  for (let frame = startFrame; frame <= endFrame; frame += step) {
    const phase = ((frame - startFrame) / step) * Math.PI;
    const pose = frame === startFrame ? clonePose(basePose) : createGuardIdlePose(actor, basePose, phase, targetPose);
    output.push({
      id: `${idPrefix}-${actor}-idle-${frame}`,
      frame,
      actor,
      label: frame === startFrame ? "Idle · preserve previous pose" : "Guard · breathing / weight shift",
      easing: "ease-in-out",
      pose
    });
    finalPose = pose;
  }
  if ((endFrame - startFrame) % step !== 0) {
    finalPose = createGuardPose(actor, basePose, targetPose);
    output.push({
      id: `${idPrefix}-${actor}-idle-end`, frame: endFrame, actor,
      label: "Guard · settle", easing: "ease-in-out",
      pose: finalPose
    });
  }
  return clonePose(finalPose);
}

/**
 * Attach world-space foot anchors to generated grounded poses. During translation
 * one foot remains planted while the other is released for a step; at rest both feet
 * are anchored. Airborne frames explicitly release both anchors.
 */
function appendLandingTransitionFrames(
  output: RigKeyframe[],
  actor: CharacterId,
  beat: AnimationBeat,
  startFrame: number,
  endFrame: number,
  fromPose: RigPose,
  landingPose: RigPose
): void {
  const span = endFrame - startFrame;
  if (span <= 1) return;
  // A long airborne pose followed by a floor-solved IK pose at the recovery key
  // can move the root by 80+ px in the final frame. Bake one linear sample per
  // intervening frame so descent and leg absorption happen over the actual frames.
  for (let frame = startFrame + 1; frame < endFrame; frame += 1) {
    const progress = (frame - startFrame) / span;
    output.push({
      id: `${beat.id}-${actor}-landing-frame-${frame}`,
      frame,
      actor,
      label: `${beat.action} · landing transition`,
      easing: "linear",
      pose: interpolatePose(fromPose, landingPose, progress),
      overlap: true
    });
  }
}

function inferFootLocksMode(keyframe: RigKeyframe): "automatic" | "manual" {
  if (keyframe.footLocksMode) return keyframe.footLocksMode;
  const generated = /^(start guard|end guard|idle|guard|.*· (anticipation|wind-up|acceleration|contact|follow-through|recovery guard|landing recovery|target landing(?: \/ recovery)?|target brace at contact|reaction follow-through|progressive target recoil|auto gait planted step)|.*-rest-)/i.test(keyframe.label.trim());
  const hasAnchor = Boolean(keyframe.footLocks?.leftFoot || keyframe.footLocks?.rightFoot);
  return generated || !hasAnchor ? "automatic" : "manual";
}

function isLocomotionKeyframe(keyframe: RigKeyframe): boolean {
  const actionLabel = keyframe.label.split("·")[0]?.trim() ?? keyframe.label;
  return /\b(walk|run|sprint|advance|retreat|strafe|circle|footwork)\b/i.test(actionLabel);
}

function isDynamicTravelKeyframe(keyframe: RigKeyframe): boolean {
  const actionLabel = keyframe.label.split("·")[0]?.trim() ?? keyframe.label;
  return /\b(punch|kick|attack|strike|dash|rush|lunge|jump|leap|launch|recoil|knockback|impact|dodge|evade|slide|roll|throw|fall|landing)\b/i.test(actionLabel);
}

function isAirborneFollowUp(beat: AnimationBeat): boolean {
  const text = `${beat.action} ${beat.move} ${beat.target}`.toLowerCase();
  if (beat.actionType === "stance" || beat.actionType === "environment" || beat.actionType === "reaction") return false;
  return beat.combatStyle === "aerial" || beat.trajectory === "jump"
    || /\b(aerial|airborne|midair|air combo|jump|leap|takeoff)\b/.test(text);
}

export function applyAutomaticFootPlanting(keyframes: RigKeyframe[]): RigKeyframe[] {
  const expanded: RigKeyframe[] = [];
  for (const actor of ["vector", "raze"] as const) {
    const source = keyframes
      .filter((keyframe) => keyframe.actor === actor)
      .map((keyframe) => ({ ...keyframe, footLocksMode: inferFootLocksMode(keyframe), pose: { ...keyframe.pose } }))
      .sort((a, b) => a.frame - b.frame);
    const actorExpanded: RigKeyframe[] = [];
    for (let index = 0; index < source.length; index += 1) {
      const left = source[index];
      actorExpanded.push(left);
      const right = source[index + 1];
      if (!right) continue;
      const dx = right.pose.rootX - left.pose.rootX;
      const bothGrounded = left.pose.rootY >= FLOOR_Y - 14 && right.pose.rootY >= FLOOR_Y - 14;
      const locomotionSegment = isLocomotionKeyframe(left) && isLocomotionKeyframe(right);
      const span = right.frame - left.frame;
      if (!locomotionSegment || !bothGrounded || Math.abs(dx) <= 32 || span <= 2) continue;
      const steps = Math.min(Math.ceil(Math.abs(dx) / 28), span - 1);
      if (steps <= 1) continue;
      const occupiedFrames = new Set(source.map((keyframe) => keyframe.frame));
      const samples: RigKeyframe[] = [];
      for (let step = 1; step < steps; step += 1) {
        const raw = step / steps;
        const frame = Math.round(left.frame + span * raw);
        if (frame <= left.frame || frame >= right.frame || occupiedFrames.has(frame)) continue;
        const t = applyEasing(raw, right.easing);
        const pose = interpolatePose(left.pose, right.pose, t);
        const curve = right.motionCurve;
        if (curve?.type === "bezier") {
          const inverse = 1 - t;
          const p0x = left.pose.rootX;
          const p0y = left.pose.rootY;
          const p1x = left.pose.rootX + curve.control1X;
          const p1y = left.pose.rootY + curve.control1Y;
          const p2x = right.pose.rootX + curve.control2X;
          const p2y = right.pose.rootY + curve.control2Y;
          pose.rootX = inverse ** 3 * p0x + 3 * inverse ** 2 * t * p1x + 3 * inverse * t ** 2 * p2x + t ** 3 * right.pose.rootX;
          pose.rootY = inverse ** 3 * p0y + 3 * inverse ** 2 * t * p1y + 3 * inverse * t ** 2 * p2y + t ** 3 * right.pose.rootY;
        }
        // Add a restrained alternating leg swing. Foot IK will hold the stance leg
        // while the free leg moves through the step arc.
        const swing = Math.sin(raw * Math.PI * 2) * 26;
        pose.leftThigh = clamp(pose.leftThigh + swing, -150, 150);
        pose.rightThigh = clamp(pose.rightThigh - swing, -150, 150);
        pose.leftShin = clamp(pose.leftShin - Math.max(0, swing) * 0.7, -150, 150);
        pose.rightShin = clamp(pose.rightShin - Math.max(0, -swing) * 0.7, -150, 150);
        samples.push({
          id: `${left.id}-${actor}-auto-step-${frame}`,
          frame, actor, label: `${left.label.split("·")[0].trim()} · auto gait planted step`, easing: "linear", pose,
          footLocksMode: "automatic", overlap: true
        });
        occupiedFrames.add(frame);
      }
      if (samples.length) {
        actorExpanded.push(...samples);
        // The curved trajectory has been sampled into intermediate points; clear the
        // old whole-span curve so it is not incorrectly reapplied to the final segment.
        right.motionCurve = undefined;
        right.easing = "linear";
      }
    }
    expanded.push(...actorExpanded);
  }

  const result = expanded.sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor));
  for (const actor of ["vector", "raze"] as const) {
    const actorKeys = result.filter((keyframe) => keyframe.actor === actor).sort((a, b) => a.frame - b.frame);
    let previous: RigPose | null = null;
    let leftAnchor: { x: number; y: number } | null = null;
    let rightAnchor: { x: number; y: number } | null = null;
    let stanceSide: "left" | "right" = "left";
    let stepTravel = 0;
    let lastDirection = 0;
    for (let index = 0; index < actorKeys.length; index += 1) {
      const keyframe = actorKeys[index];
      const pose = keyframe.pose;
      // Only explicitly manual anchors are immutable. Automatic anchors are rebuilt
      // after every pose edit so they cannot become stale and pin a foot in mid-air.
      if (keyframe.footLocksMode === "manual" && keyframe.footLocks && Object.keys(keyframe.footLocks).length > 0) {
        leftAnchor = keyframe.footLocks.leftFoot ? { ...keyframe.footLocks.leftFoot } : null;
        rightAnchor = keyframe.footLocks.rightFoot ? { ...keyframe.footLocks.rightFoot } : null;
        previous = pose;
        if (!leftAnchor && !rightAnchor) stepTravel = 0;
        continue;
      }
      const geometry = getRigGeometry(pose, actor);
      const leftFootGrounded = geometry.leftFoot.y >= FLOOR_Y - 22 && geometry.leftFoot.y <= FLOOR_Y + 14;
      const rightFootGrounded = geometry.rightFoot.y >= FLOOR_Y - 22 && geometry.rightFoot.y <= FLOOR_Y + 14;
      const grounded = pose.rootY >= FLOOR_Y - 14 && (leftFootGrounded || rightFootGrounded);
      const nextKey = actorKeys[index + 1];
      const takeoffNext = Boolean(grounded && nextKey && nextKey.pose.rootY < FLOOR_Y - 14);
      const isImpactReaction = /progressive target recoil|reaction follow-through/i.test(keyframe.label);
      if (isImpactReaction) {
        // A launch/recoil remains dynamically unpinned even during its final blend
        // into the landing pose. Plant only at the dedicated landing/recovery key.
        leftAnchor = null;
        rightAnchor = null;
        stepTravel = 0;
        previous = pose;
        keyframe.footLocks = { leftFoot: null, rightFoot: null };
        keyframe.footLocksMode = "automatic";
        continue;
      }
      if (!grounded || takeoffNext) {
        leftAnchor = null;
        rightAnchor = null;
        stepTravel = 0;
        previous = pose;
        keyframe.footLocks = { leftFoot: null, rightFoot: null };
        keyframe.footLocksMode = "automatic";
        continue;
      }
      const dx = previous ? pose.rootX - previous.rootX : 0;
      const direction = Math.sign(dx);
      if (!previous || previous.rootY < FLOOR_Y - 14) {
        leftAnchor = leftFootGrounded ? { ...geometry.leftFoot } : null;
        rightAnchor = rightFootGrounded ? { ...geometry.rightFoot } : null;
        stanceSide = leftAnchor ? "left" : "right";
        stepTravel = 0;
      } else if (Math.abs(dx) >= 2 && isLocomotionKeyframe(keyframe)) {
        if (direction !== 0 && lastDirection !== 0 && direction !== lastDirection) {
          stanceSide = stanceSide === "left" ? "right" : "left";
          stepTravel = 0;
        }
        stepTravel += Math.abs(dx);
        const hip = geometry.hip;
        const plantedAnchor = stanceSide === "left" ? leftAnchor : rightAnchor;
        const anchorTooFar = !plantedAnchor || Math.hypot(plantedAnchor.x - hip.x, plantedAnchor.y - hip.y) > 48;
        // Start a new step by releasing the old stance foot and planting the
        // opposite foot at its current world position. Never drag an anchor
        // across the floor to a new location.
        if (stepTravel >= 22 || anchorTooFar) {
          stanceSide = stanceSide === "left" ? "right" : "left";
          stepTravel = 0;
          if (stanceSide === "left") {
            leftAnchor = { ...geometry.leftFoot };
            rightAnchor = null;
          } else {
            rightAnchor = { ...geometry.rightFoot };
            leftAnchor = null;
          }
        } else if (stanceSide === "left") {
          rightAnchor = null;
        } else {
          leftAnchor = null;
        }
      } else if (Math.abs(dx) >= 2 && isDynamicTravelKeyframe(keyframe)) {
        // Combat lunges, recoil and knockback are not walking. Release the
        // ground pins so IK cannot drag a planted foot through an impact slide.
        leftAnchor = null;
        rightAnchor = null;
        stepTravel = 0;
      } else if (!leftAnchor && !rightAnchor) {
        leftAnchor = leftFootGrounded ? { ...geometry.leftFoot } : null;
        rightAnchor = rightFootGrounded ? { ...geometry.rightFoot } : null;
        stepTravel = 0;
      }
      lastDirection = direction || lastDirection;
      keyframe.footLocks = {
        leftFoot: leftAnchor ? { ...leftAnchor } : null,
        rightFoot: rightAnchor ? { ...rightAnchor } : null
      };
      keyframe.footLocksMode = "automatic";
      previous = pose;
    }
  }
  return result;
}

export function compileBeatsToKeyframes(beats: AnimationBeat[], durationFrames: number): RigKeyframe[] {
  const output: RigKeyframe[] = [];
  const actors: CharacterId[] = ["vector", "raze"];
  // Seed the compiler with opposing combat guards, not neutral editor defaults.
  // The first beat's anticipation keyframe can occupy frame 0 and replace the
  // standalone Start guard during keyframe de-duplication, so the state itself
  // must already be a readable, facing-aware guard pose.
  const state: Record<CharacterId, RigPose> = {
    vector: createGuardPose("vector", clonePose(DEFAULT_RIG_POSES.vector), DEFAULT_RIG_POSES.raze),
    raze: createGuardPose("raze", clonePose(DEFAULT_RIG_POSES.raze), DEFAULT_RIG_POSES.vector)
  };
  const lastEventEnd: Record<CharacterId, number> = { vector: 0, raze: 0 };

  for (const actor of actors) {
    output.push({ id: `${actor}-rest-0`, frame: 0, actor, label: "Start guard", easing: "linear", pose: createGuardPose(actor, state[actor]) });
  }

  const ordered = [...beats].sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame);
  for (const rawBeat of ordered) {
    const beat = normalizeBeatMetadata(rawBeat);
    const startFrame = clamp(Math.round(beat.startFrame), 0, Math.max(0, durationFrames - 1));
    const endFrame = clamp(Math.round(beat.endFrame), startFrame + 1, durationFrames);
    const span = Math.max(1, endFrame - startFrame);
    const phases = createMotionPhaseFrames(startFrame, endFrame, beat.contactRatio);
    const family = classifyMotionFamily(beat);
    const simultaneousLegacyBeat = beat.actor === "both";
    const simultaneousClash = beat.actionType === "clash" || simultaneousLegacyBeat && family === "clash";

    const eventActors: CharacterId[] = simultaneousLegacyBeat ? actors : [beat.actor as CharacterId];
    const targetActor = simultaneousLegacyBeat || beat.targetActor === "none"
      ? null
      : beat.targetActor ?? (beat.actor === "vector" ? "raze" : "vector");
    const actorsToAnimate = targetActor && targetActor !== beat.actor ? [...new Set([...eventActors, targetActor])] : eventActors;

    for (const actor of actorsToAnimate) {
      const opponent = actor === "vector" ? "raze" : "vector";
      state[actor] = addIdleMotion(output, actor, lastEventEnd[actor], startFrame, state[actor], state[opponent], `${beat.id}-gap`);
    }

    if (family === "stance" || beat.actionType === "stance") {
      for (const actor of eventActors) {
        const opponent = actor === "vector" ? "raze" : "vector";
        const guard = createGuardPose(actor, state[actor], state[opponent]);
        addIdleMotion(output, actor, startFrame, endFrame, guard, state[opponent], `${beat.id}-stance`);
        output.push({ id: `${beat.id}-${actor}-stance-end`, frame: endFrame, actor, label: `${beat.action} · guard settle`, easing: "ease-in-out", pose: guard });
        state[actor] = guard;
        lastEventEnd[actor] = endFrame;
      }
      continue;
    }

    const simultaneousClashActors = simultaneousLegacyBeat || simultaneousClash;
    if (simultaneousClashActors) {
      const staged: Partial<Record<CharacterId, RigPose>> = {};
      for (const actor of actors) {
        const opponent = actor === "vector" ? "raze" : "vector";
        const current = state[actor];
        const other = state[opponent];
        const choreography = simultaneousClash
          ? { ...beat, actionType: "clash" as const, trajectory: beat.trajectory ?? "direct" }
          : beat;
        const heuristic = actionPose(actor, choreography, current, other);
        const planned = simultaneousLegacyBeat
          ? (actor === "vector" ? beat.actorPose : beat.targetPose)
          : (beat.actor === actor ? beat.actorPose : beat.targetPose);
        const candidate = planned ? applyPlannedPose(heuristic, planned) : heuristic;
        const meaningful = isActionPoseMeaningful(current, candidate, family);
        const baseStrike = meaningful ? candidate : heuristic;
        staged[actor] = baseStrike;
      }

      if (simultaneousClash) {
        // Stage the pair as one composition before solving either striking arm.
        // Fitting each fighter against the other's original root independently can
        // make both cross through one another: the old code looked close by root
        // distance while the hands actually missed the hurtboxes.
        const vectorStart = state.vector.rootX;
        const razeStart = state.raze.rootX;
        const direction: 1 | -1 = razeStart >= vectorStart ? 1 : -1;
        const center = (vectorStart + razeStart) / 2;
        const separation = clamp(Math.abs(razeStart - vectorStart) * 0.5, 104, 124);
        staged.vector = { ...(staged.vector ?? state.vector), rootX: center - direction * separation / 2, facing: direction };
        staged.raze = { ...(staged.raze ?? state.raze), rootX: center + direction * separation / 2, facing: direction === 1 ? -1 : 1 };
        for (let pass = 0; pass < 3; pass += 1) {
          staged.vector = fitMeleeContactPose("vector", { ...beat, actionType: "clash" }, staged.vector, staged.raze, staged.vector, 0.35);
          staged.raze = fitMeleeContactPose("raze", { ...beat, actionType: "clash" }, staged.raze, staged.vector, staged.raze, 0.35);
        }
      } else {
        for (const actor of actors) {
          const opponent = actor === "vector" ? "raze" : "vector";
          staged[actor] = fitMeleeContactPose(actor, beat, state[actor], state[opponent], staged[actor] ?? state[actor], 0.5);
        }
      }

      for (const actor of actors) {
        const opponent = actor === "vector" ? "raze" : "vector";
        const current = state[actor];
        const strike = staged[actor] ?? current;
        const windup = createAnticipationPose(actor, beat, current, state[opponent]);
        const drive = interpolatePose(windup, strike, 0.72);
        const follow = createFollowThroughPose(actor, beat, strike, state[opponent]);
        const nextActorBeat = ordered.find((candidate) => (candidate.actor === actor || candidate.actor === "both") && candidate.startFrame >= endFrame);
        const continuesAirCombo = Boolean(nextActorBeat && nextActorBeat.startFrame - endFrame <= 6 && isAirborneFollowUp(nextActorBeat));
        const shouldLandActor = follow.rootY < FLOOR_Y - 14 && !continuesAirCombo;
        const recovery = shouldLandActor
          ? createLandingPose(actor, follow, state[opponent])
          : createRecoveryPose(actor, follow, state[opponent]);
        output.push({ id: `${beat.id}-${actor}-anticipation`, frame: phases.anticipation, actor, label: `${beat.action} · anticipation`, easing: "linear", pose: current, overlap: true });
        output.push({ id: `${beat.id}-${actor}-windup`, frame: phases.windup, actor, label: `${beat.action} · wind-up`, easing: "linear", pose: windup, overlap: true });
        output.push({ id: `${beat.id}-${actor}-drive`, frame: phases.drive, actor, label: `${beat.action} · acceleration`, easing: "linear", pose: drive, overlap: true, motionCurve: motionPathCurve(windup, drive, 16) });
        const breakdownFrame = Math.floor((phases.drive + phases.contact) / 2);
        const hasBreakdownFrame = breakdownFrame > phases.drive && breakdownFrame < phases.contact;
        const breakdown = hasBreakdownFrame ? createBreakdownPose(actor, beat, drive, strike, state[opponent]) : null;
        if (breakdown && hasBreakdownFrame) output.push({ id: `${beat.id}-${actor}-breakdown`, frame: breakdownFrame, actor, label: `${beat.action} · breakdown`, easing: "linear", pose: breakdown, overlap: true, motionCurve: motionPathCurve(drive, breakdown, 4) });
        output.push({ id: `${beat.id}-${actor}-contact`, frame: phases.contact, actor, label: `${beat.action} · contact`, easing: "linear", pose: strike, overlap: true, motionCurve: motionPathCurve(breakdown ?? drive, strike, 10) });
        output.push({ id: `${beat.id}-${actor}-follow`, frame: phases.followThrough, actor, label: `${beat.action} · follow-through`, easing: "linear", pose: follow, overlap: true, motionCurve: motionPathCurve(strike, follow, 4) });
        if (shouldLandActor) appendLandingTransitionFrames(output, actor, beat, phases.followThrough, phases.recovery, follow, recovery);
        output.push({
          id: `${beat.id}-${actor}-recover`, frame: phases.recovery, actor,
          label: shouldLandActor ? `${beat.action} · landing recovery` : `${beat.action} · recovery guard`,
          easing: "linear", pose: recovery, overlap: true,
          ...(shouldLandActor && phases.recovery - phases.followThrough <= 1 ? { motionCurve: motionPathCurve(follow, recovery, 12) } : {})
        });
        state[actor] = recovery;
        lastEventEnd[actor] = endFrame;
      }
      continue;
    }

    if (beat.actor === "both") continue;
    const actor = beat.actor as CharacterId;
    const current = state[actor];
    const opponentPose = targetActor ? state[targetActor] : null;
    const heuristic = actionPose(actor, beat, current, opponentPose);
    const plannedCandidate = beat.actorPose ? applyPlannedPose(heuristic, beat.actorPose) : heuristic;
    const strikeBase = isActionPoseMeaningful(current, plannedCandidate, family) ? plannedCandidate : heuristic;
    const strike = fitMeleeContactPose(actor, beat, current, opponentPose, strikeBase);
    const windup = createAnticipationPose(actor, beat, current, opponentPose);
    const drive = interpolatePose(windup, strike, 0.72);
    const follow = createFollowThroughPose(actor, beat, strike, opponentPose);
    const nextActorBeat = ordered.find((candidate) => (candidate.actor === actor || candidate.actor === "both") && candidate.startFrame >= endFrame);
    const continuesAirCombo = Boolean(nextActorBeat && nextActorBeat.startFrame - endFrame <= 6 && isAirborneFollowUp(nextActorBeat));
    const shouldLandActor = follow.rootY < FLOOR_Y - 14 && !continuesAirCombo;
    const opponentForLanding = opponentPose ?? state[actor === "vector" ? "raze" : "vector"];
    const recovery = shouldLandActor
      ? createLandingPose(actor, follow, opponentForLanding)
      : createRecoveryPose(actor, follow, opponentPose);

    output.push({ id: `${beat.id}-${actor}-anticipation`, frame: phases.anticipation, actor, label: `${beat.action} · anticipation`, easing: "linear", pose: current, overlap: true });
    output.push({ id: `${beat.id}-${actor}-windup`, frame: phases.windup, actor, label: `${beat.action} · wind-up`, easing: "linear", pose: windup, overlap: true });
    output.push({ id: `${beat.id}-${actor}-drive`, frame: phases.drive, actor, label: `${beat.action} · acceleration`, easing: "linear", pose: drive, overlap: true, motionCurve: motionPathCurve(windup, drive, beat.trajectory === "jump" ? 36 : beat.trajectory === "arc" ? 26 : 10) });
    const breakdownFrame = Math.floor((phases.drive + phases.contact) / 2);
    const hasBreakdownFrame = breakdownFrame > phases.drive && breakdownFrame < phases.contact;
    const breakdown = hasBreakdownFrame ? createBreakdownPose(actor, beat, drive, strike, opponentPose) : null;
    if (breakdown && hasBreakdownFrame) output.push({ id: `${beat.id}-${actor}-breakdown`, frame: breakdownFrame, actor, label: `${beat.action} · breakdown`, easing: "linear", pose: breakdown, overlap: true, motionCurve: motionPathCurve(drive, breakdown, beat.trajectory === "jump" ? 16 : beat.trajectory === "arc" ? 12 : 3) });
    output.push({ id: `${beat.id}-${actor}-contact`, frame: phases.contact, actor, label: `${beat.action} · contact`, easing: "linear", pose: strike, overlap: true, motionCurve: motionPathCurve(breakdown ?? drive, strike, beat.trajectory === "jump" ? 46 : beat.trajectory === "arc" ? 34 : 8) });
    output.push({ id: `${beat.id}-${actor}-follow`, frame: phases.followThrough, actor, label: `${beat.action} · follow-through`, easing: "linear", pose: follow, overlap: true, motionCurve: motionPathCurve(strike, follow, 6) });
    if (shouldLandActor) appendLandingTransitionFrames(output, actor, beat, phases.followThrough, phases.recovery, follow, recovery);
    output.push({
      id: `${beat.id}-${actor}-recover`, frame: phases.recovery, actor,
      label: shouldLandActor ? `${beat.action} · landing recovery` : `${beat.action} · recovery guard`,
      easing: "linear", pose: recovery, overlap: true,
      ...(shouldLandActor && phases.recovery - phases.followThrough <= 1 ? { motionCurve: motionPathCurve(follow, recovery, 12) } : {})
    });
    state[actor] = recovery;
    lastEventEnd[actor] = endFrame;

    if (targetActor && targetActor !== actor && beat.reaction && beat.reaction !== "none") {
      const targetCurrent = state[targetActor];
      const brace = createGuardPose(targetActor, targetCurrent, strike);
      const heuristicResponse = createReactionPose(targetActor, targetCurrent, strike, beat.reaction, beat.impact);
      const plannedResponse = beat.targetPose
        ? {
            ...applyPlannedPose(heuristicResponse, beat.targetPose),
            // Target snapshots contain absolute world roots from the AI's plan.
            // Preserve the compiler's bounded physical displacement; otherwise a
            // stale/inconsistent snapshot can teleport the target at first recoil.
            rootX: heuristicResponse.rootX,
            rootY: heuristicResponse.rootY
          }
        : heuristicResponse;
      // AI target snapshots are full poses, not necessarily reaction poses. Compare
      // them with the neutral character rig, not the compiler's new guarded start;
      // otherwise a neutral snapshot can look like a meaningful guard-to-neutral
      // change and erase the deterministic recoil fallback.
      const aiTargetPoseIsMeaningful = Boolean(
        beat.targetPose
        && hasVisiblePoseChange(DEFAULT_RIG_POSES[targetActor], beat.targetPose)
        && isActionPoseMeaningful(DEFAULT_RIG_POSES[targetActor], beat.targetPose, "reaction")
      );
      const response = aiTargetPoseIsMeaningful ? plannedResponse : heuristicResponse;
      // Spread impact displacement over the reaction window and begin blending into
      // the landing pose before the final frame. The old implementation held a high
      // airborne leg pose until recovery, then ran IK to the floor in one frame; this
      // caused a visible snap/teleport even though root motion itself was smooth.
      const reactionSpan = Math.max(1, phases.recovery - phases.contact);
      const hasAirborneImpact = beat.reaction === "launch" || beat.reaction === "heavy-recoil";
      const landingPose = hasAirborneImpact
        ? createLandingPose(targetActor, { ...response, rootY: FLOOR_Y }, strike)
        : createRecoveryPose(targetActor, response, strike);
      output.push({ id: `${beat.id}-${targetActor}-brace`, frame: phases.contact, actor: targetActor, label: `${beat.action} · target brace at contact`, easing: "linear", pose: brace });
      let targetFollow: RigPose = response;
      const reactionLastFrame = Math.max(phases.contact + 1, phases.recovery - 1);
      const reactionDenominator = Math.max(1, reactionLastFrame - phases.contact);
      const smoothstep = (value: number) => {
        const t = clamp(value, 0, 1);
        return t * t * (3 - 2 * t);
      };
      for (let frame = phases.contact + 1; frame < phases.recovery; frame += 1) {
        const t = clamp((frame - phases.contact) / reactionDenominator, 0, 1);
        const progress = 0.02 + 0.96 * t;
        let reactionStep = blendPose(brace, response, progress);
        if (hasAirborneImpact) {
          // The launch arc reaches its apex early and descends into a prepared
          // landing over the last part of the beat instead of snapping at recovery.
          const arc = 4 * t * (1 - t);
          const launchLift = clamp(28 + beat.impact * 7 + Math.max(0, FLOOR_Y - brace.rootY) * 0.12, 30, 82);
          reactionStep.rootY = clamp(brace.rootY - launchLift * arc, 250, FLOOR_Y);
          reactionStep.deformX = 1.08;
          reactionStep.deformY = 0.92;
          // Begin descent earlier and distribute the IK landing blend across all
          // available reaction frames; a late 50% blend produced a large final
          // knee-angle jump on short 4–5 frame recoil windows.
          const landingBlend = clamp((t - 0.08) / 0.92, 0, 1);
          const horizontalProgressRoot = reactionStep.rootX;
          reactionStep = blendPose(reactionStep, landingPose, landingBlend);
          // The reaction progress already moves rootX from brace to recoil. A
          // second blend toward the landing pose must not advance horizontal travel
          // a second time on the same frame; that produced 60 px/frame teleports.
          reactionStep.rootX = horizontalProgressRoot;
        } else {
          // Even a grounded recoil should settle over multiple frames; otherwise
          // the target changes from a full recoil pose to guard in a single frame.
          const settleBlend = clamp((t - 0.16) / 0.84, 0, 1);
          const horizontalProgressRoot = reactionStep.rootX;
          reactionStep = blendPose(reactionStep, landingPose, settleBlend);
          reactionStep.rootX = horizontalProgressRoot;
        }
        const isFollowThrough = frame === phases.followThrough;
        const pose = isFollowThrough ? targetFollowThroughPose(reactionStep, strike, beat) : reactionStep;
        if (isFollowThrough) targetFollow = pose;
        output.push({
          id: isFollowThrough
            ? `${beat.id}-${targetActor}-reaction-follow`
            : frame === phases.contact + 1
              ? `${beat.id}-${targetActor}-reaction`
              : `${beat.id}-${targetActor}-reaction-frame-${frame}`,
          frame,
          actor: targetActor,
          label: isFollowThrough ? `${beat.action} · reaction follow-through` : `${beat.action} · progressive target recoil`,
          easing: "linear",
          pose,
          overlap: true
        });
      }
      const targetRecovery = landingPose;
      output.push({ id: `${beat.id}-${targetActor}-recover`, frame: phases.recovery, actor: targetActor, label: hasAirborneImpact ? `${beat.action} · target landing / recovery` : `${beat.action} · target recovery`, easing: "linear", pose: targetRecovery, overlap: true });
      state[targetActor] = targetRecovery;
      lastEventEnd[targetActor] = endFrame;
    }
  }

  for (const actor of actors) {
    const opponent = actor === "vector" ? "raze" : "vector";
    // The outro starts on the frame after the last authored event. Starting on the
    // same frame causes the dedupe pass to overwrite recovery/landing keyframes.
    const outroStart = lastEventEnd[actor] > 0 ? lastEventEnd[actor] + 1 : 0;
    addIdleMotion(output, actor, outroStart, durationFrames, state[actor], state[opponent], `${actor}-outro`);
    const actorFrames = output.filter((keyframe) => keyframe.actor === actor).sort((a, b) => a.frame - b.frame);
    const last = actorFrames[actorFrames.length - 1];
    if (!last || last.frame < durationFrames) {
      output.push({ id: `${actor}-rest-end`, frame: durationFrames, actor, label: "End guard", easing: "linear", pose: createGuardPose(actor, last?.pose ?? DEFAULT_RIG_POSES[actor], state[opponent]) });
    }
  }

  const deduped = new Map<string, RigKeyframe>();
  output.forEach((keyframe) => deduped.set(`${keyframe.actor}:${keyframe.frame}`, keyframe));
  const orderedKeyframes = [...deduped.values()].sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor));
  return applyAutomaticFootPlanting(orderedKeyframes);
}

export function ensureRigKeyframes(keyframes: RigKeyframe[] | undefined, beats: AnimationBeat[], durationFrames: number): RigKeyframe[] {
  if (keyframes?.length) {
    const normalized = keyframes.map((keyframe) => {
      const pose: RigPose = { ...DEFAULT_RIG_POSES[keyframe.actor], ...keyframe.pose };
      // Older IK builds allowed arm/leg angles wider than the current editor controls.
      // Normalize those saved values once at the editor boundary to avoid slider mismatch.
      for (const joint of RIG_JOINTS) {
        if (joint.key === "rootX" || joint.key === "rootY") continue;
        const value = pose[joint.key];
        const fallback = rigJointValue(DEFAULT_RIG_POSES[keyframe.actor], joint.key);
        pose[joint.key] = typeof value === "number" && Number.isFinite(value)
          ? clamp(value, joint.min, joint.max)
          : fallback;
      }
      return {
        ...keyframe,
        footLocksMode: inferFootLocksMode(keyframe),
        frame: clamp(Number.isFinite(keyframe.frame) ? Math.round(keyframe.frame) : 0, 0, durationFrames),
        pose
      };
    }).sort((a, b) => a.frame - b.frame);
    return applyAutomaticFootPlanting(normalized);
  }
  return compileBeatsToKeyframes(beats, durationFrames);
}

export function makeRigKeyframe(actor: CharacterId, frame: number, pose: RigPose, label?: string): RigKeyframe {
  return {
    id: `kf-${actor}-${Math.round(frame)}-${Math.random().toString(36).slice(2, 7)}`,
    frame: Math.round(frame),
    actor,
    label: label?.trim() || `${actor.toUpperCase()} pose`,
    easing: "ease-in-out",
    pose: clonePose(pose),
    footLocksMode: "manual"
  };
}

export function updatePoseValue(pose: RigPose, key: keyof RigPose, value: number): RigPose {
  if (!Number.isFinite(value)) return clonePose(pose);
  const joint = RIG_JOINTS.find((item) => item.key === key);
  if (joint) return { ...pose, [key]: clamp(value, joint.min, joint.max) };
  const auxiliary: Partial<Record<keyof RigPose, { min: number; max: number }>> = {
    leftFootRoll: { min: -70, max: 70 }, rightFootRoll: { min: -70, max: 70 },
    leftToeAngle: { min: -70, max: 70 }, rightToeAngle: { min: -70, max: 70 },
    neckRotation: { min: -65, max: 65 }, pelvisRotation: { min: -65, max: 65 },
    leftWristRotation: { min: -100, max: 100 }, rightWristRotation: { min: -100, max: 100 },
    leftAnkleRotation: { min: -70, max: 70 }, rightAnkleRotation: { min: -70, max: 70 }
  };
  const limits = auxiliary[key];
  return limits ? { ...pose, [key]: clamp(value, limits.min, limits.max) } : clonePose(pose);
}
