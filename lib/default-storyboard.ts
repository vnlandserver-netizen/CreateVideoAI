import type { AnimationBeat, Storyboard } from "@/lib/types";
import type { CameraKeyframe } from "@/lib/camera";
import { addStarterPoseSnapshots } from "@/lib/starter-pose-snapshots";
import { convertStoryboardFrameRate } from "@/lib/frame-rate";

const beat = (
  id: string,
  startFrame: number,
  endFrame: number,
  actor: "vector" | "raze",
  action: string,
  move: string,
  target: string,
  impact: number,
  actionType: NonNullable<AnimationBeat["actionType"]>,
  combatStyle: NonNullable<AnimationBeat["combatStyle"]>,
  targetActor: AnimationBeat["targetActor"],
  reaction: NonNullable<AnimationBeat["reaction"]>,
  trajectory: NonNullable<AnimationBeat["trajectory"]>,
  contactRatio: number,
  vfx: NonNullable<AnimationBeat["vfx"]>,
  sound: NonNullable<AnimationBeat["sound"]>,
  environmentAction: NonNullable<AnimationBeat["environmentAction"]> = "none",
  environmentTargetId?: string
): AnimationBeat => ({
  id, startFrame, endFrame, actor, action, move, target, effect: vfx.join(", ") || "none", impact,
  actionType, combatStyle, targetActor, reaction, trajectory, contactRatio, vfx, sound,
  environmentAction, ...(environmentTargetId ? { environmentTargetId } : {})
});

const camera = (frame: number, x: number, y: number, zoom: number, shot: CameraKeyframe["shot"], angle: CameraKeyframe["angle"], move: CameraKeyframe["move"], roll = 0): CameraKeyframe => ({ frame, x, y, zoom, roll, shot, angle, move });

const DEFAULT_STORYBOARD_BASE: Storyboard = {
  title: "VECTOR vs RAZE — First Contact",
  logline: "A precision fighter survives a heavy assault, turns the arena into a tactical advantage, and finishes with a decisive high-speed counter.",
  durationSeconds: 20,
  characters: ["vector", "raze"],
  scenes: [
    {
      id: "scene-01",
      title: "First Contact",
      durationFrames: 120,
      summary: "RAZE closes aggressively. VECTOR reads the entry, slips outside the heavy hook and returns a compact counter.",
      environment: "training-arena",
      environmentProps: [
        { id: "arena-left-panel", type: "panel", x: 48, y: 154, width: 92, height: 150, color: "#24445A", label: "ARENA" },
        { id: "arena-right-panel", type: "panel", x: 820, y: 154, width: 92, height: 150, color: "#4B2E3C", label: "ARENA" }
      ],
      cameraKeyframes: [
        camera(0, 480, 270, 0.92, "wide", "eye-level", "static"),
        camera(25, 500, 280, 1.08, "medium", "low-angle", "push-in"),
        camera(66, 455, 266, 1.22, "medium", "dutch", "track", -3),
        camera(119, 480, 270, 0.98, "wide", "eye-level", "pull-out")
      ],
      beats: [
        beat("demo-01", 0, 13, "vector", "Probe forward with a guarded feint", "two short steps and shoulder feint", "Raze's guard", 1, "movement", "tactical", "none", "none", "direct", 0.62, ["dust"], "footstep"),
        beat("demo-02", 14, 30, "raze", "Explosive heavy hook", "plant rear foot, rotate hips and drive a wide hook", "Vector's head and shoulder line", 4, "attack", "heavy", "vector", "dodge", "arc", 0.64, ["speed-trail", "slash-trail"], "whoosh"),
        beat("demo-03", 31, 45, "vector", "Slip outside the hook", "drop level, step outside and turn the shoulder past the fist", "Raze's blind side", 1, "defense", "speedster", "none", "none", "backstep", 0.52, ["afterimage"], "whoosh"),
        beat("demo-04", 46, 62, "vector", "Pivoting low kick to the ribs", "rotate on the planted foot and sweep the lead leg across", "Raze's lower torso", 3, "attack", "martial-arts", "raze", "recoil", "sweep", 0.68, ["impact-burst", "dust"], "kick"),
        beat("demo-05", 63, 77, "raze", "Absorb the kick and shove forward", "brace through the ribs then step in with a shoulder check", "Vector's chest", 2, "attack", "heavy", "vector", "block", "direct", 0.7, ["block-sparks"], "block"),
        beat("demo-06", 78, 96, "vector", "Redirect the shoulder and counter elbow", "catch the forearm, pivot around the line and drive a short elbow", "Raze's jaw line", 4, "attack", "tactical", "raze", "heavy-recoil", "arc", 0.66, ["impact-burst", "afterimage"], "punch"),
        beat("demo-07", 97, 119, "raze", "Stagger back into a defensive reset", "two uneven recovery steps and raise both forearms", "Vector", 1, "reaction", "heavy", "none", "none", "backstep", 0.6, ["dust"], "footstep")
      ]
    },
    {
      id: "scene-02",
      title: "Counter Rhythm",
      durationFrames: 120,
      summary: "A rapid exchange changes levels: parry, elbow, counter-kick, duck and aerial knee.",
      environment: "training-arena",
      environmentProps: [
        { id: "scene2-platform", type: "platform", x: 110, y: 374, width: 740, height: 28, color: "#293D54", label: "FIGHT DECK" }
      ],
      cameraKeyframes: [
        camera(0, 480, 270, 1.02, "medium", "eye-level", "static"),
        camera(28, 525, 255, 1.28, "close-up", "high-angle", "track"),
        camera(65, 460, 265, 1.12, "medium", "dutch", "whip-pan", 4),
        camera(119, 480, 260, 1.0, "wide", "low-angle", "pull-out")
      ],
      beats: [
        beat("demo-08", 0, 14, "raze", "Straight punch to draw the parry", "compact step-in jab with the rear hand loaded", "Vector's face", 2, "attack", "heavy", "vector", "block", "direct", 0.64, ["speed-trail"], "whoosh"),
        beat("demo-09", 15, 31, "vector", "Wrist parry into rising elbow", "deflect the jab outward and drive an elbow upward", "Raze's chin", 4, "attack", "martial-arts", "raze", "launch", "arc", 0.66, ["block-sparks", "impact-burst"], "punch"),
        beat("demo-10", 32, 48, "raze", "Recover into a turning counter-kick", "roll the shoulder through and whip a roundhouse kick", "Vector's torso", 4, "attack", "heavy", "vector", "dodge", "sweep", 0.72, ["slash-trail"], "kick"),
        beat("demo-11", 49, 64, "vector", "Duck under the counter-kick", "fold at the hips and slide across the floor", "Raze's support leg", 1, "defense", "speedster", "none", "none", "backstep", 0.56, ["dust", "afterimage"], "whoosh"),
        beat("demo-12", 65, 83, "vector", "Spring into a knee strike", "drive off both feet and rise diagonally into the pocket", "Raze's chest", 4, "attack", "aerial", "raze", "heavy-recoil", "jump", 0.68, ["speed-trail", "impact-burst"], "kick"),
        beat("demo-13", 84, 101, "raze", "Cross-arm guard under aerial pressure", "cross forearms over the head and sink weight", "Vector", 2, "defense", "heavy", "none", "none", "stationary", 0.6, ["block-sparks"], "block"),
        beat("demo-14", 102, 119, "vector", "Land and circle to the open side", "land on bent knees then step around the guard", "Raze's flank", 1, "movement", "speedster", "none", "none", "arc", 0.6, ["dust"], "footstep")
      ]
    },
    {
      id: "scene-03",
      title: "Arena Break",
      durationFrames: 120,
      summary: "RAZE uses the arena structure as a weapon. VECTOR changes elevation, breaks the attack line and turns the debris into cover.",
      environment: "industrial",
      environmentProps: [
        { id: "arena-crate-01", type: "crate", x: 690, y: 342, width: 62, height: 68, color: "#B45C40", label: "POWER CELL" },
        { id: "arena-block-01", type: "block", x: 770, y: 316, width: 46, height: 94, color: "#67788B", label: "PILLAR" },
        { id: "arena-platform-01", type: "platform", x: 64, y: 388, width: 220, height: 22, color: "#2E5268", label: "CATWALK" }
      ],
      cameraKeyframes: [
        camera(0, 480, 270, 0.9, "wide", "high-angle", "static"),
        camera(24, 610, 288, 1.12, "medium", "low-angle", "track"),
        camera(58, 500, 265, 1.25, "close-up", "dutch", "push-in", -4),
        camera(119, 480, 270, 0.92, "wide", "eye-level", "pull-out")
      ],
      beats: [
        beat("demo-15", 0, 17, "raze", "Hammer fist smashes the power cell", "step through and drive the fist down into the crate", "Power cell crate", 5, "environment", "environmental", "none", "none", "direct", 0.72, ["shockwave", "dust"], "explosion", "break", "arena-crate-01"),
        beat("demo-16", 18, 33, "vector", "Dash along the catwalk edge", "accelerate low and cut past the falling fragments", "Raze's outside shoulder", 1, "movement", "speedster", "none", "none", "dash", 0.56, ["speed-trail", "afterimage"], "whoosh"),
        beat("demo-17", 34, 50, "vector", "Cross-step body counter", "plant, rotate the pelvis and drive a short cross to the ribs", "Raze's ribs", 4, "attack", "martial-arts", "raze", "recoil", "direct", 0.67, ["impact-burst"], "punch"),
        beat("demo-18", 51, 67, "raze", "Wide backhand forces a retreat", "load the shoulder and sweep a heavy backhand across", "Vector's head line", 3, "attack", "heavy", "vector", "dodge", "arc", 0.7, ["slash-trail"], "whoosh"),
        beat("demo-19", 68, 84, "vector", "Wall-run kick off the arena pillar", "plant one foot on the pillar and spring into a turning kick", "Raze's upper body", 4, "attack", "aerial", "raze", "launch", "jump", 0.7, ["speed-trail", "impact-burst"], "kick", "break", "arena-block-01"),
        beat("demo-20", 85, 101, "raze", "Crash through the broken pillar", "stumble backward through the damaged structure", "Industrial pillar", 3, "environment", "heavy", "none", "none", "fall", 0.65, ["shockwave", "dust"], "explosion", "break", "arena-block-01"),
        beat("demo-21", 102, 119, "vector", "Take the high ground and reset", "step onto the catwalk and settle into a compact guard", "Raze", 1, "movement", "tactical", "none", "none", "jump", 0.58, ["dust"], "footstep")
      ]
    },
    {
      id: "scene-04",
      title: "Overdrive Finish",
      durationFrames: 120,
      summary: "VECTOR baits one final heavy swing, accelerates through the opening and lands a decisive counter that sends RAZE sliding across the arena floor.",
      environment: "neon-city",
      environmentProps: [
        { id: "finish-light-01", type: "panel", x: 82, y: 126, width: 112, height: 180, color: "#126C82", label: "CYAN GRID" },
        { id: "finish-light-02", type: "panel", x: 766, y: 126, width: 112, height: 180, color: "#853E4A", label: "RED GRID" }
      ],
      cameraKeyframes: [
        camera(0, 480, 270, 0.95, "wide", "low-angle", "static"),
        camera(25, 470, 270, 1.22, "medium", "eye-level", "push-in"),
        camera(72, 515, 260, 1.56, "close-up", "dutch", "track", -2),
        camera(92, 470, 280, 1.28, "medium", "low-angle", "shake", 2),
        camera(119, 480, 270, 0.86, "extreme-wide", "eye-level", "pull-out")
      ],
      beats: [
        beat("demo-22", 0, 15, "raze", "Compress into an overdrive charge", "sink the hips, draw the elbows back and load the rear foot", "Vector", 1, "stance", "heavy", "none", "none", "stationary", 0.62, ["energy-aura"], "energy"),
        beat("demo-23", 16, 31, "vector", "Sell a false retreat", "two fast backsteps and a sudden shoulder feint", "Raze's lead side", 1, "movement", "tactical", "none", "none", "backstep", 0.54, ["afterimage"], "footstep"),
        beat("demo-24", 32, 48, "raze", "Commit to the overhand smash", "drive forward with a descending overhand strike", "Vector's guard", 4, "attack", "heavy", "vector", "dodge", "arc", 0.62, ["speed-trail", "shockwave"], "whoosh"),
        beat("demo-25", 49, 65, "vector", "Blink through the opening", "explosive three-step dash behind the punching shoulder", "Raze's rear quarter", 2, "movement", "speedster", "none", "none", "dash", 0.52, ["afterimage", "speed-trail"], "whoosh"),
        beat("demo-26", 66, 84, "vector", "Overdrive guard-break straight", "drive from rear heel through hip and shoulder into a straight punch", "Raze's sternum", 5, "attack", "speedster", "raze", "launch", "dash", 0.56, ["impact-burst", "shockwave", "speed-trail"], "explosion"),
        beat("demo-27", 85, 103, "raze", "Launch and skid across the floor", "torso snaps back, feet leave the floor then scrape into a long slide", "Arena floor", 4, "reaction", "heavy", "none", "none", "fall", 0.64, ["dust", "shockwave"], "explosion"),
        beat("demo-28", 104, 119, "vector", "Hold a controlled finishing stance", "plant both feet, breathe out and lower the lead hand", "Raze", 1, "stance", "tactical", "none", "none", "stationary", 0.6, ["energy-aura"], "none")
      ]
    }
  ]
};

const DEFAULT_STORYBOARD_24FPS: Storyboard = { ...DEFAULT_STORYBOARD_BASE, frameRate: 24 };
const DEFAULT_STORYBOARD_30FPS = convertStoryboardFrameRate(DEFAULT_STORYBOARD_24FPS, 30);
// Re-bake portable contact snapshots after FPS conversion and rig geometry changes.
// This keeps the bundled demo physically valid on the current 30-FPS rig, rather
// than carrying snapshots that were baked against older proportions.
export const DEFAULT_STORYBOARD: Storyboard = addStarterPoseSnapshots({
  ...DEFAULT_STORYBOARD_30FPS,
  scenes: DEFAULT_STORYBOARD_30FPS.scenes.map((scene) => ({
    ...scene,
    beats: scene.beats.map(({ actorPose: _actorPose, targetPose: _targetPose, ...beat }) => beat)
  }))
});
