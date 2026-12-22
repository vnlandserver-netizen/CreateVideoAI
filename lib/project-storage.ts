import type { AnimationBeat, AnimationScene, CharacterId, EasingName, RigKeyframe, RigPose, Storyboard, CharacterProportionSet, CharacterLookSet, VectorDrawingCel } from "@/lib/types";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { DEFAULT_CHARACTER_PROPORTIONS, normalizeCharacterProportions } from "@/lib/rig-geometry";
import { DEFAULT_CHARACTER_LOOKS, normalizeCharacterLook } from "@/lib/character-design";
import { CAMERA_ANGLES, CAMERA_MOVES, CAMERA_SHOTS, normalizeCameraKeyframes } from "@/lib/camera";
import { normalizeFrameRate } from "@/lib/frame-rate";

export interface SavedAudioAsset {
  id: string;
  name: string;
  volume: number;
  startFrame: number;
  sceneId?: string;
  /** Present in portable .stickforge files; omitted from compact local autosaves. */
  dataBase64?: string;
}

export interface SavedAudioTracks {
  music?: SavedAudioAsset;
  dialogue?: SavedAudioAsset;
  foley: SavedAudioAsset[];
}

export interface SavedProject {
  storyboard: Storyboard;
  projectName: string;
  idea: string;
  durationSeconds: number;
  intensity: "high" | "extreme";
  model: string;
  speed: "fast" | "extreme";
  characterProportions: CharacterProportionSet;
  characterLooks: CharacterLookSet;
  audioTracks?: SavedAudioTracks;
}

const POSE_KEYS: Array<keyof RigPose> = [
  "rootX", "rootY", "rootRotation", "headRotation", "torsoRotation",
  "leftUpperArm", "leftForearm", "rightUpperArm", "rightForearm",
  "leftThigh", "leftShin", "rightThigh", "rightShin"
];
const EASINGS: EasingName[] = ["linear", "ease-in", "ease-out", "ease-in-out"];
const MODELS = ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"];
const ACTION_TYPES = ["attack", "defense", "movement", "reaction", "clash", "stance", "environment"];
const COMBAT_STYLES = ["martial-arts", "speedster", "aerial", "heavy", "weapon", "energy", "tactical", "environmental"];
const REACTIONS = ["none", "block", "dodge", "recoil", "heavy-recoil", "launch", "stagger", "counter"];
const TRAJECTORIES = ["direct", "arc", "sweep", "dash", "backstep", "jump", "fall", "stationary"];
const VFX_CUES = ["speed-trail", "afterimage", "impact-burst", "block-sparks", "shockwave", "dust", "energy-aura", "slash-trail"];
const SOUND_CUES = ["none", "whoosh", "punch", "kick", "block", "energy", "explosion", "footstep"];
const ENVIRONMENTS = ["training-arena", "desktop-world", "voxel-world", "neon-city", "industrial", "abstract-space"];
const PROP_TYPES = ["block", "crate", "platform", "panel", "window", "portal", "button", "data-cube", "cursor", "selection", "timeline", "brush", "eraser"];
const ENVIRONMENT_ACTIONS = ["none", "break", "fracture", "build", "activate", "push", "throw", "bounce", "interact"];
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isActor = (value: unknown): value is CharacterId => value === "vector" || value === "raze";
export const MAX_PROJECT_JSON_BYTES = 5 * 1024 * 1024;
const MAX_PROJECT_FRAMES = 60 * 30;

function isPoint(value: unknown): value is { x: number; y: number } {
  return isRecord(value)
    && isNumber(value.x) && value.x >= -200 && value.x <= 1160
    && isNumber(value.y) && value.y >= -100 && value.y <= 640;
}

function isPose(value: unknown): value is RigPose {
  if (!isRecord(value) || !POSE_KEYS.every((key) => isNumber(value[key]))) return false;
  if (value.facing !== undefined && value.facing !== 1 && value.facing !== -1) return false;
  if (value.deformX !== undefined && (!isNumber(value.deformX) || value.deformX < 0.78 || value.deformX > 1.24)) return false;
  if (value.deformY !== undefined && (!isNumber(value.deformY) || value.deformY < 0.78 || value.deformY > 1.24)) return false;
  for (const key of ["torsoBend", "shoulderTilt"] as const) {
    const limit = key === "torsoBend" ? 32 : 30;
    if (value[key] !== undefined && (!isNumber(value[key]) || Math.abs(value[key]) > limit)) return false;
  }
  for (const key of ["headDeformX", "headDeformY"] as const) {
    if (value[key] !== undefined && (!isNumber(value[key]) || value[key] < 0.72 || value[key] > 1.35)) return false;
  }
  for (const key of ["leftArmCurve", "rightArmCurve", "leftLegCurve", "rightLegCurve"] as const) {
    if (value[key] !== undefined && (!isNumber(value[key]) || Math.abs(value[key]) > 24)) return false;
  }
  for (const key of ["leftHandSplay", "rightHandSplay"] as const) {
    if (value[key] !== undefined && (!isNumber(value[key]) || value[key] < 0 || value[key] > 1)) return false;
  }
  for (const key of ["neckRotation", "pelvisRotation", "leftWristRotation", "rightWristRotation", "leftAnkleRotation", "rightAnkleRotation"] as const) {
    if (value[key] !== undefined && (!isNumber(value[key]) || value[key] < -180 || value[key] > 180)) return false;
  }
  for (const key of ["leftFootRoll", "rightFootRoll", "leftToeAngle", "rightToeAngle"] as const) {
    if (value[key] !== undefined && (!isNumber(value[key]) || value[key] < -70 || value[key] > 70)) return false;
  }
  if ((value.rootX as number) < -200 || (value.rootX as number) > 1160) return false;
  if ((value.rootY as number) < -100 || (value.rootY as number) > 640) return false;
  return POSE_KEYS.filter((key) => key !== "rootX" && key !== "rootY")
    .every((key) => Math.abs(value[key] as number) <= 180);
}

function isFootLocks(value: unknown): boolean {
  if (value === undefined) return true;
  if (!isRecord(value)) return false;
  return ["leftFoot", "rightFoot"].every((key) => value[key] === undefined || value[key] === null || isPoint(value[key]));
}

function isDrawingCurveControls(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.control1) || !isRecord(value.control2)) return false;
  return [value.control1, value.control2].every((point) =>
    isNumber(point.x) && point.x >= -100 && point.x <= 1060
    && isNumber(point.y) && point.y >= -100 && point.y <= 640
  );
}


function isMotionCurve(value: unknown): boolean {
  if (!isRecord(value) || value.type !== "bezier") return false;
  const coordinates = [value.control1X, value.control1Y, value.control2X, value.control2Y];
  return coordinates.every((coordinate) => isNumber(coordinate) && Math.abs(coordinate) <= 500);
}

function isRigKeyframe(value: unknown, durationFrames: number): value is RigKeyframe {
  return isRecord(value)
    && isText(value.id) && value.id.trim().length > 0 && value.id.length <= 120
    && isNumber(value.frame)
    && Number.isInteger(value.frame)
    && value.frame >= 0
    && value.frame <= durationFrames
    && isActor(value.actor)
    && isText(value.label) && value.label.trim().length > 0 && value.label.length <= 100
    && EASINGS.includes(value.easing as EasingName)
    && isPose(value.pose)
    && isFootLocks(value.footLocks)
    && (value.footLocksMode === undefined || value.footLocksMode === "automatic" || value.footLocksMode === "manual")
    && (value.overlap === undefined || typeof value.overlap === "boolean")
    && (value.motionCurve === undefined || isMotionCurve(value.motionCurve))
    && (value.easingCurve === undefined || (isRecord(value.easingCurve)
      && isNumber(value.easingCurve.x1) && value.easingCurve.x1 >= 0 && value.easingCurve.x1 <= 1
      && isNumber(value.easingCurve.y1) && value.easingCurve.y1 >= -1 && value.easingCurve.y1 <= 2
      && isNumber(value.easingCurve.x2) && value.easingCurve.x2 >= 0 && value.easingCurve.x2 <= 1
      && isNumber(value.easingCurve.y2) && value.easingCurve.y2 >= -1 && value.easingCurve.y2 <= 2));
}

function isBeat(value: unknown, durationFrames: number): value is AnimationBeat {
  return isRecord(value)
    && isText(value.id) && value.id.trim().length > 0 && value.id.length <= 120
    && isNumber(value.startFrame)
    && Number.isInteger(value.startFrame)
    && isNumber(value.endFrame)
    && Number.isInteger(value.endFrame)
    && value.startFrame >= 0
    && value.endFrame > value.startFrame
    && value.endFrame <= durationFrames
    && (isActor(value.actor) || value.actor === "both")
    && isText(value.action) && value.action.trim().length > 0 && value.action.length <= 240
    && isText(value.move) && value.move.trim().length > 0 && value.move.length <= 240
    && isText(value.target) && value.target.trim().length > 0 && value.target.length <= 240
    && isText(value.effect) && value.effect.trim().length > 0 && value.effect.length <= 240
    && isNumber(value.impact) && Number.isInteger(value.impact)
    && value.impact >= 1
    && value.impact <= 5
    && (value.actionType === undefined || ACTION_TYPES.includes(String(value.actionType)))
    && (value.combatStyle === undefined || COMBAT_STYLES.includes(String(value.combatStyle)))
    && (value.targetActor === undefined || value.targetActor === "none" || isActor(value.targetActor))
    && (value.reaction === undefined || REACTIONS.includes(String(value.reaction)))
    && (value.trajectory === undefined || TRAJECTORIES.includes(String(value.trajectory)))
    && (value.contactRatio === undefined || (isNumber(value.contactRatio) && value.contactRatio >= 0.35 && value.contactRatio <= 0.85))
    && (value.attackLimb === undefined || ["left-hand", "right-hand", "left-foot", "right-foot", "both-hands", "weapon", "body"].includes(String(value.attackLimb)))
    && (value.targetRegion === undefined || ["head", "upper-body", "core", "left-arm", "right-arm", "left-leg", "right-leg", "environment"].includes(String(value.targetRegion)))
    && (value.contactOutcome === undefined || ["hit", "blocked", "glancing", "dodged", "clash", "miss"].includes(String(value.contactOutcome)))
    && (value.hitStopFrames === undefined || (Number.isInteger(value.hitStopFrames) && (value.hitStopFrames as number) >= 0 && (value.hitStopFrames as number) <= 12))
    && (value.vfx === undefined || (Array.isArray(value.vfx) && value.vfx.length <= 8 && value.vfx.every((cue) => VFX_CUES.includes(String(cue)))) )
    && (value.sound === undefined || SOUND_CUES.includes(String(value.sound)))
    && (value.environmentAction === undefined || ENVIRONMENT_ACTIONS.includes(String(value.environmentAction)))
    && (value.environmentTargetId === undefined || (isText(value.environmentTargetId) && value.environmentTargetId.length <= 64))
    && (value.actorPose === undefined || isPose(value.actorPose))
    && (value.targetPose === undefined || isPose(value.targetPose))
    && (value.combatZones === undefined || (
      isRecord(value.combatZones)
      && typeof value.combatZones.enabled === "boolean"
      && isNumber(value.combatZones.hitRadius) && value.combatZones.hitRadius >= 6 && value.combatZones.hitRadius <= 80
      && isNumber(value.combatZones.hurtRadius) && value.combatZones.hurtRadius >= 8 && value.combatZones.hurtRadius <= 100
    ));
}

function isScene(value: unknown, maxFrames: number, frameRate: number): value is AnimationScene {
  if (!isRecord(value)
    || !isText(value.id) || value.id.trim().length < 1 || value.id.length > 120
    || !isText(value.title) || value.title.trim().length < 1 || value.title.length > 100
    || !isText(value.summary) || value.summary.trim().length < 1 || value.summary.length > 500
    || !isNumber(value.durationFrames) || !Number.isInteger(value.durationFrames)
    || value.durationFrames < frameRate || value.durationFrames > maxFrames
    || !Array.isArray(value.beats) || value.beats.length < 1 || value.beats.length > 32) return false;
  if (value.shotType !== undefined && !["establishing", "wide", "medium", "close-up", "insert", "reaction"].includes(String(value.shotType))) return false;
  if (value.transition !== undefined && !["cut", "dissolve", "whip-pan", "match-cut", "fade"].includes(String(value.transition))) return false;
  if (value.animaticStatus !== undefined && !["draft", "review", "approved"].includes(String(value.animaticStatus))) return false;
  if (value.shotNotes !== undefined && (!isText(value.shotNotes) || value.shotNotes.length > 1200)) return false;
  if (value.animaticChecks !== undefined) {
    const checks = value.animaticChecks;
    if (!isRecord(checks) || !["composition", "screenDirection", "timing", "tempSound"].every((key) => typeof checks[key] === "boolean")) return false;
  }
  if (value.animaticStatus === "approved") {
    const checks = isRecord(value.animaticChecks) ? value.animaticChecks : null;
    if (!checks || !["composition", "screenDirection", "timing", "tempSound"].every((key) => checks[key] === true)) return false;
  }
  if (!value.beats.every((beat) => isBeat(beat, value.durationFrames as number))) return false;
  if (value.environment !== undefined && !ENVIRONMENTS.includes(String(value.environment))) return false;
  if (value.environmentProps !== undefined) {
    if (!Array.isArray(value.environmentProps) || value.environmentProps.length > 8) return false;
    const props = value.environmentProps;
    if (!props.every((prop) => isRecord(prop)
      && isText(prop.id) && prop.id.trim().length > 0 && prop.id.length <= 64
      && PROP_TYPES.includes(String(prop.type))
      && isNumber(prop.x) && prop.x >= -100 && prop.x <= 1060
      && isNumber(prop.y) && prop.y >= -100 && prop.y <= 600
      && isNumber(prop.width) && prop.width >= 16 && prop.width <= 360
      && isNumber(prop.height) && prop.height >= 12 && prop.height <= 260
      && isText(prop.color) && /^#[0-9a-fA-F]{6}$/.test(prop.color)
      && (prop.label === undefined || (isText(prop.label) && prop.label.length <= 32)))) return false;
    if (new Set(props.map((prop) => isRecord(prop) ? prop.id : null)).size !== props.length) return false;
    const propIds = new Set(props.map((prop) => isRecord(prop) ? String(prop.id) : ""));
    if (!(value.beats as unknown[]).every((beat) => !isRecord(beat)
      || beat.environmentAction === undefined
      || beat.environmentAction === "none"
      || (value.environmentProps !== undefined && propIds.has(String(beat.environmentTargetId))))) return false;
  } else if (!(value.beats as unknown[]).every((beat) => !isRecord(beat)
    || beat.environmentAction === undefined
    || beat.environmentAction === "none")) {
    // Never restore an environment interaction whose target prop is missing.
    return false;
  }
  if (value.environmentJoints !== undefined) {
    if (!Array.isArray(value.environmentJoints) || value.environmentJoints.length > 24 || !Array.isArray(value.environmentProps)) return false;
    const propIds = new Set(value.environmentProps.filter(isRecord).map((prop) => String(prop.id)));
    const jointIds = new Set<string>();
    const isAnchor = (anchor: unknown) => anchor === undefined || (isRecord(anchor)
      && isNumber(anchor.x) && anchor.x >= -700 && anchor.x <= 700
      && isNumber(anchor.y) && anchor.y >= -700 && anchor.y <= 700);
    for (const joint of value.environmentJoints) {
      if (!isRecord(joint) || !isText(joint.id) || joint.id.length < 1 || joint.id.length > 120
        || jointIds.has(joint.id) || !["distance", "revolute", "weld", "spring"].includes(String(joint.type))
        || !isText(joint.bodyA) || !isText(joint.bodyB) || joint.bodyA === joint.bodyB
        || !propIds.has(joint.bodyA) || !propIds.has(joint.bodyB)
        || !isAnchor(joint.anchorA) || !isAnchor(joint.anchorB)
        || (joint.restLength !== undefined && (!isNumber(joint.restLength) || joint.restLength < 0 || joint.restLength > 1600))
        || (joint.minLength !== undefined && (!isNumber(joint.minLength) || joint.minLength < 0 || joint.minLength > 1600))
        || (joint.maxLength !== undefined && (!isNumber(joint.maxLength) || joint.maxLength < 0 || joint.maxLength > 1600))
        || (joint.referenceAngle !== undefined && (!isNumber(joint.referenceAngle) || joint.referenceAngle < -Math.PI * 4 || joint.referenceAngle > Math.PI * 4))
        || (joint.stiffness !== undefined && (!isNumber(joint.stiffness) || joint.stiffness < 0.02 || joint.stiffness > 1))
        || (joint.damping !== undefined && (!isNumber(joint.damping) || joint.damping < 0 || joint.damping > 1))
        || (joint.enabled !== undefined && typeof joint.enabled !== "boolean")) return false;
      jointIds.add(joint.id);
    }
  }
  if (value.drawingCels !== undefined) {
    if (!Array.isArray(value.drawingCels) || value.drawingCels.length > (value.durationFrames as number) * 2) return false;
    const cels = value.drawingCels as unknown[];
    const celKeys = new Set<string>();
    const celIds = new Set<string>();
    for (const cel of cels) {
      if (!isRecord(cel) || !isText(cel.id) || cel.id.length < 1 || cel.id.length > 120
        || !isNumber(cel.frame) || !Number.isInteger(cel.frame) || cel.frame < 0 || cel.frame >= (value.durationFrames as number)
        || !isActor(cel.actor) || !Array.isArray(cel.strokes) || cel.strokes.length > 64) return false;
      const celKey = `${cel.actor}:${cel.frame}`;
      if (celKeys.has(celKey) || celIds.has(cel.id)) return false;
      celKeys.add(celKey);
      celIds.add(cel.id);
      const validPngDataUrl = (value: unknown) => isText(value) && value.length >= 30 && value.length <= 1_500_000
        && /^data:image\/png;base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value);
      if (cel.rasterDataUrl !== undefined && !validPngDataUrl(cel.rasterDataUrl)) return false;
      if (cel.rasterCleared !== undefined && cel.rasterCleared !== true) return false;
      if (cel.rasterCleared === true && cel.rasterDataUrl !== undefined) return false;
      if (cel.rasterLayers !== undefined) {
        if (!Array.isArray(cel.rasterLayers) || cel.rasterLayers.length > 8 || cel.rasterDataUrl !== undefined || cel.rasterCleared === true) return false;
        const layerIds = new Set<string>();
        let rasterPayloadBytes = 0;
        for (const layer of cel.rasterLayers) {
          if (!isRecord(layer) || !isText(layer.id) || layer.id.length < 1 || layer.id.length > 120
            || !isText(layer.name) || layer.name.length < 1 || layer.name.length > 48
            || typeof layer.visible !== "boolean" || !isNumber(layer.opacity) || layer.opacity < 0 || layer.opacity > 1
            || (layer.dataUrl !== undefined && !validPngDataUrl(layer.dataUrl))) return false;
          if (layerIds.has(layer.id)) return false;
          layerIds.add(layer.id);
          rasterPayloadBytes += typeof layer.dataUrl === "string" ? layer.dataUrl.length : 0;
        }
        if (rasterPayloadBytes > 8_000_000) return false;
      }
      // Empty stroke arrays are valid blank vector exposures that stop the previous cel holding.
      const strokeIds = new Set<string>();
      for (const stroke of cel.strokes) {
        if (!isRecord(stroke) || !isText(stroke.id) || stroke.id.length < 1 || stroke.id.length > 120
          || (!["pen", "eraser", "line", "arrow", "rectangle", "ellipse", "bezier"].includes(String(stroke.tool)))
          || !isText(stroke.color) || !/^#[0-9a-fA-F]{6}$/.test(stroke.color)
          || !isNumber(stroke.size) || stroke.size < 1 || stroke.size > 48
          || !Array.isArray(stroke.points) || stroke.points.length < 2 || stroke.points.length > 500
          || !stroke.points.every((point) => isRecord(point) && isNumber(point.x) && point.x >= -100 && point.x <= 1060 && isNumber(point.y) && point.y >= -100 && point.y <= 640
            && (point.pressure === undefined || (isNumber(point.pressure) && point.pressure >= 0.08 && point.pressure <= 1)))
          || (stroke.curveControls !== undefined && (stroke.tool !== "bezier" || !isDrawingCurveControls(stroke.curveControls)))) return false;
        if (strokeIds.has(stroke.id)) return false;
        strokeIds.add(stroke.id);
      }
    }
  }
  if (value.characterStyleKeyframes !== undefined) {
    if (!Array.isArray(value.characterStyleKeyframes) || value.characterStyleKeyframes.length > (value.durationFrames as number) * 2) return false;
    const styleKeys = value.characterStyleKeyframes as unknown[];
    const keysAtFrames = new Set<string>();
    const styleKeyIds = new Set<string>();
    for (const key of styleKeys) {
      if (!isRecord(key) || !isText(key.id) || key.id.length < 1 || key.id.length > 120
        || !isNumber(key.frame) || !Number.isInteger(key.frame) || key.frame < 0 || key.frame >= (value.durationFrames as number)
        || !isActor(key.actor)
        || !["none", "eyes", "visor", "angry"].includes(String(key.faceStyle))
        || !["fist", "open", "blade", "energy"].includes(String(key.handStyle))) return false;
      const keyId = `${key.actor}:${key.frame}`;
      if (keysAtFrames.has(keyId) || styleKeyIds.has(key.id)) return false;
      keysAtFrames.add(keyId);
      styleKeyIds.add(key.id);
    }
  }
  if (value.cameraKeyframes !== undefined) {
    if (!Array.isArray(value.cameraKeyframes) || value.cameraKeyframes.length > 8) return false;
    if (!value.cameraKeyframes.every((key) => isRecord(key)
      && isNumber(key.frame) && Number.isInteger(key.frame) && key.frame >= 0 && key.frame < (value.durationFrames as number)
      && isNumber(key.x) && key.x >= -300 && key.x <= 1260
      && isNumber(key.y) && key.y >= -200 && key.y <= 740
      && isNumber(key.zoom) && key.zoom >= 0.55 && key.zoom <= 2.2
      && isNumber(key.roll) && key.roll >= -20 && key.roll <= 20
      && CAMERA_SHOTS.includes(key.shot as typeof CAMERA_SHOTS[number])
      && CAMERA_ANGLES.includes(key.angle as typeof CAMERA_ANGLES[number])
      && CAMERA_MOVES.includes(key.move as typeof CAMERA_MOVES[number]))) return false;
  }
  if (new Set(value.beats.map((beat) => isRecord(beat) ? beat.id : null)).size !== value.beats.length) return false;
  const orderedBeats = [...value.beats] as AnimationBeat[];
  orderedBeats.sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame);
  for (let index = 1; index < orderedBeats.length; index += 1) {
    if (orderedBeats[index].startFrame < orderedBeats[index - 1].endFrame) return false;
  }
  if (value.rigKeyframes !== undefined) {
    if (!Array.isArray(value.rigKeyframes) || value.rigKeyframes.length > (maxFrames + 1) * 2 || !value.rigKeyframes.every((keyframe) => isRigKeyframe(keyframe, value.durationFrames as number))) return false;
    const keyframes = value.rigKeyframes as RigKeyframe[];
    if (new Set(keyframes.map((keyframe) => keyframe.id)).size !== keyframes.length) return false;
    if (new Set(keyframes.map((keyframe) => `${keyframe.actor}:${keyframe.frame}`)).size !== keyframes.length) return false;
  }
  return true;
}

function isCharacterProportionSet(value: unknown): value is CharacterProportionSet {
  if (!isRecord(value)) return false;
  return (["vector", "raze"] as const).every((actor) => {
    const item = value[actor];
    if (!isRecord(item)) return false;
    const required = ["headScale", "torsoScale", "armScale", "legScale", "limbScale"].every((key) => isNumber(item[key]) && item[key] >= 0.65 && item[key] <= 1.45);
    const optional = ["upperArmScale", "forearmScale", "upperLegScale", "lowerLegScale", "shoulderWidth", "handScale", "footScale", "neckScale"];
    return required && optional.every((key) => item[key] === undefined || (isNumber(item[key]) && item[key] >= 0.65 && item[key] <= 1.45));
  });
}

function isCharacterLookSet(value: unknown): value is CharacterLookSet {
  if (!isRecord(value)) return false;
  return (["vector", "raze"] as const).every((actor) => {
    const item = value[actor];
    return isRecord(item)
      && isText(item.accentColor) && /^#[0-9a-fA-F]{6}$/.test(item.accentColor)
      && ["none", "eyes", "visor", "angry"].includes(String(item.faceStyle))
      && ["fist", "open", "blade", "energy"].includes(String(item.handStyle))
      && (item.bodyStyle === undefined || ["fluid", "classic", "heavy"].includes(String(item.bodyStyle)));
  });
}

function isSavedAudioAsset(value: unknown, maxFrames = MAX_PROJECT_FRAMES): value is SavedAudioAsset {
  return isRecord(value)
    && isText(value.id) && value.id.trim().length > 0 && value.id.length <= 120
    && isText(value.name) && value.name.length > 0 && value.name.length <= 120
    && isNumber(value.volume) && value.volume >= 0 && value.volume <= 1
    && isNumber(value.startFrame) && Number.isInteger(value.startFrame) && value.startFrame >= 0 && value.startFrame <= maxFrames
    && (value.sceneId === undefined || (isText(value.sceneId) && value.sceneId.length <= 120))
    && (value.dataBase64 === undefined || (isText(value.dataBase64) && value.dataBase64.length > 0 && value.dataBase64.length <= 16 * 1024 * 1024 && value.dataBase64.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(value.dataBase64)));
}

function isSavedAudioTracks(value: unknown, maxFrames = MAX_PROJECT_FRAMES): value is SavedAudioTracks {
  if (!isRecord(value) || !Array.isArray(value.foley) || value.foley.length > 24) return false;
  if (value.music !== undefined && !isSavedAudioAsset(value.music, maxFrames)) return false;
  if (value.dialogue !== undefined && !isSavedAudioAsset(value.dialogue, maxFrames)) return false;
  if (!value.foley.every((asset) => isSavedAudioAsset(asset, maxFrames))) return false;
  const tracks = [value.music, value.dialogue, ...value.foley].filter(isSavedAudioAsset);
  if (new Set(tracks.map((track) => track.id)).size !== tracks.length) return false;
  const embeddedBytes = tracks.reduce((sum, track) => sum + (track.dataBase64?.length ?? 0), 0);
  return embeddedBytes <= 96 * 1024 * 1024;
}

export function parseSavedProject(raw: string, maxBytes = MAX_PROJECT_JSON_BYTES): SavedProject | null {
  // Reject oversized strings before encoding, then enforce a true UTF-8 byte budget.
  if (raw.length > maxBytes) return null;
  if (new TextEncoder().encode(raw).byteLength > maxBytes) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || !isRecord(value.storyboard)) return null;
    const source = value.storyboard;
    if (source.frameRate !== undefined && ![24, 27, 30].includes(Number(source.frameRate))) return null;
    const frameRate = normalizeFrameRate(source.frameRate, 24);
    const maxProjectFrames = 60 * frameRate;
    if (value.audioTracks !== undefined && !isSavedAudioTracks(value.audioTracks, maxProjectFrames)) return null;
    if (!Array.isArray(source.scenes) || source.scenes.length < 1 || source.scenes.length > 6 || !source.scenes.every((scene) => isScene(scene, maxProjectFrames, frameRate))) return null;
    const rawScenes = source.scenes as AnimationScene[];
    if (new Set(rawScenes.map((scene) => scene.id)).size !== rawScenes.length) return null;
    // Migrate v0.1-v0.4 beats to executable combat metadata when a project is opened.
    const scenes = rawScenes.map((scene) => ({
      ...scene,
      beats: scene.beats.map((beat) => normalizeBeatMetadata(beat)),
      cameraKeyframes: normalizeCameraKeyframes(scene.cameraKeyframes, scene.durationFrames - 1)
    }));
    const totalFrames = scenes.reduce((sum, scene) => sum + scene.durationFrames, 0);
    if (totalFrames < 1 || totalFrames > maxProjectFrames) return null;
    const durationFromScenes = totalFrames / frameRate;
    const durationSeconds = durationFromScenes;

    const storyboard: Storyboard = {
      title: isText(source.title) && source.title.trim() ? source.title.trim().slice(0, 100) : "Recovered animation",
      logline: isText(source.logline) && source.logline.trim() ? source.logline.trim().slice(0, 320) : "Recovered local project.",
      durationSeconds,
      frameRate,
      characters: ["vector", "raze"],
      scenes
    };

    return {
      storyboard,
      projectName: isText(value.projectName) && value.projectName.trim() ? value.projectName.trim().slice(0, 120) : storyboard.title,
      idea: isText(value.idea) ? value.idea.slice(0, 2400) : "",
      // The scene timeline is authoritative; do not trust stale top-level duration metadata.
      durationSeconds,
      intensity: value.intensity === "high" ? "high" : "extreme",
      model: isText(value.model) && MODELS.includes(value.model) ? value.model : "openai/gpt-oss-20b",
      speed: value.speed === "extreme" ? "extreme" : "fast",
      characterProportions: isCharacterProportionSet(value.characterProportions)
        ? { vector: normalizeCharacterProportions(value.characterProportions.vector, "vector"), raze: normalizeCharacterProportions(value.characterProportions.raze, "raze") }
        : { vector: { ...DEFAULT_CHARACTER_PROPORTIONS.vector }, raze: { ...DEFAULT_CHARACTER_PROPORTIONS.raze } },
      characterLooks: isCharacterLookSet(value.characterLooks)
        ? { vector: normalizeCharacterLook(value.characterLooks.vector, "vector"), raze: normalizeCharacterLook(value.characterLooks.raze, "raze") }
        : { vector: { ...DEFAULT_CHARACTER_LOOKS.vector }, raze: { ...DEFAULT_CHARACTER_LOOKS.raze } },
      audioTracks: value.audioTracks as SavedAudioTracks | undefined
    };
  } catch {
    return null;
  }
}
