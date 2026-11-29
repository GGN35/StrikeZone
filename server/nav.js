// Botlar için ızgara tabanlı yol bulma (A*)
export class Nav {
  constructor(map, cell = 0.5) {
    const b = map.bounds;
    this.cell = cell; this.x0 = b.minX; this.z0 = b.minZ;
    this.w = Math.ceil((b.maxX - b.minX) / cell); this.h = Math.ceil((b.maxZ - b.minZ) / cell);
    const N = this.w * this.h;
    this.blocked = new Uint8Array(N);
    const r = 0.42; // oyuncu yarıçapı + pay
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const x = this.x0 + (i + 0.5) * cell, z = this.z0 + (j + 0.5) * cell;
      let bl = 0;
      for (const bx of map.solids) {
        if (bx.max[1] <= 0.3 || bx.min[1] >= 1.7) continue;
        if (x + r > bx.min[0] && x - r < bx.max[0] && z + r > bx.min[2] && z - r < bx.max[2]) { bl = 1; break; }
      }
      this.blocked[j * this.w + i] = bl;
    }
    this.g = new Float32Array(N); this.f = new Float32Array(N);
    this.parent = new Int32Array(N); this.state = new Uint8Array(N);
    this.heap = new Int32Array(N * 8);
    this.free = [];
    for (let i = 0; i < N; i++) if (!this.blocked[i]) this.free.push(i);
  }
  idx(x, z) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return -1;
    return j * this.w + i;
  }
  center(k) { return [this.x0 + (k % this.w + 0.5) * this.cell, this.z0 + (Math.floor(k / this.w) + 0.5) * this.cell]; }
  isFree(x, z) { const k = this.idx(x, z); return k >= 0 && !this.blocked[k]; }

  nearestFree(x, z) {
    const k0 = this.idx(x, z);
    if (k0 >= 0 && !this.blocked[k0]) return k0;
    const ci = Math.floor((x - this.x0) / this.cell), cj = Math.floor((z - this.z0) / this.cell);
    for (let rad = 1; rad < 20; rad++) {
      for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== rad) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= this.w || j >= this.h) continue;
        const k = j * this.w + i;
        if (!this.blocked[k]) return k;
      }
    }
    return -1;
  }

  randomPoint(rect) {
    for (let tries = 0; tries < 60; tries++) {
      let x, z;
      if (rect) { x = rect.min[0] + Math.random() * (rect.max[0] - rect.min[0]); z = rect.min[2] + Math.random() * (rect.max[2] - rect.min[2]); }
      else { const k = this.free[Math.floor(Math.random() * this.free.length)]; [x, z] = this.center(k); }
      if (this.isFree(x, z)) return [x, z];
    }
    return rect ? [(rect.min[0] + rect.max[0]) / 2, (rect.min[2] + rect.max[2]) / 2] : [0, 5];
  }

  lineFree(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (this.cell * 0.5));
    for (let s = 1; s <= n; s++) { const t = s / n; if (!this.isFree(ax + (bx - ax) * t, az + (bz - az) * t)) return false; }
    return true;
  }

  findPath(sx, sz, tx, tz) {
    const s = this.nearestFree(sx, sz), t = this.nearestFree(tx, tz);
    if (s < 0 || t < 0) return null;
    if (s === t) return [[tx, tz]];
    const { w, g, f, parent, state, heap, blocked } = this;
    state.fill(0);
    const [ttx, ttz] = this.center(t);
    const H = k => { const [x, z] = this.center(k); const dx = Math.abs(x - ttx), dz = Math.abs(z - ttz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    let hs = 0;
    const push = k => { let i = hs++; heap[i] = k; while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[heap[i]]) break; const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp; i = p; } };
    const pop = () => { const top = heap[0]; heap[0] = heap[--hs]; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < hs && f[heap[l]] < f[heap[m]]) m = l; if (r < hs && f[heap[r]] < f[heap[m]]) m = r; if (m === i) break; const tmp = heap[m]; heap[m] = heap[i]; heap[i] = tmp; i = m; } return top; };
    g[s] = 0; f[s] = H(s); parent[s] = -1; state[s] = 1; push(s);
    const c = this.cell, D = [[1, 0, c], [-1, 0, c], [0, 1, c], [0, -1, c], [1, 1, c * 1.414], [1, -1, c * 1.414], [-1, 1, c * 1.414], [-1, -1, c * 1.414]];
    let found = false, iter = 0;
    while (hs > 0 && iter++ < 150000) {
      const k = pop();
      if (state[k] === 2) continue;
      state[k] = 2;
      if (k === t) { found = true; break; }
      const i = k % w, j = (k - i) / w;
      for (const [di, dj, cost] of D) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= w || nj >= this.h) continue;
        const nk = nj * w + ni;
        if (blocked[nk] || state[nk] === 2) continue;
        if (di && dj && (blocked[j * w + ni] || blocked[nj * w + i])) continue;
        const ng = g[k] + cost;
        if (state[nk] === 1 && ng >= g[nk]) continue;
        g[nk] = ng; f[nk] = ng + H(nk); parent[nk] = k; state[nk] = 1;
        if (hs < heap.length) push(nk);
      }
    }
    if (!found) return null;
    const raw = [];
    for (let k = t; k !== -1; k = parent[k]) raw.push(this.center(k));
    raw.reverse();
    raw[raw.length - 1] = this.isFree(tx, tz) ? [tx, tz] : raw[raw.length - 1];
    // düzleştirme (görüş hattı)
    const out = [];
    let a = [sx, sz], i = 0;
    while (i < raw.length) {
      let j = raw.length - 1;
      while (j > i && !this.lineFree(a[0], a[1], raw[j][0], raw[j][1])) j--;
      out.push(raw[j]); a = raw[j]; i = j + 1;
    }
    return out;
  }
}
