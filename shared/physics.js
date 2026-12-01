// StrikeZone - hareket/çarpışma ve ışın testleri (sunucu + istemci ortak)

export const PLAYER = {
  // göz hizası büyütülmüş modelin gözleriyle aynı (1.87 m; eğilince model 0.386 m iner); boy, göz kamerası tavana girmesin diye biraz üstünde
  radius: 0.32, height: 2.0, crouchHeight: 1.6, eye: 1.87, crouchEye: 1.49, step: 0.55,
  run: 8.8, walk: 6.0, crouchSpeed: 2.9, jump: 6.9, gravity: 18,
};

const EPS = 1e-4;

function hits(b, x0, y0, z0, x1, y1, z1) {
  return x1 > b.min[0] + EPS && x0 < b.max[0] - EPS &&
         y1 > b.min[1] + EPS && y0 < b.max[1] - EPS &&
         z1 > b.min[2] + EPS && z0 < b.max[2] - EPS;
}

export function blockedAt(boxes, x, y, z, h) {
  const r = PLAYER.radius;
  for (const b of boxes) if (hits(b, x - r, y, z - r, x + r, y + h, z + r)) return b;
  return null;
}

// s: {pos:{x,y,z}, vel:{x,y,z}, onGround}
export function moveAndCollide(s, dt, h, boxes) {
  const r = PLAYER.radius, p = s.pos, v = s.vel;
  const wasGround = s.onGround;

  // Yatay eksenler (basamak çıkma ile)
  for (const ax of ['x', 'z']) {
    const d = v[ax] * dt;
    if (d === 0) continue;
    p[ax] += d;
    const b = blockedAt(boxes, p.x, p.y, p.z, h);
    if (b) {
      const top = b.max[1];
      if (wasGround && top - p.y <= PLAYER.step && top > p.y && !blockedAt(boxes, p.x, top + EPS * 2, p.z, h)) {
        p.y = top + EPS * 2;
      } else {
        const i = ax === 'x' ? 0 : 2;
        p[ax] = d > 0 ? b.min[i] - r - EPS * 2 : b.max[i] + r + EPS * 2;
        v[ax] = 0;
      }
    }
  }

  // Dikey
  s.onGround = false;
  p.y += v.y * dt;
  const b = blockedAt(boxes, p.x, p.y, p.z, h);
  if (b) {
    if (v.y <= 0) { p.y = b.max[1] + EPS * 2; s.onGround = true; }
    else { p.y = b.min[1] - h - EPS * 2; }
    v.y = 0;
  } else if (v.y <= 0) {
    // zemine çok yakınsa yapışık say (basamak inişi)
    const probe = blockedAt(boxes, p.x, p.y - 0.06, p.z, h);
    if (probe && wasGround) { p.y = probe.max[1] + EPS * 2; s.onGround = true; v.y = 0; }
  }
  if (p.y < -5) { p.y = 0; v.y = 0; }
}

// Işın - kutu (slab). Dönüş: {t, n:[nx,ny,nz]} | null
export function rayBox(o, d, b, tMax) {
  let tmin = 0, tmax = tMax, axis = -1, sign = 0;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-9) {
      if (o[a] < b.min[a] || o[a] > b.max[a]) return null;
    } else {
      const inv = 1 / d[a];
      let t0 = (b.min[a] - o[a]) * inv, t1 = (b.max[a] - o[a]) * inv;
      let sg = -1;
      if (t0 > t1) { const tmp = t0; t0 = t1; t1 = tmp; sg = 1; }
      if (t0 > tmin) { tmin = t0; axis = a; sign = sg; }
      if (t1 < tmax) tmax = t1;
      if (tmin > tmax) return null;
    }
  }
  if (axis < 0) return null; // ışın kutunun içinden başlıyor
  const n = [0, 0, 0]; n[axis] = sign;
  return { t: tmin, n };
}

export function raycastMap(o, d, maxDist, boxes) {
  let best = null;
  for (const b of boxes) {
    const h = rayBox(o, d, b, best ? best.t : maxDist);
    if (h && (!best || h.t < best.t)) { best = h; best.box = b; }
  }
  return best;
}

function raySphere(o, d, c, r) {
  const ox = o[0] - c[0], oy = o[1] - c[1], oz = o[2] - c[2];
  const b = ox * d[0] + oy * d[1] + oz * d[2];
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : null;
}

// Vuruş kutuları blok karakterle aynı ölçüde (boy ≈ 2.02 m): kafa merkezi, kalça ve omuz yüksekliği.
// Eğilince kalça (ve üstündeki her şey) crouchDrop kadar iner. Erkek ve kız aynı ölçüde.
// karakter modeline göre (v0.13.27'de modelle birlikte %5 büyütüldü)
export const HIT = { head: 1.911, headR: 0.276, hip: 0.816, chest: 1.632, crouchDrop: 0.386, bodyHalf: 0.309, legHalf: 0.276 }; // model ölçüsünde (x1.157625)
export function hitboxes(x, y, z, crouch) {
  const d = crouch ? HIT.crouchDrop : 0, hip = y + HIT.hip - d;
  return {
    head: { c: [x, y + HIT.head - d, z], r: HIT.headR },
    body: { min: [x - HIT.bodyHalf, hip, z - HIT.bodyHalf], max: [x + HIT.bodyHalf, y + HIT.chest - d, z + HIT.bodyHalf] },
    leg: { min: [x - HIT.legHalf, y, z - HIT.legHalf], max: [x + HIT.legHalf, hip, z + HIT.legHalf] },
  };
}

// Dönüş: {t, zone:'head'|'body'|'leg'} | null
export function rayPlayer(o, d, x, y, z, crouch, maxT) {
  const hb = hitboxes(x, y, z, crouch);
  let best = null;
  const th = raySphere(o, d, hb.head.c, hb.head.r);
  if (th != null && th < maxT) best = { t: th, zone: 'head' };
  const tb = rayBox(o, d, hb.body, best ? best.t : maxT);
  if (tb) best = { t: tb.t, zone: 'body' };
  const tl = rayBox(o, d, hb.leg, best ? best.t : maxT);
  if (tl) best = { t: tl.t, zone: 'leg' };
  return best;
}

// Sis bulutları görüşü keser: a->b doğru parçası bir sis küresinin çekirdeğinden geçiyor mu?
// smokes: [{x,y,z,r}]
// Sis bulutunun şekli: merkezden her yöne duvara kadar olan mesafe (sis duvarın arkasına geçmez)
const SY = 24, SP = 9; // yatay / dikey yön sayısı
export function smokeShape(cx, cy, cz, r, boxes) {
  const reach = new Float32Array(SY * SP);
  for (let j = 0; j < SP; j++) {
    const pitch = -Math.PI / 2 + (j / (SP - 1)) * Math.PI, cp = Math.cos(pitch), sp = Math.sin(pitch);
    for (let i = 0; i < SY; i++) {
      const yaw = (i / SY) * Math.PI * 2;
      const h = raycastMap([cx, cy, cz], [Math.cos(yaw) * cp, sp, Math.sin(yaw) * cp], r, boxes);
      reach[j * SY + i] = h ? Math.max(0, h.t - 0.05) : r;
    }
  }
  return reach;
}
// (dx,dy,dz) yönünde sisin uzandığı mesafe
export function smokeReach(reach, r, dx, dy, dz) {
  if (!reach) return r;
  const yaw = Math.atan2(dz, dx), pitch = Math.atan2(dy, Math.hypot(dx, dz));
  const i = ((Math.round(yaw / (Math.PI * 2) * SY) % SY) + SY) % SY;
  const j = Math.max(0, Math.min(SP - 1, Math.round((pitch + Math.PI / 2) / Math.PI * (SP - 1))));
  return reach[j * SY + i];
}

export function smokeBlocks(smokes, a, b) {
  if (!smokes || !smokes.length) return false;
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L2 = dx * dx + dy * dy + dz * dz || 1, L = Math.sqrt(L2);
  for (const s of smokes) {
    const r = s.r * 0.85;
    // doğru parçasının sis küresi içindeki kısmı
    const tc = ((s.x - a[0]) * dx + (s.y - a[1]) * dy + (s.z - a[2]) * dz) / L2;
    const qx = a[0] + dx * tc - s.x, qy = a[1] + dy * tc - s.y, qz = a[2] + dz * tc - s.z;
    const d2 = qx * qx + qy * qy + qz * qz;
    if (d2 >= r * r) continue;
    const half = Math.sqrt(r * r - d2) / L;
    const t0 = Math.max(0, tc - half), t1 = Math.min(1, tc + half);
    if (t0 > t1) continue;
    // birkaç noktaya bak: duvarın bu tarafında, sisin içinde kalan nokta var mı
    for (let k = 0; k <= 8; k++) {
      const t = t0 + (t1 - t0) * (k / 8);
      const px = a[0] + dx * t - s.x, py = a[1] + dy * t - s.y, pz = a[2] + dz * t - s.z;
      const dist = Math.hypot(px, py, pz), lim = Math.min(r, smokeReach(s.reach, s.r, px, py, pz));
      if (dist < lim) return true;
    }
  }
  return false;
}

// Oyuncu (gövde hizasından) Spike'a duvar arkasından değil, açık görüşle mi erişiyor
export function spikeReachable(boxes, px, py, pz, pos) {
  const o = [px, py + 1.0, pz], t = [pos[0], pos[1] + 0.25, pos[2]];
  const d = [t[0] - o[0], t[1] - o[1], t[2] - o[2]], len = Math.hypot(d[0], d[1], d[2]);
  if (len < 0.05) return true;
  return !raycastMap(o, [d[0] / len, d[1] / len, d[2] / len], len - 0.05, boxes);
}

// Bir noktanın altındaki ilk zemin yüksekliği (düşen Spike'ın ineceği yer)
export function groundBelow(boxes, x, y, z) {
  const h = raycastMap([x, y + 0.05, z], [0, -1, 0], 60, boxes);
  return h ? y + 0.05 - h.t : 0;
}

export function dirFromAngles(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}

export function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
