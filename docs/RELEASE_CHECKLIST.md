# v1.1.4 Release Checklist

## Dependency and local build
- [ ] Run `npm install --no-audit --no-fund` on a machine with npm registry access.
- [ ] Commit the generated `package-lock.json`.
- [ ] Confirm Node.js `22.x` is selected by `package.json` and Vercel Project Settings.
- [ ] Confirm Vercel Root Directory is `.` and `vercel.json` is included in the repository.
- [ ] Run `npm test`.
- [ ] Run full `npm run typecheck` with installed Next/React/Zod types.
- [ ] Run `npm run build`; confirm the prebuild line reports actual Node `v22.*` and expected `22.x`.
- [ ] Confirm GitHub Actions CI is green.

## Vercel Preview — core AI
- [ ] Set `GROQ_API_KEY` server-side.
- [ ] Set `GROQ_MODEL` to an allowlisted structured-output model.
- [ ] Set high-entropy `STICKFORGE_ACCESS_CODE` (32+ random characters recommended).
- [ ] Confirm `/api/health` returns no secret values.
- [ ] Confirm AI routes reject missing/wrong access code and accept the correct code.
- [ ] Run live generation and verify actor/target pose snapshots and exact scene duration.
- [ ] Run three-pass scene review; verify `passesCompleted` and merged issues.
- [ ] Regenerate one beat; verify ID and start/end frame are preserved.

## Vercel Preview — optional Supabase Cloud Sync
- [ ] Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` only if enabling Cloud Sync.
- [ ] Run `supabase/schema.sql`.
- [ ] Enable Supabase email/password provider and set allowed site URLs.
- [ ] Sign up, confirm email if required and sign in.
- [ ] Test create/list/load/update/delete.
- [ ] Use two users to confirm RLS prevents cross-user access.
- [ ] Confirm no service-role key is configured or exposed.
- [ ] Exercise a near-expiry session and verify rotated HttpOnly cookies are saved even when a later project operation fails; verify a 401 clears stale cookies.

## Browser QA (current Chrome and Edge)
- [ ] Open demo project; scrub, play, pause and select scenes.
- [ ] Test onion skin, smear, Bezier path, walk/run cycle and proportion controls.
- [ ] Manipulate rig joints; verify IK, foot pins, Undo/Redo and keyframe group operations.
- [ ] Edit hit/hurt radii, inspect contact, insert a combo and verify target reactions.
- [ ] Run engine QA, AI review and single-shot regeneration.
- [ ] Import sprite sheets under 12 MiB and 32 MP; test non-divisible dimensions (for example 10×7 split 2×3), grid resizing, last-cell selection and PNG download.
- [ ] Import music/dialogue and verify volumes and audio sync.
- [ ] Export `.stickforge`, refresh, re-import and compare scene/keyframe counts.
- [ ] Export 10s and 30s WebM; verify playback, duration, 1920×1080 dimensions and audio sync.
- [ ] Test MP4 only when browser reports MP4 MediaRecorder support.
- [ ] Export GIF <=10 seconds; verify frames and animation playback.
- [ ] Keep tab visible during export and confirm errors do not corrupt project data.

## Production launch
- [ ] Deploy only the commit that passed Preview QA.
- [ ] Re-check environment variables in Production scope.
- [ ] Smoke-test homepage, health, generation, AI review, shot regeneration and project import/export.
- [ ] Keep prior stable deployment for rollback.

## Current caveat
The authoring environment could not access npm registry; no package lock or dependency-backed full build is claimed. Live Groq, Supabase, browser and Vercel checks require owner-side execution.
