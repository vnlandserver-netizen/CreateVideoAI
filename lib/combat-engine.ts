import type { CharacterId, CharacterProportions, RigPose } from "@/lib/types";
import { getRigGeometry, type Vec2 } from "@/lib/rig-geometry";

export interface CombatVolume { id: string; kind: "hitbox" | "hurtbox"; center: Vec2; radius: number; actor: CharacterId }
export interface CombatContact { hit: boolean; point: Vec2; distance: number; attackVolume: CombatVolume; targetVolume: CombatVolume }

const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

export function buildCombatVolumes(pose: RigPose, actor: CharacterId, hitRadius = 24, hurtRadius = 26, proportions?: CharacterProportions): CombatVolume[] {
  const geometry = getRigGeometry(pose, actor, proportions);
  return [
    { id: "left-hand", kind: "hitbox", center: geometry.leftHand, radius: hitRadius, actor },
    { id: "right-hand", kind: "hitbox", center: geometry.rightHand, radius: hitRadius, actor },
    { id: "left-foot", kind: "hitbox", center: geometry.leftFoot, radius: hitRadius * 1.05, actor },
    { id: "right-foot", kind: "hitbox", center: geometry.rightFoot, radius: hitRadius * 1.05, actor },
    { id: "head", kind: "hurtbox", center: geometry.head, radius: hurtRadius * 0.72, actor },
    { id: "upper-body", kind: "hurtbox", center: geometry.shoulder, radius: hurtRadius, actor },
    { id: "core", kind: "hurtbox", center: geometry.hip, radius: hurtRadius * 0.88, actor }
  ];
}

export function detectCombatContact(
  attackerPose: RigPose,
  attacker: CharacterId,
  targetPose: RigPose,
  target: CharacterId,
  hitRadius = 24,
  hurtRadius = 26,
  attackerProportions?: CharacterProportions,
  targetProportions?: CharacterProportions,
  allowedAttackVolumes?: readonly string[]
): CombatContact | null {
  if (attacker === target) return null;
  const allowed = allowedAttackVolumes ? new Set(allowedAttackVolumes) : null;
  const hits = buildCombatVolumes(attackerPose, attacker, hitRadius, hurtRadius, attackerProportions)
    .filter((volume) => volume.kind === "hitbox" && (!allowed || allowed.has(volume.id)));
  const hurts = buildCombatVolumes(targetPose, target, hitRadius, hurtRadius, targetProportions).filter((volume) => volume.kind === "hurtbox");
  let nearestGap: CombatContact | null = null;
  let nearestHit: CombatContact | null = null;
  for (const attackVolume of hits) {
    for (const targetVolume of hurts) {
      const gap = distance(attackVolume.center, targetVolume.center);
      const point = {
        x: (attackVolume.center.x + targetVolume.center.x) / 2,
        y: (attackVolume.center.y + targetVolume.center.y) / 2
      };
      const hit = gap <= attackVolume.radius + targetVolume.radius;
      const contact: CombatContact = { hit, point, distance: gap, attackVolume, targetVolume };
      if (hit && (!nearestHit || contact.distance < nearestHit.distance)) nearestHit = contact;
      if (!nearestGap || contact.distance < nearestGap.distance) nearestGap = contact;
    }
  }
  // Prefer a real overlap over a geometrically closer pair that is still
  // outside its smaller combined radii. Otherwise the overlay can report GAP
  // while a different hand/foot is already touching a hurtbox.
  return nearestHit ?? nearestGap;
}
