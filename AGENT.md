# STICKFORGE AI — Agent Handover

## Current project state
- Project: STICKFORGE AI
- Current version: `2.3.1` (verified-contact render-only impact response, eight-frame Vision QA, twelve-principle animation direction and deterministic environment motion)
- Baseline source lineage: v2.1.3 audit baseline
- Workflow: Windows local development → GitHub → Vercel
- User-facing language: Vietnamese; English identifiers/code are acceptable
- Runtime: Next.js 16.5.3, React 19.2.0, TypeScript, Node 22.x
- AI planning: Groq Chat Completions
- Optional media: OpenRouter, Runway, ElevenLabs

## Release truth
The current working tree has deterministic regression checks. `npm test` should be run before each handoff. Full dependency-backed Next.js typecheck/build, browser export QA, live provider calls and Vercel deployment must not be claimed unless freshly run. The source archive intentionally does not contain `node_modules` or a fabricated lockfile. Generate a real lockfile with `npm install` on a machine that can reach npm registry.

## Product intent
A personal browser animation studio that turns a natural-language fight idea into an editable 2D stick-figure storyboard and browser-rendered film. It must not degrade into a prompt generator or a thin provider wrapper.

Core requirements:
- Clear silhouettes, aggressive but readable choreography, visible anticipation/contact/follow-through/recovery.
- Meaningful root travel, hip/torso rotation, arm/leg counterbalance and target reaction.
- Camera plans and environment interaction that support the action, not hide it.
- Editable storyboards, rig/keyframes, scenes, audio and project files.
- Original character, environment and choreography designs. Use broad craft principles only; do not copy Alan Becker characters, scenes, assets, logos or distinctive protected expression.

## Character canon
### VECTOR
Black slim athletic stick figure; cyan V-shaped chest core and cyan wrist/ankle accents. Speed, precision, dodge, parry, dash and counter-combo.
### RAZE
Black slightly broader stick figure; red-orange chest core and matching accents. Pressure, heavy strikes, destructive attacks and knockback.
Keep colors, silhouettes and combat identities consistent unless the owner explicitly changes canon.

## Active architecture
- `components/studio.tsx`: main studio, navigation, local project persistence, AI generation, history, export and Settings.
- `components/animation-preview.tsx`: Canvas rendering, rig display, VFX, environment and preview.
- `components/rig-editor.tsx`: rig/keyframe editing.
- `components/media-generation-panel.tsx`: optional image/video/Vision/Foley workflows.
- `app/api/generate/route.ts`: Groq storyboard generation.
- `app/api/review-scene/route.ts`: multi-perspective scene review.
- `app/api/regenerate-scene/route.ts`, `app/api/regenerate-beat/route.ts`: targeted regeneration.
- `app/api/media/*`: OpenRouter image/Vision, Runway video, ElevenLabs SFX proxies.
- `app/api/health/route.ts`: health/model info and Groq key verification (POST).
- `lib/motion-engine.ts`: combat-family classification and procedural phase poses.
- `lib/rig-engine.ts`, `lib/rig-geometry.ts`: keyframe compilation, generated breakdown poses, evaluation, IK, foot pins and geometry.
- `lib/animation-dynamics.ts`: render-only velocity/acceleration sampling, overlapping secondary motion, bounded squash/stretch and impact envelopes.
- `lib/camera.ts`: camera timeline and interpolation.
- `lib/environment-motion.ts`: deterministic frame-based prop push/throw/bounce motion.
- `lib/scene-quality.ts`: deterministic scene QA.
- `lib/project-storage.ts`, `lib/project-file.ts`, `lib/scene-tools.ts`: local storage, portable files and scene operations.
- `lib/audio-cues.ts`, `lib/audio-engine.ts`: frame-indexed SFX.
- `lib/bounded-response.ts`: bounded streaming of provider responses.

Cloud Sync, Supabase auth/proxy/schema and shared access-code authorization were removed in v2.2.0. Do not reintroduce them unless the owner requests them.

Provider responses are byte-bounded before JSON parsing; incoming media streams must be cancelled on overflow. Vision QA accepts up to five unique, increasing frame samples. Runway Seedance 2.5 `promptText` is limited to 1,000 UTF-16 code units; use `lib/runway-prompt.ts` to budget scene context before submitting.

## Personal API-key contract
- Groq key: `GROQ_KEY_STORAGE` in browser `localStorage`; sent in `x-groq-api-key`.
- Optional provider keys: `MEDIA_KEYS_STORAGE`; OpenRouter `x-openrouter-api-key`, Runway `x-runway-api-key`, ElevenLabs `x-elevenlabs-api-key`.
- Keys are never included in autosave JSON or `.stickforge` exports.
- Server routes must accept only browser-supplied keys and must not fall back to billable provider environment secrets. This is intentional for a public Vercel deployment.
- `localStorage` is readable by same-origin script and the browser profile owner; Settings must clearly disclose this.
- Model name environment variables are allowed because they are not credentials.
- No access code, sign-in or user account is required for personal mode.

## Motion and export contracts
- Default storyboard: four scenes, 120 frames each (20 seconds at 24 FPS), explicit actor roles and a varied action sequence.
- Motion compilation uses six ordered phases: anticipation, wind-up, drive, contact, follow-through and recovery. Melee/clash beats also receive a generated breakdown key between drive and contact where the frame window permits.
- A legacy `actor="both"` does not imply a clash. Only explicit clash metadata or actual simultaneous-collision wording should classify as clash.
- Movement metadata must take precedence over incidental words such as "reset".
- Guard pose must not default to horizontal T-pose arms.
- Render-only secondary dynamics use previous-frame velocity/acceleration and never mutate saved poses or collision geometry. Smear/impact accents are conditional on movement/contact. Environment props use a pure frame-based motion evaluator so scrub and export remain deterministic.
- Video export requests `captureStream(24)`, renders on an elapsed-time clock, clamps scheduling to the last valid film frame, and records from a separate 1920×1080 canvas. Scene-local Foley frames are resolved to film-global offsets at export. This is not proof that every browser maintains 24 FPS; validate decoded output.
- WebM is primary; MP4 only when supported by MediaRecorder.

## Development and verification
```powershell
npm install
npm test
npm run typecheck
npm run build
npm run dev
```

Keep the following truthful distinctions:
- Source syntax/core tests ≠ full Next.js typecheck/build.
- Test contract ≠ live provider acceptance.
- `captureStream(24)` requested ≠ decoded output exactly 24 FPS.
- A Canvas screenshot ≠ finished animation quality.
- Source review ≠ Vercel production deployment.

Update `README.md`, `TASK.md`, `CHANGELOG.md`, `AUDIT_REPORT.md` and affected docs after substantive edits.
