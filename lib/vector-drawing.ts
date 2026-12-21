import type { DrawingTool } from "@/lib/types";

export interface DrawingPoint {
  x: number;
  y: number;
}

export type VectorShapeTool = Extract<DrawingTool, "line" | "arrow" | "rectangle" | "ellipse" | "bezier">;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function isVectorShapeTool(tool: DrawingTool): tool is VectorShapeTool {
  return tool === "line" || tool === "arrow" || tool === "rectangle" || tool === "ellipse" || tool === "bezier";
}

/** Creates a bounded polyline representation for editable vector-cel shape tools. */
export function makeVectorShapePoints(tool: VectorShapeTool, start: DrawingPoint, end: DrawingPoint, curveBend = 0.18): DrawingPoint[] {
  const safeStart = { x: clamp(Number.isFinite(start.x) ? start.x : 0, 0, 960), y: clamp(Number.isFinite(start.y) ? start.y : 0, 0, 540) };
  const safeEnd = { x: clamp(Number.isFinite(end.x) ? end.x : safeStart.x, 0, 960), y: clamp(Number.isFinite(end.y) ? end.y : safeStart.y, 0, 540) };
  if (tool === "line") return [safeStart, safeEnd];
  if (tool === "arrow") {
    const dx = safeEnd.x - safeStart.x;
    const dy = safeEnd.y - safeStart.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / length;
    const uy = dy / length;
    const head = Math.min(22, Math.max(8, length * 0.22));
    const angle = Math.atan2(dy, dx);
    const left = { x: safeEnd.x - Math.cos(angle - Math.PI / 6) * head, y: safeEnd.y - Math.sin(angle - Math.PI / 6) * head };
    const right = { x: safeEnd.x - Math.cos(angle + Math.PI / 6) * head, y: safeEnd.y - Math.sin(angle + Math.PI / 6) * head };
    return [safeStart, safeEnd, left, safeEnd, right];
  }
  if (tool === "rectangle") return [
    safeStart,
    { x: safeEnd.x, y: safeStart.y },
    safeEnd,
    { x: safeStart.x, y: safeEnd.y },
    safeStart
  ];
  if (tool === "ellipse") {
    const centerX = (safeStart.x + safeEnd.x) / 2;
    const centerY = (safeStart.y + safeEnd.y) / 2;
    const radiusX = Math.max(0.5, Math.abs(safeEnd.x - safeStart.x) / 2);
    const radiusY = Math.max(0.5, Math.abs(safeEnd.y - safeStart.y) / 2);
    return Array.from({ length: 33 }, (_, index) => {
      const angle = (index / 32) * Math.PI * 2;
      return { x: centerX + Math.cos(angle) * radiusX, y: centerY + Math.sin(angle) * radiusY };
    });
  }

  const controls = makeBezierCurveControls(safeStart, safeEnd, curveBend);
  return sampleCubicBezier(safeStart, safeEnd, controls);
}

export function makeBezierCurveControls(start: DrawingPoint, end: DrawingPoint, curveBend = 0.18) {
  const safeStart = { x: clamp(Number.isFinite(start.x) ? start.x : 0, 0, 960), y: clamp(Number.isFinite(start.y) ? start.y : 0, 0, 540) };
  const safeEnd = { x: clamp(Number.isFinite(end.x) ? end.x : safeStart.x, 0, 960), y: clamp(Number.isFinite(end.y) ? end.y : safeStart.y, 0, 540) };
  const dx = safeEnd.x - safeStart.x;
  const dy = safeEnd.y - safeStart.y;
  const distance = Math.hypot(dx, dy);
  const normalX = distance > 0.001 ? -dy / distance : 0;
  const normalY = distance > 0.001 ? dx / distance : 1;
  const bend = clamp(distance * clamp(Number.isFinite(curveBend) ? curveBend : 0.18, -0.5, 0.5), -180, 180);
  return {
    control1: { x: clamp(safeStart.x + dx / 3 + normalX * bend, 0, 960), y: clamp(safeStart.y + dy / 3 + normalY * bend, 0, 540) },
    control2: { x: clamp(safeStart.x + (dx * 2) / 3 + normalX * bend, 0, 960), y: clamp(safeStart.y + (dy * 2) / 3 + normalY * bend, 0, 540) }
  };
}

export function sampleCubicBezier(start: DrawingPoint, end: DrawingPoint, controls: { control1: DrawingPoint; control2: DrawingPoint }, segments = 32): DrawingPoint[] {
  const safeStart = { x: clamp(Number.isFinite(start.x) ? start.x : 0, 0, 960), y: clamp(Number.isFinite(start.y) ? start.y : 0, 0, 540) };
  const safeEnd = { x: clamp(Number.isFinite(end.x) ? end.x : safeStart.x, 0, 960), y: clamp(Number.isFinite(end.y) ? end.y : safeStart.y, 0, 540) };
  const control1 = { x: clamp(Number.isFinite(controls.control1.x) ? controls.control1.x : safeStart.x, 0, 960), y: clamp(Number.isFinite(controls.control1.y) ? controls.control1.y : safeStart.y, 0, 540) };
  const control2 = { x: clamp(Number.isFinite(controls.control2.x) ? controls.control2.x : safeEnd.x, 0, 960), y: clamp(Number.isFinite(controls.control2.y) ? controls.control2.y : safeEnd.y, 0, 540) };
  const count = Math.max(2, Math.min(128, Math.round(Number.isFinite(segments) ? segments : 32)));
  return Array.from({ length: count + 1 }, (_, index) => {
    const t = index / count;
    const inverse = 1 - t;
    const x = inverse ** 3 * safeStart.x + 3 * inverse ** 2 * t * control1.x + 3 * inverse * t ** 2 * control2.x + t ** 3 * safeEnd.x;
    const y = inverse ** 3 * safeStart.y + 3 * inverse ** 2 * t * control1.y + 3 * inverse * t ** 2 * control2.y + t ** 3 * safeEnd.y;
    return { x: clamp(x, 0, 960), y: clamp(y, 0, 540) };
  });
}
