import React, { useMemo, useState } from 'react';
import { Check, Copy, Plus, Search, Trash2 } from 'lucide-react';
import { FastFlagItem, FastFlagType, ShaderConfig } from '../types/launcher';
import { buildClientAppSettingsJson } from '../utils/exportBundle';

interface FastFlagsViewProps {
  flags: FastFlagItem[];
  shader: ShaderConfig;
  onToggleFlag: (id: string) => void;
  onUpdateFlagValue: (id: string, value: string) => void;
  onAddFlag: (flag: FastFlagItem) => void;
  onDeleteFlag: (id: string) => void;
  onApplyFlagProfile: (profile: 'ultra-shader' | 'max-fps') => void;
}

export const FastFlagsView: React.FC<FastFlagsViewProps> = ({
  flags,
  shader,
  onToggleFlag,
  onUpdateFlagValue,
  onAddFlag,
  onDeleteFlag,
  onApplyFlagProfile,
}) => {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [valInput, setValInput] = useState('true');
  const [typeInput, setTypeInput] = useState<FastFlagType>('boolean');
  const [catInput, setCatInput] = useState<FastFlagItem['category']>('Graphics');
  const [descInput, setDescInput] = useState('');
  const [copiedJson, setCopiedJson] = useState(false);

  const filteredFlags = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return flags;
    return flags.filter(
      (f) =>
        f.key.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q),
    );
  }, [flags, search]);

  const jsonOutput = useMemo(() => buildClientAppSettingsJson(flags, shader), [flags, shader]);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonOutput);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim()) return;
    onAddFlag({
      id: `custom-ff-${Date.now()}`,
      key: keyInput.trim(),
      value: valInput.trim(),
      type: typeInput,
      category: catInput,
      description: descInput.trim() || 'Custom client configuration flag.',
      enabled: true,
    });
    setKeyInput('');
    setValInput('true');
    setDescInput('');
    setShowAdd(false);
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-semibold text-slate-100">
            FastFlags & ClientAppSettings
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Configure Roblox engine flags for lighting, frame rate unlocking, and Direct3D shader compatibility.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onApplyFlagProfile('ultra-shader')}
            className="px-3.5 py-2 rounded-lg bg-[#131822] border border-slate-700 hover:border-slate-600 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Preset: Ultra Shader
          </button>
          <button
            type="button"
            onClick={() => onApplyFlagProfile('max-fps')}
            className="px-3.5 py-2 rounded-lg bg-[#131822] border border-slate-700 hover:border-slate-600 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Preset: Competitive FPS
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Flag</span>
          </button>
        </div>
      </div>

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="rounded-xl bg-[#131822] border border-slate-800 p-5 space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <label className="md:col-span-2 space-y-1.5 text-xs text-slate-300">
              <span>FastFlag Key</span>
              <input
                type="text"
                required
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="FFlagDebugForceFutureIsBrightPhase3"
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="space-y-1.5 text-xs text-slate-300">
              <span>Type</span>
              <select
                value={typeInput}
                onChange={(e) => setTypeInput(e.target.value as FastFlagType)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="boolean">Boolean</option>
                <option value="number">Number</option>
                <option value="string">String</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs text-slate-300">
              <span>Value</span>
              <input
                type="text"
                required
                value={valInput}
                onChange={(e) => setValInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <label className="flex-1 min-w-[240px] space-y-1.5 text-xs text-slate-300">
              <span>Description</span>
              <input
                type="text"
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
                placeholder="Explain what this flag overrides"
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="w-40 space-y-1.5 text-xs text-slate-300">
              <span>Category</span>
              <select
                value={catInput}
                onChange={(e) => setCatInput(e.target.value as FastFlagItem['category'])}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="Graphics">Graphics</option>
                <option value="Lighting">Lighting</option>
                <option value="Performance">Performance</option>
                <option value="Client UI">Client UI</option>
              </select>
            </label>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Save Flag
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Flags Table */}
        <div className="lg:col-span-2 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter FastFlags by key or description..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#131822] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="rounded-xl bg-[#131822] border border-slate-800 divide-y divide-slate-800 overflow-hidden">
            {filteredFlags.map((flag) => (
              <div
                key={flag.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-800/30 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>{flag.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{flag.type}</span>
                  </div>
                  <div className="text-sm font-mono font-medium text-slate-100 truncate">
                    {flag.key}
                  </div>
                  <p className="text-xs text-slate-400">{flag.description}</p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {flag.type === 'boolean' ? (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateFlagValue(flag.id, flag.value === 'true' ? 'false' : 'true')
                      }
                      className="px-3 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 font-mono text-xs text-slate-200 hover:border-slate-500 transition-colors cursor-pointer"
                    >
                      {flag.value}
                    </button>
                  ) : (
                    <input
                      type={flag.type === 'number' ? 'number' : 'text'}
                      value={flag.value}
                      onChange={(e) => onUpdateFlagValue(flag.id, e.target.value)}
                      className="w-24 px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 font-mono tabular-nums text-xs text-slate-100 text-right focus:outline-none focus:border-blue-500"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleFlag(flag.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      flag.enabled
                        ? 'bg-emerald-600/15 border-emerald-500/50 text-emerald-300'
                        : 'bg-[#0B0E14] border-slate-700 text-slate-400'
                    }`}
                  >
                    {flag.enabled ? 'Active' : 'Off'}
                  </button>

                  {flag.id.startsWith('custom-ff-') && (
                    <button
                      type="button"
                      onClick={() => onDeleteFlag(flag.id)}
                      aria-label={`Delete ${flag.key}`}
                      className="p-1.5 text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Live ClientAppSettings.json Output */}
        <div className="rounded-xl bg-[#131822] border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-100">
                ClientAppSettings.json
              </h2>
              <p className="text-xs text-slate-500">Auto-synced with Shader Lighting</p>
            </div>
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedJson ? 'Copied' : 'Copy JSON'}</span>
            </button>
          </div>
          <pre className="p-3.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-[11px] leading-relaxed text-slate-300 font-mono overflow-x-auto max-h-[460px] overflow-y-auto">
            {jsonOutput}
          </pre>
        </div>
      </div>
    </div>
  );
};
