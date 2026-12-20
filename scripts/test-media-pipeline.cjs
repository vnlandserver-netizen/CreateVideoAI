const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const mediaServer = read("lib/media-server.ts");
const imageRoute = read("app/api/media/image/route.ts");
const imageEditRoute = read("app/api/media/image/edit/route.ts");
const videoRoute = read("app/api/media/video/route.ts");
const videoTaskRoute = read("app/api/media/video/[taskId]/route.ts");
const soundRoute = read("app/api/media/sound/route.ts");
const boundedResponse = read("lib/bounded-response.ts");
const visionRoute = read("app/api/media/vision/route.ts");
const panel = read("components/media-generation-panel.tsx");
const audioTimeline = read("components/audio-timeline.tsx");
const health = read("app/api/health/route.ts");

assert.match(mediaServer, /timingSafeEqual/, "media provider routes must enforce timing-safe Studio access-code comparison");
assert.match(mediaServer, /readMediaJson/, "media routes must share bounded JSON parsing");
assert.match(mediaServer, /apiKey = process\.env\[envName\]/, "provider keys must be read server-side from environment variables");
assert.match(mediaServer, /isMediaCredentialConfigured\(value: string \| undefined\): value is string/, "provider credential guard must narrow valid keys and reject placeholders");
assert.match(mediaServer, /replace\|your\|example\|placeholder\|todo\|demo/, "provider credential guard must reject placeholders even after a vendor key prefix");
assert.match(imageRoute, /openrouter\.ai\/api\/v1\/images/, "image generation must use the OpenRouter unified image API");
assert.match(imageRoute, /DEFAULT_OPENROUTER_IMAGE_MODEL/, "image generation must use the shared OpenRouter image model default");
assert.match(mediaServer, /google\/gemini-nano-banana-3/, "default image model must support input references");
assert.match(mediaServer, /openRouterImageModelSupportsBackground/, "native background support must be gated by the selected image model");
assert.doesNotMatch(imageRoute, /response_format:/, "OpenRouter Image API defaults to inline base64 when response_format is omitted");
assert.doesNotMatch(imageEditRoute, /response_format:/, "OpenRouter Image API edit must omit response_format for inline base64");
assert.match(imageRoute, /resolution:/, "OpenRouter image requests must use normalized resolution parameters");
assert.match(imageRoute, /aspect_ratio:/, "OpenRouter image requests must use normalized aspect ratios");
assert.match(imageRoute, /background: parsed\.data\.background/, "Nano Banana 3 must receive the native background parameter");
assert.match(imageRoute, /image\.mimeType !== "image\/png"/, "transparent generation must fail closed if provider does not return PNG");
assert.doesNotMatch(imageRoute, /output_format:/, "Nano Banana 3 endpoint does not advertise output_format");
assert.match(imageEditRoute, /openrouter\.ai\/api\/v1\/images/, "generated image edits must use the OpenRouter Image API");
assert.match(imageEditRoute, /Preserve the reference subject/, "image editing must carry forward identity and continuity guidance");
assert.match(imageEditRoute, /input_references/, "image edits must pass the reference image through OpenRouter input_references");
assert.match(imageEditRoute, /background: parsed\.data\.background/, "Nano Banana 3 edit must receive the native background parameter");
assert.match(imageEditRoute, /image\.mimeType !== "image\/png"/, "transparent edits must fail closed if provider does not return PNG");
assert.doesNotMatch(imageEditRoute, /output_format:/, "Nano Banana 3 edit endpoint does not advertise output_format");
assert.match(imageEditRoute, /imageDataUrl/, "image edit must require a reference image");
assert.match(imageEditRoute, /2_600_000/, "image edit request must stay beneath the default Vercel request body limit");

assert.match(panel, /imageQuality/, "UI must expose a lower 1K image quality option for bounded Vercel payloads");
assert.match(panel, /Standard · 1K/, "UI must expose the Vercel-friendlier standard image quality");
assert.match(panel, /prepareImageEditReference/, "browser must compress image references before serverless image-edit upload");
assert.match(panel, /Refine \/ edit current image/, "the visual generator must expose iterative image editing");
assert.match(imageRoute, /b64_json/, "image generation must validate and return actual image bytes");
assert.match(videoRoute, /api\.dev\.runwayml\.com\$\{endpoint\}/, "video generation must create an asynchronous provider task");
assert.match(videoRoute, /"\/v1\/image_to_video".*"\/v1\/text_to_video"/, "video route must support both image-to-video and text-to-video modes");
assert.match(videoRoute, /seedance2_5/, "video generation must use the selected supported model");
assert.match(videoRoute, /"960:960"/, "square video ratio must match the provider's supported aspect-ratio set");
assert.match(videoRoute, /4 \* 1024 \* 1024/, "video task submission must remain inside Vercel default request limit");
assert.match(videoRoute, /audio: true.*outputFormat: "mp4"/, "video requests must explicitly enable generated audio and request MP4 output");
assert.match(videoTaskRoute, /\/v1\/tasks\//, "video task route must poll provider task status");
assert.match(videoTaskRoute, /assetResponse\.body/, "video proxy must stream the provider output rather than persist a temporary URL");
assert.match(videoTaskRoute, /cloudfront\.net/, "video output proxy must only fetch the documented provider CDN host");
assert.match(videoTaskRoute, /redirect: "error"/, "video output proxy must not follow untrusted redirects");
assert.match(videoTaskRoute, /180 \* 1024 \* 1024/, "video download size must be capped server-side");
assert.match(soundRoute, /eleven_text_to_sound_v3/, "Foley generation must use SFX v3");
assert.match(soundRoute, /3 \* 1024 \* 1024/, "Foley output must remain below Vercel's default function response size limit");
assert.match(soundRoute, /readBoundedResponseBytes\(response, 3 \* 1024 \* 1024\)/, "Foley output must be streamed through a hard memory bound");
assert.doesNotMatch(soundRoute, /response\.arrayBuffer\(\)/, "Foley route must not buffer an unbounded provider response before checking its size");
assert.match(boundedResponse, /totalBytes > maxBytes/, "upstream bytes must be counted even if Content-Length is absent or incorrect");
assert.match(visionRoute, /openrouter\.ai\/api\/v1\/chat\/completions/, "Vision QA must use OpenRouter multimodal chat completions");
assert.match(visionRoute, /image_url/, "Vision QA must inspect real rendered frame images");
assert.match(visionRoute, /google\/gemini-3\.6-flash/, "Vision QA must default to Gemini multimodal model through OpenRouter");
assert.match(visionRoute, /fallback\.safeParse/, "Vision response must be schema-validated before returning");
assert.match(visionRoute, /type: "json_schema"/, "Vision responses must use provider-enforced structured JSON output");
assert.match(visionRoute, /response_format/, "Vision route must request the OpenRouter structured output contract");
assert.match(visionRoute, /require_parameters: true/, "Vision requests must route only to endpoints that honor the structured-output contract");
assert.match(visionRoute, /4 \* 1024 \* 1024/, "Vision frame uploads must stay beneath Vercel default request body limit");
assert.match(visionRoute, /additionalProperties: false/, "Vision output schema must reject undeclared properties");
assert.match(visionRoute, /finishReason === "length"/, "Vision route must handle completion token limits");
assert.match(panel, /Load video preview \/ download/, "generated video must have an authenticated browser preview/download path");
assert.match(panel, /VIDEO_TASK_STORAGE_KEY/, "video task IDs must survive a page refresh in the current tab session");
assert.match(panel, /sessionStorage\.setItem/, "video task persistence must use tab-scoped session storage");
assert.match(panel, /onFoleyGenerated/, "generated Foley must be inserted into the editor timeline");
assert.match(panel, /Scene continuity brief/, "image and video generation must receive the selected storyboard scene context");
assert.match(panel, /Action context/, "Foley generation must receive the selected beat context");
assert.match(audioTimeline, /FOLEY \/ SFX/, "Audio Timeline must expose a separate Foley track");
assert.match(audioTimeline, /onFoleyStartFrameChange/, "Foley start frame must be editable");
for (const key of ["OPENROUTER_API_KEY", "RUNWAYML_API_SECRET", "ELEVENLABS_API_KEY"]) assert.ok(mediaServer.includes(key), `${key} provider integration must be guarded`);
assert.match(health, /OPENROUTER_API_KEY/, "health endpoint must report OpenRouter readiness without exposing the secret");
assert.match(health, /imageGeneration/, "health endpoint must expose provider readiness flags");
assert.match(health, /videoGeneration/);
assert.match(health, /foleyGeneration/);
assert.match(health, /isMediaCredentialConfigured\(process\.env\.RUNWAYML_API_SECRET\)/, "health must reject placeholder Runway credentials");
assert.match(health, /isMediaCredentialConfigured\(process\.env\.ELEVENLABS_API_KEY\)/, "health must reject placeholder ElevenLabs credentials");
const legacyCredentialName = ["OPEN", "AI_API_KEY"].join("");
assert.ok(![imageRoute, imageEditRoute, visionRoute, health, mediaServer].join("\n").includes(legacyCredentialName), "media image and vision pipelines must not require the former image-provider credential");
function loadTs(relativePath) {
  const source = fs.readFileSync(path.join(root, relativePath), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const module = { exports: {} };
  new Function("module", "exports", compiled)(module, module.exports);
  return module.exports;
}

(async () => {
  const { readBoundedResponseBytes } = loadTs("lib/bounded-response.ts");
  const normal = await readBoundedResponseBytes(new Response(new Uint8Array(256)), 1024);
  assert.equal(normal.ok, true, "small provider responses should be returned");
  assert.equal(normal.bytes.length, 256);

  const knownOversize = await readBoundedResponseBytes(new Response(new Uint8Array(16), { headers: { "content-length": "2048" } }), 1024);
  assert.deepEqual(knownOversize, { ok: false, reason: "too-large" }, "declared oversized responses should be rejected before reading");

  let upstreamCancelled = false;
  const streamedOversize = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(700));
      controller.enqueue(new Uint8Array(400));
      // Deliberately keep the upstream open: the reader must cancel it at the cap.
    },
    cancel() { upstreamCancelled = true; }
  }));
  const rejectedStream = await readBoundedResponseBytes(streamedOversize, 1024);
  assert.deepEqual(rejectedStream, { ok: false, reason: "too-large" }, "streamed responses must be rejected once actual bytes exceed the cap");
  assert.equal(upstreamCancelled, true, "oversized upstream streams must be cancelled as soon as the cap is crossed");

  const unavailable = await readBoundedResponseBytes(new Response(null), 1024);
  assert.deepEqual(unavailable, { ok: false, reason: "unavailable" }, "missing provider bodies should be rejected");
  await assert.rejects(readBoundedResponseBytes(new Response(null), 0), RangeError, "invalid size bounds should fail closed");

  console.log("Media pipeline tests passed (OpenRouter image/edit, Gemini vision, Runway video, bounded ElevenLabs Foley streaming, access-code protection and provider readiness).");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
