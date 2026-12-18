import { NextResponse } from "next/server";
import { getSupabaseServerConfig, readCloudSessionCookies } from "@/lib/supabase-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const configured = Boolean(getSupabaseServerConfig());
  const session = readCloudSessionCookies(request);
  return NextResponse.json({ configured, signedIn: configured && Boolean(session.accessToken && session.refreshToken) }, { headers: { "Cache-Control": "no-store" } });
}
