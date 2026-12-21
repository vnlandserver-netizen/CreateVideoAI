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
assert.match(soundRoute, /import \{ readBoundedResponseBytes, readBoundedResponseJson \} from "@\/lib\/bounded-response"/, "ElevenLabs route must import the bounded response helpers once from the shared module");
const boundedResponse = read("lib/bounded-response.ts");
const boundedResponseTest = read("scripts/test-bounded-response.cjs");
const visionRoute = read("app/api/media/vision/route.ts");
const panel = read("components/media-generation-panel.tsx");
const studio = read("components/studio.tsx");
const audioTimeline = read("components/audio-timeline.tsx");
const health = read("app/api/health/route.ts");
const generateRoute = read("app/api/generate/route.ts");
const serverAi = read("lib/server-ai.ts");
const runwayTaskRoute = read("app/api/media/video/[taskId]/route.ts");

assert.match(mediaServer, /readMediaJson/, "media routes must share bounded JSON parsing");
assert.match(mediaServer, /x-openrouter-api-key/, "OpenRouter key must be accepted through a dedicated request header");
assert.match(mediaServer, /x-runway-api-key/, "Runway key must be accepted through a dedicated request header");
assert.match(mediaServer, /x-elevenlabs-api-key/, "ElevenLabs key must be accepted through a dedicated request header");
assert.match(mediaServer, /const apiKey = provided;/, "media provider must accept only the browser-supplied credential");
assert.doesNotMatch(mediaServer, /provided\s*\|\|\s*process\.env|process\.env\[(?:MEDIA_KEY_HEADERS|envName)/, "public media routes must not expose a server-side billable credential fallback");
assert.match(mediaServer, /export const isMediaCredentialConfigured = isMediaApiKeyConfigured/, "server routes must reuse the shared media-key validator");
assert.match(read("lib/security.ts"), /API_KEY_MEDIA_PLACEHOLDER_PATTERN/, "shared media-key validator must reject placeholder credentials");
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
assert.match(boundedResponse, /readBoundedResponseJson/, "provider JSON payloads must be parsed only after enforcing a byte limit");
for (const [name, source] of [["OpenRouter image", imageRoute], ["OpenRouter edit", imageEditRoute], ["OpenRouter vision", visionRoute], ["Runway submit", videoRoute], ["Runway task", runwayTaskRoute], ["Groq generation", generateRoute], ["Groq auxiliary", serverAi]]) {
  assert.match(source, /readBoundedResponseJson/, `${name} provider responses must be byte-bounded before JSON parsing`);
  assert.doesNotMatch(source, /response\.json\(/, `${name} route must not buffer an unbounded provider JSON response`);
}
assert.match(boundedResponseTest, /over-limit upstream streams must be cancelled immediately/, "bounded response tests must verify early upstream cancellation");
assert.match(visionRoute, /\.min\(2\)\.max\(8\)/, "Vision QA must cap frame count to the eight-frame sampling contract");
assert.match(visionRoute, /Dense Horn-Schunck optical-flow summary/, "Vision QA must describe its actual downsampled dense optical-flow method");
assert.match(visionRoute, /dx: z\.number\(\)\.min\(-16\)\.max\(16\).*gridPoints: z\.number\(\)\.int\(\)\.min\(0\)\.max\(1600\)/s, "Vision QA must accept the bounded optical-flow displacement and sample count");
assert.match(studio, /estimateOpticalFlowMotion\(/, "Studio must compute optical-flow diagnostics from rendered samples");
assert.match(visionRoute, /frame\.frame <= value\.frames\[index - 1\]\.frame/, "Vision frames must be unique and ordered by time");
assert.match(panel, /Enter each provider key in Settings/, "media panel must direct users to browser Settings for personal API keys");
assert.doesNotMatch(panel, /Only set provider keys on the server/, "media panel must not contradict browser-local API key storage");
assert.match(visionRoute, /openrouter\.ai\/api\/v1\/chat\/completions/, "Vision QA must use OpenRouter multimodal chat completions");
assert.match(studio, /const openRouterKey = mediaApiKeys\.openRouter\.trim\(\)/, "Studio rendered-frame Vision QA must read the personal OpenRouter key");
assert.match(studio, /"x-openrouter-api-key": openRouterKey/, "Studio rendered-frame Vision QA must send the OpenRouter key header required by the route");
assert.match(studio, /Add your OpenRouter API key in Settings first\./, "Studio rendered-frame Vision QA must guide the user to Settings when the key is missing");
assert.match(visionRoute, /image_url/, "Vision QA must inspect real rendered frame images");
assert.match(visionRoute, /google\/gemini-3\.6-flash/, "Vision QA must default to Gemini multimodal model through OpenRouter");
assert.match(visionRoute, /fallback\.safeParse/, "Vision response must be schema-validated before returning");
assert.match(visionRoute, /type: "json_schema"/, "Vision responses must use provider-enforced structured JSON output");
assert.match(visionRoute, /response_format/, "Vision route must request the OpenRouter structured output contract");
assert.match(visionRoute, /require_parameters: true/, "Vision requests must route only to endpoints that honor the structured-output contract");
assert.match(visionRoute, /4 \* 1024 \* 1024/, "Vision frame uploads must remain within the 4 MiB request budget");
assert.match(visionRoute, /additionalProperties: false/, "Vision output schema must reject undeclared properties");
assert.match(visionRoute, /finishReason === "length"/, "Vision route must handle completion token limits");
assert.match(panel, /Load video preview \/ download/, "generated video must have a browser preview/download path");
assert.match(panel, /authHeaders\("openRouter"\)/, "image and vision calls must use the browser OpenRouter key header");
assert.match(panel, /authHeaders\("runway"\)/, "video submit, poll and download calls must use the browser Runway key header");
assert.match(panel, /authHeaders\("elevenLabs"\)/, "Foley calls must use the browser ElevenLabs key header");
assert.match(panel, /VIDEO_TASK_STORAGE_KEY/, "video task IDs must survive a page refresh in the current tab session");
assert.match(panel, /sessionStorage\.setItem/, "video task persistence must use tab-scoped session storage");
assert.match(panel, /onFoleyGenerated/, "generated Foley must be inserted into the editor timeline");
assert.match(panel, /buildRunwayPrompt\(videoPrompt, sceneContext\)/, "video generation must bound user prompt plus selected scene context");
assert.match(videoRoute, /prompt: z\.string\(\)\.trim\(\)\.min\(8\)\.max\(1000\)/, "Runway server validation must match the provider 1000 UTF-16 prompt limit");
assert.match(panel, /Action context/, "Foley generation must receive the selected beat context");
assert.match(audioTimeline, /FOLEY \/ SFX/, "Audio Timeline must expose a separate Foley track");
assert.match(audioTimeline, /onFoleyStartFrameChange/, "Foley start frame must be editable");
assert.match(audioTimeline, /unassignedFoleyTracks/, "Foley clips from deleted scenes must remain visible and recoverable");
assert.match(audioTimeline, /onAssignFoleyTrack/, "unassigned Foley clips must be assignable to the active scene");
assert.match(studio, /importedAudioWarnings\.push\(track\.name\)/, "an unsupported imported audio file must be skipped with a visible warning instead of aborting the whole video export");
assert.match(studio, /decodeAudioData\(track\.data\.slice\(0\)\)/, "imported audio must decode from a transferable copy of the stored bytes");
assert.match(studio, /getDueExportFrame\(performance\.now\(\) - exportClockStart, frameDurationMs, filmFrames\)/, "export must clamp delayed frame scheduling to the final film frame rather than breaking before the final pose is drawn");
assert.match(studio, /assignFoleyTrackToActiveScene/, "Studio must provide a recovery action for Foley clips whose scene was deleted");
for (const key of ["OPENROUTER_API_KEY", "RUNWAYML_API_SECRET", "ELEVENLABS_API_KEY"]) assert.ok(mediaServer.includes(key), `${key} provider integration must be guarded`);
assert.match(health, /browserKeysRequired: true/, "health endpoint must indicate that browser-local API keys are required");
assert.doesNotMatch(health, /process\.env\.(?:GROQ_API_KEY|OPENROUTER_API_KEY|RUNWAYML_API_SECRET|ELEVENLABS_API_KEY)/, "health endpoint must not inspect server-side billable API keys");
assert.match(health, /imageGeneration/, "health endpoint must expose provider readiness flags");
assert.match(health, /videoGeneration/);
assert.match(health, /foleyGeneration/);
assert.doesNotMatch(health, /process\.env\.(?:OPENROUTER_API_KEY|RUNWAYML_API_SECRET|ELEVENLABS_API_KEY)/, "health endpoint must never inspect browser-entered provider secrets");

const legacyCredentialName = ["OPEN", "AI_API_KEY"].join("");
assert.ok(![imageRoute, imageEditRoute, visionRoute, health, mediaServer].join("\n").includes(legacyCredentialName), "media image and vision pipelines must not require the former image-provider credential");
function loadTs(relativePath) {
  const source = fs.readFileSync(path.join(root, relativePath), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const module = { exports: {} };
  const resolver = (name) => {
    if (name === "@/lib/security") return loadTs("lib/security.ts");
    return require(name);
  };
  new Function("require", "module", "exports", compiled)(resolver, module, module.exports);
  return module.exports;
}

(async () => {
  const { readBoundedResponseBytes } = loadTs("lib/bounded-response.ts");
  const { authorizeMediaProvider } = loadTs("lib/media-server.ts");
  const originalOpenRouterKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "server-side-key-must-not-be-used";
  const noBrowserKey = authorizeMediaProvider(new Request("https://example.test/api/media/image"), "OPENROUTER_API_KEY", "OpenRouter");
  assert.equal(noBrowserKey.ok, false, "media provider must not fall back to server environment secrets on a public deployment");
  const browserKey = "sk-or-v1-" + "0123456789abcdef0123456789abcdef";
  const providedKey = authorizeMediaProvider(new Request("https://example.test/api/media/image", { headers: { "x-openrouter-api-key": browserKey } }), "OPENROUTER_API_KEY", "OpenRouter");
  assert.deepEqual(providedKey, { ok: true, apiKey: browserKey }, "provider-specific browser keys must be accepted without a shared access code");
  const oversizedKey = authorizeMediaProvider(new Request("https://example.test/api/media/image", { headers: { "x-openrouter-api-key": "x".repeat(1025) } }), "OPENROUTER_API_KEY", "OpenRouter");
  assert.equal(oversizedKey.status, 400, "provider API key headers must have a hard size limit");
  if (originalOpenRouterKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = originalOpenRouterKey;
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

  assert.match(runwayTaskRoute, /assetResponse\.body\.cancel\(/, "Runway download must cancel upstream bodies when rejecting on Content-Length");
  assert.match(panel, /response\.body\?\.cancel\(/, "Browser must cancel oversized declared video downloads before reading");
  console.log("Media pipeline tests passed (OpenRouter image/edit, Gemini vision, Runway video, bounded ElevenLabs Foley streaming, personal API key headers and provider readiness).");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

assert.match(panel, /isMediaApiKeyConfigured\(mediaApiKeys\.openRouter\)/, "media readiness indicators must not treat placeholder strings as configured credentials");
assert.match(studio, /Object\.values\(nextKeys\)\.some\(\(key\) => key && !isMediaApiKeyConfigured\(key\)\)/, "media key saving must reject placeholder strings");
