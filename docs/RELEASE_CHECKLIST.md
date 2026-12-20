# v2.1.3 Release Checklist

## Project persistence and scene operations
- [ ] Delete a scene whose remaining storyboard total is not a whole number of seconds; refresh and confirm every remaining frame is restored.
- [ ] Export and re-import a fractional-second `.stickforge` project and confirm duration/timelines are unchanged.
- [ ] Duplicate a scene, edit its rig pose, foot locks, VFX, camera and environment props; confirm the source scene remains unchanged.
- [ ] Confirm duplicated scene duration and camera/beat/keyframe positions match the original frame timeline.

## Dependency and local build
- [ ] Run `npm install --no-audit --no-fund` on a machine with npm registry access.
- [ ] Commit the generated `package-lock.json`.
- [ ] Confirm Node.js `22.x` is selected by `package.json` and Vercel Project Settings.
- [ ] Confirm Vercel Root Directory is `.` and `vercel.json` is included in the repository.
- [ ] Run `npm test`.
- [ ] Run full `npm run typecheck` with installed Next/React/Zod types.
- [ ] Run `npm run build`; confirm the prebuild line reports actual Node `v22.*` and expected `22.x`.
- [ ] Confirm GitHub Actions CI is green.

## Vercel Preview — core AI and Motion 2.1
- [ ] Set `GROQ_API_KEY` server-side.
- [ ] Set `GROQ_MODEL` to an allowlisted structured-output model.
- [ ] Set `OPENROUTER_API_KEY` for Gemini image/edit and rendered-frame Vision QA.
- [ ] Set `RUNWAYML_API_SECRET` only if enabling asynchronous video generation.
- [ ] Set `ELEVENLABS_API_KEY` only if enabling generated Foley/SFX.
- [ ] Set high-entropy `STICKFORGE_ACCESS_CODE` (32+ random characters recommended).
- [ ] Confirm `/api/health` returns no secret values.
- [ ] Confirm AI routes reject missing/wrong access code and accept the correct code.
- [ ] Run live generation and verify actor/target pose snapshots and exact scene duration.
- [ ] Run four-pass scene review; verify `passesCompleted` and merged issues.
- [ ] Regenerate one beat; verify ID and start/end frame are preserved.
- [ ] Generate one example for each of the eight combat styles.
- [ ] Generate a short ElevenLabs Foley clip and confirm the audio is returned; verify oversized/malformed upstream bodies fail cleanly without exhausting function memory.
- [ ] Scrub successful melee attacks: the attacker hitbox overlaps a target hurtbox on contact; target brace holds on that frame and recoil starts afterward.
- [ ] Run Scene QA; fix major contact, low-travel, timing, repeated-action, camera-variety and undersized-composition issues before export.

## Vercel Preview — optional Supabase Cloud Sync
- [ ] Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` only if enabling Cloud Sync.
- [ ] Run `supabase/schema.sql`.
- [ ] Enable Supabase email/password provider and set allowed site URLs.
- [ ] Sign up, confirm email if required and sign in.
- [ ] Test create/list/load/update/delete.
- [ ] Use two users to confirm RLS prevents cross-user access.
- [ ] Confirm no service-role key is configured or exposed.
- [ ] Exercise a near-expiry session and verify rotated HttpOnly cookies are saved even when a later project operation fails; verify a 401 clears stale cookies.

## Browser QA (current Chrome and Edge) — Motion 2.1
- [ ] Open demo project; scrub, play, pause and select scenes.
- [ ] Test onion skin, smear, Bezier path, walk/run cycle and proportion controls.
- [ ] Manipulate rig joints; verify IK, foot pins, Undo/Redo and keyframe group operations.
- [ ] Edit hit/hurt radii, inspect contact, insert a combo and verify target reactions.
- [ ] Generate all eight combat styles and confirm six distinct phases per successful melee action.
- [ ] Run scene QA and verify there are no false contact passes when hand/foot hitboxes miss the target hurtbox.
- [ ] Confirm camera-space composition QA flags consistently undersized fighters in wide shots and accepts readable medium framing.
- [ ] Scrub the exact contact frame: target stays braced on contact and recoil starts afterward.
- [ ] Confirm short scenes retain minimum eight-frame beats without timeline overlap.
- [ ] Run engine QA, AI review, rendered-frame Vision QA and single-shot regeneration.
- [ ] Import sprite sheets under 12 MiB and 32 MP; test non-divisible dimensions (for example 10×7 split 2×3), grid resizing, last-cell selection and PNG download.
- [ ] Import music/dialogue and verify volumes and audio sync.
- [ ] Export `.stickforge`, refresh, re-import and compare scene/keyframe counts.
- [ ] Export 10s and 30s WebM; verify playback, duration, 1920×1080 dimensions and audio sync.
- [ ] Inspect actual decoded frame count/cadence and audio-video drift; `captureStream(24)` is a requested capture rate, not proof of sustained 24 FPS.
- [ ] Test MP4 only when browser reports MP4 MediaRecorder support.
- [ ] Export GIF <=10 seconds; verify frames and animation playback.
- [ ] Keep tab visible during export and confirm errors do not corrupt project data.

## Production launch
- [ ] Deploy only the commit that passed Preview QA.
- [ ] Re-check environment variables in Production scope.
- [ ] Smoke-test homepage, health, generation, AI review, shot regeneration and project import/export.
- [ ] Keep prior stable deployment for rollback.

## Current caveat
The v2.1.3 audit environment could not access npm registry (`EAI_AGAIN`); no package lock or dependency-backed full build is claimed. Live Groq, Supabase, browser and Vercel checks require owner-side execution.
