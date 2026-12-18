"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Cloud, Download, LogIn, LogOut, RefreshCw, Save, Trash2, UserPlus } from "lucide-react";
import type { SavedProject } from "@/lib/project-storage";

type CloudProject = { id: string; name: string; updated_at: string };

interface CloudSyncPanelProps {
  project: SavedProject;
  onLoad: (project: SavedProject) => void;
}

export function CloudSyncPanel({ project, onLoad }: CloudSyncPanelProps) {
  const [configured, setConfigured] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [projects, setProjects] = useState<CloudProject[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const cloudFetch = useCallback(async (url: string, init?: RequestInit) => {
    const response = await fetch(url, { ...init, headers: { ...(init?.headers ?? {}), ...(init?.body ? { "Content-Type": "application/json" } : {}) }, cache: "no-store" });
    const data = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) {
      if (response.status === 401) {
        setSignedIn(false);
        setProjects([]);
        setSelectedId(null);
      }
      throw new Error(typeof data.error === "string" ? data.error : "Cloud request failed.");
    }
    return data;
  }, []);

  const refreshProjects = useCallback(async () => {
    const data = await cloudFetch("/api/cloud/projects");
    const rows = Array.isArray(data.projects) ? data.projects as CloudProject[] : [];
    setProjects(rows);
    setSignedIn(true);
  }, [cloudFetch]);

  useEffect(() => {
    let active = true;
    void cloudFetch("/api/cloud/status").then(async (data) => {
      if (!active) return;
      setConfigured(Boolean(data.configured));
      if (data.signedIn) {
        try { await refreshProjects(); } catch { if (active) setSignedIn(false); }
      }
    }).catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "Cloud status unavailable."); });
    return () => { active = false; };
  }, [cloudFetch, refreshProjects]);

  const submitAuth = async () => {
    setBusy(true); setError(""); setMessage("");
    try {
      const data = await cloudFetch("/api/cloud/auth", { method: "POST", body: JSON.stringify({ action: mode, email, password }) });
      if (data.confirmationRequired) {
        setMessage(typeof data.message === "string" ? data.message : "Confirm your email, then sign in.");
      } else {
        setSignedIn(true);
        setMessage(`Signed in as ${String(data.email ?? email)}.`);
        setPassword("");
        await refreshProjects();
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Cloud authentication failed."); }
    finally { setBusy(false); }
  };

  const saveProject = async (asNew = false) => {
    setBusy(true); setError(""); setMessage("");
    try {
      const id = !asNew && selectedId ? selectedId : globalThis.crypto.randomUUID();
      await cloudFetch("/api/cloud/projects", { method: "POST", body: JSON.stringify({ id, project }) });
      setSelectedId(id);
      setMessage("Project synced to your private cloud library.");
      await refreshProjects();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Cloud save failed."); }
    finally { setBusy(false); }
  };

  const loadProject = async (item: CloudProject) => {
    setBusy(true); setError("");
    try {
      const data = await cloudFetch(`/api/cloud/projects/${encodeURIComponent(item.id)}`);
      onLoad(data.project as SavedProject);
      setSelectedId(item.id);
      setMessage(`Loaded ${item.name}.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Cloud project load failed."); }
    finally { setBusy(false); }
  };

  const deleteProject = async (id: string) => {
    setBusy(true); setError("");
    try {
      await cloudFetch(`/api/cloud/projects?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      setProjects((current) => current.filter((item) => item.id !== id));
      if (selectedId === id) setSelectedId(null);
      setMessage("Cloud project deleted.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Cloud delete failed."); }
    finally { setBusy(false); }
  };

  const signOut = async () => {
    setBusy(true);
    try { await cloudFetch("/api/cloud/auth", { method: "POST", body: JSON.stringify({ action: "logout" }) }); }
    catch { /* The server still clears local cookies where possible. */ }
    setSignedIn(false); setProjects([]); setSelectedId(null); setPassword(""); setBusy(false); setMessage("Signed out.");
  };

  const projectSize = useMemo(() => new TextEncoder().encode(JSON.stringify(project)).byteLength, [project]);

  return (
    <section className="tool-section cloud-sync-tool">
      <div className="panel-title-row"><div><div className="eyebrow">PRIVATE PROJECT STORAGE</div><h2>Cloud sync</h2></div><Cloud size={18}/></div>
      {!configured ? <div className="notice-box"><Cloud size={16}/><p>Cloud Sync is optional. Add SUPABASE_URL and SUPABASE_ANON_KEY to the server, then run supabase/schema.sql in the Supabase SQL Editor.</p></div> : null}
      {error ? <div className="alert error-alert">{error}</div> : null}
      {message ? <div className="alert success-alert">{message}</div> : null}
      {configured && !signedIn ? <div className="cloud-auth-card">
        <div className="field-label">{mode === "sign-in" ? "SIGN IN TO CLOUD" : "CREATE CLOUD ACCOUNT"}</div>
        <label className="field-group"><span className="field-label">EMAIL</span><input className="text-field" type="email" autoComplete="email" value={email} maxLength={254} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com"/></label>
        <label className="field-group"><span className="field-label">PASSWORD</span><input className="text-field" type="password" autoComplete={mode === "sign-in" ? "current-password" : "new-password"} value={password} maxLength={128} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters"/></label>
        <button className="rig-action primary" disabled={busy || !email.trim() || password.length < 8} onClick={() => void submitAuth()}>{busy ? <RefreshCw size={13} className="spin"/> : mode === "sign-in" ? <LogIn size={13}/> : <UserPlus size={13}/>} {mode === "sign-in" ? "Sign in" : "Create account"}</button>
        <button className="text-action" onClick={() => setMode((current) => current === "sign-in" ? "sign-up" : "sign-in")}>{mode === "sign-in" ? "Need an account? Sign up" : "Already registered? Sign in"}</button>
      </div> : null}
      {configured && signedIn ? <>
        <div className="cloud-account-row"><span><Cloud size={14}/> Signed in · private RLS storage</span><button className="text-action" onClick={() => void signOut()} disabled={busy}><LogOut size={13}/> Sign out</button></div>
        <div className="cloud-current-card">
          <div><strong>{project.projectName}</strong><small>{project.storyboard.scenes.length} scenes · {(project.durationSeconds ?? 0)}s · {(projectSize / 1024).toFixed(1)} KiB</small></div>
          <button className="rig-action primary" onClick={() => void saveProject(false)} disabled={busy || projectSize > 4 * 1024 * 1024}><Save size={13}/> {busy ? "Syncing…" : selectedId ? "Update cloud copy" : "Save to cloud"}</button>
          <button className="rig-action" onClick={() => void saveProject(true)} disabled={busy || projectSize > 4 * 1024 * 1024}><Save size={13}/> Save as new cloud copy</button>
        </div>
        {projectSize > 4 * 1024 * 1024 ? <p className="panel-description">This project exceeds the 4 MiB cloud-sync limit. Export a local .stickforge file or reduce embedded project data.</p> : null}
        <div className="subsection-heading"><strong>YOUR CLOUD PROJECTS</strong><button className="text-action" disabled={busy} onClick={() => void refreshProjects()}><RefreshCw size={12}/> Refresh</button></div>
        <div className="cloud-project-list">
          {projects.length ? projects.map((item) => <div className={`cloud-project-row ${selectedId === item.id ? "selected" : ""}`} key={item.id}>
            <button className="cloud-project-load" disabled={busy} onClick={() => void loadProject(item)}><strong>{item.name}</strong><small>{new Date(item.updated_at).toLocaleString()} · Cloud project</small></button>
            <button className="icon-button danger" aria-label={`Delete ${item.name}`} disabled={busy} onClick={() => void deleteProject(item.id)}><Trash2 size={13}/></button>
          </div>) : <p className="empty-hint">No cloud projects yet.</p>}
        </div>
      </> : null}
      <p className="panel-description">Cloud Sync uses Supabase Auth with HttpOnly session cookies and row-level security. Local autosave remains available when Cloud Sync is not configured.</p>
    </section>
  );
}
