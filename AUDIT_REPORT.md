# STICKFORGE AI v2.5.0 — Full Source Audit and Completion Report

**Audit date:** 2026-12-21  
**Source baseline:** v2.4.1  
**Audited release:** v2.5.0  
**Runtime:** Node.js 22.16.0  
**Status:** deterministic source suite and isolated strict core TypeScript audit passed; dependency-backed full-app typecheck/build and live browser acceptance remain blocked/unverified.

## Executive result

The v2.4.1 open items were implemented in source where feasible: actor-specific raster paint stacks, stylus pressure, raster cel transitions, vector editing/in-betweening, swept translational collision checks, environment joints, fracture debris, higher-resolution motion diagnostics, preservation of editor-authored data during AI scene regeneration, and Chromium/Edge browser E2E automation.

A further audit of the v2.5.0 Studio joint controls found a real initial-impulse bug: the editor placed both distance-joint anchors at a shared midpoint while assigning the current body-center gap as `restLength`. The solver therefore saw zero anchor distance with a non-zero target and immediately pushed connected bodies apart. Type/body selectors also changed bindings without recalculating constraint geometry. These paths are fixed and now covered by tests. The accepted local-anchor and joint-distance limits were expanded to cover the entire valid environment-prop coordinate range.

No lockfile was fabricated. Dependency installation previously failed because the environment could not resolve `registry.npmjs.org` (`EAI_AGAIN`). The final full typecheck and Next.js build were attempted again and remain blocked by the absent project dependencies.

## Changes completed

### Drawing and cel workflow
- Added independent multi-layer transparent PNG raster paint surfaces per actor/frame, with layer name, order, visibility and opacity controls.
- Added normalized stylus pressure to freehand vector/raster input; mouse input retains a deterministic fallback.
- Added bounded raster-layer cross-fades across keyed exposures, including held/blank exposure handling and project-file persistence.
- Added vector node editing, cubic Bézier control handles and compatible vector in-betweening.
- Preserved actor isolation and separated guide/background/raster/vector compositing; canceled pointer operations roll back rather than committing partial strokes.

### Environment physics and joint editor
- Added conservative swept translational collision detection before OBB/SAT resolution to reduce fast-body tunnelling.
- Added distance, spring, revolute/hinge and weld constraints with bounded iterative anchor/angle correction and damping.
- Fixed Studio joint creation: distance/spring joints use body-center anchors and capture the current center spacing as `restLength`; hinge/weld joints begin with two local anchors mapped to the same world-space midpoint.
- Fixed changing a joint's type or either connected body: the editor recalculates anchors/rest length for the new configuration, preventing stale geometry and initial impulses.
- Expanded project validation to allow local anchors up to ±700 and rest/min/max joint distances up to 1600 units, covering the complete accepted environment-prop placement range.
- Added beat-level `fracture` action that replaces an active prop with four independently simulated debris bodies; fixed CCD ordering, weld angular correction, fracture-first visibility and parent/shard rebuild cleanup.

### Motion analysis and AI regeneration
- Increased selected-frame optical-flow analysis to a 640×360 working grid with coarse-to-fine Horn–Schunck estimation and bounded summaries.
- AI scene regeneration retains hand-authored drawing cels and character acting keys. Physics joints survive only when both referenced props remain; dropped references are reported.

### Source and test-harness corrections
- Added the missing `EnvironmentJoint` type import in the canvas renderer.
- Preserved TypeScript narrowing for audio-track restoration inside asynchronous callbacks.
- Copied incoming optical-flow typed arrays into fresh `ArrayBuffer`-backed arrays for TypeScript compatibility.
- Updated scoped-package parsing in the import-graph audit and updated Canvas renderer test stubs to the current raster-layer API.
- Added Playwright acceptance tests for Studio loading, joint project round-trip and fracture controls, plus GitHub Actions jobs for Chromium and Microsoft Edge.

## Verification evidence

| Check | Result | Evidence / scope |
|---|---|---|
| `npm test` | PASS | All 46 registered deterministic test stages passed. |
| Source syntax scan | PASS | 70 TypeScript/TSX modules plus one declaration file; zero syntax diagnostics. |
| Import graph | PASS | 120 source/script modules, 158 local imports, six declared external packages and zero unresolved local paths. |
| Isolated strict core TypeScript | PASS | `tsc --project tsconfig.core-audit.json --pretty false`; includes `lib/environment-joints.ts`. |
| Runtime guard | PASS | Node.js 22.16.0 satisfies Node 22.x. |
| Project-file regression | PASS | Schema-v1 compatibility, vector/raster layers, pressure, portable audio, physics constraints, long-distance joints, malformed/future/oversized rejection. |
| Physics regression | PASS | OBB/SAT, swept CCD, distance/revolute/weld, fracture lifecycle, impulses/friction and deterministic scrubbing. |
| Studio joint-editor regression | PASS | Stable creation, captured rest spacing across the full legal stage range, shared hinge anchors, spring configuration, body rebinding and Studio control wiring. |
| Motion-analysis regression | PASS | 96×54, 192×108 and 640×360 test textures, confidence bounds, static and invalid frames. |
| Scene-regeneration regression | PASS | Drawing cels, acting keys, valid-joint preservation and fracture-first lifecycle. |
| Full `npm run typecheck` | BLOCKED | `next`, `react`, `zod`, `lucide-react`, `@playwright/test` and Node/framework type packages are absent. The unresolved modules cause cascading JSX/implicit-any diagnostics, so this run cannot certify or reject the full app typing. |
| `npm run build` | BLOCKED | The Node 22 runtime guard passes, but the build stops at `next: not found` because Next.js is not installed. |
| Playwright Chromium/Edge E2E | CONFIGURED, NOT RUN | Browser projects and CI jobs exist, but Playwright and the production app cannot be installed/launched in this runtime. |
| Decoded video export/A/V sync | NOT VERIFIED | Requires an actual browser build and inspection of exported files. |
| Live AI/media providers and Vercel deployment | NOT VERIFIED | Requires user-owned keys, provider quotas and deployment access. |

### Dependency installation evidence

A dependency installation was attempted with bounded retries and timed out/faulted at npm registry DNS resolution (`EAI_AGAIN` for `registry.npmjs.org`). No `package-lock.json` was created or hand-authored. Generate and commit a real lockfile with npm in a network-enabled environment.

## Remaining technical boundaries

These are explicit product limits, not bugs silently described as complete:

1. The character system remains a 2D line-segment skeletal rig; it is not arbitrary mesh deformation or a full hand-drawn cel animation package.
2. Raster in-betweening is a deterministic cross-fade of independent layers, not pixel-level morphing or optical-flow warping. Compatible vector strokes interpolate; unrelated topologies are held.
3. Physics is a bounded deterministic 2D environment solver, not a general-purpose Box2D replacement. CCD is conservative for translation and does not fully sweep large rotational movement. Joints use bounded position/angle solving. Fracture emits four rectangular debris pieces rather than arbitrary polygon/Voronoi shards. Soft-body deformation and articulated fighter rigid-body physics are not implemented.
4. Optical flow is computed on selected frames at 640×360, not every native-resolution frame. It is a motion diagnostic rather than semantic action understanding.
5. Browser playback/export cadence depends on the actual device, browser throttling and codec support; requested 24 FPS is not proof of decoded 24 FPS output.
6. IndexedDB retention affects browser-autosave audio recovery. Portable `.stickforge` files embed audio and should be retained as durable backups.

## Release recommendation

The deterministic source suite and isolated strict core audit are green; the identified source-level defects in this cycle, including the Studio joint-creation/rebinding impulse, are fixed and regression-covered. Treat v2.5.0 as **source-verified, not production-certified** until a network-enabled environment generates a real lockfile, passes full typecheck/build, runs Chromium/Edge E2E, and verifies decoded video/A/V output. Complete live provider and Vercel acceptance separately.
