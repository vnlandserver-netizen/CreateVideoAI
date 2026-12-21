import type { AnimationBeat, BeatActionType, CharacterId, CombatZoneSettings, ReactionType, SoundCue, TrajectoryType, VfxCue } from "@/lib/types";

const VFX_VALUES: VfxCue[] = ["speed-trail", "afterimage", "impact-burst", "block-sparks", "shockwave", "dust", "energy-aura", "slash-trail"];
const SOUND_VALUES: SoundCue[] = ["none", "whoosh", "punch", "kick", "block", "energy", "explosion", "footstep"];

const OTHER: Record<CharacterId, CharacterId> = { vector: "raze", raze: "vector" };

function textOf(beat: Pick<AnimationBeat, "action" | "move" | "target" | "effect">): string {
  return `${beat.action} ${beat.move} ${beat.target} ${beat.effect}`.toLowerCase();
}

export function inferActionType(beat: Pick<AnimationBeat, "action" | "move" | "target" | "effect">): BeatActionType {
  const text = textOf(beat);
  // Evasion must win over incidental attack nouns: "duck under the counter-kick"
  // is defensive movement, not a kick performed by this actor.
  if (/\b(dodge|evade|duck|slide|slip|roll|backstep|avoid)\b/.test(text)) return "defense";
  // A deliberate counter after a guard is a composite offensive beat. Detect it
  // before the generic guard rule so "guard and counter-kick" keeps its strike.
  if (/\b(counter[- ]?(?:punch|kick|strike|attack)|block[- ]?counter|parry[- ]?counter)\b/.test(text)) return "attack";
  if (/\b(block|parry|deflect|shield)\b/.test(text) || /\bguard\b/.test(text) && !/\bstance\b/.test(text)) return "defense";
  if (/\b(recoil|knockback|launch|thrown|stagger|fall|hit reaction)\b/.test(text)) return "reaction";
  if (/\b(clash|collision|exchange|weapon clash)\b/.test(text)) return "clash";
  if (/\b(break|destroy|smash|wall|floor|environment|debris)\b/.test(text)) return "environment";
  // Attack verbs win over descriptors: an aerial uppercut is still an attack.
  if (/\b(punch|kick|strike|slash|smash|attack|jab|hook|cross|uppercut|knee|stomp|roundhouse|sweep)\b/.test(text)) return "attack";
  // Approach/retreat/footwork are locomotion, not idle stance.
  if (/\b(approach|retreat|advance|withdraw|back away|close distance|walk|run|sprint|strafe|sidestep|circle|footwork|dash|rush|burst|charge|overdrive|lunge|dodge|evade|duck|slide|slip|roll|jump|leap|takeoff)\b/.test(text)) return "movement";
  if (/\b(stance|ready|reset|hold|wait|idle|measure)\b/.test(text)) return "stance";
  return "attack";
}

export function inferReaction(beat: Pick<AnimationBeat, "action" | "move" | "target" | "effect" | "impact">): ReactionType {
  const text = textOf(beat);
  const targetText = beat.target.toLowerCase();
  const isCounterAttack = /\b(counter[- ]?(?:punch|kick|strike|attack)|block[- ]?counter|parry[- ]?counter)\b/.test(`${beat.action} ${beat.move}`.toLowerCase());
  // A guard/parry in the actor's description can be the setup to a counter. Only
  // infer a target block from the target description in that case; otherwise a
  // defender's own guard is mistaken for the opponent's reaction.
  if (/\b(block|guard|parry|deflect)\b/.test(targetText)
    || (!isCounterAttack && /\b(block|guard|parry|deflect)\b/.test(text))) return "block";
  if (/\b(dodge|evade|duck|slip|roll|miss)\b/.test(targetText)
    || (!isCounterAttack && /\b(dodge|evade|duck|slip|roll|miss)\b/.test(text))) return "dodge";
  if (/\b(launch|airborne|thrown|flung)\b/.test(text)) return "launch";
  if (/\b(stagger|stun)\b/.test(text)) return "stagger";
  if (beat.impact >= 4) return "heavy-recoil";
  if (beat.impact >= 1) return "recoil";
  return "none";
}

export function inferTrajectory(beat: Pick<AnimationBeat, "action" | "move" | "target" | "effect">): TrajectoryType {
  const text = textOf(beat);
  if (/\b(sweep|roundhouse|spinning|circular)\b/.test(text)) return "sweep";
  if (/\b(arc|hook|uppercut|rising)\b/.test(text)) return "arc";
  if (/\b(dash|rush|burst|charge|lunge|overdrive)\b/.test(text)) return "dash";
  if (/\b(backstep|retreat|slide|dodge|evade|duck|slip|roll|avoid)\b/.test(text)) return "backstep";
  if (/\b(jump|jumping|leap|takeoff)\b/.test(text)) return "jump";
  if (/\b(fall|launch|thrown|knockback)\b/.test(text)) return "fall";
  if (/\b(stance|guard|block|hold|idle)\b/.test(text)) return "stationary";
  return "direct";
}

export function inferVfx(beat: Pick<AnimationBeat, "action" | "move" | "target" | "effect">): VfxCue[] {
  const text = textOf(beat);
  const cues = new Set<VfxCue>();
  if (/\b(dash|rush|burst|charge|lunge|overdrive|speed)\b/.test(text)) {
    cues.add("speed-trail");
    cues.add("afterimage");
  }
  if (/\b(block|guard|parry|deflect|spark)\b/.test(text)) cues.add("block-sparks");
  if (/\b(punch|strike|kick|hit|impact|counter|elbow|knee)\b/.test(text)) cues.add("impact-burst");
  if (/\b(shockwave|explosion|smash|slam|break|destroy)\b/.test(text)) cues.add("shockwave");
  if (/\b(dust|slide|land|floor|ground)\b/.test(text)) cues.add("dust");
  if (/\b(energy|aura|overdrive|electric|charged)\b/.test(text)) cues.add("energy-aura");
  if (/\b(slash|blade|sword|cut)\b/.test(text)) cues.add("slash-trail");
  return [...cues];
}

export function inferSound(beat: Pick<AnimationBeat, "action" | "move" | "target" | "effect">): SoundCue {
  const text = textOf(beat);
  if (/\b(explosion|shockwave|smash|destroy|break)\b/.test(text)) return "explosion";
  if (/\b(block|guard|parry|deflect|clash)\b/.test(text)) return "block";
  if (/\b(kick|knee|sweep|stomp)\b/.test(text)) return "kick";
  if (/\b(punch|strike|hit|impact|counter|elbow)\b/.test(text)) return "punch";
  if (/\b(energy|electric|charged|beam|overdrive)\b/.test(text)) return "energy";
  if (/\b(dash|rush|burst|charge|lunge|whoosh|dodge|slide)\b/.test(text)) return "whoosh";
  if (/\b(step|walk|run|land|jump)\b/.test(text)) return "footstep";
  return "none";
}

export function normalizeBeatMetadata<T extends AnimationBeat>(beat: T): T & Required<Pick<AnimationBeat, "actionType" | "targetActor" | "reaction" | "trajectory" | "contactRatio" | "vfx" | "sound">> {
  const actionType = beat.actionType ?? inferActionType(beat);
  const inferredTarget = beat.actor === "both" || actionType === "stance" || actionType === "environment" || actionType === "reaction"
    ? "none"
    : OTHER[beat.actor];
  const targetDescription = `${beat.target} ${beat.action} ${beat.move}`.toLowerCase();
  const explicitlyMissed = /\b(miss(?:es|ed)?|whiff|no contact|out of range|empty space|air punch)\b/.test(targetDescription);
  const proposedTarget = beat.targetActor ?? inferredTarget;
  const isContactAction = actionType === "attack" || actionType === "clash";
  // A contact action with actor=VECTOR/RAZE and no explicit miss must have an
  // opposing target. Models occasionally emit targetActor="none" despite the
  // prompt; keeping that value silently removes the opponent reaction.
  const targetActor = beat.actor === "both"
    ? "none"
    : proposedTarget === beat.actor || (proposedTarget === "none" && isContactAction && !explicitlyMissed)
      ? inferredTarget
      : proposedTarget;
  const inferredReaction = inferReaction(beat);
  const needsVisibleReaction = isContactAction
    && targetActor !== "none"
    && !explicitlyMissed;
  // Old projects and best-effort model responses sometimes label a real hit as
  // reaction="none". Convert that ambiguous case into a visible recoil instead
  // of silently leaving the target in a neutral pose.
  const reaction = beat.reaction && beat.reaction !== "none"
    ? beat.reaction
    : needsVisibleReaction
      ? (inferredReaction === "none" ? "recoil" : inferredReaction)
      : (beat.reaction ?? "none");
  const trajectory = beat.trajectory ?? inferTrajectory(beat);
  const contactRatio = Number.isFinite(beat.contactRatio) ? Math.max(0.35, Math.min(0.85, beat.contactRatio as number)) : 0.68;
  const vfx = Array.isArray(beat.vfx)
    ? [...new Set(beat.vfx.filter((cue): cue is VfxCue => VFX_VALUES.includes(cue)))]
    : inferVfx(beat);
  const sound = beat.sound && SOUND_VALUES.includes(beat.sound) ? beat.sound : inferSound(beat);
  const combatZones: CombatZoneSettings = {
    enabled: beat.combatZones?.enabled ?? (actionType === "attack" || actionType === "clash"),
    hitRadius: Number.isFinite(beat.combatZones?.hitRadius) ? Math.max(6, Math.min(80, beat.combatZones!.hitRadius)) : 24 + Math.max(0, beat.impact - 2) * 3,
    hurtRadius: Number.isFinite(beat.combatZones?.hurtRadius) ? Math.max(8, Math.min(100, beat.combatZones!.hurtRadius)) : 26
  };
  return { ...beat, actionType, targetActor, reaction, trajectory, contactRatio, vfx, sound, combatZones };
}
