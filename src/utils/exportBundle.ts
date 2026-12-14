import JSZip from 'jszip';
import { ClientMod, FastFlagItem, ShaderConfig } from '../types/launcher';

export function buildClientAppSettingsJson(flags: FastFlagItem[], shader: ShaderConfig): string {
  const output: Record<string, string | number | boolean> = {};

  for (const flag of flags) {
    if (!flag.enabled) continue;
    if (flag.type === 'boolean') {
      output[flag.key] = flag.value.toLowerCase() === 'true';
    } else if (flag.type === 'number') {
      const parsed = Number(flag.value);
      output[flag.key] = Number.isFinite(parsed) ? parsed : 0;
    } else {
      output[flag.key] = flag.value;
    }
  }

  // Sync shader lighting engine flag automatically
  if (shader.lightingEngine === 'Future') {
    output['FFlagDebugForceFutureIsBrightPhase3'] = true;
    output['FFlagDebugForceFutureIsBrightPhase2'] = false;
  } else if (shader.lightingEngine === 'ShadowMap') {
    output['FFlagDebugForceFutureIsBrightPhase3'] = false;
    output['FFlagDebugForceFutureIsBrightPhase2'] = true;
  } else {
    output['FFlagDebugForceFutureIsBrightPhase3'] = false;
    output['FFlagDebugForceFutureIsBrightPhase2'] = false;
  }

  // Sync night atmosphere FastFlag helpers
  if (shader.timeOfDay >= 19.5 || shader.timeOfDay <= 5.5) {
    output['FFlagDebugSkyGray'] = true;
    output['FIntRenderShadowIntensity'] = Math.round(Math.min(100, shader.contrast * 70));
  }

  return JSON.stringify(output, null, 2);
}

export function buildReShadeIni(shader: ShaderConfig): string {
  const techniques = [
    'Levels.fx',
    'Colourfulness.fx',
    shader.bloomStrength > 0.05 ? 'Bloom.fx' : null,
    shader.vignette > 0.02 ? 'Vignette.fx' : null,
    shader.chromaticAberration > 0.0002 ? 'ChromaticAberration.fx' : null,
    shader.scanlines > 0.05 || shader.pixelSize > 1 ? 'CRT.fx' : null,
  ]
    .filter(Boolean)
    .join(',');

  const saturationOffset = (shader.saturation - 1).toFixed(3);
  const contrastLift = Math.max(0, Math.round((shader.contrast - 1) * 28));

  return `; BrickStrap Shader Preset: ${shader.name}
; Time of Day Target: ${shader.timeOfDay.toFixed(1)}h | Lighting Engine: ${shader.lightingEngine}
Techniques=${techniques}

[Levels.fx]
BlackPoint=${contrastLift}
WhitePoint=${Math.max(200, Math.round(255 - (shader.exposure - 1) * 45))}
HighlightClipping=0

[Colourfulness.fx]
colourfulness=${saturationOffset}
lim_luma=0.700000

[Bloom.fx]
BloomThreshold=${shader.bloomThreshold.toFixed(3)}
BloomIntensity=${shader.bloomStrength.toFixed(3)}
BloomSaturation=0.850

[Vignette.fx]
Type=0
Ratio=1.000000
Radius=${(1.6 - shader.vignette * 0.7).toFixed(3)}
Amount=-${shader.vignette.toFixed(3)}
Slope=2

[ChromaticAberration.fx]
Shift=${(shader.chromaticAberration * 180).toFixed(3)},-${(shader.chromaticAberration * 120).toFixed(3)}
Strength=${(shader.chromaticAberration * 100).toFixed(3)}

[CRT.fx]
Amount=${shader.scanlines.toFixed(3)}
ResolutionX=${Math.round(1920 / shader.pixelSize)}
ResolutionY=${Math.round(1080 / shader.pixelSize)}
`;
}

export function buildGlslSnippet(shader: ShaderConfig): string {
  return `// BrickStrap Custom Post-Process Shader (${shader.name})
uniform sampler2D tDiffuse;
uniform vec2 uResolution;
uniform float uExposure;
uniform float uContrast;
uniform float uSaturation;
uniform float uTemperature;
uniform vec3 uTintColor;
uniform float uTintStrength;
uniform float uVignette;
uniform float uChromatic;
uniform float uScanlines;
uniform float uPixelSize;
varying vec2 vUv;

void main() {
  vec2 uv = vUv;
  if (uPixelSize > 1.0) {
    vec2 grid = uResolution / uPixelSize;
    uv = floor(uv * grid) / grid;
  }

  vec2 dir = uv - 0.5;
  float dist = length(dir);
  float r = texture2D(tDiffuse, uv - dir * uChromatic * dist).r;
  float g = texture2D(tDiffuse, uv).g;
  float b = texture2D(tDiffuse, uv + dir * uChromatic * dist).b;
  vec3 col = vec3(r, g, b) * uExposure;

  // Contrast & Saturation
  col = (col - 0.5) * uContrast + 0.5;
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSaturation);

  // Temperature & Tint
  col.r += uTemperature * 0.09;
  col.b -= uTemperature * 0.09;
  col = mix(col, col * uTintColor * 1.4, uTintStrength);

  // Vignette & CRT Scanlines
  float vig = smoothstep(0.95, 0.25, dist * (0.65 + uVignette * 0.75));
  col *= mix(1.0, vig, uVignette);
  float scan = sin(uv.y * uResolution.y * 1.2) * 0.5 + 0.5;
  col *= 1.0 - uScanlines * 0.28 * (1.0 - scan);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;
}

export async function downloadModAndShaderBundle(
  shader: ShaderConfig,
  mods: ClientMod[],
  flags: FastFlagItem[],
  placeId: string,
): Promise<void> {
  const zip = new JSZip();
  const activeMods = mods.filter((m) => m.enabled);

  // 1. ClientAppSettings.json (Bloxstrap / Roblox Modifications path)
  const clientSettingsJson = buildClientAppSettingsJson(flags, shader);
  zip.file('Modifications/ClientSettings/ClientAppSettings.json', clientSettingsJson);

  // 2. ReShade / RoShade INI & GLSL export
  zip.file(`Shaders/${shader.name.replace(/[^a-z0-9_-]/gi, '_')}.ini`, buildReShadeIni(shader));
  zip.file('Shaders/custom_postprocess.glsl', buildGlslSnippet(shader));
  zip.file('Shaders/shader_profile.json', JSON.stringify(shader, null, 2));

  // 3. Enabled Client Mods manifest & uploaded user files
  const manifest = activeMods.map((m) => ({
    name: m.name,
    category: m.category,
    targetPath: m.targetPath,
    author: m.author,
    userFileIncluded: Boolean(m.fileDataUrl),
  }));
  zip.file('Modifications/brickstrap_manifest.json', JSON.stringify(manifest, null, 2));

  for (const mod of activeMods) {
    const cleanTarget = mod.targetPath.replace(/^\/+/, '');
    if (mod.fileDataUrl && mod.fileDataUrl.includes(',')) {
      const base64 = mod.fileDataUrl.split(',')[1];
      zip.file(`Modifications/${cleanTarget}`, base64, { base64: true });
    } else {
      zip.file(
        `Modifications/${cleanTarget}.override.txt`,
        `BrickStrap Mod Override Placeholder\nMod: ${mod.name}\nAuthor: ${mod.author}\nTarget: ${mod.targetPath}\n`,
      );
    }
  }

  // 4. Windows Launch Helper Script
  const batScript = `@echo off
echo Launching Roblox Place ${placeId} with BrickStrap profile (${shader.name})...
start "" "roblox://placeId=${placeId}"
`;
  zip.file('launch-roblox.bat', batScript);

  // 5. Clear installation README
  const readme = `BrickStrap Mod & Shader Bundle
==============================
Active Shader: ${shader.name} (${shader.lightingEngine} · ${shader.timeOfDay.toFixed(1)}h)
Active Client Mods: ${activeMods.length}
Target Place ID: ${placeId}

How to Apply Locally:
1. Copy the "Modifications" folder into your Bloxstrap / Fishstrap directory
   (typically %LOCALAPPDATA%\\Bloxstrap\\Modifications) so ClientAppSettings.json
   and your client-side overrides apply automatically on launch.
2. Load "Shaders/${shader.name.replace(/[^a-z0-9_-]/gi, '_')}.ini" inside RoShade or ReShade.
3. Run "launch-roblox.bat" or click Launch Roblox inside BrickStrap.
`;
  zip.file('README.txt', readme);

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `brickstrap-${shader.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
