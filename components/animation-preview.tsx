"use client";

import { useEffect, useRef } from "react";
import type { MutableRefObject, PointerEvent as ReactPointerEvent } from "react";
import type { AnimationBeat, CharacterId, CharacterProportionSet, CharacterLookSet, CharacterStyleKeyframe, FootLocks, RigHandleId, RigKeyframe, RigPose, VfxCue, VectorDrawingCel } from "@/lib/types";
import { resolveDrawingStrokesAtFrame } from "@/lib/drawing-cel";
import { drawRasterLayersAtFrame, preloadDrawingRasterCels } from "@/lib/drawing-raster";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { mapOutputFrameToSourceFrame } from "@/lib/fight-choreography";
import { CANVAS_HEIGHT, CANVAS_WIDTH, FLOOR_Y, evaluateRigPose } from "@/lib/rig-engine";
import { detectRigCollisions, getRigGeometry, moveRigHandle, nearestRigHandle, normalizeCharacterProportions, type Vec2 } from "@/lib/rig-geometry";
import { buildCombatVolumes, detectCombatContact } from "@/lib/combat-engine";
import { createRigidBodyTimelineSimulator, getPropActionDirection, isPropConstructedAtFrame, type RigidBody2D, type RigidBodyImpulseEvent, type ResolvedRigidBody2D, type RigidBodyJoint2D } from "@/lib/environment-motion";
import { deriveCombatImpactReactionPose, deriveSecondaryMotionPose, getImpactEnvelope, samplePoseDynamics } from "@/lib/animation-dynamics";
import { classifyCombatStyle, classifyMotionFamily } from "@/lib/motion-engine";
import { applyCameraTransform, cameraScreenToWorld, evaluateCamera, projectStagePoint, type CameraKeyframe } from "@/lib/camera";
import type { EnvironmentJoint, EnvironmentProp, SceneEnvironment } from "@/lib/types";
import { DEFAULT_CHARACTER_LOOKS, evaluateCharacterStyle, normalizeCharacterLook } from "@/lib/character-design";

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
  silhouetteMode?: boolean;
  selectedBeatId?: string | null;
  onionSkin?: boolean;
  smearFrames?: boolean;
  characterProportions?: CharacterProportionSet;
  cameraKeyframes?: CameraKeyframe[];
  environment?: SceneEnvironment;
  environmentProps?: EnvironmentProp[];
  environmentJoints?: EnvironmentJoint[];
  drawingCels?: VectorDrawingCel[];
  characterLooks?: CharacterLookSet;
  characterStyleKeyframes?: CharacterStyleKeyframe[];
  footLocks?: FootLocks;
  onEditStart?: () => void;
  onPoseChange?: (actor: CharacterId, pose: RigPose, footLocks?: FootLocks) => void;
  onEditEnd?: () => void;
}

type Point = { x: number; y: number };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const environmentPhysicsCache = new WeakMap<EnvironmentProp[], { signature: string; getFrame: (frame: number) => ResolvedRigidBody2D[] }>();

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

function drawJoint(ctx: CanvasRenderingContext2D, point: Point, radius: number, fill: string, accent?: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (accent) {
    // Joint caps should visually merge into the limb shells. A thin, restrained
    // rim avoids the old robotic "bright ring at every hinge" appearance.
    ctx.lineWidth = Math.max(0.8, radius * 0.1);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.42;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 2;
    ctx.stroke();
  }
  ctx.restore();
}

/** Organic, tapered limb form: fuller at the joint and slightly narrower at the extremity. */
function drawTaperedBone(
  ctx: CanvasRenderingContext2D,
  a: Point,
  b: Point,
  startWidth: number,
  endWidth: number,
  fill: string,
  accent: string,
  bend = 0
) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.max(0.001, Math.hypot(dx, dy));
  const nx = -dy / length;
  const ny = dx / length;
  const middle = { x: (a.x + b.x) / 2 + nx * bend, y: (a.y + b.y) / 2 + ny * bend };
  const start = Math.max(1.5, startWidth);
  const end = Math.max(1.2, endWidth);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(a.x + nx * start * 0.52, a.y + ny * start * 0.52);
  ctx.quadraticCurveTo(middle.x + nx * (start + end) * 0.24, middle.y + ny * (start + end) * 0.24, b.x + nx * end * 0.5, b.y + ny * end * 0.5);
  ctx.quadraticCurveTo(b.x + nx * end * 0.08, b.y + ny * end * 0.08, b.x - nx * end * 0.5, b.y - ny * end * 0.5);
  ctx.quadraticCurveTo(middle.x - nx * (start + end) * 0.24, middle.y - ny * (start + end) * 0.24, a.x - nx * start * 0.52, a.y - ny * start * 0.52);
  ctx.quadraticCurveTo(a.x - nx * start * 0.08, a.y - ny * start * 0.08, a.x + nx * start * 0.52, a.y + ny * start * 0.52);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  // A continuous accent contour keeps the limb readable against dark scenes.
  // The body stays dark, while the controlled edge glow defines the silhouette.
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.78;
  ctx.lineWidth = Math.max(1.35, Math.min(start, end) * 0.24);
  ctx.lineJoin = "round";
  ctx.shadowColor = accent;
  ctx.shadowBlur = 6;
  ctx.stroke();
  ctx.shadowBlur = 0;
  // A restrained inner highlight rounds the form without turning it into a neon tube.
  ctx.beginPath();
  ctx.moveTo(a.x + nx * start * 0.08, a.y + ny * start * 0.08);
  ctx.quadraticCurveTo(middle.x + nx * (start + end) * 0.04, middle.y + ny * (start + end) * 0.04, b.x + nx * end * 0.08, b.y + ny * end * 0.08);
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.24;
  ctx.lineWidth = Math.max(0.8, Math.min(start, end) * 0.12);
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();
}


function drawTorsoForm(
  ctx: CanvasRenderingContext2D,
  hip: Point,
  leftShoulder: Point,
  rightShoulder: Point,
  width: number,
  style: "fluid" | "classic" | "heavy",
  fill: string,
  accent: string,
  silhouetteMode: boolean,
  torsoBend = 0
) {
  const axisX = rightShoulder.x - leftShoulder.x;
  const axisY = rightShoulder.y - leftShoulder.y;
  const axisLength = Math.max(0.001, Math.hypot(axisX, axisY));
  const nx = axisX / axisLength;
  const ny = axisY / axisLength;
  const shoulderHalf = axisLength * 0.5;
  const hipHalf = shoulderHalf * (style === "heavy" ? 0.78 : style === "fluid" ? 0.62 : 0.7);
  const leftHip = { x: hip.x - nx * hipHalf, y: hip.y - ny * hipHalf };
  const rightHip = { x: hip.x + nx * hipHalf, y: hip.y + ny * hipHalf };
  const shoulderInset = style === "heavy" ? 0.08 : style === "fluid" ? 0.16 : 0.12;
  const leftTop = { x: leftShoulder.x + nx * axisLength * shoulderInset, y: leftShoulder.y + ny * axisLength * shoulderInset };
  const rightTop = { x: rightShoulder.x - nx * axisLength * shoulderInset, y: rightShoulder.y - ny * axisLength * shoulderInset };
  const belly = style === "fluid" ? width * 0.12 : style === "heavy" ? -width * 0.02 : width * 0.05;
  const contourPush = clamp(torsoBend, -32, 32) * Math.PI / 180;
  const bend = Math.max(-14, Math.min(14, Math.tan(contourPush) * axisLength * 0.42));
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(leftTop.x, leftTop.y);
  ctx.bezierCurveTo(leftTop.x - width * 0.48 + bend * 0.45, leftTop.y + 18, leftHip.x - width * 0.7 + bend, leftHip.y - 18, leftHip.x, leftHip.y);
  ctx.quadraticCurveTo(hip.x, hip.y + width * 0.08, rightHip.x, rightHip.y);
  ctx.bezierCurveTo(rightHip.x + width * 0.7 + bend, rightHip.y - 18, rightTop.x + width * 0.48 + bend * 0.45, rightTop.y + 18, rightTop.x, rightTop.y);
  ctx.quadraticCurveTo(hip.x + belly, (leftTop.y + rightTop.y) * 0.5, leftTop.x, leftTop.y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.globalAlpha = silhouetteMode ? 1 : 0.78;
  ctx.lineWidth = style === "heavy" ? 2.6 : 2.1;
  ctx.shadowColor = accent;
  ctx.shadowBlur = silhouetteMode ? 0 : 9;
  ctx.stroke();
  ctx.shadowBlur = 0;
  if (!silhouetteMode) {
    ctx.beginPath();
    ctx.moveTo(hip.x, hip.y - 4);
    ctx.quadraticCurveTo(hip.x + nx * 2, (hip.y + leftTop.y) * 0.5, hip.x + nx * 1.5, (hip.y + leftTop.y) * 0.5 - 5);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = Math.max(1, width * 0.07);
    ctx.lineCap = "round";
    ctx.stroke();
  }
  ctx.restore();
}

function drawHeadShell(
  ctx: CanvasRenderingContext2D,
  head: Point,
  pose: RigPose,
  style: "fluid" | "classic" | "heavy",
  radius: number,
  fill: string,
  accent: string,
  silhouetteMode: boolean
) {
  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.rotate((pose.rootRotation + (pose.spineRotation ?? 0) + pose.torsoRotation + (pose.neckRotation ?? 0) + pose.headRotation) * Math.PI / 180);
  ctx.scale((pose.deformX ?? 1) * (pose.headDeformX ?? 1), (pose.deformY ?? 1) * (pose.headDeformY ?? 1));
  ctx.beginPath();
  if (style === "classic") {
    ctx.ellipse(0, 0, radius, radius * 0.96, 0, 0, Math.PI * 2);
  } else if (style === "heavy") {
    ctx.moveTo(-radius * 0.84, -radius * 0.54);
    ctx.quadraticCurveTo(-radius * 0.95, -radius * 1.08, 0, -radius);
    ctx.quadraticCurveTo(radius * 1.05, -radius * 0.96, radius * 0.9, -radius * 0.25);
    ctx.quadraticCurveTo(radius * 0.84, radius * 0.8, radius * 0.28, radius * 0.96);
    ctx.quadraticCurveTo(-radius * 0.62, radius * 1.02, -radius * 0.84, -radius * 0.54);
    ctx.closePath();
  } else {
    // Fluid heads use a near-oval contour with subtly asymmetric cheeks. This
    // reads as a clean animated stick-figure head instead of a pointed helmet.
    ctx.moveTo(-radius * 0.82, -radius * 0.16);
    ctx.bezierCurveTo(-radius * 0.94, -radius * 0.62, -radius * 0.5, -radius, 0, -radius);
    ctx.bezierCurveTo(radius * 0.58, -radius, radius * 0.96, -radius * 0.62, radius * 0.9, -radius * 0.08);
    ctx.bezierCurveTo(radius * 0.98, radius * 0.52, radius * 0.48, radius, 0, radius * 0.98);
    ctx.bezierCurveTo(-radius * 0.58, radius * 0.98, -radius * 0.98, radius * 0.48, -radius * 0.82, -radius * 0.16);
    ctx.closePath();
  }
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = style === "heavy" ? 2.8 : 2.2;
  ctx.shadowColor = accent;
  ctx.shadowBlur = silhouetteMode ? 0 : 12;
  ctx.stroke();
  ctx.restore();
}

function drawCharacter(ctx: CanvasRenderingContext2D, pose: RigPose, actor: CharacterId, proportions?: CharacterProportionSet[CharacterId], lookInput?: CharacterLookSet[CharacterId], silhouetteMode = false) {
  const vector = actor === "vector";
  const look = normalizeCharacterLook(lookInput ?? DEFAULT_CHARACTER_LOOKS[actor], actor);
  const accent = silhouetteMode ? "#05070B" : look.accentColor;
  // Resolve newly-added proportion channels even for old or partially saved projects.
  // Renderer dimensions and IK geometry must use the same normalized values.
  const dimensions = normalizeCharacterProportions(proportions, actor);
  const points = getRigGeometry(pose, actor, dimensions);
  const { hip, shoulder, neck, leftShoulder, rightShoulder, head, leftElbow, leftHand, rightElbow, rightHand, leftKnee, leftFoot, rightKnee, rightFoot } = points;
  const bodyStyle = look.bodyStyle ?? (vector ? "fluid" : "heavy");
  const styleWidth = bodyStyle === "heavy" ? 1.16 : bodyStyle === "classic" ? 1 : 0.9;
  const limb = (vector ? 8 : 9) * dimensions.limbScale * styleWidth;
  const torsoTop = (vector ? 10 : 12) * dimensions.limbScale * dimensions.torsoScale * styleWidth;
  const headRadius = (vector ? 20 : 22) * dimensions.headScale;
  const handScale = dimensions.handScale ?? 1;
  const footScale = dimensions.footScale ?? 1;
  const dark = "#080B11";
  const airborne = Math.max(0, FLOOR_Y - pose.rootY);

  ctx.save();
  ctx.globalAlpha = 0.16 * (1 - Math.min(0.65, airborne / 180));
  ctx.fillStyle = "#0B1320";
  ctx.beginPath();
  ctx.ellipse(pose.rootX, FLOOR_Y + 8, 43 - airborne * 0.12, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Far side anatomy is drawn first so the torso and near side overlap cleanly.
  const leftLegArc = clamp(pose.leftLegCurve ?? 0, -24, 24);
  const rightLegArc = clamp(pose.rightLegCurve ?? 0, -24, 24);
  const leftArmArc = clamp(pose.leftArmCurve ?? 0, -24, 24);
  const rightArmArc = clamp(pose.rightArmCurve ?? 0, -24, 24);
  drawTaperedBone(ctx, hip, leftKnee, limb * 1.16, limb * 0.94, dark, accent, -1.5 + leftLegArc * 0.62);
  drawTaperedBone(ctx, leftKnee, leftFoot, limb * 0.96, limb * 0.74, dark, accent, 1 + leftLegArc * 0.38);
  drawTaperedBone(ctx, leftFoot, points.leftToe, limb * 0.62, limb * 0.42, dark, accent, 0);
  drawTaperedBone(ctx, leftShoulder, leftElbow, limb * 1.08, limb * 0.82, dark, accent, -1.4 + leftArmArc * 0.62);
  drawTaperedBone(ctx, leftElbow, leftHand, limb * 0.84, limb * 0.66, dark, accent, 0.8 + leftArmArc * 0.38);

  // A shaped torso connects the shoulder girdle and pelvis instead of reading as one straight line.
  drawTorsoForm(ctx, hip, leftShoulder, rightShoulder, torsoTop, bodyStyle, dark, accent, silhouetteMode, pose.torsoBend ?? 0);
  drawTaperedBone(ctx, shoulder, neck, torsoTop * 0.52, torsoTop * 0.3, dark, accent, 0);
  // The head center sits 42 px above the neck pivot. Draw the cervical segment
  // before the head shell so the lower part is naturally occluded by the skull;
  // without this connector the rendered head visibly floats above the torso.
  drawTaperedBone(ctx, neck, head, Math.max(2.8, torsoTop * 0.34), Math.max(2.6, torsoTop * 0.38), dark, accent, 0);

  drawTaperedBone(ctx, rightShoulder, rightElbow, limb * 1.12, limb * 0.84, dark, accent, 1.3 + rightArmArc * 0.62);
  drawTaperedBone(ctx, rightElbow, rightHand, limb * 0.86, limb * 0.64, dark, accent, -0.7 + rightArmArc * 0.38);
  drawTaperedBone(ctx, hip, rightKnee, limb * 1.18, limb * 0.94, dark, accent, 1.5 + rightLegArc * 0.62);
  drawTaperedBone(ctx, rightKnee, rightFoot, limb * 0.98, limb * 0.74, dark, accent, -0.8 + rightLegArc * 0.38);
  drawTaperedBone(ctx, rightFoot, points.rightToe, limb * 0.64, limb * 0.42, dark, accent, 0);

  // Rounded joints create clean intersections and make the body read as one rig.
  for (const point of [hip, shoulder, leftShoulder, rightShoulder]) drawJoint(ctx, point, torsoTop * 0.43, dark, accent);
  for (const point of [leftElbow, rightElbow, leftKnee, rightKnee]) drawJoint(ctx, point, limb * 0.48, dark, accent);
  drawJoint(ctx, leftHand, limb * 0.56 * handScale, dark, accent);
  drawJoint(ctx, rightHand, limb * 0.56 * handScale, dark, accent);
  drawJoint(ctx, leftFoot, limb * 0.55 * footScale, dark, accent);
  drawJoint(ctx, rightFoot, limb * 0.55 * footScale, dark, accent);

  drawHeadShell(ctx, head, pose, bodyStyle, headRadius, dark, accent, silhouetteMode);

  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = silhouetteMode ? 0 : 17;
  ctx.fillStyle = accent;
  if (vector) {
    ctx.beginPath();
    ctx.moveTo(shoulder.x, shoulder.y + 12);
    ctx.lineTo(shoulder.x - 8.5, shoulder.y + 24);
    ctx.lineTo(shoulder.x, shoulder.y + 36);
    ctx.lineTo(shoulder.x + 8.5, shoulder.y + 24);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(shoulder.x, shoulder.y + 25, 7.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  drawDesignedHand(ctx, leftElbow, leftHand, silhouetteMode ? "fist" : look.handStyle, accent, (pose.leftWristRotation ?? 0), handScale, pose.leftHandSplay ?? 0.5);
  drawDesignedHand(ctx, rightElbow, rightHand, silhouetteMode ? "fist" : look.handStyle, accent, (pose.rightWristRotation ?? 0), handScale, pose.rightHandSplay ?? 0.5);
  drawDesignedFoot(ctx, leftFoot, points.leftToe, 0, accent, footScale, silhouetteMode);
  drawDesignedFoot(ctx, rightFoot, points.rightToe, 0, accent, footScale, silhouetteMode);
  drawCharacterFace(ctx, head, pose, silhouetteMode ? "none" : look.faceStyle, accent, headRadius);
}

function drawDesignedHand(ctx: CanvasRenderingContext2D, elbow: Point, hand: Point, style: string, accent: string, wristRotation = 0, scale = 1, fingerSplay = 0.5) {
  const dx = hand.x - elbow.x; const dy = hand.y - elbow.y;
  const angle = Math.atan2(dy, dx) + wristRotation * Math.PI / 180;
  ctx.save(); ctx.translate(hand.x, hand.y); ctx.rotate(angle); ctx.scale(scale, scale); ctx.strokeStyle = accent; ctx.fillStyle = "#080B11";
  ctx.lineWidth = 2.8; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.shadowColor = accent; ctx.shadowBlur = 7;
  if (style === "energy") {
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, Math.PI * 2); ctx.fillStyle = accent; ctx.fill();
  } else if (style === "open") {
    const spread = clamp(fingerSplay, 0, 1);
    const gap = 2.6 + spread * 2.2;
    ctx.beginPath(); ctx.ellipse(1, 0, 6, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    for (let index = -1; index <= 2; index += 1) {
      const x = index * gap;
      const reach = 8.5 + (1 - Math.abs(index - 0.5) / 2) * 3.5;
      const fan = (index - 0.3) * (0.8 + spread * 2.2);
      ctx.beginPath(); ctx.moveTo(x, -4); ctx.quadraticCurveTo(x + fan * 0.35, -7, x + fan, -4 - reach); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(-4, 1); ctx.lineTo(-10, -4); ctx.stroke();
  } else if (style === "blade") {
    ctx.beginPath(); ctx.moveTo(-5, -5); ctx.lineTo(5, -4); ctx.lineTo(13, 0); ctx.lineTo(5, 5); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(12, 0); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-3, -4); ctx.lineTo(3, -4); ctx.stroke();
  }
  ctx.restore();
}

function drawDesignedFoot(ctx: CanvasRenderingContext2D, ankle: Point, toe: Point, rotation: number, accent: string, scale: number, silhouetteMode: boolean) {
  const dx = toe.x - ankle.x;
  const dy = toe.y - ankle.y;
  const angle = Math.atan2(dy, dx) + rotation * Math.PI / 180;
  ctx.save();
  ctx.translate(ankle.x, ankle.y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#080B11";
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.2;
  ctx.shadowColor = accent;
  ctx.shadowBlur = silhouetteMode ? 0 : 6;
  ctx.beginPath();
  ctx.moveTo(-3, -4);
  ctx.quadraticCurveTo(8, -6, 17, -2);
  ctx.quadraticCurveTo(20, 2, 15, 4);
  ctx.lineTo(0, 5);
  ctx.quadraticCurveTo(-5, 3, -3, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawCharacterFace(ctx: CanvasRenderingContext2D, head: Point, pose: RigPose, style: string, accent: string, radius: number) {
  if (style === "none") return;
  const facing = pose.facing === -1 ? -1 : 1;
  ctx.save(); ctx.translate(head.x, head.y); ctx.rotate((pose.rootRotation + (pose.spineRotation ?? 0) + pose.torsoRotation + (pose.neckRotation ?? 0) + pose.headRotation) * Math.PI / 180); ctx.scale(facing * (pose.headDeformX ?? 1), pose.headDeformY ?? 1);
  ctx.shadowColor = accent; ctx.shadowBlur = 5; ctx.strokeStyle = accent; ctx.fillStyle = accent; ctx.lineWidth = 2.4; ctx.lineCap = "round";
  if (style === "visor") {
    ctx.fillStyle = "rgba(7,12,22,.95)"; ctx.fillRect(1, -5, radius * 0.72, 9); ctx.strokeRect(1, -5, radius * 0.72, 9);
    ctx.fillStyle = accent; ctx.fillRect(5, -2, radius * 0.48, 2);
  } else if (style === "eyes") {
    ctx.beginPath(); ctx.arc(5, -4, 2, 0, Math.PI * 2); ctx.arc(13, -4, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(6, 6); ctx.lineTo(13, 6); ctx.stroke();
  } else if (style === "angry") {
    ctx.beginPath(); ctx.moveTo(3, -8); ctx.lineTo(8, -5); ctx.moveTo(13, -8); ctx.lineTo(18, -5); ctx.stroke();
    ctx.beginPath(); ctx.arc(8, -3, 1.8, 0, Math.PI * 2); ctx.arc(16, -3, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7, 7); ctx.lineTo(16, 5); ctx.stroke();
  }
  ctx.restore();
}

type DrawingActorLayers = { raster: HTMLCanvasElement; vector: HTMLCanvasElement };
const drawingOverlayCache = new WeakMap<HTMLCanvasElement, Record<CharacterId, DrawingActorLayers>>();

function drawVectorDrawingCels(ctx: CanvasRenderingContext2D, drawingCels: VectorDrawingCel[] | undefined, frame: number) {
  if (!drawingCels?.length) return;
  let overlays = drawingOverlayCache.get(ctx.canvas);
  if (!overlays) {
    const createLayer = () => {
      const canvas = document.createElement("canvas");
      canvas.width = CANVAS_WIDTH;
      canvas.height = CANVAS_HEIGHT;
      return canvas;
    };
    overlays = {
      vector: { raster: createLayer(), vector: createLayer() },
      raze: { raster: createLayer(), vector: createLayer() }
    };
    drawingOverlayCache.set(ctx.canvas, overlays);
  }

  // Each actor has separate raster and vector surfaces. A vector eraser only
  // cuts vector ink for its own actor; it cannot erase the actor's raster cel,
  // the guide layer, or the other fighter's drawing.
  for (const actor of ["vector", "raze"] as const) {
    const actorLayers = overlays[actor];
    const raster = actorLayers.raster.getContext("2d");
    const vector = actorLayers.vector.getContext("2d");
    if (!raster || !vector) continue;
    raster.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    vector.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    drawRasterLayersAtFrame(raster, drawingCels, actor, frame, CANVAS_WIDTH, CANVAS_HEIGHT);
    const strokes = resolveDrawingStrokesAtFrame(drawingCels, actor, frame);
    for (const stroke of strokes) {
      if (stroke.points.length < 2) continue;
      vector.save();
      vector.globalCompositeOperation = stroke.tool === "eraser" ? "destination-out" : "source-over";
      vector.strokeStyle = stroke.color;
      vector.lineWidth = stroke.size;
      vector.lineCap = "round";
      vector.lineJoin = "round";
      if (stroke.points.some((point) => point.pressure !== undefined)) {
        for (let index = 1; index < stroke.points.length; index += 1) {
          const from = stroke.points[index - 1];
          const to = stroke.points[index];
          const pressure = Math.max(0.08, Math.min(1, ((from.pressure ?? 0.5) + (to.pressure ?? 0.5)) / 2));
          vector.lineWidth = stroke.size * pressure;
          vector.beginPath();
          vector.moveTo(from.x, from.y);
          vector.lineTo(to.x, to.y);
          vector.stroke();
        }
      } else {
        vector.beginPath();
        vector.moveTo(stroke.points[0].x, stroke.points[0].y);
        for (let index = 1; index < stroke.points.length; index += 1) vector.lineTo(stroke.points[index].x, stroke.points[index].y);
        vector.stroke();
      }
      vector.restore();
    }
    ctx.drawImage(actorLayers.raster, 0, 0);
    ctx.drawImage(actorLayers.vector, 0, 0);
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
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const pairs: Array<[Point, Point, number]> = [
    [previous.leftHand, current.leftHand, 12], [previous.rightHand, current.rightHand, 12],
    [previous.leftFoot, current.leftFoot, 15], [previous.rightFoot, current.rightFoot, 15],
    [previous.leftElbow, current.leftElbow, 8], [previous.rightElbow, current.rightElbow, 8],
    [previous.head, current.head, 10]
  ];
  for (const [a, b, baseWidth] of pairs) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const distance = Math.hypot(dx, dy);
    // Smear is an accent for fast movement, not a permanent outline on every limb.
    if (!Number.isFinite(distance) || distance < 8) continue;
    const alpha = Math.min(0.28, 0.08 + (distance - 8) / 150);
    const thickness = Math.max(3, Math.min(baseWidth, distance * 0.34));
    const nx = -dy / distance * thickness;
    const ny = dx / distance * thickness;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(a.x + nx, a.y + ny);
    ctx.lineTo(b.x + nx * 0.16, b.y + ny * 0.16);
    ctx.lineTo(b.x - nx * 0.16, b.y - ny * 0.16);
    ctx.lineTo(a.x - nx, a.y - ny);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = alpha * 0.65;
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = Math.max(1, thickness * 0.12);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawImpactFrame(ctx: CanvasRenderingContext2D, x: number, y: number, power: number, color: string, envelope: number) {
  if (envelope <= 0) return;
  const strength = Math.max(1, Math.min(5, power));
  const radius = 10 + strength * 7 + envelope * 8;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.12 + envelope * 0.58;
  const flash = ctx.createRadialGradient(x, y, 1, x, y, radius * 1.9);
  flash.addColorStop(0, "rgba(255,255,255,.92)");
  flash.addColorStop(0.35, color);
  flash.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = flash;
  ctx.beginPath();
  ctx.arc(x, y, radius * 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = envelope * 0.88;
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 2 + strength * 0.7;
  for (let index = 0; index < 12; index += 1) {
    const angle = index * Math.PI / 6 + 0.08;
    const inner = radius * (0.55 + (index % 3) * 0.08);
    const outer = radius + 9 + (index % 4) * 5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
    ctx.lineTo(x + Math.cos(angle) * outer, y + Math.sin(angle) * outer);
    ctx.stroke();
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
  } else if (kind === "training-arena") {
    // Purpose-built cinematic sparring hall instead of the old white debug grid.
    gradient.addColorStop(0, "#071321");
    gradient.addColorStop(0.58, "#14263A");
    gradient.addColorStop(1, "#1B2937");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const centerGlow = ctx.createRadialGradient(480, 265, 24, 480, 265, 430);
    centerGlow.addColorStop(0, "rgba(73,160,190,.18)");
    centerGlow.addColorStop(0.5, "rgba(38,87,118,.08)");
    centerGlow.addColorStop(1, "rgba(5,12,22,0)");
    ctx.fillStyle = centerGlow;
    ctx.fillRect(0, 0, CANVAS_WIDTH, FLOOR_Y);

    // Distant arena architecture and light boxes create a readable sense of scale.
    ctx.fillStyle = "rgba(3,9,17,.58)";
    ctx.fillRect(0, 70, CANVAS_WIDTH, 270);
    for (let index = 0; index < 9; index += 1) {
      const x = 28 + index * 113;
      const width = index % 3 === 0 ? 70 : 42;
      const height = 118 + ((index * 37 + sceneIndex * 13) % 92);
      ctx.fillStyle = index % 2 ? "rgba(25,48,69,.9)" : "rgba(18,38,57,.94)";
      ctx.fillRect(x, 340 - height, width, height);
      ctx.fillStyle = index % 2 ? "rgba(77,197,226,.16)" : "rgba(255,111,84,.13)";
      ctx.fillRect(x + 7, 340 - height + 12, width - 14, 3);
      for (let row = 0; row < 3; row += 1) {
        ctx.fillStyle = "rgba(139,177,205,.09)";
        ctx.fillRect(x + 8, 340 - height + 27 + row * 19, width - 16, 2);
      }
    }

    // Overhead trusses and broad spotlights, kept soft so the fighters remain dominant.
    ctx.strokeStyle = "rgba(126,163,190,.16)";
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(0, 54); ctx.lineTo(CANVAS_WIDTH, 54); ctx.stroke();
    ctx.lineWidth = 2;
    for (let index = 0; index <= 8; index += 1) {
      const x = index * 120;
      ctx.beginPath(); ctx.moveTo(x, 52); ctx.lineTo(x + 54, 88); ctx.lineTo(x + 108, 52); ctx.stroke();
    }
    for (const spotlight of [{ x: 246, color: "rgba(61,205,235,.11)" }, { x: 714, color: "rgba(255,111,84,.10)" }]) {
      const beam = ctx.createLinearGradient(spotlight.x, 70, spotlight.x + (spotlight.x < 480 ? 105 : -105), FLOOR_Y);
      beam.addColorStop(0, spotlight.color); beam.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(spotlight.x - 16, 70); ctx.lineTo(spotlight.x + 16, 70);
      ctx.lineTo(spotlight.x + (spotlight.x < 480 ? 135 : -135), FLOOR_Y); ctx.lineTo(spotlight.x + (spotlight.x < 480 ? -135 : 135), FLOOR_Y);
      ctx.closePath(); ctx.fill();
    }

    // Dark raised platform with perspective seams and character-colour edge lights.
    const floor = ctx.createLinearGradient(0, FLOOR_Y, 0, CANVAS_HEIGHT);
    floor.addColorStop(0, "#1b2b3a"); floor.addColorStop(1, "#070d15");
    ctx.fillStyle = floor;
    ctx.fillRect(0, FLOOR_Y, CANVAS_WIDTH, CANVAS_HEIGHT - FLOOR_Y);
    ctx.fillStyle = "rgba(141,183,211,.46)";
    ctx.fillRect(0, FLOOR_Y, CANVAS_WIDTH, 2);
    ctx.strokeStyle = "rgba(113,153,180,.13)";
    ctx.lineWidth = 1;
    for (let index = -6; index <= 6; index += 1) {
      ctx.beginPath(); ctx.moveTo(480 + index * 10, FLOOR_Y + 2); ctx.lineTo(480 + index * 90, CANVAS_HEIGHT); ctx.stroke();
    }
    for (let y = 438; y < CANVAS_HEIGHT; y += 24) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(CANVAS_WIDTH, y); ctx.stroke();
    }
    const cyanEdge = ctx.createLinearGradient(0, 0, 280, 0);
    cyanEdge.addColorStop(0, "rgba(61,215,248,.78)"); cyanEdge.addColorStop(1, "rgba(61,215,248,0)");
    ctx.fillStyle = cyanEdge; ctx.fillRect(0, FLOOR_Y, 310, 3);
    const redEdge = ctx.createLinearGradient(CANVAS_WIDTH, 0, CANVAS_WIDTH - 280, 0);
    redEdge.addColorStop(0, "rgba(255,116,84,.72)"); redEdge.addColorStop(1, "rgba(255,116,84,0)");
    ctx.fillStyle = redEdge; ctx.fillRect(650, FLOOR_Y, 310, 3);

    // Sparse dust motes move slowly through the light cones.
    ctx.save();
    for (let index = 0; index < 28; index += 1) {
      const x = (index * 149 + frame * (index % 2 ? 0.12 : -0.08) + 9600) % CANVAS_WIDTH;
      const y = 104 + ((index * 67 + sceneIndex * 23) % 270);
      ctx.globalAlpha = 0.1 + (index % 4) * 0.035;
      ctx.fillStyle = index % 2 ? "#67d7ef" : "#ff9677";
      ctx.fillRect(x, y, index % 7 === 0 ? 2.5 : 1.4, index % 7 === 0 ? 2.5 : 1.4);
    }
    ctx.restore();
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

function drawPropShape(ctx: CanvasRenderingContext2D, prop: EnvironmentProp, frame: number, broken: boolean, reveal: number, offsetX = 0, actionAge = 0, rotation = 0) {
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
  ctx.save();
  if (Number.isFinite(rotation) && Math.abs(rotation) > 0.0001) { ctx.translate(x + w / 2, y + h / 2); ctx.rotate(rotation); ctx.translate(-(x + w / 2), -(y + h / 2)); }
  ctx.globalAlpha = reveal;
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

function drawEnvironmentProps(ctx: CanvasRenderingContext2D, props: EnvironmentProp[] | undefined, beats: AnimationBeat[], activeBeat: AnimationBeat | undefined, frame: number, keyframes: RigKeyframe[], characterProportions?: CharacterProportionSet, environmentJoints?: RigidBodyJoint2D[]) {
  if (!props?.length) return;
  type PropDrawOperation = {
    prop: EnvironmentProp;
    actionAge: number;
    broken: boolean;
    reveal: number;
    opacity: number;
    rotation: number;
    action: string;
    triggered: boolean;
    live: boolean;
  };
  const solidTypes = new Set<EnvironmentProp["type"]>(["block", "crate", "platform", "panel", "window", "data-cube"]);
  const massByType: Record<EnvironmentProp["type"], number> = {
    block: 3.5, crate: 1.4, platform: 0, panel: 2.2, window: 1.1, portal: 0,
    button: 0, "data-cube": 1.8, cursor: 0, selection: 0, timeline: 0, brush: 0, eraser: 0
  };
  const operations: PropDrawOperation[] = [];
  const firstLifecycleAction = (propId: string) => beats
    .filter((beat) => beat.environmentTargetId === propId && (beat.environmentAction === "build" || beat.environmentAction === "break" || beat.environmentAction === "fracture"))
    .slice()
    .sort((a, b) => {
      const frameA = a.startFrame + Math.round((a.endFrame - a.startFrame) * (a.contactRatio ?? 0.68));
      const frameB = b.startFrame + Math.round((b.endFrame - b.startFrame) * (b.contactRatio ?? 0.68));
      return frameA - frameB;
    })[0];
  const physicsBodies: RigidBody2D[] = props.filter((prop) => solidTypes.has(prop.type)).map((prop) => ({
    id: prop.id, x: prop.x, y: prop.y, width: prop.width, height: prop.height,
    velocityX: 0, velocityY: 0, mass: massByType[prop.type],
    enabled: firstLifecycleAction(prop.id)?.environmentAction !== "build",
    restitution: 0.22, friction: 0.28
  }));
  const physicsEvents: RigidBodyImpulseEvent[] = [];

  for (const prop of props) {
    for (const beat of beats) {
      if (beat.environmentTargetId !== prop.id || !beat.environmentAction || !["throw", "push", "bounce", "build", "break", "fracture"].includes(beat.environmentAction)) continue;
      const contactFrame = beat.startFrame + Math.round((beat.endFrame - beat.startFrame) * (beat.contactRatio ?? 0.68));
      const actorId: CharacterId = beat.actor === "raze" ? "raze" : "vector";
      const actorPoseAtContact = evaluateRigPose(keyframes, actorId, contactFrame, characterProportions?.[actorId]);
      const propCenterX = prop.x + prop.width / 2;
      const direction = getPropActionDirection(actorPoseAtContact.rootX, propCenterX);
      physicsEvents.push({ frame: contactFrame, id: prop.id, action: beat.environmentAction as "throw" | "push" | "bounce" | "build" | "break" | "fracture", direction, strength: beat.impact ?? 3 });
    }

    const history = beats.filter((beat) => beat.environmentTargetId === prop.id && beat.environmentAction && beat.environmentAction !== "none")
      .sort((a, b) => a.startFrame - b.startFrame);
    const firstLifecycle = history
      .filter((beat) => beat.environmentAction === "build" || beat.environmentAction === "break" || beat.environmentAction === "fracture")
      .slice()
      .sort((a, b) => {
        const frameA = a.startFrame + Math.round((a.endFrame - a.startFrame) * (a.contactRatio ?? 0.68));
        const frameB = b.startFrame + Math.round((b.endFrame - b.startFrame) * (b.contactRatio ?? 0.68));
        return frameA - frameB;
      })[0];
    const firstBuildFrame = firstLifecycle?.environmentAction === "build"
      ? firstLifecycle.startFrame + Math.round((firstLifecycle.endFrame - firstLifecycle.startFrame) * (firstLifecycle.contactRatio ?? 0.68))
      : undefined;
    if (!isPropConstructedAtFrame(frame, firstBuildFrame, firstLifecycle?.environmentAction !== "build")) continue;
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

    if (action === "build" && !triggered) continue;
    const reveal = action === "build" && triggered
      ? (latest === actionBeat && !live ? 1 : Math.min(1, (progress - contact) / Math.max(0.01, 1 - contact)))
      : 1;
    operations.push({
      prop, actionAge, broken: action === "break" && triggered, reveal,
      opacity: 1, rotation: 0, action, triggered, live: Boolean(live)
    });
  }

  // Build a stable event signature so edits to props, beat timing, direction or
  // impact invalidate the cached simulation. Forward playback advances only
  // newly reached frames; scrubbing backward reads an immutable snapshot.
  const validJoints = (environmentJoints ?? []).filter((joint) => physicsBodies.some((body) => body.id === joint.bodyA) && physicsBodies.some((body) => body.id === joint.bodyB));
  const signature = JSON.stringify({ physicsBodies, physicsEvents, validJoints });
  let cache = environmentPhysicsCache.get(props);
  if (!cache || cache.signature !== signature) {
    cache = { signature, getFrame: createRigidBodyTimelineSimulator(physicsBodies, physicsEvents, FLOOR_Y, validJoints) };
    environmentPhysicsCache.set(props, cache);
  }
  const resolvedById = new Map(cache.getFrame(frame).map((body) => [body.id, body]));

  for (const operation of operations) {
    const { prop, actionAge, action, triggered } = operation;
    const body = resolvedById.get(prop.id);
    const x = body?.x ?? prop.x;
    const y = body?.y ?? prop.y;
    const rotation = body?.rotation ?? operation.rotation;
    if (action === "activate" && triggered) {
      ctx.save(); ctx.shadowColor = prop.color; ctx.shadowBlur = 28; ctx.globalAlpha = 0.2; ctx.fillStyle = prop.color; ctx.fillRect(x - 8, y - 8, prop.width + 16, prop.height + 16); ctx.restore();
    }
    if (action === "interact" && triggered && actionAge < 36) {
      ctx.save(); ctx.globalAlpha = (1 - actionAge / 36) * 0.75; ctx.strokeStyle = prop.color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(x + prop.width / 2, y + prop.height / 2, 12 + actionAge * 2.2, 8 + actionAge * 1.2, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    if (action === "fracture" && triggered && body?.enabled === false) continue;
    drawPropShape(ctx, { ...prop, x, y }, frame, operation.broken, operation.opacity, 0, actionAge, rotation);
    if (body?.contacts.length && body.awake) {
      const speed = Math.hypot(body.velocityX, body.velocityY);
      if (speed > 0.9) {
        ctx.save(); ctx.globalAlpha = Math.min(0.42, speed * 0.025); ctx.strokeStyle = prop.color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x + prop.width / 2 - 7, y + prop.height / 2); ctx.lineTo(x + prop.width / 2 + 7, y + prop.height / 2); ctx.stroke(); ctx.restore();
      }
    }
  }

  const propsById = new Map(props.map((prop) => [prop.id, prop]));
  for (const body of cache.getFrame(frame)) {
    const shardMatch = body.id.match(/^(.*):shard:[0-3]$/);
    if (!shardMatch || body.enabled === false) continue;
    const parent = propsById.get(shardMatch[1]);
    if (!parent) continue;
    drawPropShape(ctx, { ...parent, id: body.id, type: "block", x: body.x, y: body.y, width: body.width, height: body.height }, frame, false, 1, 0, 0, body.rotation ?? 0);
  }
}

function renderFrameFlat(ctx: CanvasRenderingContext2D, frame: number, totalFrames: number, sceneIndex: number, beats: AnimationBeat[], keyframes: RigKeyframe[], showMotionPaths: boolean, editorActor?: CharacterId, directManipulation = false, showCollisions = false, footLocks?: FootLocks, onionSkin = false, showCombatZones = false, selectedBeatId?: string | null, smearFrames = true, characterProportions?: CharacterProportionSet, cameraKeyframes?: CameraKeyframe[], environment?: SceneEnvironment, environmentProps?: EnvironmentProp[], drawingCels?: VectorDrawingCel[], characterLooks?: CharacterLookSet, characterStyleKeyframes?: CharacterStyleKeyframe[], environmentJoints?: EnvironmentJoint[], silhouetteMode = false) {
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  if (silhouetteMode) {
    ctx.fillStyle = "#E8EDF3";
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.strokeStyle = "#AAB4C0";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, FLOOR_Y + 8); ctx.lineTo(CANVAS_WIDTH, FLOOR_Y + 8); ctx.stroke();
  } else {
    const background = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    background.addColorStop(0, "#10172B");
    background.addColorStop(1, "#26334B");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  const camera = evaluateCamera(cameraKeyframes, frame);
  ctx.save();
  applyCameraTransform(ctx, camera, frame);
  if (!silhouetteMode) drawEnvironmentBackground(ctx, environment, frame, sceneIndex);
  const activeBeatRaw = beats.find((beat) => frame >= beat.startFrame && frame < beat.endFrame);
  if (!silhouetteMode) drawEnvironmentProps(ctx, environmentProps, beats, activeBeatRaw, frame, keyframes, characterProportions, environmentJoints);

  if (showMotionPaths && !silhouetteMode) {
    drawMotionPath(ctx, keyframes, "vector");
    drawMotionPath(ctx, keyframes, "raze");
  }

  const vector = evaluateRigPose(keyframes, "vector", frame, characterProportions?.vector);
  const raze = evaluateRigPose(keyframes, "raze", frame, characterProportions?.raze);
  const activeBeat = activeBeatRaw ? normalizeBeatMetadata(activeBeatRaw) : null;
  const contactFrame = activeBeat
    ? activeBeat.startFrame + Math.round((activeBeat.endFrame - activeBeat.startFrame) * activeBeat.contactRatio)
    : -1;
  const impactEnvelope = activeBeat ? getImpactEnvelope(frame, contactFrame, 2.25) : 0;
  let contactFlash: { x: number; y: number; power: number; color: string; envelope: number } | null = null;
  const vectorPrevious = frame > 0 ? evaluateRigPose(keyframes, "vector", frame - 1, characterProportions?.vector) : undefined;
  const vectorPreviousPrevious = frame > 1 ? evaluateRigPose(keyframes, "vector", frame - 2, characterProportions?.vector) : undefined;
  const razePrevious = frame > 0 ? evaluateRigPose(keyframes, "raze", frame - 1, characterProportions?.raze) : undefined;
  const razePreviousPrevious = frame > 1 ? evaluateRigPose(keyframes, "raze", frame - 2, characterProportions?.raze) : undefined;
  const vectorImpact = activeBeat && impactEnvelope > 0 && activeBeat.targetActor === "vector" ? impactEnvelope * activeBeat.impact / 5 : 0;
  const razeImpact = activeBeat && impactEnvelope > 0 && activeBeat.targetActor === "raze" ? impactEnvelope * activeBeat.impact / 5 : 0;
  let vectorVisual = deriveSecondaryMotionPose(vectorPreviousPrevious, vectorPrevious, vector, "vector", vectorImpact);
  let razeVisual = deriveSecondaryMotionPose(razePreviousPrevious, razePrevious, raze, "raze", razeImpact);
  if (activeBeatRaw && activeBeat) {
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
    if (targetPose && targetId && impactEnvelope > 0 && (activeBeat.actionType === "attack" || activeBeat.actionType === "clash")) {
      const zones = activeBeat.combatZones ?? { enabled: true, hitRadius: 24 + Math.max(0, activeBeat.impact - 2) * 3, hurtRadius: 26 };
      const attackVolume = family === "kick" ? `${strikingSide}-foot` : `${strikingSide}-hand`;
      const contact = zones.enabled
        ? detectCombatContact(attackerPose, attackerId, targetPose, targetId, zones.hitRadius, zones.hurtRadius, characterProportions?.[attackerId], characterProportions?.[targetId], [attackVolume])
        : null;
      if (contact?.hit) contactFlash = { x: contact.point.x, y: contact.point.y, power: activeBeat.impact, color, envelope: impactEnvelope };

      // A confirmed geometric hit also drives a deterministic visual recoil.
      // It is evaluated from the exact contact frame, so scrubbing and export
      // produce identical results and saved rig/collision data stay unchanged.
      if (zones.enabled && frame >= contactFrame) {
        const contactAttacker = evaluateRigPose(keyframes, attackerId, contactFrame, characterProportions?.[attackerId]);
        const contactTarget = evaluateRigPose(keyframes, targetId, contactFrame, characterProportions?.[targetId]);
        const contactFacing = contactAttacker.facing ?? (contactAttacker.rootX <= contactTarget.rootX ? 1 : -1);
        const contactSide = contactFacing >= 0 ? "right" : "left";
        const contactFamily = classifyMotionFamily(activeBeat);
        const contactVolume = contactFamily === "kick" ? `${contactSide}-foot` : `${contactSide}-hand`;
        const verifiedContact = detectCombatContact(
          contactAttacker, attackerId, contactTarget, targetId,
          zones.hitRadius, zones.hurtRadius,
          characterProportions?.[attackerId], characterProportions?.[targetId],
          [contactVolume]
        );
        if (verifiedContact?.hit) {
          const attackerBeforeContact = contactFrame > 0
            ? evaluateRigPose(keyframes, attackerId, contactFrame - 1, characterProportions?.[attackerId])
            : contactAttacker;
          const velocity = samplePoseDynamics(attackerBeforeContact, contactAttacker);
          const direction = contactTarget.rootX >= contactAttacker.rootX ? 1 : -1;
          const combatStyle = classifyCombatStyle(activeBeat);
          const reactionInput = {
            frame, contactFrame, direction: direction as 1 | -1,
            impact: activeBeat.impact,
            attackerVelocityX: velocity.velocityX,
            attackerVelocityY: velocity.velocityY,
            reaction: activeBeat.reaction,
            family: combatStyle === "heavy" ? "heavy" as const
              : combatStyle === "weapon" ? "weapon" as const
              : combatStyle === "energy" ? "energy" as const
              : contactFamily === "kick" ? "kick" as const
              : contactFamily === "punch" ? "punch" as const : "other" as const
          };
          if (targetId === "vector") vectorVisual = deriveCombatImpactReactionPose(vectorVisual, reactionInput);
          else razeVisual = deriveCombatImpactReactionPose(razeVisual, reactionInput);
        }
      }
    }
    if (!silhouetteMode) {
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
  }

  // Restrained dust particles add depth without obscuring the rigs.
  if (!silhouetteMode) {
    ctx.save();
    ctx.globalAlpha = 0.18;
    for (let i = 0; i < 16; i += 1) {
      const x = (i * 83 + frame * (i % 2 ? 0.45 : -0.25) + CANVAS_WIDTH) % CANVAS_WIDTH;
      const y = 90 + ((i * 47 + sceneIndex * 13) % 245);
      ctx.fillStyle = i % 2 ? "#13BFEA" : "#F36A4D";
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.restore();
  }

  if (smearFrames && !silhouetteMode && frame > 0 && vectorPrevious && razePrevious) {
    drawSmearFrame(ctx, vectorPrevious, vectorVisual, "vector", characterProportions?.vector);
    drawSmearFrame(ctx, razePrevious, razeVisual, "raze", characterProportions?.raze);
  }
  if (onionSkin && !silhouetteMode && totalFrames > 1) {
    const ghostFrames = [Math.max(0, frame - 2), Math.min(totalFrames - 1, frame + 2)];
    for (const ghostFrame of ghostFrames) {
      if (ghostFrame === frame) continue;
      const ghostVector = evaluateRigPose(keyframes, "vector", ghostFrame, characterProportions?.vector);
      const ghostRaze = evaluateRigPose(keyframes, "raze", ghostFrame, characterProportions?.raze);
      ctx.save();
      ctx.globalAlpha = ghostFrame < frame ? 0.16 : 0.11;
      drawCharacter(ctx, ghostVector, "vector", characterProportions?.vector, evaluateCharacterStyle(normalizeCharacterLook(characterLooks?.vector, "vector"), characterStyleKeyframes, "vector", ghostFrame), silhouetteMode);
      drawCharacter(ctx, ghostRaze, "raze", characterProportions?.raze, evaluateCharacterStyle(normalizeCharacterLook(characterLooks?.raze, "raze"), characterStyleKeyframes, "raze", ghostFrame), silhouetteMode);
      ctx.restore();
    }
  }
  drawCharacter(ctx, vectorVisual, "vector", characterProportions?.vector, evaluateCharacterStyle(normalizeCharacterLook(characterLooks?.vector, "vector"), characterStyleKeyframes, "vector", frame), silhouetteMode);
  drawCharacter(ctx, razeVisual, "raze", characterProportions?.raze, evaluateCharacterStyle(normalizeCharacterLook(characterLooks?.raze, "raze"), characterStyleKeyframes, "raze", frame), silhouetteMode);
  if (!silhouetteMode) drawVectorDrawingCels(ctx, drawingCels, frame);
  if (!silhouetteMode && contactFlash) drawImpactFrame(ctx, contactFlash.x, contactFlash.y, contactFlash.power, contactFlash.color, contactFlash.envelope);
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

function renderFrame(ctx: CanvasRenderingContext2D, frame: number, totalFrames: number, sceneIndex: number, beats: AnimationBeat[], keyframes: RigKeyframe[], showMotionPaths: boolean, editorActor?: CharacterId, directManipulation = false, showCollisions = false, footLocks?: FootLocks, onionSkin = false, showCombatZones = false, selectedBeatId?: string | null, smearFrames = true, characterProportions?: CharacterProportionSet, cameraKeyframes?: CameraKeyframe[], environment?: SceneEnvironment, environmentProps?: EnvironmentProp[], drawingCels?: VectorDrawingCel[], characterLooks?: CharacterLookSet, characterStyleKeyframes?: CharacterStyleKeyframe[], environmentJoints?: EnvironmentJoint[], silhouetteMode = false) {
  const sourceFrame = mapOutputFrameToSourceFrame(frame, beats);
  const camera = evaluateCamera(cameraKeyframes, sourceFrame);
  if (Math.abs(camera.yaw) < 0.01 && Math.abs(camera.pitch) < 0.01) {
    renderFrameFlat(ctx, sourceFrame, totalFrames, sceneIndex, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, footLocks, onionSkin, showCombatZones, selectedBeatId, smearFrames, characterProportions, cameraKeyframes, environment, environmentProps, drawingCels, characterLooks, characterStyleKeyframes, environmentJoints, silhouetteMode);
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
  renderFrameFlat(surfaceContext, sourceFrame, totalFrames, sceneIndex, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, footLocks, onionSkin, showCombatZones, selectedBeatId, smearFrames, characterProportions, cameraKeyframes, environment, environmentProps, drawingCels, characterLooks, characterStyleKeyframes, environmentJoints, silhouetteMode);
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
  environmentProps?: EnvironmentProp[],
  drawingCels?: VectorDrawingCel[],
  characterLooks?: CharacterLookSet,
  characterStyleKeyframes?: CharacterStyleKeyframe[],
  environmentJoints?: EnvironmentJoint[],
  silhouetteMode = false
): void {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create a 2D canvas context for export.");
  renderFrame(context, frame, totalFrames, sceneIndex, beats, keyframes, false, undefined, false, false, undefined, false, false, undefined, true, characterProportions, cameraKeyframes, environment, environmentProps, drawingCels, characterLooks, characterStyleKeyframes, environmentJoints, silhouetteMode);
}

interface DragState { pointerId: number; actor: CharacterId; handle: RigHandleId }

export function AnimationPreview({
  frame, totalFrames, sceneIndex, canvasRef, beats, keyframes, showMotionPaths = false,
  editorActor, directManipulation = false, showCollisions = false, footLocks,
  onionSkin = false, showCombatZones = false, silhouetteMode = false, selectedBeatId, smearFrames = true, characterProportions,
  cameraKeyframes, environment, environmentProps, environmentJoints, drawingCels, characterLooks, characterStyleKeyframes,
  onEditStart, onPoseChange, onEditEnd
}: AnimationPreviewProps) {
  const internalRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    const canvas = canvasRef?.current ?? internalRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    renderFrame(context, frame, totalFrames, sceneIndex, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, footLocks, onionSkin, showCombatZones, selectedBeatId, smearFrames, characterProportions, cameraKeyframes, environment, environmentProps, drawingCels, characterLooks, characterStyleKeyframes, environmentJoints, silhouetteMode);
    let active = true;
    void preloadDrawingRasterCels(drawingCels).then(() => {
      if (active) renderFrame(context, frame, totalFrames, sceneIndex, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, footLocks, onionSkin, showCombatZones, selectedBeatId, smearFrames, characterProportions, cameraKeyframes, environment, environmentProps, drawingCels, characterLooks, characterStyleKeyframes, environmentJoints, silhouetteMode);
    });
    return () => { active = false; };
  }, [frame, totalFrames, sceneIndex, canvasRef, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, showCombatZones, selectedBeatId, onionSkin, smearFrames, characterProportions, cameraKeyframes, environment, environmentProps, drawingCels, characterLooks, characterStyleKeyframes, environmentJoints, footLocks, silhouetteMode]);

  const toCanvasPoint = (event: ReactPointerEvent<HTMLCanvasElement>): Vec2 => {
    const rect = event.currentTarget.getBoundingClientRect();
    const screen = { x: ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH, y: ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT };
    const sourceFrame = mapOutputFrameToSourceFrame(frame, beats);
    return cameraScreenToWorld(screen, evaluateCamera(cameraKeyframes, sourceFrame), sourceFrame);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!directManipulation || !editorActor || event.button !== 0) return;
    const sourceFrame = mapOutputFrameToSourceFrame(frame, beats);
    const pose = evaluateRigPose(keyframes, editorActor, sourceFrame, characterProportions?.[editorActor]);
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
    const sourceFrame = mapOutputFrameToSourceFrame(frame, beats);
    const pose = evaluateRigPose(keyframes, drag.actor, sourceFrame, characterProportions?.[drag.actor]);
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
