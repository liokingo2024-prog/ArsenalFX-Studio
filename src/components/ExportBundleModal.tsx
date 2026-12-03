import { Box, Check, Code2, Copy, Download, FileCode2, Play, Upload, X } from 'lucide-react';
import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import type {
  AmbientTrackId,
  SurfaceMaterial,
  VfxOverrides,
  WeaponPreset,
} from '../engine/weaponPresets';
import {
  downloadCompleteGamePack,
  downloadGodotGunRigPlugin,
  downloadSingleWav,
  downloadThreeJsModule,
  downloadVfxPresetJson,
  type AssetKind,
} from '../export/bundleExporter';
import { parseGlbExtras, type GlbExtrasReport } from '../export/glbExtrasInspector';
import {
  AI_WEAPON_GENERATOR_SCHEMA_PROMPT,
  generateGodotGunRigPluginFiles,
} from '../export/godotPluginGen';
import { generateThreeJsVfxModule } from '../export/threejsCodeGen';
import { WaveformPreview } from './WaveformPreview';

type ExportTab = 'threejs' | 'godot';

interface ExportBundleModalProps {
  open: boolean;
  onClose: () => void;
  preset: WeaponPreset;
  vfxOverrides: VfxOverrides;
  surface: SurfaceMaterial;
  ambient: AmbientTrackId;
  onPlayAudioPreview: (kind: AssetKind) => void;
}

export function ExportBundleModal({
  open,
  onClose,
  preset,
  vfxOverrides,
  surface,
  ambient,
  onPlayAudioPreview,
}: ExportBundleModalProps) {
  const [activeTab, setActiveTab] = useState<ExportTab>('threejs');
  const [copied, setCopied] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);
  const [zipStatus, setZipStatus] = useState<string | null>(null);
  const [isExportingZip, setIsExportingZip] = useState(false);

  const [uploadedGlb, setUploadedGlb] = useState<{
    filename: string;
    bytes: Uint8Array;
    report: GlbExtrasReport;
  } | null>(null);
  const [glbError, setGlbError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const generatedCode = useMemo(
    () => generateThreeJsVfxModule(preset, vfxOverrides),
    [preset, vfxOverrides]
  );

  const godotFiles = useMemo(
    () => generateGodotGunRigPluginFiles(preset, vfxOverrides),
    [preset, vfxOverrides]
  );

  if (!open) return null;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_WEAPON_GENERATOR_SCHEMA_PROMPT);
      setPromptCopied(true);
      window.setTimeout(() => setPromptCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleGlbUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setGlbError(null);
    try {
      const arrayBuf = await file.arrayBuffer();
      const report = parseGlbExtras(arrayBuf);
      setUploadedGlb({
        filename: file.name,
        bytes: new Uint8Array(arrayBuf),
        report,
      });
    } catch (err) {
      setUploadedGlb(null);
      setGlbError(err instanceof Error ? err.message : 'Unable to read GLB extras.');
    }
  };

  const handleDownloadZip = async () => {
    setIsExportingZip(true);
    setZipStatus(null);
    try {
      const filename =
        activeTab === 'godot'
          ? await downloadGodotGunRigPlugin(
              preset,
              vfxOverrides,
              uploadedGlb ? { filename: uploadedGlb.filename, bytes: uploadedGlb.bytes } : null
            )
          : await downloadCompleteGamePack(preset, vfxOverrides, surface, ambient);
      setZipStatus(`Downloaded ${filename}`);
    } finally {
      setIsExportingZip(false);
    }
  };

  const audioRows: Array<{
    kind: AssetKind;
    title: string;
    subtitle: string;
  }> = [
    {
      kind: 'gunshot',
      title: `${preset.name} ${preset.audio.suppressed ? 'Suppressed ' : ''}Gunshot`,
      subtitle: preset.audio.suppressed
        ? '44.1kHz Stereo 16-bit WAV · Baffle Thump + Gas Hiss + Bolt'
        : '44.1kHz Stereo 16-bit WAV · Punch + Crack + Tail',
    },
    {
      kind: 'recoil',
      title: 'Recoil & Bolt Foley',
      subtitle: preset.vfx.ejectBrass
        ? '44.1kHz Stereo 16-bit WAV · Spring + Brass Clink'
        : '44.1kHz Stereo 16-bit WAV · Magnetic Recoil Cycle',
    },
    {
      kind: 'reload',
      title: 'Reload & Charging Rack',
      subtitle: '44.1kHz Stereo 16-bit WAV · Mag Seat + Bolt Release',
    },
    {
      kind: 'ricochet',
      title: 'Ricochet & Concrete Impact',
      subtitle: '44.1kHz Stereo 16-bit WAV · Chip + Doppler Whiz',
    },
    {
      kind: 'footsteps',
      title: `Walking Footsteps (${surface})`,
      subtitle: '44.1kHz Stereo 16-bit WAV · Seamless 4-Step Loop',
    },
    {
      kind: 'ambient',
      title: `Ambient Track (${ambient === 'none' ? 'night_rain' : ambient})`,
      subtitle: '44.1kHz Stereo 16-bit WAV · Seamless 4s Background Loop',
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0e121a] text-zinc-100 shadow-2xl">
        {/* Header + Export Target Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div>
            <h2 id="export-modal-title" className="font-display text-xl font-semibold">
              Export Game-Ready VFX &amp; Audio Pack
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              {preset.name} · Choose Three.js assets or the Godot 4.7.2 <span className="text-amber-300 font-medium">gun-rig</span> plugin
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div
              role="tablist"
              aria-label="Export engine format"
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#090c11] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'threejs'}
                onClick={() => {
                  setActiveTab('threejs');
                  setZipStatus(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'threejs'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Three.js &amp; Audio Pack
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'godot'}
                onClick={() => {
                  setActiveTab('godot');
                  setZipStatus(null);
                }}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'godot'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Box className="h-3.5 w-3.5" />
                <span>Godot 4.7.2 gun-rig Plugin</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close export modal"
              className="rounded-lg border border-white/10 bg-white/5 p-2 text-zinc-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        {activeTab === 'threejs' ? (
          <div className="grid grid-cols-1 gap-6 overflow-y-auto p-6 lg:grid-cols-2">
            {/* Left Column: Audio Assets (.wav) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-200">
                  Synthesized Audio Tracks (.wav)
                </h3>
                <span className="font-mono-tabular text-xs text-zinc-400">PCM 16-bit</span>
              </div>

              <div className="space-y-2.5">
                {audioRows.map((row) => (
                  <div
                    key={row.kind}
                    className="rounded-lg border border-white/10 bg-[#090c11] p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-zinc-100">
                          {row.title}
                        </p>
                        <p className="mt-0.5 text-xs text-zinc-400">{row.subtitle}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPlayAudioPreview(row.kind)}
                          aria-label={`Play ${row.title}`}
                          className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>Play</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadSingleWav(row.kind, preset, surface, ambient)}
                          aria-label={`Download ${row.title} WAV`}
                          className="flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/25"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>WAV</span>
                        </button>
                      </div>
                    </div>
                    <div className="mt-2">
                      <WaveformPreview
                        kind={row.kind}
                        preset={preset}
                        surface={surface}
                        ambient={ambient}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Column: Three.js VFX Shader & Particle Module */}
            <div className="flex flex-col space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-200">
                  <Code2 className="h-4 w-4 text-amber-400" />
                  <span>Three.js Muzzle VFX Module (.ts)</span>
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-white/10"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadThreeJsModule(preset, vfxOverrides)}
                    className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-white/10"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>.TS</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadVfxPresetJson(preset, vfxOverrides)}
                    className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-white/10"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>.JSON</span>
                  </button>
                </div>
              </div>

              <pre className="h-72 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-white/10 bg-[#07090d] p-3.5 font-mono-tabular text-[11px] leading-relaxed text-zinc-300">
                <code>{generatedCode}</code>
              </pre>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 overflow-y-auto p-6 lg:grid-cols-2">
            {/* Left Column: GLB Upload + Zero-Guess Extras Inspector */}
            <div className="space-y-4">
              <div className="rounded-lg border border-white/10 bg-[#090c11] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100">
                      1. Inspect Weapon .GLB Extras (Optional)
                    </h3>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      Zero guessing — verifies glTF <code className="text-amber-300">extras</code> before building in Godot.
                    </p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".glb"
                    onChange={handleGlbUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/25 whitespace-nowrap shrink-0"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload .GLB</span>
                  </button>
                </div>

                {glbError && (
                  <p className="mt-3 rounded border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                    {glbError}
                  </p>
                )}

                {uploadedGlb ? (
                  <div className="mt-3 space-y-2 rounded border border-white/10 bg-[#07090d] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2 text-zinc-200">
                      <span className="font-medium truncate">{uploadedGlb.filename}</span>
                      <span className="font-mono-tabular text-zinc-400 shrink-0">
                        {uploadedGlb.report.nodeCount} nodes · {uploadedGlb.report.meshCount} meshes
                      </span>
                    </div>

                    {uploadedGlb.report.weaponEngine && (
                      <div className="grid grid-cols-2 gap-1.5 rounded border border-amber-500/20 bg-amber-500/5 p-2 text-[11px]">
                        <div className="truncate text-zinc-200">
                          <span className="text-zinc-400">Weapon:</span>{' '}
                          {uploadedGlb.report.weaponEngine.name}
                        </div>
                        <div className="truncate text-zinc-200">
                          <span className="text-zinc-400">Bank:</span>{' '}
                          <span className="font-mono-tabular text-amber-300">
                            {uploadedGlb.report.weaponEngine.stats.sound_bank ??
                              uploadedGlb.report.weaponEngine.category}
                          </span>
                        </div>
                        <div className="truncate text-zinc-200">
                          <span className="text-zinc-400">RPM / Mode:</span>{' '}
                          <span className="font-mono-tabular">
                            {uploadedGlb.report.weaponEngine.stats.fire_rate_rpm ?? '—'} ·{' '}
                            {uploadedGlb.report.weaponEngine.stats.fire_mode ?? '—'}
                          </span>
                        </div>
                        <div className="truncate text-zinc-200">
                          <span className="text-zinc-400">Hand Rig:</span>{' '}
                          <span className="font-mono-tabular">
                            {uploadedGlb.report.weaponEngine.attachBone ?? 'none'} (
                            {uploadedGlb.report.weaponEngine.handBoneCount} bones)
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="text-zinc-400">
                      Sockets &amp; roles:{' '}
                      <span className="text-amber-300 font-mono-tabular">
                        {Object.keys(uploadedGlb.report.discoveredRoles).length > 0
                          ? Object.keys(uploadedGlb.report.discoveredRoles).join(', ')
                          : 'None matched extras keys'}
                      </span>
                    </div>

                    {uploadedGlb.report.weaponEngine && (
                      <div className="text-zinc-400">
                        Authorized <code className="text-zinc-300">movable_parts</code>:{' '}
                        <span className="text-emerald-300 font-mono-tabular">
                          {uploadedGlb.report.weaponEngine.verifiedMovableParts.length > 0
                            ? uploadedGlb.report.weaponEngine.verifiedMovableParts.join(', ')
                            : 'None'}
                        </span>
                      </div>
                    )}

                    <pre className="max-h-36 overflow-auto rounded bg-black/40 p-2 font-mono-tabular text-[11px] text-zinc-300">
                      {JSON.stringify(
                        uploadedGlb.report.weaponEngine
                          ? {
                              weapon_id: uploadedGlb.report.weaponEngine.weaponId,
                              category: uploadedGlb.report.weaponEngine.category,
                              forward_axis: uploadedGlb.report.weaponEngine.forwardAxis,
                              stats: uploadedGlb.report.weaponEngine.stats,
                              sockets: Object.keys(uploadedGlb.report.weaponEngine.sockets),
                              movable_parts: uploadedGlb.report.weaponEngine.verifiedMovableParts,
                            }
                          : {
                              assetExtras: uploadedGlb.report.assetExtras,
                              nodeExtras: uploadedGlb.report.nodeExtras,
                            },
                        null,
                        2
                      )}
                    </pre>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-zinc-500">
                    You can also upload your <code className="text-zinc-300">.glb</code> directly inside Godot&apos;s <strong className="text-zinc-300">gun-rig</strong> bottom dock after installing the plugin.
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-white/10 bg-[#090c11] p-4">
                <h3 className="text-sm font-semibold text-zinc-100">
                  2. Gun-Only Audio Banks &amp; VFX Included
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Auto-maps <code className="text-zinc-200">stats.sound_bank</code> &amp; <code className="text-zinc-200">category</code> to 5 gun banks (no walk/ambient).
                </p>
                <ul className="mt-2.5 grid grid-cols-1 gap-1.5 text-[11px] font-mono-tabular text-zinc-300">
                  <li className="truncate rounded border border-white/10 bg-[#07090d] px-2.5 py-1.5">
                    {preset.id}_gunshot.wav (+ all 5 category banks)
                  </li>
                  <li className="truncate rounded border border-white/10 bg-[#07090d] px-2.5 py-1.5">
                    {preset.id}_gunshot_suppressed.wav (driven by stats.suppressed)
                  </li>
                  <li className="truncate rounded border border-white/10 bg-[#07090d] px-2.5 py-1.5">
                    {preset.id}_recoil_mech.wav (+ Part_Bolt / Part_Trigger cycle)
                  </li>
                  <li className="truncate rounded border border-white/10 bg-[#07090d] px-2.5 py-1.5">
                    {preset.id}_reload_rack.wav (+ Part_Magazine / Socket_Mag)
                  </li>
                </ul>
              </div>
            </div>

            {/* Right Column: WeaponEngine Schema Spec + GDScript Preview */}
            <div className="flex flex-col space-y-4">
              <div className="rounded-lg border border-white/10 bg-[#090c11] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-zinc-100">
                    WeaponEngine.exportCleanGLB Schema (Locked)
                  </h3>
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-white/10 whitespace-nowrap shrink-0"
                  >
                    {promptCopied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{promptCopied ? 'Copied Spec' : 'Copy Spec'}</span>
                  </button>
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Plugin binds strictly from <code className="text-zinc-200">nodes[i].extras</code> with zero guesswork:
                </p>
                <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap rounded border border-white/10 bg-[#07090d] p-2.5 font-mono-tabular text-[11px] leading-relaxed text-zinc-300">
                  {AI_WEAPON_GENERATOR_SCHEMA_PROMPT}
                </pre>
              </div>

              <div className="flex flex-1 flex-col space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-200">
                    <FileCode2 className="h-4 w-4 text-amber-400" />
                    <span>addons/gun-rig/gun_rig_builder.gd</span>
                  </h3>
                  <span className="font-mono-tabular text-xs text-zinc-400">Godot 4.7.2</span>
                </div>
                <pre className="h-52 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-white/10 bg-[#07090d] p-3 font-mono-tabular text-[11px] leading-relaxed text-zinc-300">
                  <code>{godotFiles['addons/gun-rig/gun_rig_builder.gd']}</code>
                </pre>
              </div>
            </div>
          </div>
        )}

        {/* Footer Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#090c11] px-6 py-4">
          <div className="text-xs text-zinc-400">
            {zipStatus ? (
              <span className="font-medium text-emerald-400">{zipStatus}</span>
            ) : activeTab === 'godot' ? (
              <span>
                Plugin includes <code className="text-zinc-300">addons/gun-rig/</code> GDScripts, VFX shaders, and gun-only WAVs (no walk/ambient).
              </span>
            ) : (
              <span>Bundle includes Three.js shader code, JSON preset, README, and all 6 WAV tracks.</span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/5"
            >
              Close
            </button>
            <button
              type="button"
              disabled={isExportingZip}
              onClick={handleDownloadZip}
              className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              <span>
                {isExportingZip
                  ? 'Packaging ZIP...'
                  : activeTab === 'godot'
                  ? 'Download gun-rig Godot 4.7.2 Plugin (.zip)'
                  : 'Download Full Game Pack (.zip)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
