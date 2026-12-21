export interface CharacterProportions {
  headScale: number;
  torsoScale: number;
  armScale: number;
  legScale: number;
  limbScale: number;
}
export type CharacterProportionSet = Record<CharacterId, CharacterProportions>;

export type CharacterId = "vector" | "raze";
export type BeatActor = CharacterId | "both";
export type BeatActionType = "attack" | "defense" | "movement" | "reaction" | "clash" | "stance" | "environment";
export type ReactionType = "none" | "block" | "dodge" | "recoil" | "heavy-recoil" | "launch" | "stagger" | "counter";
export type TrajectoryType = "direct" | "arc" | "sweep" | "dash" | "backstep" | "jump" | "fall" | "stationary";
export type VfxCue = "speed-trail" | "afterimage" | "impact-burst" | "block-sparks" | "shockwave" | "dust" | "energy-aura" | "slash-trail";
export type SoundCue = "none" | "whoosh" | "punch" | "kick" | "block" | "energy" | "explosion" | "footstep";
export type EasingName = "linear" | "ease-in" | "ease-out" | "ease-in-out";
export type SceneEnvironment = "training-arena" | "desktop-world" | "voxel-world" | "neon-city" | "industrial" | "abstract-space";
export type EnvironmentPropType = "block" | "crate" | "platform" | "panel" | "window" | "portal" | "button" | "data-cube" | "cursor" | "selection" | "timeline" | "brush" | "eraser";
export type EnvironmentAction = "none" | "break" | "fracture" | "build" | "activate" | "push" | "throw" | "bounce" | "interact";
export type CombatStyle = "martial-arts" | "speedster" | "aerial" | "heavy" | "weapon" | "energy" | "tactical" | "environmental";

export interface EnvironmentProp {
  id: string;
  type: EnvironmentPropType;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  label?: string;
}
export type EnvironmentJointType = "distance" | "revolute" | "weld" | "spring";
export interface EnvironmentJoint {
  id: string;
  type: EnvironmentJointType;
  bodyA: string;
  bodyB: string;
  anchorA?: { x: number; y: number };
  anchorB?: { x: number; y: number };
  restLength?: number;
  minLength?: number;
  maxLength?: number;
  referenceAngle?: number;
  stiffness?: number;
  damping?: number;
  enabled?: boolean;
}

/** Angles are degrees. Arm/leg angles are measured from the local downward axis. */
export interface RigPose {
  /** Horizontal facing direction. Optional for backwards compatibility with legacy projects. */
  facing?: 1 | -1;
  /** Subtle whole-rig squash/stretch scale, centered on the root. Defaults to 1. */
  deformX?: number;
  deformY?: number;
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

export interface MotionCurve {
  /** Cubic Bezier offsets relative to the start and end root positions. */
  type: "bezier";
  control1X: number;
  control1Y: number;
  control2X: number;
  control2Y: number;
}

export interface CombatZoneSettings {
  enabled: boolean;
  hitRadius: number;
  hurtRadius: number;
}

export interface RigKeyframe {
  id: string;
  frame: number;
  actor: CharacterId;
  label: string;
  easing: EasingName;
  pose: RigPose;
  /** World-space foot anchors. Null means the foot is free. */
  footLocks?: FootLocks;
  /** Automatic anchors are regenerated after pose edits; manual anchors are preserved. */
  footLocksMode?: "automatic" | "manual";
  /** Enable subtle joint-group lag (overlapping action) while interpolating into this key. */
  overlap?: boolean;
  /** Optional cubic Bezier root trajectory from the previous keyframe to this one. */
  motionCurve?: MotionCurve;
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
  /** Enriched choreography metadata. Optional to migrate v0.1-v0.4 local projects. */
  actionType?: BeatActionType;
  /** Optional combat archetype used to shape movement timing and poses. */
  combatStyle?: CombatStyle;
  targetActor?: CharacterId | "none";
  reaction?: ReactionType;
  trajectory?: TrajectoryType;
  contactRatio?: number;
  vfx?: VfxCue[];
  sound?: SoundCue;
  /** AI-authored full rig snapshots at the action/contact pose; optional for legacy projects. */
  actorPose?: RigPose;
  targetPose?: RigPose;
  /** Editable attack/defense radii. Defaults are inferred for legacy projects. */
  combatZones?: CombatZoneSettings;
  /** Optional, renderer-supported interaction with a scene prop. */
  environmentAction?: EnvironmentAction;
  environmentTargetId?: string;
}

export type DrawingTool = "pen" | "eraser" | "line" | "arrow" | "rectangle" | "ellipse" | "bezier";
export interface VectorStroke {
  id: string;
  tool: DrawingTool;
  color: string;
  size: number;
  points: DrawingPoint[];
  /** Editable cubic Bézier handles for curves authored in the drawing editor. */
  curveControls?: { control1: { x: number; y: number }; control2: { x: number; y: number } };
}
export interface RasterDrawingLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  /** Transparent PNG for this independent paint layer. Omitted means blank. */
  dataUrl?: string;
}
export interface DrawingPoint {
  x: number;
  y: number;
  /** Normalized stylus pressure. Mouse input uses a stable fallback of 0.5. */
  pressure?: number;
}
export interface VectorDrawingCel {
  id: string;
  frame: number;
  actor: CharacterId;
  strokes: VectorStroke[];
  /** Optional transparent PNG cel, exposed until the next raster cel for this actor. */
  rasterDataUrl?: string;
  /** Optional independent raster paint stack; omitted on legacy projects. */
  rasterLayers?: RasterDrawingLayer[];
  /** An explicit blank raster exposure that stops the previous PNG cel from holding. */
  rasterCleared?: boolean;
}
export type CharacterFaceStyle = "none" | "eyes" | "visor" | "angry";
export type CharacterHandStyle = "fist" | "open" | "blade" | "energy";
export interface CharacterStyleKeyframe {
  id: string;
  frame: number;
  actor: CharacterId;
  faceStyle: CharacterFaceStyle;
  handStyle: CharacterHandStyle;
}
export interface CharacterLook {
  accentColor: string;
  faceStyle: CharacterFaceStyle;
  handStyle: CharacterHandStyle;
}
export type CharacterLookSet = Record<CharacterId, CharacterLook>;

export interface AnimationScene {
  id: string;
  title: string;
  durationFrames: number;
  summary: string;
  beats: AnimationBeat[];
  /** Explicit, editable per-character joint keyframes. Optional for v0.1 project migration. */
  rigKeyframes?: RigKeyframe[];
  /** Camera framing and motion are evaluated on every preview/export frame. */
  cameraKeyframes?: import("@/lib/camera").CameraKeyframe[];
  environment?: SceneEnvironment;
  environmentProps?: EnvironmentProp[];
  /** Optional 2D physical constraints between environment props. */
  environmentJoints?: EnvironmentJoint[];
  /** Frame-accurate vector overlay cels; optional for legacy projects. */
  drawingCels?: VectorDrawingCel[];
  /** Stepped face/hand acting changes; the latest key is held until replaced. */
  characterStyleKeyframes?: CharacterStyleKeyframe[];
}

export interface Storyboard {
  title: string;
  logline: string;
  durationSeconds: number;
  scenes: AnimationScene[];
  characters: CharacterId[];
}

export interface GenerateRequest {
  directorSkills?: Array<"storyboarding" | "2d-animation" | "camera-language" | "desktop-world" | "creator-vs-canvas" | "voxel-world" | "environment-interaction" | "visual-art-direction" | "editing-rhythm" | "combat-choreography">;
  idea: string;
  durationSeconds: number;
  intensity: "high" | "extreme";
  model?: string;
}
