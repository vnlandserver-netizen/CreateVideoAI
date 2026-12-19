# Changelog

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
