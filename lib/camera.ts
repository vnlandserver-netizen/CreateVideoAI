export const CAMERA_SHOTS = ["extreme-wide", "wide", "medium", "close-up", "extreme-close-up"] as const;
export const CAMERA_ANGLES = ["eye-level", "low-angle", "high-angle", "overhead", "dutch"] as const;
export const CAMERA_MOVES = ["static", "pan", "track", "push-in", "pull-out", "whip-pan", "tilt", "shake"] as const;
export type CameraShot = typeof CAMERA_SHOTS[number];
export type CameraAngle = typeof CAMERA_ANGLES[number];
export type CameraMove = typeof CAMERA_MOVES[number];

export interface CameraKeyframe {
  frame: number;
  x: number;
  y: number;
  zoom: number;
  roll: number;
  shot: CameraShot;
  angle: CameraAngle;
  move: CameraMove;
  /** True perspective camera orientation applied to the flattened 2D stage plane. */
  yaw?: number;
  pitch?: number;
  focalLength?: number;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  roll: number;
  shot: CameraShot;
  angle: CameraAngle;
  /** Previous angle plus a continuous blend prevents mid-transition camera pops. */
  angleFrom: CameraAngle;
  angleBlend: number;
  move: CameraMove;
  /** Short deterministic impact pulse around a key whose incoming move is shake. */
  shakeAmount: number;
  yaw: number;
  pitch: number;
  focalLength: number;
}

export const SHOT_ZOOM: Record<CameraShot, number> = {
  "extreme-wide": 0.72, wide: 1, medium: 1.18, "close-up": 1.48, "extreme-close-up": 1.82
};

export const DEFAULT_CAMERA_STATE: CameraState = {
  x: 480, y: 270, zoom: 1, roll: 0, shot: "wide", angle: "eye-level", angleFrom: "eye-level", angleBlend: 1, move: "static", shakeAmount: 0, yaw: 0, pitch: 0, focalLength: 1000
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const smoothstep = (value: number) => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };
const quinticInOut = (value: number) => {
  const t = clamp(value, 0, 1);
  return t < 0.5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2;
};

export function evaluateCamera(keyframes: CameraKeyframe[] | undefined, frame: number): CameraState {
  if (!keyframes?.length) return { ...DEFAULT_CAMERA_STATE };
  const ordered = [...keyframes]
    .filter((key) => Number.isFinite(key.frame) && Number.isFinite(key.x) && Number.isFinite(key.y)
      && Number.isFinite(key.zoom) && Number.isFinite(key.roll))
    .sort((a, b) => a.frame - b.frame);
  if (!ordered.length) return { ...DEFAULT_CAMERA_STATE };
  const shakeAmount = clamp(ordered.reduce((amount, key) => {
    if (key.move !== "shake") return amount;
    // A shake key is an impact accent, not an instruction to shake for the
    // entire preceding camera transition. Use a short 8-frame pulse around it.
    const pulse = 1 - Math.abs(frame - key.frame) / 8;
    return Math.max(amount, pulse);
  }, 0), 0, 1);
  const first = ordered[0];
  if (frame <= first.frame) return { x: first.x, y: first.y, zoom: first.zoom, roll: first.roll, shot: first.shot, angle: first.angle, angleFrom: first.angle, angleBlend: 1, move: first.move, shakeAmount, yaw: clamp(first.yaw ?? 0, -70, 70), pitch: clamp(first.pitch ?? 0, -65, 65), focalLength: clamp(first.focalLength ?? 1000, 500, 1800) };
  let left = first;
  for (let index = 1; index < ordered.length; index += 1) {
    const right = ordered[index];
    if (frame <= right.frame) {
      const rawProgress = clamp((frame - left.frame) / Math.max(1, right.frame - left.frame), 0, 1);
      const transitionMove = right.move;
      const progress = transitionMove === "static" && rawProgress < 1
        ? 0
        : transitionMove === "whip-pan" ? quinticInOut(rawProgress) : smoothstep(rawProgress);
      return {
        x: left.x + (right.x - left.x) * progress,
        y: left.y + (right.y - left.y) * progress,
        zoom: left.zoom + (right.zoom - left.zoom) * progress,
        roll: left.roll + (right.roll - left.roll) * progress,
        shot: progress < 0.5 ? left.shot : right.shot,
        angle: progress < 0.5 ? left.angle : right.angle,
        angleFrom: left.angle,
        angleBlend: progress,
        move: transitionMove,
        shakeAmount,
        yaw: (left.yaw ?? 0) + ((right.yaw ?? 0) - (left.yaw ?? 0)) * progress,
        pitch: (left.pitch ?? 0) + ((right.pitch ?? 0) - (left.pitch ?? 0)) * progress,
        focalLength: (left.focalLength ?? 1000) + ((right.focalLength ?? 1000) - (left.focalLength ?? 1000)) * progress
      };
    }
    left = right;
  }
  return { x: left.x, y: left.y, zoom: left.zoom, roll: left.roll, shot: left.shot, angle: left.angle, angleFrom: left.angle, angleBlend: 1, move: "static", shakeAmount, yaw: clamp(left.yaw ?? 0, -70, 70), pitch: clamp(left.pitch ?? 0, -65, 65), focalLength: clamp(left.focalLength ?? 1000, 500, 1800) };
}

interface CameraMatrix { a: number; b: number; c: number; d: number; e: number; f: number; }

/**
 * Build the affine 2D camera projection in logical 960x540 coordinates.
 * Low/high/overhead are deliberate 2D perspective cheats, not a 3D orbit.
 */
function getCameraMatrix(camera: CameraState, frame = 0): CameraMatrix {
  const fromAngle = camera.angleFrom ?? camera.angle;
  const angleBlend = clamp(Number.isFinite(camera.angleBlend) ? camera.angleBlend : 1, 0, 1);
  const rollFrom = fromAngle === "dutch" && Math.abs(camera.roll) < 0.01 ? 5 : camera.roll;
  const rollTo = camera.angle === "dutch" && Math.abs(camera.roll) < 0.01 ? 5 : camera.roll;
  const angleRoll = rollFrom + (rollTo - rollFrom) * angleBlend;
  const radians = (angleRoll * Math.PI) / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const projectionFor = (angle: CameraAngle) => {
    if (angle === "low-angle") return { b: 0.025, d: 0.94 };
    if (angle === "high-angle") return { b: -0.025, d: 1.04 };
    if (angle === "overhead") return { b: 0.012, d: 0.78 };
    return { b: 0, d: 1 };
  };
  const fromProjection = projectionFor(fromAngle);
  const toProjection = projectionFor(camera.angle);
  const angleA = 1;
  const angleB = fromProjection.b + (toProjection.b - fromProjection.b) * angleBlend;
  const angleC = 0;
  const angleD = fromProjection.d + (toProjection.d - fromProjection.d) * angleBlend;
  const zoom = clamp(Number.isFinite(camera.zoom) ? camera.zoom : 1, 0.1, 4);
  // A * R, followed by zoom. Canvas uses x'=a*x+c*y+e, y'=b*x+d*y+f.
  const a = zoom * (angleA * cosine + angleC * sine);
  const c = zoom * (-angleA * sine + angleC * cosine);
  const b = zoom * (angleB * cosine + angleD * sine);
  const d = zoom * (-angleB * sine + angleD * cosine);
  const shakeStrength = clamp(Number.isFinite(camera.shakeAmount) ? camera.shakeAmount : 0, 0, 1);
  const shakeX = shakeStrength * (Math.sin(frame * 1.71) * 4.2 + Math.sin(frame * 3.13) * 1.6);
  const shakeY = shakeStrength * Math.cos(frame * 1.93) * 3.4;
  return {
    a, b, c, d,
    e: 480 - a * camera.x - c * camera.y + shakeX,
    f: 270 - b * camera.x - d * camera.y + shakeY
  };
}

/** Apply camera framing, angle cheat, roll, zoom and deterministic shake. */
export function applyCameraTransform(ctx: CanvasRenderingContext2D, camera: CameraState, frame = 0): void {
  const matrix = getCameraMatrix(camera, frame);
  ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
}

/** Project a world-space point into visible 960x540 canvas coordinates. */
export function cameraWorldToScreen(point: { x: number; y: number }, camera: CameraState, frame = 0): { x: number; y: number } {
  return cameraWorldToScreen3D(point, camera, frame);
}

/** Convert pointer coordinates from the visible canvas back into world coordinates. */
export function cameraScreenToWorld(point: { x: number; y: number }, camera: CameraState, frame = 0): { x: number; y: number } {
  return cameraScreenToWorld3D(point, camera, frame);
}

export function normalizeCameraKeyframes(keyframes: CameraKeyframe[] | undefined, durationFrames: number): CameraKeyframe[] {
  if (!keyframes?.length) return [];
  const seen = new Map<number, CameraKeyframe>();
  for (const key of keyframes) {
    if (!Number.isFinite(key.frame) || !Number.isFinite(key.x) || !Number.isFinite(key.y)
      || !Number.isFinite(key.zoom) || !Number.isFinite(key.roll)
      || (key.yaw !== undefined && !Number.isFinite(key.yaw)) || (key.pitch !== undefined && !Number.isFinite(key.pitch))
      || (key.focalLength !== undefined && !Number.isFinite(key.focalLength))
      || !CAMERA_SHOTS.includes(key.shot) || !CAMERA_ANGLES.includes(key.angle) || !CAMERA_MOVES.includes(key.move)) continue;
    const frame = clamp(Math.round(key.frame), 0, Math.max(0, durationFrames));
    seen.set(frame, {
      ...key,
      frame,
      x: clamp(key.x, -300, 1260),
      y: clamp(key.y, -200, 740),
      zoom: clamp(key.zoom, 0.55, 2.2),
      roll: clamp(key.roll, -20, 20),
      yaw: clamp(key.yaw ?? 0, -70, 70),
      pitch: clamp(key.pitch ?? 0, -65, 65),
      focalLength: clamp(key.focalLength ?? 1000, 500, 1800)
    });
  }
  return [...seen.values()].sort((a, b) => a.frame - b.frame);
}

/** A camera timeline must cover the first and last rendered frame of a scene. */
export function cameraTimelineSpansScene(keyframes: CameraKeyframe[] | undefined, durationFrames: number): boolean {
  if (!keyframes || keyframes.length < 2 || !Number.isInteger(durationFrames) || durationFrames < 2) return false;
  const ordered = [...keyframes].sort((a, b) => a.frame - b.frame);
  const frames = ordered.map((key) => key.frame);
  return frames[0] === 0
    && frames[frames.length - 1] === durationFrames - 1
    && new Set(frames).size === frames.length
    && frames.every((frame) => Number.isInteger(frame) && frame >= 0 && frame < durationFrames);
}


/** Project a point on the stage plane through a perspective camera. The scene is a 2.5D
 * layer; yaw/pitch are genuine pinhole-camera rotations rather than 2D shear cheats. */
export function projectStagePoint(point: { x: number; y: number }, camera: CameraState): { x: number; y: number } {
  const yaw = (clamp(camera.yaw, -70, 70) * Math.PI) / 180;
  const pitch = (clamp(camera.pitch, -65, 65) * Math.PI) / 180;
  const distance = 1000;
  const focal = clamp(camera.focalLength, 500, 1800);
  const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
  const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
  const cameraPosition = { x: sinYaw * cosPitch * distance, y: sinPitch * distance, z: cosYaw * cosPitch * distance };
  const right = { x: cosYaw, y: 0, z: -sinYaw };
  const up = { x: -sinYaw * sinPitch, y: cosPitch, z: -cosYaw * sinPitch };
  const forward = { x: -sinYaw * cosPitch, y: -sinPitch, z: -cosYaw * cosPitch };
  const relative = { x: point.x - 480 - cameraPosition.x, y: 270 - point.y - cameraPosition.y, z: -cameraPosition.z };
  const depth = relative.x * forward.x + relative.y * forward.y + relative.z * forward.z;
  if (!Number.isFinite(depth) || depth < 40) return { x: Number.NaN, y: Number.NaN };
  const cameraX = relative.x * right.x + relative.y * right.y + relative.z * right.z;
  const cameraY = relative.x * up.x + relative.y * up.y + relative.z * up.z;
  return { x: 480 + focal * cameraX / depth, y: 270 - focal * cameraY / depth };
}

/** Inverse ray/plane intersection used for rig dragging through the 3D camera. */
export function unprojectStagePoint(point: { x: number; y: number }, camera: CameraState): { x: number; y: number } {
  const yaw = (clamp(camera.yaw, -70, 70) * Math.PI) / 180;
  const pitch = (clamp(camera.pitch, -65, 65) * Math.PI) / 180;
  const distance = 1000;
  const focal = clamp(camera.focalLength, 500, 1800);
  const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
  const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
  const origin = { x: sinYaw * cosPitch * distance, y: sinPitch * distance, z: cosYaw * cosPitch * distance };
  const right = { x: cosYaw, y: 0, z: -sinYaw };
  const up = { x: -sinYaw * sinPitch, y: cosPitch, z: -cosYaw * sinPitch };
  const forward = { x: -sinYaw * cosPitch, y: -sinPitch, z: -cosYaw * cosPitch };
  const dx = (point.x - 480) / focal;
  const dy = -(point.y - 270) / focal;
  const ray = {
    x: forward.x + right.x * dx + up.x * dy,
    y: forward.y + right.y * dx + up.y * dy,
    z: forward.z + right.z * dx + up.z * dy
  };
  if (Math.abs(ray.z) < 1e-8) return { x: 480, y: 270 };
  const t = -origin.z / ray.z;
  if (!Number.isFinite(t) || t <= 0) return { x: 480, y: 270 };
  const worldX = origin.x + ray.x * t;
  const worldY = origin.y + ray.y * t;
  return { x: 480 + worldX, y: 270 - worldY };
}

/** Full world -> screen projection, including both the established framing and perspective camera. */
export function cameraWorldToScreen3D(point: { x: number; y: number }, camera: CameraState, frame = 0): { x: number; y: number } {
  const matrix = getCameraMatrix(camera, frame);
  const stage = { x: matrix.a * point.x + matrix.c * point.y + matrix.e, y: matrix.b * point.x + matrix.d * point.y + matrix.f };
  return projectStagePoint(stage, camera);
}

/** Full screen -> world inverse used by pointer editing when perspective camera is active. */
export function cameraScreenToWorld3D(point: { x: number; y: number }, camera: CameraState, frame = 0): { x: number; y: number } {
  const stage = unprojectStagePoint(point, camera);
  const matrix = getCameraMatrix(camera, frame);
  const determinant = matrix.a * matrix.d - matrix.b * matrix.c;
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-8) return { x: camera.x, y: camera.y };
  const screenX = stage.x - matrix.e;
  const screenY = stage.y - matrix.f;
  return { x: (matrix.d * screenX - matrix.c * screenY) / determinant, y: (-matrix.b * screenX + matrix.a * screenY) / determinant };
}
