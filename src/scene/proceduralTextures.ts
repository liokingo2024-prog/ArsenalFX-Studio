import * as THREE from 'three';

export interface StudioTextures {
  gunmetalRoughness: THREE.CanvasTexture;
  polymerBump: THREE.CanvasTexture;
  floorAlbedo: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  woodTargetAlbedo: THREE.CanvasTexture;
  woodTargetBump: THREE.CanvasTexture;
  sparkSprite: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createStudioTextures(maxAnisotropy: number): StudioTextures {
  // 1. Brushed Gunmetal Roughness Map (Linear data map)
  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = 256;
  metalCanvas.height = 256;
  const mCtx = metalCanvas.getContext('2d')!;
  mCtx.fillStyle = '#888888';
  mCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const shade = 115 + Math.floor((Math.sin(y * 1.7) * 0.5 + 0.5) * 42);
    mCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    mCtx.fillRect(0, y, 256, 1);
  }
  const gunmetalRoughness = new THREE.CanvasTexture(metalCanvas);
  gunmetalRoughness.wrapS = THREE.RepeatWrapping;
  gunmetalRoughness.wrapT = THREE.RepeatWrapping;
  gunmetalRoughness.anisotropy = maxAnisotropy;

  // 2. Diamond Knurl Polymer Bump Map (Linear)
  const polyCanvas = document.createElement('canvas');
  polyCanvas.width = 128;
  polyCanvas.height = 128;
  const pCtx = polyCanvas.getContext('2d')!;
  pCtx.fillStyle = '#707070';
  pCtx.fillRect(0, 0, 128, 128);
  pCtx.strokeStyle = '#c8c8c8';
  pCtx.lineWidth = 2;
  for (let i = -128; i < 256; i += 10) {
    pCtx.beginPath();
    pCtx.moveTo(i, 0);
    pCtx.lineTo(i + 128, 128);
    pCtx.stroke();
    pCtx.beginPath();
    pCtx.moveTo(i + 128, 0);
    pCtx.lineTo(i, 128);
    pCtx.stroke();
  }
  const polymerBump = new THREE.CanvasTexture(polyCanvas);
  polymerBump.wrapS = THREE.RepeatWrapping;
  polymerBump.wrapT = THREE.RepeatWrapping;
  polymerBump.repeat.set(3, 3);
  polymerBump.anisotropy = maxAnisotropy;

  // 3. Tactical Range Concrete Floor Albedo (SRGBColorSpace)
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fCtx = floorCanvas.getContext('2d')!;
  fCtx.fillStyle = '#181c24';
  fCtx.fillRect(0, 0, 512, 512);

  // Subtle aggregate speckle
  for (let i = 0; i < 3200; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 512;
    const v = 20 + (i % 18);
    fCtx.fillStyle = `rgb(${v}, ${v + 3}, ${v + 7})`;
    fCtx.fillRect(x, y, 2, 2);
  }
  // Slab joints & calibrated range grid lines
  fCtx.strokeStyle = '#252b36';
  fCtx.lineWidth = 2;
  for (let g = 0; g <= 512; g += 128) {
    fCtx.beginPath();
    fCtx.moveTo(g, 0);
    fCtx.lineTo(g, 512);
    fCtx.stroke();
    fCtx.beginPath();
    fCtx.moveTo(0, g);
    fCtx.lineTo(512, g);
    fCtx.stroke();
  }
  fCtx.strokeStyle = 'rgba(245, 158, 11, 0.22)';
  fCtx.lineWidth = 2;
  fCtx.strokeRect(2, 2, 508, 508);

  const floorAlbedo = new THREE.CanvasTexture(floorCanvas);
  floorAlbedo.colorSpace = THREE.SRGBColorSpace;
  floorAlbedo.wrapS = THREE.RepeatWrapping;
  floorAlbedo.wrapT = THREE.RepeatWrapping;
  floorAlbedo.repeat.set(10, 10);
  floorAlbedo.anisotropy = maxAnisotropy;

  // 4. Floor Bump Map
  const floorBumpCanvas = document.createElement('canvas');
  floorBumpCanvas.width = 256;
  floorBumpCanvas.height = 256;
  const fbCtx = floorBumpCanvas.getContext('2d')!;
  fbCtx.fillStyle = '#808080';
  fbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const x = (i * 53) % 256;
    const y = (i * 97) % 256;
    const v = 108 + (i % 40);
    fbCtx.fillStyle = `rgb(${v},${v},${v})`;
    fbCtx.fillRect(x, y, 2, 2);
  }
  const floorBump = new THREE.CanvasTexture(floorBumpCanvas);
  floorBump.wrapS = THREE.RepeatWrapping;
  floorBump.wrapT = THREE.RepeatWrapping;
  floorBump.repeat.set(10, 10);
  floorBump.anisotropy = maxAnisotropy;

  // 5. Multi-Plank Timber Wood Target Albedo + Painted Bullseye Rings (SRGBColorSpace)
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 512;
  woodCanvas.height = 512;
  const wCtx = woodCanvas.getContext('2d')!;
  const plankBases: [number, number, number][] = [
    [186, 138, 88],
    [172, 124, 77],
    [194, 146, 95],
    [166, 118, 72],
  ];
  const plankW = 128;
  for (let p = 0; p < 4; p++) {
    const [br, bg, bb] = plankBases[p];
    const x0 = p * plankW;
    wCtx.fillStyle = `rgb(${br},${bg},${bb})`;
    wCtx.fillRect(x0, 0, plankW, 512);

    // Organic vertical grain rings & wood fibers per plank
    for (let gx = 0; gx < plankW; gx += 2) {
      const wave =
        Math.sin((gx + p * 29) * 0.24) * 14 +
        Math.sin((gx * 0.53 + p * 11)) * 6;
      const shade = Math.round(wave);
      wCtx.fillStyle = `rgba(${shade > 0 ? 230 : 70}, ${shade > 0 ? 185 : 42}, ${
        shade > 0 ? 125 : 22
      }, ${Math.min(0.24, Math.abs(shade) * 0.012)})`;
      wCtx.fillRect(x0 + gx, 0, 2, 512);
    }

    // Subtle horizontal grain chatter & plank seam
    for (let y = 0; y < 512; y += 3) {
      const streak = ((y * 37 + p * 91) % 19) - 9;
      wCtx.fillStyle =
        streak > 0 ? 'rgba(255,228,185,0.06)' : 'rgba(55,30,12,0.08)';
      wCtx.fillRect(x0, y, plankW, 1);
    }

    if (p > 0) {
      wCtx.fillStyle = 'rgba(42, 24, 10, 0.72)';
      wCtx.fillRect(x0 - 2, 0, 4, 512);
      wCtx.fillStyle = 'rgba(232, 195, 145, 0.28)';
      wCtx.fillRect(x0 + 2, 0, 2, 512);
    }
  }

  // Natural wood knots
  const knots = [
    [82, 130, 11, 20],
    [336, 392, 13, 24],
    [454, 118, 9, 17],
  ];
  for (const [kx, ky, rx, ry] of knots) {
    const grad = wCtx.createRadialGradient(kx, ky, 1, kx, ky, ry);
    grad.addColorStop(0, 'rgba(62, 34, 14, 0.82)');
    grad.addColorStop(0.55, 'rgba(98, 58, 28, 0.55)');
    grad.addColorStop(1, 'rgba(130, 84, 44, 0)');
    wCtx.save();
    wCtx.translate(kx, ky);
    wCtx.scale(rx / ry, 1);
    wCtx.fillStyle = grad;
    wCtx.beginPath();
    wCtx.arc(0, 0, ry, 0, Math.PI * 2);
    wCtx.fill();
    wCtx.restore();
  }

  // Weathered painted range target concentric bullseye centered on plank face (256, 256)
  const drawPaintedRing = (
    radius: number,
    color: string,
    lineWidth = 0
  ) => {
    wCtx.beginPath();
    wCtx.arc(256, 256, radius, 0, Math.PI * 2);
    if (lineWidth > 0) {
      wCtx.strokeStyle = color;
      wCtx.lineWidth = lineWidth;
      wCtx.stroke();
    } else {
      wCtx.fillStyle = color;
      wCtx.fill();
    }
  };
  drawPaintedRing(186, 'rgba(24, 24, 27, 0.78)', 5);
  drawPaintedRing(142, 'rgba(245, 240, 226, 0.74)');
  drawPaintedRing(142, 'rgba(28, 25, 23, 0.78)', 4);
  drawPaintedRing(96, 'rgba(185, 28, 28, 0.88)');
  drawPaintedRing(96, 'rgba(24, 24, 27, 0.78)', 3);
  drawPaintedRing(54, 'rgba(245, 240, 226, 0.88)');
  drawPaintedRing(24, 'rgba(20, 20, 22, 0.92)');

  // Re-overlay subtle plank seams & wood fibers over paint so paint feels soaked into real timber
  for (let p = 1; p < 4; p++) {
    wCtx.fillStyle = 'rgba(42, 24, 10, 0.45)';
    wCtx.fillRect(p * plankW - 1.5, 0, 3, 512);
  }
  wCtx.strokeStyle = 'rgba(56, 32, 14, 0.55)';
  wCtx.lineWidth = 8;
  wCtx.strokeRect(4, 4, 504, 504);

  const woodTargetAlbedo = new THREE.CanvasTexture(woodCanvas);
  woodTargetAlbedo.colorSpace = THREE.SRGBColorSpace;
  woodTargetAlbedo.anisotropy = maxAnisotropy;

  // 6. Wood Target Grain & Plank Seam Bump Map
  const woodBumpCanvas = document.createElement('canvas');
  woodBumpCanvas.width = 256;
  woodBumpCanvas.height = 256;
  const wbCtx = woodBumpCanvas.getContext('2d')!;
  wbCtx.fillStyle = '#808080';
  wbCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 2) {
    const v = 112 + Math.round(Math.sin(x * 0.48) * 24 + Math.cos(x * 1.1) * 10);
    wbCtx.fillStyle = `rgb(${v},${v},${v})`;
    wbCtx.fillRect(x, 0, 2, 256);
  }
  for (let p = 1; p < 4; p++) {
    wbCtx.fillStyle = '#262626';
    wbCtx.fillRect(p * 64 - 1, 0, 2, 256);
  }
  const woodTargetBump = new THREE.CanvasTexture(woodBumpCanvas);
  woodTargetBump.anisotropy = maxAnisotropy;

  // 7. Soft Radial Spark / Ember Sprite
  const sparkCanvas = document.createElement('canvas');
  sparkCanvas.width = 64;
  sparkCanvas.height = 64;
  const sCtx = sparkCanvas.getContext('2d')!;
  const sGrad = sCtx.createRadialGradient(32, 32, 1, 32, 32, 30);
  sGrad.addColorStop(0, 'rgba(255,255,255,1)');
  sGrad.addColorStop(0.25, 'rgba(255,245,220,0.9)');
  sGrad.addColorStop(0.6, 'rgba(255,180,80,0.35)');
  sGrad.addColorStop(1, 'rgba(0,0,0,0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 64, 64);
  const sparkSprite = new THREE.CanvasTexture(sparkCanvas);
  sparkSprite.colorSpace = THREE.SRGBColorSpace;

  // 8. Soft Billowing Gunsmoke Sprite
  const smokeCanvas = document.createElement('canvas');
  smokeCanvas.width = 128;
  smokeCanvas.height = 128;
  const smCtx = smokeCanvas.getContext('2d')!;
  const lobes = [
    [64, 64, 54, 0.34],
    [48, 56, 36, 0.24],
    [80, 58, 34, 0.22],
    [60, 80, 38, 0.22],
  ];
  for (const [cx, cy, r, alpha] of lobes) {
    const grad = smCtx.createRadialGradient(cx, cy, 2, cx, cy, r);
    grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
    grad.addColorStop(0.55, `rgba(220,226,235,${alpha * 0.45})`);
    grad.addColorStop(1, 'rgba(200,210,220,0)');
    smCtx.fillStyle = grad;
    smCtx.beginPath();
    smCtx.arc(cx, cy, r, 0, Math.PI * 2);
    smCtx.fill();
  }
  const smokeSprite = new THREE.CanvasTexture(smokeCanvas);
  smokeSprite.colorSpace = THREE.SRGBColorSpace;

  // 9. Soft Contact Shadow Disc Texture
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shCtx = shadowCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  shGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  shGrad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  shGrad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  return {
    gunmetalRoughness,
    polymerBump,
    floorAlbedo,
    floorBump,
    woodTargetAlbedo,
    woodTargetBump,
    sparkSprite,
    smokeSprite,
    contactShadow,
    dispose: () => {
      gunmetalRoughness.dispose();
      polymerBump.dispose();
      floorAlbedo.dispose();
      floorBump.dispose();
      woodTargetAlbedo.dispose();
      woodTargetBump.dispose();
      sparkSprite.dispose();
      smokeSprite.dispose();
      contactShadow.dispose();
    },
  };
}
