import {
  SAMPLE_RATE,
  synthesizeAmbientPcm,
  synthesizeFootstepsPcm,
  synthesizeGunshotPcm,
  synthesizeRecoilMechPcm,
  synthesizeRicochetPcm,
  synthesizeSingleFootstepPcm,
  synthesizeTargetPingPcm,
  synthesizeWeaponHandlingPcm,
} from './wavEncoder';
import type {
  AmbientTrackId,
  GunshotAudioProfile,
  SurfaceMaterial,
  WeaponId,
} from '../engine/weaponPresets';
import { WEAPON_PRESETS } from '../engine/weaponPresets';

const GUNSHOT_VARIANTS = 4;
const PING_VARIANTS = 4;
const MECH_VARIANTS = 3;
const RICOCHET_VARIANTS = 3;
const RELOAD_VARIANTS = 3;
const STEP_VARIANTS = 4;
const MAX_ACTIVE_VOICES = 14;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private gunshotPools = new Map<string, AudioBuffer[]>();
  private lastVariant = new Map<string, number>();
  private mechPools = new Map<boolean, AudioBuffer[]>();
  private targetPingPool: AudioBuffer[] = [];
  private ricochetPool: AudioBuffer[] = [];
  private reloadPools = new Map<WeaponId, AudioBuffer[]>();
  private singleStepPools = new Map<SurfaceMaterial, AudioBuffer[]>();
  private footstepLoopCache = new Map<SurfaceMaterial, AudioBuffer>();
  private ambientCache = new Map<Exclude<AmbientTrackId, 'none'>, AudioBuffer>();

  private activeAmbientSource: AudioBufferSourceNode | null = null;
  private activeAmbientGain: GainNode | null = null;
  private activeFootstepSource: AudioBufferSourceNode | null = null;
  private activeFootstepGain: GainNode | null = null;
  private activeVoices = 0;

  private masterVolume = 0.8;
  private ambientVolume = 0.45;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      // Master dynamics limiter/compressor prevents clipping during rapid auto-fire
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -8;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.002;
      this.compressor.release.value = 0.14;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private toAudioBuffer(ctx: AudioContext, channels: [Float32Array, Float32Array]): AudioBuffer {
    const buffer = ctx.createBuffer(2, channels[0].length, SAMPLE_RATE);
    buffer.copyToChannel(new Float32Array(channels[0]), 0);
    buffer.copyToChannel(new Float32Array(channels[1]), 1);
    return buffer;
  }

  private pickNonRepeatingIndex(key: string, poolSize: number): number {
    if (poolSize <= 1) return 0;
    const prev = this.lastVariant.get(key) ?? -1;
    const step = 1 + Math.floor(Math.random() * (poolSize - 1));
    const next = prev < 0 ? Math.floor(Math.random() * poolSize) : (prev + step) % poolSize;
    this.lastVariant.set(key, next);
    return next;
  }

  private playOneShot(
    ctx: AudioContext,
    buffer: AudioBuffer,
    gainValue: number,
    playbackRate: number,
    highPriority = false
  ) {
    if (!this.masterGain) return;
    if (!highPriority && this.activeVoices >= MAX_ACTIVE_VOICES) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = playbackRate;

    const gain = ctx.createGain();
    gain.gain.value = gainValue;

    src.connect(gain);
    gain.connect(this.masterGain);

    this.activeVoices++;
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      src.disconnect();
      gain.disconnect();
    };
    src.start();
  }

  public setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public setAmbientVolume(vol: number) {
    this.ambientVolume = Math.max(0, Math.min(1, vol));
    if (this.activeAmbientGain && this.ctx) {
      this.activeAmbientGain.gain.setTargetAtTime(this.ambientVolume, this.ctx.currentTime, 0.08);
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public playGunshot(weaponId: WeaponId, profile?: GunshotAudioProfile) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const audioProfile = profile ?? WEAPON_PRESETS[weaponId].audio;
    const poolKey = `${weaponId}:${audioProfile.suppressed ? 'sup' : 'std'}`;
    let pool = this.gunshotPools.get(poolKey);
    if (!pool) {
      pool = [];
      for (let v = 0; v < GUNSHOT_VARIANTS; v++) {
        const pcm = synthesizeGunshotPcm(audioProfile, SAMPLE_RATE, 104729 + v * 7919);
        pool.push(this.toAudioBuffer(ctx, pcm));
      }
      this.gunshotPools.set(poolKey, pool);
    }

    const idx = this.pickNonRepeatingIndex(`gun:${poolKey}`, pool.length);
    const rate = 0.96 + Math.random() * 0.08;
    const vol = 0.92 + Math.random() * 0.08;
    this.playOneShot(ctx, pool[idx], vol, rate, true);
  }

  public playTargetHitPing(intensity = 1.0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    if (this.targetPingPool.length === 0) {
      for (let v = 0; v < PING_VARIANTS; v++) {
        this.targetPingPool.push(
          this.toAudioBuffer(ctx, synthesizeTargetPingPcm(SAMPLE_RATE, 9011 + v * 1301))
        );
      }
    }

    const idx = this.pickNonRepeatingIndex('ping', this.targetPingPool.length);
    const rate = 0.94 + Math.random() * 0.12;
    const gain = Math.min(0.68, 0.44 + intensity * 0.16);
    this.playOneShot(ctx, this.targetPingPool[idx], gain, rate);
  }

  public playRicochet() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    if (this.ricochetPool.length === 0) {
      for (let v = 0; v < RICOCHET_VARIANTS; v++) {
        this.ricochetPool.push(
          this.toAudioBuffer(ctx, synthesizeRicochetPcm(SAMPLE_RATE, 4127 + v * 1607))
        );
      }
    }

    const idx = this.pickNonRepeatingIndex('ricochet', this.ricochetPool.length);
    const rate = 0.92 + Math.random() * 0.16;
    this.playOneShot(ctx, this.ricochetPool[idx], 0.42, rate);
  }

  public playReload(weaponId: WeaponId) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    let pool = this.reloadPools.get(weaponId);
    if (!pool) {
      pool = [];
      for (let v = 0; v < RELOAD_VARIANTS; v++) {
        const pcm = synthesizeWeaponHandlingPcm(weaponId, SAMPLE_RATE, 5501 + v * 1223);
        pool.push(this.toAudioBuffer(ctx, pcm));
      }
      this.reloadPools.set(weaponId, pool);
    }

    const idx = this.pickNonRepeatingIndex(`reload:${weaponId}`, pool.length);
    this.playOneShot(ctx, pool[idx], 0.88, 0.98 + Math.random() * 0.04, true);
  }

  public playWeaponHandling(weaponId: WeaponId) {
    this.playReload(weaponId);
  }

  public playRecoilMech(ejectBrass = true) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    let pool = this.mechPools.get(ejectBrass);
    if (!pool) {
      pool = [];
      for (let v = 0; v < MECH_VARIANTS; v++) {
        pool.push(
          this.toAudioBuffer(ctx, synthesizeRecoilMechPcm(ejectBrass, SAMPLE_RATE, 7731 + v * 997))
        );
      }
      this.mechPools.set(ejectBrass, pool);
    }

    const idx = this.pickNonRepeatingIndex(`mech:${ejectBrass}`, pool.length);
    this.playOneShot(ctx, pool[idx], 0.62, 0.95 + Math.random() * 0.1);
  }

  public playSingleFootstep(surface: SurfaceMaterial) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    let pool = this.singleStepPools.get(surface);
    if (!pool) {
      pool = [];
      for (let v = 0; v < STEP_VARIANTS; v++) {
        pool.push(
          this.toAudioBuffer(
            ctx,
            synthesizeSingleFootstepPcm(surface, SAMPLE_RATE, 3391 + v * 613)
          )
        );
      }
      this.singleStepPools.set(surface, pool);
    }

    const idx = this.pickNonRepeatingIndex(`step:${surface}`, pool.length);
    this.playOneShot(ctx, pool[idx], 0.78, 0.95 + Math.random() * 0.1);
  }

  public setWalkingLoop(walking: boolean, surface: SurfaceMaterial) {
    if (!walking) {
      if (this.activeFootstepSource) {
        try {
          this.activeFootstepSource.stop();
        } catch {
          // ignore
        }
        this.activeFootstepSource.disconnect();
        this.activeFootstepSource = null;
      }
      if (this.activeFootstepGain) {
        this.activeFootstepGain.disconnect();
        this.activeFootstepGain = null;
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    this.setWalkingLoop(false, surface);

    let buffer = this.footstepLoopCache.get(surface);
    if (!buffer) {
      const pcm = synthesizeFootstepsPcm(surface, SAMPLE_RATE);
      buffer = this.toAudioBuffer(ctx, pcm);
      this.footstepLoopCache.set(surface, buffer);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const gain = ctx.createGain();
    gain.gain.value = 0.7;

    src.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.activeFootstepSource = src;
    this.activeFootstepGain = gain;
  }

  public setAmbientTrack(track: AmbientTrackId) {
    if (this.activeAmbientSource) {
      try {
        this.activeAmbientSource.stop();
      } catch {
        // ignore
      }
      this.activeAmbientSource.disconnect();
      this.activeAmbientSource = null;
    }
    if (this.activeAmbientGain) {
      this.activeAmbientGain.disconnect();
      this.activeAmbientGain = null;
    }

    if (track === 'none') return;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    let buffer = this.ambientCache.get(track);
    if (!buffer) {
      const pcm = synthesizeAmbientPcm(track, 4.0, SAMPLE_RATE);
      buffer = this.toAudioBuffer(ctx, pcm);
      this.ambientCache.set(track, buffer);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const gain = ctx.createGain();
    gain.gain.value = 0.001;
    gain.gain.setTargetAtTime(this.ambientVolume, ctx.currentTime, 0.2);

    src.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.activeAmbientSource = src;
    this.activeAmbientGain = gain;
  }

  public stopAllLoops() {
    this.setWalkingLoop(false, 'concrete');
    this.setAmbientTrack('none');
  }
}

export const soundEngine = new SoundEngine();
