# STICKFORGE AI — Active Architecture 2.5.0

## 1. System overview

```text
Browser
  ├─ React personal studio (stage / tool rail / inspector / timeline tools)
  ├─ browser-local provider Settings (localStorage; not in project files)
  ├─ local autosave + .stickforge import/export
  ├─ Canvas 2D preview + rig / IK / keyframes / actor-isolated vector + multi-layer raster cels / combat / camera / CCD + OBB environment physics and joints
  ├─ Web Audio SFX + imported music/dialogue/Foley (IndexedDB autosave, portable project embedding)
  ├─ GIF worker and MediaRecorder WebM/conditional MP4 export
  └─ same-origin API calls with provider-specific request headers

Next.js Node routes
  ├─ /api/generate, /api/review-scene
  ├─ /api/regenerate-scene, /api/regenerate-beat
  ├─ /api/health (model info + Groq key verification)
  └─ /api/media/image, vision, video, sound

External providers
  ├─ Groq: storyboard and director/review calls
  ├─ OpenRouter: image generation/editing + rendered-frame Vision QA
  ├─ Runway: asynchronous video tasks
  └─ ElevenLabs: generated Foley/SFX
```

Runway Seedance 2.5 prompts are built by `lib/runway-prompt.ts`: the combined prompt and scene continuity note must not exceed 1,000 UTF-16 code units. The user's prompt is prioritized; selected-scene context is shortened to fit.

The server is a bounded same-origin proxy. Incoming JSON and upstream provider JSON/audio/video bodies are byte-limited and streamed; provider JSON is parsed only after its response-size limit has been enforced. It does not keep user provider keys and does not fall back to server-side billable API secrets. Browser keys are held in `localStorage`, attached to calls as provider-specific headers and never placed in a project file. Anyone with control of the browser profile or same-origin script execution can read them; this must remain explicit in Settings.

## 2. AI request lifecycle

`POST /api/generate` accepts a browser-supplied `x-groq-api-key`, bounded JSON, selected model and brief. Groq returns a structured storyboard; Zod validates it and the normalizer enforces project duration and non-overlapping beat windows. The model plans the action; it does not return a rendered video.

`POST /api/review-scene` performs multi-perspective structured review. Deterministic `lib/scene-quality.ts` checks timing/contact/continuity/variety/composition separately. `/api/media/vision` reviews up to eight selected rendered samples and receives a bounded downsampled Horn-Schunck optical-flow summary between them; it does not analyze every full-resolution video frame.

## 3. Animation pipeline

```text
brief
 → Groq structured beats and numeric actor/target poses
 → Zod + storyboard normalizer
 → motion family and six-phase compiler + generated breakdown key
 → rig interpolation + IK + foot pins + combat contact
 → camera/environment evaluation + beat-aware camera planner
 → Canvas 2D + procedural VFX + frame-specific vector drawing cels (including arrow and Bézier tools) and frame-keyed face/hand acting
 → Web Audio timeline
 → browser MediaRecorder export
```

Verified designated-limb contact also derives a bounded directional recoil pose from attacker velocity, impact intensity and reaction metadata; this response is deterministic, render-only and settles back to the authored pose. Vision QA samples up to eight frames, retaining scene endpoints and prioritizing high-impact contact frames. The AI Director prompt explicitly reinforces the twelve animation principles, readable silhouette and acting intent.

The rig is still a 2D skeletal line-segment model. Keyframe interpolation and deterministic procedural pose functions create movement. Melee/clash compilation inserts a breakdown pose between drive and contact when there are enough frames in the phase window. `lib/animation-dynamics.ts` samples per-frame velocity, acceleration and shortest-path angular motion to add restrained render-only overlap and bounded squash/stretch; it does not change stored keyframes, IK targets or hitboxes. Contact accents are drawn only after a designated-limb geometric contact test. Smear shapes are gated by actual displacement. `lib/environment-motion.ts` evaluates frictional pushes, ballistic throws and damped bounces from absolute frame age, so scrubbing and export do not depend on accumulated time.

The character workshop adds saved accent/face/hand styling and actor-specific frame-keyed acting changes. The drawing editor keeps guide, raster PNG and vector ink surfaces independent; vector paths expose editable anchors and cubic Bézier control handles, while raster cels are transparent 960×540 PNG images. Compatible consecutive vector cels are arc-length resampled and interpolated; incompatible drawings remain held to avoid false silhouette morphs. Imported music, dialogue and Foley are embedded in portable project files and indexed in browser-local IndexedDB for autosave recovery.

Environment props use a deterministic swept translational broadphase followed by oriented-box (OBB) SAT contacts. Approximate contact points apply mass/inertia-weighted linear and angular impulses, restitution and friction. Distance and spring constraints capture the current body-center spacing; revolute/weld constraints use shared world-space anchors, and Studio type/body rebinding recalculates constraint geometry to avoid creation impulses. The constraints use bounded iterative position/angle solving; beat-level fracture creates four rectangular debris bodies, and build/break events manage parent/debris lifecycle. This is a compact 2D environment solver, not a general-purpose engine: large rotational sweeps, soft bodies, arbitrary polygon fracture and rigid-body fighter articulation are not implemented. Optical-flow diagnostics use a coarse-to-fine Horn-Schunck field on bounded 640×360 samples; they summarize selected rendered-frame pairs and do not replace full-resolution/all-frame inspection or semantic motion understanding.

## 4. Studio UI architecture

The redesigned app uses a compact left tool rail, a central stage and work area, a contextual right inspector, and focused editor subpanels. The UI is informed by common animation-editor patterns: selection-driven Inspector (Rive), organized frame/layer timeline (Adobe Animate), and keyed/deformed 2D object animation (Blender Grease Pencil). It is not an imitation of their UI.

Navigation is limited to the main functions: AI Director, Characters, Assets & Effects, Rig, Combat, Audio and Settings. Cloud Sync/account panels were removed from personal mode.

## 5. Provider-key contract

| Provider | Browser header | Browser storage |
|---|---|---|
| Groq | `x-groq-api-key` | `stickforge-groq-api-key-v1` |
| OpenRouter | `x-openrouter-api-key` | `stickforge-media-api-keys-v1` |
| Runway | `x-runway-api-key` | `stickforge-media-api-keys-v1` |
| ElevenLabs | `x-elevenlabs-api-key` | `stickforge-media-api-keys-v1` |

No `STICKFORGE_ACCESS_CODE`, account sign-in, Supabase or server-side provider-secret fallback is used in 2.5.0 personal mode. Model override environment variables are allowed because they are non-secret identifiers.

## 6. Deterministic scene and temporal QA

Scene QA validates normalized beat semantics, target/reaction metadata, strike-limb contact against hurtboxes, camera composition, environment-prop references and repeated action patterns. It now samples the compiled rig at every frame for both actors after keyframe interpolation, IK and foot-lock evaluation. Conservative limits flag frame-to-frame root X/Y jumps and shortest-path joint-angle discontinuities. These rules catch structural/temporal defects; they do not assess acting quality, silhouette appeal, visual taste, motion blur or rendered-pixel fidelity.

## 7. Export

Preview draws at logical 960×540. Full-film export copies to a separate 1920×1080 canvas and calls `captureStream(24)`. The render loop uses elapsed wall-clock deadlines and `requestAnimationFrame` to let the browser composite frames. The requested rate is not a guarantee: device performance, browser throttling and codecs must be measured from the decoded output. The export clock clamps to the final valid frame so a late main-thread wake-up does not stop with the penultimate pose. Imported Foley start frames are scene-local in the editor and translated to film-global offsets at export, using stable scene IDs so reorder operations preserve ownership. Deleted-scene clips remain visible as unassigned session assets until reassigned or removed. Unsupported imported audio is skipped with a warning rather than aborting the entire film.

## 8. Deployment and limitations

Vercel hosts the Next.js application and short provider proxy calls. It does not render the full film. Node 22 and Webpack are pinned. The source-only CI/test suite does not replace full dependency-backed typecheck/build, live provider verification, Chrome/Edge export QA or Vercel Preview acceptance. Optical-flow diagnostics are bounded to a 640×360 working grid and selected frame pairs; raster cels are transparent multi-layer PNG paint stacks per actor/frame with cross-fades; vector in-betweening is limited to compatible ordered stroke structures.
