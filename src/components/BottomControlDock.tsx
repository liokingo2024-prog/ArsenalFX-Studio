import {
  Camera,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Footprints,
  RotateCw,
  Shield,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useState } from 'react';
import type {
  AmbientTrackId,
  FireMode,
  SurfaceMaterial,
  VfxOverrides,
  WeaponPreset,
} from '../engine/weaponPresets';
import type { CameraPreset } from '../scene/TacticalRangeViewport';

type DockTab = 'fire' | 'vfx' | 'audio';

interface BottomControlDockProps {
  preset: WeaponPreset;
  fireMode: FireMode;
  onFireModeChange: (mode: FireMode) => void;
  cameraPreset: CameraPreset;
  onCameraPresetChange: (cam: CameraPreset) => void;
  silenced: boolean;
  onToggleSilenced: () => void;
  isWalking: boolean;
  onToggleWalking: () => void;
  vfxOverrides: VfxOverrides;
  onVfxChange: (patch: Partial<VfxOverrides>) => void;
  onResetVfx: () => void;
  surface: SurfaceMaterial;
  onSurfaceChange: (surface: SurfaceMaterial) => void;
  ambient: AmbientTrackId;
  onAmbientChange: (track: AmbientTrackId) => void;
  masterVolume: number;
  onMasterVolumeChange: (vol: number) => void;
  ambientVolume: number;
  onAmbientVolumeChange: (vol: number) => void;
  muted: boolean;
  onToggleMute: () => void;
  onTriggerFire: () => void;
  onTriggerReload: () => void;
  onHoldFireStart: () => void;
  onHoldFireEnd: () => void;
  onPreviewSound: (kind: 'gunshot' | 'recoil' | 'reload' | 'ricochet' | 'footstep') => void;
  roundsFired: number;
  targetHits: number;
  activeParticles: number;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

export function BottomControlDock({
  preset,
  fireMode,
  onFireModeChange,
  cameraPreset,
  onCameraPresetChange,
  silenced,
  onToggleSilenced,
  isWalking,
  onToggleWalking,
  vfxOverrides,
  onVfxChange,
  onResetVfx,
  surface,
  onSurfaceChange,
  ambient,
  onAmbientChange,
  masterVolume,
  onMasterVolumeChange,
  ambientVolume,
  onAmbientVolumeChange,
  muted,
  onToggleMute,
  onTriggerFire,
  onTriggerReload,
  onHoldFireStart,
  onHoldFireEnd,
  onPreviewSound,
  roundsFired,
  targetHits,
  activeParticles,
  collapsed,
  onToggleCollapsed,
}: BottomControlDockProps) {
  const [activeTab, setActiveTab] = useState<DockTab>('fire');

  return (
    <section
      aria-label="Weapon VFX and audio studio controls"
      className={`fixed bottom-4 left-1/2 z-20 w-[min(940px,94vw)] -translate-x-1/2 transition-transform duration-200 ease-out ${
        collapsed ? 'translate-y-[calc(100%-36px)]' : 'translate-y-0'
      }`}
    >
      {/* Collapse / Expand Handle */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
          className="flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/10 bg-[#0d1118]/95 px-4 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span className="whitespace-nowrap">
            {collapsed ? 'Show Controls' : 'Hide Controls'}
          </span>
        </button>
      </div>

      {/* Main Dock Panel (Solid dark obsidian surface — no backdrop-blur over WebGL) */}
      <div className="rounded-xl border border-white/10 bg-[#0d1118]/95 p-4 shadow-2xl">
        {/* Top Row: Weapon Info + Tab Switcher + Fire CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2.5">
              <h2 className="font-display truncate text-base font-semibold tracking-wide text-zinc-100">
                {preset.name}
              </h2>
              <span className="font-mono-tabular text-xs text-zinc-400 whitespace-nowrap">
                {preset.caliber}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-mono-tabular">
              <span>{preset.rpm} RPM</span>
              <span aria-hidden="true">·</span>
              <span>Shots: <strong className="text-zinc-200">{roundsFired}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Hits: <strong className="text-amber-300">{targetHits}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Particles: <strong className="text-zinc-200">{activeParticles}</strong></span>
            </div>
          </div>

          {/* Segmented Dock Tabs */}
          <div
            role="tablist"
            aria-label="Studio control panels"
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#090b0f] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'fire'}
              onClick={() => setActiveTab('fire')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'fire'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Fire &amp; Camera</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'vfx'}
              onClick={() => setActiveTab('vfx')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'vfx'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>VFX Particles</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'audio'}
              onClick={() => setActiveTab('audio')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'audio'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>Audio &amp; Foley</span>
            </button>
          </div>

          {/* Primary Reload & Fire Weapon CTAs */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onTriggerReload}
              aria-label="Reload Weapon (R)"
              className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 active:bg-white/15 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Reload</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (fireMode !== 'auto') onTriggerFire();
              }}
              onPointerDown={() => {
                if (fireMode === 'auto') onHoldFireStart();
              }}
              onPointerUp={onHoldFireEnd}
              onPointerLeave={onHoldFireEnd}
              className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400 active:bg-amber-600 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
            >
              <Crosshair className="h-4 w-4" />
              <span>{fireMode === 'auto' ? 'Hold to Fire' : 'Fire Weapon'}</span>
            </button>
          </div>
        </div>

        {/* Tab Body */}
        {activeTab === 'fire' && (
          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Fire Mode */}
            <div>
              <span className="block text-xs font-medium text-zinc-400">Fire Mode</span>
              <div className="mt-1.5 flex gap-1.5">
                {(['semi', 'burst', 'auto'] as FireMode[]).map((mode) => {
                  const supported = preset.supportedModes.includes(mode);
                  return (
                    <button
                      key={mode}
                      type="button"
                      disabled={!supported}
                      onClick={() => onFireModeChange(mode)}
                      className={`flex-1 rounded-md border px-2.5 py-1.5 text-xs font-medium capitalize whitespace-nowrap transition-colors ${
                        fireMode === mode
                          ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                          : supported
                          ? 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                          : 'cursor-not-allowed border-white/5 bg-white/[0.02] text-zinc-600'
                      }`}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Camera Angle */}
            <div>
              <span className="block text-xs font-medium text-zinc-400">Camera Angle</span>
              <div className="mt-1.5 grid grid-cols-4 gap-1">
                {(
                  [
                    ['hero', 'Hero'],
                    ['fps', 'ADS'],
                    ['muzzle', 'Muzzle'],
                    ['downrange', 'Range'],
                  ] as [CameraPreset, string][]
                ).map(([camKey, label]) => (
                  <button
                    key={camKey}
                    type="button"
                    onClick={() => onCameraPresetChange(camKey)}
                    className={`rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      cameraPreset === camKey
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                        : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Silencer Attachment & Walk Simulation */}
            <div>
              <span className="block text-xs font-medium text-zinc-400">
                Attachments &amp; Movement
              </span>
              <div className="mt-1.5 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleSilenced}
                  aria-pressed={silenced}
                  aria-label="Toggle Silencer (S)"
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    silenced
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                      : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>{silenced ? 'Silencer On' : 'Silencer Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleWalking}
                  aria-pressed={isWalking}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    isWalking
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                      : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  <Footprints className="h-3.5 w-3.5" />
                  <span>{isWalking ? 'Walking' : 'Walk'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'vfx' && (
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <label className="block text-xs">
                <span className="flex justify-between text-zinc-400">
                  <span>Flash Intensity</span>
                  <span className="font-mono-tabular text-zinc-200">
                    {vfxOverrides.flashIntensity.toFixed(2)}x
                  </span>
                </span>
                <input
                  type="range"
                  min={0.3}
                  max={2.0}
                  step={0.05}
                  value={vfxOverrides.flashIntensity}
                  onChange={(e) => onVfxChange({ flashIntensity: parseFloat(e.target.value) })}
                  className="studio-slider mt-2 w-full"
                />
              </label>

              <label className="block text-xs">
                <span className="flex justify-between text-zinc-400">
                  <span>Spark Density</span>
                  <span className="font-mono-tabular text-zinc-200">
                    {Math.round(vfxOverrides.particleDensity * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={0.3}
                  max={2.0}
                  step={0.1}
                  value={vfxOverrides.particleDensity}
                  onChange={(e) => onVfxChange({ particleDensity: parseFloat(e.target.value) })}
                  className="studio-slider mt-2 w-full"
                />
              </label>

              <label className="block text-xs">
                <span className="flex justify-between text-zinc-400">
                  <span>Gunsmoke</span>
                  <span className="font-mono-tabular text-zinc-200">
                    {Math.round(vfxOverrides.smokeDensity * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={2.0}
                  step={0.1}
                  value={vfxOverrides.smokeDensity}
                  onChange={(e) => onVfxChange({ smokeDensity: parseFloat(e.target.value) })}
                  className="studio-slider mt-2 w-full"
                />
              </label>

              <label className="block text-xs">
                <span className="flex justify-between text-zinc-400">
                  <span>Time Scale</span>
                  <span className="font-mono-tabular text-zinc-200">
                    {vfxOverrides.timeScale.toFixed(2)}x
                  </span>
                </span>
                <input
                  type="range"
                  min={0.15}
                  max={1.0}
                  step={0.05}
                  value={vfxOverrides.timeScale}
                  onChange={(e) => onVfxChange({ timeScale: parseFloat(e.target.value) })}
                  className="studio-slider mt-2 w-full"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onVfxChange({ showShockwave: !vfxOverrides.showShockwave })}
                  aria-pressed={vfxOverrides.showShockwave}
                  className={`rounded-md border px-3 py-1 text-xs font-medium whitespace-nowrap ${
                    vfxOverrides.showShockwave
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                      : 'border-white/10 bg-white/5 text-zinc-400'
                  }`}
                >
                  Shockwave Ring
                </button>
                <button
                  type="button"
                  onClick={() => onVfxChange({ showTracers: !vfxOverrides.showTracers })}
                  aria-pressed={vfxOverrides.showTracers}
                  className={`rounded-md border px-3 py-1 text-xs font-medium whitespace-nowrap ${
                    vfxOverrides.showTracers
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                      : 'border-white/10 bg-white/5 text-zinc-400'
                  }`}
                >
                  3D Projectiles
                </button>
                <button
                  type="button"
                  onClick={() => onVfxChange({ showBrass: !vfxOverrides.showBrass })}
                  aria-pressed={vfxOverrides.showBrass}
                  className={`rounded-md border px-3 py-1 text-xs font-medium whitespace-nowrap ${
                    vfxOverrides.showBrass
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                      : 'border-white/10 bg-white/5 text-zinc-400'
                  }`}
                >
                  Eject Brass
                </button>
              </div>
              <button
                type="button"
                onClick={onResetVfx}
                className="text-xs font-medium text-zinc-400 hover:text-zinc-200 whitespace-nowrap"
              >
                Reset Defaults
              </button>
            </div>
          </div>
        )}

        {activeTab === 'audio' && (
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {/* Volume + Mute */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-400">Master &amp; Ambience</span>
                  <button
                    type="button"
                    onClick={onToggleMute}
                    aria-pressed={muted}
                    className="flex items-center gap-1 rounded border border-white/10 bg-white/5 px-2 py-0.5 text-xs text-zinc-300 hover:bg-white/10"
                  >
                    {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    <span>{muted ? 'Muted' : 'Active'}</span>
                  </button>
                </div>
                <label className="block text-xs">
                  <span className="flex justify-between text-zinc-400">
                    <span>Master</span>
                    <span className="font-mono-tabular text-zinc-200">
                      {Math.round(masterVolume * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={masterVolume}
                    onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
                    className="studio-slider mt-1 w-full"
                  />
                </label>
                <label className="block text-xs">
                  <span className="flex justify-between text-zinc-400">
                    <span>Ambient Bed</span>
                    <span className="font-mono-tabular text-zinc-200">
                      {Math.round(ambientVolume * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={ambientVolume}
                    onChange={(e) => onAmbientVolumeChange(parseFloat(e.target.value))}
                    className="studio-slider mt-1 w-full"
                  />
                </label>
              </div>

              {/* Footstep Surface */}
              <div>
                <span className="block text-xs font-medium text-zinc-400">
                  Footstep Surface Foley
                </span>
                <div className="mt-1.5 grid grid-cols-3 gap-1">
                  {(['concrete', 'gravel', 'metal'] as SurfaceMaterial[]).map((mat) => (
                    <button
                      key={mat}
                      type="button"
                      onClick={() => onSurfaceChange(mat)}
                      className={`rounded-md border px-2 py-1.5 text-xs font-medium capitalize whitespace-nowrap transition-colors ${
                        surface === mat
                          ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                          : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {mat}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onPreviewSound('gunshot')}
                    className="rounded border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/10 whitespace-nowrap"
                  >
                    Gunshot
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreviewSound('recoil')}
                    className="rounded border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/10 whitespace-nowrap"
                  >
                    Recoil
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreviewSound('reload')}
                    className="rounded border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/10 whitespace-nowrap"
                  >
                    Reload
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreviewSound('ricochet')}
                    className="rounded border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/10 whitespace-nowrap"
                  >
                    Ricochet
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreviewSound('footstep')}
                    className="rounded border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/10 whitespace-nowrap"
                  >
                    Step
                  </button>
                </div>
              </div>

              {/* Ambient Background Track */}
              <div>
                <span className="block text-xs font-medium text-zinc-400">
                  Ambient Background Track
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {(
                    [
                      ['none', 'Off'],
                      ['night_rain', 'Night Rain'],
                      ['bunker_drone', 'Bunker Drone'],
                      ['warzone_distant', 'Warzone'],
                      ['indoor_range', 'Indoor Range'],
                      ['forest_wind', 'Forest Wind'],
                    ] as [AmbientTrackId, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onAmbientChange(id)}
                      className={`rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                        ambient === id
                          ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                          : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
