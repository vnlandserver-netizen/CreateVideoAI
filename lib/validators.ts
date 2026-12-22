import { z } from "zod";
import { DIRECTOR_SKILLS } from "@/lib/director-skills";
import { cameraTimelineSpansScene } from "@/lib/camera";
import { minimumReadableBeatCount } from "@/lib/storyboard-normalizer";

export const generateRequestSchema = z.object({
  idea: z.string().trim().min(12, "Describe the animation idea in at least 12 characters.").max(2400),
  durationSeconds: z.number().int().min(8).max(60),
  frameRate: z.union([z.literal(27), z.literal(30)]).default(30),
  intensity: z.enum(["high", "extreme"]),
  model: z.enum(["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"]).optional(),
  directorSkills: z.array(z.enum(DIRECTOR_SKILLS.map((skill) => skill.id) as [typeof DIRECTOR_SKILLS[number]["id"], ...typeof DIRECTOR_SKILLS[number]["id"][]])).min(1).max(10).default(DIRECTOR_SKILLS.map((skill) => skill.id))
});

const plannedPoseSchema = z.object({
  rootX: z.number().min(80).max(880),
  rootY: z.number().min(250).max(460),
  rootRotation: z.number().min(-65).max(65),
  headRotation: z.number().min(-90).max(90),
  torsoRotation: z.number().min(-90).max(90),
  leftUpperArm: z.number().min(-160).max(160),
  leftForearm: z.number().min(-160).max(160),
  rightUpperArm: z.number().min(-160).max(160),
  rightForearm: z.number().min(-160).max(160),
  leftThigh: z.number().min(-150).max(150),
  leftShin: z.number().min(-150).max(150),
  rightThigh: z.number().min(-150).max(150),
  rightShin: z.number().min(-150).max(150),
  deformX: z.number().min(0.78).max(1.24).optional(),
  deformY: z.number().min(0.78).max(1.24).optional(),
  leftFootRoll: z.number().min(-70).max(70).optional(),
  rightFootRoll: z.number().min(-70).max(70).optional(),
  leftToeAngle: z.number().min(-70).max(70).optional(),
  rightToeAngle: z.number().min(-70).max(70).optional(),
  torsoBend: z.number().min(-32).max(32).optional(),
  shoulderTilt: z.number().min(-30).max(30).optional(),
  headDeformX: z.number().min(0.72).max(1.35).optional(),
  headDeformY: z.number().min(0.72).max(1.35).optional(),
  leftArmCurve: z.number().min(-24).max(24).optional(),
  rightArmCurve: z.number().min(-24).max(24).optional(),
  leftLegCurve: z.number().min(-24).max(24).optional(),
  rightLegCurve: z.number().min(-24).max(24).optional(),
  leftHandSplay: z.number().min(0).max(1).optional(),
  rightHandSplay: z.number().min(0).max(1).optional()
}).strict();


const cameraKeyframeSchema = z.object({
  frame: z.number().int().min(0).max(1800),
  x: z.number().min(-300).max(1260),
  y: z.number().min(-200).max(740),
  zoom: z.number().min(0.55).max(2.2),
  roll: z.number().min(-20).max(20),
  shot: z.enum(["extreme-wide", "wide", "medium", "close-up", "extreme-close-up"]),
  angle: z.enum(["eye-level", "low-angle", "high-angle", "overhead", "dutch"]),
  move: z.enum(["static", "pan", "track", "push-in", "pull-out", "whip-pan", "tilt", "shake"])
}).strict();
const environmentPropSchema = z.object({
  id: z.string().trim().min(1).max(64),
  type: z.enum(["block", "crate", "platform", "panel", "window", "portal", "button", "data-cube", "cursor", "selection", "timeline", "brush", "eraser"]),
  x: z.number().min(-100).max(1060), y: z.number().min(-100).max(600),
  width: z.number().min(16).max(360), height: z.number().min(12).max(260),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/), label: z.string().max(32)
}).strict();
const environmentActionSchema = z.enum(["none", "break", "fracture", "build", "activate", "push", "throw", "bounce", "interact"]);

export const storyboardSchema = z.object({
  title: z.string().trim().min(1).max(100),
  logline: z.string().trim().min(1).max(320),
  durationSeconds: z.number().int().min(8).max(60),
  characters: z.array(z.enum(["vector", "raze"])).length(2).refine((characters) => characters.includes("vector") && characters.includes("raze"), "Both VECTOR and RAZE must be present exactly once."),
  scenes: z.array(z.object({
    id: z.string().trim().min(1).max(96),
    title: z.string().trim().min(1).max(80),
    durationFrames: z.number().int().min(24).max(1800),
    summary: z.string().trim().min(1).max(300),
    environment: z.enum(["training-arena", "desktop-world", "voxel-world", "neon-city", "industrial", "abstract-space"]),
    environmentProps: z.array(environmentPropSchema).min(2).max(8),
    cameraKeyframes: z.array(cameraKeyframeSchema).min(2).max(8),
    beats: z.array(z.object({
      id: z.string().trim().min(1).max(96),
      startFrame: z.number().int().min(0),
      endFrame: z.number().int().min(1),
      actor: z.enum(["vector", "raze"]),
      action: z.string().trim().min(1).max(100),
      move: z.string().trim().min(1).max(100),
      target: z.string().trim().min(1).max(100),
      effect: z.string().trim().min(1).max(100),
      impact: z.number().int().min(1).max(5),
      actionType: z.enum(["attack", "defense", "movement", "reaction", "clash", "stance", "environment"]).default("attack"),
      combatStyle: z.enum(["martial-arts", "speedster", "aerial", "heavy", "weapon", "energy", "tactical", "environmental"]).optional(),
      targetActor: z.enum(["vector", "raze", "none"]).default("none"),
      reaction: z.enum(["none", "block", "dodge", "recoil", "heavy-recoil", "launch", "stagger", "counter"]).default("none"),
      trajectory: z.enum(["direct", "arc", "sweep", "dash", "backstep", "jump", "fall", "stationary"]).default("direct"),
      contactRatio: z.number().min(0.35).max(0.85).default(0.68),
      attackLimb: z.enum(["left-hand", "right-hand", "left-foot", "right-foot", "both-hands", "weapon", "body"]).optional(),
      targetRegion: z.enum(["head", "upper-body", "core", "left-arm", "right-arm", "left-leg", "right-leg", "environment"]).optional(),
      contactOutcome: z.enum(["hit", "blocked", "glancing", "dodged", "clash", "miss"]).optional(),
      hitStopFrames: z.number().int().min(0).max(12).default(0),
      vfx: z.array(z.enum(["speed-trail", "afterimage", "impact-burst", "block-sparks", "shockwave", "dust", "energy-aura", "slash-trail"])).max(8).default([]),
      sound: z.enum(["none", "whoosh", "punch", "kick", "block", "energy", "explosion", "footstep"]).default("none"),
      environmentAction: environmentActionSchema.default("none"),
      environmentTargetId: z.string().max(64).default("none"),
      actorPose: plannedPoseSchema,
      targetPose: plannedPoseSchema,
      combatZones: z.object({
        enabled: z.boolean(),
        hitRadius: z.number().min(6).max(80),
        hurtRadius: z.number().min(8).max(100)
      }).optional()
    }).superRefine((beat, context) => {
      if (beat.targetActor === beat.actor) {
        context.addIssue({ code: "custom", path: ["targetActor"], message: "A fighter cannot target itself." });
      }
      if ((beat.actionType === "attack" || beat.actionType === "clash") && beat.targetActor === "none") {
        context.addIssue({ code: "custom", path: ["targetActor"], message: "An attack or clash must identify its opposing target." });
      }
      if (beat.environmentAction !== "none" && beat.environmentTargetId === "none") {
        context.addIssue({ code: "custom", path: ["environmentTargetId"], message: "An environment action must identify a prop target." });
      }
    })).min(2).max(7)
  }).superRefine((scene, context) => {
    const minimumBeats = minimumReadableBeatCount(scene.durationFrames);
    if (scene.beats.length < minimumBeats) {
      context.addIssue({ code: "custom", path: ["beats"], message: `Scene must contain at least ${minimumBeats} readable beats for its duration.` });
    }
    const propIds = scene.environmentProps.map((prop) => prop.id);
    if (new Set(propIds).size !== propIds.length) {
      context.addIssue({ code: "custom", path: ["environmentProps"], message: "Environment prop IDs must be unique within a scene." });
    }
    const propIdSet = new Set(propIds);
    scene.beats.forEach((beat, index) => {
      if (beat.environmentAction !== "none" && !propIdSet.has(beat.environmentTargetId)) {
        context.addIssue({ code: "custom", path: ["beats", index, "environmentTargetId"], message: "Environment action must target a prop defined in this scene." });
      }
    });
    const cameraFrames = scene.cameraKeyframes.map((key) => key.frame);
    if (cameraFrames.some((frame) => frame >= scene.durationFrames)) {
      context.addIssue({ code: "custom", path: ["cameraKeyframes"], message: "Camera keyframes must remain inside the rendered scene frames." });
    }
    if (new Set(cameraFrames).size !== cameraFrames.length) {
      context.addIssue({ code: "custom", path: ["cameraKeyframes"], message: "Camera keyframes must use unique frame numbers." });
    }
    if (!cameraTimelineSpansScene(scene.cameraKeyframes, scene.durationFrames)) {
      context.addIssue({ code: "custom", path: ["cameraKeyframes"], message: "Camera keys must begin at frame 0 and cover the final rendered frame." });
    }
  })).min(3).max(6)
});
