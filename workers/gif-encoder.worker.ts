import { encodeAnimatedGif } from "@/lib/gif-encoder";

interface GifWorkerFrame { pixels: ArrayBuffer; delayCentiseconds: number }
interface GifWorkerRequest { width: number; height: number; loop?: number; frames: GifWorkerFrame[] }

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<GifWorkerRequest>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

workerScope.onmessage = (event) => {
  try {
    const request = event.data;
    const frames = request.frames.map((frame) => ({ pixels: new Uint8Array(frame.pixels), delayCentiseconds: frame.delayCentiseconds }));
    const encoded = encodeAnimatedGif(request.width, request.height, frames, request.loop ?? 0);
    const buffer = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength) as ArrayBuffer;
    workerScope.postMessage({ ok: true, buffer }, [buffer]);
  } catch (error) {
    workerScope.postMessage({ ok: false, error: error instanceof Error ? error.message : "GIF encoding failed." });
  }
};
