import React, { useState } from 'react';
import { Check, Code2, Copy, Download, Plus, RotateCcw, Sliders, SunMoon, Trash2 } from 'lucide-react';
import { LightingEngineMode, ShaderConfig } from '../types/launcher';
import { buildGlslSnippet, buildReShadeIni } from '../utils/exportBundle';

interface ShaderStudioPanelProps {
  shader: ShaderConfig;
  presets: ShaderConfig[];
  onSelectPreset: (id: string) => void;
  onUpdateShader: (patch: Partial<ShaderConfig>) => void;
  onSaveAsCustom: (name: string) => void;
  onDeleteCustom: (id: string) => void;
  onResetCurrent: () => void;
}

type InspectorTab = 'atmosphere' | 'effects' | 'code';

interface SliderRowProps {
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({ label, valueText, value, min, max, step, onChange }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between text-xs">
      <span className="text-slate-300 font-medium">{label}</span>
      <span className="font-mono tabular-nums text-slate-400">{valueText}</span>
    </div>
    <input
      type="range"
      className="studio-slider"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
    />
  </div>
);

function formatClock(hours: number): string {
  const h = Math.floor(((hours % 24) + 24) % 24);
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const ShaderStudioPanel: React.FC<ShaderStudioPanelProps> = ({
  shader,
  presets,
  onSelectPreset,
  onUpdateShader,
  onSaveAsCustom,
  onDeleteCustom,
  onResetCurrent,
}) => {
  const [tab, setTab] = useState<InspectorTab>('atmosphere');
  const [creatingCustom, setCreatingCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [codeFormat, setCodeFormat] = useState<'ini' | 'glsl'>('ini');
  const [copied, setCopied] = useState(false);

  const handleSaveCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customName.trim();
    if (!trimmed) return;
    onSaveAsCustom(trimmed);
    setCustomName('');
    setCreatingCustom(false);
  };

  const generatedCode = codeFormat === 'ini' ? buildReShadeIni(shader) : buildGlslSnippet(shader);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored if denied
    }
  };

  const handleDownloadIni = () => {
    const content = codeFormat === 'ini' ? buildReShadeIni(shader) : buildGlslSnippet(shader);
    const ext = codeFormat === 'ini' ? 'ini' : 'glsl';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${shader.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="w-full lg:w-[376px] shrink-0 bg-[#131822] border-t lg:border-t-0 lg:border-l border-slate-800 flex flex-col h-full overflow-hidden">
      {/* Preset Selector & Save Custom */}
      <div className="p-4 border-b border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-display font-semibold text-slate-100">Shader Presets</h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onResetCurrent}
              title="Reset current shader adjustments"
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => setCreatingCustom((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save New</span>
            </button>
          </div>
        </div>

        {creatingCustom && (
          <form onSubmit={handleSaveCustom} className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="e.g. Purple Rain Night"
              className="flex-1 min-w-0 px-3 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              autoFocus
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-md bg-slate-100 text-slate-900 text-xs font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Save
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 gap-1.5 max-h-[132px] overflow-y-auto pr-0.5">
          {presets.map((preset) => {
            const active = preset.id === shader.id;
            return (
              <div
                key={preset.id}
                className={`group flex items-center justify-between rounded-md border px-2.5 py-2 transition-colors ${
                  active
                    ? 'bg-blue-600/15 border-blue-500/60 text-white'
                    : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="text-xs font-medium truncate">{preset.name}</div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                    {formatClock(preset.timeOfDay)} · {preset.lightingEngine}
                  </div>
                </button>
                {preset.isCustom && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustom(preset.id)}
                    aria-label={`Delete ${preset.name}`}
                    className="ml-1 p-1 text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Inspector Section Tabs */}
      <div className="px-4 pt-3 pb-2 border-b border-slate-800">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0E14] border border-slate-800">
          <button
            type="button"
            onClick={() => setTab('atmosphere')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'atmosphere' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <SunMoon className="w-3.5 h-3.5" />
            <span>Sky & Night</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('effects')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'effects' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Color & FX</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('code')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'code' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Shader File</span>
          </button>
        </div>
      </div>

      {/* Scrollable Inspector Controls */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {tab === 'atmosphere' && (
          <>
            <SliderRow
              label="Time of Day"
              valueText={formatClock(shader.timeOfDay)}
              value={shader.timeOfDay}
              min={0}
              max={23.9}
              step={0.1}
              onChange={(timeOfDay) => onUpdateShader({ timeOfDay })}
            />

            <div className="space-y-1.5">
              <div className="text-xs text-slate-300 font-medium">Lighting Technology</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['Future', 'ShadowMap', 'Voxel'] as LightingEngineMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdateShader({ lightingEngine: mode })}
                    className={`py-1.5 px-2 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                      shader.lightingEngine === mode
                        ? 'bg-blue-600/20 border-blue-500 text-blue-200'
                        : 'bg-[#0B0E14] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <SliderRow
              label="Sun / Moon Light"
              valueText={shader.sunIntensity.toFixed(2)}
              value={shader.sunIntensity}
              min={0.05}
              max={2.4}
              step={0.05}
              onChange={(sunIntensity) => onUpdateShader({ sunIntensity })}
            />

            <SliderRow
              label="Ambient Sky Fill"
              valueText={shader.ambientIntensity.toFixed(2)}
              value={shader.ambientIntensity}
              min={0.05}
              max={1.4}
              step={0.05}
              onChange={(ambientIntensity) => onUpdateShader({ ambientIntensity })}
            />

            <SliderRow
              label="Night Starfield"
              valueText={`${Math.round(shader.starsIntensity * 100)}%`}
              value={shader.starsIntensity}
              min={0}
              max={1}
              step={0.05}
              onChange={(starsIntensity) => onUpdateShader({ starsIntensity })}
            />

            <SliderRow
              label="Atmospheric Fog"
              valueText={shader.fogDensity.toFixed(3)}
              value={shader.fogDensity}
              min={0}
              max={0.055}
              step={0.001}
              onChange={(fogDensity) => onUpdateShader({ fogDensity })}
            />

            <div className="pt-2 border-t border-slate-800 space-y-3">
              <div className="text-xs font-medium text-slate-300">Sky & Fog Palette</div>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1 text-[11px] text-slate-400 cursor-pointer">
                  <span>Sky Zenith</span>
                  <input
                    type="color"
                    value={shader.skyTopColor}
                    onChange={(e) => onUpdateShader({ skyTopColor: e.target.value })}
                    className="block w-full h-8 rounded bg-[#0B0E14] border border-slate-800 p-0.5 cursor-pointer"
                  />
                </label>
                <label className="space-y-1 text-[11px] text-slate-400 cursor-pointer">
                  <span>Horizon</span>
                  <input
                    type="color"
                    value={shader.skyHorizonColor}
                    onChange={(e) => onUpdateShader({ skyHorizonColor: e.target.value })}
                    className="block w-full h-8 rounded bg-[#0B0E14] border border-slate-800 p-0.5 cursor-pointer"
                  />
                </label>
                <label className="space-y-1 text-[11px] text-slate-400 cursor-pointer">
                  <span>Fog Tint</span>
                  <input
                    type="color"
                    value={shader.fogColor}
                    onChange={(e) => onUpdateShader({ fogColor: e.target.value })}
                    className="block w-full h-8 rounded bg-[#0B0E14] border border-slate-800 p-0.5 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </>
        )}

        {tab === 'effects' && (
          <>
            <SliderRow
              label="Exposure"
              valueText={shader.exposure.toFixed(2)}
              value={shader.exposure}
              min={0.4}
              max={1.8}
              step={0.02}
              onChange={(exposure) => onUpdateShader({ exposure })}
            />

            <SliderRow
              label="Contrast"
              valueText={shader.contrast.toFixed(2)}
              value={shader.contrast}
              min={0.6}
              max={1.7}
              step={0.02}
              onChange={(contrast) => onUpdateShader({ contrast })}
            />

            <SliderRow
              label="Saturation"
              valueText={shader.saturation.toFixed(2)}
              value={shader.saturation}
              min={0}
              max={1.8}
              step={0.02}
              onChange={(saturation) => onUpdateShader({ saturation })}
            />

            <SliderRow
              label="Color Temperature"
              valueText={shader.temperature >= 0 ? `+${shader.temperature.toFixed(2)}` : shader.temperature.toFixed(2)}
              value={shader.temperature}
              min={-1}
              max={1}
              step={0.02}
              onChange={(temperature) => onUpdateShader({ temperature })}
            />

            <div className="pt-2 border-t border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">Custom Color Filter</span>
                <input
                  type="color"
                  value={shader.tintColor}
                  onChange={(e) => onUpdateShader({ tintColor: e.target.value })}
                  className="w-8 h-6 rounded bg-[#0B0E14] border border-slate-800 p-0.5 cursor-pointer"
                />
              </div>
              <SliderRow
                label="Filter Blend"
                valueText={`${Math.round(shader.tintStrength * 100)}%`}
                value={shader.tintStrength}
                min={0}
                max={0.5}
                step={0.01}
                onChange={(tintStrength) => onUpdateShader({ tintStrength })}
              />
            </div>

            <div className="pt-2 border-t border-slate-800 space-y-4">
              <SliderRow
                label="Emissive Bloom"
                valueText={shader.bloomStrength.toFixed(2)}
                value={shader.bloomStrength}
                min={0}
                max={2.2}
                step={0.05}
                onChange={(bloomStrength) => onUpdateShader({ bloomStrength })}
              />
              <SliderRow
                label="Bloom Threshold"
                valueText={shader.bloomThreshold.toFixed(2)}
                value={shader.bloomThreshold}
                min={0.2}
                max={1.0}
                step={0.02}
                onChange={(bloomThreshold) => onUpdateShader({ bloomThreshold })}
              />
              <SliderRow
                label="Lens Vignette"
                valueText={`${Math.round(shader.vignette * 100)}%`}
                value={shader.vignette}
                min={0}
                max={0.95}
                step={0.02}
                onChange={(vignette) => onUpdateShader({ vignette })}
              />
              <SliderRow
                label="Chromatic Fringe"
                valueText={(shader.chromaticAberration * 1000).toFixed(1)}
                value={shader.chromaticAberration}
                min={0}
                max={0.012}
                step={0.0004}
                onChange={(chromaticAberration) => onUpdateShader({ chromaticAberration })}
              />
              <SliderRow
                label="CRT Scanlines"
                valueText={`${Math.round(shader.scanlines * 100)}%`}
                value={shader.scanlines}
                min={0}
                max={1}
                step={0.05}
                onChange={(scanlines) => onUpdateShader({ scanlines })}
              />
              <SliderRow
                label="Retro Pixelation"
                valueText={`${shader.pixelSize}x`}
                value={shader.pixelSize}
                min={1}
                max={6}
                step={1}
                onChange={(pixelSize) => onUpdateShader({ pixelSize })}
              />
            </div>
          </>
        )}

        {tab === 'code' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 rounded-md bg-[#0B0E14] border border-slate-800">
                <button
                  type="button"
                  onClick={() => setCodeFormat('ini')}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                    codeFormat === 'ini' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  ReShade .ini
                </button>
                <button
                  type="button"
                  onClick={() => setCodeFormat('glsl')}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                    codeFormat === 'glsl' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  GLSL Shader
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadIni}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>
              </div>
            </div>
            <pre className="p-3 rounded-lg bg-[#0B0E14] border border-slate-800 text-[11px] leading-relaxed text-slate-300 font-mono overflow-x-auto max-h-[380px] overflow-y-auto">
              {generatedCode}
            </pre>
          </div>
        )}
      </div>
    </aside>
  );
};
