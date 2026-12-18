import type { AnimationBeat, CharacterId, CharacterProportions, EasingName, FootLocks, ReactionType, RigKeyframe, RigPose } from "@/lib/types";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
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

export function evaluateRigPose(keyframes: RigKeyframe[], actor: CharacterId, frame: number, proportions?: CharacterProportions): RigPose {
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
  const eased = applyEasing(rawProgress, right.easing);
  const pose = interpolatePose(left.pose, right.pose, eased);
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
  return applyFootLocks(pose, actor, evaluateFootLocks(left, right, rawProgress), proportions);
}

function actionPose(
  actor: CharacterId,
  beat: AnimationBeat,
  current: RigPose,
  targetPose: RigPose | null
): RigPose {
  const metadata = normalizeBeatMetadata(beat);
  const action = `${beat.action} ${beat.move}`.toLowerCase();
  const pose = clonePose(current);
  const facing = targetPose ? (targetPose.rootX >= current.rootX ? 1 : -1) : actor === "vector" ? 1 : -1;
  const frontArm = facing > 0 ? "right" : "left";
  const rearArm = facing > 0 ? "left" : "right";
  const frontLeg = facing > 0 ? "right" : "left";
  const rearLeg = facing > 0 ? "left" : "right";
  const power = clamp(beat.impact, 1, 5);
  const isDash = metadata.trajectory === "dash" || /dash|rush|burst|charge|overdrive|lunge/.test(action);
  const isDodge = metadata.trajectory === "backstep" || /dodge|evade|duck|slide|slip|roll/.test(action);
  const isKick = /kick|sweep|knee|stomp/.test(action) || metadata.trajectory === "sweep";
  const isDefense = metadata.actionType === "defense" || /block|guard|parry|deflect/.test(action);
  const isJump = metadata.trajectory === "jump" || /jump|air|aerial|leap|rising/.test(action);

  if (metadata.actionType === "stance" || /\b(stance|ready|reset|hold|wait|idle|measure|footwork|circle|approach|retreat)\b/.test(action) && !isDash && !isDodge) {
    const stance = DEFAULT_RIG_POSES[actor];
    return { ...stance, rootX: current.rootX, rootY: FLOOR_Y };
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

  if (isDodge) {
    pose.rootX = clamp(current.rootX - facing * 62, 90, 870);
    pose.rootY = FLOOR_Y - (metadata.trajectory === "backstep" ? 0 : 10);
    pose.rootRotation = -facing * 12;
    pose.torsoRotation = -facing * 18;
    pose.headRotation = facing * 10;
    pose[`${frontArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? 108 : -108;
    pose[`${frontArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? 128 : -128;
    pose[`${rearArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? -105 : 105;
    pose[`${rearArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? -120 : 120;
    return pose;
  }

  if (isDash || metadata.actionType === "movement") {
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
    if (isJump || metadata.trajectory === "jump") pose.rootY = FLOOR_Y - 72;
    return pose;
  }

  if (isJump) {
    pose.rootY = FLOOR_Y - 82;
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
    pose.rootX = clamp(current.rootX + facing * 22, 90, 870);
    pose.torsoRotation = -facing * 12;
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

  // Default direct/arc attack: lead arm reaches toward the target, rear arm balances.
  pose.rootX = clamp(current.rootX + facing * Math.min(34, Math.abs((targetPose?.rootX ?? current.rootX) - current.rootX) * 0.12), 90, 870);
  pose.torsoRotation = -facing * (metadata.trajectory === "arc" ? 20 : 15);
  pose[`${frontArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? 104 : -104;
  pose[`${frontArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? 122 : -122;
  pose[`${rearArm}UpperArm` as "rightUpperArm" | "leftUpperArm"] = facing > 0 ? -78 : 78;
  pose[`${rearArm}Forearm` as "rightForearm" | "leftForearm"] = facing > 0 ? -96 : 96;
  pose[`${frontLeg}Thigh` as "rightThigh" | "leftThigh"] = 30;
  pose[`${rearLeg}Thigh` as "rightThigh" | "leftThigh"] = -26;
  if (metadata.actionType === "environment") pose.rootY = FLOOR_Y - (power >= 4 ? 18 : 6);
  return pose;
}

function applyPlannedPose(base: RigPose, planned: RigPose | undefined): RigPose {
  if (!planned) return clonePose(base);
  const pose = { ...base, ...planned };
  for (const joint of RIG_JOINTS) {
    const value = pose[joint.key];
    pose[joint.key] = Number.isFinite(value) ? clamp(value, joint.min, joint.max) : base[joint.key];
  }
  return pose;
}

function reactionPose(actor: CharacterId, current: RigPose, attacker: RigPose, reaction: ReactionType, intensity: number): RigPose {
  const pose = clonePose(current);
  const away = current.rootX >= attacker.rootX ? 1 : -1;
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
  pose.rootX = clamp(current.rootX + away * distance, 90, 870);
  pose.rootY = reaction === "launch" ? FLOOR_Y - 82 - power * 8 : reaction === "heavy-recoil" ? FLOOR_Y - 28 : FLOOR_Y;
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
    .some((joint) => Math.abs(to[joint.key] - from[joint.key]) >= 12);
  return positionChanged || jointChanged;
}

function recoveryPose(active: RigPose, actor: CharacterId): RigPose {
  const stance = DEFAULT_RIG_POSES[actor];
  return {
    ...stance,
    rootX: lerp(stance.rootX, active.rootX, 0.62),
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
  for (const rawBeat of ordered) {
    const beat = normalizeBeatMetadata(rawBeat);
    const startFrame = clamp(Math.round(beat.startFrame), 0, durationFrames);
    const endFrame = clamp(Math.round(beat.endFrame), startFrame + 1, durationFrames);
    const span = Math.max(1, endFrame - startFrame);
    const actionFrame = clamp(Math.round(startFrame + span * 0.42), startFrame + 1, endFrame - 1);
    const contactFrame = clamp(Math.round(startFrame + span * beat.contactRatio), actionFrame, endFrame - 1);
    const recoveryFrame = endFrame;
    const addPose = (actor: CharacterId, frame: number, label: string, pose: RigPose, easing: RigKeyframe["easing"]) => {
      output.push({ id: `${beat.id}-${actor}-${label}`, frame, actor, label: `${beat.action} · ${label}`, easing, pose: clonePose(pose) });
    };

    const simultaneousLegacyBeat = beat.actor === "both";
    const simultaneousClash = beat.actionType === "clash";
    if (simultaneousLegacyBeat || simultaneousClash) {
      for (const actor of actors) {
        const targetActor = actor === "vector" ? "raze" : "vector";
        const current = state[actor];
        const opponent = state[targetActor];
        // Preserve the inferred action type for legacy actor="both" beats.
        // Older storyboards use this form for stance/reset/movement as well as
        // clashes; forcing every such beat into "clash" made a stance compile
        // into a punch. True clashes still use a simultaneous attack pose.
        const choreography = simultaneousClash
          ? { ...beat, actionType: "clash" as const, trajectory: beat.trajectory ?? "direct" }
          : beat;
        const heuristic = actionPose(actor, choreography, current, opponent);
        // Legacy actor="both" maps actorPose to VECTOR and targetPose to RAZE.
        // Explicit actor=VECTOR/RAZE clash maps actorPose to the primary actor.
        const planned = simultaneousLegacyBeat
          ? (actor === "vector" ? beat.actorPose : beat.targetPose)
          : (beat.actor === actor ? beat.actorPose : beat.targetPose);
        const staged = applyPlannedPose(heuristic, planned);
        const recovery = recoveryPose(staged, actor);
        addPose(actor, startFrame, "prep", current, "ease-out");
        addPose(actor, actionFrame, "action", staged, "ease-in");
        addPose(actor, contactFrame, "impact", staged, "linear");
        addPose(actor, recoveryFrame, "recover", recovery, "ease-in-out");
        state[actor] = recovery;
      }
      continue;
    }

    // The simultaneous branch above consumes every actor="both" beat. Keep an
    // explicit runtime guard so TypeScript and future refactors cannot route a
    // dual-actor beat into the single-character state path.
    if (beat.actor === "both") continue;
    const actor: CharacterId = beat.actor;
    const targetActor: CharacterId | null = beat.targetActor === "none" ? null : beat.targetActor ?? (actor === "vector" ? "raze" : "vector");
    const current = state[actor];
    const opponent = targetActor ? state[targetActor] : null;
    const staged = applyPlannedPose(actionPose(actor, beat, current, opponent), beat.actorPose);
    const recovery = recoveryPose(staged, actor);
    addPose(actor, startFrame, "prep", current, "ease-out");
    addPose(actor, actionFrame, "action", staged, "ease-in");
    addPose(actor, contactFrame, "contact", staged, "linear");
    addPose(actor, recoveryFrame, "recover", recovery, "ease-in-out");
    state[actor] = recovery;

    if (targetActor && targetActor !== actor && beat.reaction && beat.reaction !== "none") {
      const targetCurrent = state[targetActor];
      const heuristicResponse = reactionPose(targetActor, targetCurrent, staged, beat.reaction, beat.impact);
      const plannedResponse = applyPlannedPose(heuristicResponse, beat.targetPose);
      // A structurally valid AI pose can still be semantically neutral. Keep the
      // heuristic physical reaction when the planned target pose barely changes
      // from the target's current state.
      const response = hasVisiblePoseChange(targetCurrent, plannedResponse) ? plannedResponse : heuristicResponse;
      const targetRecovery = recoveryPose(response, targetActor);
      addPose(targetActor, startFrame, "target-prep", targetCurrent, "ease-out");
      addPose(targetActor, contactFrame, "target-reaction", response, "ease-out");
      addPose(targetActor, Math.min(endFrame, contactFrame + Math.max(1, Math.round(span * 0.08))), "target-hit-followthrough", response, "linear");
      addPose(targetActor, recoveryFrame, "target-recover", targetRecovery, "ease-in-out");
      state[targetActor] = targetRecovery;
    }
  }

  for (const actor of actors) {
    const actorFrames = output.filter((keyframe) => keyframe.actor === actor).sort((a, b) => a.frame - b.frame);
    const last = actorFrames[actorFrames.length - 1];
    if (!last || last.frame < durationFrames) {
      output.push({ id: `${actor}-rest-end`, frame: durationFrames, actor, label: "End stance", easing: "linear", pose: clonePose(last?.pose ?? DEFAULT_RIG_POSES[actor]) });
    }
  }

  const deduped = new Map<string, RigKeyframe>();
  output.forEach((keyframe) => deduped.set(`${keyframe.actor}:${keyframe.frame}`, keyframe));
  return [...deduped.values()].sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor));
}

export function ensureRigKeyframes(keyframes: RigKeyframe[] | undefined, beats: AnimationBeat[], durationFrames: number): RigKeyframe[] {
  if (keyframes?.length) {
    return keyframes.map((keyframe) => {
      const pose: RigPose = { ...DEFAULT_RIG_POSES[keyframe.actor], ...keyframe.pose };
      // Older IK builds allowed arm/leg angles wider than the current editor controls.
      // Normalize those saved values once at the editor boundary to avoid slider mismatch.
      for (const joint of RIG_JOINTS) {
        if (joint.unit !== "deg") continue;
        const value = pose[joint.key];
        pose[joint.key] = Number.isFinite(value)
          ? clamp(value, joint.min, joint.max)
          : DEFAULT_RIG_POSES[keyframe.actor][joint.key];
      }
      return {
        ...keyframe,
        frame: clamp(Number.isFinite(keyframe.frame) ? Math.round(keyframe.frame) : 0, 0, durationFrames),
        pose
      };
    }).sort((a, b) => a.frame - b.frame);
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
  if (!Number.isFinite(value)) return clonePose(pose);
  const joint = RIG_JOINTS.find((item) => item.key === key);
  if (!joint) return clonePose(pose);
  return { ...pose, [key]: clamp(value, joint.min, joint.max) };
}
