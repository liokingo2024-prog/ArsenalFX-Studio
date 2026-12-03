import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeWavPCM16,
  SAMPLE_RATE,
  synthesizeAmbientPcm,
  synthesizeFootstepsPcm,
  synthesizeGunshotPcm,
  synthesizeRecoilMechPcm,
  synthesizeRicochetPcm,
  synthesizeSingleFootstepPcm,
  synthesizeTargetPingPcm,
  synthesizeWeaponHandlingPcm,
} from './wavEncoder';
import { WEAPON_PRESETS } from '../engine/weaponPresets';

test('encodeWavPCM16 outputs valid RIFF WAVE header and byte length', () => {
  const left = new Float32Array(100);
  const right = new Float32Array(100);
  left[0] = 0.5;
  right[0] = -0.5;

  const wav = encodeWavPCM16([left, right], 44100);
  assert.equal(wav.length, 44 + 100 * 2 * 2);

  const ascii = (start: number, end: number) =>
    String.fromCharCode(...wav.slice(start, end));

  assert.equal(ascii(0, 4), 'RIFF');
  assert.equal(ascii(8, 12), 'WAVE');
  assert.equal(ascii(12, 16), 'fmt ');
  assert.equal(ascii(36, 40), 'data');
});

test('synthesizeGunshotPcm produces punchy bounded stereo waveform with caliber separation', () => {
  const [arL, arR] = synthesizeGunshotPcm(WEAPON_PRESETS.assault_rifle.audio, SAMPLE_RATE);
  const [smgL] = synthesizeGunshotPcm(WEAPON_PRESETS.suppressed_smg.audio, SAMPLE_RATE);
  const [sniperL] = synthesizeGunshotPcm(WEAPON_PRESETS.heavy_sniper.audio, SAMPLE_RATE);

  assert.ok(sniperL.length > arL.length, 'heavy sniper tail should outlast assault rifle');

  let arPeak = 0;
  let smgEnergy = 0;
  let sniperEnergy = 0;
  for (let i = 0; i < arL.length; i++) {
    arPeak = Math.max(arPeak, Math.abs(arL[i]), Math.abs(arR[i]));
    assert.ok(Math.abs(arL[i]) <= 1 && Math.abs(arR[i]) <= 1);
  }
  for (let i = 0; i < smgL.length; i++) smgEnergy += smgL[i] * smgL[i];
  for (let i = 0; i < sniperL.length; i++) sniperEnergy += sniperL[i] * sniperL[i];

  assert.ok(arPeak > 0.4, `expected punchy gunshot peak > 0.4, got ${arPeak}`);
  assert.ok(sniperEnergy > smgEnergy, 'heavy sniper should carry more acoustic energy than suppressed SMG');
});

test('synthesizeTargetPingPcm produces wood target plank thud and fiber crack', () => {
  const [l, r] = synthesizeTargetPingPcm(SAMPLE_RATE);
  assert.ok(l.length > SAMPLE_RATE * 0.4);
  let energy = 0;
  for (let i = 0; i < l.length; i++) {
    assert.ok(Number.isFinite(l[i]) && Number.isFinite(r[i]));
    energy += l[i] * l[i];
  }
  assert.ok(energy > 0.5, 'expected non-trivial wood target impact energy');
});

test('synthesizeRecoilMechPcm, ricochet, multi-stage reload, footsteps, and all ambient tracks are valid', () => {
  const [arReloadL] = synthesizeWeaponHandlingPcm('assault_rifle', SAMPLE_RATE);
  const [sniperReloadL] = synthesizeWeaponHandlingPcm('heavy_sniper', SAMPLE_RATE);
  assert.ok(arReloadL.length >= SAMPLE_RATE * 1.1, 'expected multi-stage reload duration >= 1.1s');
  assert.ok(sniperReloadL.length > arReloadL.length, 'sniper bolt-action reload should outlast carbine');

  const buffers = [
    ...synthesizeRecoilMechPcm(true, SAMPLE_RATE),
    ...synthesizeRicochetPcm(SAMPLE_RATE),
    arReloadL,
    sniperReloadL,
    ...synthesizeWeaponHandlingPcm('tactical_shotgun', SAMPLE_RATE),
    ...synthesizeWeaponHandlingPcm('plasma_carbine', SAMPLE_RATE),
    ...synthesizeSingleFootstepPcm('concrete', SAMPLE_RATE),
    ...synthesizeFootstepsPcm('gravel', SAMPLE_RATE),
    ...synthesizeAmbientPcm('bunker_drone', 2.0, SAMPLE_RATE),
    ...synthesizeAmbientPcm('indoor_range', 2.0, SAMPLE_RATE),
    ...synthesizeAmbientPcm('forest_wind', 2.0, SAMPLE_RATE),
  ];

  for (const buf of buffers) {
    let energy = 0;
    for (let i = 0; i < buf.length; i++) {
      assert.ok(Number.isFinite(buf[i]) && Math.abs(buf[i]) <= 1);
      energy += buf[i] * buf[i];
    }
    assert.ok(energy > 0.01, 'expected non-zero synthesized energy');
  }
});
