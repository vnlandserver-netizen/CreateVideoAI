import type { AnimationBeat, AnimationScene, CharacterId, RigKeyframe, RigPose } from "@/lib/types";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { compileBeatsToKeyframes, evaluateRigPose, RIG_JOINTS } from "@/lib/rig-engine";
import { getRigGeometry } from "@/lib/rig-geometry";
import { cameraWorldToScreen3D, evaluateCamera } from "@/lib/camera";
import { classifyMotionFamily, createMotionPhaseFrames, isRangedBeat } from "@/lib/motion-engine";

export type AnimationPrincipleId =
  | "squash-stretch" | "anticipation" | "staging" | "pose-to-pose"
  | "follow-through" | "slow-in-out" | "arcs" | "secondary-action"
  | "timing" | "exaggeration" | "solid-drawing" | "appeal";

export type AnimationPrincipleStatus = "strong" | "needs-work" | "manual-review" | "not-applicable";

export interface AnimationPrincipleResult {
  id: AnimationPrincipleId;
  name: string;
  score: number | null;
  status: AnimationPrincipleStatus;
  evidence: string;
  recommendation: string;
  /** Beat IDs and source-frame locations supporting this diagnostic. */
  beatIds: string[];
  frames: number[];
}

export interface AnimationCraftReport {
  score: number;
  measurablePrinciples: number;
  principles: AnimationPrincipleResult[];
  disclaimer: string;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round = (value: number, digits = 1) => Number(value.toFixed(digits));
const angleDistance = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
const ATTACK_TYPES = new Set(["attack", "clash"]);
const ACTIVE_ATTACK_FAMILIES = new Set(["punch", "kick", "dash", "jump", "ranged", "clash"]);

function result(
  id: AnimationPrincipleId,
  name: string,
  score: number | null,
  evidence: string,
  recommendation: string,
  beatIds: string[] = [],
  frames: number[] = [],
  nullStatus: AnimationPrincipleStatus = "not-applicable"
): AnimationPrincipleResult {
  const bounded = score === null ? null : Math.round(clamp(score, 0, 100));
  return {
    id,
    name,
    score: bounded,
    status: bounded === null ? nullStatus : bounded >= 75 ? "strong" : "needs-work",
    evidence,
    recommendation,
    beatIds: [...new Set(beatIds)].slice(0, 12),
    frames: [...new Set(frames)].sort((a, b) => a - b).slice(0, 12)
  };
}

function actorList(beat: AnimationBeat): CharacterId[] {
  return beat.actor === "both" ? ["vector", "raze"] : [beat.actor];
}

function isAttack(beat: AnimationBeat): boolean {
  return beat.actionType ? ATTACK_TYPES.has(beat.actionType) : /\b(punch|kick|strike|slash|hit|smash|blast|attack|clash)\b/i.test(`${beat.action} ${beat.move}`);
}

function activeBeats(scene: AnimationScene): AnimationBeat[] {
  return scene.beats
    .map(normalizeBeatMetadata)
    .filter((beat) => isAttack(beat) || beat.actionType === "movement" || beat.actionType === "defense" || beat.actionType === "reaction")
    .sort((a, b) => a.startFrame - b.startFrame);
}

function numericPoseDelta(a: RigPose, b: RigPose): number {
  let max = Math.max(Math.abs(a.rootX - b.rootX) / 2, Math.abs(a.rootY - b.rootY) / 2);
  for (const joint of RIG_JOINTS) {
    if (joint.unit === "deg") max = Math.max(max, angleDistance(a[joint.key] ?? 0, b[joint.key] ?? 0));
  }
  return max;
}

function jointDelta(a: RigPose, b: RigPose): number {
  let max = 0;
  for (const joint of RIG_JOINTS) {
    if (joint.unit === "deg") max = Math.max(max, angleDistance(a[joint.key] ?? 0, b[joint.key] ?? 0));
  }
  return max;
}

function strikePoint(pose: RigPose, actor: CharacterId, beat: AnimationBeat): { x: number; y: number } {
  const geometry = getRigGeometry(pose, actor);
  const facing = pose.facing ?? (actor === "vector" ? 1 : -1);
  const side = facing >= 0 ? "right" : "left";
  if (beat.attackLimb === "left-hand") return geometry.leftHand;
  if (beat.attackLimb === "right-hand") return geometry.rightHand;
  if (beat.attackLimb === "left-foot") return geometry.leftFoot;
  if (beat.attackLimb === "right-foot") return geometry.rightFoot;
  if (beat.attackLimb === "both-hands") return { x: (geometry.leftHand.x + geometry.rightHand.x) / 2, y: (geometry.leftHand.y + geometry.rightHand.y) / 2 };
  if (beat.attackLimb === "body") return geometry.hip;
  if (beat.attackLimb === "weapon") return side === "right" ? geometry.rightHand : geometry.leftHand;
  return classifyMotionFamily(beat) === "kick"
    ? (side === "right" ? geometry.rightFoot : geometry.leftFoot)
    : (side === "right" ? geometry.rightHand : geometry.leftHand);
}

function distanceToLine(point: { x: number; y: number }, start: { x: number; y: number }, end: { x: number; y: number }): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.001) return Math.hypot(point.x - start.x, point.y - start.y);
  return Math.abs(dy * point.x - dx * point.y + end.x * start.y - end.y * start.x) / length;
}

function poseSignature(pose: RigPose): string {
  const values = [pose.rootX / 12, pose.rootY / 12, pose.rootRotation / 12, pose.torsoRotation / 12,
    pose.leftUpperArm / 12, pose.leftForearm / 12, pose.rightUpperArm / 12, pose.rightForearm / 12,
    pose.leftThigh / 12, pose.leftShin / 12, pose.rightThigh / 12, pose.rightShin / 12];
  return values.map((value) => Math.round(value)).join(":");
}

function beatPhase(scene: AnimationScene, beat: AnimationBeat) {
  const last = Math.max(0, scene.durationFrames - 1);
  const start = clamp(Math.round(beat.startFrame), 0, last);
  const end = clamp(Math.round(beat.endFrame), start + 1, scene.durationFrames);
  const phase = createMotionPhaseFrames(start, end, beat.contactRatio ?? 0.68);
  return { ...phase, end: Math.max(start, end - 1) };
}

function average(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

/**
 * Deterministic, data-backed review of the twelve classical animation principles.
 * Scores are heuristics over authored/compiled rig data, not perceptual ratings.
 * Solid drawing and visual appeal always retain a human-review gate.
 */
export function analyzeAnimationCraft(scene: AnimationScene): AnimationCraftReport {
  const beats = activeBeats(scene);
  const attackBeats = beats.filter((beat) => isAttack(beat) && !isRangedBeat(beat));
  const keys: RigKeyframe[] = (scene.rigKeyframes?.length
    ? scene.rigKeyframes
    : compileBeatsToKeyframes(scene.beats, scene.durationFrames))
    .filter((key) => Number.isInteger(key.frame) && key.frame >= 0 && key.frame < scene.durationFrames)
    .sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor));
  const cameraKeys = scene.cameraKeyframes ?? [];
  const principles: AnimationPrincipleResult[] = [];

  // 1. Squash and Stretch — look for bounded, intentional shape changes on accents.
  const impactBeats = attackBeats.filter((beat) => beat.impact >= 3);
  const deformationSamples = impactBeats.flatMap((beat) => {
    const phase = beatPhase(scene, beat);
    return actorList(beat).flatMap((actor) => [phase.drive, phase.contact, phase.followThrough].map((frame) => {
      const pose = evaluateRigPose(keys, actor, frame);
      return Math.max(Math.abs((pose.deformX ?? 1) - 1), Math.abs((pose.deformY ?? 1) - 1));
    }));
  });
  const visibleDeforms = deformationSamples.filter((value) => value >= 0.035 && value <= 0.22).length;
  principles.push(impactBeats.length
    ? result("squash-stretch", "Squash & Stretch", visibleDeforms / Math.max(1, deformationSamples.length) * 100,
      `${visibleDeforms}/${deformationSamples.length} sampled high-impact poses contain a bounded 3.5–22% scale change.`,
      "Add brief compression at contact and a controlled stretch on fast travel. Keep the head/torso volume readable and settle back to the authored proportions.", impactBeats.map((beat) => beat.id), impactBeats.map((beat) => beatPhase(scene, beat).contact))
    : result("squash-stretch", "Squash & Stretch", null, "No high-impact melee beats were available to measure.", "Review manually or add a meaningful impact/action beat."));

  // 2. Anticipation — compare the starting pose with the authored wind-up phase.
  const anticipationEvidence = attackBeats.map((beat) => {
    const phase = beatPhase(scene, beat);
    const actor = beat.actor === "both" ? "vector" : beat.actor;
    const startPose = evaluateRigPose(keys, actor, phase.anticipation);
    const windupPose = evaluateRigPose(keys, actor, phase.windup);
    const delta = numericPoseDelta(startPose, windupPose);
    return { beat, frame: phase.windup, delta };
  });
  const anticipated = anticipationEvidence.filter((item) => item.delta >= 7).length;
  principles.push(attackBeats.length
    ? result("anticipation", "Anticipation", anticipated / attackBeats.length * 100,
      `${anticipated}/${attackBeats.length} melee beats change the attacker pose by at least 7°/3.5 px before the drive phase.`,
      "Give the audience a readable pre-load: shift weight, compress the torso, draw the attacking limb back, and keep the target's guard/attention aimed at the threat.", anticipationEvidence.map((item) => item.beat.id), anticipationEvidence.map((item) => item.frame))
    : result("anticipation", "Anticipation", null, "No melee attack beats were available to measure.", "Add an attack beat or review the movement manually."));

  // 3. Staging — use the same camera projection as the renderer at key moments.
  const stagingFrames = [...new Set([
    0,
    Math.max(0, scene.durationFrames - 1),
    ...attackBeats.map((beat) => beatPhase(scene, beat).contact)
  ])].slice(0, 18);
  const stagingSamples = stagingFrames.map((frame) => {
    const camera = evaluateCamera(cameraKeys, frame);
    const dimensions = ( ["vector", "raze"] as const).map((actor) => {
      const pose = evaluateRigPose(keys, actor, frame);
      const geometry = getRigGeometry(pose, actor);
      const points = Object.values(geometry).map((point) => cameraWorldToScreen3D(point, camera, frame)).filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
      if (!points.length) return { height: 0, centerX: Number.NaN };
      const ys = points.map((point) => point.y);
      const xs = points.map((point) => point.x);
      return { height: Math.max(...ys) - Math.min(...ys), centerX: (Math.min(...xs) + Math.max(...xs)) / 2 };
    });
    const separation = Math.abs(dimensions[0].centerX - dimensions[1].centerX);
    const readable = dimensions.every((item) => item.height >= 105 && item.height <= 450)
      && Number.isFinite(separation) && separation >= 34 && separation <= 620;
    return { frame, readable, heights: dimensions.map((item) => round(item.height)), separation: round(separation) };
  });
  const readableStaging = stagingSamples.filter((sample) => sample.readable).length;
  principles.push(stagingSamples.length
    ? result("staging", "Staging", readableStaging / stagingSamples.length * 100,
      `${readableStaging}/${stagingSamples.length} sampled compositions keep both fighters within a readable projected size and separation.`,
      "Use a wide shot to establish geography, medium framing for exchanges and close inserts only when the contact point remains visible. Preserve negative space around the attacking limb.", [], stagingSamples.filter((sample) => !sample.readable).map((sample) => sample.frame))
    : result("staging", "Staging", null, "The scene has no valid frames to sample.", "Add a scene duration and review shot framing."));

  // 4. Pose to Pose — meaningful beats should contain multiple distinct poses.
  const poseKeyCoverage = attackBeats.map((beat) => {
    const phase = beatPhase(scene, beat);
    const actor = beat.actor === "both" ? "vector" : beat.actor;
    const actorKeys = keys.filter((key) => key.actor === actor && key.frame >= phase.anticipation && key.frame <= phase.end);
    const distinctFrames = new Set(actorKeys.map((key) => key.frame)).size;
    return { beat, count: distinctFrames, frame: phase.contact };
  });
  const blocked = poseKeyCoverage.filter((item) => item.count >= 4).length;
  principles.push(attackBeats.length
    ? result("pose-to-pose", "Pose to Pose", blocked / attackBeats.length * 100,
      `${blocked}/${attackBeats.length} melee beats contain at least four distinct authored/compiled pose keys across the action.`,
      "Block the anticipation, extreme attack, contact, reaction and recovery as distinct poses before refining in-betweens. Keep hand-authored breakdowns where interpolation feels mechanical.", poseKeyCoverage.map((item) => item.beat.id), poseKeyCoverage.map((item) => item.frame))
    : result("pose-to-pose", "Pose to Pose", null, "No melee beats were available to measure.", "Add an action beat or review frame-by-frame."));

  // 5. Follow-through — after contact, attacker or receiver must continue/settle visibly.
  const followEvidence = attackBeats.map((beat) => {
    const phase = beatPhase(scene, beat);
    const attacker = beat.actor === "both" ? "vector" : beat.actor;
    const target: CharacterId = beat.targetActor && beat.targetActor !== "none"
      ? beat.targetActor
      : attacker === "vector" ? "raze" : "vector";
    const attackerAtContact = evaluateRigPose(keys, attacker, phase.contact);
    const attackerAtEnd = evaluateRigPose(keys, attacker, phase.end);
    const targetAtContact = evaluateRigPose(keys, target, phase.contact);
    const targetAtEnd = evaluateRigPose(keys, target, phase.end);
    const attackerTravel = Math.hypot(attackerAtEnd.rootX - attackerAtContact.rootX, attackerAtEnd.rootY - attackerAtContact.rootY);
    const targetTravel = Math.hypot(targetAtEnd.rootX - targetAtContact.rootX, targetAtEnd.rootY - targetAtContact.rootY);
    const angular = Math.max(jointDelta(attackerAtContact, attackerAtEnd), jointDelta(targetAtContact, targetAtEnd));
    const readable = attackerTravel >= 3 || targetTravel >= 4 || angular >= 7;
    return { beat, frame: phase.contact, readable, attackerTravel, targetTravel, angular };
  });
  const followCount = followEvidence.filter((item) => item.readable).length;
  principles.push(attackBeats.length
    ? result("follow-through", "Follow Through", followCount / attackBeats.length * 100,
      `${followCount}/${attackBeats.length} melee beats continue or settle by at least 3–4 px or 7° after contact.`,
      "Let the striking limb travel past the contact point, then counterbalance the torso and head. The receiver should absorb, recoil, stumble, block or recover after the actual contact frame.", followEvidence.map((item) => item.beat.id), followEvidence.map((item) => item.frame))
    : result("follow-through", "Follow Through", null, "No melee beats were available to measure.", "Review the post-contact frames manually."));

  // 6. Slow In / Slow Out — look for authored easing or clear velocity variation.
  const easingEvidence = attackBeats.map((beat) => {
    const phase = beatPhase(scene, beat);
    const actor = beat.actor === "both" ? "vector" : beat.actor;
    const actorKeys = keys.filter((key) => key.actor === actor && key.frame >= phase.anticipation && key.frame <= phase.end);
    const easedSegments = actorKeys.slice(1).filter((key) => key.easing !== "linear" || Boolean(key.easingCurve)).length;
    const easingRatio = actorKeys.length > 1 ? easedSegments / (actorKeys.length - 1) : 0;
    const velocities: number[] = [];
    const sampleFrames = [phase.anticipation, phase.windup, phase.drive, phase.contact, phase.followThrough, phase.end];
    for (let index = 1; index < sampleFrames.length; index += 1) {
      const previous = evaluateRigPose(keys, actor, sampleFrames[index - 1]);
      const current = evaluateRigPose(keys, actor, sampleFrames[index]);
      const span = Math.max(1, sampleFrames[index] - sampleFrames[index - 1]);
      velocities.push(Math.hypot(current.rootX - previous.rootX, current.rootY - previous.rootY) / span + jointDelta(previous, current) / span * 0.35);
    }
    const mean = average(velocities);
    const variation = mean > 0.001 ? Math.max(...velocities) / mean - Math.min(...velocities) / mean : 0;
    return { beat, frame: phase.drive, score: Math.max(easingRatio, clamp(variation / 1.6, 0, 1)) };
  });
  const easeScore = average(easingEvidence.map((item) => item.score)) * 100;
  principles.push(attackBeats.length
    ? result("slow-in-out", "Slow In / Slow Out", easeScore,
      `${round(easeScore)}% heuristic easing signal from authored curves and sampled velocity variation across action phases.`,
      "Use acceleration into the drive, a clear contact accent and a controlled deceleration/recovery. Avoid applying identical easing to every phase.", easingEvidence.map((item) => item.beat.id), easingEvidence.map((item) => item.frame))
    : result("slow-in-out", "Slow In / Slow Out", null, "No action segments were available to measure.", "Review keyframe spacing and easing curves manually."));

  // 7. Arcs — assess curved paths only where the action/trajectory calls for them.
  const arcBeats = attackBeats.filter((beat) => {
    const family = classifyMotionFamily(beat);
    return beat.trajectory === "arc" || beat.trajectory === "sweep" || beat.trajectory === "jump" || family === "kick" || family === "dodge" || family === "jump";
  });
  const arcEvidence = arcBeats.map((beat) => {
    const phase = beatPhase(scene, beat);
    const actor = beat.actor === "both" ? "vector" : beat.actor;
    const frames = [phase.anticipation, Math.round((phase.anticipation + phase.drive) / 2), phase.drive, phase.contact, phase.followThrough];
    const points = frames.map((frame) => strikePoint(evaluateRigPose(keys, actor, frame), actor, beat));
    const deviation = points.slice(1, -1).reduce((max, point) => Math.max(max, distanceToLine(point, points[0], points[points.length - 1])), 0);
    const explicitCurve = keys.some((key) => key.actor === actor && key.frame >= phase.anticipation && key.frame <= phase.end && Boolean(key.motionCurve));
    return { beat, frame: phase.drive, curved: deviation >= 4 || explicitCurve, deviation };
  });
  const curvedCount = arcEvidence.filter((item) => item.curved).length;
  principles.push(arcBeats.length
    ? result("arcs", "Arcs", curvedCount / arcBeats.length * 100,
      `${curvedCount}/${arcBeats.length} curved-action beats show at least 4 px of sampled trajectory curvature or an authored root Bézier path.`,
      "For roundhouse kicks, evasions, jumps and sweeping attacks, shape the hand/foot path deliberately. Keep straight-line punches only when a direct thrust is the intended action.", arcEvidence.map((item) => item.beat.id), arcEvidence.map((item) => item.frame))
    : result("arcs", "Arcs", null, "No kick, sweep, jump or explicitly arcing melee beat was found; direct strikes do not require curved paths.", "Add a curved movement only when it serves the choreography, then shape the limb path rather than bending every action."));

  // 8. Secondary Action — look for overlap keys and independent head/torso motion.
  const actingEvidence = attackBeats.map((beat) => {
    const phase = beatPhase(scene, beat);
    const actors = actorList(beat);
    const actorKeys = keys.filter((key) => actors.includes(key.actor) && key.frame >= phase.anticipation && key.frame <= phase.end);
    const hasOverlap = actorKeys.some((key) => key.overlap);
    const actor = actors[0];
    const start = evaluateRigPose(keys, actor, phase.windup);
    const end = evaluateRigPose(keys, actor, phase.contact);
    const headDelta = angleDistance(start.headRotation, end.headRotation);
    const torsoDelta = angleDistance(start.torsoRotation, end.torsoRotation);
    const armDelta = Math.max(angleDistance(start.leftUpperArm, end.leftUpperArm), angleDistance(start.rightUpperArm, end.rightUpperArm));
    const independentActing = (headDelta >= 4 || torsoDelta >= 6) && Math.abs(armDelta - Math.max(headDelta, torsoDelta)) >= 2;
    return { beat, frame: phase.contact, expressive: hasOverlap || independentActing };
  });
  const actingCount = actingEvidence.filter((item) => item.expressive).length;
  principles.push(attackBeats.length
    ? result("secondary-action", "Secondary Action", actingCount / attackBeats.length * 100,
      `${actingCount}/${attackBeats.length} beats include an overlap key or separately changing head/torso acting.`,
      "Add head tracking, shoulder counter-rotation, hand preparation, guard adjustment and small balance corrections that support—not compete with—the main action.", actingEvidence.map((item) => item.beat.id), actingEvidence.map((item) => item.frame))
    : result("secondary-action", "Secondary Action", null, "No melee beats were available to measure.", "Review head, torso and guard behavior during action."));

  // 9. Timing — keep distinct phases and readable contact windows.
  const timingEvidence = attackBeats.map((beat) => {
    const phase = beatPhase(scene, beat);
    const distinct = new Set([phase.anticipation, phase.windup, phase.drive, phase.contact, phase.followThrough, phase.recovery]).size;
    const ratio = beat.contactRatio ?? 0.68;
    const duration = beat.endFrame - beat.startFrame;
    const good = duration >= 12 && ratio >= 0.4 && ratio <= 0.82 && distinct >= 5 && (beat.hitStopFrames ?? 0) <= 8;
    return { beat, frame: phase.contact, good, duration, ratio, distinct };
  });
  const timingCount = timingEvidence.filter((item) => item.good).length;
  principles.push(attackBeats.length
    ? result("timing", "Timing", timingCount / attackBeats.length * 100,
      `${timingCount}/${attackBeats.length} melee beats have ≥12 frames, a 40–82% contact window, five distinct phases and ≤8 hit-stop frames.`,
      "Reserve enough frames for anticipation and recovery. Make fast actions use clear spacing and short accents; avoid stretching every impact into a long freeze.", timingEvidence.map((item) => item.beat.id), timingEvidence.map((item) => item.frame))
    : result("timing", "Timing", null, "No melee beats were available to measure.", "Review shot/beat timing in the animatic."));

  // 10. Exaggeration — accent keyframes should be visibly pushed, but remain bounded.
  const exaggerationEvidence = impactBeats.map((beat) => {
    const phase = beatPhase(scene, beat);
    const actor = beat.actor === "both" ? "vector" : beat.actor;
    const samples = [phase.windup, phase.drive, phase.contact, phase.followThrough].map((frame) => evaluateRigPose(keys, actor, frame));
    const scalePush = samples.some((pose) => Math.max(Math.abs((pose.deformX ?? 1) - 1), Math.abs((pose.deformY ?? 1) - 1)) >= 0.045);
    const angularPush = samples.some((pose) => Math.abs(pose.torsoRotation) >= 16 || Math.abs(pose.rootRotation) >= 10);
    return { beat, frame: phase.contact, pushed: scalePush || angularPush };
  });
  const pushedCount = exaggerationEvidence.filter((item) => item.pushed).length;
  principles.push(impactBeats.length
    ? result("exaggeration", "Exaggeration", pushedCount / impactBeats.length * 100,
      `${pushedCount}/${impactBeats.length} high-impact beats contain at least 4.5% deformation or a pronounced torso/root accent.`,
      "Push the contact pose and reaction enough to read at thumbnail size, then settle to a believable balance. Keep exaggeration consistent with character weight and action style.", exaggerationEvidence.map((item) => item.beat.id), exaggerationEvidence.map((item) => item.frame))
    : result("exaggeration", "Exaggeration", null, "No high-impact beats were available to measure.", "Use exaggeration selectively for action accents, not on every frame."));

  // 11. Solid Drawing — a line-rig data model cannot validate volume/foreshortening.
  const handDrawnCels = (scene.drawingCels ?? []).filter((cel) => cel.strokes.length > 0 || Boolean(cel.rasterDataUrl) || Boolean(cel.rasterLayers?.some((layer) => layer.visible && layer.dataUrl))).length;
  principles.push(result("solid-drawing", "Solid Drawing", null,
    `The current line-segment rig preserves fixed limb lengths; ${handDrawnCels} authored drawing cels are available for silhouette/foreshortening corrections. Volume, perspective and drawing appeal require visual review.`,
    "Use frame-specific vector/raster corrections for foreshortened limbs, overlapping forms, torso twists and perspective changes. Inspect front, side and three-quarter silhouettes manually.", [], [], "manual-review"));

  // 12. Appeal — use pose and action variety only as a warning, not a quality verdict.
  const contactPoses = attackBeats.flatMap((beat) => actorList(beat).map((actor) => {
    const frame = beatPhase(scene, beat).contact;
    return { beat, actor, frame, signature: poseSignature(evaluateRigPose(keys, actor, frame)) };
  }));
  const uniquePoseRatio = contactPoses.length ? new Set(contactPoses.map((item) => item.signature)).size / contactPoses.length : 0;
  const styleVariety = attackBeats.length ? new Set(attackBeats.map((beat) => `${beat.combatStyle ?? ""}:${classifyMotionFamily(beat)}`)).size / Math.min(4, attackBeats.length) : 0;
  principles.push(attackBeats.length
    ? result("appeal", "Appeal", null,
      `${Math.round(uniquePoseRatio * 100)}% of sampled contact poses are structurally distinct; action-family variety signal is ${Math.round(Math.min(1, styleVariety) * 100)}%. These are variety signals only, not a measure of character charm, personality or design appeal.`,
      "Vary silhouettes, attack height, stance, rhythm and tactical intent. Give each character a recognizable way to stand, react and recover; a human reviewer must judge personality and visual appeal.", attackBeats.map((beat) => beat.id), contactPoses.map((item) => item.frame), "manual-review")
    : result("appeal", "Appeal", null, "No contact poses were available for a pose-variety estimate.", "Review character personality and silhouette manually.", [], [], "manual-review"));

  const measurable = principles.filter((item) => item.score !== null);
  const score = Math.round(average(measurable.map((item) => item.score ?? 0)));
  return {
    score,
    measurablePrinciples: measurable.length,
    principles,
    disclaimer: "Heuristic review of timeline/rig data, not a pixel-level or human animation-quality verdict. Solid Drawing and visual Appeal require human review."
  };
}
