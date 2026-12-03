import { Download } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { BottomControlDock } from './components/BottomControlDock';
import { ExportBundleModal } from './components/ExportBundleModal';
import {
  DEFAULT_VFX_OVERRIDES,
  resolveWeaponPreset,
  WEAPON_ORDER,
  WEAPON_PRESETS,
  type AmbientTrackId,
  type FireMode,
  type SurfaceMaterial,
  type VfxOverrides,
  type WeaponId,
} from './engine/weaponPresets';
import type { AssetKind } from './export/bundleExporter';
import {
  TacticalRangeViewport,
  type CameraPreset,
} from './scene/TacticalRangeViewport';

const SHORT_LABELS: Record<WeaponId, string> = {
  assault_rifle: 'Assault',
  tactical_shotgun: 'Shotgun',
  suppressed_smg: 'SMG',
  heavy_sniper: 'Sniper',
  plasma_carbine: 'Plasma',
};

export default function App() {
  const [weaponId, setWeaponId] = useState<WeaponId>('assault_rifle');
  const [silenced, setSilenced] = useState(false);
  const [fireMode, setFireMode] = useState<FireMode>(
    WEAPON_PRESETS.assault_rifle.defaultFireMode
  );
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('hero');
  const [vfxOverrides, setVfxOverrides] = useState<VfxOverrides>(DEFAULT_VFX_OVERRIDES);

  const [isWalking, setIsWalking] = useState(false);
  const [surface, setSurface] = useState<SurfaceMaterial>('concrete');
  const [ambient, setAmbient] = useState<AmbientTrackId>('none');
  const [masterVolume, setMasterVolume] = useState(0.8);
  const [ambientVolume, setAmbientVolume] = useState(0.45);
  const [muted, setMuted] = useState(false);

  const [fireSignal, setFireSignal] = useState(0);
  const [reloadSignal, setReloadSignal] = useState(0);
  const [isHoldingFire, setIsHoldingFire] = useState(false);
  const [roundsFired, setRoundsFired] = useState(0);
  const [targetHits, setTargetHits] = useState(0);
  const [hitmarker, setHitmarker] = useState<'none' | 'hit' | 'bullseye'>('none');
  const hitmarkerTimerRef = useRef<number | null>(null);
  const [activeParticles, setActiveParticles] = useState(0);

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const activePreset = resolveWeaponPreset(weaponId, silenced);

  const handleSelectWeapon = useCallback((nextId: WeaponId) => {
    setWeaponId(nextId);
    setSilenced(nextId === 'suppressed_smg');
    setIsHoldingFire(false);
    setFireMode(WEAPON_PRESETS[nextId].defaultFireMode);
    soundEngine.playRecoilMech(false);
  }, []);

  const handleToggleSilenced = useCallback(() => {
    setSilenced((prev) => {
      const next = !prev;
      soundEngine.playRecoilMech(false);
      return next;
    });
  }, []);

  const handleTriggerReload = useCallback(() => {
    setIsHoldingFire(false);
    setReloadSignal((s) => s + 1);
    soundEngine.playReload(weaponId);
  }, [weaponId]);

  const handleRoundFired = useCallback(
    (particles: number) => {
      const preset = resolveWeaponPreset(weaponId, silenced);
      soundEngine.playGunshot(weaponId, preset.audio);
      window.setTimeout(() => {
        soundEngine.playRecoilMech(preset.vfx.ejectBrass);
      }, Math.round(preset.audio.mechDelayS * 1000));
      setRoundsFired((c) => c + 1);
      setActiveParticles(particles);
    },
    [weaponId, silenced]
  );

  const handleTargetImpact = useCallback((isBullseye: boolean) => {
    soundEngine.playTargetHitPing(isBullseye ? 1.45 : 1.0);
    setTargetHits((h) => h + 1);
    setHitmarker(isBullseye ? 'bullseye' : 'hit');
    if (hitmarkerTimerRef.current !== null) {
      window.clearTimeout(hitmarkerTimerRef.current);
    }
    hitmarkerTimerRef.current = window.setTimeout(() => {
      setHitmarker('none');
      hitmarkerTimerRef.current = null;
    }, 220);
  }, []);

  const handleFloorImpact = useCallback(() => {
    soundEngine.playRicochet();
  }, []);

  const handleToggleWalking = useCallback(() => {
    setIsWalking((prev) => {
      const next = !prev;
      soundEngine.setWalkingLoop(next, surface);
      return next;
    });
  }, [surface]);

  const handleSurfaceChange = useCallback(
    (nextSurface: SurfaceMaterial) => {
      setSurface(nextSurface);
      if (isWalking) {
        soundEngine.setWalkingLoop(true, nextSurface);
      } else {
        soundEngine.playSingleFootstep(nextSurface);
      }
    },
    [isWalking]
  );

  const handleAmbientChange = useCallback((nextTrack: AmbientTrackId) => {
    setAmbient(nextTrack);
    soundEngine.setAmbientTrack(nextTrack);
  }, []);

  const handleMasterVolumeChange = useCallback((vol: number) => {
    setMasterVolume(vol);
    soundEngine.setMasterVolume(vol);
  }, []);

  const handleAmbientVolumeChange = useCallback((vol: number) => {
    setAmbientVolume(vol);
    soundEngine.setAmbientVolume(vol);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handlePreviewSound = useCallback(
    (kind: 'gunshot' | 'recoil' | 'reload' | 'ricochet' | 'footstep') => {
      if (kind === 'gunshot') {
        soundEngine.playGunshot(weaponId, activePreset.audio);
      } else if (kind === 'recoil') {
        soundEngine.playRecoilMech(activePreset.vfx.ejectBrass);
      } else if (kind === 'reload') {
        soundEngine.playWeaponHandling(weaponId);
      } else if (kind === 'ricochet') {
        soundEngine.playRicochet();
      } else {
        soundEngine.playSingleFootstep(surface);
      }
    },
    [weaponId, activePreset, surface]
  );

  const handleExportAudioPreview = useCallback(
    (kind: AssetKind) => {
      if (kind === 'gunshot') {
        soundEngine.playGunshot(weaponId, activePreset.audio);
      } else if (kind === 'recoil') {
        soundEngine.playRecoilMech(activePreset.vfx.ejectBrass);
      } else if (kind === 'reload') {
        soundEngine.playWeaponHandling(weaponId);
      } else if (kind === 'ricochet') {
        soundEngine.playRicochet();
      } else if (kind === 'footsteps') {
        soundEngine.playSingleFootstep(surface);
      } else {
        const track = ambient === 'none' ? 'night_rain' : ambient;
        handleAmbientChange(track);
      }
    },
    [weaponId, activePreset, surface, ambient, handleAmbientChange]
  );

  const handleCanvasClickFire = useCallback(() => {
    if (exportOpen) return;
    setFireSignal((s) => s + 1);
  }, [exportOpen]);

  // Keyboard shortcuts: Space (Fire), W (Walk), H (Hide HUD), 1-5 (Weapons)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (exportOpen) {
        if (e.key === 'Escape') setExportOpen(false);
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          setFireSignal((s) => s + 1);
        }
        if (fireMode === 'auto') {
          setIsHoldingFire(true);
        }
      } else if (e.key.toLowerCase() === 'r' && !e.repeat) {
        handleTriggerReload();
      } else if (e.key.toLowerCase() === 's' && !e.repeat) {
        handleToggleSilenced();
      } else if (e.key.toLowerCase() === 'w' && !e.repeat) {
        handleToggleWalking();
      } else if (e.key.toLowerCase() === 'h' && !e.repeat) {
        setDockCollapsed((c) => !c);
      } else if (['1', '2', '3', '4', '5'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (WEAPON_ORDER[idx]) {
          handleSelectWeapon(WEAPON_ORDER[idx]);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsHoldingFire(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [exportOpen, fireMode, handleToggleWalking, handleSelectWeapon, handleTriggerReload, handleToggleSilenced]);

  // Clean up looping Web Audio sources & timers on unmount
  useEffect(() => {
    return () => {
      if (hitmarkerTimerRef.current !== null) {
        window.clearTimeout(hitmarkerTimerRef.current);
      }
      soundEngine.stopAllLoops();
    };
  }, []);

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-[#0b0f16]"
      data-weapon={weaponId}
      data-rounds={roundsFired}
      data-hits={targetHits}
      data-walking={isWalking ? 'true' : 'false'}
    >
      {/* Top 3-Zone Navigation Bar (Minimal, solid surface, zero viewport occlusion) */}
      <header className="fixed top-0 left-0 right-0 z-20 flex items-center justify-between gap-8 border-b border-white/10 bg-[#0b0f16]/90 px-6 py-3">
        {/* Zone 1: Single-element brand wordmark */}
        <a
          href="#viewport"
          onClick={(e) => e.preventDefault()}
          className="font-display text-lg font-bold tracking-tight text-zinc-100 whitespace-nowrap shrink-0"
        >
          ArsenalFX Studio
        </a>

        {/* Zone 2: 5 concise single-line weapon class selectors */}
        <nav aria-label="Weapon class selection" className="hidden md:flex items-center gap-6">
          {WEAPON_ORDER.map((id) => {
            const active = weaponId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectWeapon(id)}
                aria-current={active ? 'page' : undefined}
                className={`border-b-2 py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-amber-400 text-white'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {SHORT_LABELS[id]}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary export action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="flex items-center gap-2 rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Assets</span>
          </button>
        </div>
      </header>

      {/* Mobile Weapon Selector Strip (shown only below md breakpoint) */}
      <div className="fixed top-14 left-0 right-0 z-20 flex items-center justify-center gap-2 border-b border-white/10 bg-[#0b0f16]/90 px-3 py-1.5 md:hidden overflow-x-auto">
        {WEAPON_ORDER.map((id) => {
          const active = weaponId === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectWeapon(id)}
              className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                active ? 'bg-amber-500 text-zinc-950' : 'text-zinc-300'
              }`}
            >
              {SHORT_LABELS[id]}
            </button>
          );
        })}
      </div>

      {/* Full-Screen 3D Tactical Range Viewport */}
      <main id="viewport" className="relative h-full w-full">
        <TacticalRangeViewport
          weaponId={weaponId}
          silenced={silenced}
          fireMode={fireMode}
          vfxOverrides={vfxOverrides}
          cameraPreset={cameraPreset}
          isWalking={isWalking}
          fireSignal={fireSignal}
          reloadSignal={reloadSignal}
          isHoldingFire={isHoldingFire}
          onRoundFired={handleRoundFired}
          onTargetImpact={handleTargetImpact}
          onFloorImpact={handleFloorImpact}
          onParticleStats={setActiveParticles}
          onCanvasClickFire={handleCanvasClickFire}
        />

        {/* Tactical Hitmarker Feedback Overlay */}
        {hitmarker !== 'none' && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2"
          >
            <svg
              width="34"
              height="34"
              viewBox="0 0 34 34"
              className={
                hitmarker === 'bullseye'
                  ? 'text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.9)]'
                  : 'text-white drop-shadow-[0_0_6px_rgba(255,255,255,0.7)]'
              }
            >
              <line x1="6" y1="6" x2="12" y2="12" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              <line x1="28" y1="6" x2="22" y2="12" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              <line x1="6" y1="28" x2="12" y2="22" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              <line x1="28" y1="28" x2="22" y2="22" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </div>
        )}
      </main>

      {/* Collapsible Bottom Studio Control Dock */}
      <BottomControlDock
        preset={activePreset}
        fireMode={fireMode}
        onFireModeChange={setFireMode}
        cameraPreset={cameraPreset}
        onCameraPresetChange={setCameraPreset}
        silenced={silenced}
        onToggleSilenced={handleToggleSilenced}
        isWalking={isWalking}
        onToggleWalking={handleToggleWalking}
        vfxOverrides={vfxOverrides}
        onVfxChange={(patch) => setVfxOverrides((prev) => ({ ...prev, ...patch }))}
        onResetVfx={() => setVfxOverrides(DEFAULT_VFX_OVERRIDES)}
        surface={surface}
        onSurfaceChange={handleSurfaceChange}
        ambient={ambient}
        onAmbientChange={handleAmbientChange}
        masterVolume={masterVolume}
        onMasterVolumeChange={handleMasterVolumeChange}
        ambientVolume={ambientVolume}
        onAmbientVolumeChange={handleAmbientVolumeChange}
        muted={muted}
        onToggleMute={handleToggleMute}
        onTriggerFire={() => setFireSignal((s) => s + 1)}
        onTriggerReload={handleTriggerReload}
        onHoldFireStart={() => setIsHoldingFire(true)}
        onHoldFireEnd={() => setIsHoldingFire(false)}
        onPreviewSound={handlePreviewSound}
        roundsFired={roundsFired}
        targetHits={targetHits}
        activeParticles={activeParticles}
        collapsed={dockCollapsed}
        onToggleCollapsed={() => setDockCollapsed((c) => !c)}
      />

      {/* Export / Download Game Assets Modal */}
      <ExportBundleModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        preset={activePreset}
        vfxOverrides={vfxOverrides}
        surface={surface}
        ambient={ambient}
        onPlayAudioPreview={handleExportAudioPreview}
      />
    </div>
  );
}
