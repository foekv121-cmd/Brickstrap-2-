import JSZip from 'jszip';
import { ClientMod, FastFlagItem, ShaderConfig } from '../types/launcher';
import { buildClientAppSettingsJson, buildGlslSnippet, buildReShadeIni } from './exportBundle';

export interface PatchChangeSummary {
  section: string;
  detail: string;
}

export interface PatchedFileResult {
  kind: 'rbxlx' | 'rbxl-binary' | 'roblox-zip' | 'roblox-exe';
  originalName: string;
  outputFileName: string;
  changes: PatchChangeSummary[];
  downloadBlob: Blob;
  previewXml?: string;
  notes?: string;
}

function hexToRgbFloat(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function mixRgb(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
  t: number,
): { r: number; g: number; b: number } {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function setXmlProp(
  doc: Document,
  propsEl: Element,
  tag: string,
  name: string,
  valueOrBuilder: string | ((el: Element) => void),
) {
  let existing: Element | null = null;
  for (let i = 0; i < propsEl.children.length; i++) {
    const child = propsEl.children[i];
    if (child.getAttribute('name') === name) {
      existing = child;
      break;
    }
  }

  if (existing && existing.tagName !== tag) {
    propsEl.removeChild(existing);
    existing = null;
  }

  if (!existing) {
    existing = doc.createElement(tag);
    existing.setAttribute('name', name);
    propsEl.appendChild(existing);
  }

  if (typeof valueOrBuilder === 'string') {
    existing.textContent = valueOrBuilder;
  } else {
    while (existing.firstChild) {
      existing.removeChild(existing.firstChild);
    }
    valueOrBuilder(existing);
  }
}

function setColor3Prop(doc: Document, propsEl: Element, name: string, hex: string) {
  const { r, g, b } = hexToRgbFloat(hex);
  setXmlProp(doc, propsEl, 'Color3', name, (el) => {
    const rEl = doc.createElement('R');
    rEl.textContent = r.toFixed(4);
    const gEl = doc.createElement('G');
    gEl.textContent = g.toFixed(4);
    const bEl = doc.createElement('B');
    bEl.textContent = b.toFixed(4);
    el.appendChild(rEl);
    el.appendChild(gEl);
    el.appendChild(bEl);
  });
}

function setColor3RgbProp(
  doc: Document,
  propsEl: Element,
  name: string,
  rgb: { r: number; g: number; b: number },
) {
  setXmlProp(doc, propsEl, 'Color3', name, (el) => {
    const rEl = doc.createElement('R');
    rEl.textContent = Math.max(0, Math.min(1, rgb.r)).toFixed(4);
    const gEl = doc.createElement('G');
    gEl.textContent = Math.max(0, Math.min(1, rgb.g)).toFixed(4);
    const bEl = doc.createElement('B');
    bEl.textContent = Math.max(0, Math.min(1, rgb.b)).toFixed(4);
    el.appendChild(rEl);
    el.appendChild(gEl);
    el.appendChild(bEl);
  });
}

function ensureChildItem(
  doc: Document,
  parent: Element,
  className: string,
  itemName: string,
): { item: Element; props: Element; created: boolean } {
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.tagName === 'Item' && child.getAttribute('class') === className) {
      const props = getOrCreateProperties(doc, child);
      const nameEl = Array.from(props.children).find((p) => p.getAttribute('name') === 'Name');
      if (!nameEl || nameEl.textContent === itemName || className !== 'LocalScript') {
        setXmlProp(doc, props, 'string', 'Name', itemName);
        return { item: child, props, created: false };
      }
    }
  }

  const item = doc.createElement('Item');
  item.setAttribute('class', className);
  item.setAttribute('referent', `RBX_BRICKSTRAP_${className}_${Math.floor(Math.random() * 1e7)}`);
  const props = doc.createElement('Properties');
  item.appendChild(props);
  setXmlProp(doc, props, 'string', 'Name', itemName);
  parent.appendChild(item);
  return { item, props, created: true };
}

function getOrCreateProperties(doc: Document, item: Element): Element {
  for (let i = 0; i < item.children.length; i++) {
    if (item.children[i].tagName === 'Properties') {
      return item.children[i];
    }
  }
  const props = doc.createElement('Properties');
  item.insertBefore(props, item.firstChild);
  return props;
}

function buildClientShaderLua(shader: ShaderConfig): string {
  const isNight = shader.timeOfDay >= 19.5 || shader.timeOfDay <= 5.5;
  return `-- BrickStrap Client-Side Shader Controller (${shader.name})
local Lighting = game:GetService("Lighting")
local Players = game:GetService("Players")

Lighting.ClockTime = ${shader.timeOfDay.toFixed(2)}
Lighting.Brightness = ${shader.sunIntensity.toFixed(2)}
Lighting.ExposureCompensation = ${((shader.exposure - 1) * 1.4).toFixed(2)}
Lighting.GlobalShadows = true

local function ensureEffect(className, name)
	local existing = Lighting:FindFirstChild(name)
	if existing and existing:IsA(className) then
		return existing
	end
	local obj = Instance.new(className)
	obj.Name = name
	obj.Parent = Lighting
	return obj
end

local bloom = ensureEffect("BloomEffect", "BrickStrapBloom")
bloom.Enabled = true
bloom.Intensity = ${shader.bloomStrength.toFixed(2)}
bloom.Size = 24
bloom.Threshold = ${shader.bloomThreshold.toFixed(2)}

local cc = ensureEffect("ColorCorrectionEffect", "BrickStrapColorCorrection")
cc.Enabled = true
cc.Contrast = ${(shader.contrast - 1).toFixed(2)}
cc.Saturation = ${(shader.saturation - 1).toFixed(2)}
cc.Brightness = ${((shader.exposure - 1) * 0.15).toFixed(2)}

${
  shader.vignette > 0.15 || shader.scanlines > 0.05
    ? `local player = Players.LocalPlayer
if player then
	local gui = Instance.new("ScreenGui")
	gui.Name = "BrickStrapShaderOverlay"
	gui.IgnoreGuiInset = true
	gui.ResetOnSpawn = false
	gui.DisplayOrder = -10
	gui.Parent = player:WaitForChild("PlayerGui")

	local frame = Instance.new("Frame")
	frame.Size = UDim2.fromScale(1, 1)
	frame.BackgroundColor3 = Color3.fromRGB(${isNight ? '8, 12, 24' : '0, 0, 0'})
	frame.BackgroundTransparency = ${(1 - Math.min(0.28, shader.vignette * 0.25)).toFixed(2)}
	frame.BorderSizePixel = 0
	frame.Parent = gui
end`
    : '-- Clean viewport mode (no ScreenGui vignette overlay)'
}
`;
}

function applyShaderToXmlDocument(
  doc: Document,
  root: Element,
  shader: ShaderConfig,
  includeLuaScript: boolean,
): PatchChangeSummary[] {
  const changes: PatchChangeSummary[] = [];

  // 1. Lighting Service
  const { item: lightingItem, props: lightingProps } = ensureChildItem(
    doc,
    root,
    'Lighting',
    'Lighting',
  );

  const techToken =
    shader.lightingEngine === 'Future' ? '4' : shader.lightingEngine === 'ShadowMap' ? '3' : '1';
  setXmlProp(doc, lightingProps, 'token', 'Technology', techToken);
  setXmlProp(doc, lightingProps, 'float', 'ClockTime', shader.timeOfDay.toFixed(2));
  setXmlProp(doc, lightingProps, 'float', 'Brightness', shader.sunIntensity.toFixed(2));
  setXmlProp(
    doc,
    lightingProps,
    'float',
    'ExposureCompensation',
    ((shader.exposure - 1) * 1.4).toFixed(2),
  );
  setXmlProp(doc, lightingProps, 'bool', 'GlobalShadows', 'true');

  const horizonRgb = hexToRgbFloat(shader.skyHorizonColor);
  const darkBase = { r: 0.04, g: 0.06, b: 0.12 };
  const ambientRgb = mixRgb(darkBase, horizonRgb, Math.min(1, shader.ambientIntensity * 0.55));
  setColor3RgbProp(doc, lightingProps, 'Ambient', ambientRgb);
  setColor3RgbProp(doc, lightingProps, 'OutdoorAmbient', ambientRgb);

  const fogEnd = Math.round(Math.max(90, 950 - shader.fogDensity * 14000));
  setColor3Prop(doc, lightingProps, 'FogColor', shader.fogColor);
  setXmlProp(doc, lightingProps, 'float', 'FogEnd', String(fogEnd));
  setXmlProp(doc, lightingProps, 'float', 'FogStart', '24');

  changes.push({
    section: 'Lighting',
    detail: `ClockTime = ${shader.timeOfDay.toFixed(1)}h · Technology = ${shader.lightingEngine} · FogEnd = ${fogEnd}`,
  });

  // 2. Atmosphere
  const { props: atmoProps, created: atmoCreated } = ensureChildItem(
    doc,
    lightingItem,
    'Atmosphere',
    'BrickStrapAtmosphere',
  );
  const atmoDensity = Math.min(0.65, 0.18 + shader.fogDensity * 8.5);
  setXmlProp(doc, atmoProps, 'float', 'Density', atmoDensity.toFixed(3));
  setXmlProp(doc, atmoProps, 'float', 'Offset', '0.15');
  setXmlProp(doc, atmoProps, 'float', 'Haze', (1.2 + shader.fogDensity * 40).toFixed(2));
  setColor3Prop(doc, atmoProps, 'Color', shader.skyHorizonColor);
  setColor3Prop(doc, atmoProps, 'Decay', shader.skyTopColor);
  changes.push({
    section: 'Atmosphere',
    detail: `${atmoCreated ? 'Added' : 'Updated'} BrickStrapAtmosphere (Density ${atmoDensity.toFixed(2)})`,
  });

  // 3. BloomEffect
  const { props: bloomProps, created: bloomCreated } = ensureChildItem(
    doc,
    lightingItem,
    'BloomEffect',
    'BrickStrapBloom',
  );
  setXmlProp(doc, bloomProps, 'bool', 'Enabled', shader.bloomStrength > 0.02 ? 'true' : 'false');
  setXmlProp(doc, bloomProps, 'float', 'Intensity', shader.bloomStrength.toFixed(2));
  setXmlProp(doc, bloomProps, 'float', 'Size', '24');
  setXmlProp(doc, bloomProps, 'float', 'Threshold', shader.bloomThreshold.toFixed(2));
  changes.push({
    section: 'BloomEffect',
    detail: `${bloomCreated ? 'Added' : 'Updated'} BrickStrapBloom (Intensity ${shader.bloomStrength.toFixed(2)})`,
  });

  // 4. ColorCorrectionEffect
  const { props: ccProps, created: ccCreated } = ensureChildItem(
    doc,
    lightingItem,
    'ColorCorrectionEffect',
    'BrickStrapColorCorrection',
  );
  const tintMix =
    shader.tintStrength > 0.01
      ? mixRgb({ r: 1, g: 1, b: 1 }, hexToRgbFloat(shader.tintColor), shader.tintStrength * 1.4)
      : shader.temperature < -0.05
        ? { r: 0.9, g: 0.95, b: 1.0 }
        : shader.temperature > 0.05
          ? { r: 1.0, g: 0.94, b: 0.86 }
          : { r: 1, g: 1, b: 1 };

  setXmlProp(doc, ccProps, 'bool', 'Enabled', 'true');
  setXmlProp(doc, ccProps, 'float', 'Contrast', (shader.contrast - 1).toFixed(2));
  setXmlProp(doc, ccProps, 'float', 'Saturation', (shader.saturation - 1).toFixed(2));
  setXmlProp(doc, ccProps, 'float', 'Brightness', ((shader.exposure - 1) * 0.15).toFixed(2));
  setColor3RgbProp(doc, ccProps, 'TintColor', tintMix);
  changes.push({
    section: 'ColorCorrectionEffect',
    detail: `${ccCreated ? 'Added' : 'Updated'} BrickStrapColorCorrection (Contrast ${(shader.contrast - 1).toFixed(2)}, Sat ${(shader.saturation - 1).toFixed(2)})`,
  });

  // 5. Sky
  const { props: skyProps, created: skyCreated } = ensureChildItem(
    doc,
    lightingItem,
    'Sky',
    'BrickStrapSky',
  );
  setXmlProp(doc, skyProps, 'int', 'StarCount', String(Math.round(shader.starsIntensity * 4500)));
  setXmlProp(doc, skyProps, 'bool', 'CelestialBodiesShown', 'true');
  changes.push({
    section: 'Sky',
    detail: `${skyCreated ? 'Added' : 'Updated'} BrickStrapSky (${Math.round(shader.starsIntensity * 4500)} stars)`,
  });

  // 6. Optional StarterPlayerScripts LocalScript
  if (includeLuaScript) {
    const { item: starterPlayer } = ensureChildItem(doc, root, 'StarterPlayer', 'StarterPlayer');
    const { item: playerScripts } = ensureChildItem(
      doc,
      starterPlayer,
      'StarterPlayerScripts',
      'StarterPlayerScripts',
    );
    const { props: scriptProps, created: scriptCreated } = ensureChildItem(
      doc,
      playerScripts,
      'LocalScript',
      'BrickStrapClientShader',
    );
    setXmlProp(doc, scriptProps, 'ProtectedString', 'Source', buildClientShaderLua(shader));
    changes.push({
      section: 'StarterPlayerScripts',
      detail: `${scriptCreated ? 'Injected' : 'Updated'} BrickStrapClientShader LocalScript`,
    });
  }

  return changes;
}

export function buildStandaloneShaderRbxmx(shader: ShaderConfig, includeLuaScript: boolean): Blob {
  const parser = new DOMParser();
  const doc = parser.parseFromString('<roblox version="4"></roblox>', 'text/xml');
  const root = doc.documentElement;
  applyShaderToXmlDocument(doc, root, shader, includeLuaScript);
  const xml = new XMLSerializer().serializeToString(doc);
  return new Blob([xml], { type: 'application/xml;charset=utf-8' });
}

export async function patchUploadedRobloxFile(
  file: File,
  shader: ShaderConfig,
  mods: ClientMod[],
  flags: FastFlagItem[],
  includeLuaScript: boolean,
): Promise<PatchedFileResult> {
  const lower = file.name.toLowerCase();

  // Case 1: Zip archive (Roblox client / Bloxstrap / Mod pack)
  if (lower.endsWith('.zip')) {
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);
    const changes: PatchChangeSummary[] = [];

    zip.file('ClientSettings/ClientAppSettings.json', buildClientAppSettingsJson(flags, shader));
    zip.file(
      'Modifications/ClientSettings/ClientAppSettings.json',
      buildClientAppSettingsJson(flags, shader),
    );
    changes.push({
      section: 'FastFlags',
      detail: `Injected ClientAppSettings.json (${shader.lightingEngine} lighting + ${flags.filter((f) => f.enabled).length} flags)`,
    });

    const iniName = `${shader.name.replace(/[^a-z0-9_-]/gi, '_')}.ini`;
    zip.file(iniName, buildReShadeIni(shader));
    zip.file('Shaders/custom_postprocess.glsl', buildGlslSnippet(shader));
    changes.push({
      section: 'Shaders',
      detail: `Added ReShade preset ${iniName} and custom_postprocess.glsl`,
    });

    const activeMods = mods.filter((m) => m.enabled);
    for (const mod of activeMods) {
      const cleanPath = mod.targetPath.replace(/^\/+/, '');
      if (mod.fileDataUrl && mod.fileDataUrl.includes(',')) {
        zip.file(`Modifications/${cleanPath}`, mod.fileDataUrl.split(',')[1], { base64: true });
      } else {
        zip.file(
          `Modifications/${cleanPath}.override.txt`,
          `BrickStrap Client Override\nMod: ${mod.name}\nTarget: ${mod.targetPath}\n`,
        );
      }
    }
    changes.push({
      section: 'Client Mods',
      detail: `Merged ${activeMods.length} enabled client-side mod overrides into Modifications/`,
    });

    const outBlob = await zip.generateAsync({ type: 'blob' });
    const baseName = file.name.replace(/\.zip$/i, '');
    return {
      kind: 'roblox-zip',
      originalName: file.name,
      outputFileName: `${baseName}_brickstrap.zip`,
      changes,
      downloadBlob: outBlob,
    };
  }

  // Case 2: Binary .rbxl or .rbxm check
  const headBytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const headAscii = new TextDecoder('ascii').decode(headBytes);

  if (headAscii.startsWith('<roblox!') || lower.endsWith('.rbxl') || lower.endsWith('.rbxm')) {
    if (!headAscii.startsWith('<roblox ')) {
      const rbxmxBlob = buildStandaloneShaderRbxmx(shader, includeLuaScript);
      const baseName = file.name.replace(/\.[^.]+$/, '');
      return {
        kind: 'rbxl-binary',
        originalName: file.name,
        outputFileName: `${baseName}_shader_pack.rbxmx`,
        changes: [
          {
            section: 'Binary Place Detected',
            detail: `${file.name} uses Roblox binary format (<roblox!>), which Roblox Studio reads safely via .rbxmx drop-in models.`,
          },
          {
            section: 'Generated .rbxmx Pack',
            detail: `Created ${baseName}_shader_pack.rbxmx with ${shader.name} Lighting, Atmosphere, Bloom, ColorCorrection, and LocalScript.`,
          },
        ],
        downloadBlob: rbxmxBlob,
        notes:
          'Drag the downloaded .rbxmx file into Roblox Studio (or save your place as .rbxlx XML in Roblox Studio and re-upload it here to patch the full place directly).',
      };
    }
  }

  // Case 3: Roblox XML Place / Model (.rbxlx / .rbxmx)
  if (lower.endsWith('.rbxlx') || lower.endsWith('.rbxmx') || headAscii.startsWith('<roblox')) {
    const xmlText = await file.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    const parseError = doc.querySelector('parsererror');
    if (parseError || doc.documentElement?.tagName !== 'roblox') {
      throw new Error('Could not parse this file as a valid Roblox XML (.rbxlx / .rbxmx) file.');
    }

    const changes = applyShaderToXmlDocument(doc, doc.documentElement, shader, includeLuaScript);
    const serialized = new XMLSerializer().serializeToString(doc);
    const outBlob = new Blob([serialized], { type: 'application/xml;charset=utf-8' });

    const ext = lower.endsWith('.rbxmx') ? '.rbxmx' : '.rbxlx';
    const baseName = file.name.replace(/\.[^.]+$/, '');
    return {
      kind: 'rbxlx',
      originalName: file.name,
      outputFileName: `${baseName}_shaded${ext}`,
      changes,
      downloadBlob: outBlob,
      previewXml: serialized.slice(0, 2600),
    };
  }

  // Case 4: RobloxPlayerBeta.exe or other client executable/file -> build companion patch zip
  const companionZip = new JSZip();
  companionZip.file('ClientSettings/ClientAppSettings.json', buildClientAppSettingsJson(flags, shader));
  companionZip.file(
    `${shader.name.replace(/[^a-z0-9_-]/gi, '_')}.ini`,
    buildReShadeIni(shader),
  );
  companionZip.file('Shaders/custom_postprocess.glsl', buildGlslSnippet(shader));
  companionZip.file(
    'INSTALL_NEXT_TO_ROBLOX.txt',
    `Place the "ClientSettings" folder and "${shader.name.replace(/[^a-z0-9_-]/gi, '_')}.ini" inside the same folder as ${file.name}.\n`,
  );

  const activeMods = mods.filter((m) => m.enabled);
  for (const mod of activeMods) {
    const cleanPath = mod.targetPath.replace(/^\/+/, '');
    if (mod.fileDataUrl && mod.fileDataUrl.includes(',')) {
      companionZip.file(cleanPath, mod.fileDataUrl.split(',')[1], { base64: true });
    }
  }

  const companionBlob = await companionZip.generateAsync({ type: 'blob' });
  return {
    kind: 'roblox-exe',
    originalName: file.name,
    outputFileName: `RobloxShaderPatch_${shader.name.replace(/[^a-z0-9_-]/gi, '_')}.zip`,
    changes: [
      {
        section: 'ClientSettings',
        detail: `Generated ClientAppSettings.json for ${file.name}'s directory`,
      },
      {
        section: 'Shader Preset',
        detail: `Generated ReShade .ini (${shader.name}) + ${activeMods.length} client mod files`,
      },
    ],
    downloadBlob: companionBlob,
    notes: `Extract this patch directly into the folder containing ${file.name} so Roblox loads your FastFlags, client mods, and shader preset.`,
  };
}
