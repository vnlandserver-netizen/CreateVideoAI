export interface IndexedGifFrame {
  pixels: Uint8Array;
  delayCentiseconds?: number;
}

export interface GifFrameSample {
  /** Absolute source frame index at the requested source FPS. */
  frame: number;
  /** Number of source frames represented by this GIF frame. */
  sourceFrameCount: number;
  /** GIF delay in centiseconds, distributed to preserve total duration. */
  delayCentiseconds: number;
}

/**
 * Sample a source animation at a lower frame rate while preserving its exact
 * cumulative duration as closely as GIF's 10 ms timebase permits. For source-frame-rate
 * sampled every 2 frames, delays alternate between 8 and 9 centiseconds rather
 * than forcing every frame to 8 cs (which plays about 4% too fast).
 */
export function buildGifFrameSchedule(totalFrames: number, sourceFps = 30, sampleEvery = 2): GifFrameSample[] {
  if (!Number.isInteger(totalFrames) || totalFrames < 1 || totalFrames > 60 * 30) {
    throw new Error("GIF source duration must contain between 1 and 1800 frames.");
  }
  if (!Number.isInteger(sourceFps) || sourceFps < 1 || sourceFps > 120) {
    throw new Error("GIF source FPS must be an integer between 1 and 120.");
  }
  if (!Number.isInteger(sampleEvery) || sampleEvery < 1 || sampleEvery > sourceFps) {
    throw new Error("GIF sampling interval must be a positive integer no greater than source FPS.");
  }
  if (sourceFps / sampleEvery > 100) {
    throw new Error("GIF cannot preserve source timing above 100 sampled FPS. Increase the sampling interval.");
  }
  const samples: GifFrameSample[] = [];
  for (let frame = 0; frame < totalFrames; frame += sampleEvery) {
    const sourceFrameCount = Math.min(sampleEvery, totalFrames - frame);
    const startCentiseconds = Math.round(frame * 100 / sourceFps);
    const endCentiseconds = Math.round((frame + sourceFrameCount) * 100 / sourceFps);
    samples.push({
      frame,
      sourceFrameCount,
      delayCentiseconds: Math.max(1, endCentiseconds - startCentiseconds)
    });
  }
  return samples;
}

function pushWord(output: number[], value: number): void {
  output.push(value & 0xff, (value >>> 8) & 0xff);
}

function lzwEncode(indices: Uint8Array): Uint8Array {
  const clearCode = 256;
  const endCode = 257;
  let codeSize = 9;
  let nextCode = 258;
  let dictionary = new Map<string, number>();
  const bytes: number[] = [];
  let bitBuffer = 0;
  let bitCount = 0;
  const writeCode = (code: number) => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytes.push(bitBuffer & 0xff);
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  };
  const reset = () => {
    dictionary = new Map<string, number>();
    codeSize = 9;
    nextCode = 258;
  };

  writeCode(clearCode);
  if (indices.length === 0) {
    writeCode(endCode);
  } else {
    let prefix = indices[0];
    for (let index = 1; index < indices.length; index += 1) {
      const symbol = indices[index];
      const key = `${prefix}:${symbol}`;
      const found = dictionary.get(key);
      if (found !== undefined) {
        prefix = found;
        continue;
      }
      writeCode(prefix);
      if (nextCode < 4096) {
        dictionary.set(key, nextCode);
        nextCode += 1;
        // The encoder dictionary is one entry ahead of the decoder. Increase the
        // emitted code width only after assigning the first code that requires it.
        if (nextCode > (1 << codeSize) && codeSize < 12) codeSize += 1;
      } else {
        writeCode(clearCode);
        reset();
      }
      prefix = symbol;
    }
    writeCode(prefix);
    writeCode(endCode);
  }
  if (bitCount > 0) bytes.push(bitBuffer & 0xff);
  return Uint8Array.from(bytes);
}

function appendSubBlocks(output: number[], bytes: Uint8Array): void {
  for (let offset = 0; offset < bytes.length; offset += 255) {
    const block = bytes.subarray(offset, Math.min(bytes.length, offset + 255));
    output.push(block.length, ...block);
  }
  output.push(0);
}

/** Fast fixed 3-3-2 RGB palette quantizer. Returns one palette index per pixel. */
export function quantizeRgb332(rgba: Uint8ClampedArray): Uint8Array {
  if (rgba.length % 4 !== 0) throw new Error("RGBA data length must be divisible by four.");
  const indices = new Uint8Array(rgba.length / 4);
  for (let source = 0, target = 0; source < rgba.length; source += 4, target += 1) {
    const r = rgba[source] >>> 5;
    const g = rgba[source + 1] >>> 5;
    const b = rgba[source + 2] >>> 6;
    indices[target] = (r << 5) | (g << 2) | b;
  }
  return indices;
}

/** Encode a bounded, indexed-color animated GIF89a using a global 3-3-2 palette. */
export function encodeAnimatedGif(width: number, height: number, frames: IndexedGifFrame[], loop = 0): Uint8Array {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 640 || height > 640) {
    throw new Error("GIF dimensions must be integers between 1 and 640 pixels.");
  }
  if (!frames.length || frames.length > 300) throw new Error("GIF requires between 1 and 300 frames.");
  const expectedPixels = width * height;
  if (frames.some((frame) => !(frame.pixels instanceof Uint8Array) || frame.pixels.length !== expectedPixels)) {
    throw new Error("Every GIF frame must contain exactly width × height indexed pixels.");
  }
  if (frames.some((frame) => frame.delayCentiseconds !== undefined && (!Number.isFinite(frame.delayCentiseconds) || frame.delayCentiseconds < 1))) {
    throw new Error("GIF frame delays must be finite values of at least one centisecond.");
  }
  if (!Number.isFinite(loop)) throw new Error("GIF loop count must be a finite number.");

  const output: number[] = [
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
  ];
  pushWord(output, width);
  pushWord(output, height);
  output.push(0xf7, 0x00, 0x00); // global palette, 8-bit table, 256 colors
  for (let index = 0; index < 256; index += 1) {
    const r = ((index >> 5) & 0x07) * 255 / 7;
    const g = ((index >> 2) & 0x07) * 255 / 7;
    const b = (index & 0x03) * 255 / 3;
    output.push(Math.round(r), Math.round(g), Math.round(b));
  }
  // Netscape loop extension.
  output.push(0x21, 0xff, 0x0b, ...BufferlessAscii("NETSCAPE2.0"), 0x03, 0x01);
  pushWord(output, Math.max(0, Math.min(65535, Math.round(loop))));
  output.push(0x00);

  for (const frame of frames) {
    const delay = Math.max(1, Math.min(65535, Math.round(frame.delayCentiseconds ?? 8)));
    output.push(0x21, 0xf9, 0x04, 0x00);
    pushWord(output, delay);
    output.push(0x00, 0x00);
    output.push(0x2c);
    pushWord(output, 0);
    pushWord(output, 0);
    pushWord(output, width);
    pushWord(output, height);
    output.push(0x00); // use global palette
    output.push(0x08); // LZW minimum code size
    appendSubBlocks(output, lzwEncode(frame.pixels));
  }
  output.push(0x3b);
  return Uint8Array.from(output);
}

function BufferlessAscii(value: string): number[] {
  return Array.from(value, (character) => character.charCodeAt(0));
}
