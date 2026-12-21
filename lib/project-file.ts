import {
  MAX_PROJECT_JSON_BYTES,
  parseSavedProject,
  type SavedProject
} from "@/lib/project-storage";

export const PROJECT_FILE_FORMAT = "stickforge-project" as const;
export const PROJECT_FILE_SCHEMA_VERSION = 1;
export const MAX_PROJECT_FILE_PAYLOAD_BYTES = 112 * 1024 * 1024;
export const MAX_PROJECT_FILE_BYTES = MAX_PROJECT_FILE_PAYLOAD_BYTES + 64 * 1024;

export interface ProjectFileEnvelope {
  format: typeof PROJECT_FILE_FORMAT;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  project: SavedProject;
}

export type ProjectFileParseResult =
  | { ok: true; project: SavedProject; schemaVersion: number; legacy: boolean }
  | { ok: false; error: string };

function utf8Size(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

export function serializeProjectFile(project: SavedProject, appVersion = "2.5.0", exportedAt = new Date().toISOString()): string | null {
  const normalized = parseSavedProject(JSON.stringify(project), MAX_PROJECT_FILE_PAYLOAD_BYTES);
  if (!normalized || !Number.isFinite(Date.parse(exportedAt))) return null;

  const envelope: ProjectFileEnvelope = {
    format: PROJECT_FILE_FORMAT,
    schemaVersion: PROJECT_FILE_SCHEMA_VERSION,
    appVersion: appVersion.slice(0, 32),
    exportedAt,
    project: normalized
  };
  const serialized = JSON.stringify(envelope, null, 2);
  return utf8Size(serialized) <= MAX_PROJECT_FILE_BYTES ? serialized : null;
}

export function parseProjectFile(raw: string): ProjectFileParseResult {
  if (raw.length > MAX_PROJECT_FILE_BYTES || utf8Size(raw) > MAX_PROJECT_FILE_BYTES) {
    return { ok: false, error: "Project file exceeds the 112 MiB import limit." };
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, error: "Project file is not valid JSON." };
  }

  if (typeof decoded !== "object" || decoded === null || Array.isArray(decoded)) {
    return { ok: false, error: "Project file must contain a JSON object." };
  }

  const record = decoded as Record<string, unknown>;
  if (record.format === PROJECT_FILE_FORMAT) {
    if (record.schemaVersion !== PROJECT_FILE_SCHEMA_VERSION) {
      return { ok: false, error: `Unsupported project schema version: ${String(record.schemaVersion)}.` };
    }
    if (typeof record.exportedAt !== "string" || !Number.isFinite(Date.parse(record.exportedAt))) {
      return { ok: false, error: "Project export timestamp is invalid." };
    }
    if (typeof record.project !== "object" || record.project === null || Array.isArray(record.project)) {
      return { ok: false, error: "Project payload is missing or invalid." };
    }
    const projectJson = JSON.stringify(record.project);
    if (typeof projectJson !== "string") return { ok: false, error: "Project payload cannot be decoded." };
    const project = parseSavedProject(projectJson, MAX_PROJECT_FILE_PAYLOAD_BYTES);
    return project
      ? { ok: true, project, schemaVersion: PROJECT_FILE_SCHEMA_VERSION, legacy: false }
      : { ok: false, error: "Project data failed validation. The file may be damaged or incompatible." };
  }

  // Import the old local autosave JSON shape to make v0.1–v0.5 projects portable.
  const legacyProject = parseSavedProject(raw);
  return legacyProject
    ? { ok: true, project: legacyProject, schemaVersion: 0, legacy: true }
    : { ok: false, error: "Unrecognized project format or invalid legacy project data." };
}

export function projectFilename(projectName: string): string {
  const slug = projectName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return `${slug || "stickforge-project"}.stickforge`;
}
