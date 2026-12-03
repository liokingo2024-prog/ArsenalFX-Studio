import JSZip from 'jszip';
import {
  encodeWavPCM16,
  SAMPLE_RATE,
  synthesizeAmbientPcm,
  synthesizeFootstepsPcm,
  synthesizeGunshotPcm,
  synthesizeRecoilMechPcm,
  synthesizeRicochetPcm,
  synthesizeWeaponHandlingPcm,
} from '../audio/wavEncoder';
import { generateThreeJsVfxModule } from './threejsCodeGen';
import { generateGodotGunRigPluginFiles } from './godotPluginGen';
import {
  resolveWeaponPreset,
  WEAPON_ORDER,
  type AmbientTrackId,
  type SurfaceMaterial,
  type VfxOverrides,
  type WeaponPreset,
} from '../engine/weaponPresets';

export type AssetKind = 'gunshot' | 'recoil' | 'reload' | 'ricochet' | 'footsteps' | 'ambient';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildWavBlob(
  kind: AssetKind,
  preset: WeaponPreset,
  surface: SurfaceMaterial,
  ambient: AmbientTrackId
): { blob: Blob; filename: string; bytes: Uint8Array } {
  let pcm: [Float32Array, Float32Array];
  let filename = '';

  if (kind === 'gunshot') {
    pcm = synthesizeGunshotPcm(preset.audio, SAMPLE_RATE);
    filename = `${preset.id}_gunshot.wav`;
  } else if (kind === 'recoil') {
    pcm = synthesizeRecoilMechPcm(preset.vfx.ejectBrass, SAMPLE_RATE);
    filename = `${preset.id}_recoil_mech.wav`;
  } else if (kind === 'reload') {
    pcm = synthesizeWeaponHandlingPcm(preset.id, SAMPLE_RATE);
    filename = `${preset.id}_reload_rack.wav`;
  } else if (kind === 'ricochet') {
    pcm = synthesizeRicochetPcm(SAMPLE_RATE);
    filename = `bullet_ricochet_whiz.wav`;
  } else if (kind === 'footsteps') {
    pcm = synthesizeFootstepsPcm(surface, SAMPLE_RATE);
    filename = `footsteps_${surface}_loop.wav`;
  } else {
    const track = ambient === 'none' ? 'night_rain' : ambient;
    pcm = synthesizeAmbientPcm(track, 4.0, SAMPLE_RATE);
    filename = `ambient_${track}_loop.wav`;
  }

  const bytes = encodeWavPCM16(pcm, SAMPLE_RATE);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return {
    blob: new Blob([copy.buffer], { type: 'audio/wav' }),
    filename,
    bytes,
  };
}

export function downloadSingleWav(
  kind: AssetKind,
  preset: WeaponPreset,
  surface: SurfaceMaterial,
  ambient: AmbientTrackId
) {
  const { blob, filename } = buildWavBlob(kind, preset, surface, ambient);
  triggerDownload(blob, filename);
}

export function downloadThreeJsModule(preset: WeaponPreset, overrides: VfxOverrides) {
  const code = generateThreeJsVfxModule(preset, overrides);
  const blob = new Blob([code], { type: 'text/typescript;charset=utf-8' });
  triggerDownload(blob, `${preset.id}_muzzle_vfx.ts`);
}

export function downloadVfxPresetJson(preset: WeaponPreset, overrides: VfxOverrides) {
  const payload = JSON.stringify({ preset, overrides, exportedAt: new Date().toISOString() }, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `${preset.id}_vfx_preset.json`);
}

export async function downloadCompleteGamePack(
  preset: WeaponPreset,
  overrides: VfxOverrides,
  surface: SurfaceMaterial,
  ambient: AmbientTrackId
): Promise<string> {
  const zip = new JSZip();

  const code = generateThreeJsVfxModule(preset, overrides);
  zip.file(`vfx/${preset.id}_muzzle_vfx.ts`, code);

  const jsonConfig = JSON.stringify(
    {
      preset,
      overrides,
      footstepSurface: surface,
      ambientTrack: ambient === 'none' ? 'night_rain' : ambient,
    },
    null,
    2
  );
  zip.file(`presets/${preset.id}_vfx_config.json`, jsonConfig);

  const gunshot = buildWavBlob('gunshot', preset, surface, ambient);
  const recoil = buildWavBlob('recoil', preset, surface, ambient);
  const reload = buildWavBlob('reload', preset, surface, ambient);
  const ricochet = buildWavBlob('ricochet', preset, surface, ambient);
  const footsteps = buildWavBlob('footsteps', preset, surface, ambient);
  const ambientWav = buildWavBlob('ambient', preset, surface, ambient);

  zip.file(`audio/${gunshot.filename}`, gunshot.bytes);
  zip.file(`audio/${recoil.filename}`, recoil.bytes);
  zip.file(`audio/${reload.filename}`, reload.bytes);
  zip.file(`audio/${ricochet.filename}`, ricochet.bytes);
  zip.file(`audio/${footsteps.filename}`, footsteps.bytes);
  zip.file(`audio/${ambientWav.filename}`, ambientWav.bytes);

  zip.file(
    'README.md',
    `# ${preset.name} — Game Asset Pack\n\n` +
      `Exported from ArsenalFX Studio.\n\n` +
      `## Contents\n` +
      `- \`vfx/${preset.id}_muzzle_vfx.ts\`: Drop-in Three.js muzzle flash shader, zero-GC particle pool, and 3D projectile system.\n` +
      `- \`presets/${preset.id}_vfx_config.json\`: Tuned VFX, recoil spring, and ballistics parameters.\n` +
      `- \`audio/${gunshot.filename}\`: 44.1kHz 16-bit PCM gunshot.\n` +
      `- \`audio/${recoil.filename}\`: Mechanical recoil & brass clink foley.\n` +
      `- \`audio/${reload.filename}\`: Weapon reload / charging handle rack foley.\n` +
      `- \`audio/${ricochet.filename}\`: Bullet concrete impact & ricochet whiz.\n` +
      `- \`audio/${footsteps.filename}\`: Seamless 4-step walking foley loop (${surface}).\n` +
      `- \`audio/${ambientWav.filename}\`: Seamless ambient background track.\n\n` +
      `## Three.js Integration\n` +
      `\`\`\`ts\n` +
      `import { createMuzzleVfxSystem } from './vfx/${preset.id}_muzzle_vfx';\n\n` +
      `const vfx = createMuzzleVfxSystem(scene, weaponMuzzleAnchor);\n` +
      `// On fire:\n` +
      `vfx.trigger();\n` +
      `// In render loop:\n` +
      `vfx.update(clock.getDelta());\n` +
      `\`\`\`\n`
  );

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipFilename = `${preset.id}_aaa_game_pack.zip`;
  triggerDownload(zipBlob, zipFilename);
  return zipFilename;
}

export async function downloadGodotGunRigPlugin(
  preset: WeaponPreset,
  overrides: VfxOverrides,
  uploadedGlb?: { filename: string; bytes: Uint8Array } | null
): Promise<string> {
  const zip = new JSZip();
  const pluginFiles = generateGodotGunRigPluginFiles(preset, overrides);
  for (const [relPath, content] of Object.entries(pluginFiles)) {
    zip.file(relPath, content);
  }

  // Gun-only 3D positional audio for all weapon banks (strictly excludes walk footsteps & ambient tracks)
  for (const bankId of WEAPON_ORDER) {
    const unsuppressedPreset = resolveWeaponPreset(bankId, false);
    const suppressedPreset = resolveWeaponPreset(bankId, true);

    const gunshotStd = buildWavBlob('gunshot', unsuppressedPreset, 'concrete', 'none');
    const gunshotSup = buildWavBlob('gunshot', suppressedPreset, 'concrete', 'none');
    const recoil = buildWavBlob('recoil', unsuppressedPreset, 'concrete', 'none');
    const reload = buildWavBlob('reload', unsuppressedPreset, 'concrete', 'none');

    zip.file(`addons/gun-rig/assets/audio/${bankId}_gunshot.wav`, gunshotStd.bytes);
    zip.file(`addons/gun-rig/assets/audio/${bankId}_gunshot_suppressed.wav`, gunshotSup.bytes);
    zip.file(`addons/gun-rig/assets/audio/${recoil.filename}`, recoil.bytes);
    zip.file(`addons/gun-rig/assets/audio/${reload.filename}`, reload.bytes);
  }

  if (uploadedGlb && uploadedGlb.bytes.byteLength > 0) {
    zip.file(`addons/gun-rig/weapons/${uploadedGlb.filename}`, uploadedGlb.bytes);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipFilename = `gun-rig_godot4.7.2_${preset.id}_plugin.zip`;
  triggerDownload(zipBlob, zipFilename);
  return zipFilename;
}
