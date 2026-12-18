# STICKFORGE AI — TASK REGISTER

**Current version:** `1.1.5`  
**Project status:** Feature-complete prototype / owner-side production verification required.  
**Source:** Groq-powered AI-assisted 2D stickman animation studio.

## 1. Original idea and product objective

The original goal is a browser-based animation studio that turns a text brief into an original stick-figure action film. The desired craft is fast, readable 2D combat: sharp timing, clear silhouettes, fast punches/dodges/counters, useful environmental staging, expressive impacts and synchronized sound. The project may learn from general animation principles and broad genre techniques, but must not copy Alan Becker's protected characters, scenes, logos, assets or distinctive protected expression.

Groq is the planning brain, not the video renderer. Groq returns structured story/choreography and numeric rig poses. Local deterministic engines create editable keyframes, draw Canvas frames, schedule effects/audio and export video.

## 2. Baseline version 1.1.2 — carried forward into v1.1.3

### Foundation and deploy structure
- [x] Next.js 16.5.3 App Router, React 19.2.0, TypeScript, Node.js 22.x pinned for Vercel/CI/local consistency.
- [x] Server-side Groq Chat Completions; allowlisted strict Structured Outputs models.
- [x] Access-code gate and health route; no Groq key in browser storage.
- [x] Bounded request bodies, schema validation, sanitized errors, route timeouts.
- [x] Vercel-compatible AI routes; rendering stays in the browser.
- [x] GitHub Actions workflow for tests, full typecheck and build.
- [~] Real `package-lock.json` not included because npm registry timed out. Owner must run `npm install` and commit it.
- [~] Full app `npm run typecheck` and `npm run build` not verified without installed packages.
- [~] GitHub Actions and Vercel live Preview/Production not run from this environment.

### Animation engine (roadmap v0.6 foundation)
- [x] VECTOR/RAZE 13-channel skeletal rigs.
- [x] Two-bone IK, foot planting/pins, direct canvas joint manipulation and bounds.
- [x] Keyframe multi-select, copy/paste, group retiming, easing, Undo/Redo.
- [x] Bezier motion paths and trajectory presets.
- [x] Onion skin and smear-frame overlays.
- [x] Walk/run cycle presets and pose/combo presets.
- [x] Character proportion controls persisted in project data.
- [~] No deformable mesh, true hand-drawn frame-by-frame editor, toe/heel roll or full-body dynamics.

### Combat engine (roadmap v0.7 foundation)
- [x] Actor/target combat planning and target reaction poses.
- [x] Hitbox/hurtbox diagnostic volumes, editable radii, overlay and rig contact-point detection.
- [x] Contact ratio, impact intensity, knockback/recoil poses.
- [x] Combo library and timeline insertion.
- [x] Procedural Canvas VFX: speed trail, afterimage, impact burst, block sparks, shockwave, dust, energy aura, slash trail.
- [~] Hit/hurt zones are circular diagnostic volumes, not a complete polygon capsule editor.
- [~] No general-purpose rigid-body physics solver, environment collision solver or motion-capture retargeting.

### AI Director (roadmap v0.8 foundation)
- [x] One Groq generation call with a multi-role planning prompt.
- [x] Structured actor/target, action, trajectory, reaction, contact, impact, VFX/SFX and 13-number poses for both fighters.
- [x] Zod validation, duration normalization and legacy fallback.
- [x] Three separate concurrent AI review perspectives: staging/continuity, fight choreography, and timing/pose readability.
- [x] Partial review success, issue severity merge and duplicate removal.
- [x] Single-beat regeneration preserving ID and exact frame window, with neighboring beat context.
- [x] Whole-scene regeneration.
- [x] Deterministic engine QA for timing, target reactions, contact, continuity, variety, VFX and audio metadata.
- [~] The three reviewers are independent Groq calls to one configured model, not autonomous long-lived agents.
- [~] No vision model inspects rendered pixels; review analyzes structured scene data.
- [~] Live output quality, cost, rate limits and latency have not been measured with the owner's Groq account.

### Production (roadmap v0.9 foundation)
- [x] Full-film WebM export, all scenes, 1920x1080 backing canvas, intended 24 FPS.
- [x] MP4 export when the browser has a supported MediaRecorder MP4 codec.
- [x] GIF preview export with worker encoder, 480x270, 12 FPS, silent, maximum 10 seconds.
- [x] Procedural frame-indexed combat SFX.
- [x] Music and dialogue file import into session-only tracks, each with gain controls.
- [x] Full-film audio scheduling against the render clock.
- [x] Sprite sheet grid slicer/importer for PNG/JPEG/WebP/GIF with pixel-exact per-cell PNG export; remainder pixels are preserved, invalid grids are blocked, image dimensions are bounded and total cells are capped at 256.
- [~] Imported music/dialogue are not serialized into `.stickforge`; re-import after reload.
- [~] MP4 depends on browser codec support. No WebCodecs muxing pipeline.
- [~] No server-side/background render queue or resumable remote worker. Long exports require a visible browser tab.
- [~] No AI image generation or external video-generation provider is included. Canvas draws the original stick-figure animation.
- [~] Sprite tools slice existing assets; they do not create a complete sprite-sheet illustration or full drawing editor.

### Project and cloud management
- [x] localStorage autosave, corruption recovery, size/shape validation.
- [x] Versioned `.stickforge` export/import and v0.x migration.
- [x] Scene duplicate, reorder, delete, duration recalc and Undo/Redo.
- [x] Optional Supabase email/password Cloud Sync.
- [x] HttpOnly session cookies, access/refresh token refresh, same-origin checks and user-scoped RLS schema.
- [x] Cloud list/load/save-as-new/update/delete operations.
- [~] Requires user-created Supabase project, configured env vars, SQL schema and Auth settings.
- [~] Supabase integration contract tests passed; no live Supabase account/database was available for end-to-end verification.

## 3. Verification status for v1.1.3

- [x] `npm test` — 24 deterministic regression suites passed.
- [x] TypeScript/TSX source syntax scan — 45 modules (including the GIF worker) and one declaration file, zero syntax diagnostics.
- [x] `npx tsc -p tsconfig.core-audit.json --pretty false` — strict isolated core check passed, including `scene-quality.ts` and `sprite-sheet.ts`.
- [x] `node scripts/check-build-runtime.cjs` — actual Node `v22.16.0`, expected `22.x`.
- [x] Deployment config test — explicit Vercel Next.js/npm settings and Webpack scripts passed.
- [x] GIF LZW boundary fixture is regression-locked and was independently decoded with Pillow; all 4,096 indexed pixels matched; a full-dictionary-reset fixture also matched all 16,384 pixels.
- [x] Audio scheduling, AI review merge, cloud security contract, VFX Canvas dispatch, project/scene/rig tests passed.
- [~] `npm install` / `npm install --package-lock-only` timed out because npm registry DNS/network was unavailable.
- [~] No real `package-lock.json`; cannot claim deterministic clean install.
- [~] Full dependency-backed typecheck and Next.js production build blocked because npm registry DNS returned `EAI_AGAIN`; `npm run build` reaches prebuild, then `next: not found`. Chrome/Edge E2E and video codec/audio QA not run.
- [~] Live Groq generation/review/regeneration not run with owner's API key.
- [~] Live Supabase auth and project CRUD not run against a configured project.
- [~] Live Vercel Preview/Production not deployed from this environment; actual failed deployment logs are still required for exact diagnosis.

## 3A. v1.1.4 Cloud session hotfix

- [x] Persist Supabase-rotated access, refresh and expiry cookies on every Cloud project API response after a successful session refresh, including downstream validation/upstream errors.
- [x] Clear stale HttpOnly session cookies on confirmed 400/401 authentication failures; retain cookies on temporary 429/5xx provider failures and configuration/service outages.
- [x] Apply `Cache-Control: no-store` to Cloud project responses, including error paths.
- [x] Add regression tests for cookie rotation, expired-session cleanup and refresh status classification (400/401 versus 429/5xx).
- [x] Keep the `.stickforge` schema at version 1; update only the exported app-version marker to `1.1.4`.
- [x] Re-run all 24 regression suites, source syntax scan, strict isolated core typecheck and Node 22 runtime check.
- [~] Full npm install and dependency-backed Next.js typecheck/build remain blocked by `EAI_AGAIN` resolving `registry.npmjs.org` in this environment.
- [~] Live Supabase token rotation, live Vercel Preview/Production and browser QA remain owner-side release checks.

## 4. Required owner-side release gate

1. Run `npm install` on a machine with npm registry access and commit `package-lock.json`.
2. Run `npm test`, `npm run typecheck`, `npm run build`.
3. Push to GitHub and wait for `.github/workflows/ci.yml` to pass.
4. Deploy a Vercel Preview with Groq env vars and a high-entropy `STICKFORGE_ACCESS_CODE`.
5. Test `/api/health`, access-code rejection/acceptance, generation, 3-pass AI review and single-beat regeneration.
6. If Cloud Sync is enabled, configure Supabase, run `supabase/schema.sql`, enable email/password Auth and test sign-up/sign-in/list/load/save/delete with two separate users to verify RLS isolation.
7. Test `.stickforge` export/import, autosave recovery, scene edits and undo/redo.
8. In Chrome and Edge, test 10s/30s WebM, MP4 only when advertised, GIF <=10s, imported audio mixing and frame sync. Confirm file playback outside the browser.
9. Do not promote to Production until all applicable checks pass.

## 5. Remaining work — future releases

### P1 quality improvements
- [ ] Polygon/capsule hitbox and hurtbox editor with per-limb presets.
- [ ] Environment collision and full-body balance/momentum solver.
- [ ] More sophisticated IK with pole vectors and toe/heel roll.
- [ ] Visual pose matching / rendered-frame QA and human-in-the-loop correction.
- [ ] Project serialization for external music/dialogue assets (using safe asset packaging or references).

### P2 production infrastructure
- [ ] Remote render queue/worker with durable job store, retries and resumable chunks (requires separate compute service; do not run long renders inside Vercel Functions).
- [ ] WebCodecs MP4 pipeline and codec/muxer tests.
- [ ] Cloud asset storage and quotas if sprite/audio media is synchronized.
- [ ] More editable sprite/particle authoring and frame-by-frame drawing.
- [ ] Optional multi-user collaboration after security/privacy design.

## 6. Handover rules for future AI agents

- Read `AGENT.md`, `README.md`, `CHANGELOG.md` and this file before changing code.
- Do not restart or replace the architecture without documenting a concrete reason.
- Preserve project backward compatibility and test migration paths.
- Never expose Groq secrets, Supabase refresh tokens or service-role keys in client bundles, logs, project exports or Git.
- Never mark a build, live API or deployment successful without running it and recording evidence.
- After each change, update tests and this task register.


## v1.1.3 — Vercel deployment compatibility patch

- [x] Pin Node.js to 22.x (match `.nvmrc` and GitHub Actions).
- [x] Explicitly select Next.js Webpack CLI for dev/build to make the module GIF worker bundling path deterministic.
- [x] Add `vercel.json` for Next.js framework, npm install and build commands.
- [x] Add a prebuild Node 22 runtime check so Vercel build logs show the actual Node version.
- [x] Add `docs/VERCEL_DEPLOYMENT.md` with root directory, environment variables and log diagnostics.
- [x] Add deployment configuration regression checks.
- [ ] Generate and commit `package-lock.json` on a network-enabled machine.
- [ ] Run dependency-backed full typecheck and `npm run build`.
- [ ] Run Vercel Preview and browser E2E.
- [ ] Diagnose any remaining deployment issue from the actual Vercel Build/Runtime Logs.


## 3B. v1.1.5 TypeScript cookie typing hotfix

- [x] Preserve `sameSite: "strict"` as a string literal (`"strict" as const`) in both Supabase cookie option objects so Next.js `ResponseCookie` accepts the `cookies.set()` calls under strict TypeScript checking.
- [x] Add regression checks for the literal type narrowing and runtime cookie security attributes.
- [x] Keep the existing HttpOnly, Secure-in-production, SameSite Strict, path and expiry behavior unchanged.
- [x] Add `.next/dev/types/**/*.ts` to the TypeScript include list while retaining strict compiler settings.
- [~] Full dependency-backed `npm run typecheck` and `npm run build` must be run on the owner machine / CI with installed dependencies; not claimed as passed in this environment.
