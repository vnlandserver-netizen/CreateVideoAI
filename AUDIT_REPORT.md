# STICKFORGE AI v2.1.3 — Full Source and Logic Audit

- **Audit date:** 2026-12-20
- **Audited baseline:** `STICKFORGE_AI_v2.1.2_COMPOSITION_QA_AUDITED.zip`
- **Baseline SHA-256:** `47916d29587291de41bee4b7b00c747fc00456cad9344b7cc02c2defdff36ba2`
- **Resulting source version:** `2.1.3`
- **Scope:** complete supplied source tree; all TypeScript/TSX syntax; local import graph; project persistence and migration; scene operations; AI request contracts; motion/rig/IK/contact; camera; composition/scene QA; environment interactions; audio; media-provider routes; Cloud Sync; security configuration; package/deployment configuration and regression suite.

## 1. Executive result

**Source-level regression result: PASS after fixes. Full production acceptance: CONDITIONAL / NOT CERTIFIED.**

The v2.1.2 archive was verified before editing. A deeper review found data-integrity issues that the existing regression suite had not covered, plus an upstream-response memory-bound weakness in the ElevenLabs Foley route. These have been corrected in v2.1.3 and regression tests were added.

Final checks performed in this environment:

| Check | Result |
|---|---|
| Baseline ZIP integrity / CRC | PASS |
| Baseline SHA-256 against sidecar | PASS |
| TypeScript/TSX syntax scan | PASS — 58 modules plus 1 declaration file; zero syntax diagnostics |
| Local import graph | PASS — 89 source/script files, 119 relative or `@/` imports, 0 unresolved paths |
| Deterministic regression suite | PASS — all 29 test scripts |
| Strict isolated core TypeScript check | PASS — `tsc --noEmit -p tsconfig.core-audit.json --pretty false` |
| Node runtime guard | PASS — Node `v22.16.0`, expected `22.x` |
| Secret-named file scan | PASS — no `.env` (except `.env.example`, if present), private-key or service-account files found |
| Whole-app `npm run typecheck` | BLOCKED — dependencies absent; Next.js, React, Zod, Lucide and Node type packages cannot resolve |
| `npm run build` | BLOCKED — Node prebuild guard passes, then `next: not found` because `node_modules` is absent |
| Browser export / live providers / Vercel | NOT RUN — requires installed dependencies, browser session and owner credentials/deployment |

The syntax scan parses every discovered TypeScript/TSX module, and the import scan resolves local module paths. The core strict check covers the isolated engine modules listed in `tsconfig.core-audit.json`. These checks do **not** prove that every runtime behavior or every dependency-integrated type is correct; production build and browser verification remain separate gates.

## 2. Defects found and fixed in v2.1.3

### 2.1 Scene deletion could make a valid project unrecoverable after refresh

**Failure:** scene operations preserve exact 24-FPS frame counts. Deleting a 32-frame scene from a project totaling 192 frames leaves 160 frames, or 6.666… seconds. `parseSavedProject` previously rejected any aggregate frame total not divisible by 24. The editor could write the autosave successfully, then reject that same autosave on the next refresh and move it into recovery handling.

**Fix:** project persistence now treats frames as authoritative and accepts any positive aggregate frame count within the 60-second limit. The duration is recalculated as `totalFrames / 24`. `.stickforge` export/import preserves that exact fractional-second duration. The generation API remains a separate contract accepting whole seconds from 8 to 60; the client normalizes the request and displays the adjustment rather than sending an invalid duration.

**Regression:** delete → autosave serialization → reload retains all remaining frames; fractional `.stickforge` round-trip retains exact duration.

### 2.2 Duplicated scenes shared nested mutable objects

**Failure:** the scene duplication helper previously spread the scene object and shallow-copied beat/keyframe arrays. Nested objects and arrays (actor/target pose snapshots, VFX cues, combat zones, rig poses, foot locks, motion curves, camera keys and environment props) could still be shared with the source scene. Editing a duplicate could therefore mutate the original scene through a shared reference.

**Fix:** duplication now deep-clones the complete scene before assigning a new scene ID and fresh beat/keyframe IDs. The duplicate retains its exact original frame duration and timing.

**Regression:** nested object/array identity is independent after duplication; edits to the duplicate do not alter the original.

### 2.3 Project restore accepted incomplete or inconsistent data

**Failure:** project storage rejected a valid environment prop when its optional `label` was omitted, did not consistently reject environment actions that referenced a non-existent prop, and did not validate optional `combatStyle` values against the supported enum.

**Fix:** optional labels are treated as optional; supported combat styles are enumerated at restore time; every non-`none` environment action must reference an existing prop in the same scene.

**Regression:** unlabeled props restore, unknown combat styles fail closed, and missing environment targets are rejected.

### 2.4 ElevenLabs Foley route buffered the entire upstream response before enforcing its cap

**Failure:** the route called `response.arrayBuffer()` and only then rejected payloads larger than 3 MiB. An oversized or incorrectly advertised provider response could therefore allocate more memory than the route's stated limit before rejection.

**Fix:** new `lib/bounded-response.ts` reads the response stream incrementally, uses `Content-Length` only as an early-rejection hint, independently counts actual streamed bytes, cancels the stream as soon as the hard cap is exceeded, and returns a bounded byte array only after completion. The Foley route uses the helper before base64 conversion.

**Regression:** normal bounded response, declared oversized response, streamed oversized response without a reliable length, empty body and invalid size limits.

## 3. Broader source and logic review

The following core areas were reviewed against their types, callers and regression coverage:

- **Project lifecycle:** local autosave/hydration, legacy migration, project-size limits, `.stickforge` envelope, schema version checks, recovery behavior and scene CRUD.
- **Scene/editor mutation:** IDs, beat windows, frame counts, undo/redo-facing immutable updates, nested scene cloning, rig keyframe copy/paste/retime constraints.
- **AI contracts:** generation Zod schema, strict structured output shape, model allowlist, beat regeneration immutable frame window, target actor validation, environment prop references, review-pass validation and issue aggregation.
- **Motion:** six action phases, eight combat styles, aerial continuity, simultaneous-clash recovery, anticipation/drive/contact/follow-through/recovery, target brace and knockback.
- **Rig/physics:** pose bounds, two-bone IK, facing, foot anchors, automatic/manual foot-lock behavior, keyframe easing, cubic Bezier trajectories and contact-volume geometry.
- **Camera/composition:** frame boundary normalization, camera interpolation, world/screen transforms, perspective projection, camera key uniqueness and composition QA.
- **Environment/VFX/audio:** prop action direction, renderer VFX dispatch, Web Audio scheduling, audio timeline cues, GIF encoding and sprite-sheet pixel coverage.
- **API/security:** server-only provider credentials, access-code checks, bounded incoming request bodies, Zod validation, provider timeout handling, sanitized user-facing errors, Runway output host restrictions and bounded Foley streaming.
- **Cloud Sync:** same-origin controls, HttpOnly cookie lifecycle, refresh-token rotation, stale-session cleanup, user-scoped REST requests and RLS schema tests.
- **Deployment:** Node 22 runtime guard, Next.js/Webpack/Vercel configuration and GitHub Actions workflow.

## 4. Regression results

`npm test` completed successfully after all v2.1.3 changes. The 29 scripts cover source syntax, motion engine, rig/IK/keyframes, project storage, storyboard normalization, beat timeline, beat metadata, audio cues, security, Groq configuration, generation contract, deployment config, VFX renderer, project-file format, scene tools, advanced toolkit, combat volumes, combo library, GIF encoder, character proportions, audio engine, AI review, Cloud Sync, scene quality/composition, sprite sheets, director skills, camera, environment motion and media pipeline.

Additional direct checks:

```text
npx --no-install tsc --noEmit -p tsconfig.core-audit.json --pretty false
[PASS]

node scripts/check-build-runtime.cjs
[PASS] Node.js v22.16.0 (expected 22.x)
```

## 5. Known blockers and release risks

### Dependency installation / full build

The source package has no `package-lock.json` and no `node_modules`. A previous install attempt was blocked by npm registry DNS (`EAI_AGAIN`). In this verification session:

- `npm run typecheck` was executed and could not resolve Next.js, React, Zod, Lucide or Node type packages. The resulting secondary JSX/implicit-any diagnostics are consequences of those missing type packages and are not a valid full-app typecheck result.
- `npm run build` ran the Node 22 prebuild check successfully but then stopped because the `next` executable is unavailable.
- No lockfile was fabricated. Run `npm install` from a network-enabled Windows/Linux environment, commit the generated lockfile, then use `npm ci` for reproducible installation.

### Browser / provider / deployment

Not verified in this environment:
- Actual Chrome and Edge playback, user interaction and MediaRecorder export.
- Real encoded WebM frame cadence, dropped frames, duration and audio/video drift. Requesting 24 FPS from `captureStream(24)` does not by itself prove a constant 24-FPS file.
- Live Groq generation/review, OpenRouter image/edit/Vision, Runway video, ElevenLabs Foley and Supabase auth/RLS.
- GitHub Actions execution and Vercel Preview/Production deployment.

### Operational security

The shared `STICKFORGE_ACCESS_CODE` is a deployment gate, not individual user authentication or durable rate limiting. Production operators should restrict access, use a high-entropy code, monitor provider usage and rotate credentials if disclosed. Cloud Sync must retain Supabase RLS and never add a service-role key to the browser.

## 6. Animation quality versus Alan Becker

The audit assesses broad animation craft, not imitation. STICKFORGE must keep original VECTOR/RAZE designs, staging, assets and choreography. The engine now has meaningful foundations—six-phase combat, physical contact fitting, recoil, camera, composition checks, environment interactions, VFX/audio and AI review—but source tests cannot establish parity with the hand-authored polish of Alan Becker's finished films.

Remaining craft gaps include stronger full-body momentum/balance, richer secondary motion and deformation, more convincing environment collision/consequence, hand-authored or model-assisted smear/impact frames, more deliberate cinematic editing, and human review of actual rendered exports. A prior supplied WebM sample predates the v2.1.1/v2.1.2 source releases and is not evidence of v2.1.3 output quality.

## 7. Release decision

**v2.1.3 source regression and isolated core checks: PASS. Full production release: CONDITIONAL / NOT CERTIFIED.**

Do not label this build production-verified until dependencies are installed reproducibly, whole-app typecheck/build and CI pass, Chrome/Edge export QA confirms actual cadence and audio sync, live providers are tested with owner credentials, and a Vercel Preview deployment passes `docs/RELEASE_CHECKLIST.md`.
