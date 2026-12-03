import * as THREE from 'three';
import {
  computeBallisticZeroAngle,
  evaluateFlashEnvelope,
  sampleBlackbodyRamp,
  stepCasingInPlace,
  stepProjectileInPlace,
  type CasingState,
  type ProjectileState,
  type ProjectileStepHit,
} from '../engine/ballisticsMath';
import type { VfxOverrides, WeaponPreset } from '../engine/weaponPresets';
import type { StudioTextures } from './proceduralTextures';

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

interface SmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  baseScale: number;
}

interface SplinterParticle {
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
  sx: number;
  sy: number;
  sz: number;
  age: number;
  maxAge: number;
}

const MAX_SPARKS = 160;
const MAX_SMOKE = 36;
const MAX_CASINGS = 24;
const MAX_SPLINTERS = 96;
const MAX_PROJECTILES = 48;
export const TARGET_Z = -6.2;

// Pre-allocated scratch objects (zero per-frame heap allocations)
const _worldPos = new THREE.Vector3();
const _worldDir = new THREE.Vector3();
const _ejectPos = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _spinQuat = new THREE.Quaternion();
const _spinAxis = new THREE.Vector3(0, 0, 1);
const _euler = new THREE.Euler();
const _mat4 = new THREE.Matrix4();
const _velDir = new THREE.Vector3();
const _forwardZ = new THREE.Vector3(0, 0, -1);
const _hitScratch: ProjectileStepHit = { hit: 'none', hitX: 0, hitY: 0, hitZ: 0 };

/**
 * Creates a sleek match-grade spire-point boattail FMJ bullet LatheGeometry oriented along -Z.
 */
function createSpireBulletGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.032), // boattail base
    new THREE.Vector2(0.0072, -0.027),
    new THREE.Vector2(0.0095, -0.006), // cylindrical copper jacket bearing surface
    new THREE.Vector2(0.0088, 0.012),
    new THREE.Vector2(0.0052, 0.027), // secant ogive nose
    new THREE.Vector2(0.0, 0.038), // spire meplat tip
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Creates a smooth parabolic supersonic tracer wake cone trailing behind the projectile base.
 */
function createTracerWakeGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.85), // razor tail tip
    new THREE.Vector2(0.0028, -0.52),
    new THREE.Vector2(0.0064, -0.22),
    new THREE.Vector2(0.0112, -0.022), // hot luminous base directly behind boattail
    new THREE.Vector2(0.0, -0.018),
  ];
  const geo = new THREE.LatheGeometry(pts, 10);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export class MuzzleVfxSystem {
  private scene: THREE.Scene;
  private muzzleAnchor: THREE.Object3D;
  private ejectionAnchor: THREE.Object3D;
  private preset: WeaponPreset;
  private overrides: VfxOverrides;
  private onTargetHit?: (
    hitX: number,
    hitY: number,
    isBullseye: boolean,
    triggerAudio: boolean
  ) => void;
  private onFloorHit?: () => void;

  // Muzzle flash volumetric group
  private flashGroup = new THREE.Group();
  private sideJetsGroup = new THREE.Group();
  private flashMat: THREE.ShaderMaterial;
  private crownStarMat: THREE.ShaderMaterial;
  private crownStarMesh: THREE.Mesh;
  private coreFlareMat: THREE.MeshBasicMaterial;
  private coreFlareMesh: THREE.Mesh;
  private shockwaveMat: THREE.ShaderMaterial;
  private shockwaveMesh: THREE.Mesh;
  private muzzleLight: THREE.PointLight;

  // Particle systems: point embers + velocity-aligned spark streaks
  private sparkPositions = new Float32Array(MAX_SPARKS * 3);
  private sparkColors = new Float32Array(MAX_SPARKS * 3);
  private sparkPosAttr: THREE.BufferAttribute;
  private sparkColAttr: THREE.BufferAttribute;
  private sparkGeo = new THREE.BufferGeometry();
  private sparkMat: THREE.PointsMaterial;
  private sparkPoints: THREE.Points;

  private streakPositions = new Float32Array(MAX_SPARKS * 6);
  private streakColors = new Float32Array(MAX_SPARKS * 6);
  private streakPosAttr: THREE.BufferAttribute;
  private streakColAttr: THREE.BufferAttribute;
  private streakGeo = new THREE.BufferGeometry();
  private streakMat: THREE.LineBasicMaterial;
  private streakLines: THREE.LineSegments;

  private sparkCursor = 0;
  private sparks: SparkParticle[] = Array.from({ length: MAX_SPARKS }, () => ({
    active: false,
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    maxAge: 0.4,
  }));

  private smokeCursor = 0;
  private smokeSprites: THREE.Sprite[] = [];
  private smokeMeta: SmokeParticle[] = Array.from({ length: MAX_SMOKE }, () => ({
    active: false,
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    maxAge: 1.5,
    baseScale: 0.25,
  }));

  private casingGeo: THREE.CylinderGeometry;
  private casingMat: THREE.MeshStandardMaterial;
  private casingMesh: THREE.InstancedMesh;
  private casings: CasingState[] = Array.from({ length: MAX_CASINGS }, () => ({
    active: false,
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    vrx: 0,
    vry: 0,
    vrz: 0,
    age: 0,
    maxAge: 3.2,
    bounces: 0,
  }));

  // 3D Spire-Point Projectile Bullets + Paired Parabolic Wake Streaks
  private bulletGeo: THREE.LatheGeometry;
  private bulletMat: THREE.MeshStandardMaterial;
  private bulletMesh: THREE.InstancedMesh;

  private wakeGeo: THREE.LatheGeometry;
  private wakeMat: THREE.MeshBasicMaterial;
  private wakeMesh: THREE.InstancedMesh;

  private projectileCursor = 0;
  private projectiles: ProjectileState[] = Array.from({ length: MAX_PROJECTILES }, () => ({
    active: false,
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    maxAge: 1.5,
    spin: 0,
    drag: 0.25,
    scale: 1,
    baseSpeed: 56,
    wakeLength: 0.42,
    shape: 'spire',
  }));

  // 3D Wood Splinters flying off wood target on bullet impact
  private splinterGeo: THREE.BoxGeometry;
  private splinterMat: THREE.MeshStandardMaterial;
  private splinterMesh: THREE.InstancedMesh;
  private splinterCursor = 0;
  private splinters: SplinterParticle[] = Array.from({ length: MAX_SPLINTERS }, () => ({
    active: false,
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    vrx: 0,
    vry: 0,
    vrz: 0,
    sx: 1,
    sy: 1,
    sz: 1,
    age: 0,
    maxAge: 0.9,
  }));

  private hadActiveSparks = false;
  private hadActiveCasings = false;
  private hadActiveSplinters = false;
  private hadActiveProjectiles = false;
  private flashAgeMs = 9999;
  private shockwaveAgeS = 9999;
  private impactAgeS = 9999;
  private activeParticleCount = 0;

  private impactRingMat: THREE.MeshBasicMaterial;
  private impactRingMesh: THREE.Mesh;

  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    scene: THREE.Scene,
    muzzleAnchor: THREE.Object3D,
    ejectionAnchor: THREE.Object3D,
    textures: StudioTextures,
    initialPreset: WeaponPreset,
    initialOverrides: VfxOverrides,
    onTargetHit?: (
      hitX: number,
      hitY: number,
      isBullseye: boolean,
      triggerAudio: boolean
    ) => void,
    onFloorHit?: () => void
  ) {
    this.scene = scene;
    this.muzzleAnchor = muzzleAnchor;
    this.ejectionAnchor = ejectionAnchor;
    this.preset = initialPreset;
    this.overrides = initialOverrides;
    this.onTargetHit = onTargetHit;
    this.onFloorHit = onFloorHit;

    // 1. Volumetric Muzzle Flash GLSL ShaderMaterial
    this.flashMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
        uCoreColor: { value: new THREE.Color(initialPreset.vfx.flashCoreColor) },
        uMidColor: { value: new THREE.Color(initialPreset.vfx.flashMidColor) },
        uOuterColor: { value: new THREE.Color(initialPreset.vfx.flashOuterColor) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        uniform vec3 uCoreColor;
        uniform vec3 uMidColor;
        uniform vec3 uOuterColor;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            v += a * noise(p);
            p *= 2.2;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          float axial = 1.0 - vUv.y;
          float radial = 1.0 - abs(vUv.x - 0.5) * 2.0;
          float turb = fbm(vec2(vUv.x * 10.0, vUv.y * 6.5 - uTime * 24.0));
          float plume = pow(max(0.0, radial), 1.65) * pow(max(0.0, axial), 0.78);
          float flame = plume * (0.45 + 0.9 * turb);

          float basePinch = smoothstep(0.0, 0.07, vUv.y) * 0.35 + 0.65;
          flame *= basePinch;

          vec3 color = mix(uOuterColor, uMidColor, smoothstep(0.12, 0.52, flame));
          color = mix(color, uCoreColor, smoothstep(0.55, 0.9, flame));

          float alpha = clamp(flame * uIntensity, 0.0, 1.0);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(color * (1.35 + uIntensity * 0.9), alpha);
        }
      `,
    });
    this.disposables.push(this.flashMat);

    const axialGeo = new THREE.PlaneGeometry(0.22, 0.64);
    axialGeo.translate(0, 0.32, 0);
    axialGeo.rotateX(-Math.PI / 2);
    this.disposables.push(axialGeo);

    for (let i = 0; i < 3; i++) {
      const plane = new THREE.Mesh(axialGeo, this.flashMat);
      plane.rotation.z = (i * Math.PI) / 3;
      this.flashGroup.add(plane);
    }

    this.crownStarMat = new THREE.ShaderMaterial({
      uniforms: {
        uIntensity: { value: 0 },
        uCoreColor: { value: new THREE.Color(initialPreset.vfx.flashCoreColor) },
        uMidColor: { value: new THREE.Color(initialPreset.vfx.flashMidColor) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uIntensity;
        uniform vec3 uCoreColor;
        uniform vec3 uMidColor;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float angle = atan(p.y, p.x);
          float spikes = pow(abs(cos(angle * 3.0)), 6.0) * 0.55 + pow(abs(sin(angle * 2.0)), 8.0) * 0.45;
          float glow = exp(-r * 4.2) * (0.45 + 0.85 * spikes) * smoothstep(1.0, 0.25, r);
          vec3 col = mix(uMidColor, uCoreColor, smoothstep(0.25, 0.75, glow));
          float alpha = clamp(glow * uIntensity, 0.0, 1.0);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 1.4, alpha);
        }
      `,
    });
    const crownGeo = new THREE.PlaneGeometry(0.42, 0.42);
    this.crownStarMesh = new THREE.Mesh(crownGeo, this.crownStarMat);
    this.crownStarMesh.position.set(0, 0, -0.02);
    this.flashGroup.add(this.crownStarMesh);
    this.disposables.push(crownGeo, this.crownStarMat);

    this.flashGroup.add(this.sideJetsGroup);
    this.rebuildSideJets();

    const coreGeo = new THREE.SphereGeometry(0.036, 10, 10);
    this.coreFlareMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(initialPreset.vfx.flashCoreColor),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coreFlareMesh = new THREE.Mesh(coreGeo, this.coreFlareMat);
    this.coreFlareMesh.position.set(0, 0, -0.02);
    this.flashGroup.add(this.coreFlareMesh);
    this.disposables.push(coreGeo, this.coreFlareMat);

    this.flashGroup.visible = false;
    this.muzzleAnchor.add(this.flashGroup);

    // 2. Concussive Shockwave Blast Ring
    const shockGeo = new THREE.PlaneGeometry(0.52, 0.52);
    this.shockwaveMat = new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 1 },
        uIntensity: { value: 0 },
        uColor: { value: new THREE.Color(initialPreset.vfx.flashMidColor) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uProgress;
        uniform float uIntensity;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float dist = distance(vUv, vec2(0.5)) * 2.0;
          float radius = 0.25 + uProgress * 0.7;
          float ring = exp(-pow((dist - radius) * 26.0, 2.0));
          float fade = pow(1.0 - uProgress, 1.6) * uIntensity;
          float alpha = ring * fade * 0.42;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });
    this.shockwaveMesh = new THREE.Mesh(shockGeo, this.shockwaveMat);
    this.shockwaveMesh.position.set(0, 0, -0.05);
    this.shockwaveMesh.visible = false;
    this.muzzleAnchor.add(this.shockwaveMesh);
    this.disposables.push(shockGeo, this.shockwaveMat);

    // 3. Synchronized Muzzle PointLight
    this.muzzleLight = new THREE.PointLight(initialPreset.vfx.flashMidColor, 0, 9.0, 2.0);
    this.muzzleAnchor.add(this.muzzleLight);

    // 4. High-Velocity Sparks (Ember Points + Velocity Streaks with DynamicDrawUsage)
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkPositions[i * 3 + 1] = -999;
      this.streakPositions[i * 6 + 1] = -999;
      this.streakPositions[i * 6 + 4] = -999;
    }
    this.sparkPosAttr = new THREE.BufferAttribute(this.sparkPositions, 3);
    this.sparkPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.sparkColAttr = new THREE.BufferAttribute(this.sparkColors, 3);
    this.sparkColAttr.setUsage(THREE.DynamicDrawUsage);
    this.sparkGeo.setAttribute('position', this.sparkPosAttr);
    this.sparkGeo.setAttribute('color', this.sparkColAttr);
    this.sparkMat = new THREE.PointsMaterial({
      size: 0.036,
      map: textures.sparkSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.sparkPoints = new THREE.Points(this.sparkGeo, this.sparkMat);
    this.sparkPoints.frustumCulled = false;
    this.scene.add(this.sparkPoints);

    this.streakPosAttr = new THREE.BufferAttribute(this.streakPositions, 3);
    this.streakPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.streakColAttr = new THREE.BufferAttribute(this.streakColors, 3);
    this.streakColAttr.setUsage(THREE.DynamicDrawUsage);
    this.streakGeo.setAttribute('position', this.streakPosAttr);
    this.streakGeo.setAttribute('color', this.streakColAttr);
    this.streakMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.streakLines = new THREE.LineSegments(this.streakGeo, this.streakMat);
    this.streakLines.frustumCulled = false;
    this.scene.add(this.streakLines);
    this.disposables.push(this.sparkGeo, this.sparkMat, this.streakGeo, this.streakMat);

    // 5. Volumetric Gunsmoke Sprite Pool
    for (let i = 0; i < MAX_SMOKE; i++) {
      const mat = new THREE.SpriteMaterial({
        map: textures.smokeSprite,
        color: new THREE.Color(initialPreset.vfx.smokeColor),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(0, -999, 0);
      sprite.visible = false;
      this.scene.add(sprite);
      this.smokeSprites.push(sprite);
      this.disposables.push(mat);
    }

    // 6. Instanced Ejected Brass Casings (DynamicDrawUsage)
    this.casingGeo = new THREE.CylinderGeometry(0.0055, 0.0058, 0.036, 10);
    this.casingMat = new THREE.MeshStandardMaterial({
      color: 0xe0b24e,
      metalness: 0.92,
      roughness: 0.22,
    });
    this.casingMesh = new THREE.InstancedMesh(this.casingGeo, this.casingMat, MAX_CASINGS);
    this.casingMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.casingMesh.frustumCulled = false;
    this.casingMesh.castShadow = true;

    _pos.set(0, -999, 0);
    _scale.set(0, 0, 0);
    _quat.identity();
    _mat4.compose(_pos, _quat, _scale);
    for (let i = 0; i < MAX_CASINGS; i++) {
      this.casingMesh.setMatrixAt(i, _mat4);
    }
    this.casingMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.casingMesh);
    this.disposables.push(this.casingGeo, this.casingMat);

    // 7. Instanced Match-Grade Projectile Bullets + Tapered Supersonic Tracer Wakes
    this.bulletGeo = createSpireBulletGeometry();
    this.bulletMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialPreset.vfx.bulletColor),
      emissive: new THREE.Color(initialPreset.vfx.tracerColor),
      emissiveIntensity: initialPreset.id === 'plasma_carbine' ? 2.6 : 1.35,
      metalness: 0.72,
      roughness: 0.14,
      toneMapped: false,
    });
    this.bulletMesh = new THREE.InstancedMesh(this.bulletGeo, this.bulletMat, MAX_PROJECTILES);
    this.bulletMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bulletMesh.frustumCulled = false;

    this.wakeGeo = createTracerWakeGeometry();
    this.wakeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(initialPreset.vfx.tracerColor),
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.wakeMesh = new THREE.InstancedMesh(this.wakeGeo, this.wakeMat, MAX_PROJECTILES);
    this.wakeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.wakeMesh.frustumCulled = false;

    for (let i = 0; i < MAX_PROJECTILES; i++) {
      this.bulletMesh.setMatrixAt(i, _mat4);
      this.wakeMesh.setMatrixAt(i, _mat4);
    }
    this.bulletMesh.instanceMatrix.needsUpdate = true;
    this.wakeMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.bulletMesh);
    this.scene.add(this.wakeMesh);

    // 8. Instanced 3D Wood Splinters for wood target hits
    this.splinterGeo = new THREE.BoxGeometry(0.011, 0.008, 0.056);
    this.splinterMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
    });
    this.splinterMesh = new THREE.InstancedMesh(this.splinterGeo, this.splinterMat, MAX_SPLINTERS);
    this.splinterMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.splinterMesh.frustumCulled = false;

    const woodShades = [0xd4a56e, 0xb8824d, 0xe3c295, 0x8f5f35];
    const tmpColor = new THREE.Color();
    for (let i = 0; i < MAX_SPLINTERS; i++) {
      this.splinterMesh.setMatrixAt(i, _mat4);
      tmpColor.setHex(woodShades[i % woodShades.length]);
      this.splinterMesh.setColorAt(i, tmpColor);
    }
    this.splinterMesh.instanceMatrix.needsUpdate = true;
    if (this.splinterMesh.instanceColor) {
      this.splinterMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.splinterMesh);

    // 9. Plasma/High-Energy Target Impact Shock Ring (used for plasma bolt hits)
    const impactGeo = new THREE.RingGeometry(0.03, 0.14, 18);
    this.impactRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(initialPreset.vfx.tracerColor),
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.impactRingMesh = new THREE.Mesh(impactGeo, this.impactRingMat);
    this.impactRingMesh.visible = false;
    this.scene.add(this.impactRingMesh);

    this.disposables.push(
      this.bulletGeo,
      this.bulletMat,
      this.wakeGeo,
      this.wakeMat,
      this.splinterGeo,
      this.splinterMat,
      impactGeo,
      this.impactRingMat
    );
  }

  private rebuildSideJets() {
    while (this.sideJetsGroup.children.length > 0) {
      const child = this.sideJetsGroup.children[0] as THREE.Mesh;
      child.geometry.dispose();
      this.sideJetsGroup.remove(child);
    }

    const count = this.preset.vfx.sideJetCount;
    if (count <= 0) return;

    const jetGeo = new THREE.PlaneGeometry(0.12, 0.32);
    jetGeo.translate(0, 0.16, 0);
    const angleRad = THREE.MathUtils.degToRad(this.preset.vfx.sideJetAngleDeg);

    for (let i = 0; i < count; i++) {
      const plane = new THREE.Mesh(jetGeo, this.flashMat);
      const sideSign = i % 2 === 0 ? 1 : -1;
      const tier = Math.floor(i / 2);
      plane.position.set(0, 0, 0.02 + tier * 0.018);
      plane.rotation.z = -sideSign * angleRad;
      plane.rotation.y = sideSign * 0.14;
      this.sideJetsGroup.add(plane);
    }
  }

  public setAnchors(muzzleAnchor: THREE.Object3D, ejectionAnchor: THREE.Object3D) {
    this.muzzleAnchor.remove(this.flashGroup);
    this.muzzleAnchor.remove(this.shockwaveMesh);
    this.muzzleAnchor.remove(this.muzzleLight);

    this.muzzleAnchor = muzzleAnchor;
    this.ejectionAnchor = ejectionAnchor;

    this.muzzleAnchor.add(this.flashGroup);
    this.muzzleAnchor.add(this.shockwaveMesh);
    this.muzzleAnchor.add(this.muzzleLight);
  }

  public updateConfig(preset: WeaponPreset, overrides: VfxOverrides) {
    const presetChanged = this.preset.id !== preset.id;
    this.preset = preset;
    this.overrides = overrides;

    this.flashMat.uniforms.uCoreColor.value.set(preset.vfx.flashCoreColor);
    this.flashMat.uniforms.uMidColor.value.set(preset.vfx.flashMidColor);
    this.flashMat.uniforms.uOuterColor.value.set(preset.vfx.flashOuterColor);
    this.crownStarMat.uniforms.uCoreColor.value.set(preset.vfx.flashCoreColor);
    this.crownStarMat.uniforms.uMidColor.value.set(preset.vfx.flashMidColor);
    this.coreFlareMat.color.set(preset.vfx.flashCoreColor);
    this.shockwaveMat.uniforms.uColor.value.set(preset.vfx.flashMidColor);
    this.muzzleLight.color.set(preset.vfx.flashMidColor);

    this.bulletMat.color.set(preset.vfx.bulletColor);
    this.bulletMat.emissive.set(preset.vfx.tracerColor);
    this.bulletMat.emissiveIntensity = preset.id === 'plasma_carbine' ? 2.6 : 1.35;
    this.wakeMat.color.set(preset.vfx.tracerColor);
    this.impactRingMat.color.set(preset.vfx.tracerColor);

    if (presetChanged) {
      this.rebuildSideJets();
    }
  }

  public triggerShot() {
    this.flashAgeMs = 0;
    this.shockwaveAgeS = 0;

    this.flashGroup.visible = true;
    this.flashGroup.rotation.z = Math.random() * Math.PI * 2;
    this.crownStarMesh.rotation.z = Math.random() * Math.PI;

    if (this.overrides.showShockwave) {
      this.shockwaveMesh.visible = true;
      this.shockwaveMesh.scale.setScalar(
        this.preset.vfx.shockwaveScale * this.overrides.flashIntensity
      );
    }

    this.muzzleAnchor.getWorldPosition(_worldPos);
    this.muzzleAnchor.getWorldDirection(_worldDir);
    _worldDir.negate().normalize();

    // 1. Emit sparks & hot streaks
    const sparkGoal = Math.min(
      MAX_SPARKS / 2,
      Math.max(6, Math.round(this.preset.vfx.sparkCount * this.overrides.particleDensity))
    );
    for (let k = 0; k < sparkGoal; k++) {
      const sp = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
      sp.active = true;
      sp.age = 0;
      sp.maxAge = 0.16 + Math.random() * 0.34;
      const speed = this.preset.vfx.sparkSpeed * (0.45 + Math.random() * 0.85);
      const spread = this.preset.id === 'tactical_shotgun' ? 0.58 : 0.32;
      sp.x = _worldPos.x;
      sp.y = _worldPos.y;
      sp.z = _worldPos.z;
      sp.vx = (_worldDir.x + (Math.random() - 0.5) * spread) * speed;
      sp.vy = (_worldDir.y + (Math.random() - 0.5) * spread) * speed;
      sp.vz = (_worldDir.z + (Math.random() - 0.5) * spread) * speed;
    }

    // 2. Emit billowing gunsmoke puffs
    const smokeGoal = Math.min(
      10,
      Math.round(this.preset.vfx.smokeCount * 0.55 * this.overrides.smokeDensity)
    );
    for (let k = 0; k < smokeGoal; k++) {
      const idx = this.smokeCursor;
      this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE;
      const sm = this.smokeMeta[idx];
      sm.active = true;
      sm.age = 0;
      sm.maxAge = 0.85 + Math.random() * 0.75;
      sm.baseScale = (0.18 + Math.random() * 0.16) * (0.85 + this.preset.vfx.flashScale * 0.3);
      const drift = 0.75 + Math.random() * 1.15;
      sm.x = _worldPos.x + (Math.random() - 0.5) * 0.04;
      sm.y = _worldPos.y + (Math.random() - 0.5) * 0.04;
      sm.z = _worldPos.z + (Math.random() - 0.5) * 0.04;
      sm.vx = _worldDir.x * drift + (Math.random() - 0.5) * 0.38;
      sm.vy = _worldDir.y * drift + 0.34 + Math.random() * 0.32;
      sm.vz = _worldDir.z * drift + (Math.random() - 0.5) * 0.38;
      this.smokeSprites[idx].visible = true;
      (this.smokeSprites[idx].material as THREE.SpriteMaterial).color.set(
        this.preset.vfx.smokeColor
      );
    }

    // 3. Eject spent brass casing
    if (this.overrides.showBrass && this.preset.vfx.ejectBrass) {
      this.ejectionAnchor.getWorldPosition(_ejectPos);
      for (let i = 0; i < MAX_CASINGS; i++) {
        const c = this.casings[i];
        if (!c.active) {
          c.active = true;
          c.age = 0;
          c.maxAge = 3.0;
          c.bounces = 0;
          c.x = _ejectPos.x;
          c.y = _ejectPos.y;
          c.z = _ejectPos.z;
          c.vx = 1.35 + Math.random() * 0.7;
          c.vy = 1.55 + Math.random() * 0.55;
          c.vz = 0.2 + (Math.random() - 0.5) * 0.4;
          c.rx = Math.random() * Math.PI;
          c.ry = Math.random() * Math.PI;
          c.rz = Math.random() * Math.PI;
          c.vrx = 14 + Math.random() * 12;
          c.vry = 10 + Math.random() * 10;
          c.vrz = 12 + Math.random() * 12;
          break;
        }
      }
    }

    // 4. Spawn 3D Ballistic Projectiles with Polar Circular Cone Dispersion & 6m Sight Zero
    if (this.overrides.showTracers) {
      const pelletCount = this.preset.vfx.pelletCount;
      const spread = this.preset.vfx.spreadRad;
      // Keep sustained recoil climb within realistic steel-silhouette dispersion bounds
      const aimDirY = Math.max(-0.02, Math.min(0.032, _worldDir.y * 0.45));
      for (let k = 0; k < pelletCount; k++) {
        const pr = this.projectiles[this.projectileCursor];
        this.projectileCursor = (this.projectileCursor + 1) % MAX_PROJECTILES;

        const speedVar = 0.94 + Math.random() * 0.12;
        const speed = this.preset.vfx.tracerSpeed * speedVar;
        const zeroPitch = computeBallisticZeroAngle(speed, 5.6);
        const r = spread * Math.sqrt(Math.random());
        const theta = Math.random() * Math.PI * 2;
        const dx = Math.cos(theta) * r;
        const dy = Math.sin(theta) * r;

        pr.active = true;
        pr.age = 0;
        pr.maxAge = 1.4;
        pr.spin = Math.random() * Math.PI * 2;
        pr.drag = this.preset.vfx.bulletDrag;
        pr.scale = this.preset.vfx.bulletScale;
        pr.baseSpeed = speed;
        pr.wakeLength = this.preset.vfx.wakeLength;
        pr.shape = this.preset.vfx.projectileShape;
        pr.x = _worldPos.x;
        pr.y = _worldPos.y;
        pr.z = _worldPos.z;
        pr.vx = (_worldDir.x + dx) * speed;
        pr.vy = (aimDirY + zeroPitch + dy) * speed;
        pr.vz = _worldDir.z * speed;
      }
      this.hadActiveProjectiles = true;
    }
    this.hadActiveSparks = true;
    if (this.overrides.showBrass && this.preset.vfx.ejectBrass) {
      this.hadActiveCasings = true;
    }
  }

  public spawnWoodImpact(x: number, y: number, z: number, count = 16, isPlasma = false) {
    this.hadActiveSplinters = true;

    // 1. Fly outward tumbling 3D wood splinters & timber chips
    for (let k = 0; k < count; k++) {
      const sp = this.splinters[this.splinterCursor];
      this.splinterCursor = (this.splinterCursor + 1) % MAX_SPLINTERS;
      sp.active = true;
      sp.age = 0;
      sp.maxAge = 0.55 + Math.random() * 0.45;
      sp.x = x + (Math.random() - 0.5) * 0.03;
      sp.y = y + (Math.random() - 0.5) * 0.03;
      sp.z = z;
      sp.vx = (Math.random() - 0.5) * 4.4;
      sp.vy = 1.2 + Math.random() * 3.6;
      sp.vz = 1.4 + Math.random() * 3.4;
      sp.rx = Math.random() * Math.PI;
      sp.ry = Math.random() * Math.PI;
      sp.rz = Math.random() * Math.PI;
      sp.vrx = (Math.random() - 0.5) * 26;
      sp.vry = (Math.random() - 0.5) * 26;
      sp.vrz = (Math.random() - 0.5) * 26;
      sp.sx = 0.65 + Math.random() * 0.9;
      sp.sy = 0.7 + Math.random() * 0.85;
      sp.sz = 0.6 + Math.random() * 1.15;
    }

    // 2. Sawdust / pulverized wood-fiber puff
    for (let k = 0; k < 3; k++) {
      const idx = this.smokeCursor;
      this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE;
      const sm = this.smokeMeta[idx];
      sm.active = true;
      sm.age = 0;
      sm.maxAge = 0.48 + Math.random() * 0.32;
      sm.baseScale = 0.14 + Math.random() * 0.1;
      sm.x = x + (Math.random() - 0.5) * 0.04;
      sm.y = y + (Math.random() - 0.5) * 0.04;
      sm.z = z + 0.03;
      sm.vx = (Math.random() - 0.5) * 0.85;
      sm.vy = 0.35 + Math.random() * 0.65;
      sm.vz = 0.4 + Math.random() * 0.75;
      this.smokeSprites[idx].visible = true;
      (this.smokeSprites[idx].material as THREE.SpriteMaterial).color.setHex(
        isPlasma ? 0x9bd7ff : 0xdcc094
      );
    }

    // 3. Superheated plasma char embers only for plasma carbine
    if (isPlasma) {
      this.hadActiveSparks = true;
      this.impactAgeS = 0;
      this.impactRingMesh.visible = true;
      this.impactRingMesh.position.set(x, y, z + 0.02);
      this.impactRingMesh.scale.setScalar(0.32);
      this.impactRingMat.opacity = 0.88;
      for (let k = 0; k < 12; k++) {
        const em = this.sparks[this.sparkCursor];
        this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
        em.active = true;
        em.age = 0;
        em.maxAge = 0.22 + Math.random() * 0.24;
        em.x = x;
        em.y = y;
        em.z = z;
        em.vx = (Math.random() - 0.5) * 5.2;
        em.vy = 1.0 + Math.random() * 3.8;
        em.vz = 1.6 + Math.random() * 3.6;
      }
    }
  }

  public spawnRicochetSparks(x: number, y: number, z: number, inVx: number, inVz: number, count = 8) {
    this.hadActiveSparks = true;
    for (let k = 0; k < count; k++) {
      const sp = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
      sp.active = true;
      sp.age = 0;
      sp.maxAge = 0.18 + Math.random() * 0.22;
      sp.x = x;
      sp.y = y;
      sp.z = z;
      sp.vx = inVx * 0.14 + (Math.random() - 0.5) * 3.8;
      sp.vy = 1.8 + Math.random() * 3.6;
      sp.vz = inVz * 0.14 + (Math.random() - 0.5) * 2.5;
    }
  }

  public update(rawDt: number): { activeParticles: number } {
    const dt = rawDt * this.overrides.timeScale;
    const isPlasma = this.preset.id === 'plasma_carbine';

    // 1. Muzzle flash envelope
    if (this.flashAgeMs < this.preset.vfx.flashDurationMs) {
      this.flashAgeMs += dt * 1000;
      const env = evaluateFlashEnvelope(this.flashAgeMs, this.preset.vfx.flashDurationMs);
      const tNorm = Math.min(1, this.flashAgeMs / this.preset.vfx.flashDurationMs);
      const scale =
        this.preset.vfx.flashScale * this.overrides.flashIntensity * (0.82 + tNorm * 0.38);

      this.flashGroup.scale.setScalar(scale);
      this.flashMat.uniforms.uTime.value = this.flashAgeMs * 0.001;
      this.flashMat.uniforms.uIntensity.value = env * this.overrides.flashIntensity;
      this.crownStarMat.uniforms.uIntensity.value = env * this.overrides.flashIntensity;
      this.coreFlareMat.opacity = Math.min(1, env * 1.1);
      this.coreFlareMesh.scale.setScalar(0.8 + env * 0.85);
      this.muzzleLight.intensity = env * 18 * this.overrides.flashIntensity;

      if (this.flashAgeMs >= this.preset.vfx.flashDurationMs) {
        this.flashGroup.visible = false;
        this.muzzleLight.intensity = 0;
        this.coreFlareMat.opacity = 0;
      }
    }

    // 2. Shockwave ring & target impact ring
    if (this.shockwaveAgeS < 0.11) {
      this.shockwaveAgeS += dt;
      const p = Math.min(1, this.shockwaveAgeS / 0.11);
      this.shockwaveMat.uniforms.uProgress.value = p;
      this.shockwaveMat.uniforms.uIntensity.value = (1 - p) * this.overrides.flashIntensity;
      if (p >= 1) {
        this.shockwaveMesh.visible = false;
      }
    }

    if (this.impactAgeS < 0.14) {
      this.impactAgeS += dt;
      const p = Math.min(1, this.impactAgeS / 0.14);
      this.impactRingMesh.scale.setScalar(0.35 + p * 1.45);
      this.impactRingMat.opacity = (1 - p) * 0.92;
      if (p >= 1) {
        this.impactRingMesh.visible = false;
      }
    }

    let activeCount = 0;

    // 3. Sparks & velocity streaks (skip GPU uploads completely when idle)
    if (this.hadActiveSparks) {
      let anySparkAlive = false;
      for (let i = 0; i < MAX_SPARKS; i++) {
        const sp = this.sparks[i];
        if (!sp.active) continue;
        sp.age += dt;
        if (sp.age >= sp.maxAge) {
          sp.active = false;
          this.sparkPositions[i * 3 + 1] = -999;
          this.streakPositions[i * 6 + 1] = -999;
          this.streakPositions[i * 6 + 4] = -999;
          continue;
        }
        anySparkAlive = true;
        activeCount++;
        const drag = Math.exp(-3.4 * dt);
        sp.vx *= drag;
        sp.vy = sp.vy * drag - 9.81 * dt;
        sp.vz *= drag;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.z += sp.vz * dt;

        if (sp.y < -0.31) {
          sp.y = -0.31;
          sp.vy = Math.abs(sp.vy) * 0.45;
        }

        this.sparkPositions[i * 3] = sp.x;
        this.sparkPositions[i * 3 + 1] = sp.y;
        this.sparkPositions[i * 3 + 2] = sp.z;

        const tailDt = 0.016;
        this.streakPositions[i * 6] = sp.x;
        this.streakPositions[i * 6 + 1] = sp.y;
        this.streakPositions[i * 6 + 2] = sp.z;
        this.streakPositions[i * 6 + 3] = sp.x - sp.vx * tailDt;
        this.streakPositions[i * 6 + 4] = sp.y - sp.vy * tailDt;
        this.streakPositions[i * 6 + 5] = sp.z - sp.vz * tailDt;

        const heat = 1 - sp.age / sp.maxAge;
        const [r, g, b] = sampleBlackbodyRamp(heat * 0.88, isPlasma);
        this.sparkColors[i * 3] = r;
        this.sparkColors[i * 3 + 1] = g;
        this.sparkColors[i * 3 + 2] = b;

        this.streakColors[i * 6] = r;
        this.streakColors[i * 6 + 1] = g;
        this.streakColors[i * 6 + 2] = b;
        this.streakColors[i * 6 + 3] = r * 0.45;
        this.streakColors[i * 6 + 4] = g * 0.35;
        this.streakColors[i * 6 + 5] = b * 0.25;
      }
      this.sparkPosAttr.needsUpdate = true;
      this.sparkColAttr.needsUpdate = true;
      this.streakPosAttr.needsUpdate = true;
      this.streakColAttr.needsUpdate = true;
      this.hadActiveSparks = anySparkAlive;
    }

    // 4. Gunsmoke sprites update
    for (let i = 0; i < MAX_SMOKE; i++) {
      const sm = this.smokeMeta[i];
      const sprite = this.smokeSprites[i];
      if (!sm.active) continue;

      sm.age += dt;
      if (sm.age >= sm.maxAge) {
        sm.active = false;
        sprite.visible = false;
        continue;
      }
      activeCount++;
      const p = sm.age / sm.maxAge;
      const drag = Math.exp(-2.1 * dt);
      sm.vx *= drag;
      sm.vy = sm.vy * drag + 0.18 * dt;
      sm.vz *= drag;
      sm.x += sm.vx * dt;
      sm.y += sm.vy * dt;
      sm.z += sm.vz * dt;

      sprite.position.set(sm.x, sm.y, sm.z);
      const scale = sm.baseScale * (1 + p * 3.2);
      sprite.scale.set(scale, scale, 1);
      const fade = Math.sin(Math.min(1, p * 4) * (Math.PI / 2)) * Math.pow(1 - p, 1.35);
      (sprite.material as THREE.SpriteMaterial).opacity =
        fade * Math.min(0.85, this.preset.vfx.smokeOpacity * 1.25 * this.overrides.smokeDensity);
    }

    // 5. Brass casings update (zero-allocation in-place stepper + Matrix4.compose)
    if (this.hadActiveCasings) {
      let anyCasingAlive = false;
      for (let i = 0; i < MAX_CASINGS; i++) {
        const c = this.casings[i];
        if (!c.active) continue;
        stepCasingInPlace(c, dt, -0.32);

        if (!c.active) {
          _pos.set(0, -999, 0);
          _scale.set(0, 0, 0);
          _quat.identity();
        } else {
          anyCasingAlive = true;
          activeCount++;
          _pos.set(c.x, c.y, c.z);
          _euler.set(c.rx, c.ry, c.rz);
          _quat.setFromEuler(_euler);
          const fadeScale = c.age > 2.4 ? Math.max(0, (c.maxAge - c.age) / 0.6) : 1;
          _scale.setScalar(fadeScale);
        }
        _mat4.compose(_pos, _quat, _scale);
        this.casingMesh.setMatrixAt(i, _mat4);
      }
      this.casingMesh.instanceMatrix.needsUpdate = true;
      this.hadActiveCasings = anyCasingAlive;
    }

    // 5b. Wood splinters update (in-place gravity + spin + bounce)
    if (this.hadActiveSplinters) {
      let anySplinterAlive = false;
      for (let i = 0; i < MAX_SPLINTERS; i++) {
        const sp = this.splinters[i];
        if (!sp.active) continue;
        sp.age += dt;
        if (sp.age >= sp.maxAge) {
          sp.active = false;
          _pos.set(0, -999, 0);
          _scale.set(0, 0, 0);
          _quat.identity();
        } else {
          anySplinterAlive = true;
          activeCount++;
          const drag = Math.exp(-1.9 * dt);
          sp.vx *= drag;
          sp.vy = sp.vy * drag - 9.81 * dt;
          sp.vz *= drag;
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.z += sp.vz * dt;
          sp.rx += sp.vrx * dt;
          sp.ry += sp.vry * dt;
          sp.rz += sp.vrz * dt;

          if (sp.y < -0.32) {
            sp.y = -0.32;
            sp.vy = Math.abs(sp.vy) * 0.28;
            sp.vx *= 0.65;
            sp.vz *= 0.65;
          }

          const fade = sp.age > sp.maxAge * 0.7
            ? Math.max(0, (sp.maxAge - sp.age) / (sp.maxAge * 0.3))
            : 1;
          _pos.set(sp.x, sp.y, sp.z);
          _euler.set(sp.rx, sp.ry, sp.rz);
          _quat.setFromEuler(_euler);
          _scale.set(sp.sx * fade, sp.sy * fade, sp.sz * fade);
        }
        _mat4.compose(_pos, _quat, _scale);
        this.splinterMesh.setMatrixAt(i, _mat4);
      }
      this.splinterMesh.instanceMatrix.needsUpdate = true;
      this.hadActiveSplinters = anySplinterAlive;
    }

    // 6. 3D Projectile Bullets + Parabolic Tracer Wakes (zero-GC in-place physics)
    if (this.hadActiveProjectiles) {
      let anyProjectileAlive = false;
      let targetHitTriggeredThisFrame = false;
      let floorHitTriggeredThisFrame = false;

      for (let i = 0; i < MAX_PROJECTILES; i++) {
        const b = this.projectiles[i];
        if (!b.active) continue;

        stepProjectileInPlace(b, _hitScratch, dt, TARGET_Z, -0.32);

        if (_hitScratch.hit === 'target') {
          this.spawnWoodImpact(
            _hitScratch.hitX,
            _hitScratch.hitY,
            TARGET_Z + 0.04,
            isPlasma ? 10 : 16,
            isPlasma
          );
          const isBullseye = Math.hypot(_hitScratch.hitX, _hitScratch.hitY - 0.03) <= 0.12;
          const firstAudioHit = !targetHitTriggeredThisFrame;
          targetHitTriggeredThisFrame = true;
          this.onTargetHit?.(_hitScratch.hitX, _hitScratch.hitY, isBullseye, firstAudioHit);
          _pos.set(0, -999, 0);
          _scale.set(0, 0, 0);
          _quat.identity();
          _mat4.compose(_pos, _quat, _scale);
          this.bulletMesh.setMatrixAt(i, _mat4);
          this.wakeMesh.setMatrixAt(i, _mat4);
        } else if (_hitScratch.hit === 'floor') {
          this.spawnRicochetSparks(_hitScratch.hitX, -0.31, _hitScratch.hitZ, b.vx, b.vz, 8);
          if (!floorHitTriggeredThisFrame) {
            floorHitTriggeredThisFrame = true;
            this.onFloorHit?.();
          }
          _pos.set(0, -999, 0);
          _scale.set(0, 0, 0);
          _quat.identity();
          _mat4.compose(_pos, _quat, _scale);
          this.bulletMesh.setMatrixAt(i, _mat4);
          this.wakeMesh.setMatrixAt(i, _mat4);
        } else if (!b.active) {
          _pos.set(0, -999, 0);
          _scale.set(0, 0, 0);
          _quat.identity();
          _mat4.compose(_pos, _quat, _scale);
          this.bulletMesh.setMatrixAt(i, _mat4);
          this.wakeMesh.setMatrixAt(i, _mat4);
        } else {
          anyProjectileAlive = true;
          activeCount++;
          const curSpeed = Math.hypot(b.vx, b.vy, b.vz) || 1;
          _velDir.set(b.vx / curSpeed, b.vy / curSpeed, b.vz / curSpeed);
          _pos.set(b.x, b.y, b.z);
          _quat.setFromUnitVectors(_forwardZ, _velDir);
          _spinQuat.setFromAxisAngle(_spinAxis, b.spin);

          // Shape-calibrated real-game projectile silhouette
          if (b.shape === 'buckshot') {
            _scale.set(b.scale * 0.85, b.scale * 0.85, b.scale * 0.34);
          } else if (b.shape === 'plasma_bolt') {
            _scale.set(b.scale * 0.95, b.scale * 0.95, b.scale * 1.45);
          } else {
            _scale.set(b.scale * 0.95, b.scale * 0.95, b.scale * 1.05);
          }
          _quat.multiply(_spinQuat);
          _mat4.compose(_pos, _quat, _scale);
          this.bulletMesh.setMatrixAt(i, _mat4);

          // Tapered parabolic wake scaled by velocity & preset wakeLength
          _quat.setFromUnitVectors(_forwardZ, _velDir);
          const speedRatio = Math.min(1.15, curSpeed / (b.baseSpeed || 1));
          const wakeScaleZ = (b.wakeLength / 0.85) * speedRatio * Math.min(1, b.age * 35 + 0.45);
          _scale.set(b.scale * 0.95, b.scale * 0.95, wakeScaleZ);
          _mat4.compose(_pos, _quat, _scale);
          this.wakeMesh.setMatrixAt(i, _mat4);
        }
      }
      this.bulletMesh.instanceMatrix.needsUpdate = true;
      this.wakeMesh.instanceMatrix.needsUpdate = true;
      this.hadActiveProjectiles = anyProjectileAlive;
    }

    this.activeParticleCount = activeCount;
    return { activeParticles: activeCount };
  }

  public getActiveParticleCount(): number {
    return this.activeParticleCount;
  }

  public dispose() {
    this.scene.remove(this.sparkPoints);
    this.scene.remove(this.streakLines);
    this.scene.remove(this.casingMesh);
    this.scene.remove(this.bulletMesh);
    this.scene.remove(this.wakeMesh);
    this.scene.remove(this.splinterMesh);
    this.scene.remove(this.impactRingMesh);
    this.smokeSprites.forEach((s) => this.scene.remove(s));
    this.rebuildSideJets();
    this.disposables.forEach((d) => d.dispose());
  }
}
