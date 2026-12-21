# STICKFORGE AI v2.2.2 — Whole-Project Code and Logic Audit

- **Audit date:** 2026-12-21
- **Baseline:** `STICKFORGE_AI_v2.2.1_FULL_AUDITED.zip`
- **Resulting source version:** `2.2.2`
- **Scope:** full source archive, 11 API routes, React studio/editor/media UI, rig and combat compiler, project persistence, audio timeline, media-provider proxies, browser export, release docs and test harness.
- **Decision:** source regression and isolated core checks PASS; full application build and production acceptance remain CONDITIONAL / NOT VERIFIED.

## 1. Baseline integrity

The supplied v2.2.1 ZIP sidecar SHA-256 matched the archive. `unzip -tq` reported no compressed-data errors. The archive was extracted and used as the only code baseline; prior audit summaries were not treated as test evidence.

## 2. Concrete issues found and corrected

### 2.1 Rendered-frame Vision QA omitted the OpenRouter key

The Studio-level `Analyze rendered frames` action posted to `/api/media/vision` without the `x-openrouter-api-key` header, although the route authorizes only browser-supplied OpenRouter credentials. The action therefore failed with 401 even when the user had saved a key. The Studio request now includes the same key header as the media panel. Regression coverage checks the header contract.

### 2.2 Scene-local Foley was exported against the film clock

Foley `startFrame` is stored relative to its owning scene, but the exporter previously interpreted it as an absolute film frame. A clip on a later scene could play near the beginning of the film. Added `lib/audio-track-timing.ts` to resolve scene ID to the current cumulative frame offset at export time. Scene reordering now preserves clip ownership and placement.

### 2.3 Foley became invisible after deleting its owner scene

A clip whose `sceneId` no longer existed was omitted from the active scene list and could no longer be managed. The Audio Timeline now displays unassigned session clips and offers reassignment to the active scene or removal. Clips are not silently discarded.

### 2.4 Unsupported/corrupt imported audio could abort the film export

`decodeAudioData` failure propagated to the full export catch path. Each imported track is now decoded independently; a failed track is skipped, its name is collected for a visible warning, and other tracks/video continue.

### 2.5 Runway Seedance 2.5 prompt could exceed provider limits

The old UI allowed a 2,000-character prompt and then appended a scene-continuity note. Runway documents `promptText` as 1–1,000 UTF-16 code units. The UI and API route now enforce 1,000; `lib/runway-prompt.ts` prioritizes the user's text, budgets scene context into the remaining space and avoids splitting a surrogate pair. The combined prompt is bounded after context is appended. See the official [Runway API reference](https://docs.dev.runwayml.com/api/) and [Seedance API guide](https://docs.dev.runwayml.com/guides/using-the-api/).

### 2.6 Export could stop without drawing the final valid frame

A delayed main-thread loop could resume at or beyond the nominal film end. Added `getDueExportFrame` to clamp the resolved frame to `filmFrames - 1`, and regression cases cover an on-time frame, a late frame, an overrun and invalid inputs.

### 2.7 Oversized Runway video downloads did not release the response body early

The video-task proxy and browser download client rejected assets whose declared `Content-Length` exceeded 180 MiB, but returned without cancelling the response body. Both sides now cancel the body on early rejection; the server also cancels when the response body is unavailable. Regression assertions cover both server and browser cancellation paths.

### 2.8 Regression harness had stale assumptions

The bounded-response test did not resolve the `@/lib/security` alias when loading `lib/media-server.ts`. The generation-contract test still matched an obsolete inline frame formula after the exporter had moved to `getDueExportFrame`. Both harness defects were corrected. A new Runway prompt suite covers the 1,000 UTF-16-unit boundary, context budgeting and surrogate safety.

## 3. Verification executed in this environment

| Check | Result | Evidence |
|---|---|---|
| Baseline archive SHA-256 | PASS | Sidecar matched v2.2.1 archive |
| Baseline ZIP integrity | PASS | `unzip -tq` |
| `npm test` | PASS | 34/34 test script commands completed |
| Source syntax | PASS | 55 TS/TSX modules + 1 declaration file; zero syntax diagnostics |
| Import/dependency graph | PASS | 91 source/script modules; 121 local imports; 5 external packages declared; 0 unresolved paths |
| Strict isolated core TypeScript | PASS | `tsc --noEmit -p tsconfig.core-audit.json --pretty false` exit 0 |
| Runtime guard | PASS | Node.js 22.16.0 satisfies `22.x` |
| CSS parse | PASS | 530 rules, 1,923 declarations, 12 at-rules; 53,738 bytes |
| Secret-file scan | PASS | No `.env`, `.env.*`, `apikey.txt` or `api-key.txt` in the source tree |
| Source inventory | INFO | 117 files; 12,312 lines across `app`, `components`, `lib` and `scripts` code/test files |

The 34 test commands cover syntax/import graph, bounded requests/responses and early video-body cancellation,  motion engine, default storyboard, rig/IK, project storage, storyboard normalization, beat timeline/metadata, audio cues/engine/timing, key validation, Groq model config, generation/deployment contracts, VFX, project files, scene operations, advanced toolkit, combat/combo logic, GIF encoder, proportions, AI review, scene quality/composition, sprite sheet, director skills, camera, environment motion, media provider contracts, video export timing and Runway prompt limits.

## 4. Checks attempted but blocked

- `npm run typecheck` was attempted. It cannot complete because dependencies and type packages are absent (`next`, `react`, `zod`, `@types/node`, etc.); resulting missing-module/JSX/implicit-any diagnostics are cascading from those absent packages and are not accepted as a dependency-backed typecheck result.
- `npm run build` was attempted. The Node 22 prebuild guard passed, but Next.js build stopped with `next: not found` because `node_modules` is absent.
- `npm install --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=20000` was attempted and failed with `EAI_AGAIN` resolving `registry.npmjs.org`.
- No `package-lock.json` was fabricated.
- Chrome/Edge browser E2E, actual MediaRecorder decoding/frame cadence, A/V sync, live Groq/OpenRouter/Runway/ElevenLabs requests and Vercel Preview/Production deployment were not run.

## 5. Remaining risks and product limits

- The renderer remains a 2D line-segment skeletal rig with procedural poses and keyframe interpolation. It is not hand-drawn frame-by-frame animation, a learned motion model, optical-flow temporal QA or a full rigid-body physics simulator.
- `captureStream(24)` is a requested track cadence, not proof that every browser/device encodes 24 unique frames each second. A new export must be decoded and inspected on Chrome and Edge.
- Browser-local API keys are stored in `localStorage`. This is convenient for single-user use, but same-origin script execution, malicious extensions or access to the browser profile can read them. Do not use the app in a shared browser profile; rotate a key if exposed.
- External media providers incur separate usage/charges and were not live-tested during this audit.

## 6. Release decision

**v2.2.2 is source-audited and regression-tested, but not production-certified.** Keep full typecheck/build, browser export QA, live provider verification and Vercel deployment as mandatory release gates. Do not describe those gates as passed until their evidence is available.
