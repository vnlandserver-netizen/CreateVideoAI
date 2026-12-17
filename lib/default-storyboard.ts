import type { Storyboard } from "@/lib/types";

export const DEFAULT_STORYBOARD: Storyboard = {
  title: "VECTOR vs RAZE — First Contact",
  logline:
    "A precision fighter uses speed and timing to survive a relentless power-based assault, then turns the arena itself into an advantage.",
  durationSeconds: 20,
  characters: ["vector", "raze"],
  scenes: [
    {
      id: "scene-01",
      title: "The Challenge",
      durationFrames: 120,
      summary: "Both fighters measure the distance before RAZE suddenly commits to the first attack.",
      beats: [
        { id: "b-01", startFrame: 0, endFrame: 22, actor: "both", action: "Enter combat stance", move: "short weight shift", target: "opponent", effect: "subtle aura", impact: 1 },
        { id: "b-02", startFrame: 23, endFrame: 42, actor: "raze", action: "Explosive forward dash", move: "linear burst", target: "vector", effect: "red speed streak", impact: 2 },
        { id: "b-03", startFrame: 43, endFrame: 68, actor: "vector", action: "Slip outside the punch", move: "quick lateral dodge", target: "raze", effect: "cyan afterimage", impact: 1 },
        { id: "b-04", startFrame: 69, endFrame: 119, actor: "both", action: "Reset at close range", move: "fast footwork", target: "opponent", effect: "dust trail", impact: 1 }
      ]
    },
    {
      id: "scene-02",
      title: "Counter Sequence",
      durationFrames: 120,
      summary: "VECTOR turns a missed attack into a compact three-hit counter combination.",
      beats: [
        { id: "b-05", startFrame: 0, endFrame: 20, actor: "vector", action: "Body shot", move: "short dash punch", target: "raze torso", effect: "cyan impact flash", impact: 3 },
        { id: "b-06", startFrame: 21, endFrame: 43, actor: "vector", action: "Rising elbow", move: "upward pivot", target: "raze upper body", effect: "white smear frame", impact: 3 },
        { id: "b-07", startFrame: 44, endFrame: 68, actor: "raze", action: "Guard and counter-kick", move: "rotating block into kick", target: "vector", effect: "orange arc", impact: 2 },
        { id: "b-08", startFrame: 69, endFrame: 119, actor: "vector", action: "Low slide evade", move: "ground slide", target: "raze", effect: "cyan ground streak", impact: 1 }
      ]
    },
    {
      id: "scene-03",
      title: "Power Clash",
      durationFrames: 120,
      summary: "The fighters exchange fast blocks and strikes until their energy attacks collide.",
      beats: [
        { id: "b-09", startFrame: 0, endFrame: 25, actor: "raze", action: "Heavy hook", move: "wide rotational punch", target: "vector", effect: "red arc trail", impact: 3 },
        { id: "b-10", startFrame: 26, endFrame: 48, actor: "vector", action: "Parry and redirect", move: "wrist deflection", target: "raze arm", effect: "cyan sparks", impact: 2 },
        { id: "b-11", startFrame: 49, endFrame: 82, actor: "both", action: "Rapid weaponless exchange", move: "three-hit block and counter chain", target: "opponent", effect: "alternating speed lines", impact: 3 },
        { id: "b-12", startFrame: 83, endFrame: 119, actor: "both", action: "Energy collision", move: "opposing forward bursts", target: "opponent", effect: "white shockwave", impact: 4 }
      ]
    },
    {
      id: "scene-04",
      title: "Overdrive Finish",
      durationFrames: 120,
      summary: "VECTOR uses a short acceleration burst to break RAZE's guard and end the exchange.",
      beats: [
        { id: "b-13", startFrame: 0, endFrame: 24, actor: "raze", action: "Recover and charge", move: "compressed power stance", target: "vector", effect: "orange aura flare", impact: 1 },
        { id: "b-14", startFrame: 25, endFrame: 48, actor: "vector", action: "Activate Overdrive", move: "instant acceleration", target: "raze", effect: "cyan afterimages", impact: 2 },
        { id: "b-15", startFrame: 49, endFrame: 77, actor: "vector", action: "Guard-breaking dash punch", move: "straight-line burst", target: "raze chest", effect: "white-cyan impact burst", impact: 5 },
        { id: "b-16", startFrame: 78, endFrame: 119, actor: "raze", action: "Knockback and ground slide", move: "backward recoil", target: "arena floor", effect: "debris and dust", impact: 4 }
      ]
    }
  ]
};
