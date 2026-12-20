# STICKFORGE AI — Architecture v2.1.0

## 1. System boundaries

```text
Browser / Next.js client
  ├─ React Studio and editors
  ├─ localStorage autosave + .stickforge file import/export
  ├─ Groq planning/review and OpenRouter media requests via same-origin API routes
  ├─ skeletal rig / IK / combat / scene QA
  ├─ Canvas 2D preview, onion skin, smear and VFX
  ├─ Web Audio procedural SFX + session-imported music/dialogue
  ├─ GIF Web Worker
  └─ MediaRecorder WebM / conditional MP4 export

Vercel / Next.js Node routes
  ├─ /api/health
  ├─ /api/generate
  ├─ /api/review-scene
  ├─ /api/regenerate-scene
  ├─ /api/regenerate-beat
  ├─ /api/media/image, vision, video, sound
  └─ /api/cloud/* (optional Supabase auth/project proxy)

External services (optional)
  ├─ Groq Chat Completions: story/choreography planning and structured review
  ├─ OpenRouter Gemini: image generation/editing and rendered-frame Vision QA
  ├─ Runway: asynchronous video-generation tasks
  ├─ ElevenLabs: Foley and generated sound effects
  └─ Supabase Auth + PostgREST + RLS: optional project metadata/payload sync
```

The browser owns animation frame rendering and full-film export. Vercel hosts the app and bounded API proxy calls; no full film render runs inside Vercel Functions.

## 2. AI generation, review and regeneration

### Initial generation

`POST /api/generate` validates JSON content type, request size and the shared access code, validates the request/model, calls Groq with strict Structured Outputs, validates the model result with Zod, normalizes scene/beat timing and returns an editable storyboard.

One generation completion uses a multi-role prompt. It is not a collection of independent autonomous agents. The output contains an actor and opposing target, action/movement/reaction/contact/impact, explicit `combatStyle`, supported VFX/SFX enums, and 13-channel numeric poses for both fighters.

### Review

`POST /api/review-scene` runs four concurrent Groq calls:
1. Staging and continuity.
2. Combat choreography.
3. Timing and pose readability.
4. Camera and visual direction.

Each result is Zod-validated. Partial pass success is retained; issues are merged by beat/category/problem, with the highest severity preserved. The response includes completed pass count and reviewer IDs.

`lib/scene-quality.ts` runs deterministic checks over storyboard data (timing, physical contact, action/reaction, continuity, variety, VFX/audio metadata). Separately, `/api/media/vision` sends selected rendered frames to OpenRouter Vision QA; it does not perform continuous full-video temporal tracking or waveform analysis.

### Shot regeneration

`POST /api/regenerate-beat` receives full scene context, selected beat, adjacent beats and an instruction. It validates the returned beat, requires an opposing target for attack/clash, then preserves selected beat ID and exact start/end frame window. Scene regeneration remains available separately.

## 3. Animation pipeline

```text
Groq storyboard JSON
  → Zod validation + timeline normalization
  → actorPose / targetPose + combatStyle normalization
  → six-phase Motion 2.0 compiler: anticipation / wind-up / drive / contact / follow-through / recovery
  → physical hitbox-to-hurtbox fit + target brace/contact/recoil ordering
  → per-character RigKeyframe[]
  → frame evaluation + easing
  → rig geometry / two-bone IK / foot pins / proportions
  → combat hit/hurt diagnostic geometry and contact estimation
  → Canvas character render + onion skin + smear + procedural VFX
  → browser preview or full-film export canvas
```

Rig data includes root X/Y, root/head/torso rotation and bilateral upper arm, forearm, thigh and shin angles. Keyframes add ID, actor, frame, easing, label and optional foot anchors. The current rig is a line-segment 2D skeleton.

Animation utilities include Bezier trajectory presets, walk/run keyframe cycles, pose/combo presets, onion skin and smear overlays. These are deterministic 2D tools, not neural motion synthesis.

## 4. Combat system

Beat metadata separates action type, actor, target actor, combatStyle (eight archetypes), reaction, trajectory, contact ratio, impact, VFX and sound. Successful attacks produce target reaction poses unless marked as misses. Procedural fallback reactions prevent neutral target poses from leaving the defender static.

Hitbox/hurtbox UI currently uses editable circular diagnostic volumes and an overlay. Motion 2.0 uses `detectCombatContact()` as the actual physical overlap predicate while fitting melee strike poses. The target is braced on the same frame as attacker contact; reaction starts on the following frame. Scene QA checks compiled overlap and meaningful limb/root travel. There is no complete rigid-body solver, polygon/capsule editing, world collision solver or full-body dynamics.

VFX cues are rendered as Canvas primitives: speed trail, afterimage, impact burst, block sparks, shockwave, dust, energy aura and slash trail. Each supported cue is covered by a Canvas-mock regression test.

## 5. Audio system

`lib/audio-cues.ts` turns scene-local SFX cues into absolute film-frame events. `lib/audio-engine.ts` synthesizes procedural SFX with Web Audio. The complete SFX event list is scheduled once against the full-film audio clock (not re-scheduled in every frame iteration).

Audio Timeline supports one imported music track and one dialogue track for the current browser session. Each has independent volume; SFX uses a separate gain bus. Music/dialogue are mixed during full-film export but remain in component memory and are not serialized into `.stickforge` project files. Re-import after reload.

## 6. Video and sprite-sheet export

- Full-film export iterates scenes in order, renders 960×540 logical content into a 1920×1080 backing canvas and targets 24 FPS.
- WebM uses browser MediaRecorder. MP4 is offered only if the browser supports a known MP4 MediaRecorder MIME type. Actual codecs, pacing and playback must be browser-tested.
- GIF uses `workers/gif-encoder.worker.ts`, output 480×270 at 12 FPS, silent and maximum 10 seconds.
- Browser tab must remain visible for video export. Long render jobs are not persisted or resumable.
- SpriteSheetEditor imports raster sheets, slices a configurable grid and exports each cell as PNG. It does not generate artwork.

## 7. Project storage and cloud sync

### Local project

`lib/project-storage.ts` validates, migrates, bounds and recovers localStorage data. `lib/project-file.ts` imports/exports versioned `.stickforge` JSON; `lib/scene-tools.ts` handles scene duplicate/reorder/delete with new IDs and duration recalculation.

### Supabase Cloud Sync (optional)

Cloud UI is in `components/cloud-sync-panel.tsx`. Server API proxies:
- `POST /api/cloud/auth`: email/password sign-in/sign-up/logout.
- `GET /api/cloud/status`: config and cookie-session status.
- `GET/POST/DELETE /api/cloud/projects`: list/save/delete.
- `GET /api/cloud/projects/[id]`: fetch one project payload.

`lib/supabase-server.ts` validates HTTPS config, stores access/refresh/expiry in HttpOnly SameSite Strict cookies (Secure in production), refreshes near expiry and rejects cross-origin mutation requests. Supabase REST is called with the signed-in user's access token, not service-role key. `supabase/schema.sql` creates table and RLS policies requiring `auth.uid() = user_id` for CRUD.

Cloud Sync requires owner-supplied `SUPABASE_URL`, `SUPABASE_ANON_KEY`, SQL schema setup and Auth configuration. Contract tests pass but no live Supabase environment has been tested. External audio files are not included in cloud project payloads.

See `docs/SUPABASE_CLOUD_SYNC.md`.

## 8. Security and deploy

- Groq key server only.
- Production AI routes require a non-placeholder shared `STICKFORGE_ACCESS_CODE`.
- Shared code is a deployment gate only, not full user auth/rate limiting.
- Bounded request bodies, strict model allowlist, Zod, sanitized provider errors and upstream timeout are enforced.
- Groq AI routes use Node runtime, 45s upstream timeout and `maxDuration=60`.
- Cloud uses same-origin checks, HttpOnly cookies, user-token PostgREST calls and RLS.
- GitHub Actions runs install, tests, full typecheck and build when dependencies can install.

## 9. Verification status

- `npm test`: 29 deterministic regression suites pass. The source syntax scan covers 58 TypeScript/TSX modules plus one declaration file; `tsc -p tsconfig.core-audit.json --pretty false` passes.
- Source syntax scan: 58 TS/TSX modules and one declaration file, zero syntax diagnostics.
- `npx tsc -p tsconfig.core-audit.json --pretty false`: strict isolated core check passes.
- npm registry timeout prevented lockfile generation and dependency installation. Full Next.js typecheck/build, browser QA, live Groq, live Supabase and live Vercel deployment are unverified.
- Do not label the release production-verified until `docs/RELEASE_CHECKLIST.md` is completed.


## Sprite sheet slicing

`lib/sprite-sheet.ts` calculates pixel-exact row-major cell rectangles. Grid remainder pixels are distributed by integer boundaries so every source pixel belongs to exactly one cell. The UI caps the grid at 256 cells and rejects malformed dimensions and out-of-range selections.


## Camera-space composition QA (v2.1.2)

Scene QA samples compiled rig geometry at scene start, midpoint, end and authored contact frames, projects both fighters through the same camera transform as the Canvas renderer, and warns when both remain undersized across most sampled frames. This is deterministic geometry QA, not a substitute for rendered-frame Vision QA or human animation review.


## Frame-accurate project persistence and scene cloning (v2.1.3)

Project duration is derived from the sum of scene frame counts at 24 FPS; a valid edit may therefore end on a fractional-second boundary. Persistence and `.stickforge` serialization accept any positive total frame count up to the 60-second cap. This is separate from AI generation, whose API contract remains an integer duration from 8 to 60 seconds; the client normalizes a project duration when starting a new generation and reports the adjustment.

Scene duplication deep-clones the full scene payload before assigning new scene, beat and rig-keyframe IDs. It preserves the source duration and frame coordinates, including camera keys, so editing the copy cannot mutate nested data in the original scene.


## Bounded upstream Foley streaming (v2.1.3)

`lib/bounded-response.ts` consumes provider response bodies incrementally, treats Content-Length as an early hint rather than a trusted limit, counts actual streamed bytes, and cancels as soon as the 3 MiB ElevenLabs output cap is crossed. This prevents an oversized upstream body from being fully buffered before validation.
