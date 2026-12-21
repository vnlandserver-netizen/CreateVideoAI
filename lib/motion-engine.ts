import type { AnimationBeat, CharacterId, RigPose } from "@/lib/types";

export type MotionPhaseName = "anticipation" | "windup" | "drive" | "contact" | "follow-through" | "recovery";
export type MotionFamily = "punch" | "kick" | "dash" | "dodge" | "jump" | "locomotion" | "defense" | "stance" | "ranged" | "environment" | "clash" | "reaction";
export type CombatStyle = "martial-arts" | "speedster" | "aerial" | "heavy" | "weapon" | "energy" | "tactical" | "environmental";

export interface MotionPhaseFrames {
  anticipation: number;
  windup: number;
  drive: number;
  contact: number;
  followThrough: number;
  recovery: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const DEG = Math.PI / 180;
const STAGE_FLOOR_Y = 416;
const AIRBORNE_THRESHOLD = 14;

export function classifyCombatStyle(beat: AnimationBeat): CombatStyle {
  if (beat.combatStyle) return beat.combatStyle;
  const text = `${beat.action} ${beat.move} ${beat.target} ${beat.effect}`.toLowerCase();
  if (/speedster|supersonic|rapid dash|blink strike|afterimage/.test(text)) return "speedster";
  if (/aerial|air combo|airborne|sky dive|midair|wall jump/.test(text)) return "aerial";
  if (/heavy|brutal|powerhouse|smash|overhead slam|ground pound/.test(text)) return "heavy";
  if (/sword|blade|staff|spear|weapon|slash|parry blade/.test(text)) return "weapon";
  if (/energy|beam|projectile|laser|plasma|orb|charged blast/.test(text)) return "energy";
  if (/feint|bait|counter trap|misdirection|tactical|fake-out/.test(text)) return "tactical";
  if (/environment|prop|block|crate|wall|platform|desktop|voxel/.test(text)) return "environmental";
  return "martial-arts";
}

export function classifyMotionFamily(beat: AnimationBeat): MotionFamily {
  const actionMove = `${beat.action} ${beat.move}`.toLowerCase();
  const fullText = `${actionMove} ${beat.target} ${beat.effect}`.toLowerCase();
  const isEvasion = /\b(dodge|evade|duck|slide|slip|roll|backstep)\b/.test(actionMove)
    || beat.trajectory === "backstep";

  // Explicit action type and trajectory are authoritative. The previous
  // text-first ordering classified "duck under the counter-kick" as a kick,
  // and could turn movement descriptions containing attack words into attacks.
  if (beat.actionType === "defense") return isEvasion ? "dodge" : "defense";
  if (beat.actionType === "movement") {
    if (beat.trajectory === "dash") return "dash";
    if (beat.trajectory === "jump" || beat.trajectory === "fall") return "jump";
    if (isEvasion) return "dodge";
    return "locomotion";
  }
  // An explicitly authored attack remains a combat action even when its strike
  // also breaks/pushes a prop (for example, a wall-run kick through a pillar).
  // Only environment beats, or legacy beats without an action type, are routed
  // through the prop-interaction pose family.
  if (beat.actionType === "environment" || (!beat.actionType && beat.environmentAction && beat.environmentAction !== "none")) return "environment";
  if (beat.actionType === "clash" || (beat.actor === "both" && /\b(clash|collision|collide|exchange|trade blows|simultaneous impact)\b/.test(fullText))) return "clash";
  if (beat.actionType === "reaction") return "reaction";
  if (beat.actionType === "stance") return "stance";

  if (/\b(projectile|projectiles|fireball|energy beam|laser|bolt|blast wave|shoot|ranged)\b/.test(fullText)) return "ranged";
  if (/\b(kick|sweep|knee|stomp|roundhouse|axe kick)\b/.test(actionMove) || beat.trajectory === "sweep") return "kick";
  if (beat.trajectory === "jump" || beat.trajectory === "fall" || /\b(jump|airborne|leap|takeoff)\b/.test(actionMove)) return "jump";
  if (beat.trajectory === "dash" || /\b(dash|rush|burst|charge|overdrive|lunge|sprint)\b/.test(actionMove)) return "dash";
  if (isEvasion) return "dodge";
  if (beat.actionType === "attack" || beat.actionType === undefined) return "punch";
  return "punch";
}

/**
 * Allocate distinct, ordered animation beats. Even compact beats retain a visible
 * wind-up, acceleration, contact, follow-through and recovery whenever the span allows.
 */
export function createMotionPhaseFrames(startFrame: number, endFrame: number, contactRatio = 0.66): MotionPhaseFrames {
  const start = Math.max(0, Math.round(startFrame));
  const end = Math.max(start, Math.round(endFrame));
  const span = end - start;
  const contact = clamp(Number.isFinite(contactRatio) ? contactRatio : 0.66, 0.38, 0.82);
  // Keep enough frames for recovery. A fixed 84% follow-through left only 2–3
  // frames for a defensive reset in short beats, causing the final limbs to snap
  // back into guard. Start follow-through just after contact and reserve ~22–28%
  // of the beat for a readable settle.
  const followThrough = Math.min(0.78, Math.max(0.72, contact + 0.12));
  // Keep anticipation compact enough that short beats retain their travel
  // budget. Stretching this phase globally shifted dash/root motion too early
  // and produced larger frame-to-frame position jumps in later scenes.
  const ratios = [0, 0.2, Math.min(0.42, contact - 0.14), contact, followThrough, 1];
  const offsets = ratios.map((ratio) => Math.round(ratio * span));
  offsets[0] = 0;
  offsets[offsets.length - 1] = span;
  // Forward pass ensures phases do not collapse onto the same frame.
  for (let index = 1; index < offsets.length - 1; index += 1) {
    offsets[index] = Math.max(offsets[index], offsets[index - 1] + 1);
  }
  // Backward pass preserves the end boundary for short beats.
  for (let index = offsets.length - 2; index > 0; index -= 1) {
    offsets[index] = Math.min(offsets[index], offsets[index + 1] - 1);
  }
  const values = offsets.map((offset) => start + clamp(offset, 0, span));
  return {
    anticipation: values[0],
    windup: values[1],
    drive: values[2],
    contact: values[3],
    followThrough: values[4],
    recovery: values[5]
  };
}

function facingSign(actor: CharacterId, current: RigPose, target?: RigPose | null): 1 | -1 {
  if (target && Math.abs(target.rootX - current.rootX) > 0.5) return target.rootX >= current.rootX ? 1 : -1;
  return current.facing ?? (actor === "vector" ? 1 : -1);
}

function frontSide(facing: number): "left" | "right" {
  return facing >= 0 ? "right" : "left";
}

/** A readable pre-load pose; this is deliberately not the same pose as the strike. */
export function createAnticipationPose(actor: CharacterId, beat: AnimationBeat, current: RigPose, target?: RigPose | null): RigPose {
  const family = classifyMotionFamily(beat);
  const style = classifyCombatStyle(beat);
  const facing = facingSign(actor, current, target);
  const front = frontSide(facing);
  const rear = front === "right" ? "left" : "right";
  const pose: RigPose = { ...current };
  const upper = `${front}UpperArm` as "leftUpperArm" | "rightUpperArm";
  const forearm = `${front}Forearm` as "leftForearm" | "rightForearm";
  const rearUpper = `${rear}UpperArm` as "leftUpperArm" | "rightUpperArm";
  const rearForearm = `${rear}Forearm` as "leftForearm" | "rightForearm";
  const frontLeg = `${front}Thigh` as "leftThigh" | "rightThigh";
  const frontShin = `${front}Shin` as "leftShin" | "rightShin";
  const rearLeg = `${rear}Thigh` as "leftThigh" | "rightThigh";

  pose.facing = facing;
  pose.deformX = style === "heavy" || family === "jump" ? 1.08 : 1.04;
  pose.deformY = style === "heavy" || family === "jump" ? 0.92 : 0.96;
  // Style describes the combat flavor; only the action/trajectory may initiate a jump.
  // An airborne fighter using an aerial punch or kick must not gain altitude on every wind-up.
  const isAerialWindup = style === "aerial" && current.rootY < STAGE_FLOOR_Y - AIRBORNE_THRESHOLD;
  const verticalLoad = family === "jump" || family === "dash" ? 8 : style === "heavy" ? 5 : isAerialWindup ? 0 : 1;
  pose.rootY = clamp(current.rootY + verticalLoad, 250, 460);
  pose.rootX = clamp(current.rootX - facing * (family === "dash" || style === "speedster" ? 24 : style === "heavy" ? 10 : family === "dodge" ? -8 : 6), 80, 880);
  pose.torsoRotation = clamp(current.torsoRotation - facing * (family === "dash" || style === "speedster" ? 18 : style === "heavy" ? 16 : style === "tactical" ? 12 : 8), -70, 70);
  pose.headRotation = clamp(current.headRotation - facing * 4, -90, 90);

  if (family === "punch" || family === "clash" || family === "ranged") {
    pose[upper] = 34;
    pose[forearm] = -48;
    pose[rearUpper] = -76;
    pose[rearForearm] = -32;
    pose[frontLeg] = -24;
    pose[frontShin] = 28;
  } else if (family === "kick") {
    pose[frontLeg] = 34;
    pose[frontShin] = -72;
    pose[rearLeg] = -34;
    pose[rearUpper] = -88;
    pose[rearForearm] = -35;
    pose[upper] = 58;
    pose[forearm] = -34;
    pose.rootRotation = clamp(current.rootRotation - facing * 4, -65, 65);
  } else if (family === "dash" || family === "jump") {
    pose[upper] = 46;
    pose[forearm] = -62;
    pose[rearUpper] = -82;
    pose[rearForearm] = -24;
    pose[frontLeg] = -48;
    pose[frontShin] = 76;
    pose[rearLeg] = 62;
  } else if (family === "defense" || family === "dodge") {
    pose[upper] = 72;
    pose[forearm] = 100;
    pose[rearUpper] = -72;
    pose[rearForearm] = -100;
    if (family === "dodge") {
      pose.rootRotation = clamp(current.rootRotation - facing * 10, -65, 65);
      pose.torsoRotation = clamp(current.torsoRotation - facing * 12, -90, 90);
    }
  } else if (family === "reaction") {
    // A reaction beat starts with a compact brace / weight absorption. Avoid
    // throwing both arms to near-opposite extremes in a 3-frame wind-up.
    pose.rootX = clamp(current.rootX - facing * 3, 80, 880);
    pose.rootY = clamp(current.rootY + (current.rootY >= STAGE_FLOOR_Y - AIRBORNE_THRESHOLD ? 4 : 0), 250, 460);
    pose.rootRotation = clamp(current.rootRotation - facing * 5, -65, 65);
    pose.torsoRotation = clamp(current.torsoRotation - facing * 10, -70, 70);
    pose[upper] = clamp(current[upper] + facing * 18, -150, 150);
    pose[forearm] = clamp(current[forearm] + facing * 24, -150, 150);
    pose[rearUpper] = clamp(current[rearUpper] - facing * 16, -150, 150);
    pose[rearForearm] = clamp(current[rearForearm] - facing * 20, -150, 150);
    pose[frontLeg] = clamp(current[frontLeg] + 10, -150, 150);
    pose[frontShin] = clamp(current[frontShin] - 12, -150, 150);
  } else if (family === "locomotion") {
    // A first-frame movement beat can share frame 0 with the compiler's Start
    // guard key. Build a readable loaded guard here because the later frame-0
    // keyframe replaces that initial key during timeline de-duplication.
    const guard = createGuardPose(actor, current, target);
    Object.assign(pose, guard);
    pose.rootX = clamp(current.rootX - facing * (style === "speedster" ? 12 : 5), 80, 880);
    pose.rootY = clamp(current.rootY + 3, 250, 460);
    pose.torsoRotation = clamp(current.torsoRotation - facing * (style === "tactical" ? 11 : 7), -70, 70);
    pose[frontLeg] = clamp(pose[frontLeg] - 8, -150, 150);
    pose[frontShin] = clamp(pose[frontShin] + 12, -150, 150);
    pose[rearLeg] = clamp(pose[rearLeg] + 7, -150, 150);
  } else if (family === "stance") {
    return createGuardPose(actor, current, target);
  } else if (family === "environment") {
    pose[upper] = 48;
    pose[forearm] = 68;
    pose[rearUpper] = -78;
    pose[rearForearm] = -35;
    pose.torsoRotation = clamp(current.torsoRotation - facing * 10, -70, 70);
  }

  if (family === "dash" || family === "kick" || family === "jump" || style === "speedster" || style === "aerial") {
    pose.leftThigh = clamp(pose.leftThigh - 8, -150, 150);
    pose.rightThigh = clamp(pose.rightThigh + 8, -150, 150);
  }
  if (style === "heavy") {
    pose.rootY = clamp(current.rootY + 7, 250, 460);
    pose.torsoRotation = clamp(current.torsoRotation - facing * 20, -70, 70);
    pose[rearUpper] = -106;
    pose[rearForearm] = -74;
  } else if (style === "energy") {
    pose[upper] = 88;
    pose[forearm] = -88;
    pose[rearUpper] = -92;
    pose[rearForearm] = 88;
    pose.torsoRotation = clamp(current.torsoRotation - facing * 10, -70, 70);
  } else if (style === "weapon") {
    pose[upper] = 104;
    pose[forearm] = 78;
    pose[rearUpper] = -88;
    pose[rearForearm] = -66;
  } else if (style === "tactical") {
    pose.rootY = clamp(current.rootY + 9, 250, 460);
    pose.rootX = clamp(current.rootX - facing * 12, 80, 880);
    pose.torsoRotation = clamp(current.torsoRotation - facing * 17, -70, 70);
    if (family !== "locomotion") {
      pose[upper] = 76;
      pose[forearm] = 116;
    }
  }
  return pose;
}

/** Guard stance with active weight and counter-ready arms, not a neutral T-pose. */
export function createGuardPose(actor: CharacterId, current: RigPose, target?: RigPose | null): RigPose {
  const facing = facingSign(actor, current, target);
  const front = frontSide(facing);
  const rear = front === "right" ? "left" : "right";
  const pose: RigPose = {
    ...current,
    facing,
    rootY: clamp(current.rootY, 250, 460),
    rootRotation: clamp(current.rootRotation * 0.28, -20, 20),
    torsoRotation: clamp(current.torsoRotation * 0.22, -12, 12),
    headRotation: clamp(current.headRotation * 0.35, -12, 12),
    deformX: 1,
    deformY: 1,
    leftThigh: clamp(current.leftThigh * 0.35 - 8, -150, 150),
    rightThigh: clamp(current.rightThigh * 0.35 + 8, -150, 150)
  };
  // Raised, bent guard: the previous 74°/94° values made both arm segments
  // almost horizontal, creating a visible T-pose at the opening of the film.
  pose[`${front}UpperArm` as "leftUpperArm" | "rightUpperArm"] = 118;
  pose[`${front}Forearm` as "leftForearm" | "rightForearm"] = 160;
  pose[`${rear}UpperArm` as "leftUpperArm" | "rightUpperArm"] = -118;
  pose[`${rear}Forearm` as "leftForearm" | "rightForearm"] = -160;
  return pose;
}

/** Secondary motion after contact: the striking limb and torso overshoot the target. */
export function createFollowThroughPose(actor: CharacterId, beat: AnimationBeat, strike: RigPose, target?: RigPose | null): RigPose {
  const family = classifyMotionFamily(beat);
  const style = classifyCombatStyle(beat);
  const facing = facingSign(actor, strike, target);
  const front = frontSide(facing);
  const upper = `${front}UpperArm` as "leftUpperArm" | "rightUpperArm";
  const forearm = `${front}Forearm` as "leftForearm" | "rightForearm";
  const frontLeg = `${front}Thigh` as "leftThigh" | "rightThigh";
  const frontShin = `${front}Shin` as "leftShin" | "rightShin";
  const power = clamp(beat.impact, 1, 5);
  const pose: RigPose = {
    ...strike,
    facing,
    deformX: 1 + ((strike.deformX ?? 1) - 1) * 0.35,
    deformY: 1 + ((strike.deformY ?? 1) - 1) * 0.35
  };
  const styleOvershoot = style === "heavy" ? 1.75 : style === "speedster" ? 1.45 : style === "aerial" ? 1.25 : style === "weapon" ? 1.2 : 1;
  if (family === "punch" || family === "clash" || family === "ranged") {
    pose.rootX = clamp(strike.rootX + facing * (4 + power * 2.2) * styleOvershoot, 80, 880);
    pose.torsoRotation = clamp(strike.torsoRotation + facing * (3 + power * 1.2), -90, 90);
    pose[upper] = clamp(strike[upper] + 6 + power, -160, 160);
    pose[forearm] = clamp(strike[forearm] + 4, -160, 160);
    pose.headRotation = clamp(strike.headRotation + facing * 3, -90, 90);
  } else if (family === "kick") {
    pose.rootX = clamp(strike.rootX + facing * (3 + power * 1.6) * styleOvershoot, 80, 880);
    pose.torsoRotation = clamp(strike.torsoRotation + facing * 5, -90, 90);
    pose[frontLeg] = clamp(strike[frontLeg] + 8 + power, -150, 150);
    pose[frontShin] = clamp(strike[frontShin] + 6, -150, 150);
  } else if (family === "dash" || family === "jump") {
    pose.rootX = clamp(strike.rootX + facing * (7 + power * 2) * styleOvershoot, 80, 880);
    pose.rootY = clamp(strike.rootY - (family === "jump" ? 6 : 2), 250, 460);
    pose.torsoRotation = clamp(strike.torsoRotation + facing * 6, -90, 90);
  } else if (family === "dodge") {
    pose.rootX = clamp(strike.rootX - facing * 8, 80, 880);
    pose.rootRotation = clamp(strike.rootRotation + facing * 3, -65, 65);
  } else if (family === "reaction") {
    // Recoil continues after the initial impact. Airborne reactions should begin
    // descending before the landing key, while grounded staggers take another
    // small recovery step instead of holding a frozen hit pose.
    const away = -facing;
    pose.rootX = clamp(strike.rootX + away * (6 + power * 1.5), 80, 880);
    const altitude = Math.max(0, STAGE_FLOOR_Y - strike.rootY);
    pose.rootY = clamp(strike.rootY + (altitude > AIRBORNE_THRESHOLD ? Math.max(12, altitude * 0.55) : 3), 250, STAGE_FLOOR_Y);
    pose.rootRotation = clamp(strike.rootRotation * 0.72, -65, 65);
    pose.torsoRotation = clamp(strike.torsoRotation * 0.68, -90, 90);
    pose.headRotation = clamp(strike.headRotation * 0.72, -90, 90);
    pose.leftUpperArm = clamp(strike.leftUpperArm * 0.76, -160, 160);
    pose.rightUpperArm = clamp(strike.rightUpperArm * 0.76, -160, 160);
    pose.leftForearm = clamp(strike.leftForearm * 0.78, -160, 160);
    pose.rightForearm = clamp(strike.rightForearm * 0.78, -160, 160);
    pose.leftThigh = clamp(strike.leftThigh * 0.82, -150, 150);
    pose.rightThigh = clamp(strike.rightThigh * 0.82, -150, 150);
    pose.leftShin = clamp(strike.leftShin * 0.78, -150, 150);
    pose.rightShin = clamp(strike.rightShin * 0.78, -150, 150);
    pose.deformX = 1.04;
    pose.deformY = 0.96;
  }
  return pose;
}

/** Preserve the travelled root position on recovery; do not snap fighters back to spawn. */
export function createRecoveryPose(actor: CharacterId, active: RigPose, target?: RigPose | null): RigPose {
  const guard = createGuardPose(actor, active, target);
  return {
    ...guard,
    rootX: clamp(active.rootX, 80, 880),
    rootY: clamp(active.rootY, 250, 460),
    rootRotation: clamp(active.rootRotation * 0.15, -8, 8),
    torsoRotation: clamp(active.torsoRotation * 0.14, -8, 8),
    headRotation: clamp(active.headRotation * 0.2, -10, 10)
  };
}

/** Subtle defensive breathing/weight shifts keep fighters alive in held beats. */
export function createGuardIdlePose(actor: CharacterId, base: RigPose, phase: number, target?: RigPose | null): RigPose {
  const guard = createGuardPose(actor, base, target);
  const wave = Math.sin(phase);
  const counterWave = Math.cos(phase * 0.5);
  return {
    ...guard,
    rootX: clamp(base.rootX + wave * 3.5, 80, 880),
    rootY: clamp(base.rootY - (0.8 + (wave + 1) * 1.2), 250, 460),
    torsoRotation: clamp(guard.torsoRotation + wave * 2.2, -12, 12),
    headRotation: clamp(guard.headRotation + counterWave * 1.5, -12, 12),
    leftUpperArm: clamp(guard.leftUpperArm + wave * 2.8, -160, 160),
    rightUpperArm: clamp(guard.rightUpperArm - wave * 2.8, -160, 160)
  };
}

export function isRangedBeat(beat: AnimationBeat): boolean {
  const text = `${beat.action} ${beat.move} ${beat.target} ${beat.effect}`.toLowerCase();
  return classifyMotionFamily(beat) === "ranged" || (classifyCombatStyle(beat) === "energy" && /beam|projectile|shoot|orb|blast|bolt|laser/.test(text));
}

export function getBeatFacing(actor: CharacterId, current: RigPose, target?: RigPose | null): 1 | -1 {
  return facingSign(actor, current, target);
}

export function isActionPoseMeaningful(current: RigPose, planned: RigPose, family: MotionFamily): boolean {
  const rootDistance = Math.hypot(planned.rootX - current.rootX, planned.rootY - current.rootY);
  // Deformation fields were added after the original 13-channel rig schema and
  // remain optional for imported/AI-authored legacy poses. Missing scale means 1,
  // not NaN; undefined values must never poison the meaningful-pose score.
  const angleDelta = (Object.keys(current) as Array<keyof RigPose>)
    .filter((key) => key !== "rootX" && key !== "rootY" && key !== "facing")
    .reduce((sum, key) => {
      const currentValue = current[key];
      const plannedValue = planned[key];
      const fallback = key === "deformX" || key === "deformY" ? 1 : 0;
      const from = typeof currentValue === "number" && Number.isFinite(currentValue) ? currentValue : fallback;
      const to = typeof plannedValue === "number" && Number.isFinite(plannedValue) ? plannedValue : fallback;
      return sum + Math.abs(to - from);
    }, 0);
  const threshold = family === "stance" ? 1 : family === "defense" ? 22 : 42;
  return rootDistance >= (family === "stance" ? 1 : 10) || angleDelta >= threshold;
}

export function motionPathCurve(from: RigPose, to: RigPose, arcHeight = 0) {
  const dx = to.rootX - from.rootX;
  const dy = to.rootY - from.rootY;
  // Grounded punches should not accidentally hop. Add a restrained natural arc
  // by default; explicit jumps/dashes pass a larger arc height from the compiler.
  const lift = Math.max(0, Math.abs(dx) * 0.025, Math.abs(dy) * 0.08, arcHeight);
  return {
    type: "bezier" as const,
    control1X: dx * 0.18,
    control1Y: -lift,
    control2X: -dx * 0.12,
    control2Y: -Math.max(0, lift * 0.24 + dy * 0.1)
  };
}
