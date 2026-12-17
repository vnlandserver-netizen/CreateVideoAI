# STICKFORGE AI

**An AI-assisted 2D stick-figure animation studio powered by Groq.**

STICKFORGE AI turns a fight idea into a structured storyboard, provides an editable scene/beat timeline, previews a deterministic 2D skeletal stick-figure fight on a canvas, and exports the current scene as WebM in a supported browser.

The project is an original animation tool inspired by the *craft* of fast, readable 2D action animation. It must not copy Alan Becker's characters, scenes, assets, or distinctive protected material.

## Project status

- **Version:** `0.4.6`
- **Next.js:** `16.5.3` (pinned to the latest stable release checked on 2026-12-18)
- **Milestone:** Audit fixes for persistence, credentials, beat choreography and timeline integrity
- **Deployment target:** GitHub + Vercel
- **AI provider:** Groq Chat Completions API
- **Default model:** `openai/gpt-oss-20b`
- **Rendering approach:** Browser Canvas 2D skeletal rig + keyframe interpolation + MediaRecorder WebM

### Implemented in this starter

- Next.js App Router + TypeScript application shell.
- Dark animation-studio interface with director, cast, assets and rig editor panels.
- Original starter characters: VECTOR (cyan / speed) and RAZE (red-orange / power).
- Groq server route at `POST /api/generate`.
- Groq Structured Outputs in strict mode for all currently allowlisted models (GPT-OSS 20B/120B and Qwen 3.8 27B), followed by Zod validation. The Groq request schema uses only documented core schema constructs; scene/beat count constraints are enforced in Zod.
- Server health route at `GET /api/health` (reports whether a key/access code is configured, never returns either secret).
- Production-only mandatory shared access-code gate for the Groq generation endpoint (`STICKFORGE_ACCESS_CODE`, minimum 16 characters); known placeholders and surrounding whitespace are rejected.
- Demo storyboard with four scenes and editable action beats.
- Scene selection, play/pause, playhead scrubbing and basic beat timing/text edits.
- Deterministic Canvas 2D skeletal renderer for VECTOR and RAZE with independent root/body/head rotation, shoulder, elbow, hip and knee controls.
- Direct canvas handles for root, head, elbows, hands, knees and feet while paused in the Rig panel.
- Two-bone inverse kinematics for arm and leg end-effector dragging.
- Per-keyframe world-space left/right foot planting; planted feet remain anchored during pose interpolation.
- Root movement is constrained to the reachable range of pinned feet to avoid sliding contacts.
- Collision diagnostic overlay for inter-character limb/body proximity. This is a visual check, not an automatic collision response solver.
- Undo/redo history for storyboard and rig edits, keyboard shortcuts, and one-step transactions for canvas drags and group retiming.
- Keyframe multi-selection across VECTOR/RAZE timeline lanes (Shift-click to add; Ctrl/Cmd-click to remove).
- Drag one selected key or a selected group to retime it while preserving relative spacing; conflicting or out-of-range moves are rejected.
- In-app keyframe clipboard with deep-copy of pose and foot anchors; paste at the playhead creates new IDs and shifts the group forward to avoid occupied actor/frame slots.
- v1/v2 localStorage project fallbacks migrate into the v3 storage namespace.
- Beat-to-keyframe compiler that creates preparation, action, impact and recovery poses for both fighters.
- Per-joint keyframe editor with root position, body rotation, arm, forearm, thigh and shin controls.
- Linear, ease-in, ease-out and ease-in-out pose interpolation.
- Editable keyframe timing, actor-specific keyframe lists, timeline markers and optional root-motion path overlays.
- Rebuild-rig-from-beats action for regenerating the rig keys after storyboard beat edits.
- v0.1 localStorage projects migrate forward automatically; new rig keyframes are saved with the scene.
- Local browser autosave using `localStorage` (no account or cloud sync yet).
- Active-scene WebM export at 960×540 / 24 FPS using a dedicated offscreen Canvas and frame-by-frame capture when the browser supports manual canvas capture.
- Project handover documentation: `AGENT.md`, `TASK.md`, `CHANGELOG.md`, and `docs/ARCHITECTURE.md`.
- Pure keyframe utilities in `lib/keyframe-tools.ts` for deep clipboard cloning, conflict-aware group paste and shared-delta retiming.
- Storyboard duration normalization to the exact requested frame count, with non-overlapping beat intervals and a minimum three-frame duration for each beat.
- Runtime validation of local projects, including unique scene/beat/keyframe identities, non-overlapping beats, actor/frame uniqueness, coordinate bounds, duration consistency and project resource limits.
- Request-body size limits, JSON content-type validation, access-code header length cap, Groq timeout, sanitized provider errors, production access-code enforcement and baseline HTTP security headers.
- Corrupt local project data is backed up to a recovery key before it is skipped; autosave is blocked if a safe backup cannot be made. Autosave also refuses to replace the last restorable project with a snapshot larger than the 5 MiB UTF-8 restore limit.
- Scene timeline frame totals are authoritative when restoring project duration; project totals must resolve to whole seconds.
- Shared Groq model allowlist and Structured Outputs support are centralized in `lib/groq-config.ts`.

### Known limitations — do not mistake these for completed features

- The skeletal rig is a 2D line-segment rig, not a mesh-deformation or full-body dynamics system. The IK solver is a two-bone endpoint solver for arms and legs.
- Beat-to-keyframe compilation is deterministic but heuristic; an animator should review and refine generated poses.
- The collision overlay estimates intersections using 2D segment/capsule proximity and head-to-limb distance. It does not automatically resolve collisions, detect semantic hit intent, or generate knockback.
- WebM export captures the **active scene only**. It renders the scene frame-by-frame at 24 FPS; the MediaRecorder/canvas capture path still depends on browser support and timing.
- MP4, GIF, full-film batch export, audio mixing, frame-by-frame drawing and cloud project storage are not implemented yet.
- Projects are saved only in the current browser's local storage. Clearing browser data can remove them.
- The starter project has no authentication, user accounts, database, team collaboration, or asset marketplace.
- The included character reference images are concept references, not production-ready reusable vector rigs.
- Qwen 3.8 27B is currently marked Preview by Groq and has a 16,384-token output limit; the generation route caps completion output at 8,000 tokens to remain below that limit. Recheck the provider model page before changing the cap.


## Requirements

- Node.js 20.9+ (Node.js 22 LTS is recommended).
- npm 10+ recommended.
- A Groq API key for AI storyboard generation. The demo project and canvas preview can be used without a key.
- A modern browser. Chrome or Edge is recommended for WebM export.

## Run locally

1. Clone or download this repository.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Create `.env.local` in the project root. On macOS/Linux:

   ```bash
   cp .env.example .env.local
   ```

   On Windows PowerShell:

   ```powershell
   Copy-Item .env.example .env.local
   ```

4. Open `.env.local` and replace the Groq key placeholder. Also replace `STICKFORGE_ACCESS_CODE` with a private random value; do not leave the example placeholder in a production deployment:

   ```dotenv
   GROQ_API_KEY=gsk_your_real_key_here
   GROQ_MODEL=openai/gpt-oss-20b
   # Optional in local development. Required in production (16+ chars).
   STICKFORGE_ACCESS_CODE=replace_with_at_least_16_random_characters
   ```

5. Start the development server:

   ```bash
   npm run dev
   ```

6. Open `http://localhost:3000`.
7. Run all lightweight regression suites with `npm test`. It includes a TypeScript/TSX syntax pass and seven dependency-light module suites (eight suites total). Individual commands: `npm run test:syntax`, `npm run test:rig`, `npm run test:project`, `npm run test:storyboard`, `npm run test:beats`, `npm run test:security`, `npm run test:groq-config`, and `npm run test:deployment-config`.

The Groq key is read only by the server route. **Never rename it to `NEXT_PUBLIC_GROQ_API_KEY`, place it in client-side code, or commit `.env.local`.** In production, `STICKFORGE_ACCESS_CODE` is mandatory and must contain at least 16 characters; use 32+ cryptographically random characters and replace the example placeholder. In local development it is optional, but if set, the AI Director requires it. This shared-code gate is not a full account system or persistent rate limiter. Add durable rate limiting and proper authentication before inviting multiple users to a public deployment.

## v0.4 keyframe editing workflow

1. Pause playback and open the **Rig** tab.
2. Click a VECTOR or RAZE keyframe marker to select it. Hold **Shift** while clicking more markers to build a multi-selection across either lane. Use **Ctrl/Cmd-click** on a selected marker to remove it from the group.
3. Drag any selected marker horizontally. The whole selected group moves by the same frame delta, preserving relative timing. A move is rejected if it would go outside the scene or collide with an unselected key in the same actor lane.
4. Use **Copy** or `Ctrl/Cmd+C` to copy selected keys into the in-app clipboard. The clipboard includes pose values and optional foot-lock anchors.
5. Move the playhead to the desired insertion point and choose **Paste at F…** or press `Ctrl/Cmd+V`. Pasted keys receive new IDs. If the requested range is occupied, the group shifts forward to the next available range; it never overwrites existing keys.
6. Use **Undo/Redo** (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, `Ctrl/Cmd+Y`) to reverse the entire drag operation or paste operation in one step.
7. In the canvas, enable **Edit on canvas** while paused to move rig handles with IK. Foot planting and collision diagnostics remain available.
8. Adding a new beat preserves existing hand-edited rig keys. Use **Rebuild rig keys from beats** only when you intend to replace manual poses with freshly compiled poses.

The keyframe clipboard is local to the current open page session; it is not the operating-system clipboard and is not persisted after refresh. Pasting is constrained to the current scene and duration.

Rig angles are degrees. Root X/Y are Canvas pixels on the internal 960×540 stage. Root rotation affects the full skeleton; torso rotation pivots the upper body around the hip; head rotation pivots the head around the neck. VECTOR faces right and RAZE faces left. The root Y anchor is the floor baseline. Playback and timeline use 24 FPS.

## Configure Groq

Create/manage a key at [Groq Console](https://console.groq.com/keys).

Current implementation calls:

```text
POST https://api.groq.com/openai/v1/chat/completions
```

It requests a `stickforge_storyboard` JSON Schema. The current allowlist uses `strict: true` for GPT-OSS 20B, GPT-OSS 120B and Qwen 3.8 27B. All responses are parsed, validated with Zod, normalized to the exact requested total frame count, and adjusted so beat intervals do not overlap. Qwen strict support was checked against the current Groq model matrix; re-check it before changing model IDs. The default model is `openai/gpt-oss-20b`. Verify current model availability and Structured Outputs compatibility in the [Groq Structured Outputs documentation](https://console.groq.com/docs/structured-outputs) before changing defaults.

## Deploy to GitHub and Vercel

1. Create a new GitHub repository.
2. From the project root, run:

   ```bash
   git init
   git add .
   git commit -m "fix: audit STICKFORGE AI v0.4.6"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
   git push -u origin main
   ```

3. In [Vercel](https://vercel.com/), choose **Add New → Project** and import the GitHub repository.
4. Keep the detected Next.js build settings unless Vercel reports a specific issue.
5. In **Project → Settings → Environment Variables**, add:
   - `GROQ_API_KEY` = your Groq API key
   - `GROQ_MODEL` = `openai/gpt-oss-20b` (optional)
   - `STICKFORGE_ACCESS_CODE` = a cryptographically random shared code (required in Production, minimum 16 characters; 32+ recommended)
6. Apply the variables to Preview and Production (and Development if needed), then redeploy.
7. Open the deployed URL and test both the demo preview and AI storyboard generation.

Vercel environment variables are server-side configuration. After changing an environment variable, redeploy so the deployment receives the new value. See [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables) and [Vercel's Next.js deployment guide](https://vercel.com/docs/frameworks/full-stack/nextjs).

## Main routes

| Route | Purpose |
|---|---|
| `/` | Animation studio UI |
| `POST /api/generate` | Generate and validate a storyboard with Groq |
| `GET /api/health` | Report app status and whether Groq is configured |

## Repository map

```text
stickforge-ai/
├── app/
│   ├── api/
│   │   ├── generate/route.ts    # Groq generation endpoint
│   │   └── health/route.ts      # Safe configuration status
│   ├── globals.css              # Studio UI styles
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── animation-preview.tsx    # Keyframe-driven Canvas 2D skeletal renderer
│   ├── rig-editor.tsx           # Per-joint and keyframe controls
│   └── studio.tsx               # Main studio interface and state
├── lib/
│   ├── default-storyboard.ts    # Demo project
│   ├── rig-engine.ts            # Pose model, beat compiler, interpolation and foot-lock evaluation
│   ├── rig-geometry.ts          # Joint geometry, 2-bone IK and collision diagnostics
│   ├── keyframe-tools.ts        # Copy/paste and group-retime helpers
│   ├── beat-timeline.ts         # Beat free-slot allocation and overlap-safe retiming
│   ├── groq-config.ts           # Model allowlist and Structured Outputs capability
│   ├── security.ts              # Shared access-code validation
│   ├── storyboard-normalizer.ts # Exact requested duration and beat scheduling
│   ├── project-storage.ts       # Safe local project parsing and legacy migration
│   ├── types.ts
│   └── validators.ts
├── scripts/
│   ├── test-source-syntax.cjs
│   ├── test-rig-engine.cjs
│   ├── test-project-storage.cjs
│   ├── test-storyboard-normalizer.cjs
│   ├── test-beat-timeline.cjs
│   ├── test-security.cjs
│   └── test-groq-config.cjs
├── tsconfig.core-audit.json
├── public/characters/           # Concept reference sheets
├── docs/ARCHITECTURE.md
├── CHANGELOG.md
├── AUDIT_REPORT.md
├── AGENT.md                     # AI handover instructions
├── TASK.md                      # Project task register
├── .env.example
└── package.json
```

## v0.4.6 audit follow-up

- Neutral stance/reset/footwork beats compile to neutral poses; combined guard-and-kick beats preserve both actions.
- Storyboard normalization reserves at least three frames per beat and keeps deduplicated IDs within the 96-character schema limit.
- The generation route exports Vercel `maxDuration = 60`, longer than its 45-second Groq request timeout.

- API route rejects non-JSON content types with HTTP 415 and allows up to 8,000 completion tokens, below Qwen 3.8 27B's current 16,384-token output limit.
- Autosave and restore both enforce the same 5 MiB UTF-8 byte ceiling; multibyte text cannot bypass the limit by fitting within the JavaScript character count.
- The health endpoint and generation route reject common `.env.example` Groq API-key placeholders instead of reporting them as configured.
- The syntax regression suite parses `.d.ts` declaration files directly; it no longer passes declaration files to `transpileModule`.
- Added a repeatable TypeScript/TSX syntax regression test as the first stage of `npm test`.
- `npm run lint` is explicitly an alias for the TypeScript no-emit check; no ESLint configuration is currently included.

## v0.4.2 full-source audit fixes

- Prevented startup autosave from overwriting local projects before hydration completes.
- Production generation API now fails closed unless `STICKFORGE_ACCESS_CODE` is configured (16+ characters); API key remains server-only.
- Added request-size caps, provider timeout and sanitized error messages.
- Corrected Groq Structured Outputs mode: the currently allowlisted GPT-OSS 20B/120B and Qwen 3.8 27B models all use strict mode.
- Removed unconfirmed `minItems` / `maxItems` keywords from the Groq strict schema; array-count constraints are validated by Zod after response parsing.
- Centralized model allowlisting and strict-output capability in `lib/groq-config.ts`.
- Normalized all generated scenes to the exact requested total frame count and removed overlapping beat intervals.
- Added local project validation for unique scene/beat/keyframe IDs, non-overlapping beat intervals, unique actor/frame keyframes, plausible pose coordinates, foot-anchor bounds and whole-second total duration.
- Project duration is recalculated from scene frame totals when restoring, instead of trusting stale top-level metadata.
- Added known-placeholder rejection and a 512-character maximum for shared access-code headers.
- Added recovery backup for malformed local projects; autosave is blocked when backup cannot be preserved.
- Added a six-scene / 60-second limit for new scene creation.
- Reworked WebM export to render every frame on an offscreen 960×540 canvas at 24 FPS; export remains active-scene-only.
- Added baseline HTTP security headers.

## Quality and safety rules

- Keep the Groq key on the server only.
- Validate all AI output before the renderer consumes it.
- Treat AI output as untrusted data; never execute generated code.
- Preserve character identity and scene continuity.
- Default to real-time fast action. Slow motion must remain opt-in, not the default.
- Keep action readable: clear silhouettes, contact points, reactions, follow-through and grounded movement.
- Do not claim that a feature is complete until it is implemented and tested.
- Update `TASK.md`, `AGENT.md`, and this README when architecture, status, or setup instructions change.

## License

No license has been assigned yet. Until an explicit license is added, all rights are reserved by the project owner. Do not assume that this repository is open source for reuse.
