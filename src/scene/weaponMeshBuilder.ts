import * as THREE from 'three';
import type { WeaponId } from '../engine/weaponPresets';
import { resolveWeaponPreset } from '../engine/weaponPresets';
import type { StudioTextures } from './proceduralTextures';

export interface BuiltWeaponRig {
  root: THREE.Group;
  muzzleAnchor: THREE.Object3D;
  ejectionAnchor: THREE.Object3D;
  boltCarrier: THREE.Mesh;
  magazine: THREE.Mesh;
  pumpGrip?: THREE.Mesh;
  plasmaCoils: THREE.Mesh[];
  dispose: () => void;
}

/**
 * Builds a composite 12+ part procedural 3D weapon rig with beveled ExtrudeGeometry receivers,
 * chamfered handguards, curved magazines, trigger assemblies, fluted barrels, optics,
 * reciprocating bolt carriers, optional tactical silencer, and calibrated muzzle/ejection anchors.
 */
export function buildProceduralWeapon(
  weaponId: WeaponId,
  textures: StudioTextures,
  isSoftwareGl: boolean,
  silenced = weaponId === 'suppressed_smg'
): BuiltWeaponRig {
  const preset = resolveWeaponPreset(weaponId, silenced);
  const root = new THREE.Group();
  root.name = `weapon_${weaponId}${silenced ? '_silenced' : ''}`;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Distinct PBR materials (roughness delta >= 0.25 between adjacent parts)
  const receiverMetal = trackMat(
    new THREE.MeshStandardMaterial({
      color: weaponId === 'plasma_carbine' ? 0x2f3846 : 0x2a303b,
      metalness: 0.86,
      roughness: 0.34,
      roughnessMap: textures.gunmetalRoughness,
    })
  );

  const darkAlloy = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a1e26,
      metalness: 0.74,
      roughness: 0.46,
      roughnessMap: textures.gunmetalRoughness,
    })
  );

  const brushedSteel = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xa6b0c0,
      metalness: 0.94,
      roughness: 0.16,
      clearcoat: 0.25,
    })
  );

  const mattePolymer = trackMat(
    new THREE.MeshStandardMaterial({
      color: weaponId === 'assault_rifle' ? 0x282724 : 0x1d2026,
      metalness: 0.08,
      roughness: 0.84,
      bumpMap: textures.polymerBump,
      bumpScale: 0.004,
    })
  );

  const opticGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: weaponId === 'plasma_carbine' ? 0x38bdf8 : 0xef4444,
      metalness: 0.12,
      roughness: 0.08,
      transmission: isSoftwareGl ? 0 : 0.85,
      transparent: true,
      opacity: isSoftwareGl ? 0.5 : 0.95,
      ior: 1.55,
      clearcoat: 1.0,
    })
  );

  const fdeFinish = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x736652,
      metalness: 0.18,
      roughness: 0.68,
    })
  );

  // 1. Upper & Lower Receiver (Sculpted Beveled ExtrudeGeometry)
  const recShape = new THREE.Shape();
  recShape.moveTo(-0.15, -0.036);
  recShape.lineTo(0.13, -0.036);
  recShape.lineTo(0.16, 0.005);
  recShape.lineTo(0.16, 0.066);
  recShape.lineTo(-0.14, 0.066);
  recShape.lineTo(-0.16, 0.024);
  recShape.closePath();

  const receiverGeo = trackGeo(
    new THREE.ExtrudeGeometry(recShape, {
      depth: 0.042,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 2,
    })
  );
  receiverGeo.center();
  receiverGeo.rotateY(Math.PI / 2);
  const receiverMesh = new THREE.Mesh(receiverGeo, receiverMetal);
  receiverMesh.position.set(0, 0.016, 0);
  receiverMesh.castShadow = true;
  receiverMesh.receiveShadow = true;
  root.add(receiverMesh);

  // 2. Reciprocating Bolt Carrier + Charging Handle
  const boltGeo = trackGeo(new THREE.BoxGeometry(0.014, 0.02, 0.082));
  const boltCarrier = new THREE.Mesh(boltGeo, brushedSteel);
  boltCarrier.position.set(0.022, 0.042, -0.03);
  boltCarrier.castShadow = true;
  root.add(boltCarrier);

  // 3. Chamfered Octagonal Handguard with Cooling Slots
  const handguardLen = weaponId === 'heavy_sniper' ? 0.34 : 0.27;
  const hgGeo = trackGeo(
    new THREE.CylinderGeometry(0.028, 0.031, handguardLen, 8)
  );
  hgGeo.rotateX(Math.PI / 2);
  hgGeo.rotateZ(Math.PI / 8);
  const handguard = new THREE.Mesh(
    hgGeo,
    weaponId === 'assault_rifle' ? fdeFinish : darkAlloy
  );
  handguard.position.set(0, 0.039, -0.16 - handguardLen * 0.5);
  handguard.castShadow = true;
  handguard.receiveShadow = true;
  root.add(handguard);

  // M-LOK vent slots along side of handguard
  const slotGeo = trackGeo(new THREE.BoxGeometry(0.059, 0.009, 0.024));
  const slotInst = new THREE.InstancedMesh(slotGeo, darkAlloy, 5);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 5; i++) {
    dummy.position.set(0, 0.039, -0.20 - i * 0.044);
    dummy.updateMatrix();
    slotInst.setMatrixAt(i, dummy.matrix);
  }
  slotInst.instanceMatrix.needsUpdate = true;
  slotInst.computeBoundingSphere();
  root.add(slotInst);

  // 4. Picatinny Top Rail (composite notches)
  const railBaseGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.008, handguardLen + 0.21));
  const railBase = new THREE.Mesh(railBaseGeo, darkAlloy);
  railBase.position.set(0, 0.072, -0.15);
  root.add(railBase);

  const notchGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.005, 0.008));
  const notchCount = 18;
  const railNotches = new THREE.InstancedMesh(notchGeo, receiverMetal, notchCount);
  for (let i = 0; i < notchCount; i++) {
    dummy.position.set(0, 0.078, 0.08 - i * 0.026);
    dummy.updateMatrix();
    railNotches.setMatrixAt(i, dummy.matrix);
  }
  railNotches.instanceMatrix.needsUpdate = true;
  railNotches.computeBoundingSphere();
  root.add(railNotches);

  // 5. Fluted Barrel & Gas Block
  const barrelLen =
    weaponId === 'heavy_sniper'
      ? 0.56
      : weaponId === 'tactical_shotgun'
      ? 0.44
      : 0.39;
  const barrelRadius = weaponId === 'heavy_sniper' ? 0.016 : 0.0115;
  const barrelGeo = trackGeo(
    new THREE.CylinderGeometry(barrelRadius, barrelRadius * 1.18, barrelLen, 18)
  );
  barrelGeo.rotateX(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, brushedSteel);
  barrel.position.set(0, 0.044, -0.18 - barrelLen * 0.5);
  barrel.castShadow = true;
  root.add(barrel);

  const gasBlockGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.032, 0.028));
  const gasBlock = new THREE.Mesh(gasBlockGeo, darkAlloy);
  gasBlock.position.set(0, 0.048, -0.45);
  root.add(gasBlock);

  let pumpGrip: THREE.Mesh | undefined;
  if (weaponId === 'tactical_shotgun') {
    const tubeGeo = trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.36, 16));
    tubeGeo.rotateX(Math.PI / 2);
    const tube = new THREE.Mesh(tubeGeo, darkAlloy);
    tube.position.set(0, 0.015, -0.35);
    tube.castShadow = true;
    root.add(tube);

    const pumpGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 14));
    pumpGeo.rotateX(Math.PI / 2);
    const pump = new THREE.Mesh(pumpGeo, mattePolymer);
    pump.position.set(0, 0.014, -0.29);
    root.add(pump);
    pumpGrip = pump;
  }

  // 6. Muzzle Device (Ported Muzzle Brake, Plasma Rails, and/or QD Tactical Silencer)
  const muzzleZ = preset.muzzleOffset[2];
  const muzzleY = preset.muzzleOffset[1];
  const plasmaCoils: THREE.Mesh[] = [];

  if (weaponId === 'plasma_carbine') {
    const railUpperGeo = trackGeo(new THREE.BoxGeometry(0.016, 0.013, 0.36));
    const railTop = new THREE.Mesh(railUpperGeo, receiverMetal);
    railTop.position.set(0, 0.062, -0.4);
    const railBot = new THREE.Mesh(railUpperGeo, receiverMetal);
    railBot.position.set(0, 0.026, -0.4);
    root.add(railTop, railBot);

    const coilMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.8,
        metalness: 0.3,
        roughness: 0.2,
      })
    );
    const coilGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.011, 0.045));
    for (let c = 0; c < 4; c++) {
      const coil = new THREE.Mesh(coilGeo, coilMat);
      coil.position.set(0, 0.044, -0.26 - c * 0.085);
      root.add(coil);
      plasmaCoils.push(coil);
    }
  } else if (!silenced) {
    // Ported dual-chamber muzzle compensator
    const brakeGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.016, 0.078, 12));
    brakeGeo.rotateX(Math.PI / 2);
    const brake = new THREE.Mesh(brakeGeo, darkAlloy);
    brake.position.set(0, muzzleY, muzzleZ + 0.038);
    brake.castShadow = true;
    root.add(brake);

    const ringGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 12));
    ringGeo.rotateX(Math.PI / 2);
    for (let r = 0; r < 2; r++) {
      const ring = new THREE.Mesh(ringGeo, brushedSteel);
      ring.position.set(0, muzzleY, muzzleZ + 0.02 + r * 0.03);
      root.add(ring);
    }
  }

  if (silenced) {
    const suppLen = weaponId === 'suppressed_smg' ? 0.22 : weaponId === 'heavy_sniper' ? 0.24 : 0.20;
    const suppRadius =
      weaponId === 'heavy_sniper' || weaponId === 'tactical_shotgun' ? 0.024 : 0.021;

    // Main matte titanium suppressor canister
    const suppGeo = trackGeo(new THREE.CylinderGeometry(suppRadius, suppRadius, suppLen, 22));
    suppGeo.rotateX(Math.PI / 2);
    const supp = new THREE.Mesh(suppGeo, darkAlloy);
    supp.position.set(0, muzzleY, muzzleZ + suppLen * 0.5);
    supp.castShadow = true;
    root.add(supp);

    // Quick-detach steel locking collar
    const collarGeo = trackGeo(
      new THREE.CylinderGeometry(suppRadius + 0.0025, suppRadius + 0.0025, 0.024, 22)
    );
    collarGeo.rotateX(Math.PI / 2);
    const collar = new THREE.Mesh(collarGeo, brushedSteel);
    collar.position.set(0, muzzleY, muzzleZ + suppLen - 0.012);
    root.add(collar);

    // Precision heat-dissipation baffle rib bands
    const ribGeo = trackGeo(
      new THREE.CylinderGeometry(suppRadius + 0.0014, suppRadius + 0.0014, 0.012, 22)
    );
    ribGeo.rotateX(Math.PI / 2);
    for (let r = 0; r < 3; r++) {
      const rib = new THREE.Mesh(ribGeo, receiverMetal);
      rib.position.set(0, muzzleY, muzzleZ + 0.036 + r * (suppLen * 0.24));
      root.add(rib);
    }

    // Recessed front end-cap bore aperture
    const boreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x05070a,
        metalness: 0.2,
        roughness: 0.9,
      })
    );
    const boreGeo = trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 14));
    boreGeo.rotateX(Math.PI / 2);
    const bore = new THREE.Mesh(boreGeo, boreMat);
    bore.position.set(0, muzzleY, muzzleZ + 0.002);
    root.add(bore);
  }

  // 7. Optic / Scope Assembly
  if (weaponId === 'heavy_sniper') {
    const mountGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.024, 0.09));
    const mount = new THREE.Mesh(mountGeo, darkAlloy);
    mount.position.set(0, 0.088, -0.05);
    root.add(mount);

    const scopeTubeGeo = trackGeo(new THREE.CylinderGeometry(0.019, 0.017, 0.25, 18));
    scopeTubeGeo.rotateX(Math.PI / 2);
    const scopeTube = new THREE.Mesh(scopeTubeGeo, darkAlloy);
    scopeTube.position.set(0, 0.112, -0.06);
    scopeTube.castShadow = true;
    root.add(scopeTube);

    const bellGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.019, 0.075, 18));
    bellGeo.rotateX(Math.PI / 2);
    const bell = new THREE.Mesh(bellGeo, darkAlloy);
    bell.position.set(0, 0.112, -0.2);
    root.add(bell);

    const lensGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.006, 18));
    lensGeo.rotateX(Math.PI / 2);
    const lens = new THREE.Mesh(lensGeo, opticGlass);
    lens.position.set(0, 0.112, -0.235);
    root.add(lens);
  } else {
    // Cylindrical Tactical Reflex Optic + Riser
    const riserGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.014, 0.052));
    const riser = new THREE.Mesh(riserGeo, darkAlloy);
    riser.position.set(0, 0.084, -0.03);
    root.add(riser);

    const bodyGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.068, 16));
    bodyGeo.rotateX(Math.PI / 2);
    const opticBody = new THREE.Mesh(bodyGeo, darkAlloy);
    opticBody.position.set(0, 0.104, -0.03);
    opticBody.castShadow = true;
    root.add(opticBody);

    const lensGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.004, 16));
    lensGeo.rotateX(Math.PI / 2);
    const lens = new THREE.Mesh(lensGeo, opticGlass);
    lens.position.set(0, 0.104, -0.064);
    root.add(lens);
  }

  // 8. Ergonomic Pistol Grip + Trigger Guard & Trigger
  const gripShape = new THREE.Shape();
  gripShape.moveTo(-0.018, 0);
  gripShape.lineTo(0.024, 0);
  gripShape.lineTo(0.046, -0.105);
  gripShape.lineTo(0.006, -0.11);
  gripShape.closePath();
  const gripGeo = trackGeo(
    new THREE.ExtrudeGeometry(gripShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    })
  );
  gripGeo.center();
  gripGeo.rotateY(Math.PI / 2);
  const grip = new THREE.Mesh(gripGeo, mattePolymer);
  grip.position.set(0, -0.074, 0.082);
  grip.castShadow = true;
  root.add(grip);

  const guardGeo = trackGeo(new THREE.BoxGeometry(0.01, 0.006, 0.056));
  const guard = new THREE.Mesh(guardGeo, darkAlloy);
  guard.position.set(0, -0.054, 0.028);
  root.add(guard);

  const triggerGeo = trackGeo(new THREE.BoxGeometry(0.006, 0.022, 0.007));
  const trigger = new THREE.Mesh(triggerGeo, brushedSteel);
  trigger.position.set(0, -0.036, 0.032);
  trigger.rotation.x = 0.25;
  root.add(trigger);

  // 9. Curved Tactical Magazine (Beveled ExtrudeGeometry)
  const magShape = new THREE.Shape();
  magShape.moveTo(-0.028, 0);
  magShape.lineTo(0.026, 0);
  magShape.lineTo(0.012, -0.08);
  magShape.lineTo(-0.008, -0.145);
  magShape.lineTo(-0.056, -0.132);
  magShape.lineTo(-0.038, -0.07);
  magShape.closePath();

  const magScaleY = weaponId === 'heavy_sniper' ? 0.72 : 1.0;
  const magGeo = trackGeo(
    new THREE.ExtrudeGeometry(magShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.002,
      bevelSegments: 2,
    })
  );
  magGeo.center();
  magGeo.rotateY(Math.PI / 2);
  const mag = new THREE.Mesh(
    magGeo,
    weaponId === 'assault_rifle' ? fdeFinish : mattePolymer
  );
  mag.scale.y = magScaleY;
  mag.position.set(0, -0.088 * magScaleY, -0.062);
  mag.castShadow = true;
  root.add(mag);

  // 10. Buffer Tube & Adjustable Tactical Stock
  const bufferGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.21, 14));
  bufferGeo.rotateX(Math.PI / 2);
  const bufferTube = new THREE.Mesh(bufferGeo, receiverMetal);
  bufferTube.position.set(0, 0.028, 0.24);
  root.add(bufferTube);

  const stockShape = new THREE.Shape();
  stockShape.moveTo(0, 0.01);
  stockShape.lineTo(0.16, 0.01);
  stockShape.lineTo(0.165, -0.115);
  stockShape.lineTo(0.115, -0.115);
  stockShape.lineTo(0, -0.025);
  stockShape.closePath();

  const stockGeo = trackGeo(
    new THREE.ExtrudeGeometry(stockShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    })
  );
  stockGeo.center();
  stockGeo.rotateY(-Math.PI / 2);
  const stock = new THREE.Mesh(
    stockGeo,
    weaponId === 'assault_rifle' ? fdeFinish : mattePolymer
  );
  stock.position.set(0, 0.002, 0.295);
  stock.castShadow = true;
  root.add(stock);

  // 11. Calibrated Muzzle & Ejection Anchors
  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(...preset.muzzleOffset);
  root.add(muzzleAnchor);

  const ejectionAnchor = new THREE.Object3D();
  ejectionAnchor.position.set(...preset.ejectionPortOffset);
  root.add(ejectionAnchor);

  return {
    root,
    muzzleAnchor,
    ejectionAnchor,
    boltCarrier,
    magazine: mag,
    pumpGrip,
    plasmaCoils,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
