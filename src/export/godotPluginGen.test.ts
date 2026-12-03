import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_VFX_OVERRIDES, WEAPON_PRESETS } from '../engine/weaponPresets';
import { DEFAULT_EXTRAS_SCHEMA, generateGodotGunRigPluginFiles } from './godotPluginGen';

test('generateGodotGunRigPluginFiles supports exact WeaponEngine GLB schema and excludes walk/ambient audio', () => {
  const files = generateGodotGunRigPluginFiles(
    WEAPON_PRESETS.assault_rifle,
    DEFAULT_VFX_OVERRIDES
  );

  assert.ok(files['addons/gun-rig/plugin.cfg'].includes('name="gun-rig"'));
  assert.ok(files['addons/gun-rig/plugin.gd'].includes('add_control_to_bottom_panel'));

  const reader = files['addons/gun-rig/glb_extras_reader.gd'];
  assert.ok(reader.includes('ex.has("weapon_id") and ex.has("stats")'));
  assert.ok(reader.includes('ex.has("socket_role")'));
  assert.ok(reader.includes('weapon_meta.has("movable_parts")'));
  assert.ok(reader.includes('Socket_Underbarrel'));

  const builder = files['addons/gun-rig/gun_rig_builder.gd'];
  assert.ok(builder.includes('contact_normal'));
  assert.ok(builder.includes('_resolve_audio_bank'));
  assert.ok(builder.includes('bone_attach_data'));
  assert.ok(builder.includes('hand_bone_rotations_data'));
  assert.ok(builder.includes('selector_node'));
  assert.ok(builder.includes('ads_camera_socket'));

  const controller = files['addons/gun-rig/runtime/gun_weapon_controller.gd'];
  assert.ok(controller.includes('func fire()'));
  assert.ok(controller.includes('func apply_ads_camera'));
  assert.ok(controller.includes('func get_right_hand_attach_transform'));
  assert.ok(controller.includes('func get_hand_bone_poses'));
  assert.ok(controller.includes('func set_fire_mode'));

  assert.ok(files['addons/gun-rig/runtime/muzzle_flash.gdshader'].includes('shader_type spatial;'));
  assert.equal(DEFAULT_EXTRAS_SCHEMA.roleKeysOnNodes[0], 'socket_role');
  assert.equal(DEFAULT_EXTRAS_SCHEMA.strictNoGuessing, true);

  const presetJson = JSON.parse(files['addons/gun-rig/presets/assault_rifle_gun_rig.json']);
  assert.equal(presetJson.audio.gun_only, true);
  assert.equal(presetJson.audio.excludes_walk_and_ambient, true);
  assert.ok(!JSON.stringify(presetJson.audio).includes('footsteps'));
  assert.ok(!JSON.stringify(presetJson.audio).includes('ambient_'));
});
