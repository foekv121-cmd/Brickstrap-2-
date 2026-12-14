import { useEffect, useState } from 'react';
import {
  DEFAULT_CLIENT_MODS,
  DEFAULT_FAST_FLAGS,
  DEFAULT_SHADER_PRESETS,
} from './data/presets';
import { ClientModsView } from './components/ClientModsView';
import { FastFlagsView } from './components/FastFlagsView';
import { LaunchExportView } from './components/LaunchExportView';
import { PatchRobloxFileView } from './components/PatchRobloxFileView';
import { ShaderStudioPanel } from './components/ShaderStudioPanel';
import { ShaderViewport3D } from './components/ShaderViewport3D';
import { ClientMod, FastFlagItem, ShaderConfig } from './types/launcher';

type WorkspaceTab = 'shaders' | 'mods' | 'flags' | 'patch' | 'launch';

const STORAGE_KEYS = {
  presets: 'brickstrap_shader_presets_v1',
  activeShader: 'brickstrap_active_shader_v1',
  mods: 'brickstrap_client_mods_v1',
  flags: 'brickstrap_fast_flags_v1',
  placeId: 'brickstrap_place_id_v1',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('shaders');
  const [presets, setPresets] = useState<ShaderConfig[]>(() =>
    loadJson(STORAGE_KEYS.presets, DEFAULT_SHADER_PRESETS),
  );
  const [shader, setShader] = useState<ShaderConfig>(() =>
    loadJson(STORAGE_KEYS.activeShader, DEFAULT_SHADER_PRESETS[0]),
  );
  const [mods, setMods] = useState<ClientMod[]>(() =>
    loadJson(STORAGE_KEYS.mods, DEFAULT_CLIENT_MODS),
  );
  const [flags, setFlags] = useState<FastFlagItem[]>(() =>
    loadJson(STORAGE_KEYS.flags, DEFAULT_FAST_FLAGS),
  );
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>(() =>
    localStorage.getItem(STORAGE_KEYS.placeId) || '189707',
  );
  const [launchStatus, setLaunchStatus] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.presets, JSON.stringify(presets));
    } catch {
      // Ignore storage quota errors
    }
  }, [presets]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.activeShader, JSON.stringify(shader));
    } catch {
      // Ignore storage quota errors
    }
  }, [shader]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.mods, JSON.stringify(mods));
    } catch {
      // Ignore storage quota errors
    }
  }, [mods]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.flags, JSON.stringify(flags));
    } catch {
      // Ignore storage quota errors
    }
  }, [flags]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.placeId, selectedPlaceId);
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedPlaceId]);

  const handleSelectPreset = (id: string) => {
    const found = presets.find((p) => p.id === id);
    if (found) {
      setShader({ ...found });
    }
  };

  const handleUpdateShader = (patch: Partial<ShaderConfig>) => {
    setShader((prev) => {
      const next = { ...prev, ...patch };
      if (prev.isCustom) {
        setPresets((list) => list.map((item) => (item.id === prev.id ? next : item)));
      }
      return next;
    });
  };

  const handleSaveAsCustom = (name: string) => {
    const id = `custom-shader-${Date.now()}`;
    const newPreset: ShaderConfig = {
      ...shader,
      id,
      name,
      description: 'Custom user-created shader profile.',
      isCustom: true,
    };
    setPresets((prev) => [newPreset, ...prev]);
    setShader(newPreset);
  };

  const handleDeleteCustom = (id: string) => {
    setPresets((prev) => {
      const remaining = prev.filter((p) => p.id !== id);
      if (shader.id === id && remaining.length > 0) {
        setShader({ ...remaining[0] });
      }
      return remaining;
    });
  };

  const handleResetCurrent = () => {
    const base =
      DEFAULT_SHADER_PRESETS.find((p) => p.id === shader.id) ||
      presets.find((p) => p.id === shader.id) ||
      DEFAULT_SHADER_PRESETS[0];
    setShader({ ...base });
  };

  const handleToggleMod = (id: string) => {
    setMods((prev) => prev.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m)));
  };

  const handleAddCustomMod = (mod: ClientMod) => {
    setMods((prev) => [mod, ...prev]);
  };

  const handleDeleteMod = (id: string) => {
    setMods((prev) => prev.filter((m) => m.id !== id));
  };

  const handleToggleFlag = (id: string) => {
    setFlags((prev) => prev.map((f) => (f.id === id ? { ...f, enabled: !f.enabled } : f)));
  };

  const handleUpdateFlagValue = (id: string, value: string) => {
    setFlags((prev) => prev.map((f) => (f.id === id ? { ...f, value } : f)));
  };

  const handleAddFlag = (flag: FastFlagItem) => {
    setFlags((prev) => [flag, ...prev]);
  };

  const handleDeleteFlag = (id: string) => {
    setFlags((prev) => prev.filter((f) => f.id !== id));
  };

  const handleApplyFlagProfile = (profile: 'ultra-shader' | 'max-fps') => {
    setFlags((prev) =>
      prev.map((flag) => {
        if (profile === 'ultra-shader') {
          if (flag.key === 'FFlagDebugForceFutureIsBrightPhase3') return { ...flag, value: 'true', enabled: true };
          if (flag.key === 'DFIntTextureQualityOverride') return { ...flag, value: '3', enabled: true };
          if (flag.key === 'FIntRenderShadowIntensity') return { ...flag, value: '90', enabled: true };
          if (flag.key === 'FFlagDebugGraphicsPreferD3D11') return { ...flag, value: 'true', enabled: true };
        } else {
          if (flag.key === 'DFIntTaskSchedulerTargetFps') return { ...flag, value: '360', enabled: true };
          if (flag.key === 'FIntRenderShadowIntensity') return { ...flag, value: '25', enabled: true };
          if (flag.key === 'FFlagDebugForceFutureIsBrightPhase3') return { ...flag, value: 'false', enabled: true };
        }
        return flag;
      }),
    );
  };

  const handleLaunchRoblox = () => {
    const cleanId = selectedPlaceId.replace(/[^0-9]/g, '') || '189707';
    const protocolUrl = `roblox://placeId=${cleanId}`;

    // Trigger protocol handler cleanly without window.open/window.alert
    const link = document.createElement('a');
    link.href = protocolUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    const enabledModsCount = mods.filter((m) => m.enabled).length;
    setLaunchStatus(
      `Sent launch signal for Place ${cleanId} with "${shader.name}" shader and ${enabledModsCount} client mods. If Roblox did not open in your browser, download the .zip pack below to apply locally.`,
    );
    setActiveTab('launch');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0E14] text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="h-14 px-6 border-b border-slate-800 bg-[#0B0E14] flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('shaders')}
          className="text-lg font-display font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          BrickStrap
        </button>

        {/* Zone 2: 4 concise single-line text navigation links */}
        <nav className="flex items-center gap-6 overflow-x-auto text-sm font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('shaders')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'shaders'
                ? 'border-blue-500 text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            Shader Studio
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mods')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'mods'
                ? 'border-blue-500 text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            Client Mods
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('flags')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'flags'
                ? 'border-blue-500 text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            FastFlags
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('patch')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'patch'
                ? 'border-blue-500 text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            APK & Files
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('launch')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'launch'
                ? 'border-blue-500 text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            Launch & Export
          </button>
        </nav>

        {/* Zone 3: 1 primary CTA */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={handleLaunchRoblox}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Launch Roblox
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 flex flex-col min-h-0">
        {activeTab === 'shaders' && (
          <div className="flex-1 flex flex-col lg:flex-row min-h-[calc(100vh-3.5rem)] lg:h-[calc(100vh-3.5rem)]">
            <ShaderViewport3D
              shader={shader}
              presets={presets}
              mods={mods}
              onSelectPreset={handleSelectPreset}
              onUpdateShader={handleUpdateShader}
            />
            <ShaderStudioPanel
              shader={shader}
              presets={presets}
              onSelectPreset={handleSelectPreset}
              onUpdateShader={handleUpdateShader}
              onSaveAsCustom={handleSaveAsCustom}
              onDeleteCustom={handleDeleteCustom}
              onResetCurrent={handleResetCurrent}
            />
          </div>
        )}

        {activeTab === 'mods' && (
          <div className="flex-1 overflow-y-auto">
            <ClientModsView
              mods={mods}
              onToggleMod={handleToggleMod}
              onAddCustomMod={handleAddCustomMod}
              onDeleteMod={handleDeleteMod}
            />
          </div>
        )}

        {activeTab === 'flags' && (
          <div className="flex-1 overflow-y-auto">
            <FastFlagsView
              flags={flags}
              shader={shader}
              onToggleFlag={handleToggleFlag}
              onUpdateFlagValue={handleUpdateFlagValue}
              onAddFlag={handleAddFlag}
              onDeleteFlag={handleDeleteFlag}
              onApplyFlagProfile={handleApplyFlagProfile}
            />
          </div>
        )}

        {activeTab === 'patch' && (
          <div className="flex-1 overflow-y-auto">
            <PatchRobloxFileView shader={shader} mods={mods} flags={flags} />
          </div>
        )}

        {activeTab === 'launch' && (
          <div className="flex-1 overflow-y-auto">
            <LaunchExportView
              shader={shader}
              mods={mods}
              flags={flags}
              selectedPlaceId={selectedPlaceId}
              onChangePlaceId={setSelectedPlaceId}
              launchStatus={launchStatus}
              onLaunchRoblox={handleLaunchRoblox}
            />
          </div>
        )}
      </main>
    </div>
  );
}
