// StrikeZone - silah, zırh ve ekonomi tanımları (sunucu + istemci ortak)

import { PLAYER } from './physics.js';

// Hareket isabeti hızlar değişse de eski dengede kalsın: yeni hız, eski yürüme (4.0) / koşma (7.2) ölçeğine çevrilir.
// Yürürken isabet eskisi gibi (5.6'ya göre ~%71 sapma), koşarken tam sapma.
function oldSpeedEq(s) {
  const W = PLAYER.walk, R = PLAYER.run;
  return s <= W ? s * 4.0 / W : 4.0 + (s - W) * (7.2 - 4.0) / (R - W);
}

export const WEAPONS = {
  knife: {
    id: 'knife', name: 'Bıçak', slot: 'melee', price: 0, melee: true,
    rate: 2.2, range: 2.1, draw: 0.35, speed: 1.08, kill: 1500,
    dmg: { head: 55, body: 55, leg: 55 }, pen: 0.85,
  },
  p9: {
    id: 'p9', ads: { zoom: 1.15, spread: 0.7, speed: 0.8, pos: [0, -0.088, -0.35] },
    name: 'P9 Tabanca', slot: 'secondary', price: 0,
    mag: 12, reserve: 36, rate: 6.5, auto: false, reload: 1.6, draw: 0.5, speed: 1.0, kill: 300,
    dmg: { head: 78, body: 26, leg: 22 }, falloff: [20, 40, 0.75], pen: 0.55,
    spread: 0.006, moveSpread: 0.035, airSpread: 0.12, bloom: 0.007, bloomMax: 0.03,
    recoil: { v: 0.016, h: 0.004, climb: 3 },
    sound: { f: 2400, len: 0.16, thump: 0.55, vol: 0.75 },
  },
  hammer: {
    id: 'hammer', ads: { zoom: 1.2, spread: 0.6, speed: 0.8, pos: [0, -0.1, -0.37] },
    name: 'Hammer .50', slot: 'secondary', price: 800,
    mag: 7, reserve: 21, rate: 2.4, auto: false, reload: 2.0, draw: 0.6, speed: 0.98, kill: 300,
    dmg: { head: 160, body: 55, leg: 44 }, falloff: [25, 50, 0.85], pen: 0.85,
    spread: 0.004, moveSpread: 0.06, airSpread: 0.15, bloom: 0.02, bloomMax: 0.05,
    recoil: { v: 0.055, h: 0.012, climb: 1 },
    sound: { f: 1500, len: 0.32, thump: 1.0, vol: 1.0 },
  },
  viper: {
    id: 'viper', ads: { zoom: 1.25, spread: 0.75, speed: 0.8, pos: [0, -0.113, -0.32] },
    name: 'Viper SMG', slot: 'primary', price: 1400,
    mag: 30, reserve: 90, rate: 12.5, auto: true, reload: 2.1, draw: 0.6, speed: 1.0, kill: 600,
    dmg: { head: 66, body: 25, leg: 20 }, falloff: [15, 30, 0.7], pen: 0.6,
    spread: 0.011, moveSpread: 0.02, airSpread: 0.1, bloom: 0.003, bloomMax: 0.04,
    recoil: { v: 0.0065, h: 0.005, climb: 6 },
    sound: { f: 3000, len: 0.13, thump: 0.45, vol: 0.7 },
  },
  breacher: {
    id: 'breacher', ads: { zoom: 1.15, spread: 0.85, speed: 0.8, pos: [0, -0.086, -0.35] },
    name: 'Breacher Pompalı', slot: 'primary', price: 1800,
    mag: 7, reserve: 21, rate: 1.15, auto: false, reload: 2.7, draw: 0.7, speed: 0.95, kill: 900,
    pellets: 9, dmg: { head: 34, body: 17, leg: 13 }, falloff: [6, 16, 0.25], pen: 0.7,
    spread: 0.075, moveSpread: 0.01, airSpread: 0.05, bloom: 0, bloomMax: 0,
    recoil: { v: 0.07, h: 0.01, climb: 1 },
    sound: { f: 1100, len: 0.42, thump: 1.2, vol: 1.0 },
  },
  ranger: {
    id: 'ranger', ads: { zoom: 1.4, spread: 0.55, speed: 0.75, pos: [0, -0.109, -0.32] },
    name: 'Ranger AR', slot: 'primary', price: 2900,
    mag: 25, reserve: 75, rate: 9.8, auto: true, reload: 2.4, draw: 0.8, speed: 0.93, kill: 300,
    dmg: { head: 145, body: 38, leg: 31 }, falloff: [40, 80, 0.9], pen: 0.78,
    spread: 0.0025, moveSpread: 0.09, airSpread: 0.2, bloom: 0.004, bloomMax: 0.045,
    recoil: { v: 0.0115, h: 0.007, climb: 8 },
    sound: { f: 1900, len: 0.24, thump: 0.85, vol: 0.9 },
  },
  longbow: {
    id: 'longbow', ads: { zoom: 3.4, spread: 1, speed: 0.6, scope: true },
    name: 'Longbow Keskin', slot: 'primary', price: 4600,
    mag: 5, reserve: 15, rate: 0.75, auto: false, reload: 3.0, draw: 1.0, speed: 0.85, kill: 100,
    dmg: { head: 255, body: 150, leg: 115 }, pen: 0.97,
    spread: 0.09, scopedSpread: 0.0006, moveSpread: 0.12, airSpread: 0.3, bloom: 0, bloomMax: 0,
    recoil: { v: 0.075, h: 0.008, climb: 1 },
    sound: { f: 1300, len: 0.55, thump: 1.4, vol: 1.1 },
  },
};

export const WEAPON_IDS = Object.keys(WEAPONS);
export const KILL_NAMES = { spike: 'Spike', team: 'takım değişti', fall: 'düşme', grenade: 'Bomba' };
// Envanter barı (1-7) ve ekipman (Q bomba, E sağlık kiti)
export const HOTBAR = ['ranger', 'viper', 'breacher', 'longbow', 'p9', 'hammer', 'knife'];
export const GEAR = {
  nade: { name: 'Bomba', key: 'Q', cd: 12, fuse: 2.2, speed: 15, radius: 10, damage: 190 },
  smoke: { name: 'Sis bombası', key: 'G', cd: 20, fuse: 1.6, speed: 14, radius: 5.5, dur: 13 },
  heal: { name: 'Sağlık kiti', key: 'E', cd: 15, amount: 50 },
};

export const ARMOR = {
  light: { id: 'light', name: 'Hafif Zırh', price: 400, value: 50 },
  heavy: { id: 'heavy', name: 'Ağır Zırh', price: 1000, value: 100 },
};

export const ECON = { start: 800, max: 9000, win: 3000, loss: 1900, lossStep: 500, lossMax: 2900, warmupMoney: 9000 };

export const RULES = {
  buyTime: 12,      // sn - donma + satın alma
  roundTime: 105,   // sn
  endTime: 5,       // sn
  overTime: 9,      // maç sonu ekranı
  winRounds: 7,     // 13 raundun 7'si
  warmupRespawn: 2.5,
  warmupStart: 5,   // iki takım dolunca maç başlama geri sayımı
};

export const TEAMS = {
  A: { id: 'A', name: 'ALFA', color: 0xe8862e, css: '#f0913a' },
  B: { id: 'B', name: 'BRAVO', color: 0x3a8ee8, css: '#4aa0ff' },
  F: { id: 'F', name: 'SERBEST', color: 0xc8443c, css: '#ff6a5a' },
};

export function falloffMult(w, dist) {
  if (!w.falloff) return 1;
  const [a, b, m] = w.falloff;
  if (dist <= a) return 1;
  if (dist >= b) return m;
  return 1 - (1 - m) * (dist - a) / (b - a);
}

// s: {speed, onGround, crouch, ads (0..1), bloom}
export function computeSpread(w, s) {
  if (w.melee) return 0;
  const a = s.ads || 0;
  let sp = w.spread;
  if (w.ads && w.ads.scope) { if (a >= 0.99) sp = w.scopedSpread; }
  else if (w.ads) sp *= 1 - (1 - w.ads.spread) * a;
  sp += w.moveSpread * Math.min(1, oldSpeedEq(s.speed) / 5.6);
  if (!s.onGround) sp += w.airSpread;
  sp += (s.bloom || 0) * (1 - 0.3 * a);
  if (s.crouch && s.onGround) sp *= 0.75;
  return sp;
}

// Dinamik crosshair kapalıysa: hareket, zıplama, eğilme, nişan ve seri atış isabeti değiştirmez;
// her silah Ranger'ın duran haldeki isabetini kullanır (saçmalı silahlar kendi saçılımını korur)
export function spreadFor(w, s, dynamic = true) {
  if (dynamic) return computeSpread(w, s);
  if (w.melee) return 0;
  return w.pellets ? w.spread : WEAPONS.ranger.spread;
}

export function applyArmor(dmg, armor, pen) {
  if (armor <= 0) return { hp: Math.round(dmg), armor: 0 };
  let hpD = dmg * pen, arD = dmg * (1 - pen);
  if (arD > armor) { hpD += arD - armor; arD = armor; }
  return { hp: Math.round(hpD), armor: Math.round(arD) };
}
