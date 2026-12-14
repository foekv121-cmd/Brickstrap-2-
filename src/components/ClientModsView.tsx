import React, { useMemo, useRef, useState } from 'react';
import { FolderPlus, Search, Trash2, Upload } from 'lucide-react';
import { ClientMod, ModCategory } from '../types/launcher';

interface ClientModsViewProps {
  mods: ClientMod[];
  onToggleMod: (id: string) => void;
  onAddCustomMod: (mod: ClientMod) => void;
  onDeleteMod: (id: string) => void;
}

const CATEGORIES: Array<'All' | ModCategory> = [
  'All',
  'Textures',
  'Audio',
  'UI & Cursor',
  'Lighting',
  'Custom File',
];

export const ClientModsView: React.FC<ClientModsViewProps> = ({
  mods,
  onToggleMod,
  onAddCustomMod,
  onDeleteMod,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'All' | ModCategory>('All');
  const [query, setQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<ModCategory>('Textures');
  const [newTargetPath, setNewTargetPath] = useState('PlatformContent/pc/textures/studs.dds');
  const [newDescription, setNewDescription] = useState('');
  const [pendingFile, setPendingFile] = useState<{ name: string; sizeLabel: string; dataUrl: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredMods = useMemo(() => {
    const q = query.trim().toLowerCase();
    return mods.filter((mod) => {
      if (categoryFilter !== 'All' && mod.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        mod.name.toLowerCase().includes(q) ||
        mod.targetPath.toLowerCase().includes(q) ||
        mod.description.toLowerCase().includes(q)
      );
    });
  }, [mods, categoryFilter, query]);

  const activeCount = useMemo(() => mods.filter((m) => m.enabled).length, [mods]);

  const handleFilePicked = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const sizeKb = Math.max(1, Math.round(file.size / 1024));
      const sizeLabel = sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      setPendingFile({ name: file.name, sizeLabel, dataUrl });

      if (!newName.trim()) {
        setNewName(file.name.replace(/\.[^.]+$/, ''));
      }
      if (/\.(ogg|mp3|wav)$/i.test(file.name)) {
        setNewCategory('Audio');
        setNewTargetPath(`content/sounds/${file.name}`);
      } else if (/\.(ttf|otf|json)$/i.test(file.name)) {
        setNewCategory('UI & Cursor');
        setNewTargetPath(`content/fonts/${file.name}`);
      } else if (/\.(png|jpg|jpeg|dds|tex)$/i.test(file.name)) {
        setNewCategory('Textures');
        setNewTargetPath(`PlatformContent/pc/textures/${file.name}`);
      } else {
        setNewCategory('Custom File');
        setNewTargetPath(`Modifications/${file.name}`);
      }
      setShowAddForm(true);
    };
    reader.readAsDataURL(file);
  };

  const handleCreateMod = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newTargetPath.trim()) return;

    const mod: ClientMod = {
      id: `custom-mod-${Date.now()}`,
      name: newName.trim(),
      category: newCategory,
      description:
        newDescription.trim() ||
        `Local client-side override file mapped to ${newTargetPath.trim()}.`,
      targetPath: newTargetPath.trim(),
      author: 'Local Mod',
      sizeLabel: pendingFile ? pendingFile.sizeLabel : 'Custom',
      enabled: true,
      isUserUploaded: true,
      fileName: pendingFile?.name,
      fileDataUrl: pendingFile?.dataUrl,
    };

    onAddCustomMod(mod);
    setNewName('');
    setNewDescription('');
    setPendingFile(null);
    setShowAddForm(false);
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-semibold text-slate-100">
            Client-Side Mods
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Toggle local asset overrides or drop your own textures, audio files, cursors, and fonts.
            {' '}
            <span className="font-mono tabular-nums text-slate-300">
              {activeCount} / {mods.length} active
            </span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#131822] border border-slate-700 hover:border-slate-600 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Mod File</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Add Override</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFilePicked(file);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Drop Zone */}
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
          if (file) handleFilePicked(file);
        }}
        className={`rounded-xl border border-dashed px-6 py-4 transition-colors flex flex-wrap items-center justify-between gap-4 ${
          dragOver
            ? 'border-blue-500 bg-blue-600/10'
            : 'border-slate-800 bg-[#131822]/70'
        }`}
      >
        <div className="text-sm text-slate-300">
          Drop local mod files here (<span className="font-mono text-xs text-slate-400">.png, .dds, .ogg, .mp3, .ttf, .json</span>) to pack them into your Roblox Modifications folder.
        </div>
        {pendingFile && (
          <div className="text-xs font-mono text-blue-300">
            Attached: {pendingFile.name} ({pendingFile.sizeLabel})
          </div>
        )}
      </div>

      {/* Add Override Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateMod}
          className="rounded-xl bg-[#131822] border border-slate-800 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-semibold text-slate-100">
              Register Client-Side Mod Override
            </h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="space-y-1.5 text-xs text-slate-300">
              <span>Mod Name</span>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Custom Night Skybox"
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="space-y-1.5 text-xs text-slate-300">
              <span>Category</span>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as ModCategory)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="Textures">Textures</option>
                <option value="Audio">Audio</option>
                <option value="UI & Cursor">UI & Cursor</option>
                <option value="Lighting">Lighting</option>
                <option value="Custom File">Custom File</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs text-slate-300">
              <span>Roblox Target Path</span>
              <input
                type="text"
                required
                value={newTargetPath}
                onChange={(e) => setNewTargetPath(e.target.value)}
                placeholder="content/sounds/ouch.ogg"
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <label className="flex-1 min-w-[260px] space-y-1.5 text-xs text-slate-300">
              <span>Description</span>
              <input
                type="text"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Optional note describing what this client mod replaces"
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </label>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Add to Mod List
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#131822] border border-slate-800 overflow-x-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search mods or paths..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#131822] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Mods List */}
      {filteredMods.length === 0 ? (
        <div className="rounded-xl bg-[#131822] border border-slate-800 p-10 text-center space-y-3">
          <p className="text-sm text-slate-300">No client mods match your current filter.</p>
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('All');
              setQuery('');
            }}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-800 rounded-xl bg-[#131822] border border-slate-800 overflow-hidden">
          {filteredMods.map((mod) => (
            <div
              key={mod.id}
              className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-800/30 transition-colors"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-display font-semibold text-slate-100">
                    {mod.name}
                  </h3>
                  {mod.previewEffect && (
                    <span className="text-xs text-blue-400 font-medium">
                      Live 3D Preview
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-400 max-w-3xl">{mod.description}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 pt-0.5">
                  <span>{mod.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-400 truncate max-w-[340px]">
                    {mod.targetPath}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{mod.sizeLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{mod.author}</span>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {mod.isUserUploaded && (
                  <button
                    type="button"
                    onClick={() => onDeleteMod(mod.id)}
                    aria-label={`Remove ${mod.name}`}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleMod(mod.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mod.enabled
                      ? 'bg-emerald-600/15 border-emerald-500/50 text-emerald-300 hover:bg-emerald-600/25'
                      : 'bg-[#0B0E14] border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {mod.enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
