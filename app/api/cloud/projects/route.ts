import { NextResponse } from "next/server";
import { parseSavedProject } from "@/lib/project-storage";
import { getSupabaseServerConfig, isSameOriginRequest, applyCloudSessionCookies, resolveCloudSession } from "@/lib/supabase-server";
import { readBoundedJson } from "@/lib/server-ai";

export const runtime = "nodejs";
export const maxDuration = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_CLOUD_BODY_BYTES = 4 * 1024 * 1024;

export async function GET(request: Request) {
  const auth = await resolveCloudSession(request);
  if (!auth.ok) return applyCloudSessionCookies(NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } }), auth);
  const config = getSupabaseServerConfig()!;
  try {
    const upstream = await fetch(`${config.url}/rest/v1/stickforge_projects?select=id,name,updated_at&order=updated_at.desc&limit=50`, {
      headers: { apikey: config.anonKey, Authorization: `Bearer ${auth.session.accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(12_000)
    });
    const payload = await upstream.json().catch(() => null);
    if (!upstream.ok) return applyCloudSessionCookies(NextResponse.json({ error: "Unable to load cloud projects. Check the Supabase table and RLS policies." }, { status: upstream.status === 401 ? 401 : 502, headers: { "Cache-Control": "no-store" } }), auth);
    return applyCloudSessionCookies(NextResponse.json({ projects: Array.isArray(payload) ? payload : [] }, { headers: { "Cache-Control": "no-store" } }), auth);
  } catch {
    return applyCloudSessionCookies(NextResponse.json({ error: "Cloud project service is unavailable." }, { status: 502, headers: { "Cache-Control": "no-store" } }), auth);
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Cross-origin cloud requests are not allowed." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const auth = await resolveCloudSession(request);
  if (!auth.ok) return applyCloudSessionCookies(NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } }), auth);
  const body = await readBoundedJson(request, MAX_CLOUD_BODY_BYTES);
  if (!body.ok) return applyCloudSessionCookies(NextResponse.json({ error: body.error }, { status: body.status, headers: { "Cache-Control": "no-store" } }), auth);
  if (typeof body.value !== "object" || body.value === null || Array.isArray(body.value)) return applyCloudSessionCookies(NextResponse.json({ error: "Invalid cloud project payload." }, { status: 400, headers: { "Cache-Control": "no-store" } }), auth);
  const record = body.value as Record<string, unknown>;
  const id = typeof record.id === "string" && UUID.test(record.id) ? record.id : "";
  if (!id) return applyCloudSessionCookies(NextResponse.json({ error: "Project ID must be a valid UUID." }, { status: 400, headers: { "Cache-Control": "no-store" } }), auth);
  const serializedProject = JSON.stringify(record.project);
  if (typeof serializedProject !== "string") return applyCloudSessionCookies(NextResponse.json({ error: "Project payload is missing or cannot be serialized." }, { status: 400, headers: { "Cache-Control": "no-store" } }), auth);
  const project = parseSavedProject(serializedProject);
  if (!project) return applyCloudSessionCookies(NextResponse.json({ error: "Project failed validation or exceeds the cloud sync size limit." }, { status: 400, headers: { "Cache-Control": "no-store" } }), auth);
  const config = getSupabaseServerConfig()!;
  try {
    const upstream = await fetch(`${config.url}/rest/v1/stickforge_projects?on_conflict=id`, {
      method: "POST", headers: { apikey: config.anonKey, Authorization: `Bearer ${auth.session.accessToken}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({ id, name: project.projectName, payload: project, updated_at: new Date().toISOString() }), cache: "no-store", signal: AbortSignal.timeout(15_000)
    });
    if (!upstream.ok) return applyCloudSessionCookies(NextResponse.json({ error: "Cloud save failed. Check the Supabase schema and RLS policies." }, { status: upstream.status === 401 ? 401 : 502, headers: { "Cache-Control": "no-store" } }), auth);
    return applyCloudSessionCookies(NextResponse.json({ ok: true, id }, { headers: { "Cache-Control": "no-store" } }), auth);
  } catch {
    return applyCloudSessionCookies(NextResponse.json({ error: "Cloud save service is unavailable." }, { status: 502, headers: { "Cache-Control": "no-store" } }), auth);
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Cross-origin cloud requests are not allowed." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Project ID is invalid." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  const auth = await resolveCloudSession(request);
  if (!auth.ok) return applyCloudSessionCookies(NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } }), auth);
  const config = getSupabaseServerConfig()!;
  try {
    const upstream = await fetch(`${config.url}/rest/v1/stickforge_projects?id=eq.${id}`, { method: "DELETE", headers: { apikey: config.anonKey, Authorization: `Bearer ${auth.session.accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(12_000) });
    if (!upstream.ok) return applyCloudSessionCookies(NextResponse.json({ error: "Cloud delete failed. Check the Supabase RLS policies." }, { status: upstream.status === 401 ? 401 : 502, headers: { "Cache-Control": "no-store" } }), auth);
    return applyCloudSessionCookies(NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } }), auth);
  } catch {
    return applyCloudSessionCookies(NextResponse.json({ error: "Cloud delete service is unavailable." }, { status: 502, headers: { "Cache-Control": "no-store" } }), auth);
  }
}
