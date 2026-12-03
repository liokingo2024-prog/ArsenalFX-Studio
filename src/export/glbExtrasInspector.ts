export interface GlbNodeExtrasEntry {
  nodeIndex: number;
  nodeName: string;
  extras: Record<string, unknown>;
}

export interface GlbMeshExtrasEntry {
  meshIndex: number;
  meshName: string;
  extras: Record<string, unknown>;
}

export interface WeaponEngineStats {
  damage?: number;
  fire_rate_rpm?: number;
  fire_mode?: string;
  mag_size?: number;
  reserve_ammo?: number;
  reload_time_s?: number;
  recoil_pitch?: number;
  recoil_yaw?: number;
  recoil_kick_z?: number;
  hip_spread_deg?: number;
  ads_spread_deg?: number;
  ads_fov?: number;
  ads_time_s?: number;
  pellet_count?: number;
  range_m?: number;
  suppressed?: boolean;
  sound_bank?: string;
}

export interface WeaponEngineSocketSummary {
  nodeName: string;
  socketRole: string;
  position?: number[];
  rotation?: number[];
  contactNormal?: number[];
}

export interface WeaponEngineMetadata {
  sourceNodeName: string;
  weaponId: string;
  name: string;
  category: string;
  forwardAxis: string;
  units: string;
  socketSemantics?: string;
  dimensionsM?: number[];
  movableParts: string[];
  verifiedMovableParts: string[];
  stats: WeaponEngineStats;
  attachBone?: string;
  handBoneConvention?: string;
  handBoneCount: number;
  sockets: Record<string, WeaponEngineSocketSummary>;
}

export interface GlbExtrasReport {
  gltfVersion: string;
  generator?: string;
  nodeCount: number;
  meshCount: number;
  assetExtras: Record<string, unknown> | null;
  nodeExtras: GlbNodeExtrasEntry[];
  meshExtras: GlbMeshExtrasEntry[];
  discoveredRoles: Record<string, string>;
  discoveredMovableParts: Record<string, string>;
  weaponEngine: WeaponEngineMetadata | null;
  hasAnyExtras: boolean;
}

const GLB_MAGIC = 0x46546c67; // "glTF"
const GLB_CHUNK_JSON = 0x4e4f534a; // "JSON"

const KNOWN_RIG_ROLE_KEYS = [
  'muzzle',
  'muzzle_point',
  'muzzle_socket',
  'ejection',
  'ejection_port',
  'eject_port',
  'eject_socket',
  'magazine',
  'magazine_well',
  'mag',
  'bolt',
  'bolt_carrier',
  'slide',
  'charging_handle',
  'pump',
  'pump_grip',
  'trigger',
  'selector',
  'stock',
  'silencer',
  'suppressor',
  'silencer_mount',
  'optic',
  'optic_rail',
  'underbarrel',
  'rail_mount',
  'camera_ads',
  'grip',
  'grip_main',
  'grip_right',
  'grip_offhand',
  'foregrip',
  'shoulder',
  'barrel',
  'receiver',
] as const;

const MOVABLE_PART_ROLE_MAP: Record<string, string> = {
  Part_Bolt: 'bolt',
  Part_Magazine: 'magazine',
  Part_Trigger: 'trigger',
  Part_Selector: 'selector',
  Part_Stock: 'stock',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toNumberArray(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const nums = value.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return nums.length === value.length ? nums : undefined;
}

function resolveSocketCanonicalRole(nodeName: string, socketRole: string): string {
  if (socketRole === 'muzzle') return 'muzzle';
  if (socketRole === 'eject_port') return 'ejection_port';
  if (socketRole === 'magazine_well') return 'magazine_well';
  if (socketRole === 'camera_ads') return 'ads_camera';
  if (socketRole === 'rail_mount') {
    if (nodeName === 'Socket_Underbarrel' || nodeName.toLowerCase().includes('underbarrel')) {
      return 'underbarrel_rail';
    }
    return 'optic_rail';
  }
  return socketRole;
}

/**
 * Reads the binary glTF (.glb) header & JSON chunk losslessly without guessing node roles.
 * Supports WeaponEngine.exportCleanGLB (`nodes[i].extras` on WeaponRoot, primary Part_Receiver mesh,
 * Socket_* roles, movable_parts whitelist, stats, bone_attach, and hand_bone_rotations)
 * as well as legacy asset.extras / node.extras schemas.
 */
export function parseGlbExtras(buffer: ArrayBuffer): GlbExtrasReport {
  if (buffer.byteLength < 20) {
    throw new Error('File is too small to be a valid GLB binary.');
  }

  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  if (magic !== GLB_MAGIC) {
    throw new Error('Invalid GLB header magic (expected glTF binary).');
  }

  const version = view.getUint32(4, true);
  if (version !== 2) {
    throw new Error(`Unsupported glTF binary version: ${version}. Expected glTF 2.0.`);
  }

  const chunkLength = view.getUint32(12, true);
  const chunkType = view.getUint32(16, true);
  if (chunkType !== GLB_CHUNK_JSON) {
    throw new Error('First GLB chunk is not JSON.');
  }

  const jsonEnd = 20 + chunkLength;
  if (jsonEnd > buffer.byteLength) {
    throw new Error('Truncated GLB JSON chunk.');
  }

  const jsonBytes = new Uint8Array(buffer, 20, chunkLength);
  const jsonText = new TextDecoder('utf-8').decode(jsonBytes);
  const gltf = JSON.parse(jsonText) as Record<string, unknown>;

  const asset = isRecord(gltf.asset) ? gltf.asset : {};
  const assetExtras = isRecord(asset.extras) ? asset.extras : null;

  const nodes = Array.isArray(gltf.nodes) ? gltf.nodes : [];
  const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];

  const allNodeNames = new Set<string>();
  nodes.forEach((rawNode, index) => {
    if (!isRecord(rawNode)) return;
    const nodeName =
      typeof rawNode.name === 'string' && rawNode.name.length > 0 ? rawNode.name : `Node_${index}`;
    allNodeNames.add(nodeName);
  });

  const nodeExtras: GlbNodeExtrasEntry[] = [];
  const discoveredRoles: Record<string, string> = {};
  const discoveredMovableParts: Record<string, string> = {};
  const weaponEngineSockets: Record<string, WeaponEngineSocketSummary> = {};

  let weaponRootEntry: { nodeName: string; extras: Record<string, unknown> } | null = null;

  nodes.forEach((rawNode, index) => {
    if (!isRecord(rawNode) || !isRecord(rawNode.extras)) return;
    const nodeName =
      typeof rawNode.name === 'string' && rawNode.name.length > 0 ? rawNode.name : `Node_${index}`;
    const extras = rawNode.extras;
    nodeExtras.push({
      nodeIndex: index,
      nodeName,
      extras,
    });

    // Detect WeaponEngine WeaponRoot / primary Part_Receiver metadata node
    if (
      typeof extras.weapon_id === 'string' &&
      isRecord(extras.stats) &&
      (!weaponRootEntry || nodeName === 'WeaponRoot')
    ) {
      weaponRootEntry = { nodeName, extras };
    }

    // 1. WeaponEngine Socket_* `socket_role` mapping (checked before generic keys)
    if (typeof extras.socket_role === 'string' && extras.socket_role.length > 0) {
      const canonicalRole = resolveSocketCanonicalRole(nodeName, extras.socket_role);
      discoveredRoles[canonicalRole] = nodeName;
      weaponEngineSockets[nodeName] = {
        nodeName,
        socketRole: extras.socket_role,
        position: toNumberArray(extras.position),
        rotation: toNumberArray(extras.rotation),
        contactNormal: toNumberArray(extras.contact_normal),
      };
    } else if (
      nodeName === 'Socket_Grip_Right' ||
      (typeof extras.wrist_bone === 'string' && Array.isArray(extras.bones))
    ) {
      discoveredRoles.grip_right = nodeName;
      weaponEngineSockets[nodeName] = {
        nodeName,
        socketRole: 'grip_right',
        position: toNumberArray(extras.position),
        rotation: toNumberArray(extras.rotation),
      };
    } else if (nodeName === 'Socket_Shoulder' && toNumberArray(extras.position)) {
      discoveredRoles.shoulder = nodeName;
      weaponEngineSockets[nodeName] = {
        nodeName,
        socketRole: 'shoulder',
        position: toNumberArray(extras.position),
        rotation: toNumberArray(extras.rotation),
      };
    }

    // 2. Generic explicit node.extras role keys (no guessing)
    const roleVal =
      typeof extras.role === 'string'
        ? extras.role
        : typeof extras.part === 'string'
        ? extras.part
        : typeof extras.rig_role === 'string'
        ? extras.rig_role
        : typeof extras.socket === 'string'
        ? extras.socket
        : typeof extras.type === 'string'
        ? extras.type
        : null;

    if (roleVal) {
      discoveredRoles[roleVal] = nodeName;
    }

    for (const key of KNOWN_RIG_ROLE_KEYS) {
      if (extras[key] === true) {
        discoveredRoles[key] = nodeName;
      }
    }
  });

  // Extract full WeaponEngine metadata & authorize Part_* strictly via movable_parts
  let weaponEngine: WeaponEngineMetadata | null = null;
  if (weaponRootEntry) {
    const weExtras = (weaponRootEntry as { nodeName: string; extras: Record<string, unknown> }).extras;
    const rawMovable = Array.isArray(weExtras.movable_parts)
      ? weExtras.movable_parts.filter((p): p is string => typeof p === 'string')
      : [];
    const verifiedMovableParts: string[] = [];

    for (const partName of rawMovable) {
      if (allNodeNames.has(partName)) {
        verifiedMovableParts.push(partName);
        const roleName = MOVABLE_PART_ROLE_MAP[partName] ?? partName.toLowerCase();
        discoveredMovableParts[roleName] = partName;
        discoveredRoles[roleName] = partName;
      }
    }

    // Merge sockets declared on WeaponRoot.extras.sockets if not already captured from Socket_* nodes
    if (isRecord(weExtras.sockets)) {
      for (const [sockName, sockVal] of Object.entries(weExtras.sockets)) {
        if (!weaponEngineSockets[sockName] && isRecord(sockVal)) {
          const inferredRole =
            typeof sockVal.socket_role === 'string'
              ? sockVal.socket_role
              : sockName === 'Socket_Muzzle'
              ? 'muzzle'
              : sockName === 'Socket_Eject'
              ? 'eject_port'
              : sockName === 'Socket_Mag'
              ? 'magazine_well'
              : sockName === 'Socket_ADS'
              ? 'camera_ads'
              : sockName === 'Socket_Optic' || sockName === 'Socket_Underbarrel'
              ? 'rail_mount'
              : sockName === 'Socket_Grip_Right'
              ? 'grip_right'
              : sockName === 'Socket_Shoulder'
              ? 'shoulder'
              : sockName.toLowerCase();

          weaponEngineSockets[sockName] = {
            nodeName: sockName,
            socketRole: inferredRole,
            position: toNumberArray(sockVal.position),
            rotation: toNumberArray(sockVal.rotation),
            contactNormal: toNumberArray(sockVal.contact_normal),
          };
          const canon = resolveSocketCanonicalRole(sockName, inferredRole);
          if (!discoveredRoles[canon] && allNodeNames.has(sockName)) {
            discoveredRoles[canon] = sockName;
          }
        }
      }
    }

    const boneAttach = isRecord(weExtras.bone_attach) ? weExtras.bone_attach : null;
    const handRots = isRecord(weExtras.hand_bone_rotations) ? weExtras.hand_bone_rotations : null;
    const handBones = handRots && Array.isArray(handRots.bones) ? handRots.bones : [];

    weaponEngine = {
      sourceNodeName: (weaponRootEntry as { nodeName: string }).nodeName,
      weaponId: String(weExtras.weapon_id),
      name: typeof weExtras.name === 'string' ? weExtras.name : String(weExtras.weapon_id),
      category: typeof weExtras.category === 'string' ? weExtras.category : 'assault_rifle',
      forwardAxis: typeof weExtras.forward_axis === 'string' ? weExtras.forward_axis : '-Z',
      units: typeof weExtras.units === 'string' ? weExtras.units : 'meters',
      socketSemantics:
        typeof weExtras.socket_semantics === 'string' ? weExtras.socket_semantics : undefined,
      dimensionsM: toNumberArray(weExtras.dimensions_m),
      movableParts: rawMovable,
      verifiedMovableParts,
      stats: isRecord(weExtras.stats) ? (weExtras.stats as WeaponEngineStats) : {},
      attachBone:
        boneAttach && typeof boneAttach.attach_bone === 'string'
          ? boneAttach.attach_bone
          : undefined,
      handBoneConvention:
        handRots && typeof handRots.naming_convention === 'string'
          ? handRots.naming_convention
          : undefined,
      handBoneCount: handBones.length,
      sockets: weaponEngineSockets,
    };
  }

  // Optional legacy asset.extras fallback containers
  if (assetExtras) {
    for (const containerKey of ['sockets', 'parts', 'rig', 'anchors', 'bones']) {
      const container = assetExtras[containerKey];
      if (isRecord(container)) {
        for (const [role, ref] of Object.entries(container)) {
          if (typeof ref === 'string' && ref.length > 0 && !discoveredRoles[role]) {
            discoveredRoles[role] = ref;
          } else if (isRecord(ref) && typeof ref.node === 'string' && !discoveredRoles[role]) {
            discoveredRoles[role] = ref.node;
          }
        }
      }
    }
  }

  const meshExtras: GlbMeshExtrasEntry[] = [];
  meshes.forEach((rawMesh, index) => {
    if (!isRecord(rawMesh) || !isRecord(rawMesh.extras)) return;
    const meshName =
      typeof rawMesh.name === 'string' && rawMesh.name.length > 0
        ? rawMesh.name
        : `Mesh_${index}`;
    meshExtras.push({
      meshIndex: index,
      meshName,
      extras: rawMesh.extras,
    });
  });

  return {
    gltfVersion: typeof asset.version === 'string' ? asset.version : '2.0',
    generator: typeof asset.generator === 'string' ? asset.generator : undefined,
    nodeCount: nodes.length,
    meshCount: meshes.length,
    assetExtras,
    nodeExtras,
    meshExtras,
    discoveredRoles,
    discoveredMovableParts,
    weaponEngine,
    hasAnyExtras: Boolean(assetExtras || nodeExtras.length > 0 || meshExtras.length > 0),
  };
}
