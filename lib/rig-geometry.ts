import type { CharacterId, CharacterProportions, CharacterProportionSet, ResolvedCharacterProportions, FootLocks, RigHandleId, RigPose } from "@/lib/types";

export interface Vec2 { x: number; y: number }
export interface RigGeometry {
  root: Vec2; hip: Vec2; shoulder: Vec2; neck: Vec2; leftShoulder: Vec2; rightShoulder: Vec2; head: Vec2;
  leftElbow: Vec2; leftHand: Vec2; rightElbow: Vec2; rightHand: Vec2;
  leftKnee: Vec2; leftFoot: Vec2; leftToe: Vec2; rightKnee: Vec2; rightFoot: Vec2; rightToe: Vec2;
}
export interface RigSegment { id: string; a: Vec2; b: Vec2; radius: number }
export interface RigCollision { id: string; point: Vec2; distance: number; segments: [string, string] }

const DEG = Math.PI / 180;
const ARM_UPPER = 41;
const ARM_LOWER = 34;
const LEG_UPPER = 44;
const LEG_LOWER = 44;
export const DEFAULT_CHARACTER_PROPORTIONS: CharacterProportionSet = {
  vector: { headScale: 0.98, torsoScale: 1.02, armScale: 1, legScale: 1.04, limbScale: 0.88, upperArmScale: 1.02, forearmScale: 1.03, upperLegScale: 1.02, lowerLegScale: 1.06, shoulderWidth: 0.92, handScale: 0.96, footScale: 0.94, neckScale: 0.9 },
  raze: { headScale: 1.02, torsoScale: 1.08, armScale: 1.12, legScale: 1.08, limbScale: 1.08, upperArmScale: 1.12, forearmScale: 1.08, upperLegScale: 1.12, lowerLegScale: 1.05, shoulderWidth: 1.2, handScale: 1.12, footScale: 1.1, neckScale: 1.04 }
};
export function normalizeCharacterProportions(value?: Partial<CharacterProportions>, actor: CharacterId = "vector"): ResolvedCharacterProportions {
  const fallback = DEFAULT_CHARACTER_PROPORTIONS[actor];
  const clampScale = (input: unknown, base: number) => typeof input === "number" && Number.isFinite(input) ? Math.max(0.65, Math.min(1.45, input)) : base;
  return {
    headScale: clampScale(value?.headScale, fallback.headScale),
    torsoScale: clampScale(value?.torsoScale, fallback.torsoScale),
    armScale: clampScale(value?.armScale, fallback.armScale),
    legScale: clampScale(value?.legScale, fallback.legScale),
    limbScale: clampScale(value?.limbScale, fallback.limbScale),
    upperArmScale: clampScale(value?.upperArmScale, fallback.upperArmScale ?? 1),
    forearmScale: clampScale(value?.forearmScale, fallback.forearmScale ?? 1),
    upperLegScale: clampScale(value?.upperLegScale, fallback.upperLegScale ?? 1),
    lowerLegScale: clampScale(value?.lowerLegScale, fallback.lowerLegScale ?? 1),
    shoulderWidth: clampScale(value?.shoulderWidth, fallback.shoulderWidth ?? 1),
    handScale: clampScale(value?.handScale, fallback.handScale ?? 1),
    footScale: clampScale(value?.footScale, fallback.footScale ?? 1),
    neckScale: clampScale(value?.neckScale, fallback.neckScale ?? 1)
  };
}
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
const mul = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, y: a.y * k });
const length = (a: Vec2) => Math.hypot(a.x, a.y);
const isFiniteVec2 = (point: Vec2): boolean => Number.isFinite(point.x) && Number.isFinite(point.y);
const isFiniteRigPose = (pose: RigPose): boolean =>
  Object.entries(pose).every(([key, value]) => key === "facing" ? value === 1 || value === -1 : typeof value === "number" && Number.isFinite(value));

export function resolveRigFacing(pose: RigPose, actor: CharacterId): 1 | -1 {
  return pose.facing === 1 || pose.facing === -1 ? pose.facing : actor === "vector" ? 1 : -1;
}

function rotate(point: Vec2, degrees: number): Vec2 {
  const angle = degrees * DEG;
  return { x: point.x * Math.cos(angle) - point.y * Math.sin(angle), y: point.x * Math.sin(angle) + point.y * Math.cos(angle) };
}

function transformLocal(root: Vec2, local: Vec2, facing: number, rotation: number): Vec2 {
  const transformed = rotate({ x: local.x * facing, y: local.y }, rotation);
  return add(root, transformed);
}

function rigPoint(origin: Vec2, angleDegrees: number, segmentLength: number, facing: number, rotation: number): Vec2 {
  const local = { x: Math.sin(angleDegrees * DEG) * segmentLength * facing, y: Math.cos(angleDegrees * DEG) * segmentLength };
  return add(origin, rotate(local, rotation));
}

/** Convert a world-space point into the undeformed rig space used by IK. */
export function undeformRigPoint(point: Vec2, pose: RigPose): Vec2 {
  const root = { x: pose.rootX, y: pose.rootY };
  const sx = clamp(pose.deformX ?? 1, 0.78, 1.24);
  const sy = clamp(pose.deformY ?? 1, 0.78, 1.24);
  const local = rotate(sub(point, root), -pose.rootRotation);
  return add(root, rotate({ x: local.x / sx, y: local.y / sy }, pose.rootRotation));
}

function deformRigPoint(point: Vec2, pose: RigPose): Vec2 {
  const root = { x: pose.rootX, y: pose.rootY };
  const sx = clamp(pose.deformX ?? 1, 0.78, 1.24);
  const sy = clamp(pose.deformY ?? 1, 0.78, 1.24);
  const local = rotate(sub(point, root), -pose.rootRotation);
  return add(root, rotate({ x: local.x * sx, y: local.y * sy }, pose.rootRotation));
}

export function getRigGeometry(pose: RigPose, actor: CharacterId, proportions?: CharacterProportions): RigGeometry {
  const dimensions = normalizeCharacterProportions(proportions, actor);
  const facing = resolveRigFacing(pose, actor);
  const root = { x: pose.rootX, y: pose.rootY };
  const hip = transformLocal(root, { x: 0, y: -86 * dimensions.torsoScale }, facing, pose.rootRotation + (pose.pelvisRotation ?? 0));
  const shoulderBase = transformLocal(root, { x: 0, y: -(86 + 53 * dimensions.torsoScale) }, facing, pose.rootRotation);
  const spineRotation = pose.spineRotation ?? 0;
  const upperBodyRotation = pose.rootRotation + spineRotation + pose.torsoRotation;
  const torsoBend = clamp(Number.isFinite(pose.torsoBend) ? pose.torsoBend as number : 0, -32, 32);
  const bendShift = clamp(Math.tan(torsoBend * DEG) * 20, -16, 16);
  const shoulderCenter = add(add(hip, rotate(sub(shoulderBase, hip), spineRotation + pose.torsoRotation)), rotate({ x: bendShift * facing, y: 0 }, upperBodyRotation));
  const shoulderWidth = 17 * dimensions.shoulderWidth * dimensions.torsoScale;
  const shoulderAxis = upperBodyRotation + clamp(pose.shoulderTilt ?? 0, -30, 30);
  const leftShoulder = add(shoulderCenter, rotate({ x: -shoulderWidth, y: 0 }, shoulderAxis));
  const rightShoulder = add(shoulderCenter, rotate({ x: shoulderWidth, y: 0 }, shoulderAxis));
  const neck = add(shoulderCenter, rotate({ x: 0, y: -12 * dimensions.neckScale }, upperBodyRotation + (pose.neckRotation ?? 0)));
  const head = add(neck, rotate({ x: 0, y: -42 * dimensions.headScale }, upperBodyRotation + (pose.neckRotation ?? 0) + pose.headRotation));
  const upperArmLength = (actor === "vector" ? 40 : 43) * dimensions.armScale * dimensions.upperArmScale;
  const forearmLength = ARM_LOWER * dimensions.armScale * dimensions.forearmScale;
  const leftElbow = rigPoint(leftShoulder, pose.leftUpperArm, upperArmLength, facing, upperBodyRotation);
  const rightElbow = rigPoint(rightShoulder, pose.rightUpperArm, upperArmLength, facing, upperBodyRotation);
  const leftHand = rigPoint(leftElbow, pose.leftForearm, forearmLength, facing, upperBodyRotation);
  const rightHand = rigPoint(rightElbow, pose.rightForearm, forearmLength, facing, upperBodyRotation);
  const legRotation = pose.rootRotation + (pose.pelvisRotation ?? 0);
  const leftKnee = rigPoint(hip, pose.leftThigh, LEG_UPPER * dimensions.legScale * dimensions.upperLegScale, facing, legRotation);
  const rightKnee = rigPoint(hip, pose.rightThigh, LEG_UPPER * dimensions.legScale * dimensions.upperLegScale, facing, legRotation);
  const leftFoot = rigPoint(leftKnee, pose.leftShin, LEG_LOWER * dimensions.legScale * dimensions.lowerLegScale, facing, legRotation);
  const rightFoot = rigPoint(rightKnee, pose.rightShin, LEG_LOWER * dimensions.legScale * dimensions.lowerLegScale, facing, legRotation);
  const leftToe = rigPoint(leftFoot, 90 + (pose.leftFootRoll ?? 0) + (pose.leftToeAngle ?? 0) + (pose.leftAnkleRotation ?? 0), 18 * dimensions.legScale * dimensions.footScale, facing, legRotation);
  const rightToe = rigPoint(rightFoot, 90 + (pose.rightFootRoll ?? 0) + (pose.rightToeAngle ?? 0) + (pose.rightAnkleRotation ?? 0), 18 * dimensions.legScale * dimensions.footScale, facing, legRotation);
  const raw: RigGeometry = { root, hip, shoulder: shoulderCenter, neck, leftShoulder, rightShoulder, head, leftElbow, leftHand, rightElbow, rightHand, leftKnee, leftFoot, leftToe, rightKnee, rightFoot, rightToe };
  if ((pose.deformX ?? 1) === 1 && (pose.deformY ?? 1) === 1) return raw;
  return Object.fromEntries(Object.entries(raw).map(([key, point]) => [key, key === "root" ? point : deformRigPoint(point, pose)])) as unknown as RigGeometry;
}

function normalizeAngle(angle: number): number {
  const normalized = ((angle + 180) % 360 + 360) % 360 - 180;
  return normalized === -180 && angle > 0 ? 180 : normalized;
}

function circularDifference(a: number, b: number): number {
  return Math.abs(normalizeAngle(a - b));
}

/** Solve a two-segment chain using absolute segment angles in the rig's local frame. */
export function solveTwoBoneAngles(origin: Vec2, target: Vec2, upperLength: number, lowerLength: number, facing: number, rotation: number, preferredUpper: number, preferredLower = 0): [number, number] {
  if (!isFiniteVec2(origin) || !isFiniteVec2(target)
    || !Number.isFinite(upperLength) || upperLength <= 0
    || !Number.isFinite(lowerLength) || lowerLength <= 0
    || !Number.isFinite(facing) || !Number.isFinite(rotation)) {
    return [clamp(Number.isFinite(preferredUpper) ? preferredUpper : 0, -170, 170), clamp(Number.isFinite(preferredLower) ? preferredLower : 0, -170, 170)];
  }
  const local = rotate(sub(target, origin), -rotation);
  local.x *= facing;
  const rawDistance = length(local);
  const minReach = Math.abs(upperLength - lowerLength) + 0.001;
  const maxReach = upperLength + lowerLength - 0.001;
  const distance = clamp(rawDistance, minReach, maxReach);
  const targetAngle = Math.atan2(local.x, local.y);
  const cosine = clamp((upperLength * upperLength + distance * distance - lowerLength * lowerLength) / (2 * upperLength * distance), -1, 1);
  const offset = Math.acos(cosine);
  const candidates = [targetAngle + offset, targetAngle - offset];
  let best: { upper: number; lower: number; cost: number } | null = null;
  for (const upperRad of candidates) {
    const elbow = { x: Math.sin(upperRad) * upperLength, y: Math.cos(upperRad) * upperLength };
    const remainder = { x: local.x - elbow.x, y: local.y - elbow.y };
    const lowerRad = Math.atan2(remainder.x, remainder.y);
    const upper = upperRad / DEG;
    const lower = lowerRad / DEG;
    // Both joints describe the current bend branch. Looking only at the upper
    // segment can flip a planted knee/elbow to the alternate solution when the
    // target crosses the chain's centerline, producing a one-frame 90° snap.
    const cost = circularDifference(upper, preferredUpper) + circularDifference(lower, preferredLower) * 0.35;
    if (!best || cost < best.cost) best = { upper, lower, cost };
  }
  return [clamp(normalizeAngle(best?.upper ?? preferredUpper), -170, 170), clamp(normalizeAngle(best?.lower ?? 0), -170, 170)];
}

export function solveArmToTarget(pose: RigPose, actor: CharacterId, side: "left" | "right", target: Vec2, proportions?: CharacterProportions): RigPose {
  if (!isFiniteRigPose(pose) || !isFiniteVec2(target)) return { ...pose };
  const dimensions = normalizeCharacterProportions(proportions, actor);
  const geometry = getRigGeometry(pose, actor, dimensions);
  const facing = resolveRigFacing(pose, actor);
  const upperKey = side === "left" ? "leftUpperArm" : "rightUpperArm";
  const lowerKey = side === "left" ? "leftForearm" : "rightForearm";
  const lengths = [(actor === "vector" ? 40 : 43) * dimensions.armScale * dimensions.upperArmScale, ARM_LOWER * dimensions.armScale * dimensions.forearmScale] as const;
  const origin = undeformRigPoint(side === "left" ? geometry.leftShoulder : geometry.rightShoulder, pose);
  const localTarget = undeformRigPoint(target, pose);
  const [upper, lower] = solveTwoBoneAngles(origin, localTarget, lengths[0], lengths[1], facing, pose.rootRotation + (pose.spineRotation ?? 0) + pose.torsoRotation, pose[upperKey], pose[lowerKey]);
  // Keep IK output inside its anatomical reach range; the editor permits a full cyclic ±180° value for authored keyframes.
  return { ...pose, [upperKey]: clamp(upper, -160, 160), [lowerKey]: clamp(lower, -160, 160) };
}

export function solveLegToTarget(
  pose: RigPose,
  actor: CharacterId,
  side: "left" | "right",
  target: Vec2,
  proportions?: CharacterProportions,
  preferredPose?: RigPose
): RigPose {
  if (!isFiniteRigPose(pose) || !isFiniteVec2(target)) return { ...pose };
  const dimensions = normalizeCharacterProportions(proportions, actor);
  const geometry = getRigGeometry(pose, actor, dimensions);
  const facing = resolveRigFacing(pose, actor);
  const upperKey = side === "left" ? "leftThigh" : "rightThigh";
  const lowerKey = side === "left" ? "leftShin" : "rightShin";
  const origin = undeformRigPoint(geometry.hip, pose);
  const localTarget = undeformRigPoint(target, pose);
  const [upper, lower] = solveTwoBoneAngles(
    origin, localTarget,
    LEG_UPPER * dimensions.legScale * dimensions.upperLegScale,
    LEG_LOWER * dimensions.legScale * dimensions.lowerLegScale,
    facing, pose.rootRotation + (pose.pelvisRotation ?? 0),
    preferredPose?.[upperKey] ?? pose[upperKey],
    preferredPose?.[lowerKey] ?? pose[lowerKey]
  );
  // Keep IK output inside the narrower anatomical leg reach range; authored cyclic keys remain editable up to ±180°.
  return { ...pose, [upperKey]: clamp(upper, -150, 150), [lowerKey]: clamp(lower, -150, 150) };
}

export function applyFootLocks(
  pose: RigPose,
  actor: CharacterId,
  locks?: FootLocks,
  proportions?: CharacterProportions,
  preferredPose?: RigPose
): RigPose {
  if (!locks) return pose;
  let next = pose;
  if (locks.leftFoot && isFiniteVec2(locks.leftFoot)) next = solveLegToTarget(next, actor, "left", locks.leftFoot, proportions, preferredPose);
  if (locks.rightFoot && isFiniteVec2(locks.rightFoot)) next = solveLegToTarget(next, actor, "right", locks.rightFoot, proportions, preferredPose);
  return next;
}

export function moveRigHandle(pose: RigPose, actor: CharacterId, handle: RigHandleId, target: Vec2, locks?: FootLocks, proportions?: CharacterProportions): RigPose {
  if (!isFiniteRigPose(pose) || !isFiniteVec2(target)) return { ...pose };
  const dimensions = normalizeCharacterProportions(proportions, actor);
  const geometry = getRigGeometry(pose, actor, dimensions);
  let next = { ...pose };
  if (handle === "root") {
    const requested = { ...next, rootX: clamp(target.x, 80, 880), rootY: clamp(target.y, 250, 460) };
    if (locks && (locks.leftFoot || locks.rightFoot)) {
      const origin = { x: pose.rootX, y: pose.rootY };
      const delta = { x: requested.rootX - origin.x, y: requested.rootY - origin.y };
      const isReachable = (progress: number) => {
        const candidate = { ...pose, rootX: origin.x + delta.x * progress, rootY: origin.y + delta.y * progress };
        const hip = undeformRigPoint(getRigGeometry(candidate, actor, dimensions).hip, candidate);
        return ([locks.leftFoot, locks.rightFoot].filter(Boolean) as Vec2[]).every((anchor) => {
          const distance = length(sub(undeformRigPoint(anchor, candidate), hip));
          return distance >= Math.abs(LEG_UPPER * dimensions.legScale * dimensions.upperLegScale - LEG_LOWER * dimensions.legScale * dimensions.lowerLegScale) + 0.01 && distance <= LEG_UPPER * dimensions.legScale * dimensions.upperLegScale + LEG_LOWER * dimensions.legScale * dimensions.lowerLegScale - 0.01;
        });
      };
      if (!isReachable(1)) {
        let low = 0;
        let high = 1;
        for (let index = 0; index < 18; index += 1) {
          const middle = (low + high) / 2;
          if (isReachable(middle)) low = middle; else high = middle;
        }
        requested.rootX = origin.x + delta.x * low;
        requested.rootY = origin.y + delta.y * low;
      }
    }
    return applyFootLocks(requested, actor, locks, dimensions);
  }
  if (handle === "head") {
    const neck = undeformRigPoint(geometry.neck, pose);
    const desiredTarget = undeformRigPoint(target, pose);
    const currentHead = undeformRigPoint(geometry.head, pose);
    const headVector = sub(desiredTarget, neck);
    const baseVector = sub(currentHead, neck);
    const desired = Math.atan2(headVector.y, headVector.x) / DEG;
    const baseline = Math.atan2(baseVector.y, baseVector.x) / DEG;
    next.headRotation = clamp(pose.headRotation + (desired - baseline), -90, 90);
    return applyFootLocks(next, actor, locks, dimensions);
  }
  if (handle === "leftElbow" || handle === "rightElbow") {
    const side = handle.startsWith("left") ? "left" : "right";
    const upperKey = side === "left" ? "leftUpperArm" : "rightUpperArm";
    const facing = resolveRigFacing(pose, actor);
    const delta = rotate(sub(undeformRigPoint(target, pose), undeformRigPoint(side === "left" ? geometry.leftShoulder : geometry.rightShoulder, pose)), -(pose.rootRotation + (pose.spineRotation ?? 0) + pose.torsoRotation));
    next[upperKey] = clamp(Math.atan2(delta.x * facing, delta.y) / DEG, -160, 160);
    return applyFootLocks(next, actor, locks, dimensions);
  }
  if (handle === "leftHand" || handle === "rightHand") {
    return applyFootLocks(solveArmToTarget(next, actor, handle.startsWith("left") ? "left" : "right", target, dimensions), actor, locks, dimensions);
  }
  if (handle === "leftKnee" || handle === "rightKnee") {
    const side = handle.startsWith("left") ? "left" : "right";
    const upperKey = side === "left" ? "leftThigh" : "rightThigh";
    const facing = resolveRigFacing(pose, actor);
    const delta = rotate(sub(undeformRigPoint(target, pose), undeformRigPoint(geometry.hip, pose)), -pose.rootRotation);
    next[upperKey] = clamp(Math.atan2(delta.x * facing, delta.y) / DEG, -150, 150);
    return applyFootLocks(next, actor, locks, dimensions);
  }
  if (handle === "leftFoot" || handle === "rightFoot") {
    return applyFootLocks(solveLegToTarget(next, actor, handle.startsWith("left") ? "left" : "right", target, dimensions), actor, locks, dimensions);
  }
  return next;
}

export function rigSegments(geometry: RigGeometry): RigSegment[] {
  return [
    { id: "torso", a: geometry.hip, b: geometry.shoulder, radius: 8 },
    { id: "neck", a: geometry.shoulder, b: geometry.neck, radius: 4 },
    { id: "leftUpperArm", a: geometry.leftShoulder, b: geometry.leftElbow, radius: 5.5 },
    { id: "leftForearm", a: geometry.leftElbow, b: geometry.leftHand, radius: 5 },
    { id: "rightUpperArm", a: geometry.rightShoulder, b: geometry.rightElbow, radius: 5.5 },
    { id: "rightForearm", a: geometry.rightElbow, b: geometry.rightHand, radius: 5 },
    { id: "leftThigh", a: geometry.hip, b: geometry.leftKnee, radius: 6 },
    { id: "leftShin", a: geometry.leftKnee, b: geometry.leftFoot, radius: 5.5 },
    { id: "rightThigh", a: geometry.hip, b: geometry.rightKnee, radius: 6 },
    { id: "rightShin", a: geometry.rightKnee, b: geometry.rightFoot, radius: 5.5 }
  ];
}

function closestPointOnSegment(point: Vec2, a: Vec2, b: Vec2): Vec2 {
  const ab = sub(b, a);
  const denominator = ab.x * ab.x + ab.y * ab.y || 1;
  const t = clamp(((point.x - a.x) * ab.x + (point.y - a.y) * ab.y) / denominator, 0, 1);
  return add(a, mul(ab, t));
}

function closestPointsOnSegments(p1: Vec2, q1: Vec2, p2: Vec2, q2: Vec2): [Vec2, Vec2] {
  const d1 = sub(q1, p1);
  const d2 = sub(q2, p2);
  const denominator = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(denominator) > 1e-8) {
    const delta = sub(p2, p1);
    const t = (delta.x * d2.y - delta.y * d2.x) / denominator;
    const u = (delta.x * d1.y - delta.y * d1.x) / denominator;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      const intersection = add(p1, mul(d1, t));
      return [intersection, intersection];
    }
  }
  const candidates: Array<[Vec2, Vec2]> = [
    [p1, closestPointOnSegment(p1, p2, q2)],
    [q1, closestPointOnSegment(q1, p2, q2)],
    [closestPointOnSegment(p2, p1, q1), p2],
    [closestPointOnSegment(q2, p1, q1), q2]
  ];
  candidates.sort((a, b) => length(sub(a[0], a[1])) - length(sub(b[0], b[1])));
  return candidates[0];
}

export function detectRigCollisions(vectorPose: RigPose, razePose: RigPose, proportions?: CharacterProportionSet): RigCollision[] {
  const vectorSegments = rigSegments(getRigGeometry(vectorPose, "vector", proportions?.vector));
  const razeSegments = rigSegments(getRigGeometry(razePose, "raze", proportions?.raze));
  const collisions: RigCollision[] = [];
  for (const first of vectorSegments) {
    for (const second of razeSegments) {
      const [pointA, pointB] = closestPointsOnSegments(first.a, first.b, second.a, second.b);
      const distance = length(sub(pointA, pointB));
      const threshold = first.radius + second.radius + 1.5;
      if (distance <= threshold) {
        collisions.push({
          id: `${first.id}:${second.id}`,
          point: mul(add(pointA, pointB), 0.5),
          distance,
          segments: [first.id, second.id]
        });
      }
    }
  }
  const vectorHead = getRigGeometry(vectorPose, "vector", proportions?.vector).head;
  const razeHead = getRigGeometry(razePose, "raze", proportions?.raze).head;
  const headDistance = length(sub(vectorHead, razeHead));
  if (headDistance <= 44) {
    collisions.push({ id: "head:head", point: mul(add(vectorHead, razeHead), 0.5), distance: headDistance, segments: ["vectorHead", "razeHead"] });
  }
  for (const [name, head, segments] of [["vectorHead", vectorHead, razeSegments], ["razeHead", razeHead, vectorSegments]] as const) {
    for (const segment of segments) {
      const nearest = closestPointOnSegment(head, segment.a, segment.b);
      const distance = length(sub(head, nearest));
      if (distance <= 25 + segment.radius) {
        collisions.push({ id: `${name}:${segment.id}`, point: mul(add(head, nearest), 0.5), distance, segments: [name, segment.id] });
      }
    }
  }
  return collisions;
}

export function nearestRigHandle(geometry: RigGeometry, point: Vec2, maxDistance = 20): { handle: RigHandleId; distance: number } | null {
  if (!isFiniteVec2(point) || !Number.isFinite(maxDistance) || maxDistance < 0) return null;
  const handles: Array<[RigHandleId, Vec2]> = [
    ["root", geometry.root], ["head", geometry.head],
    ["leftElbow", geometry.leftElbow], ["leftHand", geometry.leftHand],
    ["rightElbow", geometry.rightElbow], ["rightHand", geometry.rightHand],
    ["leftKnee", geometry.leftKnee], ["leftFoot", geometry.leftFoot],
    ["rightKnee", geometry.rightKnee], ["rightFoot", geometry.rightFoot]
  ];
  let nearest: { handle: RigHandleId; distance: number } | null = null;
  for (const [handle, location] of handles) {
    const distance = length(sub(location, point));
    if (distance <= maxDistance && (!nearest || distance < nearest.distance)) nearest = { handle, distance };
  }
  return nearest;
}
