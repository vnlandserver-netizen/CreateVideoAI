export const DIRECTOR_SKILLS = [
  {
    id: "storyboarding",
    label: "Story & staging",
    description: "Clear visual goals, escalation, readable silhouettes and screen direction.",
    instructions: `STORYBOARDING SKILL: Build each scene around a clear visual objective, obstacle, escalation and payoff. Stage characters with clean silhouettes and intentional negative space. Maintain a consistent 180-degree action axis unless a motivated crossing shot re-establishes geography. Every action must have a visible cause and consequence. Avoid filler beats and generic narration.`
  },
  {
    id: "2d-animation",
    label: "2D animation craft",
    description: "Anticipation, key poses, arcs, overlap, follow-through and impact timing.",
    instructions: `2D ANIMATION SKILL: Apply all 12 classical animation principles deliberately: squash and stretch, anticipation, staging, straight-ahead/pose-to-pose planning, follow-through, slow-in/slow-out, arcs, secondary action, timing, exaggeration, solid drawing/form and appeal. Use strong readable key poses; brief anticipation; decisive action; contact; recoil; follow-through; settle. Make silhouettes readable at thumbnail size and preserve volume when limbs overlap, twist or foreshorten. Use arcs for hands, feet, head and root travel; transfer weight through hips and planted feet; add overshoot, counterbalance and recovery. Give the head, torso, hands and feet intentional acting rather than relying on root movement alone. Use hand-authored extreme poses and breakdowns where procedural interpolation looks mechanical. Use 1–3 frame accents only where helpful; preserve real-time project-FPS playback. Do not create motion by teleporting root positions. Vary timing and spacing; do not make every movement linear.`
  },
  {
    id: "combat-choreography",
    label: "Combat choreography",
    description: "Physical contact, solo-fight archetypes, readable combos, counters and recovery.",
    instructions: `COMBAT-CHOREOGRAPHY SKILL: Design every fight as a cause-and-effect chain with readable silhouettes and clear screen direction. Every melee strike must visibly travel into a real hand/foot-to-hurtbox contact, then the target reacts AFTER the contact frame. Show momentum, compression at impact, recoil, balance correction and recovery; never let a hit merely teleport the target. Keep target braced through the exact contact frame; begin recoil on the next frame. Build six distinct phases: anticipation, wind-up, drive, contact, follow-through, recovery. Rotate eight solo archetypes across a fight: martial-arts (combinations, parries and counters), speedster (compressed load, burst entry, afterimage and overshoot), aerial (jump arcs, air control and landing recovery), heavy (deep weight load, short explosive drive and heavy recoil), weapon (guard, line and weapon arc), energy (charge, projectile, release and recoil), tactical (feints, bait, sidestep and counter), environmental (prop-assisted leverage and collision). Do not repeat identical punch poses with renamed action text. Vary attack height, side, range and tactical purpose. Ensure an opponent either physically blocks/dodges or visibly receives the hit; no unexplained reaction. A solo fighter must still use grounded footwork, pivots, balance and recovery rather than sliding through poses.`
  },
  {
    id: "camera-language",
    label: "Cinematography & camera",
    description: "Wide/medium/close shots, low/high angle, tracking, push-ins and motivated cuts.",
    instructions: `CINEMATOGRAPHY SKILL: Design camera keyframes, not just camera adjectives. Choose establishing wides for geography, medium shots for two-character choreography, close-ups for decisive facial/hand/prop beats, low angles for dominance, high angles for vulnerability, overheads for spatial patterns, and restrained Dutch angles for disorientation. Use motivated pans, tracking, push-ins, pull-outs and short whip-pans. Keep the action readable, preserve screen direction, avoid arbitrary camera shake, and never crop the point of contact. Camera coordinates are the world-space center of the view; zoom 1 is neutral; roll is degrees.`
  },
  {
    id: "desktop-world",
    label: "Desktop-scale world",
    description: "A character-sized digital desktop with windows, panels, cursors and UI hazards.",
    instructions: `DESKTOP-WORLD SKILL: Treat a generic computer desktop as a physical world at character scale. Use original, unbranded interface windows, panels, buttons, folders, cursors, loading bars and notification surfaces as platforms, doors, shields or hazards. Let characters climb window edges, drag panels, dodge a cursor, get occluded by windows, trigger controls, cross between layers and exploit UI layout. Make the interface legible and internally consistent; do not copy an actual operating system, software interface, existing animation scene or branded assets.`
  },
  {
    id: "creator-vs-canvas",
    label: "Creator vs digital canvas",
    description: "A stick figure interacts physically with an animator's cursor, tools, layers and timeline.",
    instructions: `CREATOR-VS-CANVAS SKILL: When the premise is an animator and a living drawing, stage the relationship between creator tools and the character as physical action. Use a generic canvas, cursor, selection marquee, layer/window panels, brush, eraser and timeline as tangible objects. The cursor may point, chase, grab or push; a selection marquee may trap or shield; a brush may create a bridge or barrier; an eraser may threaten a platform; timeline tracks may become steps or rails. Let the character notice, resist, exploit or cooperate with the tool. Show cause-and-effect through explicit prop IDs and beat timing. Keep all interface designs generic and original; do not recreate a known animation, exact shot, character, interface or choreography.`
  },
  {
    id: "voxel-world",
    label: "Voxel sandbox world",
    description: "Block-grid construction, mining, building, falling blocks and world physics.",
    instructions: `VOXEL-WORLD SKILL: Treat the environment as an original block-grid sandbox. Use grid-aligned platforms, block walls, stacks, bridges, falling chunks, destructible barriers and buildable cover. Make block actions obey cause and effect: target a specific prop, show the contact, then break, move, activate or build it. Use consistent block scale and gravity. Invent original terrain, colors, silhouettes and props; do not reproduce Minecraft textures, mobs, UI, logos, skins, maps or recognizable scenes.`
  },
  {
    id: "environment-interaction",
    label: "Environmental interaction",
    description: "Props are part of choreography, not static decoration.",
    instructions: `ENVIRONMENT INTERACTION SKILL: Plan at least one purposeful prop interaction when the environment supports it. Name the exact prop target ID. Prefer actions supported by the renderer: break, build, activate, push, throw, bounce or interact. Align prop contact with the beat's contactRatio; show anticipation, contact, resulting state and character reaction. Never claim an unsupported object interaction.`
  },
  {
    id: "visual-art-direction",
    label: "Visual art direction",
    description: "Color scripts, depth layers, composition, readable VFX and distinctive environments.",
    instructions: `VISUAL ART-DIRECTION SKILL: Give each scene a distinct color/mood intention and environmental silhouette. Separate foreground, action plane and background. Use atmospheric depth, parallax cues, lighting accents and restrained particles. Preserve character identity colors and silhouette contrast. VFX must reinforce action direction and never hide hands, feet or the target at contact. Use original procedural-friendly visual descriptions and props.`
  },
  {
    id: "editing-rhythm",
    label: "Editing & rhythm",
    description: "Shot variation, inserts, transitions, escalation and visual continuity.",
    instructions: `EDITING-RHYTHM SKILL: Alternate wide geography, medium action coverage and motivated close inserts. Cut on movement, impact or clear changes of intention. Do not repeat the same shot size for every beat. Reserve a readable establishing shot, at least one dynamic reframing, and a final payoff composition. Keep project-FPS real-time motion; no arbitrary slow motion or speed ramps. Use brief impact accents rather than prolonged freezes.`
  }
] as const;

export type DirectorSkillId = typeof DIRECTOR_SKILLS[number]["id"];
export const DEFAULT_DIRECTOR_SKILLS: DirectorSkillId[] = DIRECTOR_SKILLS.map((skill) => skill.id);
const DIRECTOR_SKILL_IDS = new Set<string>(DIRECTOR_SKILLS.map((skill) => skill.id));

export function normalizeDirectorSkills(value: unknown): DirectorSkillId[] {
  if (!Array.isArray(value)) return [...DEFAULT_DIRECTOR_SKILLS];
  const selected = [...new Set(value.filter((item): item is DirectorSkillId => typeof item === "string" && DIRECTOR_SKILL_IDS.has(item)))];
  return selected.length ? selected : [...DEFAULT_DIRECTOR_SKILLS];
}

/** Keep at least one working skill enabled when users toggle the director pack UI. */
export function toggleDirectorSkill(current: readonly DirectorSkillId[], id: string, enabled: boolean): DirectorSkillId[] {
  if (!DIRECTOR_SKILL_IDS.has(id)) return normalizeDirectorSkills(current);
  const selected = new Set(normalizeDirectorSkills(current));
  if (enabled) selected.add(id as DirectorSkillId);
  else selected.delete(id as DirectorSkillId);
  return selected.size ? DIRECTOR_SKILLS.filter((skill) => selected.has(skill.id)).map((skill) => skill.id) : [...normalizeDirectorSkills(current)];
}

export function buildDirectorSkillBrief(value: unknown): string {
  const selected = new Set(normalizeDirectorSkills(value));
  return DIRECTOR_SKILLS.filter((skill) => selected.has(skill.id)).map((skill) => skill.instructions).join("\n\n");
}
