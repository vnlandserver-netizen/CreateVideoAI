import { NextResponse } from "next/server";
import { z } from "zod";
import { readBoundedResponseJson } from "@/lib/bounded-response";
import { authorizeMediaProvider, readMediaJson, safeProviderError } from "@/lib/media-server";

export const runtime = "nodejs";
export const maxDuration = 60;

const schema = z.object({
  mode: z.enum(["text", "image"]).default("image"),
  prompt: z.string().trim().min(8).max(1000),
  imageDataUrl: z.string().max(3_500_000).optional(),
  duration: z.union([z.literal(5), z.literal(10)]).default(5),
  ratio: z.enum(["1280:720", "720:1280", "960:960"]).default("1280:720"),
  model: z.literal("seedance2_5").default("seedance2_5")
}).superRefine((value, context) => {
  if (value.mode === "image" && !value.imageDataUrl) context.addIssue({ code: z.ZodIssueCode.custom, path: ["imageDataUrl"], message: "Generate or select a reference image for image-to-video." });
  if (value.imageDataUrl && !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value.imageDataUrl)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["imageDataUrl"], message: "Reference image must be a PNG, JPEG or WebP data URL." });
});

export async function POST(request: Request) {
  const auth = authorizeMediaProvider(request, "RUNWAYML_API_SECRET", "Runway video generation");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  const body = await readMediaJson(request, 4 * 1024 * 1024);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: body.status, headers: { "Cache-Control": "no-store" } });
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid video request." }, { status: 400, headers: { "Cache-Control": "no-store" } });

  const { mode, prompt, imageDataUrl, duration, ratio, model } = parsed.data;
  const endpoint = mode === "image" ? "/v1/image_to_video" : "/v1/text_to_video";
  const payload = mode === "image"
    ? { model, promptImage: imageDataUrl, promptText: prompt, ratio, duration, audio: true, outputFormat: "mp4" }
    : { model, promptText: prompt, ratio, duration, audio: true, outputFormat: "mp4" };
  try {
    const response = await fetch(`https://api.dev.runwayml.com${endpoint}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${auth.apiKey}`, "Content-Type": "application/json", "X-Runway-Version": "2024-11-06" },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(45_000)
    });
    const boundedPayload = await readBoundedResponseJson(response, 128 * 1024);
    const data = boundedPayload.ok ? boundedPayload.value : null;
    if (!response.ok) return NextResponse.json({ error: safeProviderError(data, `Runway rejected the video request (${response.status}).`) }, { status: response.status === 429 ? 429 : 502, headers: { "Cache-Control": "no-store" } });
    const taskId = data && typeof data === "object" ? (data as { id?: unknown }).id : undefined;
    if (typeof taskId !== "string" || !/^[0-9a-f-]{36}$/i.test(taskId)) return NextResponse.json({ error: "Runway returned an invalid task identifier." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ taskId, status: "PENDING", provider: "runway", model }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError" ? "Runway task submission timed out. Check provider usage before retrying." : "Unable to reach the Runway video provider.";
    return NextResponse.json({ error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
