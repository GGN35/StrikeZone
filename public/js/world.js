// Harita geometrisi, malzemeler, ışık ve gökyüzü
import * as THREE from 'three';
import { generateTextures } from './textures.js';
import { raycastMap } from '/shared/physics.js';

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
    uniforms: { sunDir: { value: new THREE.Vector3(...th.sunDir).normalize() }, zen: { value: new THREE.Vector3(...th.sky.zen) }, hor: { value: new THREE.Vector3(...th.sky.hor) }, gnd: { value: new THREE.Vector3(...th.sky.gnd) }, sunK: { value: th.indoor || th.night ? 0 : 1 } },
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

// ---- gece teması: gökyüzü, sis ve ortam ışığı karanlık; güneş yerine soluk ay ışığı
function nightTheme(th) {
  if (th.indoor) return { ...th, hemi: { ...th.hemi, high: th.hemi.high * 0.6, low: th.hemi.low * 0.6 }, fog: { ...th.fog, color: 0x2a2e34 } };
  return {
    ...th,
    sky: { zen: [0.013, 0.024, 0.06], hor: [0.066, 0.083, 0.132], gnd: [0.022, 0.024, 0.033] },
    sun: { color: 0xa9bce6, high: 0.6, low: 1.3 }, // düşük (Lambert, yansıma haritası yok) orta/yüksekle aynı parlaklıkta olsun
    hemi: { sky: 0x7484b0, ground: 0x34302a, high: 0.55, low: 3.8 }, // ölçülerek eşitlendi: düşük gece = orta gece
    fog: { color: 0x10141b, near: 38, far: 175 },
    night: true,
  };
}

// ---- sokak lambaları: yere oturan yüksek duvarlara kolla tutturulmuş, aşağı bakan lambalar (seyrek; biri geniş alanı aydınlatır).
// Gerçek ışık yok: gece lambanın altındaki zemine geniş, duvara küçük ışık halesi basılır (toplu çizim, gölge ve ek yük yok).
// Zemin halesi en yakın duvarlarda kesilir: duvarın altından komşu sokağa ışık sızmaz.
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.62)'); gr.addColorStop(0.65, 'rgba(255,255,255,.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const ARM = 1.15; // kolun duvardan çıkıntısı (m)
const TILT = Math.PI / 4; // lamba başı 45° öne bakar: ışık duvardan uzağa, daha geniş alana düşer
function findLamps(MAP) {
  const solids = MAP.solids, b = MAP.bounds, out = [];
  const inside = (x, y, z) => solids.some(s => x > s.min[0] && x < s.max[0] && y > s.min[1] && y < s.max[1] && z > s.min[2] && z < s.max[2]);
  const SP = 28;
  for (const w of solids) {
    if (w.min[1] > 0.1 || w.max[1] < 3.9 || w.mat === 'floor' || w.mat === 'ceiling') continue;
    const y = Math.min(4.3, w.max[1] - 0.35);
    for (const [ax, sg] of [[0, -1], [0, 1], [2, -1], [2, 1]]) {
      const along = ax === 0 ? 2 : 0, len = w.max[along] - w.min[along];
      if (len < 4) continue;
      const n = Math.max(1, Math.round(len / SP)), step = len / n;
      for (let i = 0; i < n; i++) {
        const p = [0, y, 0];
        p[ax] = sg > 0 ? w.max[ax] : w.min[ax]; p[along] = w.min[along] + step * (i + 0.5);
        const nx = ax === 0 ? sg : 0, nz = ax === 2 ? sg : 0;
        const hx = p[0] + nx * ARM, hz = p[2] + nz * ARM;
        if (hx < b.minX + 0.5 || hx > b.maxX - 0.5 || hz < b.minZ + 0.5 || hz > b.maxZ - 0.5) continue; // haritanın dışına bakan yüz
        if (inside(p[0] + nx * 0.05, y, p[2] + nz * 0.05) || inside(hx, y, hz) || inside(hx, y - 0.3, hz)) continue; // gömülü ya da kolun önü kapalı
        if (inside(p[0] + nx * 2.5, 0.5, p[2] + nz * 2.5) || inside(p[0] + nx * 2.5, 1.6, p[2] + nz * 2.5)) continue; // altı yürünemez
        if (out.some(q => Math.hypot(q.p[0] - p[0], q.p[2] - p[2]) < 22)) continue; // seyrek: art arda dizilmesin
        out.push({ p, n: [nx, 0, nz] });
      }
    }
  }
  return out.slice(0, 30);
}
function buildLamps(scene, MAP, night, quality) {
  const lamps = findLamps(MAP);
  if (!lamps.length) return null;
  const n = lamps.length, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), ax = new THREE.Vector3(1, 0, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  // yerel +z = duvardan dışarı (normal)
  // tilt: lamba başı duvardan dışarı doğru eğik (alt yüzü aşağı ve öne bakar); off: başın içindeki konum (eğikle birlikte döner)
  const place = (mesh, i, out, dy, sx, sy, sz, tilt = 0, off = 0) => {
    const L = lamps[i];
    q.setFromAxisAngle(up, Math.atan2(L.n[0], L.n[2])).multiply(qt.setFromAxisAngle(ax, -tilt));
    const oy = -Math.cos(tilt) * off, oz = Math.sin(tilt) * off; // başın altına doğru kayma, eğikle döner
    m4.compose(v.set(L.p[0] + L.n[0] * (out + oz), L.p[1] + dy + oy, L.p[2] + L.n[2] * (out + oz)), q, sc.set(sx, sy, sz));
    mesh.setMatrixAt(i, m4);
  };
  const box = new THREE.BoxGeometry(1, 1, 1);
  const metal = new THREE.MeshLambertMaterial({ color: 0x24262a });
  const plate = new THREE.InstancedMesh(box, metal, n), arm = new THREE.InstancedMesh(box, metal, n), head = new THREE.InstancedMesh(box, metal, n);
  const bulb = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: night ? 0xfff0c8 : 0x8e8a80 }), n);
  for (let i = 0; i < n; i++) {
    place(plate, i, 0.03, -0.05, 0.22, 0.42, 0.06);       // duvar bağlantısı
    place(arm, i, ARM / 2, 0.08, 0.07, 0.07, ARM);         // yatay kol
    place(head, i, ARM, 0, 0.36, 0.13, 0.5, TILT);           // lamba başı (45° öne eğik)
    place(bulb, i, ARM, 0, 0.28, 0.03, 0.4, TILT, 0.075);   // ışık camı: aşağı ve öne bakar
  }
  scene.add(plate, arm, head, bulb);
  if (!night) return null;
  const tex = glowTexture();
  const glowK = MAP.theme.lampGlow || 1; // açık renkli zeminde (kum) ışık daha kısık
  const mk = (opacity, ro) => {
    const m = new THREE.MeshBasicMaterial({ map: tex, color: 0xffc070, transparent: true, opacity, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexColors: true });
    return [m, ro];
  };
  const floorQ = [], wallQ = [];
  const free = (x, z, dx, dz, R) => { const h = raycastMap([x, 0.4, z], [dx, 0, dz], R, MAP.solids); return h ? Math.max(0.2, h.t) : R; };
  for (const L of lamps) {
    const [x, y, z] = L.p, [nx, , nz] = L.n;
    // zemin: lambanın altı merkezli geniş daire; duvarlarda kesilir (UV'ler daire merkezine göre)
    const cx = x + nx * (ARM + 3.6), cz = z + nz * (ARM + 3.6), R = 10, fy = 0.03;
    const x0 = cx - free(cx, cz, -1, 0, R), x1 = cx + free(cx, cz, 1, 0, R), z0 = cz - free(cx, cz, 0, -1, R), z1 = cz + free(cx, cz, 0, 1, R);
    const U = xx => (xx - (cx - R)) / (2 * R), V = zz => (zz - (cz - R)) / (2 * R);
    floorQ.push([[x0, fy, z0, U(x0), V(z0)], [x1, fy, z0, U(x1), V(z0)], [x1, fy, z1, U(x1), V(z1)], [x0, fy, z1, U(x0), V(z1)]]);
    // duvar: lambanın altında, aşağı doğru uzayan hale
    const tx = -nz, tz = nx, W = 2.4, o = 0.03, top = y + 0.7, bot = Math.max(0.05, y - 3.6);
    const w = (s, yy) => [x + nx * o + tx * W * s, yy, z + nz * o + tz * W * s];
    wallQ.push([[...w(-1, bot), 0, 0], [...w(1, bot), 1, 0], [...w(1, top), 1, 1], [...w(-1, top), 0, 1]]);
  }
  let floorCol = null; // zemin halesinin lamba başına parlaklığı (gerçek ışık alan lambada söner)
  for (const [quads, [mat, ro]] of [[floorQ, mk(0.72 * glowK, 2)], [wallQ, mk(0.4 * glowK, 2)]]) {
    const pos = [], uv = [], idx = [];
    for (const qd of quads) {
      const b0 = pos.length / 3;
      for (const c of qd) { pos.push(c[0], c[1], c[2]); uv.push(c[3], c[4]); }
      idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const col = new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(1), 3); g.setAttribute('color', col);
    if (quads === floorQ) floorCol = col;
    const mesh = new THREE.Mesh(g, mat); mesh.renderOrder = ro; scene.add(mesh);
  }
  // lamba camının parıltısı (kameraya dönük tek nokta bulutu)
  const hp = [];
  for (const L of lamps) hp.push(L.p[0] + L.n[0] * (ARM + 0.12), L.p[1] - 0.1, L.p[2] + L.n[2] * (ARM + 0.12));
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
  const halo = new THREE.Points(hg, new THREE.PointsMaterial({ map: tex, color: 0xffdca0, size: 1.6, sizeAttenuation: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  halo.renderOrder = 3; scene.add(halo);

  // ---- gerçek ışık (yalnız orta/yüksek): gölgesiz, sabit sayıda spot ışığı kameraya en yakın lambalara dağıtılır.
  // Işık sayısı hiç değişmez (shader yeniden derlenmez, kare başına maliyet sabit); ışık bir lambadan ötekine sönüp yanarak geçer.
  // Gerçek ışık alan lambanın sahte zemin halesi aynı oranda söner, uzaktaki lambalar sahte haleyle kalır.
  const K = quality === 'high' ? 6 : quality === 'mid' ? 3 : 0;
  if (!K) return null;
  const I = 42 * (MAP.theme.lampGlow ? 0.8 : 1); // kumda biraz kısık
  const lampK = new Float32Array(n);
  const slots = [];
  for (let i = 0; i < K; i++) {
    const l = new THREE.SpotLight(0xffc98a, 0, 24, 1.05, 0.75, 1.6);
    l.castShadow = false; l.position.set(0, -50, 0); l.target.position.set(0, -60, 0);
    scene.add(l, l.target); slots.push({ l, lamp: -1, k: 0 });
  }
  let want = new Set(), acc = 1;
  const assign = (sl, i) => {
    const L = lamps[i], [x, y, z] = L.p, [nx, , nz] = L.n;
    sl.lamp = i; sl.k = 0;
    sl.l.position.set(x + nx * (ARM + 0.15), y - 0.15, z + nz * (ARM + 0.15));
    sl.l.target.position.set(x + nx * (ARM + 4.6), 0, z + nz * (ARM + 4.6)); // 45° öne-aşağı
    sl.l.target.updateMatrixWorld();
  };
  return {
    update(cam, dt) {
      acc += dt;
      if (acc > 0.25) { // 4 kez/sn: en yakın K lambayı seç
        acc = 0;
        const d = lamps.map((L, i) => [i, (L.p[0] - cam.x) ** 2 + (L.p[2] - cam.z) ** 2]).sort((a, b) => a[1] - b[1]);
        want = new Set(d.slice(0, K).filter(a => a[1] < 70 * 70).map(a => a[0]));
        const held = new Set(slots.map(sl => sl.lamp));
        for (const i of want) if (!held.has(i)) { const sl = slots.find(q => q.lamp < 0); if (sl) assign(sl, i); }
      }
      let dirty = false;
      for (const sl of slots) {
        if (sl.lamp < 0) continue;
        const tgt = want.has(sl.lamp) ? 1 : 0;
        const k = tgt > sl.k ? Math.min(1, sl.k + dt * 2.5) : Math.max(0, sl.k - dt * 2.5);
        if (k === sl.k) continue;
        sl.k = k; sl.l.intensity = I * k; lampK[sl.lamp] = k; dirty = true;
        if (k === 0 && !tgt) sl.lamp = -1; // söndü: yuva boşa çıktı
      }
      if (dirty) {
        const a = floorCol.array;
        for (let i = 0; i < n; i++) { const c = 1 - lampK[i] * 0.85; for (let v = 0; v < 4; v++) a.set([c, c, c], (i * 4 + v) * 3); }
        floorCol.needsUpdate = true;
      }
    },
  };
}

export function buildWorld(scene0, quality, MAP, night = false) {
  if (MAP.theme.indoor) night = false; // kapalı otopark: gece/gündüz ve sokak lambaları geçersiz
  const scene = new THREE.Group(); scene0.add(scene); // dünya tek grupta: grafik ayarı değişince kaldırılıp yeniden kurulur
  const std = quality !== 'low';
  const th = night ? nightTheme(MAP.theme) : MAP.theme;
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

  const lamps = MAP.theme.indoor ? null : buildLamps(scene, MAP, night, quality);
  scene.add(makeSky(th));
  scene0.fog = new THREE.Fog(th.fog.color, th.fog.near, th.fog.far);

  const hemi = new THREE.HemisphereLight(th.hemi.sky, th.hemi.ground, std ? th.hemi.high : th.hemi.low);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(th.sun.color, std ? th.sun.high : th.sun.low);
  sun.position.set(th.sunDir[0] * 80, th.sunDir[1] * 80, th.sunDir[2] * 80);
  sun.target.position.set(0, 0, 0);
  scene.add(sun, sun.target);
  return { meshes, sun, hemi, lamps, root: scene };
}
// dünyayı sahneden kaldır (dokular önbellekte kalır)
export function disposeWorld(w) {
  if (!w) return;
  w.root.parent && w.root.parent.remove(w.root);
  w.root.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) m.dispose(); // dokular önbellekte, dokunulmaz
  });
}
