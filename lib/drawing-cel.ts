import type { CharacterId, RasterDrawingLayer, VectorDrawingCel, VectorStroke } from "@/lib/types";

const clamp01 = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));

function canInterpolate(before: VectorDrawingCel, after: VectorDrawingCel): boolean {
  if (before.actor !== after.actor || before.frame >= after.frame || before.strokes.length !== after.strokes.length) return false;
  return before.strokes.every((stroke, index) => {
    const next = after.strokes[index];
    return Boolean(next)
      && stroke.tool === next.tool
      && stroke.points.length >= 2
      && next.points.length >= 2
      && (stroke.tool !== "bezier" || Boolean(stroke.curveControls && next.curveControls));
  });
}

function resamplePolyline(points: Array<{ x: number; y: number; pressure?: number }>, count: number) {
  if (points.length <= 1) return Array.from({ length: count }, () => points[0] ?? { x: 0, y: 0 });
  const lengths = [0];
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
    lengths.push(total);
  }
  if (total <= 0.001) return Array.from({ length: count }, () => ({ ...points[0] }));
  return Array.from({ length: count }, (_, sampleIndex) => {
    const target = total * sampleIndex / Math.max(1, count - 1);
    let right = lengths.findIndex((length) => length >= target);
    if (right < 1) right = 1;
    if (right < 0) right = lengths.length - 1;
    const left = right - 1;
    const span = Math.max(0.0001, lengths[right] - lengths[left]);
    const amount = Math.max(0, Math.min(1, (target - lengths[left]) / span));
    return {
      x: points[left].x + (points[right].x - points[left].x) * amount,
      y: points[left].y + (points[right].y - points[left].y) * amount,
      pressure: clamp01((points[left].pressure ?? 0.5) + ((points[right].pressure ?? 0.5) - (points[left].pressure ?? 0.5)) * amount)
    };
  });
}

/**
 * Resolve the vector cel visible at a frame. Compatible neighboring cels are
 * linearly in-betweened; incompatible drawings remain stepped to avoid morphing
 * unrelated silhouettes. The most recent drawing is held until the next keyed cel,
 * matching conventional exposure/hold behavior in 2D animation timelines.
 */
export function resolveDrawingStrokesAtFrame(
  cels: readonly VectorDrawingCel[] | undefined,
  actor: CharacterId,
  frame: number
): VectorStroke[] {
  if (!cels?.length || !Number.isFinite(frame)) return [];
  const actorCels = cels.filter((cel) => cel.actor === actor).slice().sort((a, b) => a.frame - b.frame);
  const exact = actorCels.find((cel) => cel.frame === frame);
  if (exact) return exact.strokes;
  const before = [...actorCels].reverse().find((cel) => cel.frame < frame);
  const after = actorCels.find((cel) => cel.frame > frame);
  if (!before) return [];
  if (!after || !canInterpolate(before, after)) return before.strokes;
  const progress = clamp01((frame - before.frame) / (after.frame - before.frame));
  return before.strokes.map((stroke, strokeIndex) => {
    const next = after.strokes[strokeIndex];
    const fromPoints = resamplePolyline(stroke.points, 32);
    const toPoints = resamplePolyline(next.points, 32);
    const curveControls = stroke.curveControls && next.curveControls ? {
      control1: {
        x: stroke.curveControls.control1.x + (next.curveControls.control1.x - stroke.curveControls.control1.x) * progress,
        y: stroke.curveControls.control1.y + (next.curveControls.control1.y - stroke.curveControls.control1.y) * progress
      },
      control2: {
        x: stroke.curveControls.control2.x + (next.curveControls.control2.x - stroke.curveControls.control2.x) * progress,
        y: stroke.curveControls.control2.y + (next.curveControls.control2.y - stroke.curveControls.control2.y) * progress
      }
    } : undefined;
    return {
      ...stroke,
      ...(curveControls ? { curveControls } : {}),
      color: progress < 0.5 ? stroke.color : next.color,
      size: stroke.size + (next.size - stroke.size) * progress,
      points: fromPoints.map((point, pointIndex) => ({
        x: point.x + (toPoints[pointIndex].x - point.x) * progress,
        y: point.y + (toPoints[pointIndex].y - point.y) * progress,
        pressure: clamp01((point.pressure ?? 0.5) + ((toPoints[pointIndex].pressure ?? 0.5) - (point.pressure ?? 0.5)) * progress)
      }))
    };
  });
}

export function areDrawingCelsTweenCompatible(before: VectorDrawingCel, after: VectorDrawingCel): boolean {
  return canInterpolate(before, after);
}


/** Convert a legacy one-image cel into the new one-layer raster stack. */
function layersForCel(cel: VectorDrawingCel): RasterDrawingLayer[] {
  if (Array.isArray(cel.rasterLayers)) return cel.rasterLayers.map((layer) => ({ ...layer }));
  if (cel.rasterCleared) return [];
  if (cel.rasterDataUrl) return [{ id: "legacy-raster", name: "Raster", visible: true, opacity: 1, dataUrl: cel.rasterDataUrl }];
  return [];
}

export interface RasterLayerBlend {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  fromDataUrl?: string;
  toDataUrl?: string;
  mix: number;
}

/** Resolve independent raster layers with held exposures and deterministic cross-fades. */
export function resolveRasterLayerBlendsAtFrame(
  cels: readonly VectorDrawingCel[] | undefined,
  actor: CharacterId,
  frame: number
): RasterLayerBlend[] {
  if (!cels?.length || !Number.isFinite(frame)) return [];
  const keyed = cels.filter((cel) => cel.actor === actor && cel.frame <= frame && (
    Array.isArray(cel.rasterLayers) || Boolean(cel.rasterDataUrl) || cel.rasterCleared === true
  )).sort((a, b) => a.frame - b.frame);
  const before = keyed[keyed.length - 1];
  if (!before) return [];
  const beforeLayers = layersForCel(before);
  const next = cels.filter((cel) => cel.actor === actor && cel.frame > before.frame && (
    Array.isArray(cel.rasterLayers) || Boolean(cel.rasterDataUrl) || cel.rasterCleared === true
  )).sort((a, b) => a.frame - b.frame)[0];
  if (!next || frame <= before.frame) return beforeLayers.map((layer) => ({ ...layer, fromDataUrl: layer.dataUrl, mix: 0 }));
  const progress = clamp01((frame - before.frame) / Math.max(1, next.frame - before.frame));
  if (progress <= 0) return beforeLayers.map((layer) => ({ ...layer, fromDataUrl: layer.dataUrl, mix: 0 }));
  const afterLayers = layersForCel(next);
  const ids = new Set([...beforeLayers.map((layer) => layer.id), ...afterLayers.map((layer) => layer.id)]);
  return [...ids].sort().map((id) => {
    const from = beforeLayers.find((layer) => layer.id === id);
    const to = afterLayers.find((layer) => layer.id === id);
    const template = to ?? from!;
    return {
      id,
      name: template.name,
      visible: clamp01(((from?.visible ? from.opacity : 0) + ((to?.visible ? to.opacity : 0) - (from?.visible ? from.opacity : 0)) * progress)) > 0,
      opacity: clamp01((from?.visible ? from.opacity : 0) + ((to?.visible ? to.opacity : 0) - (from?.visible ? from.opacity : 0)) * progress),
      ...(from?.dataUrl ? { fromDataUrl: from.dataUrl } : {}),
      ...(to?.dataUrl ? { toDataUrl: to.dataUrl } : {}),
      mix: progress
    };
  }).filter((layer) => layer.visible && (layer.fromDataUrl || layer.toDataUrl));
}

/** Resolve the raster stack exposed at a frame. Legacy cels are migrated in-memory. */
export function resolveRasterLayersAtFrame(
  cels: readonly VectorDrawingCel[] | undefined,
  actor: CharacterId,
  frame: number
): RasterDrawingLayer[] {
  return resolveRasterLayerBlendsAtFrame(cels, actor, frame).map((blend) => ({
    id: blend.id, name: blend.name, visible: blend.visible, opacity: blend.opacity,
    ...(blend.toDataUrl ?? blend.fromDataUrl ? { dataUrl: blend.toDataUrl ?? blend.fromDataUrl } : {})
  }));
}

/** Resolve the first visible raster cel for legacy callers. */
export function resolveRasterDrawingDataAtFrame(
  cels: readonly VectorDrawingCel[] | undefined,
  actor: CharacterId,
  frame: number
): string | undefined {
  return resolveRasterLayersAtFrame(cels, actor, frame).find((layer) => layer.visible && layer.opacity > 0)?.dataUrl;
}
