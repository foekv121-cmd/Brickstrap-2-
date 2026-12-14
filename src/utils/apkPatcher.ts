import JSZip from 'jszip';
import { ClientMod, FastFlagItem, ShaderConfig } from '../types/launcher';
import { alignZipStoreEntries, ApkCertInfo, generateAndroidAwareZip, signApkV1AndV2 } from './apkSigner';
import { buildClientAppSettingsJson, buildGlslSnippet, buildReShadeIni } from './exportBundle';

export interface ApkInspection {
  fileName: string;
  fileSizeBytes: number;
  entryCount: number;
  hasManifest: boolean;
  hasResourcesArsc: boolean;
  hasAssetsFolder: boolean;
  abis: string[];
  hadExistingSignature: boolean;
}

export interface ApkBuildResult {
  inspection: ApkInspection;
  outputFileName: string;
  signed: boolean;
  apkBlob: Blob;
  injectedFiles: string[];
  fingerprintSha256?: string;
  certificatePem?: string;
  privateKeyPem?: string;
}

function mapModPathToApkAsset(targetPath: string): string {
  const clean = targetPath.replace(/^\/+/, '');
  if (clean.startsWith('assets/')) return clean;
  if (clean.startsWith('PlatformContent/pc/')) {
    return `assets/${clean.replace('PlatformContent/pc/', 'PlatformContent/android/')}`;
  }
  return `assets/${clean}`;
}

export function inspectLoadedApk(
  zip: JSZip,
  fileName: string,
  fileSizeBytes: number,
): ApkInspection {
  let entryCount = 0;
  let hasManifest = false;
  let hasResourcesArsc = false;
  let hasAssetsFolder = false;
  let hadExistingSignature = false;
  const abiSet = new Set<string>();

  zip.forEach((relPath, obj) => {
    if (obj.dir) return;
    entryCount++;
    if (relPath === 'AndroidManifest.xml') hasManifest = true;
    if (relPath === 'resources.arsc') hasResourcesArsc = true;
    if (relPath.startsWith('assets/')) hasAssetsFolder = true;
    if (/^META-INF\/.*\.(SF|RSA|DSA|EC)$/i.test(relPath)) {
      hadExistingSignature = true;
    }
    const libMatch = relPath.match(/^lib\/([^/]+)\//);
    if (libMatch) abiSet.add(libMatch[1]);
  });

  return {
    fileName,
    fileSizeBytes,
    entryCount,
    hasManifest,
    hasResourcesArsc,
    hasAssetsFolder,
    abis: Array.from(abiSet).sort(),
    hadExistingSignature,
  };
}

export async function inspectApkFile(file: File): Promise<ApkInspection> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  return inspectLoadedApk(zip, file.name, file.size);
}

export async function buildPatchedApk(
  file: File,
  shader: ShaderConfig,
  mods: ClientMod[],
  flags: FastFlagItem[],
  options: {
    signApk: boolean;
    certInfo: ApkCertInfo;
    onProgress?: (stage: string, pct: number) => void;
  },
): Promise<ApkBuildResult> {
  options.onProgress?.('Reading APK archive...', 6);
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const inspection = inspectLoadedApk(zip, file.name, file.size);

  options.onProgress?.('Injecting Roblox Android shaders & ClientAppSettings...', 12);
  const injectedFiles: string[] = [];

  // 1. Inject ClientAppSettings.json (Roblox Android reads assets/ClientSettings/ClientAppSettings.json)
  const settingsJson = buildClientAppSettingsJson(flags, shader);
  zip.file('assets/ClientSettings/ClientAppSettings.json', settingsJson, {
    compression: 'DEFLATE',
  });
  injectedFiles.push('assets/ClientSettings/ClientAppSettings.json');

  // 2. Inject Android shader profile, GLSL, and ReShade config
  zip.file('assets/shaders/brickstrap_shader.json', JSON.stringify(shader, null, 2), {
    compression: 'DEFLATE',
  });
  zip.file('assets/shaders/custom_postprocess.glsl', buildGlslSnippet(shader), {
    compression: 'DEFLATE',
  });
  zip.file(
    `assets/shaders/${shader.name.replace(/[^a-z0-9_-]/gi, '_')}.ini`,
    buildReShadeIni(shader),
    { compression: 'DEFLATE' },
  );
  injectedFiles.push(
    'assets/shaders/brickstrap_shader.json',
    'assets/shaders/custom_postprocess.glsl',
  );

  // 3. Inject active client-side mods mapped to Android assets/ paths
  const activeMods = mods.filter((m) => m.enabled);
  for (const mod of activeMods) {
    const apkPath = mapModPathToApkAsset(mod.targetPath);
    if (mod.fileDataUrl && mod.fileDataUrl.includes(',')) {
      const base64 = mod.fileDataUrl.split(',')[1];
      const isMedia = /\.(ogg|mp3|wav|png|jpg|jpeg|webp)$/i.test(apkPath);
      zip.file(apkPath, base64, {
        base64: true,
        compression: isMedia ? 'STORE' : 'DEFLATE',
      });
      injectedFiles.push(apkPath);
    } else {
      const markerPath = `${apkPath}.brickstrap.json`;
      zip.file(
        markerPath,
        JSON.stringify(
          {
            mod: mod.name,
            category: mod.category,
            targetPath: apkPath,
            author: mod.author,
          },
          null,
          2,
        ),
        { compression: 'DEFLATE' },
      );
      injectedFiles.push(markerPath);
    }
  }

  zip.file(
    'assets/brickstrap_manifest.json',
    JSON.stringify(
      {
        launcher: 'BrickStrap APK Patcher',
        shader: shader.name,
        lightingEngine: shader.lightingEngine,
        timeOfDay: shader.timeOfDay,
        injectedAt: new Date().toISOString(),
        modsCount: activeMods.length,
      },
      null,
      2,
    ),
    { compression: 'DEFLATE' },
  );
  injectedFiles.push('assets/brickstrap_manifest.json');

  const baseName = file.name.replace(/\.apk$/i, '');

  if (options.signApk) {
    const signed = await signApkV1AndV2(zip, options.certInfo, options.onProgress);
    return {
      inspection,
      outputFileName: `${baseName}_brickstrap_signed.apk`,
      signed: true,
      apkBlob: signed.signedBlob,
      injectedFiles,
      fingerprintSha256: signed.fingerprintSha256,
      certificatePem: signed.certificatePem,
      privateKeyPem: signed.privateKeyPem,
    };
  }

  // Unsigned APK mode: strip old signatures, align STORE entries, and export clean unsigned APK
  options.onProgress?.('Stripping old signatures for external signing...', 55);
  const toRemove: string[] = [];
  zip.forEach((relPath) => {
    if (
      relPath === 'META-INF/MANIFEST.MF' ||
      /^META-INF\/.*\.(SF|RSA|DSA|EC)$/i.test(relPath)
    ) {
      toRemove.push(relPath);
    }
  });
  for (const p of toRemove) zip.remove(p);

  options.onProgress?.('Aligning & building unsigned APK...', 85);
  const rawZip = await generateAndroidAwareZip(zip);
  const { entriesSection, cdSection, eocdSection } = alignZipStoreEntries(rawZip);
  const alignedBytes = new Uint8Array(
    entriesSection.length + cdSection.length + eocdSection.length,
  );
  alignedBytes.set(entriesSection, 0);
  alignedBytes.set(cdSection, entriesSection.length);
  alignedBytes.set(eocdSection, entriesSection.length + cdSection.length);

  const unsignedBlob = new Blob([alignedBytes], {
    type: 'application/vnd.android.package-archive',
  });

  options.onProgress?.('Unsigned APK ready.', 100);
  return {
    inspection,
    outputFileName: `${baseName}_brickstrap_unsigned.apk`,
    signed: false,
    apkBlob: unsignedBlob,
    injectedFiles,
  };
}

export async function createSampleRobloxApkFile(): Promise<File> {
  const zip = new JSZip();
  zip.file(
    'AndroidManifest.xml',
    new TextEncoder().encode('<?xml version="1.0" encoding="utf-8"?><manifest package="com.roblox.client" />'),
  );
  zip.file('resources.arsc', new Uint8Array([0x02, 0x00, 0x0c, 0x00, 0x00, 0x00, 0x00, 0x00]), {
    compression: 'STORE',
  });
  zip.file('classes.dex', new Uint8Array([0x64, 0x65, 0x78, 0x0a, 0x30, 0x33, 0x35, 0x00]));
  zip.file('lib/arm64-v8a/libroblox.so', new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]), {
    compression: 'STORE',
  });
  zip.file('assets/content/fonts/families/BuilderSans.json', '{"name":"BuilderSans"}');
  zip.file('META-INF/MANIFEST.MF', 'Manifest-Version: 1.0\r\n\r\n');
  zip.file('META-INF/CERT.SF', 'Signature-Version: 1.0\r\n\r\n');
  zip.file('META-INF/CERT.RSA', new Uint8Array([0x30, 0x82, 0x01, 0x00]));

  const blob = await zip.generateAsync({ type: 'blob' });
  return new File([blob], 'Roblox_Client_Sample.apk', {
    type: 'application/vnd.android.package-archive',
  });
}
