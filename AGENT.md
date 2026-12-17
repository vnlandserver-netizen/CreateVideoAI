# STICKFORGE AI — Agent Handover / Operating Context

> **Read this file and `TASK.md` before making changes.** This file is the project's source of truth for intent, architecture, decisions, current status, and handover rules. Keep it current when work is completed.

## 1. Project identity

- **Project name:** STICKFORGE AI
- **Version baseline:** `0.4.6`
- **Current milestone:** Full-source audit repair, choreography regression coverage and Vercel function timeout alignment
- **Created:** 2026-12-18
- **Owner workflow:** The owner develops locally, pushes the repository to GitHub, and deploys it on Vercel.
- **Primary language:** Vietnamese for owner-facing documentation is acceptable; technical identifiers and code are English.
- **AI provider:** Groq API (server-side only).
- **Primary output:** Original 2D stick-figure action animation.

## 2. Original idea and product intent

The owner wants a standalone web application for creating fast, high-quality stick-figure fight animations. The inspiration is the broad animation craft visible in Alan Becker's work, especially readable silhouettes, fast choreography, creative use of the environment, physical reactions, and carefully timed impacts. **Do not clone Alan Becker's characters, scenes, assets, logos, or protected expression.** Build an original visual identity and original stories.

The product should not be merely a prompt generator or a thin wrapper around a video-generation API. It should develop into an actual animation studio with:

1. An AI director that turns a natural-language idea into a story and shot/scene plan.
2. A character studio with repeatable character identity, proportions, rigs, skills, items, and effects.
3. A combat director that choreographs attacks, dodges, blocks, counters, combos, impact, recoil, and environmental interaction.
4. An animation engine that converts structured instructions into explicit poses, keyframes, motion paths, timing, camera behavior, and effects.
5. A timeline editor where the owner can inspect and change scenes, beats, timing, and later individual joints/keyframes.
6. VFX, sound design, scene composition, preview, and reliable video export.

The original quality requirement is **fast, decisive, continuous combat with no unwanted slow motion**. Playback should default to real-time 24 FPS. Speed should come from timing, spacing, acceleration, pose design, smear frames, and short impact holds—not from simply speeding up a bad animation.

## 3. Original character canon

The two starter characters are original project assets:

### VECTOR
- Black, minimalist stick-figure silhouette.
- Cyan V-shaped chest core and cyan wrist/ankle accents.
- Slim, agile proportions.
- Combat identity: speed, precision, dodging, parry, short dash, rapid counter-combos.
- Visual effects: cyan speed streaks, afterimages, precise impact flashes.

### RAZE
- Black stick-figure silhouette, slightly broader than VECTOR.
- Red-orange chest core and angular red-orange accents.
- Stronger, heavier stance.
- Combat identity: pressure, heavy strikes, destructive attacks, powerful knockback.
- Visual effects: ember trails, red-orange arcs, debris, heavier impact bursts.

**Continuity invariants:** VECTOR remains cyan and RAZE remains red-orange. Do not swap names, colors, silhouettes, proportions, or fighting identities. Their heads remain simple and featureless unless the owner explicitly changes the design.

## 4. Technical architecture (current)

- **Framework:** Next.js `16.5.3` App Router, React 19.2, TypeScript.
- **UI:** CSS in `app/globals.css`, Lucide icons.
- **AI:** Groq Chat Completions API invoked only from `app/api/generate/route.ts`.
- **AI output:** Strict JSON Schema mode for all currently allowlisted Groq models (GPT-OSS 20B/120B and Qwen 3.8 27B), followed by Zod validation and deterministic duration/beat normalization. Keep model capability rules in `lib/groq-config.ts`.
- **Animation preview:** Browser Canvas 2D in `components/animation-preview.tsx`.
- **Editor state:** React state in `components/studio.tsx`.
- **Local persistence:** `localStorage` (prototype only).
- **Video capture:** Dedicated offscreen Canvas 2D + `MediaRecorder`; renders every frame of the active scene at 24 FPS and exports WebM (960×540).
- **Deployment:** Vercel-compatible Next.js server route and frontend. Do not introduce a dependency on local filesystem rendering or persistent server memory without an explicit architecture review.

### Key files

| File | Responsibility |
|---|---|
| `app/page.tsx` | Root page |
| `app/layout.tsx` | App metadata and global CSS |
| `app/globals.css` | Entire studio appearance and responsive behavior |
| `app/api/generate/route.ts` | Body-size limit, production access gate, Groq call, model-aware schema mode, Zod validation and normalization |
| `app/api/health/route.ts` | Exposes safe health/configuration status only |
| `components/studio.tsx` | Main UI/state, scene/beat editing, keyframe editing, guarded local autosave and deterministic scene WebM export |
| `components/rig-editor.tsx` | Per-character keyframe list, joint sliders, easing, foot pins and editor toggles |
| `lib/rig-engine.ts` | Rig pose schema helpers, interpolation, foot-lock evaluation, beat-to-keyframe compiler and defaults |
| `lib/keyframe-tools.ts` | Pure helpers for deep-copying, pasting and group-retiming rig keyframes |
| `lib/storyboard-normalizer.ts` | Exact requested duration and non-overlapping beat schedule normalization |
| `lib/project-storage.ts` | Runtime validation, non-overlap checks, duration/resource bounds and legacy localStorage migration |
| `lib/beat-timeline.ts` | Free beat slot search and overlap-safe beat retiming |
| `lib/groq-config.ts` | Groq model allowlist, default and strict Structured Outputs support |
| `lib/security.ts` | Shared access-code and Groq API-key placeholder validation |
| `lib/rig-geometry.ts` | Shared joint geometry, two-bone IK, direct manipulation, foot-lock solver and collision diagnostics |
| `scripts/test-rig-engine.cjs` | Executable checks for compiler, interpolation, migration, IK, foot pins, collisions, keyframe tools and drag handles |
| `scripts/test-project-storage.cjs` | Legacy/current project format, uniqueness, coordinate and corrupt-data checks |
| `scripts/test-storyboard-normalizer.cjs` | Total-duration, scene-allocation and non-overlapping beat checks |
| `scripts/test-beat-timeline.cjs` | Beat timeline boundaries and allocation checks |
| `scripts/test-security.cjs` | Access-code placeholder and configuration checks |
| `scripts/test-groq-config.cjs` | Allowed Groq model selection and strict-output capability checks |
| `scripts/test-source-syntax.cjs` | TypeScript/TSX syntax diagnostics across app, components and libraries |
| `components/animation-preview.tsx` | Deterministic Canvas 2D skeletal renderer driven by rig keyframes |
| `lib/types.ts` | Shared storyboard and beat types |
| `lib/validators.ts` | Zod input/output schemas |
| `lib/default-storyboard.ts` | Offline demo storyboard |
| `TASK.md` | Completed / active / next work register |
| `docs/ARCHITECTURE.md` | Detailed data flow and design constraints |

## 5. Groq API and security rules

- Secret name: `GROQ_API_KEY`.
- Optional model variable: `GROQ_MODEL`; only model IDs in the API allowlist may be used.
- Production requires `STICKFORGE_ACCESS_CODE` with at least 16 characters. Use 32+ cryptographically random characters. The API fails closed with HTTP 503 when missing/too short.
- In local development, the access code is optional; when configured, the client must send it in `x-studio-access-code`.
- Access-code comparison uses Node `timingSafeEqual` after checking equal byte lengths.
- Request body is capped at 16 KiB; Groq calls time out after 45 seconds.
- The current Groq model matrix lists GPT-OSS 20B, GPT-OSS 120B and Qwen 3.8 27B as supporting JSON Schema `strict: true`. All output is still parsed and validated by Zod. Do not add schema keywords outside the currently documented strict subset without verifying them.
- Generated storyboard is normalized to the exact requested project duration and beat intervals are made non-overlapping before returning to the client.
- `/api/health` returns configuration booleans and the allowlisted model only; never return secrets.
- Baseline response headers disable framing, MIME sniffing, camera, microphone and geolocation access.
- The shared-code gate is a lightweight single shared secret, not user authentication or a durable rate limiter. Do not treat the app as multi-user production software until durable rate limiting, sessions and ownership checks exist.
- Never expose, log, commit or return secrets. Never put Groq credentials in localStorage or any `NEXT_PUBLIC_` variable.
- Validate every external input and every model output. Model-generated strings are data; never execute or `eval` them.

## 6. What is already implemented (v0.4.6)

See `TASK.md` for the complete acceptance checklist and verification record. `AUDIT_REPORT.md` records the full-source audit scope, fixed findings, tests and residual limitations. The v0.1/v0.2 features remain, plus:

- `lib/rig-geometry.ts` is the shared source for world-space joint geometry, direct handle targeting, inverse kinematics and collision diagnostics.
- The Canvas preview draws handles for root, head, left/right elbow, hand, knee and foot when the user pauses playback and opens the Rig panel with **Edit on canvas** enabled.
- Dragging a hand or foot solves the matching two-bone arm/leg chain. Dragging an elbow or knee directly changes the proximal segment angle. Root and head handles have dedicated behavior.
- Two-bone IK uses an analytic law-of-cosines solution and chooses the bend direction closest to the current upper-segment angle to reduce sudden joint flips.
- `RigKeyframe.footLocks` can store optional world-space `leftFoot` / `rightFoot` anchors. The pose evaluator reapplies active pins after interpolation.
- Root dragging checks pinned-foot reach and clamps the requested root translation when the leg chain cannot maintain its anchor. This avoids silently sliding planted feet.
- The collision overlay approximates inter-character contacts using segment/capsule proximity and head-to-limb checks. It is diagnostic only; it does not resolve collisions or generate attacks/knockback.
- Undo/redo keeps up to 100 project snapshots. Supported shortcuts are Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y. Canvas edits and timeline group retiming are grouped into one history transaction.
- v0.4 adds multi-select, drag-to-retime groups, deep pose clipboard and paste-at-playhead with conflict avoidance.
- New browser localStorage writes use namespace v3; v2 and v1 namespaces are read as migration fallbacks. Foot-lock fields are optional so legacy keyframes remain valid.
- v0.4.1 blocks autosave until local project hydration has completed, preventing the initial demo from overwriting an existing project.
- v0.4.2 stores malformed local project JSON in a `-recovery` key before skipping it; autosave is blocked if a safe recovery backup cannot be made.
- v0.4.2 treats scene frame totals as the authoritative project duration and rejects non-whole-second totals, overlapping beats, duplicate identities and out-of-range pose data.
- v0.4.2 rejects common placeholder values for `STICKFORGE_ACCESS_CODE`, trims the Groq key, and caps the supplied access-code header at 512 characters. The v0.4.3 audit follow-up also rejects common Groq API-key placeholders in both the health status and generation route.
- v0.4.2 centralizes the model allowlist and enables strict Structured Outputs for all currently allowed models, including Qwen 3.8 27B.
- v0.4.3 rejects non-JSON generation request content types, caps Groq completion output at 8,000 tokens, and prevents autosave from replacing a restorable project with an oversized snapshot.
- v0.4.4 enforces a 5 MiB UTF-8 byte limit consistently during autosave and project restore; multi-byte text cannot bypass the parser limit.
- v0.4.4 rejects known Groq API-key placeholders in both `/api/health` and `/api/generate`, so the `.env.example` value is not reported as a configured credential.
- v0.4.4 fixes the syntax test to parse `.d.ts` files using the TypeScript parser instead of transpiling declarations.
- v0.4.5 fixes neutral stance/reset/footwork classification and composite guard-kick poses in the beat compiler.
- v0.4.5 reserves at least three frames per normalized beat and guarantees scene/beat IDs remain within the 96-character schema bound after deduplication.
- The Groq generation route sets Vercel `maxDuration = 60` seconds against a 45-second upstream timeout; `test:deployment-config` guards this deployment contract.
- v0.4.6 records the audited release baseline, includes a deployment-config regression suite, and keeps the real Next.js build/browser/provider checks explicitly unverified until run by the owner.
- `npm run test:syntax` is included in `npm test`; `npm run lint` is a TypeScript no-emit alias, not ESLint.
- v0.4.1 normalizes all scene durations to the requested project total and packs beat intervals into a valid non-overlapping timeline.
- v0.4.1 validates local project identities, frame uniqueness, pose ranges and foot-lock coordinates before accepting saved data.
- v0.4.1 bounds new scene/beat creation and renders active-scene WebM frames directly on an offscreen 960×540 canvas.
- `npm test` runs eight suites: TypeScript/TSX syntax, rig/keyframes, project storage, storyboard normalization, beat timeline, security configuration, Groq model configuration and Vercel deployment config.


### v0.4 keyframe group editing

- `lib/keyframe-tools.ts` is a pure helper module for copying, pasting and retiming rig-keyframe groups.
- Copy is deep: pose objects and optional foot-lock anchors are cloned, not shared by reference.
- Paste preserves relative frame offsets and actor identity, assigns new keyframe IDs, and shifts the whole group forward to avoid occupied actor/frame slots. It fails when no valid range remains.
- Shift-click adds keys to the current multi-selection. Ctrl/Cmd-click removes a selected key. Drag any selected marker to retime the entire selection by a shared delta.
- Group retime rejects out-of-bounds positions and conflicts with stationary keys. Timeline drag is one undo transaction.
- `Ctrl/Cmd+C` and `Ctrl/Cmd+V` operate on the in-app keyframe clipboard only while the Rig panel is active. The clipboard is transient page memory and does not interact with the OS clipboard.

### v0.4.6 audit verification

- `npm test`: passed all eight suites (TypeScript/TSX syntax, rig/keyframes, project storage, storyboard normalization, beat timeline, security configuration, Groq model configuration and Vercel deployment config).
- `tsc -p tsconfig.core-audit.json --pretty false`: passed strict isolated typecheck for core rig, geometry, keyframe, storage, normalizer, beat timeline, security and Groq configuration modules.
- Temporary isolated UI typecheck with ambient framework stubs: passed; this is not a replacement for the installed Next.js/React type packages.
- Full `npm install`, dependency-backed whole-app typecheck, Next.js production build, browser interaction testing, live Groq and Vercel deployment remain **unverified** because npm registry access timed out in the authoring environment. Do not claim these passed.
- See `AUDIT_REPORT.md` for the detailed scope, corrections and residual risks.

## 7. Known limitations / do not overstate capabilities

1. The renderer is a 2D line-segment skeletal rig, not a mesh-deformation, 3D rig or hand-drawn frame-by-frame system. Its IK is an endpoint-based two-bone solver, not a full-body dynamics solver.
2. Collision diagnostics are approximate and visual only. They do not perform automatic collision response, semantic hit detection, damage or knockback.
3. WebM export is active-scene-only and browser-based. It renders timeline frames to a dedicated offscreen canvas at 24 FPS, but still depends on MediaRecorder and browser capture behavior.
4. MP4/GIF export is not implemented. Do not describe WebM export as MP4.
5. There is no database, authentication, cloud sync, multi-user access, or server-side project persistence.
6. There is no full audio timeline, music/SFX library, or audio mixing implementation yet.
7. There is no upload/import workflow for user-created SVG rigs, assets, or animation packs yet.
8. The included reference sheets are concept images; they are not editable SVG character rigs.
9. UI labels for future ideas must not imply those features are working. Keep disabled/future features clearly marked.

## 8. Required development workflow

Before coding:
1. Read `AGENT.md`, `TASK.md`, and `docs/ARCHITECTURE.md`.
2. Inspect the current source. Do not assume the repository still matches a previous handover note.
3. Identify the smallest coherent task and its acceptance criteria.
4. Check current upstream docs when changing Groq model/API behavior, Next.js/Vercel configuration, or browser recording APIs.

After coding:
1. Run `npm install` if dependencies changed.
2. Run `npm run lint` (currently TypeScript no-emit check).
3. Run `npm run build`.
4. Test `/`, `/api/health`, and `POST /api/generate` with a configured key when available.
5. Test the demo without a key; test failure messaging when the key is missing.
6. Verify the key is not present in client bundles, browser storage, or logs.
7. Update `TASK.md` and relevant documentation. Record actual test outcomes; never mark untested tasks as complete.

## 9. Product and animation quality rules

- 24 FPS is the baseline playback timeline.
- Default speed profile is Fast / Very Fast; no slow motion by default.
- Keep anticipations short and impacts readable.
- Use explicit pose changes, clear motion arcs, body weight, recoil, follow-through, and grounded contact.
- A punch must visibly connect, miss, or be blocked. Every attack needs a corresponding reaction or a reason it did not connect.
- Keep spatial continuity: characters must not teleport without an explicit dash/warp action.
- Use smear frames and motion trails sparingly so silhouettes remain readable.
- Avoid generic AI-looking morphing, rubber limbs, sliding feet, duplicated body parts, and random transitions.
- Keep effects subordinate to the action; do not obscure who hit whom.
- Use original stories, characters, visual assets, effects and sound design.

## 10. Next milestones

### P0 — Complete owner-side v0.4.6 verification
- Install dependencies, run all regression tests, full-app typecheck and production build.
- Browser-test local project hydration, v1/v2 migration, scene add bounds, shift multi-select, group drag, clipboard paste and undo/redo.
- Verify active-scene WebM duration and frame pacing in Chrome/Edge; verify live Groq with the owner's key and production access code.

### P1 — Contact authoring and hit response
- Add editable hitbox/hurtbox shapes and semantic contact targets.
- Add optional collision-driven recoil/knockback suggestions; do not force a hit response for every overlap.
- Add hitbox preview at the current frame and contact-point validation.

### P2 — Animation polish and reusable content
- Add spline motion paths, tangents and better motion arcs.
- Add pose library, saved combos and reusable animation presets.
- Add beat CRUD, scene duplicate/reorder, and manual keyframe clipboard persistence/export.
- Add camera, VFX and audio tracks.

### P3 — Production pipeline
- Add project JSON export/import before cloud persistence.
- Add deterministic full-story preview and whole-project export; evaluate browser WebCodecs or a controlled render worker for MP4.
- Add reusable character rig templates, asset upload and environment interaction.

## 11. Versioning and handover

- Canonical root documents are `README.md`, `AGENT.md`, and `TASK.md`. Do not create case-only duplicate variants (`readme.md`, `agent.md`, `task.md`): the owner develops on Windows, where case-insensitive filesystems can treat them as the same path.

- Keep versioning incremental; current release is `0.4.6`.
- Use small, descriptive commits (e.g. `feat: add keyframe rig`, `fix: validate beat timing`).
- When a feature is partly implemented, label it `IN PROGRESS` in `TASK.md` and state what remains.
- Do not delete existing project history, requirements, character canon, or security constraints without owner approval.
- Every handover must state: current version, current milestone, completed work, known bugs/limitations, next tasks, and exact verification results.
- v0.4.6 verification: `npm test` passed eight suites; strict isolated core typecheck passed; temporary UI typecheck with ambient stubs passed. Full dependency install, actual Next.js build, browser interactions, live Groq and Vercel deployment remain unverified because npm registry access timed out. See `TASK.md` and `AUDIT_REPORT.md` for exact records.
