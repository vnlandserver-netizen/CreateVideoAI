export type CharacterId = "vector" | "raze";
export type BeatActor = CharacterId | "both";
export type EasingName = "linear" | "ease-in" | "ease-out" | "ease-in-out";

/** Angles are degrees. Arm/leg angles are measured from the local downward axis. */
export interface RigPose {
  rootX: number;
  rootY: number;
  rootRotation: number;
  headRotation: number;
  torsoRotation: number;
  leftUpperArm: number;
  leftForearm: number;
  rightUpperArm: number;
  rightForearm: number;
  leftThigh: number;
  leftShin: number;
  rightThigh: number;
  rightShin: number;
}

export interface FootLocks {
  leftFoot?: { x: number; y: number } | null;
  rightFoot?: { x: number; y: number } | null;
}

export type RigHandleId =
  | "root" | "head"
  | "leftElbow" | "leftHand" | "rightElbow" | "rightHand"
  | "leftKnee" | "leftFoot" | "rightKnee" | "rightFoot";

export interface RigKeyframe {
  id: string;
  frame: number;
  actor: CharacterId;
  label: string;
  easing: EasingName;
  pose: RigPose;
  /** World-space foot anchors. Null means the foot is free. */
  footLocks?: FootLocks;
}

export interface AnimationBeat {
  id: string;
  startFrame: number;
  endFrame: number;
  actor: BeatActor;
  action: string;
  move: string;
  target: string;
  effect: string;
  impact: number;
}

export interface AnimationScene {
  id: string;
  title: string;
  durationFrames: number;
  summary: string;
  beats: AnimationBeat[];
  /** Explicit, editable per-character joint keyframes. Optional for v0.1 project migration. */
  rigKeyframes?: RigKeyframe[];
}

export interface Storyboard {
  title: string;
  logline: string;
  durationSeconds: number;
  scenes: AnimationScene[];
  characters: CharacterId[];
}

export interface GenerateRequest {
  idea: string;
  durationSeconds: number;
  intensity: "high" | "extreme";
  model?: string;
}
