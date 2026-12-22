import { z } from "zod";

const poseSchema = z.object({
  rootX: z.number().min(80).max(880), rootY: z.number().min(250).max(460),
  rootRotation: z.number().min(-65).max(65), headRotation: z.number().min(-90).max(90), torsoRotation: z.number().min(-90).max(90),
  leftUpperArm: z.number().min(-160).max(160), leftForearm: z.number().min(-160).max(160),
  rightUpperArm: z.number().min(-160).max(160), rightForearm: z.number().min(-160).max(160),
  leftThigh: z.number().min(-150).max(150), leftShin: z.number().min(-150).max(150),
  rightThigh: z.number().min(-150).max(150), rightShin: z.number().min(-150).max(150),
  deformX: z.number().min(0.78).max(1.24).optional(), deformY: z.number().min(0.78).max(1.24).optional(),
  torsoBend: z.number().min(-32).max(32).optional(), shoulderTilt: z.number().min(-30).max(30).optional(),
  headDeformX: z.number().min(0.72).max(1.35).optional(), headDeformY: z.number().min(0.72).max(1.35).optional(),
  leftArmCurve: z.number().min(-24).max(24).optional(), rightArmCurve: z.number().min(-24).max(24).optional(),
  leftLegCurve: z.number().min(-24).max(24).optional(), rightLegCurve: z.number().min(-24).max(24).optional(),
  leftHandSplay: z.number().min(0).max(1).optional(), rightHandSplay: z.number().min(0).max(1).optional()
}).strict();
const reviewKeyframeSchema = z.object({
  frame: z.number().int().min(0).max(1800),
  actor: z.enum(["vector", "raze"]),
  label: z.string().max(100).optional(),
  pose: poseSchema
});
const cameraKeyframeSchema = z.object({
  frame: z.number().int().min(0).max(1800), x: z.number().min(-300).max(1260), y: z.number().min(-200).max(740),
  zoom: z.number().min(0.55).max(2.2), roll: z.number().min(-20).max(20),
  shot: z.enum(["extreme-wide", "wide", "medium", "close-up", "extreme-close-up"]),
  angle: z.enum(["eye-level", "low-angle", "high-angle", "overhead", "dutch"]),
  move: z.enum(["static", "pan", "track", "push-in", "pull-out", "whip-pan", "tilt", "shake"]),
  yaw: z.number().min(-70).max(70).optional(), pitch: z.number().min(-65).max(65).optional(), focalLength: z.number().min(500).max(1800).optional()
});
const environmentPropSchema = z.object({
  id: z.string().min(1).max(64), type: z.enum(["block", "crate", "platform", "panel", "window", "portal", "button", "data-cube", "cursor", "selection", "timeline", "brush", "eraser"]),
  x: z.number().min(-100).max(1060), y: z.number().min(-100).max(600), width: z.number().min(16).max(360), height: z.number().min(12).max(260),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/), label: z.string().max(32)
});
const environmentActionSchema = z.enum(["none", "break", "fracture", "build", "activate", "push", "throw", "bounce", "interact"]);
const combatZonesSchema = z.object({
  enabled: z.boolean(),
  hitRadius: z.number().min(6).max(80),
  hurtRadius: z.number().min(8).max(100)
}).optional();

export const reviewSceneRequestSchema = z.object({
  scene: z.object({
    id: z.string().min(1).max(96), title: z.string().min(1).max(80), summary: z.string().max(300), durationFrames: z.number().int().min(24).max(1800),
    environment: z.enum(["training-arena", "desktop-world", "voxel-world", "neon-city", "industrial", "abstract-space"]).optional(),
    environmentProps: z.array(environmentPropSchema).max(8).optional(),
    cameraKeyframes: z.array(cameraKeyframeSchema).max(8).optional(),
    beats: z.array(z.object({
      id: z.string().min(1).max(96), startFrame: z.number().int(), endFrame: z.number().int(), actor: z.enum(["vector", "raze", "both"]),
      action: z.string().max(240), move: z.string().max(240), target: z.string().max(240), effect: z.string().max(240), impact: z.number().min(1).max(5),
      actionType: z.enum(["attack", "defense", "movement", "reaction", "clash", "stance", "environment"]).optional(),
      combatStyle: z.enum(["martial-arts", "speedster", "aerial", "heavy", "weapon", "energy", "tactical", "environmental"]).optional(),
      targetActor: z.enum(["vector", "raze", "none"]).optional(),
      reaction: z.enum(["none", "block", "dodge", "recoil", "heavy-recoil", "launch", "stagger", "counter"]).optional(),
      trajectory: z.enum(["direct", "arc", "sweep", "dash", "backstep", "jump", "fall", "stationary"]).optional(),
      contactRatio: z.number().min(0).max(1).optional(),
      vfx: z.array(z.enum(["speed-trail", "afterimage", "impact-burst", "block-sparks", "shockwave", "dust", "energy-aura", "slash-trail"])).max(8).optional(),
      sound: z.enum(["none", "whoosh", "punch", "kick", "block", "energy", "explosion", "footstep"]).optional(),
      environmentAction: environmentActionSchema.optional(), environmentTargetId: z.string().max(64).optional(),
      actorPose: poseSchema.optional(), targetPose: poseSchema.optional(), combatZones: combatZonesSchema
    })).min(1).max(32),
    rigKeyframes: z.array(reviewKeyframeSchema).max(64).optional()
  }),
  context: z.string().max(1200).optional(),
  model: z.string().optional()
});

export const sceneReviewResultSchema = z.object({
  score: z.number().int().min(0).max(100),
  summary: z.string().min(1).max(500),
  issues: z.array(z.object({
    severity: z.enum(["critical", "major", "minor", "info"]),
    beatId: z.string().max(96),
    category: z.enum(["continuity", "timing", "choreography", "pose", "contact", "readability", "variety", "camera", "environment"]),
    problem: z.string().min(1).max(240),
    recommendation: z.string().min(1).max(300)
  })).max(12),
  strengths: z.array(z.string().max(180)).max(6)
});

export const regenerateSceneRequestSchema = z.object({
  scene: reviewSceneRequestSchema.shape.scene,
  context: z.string().max(1600).optional(),
  instruction: z.string().trim().min(8).max(1200),
  reviewIssues: z.array(z.string().max(300)).max(12).optional(),
  model: z.string().optional()
});

export const regeneratedSceneSchema = z.object({
  title: z.string().trim().min(1).max(80),
  summary: z.string().trim().min(1).max(300),
  environment: z.enum(["training-arena", "desktop-world", "voxel-world", "neon-city", "industrial", "abstract-space"]),
  environmentProps: z.array(environmentPropSchema).min(2).max(8),
  cameraKeyframes: z.array(cameraKeyframeSchema).min(2).max(8),
  beats: z.array(z.object({
    startFrame: z.number().int().min(0), endFrame: z.number().int().min(1),
    actor: z.enum(["vector", "raze"]), action: z.string().trim().min(1).max(100), move: z.string().trim().min(1).max(100),
    target: z.string().trim().min(1).max(100), effect: z.string().trim().min(1).max(100), impact: z.number().int().min(1).max(5),
    actionType: z.enum(["attack", "defense", "movement", "reaction", "clash", "stance", "environment"]).default("attack"),
    combatStyle: z.enum(["martial-arts", "speedster", "aerial", "heavy", "weapon", "energy", "tactical", "environmental"]).optional(),
    targetActor: z.enum(["vector", "raze", "none"]).default("none"),
    reaction: z.enum(["none", "block", "dodge", "recoil", "heavy-recoil", "launch", "stagger", "counter"]).default("none"),
    trajectory: z.enum(["direct", "arc", "sweep", "dash", "backstep", "jump", "fall", "stationary"]).default("direct"),
    contactRatio: z.number().min(0.35).max(0.85).default(0.68),
    vfx: z.array(z.enum(["speed-trail", "afterimage", "impact-burst", "block-sparks", "shockwave", "dust", "energy-aura", "slash-trail"])).max(8).default([]),
    sound: z.enum(["none", "whoosh", "punch", "kick", "block", "energy", "explosion", "footstep"]).default("none"),
    environmentAction: environmentActionSchema.default("none"), environmentTargetId: z.string().max(64).default("none"),
    actorPose: poseSchema, targetPose: poseSchema
  })).min(2).max(7)
});


export const regenerateBeatRequestSchema = z.object({
  scene: reviewSceneRequestSchema.shape.scene,
  beatId: z.string().min(1).max(96),
  instruction: z.string().trim().min(8).max(1200),
  context: z.string().max(1600).optional(),
  model: z.string().optional()
});

export const regeneratedBeatSchema = z.object({
  actor: z.enum(["vector", "raze"]),
  action: z.string().trim().min(1).max(100),
  move: z.string().trim().min(1).max(100),
  target: z.string().trim().min(1).max(100),
  effect: z.string().trim().min(1).max(100),
  impact: z.number().int().min(1).max(5),
  actionType: z.enum(["attack", "defense", "movement", "reaction", "clash", "stance", "environment"]),
  combatStyle: z.enum(["martial-arts", "speedster", "aerial", "heavy", "weapon", "energy", "tactical", "environmental"]).optional(),
  targetActor: z.enum(["vector", "raze", "none"]),
  reaction: z.enum(["none", "block", "dodge", "recoil", "heavy-recoil", "launch", "stagger", "counter"]),
  trajectory: z.enum(["direct", "arc", "sweep", "dash", "backstep", "jump", "fall", "stationary"]),
  contactRatio: z.number().min(0.35).max(0.85),
  vfx: z.array(z.enum(["speed-trail", "afterimage", "impact-burst", "block-sparks", "shockwave", "dust", "energy-aura", "slash-trail"])).max(8),
  sound: z.enum(["none", "whoosh", "punch", "kick", "block", "energy", "explosion", "footstep"]),
  environmentAction: environmentActionSchema.default("none"), environmentTargetId: z.string().max(64).default("none"),
  actorPose: poseSchema,
  targetPose: poseSchema
});
