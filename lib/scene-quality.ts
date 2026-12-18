import type { AnimationBeat, AnimationScene, CharacterId } from "@/lib/types";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";

export interface SceneQualityIssue {
  severity: "critical" | "major" | "minor" | "info";
  beatId: string;
  category: "continuity" | "timing" | "choreography" | "pose" | "contact" | "variety" | "audio-vfx";
  problem: string;
  recommendation: string;
}

export interface SceneQualityReport {
  score: number;
  issues: SceneQualityIssue[];
  strengths: string[];
  checks: { total: number; passed: number };
}

const severityPenalty = { critical: 24, major: 12, minor: 5, info: 1 } as const;
const attackLike = (beat: AnimationBeat) => beat.actionType === "attack" || beat.actionType === "clash" || /\b(punch|kick|strike|slash|hit|smash|blast|attack)\b/i.test(`${beat.action} ${beat.move}`);
const opposingActor = (actor: CharacterId): CharacterId => actor === "vector" ? "raze" : "vector";

/** Deterministic structural QA. This checks authored animation data, not rendered pixels. */
export function analyzeSceneQuality(scene: AnimationScene): SceneQualityReport {
  const issues: SceneQualityIssue[] = [];
  // Old local projects and the bundled starter storyboard may not yet carry
  // enriched metadata. Analyze the same normalized beat contract used by the
  // compiler/audio engine so QA does not report false missing-target issues.
  const beats = scene.beats.map((beat) => normalizeBeatMetadata(beat)).sort((a, b) => a.startFrame - b.startFrame);
  let passed = 0;
  let total = 0;
  const addIssue = (issue: SceneQualityIssue) => issues.push(issue);
  const check = (condition: boolean, issue?: SceneQualityIssue) => { total += 1; if (condition) passed += 1; else if (issue) addIssue(issue); };

  for (let index = 0; index < beats.length; index += 1) {
    const beat = beats[index];
    const duration = beat.endFrame - beat.startFrame;
    check(duration >= 6, duration < 6 ? { severity: "major", beatId: beat.id, category: "timing", problem: `Beat spans only ${duration} frames.`, recommendation: "Use at least 6 frames for a readable action or merge it with a neighboring beat." } : undefined);
    check(beat.endFrame > beat.startFrame && beat.endFrame <= scene.durationFrames, !(beat.endFrame > beat.startFrame && beat.endFrame <= scene.durationFrames) ? { severity: "critical", beatId: beat.id, category: "timing", problem: "Beat timing exceeds the scene bounds.", recommendation: "Move the beat fully inside this scene." } : undefined);

    if (attackLike(beat)) {
      const legacySimultaneousClash = beat.actor === "both" && beat.actionType === "clash";
      check(beat.actor !== "both" || legacySimultaneousClash, beat.actor === "both" && !legacySimultaneousClash ? { severity: "minor", beatId: beat.id, category: "choreography", problem: "A non-clash beat uses both fighters as the primary actor.", recommendation: "Assign one primary actor and use targetActor for the other fighter." } : undefined);
      if (!legacySimultaneousClash) {
        const intentionalMiss = /\b(miss(?:es|ed)?|whiff|no contact|out of range|empty space|air punch)\b/i.test(`${beat.action} ${beat.move} ${beat.target}`);
        const validTarget = beat.targetActor === opposingActor(beat.actor as CharacterId)
          || (intentionalMiss && beat.targetActor === "none");
        check(validTarget, !validTarget ? { severity: "major", beatId: beat.id, category: "contact", problem: "Attack does not explicitly target the opposing fighter.", recommendation: "Set targetActor to the other character and define the target reaction." } : undefined);
        const validReaction = intentionalMiss
          ? beat.reaction === "none" || beat.reaction === "dodge"
          : Boolean(beat.reaction && beat.reaction !== "none");
        check(validReaction, !validReaction ? { severity: "major", beatId: beat.id, category: "contact", problem: "Attack has no visible target reaction.", recommendation: "Add block, dodge, recoil, launch, stagger or counter at the contact moment." } : undefined);
      }
      check(Boolean(beat.actorPose && beat.targetPose) || legacySimultaneousClash, !(beat.actorPose && beat.targetPose) && !legacySimultaneousClash ? { severity: "major", beatId: beat.id, category: "pose", problem: "Attack is missing explicit actor/target rig poses.", recommendation: "Generate or keyframe both characters' contact poses." } : undefined);
      check((beat.contactRatio ?? 0.68) >= 0.35 && (beat.contactRatio ?? 0.68) <= 0.85, { severity: "major", beatId: beat.id, category: "contact", problem: "Contact ratio is outside the readable action window.", recommendation: "Place contact between 35% and 85% of the beat." });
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
  if (issues.length === 0) strengths.push("No structural timing, target-reaction or continuity issues were detected.");
  return { score, issues: issues.slice(0, 24), strengths, checks: { total, passed } };
}
