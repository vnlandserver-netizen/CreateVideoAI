import { NextResponse } from "next/server";
import { parseSavedProject } from "@/lib/project-storage";
import { getSupabaseServerConfig, applyCloudSessionCookies, resolveCloudSession } from "@/lib/supabase-server";

export const runtime = "nodejs";
export const maxDuration = 15;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Project ID is invalid." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  const auth = await resolveCloudSession(request);
  if (!auth.ok) return applyCloudSessionCookies(NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } }), auth);
  const config = getSupabaseServerConfig()!;
  try {
    const upstream = await fetch(`${config.url}/rest/v1/stickforge_projects?id=eq.${id}&select=id,name,updated_at,payload&limit=1`, {
      headers: { apikey: config.anonKey, Authorization: `Bearer ${auth.session.accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(12_000)
    });
    const rows = await upstream.json().catch(() => null);
    if (!upstream.ok) return applyCloudSessionCookies(NextResponse.json({ error: "Unable to load this cloud project." }, { status: upstream.status === 401 ? 401 : 502, headers: { "Cache-Control": "no-store" } }), auth);
    if (!Array.isArray(rows) || !rows[0]) return applyCloudSessionCookies(NextResponse.json({ error: "Cloud project not found." }, { status: 404, headers: { "Cache-Control": "no-store" } }), auth);
    const serializedProject = JSON.stringify(rows[0].payload);
    if (typeof serializedProject !== "string") return applyCloudSessionCookies(NextResponse.json({ error: "Cloud project payload is missing or invalid." }, { status: 422, headers: { "Cache-Control": "no-store" } }), auth);
    const project = parseSavedProject(serializedProject);
    if (!project) return applyCloudSessionCookies(NextResponse.json({ error: "Cloud project payload failed validation." }, { status: 422, headers: { "Cache-Control": "no-store" } }), auth);
    return applyCloudSessionCookies(NextResponse.json({ id, project }, { headers: { "Cache-Control": "no-store" } }), auth);
  } catch {
    return applyCloudSessionCookies(NextResponse.json({ error: "Cloud project service is unavailable." }, { status: 502, headers: { "Cache-Control": "no-store" } }), auth);
  }
}
