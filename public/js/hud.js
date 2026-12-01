// DOM tabanlı arayüz
import { WEAPONS, ARMOR, TEAMS, KILL_NAMES, HOTBAR, GEAR } from '/shared/weapons.js';
const PROTECT_S = 2; // doğuş koruması süresi (sunucu: PROTECT_MS)

const $ = id => document.getElementById(id);
const cache = new Map();
function setText(id, v) { v = String(v); if (cache.get(id) !== v) { cache.set(id, v); $(id).textContent = v; } }
function setClass(el, cls, on) { el.classList.toggle(cls, !!on); }

export const hud = {
  $,
  show(on) { setClass($('hud'), 'hidden', !on); },

  vitals(hp, armor, protLeft, maxHp = 100) {
    hp = Math.max(0, hp);
    const hpPct = Math.min(100, hp / maxHp * 100);
    setText('hpVal', hp); setText('armorVal', armor);
    const hb = $('hpVal').parentElement;
    setClass(hb, 'low', hpPct <= 30); setClass(hb, 'mid', hpPct > 30 && hpPct <= 60);
    const hw = hpPct + '%', aw = armor + '%';
    if (cache.get('hpw') !== hw) { cache.set('hpw', hw); $('hpFill').style.width = hw; }
    if (cache.get('arw') !== aw) { cache.set('arw', aw); $('arFill').style.width = aw; }
    setClass($('armorVal').parentElement, 'hidden', armor <= 0);
    setClass($('protectMini'), 'hidden', !(protLeft > 0));
    setClass($('hud'), 'protected', protLeft > 0);
    if (protLeft > 0) $('protectMini').querySelector('i').style.width = (Math.min(1, protLeft / PROTECT_S) * 100).toFixed(1) + '%';
  },

  buildHotbar(icons) {
    const slot = (k, id, gear) => `<div class="hb-slot ${gear ? 'gear' : ''}" data-id="${id}"><span class="hb-key">${k}</span><img src="${icons[id] || ''}" alt="">` +
      (gear ? '<div class="hb-cd"></div><span class="hb-cdt"></span>' : '<span class="hb-ammo"></span>') + '</div>';
    $('hotbar').innerHTML = HOTBAR.map((id, i) => slot(i + 1, id)).join('') + '<div class="hb-sep"></div>' + slot('Q', 'nade', true) + slot('G', 'smoke', true) + slot('E', 'heal', true) +
      '<div class="hb-name" id="hbName"></div>';
    this.hb = [...$('hotbar').querySelectorAll('.hb-slot')];
  },

  // cd: {nade: kalan sn, heal: kalan sn}
  // locked(id): kilitli yuva (bıçak maçında silahlar ve bomba) gri + kilit
  hotbar(me, cd, locked) {
    if (!this.hb) return;
    for (const el of this.hb) {
      const id = el.dataset.id;
      setClass(el, 'locked', locked && locked(id));
      if (GEAR[id]) {
        const left = Math.max(0, cd[id] || 0), tot = GEAR[id].cd;
        const key = 'cd' + id, v = left > 0 ? Math.ceil(left) : 0;
        if (cache.get(key) !== v) {
          cache.set(key, v);
          el.querySelector('.hb-cdt').textContent = v ? v : '';
          setClass(el, 'ready', !v);
        }
        el.querySelector('.hb-cd').style.height = (left / tot * 100).toFixed(1) + '%';
        continue;
      }
      setClass(el, 'on', id === me.cur);
      const a = me.ammo[id], w = WEAPONS[id];
      const t = w.melee ? '' : a ? String(a[0]) : '';
      const am = el.querySelector('.hb-ammo');
      if (am.textContent !== t) am.textContent = t;
      setClass(am, 'empty', a && a[0] === 0);
    }
  },

  showWeaponName(name) {
    const n = $('hbName'); if (!n) return;
    n.textContent = name; n.classList.add('show');
    clearTimeout(this._nt); this._nt = setTimeout(() => n.classList.remove('show'), 1400);
  },

  // "Kafadan!" yazıları: dünya konumu verilir, her karede ekrana yansıtılır
  pops: [],
  popup(text, pos) {
    const el = document.createElement('div'); el.className = 'pop'; el.textContent = text;
    $('popups').appendChild(el);
    this.pops.push({ el, pos, t: 0, dx: (Math.random() - 0.5) * 0.3 });
    if (this.pops.length > 12) { const o = this.pops.shift(); o.el.remove(); }
  },
  updatePops(dt, project) {
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i]; p.t += dt;
      if (p.t > 1.0) { p.el.remove(); this.pops.splice(i, 1); continue; }
      const sc = project(p.pos.x + p.dx * p.t, p.pos.y + p.t * 0.5, p.pos.z);
      if (!sc) { p.el.style.display = 'none'; continue; }
      p.el.style.display = '';
      p.el.style.left = sc.x + 'px'; p.el.style.top = sc.y + 'px';
      p.el.style.opacity = String(p.t < 0.6 ? 1 : 1 - (p.t - 0.6) / 0.4);
      p.el.style.fontSize = (17 * (p.t < 0.1 ? 1 + (0.1 - p.t) * 6 : 1)) + 'px';
    }
  },

  killSub(name, hs, color, multi) {
    const d = document.createElement('div'); d.className = 'ks';
    d.innerHTML = `<span class="x">✕</span><span style="color:${color}">${esc(name)}</span>${hs ? '<span class="hs">KAFADAN</span>' : ''}${multi > 1 ? `<span class="multi">${multi}x</span>` : ''}`;
    $('killSub').appendChild(d);
    setTimeout(() => d.remove(), 2850);
    while ($('killSub').children.length > 3) $('killSub').firstChild.remove();
  },

  // Kaos: üstte iki takımın oyuncuları ve öldürme/ölümleri
  dmBoard(show, roster, myId, ffa) {
    setClass($('dmBoard'), 'hidden', !show);
    if (!show) { if (this.dmBottom) { this.dmBottom = 0; cache.delete('dmSize'); cache.delete('dmL'); cache.delete('dmR'); this.applyNotice(); } return; }
    const sort = (a, b) => b.k - a.k || a.d - b.d;
    const lead = roster.slice().sort(sort)[0];
    const row = p => `<div class="dmr ${p.id === myId ? 'me' : ''} ${p.alive ? '' : 'dead'}" style="--tc:${TEAMS[p.team]?.css || '#ff6a5a'}">` +
      `<span class="nm">${lead && p.id === lead.id && p.k > 0 ? '<span class="crown">★</span> ' : ''}${esc(p.name)}</span><span class="kd">${p.k}<small>/${p.d}</small></span></div>`;
    let L, R;
    if (ffa) {
      const list = roster.slice().sort(sort);
      let top = list.slice(0, 8);
      const mi = list.findIndex(p => p.id === myId);
      if (mi >= 8) top = [...list.slice(0, 7), list[mi]];
      const half = Math.ceil(top.length / 2);
      L = top.slice(0, half).map(p => row(p).replace('<span class="nm">', `<span class="nm">${list.indexOf(p) + 1}. `)).join('');
      R = top.slice(half).map(p => row(p).replace('<span class="nm">', `<span class="nm">${list.indexOf(p) + 1}. `)).join('');
    } else {
      const me = roster.find(p => p.id === myId);
      const left = me && me.team === 'B' ? 'B' : 'A', right = left === 'A' ? 'B' : 'A';
      const col = t => {
        const ps = roster.filter(p => p.team === t).sort(sort);
        const k = ps.reduce((a, p) => a + p.k, 0);
        return `<div class="dm-head" style="--tc:${TEAMS[t].css}">${TEAMS[t].name} · ${k}</div>` + ps.slice(0, 8).map(row).join('');
      };
      L = col(left); R = col(right);
    }
    setClass($('dmTop'), 'hidden', !ffa);
    let moved = false;
    if (cache.get('dmL') !== L) { cache.set('dmL', L); $('dmLeft').innerHTML = L; moved = true; }
    if (cache.get('dmR') !== R) { cache.set('dmR', R); $('dmRight').innerHTML = R; moved = true; }
    const key = 'dm' + innerWidth + 'x' + innerHeight;
    if (moved || cache.get('dmSize') !== key) { cache.set('dmSize', key); const b = $('dmBoard'); this.dmBottom = b.offsetTop + b.offsetHeight; this.applyNotice(); }
  },

  weapon(me, reloadK) {
    const w = WEAPONS[me.cur];
    setText('weaponName', w.name);
    const a = me.ammo[me.cur];
    if (w.melee || !a) { setText('magVal', '∞'); setText('resVal', '—'); }
    else { setText('magVal', a[0]); setText('resVal', a[1]); }
    setClass($('ammo'), 'empty', a && a[0] === 0);
    const frac = !w.melee && a ? a[0] / w.mag : 1;
    const col = frac > 0.5 ? '#ffffff' : frac > 0.3 ? '#ffd84a' : frac > 0.15 ? '#ff9a3a' : '#ff4a3a';
    if (cache.get('magCol') !== col) { cache.set('magCol', col); $('magVal').style.color = col; }
    const bar = $('reloadBar');
    setClass(bar, 'on', reloadK != null);
    if (reloadK != null) bar.firstElementChild.style.width = (reloadK * 100).toFixed(1) + '%';
  },

  // ctx: {myTeam, ffa, myKills, leader, spike}
  round(r, nowS, ctx) {
    const la = $('scoreA').parentElement, lb = $('scoreB').parentElement;
    let left = null;
    if (r.phase === 'warmup' && r.countdown) left = (r.countdown - nowS) / 1000;
    else if (r.end) left = (r.end - nowS) / 1000;
    if (r.mode === 'dm') {
      if (ctx.ffa) {
        setText('scoreA', ctx.myKills); setText('aliveA', 'SEN');
        setText('scoreB', ctx.leader ? ctx.leader.k : 0); setText('aliveB', ctx.leader ? 'LİDER: ' + ctx.leader.name.slice(0, 10) : 'LİDER');
        setClass(la, 'a', false); setClass(la, 'b', false); setClass(lb, 'a', false); setClass(lb, 'b', false);
      } else {
        const flip = ctx.myTeam === 'B';
        setText('scoreA', r.score[flip ? 'B' : 'A']); setText('scoreB', r.score[flip ? 'A' : 'B']);
        setText('aliveA', TEAMS[flip ? 'B' : 'A'].name); setText('aliveB', TEAMS[flip ? 'A' : 'B'].name);
        setClass(la, 'a', !flip); setClass(la, 'b', flip); setClass(lb, 'b', !flip); setClass(lb, 'a', flip);
      }
      setText('phaseLabel', r.phase === 'over' ? 'MAÇ SONU' : r.phase === 'warmup' ? (r.countdown ? 'BAŞLIYOR' : 'BEKLEME') : `KAOS · ${r.killLimit ? r.killLimit + ' öldürme' : 'sınırsız'}`);
      setText('roleTag', '');
    } else {
      const flip = ctx.myTeam === 'B';
      setText('scoreA', r.score ? r.score[flip ? 'B' : 'A'] : 0);
      setText('scoreB', r.score ? r.score[flip ? 'A' : 'B'] : 0);
      setText('aliveA', `${flip ? r.aliveB : r.aliveA} hayatta`);
      setText('aliveB', `${flip ? r.aliveA : r.aliveB} hayatta`);
      setClass(la, 'a', !flip); setClass(la, 'b', flip); setClass(lb, 'b', !flip); setClass(lb, 'a', flip);
      const planted = ctx.spike && ctx.spike.state === 'planted';
      const labels = { warmup: r.hostStart ? (r.countdown ? 'BAŞLIYOR' : 'BEKLEME') : 'ISINMA', buy: 'SATIN ALMA', live: planted ? 'SPIKE KURULU' : `RAUNT ${r.round}`, end: 'RAUNT SONU', over: 'MAÇ SONU' };
      setText('phaseLabel', labels[r.phase] || '');
      const role = r.phase === 'warmup' ? '' : ctx.myTeam === r.atk ? 'SALDIRI' : 'SAVUNMA';
      setText('roleTag', role);
      $('roleTag').style.color = role === 'SALDIRI' ? '#ff9a6a' : '#7cc4ff';
    }
    if (left == null) setText('timer', r.mode === 'dm' && r.phase === 'live' ? '∞' : '--');
    else { left = Math.max(0, left); const m = Math.floor(left / 60), sec = Math.floor(left % 60); setText('timer', `${m}:${String(sec).padStart(2, '0')}`); }
    setClass($('timer'), 'low', r.phase === 'live' && left != null && left < 10);
  },

  // c: {kind: 'mine'|'planted'|'info'|'dropped', title, sub, time, urgent} | null
  // sistem bildirimleri spike kartının altına iner (yalnız kart içeriği değişince ölçülür)
  placeNotice(c) {
    const key = c ? c.kind + '|' + c.title + '|' + (c.sub || '') + '|' + (c.hint || '') + '|' + innerWidth + 'x' + innerHeight : '';
    if (cache.get('noticeKey') === key) return;
    cache.set('noticeKey', key);
    const el = $('spikeInfo');
    this.spikeBottom = c ? el.offsetTop + el.offsetHeight : 0;
    this.applyNotice();
  },
  // sistem bildirimleri: Spike kartı varsa onun, Kaos'ta skor tablosunun altında
  applyNotice() {
    const b = Math.max(this.spikeBottom || 0, this.dmBottom || 0);
    $('notice').style.top = b ? (b + 12) + 'px' : '';
  },

  spikeInfo(c) {
    const el = $('spikeInfo');
    setClass(el, 'hidden', !c);
    if (!c) { this.placeNotice(null); return; }
    for (const k of ['mine', 'planted', 'info', 'dropped']) setClass(el, k, c.kind === k);
    setClass(el, 'urgent', !!c.urgent);
    setText('scTitle', c.title); setText('scSub', c.sub || ''); setText('scTime', c.time || '');
    const h = c.hint || '';
    if (cache.get('scHint') !== h) { cache.set('scHint', h); $('scHint').innerHTML = h; setClass($('scHint'), 'hidden', !h); }
    this.placeNotice(c);
    setClass($('scTime'), 'hidden', !c.time);
  },

  // doldurma barı (envanterin üstünde): k null => gizli
  reload(k) {
    setClass($('reloadMini'), 'hidden', k == null);
    if (k != null) $('reloadMini').querySelector('i').style.width = (Math.max(0, Math.min(1, k)) * 100).toFixed(1) + '%';
  },

  // ilerleme kartı: title null => gizli; k 0..1 dolar; left kalan sn
  progress(title, k, left, kind) {
    const el = $('progCard');
    setClass(el, 'hidden', title == null);
    if (title == null) return;
    if (cache.get('progTitle') !== title) { cache.set('progTitle', title); $('progTitle').innerHTML = title; }
    setClass(el, 'spike', kind === 'spike' || kind === 'pick');
    setClass(el, 'pick', kind === 'pick');
    el.querySelector('i').style.width = (Math.max(0, Math.min(1, k)) * 100).toFixed(1) + '%';
    setText('progT', left > 0.05 ? `${left.toFixed(1)} sn` : '');
  },

  crosshair(px, knife) {
    const el = $('crosshair');
    el.style.setProperty('--g', Math.round(Math.min(80, 4 + px)) + 'px');
    setClass(el, 'knife', knife);
  },

  hitmarker(hs, kill) {
    const el = $('hitmarker');
    el.classList.remove('show', 'hs', 'kill'); void el.offsetWidth;
    el.classList.add('show'); if (hs) el.classList.add('hs'); if (kill) el.classList.add('kill');
  },

  deathTint(on) { setClass($('deathTint'), 'on', on); },

  damageFrom(angle) {
    const d = document.createElement('div'); d.className = 'dmgi';
    d.style.transform = `rotate(${angle}rad)`;
    $('dmgIndicators').appendChild(d);
    setTimeout(() => d.remove(), 1200);
    const f = $('flash'); f.style.transition = 'none'; f.style.opacity = '1';
    requestAnimationFrame(() => { f.style.transition = 'opacity .6s'; f.style.opacity = '0'; });
  },

  banner(text, sub, color) {
    const b = $('banner');
    $('bannerText').textContent = text; $('bannerSub').textContent = sub || '';
    $('bannerText').style.color = color || '#fff';
    b.classList.add('show');
    clearTimeout(this._bt); this._bt = setTimeout(() => b.classList.remove('show'), 2600);
  },

  notice(text) {
    const n = document.createElement('div'); n.textContent = text;
    $('notice').appendChild(n);
    setTimeout(() => n.remove(), 3500);
    while ($('notice').children.length > 4) $('notice').firstChild.remove();
  },

  killfeed(killer, victim, wId, hs, mine) {
    const d = document.createElement('div'); d.className = 'kf' + (mine ? ' me' : '');
    const nm = p => p ? `<span class="${p.team === 'A' ? 'ta' : 'tb'}">${esc(p.name)}</span>` : '';
    const wn = WEAPONS[wId]?.name || KILL_NAMES[wId] || wId;
    d.innerHTML = `${nm(killer)}<span class="w">${esc(wn)}</span>${hs ? '<span class="hs">◎ KAFA</span>' : ''}${nm(victim)}`;
    $('killfeed').appendChild(d);
    setTimeout(() => d.remove(), 6000);
    while ($('killfeed').children.length > 6) $('killfeed').firstChild.remove();
  },

  chat(name, team, text, pop = true) {
    const d = document.createElement('div');
    d.innerHTML = `<span class="${team === 'A' ? 'ta' : 'tb'}">${esc(name)}:</span> ${esc(text)}`;
    // mesajlar kalır (yalnız raunt sonunda ve /clear ile silinir); kutu sabit boyutlu, en yeni mesaj altta görünür
    this.chatAdd(d, pop);
  },
  // özel mesaj (/tell): mor
  chatTell(label, text, pop = true) {
    const d = document.createElement('div'); d.className = 'tell';
    d.innerHTML = `<span class="tl">${esc(label)}:</span> ${esc(text)}`;
    this.chatAdd(d, pop);
  },
  // komut çıktıları sohbete (yalnız bu oyuncuda) gri satır olarak düşer
  chatSystem(text, pop = true) {
    const d = document.createElement('div'); d.className = 'sys'; d.textContent = text;
    this.chatAdd(d, pop);
  },
  chatAdd(d, pop = true) {
    const log = $('chatLog');
    log.appendChild(d);
    while (log.children.length > 150) log.firstChild.remove();
    log.classList.remove('empty');
    log.scrollTop = log.scrollHeight;
    // yeni mesaj: kutu görünür, 3 sn sonra solarak kaybolur (sohbet açıksa açık kalır); /mute ve /just'ta açılmayabilir
    if (!pop) return;
    log.classList.add('show');
    clearTimeout(this._chatT); this._chatT = setTimeout(() => log.classList.remove('show'), 3000);
  },
  // sohbetin ilk satırı her zaman yardım ipucu (kutuyu açmaz)
  clearChat() { $('chatLog').innerHTML = ''; this.chatSystem('Komutlar için eğik çizgi (/) koyun.', false); },

  spec(name, color, enemy) {
    setClass($('specCard'), 'hidden', !name);
    if (!name) return;
    const html = `<span style="color:${color}">${esc(name)}</span>${enemy ? '<span class="en">RAKİP</span>' : ''}`;
    if (cache.get('specName') !== html) { cache.set('specName', html); $('specName').innerHTML = html; }
  },

  // left: kalan sn, total: toplam sn (null => bar yok)
  death(text, sub, left, total) {
    setClass($('deathPanel'), 'hidden', !text);
    if (!text) return;
    setText('deathText', text); setText('deathSub', sub || '');
    const bar = left != null && total > 0;
    setClass($('respawnBar'), 'hidden', !bar);
    if (bar) {
      $('respawnBar').querySelector('i').style.width = (Math.max(0, Math.min(1, left / total)) * 100).toFixed(1) + '%';
      setText('respawnT', left > 0.05 ? `Yeniden doğma: ${left.toFixed(1)} sn` : 'Doğuluyor…');
    }
  },

  // c: null | {host, ready, sub}
  startCard(c) {
    const el = $('startCard');
    setClass(el, 'hidden', !c);
    if (!c) return;
    setClass(el, 'host', c.host); setClass(el, 'ready', !!c.ready);
    setText('startSub', c.sub || '');
  },

  scope(on) { setClass($('scope'), 'hidden', !on); setClass($('crosshair'), 'hidden', on); setClass($('hud'), 'scoped', on); },

  scoreboard(show, roster, myId, mapName, ffa) {
    setClass($('scoreboard'), 'hidden', !show);
    if (!show) return;
    $('sbMap').textContent = mapName;
    const sort = (a, b) => b.k - a.k || a.d - b.d;
    const lead = roster.slice().sort(sort)[0];
    const row = (p, i) => `<tr class="${p.alive ? '' : 'dead'} ${p.id === myId ? 'me' : ''} ${lead && p.id === lead.id && p.k > 0 ? 'lead' : ''}"><td class="rk">${i + 1}</td><td>${lead && p.id === lead.id && p.k > 0 ? '★ ' : ''}${esc(p.name)}${p.bot ? '<span class="botTag">BOT</span>' : ''}</td><td class="n">${p.k}</td><td class="n">${p.d}</td></tr>`;
    const head = (title, extra) => `<tr><th class="rk">#</th><th>${title}${extra || ''}</th><th class="n">Öldürme</th><th class="n">Ölüm</th></tr>`;
    setClass($('sbB'), 'hidden', ffa);
    if (ffa) {
      $('sbA').innerHTML = head('OYUNCULAR', lead && lead.k > 0 ? `<span class="sb-lead">ÖNDE: ${esc(lead.name)}</span>` : '') + roster.slice().sort(sort).map(row).join('');
      return;
    }
    const tk = t => roster.filter(p => p.team === t).reduce((a, p) => a + p.k, 0);
    const ka = tk('A'), kb = tk('B');
    for (const t of ['A', 'B']) {
      const ahead = (t === 'A' ? ka > kb : kb > ka);
      $('sb' + t).innerHTML = head(`${TEAMS[t].name} · ${t === 'A' ? ka : kb}`, ahead ? '<span class="sb-lead">ÖNDE</span>' : '') + roster.filter(p => p.team === t).sort(sort).map(row).join('');
    }
  },

  buildLoadout(onPick) {
    const types = { p9: 'Tabanca', hammer: 'Ağır tabanca', viper: 'Hafif makineli', breacher: 'Pompalı', ranger: 'Taarruz tüfeği', longbow: 'Keskin nişancı' };
    const bar = (l, v) => `<div class="stat">${l}<i><u style="width:${Math.round(Math.max(0.06, Math.min(1, v)) * 100)}%"></u></i></div>`;
    let key = 1;
    this.buyKeys = {};
    const card = id => {
      const w = WEAPONS[id], k = key++; this.buyKeys[k] = id;
      const dmg = w.dmg.body * (w.pellets || 1);
      return `<button class="lo-card" data-id="${id}"><span class="k">${k}</span><span class="on-tag">SEÇİLİ</span><b>${w.name}</b><span class="ty">${types[id] || ''} · ${w.mag} mermi</span>` +
        bar('Hasar', dmg / 160) + bar('Atış hızı', w.rate / 12.5) + bar('İsabet', 1 - w.spread / 0.09 + (w.ads?.scope ? 0.5 : 0)) + bar('Hareket', (w.speed - 0.8) / 0.25) + '</button>';
    };
    $('loPrimary').innerHTML = ['ranger', 'viper', 'breacher', 'longbow'].map(card).join('');
    $('loSecondary').innerHTML = ['p9', 'hammer'].map(card).join('');
    $('buyMenu').querySelectorAll('.lo-card').forEach(b => b.addEventListener('click', () => onPick(b.dataset.id)));
  },

  updateLoadout(me, secLeft, note) {
    setText('buyTime', secLeft != null ? `Hazırlık: ${Math.ceil(secLeft)} sn` : '');
    setText('loNote', note || '');
    $('buyMenu').querySelectorAll('.lo-card').forEach(b => {
      const id = b.dataset.id;
      setClass(b, 'on', me.loadPrimary === id || me.loadSecondary === id);
    });
  },
};

export function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ------------------------------------------------ Radar
export class Radar {
  constructor(canvas, MAP) {
    this.map = MAP;
    this.c = canvas; this.g = canvas.getContext('2d');
    const b = MAP.bounds;
    this.scale = Math.min(canvas.width / (b.maxX - b.minX + 4), canvas.height / (b.maxZ - b.minZ + 4));
    this.bg = document.createElement('canvas'); this.bg.width = canvas.width; this.bg.height = canvas.height;
    const g = this.bg.getContext('2d');
    g.fillStyle = 'rgba(70,74,80,.55)';
    g.fillRect(this.px(b.minX), this.py(b.minZ), (b.maxX - b.minX) * this.scale, (b.maxZ - b.minZ) * this.scale);
    for (const bx of MAP.solids) {
      if (bx.mat === 'floor' || bx.mat === 'outer') continue;
      if (bx.min[1] > 2.5) continue;
      const tall = bx.max[1] > 2;
      g.fillStyle = tall ? 'rgba(18,20,24,.95)' : 'rgba(40,44,50,.9)';
      g.fillRect(this.px(bx.min[0]), this.py(bx.min[2]), (bx.max[0] - bx.min[0]) * this.scale, (bx.max[2] - bx.min[2]) * this.scale);
    }
    for (const t of ['A', 'B']) {
      const s = MAP.spawns[t][2];
      g.fillStyle = t === 'A' ? 'rgba(240,145,58,.25)' : 'rgba(74,160,255,.25)';
      g.beginPath(); g.arc(this.px(s[0]), this.py(s[2]), 16, 0, Math.PI * 2); g.fill();
    }
  }
  px(x) { return this.c.width / 2 + x * this.scale; }
  py(z) { return this.c.height / 2 + z * this.scale; }

  // flip: B takımı için 180° döndür (kendi doğuşun altta)
  draw(me, others, flip, opts = {}) {
    const g = this.g, W = this.c.width, H = this.c.height;
    g.clearRect(0, 0, W, H);
    g.save();
    if (flip) { g.translate(W, H); g.rotate(Math.PI); }
    g.drawImage(this.bg, 0, 0);
    if (opts.sites) {
      g.font = 'bold 14px Segoe UI'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const s of this.map.sites) {
        g.strokeStyle = 'rgba(255,200,40,.6)'; g.lineWidth = 1;
        g.strokeRect(this.px(s.min[0]), this.py(s.min[2]), (s.max[0] - s.min[0]) * this.scale, (s.max[2] - s.min[2]) * this.scale);
        g.save(); g.translate(this.px(s.center[0]), this.py(s.center[2])); if (flip) g.rotate(Math.PI);
        g.fillStyle = 'rgba(255,200,40,.9)'; g.fillText(s.id, 0, 0); g.restore();
      }
    }
    if (opts.spike) {
      g.fillStyle = opts.spike.planted && Date.now() % 600 < 300 ? '#ff3020' : '#ffcc33';
      g.fillRect(this.px(opts.spike.x) - 4, this.py(opts.spike.z) - 4, 8, 8);
    }
    for (const o of others) {
      g.fillStyle = o.enemy ? '#ff3b30' : (TEAMS[o.team]?.css || '#ff6a5a');
      g.globalAlpha = o.alive ? 1 : 0.35;
      g.beginPath(); g.arc(this.px(o.x), this.py(o.z), o.alive ? 3.5 : 2.5, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    if (me) {
      g.translate(this.px(me.x), this.py(me.z));
      g.rotate(-me.yaw);
      g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2); g.lineTo(-5, 5); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.12)';
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 40, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6); g.closePath(); g.fill();
    }
    g.restore();
  }
}
