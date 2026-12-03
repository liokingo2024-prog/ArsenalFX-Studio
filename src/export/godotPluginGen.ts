import type { VfxOverrides, WeaponPreset } from '../engine/weaponPresets';

export interface GodotPluginFiles {
  [relativePath: string]: string;
}

export const AI_WEAPON_GENERATOR_SCHEMA_PROMPT = `WeaponEngine.exportCleanGLB schema locked (0-guess):
• No asset.extras — metadata lives on nodes[i].extras ("WeaponRoot" & primary "Part_Receiver" mesh)
• Stats: damage, fire_rate_rpm, fire_mode, mag_size, reserve_ammo, reload_time_s, recoil_*, hip/ads_spread_deg, ads_fov, ads_time_s, pellet_count, range_m, suppressed, sound_bank
• Moving parts (Part_*): authorized strictly via WeaponRoot.extras.movable_parts (Part_Bolt, Part_Magazine, Part_Trigger, Part_Selector, Part_Stock)
• Sockets (Socket_*): socket_role ("muzzle", "eject_port" + contact_normal, "magazine_well", "rail_mount" on Socket_Optic & Socket_Underbarrel, "camera_ads") + Socket_Grip_Right + Socket_Shoulder
• Hand rig: bone_attach + 42 Mixamo hand_bone_rotations (mixamorig1_*)`;

export const DEFAULT_EXTRAS_SCHEMA = {
  version: 2,
  strictNoGuessing: true,
  assetExtrasExpected: false,
  weaponRootNodeNames: ['WeaponRoot'],
  weaponRootRequiredKeys: ['weapon_id', 'stats'],
  roleKeysOnNodes: ['socket_role', 'role', 'rig_role', 'part', 'socket', 'gun_part', 'attachment_point', 'type'],
  assetContainers: ['sockets', 'parts', 'rig', 'anchors', 'bones'],
  movablePartsNodeMap: {
    Part_Bolt: 'bolt',
    Part_Magazine: 'magazine',
    Part_Trigger: 'trigger',
    Part_Selector: 'selector',
    Part_Stock: 'stock',
  },
  canonicalRoles: {
    muzzle: ['muzzle', 'muzzle_point', 'muzzle_socket', 'barrel_tip', 'fire_point'],
    ejection_port: ['eject_port', 'ejection_port', 'ejection', 'eject_socket', 'shell_eject'],
    magazine_well: ['magazine_well', 'mag_well', 'Socket_Mag'],
    optic_rail: ['Socket_Optic', 'optic_rail', 'optic', 'sight_mount', 'scope_rail'],
    underbarrel_rail: ['Socket_Underbarrel', 'underbarrel_rail', 'underbarrel', 'foregrip_rail'],
    ads_camera: ['camera_ads', 'ads_camera', 'Socket_ADS'],
    grip_right: ['Socket_Grip_Right', 'grip_right', 'grip_main', 'pistol_grip', 'right_hand_grip'],
    shoulder: ['Socket_Shoulder', 'shoulder', 'shoulder_socket'],
    magazine: ['Part_Magazine', 'magazine', 'mag', 'ammo_mag'],
    bolt: ['Part_Bolt', 'bolt', 'bolt_carrier', 'slide', 'charging_handle', 'bolt_handle'],
    trigger: ['Part_Trigger', 'trigger', 'trigger_group'],
    selector: ['Part_Selector', 'selector', 'fire_selector'],
    stock: ['Part_Stock', 'stock', 'buttstock'],
    silencer: ['silencer', 'suppressor', 'silencer_mount', 'muzzle_attachment'],
  },
};

function gdColor(hex: string): string {
  return `Color.html("${hex}")`;
}

export function buildGodotRigProfile(preset: WeaponPreset, overrides: VfxOverrides) {
  return {
    weapon_id: preset.id,
    weapon_name: preset.name,
    caliber: preset.caliber,
    category: preset.category,
    rpm: preset.rpm,
    default_fire_mode: preset.defaultFireMode,
    supported_modes: preset.supportedModes,
    eject_brass: preset.vfx.ejectBrass && overrides.showBrass,
    suppressed: preset.audio.suppressed,
    vfx: {
      flash_core_color: preset.vfx.flashCoreColor,
      flash_mid_color: preset.vfx.flashMidColor,
      flash_outer_color: preset.vfx.flashOuterColor,
      spark_color: preset.vfx.sparkColor,
      smoke_color: preset.vfx.smokeColor,
      flash_duration_ms: preset.vfx.flashDurationMs,
      flash_scale: Number((preset.vfx.flashScale * overrides.flashIntensity).toFixed(3)),
      spark_count: Math.max(4, Math.round(preset.vfx.sparkCount * overrides.particleDensity)),
      spark_speed: preset.vfx.sparkSpeed,
      smoke_count: Math.max(0, Math.round(preset.vfx.smokeCount * overrides.smokeDensity)),
      smoke_opacity: preset.vfx.smokeOpacity,
      tracer_speed: preset.vfx.tracerSpeed,
      tracer_color: preset.vfx.tracerColor,
      pellet_count: preset.vfx.pelletCount,
      spread_rad: preset.vfx.spreadRad,
      bullet_scale: preset.vfx.bulletScale,
      bullet_drag: preset.vfx.bulletDrag,
    },
    recoil: {
      kick_z: preset.recoil.kickZ,
      kick_pitch_rad: preset.recoil.kickPitchRad,
      kick_yaw_jitter_rad: preset.recoil.kickYawJitterRad,
      stiffness: preset.recoil.stiffness,
      damping: preset.recoil.damping,
      camera_trauma: preset.recoil.cameraTrauma,
      fov_kick_deg: preset.recoil.fovKickDeg,
    },
    audio: {
      gun_only: true,
      excludes_walk_and_ambient: true,
      mech_delay_s: preset.audio.mechDelayS,
      reload_duration_s:
        preset.id === 'heavy_sniper' ? 1.42 : preset.id === 'tactical_shotgun' ? 1.34 : 1.18,
      gunshot_wav: `${preset.id}_gunshot.wav`,
      gunshot_suppressed_wav: `${preset.id}_gunshot_suppressed.wav`,
      recoil_mech_wav: `${preset.id}_recoil_mech.wav`,
      reload_rack_wav: `${preset.id}_reload_rack.wav`,
    },
  };
}

/**
 * Generates all GDScript, Shader, JSON, and plugin config files for the Godot 4.7.2 `addons/gun-rig/` plugin.
 * Strictly supports WeaponEngine.exportCleanGLB (`nodes[i].extras` on WeaponRoot, Socket_* socket_role,
 * movable_parts whitelist, stats, bone_attach, hand_bone_rotations) with zero guessing and gun-only audio.
 */
export function generateGodotGunRigPluginFiles(
  preset: WeaponPreset,
  overrides: VfxOverrides
): GodotPluginFiles {
  const profile = buildGodotRigProfile(preset, overrides);

  const pluginCfg = `[plugin]

name="gun-rig"
description="Zero-guess GLB extras weapon rigger for Godot 4.7.2: reads WeaponRoot, Socket_*, movable_parts, stats, and Mixamo hand_bone_rotations to build a rigged .tscn weapon scene with gun-only VFX & audio."
author="ArsenalFX Studio"
version="2.0.0"
script="plugin.gd"
`;

  const pluginGd = `@tool
extends EditorPlugin

const DOCK_SCRIPT := preload("res://addons/gun-rig/gun_rig_dock.gd")
var _dock: Control = null


func _enter_tree() -> void:
\t_dock = DOCK_SCRIPT.new()
\t_dock.name = "gun-rig"
\tadd_control_to_bottom_panel(_dock, "gun-rig")


func _exit_tree() -> void:
\tif _dock != null:
\t\tremove_control_from_bottom_panel(_dock)
\t\t_dock.queue_free()
\t\t_dock = null
`;

  const extrasReaderGd = `@tool
class_name GlbExtrasReader
extends RefCounted

const GLB_MAGIC := 0x46546C67
const GLB_CHUNK_JSON := 0x4E4F534A


static func parse_glb_extras(glb_path: String, schema: Dictionary) -> Dictionary:
\tvar abs_path := glb_path
\tif glb_path.begins_with("res://") or glb_path.begins_with("user://"):
\t\tabs_path = ProjectSettings.globalize_path(glb_path)

\tvar file := FileAccess.open(abs_path, FileAccess.READ)
\tif file == null:
\t\treturn { "ok": false, "error": "Cannot open GLB file: %s" % glb_path }

\tif file.get_length() < 20:
\t\treturn { "ok": false, "error": "GLB file is too small." }

\tvar magic := file.get_32()
\tvar version := file.get_32()
\tvar _total_len := file.get_32()
\tvar chunk_len := file.get_32()
\tvar chunk_type := file.get_32()

\tif magic != GLB_MAGIC or version != 2 or chunk_type != GLB_CHUNK_JSON:
\t\treturn { "ok": false, "error": "Invalid glTF 2.0 binary header or JSON chunk." }

\tvar json_bytes := file.get_buffer(chunk_len)
\tfile.close()

\tvar json_text := json_bytes.get_string_from_utf8()
\tvar parsed = JSON.parse_string(json_text)
\tif typeof(parsed) != TYPE_DICTIONARY:
\t\treturn { "ok": false, "error": "Failed to parse glTF JSON chunk." }

\tvar gltf: Dictionary = parsed
\tvar asset: Dictionary = gltf.get("asset", {})
\tvar asset_extras: Dictionary = asset.get("extras", {}) if typeof(asset.get("extras", null)) == TYPE_DICTIONARY else {}
\tvar nodes: Array = gltf.get("nodes", [])

\tvar role_keys: Array = schema.get("roleKeysOnNodes", ["socket_role", "role", "rig_role", "part", "socket", "type"])
\tvar asset_containers: Array = schema.get("assetContainers", ["sockets", "parts", "rig", "anchors", "bones"])
\tvar canonical_map: Dictionary = schema.get("canonicalRoles", {})
\tvar movable_map: Dictionary = schema.get("movablePartsNodeMap", {
\t\t"Part_Bolt": "bolt",
\t\t"Part_Magazine": "magazine",
\t\t"Part_Trigger": "trigger",
\t\t"Part_Selector": "selector",
\t\t"Part_Stock": "stock"
\t})

\tvar all_node_names: Dictionary = {}
\tfor idx in range(nodes.size()):
\t\tvar node_dict = nodes[idx]
\t\tif typeof(node_dict) == TYPE_DICTIONARY:
\t\t\tvar nm: String = str(node_dict.get("name", "Node_%d" % idx))
\t\t\tall_node_names[nm] = idx

\tvar roles: Dictionary = {}
\tvar raw_node_extras: Array = []
\tvar weapon_meta: Dictionary = {}

\tfor i in range(nodes.size()):
\t\tvar n = nodes[i]
\t\tif typeof(n) != TYPE_DICTIONARY:
\t\t\tcontinue
\t\tvar n_name: String = str(n.get("name", "Node_%d" % i))
\t\tif not n.has("extras") or typeof(n["extras"]) != TYPE_DICTIONARY:
\t\t\tcontinue

\t\tvar ex: Dictionary = n["extras"]
\t\traw_node_extras.append({ "index": i, "name": n_name, "extras": ex })

\t\t# 1. Detect WeaponEngine WeaponRoot / primary Part_Receiver metadata object
\t\tif ex.has("weapon_id") and ex.has("stats") and typeof(ex["stats"]) == TYPE_DICTIONARY:
\t\t\tif weapon_meta.is_empty() or n_name == "WeaponRoot":
\t\t\t\tweapon_meta = ex

\t\t# 2. WeaponEngine Socket_* 'socket_role' mapping (disambiguating rail_mount)
\t\tif ex.has("socket_role") and typeof(ex["socket_role"]) == TYPE_STRING:
\t\t\tvar raw_sr := str(ex["socket_role"]).to_lower()
\t\t\tvar canon_sr := _resolve_socket_role(n_name, raw_sr, canonical_map)
\t\t\troles[canon_sr] = {
\t\t\t\t"node_name": n_name,
\t\t\t\t"node_index": i,
\t\t\t\t"extras": ex,
\t\t\t\t"raw_role": raw_sr
\t\t\t}
\t\t\tcontinue

\t\t# 3. Socket_Grip_Right & Socket_Shoulder special WeaponEngine nodes
\t\tif n_name == "Socket_Grip_Right" or (ex.has("wrist_bone") and ex.has("bones")):
\t\t\troles["grip_right"] = {
\t\t\t\t"node_name": n_name,
\t\t\t\t"node_index": i,
\t\t\t\t"extras": ex,
\t\t\t\t"raw_role": "grip_right"
\t\t\t}
\t\t\tcontinue

\t\tif n_name == "Socket_Shoulder" and ex.has("position"):
\t\t\troles["shoulder"] = {
\t\t\t\t"node_name": n_name,
\t\t\t\t"node_index": i,
\t\t\t\t"extras": ex,
\t\t\t\t"raw_role": "shoulder"
\t\t\t}
\t\t\tcontinue

\t\t# 4. Generic explicit role keys on nodes[i].extras
\t\tvar explicit_role := ""
\t\tfor rk in role_keys:
\t\t\tif ex.has(rk) and typeof(ex[rk]) == TYPE_STRING:
\t\t\t\texplicit_role = str(ex[rk]).to_lower()
\t\t\t\tbreak

\t\tif explicit_role != "":
\t\t\tvar canonical := _resolve_canonical_role(explicit_role, canonical_map)
\t\t\troles[canonical] = {
\t\t\t\t"node_name": n_name,
\t\t\t\t"node_index": i,
\t\t\t\t"extras": ex,
\t\t\t\t"raw_role": explicit_role
\t\t\t}

\t\tfor canon_role in canonical_map.keys():
\t\t\tvar aliases: Array = canonical_map[canon_role]
\t\t\tfor alias in aliases:
\t\t\t\tif ex.get(alias, false) == true and not roles.has(canon_role):
\t\t\t\t\troles[canon_role] = {
\t\t\t\t\t\t"node_name": n_name,
\t\t\t\t\t\t"node_index": i,
\t\t\t\t\t\t"extras": ex,
\t\t\t\t\t\t"raw_role": alias
\t\t\t\t\t}

\t# 5. Authorize Part_* moving parts STRICTLY from WeaponRoot.extras.movable_parts (zero guessing!)
\tvar authorized_movable: Array = []
\tif weapon_meta.has("movable_parts") and typeof(weapon_meta["movable_parts"]) == TYPE_ARRAY:
\t\tfor part_item in weapon_meta["movable_parts"]:
\t\t\tvar part_name := str(part_item)
\t\t\tif all_node_names.has(part_name):
\t\t\t\tauthorized_movable.append(part_name)
\t\t\t\tvar part_role: String = str(movable_map.get(part_name, part_name.to_lower()))
\t\t\t\troles[part_role] = {
\t\t\t\t\t"node_name": part_name,
\t\t\t\t\t"node_index": int(all_node_names[part_name]),
\t\t\t\t\t"extras": {},
\t\t\t\t\t"raw_role": "movable_parts"
\t\t\t\t}

\t# 6. Merge explicit sockets from WeaponRoot.extras.sockets if not already captured from Socket_* node extras
\tif weapon_meta.has("sockets") and typeof(weapon_meta["sockets"]) == TYPE_DICTIONARY:
\t\tvar wm_sockets: Dictionary = weapon_meta["sockets"]
\t\tfor sock_key in wm_sockets.keys():
\t\t\tvar sk := str(sock_key)
\t\t\tvar sval = wm_sockets[sock_key]
\t\t\tvar canon_sk := _resolve_socket_name_to_role(sk)
\t\t\tif not roles.has(canon_sk):
\t\t\t\tvar entry: Dictionary = { "extras": sval if typeof(sval) == TYPE_DICTIONARY else {} }
\t\t\t\tif all_node_names.has(sk):
\t\t\t\t\tentry["node_name"] = sk
\t\t\t\t\tentry["node_index"] = int(all_node_names[sk])
\t\t\t\tif typeof(sval) == TYPE_DICTIONARY and sval.has("position") and typeof(sval["position"]) == TYPE_ARRAY:
\t\t\t\t\tvar sp: Array = sval["position"]
\t\t\t\t\tif sp.size() >= 3:
\t\t\t\t\t\tentry["offset"] = Vector3(float(sp[0]), float(sp[1]), float(sp[2]))
\t\t\t\troles[canon_sk] = entry

\t# 7. Legacy asset.extras fallback containers
\tfor container_key in asset_containers:
\t\tif asset_extras.has(container_key) and typeof(asset_extras[container_key]) == TYPE_DICTIONARY:
\t\t\tvar container: Dictionary = asset_extras[container_key]
\t\t\tfor raw_key in container.keys():
\t\t\t\tvar canon := _resolve_canonical_role(str(raw_key).to_lower(), canonical_map)
\t\t\t\tif roles.has(canon):
\t\t\t\t\tcontinue
\t\t\t\tvar val = container[raw_key]
\t\t\t\tif typeof(val) == TYPE_STRING:
\t\t\t\t\troles[canon] = { "node_name": str(val), "extras": {} }
\t\t\t\telif typeof(val) == TYPE_DICTIONARY:
\t\t\t\t\tvar entry: Dictionary = { "extras": val }
\t\t\t\t\tif val.has("node"):
\t\t\t\t\t\tentry["node_name"] = str(val["node"])
\t\t\t\t\tif val.has("position") and typeof(val["position"]) == TYPE_ARRAY:
\t\t\t\t\t\tvar p: Array = val["position"]
\t\t\t\t\t\tif p.size() >= 3:
\t\t\t\t\t\t\tentry["offset"] = Vector3(float(p[0]), float(p[1]), float(p[2]))
\t\t\t\t\troles[canon] = entry
\t\t\t\telif typeof(val) == TYPE_ARRAY and val.size() >= 3:
\t\t\t\t\troles[canon] = {
\t\t\t\t\t\t"offset": Vector3(float(val[0]), float(val[1]), float(val[2])),
\t\t\t\t\t\t"extras": {}
\t\t\t\t\t}

\tvar missing_required: Array = []
\tfor req in ["muzzle"]:
\t\tif not roles.has(req):
\t\t\tmissing_required.append(req)

\treturn {
\t\t"ok": true,
\t\t"asset_extras": asset_extras,
\t\t"weapon_meta": weapon_meta,
\t\t"authorized_movable_parts": authorized_movable,
\t\t"roles": roles,
\t\t"raw_node_extras": raw_node_extras,
\t\t"node_count": nodes.size(),
\t\t"missing_required": missing_required
\t}


static func _resolve_socket_role(node_name: String, raw_sr: String, canonical_map: Dictionary) -> String:
\tif raw_sr == "muzzle":
\t\treturn "muzzle"
\tif raw_sr == "eject_port":
\t\treturn "ejection_port"
\tif raw_sr == "magazine_well":
\t\treturn "magazine_well"
\tif raw_sr == "camera_ads":
\t\treturn "ads_camera"
\tif raw_sr == "rail_mount":
\t\tif node_name == "Socket_Underbarrel" or node_name.to_lower().contains("underbarrel"):
\t\t\treturn "underbarrel_rail"
\t\treturn "optic_rail"
\treturn _resolve_canonical_role(raw_sr, canonical_map)


static func _resolve_socket_name_to_role(sock_name: String) -> String:
\tmatch sock_name:
\t\t"Socket_Muzzle":
\t\t\treturn "muzzle"
\t\t"Socket_Eject":
\t\t\treturn "ejection_port"
\t\t"Socket_Mag":
\t\t\treturn "magazine_well"
\t\t"Socket_Optic":
\t\t\treturn "optic_rail"
\t\t"Socket_Underbarrel":
\t\t\treturn "underbarrel_rail"
\t\t"Socket_ADS":
\t\t\treturn "ads_camera"
\t\t"Socket_Grip_Right":
\t\t\treturn "grip_right"
\t\t"Socket_Shoulder":
\t\t\treturn "shoulder"
\t\t_:
\t\t\treturn sock_name.to_lower()


static func _resolve_canonical_role(raw_role: String, canonical_map: Dictionary) -> String:
\tfor canon in canonical_map.keys():
\t\tvar aliases: Array = canonical_map[canon]
\t\tif raw_role == canon or aliases.has(raw_role):
\t\t\treturn str(canon)
\treturn raw_role
`;

  const muzzleFlashShader = `shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded;

uniform float intensity : hint_range(0.0, 3.0) = 0.0;
uniform float time_offset = 0.0;
uniform vec4 core_color : source_color = ${gdColor(preset.vfx.flashCoreColor)};
uniform vec4 mid_color : source_color = ${gdColor(preset.vfx.flashMidColor)};
uniform vec4 outer_color : source_color = ${gdColor(preset.vfx.flashOuterColor)};

float hash21(vec2 p) {
\treturn fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise2d(vec2 p) {
\tvec2 i = floor(p);
\tvec2 f = fract(p);
\tvec2 u = f * f * (3.0 - 2.0 * f);
\treturn mix(
\t\tmix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
\t\tmix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
\t\tu.y
\t);
}

void fragment() {
\tfloat axial = 1.0 - UV.y;
\tfloat radial = 1.0 - abs(UV.x - 0.5) * 2.0;
\tfloat turb = noise2d(vec2(UV.x * 10.0, UV.y * 6.5 - time_offset * 22.0));
\tfloat plume = pow(max(0.0, radial), 1.65) * pow(max(0.0, axial), 0.78);
\tfloat flame = plume * (0.48 + 0.85 * turb);

\tvec3 col = mix(outer_color.rgb, mid_color.rgb, smoothstep(0.12, 0.52, flame));
\tcol = mix(col, core_color.rgb, smoothstep(0.55, 0.90, flame));
\tfloat alpha = clamp(flame * intensity, 0.0, 1.0);
\tif (alpha < 0.01) {
\t\tdiscard;
\t}
\tALBEDO = col * (1.35 + intensity * 0.9);
\tALPHA = alpha;
}
`;

  const projectileScript = `extends Node3D

@export var speed: float = ${preset.vfx.tracerSpeed.toFixed(2)}
@export var drag: float = ${preset.vfx.bulletDrag.toFixed(3)}
@export var gravity: float = 9.81
@export var max_range_m: float = 120.0
@export var max_age_s: float = 1.6

var velocity: Vector3 = Vector3.ZERO
var _age: float = 0.0
var _distance_traveled: float = 0.0


func launch(forward_dir: Vector3, launch_speed: float, range_limit_m: float = 120.0) -> void:
\tspeed = launch_speed
\tmax_range_m = maxf(10.0, range_limit_m)
\tvelocity = forward_dir.normalized() * speed
\tlook_at(global_position + forward_dir, Vector3.UP)


func _physics_process(delta: float) -> void:
\t_age += delta
\tif _age >= max_age_s or _distance_traveled >= max_range_m:
\t\tqueue_free()
\t\treturn

\tvar drag_factor := exp(-drag * delta)
\tvelocity *= drag_factor
\tvelocity.y -= gravity * delta

\tvar step := velocity * delta
\tvar next_pos := global_position + step
\t_distance_traveled += step.length()

\tvar space := get_world_3d().direct_space_state
\tif space != null:
\t\tvar query := PhysicsRayQueryParameters3D.create(global_position, next_pos)
\t\tvar hit := space.intersect_ray(query)
\t\tif not hit.is_empty():
\t\t\tglobal_position = hit["position"]
\t\t\tqueue_free()
\t\t\treturn

\tglobal_position = next_pos
\tif velocity.length_squared() > 0.001:
\t\tlook_at(global_position + velocity.normalized(), Vector3.UP)
`;

  const controllerScript = `extends Node3D

signal fired(camera_trauma: float, fov_kick: float)
signal reloaded(ammo_in_mag: int, reserve_ammo: int)
signal ammo_changed(ammo_in_mag: int, reserve_ammo: int)
signal silencer_toggled(enabled: bool)
signal fire_mode_changed(mode: String)

@export_group("Weapon Identity & Stats (From WeaponRoot.extras)")
@export var weapon_id: String = "${preset.id}"
@export var weapon_display_name: String = "${preset.name}"
@export var weapon_category: String = "${preset.category}"
@export var sound_bank: String = "${preset.id}"
@export var damage: float = 28.0
@export var rpm: float = ${preset.rpm.toFixed(1)}
@export var fire_mode: String = "${preset.defaultFireMode}"
@export var mag_size: int = 30
@export var ammo_in_mag: int = 30
@export var reserve_ammo: int = 180
@export var reload_duration_s: float = ${profile.audio.reload_duration_s.toFixed(2)}
@export var is_silenced: bool = ${preset.audio.suppressed ? 'true' : 'false'}
@export var dimensions_m: Vector3 = Vector3(0.06, 0.24, 0.78)

@export_group("Ballistics & ADS (From WeaponRoot.extras.stats)")
@export var tracer_speed: float = ${profile.vfx.tracer_speed.toFixed(2)}
@export var pellet_count: int = ${profile.vfx.pellet_count}
@export var hip_spread_deg: float = ${(preset.vfx.spreadRad * (180 / Math.PI)).toFixed(2)}
@export var ads_spread_deg: float = 0.35
@export var ads_fov: float = 55.0
@export var ads_time_s: float = 0.22
@export var range_m: float = 120.0
@export var bullet_drag: float = ${profile.vfx.bullet_drag.toFixed(3)}
@export var tracer_color: Color = ${gdColor(preset.vfx.tracerColor)}

@export_group("Recoil Spring")
@export var recoil_kick_z: float = ${preset.recoil.kickZ.toFixed(4)}
@export var recoil_kick_pitch_rad: float = ${preset.recoil.kickPitchRad.toFixed(4)}
@export var recoil_kick_yaw_jitter_rad: float = ${preset.recoil.kickYawJitterRad.toFixed(4)}
@export var recoil_stiffness: float = ${preset.recoil.stiffness.toFixed(1)}
@export var recoil_damping: float = ${preset.recoil.damping.toFixed(1)}
@export var camera_trauma: float = ${preset.recoil.cameraTrauma.toFixed(3)}
@export var fov_kick_deg: float = ${preset.recoil.fovKickDeg.toFixed(2)}
@export var flash_duration_s: float = ${(preset.vfx.flashDurationMs / 1000).toFixed(3)}
@export var flash_intensity: float = ${overrides.flashIntensity.toFixed(2)}

@export_group("Rigged Sockets (Bound From Socket_*.extras)")
@export var weapon_body_pivot: Node3D
@export var muzzle_socket: Node3D
@export var ejection_socket: Node3D
@export var magazine_well_socket: Node3D
@export var optic_socket: Node3D
@export var ads_camera_socket: Node3D
@export var underbarrel_socket: Node3D
@export var grip_right_socket: Node3D
@export var shoulder_socket: Node3D

@export_group("Rigged Moving Parts (Authorized via movable_parts)")
@export var bolt_node: Node3D
@export var magazine_node: Node3D
@export var trigger_node: Node3D
@export var selector_node: Node3D
@export var stock_node: Node3D

@export_group("Mixamo Hand Rig Data (From GLB Extras)")
@export var bone_attach_data: Dictionary = {}
@export var hand_bone_rotations_data: Dictionary = {}
@export var right_grip_pose_data: Dictionary = {}

@export_group("Gun-Only VFX & Audio (No Walk / Ambient)")
@export var muzzle_flash_root: Node3D
@export var muzzle_light: OmniLight3D
@export var spark_particles: GPUParticles3D
@export var smoke_particles: GPUParticles3D
@export var brass_particles: GPUParticles3D
@export var fire_player: AudioStreamPlayer3D
@export var suppressed_fire_player: AudioStreamPlayer3D
@export var recoil_player: AudioStreamPlayer3D
@export var reload_player: AudioStreamPlayer3D

const PROJECTILE_SCRIPT := preload("res://addons/gun-rig/runtime/gun_projectile.gd")

var _recoil_pos_z: float = 0.0
var _recoil_vel_z: float = 0.0
var _recoil_pitch: float = 0.0
var _recoil_vel_pitch: float = 0.0
var _recoil_yaw: float = 0.0
var _recoil_vel_yaw: float = 0.0
var _bolt_offset: float = 0.0
var _trigger_pull: float = 0.0
var _is_aiming: bool = false
var _ads_weight: float = 0.0

var _flash_age_s: float = 99.0
var _auto_firing: bool = false
var _auto_cooldown_s: float = 0.0
var _burst_remaining: int = 0
var _reloading: bool = false
var _reload_t: float = 0.0

var _base_mag_pos: Vector3 = Vector3.ZERO
var _base_bolt_pos: Vector3 = Vector3.ZERO
var _base_trigger_rot: Vector3 = Vector3.ZERO
var _base_selector_rot: Vector3 = Vector3.ZERO


func _ready() -> void:
\tif magazine_node != null:
\t\t_base_mag_pos = magazine_node.position
\tif bolt_node != null:
\t\t_base_bolt_pos = bolt_node.position
\tif trigger_node != null:
\t\t_base_trigger_rot = trigger_node.rotation
\tif selector_node != null:
\t\t_base_selector_rot = selector_node.rotation
\t_apply_selector_rotation()
\t_set_flash_intensity(0.0)


func set_silenced(enabled: bool) -> void:
\tis_silenced = enabled
\temit_signal("silencer_toggled", enabled)


func set_fire_mode(mode: String) -> void:
\tfire_mode = mode.to_lower()
\t_apply_selector_rotation()
\temit_signal("fire_mode_changed", fire_mode)


func set_aiming(aiming: bool) -> void:
\t_is_aiming = aiming


func get_current_spread_rad() -> float:
\tvar deg := lerpf(hip_spread_deg, ads_spread_deg, _ads_weight)
\treturn deg_to_rad(deg)


func apply_ads_camera(cam: Camera3D, base_fov: float, delta: float) -> void:
\tif cam == null:
\t\treturn
\tcam.fov = lerpf(base_fov, ads_fov, _ads_weight)
\tif ads_camera_socket != null and _ads_weight > 0.01:
\t\tcam.global_transform = cam.global_transform.interpolate_with(
\t\t\tads_camera_socket.global_transform,
\t\t\tclampf(delta * (1.0 / maxf(0.05, ads_time_s)) * 2.0, 0.0, 1.0) * _ads_weight
\t\t)


func get_right_hand_attach_transform() -> Transform3D:
\tvar pos := Vector3.ZERO
\tvar p_arr = bone_attach_data.get("weapon_offset_position", null)
\tif typeof(p_arr) == TYPE_ARRAY and p_arr.size() >= 3:
\t\tpos = Vector3(float(p_arr[0]), float(p_arr[1]), float(p_arr[2]))

\tvar basis := Basis.IDENTITY
\tvar q_arr = bone_attach_data.get("weapon_offset_quaternion", null)
\tif typeof(q_arr) == TYPE_ARRAY and q_arr.size() >= 4:
\t\tvar q := Quaternion(float(q_arr[0]), float(q_arr[1]), float(q_arr[2]), float(q_arr[3])).normalized()
\t\tbasis = Basis(q)
\telse:
\t\tvar r_arr = bone_attach_data.get("weapon_offset_rotation", null)
\t\tif typeof(r_arr) == TYPE_ARRAY and r_arr.size() >= 3:
\t\t\tbasis = Basis.from_euler(Vector3(float(r_arr[0]), float(r_arr[1]), float(r_arr[2])))
\treturn Transform3D(basis, pos)


func get_hand_bone_poses() -> Array:
\tvar bones = hand_bone_rotations_data.get("bones", [])
\treturn bones if typeof(bones) == TYPE_ARRAY else []


func start_auto_fire() -> void:
\tif fire_mode == "burst":
\t\t_burst_remaining = 3
\t\t_auto_firing = true
\t\treturn
\t_auto_firing = true


func stop_auto_fire() -> void:
\t_auto_firing = false


func reload() -> void:
\tif _reloading or reserve_ammo <= 0 or ammo_in_mag >= mag_size:
\t\treturn
\t_reloading = true
\t_reload_t = 0.0
\t_auto_firing = false
\t_burst_remaining = 0
\tif reload_player != null:
\t\treload_player.play()


func fire() -> void:
\tif _reloading:
\t\treturn
\tif mag_size > 0 and ammo_in_mag <= 0:
\t\t_auto_firing = false
\t\treload()
\t\treturn

\tif mag_size > 0:
\t\tammo_in_mag -= 1
\t\temit_signal("ammo_changed", ammo_in_mag, reserve_ammo)

\t# 1. Spring recoil impulse + bolt reciprocation + trigger pull
\tvar scale := 0.8 if is_silenced else 1.0
\t_recoil_vel_z += recoil_kick_z * 16.0 * scale
\t_recoil_vel_pitch += recoil_kick_pitch_rad * 18.0 * scale
\t_recoil_vel_yaw += randf_range(-1.0, 1.0) * recoil_kick_yaw_jitter_rad * 14.0
\t_bolt_offset = 1.0
\t_trigger_pull = 1.0

\t# 2. Volumetric muzzle flash, particles, & ejected brass
\t_flash_age_s = 0.0
\tif muzzle_flash_root != null:
\t\tmuzzle_flash_root.visible = true
\t\tmuzzle_flash_root.rotation.z = randf() * TAU
\t\tmuzzle_flash_root.scale = Vector3.ONE * (0.42 if is_silenced else 1.0)
\t_set_flash_intensity(flash_intensity * (0.38 if is_silenced else 1.0))

\tif spark_particles != null:
\t\tspark_particles.restart()
\t\tspark_particles.emitting = true
\tif smoke_particles != null:
\t\tsmoke_particles.restart()
\t\tsmoke_particles.emitting = true
\tif brass_particles != null:
\t\tbrass_particles.restart()
\t\tbrass_particles.emitting = true

\t# 3. Spawn ballistic projectiles / tracers from rigged Socket_Muzzle
\t_spawn_projectiles()

\t# 4. Gun-only positional audio (no walk/ambient)
\tvar shot_player := suppressed_fire_player if (is_silenced and suppressed_fire_player != null) else fire_player
\tif shot_player != null:
\t\tshot_player.pitch_scale = randf_range(0.96, 1.04)
\t\tshot_player.play()
\tif recoil_player != null:
\t\trecoil_player.pitch_scale = randf_range(0.95, 1.05)
\t\trecoil_player.play()

\temit_signal("fired", camera_trauma * scale, fov_kick_deg * scale)


func _spawn_projectiles() -> void:
\tvar origin_node := muzzle_socket if muzzle_socket != null else self
\tvar root_parent := get_tree().current_scene if get_tree() != null else get_parent()
\tif root_parent == null:
\t\treturn

\tvar forward := -origin_node.global_transform.basis.z.normalized()
\tvar active_spread := get_current_spread_rad()
\tfor i in range(max(1, pellet_count)):
\t\tvar proj := Node3D.new()
\t\tproj.set_script(PROJECTILE_SCRIPT)
\t\tvar mesh_inst := MeshInstance3D.new()
\t\tvar cyl := CylinderMesh.new()
\t\tcyl.top_radius = 0.004
\t\tcyl.bottom_radius = 0.009
\t\tcyl.height = 0.22
\t\tvar mat := StandardMaterial3D.new()
\t\tmat.albedo_color = tracer_color
\t\tmat.emission_enabled = true
\t\tmat.emission = tracer_color
\t\tmat.emission_energy_multiplier = 2.4
\t\tmesh_inst.mesh = cyl
\t\tmesh_inst.material_override = mat
\t\tmesh_inst.rotation_degrees.x = 90.0
\t\tproj.add_child(mesh_inst)

\t\troot_parent.add_child(proj)
\t\tproj.global_position = origin_node.global_position

\t\tvar spread_dir := forward
\t\tspread_dir += origin_node.global_transform.basis.x * randf_range(-active_spread, active_spread)
\t\tspread_dir += origin_node.global_transform.basis.y * randf_range(-active_spread, active_spread)
\t\tproj.call("launch", spread_dir.normalized(), tracer_speed, range_m)


func _process(delta: float) -> void:
\t# ADS blend
\tvar ads_rate := 1.0 / maxf(0.05, ads_time_s)
\t_ads_weight = move_toward(_ads_weight, 1.0 if _is_aiming else 0.0, delta * ads_rate)

\t# Cyclic / burst firing
\tif _auto_firing and (fire_mode == "auto" or _burst_remaining > 0):
\t\t_auto_cooldown_s -= delta
\t\tif _auto_cooldown_s <= 0.0:
\t\t\tfire()
\t\t\t_auto_cooldown_s = 60.0 / max(1.0, rpm)
\t\t\tif fire_mode == "burst":
\t\t\t\t_burst_remaining -= 1
\t\t\t\tif _burst_remaining <= 0:
\t\t\t\t\t_auto_firing = false
\telse:
\t\t_auto_cooldown_s = 0.0

\t# Recoil spring solver
\tvar acc_z := -recoil_stiffness * _recoil_pos_z - recoil_damping * _recoil_vel_z
\t_recoil_vel_z += acc_z * delta
\t_recoil_pos_z += _recoil_vel_z * delta

\tvar acc_p := -recoil_stiffness * _recoil_pitch - recoil_damping * _recoil_vel_pitch
\t_recoil_vel_pitch += acc_p * delta
\t_recoil_pitch += _recoil_vel_pitch * delta

\tvar acc_y := -recoil_stiffness * _recoil_yaw - recoil_damping * _recoil_vel_yaw
\t_recoil_vel_yaw += acc_y * delta
\t_recoil_yaw += _recoil_vel_yaw * delta

\t_bolt_offset = max(0.0, _bolt_offset - delta * 9.5)
\t_trigger_pull = max(0.0, _trigger_pull - delta * 14.0)

\t# Reload rig animation on authorized Part_Magazine & Part_Bolt
\tvar reload_cant := 0.0
\tvar reload_bolt := 0.0
\tif _reloading:
\t\t_reload_t += delta
\t\tvar p: float = clamp(_reload_t / max(0.2, reload_duration_s), 0.0, 1.0)
\t\treload_cant = sin(min(1.0, p / 0.16) * (PI * 0.5)) * sin(min(1.0, (1.0 - p) / 0.16) * (PI * 0.5))
\t\tif magazine_node != null:
\t\t\tvar drop_y := 0.0
\t\t\tif p >= 0.05 and p < 0.25:
\t\t\t\tdrop_y = -0.22 * sin(((p - 0.05) / 0.20) * (PI * 0.5))
\t\t\telif p >= 0.25 and p < 0.40:
\t\t\t\tdrop_y = -0.22
\t\t\telif p >= 0.40 and p < 0.60:
\t\t\t\tvar k := (p - 0.40) / 0.20
\t\t\t\tdrop_y = -0.22 * (1.0 - k * k)
\t\t\tmagazine_node.position = _base_mag_pos + Vector3(0.0, drop_y, 0.0)

\t\tif p >= 0.66 and p < 0.90:
\t\t\tvar bk := (p - 0.66) / 0.24
\t\t\treload_bolt = (bk / 0.65) * 0.068 if bk < 0.65 else (1.0 - (bk - 0.65) / 0.35) * 0.068

\t\tif p >= 1.0:
\t\t\t_reloading = false
\t\t\tvar needed := maxi(0, mag_size - ammo_in_mag)
\t\t\tvar loaded := mini(needed, reserve_ammo)
\t\t\tammo_in_mag += loaded
\t\t\treserve_ammo -= loaded
\t\t\t_reset_rig_parts()
\t\t\temit_signal("reloaded", ammo_in_mag, reserve_ammo)
\t\t\temit_signal("ammo_changed", ammo_in_mag, reserve_ammo)

\tif weapon_body_pivot != null:
\t\tweapon_body_pivot.position = Vector3(0.0, reload_cant * 0.03, _recoil_pos_z)
\t\tweapon_body_pivot.rotation = Vector3(_recoil_pitch + reload_cant * 0.12, _recoil_yaw, reload_cant * 0.28)
\tif bolt_node != null:
\t\tbolt_node.position = _base_bolt_pos + Vector3(0.0, 0.0, max(_bolt_offset * 0.055, reload_bolt))
\tif trigger_node != null:
\t\ttrigger_node.rotation = _base_trigger_rot + Vector3(-_trigger_pull * 0.35, 0.0, 0.0)

\t# Volumetric muzzle flash decay
\tif _flash_age_s < flash_duration_s:
\t\t_flash_age_s += delta
\t\tvar env := maxf(0.0, 1.0 - (_flash_age_s / max(0.01, flash_duration_s)))
\t\t_set_flash_intensity(env * env * flash_intensity * (0.38 if is_silenced else 1.0))
\t\tif _flash_age_s >= flash_duration_s:
\t\t\t_set_flash_intensity(0.0)
\t\t\tif muzzle_flash_root != null:
\t\t\t\tmuzzle_flash_root.visible = false


func _apply_selector_rotation() -> void:
\tif selector_node == null:
\t\treturn
\tvar angle_rad := 0.0
\tif fire_mode == "burst":
\t\tangle_rad = deg_to_rad(45.0)
\telif fire_mode == "auto":
\t\tangle_rad = deg_to_rad(90.0)
\tselector_node.rotation = _base_selector_rot + Vector3(angle_rad, 0.0, 0.0)


func _reset_rig_parts() -> void:
\tif magazine_node != null:
\t\tmagazine_node.position = _base_mag_pos
\tif bolt_node != null:
\t\tbolt_node.position = _base_bolt_pos
\tif trigger_node != null:
\t\ttrigger_node.rotation = _base_trigger_rot


func _set_flash_intensity(val: float) -> void:
\tif muzzle_light != null:
\t\tmuzzle_light.light_energy = val * 4.5
\tif muzzle_flash_root == null:
\t\treturn
\tfor child in muzzle_flash_root.get_children():
\t\tif child is MeshInstance3D and child.material_override is ShaderMaterial:
\t\t\tvar mat := child.material_override as ShaderMaterial
\t\t\tmat.set_shader_parameter("intensity", val)
\t\t\tmat.set_shader_parameter("time_offset", _flash_age_s)
`;

  const rigBuilderGd = `@tool
class_name GunRigBuilder
extends RefCounted

const EXTRAS_READER := preload("res://addons/gun-rig/glb_extras_reader.gd")
const CONTROLLER_SCRIPT := preload("res://addons/gun-rig/runtime/gun_weapon_controller.gd")
const FLASH_SHADER := preload("res://addons/gun-rig/runtime/muzzle_flash.gdshader")


static func build_rigged_weapon_scene(
\tglb_res_path: String,
\tpreset: Dictionary,
\toutput_tscn_path: String
) -> Dictionary:
\tvar schema_file := FileAccess.open("res://addons/gun-rig/extras_schema.json", FileAccess.READ)
\tvar schema: Dictionary = {}
\tif schema_file != null:
\t\tvar parsed = JSON.parse_string(schema_file.get_as_text())
\t\tif typeof(parsed) == TYPE_DICTIONARY:
\t\t\tschema = parsed
\t\tschema_file.close()

\tvar extras_report: Dictionary = EXTRAS_READER.parse_glb_extras(glb_res_path, schema)
\tif not extras_report.get("ok", false):
\t\treturn extras_report

\tvar gltf := GLTFDocument.new()
\tvar state := GLTFState.new()
\tvar err := gltf.append_from_file(ProjectSettings.globalize_path(glb_res_path), state)
\tif err != OK:
\t\treturn { "ok": false, "error": "GLTFDocument failed loading %s (err=%d)" % [glb_res_path, err] }

\tvar imported_root: Node = gltf.generate_scene(state)
\tif imported_root == null:
\t\treturn { "ok": false, "error": "GLTFDocument returned null scene." }

\tvar weapon_meta: Dictionary = extras_report.get("weapon_meta", {})
\tvar stats: Dictionary = weapon_meta.get("stats", {}) if typeof(weapon_meta.get("stats", null)) == TYPE_DICTIONARY else {}
\tvar weapon_id: String = str(weapon_meta.get("weapon_id", preset.get("weapon_id", "assault_rifle")))
\tvar weapon_name: String = str(weapon_meta.get("name", preset.get("weapon_name", weapon_id)))
\tvar weapon_cat: String = str(weapon_meta.get("category", preset.get("category", "assault_rifle")))

\tvar root := Node3D.new()
\troot.name = "%sRig" % weapon_id.to_pascal_case()
\troot.set_script(CONTROLLER_SCRIPT)

\tvar body_pivot := Node3D.new()
\tbody_pivot.name = "WeaponBodyPivot"
\troot.add_child(body_pivot)
\timported_root.name = "WeaponModel"
\tbody_pivot.add_child(imported_root)

\tvar roles: Dictionary = extras_report.get("roles", {})
\tvar bound_nodes: Dictionary = {}

\tfor role in roles.keys():
\t\tvar spec: Dictionary = roles[role]
\t\tvar found: Node3D = null
\t\tif spec.has("node_name"):
\t\t\tvar cand := imported_root.find_child(str(spec["node_name"]), true, false)
\t\t\tif cand is Node3D:
\t\t\t\tfound = cand
\t\tif found == null and spec.has("offset"):
\t\t\tvar marker := Marker3D.new()
\t\t\tmarker.name = "Socket_%s" % str(role).to_pascal_case()
\t\t\tmarker.position = spec["offset"]
\t\t\tbody_pivot.add_child(marker)
\t\t\tfound = marker
\t\tif found != null:
\t\t\tbound_nodes[role] = found

\tvar muzzle_socket: Node3D = bound_nodes.get("muzzle", null)
\tif muzzle_socket == null:
\t\tvar warn_marker := Marker3D.new()
\t\twarn_marker.name = "MuzzleSocket_MissingExtras"
\t\tbody_pivot.add_child(warn_marker)
\t\tmuzzle_socket = warn_marker

\tvar ejection_socket: Node3D = bound_nodes.get("ejection_port", null)
\tif ejection_socket == null:
\t\tvar eject_marker := Marker3D.new()
\t\teject_marker.name = "EjectionSocket_MissingExtras"
\t\tbody_pivot.add_child(eject_marker)
\t\tejection_socket = eject_marker

\t# 1. Volumetric Muzzle Flash + Light + Sparks + Smoke attached to rigged Socket_Muzzle
\tvar vfx_cfg: Dictionary = preset.get("vfx", {})
\tvar flash_root := Node3D.new()
\tflash_root.name = "MuzzleFlashFX"
\tflash_root.visible = false
\tmuzzle_socket.add_child(flash_root)

\tvar flash_mat := ShaderMaterial.new()
\tflash_mat.shader = FLASH_SHADER
\tflash_mat.set_shader_parameter("core_color", Color.html(str(vfx_cfg.get("flash_core_color", "#fff7e6"))))
\tflash_mat.set_shader_parameter("mid_color", Color.html(str(vfx_cfg.get("flash_mid_color", "#ffaa2b"))))
\tflash_mat.set_shader_parameter("outer_color", Color.html(str(vfx_cfg.get("flash_outer_color", "#ff4800"))))

\tfor idx in range(3):
\t\tvar plane := MeshInstance3D.new()
\t\tplane.name = "FlashPlane_%d" % idx
\t\tvar qm := QuadMesh.new()
\t\tqm.size = Vector2(0.22, 0.56)
\t\tqm.center_offset = Vector3(0.0, 0.28, 0.0)
\t\tplane.mesh = qm
\t\tplane.material_override = flash_mat
\t\tplane.rotation.x = -PI * 0.5
\t\tplane.rotation.z = idx * (PI / 3.0)
\t\tflash_root.add_child(plane)

\tvar muzzle_light := OmniLight3D.new()
\tmuzzle_light.name = "MuzzleLight"
\tmuzzle_light.light_color = Color.html(str(vfx_cfg.get("flash_mid_color", "#ffaa2b")))
\tmuzzle_light.light_energy = 0.0
\tmuzzle_light.omni_range = 7.5
\tmuzzle_light.shadow_enabled = false
\tmuzzle_socket.add_child(muzzle_light)

\tvar spark_particles := _create_spark_particles(vfx_cfg)
\tmuzzle_socket.add_child(spark_particles)

\tvar smoke_particles := _create_smoke_particles(vfx_cfg)
\tmuzzle_socket.add_child(smoke_particles)

\t# 2. Brass Casing Ejection attached to Socket_Eject oriented along contact_normal
\tvar eject_normal := Vector3(1.0, 0.65, 0.15)
\tvar eject_spec: Dictionary = roles.get("ejection_port", {})
\tvar eject_extras: Dictionary = eject_spec.get("extras", {}) if typeof(eject_spec.get("extras", null)) == TYPE_DICTIONARY else {}
\tif eject_extras.has("contact_normal") and typeof(eject_extras["contact_normal"]) == TYPE_ARRAY:
\t\tvar cn: Array = eject_extras["contact_normal"]
\t\tif cn.size() >= 3:
\t\t\teject_normal = Vector3(float(cn[0]), float(cn[1]) + 0.65, float(cn[2])).normalized()

\tvar brass_particles: GPUParticles3D = null
\tif bool(preset.get("eject_brass", true)):
\t\tbrass_particles = _create_brass_particles(eject_normal)
\t\tejection_socket.add_child(brass_particles)

\t# 3. Gun-Only 3D Audio resolved strictly from stats.sound_bank / category (NO Walk / Ambient)
\tvar audio_root := Node3D.new()
\taudio_root.name = "GunAudio"
\troot.add_child(audio_root)

\tvar audio_cfg: Dictionary = preset.get("audio", {})
\tvar raw_sound_bank := str(stats.get("sound_bank", preset.get("weapon_id", "assault_rifle")))
\tvar resolved_bank := _resolve_audio_bank(raw_sound_bank, weapon_cat, str(preset.get("weapon_id", "assault_rifle")))
\tvar audio_base := "res://addons/gun-rig/assets/audio/"

\tvar fire_player := _make_audio_player("FirePlayer", audio_base + resolved_bank + "_gunshot.wav")
\tvar sup_player := _make_audio_player("SuppressedFirePlayer", audio_base + resolved_bank + "_gunshot_suppressed.wav")
\tvar recoil_player := _make_audio_player("RecoilMechPlayer", audio_base + resolved_bank + "_recoil_mech.wav")
\tvar reload_player := _make_audio_player("ReloadPlayer", audio_base + resolved_bank + "_reload_rack.wav")
\taudio_root.add_child(fire_player)
\taudio_root.add_child(sup_player)
\taudio_root.add_child(recoil_player)
\taudio_root.add_child(reload_player)

\t# 4. Bind WeaponRoot.extras.stats & metadata onto GunWeaponController
\troot.set("weapon_id", weapon_id)
\troot.set("weapon_display_name", weapon_name)
\troot.set("weapon_category", weapon_cat)
\troot.set("sound_bank", raw_sound_bank)
\troot.set("damage", float(stats.get("damage", 28.0)))
\troot.set("rpm", float(stats.get("fire_rate_rpm", preset.get("rpm", 680.0))))
\troot.set("fire_mode", str(stats.get("fire_mode", preset.get("default_fire_mode", "auto"))))
\tvar mag_sz := int(stats.get("mag_size", 30))
\troot.set("mag_size", mag_sz)
\troot.set("ammo_in_mag", mag_sz)
\troot.set("reserve_ammo", int(stats.get("reserve_ammo", 180)))
\troot.set("reload_duration_s", float(stats.get("reload_time_s", audio_cfg.get("reload_duration_s", 1.18))))
\troot.set("is_silenced", bool(stats.get("suppressed", preset.get("suppressed", false))))

\tif weapon_meta.has("dimensions_m") and typeof(weapon_meta["dimensions_m"]) == TYPE_ARRAY:
\t\tvar dims: Array = weapon_meta["dimensions_m"]
\t\tif dims.size() >= 3:
\t\t\troot.set("dimensions_m", Vector3(float(dims[0]), float(dims[1]), float(dims[2])))

\tvar recoil_cfg: Dictionary = preset.get("recoil", {})
\troot.set("recoil_kick_z", float(stats.get("recoil_kick_z", recoil_cfg.get("kick_z", 0.055))))
\troot.set("recoil_kick_pitch_rad", float(stats.get("recoil_pitch", recoil_cfg.get("kick_pitch_rad", 0.068))))
\troot.set("recoil_kick_yaw_jitter_rad", float(stats.get("recoil_yaw", recoil_cfg.get("kick_yaw_jitter_rad", 0.018))))
\troot.set("recoil_stiffness", float(recoil_cfg.get("stiffness", 240.0)))
\troot.set("recoil_damping", float(recoil_cfg.get("damping", 22.0)))
\troot.set("camera_trauma", float(recoil_cfg.get("camera_trauma", 0.28)))
\troot.set("fov_kick_deg", float(recoil_cfg.get("fov_kick_deg", 1.6)))

\tvar default_hip_deg := rad_to_deg(float(vfx_cfg.get("spread_rad", 0.011)))
\troot.set("hip_spread_deg", float(stats.get("hip_spread_deg", default_hip_deg)))
\troot.set("ads_spread_deg", float(stats.get("ads_spread_deg", 0.35)))
\troot.set("ads_fov", float(stats.get("ads_fov", 55.0)))
\troot.set("ads_time_s", float(stats.get("ads_time_s", 0.22)))
\troot.set("range_m", float(stats.get("range_m", 120.0)))
\troot.set("tracer_speed", float(vfx_cfg.get("tracer_speed", 36.0)))
\troot.set("pellet_count", int(stats.get("pellet_count", vfx_cfg.get("pellet_count", 1))))
\troot.set("bullet_drag", float(vfx_cfg.get("bullet_drag", 0.22)))
\troot.set("tracer_color", Color.html(str(vfx_cfg.get("tracer_color", "#ffcf5c"))))

\t# Sockets
\troot.set("weapon_body_pivot", body_pivot)
\troot.set("muzzle_socket", muzzle_socket)
\troot.set("ejection_socket", ejection_socket)
\troot.set("magazine_well_socket", bound_nodes.get("magazine_well", null))
\troot.set("optic_socket", bound_nodes.get("optic_rail", null))
\troot.set("ads_camera_socket", bound_nodes.get("ads_camera", null))
\troot.set("underbarrel_socket", bound_nodes.get("underbarrel_rail", null))
\troot.set("grip_right_socket", bound_nodes.get("grip_right", null))
\troot.set("shoulder_socket", bound_nodes.get("shoulder", null))

\t# Moving parts (strictly authorized from WeaponRoot.extras.movable_parts)
\troot.set("bolt_node", bound_nodes.get("bolt", null))
\troot.set("magazine_node", bound_nodes.get("magazine", null))
\troot.set("trigger_node", bound_nodes.get("trigger", null))
\troot.set("selector_node", bound_nodes.get("selector", null))
\troot.set("stock_node", bound_nodes.get("stock", null))

\t# Mixamo hand pose & weapon attach transforms
\tvar bone_attach = weapon_meta.get("bone_attach", {})
\tif typeof(bone_attach) == TYPE_DICTIONARY:
\t\troot.set("bone_attach_data", bone_attach)
\tvar hand_rots = weapon_meta.get("hand_bone_rotations", {})
\tif typeof(hand_rots) == TYPE_DICTIONARY:
\t\troot.set("hand_bone_rotations_data", hand_rots)
\tvar grip_spec: Dictionary = roles.get("grip_right", {})
\tif typeof(grip_spec.get("extras", null)) == TYPE_DICTIONARY:
\t\troot.set("right_grip_pose_data", grip_spec["extras"])

\troot.set("muzzle_flash_root", flash_root)
\troot.set("muzzle_light", muzzle_light)
\troot.set("spark_particles", spark_particles)
\troot.set("smoke_particles", smoke_particles)
\troot.set("brass_particles", brass_particles)
\troot.set("fire_player", fire_player)
\troot.set("suppressed_fire_player", sup_player)
\troot.set("recoil_player", recoil_player)
\troot.set("reload_player", reload_player)

\t_set_owner_recursive(root, root)

\tDirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(output_tscn_path.get_base_dir()))
\tvar packed := PackedScene.new()
\tvar pack_err := packed.pack(root)
\tif pack_err != OK:
\t\treturn { "ok": false, "error": "Failed to pack rigged scene (err=%d)" % pack_err }

\tvar save_err := ResourceSaver.save(packed, output_tscn_path)
\troot.queue_free()
\tif save_err != OK:
\t\treturn { "ok": false, "error": "Failed to save .tscn to %s (err=%d)" % [output_tscn_path, save_err] }

\treturn {
\t\t"ok": true,
\t\t"output_tscn": output_tscn_path,
\t\t"weapon_id": weapon_id,
\t\t"resolved_audio_bank": resolved_bank,
\t\t"bound_roles": bound_nodes.keys(),
\t\t"authorized_movable_parts": extras_report.get("authorized_movable_parts", []),
\t\t"missing_required": extras_report.get("missing_required", []),
\t\t"raw_node_extras": extras_report.get("raw_node_extras", []),
\t\t"asset_extras": extras_report.get("asset_extras", {})
\t}


static func _resolve_audio_bank(sound_bank: String, category: String, fallback_id: String) -> String:
\tvar sb := sound_bank.to_lower()
\tvar cat := category.to_lower()
\tif sb.contains("shotgun") or sb.contains("12g") or cat == "shotgun":
\t\treturn "tactical_shotgun"
\tif sb.contains("sniper") or sb.contains("50") or sb.contains("308") or sb.contains("338") or cat == "sniper":
\t\treturn "heavy_sniper"
\tif sb.contains("smg") or sb.contains("pistol") or sb.contains("9mm") or sb.contains("45") or cat == "smg" or cat == "pistol":
\t\treturn "suppressed_smg"
\tif sb.contains("plasma") or sb.contains("energy") or sb.contains("rail"):
\t\treturn "plasma_carbine"
\tif sb.contains("rifle") or sb.contains("556") or sb.contains("762") or cat == "assault_rifle" or cat == "lmg":
\t\treturn "assault_rifle"
\treturn fallback_id


static func _make_audio_player(node_name: String, wav_path: String) -> AudioStreamPlayer3D:
\tvar player := AudioStreamPlayer3D.new()
\tplayer.name = node_name
\tplayer.max_polyphony = 6
\tplayer.unit_size = 6.0
\tif ResourceLoader.exists(wav_path):
\t\tplayer.stream = load(wav_path)
\treturn player


static func _create_spark_particles(vfx_cfg: Dictionary) -> GPUParticles3D:
\tvar p := GPUParticles3D.new()
\tp.name = "SparkParticles"
\tp.emitting = false
\tp.one_shot = true
\tp.explosiveness = 1.0
\tp.amount = clampi(int(vfx_cfg.get("spark_count", 36)), 6, 96)
\tp.lifetime = 0.32

\tvar proc := ParticleProcessMaterial.new()
\tproc.direction = Vector3(0.0, 0.0, -1.0)
\tproc.spread = 22.0
\tproc.initial_velocity_min = float(vfx_cfg.get("spark_speed", 12.0)) * 0.55
\tproc.initial_velocity_max = float(vfx_cfg.get("spark_speed", 12.0)) * 1.15
\tproc.gravity = Vector3(0.0, -9.81, 0.0)
\tproc.damping_min = 2.5
\tproc.damping_max = 4.5
\tp.process_material = proc

\tvar qm := QuadMesh.new()
\tqm.size = Vector2(0.018, 0.065)
\tvar mat := StandardMaterial3D.new()
\tmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
\tmat.albedo_color = Color.html(str(vfx_cfg.get("spark_color", "#ffcf66")))
\tmat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
\tmat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
\tqm.material = mat
\tp.draw_pass_1 = qm
\treturn p


static func _create_smoke_particles(vfx_cfg: Dictionary) -> GPUParticles3D:
\tvar p := GPUParticles3D.new()
\tp.name = "SmokeParticles"
\tp.emitting = false
\tp.one_shot = true
\tp.explosiveness = 0.92
\tp.amount = clampi(int(vfx_cfg.get("smoke_count", 14)), 4, 32)
\tp.lifetime = 1.15

\tvar proc := ParticleProcessMaterial.new()
\tproc.direction = Vector3(0.0, 0.25, -1.0)
\tproc.spread = 28.0
\tproc.initial_velocity_min = 0.7
\tproc.initial_velocity_max = 1.9
\tproc.gravity = Vector3(0.0, 0.35, 0.0)
\tproc.damping_min = 1.8
\tproc.damping_max = 3.2
\tproc.scale_min = 0.8
\tproc.scale_max = 2.4
\tp.process_material = proc

\tvar qm := QuadMesh.new()
\tqm.size = Vector2(0.18, 0.18)
\tvar mat := StandardMaterial3D.new()
\tmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
\tmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
\tvar sc := Color.html(str(vfx_cfg.get("smoke_color", "#8f96a3")))
\tsc.a = clampf(float(vfx_cfg.get("smoke_opacity", 0.42)) * 0.55, 0.08, 0.6)
\tmat.albedo_color = sc
\tmat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
\tqm.material = mat
\tp.draw_pass_1 = qm
\treturn p


static func _create_brass_particles(eject_dir: Vector3) -> GPUParticles3D:
\tvar p := GPUParticles3D.new()
\tp.name = "BrassEjector"
\tp.emitting = false
\tp.one_shot = true
\tp.explosiveness = 1.0
\tp.amount = 1
\tp.lifetime = 1.6

\tvar proc := ParticleProcessMaterial.new()
\tproc.direction = eject_dir
\tproc.spread = 14.0
\tproc.initial_velocity_min = 1.8
\tproc.initial_velocity_max = 2.6
\tproc.angular_velocity_min = 360.0
\tproc.angular_velocity_max = 720.0
\tproc.gravity = Vector3(0.0, -9.81, 0.0)
\tp.process_material = proc

\tvar cyl := CylinderMesh.new()
\tcyl.top_radius = 0.0055
\tcyl.bottom_radius = 0.0058
\tcyl.height = 0.036
\tvar mat := StandardMaterial3D.new()
\tmat.albedo_color = Color.html("#e0b24e")
\tmat.metallic = 0.92
\tmat.roughness = 0.22
\tcyl.material = mat
\tp.draw_pass_1 = cyl
\treturn p


static func _set_owner_recursive(node: Node, owner_root: Node) -> void:
\tfor child in node.get_children():
\t\tchild.owner = owner_root
\t\t_set_owner_recursive(child, owner_root)
`;

  const dockGd = `@tool
extends VBoxContainer

const EXTRAS_READER := preload("res://addons/gun-rig/glb_extras_reader.gd")
const RIG_BUILDER := preload("res://addons/gun-rig/gun_rig_builder.gd")

var _glb_path: String = ""
var _path_label: Label
var _log: RichTextLabel
var _build_btn: Button
var _dialog: EditorFileDialog


func _ready() -> void:
\tcustom_minimum_size = Vector2(0, 220)

\tvar header := HBoxContainer.new()
\tvar title := Label.new()
\ttitle.text = "gun-rig — Zero-Guess WeaponEngine GLB Rigger (Gun VFX & Audio Only)"
\ttitle.size_flags_horizontal = Control.SIZE_EXPAND_FILL
\theader.add_child(title)

\tvar pick_btn := Button.new()
\tpick_btn.text = "Upload / Select Weapon .GLB"
\tpick_btn.pressed.connect(_on_pick_glb)
\theader.add_child(pick_btn)

\t_build_btn = Button.new()
\t_build_btn.text = "Build Rigged Weapon Scene (.tscn)"
\t_build_btn.disabled = true
\t_build_btn.pressed.connect(_on_build_scene)
\theader.add_child(_build_btn)
\tadd_child(header)

\t_path_label = Label.new()
\t_path_label.text = "No weapon .glb selected yet. Upload a GLB from WeaponEngine.exportCleanGLB."
\tadd_child(_path_label)

\t_log = RichTextLabel.new()
\t_log.size_flags_vertical = Control.SIZE_EXPAND_FILL
\t_log.bbcode_enabled = false
\t_log.text = "Ready. Reads WeaponRoot.extras, Socket_* (socket_role), movable_parts whitelist, stats, & Mixamo hand_bone_rotations. Excludes walk & ambient audio."
\tadd_child(_log)

\t_dialog = EditorFileDialog.new()
\t_dialog.file_mode = EditorFileDialog.FILE_MODE_OPEN_FILE
\t_dialog.access = EditorFileDialog.ACCESS_FILESYSTEM
\t_dialog.filters = PackedStringArray(["*.glb ; Binary glTF Weapon Models"])
\t_dialog.file_selected.connect(_on_file_selected)
\tadd_child(_dialog)


func _on_pick_glb() -> void:
\t_dialog.popup_centered_ratio(0.6)


func _on_file_selected(abs_or_res_path: String) -> void:
\tvar target_res_path := abs_or_res_path
\tif not abs_or_res_path.begins_with("res://"):
\t\tvar slug := abs_or_res_path.get_file().get_basename().to_snake_case()
\t\tvar dest_dir := "res://weapons/%s" % slug
\t\tDirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(dest_dir))
\t\ttarget_res_path = "%s/%s" % [dest_dir, abs_or_res_path.get_file()]
\t\tvar bytes := FileAccess.get_file_as_bytes(abs_or_res_path)
\t\tvar out := FileAccess.open(target_res_path, FileAccess.WRITE)
\t\tif out != null:
\t\t\tout.store_buffer(bytes)
\t\t\tout.close()
\t\tEditorInterface.get_resource_filesystem().scan()

\t_glb_path = target_res_path
\t_path_label.text = "Selected GLB: %s" % _glb_path
\t_build_btn.disabled = false

\tvar schema := _load_schema()
\tvar report := EXTRAS_READER.parse_glb_extras(_glb_path, schema)
\tif not report.get("ok", false):
\t\t_log.text = "Error reading GLB extras: %s" % str(report.get("error", "unknown"))
\t\treturn

\tvar wm: Dictionary = report.get("weapon_meta", {})
\tvar stats: Dictionary = wm.get("stats", {}) if typeof(wm.get("stats", null)) == TYPE_DICTIONARY else {}
\tvar roles: Dictionary = report.get("roles", {})
\tvar missing: Array = report.get("missing_required", [])
\tvar movable: Array = report.get("authorized_movable_parts", [])
\tvar hand_rots: Dictionary = wm.get("hand_bone_rotations", {}) if typeof(wm.get("hand_bone_rotations", null)) == TYPE_DICTIONARY else {}
\tvar bones: Array = hand_rots.get("bones", []) if typeof(hand_rots.get("bones", null)) == TYPE_ARRAY else []

\t_log.text = "Inspected %d GLB nodes (Zero-Guess WeaponEngine Schema)\\nWeapon: %s (%s) | RPM: %s | Mode: %s | Suppressed: %s | Bank: %s\\nBound sockets/parts: %s\\nAuthorized movable_parts: %s\\nMixamo hand bones: %d\\nMissing required: %s" % [
\t\tint(report.get("node_count", 0)),
\t\tstr(wm.get("name", "Generic")),
\t\tstr(wm.get("category", "-")),
\t\tstr(stats.get("fire_rate_rpm", "-")),
\t\tstr(stats.get("fire_mode", "-")),
\t\tstr(stats.get("suppressed", false)),
\t\tstr(stats.get("sound_bank", "-")),
\t\tJSON.stringify(roles.keys()),
\t\tJSON.stringify(movable),
\t\tbones.size(),
\t\tJSON.stringify(missing)
\t]


func _on_build_scene() -> void:
\tif _glb_path == "":
\t\treturn
\tvar preset := _load_preset()
\tvar slug := _glb_path.get_file().get_basename().to_snake_case()
\tvar out_tscn := "%s/%s_rigged.tscn" % [_glb_path.get_base_dir(), slug]
\tvar res := RIG_BUILDER.build_rigged_weapon_scene(_glb_path, preset, out_tscn)
\tif not res.get("ok", false):
\t\t_log.text = "Build failed: %s" % str(res.get("error", "unknown"))
\t\treturn

\tEditorInterface.get_resource_filesystem().scan()
\tEditorInterface.open_scene_from_path(out_tscn)
\t_log.text = "Built rigged weapon scene: %s\\nAudio bank: %s (gun-only)\\nBound roles: %s\\nAuthorized movable_parts: %s\\nMissing required: %s" % [
\t\tout_tscn,
\t\tstr(res.get("resolved_audio_bank", "")),
\t\tJSON.stringify(res.get("bound_roles", [])),
\t\tJSON.stringify(res.get("authorized_movable_parts", [])),
\t\tJSON.stringify(res.get("missing_required", []))
\t]


func _load_schema() -> Dictionary:
\tvar f := FileAccess.open("res://addons/gun-rig/extras_schema.json", FileAccess.READ)
\tif f == null:
\t\treturn {}
\tvar parsed = JSON.parse_string(f.get_as_text())
\tf.close()
\treturn parsed if typeof(parsed) == TYPE_DICTIONARY else {}


func _load_preset() -> Dictionary:
\tvar f := FileAccess.open("res://addons/gun-rig/presets/${preset.id}_gun_rig.json", FileAccess.READ)
\tif f == null:
\t\treturn {}
\tvar parsed = JSON.parse_string(f.get_as_text())
\tf.close()
\treturn parsed if typeof(parsed) == TYPE_DICTIONARY else {}
`;

  const readme = `# gun-rig — Godot 4.7.2 Zero-Guess Weapon Rigging Plugin

Generated by **ArsenalFX Studio** for **WeaponEngine.exportCleanGLB** GLBs & **${preset.name}**.

## Supported Zero-Guess GLB Extras Schema
- **\`WeaponRoot\` & Primary \`Part_Receiver\` \`nodes[i].extras\`** (no \`asset.extras\` required):
  - \`weapon_id\`, \`name\`, \`category\`, \`forward_axis\` (\`-Z\`), \`units\`, \`dimensions_m\`
  - \`movable_parts\`: strict whitelist authorizing \`Part_Bolt\`, \`Part_Magazine\`, \`Part_Trigger\`, \`Part_Selector\`, \`Part_Stock\`
  - \`stats\`: \`damage\`, \`fire_rate_rpm\`, \`fire_mode\`, \`mag_size\`, \`reserve_ammo\`, \`reload_time_s\`, \`recoil_pitch\`, \`recoil_yaw\`, \`recoil_kick_z\`, \`hip_spread_deg\`, \`ads_spread_deg\`, \`ads_fov\`, \`ads_time_s\`, \`pellet_count\`, \`range_m\`, \`suppressed\`, \`sound_bank\`
  - \`bone_attach\` & \`hand_bone_rotations\` (42 \`mixamorig1_*\` left/right hand bone transforms)
- **\`Socket_*\` \`nodes[i].extras\`**:
  - \`Socket_Muzzle\` (\`socket_role: "muzzle"\` — shared for suppressors via \`stats.suppressed\`)
  - \`Socket_Eject\` (\`socket_role: "eject_port"\` + \`contact_normal\` brass direction)
  - \`Socket_Mag\` (\`socket_role: "magazine_well"\`)
  - \`Socket_Optic\` & \`Socket_Underbarrel\` (\`socket_role: "rail_mount"\`)
  - \`Socket_ADS\` (\`socket_role: "camera_ads"\`)
  - \`Socket_Grip_Right\` & \`Socket_Shoulder\`

## Included Gun-Only Audio Banks (Walk & Ambient Excluded)
All 5 weapon banks (\`assault_rifle\`, \`tactical_shotgun\`, \`suppressed_smg\`, \`heavy_sniper\`, \`plasma_carbine\`) are bundled in \`addons/gun-rig/assets/audio/\` with \`*_gunshot.wav\`, \`*_gunshot_suppressed.wav\`, \`*_recoil_mech.wav\`, and \`*_reload_rack.wav\`, auto-selected from \`stats.sound_bank\` / \`category\`.

## Installation in Godot 4.7.2
1. Extract the \`addons/\` folder into your Godot project root (\`res://addons/gun-rig/\`).
2. Enable **gun-rig** under **Project -> Project Settings -> Plugins**.
3. Open the **gun-rig** bottom panel, select your \`.glb\`, and click **Build Rigged Weapon Scene (.tscn)**.
`;

  return {
    'addons/gun-rig/plugin.cfg': pluginCfg,
    'addons/gun-rig/plugin.gd': pluginGd,
    'addons/gun-rig/glb_extras_reader.gd': extrasReaderGd,
    'addons/gun-rig/gun_rig_builder.gd': rigBuilderGd,
    'addons/gun-rig/gun_rig_dock.gd': dockGd,
    'addons/gun-rig/runtime/gun_weapon_controller.gd': controllerScript,
    'addons/gun-rig/runtime/gun_projectile.gd': projectileScript,
    'addons/gun-rig/runtime/muzzle_flash.gdshader': muzzleFlashShader,
    'addons/gun-rig/extras_schema.json': JSON.stringify(DEFAULT_EXTRAS_SCHEMA, null, 2),
    [`addons/gun-rig/presets/${preset.id}_gun_rig.json`]: JSON.stringify(profile, null, 2),
    'addons/gun-rig/README_GODOT.md': readme,
  };
}
