# STICKFORGE Project File Format

The portable project file uses the `.stickforge` extension. It is JSON with a small versioned envelope around the same validated project payload used by local autosave.

## Envelope

```json
{
  "format": "stickforge-project",
  "schemaVersion": 1,
  "appVersion": "2.1.0",
  "exportedAt": "2026-12-18T00:00:00.000Z",
  "project": {
    "storyboard": {},
    "projectName": "VECTOR vs RAZE",
    "idea": "Original fight brief",
    "durationSeconds": 12,
    "intensity": "extreme",
    "model": "openai/gpt-oss-20b",
    "speed": "fast"
  }
}
```

The abbreviated `storyboard` above is illustrative; a real file contains the complete scenes, beats, AI pose snapshots and optional rig keyframes.

## Rules

- `format` must equal `stickforge-project`.
- `schemaVersion` must equal `1`; unknown future schema versions fail explicitly rather than being guessed.
- `exportedAt` must be a parseable timestamp.
- The `project` payload is validated by `parseSavedProject` before it reaches editor state.
- Maximum import size is approximately 5 MiB plus envelope overhead.
- Scene count, film duration, beat overlap, IDs, rig keyframes, pose bounds and foot-lock coordinates use the same validation rules as local autosave.
- File import occurs entirely in the browser; the file is not uploaded to STICKFORGE or Groq.
- The importer also accepts the legacy v0.x local autosave JSON shape for migration.
- Duplicating a scene deep-clones its nested data and preserves the exact source frame count and beat/rig/camera frame positions, including fractional-second scenes.

## Compatibility policy

Increment `schemaVersion` only when the serialized project contract changes incompatibly. Add a migration function and tests before accepting the new version. Keep old v0.x local autosave imports covered by regression tests.


## Frame-accurate duration note (v2.1.3)

`durationSeconds` is normalized from `sum(scene.durationFrames) / 24`. It may be fractional because the timeline is frame-based. Do not reject a project solely because its total frame count is not divisible by 24. The AI generation endpoint is a separate contract and still accepts whole-second values from 8 to 60.
