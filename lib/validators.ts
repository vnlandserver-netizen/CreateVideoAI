import { z } from "zod";

export const generateRequestSchema = z.object({
  idea: z.string().trim().min(12, "Describe the animation idea in at least 12 characters.").max(2400),
  durationSeconds: z.number().int().min(8).max(60),
  intensity: z.enum(["high", "extreme"]),
  model: z.enum(["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"]).optional()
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
  rightShin: z.number().min(-150).max(150)
}).strict();

export const storyboardSchema = z.object({
  title: z.string().trim().min(1).max(100),
  logline: z.string().trim().min(1).max(320),
  durationSeconds: z.number().int().min(8).max(60),
  characters: z.array(z.enum(["vector", "raze"])).length(2).refine((characters) => characters.includes("vector") && characters.includes("raze"), "Both VECTOR and RAZE must be present exactly once."),
  scenes: z.array(z.object({
    id: z.string().trim().min(1).max(96),
    title: z.string().trim().min(1).max(80),
    durationFrames: z.number().int().min(24).max(1440),
    summary: z.string().trim().min(1).max(300),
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
      targetActor: z.enum(["vector", "raze", "none"]).default("none"),
      reaction: z.enum(["none", "block", "dodge", "recoil", "heavy-recoil", "launch", "stagger", "counter"]).default("none"),
      trajectory: z.enum(["direct", "arc", "sweep", "dash", "backstep", "jump", "fall", "stationary"]).default("direct"),
      contactRatio: z.number().min(0.35).max(0.85).default(0.68),
      vfx: z.array(z.enum(["speed-trail", "afterimage", "impact-burst", "block-sparks", "shockwave", "dust", "energy-aura", "slash-trail"])).max(8).default([]),
      sound: z.enum(["none", "whoosh", "punch", "kick", "block", "energy", "explosion", "footstep"]).default("none"),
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
    })).min(2).max(6)
  })).min(3).max(6)
});
