# Changelog

## 2.1.3 — Frame-Accurate Persistence and Scene Clone Isolation

- Fix a reproduced project-loss/recovery path: deleting a scene could leave a valid frame-based project at a fractional-second total, while the autosave parser rejected every total not divisible by 24. Persistence now accepts any positive frame count up to the 60-second cap and derives exact duration from the frame sum.
- Keep the generation API contract distinct from editable timeline duration: client-side generation duration is normalized to an integer in the API's 8–60 second range, with a visible notice when adjusted.
- Deep-clone scene data before duplication so editing nested actor/target poses, VFX arrays, combat zones, rig poses, foot locks, motion curves, environment props or camera keys cannot mutate the source scene.
- Preserve the duplicated scene's exact frame count and keyframe/beat/camera frame positions rather than stretching fractional scenes.
- Fix project restore validation to accept optional environment-prop labels, validate `combatStyle` against the supported enum and reject environment actions pointing to missing props.
- Bound ElevenLabs Foley output while streaming the upstream response; oversized bodies are cancelled before a full unbounded buffer is allocated.
- Add regression tests for scene deletion followed by autosave/reload, fractional `.stickforge` export/import, deep duplicate isolation, valid camera frame bounds, missing prop targets, optional labels, combat-style enum validation and generation duration normalization.
- Verification: all 29 deterministic test scripts pass; source syntax scan covers 58 TS/TSX modules plus one declaration file; 89 source/script files have 119 local imports with zero unresolved paths; strict isolated core TypeScript check and Node 22 runtime guard pass. Full Next.js typecheck/build, browser export QA, live provider calls and Vercel deployment remain unverified because dependency installation was blocked by npm registry DNS `EAI_AGAIN`.


## 2.1.2 — Composition QA and Camera Boundary Fixes

- Add deterministic composition QA that projects both compiled rigs through the renderer's camera transform at scene start, midpoint, end and authored contact frames; warn when both fighters remain too small across most sampled compositions.
- Recommend medium framing for key exchanges while preserving wide establishing shots and readable contact space.
- Clarify `normalizeCameraKeyframes`'s upper-bound argument as `maxFrame`; callers pass `durationFrames - 1`, preventing ambiguity between frame count and last valid frame.
- Add regressions proving undersized extreme-wide framing is flagged and readable medium framing passes; camera normalization is bounded to the supplied final-frame index.
- Verification: 29 deterministic suites pass, source syntax scan passes (57 TS/TSX modules + one declaration), strict isolated core typecheck passes. Full app typecheck/build remain blocked by npm registry DNS `EAI_AGAIN`; no browser/Vercel/provider success is claimed.

## 2.1.0 — Animation Quality & Motion Continuity

- Classify approach/retreat/footwork as locomotion and preserve uppercut/rising attacks as strikes rather than generic jumps.
- Add root-local squash/stretch to rig geometry, deformed head silhouettes and IK-safe inverse deformation.
- Add subtle overlapping-action interpolation with delayed torso, limb and head response for generated action keys.
- Track automatic versus manual foot anchors so automatic anchors are recalculated after pose edits while explicit user pins remain fixed.
- Preserve compatibility with legacy project files by inferring foot-lock mode from generated keyframe labels when metadata is absent.
- Tighten persistence validation for deformation scale, foot-lock mode and overlapping-action metadata.
- Update the visual renderer to display squash/stretch rather than storing deformation values without a visible result.
- Add regression coverage for locomotion classification, IK under deformation, overlap timing and automatic/manual foot-lock behavior.

## 2.1.1 — Final Motion Logic Audit Fixes

- Fix `isActionPoseMeaningful` when older or AI-authored poses omit optional `deformX`/`deformY`; missing deformation now means neutral scale rather than introducing `NaN` and suppressing a valid planned action.
- Recognize legacy generated `target landing / recovery` keys as automatic foot-lock keys so imported projects regenerate stale ground anchors; explicit artist-authored manual anchors remain unchanged.
- Add compiler-level approach/retreat tests that assert real root translation in opposite directions while preserving grounded altitude.
- Add a legacy landing-anchor migration test and optional-deformation planned-pose regression.
- Extend deterministic Scene QA to reject authored approach/retreat beats that do not move the root in the intended direction, and flag long scenes with no camera timeline instead of silently accepting default wide framing.
- Verification: all 29 deterministic regression suites pass; strict isolated core TypeScript check passes. Full Next.js typecheck/build remain unverified because npm registry DNS returned `EAI_AGAIN` and dependencies are not installed; browser-rendered 2.1.1 video QA is not claimed.

## 2.0.3 — Aerial Continuity and Timeline Safety

- Separate combat style from action family: aerial punch/kick remain attacks; speedster punch remains a punch rather than being forced into a dash-only pose.
- Aerial attack anticipation no longer adds altitude on every midair beat.
- Infer aerial punch/kick metadata as attacks with direct/sweep trajectories instead of generic movement/jump descriptors.
- Carry aerial continuity across short gaps and simultaneous (`actor="both"`) beats; land each fighter independently when the air sequence ends.
- Compile explicit IK landing recovery for the final aerial beat; begin outro idle on the next frame so deduplication cannot overwrite the landing keyframe or its motion curve.
- Fix simultaneous-clash recovery so each actor has its own landing decision and no uninitialized state can crash the compiler.
- Add regression coverage for aerial metadata, midair wind-up, aerial landing geometry, mixed airborne/grounded simultaneous clashes, and recovery/outro keyframe preservation.
- Verification: all 29 regression suites and strict isolated core TypeScript check pass. Full dependency-backed Next.js typecheck/build and browser/Vercel playback remain unverified because npm registry DNS can block dependency installation.

## 2.0.2 — Physics / Foot Contact Stability

- Preserve airborne height through guard, idle and recovery states; recovery no longer snaps aerial characters to the floor.
- Apply knockback and launch as progressive per-frame target motion with a smooth airborne arc instead of a one-frame displacement.
- Solve both legs with IK at landing and anchor feet only after their actual geometry reaches the floor.
- Keep world-space foot anchors fixed between planted frames; do not interpolate anchors and create foot sliding.
- Generate automatic foot planting only for genuine grounded locomotion; release anchors at takeoff and throughout airborne, knockback and recoil travel.
- Add per-pose facing state and use it consistently in rig geometry, IK, action poses, walk/run cycles, combo presets and contact VFX.
- Restrict attack contact checks to the authored attacking limb; unrelated hands/feet can no longer produce false hits.
- Preserve old projects through optional facing defaults and automatic foot planting for legacy keyframes.
- Add frame-by-frame regressions for aerial recovery, launch displacement, landing IK, foot drift, takeoff release, facing changes, legacy migration and limb-specific contact.
- Verification: 29 deterministic regression suites and strict isolated core TypeScript check pass. Full dependency-backed Next.js typecheck/build and live browser/Vercel playback remain unverified because npm registry DNS returns `EAI_AGAIN`.

## 2.0.1 — Motion / Rig Stability Patch

- Preserve airborne root height through guard, idle and recovery poses; remove ground-plane snapping from aerial recovery.
- Stage recoil/launch with one target pose per frame from contact through recovery; distribute knockback and use a smooth airborne arc instead of applying the full displacement in one frame.
- Solve both legs with IK in the landing pose so the feet physically reach the floor before ground anchors are created.
- Detect ground contact from actual foot geometry, not root height alone; do not pin feet while either foot is still airborne.
- Add optional per-pose `facing` state with legacy actor-facing fallback; use it in rig geometry, IK, animation presets, walk/run cycles, VFX contact framing and interpolation.
- Add automatic world-space foot planting to compiled and migrated keyframes; world-space anchors stay fixed (no interpolation/sliding), are released at takeoff and during non-locomotion impact travel, and are preserved when explicitly authored by the user.
- Insert intermediate gait keys only for walk/run/stride/footwork labels; do not misclassify knockback, recoil or dash attacks as walking.
- Restrict melee contact fitting and deterministic Scene QA to the actual lead hand or lead foot for the authored attack family.
- Preserve the initial recovery pose when idle breathing begins, preventing a same-frame snap from landing to guard.
- Add frame-by-frame regression coverage for airborne recovery, facing inversion, launch travel speed, IK landing contact, stance/run foot drift, takeoff release, world-space anchor stability, legacy-project migration and limb-specific contact.
- Verification: all 29 regression suites pass; strict isolated core TypeScript check passes. Full dependency-backed Next.js typecheck/build and browser/Vercel playback remain unverified because dependencies are not installed and npm registry access has previously returned `EAI_AGAIN`.

## 2.0.0 — Motion Engine 2.0

- Replace pose-only melee fitting with physical contact fitting against the same hitbox/hurtbox detector used by combat diagnostics.
- Keep the target braced on the exact contact frame and begin recoil on the following frame, preventing the target from moving away before the strike lands.
- Compile six chronological action phases: anticipation, wind-up, drive, contact, follow-through and recovery.
- Add eight combat archetypes: martial-arts, speedster, aerial, heavy, weapon, energy, tactical and environmental; each influences preparation and follow-through.
- Require `combatStyle` in the strict Groq generation schema and include it in the regeneration/review contracts.
- Tighten default VECTOR/RAZE staging to improve readable melee range while preserving explicit root movement instead of teleportation.
- Increase minimum beat duration to eight frames and bound beat density in short scenes so the phases remain readable.
- Expand deterministic scene QA to validate actual compiled contact overlap, attacker root/limb travel, shot-size variety, timing, continuity and repeated action geometry.
- Preserve old `.stickforge` schema v1 and legacy v0.x project import; exported app version now identifies `2.0.0`.
- Update test harness dependency aliases for Motion 2.0 modules and add explicit regression coverage for physical contact, brace/recoil timing and combat-style diversity.
- Verification: 29 deterministic regression suites pass; source syntax scan covers 57 TS/TSX modules plus one declaration file; strict isolated core TypeScript check passes. Full Next.js dependency-backed typecheck/build remains blocked because npm registry DNS returned `EAI_AGAIN`; no successful Vercel deployment or browser export is claimed.

## 1.4.2 — Final OpenRouter Image Contract Fix

- Switch the default OpenRouter image/edit model to `google/gemini-nano-banana-3`, whose current endpoint capability metadata includes `input_references` and native `background` modes.
- Send the native `background` parameter (`auto`, `opaque`, `transparent`) only when the configured image model is the known Nano Banana 3 endpoint; return an actionable 422 for a custom model that does not advertise support.
- Do not send `output_format`, which is not in the endpoint capability metadata.
- Remove `response_format: "b64_json"` from Image API requests. OpenRouter returns inline base64 by default when `response_format` is omitted.
- Preserve native transparent output without an extra background-removal call or extra provider charge.
- Keep the existing Vision default `google/gemini-3.6-flash` and shared server-side `OPENROUTER_API_KEY`.
- Align the portable `.stickforge` exported app version, deployment regression test and provider documentation with `1.4.2`.
- Verification: 28 deterministic regression suites and strict isolated core TypeScript check pass. Full Next.js dependency-backed typecheck/build and live provider calls remain unverified because npm registry access is blocked by `EAI_AGAIN` in this environment.

## 1.4.1 — OpenRouter Media Provider Migration

- Replace the former OpenAI image-generation and vision credentials with one server-side `OPENROUTER_API_KEY`.
- Route concept image generation and image editing through OpenRouter's unified Image API using Gemini 3.1 Flash Image by default.
- Send reference images through the documented `input_references` contract for iterative image editing.
- Route rendered-frame Vision QA through OpenRouter multimodal Chat Completions using Gemini 3.6 Flash by default and a strict JSON Schema response format.
- Update health readiness, environment examples, operator setup and regression checks; reject placeholder credentials consistently.
- Preserve separate Runway video and ElevenLabs Foley credentials; Groq remains the storyboard provider.
- No OpenAI API key is required by the application.
- Verification: all 28 deterministic regression suites pass; whole-app Next.js build remains unverified until dependencies can be installed in a network-enabled environment.

## 1.1.5 — TypeScript cookie option typing hotfix

- Fix the strict TypeScript build errors in `lib/supabase-server.ts`: preserve the `sameSite: "strict"` option as a string literal in both cookie option objects. This matches the `ResponseCookie` union accepted by Next.js and resolves the reported TS2345 errors for the access, refresh and expiry cookie writes/clears.
- Preserve existing cookie behavior and security attributes: HttpOnly, Secure in production, SameSite Strict, root path and existing max-age rules.
- Add regression assertions for cookie option type narrowing and runtime security attributes.
- Add `.next/dev/types/**/*.ts` to `tsconfig.json` as requested by Next.js while retaining strict type checking.
- Full dependency-backed typecheck/build and live Vercel deployment still require an installed dependency tree and owner-side Preview verification.

## 1.1.4 — Cloud session rotation hotfix

- Persist refreshed Supabase access, refresh and expiry cookies on every Cloud Sync project response path, including validation errors and upstream failures. A refresh token is rotated by Supabase; dropping the replacement after a downstream error could otherwise leave the browser holding an invalid token.
- Clear all HttpOnly Cloud Sync session cookies when session resolution or a downstream Supabase API returns 401, preventing stale cookies from making `/api/cloud/status` report a signed-in state indefinitely. Treat Supabase refresh 429/5xx responses as temporary failures and retain cookies so the user can retry.
- Mark Cloud project API success and error responses as `Cache-Control: no-store`.
- Add regression coverage for refreshed-cookie persistence, expired-session cleanup, and 400/401 versus 429/5xx refresh-failure classification.
- Keep `.stickforge` schema version 1 backward-compatible; exported files now identify app version `1.1.4`.
- Verification: 24 deterministic suites, source syntax scan and isolated strict core typecheck pass. Full npm install, dependency-backed app typecheck/build and live Vercel/Supabase checks remain blocked or owner-side gates; no live deployment is claimed.

## 1.1.3 — Vercel deployment compatibility

- Pin Node.js to `22.x` in `package.json`, matching `.nvmrc` and GitHub Actions; this prevents Vercel from selecting Node.js 26 for a project that was being validated on Node.js 22.
- Use the documented Next.js Webpack CLI flag for development and production builds so the module GIF worker is compiled through the same, explicitly selected bundler.
- Add `vercel.json` to explicitly identify the Next.js framework and the npm install / build commands.
- Add a Vercel deployment guide, smoke-test steps and configuration regression coverage.
- Add a `prebuild` guard that prints the actual Node version and stops with an actionable error unless the build runs on Node 22.x.
- This patch does not claim a live Vercel deployment or dependency-backed build; the exact Vercel failure log is still needed to identify any remaining project-specific error.

All notable changes to STICKFORGE AI are documented here.

## 1.1.2 — Full-source audit fixes

### Fixed
- Added pixel-exact sprite-sheet cell slicing; remainder pixels at right/bottom edges are no longer dropped.
- Clamped selected sprite cells when grid dimensions change, disabled export for impossible grids and capped the grid at 256 cells.
- Added sprite image decode handling, dimension/pixel safety limits, and deterministic object-URL cleanup.
- Added a sprite-sheet regression suite covering pixel coverage, non-divisible grids, malformed dimensions and out-of-range indices.
- Retained v1.1.1 fixes for legacy beat compatibility, scene QA false positives, GIF LZW code-width transition and GIF timebase validation.

### Verification
- `npm test`: 24 deterministic regression suites pass.
- Source syntax scan: 45 TypeScript/TSX modules plus one declaration file, zero syntax diagnostics.
- Strict isolated core typecheck includes the GIF worker and sprite-sheet cell geometry helper.
- GIF output was independently decoded with Pillow for LZW boundary and dictionary-reset fixtures; sprite grid helper verifies every source pixel is included exactly once.
- Full dependency-backed Next.js typecheck/build and live browser/Vercel/Groq/Supabase tests remain unverified because npm registry DNS is unavailable in the authoring environment.

## 1.1.1 — Audit and correctness fixes

### Fixed
- Corrected simultaneous legacy `actor="both"` stance/reset compilation so non-clash beats preserve their action type instead of becoming punch poses.
- Normalized legacy beat metadata before deterministic scene QA, preventing false missing-target reports while still flagging invalid dual-actor attacks.
- Allowed explicitly missed/whiffed attacks to pass QA without requiring a target hit reaction.
- Fixed GIF LZW code-width growth at the 9→10-bit dictionary boundary and verified dictionary reset output against an external decoder.
- Rejected GIF frame rates that cannot be represented by the format's 10 ms timebase and added finite-delay/loop validation.
- Corrected the walk/run cycle documentation to distinguish 12-frame run and 24-frame walk presets at 24 FPS.

### Verification
- `npm test`: 23 deterministic regression suites passed after fixes.
- `tsc -p tsconfig.core-audit.json --pretty false`: strict isolated core typecheck passed.
- Pillow decoded a deterministic 64×64, high-entropy GIF fixture and all 4,096 indexed pixels matched the source exactly; a second 128×128 fixture exercised full dictionary reset and matched all 16,384 pixels.
- Full dependency-backed typecheck and Next.js production build remain unverified because npm registry DNS returned `EAI_AGAIN` and dependencies could not be installed.

## 1.1.0 — Animation and Production Expansion

### Added
- Onion skin, smear-frame overlay, cubic Bezier motion curves, walk/run cycle presets and editable character proportions.
- Pose/combo presets, hitbox/hurtbox overlays and editable combat radii, rig contact detection and combo insertion.
- Three-perspective AI review for staging/continuity, combat choreography and timing/pose readability.
- Single-beat AI regeneration preserving beat identity and frame window; whole-scene regeneration remains available.
- Deterministic scene QA for timing, reactions, contact, continuity, variety and effect/audio cues.
- Session-based music and dialogue import with independent gain controls and full-film audio scheduling.
- Worker-backed animated GIF export (silent, 480×270, 12 FPS, maximum 10 seconds).
- Conditional MP4 export when browser MediaRecorder supports the codec; full-film WebM remains available.
- Sprite sheet grid slicing and PNG cell export.
- Optional Supabase Cloud Sync with email/password auth, HttpOnly session cookies, refresh handling, same-origin checks, bounded project validation and user-scoped RLS.
- Supabase SQL schema and setup documentation.

### Changed
- Audio SFX events are scheduled once against the full-film audio clock, avoiding repeated scheduling and double-offset errors.
- AI review perspectives run concurrently and merge partial results, severity and duplicate issues.
- Cloud Sync remains optional; core local editing/export does not require Supabase.

### Verification
- `npm test`: 23 regression suites passed.
- Source syntax scan: 43 TS/TSX modules plus one declaration file; zero diagnostics.
- Strict isolated core typecheck passed.
- Full dependency-backed app typecheck, Next.js build, browser QA, live Groq, live Supabase and live Vercel remain unverified because npm registry access timed out in the authoring environment.

## 1.0.0 — First Integrated Studio

- Initial integrated Groq storyboard generation, numeric actor/target pose planning, skeletal editing, combat VFX/SFX, full-storyboard WebM export, portable project files and scene management.