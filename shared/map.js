// StrikeZone haritaları. Hepsi nokta simetrik (x,z)->(-x,-z) => iki takım için adil.
// Saldırı doğuşu güneyde (z > 0), Spike alanları kuzeyde (z < 0).
// Kutular: {min:[x,y,z], max:[x,y,z], mat}. Dekor malzemeleri (DECOR) çarpışmaya girmez.

function B(x1, x2, y1, y2, z1, z2, mat) {
  return {
    min: [Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2)],
    max: [Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2)],
    mat,
  };
}
function mirror(b) {
  return { min: [-b.max[0], b.min[1], -b.max[2]], max: [-b.min[0], b.max[1], -b.min[2]], mat: b.mat };
}

export const DECOR = new Set(['lamp', 'paint', 'paintY', 'cloth']);

// Görünüm temaları: gökyüzü, güneş, ortam ışığı, sis
const THEMES = {
  town: {
    sky: { zen: [0.16, 0.32, 0.58], hor: [0.86, 0.70, 0.52], gnd: [0.32, 0.28, 0.25] }, sunDir: [0.45, 0.42, 0.3],
    sun: { color: 0xffe2bc, high: 2.6, low: 2.0 }, hemi: { sky: 0xc9dcff, ground: 0x6e5a46, high: 1.05, low: 1.6 },
    fog: { color: 0x9a8a78, near: 60, far: 230 }, exposure: 1.05,
  },
  desert: {
    sky: { zen: [0.22, 0.46, 0.80], hor: [0.99, 0.86, 0.64], gnd: [0.62, 0.50, 0.36] }, sunDir: [0.3, 0.75, 0.2],
    sun: { color: 0xfff1d6, high: 3.2, low: 2.4 }, hemi: { sky: 0xe4ecff, ground: 0xc9a06c, high: 1.15, low: 1.7 },
    fog: { color: 0xe6cfa2, near: 55, far: 210 }, exposure: 1.1,
  },
  garage: {
    sky: { zen: [0.05, 0.05, 0.06], hor: [0.12, 0.12, 0.13], gnd: [0.05, 0.05, 0.05] }, sunDir: [0.2, 0.9, 0.1],
    sun: { color: 0xffffff, high: 0.15, low: 0.15 }, hemi: { sky: 0xe6eeff, ground: 0x707070, high: 2.1, low: 2.6 },
    fog: { color: 0x5a5f66, near: 40, far: 160 }, exposure: 1.05, indoor: true,
  },
};

// Tüm haritalar yatayda bu oranla büyütülür (yükseklikler aynı kalır; bitişik parçalar bitişik kalır)
const MAP_SCALE = 1.25;
function scaleBox(b, k) { return { min: [b.min[0] * k, b.min[1], b.min[2] * k], max: [b.max[0] * k, b.max[1], b.max[2] * k], mat: b.mat }; }

function makeMap({ id, name, W, D, wallH = 9, half, center = [], extra = [], screens = [], spawnsA, sites, dmHalf, floor = 'floor', outer = 'outer', theme = 'town', scale = MAP_SCALE }) {
  const k = scale;
  W *= k; D *= k;
  half = half.map(b => scaleBox(b, k)); center = center.map(b => scaleBox(b, k)); extra = extra.map(b => scaleBox(b, k));
  half.push(...screens); // doğuş perdeleri (ölçeklenmiş koordinatlarda verilir)
  spawnsA = spawnsA.map(([x, y, z]) => [x * k, y, z * k]);
  sites = sites.map(s => ({ id: s.id, min: [s.min[0] * k, 0, s.min[2] * k], max: [s.max[0] * k, 0, s.max[2] * k], center: [s.center[0] * k, 0, s.center[2] * k] }));
  dmHalf = dmHalf.map(([x, z]) => [x * k, z * k]);
  const shell = [
    B(-W - 1, W + 1, -0.5, 0, -D - 1, D + 1, floor),
    B(-W - 1, -W, 0, wallH, -D - 1, D + 1, outer),
    B(W, W + 1, 0, wallH, -D - 1, D + 1, outer),
    B(-W, W, 0, wallH, -D - 1, -D, outer),
    B(-W, W, 0, wallH, D, D + 1, outer),
  ];
  const m = {
    id, name, theme: THEMES[theme],
    bounds: { minX: -W, maxX: W, minZ: -D, maxZ: D },
    boxes: [...shell, ...half, ...half.map(mirror), ...center, ...extra],
    spawns: { A: spawnsA, B: spawnsA.map(([x, y, z]) => [-x, y, -z]) },
    spawnYaw: { A: 0, B: Math.PI },
    sites,
    dmSpawns: [],
  };
  m.spawns.atk = m.spawns.A; m.spawns.def = m.spawns.B;
  for (const [x, z] of dmHalf) m.dmSpawns.push([x, 0, z], [-x, 0, -z]);
  m.solids = m.boxes.filter(b => !DECOR.has(b.mat));
  return m;
}

// ---------------------------------------------------------------- ÇARŞI (92 x 92): dar sokaklar, kemerler, meydan
const CARSI = makeMap({
  id: 'carsi', name: 'ÇARŞI', W: 46, D: 46, wallH: 10,
  screens: [B(-15, 15, 0, 6, 44, 45, 'plaster')],
  half: [
    B(-46, -12, 0, 7, 40, 46, 'plaster'), B(12, 46, 0, 7, 40, 46, 'plaster'),
    B(-8, -3, 0, 3, 36.5, 37.5, 'plaster'), B(3, 8, 0, 3, 36.5, 37.5, 'plaster'),
    B(-0.6, 0.6, 0, 1.2, 39, 40.2, 'crate'),
    B(-24, -12, 0, 7, 26, 36, 'brick'), B(12, 24, 0, 6, 28, 36, 'plaster'),
    B(-24.05, -23.95, 4.4, 4.55, 29, 32, 'lamp'), B(11.95, 12.05, 4.4, 4.55, 30, 33, 'lamp'),
    B(-38, -36.8, 0, 1.2, 30, 31.2, 'crate'), B(-34, -30, 0, 1.1, 36, 37, 'brick'),
    B(30, 32, 0, 2.2, 28, 32, 'metal'), B(38, 39.2, 0, 1.2, 37, 38.2, 'crate'),
    B(-40, -30, 0, 6, 10, 20, 'brick'),
    B(-22, -10, 0, 5, 10, 14, 'plaster'), B(-22, -10, 0, 5, 16.5, 20, 'plaster'), B(-22, -10, 3.4, 5, 14, 16.5, 'concrete'),
    B(10, 22, 0, 6, 8, 18, 'brick'), B(28, 38, 0, 5, 10, 20, 'plaster'),
    B(-30.05, -29.95, 3.8, 3.95, 13, 17, 'lamp'), B(27.95, 28.05, 3.8, 3.95, 13, 17, 'lamp'),
    B(-5, -3.8, 0, 1.2, 22, 23.2, 'crate'), B(4, 5.2, 0, 1.2, 15, 16.2, 'crate'), B(4.1, 5.1, 1.2, 2.2, 15.1, 16.1, 'crate'),
    B(-44, -42.8, 0, 1.2, 18, 19.2, 'crate'), B(41, 42.2, 0, 1.2, 4, 5.2, 'crate'),
    B(-26, -20, 0, 2.5, 1.5, 2.5, 'brick'),
    B(-14, -11, 0, 1.2, 3, 4.2, 'crate'), B(8, 10, 0, 1.2, 5, 6.2, 'crate'),
    B(-36, -34.8, 0, 1.2, 4, 5.2, 'crate'),
    // orta sokak: kemerli duvar, büfe, alçak siperler, sandık yığını
    B(-3.5, 3.5, 0, 3.5, 19, 20, 'plaster'), B(-3.5, 3.5, 3.5, 3.7, 18.8, 20.2, 'concrete'),
    B(4, 8, 0, 3.2, 8, 11, 'plaster'), B(3.8, 8.2, 3.2, 3.4, 7.8, 11.2, 'concrete'), B(4.5, 7.5, 2.2, 2.3, 6.6, 8, 'cloth'),
    B(-7, -3, 0, 1.2, 5, 5.8, 'brick'), B(-7.8, -7, 0, 1.2, 5, 8, 'brick'),
    B(-9, -7.8, 0, 1.2, 11, 12.2, 'crate'), B(-8.9, -7.9, 1.2, 2.2, 11.1, 12.1, 'crate'), B(-7.6, -6.4, 0, 1.2, 11.2, 12.4, 'crate'),
    B(5, 6.2, 0, 1.2, 25, 26.2, 'crate'), B(-9, -6, 0, 1.1, 27, 28, 'brick'),
    // tezgâh tenteleri (dekor)
    B(-14.5, -10.5, 2.4, 2.5, 2.5, 4.7, 'cloth'), B(7.5, 10.5, 2.4, 2.5, 4.5, 6.7, 'cloth'),
  ],
  center: [B(-2.5, 2.5, 0, 1.0, -2.5, 2.5, 'concrete'), B(-0.6, 0.6, 1.0, 3.2, -0.6, 0.6, 'metal')],
  extra: [
    B(-40, -38.8, 0, 1.2, -36, -34.8, 'crate'), B(-30, -28, 0, 2.4, -38, -36, 'metal'),
    B(37, 38.2, 0, 1.2, -34.5, -33.3, 'crate'), B(26, 28, 0, 1.1, -38, -34, 'brick'),
  ],
  spawnsA: [[-8, 0, 43], [-4, 0, 44], [0, 0, 42.5], [4, 0, 44], [8, 0, 43], [-10, 0, 40.5], [10, 0, 40.5], [-3, 0, 41]],
  sites: [
    { id: 'A', min: [-42, 0, -40], max: [-26, 0, -26], center: [-34, 0, -33] },
    { id: 'B', min: [26, 0, -40], max: [42, 0, -26], center: [34, 0, -33] },
  ],
  dmHalf: [[-44, 30], [-34, 22], [-18, 23], [0, 30], [18, 24], [34, 24], [44, 10], [-44, 4], [-26, 6], [0, 12], [16, 4], [-6, 33], [26, 38]],
});

// ---------------------------------------------------------------- ÇÖL (120 x 104): uzun duvarlı koridorlar, tapınak harabesi, kerpiç evler, vaha
const COL = makeMap({
  id: 'col', name: 'ÇÖL', W: 60, D: 52, wallH: 8, floor: 'sand', outer: 'sandstone', theme: 'desert',
  screens: [B(-21, 21, 0, 5.5, 52, 53, 'sandstone')],
  half: [
    // doğuş
    B(-60, -14, 0, 6, 47, 52, 'sandstone'), B(14, 60, 0, 6, 47, 52, 'sandstone'),
    B(-10, -5, 0, 2.4, 40, 41, 'adobe'), B(5, 10, 0, 2.4, 40, 41, 'adobe'),
    B(-1, 1, 0, 1.0, 43, 45, 'sandstone'),
    // uzun duvarlar (geçitli) — koridorları ayırır
    B(-38, -37, 0, 4.5, 6, 18, 'sandstone'), B(-38, -37, 0, 4.5, 21, 34, 'sandstone'),
    B(36, 37, 0, 4.5, 4, 13, 'adobe'), B(36, 37, 0, 4.5, 16, 26, 'adobe'),
    B(-12, -11, 0, 3.5, 8, 18, 'sandstone'), B(-12, -11, 0, 3.5, 21, 30, 'sandstone'),
    B(11, 12, 0, 3.5, 10, 22, 'adobe'), B(11, 12, 0, 3.5, 25, 32, 'adobe'),
    B(-52, -40, 0, 3, 8, 9, 'sandstone'), B(40, 52, 0, 3, 28, 29, 'adobe'),
    B(-29, -22, 0, 3, 36, 37, 'adobe'), B(20, 27, 0, 3, 38, 39, 'sandstone'),
    // ek uzun duvarlar
    B(-30, -29, 0, 4, 29, 42, 'sandstone'), B(27, 28, 0, 4, 33, 44, 'adobe'),
    B(-22, -21, 0, 3.5, 29, 39, 'adobe'), B(16, 17, 0, 3.5, 0.6, 9, 'sandstone'),
    B(-46, -38, 0, 3.5, 3, 4, 'sandstone'), B(44, 56, 0, 3.5, 22, 23, 'adobe'),
    B(-8, -7, 0, 3, -10, -3, 'adobe'), B(-58, -50, 0, 3.5, 34, 35, 'sandstone'),
    B(-29.2, -29.8, 4, 4.6, 33, 34.2, 'sandstone'),
    // duvar üstü kırık taşlar
    B(-38.2, -36.8, 4.5, 5.3, 30, 31.5, 'sandstone'), B(35.8, 37.2, 4.5, 5.1, 6, 7.5, 'adobe'),
    // tapınak harabesi (kemerli geçit)
    B(-30, -18, 0, 6, 14, 19, 'sandstone'), B(-30, -18, 0, 6, 22, 27, 'sandstone'), B(-30, -18, 3.4, 6, 19, 22, 'sandstone'),
    B(-29, -28, 6, 7.5, 14.5, 15.5, 'sandstone'), B(-20, -19, 6, 7, 25.5, 26.5, 'sandstone'),
    // kerpiç evler
    B(16, 28, 0, 4.5, 12, 20, 'adobe'), B(18, 30, 0, 4.5, 26, 33, 'adobe'),
    B(15.6, 28.4, 4.5, 4.8, 11.6, 20.4, 'crate'), B(17.6, 30.4, 4.5, 4.8, 25.6, 33.4, 'crate'),
    B(20, 23, 2.3, 2.4, 10.2, 12, 'cloth'),
    // yıkık sütunlar
    B(-6, -5, 0, 4, 10, 11, 'sandstone'), B(5, 6, 0, 4, 16, 17, 'sandstone'), B(-1, 0, 0, 2, 24, 25, 'sandstone'),
    B(-4, -3, 0, 1.4, 32, 33, 'sandstone'),
    // kum tepeleri (basamaklı)
    B(-52, -44, 0, 0.5, 12, 20, 'sand'), B(-51, -45, 0.5, 1.0, 13, 19, 'sand'), B(-50, -46, 1.0, 1.5, 14, 18, 'sand'),
    B(40, 48, 0, 0.5, 40, 44, 'sand'),
    // kayalar
    B(-47, -44, 0, 2.2, 23, 26, 'sandstone'), B(44, 48, 0, 1.6, 8, 11, 'sandstone'), B(50, 52, 0, 3, 18, 20, 'sandstone'),
    B(-58, -56, 0, 1.4, 27, 29, 'sandstone'), B(-24, -22, 0, 1.8, 4, 6, 'sandstone'),
    // avlular (aynası Spike alanlarına düşer)
    B(40, 41.2, 0, 1.2, 36, 37.2, 'crate'), B(48, 50, 0, 1.1, 34, 37, 'sandstone'),
    B(-48, -46.8, 0, 1.2, 33, 34.2, 'crate'), B(-44, -40, 0, 2.4, 42, 43, 'adobe'),
    // orta koridor: yıkık duvar, kerpiç kulübe, sandıklar, alçak taş siperler
    B(-7, -2, 0, 2.8, 6, 7, 'sandstone'), B(-7, -5.5, 2.8, 3.6, 6, 7, 'sandstone'),
    B(2, 6, 0, 3.4, 19, 23, 'adobe'), B(1.8, 6.2, 3.4, 3.6, 18.8, 23.2, 'crate'), B(2.5, 5.5, 2.2, 2.3, 17.6, 19, 'cloth'),
    B(-9, -7.8, 0, 1.2, 14, 15.2, 'crate'), B(-8.9, -7.9, 1.2, 2.2, 14.1, 15.1, 'crate'), B(-7.5, -6.3, 0, 1.2, 14.3, 15.5, 'crate'),
    B(4, 8, 0, 1.1, 29, 30, 'sandstone'), B(-6, -4, 0, 1.2, 1, 3, 'sandstone'),
    B(-9, -7, 0, 1.6, 22, 24, 'sandstone'), B(7, 8.2, 0, 1.2, 11, 12.2, 'crate'),
    // orta bant
    B(-30, -16, 0, 2.5, -0.6, 0.6, 'adobe'),
    B(-20, -16, 2.4, 2.5, 3, 6, 'cloth'), B(-19.6, -16.4, 0, 1.1, 3.4, 4.2, 'crate'),
    B(-50, -44, 0, 1.2, -1, 1, 'sandstone'),
  ],
  center: [
    B(-2.2, 2.2, 0, 0.9, -2.2, 2.2, 'sandstone'),
    B(-0.3, 0.3, 0.9, 4.5, -0.3, 0.3, 'crate'),
    B(-2.4, 2.4, 4.5, 4.6, -0.6, 0.6, 'cloth'), B(-0.6, 0.6, 4.5, 4.6, -2.4, 2.4, 'cloth'),
  ],
  extra: [
    B(-51, -49.8, 0, 1.2, -42, -40.8, 'crate'), B(-41, -39, 0, 1.6, -35, -33, 'sandstone'),
    B(48, 49.2, 0, 1.2, -35, -33.8, 'crate'), B(38, 40, 0, 2.2, -45, -43, 'adobe'),
  ],
  spawnsA: [[-9, 0, 48], [-4, 0, 49], [0, 0, 47.5], [4, 0, 49], [9, 0, 48], [-11, 0, 45], [11, 0, 45], [-3, 0, 45.5]],
  sites: [
    { id: 'A', min: [-54, 0, -46], max: [-36, 0, -30], center: [-45, 0, -38] },
    { id: 'B', min: [36, 0, -46], max: [54, 0, -30], center: [45, 0, -38] },
  ],
  dmHalf: [[-55, 38], [-25, 40], [0, 36], [-45, 30], [-24, 20.5], [-8, 4], [8, 14], [24, 42], [52, 32], [56, 8], [-56, 4], [-34, 4], [0, 14], [-20, 10], [30, 8]],
});

// ---------------------------------------------------------------- OTOPARK (84 x 72): kapalı, tavanlı, arabalı
function carRow(z0, xs) { // z boyunca park etmiş arabalar + park çizgileri
  const out = [];
  xs.forEach((x, i) => {
    const mat = 'car' + (1 + ((Math.round(x * 7 + z0 * 3) % 4 + 4) % 4));
    out.push(B(x, x + 1.9, 0, 1.0, z0, z0 + 4.4, mat), B(x + 0.15, x + 1.75, 1.0, 1.5, z0 + 1.1, z0 + 3.3, 'glass'));
    out.push(B(x - 0.55, x - 0.45, 0, 0.012, z0 - 0.3, z0 + 4.7, 'paint'), B(x + 2.35, x + 2.45, 0, 0.012, z0 - 0.3, z0 + 4.7, 'paint'));
  });
  return out;
}
function pillar(x, z) { return [B(x - 0.45, x + 0.45, 0, 4.6, z - 0.45, z + 0.45, 'concrete'), B(x - 0.48, x + 0.48, 0.25, 0.75, z - 0.48, z + 0.48, 'paintY')]; }

const OTOPARK = makeMap({
  id: 'otopark', name: 'OTOPARK', W: 42, D: 36, wallH: 4.6, floor: 'asphalt', outer: 'concrete', theme: 'garage',
  screens: [B(-19, 19, 0, 4.6, 35.4, 36.3, 'concrete')],
  half: [
    // doğuş
    B(-42, -12, 0, 4.6, 33, 36, 'concrete'), B(12, 42, 0, 4.6, 33, 36, 'concrete'),
    B(-1, 1, 0, 1.1, 27, 28, 'concrete'),
    // kolonlar
    ...[-30, -18, 18, 30].flatMap(x => pillar(x, 30)), ...[-30, -18, -6, 6, 18, 30].flatMap(x => [...pillar(x, 8), ...pillar(x, 22)]),
    // bölme duvarları (geçitli)
    B(-42, -26, 0, 4.6, 11.5, 12.5, 'concrete'), B(-14, -4, 0, 4.6, 11.5, 12.5, 'concrete'), B(10, 26, 0, 4.6, 11.5, 12.5, 'concrete'),
    // asansör / merdiven çekirdeği
    B(18, 26, 0, 4.6, 24, 29, 'brick'),
    // ek duvarlar (tam boy beton + yarım boy tuğla siper)
    B(-26.5, -25.5, 0, 4.6, 14, 21, 'concrete'), B(-2, -1, 0, 4.6, 18, 27, 'concrete'),
    B(32, 33, 0, 4.6, 0, 7, 'concrete'), B(12, 13, 0, 4.6, 14, 21, 'concrete'),
    B(-26, -20, 0, 4.6, 31, 32, 'concrete'), B(-42, -34, 0, 4.6, 20.8, 21.6, 'concrete'),
    B(8, 18, 0, 2.6, -0.5, 0.5, 'brick'), B(34, 40, 0, 2.6, 30, 31, 'brick'),
    B(-12, -6, 0, 2.6, 26.5, 27.5, 'brick'), B(36, 42, 0, 4.6, 18.5, 19.5, 'concrete'),
    // arabalar
    ...carRow(1.6, [-38, -35.2, -23, -20.2, 14, 22, 24.8]),
    ...carRow(14.5, [-38, -32, -11, -8.2, 2, 31, 34]),
    ...carRow(23.5, [-32, -14, 30]),
    // yükleme rampası (basamaklı)
    B(-42, -37, 0, 1.2, 26, 32, 'concrete'), B(-37, -36, 0, 0.6, 26, 32, 'concrete'),
    // bariyerler
    B(-30, -20, 0, 1.0, -0.5, 0.5, 'concrete'), B(-7, -3, 0, 1.0, 4, 4.6, 'metal'),
    // yön okları ve şerit (dekor)
    B(-26, -14, 0, 0.012, 11.9, 12.1, 'paintY'), B(-4, 10, 0, 0.012, 11.9, 12.1, 'paintY'),
    // floresan lambalar
    ...[-36, -24, -12, 0, 12, 24, 36].flatMap(x => [B(x - 0.12, x + 0.12, 4.5, 4.58, 3, 7, 'lamp'), B(x - 0.12, x + 0.12, 4.5, 4.58, 16, 20, 'lamp'), B(x - 0.12, x + 0.12, 4.5, 4.58, 26, 30, 'lamp')]),
  ],
  center: [
    B(-42, 42, 4.6, 5.2, -36, 36, 'ceiling'),
    B(-2, 2, 0, 2.6, -1.2, 1.2, 'brick'),                 // gişe
    ...[-36, -24, -12, 12, 24, 36].map(x => B(x - 0.12, x + 0.12, 4.5, 4.58, -2, 2, 'lamp')),
  ],
  extra: [
    B(-36, -34, 0, 1.1, -30, -26, 'metal'), B(-28, -27, 0, 1.2, -24, -23, 'concrete'),
    B(35, 37, 0, 1.1, -26, -22.4, 'metal'), B(27, 28.2, 0, 1.2, -32, -30.8, 'crate'),
  ],
  spawnsA: [[-8, 0, 34], [-3, 0, 34.5], [0, 0, 33], [3, 0, 34.5], [8, 0, 34], [-10, 0, 31], [10, 0, 31], [0, 0, 30.5]],
  sites: [
    { id: 'A', min: [-40, 0, -34], max: [-26, 0, -20], center: [-33, 0, -27] },
    { id: 'B', min: [26, 0, -34], max: [40, 0, -20], center: [33, 0, -27] },
  ],
  dmHalf: [[-40, 8], [-28, 4], [-16, 8], [-2, 8], [12, 8], [28, 8], [40, 9], [-40, 20], [-24, 20], [-10, 22], [8, 22], [30, 21], [0, 16]],
});

export const MAPS = { carsi: CARSI, col: COL, otopark: OTOPARK };
export const MAP_LIST = [['carsi', 'Çarşı'], ['col', 'Çöl'], ['otopark', 'Otopark']];
export function getMap(id) { return MAPS[id] || CARSI; }

export function siteAt(map, x, z) {
  for (const s of map.sites) if (x >= s.min[0] && x <= s.max[0] && z >= s.min[2] && z <= s.max[2]) return s;
  return null;
}
