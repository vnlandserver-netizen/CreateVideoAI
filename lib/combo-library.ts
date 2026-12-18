import type { AnimationBeat, CharacterId } from "@/lib/types";

export interface ComboPreset { id: string; name: string; description: string; beats: Array<Omit<AnimationBeat, "id" | "startFrame" | "endFrame" | "actor"> & { duration: number }> }

export const COMBO_LIBRARY: ComboPreset[] = [
  { id: "rush-three", name: "Three-hit rush", description: "Two quick punches into a heavy cross.", beats: [
    { duration: 10, action: "Jab", move: "direct fast punch", target: "opponent head", effect: "impact burst", impact: 2, actionType: "attack", targetActor: "raze", reaction: "stagger", trajectory: "direct", contactRatio: 0.65, vfx: ["speed-trail", "impact-burst"], sound: "punch" },
    { duration: 10, action: "Cross punch", move: "forward arc", target: "opponent torso", effect: "impact burst", impact: 3, actionType: "attack", targetActor: "raze", reaction: "recoil", trajectory: "arc", contactRatio: 0.68, vfx: ["impact-burst"], sound: "punch" },
    { duration: 14, action: "Heavy finisher", move: "dash power punch", target: "opponent chest", effect: "shockwave", impact: 5, actionType: "attack", targetActor: "raze", reaction: "heavy-recoil", trajectory: "dash", contactRatio: 0.58, vfx: ["speed-trail", "afterimage", "impact-burst", "shockwave"], sound: "explosion" }
  ] },
  { id: "parry-counter", name: "Parry counter", description: "Deflect, step inside, counter uppercut.", beats: [
    { duration: 10, action: "Parry incoming strike", move: "compact high guard", target: "opponent fist", effect: "block sparks", impact: 2, actionType: "defense", targetActor: "none", reaction: "block", trajectory: "stationary", contactRatio: 0.56, vfx: ["block-sparks"], sound: "block" },
    { duration: 10, action: "Step inside", move: "short forward dash", target: "opponent guard", effect: "speed trail", impact: 2, actionType: "movement", targetActor: "none", reaction: "none", trajectory: "dash", contactRatio: 0.6, vfx: ["speed-trail"], sound: "whoosh" },
    { duration: 14, action: "Counter uppercut", move: "rising arc punch", target: "opponent chin", effect: "launch impact", impact: 5, actionType: "attack", targetActor: "raze", reaction: "launch", trajectory: "arc", contactRatio: 0.72, vfx: ["impact-burst", "slash-trail"], sound: "punch" }
  ] },
  { id: "aerial-string", name: "Aerial string", description: "Launcher, air chase, descending kick.", beats: [
    { duration: 12, action: "Launcher", move: "rising knee", target: "opponent torso", effect: "dust and impact", impact: 3, actionType: "attack", targetActor: "raze", reaction: "launch", trajectory: "arc", contactRatio: 0.7, vfx: ["impact-burst", "dust"], sound: "kick" },
    { duration: 12, action: "Air chase", move: "vertical jump dash", target: "airborne opponent", effect: "afterimage", impact: 2, actionType: "movement", targetActor: "none", reaction: "none", trajectory: "jump", contactRatio: 0.55, vfx: ["afterimage", "speed-trail"], sound: "whoosh" },
    { duration: 14, action: "Descending kick", move: "falling axe kick", target: "opponent shoulder", effect: "ground shockwave", impact: 5, actionType: "attack", targetActor: "raze", reaction: "heavy-recoil", trajectory: "fall", contactRatio: 0.78, vfx: ["slash-trail", "shockwave", "dust"], sound: "explosion" }
  ] },
  { id: "low-high", name: "Low-high mixup", description: "Low sweep into a fast high strike.", beats: [
    { duration: 12, action: "Low sweep", move: "fast sweeping kick", target: "opponent legs", effect: "dust trail", impact: 3, actionType: "attack", targetActor: "raze", reaction: "stagger", trajectory: "sweep", contactRatio: 0.7, vfx: ["dust", "slash-trail"], sound: "kick" },
    { duration: 12, action: "High follow-up", move: "rapid straight punch", target: "opponent head", effect: "impact flash", impact: 4, actionType: "attack", targetActor: "raze", reaction: "recoil", trajectory: "direct", contactRatio: 0.62, vfx: ["speed-trail", "impact-burst"], sound: "punch" }
  ] }
];

export type ComboInsertResult = { ok: true; beats: AnimationBeat[] } | { ok: false; error: "not-found" | "no-space" | "beat-limit" };

export function insertCombo(
  comboId: string,
  actor: CharacterId,
  existing: AnimationBeat[],
  startFrame: number,
  durationFrames: number,
  createId: () => string
): ComboInsertResult {
  const combo = COMBO_LIBRARY.find((item) => item.id === comboId);
  if (!combo) return { ok: false, error: "not-found" };
  if (existing.length + combo.beats.length > 32) return { ok: false, error: "beat-limit" };
  if (!Number.isFinite(startFrame) || !Number.isInteger(startFrame)) return { ok: false, error: "no-space" };
  const slots: Array<{ startFrame: number; endFrame: number }> = [];
  let cursor = Math.max(0, startFrame);
  for (const preset of combo.beats) {
    let found = false;
    while (cursor + preset.duration <= durationFrames) {
      const end = cursor + preset.duration;
      const overlaps = existing.some((beat) => cursor < beat.endFrame && end > beat.startFrame)
        || slots.some((slot) => cursor < slot.endFrame && end > slot.startFrame);
      if (!overlaps) { slots.push({ startFrame: cursor, endFrame: end }); found = true; break; }
      cursor += 1;
    }
    if (!found) return { ok: false, error: "no-space" };
    cursor = slots[slots.length - 1].endFrame + 2;
  }
  const other: CharacterId = actor === "vector" ? "raze" : "vector";
  const beats = combo.beats.map((preset, index) => {
    const { duration: _duration, ...fields } = preset;
    return {
      ...fields,
      id: createId(),
      startFrame: slots[index].startFrame,
      endFrame: slots[index].endFrame,
      actor,
      targetActor: fields.targetActor === "none" ? "none" : other
    } as AnimationBeat;
  });
  return { ok: true, beats };
}
