# STICKFORGE AI — Task Register

**Current version:** `2.5.0`  
**Baseline:** v2.4.1  
**Release focus:** multi-layer pressure-aware drawing, deterministic 2D constraints/CCD/fracture, high-resolution motion diagnostics, data-safe AI regeneration and browser acceptance automation.

## Completed in 2.5.0
- [x] Add a multi-layer transparent raster paint stack per actor/frame with bounded layer count, reorder, visibility and opacity controls; retain legacy single-PNG cel import.
- [x] Capture normalized stylus pressure for freehand vector and raster input, with a stable mouse fallback; interpolate pressure through compatible vector in-betweens.
- [x] Add deterministic raster cel cross-fade between keyed exposures, including explicit blank exposures and independently composited layers. This is a cross-dissolve, not optical-flow pixel morphing.
- [x] Add swept translational collision detection for fast-moving environment bodies before the oriented-box SAT contact pass; preserve deterministic scrub behavior and guard both static/dynamic ID orderings.
- [x] Add distance, spring, revolute/hinge and weld constraints with bounded iterative anchor/angle solving, damping and validated project persistence.
- [x] Fix the Studio joint editor so new distance/spring joints capture the current body-center spacing, hinge/weld anchors share a world-space point, and changing joint type or either body recaptures valid anchors/rest length without an initial impulse; joint anchor/rest-length validation covers all legal prop placements.
- [x] Add a beat-level `fracture` action that replaces an enabled prop with four independently simulated debris bodies; a later build removes old shards and reactivates the parent.
- [x] Fix fracture-first lifecycle visibility so a prop remains visible/solid before its first fracture event.
- [x] Raise optical-flow working resolution from 384×216 to 640×360 with coarse-to-fine Horn–Schunck estimation, confidence summaries and bounded sample count.
- [x] Preserve user-authored vector/raster cels, acting keys and physics joints when AI regenerates a scene; drop only joints whose referenced props no longer exist and report that change.
- [x] Fix type-level defects found during the source audit: missing `EnvironmentJoint` import, lost audio-track narrowing in async restoration, and typed-array backing-buffer incompatibility in optical flow.
- [x] Fix test harness contracts for scoped package names (`@playwright/test`) and the current raster renderer API.
- [x] Add Playwright acceptance tests and GitHub Actions jobs for Chromium and Microsoft Edge. The suite is configured but could not be run locally without npm-installed dependencies.
- [x] Preserve schema v1 compatibility; validate joint IDs, actor drawing layers, audio payload bounds and legacy project migration.

## Product capabilities retained
- [x] 2D skeletal rig, 13-channel keyframes, IK, foot locks, generated breakdowns, acting keys and secondary dynamics.
- [x] Hybrid vector/raster frame drawing, vector node/Bézier editing, pressure-aware freehand input, multi-layer raster paint and raster cross-fade.
- [x] Verified-contact combat recoil, cinematic camera coverage, scene QA and selected-frame Vision QA.
- [x] Environment-prop SAT contacts, swept translational CCD, angular impulses, joints, fracture debris and deterministic frame scrubbing.
- [x] Portable `.stickforge` import/export with embedded music/dialogue/Foley, IndexedDB autosave recovery and legacy migration.
- [x] WebM export, conditional MP4 and GIF workflows, subject to browser codec, performance and decoded-output acceptance.

## Verification evidence from this source-only environment
- [x] `npm test`: all 46 registered deterministic test stages passed, including the new Studio environment-joint creation/rebinding regression.
- [x] Source syntax scan: 70 TypeScript/TSX modules plus one declaration file; zero syntax diagnostics.
- [x] Import graph: 120 source/script modules, 158 local imports, six declared external packages and zero unresolved local paths.
- [x] Isolated strict core TypeScript audit: passed.
- [x] Node runtime guard: Node.js 22.16.0 satisfies the project's Node 22.x requirement.
- [x] Regression tests cover drawing cel/layer/pressure/cross-fade, project portability, CCD, joint creation/rebinding/initial stability, fracture lifecycle, AI regeneration preservation and optical flow through 640×360.

## External release gates still requiring a network-enabled machine
- [ ] Generate and commit a real `package-lock.json` using `npm install`; do not hand-author or fabricate one.
- [ ] Complete full `npm run typecheck` and `npm run build` with Next.js, React, Zod, Playwright and Node types installed. This runtime has no project `node_modules`; npm install failed with `EAI_AGAIN` resolving `registry.npmjs.org`.
- [ ] Run the configured Playwright E2E suite against a production build in Chromium and Microsoft Edge. Chromium is present in this environment, but Next.js/Playwright dependencies are not, so the browser app could not be launched.
- [ ] Inspect actual decoded 10-second and 20-second exports for frame cadence, duration, 1920×1080 output, playback, file download and A/V drift.
- [ ] Verify live Groq/OpenRouter/Runway/ElevenLabs calls and Vercel Preview/Production using user-owned keys, quotas and project settings.

## Explicit technical boundaries
- The character rig remains a 2D line-segment skeletal model. It does not provide arbitrary mesh deformation, topology retargeting or a full hand-drawn cel animation toolset.
- Compatible vector cels are interpolated by matching ordered stroke structure and resampling their paths. Raster cels use deterministic layer cross-fades; they are not pixel-morphed, optical-flow-warped or AI-redrawn between poses.
- Raster layers are independent 960×540 transparent PNG surfaces. Pressure changes brush width on supported stylus input; mouse input uses a stable fallback. Texture brushes, alpha-lock, masks and blend modes beyond normal/eraser compositing are not implemented.
- Physics is a bounded deterministic 2D environment solver. CCD uses a conservative swept translational broadphase with an OBB/SAT contact pass; large continuous rotation during a frame is not fully swept. Joints are bounded positional/angle constraints, not a full Box2D solver. Fracture creates four rectangular debris pieces, not arbitrary polygon/Voronoi material fracture. Soft-body deformation and rigid-body fighter articulation are not implemented.
- Optical flow is calculated on a bounded 640×360 working grid for selected frame pairs, not every native-resolution video frame. It is a motion diagnostic, not semantic motion understanding or ground-truth tracking.
- Camera plans, cross-fades, physics and procedural animation still require human review of rendered films.
- Audio bytes in portable `.stickforge` files move with the project. Browser autosave audio depends on IndexedDB retention; keep portable project backups.

## Production acceptance criteria
1. Registry-backed dependency install produces a real lockfile; full typecheck and production build pass on Node 22.
2. Chromium and Edge E2E suites pass, including project round-trip and physics-joint persistence.
3. Browser playback/export checks confirm decoded frame cadence, duration, resolution, audio sync and downloads.
4. Stylus/mouse drawing, actor isolation, guide protection, pointer cancellation, layer order/opacity, cel exposure and `.stickforge` round-trip behave correctly.
5. CCD, contact, joints (including creation and rebinding from the Studio controls), fracture and build/break lifecycle remain deterministic when scrubbing and exporting.
6. Provider requests, browser key handling and Vercel Preview/Production are verified without exposing credentials.

## Owner workflow
Windows local development → GitHub → Vercel. Retain earlier release archives for rollback. Do not fabricate credentials, lockfiles, provider acceptance, browser test results or deployment outcomes. Never commit provider API keys or place them in `NEXT_PUBLIC_*`, project exports or Git.
