export interface FrameMotionMetric {
  fromFrame: number;
  toFrame: number;
  dx: number;
  dy: number;
  magnitude: number;
  confidence: number;
  gridPoints: number;
}

interface GrayFrame {
  width: number;
  height: number;
  pixels: Float32Array;
}

interface FlowField {
  u: Float32Array;
  v: Float32Array;
}

function downsampleGray(frame: GrayFrame): GrayFrame {
  const width = Math.max(1, Math.floor(frame.width / 2));
  const height = Math.max(1, Math.floor(frame.height / 2));
  const pixels = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const source = (y * 2) * frame.width + x * 2;
      pixels[y * width + x] = (
        frame.pixels[source]
        + frame.pixels[source + 1]
        + frame.pixels[source + frame.width]
        + frame.pixels[source + frame.width + 1]
      ) * 0.25;
    }
  }
  return { width, height, pixels };
}

function createGrayPyramid(frame: GrayFrame): GrayFrame[] {
  const pyramid = [frame];
  while (pyramid.length < 5) {
    const previous = pyramid[pyramid.length - 1];
    if (previous.width < 96 || previous.height < 54) break;
    pyramid.push(downsampleGray(previous));
  }
  return pyramid;
}

function upsampleFlow(flow: FlowField, sourceWidth: number, sourceHeight: number, targetWidth: number, targetHeight: number): FlowField {
  const u = new Float32Array(targetWidth * targetHeight);
  const v = new Float32Array(targetWidth * targetHeight);
  const scaleX = targetWidth / sourceWidth;
  const scaleY = targetHeight / sourceHeight;
  for (let y = 0; y < targetHeight; y += 1) {
    const sourceY = y / scaleY;
    const y0 = Math.min(sourceHeight - 1, Math.floor(sourceY));
    const y1 = Math.min(sourceHeight - 1, y0 + 1);
    const fy = sourceY - y0;
    for (let x = 0; x < targetWidth; x += 1) {
      const sourceX = x / scaleX;
      const x0 = Math.min(sourceWidth - 1, Math.floor(sourceX));
      const x1 = Math.min(sourceWidth - 1, x0 + 1);
      const fx = sourceX - x0;
      const topLeft = y0 * sourceWidth + x0;
      const topRight = y0 * sourceWidth + x1;
      const bottomLeft = y1 * sourceWidth + x0;
      const bottomRight = y1 * sourceWidth + x1;
      const index = y * targetWidth + x;
      const interpolate = (values: Float32Array) => {
        const top = values[topLeft] + (values[topRight] - values[topLeft]) * fx;
        const bottom = values[bottomLeft] + (values[bottomRight] - values[bottomLeft]) * fx;
        return top + (bottom - top) * fy;
      };
      u[index] = interpolate(flow.u) * scaleX;
      v[index] = interpolate(flow.v) * scaleY;
    }
  }
  return { u, v };
}


function estimateCoarseGlobalFlow(previous: GrayFrame, current: GrayFrame): FlowField {
  const { width, height } = previous;
  const u = new Float32Array(width * height);
  const v = new Float32Array(width * height);
  const radius = Math.max(2, Math.min(12, Math.floor(Math.min(width, height) / 5)));
  const margin = radius + 1;
  let bestCost = Number.POSITIVE_INFINITY;
  let bestX = 0;
  let bestY = 0;
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      let cost = 0;
      let weight = 0;
      for (let y = margin; y < height - margin; y += 1) {
        const previousRow = y * width;
        const currentRow = (y + dy) * width;
        for (let x = margin; x < width - margin; x += 1) {
          const difference = Math.abs(previous.pixels[previousRow + x] - current.pixels[currentRow + x + dx]);
          // Suppress flat, unchanged background regions and weight visible texture.
          const left = previous.pixels[previousRow + x - 1];
          const right = previous.pixels[previousRow + x + 1];
          const up = previous.pixels[previousRow + x - width];
          const down = previous.pixels[previousRow + x + width];
          const texture = Math.min(1, (Math.abs(right - left) + Math.abs(down - up)) * 2.5);
          const sampleWeight = 0.12 + texture;
          cost += difference * sampleWeight;
          weight += sampleWeight;
        }
      }
      const normalized = cost / Math.max(1, weight);
      if (normalized < bestCost) { bestCost = normalized; bestX = dx; bestY = dy; }
    }
  }
  u.fill(bestX);
  v.fill(bestY);
  return { u, v };
}

function solveHornSchunck(previous: GrayFrame, current: GrayFrame, initial: FlowField | undefined, iterations: number): FlowField {
  const { width, height } = previous;
  const count = width * height;
  const ix = new Float32Array(count);
  const iy = new Float32Array(count);
  const it = new Float32Array(count);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const left = index - 1;
      const right = index + 1;
      const up = index - width;
      const down = index + width;
      ix[index] = ((previous.pixels[right] - previous.pixels[left]) + (current.pixels[right] - current.pixels[left])) * 0.25;
      iy[index] = ((previous.pixels[down] - previous.pixels[up]) + (current.pixels[down] - current.pixels[up])) * 0.25;
      it[index] = current.pixels[index] - previous.pixels[index];
    }
  }

  // Copy optional flow fields into fresh ArrayBuffers so the typed-array
  // backing-store types remain compatible across TS 5.7's ArrayBufferLike APIs.
  let u = initial ? new Float32Array(initial.u) : new Float32Array(count);
  let v = initial ? new Float32Array(initial.v) : new Float32Array(count);
  let nextU = new Float32Array(count);
  let nextV = new Float32Array(count);
  const alphaSquared = 0.018 * 0.018;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    nextU.set(u);
    nextV.set(v);
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const index = y * width + x;
        const averageU = (u[index - 1] + u[index + 1] + u[index - width] + u[index + width]) * 0.25;
        const averageV = (v[index - 1] + v[index + 1] + v[index - width] + v[index + width]) * 0.25;
        const gradientX = ix[index];
        const gradientY = iy[index];
        const correction = (gradientX * averageU + gradientY * averageV + it[index])
          / (alphaSquared + gradientX * gradientX + gradientY * gradientY);
        nextU[index] = Math.max(-16, Math.min(16, averageU - gradientX * correction));
        nextV[index] = Math.max(-16, Math.min(16, averageV - gradientY * correction));
      }
    }
    [u, nextU] = [nextU, u];
    [v, nextV] = [nextV, v];
  }
  return { u, v };
}

/**
 * Pyramidal dense Horn-Schunck optical flow. Frames are analysed on a bounded
 * 640x360 working grid by the caller; coarse-to-fine refinement helps track fast
 * stickman movement while the confidence-weighted summary remains bounded for QA.
 */
export function estimateOpticalFlowMotion(
  previous: Uint8ClampedArray | Uint8Array,
  current: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  fromFrame = 0,
  toFrame = 1,
  iterations = 18
): FrameMotionMetric {
  const validDimensions = Number.isInteger(width) && Number.isInteger(height) && width >= 12 && height >= 12 && width <= 1024 && height <= 1024;
  const expectedLength = width * height * 4;
  if (!validDimensions || previous.length !== expectedLength || current.length !== expectedLength) {
    return { fromFrame, toFrame, dx: 0, dy: 0, magnitude: 0, confidence: 0, gridPoints: 0 };
  }

  const count = width * height;
  const prevGray = new Float32Array(count);
  const currGray = new Float32Array(count);
  const toGray = (data: Uint8ClampedArray | Uint8Array, index: number) =>
    (data[index] * 0.299 + data[index + 1] * 0.587 + data[index + 2] * 0.114) / 255;
  for (let index = 0; index < count; index += 1) {
    const rgbaIndex = index * 4;
    prevGray[index] = toGray(previous, rgbaIndex);
    currGray[index] = toGray(current, rgbaIndex);
  }

  const previousPyramid = createGrayPyramid({ width, height, pixels: prevGray });
  const currentPyramid = createGrayPyramid({ width, height, pixels: currGray });
  let flow: FlowField | undefined;
  for (let level = previousPyramid.length - 1; level >= 0; level -= 1) {
    const previousLevel = previousPyramid[level];
    const currentLevel = currentPyramid[level];
    if (!currentLevel || previousLevel.width !== currentLevel.width || previousLevel.height !== currentLevel.height) continue;
    if (flow) {
      const sourceLevel = previousPyramid[level + 1];
      flow = upsampleFlow(flow, sourceLevel.width, sourceLevel.height, previousLevel.width, previousLevel.height);
    } else {
      flow = estimateCoarseGlobalFlow(previousLevel, currentLevel);
    }
    const loopCount = Math.max(4, Math.min(32, Math.floor(iterations) || 18));
    flow = solveHornSchunck(previousLevel, currentLevel, flow, loopCount);
  }

  if (!flow) return { fromFrame, toFrame, dx: 0, dy: 0, magnitude: 0, confidence: 0, gridPoints: 0 };
  let weightedX = 0;
  let weightedY = 0;
  let totalWeight = 0;
  let residualTotal = 0;
  let gridPoints = 0;
  const sampleStep = Math.max(2, Math.floor(Math.min(width, height) / 24));
  for (let y = 2; y < height - 2; y += sampleStep) {
    for (let x = 2; x < width - 2; x += sampleStep) {
      const index = y * width + x;
      const gradientX = (prevGray[index + 1] - prevGray[index - 1] + currGray[index + 1] - currGray[index - 1]) * 0.25;
      const gradientY = (prevGray[index + width] - prevGray[index - width] + currGray[index + width] - currGray[index - width]) * 0.25;
      const temporal = currGray[index] - prevGray[index];
      const gradient = Math.hypot(gradientX, gradientY);
      const speed = Math.hypot(flow.u[index], flow.v[index]);
      if (gradient < 0.006 || speed < 0.025) continue;
      const weight = Math.min(1, gradient * 18);
      weightedX += flow.u[index] * weight;
      weightedY += flow.v[index] * weight;
      totalWeight += weight;
      const residual = Math.abs(gradientX * flow.u[index] + gradientY * flow.v[index] + temporal);
      residualTotal += residual;
      gridPoints += 1;
    }
  }

  if (gridPoints === 0 || totalWeight <= 0) {
    return { fromFrame, toFrame, dx: 0, dy: 0, magnitude: 0, confidence: 0, gridPoints: 0 };
  }
  const rawX = weightedX / totalWeight;
  const rawY = weightedY / totalWeight;
  const dx = Math.max(-16, Math.min(16, rawX));
  const dy = Math.max(-16, Math.min(16, rawY));
  const magnitude = Math.min(24, Math.hypot(dx, dy));
  const coverage = Math.min(1, gridPoints / 48);
  const averageResidual = residualTotal / gridPoints;
  const fit = Math.max(0, Math.min(1, 1 - averageResidual / 0.22));
  const confidence = Math.max(0, Math.min(1, coverage * fit));
  return {
    fromFrame,
    toFrame,
    dx: Number(dx.toFixed(2)),
    dy: Number(dy.toFixed(2)),
    magnitude: Number(magnitude.toFixed(2)),
    confidence: Number(confidence.toFixed(3)),
    gridPoints
  };
}
