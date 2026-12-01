// Oda: bir maçın tüm durumu (Spike / Kaos), oyuncular ve botlar
import { getMap, siteAt } from '../shared/map.js';
import { WEAPONS, WEAPON_IDS, TEAMS, GEAR, HOTBAR, falloffMult, applyArmor } from '../shared/weapons.js';
import { raycastMap, rayPlayer, normalize, PLAYER, blockedAt, smokeShape, spikeReachable, groundBelow } from '../shared/physics.js';
import { describe } from '../shared/modes.js';
import { Nav } from './nav.js';
import { randomSites } from './sites.js';
import { BotBrain, updateBot, botLoadout, BOT_NAMES } from './bots.js';

const navCache = new Map();
function navFor(map) { if (!navCache.has(map.id)) navCache.set(map.id, new Nav(map)); return navCache.get(map.id); }
const r2 = v => Math.round(v * 100) / 100;
let nextPid = 1, nextNade = 1;
const PROTECT_MS = 2000;
const PICK_R = 1.8; // yerdeki Spike'ı F ile alma menzili
const nullConn = { send() {} };
const WARMUP_START = 3, END_TIME = 6, OVER_TIME = 10, WARMUP_RESPAWN = 2.5;

// sunucu konsolundan değişen ayarlar (server.js yazar)
// lockTeams: false | 'inmatch' (yalnız bekleme etabında değiştirilebilir) | true
export const serverFlags = { lockTeams: false, allowBots: true };

export class Room {
  constructor({ id, name, settings, priv, now }) {
    this.id = id; this.name = name; this.s = settings; this.priv = priv; this.now = now;
    this.map = getMap(settings.map);
    this.players = new Map(); this.nav = navFor(this.map); this.nades = []; this.smokes = [];
    // rastgele alanlar: maç başında A ve B yeniden seçilir (harita nesnesinin kopyası; ortak harita değişmez)
    this.baseMap = this.map;
    if (settings.mode === 'spike' && settings.randomSites) this.map = { ...this.map, sites: randomSites(this.baseMap, this.nav) };
    // gece/gündüz: rastgele ise oda kurulurken seçilir (istemciler ayarlardan okur)
    settings.night = !this.map.theme.indoor && (settings.dayNight === 'night' || (settings.dayNight === 'random' && Math.random() < 0.5)); // otopark: hep aynı
    this.phase = 'warmup'; this.phaseEnd = 0; this.round = 0; this.half = 0;
    this.score = { A: 0, B: 0 }; this.lossStreak = { A: 0, B: 0 };
    this.winner = null; this.countdown = 0;
    this.spike = null; this.atkSite = 'A';
    this.botNames = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    this.targetTotal = settings.bots + 1;
    this.hostId = null; // odayı kuran (ayrılırsa sıradaki oyuncuya geçer)
    if (this.dm && !settings.hostStart) this.startDM();
  }
  get knife() { return !!this.s.knifeOnly; } // bıçak maçı: yalnız bıçak
  // maçın başlaması için gereken en az oyuncu: Kaos herkes tek => 2 oyuncu, takımlı modlar => her takımda 1
  canStart() { return this.ffa ? this.list.length >= 2 : this.bothTeams(); }
  teamsLocked() { const l = serverFlags.lockTeams; return l === true || (l === 'inmatch' && this.phase !== 'warmup'); }
  get dm() { return this.s.mode === 'dm'; }
  get ffa() { return this.dm && this.s.teams === 'ffa'; }
  get atk() { return this.half ? 'B' : 'A'; }
  get def() { return this.half ? 'A' : 'B'; }
  get list() { return [...this.players.values()]; }
  humans() { return this.list.filter(p => !p.isBot); }
  bots() { return this.list.filter(p => p.isBot); }
  info() {
    return { id: this.id, name: this.name, mode: this.s.mode, desc: describe(this.s), humans: this.humans().length,
      bots: this.bots().length, max: this.s.maxPlayers, phase: this.phase, map: this.s.map };
  }

  // ------------------------------------------------ oyuncular
  newPlayer(conn, name, isBot, char) {
    return {
      id: nextPid++, conn: conn || nullConn, name, isBot, team: null, char: char === 'f' ? 'f' : 'm',
      x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: false, hist: [],
      hp: this.maxHp(), armor: 0, alive: false,
      primary: null, secondary: 'p9', cur: 'ranger', ammo: {}, nextFire: 0, reloadUntil: 0, reloadW: null,
      kills: 0, deaths: 0, respawnAt: 0, action: null, defuseSaved: 0, protectUntil: 0, cdNade: 0, cdHeal: 0, cdSmoke: 0,
      loadPrimary: 'ranger', loadSecondary: 'p9',
    };
  }

  smallerTeam() {
    const a = this.list.filter(p => p.team === 'A').length, b = this.list.filter(p => p.team === 'B').length;
    return a <= b ? 'A' : 'B';
  }

  // odada aynı adda biri varsa numaralandır: Ali, Ali1, Ali2 ...
  uniqueName(name) {
    const taken = new Set(this.list.map(p => p.name.toLocaleLowerCase('tr')));
    if (!taken.has(name.toLocaleLowerCase('tr'))) return name;
    for (let i = 1; ; i++) if (!taken.has((name + i).toLocaleLowerCase('tr'))) return name + i;
  }
  addHuman(client) {
    const p = this.newPlayer(client.conn, this.uniqueName(client.name), false, client.char);
    // insan bir botun yerini alır (toplam sabit kalır)
    if (this.bots().length && this.players.size >= this.targetTotal) this.removeBot(this.ffa ? null : this.biggerTeam());
    p.team = this.ffa ? 'F' : this.smallerTeam();
    this.players.set(p.id, p);
    client.p = p;
    if (!this.hostId || !this.players.has(this.hostId)) this.hostId = p.id;
    // Spike'ta maç sürerken katılan izleyici olur; bekleme etabı (ya da yeni maç) gelince doğar
    p.spectator = !this.dm && this.phase !== 'warmup';
    this.resetLoadout(p);
    p.conn.send({ type: 'welcome', id: p.id, t: this.now(), team: p.team, map: this.map.name, room: { id: this.id, name: this.name, settings: this.s, sites: this.map.sites, priv: !!this.priv }, lockTeams: serverFlags.lockTeams });
    this.fillBots();
    if (this.dm || this.phase === 'warmup') { if (this.phase !== 'over') this.spawn(p); else this.sendMe(p, true); }
    else this.sendMe(p, true);
    this.broadcast({ type: 'msg', text: `${p.name} katıldı`, small: true }, p);
    this.sendRoster(); this.sendRound(); this.sendSpike();
    return p;
  }

  biggerTeam() {
    const a = this.list.filter(p => p.team === 'A').length, b = this.list.filter(p => p.team === 'B').length;
    return a >= b ? 'A' : 'B';
  }

  addBot() {
    const name = this.botNames.length ? this.botNames.pop() : 'Bot' + nextPid;
    const p = this.newPlayer(null, name, true, Math.random() < 0.5 ? 'f' : 'm');
    p.team = this.ffa ? 'F' : this.smallerTeam();
    p.brain = new BotBrain(p, this.s.botLevel);
    this.players.set(p.id, p);
    this.resetLoadout(p);
    if (this.dm || this.phase === 'warmup') this.spawn(p);
    return p;
  }

  removeBot(team) {
    const bots = this.bots().filter(b => !team || b.team === team);
    const b = bots.find(x => !x.alive) || bots[0];
    if (b) this.removePlayer(b, true);
  }

  fillBots() {
    const humans = this.humans().length;
    // sunucu botları kapattıysa ya da odada Botlar kartı işaretsizse bot eklenmez
    let want = serverFlags.allowBots === false || this.s.botsOn === false ? 0 : Math.max(0, this.targetTotal - humans);
    want = Math.min(want, this.s.maxPlayers - humans);
    let guard = 20;
    while (this.bots().length < want && guard--) this.addBot();
    while (this.bots().length > want && guard--) this.removeBot(this.ffa ? null : this.biggerTeam());
  }

  removePlayer(p, quiet) {
    if (!this.players.has(p.id)) return;
    if (this.spike && this.spike.carrier === p.id) this.dropSpike(p);
    this.players.delete(p.id);
    if (p.isBot) this.botNames.push(p.name);
    this.broadcast({ type: 'leave', id: p.id });
    if (!quiet) { this.broadcast({ type: 'msg', text: `${p.name} ayrıldı`, small: true }); this.fillBots(); }
    if (p.id === this.hostId) {
      const next = this.humans()[0];
      this.hostId = next ? next.id : null;
      if (next && this.s.hostStart) this.broadcast({ type: 'msg', text: `${next.name} artık oda yöneticisi (host)`, small: true });
    }
    this.sendRoster(); this.checkElimination(); this.sendRound();
  }

  broadcast(obj, except) {
    const s = JSON.stringify(obj);
    for (const p of this.players.values()) if (p !== except && !p.isBot) p.conn.send(s);
  }

  canHurt(a, b) {
    if (a === b) return false;
    if (this.ffa) return true;
    if (a.team !== b.team) return true;
    return !this.dm && this.s.friendlyFire;
  }
  enemies(a, b) { return this.ffa ? a !== b : a.team !== b.team; }

  // ------------------------------------------------ silah/ekipman
  giveAmmo(p, id) { const w = WEAPONS[id]; if (w && !w.melee) p.ammo[id] = [w.mag, w.reserve]; }
  owns(p, id) { return this.knife ? id === 'knife' : !!WEAPONS[id]; }
  // Herkes tüm silahlarla doğar (envanter barı). Botların tercih ettiği silah primary/secondary.
  resetLoadout(p) {
    p.ammo = {}; p.reloadUntil = 0; p.armor = 50;
    for (const id of HOTBAR) this.giveAmmo(p, id);
    p.primary = p.loadPrimary; p.secondary = p.loadSecondary;
    if (p.isBot || !WEAPONS[p.cur]) p.cur = p.primary || p.secondary || 'ranger';
    if (this.knife) p.cur = 'knife';
  }

  spawnPoint(p, idx) {
    if (this.dm) {
      const foes = this.list.filter(q => q.alive && this.enemies(p, q));
      const scored = this.map.dmSpawns.map(sp => {
        let d = 1e9; for (const q of foes) d = Math.min(d, Math.hypot(q.x - sp[0], q.z - sp[2]));
        return { sp, d: d + Math.random() * 6 };
      }).sort((a, b) => b.d - a.d);
      const sp = scored[Math.floor(Math.random() * Math.min(4, scored.length))].sp;
      return { sp, yaw: Math.atan2(sp[0], sp[2]) };
    }
    const role = this.phase === 'warmup' ? (p.team === 'A' ? 'atk' : 'def') : (p.team === this.atk ? 'atk' : 'def');
    const list = this.map.spawns[role];
    return { sp: list[(idx ?? Math.floor(Math.random() * list.length)) % list.length], yaw: role === 'atk' ? 0 : Math.PI };
  }

  spawn(p, idx) {
    const { sp, yaw } = this.spawnPoint(p, idx);
    p.x = sp[0]; p.y = sp[1]; p.z = sp[2]; p.yaw = yaw; p.pitch = 0; p.crouch = false;
    p.hp = this.maxHp(); p.alive = true; p.hist = []; p.reloadUntil = 0; p.nextFire = 0; p.action = null; p.stT = this.now();
    p.protectUntil = this.now() + PROTECT_MS;
    if (p.brain) p.brain.reset(p);
    p.conn.send({ type: 'spawn', x: p.x, y: p.y, z: p.z, yaw: p.yaw });
    this.sendMe(p, true);
  }

  sendMe(p, full) {
    if (p.isBot) return;
    const m = { type: 'me', hp: p.hp, armor: p.armor, alive: p.alive, team: p.team, cur: p.cur, cdNade: p.cdNade, cdHeal: p.cdHeal, cdSmoke: p.cdSmoke, protectUntil: p.protectUntil, spectator: !!p.spectator };
    if (full) m.ammo = p.ammo;
    p.conn.send(m);
  }

  sendRoster() {
    const list = this.list.map(p => ({ id: p.id, name: p.name, team: p.team, k: p.kills, d: p.deaths, alive: p.alive, bot: p.isBot, char: p.char }));
    this.broadcast({ type: 'roster', list });
  }

  sendRound() {
    const alive = t => this.list.filter(p => p.team === t && p.alive).length;
    this.broadcast({
      type: 'round', mode: this.s.mode, ffa: this.ffa, phase: this.phase, end: this.phaseEnd, round: this.round,
      score: this.score, countdown: this.countdown, winner: this.winner, aliveA: alive('A'), aliveB: alive('B'),
      atk: this.atk, half: this.half, killLimit: this.s.killLimit || 0, winRounds: this.s.winRounds,
      hostStart: !!this.s.hostStart, host: this.hostId, canStart: this.canStart(),
    });
  }

  sendSpike() {
    const sp = this.spike;
    this.broadcast({ type: 'spike', s: sp ? { state: sp.state, carrier: sp.carrier, pos: sp.pos, site: sp.site, explodeAt: sp.explodeAt, n: sp.n, fy: sp.state === 'dropped' ? sp.fy : undefined } : null });
  }

  setPhase(ph, dur) { this.phase = ph; this.phaseEnd = dur ? this.now() + dur * 1000 : 0; }
  bothTeams() { return this.list.some(p => p.team === 'A') && this.list.some(p => p.team === 'B'); }
  aliveCount(t) { return this.list.filter(p => p.team === t && p.alive).length; }

  // ------------------------------------------------ KAOS
  startDM() {
    this.score = { A: 0, B: 0 }; this.winner = null;
    this.setPhase('live', this.s.timeLimit ? this.s.timeLimit * 60 : 0);
    for (const p of this.list) { p.kills = 0; p.deaths = 0; this.resetLoadout(p); this.spawn(p); }
    this.broadcast({ type: 'msg', text: 'KAOS', sub: this.ffa ? 'Herkes tek — gördüğünü vur' : 'Takımlı ölüm maçı', big: true, go: true });
    this.sendRound(); this.sendRoster();
  }

  endDM(reason) {
    let text;
    if (this.ffa) {
      const best = this.list.slice().sort((a, b) => b.kills - a.kills)[0];
      this.winner = best ? best.id : null;
      text = best ? `${best.name} KAZANDI!` : 'MAÇ BİTTİ';
    } else {
      this.winner = this.score.A > this.score.B ? 'A' : this.score.B > this.score.A ? 'B' : null;
      text = this.winner ? `${TEAMS[this.winner].name} KAZANDI!` : 'BERABERE';
    }
    this.setPhase('over', OVER_TIME);
    this.broadcast({ type: 'msg', text, sub: reason, big: true, team: this.ffa ? null : this.winner });
    this.sendRound();
  }

  // ------------------------------------------------ SPIKE
  startMatch() {
    this.score = { A: 0, B: 0 }; this.round = 0; this.half = 0; this.lossStreak = { A: 0, B: 0 }; this.winner = null;
    for (const p of this.list) { p.kills = 0; p.deaths = 0; p.alive = false; p.spectator = false; this.resetLoadout(p); }
    this.broadcast({ type: 'msg', text: 'MAÇ BAŞLIYOR', sub: `${this.s.winRounds} raunt alan kazanır`, big: true });
    this.startRound();
  }

  // rastgele alanları yeniden seç ve herkese bildir
  rerollSites() {
    this.map = { ...this.map, sites: randomSites(this.baseMap, this.nav) };
    this.broadcast({ type: 'sites', sites: this.map.sites });
  }

  startRound() {
    this.round++; this.winner = null;
    // rastgele alanlar: her maçın ilk rauntunda (ilk maç hariç: ısınmada seçilmişti) ya da ayara göre her rauntta yeniden seçilir
    if (this.s.randomSites) {
      if (this.sitesUsed && (this.round === 1 || this.s.siteSwap === 'round')) this.rerollSites();
      this.sitesUsed = true;
    }
    const half = this.s.sideSwap && this.round >= this.s.winRounds && this.s.winRounds > 1 ? 1 : 0;
    if (half !== this.half) {
      this.half = half;
      for (const p of this.list) p.alive = false;
      this.broadcast({ type: 'msg', text: 'TARAF DEĞİŞİMİ', sub: `${TEAMS[this.atk].name} artık saldırıda`, big: true });
    }
    this.setPhase('live', this.s.roundTime);
    this.spike = null; this.nades = []; this.smokes = [];
    this.broadcast({ type: 'smokeclear' });
    for (const p of this.list) { p.cdNade = 0; p.cdHeal = 0; p.cdSmoke = 0; }
    const idx = { A: 0, B: 0 };
    for (const p of this.list) {
      if (!p.team || p.spectator) continue; // izleyiciler bu maçta doğmaz
      if (p.isBot) botLoadout(p);
      this.resetLoadout(p);
      this.spawn(p, idx[p.team]++);
    }
    // Spike'ı rastgele bir saldırgana ver (önce insanlar)
    const atks = this.list.filter(p => p.team === this.atk && p.alive);
    const humansAtk = atks.filter(p => !p.isBot);
    const pool = humansAtk.length && Math.random() < 0.6 ? humansAtk : atks;
    const carrier = pool[Math.floor(Math.random() * pool.length)];
    if (carrier) this.spike = { state: 'carried', carrier: carrier.id, pos: null, site: null, explodeAt: 0, plantedBy: null, n: (this.spikeSeq = (this.spikeSeq || 0) + 1) };
    this.atkSite = Math.random() < 0.5 ? 'A' : 'B';
    this.broadcast({ type: 'msg', text: `RAUNT ${this.round}`, sub: `${TEAMS[this.atk].name} saldırıda — BAŞLA!`, big: true, go: true });
    this.sendRound(); this.sendRoster(); this.sendSpike();
  }

  endRound(winner, reason) {
    if (this.phase !== 'live' && this.phase !== 'buy') return;
    this.winner = winner;
    for (const p of this.list) if (p.action) this.cancelAction(p);
    if (winner) this.score[winner]++;
    const over = winner && this.score[winner] >= this.s.winRounds;
    const text = winner ? `${TEAMS[winner].name} RAUNDU KAZANDI` : 'BERABERE';
    this.broadcast({ type: 'msg', text: over ? `${TEAMS[winner].name} MAÇI KAZANDI!` : text, sub: reason, big: true, team: winner });
    this.setPhase(over ? 'over' : 'end', over ? OVER_TIME : END_TIME);
    this.sendRound();
  }

  checkElimination() {
    if (this.dm || (this.phase !== 'live' && this.phase !== 'buy')) return;
    const a = this.aliveCount(this.atk), d = this.aliveCount(this.def);
    const planted = this.spike && this.spike.state === 'planted';
    if (d === 0 && (a > 0 || planted)) this.endRound(this.atk, 'Tüm savunma elendi');
    else if (a === 0 && !planted) this.endRound(this.def, d === 0 ? 'Herkes elendi' : 'Tüm saldırı elendi');
  }

  toWarmup() {
    this.setPhase('warmup', 0); this.countdown = 0; this.round = 0; this.half = 0; this.score = { A: 0, B: 0 }; this.spike = null; this.winner = null;
    for (const p of this.list) { p.spectator = false; if (p.action) this.cancelAction(p); if (!p.alive) p.respawnAt = this.now() + 500; this.sendMe(p); }
    if (this.s.hostStart) this.broadcast({ type: 'msg', text: 'BEKLEME', sub: 'Oda yöneticisi Başlat\'a basınca maç başlar' });
    else this.broadcast({ type: 'msg', text: 'ISINMA', sub: 'Her takımda en az 1 oyuncu olunca maç başlar' });
    this.sendRound(); this.sendSpike(); this.sendRoster();
  }

  // host Başlat'a bastı: bekleme etabında (ya da maç sonunda) yeterli oyuncu varsa geri sayım başlar
  requestStart(p) {
    if (!this.s.hostStart || p.id !== this.hostId) return;
    if (this.phase !== 'warmup' && this.phase !== 'over') return;
    if (this.countdown) return;
    if (!this.canStart()) return p.conn.send({ type: 'msg', text: this.ffa ? 'En az 2 oyuncu gerekli' : 'Her takımda en az 1 oyuncu gerekli', small: true });
    if (this.phase === 'over') { this.setPhase('warmup', 0); this.winner = null; }
    this.countdown = this.now() + WARMUP_START * 1000;
    this.broadcast({ type: 'msg', text: `Maç ${WARMUP_START} sn içinde başlıyor` });
    this.sendRound();
  }

  pickSpike(p) {
    const sp = this.spike;
    sp.state = 'carried'; sp.carrier = p.id; sp.pos = null;
    p.conn.send({ type: 'msg', text: 'Spike\'ı aldın', small: true });
    this.sendSpike();
  }

  dropSpike(p) {
    const sp = this.spike;
    if (!sp || sp.state !== 'carried' || sp.carrier !== p.id) return;
    sp.state = 'dropped'; sp.carrier = null; sp.fy = r2(p.y + 0.9);
    sp.pos = [r2(p.x), r2(groundBelow(this.map.solids, p.x, p.y + 0.9, p.z)), r2(p.z)];
    this.sendSpike();
  }

  // E basılı: kurma veya imha
  startUse(p) {
    if (!p.alive || p.action || this.dm || this.phase !== 'live') return;
    const sp = this.spike;
    if (!sp) return;
    if (p.team === this.atk && sp.state === 'dropped' && Math.hypot(p.x - sp.pos[0], p.z - sp.pos[2]) < PICK_R && spikeReachable(this.map.solids, p.x, p.y, p.z, sp.pos)) {
      this.pickSpike(p); return;
    }
    if (p.team === this.atk && sp.state === 'carried' && sp.carrier === p.id) {
      const site = siteAt(this.map, p.x, p.z);
      if (!site) return p.conn.send({ type: 'actfail', why: 'Spike alanında değilsin (A / B)' });
      p.action = { kind: 'plant', start: this.now(), dur: this.s.plantTime * 1000, x: p.x, z: p.z, site: site.id };
    } else if (p.team === this.def && sp.state === 'planted') {
      if (Math.hypot(p.x - sp.pos[0], p.z - sp.pos[2]) > 1.6 || !spikeReachable(this.map.solids, p.x, p.y, p.z, sp.pos)) return p.conn.send({ type: 'actfail', why: 'Spike\'a yaklaş' });
      const dur = this.s.defuseTime * 1000;
      p.action = { kind: 'defuse', start: this.now() - (sp.halfSaved || 0), dur, x: p.x, z: p.z };
    } else return;
    p.conn.send({ type: 'action', kind: p.action.kind, start: p.action.start, dur: p.action.dur });
  }

  cancelAction(p) {
    if (!p.action) return;
    if (p.action.kind === 'defuse' && this.spike) {
      const done = this.now() - p.action.start;
      if (done >= p.action.dur / 2) this.spike.halfSaved = Math.max(this.spike.halfSaved || 0, p.action.dur / 2);
    }
    p.action = null;
    p.conn.send({ type: 'actend' });
  }

  updateActions(t) {
    for (const p of this.list) {
      const a = p.action;
      if (!a) continue;
      if (!p.alive || this.phase !== 'live' || Math.hypot(p.x - a.x, p.z - a.z) > 0.35) { this.cancelAction(p); continue; }
      if (t - a.start < a.dur) continue;
      p.action = null; p.conn.send({ type: 'actend', done: true });
      const sp = this.spike;
      if (a.kind === 'plant' && sp && sp.state === 'carried' && sp.carrier === p.id) {
        sp.state = 'planted'; sp.carrier = null; sp.pos = [r2(p.x), r2(p.y), r2(p.z)]; sp.site = a.site;
        sp.explodeAt = t + this.s.spikeTime * 1000; sp.plantedBy = p.id; sp.halfSaved = 0;
        this.phaseEnd = sp.explodeAt;
        this.broadcast({ type: 'msg', text: `SPIKE KURULDU — ${a.site}`, sub: `${this.s.spikeTime} sn içinde patlayacak`, big: true, team: this.atk });
        this.sendSpike(); this.sendRound();
        this.checkElimination();
      } else if (a.kind === 'defuse' && sp && sp.state === 'planted') {
        sp.state = 'defused';
        this.sendSpike();
        this.endRound(this.def, `${p.name} Spike'ı imha etti`);
      }
    }
  }

  explode() {
    const sp = this.spike; sp.state = 'exploded';
    this.broadcast({ type: 'boom', pos: sp.pos });
    for (const p of this.list) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - sp.pos[0], p.y - sp.pos[1], p.z - sp.pos[2]);
      if (d < 8) this.kill(p, null, 'spike', false);
      else if (d < 16) { p.hp -= Math.round(100 * (16 - d) / 8); if (p.hp <= 0) this.kill(p, null, 'spike', false); else this.sendMe(p); }
    }
    this.sendSpike();
    this.endRound(this.atk, 'Spike patladı');
  }

  // ------------------------------------------------ Hasar
  hurt(victim, attacker, dmg, wId, zone) {
    if (!victim.alive) return;
    if (this.phase === 'warmup') return; // bekleme etabında kimse hasar almaz
    const t = this.now();
    if (victim.protectUntil > t) return;
    const pen = WEAPONS[wId] ? WEAPONS[wId].pen : 0.75;
    const res = applyArmor(dmg, victim.armor, pen);
    victim.armor -= res.armor; victim.hp -= res.hp;
    attacker.conn.send({ type: 'hit', d: res.hp, hs: zone === 'head', n: zone === 'head' ? this._hsCount || 1 : 0, k: victim.hp <= 0, v: victim.id, x: r2(victim.x), y: r2(victim.y), z: r2(victim.z), c: victim.crouch ? 1 : 0 });
    victim.conn.send({ type: 'hurt', d: res.hp, x: attacker.x, z: attacker.z, by: attacker.id });
    if (victim.brain) victim.brain.onHurt(attacker, t);
    if (victim.hp <= 0) this.kill(victim, attacker, wId, zone === 'head');
    else this.sendMe(victim);
  }

  kill(victim, attacker, wId, head) {
    victim.hp = 0; victim.alive = false; victim.deaths++; victim.reloadUntil = 0;
    if (victim.action) this.cancelAction(victim);
    if (this.spike && this.spike.carrier === victim.id) this.dropSpike(victim);
    if (attacker && attacker !== victim) {
      const team = !this.ffa && attacker.team === victim.team;
      attacker.kills += team ? -1 : 1;
      if (this.dm && !this.ffa && !team) this.score[attacker.team]++;
      this.sendMe(attacker);
    }
    this.sendMe(victim);
    this.broadcast({ type: 'kill', k: attacker ? attacker.id : 0, v: victim.id, w: wId, hs: head });
    if (this.dm) victim.respawnAt = this.now() + this.s.respawnTime * 1000;
    else if (this.phase === 'warmup') victim.respawnAt = this.now() + WARMUP_RESPAWN * 1000;
    this.sendRoster();
    if (this.dm && this.phase === 'live' && this.s.killLimit) {
      const top = this.ffa ? Math.max(...this.list.map(p => p.kills)) : Math.max(this.score.A, this.score.B);
      if (top >= this.s.killLimit) this.endDM('Öldürme limitine ulaşıldı');
    }
    this.checkElimination();
    this.sendRound();
  }

  posAt(p, t) {
    const h = p.hist;
    if (!h.length) return p;
    if (t >= h[h.length - 1].t) return h[h.length - 1];
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1], b = h[i];
      if (t >= a.t) {
        const k = (t - a.t) / Math.max(1, b.t - a.t);
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, crouch: k < 0.5 ? a.crouch : b.crouch };
      }
    }
    return h[0];
  }

  shoot(p, m) {
    if (!p.alive || this.phase === 'buy' || p.action) return false;
    const w = WEAPONS[m.w];
    if (!w || !this.owns(p, m.w)) return false;
    const t = this.now();
    if (p.cur !== m.w) p.cur = m.w;
    if (t < p.nextFire - 40) return false;
    if (p.reloadUntil && t < p.reloadUntil) return false;
    if (!w.melee) { const a = p.ammo[w.id]; if (!a || a[0] <= 0) return false; a[0]--; }
    p.nextFire = Math.max(t, p.nextFire) + 1000 / w.rate;
    p.protectUntil = 0;

    const eyeY = p.y + (p.crouch ? PLAYER.crouchEye : PLAYER.eye);
    let o = Array.isArray(m.o) && m.o.length === 3 ? m.o.map(Number) : [p.x, eyeY, p.z];
    if (!o.every(Number.isFinite) || Math.hypot(o[0] - p.x, o[1] - eyeY, o[2] - p.z) > 1.5) o = [p.x, eyeY, p.z];
    const rewind = Math.min(t, Math.max(t - 350, Number(m.t) || t));
    const dirs = (Array.isArray(m.d) ? m.d : []).slice(0, w.pellets || 1).map(d => normalize((Array.isArray(d) ? d : [0, 0, -1]).map(Number)));
    const range = w.melee ? w.range : 250;
    const dmgBy = new Map(), ends = [];
    const targets = this.list.filter(q => q.alive && this.canHurt(p, q)).map(q => ({ q, pos: this.posAt(q, rewind) }));
    for (const d of dirs) {
      if (!d.every(Number.isFinite)) continue;
      const wall = raycastMap(o, d, range, this.map.solids);
      const maxT = wall ? wall.t : range;
      let best = null;
      for (const tg of targets) {
        const h = rayPlayer(o, d, tg.pos.x, tg.pos.y, tg.pos.z, tg.pos.crouch, maxT);
        if (h && (!best || h.t < best.t)) best = { ...h, q: tg.q };
      }
      if (best) {
        const cur = dmgBy.get(best.q) || { dmg: 0, zone: best.zone };
        cur.dmg += w.dmg[best.zone] * falloffMult(w, best.t);
        if (best.zone === 'head') { cur.zone = 'head'; cur.hs = (cur.hs || 0) + 1; }
        dmgBy.set(best.q, cur);
        ends.push([r2(o[0] + d[0] * best.t), r2(o[1] + d[1] * best.t), r2(o[2] + d[2] * best.t), 1]);
      } else if (wall) ends.push([r2(o[0] + d[0] * wall.t), r2(o[1] + d[1] * wall.t), r2(o[2] + d[2] * wall.t), 0]);
    }
    this.broadcast({ type: 'shot', id: p.id, w: w.id, o: o.map(r2), e: ends }, p);
    for (const q of this.list) if (q.brain && q !== p && q.alive) q.brain.onSound(p, t, this);
    for (const [q, v] of dmgBy) { this._hsCount = v.hs || 0; this.hurt(q, p, v.dmg, w.id, v.zone); }
    this._hsCount = 0;
    return true;
  }

  reload(p) {
    const w = WEAPONS[p.cur];
    if (!p.alive || !w || w.melee || p.reloadUntil) return;
    const a = p.ammo[w.id];
    if (!a || a[0] >= w.mag || a[1] <= 0) return;
    p.reloadUntil = this.now() + w.reload * 1000; p.reloadW = w.id;
  }

  finishReload(p) {
    const w = WEAPONS[p.reloadW], a = p.ammo[p.reloadW];
    p.reloadUntil = 0;
    if (!w || !a || p.cur !== p.reloadW) return;
    const need = Math.min(w.mag - a[0], a[1]); a[0] += need; a[1] -= need;
  }

  // ------------------------------------------------ Bomba ve sağlık kiti
  throwNade(p, m, kind = 'frag') {
    const t = this.now();
    if (this.knife && kind === 'frag') return; // bıçak maçında bomba kilitli
    const G = kind === 'smoke' ? GEAR.smoke : GEAR.nade, cdKey = kind === 'smoke' ? 'cdSmoke' : 'cdNade';
    if (!p.alive || this.phase === 'buy' || p.action || t < p[cdKey]) return;
    p[cdKey] = t + G.cd * 1000; p.protectUntil = 0;
    const eyeY = p.y + (p.crouch ? PLAYER.crouchEye : PLAYER.eye);
    let d = Array.isArray(m && m.d) ? normalize(m.d.map(Number)) : null;
    if (!d || !d.every(Number.isFinite)) d = [-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch)];
    const sp = G.speed;
    const n = { id: nextNade++, owner: p, kind, x: p.x + d[0] * 0.4, y: eyeY - 0.1 + d[1] * 0.4, z: p.z + d[2] * 0.4,
      vx: d[0] * sp, vy: d[1] * sp + 2.2, vz: d[2] * sp, explodeAt: t + G.fuse * 1000 };
    // atış noktası duvarın içindeyse oyuncunun gözünden başlat
    if (blockedAt(this.map.solids, n.x, n.y - 0.05, n.z, 0.1)) { n.x = p.x; n.y = eyeY - 0.1; n.z = p.z; }
    this.nades.push(n);
    this.broadcast({ type: 'throw', id: p.id });
    this.sendMe(p);
  }

  maxHp() { return this.s.maxHp || 100; } // oda ayarı: Maksimum sağlık (50..500)

  useHeal(p) {
    const t = this.now();
    const max = this.maxHp();
    if (!p.alive || t < p.cdHeal || p.hp >= max) return;
    p.cdHeal = t + GEAR.heal.cd * 1000;
    p.hp = Math.min(max, p.hp + Math.round(GEAR.heal.amount * max / 100)); // kit, maksimum sağlığın yarısını doldurur
    this.broadcast({ type: 'heal', id: p.id });
    this.sendMe(p);
  }

  tickNades(dt, t) {
    for (let i = this.nades.length - 1; i >= 0; i--) {
      const n = this.nades[i];
      for (let k = 0; k < 2; k++) {
        const h = dt / 2;
        n.vy -= PLAYER.gravity * h;
        const sx = n.vx * h, sy = n.vy * h, sz = n.vz * h, len = Math.hypot(sx, sy, sz);
        if (len < 1e-5) continue;
        const dir = [sx / len, sy / len, sz / len];
        const hit = raycastMap([n.x, n.y, n.z], dir, len + 0.07, this.map.solids);
        if (hit) {
          const tt = Math.max(0, hit.t - 0.07);
          n.x += dir[0] * tt; n.y += dir[1] * tt; n.z += dir[2] * tt;
          const dot = n.vx * hit.n[0] + n.vy * hit.n[1] + n.vz * hit.n[2];
          n.vx = (n.vx - 2 * dot * hit.n[0]) * 0.45; n.vy = (n.vy - 2 * dot * hit.n[1]) * 0.45; n.vz = (n.vz - 2 * dot * hit.n[2]) * 0.45;
          if (hit.n[1] > 0.7 && Math.abs(n.vy) < 1.2) { n.vy = 0; n.vx *= 0.7; n.vz *= 0.7; }
        } else { n.x += sx; n.y += sy; n.z += sz; }
      }
      if (n.y < -2) n.y = 0.1;
      if (t >= n.explodeAt) { this.nades.splice(i, 1); if (n.kind === 'smoke') this.popSmoke(n, t); else this.explodeNade(n); }
    }
  }

  popSmoke(n, t) {
    const S = GEAR.smoke;
    const s = { id: n.id, x: n.x, y: n.y + S.radius * 0.45, z: n.z, r: S.radius, until: t + S.dur * 1000 };
    s.reach = smokeShape(s.x, s.y, s.z, s.r, this.map.solids);
    this.smokes.push(s);
    this.broadcast({ type: 'smoke', id: s.id, pos: [r2(n.x), r2(n.y), r2(n.z)], r: S.radius, dur: S.dur, until: Math.round(s.until) });
  }

  explodeNade(n) {
    const o = [n.x, n.y + 0.15, n.z], R = GEAR.nade.radius;
    this.broadcast({ type: 'nboom', pos: o.map(r2) });
    for (const q of this.list) {
      if (!q.alive) continue;
      const self = q === n.owner;
      if (!self && !this.canHurt(n.owner, q)) continue;
      const c = [q.x, q.y + 1.0, q.z];
      const d = Math.hypot(c[0] - o[0], c[1] - o[1], c[2] - o[2]);
      if (d > R) continue;
      const dir = [(c[0] - o[0]) / d, (c[1] - o[1]) / d, (c[2] - o[2]) / d];
      if (d > 0.3 && raycastMap(o, dir, d, this.map.solids)) continue;
      const dmg = GEAR.nade.damage * Math.pow(1 - d / R, 0.8) * (self ? 0.5 : 1);
      if (dmg >= 1) this.hurt(q, n.owner, dmg, 'grenade', 'body');
    }
  }

  setTeam(p, team) {
    if (this.ffa || (team !== 'A' && team !== 'B') || p.team === team) return;
    if (this.teamsLocked()) return p.conn.send({ type: 'msg', text: serverFlags.lockTeams === 'inmatch' ? 'Takımlar maç sırasında kilitli' : 'Takım değiştirme sunucu tarafından kilitlendi', small: true });
    const wasAlive = p.alive;
    if (this.spike && this.spike.carrier === p.id) this.dropSpike(p);
    p.team = team; p.alive = false; p.action = null; this.resetLoadout(p);
    if (this.dm) p.respawnAt = this.now() + 300;
    else if (this.phase === 'warmup') p.respawnAt = this.now() + 300;
    this.sendMe(p);
    if (wasAlive) this.broadcast({ type: 'kill', k: 0, v: p.id, w: 'team', hs: false });
    this.broadcast({ type: 'msg', text: `${p.name} → ${TEAMS[team].name}`, small: true });
    // botları dengele
    const a = this.list.filter(q => q.team === 'A').length, b = this.list.filter(q => q.team === 'B').length;
    if (Math.abs(a - b) > 1) { const big = a > b ? 'A' : 'B'; const bot = this.bots().find(x => x.team === big); if (bot) { bot.team = big === 'A' ? 'B' : 'A'; bot.alive = false; this.resetLoadout(bot); if (this.dm) bot.respawnAt = this.now() + 500; } }
    this.sendRoster(); this.checkElimination(); this.sendRound();
  }

  onMessage(p, m) {
    switch (m.type) {
      case 'st': {
        if (!p.alive) return;
        const x = +m.x, y = +m.y, z = +m.z;
        if (![x, y, z].every(Number.isFinite)) return;
        p.x = x; p.y = y; p.z = z; p.yaw = +m.yaw || 0; p.pitch = +m.pitch || 0; p.crouch = !!m.c;
        // konumun istemcideki zamanı (sunucu saatiyle): diğer istemciler bu zamana göre yumuşak oynatır
        const now = this.now(), mt = Number(m.t);
        p.stT = Math.max(p.stT || 0, Number.isFinite(mt) ? Math.min(now, Math.max(now - 1000, mt)) : now);
        if (m.w && this.owns(p, m.w) && p.cur !== m.w) { p.cur = m.w; p.reloadUntil = 0; }
        break;
      }
      case 'shoot': this.shoot(p, m); break;
      case 'reload': this.reload(p); break;
      case 'throw': this.throwNade(p, m, m.kind === 'smoke' ? 'smoke' : 'frag'); break;
      case 'heal': this.useHeal(p); break;
      case 'team': this.setTeam(p, m.team); break;
      case 'start': this.requestStart(p); break;
      case 'tell': { // /tell: yalnız hedef oyuncu ve gönderen görür
        const to = this.players.get(Number(m.to));
        const text = String(m.text || '').replace(/[<>]/g, '').slice(0, 120).trim();
        if (!text) return;
        if (!to || to.isBot) return p.conn.send({ type: 'chatsys', text: 'Oyuncu bulunamadı (botlara özel mesaj gönderilemez)' });
        if (to === p) return p.conn.send({ type: 'chatsys', text: 'Kendine özel mesaj gönderemezsin' });
        to.conn.send({ type: 'tell', from: p.name, fromId: p.id, team: p.team, text });
        p.conn.send({ type: 'tell', to: to.name, toId: to.id, team: to.team, text });
        break;
      }
      case 'makehost': { // /makehost: yalnız host, odadaki bir oyuncuya devreder
        if (p.id !== this.hostId) return p.conn.send({ type: 'chatsys', text: 'Bu komutu yalnız oda yöneticisi (host) kullanabilir' });
        const to = this.players.get(Number(m.to));
        if (!to || to.isBot) return p.conn.send({ type: 'chatsys', text: 'Oyuncu bulunamadı (host bir bota devredilemez)' });
        if (to === p) return p.conn.send({ type: 'chatsys', text: 'Zaten oda yöneticisi sensin' });
        this.hostId = to.id;
        this.broadcast({ type: 'msg', text: `${to.name} artık oda yöneticisi (host)`, small: true });
        this.sendRound();
        break;
      }
      case 'use': if (m.on) this.startUse(p); else this.cancelAction(p); break;
      case 'dropspike':
        if (this.s.spikeDrop && p.alive && !p.action && this.spike && this.spike.state === 'carried' && this.spike.carrier === p.id) {
          this.dropSpike(p); p.conn.send({ type: 'msg', text: 'Spike\'ı bıraktın', small: true });
        }
        break;
      case 'chat': {
        const text = String(m.text || '').replace(/[<>]/g, '').slice(0, 120).trim();
        if (text) this.broadcast({ type: 'chat', id: p.id, name: p.name, team: p.team, text });
        break;
      }
    }
  }

  // ------------------------------------------------ Döngü (20 Hz)
  tick(dt) {
    const t = this.now();
    for (const p of this.list) {
      if (p.reloadUntil && t >= p.reloadUntil) this.finishReload(p);
      if (p.brain) { updateBot(this, p, dt, t); p.stT = t; }
      // geçmiş (isabet geri sarma) konumun gerçek zamanıyla tutulur
      if (p.alive) {
        const ht = p.stT || t, last = p.hist[p.hist.length - 1];
        if (!last || ht > last.t) { p.hist.push({ t: ht, x: p.x, y: p.y, z: p.z, crouch: p.crouch }); if (p.hist.length > 30) p.hist.shift(); }
      }
      if (!p.alive && p.team && p.respawnAt && t >= p.respawnAt && (this.phase === 'warmup' || (this.dm && this.phase === 'live'))) {
        p.respawnAt = 0;
        this.resetLoadout(p); this.spawn(p); this.sendRoster();
      }
    }
    // Spike: yerdeki spike'ı alma
    const sp = this.spike;
    if (sp && sp.state === 'dropped') {
      // botlar üstüne yürüyünce alır; oyuncular F ile alır (startUse)
      for (const p of this.list) if (p.isBot && p.alive && p.team === this.atk && Math.hypot(p.x - sp.pos[0], p.z - sp.pos[2]) < 1.2 && spikeReachable(this.map.solids, p.x, p.y, p.z, sp.pos)) { this.pickSpike(p); break; }
    }
    this.updateActions(t);
    if (this.nades.length) this.tickNades(dt, t);
    if (this.smokes.length) this.smokes = this.smokes.filter(s => s.until > t);

    if (this.s.hostStart && this.phase === 'warmup') {
      // host başlatmalı oda: geri sayım yalnız Başlat'tan sonra; oyuncu sayısı düşerse iptal
      if (this.countdown && !this.canStart()) { this.countdown = 0; this.sendRound(); }
      else if (this.countdown && t >= this.countdown) { this.countdown = 0; if (this.dm) this.startDM(); else this.startMatch(); }
    } else if (this.dm) {
      if (this.phase === 'live' && this.phaseEnd && t >= this.phaseEnd) this.endDM('Süre doldu');
      else if (this.phase === 'over' && t >= this.phaseEnd) { if (this.s.hostStart) this.toWarmup(); else this.startDM(); }
    } else if (this.phase === 'warmup') {
      if (this.bothTeams()) {
        if (!this.countdown) { this.countdown = t + WARMUP_START * 1000; this.sendRound(); this.broadcast({ type: 'msg', text: `Maç ${WARMUP_START} sn içinde başlıyor` }); }
        else if (t >= this.countdown) { this.countdown = 0; this.startMatch(); }
      } else if (this.countdown) { this.countdown = 0; this.sendRound(); }
    } else if (!this.bothTeams()) {
      this.toWarmup();
    } else if (sp && sp.state === 'planted' && t >= sp.explodeAt && this.phase === 'live') {
      this.explode();
    } else if (this.phaseEnd && t >= this.phaseEnd) {
      if (this.phase === 'buy') { this.setPhase('live', this.s.roundTime); this.broadcast({ type: 'msg', text: 'BAŞLA!', go: true }); this.sendRound(); }
      else if (this.phase === 'live') this.endRound(this.def, 'Süre doldu — Spike kurulamadı');
      else if (this.phase === 'end') this.startRound();
      else if (this.phase === 'over') { if (this.s.hostStart) this.toWarmup(); else this.startMatch(); }
    }

    const list = [];
    for (const p of this.list) {
      if (!p.team) continue;
      list.push([p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.pitch), p.crouch ? 1 : 0, WEAPON_IDS.indexOf(p.cur), p.alive ? 1 : 0, p.team === 'A' ? 0 : p.team === 'B' ? 1 : 2, p.action ? 1 : 0, p.protectUntil > t ? 1 : 0, Math.round(p.stT || t)]);
    }
    this.broadcast({ type: 's', t: r2(t), p: list, n: this.nades.map(n => [n.id, r2(n.x), r2(n.y), r2(n.z), Math.round(n.explodeAt), n.kind === 'smoke' ? 1 : 0]) });
  }
}
