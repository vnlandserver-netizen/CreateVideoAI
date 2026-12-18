import { NextResponse } from "next/server";
import { clearCloudSessionCookies, getSupabaseServerConfig, isSameOriginRequest, readCloudSessionCookies, setCloudSessionCookies, type SupabaseSession } from "@/lib/supabase-server";
import { readBoundedJson } from "@/lib/server-ai";

export const runtime = "nodejs";
export const maxDuration = 15;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Cross-origin cloud requests are not allowed." }, { status: 403 });
  const body = await readBoundedJson(request, 8 * 1024);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: body.status });
  if (typeof body.value !== "object" || body.value === null || Array.isArray(body.value)) return NextResponse.json({ error: "Invalid cloud authentication request." }, { status: 400 });
  const data = body.value as Record<string, unknown>;
  const action = data.action;
  if (action === "logout") {
    const config = getSupabaseServerConfig();
    const current = readCloudSessionCookies(request);
    if (config && current.accessToken) {
      try { await fetch(`${config.url}/auth/v1/logout`, { method: "POST", headers: { apikey: config.anonKey, Authorization: `Bearer ${current.accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(5_000) }); } catch { /* Local cookies are cleared even if upstream logout is unavailable. */ }
    }
    const response = NextResponse.json({ ok: true });
    clearCloudSessionCookies(response);
    return response;
  }
  if (action !== "sign-in" && action !== "sign-up") return NextResponse.json({ error: "Unsupported authentication action." }, { status: 400 });
  const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
  const password = typeof data.password === "string" ? data.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  if (password.length < 8 || password.length > 128) return NextResponse.json({ error: "Password must contain 8–128 characters." }, { status: 400 });
  const config = getSupabaseServerConfig();
  if (!config) return NextResponse.json({ error: "Cloud Sync is not configured on the server." }, { status: 503 });
  const endpoint = action === "sign-up" ? `${config.url}/auth/v1/signup` : `${config.url}/auth/v1/token?grant_type=password`;
  try {
    const upstream = await fetch(endpoint, { method: "POST", headers: { apikey: config.anonKey, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }), cache: "no-store", signal: AbortSignal.timeout(12_000) });
    const payload = await upstream.json().catch(() => null) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; user?: { email?: unknown }; msg?: unknown; message?: unknown } | null;
    if (!upstream.ok) {
      const detail = typeof payload?.message === "string" ? payload.message : typeof payload?.msg === "string" ? payload.msg : "Cloud authentication failed.";
      return NextResponse.json({ error: detail.slice(0, 240) }, { status: upstream.status === 429 ? 429 : 401 });
    }
    if (typeof payload?.access_token !== "string" || typeof payload.refresh_token !== "string") {
      return NextResponse.json({ ok: true, confirmationRequired: true, message: "Check your email to confirm the account, then sign in." });
    }
    const session: SupabaseSession = {
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token,
      expiresAt: Date.now() + (typeof payload.expires_in === "number" ? payload.expires_in : 3600) * 1000,
      email: typeof payload.user?.email === "string" ? payload.user.email : email
    };
    const response = NextResponse.json({ ok: true, email: session.email });
    setCloudSessionCookies(response, session);
    return response;
  } catch {
    return NextResponse.json({ error: "Cloud authentication service timed out or is unavailable." }, { status: 502 });
  }
}
