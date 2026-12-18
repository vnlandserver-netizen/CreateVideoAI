"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Grid3X3, ImagePlus, Download, Crop, X } from "lucide-react";
import { getSpriteCellRect } from "@/lib/sprite-sheet";

interface SpriteSheetEditorProps {
  onNotice?: (message: string) => void;
}

export function SpriteSheetEditor({ onNotice }: SpriteSheetEditorProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sourceUrl, setSourceUrl] = useState("");
  const [fileName, setFileName] = useState("sprite-sheet");
  const [rows, setRows] = useState(4);
  const [columns, setColumns] = useState(4);
  const [selected, setSelected] = useState(0);
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });

  const cellCount = rows * columns;
  const safeSelected = Math.max(0, Math.min(selected, cellCount - 1));
  const selectedRect = useMemo(() => {
    if (!imageSize.width || !imageSize.height) return null;
    try { return getSpriteCellRect(imageSize.width, imageSize.height, rows, columns, safeSelected); }
    catch { return null; }
  }, [imageSize, rows, columns, safeSelected]);

  useEffect(() => {
    setSelected((current) => Math.max(0, Math.min(current, cellCount - 1)));
  }, [cellCount]);

  useEffect(() => {
    if (!sourceUrl) return;
    return () => URL.revokeObjectURL(sourceUrl);
  }, [sourceUrl]);

  useEffect(() => {
    const image = imageRef.current;
    const canvas = canvasRef.current;
    if (!image || !canvas || !sourceUrl || !image.complete || !image.naturalWidth) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const width = Math.min(960, image.naturalWidth);
    const height = Math.round(image.naturalHeight * width / image.naturalWidth);
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    ctx.save();
    ctx.strokeStyle = "rgba(33, 205, 245, .9)";
    ctx.lineWidth = Math.max(1, width / 500);
    for (let row = 0; row <= rows; row += 1) {
      const y = (height / rows) * row;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }
    for (let column = 0; column <= columns; column += 1) {
      const x = (width / columns) * column;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    }
    const selectedRow = Math.floor(safeSelected / columns);
    const selectedColumn = safeSelected % columns;
    ctx.fillStyle = "rgba(255, 196, 75, .18)";
    ctx.fillRect(selectedColumn * width / columns, selectedRow * height / rows, width / columns, height / rows);
    ctx.strokeStyle = "#FFC44B";
    ctx.lineWidth = Math.max(2, width / 300);
    ctx.strokeRect(selectedColumn * width / columns, selectedRow * height / rows, width / columns, height / rows);
    ctx.restore();
  }, [sourceUrl, rows, columns, safeSelected, imageSize.width, imageSize.height]);

  const onFile = (file?: File) => {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) { onNotice?.("Choose a PNG, JPEG, WebP or GIF image."); return; }
    if (file.size > 12 * 1024 * 1024) { onNotice?.("Sprite sheet is larger than the 12 MiB import limit."); return; }
    const url = URL.createObjectURL(file);
    setSourceUrl(url);
    setFileName(file.name.replace(/\.[^.]+$/, "") || "sprite-sheet");
    setSelected(0);
  };

  const exportFrame = async (index: number) => {
    const image = imageRef.current;
    if (!image?.naturalWidth) { onNotice?.("Wait for the sprite sheet to finish loading."); return; }
    let rect: ReturnType<typeof getSpriteCellRect>;
    try {
      rect = getSpriteCellRect(image.naturalWidth, image.naturalHeight, rows, columns, index);
    } catch (error) {
      onNotice?.(error instanceof Error ? error.message : "Invalid sprite selection.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = rect.sw;
    canvas.height = rect.sh;
    const ctx = canvas.getContext("2d");
    if (!ctx) { onNotice?.("Canvas 2D is unavailable in this browser."); return; }
    try {
      ctx.drawImage(image, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, rect.sw, rect.sh);
    } catch {
      onNotice?.("Could not crop this sprite cell.");
      return;
    }
    let blob: Blob | null;
    try {
      if (typeof canvas.toBlob !== "function") throw new Error("PNG export is not supported by this browser.");
      blob = await new Promise<Blob | null>((resolve, reject) => {
        try { canvas.toBlob(resolve, "image/png"); }
        catch (error) { reject(error); }
      });
    } catch {
      onNotice?.("Could not encode this sprite cell in the current browser.");
      return;
    }
    if (!blob) { onNotice?.("Could not encode this sprite cell."); return; }
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${fileName}-frame-${String(index + 1).padStart(3, "0")}.png`;
    try {
      anchor.click();
      onNotice?.(`Exported sprite frame ${index + 1}.`);
    } catch {
      onNotice?.("The browser blocked the sprite download.");
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
  };

  const handleImageLoad = () => {
    const image = imageRef.current;
    if (!image?.naturalWidth || !image.naturalHeight) return;
    const pixels = image.naturalWidth * image.naturalHeight;
    if (image.naturalWidth > 16_384 || image.naturalHeight > 16_384 || pixels > 32_000_000) {
      onNotice?.("Image dimensions exceed the 16,384 px / 32 megapixel safety limit.");
      setSourceUrl("");
      setImageSize({ width: 0, height: 0 });
      return;
    }
    setImageSize({ width: image.naturalWidth, height: image.naturalHeight });
  };

  const handleImageError = () => {
    onNotice?.("The selected image could not be decoded.");
    setSourceUrl("");
    setImageSize({ width: 0, height: 0 });
  };

  const clear = () => {
    setSourceUrl("");
    setImageSize({ width: 0, height: 0 });
    setSelected(0);
  };

  return (
    <section className="tool-section sprite-sheet-tool">
      <div className="panel-title-row"><div><div className="eyebrow">SPRITE WORKSHOP</div><h2>Sprite sheet slicer</h2></div><Grid3X3 size={18} /></div>
      <p className="panel-description">Import a grid-based sprite sheet, select a cell and export clean PNG frames. This tool slices existing artwork; it does not generate new sprites.</p>
      <input ref={inputRef} className="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event: { currentTarget: HTMLInputElement }) => { onFile(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
      {!sourceUrl ? (
        <button className="sprite-upload" onClick={() => inputRef.current?.click()}><ImagePlus size={20} /><strong>Import sprite sheet</strong><span>PNG / JPEG / WebP / GIF · max 12 MiB</span></button>
      ) : (
        <>
          <img ref={imageRef} src={sourceUrl} alt="Imported sprite sheet source" className="sprite-source-hidden" onLoad={handleImageLoad} onError={handleImageError} />
          <div className="sprite-canvas-wrap"><canvas ref={canvasRef} className="sprite-grid-canvas" /></div>
          <div className="sprite-file-row"><span>{fileName} · {imageSize.width}×{imageSize.height}</span><button className="small-icon-button" onClick={clear} title="Remove image"><X size={14} /></button></div>
          <div className="field-row">
            <label className="field-group"><span className="field-label">ROWS</span><input className="text-field compact" type="number" min={1} max={32} value={rows} onChange={(event: { target: HTMLInputElement }) => {
              const next = Math.max(1, Math.min(32, Math.floor(Number(event.target.value) || 1)));
              setRows(Math.min(next, Math.floor(256 / columns)));
            }} /></label>
            <label className="field-group"><span className="field-label">COLUMNS</span><input className="text-field compact" type="number" min={1} max={32} value={columns} onChange={(event: { target: HTMLInputElement }) => {
              const next = Math.max(1, Math.min(32, Math.floor(Number(event.target.value) || 1)));
              setColumns(Math.min(next, Math.floor(256 / rows)));
            }} /></label>
          </div>
          <div className="sprite-cell-grid">
            {Array.from({ length: cellCount }, (_, index) => <button key={index} className={safeSelected === index ? "selected" : ""} onClick={() => setSelected(index)} title={`Select frame ${index + 1}`}>{index + 1}</button>)}
          </div>
          <div className="sprite-export-row"><span><Crop size={13} /> Frame {safeSelected + 1} · {selectedRect ? `${selectedRect.sw}×${selectedRect.sh}` : "Grid is larger than the image"}</span><button className="rig-action primary" disabled={!selectedRect} onClick={() => void exportFrame(safeSelected)}><Download size={13} /> Export PNG</button></div>
        </>
      )}
    </section>
  );
}
