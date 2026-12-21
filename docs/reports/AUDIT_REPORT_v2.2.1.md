# STICKFORGE AI v2.2.1 — Whole-Project Source Audit

- **Baseline archive:** `STICKFORGE_AI_v2.2.0_PERSONAL_STUDIO.zip`
- **Baseline SHA-256:** `113243358ef81e28093829c27318dc0ed187a9caa6425f7c165a527e8464c8b4`
- **Resulting source version:** `2.2.1`
- **Audit date:** 2026-12-21
- **Decision:** SOURCE REGRESSION PASS; PRODUCTION / BROWSER ACCEPTANCE CONDITIONAL.

## 1. Scope

The v2.2.0 ZIP was integrity-checked, extracted and used as the source baseline. The recheck covered the complete source tree and handover documentation, with focused review of:

- Studio UI, navigation, Settings and browser-local API-key lifecycle.
- Project autosave, migration, portable `.stickforge` import/export, scene edits and undo/redo contracts.
- Storyboard generation, request validation, Groq response parsing and auxiliary AI calls.
- Rig/keyframe compiler, IK, foot planting, motion phases, combat contact/reaction, camera and environment interactions.
- Audio cue scheduling, audio generation routes and full-film browser export logic.
- OpenRouter image generation/editing/Vision, Runway task submission/poll/download, and ElevenLabs Foley routes.
- Security headers, provider authorization, body-size limits, deployment configuration, CI configuration, source syntax and local import graph.

The final working tree contains **110 files**. The TypeScript/TSX/JavaScript/CommonJS source and test scripts total **12,008 lines**. The parser-based import/dependency scan covered **85 source/script modules**, counted **114 local imports**, verified all **5 external packages** against `package.json`, and found **zero unresolved local paths**.

## 2. Findings fixed in this audit

### 2.1 Unbounded upstream provider JSON

Several provider routes previously consumed JSON using `response.json()`. That allowed an upstream response to be fully buffered before the application checked its size.

**Fix:** added `lib/bounded-response.ts` with streamed byte counting, early rejection from a valid oversized `Content-Length`, hard enforcement when the header is missing or incorrect, cancellation after overflow, fatal UTF-8 decoding and JSON parsing only after the byte cap is satisfied. Applied bounded parsing to:

- Groq storyboard generation and auxiliary Groq calls.
- OpenRouter image generation, image editing and Vision QA.
- Runway task submission and task polling.
- ElevenLabs error JSON responses; successful audio bodies already use a 3 MiB streaming cap.

Dedicated regression coverage verifies valid/malformed JSON, declared and streamed over-limit responses, and early cancellation. Incoming request-body readers also cancel immediately when an oversized declared `Content-Length` allows early rejection.

### 2.2 Vision sample-frame contract

The UI samples up to five rendered frames, but the API schema previously allowed more frames and did not guarantee temporal order.

**Fix:** Vision QA now accepts 2–5 frames and rejects duplicate or non-increasing frame indexes. Its prompt describes those samples as temporally ordered and instructs the model not to invent unseen in-between motion.

### 2.3 API-key UI validation mismatch

The UI previously treated any non-empty Groq string as connected, while the server rejected empty/example/placeholder keys. A saved placeholder could therefore produce a false “connected” state.

**Fix:** the UI now uses the same `isGroqApiKeyConfigured` validation as the server and rejects placeholder values before saving. A regression assertion covers both status and save behavior.

### 2.4 Documentation and source cleanup

- Corrected stale media-panel wording that incorrectly directed users to configure provider keys on the server.
- Consolidated duplicate bounded-response imports in the ElevenLabs route.
- Removed the empty temporary source file and generated TypeScript build cache from the final source tree.
- Updated current task/changelog/audit evidence to distinguish source tests from unavailable full build and browser verification.

## 3. Personal API-key and security review

The active personal-use path has no sign-in, Supabase Cloud Sync or shared access-code gate. Groq and optional OpenRouter/Runway/ElevenLabs keys are loaded from browser `localStorage` and forwarded in provider-specific request headers to same-origin API routes.

Reviewed behavior:

- Server routes accept the matching browser-supplied key and do not fall back to billable provider secrets in server environment variables.
- Keys are not part of project autosave JSON or exported `.stickforge` project data.
- Health responses do not return keys or inspect billable server-side key variables.
- Key placeholders and oversized key headers are rejected.
- Settings discloses that `localStorage` is readable by same-origin script and by anyone controlling the browser profile. It is convenience storage, not a secure secret vault.
- A public deployment can still be opened by other people. They must provide their own keys; do not store the owner's provider keys as public deployment environment variables.

File-name scan found no `.env`, API-key, API-secret or credential-named files in the source tree. This is not a substitute for a dedicated repository secret scanner or review of Git history.

## 4. Animation and export review

The source includes a four-scene / 480-frame / 20-second default storyboard with 28 beats, guard-first opening poses, six action phases, eight combat styles, target reactions, camera progression and environment interactions. Regression coverage verifies the storyboard contract, motion classification, rig geometry, contact/reaction fallback, scene quality and camera bounds.

**Important quality limitation:** the runtime remains a deterministic 2D line-segment skeletal rig with numeric pose snapshots, procedural interpolation and Canvas VFX. It is not hand-drawn frame-by-frame animation, a learned motion model or a full rigid-body physics simulator. Procedural prompts and a more varied default storyboard do not establish parity with professional hand-animated work such as Alan Becker's films.

The exporter uses a dedicated 1920×1080 canvas and requests `captureStream(24)` with an elapsed-time render clock. It can skip visual poses when the browser main thread falls behind and reports skipped frames. Requesting a 24 FPS capture track is **not proof** that a browser/device records exactly 24 unique decoded frames per second. The previously supplied sample video had 337 decoded frames across approximately 19.876 seconds (about 17 FPS on average); no new v2.2.1 film has been rendered and decoded in this environment.

## 5. Verification evidence

| Check | Result | Evidence / limitation |
|---|---|---|
| Original v2.2.0 ZIP integrity | PASS | SHA-256 matched supplied sidecar; ZIP test passed before patching. |
| `npm test` | PASS | 31/31 test scripts, including syntax, import graph, bounded responses, motion, rig, storage, scene, audio, camera, media and generation contracts. |
| Source syntax | PASS | 52 TypeScript/TSX modules plus one declaration file; zero parser diagnostics. |
| Local import/dependency graph | PASS | 85 source/script modules, 114 local imports, 5 external packages all declared, zero unresolved paths. |
| Core strict TypeScript | PASS | `npx --no-install tsc --noEmit -p tsconfig.core-audit.json --pretty false`. |
| Node runtime guard | PASS | Node.js 22.16.0, expected 22.x. |
| CSS parse | PASS | `app/globals.css` parsed with PostCSS; 526 CSS rules. |
| Secret-named files | PASS | No `.env`, API-key, API-secret or credential-named files detected in source tree. |
| Full-app `npm run typecheck` | BLOCKED | `next`, React, Zod and Node typings are absent because dependency installation could not complete. Missing-module/JSX diagnostics are not counted as source-pass evidence. |
| `npm run build` | BLOCKED | `next: not found`; `node_modules` is absent. |
| `npm install` | BLOCKED | npm registry DNS returned `EAI_AGAIN` resolving `registry.npmjs.org`. No `package-lock.json` was fabricated. |
| Chrome / Edge UI and export E2E | NOT RUN | Requires a built app and browser-run acceptance. |
| Decoded video cadence and A/V sync | NOT VERIFIED | No new v2.2.1 film was produced in this environment. |
| Live Groq / OpenRouter / Runway / ElevenLabs | NOT RUN | Requires the owner's provider keys, account quota and live network access. |
| Vercel Preview / Production | NOT RUN | Requires the owner's GitHub/Vercel project and deployment settings. |

## 6. Release decision

**Source regression status: PASS (31/31). Strict isolated core check: PASS.**

**Production status: CONDITIONAL / NOT CERTIFIED.** A reproducible package install, real `package-lock.json`, dependency-backed full typecheck, Next.js build, Chrome/Edge E2E, new decoded film inspection, live provider calls and Vercel Preview remain mandatory release gates.

Do not describe this release as production-verified or claim the exported animation has reached Alan Becker-level quality until those gates and visual acceptance checks pass.
