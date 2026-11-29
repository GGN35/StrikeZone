// Rastgele Spike alanları: A ve B haritada rastgele seçilir.
// Tek kural: alan, saldıran (Spike sahibi) takımın doğuşuna savunanınkinden daha yakın olamaz.
// Mesafe, yürünebilir ızgara üzerindeki yol uzunluğudur (duvarların arkasından kestirme sayılmaz).

function centroid(list) {
  let x = 0, z = 0;
  for (const p of list) { x += p[0]; z += p[2]; }
  return [x / list.length, z / list.length];
}

// Izgarada bir noktadan her hücreye yürüme mesafesi (8 yön, çapraz √2)
function distanceField(nav, x, z) {
  const N = nav.w * nav.h, d = new Float32Array(N).fill(Infinity);
  const s = nav.nearestFree(x, z);
  if (s < 0) return d;
  d[s] = 0;
  // küçük bir öncelik kuyruğu yerine kova kuyruğu: maliyetler 1 ve 1.414
  let cur = [s], next = [];
  const steps = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  for (let iter = 0; cur.length && iter < 4000; iter++) {
    for (const k of cur) {
      const i = k % nav.w, j = (k - i) / nav.w;
      for (const [di, dj, c] of steps) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= nav.w || nj >= nav.h) continue;
        const nk = nj * nav.w + ni;
        if (nav.blocked[nk]) continue;
        if (di && dj && (nav.blocked[j * nav.w + ni] || nav.blocked[nj * nav.w + i])) continue; // köşe kesme yok
        const nd = d[k] + c;
        if (nd < d[nk] - 1e-6) { d[nk] = nd; next.push(nk); }
      }
    }
    cur = next; next = [];
  }
  for (let k = 0; k < N; k++) d[k] *= nav.cell;
  return d;
}

const cache = new Map();

export function randomSites(map, nav, rnd = Math.random) {
  // aday hücreler haritaya göre bir kez hesaplanır
  let C = cache.get(map.id);
  if (!C) {
    const [ax, az] = centroid(map.spawns.atk), [dx, dz] = centroid(map.spawns.def);
    const dA = distanceField(nav, ax, az), dD = distanceField(nav, dx, dz);
    const half = map.sites.reduce((s, t) => s + (t.max[0] - t.min[0] + t.max[2] - t.min[2]) / 4, 0) / map.sites.length;
    const b = map.bounds, cands = [];
    const open = (x, z) => { // merkezin çevresi yeterince açık mı
      let free = 0, all = 0;
      for (let a = 0; a < 12; a++) for (const r of [1.5, 3]) { all++; if (nav.isFree(x + Math.cos(a * 0.5236) * r, z + Math.sin(a * 0.5236) * r)) free++; }
      return free / all >= 0.8;
    };
    for (let x = b.minX + 5; x <= b.maxX - 5; x += 2) for (let z = b.minZ + 5; z <= b.maxZ - 5; z += 2) {
      const k = nav.idx(x, z);
      if (k < 0 || nav.blocked[k]) continue;
      const a = dA[k], d = dD[k];
      if (!Number.isFinite(a) || !Number.isFinite(d)) continue; // ulaşılamayan yer
      if (a < d + 4) continue;                                 // kural: saldırana daha yakın olamaz (4 m güvenlik payı)
      if (d < 12) continue;                                    // savunma doğuşunun içine düşmesin
      if (!open(x, z)) continue;
      cands.push([x, z]);
    }
    C = { cands, half, W: b.maxX - b.minX };
    cache.set(map.id, C);
  }
  const { cands, half, W } = C;
  if (cands.length < 2) return map.sites; // güvenli dönüş: haritanın kendi alanları
  // son kontrol: botların kullandığı yol bulucuyla da kural sağlanıyor mu
  const [ax, az] = centroid(map.spawns.atk), [dx, dz] = centroid(map.spawns.def);
  const len = p => { if (!p) return Infinity; let L = 0; for (let k = 1; k < p.length; k++) L += Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]); return L; };
  const ok = c => len(nav.findPath(ax, az, c[0], c[1])) >= len(nav.findPath(dx, dz, c[0], c[1]));
  const pick = list => { for (let i = 0; i < 25 && list.length; i++) { const c = list[Math.floor(rnd() * list.length)]; if (ok(c)) return c; } return null; };
  const first = pick(cands);
  if (!first) return map.sites;
  let second = null;
  for (const minSep of [W * 0.45, W * 0.35, W * 0.25, 2 * half + 2]) {
    second = pick(cands.filter(c => Math.hypot(c[0] - first[0], c[1] - first[1]) >= minSep));
    if (second) break;
  }
  if (!second) return map.sites;
  const b = map.bounds;
  const mk = (id, [x, z]) => ({
    id,
    min: [Math.max(b.minX, x - half), 0, Math.max(b.minZ, z - half)],
    max: [Math.min(b.maxX, x + half), 0, Math.min(b.maxZ, z + half)],
    center: [x, 0, z],
  });
  const [l, r] = first[0] <= second[0] ? [first, second] : [second, first]; // A solda, B sağda
  return [mk('A', l), mk('B', r)];
}
