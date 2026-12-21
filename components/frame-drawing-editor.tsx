"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { CharacterId, DrawingPoint, DrawingTool, RasterDrawingLayer, VectorStroke } from "@/lib/types";
import { isVectorShapeTool, makeBezierCurveControls, makeVectorShapePoints, sampleCubicBezier } from "@/lib/vector-drawing";

interface FrameDrawingEditorProps {
  actor: CharacterId;
  frame: number;
  strokes: VectorStroke[];
  rasterDataUrl?: string;
  rasterLayers?: RasterDrawingLayer[];
  accentColor: string;
  onChange: (strokes: VectorStroke[]) => void;
  onRasterChange: (dataUrl: string | undefined) => void;
  onRasterLayersChange?: (layers: RasterDrawingLayer[]) => void;
  onEditStart?: () => void;
  onEditEnd?: () => void;
}

type EditorTool = DrawingTool | "select" | "raster-pen" | "raster-eraser";
type CurveHandle = "start" | "control1" | "control2" | "end";
type ActiveOperation =
  | { kind: "stroke"; pointerId: number; stroke: VectorStroke; original: VectorStroke[] }
  | { kind: "node"; pointerId: number; strokeId: string; pointIndex: number; original: VectorStroke[] }
  | { kind: "curve-handle"; pointerId: number; strokeId: string; handle: CurveHandle; original: VectorStroke[] }
  | { kind: "raster"; pointerId: number; lastPoint: DrawingPoint; original: string | undefined; tool: "raster-pen" | "raster-eraser"; layerId: string };

const WIDTH = 480;
const HEIGHT = 270;
const RASTER_WIDTH = 960;
const RASTER_HEIGHT = 540;
const MAX_RASTER_DATA_URL = 1_500_000;
const MAX_RASTER_LAYERS = 8;

function newLayerId() {
  return `paint-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
}

function safePressure(event: ReactPointerEvent<HTMLCanvasElement>) {
  const value = Number.isFinite(event.pressure) && event.pressure > 0 ? event.pressure : 0.5;
  return Math.max(0.08, Math.min(1, value));
}

export function FrameDrawingEditor({ actor, frame, strokes, rasterDataUrl, rasterLayers, accentColor, onChange, onRasterChange, onRasterLayersChange, onEditStart, onEditEnd }: FrameDrawingEditorProps) {
  const rasterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rasterWorkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const guideCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const operationRef = useRef<ActiveOperation | null>(null);
  const [tool, setTool] = useState<EditorTool>("pen");
  const [color, setColor] = useState(accentColor);
  const [size, setSize] = useState(4);
  const [curveBend, setCurveBend] = useState(0.18);
  const [selectedNode, setSelectedNode] = useState<{ strokeId: string; pointIndex: number } | null>(null);
  const [selectedCurveHandle, setSelectedCurveHandle] = useState<{ strokeId: string; handle: CurveHandle } | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState<string>("");

  const effectiveLayers = useMemo<RasterDrawingLayer[]>(() => {
    if (rasterLayers !== undefined) return rasterLayers;
    return rasterDataUrl ? [{ id: "legacy-raster", name: "Raster", visible: true, opacity: 1, dataUrl: rasterDataUrl }] : [];
  }, [rasterDataUrl, rasterLayers]);
  const activeLayer = effectiveLayers.find((layer) => layer.id === selectedLayerId) ?? effectiveLayers.find((layer) => layer.visible) ?? effectiveLayers[0];

  useEffect(() => setColor(accentColor), [accentColor]);
  useEffect(() => {
    if (effectiveLayers.length === 0) { setSelectedLayerId(""); return; }
    if (!effectiveLayers.some((layer) => layer.id === selectedLayerId)) setSelectedLayerId(effectiveLayers[0].id);
  }, [effectiveLayers, selectedLayerId]);

  useEffect(() => {
    const canvas = guideCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.clearRect(0, 0, WIDTH, HEIGHT);
    context.fillStyle = "#101827";
    context.fillRect(0, 0, WIDTH, HEIGHT);
    context.strokeStyle = "rgba(148,163,184,.12)";
    context.lineWidth = 1;
    for (let x = 0; x <= WIDTH; x += 24) { context.beginPath(); context.moveTo(x, 0); context.lineTo(x, HEIGHT); context.stroke(); }
    for (let y = 0; y <= HEIGHT; y += 24) { context.beginPath(); context.moveTo(0, y); context.lineTo(WIDTH, y); context.stroke(); }
    context.save();
    context.globalAlpha = 0.24;
    context.strokeStyle = accentColor;
    context.lineWidth = 6;
    context.lineCap = "round";
    context.beginPath(); context.arc(240, 84, 18, 0, Math.PI * 2); context.stroke();
    context.beginPath(); context.moveTo(240, 104); context.lineTo(240, 174); context.stroke();
    context.beginPath(); context.moveTo(240, 122); context.lineTo(204, 151); context.moveTo(240, 122); context.lineTo(276, 151); context.stroke();
    context.beginPath(); context.moveTo(240, 174); context.lineTo(213, 222); context.moveTo(240, 174); context.lineTo(267, 222); context.stroke();
    context.restore();
  }, [accentColor, actor, frame]);

  // The visible canvas is a composite preview. Painting always targets a separate
  // hidden work canvas containing only the currently selected layer.
  useEffect(() => {
    const canvas = rasterCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.clearRect(0, 0, RASTER_WIDTH, RASTER_HEIGHT);
    let cancelled = false;
    const pending = effectiveLayers.filter((layer) => layer.visible && layer.opacity > 0 && layer.dataUrl);
    if (!pending.length) return;
    void Promise.all(pending.map((layer) => new Promise<{ layer: RasterDrawingLayer; image: HTMLImageElement } | null>((resolve) => {
      const image = new Image();
      image.decoding = "async";
      image.onload = () => resolve({ layer, image });
      image.onerror = () => resolve(null);
      image.src = layer.dataUrl!;
    }))).then((loaded) => {
      if (cancelled) return;
      for (const item of loaded) {
        if (!item) continue;
        context.save();
        context.globalAlpha = Math.max(0, Math.min(1, item.layer.opacity));
        context.drawImage(item.image, 0, 0, RASTER_WIDTH, RASTER_HEIGHT);
        context.restore();
      }
    });
    return () => { cancelled = true; };
  }, [effectiveLayers]);

  useEffect(() => {
    const canvas = rasterWorkCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.clearRect(0, 0, RASTER_WIDTH, RASTER_HEIGHT);
    if (!activeLayer?.dataUrl) return;
    let active = true;
    const image = new Image();
    image.decoding = "async";
    image.onload = () => { if (active) context.drawImage(image, 0, 0, RASTER_WIDTH, RASTER_HEIGHT); };
    image.onerror = () => undefined;
    image.src = activeLayer.dataUrl;
    return () => { active = false; };
  }, [activeLayer?.id, activeLayer?.dataUrl]);

  useEffect(() => {
    const canvas = drawingCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.clearRect(0, 0, WIDTH, HEIGHT);
    for (const stroke of strokes) drawStroke(context, stroke);
    if (selectedNode) {
      const selected = strokes.find((stroke) => stroke.id === selectedNode.strokeId);
      if (selected) {
        const indices = selected.points.length > 64
          ? Array.from({ length: 64 }, (_, index) => Math.round(index * (selected.points.length - 1) / 63))
          : selected.points.map((_, index) => index);
        context.save();
        context.fillStyle = "#F8D36B";
        context.strokeStyle = "#111827";
        context.lineWidth = 1.5;
        for (const index of indices) {
          const point = selected.points[index];
          if (!point) continue;
          context.beginPath();
          context.arc(point.x / 2, point.y / 2, index === selectedNode.pointIndex ? 5 : 3, 0, Math.PI * 2);
          context.fill();
          context.stroke();
        }
        context.restore();
      }
    }
    if (selectedCurveHandle) {
      const selected = strokes.find((stroke) => stroke.id === selectedCurveHandle.strokeId && stroke.tool === "bezier" && stroke.curveControls);
      const start = selected?.points[0];
      const end = selected?.points[selected.points.length - 1];
      const controls = selected?.curveControls;
      if (selected && start && end && controls) {
        context.save();
        context.strokeStyle = "rgba(248,211,107,.8)";
        context.lineWidth = 1;
        context.setLineDash([4, 3]);
        context.beginPath(); context.moveTo(start.x / 2, start.y / 2); context.lineTo(controls.control1.x / 2, controls.control1.y / 2); context.lineTo(controls.control2.x / 2, controls.control2.y / 2); context.lineTo(end.x / 2, end.y / 2); context.stroke();
        context.setLineDash([]);
        for (const handle of ["start", "control1", "control2", "end"] as const) {
          const point = handle === "start" ? start : handle === "end" ? end : controls[handle];
          context.beginPath(); context.arc(point.x / 2, point.y / 2, selectedCurveHandle.handle === handle ? 5 : 3.5, 0, Math.PI * 2);
          context.fillStyle = selectedCurveHandle.handle === handle ? "#F8D36B" : "#FFFFFF"; context.fill();
          context.strokeStyle = "#111827"; context.stroke();
        }
        context.restore();
      }
    }
  }, [strokes, selectedNode, selectedCurveHandle]);

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>): DrawingPoint => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(960, ((event.clientX - rect.left) / Math.max(1, rect.width)) * 960)),
      y: Math.max(0, Math.min(540, ((event.clientY - rect.top) / Math.max(1, rect.height)) * 540)),
      pressure: safePressure(event)
    };
  };

  const findNearestCurveHandle = (point: DrawingPoint) => {
    let nearest: { strokeId: string; handle: CurveHandle; distance: number } | null = null;
    for (const stroke of strokes) {
      if (stroke.tool !== "bezier" || !stroke.curveControls || stroke.points.length < 2) continue;
      const handles: Array<{ handle: CurveHandle; point: DrawingPoint }> = [
        { handle: "start", point: stroke.points[0] },
        { handle: "control1", point: stroke.curveControls.control1 },
        { handle: "control2", point: stroke.curveControls.control2 },
        { handle: "end", point: stroke.points[stroke.points.length - 1] }
      ];
      for (const item of handles) {
        const distance = Math.hypot(item.point.x - point.x, item.point.y - point.y);
        if (distance <= 28 && (!nearest || distance < nearest.distance)) nearest = { strokeId: stroke.id, handle: item.handle, distance };
      }
    }
    return nearest;
  };

  const findNearestNode = (point: DrawingPoint) => {
    let nearest: { strokeId: string; pointIndex: number; distance: number } | null = null;
    for (const stroke of strokes) {
      for (let index = 0; index < stroke.points.length; index += 1) {
        const candidate = stroke.points[index];
        const distance = Math.hypot(candidate.x - point.x, candidate.y - point.y);
        if (distance <= 26 && (!nearest || distance < nearest.distance)) nearest = { strokeId: stroke.id, pointIndex: index, distance };
      }
    }
    return nearest;
  };

  const releasePointer = (canvas: HTMLCanvasElement, pointerId: number) => {
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const point = pointFromEvent(event);
    if (tool === "raster-pen" || tool === "raster-eraser") {
      const canvas = rasterWorkCanvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context || !activeLayer) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      context.save();
      context.globalCompositeOperation = tool === "raster-eraser" ? "destination-out" : "source-over";
      context.strokeStyle = color;
      context.lineWidth = Math.max(1, size * 2 * (point.pressure ?? 0.5));
      context.lineCap = "round";
      context.lineJoin = "round";
      context.beginPath();
      context.moveTo(point.x, point.y);
      context.lineTo(point.x + 0.01, point.y + 0.01);
      context.stroke();
      context.restore();
      operationRef.current = { kind: "raster", pointerId: event.pointerId, lastPoint: point, original: activeLayer.dataUrl, tool, layerId: activeLayer.id };
      onEditStart?.();
      return;
    }
    if (tool === "select") {
      const curveHandle = findNearestCurveHandle(point);
      const original = strokes.map((stroke) => ({ ...stroke, points: stroke.points.map((item) => ({ ...item })), ...(stroke.curveControls ? { curveControls: { control1: { ...stroke.curveControls.control1 }, control2: { ...stroke.curveControls.control2 } } } : {}) }));
      if (curveHandle) {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setSelectedNode(null);
        setSelectedCurveHandle({ strokeId: curveHandle.strokeId, handle: curveHandle.handle });
        operationRef.current = { kind: "curve-handle", pointerId: event.pointerId, strokeId: curveHandle.strokeId, handle: curveHandle.handle, original };
        onEditStart?.();
        return;
      }
      const nearest = findNearestNode(point);
      if (!nearest) { setSelectedNode(null); setSelectedCurveHandle(null); return; }
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      setSelectedCurveHandle(null);
      setSelectedNode({ strokeId: nearest.strokeId, pointIndex: nearest.pointIndex });
      operationRef.current = { kind: "node", pointerId: event.pointerId, strokeId: nearest.strokeId, pointIndex: nearest.pointIndex, original };
      onEditStart?.();
      return;
    }
    if (strokes.length >= 64 && tool !== "eraser") return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const stroke: VectorStroke = {
      id: `draw-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
      tool,
      color,
      size: Math.max(1, Math.min(48, size * 2)),
      points: [point]
    };
    operationRef.current = { kind: "stroke", pointerId: event.pointerId, stroke, original: strokes.map((item) => ({ ...item, points: item.points.map((entry) => ({ ...entry })) })) };
    onEditStart?.();
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const operation = operationRef.current;
    if (!operation || operation.pointerId !== event.pointerId) return;
    const point = pointFromEvent(event);
    if (operation.kind === "raster") {
      const context = rasterWorkCanvasRef.current?.getContext("2d");
      if (!context) return;
      context.save();
      context.globalCompositeOperation = operation.tool === "raster-eraser" ? "destination-out" : "source-over";
      context.strokeStyle = color;
      context.lineWidth = Math.max(1, size * 2 * (((operation.lastPoint.pressure ?? 0.5) + (point.pressure ?? 0.5)) / 2));
      context.lineCap = "round";
      context.lineJoin = "round";
      context.beginPath();
      context.moveTo(operation.lastPoint.x, operation.lastPoint.y);
      context.lineTo(point.x, point.y);
      context.stroke();
      context.restore();
      operation.lastPoint = point;
      return;
    }
    if (operation.kind === "node") {
      const next = operation.original.map((stroke) => stroke.id === operation.strokeId
        ? { ...stroke, points: stroke.points.map((entry, index) => index === operation.pointIndex ? { ...point, pressure: entry.pressure ?? point.pressure } : entry) }
        : stroke);
      onChange(next);
      return;
    }
    if (operation.kind === "curve-handle") {
      const next = operation.original.map((stroke) => {
        if (stroke.id !== operation.strokeId || stroke.tool !== "bezier" || !stroke.curveControls) return stroke;
        const points = stroke.points.map((entry) => ({ ...entry }));
        const controls = { control1: { ...stroke.curveControls.control1 }, control2: { ...stroke.curveControls.control2 } };
        if (operation.handle === "start") points[0] = point;
        else if (operation.handle === "end") points[points.length - 1] = point;
        else controls[operation.handle] = point;
        return { ...stroke, curveControls: controls, points: sampleCubicBezier(points[0], points[points.length - 1], controls).map((entry, index) => ({ ...entry, pressure: points[Math.min(points.length - 1, Math.round(index * (points.length - 1) / 31))]?.pressure ?? 0.5 })) };
      });
      onChange(next);
      return;
    }
    const active = operation.stroke;
    if (active.tool === "bezier") {
      const controls = makeBezierCurveControls(active.points[0], point, curveBend);
      active.curveControls = controls;
      active.points = sampleCubicBezier(active.points[0], point, controls).map((entry) => ({ ...entry, pressure: 0.5 }));
    } else if (isVectorShapeTool(active.tool)) {
      active.points = makeVectorShapePoints(active.tool, active.points[0], point, curveBend).map((entry) => ({ ...entry, pressure: 0.5 }));
    } else {
      const previous = active.points[active.points.length - 1];
      if (previous && Math.hypot(point.x - previous.x, point.y - previous.y) < 1.5) return;
      active.points.push(point);
      if (active.points.length > 500) active.points.shift();
    }
    onChange([...operation.original.filter((stroke) => stroke.id !== active.id), { ...active, points: [...active.points] }]);
  };

  const updateRasterLayer = (layerId: string, dataUrl: string | undefined) => {
    const next = effectiveLayers.map((layer) => layer.id === layerId
      ? { ...layer, ...(dataUrl ? { dataUrl } : { dataUrl: undefined }) }
      : layer);
    onRasterLayersChange?.(next);
    if (!onRasterLayersChange) onRasterChange(dataUrl);
  };

  const finishOperation = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const operation = operationRef.current;
    if (!operation || operation.pointerId !== event.pointerId) return;
    if (operation.kind === "raster") {
      const dataUrl = rasterWorkCanvasRef.current?.toDataURL("image/png");
      if (dataUrl && dataUrl.length <= MAX_RASTER_DATA_URL) updateRasterLayer(operation.layerId, dataUrl);
      else if (dataUrl) restoreRasterWorkCanvas(operation.original);
    } else if (operation.kind === "stroke") {
      const finalPoint = pointFromEvent(event);
      const active = operation.stroke;
      if (active.tool === "bezier") {
        active.curveControls = makeBezierCurveControls(active.points[0], finalPoint, curveBend);
        active.points = sampleCubicBezier(active.points[0], finalPoint, active.curveControls).map((entry) => ({ ...entry, pressure: 0.5 }));
      } else if (isVectorShapeTool(active.tool)) active.points = makeVectorShapePoints(active.tool, active.points[0], finalPoint, curveBend).map((entry) => ({ ...entry, pressure: 0.5 }));
      else if (active.points.length === 1) active.points.push({ x: finalPoint.x + 0.5, y: finalPoint.y + 0.5, pressure: finalPoint.pressure });
      onChange([...operation.original.filter((stroke) => stroke.id !== active.id), active]);
    }
    operationRef.current = null;
    onEditEnd?.();
    releasePointer(event.currentTarget, event.pointerId);
  };

  const restoreRasterWorkCanvas = (dataUrl?: string) => {
    const canvas = rasterWorkCanvasRef.current;
    const context = canvas?.getContext("2d");
    context?.clearRect(0, 0, RASTER_WIDTH, RASTER_HEIGHT);
    if (!dataUrl || !context) return;
    const image = new Image();
    image.onload = () => context.drawImage(image, 0, 0, RASTER_WIDTH, RASTER_HEIGHT);
    image.src = dataUrl;
  };

  const cancelOperation = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const operation = operationRef.current;
    if (!operation || operation.pointerId !== event.pointerId) return;
    if (operation.kind === "stroke" || operation.kind === "node" || operation.kind === "curve-handle") onChange(operation.original);
    else restoreRasterWorkCanvas(operation.original);
    operationRef.current = null;
    onEditEnd?.();
    releasePointer(event.currentTarget, event.pointerId);
  };

  const changeLayer = (patch: Partial<RasterDrawingLayer>) => {
    if (!activeLayer) return;
    onRasterLayersChange?.(effectiveLayers.map((layer) => layer.id === activeLayer.id ? { ...layer, ...patch } : layer));
  };
  const addLayer = () => {
    if (effectiveLayers.length >= MAX_RASTER_LAYERS) return;
    const layer: RasterDrawingLayer = { id: newLayerId(), name: `Layer ${effectiveLayers.length + 1}`, visible: true, opacity: 1 };
    onRasterLayersChange?.([...effectiveLayers, layer]);
    setSelectedLayerId(layer.id);
  };
  const removeLayer = () => {
    if (!activeLayer) return;
    const next = effectiveLayers.filter((layer) => layer.id !== activeLayer.id);
    onRasterLayersChange?.(next);
    setSelectedLayerId(next[0]?.id ?? "");
  };
  const moveLayer = (direction: -1 | 1) => {
    if (!activeLayer) return;
    const index = effectiveLayers.findIndex((layer) => layer.id === activeLayer.id);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= effectiveLayers.length) return;
    const next = effectiveLayers.slice();
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    onRasterLayersChange?.(next);
  };

  return (
    <div className="frame-drawing-editor">
      <div className="field-row">
        <div className="field-group"><label className="field-label" htmlFor="drawing-tool">TOOL</label><select id="drawing-tool" className="select-field" value={tool} onChange={(event) => setTool(event.target.value as EditorTool)}><option value="select">SELECT / EDIT NODES</option><option value="pen">FREEHAND PEN</option><option value="raster-pen">RASTER BRUSH</option><option value="raster-eraser">RASTER ERASER</option><option value="line">STRAIGHT LINE</option><option value="arrow">ARROW</option><option value="bezier">BEZIER CURVE</option><option value="rectangle">RECTANGLE</option><option value="ellipse">ELLIPSE</option><option value="eraser">ERASER</option></select></div>
        <div className="field-group"><label className="field-label" htmlFor="drawing-color">COLOR</label><input id="drawing-color" className="text-field compact" type="color" value={color} disabled={tool === "eraser" || tool === "raster-eraser" || tool === "select"} onChange={(event) => setColor(event.target.value.toUpperCase())} /></div>
        <div className="field-group"><label className="field-label" htmlFor="drawing-size">SIZE · {size}px</label><input id="drawing-size" type="range" min={1} max={18} value={size} disabled={tool === "select"} onChange={(event) => setSize(Number(event.target.value))} /></div>
        {tool === "bezier" && <label className="field-group"><span className="field-label">CURVE BEND · {Math.round(curveBend * 100)}%</span><input type="range" min={-50} max={50} value={Math.round(curveBend * 100)} onChange={(event) => setCurveBend(Number(event.target.value) / 100)} /></label>}
      </div>
      <div className="field-row raster-layer-controls">
        <div className="field-group"><label className="field-label" htmlFor="raster-active-layer">PAINT LAYER</label><select id="raster-active-layer" className="select-field" value={activeLayer?.id ?? ""} onChange={(event) => setSelectedLayerId(event.target.value)} disabled={!effectiveLayers.length}>{effectiveLayers.map((layer) => <option key={layer.id} value={layer.id}>{layer.name}{layer.visible ? "" : " (hidden)"}</option>)}</select></div>
        <button className="rig-action" type="button" onClick={addLayer} disabled={effectiveLayers.length >= MAX_RASTER_LAYERS}>+ Layer</button>
        <button className="rig-action" type="button" onClick={() => changeLayer({ visible: !activeLayer?.visible })} disabled={!activeLayer}>{activeLayer?.visible ? "Hide" : "Show"}</button>
        <button className="rig-action" type="button" onClick={() => moveLayer(-1)} disabled={!activeLayer || effectiveLayers.findIndex((layer) => layer.id === activeLayer.id) <= 0}>Down</button>
        <button className="rig-action" type="button" onClick={() => moveLayer(1)} disabled={!activeLayer || effectiveLayers.findIndex((layer) => layer.id === activeLayer.id) >= effectiveLayers.length - 1}>Up</button>
        <button className="rig-action danger" type="button" onClick={removeLayer} disabled={!activeLayer}>Delete</button>
        <label className="field-group"><span className="field-label">OPACITY · {Math.round((activeLayer?.opacity ?? 1) * 100)}%</span><input type="range" min={0} max={100} value={Math.round((activeLayer?.opacity ?? 1) * 100)} disabled={!activeLayer} onChange={(event) => changeLayer({ opacity: Number(event.target.value) / 100 })} /></label>
      </div>
      <div className="frame-drawing-stage">
        <canvas ref={guideCanvasRef} width={WIDTH} height={HEIGHT} className="frame-drawing-guide" aria-hidden="true" />
        <canvas ref={rasterCanvasRef} width={RASTER_WIDTH} height={RASTER_HEIGHT} className="frame-drawing-raster" aria-hidden="true" />
        <canvas ref={drawingCanvasRef} width={WIDTH} height={HEIGHT} className="frame-drawing-canvas" aria-label={`Vector drawing overlay for ${actor} at frame ${frame}`} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={finishOperation} onPointerCancel={cancelOperation} />
        <canvas ref={rasterWorkCanvasRef} width={RASTER_WIDTH} height={RASTER_HEIGHT} style={{ display: "none" }} aria-hidden="true" />
      </div>
      <div className="field-row"><button className="rig-action" type="button" onClick={() => onChange(strokes.slice(0, -1))} disabled={!strokes.length}>Undo vector stroke</button><button className="rig-action danger" type="button" onClick={() => { onChange([]); if (onRasterLayersChange) onRasterLayersChange([]); else onRasterChange(undefined); }} disabled={!strokes.length && !effectiveLayers.some((layer) => layer.dataUrl)}>Clear frame</button><span className="muted-counter">{strokes.length}/64 strokes · {effectiveLayers.length}/{MAX_RASTER_LAYERS} paint layers · frame {frame}</span></div>
      <small>{tool === "select" ? "Select path nodes or Bézier handles to reshape vector paths. The guide layer is protected." : tool === "raster-pen" || tool === "raster-eraser" ? "Raster brush uses stylus pressure where supported. Each independent 960×540 transparent PNG paint layer has visibility and opacity controls." : "Freehand strokes retain stylus pressure. Raster layers, vector ink and guide artwork remain independent."}</small>
    </div>
  );
}

function drawStroke(context: CanvasRenderingContext2D, stroke: VectorStroke) {
  if (stroke.points.length < 2) return;
  context.save();
  context.globalCompositeOperation = stroke.tool === "eraser" ? "destination-out" : "source-over";
  context.strokeStyle = stroke.color;
  context.lineCap = "round";
  context.lineJoin = "round";
  if (stroke.points.some((point) => point.pressure !== undefined)) {
    for (let index = 1; index < stroke.points.length; index += 1) {
      const from = stroke.points[index - 1];
      const to = stroke.points[index];
      const pressure = Math.max(0.08, Math.min(1, ((from.pressure ?? 0.5) + (to.pressure ?? 0.5)) / 2));
      context.lineWidth = stroke.size * pressure / 2;
      context.beginPath();
      context.moveTo(from.x / 2, from.y / 2);
      context.lineTo(to.x / 2, to.y / 2);
      context.stroke();
    }
  } else {
    context.lineWidth = stroke.size / 2;
    context.beginPath();
    context.moveTo(stroke.points[0].x / 2, stroke.points[0].y / 2);
    for (let index = 1; index < stroke.points.length; index += 1) context.lineTo(stroke.points[index].x / 2, stroke.points[index].y / 2);
    context.stroke();
  }
  context.restore();
}
