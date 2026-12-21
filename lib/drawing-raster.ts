import type { CharacterId, VectorDrawingCel } from "@/lib/types";
import { resolveRasterLayerBlendsAtFrame } from "@/lib/drawing-cel";

const imageCache = new Map<string, HTMLImageElement>();
const MAX_IMAGE_CACHE = 96;

export function getDrawingRasterImage(dataUrl: string): HTMLImageElement | null {
  if (typeof Image === "undefined" || !dataUrl) return null;
  const cached = imageCache.get(dataUrl);
  if (cached?.complete && cached.naturalWidth > 0) return cached;
  if (!cached) {
    const image = new Image();
    image.decoding = "async";
    image.src = dataUrl;
    imageCache.set(dataUrl, image);
    trimImageCache();
  }
  return null;
}

function trimImageCache() {
  while (imageCache.size > MAX_IMAGE_CACHE) {
    const firstKey = imageCache.keys().next().value;
    if (!firstKey) break;
    imageCache.delete(firstKey);
  }
}

export async function preloadDrawingRasterCels(cels: readonly VectorDrawingCel[] | undefined): Promise<void> {
  if (typeof Image === "undefined" || !cels?.length) return;
  const dataUrls = [...new Set(cels.flatMap((cel) => [
    cel.rasterDataUrl,
    ...(cel.rasterLayers ?? []).map((layer) => layer.dataUrl)
  ]).filter((value): value is string => Boolean(value)))];
  await Promise.all(dataUrls.map((dataUrl) => new Promise<void>((resolve) => {
    let image = imageCache.get(dataUrl);
    if (image?.complete) { resolve(); return; }
    if (!image) {
      image = new Image();
      image.decoding = "async";
      imageCache.set(dataUrl, image);
      trimImageCache();
    }
    const loaded = () => resolve();
    image.addEventListener("load", loaded, { once: true });
    image.addEventListener("error", loaded, { once: true });
    if (!image.src) image.src = dataUrl;
  })));
}

/** Draw the independently composited paint stack, cross-fading keyed raster cels. */
export function drawRasterLayersAtFrame(
  context: CanvasRenderingContext2D,
  cels: readonly VectorDrawingCel[] | undefined,
  actor: CharacterId,
  frame: number,
  width: number,
  height: number
): void {
  const blends = resolveRasterLayerBlendsAtFrame(cels, actor, frame);
  for (const layer of blends) {
    if (!layer.visible || layer.opacity <= 0) continue;
    const fromImage = layer.fromDataUrl ? getDrawingRasterImage(layer.fromDataUrl) : null;
    const toImage = layer.toDataUrl ? getDrawingRasterImage(layer.toDataUrl) : null;
    if (fromImage && toImage && layer.fromDataUrl !== layer.toDataUrl) {
      context.save();
      context.globalAlpha = layer.opacity * (1 - layer.mix);
      context.drawImage(fromImage, 0, 0, width, height);
      context.globalAlpha = layer.opacity * layer.mix;
      context.drawImage(toImage, 0, 0, width, height);
      context.restore();
    } else {
      const image = toImage ?? fromImage;
      if (!image) continue;
      context.save();
      context.globalAlpha = layer.opacity;
      context.drawImage(image, 0, 0, width, height);
      context.restore();
    }
  }
}
