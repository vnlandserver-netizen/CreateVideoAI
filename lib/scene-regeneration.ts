import type { AnimationScene, EnvironmentJoint } from "@/lib/types";

/**
 * Merge newly generated scene direction with editor-authored assets.
 * Drawn cels and character acting are user work and must survive AI regeneration.
 * Physics constraints are retained only when both referenced props still exist.
 */
export function mergeRegeneratedSceneData(
  current: AnimationScene,
  replacement: AnimationScene
): AnimationScene {
  const propIds = new Set((replacement.environmentProps ?? []).map((prop) => prop.id));
  const retainedJoints: EnvironmentJoint[] = (current.environmentJoints ?? []).filter(
    (joint) => propIds.has(joint.bodyA) && propIds.has(joint.bodyB)
  );

  return {
    ...replacement,
    ...(current.drawingCels ? { drawingCels: current.drawingCels } : {}),
    ...(current.characterStyleKeyframes
      ? { characterStyleKeyframes: current.characterStyleKeyframes }
      : {}),
    ...(retainedJoints.length ? { environmentJoints: retainedJoints } : { environmentJoints: [] })
  };
}
