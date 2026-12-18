# STICKFORGE AI v1.1.2 — Full Source Audit Report

**Audit date:** 2026-12-18  
**Audited source:** v1.1.0 expanded source, corrected through v1.1.1 and v1.1.2  
**Scope:** complete tracked source tree; TypeScript/TSX syntax; isolated core strict typing; AI/API contracts; rig, IK, keyframe and beat compilation; scene QA; GIF LZW encoder; sprite-sheet slicing; project import/export; audio scheduling; Cloud Sync request contracts; deployment configuration; secrets and archive contents.

## Executive result

The audit fixed concrete correctness issues in legacy combat-beat handling, scene QA, GIF LZW code-width transitions and sprite-sheet cell geometry. The final source passes **24 deterministic regression suites**, a syntax scan of **45 TypeScript/TSX modules plus one declaration file**, and strict isolated core typechecking. GIFs were independently decoded with Pillow and compared to their input palette indices. Sprite-sheet tests verify every source pixel is covered exactly once for non-divisible grids.

This report does **not** claim a successful full Next.js production build or live deployment. npm registry DNS returned `EAI_AGAIN`, preventing dependency installation. Browser UI, MediaRecorder, live Groq, live Supabase and Vercel end-to-end behavior remain owner-side release checks.

## Concrete issues found and fixed

### 1. GIF LZW code-width transition — critical
- **Problem:** encoder increased LZW code width at `nextCode === (1 << codeSize)`. The encoder dictionary is one entry ahead of the decoder, so the 9→10-bit transition could occur one code too early. Small files could retain a valid GIF header while larger/high-entropy images decoded incorrectly.
- **Fix:** increase width only after `nextCode > (1 << codeSize)`; retain the 12-bit dictionary reset behavior.
- **Verification:** deterministic 64×64 and 128×128 high-entropy GIFs independently decoded with Pillow; all 4,096 and 16,384 palette indices respectively matched input. The 128×128 fixture exercises dictionary reset. Additional 4×4, 320×180 and 640×360 outputs decoded.
- **Regression:** deterministic SHA-256 fixtures lock both boundary and reset behavior.

### 2. Legacy simultaneous stance/reset compilation
- **Problem:** legacy `actor="both"` beats that described neutral stance, reset or transition could be forced into clash choreography and incorrectly become strike poses.
- **Fix:** preserve inferred action type for non-clash legacy simultaneous beats; only actual clashes use clash choreography. Keep runtime guards so simultaneous beats cannot fall through the single-actor path.
- **Regression:** stance/reset fixtures retain neutral/guard poses and do not become punches.

### 3. Legacy metadata scene-QA false positives
- **Problem:** older project beats may lack enriched `targetActor`, `reaction`, VFX or sound fields, despite the runtime inferring defaults. QA could report false missing-target/reaction issues.
- **Fix:** normalize metadata before deterministic scene analysis so QA evaluates the same effective beat contract as the runtime.
- **Regression:** legacy attacks and legacy clashes avoid false positives while malformed dual-actor attacks remain flagged.

### 4. Intentional misses incorrectly failed contact QA
- **Problem:** deliberate whiffs/out-of-range punches were treated as successful hits that required target reactions.
- **Fix:** explicit miss/no-contact language and metadata no longer require a hit reaction.
- **Regression:** explicit miss fixture passes while invalid non-clash simultaneous attacks remain flagged.

### 5. GIF schedule/timebase boundaries
- **Problem:** GIF delays use 10 ms centiseconds; frame rates above 100 sampled frames per second cannot preserve timing. Non-finite delay/loop inputs could contaminate the encoder.
- **Fix:** reject unrepresentable frame rates, validate finite positive delays and loop counts, and distribute 8/9 centisecond delays for 24→12 FPS sampling to preserve total duration.
- **Regression:** valid timing and malformed/high-rate cases are covered.

### 6. Sprite-sheet pixel loss and stale selection — high
- **Problem:** `floor(imageWidth / columns)` and `floor(imageHeight / rows)` discarded remainder pixels on right/bottom edges. Reducing grid dimensions after selecting a late cell could leave selection out of range and export a blank or invalid area. Large images could create unsafe canvas workloads.
- **Fix:** add `lib/sprite-sheet.ts` to calculate cell bounds using integer start/end boundaries. Every source pixel is assigned to exactly one cell, including remainder pixels. Clamp selected index as grid dimensions change; reject impossible grids; cap grids at 256 cells; reject dimensions above 16,384 px or 32 megapixels; handle image decode errors; and revoke object URLs through effect cleanup.
- **Regression:** pixel coverage, non-divisible dimensions, invalid dimensions, out-of-range indices and maximum grid size are tested.

### 7. Audit coverage gaps
- **Problem:** syntax scan originally omitted worker sources and the new sprite geometry helper from the strict isolated check.
- **Fix:** include `workers/` and `lib/sprite-sheet.ts` in syntax/type audit configuration.
- **Result:** 45 TS/TSX modules plus one declaration file are scanned.

### 8. Gait-cycle documentation
- **Problem:** a comment described walk and run presets with the same cycle duration.
- **Fix:** document 12-frame run and 24-frame walk presets at 24 FPS separately.

## Verification results

| Check | Result |
|---|---|
| `npm test` | PASS — 24/24 deterministic regression suites |
| Source syntax scan | PASS — 45 TypeScript/TSX modules + 1 declaration file |
| `tsc -p tsconfig.core-audit.json --pretty false` | PASS — strict isolated core check, including GIF worker and sprite geometry helper |
| GIF LZW boundary fixture | PASS — independently decoded with Pillow; exact pixel-index match |
| GIF dictionary-reset fixture | PASS — independently decoded with Pillow; exact pixel-index match |
| Sprite-sheet pixel coverage | PASS — every pixel covered exactly once in non-divisible grid fixture |
| ZIP integrity | PASS — 93 entries verified with Python `ZipFile.testzip()` and `unzip -t`; no `.env.local`, `node_modules`, `.next` or generated cache included |

## Checks blocked by environment

`npm install --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=20000` failed because DNS resolution for `registry.npmjs.org` returned `EAI_AGAIN`. Consequently:

- No genuine `package-lock.json` could be generated; none is fabricated.
- Full dependency-backed `npm run typecheck` cannot complete because Next.js, React, Zod, Node and Lucide packages/types are absent.
- `npm run build` / `next build` was not successfully executed.
- No live Chrome/Edge UI interaction, MediaRecorder WebM/MP4 playback, GIF worker browser E2E or full audio-mix playback was verified.
- No live Groq API call was made with the owner's key.
- No live Supabase auth/RLS test or Vercel Preview/Production deployment was performed.

## Remaining known product limitations

- Rig remains a 2D line-segment skeleton, not a deformable mesh or 3D rig.
- Hit/hurt zones are circular diagnostic volumes; there is no full rigid-body/world collision solver.
- AI scene review analyzes structured storyboard and sampled poses, not rendered pixels/audio.
- Groq generates planning JSON; it does not generate image frames or video. Canvas/MediaRecorder render the animation.
- External music/dialogue tracks remain session-only and are not embedded in `.stickforge` project files.
- MP4 remains codec-dependent; GIF is silent, 480×270, 12 FPS and limited to 10 seconds.
- No durable background render queue/worker is included; full-film export runs in the visible browser tab.
- Supabase Cloud Sync requires a separately configured Supabase project and has not been live-tested.
- Shared access code is a deployment gate, not multi-user identity management or comprehensive abuse/rate limiting.

## Owner-side release gate

1. Run `npm install` on a machine with npm registry access and commit the generated `package-lock.json`.
2. Run `npm test`, `npm run typecheck`, `npm run build`.
3. Push to GitHub and confirm CI succeeds.
4. Deploy a Vercel Preview with server-side `GROQ_API_KEY` and a high-entropy `STICKFORGE_ACCESS_CODE`.
5. Test health, access-code rejection/acceptance, real generation, 3-pass review and beat/scene regeneration.
6. Test Chrome and Edge: sprite sheet import/slice/export with non-divisible image sizes, scene editing, `.stickforge` import/export, WebM/conditional MP4, GIF decode, audio sync and full-film duration.
7. If Cloud Sync is enabled, validate Supabase sign-in and RLS isolation with two separate users.
8. Promote to Production only after all applicable checks pass.
