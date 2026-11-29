// Prosedürel dokular (renk + normal haritası) - dış dosya indirmeden
import * as THREE from 'three';

function rng(seed) {
  let s = seed % 2147483647; if (s <= 0) s += 2147483646;
  return () => (s = s * 16807 % 2147483647, (s - 1) / 2147483646);
}

// Döşenebilir değer gürültüsü
function valueNoise(size, cx, cy, rand) {
  const g = new Float32Array(cx * cy);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = y / size * cy, y0 = Math.floor(fy), y1 = (y0 + 1) % cy;
    let ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < size; x++) {
      const fx = x / size * cx, x0 = Math.floor(fx), x1 = (x0 + 1) % cx;
      let tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
      const a = g[y0 * cx + x0], b = g[y0 * cx + x1], c = g[y1 * cx + x0], d = g[y1 * cx + x1];
      out[y * size + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
  }
  return out;
}

function fbm(size, cx, cy, oct, rand, gain = 0.5) {
  const out = new Float32Array(size * size);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const kx = Math.min(size, cx << o), ky = Math.min(size, cy << o);
    const n = valueNoise(size, kx, ky, rand);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    tot += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

function canvasFrom(size, fill) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  fill(img.data);
  ctx.putImageData(img, 0, 0);
  return c;
}

function normalFrom(h, size, strength) {
  return canvasFrom(size, d => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size, xr = (x + 1) % size, yu = (y - 1 + size) % size, yd = (y + 1) % size;
      const dx = (h[y * size + xr] - h[y * size + xl]) * strength;
      const dy = (h[yd * size + x] - h[yu * size + x]) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  });
}

function toTex(canvas, srgb) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

const clamp255 = v => v < 0 ? 0 : v > 255 ? 255 : v;

// Ortak üretici: col(x,y,i) -> [r,g,b], h[i] yükseklik
function make(size, heightFn, colorFn, strength) {
  const h = new Float32Array(size * size);
  const col = new Float32Array(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    h[i] = heightFn(x, y, i);
    const c = colorFn(x, y, i, h[i]);
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  const map = canvasFrom(size, d => {
    for (let i = 0; i < size * size; i++) {
      d[i * 4] = clamp255(col[i * 3]); d[i * 4 + 1] = clamp255(col[i * 3 + 1]); d[i * 4 + 2] = clamp255(col[i * 3 + 2]); d[i * 4 + 3] = 255;
    }
  });
  return { map: toTex(map, true), normalMap: toTex(normalFrom(h, size, strength), false) };
}

export function generateTextures(size, want = null) {
  const has = k => !want || want.has(k);
  const S = size;
  const T = {};

  // ---- Beton zemin karoları (4 m doku, 2 m karo)
  if (has('floor')) {
    const r = rng(11);
    const n = fbm(S, 8, 8, 5, r), big = fbm(S, 3, 3, 3, r), fine = fbm(S, 64, 64, 2, r);
    const tile = S / 2, seam = Math.max(2, S / 256);
    const tileTint = [0.96, 1.04, 1.0, 0.92];
    T.floor = make(S, (x, y, i) => {
      const sx = x % tile, sy = y % tile;
      const s = (sx < seam || sy < seam) ? 0 : 1;
      return s * 0.6 + n[i] * 0.25 + fine[i] * 0.15;
    }, (x, y, i, h) => {
      const tt = tileTint[(Math.floor(x / tile) + 2 * Math.floor(y / tile)) % 4];
      let v = (112 + n[i] * 40 + fine[i] * 18) * tt * (0.8 + big[i] * 0.35);
      if (h < 0.4) v *= 0.55;
      return [v * 1.02, v, v * 0.95];
    }, 3.5);
  }

  // ---- Sıva (bej)
  if (has('plaster')) {
    const r = rng(23);
    const n = fbm(S, 6, 6, 5, r), fine = fbm(S, 96, 96, 2, r), blot = fbm(S, 4, 4, 3, r);
    T.plaster = make(S, (x, y, i) => n[i] * 0.5 + fine[i] * 0.5,
      (x, y, i) => {
        const k = 0.82 + n[i] * 0.22 + fine[i] * 0.08 - Math.max(0, blot[i] - 0.6) * 0.5;
        return [206 * k, 186 * k, 152 * k];
      }, 2.2);
  }

  // ---- Tuğla (2 m doku: 8 sıra x 4 tuğla)
  if (has('brick')) {
    const r = rng(37);
    const n = fbm(S, 16, 16, 4, r), fine = fbm(S, 128, 128, 2, r), dirt = fbm(S, 4, 4, 3, r);
    const rows = 8, cols = 4, bh = S / rows, bw = S / cols, mort = Math.max(2, S / 128);
    const tint = []; const rr = rng(5);
    for (let i = 0; i < rows * cols * 2; i++) tint.push([0.78 + rr() * 0.3, 0.85 + rr() * 0.2]);
    const brickAt = (x, y) => {
      const row = Math.floor(y / bh), off = (row % 2) * bw / 2;
      const xx = (x + off) % S, col = Math.floor(xx / bw);
      const lx = xx - col * bw, ly = y - row * bh;
      return { m: lx < mort || ly < mort, id: row * cols * 2 + col };
    };
    T.brick = make(S, (x, y, i) => {
      const b = brickAt(x, y);
      return b.m ? 0.1 + fine[i] * 0.1 : 0.7 + n[i] * 0.2 + fine[i] * 0.1;
    }, (x, y, i) => {
      const b = brickAt(x, y);
      const d = 0.85 + dirt[i] * 0.25;
      if (b.m) { const v = (150 + fine[i] * 30) * d; return [v, v * 0.97, v * 0.9]; }
      const t = tint[b.id % tint.length], k = (0.85 + n[i] * 0.25 + fine[i] * 0.1) * d;
      return [158 * t[0] * k, 84 * t[1] * k, 58 * k];
    }, 4);
  }

  // ---- Brüt beton panel (3 m doku)
  if (has('concrete')) {
    const r = rng(51);
    const n = fbm(S, 8, 8, 5, r), fine = fbm(S, 128, 128, 2, r), streak = fbm(S, 24, 2, 3, r);
    const panel = S / 2, line = Math.max(2, S / 300);
    T.concrete = make(S, (x, y, i) => {
      const px = x % panel, py = y % panel;
      let h = 0.6 + n[i] * 0.2 + fine[i] * 0.2;
      if (px < line || py < line) h = 0.2;
      for (const [hx, hy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const dx = px - hx * panel, dy = py - hy * panel;
        if (dx * dx + dy * dy < (S / 120) ** 2) h = 0.1;
      }
      return h;
    }, (x, y, i, h) => {
      let v = (128 + n[i] * 36 + fine[i] * 14) * (0.9 + streak[i] * 0.18);
      if (h < 0.3) v *= 0.6;
      return [v * 0.98, v, v * 1.02];
    }, 3);
  }

  // ---- Ahşap kasa (yüz başına 0..1)
  if (has('crate')) {
    const r = rng(67);
    const grain = fbm(S, 4, 48, 4, r), n = fbm(S, 8, 8, 3, r), fine = fbm(S, 128, 128, 2, r);
    const frame = S * 0.1, planks = 5;
    T.crate = make(S, (x, y, i) => {
      const inFrame = x < frame || x > S - frame || y < frame || y > S - frame;
      const dg = Math.abs((x - frame) - (y - frame) * ((S - 2 * frame) / (S - 2 * frame)));
      const onBrace = !inFrame && dg < frame * 0.55;
      if (inFrame || onBrace) {
        const edge = (x < 3 || y < 3 || x > S - 4 || y > S - 4) ? 0.5 : 1;
        return 0.85 * edge + grain[i] * 0.15;
      }
      const ph = (S - 2 * frame) / planks, ly = (y - frame) % ph;
      return (ly < 2 ? 0.2 : 0.55) + grain[i] * 0.15;
    }, (x, y, i, h) => {
      const g = 0.75 + grain[i] * 0.4 + fine[i] * 0.08;
      const k = h > 0.8 ? 0.9 : h < 0.3 ? 0.55 : 1.0;
      return [168 * g * k * (0.9 + n[i] * 0.15), 118 * g * k, 66 * g * k];
    }, 5);
  }

  // ---- Boyalı çelik (trim, korkuluk)
  if (has('metal')) {
    const r = rng(79);
    const n = fbm(S, 8, 8, 4, r), sc = fbm(S, 256, 8, 1, r), fine = fbm(S, 128, 128, 2, r);
    T.metal = make(S, (x, y, i) => n[i] * 0.3 + fine[i] * 0.2 + (sc[i] > 0.8 ? 0.4 : 0),
      (x, y, i) => {
        const k = 0.8 + n[i] * 0.25;
        const scratch = sc[i] > 0.82 ? 1.6 : 1;
        return [62 * k * scratch, 68 * k * scratch, 74 * k * scratch];
      }, 1.5);
  }

  // ---- Elmas desenli zemin sacı (1 m doku)
  if (has('tread')) {
    const r = rng(83);
    const n = fbm(S, 8, 8, 3, r), fine = fbm(S, 128, 128, 2, r);
    const cell = S / 8;
    T.tread = make(S, (x, y, i) => {
      const cx = (x % cell) / cell - 0.5, cy = (y % cell) / cell - 0.5;
      const odd = (Math.floor(x / cell) + Math.floor(y / cell)) % 2;
      const a = odd ? (cx + cy) : (cx - cy), b = odd ? (cx - cy) : (cx + cy);
      const bump = Math.abs(a) < 0.08 && Math.abs(b) < 0.32 ? 1 : 0;
      return bump * 0.7 + fine[i] * 0.2;
    }, (x, y, i, h) => {
      const v = (88 + n[i] * 34 + fine[i] * 20) * (h > 0.6 ? 1.25 : 1);
      return [v, v * 1.01, v * 1.05];
    }, 4);
  }

  // ---- Oluklu konteyner sacı
  if (has('container')) {
    const r = rng(97);
    const n = fbm(S, 8, 8, 4, r), rust = fbm(S, 6, 6, 4, r), fine = fbm(S, 128, 128, 2, r);
    const ribs = 8;
    T.container = make(S, (x) => 0.5 + 0.5 * Math.sin(x / S * ribs * Math.PI * 2) ** 3,
      (x, y, i) => {
        const k = 0.82 + n[i] * 0.22 + fine[i] * 0.06;
        const ru = Math.max(0, rust[i] - 0.62) * 2.6;
        return [(40 + ru * 110) * k, (108 - ru * 40) * k, (112 - ru * 70) * k];
      }, 3);
  }

  // ---- Kum (rüzgâr dalgacıklı, 4 m)
  if (has('sand')) {
    const r = rng(101);
    const n = fbm(S, 6, 6, 5, r), fine = fbm(S, 128, 128, 2, r), big = fbm(S, 3, 3, 3, r), warp = fbm(S, 4, 4, 3, r);
    T.sand = make(S, (x, y, i) => {
      const rip = Math.sin((y / S * 22 + warp[i] * 3.5) * Math.PI * 2) * 0.5 + 0.5;
      return rip * 0.35 + n[i] * 0.4 + fine[i] * 0.25;
    }, (x, y, i, h) => {
      const k = 0.82 + n[i] * 0.2 + big[i] * 0.12 + (h - 0.5) * 0.12 + fine[i] * 0.06;
      return [224 * k, 190 * k, 140 * k];
    }, 2.2);
  }

  // ---- Kumtaşı (katmanlı bloklar, 3 m)
  if (has('sandstone')) {
    const r = rng(113);
    const n = fbm(S, 8, 8, 5, r), fine = fbm(S, 128, 128, 2, r), band = fbm(S, 2, 32, 3, r), crack = fbm(S, 32, 32, 2, r);
    const rows = 6, bh = S / rows, bw = S / 3, mort = Math.max(2, S / 200);
    T.sandstone = make(S, (x, y, i) => {
      const row = Math.floor(y / bh), off = (row % 2) * bw / 2;
      const lx = (x + off) % bw, ly = y % bh;
      let h = 0.65 + n[i] * 0.25 + fine[i] * 0.1;
      if (lx < mort || ly < mort) h = 0.15;
      if (crack[i] > 0.78) h -= 0.25;
      return h;
    }, (x, y, i, h) => {
      const k = (0.8 + band[i] * 0.3 + n[i] * 0.12 + fine[i] * 0.06) * (h < 0.3 ? 0.72 : 1);
      return [210 * k, 160 * k, 108 * k];
    }, 3.2);
  }

  // ---- Kerpiç (sıvalı kil, saman lifli)
  if (has('adobe')) {
    const r = rng(127);
    const n = fbm(S, 5, 5, 5, r), fine = fbm(S, 96, 96, 2, r), straw = fbm(S, 256, 64, 1, r), blot = fbm(S, 3, 3, 3, r);
    T.adobe = make(S, (x, y, i) => n[i] * 0.55 + fine[i] * 0.35 + (straw[i] > 0.85 ? 0.2 : 0),
      (x, y, i) => {
        const k = 0.82 + n[i] * 0.22 - Math.max(0, blot[i] - 0.62) * 0.6 + (straw[i] > 0.85 ? 0.1 : 0);
        return [196 * k, 138 * k, 94 * k];
      }, 2);
  }

  // ---- Asfalt (taneli, yağ lekeli)
  if (has('asphalt')) {
    const r = rng(139);
    const n = fbm(S, 8, 8, 4, r), fine = fbm(S, 256, 256, 1, r), stain = fbm(S, 4, 4, 4, r);
    T.asphalt = make(S, (x, y, i) => fine[i] * 0.6 + n[i] * 0.4,
      (x, y, i) => {
        let v = 58 + fine[i] * 34 + n[i] * 14;
        if (fine[i] > 0.86) v += 40;
        v *= 1 - Math.max(0, stain[i] - 0.6) * 0.9;
        return [v, v * 1.01, v * 1.04];
      }, 2.5);
  }

  return T;
}

// Mermi deliği çıkartması
export function bulletHoleTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  grd.addColorStop(0, 'rgba(10,8,6,1)'); grd.addColorStop(0.18, 'rgba(20,16,12,.95)');
  grd.addColorStop(0.35, 'rgba(40,34,28,.55)'); grd.addColorStop(1, 'rgba(60,50,40,0)');
  g.fillStyle = grd; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function flashTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  for (let k = 0; k < 7; k++) {
    g.rotate(Math.PI * 2 / 7 + Math.random() * 0.3);
    const grd = g.createLinearGradient(0, 0, 60, 0);
    grd.addColorStop(0, 'rgba(255,240,200,1)'); grd.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = grd; g.beginPath(); g.moveTo(0, -7); g.lineTo(62, 0); g.lineTo(0, 7); g.fill();
  }
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, 34);
  grd.addColorStop(0, 'rgba(255,255,235,1)'); grd.addColorStop(0.4, 'rgba(255,200,90,.85)'); grd.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = grd; g.beginPath(); g.arc(0, 0, 34, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
