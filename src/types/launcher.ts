export type LightingEngineMode = 'Future' | 'ShadowMap' | 'Voxel';

export interface ShaderConfig {
  id: string;
  name: string;
  description: string;
  isCustom?: boolean;
  timeOfDay: number; // 0 to 24 hours
  lightingEngine: LightingEngineMode;
  exposure: number; // 0.3 to 2.0
  contrast: number; // 0.5 to 1.8
  saturation: number; // 0.0 to 2.0
  temperature: number; // -1.0 (cool) to 1.0 (warm)
  tintColor: string;
  tintStrength: number; // 0.0 to 0.6
  bloomStrength: number; // 0.0 to 2.5
  bloomThreshold: number; // 0.1 to 1.0
  vignette: number; // 0.0 to 1.0
  chromaticAberration: number; // 0.0 to 0.015
  scanlines: number; // 0.0 to 1.0
  pixelSize: number; // 1 to 8 (1 = native crisp)
  fogDensity: number; // 0.0 to 0.06
  fogColor: string;
  skyTopColor: string;
  skyHorizonColor: string;
  ambientIntensity: number; // 0.05 to 1.5
  sunIntensity: number; // 0.05 to 2.5
  starsIntensity: number; // 0.0 to 1.0
}

export type ModCategory = 'Textures' | 'Audio' | 'UI & Cursor' | 'Lighting' | 'Custom File';

export interface ClientMod {
  id: string;
  name: string;
  category: ModCategory;
  description: string;
  targetPath: string;
  author: string;
  sizeLabel: string;
  enabled: boolean;
  isUserUploaded?: boolean;
  fileName?: string;
  fileDataUrl?: string;
  previewEffect?: 'dark-studs' | 'glossy-pbr' | 'starlight-sky' | 'retro-voxel';
}

export type FastFlagType = 'boolean' | 'number' | 'string';

export interface FastFlagItem {
  id: string;
  key: string;
  value: string;
  type: FastFlagType;
  category: 'Graphics' | 'Performance' | 'Client UI' | 'Lighting';
  description: string;
  enabled: boolean;
}

export interface RobloxPlaceTarget {
  placeId: string;
  name: string;
  genre: string;
}

export type CameraPreset = 'overview' | 'avatar' | 'streetlamp' | 'aerial';
