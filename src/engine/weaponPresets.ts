export type WeaponId =
  | 'assault_rifle'
  | 'tactical_shotgun'
  | 'suppressed_smg'
  | 'heavy_sniper'
  | 'plasma_carbine';

export type FireMode = 'semi' | 'burst' | 'auto';
export type SurfaceMaterial = 'concrete' | 'gravel' | 'metal';
export type AmbientTrackId =
  | 'none'
  | 'night_rain'
  | 'bunker_drone'
  | 'warzone_distant'
  | 'indoor_range'
  | 'forest_wind';
export type ProjectileShape = 'spire' | 'buckshot' | 'plasma_bolt';

export interface MuzzleVfxProfile {
  flashCoreColor: string;
  flashMidColor: string;
  flashOuterColor: string;
  sparkColor: string;
  smokeColor: string;
  flashDurationMs: number;
  flashScale: number;
  sideJetCount: number;
  sideJetAngleDeg: number;
  sparkCount: number;
  sparkSpeed: number;
  smokeCount: number;
  smokeOpacity: number;
  shockwaveScale: number;
  tracerSpeed: number;
  tracerColor: string;
  pelletCount: number;
  spreadRad: number;
  bulletScale: number;
  bulletColor: string;
  bulletDrag: number;
  wakeLength: number;
  projectileShape: ProjectileShape;
  ejectBrass: boolean;
}

export interface RecoilSpringProfile {
  kickZ: number;
  kickPitchRad: number;
  kickYawJitterRad: number;
  stiffness: number;
  damping: number;
  cameraTrauma: number;
  fovKickDeg: number;
}

export interface GunshotAudioProfile {
  punchFreqHz: number;
  punchDropHz: number;
  punchDecayS: number;
  bodyFreqHz: number;
  crackFreqHz: number;
  crackQ: number;
  blastDecayS: number;
  tailDecayS: number;
  tailFilterHz: number;
  tailMix: number;
  distortionDrive: number;
  suppressed: boolean;
  plasmaSweep: boolean;
  mechDelayS: number;
}

export interface WeaponPreset {
  id: WeaponId;
  name: string;
  caliber: string;
  category: string;
  rpm: number;
  defaultFireMode: FireMode;
  supportedModes: FireMode[];
  muzzleOffset: [number, number, number];
  ejectionPortOffset: [number, number, number];
  vfx: MuzzleVfxProfile;
  recoil: RecoilSpringProfile;
  audio: GunshotAudioProfile;
}

export interface VfxOverrides {
  flashIntensity: number; // 0.3 .. 2.0
  particleDensity: number; // 0.3 .. 2.0
  smokeDensity: number; // 0.0 .. 2.0
  timeScale: number; // 0.1 .. 1.0
  showShockwave: boolean;
  showTracers: boolean; // controls 3D projectile bullets + tracer wake
  showBrass: boolean;
}

export const DEFAULT_VFX_OVERRIDES: VfxOverrides = {
  flashIntensity: 1.15,
  particleDensity: 1.0,
  smokeDensity: 1.0,
  timeScale: 1.0,
  showShockwave: true,
  showTracers: true,
  showBrass: true,
};

export const WEAPON_PRESETS: Record<WeaponId, WeaponPreset> = {
  assault_rifle: {
    id: 'assault_rifle',
    name: 'MK-47 Tactical Carbine',
    caliber: '5.56x45mm NATO',
    category: 'Assault Rifle',
    rpm: 680,
    defaultFireMode: 'auto',
    supportedModes: ['semi', 'burst', 'auto'],
    muzzleOffset: [0, 0.045, -0.58],
    ejectionPortOffset: [0.032, 0.055, -0.04],
    vfx: {
      flashCoreColor: '#fff7e6',
      flashMidColor: '#ffaa2b',
      flashOuterColor: '#ff4800',
      sparkColor: '#ffcf66',
      smokeColor: '#8f96a3',
      flashDurationMs: 72,
      flashScale: 1.0,
      sideJetCount: 2,
      sideJetAngleDeg: 58,
      sparkCount: 42,
      sparkSpeed: 12.5,
      smokeCount: 16,
      smokeOpacity: 0.42,
      shockwaveScale: 0.75,
      tracerSpeed: 36,
      tracerColor: '#ffcf5c',
      pelletCount: 1,
      spreadRad: 0.011,
      bulletScale: 1.45,
      bulletColor: '#e59a45',
      bulletDrag: 0.22,
      wakeLength: 0.95,
      projectileShape: 'spire',
      ejectBrass: true,
    },
    recoil: {
      kickZ: 0.055,
      kickPitchRad: 0.068,
      kickYawJitterRad: 0.018,
      stiffness: 240,
      damping: 22,
      cameraTrauma: 0.28,
      fovKickDeg: 1.6,
    },
    audio: {
      punchFreqHz: 165,
      punchDropHz: 40,
      punchDecayS: 0.095,
      bodyFreqHz: 680,
      crackFreqHz: 3200,
      crackQ: 1.3,
      blastDecayS: 0.14,
      tailDecayS: 0.72,
      tailFilterHz: 1550,
      tailMix: 0.42,
      distortionDrive: 24,
      suppressed: false,
      plasmaSweep: false,
      mechDelayS: 0.036,
    },
  },
  tactical_shotgun: {
    id: 'tactical_shotgun',
    name: 'M12 Breacher Shotgun',
    caliber: '12-Gauge 00 Buck',
    category: 'Combat Shotgun',
    rpm: 150,
    defaultFireMode: 'semi',
    supportedModes: ['semi'],
    muzzleOffset: [0, 0.042, -0.62],
    ejectionPortOffset: [0.035, 0.048, -0.06],
    vfx: {
      flashCoreColor: '#ffffff',
      flashMidColor: '#ff961f',
      flashOuterColor: '#e83400',
      sparkColor: '#ffb74d',
      smokeColor: '#a0a6b0',
      flashDurationMs: 96,
      flashScale: 1.55,
      sideJetCount: 4,
      sideJetAngleDeg: 68,
      sparkCount: 74,
      sparkSpeed: 14.8,
      smokeCount: 24,
      smokeOpacity: 0.58,
      shockwaveScale: 1.25,
      tracerSpeed: 28,
      tracerColor: '#ffa83d',
      pelletCount: 8,
      spreadRad: 0.046,
      bulletScale: 1.15,
      bulletColor: '#cbd5e1',
      bulletDrag: 0.55,
      wakeLength: 0.54,
      projectileShape: 'buckshot',
      ejectBrass: true,
    },
    recoil: {
      kickZ: 0.115,
      kickPitchRad: 0.135,
      kickYawJitterRad: 0.025,
      stiffness: 185,
      damping: 18,
      cameraTrauma: 0.58,
      fovKickDeg: 3.4,
    },
    audio: {
      punchFreqHz: 120,
      punchDropHz: 28,
      punchDecayS: 0.16,
      bodyFreqHz: 420,
      crackFreqHz: 1900,
      crackQ: 1.0,
      blastDecayS: 0.26,
      tailDecayS: 1.05,
      tailFilterHz: 1150,
      tailMix: 0.52,
      distortionDrive: 36,
      suppressed: false,
      plasmaSweep: false,
      mechDelayS: 0.095,
    },
  },
  suppressed_smg: {
    id: 'suppressed_smg',
    name: 'Viper-9SD Submachine',
    caliber: '9x19mm Subsonic',
    category: 'Suppressed SMG',
    rpm: 860,
    defaultFireMode: 'auto',
    supportedModes: ['semi', 'burst', 'auto'],
    muzzleOffset: [0, 0.042, -0.60],
    ejectionPortOffset: [0.028, 0.052, -0.02],
    vfx: {
      flashCoreColor: '#ffe9b8',
      flashMidColor: '#ff9a3c',
      flashOuterColor: '#8c3b14',
      sparkColor: '#ffbf69',
      smokeColor: '#b5bac4',
      flashDurationMs: 42,
      flashScale: 0.44,
      sideJetCount: 0,
      sideJetAngleDeg: 25,
      sparkCount: 18,
      sparkSpeed: 7.4,
      smokeCount: 18,
      smokeOpacity: 0.46,
      shockwaveScale: 0.32,
      tracerSpeed: 26,
      tracerColor: '#ffe08a',
      pelletCount: 1,
      spreadRad: 0.015,
      bulletScale: 1.35,
      bulletColor: '#e09e4e',
      bulletDrag: 0.32,
      wakeLength: 0.62,
      projectileShape: 'spire',
      ejectBrass: true,
    },
    recoil: {
      kickZ: 0.028,
      kickPitchRad: 0.032,
      kickYawJitterRad: 0.015,
      stiffness: 290,
      damping: 25,
      cameraTrauma: 0.14,
      fovKickDeg: 0.8,
    },
    audio: {
      punchFreqHz: 225,
      punchDropHz: 72,
      punchDecayS: 0.045,
      bodyFreqHz: 940,
      crackFreqHz: 1850,
      crackQ: 2.1,
      blastDecayS: 0.055,
      tailDecayS: 0.24,
      tailFilterHz: 1450,
      tailMix: 0.16,
      distortionDrive: 8,
      suppressed: true,
      plasmaSweep: false,
      mechDelayS: 0.022,
    },
  },
  heavy_sniper: {
    id: 'heavy_sniper',
    name: 'AX-50 Anti-Materiel',
    caliber: '.50 BMG Match',
    category: 'Heavy Sniper',
    rpm: 65,
    defaultFireMode: 'semi',
    supportedModes: ['semi'],
    muzzleOffset: [0, 0.048, -0.76],
    ejectionPortOffset: [0.036, 0.058, -0.07],
    vfx: {
      flashCoreColor: '#ffffff',
      flashMidColor: '#ffb53d',
      flashOuterColor: '#ff3b00',
      sparkColor: '#ffe082',
      smokeColor: '#98a0ad',
      flashDurationMs: 112,
      flashScale: 1.85,
      sideJetCount: 4,
      sideJetAngleDeg: 78,
      sparkCount: 86,
      sparkSpeed: 18.5,
      smokeCount: 28,
      smokeOpacity: 0.62,
      shockwaveScale: 1.55,
      tracerSpeed: 48,
      tracerColor: '#ffea75',
      pelletCount: 1,
      spreadRad: 0.0025,
      bulletScale: 1.85,
      bulletColor: '#f0a848',
      bulletDrag: 0.12,
      wakeLength: 1.45,
      projectileShape: 'spire',
      ejectBrass: true,
    },
    recoil: {
      kickZ: 0.145,
      kickPitchRad: 0.16,
      kickYawJitterRad: 0.012,
      stiffness: 155,
      damping: 16,
      cameraTrauma: 0.72,
      fovKickDeg: 4.5,
    },
    audio: {
      punchFreqHz: 98,
      punchDropHz: 22,
      punchDecayS: 0.21,
      bodyFreqHz: 340,
      crackFreqHz: 3600,
      crackQ: 1.5,
      blastDecayS: 0.32,
      tailDecayS: 1.55,
      tailFilterHz: 1350,
      tailMix: 0.62,
      distortionDrive: 42,
      suppressed: false,
      plasmaSweep: false,
      mechDelayS: 0.15,
    },
  },
  plasma_carbine: {
    id: 'plasma_carbine',
    name: 'Helios X-9 Pulse Rail',
    caliber: '42kJ Directed Plasma',
    category: 'Energy Prototype',
    rpm: 460,
    defaultFireMode: 'burst',
    supportedModes: ['semi', 'burst', 'auto'],
    muzzleOffset: [0, 0.046, -0.60],
    ejectionPortOffset: [0.032, 0.056, -0.05],
    vfx: {
      flashCoreColor: '#f0fdff',
      flashMidColor: '#22d3ee',
      flashOuterColor: '#2563eb',
      sparkColor: '#67e8f9',
      smokeColor: '#64748b',
      flashDurationMs: 88,
      flashScale: 1.25,
      sideJetCount: 3,
      sideJetAngleDeg: 52,
      sparkCount: 54,
      sparkSpeed: 15.2,
      smokeCount: 10,
      smokeOpacity: 0.28,
      shockwaveScale: 1.05,
      tracerSpeed: 40,
      tracerColor: '#38bdf8',
      pelletCount: 1,
      spreadRad: 0.005,
      bulletScale: 1.65,
      bulletColor: '#7dd3fc',
      bulletDrag: 0.08,
      wakeLength: 1.25,
      projectileShape: 'plasma_bolt',
      ejectBrass: false,
    },
    recoil: {
      kickZ: 0.042,
      kickPitchRad: 0.045,
      kickYawJitterRad: 0.008,
      stiffness: 260,
      damping: 24,
      cameraTrauma: 0.22,
      fovKickDeg: 1.8,
    },
    audio: {
      punchFreqHz: 150,
      punchDropHz: 36,
      punchDecayS: 0.11,
      bodyFreqHz: 560,
      crackFreqHz: 4200,
      crackQ: 3.2,
      blastDecayS: 0.15,
      tailDecayS: 0.58,
      tailFilterHz: 2400,
      tailMix: 0.35,
      distortionDrive: 18,
      suppressed: false,
      plasmaSweep: true,
      mechDelayS: 0.048,
    },
  },
};

export const WEAPON_ORDER: WeaponId[] = [
  'assault_rifle',
  'tactical_shotgun',
  'suppressed_smg',
  'heavy_sniper',
  'plasma_carbine',
];

/**
 * Pure preset resolver applying or removing a tactical silencer/suppressor attachment.
 * Adjusts muzzle anchor length, suppresses flash/sparks/shockwave, boosts lingering baffle gas smoke,
 * dampens recoil slightly, and switches to suppressed acoustic parameters.
 */
export function resolveWeaponPreset(weaponId: WeaponId, silenced: boolean): WeaponPreset {
  const base = WEAPON_PRESETS[weaponId];
  if (silenced === base.audio.suppressed) {
    return base;
  }

  if (silenced) {
    const ext = weaponId === 'heavy_sniper' ? 0.21 : 0.18;
    const isPlasma = weaponId === 'plasma_carbine';
    return {
      ...base,
      muzzleOffset: [base.muzzleOffset[0], base.muzzleOffset[1], base.muzzleOffset[2] - ext],
      vfx: {
        ...base.vfx,
        flashCoreColor: isPlasma ? '#e0f7ff' : '#ffe9b8',
        flashMidColor: isPlasma ? '#38bdf8' : '#ff9a3c',
        flashOuterColor: isPlasma ? '#1e40af' : '#8c3b14',
        flashDurationMs: Math.round(base.vfx.flashDurationMs * 0.6),
        flashScale: Number((base.vfx.flashScale * 0.42).toFixed(2)),
        sideJetCount: 0,
        sparkCount: Math.max(10, Math.round(base.vfx.sparkCount * 0.38)),
        sparkSpeed: Number((base.vfx.sparkSpeed * 0.56).toFixed(2)),
        smokeCount: Math.round(base.vfx.smokeCount * 1.15),
        smokeOpacity: Number(Math.min(0.68, base.vfx.smokeOpacity * 1.18).toFixed(2)),
        shockwaveScale: Number((base.vfx.shockwaveScale * 0.36).toFixed(2)),
      },
      recoil: {
        ...base.recoil,
        kickZ: Number((base.recoil.kickZ * 0.85).toFixed(3)),
        kickPitchRad: Number((base.recoil.kickPitchRad * 0.78).toFixed(3)),
        cameraTrauma: Number((base.recoil.cameraTrauma * 0.68).toFixed(2)),
        fovKickDeg: Number((base.recoil.fovKickDeg * 0.75).toFixed(2)),
      },
      audio: {
        ...base.audio,
        punchFreqHz: Math.round(base.audio.punchFreqHz * 1.28),
        punchDropHz: Math.round(base.audio.punchDropHz * 1.45),
        punchDecayS: Number(Math.min(0.08, base.audio.punchDecayS * 0.48).toFixed(3)),
        bodyFreqHz: Math.round(base.audio.bodyFreqHz * 1.22),
        crackFreqHz: Math.round(Math.min(2200, base.audio.crackFreqHz * 0.68)),
        crackQ: 2.0,
        blastDecayS: Number(Math.min(0.08, base.audio.blastDecayS * 0.42).toFixed(3)),
        tailDecayS: Number(Math.min(0.42, base.audio.tailDecayS * 0.36).toFixed(2)),
        tailMix: Number(Math.min(0.22, base.audio.tailMix * 0.45).toFixed(2)),
        distortionDrive: Math.round(Math.min(12, base.audio.distortionDrive * 0.36)),
        suppressed: true,
        mechDelayS: Number(Math.max(0.018, base.audio.mechDelayS * 0.65).toFixed(3)),
      },
    };
  }

  // Unsuppressed configuration for SMG when silencer is detached
  return {
    ...base,
    muzzleOffset: [base.muzzleOffset[0], base.muzzleOffset[1], base.muzzleOffset[2] + 0.16],
    vfx: {
      ...base.vfx,
      flashCoreColor: '#fff7e6',
      flashMidColor: '#ffaa2b',
      flashOuterColor: '#ff4800',
      flashDurationMs: 64,
      flashScale: 0.88,
      sideJetCount: 2,
      sparkCount: 36,
      sparkSpeed: 11.5,
      shockwaveScale: 0.68,
    },
    recoil: {
      ...base.recoil,
      kickPitchRad: 0.046,
      cameraTrauma: 0.22,
    },
    audio: {
      ...base.audio,
      punchFreqHz: 185,
      punchDropHz: 52,
      punchDecayS: 0.085,
      bodyFreqHz: 780,
      crackFreqHz: 2950,
      crackQ: 1.3,
      blastDecayS: 0.12,
      tailDecayS: 0.56,
      tailMix: 0.36,
      distortionDrive: 20,
      suppressed: false,
      mechDelayS: 0.03,
    },
  };
}
