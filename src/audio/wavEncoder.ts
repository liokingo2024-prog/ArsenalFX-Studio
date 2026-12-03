import type {
  AmbientTrackId,
  GunshotAudioProfile,
  SurfaceMaterial,
  WeaponId,
} from '../engine/weaponPresets';

export const SAMPLE_RATE = 44100;

/**
 * Deterministic xorshift32 PRNG for reproducible procedural noise synthesis.
 */
function createRng(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 0xffffffff) * 2 - 1;
  };
}

function softClip(x: number, drive = 1): number {
  return Math.tanh(x * drive);
}

/**
 * Simple 2-pole resonant biquad bandpass helper for caliber body formants.
 */
function createBandpass(centerHz: number, q: number, sampleRate: number) {
  const omega = (2 * Math.PI * Math.min(centerHz, sampleRate * 0.42)) / sampleRate;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const alpha = sinW / (2 * Math.max(0.4, q));
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * cosW) / a0;
  const a2 = (1 - alpha) / a0;

  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;

  return (x: number) => {
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

/**
 * Encodes floating-point mono or stereo [-1, 1] samples into a standard RIFF PCM 16-bit WAV Uint8Array.
 */
export function encodeWavPCM16(
  channels: Float32Array[],
  sampleRate = SAMPLE_RATE
): Uint8Array {
  const numChannels = channels.length;
  if (numChannels === 0) {
    throw new Error('At least one audio channel is required');
  }
  const numSamples = channels[0].length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF header
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');

  // fmt chunk
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);

  // data chunk
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      const int16 = sample < 0 ? Math.round(sample * 32768) : Math.round(sample * 32767);
      view.setInt16(offset, int16, true);
      offset += 2;
    }
  }

  return new Uint8Array(buffer);
}

/**
 * Generates an organic, multi-layered AAA gunshot stereo buffer:
 *  - Asymmetric N-wave acoustic shock front (0..3.5ms)
 *  - Sub-bass chest concussion with 2nd harmonic warmth
 *  - Dual-pole biquad caliber body bark & supersonic crack
 *  - Metallic bolt-carrier cycle click
 *  - True 6-tap Schroeder firing-range reflection & air-absorption tail
 */
export function synthesizeGunshotPcm(
  profile: GunshotAudioProfile,
  sampleRate = SAMPLE_RATE,
  seed = 104729
): [Float32Array, Float32Array] {
  const durationS = Math.max(0.6, profile.tailDecayS + 0.4);
  const length = Math.floor(sampleRate * durationS);
  const dryL = new Float32Array(length);
  const dryR = new Float32Array(length);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = createRng(seed);

  let phase = 0;
  let plasmaPhase = 0;
  let blastLpL = 0;
  let blastLpR = 0;

  const bodyFilterL = createBandpass(profile.bodyFreqHz, 1.35, sampleRate);
  const bodyFilterR = createBandpass(profile.bodyFreqHz * 1.03, 1.35, sampleRate);
  const crackFilterL = createBandpass(profile.crackFreqHz, profile.crackQ, sampleRate);
  const crackFilterR = createBandpass(profile.crackFreqHz * 0.97, profile.crackQ, sampleRate);

  const drive = 1 + profile.distortionDrive * 0.055;

  // Stage 1: Synthesize dry ballistic transient & mechanical cycle
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const nL = rng();
    const nR = rng();

    // A. Acoustic N-wave shock spike (first ~3.5ms)
    let nWave = 0;
    if (!profile.suppressed && t < 0.004) {
      const u = t / 0.0011;
      nWave = u < 1 ? u * 0.95 : (1 - (u - 1) * 0.65) * Math.exp(-(t - 0.0011) * 950);
    }

    // B. Tight Sub-Bass Chest Punch
    const freq =
      profile.punchDropHz +
      (profile.punchFreqHz - profile.punchDropHz) * Math.exp(-t * 52);
    phase += (2 * Math.PI * freq) / sampleRate;
    const punchEnv = Math.exp(-t / Math.max(0.015, profile.punchDecayS * 0.52));
    const punch =
      (Math.sin(phase) * 0.85 + Math.sin(phase * 2) * 0.18) *
      punchEnv *
      (profile.suppressed ? 0.38 : 0.88);

    // C. Resonant Caliber Body Bark (biquad bandpass)
    const bodyEnv = Math.exp(-t / Math.max(0.018, profile.blastDecayS * 0.36));
    const bodyL = bodyFilterL(nL) * bodyEnv * (profile.suppressed ? 0.55 : 1.35);
    const bodyR = bodyFilterR(nR) * bodyEnv * (profile.suppressed ? 0.55 : 1.35);

    // D. Supersonic Crack / Muzzle Whip
    const crackEnv = Math.exp(-t / (profile.suppressed ? 0.009 : 0.016));
    const crackL = crackFilterL(nL) * crackEnv * (profile.suppressed ? 0.35 : 1.45);
    const crackR = crackFilterR(nR) * crackEnv * (profile.suppressed ? 0.35 : 1.45);

    // E. Expanding Gas Blast / Suppressed Baffle Jet (time-varying lowpass noise)
    const blastEnv = Math.exp(-t / Math.max(0.02, profile.blastDecayS * 0.44));
    const cutoff = profile.suppressed
      ? 360 + 2100 * Math.exp(-t * 54)
      : 360 + 5400 * Math.exp(-t * 24);
    const lpAlpha = Math.min(0.92, (2 * Math.PI * cutoff) / sampleRate);
    blastLpL += lpAlpha * (nL - blastLpL);
    blastLpR += lpAlpha * (nR - blastLpR);
    const blastScale = profile.suppressed ? 0.48 : 0.72;
    const baffleHiss = profile.suppressed
      ? (nL - blastLpL) * Math.exp(-t * 42) * 0.36
      : 0;

    // F. Optional Plasma Rail FM Pulse
    let plasma = 0;
    if (profile.plasmaSweep) {
      const pFreq = 210 + 1950 * Math.exp(-t * 28);
      plasmaPhase += (2 * Math.PI * pFreq) / sampleRate;
      const mod = Math.sin(plasmaPhase * 2.15) * 2.1 * Math.exp(-t * 16);
      plasma = Math.sin(plasmaPhase + mod) * Math.exp(-t * 11) * (profile.suppressed ? 0.35 : 0.62);
    }

    // G. Mechanical Bolt / Carrier Snap (audibly crisp after ignition)
    let mech = 0;
    const dtMech = t - profile.mechDelayS;
    if (dtMech >= 0 && dtMech < 0.042) {
      const mEnv = Math.exp(-dtMech * 125);
      mech =
        (Math.sin(2 * Math.PI * 1840 * dtMech) * 0.42 +
          Math.sin(2 * Math.PI * 3360 * dtMech) * 0.32 +
          nL * 0.25) *
        mEnv *
        (profile.suppressed ? 0.62 : 0.32);
    }

    dryL[i] =
      softClip(nWave * 0.65 + punch + bodyL + crackL + blastLpL * blastEnv * blastScale + baffleHiss + plasma, drive) *
        0.74 +
      mech;
    dryR[i] =
      softClip(nWave * 0.65 + punch + bodyR + crackR + blastLpR * blastEnv * blastScale + baffleHiss + plasma, drive) *
        0.74 +
      mech;
  }

  // Stage 2: 6-Tap Schroeder Range Acoustics (comb + air-absorption filtering)
  const tapTimesS = [0.019, 0.037, 0.061, 0.097, 0.149, 0.211];
  const tapGains = [0.34, 0.27, 0.21, 0.16, 0.11, 0.075];
  const tapSamples = tapTimesS.map((s) => Math.floor(s * sampleRate));

  const feedbackS = Math.floor(0.113 * sampleRate);
  const tailBufferL = new Float32Array(length);
  const tailBufferR = new Float32Array(length);
  const feedbackGain = Math.min(0.58, 0.22 + profile.tailDecayS * 0.24);
  const tailAirAlpha = Math.min(0.75, (2 * Math.PI * profile.tailFilterHz) / sampleRate);

  let airLpL = 0;
  let airLpR = 0;

  for (let i = 0; i < length; i++) {
    let refL = 0;
    let refR = 0;
    for (let tIdx = 0; tIdx < tapSamples.length; tIdx++) {
      const delay = tapSamples[tIdx];
      if (i >= delay) {
        const g = tapGains[tIdx];
        if (tIdx % 2 === 0) {
          refL += dryL[i - delay] * g;
          refR += dryR[i - delay] * g * 0.85;
        } else {
          refL += dryR[i - delay] * g * 0.85;
          refR += dryL[i - delay] * g;
        }
      }
    }

    if (i >= feedbackS) {
      refL += tailBufferR[i - feedbackS] * feedbackGain;
      refR += tailBufferL[i - feedbackS] * feedbackGain;
    }

    // Air absorption damping on reflections
    airLpL += tailAirAlpha * (refL - airLpL);
    airLpR += tailAirAlpha * (refR - airLpR);
    tailBufferL[i] = airLpL;
    tailBufferR[i] = airLpR;

    const fadeWindow = Math.min(1, (length - i) / (sampleRate * 0.06));
    const mixL = (dryL[i] + airLpL * profile.tailMix) * fadeWindow;
    const mixR = (dryR[i] + airLpR * profile.tailMix) * fadeWindow;

    left[i] = Math.max(-0.98, Math.min(0.98, softClip(mixL, 1.05)));
    right[i] = Math.max(-0.98, Math.min(0.98, softClip(mixR, 1.05)));
  }

  return [left, right];
}

/**
 * Generates an authentic solid wood target plank impact thud, grain crack, and splinter rattle.
 */
export function synthesizeTargetPingPcm(
  sampleRate = SAMPLE_RATE,
  seed = 9011
): [Float32Array, Float32Array] {
  const durationS = 0.42;
  const length = Math.floor(sampleRate * durationS);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = createRng(seed);

  const crackBp = createBandpass(1850, 1.1, sampleRate);
  const grainBp = createBandpass(620, 1.4, sampleRate);
  const pitchVar = 0.92 + (seed % 7) * 0.025;
  let thudPhase = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const n = rng();

    // 1. Sharp dry wood-grain split transient (0..18ms)
    const crack = crackBp(n) * Math.exp(-t * 175) * 1.45;
    const grainSnap = grainBp(n) * Math.exp(-t * 85) * 0.95;

    // 2. Dense hollow timber board thud (fast downward drop, decays cleanly in ~55ms)
    const thudFreq = (82 + 125 * Math.exp(-t * 68)) * pitchVar;
    thudPhase += (2 * Math.PI * thudFreq) / sampleRate;
    const thud =
      (Math.sin(thudPhase) * 0.72 + Math.sin(thudPhase * 1.58) * 0.24) *
      Math.exp(-t * 42);

    // 3. Secondary wood frame knock & flying splinter micro-cracks (18..140ms)
    let frameRattle = 0;
    const dtFrame = t - 0.022;
    if (dtFrame >= 0 && dtFrame < 0.14) {
      frameRattle =
        (Math.sin(2 * Math.PI * 235 * pitchVar * dtFrame) * 0.22 +
          grainBp(n) * 0.55) *
        Math.exp(-dtFrame * 34) *
        0.55;
    }

    const fade = Math.min(1, (length - i) / (sampleRate * 0.03));
    const mixed = softClip(crack + grainSnap + thud * 0.85 + frameRattle, 1.25) * fade * 0.84;
    left[i] = Math.max(-0.95, Math.min(0.95, mixed * 0.96));
    right[i] = Math.max(-0.95, Math.min(0.95, mixed));
  }

  return [left, right];
}

export const synthesizeWoodTargetImpactPcm = synthesizeTargetPingPcm;

/**
 * Generates a bullet concrete/floor impact crack followed by a Doppler tumble ricochet whiz.
 */
export function synthesizeRicochetPcm(
  sampleRate = SAMPLE_RATE,
  seed = 4127
): [Float32Array, Float32Array] {
  const durationS = 0.36;
  const length = Math.floor(sampleRate * durationS);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = createRng(seed);

  const pitchBase = 1750 + ((seed % 11) - 5) * 95;
  const tumbleHz = 36 + (seed % 17);
  const panShift = ((seed % 7) - 3) * 0.12;
  let whizPhase = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const n = rng();

    // Concrete chip / sparks burst (0..38ms)
    const impactEnv = Math.exp(-t * 145);
    const chip = n * impactEnv * 0.58 + Math.sin(2 * Math.PI * 380 * t) * Math.exp(-t * 95) * 0.25;

    // Supersonic tumble Doppler sweep
    const whizEnv = t > 0.008 ? Math.sin(Math.min(1, (t - 0.008) / 0.02) * (Math.PI / 2)) * Math.exp(-(t - 0.008) * 14.5) : 0;
    const instFreq = pitchBase * (0.48 + 0.68 * Math.exp(-t * 7.5));
    whizPhase += (2 * Math.PI * instFreq) / sampleRate;
    const tumbleMod = 0.65 + 0.35 * Math.sin(2 * Math.PI * tumbleHz * t);
    const whiz =
      (Math.sin(whizPhase) * 0.52 + Math.sin(whizPhase * 1.97) * 0.22) *
      whizEnv *
      tumbleMod;

    const pan = Math.max(0.15, Math.min(0.85, 0.5 + panShift + (t / durationS - 0.5) * 0.35));
    const fade = Math.min(1, (length - i) / (sampleRate * 0.025));
    const sample = (chip + whiz * 0.78) * fade * 0.82;
    left[i] = Math.max(-0.95, Math.min(0.95, sample * (1 - pan * 0.45)));
    right[i] = Math.max(-0.95, Math.min(0.95, sample * (0.55 + pan * 0.45)));
  }

  return [left, right];
}

/**
 * Generates authentic dry mechanical gun-handling reload foley using shaped broadband transients,
 * damped polymer/steel receiver body knocks, and rail friction slides (zero tonal sine beeps).
 */
export function synthesizeWeaponHandlingPcm(
  weaponId: WeaponId,
  sampleRate = SAMPLE_RATE,
  seed = 5501
): [Float32Array, Float32Array] {
  const durationS =
    weaponId === 'heavy_sniper'
      ? 1.42
      : weaponId === 'tactical_shotgun'
      ? 1.34
      : 1.18;
  const length = Math.floor(sampleRate * durationS);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = createRng(seed);

  const isPlasma = weaponId === 'plasma_carbine';
  const isShotgun = weaponId === 'tactical_shotgun';
  const isSniper = weaponId === 'heavy_sniper';
  const isSmg = weaponId === 'suppressed_smg';
  const pitchVar = 0.96 + ((seed % 7) * 0.014);
  const massScale = isSniper ? 0.78 : isSmg ? 1.14 : 1.0;

  // Dedicated acoustic formants: dry receiver knock, steel latch click, high snap, rail scrape
  const thumpBp = createBandpass(145 * massScale * pitchVar, 1.15, sampleRate);
  const clackLoBp = createBandpass(980 * massScale * pitchVar, 1.35, sampleRate);
  const clickMidBp = createBandpass(2150 * massScale * pitchVar, 1.65, sampleRate);
  const snapHiBp = createBandpass(4300 * massScale * pitchVar, 1.8, sampleRate);
  const railSlideBp = createBandpass(isSniper ? 1350 : 1750, 1.1, sampleRate);

  let plasmaPhase = 0;
  let ventLp = 0;

  const dryClick = (
    dt: number,
    fThump: number,
    thumpAmt: number,
    midAmt: number,
    hiAmt: number,
    decay = 165,
    thumpOut: number,
    midOut: number,
    hiOut: number,
    loOut: number
  ) => {
    if (dt < 0 || dt > 0.09) return 0;
    const fast = Math.exp(-dt * decay);
    const snap = Math.exp(-dt * (decay * 1.9));
    const body = Math.sin(2 * Math.PI * fThump * Math.exp(-dt * 28) * dt) * Math.exp(-dt * 95);
    return (
      body * thumpAmt +
      thumpOut * Math.exp(-dt * 75) * thumpAmt * 0.8 +
      loOut * fast * midAmt * 0.75 +
      midOut * fast * midAmt +
      hiOut * snap * hiAmt
    );
  };

  const slideWindow = (t: number, start: number, dur: number, railOut: number, gain: number) => {
    const dt = t - start;
    if (dt < 0 || dt > dur) return 0;
    const u = dt / dur;
    const bell = Math.sin(u * Math.PI);
    const grit = 0.78 + 0.22 * Math.sin(u * Math.PI * 5.0);
    return railOut * bell * grit * gain;
  };

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const n = rng();

    // Pre-filter continuous noise stream so impulses excite realistic resonant hardware filters
    const thumpOut = thumpBp(n);
    const loOut = clackLoBp(n);
    const midOut = clickMidBp(n);
    const hiOut = snapHiBp(n);
    const railOut = railSlideBp(n);
    let sum = 0;

    if (isPlasma) {
      // Stage 1: Mechanical cell latch click + smooth pressurized vent hiss (0.04s..0.30s)
      sum += dryClick(t - 0.04, 150, 0.25, 1.35, 1.1, 190, thumpOut, midOut, hiOut, loOut);
      if (t >= 0.07 && t < 0.31) {
        const dt = t - 0.07;
        ventLp += 0.14 * (n - ventLp);
        const hissEnv = Math.sin(Math.min(1, dt / 0.025) * (Math.PI / 2)) * Math.exp(-dt * 9.5);
        sum += (railOut * 0.45 + ventLp * 0.35) * hissEnv;
      }

      // Stage 2: Thermal core cell seat + magnetic lock clamp (0.43s..0.58s)
      sum += slideWindow(t, 0.42, 0.12, railOut, 0.45);
      sum += dryClick(t - 0.54, 108, 0.68, 1.15, 0.85, 130, thumpOut, midOut, hiOut, loOut);

      // Stage 3: Smooth servo lock & quiet warm capacitor prime (0.68s..1.08s)
      sum += slideWindow(t, 0.68, 0.22, railOut, 0.35);
      if (t >= 0.70 && t < 1.12) {
        const dt = t - 0.70;
        const env = Math.sin(Math.min(1, dt / 0.08) * (Math.PI / 2)) * Math.exp(-dt * 5.2);
        const freq = 180 + (1 - Math.exp(-dt * 4.2)) * 520;
        plasmaPhase += (2 * Math.PI * freq) / sampleRate;
        sum += (Math.sin(plasmaPhase) * 0.18 + Math.sin(plasmaPhase * 2) * 0.06) * env;
      }
      sum += dryClick(t - 0.98, 135, 0.32, 1.1, 0.95, 175, thumpOut, midOut, hiOut, loOut);
    } else if (isShotgun) {
      // Stage 1: Two tactile 12-gauge shell tube loads (0.09s & 0.36s): rim tap -> spring zip -> detent click
      const shells = [0.09, 0.36];
      for (let sIdx = 0; sIdx < shells.length; sIdx++) {
        const t0 = shells[sIdx];
        sum += dryClick(t - t0, 185, 0.32, 1.25, 1.05, 185, thumpOut, midOut, hiOut, loOut);
        sum += slideWindow(t, t0 + 0.025, 0.085, railOut, 0.58);
        sum += dryClick(t - (t0 + 0.105), 220, 0.22, 1.45, 1.3, 220, thumpOut, midOut, hiOut, loOut);
      }

      // Stage 2: Pump-action forend CHICK (0.72s) -> CHACK (0.94s)
      sum += slideWindow(t, 0.71, 0.14, railOut, 0.92);
      sum += dryClick(t - 0.73, 165, 0.38, 1.55, 1.25, 150, thumpOut, midOut, hiOut, loOut);
      sum += dryClick(t - 0.84, 190, 0.32, 1.35, 1.05, 175, thumpOut, midOut, hiOut, loOut);

      sum += slideWindow(t, 0.91, 0.12, railOut, 0.85);
      sum += dryClick(t - 0.95, 132, 0.72, 1.85, 1.45, 125, thumpOut, midOut, hiOut, loOut);
      sum += dryClick(t - 0.975, 160, 0.34, 1.15, 0.9, 170, thumpOut, midOut, hiOut, loOut);
    } else if (isSniper) {
      // Stage 1: Steel mag release latch + heavy steel box magazine slide out (0.05s..0.30s)
      sum += dryClick(t - 0.05, 145, 0.34, 1.45, 1.1, 180, thumpOut, midOut, hiOut, loOut);
      sum += slideWindow(t, 0.10, 0.18, railOut, 0.62);

      // Stage 2: Heavy steel box mag insertion & solid bottom-metal lockup (0.45s..0.64s)
      sum += slideWindow(t, 0.45, 0.13, railOut, 0.65);
      sum += dryClick(t - 0.59, 98, 0.78, 1.55, 1.15, 125, thumpOut, midOut, hiOut, loOut);
      sum += dryClick(t - 0.625, 130, 0.35, 1.25, 1.05, 170, thumpOut, midOut, hiOut, loOut);

      // Stage 3: 4-stroke steel bolt-action cycle (unlock -> pull -> push -> lock down)
      sum += dryClick(t - 0.78, 155, 0.32, 1.6, 1.35, 195, thumpOut, midOut, hiOut, loOut);
      sum += slideWindow(t, 0.83, 0.14, railOut, 0.72);
      sum += dryClick(t - 0.96, 140, 0.36, 1.4, 1.1, 165, thumpOut, midOut, hiOut, loOut);
      sum += slideWindow(t, 1.05, 0.13, railOut, 0.68);
      sum += dryClick(t - 1.19, 118, 0.65, 1.75, 1.3, 135, thumpOut, midOut, hiOut, loOut);
    } else {
      // Assault Rifle & SMG: crisp dry mag-catch release, mag slide, palm seat, & bolt-release slam
      // Stage 1: Mag catch press & empty magazine slide out (0.04s..0.26s)
      sum += dryClick(t - 0.04, 175, 0.26, 1.35, 1.15, 210, thumpOut, midOut, hiOut, loOut);
      sum += slideWindow(t, 0.08, 0.18, railOut, 0.56);

      // Stage 2: Fresh mag guide & firm magwell palm seat + steel catch snap (0.40s..0.59s)
      sum += slideWindow(t, 0.40, 0.12, railOut, 0.58);
      sum += dryClick(t - 0.53, 122, 0.72, 1.48, 1.12, 135, thumpOut, midOut, hiOut, loOut);
      sum += dryClick(t - 0.565, 165, 0.28, 1.25, 1.18, 215, thumpOut, midOut, hiOut, loOut);

      // Stage 3: Charging handle pull back & spring-loaded bolt carrier release SLAM (0.75s..1.02s)
      sum += slideWindow(t, 0.75, 0.13, railOut, 0.74);
      sum += dryClick(t - 0.86, 175, 0.32, 1.45, 1.22, 185, thumpOut, midOut, hiOut, loOut);
      sum += dryClick(t - 0.94, 148, 0.62, 1.92, 1.55, 145, thumpOut, midOut, hiOut, loOut);
      sum += dryClick(t - 0.968, 190, 0.24, 1.05, 0.9, 200, thumpOut, midOut, hiOut, loOut);
    }

    const fade = Math.min(1, (length - i) / (sampleRate * 0.03));
    const out = Math.max(-0.95, Math.min(0.95, softClip(sum * 0.92, 1.18) * fade * 0.88));
    left[i] = out * 0.96;
    right[i] = out;
  }

  return [left, right];
}

/**
 * Generates mechanical recoil spring + bolt lock + spent brass casing clink foley.
 */
export function synthesizeRecoilMechPcm(
  ejectBrass = true,
  sampleRate = SAMPLE_RATE,
  seed = 7731
): [Float32Array, Float32Array] {
  const durationS = ejectBrass ? 0.65 : 0.28;
  const length = Math.floor(sampleRate * durationS);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = createRng(seed);

  const pitchShift = 0.94 + (seed % 13) * 0.01;
  const bounces = ejectBrass ? [0.22 + (seed % 5) * 0.012, 0.38, 0.51] : [];

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;

    const springEnv = Math.exp(-t * 36);
    const boltEnv = t > 0.035 ? Math.exp(-(t - 0.035) * 68) : 0;
    const springTone = Math.sin(2 * Math.PI * (140 + 45 * Math.exp(-t * 25)) * pitchShift * t) * springEnv * 0.45;
    const carrierClack =
      (Math.sin(2 * Math.PI * 2450 * pitchShift * t) * 0.35 +
        Math.sin(2 * Math.PI * 4120 * pitchShift * t) * 0.25 +
        rng() * 0.25) *
      boltEnv *
      0.55;

    let clinkL = 0;
    let clinkR = 0;
    for (let b = 0; b < bounces.length; b++) {
      const dt = t - bounces[b];
      if (dt >= 0 && dt < 0.14) {
        const amp = 0.32 * Math.pow(0.55, b) * Math.exp(-dt * 42);
        const ping =
          Math.sin(2 * Math.PI * 5280 * pitchShift * dt) * 0.5 +
          Math.sin(2 * Math.PI * 7640 * pitchShift * dt) * 0.35 +
          Math.sin(2 * Math.PI * 9810 * pitchShift * dt) * 0.15;
        clinkL += ping * amp * 0.4;
        clinkR += ping * amp * 0.95;
      }
    }

    const fade = Math.min(1, (length - i) / (sampleRate * 0.02));
    left[i] = Math.max(-0.95, Math.min(0.95, (springTone + carrierClack + clinkL) * fade));
    right[i] = Math.max(-0.95, Math.min(0.95, (springTone + carrierClack + clinkR) * fade));
  }

  return [left, right];
}

/**
 * Generates a single organic footstep impact for varied round-robin playback.
 */
export function synthesizeSingleFootstepPcm(
  surface: SurfaceMaterial,
  sampleRate = SAMPLE_RATE,
  seed = 3391
): [Float32Array, Float32Array] {
  const durationS = 0.3;
  const length = Math.floor(sampleRate * durationS);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = createRng(seed);
  const pitchVar = 0.9 + (seed % 11) * 0.02;
  let gritLp = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const n = rng();
    let body = 0;
    let texture = 0;

    if (surface === 'concrete') {
      const heelEnv = Math.exp(-t * 48);
      const toeEnv = t > 0.042 ? Math.exp(-(t - 0.042) * 64) : 0;
      body =
        Math.sin(2 * Math.PI * 95 * pitchVar * t) * heelEnv * 0.55 +
        Math.sin(2 * Math.PI * 130 * pitchVar * t) * toeEnv * 0.3;
      gritLp += 0.22 * (n - gritLp);
      texture = (n - gritLp) * Math.exp(-t * 58) * 0.34;
    } else if (surface === 'gravel') {
      const crunchEnv = Math.exp(-t * 21) * (0.65 + 0.35 * Math.sin(t * 140));
      const thud = Math.sin(2 * Math.PI * 78 * pitchVar * t) * Math.exp(-t * 38) * 0.36;
      gritLp += 0.38 * (n - gritLp);
      body = thud;
      texture = (n - gritLp * 0.5) * crunchEnv * 0.66;
    } else {
      const impactEnv = Math.exp(-t * 42);
      const ringEnv = Math.exp(-t * 14);
      body =
        Math.sin(2 * Math.PI * 165 * pitchVar * t) * impactEnv * 0.42 +
        (Math.sin(2 * Math.PI * 412 * pitchVar * t) * 0.25 +
          Math.sin(2 * Math.PI * 736 * pitchVar * t) * 0.18 +
          Math.sin(2 * Math.PI * 1190 * pitchVar * t) * 0.1) *
          ringEnv;
      texture = n * Math.exp(-t * 75) * 0.22;
    }

    const fade = Math.min(1, (length - i) / (sampleRate * 0.02));
    const sample = Math.max(-0.95, Math.min(0.95, (body + texture) * 0.85 * fade));
    left[i] = sample * 0.92;
    right[i] = sample;
  }

  return [left, right];
}

/**
 * Generates a realistic 4-step walking foley loop on concrete, gravel, or metal catwalk.
 */
export function synthesizeFootstepsPcm(
  surface: SurfaceMaterial,
  sampleRate = SAMPLE_RATE,
  seed = 3391
): [Float32Array, Float32Array] {
  const stepInterval = 0.52;
  const numSteps = 4;
  const durationS = stepInterval * numSteps;
  const length = Math.floor(sampleRate * durationS);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = createRng(seed);

  let gritLp = 0;

  for (let step = 0; step < numSteps; step++) {
    const startSample = Math.floor(step * stepInterval * sampleRate);
    const stepLen = Math.floor(0.28 * sampleRate);
    const panL = step % 2 === 0 ? 0.85 : 0.62;
    const panR = step % 2 === 0 ? 0.62 : 0.85;
    const pitchVar = 0.94 + (step % 3) * 0.05;

    for (let j = 0; j < stepLen && startSample + j < length; j++) {
      const t = j / sampleRate;
      const idx = startSample + j;
      const n = rng();

      let body = 0;
      let texture = 0;

      if (surface === 'concrete') {
        const heelEnv = Math.exp(-t * 48);
        const toeEnv = t > 0.045 ? Math.exp(-(t - 0.045) * 64) : 0;
        body =
          Math.sin(2 * Math.PI * 95 * pitchVar * t) * heelEnv * 0.55 +
          Math.sin(2 * Math.PI * 130 * pitchVar * t) * toeEnv * 0.3;
        gritLp += 0.22 * (n - gritLp);
        texture = (n - gritLp) * Math.exp(-t * 58) * 0.32;
      } else if (surface === 'gravel') {
        const crunchEnv = Math.exp(-t * 22) * (0.65 + 0.35 * Math.sin(t * 140));
        const thud = Math.sin(2 * Math.PI * 78 * pitchVar * t) * Math.exp(-t * 38) * 0.36;
        gritLp += 0.38 * (n - gritLp);
        const pebbles = (n - gritLp * 0.5) * crunchEnv * 0.65;
        body = thud;
        texture = pebbles;
      } else {
        const impactEnv = Math.exp(-t * 42);
        const ringEnv = Math.exp(-t * 14);
        body =
          Math.sin(2 * Math.PI * 165 * pitchVar * t) * impactEnv * 0.42 +
          (Math.sin(2 * Math.PI * 412 * pitchVar * t) * 0.25 +
            Math.sin(2 * Math.PI * 736 * pitchVar * t) * 0.18 +
            Math.sin(2 * Math.PI * 1190 * pitchVar * t) * 0.1) *
            ringEnv;
        texture = n * Math.exp(-t * 75) * 0.22;
      }

      const sample = (body + texture) * 0.85;
      left[idx] = Math.max(-0.95, Math.min(0.95, left[idx] + sample * panL));
      right[idx] = Math.max(-0.95, Math.min(0.95, right[idx] + sample * panR));
    }
  }

  return [left, right];
}

/**
 * Generates an atmospheric looping ambient track for game immersion.
 */
export function synthesizeAmbientPcm(
  track: Exclude<AmbientTrackId, 'none'>,
  durationS = 4.0,
  sampleRate = SAMPLE_RATE,
  seed = 8819
): [Float32Array, Float32Array] {
  const length = Math.floor(sampleRate * durationS);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = createRng(seed);

  let lpL = 0;
  let lpR = 0;
  let subLpL = 0;
  let subLpR = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const nL = rng();
    const nR = rng();

    let sL = 0;
    let sR = 0;

    if (track === 'night_rain') {
      lpL += 0.18 * (nL - lpL);
      lpR += 0.18 * (nR - lpR);
      subLpL += 0.008 * (nL - subLpL);
      subLpR += 0.008 * (nR - subLpR);
      const droplet = Math.abs(nL) > 0.96 ? nL * 0.16 : 0;
      const dropletR = Math.abs(nR) > 0.96 ? nR * 0.16 : 0;
      const thunder = Math.sin((2 * Math.PI * t) / durationS) * 0.5 + 0.5;
      sL = lpL * 0.34 + subLpL * (0.28 + thunder * 0.45) + droplet;
      sR = lpR * 0.34 + subLpR * (0.28 + thunder * 0.45) + dropletR;
    } else if (track === 'bunker_drone') {
      const cyclesBase = Math.round(55 * durationS) / durationS;
      const drone =
        Math.sin(2 * Math.PI * cyclesBase * t) * 0.24 +
        Math.sin(2 * Math.PI * (cyclesBase * 1.5) * t) * 0.12 +
        Math.sin(2 * Math.PI * (cyclesBase * 2.0) * t + 0.6) * 0.07;
      lpL += 0.04 * (nL - lpL);
      lpR += 0.04 * (nR - lpR);
      const lfo = 0.8 + 0.2 * Math.sin((2 * Math.PI * 2 * t) / durationS);
      sL = (drone + lpL * 0.25) * lfo;
      sR = (drone * 0.96 + lpR * 0.25) * lfo;
    } else if (track === 'indoor_range') {
      // Tactical indoor range HVAC hum + muffled distant lane gunfire thuds
      const hvacCycles = Math.round(120 * durationS) / durationS;
      const hvac =
        Math.sin(2 * Math.PI * hvacCycles * t) * 0.12 +
        Math.sin(2 * Math.PI * (hvacCycles * 0.5) * t) * 0.18;
      lpL += 0.06 * (nL - lpL);
      lpR += 0.06 * (nR - lpR);
      let lanePop = 0;
      const popTimes = [0.65, 1.95, 2.32];
      for (let p = 0; p < popTimes.length; p++) {
        const dt = t - popTimes[p];
        if (dt >= 0 && dt < 0.45) {
          lanePop +=
            (Math.sin(2 * Math.PI * 82 * dt) * 0.32 + lpL * 0.45) * Math.exp(-dt * 8.5);
        }
      }
      sL = hvac + lpL * 0.34 + lanePop * 0.45;
      sR = hvac * 0.97 + lpR * 0.34 + lanePop * 0.62;
    } else if (track === 'forest_wind') {
      // Sweeping organic canopy wind gusts + subtle high nocturnal air
      const gust = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin((2 * Math.PI * t) / durationS + 0.4));
      const alpha = 0.03 + 0.09 * gust;
      lpL += alpha * (nL - lpL);
      lpR += alpha * (nR - lpR);
      subLpL += 0.004 * (nL - subLpL);
      subLpR += 0.004 * (nR - subLpR);
      const cricket =
        Math.sin(2 * Math.PI * 4120 * t) *
        Math.max(0, Math.sin((2 * Math.PI * 14 * t) / durationS)) *
        0.03;
      sL = lpL * (0.35 + 0.35 * gust) + subLpL * 0.35 + cricket * 0.8;
      sR = lpR * (0.35 + 0.35 * gust) + subLpR * 0.35 + cricket;
    } else {
      lpL += 0.055 * (nL - lpL);
      lpR += 0.055 * (nR - lpR);
      subLpL += 0.006 * (nL - subLpL);
      subLpR += 0.006 * (nR - subLpR);
      const windSwell = 0.65 + 0.35 * Math.sin((2 * Math.PI * t) / durationS);
      let boom = 0;
      const dtBoom = t - 1.1;
      if (dtBoom >= 0 && dtBoom < 1.3) {
        boom = Math.sin(2 * Math.PI * 38 * dtBoom) * Math.exp(-dtBoom * 3.1) * 0.45;
      }
      sL = lpL * 0.38 * windSwell + subLpL * 0.65 + boom * 0.8;
      sR = lpR * 0.38 * windSwell + subLpR * 0.65 + boom * 0.95;
    }

    left[i] = Math.max(-0.9, Math.min(0.9, sL));
    right[i] = Math.max(-0.9, Math.min(0.9, sR));
  }

  const crossSamples = Math.min(Math.floor(0.06 * sampleRate), Math.floor(length / 4));
  for (let i = 0; i < crossSamples; i++) {
    const a = i / crossSamples;
    const tailIdx = length - crossSamples + i;
    const mixL = left[i] * a + left[tailIdx] * (1 - a);
    const mixR = right[i] * a + right[tailIdx] * (1 - a);
    left[i] = mixL;
    right[i] = mixR;
    left[tailIdx] = mixL;
    right[tailIdx] = mixR;
  }

  return [left, right];
}
