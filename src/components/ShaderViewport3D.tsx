import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Eye, EyeOff, Moon, Sun, Sunrise, Sunset } from 'lucide-react';
import { CameraPreset, ClientMod, ShaderConfig } from '../types/launcher';

interface ShaderViewport3DProps {
  shader: ShaderConfig;
  presets: ShaderConfig[];
  mods: ClientMod[];
  onSelectPreset: (id: string) => void;
  onUpdateShader: (patch: Partial<ShaderConfig>) => void;
}

const CAMERA_PRESETS: Record<CameraPreset, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { label: 'Overview', pos: [15, 9.5, 17], target: [0, 2.2, 0] },
  avatar: { label: 'Avatar', pos: [3.6, 2.6, 5.2], target: [0, 1.8, 1.6] },
  streetlamp: { label: 'Night Street', pos: [-9.5, 3.8, 10.5], target: [-2.5, 2.0, -1.5] },
  aerial: { label: 'Aerial', pos: [0, 24, 18], target: [0, 0.5, 0] },
};

const CustomGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uContrast: { value: 1.0 },
    uSaturation: { value: 1.0 },
    uTemperature: { value: 0.0 },
    uTintColor: { value: new THREE.Color('#ffffff') },
    uTintStrength: { value: 0.0 },
    uVignette: { value: 0.2 },
    uChromatic: { value: 0.0 },
    uScanlines: { value: 0.0 },
    uPixelSize: { value: 1.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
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
      if (uPixelSize > 1.05) {
        vec2 grid = max(vec2(64.0), uResolution / uPixelSize);
        uv = floor(uv * grid) / grid;
      }

      vec2 dir = uv - 0.5;
      float dist = length(dir);

      float r = texture2D(tDiffuse, uv - dir * uChromatic * dist).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv + dir * uChromatic * dist).b;
      vec3 col = vec3(r, g, b);

      // Contrast
      col = (col - 0.5) * uContrast + 0.5;

      // Saturation
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Temperature (warm/cool)
      col.r += uTemperature * 0.085;
      col.b -= uTemperature * 0.085;

      // Color Tint
      col = mix(col, col * uTintColor * 1.35, uTintStrength);

      // Vignette
      float vig = smoothstep(0.98, 0.22, dist * (0.55 + uVignette * 0.85));
      col *= mix(1.0, vig, uVignette);

      // CRT Scanlines
      if (uScanlines > 0.01) {
        float scan = sin(uv.y * uResolution.y * 1.15) * 0.5 + 0.5;
        col *= 1.0 - uScanlines * 0.30 * (1.0 - scan);
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

function createStudsTexture(isDark: boolean): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#1e2430' : '#4a7c44';
  ctx.fillRect(0, 0, size, size);

  const cells = 4;
  const step = size / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const cx = x * step + step / 2;
      const cy = y * step + step / 2;

      // Outer stud shadow ring
      ctx.beginPath();
      ctx.arc(cx, cy + 2, step * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.22)';
      ctx.fill();

      // Stud top surface
      ctx.beginPath();
      ctx.arc(cx, cy, step * 0.26, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? '#283142' : '#589050';
      ctx.fill();

      // Subtle bevel rim
      ctx.beginPath();
      ctx.arc(cx, cy - 1, step * 0.24, Math.PI * 1.1, Math.PI * 1.9);
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.22)' : 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Tile seam lines
      ctx.strokeStyle = isDark ? 'rgba(15,23,42,0.45)' : 'rgba(20,40,20,0.16)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x * step, y * step, step, step);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(32, 32);
  return tex;
}

function createBrickTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#9aa5b4';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 4;
  const rowH = 256 / rows;
  const colW = 256 / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW / 2);
    for (let c = -1; c <= cols; c++) {
      const shade = 155 + ((r * 7 + c * 13) % 24);
      ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 12})`;
      ctx.fillRect(c * colW + offset + 2, r * rowH + 2, colW - 4, rowH - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function formatTime24(hours: number): string {
  const normalized = ((hours % 24) + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.floor((normalized - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const ShaderViewport3D: React.FC<ShaderViewport3DProps> = ({
  shader,
  presets,
  mods,
  onSelectPreset,
  onUpdateShader,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const shaderRef = useRef<ShaderConfig>(shader);
  const modsRef = useRef<ClientMod[]>(mods);
  const cameraGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3; active: boolean }>({
    pos: new THREE.Vector3(...CAMERA_PRESETS.overview.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.overview.target),
    active: false,
  });

  const [activeCamera, setActiveCamera] = useState<CameraPreset>('overview');
  const [dockVisible, setDockVisible] = useState(true);
  const [softwareMode, setSoftwareMode] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  shaderRef.current = shader;
  modsRef.current = mods;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'h' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        setDockVisible((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Software WebGL detection per threejs/SKILL.md
    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();
    setSoftwareMode(isSoftwareGl);

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 600;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = shaderRef.current.exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(shaderRef.current.fogColor, shaderRef.current.fogDensity);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 300);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 3.5;
    controls.maxDistance = 42;
    controls.addEventListener('start', () => {
      cameraGoalRef.current.active = false;
    });

    // Sky Dome ShaderMaterial
    const skyGeo = new THREE.SphereGeometry(140, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(shaderRef.current.skyTopColor) },
        uHorizonColor: { value: new THREE.Color(shaderRef.current.skyHorizonColor) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.6, -0.5).normalize() },
        uSunGlowColor: { value: new THREE.Color('#fde68a') },
        uSunGlowStrength: { value: 0.45 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunGlowColor;
        uniform float uSunGlowStrength;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 1.15, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.65));
          float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
          float halo = pow(sunDot, 16.0) * 0.45 + pow(sunDot, 160.0) * 1.25;
          col += uSunGlowColor * halo * uSunGlowStrength;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    // Starfield Points
    const starCount = 420;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.12 + Math.random() * 0.88);
      const r = 120;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 0.75,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      fog: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x8bb8f8, 0x1e293b, 0.6);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff4d6, 1.4);
    sunLight.position.set(16, 22, 14);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 65;
    sunLight.shadow.camera.left = -22;
    sunLight.shadow.camera.right = 22;
    sunLight.shadow.camera.top = 22;
    sunLight.shadow.camera.bottom = -22;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    // Procedural Textures
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const darkStudsTex = createStudsTexture(true);
    darkStudsTex.anisotropy = maxAniso;
    const classicStudsTex = createStudsTexture(false);
    classicStudsTex.anisotropy = maxAniso;
    const brickTex = createBrickTexture();
    brickTex.anisotropy = maxAniso;

    // Extended Baseplate Ground
    const groundGeo = new THREE.PlaneGeometry(180, 180);
    const groundMat = new THREE.MeshStandardMaterial({
      map: darkStudsTex,
      roughness: 0.62,
      metalness: 0.12,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Composite Spawn Pad (4-part Group, grounded at Y=0)
    const spawnGroup = new THREE.Group();
    const spawnTrimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.35 });
    const spawnDeckMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.55 });
    const spawnGlowMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x2563eb,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });

    const spawnOuter = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.22, 5.4), spawnTrimMat);
    spawnOuter.position.y = 0.11;
    spawnOuter.receiveShadow = true;
    spawnOuter.castShadow = true;
    spawnGroup.add(spawnOuter);

    const spawnInner = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.28, 4.6), spawnDeckMat);
    spawnInner.position.y = 0.14;
    spawnInner.receiveShadow = true;
    spawnGroup.add(spawnInner);

    const spawnRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.08, 12, 32), spawnGlowMat);
    spawnRing.rotation.x = Math.PI / 2;
    spawnRing.position.y = 0.3;
    spawnGroup.add(spawnRing);

    const spawnCenterDot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.1, 16), spawnGlowMat);
    spawnCenterDot.position.y = 0.31;
    spawnGroup.add(spawnCenterDot);

    spawnGroup.position.set(0, 0, 2);
    scene.add(spawnGroup);

    // Composite Blocky R6 Avatar (8-part Group, grounded at Y=0)
    const avatarGroup = new THREE.Group();
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.65, metalness: 0.05 });
    const torsoMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.48, metalness: 0.12 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf6c453, roughness: 0.42, metalness: 0.04 });
    const visorMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      roughness: 0.08,
      metalness: 0.85,
      clearcoat: 1.0,
    });
    const emblemMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.7,
      roughness: 0.25,
    });

    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.35, 0.68), legMat);
    leftLeg.position.set(-0.37, 0.675, 0);
    leftLeg.castShadow = true;
    avatarGroup.add(leftLeg);

    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.35, 0.68), legMat);
    rightLeg.position.set(0.37, 0.675, 0);
    rightLeg.castShadow = true;
    avatarGroup.add(rightLeg);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.4, 0.72), torsoMat);
    torso.position.set(0, 2.05, 0);
    torso.castShadow = true;
    avatarGroup.add(torso);

    const chestEmblem = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.06), emblemMat);
    chestEmblem.position.set(0, 2.15, 0.37);
    avatarGroup.add(chestEmblem);

    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.32, 0.62), skinMat);
    leftArm.position.set(-1.05, 2.04, 0);
    leftArm.castShadow = true;
    avatarGroup.add(leftArm);

    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.32, 0.62), skinMat);
    rightArm.position.set(1.05, 2.04, 0);
    rightArm.castShadow = true;
    avatarGroup.add(rightArm);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 3.18, 0);
    const headMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.85, 20), skinMat);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.25), visorMat);
    visor.position.set(0, 0.06, 0.44);
    headGroup.add(visor);
    avatarGroup.add(headGroup);

    avatarGroup.position.set(0, 0.28, 2);
    scene.add(avatarGroup);

    // Classic Brick Spawn House / Tower (9-part Group, grounded at Y=0)
    const houseGroup = new THREE.Group();
    const houseBaseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78, metalness: 0.1 });
    const houseWallMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.72, metalness: 0.08 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.15 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5, metalness: 0.1 });
    const windowGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
      roughness: 0.15,
    });

    const foundation = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.5, 6.6), houseBaseMat);
    foundation.position.y = 0.25;
    foundation.receiveShadow = true;
    foundation.castShadow = true;
    houseGroup.add(foundation);

    const mainBody = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.4, 5.8), houseWallMat);
    mainBody.position.y = 2.7;
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    houseGroup.add(mainBody);

    const roofLower = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.45, 6.6), roofMat);
    roofLower.position.y = 5.12;
    roofLower.castShadow = true;
    houseGroup.add(roofLower);

    const roofUpper = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.65, 5.0), roofMat);
    roofUpper.position.y = 5.65;
    roofUpper.castShadow = true;
    houseGroup.add(roofUpper);

    const roofTopCap = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.55, 3.4), roofMat);
    roofTopCap.position.y = 6.2;
    roofTopCap.castShadow = true;
    houseGroup.add(roofTopCap);

    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.6, 0.35), trimMat);
    doorFrame.position.set(0, 1.8, 2.88);
    houseGroup.add(doorFrame);

    const doorPanel = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 2.35, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.3 }),
    );
    doorPanel.position.set(0, 1.7, 2.9);
    houseGroup.add(doorPanel);

    const windowOffsets: Array<[number, number, number]> = [
      [-2.0, 3.0, 2.92],
      [2.0, 3.0, 2.92],
      [-3.42, 3.0, 0],
      [3.42, 3.0, 0],
    ];
    windowOffsets.forEach(([wx, wy, wz]) => {
      const isSide = Math.abs(wx) > 3;
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(isSide ? 0.2 : 1.25, 1.25, isSide ? 1.25 : 0.2),
        trimMat,
      );
      frame.position.set(wx, wy, wz);
      houseGroup.add(frame);

      const pane = new THREE.Mesh(
        new THREE.BoxGeometry(isSide ? 0.24 : 0.96, 0.96, isSide ? 0.96 : 0.24),
        windowGlowMat,
      );
      pane.position.set(wx, wy, wz);
      houseGroup.add(pane);
    });

    houseGroup.position.set(1.5, 0, -6.5);
    scene.add(houseGroup);

    // Streetlamps with PointLights (x3, composite 5-part Group)
    const lampLights: THREE.PointLight[] = [];
    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 2.0,
      roughness: 0.15,
    });
    const lampMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.85 });

    const lampCoords: Array<[number, number, number]> = [
      [-4.8, 0, -2.5],
      [-5.2, 0, 5.2],
      [6.4, 0, 3.2],
    ];

    lampCoords.forEach(([lx, ly, lz]) => {
      const lamp = new THREE.Group();
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.35, 0.7), lampMetalMat);
      plinth.position.y = 0.175;
      plinth.castShadow = true;
      lamp.add(plinth);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 4.4, 10), lampMetalMat);
      pole.position.y = 2.55;
      pole.castShadow = true;
      lamp.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.14), lampMetalMat);
      arm.position.set(0.42, 4.72, 0);
      lamp.add(arm);

      const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 0.28, 6), lampMetalMat);
      hood.position.set(0.82, 4.6, 0);
      lamp.add(hood);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), lampBulbMat);
      bulb.position.set(0.82, 4.38, 0);
      lamp.add(bulb);

      const point = new THREE.PointLight(0xffb84d, 4.5, 18, 1.7);
      point.position.set(0.82, 4.2, 0);
      lamp.add(point);
      lampLights.push(point);

      lamp.position.set(lx, ly, lz);
      if (lx > 0) lamp.rotation.y = Math.PI;
      scene.add(lamp);
    });

    // Energy Crystal Pedestal (4-part Group)
    const shrineGroup = new THREE.Group();
    const shrineBase = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.5, 8), spawnTrimMat);
    shrineBase.position.y = 0.25;
    shrineBase.castShadow = true;
    shrineBase.receiveShadow = true;
    shrineGroup.add(shrineBase);

    const shrineCollar = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.08, 10, 24), lampMetalMat);
    shrineCollar.rotation.x = Math.PI / 2;
    shrineCollar.position.y = 0.55;
    shrineGroup.add(shrineCollar);

    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.35,
      roughness: 0.12,
      metalness: 0.25,
      clearcoat: 1.0,
    });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), crystalMat);
    crystal.position.y = 1.65;
    crystal.castShadow = true;
    shrineGroup.add(crystal);

    const crystalLight = new THREE.PointLight(0x38bdf8, 2.5, 12, 1.8);
    crystalLight.position.set(0, 1.7, 0);
    shrineGroup.add(crystalLight);

    shrineGroup.position.set(-6.5, 0, -7.2);
    scene.add(shrineGroup);

    // Blocky Stylized Trees (x5, multi-part Group)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.88, metalness: 0.02 });
    const leafColors = [0x22c55e, 0x16a34a, 0x15803d];
    const treePositions: Array<[number, number, number]> = [
      [-10.5, 0, -1.8],
      [-9.8, 0, 7.5],
      [9.4, 0, -3.5],
      [10.2, 0, 6.2],
      [-3.5, 0, -11.2],
    ];
    treePositions.forEach(([tx, ty, tz], idx) => {
      const tree = new THREE.Group();
      const s = 0.9 + (idx % 3) * 0.15;

      const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.72, 2.4, 0.72), trunkMat);
      trunk.position.y = 1.2;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      tree.add(trunk);

      const leafMat = new THREE.MeshStandardMaterial({
        color: leafColors[idx % leafColors.length],
        roughness: 0.78,
        metalness: 0.03,
      });

      const canopy1 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.5, 2.8), leafMat);
      canopy1.position.y = 2.95;
      canopy1.castShadow = true;
      tree.add(canopy1);

      const canopy2 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.3, 2.1), leafMat);
      canopy2.position.y = 4.15;
      canopy2.castShadow = true;
      tree.add(canopy2);

      const canopy3 = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.95, 1.25), leafMat);
      canopy3.position.y = 5.1;
      canopy3.castShadow = true;
      tree.add(canopy3);

      tree.scale.setScalar(s);
      tree.position.set(tx, ty, tz);
      scene.add(tree);
    });

    // Post-Processing Composer (GPU only; software WebGL renders directly per skill)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let gradePass: ShaderPass | null = null;

    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));

      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.75, 0.45, 0.6);
      composer.addPass(bloomPass);

      gradePass = new ShaderPass(CustomGradeShader);
      gradePass.uniforms.uResolution.value.set(width, height);
      composer.addPass(gradePass);
    }

    // Reusable math helpers outside loop (zero GC)
    const _sunDir = new THREE.Vector3();
    const _daySunColor = new THREE.Color('#fff7ed');
    const _sunsetColor = new THREE.Color('#fb923c');
    const _moonColor = new THREE.Color('#93c5fd');
    const _tintColor = new THREE.Color();
    const _fogColor = new THREE.Color();
    const _skyTop = new THREE.Color();
    const _skyHoriz = new THREE.Color();

    const applyShaderState = (elapsed: number) => {
      const cfg = shaderRef.current;
      const activeMods = modsRef.current;

      const useDarkStuds = activeMods.some((m) => m.enabled && m.previewEffect === 'dark-studs');
      const useGlossyPbr = activeMods.some((m) => m.enabled && m.previewEffect === 'glossy-pbr');
      const useStarlightMod = activeMods.some((m) => m.enabled && m.previewEffect === 'starlight-sky');

      const desiredTex = useDarkStuds ? darkStudsTex : classicStudsTex;
      if (groundMat.map !== desiredTex) {
        groundMat.map = desiredTex;
        groundMat.needsUpdate = true;
      }

      const targetRoughness = useGlossyPbr ? 0.22 : 0.62;
      const targetMetal = useGlossyPbr ? 0.35 : 0.08;
      if (Math.abs(groundMat.roughness - targetRoughness) > 0.01) {
        groundMat.roughness = targetRoughness;
        groundMat.metalness = targetMetal;
      }
      torsoMat.roughness = useGlossyPbr ? 0.2 : 0.52;

      // Time of Day calculation (0..24)
      const angle = ((cfg.timeOfDay - 6) / 24) * Math.PI * 2;
      const sunY = Math.sin(angle);
      const sunX = Math.cos(angle);
      const isNight = sunY < 0.05;

      // Night factor smoothly transitions 0 (day) -> 1 (deep night)
      const nightFactor = THREE.MathUtils.clamp((0.2 - sunY) / 0.45, 0, 1);

      if (isNight) {
        // Moon direction opposite sun so scene always gets directional rim/shadows
        _sunDir.set(-sunX * 18, Math.max(6, Math.abs(sunY) * 24), -12).normalize();
      } else {
        _sunDir.set(sunX * 20, Math.max(3, sunY * 26), 12).normalize();
      }
      sunLight.position.copy(_sunDir).multiplyScalar(28);

      // Sun/Moon light color
      if (isNight) {
        sunLight.color.copy(_moonColor);
      } else if (sunY < 0.35) {
        const t = THREE.MathUtils.clamp(sunY / 0.35, 0, 1);
        sunLight.color.copy(_sunsetColor).lerp(_daySunColor, t);
      } else {
        sunLight.color.copy(_daySunColor);
      }

      const engineBoost = cfg.lightingEngine === 'Future' ? 1.0 : cfg.lightingEngine === 'ShadowMap' ? 0.85 : 0.65;
      sunLight.intensity = cfg.sunIntensity * engineBoost;

      // Hemisphere fill
      hemiLight.color.set(cfg.skyHorizonColor);
      hemiLight.groundColor.set(isNight ? '#090d16' : '#334155');
      hemiLight.intensity = cfg.ambientIntensity;

      // Fog & Sky Dome
      _fogColor.set(cfg.fogColor);
      (scene.fog as THREE.FogExp2).color.copy(_fogColor);
      (scene.fog as THREE.FogExp2).density = cfg.fogDensity;

      _skyTop.set(cfg.skyTopColor);
      _skyHoriz.set(cfg.skyHorizonColor);
      skyMat.uniforms.uTopColor.value.copy(_skyTop);
      skyMat.uniforms.uHorizonColor.value.copy(_skyHoriz);
      skyMat.uniforms.uSunDir.value.copy(_sunDir);
      skyMat.uniforms.uSunGlowColor.value.copy(isNight ? _moonColor : sunLight.color);
      skyMat.uniforms.uSunGlowStrength.value = isNight ? 0.35 : 0.75;

      // Stars fade in at night
      const starBoost = useStarlightMod ? 1.35 : 1.0;
      starMat.opacity = THREE.MathUtils.clamp(nightFactor * cfg.starsIntensity * starBoost, 0, 1);
      stars.visible = starMat.opacity > 0.02;

      // Streetlamps & Window Emissive Glow ramp up at night!
      const lampStrength = THREE.MathUtils.lerp(0.15, 5.2, nightFactor);
      for (let i = 0; i < lampLights.length; i++) {
        lampLights[i].intensity = lampStrength * (cfg.lightingEngine === 'Voxel' ? 0.65 : 1.0);
      }
      lampBulbMat.emissiveIntensity = THREE.MathUtils.lerp(0.3, 2.6, nightFactor);
      windowGlowMat.emissiveIntensity = THREE.MathUtils.lerp(0.15, 1.85, nightFactor);
      spawnGlowMat.emissiveIntensity = THREE.MathUtils.lerp(0.7, 1.9, nightFactor);

      // Animate floating crystal & avatar idle
      crystal.position.y = 1.65 + Math.sin(elapsed * 2.1) * 0.16;
      crystal.rotation.y = elapsed * 0.9;
      headGroup.rotation.y = Math.sin(elapsed * 0.7) * 0.16;
      leftArm.rotation.x = Math.sin(elapsed * 1.4) * 0.06;
      rightArm.rotation.x = -Math.sin(elapsed * 1.4) * 0.06;

      renderer.toneMappingExposure = cfg.exposure;

      if (bloomPass && gradePass) {
        bloomPass.strength = cfg.bloomStrength;
        bloomPass.threshold = cfg.bloomThreshold;
        gradePass.uniforms.uContrast.value = cfg.contrast;
        gradePass.uniforms.uSaturation.value = cfg.saturation;
        gradePass.uniforms.uTemperature.value = cfg.temperature;
        _tintColor.set(cfg.tintColor);
        gradePass.uniforms.uTintColor.value.copy(_tintColor);
        gradePass.uniforms.uTintStrength.value = cfg.tintStrength;
        gradePass.uniforms.uVignette.value = cfg.vignette;
        gradePass.uniforms.uChromatic.value = cfg.chromaticAberration;
        gradePass.uniforms.uScanlines.value = cfg.scanlines;
        gradePass.uniforms.uPixelSize.value = cfg.pixelSize;
      }
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Animation loop paced properly for both GPU and software WebGL
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();

      // Smooth damped camera preset transitions
      const goal = cameraGoalRef.current;
      if (goal.active) {
        const alpha = 1 - Math.exp(-6.5 * delta);
        camera.position.lerp(goal.pos, alpha);
        controls.target.lerp(goal.target, alpha);
        if (camera.position.distanceTo(goal.pos) < 0.05 && controls.target.distanceTo(goal.target) < 0.05) {
          camera.position.copy(goal.pos);
          controls.target.copy(goal.target);
          goal.active = false;
        }
      }

      controls.update();
      applyShaderState(elapsed);

      if (isSoftwareGl || !composer) {
        renderer.render(scene, camera);
        afterDraw(tick);
      } else {
        composer.render();
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    const handleResize = () => {
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 600;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer && bloomPass && gradePass) {
        composer.setSize(w, h);
        bloomPass.resolution.set(w, h);
        gradePass.uniforms.uResolution.value.set(w, h);
      }
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material.dispose();
          }
        }
      });

      darkStudsTex.dispose();
      classicStudsTex.dispose();
      brickTex.dispose();
      envTex.dispose();
      starGeo.dispose();
      starMat.dispose();
      composer?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handleSelectCamera = (preset: CameraPreset) => {
    setActiveCamera(preset);
    const target = CAMERA_PRESETS[preset];
    cameraGoalRef.current.pos.set(...target.pos);
    cameraGoalRef.current.target.set(...target.target);
    cameraGoalRef.current.active = true;
  };

  // Fallback CSS matching for software WebGL where EffectComposer is skipped
  const softwareFilterStyle: React.CSSProperties | undefined = softwareMode
    ? {
        filter: `contrast(${shader.contrast}) saturate(${shader.saturation}) brightness(${0.92 + (shader.exposure - 1) * 0.45})`,
      }
    : undefined;

  return (
    <div className="relative flex-1 min-h-[540px] h-full bg-[#07090d] overflow-hidden select-none">
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} style={softwareFilterStyle} className="w-full h-full" />

      {/* Software WebGL lightweight vignette/tint matching overlay (only when SwiftShader skips composer) */}
      {softwareMode && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle at center, transparent ${Math.round(68 - shader.vignette * 32)}%, rgba(0,0,0,${(shader.vignette * 0.78).toFixed(2)}) 100%)`,
          }}
        />
      )}

      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0B0E14] text-slate-300 text-sm">
          WebGL rendering context paused. Restoring viewport...
        </div>
      )}

      {/* Minimal Top-Left Viewport Readout */}
      <div className="pointer-events-none absolute top-4 left-4 z-10 flex items-center gap-3 px-3.5 py-2 rounded-lg bg-[#131822]/95 border border-slate-800 text-xs text-slate-300">
        <span className="font-display font-semibold text-slate-100">{shader.name}</span>
        <span aria-hidden="true" className="text-slate-600">·</span>
        <span className="font-mono tabular-nums text-slate-400">{formatTime24(shader.timeOfDay)}</span>
        <span aria-hidden="true" className="text-slate-600">·</span>
        <span className="text-slate-400">{shader.lightingEngine}</span>
      </div>

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div
        className={`absolute left-1/2 -translate-x-1/2 z-10 w-[min(860px,94%)] transition-transform duration-200 ease-out ${
          dockVisible ? 'bottom-4 translate-y-0' : 'bottom-4 translate-y-[calc(100%-30px)]'
        }`}
      >
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={() => setDockVisible((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#131822] border border-slate-800 text-[11px] font-medium text-slate-300 hover:text-white hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {dockVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{dockVisible ? 'Hide Controls (H)' : 'Show Controls (H)'}</span>
          </button>
        </div>

        <div className="rounded-xl bg-[#131822]/95 border border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          {/* Quick Time of Day Switcher */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-400 mr-1 whitespace-nowrap">Time</span>
            <button
              type="button"
              onClick={() =>
                onUpdateShader({
                  timeOfDay: 23.2,
                  skyTopColor: '#050814',
                  skyHorizonColor: '#132042',
                  fogColor: '#0c1326',
                  ambientIntensity: 0.35,
                  sunIntensity: 0.45,
                  starsIntensity: 0.95,
                })
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                shader.timeOfDay >= 20 || shader.timeOfDay < 5
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Night</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateShader({
                  timeOfDay: 6.4,
                  skyTopColor: '#1e3a5f',
                  skyHorizonColor: '#fb923c',
                  fogColor: '#52404e',
                  ambientIntensity: 0.55,
                  sunIntensity: 1.15,
                  starsIntensity: 0.15,
                })
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                shader.timeOfDay >= 5 && shader.timeOfDay < 9
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Sunrise className="w-3.5 h-3.5" />
              <span>Dawn</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateShader({
                  timeOfDay: 13.5,
                  skyTopColor: '#2563eb',
                  skyHorizonColor: '#bae6fd',
                  fogColor: '#b7d4f2',
                  ambientIntensity: 0.72,
                  sunIntensity: 1.65,
                  starsIntensity: 0,
                })
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                shader.timeOfDay >= 9 && shader.timeOfDay < 17
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Day</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateShader({
                  timeOfDay: 18.3,
                  skyTopColor: '#1e294f',
                  skyHorizonColor: '#f97316',
                  fogColor: '#6b3a2e',
                  ambientIntensity: 0.52,
                  sunIntensity: 1.35,
                  starsIntensity: 0.2,
                })
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                shader.timeOfDay >= 17 && shader.timeOfDay < 20
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Sunset className="w-3.5 h-3.5" />
              <span>Sunset</span>
            </button>
          </div>

          {/* Quick Shader Presets */}
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-[340px]">
            {presets.slice(0, 4).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  shader.id === preset.id
                    ? 'bg-slate-100 text-slate-900'
                    : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>

          {/* Camera Angles */}
          <div className="flex items-center gap-1 bg-[#0B0E14] p-1 rounded-lg border border-slate-800">
            {(Object.keys(CAMERA_PRESETS) as CameraPreset[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectCamera(key)}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeCamera === key
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {CAMERA_PRESETS[key].label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
