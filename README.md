# STICKFORGE AI

**AI-assisted 2D stick-figure animation studio powered by Groq.**

STICKFORGE turns a fight brief into a structured storyboard, asks Groq for numeric poses for both fighters, validates the plan, compiles editable keyframes, previews a 2D Canvas animation, and exports a complete short film from the browser.

The visual direction learns from broad 2D action-animation craft: clear silhouettes, readable staging, fast timing, anticipation, smear frames, contact, follow-through and environmental interaction. STICKFORGE uses original characters and assets. Do not copy Alan Becker's characters, scenes, logos, assets or distinctive protected expression.

## Release

- **Version:** `2.1.3`
- **Framework:** Next.js 16.5.3 App Router, React 19.2.0, TypeScript.
- **AI providers:** Groq Chat Completions for story/choreography; OpenRouter Gemini for image generation/editing and rendered-frame Vision QA; Runway for video generation; ElevenLabs for Foley/SFX. All credentials are server-side. Default Groq model: `openai/gpt-oss-20b` (the slug does not require an OpenAI API key).
- **Animation:** Canvas 2D skeletal rig, 13-channel pose snapshots, two-bone IK, foot pins, keyframes, Bezier motion, onion skin, smear frames, proportions and walk/run cycles.
- **Combat / Motion 2.1.x:** actor/target choreography, eight combat styles, six-phase motion compilation, lead-limb-specific hitbox/hurtbox contact fitting, progressive frame-by-frame recoil/launch, parabolic airborne travel, IK-based landing, facing-aware rig geometry, automatic world-space foot planting, and aerial-combo continuity across short gaps/simultaneous clashes.
- **AI tools:** story/choreography generation, multi-perspective Groq scene review, OpenRouter rendered-frame Vision QA, deterministic engine QA (including camera-space fighter readability) and single-beat regeneration.
- **Media routes:** `/api/media/image` and `/api/media/vision` use OpenRouter; `/api/media/video` uses asynchronous Runway tasks; `/api/media/sound` uses ElevenLabs. All provider keys remain server-side.
- **Audio:** frame-indexed procedural combat SFX, ElevenLabs-generated Foley clips, plus session-only imported music and dialogue tracks with individual volume controls.
- **Project:** local autosave, portable `.stickforge` files, scene duplicate/reorder/delete, Undo/Redo, optional Supabase Cloud Sync.
- **Export:** full-film WebM; MP4 when MediaRecorder supports an MP4 codec; animated GIF preview up to 10 seconds.
- **Sprite tools:** pixel-exact row/column slicing, preserves non-divisible image edges, maximum 256 cells and 32 megapixels.

> **Verification caveat (v2.1.3):** 29 deterministic regression suites (including project persistence, deep scene-clone, duration-contract, and bounded ElevenLabs-stream regressions), source syntax checks (58 TS/TSX modules plus one declaration file) and strict isolated core TypeScript check pass. The full Next.js typecheck/build, browser playback QA, live Groq, Supabase and Vercel verification are not claimed because dependencies could not be installed: npm registry DNS returned `EAI_AGAIN`. See `AUDIT_REPORT.md`, `docs/RELEASE_CHECKLIST.md` and `docs/VERCEL_DEPLOYMENT.md`.

## What the AI actually does

### Generation

The app makes one Groq generation request with a multi-role director prompt. This is not a group of five independent agents. The model returns a strict structured storyboard with an explicit combat archetype for every beat. Separate media routes handle image generation/editing, video generation, Foley and rendered-frame Vision QA. Each beat includes an actor, target, action, movement, reaction, contact ratio, impact, VFX/SFX cues and numeric `actorPose`/`targetPose` snapshots. Each rig pose contains 13 numeric channels.

The server validates the response with Zod and normalizes scene/beat duration and timeline constraints. The browser compiler converts each action into six chronological phases: anticipation, wind-up, drive, contact, follow-through and recovery. It applies hitbox/hurtbox contact fitting, holds the target in a brace at the contact frame, then starts recoil on the following frame. Eight combat styles are supported: martial arts, speedster, aerial, heavy, weapon, energy, tactical and environmental. Older projects without numeric poses remain importable through deterministic fallback poses. Groq plans story and editable motion data; OpenRouter generates/edits images and reviews rendered frames; Runway handles provider-based video generation; the local rig engine draws its own editable 2D animation.

### AI review and shot revision

- **AI scene review:** four independent Groq review calls run in parallel for staging/continuity, combat choreography, timing/pose readability, and camera/visual direction. Partial success is accepted; issues are deduplicated and merged by severity.
- **Single-shot regeneration:** regenerates one selected beat while preserving its beat ID and exact frame window; neighboring beats are sent as continuity context.
- **Whole-scene regeneration:** existing scene-level regeneration remains available.
- **Engine QA:** deterministic code checks timing, attack/reaction pairs, contact, continuity, variety, VFX and audio metadata. This checks structured scene data, not rendered pixels.

## Implemented features

### Animation and rigging

- Original VECTOR and RAZE character rigs.
- Root, head, torso, bilateral upper-arm/forearm and thigh/shin controls.
- Direct canvas joint manipulation, two-bone IK, foot locks and joint bounds.
- Keyframe multi-select, copy/paste, group retiming, easing, Undo/Redo.
- Motion paths and cubic Bezier trajectories.
- Onion skin, generated smear-frame overlays, character proportion controls, visible root-local squash/stretch and overlapping-action interpolation with delayed torso/limb/head response.
- Walk/run cycle presets and reusable pose/combo presets.

### Motion 2.1 and combat choreography

- Six-phase action compiler: anticipation, wind-up, drive, contact, follow-through and recovery.
- Eight combat archetypes with distinct preparation and follow-through: martial arts, speedster, aerial, heavy, weapon, energy, tactical and environmental.
- Physical melee contact fitting uses the same hitbox/hurtbox detector as combat diagnostics.
- Target brace is keyed at the exact contact frame; recoil begins on the next frame.
- Initial VECTOR/RAZE staging is tighter, with visible root/limb travel and foot planting.
- Engine QA checks physical overlap at contact, minimum beat timing, approach/retreat root travel, missing long-scene camera plans, shot variety, continuity and repeated beats.
- Approach/retreat are verified at compiler output level to produce opposite root travel while preserving grounded altitude; legacy target-landing foot anchors are regenerated instead of freezing stale positions.
- Planned-pose comparison treats missing optional squash/stretch fields as neutral scale, preventing NaN from silently rejecting valid legacy/AI poses.

### Combat and VFX

- Actor/target roles, attack/defense/movement/clash categories and target reaction poses.
- Diagnostic hitbox/hurtbox volumes, contact-point detection and knockback poses.
- Editable hit/hurt radii and combat-zone overlay.
- Combo presets and beat insertion into the current scene.
- Procedural Canvas effects: speed trail, afterimage, impact burst, block sparks, shockwave, dust, energy aura and slash trail.
- VFX are procedural Canvas primitives, not an extensive hand-drawn sprite library.

### Audio and video

- Frame-indexed generated combat SFX are scheduled against the full-film audio clock.
- Import one music track and one dialogue track; set individual gain and master SFX gain.
- Imported audio is held in browser session memory. Re-import after reload; external audio is not embedded into `.stickforge` files.
- Full storyboard export in scene order at a 1920×1080 output canvas and intended 24 FPS.
- WebM via browser MediaRecorder. MP4 is offered only when the browser reports a supported MP4 recorder codec.
- GIF uses a worker-based encoder, 480×270, 12 FPS, silent, maximum 10 seconds. LZW code-width transitions are covered by a deterministic boundary fixture independently decoded during audit.
- Keep the browser tab visible during video export. Browser throttling, codecs, available memory and device performance affect output.
- No server-side/background render queue is included. Long or unattended renders need an external worker/queue service.

### Sprite sheet tools

- Import PNG/JPEG/WebP/GIF raster sprite sheets (12 MiB file, 32 megapixel and 16,384 px dimension limits).
- Slice configurable grids of up to 256 cells; pixel-exact boundaries preserve right/bottom remainder pixels.
- Clamp selection after grid edits, preview cells and export individual PNG frames.
- This is a slicer/import tool, not an AI sprite generator or full frame-by-frame drawing editor.

### Projects and Cloud Sync

- Local autosave with corruption recovery, schema validation and project-size limits.
- Portable, versioned `.stickforge` import/export with legacy v0.x migration.
- Scene create/duplicate/reorder/delete, safe IDs, duration recalculation and Undo/Redo.
- Optional Supabase Cloud Sync using email/password auth and user-scoped Row Level Security.
- Cloud Sync is disabled unless `SUPABASE_URL` and `SUPABASE_ANON_KEY` are configured and `supabase/schema.sql` is applied. No service-role key is required or accepted.

## Requirements

- Node.js `22.x` is pinned in `package.json`, `.nvmrc` and GitHub Actions to keep Vercel and local builds aligned.
- npm 10 or newer.
- Groq API key for AI generation. Demo storyboard and editing can be used without Groq.
- Modern desktop Chrome or Edge recommended for rendering.
- Optional Supabase project for Cloud Sync.

## Local setup — Windows PowerShell

```powershell
# Install exact dependency versions and generate package-lock.json.
npm install

# Create local environment file.
Copy-Item .env.example .env.local

# Edit .env.local, then validate the project.
npm test
npm run typecheck
npm run build
npm run dev
```

Open `http://localhost:3000`.

Example `.env.local`:

```env
GROQ_API_KEY=gsk_your_real_key
GROQ_MODEL=openai/gpt-oss-20b
STICKFORGE_ACCESS_CODE=use_a_random_secret_at_least_32_chars

# Image generation, image editing and Vision QA (one key for both Gemini models)
OPENROUTER_API_KEY=replace_with_your_openrouter_key
OPENROUTER_IMAGE_MODEL=google/gemini-nano-banana-3
OPENROUTER_VISION_MODEL=google/gemini-3.6-flash


# Optional media providers: generated video and Foley
RUNWAYML_API_SECRET=your_runway_secret
ELEVENLABS_API_KEY=your_elevenlabs_key

# Optional Cloud Sync
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_supabase_anon_key
```

Never commit `.env.local`. Keep `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `RUNWAYML_API_SECRET` and `ELEVENLABS_API_KEY` server-side; never prefix provider secrets with `NEXT_PUBLIC_`. Create the OpenRouter key at https://openrouter.ai/keys. OpenRouter routes image generation/editing to Gemini Nano Banana 3 and visual QA to Gemini 3.6 Flash by default. Nano Banana 3 supports reference-image editing and the OpenRouter endpoint exposes native `background` modes (`auto`, `opaque`, `transparent`). The Groq-hosted `openai/gpt-oss-20b` model slug does not require an OpenAI API key. The access code is a shared deployment gate, not a full multi-user identity system. Use a long random value and keep it private.

### Supabase Cloud Sync setup

1. Create a Supabase project.
2. Copy the Project URL and anon/public key to `SUPABASE_URL` and `SUPABASE_ANON_KEY` in local/Vercel server environment variables.
3. Run `supabase/schema.sql` in the Supabase SQL Editor. It creates `stickforge_projects` and user-scoped RLS policies.
4. Configure Supabase Auth email/password provider and the allowed Site URL/redirect settings for your domain.
5. Redeploy after setting environment variables.
6. Open the Cloud Sync panel, sign up or sign in, then save a project.

The Supabase anon key is designed to be public by Supabase, but STICKFORGE keeps it server-side. Never put a service-role key in this application. RLS is mandatory. Cloud API requests use same-origin checks, HttpOnly cookies, bounded payload validation and the signed-in user's access token. Live Supabase configuration has not been tested in this release environment.

More details: `docs/SUPABASE_CLOUD_SYNC.md`.

## Useful commands

| Command | Purpose |
|---|---|
| `npm run dev` | Local development server |
| `npm test` | All 29 deterministic regression suites |
| `npm run test:ai-review` | Multi-perspective AI review contract |
| `npm run test:cloud-sync` | Cloud config, cookies, origin and RLS contract tests |
| `npm run test:audio-engine` | Frame-accurate SFX scheduling tests |
| `npm run test:scene-quality` | Deterministic engine QA tests |
| `npm run test:sprite-sheet` | Sprite grid geometry and edge-pixel coverage tests |
| `npm run typecheck` | Full TypeScript check; requires installed dependencies |
| `npm run build` | Next.js production build |
| `npm run check` | Tests + full typecheck + production build |

## GitHub and Vercel deployment

See [`docs/VERCEL_DEPLOYMENT.md`](docs/VERCEL_DEPLOYMENT.md) for the exact project settings and troubleshooting flow.

1. On a machine with npm registry access, run `npm install`. This repository source archive currently has no generated `package-lock.json` because npm registry DNS was unavailable in the authoring environment.
2. Commit the generated `package-lock.json`. CI uses `npm ci` when the lockfile exists. Vercel uses the explicit `npm install --no-audit --no-fund` command in `vercel.json`; npm reads the committed `package-lock.json` when present.
3. Run `npm test`, `npm run typecheck`, `npm run build` locally.
4. Push to GitHub. `.github/workflows/ci.yml` runs install, tests, whole-app typecheck and production build.
5. Import the repository in Vercel with Root Directory `.`. `vercel.json` pins the Next.js framework, npm install command and `npm run build`.
6. Configure `GROQ_API_KEY`, `OPENROUTER_API_KEY`, and `STICKFORGE_ACCESS_CODE` in Vercel Environment Variables. Add `RUNWAYML_API_SECRET` for generated video and `ELEVENLABS_API_KEY` for Foley. For Cloud Sync, also configure `SUPABASE_URL` and `SUPABASE_ANON_KEY` and apply the SQL schema.
7. Redeploy after environment variable changes. Follow `docs/RELEASE_CHECKLIST.md` before promoting to Production.

Groq generation/review routes run in Node.js with a 45-second upstream timeout and Vercel `maxDuration=60`. Video rendering is browser-side; do not run full film rendering inside a Vercel Function.

## Repository structure

```text
app/
  api/                 # Groq generation, review, regeneration, health, Supabase proxy
components/             # Studio, rig editor, preview, audio, sprite-sheet, cloud UI
lib/                    # AI schemas, rig/combat/audio/project/cloud engine modules
workers/                # GIF encoder worker
supabase/               # SQL schema and RLS policies
docs/                   # Architecture, project format, release and cloud setup
scripts/                # Deterministic regression suites
AGENT.md                # Long-term project handover for AI coding agents
TASK.md                 # Completed/in-progress/next work register
CHANGELOG.md             # Release history
AUDIT_REPORT.md          # Verification evidence and remaining limitations
```

## Design and safety principles

- Groq secrets and Supabase user sessions remain server-side.
- Never put secrets in `NEXT_PUBLIC_*`, source files or project exports.
- Validate every AI response and imported project before use.
- Keep animation rendering deterministic and editable; never treat generated prose as executable code.
- Preserve original characters and assets; do not copy protected characters, scenes, logos or distinctive protected expression.
- Do not claim full production readiness until dependency-backed build, browser QA, live Groq and Vercel Preview tests pass.
