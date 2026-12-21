# STICKFORGE AI 2.2.0 — Personal Studio and Animation Quality Audit

- Baseline: `2.1.3` source archive.
- Resulting source version: `2.2.0`.
- Scope: personal UI, navigation, cloud/access-code removal, provider-key transport, media proxy authorization, storyboard defaults, motion classifier, guard poses, animation prompt, browser export timing, syntax and deterministic regression suite.

## Executive summary

The 2.2.0 working tree implements the requested personal-workspace direction: redesigned studio styling, a Groq key field with verify/save/remove, optional media-provider key fields, and removal of shared access-code and cloud-account complexity. The user's supplied WebM was inspected independently; it has 337 decoded video frames, 1920×1080 resolution and packet timestamps spanning approximately 19.876 seconds. This is about 17 frames per second on average, rather than the intended 24 FPS. Its contact sheet also shows repeated near-horizontal idle poses, small-amplitude limb movement and minimal environmental/camera storytelling.

The updated exporter requests `captureStream(24)` and uses an elapsed-time render clock. This source change is not proof that a browser/device will sustain 24 FPS; new decoded export must be checked in Chrome and Edge.

## 1. Product and UI changes

- New personal studio layout and dark workspace visual system.
- Main navigation focuses on AI Director, Rig & Keyframes, Combat & Shots, Characters, Assets & Effects, Audio and Settings.
- Removed Cloud Sync UI, Supabase account flows, cloud API routes, Supabase helpers/schema and Cloud Sync tests.
- Removed shared `STICKFORGE_ACCESS_CODE` requirement and header from the active API flow.
- Retained local project autosave, portable `.stickforge` files and editor tools.

Design references used for principles, not replication:
- Rive Inspector is selection-contextual and appears as a right-side property panel: https://rive.mintlify.dev/docs/editor/interface-overview/inspector
- Adobe Animate Timeline organizes artwork by layers and frames: https://helpx.adobe.com/animate/desktop/workspace-and-workflow/timeline.html
- Blender Grease Pencil supports object motion, frame-by-frame drawing, deformation and inherited animation: https://docs.blender.org/manual/en/5.0/grease_pencil/animation/introduction.html

## 2. Personal API key model

- Groq key is entered, verified, saved and removed in Settings.
- Optional OpenRouter, Runway and ElevenLabs keys are saved separately in browser `localStorage`.
- Keys travel via provider-specific request headers to same-origin API routes.
- Keys are not included in autosave JSON or `.stickforge` files.
- Active AI/media proxy routes do not fall back to server-side billable provider keys.
- The UI discloses that `localStorage` is readable by the browser profile owner and same-origin script; it is convenience storage, not a secret vault.
- No shared login, access code or account system remains in the 2.2.0 active path.

## 3. Animation and export improvements

- Default storyboard is rebuilt as four 120-frame scenes (20 seconds at 24 FPS) and 28 action beats with more explicit attacks, defense, footwork, camera changes and environment actions.
- Legacy `actor="both"` stance/reset beats no longer automatically classify as clash.
- Explicit movement metadata takes priority over incidental words such as "reset".
- Guard pose uses bent raised arms to avoid the former horizontal T-pose.
- Fixed a frame-zero overwrite: the first beat's anticipation key could replace the standalone opening guard with a neutral arm pose. The compiler state now starts from facing-aware guards, and the default storyboard regression verifies both opening fighters.
- Fixed target-reaction fallback after changing the initial pose: AI target snapshots are judged against the neutral rig, not the compiler's seeded guard. A neutral AI snapshot can no longer erase the deterministic knockback/recoil response.
- Groq prompts now specify root movement, weight transfer, hip/torso rotation, limb counterbalance, and distinct anticipation → acceleration → contact → follow-through → recovery phases.
- Browser export renders to a separate 1920×1080 canvas and requests 24 FPS capture with elapsed-time deadlines.

**Known limitation:** the underlying animation system remains a 2D line-segment skeletal rig with procedural poses and interpolation. It is not hand-drawn animation, a learned motion model or a full rigid-body solver. The changes improve prompt structure, default choreography and motion classification, but do not justify claiming that film quality is equal to professional hand-animated work.

## 4. Verification evidence

In this source tree:
- `npm test`: PASS across **29 test scripts** invoked by the package pipeline, including the new default-storyboard contract test.
- Source syntax scan: PASS (52 TypeScript/TSX modules plus one declaration file; zero syntax diagnostics).
- Motion, rig/IK, target-reaction fallback, opening guard, full-film storyboard, project persistence, scene operations, combat, VFX, camera, environment, audio and media-pipeline regressions: PASS.
- Media key authorization runtime tests: PASS; a configured server environment key is not used when the browser header is absent.
- Local import graph: PASS — 83 source/script modules and 11,724 code lines inspected, 106 local imports, zero unresolved local imports (108 total files in the packaged source tree).
- Secret-file scan: no `.env`, `.env.*`, API-key, API-secret or credential files found in the source tree; no recognizable hardcoded provider-key literal detected.
- `tsc --noEmit -p tsconfig.core-audit.json --pretty false`: PASS (strict isolated core check; includes the modified motion and rig engine modules).
- `node scripts/check-build-runtime.cjs`: PASS — Node.js 22.16.0 matches the project's 22.x runtime.
- `npm run typecheck`: BLOCKED — required installed dependencies/types (`next`, `react`, `zod`, `@types/node`) are absent. The resulting missing-module/JSX-type diagnostics cannot be treated as source defects or as a passing full-app typecheck.
- `npm run build`: BLOCKED — `next: not found` because `node_modules` is absent. No `package-lock.json` is included or fabricated.

## 5. Not verified / release gates

- Full dependency-backed `npm run typecheck` and `npm run build` require installed Next.js/React/Zod/Node packages and a real lockfile; both commands were attempted and are currently blocked by missing `node_modules`.
- Chrome/Edge playback, actual export frame cadence, WebM/MP4 codec support and audio/video sync are not verified by Node regression tests.
- Live Groq, OpenRouter, Runway and ElevenLabs calls are not run without the owner's provider accounts/keys.
- Vercel Preview/Production deployment is not run.
- The uploaded 337-frame WebM is the prior sample; no claim is made that this source has already produced a new verified 24 FPS film.

**Release decision: SOURCE REGRESSION PASS (29/29); STRICT CORE CHECK PASS; FULL APP BUILD, PRODUCTION AND BROWSER EXPORT CONDITIONAL.**
