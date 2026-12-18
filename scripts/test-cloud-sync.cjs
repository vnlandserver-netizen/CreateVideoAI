const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "lib/supabase-server.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
const loaded = { exports: {} };
new Function("require", "module", "exports", js)((request) => request === "next/server" ? {} : require(request), loaded, loaded.exports);
const cloud = loaded.exports;
const config = { SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY };
try {
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_ANON_KEY = "public-anon-key-for-tests";
  assert.deepEqual(cloud.getSupabaseServerConfig(), { url: "https://project.supabase.co", anonKey: "public-anon-key-for-tests" });
  process.env.SUPABASE_URL = "http://project.supabase.co";
  assert.equal(cloud.getSupabaseServerConfig(), null, "cloud sync must reject insecure HTTP endpoints");
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_ANON_KEY = "your_supabase_anon_key";
  assert.equal(cloud.getSupabaseServerConfig(), null, "cloud sync must reject placeholders");
  assert.equal(cloud.isSameOriginRequest(new Request("https://app.example/api/cloud", { headers: { origin: "https://app.example" } })), true);
  assert.equal(cloud.isSameOriginRequest(new Request("https://app.example/api/cloud", { headers: { origin: "https://attacker.example" } })), false);
  assert.equal(cloud.isSameOriginRequest(new Request("https://app.example/api/cloud", { headers: { "sec-fetch-site": "cross-site" } })), false);
  const session = cloud.readCloudSessionCookies(new Request("https://app.example", { headers: { cookie: "sf_cloud_access=token%2Bvalue; sf_cloud_refresh=refresh; sf_cloud_expiry=1700000000000" } }));
  assert.equal(session.accessToken, "token+value");
  assert.equal(session.refreshToken, "refresh");
  assert.equal(session.expiresAt, 1700000000000);
  const cookieWrites = [];
  const response = { status: 200, cookies: { set: (...args) => cookieWrites.push(args) } };
  const refreshedSession = { accessToken: "new-access", refreshToken: "new-refresh", expiresAt: Date.now() + 3_600_000, email: "test@example.com" };
  assert.equal(cloud.applyCloudSessionCookies(response, { ok: true, session: refreshedSession, refreshed: true }), response, "session helper must preserve the response instance");
  assert.deepEqual(cookieWrites.map(([name]) => name).sort(), ["sf_cloud_access", "sf_cloud_expiry", "sf_cloud_refresh"], "rotated access, refresh and expiry cookies must all be persisted");
  cookieWrites.length = 0;
  cloud.applyCloudSessionCookies(response, { ok: true, session: refreshedSession, refreshed: false });
  assert.equal(cookieWrites.length, 0, "unrefreshed sessions must not rewrite cookies");
  cloud.applyCloudSessionCookies(response, { ok: false, status: 401, error: "Session expired." });
  assert.equal(cookieWrites.length, 3, "expired or rejected sessions must clear all session cookies");
  assert.ok(cookieWrites.every(([, value, options]) => value === "" && options.maxAge === 0), "cleared cookies must be empty and expire immediately");
  cookieWrites.length = 0;
  cloud.applyCloudSessionCookies(response, { ok: false, status: 503, error: "Cloud sync unavailable." });
  assert.equal(cookieWrites.length, 0, "temporary configuration failures must not clear a potentially valid session");
  response.status = 401;
  cloud.applyCloudSessionCookies(response, { ok: true, session: refreshedSession, refreshed: true });
  assert.equal(cookieWrites.length, 3, "an upstream 401 must clear cookies even if refresh had just succeeded");
  assert.ok(cookieWrites.every(([, value, options]) => value === "" && options.maxAge === 0), "upstream 401 must not leave a newly rotated but rejected session in the browser");
  response.status = 200;
  const authSource = fs.readFileSync(path.join(root, "app/api/cloud/auth/route.ts"), "utf8");
  const projectSource = fs.readFileSync(path.join(root, "app/api/cloud/projects/route.ts"), "utf8");
  const itemSource = fs.readFileSync(path.join(root, "app/api/cloud/projects/[id]/route.ts"), "utf8");
  const sql = fs.readFileSync(path.join(root, "supabase/schema.sql"), "utf8");
  assert.match(source, /httpOnly/i);
  assert.match(authSource, /isSameOriginRequest/);
  assert.match(projectSource, /parseSavedProject/);
  assert.match(projectSource, /MAX_CLOUD_BODY_BYTES/);
  assert.match(projectSource, /applyCloudSessionCookies/, "cloud project routes must persist rotated tokens and clear invalid sessions on every response path");
  assert.match(itemSource, /applyCloudSessionCookies/, "cloud item reads must persist rotated tokens and clear invalid sessions on every response path");
  assert.match(projectSource, /Cross-origin cloud requests are not allowed\." \}, \{ status: 403, headers: \{ "Cache-Control": "no-store"/, "project mutation CSRF errors must not be cached");
  assert.match(projectSource, /Project ID is invalid\." \}, \{ status: 400, headers: \{ "Cache-Control": "no-store"/, "invalid project IDs must not be cached");
  assert.match(itemSource, /Project ID is invalid\." \}, \{ status: 400, headers: \{ "Cache-Control": "no-store"/, "invalid project IDs must not be cached");
  const deleteHandler = projectSource.match(/export async function DELETE\(request: Request\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(deleteHandler, /isSameOriginRequest\(request\)/, "cloud project deletion must enforce the same-origin guard");
  assert.match(itemSource, /resolveCloudSession/);
  assert.match(sql, /enable row level security/i);
  assert.equal((sql.match(/auth\.uid\(\) = user_id/g) || []).length, 5, "each CRUD policy must scope rows to the signed-in user");
  console.log("Cloud sync tests passed (HTTPS config, placeholder rejection, same-origin guard, HttpOnly session, token rotation persistence, expired-session cleanup, payload validation and RLS schema).");
} finally {
  if (config.SUPABASE_URL === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = config.SUPABASE_URL;
  if (config.SUPABASE_ANON_KEY === undefined) delete process.env.SUPABASE_ANON_KEY; else process.env.SUPABASE_ANON_KEY = config.SUPABASE_ANON_KEY;
}

const cloudWriteRoute = fs.readFileSync(path.join(root, "app/api/cloud/projects/route.ts"), "utf8");
const cloudReadRoute = fs.readFileSync(path.join(root, "app/api/cloud/projects/[id]/route.ts"), "utf8");
assert.match(cloudWriteRoute, /typeof serializedProject !== "string"/, "missing cloud project payload must return a 400 instead of throwing from parser");
assert.match(cloudReadRoute, /typeof serializedProject !== "string"/, "missing upstream payload must return 422 instead of throwing from parser");

// Verify refresh-token failures distinguish invalid credentials from transient provider outages.
(async () => {
  const previousFetch = global.fetch;
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_ANON_KEY;
  try {
    process.env.SUPABASE_URL = "https://project.supabase.co";
    process.env.SUPABASE_ANON_KEY = "public-anon-key-for-tests";
    const expiredSessionRequest = new Request("https://app.example/api/cloud/projects", {
      headers: { cookie: "sf_cloud_access=expired; sf_cloud_refresh=refresh-token; sf_cloud_expiry=1" }
    });
    for (const status of [429, 500, 503]) {
      global.fetch = async () => new Response(JSON.stringify({ message: "temporary provider error" }), {
        status, headers: { "Content-Type": "application/json" }
      });
      const result = await cloud.resolveCloudSession(expiredSessionRequest);
      assert.equal(result.ok, false);
      assert.equal(result.status, 503, `Supabase ${status} must be treated as a transient service failure`);
    }
    for (const status of [400, 401]) {
      global.fetch = async () => new Response(JSON.stringify({ message: "invalid refresh token" }), {
        status, headers: { "Content-Type": "application/json" }
      });
      const result = await cloud.resolveCloudSession(expiredSessionRequest);
      assert.equal(result.ok, false);
      assert.equal(result.status, 401, `Supabase ${status} must invalidate the local session`);
    }
    console.log("Cloud refresh failure classification passed (400/401 clear session; 429/5xx preserve it for retry).");
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_ANON_KEY; else process.env.SUPABASE_ANON_KEY = previousKey;
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

