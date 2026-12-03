import { useMemo } from 'react';
import {
  SAMPLE_RATE,
  synthesizeAmbientPcm,
  synthesizeFootstepsPcm,
  synthesizeGunshotPcm,
  synthesizeRecoilMechPcm,
  synthesizeRicochetPcm,
  synthesizeWeaponHandlingPcm,
} from '../audio/wavEncoder';
import type {
  AmbientTrackId,
  SurfaceMaterial,
  WeaponPreset,
} from '../engine/weaponPresets';
import type { AssetKind } from '../export/bundleExporter';

interface WaveformPreviewProps {
  kind: AssetKind;
  preset: WeaponPreset;
  surface: SurfaceMaterial;
  ambient: AmbientTrackId;
}

export function WaveformPreview({
  kind,
  preset,
  surface,
  ambient,
}: WaveformPreviewProps) {
  const bars = useMemo(() => {
    let channel: Float32Array;
    if (kind === 'gunshot') {
      channel = synthesizeGunshotPcm(preset.audio, SAMPLE_RATE)[0];
    } else if (kind === 'recoil') {
      channel = synthesizeRecoilMechPcm(preset.vfx.ejectBrass, SAMPLE_RATE)[0];
    } else if (kind === 'reload') {
      channel = synthesizeWeaponHandlingPcm(preset.id, SAMPLE_RATE)[0];
    } else if (kind === 'ricochet') {
      channel = synthesizeRicochetPcm(SAMPLE_RATE)[0];
    } else if (kind === 'footsteps') {
      channel = synthesizeFootstepsPcm(surface, SAMPLE_RATE)[0];
    } else {
      const track = ambient === 'none' ? 'night_rain' : ambient;
      channel = synthesizeAmbientPcm(track, 2.0, SAMPLE_RATE)[0];
    }

    const barCount = 44;
    const step = Math.max(1, Math.floor(channel.length / barCount));
    const result: number[] = [];
    for (let i = 0; i < barCount; i++) {
      let peak = 0;
      const start = i * step;
      const end = Math.min(channel.length, start + step);
      for (let j = start; j < end; j++) {
        const val = Math.abs(channel[j]);
        if (val > peak) peak = val;
      }
      result.push(Math.max(0.08, Math.min(1, peak)));
    }
    return result;
  }, [kind, preset, surface, ambient]);

  return (
    <svg
      viewBox="0 0 176 28"
      className="h-7 w-full text-amber-400/80"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      {bars.map((amp, idx) => {
        const h = Math.max(2, amp * 24);
        const y = (28 - h) / 2;
        return (
          <rect
            key={idx}
            x={idx * 4}
            y={y}
            width={2.4}
            height={h}
            rx={1}
            fill="currentColor"
          />
        );
      })}
    </svg>
  );
}
