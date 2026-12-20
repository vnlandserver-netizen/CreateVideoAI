"use client";

import { useEffect, useRef } from "react";
import type { MutableRefObject, PointerEvent as ReactPointerEvent } from "react";
import type { AnimationBeat, CharacterId, CharacterProportionSet, FootLocks, RigHandleId, RigKeyframe, RigPose, VfxCue } from "@/lib/types";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { CANVAS_HEIGHT, CANVAS_WIDTH, FLOOR_Y, evaluateRigPose } from "@/lib/rig-engine";
import { detectRigCollisions, getRigGeometry, moveRigHandle, nearestRigHandle, type Vec2 } from "@/lib/rig-geometry";
import { buildCombatVolumes, detectCombatContact } from "@/lib/combat-engine";
import { getPropActionDirection } from "@/lib/environment-motion";
import { classifyMotionFamily } from "@/lib/motion-engine";
import { applyCameraTransform, cameraScreenToWorld, evaluateCamera, projectStagePoint, type CameraKeyframe } from "@/lib/camera";
import type { EnvironmentProp, SceneEnvironment } from "@/lib/types";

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
  cameraKeyframes?: CameraKeyframe[];
  environment?: SceneEnvironment;
  environmentProps?: EnvironmentProp[];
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
  ctx.ellipse(
    head.x, head.y,
    (vector ? 20 : 22) * dimensions.headScale * (pose.deformX ?? 1),
    (vector ? 20 : 22) * dimensions.headScale * (pose.deformY ?? 1),
    pose.rootRotation * Math.PI / 180,
    0, Math.PI * 2
  );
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

function drawEnvironmentBackground(ctx: CanvasRenderingContext2D, environment: SceneEnvironment | undefined, frame: number, sceneIndex: number) {
  const kind = environment ?? "training-arena";
  const gradient = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
  if (kind === "desktop-world") {
    gradient.addColorStop(0, "#121C3B"); gradient.addColorStop(1, "#29385C");
    ctx.fillStyle = gradient; ctx.fillRect(-180, -120, 1320, 820);
    ctx.save(); ctx.globalAlpha = 0.18;
    for (let i = 0; i < 7; i += 1) {
      const x = 55 + i * 145; const y = 72 + (i % 3) * 70;
      ctx.fillStyle = i % 2 ? "#47BCEB" : "#A88BFF";
      ctx.beginPath(); ctx.roundRect(x, y, 78, 54, 9); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = "rgba(17,27,48,.74)"; ctx.fillRect(0, 416, CANVAS_WIDTH, 64);
    ctx.fillStyle = "rgba(100,210,255,.42)"; ctx.fillRect(0, 414, CANVAS_WIDTH, 3);
    ctx.fillStyle = "rgba(8,14,30,.94)"; ctx.fillRect(0, 480, CANVAS_WIDTH, 60);
    ctx.fillStyle = "rgba(255,255,255,.15)"; ctx.fillRect(0, 479, CANVAS_WIDTH, 2);
    for (let i = 0; i < 8; i += 1) {
      ctx.fillStyle = ["#5AD0F4", "#B29BFF", "#5BE1B1", "#F6BF65"][i % 4];
      ctx.beginPath(); ctx.roundRect(26 + i * 48, 493, 28, 28, 7); ctx.fill();
    }
    ctx.fillStyle = "rgba(255,255,255,.56)"; ctx.font = "600 12px Inter,Arial"; ctx.fillText("DIGITAL SPACE", 24, 34);
  } else if (kind === "voxel-world") {
    gradient.addColorStop(0, "#8BD7FA"); gradient.addColorStop(0.67, "#D4F2F5"); gradient.addColorStop(1, "#E6F5D5");
    ctx.fillStyle = gradient; ctx.fillRect(-180, -120, 1320, 820);
    ctx.fillStyle = "rgba(255,255,255,.78)";
    for (let i = 0; i < 4; i += 1) {
      const x = 70 + i * 235 + Math.sin(frame * 0.012 + i) * 8;
      const y = 72 + (i % 2) * 42;
      ctx.fillRect(x, y, 68, 16); ctx.fillRect(x + 14, y - 13, 38, 13); ctx.fillRect(x + 27, y + 16, 34, 9);
    }
    ctx.fillStyle = "#78B979"; ctx.fillRect(0, 416, CANVAS_WIDTH, 124);
    ctx.fillStyle = "#4E985A"; ctx.fillRect(0, 416, CANVAS_WIDTH, 14);
    ctx.fillStyle = "#976A4D"; ctx.fillRect(0, 430, CANVAS_WIDTH, 110);
    for (let x = 0; x < CANVAS_WIDTH; x += 48) {
      ctx.strokeStyle = "rgba(32,74,49,.18)"; ctx.lineWidth = 1; ctx.strokeRect(x, 416, 48, 48);
      ctx.strokeRect(x, 464, 48, 48);
    }
  } else if (kind === "neon-city") {
    gradient.addColorStop(0, "#10162F"); gradient.addColorStop(1, "#211C43");
    ctx.fillStyle = gradient; ctx.fillRect(-180, -120, 1320, 820);
    for (let i = 0; i < 14; i += 1) {
      const x = i * 78 - 12; const h = 92 + ((i * 47 + sceneIndex * 19) % 150);
      ctx.fillStyle = i % 2 ? "#182747" : "#202746"; ctx.fillRect(x, 365 - h, 65, h);
      ctx.fillStyle = i % 3 ? "rgba(51,209,242,.55)" : "rgba(255,115,157,.5)";
      for (let row = 0; row < Math.floor(h / 24); row += 1) for (let col = 0; col < 2; col += 1) ctx.fillRect(x + 12 + col * 24, 382 - h + row * 24, 7, 10);
    }
    ctx.fillStyle = "#11182D"; ctx.fillRect(0, 416, CANVAS_WIDTH, 124);
    ctx.strokeStyle = "rgba(41,210,240,.28)"; ctx.lineWidth = 2;
    for (let i = -5; i <= 5; i += 1) { ctx.beginPath(); ctx.moveTo(480 + i * 5, 416); ctx.lineTo(480 + i * 115, 540); ctx.stroke(); }
  } else if (kind === "industrial") {
    gradient.addColorStop(0, "#263447"); gradient.addColorStop(1, "#647080");
    ctx.fillStyle = gradient; ctx.fillRect(-180, -120, 1320, 820);
    ctx.fillStyle = "rgba(9,18,28,.36)";
    for (let x = 38; x < 960; x += 180) { ctx.fillRect(x, 72, 18, 344); ctx.fillRect(x + 18, 88, 110, 12); }
    ctx.strokeStyle = "rgba(235,244,255,.18)"; ctx.lineWidth = 9;
    for (let y = 90; y < 330; y += 82) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(960, y); ctx.stroke(); }
    ctx.fillStyle = "#35404B"; ctx.fillRect(0, 416, 960, 124);
    ctx.strokeStyle = "rgba(240,190,82,.55)"; ctx.lineWidth = 3;
    for (let x = -40; x < 960; x += 95) { ctx.beginPath(); ctx.moveTo(x, 416); ctx.lineTo(x + 35, 416); ctx.stroke(); }
  } else if (kind === "abstract-space") {
    gradient.addColorStop(0, "#080E24"); gradient.addColorStop(1, "#28204B");
    ctx.fillStyle = gradient; ctx.fillRect(-180, -120, 1320, 820);
    for (let i = 0; i < 54; i += 1) {
      const x = (i * 173 + frame * (i % 2 ? 0.12 : -0.07) + 9600) % 960;
      const y = 24 + ((i * 71) % 340);
      ctx.fillStyle = i % 3 ? "rgba(91,211,255,.58)" : "rgba(255,135,181,.58)";
      ctx.fillRect(x, y, i % 5 === 0 ? 3 : 2, i % 5 === 0 ? 3 : 2);
    }
    ctx.strokeStyle = "rgba(116,120,255,.2)"; ctx.lineWidth = 2;
    for (let i = 0; i < 5; i += 1) { ctx.beginPath(); ctx.ellipse(480, 235, 105 + i * 46, 42 + i * 20, frame * 0.001, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = "rgba(15,24,48,.8)"; ctx.fillRect(0, 416, 960, 124);
  } else {
    gradient.addColorStop(0, "#F6F8FB"); gradient.addColorStop(1, "#E8EEF5");
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.strokeStyle = "rgba(91,112,139,.075)"; ctx.lineWidth = 1;
    for (let x = 40; x < CANVAS_WIDTH; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, FLOOR_Y); ctx.stroke(); }
    for (let y = 36; y < FLOOR_Y; y += 36) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(CANVAS_WIDTH, y); ctx.stroke(); }
    ctx.fillStyle = "#D6DFE9"; ctx.fillRect(0, FLOOR_Y, CANVAS_WIDTH, CANVAS_HEIGHT - FLOOR_Y);
    ctx.fillStyle = "#A4B3C3"; ctx.fillRect(0, FLOOR_Y, CANVAS_WIDTH, 2);
  }
}

function drawPropShape(ctx: CanvasRenderingContext2D, prop: EnvironmentProp, frame: number, broken: boolean, reveal: number, offsetX = 0, actionAge = 0) {
  if (broken) {
    if (actionAge > 32) return;
    ctx.save(); ctx.globalAlpha = 0.9 * Math.max(0, 1 - actionAge / 32);
    for (let index = 0; index < 6; index += 1) {
      const angle = index * 2.4 + 0.35;
      const velocity = 1.4 + (index % 3) * 0.75;
      const distance = velocity * actionAge;
      ctx.fillStyle = prop.color;
      ctx.save(); ctx.translate(prop.x + prop.width / 2 + Math.cos(angle) * distance, prop.y + prop.height / 2 + Math.sin(angle) * distance + 0.055 * actionAge * actionAge);
      ctx.rotate(angle + actionAge * 0.12); ctx.fillRect(-5, -5, 10, 10); ctx.restore();
    }
    ctx.restore(); return;
  }
  if (reveal <= 0) return;
  const x = prop.x + offsetX; const y = prop.y; const w = prop.width; const h = prop.height;
  ctx.save(); ctx.globalAlpha = reveal;
  if (prop.type === "block") {
    ctx.fillStyle = prop.color; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "rgba(255,255,255,.24)"; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 10, y - 9); ctx.lineTo(x + w + 10, y - 9); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.beginPath(); ctx.moveTo(x + w, y); ctx.lineTo(x + w + 10, y - 9); ctx.lineTo(x + w + 10, y + h - 9); ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(12,24,32,.25)"; ctx.strokeRect(x, y, w, h);
  } else if (prop.type === "crate") {
    ctx.fillStyle = prop.color; ctx.fillRect(x, y, w, h); ctx.strokeStyle = "rgba(20,28,38,.62)"; ctx.lineWidth = 4; ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
    ctx.beginPath(); ctx.moveTo(x + 5, y + 5); ctx.lineTo(x + w - 5, y + h - 5); ctx.moveTo(x + w - 5, y + 5); ctx.lineTo(x + 5, y + h - 5); ctx.stroke();
  } else if (prop.type === "platform") {
    ctx.fillStyle = prop.color; ctx.fillRect(x, y, w, h); ctx.fillStyle = "rgba(255,255,255,.3)"; ctx.fillRect(x, y, w, 5); ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(x, y + h - 5, w, 5);
  } else if (prop.type === "panel" || prop.type === "window") {
    ctx.fillStyle = "rgba(12,22,42,.86)"; ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill();
    ctx.fillStyle = prop.color; ctx.fillRect(x + 2, y + 2, w - 4, 9);
    ctx.fillStyle = "rgba(255,255,255,.68)"; ctx.font = "600 10px Inter,Arial"; ctx.fillText((prop.label || "SYSTEM PANEL").slice(0, 18), x + 9, y + 25);
    ctx.fillStyle = "rgba(255,255,255,.16)"; for (let row = 0; row < 3; row += 1) ctx.fillRect(x + 9, y + 34 + row * 12, Math.max(10, w - 26 - row * 18), 4);
  } else if (prop.type === "portal") {
    ctx.shadowColor = prop.color; ctx.shadowBlur = 24; ctx.strokeStyle = prop.color; ctx.lineWidth = 7; ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha *= 0.35; ctx.fillStyle = prop.color; ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2 - 7, h / 2 - 7, 0, 0, Math.PI * 2); ctx.fill();
  } else if (prop.type === "button") {
    ctx.fillStyle = prop.color; ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(12, h / 2)); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.font = "700 11px Inter,Arial"; ctx.textAlign = "center"; ctx.fillText((prop.label || "ACTIVATE").slice(0, 16), x + w / 2, y + h / 2 + 4); ctx.textAlign = "start";
  } else if (prop.type === "cursor") {
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = prop.color; ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.2, h * 0.78); ctx.lineTo(w * 0.38, h * 0.58); ctx.lineTo(w * 0.58, h); ctx.lineTo(w * 0.75, h * 0.9); ctx.lineTo(w * 0.55, h * 0.48); ctx.lineTo(w, h * 0.42); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  } else if (prop.type === "selection") {
    ctx.fillStyle = `${prop.color}22`; ctx.fillRect(x, y, w, h); ctx.strokeStyle = prop.color; ctx.lineWidth = 2; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -frame % 12; ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
  } else if (prop.type === "timeline") {
    ctx.fillStyle = "rgba(13,20,38,.94)"; ctx.beginPath(); ctx.roundRect(x, y, w, h, 7); ctx.fill();
    ctx.fillStyle = prop.color; ctx.fillRect(x + 4, y + 4, w - 8, 7);
    for (let tick = 0; tick < 6; tick += 1) { const tx = x + 8 + tick * Math.max(8, (w - 18) / 5); ctx.strokeStyle = "rgba(255,255,255,.58)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tx, y + 16); ctx.lineTo(tx, y + h - 5); ctx.stroke(); }
    const playheadX = x + 8 + ((frame % 96) / 96) * Math.max(1, w - 16); ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(playheadX, y + 13); ctx.lineTo(playheadX, y + h - 3); ctx.stroke();
  } else if (prop.type === "brush") {
    ctx.save(); ctx.translate(x + w * 0.5, y + h * 0.5); ctx.rotate(-0.62); ctx.strokeStyle = prop.color; ctx.lineWidth = Math.max(5, w * 0.2); ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(0, h * 0.42); ctx.lineTo(0, -h * 0.25); ctx.stroke(); ctx.fillStyle = "#C7A47A"; ctx.fillRect(-w * 0.18, -h * 0.42, w * 0.36, h * 0.18); ctx.restore();
  } else if (prop.type === "eraser") {
    ctx.save(); ctx.translate(x + w * 0.5, y + h * 0.5); ctx.rotate(-0.58); ctx.fillStyle = prop.color; ctx.beginPath(); ctx.roundRect(-w * 0.45, -h * 0.2, w * 0.9, h * 0.4, 5); ctx.fill(); ctx.strokeStyle = "rgba(20,28,38,.65)"; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  } else {
    ctx.fillStyle = prop.color; ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w, y + h / 2); ctx.lineTo(x + w / 2, y + h); ctx.lineTo(x, y + h / 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.restore();
}

function drawEnvironmentProps(ctx: CanvasRenderingContext2D, props: EnvironmentProp[] | undefined, beats: AnimationBeat[], activeBeat: AnimationBeat | undefined, frame: number, keyframes: RigKeyframe[], characterProportions?: CharacterProportionSet) {
  if (!props?.length) return;
  for (const prop of props) {
    const history = beats.filter((beat) => beat.environmentTargetId === prop.id && beat.environmentAction && beat.environmentAction !== "none")
      .sort((a, b) => a.startFrame - b.startFrame);
    const completed = history.filter((beat) => frame >= beat.startFrame + Math.round((beat.endFrame - beat.startFrame) * (beat.contactRatio ?? 0.68)));
    const latest = completed[completed.length - 1];
    const live = activeBeat?.environmentTargetId === prop.id && activeBeat.environmentAction && activeBeat.environmentAction !== "none" ? activeBeat : null;
    const actionBeat = live ?? latest;
    const action = actionBeat?.environmentAction ?? "none";
    const progress = actionBeat ? Math.max(0, Math.min(1, (frame - actionBeat.startFrame) / Math.max(1, actionBeat.endFrame - actionBeat.startFrame))) : 0;
    const contact = actionBeat?.contactRatio ?? 0.68;
    const triggered = Boolean(actionBeat && progress >= contact);
    const contactFrame = actionBeat ? actionBeat.startFrame + Math.round((actionBeat.endFrame - actionBeat.startFrame) * contact) : frame;
    const actionAge = Math.max(0, frame - contactFrame);
    const actorId: CharacterId = actionBeat?.actor === "raze" ? "raze" : "vector";
    const actorPoseAtContact = actionBeat
      ? evaluateRigPose(keyframes, actorId, contactFrame, characterProportions?.[actorId])
      : null;
    const propCenterX = prop.x + prop.width / 2;
    const actionDirection = actorPoseAtContact
      ? getPropActionDirection(actorPoseAtContact.rootX, propCenterX)
      : 1;
    if (action === "break") {
      if (triggered) { drawPropShape(ctx, prop, frame, true, 1, 0, actionAge); continue; }
      drawPropShape(ctx, prop, frame, false, 1); continue;
    }
    if (action === "throw") {
      if (triggered) {
        const fade = Math.max(0, 1 - actionAge / 38);
        if (fade > 0) drawPropShape(ctx, { ...prop, x: prop.x + actionDirection * actionAge * 5, y: prop.y - actionAge * 2 + actionAge * actionAge * 0.08 }, frame, false, fade);
        continue;
      }
      drawPropShape(ctx, prop, frame, false, 1); continue;
    }
    if (action === "build") {
      if (!triggered) continue;
      const reveal = latest === actionBeat && !live ? 1 : Math.min(1, (progress - contact) / Math.max(0.01, 1 - contact));
      drawPropShape(ctx, prop, frame, false, reveal); continue;
    }
    let pushOffset = 0;
    let bounceOffset = 0;
    if (action === "push" && triggered) pushOffset = actionDirection * Math.min(70, Math.max(0, progress - contact) * 180);
    if (action === "bounce" && triggered) bounceOffset = Math.sin(actionAge * 0.34) * Math.max(0, 1 - actionAge / 42) * 18;
    if (action === "activate" && triggered) {
      ctx.save(); ctx.shadowColor = prop.color; ctx.shadowBlur = 28; ctx.globalAlpha = live ? 0.38 : 0.2; ctx.fillStyle = prop.color; ctx.fillRect(prop.x - 8, prop.y - 8, prop.width + 16, prop.height + 16); ctx.restore();
    }
    if (action === "interact" && triggered && actionAge < 36) {
      ctx.save(); ctx.globalAlpha = (1 - actionAge / 36) * 0.75; ctx.strokeStyle = prop.color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(prop.x + prop.width / 2, prop.y + prop.height / 2, 12 + actionAge * 2.2, 8 + actionAge * 1.2, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    drawPropShape(ctx, { ...prop, y: prop.y - bounceOffset }, frame, false, 1, pushOffset);
  }
}
function renderFrameFlat(ctx: CanvasRenderingContext2D, frame: number, totalFrames: number, sceneIndex: number, beats: AnimationBeat[], keyframes: RigKeyframe[], showMotionPaths: boolean, editorActor?: CharacterId, directManipulation = false, showCollisions = false, footLocks?: FootLocks, onionSkin = false, showCombatZones = false, selectedBeatId?: string | null, smearFrames = true, characterProportions?: CharacterProportionSet, cameraKeyframes?: CameraKeyframe[], environment?: SceneEnvironment, environmentProps?: EnvironmentProp[]) {
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  const background = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
  background.addColorStop(0, "#10172B");
  background.addColorStop(1, "#26334B");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const camera = evaluateCamera(cameraKeyframes, frame);
  ctx.save();
  applyCameraTransform(ctx, camera, frame);
  drawEnvironmentBackground(ctx, environment, frame, sceneIndex);
  const activeBeatRaw = beats.find((beat) => frame >= beat.startFrame && frame < beat.endFrame);
  drawEnvironmentProps(ctx, environmentProps, beats, activeBeatRaw, frame, keyframes, characterProportions);

  if (showMotionPaths) {
    drawMotionPath(ctx, keyframes, "vector");
    drawMotionPath(ctx, keyframes, "raze");
  }

  const vector = evaluateRigPose(keyframes, "vector", frame, characterProportions?.vector);
  const raze = evaluateRigPose(keyframes, "raze", frame, characterProportions?.raze);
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
    const facing = attackerPose.facing ?? (attackerPose.rootX <= (targetPose?.rootX ?? (attackerId === "vector" ? 500 : 300)) ? 1 : -1);
    const strikingSide = facing >= 0 ? "right" : "left";
    const family = classifyMotionFamily(activeBeat);
    const actorPoint = { x: attackerPose.rootX, y: attackerPose.rootY - 75 };
    const attackPoints = family === "kick"
      ? [strikingSide === "right" ? attackerGeometry.rightFoot : attackerGeometry.leftFoot]
      : [strikingSide === "right" ? attackerGeometry.rightHand : attackerGeometry.leftHand];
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

  // Close the world transform after the full scene has been drawn.
  ctx.restore();
  void totalFrames;
}

/** Perspective mesh renderer for a 2.5D stage. The entire animation is rendered once to an
 * offscreen surface, then each mesh triangle is projected through the camera's yaw/pitch/FOV.
 * This keeps sprites, props, VFX and editor overlays on the same camera plane. */
const perspectiveSurfaces = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

function triangleTransform(source: [Point, Point, Point], target: [Point, Point, Point]) {
  const [p0, p1, p2] = source;
  const [q0, q1, q2] = target;
  const denominator = p0.x * (p1.y - p2.y) + p1.x * (p2.y - p0.y) + p2.x * (p0.y - p1.y);
  if (!Number.isFinite(denominator) || Math.abs(denominator) < 1e-7) return null;
  const solve = (v0: number, v1: number, v2: number) => ({
    a: (v0 * (p1.y - p2.y) + v1 * (p2.y - p0.y) + v2 * (p0.y - p1.y)) / denominator,
    c: (v0 * (p2.x - p1.x) + v1 * (p0.x - p2.x) + v2 * (p1.x - p0.x)) / denominator,
    e: (v0 * (p1.x * p2.y - p2.x * p1.y) + v1 * (p2.x * p0.y - p0.x * p2.y) + v2 * (p0.x * p1.y - p1.x * p0.y)) / denominator
  });
  const x = solve(q0.x, q1.x, q2.x);
  const y = solve(q0.y, q1.y, q2.y);
  return { a: x.a, b: y.a, c: x.c, d: y.c, e: x.e, f: y.e };
}

function warpPerspective(ctx: CanvasRenderingContext2D, sourceCanvas: HTMLCanvasElement, camera: ReturnType<typeof evaluateCamera>, scaleX: number, scaleY: number) {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const columns = 16;
  const rows = 9;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const project = (sx: number, sy: number): Point => {
    const logical = projectStagePoint({ x: sx / scaleX, y: sy / scaleY }, camera);
    return { x: logical.x * scaleX, y: logical.y * scaleY };
  };
  const drawTriangle = (source: [Point, Point, Point], target: [Point, Point, Point]) => {
    if (target.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return;
    const matrix = triangleTransform(source, target);
    if (!matrix) return;
    ctx.save();
    ctx.setTransform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
    ctx.beginPath();
    ctx.moveTo(source[0].x, source[0].y);
    ctx.lineTo(source[1].x, source[1].y);
    ctx.lineTo(source[2].x, source[2].y);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(sourceCanvas, 0, 0);
    ctx.restore();
  };
  for (let row = 0; row < rows; row += 1) {
    const sy0 = height * row / rows;
    const sy1 = height * (row + 1) / rows;
    for (let column = 0; column < columns; column += 1) {
      const sx0 = width * column / columns;
      const sx1 = width * (column + 1) / columns;
      const a = { x: sx0, y: sy0 }, b = { x: sx1, y: sy0 }, c = { x: sx1, y: sy1 }, d = { x: sx0, y: sy1 };
      const pa = project(a.x, a.y), pb = project(b.x, b.y), pc = project(c.x, c.y), pd = project(d.x, d.y);
      drawTriangle([a, b, c], [pa, pb, pc]);
      drawTriangle([a, c, d], [pa, pc, pd]);
    }
  }
  ctx.restore();
}

function renderFrame(ctx: CanvasRenderingContext2D, frame: number, totalFrames: number, sceneIndex: number, beats: AnimationBeat[], keyframes: RigKeyframe[], showMotionPaths: boolean, editorActor?: CharacterId, directManipulation = false, showCollisions = false, footLocks?: FootLocks, onionSkin = false, showCombatZones = false, selectedBeatId?: string | null, smearFrames = true, characterProportions?: CharacterProportionSet, cameraKeyframes?: CameraKeyframe[], environment?: SceneEnvironment, environmentProps?: EnvironmentProp[]) {
  const camera = evaluateCamera(cameraKeyframes, frame);
  if (Math.abs(camera.yaw) < 0.01 && Math.abs(camera.pitch) < 0.01) {
    renderFrameFlat(ctx, frame, totalFrames, sceneIndex, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, footLocks, onionSkin, showCombatZones, selectedBeatId, smearFrames, characterProportions, cameraKeyframes, environment, environmentProps);
    return;
  }
  const targetCanvas = ctx.canvas as HTMLCanvasElement;
  let surface = perspectiveSurfaces.get(targetCanvas);
  if (!surface || surface.width !== targetCanvas.width || surface.height !== targetCanvas.height) {
    surface = document.createElement("canvas");
    surface.width = targetCanvas.width;
    surface.height = targetCanvas.height;
    perspectiveSurfaces.set(targetCanvas, surface);
  }
  const surfaceContext = surface.getContext("2d");
  if (!surfaceContext) throw new Error("Unable to create the perspective camera surface.");
  const currentTransform = ctx.getTransform();
  surfaceContext.setTransform(currentTransform.a, currentTransform.b, currentTransform.c, currentTransform.d, currentTransform.e, currentTransform.f);
  renderFrameFlat(surfaceContext, frame, totalFrames, sceneIndex, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, footLocks, onionSkin, showCombatZones, selectedBeatId, smearFrames, characterProportions, cameraKeyframes, environment, environmentProps);
  const scaleX = targetCanvas.width / CANVAS_WIDTH;
  const scaleY = targetCanvas.height / CANVAS_HEIGHT;
  warpPerspective(ctx, surface, camera, scaleX, scaleY);
}

/** Draw a clean deterministic export frame without editor overlays or React state. */
export function renderAnimationFrameToCanvas(
  canvas: HTMLCanvasElement,
  frame: number,
  totalFrames: number,
  sceneIndex: number,
  beats: AnimationBeat[],
  keyframes: RigKeyframe[],
  characterProportions?: CharacterProportionSet,
  cameraKeyframes?: CameraKeyframe[],
  environment?: SceneEnvironment,
  environmentProps?: EnvironmentProp[]
): void {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create a 2D canvas context for export.");
  renderFrame(context, frame, totalFrames, sceneIndex, beats, keyframes, false, undefined, false, false, undefined, false, false, undefined, true, characterProportions, cameraKeyframes, environment, environmentProps);
}

interface DragState { pointerId: number; actor: CharacterId; handle: RigHandleId }

export function AnimationPreview({
  frame, totalFrames, sceneIndex, canvasRef, beats, keyframes, showMotionPaths = false,
  editorActor, directManipulation = false, showCollisions = false, footLocks,
  onionSkin = false, showCombatZones = false, selectedBeatId, smearFrames = true, characterProportions,
  cameraKeyframes, environment, environmentProps,
  onEditStart, onPoseChange, onEditEnd
}: AnimationPreviewProps) {
  const internalRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    const canvas = canvasRef?.current ?? internalRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    renderFrame(context, frame, totalFrames, sceneIndex, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, footLocks, onionSkin, showCombatZones, selectedBeatId, smearFrames, characterProportions, cameraKeyframes, environment, environmentProps);
  }, [frame, totalFrames, sceneIndex, canvasRef, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, showCombatZones, selectedBeatId, onionSkin, smearFrames, characterProportions, cameraKeyframes, environment, environmentProps, footLocks]);

  const toCanvasPoint = (event: ReactPointerEvent<HTMLCanvasElement>): Vec2 => {
    const rect = event.currentTarget.getBoundingClientRect();
    const screen = { x: ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH, y: ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT };
    return cameraScreenToWorld(screen, evaluateCamera(cameraKeyframes, frame), frame);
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
