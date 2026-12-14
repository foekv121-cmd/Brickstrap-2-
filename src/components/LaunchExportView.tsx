import React, { useState } from 'react';
import { CheckCircle2, Download, ExternalLink, FolderArchive, Play } from 'lucide-react';
import { POPULAR_PLACES } from '../data/presets';
import { ClientMod, FastFlagItem, ShaderConfig } from '../types/launcher';
import { downloadModAndShaderBundle } from '../utils/exportBundle';
import { downloadProjectSourceZip } from '../utils/sourceExport';

interface LaunchExportViewProps {
  shader: ShaderConfig;
  mods: ClientMod[];
  flags: FastFlagItem[];
  selectedPlaceId: string;
  onChangePlaceId: (placeId: string) => void;
  launchStatus: string | null;
  onLaunchRoblox: () => void;
}

export const LaunchExportView: React.FC<LaunchExportViewProps> = ({
  shader,
  mods,
  flags,
  selectedPlaceId,
  onChangePlaceId,
  launchStatus,
  onLaunchRoblox,
}) => {
  const [exporting, setExporting] = useState(false);
  const [exportedOnce, setExportedOnce] = useState(false);
  const [exportingSource, setExportingSource] = useState(false);
  const [sourceFileCount, setSourceFileCount] = useState<number | null>(null);

  const activeMods = mods.filter((m) => m.enabled);
  const activeFlags = flags.filter((f) => f.enabled);
  const cleanPlaceId = selectedPlaceId.replace(/[^0-9]/g, '') || '189707';

  const handleDownloadPack = async () => {
    setExporting(true);
    try {
      await downloadModAndShaderBundle(shader, mods, flags, cleanPlaceId);
      setExportedOnce(true);
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadSource = async () => {
    setExportingSource(true);
    try {
      const count = await downloadProjectSourceZip();
      setSourceFileCount(count);
    } finally {
      setExportingSource(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-semibold text-slate-100">
            Launch & Export Profile
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Package your client-side mods, FastFlags, and custom shader preset, then launch straight into an experience.
          </p>
        </div>
      </div>

      {launchStatus && (
        <div className="rounded-xl bg-blue-600/10 border border-blue-500/40 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-blue-200">
            <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
            <span>{launchStatus}</span>
          </div>
          <a
            href={`https://www.roblox.com/games/${cleanPlaceId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-300 hover:text-white transition-colors"
          >
            <span>Open Experience Page</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Target Experience & Actions */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-xl bg-[#131822] border border-slate-800 p-6 space-y-5">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-100">
                Target Roblox Experience
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Pick a game or enter any Place ID to launch via the <span className="font-mono text-slate-300">roblox://</span> client protocol.
              </p>
            </div>

            <label className="block space-y-1.5 text-xs text-slate-300">
              <span>Place ID</span>
              <input
                type="text"
                value={selectedPlaceId}
                onChange={(e) => onChangePlaceId(e.target.value)}
                placeholder="189707"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0E14] border border-slate-700 font-mono tabular-nums text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {POPULAR_PLACES.map((place) => {
                const selected = cleanPlaceId === place.placeId;
                return (
                  <button
                    key={place.placeId}
                    type="button"
                    onClick={() => onChangePlaceId(place.placeId)}
                    className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-blue-600/15 border-blue-500 text-white'
                        : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{place.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                      {place.genre} · {place.placeId}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onLaunchRoblox}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Launch Roblox</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPack}
                disabled={exporting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B0E14] border border-slate-700 hover:border-slate-500 text-sm font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                <span>{exporting ? 'Building Bundle...' : 'Download Mod & Shader Pack (.zip)'}</span>
              </button>
            </div>

            {exportedOnce && (
              <p className="text-xs text-emerald-400">
                Bundle downloaded. Extract the Modifications folder into your local Bloxstrap or Roblox directory and load the .ini file in RoShade/ReShade.
              </p>
            )}
          </div>

          {/* GitHub Repository Source Export */}
          <div className="rounded-xl bg-[#131822] border border-slate-800 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-display font-semibold text-slate-100">
                  App Source Code for GitHub
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Download the full BrickStrap project (<span className="font-mono text-slate-300">src/</span>,{' '}
                  <span className="font-mono text-slate-300">package.json</span>, and{' '}
                  <span className="font-mono text-slate-300">.github/workflows/build.yml</span>) to push and build on GitHub.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadSource}
                disabled={exportingSource}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B0E14] border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <FolderArchive className="w-4 h-4" />
                <span>{exportingSource ? 'Zipping Source...' : 'Download GitHub Source (.zip)'}</span>
              </button>
            </div>
            {sourceFileCount !== null && (
              <p className="text-xs text-emerald-400 font-mono tabular-nums">
                Downloaded brickstrap-github-source.zip ({sourceFileCount} files). Unzip, push to GitHub, and run npm install &amp;&amp; npm run build.
              </p>
            )}
          </div>
        </div>

        {/* Right: Active Profile Summary */}
        <div className="lg:col-span-5 rounded-xl bg-[#131822] border border-slate-800 p-6 space-y-5">
          <h2 className="text-base font-display font-semibold text-slate-100">
            Active Launch Payload
          </h2>

          <div className="divide-y divide-slate-800 text-sm">
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-400">Shader Preset</span>
              <span className="font-medium text-slate-100">{shader.name}</span>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-400">Time & Lighting</span>
              <span className="font-mono tabular-nums text-slate-200">
                {String(Math.floor(shader.timeOfDay)).padStart(2, '0')}:
                {String(Math.floor((shader.timeOfDay % 1) * 60)).padStart(2, '0')} · {shader.lightingEngine}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-400">Active Client Mods</span>
              <span className="font-mono tabular-nums text-slate-200">{activeMods.length} enabled</span>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-400">Active FastFlags</span>
              <span className="font-mono tabular-nums text-slate-200">{activeFlags.length} flags</span>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-800">
            <div className="text-xs font-medium text-slate-400">Included Client Mods</div>
            {activeMods.length === 0 ? (
              <p className="text-xs text-slate-500">No client mods enabled. Stock Roblox assets will be used.</p>
            ) : (
              <ul className="space-y-1.5 max-h-48 overflow-y-auto">
                {activeMods.map((mod) => (
                  <li key={mod.id} className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-slate-200 truncate">{mod.name}</span>
                    <span className="font-mono text-slate-500 truncate max-w-[170px]">{mod.targetPath}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
