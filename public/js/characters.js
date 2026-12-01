// Oyuncu karakterleri: blok (piksel) tarzı erkek / kız. Model dosyası yok; kutular ve dokular koddan üretilir.
// İki cinsiyet de birebir aynı kutulardan oluşur (aynı boy, gövde, kol ve bacak ölçüleri = eşit hedef);
// fark yalnızca boyamadadır. Kemiklerle kod içinden animasyon.
import * as THREE from 'three';
import { convMat } from './quality.js';
import { makeGunLite } from './guns.js';
import { TEAMS } from '/shared/weapons.js';

let QUALITY = 'mid';
export function setCharQuality(q) { // oyun sırasında da değişebilir: önbellekteki malzemeler dönüştürülür
  QUALITY = q;
  for (const K of kitCache.values()) K.mat = convMat(K.mat, q);
}

const PX = 0.0588;        // 1 piksel (model uzayında; 32 piksel ≈ 1.88 m)
const BODY_SCALE = 1.157625; // tüm gövde (kollar, elindeki silah dahil) bu oranda büyütülür (1.05 x 1.05 x 1.05) => boy ≈ 2.24 m

// ceset yer çekimi: zemin yüksekliğini veren işlev (harita yüklenince main.js ayarlar)
let groundAt = null;
export function setCharGround(fn) { groundAt = fn; }

// ---------------------------------------------------------------- renk yardımcıları
const hex = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const shade = (c, k) => c.map(v => Math.max(0, Math.min(255, Math.round(v * k))));

// ---------------------------------------------------------------- boyama (her yüz W x H piksel)
function painters(gender, team) {
  const f = gender === 'f';
  const T = hex(TEAMS[team].color), Td = shade(T, 0.62), Tl = mix(T, [255, 255, 255], 0.25);
  const SKIN = hex(f ? 0xe8b893 : 0xd9a27a), SKd = shade(SKIN, 0.84);
  const HAIR = hex(f ? 0x7b3a20 : 0x2c2421), HAIRl = shade(HAIR, 1.35), HAIRd = shade(HAIR, 0.75);
  const EYE = hex(f ? 0x3f7a4a : 0x3b5a85), WHITE = [240, 240, 236], BROW = shade(HAIR, 0.8), MOUTH = hex(0x9c5a4c), CHEEK = hex(0xe8a090);
  const LEG = hex(f ? 0x3d5f8e : 0x4a5046), LEGd = shade(LEG, 0.78);
  const SHOE = hex(f ? 0xebebeb : 0x3d2b20), SOLE = hex(f ? 0xbfbfbf : 0x1f1813);
  const BELT = hex(0x2c2c2c), BUCKLE = hex(0xc9a640);
  const fill = c => () => c;

  // kafa 8x8x8
  const face = (x, y) => {
    if (y <= 1) return HAIR;
    if (!f && y === 2 && (x <= 1 || x >= 6)) return HAIR;               // erkek: favoriler
    if (f && y === 2 && x !== 3 && x !== 4) return HAIRl;               // kız: kakül
    if (f && y >= 2 && y <= 5 && (x === 0 || x === 7)) return HAIR;    // kız: yandan inen saç
    if (y === 3 && (x === 1 || x === 2 || x === 5 || x === 6)) return BROW;
    if (y === 4 && (x === 1 || x === 5)) return WHITE;
    if (y === 4 && (x === 2 || x === 6)) return EYE;
    if (y === 5 && (x === 3 || x === 4)) return SKd;
    if (y === 6 && (x === 3 || x === 4)) return MOUTH;
    if (f && y === 6 && (x === 2 || x === 5)) return CHEEK;
    return SKIN;
  };
  // yan yüz: x büyüdükçe öne doğru (sol yüz); sağ yüz aynalanır
  const side = (x, y) => (y <= 2 || (f && y <= 6 && x <= 3) || (!f && y <= 3 && x <= 2) ? (y === 0 ? HAIRl : HAIR) : (y === 4 && x === 5 ? SKd : SKIN));
  const back = (x, y) => (f ? ((y === 5 && (x === 3 || x === 4)) ? T : y % 3 === 0 ? HAIRl : HAIR) : y <= 5 ? HAIR : y === 6 ? HAIRd : SKIN);
  const head = { front: face, back, left: side, right: (x, y) => side(7 - x, y), top: (x, y) => ((x + y) % 4 === 0 ? HAIRl : HAIR), bottom: fill(SKd) };
  // saç üstü (iki cinsiyette aynı boyut)
  const tuft = { side: x => (x % 3 === 0 ? HAIRl : HAIR), top: (x, y) => ((x * 3 + y) % 5 === 0 ? HAIRl : HAIR), bottom: fill(HAIRd) };

  // gövde 8x12x4
  const torsoFront = (x, y) => {
    if (!f) {
      if (y === 0 && x >= 2 && x <= 5) return Tl;
      if (y >= 10) return y === 11 ? BELT : (x === 3 || x === 4 ? BUCKLE : shade(BELT, 1.1));
      if (x === 3 || x === 4) return x === 3 ? Td : shade(Td, 1.15);
      if (y >= 5 && y <= 6 && (x === 1 || x === 6)) return Td;
      return T;
    }
    if (y === 0 && x >= 2 && x <= 5) return SKIN;
    if (y === 1 && (x === 3 || x === 4)) return SKIN;
    if (y >= 4 && y <= 5) return Tl;
    if (y === 11) return Td;
    return T;
  };
  const torsoBack = (x, y) => {
    if (f && y <= 4 && x >= 1 && x <= 6) return y === 4 ? HAIRd : x % 3 === 0 ? HAIRl : HAIR; // kız: sırta inen saç
    if (!f && y >= 10) return BELT;
    if (y === 11) return Td;
    if (!f && y >= 2 && y <= 3 && x >= 2 && x <= 5) return Td;
    return T;
  };
  const torsoSide = (x, y) => (!f && y >= 10 ? BELT : y === 11 ? Td : T);
  const torso = { front: torsoFront, back: torsoBack, left: torsoSide, right: torsoSide, top: fill(T), bottom: fill(LEG) };

  // kol 4x12x4 (üst ve alt parça; y 0..11 tüm kol boyunca)
  const armSide = (x, y) => {
    if (y >= 9) return y === 11 ? SKd : SKIN;               // el
    if (!f) return y === 8 ? Td : T;                       // erkek: uzun kollu, koyu manşet
    return y <= 3 ? (y === 3 ? Td : T) : SKIN;             // kız: kısa kollu
  };
  const arm = { side: armSide, top: fill(T), bottom: fill(SKd) };
  // bacak 4x12x4
  const legSide = (x, y) => {
    if (y >= 10) return y === 11 ? SOLE : (f && y === 10 && x === 1 ? T : SHOE);
    if (!f && y >= 5 && y <= 6) return LEGd;
    if (f && x === 3) return LEGd;
    return LEG;
  };
  const leg = { side: legSide, top: fill(LEG), bottom: fill(SOLE) };
  return { head, tuft, torso, arm, leg };
}

// Birinci şahıs kolu için doku (4 x 18 piksel): üstte kol/kolluk, altta 3 piksel el. Karakterin kendi boyamasıyla.
const fpCache = new Map();
export function fpArmTexture(gender, team) {
  const key = gender + team;
  if (fpCache.has(key)) return fpCache.get(key);
  const f = gender === 'f', side = painters(gender, team).arm.side;
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 18;
  const g = cv.getContext('2d');
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < 18; y++) for (let x = 0; x < 4; x++) {
    // satır eşlemesi: el (9..11), kız: kısa kol ucu (0..3) sonra ten; erkek: kolluk, manşet (8)
    const row = y >= 15 ? 9 + (y - 15) : f ? (y <= 3 ? y : 6) : (y === 14 ? 8 : 4);
    const c = side(x, row), k = 0.95 + rnd() * 0.1;
    g.fillStyle = `rgb(${Math.min(255, c[0] * k) | 0},${Math.min(255, c[1] * k) | 0},${Math.min(255, c[2] * k) | 0})`;
    g.fillRect(x, y, 1, 1);
  }
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  fpCache.set(key, t);
  return t;
}

// ---------------------------------------------------------------- iskelet ve kutular (model uzayı, +Z ileri, piksel)
// kemik: [ad, ebeveyn, ebeveyne göre konum]
const BONE_DEF = [
  ['Hips', null, [0, 12, 0]], ['Spine', 'Hips', [0, 0, 0]], ['Head', 'Spine', [0, 12, 0]],
  ['LeftUpperArm', 'Spine', [6, 11, 0]], ['LeftLowerArm', 'LeftUpperArm', [0, -5, 0]], ['LeftHand', 'LeftLowerArm', [0, -6, 0]],
  ['RightUpperArm', 'Spine', [-6, 11, 0]], ['RightLowerArm', 'RightUpperArm', [0, -5, 0]], ['RightHand', 'RightLowerArm', [0, -6, 0]],
  ['LeftUpperLeg', 'Hips', [2, 0, 0]], ['LeftLowerLeg', 'LeftUpperLeg', [0, -6, 0]],
  ['RightUpperLeg', 'Hips', [-2, 0, 0]], ['RightLowerLeg', 'RightUpperLeg', [0, -6, 0]],
];
const BI = Object.fromEntries(BONE_DEF.map((b, i) => [b[0], i]));
// kutu: [parça, kemik, merkez (px), boyut (px), boyamada başladığı satır]
const BOXES = [
  ['head', 'Head', [0, 28, 0], [8, 8, 8], 0],
  ['tuft', 'Head', [0, 32.2, 0], [8.6, 1.2, 8.6], 0],
  ['torso', 'Spine', [0, 18, 0], [8, 12, 4], 0],
  ['arm', 'LeftUpperArm', [6, 21, 0], [4, 6, 4], 0], ['arm', 'LeftLowerArm', [6, 15, 0], [4, 6, 4], 6],
  ['arm', 'RightUpperArm', [-6, 21, 0], [4, 6, 4], 0], ['arm', 'RightLowerArm', [-6, 15, 0], [4, 6, 4], 6],
  ['leg', 'LeftUpperLeg', [2, 9, 0], [4, 6, 4], 0], ['leg', 'LeftLowerLeg', [2, 3, 0], [4, 6, 4], 6],
  ['leg', 'RightUpperLeg', [-2, 9, 0], [4, 6, 4], 0], ['leg', 'RightLowerLeg', [-2, 3, 0], [4, 6, 4], 6],
];
// yüz: sol üst köşe (o), sağa (u) ve aşağı (v) yönleri yarım boyut biriminde; "right" = +X (karakterin solu)
const FACES = {
  front: { o: [-1, 1, 1], u: [2, 0, 0], v: [0, -2, 0], n: [0, 0, 1], wh: s => [s[0], s[1]] },
  back: { o: [1, 1, -1], u: [-2, 0, 0], v: [0, -2, 0], n: [0, 0, -1], wh: s => [s[0], s[1]] },
  right: { o: [1, 1, 1], u: [0, 0, -2], v: [0, -2, 0], n: [1, 0, 0], wh: s => [s[2], s[1]] },
  left: { o: [-1, 1, -1], u: [0, 0, 2], v: [0, -2, 0], n: [-1, 0, 0], wh: s => [s[2], s[1]] },
  top: { o: [-1, 1, -1], u: [2, 0, 0], v: [0, 0, 2], n: [0, 1, 0], wh: s => [s[0], s[2]] },
  bottom: { o: [-1, -1, 1], u: [2, 0, 0], v: [0, 0, -2], n: [0, -1, 0], wh: s => [s[0], s[2]] },
};

// Doku atlası + gövde geometrisi + dış hat geometrisi (cinsiyet+takım başına bir kez)
const kitCache = new Map();
function kit(gender, team) {
  const key = gender + team;
  if (kitCache.has(key)) return kitCache.get(key);
  const P = painters(gender, team);
  // yüzleri 64 px genişliğinde atlasa raf düzeninde yerleştir
  const items = [];
  for (const [part, , , size, y0] of BOXES) for (const fn of Object.keys(FACES)) {
    const [W, H] = FACES[fn].wh(size).map(Math.round);
    items.push({ part, fn, W, H, y0 });
  }
  const AW = 64; let x = 0, y = 0, rowH = 0;
  for (const it of [...items].sort((a, b) => b.H - a.H)) {
    if (x + it.W > AW) { x = 0; y += rowH; rowH = 0; }
    it.ax = x; it.ay = y; x += it.W; rowH = Math.max(rowH, it.H);
  }
  const AH = 1 << Math.ceil(Math.log2(y + rowH));
  const cv = document.createElement('canvas'); cv.width = AW; cv.height = AH;
  const g = cv.getContext('2d');
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // her seferinde aynı doku
  for (const it of items) {
    const p = P[it.part], paint = p[it.fn] || p.side;
    const sideFace = it.fn !== 'top' && it.fn !== 'bottom';
    for (let j = 0; j < it.H; j++) for (let i = 0; i < it.W; i++) {
      const c = paint(i, sideFace ? j + it.y0 : j); if (!c) continue;
      const k = 0.95 + rnd() * 0.1; // hafif doku gürültüsü
      g.fillStyle = `rgb(${Math.min(255, c[0] * k) | 0},${Math.min(255, c[1] * k) | 0},${Math.min(255, c[2] * k) | 0})`;
      g.fillRect(it.ax + i, it.ay + j, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;

  const pos = [], nor = [], uv = [], si = [], sw = [], idx = [];
  let n = 0;
  for (const [, bone, c, size] of BOXES) {
    const h = size.map(v => v / 2);
    for (const fn of Object.keys(FACES)) {
      const F = FACES[fn], it = items[n++], base = pos.length / 3, e = 0.02;
      for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
        for (let i = 0; i < 3; i++) pos.push((c[i] + (F.o[i] + F.u[i] * a + F.v[i] * b) * h[i]) * PX);
        nor.push(...F.n);
        uv.push((it.ax + (a ? it.W - e : e)) / AW, 1 - (it.ay + (b ? it.H - e : e)) / AH);
        si.push(BI[bone], 0, 0, 0); sw.push(1, 0, 0, 0);
      }
      idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  geo.setIndex(idx); geo.computeBoundingSphere();

  // dış hat: kutu başına 8 köşe, köşe yönünde normal => şişirilen kutu kapalı kalır
  const opos = [], onor = [], osi = [], osw = [], oidx = [];
  for (const [, bone, c, size] of BOXES) {
    const h = size.map(v => v / 2), base = opos.length / 3;
    for (let q = 0; q < 8; q++) {
      const s = [q & 1 ? 1 : -1, q & 2 ? 1 : -1, q & 4 ? 1 : -1];
      for (let i = 0; i < 3; i++) opos.push((c[i] + s[i] * h[i]) * PX);
      onor.push(...s); osi.push(BI[bone], 0, 0, 0); osw.push(1, 0, 0, 0);
    }
    for (const f of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]])
      oidx.push(base + f[0], base + f[1], base + f[2], base + f[0], base + f[2], base + f[3]);
  }
  const og = new THREE.BufferGeometry();
  og.setAttribute('position', new THREE.Float32BufferAttribute(opos, 3));
  og.setAttribute('normal', new THREE.Float32BufferAttribute(onor, 3));
  og.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(osi, 4));
  og.setAttribute('skinWeight', new THREE.Float32BufferAttribute(osw, 4));
  og.setIndex(oidx); og.computeBoundingSphere();

  const mat = QUALITY === 'low'
    ? new THREE.MeshLambertMaterial({ map: tex })
    : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0.02 });
  const K = { geo, og, mat };
  kitCache.set(key, K);
  return K;
}

const BONES = ['Hips', 'Spine', 'Head', 'LeftUpperLeg', 'LeftLowerLeg', 'RightUpperLeg', 'RightLowerLeg',
  'LeftUpperArm', 'LeftLowerArm', 'RightUpperArm', 'RightLowerArm', 'LeftHand', 'RightHand'];
const _q = new THREE.Quaternion(), _l = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

// Kemiği model uzayındaki eksenlere göre döndür (dinlenme pozuna göre)
// Üçüncü şahıs silah tutuşu: silah ölçeği (blok ellere göre), ölçek sonrası kayma ve kol açıları
// R/L: [üst kol X, Y, Z, alt kol X] — eller kabzaya / el kundağına oturacak ve kollar gövdeye girmeyecek şekilde hesaplandı. L null: sol kol serbest.
const HOLD = {
  ranger: { s: 1.15, off: [0, 0.008, -0.058], R: [-0.96, 0.83, -0.29, -0.19], L: [-1.4, -0.14, -0.33, 0] },
  viper: { s: 1.2, off: [0, 0.009, -0.05], R: [-0.96, 0.77, -0.25, -0.28], L: [-1.01, -1.14, 0.51, -0.28] },
  breacher: { s: 1.15, off: [0, 0.002, -0.056], R: [-0.46, 1, -0.49, -1.29], L: [-1, -1.08, 0.45, -0.38] },
  longbow: { s: 1.1, off: [-0.002, -0.001, -0.043], R: [-0.98, 1.18, -0.55, -0.31], L: [-1.5, -0.44, -0.1, 0] },
  p9: { s: 1.6, off: [0, 0.013, -0.023], R: [-0.99, 0.94, -0.37, -0.31], L: [-0.97, -0.89, 0.32, -0.32] },
  hammer: { s: 1.5, off: [0, 0.014, -0.024], R: [-0.95, 0.7, -0.21, -0.44], L: [-1.02, -1.16, 0.53, -0.14] },
  knife: { s: 1.5, off: [0, -0.002, -0.038], R: [-0.93, 1.02, -0.42, -0.79], L: null },
};

const DEAD_ARM = -0.65;
const GUN_Y = 1.23;        // silah pivotu (göğüs/omuz hizası)
const CROUCH_DROP = 0.33; // eğilince kalçanın inişi (blok bacak boyuna göre) // ölüyken kolların yana açılma açısı

class Rig {
  constructor(root) {
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    this.b = {};
    for (const name of BONES) {
      const bone = root.getObjectByName(name);
      if (!bone) continue;
      const wq = new THREE.Quaternion();
      _m.multiplyMatrices(inv, bone.matrixWorld).decompose(_v, wq, _s);
      this.b[name] = { bone, rest: bone.quaternion.clone(), wq, wqi: wq.clone().invert(), pos: bone.position.clone() };
    }
  }
  set(name, x, y = 0, z = 0) {
    if (this.off) return; // karakter görüş dışında: poz hesaplanmaz
    const e = this.b[name]; if (!e) return;
    _q.setFromEuler(_e.set(x, y, z, 'YXZ'));
    _l.copy(e.wqi).multiply(_q).multiply(e.wq);
    e.bone.quaternion.copy(e.rest).multiply(_l);
  }
  hipsDrop(d) { if (this.off) return; const e = this.b.Hips; if (e) e.bone.position.y = e.pos.y - d; }
}

function nameSprite(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 34px Segoe UI, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(text, 128, 32);
  g.fillStyle = color; g.fillText(text, 128, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  // derinlik testi açık: duvar arkasından görünmez (yalnızca görüşteki oyuncular);
  // dünyada sabit boyut: oyuncu uzaklaştıkça yazı da küçülür
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, depthWrite: false, transparent: true, fog: false }));
  s.scale.set(1.274, 0.318, 1); s.renderOrder = 10; // üç kez %5 büyütülmüş
  return s;
}

export class Character {
  constructor(team, gender = 'm') {
    this.team = team; this.gender = gender === 'f' ? 'f' : 'm';
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.body = new THREE.Group(); this.body.scale.setScalar(BODY_SCALE);
    this.root.add(this.body);
    this.model = new THREE.Group();
    this.model.rotation.y = Math.PI; // model +Z'ye bakar, oyun -Z
    this.body.add(this.model);
    // iskelet (karakter başına) + paylaşılan geometri/doku (cinsiyet+takım başına) => tek çizim çağrısı
    const K = kit(this.gender, team);
    const bones = BONE_DEF.map(([name, , p]) => { const b = new THREE.Bone(); b.name = name; b.position.set(p[0] * PX, p[1] * PX, p[2] * PX); return b; });
    BONE_DEF.forEach(([, parent], i) => { if (parent) bones[BI[parent]].add(bones[i]); });
    this.mesh = new THREE.SkinnedMesh(K.geo, K.mat);
    this.mesh.add(bones[0]); this.model.add(this.mesh);
    this.root.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(bones));
    this.mesh.frustumCulled = false; this.kit = K;
    this.rig = new Rig(this.model);
    this.makeOutline();
    // silah: göğüs hizasında, eğim (pitch) ile döner
    this.gunPivot = new THREE.Group(); this.gunPivot.position.set(0.04, GUN_Y, -0.1);
    this.gunHolder = new THREE.Group(); this.gunHolder.position.set(0.04, 0, -0.3);
    this.gunPivot.add(this.gunHolder); this.body.add(this.gunPivot);
    this.weapon = null;
    this.setWeapon('p9');
    this.phase = Math.random() * 6; this.dead = false; this.deadT = 0; this.crouchK = 0;
    this.tag = null;
    this.inView = true; this.lastSt = null;
  }

  // Görüş dışındaki karakter sahneden çıkarılır: çizim, kemik matrisleri ve poz hesabı atlanır.
  // Konum ve durum (ölüm, eğilme, adım fazı) güncellenmeye devam eder; görüşe girdiği karede poz hemen kurulur.
  setInView(v, scene) {
    if (v === this.inView) return;
    this.inView = v;
    if (v) {
      if (!this.root.parent) scene.add(this.root);
      this.rig.off = false;
      if (this.lastSt) this.update(0, this.lastSt);
    } else if (this.root.parent) this.root.parent.remove(this.root);
  }

  makeOutline() {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2a1a, side: THREE.BackSide });
    const thick = { value: 0.02 };
    mat.onBeforeCompile = sh => {
      sh.uniforms.uThick = thick;
      sh.vertexShader = 'uniform float uThick;\n' + sh.vertexShader.replace('#include <skinning_vertex>',
        '#include <skinning_vertex>\n\ttransformed += objectNormal * uThick;'); // köşe normali (±1,±1,±1): her yüz uThick kadar dışarı
    };
    this.outlineThick = thick;
    // tek dış hat (şişirilmiş kutular, gövdeyle aynı iskelet) => 1 çizim çağrısı
    const o = this.mesh;
    const m = new THREE.SkinnedMesh(this.kit.og, mat);
    m.bind(o.skeleton, o.bindMatrix);
    m.frustumCulled = false; m.visible = false;
    o.parent.add(m);
    this.outlines = [m];
  }

  // kameraya uzaklığa göre kalınlık; her mesafede çizilir (duvar arkasını derinlik testi gizler)
  setOutline(on, dist) {
    this.outlines[0].visible = on;
    if (on) this.outlineThick.value = 0.008 + dist * 0.0011;
  }

  setProtected(on, t) {
    if (on && !this.shield) {
      this.shield = new THREE.Mesh(new THREE.SphereGeometry(0.85, 20, 14), new THREE.MeshBasicMaterial({ color: 0x5ab0ff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.shield.position.y = 0.95; this.shield.scale.set(1, 1.3, 1); this.root.add(this.shield);
    }
    if (this.shield) {
      this.shield.visible = !!on;
      if (on) this.shield.material.opacity = 0.14 + Math.sin(t * 0.012) * 0.08;
    }
  }

  setName(name, show) {
    if (this.tag) { this.root.remove(this.tag); this.tag.material.map.dispose(); this.tag = null; }
    if (show) { this.tag = nameSprite(name, TEAMS[this.team].css); this.tag.position.y = 2.54; this.root.add(this.tag); }
  }

  setWeapon(id) {
    if (this.weapon === id) return;
    this.weapon = id;
    this.gunHolder.clear();
    this.gun = makeGunLite(id);
    const h = HOLD[id]; if (h) { this.gun.scale.setScalar(h.s); this.gun.position.set(h.off[0], h.off[1], h.off[2]); }
    this.gunHolder.add(this.gun);
  }

  muzzleWorld(out) {
    if (this.gun && this.gun.userData.muzzle) return this.gun.userData.muzzle.getWorldPosition(out);
    return out.copy(this.root.position).setY(this.root.position.y + 1.3);
  }

  // Kollar silahı tutar. Eksenler model uzayında (+Z ileri).
  poseArms(pitch) {
    const R = this.rig, up = pitch * 0.6, h = HOLD[this.weapon] || HOLD.ranger, r = h.R, l = h.L;
    R.set('RightUpperArm', r[0] - up, r[1], r[2]); R.set('RightLowerArm', r[3], 0, 0);
    if (l) { R.set('LeftUpperArm', l[0] - up, l[1], l[2]); R.set('LeftLowerArm', l[3], 0, 0); }
    else { R.set('LeftUpperArm', -0.3, 0, -0.15); R.set('LeftLowerArm', -0.6, 0, 0); }
  }

  // st: {x,y,z,yaw,pitch,crouch,alive,speed,onGround}
  update(dt, st) {
    this.lastSt = st; this.rig.off = !this.inView;
    this.root.position.set(st.x, st.y, st.z);
    this.root.rotation.y = st.yaw;
    const R = this.rig;
    if (!st.alive) {
      if (!this.dead) {
        this.dead = true; this.deadT = 0; this.fallDir = Math.random() < 0.5 ? 1 : -1;
        // havada / yüksekte ölen ceset yer çekimiyle zemine düşer
        this.corpseY = st.y; this.corpseV = 0; this.corpseKey = st.x + ',' + st.z;
        this.groundY = groundAt ? Math.min(st.y, groundAt(st.x, st.y, st.z)) : st.y;
      }
      const key = st.x + ',' + st.z;
      if (key !== this.corpseKey) { this.corpseKey = key; this.groundY = groundAt ? Math.min(st.y, groundAt(st.x, st.y, st.z)) : st.y; this.corpseY = st.y; this.corpseV = 0; }
      if (this.corpseY > this.groundY) {
        this.corpseV -= 18 * dt; this.corpseY = Math.max(this.groundY, this.corpseY + this.corpseV * dt);
      }
      this.root.position.y = this.corpseY;
      this.deadT = Math.min(1, this.deadT + dt * 2.4);
      const k = 1 - (1 - this.deadT) ** 3;
      // gövde tamamen yatar (sırt ya da yüz üstü), yere gömülmesin diye biraz yükselir
      this.body.rotation.x = k * (Math.PI / 2) * this.fallDir;
      this.body.rotation.z = k * 0.12 * this.fallDir;
      this.body.position.y = k * 0.13;
      this.gunPivot.visible = k < 0.25;
      // silah duruşundan gevşek, yana açılmış kollara ve düz bacaklara geçiş
      const L = (a, b) => a + (b - a) * k;
      const r = HOLD.ranger.R, l = HOLD.ranger.L;
      R.set('RightUpperArm', L(r[0], 0.05), L(r[1], 0), L(r[2], DEAD_ARM));
      R.set('RightLowerArm', L(r[3], -0.25), 0, 0);
      R.set('LeftUpperArm', L(l[0], 0), L(l[1], 0), L(l[2], -DEAD_ARM));
      R.set('LeftLowerArm', L(l[3], -0.2), 0, 0);
      R.set('LeftUpperLeg', L(this._thL || 0, -0.12)); R.set('LeftLowerLeg', L(this._knL || 0, 0.15));
      R.set('RightUpperLeg', L(this._thR || 0, 0.08)); R.set('RightLowerLeg', L(this._knR || 0, 0.05));
      R.set('Spine', 0, 0); R.set('Head', 0, L(0, 0.5 * this.fallDir));
      R.hipsDrop(0);
      if (this.tag) this.tag.visible = false;
      return;
    }
    if (this.dead) { this.dead = false; this.body.rotation.set(0, 0, 0); this.body.position.y = 0; this.gunPivot.visible = true; if (this.tag) this.tag.visible = true; }

    this.crouchK += ((st.crouch ? 1 : 0) - this.crouchK) * Math.min(1, dt * 12);
    const ck = this.crouchK;
    const sp = Math.min(1.2, st.speed / 7.2); // adım animasyonu hıza göre (yürüme ≈ 6 m/sn)
    this.phase += dt * (3 + st.speed * 1.5);
    const sw = Math.sin(this.phase) * 0.6 * sp * (1 - ck * 0.5);
    // bacaklar: -X = ileri salınım, +X diz bükülmesi
    for (const [side, s] of [['Left', sw], ['Right', -sw]]) {
      let thigh = -s - ck * 1.2, knee = Math.max(0, (side === 'Left' ? 1 : -1) * Math.sin(this.phase + 0.6) * 0.9 * sp) + ck * 2.0;
      if (!st.onGround) { thigh = side === 'Left' ? -0.6 : 0.15; knee = side === 'Left' ? 1.0 : 0.4; }
      R.set(side + 'UpperLeg', thigh); R.set(side + 'LowerLeg', knee);
      if (side === 'Left') { this._thL = thigh; this._knL = knee; } else { this._thR = thigh; this._knR = knee; }
    }
    R.hipsDrop(ck * CROUCH_DROP);
    const pitch = st.pitch;
    R.set('Spine', -pitch * 0.35 + ck * 0.15, Math.sin(this.phase) * 0.05 * sp);
    R.set('Head', -pitch * 0.4 - ck * 0.1);
    this.poseArms(pitch);
    this.gunPivot.position.y = GUN_Y - ck * CROUCH_DROP + Math.abs(Math.sin(this.phase)) * 0.015 * sp;
    this.gunPivot.rotation.x = pitch;
  }

  dispose(scene) { scene.remove(this.root); if (this.tag) this.tag.material.map.dispose(); }
}
