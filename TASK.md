# STICKFORGE AI — Task Register

**Version:** `0.4.6`  
**Milestone:** Full-source audit repair, choreography regression coverage and Vercel function timeout alignment  
**Last updated:** 2026-12-18  
**Owner workflow:** Windows local development → GitHub → Vercel.

## Status legend
- `[x]` Implemented in source and verified by an available automated test.
- `[~]` Implemented in source but still needs browser, provider, or owner-side runtime verification.
- `[ ]` Not implemented.
- `[!]` Blocked.

## 0. Project foundation
- [x] Next.js App Router + React + TypeScript starter.
- [x] Responsive dark animation-studio interface.
- [x] Canonical original character identities: VECTOR and RAZE.
- [x] Root handover documents: `README.md`, `AGENT.md`, `TASK.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`.
- [x] Windows-safe canonical uppercase root documentation filenames; no case-only duplicates.
- [x] Vercel-compatible server-side Groq API route.
- [x] Baseline HTTP security headers (no framing, no MIME sniffing, constrained browser permissions).
- [x] Version incremented to `0.4.6`.
- [ ] Add GitHub Actions CI for install, tests, typecheck and production build.
- [ ] Decide and add a repository license.

## 1. Groq AI director and API hardening
- [x] `POST /api/generate` with Zod request validation.
- [x] Strict Structured Outputs for currently supported GPT-OSS 20B/120B and Qwen 3.8 27B; model capability centralized in `lib/groq-config.ts`.
- [x] Parse and validate every model response with Zod.
- [x] Normalize generated storyboard to the exact requested project duration (24 FPS).
- [x] Make generated beat intervals sequential and non-overlapping before returning the storyboard.
- [x] Limit generated storyboard scenes and beats using post-response Zod validation; keep strict JSON Schema limited to documented constraints.
- [x] Health route exposes configuration booleans and the allowlisted model only; no secrets.
- [x] Groq key remains server-only; `.env*` is ignored except `.env.example`.
- [x] Production API fails closed unless `STICKFORGE_ACCESS_CODE` is configured with at least 16 characters.
- [x] Access-code comparison uses `timingSafeEqual` after byte-length equality check; known placeholder strings and whitespace-padded values are rejected.
- [x] Access-code header is rejected above 512 characters.
- [x] Groq API key is trimmed; known placeholder values are rejected by health status and generation.
- [x] API request body is capped at 16 KiB.
- [x] Groq request timeout is 45 seconds; provider details are sanitized in client responses.
- [x] Generation API requires `Content-Type: application/json` and rejects other media types with HTTP 415.
- [x] Completion-token cap is 8,000, below the currently documented Qwen 3.8 27B max output of 16,384 tokens.
- [~] Live Groq call has not been verified with the owner's API key.
- [ ] Add durable rate limiting and abuse monitoring before multi-user public launch.
- [ ] Add retry/backoff for safe transient errors and a bounded provider usage/latency display.

## 2. Characters and rig system
- [x] Original VECTOR and RAZE visual canon retained.
- [x] 2D rig pose schema with root/body/head transforms and limb-joint angles.
- [x] Character-specific facing direction and accent rendering.
- [x] Deterministic pose evaluation from keyframes.
- [x] Linear, ease-in, ease-out and ease-in-out interpolation.
- [x] Beat-to-keyframe compiler creates preparation, action, impact and recovery poses.
- [x] Rig editor exposes root/body, arm and leg controls.
- [x] Add keyframe at playhead and delete keyframe while keeping at least one key per character.
- [x] Edit keyframe frame and easing.
- [x] Optional motion-path overlay.
- [x] Keyframe markers and actor-specific keyframe lists.
- [x] Rebuild rig keyframes from scene beats (explicit destructive operation).
- [x] Direct canvas handles for root, head, elbows, hands, knees and feet.
- [x] Analytic two-bone IK for arm and leg end-effector movement.
- [x] Per-keyframe world-space left/right foot anchors.
- [x] Root drag constrained by pinned-foot reach.
- [ ] Toe/heel roll, foot shape controls and automatic gait generation.
- [ ] Editable character proportions and reusable rig templates.
- [ ] Rig preset export/import.

## 3. Animation preview and choreography
- [x] Deterministic Canvas 2D skeletal renderer for VECTOR and RAZE.
- [x] Beat actions compile to dash, dodge, block/parry, recoil, kick, jump, clash and strike poses.
- [x] 24 FPS timeline and fast real-time playback defaults.
- [x] Dash trails and impact effects from active beat data.
- [x] Shared joint geometry used by renderer, IK and collision diagnostics.
- [x] Inter-character segment proximity and head-to-limb collision diagnostics.
- [x] Optional collision overlay in the canvas.
- [~] Collision overlay is diagnostic only; it does not resolve collisions or infer semantic hits.
- [ ] Hitbox/hurtbox authoring and contact-point validation.
- [ ] Automatic knockback and collision response.
- [ ] Smear-frame generation and action-specific impact holds.
- [ ] Camera tracks and environment collision.
- [ ] Manual pose library and reusable combo presets.

## 4. Timeline and editing
- [x] Scene tabs and beat timeline.
- [x] Rig keyframe tracks for both characters.
- [x] Select a rig key by clicking a timeline marker.
- [x] Edit beat timing and text.
- [x] Add scene and beat; new scene creation is capped at 6 scenes / 60 seconds, and a scene is capped at 32 beats.
- [x] Adding a beat preserves manually edited rig keys until explicit rebuild.
- [x] Undo/redo project history (up to 100 snapshots).
- [x] `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, and `Ctrl/Cmd+Y` shortcuts outside text inputs.
- [x] Canvas drag is grouped as one undo transaction.
- [x] Multi-select rig keyframes across VECTOR and RAZE lanes with Shift-click.
- [x] Remove a key from a multi-selection with Ctrl/Cmd-click on a timeline marker.
- [x] Drag a selected timeline marker to retime the entire group by a shared frame delta.
- [x] Preserve relative keyframe spacing during group retiming.
- [x] Reject retiming that collides with stationary same-actor keys or crosses scene bounds.
- [x] Copy selected keyframes into a transient in-app clipboard (deep pose and foot-lock clone).
- [x] Paste keyframe groups at the playhead with new IDs and preserved actor/frame offsets.
- [x] Shift pasted groups forward to the next free actor/frame slots; fail cleanly if no room remains.
- [x] `Ctrl/Cmd+C` and `Ctrl/Cmd+V` shortcuts while the Rig panel is active.
- [ ] Delete, duplicate and reorder scenes.
- [ ] Delete, duplicate and reorder beats.
- [ ] Drag-and-drop beat retiming.
- [ ] Multi-select and copy/paste beats.
- [~] Browser pointer interactions require verification in Chrome/Edge.

## 5. Persistence and export
- [x] Browser localStorage autosave.
- [x] Wait for hydration before enabling autosave, preventing default state from overwriting an existing project on startup.
- [x] Back up malformed project JSON to a recovery key before skipping it; block autosave if a safe recovery backup cannot be made.
- [x] Enforce a true 5 MiB UTF-8 byte limit in both project restore parsing and autosave; multibyte text cannot bypass it.
- [x] Reject known Groq API-key placeholders in health and generation routes.
- [x] Read v1 and v2 storage namespaces as fallbacks; new writes use v3.
- [x] Persist per-scene rig keyframes and optional foot anchors.
- [x] Validate stored scenes, beats, IDs, actor/frame uniqueness, non-overlapping beat intervals, pose ranges and foot-anchor bounds.
- [x] Treat scene frame totals as authoritative project duration; reject non-whole-second project totals and stale duration metadata.
- [x] Keep legacy keyframes without `footLocks` valid.
- [x] Dedicated offscreen Canvas export draws every frame of the active scene at 24 FPS.
- [x] Prefer manual `captureStream(0)` / `requestFrame()`; fall back to automatic `captureStream(24)`.
- [x] Export label and dimensions match the actual 960×540 canvas output.
- [~] Browser WebM capture needs runtime verification in Chrome/Edge.
- [ ] Project JSON import/export.
- [ ] Render entire storyboard in one output.
- [ ] MP4 and GIF export.
- [ ] Audio/SFX timeline and mixing.
- [ ] Cloud database, authentication and project sync (requires separate architecture decision).

## 6. Deployment and quality assurance
- [x] Vercel-compatible Next.js architecture retained.
- [x] No new runtime dependencies introduced by the v0.4.6 audit fixes.
- [x] Generation route sets Vercel `maxDuration = 60` seconds, exceeding the 45-second Groq timeout.
- [x] `npm test` aggregates eight suites: TS/TSX syntax, rig/keyframe, project storage, storyboard normalizer, beat timeline, security config, Groq model config and Vercel deployment config.
- [x] `npm run lint` clearly aliases the TypeScript no-emit check; ESLint is not configured in this starter.
- [x] Baseline security headers configured in `next.config.ts`.
- [~] `npm install` could not complete in the source-authoring environment because npm registry access timed out.
- [~] Whole-app `npm run typecheck` and `npm run build` must be run after dependency installation in the owner's environment.
- [ ] Verify app runtime in Chrome and Edge.
- [ ] Test drag handles, foot pinning, collision overlay and undo/redo in browser.
- [ ] Test project reload from v1/v2 local data and v3 foot locks.
- [ ] Test WebM capture and live Groq generation.
- [ ] Verify production Vercel deployment and all environment variables.
- [ ] Add Playwright editor tests.
- [ ] Add dependency/security audit to CI.

## v0.4.6 audit acceptance criteria
- [x] Fix neutral stance/reset/footwork beats compiling as accidental attacks or recoil.
- [x] Preserve guard arms and kick legs in composite guard-and-counter-kick beats.
- [x] Reserve at least three frames for every normalized beat.
- [x] Keep duplicate scene/beat IDs within the 96-character schema limit.
- [x] Startup autosave cannot run before localStorage hydration has completed.
- [x] Production generation endpoint refuses to run without a sufficiently long shared access code.
- [x] Groq health status and generation endpoint reject known example API-key placeholders instead of reporting them as configured.
- [x] Keyframe group paste rejects invalid/duplicate IDs; retiming rejects non-finite frame deltas.
- [x] Request size and provider wait are bounded; provider error detail is not echoed to the browser.
- [x] Groq strict Structured Outputs support is centralized and checked against the current model matrix, including Qwen 3.8 27B.
- [x] Groq schema contains only documented strict-mode core constraints; scene/beat count rules are enforced by Zod.
- [x] Generated scene frame counts sum to the exact requested total duration.
- [x] Generated beat ranges are non-overlapping and remain inside their scene.
- [x] Saved projects reject duplicate scene/beat/keyframe IDs, overlapping beats, duplicate actor/frame pairs, fractional project duration and out-of-stage coordinates.
- [x] Invalid local project JSON is backed up before it is skipped; autosave fails closed if recovery cannot be preserved.
- [x] Scene and beat creation have explicit bounds.
- [x] WebM export draws all frames from the active scene on an offscreen canvas; it no longer relies on a timeout-only preview playback.
- [x] Export resolution is accurately described as 960×540.
- [x] Documentation records current implementation, known limits and verification status.
- [x] Audit report records inspected areas, fixed findings, remaining limitations and exact test results.
- [x] Vercel maxDuration / Groq timeout relationship is covered by a deployment-config regression test.
- [~] Full app build, browser export, live Groq and Vercel deployment remain unverified.

## Known limitations
1. The rig is a 2D line-segment skeleton, not a deformable mesh or 3D rig.
2. Two-bone IK is an endpoint solver; it does not solve full-body balance, toe/heel roll or automatic walking cycles.
3. Foot pins use world-space points. When both feet are pinned, root movement may be heavily constrained to prevent foot sliding.
4. Collision detection is approximate and visual only; it does not generate semantic hit confirmation, damage, knockback or physical resolution.
5. Beat-to-keyframe compilation is keyword-based and heuristic; an animator must review poses.
6. Motion paths are straight polylines; spline editing is not implemented.
7. WebM export is active-scene-only and browser MediaRecorder-based. It is not a whole-film MP4 renderer and contains no audio mix.
8. Projects are localStorage-only. Clearing browser data can remove them.
9. The access code is a shared gate, not accounts or a persistent rate limiter.
10. Full dependency install, Next.js build, browser interactions, live Groq and Vercel deployment are not verified in this environment.

## Verification recorded for v0.4.6

Checks actually completed in the source-authoring environment:
- [x] `npm test`: passed all eight suites (source syntax, rig/keyframes, project storage, storyboard normalization, beat timeline, security configuration, Groq model configuration and Vercel deployment config).
- [x] `tsc -p tsconfig.core-audit.json --pretty false`: strict isolated typecheck passed for the core rig, geometry, keyframe, storage, storyboard, beat, security and Groq modules.
- [x] Temporary isolated UI typecheck with ambient Next/React stubs passed. This does not replace typechecking against the real installed dependency declarations.
- [x] ZIP integrity checked after packaging.
- [!] `npm install` could not complete because npm registry access timed out in the source-authoring environment.
- [~] Full dependency-backed whole-app typecheck, Next.js production build, Chrome/Edge interaction testing, actual MediaRecorder WebM playback, live Groq generation and Vercel deployment remain unverified.
- [x] `AUDIT_REPORT.md` documents what was checked, what was fixed and which checks remain blocked.

## Recommended next execution order (v0.5)
1. Install dependencies on the owner's Windows machine; run `npm test`, `npm run typecheck` and `npm run build`; fix any real dependency-backed errors.
2. Browser-test startup hydration, project reload, multi-select, group drag, paste, undo/redo and canvas handle editing in Chrome/Edge.
3. Validate full active-scene WebM output, duration and frame pacing in supported browsers.
4. Add editable hitbox/hurtbox shapes and semantic contact targets.
5. Add optional collision-driven recoil/knockback suggestions.
6. Add spline motion paths, tangents and more accurate motion arcs.
7. Add pose library, reusable combos, beat CRUD and scene duplicate/reorder.
8. Add project JSON export/import before deciding cloud persistence.
9. Add full-story render and audio synchronization only after the active-scene renderer is proven stable.
