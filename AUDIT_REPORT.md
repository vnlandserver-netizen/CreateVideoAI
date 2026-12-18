# STICKFORGE AI v1.1.5 — Full Source Audit & Follow-up Report

**Audit date:** 2026-12-19  
**Audited source:** v1.1.0 expanded source, corrected through v1.1.3, v1.1.4 and v1.1.5 follow-up hotfixes  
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
| `node scripts/check-build-runtime.cjs` | PASS — Node.js `v22.16.0`, expected `22.x` |
| Deployment config regression | PASS — Node 22, Webpack commands, `vercel.json`, Vercel maxDuration, app version and export contract |
| GIF LZW boundary fixture | PASS — independently decoded with Pillow; exact pixel-index match |
| GIF dictionary-reset fixture | PASS — independently decoded with Pillow; exact pixel-index match |
| Sprite-sheet pixel coverage | PASS — every pixel covered exactly once in non-divisible grid fixture |
| ZIP integrity | PASS — 96 archive entries verified with Python `ZipFile.testzip()`; no `.env.local`, `node_modules`, `.next` or generated cache included |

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


## v1.1.3 deployment compatibility patch

- `package.json` pins Node.js to `22.x`, matching `.nvmrc` and GitHub Actions. Vercel announced Node.js 26 as the default for new projects; broad ranges such as `>=20` allow Node 26 and can create a local/production runtime mismatch.
- `dev` and `build` scripts use Next.js `--webpack` explicitly so the module GIF worker follows one deterministic bundling path.
- An npm `prebuild` lifecycle check prints `process.versions.node` in the build log and fails with an actionable Vercel setting message if the major is not 22.
- `vercel.json` explicitly sets the Next.js framework, npm install command and package build command.
- Added `docs/VERCEL_DEPLOYMENT.md` and deployment-config regression checks.
- npm registry DNS is unavailable in the authoring environment; no `package-lock.json`, dependency-backed full app typecheck, Next.js production build or live Vercel deployment is claimed. The exact deployment error still requires the user's Vercel Build or Runtime Logs.


## v1.1.3 Vercel deployment review — 2026-12-18

### Deployment compatibility findings

1. **Node.js runtime drift:** the previous package range `>=20.9.0` permitted Vercel to select Node.js 26, while `.nvmrc` and GitHub Actions used Node.js 22. Vercel's 2026-10-29 announcement says Node.js 26 is the default for new projects and ranges such as `>=20` allow it. This is a credible local/CI/production mismatch. The package now pins `engines.node` to `22.x`, matching `.nvmrc` and CI. A `prebuild` script prints the detected Node version and fails early unless it is major 22.
2. **Bundler selection:** Next.js 16 defaults to Turbopack and supports the documented `--webpack` CLI flag. The project uses a module GIF worker built with `new Worker(new URL(..., import.meta.url))`; `dev` and `build` now explicitly select Webpack so local and production compilation use the same bundler path. This is a compatibility measure, not proof that Turbopack caused the user's original failure.
3. **Vercel project configuration:** added `vercel.json` with `framework: nextjs`, explicit npm install and the package build command. The output directory is intentionally not overridden; Vercel/Next.js must manage `.next`. Added `docs/VERCEL_DEPLOYMENT.md` for Root Directory, environment variables and diagnostics.
4. **Package manager selection:** added a top-level Vercel install command using npm, so Vercel does not have to infer the manager from a missing lockfile. No genuine `package-lock.json` could be generated because DNS lookup for `registry.npmjs.org` failed with `EAI_AGAIN`; no lockfile was fabricated. The owner should generate and commit a real lockfile from a network-enabled machine.

### Commands run for v1.1.3

- `node -v`: `v22.16.0`.
- `npm -v`: `10.9.2`.
- `npm test`: PASS, all 24 deterministic regression suites.
- Source syntax scan: PASS, 45 TypeScript/TSX modules and one declaration file.
- `tsc -p tsconfig.core-audit.json --pretty false`: PASS, strict isolated core typecheck.
- `npm install --no-audit --no-fund --fetch-retries=0 --fetch-timeout=15000`: BLOCKED, DNS `EAI_AGAIN` resolving `registry.npmjs.org`.
- `npm run build`: BLOCKED, the `prebuild` step succeeds on Node 22.16.0, then `next: not found` because dependencies could not be installed.
- `tsc --noEmit`: BLOCKED by missing installed `next`, `react`, `zod`, `lucide-react` and `@types/node`; the resulting JSX/implicit-any diagnostics are cascades from missing type packages and are not treated as verified source defects.
- Live Vercel deployment: NOT RUN; no access to the user's Vercel project and no deployment log was supplied.

### What remains necessary to identify the exact Vercel failure

The source-side compatibility changes reduce known environment drift, but the precise failure cannot be identified from source alone. The most concrete mismatch found was the old `>=20.9.0` engine range: it allowed Vercel Node 26 while CI/local used Node 22. This patch fixes that mismatch and adds an explicit runtime guard. If Vercel still fails, capture the first actual error block in **Deployments → failed deployment → Build Logs**, including 30–50 lines before it. For a successful build followed by an HTTP 500, capture the relevant Runtime Logs instead. Do not send API keys, access codes or session tokens.


### Vercel configuration and CLI references checked

- Vercel Node.js 26 default announcement: https://vercel.com/changelog/node-js-26-lts-is-now-generally-available-on-vercel
- Vercel package manager/install detection: https://vercel.com/docs/package-managers
- Vercel build/framework/install configuration: https://vercel.com/docs/builds/configure-a-build
- Next.js CLI `--webpack` support: https://nextjs.org/docs/app/api-reference/cli/next


## v1.1.4 follow-up audit — Cloud session lifecycle

**Audit date:** 2026-12-19  
**Source:** `STICKFORGE_AI_v1.1.3_VERCEL_FIX.zip`, patched to v1.1.4.

### Issue fixed

Supabase refresh-token rotation was only written back to response cookies on successful Cloud project operations. If Supabase successfully rotated a refresh token but the subsequent project read/save/delete failed or the request payload failed validation, the replacement refresh token was discarded. The browser retained the old token, which Supabase may already have invalidated. A later Cloud Sync request could then fail authentication despite an otherwise recoverable session.

### Fix

- Added `applyCloudSessionCookies` as the shared response finalizer for Cloud project routes.
- Persist the access token, rotated refresh token and expiry on every response path after successful refresh, including downstream validation failures, Supabase errors and network exceptions.
- Clear all three HttpOnly session cookies when session resolution or the downstream Supabase API returns 401. Supabase refresh 400/401 responses are treated as expired credentials; 429/5xx provider responses remain temporary 503 failures and retain cookies for retry. Network exceptions also retain cookies.
- Apply `Cache-Control: no-store` to Cloud project success and error responses, including early CSRF and invalid-ID responses.
- Kept `.stickforge` schema version 1 unchanged; only the app-version marker advances to 1.1.4.

### v1.1.4 verification

- `npm test`: PASS — 24/24 regression suites, including refresh-cookie persistence, stale-session cleanup and provider status classification (400/401 versus 429/5xx).
- Source syntax scan: PASS — 45 TS/TSX modules plus one declaration file.
- `tsc -p tsconfig.core-audit.json --pretty false`: PASS — strict isolated core check.
- `node scripts/check-build-runtime.cjs`: PASS — Node.js `v22.16.0`, expected `22.x`.
- Local import graph: PASS — 46 TS/TSX/JS modules scanned; all relative and `@/` imports resolve to local source files.
- JSON configuration parse: PASS — `package.json`, `vercel.json`, `tsconfig.json` and `tsconfig.core-audit.json`.
- ZIP integrity: inherited source archive was valid before patching; final release archive verified after packaging.
- `npm install --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=20000`: BLOCKED — DNS `EAI_AGAIN` resolving `registry.npmjs.org`.
- Full `npm run typecheck` / `npm run build`: NOT VERIFIED because dependencies could not be downloaded.
- Live Supabase refresh-token rotation and Vercel deployment: NOT RUN; requires owner credentials/project and deployment access.

### Remaining deployment gate

The v1.1.3 Vercel compatibility settings remain in place: Node.js `22.x`, explicit Next.js Webpack build, and a root-level `vercel.json`. Source inspection cannot identify a project-dashboard Root Directory override, environment-variable scope error or runtime failure. A fresh Preview build and the first actual error block from Vercel Build/Runtime Logs are still required to determine whether the user's deployment issue is resolved.


## v1.1.5 follow-up — Next.js cookie ResponseCookie typing

**Reported failure:** Vercel `npm run build` stopped at TypeScript TS2345 for six `cookies.set()` calls in `lib/supabase-server.ts` (access, refresh and expiry cookies set and cleared). The diagnostics identified `sameSite` as `string`, which is not assignable to Next.js `ResponseCookie.sameSite` (`boolean | "none" | "strict" | "lax" | undefined`).

**Fix:** both shared cookie option objects now use `sameSite: "strict" as const`. No cookie policy or runtime behavior changed. `tsconfig.json` also includes `.next/dev/types/**/*.ts` while keeping `strict: true`.

**Regression coverage:** Cloud Sync tests assert both option objects retain the strict literal type and emitted cookies remain HttpOnly, SameSite Strict and root-path scoped.

**Verification limits:** run the regression suite and isolated core typecheck in this environment. A full `npm run typecheck`, `npm run build` and live Vercel Preview are only reported as passed after execution with dependencies installed; this patch does not imply a successful live deployment.


### v1.1.5 verification results — 2026-12-19

- `npm test`: **PASS**, all 24 deterministic regression suites, including new checks for both `sameSite: "strict" as const` cookie option objects and runtime HttpOnly/SameSite/path attributes.
- `npx --no-install tsc -p tsconfig.core-audit.json --pretty false`: **PASS**.
- Targeted strict TypeScript compile of `lib/supabase-server.ts` against the `ResponseCookie.sameSite` union shown in the supplied Next.js diagnostic: **PASS**. This isolates and verifies the reported assignability error; it is not a substitute for a full Next.js application typecheck.
- `node scripts/check-build-runtime.cjs`: **PASS** on Node.js 22.16.0.
- `tsconfig.json`: retains `strict: true` and adds `.next/dev/types/**/*.ts` alongside `.next/types/**/*.ts`.
- Full `npm run typecheck` / `npm run build`: **NOT RUN / NOT VERIFIED** in this packaging environment because the archive has no installed `node_modules`; install dependencies and run the owner-side release gate or CI. Live Vercel deployment is not claimed.
