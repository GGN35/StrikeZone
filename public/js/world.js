// Harita geometrisi, malzemeler, ışık ve gökyüzü
import * as THREE from 'three';
import { generateTextures } from './textures.js';

// malzeme -> doku, metre başına tekrar, pürüzlülük vb.
const MAT_DEF = {
  floor:     { tex: 'floor', tile: 4, rough: 0.85, metal: 0.0 },
  plaster:   { tex: 'plaster', tile: 4, rough: 0.92, metal: 0.0 },
  brick:     { tex: 'brick', tile: 2, rough: 0.9, metal: 0.0 },
  concrete:  { tex: 'concrete', tile: 3, rough: 0.88, metal: 0.0 },
  outer:     { tex: 'concrete', tile: 3, rough: 0.9, metal: 0.0, tint: 0xb8b4ac },
  crate:     { tex: 'crate', local: true, rough: 0.8, metal: 0.0 },
  metal:     { tex: 'metal', tile: 2, rough: 0.5, metal: 0.6 },
  tread:     { tex: 'tread', tile: 1, rough: 0.45, metal: 0.75 },
  container: { tex: 'container', tile: 2.4, rough: 0.6, metal: 0.45 },
  lamp:      { emissive: 0xfff1d0 },
  sand:      { tex: 'sand', tile: 4, rough: 0.95, metal: 0.0 },
  sandstone: { tex: 'sandstone', tile: 3, rough: 0.9, metal: 0.0 },
  adobe:     { tex: 'adobe', tile: 3, rough: 0.95, metal: 0.0 },
  asphalt:   { tex: 'asphalt', tile: 4, rough: 0.8, metal: 0.0 },
  ceiling:   { tex: 'concrete', tile: 3, rough: 0.9, metal: 0.0, tint: 0xb4b4b8 },
  car1:      { color: 0xa8181c, rough: 0.28, metal: 0.55 },
  car2:      { color: 0x1f4fa8, rough: 0.28, metal: 0.55 },
  car3:      { color: 0xe4e4e0, rough: 0.32, metal: 0.4 },
  car4:      { color: 0x1c1d21, rough: 0.25, metal: 0.6 },
  glass:     { color: 0x16202a, rough: 0.06, metal: 0.9 },
  paint:     { color: 0xe6e6e6, rough: 0.7, metal: 0.0 },
  paintY:    { color: 0xe6b422, rough: 0.6, metal: 0.0 },
  cloth:     { color: 0xb2462a, rough: 0.95, metal: 0.0, double: true },
};

function aoAt(y) { // köşe gölgesi taklidi (zemine yakın koyu)
  if (y <= 0.01) return 0.58;
  if (y < 0.5) return 0.58 + (y / 0.5) * 0.3;
  if (y < 1.5) return 0.88 + (y - 0.5) / 1 * 0.12;
  return 1;
}

function buildGeometry(boxes, def) {
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const bx of boxes) {
    const mn = bx.min, mx = bx.max, size = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
    for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
      if (ax === 1 && sg < 0 && mn[1] <= 0.001) continue; // zemin altına bakan yüzler
      const n = [0, 0, 0]; n[ax] = sg;
      const u = (ax + 1) % 3, w = (ax + 2) % 3;
      const fixed = sg > 0 ? mx[ax] : mn[ax];
      // Dikey yüzleri AO için yatayda dilimle
      let cuts = [0, 1];
      const vertical = ax !== 1;
      if (vertical && !def.local) {
        const ys = [mn[1], mx[1]];
        for (const c of [0.5, 1.5]) if (c > mn[1] && c < mx[1]) ys.push(c);
        ys.sort((p, q) => p - q);
        cuts = ys.map(y => (y - mn[1]) / size[1]);
      }
      // dilim üzerinden döngü (vertical: y ekseni kesilir)
      for (let s = 0; s < cuts.length - 1; s++) {
        const corners = [];
        const quad = [[0, 0], [1, 0], [1, 1], [0, 1]];
        for (const [qu, qw] of quad) {
          const p = [0, 0, 0];
          p[ax] = fixed;
          p[u] = mn[u] + size[u] * qu;
          p[w] = mn[w] + size[w] * qw;
          if (vertical) { // y ekseni u veya w olabilir
            const yAxisIsU = u === 1;
            const t = yAxisIsU ? qu : qw;
            p[1] = mn[1] + size[1] * (cuts[s] + (cuts[s + 1] - cuts[s]) * t);
          }
          corners.push(p);
        }
        // sarım yönünü normale göre düzelt
        a.set(corners[1][0] - corners[0][0], corners[1][1] - corners[0][1], corners[1][2] - corners[0][2]);
        b.set(corners[2][0] - corners[0][0], corners[2][1] - corners[0][1], corners[2][2] - corners[0][2]);
        v.crossVectors(a, b);
        if (v.x * n[0] + v.y * n[1] + v.z * n[2] < 0) corners.reverse();
        const base = pos.length / 3;
        for (const p of corners) {
          pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]);
          let U, V;
          if (def.local) { // yüz başına 0..1
            const ua = ax === 0 ? 2 : 0, va = ax === 1 ? 2 : 1;
            U = (p[ua] - mn[ua]) / size[ua]; V = (p[va] - mn[va]) / size[va];
          } else {
            const t = def.tile;
            if (ax === 0) { U = p[2] / t; V = p[1] / t; }
            else if (ax === 2) { U = p[0] / t; V = p[1] / t; }
            else { U = p[0] / t; V = p[2] / t; }
          }
          uv.push(U, V);
          const c = ax === 1 ? (sg > 0 ? 1 : 0.7) : aoAt(p[1]);
          col.push(c, c, c);
        }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

function makeSky(th) {
  const geo = new THREE.SphereGeometry(450, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: new THREE.Vector3(...th.sunDir).normalize() }, zen: { value: new THREE.Vector3(...th.sky.zen) }, hor: { value: new THREE.Vector3(...th.sky.hor) }, gnd: { value: new THREE.Vector3(...th.sky.gnd) }, sunK: { value: th.indoor ? 0 : 1 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 sunDir; uniform vec3 zen; uniform vec3 hor; uniform vec3 gnd; uniform float sunK;
      void main(){
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 c = h > 0.0 ? mix(hor, zen, pow(h, 0.55)) : mix(hor, gnd, min(1.0, -h * 5.0));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        c += sunK * vec3(1.0, 0.82, 0.55) * (pow(s, 600.0) * 4.0 + pow(s, 12.0) * 0.35);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false; m.renderOrder = -1;
  return m;
}

// ---- doku önbelleği: menüdeyken boşta (idle) üretilir, odaya girince hazır olur
const texCache = new Map();
const texSize = q => (q === 'low' ? 512 : 1024);
function texNames(MAP) {
  const mats = new Set(MAP.boxes.map(b => b.mat));
  return [...new Set([...mats].map(m => (MAT_DEF[m] || MAT_DEF.concrete).tex).filter(Boolean))];
}
function getTex(size, names) {
  const out = {};
  for (const n of names) {
    const k = size + ':' + n;
    if (!texCache.has(k)) texCache.set(k, generateTextures(size, new Set([n]))[n]);
    out[n] = texCache.get(k);
  }
  return out;
}
export function pregenTextures(MAP, quality) {
  const size = texSize(quality);
  const todo = texNames(MAP).filter(n => !texCache.has(size + ':' + n));
  const idle = window.requestIdleCallback || (f => setTimeout(() => f({ timeRemaining: () => 50 }), 30));
  const step = () => { const n = todo.shift(); if (!n) return; getTex(size, [n]); idle(step); };
  idle(step);
}

export function buildWorld(scene, quality, MAP) {
  const std = quality !== 'low';
  const th = MAP.theme;
  const groups = {};
  for (const b of MAP.boxes) (groups[b.mat] ||= []).push(b);
  const tex = getTex(texSize(quality), texNames(MAP));

  const meshes = [];
  for (const [mat, boxes] of Object.entries(groups)) {
    const def = MAT_DEF[mat] || MAT_DEF.concrete;
    let material;
    if (def.emissive) {
      material = new THREE.MeshBasicMaterial({ color: def.emissive });
    } else if (!def.tex) { // dokusuz boyalı yüzeyler (araba, cam, çizgi, kumaş)
      const side = def.double ? THREE.DoubleSide : THREE.FrontSide;
      material = std
        ? new THREE.MeshStandardMaterial({ color: def.color, roughness: def.rough, metalness: def.metal, vertexColors: true, side })
        : new THREE.MeshLambertMaterial({ color: def.color, vertexColors: true, side });
    } else {
      const t = tex[def.tex];
      const opts = { map: t.map, vertexColors: true, color: def.tint || 0xffffff };
      material = std
        ? new THREE.MeshStandardMaterial({ ...opts, normalMap: t.normalMap, roughness: def.rough, metalness: def.metal, normalScale: new THREE.Vector2(0.9, 0.9) })
        : new THREE.MeshLambertMaterial(opts);
    }
    const mesh = new THREE.Mesh(buildGeometry(boxes, def), material);
    mesh.matrixAutoUpdate = false;
    scene.add(mesh); meshes.push(mesh);
  }

  // Lamba ışıltısı (sprite yok - sadece ufak ışık halesi)
  scene.add(makeSky(th));
  scene.fog = new THREE.Fog(th.fog.color, th.fog.near, th.fog.far);

  const hemi = new THREE.HemisphereLight(th.hemi.sky, th.hemi.ground, std ? th.hemi.high : th.hemi.low);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(th.sun.color, std ? th.sun.high : th.sun.low);
  sun.position.set(th.sunDir[0] * 80, th.sunDir[1] * 80, th.sunDir[2] * 80);
  sun.target.position.set(0, 0, 0);
  scene.add(sun, sun.target);
  return { meshes, sun, hemi };
}
