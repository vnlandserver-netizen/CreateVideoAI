## 2.5.0 — Multi-layer Drawing, Constraints and Production Verification Setup

- Added a layered raster paint stack per actor/frame with reorder, visibility and opacity; stored normalized stylus pressure for vector freehand and raster brush input, with a deterministic mouse fallback.
- Added raster layer cross-fades between keyed cel exposures and retained compatible vector in-between interpolation. Raster cross-fades are explicitly not represented as pixel morphing or optical-flow warping.
- Added conservative swept translational CCD ahead of the OBB/SAT contact pass, plus distance, spring, revolute/hinge and weld environment constraints. Fixed Studio joint creation and rebinding so distance/spring constraints capture current center spacing and hinge/weld anchors share a world point without moving bodies at creation; expanded validated anchor/rest-length bounds to cover the full legal prop-stage coordinates.
- Added beat-level fracture that creates four independently simulated debris pieces; corrected fracture-first lifecycle visibility and parent/shard rebuild handling.
- Raised selected-frame Horn–Schunck optical-flow analysis to a 640×360 working grid.
- Fixed scene regeneration so user drawing cels, character acting keys and still-valid environment joints survive AI regeneration; dropped joint references are reported.
- Fixed source typing issues in the renderer's EnvironmentJoint import, async audio-track restoration narrowing and Float32Array backing-buffer handling. Corrected scoped dependency parsing and updated test mocks to match the current raster renderer contract.
- Added Playwright acceptance tests and GitHub Actions jobs for Chromium and Microsoft Edge.
- Verification: all 46 `npm test` stages pass; syntax scan covers 70 TypeScript/TSX modules plus one declaration file; import graph covers 120 modules and 158 local imports with zero unresolved paths; isolated strict core TypeScript passes. A Skia Canvas smoke test rendered four frames at 960×540.
- Full application typecheck/build and Playwright browser E2E remain unverified because `npm install` fails with npm registry DNS `EAI_AGAIN`; no lockfile was fabricated. Live provider calls, decoded browser A/V export and Vercel deployment also remain external acceptance gates.

## 2.4.1 — Drawing, Audio, Physics and Vision QA Completion

- Fixed drawing-layer isolation: each actor composites its own vector ink and raster cel; erasing one actor cannot erase another actor, the guide layer or unrelated raster artwork.
- Split guide, raster and vector surfaces in the frame editor. Pointer cancellation now rolls back the active operation and releases pointer capture instead of committing partial input.
- Fixed raster tool initialization and full 960×540 backing-store clearing. Added transparent PNG raster cels, bounded to 1.5 MB per cel, with actor/frame ownership.
- Added editable vector anchors and cubic Bézier handles. Compatible vector cels use arc-length resampling and deterministic in-between interpolation; incompatible drawings remain held rather than morphing unrelated silhouettes.
- Fixed held-cel editing: the editor loads the effective vector/raster exposure at the selected frame, and explicit blank cels stop earlier drawings from reappearing on later frames.
- Embedded music, dialogue and Foley audio in portable `.stickforge` exports. Browser autosaves keep metadata locally and binary assets in IndexedDB. Each embedded base64 track is capped at 16 MiB, aggregate embedded audio at 96 MiB, and the project payload at 112 MiB.
- Upgraded Vision QA to coarse-to-fine Horn–Schunck optical-flow diagnostics on a bounded 384×216 working grid, synchronized the API constraints and UI copy, and retained the maximum of eight ordered frame samples.
- Upgraded environment-prop contacts to oriented-box SAT with approximate contact-point linear/angular impulses, mass/inertia weighting, restitution and friction. Added deterministic build/break lifecycle handling so inactive props do not collide invisibly.
- Preserved project schema v1 compatibility and added regression coverage for actor/layer isolation, pointer cancellation, raster clearing, cel exposures, vector in-betweening, audio portability, rotated-body contacts, angular response and build/break visibility.
- Verification: all 44 `npm test` script stages pass; syntax scan covers 68 TypeScript/TSX modules plus one declaration file with zero syntax diagnostics; import graph covers 114 source/script modules and 152 local imports with zero unresolved paths; isolated strict core TypeScript audit and Node 22.16.0 runtime guard pass. Full dependency-backed application typecheck/build and real-browser export checks remain unverified in this environment.

## 2.4.0 — Hybrid Animation, Character Design and Cinematic Motion
- Added editable frame-by-frame vector overlays with freehand, line, arrow, rectangle, ellipse and adjustable cubic Bézier tools; cels persist per actor/frame and render in preview/export.
- Added per-character accent, face and hand designs plus frame-keyed facial expressions and hand gestures that hold until replaced; included the data in project autosave/export and migrated older files to safe defaults.
- Added deterministic 2D combat impulse/recovery after verified contact, including directional displacement, gravity, damped landing, angular recovery and bounded squash/stretch.
- Added beat-aware editable camera coverage planning with up to eight camera keys.
- Added low-resolution Horn-Schunck optical-flow diagnostics to the rendered-frame Vision QA pipeline.
- Added tests for optical flow, camera planning, vector geometry/persistence and acting-key timing/hold. Fixed pre-contact deformation so combat response cannot appear before the contact frame.
- Verification: all 41 `npm test` script commands pass; syntax scan covers 64 TypeScript/TSX modules plus one declaration; import graph covers 107 source/script modules, 143 local imports and zero unresolved paths; isolated strict core TypeScript audit passes; Node 22.16.0 runtime guard passes. Full app typecheck/build remain blocked by unavailable dependencies and npm registry DNS, and browser/provider/deployment checks remain unverified.

## 2.3.1 — Verified Impact Response and Higher-Coverage Visual QA

- Added deterministic render-only hit reaction after the designated attacking hand/foot geometrically contacts the target. The target receives directional body displacement, torso/head counter-rotation, impact compression and optional launch lift based on impact strength, attacker velocity and reaction metadata.
- Recoil is evaluated from absolute timeline frames, fades back to the authored pose, and does not modify saved rig keys, IK targets, foot locks or combat volumes.
- Expanded Vision QA from five to eight ordered frames. Scene review retains the endpoints, prioritizes high-impact contact frames and fills remaining slots for temporal coverage; generated-video review samples up to eight decoded frames.
- Kept the Vision QA request capped at 4 MiB and each image at 450,000 characters while increasing the frame count.
- Strengthened AI Director animation/combat instructions around the twelve animation principles, solid form, appeal, silhouette readability, acting intent, weight transfer and post-impact recovery.
- Added tests for recoil direction/attenuation/bounds/settling and Vision QA temporal sampling.
- Verification: 37 `npm test` script commands pass; source syntax scan covers 58 TypeScript/TSX modules plus one declaration file; import graph covers 97 source/script modules and 128 local imports with zero unresolved paths; isolated strict core TypeScript and Node.js 22.16.0 runtime guard pass. Full dependency-backed app typecheck and production build remain unverified because dependency installation timed out. Browser rendering/export, provider calls and Vercel deployment remain unverified.

## 2.3.0 — Pose-to-Pose, Secondary Dynamics and Environment Motion

- Inserted a generated breakdown pose between drive and contact for melee/clash beats, with support-limb bracing, body compression, head lead and bounded deformation. Contact timing remains unchanged.
- Added render-only secondary dynamics from frame-to-frame velocity, acceleration and shortest-path angular motion. Head counter-rotation, limb overlap and bounded squash/stretch do not alter authored keyframes, IK or combat volumes.
- Added a short localized impact flash/shard accent at verified hand/foot contact; the renderer checks the designated limb against target hurtboxes before drawing it.
- Made smear rendering conditional on actual limb/head displacement and draw tapered directional shapes rather than constant-speed lines.
- Added deterministic environment prop motion: frictional persistent pushes, ballistic throws with a damped landing bounce, and damped rebounds.
- Added `test:animation-dynamics` and strengthened default-storyboard, Canvas renderer and environment-motion regression coverage.
- Corrected the deployment-config test's stale version assertion so it verifies package/UI/export metadata against v2.3.0.
- Verification: all 35 `npm test` script commands pass; source syntax scan covers 57 TypeScript/TSX modules plus one declaration file; import graph covers 94 source/script modules and 126 local imports with zero unresolved paths; isolated core strict TypeScript and Node.js 22.16.0 runtime guard pass. Full app typecheck and Next.js build were attempted but remain blocked because dependencies are not installed (`next`, `react`, `zod`, `@types/node` missing; `next: not found`). Browser export, live provider and Vercel verification remain unrun.

## 2.2.4 — Per-frame Continuity QA and Animation Logic Audit

- Added frame-by-frame temporal continuity analysis to Scene QA for both characters, including root X/Y travel and shortest-path joint rotation deltas after rig compilation, manual keyframes, IK and foot-lock evaluation.
- Scene QA now reports the exact frames containing the largest root/joint step and recommends breakdown poses or smoother IK transitions; this is a deterministic structural/continuity guard, not a perceptual image-quality score.
- Added regression coverage for abrupt manual keyframe jumps and for normal generated locomotion that should remain below conservative continuity limits.
- Fixed reaction/landing compiler continuity: preserve the recoil root path rather than applying horizontal progression twice, blend landing over the reaction window, and remove duplicate smoothstep easing during foot-lock release.
- Corrected motion-family routing so explicit combat attacks that also break or push props retain their kick/punch choreography instead of being replaced by a generic environment interaction pose.
- Expanded starter-film QA to verify all 13 authored fighter-to-fighter attack contacts with the intended striking limb, per-frame motion bounds, guarded opening poses and progressive landing.
- Regressions verified with 34 test scripts, core strict TypeScript, source syntax scan, import graph and Node 22 runtime guard. Full Next.js build/browser export remain unverified because dependencies cannot be installed in this environment.

## 2.2.3 — Combat Semantics, Rig Continuity and Starter-Scene QA

- Fixed legacy inference precedence so a deliberate `guard and counter-kick` is an attack, while `duck under the counter-kick` remains defensive evasion.
- Preserved the guard-arm component in composite counter-kick contact poses instead of replacing it with an unguarded kicking arm.
- Updated composite action regression to validate meaningful kick/guard pose after contact fitting, not an exact pre-fit joint angle.
- Normalized shortest-path cyclic joint interpolation into the editor/project-storage range so interpolated poses remain editable after save/reload.
- Expanded the rig editor's cyclic angle range to ±180° while keeping IK solvers on narrower anatomical reach limits (arms ±160°, legs ±150°).
- Made the bundled starter storyboard carry explicit compiler-baked contact/reaction snapshots; these are deterministic engine poses, not falsely labelled AI-authored poses.
- Corrected scene QA to respect explicit action metadata and not mistake defensive beat wording or target retreat outcomes for attacker locomotion. All four bundled scenes now score 100/100 in deterministic structural QA; this does not certify rendered visual quality.
- Updated app/project-export version markers and regression assertions to v2.2.3 while preserving `.stickforge` schema v1 compatibility.
- Verification: 34 test scripts, source syntax, local import graph and isolated core checks are run for this release. Full Next.js dependency-backed typecheck/build, browser rendering/export and live provider calls remain separate release gates.

## 2.2.2 — Full Logic Audit and Media/Export Corrections

- Fixed a provider-contract failure in Runway generation: Seedance 2.5 limits `promptText` to 1,000 UTF-16 code units, while the former UI allowed 2,000 and then appended scene context. Added `buildRunwayPrompt` to preserve the user's prompt first, fit the scene context within the remaining budget, and avoid splitting UTF-16 surrogate pairs. The textarea and server schema now enforce the matching 1,000-unit limit. See the official [Runway API reference](https://docs.dev.runwayml.com/api/) and [Seedance 2.5 getting-started example](https://docs.dev.runwayml.com/guides/using-the-api/).
- Fixed rendered-frame Vision QA: Studio now sends the browser-local OpenRouter key using the exact header required by the API route; missing keys produce a clear Settings instruction.
- Fixed imported Foley timing: clip frames remain scene-local in the editor and are converted to the current film-global frame at export, so scene reordering no longer shifts audio to the wrong time.
- Preserve session Foley after its owning scene is deleted: orphan clips are shown in an Unassigned section and can be reassigned to the active scene or removed.
- Make failed audio decoding non-fatal during film export. Unsupported/corrupt imported tracks are skipped and reported; other audio and video continue.
- Clamp export scheduling to the final valid frame when the browser main thread resumes late, preventing export from stopping with the previous frame still on canvas.
- Cancel oversized Runway video response bodies immediately when `Content-Length` exceeds the 180 MiB download limit, both in the server proxy and the browser client, instead of returning while an upstream body remains open.
- Repair the stale generation-contract assertion that expected superseded inline frame arithmetic; now it checks the shared frame-mapping helper and its final-frame regression.
- Add a focused Runway prompt-contract suite for the 1,000 UTF-16 limit, scene-context budgeting and surrogate-safe truncation.
- Verification: 34/34 `npm test` script commands pass, including over-limit download-body cancellation; source syntax scan covers 55 TS/TSX modules plus one declaration file; import graph scans 91 source/script modules, 121 local imports and five declared external dependencies with zero unresolved local paths; strict isolated core TypeScript check passes; Node.js 22.16.0 runtime guard passes. Full application typecheck/build remain blocked because dependencies are absent and npm install returned `EAI_AGAIN` for `registry.npmjs.org`. Browser export, live provider calls and Vercel deployment remain unverified.

## 2.2.1 — Full Audit Follow-up and Provider Response Hardening

- Corrected the media panel's stale instruction that provider keys should be set on the server; the current personal workflow stores them in browser Settings and forwards them to same-origin routes.
- Aligned the Groq connection indicator and save action with the server placeholder-key validator, so a demo/example value cannot be displayed as a connected key.
- Added bounded upstream JSON parsing for Groq, OpenRouter image/vision and Runway task responses. Provider payloads are rejected before unbounded buffering.
- Hardened incoming AI/media JSON stream cancellation when a declared or streamed body exceeds its byte limit or the stream fails.
- Restricted Vision QA to the five frames actually sampled by the UI and requires unique, ascending frame indices so temporal-order claims are valid.
- Removed an empty `lib/media-server.ts.tmp` file and the generated TypeScript incremental cache from the source package.
- Added dedicated bounded-response and dependency/import-graph regression suites covering malformed JSON, declared/streamed size limits, early cancellation, unresolved local paths and undeclared external packages.
- Verification: `npm test` PASS (31/31 scripts); syntax scan PASS (52 TS/TSX modules + 1 declaration); import graph PASS (85 source/script modules, 114 local imports, 5 declared external packages, 0 unresolved); strict isolated core TypeScript PASS; Node.js 22.16.0 runtime PASS; CSS parse PASS (526 rules). Full dependency-backed typecheck/build remain BLOCKED because `npm install` returned npm registry DNS `EAI_AGAIN`; no lockfile was fabricated. Browser export, live provider and Vercel deployment remain unverified.

## 2.2.0 — Personal Studio Redesign and Animation Quality Pass

- Rebuilt the studio UI around a central stage, compact left navigation, focused inspector/settings and a cleaner dark workspace.
- Removed Supabase Cloud Sync, account flows, cloud API routes/schema and shared access-code authorization from the active personal workflow.
- Added browser-local Groq key entry, verification, save/remove and optional OpenRouter/Runway/ElevenLabs keys. Keys are kept out of project exports and never fall back from server environment variables.
- Added explicit localStorage security disclosure in Settings.
- Rebuilt the default demo storyboard as four 120-frame scenes and 28 varied combat/environment beats.
- Corrected legacy simultaneous stance/reset classification and changed default guard pose to a bent, raised defensive posture.
- Strengthened Groq choreography instructions around full-body weight transfer, root motion, balance, follow-through and clear contact/recovery phases.
- Fixed the frame-zero opening pose being overwritten by the first beat’s anticipation key; the compiler now seeds both fighters with facing-aware guards.
- Fixed neutral AI target snapshots erasing deterministic recoil/knockback by comparing generated target poses with the neutral rig baseline.
- Updated full-film export to request 24 FPS and render to a dedicated 1920×1080 recorder canvas using elapsed-time deadlines.
- Added a default-storyboard regression for 4 scenes, 480 frames, 28 action beats, camera progression, environment props, guard opening, body travel and level changes.
- Verification: 29 deterministic test scripts, source syntax and strict isolated core check pass. Browser actual FPS, live providers, full dependency-backed typecheck/build and Vercel deployment remain unverified.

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