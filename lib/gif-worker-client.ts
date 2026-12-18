import { encodeAnimatedGif, type IndexedGifFrame } from "@/lib/gif-encoder";

/** Offloads GIF LZW compression to a Web Worker when the browser supports module workers. */
export function encodeAnimatedGifInWorker(width: number, height: number, frames: IndexedGifFrame[], loop = 0): Promise<Uint8Array> {
  if (typeof Worker === "undefined") return Promise.resolve(encodeAnimatedGif(width, height, frames, loop));
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("../workers/gif-encoder.worker.ts", import.meta.url), { type: "module", name: "stickforge-gif-encoder" });
    } catch {
      try { resolve(encodeAnimatedGif(width, height, frames, loop)); } catch (error) { reject(error); }
      return;
    }
    const cleanup = () => worker.terminate();
    worker.onmessage = (event: MessageEvent<{ ok: boolean; buffer?: ArrayBuffer; error?: string }>) => {
      cleanup();
      if (event.data.ok && event.data.buffer) resolve(new Uint8Array(event.data.buffer));
      else reject(new Error(event.data.error ?? "GIF worker returned no output."));
    };
    worker.onerror = () => {
      cleanup();
      reject(new Error("GIF worker failed. Retry the export or use WebM."));
    };
    const transfer: Transferable[] = [];
    const workerFrames = frames.map((frame) => {
      const buffer = frame.pixels.buffer.slice(frame.pixels.byteOffset, frame.pixels.byteOffset + frame.pixels.byteLength) as ArrayBuffer;
      transfer.push(buffer);
      return { pixels: buffer, delayCentiseconds: frame.delayCentiseconds ?? 8 };
    });
    worker.postMessage({ width, height, frames: workerFrames, loop }, transfer);
  });
}
