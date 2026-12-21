import { NextResponse } from "next/server";
import { readBoundedResponseJson } from "@/lib/bounded-response";
import { authorizeMediaProvider } from "@/lib/media-server";

export const runtime = "nodejs";
export const maxDuration = 60;

interface TaskPayload { id?: string; status?: string; output?: string[]; failure?: string; failureCode?: string }

export async function GET(request: Request, context: { params: Promise<{ taskId: string }> }) {
  const auth = authorizeMediaProvider(request, "RUNWAYML_API_SECRET", "Runway video generation");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  const { taskId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(taskId)) return NextResponse.json({ error: "Invalid video task identifier." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    const taskResponse = await fetch(`https://api.dev.runwayml.com/v1/tasks/${taskId}`, {
      headers: { Authorization: `Bearer ${auth.apiKey}`, "X-Runway-Version": "2024-11-06" },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000)
    });
    const boundedPayload = await readBoundedResponseJson(taskResponse, 128 * 1024);
    const task = boundedPayload.ok ? boundedPayload.value as TaskPayload : null;
    if (!taskResponse.ok || !task) return NextResponse.json({ error: "Unable to retrieve the Runway task." }, { status: taskResponse.status === 404 ? 404 : 502, headers: { "Cache-Control": "no-store" } });
    const status = String(task.status ?? "UNKNOWN").toUpperCase();
    if (new URL(request.url).searchParams.get("download") === "1") {
      if (status !== "SUCCEEDED" || !Array.isArray(task.output) || typeof task.output[0] !== "string") {
        return NextResponse.json({ error: "Video is not ready for download." }, { status: 409, headers: { "Cache-Control": "no-store" } });
      }
      let assetUrl: URL;
      try { assetUrl = new URL(task.output[0]); }
      catch { return NextResponse.json({ error: "The video provider returned an invalid asset URL." }, { status: 502, headers: { "Cache-Control": "no-store" } }); }
      const host = assetUrl.hostname.toLowerCase();
      const trustedProviderAsset = host.endsWith(".cloudfront.net") || host === "cloudfront.net" || host === "runwayml.com" || host.endsWith(".runwayml.com");
      if (assetUrl.protocol !== "https:" || assetUrl.username || assetUrl.password || !trustedProviderAsset) {
        return NextResponse.json({ error: "The video provider returned an untrusted asset host." }, { status: 502, headers: { "Cache-Control": "no-store" } });
      }
      const assetResponse = await fetch(assetUrl, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(50_000) });
      if (!assetResponse.ok || !assetResponse.body) {
        await assetResponse.body?.cancel("Generated video response is unavailable.").catch(() => undefined);
        return NextResponse.json({ error: "The generated video could not be downloaded from the provider." }, { status: 502, headers: { "Cache-Control": "no-store" } });
      }
      const maxBytes = 180 * 1024 * 1024;
      const declaredBytes = Number(assetResponse.headers.get("content-length") ?? 0);
      if (declaredBytes > maxBytes) {
        await assetResponse.body.cancel("Generated video exceeds the 180 MiB download limit.").catch(() => undefined);
        return NextResponse.json({ error: "Generated video exceeds the 180 MiB download limit." }, { status: 413, headers: { "Cache-Control": "no-store" } });
      }
      const reader = assetResponse.body.getReader();
      let totalBytes = 0;
      const limitedBody = new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            const chunk = await reader.read();
            if (chunk.done) { controller.close(); return; }
            totalBytes += chunk.value.byteLength;
            if (totalBytes > maxBytes) {
              await reader.cancel("Video exceeds the 180 MiB download limit.");
              controller.error(new Error("Video exceeds the 180 MiB download limit."));
              return;
            }
            controller.enqueue(chunk.value);
          } catch (error) { controller.error(error); }
        },
        async cancel(reason) { await reader.cancel(reason); }
      });
      const contentType = assetResponse.headers.get("content-type")?.startsWith("video/") ? assetResponse.headers.get("content-type")! : "video/mp4";
      return new Response(limitedBody, { headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="stickforge-generated-${taskId.slice(0, 8)}.mp4"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff"
      } });
    }
    return NextResponse.json({ taskId, status, failure: status === "FAILED" ? String(task.failure ?? task.failureCode ?? "Video generation failed.").slice(0, 240) : undefined, downloadUrl: status === "SUCCEEDED" ? `/api/media/video/${taskId}?download=1` : undefined }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return NextResponse.json({ error: timeout ? "Checking or downloading the video timed out. Try again." : "Unable to reach the video provider." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
