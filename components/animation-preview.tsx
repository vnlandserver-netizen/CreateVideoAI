"use client";

import { useEffect, useRef } from "react";
import type { MutableRefObject, PointerEvent as ReactPointerEvent } from "react";
import type { AnimationBeat, CharacterId, FootLocks, RigHandleId, RigKeyframe, RigPose } from "@/lib/types";
import { CANVAS_HEIGHT, CANVAS_WIDTH, FLOOR_Y, evaluateRigPose } from "@/lib/rig-engine";
import { detectRigCollisions, getRigGeometry, moveRigHandle, nearestRigHandle, type Vec2 } from "@/lib/rig-geometry";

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

function drawCharacter(ctx: CanvasRenderingContext2D, pose: RigPose, actor: CharacterId) {
  const vector = actor === "vector";
  const accent = vector ? "#15C5EF" : "#FF6847";
  const points = getRigGeometry(pose, actor);
  const { hip, shoulder, head, leftElbow, leftHand, rightElbow, rightHand, leftKnee, leftFoot, rightKnee, rightFoot } = points;
  const limb = vector ? 7.5 : 9;
  const torso = vector ? 10 : 12;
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
  ctx.arc(head.x, head.y, vector ? 20 : 22, 0, Math.PI * 2);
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

function drawRigHandles(ctx: CanvasRenderingContext2D, pose: RigPose, actor: CharacterId, footLocks?: FootLocks) {
  const geometry = getRigGeometry(pose, actor);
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

function renderFrame(ctx: CanvasRenderingContext2D, frame: number, totalFrames: number, sceneIndex: number, beats: AnimationBeat[], keyframes: RigKeyframe[], showMotionPaths: boolean, editorActor?: CharacterId, directManipulation = false, showCollisions = false, footLocks?: FootLocks) {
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

  const vector = evaluateRigPose(keyframes, "vector", frame);
  const raze = evaluateRigPose(keyframes, "raze", frame);
  const activeBeat = beats.find((beat) => frame >= beat.startFrame && frame < beat.endFrame);
  if (activeBeat) {
    const actionText = `${activeBeat.action} ${activeBeat.move}`.toLowerCase();
    const isDash = /dash|rush|burst|charge|overdrive/.test(actionText);
    const isImpact = /punch|strike|kick|hit|impact|collision|clash|counter|elbow|combo/.test(actionText);
    if (isDash) {
      const actor = activeBeat.actor === "raze" ? "raze" : "vector";
      const pose = actor === "vector" ? vector : raze;
      drawSpeedTrail(ctx, pose.rootX, pose.rootY - 75, actor === "vector" ? "#13BFEA" : "#F36A4D", actor === "vector" ? 1 : -1, activeBeat.impact);
    }
    const activeProgress = (frame - activeBeat.startFrame) / Math.max(1, activeBeat.endFrame - activeBeat.startFrame);
    if (isImpact && activeProgress > 0.55 && activeProgress < 0.82 && activeBeat.impact >= 2) {
      const color = activeBeat.actor === "raze" ? "#F36A4D" : "#13BFEA";
      drawImpact(ctx, (vector.rootX + raze.rootX) / 2, Math.min(vector.rootY, raze.rootY) - 115, activeBeat.impact, color, frame);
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

  drawCharacter(ctx, vector, "vector");
  drawCharacter(ctx, raze, "raze");
  if (showCollisions) drawCollisionOverlay(ctx, detectRigCollisions(vector, raze));
  if (directManipulation && editorActor) drawRigHandles(ctx, editorActor === "vector" ? vector : raze, editorActor, footLocks);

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
  keyframes: RigKeyframe[]
): void {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create a 2D canvas context for export.");
  renderFrame(context, frame, totalFrames, sceneIndex, beats, keyframes, false, undefined, false, false, undefined);
}

interface DragState { pointerId: number; actor: CharacterId; handle: RigHandleId }

export function AnimationPreview({
  frame, totalFrames, sceneIndex, canvasRef, beats, keyframes, showMotionPaths = false,
  editorActor, directManipulation = false, showCollisions = false, footLocks,
  onEditStart, onPoseChange, onEditEnd
}: AnimationPreviewProps) {
  const internalRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    const canvas = canvasRef?.current ?? internalRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    renderFrame(context, frame, totalFrames, sceneIndex, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, footLocks);
  }, [frame, totalFrames, sceneIndex, canvasRef, beats, keyframes, showMotionPaths, editorActor, directManipulation, showCollisions, footLocks]);

  const toCanvasPoint = (event: ReactPointerEvent<HTMLCanvasElement>): Vec2 => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH, y: ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT };
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!directManipulation || !editorActor || event.button !== 0) return;
    const pose = evaluateRigPose(keyframes, editorActor, frame);
    const hit = nearestRigHandle(getRigGeometry(pose, editorActor), toCanvasPoint(event), 22);
    if (!hit) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, actor: editorActor, handle: hit.handle };
    onEditStart?.();
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !onPoseChange) return;
    const pose = evaluateRigPose(keyframes, drag.actor, frame);
    const target = toCanvasPoint(event);
    const nextPose = moveRigHandle(pose, drag.actor, drag.handle, target, footLocks);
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
