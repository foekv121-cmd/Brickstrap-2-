import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCode2,
  FileUp,
  KeyRound,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { ClientMod, FastFlagItem, ShaderConfig } from '../types/launcher';
import {
  ApkBuildResult,
  buildPatchedApk,
  createSampleRobloxApkFile,
} from '../utils/apkPatcher';
import {
  buildStandaloneShaderRbxmx,
  PatchedFileResult,
  patchUploadedRobloxFile,
} from '../utils/robloxFilePatcher';

interface PatchRobloxFileViewProps {
  shader: ShaderConfig;
  mods: ClientMod[];
  flags: FastFlagItem[];
}

const SAMPLE_RBXLX = `<roblox version="4">
  <External>null</External>
  <External>nil</External>
  <Item class="Workspace" referent="RBX001">
    <Properties>
      <string name="Name">Workspace</string>
    </Properties>
  </Item>
  <Item class="Lighting" referent="RBX002">
    <Properties>
      <string name="Name">Lighting</string>
      <float name="ClockTime">14</float>
      <float name="Brightness">2</float>
      <token name="Technology">1</token>
    </Properties>
  </Item>
  <Item class="StarterPlayer" referent="RBX003">
    <Properties>
      <string name="Name">StarterPlayer</string>
    </Properties>
    <Item class="StarterPlayerScripts" referent="RBX004">
      <Properties>
        <string name="Name">StarterPlayerScripts</string>
      </Properties>
    </Item>
  </Item>
</roblox>`;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const PatchRobloxFileView: React.FC<PatchRobloxFileViewProps> = ({
  shader,
  mods,
  flags,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Signing & injection options
  const [signApk, setSignApk] = useState(true);
  const [certCommonName, setCertCommonName] = useState('BrickStrap Modder');
  const [certOrg, setCertOrg] = useState('BrickStrap Studio');
  const [certAlias, setCertAlias] = useState('BRICK');
  const [includeLuaScript, setIncludeLuaScript] = useState(true);

  // Processing state
  const [processing, setProcessing] = useState(false);
  const [progressStage, setProgressStage] = useState<string>('');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Results (either APK or Place/Client file)
  const [apkResult, setApkResult] = useState<ApkBuildResult | null>(null);
  const [fileResult, setFileResult] = useState<PatchedFileResult | null>(null);
  const [lastUploadedApkFile, setLastUploadedApkFile] = useState<File | null>(null);

  const processApkFile = async (file: File, overrideSign?: boolean) => {
    const shouldSign = overrideSign ?? signApk;
    setProcessing(true);
    setErrorMsg(null);
    setFileResult(null);
    setLastUploadedApkFile(file);
    setProgressStage('Opening APK...');
    setProgressPct(5);

    try {
      const built = await buildPatchedApk(file, shader, mods, flags, {
        signApk: shouldSign,
        certInfo: {
          commonName: certCommonName,
          organization: certOrg,
          alias: certAlias,
        },
        onProgress: (stage, pct) => {
          setProgressStage(stage);
          setProgressPct(pct);
        },
      });
      setApkResult(built);
    } catch (err) {
      setApkResult(null);
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to patch or sign the APK file.',
      );
    } finally {
      setProcessing(false);
    }
  };

  const processAnyFile = async (file: File) => {
    if (file.name.toLowerCase().endsWith('.apk')) {
      await processApkFile(file);
      return;
    }

    setProcessing(true);
    setErrorMsg(null);
    setApkResult(null);
    setLastUploadedApkFile(null);
    try {
      const patched = await patchUploadedRobloxFile(
        file,
        shader,
        mods,
        flags,
        includeLuaScript,
      );
      setFileResult(patched);
    } catch (err) {
      setFileResult(null);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to patch the uploaded file.');
    } finally {
      setProcessing(false);
    }
  };

  const handleTestSampleApk = async () => {
    const sampleApk = await createSampleRobloxApkFile();
    await processApkFile(sampleApk);
  };

  const handleTestSamplePlace = async () => {
    const samplePlace = new File([SAMPLE_RBXLX], 'MyRobloxPlace.rbxlx', {
      type: 'application/xml',
    });
    await processAnyFile(samplePlace);
  };

  const handleDownloadKeyPair = () => {
    if (!apkResult?.certificatePem || !apkResult?.privateKeyPem) return;
    const bundle = `${apkResult.certificatePem}\n${apkResult.privateKeyPem}`;
    triggerDownload(
      new Blob([bundle], { type: 'application/x-pem-file' }),
      `${certAlias.toLowerCase() || 'brickstrap'}_signing_key.pem`,
    );
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-semibold text-slate-100">
            Roblox APK & File Patcher
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Drop a Roblox <span className="font-mono text-slate-200">.apk</span> to inject your{' '}
            <span className="text-slate-200 font-medium">{shader.name}</span> shader and client mods,
            then export it signed (v1 + v2) or unsigned to sign with your own keystore.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleTestSampleApk}
            disabled={processing}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#131822] border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Smartphone className="w-4 h-4" />
            <span>Test Sample .apk</span>
          </button>
          <button
            type="button"
            onClick={handleTestSamplePlace}
            disabled={processing}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#131822] border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            <span>Test Sample .rbxlx</span>
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                buildStandaloneShaderRbxmx(shader, includeLuaScript),
                `BrickStrap_${shader.name.replace(/[^a-z0-9_-]/gi, '_')}.rbxmx`,
              )
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export .rbxmx</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Drop Zone & APK Signing Config */}
        <div className="lg:col-span-5 space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void processAnyFile(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`rounded-xl border border-dashed p-7 text-center space-y-3 transition-colors cursor-pointer ${
              dragOver
                ? 'border-blue-500 bg-blue-600/10'
                : 'border-slate-700 bg-[#131822] hover:border-slate-600'
            }`}
          >
            <div className="w-11 h-11 rounded-lg bg-[#0B0E14] border border-slate-800 flex items-center justify-center mx-auto text-blue-400">
              <FileUp className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-display font-semibold text-slate-100">
                {processing ? progressStage || 'Processing file...' : 'Drop Roblox .apk or Place File'}
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Supports Android <span className="font-mono text-slate-200">.apk</span>, Studio{' '}
                <span className="font-mono text-slate-300">.rbxlx / .rbxmx / .rbxl</span>, or client{' '}
                <span className="font-mono text-slate-300">.zip</span>
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".apk,.rbxlx,.rbxmx,.rbxl,.rbxm,.zip,.exe"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void processAnyFile(file);
                e.target.value = '';
              }}
            />
          </div>

          {processing && (
            <div className="rounded-xl bg-[#131822] border border-slate-800 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">{progressStage}</span>
                <span className="font-mono tabular-nums text-blue-400">{progressPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#0B0E14] overflow-hidden">
                <div
                  className="h-full bg-blue-500 transition-all duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* APK Signing Settings */}
          <div className="rounded-xl bg-[#131822] border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-400" />
                <h2 className="text-sm font-display font-semibold text-slate-100">
                  APK Signing Output
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#0B0E14] border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setSignApk(true);
                  if (lastUploadedApkFile) void processApkFile(lastUploadedApkFile, true);
                }}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  signApk ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sign APK (v1 + v2)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSignApk(false);
                  if (lastUploadedApkFile) void processApkFile(lastUploadedApkFile, false);
                }}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  !signApk ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Unsigned APK
              </button>
            </div>

            {signApk ? (
              <div className="space-y-3 pt-1">
                <p className="text-xs text-slate-400 leading-relaxed">
                  Signs the patched APK directly in your browser using an RSA-2048 X.509 certificate
                  with both JAR v1 (<span className="font-mono text-slate-300">META-INF</span>) and
                  APK Signature Scheme v2 (<span className="font-mono text-slate-300">APK Sig Block 42</span>).
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs text-slate-300">
                    <span>Signer Name (CN)</span>
                    <input
                      type="text"
                      value={certCommonName}
                      onChange={(e) => setCertCommonName(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-slate-300">
                    <span>Key Alias</span>
                    <input
                      type="text"
                      value={certAlias}
                      maxLength={8}
                      onChange={(e) => setCertAlias(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </label>
                </div>
                <label className="block space-y-1 text-xs text-slate-300">
                  <span>Organization</span>
                  <input
                    type="text"
                    value={certOrg}
                    onChange={(e) => setCertOrg(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </label>
              </div>
            ) : (
              <p className="text-xs text-slate-400 leading-relaxed">
                Strips the original signature, aligns <span className="font-mono text-slate-300">resources.arsc</span> on
                4-byte boundaries, and exports an unsigned <span className="font-mono text-slate-300">.apk</span> ready
                for <span className="font-mono text-slate-300">apksigner</span>,{' '}
                <span className="font-mono text-slate-300">uber-apk-signer</span>, or MT Manager.
              </p>
            )}

            <label className="flex items-start gap-2.5 pt-3 border-t border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={includeLuaScript}
                onChange={(e) => setIncludeLuaScript(e.target.checked)}
                className="mt-0.5 rounded border-slate-700 bg-[#0B0E14] text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs text-slate-400 leading-relaxed">
                When patching <span className="font-mono text-slate-300">.rbxlx</span> places, also inject{' '}
                <span className="font-mono text-slate-300">BrickStrapClientShader</span> LocalScript.
              </span>
            </label>
          </div>
        </div>

        {/* Right: Output Card */}
        <div className="lg:col-span-7">
          {errorMsg && (
            <div className="rounded-xl bg-red-600/10 border border-red-500/40 p-5 text-sm text-red-200">
              {errorMsg}
            </div>
          )}

          {!apkResult && !fileResult && !errorMsg && (
            <div className="rounded-xl bg-[#131822] border border-slate-800 p-8 space-y-4">
              <div className="flex items-center gap-2.5 text-slate-200">
                <FileCode2 className="w-5 h-5 text-blue-400" />
                <h2 className="text-base font-display font-semibold">
                  How APK Shader & Mod Patching Works
                </h2>
              </div>
              <div className="divide-y divide-slate-800 text-sm text-slate-400">
                <div className="py-3">
                  <div className="font-medium text-slate-200">
                    1. Injects Shader & FastFlags inside assets/
                  </div>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Writes <span className="font-mono text-slate-300">assets/ClientSettings/ClientAppSettings.json</span>{' '}
                    (Future lighting, FPS unlocker, sky & shadow overrides), shader profiles under{' '}
                    <span className="font-mono text-slate-300">assets/shaders/</span>, and maps all enabled client
                    mods into <span className="font-mono text-slate-300">assets/PlatformContent/android/</span> and{' '}
                    <span className="font-mono text-slate-300">assets/content/</span>.
                  </p>
                </div>
                <div className="py-3">
                  <div className="font-medium text-slate-200">
                    2. Aligns resources & Builds Signed or Unsigned APK
                  </div>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Strips stale <span className="font-mono text-slate-300">META-INF</span> signatures, keeps{' '}
                    <span className="font-mono text-slate-300">resources.arsc</span> uncompressed and 4-byte aligned,
                    and either signs the APK directly with v1 + v2 signatures or gives you the clean unsigned{' '}
                    <span className="font-mono text-slate-300">.apk</span> to sign yourself.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* APK Result */}
          {apkResult && (
            <div className="rounded-xl bg-[#131822] border border-slate-800 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <h2 className="text-base font-display font-semibold text-slate-100 truncate">
                      {apkResult.outputFileName}
                    </h2>
                    <p className="text-xs text-slate-400 font-mono tabular-nums">
                      {apkResult.signed ? 'Signed APK (v1 JAR + v2 Sig Block)' : 'Unsigned Aligned APK'} ·{' '}
                      {formatBytes(apkResult.apkBlob.size)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {apkResult.certificatePem && (
                    <button
                      type="button"
                      onClick={handleDownloadKeyPair}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Save Key (.pem)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => triggerDownload(apkResult.apkBlob, apkResult.outputFileName)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>{apkResult.signed ? 'Download Signed APK' : 'Download Unsigned APK'}</span>
                  </button>
                </div>
              </div>

              {/* APK Inspection Stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-lg bg-[#0B0E14] border border-slate-800 px-3.5 py-2.5">
                  <div className="text-[11px] text-slate-500">APK Entries</div>
                  <div className="text-sm font-mono tabular-nums font-semibold text-slate-100 mt-0.5">
                    {apkResult.inspection.entryCount}
                  </div>
                </div>
                <div className="rounded-lg bg-[#0B0E14] border border-slate-800 px-3.5 py-2.5">
                  <div className="text-[11px] text-slate-500">Native ABIs</div>
                  <div className="text-sm font-mono font-semibold text-slate-100 mt-0.5 truncate">
                    {apkResult.inspection.abis.length > 0 ? apkResult.inspection.abis.join(', ') : 'Universal'}
                  </div>
                </div>
                <div className="rounded-lg bg-[#0B0E14] border border-slate-800 px-3.5 py-2.5">
                  <div className="text-[11px] text-slate-500">Injected Assets</div>
                  <div className="text-sm font-mono tabular-nums font-semibold text-slate-100 mt-0.5">
                    {apkResult.injectedFiles.length} files
                  </div>
                </div>
                <div className="rounded-lg bg-[#0B0E14] border border-slate-800 px-3.5 py-2.5">
                  <div className="text-[11px] text-slate-500">Signing Status</div>
                  <div className="text-sm font-medium text-emerald-400 mt-0.5">
                    {apkResult.signed ? 'v1 + v2 Signed' : 'Ready to Sign'}
                  </div>
                </div>
              </div>

              {apkResult.fingerprintSha256 && (
                <div className="rounded-lg bg-[#0B0E14] border border-slate-800 px-4 py-3 space-y-1">
                  <div className="text-[11px] text-slate-500">Certificate SHA-256 Fingerprint</div>
                  <div className="text-[11px] font-mono text-slate-300 break-all">
                    {apkResult.fingerprintSha256}
                  </div>
                </div>
              )}

              {!apkResult.signed && (
                <div className="rounded-lg bg-[#0B0E14] border border-slate-800 px-4 py-3 space-y-1.5 text-xs text-slate-400">
                  <div className="font-medium text-slate-200">Sign externally with Android apksigner:</div>
                  <code className="block font-mono text-[11px] text-blue-300 overflow-x-auto">
                    apksigner sign --ks my-release-key.jks --out Roblox_final.apk {apkResult.outputFileName}
                  </code>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-400">
                  Files Added / Patched Inside APK
                </div>
                <div className="rounded-lg bg-[#0B0E14] border border-slate-800 divide-y divide-slate-800 max-h-56 overflow-y-auto">
                  {apkResult.injectedFiles.map((path) => (
                    <div key={path} className="px-4 py-2 text-xs font-mono text-slate-300">
                      {path}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Non-APK Place/Archive Result */}
          {fileResult && (
            <div className="rounded-xl bg-[#131822] border border-slate-800 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <h2 className="text-base font-display font-semibold text-slate-100 truncate">
                      Patched: {fileResult.outputFileName}
                    </h2>
                    <p className="text-xs text-slate-400 truncate">
                      Source: {fileResult.originalName}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => triggerDownload(fileResult.downloadBlob, fileResult.outputFileName)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Patched File</span>
                </button>
              </div>

              {fileResult.notes && (
                <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-4 py-3 leading-relaxed">
                  {fileResult.notes}
                </p>
              )}

              <div className="divide-y divide-slate-800 rounded-lg bg-[#0B0E14] border border-slate-800">
                {fileResult.changes.map((c, idx) => (
                  <div
                    key={idx}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium text-blue-300 shrink-0">{c.section}</span>
                    <span className="text-slate-300 font-mono text-[11px] sm:text-right">{c.detail}</span>
                  </div>
                ))}
              </div>

              {fileResult.previewXml && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-400">Patched XML Preview</div>
                  <pre className="p-3.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-[11px] leading-relaxed text-slate-300 font-mono overflow-x-auto max-h-[260px] overflow-y-auto">
                    {fileResult.previewXml}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
