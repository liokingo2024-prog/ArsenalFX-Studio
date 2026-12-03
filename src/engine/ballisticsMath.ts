import type { ProjectileShape, RecoilSpringProfile } from './weaponPresets';

export interface RecoilSpringState {
  z: number;
  velZ: number;
  pitch: number;
  velPitch: number;
  yaw: number;
  velYaw: number;
  boltOffset: number;
}

export interface CasingState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  age: number;
  maxAge: number;
  bounces: number;
}

export interface ProjectileState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  spin: number;
  drag: number;
  scale: number;
  baseSpeed: number;
  wakeLength: number;
  shape: ProjectileShape;
}

export type ProjectileHitType = 'none' | 'target' | 'floor' | 'expired';

export interface ProjectileStepHit {
  hit: ProjectileHitType;
  hitX: number;
  hitY: number;
  hitZ: number;
}

export interface ProjectileStepResult {
  next: ProjectileState;
  hit: ProjectileHitType;
  hitX: number;
  hitY: number;
  hitZ: number;
}

export function createInitialRecoilState(): RecoilSpringState {
  return {
    z: 0,
    velZ: 0,
    pitch: 0,
    velPitch: 0,
    yaw: 0,
    velYaw: 0,
    boltOffset: 0,
  };
}

/**
 * Applies an instantaneous recoil impulse to the weapon spring state.
 */
export function applyRecoilImpulse(
  state: RecoilSpringState,
  profile: RecoilSpringProfile,
  jitterSeed = 0
): RecoilSpringState {
  const yawFactor = Math.sin(jitterSeed * 12.9898) * 43758.5453;
  const normalizedJitter = (yawFactor - Math.floor(yawFactor)) * 2 - 1;

  return {
    z: state.z + profile.kickZ * 0.35,
    velZ: state.velZ + profile.kickZ * 26,
    pitch: state.pitch + profile.kickPitchRad * 0.3,
    velPitch: state.velPitch + profile.kickPitchRad * 24,
    yaw: state.yaw,
    velYaw: state.velYaw + normalizedJitter * profile.kickYawJitterRad * 18,
    boltOffset: 1.0,
  };
}

/**
 * Advances second-order critically damped / underdamped recoil spring kinematics.
 */
export function stepRecoilSpring(
  state: RecoilSpringState,
  profile: RecoilSpringProfile,
  dt: number
): RecoilSpringState {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const substeps = 2;
  const h = clampedDt / substeps;

  let { z, velZ, pitch, velPitch, yaw, velYaw, boltOffset } = state;
  const k = profile.stiffness;
  const c = profile.damping;

  for (let i = 0; i < substeps; i++) {
    const accZ = -k * z - c * velZ;
    velZ += accZ * h;
    z += velZ * h;

    const accPitch = -k * pitch - c * velPitch;
    velPitch += accPitch * h;
    pitch += velPitch * h;

    const accYaw = -k * 1.15 * yaw - c * 1.1 * velYaw;
    velYaw += accYaw * h;
    yaw += velYaw * h;
  }

  boltOffset = Math.max(0, boltOffset - clampedDt * 11.5);

  return { z, velZ, pitch, velPitch, yaw, velYaw, boltOffset };
}

/**
 * Evaluates normalized muzzle flash envelope [0..1] for ageMs in [0..durationMs].
 */
export function evaluateFlashEnvelope(ageMs: number, durationMs: number): number {
  if (ageMs < 0 || durationMs <= 0 || ageMs >= durationMs) return 0;
  const t = ageMs / durationMs;
  const attack = Math.min(1, t / 0.14);
  const decay = Math.pow(1 - t, 1.85);
  return Math.max(0, Math.min(1, attack * decay * 1.25));
}

/**
 * Converts blackbody temperature parameter t in [0..1] into linear RGB values.
 */
export function sampleBlackbodyRamp(
  t: number,
  isPlasma = false
): [number, number, number] {
  const u = Math.max(0, Math.min(1, t));
  if (isPlasma) {
    if (u > 0.6) {
      const k = (u - 0.6) / 0.4;
      return [0.25 + 0.75 * k, 0.85 + 0.15 * k, 1.0];
    }
    const k = u / 0.6;
    return [0.05 * k, 0.35 + 0.5 * k, 0.8 + 0.2 * k];
  }

  if (u > 0.65) {
    const k = (u - 0.65) / 0.35;
    return [1.0, 0.72 + 0.28 * k, 0.25 + 0.72 * k];
  }
  if (u > 0.25) {
    const k = (u - 0.25) / 0.4;
    return [0.92 + 0.08 * k, 0.18 + 0.54 * k, 0.02 + 0.23 * k];
  }
  const k = u / 0.25;
  return [0.3 + 0.62 * k, 0.04 + 0.14 * k, 0.01 + 0.01 * k];
}

/**
 * Zero-allocation in-place casing stepper. Returns true when a floor bounce occurred.
 */
export function stepCasingInPlace(
  c: CasingState,
  dt: number,
  floorY = -0.32
): boolean {
  if (!c.active) return false;
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  c.age += clampedDt;
  if (c.age >= c.maxAge) {
    c.active = false;
    return false;
  }

  c.vy -= 9.81 * clampedDt;
  c.x += c.vx * clampedDt;
  c.y += c.vy * clampedDt;
  c.z += c.vz * clampedDt;
  c.rx += c.vrx * clampedDt;
  c.ry += c.vry * clampedDt;
  c.rz += c.vrz * clampedDt;

  let bounced = false;
  if (c.y <= floorY) {
    c.y = floorY;
    if (Math.abs(c.vy) > 0.35) {
      c.vy = -c.vy * 0.42;
      c.vx *= 0.68;
      c.vz *= 0.68;
      c.vrx *= 0.6;
      c.vry *= 0.6;
      c.vrz *= 0.6;
      c.bounces += 1;
      bounced = true;
    } else {
      c.vy = 0;
      c.vx *= 0.85;
      c.vz *= 0.85;
      c.vrx *= 0.75;
      c.vry *= 0.75;
      c.vrz *= 0.75;
    }
  }
  return bounced;
}

/**
 * Pure casing stepper (allocates new CasingState; convenient for immutable/unit-test usage).
 */
export function stepCasingPhysics(
  c: CasingState,
  dt: number,
  floorY = -0.32
): CasingState {
  if (!c.active) return c;
  const copy: CasingState = { ...c };
  stepCasingInPlace(copy, dt, floorY);
  return copy;
}

/**
 * Zero-allocation in-place ballistic projectile stepper with swept target & floor collision.
 */
export function stepProjectileInPlace(
  p: ProjectileState,
  out: ProjectileStepHit,
  dt: number,
  targetZ = -6.2,
  floorY = -0.32
): void {
  if (!p.active) {
    out.hit = 'none';
    out.hitX = p.x;
    out.hitY = p.y;
    out.hitZ = p.z;
    return;
  }

  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  p.age += clampedDt;
  if (p.age >= p.maxAge) {
    p.active = false;
    out.hit = 'expired';
    out.hitX = p.x;
    out.hitY = p.y;
    out.hitZ = p.z;
    return;
  }

  const dragFactor = Math.exp(-p.drag * clampedDt);
  p.vx *= dragFactor;
  p.vy = p.vy * dragFactor - 9.81 * clampedDt;
  p.vz *= dragFactor;

  const prevX = p.x;
  const prevY = p.y;
  const prevZ = p.z;

  p.x = prevX + p.vx * clampedDt;
  p.y = prevY + p.vy * clampedDt;
  p.z = prevZ + p.vz * clampedDt;

  // Swept segment intersection with AR500 steel silhouette target at targetZ
  if (prevZ > targetZ && p.z <= targetZ) {
    const tHit = (targetZ - prevZ) / (p.z - prevZ || -1);
    const hitX = prevX + (p.x - prevX) * tHit;
    const hitY = prevY + (p.y - prevY) * tHit;
    if (Math.abs(hitX) <= 0.31 && hitY >= -0.30 && hitY <= 0.36) {
      p.x = hitX;
      p.y = hitY;
      p.z = targetZ;
      p.active = false;
      out.hit = 'target';
      out.hitX = hitX;
      out.hitY = hitY;
      out.hitZ = targetZ;
      return;
    }
  }

  // Swept segment intersection with range floor plane
  if (p.y <= floorY) {
    const tFloor = prevY !== p.y ? (floorY - prevY) / (p.y - prevY) : 1;
    const hitX = prevX + (p.x - prevX) * Math.max(0, Math.min(1, tFloor));
    const hitZ = prevZ + (p.z - prevZ) * Math.max(0, Math.min(1, tFloor));
    p.x = hitX;
    p.y = floorY;
    p.z = hitZ;
    p.active = false;
    out.hit = 'floor';
    out.hitX = hitX;
    out.hitY = floorY;
    out.hitZ = hitZ;
    return;
  }

  p.spin += clampedDt * 85;
  out.hit = 'none';
  out.hitX = p.x;
  out.hitY = p.y;
  out.hitZ = p.z;
}

/**
 * Pure projectile stepper (for immutable/unit-test usage).
 */
export function stepProjectilePhysics(
  p: ProjectileState,
  dt: number,
  targetZ = -6.2,
  floorY = -0.32
): ProjectileStepResult {
  const next: ProjectileState = { ...p };
  const hitScratch: ProjectileStepHit = { hit: 'none', hitX: p.x, hitY: p.y, hitZ: p.z };
  stepProjectileInPlace(next, hitScratch, dt, targetZ, floorY);
  return {
    next,
    hit: hitScratch.hit,
    hitX: hitScratch.hitX,
    hitY: hitScratch.hitY,
    hitZ: hitScratch.hitZ,
  };
}

/**
 * Computes upward sight zero elevation (radians) so a projectile of given speed
 * compensates for gravity drop at the specified range distance.
 */
export function computeBallisticZeroAngle(speed: number, rangeMeters = 5.6): number {
  if (speed <= 1) return 0;
  return (0.5 * 9.81 * rangeMeters) / (speed * speed);
}

/**
 * Frame-rate independent trauma decay for camera shake.
 */
export function stepTrauma(trauma: number, dt: number, decayRate = 2.6): number {
  return Math.max(0, Math.min(1, trauma - dt * decayRate));
}
