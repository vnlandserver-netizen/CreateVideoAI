import { NextResponse } from "next/server";
import { z } from "zod";
import { readBoundedResponseJson } from "@/lib/bounded-response";
import { authorizeMediaProvider, readMediaJson, safeProviderError } from "@/lib/media-server";

export const runtime = "nodejs";
export const maxDuration = 60;

const schema = z.object({
  frameRate: z.union([z.literal(24), z.literal(27), z.literal(30)]).default(30),
  title: z.string().max(100).default("Untitled scene"),
  frames: z.array(z.object({ frame: z.number().int().min(0).max(1800), imageDataUrl: z.string().max(450_000) })).min(2).max(8),
  motionMetrics: z.array(z.object({
    fromFrame: z.number().int().min(0).max(1800), toFrame: z.number().int().min(0).max(1800),
    dx: z.number().min(-16).max(16), dy: z.number().min(-16).max(16),
    magnitude: z.number().min(0).max(24), confidence: z.number().min(0).max(1), gridPoints: z.number().int().min(0).max(1600)
  })).max(7).optional()
}).superRefine((value, context) => {
  value.frames.forEach((frame, index) => {
    if (!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(frame.imageDataUrl)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["frames", index, "imageDataUrl"], message: "Each frame must be a JPEG, PNG or WebP data URL." });
    }
    if (index > 0 && frame.frame <= value.frames[index - 1].frame) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["frames", index, "frame"], message: "Frames must be unique and sorted from earliest to latest." });
    }
  });
});

function extractChatText(payload: unknown): { text: string; finishReason?: string; refusal?: boolean } {
  if (!payload || typeof payload !== "object") return { text: "" };
  const choice = (payload as { choices?: Array<{ finish_reason?: unknown; message?: { content?: unknown; refusal?: unknown } }> }).choices?.[0];
  const content = choice?.message?.content;
  const text = typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.flatMap((part) => part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string" ? [(part as { text: string }).text] : []).join("\n")
      : "";
  return { text, finishReason: typeof choice?.finish_reason === "string" ? choice.finish_reason : undefined, refusal: typeof choice?.message?.refusal === "string" && Boolean(choice.message.refusal) };
}

const fallback = z.object({
  score: z.number().int().min(0).max(100),
  summary: z.string().min(1).max(600),
  issues: z.array(z.object({ severity: z.enum(["critical", "major", "minor", "info"]), frame: z.number().int().min(0).max(1800), category: z.enum(["continuity", "composition", "pose", "camera", "environment", "rendering", "other"]), problem: z.string().min(1).max(240), recommendation: z.string().min(1).max(300) })).max(16),
  strengths: z.array(z.string().max(180)).max(8)
});

const visionOutputSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    score: { type: "integer" },
    summary: { type: "string" },
    issues: {
      type: "array", maxItems: 16,
      items: {
        type: "object", additionalProperties: false,
        properties: {
          severity: { type: "string", enum: ["critical", "major", "minor", "info"] },
          frame: { type: "integer" },
          category: { type: "string", enum: ["continuity", "composition", "pose", "camera", "environment", "rendering", "other"] },
          problem: { type: "string" },
          recommendation: { type: "string" }
        },
        required: ["severity", "frame", "category", "problem", "recommendation"]
      }
    },
    strengths: { type: "array", maxItems: 8, items: { type: "string" } }
  },
  required: ["score", "summary", "issues", "strengths"]
} as const;

export async function POST(request: Request) {
  const auth = authorizeMediaProvider(request, "OPENROUTER_API_KEY", "OpenRouter visual quality analysis");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  const body = await readMediaJson(request, 4 * 1024 * 1024);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: body.status, headers: { "Cache-Control": "no-store" } });
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid frame review request." }, { status: 400, headers: { "Cache-Control": "no-store" } });

  const model = configuredVisionModel();
  const motionText = parsed.data.motionMetrics?.length
    ? `Dense Horn-Schunck optical-flow summary between selected frames (flow values are in a 640x360 pyramidal analysis grid): ${parsed.data.motionMetrics.map((metric) => `${metric.fromFrame}->${metric.toFrame}: vector (${metric.dx},${metric.dy}), magnitude ${metric.magnitude}, confidence ${metric.confidence}, vectors ${metric.gridPoints}`).join("; ")}. Use these only as secondary motion clues. A high value may be intentional action or camera movement; never label it an error without visible evidence in the supplied images.`
    : "No motion diagnostics were supplied.";
  const content = [
    { type: "text", text: `Act as a professional animation film editor and visual continuity supervisor. Analyze the following rendered keyframes from scene "${parsed.data.title}" in temporal order. Evaluate all twelve animation principles where visible: squash and stretch, anticipation, staging, pose-to-pose clarity, follow-through, slow-in/slow-out, arcs, secondary action, timing, exaggeration, solid form and appeal. Also evaluate silhouette readability, acting intent, physical weight, contact/reaction continuity, camera composition, visual artifacts, environment consistency and object permanence. Distinguish visible evidence from aspects that cannot be judged from still samples. Do not infer invisible in-between frames. Report only visible evidence. ${motionText} Return exactly valid JSON matching this schema: {"score":0-100,"summary":"...","issues":[{"severity":"critical|major|minor|info","frame":0,"category":"continuity|composition|pose|camera|environment|rendering|other","problem":"...","recommendation":"..."}],"strengths":["..."]}. If a frame is visually unclear, state that limitation rather than inventing details.` },
    ...parsed.data.frames.flatMap((frame) => [
      { type: "text", text: `Rendered frame ${frame.frame} at ${parsed.data.frameRate} FPS:` },
      { type: "image_url", image_url: { url: frame.imageDataUrl, detail: "high" } }
    ])
  ];
  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${auth.apiKey}`, "Content-Type": "application/json", "X-Title": "STICKFORGE AI" },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 1800,
        messages: [
          { role: "system", content: "You are a visual continuity supervisor. Inspect only visible evidence in the supplied images. Never invent unseen action or details." },
          { role: "user", content }
        ],
        response_format: { type: "json_schema", json_schema: { name: "stickforge_visual_quality_review", strict: true, schema: visionOutputSchema } },
        provider: { require_parameters: true }
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(55_000)
    });
    const boundedPayload = await readBoundedResponseJson(response, 256 * 1024);
    const payload = boundedPayload.ok ? boundedPayload.value : null;
    if (!response.ok) {
      const message = safeProviderError(payload, `OpenRouter vision analysis failed (${response.status}). Check that OPENROUTER_VISION_MODEL supports image input and structured output.`);
      const status = response.status === 429 ? 429 : response.status === 402 ? 402 : 502;
      return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
    }
    if (!boundedPayload.ok) return NextResponse.json({ error: "OpenRouter returned an unreadable or oversized vision response. Try fewer or smaller frames." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    const extracted = extractChatText(payload);
    if (extracted.refusal) return NextResponse.json({ error: "Vision review was refused by the provider. Adjust the content or prompt and retry." }, { status: 422, headers: { "Cache-Control": "no-store" } });
    if (extracted.finishReason === "length") return NextResponse.json({ error: "Vision analysis reached its output limit. Try fewer or smaller frames." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    const clean = extracted.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    let json: unknown;
    try { json = JSON.parse(clean); } catch { return NextResponse.json({ error: "Vision model returned malformed JSON. Run analysis again." }, { status: 502, headers: { "Cache-Control": "no-store" } }); }
    const result = fallback.safeParse(json);
    if (!result.success) return NextResponse.json({ error: "Vision model returned an invalid review format." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ review: result.data, model, framesAnalyzed: parsed.data.frames.length, motionTransitionsAnalyzed: parsed.data.motionMetrics?.length ?? 0 }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return NextResponse.json({ error: timeout ? "Visual analysis timed out. Try fewer or smaller frames." : "Unable to reach OpenRouter vision analysis." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

function configuredVisionModel(): string {
  const value = process.env.OPENROUTER_VISION_MODEL?.trim();
  return value && /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i.test(value)
    ? value
    : "google/gemini-3.6-flash";
}
