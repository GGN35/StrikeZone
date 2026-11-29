// StrikeZone sunucusu - bağımlılıksız Node.js (HTTP + WebSocket + oyun mantığı)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';
import { Room, serverFlags } from './server/room.js';
import { sanitize, MODES } from './shared/modes.js';
import { VERSION } from './shared/version.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

// ---------------------------------------------------------------- Sunucu ayarları (konsol komutlarıyla değişir)
const CONF_FILE = path.join(ROOT, 'server-config.json');
const DEFAULTS = { defPreset: 'mid', lockNames: false, lockTeams: false, allowBots: true };
const conf = { saveconf: false, ...DEFAULTS, bans: [], names: {} };
try {
  const saved = JSON.parse(fs.readFileSync(CONF_FILE, 'utf8'));
  if (saved && saved.saveconf) Object.assign(conf, saved);
} catch {}
if (conf.allowBots === undefined) conf.allowBots = true;
queueMicrotask(() => { serverFlags.lockTeams = !!conf.lockTeams; serverFlags.allowBots = conf.allowBots !== false; });
function saveConf() {
  try {
    fs.writeFileSync(CONF_FILE, JSON.stringify(conf.saveconf ? conf : { saveconf: false }, null, 2));
  } catch (e) { console.log('  ! Ayarlar kaydedilemedi: ' + e.message); }
}
const ipOf = req => String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
const isBanned = ip => conf.bans.some(b => b.ip === ip);
const BANNED_PAGE = '<!DOCTYPE html><meta charset="utf-8"><title>StrikeZone</title><body style="background:#0d1117;color:#eee;font-family:Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center"><h1 style="color:#ff6a5a">Erişim engellendi</h1><p>Bu sunucuya girişin yönetici tarafından engellendi.</p></div>';

// ---------------------------------------------------------------- HTTP
const server = http.createServer((req, res) => {
  if (isBanned(ipOf(req))) { res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(BANNED_PAGE); }
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/') url = '/index.html';
  const base = url.startsWith('/shared/') ? ROOT : path.join(ROOT, 'public');
  const file = path.normalize(path.join(base, url));
  if (!file.startsWith(base)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------------------------------------------------------------- WebSocket (RFC 6455, yalnız gereken kısım)
class Conn {
  constructor(socket) {
    this.socket = socket; this.buf = Buffer.alloc(0); this.frag = []; this.open = true;
    this.onmessage = null; this.onclose = null;
    socket.on('data', d => { this.buf = Buffer.concat([this.buf, d]); if (this.buf.length > 1 << 20) return this.close(); this.parse(); });
    socket.on('close', () => this.closed());
    socket.on('error', () => this.closed());
  }
  parse() {
    for (;;) {
      const buf = this.buf;
      if (buf.length < 2) return;
      const fin = buf[0] & 0x80, op = buf[0] & 0x0f, masked = buf[1] & 0x80;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const mOff = off; if (masked) off += 4;
      if (buf.length < off + len) return;
      const payload = Buffer.from(buf.subarray(off, off + len));
      if (masked) for (let i = 0; i < len; i++) payload[i] ^= buf[mOff + (i & 3)];
      this.buf = buf.subarray(off + len);
      if (op === 8) return this.close();
      if (op === 9) { this.raw(0x8a, payload); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 0) {
        this.frag.push(payload);
        if (fin) { const msg = Buffer.concat(this.frag).toString('utf8'); this.frag = []; if (this.onmessage) this.onmessage(msg); }
      }
    }
  }
  raw(b0, p) {
    if (!this.open) return;
    let h;
    if (p.length < 126) h = Buffer.from([b0, p.length]);
    else if (p.length < 65536) { h = Buffer.alloc(4); h[0] = b0; h[1] = 126; h.writeUInt16BE(p.length, 2); }
    else { h = Buffer.alloc(10); h[0] = b0; h[1] = 127; h.writeBigUInt64BE(BigInt(p.length), 2); }
    this.socket.write(Buffer.concat([h, p]));
  }
  send(obj) { this.raw(0x81, Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj))); }
  close() { if (this.open) { try { this.raw(0x88, Buffer.alloc(0)); this.socket.end(); } catch {} } this.closed(); }
  closed() { if (!this.open) return; this.open = false; if (this.onclose) this.onclose(); }
}

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') return socket.destroy();
  const ip = ipOf(req);
  if (isBanned(ip)) return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  onConnect(new Conn(socket), ip);
});

// ---------------------------------------------------------------- Lobi ve odalar
const t0 = performance.now();
const now = () => performance.now() - t0;
const TICK = 20;
const rooms = new Map();
const clients = new Set();
let nextRoom = 1;

function lobbyList() {
  return [...rooms.values()].filter(r => !r.priv).map(r => r.info());
}
// isim kilidi kaydı: { n: isim, once: henüz tek isim değiştirme hakkı duruyor mu }
function nameEntry(ip) {
  const e = conf.names[ip];
  if (typeof e === 'string') return (conf.names[ip] = { n: e, once: false }); // eski kayıt biçimi
  return e;
}
function sendLobby(c) {
  const e = conf.lockNames ? nameEntry(c.ip) : null;
  c.conn.send({ type: 'lobby', rooms: lobbyList(), version: VERSION, defPreset: conf.defPreset, lockNames: conf.lockNames, canRename: !!(e && e.once), yourName: c.name, allowBots: conf.allowBots });
}
function broadcastLobby() { for (const c of clients) if (!c.room) sendLobby(c); }

function leaveRoom(c) {
  const r = c.room;
  if (!r) return;
  r.removePlayer(c.p);
  c.room = null; c.p = null;
  if (!r.humans().length) rooms.delete(r.id);
  broadcastLobby();
}

function onConnect(conn, ip) {
  const c = { conn, ip, name: 'Oyuncu', char: 'm', room: null, p: null };
  clients.add(c);
  conn.onmessage = raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    switch (m.type) {
      case 'hello':
        c.name = String(m.name || 'Oyuncu').replace(/[<>]/g, '').trim().slice(0, 16) || 'Oyuncu';
        // isim kilidi: her IP ilk ismiyle kalır; kilit açıkken ilk kez gelen bir kez değiştirebilir
        if (conf.lockNames) {
          const e = nameEntry(ip);
          if (!e) { conf.names[ip] = { n: c.name, once: true }; if (conf.saveconf) saveConf(); }
          else if (c.name !== e.n) {
            if (e.once) { e.n = c.name; e.once = false; if (conf.saveconf) saveConf(); }
            else c.name = e.n;
          }
        }
        c.char = m.char === 'f' ? 'f' : 'm';
        sendLobby(c); return;
      case 'list': sendLobby(c); return;
      case 'ping': conn.send({ type: 'pong', c: m.c, t: now() }); return;
      case 'create': {
        if (c.room) return;
        const lan = !m.private;
        if (!lan && !conf.allowBots) return conn.send({ type: 'joinfail', why: 'Sunucu botlarla oynamayı kapattı' });
        const settings = sanitize(MODES[m.mode] ? m.mode : 'spike', m.settings, lan);
        if (!conf.allowBots) settings.bots = 0; // bot eklenmez
        const name = String(m.name || `${c.name} odası`).replace(/[<>]/g, '').trim().slice(0, 28) || `${c.name} odası`;
        const room = new Room({ id: nextRoom++, name, settings, priv: !lan, now });
        rooms.set(room.id, room);
        c.room = room; room.addHuman(c);
        broadcastLobby();
        return;
      }
      case 'joinRoom': {
        if (c.room) return;
        const room = rooms.get(Number(m.id));
        if (!room || room.priv) return conn.send({ type: 'joinfail', why: 'Oda bulunamadı' });
        if (room.humans().length >= room.s.maxPlayers) return conn.send({ type: 'joinfail', why: 'Oda dolu' });
        c.room = room; room.addHuman(c);
        broadcastLobby();
        return;
      }
      case 'leaveRoom': leaveRoom(c); sendLobby(c); return;
    }
    if (c.room && c.p) c.room.onMessage(c.p, m);
  };
  conn.onclose = () => { clients.delete(c); leaveRoom(c); };
}

let lastTick = now();
setInterval(() => {
  const t = now(), dt = Math.min(0.1, (t - lastTick) / 1000); lastTick = t;
  for (const r of rooms.values()) {
    try { r.tick(dt); } catch (e) { console.error('Oda hatası:', e); }
  }
}, 1000 / TICK);
setInterval(broadcastLobby, 3000);

// ---------------------------------------------------------------- Başlat
function banner() {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) ips.push(n.address);
  console.log('\n  ███ StrikeZone v' + VERSION + ' sunucusu çalışıyor ███\n');
  console.log(`  Bu bilgisayar : http://localhost:${PORT}`);
  for (const ip of ips) console.log(`  Yerel ağ      : http://${ip}:${PORT}`);
  console.log('\n  Arkadaşların aynı ağdan yukarıdaki "Yerel ağ" adresini tarayıcıya yazsın.');
  console.log("  Kapatmak için 'stop' yaz ya da Ctrl+C.\n");
}
server.listen(PORT, '0.0.0.0', banner);
server.on('error', e => { console.error('Sunucu hatası:', e.message); process.exit(1); });

// ---------------------------------------------------------------- Konsol komutları (sunucu çalışırken yazılır)
const PRESETS = { low: 'low', med: 'mid', mid: 'mid', hi: 'high', high: 'high' };
const PRESET_TR = { low: 'düşük', mid: 'orta', high: 'yüksek' };
const HELP = [
  ['help, ?', 'Komut listesi'],
  ['list', 'Bağlı oyuncular'],
  ['defpreset [low|med|hi]', 'Varsayılan grafik ayarı'],
  ['ban <isim>', 'Oyuncuyu yasaklar'],
  ['unban <isim|ip>', 'Yasağı kaldırır'],
  ['unban-all', 'Tüm yasakları kaldırır'],
  ['banlist', 'Yasaklananlar'],
  ['locknames [on|off]', 'İsim değiştirme kilidi'],
  ['lockteams [on|off]', 'Takım değiştirme kilidi'],
  ['allowbots [on|off]', 'Botlara izin (off: bot maçları kapanır)'],
  ['stat', 'Sunucu ayarlarının durumu'],
  ['defaults', 'Ayarları varsayılana döndürür'],
  ['saveconf [on|off]', 'Ayarları kaydetme'],
  ['clear, cls', 'Konsolu temizler'],
  ['stop', 'Sunucuyu kapatır'],
];
// komut çıktıları turuncu, hatalar kırmızı
const ORANGE = '\x1b[38;5;208m', RED = '\x1b[91m', RESET = '\x1b[0m';
const say = s => console.log(ORANGE + '  ' + s + RESET);
const err = s => console.log(RED + '  ' + s + RESET);
function status() {
  say(`Grafik varsayılanı: ${PRESET_TR[conf.defPreset]}`); say(`İsim kilidi: ${conf.lockNames ? 'açık' : 'kapalı'}`); say(`Takım kilidi: ${conf.lockTeams ? 'açık' : 'kapalı'}`); say(`Botlar: ${conf.allowBots ? 'açık' : 'kapalı'}`);
  say(`Kaydetme: ${conf.saveconf ? 'açık' : 'kapalı'}`); say(`Yasaklı IP: ${conf.bans.length}`);
}
// Botlu maçları bitir: oyuncular ana menüye döner
function closeBotRooms() {
  let n = 0;
  for (const r of [...rooms.values()]) {
    if (!r.bots().length) continue;
    n++;
    for (const c of [...clients]) if (c.room === r) { c.conn.send({ type: 'kicked', why: 'Sunucu botları kapattı, maç bitirildi.' }); leaveRoom(c); }
    rooms.delete(r.id);
  }
  return n;
}
function changed() {
  serverFlags.lockTeams = !!conf.lockTeams; serverFlags.allowBots = conf.allowBots !== false;
  for (const r of rooms.values()) r.broadcast({ type: 'prefs', lockTeams: serverFlags.lockTeams }); // oyundakiler de bilsin
  if (conf.saveconf) saveConf(); broadcastLobby();
}
const onOff = v => (v === 'on' ? true : v === 'off' ? false : null);

function command(line) {
  const [cmdRaw, ...args] = line.trim().split(/\s+/);
  const cmd = (cmdRaw || '').toLowerCase(), arg = args.join(' ');
  if (!cmd) return;
  switch (cmd) {
    case '?': case 'help':
      say('Komutlar:'); for (const [c, d] of HELP) say(`  ${c.padEnd(22)} ${d}`); break;
    case 'stat': status(); break;
    case 'list': {
      if (!clients.size) { say('Bağlı oyuncu yok.'); break; }
      for (const c of clients) say(`  ${c.name.padEnd(17)} ${String(c.ip).padEnd(16)} ${c.room ? c.room.name : '(menüde)'}`);
      break;
    }
    case 'defpreset': {
      const p = PRESETS[(args[0] || '').toLowerCase()];
      if (!args[0]) { say(`defpreset = ${({ low: 'low', mid: 'med', high: 'hi' })[conf.defPreset]} (${PRESET_TR[conf.defPreset]})`); break; }
      if (!p) { err('Kullanım: defpreset low|med|hi'); break; }
      conf.defPreset = p; say(`Varsayılan grafik ayarı: ${PRESET_TR[p]} (kendi ayarını seçmemiş oyunculara uygulanır)`); changed(); break;
    }
    case 'ban': {
      if (!arg) { err('Kullanım: ban <kullanıcı adı>'); break; }
      const hits = [...clients].filter(c => c.name.toLowerCase() === arg.toLowerCase());
      if (!hits.length) { err(`"${arg}" adlı bağlı oyuncu bulunamadı (list ile bakabilirsin).`); break; }
      for (const c of hits) {
        if (!isBanned(c.ip)) conf.bans.push({ ip: c.ip, name: c.name });
        if (c.ip === '127.0.0.1' || c.ip === '::1') say('Uyarı: bu IP sunucunun kendisi (localhost); bu bilgisayardan da oyun açılmayacak.');
        say(`Yasaklandı: ${c.name} (${c.ip})`);
        try { c.conn.send({ type: 'banned' }); } catch {}
        c.conn.close();
      }
      changed(); break;
    }
    case 'unban': {
      if (!arg) { err('Kullanım: unban <isim|ip>'); break; }
      const before = conf.bans.length;
      conf.bans = conf.bans.filter(b => b.ip !== arg && b.name.toLowerCase() !== arg.toLowerCase());
      if (before === conf.bans.length) { err(`"${arg}" yasak listesinde yok.`); break; }
      say(`Yasak kaldırıldı: ${arg}`); changed(); break;
    }
    case 'unban-all': {
      const n = conf.bans.length; conf.bans = [];
      say(n ? `${n} yasak kaldırıldı.` : 'Yasaklı IP zaten yok.'); changed(); break;
    }
    case 'clear': case 'cls':
      process.stdout.write('\x1b[2J\x1b[3J\x1b[H'); banner(); break;
    case 'stop':
      say('Sunucu kapatılıyor...');
      if (conf.saveconf) saveConf();
      for (const c of clients) { try { c.conn.close(); } catch {} }
      server.close(); setTimeout(() => process.exit(0), 200); return;
    case 'banlist': case 'bans':
      if (!conf.bans.length) say('Yasaklı IP yok.'); else for (const b of conf.bans) say(`  ${b.ip.padEnd(16)} ${b.name}`);
      break;
    case 'locknames': {
      const v = onOff((args[0] || '').toLowerCase());
      if (!args[0]) { say(`locknames = ${conf.lockNames ? 'on (isim değiştirme kapalı)' : 'off (isim değiştirilebilir)'}`); break; }
      if (v == null) { err('Kullanım: locknames on|off'); break; }
      conf.lockNames = v;
      if (v) for (const c of clients) if (!nameEntry(c.ip)) conf.names[c.ip] = { n: c.name, once: false }; // şu an bağlı olanlar mevcut isimde kalır
      say(v ? 'İsim değiştirme kapatıldı: bağlı olanlar şu anki ismiyle kalır, ilk kez gelenler bir kez değiştirebilir.' : 'İsim değiştirme açıldı.');
      changed(); break;
    }
    case 'lockteams': {
      const v = onOff((args[0] || '').toLowerCase());
      if (!args[0]) { say(`lockteams = ${conf.lockTeams ? 'on (takım değiştirme kapalı)' : 'off (takım değiştirilebilir)'}`); break; }
      if (v == null) { err('Kullanım: lockteams on|off'); break; }
      conf.lockTeams = v;
      say(v ? 'Takım değiştirme kapatıldı: herkes şu anki takımında kalır.' : 'Takım değiştirme açıldı.');
      changed(); break;
    }
    case 'allowbots': {
      const v = onOff((args[0] || '').toLowerCase());
      if (!args[0]) { say(`allowbots = ${conf.allowBots ? 'on (botlara izin var)' : 'off (botlar kapalı)'}`); break; }
      if (v == null) { err('Kullanım: allowbots on|off'); break; }
      conf.allowBots = v;
      if (v) say('Botlara izin verildi.');
      else say(`Botlar kapatıldı. ${closeBotRooms()} maç bitirildi.`);
      changed(); break;
    }
    case 'defaults':
      Object.assign(conf, DEFAULTS); conf.names = {};
      say('Sunucu ayarları varsayılana döndü (yasaklar korunur; kaldırmak için unban / unban-all).'); changed(); break;
    case 'saveconf': {
      const v = onOff((args[0] || '').toLowerCase());
      if (!args[0]) { say(`saveconf = ${conf.saveconf ? 'on (ayarlar kaydediliyor)' : 'off (ayarlar kaydedilmiyor)'}`); break; }
      if (v == null) { err('Kullanım: saveconf on|off'); break; }
      conf.saveconf = v; saveConf();
      say(v ? 'Ayarlar kaydedilecek (server-config.json); sunucu yeniden açılınca geri yüklenir.' : 'Ayarlar artık kaydedilmeyecek; sunucu yeniden açılınca varsayılanlarla başlar.');
      break;
    }
    default: err(`Bilinmeyen komut: ${cmd} — komut listesi için help veya ? yaz.`);
  }
}

if (process.stdin.isTTY || process.env.SZ_CONSOLE) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });
  rl.on('line', line => { if (line.trim().toLowerCase() === 'stop') { command(line); rl.pause(); return; } try { command(line); } catch (e) { err('Komut hatası: ' + e.message); } rl.prompt(); });
  rl.on('close', () => process.exit(0));
  setTimeout(() => { say("Komut listesi için 'help' ya da '?' yaz."); rl.prompt(); }, 300);
}
