# STICKFORGE AI — Agent Handover / Operating Context

> **Mandatory handover:** Before changing code, read this file, `README.md`, `TASK.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/PROJECT_FILE_FORMAT.md`, `docs/SUPABASE_CLOUD_SYNC.md`, `docs/RELEASE_CHECKLIST.md` and `docs/VERCEL_DEPLOYMENT.md`. Update all affected docs and tests after implementation.

## 1. Current project state

- **Project:** STICKFORGE AI
- **Current version:** `2.1.3`
- **Status:** v2.1.3 persistence/scene-duplication hotfix; owner-side full Next.js build, browser playback and provider/Vercel verification remain.
- **Previous stable feature milestone:** `1.0.0`
- **Owner workflow:** Windows local development → GitHub → Vercel.
- **Primary language:** Vietnamese for owner-facing communication; English technical identifiers are acceptable.
- **AI providers:** Groq for storyboard/review, OpenRouter Gemini for image/edit and rendered-frame Vision QA, Runway for video generation, ElevenLabs for Foley/SFX; all server-side.
- **Optional persistence provider:** Supabase Cloud Sync.
- **Product:** Original AI-assisted 2D stick-figure animation studio.

**Verification truth:** 29 deterministic regression suites pass, including Cloud Sync token-rotation and stale-session cleanup regressions; source syntax scan reports 58 TS/TSX modules plus one declaration file with no syntax diagnostics; `tsc -p tsconfig.core-audit.json --pretty false` passes strict isolated core typecheck; Node 22 runtime check passes. npm registry DNS returned `EAI_AGAIN`, therefore no real `package-lock.json`, dependency-backed full app typecheck, Next.js production build, browser QA, live Groq, live Supabase or live Vercel deployment has been verified. Never describe these as passed without fresh evidence.

## 1A. v2.1.3 persistence and scene-duplication hotfix

- Project timelines are frame-authoritative and may have fractional-second lengths; valid projects are no longer rejected solely because the total frame count is not divisible by 24.
- Scene deletion now survives local autosave/reload and portable `.stickforge` export/import at exact frame duration.
- Duplicated scenes use a deep clone so nested pose, VFX, combat-zone, foot-lock, motion-curve, camera and environment-prop data cannot mutate the source scene.
- Scene duplication preserves original frame count and timing; it does not stretch a copy to a whole-second duration.
- Project restore validates `combatStyle`, accepts the optional `EnvironmentProp.label` field as optional, and rejects environment interactions whose target prop is missing.
- ElevenLabs Foley responses are read with a bounded streaming helper that cancels upstream reads after 3 MiB instead of buffering the whole response first.
- AI generation accepts only whole seconds 8–60; the client now normalizes edited fractional project length to a valid generation request and explains the adjustment.
- Regression coverage added for delete → autosave → reload, fractional project-file round trip, deep duplicate isolation, optional prop labels, missing prop targets, enum validation and generation duration normalization.
- 29 deterministic test scripts pass; 58 TS/TSX modules plus one declaration pass source syntax scanning; 89 source/script files resolve 119 local imports with zero unresolved paths; strict isolated core typecheck passes. Full Next.js app typecheck/build and live/browser checks remain unverified without installed dependencies and owner-side services.

## 1B. v2.1.2 follow-up

- Composition QA projects both compiled fighters through the renderer camera at scene start, midpoint, end and authored contact frames; it warns when both silhouettes remain undersized across most samples.
- `normalizeCameraKeyframes` names its upper-bound parameter `maxFrame`; callers pass the final valid index (`durationFrames - 1`).
- 29 deterministic suites, 57-module source syntax scan and strict isolated core typecheck pass after this change.
- Full Next.js typecheck/build are still blocked by unavailable npm registry access (`EAI_AGAIN`); no package lock or successful production build may be claimed.
- The supplied WebM predates the v2.1.1 archive and is only an earlier visual sample. Its inspection is documented in `AUDIT_REPORT.md`; it is not current-release browser QA.

## 2. Motion 2.1 current implementation

- Six chronological action phases: anticipation, wind-up, drive, contact, follow-through and recovery.
- Aerial combat style remains distinct from jump trajectory; aerial punch/kick are attacks, air dodge preserves altitude, short air-combo gaps and simultaneous clashes preserve airborne state, and the final aerial beat compiles IK landing recovery.
- Simultaneous-clash recovery is computed independently per actor; outro idle begins one frame after the last event so it cannot overwrite a landing/recovery keyframe.
- Eight authored/inferred combat styles: martial-arts, speedster, aerial, heavy, weapon, energy, tactical and environmental.
- Melee contact fitting uses `detectCombatContact` against the target hurtboxes, not a center-distance approximation.
- The target remains in a brace pose on the exact contact frame; recoil/launch is distributed frame-by-frame from contact through recovery, with a smooth airborne arc and an IK-solved floor landing.
- Guard, idle and recovery poses preserve airborne root height; ground contact is determined from actual foot geometry, not root height alone.
- `RigPose.facing` is optional for legacy compatibility; rig geometry, IK, contact fitting, VFX markers, walk/run cycles and presets resolve orientation from the pose.
- Automatic world-space foot anchors are generated for walk/run/footwork, held fixed (not interpolated), released before takeoff and during non-locomotion impact travel, and preserved when explicitly authored.
- Beat normalization preserves a minimum eight-frame action window and caps dense scenes to a readable number of beats.
- Scene QA checks actual compiled contact overlap, limb/root travel, camera shot variety, repeated beats, continuity and minimum timing.
- New AI generations must provide `combatStyle` in the strict structured-output schema.
- Squash/stretch is stored as optional root-local deformation (`deformX`/`deformY`), applied to all rig geometry and inverse-compensated by arm/leg IK and direct handle editing; legacy missing values mean neutral scale.
- Generated action keyframes can enable overlapping-action interpolation: root leads, torso and limbs lag slightly, head follows latest, while authored endpoint poses remain exact.
- Legacy generated `target landing / recovery` labels infer automatic foot-lock mode; automatic anchors are recomputed after pose changes while explicit manual anchors remain immutable.
- Approach/retreat compiler regressions verify real world-root translation and unchanged grounded altitude; Scene QA rejects saved approach/retreat keys that fail direction/travel checks.
- Long scenes without authored camera keyframes receive a staging/camera warning rather than silently passing on default framing.

## 3. Original idea and product intent

The owner wants a standalone web application that converts a natural-language idea into original stick-figure action animation. The quality target is fast, readable combat: decisive attacks, dodges, counters, varied combos, clear contact, body recoil, environmental staging, strong silhouettes and synchronized effects/sound. The project may learn general animation principles and broad action-animation craft, but must not copy Alan Becker's protected characters, scenes, logos, assets or distinctive protected expression.

This is not merely a prompt generator or an API wrapper:
1. Groq plans story, beat choreography and numeric poses.
2. Local rig/combat systems turn data into editable keyframes and diagnostic collision/contact.
3. Canvas draws characters and procedural VFX; Web Audio generates SFX and mixes optional imported tracks.
4. Browser workers/rendering code export WebM, supported MP4 and short GIF previews.
5. Local project files and optional Supabase Cloud Sync persist projects.

Groq plans story and motion data. OpenRouter handles image generation/editing and Vision QA; Runway handles video-generation jobs; ElevenLabs generates Foley/SFX. The local rig/Canvas path remains the editable native 2D animation renderer.

## 4. Character canon

### VECTOR
- Minimalist black stick figure, slimmer/athletic.
- Cyan V-shaped chest core and cyan accents.
- Speed, precision, dash, dodge, parry and counter-combo identity.

### RAZE
- Minimalist black stick figure, broader/heavier.
- Red-orange chest core and accents.
- Pressure, heavy strikes, destructive attacks and knockback identity.

Do not change character identity or original asset direction without explicit owner approval. Featureless round heads and clean silhouettes are intentional.

## 5. Architecture

- **Framework:** Next.js `16.5.3` App Router, React `19.2.0`, TypeScript.
- **UI:** `components/studio.tsx`, `components/rig-editor.tsx`, `components/animation-preview.tsx`.
- **Audio/Sprite/Cloud UI:** `components/audio-timeline.tsx`, `components/sprite-sheet-editor.tsx`, `components/cloud-sync-panel.tsx`.
- **AI/media routes:** `app/api/generate/route.ts`, `review-scene/route.ts`, `regenerate-beat/route.ts`, `regenerate-scene/route.ts`, plus `app/api/media/{image,vision,video,sound}/route.ts`.
- **Cloud routes:** `app/api/cloud/auth/route.ts`, `status/route.ts`, `projects/route.ts`, `projects/[id]/route.ts`.
- **AI schemas/client:** `lib/ai-scene-schemas.ts`, `lib/server-ai.ts`, `lib/validators.ts`, `lib/groq-config.ts`, `lib/storyboard-normalizer.ts`.
- **Animation:** `lib/rig-engine.ts`, `lib/motion-engine.ts`, `rig-geometry.ts`, `animation-toolkit.ts`, `keyframe-tools.ts`.
- **Combat:** `lib/combat-engine.ts`, `lib/combo-library.ts`, `lib/beat-metadata.ts`.
- **Quality:** `lib/scene-quality.ts`.
- **Audio:** `lib/audio-cues.ts`, `lib/audio-engine.ts`; bounded upstream response reader: `lib/bounded-response.ts`.
- **Projects:** `lib/project-storage.ts`, `project-file.ts`, `scene-tools.ts`.
- **Sprite slicing:** `lib/sprite-sheet.ts`, `components/sprite-sheet-editor.tsx`.
- **Cloud server:** `lib/supabase-server.ts`, `supabase/schema.sql`.
- **GIF worker:** `workers/gif-encoder.worker.ts`, `lib/gif-encoder.ts`, `gif-worker-client.ts`.
- **Tests:** `scripts/*.cjs`; `npm test` runs 29 deterministic suites.
- **Deploy:** `.github/workflows/ci.yml`; Vercel serves Next.js and bounded AI proxy routes. Video export stays in the browser.

## 5. AI behavior and invariants

### Generation
One Groq generation call uses a multi-role director prompt. These are prompt roles, not independent autonomous agents. Each beat returns:
- primary `actor` and `targetActor`;
- `actionType`, `reaction`, `trajectory`, `contactRatio`, `impact`;
- VFX and SFX enum cues;
- `actorPose` and `targetPose`, each with 13 numeric channels: root X/Y, root/head/torso rotations, bilateral upper arms/forearms and thighs/shins.

Flow:
`user brief → authorize → Groq strict JSON → Zod validation → storyboard normalization → AI pose compiler → rig keyframes → Canvas renderer/audio scheduler → browser export`.

Legacy beats without pose snapshots remain importable using deterministic heuristic fallback. An attack with a target must produce a visible target response unless it is a deliberate miss/no-contact.

### Review and regeneration
- `/api/review-scene` runs four concurrent Groq review perspectives: staging/continuity, combat choreography, timing/pose readability, and camera/visual direction. Partial successes are merged; duplicates are deduplicated; highest severity wins.
- `/api/regenerate-beat` regenerates one beat and preserves beat ID and exact frame window; previous/next beat context is included.
- `/api/regenerate-scene` regenerates a whole scene.
- `lib/scene-quality.ts` checks structured scene data deterministically. Rendered-frame Vision QA is a separate OpenRouter route (`/api/media/vision`) and is provider-dependent.

## 6. Security invariants

- `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `RUNWAYML_API_SECRET` and `ELEVENLABS_API_KEY` must remain server-only. Never use `NEXT_PUBLIC_` for provider secrets.
- Image generation/editing uses OpenRouter Image API with `google/gemini-nano-banana-3`; Vision QA uses OpenRouter multimodal chat with `google/gemini-3.6-flash`. The live OpenRouter endpoint metadata for Nano Banana 3 advertises native `background` values (`auto`, `transparent`, `opaque`) and `input_references`; it does not advertise `output_format`. Send `background` only when the selected model is the known Nano Banana 3 default, and never send `output_format`. Image and Vision share `OPENROUTER_API_KEY`; no OpenAI API key is required.
- Production AI routes fail closed without a valid non-placeholder `STICKFORGE_ACCESS_CODE`.
- Access code is a simple shared deployment gate, not production multi-user auth, durable rate limiting or quotas.
- Groq requests have bounded JSON bodies, model allowlist, Zod validation, 45-second upstream timeout and route `maxDuration=60`.
- `/api/health` must not return secrets.
- Supabase Cloud Sync is optional. Use only `SUPABASE_URL` and `SUPABASE_ANON_KEY`; never add a service-role key. Server uses user access token and RLS policies.
- Cloud POST/DELETE routes require same-origin checks; auth session cookies are HttpOnly, SameSite Strict and Secure in production. Keep payload limits and project validation.
- Never log access/refresh tokens, Groq keys, shared code or project private content.
- Re-check official Groq/Supabase/Next/Vercel docs before changing external contracts or supported models.

## 7. Animation, combat and export constraints

- Logical stage: `960×540`; floor approximately `y=416`; intended playback `24 FPS`.
- Full film output canvas: `1920×1080`.
- Max project duration: 60 seconds; project max scenes: 6.
- Rig is a 2D line-segment skeleton, not deformable mesh or 3D rig.
- IK is two-bone endpoint solving; foot pins improve contact but there is no full-body dynamics solver.
- Onion skin, Bezier trajectories, smear overlay, walk/run presets and character proportions are supported.
- Hit/hurt areas are circular diagnostic volumes with editable radii; contact estimate and knockback pose exist, but no general rigid-body/world collision solver.
- Combo presets are keyframe/choreography patterns, not a game physics combat runtime.
- Eight procedural Canvas VFX cues: speed trail, afterimage, impact burst, block sparks, shockwave, dust, energy aura, slash trail.
- Procedural SFX: whoosh, punch, kick, block, energy, explosion, footstep. Optional music/dialogue tracks are imported per browser session, have independent volume, and are not stored in `.stickforge`.
- WebM full-film export uses browser MediaRecorder; MP4 is conditional on MediaRecorder codec support. GIF is silent, 480×270, 12 FPS and max 10 sec. Keep tab visible for video export.
- No persistent background render queue or remote render worker. Do not move long render work into Vercel Functions.
- Sprite sheet editor accepts PNG/JPEG/WebP/GIF up to 12 MiB, 16,384 px per dimension and 32 MP; slices grids of at most 256 cells with pixel-exact remainder handling, clamps selection, and revokes object URLs. It is not an AI asset generator or full drawing suite.

## 8. Project and Cloud Sync contracts

- Local autosave uses `lib/project-storage.ts`, with validation, migration, recovery and size bounds.
- Portable `.stickforge` envelope is documented in `docs/PROJECT_FILE_FORMAT.md`; schema version must be incremented with a migration and tests if project format changes.
- Scene duplicate regenerates IDs; reorder/delete recalculate duration; final scene cannot be deleted; all participate in Undo/Redo.
- Cloud table and RLS schema live in `supabase/schema.sql`. User must create Supabase project, apply schema, enable email/password Auth and set `SUPABASE_URL`/`SUPABASE_ANON_KEY`.
- Cloud API lists project metadata and retrieves payload separately. RLS must remain enabled and tested with two users before public use.
- Imported external audio assets are not part of project serialization/cloud sync yet.

## 9. Quality process

Before each change:
1. Read affected code, types, tests and project docs.
2. Preserve existing behavior and backwards compatibility.
3. Add/update tests for normal, malformed, boundary, migration and failure cases.
4. Run `npm test`.
5. Run `npx tsc -p tsconfig.core-audit.json --pretty false` for isolated core changes.
6. Run full `npm run typecheck` and `npm run build` when dependencies exist.
7. Check source syntax and ZIP integrity before release archive.
8. Update `README.md`, `TASK.md`, this file, `CHANGELOG.md`, `docs/ARCHITECTURE.md` and audit report when relevant.

Never mark a command as passed unless it was actually executed and succeeded. Distinguish source tests from live API/browser/hosting verification.

## 10. v2.1.1 verification status

- 29/29 regression suites pass.
- Deployment config test passes; `node scripts/check-build-runtime.cjs` observed Node `v22.16.0` and accepted expected `22.x`.
- Source syntax scan: 57 TS/TSX modules (including the GIF worker) + one declaration file, zero syntax diagnostics.
- Strict isolated core typecheck passes.
- Cloud Sync applies refresh-token rotation cookies even if later validation or upstream work fails; confirmed 400/401 authentication failures clear stale cookies. Temporary 429/5xx provider failures and configuration/service outages retain the existing cookies so the user can retry.
- GIF regression locks the LZW boundary output; a deterministic 64×64 fixture was independently decoded with Pillow and all 4,096 palette indices matched; a 128×128 full-dictionary-reset fixture also matched all 16,384 indices.
- npm registry DNS returned `EAI_AGAIN`; no genuine package lock or node_modules. `npm run build` ran the Node prebuild guard successfully and then stopped at `next: not found`; full app typecheck/build not verified.
- No live Groq, Supabase, Chrome/Edge export or Vercel deployment has been run in this environment.

## 11. Next work after v2.1.1

P1:
- Polygon/capsule hitbox and per-limb hurtbox editor.
- Full-body balance, environment collision solver and more complete dynamics.
- Persist/serialize external audio assets safely, with size/ownership policy.
- Visual QA against rendered frames and human pose correction workflow.

P2:
- Remote background render worker/queue with durable jobs, retries and resumable chunks (requires separate compute hosting/storage; not Vercel serverless).
- WebCodecs muxing for consistent MP4.
- Full character drawing/mesh rig and editable particle/sprite authoring.
- Cloud media asset storage, quotas and multi-user collaboration after privacy/cost design.


## 12. Vercel deployment baseline (v1.1.3)

- Node.js is pinned to `22.x` in `package.json`, `.nvmrc` and CI; npm `prebuild` logs the actual runtime and rejects non-22 majors. Do not relax this to `>=20` without validating Vercel Node 26.
- `vercel.json` explicitly selects the Next.js framework, npm install command and package build script. Root Directory in Vercel must be `.`.
- `npm run dev` and `npm run build` use the documented Next.js `--webpack` option so the GIF module worker bundling path is deterministic.
- The repository archive still has no `package-lock.json` because npm registry DNS was unavailable. Generate it with `npm install` on a network-enabled machine and commit it; never fabricate it.
- A green source-test suite is not evidence of a Vercel build. Obtain the actual first Build Log error or Runtime Log for any remaining deployment failure.


## 13. v1.1.5 TypeScript cookie fix (historical)

- Next.js `ResponseCookie.sameSite` accepts `boolean | "lax" | "strict" | "none"`; the two shared Supabase cookie option objects must preserve `"strict"` as a literal via `as const`, not widen to `string`.
- Regression test checks both object definitions and verifies runtime cookies remain HttpOnly, SameSite Strict and root-path scoped.
- `tsconfig.json` includes `.next/dev/types/**/*.ts` in addition to `.next/types/**/*.ts`; strict compiler settings remain enabled.
- Source tests/core audit may pass without application dependencies, but full Next/React dependency-backed typecheck and production build require an installed dependency tree.


## 12. v2.1.1 final audit notes

- `isActionPoseMeaningful` treats missing optional deformation channels as neutral scale to avoid NaN scoring when planned poses come from legacy data.
- Legacy generated `target landing / recovery` keyframes infer automatic foot-lock mode; automatic anchors regenerate, manual anchors remain immutable.
- Compiler regressions assert approach/retreat root travel and unchanged grounded altitude.
- 29 deterministic suites and strict isolated core TypeScript pass. Full dependency-backed app typecheck/build, browser video QA and live Vercel/provider checks are still owner-side gates.
