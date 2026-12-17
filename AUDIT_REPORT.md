# STICKFORGE AI — Full-source audit report

**Audited release:** `0.4.6`  
**Audit date:** 2026-12-18  
**Target:** Windows local development → GitHub → Vercel  
**Result:** Static-source and dependency-light regression audit completed. Full dependency-backed build and browser/provider runtime checks remain unverified.

## 1. Audit scope

The audit inspected the full tracked application source and project handover material, including:

- Next.js App Router pages, root layout, global styles and Next.js configuration.
- Groq generation and health API routes, request validation, strict Structured Outputs schema, model selection, access-code validation and environment-variable handling.
- Storyboard normalization, scene/beat timing, saved-project parsing and localStorage hydration/autosave behavior.
- Skeletal rig evaluation, keyframe compilation/interpolation, IK geometry, foot planting, collision diagnostics, keyframe group copy/paste/retiming and canvas pointer interactions.
- Canvas rendering, browser playback and active-scene WebM capture.
- Package scripts, runtime dependencies, environment template, Windows/GitHub handover documents and Vercel deployment notes.

## 2. Findings corrected

### P0 — Project persistence and production API safety

1. **Startup autosave ordering:** autosave is gated until local project hydration has completed, preventing the default demo project from overwriting an existing saved project.
2. **Malformed project recovery:** invalid saved JSON is copied to a `-recovery` key before the invalid active key is skipped. Autosave is blocked when a recovery copy cannot safely be created or an older recovery copy already exists.
3. **Oversized project restore mismatch:** restore parsing and autosave now enforce the same 5 MiB UTF-8 byte ceiling using `TextEncoder`, so multibyte strings cannot bypass the size limit. An oversized snapshot is not written, preserving the previous restorable save.
4. **Groq placeholder misreporting:** the health endpoint previously treated any non-empty value as a configured API key, including the `.env.example` placeholder. Health status and generation now reject known placeholder patterns. The UI now says “Groq key configured” instead of implying a live provider connection.
5. **Production Groq endpoint open by default:** production generation fails closed unless `STICKFORGE_ACCESS_CODE` is configured with at least 16 non-placeholder characters. Access-code comparison is timing-safe after byte-length equality. The access-code header is capped at 512 characters.
6. **Request resource bounds:** request bodies are limited to 16 KiB, request content type must be JSON, and Groq calls have a 45-second timeout.
7. **Secret handling:** the Groq key is read server-side, trimmed before use, and never returned by the health route. Common Groq API-key and access-code placeholders are rejected; access-code leading/trailing whitespace is rejected.

### P1 — AI output and timeline integrity

1. **Groq model capability mismatch:** model allowlist and Structured Outputs capability are centralized in `lib/groq-config.ts`. Current Groq documentation lists `openai/gpt-oss-20b`, `openai/gpt-oss-120b` and `qwen/qwen3.8-27b` as supporting strict Structured Outputs.
2. **Strict JSON Schema compatibility:** every object is closed with `additionalProperties: false` and declares all properties in `required`. Unconfirmed array-count keywords such as `minItems` and `maxItems` are not sent to Groq; Zod enforces the scene/beat count limits after parsing.
3. **Storyboard duration drift:** scene frame durations are normalized to the exact requested project duration at 24 FPS.
4. **Overlapping generated beats:** beat intervals are packed into non-overlapping `[startFrame, endFrame)` ranges while reserving at least three frames per beat.
5. **Saved-project inconsistency:** restored project duration is derived from the sum of scene frames, not stale top-level metadata. Non-whole-second totals, out-of-range timing/pose values, duplicate scene/beat/keyframe IDs, overlapping beats and duplicate actor/frame pairs are rejected.
6. **Timeline editing safeguards:** beat retiming, keyframe group paste and group retime use bounded frame ranges and conflict checks. Keyframe paste also rejects blank/duplicate IDs and non-finite destinations; group retime rejects non-finite deltas.
7. **Export resolution mismatch:** the visible stage and active-scene WebM export are both documented as 960×540 at 24 FPS. Export is explicitly described as active-scene-only, not full-film MP4.
8. **Completion budget:** Groq completion budget is 8,000 tokens. This remains below the current Qwen 3.8 27B model page's 16,384-token output limit.
9. **Neutral/composite choreography:** stance/reset/footwork beats no longer compile into accidental attacks or recoil; composite guard-and-kick beats retain both arm guard and kick-leg poses.
10. **Beat readability:** duration normalization reserves at least three frames for every beat, preventing prep/action/recovery keyframes from collapsing into a single frame.
11. **Identifier bounds:** deduplicated maximum-length scene/beat IDs are truncated before suffixing and remain inside the 96-character validation bound.
12. **Vercel function timeout:** generation route exports `maxDuration = 60` seconds, leaving headroom above the 45-second Groq request timeout; a deployment-config regression test checks this relationship.

### P2 — Repeatable verification and handover

1. Added `scripts/test-source-syntax.cjs` and made it the first suite in `npm test`.
2. Expanded `tsconfig.core-audit.json` to cover rig, geometry, keyframe tools, storage, beat scheduling, security and Groq configuration modules.
3. Fixed the syntax suite to parse declaration files correctly and added UTF-8 byte-limit / Groq placeholder regression cases.
4. Updated `README.md`, `AGENT.md`, `TASK.md`, `CHANGELOG.md` and `docs/ARCHITECTURE.md` to release `0.4.5`.
5. Added this report so another AI/developer can distinguish completed source work from unverified runtime work.

## 3. Regression results

Release v0.4.6 adds the Vercel route execution budget regression check; the underlying choreography and persistence fixes from v0.4.5 remain included.

The following commands completed successfully in the authoring environment:

```text
npm test
  test:syntax       PASS (19 TS/TSX modules + 1 declaration file)
  test:rig          PASS
  test:project      PASS
  test:storyboard   PASS
  test:beats        PASS
  test:security     PASS
  test:groq-config  PASS
  test:deployment-config PASS

Rig engine suite: 23 generated keys; IK, planted feet, collisions,
direct handles, easing, bounds, overlap and migration.
Keyframe tools suite: deep clipboard, group paste, relative offsets,
group retime, collision and bounds guards.

Vercel deployment configuration suite: PASS

Strict isolated core typecheck:
tsc -p tsconfig.core-audit.json --pretty false  PASS

Temporary isolated UI typecheck using ambient Next/React stubs: PASS
Temporary isolated API-route typecheck using ambient Next/Zod/Node stubs: PASS

The v0.4.5 regression cases also verify neutral two-character stance beats, combined guard-and-kick poses, at least three frames per normalized beat, and 96-character ID bounds.
ZIP archive integrity: PASS
```

The syntax pass covers 19 TypeScript/TSX modules plus `next-env.d.ts`. The temporary UI stubs are an approximation for syntax/structural checking only. They do not replace the actual installed Next.js and React declaration packages.

## 4. Checks not completed

The following are intentionally **not** marked as passed:

- `npm install` and a dependency-backed whole-app typecheck.
- `npm run build` / Next.js production build.
- Running the site in Chrome and Edge and testing pointer interactions, keyboard shortcuts, localStorage migration/recovery and actual playback.
- Measuring actual WebM duration, frame cadence, decoder compatibility and MediaRecorder behavior in supported browsers.
- A live Groq request using the project owner's API key and selected account/model permissions.
- A deployed Vercel build and live environment-variable test.

The source-authoring environment could not complete npm registry access. Run these checks on the owner's Windows machine after downloading the source archive and installing dependencies.

## 5. Known residual risks / architectural limits

- `STICKFORGE_ACCESS_CODE` is one shared secret, not authentication, user identity, project ownership or a durable rate limiter. Do not expose the deployment to multiple untrusted users as a production SaaS without adding durable rate limiting, sessions/authentication, quotas and abuse monitoring.
- Project persistence is browser `localStorage`; there is no cloud backup, database, import/export or account sync.
- Animation is a 2D line-segment skeleton with two-bone IK and heuristic beat-to-keyframe compilation. It is not full-body physics, deformable mesh animation or frame-by-frame hand drawing.
- Collision checks are diagnostics only; they do not infer semantic hits or automatically resolve collisions/knockback.
- WebM export covers only the active scene, uses browser `MediaRecorder`/Canvas capture and has no audio. Browser timing and codec support must be verified. MP4, GIF and full-film export are not implemented.
- Qwen 3.8 27B is marked **Preview** on its current Groq model page. Model IDs, model limits and Structured Outputs support can change; recheck provider docs before changing the allowlist.
- The project has no committed `package-lock.json`; `npm install` will resolve dependency ranges according to the package manifest and registry state. For repeatable deploys, generate and commit a lockfile from the owner's environment after a successful install.
- `npm run lint` is a TypeScript `--noEmit` alias. ESLint is not configured in this starter.

## 6. Owner-side verification steps

From the extracted project directory on Windows PowerShell:

```powershell
npm install
npm test
npm run typecheck
npm run build
npm run dev
```

Then verify:

1. Load `/` and `GET /api/health`.
2. Test the demo without Groq configured; verify the expected status/error messages.
3. Add a valid Groq key and a cryptographically random `STICKFORGE_ACCESS_CODE` of at least 32 characters to `.env.local`.
4. Generate an 8-second and a 60-second storyboard with each allowed model that is enabled for the Groq account.
5. Test save → refresh → restore, corrupt-storage recovery, and the oversized-snapshot guard.
6. Test IK handles, both foot pins, undo/redo, keyframe multi-select, drag retiming and group paste in Chrome/Edge.
7. Export a scene, then inspect the WebM duration, frame pacing, image dimensions and audio absence.
8. Deploy to Vercel with `GROQ_API_KEY`, `GROQ_MODEL` and `STICKFORGE_ACCESS_CODE` set in the correct environments. Never commit `.env.local`.

## 7. References checked for provider behavior

- Groq Structured Outputs: https://console.groq.com/docs/structured-outputs
- Groq Qwen 3.8 27B model page: https://console.groq.com/docs/model/qwen/qwen3.8-27b
- Groq API reference: https://console.groq.com/docs/api-reference

The source report reflects documentation checked on 2026-12-18. Provider support should be revalidated at the time of future model/API changes.
