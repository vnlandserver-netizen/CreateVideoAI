export interface CharacterProportions {
  headScale: number;
  torsoScale: number;
  armScale: number;
  legScale: number;
  limbScale: number;
  upperArmScale?: number;
  forearmScale?: number;
  upperLegScale?: number;
  lowerLegScale?: number;
  shoulderWidth?: number;
  handScale?: number;
  footScale?: number;
  neckScale?: number;
}
export type CharacterProportionSet = Record<CharacterId, CharacterProportions>;

/** Fully resolved proportions used by rig geometry after legacy defaults are applied. */
export interface ResolvedCharacterProportions extends CharacterProportions {
  upperArmScale: number;
  forearmScale: number;
  upperLegScale: number;
  lowerLegScale: number;
  shoulderWidth: number;
  handScale: number;
  footScale: number;
  neckScale: number;
}

export type FrameRate = 24 | 27 | 30;
export type CharacterId = "vector" | "raze";
export type BeatActor = CharacterId | "both";
export type BeatActionType = "attack" | "defense" | "movement" | "reaction" | "clash" | "stance" | "environment";
export type ReactionType = "none" | "block" | "dodge" | "recoil" | "heavy-recoil" | "launch" | "stagger" | "counter";
export type TrajectoryType = "direct" | "arc" | "sweep" | "dash" | "backstep" | "jump" | "fall" | "stationary";
export type VfxCue = "speed-trail" | "afterimage" | "impact-burst" | "block-sparks" | "shockwave" | "dust" | "energy-aura" | "slash-trail";
export type SoundCue = "none" | "whoosh" | "punch" | "kick" | "block" | "energy" | "explosion" | "footstep";
export type EasingName = "linear" | "ease-in" | "ease-out" | "ease-in-out";
export interface CubicBezierEasing { x1: number; y1: number; x2: number; y2: number; }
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
  /** Neck and pelvis articulation add independent follow-through pivots. */
  neckRotation?: number;
  spineRotation?: number;
  pelvisRotation?: number;
  /** Wrist and ankle pivots let hands/feet counter-rotate independently from forearms/shins. */
  leftWristRotation?: number;
  rightWristRotation?: number;
  leftAnkleRotation?: number;
  rightAnkleRotation?: number;
  /** Foot roll around the ankle and toe articulation, in degrees. Legacy poses default to zero. */
  leftFootRoll?: number;
  rightFootRoll?: number;
  leftToeAngle?: number;
  rightToeAngle?: number;
  /** Shape-animation channels. Optional so all v1 projects remain readable. */
  torsoBend?: number;
  shoulderTilt?: number;
  headDeformX?: number;
  headDeformY?: number;
  leftArmCurve?: number;
  rightArmCurve?: number;
  leftLegCurve?: number;
  rightLegCurve?: number;
  leftHandSplay?: number;
  rightHandSplay?: number;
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
  /** Optional custom cubic-Bezier temporal easing for the segment ending at this key. */
  easingCurve?: CubicBezierEasing;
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
  /** Explicit combat rig region used by choreography diagnostics and future contact tooling. */
  attackLimb?: "left-hand" | "right-hand" | "left-foot" | "right-foot" | "both-hands" | "weapon" | "body";
  targetRegion?: "head" | "upper-body" | "core" | "left-arm" | "right-arm" | "left-leg" | "right-leg" | "environment";
  contactOutcome?: "hit" | "blocked" | "glancing" | "dodged" | "clash" | "miss";
  /** Extra output frames held at contact; does not alter authored source-frame keys. */
  hitStopFrames?: number;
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
export type CharacterBodyStyle = "fluid" | "classic" | "heavy";
export interface CharacterLook {
  accentColor: string;
  faceStyle: CharacterFaceStyle;
  handStyle: CharacterHandStyle;
  bodyStyle?: CharacterBodyStyle;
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
  /** Shot-planning metadata used by the dedicated animatic review workspace. */
  shotType?: "establishing" | "wide" | "medium" | "close-up" | "insert" | "reaction";
  transition?: "cut" | "dissolve" | "whip-pan" | "match-cut" | "fade";
  animaticStatus?: "draft" | "review" | "approved";
  animaticChecks?: { composition: boolean; screenDirection: boolean; timing: boolean; tempSound: boolean };
  shotNotes?: string;
}

export interface Storyboard {
  /** Legacy projects without this field are interpreted as 24 FPS; new projects default to 30. */
  frameRate?: FrameRate;
  title: string;
  logline: string;
  durationSeconds: number;
  scenes: AnimationScene[];
  characters: CharacterId[];
}

export interface GenerateRequest {
  frameRate?: 27 | 30;
  directorSkills?: Array<"storyboarding" | "2d-animation" | "camera-language" | "desktop-world" | "creator-vs-canvas" | "voxel-world" | "environment-interaction" | "visual-art-direction" | "editing-rhythm" | "combat-choreography">;
  idea: string;
  durationSeconds: number;
  intensity: "high" | "extreme";
  model?: string;
}
