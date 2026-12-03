import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGlbExtras } from './glbExtrasInspector';

function buildTestGlb(gltfJson: Record<string, unknown>): ArrayBuffer {
  const jsonStr = JSON.stringify(gltfJson);
  const encoder = new TextEncoder();
  const rawBytes = encoder.encode(jsonStr);
  const paddedLen = (rawBytes.length + 3) & ~3;
  const totalLen = 12 + 8 + paddedLen;

  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);
  view.setUint32(0, 0x46546c67, true); // glTF
  view.setUint32(4, 2, true); // version 2
  view.setUint32(8, totalLen, true);
  view.setUint32(12, paddedLen, true);
  view.setUint32(16, 0x4e4f534a, true); // JSON

  const out = new Uint8Array(buf, 20, paddedLen);
  out.fill(0x20); // glTF JSON chunk space padding
  out.set(rawBytes, 0);
  return buf;
}

test('parseGlbExtras parses exact WeaponEngine.exportCleanGLB schema with zero guessing', () => {
  const glb = buildTestGlb({
    asset: {
      version: '2.0',
      generator: 'THREE.GLTFExporter',
    },
    nodes: [
      {
        name: 'WeaponRoot',
        children: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        extras: {
          weapon_id: 'vanguard_carbine',
          name: 'Vanguard Carbine',
          category: 'assault_rifle',
          forward_axis: '-Z',
          units: 'meters',
          socket_semantics: 'grip_contact_point',
          is_joint: false,
          dimensions_m: [0.06, 0.24, 0.78],
          movable_parts: ['Part_Bolt', 'Part_Magazine', 'Part_Trigger', 'Part_Selector'],
          stats: {
            damage: 28,
            fire_rate_rpm: 750,
            fire_mode: 'auto',
            mag_size: 30,
            reserve_ammo: 180,
            reload_time_s: 2.1,
            recoil_pitch: 0.045,
            recoil_yaw: 0.015,
            recoil_kick_z: 0.04,
            hip_spread_deg: 2.4,
            ads_spread_deg: 0.35,
            ads_fov: 55,
            ads_time_s: 0.22,
            pellet_count: 1,
            range_m: 120,
            suppressed: false,
            sound_bank: 'rifle_556_ar',
          },
          sockets: {
            Socket_Muzzle: { position: [0, 0.04, -0.62], rotation: [0, 0, 0] },
            Socket_Eject: { position: [0.03, 0.05, -0.05], rotation: [0, 0, 0] },
            Socket_Shoulder: { position: [0, 0.02, 0.34], rotation: [0, 0, 0] },
          },
          bone_attach: {
            attach_bone: 'mixamorig1_RightHand',
            weapon_offset_position: [0.01, -0.02, 0.04],
          },
          hand_bone_rotations: {
            naming_convention: 'mixamo',
            mixamo_prefix: 'mixamorig1_',
            bones: Array.from({ length: 42 }, (_, idx) => ({ name: `HandBone_${idx}` })),
          },
        },
      },
      { name: 'Part_Receiver' },
      { name: 'Part_Bolt' },
      { name: 'Part_Magazine' },
      { name: 'Part_Trigger' },
      { name: 'Part_Selector' },
      { name: 'Part_Stock' }, // intentionally NOT in movable_parts -> must NOT be bound!
      {
        name: 'Socket_Muzzle',
        extras: { position: [0, 0.04, -0.62], socket_role: 'muzzle' },
      },
      {
        name: 'Socket_Eject',
        extras: {
          position: [0.03, 0.05, -0.05],
          socket_role: 'eject_port',
          contact_normal: [1, 0, 0],
        },
      },
      {
        name: 'Socket_Mag',
        extras: { position: [0, -0.08, -0.1], socket_role: 'magazine_well' },
      },
      {
        name: 'Socket_Optic',
        extras: { position: [0, 0.09, -0.08], socket_role: 'rail_mount' },
      },
      {
        name: 'Socket_Underbarrel',
        extras: { position: [0, -0.03, -0.3], socket_role: 'rail_mount' },
      },
      {
        name: 'Socket_ADS',
        extras: { position: [0, 0.12, 0.02], socket_role: 'camera_ads' },
      },
      {
        name: 'Socket_Grip_Right',
        extras: {
          position: [0, -0.06, 0.08],
          wrist_bone: 'mixamorig1_RightHand',
          bones: Array.from({ length: 21 }, (_, idx) => ({ name: `Right_${idx}` })),
        },
      },
      {
        name: 'Socket_Shoulder',
        extras: { position: [0, 0.02, 0.34], rotation: [0, 0, 0] },
      },
    ],
  });

  const report = parseGlbExtras(glb);
  assert.equal(report.assetExtras, null);
  assert.ok(report.weaponEngine);
  assert.equal(report.weaponEngine.weaponId, 'vanguard_carbine');
  assert.equal(report.weaponEngine.name, 'Vanguard Carbine');
  assert.equal(report.weaponEngine.category, 'assault_rifle');
  assert.equal(report.weaponEngine.stats.fire_rate_rpm, 750);
  assert.equal(report.weaponEngine.stats.sound_bank, 'rifle_556_ar');
  assert.equal(report.weaponEngine.attachBone, 'mixamorig1_RightHand');
  assert.equal(report.weaponEngine.handBoneCount, 42);

  // Socket_Optic and Socket_Underbarrel disambiguated from socket_role: "rail_mount"
  assert.equal(report.discoveredRoles.muzzle, 'Socket_Muzzle');
  assert.equal(report.discoveredRoles.ejection_port, 'Socket_Eject');
  assert.equal(report.discoveredRoles.magazine_well, 'Socket_Mag');
  assert.equal(report.discoveredRoles.optic_rail, 'Socket_Optic');
  assert.equal(report.discoveredRoles.underbarrel_rail, 'Socket_Underbarrel');
  assert.equal(report.discoveredRoles.ads_camera, 'Socket_ADS');
  assert.equal(report.discoveredRoles.grip_right, 'Socket_Grip_Right');
  assert.equal(report.discoveredRoles.shoulder, 'Socket_Shoulder');

  // Ejection port contact_normal preserved
  assert.deepEqual(report.weaponEngine.sockets.Socket_Eject.contactNormal, [1, 0, 0]);

  // Moving parts bound strictly from movable_parts whitelist
  assert.equal(report.discoveredMovableParts.bolt, 'Part_Bolt');
  assert.equal(report.discoveredMovableParts.magazine, 'Part_Magazine');
  assert.equal(report.discoveredMovableParts.trigger, 'Part_Trigger');
  assert.equal(report.discoveredMovableParts.selector, 'Part_Selector');
  assert.equal(report.discoveredMovableParts.stock, undefined);
});

test('parseGlbExtras extracts legacy node and asset extras without guessing unannotated nodes', () => {
  const glb = buildTestGlb({
    asset: {
      version: '2.0',
      generator: 'Custom-Exporter',
      extras: {
        sockets: {
          muzzle: 'Socket_Muzzle',
          ejection_port: 'Socket_Eject',
        },
      },
    },
    nodes: [
      { name: 'Mesh_Receiver' },
      { name: 'Pivot_Magazine', extras: { role: 'magazine' } },
    ],
  });

  const report = parseGlbExtras(glb);
  assert.equal(report.discoveredRoles.muzzle, 'Socket_Muzzle');
  assert.equal(report.discoveredRoles.magazine, 'Pivot_Magazine');
  assert.equal(report.discoveredRoles.receiver, undefined);
});

test('parseGlbExtras rejects invalid GLB binaries clearly', () => {
  const invalid = new ArrayBuffer(24);
  assert.throws(() => parseGlbExtras(invalid), /Invalid GLB header magic/);
});
