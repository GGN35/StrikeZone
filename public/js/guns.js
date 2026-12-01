// Silah modelleri (yuvarlatılmış parçalar) - namlu -Z yönünde, orijin tetik/kabza civarı
import * as THREE from 'three';
import { RoundedBoxGeometry } from '/lib/addons/RoundedBoxGeometry.js';
import { mergeGeometries } from '/lib/addons/utils/BufferGeometryUtils.js';
import { convMat } from './quality.js';

let GUN_Q = 'mid';
export function setGunQuality(q) { // oyun sırasında da değişebilir: önbellekteki malzemeler dönüştürülür
  GUN_Q = q;
  if (M) for (const k in M) M[k] = convMat(M[k], q);
  for (const c of liteCache.values()) for (const p of c.parts) p.mat = convMat(p.mat, q);
}

let M = null;
function mats() {
  if (M) return M;
  const S = (color, metalness, roughness) => GUN_Q === 'low' ? new THREE.MeshLambertMaterial({ color }) : new THREE.MeshStandardMaterial({ color, metalness, roughness });
  M = {
    steel: S(0x2b2e33, 0.85, 0.36),
    black: S(0x17181b, 0.4, 0.55),
    polymer: S(0x23252a, 0.05, 0.78),
    tan: S(0x8b7a58, 0.05, 0.8),
    wood: S(0x6e4224, 0.0, 0.62),
    chrome: S(0xb8bec6, 1.0, 0.22),
    blade: S(0xd4d8dd, 1.0, 0.16),
    rubber: S(0x101112, 0.0, 0.9),
    lens: GUN_Q === 'low' ? new THREE.MeshLambertMaterial({ color: 0x1a3a5a, emissive: 0x0a1a2a }) : new THREE.MeshStandardMaterial({ color: 0x1a3a5a, metalness: 0.9, roughness: 0.05, emissive: 0x0a1a2a }),
    accent: S(0x4fbf6a, 0.3, 0.5),
  };
  return M;
}

const geoCache = new Map();
function rbox(w, h, d, r = 0.004) {
  const k = `${w},${h},${d},${r}`;
  if (!geoCache.has(k)) geoCache.set(k, new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)));
  return geoCache.get(k);
}
function cylGeo(r1, r2, len, seg = 18) {
  const k = `c${r1},${r2},${len},${seg}`;
  if (!geoCache.has(k)) { const g = new THREE.CylinderGeometry(r1, r2, len, seg); g.rotateX(Math.PI / 2); geoCache.set(k, g); }
  return geoCache.get(k);
}

function part(g, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  g.add(m); return m;
}
const B = (g, w, h, d, mat, x, y, z, rx, ry, rz, r) => part(g, rbox(w, h, d, r), mat, x, y, z, rx, ry, rz);
const C = (g, r, len, mat, x, y, z, r2) => part(g, cylGeo(r, r2 ?? r, len), mat, x, y, z);

function muzzle(g, x, y, z) { const o = new THREE.Object3D(); o.position.set(x, y, z); g.add(o); g.userData.muzzle = o; }

export function makeGun(id) {
  const m = mats();
  const g = new THREE.Group();
  g.userData = { id, grip: [0, -0.03, 0.02], fore: null };

  switch (id) {
    case 'knife': {
      C(g, 0.016, 0.11, m.rubber, 0, 0, 0.02, 0.014);
      for (let i = 0; i < 4; i++) C(g, 0.0175, 0.006, m.black, 0, 0, -0.015 + i * 0.025);
      B(g, 0.016, 0.05, 0.012, m.steel, 0, 0.004, -0.04, 0, 0, 0, 0.003);
      B(g, 0.004, 0.034, 0.15, m.blade, 0, 0.006, -0.12, 0, 0, 0, 0.0015);
      B(g, 0.0035, 0.024, 0.05, m.blade, 0, 0.0, -0.205, 0.35, 0, 0, 0.0015);
      B(g, 0.0045, 0.008, 0.13, m.steel, 0, 0.021, -0.115, 0, 0, 0, 0.001);
      muzzle(g, 0, 0, -0.22);
      g.userData.grip = [0, 0, 0.02];
      break;
    }
    case 'p9':
    case 'hammer': {
      const big = id === 'hammer';
      const s = big ? 1.22 : 1;
      const slideMat = big ? m.chrome : m.steel;
      B(g, 0.03 * s, 0.034 * s, 0.19 * s, slideMat, 0, 0.034 * s, -0.08 * s, 0, 0, 0, 0.005);
      for (let i = 0; i < 6; i++) B(g, 0.031 * s, 0.026 * s, 0.003, m.black, 0, 0.036 * s, (0.0 + i * 0.006) * s);
      B(g, 0.028 * s, 0.022 * s, 0.16 * s, m.polymer, 0, 0.008 * s, -0.07 * s, 0, 0, 0, 0.004);
      B(g, 0.03 * s, 0.11 * s, 0.048 * s, m.polymer, 0, -0.045 * s, 0.005 * s, 0.22, 0, 0, 0.008);
      B(g, 0.006, 0.006, 0.05 * s, m.polymer, 0, -0.018 * s, -0.035 * s);
      C(g, 0.007 * s, 0.02, m.black, 0, 0.034 * s, -0.18 * s);
      B(g, 0.006, 0.008, 0.006, m.black, 0, 0.054 * s, -0.165 * s);
      B(g, 0.022, 0.008, 0.006, m.black, 0, 0.054 * s, 0.006 * s);
      if (big) B(g, 0.032 * s, 0.01, 0.12 * s, m.black, 0, 0.002, -0.1 * s);
      muzzle(g, 0, 0.034 * s, -0.19 * s);
      g.userData.grip = [0, -0.05 * s, 0.01];
      g.userData.fore = [0, -0.06 * s, 0.0];
      break;
    }
    case 'viper': {
      B(g, 0.046, 0.062, 0.29, m.polymer, 0, 0.02, -0.08, 0, 0, 0, 0.008);
      B(g, 0.05, 0.02, 0.2, m.tan, 0, 0.058, -0.08, 0, 0, 0, 0.005);
      C(g, 0.013, 0.12, m.steel, 0, 0.025, -0.28);
      C(g, 0.016, 0.05, m.black, 0, 0.025, -0.33);
      B(g, 0.03, 0.17, 0.042, m.black, 0, -0.09, -0.07, 0.12, 0, 0, 0.004);
      B(g, 0.03, 0.09, 0.045, m.polymer, 0, -0.04, 0.03, 0.25, 0, 0, 0.007);
      B(g, 0.008, 0.008, 0.18, m.steel, 0.018, 0.02, 0.15);
      B(g, 0.008, 0.008, 0.18, m.steel, -0.018, 0.02, 0.15);
      B(g, 0.044, 0.07, 0.012, m.rubber, 0, 0.0, 0.245, 0, 0, 0, 0.004);
      B(g, 0.03, 0.022, 0.05, m.black, 0, 0.078, -0.06, 0, 0, 0, 0.004);
      B(g, 0.022, 0.016, 0.002, m.lens, 0, 0.082, -0.085);
      muzzle(g, 0, 0.025, -0.36);
      g.userData.grip = [0, -0.045, 0.03];
      g.userData.fore = [0, -0.02, -0.19];
      break;
    }
    case 'breacher': {
      B(g, 0.046, 0.07, 0.2, m.steel, 0, 0.02, -0.02, 0, 0, 0, 0.006);
      C(g, 0.015, 0.56, m.steel, 0, 0.038, -0.4);
      C(g, 0.013, 0.42, m.black, 0, 0.006, -0.32);
      B(g, 0.05, 0.05, 0.16, m.wood, 0, 0.008, -0.3, 0, 0, 0, 0.012);
      for (let i = 0; i < 5; i++) B(g, 0.052, 0.004, 0.006, m.black, 0, 0.0, -0.36 + i * 0.03);
      B(g, 0.032, 0.09, 0.05, m.wood, 0, -0.045, 0.1, 0.4, 0, 0, 0.01);
      B(g, 0.04, 0.075, 0.24, m.wood, 0, -0.02, 0.24, -0.08, 0, 0, 0.012);
      B(g, 0.042, 0.085, 0.015, m.rubber, 0, -0.03, 0.365, -0.08, 0, 0, 0.004);
      B(g, 0.006, 0.01, 0.006, m.chrome, 0, 0.06, -0.66);
      muzzle(g, 0, 0.038, -0.68);
      g.userData.grip = [0, -0.04, 0.07];
      g.userData.fore = [0, -0.015, -0.3];
      break;
    }
    case 'ranger': {
      B(g, 0.046, 0.07, 0.32, m.steel, 0, 0.022, -0.05, 0, 0, 0, 0.006);
      B(g, 0.04, 0.02, 0.26, m.black, 0, 0.065, -0.04, 0, 0, 0, 0.006);
      B(g, 0.054, 0.06, 0.22, m.wood, 0, 0.02, -0.31, 0, 0, 0, 0.014);
      C(g, 0.009, 0.24, m.steel, 0, 0.03, -0.52);
      C(g, 0.014, 0.06, m.black, 0, 0.03, -0.66);
      B(g, 0.008, 0.045, 0.012, m.black, 0, 0.06, -0.6);
      B(g, 0.03, 0.02, 0.04, m.black, 0, 0.068, -0.01);
      B(g, 0.03, 0.1, 0.06, m.steel, 0, -0.06, -0.12, 0.12, 0, 0, 0.006);
      B(g, 0.029, 0.09, 0.058, m.steel, 0, -0.135, -0.095, 0.38, 0, 0, 0.006);
      B(g, 0.032, 0.09, 0.045, m.wood, 0, -0.045, 0.06, 0.32, 0, 0, 0.008);
      B(g, 0.042, 0.085, 0.26, m.wood, 0, -0.012, 0.24, -0.06, 0, 0, 0.014);
      B(g, 0.044, 0.095, 0.014, m.rubber, 0, -0.022, 0.375, -0.06, 0, 0, 0.004);
      B(g, 0.006, 0.006, 0.05, m.black, 0, -0.012, -0.03);
      muzzle(g, 0, 0.03, -0.69);
      g.userData.grip = [0, -0.05, 0.05];
      g.userData.fore = [0, -0.01, -0.3];
      break;
    }
    case 'longbow': {
      B(g, 0.05, 0.065, 0.3, m.polymer, 0, 0.02, -0.04, 0, 0, 0, 0.01);
      C(g, 0.011, 0.62, m.steel, 0, 0.03, -0.5);
      C(g, 0.017, 0.07, m.black, 0, 0.03, -0.83);
      for (let i = 0; i < 3; i++) B(g, 0.036, 0.004, 0.008, m.black, 0, 0.03, -0.81 - i * 0.015);
      C(g, 0.021, 0.3, m.black, 0, 0.098, -0.06);
      C(g, 0.028, 0.06, m.black, 0, 0.098, -0.21, 0.022);
      C(g, 0.026, 0.05, m.black, 0, 0.098, 0.1, 0.022);
      B(g, 0.002, 0.044, 0.044, m.lens, 0, 0.098, -0.241, 0, 0, 0, 0.001).scale.set(1, 1, 1);
      B(g, 0.018, 0.03, 0.03, m.black, 0, 0.065, -0.11);
      B(g, 0.018, 0.03, 0.03, m.black, 0, 0.065, 0.02);
      C(g, 0.006, 0.05, m.chrome, 0.035, 0.03, 0.06).rotation.y = Math.PI / 2;
      B(g, 0.03, 0.08, 0.05, m.black, 0, -0.05, -0.08, 0.05, 0, 0, 0.006);
      B(g, 0.034, 0.1, 0.05, m.polymer, 0, -0.05, 0.08, 0.3, 0, 0, 0.01);
      B(g, 0.046, 0.11, 0.3, m.tan, 0, -0.02, 0.26, -0.04, 0, 0, 0.018);
      B(g, 0.048, 0.12, 0.016, m.rubber, 0, -0.03, 0.415, -0.04, 0, 0, 0.004);
      B(g, 0.01, 0.12, 0.01, m.steel, 0.02, -0.05, -0.42, 0.5, 0, 0);
      B(g, 0.01, 0.12, 0.01, m.steel, -0.02, -0.05, -0.42, 0.5, 0, 0);
      muzzle(g, 0, 0.03, -0.87);
      g.userData.grip = [0, -0.06, 0.07];
      g.userData.fore = [0, -0.01, -0.3];
      break;
    }
  }
  return g;
}

// Karakterlerin elindeki silah: parçalar malzemeye göre birleştirilir (≈20 parça => 3-5 çizim)
const liteCache = new Map();
export function makeGunLite(id) {
  if (!liteCache.has(id)) {
    const src = makeGun(id);
    src.updateMatrixWorld(true);
    const byMat = new Map();
    src.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
      g.applyMatrix4(o.matrixWorld);
      if (!byMat.has(o.material)) byMat.set(o.material, []);
      byMat.get(o.material).push(g);
    });
    const parts = [...byMat].map(([mat, geos]) => ({ mat, geo: mergeGeometries(geos, false) }));
    liteCache.set(id, { parts, muzzle: src.userData.muzzle ? src.userData.muzzle.position.clone() : new THREE.Vector3(0, 0, -0.5) });
  }
  const c = liteCache.get(id);
  const g = new THREE.Group();
  for (const p of c.parts) { const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = GUN_Q === 'high'; g.add(m); }
  const mz = new THREE.Object3D(); mz.position.copy(c.muzzle); g.add(mz);
  g.userData = { id, muzzle: mz };
  return g;
}
