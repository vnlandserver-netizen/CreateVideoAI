import type { AnimationScene } from "@/lib/types";
import type { CameraKeyframe } from "@/lib/camera";
import { compileBeatsToKeyframes, evaluateRigPose } from "@/lib/rig-engine";

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/**
 * Create a restrained, editable camera plan from scene geography and combat beats.
 * This is a starting cut, not an aesthetic guarantee: artists can edit every key.
 */
export function createAutoCinematicCameraPlan(scene: AnimationScene): CameraKeyframe[] {
  const lastFrame = Math.max(1, scene.durationFrames - 1);
  const rig = scene.rigKeyframes?.length ? scene.rigKeyframes : compileBeatsToKeyframes(scene.beats, scene.durationFrames);
  const keys = new Map<number, CameraKeyframe>();
  const makeKey = (frame: number, values: Partial<CameraKeyframe>): CameraKeyframe => ({
    frame: clamp(Math.round(frame), 0, lastFrame),
    x: 480, y: 270, zoom: 1, roll: 0,
    shot: "wide", angle: "eye-level", move: "static",
    ...values
  });
  keys.set(0, makeKey(0, { shot: "wide", zoom: 1, x: 480, y: 270, move: "static" }));

  const candidates = scene.beats
    .filter((beat) => beat.actionType === "attack" || beat.actionType === "clash" || beat.actionType === "reaction")
    .map((beat) => ({ beat, contact: clamp(Math.round(beat.startFrame + (beat.endFrame - beat.startFrame) * (beat.contactRatio ?? 0.68)), 0, lastFrame) }))
    .sort((a, b) => b.beat.impact - a.beat.impact || a.contact - b.contact);

  const selected: typeof candidates = [];
  for (const candidate of candidates) {
    if (selected.every((item) => Math.abs(item.contact - candidate.contact) >= 14)) selected.push(candidate);
    if (selected.length >= 3) break;
  }
  selected.sort((a, b) => a.contact - b.contact);

  for (const { beat, contact } of selected) {
    const actor = beat.actor === "raze" ? "raze" : "vector";
    const target = beat.targetActor === "none" ? (actor === "vector" ? "raze" : "vector") : beat.targetActor ?? (actor === "vector" ? "raze" : "vector");
    const actorPose = evaluateRigPose(rig, actor, contact);
    const targetPose = evaluateRigPose(rig, target, contact);
    const centerX = clamp((actorPose.rootX + targetPose.rootX) / 2, 190, 770);
    const centerY = clamp((actorPose.rootY + targetPose.rootY) / 2 - 58, 180, 390);
    const preFrame = Math.max(0, contact - 5);
    keys.set(preFrame, makeKey(preFrame, {
      x: centerX, y: centerY, zoom: 1.16, shot: "medium", angle: "eye-level", move: "track"
    }));
    keys.set(contact, makeKey(contact, {
      x: centerX, y: centerY,
      zoom: beat.impact >= 4 ? 1.48 : 1.18,
      shot: beat.impact >= 4 ? "close-up" : "medium",
      angle: beat.combatStyle === "heavy" ? "low-angle" : "eye-level",
      move: beat.impact >= 4 ? "push-in" : "track",
      roll: beat.combatStyle === "energy" ? 2 : 0
    }));
  }

  const ending = makeKey(lastFrame, { x: 480, y: 270, zoom: 1, shot: "wide", angle: "eye-level", move: "pull-out" });
  keys.set(lastFrame, ending);
  const result = [...keys.values()].sort((a, b) => a.frame - b.frame);
  if (result.length === 1) return [result[0], makeKey(lastFrame, {})];
  return result.slice(0, 8);
}
