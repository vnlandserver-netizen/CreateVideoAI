const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
function loadTs(relativePath) {
  const source = fs.readFileSync(path.join(root, relativePath), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const loaded = { exports: {} };
  const resolver = (name) => {
    if (name === "@/lib/security") return loadTs("lib/security.ts");
    return require(name);
  };
  new Function("require", "module", "exports", compiled)(resolver, loaded, loaded.exports);
  return loaded.exports;
}

(async () => {
  const { readBoundedResponseBytes, readBoundedResponseJson } = loadTs("lib/bounded-response.ts");
  const { readMediaJson } = loadTs("lib/media-server.ts");

  const validJson = await readBoundedResponseJson(new Response(JSON.stringify({ ok: true, count: 3 })), 1024);
  assert.deepEqual(validJson, { ok: true, value: { ok: true, count: 3 } });

  const malformedJson = await readBoundedResponseJson(new Response("{not-json"), 1024);
  assert.deepEqual(malformedJson, { ok: false, reason: "invalid-json" });

  const overDeclared = await readBoundedResponseJson(new Response("{}", { headers: { "content-length": "2048" } }), 1024);
  assert.deepEqual(overDeclared, { ok: false, reason: "too-large" });

  let responseCancelled = false;
  const streamedResponse = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(700));
      controller.enqueue(new Uint8Array(400));
    },
    cancel() { responseCancelled = true; }
  }));
  assert.deepEqual(await readBoundedResponseBytes(streamedResponse, 1024), { ok: false, reason: "too-large" });
  assert.equal(responseCancelled, true, "over-limit upstream streams must be cancelled immediately");

  const request = new Request("https://stickforge.test/api/media/vision", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ hello: "world" })
  });
  assert.deepEqual(await readMediaJson(request, 1024), { ok: true, value: { hello: "world" } });

  let declaredRequestCancelled = false;
  const declaredOversizedRequest = new Request("https://stickforge.test/api/media/vision", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": "2048" },
    body: new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(16)); },
      cancel() { declaredRequestCancelled = true; }
    }),
    duplex: "half"
  });
  assert.deepEqual(await readMediaJson(declaredOversizedRequest, 1024), {
    ok: false,
    status: 413,
    error: "Request body is too large."
  });
  assert.equal(declaredRequestCancelled, true, "a request rejected from Content-Length must have its body cancelled immediately");

  const malformedRequest = new Request("https://stickforge.test/api/media/vision", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{broken"
  });
  assert.deepEqual(await readMediaJson(malformedRequest, 1024), {
    ok: false,
    status: 400,
    error: "Request body must be valid UTF-8 JSON."
  });

  let requestCancelled = false;
  const oversizedRequest = new Request("https://stickforge.test/api/media/vision", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(700));
        controller.enqueue(new Uint8Array(400));
      },
      cancel() { requestCancelled = true; }
    }),
    duplex: "half"
  });
  assert.deepEqual(await readMediaJson(oversizedRequest, 1024), {
    ok: false,
    status: 413,
    error: "Request body is too large."
  });
  assert.equal(requestCancelled, true, "over-limit incoming request streams must be cancelled immediately");

  const wrongContentType = new Request("https://stickforge.test/api/media/vision", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: "{}"
  });
  assert.deepEqual(await readMediaJson(wrongContentType, 1024), {
    ok: false,
    status: 415,
    error: "Content-Type must be application/json."
  });

  await assert.rejects(readBoundedResponseBytes(new Response(null), 0), RangeError);
  console.log("Bounded response tests passed (upstream JSON/binary caps, invalid JSON, content-length mismatch, early stream cancellation and bounded incoming media JSON).");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
