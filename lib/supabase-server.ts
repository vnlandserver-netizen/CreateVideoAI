import type { NextResponse } from "next/server";

export interface SupabaseServerConfig {
  url: string;
  anonKey: string;
}

export interface SupabaseSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  email: string;
}

export type CloudSessionResolution =
  | { ok: true; session: SupabaseSession; refreshed: boolean }
  | { ok: false; status: number; error: string };

const ACCESS_COOKIE = "sf_cloud_access";
const REFRESH_COOKIE = "sf_cloud_refresh";
const EXPIRY_COOKIE = "sf_cloud_expiry";

function sessionExpiry(expiresIn: unknown): number {
  const seconds = typeof expiresIn === "number" && Number.isFinite(expiresIn) && expiresIn > 0
    ? Math.min(Math.floor(expiresIn), 60 * 60 * 24 * 30)
    : 3600;
  return Date.now() + seconds * 1000;
}

function isNonEmptyToken(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 16 * 1024;
}

export function getSupabaseServerConfig(): SupabaseServerConfig | null {
  const rawUrl = process.env.SUPABASE_URL?.trim();
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (!rawUrl || !anonKey || /^(replace|your|example|todo|placeholder)/i.test(anonKey)) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" || !parsed.hostname) return null;
    return { url: parsed.origin, anonKey };
  } catch {
    return null;
  }
}

function cookieValue(request: Request, name: string): string {
  const header = request.headers.get("cookie") ?? "";
  for (const item of header.split(";")) {
    const separator = item.indexOf("=");
    if (separator < 0) continue;
    if (item.slice(0, separator).trim() === name) {
      try { return decodeURIComponent(item.slice(separator + 1).trim()); } catch { return ""; }
    }
  }
  return "";
}

export function readCloudSessionCookies(request: Request): { accessToken: string; refreshToken: string; expiresAt: number } {
  const expiresAt = Number(cookieValue(request, EXPIRY_COOKIE));
  return {
    accessToken: cookieValue(request, ACCESS_COOKIE),
    refreshToken: cookieValue(request, REFRESH_COOKIE),
    expiresAt: Number.isFinite(expiresAt) ? expiresAt : 0
  };
}

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

export function setCloudSessionCookies(response: NextResponse, session: SupabaseSession): void {
  const secure = process.env.NODE_ENV === "production";
  const common = { httpOnly: true, secure, sameSite: "strict" as const, path: "/" };
  response.cookies.set(ACCESS_COOKIE, session.accessToken, { ...common, maxAge: Math.max(60, Math.min(3600, Math.floor((session.expiresAt - Date.now()) / 1000))) });
  response.cookies.set(REFRESH_COOKIE, session.refreshToken, { ...common, maxAge: 60 * 60 * 24 * 30 });
  response.cookies.set(EXPIRY_COOKIE, String(session.expiresAt), { ...common, maxAge: Math.max(60, Math.min(3600, Math.floor((session.expiresAt - Date.now()) / 1000))) });
}

/** Persist rotated tokens and clear invalid sessions on every cloud API response path. */
export function applyCloudSessionCookies(
  response: NextResponse,
  resolution: CloudSessionResolution
): NextResponse {
  if (response.status === 401 || (!resolution.ok && resolution.status === 401)) {
    clearCloudSessionCookies(response);
  } else if (resolution.ok) {
    if (resolution.refreshed) setCloudSessionCookies(response, resolution.session);
  }
  return response;
}

export function clearCloudSessionCookies(response: NextResponse): void {
  const common = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const, path: "/", maxAge: 0 };
  response.cookies.set(ACCESS_COOKIE, "", common);
  response.cookies.set(REFRESH_COOKIE, "", common);
  response.cookies.set(EXPIRY_COOKIE, "", common);
}

export async function resolveCloudSession(request: Request): Promise<CloudSessionResolution> {
  const config = getSupabaseServerConfig();
  if (!config) return { ok: false, status: 503, error: "Cloud Sync is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY." };
  const existing = readCloudSessionCookies(request);
  if (!existing.accessToken || !existing.refreshToken) return { ok: false, status: 401, error: "Sign in to Cloud Sync first." };
  if (existing.expiresAt > Date.now() + 45_000) {
    return { ok: true, refreshed: false, session: { ...existing, email: "" } };
  }
  try {
    const response = await fetch(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST", headers: { apikey: config.anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: existing.refreshToken }), cache: "no-store", signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) {
      // Supabase Auth reports an invalid/expired refresh token as 400/401.
      // Rate limiting and upstream 5xx are transient and must not destroy a valid local session.
      if (response.status === 400 || response.status === 401) {
        return { ok: false, status: 401, error: "Cloud session expired. Sign in again." };
      }
      if (response.status === 429 || response.status >= 500) {
        return { ok: false, status: 503, error: "Cloud authentication service is temporarily unavailable. Try again." };
      }
      return { ok: false, status: 502, error: "Cloud authentication could not be completed." };
    }
    const data = await response.json() as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; user?: { email?: unknown } };
    if (!isNonEmptyToken(data.access_token) || !isNonEmptyToken(data.refresh_token)) {
      // A malformed 2xx response is an upstream failure, not proof that the
      // user's refresh token is invalid. Preserve the existing cookies.
      return { ok: false, status: 502, error: "Cloud authentication returned an invalid session response. Try again." };
    }
    return { ok: true, refreshed: true, session: {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: sessionExpiry(data.expires_in),
      email: typeof data.user?.email === "string" ? data.user.email : ""
    } };
  } catch {
    return { ok: false, status: 502, error: "Cloud authentication service is unavailable." };
  }
}
