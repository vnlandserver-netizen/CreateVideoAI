import type { CharacterId, CharacterLook, CharacterLookSet, CharacterStyleKeyframe } from "@/lib/types";

export const DEFAULT_CHARACTER_LOOKS: CharacterLookSet = {
  vector: { accentColor: "#15C5EF", faceStyle: "eyes", handStyle: "fist", bodyStyle: "fluid" },
  raze: { accentColor: "#FF6847", faceStyle: "angry", handStyle: "fist", bodyStyle: "heavy" }
};

const HEX = /^#[0-9a-fA-F]{6}$/;
export function normalizeCharacterLook(value: Partial<CharacterLook> | undefined, actor: CharacterId): CharacterLook {
  const fallback = DEFAULT_CHARACTER_LOOKS[actor];
  return {
    accentColor: typeof value?.accentColor === "string" && HEX.test(value.accentColor) ? value.accentColor.toUpperCase() : fallback.accentColor,
    faceStyle: value?.faceStyle === "none" || value?.faceStyle === "eyes" || value?.faceStyle === "visor" || value?.faceStyle === "angry" ? value.faceStyle : fallback.faceStyle,
    handStyle: value?.handStyle === "fist" || value?.handStyle === "open" || value?.handStyle === "blade" || value?.handStyle === "energy" ? value.handStyle : fallback.handStyle,
    bodyStyle: value?.bodyStyle === "fluid" || value?.bodyStyle === "classic" || value?.bodyStyle === "heavy" ? value.bodyStyle : (fallback.bodyStyle ?? "fluid")
  };
}

/** Resolve stepped face/hand acting keys without changing the character's base identity. */
export function evaluateCharacterStyle(
  base: CharacterLook,
  keyframes: CharacterStyleKeyframe[] | undefined,
  actor: CharacterId,
  frame: number
): CharacterLook {
  const actorKeys = (keyframes ?? [])
    .filter((item) => item.actor === actor && item.frame <= frame)
    .sort((a, b) => a.frame - b.frame);
  const key = actorKeys.length > 0 ? actorKeys[actorKeys.length - 1] : undefined;
  return key ? { ...base, faceStyle: key.faceStyle, handStyle: key.handStyle } : { ...base };
}
