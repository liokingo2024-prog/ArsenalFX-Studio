import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRecoilImpulse,
  computeBallisticZeroAngle,
  createInitialRecoilState,
  evaluateFlashEnvelope,
  sampleBlackbodyRamp,
  stepCasingPhysics,
  stepProjectileInPlace,
  stepProjectilePhysics,
  stepRecoilSpring,
  stepTrauma,
  type ProjectileState,
  type ProjectileStepHit,
} from './ballisticsMath';
import { WEAPON_ORDER, WEAPON_PRESETS, resolveWeaponPreset } from './weaponPresets';

test('recoil spring kicks back and settles back toward equilibrium', () => {
  const profile = WEAPON_PRESETS.assault_rifle.recoil;
  let state = createInitialRecoilState();
  state = applyRecoilImpulse(state, profile, 1);

  assert.ok(state.velZ > 0, 'expected positive rearward recoil velocity');
  assert.ok(state.velPitch > 0, 'expected positive muzzle climb velocity');
  assert.equal(state.boltOffset, 1.0);

  let peakZ = state.z;
  for (let i = 0; i < 60; i++) {
    state = stepRecoilSpring(state, profile, 1 / 60);
    if (state.z > peakZ) peakZ = state.z;
  }

  assert.ok(peakZ > 0.02, 'expected measurable recoil travel');
  assert.ok(Math.abs(state.z) < 0.005, 'expected recoil spring to settle near 0 after 1s');
  assert.equal(state.boltOffset, 0, 'expected bolt carrier to return to battery');
});

test('muzzle flash envelope peaks sharply and decays to zero after duration', () => {
  assert.equal(evaluateFlashEnvelope(-1, 80), 0);
  assert.equal(evaluateFlashEnvelope(80, 80), 0);

  const early = evaluateFlashEnvelope(10, 80);
  const mid = evaluateFlashEnvelope(40, 80);
  const late = evaluateFlashEnvelope(75, 80);

  assert.ok(early > mid && mid > late && late > 0, 'expected monotonic decay after peak');
});

test('blackbody ramp produces hot core and cooled ember colors', () => {
  const hot = sampleBlackbodyRamp(1.0, false);
  const cool = sampleBlackbodyRamp(0.1, false);
  assert.ok(hot[0] >= 0.99 && hot[1] >= 0.95 && hot[2] >= 0.9, 'hot core should be near white');
  assert.ok(cool[0] > cool[1] && cool[1] > cool[2], 'cooled ember should be warm red-orange');

  const plasmaHot = sampleBlackbodyRamp(1.0, true);
  assert.ok(plasmaHot[2] >= 0.99 && plasmaHot[1] >= 0.95, 'plasma core should be bright cyan-white');
});

test('shell casing physics bounces on floor and expires cleanly', () => {
  let casing = {
    active: true,
    x: 0.04,
    y: 0.1,
    z: 0,
    vx: 1.8,
    vy: 2.2,
    vz: 0.4,
    rx: 0,
    ry: 0,
    rz: 0,
    vrx: 12,
    vry: 8,
    vrz: 10,
    age: 0,
    maxAge: 2.0,
    bounces: 0,
  };

  for (let i = 0; i < 60; i++) {
    casing = stepCasingPhysics(casing, 1 / 60, -0.32);
  }
  assert.ok(casing.bounces >= 1, 'expected at least one floor bounce within 1 second');
  assert.ok(casing.y >= -0.32, 'casing must not fall below floorY');

  for (let i = 0; i < 70; i++) {
    casing = stepCasingPhysics(casing, 1 / 60, -0.32);
  }
  assert.equal(casing.active, false, 'casing should deactivate after maxAge');
});

test('projectile bullet travels downrange with gravity drop and detects target hit', () => {
  let proj: ProjectileState = {
    active: true,
    x: 0,
    y: 0.05,
    z: -0.6,
    vx: 0,
    vy: 0,
    vz: -56,
    age: 0,
    maxAge: 1.2,
    spin: 0,
    drag: 0.25,
    scale: 0.9,
    baseSpeed: 56,
    wakeLength: 0.42,
    shape: 'spire',
  };

  let hitType = 'none';
  for (let i = 0; i < 30; i++) {
    const res = stepProjectilePhysics(proj, 1 / 60, -6.2, -0.32);
    proj = res.next;
    if (res.hit !== 'none') {
      hitType = res.hit;
      assert.ok(res.hitY < 0.05, 'gravity should drop bullet slightly over range');
      break;
    }
  }
  assert.equal(hitType, 'target', 'expected projectile to hit steel target downrange');
  assert.equal(proj.active, false);
});

test('projectile bullet detects floor impact in-place when aimed downward', () => {
  const proj: ProjectileState = {
    active: true,
    x: 0,
    y: 0.05,
    z: -0.6,
    vx: 0,
    vy: -6,
    vz: -18,
    age: 0,
    maxAge: 1.2,
    spin: 0,
    drag: 0.3,
    scale: 1,
    baseSpeed: 19,
    wakeLength: 0.3,
    shape: 'spire',
  };

  const hitOut: ProjectileStepHit = { hit: 'none', hitX: 0, hitY: 0, hitZ: 0 };
  for (let i = 0; i < 20; i++) {
    stepProjectileInPlace(proj, hitOut, 1 / 60, -6.2, -0.32);
    if (hitOut.hit !== 'none') {
      break;
    }
  }
  assert.equal(hitOut.hit, 'floor', 'expected downward projectile to impact floor');
  assert.equal(proj.active, false);
});

test('trauma decays smoothly and clamps to [0, 1]', () => {
  assert.equal(stepTrauma(0.5, 0.1, 2.0), 0.3);
  assert.equal(stepTrauma(0.1, 1.0, 2.0), 0);
});

test('all weapon classes reliably hit steel target downrange when zeroed', () => {
  for (const id of WEAPON_ORDER) {
    const preset = WEAPON_PRESETS[id];
    const speed = preset.vfx.tracerSpeed;
    const zeroAngle = computeBallisticZeroAngle(speed, 5.6);
    const proj: ProjectileState = {
      active: true,
      x: preset.muzzleOffset[0],
      y: preset.muzzleOffset[1],
      z: preset.muzzleOffset[2],
      vx: 0,
      vy: speed * zeroAngle,
      vz: -speed,
      age: 0,
      maxAge: 1.4,
      spin: 0,
      drag: preset.vfx.bulletDrag,
      scale: preset.vfx.bulletScale,
      baseSpeed: speed,
      wakeLength: preset.vfx.wakeLength,
      shape: preset.vfx.projectileShape,
    };

    const hitOut: ProjectileStepHit = { hit: 'none', hitX: 0, hitY: 0, hitZ: 0 };
    for (let i = 0; i < 45; i++) {
      stepProjectileInPlace(proj, hitOut, 1 / 60, -6.2, -0.32);
      if (hitOut.hit !== 'none') break;
    }
    assert.equal(hitOut.hit, 'target', `expected ${id} to hit downrange steel target`);
    assert.ok(
      Math.abs(hitOut.hitY - 0.03) < 0.08,
      `expected ${id} hit near bullseye y=0.03, got ${hitOut.hitY}`
    );
  }
});

test('resolveWeaponPreset applies and removes tactical silencer cleanly', () => {
  const baseAr = resolveWeaponPreset('assault_rifle', false);
  const supAr = resolveWeaponPreset('assault_rifle', true);

  assert.equal(baseAr.audio.suppressed, false);
  assert.equal(supAr.audio.suppressed, true);
  assert.ok(supAr.muzzleOffset[2] < baseAr.muzzleOffset[2], 'silencer should extend muzzle forward');
  assert.equal(supAr.vfx.sideJetCount, 0, 'silencer traps side jets');
  assert.ok(supAr.vfx.flashScale < baseAr.vfx.flashScale, 'silencer subdues muzzle flash');
  assert.ok(supAr.audio.tailDecayS < baseAr.audio.tailDecayS, 'silencer reduces acoustic tail');

  const unsupSmg = resolveWeaponPreset('suppressed_smg', false);
  assert.equal(unsupSmg.audio.suppressed, false);
  assert.ok(unsupSmg.muzzleOffset[2] > WEAPON_PRESETS.suppressed_smg.muzzleOffset[2]);
});
