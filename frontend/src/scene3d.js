import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";

const DEFAULT_CAMERA_POS = new THREE.Vector3(11.6, 6.2, 15.6);
const DEFAULT_TARGET = new THREE.Vector3(0, 3.1, 0);
const START_ALTITUDE = 5.5;
const GROUND_Y = 0.0;
const GRAVITY_VIS = 1.62; // Real lunar surface gravity (m/s^2).

export const DEFAULT_LANDER_CONFIG = {
  mass_kg: 1000,
  leg_spread_m: 4.5,
  cg_height_m: 1.2,
  vertical_speed_m_s: 1.0,
  horizontal_drift_m_s: 0.2,
};

/** Compute illustrative bounce response parameters directly from the lander configuration. */
export function computeBounceProfile(config = {}) {
  const mass = THREE.MathUtils.clamp(Number(config.mass_kg ?? 1000), 300, 3000);
  const legSpread = THREE.MathUtils.clamp(Number(config.leg_spread_m ?? 4.5), 2, 8);
  const cgHeight = THREE.MathUtils.clamp(Number(config.cg_height_m ?? 1.2), 0.5, 4);
  const vSpeed = THREE.MathUtils.clamp(Number(config.vertical_speed_m_s ?? 1.0), 0, 5);
  const hDrift = THREE.MathUtils.clamp(Number(config.horizontal_drift_m_s ?? 0.2), 0, 2);

  // Normalized mass ratio: 0.0 (lightest, 300 kg) -> 1.0 (heaviest, 3000 kg)
  const massT = (mass - 300) / 2700;
  // Heavier lander (more weight) absorbs impact -> lower restitution, fewer & smaller bounces.
  // Lighter lander (less weight) retains more energy -> higher restitution, more bounces.
  const restitution = THREE.MathUtils.lerp(0.56, 0.24, Math.pow(massT, 0.68));
  const maxBounces = Math.round(THREE.MathUtils.lerp(4, 1, Math.pow(massT, 0.78)));

  // Unified Moon-gravity kinematics (g = 1.62 m/s^2):
  // Calm powered lunar descent followed by natural elastic reflection (v_rebound = e * |v_impact|).
  const descentAccel = THREE.MathUtils.lerp(0.28, 0.56, vSpeed / 5.0);
  const initialDownVy = -THREE.MathUtils.lerp(0.25, 0.78, vSpeed / 5.0);
  const impactSpeed = Math.sqrt(initialDownVy * initialDownVy + 2 * descentAccel * START_ALTITUDE);
  const firstReboundVy = impactSpeed * restitution;
  const firstBounceApex = (firstReboundVy * firstReboundVy) / (2 * GRAVITY_VIS);

  const compressionTarget = THREE.MathUtils.clamp(
    0.07 + massT * 0.14 + vSpeed * 0.015,
    0.07,
    0.24
  );

  // Stability ratio (narrow legs + high CoG = slightly more slow inertial sway on touchdown)
  const tipLimitDeg = (Math.atan((legSpread / 2) / cgHeight) * 180) / Math.PI;
  const wobbleScale = THREE.MathUtils.clamp((72 - tipLimitDeg) / 52, 0.35, 1.6);
  const wobbleAmp = THREE.MathUtils.clamp((0.020 + vSpeed * 0.008 + hDrift * 0.018) * wobbleScale, 0.012, 0.08);

  const dustStrength = THREE.MathUtils.clamp(0.45 + massT * 0.35 + vSpeed * 0.08, 0.4, 0.95);

  return {
    mass,
    legSpread,
    cgHeight,
    vSpeed,
    hDrift,
    massT,
    restitution,
    maxBounces,
    descentAccel,
    initialDownVy,
    impactSpeed,
    firstBounceApex,
    compressionTarget,
    tipLimitDeg,
    wobbleAmp,
    dustStrength,
  };
}

// Deterministic pseudo-random helper so terrain craters/rocks are stable across reloads.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createRegolithTextures() {
  const size = 512;
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext("2d");

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d");

  ctx.fillStyle = "#8a8d91";
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(4219);
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 24 + rand() * 75;
    const shade = Math.floor(105 + rand() * 62);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${shade},${shade},${shade + 3},0.22)`);
    g.addColorStop(1, "rgba(138,141,145,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 2.2;
    const light = rand() > 0.45 ? 195 : 70;
    ctx.fillStyle = `rgba(${light},${light},${light},0.22)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    const bVal = rand() > 0.5 ? 175 : 85;
    bCtx.fillStyle = `rgba(${bVal},${bVal},${bVal},0.35)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  for (let i = 0; i < 28; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 18;
    const g = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
    g.addColorStop(0, "rgba(55,58,62,0.45)");
    g.addColorStop(0.7, "rgba(92,96,100,0.22)");
    g.addColorStop(0.88, "rgba(195,198,200,0.28)");
    g.addColorStop(1, "rgba(138,141,145,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    const bg = bCtx.createRadialGradient(x, y, r * 0.15, x, y, r);
    bg.addColorStop(0, "rgba(35,35,35,0.6)");
    bg.addColorStop(0.85, "rgba(215,215,215,0.4)");
    bg.addColorStop(1, "rgba(128,128,128,0)");
    bCtx.fillStyle = bg;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);
  return { map, bumpMap };
}

function createGoldFoilTexture() {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#c89731";
  ctx.fillRect(0, 0, size, size);
  const rand = mulberry32(991);
  for (let i = 0; i < 320; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 10 + rand() * 28;
    const h = 8 + rand() * 22;
    const tone = rand();
    ctx.fillStyle =
      tone > 0.65
        ? "rgba(255,218,108,0.28)"
        : tone > 0.3
        ? "rgba(165,112,24,0.25)"
        : "rgba(92,58,12,0.22)";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + (rand() - 0.5) * 14);
    ctx.lineTo(x + w * 0.7, y + h);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSolarCellTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0e2240";
  ctx.fillRect(0, 0, 256, 128);
  const cols = 8;
  const rows = 4;
  const cw = 256 / cols;
  const ch = 128 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? "#13325f" : "#102b52";
      ctx.fillRect(col * cw + 2, r * ch + 2, cw - 4, ch - 4);
      ctx.strokeStyle = "rgba(130,190,255,0.45)";
      ctx.lineWidth = 1;
      ctx.strokeRect(col * cw + 2, r * ch + 2, cw - 4, ch - 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createEarthTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#dbeafe");
  g.addColorStop(0.15, "#1d4ed8");
  g.addColorStop(0.5, "#0284c7");
  g.addColorStop(0.85, "#1e3a8a");
  g.addColorStop(1, "#e2e8f0");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  const rand = mulberry32(2026);
  ctx.fillStyle = "rgba(74, 150, 92, 0.72)";
  for (let i = 0; i < 14; i++) {
    ctx.beginPath();
    ctx.ellipse(rand() * 256, 28 + rand() * 72, 10 + rand() * 22, 6 + rand() * 14, rand() * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  for (let i = 0; i < 24; i++) {
    ctx.beginPath();
    ctx.ellipse(rand() * 256, rand() * 128, 12 + rand() * 26, 3 + rand() * 5, rand() * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const REGION_SITE_PROFILES = {
  "Mare Tranquillitatis": {
    seed: 101,
    groundColor: 0x6f757c,
    rockColor: 0x565b62,
    darkRockColor: 0x3f4348,
    hemiSky: 0xbfd4ea,
    hemiGround: 0x1d1c20,
    hemiIntensity: 0.92,
    sunPos: [-5, 19, 8],
    sunColor: 0xfff5e4,
    sunIntensity: 3.15,
    earthPos: [-12, 14.5, -28],
    craterDepthScale: 0.55,
    ridgeAmp: 0.08,
    rockCount: 16,
    horizonLift: 0.25,
    fogColor: 0x050912,
  },
  "Oceanus Procellarum": {
    seed: 202,
    groundColor: 0x596069,
    rockColor: 0x454a52,
    darkRockColor: 0x30343a,
    hemiSky: 0x9ab3cf,
    hemiGround: 0x15171d,
    hemiIntensity: 0.78,
    sunPos: [14, 11, 6],
    sunColor: 0xf4f6ff,
    sunIntensity: 3.05,
    earthPos: [10, 12.0, -28],
    craterDepthScale: 0.78,
    ridgeAmp: 0.11,
    rockCount: 24,
    horizonLift: 0.35,
    fogColor: 0x04070e,
  },
  "Lunar South Pole": {
    seed: 303,
    groundColor: 0xafb7c2,
    rockColor: 0x7d8490,
    darkRockColor: 0x4f5661,
    hemiSky: 0x8bb8ea,
    hemiGround: 0x1a202b,
    hemiIntensity: 0.62,
    sunPos: [-18, 4.6, 5],
    sunColor: 0xeaf2ff,
    sunIntensity: 3.55,
    earthPos: [-16, 4.8, -28],
    craterDepthScale: 1.48,
    ridgeAmp: 0.22,
    rockCount: 40,
    horizonLift: 0.85,
    fogColor: 0x040914,
  },
  "Mare Imbrium": {
    seed: 404,
    groundColor: 0x828488,
    rockColor: 0x64666b,
    darkRockColor: 0x47494d,
    hemiSky: 0xc2d5e8,
    hemiGround: 0x222024,
    hemiIntensity: 0.84,
    sunPos: [11, 13, -7],
    sunColor: 0xfff8ed,
    sunIntensity: 3.0,
    earthPos: [14, 13.5, -28],
    craterDepthScale: 1.15,
    ridgeAmp: 0.16,
    rockCount: 28,
    horizonLift: 0.52,
    fogColor: 0x060a13,
  },
  "Shiv Shakti Point": {
    seed: 505,
    groundColor: 0xbbb4a8,
    rockColor: 0x8c8578,
    darkRockColor: 0x5c574f,
    hemiSky: 0xd9cbb8,
    hemiGround: 0x2b2620,
    hemiIntensity: 0.86,
    sunPos: [-15, 7.2, 10],
    sunColor: 0xffefd6,
    sunIntensity: 3.25,
    earthPos: [-15, 6.8, -28],
    craterDepthScale: 1.18,
    ridgeAmp: 0.18,
    rockCount: 34,
    horizonLift: 0.68,
    fogColor: 0x070a12,
  },
  "Mons Mouton": {
    seed: 606,
    groundColor: 0xa6acb5,
    rockColor: 0x7a808a,
    darkRockColor: 0x545963,
    hemiSky: 0xaad1f7,
    hemiGround: 0x23252c,
    hemiIntensity: 0.78,
    sunPos: [-14, 8.2, 8],
    sunColor: 0xf4f7ff,
    sunIntensity: 3.3,
    earthPos: [-14, 7.4, -28],
    craterDepthScale: 1.32,
    ridgeAmp: 0.20,
    rockCount: 32,
    horizonLift: 0.78,
    fogColor: 0x040912,
  },
};

function generateRegionCraters(profile) {
  const rand = mulberry32(profile.seed * 7919);
  const craters = [];
  const count = 9;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.55;
    const dist = 5.0 + rand() * 5.8;
    craters.push({
      x: Math.cos(angle) * dist,
      z: Math.sin(angle) * dist,
      r: 1.4 + rand() * 1.5,
      d: (0.28 + rand() * 0.34) * profile.craterDepthScale,
    });
  }
  return craters;
}

function getTerrainHeight(x, z, craters, profile) {
  const distFromCenter = Math.hypot(x, z);
  // Keep central landing zone flat even at max leg spread (8 m -> ~2.6 m scene radius).
  const padMask = THREE.MathUtils.smoothstep(distFromCenter, 2.7, 4.4);
  if (padMask <= 0) return 0;

  const s = profile.seed * 0.13;
  let h =
    Math.sin(x * 0.28 + s) * Math.cos(z * 0.24 - s) * profile.ridgeAmp +
    Math.sin(x * 0.62 + s * 1.7) * Math.sin(z * 0.55 + s) * (profile.ridgeAmp * 0.42);

  if (distFromCenter > 8.5) {
    h += Math.pow((distFromCenter - 8.5) * 0.16, 1.5) * profile.horizonLift;
  }

  for (const c of craters) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < c.r * 1.45) {
      const u = d / c.r;
      if (u < 0.85) {
        h -= c.d * (1 - (u / 0.85) * (u / 0.85));
      } else {
        const rimT = (u - 0.85) / 0.6;
        h += c.d * 0.28 * Math.sin(rimT * Math.PI);
      }
    }
  }
  return h * padMask;
}

function createStarfield() {
  const count = 1600;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const rand = mulberry32(777);
  for (let i = 0; i < count; i++) {
    const r = 42 + rand() * 48;
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) - 8;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const tint = rand();
    if (tint > 0.82) {
      colors[i * 3] = 0.72;
      colors[i * 3 + 1] = 0.86;
      colors[i * 3 + 2] = 1.0;
    } else if (tint < 0.12) {
      colors[i * 3] = 1.0;
      colors[i * 3 + 1] = 0.9;
      colors[i * 3 + 2] = 0.75;
    } else {
      const b = 0.7 + rand() * 0.3;
      colors[i * 3] = b;
      colors[i * 3 + 1] = b;
      colors[i * 3 + 2] = b;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.22,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}

/** Helper to orient and stretch a cylinder mesh cleanly between two 3D points. */
function placeStrutBetween(mesh, start, end, radiusScale = 1) {
  const dir = end.clone().sub(start);
  const len = Math.max(0.05, dir.length());
  mesh.position.copy(start).addScaledVector(dir, 0.5);
  mesh.scale.set(radiusScale, len, radiusScale);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
}

function createProceduralLander() {
  const root = new THREE.Group();
  root.name = "FIRMSITE_ProceduralLander";

  const legBaseGroup = new THREE.Group();
  legBaseGroup.name = "LegBaseGroup";
  const bodyGroup = new THREE.Group();
  bodyGroup.name = "MainBodyGroup";
  // Separate scalable spacecraft core so mass visually beefs up the tanks/hull without warping footpads!
  const coreGroup = new THREE.Group();
  coreGroup.name = "SpacecraftCore";
  // Dynamic leg strut container rebuilt/repositioned instantaneously on slider change.
  const dynamicStrutsGroup = new THREE.Group();
  dynamicStrutsGroup.name = "DynamicStruts";

  const goldAccent = new THREE.MeshStandardMaterial({
    color: 0xb8a369,
    metalness: 0.28,
    roughness: 0.55,
  });
  const hullMetal = new THREE.MeshStandardMaterial({
    color: 0xdce1e7,
    metalness: 0.25,
    roughness: 0.5,
  });
  const brushedDark = new THREE.MeshStandardMaterial({
    color: 0x3b4450,
    metalness: 0.3,
    roughness: 0.58,
  });
  const chrome = new THREE.MeshStandardMaterial({
    color: 0xb9c2cc,
    metalness: 0.5,
    roughness: 0.38,
  });
  const nozzleMat = new THREE.MeshStandardMaterial({
    color: 0x2c333c,
    metalness: 0.4,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x7aa6de });

  // ----- SIMPLE FREE-BODY LUNAR LANDER CORE (Main Body, Upper Module, Engine, CoG Marker) -----
  // Lower structural base ring
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.14, 16), brushedDark);
  basePlate.position.y = 1.18;
  coreGroup.add(basePlate);

  // Clean cylindrical main body with gold center band
  const mainBody = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.92, 0.92, 16), hullMetal);
  mainBody.position.y = 1.71;
  coreGroup.add(mainBody);

  const centerBand = new THREE.Mesh(new THREE.CylinderGeometry(0.91, 0.92, 0.2, 16), goldAccent);
  centerBand.position.y = 1.66;
  coreGroup.add(centerBand);

  // Clean upper module (capsule dome + seam ring)
  const upperCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.86, 0.12, 16), brushedDark);
  upperCollar.position.y = 2.22;
  coreGroup.add(upperCollar);

  const upperDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.76, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hullMetal
  );
  upperDome.position.y = 2.24;
  coreGroup.add(upperDome);

  // Single small top beacon LED
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), beaconMat);
  beacon.position.set(0, 3.04, 0);
  coreGroup.add(beacon);

  // Single main descent engine nozzle underneath
  const engineNozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.42, 0.56, 20, 1, true),
    nozzleMat
  );
  engineNozzle.position.y = 0.86;
  coreGroup.add(engineNozzle);

  const engineThroat = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, 18),
    new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.0 })
  );
  engineThroat.rotation.x = Math.PI / 2;
  engineThroat.position.y = 0.88;
  coreGroup.add(engineThroat);

  // Soft descent exhaust plume (shown only during active descent)
  const plumeMat = new THREE.MeshBasicMaterial({
    color: 0xffb85c,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const plumeOuter = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.9, 20, 1, true), plumeMat);
  plumeOuter.rotation.x = Math.PI;
  plumeOuter.position.y = -0.36;
  coreGroup.add(plumeOuter);

  const plumeCoreMat = new THREE.MeshBasicMaterial({
    color: 0xdff8ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const plumeCore = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.25, 16), plumeCoreMat);
  plumeCore.rotation.x = Math.PI;
  plumeCore.position.y = -0.04;
  coreGroup.add(plumeCore);

  // Prominent Free-Body Centre-of-Gravity (CoG) marker (clearly shows cg_height_m!)
  const cogIndicator = new THREE.Group();
  const cogRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.26, 0.024, 10, 28),
    new THREE.MeshBasicMaterial({ color: 0x7aa6de, transparent: true, opacity: 0.85 })
  );
  cogRing.rotation.x = Math.PI / 2;
  const cogDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.095, 14, 12),
    new THREE.MeshBasicMaterial({ color: 0xd9b86c })
  );
  cogIndicator.add(cogRing, cogDot);
  cogIndicator.position.set(0, 1.66, 1.0);
  coreGroup.add(cogIndicator);

  bodyGroup.add(coreGroup);

  // ----- FOUR CLEAN ARTICULATED LANDING LEGS (piston + sleeve + 1 diagonal brace + footpad) -----
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 12);
  const legs = [];
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + i * (Math.PI / 2);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.1, 20), goldAccent);
    const ankle = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), brushedDark);
    const piston = new THREE.Mesh(unitCyl, chrome);
    const sleeve = new THREE.Mesh(unitCyl, hullMetal);
    const brace = new THREE.Mesh(unitCyl, brushedDark);

    // Footpad & ankle stay in legBaseGroup (strictly at y = 0 on the lunar surface!).
    legBaseGroup.add(pad, ankle, piston);
    // Sleeve & single diagonal brace track body height and shock compression!
    dynamicStrutsGroup.add(sleeve, brace);

    legs.push({ angle, pad, ankle, piston, sleeve, brace });
  }

  root.add(legBaseGroup);
  root.add(bodyGroup);
  root.add(dynamicStrutsGroup);
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  root.userData = {
    isProcedural: true,
    bodyGroup,
    coreGroup,
    legBaseGroup,
    dynamicStrutsGroup,
    legs,
    plumeOuter,
    plumeCore,
    engineThroat,
    beacon,
    cogIndicator,
    bodyOffsetY: 0,
    compression: 0,
    legOuterRadius: 1.58,
    massScale: 1.0,
    strutThickness: 1.0,
  };
  return root;
}

export class LunarLandingScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onTelemetry = callbacks.onTelemetry || (() => {});
    this.onPhaseComplete = callbacks.onPhaseComplete || (() => {});
    this.onModelChange = callbacks.onModelChange || (() => {});

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    this.lander = null;
    this.proceduralLander = null;
    this.customLander = null;
    this.targetRing = null;
    this.innerRing = null;
    this.dustRing = null;
    this.dustParticles = null;
    this.dustData = [];
    this.terrainGroup = null;
    this.targetSlopeRad = 0;
    this.currentSlopeRad = 0;
    this.animationFrame = null;
    this.resizeObserver = null;
    this.loader = new GLTFLoader();

    this.landerConfig = { ...DEFAULT_LANDER_CONFIG };
    this.phase = "READY"; // READY | DESCENDING | TOUCHDOWN | BOUNCING | STABILIZED
    this.paused = false;
    this.sim = null;
    this.lastFrameTime = performance.now();
    this.telemetryHistory = [];
    this.lastTelemetryPush = 0;

    this.init();
  }

  init() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1016);
    this.scene.fog = new THREE.FogExp2(0x0c1016, 0.014);

    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 460;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 160);
    this.camera.position.copy(DEFAULT_CAMERA_POS);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.container.innerHTML = "";
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 26;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.update();

    this.addLights();
    this.scene.add(createStarfield());
    this.addDistantEarth();
    this.buildTerrain();
    this.buildLandingEffects();

    this.proceduralLander = createProceduralLander();
    this.lander = this.proceduralLander;
    this.lander.position.set(0, START_ALTITUDE, 0);
    this.scene.add(this.lander);
    this.applyLanderConfig(this.landerConfig);
    this.onModelChange("procedural", "Procedural aerospace lander");

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.emitTelemetry(START_ALTITUDE, 0, "STATIONARY", "AWAITING", 0, "PENDING", true);
    this.tryAutoLoadGLB();

    this.lastFrameTime = performance.now();
    const tick = () => {
      this.animationFrame = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;

      this.controls.update();
      this.update(dt, now);
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  /** Update the 3D lander geometry live whenever sliders change (leg spread, CoG height, mass). */
  applyLanderConfig(config = {}) {
    this.landerConfig = { ...this.landerConfig, ...config };
    const mass = THREE.MathUtils.clamp(Number(this.landerConfig.mass_kg ?? 1000), 300, 3000);
    const legSpread = THREE.MathUtils.clamp(Number(this.landerConfig.leg_spread_m ?? 4.5), 2, 8);
    const cgHeight = THREE.MathUtils.clamp(Number(this.landerConfig.cg_height_m ?? 1.2), 0.5, 4);

    // Map slider units to clear, dramatic 3D scene dimensions:
    // legSpread 2.0m -> ~1.02 radius (narrow stance), 8.0m -> ~2.55 radius (wide stance)
    const legOuterRadius = THREE.MathUtils.lerp(1.02, 2.55, (legSpread - 2.0) / 6.0);
    // cgHeight 0.5m -> body lowered slightly (bell still clears ground), 4.0m -> tall lander!
    const bodyOffsetY = THREE.MathUtils.clamp((cgHeight - 1.2) * 0.34, -0.20, 0.96);
    // Mass 300kg -> sleek/light (0.86), 3000kg -> bulky/heavy (1.18) with thicker legs!
    const massT = (mass - 300) / 2700;
    const massScale = THREE.MathUtils.lerp(0.86, 1.18, massT);
    const strutThickness = THREE.MathUtils.lerp(0.80, 1.32, massT);

    // Update landing pad target ring to wrap cleanly around the current footpad stance!
    if (this.targetRing) {
      const ringScale = (legOuterRadius + 0.38) / 1.84;
      this.targetRing.scale.set(ringScale, ringScale, 1);
    }

    const ud = this.proceduralLander?.userData;
    if (ud && ud.isProcedural) {
      ud.legOuterRadius = legOuterRadius;
      ud.bodyOffsetY = bodyOffsetY;
      ud.massScale = massScale;
      ud.strutThickness = strutThickness;

      // Scale hull width & mass fullness (keep vertical proportions anchored cleanly near lower deck)
      ud.coreGroup.scale.set(massScale, 0.94 + massT * 0.14, massScale);
      // Slight shift on CoG indicator so user sees it climb with cgHeight!
      if (ud.cogIndicator) {
        ud.cogIndicator.position.set(0, 1.65 + (cgHeight - 1.2) * 0.14, 1.08);
      }

      this.refreshLegGeometry(ud.compression || 0);
    }

    // Also scale imported Fusion 360 CAD model cleanly around its grounded base (min.y === 0).
    if (this.customLander?.userData?.normalizeGroup) {
      const sXZ = THREE.MathUtils.lerp(0.78, 1.32, (legSpread - 2) / 6);
      const sY = THREE.MathUtils.lerp(0.86, 1.22, (cgHeight - 0.5) / 3.5);
      this.customLander.userData.normalizeGroup.scale.set(sXZ, sY, sXZ);
    }
  }

  /** Reposition all 4 articulated telescopic legs, footpads, pistons, sleeves, and braces accurately. */
  refreshLegGeometry(compression = 0) {
    const ud = this.proceduralLander?.userData;
    if (!ud || !ud.isProcedural) return;

    const clampedComp = Math.max(0, Math.min(0.28, compression));
    const totalBodyShift = ud.bodyOffsetY - clampedComp;
    // Ensure engine bell bottom stays cleanly above y = 0.08 at all times.
    const safeShift = Math.max(-0.22, totalBodyShift);
    ud.bodyGroup.position.y = safeShift;

    const massScale = ud.massScale || 1.0;
    const thick = ud.strutThickness || 1.0;
    const legOuterRadius = ud.legOuterRadius || 1.58;
    const padRadius = THREE.MathUtils.lerp(0.82, 1.22, (thick - 0.8) / 0.52);

    const ankleY = 0.14;
    const shoulderRadius = 0.92 * massScale;
    const shoulderY = 1.48 * (0.94 + (massScale - 0.86) * 0.43) + safeShift;
    const braceAnchorRadius = 0.96 * massScale;
    const braceAnchorY = 1.18 * (0.94 + (massScale - 0.86) * 0.43) + safeShift;
    const vAnchorY = 1.28 * (0.94 + (massScale - 0.86) * 0.43) + safeShift;

    for (const leg of ud.legs) {
      const cos = Math.cos(leg.angle);
      const sin = Math.sin(leg.angle);

      const footPos = new THREE.Vector3(cos * legOuterRadius, ankleY, sin * legOuterRadius);
      const shoulderPos = new THREE.Vector3(cos * shoulderRadius, Math.max(0.75, shoulderY), sin * shoulderRadius);
      const lowerBraceAnchor = new THREE.Vector3(cos * braceAnchorRadius, Math.max(0.55, braceAnchorY), sin * braceAnchorRadius);

      // Footpad strictly flush on y = 0 in legBaseGroup (NEVER penetrates ground!)
      leg.pad.position.set(footPos.x, 0.045, footPos.z);
      leg.pad.scale.set(padRadius, 1, padRadius);
      leg.ankle.position.copy(footPos);

      // Lower chrome shock piston (bottom 65% from footpad upward)
      const pistonEnd = footPos.clone().lerp(shoulderPos, 0.68);
      placeStrutBetween(leg.piston, footPos, pistonEnd, 0.048 * thick);

      // Upper outer sleeve sliding over piston (top 58% downward from shoulder)
      const sleeveEnd = shoulderPos.clone().lerp(footPos, 0.56);
      placeStrutBetween(leg.sleeve, shoulderPos, sleeveEnd, 0.072 * thick);

      // Midpoint collar target for the single clean diagonal brace
      const midTarget = footPos.clone().lerp(shoulderPos, 0.46);
      placeStrutBetween(leg.brace, lowerBraceAnchor, midTarget, 0.032 * thick);
    }
  }

  addLights() {
    this.hemiLight = new THREE.HemisphereLight(0xaad1f7, 0x26242b, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff7ea, 3.1);
    this.sunLight.position.set(-11, 14, 9);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 48;
    const frustum = 14;
    this.sunLight.shadow.camera.left = -frustum;
    this.sunLight.shadow.camera.right = frustum;
    this.sunLight.shadow.camera.top = frustum;
    this.sunLight.shadow.camera.bottom = -frustum;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    const rim = new THREE.DirectionalLight(0x66b8ff, 0.62);
    rim.position.set(10, 6, -12);
    this.scene.add(rim);
  }

  addDistantEarth() {
    this.earthMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 32, 24),
      new THREE.MeshStandardMaterial({
        map: createEarthTexture(),
        roughness: 0.78,
        metalness: 0.05,
        emissive: 0x0b2545,
        emissiveIntensity: 0.35,
      })
    );
    this.earthMesh.position.set(-14, 9.5, -28);
    this.scene.add(this.earthMesh);

    this.earthHalo = new THREE.Mesh(
      new THREE.SphereGeometry(2.85, 24, 18),
      new THREE.MeshBasicMaterial({
        color: 0x56a8ff,
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
      })
    );
    this.earthHalo.position.copy(this.earthMesh.position);
    this.scene.add(this.earthHalo);
  }

  buildTerrain() {
    this.terrainGroup = new THREE.Group();
    const { map, bumpMap } = createRegolithTextures();
    this.terrainGeo = new THREE.PlaneGeometry(34, 34, 96, 96);
    this.terrainGeo.rotateX(-Math.PI / 2);

    this.terrainMat = new THREE.MeshStandardMaterial({
      map,
      bumpMap,
      bumpScale: 0.2,
      color: 0xa6acb5,
      roughness: 0.96,
      metalness: 0.02,
    });
    const terrain = new THREE.Mesh(this.terrainGeo, this.terrainMat);
    terrain.receiveShadow = true;
    this.terrainGroup.add(terrain);

    this.rocksGroup = new THREE.Group();
    this.terrainGroup.add(this.rocksGroup);

    this.hazardsGroup = new THREE.Group();
    this.terrainGroup.add(this.hazardsGroup);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x8eaad1,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    this.targetRing = new THREE.Mesh(new THREE.RingGeometry(1.78, 1.9, 64), ringMat);
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.y = 0.02;
    this.terrainGroup.add(this.targetRing);

    this.innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.0, 48),
      new THREE.MeshBasicMaterial({ color: 0x8eaad1, transparent: true, opacity: 0.2, side: THREE.DoubleSide })
    );
    this.innerRing.rotation.x = -Math.PI / 2;
    this.innerRing.position.y = 0.018;
    this.terrainGroup.add(this.innerRing);

    this.scene.add(this.terrainGroup);
    // Faint horizontal 0° reference ring so terrain tilt (patch slope) stands out clearly.
    this.levelRefRing = new THREE.Mesh(
      new THREE.RingGeometry(2.85, 2.91, 64),
      new THREE.MeshBasicMaterial({
        color: 0x8eaad1,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
      })
    );
    this.levelRefRing.rotation.x = -Math.PI / 2;
    this.levelRefRing.position.y = 0.005;
    this.levelRefRing.visible = false;
    this.scene.add(this.levelRefRing);

    this.applySiteContext("Mons Mouton", null);
  }

  /** Minimum center height so NO footpad or tipped hull ever clips through the tilted slope plane. */
  getMinLanderY(rollZ = 0, xPos = 0) {
    const legR = this.proceduralLander?.userData?.legOuterRadius || 1.58;
    const footX = legR * Math.SQRT1_2;
    const slope = this.currentSlopeRad;
    const tanS = Math.tan(slope);
    const groundAtX = xPos * tanS;
    const relRoll = rollZ - slope;
    const cosRel = Math.cos(relRoll);
    const sinRel = Math.sin(relRoll);

    // Check footpad corners relative to the sloped surface plane
    const padDrop = Math.max(0, footX * Math.abs(sinRel));
    // Also check body cylinder shoulder/dome corners when tipping past ~25°!
    const hullHeight = 2.6 + (this.proceduralLander?.userData?.bodyOffsetY || 0);
    const hullRad = 0.88 * (this.proceduralLander?.userData?.massScale || 1.0);
    const bodyDrop =
      Math.abs(relRoll) > 0.35
        ? Math.max(0, -(hullHeight * cosRel - hullRad * Math.abs(sinRel))) * 0.65
        : 0;
    const bodyLift =
      Math.abs(relRoll) > 0.35
        ? Math.max(0, hullRad * Math.abs(sinRel) * 0.92 + Math.max(0, Math.abs(sinRel) - 0.5) * 0.55)
        : 0;

    return Math.max(groundAtX, groundAtX + padDrop * cosRel + bodyDrop + bodyLift);
  }

  /** Reshape terrain craters, regolith color, boulders, sun angle, Earth position, and patch hazards live. */
  applySiteContext(regionName = "Mons Mouton", patch = null) {
    if (!this.terrainGeo || !this.terrainMat) return;
    const profile = REGION_SITE_PROFILES[regionName] || REGION_SITE_PROFILES["Mons Mouton"];
    const craters = generateRegionCraters(profile);

    // Match the landing site's actual slope angle directly from the selected patch!
    const slopeDeg = Number(patch?.slope_deg ?? 0);
    const clampedSlopeDeg = THREE.MathUtils.clamp(Number.isFinite(slopeDeg) ? slopeDeg : 0, 0, 28);
    this.targetSlopeRad = THREE.MathUtils.degToRad(clampedSlopeDeg);
    if (this.levelRefRing) {
      this.levelRefRing.visible = clampedSlopeDeg >= 1.5;
    }

    // Update terrain vertices & normals in place (fast, zero memory leak!)
    const pos = this.terrainGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, getTerrainHeight(x, z, craters, profile));
    }
    pos.needsUpdate = true;
    this.terrainGeo.computeVertexNormals();
    this.terrainMat.color.setHex(profile.groundColor);

    // Update atmosphere/lighting/Earth elevation to match lunar region character
    if (this.scene?.fog) this.scene.fog.color.setHex(profile.fogColor);
    if (this.hemiLight) {
      this.hemiLight.color.setHex(profile.hemiSky);
      this.hemiLight.groundColor.setHex(profile.hemiGround);
      this.hemiLight.intensity = profile.hemiIntensity;
    }
    if (this.sunLight) {
      this.sunLight.position.set(...profile.sunPos);
      this.sunLight.color.setHex(profile.sunColor);
      this.sunLight.intensity = profile.sunIntensity;
    }
    if (this.earthMesh && this.earthHalo) {
      this.earthMesh.position.set(...profile.earthPos);
      this.earthHalo.position.copy(this.earthMesh.position);
    }

    // Rebuild region-specific scattered boulders
    while (this.rocksGroup.children.length) {
      const child = this.rocksGroup.children.pop();
      if (child.geometry) child.geometry.dispose();
    }
    const rockMat = new THREE.MeshStandardMaterial({ color: profile.rockColor, roughness: 0.95, metalness: 0.04 });
    const darkRockMat = new THREE.MeshStandardMaterial({ color: profile.darkRockColor, roughness: 0.98, metalness: 0.02 });
    const roughnessExtra = patch && typeof patch.roughness === "number" ? Math.round(patch.roughness * 35) : 0;
    const totalRocks = profile.rockCount + roughnessExtra;
    const rand = mulberry32(profile.seed * 313 + (patch?.id || 0) * 17);
    for (let i = 0; i < totalRocks; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = 3.6 + rand() * 10.2;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const isCobble = i >= profile.rockCount;
      const radius = isCobble ? 0.08 + rand() * 0.14 : 0.14 + rand() * 0.36;
      const rockGeo = new THREE.DodecahedronGeometry(radius, rand() > 0.5 ? 1 : 0);
      const rock = new THREE.Mesh(rockGeo, rand() > 0.45 ? rockMat : darkRockMat);
      const sy = 0.45 + rand() * 0.4;
      rock.scale.set(0.8 + rand() * 0.6, sy, 0.8 + rand() * 0.5);
      rock.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
      const y = getTerrainHeight(x, z, craters, profile);
      rock.position.set(x, y + radius * sy * 0.38, z);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.rocksGroup.add(rock);
    }

    // Illustrative patch-level hazard marker boulders/craters around the landing-pad perimeter
    while (this.hazardsGroup.children.length) {
      const child = this.hazardsGroup.children.pop();
      if (child.geometry) child.geometry.dispose();
    }
    if (patch?.boulder === true) {
      const bHeight = patch.boulder_height_m ? THREE.MathUtils.clamp(patch.boulder_height_m, 0.35, 1.0) : 0.55;
      const bx = 3.1;
      const bz = 1.65;
      const hazardRock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(bHeight * 0.72, 1),
        new THREE.MeshStandardMaterial({ color: 0x8f5b52, roughness: 0.92 })
      );
      hazardRock.scale.set(1.15, 0.78, 1.0);
      hazardRock.position.set(bx, getTerrainHeight(bx, bz, craters, profile) + bHeight * 0.32, bz);
      hazardRock.castShadow = true;
      hazardRock.receiveShadow = true;
      this.hazardsGroup.add(hazardRock);

      const bMarker = new THREE.Mesh(
        new THREE.RingGeometry(bHeight * 0.85, bHeight * 1.02, 32),
        new THREE.MeshBasicMaterial({ color: 0xf07878, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
      );
      bMarker.rotation.x = -Math.PI / 2;
      bMarker.position.set(bx, getTerrainHeight(bx, bz, craters, profile) + 0.04, bz);
      this.hazardsGroup.add(bMarker);
    }
    if (patch?.crater === true) {
      const cx = -3.2;
      const cz = 1.8;
      const craterRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.92, 0.14, 10, 32),
        new THREE.MeshStandardMaterial({ color: profile.rockColor, roughness: 0.96 })
      );
      craterRim.rotation.x = Math.PI / 2;
      craterRim.position.set(cx, getTerrainHeight(cx, cz, craters, profile) + 0.05, cz);
      craterRim.receiveShadow = true;
      this.hazardsGroup.add(craterRim);

      const cMarker = new THREE.Mesh(
        new THREE.RingGeometry(1.06, 1.2, 32),
        new THREE.MeshBasicMaterial({ color: 0xf5c35e, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
      );
      cMarker.rotation.x = -Math.PI / 2;
      cMarker.position.set(cx, getTerrainHeight(cx, cz, craters, profile) + 0.04, cz);
      this.hazardsGroup.add(cMarker);
    }
  }

  buildLandingEffects() {
    // Only a subtle, flat surface contact ring ripple (no sparkle dots!).
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xbcb8ad,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.dustRing = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.92, 48), ringMat);
    this.dustRing.rotation.x = -Math.PI / 2;
    this.dustRing.position.y = 0.03;
    this.dustRing.visible = false;
    // Parent dustRing inside terrainGroup so it stays flat ON the sloped terrain!
    if (this.terrainGroup) this.terrainGroup.add(this.dustRing);
    else this.scene.add(this.dustRing);
    this.dustParticles = null;
  }

  spawnDustBurst(strength = 1.0) {
    const footR = this.proceduralLander?.userData?.legOuterRadius || 1.58;
    if (this.dustRing) {
      this.dustRing.visible = true;
      this.dustRing.scale.setScalar(Math.max(0.6, footR * 0.55));
      this.dustRing.material.opacity = Math.min(0.28, 0.24 * strength);
      this.dustRing.userData.life = 0;
      this.dustRing.userData.maxLife = 0.72 + 0.3 * strength;
      this.dustRing.userData.speed = 2.0 + 1.2 * strength;
    }
  }

  updateDust(dt) {
    if (this.dustRing && this.dustRing.visible) {
      this.dustRing.userData.life += dt;
      const t = this.dustRing.userData.life / this.dustRing.userData.maxLife;
      if (t >= 1) {
        this.dustRing.visible = false;
      } else {
        const s = 0.6 + t * this.dustRing.userData.speed;
        this.dustRing.scale.setScalar(s);
        this.dustRing.material.opacity = 0.24 * (1 - t) * (1 - t);
      }
    }
  }

  setTargetRingColor(hex) {
    if (this.targetRing) this.targetRing.material.color.setHex(hex);
    if (this.lander?.userData?.beacon) this.lander.userData.beacon.material.color.setHex(hex);
  }

  setExhaust(intensity) {
    const ud = this.lander?.userData;
    if (!ud || !ud.isProcedural) return;
    const clamped = Math.max(0, Math.min(1, intensity));
    ud.plumeOuter.material.opacity = clamped * 0.58;
    ud.plumeCore.material.opacity = clamped * 0.72;
    ud.engineThroat.material.opacity = clamped * 0.9;
    const flicker = 0.9 + Math.random() * 0.22;
    ud.plumeOuter.scale.set(0.85 + 0.3 * clamped, (0.45 + 0.85 * clamped) * flicker, 0.85 + 0.3 * clamped);
    ud.plumeCore.scale.set(0.9 + 0.2 * clamped, (0.4 + 0.8 * clamped) * flicker, 0.9 + 0.2 * clamped);
  }

  setBodyCompression(amount) {
    const ud = this.proceduralLander?.userData;
    if (ud && ud.isProcedural) {
      ud.compression = Math.max(0, Math.min(0.28, amount));
      this.refreshLegGeometry(ud.compression);
    }
  }

  startLanding(config = {}, assessment = null) {
    if (!this.lander) return;
    this.applyLanderConfig(config);
    const profile = computeBounceProfile(this.landerConfig);

    this.paused = false;
    this.phase = "DESCENDING";
    this.telemetryHistory = [];

    // Snap terrain to exact selected slope angle so touchdown & contact math match 1:1.
    this.currentSlopeRad = this.targetSlopeRad;
    if (this.terrainGroup) this.terrainGroup.rotation.z = this.currentSlopeRad;
    const startY = Math.max(START_ALTITUDE, this.getMinLanderY(0, 0) + 4.2);

    // Determine realistic landing outcome mode from backend screening verdict & flags!
    const verdict = assessment?.verdict || (
      THREE.MathUtils.radToDeg(this.currentSlopeRad) >= profile.tipLimitDeg
        ? "AVOID"
        : THREE.MathUtils.radToDeg(this.currentSlopeRad) > 12
        ? "CAUTION"
        : "SCREENING-PASS"
    );
    const flags = Array.isArray(assessment?.flags) ? assessment.flags : [];
    const hasBoulder = flags.includes("boulder_flagged");
    const hasCrater = flags.includes("crater_flagged");
    const exceedsTip = flags.includes("slope_exceeds_static_tip_limit");

    let outcomeMode = "safe"; // "safe" | "caution" | "avoid"
    let finalX = 0;
    let finalZ = 0;
    let extraTipRad = 0;
    let outcomeLabel = "STABILIZED";
    let outcomeTouchdown = "CONTACT CONFIRMED";
    let outcomeCause = "Clean landing within screening margin.";
    let outcomeColor = 0x459e72;

    if (verdict === "AVOID") {
      outcomeMode = "avoid";
      outcomeColor = 0xc45c5c;
      if (exceedsTip) {
        finalX = -0.95; // Slides downhill on steep slope
        finalZ = 0.1;
        extraTipRad = 1.15; // ~66° downhill tip-over!
        outcomeLabel = "TIPPED OVER (SLOPE)";
        outcomeTouchdown = "UNSAFE SLOPE IMPACT";
        outcomeCause = "Slope exceeded static tip-over limit — lander tipped downhill.";
      } else if (hasBoulder) {
        finalX = 0.82; // Strikes near flagged boulder
        finalZ = 0.4;
        extraTipRad = -0.94; // ~54° sharp tip away from boulder
        outcomeLabel = "TIPPED (BOULDER)";
        outcomeTouchdown = "BOULDER HAZARD IMPACT";
        outcomeCause = "Flagged boulder caused uneven footpad contact and tip-over.";
      } else if (hasCrater) {
        finalX = -0.88; // Slips toward flagged crater rim
        finalZ = 0.45;
        extraTipRad = 1.04; // ~60° tip into crater side
        outcomeLabel = "TIPPED (CRATER)";
        outcomeTouchdown = "CRATER RIM IMPACT";
        outcomeCause = "Flagged crater rim caused off-balance rebound and tip-over.";
      } else {
        finalX = -0.78;
        finalZ = 0.25;
        extraTipRad = 1.0;
        outcomeLabel = "UNSAFE / TIPPED";
        outcomeTouchdown = "UNSAFE CONTACT";
        outcomeCause = "Patch flagged AVOID — landing became unstable.";
      }
    } else if (verdict === "CAUTION") {
      outcomeMode = "caution";
      outcomeColor = 0xc9973e;
      finalX = -0.45; // Slight downhill shift
      finalZ = 0.12;
      extraTipRad = 0.16; // Noticeable ~9° precarious lean relative to slope
      outcomeLabel = "CAUTION (TILTED)";
      outcomeTouchdown = "PRECARIOUS CONTACT";
      outcomeCause = "Borderline slope/roughness — lander settled with a noticeable lean.";
    }

    const initialDriftX = Math.min(1.8, profile.hDrift * 1.1 + (outcomeMode === "avoid" ? 0.35 : 0));

    this.sim = {
      elapsed: 0,
      y: startY,
      x: -initialDriftX,
      z: initialDriftX * 0.35,
      vy: profile.initialDownVy,
      descentAccel: profile.descentAccel,
      startX: -initialDriftX,
      startZ: initialDriftX * 0.35,
      touchdownFlashTimer: 0,
      inTouchdownBanner: false,
      settlingFinal: false,
      settleTimer: 0,
      bounceCount: 0,
      maxBounces: outcomeMode === "avoid" ? Math.max(2, profile.maxBounces) : profile.maxBounces,
      restitution: outcomeMode === "avoid" ? Math.max(0.42, profile.restitution) : profile.restitution,
      compressionTarget: profile.compressionTarget * (outcomeMode === "avoid" ? 1.2 : 1.0),
      dustStrength: profile.dustStrength * (outcomeMode === "avoid" ? 1.15 : 1.0),
      compression: 0,
      compressionVel: 0,
      tiltZ: 0,
      tiltX: 0,
      wobbleAmp: profile.wobbleAmp * (outcomeMode === "avoid" ? 2.4 : outcomeMode === "caution" ? 1.9 : 1.0),
      outcomeMode,
      finalX,
      finalZ,
      finalRoll: this.currentSlopeRad + extraTipRad,
      outcomeLabel,
      outcomeTouchdown,
      outcomeCause,
      outcomeColor,
      completedNotified: false,
    };

    this.lander.position.set(this.sim.startX, startY, this.sim.startZ);
    this.lander.rotation.set(0, 0, 0);
    this.setBodyCompression(0);
    this.setExhaust(0.55);
    this.setTargetRingColor(0x7aa6de);
    if (this.dustRing) this.dustRing.visible = false;

    this.pushTelemetrySample(startY, profile.initialDownVy);
    this.emitTelemetry(startY, profile.initialDownVy, "DESCENDING", "AWAITING", 0, "PENDING", true);
  }

  togglePause() {
    if (this.phase === "READY" || this.phase === "STABILIZED" || this.phase === "CAUTION" || this.phase === "UNSAFE") {
      return this.paused;
    }
    this.paused = !this.paused;
    return this.paused;
  }

  reset() {
    this.paused = false;
    this.phase = "READY";
    this.sim = null;
    this.telemetryHistory = [];
    if (this.lander) {
      this.lander.position.set(0, START_ALTITUDE, 0);
      this.lander.rotation.set(0, 0, 0);
    }
    this.setBodyCompression(0);
    this.setExhaust(0);
    this.setTargetRingColor(0x7aa6de);
    if (this.dustRing) this.dustRing.visible = false;
    this.emitTelemetry(START_ALTITUDE, 0, "STATIONARY", "AWAITING", 0, "PENDING", true);
  }

  resetCamera() {
    this.camera.position.copy(DEFAULT_CAMERA_POS);
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.update();
  }

  zoom(factor) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.multiplyScalar(factor);
    const len = THREE.MathUtils.clamp(offset.length(), this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(len);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  pushTelemetrySample(alt, vel) {
    const t = this.sim ? this.sim.elapsed : 0;
    this.telemetryHistory.push({ t, alt: Math.max(0, alt), vel });
    if (this.telemetryHistory.length > 260) {
      this.telemetryHistory.shift();
    }
  }

  emitTelemetry(alt, vel, movement, touchdown, bounces, stabilization, force = false) {
    const now = performance.now();
    if (!force && now - this.lastTelemetryPush < 55) return;
    this.lastTelemetryPush = now;
    this.onTelemetry({
      phase: this.phase,
      paused: this.paused,
      altitude_m: Math.max(0, alt),
      velocity_m_s: vel,
      movement,
      touchdown,
      bounce_count: bounces,
      stabilization,
      history: this.telemetryHistory,
    });
  }

  update(dt, now) {
    this.updateDust(dt);

    // Smoothly glide terrain tilt to match the selected patch's exact slope angle
    if (this.terrainGroup && Math.abs(this.currentSlopeRad - this.targetSlopeRad) > 0.0005) {
      this.currentSlopeRad = THREE.MathUtils.lerp(
        this.currentSlopeRad,
        this.targetSlopeRad,
        Math.min(1, dt * 6.5)
      );
      this.terrainGroup.rotation.z = this.currentSlopeRad;
      // Keep settled lander seated cleanly on the newly tilted slope!
      if ((this.phase === "STABILIZED" || this.phase === "CAUTION") && this.lander) {
        const extra = this.sim?.outcomeMode === "caution" ? 0.16 : 0;
        this.lander.rotation.z = this.currentSlopeRad + extra;
        this.lander.position.y = this.getMinLanderY(this.lander.rotation.z, this.lander.position.x);
      }
    }

    if (this.lander?.userData?.beacon) {
      const s = 0.88 + 0.25 * Math.sin(now * 0.005);
      this.lander.userData.beacon.scale.setScalar(s);
    }

    if (this.phase === "READY") {
      if (this.lander) {
        this.lander.rotation.y += dt * 0.18;
      }
      return;
    }

    if (this.phase === "STABILIZED" || this.phase === "CAUTION" || this.phase === "UNSAFE" || this.paused || !this.sim) {
      return;
    }

    const sim = this.sim;
    sim.elapsed += dt;

    // Hydraulic strut spring-damper recovery (heavy, damped, zero jitter)
    const springK = 28;
    const dampC = 8.8;
    const accelComp = -springK * sim.compression - dampC * sim.compressionVel;
    sim.compressionVel += accelComp * dt;
    sim.compression += sim.compressionVel * dt;
    if (Math.abs(sim.compression) < 0.002 && Math.abs(sim.compressionVel) < 0.01) {
      sim.compression = 0;
      sim.compressionVel = 0;
    }
    this.setBodyCompression(sim.compression);

    if (this.phase === "DESCENDING") {
      // Single unified physics velocity: smooth controlled downward acceleration to impact.
      // Because rebound velocity = restitution * impactSpeed (< impactSpeed), there is ZERO fake jump!
      sim.vy -= sim.descentAccel * dt;
      sim.y += sim.vy * dt;

      const progress = THREE.MathUtils.clamp(1 - sim.y / START_ALTITUDE, 0, 1);
      const lateralT = progress * progress * (3 - 2 * progress);
      const targetTouchX = sim.outcomeMode === "avoid" ? sim.finalX * 0.35 : 0;
      const targetTouchZ = sim.outcomeMode === "avoid" ? sim.finalZ * 0.35 : 0;
      const x = THREE.MathUtils.lerp(sim.startX, targetTouchX, lateralT);
      const z = THREE.MathUtils.lerp(sim.startZ, targetTouchZ, lateralT);
      sim.x = x;
      sim.z = z;

      const levelFade = 1 - progress;
      const rollZ = Math.sin(progress * Math.PI) * 0.025 * Math.sign(sim.startX || 1) * levelFade;
      const contactFloorY = this.getMinLanderY(rollZ, x);
      this.lander.position.set(x, Math.max(contactFloorY, sim.y), z);
      this.lander.rotation.set(
        Math.sin(progress * Math.PI) * 0.01 * levelFade,
        0,
        rollZ
      );

      // Gentle retro-braking plume tapering off smoothly into touchdown
      const thrust = Math.max(0, 0.58 * (1 - Math.pow(progress, 2.2)));
      this.setExhaust(thrust);

      const agl = Math.max(0, sim.y - contactFloorY);
      this.pushTelemetrySample(agl, sim.vy);
      this.emitTelemetry(agl, sim.vy, "DESCENDING", "AWAITING", 0, "PENDING");

      if (sim.y <= contactFloorY) {
        // Exact elastic reflection of real falling momentum — NEVER launches faster than impact!
        const impactSpeed = Math.abs(sim.vy);
        sim.y = contactFloorY;
        sim.vy = impactSpeed * sim.restitution;
        sim.bounceCount = 1;
        sim.compression = sim.compressionTarget * 0.42;
        sim.compressionVel = sim.compressionTarget * 3.0;
        sim.touchdownFlashTimer = 0;
        sim.inTouchdownBanner = true;
        sim.tiltZ = sim.wobbleAmp * 0.65 * (sim.outcomeMode === "avoid" ? Math.sign(sim.finalRoll - this.currentSlopeRad || 1) : 1);
        sim.tiltX = -sim.wobbleAmp * 0.40;
        this.setExhaust(0);
        this.setTargetRingColor(sim.outcomeMode === "avoid" ? 0xc45c5c : 0xc9973e);
        this.spawnDustBurst(sim.dustStrength);
        this.pushTelemetrySample(0, sim.vy);
        this.phase = "TOUCHDOWN";
        this.emitTelemetry(0, sim.vy, "TOUCHDOWN / REBOUND", sim.outcomeMode === "avoid" ? "UNSAFE CONTACT" : "CONTACT DETECTED", 1, "PENDING", true);
        this.phase = "BOUNCING";
      }
      return;
    }

    if (this.phase === "BOUNCING") {
      if (sim.inTouchdownBanner) {
        sim.touchdownFlashTimer += dt;
        if (sim.touchdownFlashTimer >= 0.2) {
          sim.inTouchdownBanner = false;
          this.setTargetRingColor(sim.outcomeMode === "avoid" ? 0xc45c5c : 0xc9973e);
        }
      }

      if (sim.settlingFinal) {
        sim.settleTimer += dt;
        const settleRate = sim.outcomeMode === "avoid" ? 3.2 : sim.outcomeMode === "caution" ? 4.8 : 6.5;
        const settleDuration = sim.outcomeMode === "avoid" ? 1.05 : sim.outcomeMode === "caution" ? 0.65 : 0.42;
        const k = Math.min(1, dt * settleRate);

        sim.x = THREE.MathUtils.lerp(sim.x, sim.finalX, k);
        sim.z = THREE.MathUtils.lerp(sim.z, sim.finalZ, k);
        this.lander.rotation.x = THREE.MathUtils.lerp(this.lander.rotation.x, sim.outcomeMode === "avoid" ? 0.08 : 0, k);
        this.lander.rotation.z = THREE.MathUtils.lerp(this.lander.rotation.z, sim.finalRoll, k);
        this.lander.position.set(sim.x, this.getMinLanderY(this.lander.rotation.z, sim.x), sim.z);
        this.pushTelemetrySample(0, 0);
        this.emitTelemetry(
          0,
          0,
          sim.outcomeMode === "avoid" ? "TIPPING OVER" : "SETTLING",
          sim.outcomeMode === "avoid" ? "UNSAFE CONTACT" : "CONTACT DETECTED",
          sim.bounceCount,
          "PENDING"
        );

        if (sim.settleTimer >= settleDuration) {
          this.lander.rotation.set(sim.outcomeMode === "avoid" ? 0.08 : 0, 0, sim.finalRoll);
          this.lander.position.set(sim.finalX, this.getMinLanderY(sim.finalRoll, sim.finalX), sim.finalZ);
          this.setBodyCompression(sim.outcomeMode === "avoid" ? 0.08 : 0);
          this.setExhaust(0);
          this.setTargetRingColor(sim.outcomeColor);
          this.phase =
            sim.outcomeMode === "avoid"
              ? "UNSAFE"
              : sim.outcomeMode === "caution"
              ? "CAUTION"
              : "STABILIZED";
          this.pushTelemetrySample(0, 0);
          this.emitTelemetry(
            0,
            0,
            sim.outcomeMode === "avoid" ? "UNSTABLE / TIPPED" : "STATIONARY",
            sim.outcomeTouchdown,
            sim.bounceCount,
            sim.outcomeLabel,
            true
          );
          if (!sim.completedNotified) {
            sim.completedNotified = true;
            this.onPhaseComplete(this.phase, {
              bounceCount: sim.bounceCount,
              outcomeMode: sim.outcomeMode,
              cause: sim.outcomeCause,
            });
          }
        }
        return;
      }

      // Same unified gravity integration for every progressively smaller bounce
      sim.vy -= GRAVITY_VIS * dt;
      sim.y += sim.vy * dt;

      const wobblePhase = sim.elapsed * (sim.outcomeMode === "avoid" ? 3.1 : 2.6);
      sim.tiltZ *= Math.pow(0.58, dt);
      sim.tiltX *= Math.pow(0.58, dt);

      // Drift gradually toward safe center OR hazardous slip/tip zone!
      const driftRate = Math.min(1, dt * (sim.outcomeMode === "avoid" ? 2.4 : 1.6));
      sim.x = THREE.MathUtils.lerp(sim.x, sim.finalX * 0.72, driftRate);
      sim.z = THREE.MathUtils.lerp(sim.z, sim.finalZ * 0.72, driftRate);

      // Roll tilts smoothly onto slope (SAFE), leaning (CAUTION), or progressively past tipping point (AVOID)!
      const targetRollNow =
        sim.outcomeMode === "avoid"
          ? THREE.MathUtils.lerp(this.currentSlopeRad, sim.finalRoll, Math.min(1, sim.bounceCount * 0.35))
          : sim.outcomeMode === "caution"
          ? this.currentSlopeRad + 0.12
          : this.currentSlopeRad;
      const nextRoll = THREE.MathUtils.lerp(
        this.lander.rotation.z,
        targetRollNow + sim.tiltZ * Math.sin(wobblePhase),
        Math.min(1, dt * 4.5)
      );
      const bounceFloorY = this.getMinLanderY(nextRoll, sim.x);

      if (sim.y <= bounceFloorY) {
        sim.y = bounceFloorY;
        const impactSpeed = Math.abs(sim.vy);

        if (sim.bounceCount >= sim.maxBounces || impactSpeed * sim.restitution < 0.18) {
          sim.settlingFinal = true;
          sim.settleTimer = 0;
          sim.compression = Math.min(0.2, sim.compressionTarget * 0.45);
          sim.compressionVel = sim.outcomeMode === "avoid" ? 0.9 : 0.65;
          return;
        }

        sim.bounceCount += 1;
        sim.vy = impactSpeed * sim.restitution;
        sim.compression = Math.min(0.22, sim.compressionTarget * 0.28 + impactSpeed * 0.035);
        sim.compressionVel = Math.min(1.2, impactSpeed * 0.5);
        sim.tiltZ = (sim.bounceCount % 2 === 0 ? -1 : 1) * sim.wobbleAmp * Math.pow(0.62, sim.bounceCount - 1);
        sim.tiltX = (sim.bounceCount % 2 === 0 ? 1 : -1) * sim.wobbleAmp * 0.52 * Math.pow(0.62, sim.bounceCount - 1);
        this.spawnDustBurst(Math.max(0.20, sim.dustStrength * 0.6 * Math.pow(0.6, sim.bounceCount - 1)));
      }

      const finalY = Math.max(bounceFloorY, sim.y);
      this.lander.position.set(sim.x, finalY, sim.z);
      this.lander.rotation.set(
        sim.tiltX * Math.cos(wobblePhase * 0.85),
        0,
        nextRoll
      );

      const agl = Math.max(0, finalY - bounceFloorY);
      const displayPhase = sim.inTouchdownBanner ? "TOUCHDOWN" : "BOUNCING";
      const movement = sim.vy > 0.08 ? "REBOUNDING" : sim.vy < -0.08 ? "SETTLING" : "APEX";
      this.pushTelemetrySample(agl, sim.vy);
      const prevPhase = this.phase;
      this.phase = displayPhase;
      this.emitTelemetry(agl, sim.vy, movement, sim.outcomeMode === "avoid" ? "UNSAFE CONTACT" : "CONTACT DETECTED", sim.bounceCount, "PENDING");
      this.phase = prevPhase;
    }
  }

  async tryAutoLoadGLB() {
    try {
      const statusRes = await fetch("/api/model-status");
      if (statusRes.ok && (statusRes.headers.get("content-type") || "").includes("application/json")) {
        const info = await statusRes.json();
        if (!info.glb_available) return;
      }
      const url = "/models/lander.glb";
      const res = await fetch(url, { method: "HEAD" });
      if (!res.ok) return;
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("text/html")) return;
      await this.loadGLBFromUrl(url, "Fusion 360 GLB (/models/lander.glb)");
    } catch {
      // Silently stay on procedural lander when no GLB is present.
    }
  }

  _mountCustomModel(model, label) {
    const normalizeGroup = new THREE.Group();
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const baseScale = 3.6 / maxDim;
    model.scale.setScalar(baseScale);

    model.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(model);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= scaledBox.min.y;

    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (!obj.material) {
          obj.material = new THREE.MeshStandardMaterial({ color: 0xcbd5df, metalness: 0.65, roughness: 0.35 });
        }
      }
    });

    normalizeGroup.add(model);
    const wrapper = new THREE.Group();
    wrapper.add(normalizeGroup);
    wrapper.userData = { isProcedural: false, bodyGroup: model, normalizeGroup, baseScale };

    const prevPos = this.lander ? this.lander.position.clone() : new THREE.Vector3(0, START_ALTITUDE, 0);
    const prevRot = this.lander ? this.lander.rotation.clone() : new THREE.Euler(0, 0, 0);
    if (this.lander) this.scene.remove(this.lander);
    this.customLander = wrapper;
    this.lander = this.customLander;
    this.lander.position.copy(prevPos);
    this.lander.rotation.copy(prevRot);
    this.scene.add(this.lander);
    this.applyLanderConfig(this.landerConfig);
    this.onModelChange("glb", label);
    return label;
  }

  async loadModelFromFile(file) {
    if (!file) throw new Error("No file selected");
    const name = file.name || "model";
    const ext = name.split(".").pop().toLowerCase();

    if (ext === "glb" || ext === "gltf") {
      const buffer = await file.arrayBuffer();
      return new Promise((resolve, reject) => {
        try {
          this.loader.parse(
            buffer,
            "",
            (gltf) => {
              try {
                const res = this._mountCustomModel(gltf.scene, `CAD Model (${name})`);
                resolve(res);
              } catch (e) {
                reject(e);
              }
            },
            (err) => {
              const msg = err?.message || String(err || "Invalid GLB/GLTF");
              if (/draco/i.test(msg)) {
                reject(new Error("Draco-compressed GLB detected. Re-export from Blender with Compression OFF."));
              } else {
                reject(new Error(msg));
              }
            }
          );
        } catch (err) {
          reject(err);
        }
      });
    }

    if (ext === "obj") {
      const text = await file.text();
      const obj = new OBJLoader().parse(text);
      const mat = new THREE.MeshStandardMaterial({ color: 0xd0d8e0, metalness: 0.6, roughness: 0.38 });
      obj.traverse((child) => {
        if (child.isMesh) {
          child.material = mat;
        }
      });
      return this._mountCustomModel(obj, `OBJ Model (${name})`);
    }

    if (ext === "stl") {
      const buffer = await file.arrayBuffer();
      const geo = new STLLoader().parse(buffer);
      geo.computeVertexNormals();
      // Fusion 360 STL exports are typically Z-up; rotate cleanly to Three.js Y-up.
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({ color: 0xcbd5df, metalness: 0.68, roughness: 0.32 });
      const mesh = new THREE.Mesh(geo, mat);
      const group = new THREE.Group();
      group.add(mesh);
      return this._mountCustomModel(group, `STL Model (${name})`);
    }

    if (ext === "step" || ext === "stp") {
      const buffer = await file.arrayBuffer();
      const fileBytes = new Uint8Array(buffer);
      // Lazy-load official browser build from /wasm/occt-import-js.js (avoids Vite CJS/Node externalization bugs).
      if (!this._occtInstance) {
        if (typeof window.occtimportjs !== "function") {
          await new Promise((resolve, reject) => {
            const existing = document.querySelector('script[data-occt="true"]');
            if (existing) {
              existing.addEventListener("load", resolve, { once: true });
              existing.addEventListener("error", () => reject(new Error("Failed to load /wasm/occt-import-js.js")), { once: true });
              return;
            }
            const script = document.createElement("script");
            script.src = "/wasm/occt-import-js.js";
            script.async = true;
            script.dataset.occt = "true";
            script.onload = resolve;
            script.onerror = () => reject(new Error("Failed to load /wasm/occt-import-js.js"));
            document.head.appendChild(script);
          });
        }
        if (typeof window.occtimportjs !== "function") {
          throw new Error("OpenCASCADE STEP parser did not initialize (occtimportjs missing).");
        }
        this._occtInstance = await window.occtimportjs({
          locateFile: (fileName) => {
            if (fileName.endsWith(".wasm")) return "/wasm/occt-import-js.wasm";
            return `/wasm/${fileName}`;
          },
        });
      }
      const result = this._occtInstance.ReadStepFile(fileBytes, {
        linearUnit: "millimeter",
        linearDeflectionType: "bounding_box_ratio",
        linearDeflection: 0.002,
        angularDeflection: 0.5,
      });
      if (!result || !result.success || !Array.isArray(result.meshes) || result.meshes.length === 0) {
        throw new Error("Could not tessellate any solid geometry from this STEP file.");
      }

      const group = new THREE.Group();
      for (const m of result.meshes) {
        const posArr = m.attributes?.position?.array;
        if (!posArr || !posArr.length) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(posArr, 3));
        if (m.attributes?.normal?.array?.length) {
          geo.setAttribute("normal", new THREE.Float32BufferAttribute(m.attributes.normal.array, 3));
        } else {
          geo.computeVertexNormals();
        }
        if (m.index?.array?.length) {
          geo.setIndex(Array.from(m.index.array));
        }
        const color = Array.isArray(m.color) && m.color.length >= 3
          ? new THREE.Color(m.color[0], m.color[1], m.color[2])
          : new THREE.Color(0xcbd5df);
        const mat = new THREE.MeshStandardMaterial({
          color,
          metalness: 0.58,
          roughness: 0.36,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geo, mat);
        group.add(mesh);
      }

      if (!group.children.length) {
        throw new Error("STEP file loaded, but contained no renderable mesh faces.");
      }
      // Fusion 360 STEP exports are typically Z-up; rotate to Three.js Y-up.
      group.rotation.x = -Math.PI / 2;
      return this._mountCustomModel(group, `STEP CAD (${name})`);
    }

    throw new Error(`Unsupported file type ".${ext}". Use .step, .stp, .glb, .gltf, .obj, or .stl.`);
  }

  loadGLBFromFile(file) {
    return this.loadModelFromFile(file);
  }

  loadGLBFromUrl(url, label = "Fusion 360 GLB") {
    return new Promise((resolve, reject) => {
      this.loader.load(
        url,
        (gltf) => {
          try {
            resolve(this._mountCustomModel(gltf.scene, label));
          } catch (e) {
            reject(e);
          }
        },
        undefined,
        (err) => reject(err)
      );
    });
  }

  useProceduralLander() {
    if (!this.proceduralLander) return;
    const prevPos = this.lander ? this.lander.position.clone() : new THREE.Vector3(0, START_ALTITUDE, 0);
    if (this.lander) this.scene.remove(this.lander);
    this.lander = this.proceduralLander;
    this.lander.position.copy(prevPos);
    this.scene.add(this.lander);
    this.applyLanderConfig(this.landerConfig);
    this.onModelChange("procedural", "Procedural aerospace lander");
  }

  handleResize() {
    if (!this.renderer || !this.camera) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  dispose() {
    if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    if (this.controls) this.controls.dispose();
    if (this.renderer) this.renderer.dispose();
  }
}
