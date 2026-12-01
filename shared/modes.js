// Maç tipleri ve ayarlanabilir kurallar (sunucu + istemci ortak)

export const MODES = {
  spike: { name: 'Spike', desc: 'Saldırı / Savunma. Saldırganlar Spike\'ı bir alana kurar, savunanlar engeller ya da imha eder.' },
  dm: { name: 'Kaos', desc: 'Sürekli yeniden doğma. Takımlı ya da herkes tek, öldürme limiti ve süre ayarlanabilir.' },
};

// t: num | bool | sel ; fmt: sn | dk | para | limit
import { MAP_LIST } from './map.js';

export const SETTINGS = {
  map: [
    { k: 'map', g: 'Harita', l: 'Harita', t: 'sel', opts: MAP_LIST, def: 'carsi' },
  ],
  spike: [
    { k: 'winRounds', g: 'Maç', l: 'Kazanmak için raunt', t: 'num', min: 1, max: 13, step: 1, def: 7 },
    { k: 'roundTime', g: 'Maç', l: 'Raunt süresi', t: 'num', min: 30, max: 300, step: 5, def: 100, fmt: 'sn' },
    { k: 'spikeTime', g: 'Spike', l: 'Spike patlama süresi', t: 'num', min: 20, max: 120, step: 5, def: 45, fmt: 'sn' },
    { k: 'plantTime', g: 'Spike', l: 'Kurma süresi', t: 'num', min: 1, max: 10, step: 0.5, def: 4, fmt: 'sn' },
    { k: 'defuseTime', g: 'Spike', l: 'İmha süresi', t: 'num', min: 2, max: 15, step: 0.5, def: 7, fmt: 'sn' },
    { k: 'randomSites', g: 'Spike', l: 'Rastgele alanlar', t: 'bool', def: true },
    // rastgele alanlar açıkken: alanlar her maçta mı, her rauntta mı yeniden seçilsin
    { k: 'siteSwap', g: 'Spike', l: 'Değiştir', t: 'sel', opts: [['match', 'Her maçta'], ['round', 'Her rauntta']], def: 'match', dep: 'randomSites' },
    { k: 'spikeDrop', g: 'Spike', l: 'Spike\'ı bırakma', t: 'bool', def: true },
    { k: 'sideSwap', g: 'Kurallar', l: 'Yarıda taraf değiştir', t: 'bool', def: true },
    { k: 'friendlyFire', g: 'Kurallar', l: 'Dost ateşi', t: 'bool', def: false },
  ],
  dm: [
    { k: 'teams', g: 'Maç', l: 'Tür', t: 'sel', opts: [['ffa', 'Herkes tek'], ['teams', 'Takımlı']], def: 'ffa' },
    { k: 'killLimit', g: 'Maç', l: 'Öldürme limiti', t: 'num', min: 0, max: 300, step: 5, def: 30, fmt: 'limit' },
    { k: 'timeLimit', g: 'Maç', l: 'Süre', t: 'num', min: 0, max: 60, step: 1, def: 10, fmt: 'dk' },
    { k: 'respawnTime', g: 'Maç', l: 'Yeniden doğma', t: 'num', min: 0.5, max: 10, step: 0.5, def: 2, fmt: 'sn' },
    { k: 'showPositions', g: 'Kurallar', l: 'Haritada konumları göster', t: 'bool', def: false },
  ],
  // her iki modda
  rules: [
    { k: 'dynCross', g: 'Kurallar', l: 'Dinamik crosshair', t: 'bool', def: true },
    { k: 'maxHp', g: 'Kurallar', l: 'Maksimum sağlık', t: 'num', ui: 'slider', min: 50, max: 500, step: 10, def: 100 },
    // bıçak maçı: silahlar ve bomba kilitli; ayar saklanmaz (menü her açılışta kapalı başlar)
    { k: 'knifeOnly', g: 'Kurallar', l: 'Bıçak modu (yalnız bıçak)', t: 'bool', def: false, noSave: true },
    // oyuncu (ve bot) hareket hızı çarpanı; saklanmaz
    { k: 'speedMul', g: 'Kurallar', l: 'Oyuncu hızı', t: 'num', ui: 'slider', min: 1, max: 2, step: 0.1, def: 1, fmt: 'x', noSave: true },
    // gece: gökyüzü ve ortam karanlık, duvar lambaları yanar; rastgele: oda kurulurken seçilir
    { k: 'dayNight', g: 'Harita', l: 'Zaman', t: 'sel', opts: [['day', 'Gündüz'], ['night', 'Gece'], ['random', 'Rastgele']], def: 'day', offMaps: ['otopark'] }, // kapalı otoparkta geçersiz
  ],
  bots: [
    // yerel ağ odasında Botlar kartının işareti: kapalıysa odaya bot eklenmez (botlarla oyna modunda hep açık)
    { k: 'botsOn', g: 'Botlar', l: 'Botlar', t: 'bool', ui: 'cardToggle', def: false },
    // oyuncu da sayılınca takımlar eşit olsun: 3,5,7,9 bot (+1 oyuncu = 4,6,8,10)
    { k: 'bots', g: 'Botlar', l: 'Bot sayısı', t: 'num', min: 3, max: 9, step: 2, def: 7 },
    { k: 'botLevel', g: 'Botlar', l: 'Bot zorluğu', t: 'sel', opts: [['easy', 'Kolay'], ['normal', 'Normal'], ['hard', 'Zor']], def: 'normal' },
  ],
  lan: [
    { k: 'maxPlayers', g: 'Oda', l: 'Maks. oyuncu (botlar dahil)', t: 'num', min: 2, max: 16, step: 1, def: 12 },
  ],
};

export function fieldsFor(mode, lan) {
  return [...SETTINGS.map, ...SETTINGS[mode], ...SETTINGS.rules, ...SETTINGS.bots, ...(lan ? SETTINGS.lan : [])];
}

export function fmtValue(f, v) {
  if (f.t === 'bool') return v ? 'Açık' : 'Kapalı';
  if (f.t === 'sel') return (f.opts.find(o => o[0] === v) || f.opts[0])[1];
  switch (f.fmt) {
    case 'sn': return v + ' sn';
    case 'dk': return v === 0 ? 'Süresiz' : v + ' dk';
    case 'para': return '$' + v;
    case 'limit': return v === 0 ? 'Sınırsız' : String(v);
    case 'x': return (+v).toFixed(1) + 'x';
    default: return String(v);
  }
}

export function sanitize(mode, raw, lan) {
  if (!MODES[mode]) mode = 'spike';
  const out = { mode };
  raw = raw && typeof raw === 'object' ? raw : {};
  for (const f of fieldsFor(mode, lan)) {
    let v = raw[f.k];
    if (f.t === 'num') {
      v = Number(v);
      if (!Number.isFinite(v)) v = f.def;
      v = Math.min(f.max, Math.max(f.min, f.min + Math.round((v - f.min) / f.step) * f.step));
    } else if (f.t === 'bool') v = v == null ? f.def : !!v;
    else if (f.t === 'sel') v = f.opts.some(o => o[0] === v) ? v : f.def;
    out[f.k] = v;
  }
  if (!lan) { out.maxPlayers = 16; out.botsOn = true; }
  out.hostStart = !!lan; // yerel ağ odalarında maçı oda kurucusu (host) Başlat ile başlatır
  return out;
}

export function defaults(mode, lan) {
  const s = sanitize(mode, {}, lan);
  return s;
}

export function describe(s) {
  const mapName = (MAP_LIST.find(m => m[0] === s.map) || MAP_LIST[0])[1];
  const knife = s.knifeOnly ? ' · Bıçak' : '';
  if (s.mode === 'spike') return `${mapName} · Spike${knife} · ${s.winRounds} raunt · ${s.roundTime} sn`;
  return `${mapName} · Kaos${knife} · ${s.teams === 'teams' ? 'Takımlı' : 'Herkes tek'} · ${s.killLimit ? s.killLimit + ' öldürme' : 'sınırsız'} · ${s.timeLimit ? s.timeLimit + ' dk' : 'süresiz'}`;
}
