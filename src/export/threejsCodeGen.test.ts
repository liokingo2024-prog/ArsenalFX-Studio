import test from 'node:test';
import assert from 'node:assert/strict';
import { generateThreeJsVfxModule } from './threejsCodeGen';
import { DEFAULT_VFX_OVERRIDES, WEAPON_PRESETS } from '../engine/weaponPresets';

test('generateThreeJsVfxModule produces valid drop-in Three.js module with preset values', () => {
  const code = generateThreeJsVfxModule(WEAPON_PRESETS.heavy_sniper, DEFAULT_VFX_OVERRIDES);
  assert.ok(code.includes("import * as THREE from 'three';"));
  assert.ok(code.includes('createMuzzleVfxSystem'));
  assert.ok(code.includes('AX-50 Anti-Materiel'));
  assert.ok(code.includes('ShaderMaterial'));
  assert.ok(code.includes('DynamicDrawUsage'));
  assert.ok(code.includes('LatheGeometry'));
});
