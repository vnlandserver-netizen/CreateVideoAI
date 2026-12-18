"use client";

import { useEffect, useRef } from "react";
import type { MutableRefObject, PointerEvent as ReactPointerEvent } from "react";
import type { AnimationBeat, CharacterId, CharacterProportionSet, FootLocks, RigHandleId, RigKeyframe, RigPose, VfxCue } from "@/lib/types";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { CANVAS_HEIGHT, CANVAS_WIDTH, FLOOR_Y, evaluateRigPose } from "@/lib/rig-engine";
import { detectRigCollisions, getRigGeometry, moveRigHandle, nearestRigHandle, type Vec2 } from "@/lib/rig-geometry";
import { buildCombatVolumes, detectCombatContact } from "@/lib/combat-engine";

interface AnimationPreviewProps {
  frame: number;
  totalFrames: number;
  sceneIndex: number;
  canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  beats: AnimationBeat[];
  keyframes: RigKeyframe[];
  showMotionPaths?: boolean;
  editorActor?: CharacterId;
  directManipulation?: boolean;
  showCollisions?: boolean;
  showCombatZones?: boolean;
  selectedBeatId?: string | null;
  onionSkin?: boolean;
  smearFrames?: boolean;
  characterProportions?: CharacterProportionSet;
  footLocks?: FootLocks;
  onEditStart?: () => void;
  onPoseChange?: (actor: CharacterId, pose: RigPose, footLocks?: FootLocks) => void;
  onEditEnd?: () => void;
}

type Point = { x: number; y: number };

function line(ctx: CanvasRenderingContext2D, a: Point, b: Point, width: number, color: string, alpha = 1) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
}

function drawJoint(ctx: CanvasRenderingContext2D, point: Point, radius: number, fill: string) {
  ctx.beginPath();
  ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawCharacter(ctx: CanvasRenderingContext2D, pose: RigPose, actor: CharacterId, proportions?: CharacterProportionSet[CharacterId]) {
  const vector = actor === "vector";
  const accent = vector ? "#15C5EF" : "#FF6847";
  const dimensions = proportions ?? { headScale: 1, torsoScale: 1, armScale: 1, legScale: 1, limbScale: 1 };
  const points = getRigGeometry(pose, actor, dimensions);
  const { hip, shoulder, head, leftElbow, leftHand, rightElbow, rightHand, leftKnee, leftFoot, rightKnee, rightFoot } = points;
  const limb = (vector ? 7.5 : 9) * dimensions.limbScale;
  const torso = (vector ? 10 : 12) * dimensions.limbScale * dimensions.torsoScale;
  const airborne = Math.max(0, FLOOR_Y - pose.rootY);
  ctx.save();
  ctx.globalAlpha = 0.16 * (1 - Math.min(0.65, airborne / 180));
  ctx.fillStyle = "#0B1320";
  ctx.beginPath();
  ctx.ellipse(pose.rootX, FLOOR_Y + 8, 43 - airborne * 0.12, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  line(ctx, hip, leftKnee, limb + 1, "#080B11");
  line(ctx, leftKnee, leftFoot, limb + 1, "#080B11");
  line(ctx, shoulder, leftElbow, limb, "#080B11");
  line(ctx, leftElbow, leftHand, limb, "#080B11");
  line(ctx, hip, shoulder, torso, "#080B11");
  line(ctx, shoulder, rightElbow, limb, "#080B11");
  line(ctx, rightElbow, rightHand, limb, "#080B11");
  line(ctx, hip, rightKnee, limb + 1, "#080B11");
  line(ctx, rightKnee, rightFoot, limb + 1, "#080B11");

  for (const point of [hip, shoulder, leftElbow, rightElbow, leftKnee, rightKnee]) drawJoint(ctx, point, limb * 0.56, "#080B11");
  drawJoint(ctx, leftHand, limb * 0.58, "#080B11");
  drawJoint(ctx, rightHand, limb * 0.58, "#080B11");
  drawJoint(ctx, leftFoot, limb * 0.72, "#080B11");
  drawJoint(ctx, rightFoot, limb * 0.72, "#080B11");

  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(head.x, head.y, (vector ? 20 : 22) * dimensions.headScale, 0, Math.PI * 2);
  ctx.fillStyle = "#080B11";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = accent;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 17;
  ctx.fillStyle = accent;
  if (vector) {
    ctx.beginPath();
    ctx.moveTo(shoulder.x, shoulder.y + 15);
    ctx.lineTo(shoulder.x - 8, shoulder.y + 25);
    ctx.lineTo(shoulder.x, shoulder.y + 35);
    ctx.lineTo(shoulder.x + 8, shoulder.y + 25);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(shoulder.x, shoulder.y + 26, 6.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  for (const point of [leftHand, rightHand, leftFoot, rightFoot]) {
    ctx.save();
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 5.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawRigHandles(ctx: CanvasRenderingContext2D, pose: RigPose, actor: CharacterId, footLocks?: FootLocks, proportions?: CharacterProportionSet[CharacterId]) {
  const geometry = getRigGeometry(pose, actor, proportions);
  const accent = actor === "vector" ? "#16CFF5" : "#FF7654";
  const handles: Array<[string, Point]> = [
    ["ROOT", geometry.root], ["HEAD", geometry.head],
    ["L ELBOW", geometry.leftElbow], ["L HAND", geometry.leftHand],
    ["R ELBOW", geometry.rightElbow], ["R HAND", geometry.rightHand],
    ["L KNEE", geometry.leftKnee], ["L FOOT", geometry.leftFoot],
    ["R KNEE", geometry.rightKnee], ["R FOOT", geometry.rightFoot]
  ];
  ctx.save();
  handles.forEach(([label, point]) => {
    const locked = (label === "L FOOT" && footLocks?.leftFoot) || (label === "R FOOT" && footLocks?.rightFoot);
    ctx.beginPath();
    ctx.arc(point.x, point.y, locked ? 10 : 8, 0, Math.PI * 2);
    ctx.fillStyle = locked ? "#F7CB62" : accent;
    ctx.globalAlpha = 0.96;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();
    ctx.font = "700 9px Inter, Arial, sans-serif";
    ctx.fillStyle = "#243244";
    ctx.globalAlpha = 0.9;
    ctx.fillText(label, point.x + 10, point.y - 9);
  });
  ctx.restore();
}

function drawCollisionOverlay(ctx: CanvasRenderingContext2D, collisions: ReturnType<typeof detectRigCollisions>) {
  if (!collisions.length) return;
  ctx.save();
  collisions.forEach((collision) => {
    ctx.beginPath();
    ctx.arc(collision.point.x, collision.point.y, 8, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 73, 84, .14)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#FF5966";
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(collision.point.x - 5, collision.point.y - 5);
    ctx.lineTo(collision.point.x + 5, collision.point.y + 5);
    ctx.moveTo(collision.point.x + 5, collision.point.y - 5);
    ctx.lineTo(collision.point.x - 5, collision.point.y + 5);
    ctx.stroke();
  });
  ctx.restore();
}

function drawMotionPath(ctx: CanvasRenderingContext2D, keyframes: RigKeyframe[], actor: CharacterId) {
  const frames = keyframes.filter((keyframe) => keyframe.actor === actor).sort((a, b) => a.frame - b.frame);
  if (frames.length < 2) return;
  ctx.save();
  ctx.setLineDash([5, 7]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = actor === "vector" ? "#13BFEA" : "#F36A4D";
  ctx.globalAlpha = 0.36;
  ctx.beginPath();
  frames.forEach((keyframe, index) => {
    const x = keyframe.pose.rootX;
    const y = keyframe.pose.rootY - 85;
    if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
  frames.forEach((keyframe) => {
    ctx.beginPath();
    ctx.arc(keyframe.pose.rootX, keyframe.pose.rootY - 85, 3, 0, Math.PI * 2);
    ctx.fillStyle = actor === "vector" ? "#13BFEA" : "#F36A4D";
    ctx.fill();
  });
  ctx.restore();
}

function drawSpeedTrail(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, direction: number, strength: number) {
  ctx.save();
  ctx.globalAlpha = 0.34;
  ctx.lineCap = "round";
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.moveTo(x - direction * (38 + i * 17), y + (i - 2) * 7);
    ctx.lineTo(x - direction * 8, y + (i - 2) * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, 8 - i * 1.2) * (strength / 3);
    ctx.stroke();
  }
  ctx.restore();
}

function drawImpact(ctx: CanvasRenderingContext2D, x: number, y: number, strength: number, color: string, frame: number) {
  const pulse = 1 - Math.min(1, (frame % 5) / 5);
  const radius = 13 + strength * 9 + pulse * 7;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = 0.82;
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 10; i += 1) {
    const angle = (Math.PI * 2 * i) / 10 + frame * 0.035;
    const inner = radius * 0.58;
    const outer = radius + 11 + (i % 3) * 8;
    line(ctx, { x: Math.cos(angle) * inner, y: Math.sin(angle) * inner }, { x: Math.cos(angle) * outer, y: Math.sin(angle) * outer }, 2.2, "#FFFFFF");
  }
  ctx.restore();
}

function drawVfxCue(ctx: CanvasRenderingContext2D, cue: VfxCue, x: number, y: number, color: string, strength: number, frame: number, progress: number, facing: number) {
  const power = Math.max(1, Math.min(5, strength));
  ctx.save();
  if (cue === "speed-trail") {
    drawSpeedTrail(ctx, x, y, color, facing, power);
  } else if (cue === "afterimage") {
    ctx.globalAlpha = 0.12 + (1 - progress) * 0.12;
    for (let index = 1; index <= 2; index += 1) {
      ctx.beginPath();
      ctx.ellipse(x - facing * index * (17 + power * 3), y, 18 + index * 2, 48 + index * 3, 0, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  } else if (cue === "impact-burst") {
    drawImpact(ctx, x, y, power, color, frame);
  } else if (cue === "block-sparks") {
    ctx.translate(x, y);
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2.5;
    for (let index = 0; index < 8; index += 1) {
      const angle = (Math.PI * 2 * index) / 8 + (frame % 4) * 0.06;
      const distance = 9 + power * 3 + (index % 3) * 5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * 4, Math.sin(angle) * 4);
      ctx.lineTo(Math.cos(angle) * distance, Math.sin(angle) * distance);
      ctx.stroke();
    }
  } else if (cue === "shockwave") {
    const radius = 18 + power * 11 + progress * 18;
    ctx.globalAlpha = Math.max(0.18, 0.72 * (1 - progress * 0.55));
    ctx.strokeStyle = color;
    ctx.lineWidth = 3 + power * 0.35;
    ctx.beginPath();
    ctx.ellipse(x, FLOOR_Y - 5, radius * 1.7, radius * 0.28, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (cue === "dust") {
    ctx.globalAlpha = 0.24 + (1 - progress) * 0.25;
    ctx.fillStyle = "#8797A9";
    for (let index = 0; index < 7; index += 1) {
      const px = x + Math.cos(index * 2.4 + frame * 0.04) * (12 + index * 5);
      const py = FLOOR_Y - 4 - (index % 3) * 5;
      ctx.beginPath();
      ctx.ellipse(px, py, 4 + (index % 3) * 2, 2 + (index % 2), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (cue === "energy-aura") {
    ctx.globalAlpha = 0.5;
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(x, y, 28 + Math.sin(frame * 0.5) * 3, 55 + Math.cos(frame * 0.35) * 4, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (cue === "slash-trail") {
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(x, y, 25 + power * 4, Math.PI * 0.15, Math.PI * 1.12, false);
    ctx.stroke();
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();
  }
  ctx.restore();
}

function drawSmearFrame(ctx: CanvasRenderingContext2D, from: RigPose, to: RigPose, actor: CharacterId, proportions?: CharacterProportionSet[CharacterId]) {
  const previous = getRigGeometry(from, actor, proportions);
  const current = getRigGeometry(to, actor, proportions);
  const accent = actor === "vector" ? "#13BFEA" : "#F36A4D";
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = accent;
  ctx.fillStyle = accent;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const pairs: Array<[Point, Point, number]> = [
    [previous.leftHand, current.leftHand, 12], [previous.rightHand, current.rightHand, 12],
    [previous.leftFoot, current.leftFoot, 15], [previous.rightFoot, current.rightFoot, 15],
    [previous.head, current.head, 18]
  ];
  for (const [a, b, width] of pairs) {
    if (Math.hypot(b.x - a.x, b.y - a.y) < 5) continue;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineWidth = width; ctx.stroke();
  }
  ctx.restore();
}

function renderFrame(ctx: CanvasRenderingContext2D, frame: number, totalFrames: number, sceneIndex: number, beats: AnimationBeat[], keyframes: RigKeyframe[], showMotionPaths: boolean, editorActor?: CharacterId, directManipulation = false, showCollisions = false, footLocks?: FootLocks, onionSkin = false, showCombatZones = false, selectedBeatId?: string | null, smearFrames = true, characterProportions?: CharacterProportionSet) {
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  const background = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
  background.addColorStop(0, "#F6F8FB");
  background.addColorStop(1, "#E8EEF5");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  ctx.save();
  ctx.strokeStyle = "rgba(91, 112, 139, 0.075)";
  ctx.lineWidth = 1;
  for (let x = 40; x < CANVAS_WIDTH; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, FLOOR_Y); ctx.stroke(); }
  for (let y = 36; y < FLOOR_Y; y += 36) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(CANVAS_WIDTH, y); ctx.stroke(); }
  ctx.fillStyle = "#D6DFE9";
  ctx.fillRect(0, FLOOR_Y, CANVAS_WIDTH, CANVAS_HEIGHT - FLOOR_Y);
  ctx.fillStyle = "#A4B3C3";
  ctx.fillRect(0, FLOOR_Y, CANVAS_WIDTH, 2);
  ctx.restore();

  if (showMotionPaths) {
    drawMotionPath(ctx, keyframes, "vector");
    drawMotionPath(ctx, keyframes, "raze");
  }

  const vector = evaluateRigPose(keyframes, "vector", frame, characterProportions?.vector);
  const raze = evaluateRigPose(keyframes, "raze", frame, characterProportions?.raze);
  const activeBeatRaw = beats.find((beat) => frame >= beat.startFrame && frame < beat.endFrame);
  if (activeBeatRaw) {
    const activeBeat = normalizeBeatMetadata(activeBeatRaw);
    const attackerId: CharacterId = activeBeat.actor === "raze" ? "raze" : "vector";
    const targetId: CharacterId | null = activeBeat.targetActor === "none" ? null : activeBeat.targetActor ?? (attackerId === "vector" ? "raze" : "vector");
    const attackerPose = attackerId === "vector" ? vector : raze;
    const targetPose = targetId === "vector" ? vector : targetId === "raze" ? raze : null;
    const attackerGeometry = getRigGeometry(attackerPose, attackerId, characterProportions?.[attackerId]);
    const targetGeometry = targetPose && targetId ? getRigGeometry(targetPose, targetId, characterProportions?.[targetId]) : null;
    const progress = (frame - activeBeat.startFrame) / Math.max(1, activeBeat.endFrame - activeBeat.startFrame);
    const color = attackerId === "vector" ? "#13BFEA" : "#F36A4D";
    const facing = attackerPose.rootX <= (targetPose?.rootX ?? (attackerId === "vector" ? 500 : 300)) ? 1 : -1;
    const actorPoint = { x: attackerPose.rootX, y: attackerPose.rootY - 75 };
    const attackPoints = [attackerGeometry.leftHand, attackerGeometry.rightHand, attackerGeometry.leftFoot, attackerGeometry.rightFoot];
    const targetPoints = targetGeometry
      ? [targetGeometry.shoulder, targetGeometry.hip, targetGeometry.head, targetGeometry.leftHand, targetGeometry.rightHand]
      : [{ x: attackerPose.rootX + facing * 25, y: attackerPose.rootY - 90 }];
    let contactPoint = { x: actorPoint.x + facing * 28, y: actorPoint.y };
    let closestDistance = Number.POSITIVE_INFINITY;
    for (const attackPoint of attackPoints) {
      for (const targetPoint of targetPoints) {
        const dx = targetPoint.x - attackPoint.x;
        const dy = targetPoint.y - attackPoint.y;
        const distance = dx * dx + dy * dy;
        if (distance < closestDistance) {
          closestDistance = distance;
          contactPoint = { x: (attackPoint.x + targetPoint.x) / 2, y: (attackPoint.y + targetPoint.y) / 2 };
        }
      }
    }
    const progressToContact = Math.abs(progress - activeBeat.contactRatio);
    for (const cue of activeBeat.vfx) {
      const impactCue = cue === "impact-burst" || cue === "block-sparks" || cue === "slash-trail";
      const groundCue = cue === "shockwave" || cue === "dust";
      if (impactCue && progressToContact > 0.18) continue;
      if (cue === "shockwave" && progress < activeBeat.contactRatio) continue;
      if (cue === "dust" && progress < Math.max(0.45, activeBeat.contactRatio)) continue;
      const cueProgress = impactCue
        ? Math.min(1, progressToContact / 0.18)
        : groundCue
          ? Math.max(0, (progress - activeBeat.contactRatio) / Math.max(0.01, 1 - activeBeat.contactRatio))
          : progress;
      const point = cue === "speed-trail" || cue === "afterimage" || cue === "energy-aura"
        ? actorPoint
        : groundCue
          ? { x: contactPoint.x, y: FLOOR_Y - 5 }
          : contactPoint;
      drawVfxCue(ctx, cue, point.x, point.y, color, activeBeat.impact, frame, cueProgress, facing);
    }
  }

  // Restrained dust particles add depth without obscuring the rigs.
  ctx.save();
  ctx.globalAlpha = 0.18;
  for (let i = 0; i < 16; i += 1) {
    const x = (i * 83 + frame * (i % 2 ? 0.45 : -0.25) + CANVAS_WIDTH) % CANVAS_WIDTH;
    const y = 90 + ((i * 47 + sceneIndex * 13) % 245);
    ctx.fillStyle = i % 2 ? "#13BFEA" : "#F36A4D";
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.restore();

  if (smearFrames && frame > 0) {
    const previousVector = evaluateRigPose(keyframes, "vector", Math.max(0, frame - 2), characterProportions?.vector);
    const previousRaze = evaluateRigPose(keyframes, "raze", Math.max(0, frame - 2), characterProportions?.raze);
    drawSmearFrame(ctx, previousVector, vector, "vector", characterProportions?.vector);
    drawSmearFrame(ctx, previousRaze, raze, "raze", characterProportions?.raze);
  }
  if (onionSkin && totalFrames > 1) {
    const ghostFrames = [Math.max(0, frame - 2), Math.min(totalFrames - 1, frame + 2)];
    for (const ghostFrame of ghostFrames) {
      if (ghostFrame === frame) continue;
      const ghostVector = evaluateRigPose(keyframes, "vector", ghostFrame, characterProportions?.vector);
      const ghostRaze = evaluateRigPose(keyframes, "raze", ghostFrame, characterProportions?.raze);
      ctx.save();
      ctx.globalAlpha = ghostFrame < frame ? 0.16 : 0.11;
      drawCharacter(ctx, ghostVector, "vector", characterProportions?.vector);
      drawCharacter(ctx, ghostRaze, "raze", characterProportions?.raze);
      ctx.restore();
    }
  }
  drawCharacter(ctx, vector, "vector", characterProportions?.vector);
  drawCharacter(ctx, raze, "raze", characterProportions?.raze);
  if (showCollisions) drawCollisionOverlay(ctx, detectRigCollisions(vector, raze, characterProportions));
  if (showCombatZones) {
    const selected = beats.find((beat) => beat.id === selectedBeatId);
    if (selected) {
      const beat = normalizeBeatMetadata(selected);
      const actor: CharacterId = beat.actor === "raze" ? "raze" : "vector";
      const target: CharacterId = beat.targetActor === "none" ? (actor === "vector" ? "raze" : "vector") : beat.targetActor ?? (actor === "vector" ? "raze" : "vector");
      const actorPose = actor === "vector" ? vector : raze;
      const targetPose = target === "vector" ? vector : raze;
      const zones = beat.combatZones ?? { enabled: true, hitRadius: 24, hurtRadius: 26 };
      if (zones.enabled) {
        const volumes = [
          ...buildCombatVolumes(actorPose, actor, zones.hitRadius, zones.hurtRadius, characterProportions?.[actor]).filter((volume) => volume.kind === "hitbox"),
          ...buildCombatVolumes(targetPose, target, zones.hitRadius, zones.hurtRadius, characterProportions?.[target]).filter((volume) => volume.kind === "hurtbox")
        ];
        ctx.save();
        ctx.setLineDash([5, 4]);
        for (const volume of volumes) {
          ctx.beginPath();
          ctx.arc(volume.center.x, volume.center.y, volume.radius, 0, Math.PI * 2);
          ctx.fillStyle = volume.kind === "hitbox" ? "rgba(255,106,74,.12)" : "rgba(46,190,255,.10)";
          ctx.fill();
          ctx.strokeStyle = volume.kind === "hitbox" ? "#FF744F" : "#2DAFE8";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        const contact = detectCombatContact(actorPose, actor, targetPose, target, zones.hitRadius, zones.hurtRadius, characterProportions?.[actor], characterProportions?.[target]);
        if (contact) {
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(contact.attackVolume.center.x, contact.attackVolume.center.y);
          ctx.lineTo(contact.targetVolume.center.x, contact.targetVolume.center.y);
          ctx.strokeStyle = contact.hit ? "#27C77A" : "#E2A33A";
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = contact.hit ? "#27C77A" : "#E2A33A";
          ctx.font = "700 10px Inter, Arial, sans-serif";
          ctx.fillText(contact.hit ? "CONTACT" : `GAP ${Math.round(contact.distance)}`, contact.point.x + 8, contact.point.y - 8);
        }
        ctx.restore();
      }
    }
  }
  if (directManipulation && editorActor) drawRigHandles(ctx, editorActor === "vector" ? vector : raze, editorActor, footLocks, characterProportions?.[editorActor]);

  ctx.save();
  ctx.font = "700 12px Inter, Arial, sans-serif";
  ctx.fillStyle = "rgba(15, 23, 42, 0.48)";
  ctx.fillText("VECTOR", vector.rootX - 25, FLOOR_Y + 36);
  ctx.fillText("RAZE", raze.rootX - 16, FLOOR_Y + 36);
  ctx.restore();

  // Keep the frame value referenced in this renderer for deterministic future frame caching.
  void totalFrames;
}

/** Draw a clean deterministic export frame without editor overlays or React state. */
export function renderAnimationFrameToCanvas(
  canvas: HTMLCanvasElement,
  frame: number,
  totalFrames: number,
  sceneIndex: number,
  beats: AnimationBeat[],
  keyframes: RigKeyframe[],
  characterProportions?: CharacterProportionSet
): void {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create a 2D canvas context for export.");
  renderFrame(context, frame, totalFrames, sceneIndex, beats, keyframes, false, undefined, false, false, undefined, false, false, undefined, true, characterProportions);
}

interface DragState { pointerId: number; actor: CharacterId; handle: RigHandleId }

export function AnimationPreview({
  frame, totalFrames, sceneIndex, canvasRef, beats, keyframes, showMotionPaths = false,
  editorActor, directManipulation = false, showCollisions = false, footLocks,
  onionSkin = false, showCombatZones = false, selectedBeatId, smearFrames = true, characterProportions,
  onEditStart, onPoseChange, onEditEnd
}: AnimationPreviewProps) {
  const internalRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    const canvas = canvasRef?.current ?? internalRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    renderFrame(context, frame, totalFrames, sceneIndex, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, footLocks, onionSkin, showCombatZones, selectedBeatId, smearFrames, characterProportions);
  }, [frame, totalFrames, sceneIndex, canvasRef, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, showCombatZones, selectedBeatId, onionSkin, smearFrames, characterProportions, footLocks]);

  const toCanvasPoint = (event: ReactPointerEvent<HTMLCanvasElement>): Vec2 => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH, y: ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT };
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!directManipulation || !editorActor || event.button !== 0) return;
    const pose = evaluateRigPose(keyframes, editorActor, frame, characterProportions?.[editorActor]);
    const hit = nearestRigHandle(getRigGeometry(pose, editorActor, characterProportions?.[editorActor]), toCanvasPoint(event), 22);
    if (!hit) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, actor: editorActor, handle: hit.handle };
    onEditStart?.();
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !onPoseChange) return;
    const pose = evaluateRigPose(keyframes, drag.actor, frame, characterProportions?.[drag.actor]);
    const target = toCanvasPoint(event);
    const nextPose = moveRigHandle(pose, drag.actor, drag.handle, target, footLocks, characterProportions?.[drag.actor]);
    let nextLocks = footLocks ? { ...footLocks } : undefined;
    if (drag.handle === "leftFoot" && nextLocks?.leftFoot) nextLocks.leftFoot = target;
    if (drag.handle === "rightFoot" && nextLocks?.rightFoot) nextLocks.rightFoot = target;
    onPoseChange(drag.actor, nextPose, nextLocks);
  };

  const finishPointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    dragRef.current = null;
    onEditEnd?.();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return (
    <canvas
      ref={(node) => {
        internalRef.current = node;
        if (canvasRef) canvasRef.current = node;
      }}
      width={CANVAS_WIDTH}
      height={CANVAS_HEIGHT}
      className={`animation-canvas ${directManipulation ? "direct-manipulation" : ""}`}
      aria-label="Live skeletal rig animation preview"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointer}
      onPointerCancel={finishPointer}
    />
  );
}
