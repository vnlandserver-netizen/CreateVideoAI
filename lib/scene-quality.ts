import type { AnimationBeat, AnimationScene, CharacterId } from "@/lib/types";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { compileBeatsToKeyframes, evaluateRigPose, RIG_JOINTS } from "@/lib/rig-engine";
import { detectCombatContact } from "@/lib/combat-engine";
import { getRigGeometry } from "@/lib/rig-geometry";
import { cameraWorldToScreen3D, evaluateCamera } from "@/lib/camera";
import { classifyMotionFamily, isRangedBeat } from "@/lib/motion-engine";
import { analyzeAnimationCraft, type AnimationCraftReport } from "@/lib/animation-craft-review";

export interface SceneQualityIssue {
  severity: "critical" | "major" | "minor" | "info";
  beatId: string;
  category: "continuity" | "timing" | "choreography" | "pose" | "contact" | "variety" | "audio-vfx" | "camera" | "environment";
  problem: string;
  recommendation: string;
}

export interface SceneQualityReport {
  score: number;
  issues: SceneQualityIssue[];
  strengths: string[];
  checks: { total: number; passed: number };
  animationCraft: AnimationCraftReport;
}

const severityPenalty = { critical: 24, major: 12, minor: 5, info: 1 } as const;
const attackLike = (beat: AnimationBeat) => {
  // Explicit semantic metadata is authoritative. Text fallback exists only for
  // legacy beats; otherwise a defensive move named "duck under the counter-kick"
  // is incorrectly audited as an attack simply because its description says kick.
  if (beat.actionType) return beat.actionType === "attack" || beat.actionType === "clash";
  return /\b(punch|kick|strike|slash|hit|smash|blast|attack)\b/i.test(`${beat.action} ${beat.move}`);
};
const opposingActor = (actor: CharacterId): CharacterId => actor === "vector" ? "raze" : "vector";
const intentionalMiss = (beat: AnimationBeat) => /\b(miss(?:es|ed)?|whiff|no contact|out of range|empty space|air punch)\b/i.test(`${beat.action} ${beat.move} ${beat.target}`);

/** Deterministic structural QA. This checks authored animation data, not rendered pixels. */
export function analyzeSceneQuality(scene: AnimationScene): SceneQualityReport {
  const issues: SceneQualityIssue[] = [];
  // Old local projects and the bundled starter storyboard may not yet carry
  // enriched metadata. Analyze the same normalized beat contract used by the
  // compiler/audio engine so QA does not report false missing-target issues.
  const beats = scene.beats.map((beat) => normalizeBeatMetadata(beat)).sort((a, b) => a.startFrame - b.startFrame);
  const props = scene.environmentProps ?? [];
  const propIds = new Set(props.map((prop) => prop.id));
  const cameraKeys = [...(scene.cameraKeyframes ?? [])].sort((a, b) => a.frame - b.frame);
  const compiledKeyframes = scene.rigKeyframes?.length ? scene.rigKeyframes : compileBeatsToKeyframes(beats, scene.durationFrames);
  let passed = 0;
  let total = 0;
  const addIssue = (issue: SceneQualityIssue) => issues.push(issue);
  const check = (condition: boolean, issue?: SceneQualityIssue) => { total += 1; if (condition) passed += 1; else if (issue) addIssue(issue); };

  // Structural beat checks alone miss discontinuities introduced by the keyframe
  // compiler, manual rig edits, foot-lock IK or a scene import. Sample the rendered
  // rig at every frame and report one actionable issue per affected actor.
  // These are conservative continuity limits, not a perceptual animation score.
  const temporalLimits = { rootX: 60, rootY: 52, jointDegrees: 100 };
  const temporalFrameCount = Number.isInteger(scene.durationFrames)
    ? Math.max(1, Math.min(1800, scene.durationFrames))
    : 1;
  for (const actor of ["vector", "raze"] as const) {
    let maxRootXStep = 0;
    let maxRootYStep = 0;
    let maxJointStep = 0;
    let rootXFrame = 0;
    let rootYFrame = 0;
    let jointFrame = 0;
    for (let frame = 1; frame < temporalFrameCount; frame += 1) {
      const previous = evaluateRigPose(compiledKeyframes, actor, frame - 1);
      const current = evaluateRigPose(compiledKeyframes, actor, frame);
      const rootXStep = Math.abs(current.rootX - previous.rootX);
      const rootYStep = Math.abs(current.rootY - previous.rootY);
      let jointStep = 0;
      for (const joint of RIG_JOINTS) {
        if (joint.unit !== "deg") continue;
        const difference = (current[joint.key] ?? 0) - (previous[joint.key] ?? 0);
        const shortest = Math.abs(((difference + 540) % 360) - 180);
        jointStep = Math.max(jointStep, shortest);
      }
      if (rootXStep > maxRootXStep) { maxRootXStep = rootXStep; rootXFrame = frame; }
      if (rootYStep > maxRootYStep) { maxRootYStep = rootYStep; rootYFrame = frame; }
      if (jointStep > maxJointStep) { maxJointStep = jointStep; jointFrame = frame; }
    }
    const temporallyContinuous = maxRootXStep <= temporalLimits.rootX
      && maxRootYStep <= temporalLimits.rootY
      && maxJointStep <= temporalLimits.jointDegrees;
    const worstFrame = maxRootXStep / temporalLimits.rootX >= Math.max(maxRootYStep / temporalLimits.rootY, maxJointStep / temporalLimits.jointDegrees)
      ? rootXFrame
      : maxRootYStep / temporalLimits.rootY >= maxJointStep / temporalLimits.jointDegrees ? rootYFrame : jointFrame;
    const actorBeat = beats.find((beat) => beat.actor === actor && beat.startFrame <= worstFrame && beat.endFrame >= worstFrame);
    check(temporallyContinuous, !temporallyContinuous ? {
      severity: "major",
      beatId: actorBeat?.id ?? `${actor}-temporal-continuity`,
      category: "continuity",
      problem: `${actor.toUpperCase()} has a frame-to-frame discontinuity (max X ${maxRootXStep.toFixed(1)} px at frame ${rootXFrame}, Y ${maxRootYStep.toFixed(1)} px at frame ${rootYFrame}, joint ${maxJointStep.toFixed(1)}° at frame ${jointFrame}).`,
      recommendation: "Add intermediate breakdown poses, smooth the IK/foot-lock transition, or reduce the one-frame root/joint change. Preserve deliberate fast dashes with a visible path rather than a teleport."
    } : undefined);
  }

  if (scene.cameraKeyframes === undefined && scene.durationFrames >= 72) {
    check(false, { severity: "minor", beatId: "camera", category: "camera", problem: "The scene has no authored camera timeline; the entire action will use default framing.", recommendation: "Add an establishing shot, motivated action coverage and a close insert for important impacts. Keep the fighters large enough to read without cropping the contact." });
  }

  // Composition QA samples the actual compiled rigs through the same camera projection
  // used by the renderer. This catches technically valid but visually distant staging.
  const compositionFrames = [...new Set([
    0,
    Math.max(0, scene.durationFrames - 1),
    Math.floor(Math.max(0, scene.durationFrames - 1) / 2),
    ...beats.map((beat) => {
      const contactFrame = Math.round(beat.startFrame + (beat.endFrame - beat.startFrame) * (beat.contactRatio ?? 0.68));
      return Math.max(0, Math.min(scene.durationFrames - 1, contactFrame));
    })
  ])].filter((frame) => Number.isInteger(frame));
  const smallCompositionFrames = compositionFrames.filter((frame) => {
    const camera = evaluateCamera(cameraKeys, frame);
    const heights = (["vector", "raze"] as const).map((actor) => {
      const geometry = getRigGeometry(evaluateRigPose(compiledKeyframes, actor, frame), actor);
      const points = Object.values(geometry).map((point) => cameraWorldToScreen3D(point, camera, frame));
      const finiteY = points.map((point) => point.y).filter(Number.isFinite);
      return finiteY.length ? Math.max(...finiteY) - Math.min(...finiteY) : 0;
    });
    return heights.every((height) => height < 140);
  });
  if (compositionFrames.length >= 2) {
    const compositionIsTooWide = smallCompositionFrames.length / compositionFrames.length >= 0.6;
    check(!compositionIsTooWide, compositionIsTooWide ? {
      severity: "minor", beatId: "camera", category: "camera",
      problem: `Both fighters remain visually small in ${smallCompositionFrames.length}/${compositionFrames.length} sampled compositions.`,
      recommendation: "Use medium framing (roughly 1.18× zoom) for important exchanges, then return to a wider shot for geography. Keep both silhouettes and the contact point readable."
    } : undefined);
  }

  if (scene.cameraKeyframes !== undefined) {
    check(cameraKeys.length >= 2, cameraKeys.length < 2 ? { severity: "major", beatId: "camera", category: "camera", problem: "The scene has fewer than two camera keyframes.", recommendation: "Add an establishing camera key and at least one motivated reframe." } : undefined);
    check(new Set(cameraKeys.map((key) => key.frame)).size === cameraKeys.length, new Set(cameraKeys.map((key) => key.frame)).size !== cameraKeys.length ? { severity: "major", beatId: "camera", category: "camera", problem: "Multiple camera keys occupy the same frame.", recommendation: "Use unique frame positions so camera interpolation is deterministic." } : undefined);
    const spansRenderedFrames = cameraKeys.length >= 2 && cameraKeys[0].frame === 0 && cameraKeys[cameraKeys.length - 1].frame === scene.durationFrames - 1;
    check(spansRenderedFrames, !spansRenderedFrames ? { severity: "major", beatId: "camera", category: "camera", problem: "The camera plan does not cover both the first and final rendered frames.", recommendation: "Place an establishing key at frame 0 and a final framing key at durationFrames - 1." } : undefined);
    for (let index = 1; index < cameraKeys.length; index += 1) {
      const previous = cameraKeys[index - 1]; const current = cameraKeys[index];
      const panDistance = Math.hypot(current.x - previous.x, current.y - previous.y);
      const zoomDelta = Math.abs(current.zoom - previous.zoom);
      check(panDistance <= 560 && zoomDelta <= 0.95, panDistance > 560 || zoomDelta > 0.95 ? { severity: "major", beatId: "camera", category: "camera", problem: `Camera transition from frame ${previous.frame} to ${current.frame} is too abrupt.`, recommendation: "Add an intermediate key or reduce the pan/zoom change; reserve whip-pan for a motivated transition." } : undefined);
    }
    const expectedShotZoom: Record<string, number> = { "extreme-wide": 0.72, wide: 1, medium: 1.18, "close-up": 1.48, "extreme-close-up": 1.82 };
    for (const cameraKey of cameraKeys) {
      const shotMismatch = Math.abs(cameraKey.zoom - expectedShotZoom[cameraKey.shot]) > 0.42;
      check(!shotMismatch, shotMismatch ? { severity: "minor", beatId: "camera", category: "camera", problem: `The ${cameraKey.shot} shot at frame ${cameraKey.frame} does not match its authored zoom.`, recommendation: "Align zoom with the selected shot size, or choose a different shot label so the framing metadata matches the rendered image." } : undefined);
    }
    if (scene.durationFrames >= 72) {
      const shotVariety = new Set(cameraKeys.map((key) => key.shot)).size;
      check(shotVariety >= 2, shotVariety < 2 ? { severity: "minor", beatId: "camera", category: "camera", problem: "A long scene uses only one shot size, making the action visually flat.", recommendation: "Mix a geography shot with medium action coverage and at least one motivated close insert." } : undefined);
    }
  }

  for (let index = 0; index < beats.length; index += 1) {
    const beat = beats[index];
    const duration = beat.endFrame - beat.startFrame;
    check(duration >= 8, duration < 8 ? { severity: "major", beatId: beat.id, category: "timing", problem: `Beat spans only ${duration} frames.`, recommendation: "Use at least 8 frames so anticipation, drive, contact, follow-through and recovery can be distinct." } : undefined);
    check(beat.endFrame > beat.startFrame && beat.endFrame <= scene.durationFrames, !(beat.endFrame > beat.startFrame && beat.endFrame <= scene.durationFrames) ? { severity: "critical", beatId: beat.id, category: "timing", problem: "Beat timing exceeds the scene bounds.", recommendation: "Move the beat fully inside this scene." } : undefined);

    if (attackLike(beat)) {
      const legacySimultaneousClash = beat.actor === "both" && beat.actionType === "clash";
      check(beat.actor !== "both" || legacySimultaneousClash, beat.actor === "both" && !legacySimultaneousClash ? { severity: "minor", beatId: beat.id, category: "choreography", problem: "A non-clash beat uses both fighters as the primary actor.", recommendation: "Assign one primary actor and use targetActor for the other fighter." } : undefined);
      if (!legacySimultaneousClash) {
        const missedOnPurpose = intentionalMiss(beat);
        const validTarget = beat.targetActor === opposingActor(beat.actor as CharacterId)
          || (missedOnPurpose && beat.targetActor === "none");
        check(validTarget, !validTarget ? { severity: "major", beatId: beat.id, category: "contact", problem: "Attack does not explicitly target the opposing fighter.", recommendation: "Set targetActor to the other character and define the target reaction." } : undefined);
        const validReaction = missedOnPurpose
          ? beat.reaction === "none" || beat.reaction === "dodge"
          : Boolean(beat.reaction && beat.reaction !== "none");
        check(validReaction, !validReaction ? { severity: "major", beatId: beat.id, category: "contact", problem: "Attack has no visible target reaction.", recommendation: "Add block, dodge, recoil, launch, stagger or counter at the contact moment." } : undefined);
      }
      check(Boolean(beat.actorPose && beat.targetPose) || legacySimultaneousClash, !(beat.actorPose && beat.targetPose) && !legacySimultaneousClash ? { severity: "major", beatId: beat.id, category: "pose", problem: "Attack is missing explicit actor/target rig poses.", recommendation: "Generate or keyframe both characters' contact poses." } : undefined);
      check((beat.contactRatio ?? 0.68) >= 0.35 && (beat.contactRatio ?? 0.68) <= 0.85, { severity: "major", beatId: beat.id, category: "contact", problem: "Contact ratio is outside the readable action window.", recommendation: "Place contact between 35% and 85% of the beat." });

      const targetId = beat.actor === "both" ? null : beat.targetActor === "none" ? null : beat.targetActor ?? opposingActor(beat.actor as CharacterId);
      if (targetId && !intentionalMiss(beat) && !isRangedBeat(beat) && beat.combatZones?.enabled !== false) {
        const actor = beat.actor as CharacterId;
        const contactFrame = Math.round(beat.startFrame + (beat.endFrame - beat.startFrame) * (beat.contactRatio ?? 0.68));
        const actorAtStart = evaluateRigPose(compiledKeyframes, actor, beat.startFrame);
        const actorAtContact = evaluateRigPose(compiledKeyframes, actor, contactFrame);
        const targetAtContact = evaluateRigPose(compiledKeyframes, targetId, contactFrame);
        const zones = beat.combatZones ?? { enabled: true, hitRadius: 24 + Math.max(0, beat.impact - 2) * 3, hurtRadius: 26 };
        const family = classifyMotionFamily(beat);
        const facing = actorAtContact.facing ?? (targetAtContact.rootX >= actorAtContact.rootX ? 1 : -1);
        const strikingSide = facing >= 0 ? "right" : "left";
        const attackVolume = family === "kick" ? `${strikingSide}-foot` : `${strikingSide}-hand`;
        const physicalContact = detectCombatContact(
          actorAtContact, actor, targetAtContact, targetId, zones.hitRadius, zones.hurtRadius,
          undefined, undefined, [attackVolume]
        );
        check(Boolean(physicalContact?.hit), !physicalContact?.hit ? { severity: "major", beatId: beat.id, category: "contact", problem: `The compiled ${attackVolume} does not overlap the target hurtbox at the authored contact frame.`, recommendation: "Close the root distance and aim the actual striking hand/foot at a real hurtbox; do not rely on an unrelated limb to register a hit." } : undefined);
        const startGeometry = getRigGeometry(actorAtStart, actor);
        const contactGeometry = getRigGeometry(actorAtContact, actor);
        const limbTravel = Math.max(
          Math.hypot(contactGeometry.leftHand.x - startGeometry.leftHand.x, contactGeometry.leftHand.y - startGeometry.leftHand.y),
          Math.hypot(contactGeometry.rightHand.x - startGeometry.rightHand.x, contactGeometry.rightHand.y - startGeometry.rightHand.y),
          Math.hypot(contactGeometry.leftFoot.x - startGeometry.leftFoot.x, contactGeometry.leftFoot.y - startGeometry.leftFoot.y),
          Math.hypot(contactGeometry.rightFoot.x - startGeometry.rightFoot.x, contactGeometry.rightFoot.y - startGeometry.rightFoot.y)
        );
        const rootTravel = Math.hypot(actorAtContact.rootX - actorAtStart.rootX, actorAtContact.rootY - actorAtStart.rootY);
        check(rootTravel >= 8 || limbTravel >= 22, rootTravel < 8 && limbTravel < 22 ? { severity: "major", beatId: beat.id, category: "choreography", problem: "The compiled attack barely moves the attacker before contact.", recommendation: "Add visible anticipation, weight transfer and a clear limb/root travel path instead of changing only a final pose." } : undefined);
      }
    }

    // Only classify the actor's own locomotion as approach/retreat. Descriptive
    // outcome phrases such as "backhand forces the opponent to retreat" are not
    // movement instructions for the attacker.
    const movementText = `${beat.action} ${beat.move}`.toLowerCase();
    const hasExplicitMovementType = beat.actionType === "movement" || beat.actionType === undefined;
    const isApproachOrRetreat = beat.actor !== "both" && hasExplicitMovementType
      && /\b(approach|advance|close distance|move in|retreat|withdraw|back away|fall back|step in|step back)\b/.test(movementText);
    if (isApproachOrRetreat) {
      const actor = beat.actor as CharacterId;
      const startPose = evaluateRigPose(compiledKeyframes, actor, beat.startFrame);
      const endPose = evaluateRigPose(compiledKeyframes, actor, Math.max(beat.startFrame, Math.min(beat.endFrame - 1, scene.durationFrames - 1)));
      const retreat = /\b(retreat|withdraw|back away|fall back|step back)\b/.test(movementText);
      const facing = startPose.facing ?? (actor === "vector" ? 1 : -1);
      const expectedDirection = retreat ? -facing : facing;
      const displacement = endPose.rootX - startPose.rootX;
      const movementIsReadable = Math.abs(displacement) >= 14 && Math.sign(displacement) === expectedDirection;
      check(movementIsReadable, !movementIsReadable ? {
        severity: "major", beatId: beat.id, category: "choreography",
        problem: `${retreat ? "Retreat" : "Approach"} does not produce clear root travel in the intended direction.`,
        recommendation: retreat
          ? "Move the actor away from the opponent over the beat and preserve a visible grounded step; do not only change limb angles."
          : "Move the actor toward the opponent over the beat and preserve a visible grounded step; do not only change limb angles."
      } : undefined);
    }

    if (beat.actorPose && index > 0) {
      const previous = [...beats.slice(0, index)].reverse().find((candidate) => candidate.actor === beat.actor && candidate.actorPose);
      if (previous?.actorPose) {
        const distance = Math.hypot(beat.actorPose.rootX - previous.actorPose.rootX, beat.actorPose.rootY - previous.actorPose.rootY);
        check(distance <= 220, distance > 220 ? { severity: "major", beatId: beat.id, category: "continuity", problem: `Actor root jumps ${Math.round(distance)} stage units between authored poses.`, recommendation: "Add an explicit dash/jump path or bring the next pose closer to the previous position." } : undefined);
      }
    }

    if (beat.impact >= 4) {
      check(Boolean(beat.vfx?.length), !beat.vfx?.length ? { severity: "minor", beatId: beat.id, category: "audio-vfx", problem: "High-impact beat has no explicit VFX cue.", recommendation: "Add impact-burst, shockwave, slash-trail or another supported effect." } : undefined);
      check(Boolean(beat.sound && beat.sound !== "none"), !beat.sound || beat.sound === "none" ? { severity: "info", beatId: beat.id, category: "audio-vfx", problem: "High-impact beat has no sound cue.", recommendation: "Add a punch, kick, block, energy or explosion cue." } : undefined);
    }

    if (beat.environmentAction && beat.environmentAction !== "none") {
      const validProp = Boolean(beat.environmentTargetId && propIds.has(beat.environmentTargetId));
      check(validProp, !validProp ? { severity: "major", beatId: beat.id, category: "environment", problem: "The beat interacts with an environment prop that is not defined in this scene.", recommendation: "Add the target prop to the scene or set the environment action to none." } : undefined);
    }

    const previousBeat = beats[index - 1];
    if (previousBeat && previousBeat.actor === beat.actor) {
      const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const repeated = normalize(previousBeat.action) === normalize(beat.action) && normalize(previousBeat.move) === normalize(beat.move);
      check(!repeated, repeated ? { severity: "minor", beatId: beat.id, category: "variety", problem: "Two consecutive beats repeat the same action and movement.", recommendation: "Change attack height, direction, defense, movement or combo role." } : undefined);
    }
  }

  const severityOrder = { critical: 0, major: 1, minor: 2, info: 3 } as const;
  issues.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
  const penalty = issues.reduce((sum, issue) => sum + severityPenalty[issue.severity], 0);
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const strengths: string[] = [];
  if (beats.some((beat) => beat.actorPose && beat.targetPose)) strengths.push("Explicit rig poses are available for attacker and target.");
  if (beats.some((beat) => beat.vfx?.length)) strengths.push("At least one beat has an authored visual-effects cue.");
  if (beats.some((beat) => beat.sound && beat.sound !== "none")) strengths.push("Sound cues are aligned to the action timeline.");
  if (cameraKeys.length >= 2) strengths.push("Camera coverage contains multiple interpolated framing keys.");
  if (beats.some((beat) => beat.environmentAction && beat.environmentAction !== "none")) strengths.push("At least one action beat is authored to interact with a scene prop.");
  if (issues.length === 0) strengths.push("No structural timing, target-reaction or continuity issues were detected.");
  const animationCraft = analyzeAnimationCraft(scene);
  return { score, issues: issues.slice(0, 24), strengths, checks: { total, passed }, animationCraft };
}
