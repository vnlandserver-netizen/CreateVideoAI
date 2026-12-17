# STICKFORGE AI — Architecture Notes

## Current request/data flow

```text
Browser Studio
  ├─ GET /api/health
  │    └─ Returns status + boolean groqConfigured (never the secret)
  │
  └─ POST /api/generate
       ├─ Require STICKFORGE_ACCESS_CODE in production (timing-safe comparison)
       ├─ Enforce 16 KiB request-body cap and 45-second provider timeout
       ├─ Validate request with Zod
       ├─ Read GROQ_API_KEY on the server
       ├─ Call Groq Chat Completions
       ├─ Request strict JSON Schema output for the currently supported GPT-OSS and Qwen models
       ├─ Parse response JSON
       ├─ Validate storyboard with Zod
       ├─ Normalize total project duration and scene frame allocation
       ├─ Shift overlapping beat intervals into a non-overlapping schedule
       └─ Return typed storyboard JSON

Browser Studio
  ├─ Hydrates and validates localStorage before enabling autosave
  ├─ Stores storyboard/project name/idea and editor preferences in localStorage
  ├─ Displays scene and beat timeline
  ├─ Rig engine compiles story beats to character-specific keyframes
  ├─ Canvas 2D renderer evaluates interpolated skeletal poses each frame
  ├─ Rig editor stores per-joint pose changes in scene data
  └─ Offscreen Canvas renders every active-scene frame at 24 FPS; MediaRecorder writes WebM
```

## Current storyboard data model

```ts
interface Storyboard {
  title: string;
  logline: string;
  durationSeconds: number;
  characters: ("vector" | "raze")[];
  scenes: AnimationScene[];
}

interface AnimationScene {
  id: string;
  title: string;
  durationFrames: number;
  summary: string;
  beats: AnimationBeat[];
  rigKeyframes?: RigKeyframe[]; // optional for v0.1 migration
}

interface AnimationBeat {
  id: string;
  startFrame: number;
  endFrame: number;
  actor: "vector" | "raze" | "both";
  action: string;
  move: string;
  target: string;
  effect: string;
  impact: number; // integer 1–5
}
```

The beat schema remains the AI planning layer. The v0.2+ client-side compiler transforms these beats into explicit keyframes. The compiler is rule-based and should be treated as an editable starting point, not a collision-aware animation solver.

## Implemented rig model (v0.4.3)

`AnimationScene.rigKeyframes` is optional for v0.1 compatibility and populated when a scene is compiled or edited. Each keyframe contains:

```ts
interface RigKeyframe {
  id: string;
  frame: number;
  actor: "vector" | "raze";
  label: string;
  easing: "linear" | "ease-in" | "ease-out" | "ease-in-out";
  footLocks?: { leftFoot?: { x: number; y: number } | null; rightFoot?: { x: number; y: number } | null };
  pose: {
    rootX: number; rootY: number;
    rootRotation: number; headRotation: number; torsoRotation: number;
    leftUpperArm: number; leftForearm: number;
    rightUpperArm: number; rightForearm: number;
    leftThigh: number; leftShin: number;
    rightThigh: number; rightShin: number;
  };
}
```

Coordinate rules:
- Canvas stage is 960×540 at 24 FPS.
- Angles are degrees, measured for limb segments relative to the local downward axis.
- `rootX` and `rootY` are canvas pixels; `rootY` is the ground baseline anchor. Root rotation affects the full skeleton; torso rotation pivots the upper body around the hip; head rotation pivots around the neck.
- VECTOR faces right; RAZE faces left. Local pose values are mirrored by the renderer.
- The evaluator sorts keys by frame, linearly interpolates root coordinates and uses shortest-path angle interpolation for rotations/joints after applying destination-key easing. Optional foot anchors are evaluated in world space and the two-bone leg solver reapplies the planted constraints to the interpolated pose.
- Each character must keep at least one keyframe. The UI prevents deleting the final key for that actor and prevents duplicate frame assignments when retiming a selected key.

`compileBeatsToKeyframes()` builds prep/action/impact/recovery keys based on action keywords (dash, dodge, block, recoil, kick, jump, clash and default strike). This is a deterministic heuristic, not a physical solver. `evaluateRigPose()` is the single runtime pose evaluator used by the preview.

## v0.3 geometry, IK and editor behavior

`lib/rig-geometry.ts` is the shared geometry source for drawing, direct manipulation and collision diagnostics. It exposes world-space joint positions, analytic 2-bone arm/leg solvers, end-effector movement and approximate inter-character segment collision pairs.

- Direct canvas handles: root, head, left/right elbow, hand, knee and foot. Direct editing is enabled only while paused in the Rig panel.
- IK: moving a hand or foot solves the corresponding upper/lower segment angles. Elbow/knee handles edit the proximal segment directly.
- Foot planting: each rig keyframe can optionally store `leftFoot` and/or `rightFoot` world-space anchors. The evaluator applies those anchors after pose interpolation. Root drag is clamped to the reachable workspace while contacts are pinned.
- Collision overlay: tests segment-to-segment distance and head-to-opponent-limb proximity. It is an inspection aid, not collision response, attack validation or physics.
- Undo/redo: up to 100 storyboard snapshots, with keyboard shortcuts. Canvas drags and timeline group-retiming operations are grouped into one transaction.
- Keyframe group editing (v0.4): `lib/keyframe-tools.ts` deep-copies poses and foot anchors, pastes a selected group at the playhead with fresh IDs and preserved relative frame offsets, and retimes a selection by a shared delta.
- Group paste checks same-actor/same-frame uniqueness and shifts the entire copied group forward to the next available range. It does not overwrite existing keys; it fails cleanly when no range fits.
- Timeline multi-select uses Shift-click to add keys and Ctrl/Cmd-click to remove keys. Dragging any selected marker retimes the entire selected group. Moves that would collide with a stationary key or leave the scene bounds are rejected.
- The keyframe clipboard is held in page memory only. It is not persisted and is not the operating-system clipboard.
- Local storage namespace is v3 and reads v2/v1 as fallbacks. v0.4 adds no persisted schema fields, so existing project data remains compatible.

## Remaining animation-engine work

- Toe/heel roll, multi-contact foot shapes and automatic gait / footstep planning.
- Editable hitbox/hurtbox shapes, semantic contact targets and optional collision response.
- Spline motion paths, camera tracks and environmental collision.
- Frame-accurate full-project rendering and audio sync.

## v0.4.5 audit follow-up

- `lib/storyboard-normalizer.ts` allocates scene frame durations so the sum equals the user's requested project duration. Beat ranges are scaled, ordered and made non-overlapping while reserving at least three frames per beat.
- `lib/project-storage.ts` validates local project data, including bounded coordinates, unique scene/beat/keyframe IDs, non-overlapping beat intervals, whole-second project duration and one key per actor/frame. v1/v2 storage fallback remains supported.
- Studio hydration is completed before the autosave effect can write, preventing the initial demo state from overwriting a saved project.
- New scene creation is limited to six scenes and a total of 60 seconds; each scene is capped at 32 beats.
- WebM export uses an offscreen canvas and draws each frame directly, preferring `captureStream(0)` plus `requestFrame()` and falling back to automatic `captureStream(24)`. The export covers the entire active scene and does not include editor overlays.
- Corrupt local project JSON is backed up under a `-recovery` storage key before the invalid main record is removed. Autosave is blocked when the recovery key already exists or cannot be written.
- The API has a 16 KiB request cap, requires JSON content type, uses an 8,000-token completion budget, 45-second Groq timeout, timing-safe access-code comparison, 512-character access-code header cap, placeholder rejection and a mandatory production access-code guard.
- `lib/groq-config.ts` owns the model allowlist and strict Structured Outputs capability. Current Groq documentation lists GPT-OSS 20B/120B and Qwen 3.8 27B as strict-capable. The strict request schema intentionally omits unconfirmed array size keywords; Zod enforces scene/beat counts after the response.

## Vercel deployment constraints

- Next.js API routes execute in serverless functions; they should make short API calls and return a storyboard, not render a full-length video on the server.
- The current browser-only Canvas/MediaRecorder export avoids server-side FFmpeg binaries. It renders the active scene frame-by-frame to an offscreen 960×540 canvas at 24 FPS, but recording still depends on browser MediaRecorder and canvas-capture support.
- Do not add a large server-side render workload to a Vercel Function without checking duration, memory, bundle size and platform limits.
- A future full-quality render architecture may use browser WebCodecs, a dedicated render worker/service, or another controlled render environment. Choose only after a performance prototype.

## Security boundaries

- `GROQ_API_KEY` is server-only.
- `/api/health` can reveal whether configuration exists, but must not reveal secret values or metadata that expose the key.
- Production `STICKFORGE_ACCESS_CODE` is mandatory (minimum 16 characters; common placeholders and leading/trailing whitespace are rejected; 32+ random characters recommended). The client holds the shared code in React memory and sends it in `x-studio-access-code`; it is not persisted in localStorage. Local development may omit it.
- The shared-code gate is not a full authentication system or a persistent rate limiter. Add durable rate limiting and account/session controls before treating a public deployment as multi-user production-ready.
- All external inputs and model outputs must be validated.
- Model-generated text is data. Never `eval`, execute, or dynamically import it.
- localStorage contains project content only; never put API credentials there.

## Persistence evolution

Current: localStorage in the browser. v0.4.2 waits for project hydration before autosaving, validates stored scene/beat/keyframe identities and coordinate ranges, rejects overlapping beat intervals and non-whole-second project totals, backs up corrupt JSON before skipping it, and keeps the keyframe clipboard transient page state. v0.4.3 also refuses to overwrite the previous restorable snapshot when the serialized project exceeds the 5 MiB parser limit. v0.4.4 measures that limit as UTF-8 bytes in both the save and restore paths, and rejects known Groq API-key placeholders in health and generation checks. v0.4.5 compiles neutral stance/reset beats and composite guard-kick beats correctly, reserves a three-frame minimum for normalized beats, and keeps deduplicated identifiers within the schema limit.

Future sequence:
1. Add project JSON export/import for user-controlled backups.
2. Decide the database and ownership model.
3. Add auth and authorization.
4. Persist projects/assets and handle versioning/conflicts.
5. Add collaboration only if requested.

Do not add a database solely for appearance. Define project ownership, privacy, asset storage, quotas and recovery first.



## v0.4.6 deployment follow-up

The `POST /api/generate` App Router handler exports `maxDuration = 60` seconds, with a 45-second abort timeout for its upstream Groq request. `scripts/test-deployment-config.cjs` guards the relationship so the upstream timeout remains shorter than the Vercel function budget. Actual plan/region deployment behavior still needs owner-side verification.
