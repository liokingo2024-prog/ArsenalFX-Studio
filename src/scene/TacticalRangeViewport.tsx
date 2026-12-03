import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  applyRecoilImpulse,
  createInitialRecoilState,
  stepRecoilSpring,
  stepTrauma,
  type RecoilSpringState,
} from '../engine/ballisticsMath';
import {
  resolveWeaponPreset,
  type FireMode,
  type VfxOverrides,
  type WeaponId,
} from '../engine/weaponPresets';
import { createStudioTextures } from './proceduralTextures';
import { buildProceduralWeapon, type BuiltWeaponRig } from './weaponMeshBuilder';
import { MuzzleVfxSystem, TARGET_Z } from './muzzleVfxSystem';

export type CameraPreset = 'hero' | 'fps' | 'muzzle' | 'downrange';

export interface TacticalRangeViewportProps {
  weaponId: WeaponId;
  silenced: boolean;
  fireMode: FireMode;
  vfxOverrides: VfxOverrides;
  cameraPreset: CameraPreset;
  isWalking: boolean;
  fireSignal: number;
  reloadSignal: number;
  isHoldingFire: boolean;
  onRoundFired: (activeParticles: number) => void;
  onTargetImpact?: (isBullseye: boolean) => void;
  onFloorImpact?: () => void;
  onParticleStats?: (activeParticles: number) => void;
  onCanvasClickFire: () => void;
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number]; baseFov: number }
> = {
  hero: { pos: [0.52, 0.21, 0.62], target: [0.0, 0.03, -0.78], baseFov: 46 },
  fps: { pos: [0.0, 0.14, 0.44], target: [0.0, 0.06, -3.5], baseFov: 54 },
  muzzle: { pos: [0.38, 0.1, -0.78], target: [0.0, 0.04, -0.56], baseFov: 42 },
  downrange: { pos: [1.35, 0.52, 0.85], target: [0.0, 0.05, -2.8], baseFov: 48 },
};

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function TacticalRangeViewport({
  weaponId,
  silenced,
  fireMode,
  vfxOverrides,
  cameraPreset,
  isWalking,
  fireSignal,
  reloadSignal,
  isHoldingFire,
  onRoundFired,
  onTargetImpact,
  onFloorImpact,
  onParticleStats,
  onCanvasClickFire,
}: TacticalRangeViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Live mutable refs so React state changes never tear down WebGLRenderer
  const stateRef = useRef({
    weaponId,
    silenced,
    fireMode,
    vfxOverrides,
    cameraPreset,
    isWalking,
    isHoldingFire,
    onRoundFired,
    onTargetImpact,
    onFloorImpact,
    onParticleStats,
    onCanvasClickFire,
  });
  stateRef.current = {
    weaponId,
    silenced,
    fireMode,
    vfxOverrides,
    cameraPreset,
    isWalking,
    isHoldingFire,
    onRoundFired,
    onTargetImpact,
    onFloorImpact,
    onParticleStats,
    onCanvasClickFire,
  };

  // External command queue ref (fire shot / reload / weapon swap / camera preset transition)
  const actionsRef = useRef<{
    triggerSingleShot: () => void;
    triggerBurst: () => void;
    triggerReload: () => void;
    swapWeapon: (id: WeaponId, isSilenced: boolean) => void;
    beginCameraTransition: (preset: CameraPreset) => void;
  } | null>(null);

  // Trigger manual shot when fireSignal increments
  const lastFireSignalRef = useRef(fireSignal);
  useEffect(() => {
    if (fireSignal !== lastFireSignalRef.current) {
      lastFireSignalRef.current = fireSignal;
      if (stateRef.current.fireMode === 'burst') {
        actionsRef.current?.triggerBurst();
      } else {
        actionsRef.current?.triggerSingleShot();
      }
    }
  }, [fireSignal]);

  // Trigger 3D weapon reload animation when reloadSignal increments
  const lastReloadSignalRef = useRef(reloadSignal);
  useEffect(() => {
    if (reloadSignal !== lastReloadSignalRef.current) {
      lastReloadSignalRef.current = reloadSignal;
      actionsRef.current?.triggerReload();
    }
  }, [reloadSignal]);

  // Swap 3D weapon model cleanly when weaponId or silenced state changes
  const prevWeaponRef = useRef<WeaponId>(weaponId);
  const prevSilencedRef = useRef<boolean>(silenced);
  useEffect(() => {
    if (weaponId !== prevWeaponRef.current || silenced !== prevSilencedRef.current) {
      prevWeaponRef.current = weaponId;
      prevSilencedRef.current = silenced;
      actionsRef.current?.swapWeapon(weaponId, silenced);
    }
  }, [weaponId, silenced]);

  // Smoothly transition camera when cameraPreset changes
  const prevCamRef = useRef<CameraPreset>(cameraPreset);
  useEffect(() => {
    if (cameraPreset !== prevCamRef.current) {
      prevCamRef.current = cameraPreset;
      actionsRef.current?.beginCameraTransition(cameraPreset);
    }
  }, [cameraPreset]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL2 context could not be initialized on this device.');
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'tactical-range-canvas');

    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL rendering context was interrupted.');
    };
    const handleContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    const bgHex = 0x0b0f16;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.042);

    // Mandatory studio environment map for crisp gunmetal PBR reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const initialCam = CAMERA_PRESETS[stateRef.current.cameraPreset];
    const camera = new THREE.PerspectiveCamera(initialCam.baseFov, width / height, 0.05, 80);
    camera.position.set(...initialCam.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialCam.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 0.28;
    controls.maxDistance = 5.5;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.update();

    let cameraTransitionActive = false;
    const camGoalPos = new THREE.Vector3(...initialCam.pos);
    const camGoalTarget = new THREE.Vector3(...initialCam.target);
    let camGoalFov = initialCam.baseFov;

    controls.addEventListener('start', () => {
      cameraTransitionActive = false;
    });

    // Optional GPU bloom post-processing (skipped on software WebGL per skill spec)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.42, 0.35, 0.88);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    // Textures
    const textures = createStudioTextures(renderer.capabilities.getMaxAnisotropy());

    // 3-Point Warm/Cool Studio & Tactical Range Lighting
    const hemiLight = new THREE.HemisphereLight(0x9ec5f8, 0x1e2430, 1.1);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.6);
    keyLight.position.set(2.8, 4.2, 2.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    const d = 3.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60b5f7, 1.65);
    rimLight.position.set(-2.5, 2.2, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.9);
    fillLight.position.set(-2.2, 1.2, 2.5);
    scene.add(fillLight);

    // Tactical Range Floor & Environment Props
    const envDisposables: Array<{ dispose: () => void }> = [];
    const FLOOR_Y = -0.34;

    const floorGeo = new THREE.PlaneGeometry(36, 36);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.floorAlbedo,
      bumpMap: textures.floorBump,
      bumpScale: 0.015,
      roughness: 0.82,
      metalness: 0.14,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = FLOOR_Y;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);
    envDisposables.push(floorGeo, floorMat);

    // Soft contact shadow disc directly below the weapon rig
    const contactGeo = new THREE.CircleGeometry(0.45, 24);
    const contactMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const contactDisc = new THREE.Mesh(contactGeo, contactMat);
    contactDisc.rotation.x = -Math.PI / 2;
    contactDisc.position.set(0, FLOOR_Y + 0.015, -0.15);
    scene.add(contactDisc);
    envDisposables.push(contactGeo, contactMat);

    // Tactical range lane pillars & overhead light trusses (InstancedMesh)
    const pillarGeo = new THREE.BoxGeometry(0.28, 3.8, 0.28);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1b2029,
      roughness: 0.65,
      metalness: 0.45,
    });
    const pillarCount = 10;
    const pillars = new THREE.InstancedMesh(pillarGeo, pillarMat, pillarCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 5; i++) {
      const z = -1.2 - i * 3.0;
      dummy.position.set(-2.6, FLOOR_Y + 1.9, z);
      dummy.updateMatrix();
      pillars.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.set(2.6, FLOOR_Y + 1.9, z);
      dummy.updateMatrix();
      pillars.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
    pillars.instanceMatrix.needsUpdate = true;
    pillars.computeBoundingSphere();
    scene.add(pillars);
    envDisposables.push(pillarGeo, pillarMat);

    // Overhead range light strips
    const stripGeo = new THREE.BoxGeometry(4.8, 0.05, 0.14);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
    const strips = new THREE.InstancedMesh(stripGeo, stripMat, 4);
    for (let i = 0; i < 4; i++) {
      dummy.position.set(0, 2.35, -1.5 - i * 3.0);
      dummy.updateMatrix();
      strips.setMatrixAt(i, dummy.matrix);
    }
    strips.instanceMatrix.needsUpdate = true;
    strips.computeBoundingSphere();
    scene.add(strips);
    envDisposables.push(stripGeo, stripMat);

    // Grounded Ballistic Weapon Test Cradle (hidden in FPS/ADS mode)
    const cradleGroup = new THREE.Group();
    const cradleMat = new THREE.MeshStandardMaterial({
      color: 0x1e242e,
      metalness: 0.72,
      roughness: 0.48,
    });
    const cradleAccentMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.3,
      roughness: 0.55,
    });
    const cradleBaseGeo = new THREE.BoxGeometry(0.32, 0.03, 0.56);
    const cradleBase = new THREE.Mesh(cradleBaseGeo, cradleMat);
    cradleBase.position.set(0, FLOOR_Y + 0.015, -0.14);
    cradleBase.receiveShadow = true;
    cradleGroup.add(cradleBase);

    const stanchionGeo = new THREE.CylinderGeometry(0.014, 0.018, 0.28, 12);
    const stanchionRear = new THREE.Mesh(stanchionGeo, cradleMat);
    stanchionRear.position.set(0, FLOOR_Y + 0.16, 0.04);
    const stanchionFront = new THREE.Mesh(stanchionGeo, cradleMat);
    stanchionFront.position.set(0, FLOOR_Y + 0.16, -0.3);
    cradleGroup.add(stanchionRear, stanchionFront);

    const yokeGeo = new THREE.BoxGeometry(0.06, 0.018, 0.04);
    const yokeRear = new THREE.Mesh(yokeGeo, cradleAccentMat);
    yokeRear.position.set(0, FLOOR_Y + 0.305, 0.04);
    const yokeFront = new THREE.Mesh(yokeGeo, cradleAccentMat);
    yokeFront.position.set(0, FLOOR_Y + 0.305, -0.3);
    cradleGroup.add(yokeRear, yokeFront);

    scene.add(cradleGroup);
    envDisposables.push(
      cradleBaseGeo,
      stanchionGeo,
      yokeGeo,
      cradleMat,
      cradleAccentMat
    );

    // Reactive Wood Plank Shooting-Range Target downrange (bullseye aligned with gun bore y ≈ +0.03)
    const targetGroup = new THREE.Group();
    targetGroup.position.set(0, FLOOR_Y, TARGET_Z);

    const woodFrameMat = new THREE.MeshStandardMaterial({
      color: 0x6b472b,
      roughness: 0.9,
      metalness: 0.02,
    });
    const woodSideMat = new THREE.MeshStandardMaterial({
      color: 0x9b6d43,
      bumpMap: textures.woodTargetBump,
      bumpScale: 0.012,
      roughness: 0.88,
      metalness: 0.02,
    });
    const woodFaceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.woodTargetAlbedo,
      bumpMap: textures.woodTargetBump,
      bumpScale: 0.018,
      roughness: 0.86,
      metalness: 0.02,
    });

    // Grounded timber H-skid base & dual 2x4 frame uprights (framing the board cleanly from behind/sides)
    const skidGeo = new THREE.BoxGeometry(0.06, 0.045, 0.52);
    const leftSkid = new THREE.Mesh(skidGeo, woodFrameMat);
    leftSkid.position.set(-0.315, 0.0225, 0.0);
    const rightSkid = new THREE.Mesh(skidGeo, woodFrameMat);
    rightSkid.position.set(0.315, 0.0225, 0.0);
    targetGroup.add(leftSkid, rightSkid);

    const crossCleatGeo = new THREE.BoxGeometry(0.7, 0.042, 0.055);
    const frontCleat = new THREE.Mesh(crossCleatGeo, woodFrameMat);
    frontCleat.position.set(0, 0.021, -0.18);
    const rearBrace = new THREE.Mesh(crossCleatGeo, woodFrameMat);
    rearBrace.position.set(0, 0.14, -0.055);
    const topBeam = new THREE.Mesh(crossCleatGeo, woodFrameMat);
    topBeam.position.set(0, 0.71, -0.03);
    targetGroup.add(frontCleat, rearBrace, topBeam);

    const uprightGeo = new THREE.BoxGeometry(0.048, 0.69, 0.048);
    const leftUpright = new THREE.Mesh(uprightGeo, woodFrameMat);
    leftUpright.position.set(-0.315, 0.37, -0.03);
    const rightUpright = new THREE.Mesh(uprightGeo, woodFrameMat);
    rightUpright.position.set(0.315, 0.37, -0.03);
    targetGroup.add(leftUpright, rightUpright);

    const PLATE_PIVOT_Y = 0.12;
    const platePivot = new THREE.Group();
    platePivot.position.set(0, PLATE_PIVOT_Y, 0.01);
    const boardGeo = new THREE.BoxGeometry(0.58, 0.64, 0.042);
    const boardMaterials = [
      woodSideMat,
      woodSideMat,
      woodSideMat,
      woodSideMat,
      woodFaceMat, // +Z front face with wood planks & painted bullseye
      woodSideMat,
    ];
    const boardMesh = new THREE.Mesh(boardGeo, boardMaterials);
    boardMesh.position.y = 0.25; // bullseye center at world Y = -0.34 + 0.12 + 0.25 = +0.03
    platePivot.add(boardMesh);

    // Persistent charred bullet holes + raw exposed wood splinter rings attached to wood board
    const MAX_HIT_MARKS = 28;
    const hitHoleGeo = new THREE.CircleGeometry(0.018, 10);
    const hitHoleMat = new THREE.MeshBasicMaterial({
      color: 0x160d07,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const hitHoleMarks = new THREE.InstancedMesh(hitHoleGeo, hitHoleMat, MAX_HIT_MARKS);
    hitHoleMarks.frustumCulled = false;

    const hitSplinterGeo = new THREE.RingGeometry(0.016, 0.031, 7);
    const hitSplinterMat = new THREE.MeshBasicMaterial({
      color: 0xd9b382,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const hitSplinterRings = new THREE.InstancedMesh(hitSplinterGeo, hitSplinterMat, MAX_HIT_MARKS);
    hitSplinterRings.frustumCulled = false;

    const hitMarkDummy = new THREE.Object3D();
    hitMarkDummy.position.set(0, -999, 0);
    hitMarkDummy.scale.setScalar(0);
    hitMarkDummy.updateMatrix();
    for (let i = 0; i < MAX_HIT_MARKS; i++) {
      hitHoleMarks.setMatrixAt(i, hitMarkDummy.matrix);
      hitSplinterRings.setMatrixAt(i, hitMarkDummy.matrix);
    }
    hitHoleMarks.instanceMatrix.needsUpdate = true;
    hitSplinterRings.instanceMatrix.needsUpdate = true;
    platePivot.add(hitSplinterRings, hitHoleMarks);
    let hitMarkCursor = 0;

    // Subtle brief dust/muzzle scatter light on wood strike
    const targetHitLight = new THREE.PointLight(0xffd7a3, 0, 2.8, 2.0);
    targetHitLight.position.set(0, 0.25, 0.35);
    platePivot.add(targetHitLight);

    targetGroup.add(platePivot);
    scene.add(targetGroup);
    envDisposables.push(
      skidGeo,
      crossCleatGeo,
      uprightGeo,
      boardGeo,
      hitHoleGeo,
      hitSplinterGeo,
      woodFrameMat,
      woodSideMat,
      woodFaceMat,
      hitHoleMat,
      hitSplinterMat
    );

    let targetHitVel = 0;
    let targetHitAngle = 0;
    let targetHitFlash = 0;

    // Weapon Mount & Kinematics Group
    const weaponPivot = new THREE.Group();
    scene.add(weaponPivot);

    let weaponRig: BuiltWeaponRig = buildProceduralWeapon(
      stateRef.current.weaponId,
      textures,
      isSoftwareGl,
      stateRef.current.silenced
    );
    weaponPivot.add(weaponRig.root);

    const vfxSystem = new MuzzleVfxSystem(
      scene,
      weaponRig.muzzleAnchor,
      weaponRig.ejectionAnchor,
      textures,
      resolveWeaponPreset(stateRef.current.weaponId, stateRef.current.silenced),
      stateRef.current.vfxOverrides,
      (hitX, hitY, isBullseye, triggerAudio) => {
        targetHitVel -= isBullseye ? 4.8 : 3.4;
        targetHitFlash = Math.min(1, targetHitFlash + (isBullseye ? 0.85 : 0.55));

        // Punch charred bullet hole + pale exposed wood splinter halo onto target board face
        const localY = hitY - (FLOOR_Y + PLATE_PIVOT_Y);
        const clampedX = Math.max(-0.25, Math.min(0.25, hitX));
        const clampedY = Math.max(-0.04, Math.min(0.53, localY));
        const holeScale = isBullseye ? 1.15 : 0.92;

        hitMarkDummy.position.set(clampedX, clampedY, 0.022);
        hitMarkDummy.rotation.set(0, 0, Math.random() * Math.PI * 2);
        hitMarkDummy.scale.setScalar(holeScale);
        hitMarkDummy.updateMatrix();
        hitSplinterRings.setMatrixAt(hitMarkCursor, hitMarkDummy.matrix);

        hitMarkDummy.position.set(clampedX, clampedY, 0.0225);
        hitMarkDummy.updateMatrix();
        hitHoleMarks.setMatrixAt(hitMarkCursor, hitMarkDummy.matrix);

        hitSplinterRings.instanceMatrix.needsUpdate = true;
        hitHoleMarks.instanceMatrix.needsUpdate = true;
        hitMarkCursor = (hitMarkCursor + 1) % MAX_HIT_MARKS;

        if (triggerAudio) {
          stateRef.current.onTargetImpact?.(isBullseye);
        }
      },
      () => {
        stateRef.current.onFloorImpact?.();
      }
    );

    let recoilState: RecoilSpringState = createInitialRecoilState();
    let cameraTrauma = 0;
    let fovKick = 0;
    let shotCounter = 0;
    let autoCooldownS = 0;
    let burstRemaining = 0;
    let burstTimerS = 0;
    let walkPhase = 0;
    let statsTimerS = 0;
    let reloadActive = false;
    let reloadTimerS = 0;
    let reloadDurationS = 1.18;
    let baseBoltZ = weaponRig.boltCarrier.position.z;
    let baseMagY = weaponRig.magazine.position.y;
    let basePumpZ = weaponRig.pumpGrip ? weaponRig.pumpGrip.position.z : 0;

    let lastAppliedWeapon: WeaponId = stateRef.current.weaponId;
    let lastAppliedSilenced: boolean = stateRef.current.silenced;
    let lastAppliedOverrides: VfxOverrides = stateRef.current.vfxOverrides;

    const fireOnce = () => {
      const { weaponId: wId, silenced: isSilenced, vfxOverrides: ov } = stateRef.current;
      const preset = resolveWeaponPreset(wId, isSilenced);
      shotCounter++;
      reloadActive = false;
      weaponRig.magazine.position.y = baseMagY;
      if (weaponRig.pumpGrip) weaponRig.pumpGrip.position.z = basePumpZ;

      recoilState = applyRecoilImpulse(recoilState, preset.recoil, shotCounter);
      cameraTrauma = Math.min(1, cameraTrauma + preset.recoil.cameraTrauma);
      fovKick = Math.min(6.5, fovKick + preset.recoil.fovKickDeg);

      if (wId !== lastAppliedWeapon || isSilenced !== lastAppliedSilenced || ov !== lastAppliedOverrides) {
        vfxSystem.updateConfig(preset, ov);
        lastAppliedWeapon = wId;
        lastAppliedSilenced = isSilenced;
        lastAppliedOverrides = ov;
      }
      vfxSystem.triggerShot();

      stateRef.current.onRoundFired(vfxSystem.getActiveParticleCount());
    };

    actionsRef.current = {
      triggerSingleShot: () => {
        const preset = resolveWeaponPreset(
          stateRef.current.weaponId,
          stateRef.current.silenced
        );
        fireOnce();
        autoCooldownS = 60 / preset.rpm;
      },
      triggerBurst: () => {
        burstRemaining = 3;
        burstTimerS = 0;
      },
      triggerReload: () => {
        const wId = stateRef.current.weaponId;
        reloadDurationS =
          wId === 'heavy_sniper' ? 1.42 : wId === 'tactical_shotgun' ? 1.34 : 1.18;
        reloadTimerS = 0;
        reloadActive = true;
        burstRemaining = 0;
      },
      swapWeapon: (nextId: WeaponId, isSilenced: boolean) => {
        const nextPreset = resolveWeaponPreset(nextId, isSilenced);
        weaponPivot.remove(weaponRig.root);
        weaponRig.dispose();
        weaponRig = buildProceduralWeapon(nextId, textures, isSoftwareGl, isSilenced);
        weaponPivot.add(weaponRig.root);
        baseBoltZ = weaponRig.boltCarrier.position.z;
        baseMagY = weaponRig.magazine.position.y;
        basePumpZ = weaponRig.pumpGrip ? weaponRig.pumpGrip.position.z : 0;
        reloadActive = false;
        vfxSystem.setAnchors(weaponRig.muzzleAnchor, weaponRig.ejectionAnchor);
        vfxSystem.updateConfig(nextPreset, stateRef.current.vfxOverrides);
        lastAppliedWeapon = nextId;
        lastAppliedSilenced = isSilenced;
        lastAppliedOverrides = stateRef.current.vfxOverrides;
        recoilState = createInitialRecoilState();
      },
      beginCameraTransition: (presetKey: CameraPreset) => {
        const cfg = CAMERA_PRESETS[presetKey];
        camGoalPos.set(...cfg.pos);
        camGoalTarget.set(...cfg.target);
        camGoalFov = cfg.baseFov;
        cameraTransitionActive = true;
      },
    };

    // Click directly on canvas (without dragging orbit) to fire!
    let pointerDownPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist < 5 && e.button === 0) {
        stateRef.current.onCanvasClickFire();
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer && bloomPass) {
        composer.setSize(w, h);
        bloomPass.resolution.set(w, h);
      }
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Animation loop with Software-WebGL afterDraw() pacing
    let frameId = 0;
    let disposed = false;
    let lastTimeMs = performance.now();
    let elapsedS = 0;
    let frameCount = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const startedAt = performance.now();
      const poll = () => {
        if (disposed) return;
        const timedOut = performance.now() - startedAt > 180;
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (!timedOut && state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const nowMs = performance.now();
      const rawDt = Math.min(Math.max((nowMs - lastTimeMs) / 1000, 0), 0.05);
      lastTimeMs = nowMs;
      elapsedS += rawDt;
      const elapsed = elapsedS;
      const {
        weaponId: wId,
        silenced: isSilenced,
        fireMode: fMode,
        vfxOverrides: ov,
        isWalking: walking,
        isHoldingFire: holding,
      } = stateRef.current;
      const preset = resolveWeaponPreset(wId, isSilenced);

      // Automatic / Burst fire scheduler
      const shotIntervalS = 60 / preset.rpm;
      if (burstRemaining > 0) {
        burstTimerS -= rawDt * ov.timeScale;
        if (burstTimerS <= 0) {
          fireOnce();
          burstRemaining--;
          burstTimerS = shotIntervalS;
        }
      } else if (holding && fMode === 'auto') {
        autoCooldownS -= rawDt * ov.timeScale;
        if (autoCooldownS <= 0) {
          fireOnce();
          autoCooldownS = shotIntervalS;
        }
      } else {
        autoCooldownS = 0;
      }

      // Update VFX config only when weapon, silencer, or slider overrides actually change
      if (wId !== lastAppliedWeapon || isSilenced !== lastAppliedSilenced || ov !== lastAppliedOverrides) {
        vfxSystem.updateConfig(preset, ov);
        lastAppliedWeapon = wId;
        lastAppliedSilenced = isSilenced;
        lastAppliedOverrides = ov;
      }
      const { activeParticles } = vfxSystem.update(rawDt);

      // Step recoil spring kinematics
      recoilState = stepRecoilSpring(recoilState, preset.recoil, rawDt * ov.timeScale);

      // Walk cycle head-bob & tactical weapon sway
      let walkX = 0;
      let walkY = 0;
      let walkRoll = 0;
      if (walking) {
        walkPhase += rawDt * 6.0;
        walkX = Math.cos(walkPhase) * 0.012;
        walkY = Math.abs(Math.sin(walkPhase)) * 0.016 - 0.008;
        walkRoll = Math.sin(walkPhase) * 0.022;
      } else {
        // Subtle idle breathing micro-motion
        walkY = Math.sin(elapsed * 1.8) * 0.0025;
      }

      // Reload animation kinematics (tactical cant, magazine swap, bolt/pump rack)
      let reloadRoll = 0;
      let reloadPitch = 0;
      let reloadLiftY = 0;
      let reloadBoltOffset = 0;
      if (reloadActive) {
        reloadTimerS += rawDt;
        const p = Math.min(1, reloadTimerS / reloadDurationS);
        const cantEnv =
          Math.sin(Math.min(1, p / 0.14) * (Math.PI / 2)) *
          Math.sin(Math.min(1, (1 - p) / 0.16) * (Math.PI / 2));
        reloadRoll = cantEnv * 0.28;
        reloadPitch = cantEnv * 0.12;
        reloadLiftY = cantEnv * 0.032;

        if (wId !== 'tactical_shotgun') {
          let magDrop = 0;
          if (p >= 0.04 && p < 0.24) {
            magDrop = -0.24 * Math.sin(((p - 0.04) / 0.2) * (Math.PI / 2));
          } else if (p >= 0.24 && p < 0.36) {
            magDrop = -0.24;
          } else if (p >= 0.36 && p < 0.54) {
            const k = (p - 0.36) / 0.18;
            magDrop = -0.24 * (1 - k * k);
          } else if (p >= 0.54 && p < 0.62) {
            reloadLiftY += Math.sin(((p - 0.54) / 0.08) * Math.PI) * 0.012;
          }
          weaponRig.magazine.position.y = baseMagY + magDrop;
        } else {
          // Shotgun shell thumb-load tilts + twin-rail pump rack at 0.54..0.86
          if ((p >= 0.06 && p < 0.18) || (p >= 0.26 && p < 0.38)) {
            reloadPitch += 0.05;
          }
          if (weaponRig.pumpGrip) {
            let pumpBack = 0;
            if (p >= 0.54 && p < 0.70) {
              pumpBack = ((p - 0.54) / 0.16) * 0.095;
            } else if (p >= 0.70 && p < 0.86) {
              pumpBack = (1 - (p - 0.70) / 0.16) * 0.095;
            }
            weaponRig.pumpGrip.position.z = basePumpZ + pumpBack;
            reloadBoltOffset = pumpBack * 0.75;
          }
        }

        // Bolt carrier pull & snap forward (0.64..0.88)
        if (wId !== 'tactical_shotgun' && p >= 0.64 && p < 0.88) {
          const k = (p - 0.64) / 0.24;
          reloadBoltOffset = k < 0.65 ? (k / 0.65) * 0.068 : (1 - (k - 0.65) / 0.35) * 0.068;
        }

        if (p >= 1) {
          reloadActive = false;
          weaponRig.magazine.position.y = baseMagY;
          if (weaponRig.pumpGrip) weaponRig.pumpGrip.position.z = basePumpZ;
        }
      }

      weaponPivot.position.set(walkX, walkY + reloadLiftY, recoilState.z);
      weaponPivot.rotation.set(recoilState.pitch + reloadPitch, recoilState.yaw, walkRoll + reloadRoll);
      cradleGroup.visible = stateRef.current.cameraPreset !== 'fps';

      // Reciprocate bolt carrier during ejection or reload
      weaponRig.boltCarrier.position.z =
        baseBoltZ + Math.max(recoilState.boltOffset * 0.058, reloadBoltOffset);

      // Pulse plasma coils when firing or recharging during reload
      if (weaponRig.plasmaCoils.length > 0) {
        const mat = weaponRig.plasmaCoils[0].material as THREE.MeshStandardMaterial;
        const reloadPulse = reloadActive ? 1.8 * Math.sin((reloadTimerS / reloadDurationS) * Math.PI) : 0;
        mat.emissiveIntensity = 1.4 + recoilState.boltOffset * 3.5 + reloadPulse;
      }

      // Reactive wood target plank spring & subtle impact dust light decay
      if (Math.abs(targetHitAngle) > 0.0005 || Math.abs(targetHitVel) > 0.0005) {
        const acc = -135 * targetHitAngle - 13 * targetHitVel;
        targetHitVel += acc * rawDt;
        targetHitAngle += targetHitVel * rawDt;
        platePivot.rotation.x = targetHitAngle;
      }
      if (targetHitFlash > 0.001) {
        targetHitFlash = Math.max(0, targetHitFlash - rawDt * 8.0);
        targetHitLight.intensity = targetHitFlash * 2.4;
      } else if (targetHitLight.intensity !== 0) {
        targetHitLight.intensity = 0;
      }

      // Camera smooth preset interpolation
      if (cameraTransitionActive) {
        const alpha = 1 - Math.exp(-7.5 * rawDt);
        camera.position.lerp(camGoalPos, alpha);
        controls.target.lerp(camGoalTarget, alpha);
        if (
          camera.position.distanceTo(camGoalPos) < 0.005 &&
          controls.target.distanceTo(camGoalTarget) < 0.005
        ) {
          cameraTransitionActive = false;
        }
      }

      // Apply trauma camera shake & FOV kick
      cameraTrauma = stepTrauma(cameraTrauma, rawDt, 2.8);
      fovKick = Math.max(0, fovKick - rawDt * 18);
      const shake = cameraTrauma * cameraTrauma;
      const targetBaseFov = CAMERA_PRESETS[stateRef.current.cameraPreset].baseFov;
      const desiredFov = THREE.MathUtils.damp(camera.fov, targetBaseFov + fovKick, 12, rawDt);
      if (Math.abs(desiredFov - camera.fov) > 0.02) {
        camera.fov = desiredFov;
        camera.updateProjectionMatrix();
      }

      controls.update();

      if (shake > 0.001) {
        camera.rotation.z += Math.sin(elapsed * 58) * shake * 0.025;
        camera.rotation.x += Math.cos(elapsed * 49) * shake * 0.018;
      }

      // Throttle particle count callback to ~10Hz
      statsTimerS += rawDt;
      if (statsTimerS >= 0.1) {
        statsTimerS = 0;
        stateRef.current.onParticleStats?.(activeParticles);
      }

      if (composer && !isSoftwareGl) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      frameCount++;
      if (frameCount <= 5 || frameCount % 10 === 0) {
        renderer.domElement.dataset.frames = String(frameCount);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      vfxSystem.dispose();
      weaponRig.dispose();
      textures.dispose();
      envDisposables.forEach((d) => d.dispose());
      envTarget.dispose();
      composer?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full bg-[#0b0f16]">
      <div
        ref={mountRef}
        className="w-full h-full cursor-crosshair select-none"
        aria-label="Interactive 3D weapon firing range viewport. Click anywhere in the viewport to fire."
      />
      {webglError && (
        <div
          role="alert"
          className="absolute inset-0 flex flex-col items-center justify-center bg-[#0b0f16] p-6 text-center"
        >
          <p className="font-display text-xl font-semibold text-zinc-100">
            3D Viewport Unavailable
          </p>
          <p className="mt-2 max-w-md text-sm text-zinc-400">{webglError}</p>
        </div>
      )}
    </div>
  );
}
