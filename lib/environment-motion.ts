import type { EnvironmentJoint } from "@/lib/types";

/**
 * Deterministic environment motion helpers. All values are expressed in logical
 * 960x540 stage pixels and frame counts so preview and export remain frame-identical.
 */
export interface PropMotionState {
  x: number;
  y: number;
  rotation: number;
  opacity: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));


export interface RigidBody2D {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  velocityX: number;
  velocityY: number;
  /** Zero denotes an immovable environment body. */
  mass: number;
  awake?: boolean;
  /** Disabled bodies are hidden/non-solid until a build event or remain destroyed after a break event. */
  enabled?: boolean;
  rotation?: number;
  angularVelocity?: number;
  restitution?: number;
  friction?: number;
  /** Previous top-left position, populated by the deterministic stepper for CCD. */
  previousX?: number;
  previousY?: number;
  /** Force continuous collision handling even at low speed. */
  bullet?: boolean;
}

export interface ResolvedRigidBody2D extends RigidBody2D {
  contacts: string[];
}


export type RigidBodyJointType2D = EnvironmentJoint["type"];
export type RigidBodyJoint2D = EnvironmentJoint;

const rotateLocal = (point: { x: number; y: number } | undefined, angle: number) => {
  const x = Number.isFinite(point?.x) ? point!.x : 0;
  const y = Number.isFinite(point?.y) ? point!.y : 0;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  return { x: x * cosine - y * sine, y: x * sine + y * cosine };
};

function rigidBodiesOverlapObb(a: RigidBody2D, b: RigidBody2D): boolean {
  const angleA = a.rotation ?? 0;
  const angleB = b.rotation ?? 0;
  const axesA = [{ x: Math.cos(angleA), y: Math.sin(angleA) }, { x: -Math.sin(angleA), y: Math.cos(angleA) }];
  const axesB = [{ x: Math.cos(angleB), y: Math.sin(angleB) }, { x: -Math.sin(angleB), y: Math.cos(angleB) }];
  const centerAX = a.x + a.width / 2;
  const centerAY = a.y + a.height / 2;
  const centerBX = b.x + b.width / 2;
  const centerBY = b.y + b.height / 2;
  const deltaX = centerBX - centerAX;
  const deltaY = centerBY - centerAY;
  for (const axis of [...axesA, ...axesB]) {
    const radiusA = a.width / 2 * Math.abs(axis.x * axesA[0].x + axis.y * axesA[0].y)
      + a.height / 2 * Math.abs(axis.x * axesA[1].x + axis.y * axesA[1].y);
    const radiusB = b.width / 2 * Math.abs(axis.x * axesB[0].x + axis.y * axesB[0].y)
      + b.height / 2 * Math.abs(axis.x * axesB[1].x + axis.y * axesB[1].y);
    if (Math.abs(deltaX * axis.x + deltaY * axis.y) >= radiusA + radiusB) return false;
  }
  return true;
}

/**
 * Swept conservative-AABB time-of-impact handling. The broad phase uses the
 * circumscribed radius of each rotated box, so it may produce a harmless early
 * contact but cannot miss a fast translational pass through a thin obstacle.
 */
export function resolveSweptRigidBodyContacts(input: readonly RigidBody2D[]): ResolvedRigidBody2D[] {
  const bodies: ResolvedRigidBody2D[] = input.map((body) => ({ ...body, contacts: [...((body as ResolvedRigidBody2D).contacts ?? [])] }));
  const stable = bodies.slice().sort((a, b) => a.id.localeCompare(b.id));
  for (let leftIndex = 0; leftIndex < stable.length; leftIndex += 1) {
    const a = stable[leftIndex];
    if (a.enabled === false) continue;
    for (let rightIndex = leftIndex + 1; rightIndex < stable.length; rightIndex += 1) {
      const b = stable[rightIndex];
      if (b.enabled === false || (a.mass <= 0 && b.mass <= 0)) continue;
      const previousAX = Number.isFinite(a.previousX) ? a.previousX as number : a.x;
      const previousAY = Number.isFinite(a.previousY) ? a.previousY as number : a.y;
      const previousBX = Number.isFinite(b.previousX) ? b.previousX as number : b.x;
      const previousBY = Number.isFinite(b.previousY) ? b.previousY as number : b.y;
      const moveAX = a.x - previousAX;
      const moveAY = a.y - previousAY;
      const moveBX = b.x - previousBX;
      const moveBY = b.y - previousBY;
      const relativeMoveX = moveAX - moveBX;
      const relativeMoveY = moveAY - moveBY;
      const relativeSpeed = Math.hypot(relativeMoveX, relativeMoveY);
      const minimumExtent = Math.max(2, Math.min(a.width, a.height, b.width, b.height));
      if (!a.bullet && !b.bullet && relativeSpeed < minimumExtent * 0.55) continue;
      const previousCenterAX = previousAX + a.width / 2;
      const previousCenterAY = previousAY + a.height / 2;
      const previousCenterBX = previousBX + b.width / 2;
      const previousCenterBY = previousBY + b.height / 2;
      const deltaX = previousCenterAX - previousCenterBX;
      const deltaY = previousCenterAY - previousCenterBY;
      const radiusA = Math.hypot(a.width / 2, a.height / 2);
      const radiusB = Math.hypot(b.width / 2, b.height / 2);
      const extent = radiusA + radiusB;
      let entry = Number.NEGATIVE_INFINITY;
      let exit = Number.POSITIVE_INFINITY;
      let normalX = 0;
      let normalY = 0;
      let separated = false;
      for (const axis of ["x", "y"] as const) {
        const position = axis === "x" ? deltaX : deltaY;
        const velocity = axis === "x" ? relativeMoveX : relativeMoveY;
        if (Math.abs(velocity) < 0.000001) {
          if (Math.abs(position) > extent) { separated = true; break; }
          continue;
        }
        const first = (-extent - position) / velocity;
        const second = (extent - position) / velocity;
        const axisEntry = Math.min(first, second);
        const axisExit = Math.max(first, second);
        if (axisEntry > entry) {
          entry = axisEntry;
          const contactPosition = position + velocity * Math.max(0, axisEntry);
          normalX = axis === "x" ? (contactPosition >= 0 ? 1 : -1) : 0;
          normalY = axis === "y" ? (contactPosition >= 0 ? 1 : -1) : 0;
        }
        exit = Math.min(exit, axisExit);
        if (entry > exit) { separated = true; break; }
      }
      if (separated || !Number.isFinite(entry) || exit < 0 || entry > 1) continue;
      // Leave genuine end-overlap to the discrete OBB solver. A loose circle/AABB
      // test here would incorrectly discard diagonal swept hits near a corner.
      if (rigidBodiesOverlapObb(a, b)) continue;
      const time = clamp(entry, 0, 1);
      if (a.mass > 0) { a.x = previousAX + moveAX * time; a.y = previousAY + moveAY * time; }
      if (b.mass > 0) { b.x = previousBX + moveBX * time; b.y = previousBY + moveBY * time; }
      const inverseMassA = a.mass > 0 ? 1 / a.mass : 0;
      const inverseMassB = b.mass > 0 ? 1 / b.mass : 0;
      const inverseMass = inverseMassA + inverseMassB;
      const relativeVelocity = (a.velocityX - b.velocityX) * normalX + (a.velocityY - b.velocityY) * normalY;
      if (relativeVelocity < 0 && inverseMass > 0) {
        const restitution = clamp(Math.min(a.restitution ?? 0.18, b.restitution ?? 0.18), 0, 0.65);
        const impulse = -(1 + restitution) * relativeVelocity / inverseMass;
        a.velocityX += normalX * impulse * inverseMassA;
        a.velocityY += normalY * impulse * inverseMassA;
        b.velocityX -= normalX * impulse * inverseMassB;
        b.velocityY -= normalY * impulse * inverseMassB;
        const tangentX = -normalY;
        const tangentY = normalX;
        const tangentVelocity = (a.velocityX - b.velocityX) * tangentX + (a.velocityY - b.velocityY) * tangentY;
        const friction = clamp(Math.min(a.friction ?? 0.24, b.friction ?? 0.24), 0, 1);
        const frictionImpulse = clamp(-tangentVelocity / inverseMass, -impulse * friction, impulse * friction);
        a.velocityX += tangentX * frictionImpulse * inverseMassA;
        a.velocityY += tangentY * frictionImpulse * inverseMassA;
        b.velocityX -= tangentX * frictionImpulse * inverseMassB;
        b.velocityY -= tangentY * frictionImpulse * inverseMassB;
      }
      // Advance the unconsumed part of this frame with post-impact velocities.
      // This prevents a fast body from losing the entire remainder of its step.
      const remaining = 1 - time;
      if (a.mass > 0) { a.x += a.velocityX * remaining; a.y += a.velocityY * remaining; }
      if (b.mass > 0) { b.x += b.velocityX * remaining; b.y += b.velocityY * remaining; }
      a.awake = true;
      b.awake = true;
      if (!a.contacts.includes(b.id)) a.contacts.push(b.id);
      if (!b.contacts.includes(a.id)) b.contacts.push(a.id);
    }
  }
  return bodies;
}

/**
 * Iterative 2D constraint solver for distance, spring, revolute and weld joints.
 * Anchors are local to body centers; static bodies are supported with mass=0.
 */
export function solveRigidBodyJoints(
  input: readonly RigidBody2D[],
  joints: readonly RigidBodyJoint2D[],
  iterations = 6
): ResolvedRigidBody2D[] {
  const bodies = input.map((body) => ({ ...body, contacts: [...((body as ResolvedRigidBody2D).contacts ?? [])] }));
  const bodyById = new Map(bodies.map((body) => [body.id, body]));
  const activeJoints = joints.filter((joint) => joint.enabled !== false && joint.bodyA !== joint.bodyB)
    .slice().sort((a, b) => a.id.localeCompare(b.id));
  const passes = Math.round(clamp(Number.isFinite(iterations) ? iterations : 6, 1, 16));
  for (let pass = 0; pass < passes; pass += 1) {
    for (const joint of activeJoints) {
      const a = bodyById.get(joint.bodyA);
      const b = bodyById.get(joint.bodyB);
      if (!a || !b || a.enabled === false || b.enabled === false) continue;
      const angleA = a.rotation ?? 0;
      const angleB = b.rotation ?? 0;
      const localA = rotateLocal(joint.anchorA, angleA);
      const localB = rotateLocal(joint.anchorB, angleB);
      const anchorAX = a.x + a.width / 2 + localA.x;
      const anchorAY = a.y + a.height / 2 + localA.y;
      const anchorBX = b.x + b.width / 2 + localB.x;
      const anchorBY = b.y + b.height / 2 + localB.y;
      const deltaX = anchorBX - anchorAX;
      const deltaY = anchorBY - anchorAY;
      const distance = Math.hypot(deltaX, deltaY);
      const hasAnchorOffset = distance >= 0.0001;
      const normalX = hasAnchorOffset ? deltaX / distance : 0;
      const normalY = hasAnchorOffset ? deltaY / distance : 0;
      let targetDistance = distance;
      if (joint.type === "revolute" || joint.type === "weld") targetDistance = 0;
      else if (joint.type === "distance" || joint.type === "spring") targetDistance = Number.isFinite(joint.restLength) ? Math.max(0, joint.restLength as number) : distance;
      if (joint.type === "distance" || joint.type === "spring") {
        if (Number.isFinite(joint.minLength)) targetDistance = Math.max(targetDistance, joint.minLength as number);
        if (Number.isFinite(joint.maxLength)) targetDistance = Math.min(targetDistance, joint.maxLength as number);
      }
      const error = distance - targetDistance;
      const inverseMassA = a.mass > 0 ? 1 / a.mass : 0;
      const inverseMassB = b.mass > 0 ? 1 / b.mass : 0;
      const inverseMass = inverseMassA + inverseMassB;
      if (inverseMass <= 0) continue;
      const stiffness = clamp(Number.isFinite(joint.stiffness) ? joint.stiffness as number : joint.type === "spring" ? 0.24 : 0.82, 0.02, 1);
      if (hasAnchorOffset) {
        const correction = error * stiffness;
        a.x += normalX * correction * inverseMassA / inverseMass;
        a.y += normalY * correction * inverseMassA / inverseMass;
        b.x -= normalX * correction * inverseMassB / inverseMass;
        b.y -= normalY * correction * inverseMassB / inverseMass;
        const relativeVelocity = (b.velocityX - a.velocityX) * normalX + (b.velocityY - a.velocityY) * normalY;
        const damping = clamp(Number.isFinite(joint.damping) ? joint.damping as number : 0.35, 0, 1);
        const impulse = relativeVelocity * damping / inverseMass;
        a.velocityX += normalX * impulse * inverseMassA;
        a.velocityY += normalY * impulse * inverseMassA;
        b.velocityX -= normalX * impulse * inverseMassB;
        b.velocityY -= normalY * impulse * inverseMassB;
      }
      if (joint.type === "weld") {
        const reference = Number.isFinite(joint.referenceAngle) ? joint.referenceAngle as number : 0;
        let angleError = (angleB - angleA) - reference;
        while (angleError > Math.PI) angleError -= Math.PI * 2;
        while (angleError < -Math.PI) angleError += Math.PI * 2;
        const correctionAngle = angleError * stiffness * 0.5;
        if (inverseMassA > 0) a.rotation = angleA + correctionAngle * inverseMassA / inverseMass;
        if (inverseMassB > 0) b.rotation = angleB - correctionAngle * inverseMassB / inverseMass;
      }
    }
  }
  return bodies;
}

/** Deterministically split a prop into a bounded 2x2 debris cluster. */
export function fractureRigidBody(body: RigidBody2D, impact = 3, direction: -1 | 1 = 1): ResolvedRigidBody2D[] {
  if (!Number.isFinite(body.mass) || body.width < 8 || body.height < 8 || body.enabled === false) return [];
  const strength = clamp(Number.isFinite(impact) ? impact : 3, 1, 5);
  const fragmentMass = body.mass > 0 ? body.mass / 4 : Math.max(0.05, body.width * body.height / 40_000);
  const fragments: ResolvedRigidBody2D[] = [];
  const shardWidth = Math.max(4, body.width / 2);
  const shardHeight = Math.max(4, body.height / 2);
  for (let row = 0; row < 2; row += 1) for (let column = 0; column < 2; column += 1) {
    const index = row * 2 + column;
    const centerX = body.x + column * shardWidth + shardWidth / 2;
    const centerY = body.y + row * shardHeight + shardHeight / 2;
    const dx = (column ? 1 : -1) * direction;
    const dy = row ? 1 : -1;
    const magnitude = 1.1 + strength * 0.52;
    fragments.push({
      id: `${body.id}:shard:${index}`,
      x: body.x + column * shardWidth,
      y: body.y + row * shardHeight,
      width: shardWidth,
      height: shardHeight,
      velocityX: (body.velocityX ?? 0) + dx * magnitude,
      velocityY: (body.velocityY ?? 0) + dy * magnitude * 0.85,
      mass: Math.max(0.05, fragmentMass),
      awake: true,
      enabled: true,
      rotation: body.rotation ?? 0,
      angularVelocity: ((index % 2) ? 1 : -1) * (0.06 + strength * 0.018),
      restitution: body.restitution ?? 0.22,
      friction: body.friction ?? 0.28,
      previousX: body.x + column * shardWidth,
      previousY: body.y + row * shardHeight,
      contacts: []
    });
  }
  return fragments;
}

/**
 * Deterministic, bounded oriented-box (OBB) impulse solver for environment props.
 * Contacts use the Separating Axis Theorem and apply linear and angular impulses
 * at an estimated contact point, with mass/inertia weighting and friction.
 * It is a compact 2D solver rather than a general-purpose physics engine.
 */
export function resolveRigidBodyContacts(input: readonly RigidBody2D[], iterations = 4): ResolvedRigidBody2D[] {
  const bodies: ResolvedRigidBody2D[] = input.map((body) => ({
    ...body,
    x: clamp(Number.isFinite(body.x) ? body.x : 0, -2000, 2000),
    y: clamp(Number.isFinite(body.y) ? body.y : 0, -1000, 1000),
    width: clamp(Number.isFinite(body.width) ? body.width : 1, 1, 1000),
    height: clamp(Number.isFinite(body.height) ? body.height : 1, 1, 1000),
    velocityX: clamp(Number.isFinite(body.velocityX) ? body.velocityX : 0, -80, 80),
    velocityY: clamp(Number.isFinite(body.velocityY) ? body.velocityY : 0, -80, 80),
    rotation: clamp(Number.isFinite(body.rotation) ? body.rotation as number : 0, -Math.PI * 8, Math.PI * 8),
    angularVelocity: clamp(Number.isFinite(body.angularVelocity) ? body.angularVelocity as number : 0, -1, 1),
    mass: clamp(Number.isFinite(body.mass) ? body.mass : 0, 0, 10000),
    enabled: body.enabled !== false,
    contacts: [...((body as ResolvedRigidBody2D).contacts ?? [])]
  }));
  const stable = bodies.slice().sort((a, b) => a.id.localeCompare(b.id));
  const inverseInertia = (body: ResolvedRigidBody2D) => {
    if (body.mass <= 0) return 0;
    const inertia = body.mass * (body.width * body.width + body.height * body.height) / 12;
    return inertia > 0 ? 1 / inertia : 0;
  };
  const supportPoint = (body: ResolvedRigidBody2D, directionX: number, directionY: number) => {
    const angle = Number.isFinite(body.rotation) ? body.rotation as number : 0;
    const axisX = { x: Math.cos(angle), y: Math.sin(angle) };
    const axisY = { x: -Math.sin(angle), y: Math.cos(angle) };
    const centerX = body.x + body.width / 2;
    const centerY = body.y + body.height / 2;
    const projectionX = directionX * axisX.x + directionY * axisX.y;
    const projectionY = directionX * axisY.x + directionY * axisY.y;
    const signX = projectionX > 0.00001 ? 1 : projectionX < -0.00001 ? -1 : 0;
    const signY = projectionY > 0.00001 ? 1 : projectionY < -0.00001 ? -1 : 0;
    return {
      x: centerX + axisX.x * body.width * 0.5 * signX + axisY.x * body.height * 0.5 * signY,
      y: centerY + axisX.y * body.width * 0.5 * signX + axisY.y * body.height * 0.5 * signY
    };
  };
  const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;
  const passCount = Math.round(clamp(Number.isFinite(iterations) ? iterations : 4, 1, 12));
  for (let pass = 0; pass < passCount; pass += 1) {
    for (let leftIndex = 0; leftIndex < stable.length; leftIndex += 1) {
      const a = stable[leftIndex];
      for (let rightIndex = leftIndex + 1; rightIndex < stable.length; rightIndex += 1) {
        const b = stable[rightIndex];
        if (a.enabled === false || b.enabled === false || (!a.awake && !b.awake) || (a.mass <= 0 && b.mass <= 0)) continue;
        const angleA = Number.isFinite(a.rotation) ? a.rotation as number : 0;
        const angleB = Number.isFinite(b.rotation) ? b.rotation as number : 0;
        const axesA = [{ x: Math.cos(angleA), y: Math.sin(angleA) }, { x: -Math.sin(angleA), y: Math.cos(angleA) }];
        const axesB = [{ x: Math.cos(angleB), y: Math.sin(angleB) }, { x: -Math.sin(angleB), y: Math.cos(angleB) }];
        const centerAX = a.x + a.width / 2;
        const centerAY = a.y + a.height / 2;
        const centerBX = b.x + b.width / 2;
        const centerBY = b.y + b.height / 2;
        const deltaX = centerBX - centerAX;
        const deltaY = centerBY - centerAY;
        let penetration = Number.POSITIVE_INFINITY;
        let normalX = 0;
        let normalY = 0;
        let separated = false;
        for (const axis of [...axesA, ...axesB]) {
          const radiusA = a.width / 2 * Math.abs(axis.x * axesA[0].x + axis.y * axesA[0].y)
            + a.height / 2 * Math.abs(axis.x * axesA[1].x + axis.y * axesA[1].y);
          const radiusB = b.width / 2 * Math.abs(axis.x * axesB[0].x + axis.y * axesB[0].y)
            + b.height / 2 * Math.abs(axis.x * axesB[1].x + axis.y * axesB[1].y);
          const distance = Math.abs(deltaX * axis.x + deltaY * axis.y);
          const overlap = radiusA + radiusB - distance;
          if (overlap <= 0) { separated = true; break; }
          if (overlap < penetration) {
            penetration = overlap;
            const orientation = deltaX * axis.x + deltaY * axis.y >= 0 ? 1 : -1;
            normalX = axis.x * orientation;
            normalY = axis.y * orientation;
          }
        }
        if (separated || !Number.isFinite(penetration)) continue;
        const invA = a.mass > 0 ? 1 / a.mass : 0;
        const invB = b.mass > 0 ? 1 / b.mass : 0;
        const invIA = inverseInertia(a);
        const invIB = inverseInertia(b);
        const inverseMass = invA + invB;
        if (inverseMass <= 0) continue;
        const correction = Math.max(0, penetration - 0.001) * 0.82 / inverseMass;
        a.x -= normalX * correction * invA;
        a.y -= normalY * correction * invA;
        b.x += normalX * correction * invB;
        b.y += normalY * correction * invB;

        // Approximate the contact point from opposing OBB support points. The
        // impulse arm creates torque, so glancing hits can spin a prop naturally.
        const supportA = supportPoint(a, normalX, normalY);
        const supportB = supportPoint(b, -normalX, -normalY);
        const contactX = (supportA.x + supportB.x) * 0.5;
        const contactY = (supportA.y + supportB.y) * 0.5;
        const centerAXAfter = a.x + a.width / 2;
        const centerAYAfter = a.y + a.height / 2;
        const centerBXAfter = b.x + b.width / 2;
        const centerBYAfter = b.y + b.height / 2;
        const armAX = contactX - centerAXAfter;
        const armAY = contactY - centerAYAfter;
        const armBX = contactX - centerBXAfter;
        const armBY = contactY - centerBYAfter;
        const omegaA = Number.isFinite(a.angularVelocity) ? a.angularVelocity as number : 0;
        const omegaB = Number.isFinite(b.angularVelocity) ? b.angularVelocity as number : 0;
        const contactVelocityAX = a.velocityX - omegaA * armAY;
        const contactVelocityAY = a.velocityY + omegaA * armAX;
        const contactVelocityBX = b.velocityX - omegaB * armBY;
        const contactVelocityBY = b.velocityY + omegaB * armBX;
        const relativeNormal = (contactVelocityBX - contactVelocityAX) * normalX
          + (contactVelocityBY - contactVelocityAY) * normalY;
        let normalImpulse = 0;
        if (relativeNormal < 0) {
          const armNormalA = cross(armAX, armAY, normalX, normalY);
          const armNormalB = cross(armBX, armBY, normalX, normalY);
          const normalDenominator = inverseMass + armNormalA * armNormalA * invIA + armNormalB * armNormalB * invIB;
          const restitution = clamp(Math.min(a.restitution ?? 0.18, b.restitution ?? 0.18), 0, 0.65);
          normalImpulse = -(1 + restitution) * relativeNormal / Math.max(0.000001, normalDenominator);
          a.velocityX -= normalImpulse * invA * normalX;
          a.velocityY -= normalImpulse * invA * normalY;
          b.velocityX += normalImpulse * invB * normalX;
          b.velocityY += normalImpulse * invB * normalY;
          a.angularVelocity = omegaA - armNormalA * normalImpulse * invIA;
          b.angularVelocity = omegaB + armNormalB * normalImpulse * invIB;

          const tangentX = -normalY;
          const tangentY = normalX;
          const updatedOmegaA = Number.isFinite(a.angularVelocity) ? a.angularVelocity as number : 0;
          const updatedOmegaB = Number.isFinite(b.angularVelocity) ? b.angularVelocity as number : 0;
          const tangentVelocityAX = a.velocityX - updatedOmegaA * armAY;
          const tangentVelocityAY = a.velocityY + updatedOmegaA * armAX;
          const tangentVelocityBX = b.velocityX - updatedOmegaB * armBY;
          const tangentVelocityBY = b.velocityY + updatedOmegaB * armBX;
          const relativeTangent = (tangentVelocityBX - tangentVelocityAX) * tangentX
            + (tangentVelocityBY - tangentVelocityAY) * tangentY;
          const armTangentA = cross(armAX, armAY, tangentX, tangentY);
          const armTangentB = cross(armBX, armBY, tangentX, tangentY);
          const tangentDenominator = inverseMass + armTangentA * armTangentA * invIA + armTangentB * armTangentB * invIB;
          const frictionLimit = Math.abs(normalImpulse) * clamp(Math.min(a.friction ?? 0.24, b.friction ?? 0.24), 0, 1);
          const frictionImpulse = clamp(-relativeTangent / Math.max(0.000001, tangentDenominator), -frictionLimit, frictionLimit);
          a.velocityX -= frictionImpulse * invA * tangentX;
          a.velocityY -= frictionImpulse * invA * tangentY;
          b.velocityX += frictionImpulse * invB * tangentX;
          b.velocityY += frictionImpulse * invB * tangentY;
          a.angularVelocity = (Number.isFinite(a.angularVelocity) ? a.angularVelocity as number : 0) - armTangentA * frictionImpulse * invIA;
          b.angularVelocity = (Number.isFinite(b.angularVelocity) ? b.angularVelocity as number : 0) + armTangentB * frictionImpulse * invIB;
        }
        a.awake = true;
        b.awake = true;
        if (!a.contacts.includes(b.id)) a.contacts.push(b.id);
        if (!b.contacts.includes(a.id)) b.contacts.push(a.id);
      }
    }
  }
  return bodies.map((body) => ({
    ...body,
    x: clamp(body.x, -2000, 2000),
    y: clamp(body.y, -1000, 1000),
    velocityX: clamp(body.velocityX, -80, 80),
    velocityY: clamp(body.velocityY, -80, 80),
    angularVelocity: clamp(Number.isFinite(body.angularVelocity) ? body.angularVelocity as number : 0, -1, 1),
    contacts: body.contacts.sort((a, b) => a.localeCompare(b))
  }));
}


export interface RigidBodyImpulseEvent {
  frame: number;
  id: string;
  action: "throw" | "push" | "bounce" | "build" | "break" | "fracture";
  direction: -1 | 1;
  strength: number;
}

/**
 * Simulate a small scene-wide 2D prop world from frame zero to the requested
 * frame. Replaying from the same initial state makes the result independent of
 * playback speed and scrub order. Platforms are immovable; other solid props
 * can wake, exchange linear momentum, bounce and settle.
 */
export function createRigidBodyTimelineSimulator(
  initialBodies: readonly RigidBody2D[],
  events: readonly RigidBodyImpulseEvent[],
  floorY = 416,
  joints: readonly RigidBodyJoint2D[] = []
): (frame: number) => ResolvedRigidBody2D[] {
  let bodies: ResolvedRigidBody2D[] = initialBodies.map((body) => ({
    ...body,
    velocityX: 0,
    velocityY: 0,
    awake: false,
    enabled: body.enabled !== false,
    rotation: Number.isFinite(body.rotation) ? body.rotation : 0,
    angularVelocity: Number.isFinite(body.angularVelocity) ? body.angularVelocity : 0,
    contacts: []
  }));
  let lastFrame = -1;
  const snapshots = new Map<number, ResolvedRigidBody2D[]>();
  const eventsAtFrame = new Map<number, RigidBodyImpulseEvent[]>();
  for (const event of events) {
    const frame = Math.round(clamp(Number.isFinite(event.frame) ? event.frame : 0, 0, 1440));
    const existing = eventsAtFrame.get(frame) ?? [];
    existing.push(event);
    eventsAtFrame.set(frame, existing);
  }
  const copySnapshot = () => bodies.map((body) => ({ ...body, contacts: [...body.contacts] }));
  return (requestedFrame: number) => {
    const targetFrame = Math.round(clamp(Number.isFinite(requestedFrame) ? requestedFrame : 0, 0, 1440));
    if (targetFrame <= lastFrame) return (snapshots.get(targetFrame) ?? copySnapshot()).map((body) => ({ ...body, contacts: [...body.contacts] }));
    for (let frame = lastFrame + 1; frame <= targetFrame; frame += 1) {
      const currentEvents = (eventsAtFrame.get(frame) ?? []).slice().sort((a, b) => a.id.localeCompare(b.id));
      for (const event of currentEvents) {
        const body = bodies.find((candidate) => candidate.id === event.id);
        if (!body) continue;
        if (event.action === "build") {
          // A rebuilt prop starts a fresh lifecycle; debris from a previous
          // fracture must not remain as duplicate bodies with the same IDs.
          bodies = bodies.filter((candidate) => !candidate.id.startsWith(`${body.id}:shard:`));
          body.enabled = true;
          body.awake = false;
          body.contacts = [];
          continue;
        }
        if (event.action === "break" || event.action === "fracture") {
          if (event.action === "fracture" && body.enabled) bodies.push(...fractureRigidBody(body, event.strength, event.direction));
          body.enabled = false;
          body.velocityX = 0;
          body.velocityY = 0;
          body.angularVelocity = 0;
          body.awake = false;
          body.contacts = [];
          continue;
        }
        if (!body.enabled || body.mass <= 0) continue;
        const direction = event.direction === -1 ? -1 : 1;
        const power = clamp(Number.isFinite(event.strength) ? event.strength : 3, 1, 5);
        if (event.action === "push") body.velocityX += direction * (3.1 + power * 0.55);
        else if (event.action === "throw") {
          body.velocityX += direction * (3.2 + power * 0.72);
          body.velocityY -= 4.2 + power * 0.92;
        } else {
          body.velocityY = Math.min(body.velocityY, -(5 + power * 0.72));
          body.velocityX += direction * 0.65;
        }
        body.angularVelocity = clamp((body.angularVelocity ?? 0) + direction * (0.045 + power * 0.012), -0.5, 0.5);
        body.awake = true;
      }

      for (const body of bodies) {
        if (!body.enabled || !body.awake || body.mass <= 0) continue;
        body.previousX = body.x;
        body.previousY = body.y;
        body.x += body.velocityX;
        body.y += body.velocityY;
        body.velocityY += 0.34;
        body.velocityX *= 0.992;
        body.rotation = (body.rotation ?? 0) + (body.angularVelocity ?? 0);
        body.angularVelocity = (body.angularVelocity ?? 0) * 0.982;
        const angle = Number.isFinite(body.rotation) ? body.rotation as number : 0;
        const verticalRadius = Math.abs(Math.sin(angle)) * body.width / 2 + Math.abs(Math.cos(angle)) * body.height / 2;
        const centerY = body.y + body.height / 2;
        const groundCenter = floorY - verticalRadius;
        if (centerY >= groundCenter) {
          body.y = groundCenter - body.height / 2;
          if (body.velocityY > 0) body.velocityY = -body.velocityY * (body.restitution ?? 0.22);
          body.velocityX *= 0.82;
          body.angularVelocity *= 0.68;
          if (Math.abs(body.velocityY) < 0.62) body.velocityY = 0;
          if (Math.abs(body.velocityX) < 0.055 && Math.abs(body.velocityY) < 0.055 && Math.abs(body.angularVelocity ?? 0) < 0.004) {
            body.velocityX = 0; body.velocityY = 0; body.angularVelocity = 0; body.awake = false;
          }
        }
        body.x = clamp(body.x, -2000, 2000);
        body.y = clamp(body.y, -1000, 1000);
      }

      bodies = resolveSweptRigidBodyContacts(bodies);
      bodies = resolveRigidBodyContacts(bodies, 5);
      bodies = solveRigidBodyJoints(bodies, joints, 6);
      lastFrame = frame;
      snapshots.set(frame, copySnapshot());
    }
    return copySnapshot();
  };
}

export function simulateRigidBodyTimeline(
  initialBodies: readonly RigidBody2D[],
  events: readonly RigidBodyImpulseEvent[],
  targetFrame: number,
  floorY = 416,
  joints: readonly RigidBodyJoint2D[] = []
): ResolvedRigidBody2D[] {
  return createRigidBodyTimelineSimulator(initialBodies, events, floorY, joints)(targetFrame);
}



/** Respect the first build/break lifecycle event when deciding initial visibility. */
export function isPropConstructedAtFrame(frame: number, firstBuildFrame?: number, initiallyConstructed = true): boolean {
  if (!Number.isFinite(frame)) return false;
  if (initiallyConstructed) return true;
  return firstBuildFrame !== undefined && Number.isFinite(firstBuildFrame) && frame >= firstBuildFrame;
}

/** Returns the direction a prop travels away from its acting character. */
export function getPropActionDirection(actorX: number, propCenterX: number): -1 | 1 {
  if (!Number.isFinite(actorX) || !Number.isFinite(propCenterX)) return 1;
  return actorX <= propCenterX ? 1 : -1;
}

/**
 * Evaluate a prop's deterministic post-contact motion. Throws use a ballistic
 * arc with one damped ground bounce; pushes ease out under friction; bounces
 * use a damped spring. The helper is pure so scrubbing and export are identical.
 */
export function evaluatePropMotion(
  action: "throw" | "push" | "bounce",
  ageFrames: number,
  direction: -1 | 1,
  baseX: number,
  baseY: number,
  width: number,
  height: number,
  strength = 3,
  floorY = 416
): PropMotionState {
  const age = clamp(Number.isFinite(ageFrames) ? ageFrames : 0, 0, 600);
  const power = clamp(Number.isFinite(strength) ? strength : 3, 1, 5);
  const travelDirection: -1 | 1 = direction === -1 ? -1 : 1;
  const x0 = Number.isFinite(baseX) ? baseX : 0;
  const y0 = Number.isFinite(baseY) ? baseY : 0;
  const safeWidth = clamp(Number.isFinite(width) ? width : 32, 8, 400);
  const safeHeight = clamp(Number.isFinite(height) ? height : 32, 8, 300);
  const groundTop = (Number.isFinite(floorY) ? floorY : 416) - safeHeight;

  if (action === "push") {
    const velocity = 3.1 + power * 0.55;
    const distance = Math.min(118, velocity * 15 * (1 - Math.exp(-age / 14)));
    return {
      // Friction reduces velocity; it must not pull the displaced prop back to its origin.
      x: x0 + travelDirection * distance,
      y: y0,
      rotation: travelDirection * Math.min(0.11, distance / Math.max(1, safeWidth) * 0.045),
      opacity: 1
    };
  }

  if (action === "bounce") {
    const amplitude = 8 + power * 3.2;
    const damping = Math.exp(-age / (17 + power * 2));
    const offsetY = Math.abs(Math.sin(age * (0.31 + power * 0.012))) * amplitude * damping;
    return { x: x0, y: Math.min(groundTop, y0 - offsetY), rotation: travelDirection * Math.sin(age * 0.24) * 0.035 * damping, opacity: 1 };
  }

  // Launch velocities scale with impact instead of moving every prop at one
  // arbitrary speed. Positive Y is down in Canvas coordinates.
  const velocityX = travelDirection * (3.2 + power * 0.72);
  const velocityY = -(4.2 + power * 0.92);
  const gravity = 0.34;
  const launchHeight = Math.max(0, groundTop - y0);
  const flightTime = Math.max(1, (-velocityY + Math.sqrt(velocityY * velocityY + 2 * gravity * launchHeight)) / gravity);
  let y: number;
  let rotation: number;
  if (age <= flightTime) {
    y = y0 + velocityY * age + 0.5 * gravity * age * age;
    rotation = travelDirection * age * (0.045 + power * 0.006);
  } else {
    const impactVelocity = velocityY + gravity * flightTime;
    const bounceVelocity = -Math.abs(impactVelocity) * 0.28;
    const bounceAge = age - flightTime;
    const rawY = groundTop + bounceVelocity * bounceAge + 0.5 * gravity * bounceAge * bounceAge;
    y = Math.min(groundTop, rawY);
    rotation = travelDirection * (flightTime * (0.045 + power * 0.006) + bounceAge * 0.018) * Math.exp(-bounceAge / 42);
  }
  // Integrate exponential drag instead of multiplying distance by a decay term;
  // the latter incorrectly pulled a thrown object back toward its launch point.
  const drag = 0.025 + power * 0.002;
  const travelX = Math.min(260, Math.abs(velocityX) * (1 - Math.exp(-drag * age)) / drag);
  const x = x0 + travelDirection * travelX;
  const opacity = clamp(1 - Math.max(0, age - 88) / 52, 0, 1);
  return { x, y, rotation, opacity };
}
