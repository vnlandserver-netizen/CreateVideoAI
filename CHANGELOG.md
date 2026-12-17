# Changelog

## 0.4.6 — Full-Source Audit Follow-up & Vercel Runtime Alignment

- Add the App Router `maxDuration = 60` route configuration to the Groq generation endpoint, leaving headroom above its 45-second upstream request timeout on Vercel Functions.
- Add `test:deployment-config` to assert the Vercel function budget exceeds the Groq timeout and remains within the 60-second Hobby-compatible limit.
- Reconcile README, AGENT, TASK and audit verification inventories to include all eight regression suites.
- Package the audited source as v0.4.6; no new runtime dependencies were introduced.
- Full dependency-backed Next.js build, browser interactions, live Groq and deployed Vercel behavior remain owner-side verification items because npm registry access was unavailable in the authoring environment.

## 0.4.5 — Choreography Compiler & Timeline Quality Fixes

- Treat stance, ready, reset, hold and footwork beats as neutral poses instead of incorrectly compiling them into default punches/recoil.
- Compile composite guard-and-kick beats into a combined guard-arm and kick-leg pose instead of dropping the kick.
- Reserve at least three frames for every normalized beat so preparation/action/recovery key poses do not collapse into one frame.
- Keep deduplicated scene and beat IDs within the 96-character schema limit, including repeated maximum-length IDs.
- Add regression cases for neutral two-character beats, composite guard-kick choreography, minimum beat duration and long duplicate IDs.
- Re-run the full audit test suite and isolated core/UI/API type checks; the real dependency-backed Next.js build remains unverified because npm registry access timed out.

## 0.4.4 — Audit Regression Fixes & Credential Accuracy

- Enforce the same 5 MiB UTF-8 byte ceiling during project restore parsing and autosave; multi-byte text cannot bypass the project size guard.
- Reject common Groq API-key placeholders in the health endpoint and generation route so example values are not reported as configured credentials.
- Fix the source syntax regression test to parse TypeScript declaration files directly rather than passing `.d.ts` files into `transpileModule`.
- Reject invalid/non-finite keyframe retime input and clipboard paste IDs that are blank, duplicated or already in use.
- Add regression coverage for multi-byte UTF-8 project payloads, Groq API-key placeholders and keyframe ID/frame guards.
- Correct the studio language metadata to Vietnamese and label the Groq status as “key configured” rather than implying a live provider connection.
- Reconcile `README.md`, `AGENT.md`, `TASK.md` and `AUDIT_REPORT.md`; correct the repository tree and test inventory.

## 0.4.3 — Audit Follow-up & Restore Safety

- Reject non-JSON request content types at the Groq generation endpoint with HTTP 415.
- Raise the completion output budget to 8,000 tokens, remaining below the current Qwen 3.8 27B documented 16,384-token output ceiling.
- Prevent local autosave from replacing the last restorable project with a serialized snapshot larger than the 5 MiB UTF-8 restore parser limit.
- Add a repeatable TypeScript/TSX syntax suite and include it in `npm test`.
- Clarify that `npm run lint` is a TypeScript no-emit alias; ESLint is not configured.
- Add a detailed `AUDIT_REPORT.md` and update all handover documents to v0.4.3.

## 0.4.2 — Full-source Audit Repair

- Corrected Groq Structured Outputs configuration: current allowlisted models (GPT-OSS 20B/120B and Qwen 3.8 27B) use strict mode.
- Removed unconfirmed array-size keywords from the strict Groq JSON Schema; Zod enforces scene and beat counts after parsing.
- Centralized model allowlisting and strict-mode support in `lib/groq-config.ts`.
- Added validation for exact VECTOR + RAZE membership, generated scene/beat limits, saved beat non-overlap and whole-second project totals.
- Restored projects now derive duration from scene frames instead of trusting stale saved metadata.
- Added malformed-project recovery backup and autosave fail-closed behavior when recovery cannot be preserved.
- Rejects common access-code placeholders, trims Groq API keys and caps access-code headers at 512 characters.
- Added Groq-config regression tests and expanded project/security test coverage.
- Updated README, AGENT, TASK, architecture notes and audit report with exact verification limits.

## 0.4.1 — Full-source Audit Hardening & Scene Export

- Fixed startup autosave ordering: the editor now completes localStorage hydration before its autosave effect is allowed to write.
- Made the production Groq generation route fail closed unless `STICKFORGE_ACCESS_CODE` is configured with at least 16 characters; access-code comparison is timing-safe.
- Added a 16 KiB request-body cap, 45-second Groq timeout and sanitized provider-facing errors.
- Selected Structured Outputs strictness by Groq model compatibility: strict for GPT-OSS 20B/120B, non-strict JSON Schema mode for Qwen 3.8 27B.
- Normalized AI-generated scene frame totals to the exact requested project duration and removed overlapping beat intervals.
- Added runtime validation for saved projects: unique scene IDs, unique keyframe IDs, actor/frame uniqueness, bounded pose values and foot anchors, and bounded text fields.
- Limited new scene creation to six scenes / 60 seconds and a maximum of 32 beats per scene.
- Reworked WebM export to draw every active-scene frame on a dedicated offscreen 960×540 canvas at 24 FPS, preferring manual capture frames where supported.
- Added baseline HTTP security headers in `next.config.ts`.
- Added regression tests for local project storage and storyboard time normalization; aggregate command is `npm test`.
- Updated `README.md`, `AGENT.md`, `TASK.md` and architecture notes with audit fixes and verification limits.

## 0.4.0 — Keyframe Group Editing & Timeline Workflow

- Added deep-copy clipboard helpers for rig keyframes, including pose and optional world-space foot-lock anchors.
- Added group paste at the playhead with fresh IDs, preserved relative timing, actor lanes and conflict-avoidance shifting.
- Added multi-selection across VECTOR and RAZE keyframe lanes (Shift-click to add; Ctrl/Cmd-click to remove).
- Added horizontal drag-to-retime for a single key or selected group while preserving relative frame offsets.
- Retime rejects frame collisions with stationary keys and prevents moving outside scene bounds.
- Added in-app Copy/Paste buttons and Ctrl/Cmd+C / Ctrl/Cmd+V shortcuts while the Rig panel is active.
- Added dependency-light regression tests for clipboard deep-copy, group paste, relative timing, retime conflict handling and bounds.
- Updated project version and handover documentation to v0.4.0.

## 0.3.0 — Direct Rig Manipulation & Contact Tools

- Added direct canvas handles for root, head, elbows, hands, knees and feet while the preview is paused in the Rig panel.
- Added reusable 2-bone IK solvers for arms and legs, with a preferred-bend solution to reduce joint flipping.
- Added world-space left/right foot anchors stored per rig keyframe and evaluated between keys.
- Root dragging respects pinned-foot reach and clamps movement when the leg chain cannot physically reach the planted contact.
- Added a collision diagnostic overlay based on 2D segment/capsule proximity and head-to-limb checks. It is visual diagnostics only; it does not apply automatic hit reactions or physical resolution.
- Added project-level Undo/Redo with Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y and one history transaction for canvas drags.
- Bumped local project storage namespace to v3 while reading v2 and v1 namespaces as fallbacks.
- Expanded engine regression tests for arm IK, foot planting, root reach, collision diagnostics and direct canvas handle movement.

## 0.2.0 — Skeletal Rig & Keyframe Engine

- Replaced phase-driven character preview with a deterministic 2D line-segment skeletal renderer.
- Added per-character rig poses with root position, whole-skeleton rotation, upper-body/head pivots, arms, forearms, thighs and shins.
- Added beat-to-keyframe compilation with prep, action, impact and recovery poses.
- Added linear, ease-in, ease-out and ease-in-out interpolation.
- Added Rig editor with VECTOR/RAZE switching, key selection, add/delete, retiming and per-joint sliders.
- Added separate rig keyframe timeline lanes and optional root motion path overlay.
- Added rebuild-rig-from-beats workflow; manually edited rig keys are preserved when adding beats.
- Added v0.1 localStorage fallback migration and per-scene rig-key persistence.

## 0.1.0 — Foundation

- Initial Next.js studio, Groq storyboard generation, demo scenes, Canvas preview and active-scene WebM prototype.
