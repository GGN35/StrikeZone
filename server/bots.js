// Sunucu tarafı bot yapay zekâsı
import { WEAPONS, GEAR, spreadFor } from '../shared/weapons.js';
import { PLAYER, HIT, moveAndCollide, raycastMap, dirFromAngles, normalize, smokeBlocks } from '../shared/physics.js';
import { siteAt } from '../shared/map.js';

export const BOT_NAMES = ['Kartal', 'Bozkurt', 'Şahin', 'Doğan', 'Atmaca', 'Pars', 'Kaplan', 'Vaşak', 'Çakal', 'Tilki', 'Akrep',
  'Kobra', 'Engerek', 'Yıldırım', 'Fırtına', 'Tayfun', 'Kasırga', 'Demir', 'Çelik', 'Kaya', 'Puma', 'Jaguar'];

const LEVEL = {
  easy:   { react: [600, 950], turn: 3.0, err: 0.045, head: 0.08, fovCos: 0.5, stop: false, track: 1.2, see: 45 },
  normal: { react: [320, 560], turn: 6.0, err: 0.02, head: 0.22, fovCos: 0.35, stop: true, track: 2.2, see: 65 },
  hard:   { react: [170, 300], turn: 10, err: 0.008, head: 0.45, fovCos: 0.2, stop: true, track: 3.5, see: 90 },
};
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }

export class BotBrain {
  constructor(p, level) {
    this.p = p; this.level = level; this.L = LEVEL[level] || LEVEL.normal;
    p.loadPrimary = null; botLoadout(p);
    this.reset(p);
  }
  reset(p) {
    Object.assign(this, {
      vel: { x: 0, y: 0, z: 0 }, onGround: true, path: null, pi: 0, goal: null, task: null, lookYaw: null,
      target: null, reactAt: 0, lastKnown: null, lastSeenT: 0, alertUntil: 0, investigate: null,
      aimYaw: p.yaw, aimPitch: 0, errY: 0, errP: 0, aimHead: false,
      strafeDir: 1, strafeT: 0, stuckT: 0, stuckN: 0, lastPos: { x: p.x, z: p.z }, bloom: 0, burst: 0, burstPause: 0, perceiveT: 0, replanT: 0,
    });
  }
  onHurt(att, t) {
    this.alertUntil = t + 3000;
    if (!this.target) this.investigate = { pos: [att.x, att.z], until: t + 4000 };
  }
  onSound(src, t, room) {
    if (!room.enemies(this.p, src)) return;
    const d = Math.hypot(src.x - this.p.x, src.z - this.p.z);
    if (d > 35) return;
    this.alertUntil = t + 1500;
    if (!this.target && (!this.investigate || t > this.investigate.until)) this.investigate = { pos: [src.x, src.z], until: t + 3500 };
  }
}

function eyeOf(p) { return [p.x, p.y + (p.crouch ? PLAYER.crouchEye : PLAYER.eye), p.z]; }

function canSee(map, B, p, eye, q, t, current, smokes) {
  const dx = q.x - p.x, dz = q.z - p.z, dist = Math.hypot(dx, dz);
  if (dist > B.L.see) return null;
  if (dist > 3 && t > B.alertUntil && !current) {
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    if ((fx * dx + fz * dz) / (dist || 1) < B.L.fovCos) return null;
  }
  const heights = q.crouch ? [HIT.head - HIT.crouchDrop, 0.75] : [HIT.head, 1.2, 0.6];
  for (const hy of heights) {
    const pt = [q.x, q.y + hy, q.z];
    const d = [pt[0] - eye[0], pt[1] - eye[1], pt[2] - eye[2]];
    const len = Math.hypot(...d);
    const hit = raycastMap(eye, [d[0] / len, d[1] / len, d[2] / len], len, map.solids);
    if (!hit && !smokeBlocks(smokes, eye, pt)) return { dist: len };
  }
  return null;
}

function perceive(room, p, B, eye, t) {
  let best = null, bestD = 1e9;
  for (const q of room.players.values()) {
    if (!q.alive || !room.enemies(p, q)) continue;
    const v = canSee(room.map, B, p, eye, q, t, q === B.target, room.smokes);
    if (v && v.dist < bestD) { best = q; bestD = v.dist; }
  }
  if (best && best !== B.target) {
    // takım arkadaşlarına haber ver
    for (const q of room.players.values()) {
      if (q === p || !q.brain || !q.alive || room.enemies(p, q) || room.ffa || q.brain.target) continue;
      if (!q.brain.investigate || t > q.brain.investigate.until) q.brain.investigate = { pos: [best.x, best.z], until: t + 6000 };
    }
    B.reactAt = t + rnd(...B.L.react);
    B.aimHead = Math.random() < B.L.head;
    B.errY = rnd(-0.3, 0.3); B.errP = rnd(-0.12, 0.12);
  }
  return best;
}

// Botlar için rastgele silah seti (para yok)
export function botLoadout(p) {
  if (p.loadPrimary && Math.random() < 0.6) return;
  const hard = p.brain && p.brain.level === 'hard';
  p.loadPrimary = pick(hard ? ['ranger', 'ranger', 'longbow', 'viper', 'breacher'] : ['ranger', 'ranger', 'viper', 'breacher', 'longbow']);
  p.loadSecondary = Math.random() < 0.3 ? 'hammer' : 'p9';
}

// Hedef: {task, goal:[x,z], use, look}
function objective(room, p, B, t) {
  const nav = room.nav;
  const reached = B.goal && Math.hypot(p.x - B.goal[0], p.z - B.goal[1]) < 1.2;
  if (room.dm || room.phase === 'warmup') {
    if (B.task !== 'roam' || !B.goal || reached) {
      let g = null;
      if (Math.random() < 0.45) {
        const foes = [...room.players.values()].filter(q => q.alive && room.enemies(p, q));
        if (foes.length) { const f = foes.reduce((a, b) => Math.hypot(a.x - p.x, a.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? a : b); g = [f.x + rnd(-4, 4), f.z + rnd(-4, 4)]; }
      }
      return { task: 'roam', goal: g || nav.randomPoint() };
    }
    return { task: 'roam', goal: B.goal };
  }
  const sp = room.spike;
  const site = id => room.map.sites.find(s => s.id === id);
  if (p.team === room.atk) {
    if (sp && sp.state === 'carried' && sp.carrier === p.id) {
      const s = site(room.atkSite);
      const key = 'plant' + s.id;
      if (B.task !== key || !B.goal) return { task: key, goal: nav.randomPoint(shrink(s, 2)) };
      return { task: key, goal: B.goal, use: reached && !!siteAt(room.map, p.x, p.z) };
    }
    if (sp && sp.state === 'dropped') {
      const atks = [...room.players.values()].filter(q => q.alive && q.team === room.atk && q.isBot);
      const nearest = atks.reduce((a, b) => (!a || Math.hypot(b.x - sp.pos[0], b.z - sp.pos[2]) < Math.hypot(a.x - sp.pos[0], a.z - sp.pos[2]) ? b : a), null);
      if (nearest === p) return { task: 'pickup', goal: [sp.pos[0], sp.pos[2]] };
    }
    if (sp && sp.state === 'planted') {
      if (B.task !== 'guard' || !B.goal) {
        const s = { min: [sp.pos[0] - 7, 0, sp.pos[2] - 7], max: [sp.pos[0] + 7, 0, sp.pos[2] + 7] };
        return { task: 'guard', goal: nav.randomPoint(s) };
      }
      return { task: 'guard', goal: B.goal, look: reached ? Math.atan2(-(sp.pos[0] - p.x), -(sp.pos[2] - p.z)) + Math.PI : null };
    }
    const s = site(room.atkSite), key = 'push' + s.id;
    // önce ara noktada bekle, sonra alana gir (raundun ilk 10 sn'sinde toplanma)
    if (B.task !== key || !B.goal) return { task: key, goal: nav.randomPoint(shrink(s, 1.5)) };
    return { task: key, goal: B.goal, look: reached ? Math.atan2(-(0 - p.x), -(-26 - p.z)) + Math.sin(t / 1100 + p.id) * 0.4 : null };
  }
  // savunma
  if (sp && sp.state === 'planted') {
    const g = [sp.pos[0], sp.pos[2]];
    const near = Math.hypot(p.x - g[0], p.z - g[1]) < 1.2;
    return { task: 'defuse', goal: g, use: near };
  }
  const defs = [...room.players.values()].filter(q => q.team === room.def && q.isBot).map(q => q.id).sort((a, b) => a - b);
  const sid = defs.indexOf(p.id) % 2 === 0 ? 'A' : 'B';
  const s = site(sid), key = 'hold' + sid;
  if (B.task !== key || !B.goal) return { task: key, goal: nav.randomPoint(shrink(s, 1.5)) };
  const c = s.center;
  const look = Math.atan2(-((c[0] * 0.6) - p.x), -((c[2] + 18) - p.z)) + Math.sin(t / 900 + p.id) * 0.5;
  return { task: key, goal: B.goal, look: reached ? look : null };
}

function shrink(s, m) { return { min: [s.min[0] + m, 0, s.min[2] + m], max: [s.max[0] - m, 0, s.max[2] - m] }; }

function turnTo(B, yaw, pitch, rate, dt) {
  const dy = angDiff(B.aimYaw, yaw), dp = pitch - B.aimPitch;
  const mx = rate * dt;
  B.aimYaw += Math.max(-mx, Math.min(mx, dy));
  B.aimPitch += Math.max(-mx, Math.min(mx, dp));
  return Math.hypot(angDiff(B.aimYaw, yaw), pitch - B.aimPitch);
}

function physics(map, p, B, wx, wz, speed, dt) {
  const k = 1 - Math.exp(-dt * 10);
  B.vel.x += (wx * speed - B.vel.x) * k; B.vel.z += (wz * speed - B.vel.z) * k;
  B.vel.y -= PLAYER.gravity * dt;
  const st = { pos: { x: p.x, y: p.y, z: p.z }, vel: B.vel, onGround: B.onGround };
  for (let i = 0; i < 2; i++) moveAndCollide(st, dt / 2, PLAYER.height, map.solids);
  p.x = st.pos.x; p.y = st.pos.y; p.z = st.pos.z; B.onGround = st.onGround;
}

function followPath(room, p, B, goal, t) {
  if (!goal) return null;
  if (B.pathGoal && Math.hypot(goal[0] - B.pathGoal[0], goal[1] - B.pathGoal[1]) > 1.5) B.path = null;
  if (!B.path || t > B.replanT) {
    B.pathGoal = [goal[0], goal[1]];
    B.path = room.nav.findPath(p.x, p.z, goal[0], goal[1]); B.pi = 0; B.replanT = t + 4000;
    if (!B.path) { B.goal = null; return null; }
  }
  while (B.pi < B.path.length) {
    const n = B.path[B.pi];
    const dx = n[0] - p.x, dz = n[1] - p.z, d = Math.hypot(dx, dz);
    if (d < (B.pi === B.path.length - 1 ? 0.5 : 0.45)) { B.pi++; continue; }
    return [dx / d, dz / d];
  }
  return null;
}

function fire(room, p, B, w, eye, t, dist) {
  if (t < p.nextFire || p.reloadUntil || t < B.burstPause) return;
  const a = p.ammo[w.id];
  if (!w.melee && (!a || a[0] <= 0)) { room.reload(p); return; }
  const spd = Math.hypot(B.vel.x, B.vel.z) / (room.s.speedMul || 1); // hız ayarı isabeti etkilemesin
  const spread = spreadFor(w, { speed: spd, onGround: B.onGround, crouch: false, ads: spd < 1.5 ? 1 : 0, bloom: B.bloom }, room.s.dynCross !== false) + B.L.err;
  const fwd = dirFromAngles(B.aimYaw, B.aimPitch);
  const right = [Math.cos(B.aimYaw), 0, -Math.sin(B.aimYaw)];
  const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
  const dirs = [];
  for (let i = 0; i < (w.pellets || 1); i++) {
    const r = spread * Math.sqrt(Math.random()), th = Math.random() * Math.PI * 2;
    const c = Math.cos(th) * r, s = Math.sin(th) * r;
    dirs.push(normalize([fwd[0] + right[0] * c + up[0] * s, fwd[1] + right[1] * c + up[1] * s, fwd[2] + right[2] * c + up[2] * s]));
  }
  if (room.shoot(p, { w: w.id, o: eye, d: dirs, t })) {
    B.bloom = Math.min(w.bloomMax || 0, B.bloom + (w.bloom || 0));
    B.burst++;
    if (w.auto && dist > 15 && B.burst >= (dist > 30 ? 3 : 5)) { B.burstPause = t + rnd(250, 450); B.burst = 0; }
  }
}

// hedef yoksa: son görülen yer > ses > görev
function plan(room, p, B, t) {
  const holding = !room.dm && room.phase !== 'warmup' && p.team === room.def && !(room.spike && room.spike.state === 'planted');
  const nearSite = g => room.map.sites.some(s => g[0] > s.min[0] - 8 && g[0] < s.max[0] + 8 && g[1] > s.min[2] - 8 && g[1] < s.max[2] + 8);
  if (holding) {
    // savunma: sadece alanlara yakın düşmana dön (rotasyon), yoksa tut
    const g = B.lastKnown && t - B.lastSeenT < 3500 ? B.lastKnown : B.investigate && t < B.investigate.until ? B.investigate.pos : null;
    if (g && nearSite(g) && Math.hypot(g[0] - p.x, g[1] - p.z) > 1.5) return { goal: g, look: Math.atan2(-(g[0] - p.x), -(g[1] - p.z)) };
  } else if (room.dm || !(p.team === room.atk && room.spike && room.spike.carrier === p.id)) {
    if (B.lastKnown && t - B.lastSeenT < 3500 && Math.hypot(B.lastKnown[0] - p.x, B.lastKnown[1] - p.z) > 1.5) return { goal: B.lastKnown };
    if (B.investigate && t < B.investigate.until) {
      const g = B.investigate.pos, look = Math.atan2(-(g[0] - p.x), -(g[1] - p.z));
      return { goal: Math.hypot(g[0] - p.x, g[1] - p.z) < 6 ? null : g, look };
    }
  }
  const o = objective(room, p, B, t);
  B.task = o.task; B.goal = o.goal;
  return o;
}

export function updateBot(room, p, dt, t) {
  const B = p.brain, L = B.L;
  if (!p.alive) return;
  const frozen = room.phase === 'buy' || room.phase === 'warmup' || (room.dm && room.phase === 'over'); // bekleme etabında botlar yerinde durur
  if (!p.reloadUntil) {
    const want = room.knife ? 'knife' : p.primary && (p.ammo[p.primary]?.[0] > 0 || p.ammo[p.primary]?.[1] > 0) ? p.primary : p.secondary;
    if (want && p.cur !== want) { p.cur = want; p.nextFire = Math.max(p.nextFire, t + (WEAPONS[want].draw || 0.5) * 1000); }
  }
  const w = WEAPONS[p.cur];
  const eye = eyeOf(p);
  B.bloom = Math.max(0, B.bloom - dt * (w.bloomMax || 0) * 3);
  if (t - p.nextFire > 500) B.burst = 0;

  B.perceiveT -= dt;
  if (B.perceiveT <= 0) { B.perceiveT = 0.1; B.target = perceive(room, p, B, eye, t); }
  const tgt = B.target && B.target.alive ? B.target : null;

  const mul = room.s.speedMul || 1; // oda ayarı: oyuncu hızı
  let wx = 0, wz = 0, speed = PLAYER.run * w.speed * mul;

  if (tgt && !frozen) {
    if (p.action && B.level !== 'hard') room.cancelAction(p);
    B.lastKnown = [tgt.x, tgt.z]; B.lastSeenT = t; B.investigate = null;
    const hy = tgt.crouch ? (B.aimHead ? HIT.head - HIT.crouchDrop : 0.8) : (B.aimHead ? HIT.head : 1.2);
    const dx = tgt.x - eye[0], dy = tgt.y + hy - eye[1], dz = tgt.z - eye[2];
    const hd = Math.hypot(dx, dz), dist = Math.hypot(hd, dy);
    const k = Math.exp(-dt * L.track);
    B.errY *= k; B.errP *= k;
    const yaw = Math.atan2(-dx, -dz) + B.errY, pitch = Math.atan2(dy, hd) + B.errP;
    const err = turnTo(B, yaw, pitch, L.turn, dt);
    const engage = w.pellets ? 12 : w.id === 'longbow' ? 90 : w.id === 'viper' ? 22 : 30;
    if (w.melee) {
      // bıçak: hedefe koşarak yaklaş (yakındaysa doğrudan, uzaktaysa yol bularak), menzile girince saldır
      if (hd > 1.3) {
        const d = hd < 6 ? [dx / hd, dz / hd] : followPath(room, p, B, [tgt.x, tgt.z], t);
        if (d) [wx, wz] = d;
      }
      if (t >= B.reactAt && dist < w.range - 0.15 && err < 0.35) fire(room, p, B, w, eye, t, dist);
    } else if (dist > engage) {
      // uzak hedef: göreve/hedefe doğru ilerlerken ateş et
      const o = w.pellets ? { goal: [tgt.x, tgt.z] } : plan(room, p, B, t);
      const d = followPath(room, p, B, o.goal, t); if (d) [wx, wz] = d;
    }
    else if (!(w.ads && w.ads.scope) && (!L.stop || err > 0.2 || dist < 4)) {
      B.strafeT -= dt;
      if (B.strafeT <= 0) { B.strafeDir = -B.strafeDir; B.strafeT = rnd(0.35, 0.9); }
      wx = Math.cos(B.aimYaw) * B.strafeDir; wz = -Math.sin(B.aimYaw) * B.strafeDir;
      speed *= 0.75;
    }
    if (!w.melee && t >= B.reactAt && err < Math.max(0.035, 0.5 / dist)) fire(room, p, B, w, eye, t, dist);
    // bomba: orta mesafedeki hedefe ara sıra at (bıçak maçında yok)
    if (!room.knife && t >= p.cdNade && t >= B.reactAt && hd > 6 && hd < 16 && Math.random() < dt * (B.level === 'easy' ? 0.15 : 0.35)) {
      const v = GEAR.nade.speed, th = 0.5 * Math.asin(Math.min(1, PLAYER.gravity * hd / (v * v))) - 0.12;
      const yaw = Math.atan2(-dx, -dz);
      room.throwNade(p, { d: [-Math.sin(yaw) * Math.cos(th), Math.sin(th), -Math.cos(yaw) * Math.cos(th)] });
    }
  } else if (!frozen) {
    const o = plan(room, p, B, t);
    if (o.use) { if (!p.action) room.startUse(p); }
    else if (p.action) room.cancelAction(p);
    const d = p.action ? null : followPath(room, p, B, o.goal, t);
    if (d) {
      [wx, wz] = d;
      turnTo(B, Math.atan2(-wx, -wz), 0, L.turn * 0.8, dt);
    } else if (o.look != null) turnTo(B, o.look, 0, 2.5, dt);
    if (p.hp <= room.maxHp() * 0.55 && t >= p.cdHeal && t - B.lastSeenT > 1200) room.useHeal(p);
    const a = p.ammo[p.cur];
    if (a && !w.melee && a[0] < w.mag * 0.5 && a[1] > 0 && t - B.lastSeenT > 2000) room.reload(p);
  }

  if (frozen || p.action) { wx = 0; wz = 0; B.vel.x = 0; B.vel.z = 0; }
  physics(room.map, p, B, wx, wz, speed, dt);
  p.yaw = B.aimYaw; p.pitch = B.aimPitch;

  // takılma tespiti
  B.stuckT += dt;
  if (B.stuckT > 1) {
    const moved = Math.hypot(p.x - B.lastPos.x, p.z - B.lastPos.z);
    if ((wx || wz) && moved < 0.3) {
      B.stuckN++;
      if (B.onGround) B.vel.y = PLAYER.jump;
      B.path = null;
      if (B.stuckN > 2) { B.goal = null; B.task = null; B.stuckN = 0; }
    } else B.stuckN = 0;
    B.stuckT = 0; B.lastPos = { x: p.x, z: p.z };
  }
}
