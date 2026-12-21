# STICKFORGE Project File Format

The portable project file uses the `.stickforge` extension. It is JSON with a small versioned envelope around the same validated project payload used by local autosave.

## Envelope

```json
{
  "format": "stickforge-project",
  "schemaVersion": 1,
  "appVersion": "2.5.0",
  "exportedAt": "2026-12-18T00:00:00.000Z",
  "project": {
    "storyboard": {},
    "projectName": "VECTOR vs RAZE",
    "idea": "Original fight brief",
    "durationSeconds": 12,
    "intensity": "extreme",
    "model": "openai/gpt-oss-20b",
    "speed": "fast",
    "characterProportions": {
      "vector": { "headScale": 1, "torsoScale": 1, "armScale": 1, "legScale": 1, "limbScale": 1 },
      "raze": { "headScale": 1, "torsoScale": 1, "armScale": 1, "legScale": 1, "limbScale": 1 }
    },
    "characterLooks": {
      "vector": { "accentColor": "#15C5EF", "faceStyle": "eyes", "handStyle": "open" },
      "raze": { "accentColor": "#FF6847", "faceStyle": "angry", "handStyle": "energy" }
    }
  }
}
```

The abbreviated `storyboard` above is illustrative; a real file contains the complete scenes, beats, AI pose snapshots, optional rig/camera keyframes, per-frame vector/raster drawing cels and per-frame character acting keys, optional environment physics joints, and portable embedded audio assets.

## Rules

- `format` must equal `stickforge-project`.
- `schemaVersion` must equal `1`; unknown future schema versions fail explicitly rather than being guessed.
- `exportedAt` must be a parseable timestamp.
- The `project` payload is validated by `parseSavedProject` before it reaches editor state.
- Portable `.stickforge` import/export is capped at 112 MiB plus 64 KiB envelope overhead. The 5 MiB limit applies to the compact browser localStorage snapshot, not the portable file.
- Scene count, film duration, beat overlap, IDs, rig/camera keyframes, pose bounds, foot-lock coordinates, drawing-cel point counts/bounds and character-look enums use the same validation rules as local autosave.
- File import occurs entirely in the browser; the file is not uploaded to STICKFORGE or Groq.
- The importer also accepts the legacy v0.x local autosave JSON shape for migration.
- Duplicating a scene deep-clones its nested data and preserves the exact source frame count and beat/rig/camera frame positions, including fractional-second scenes.

## Compatibility policy

Increment `schemaVersion` only when the serialized project contract changes incompatibly. Add a migration function and tests before accepting the new version. Keep old v0.x local autosave imports covered by regression tests.


## Frame-accurate duration note (v2.1.3)

`durationSeconds` is normalized from `sum(scene.durationFrames) / 24`. It may be fractional because the timeline is frame-based. Do not reject a project solely because its total frame count is not divisible by 24. The AI generation endpoint is a separate contract and still accepts whole-second values from 8 to 60.

## Hybrid animation and physics data (v2.5.0)

- `characterLooks` is project-level metadata for each built-in character: `accentColor`, `faceStyle` and `handStyle`. Missing or invalid legacy metadata is normalized to the current design defaults.
- `storyboard.scenes[].drawingCels` stores optional frame-specific vector strokes. Each cel belongs to one actor and exact scene-local frame; each stroke stores a bounded tool, color, width and point list. Vector points may include normalized stylus pressure. Tools include freehand, eraser, line, arrow, rectangle, ellipse and sampled cubic Bézier curve.
- `storyboard.scenes[].characterStyleKeyframes` stores optional frame-specific face and hand acting keys. Keys are actor-specific; the latest key at or before the evaluated frame is held until replaced.
- The schema remains `1` because these fields are additive and optional. Existing v1/v0.x projects remain importable.


### Drawing, audio and environment physics additions (v2.5.0)

- `storyboard.scenes[].drawingCels[].rasterLayers` is an optional bounded array of actor-specific transparent PNG paint layers. Each layer stores a unique ID, display name, visibility, opacity and optional PNG data URL; legacy `rasterDataUrl` cels remain readable. `rasterCleared` explicitly terminates a held raster exposure.
- Vector `points[].pressure` stores normalized stylus pressure. Mouse input uses a stable fallback value. Compatible vector stroke structures interpolate position and pressure; raster layer exposures use deterministic cross-fades rather than pixel-level morphing.
- `storyboard.scenes[].environmentJoints` optionally stores up to 24 validated distance, spring, revolute or weld constraints connecting two environment props. Joint references must resolve to props in the same scene. Local anchors are bounded to ±700 units and rest/min/max distances to 1600 units so joints can connect props across the full legal environment coordinate range.
- Portable project audio tracks contain bounded base64 payloads. Browser autosave keeps audio bytes in IndexedDB and metadata in local project storage; `.stickforge` exports carry the binary data for transfer.
- Environment fracture debris is derived deterministically from beat events during rendering and is not serialized as separate authored props.
- All fields remain additive to schema version 1. Older projects omit these fields and migrate to safe defaults.
