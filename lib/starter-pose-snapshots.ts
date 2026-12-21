import type { AnimationBeat, Storyboard } from "@/lib/types";
import { compileBeatsToKeyframes, evaluateRigPose } from "@/lib/rig-engine";

const isAuthoredAttack = (beat: AnimationBeat) => beat.actionType === "attack" || beat.actionType === "clash";

/**
 * Give the bundled starter film portable, explicit pose snapshots for its attacks.
 * The snapshots are baked from the deterministic rig compiler (not claimed to be
 * AI-authored). This makes the example project self-contained and lets Engine QA
 * inspect the exact poses that the compiler will use rather than reporting every
 * local starter beat as a missing-pose issue.
 */
export function addStarterPoseSnapshots(storyboard: Storyboard): Storyboard {
  return {
    ...storyboard,
    scenes: storyboard.scenes.map((scene) => {
      const baselineKeys = compileBeatsToKeyframes(scene.beats, scene.durationFrames);
      const beats = scene.beats.map((beat) => {
        if (!isAuthoredAttack(beat) || beat.actor === "both") return { ...beat };
        const actor = beat.actor;
        const target = beat.targetActor && beat.targetActor !== "none"
          ? beat.targetActor
          : actor === "vector" ? "raze" : "vector";
        const span = Math.max(1, beat.endFrame - beat.startFrame);
        const contactFrame = Math.max(0, Math.min(scene.durationFrames - 1,
          Math.round(beat.startFrame + span * (beat.contactRatio ?? 0.68))));
        const reactionFrame = Math.max(contactFrame, Math.min(scene.durationFrames - 1,
          beat.startFrame + Math.round(span * 0.88)));
        return {
          ...beat,
          actorPose: beat.actorPose ?? { ...evaluateRigPose(baselineKeys, actor, contactFrame) },
          targetPose: beat.targetPose ?? { ...evaluateRigPose(baselineKeys, target, reactionFrame) }
        };
      });
      return { ...scene, beats };
    })
  };
}
