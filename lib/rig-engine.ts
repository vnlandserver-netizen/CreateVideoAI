import type { AnimationBeat, CharacterId, EasingName, FootLocks, RigKeyframe, RigPose } from "@/lib/types";
import { applyFootLocks } from "@/lib/rig-geometry";

export const FPS = 24;
export const CANVAS_WIDTH = 960;
export const CANVAS_HEIGHT = 540;
export const FLOOR_Y = 416;

export const DEFAULT_RIG_POSES: Record<CharacterId, RigPose> = {
  vector: {
    rootX: 315, rootY: FLOOR_Y, rootRotation: 0, headRotation: 0, torsoRotation: 0,
    leftUpperArm: -54, leftForearm: -24, rightUpperArm: 58, rightForearm: 28,
    leftThigh: -18, leftShin: -8, rightThigh: 22, rightShin: 12
  },
  raze: {
    rootX: 665, rootY: FLOOR_Y, rootRotation: 0, headRotation: 0, torsoRotation: 0,
    leftUpperArm: -58, leftForearm: -28, rightUpperArm: 54, rightForearm: 24,
    leftThigh: -22, leftShin: -12, rightThigh: 18, rightShin: 8
  }
};

export const RIG_JOINTS: Array<{ key: keyof RigPose; label: string; min: number; max: number; unit: "deg" | "px" }> = [
  { key: "rootX", label: "Root X", min: 80, max: 880, unit: "px" },
  { key: "rootY", label: "Root Y", min: 250, max: 460, unit: "px" },
  { key: "rootRotation", label: "Root rotation", min: -65, max: 65, unit: "deg" },
  { key: "headRotation", label: "Head", min: -90, max: 90, unit: "deg" },
  { key: "torsoRotation", label: "Torso", min: -90, max: 90, unit: "deg" },
  { key: "leftUpperArm", label: "Left upper arm", min: -160, max: 160, unit: "deg" },
  { key: "leftForearm", label: "Left forearm", min: -160, max: 160, unit: "deg" },
  { key: "rightUpperArm", label: "Right upper arm", min: -160, max: 160, unit: "deg" },
  { key: "rightForearm", label: "Right forearm", min: -160, max: 160, unit: "deg" },
  { key: "leftThigh", label: "Left thigh", min: -150, max: 150, unit: "deg" },
  { key: "leftShin", label: "Left shin", min: -150, max: 150, unit: "deg" },
  { key: "rightThigh", label: "Right thigh", min: -150, max: 150, unit: "deg" },
  { key: "rightShin", label: "Right shin", min: -150, max: 150, unit: "deg" }
];

const clonePose = (pose: RigPose): RigPose => ({ ...pose });
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function applyEasing(progress: number, easing: EasingName): number {
  const t = clamp(progress, 0, 1);
  switch (easing) {
    case "ease-in": return t * t;
    case "ease-out": return 1 - (1 - t) * (1 - t);
    case "ease-in-out": return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    default: return t;
  }
}

const ANGLE_KEYS = new Set<keyof RigPose>([
  "rootRotation", "headRotation", "torsoRotation",
  "leftUpperArm", "leftForearm", "rightUpperArm", "rightForearm",
  "leftThigh", "leftShin", "rightThigh", "rightShin"
]);

function shortestAngleLerp(from: number, to: number, progress: number): number {
  const delta = ((to - from + 540) % 360) - 180;
  return from + delta * progress;
}

export function interpolatePose(from: RigPose, to: RigPose, progress: number): RigPose {
  const output = {} as RigPose;
  const t = clamp(progress, 0, 1);
  (Object.keys(from) as Array<keyof RigPose>).forEach((key) => {
    output[key] = ANGLE_KEYS.has(key)
      ? shortestAngleLerp(from[key], to[key], t)
      : lerp(from[key], to[key], t);
  });
  return output;
}

function evaluateFootLocks(left: RigKeyframe, right: RigKeyframe | null, progress: number): FootLocks | undefined {
  const source = left.footLocks;
  if (!source && !right?.footLocks) return undefined;
  const output: FootLocks = {};
  const keys = ["leftFoot", "rightFoot"] as const;
  for (const key of keys) {
    const from = source?.[key];
    const to = right?.footLocks?.[key];
    if (progress >= 1 && right?.footLocks && key in right.footLocks) {
      output[key] = to ?? null;
    } else if (from) {
      output[key] = to
        ? { x: lerp(from.x, to.x, progress), y: lerp(from.y, to.y, progress) }
        : { ...from };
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
  return evaluateFootLocks(left, right, (frame - left.frame) / (right.frame - left.frame));
}

export function evaluateRigPose(keyframes: RigKeyframe[], actor: CharacterId, frame: number): RigPose {
  const sorted = keyframes.filter((keyframe) => keyframe.actor === actor).sort((a, b) => a.frame - b.frame);
  if (!sorted.length) return clonePose(DEFAULT_RIG_POSES[actor]);
  if (frame <= sorted[0].frame) return applyFootLocks(clonePose(sorted[0].pose), actor, sorted[0].footLocks);
  if (frame >= sorted[sorted.length - 1].frame) {
    const last = sorted[sorted.length - 1];
    return applyFootLocks(clonePose(last.pose), actor, last.footLocks);
  }

  const rightIndex = sorted.findIndex((keyframe) => keyframe.frame >= frame);
  const right = sorted[rightIndex];
  const left = sorted[Math.max(0, rightIndex - 1)];
  if (!right || !left || right.frame === left.frame) {
    const chosen = right ?? left;
    return chosen ? applyFootLocks(clonePose(chosen.pose), actor, chosen.footLocks) : clonePose(DEFAULT_RIG_POSES[actor]);
  }
  const rawProgress = (frame - left.frame) / (right.frame - left.frame);
  const eased = applyEasing(rawProgress, right.easing);
  const pose = interpolatePose(left.pose, right.pose, eased);
  return applyFootLocks(pose, actor, evaluateFootLocks(left, right, rawProgress));
}

function actionPose(actor: CharacterId, actionText: string, current: RigPose, targetDistance: number, intensity: number): RigPose {
  const action = actionText.toLowerCase();
  const pose = clonePose(current);
  const direction = actor === "vector" ? 1 : -1;
  const isDash = /dash|rush|burst|charge|overdrive|lunge/.test(action);
  const isDodge = /dodge|evade|duck|slide|slip|roll/.test(action);
  const isKick = /kick|sweep|knee/.test(action);
  const isBlock = /block|guard|parry|deflect/.test(action);
  const isRecoil = /recoil|knockback|launch|thrown|stagger|fall/.test(action);
  const isJump = /jump|air|aerial|leap|rising/.test(action);
  const isClash = /clash|collision|exchange|combo|rapid/.test(action);
  const isNeutral = /\b(stance|ready|reset|hold|wait|idle|measure|footwork|circle|approach|retreat)\b/.test(action)
    && !isDash && !isDodge && !isKick && !isBlock && !isRecoil && !isJump && !isClash;
  const power = clamp(intensity, 1, 5);

  if (isNeutral) {
    const stance = DEFAULT_RIG_POSES[actor];
    pose.rootY = FLOOR_Y;
    pose.rootRotation = 0;
    pose.torsoRotation = 0;
    pose.headRotation = 0;
    pose.leftUpperArm = stance.leftUpperArm;
    pose.leftForearm = stance.leftForearm;
    pose.rightUpperArm = stance.rightUpperArm;
    pose.rightForearm = stance.rightForearm;
    pose.leftThigh = stance.leftThigh;
    pose.leftShin = stance.leftShin;
    pose.rightThigh = stance.rightThigh;
    pose.rightShin = stance.rightShin;
    return pose;
  }

  if (isDash) {
    pose.rootX = clamp(current.rootX + direction * 105, 100, 860);
    pose.torsoRotation = direction * -12;
    pose.rightUpperArm = 94;
    pose.rightForearm = 103;
    pose.leftUpperArm = -115;
    pose.leftForearm = -88;
    pose.leftThigh = -62;
    pose.leftShin = -78;
    pose.rightThigh = 58;
    pose.rightShin = 82;
  } else if (isDodge) {
    pose.rootX = clamp(current.rootX - direction * 62, 100, 860);
    pose.rootY = FLOOR_Y + 4;
    pose.rootRotation = direction * -13;
    pose.torsoRotation = direction * -18;
    pose.headRotation = direction * 12;
    pose.leftUpperArm = -105;
    pose.leftForearm = -125;
    pose.rightUpperArm = 110;
    pose.rightForearm = 125;
    pose.leftThigh = -60;
    pose.leftShin = -95;
    pose.rightThigh = 50;
    pose.rightShin = 82;
  } else if (isRecoil) {
    pose.rootX = clamp(current.rootX - direction * (48 + power * 13), 100, 860);
    pose.rootY = FLOOR_Y - (power >= 4 ? 22 : 0);
    pose.rootRotation = direction * -18;
    pose.torsoRotation = direction * -24;
    pose.headRotation = direction * 18;
    pose.leftUpperArm = -145;
    pose.leftForearm = -120;
    pose.rightUpperArm = 145;
    pose.rightForearm = 120;
    pose.leftThigh = -72;
    pose.leftShin = -105;
    pose.rightThigh = 70;
    pose.rightShin = 105;
  } else if (isKick) {
    pose.rootX = clamp(current.rootX + direction * 24, 100, 860);
    pose.torsoRotation = direction * -10;
    pose.rightUpperArm = isBlock ? 78 : 92;
    pose.rightForearm = isBlock ? 118 : 65;
    pose.leftUpperArm = isBlock ? -78 : -85;
    pose.leftForearm = isBlock ? -118 : -105;
    pose.rightThigh = 96;
    pose.rightShin = 58;
    pose.leftThigh = -35;
    pose.leftShin = -14;
  } else if (isBlock) {
    pose.rightUpperArm = 78;
    pose.rightForearm = 118;
    pose.leftUpperArm = -78;
    pose.leftForearm = -118;
    pose.torsoRotation = direction * -6;
  } else if (isJump) {
    pose.rootY = FLOOR_Y - 82;
    pose.rootRotation = direction * 9;
    pose.leftUpperArm = -105;
    pose.rightUpperArm = 105;
    pose.leftThigh = -65;
    pose.leftShin = -80;
    pose.rightThigh = 65;
    pose.rightShin = 80;
  } else if (isClash) {
    pose.rootX = clamp(current.rootX + direction * 24, 100, 860);
    pose.torsoRotation = direction * -14;
    pose.rightUpperArm = 88;
    pose.rightForearm = 105;
    pose.leftUpperArm = -88;
    pose.leftForearm = -105;
    pose.leftThigh = -35;
    pose.rightThigh = 35;
  } else {
    // Default fast strike / punch / counter.
    pose.rootX = clamp(current.rootX + direction * Math.min(42, targetDistance * 0.08), 100, 860);
    pose.torsoRotation = direction * -15;
    pose.rightUpperArm = 103;
    pose.rightForearm = 118;
    pose.leftUpperArm = -78;
    pose.leftForearm = -95;
    pose.leftThigh = -27;
    pose.rightThigh = 32;
  }
  return pose;
}

function recoveryPose(active: RigPose, actor: CharacterId): RigPose {
  const stance = DEFAULT_RIG_POSES[actor];
  return {
    ...stance,
    rootX: lerp(stance.rootX, active.rootX, 0.52),
    rootY: FLOOR_Y,
    rootRotation: 0,
    torsoRotation: 0,
    headRotation: 0
  };
}

export function compileBeatsToKeyframes(beats: AnimationBeat[], durationFrames: number): RigKeyframe[] {
  const output: RigKeyframe[] = [];
  const actors: CharacterId[] = ["vector", "raze"];
  const state: Record<CharacterId, RigPose> = {
    vector: clonePose(DEFAULT_RIG_POSES.vector),
    raze: clonePose(DEFAULT_RIG_POSES.raze)
  };

  for (const actor of actors) {
    output.push({ id: `${actor}-rest-0`, frame: 0, actor, label: "Start stance", easing: "linear", pose: clonePose(state[actor]) });
  }

  const ordered = [...beats].sort((a, b) => a.startFrame - b.startFrame);
  for (const beat of ordered) {
    const beatActors: CharacterId[] = beat.actor === "both" ? actors : [beat.actor];
    const midpoint = clamp(Math.round(beat.startFrame + (beat.endFrame - beat.startFrame) * 0.42), 0, durationFrames);
    const impactFrame = clamp(Math.round(beat.startFrame + (beat.endFrame - beat.startFrame) * 0.68), 0, durationFrames);
    for (const actor of beatActors) {
      const current = state[actor];
      const beatText = `${beat.action} ${beat.move}`.toLowerCase();
      const active = actionPose(actor, beatText, current, Math.abs(state.vector.rootX - state.raze.rootX), beat.impact);
      // Both-actor beats preserve neutral/ready actions. Combat exchanges stage
      // VECTOR as the initiator and RAZE as a block or recoil response.
      const isNeutralBeat = /\b(stance|ready|reset|hold|wait|idle|measure|footwork|circle|approach|retreat)\b/.test(beatText)
        && !/\b(dash|rush|burst|charge|overdrive|lunge|dodge|evade|duck|slide|slip|roll|kick|sweep|knee|block|guard|parry|deflect|recoil|knockback|launch|thrown|stagger|fall|jump|air|aerial|leap|rising|clash|collision|exchange|combo|rapid)\b/.test(beatText);
      const staged = beat.actor === "both" && actor === "raze"
        ? actionPose(actor, isNeutralBeat ? "neutral stance" : /clash|collision|exchange/.test(beatText) ? "block clash" : "recoil counter", current, 0, beat.impact)
        : active;
      const recovery = recoveryPose(staged, actor);
      const startFrame = clamp(beat.startFrame, 0, durationFrames);
      const endFrame = clamp(beat.endFrame, startFrame, durationFrames);
      output.push({ id: `${beat.id}-${actor}-prep`, frame: startFrame, actor, label: `${beat.action} · prep`, easing: "ease-out", pose: clonePose(current) });
      output.push({ id: `${beat.id}-${actor}-action`, frame: midpoint, actor, label: `${beat.action} · action`, easing: "ease-in", pose: clonePose(staged) });
      output.push({ id: `${beat.id}-${actor}-impact`, frame: impactFrame, actor, label: `${beat.action} · impact`, easing: "ease-out", pose: clonePose(staged) });
      output.push({ id: `${beat.id}-${actor}-recover`, frame: endFrame, actor, label: `${beat.action} · recover`, easing: "ease-in-out", pose: clonePose(recovery) });
      state[actor] = recovery;
    }
  }

  for (const actor of actors) {
    const actorFrames = output.filter((keyframe) => keyframe.actor === actor).sort((a, b) => a.frame - b.frame || a.id.localeCompare(b.id));
    const last = actorFrames[actorFrames.length - 1];
    if (!last || last.frame < durationFrames) {
      output.push({ id: `${actor}-rest-end`, frame: durationFrames, actor, label: "End stance", easing: "linear", pose: clonePose(last?.pose ?? DEFAULT_RIG_POSES[actor]) });
    }
  }

  // Multiple keyframes can share the same frame when beats touch. Keep the last authored pose per actor/frame.
  const deduped = new Map<string, RigKeyframe>();
  output.forEach((keyframe) => deduped.set(`${keyframe.actor}:${keyframe.frame}`, keyframe));
  return [...deduped.values()].sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor));
}

export function ensureRigKeyframes(keyframes: RigKeyframe[] | undefined, beats: AnimationBeat[], durationFrames: number): RigKeyframe[] {
  if (keyframes?.length) {
    return keyframes.map((keyframe) => ({
      ...keyframe,
      frame: clamp(Math.round(keyframe.frame), 0, durationFrames),
      pose: { ...DEFAULT_RIG_POSES[keyframe.actor], ...keyframe.pose }
    })).sort((a, b) => a.frame - b.frame);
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
    pose: clonePose(pose)
  };
}

export function updatePoseValue(pose: RigPose, key: keyof RigPose, value: number): RigPose {
  const next = { ...pose, [key]: value };
  next.rootX = clamp(next.rootX, 80, 880);
  next.rootY = clamp(next.rootY, 250, 460);
  return next;
}
