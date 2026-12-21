# STICKFORGE AI 2.5.0 — Hybrid Animation, Drawing Stack & 2D Physics

STICKFORGE is a browser-based 2D stick-figure action-animation workspace. It turns a fight brief into an editable storyboard, compiles numeric poses into a 2D skeletal rig, previews the sequence on Canvas and exports the film from the browser.

The redesign follows familiar animation-workspace principles: a focused stage, a compact tool rail, context-sensitive settings, and a timeline-first workflow. It takes workflow inspiration from Rive's selection Inspector and timeline, Adobe Animate's layer/frame organization, and Blender Grease Pencil's keyframe and cut-out animation concepts. It does not copy their product UI or protected assets.

## Current release

- **Version:** `2.5.0`
- **Runtime:** Next.js `16.5.3`, React `19.2.0`, TypeScript, Node.js `22.x`.
- **AI director:** Groq Chat Completions. One structured planning completion per generation; not multiple autonomous agents.
- **Optional media tools:** OpenRouter image generation/editing and eight-frame rendered-frame Vision QA with 640×360 coarse-to-fine Horn-Schunck optical-flow diagnostics; Runway video generation; ElevenLabs Foley/SFX.
- **Animation:** Canvas 2D skeletal rig, 13-channel pose snapshots, two-bone IK, keyframes, generated breakdown poses, secondary dynamics, actor-isolated vector/raster drawing, editable vector anchors and Bézier handles, pressure-aware strokes, multi-layer raster PNG cels, vector in-betweening, raster cross-fades and frame-keyed character acting.
- **Combat and cinematic tools:** verified-contact recoil, deterministic environment OBB/SAT contacts with swept translational CCD, linear/angular impulses, distance/spring/hinge/weld joints with anchor-safe Studio creation/rebinding across the full validated stage range and four-piece fracture lifecycle, beat-aware editable camera coverage and optical-flow-assisted Vision QA.
- **Project:** browser autosave, `.stickforge` import/export, portable embedded music/dialogue/Foley, IndexedDB-backed local audio recovery, legacy migration, scene management and Undo/Redo.
- **Export:** full-film WebM; MP4 only when supported by the browser's MediaRecorder; short GIF preview. Actual cadence and A/V sync remain browser/device acceptance checks.



## 2.5.0 multi-layer drawing, constraints and motion-analysis upgrade

- Added a multi-layer raster paint stack per actor/frame with ordering, visibility, opacity and transparent 960×540 PNG surfaces. Stylus pressure is retained for vector freehand strokes and raster brush width; mouse input has a stable fallback.
- Added deterministic raster-layer cross-fades between keyed exposures, explicit blank exposures and portable layer persistence. This is a cross-dissolve rather than a pixel-morph or AI in-between.
- Added swept translational CCD before the OBB/SAT contact solver; added distance, spring, revolute and weld constraints with damping and bounded iterative solving. Studio joint creation/type/body rebinding now recaptures valid spacing or shared anchors without an initial positional impulse.
- Added beat-level fracture actions that create four independently simulated debris pieces, and corrected lifecycle handling when fracture is the first event.
- Increased optical-flow analysis to a 640×360 working grid. This remains selected-frame diagnostics rather than native-resolution, all-frame tracking.
- Preserved user vector/raster cels, acting keys and compatible environment joints during AI scene regeneration; invalid joints are dropped with a visible notice.
- Fixed source typing issues in EnvironmentJoint imports, IndexedDB audio restoration narrowing and Float32Array backing-store handling. Corrected import-graph handling of scoped packages and updated Canvas test mocks.
- Added Playwright acceptance tests and GitHub Actions Chromium/Edge jobs. They are configured but not locally run because npm dependency installation failed with registry DNS `EAI_AGAIN`.
- Verification: all 46 `npm test` stages pass; syntax scan covers 70 TypeScript/TSX modules plus one declaration file; import graph covers 120 modules and 158 local imports with zero unresolved paths; isolated strict core TypeScript audit passes. Full app typecheck/build and live browser/provider/deployment checks remain unverified because dependencies are unavailable in this runtime.

## 2.3.1 combat dynamics and visual QA upgrade

- Added a deterministic, bounded render-only impact response after a designated hand/foot produces verified geometric contact. Recoil uses attacker velocity, impact intensity and reaction type; it settles back to the authored pose and never changes saved keyframes or collision volumes.
- Expanded rendered-frame Vision QA from five to eight ordered samples. Samples retain scene endpoints, prioritize high-impact contact frames and use deterministic temporal coverage. Generated-video review now samples up to eight actual decoded frames.
- Updated the AI animation and combat briefs to explicitly cover the twelve animation principles, silhouette readability, acting intent, weight transfer, impact compression and recovery.
- Added regression tests for impact reaction bounds/settling and visual-QA frame selection.

## 2.3.0 pose-to-pose and motion-dynamics upgrade

- Added a distinct generated breakdown pose between drive and contact for melee/clash beats. The compiler preserves the original contact frame and keeps generated poses inside the rig editor's joint/deformation limits.
- Added `lib/animation-dynamics.ts` for per-frame velocity, acceleration, shortest-path angular velocity, restrained secondary overlap, bounded squash/stretch and contact envelopes. These additions are render-only and do not mutate saved keyframes, IK targets or combat hitboxes.
- Added localized contact flash/shards only when the designated striking hand/foot passes the geometric combat-contact check at the contact pulse.
- Reworked smear accents into speed-gated tapered shapes; slow movement no longer receives permanent speed lines.
- Replaced generic environment-prop offsets with deterministic frame-based push friction, ballistic throw arcs with damped bounce and damped bounce motion. Preview scrubbing and export use the same pure evaluator.
- Added regression coverage for dynamics, contact rendering, breakdown ordering and persistent prop motion.

## 2.2.4 logic and temporal QA
- Added per-frame Scene QA for both fighters after keyframe interpolation and rig evaluation, including manual keyframes, IK and foot-lock transitions. Large adjacent-frame root or joint discontinuities are reported with the frame and measured delta.
- Corrected landing recoil so horizontal travel is not applied twice, and removed duplicate easing during foot-lock release.
- Preserved an explicitly authored punch/kick when the same action breaks or pushes an environment prop; pure environment beats retain their separate interaction choreography.
- Added a default-film regression over four scenes, 480 frames, 28 beats and 13 designated-limb physical contacts. The 100/100 result is deterministic structural QA only; it is not an aesthetic score or an Alan Becker quality equivalence.

## 2.2.2 audit fixes
- Bound the combined Runway prompt and selected-scene continuity context to the provider's 1,000 UTF-16 code-unit limit. The user-authored prompt takes priority; scene context is shortened safely without splitting a surrogate pair. The UI and server enforce the same limit.
- Fixed rendered-frame Vision QA to send the browser-local OpenRouter key in the required request header.
- Corrected Foley timing so scene-local clip positions are translated to the current global film frame after scene reorder.
- Kept Foley assets from deleted scenes visible as unassigned clips with an explicit recovery action.
- Made malformed/unsupported imported audio tracks skippable with a visible warning instead of aborting the entire film export.
- Fixed late export-loop scheduling so the final valid timeline frame is rendered before the recording stops.
- Updated the export-contract test to inspect the current bounded frame-mapping helper rather than obsolete inline arithmetic; added dedicated Runway prompt and export-timing regression suites.

## 2.2.1 changes
- Added bounded upstream JSON parsing for Groq, OpenRouter and Runway responses, with provider-specific byte limits.
- Limited Vision QA to five ordered, unique frames, matching the editor sampling path.
- Corrected media-panel API-key instructions to match browser-local Settings storage. Groq placeholders are rejected by both the Settings indicator/save action and the server validator.
- Added request/response stream-cancellation regression tests.

## 2.2.0 redesign and personal-use changes
- Rebuilt the studio UI around a central stage, compact navigation, contextual inspector and focused Settings.
- Removed Supabase Cloud Sync, account registration/sign-in, cloud proxy routes, SQL/RLS setup and the shared `STICKFORGE_ACCESS_CODE` gate.
- Added personal API-key settings for Groq plus optional OpenRouter, Runway and ElevenLabs providers.
- Keys are stored in this browser's `localStorage`, excluded from project autosaves and `.stickforge` files, and sent only in provider-specific request headers to the same-origin API routes. They are not returned or saved by the server. Anyone controlling this browser profile can still inspect them; do not use this on a shared device.
- Media API routes do not fall back to server-side billable provider keys. A public deployment therefore cannot spend the owner's provider quota merely because a visitor opens the page.
- Improved default storyboard choreography, guard poses and movement-family classification to reduce T-pose openings and false clash classification of simultaneous stance/reset beats.
- Updated the WebM export loop to request 24 FPS capture and render from an elapsed-time clock. This is a requested capture cadence, not proof that every browser/device will sustain 24 FPS.

## API key setup

1. Start the app and open **Settings → Groq API**.
2. Paste your personal Groq key, choose **Verify key**, then **Save key**.
3. Optional: add OpenRouter for image generation/visual QA, Runway for video generation, or ElevenLabs for Foley. Save only the providers you use.
4. The demo project and local editing remain usable without an AI key; AI generation needs a valid Groq key and sufficient provider quota.

Provider key pages:
- Groq: https://console.groq.com/keys
- OpenRouter: https://openrouter.ai/keys
- Runway: https://dev.runwayml.com/
- ElevenLabs: https://elevenlabs.io/app/settings/api-keys

**Storage/security note:** `localStorage` is convenient, not a hardware-backed secret vault. A malicious browser extension, same-origin script injection or anyone with access to your browser profile may read these keys. Use a personal trusted browser profile, rotate a key if exposed, and never commit it to source control. No shared access code or account is required in personal-use mode.

## Local development — Windows PowerShell

```powershell
npm install
npm test
npm run typecheck
npm run build
npm run dev
```

Open `http://localhost:3000`.

No provider API key is required at build time. There are optional non-secret model override variables:

```env
GROQ_MODEL=openai/gpt-oss-20b
OPENROUTER_IMAGE_MODEL=google/gemini-nano-banana-3
OPENROUTER_VISION_MODEL=google/gemini-3.6-flash
```

Do not put provider API keys in `.env`, `NEXT_PUBLIC_*`, source files, project exports or Git. Enter keys in the app's Settings panel instead.

## Vercel deployment

- Root Directory: `.`
- Framework: Next.js
- Node.js: `22.x`
- Install: `npm install --no-audit --no-fund`
- Build: `npm run build`
- No access code, account provider or secret environment variables are required for personal mode.
- Optional model override environment variables are listed above; they are model identifiers, not credentials.

After deploying, enter your own provider keys in Settings in the browser you use. If the URL is public, other visitors can load the app and use it with their own keys. Their browser does not receive your localStorage data. Do not configure your personal provider keys as server environment variables on a public deployment.

## Important limitations

- The rig remains a 2D line-segment skeletal model; arbitrary mesh deformation, topology retargeting and a complete hand-drawn cel workflow are not implemented.
- Compatible vector cels use editable path interpolation. Raster cels cross-fade across keyed exposures; they are not optical-flow-warped or pixel-morphed. Unrelated vector silhouettes remain held rather than being forced into a false correspondence.
- Raster paint has independent transparent layers, visibility, opacity, reorder and stylus pressure. Texture brushes, masks, alpha-lock and advanced blend modes are not implemented.
- Environment physics includes swept translational CCD, OBB/SAT contacts, angular impulses, friction, distance/spring/revolute/weld constraints and four-piece debris fracture. The CCD does not fully sweep large rotations; the solver is not Box2D; shards are four rectangular debris bodies rather than arbitrary polygon fracture; soft bodies and articulated fighter rigid-body constraints are not implemented.
- Optical flow uses a bounded 640×360 working grid and selected frame pairs. It provides motion-vector diagnostics, not full-resolution all-frame tracking or semantic movement understanding.
- Local autosave audio depends on IndexedDB retention. Portable `.stickforge` files embed audio and should be kept as backups.
- Browser rendering depends on device performance, background-tab throttling and codec support. Actual decoded frame cadence and A/V sync must be verified in Chrome/Edge.
- Runway/ElevenLabs/OpenRouter features require the user's own accounts, API keys and quotas. No live provider call or Vercel deployment is claimed by a source-only audit.

## Quality verification

Run:

```powershell
npm test
npm run typecheck
npm run build
# after a successful production build and browser install:
npx playwright install chromium msedge
npm run test:e2e
```

The `npm test` suite contains deterministic source, motion, rig, storage, project-file, camera, environment, media and export-contract checks. A passing suite is not a substitute for Chrome/Edge playback/export tests or a real production deployment. See:
- `AUDIT_REPORT.md` — current audit evidence and caveats.
- `TASK.md` — current work register.
- `docs/ARCHITECTURE.md` — active architecture.
- `docs/RELEASE_CHECKLIST.md` — browser and production acceptance.
- `docs/VERCEL_DEPLOYMENT.md` — deployment settings.

## Design references

- Rive Inspector: https://rive.mintlify.dev/docs/editor/interface-overview/inspector
- Rive Timeline: https://github.com/rive-app/help-center/blob/master/editor/animate-mode/timeline.md
- Adobe Animate Timeline: https://helpx.adobe.com/animate/desktop/workspace-and-workflow/timeline.html
- Blender Grease Pencil animation: https://docs.blender.org/manual/en/5.0/grease_pencil/animation/introduction.html

## Project media portability in 2.5.0

- Imported music, dialogue and Foley binaries are stored in IndexedDB for browser autosaves; the compact localStorage snapshot retains only metadata. If IndexedDB is cleared, re-open a portable project file or re-import the source audio.
- Portable `.stickforge` exports embed audio binaries so projects can be moved to another browser or computer. Each embedded base64 asset is capped at 16 MiB and all embedded audio base64 data together is capped at 96 MiB; the total project payload is capped at 112 MiB.
- Raster drawing uses independent transparent 960×540 PNG layers per actor/frame with pressure-aware brush input and deterministic layer cross-fades. Vector paths retain editable anchors and Bézier handles; compatible vector drawings between keyed frames are interpolated. Raster cross-fade is not a pixel-morph or optical-flow warp.
