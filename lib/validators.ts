import { z } from "zod";

export const generateRequestSchema = z.object({
  idea: z.string().trim().min(12, "Describe the animation idea in at least 12 characters.").max(2400),
  durationSeconds: z.number().int().min(8).max(60),
  intensity: z.enum(["high", "extreme"]),
  model: z.enum(["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"]).optional()
});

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
      actor: z.enum(["vector", "raze", "both"]),
      action: z.string().trim().min(1).max(100),
      move: z.string().trim().min(1).max(100),
      target: z.string().trim().min(1).max(100),
      effect: z.string().trim().min(1).max(100),
      impact: z.number().int().min(1).max(5)
    })).min(2).max(6)
  })).min(2).max(6)
});
