// StrikeZone istemcisi - menüler, ağ, girdi, hareket, silahlar, modlar
import * as THREE from 'three';
import { getMap, siteAt } from '/shared/map.js';
import { WEAPONS, WEAPON_IDS, TEAMS, KILL_NAMES, HOTBAR, GEAR, spreadFor } from '/shared/weapons.js';
const dynCross = () => !roomInfo || roomInfo.settings.dynCross !== false;
import { makeIcons } from './icons.js';
import { VERSION } from '/shared/version.js';
import { PLAYER, moveAndCollide, blockedAt, raycastMap, rayPlayer, dirFromAngles, smokeBlocks, spikeReachable } from '/shared/physics.js';
import { MODES, fieldsFor, fmtValue, sanitize, defaults } from '/shared/modes.js';
import { buildWorld, pregenTextures } from './world.js';
import { Character, setCharQuality } from './characters.js';
import { setGunQuality } from './guns.js';
import { Preview } from './preview.js';
import { ViewModel } from './viewmodel.js';
import { Effects } from './effects.js';
import { Audio } from './audio.js';
import { SpikeView, addSiteMarkers } from './spike.js';
import { hud, Radar, esc } from './hud.js';
import { RoomEnvironment } from '/lib/addons/RoomEnvironment.js';

const $ = id => document.getElementById(id);

// ------------------------------------------------ Ayarlar
const settings = Object.assign({ sens: 1, fov: 100, vol: 0.8, gfx: 'mid', res: 'auto', name: '', char: 'm' }, JSON.parse(localStorage.getItem('sz_settings') || '{}'));
const saveSettings = () => localStorage.setItem('sz_settings', JSON.stringify(settings));
if (settings.audioV !== 2) { settings.vol = 0.8; settings.audioV = 2; saveSettings(); } // ses seviyesini bir kez standarda çek

// Grafik kalitesi: low | mid | high (varsayılan orta)
if (!['low', 'mid', 'high'].includes(settings.gfx)) { settings.gfx = 'mid'; saveSettings(); }
let QUALITY = settings.gfx;
const QLABEL = { low: 'düşük', mid: 'orta', high: 'yüksek' };
setCharQuality(QUALITY); setGunQuality(QUALITY);

// ------------------------------------------------ Durum
const me = {
  id: 0, name: '', team: null, alive: false, hp: 100, armor: 0, cdNade: 0, cdHeal: 0, cdSmoke: 0, protectUntil: 0,
  cur: 'ranger', last: 'p9', ammo: {},
  pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, onGround: true,
  yaw: 0, pitch: 0, crouch: false, eyeK: 1, deathT: 0, action: null,
};
const wst = { nextFire: 0, reloadStart: 0, reloadEnd: 0, reloadW: null, drawEnd: 0, bloom: 0, shots: 0, lastShot: 0, recoilP: 0, recoilY: 0, needRelease: false, adsK: 0, boltUntil: 0 };
let round = { mode: 'spike', phase: 'warmup', end: 0, round: 0, score: { A: 0, B: 0 }, aliveA: 0, aliveB: 0, countdown: 0, atk: 'A' };
let roomInfo = null, spike = null;
let roster = [];
const remotes = new Map();
const keys = new Set();
let mouseDown = false, rmbDown = false, locked = false, ui = null; // ui: null | 'buy' | 'team' | 'chat' | 'pause'
let mouseDX = 0, mouseDY = 0;
let killStreak = 0, lastKillT = 0;
const spec = { yaw: 0, pitch: 0.32, dist: 4.2, pos: new THREE.Vector3(), focus: new THREE.Vector3(), lastMouse: -1e9, target: null, init: false };
let joined = false, specIdx = 0, lastSend = 0, stepT = 0, wasGround = true, fallV = 0, useHeld = false;
let MAP = getMap('carsi');
const isDM = () => round.mode === 'dm';
const isFFA = () => !!(roomInfo && roomInfo.settings.mode === 'dm' && roomInfo.settings.teams === 'ffa');
const isEnemy = r => isFFA() || r.team !== me.team;

// ------------------------------------------------ Three.js
let renderer, scene, camera, vm, fx, radar, spikeView;
const audio = new Audio();
audio.setVolume(settings.vol);
let pixelScale = 1, maxScale = 1, minScale = 0.6, pendingScale = 0;

function init3D() {
  if (renderer) return;
  const canvas = $('game');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: QUALITY !== 'low', powerPreference: 'high-performance' });
  maxScale = QUALITY === 'high' ? Math.min(window.devicePixelRatio, 1.5) : QUALITY === 'mid' ? Math.min(window.devicePixelRatio, 1) : 1;
  minScale = QUALITY === 'low' ? 0.6 : 0.7;
  pixelScale = settings.res === 'auto' ? maxScale : maxScale * +settings.res;
  renderer.setPixelRatio(pixelScale);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 600);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  vm = new ViewModel(innerWidth / innerHeight); vm.setChar(settings.char);
  if (QUALITY !== 'low') { // yansıma haritası yalnızca orta/yüksekte (düşükte malzemeler zaten basit)
    const pm = new THREE.PMREMGenerator(renderer);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env; scene.environmentIntensity = 0.35;
    vm.scene.environment = env; vm.scene.environmentIntensity = 0.7;
  }
  fx = new Effects(scene, QUALITY);
  spikeView = new SpikeView(scene, audio);
  hud.buildHotbar(makeIcons(HOTBAR));
  addEventListener('resize', onResize);
  onResize();
  requestAnimationFrame(loop);
}

function onResize() {
  if (!renderer) return;
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = vm.camera.aspect = innerWidth / innerHeight;
  updateFov();
  vm.camera.updateProjectionMatrix();
}

function vfovFromH(hdeg, aspect) { return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(hdeg) / 2) / aspect)); }
function curZoom() { const w = curW(); return w.ads ? 1 + (w.ads.zoom - 1) * wst.adsK : 1; }
function scoped() { const w = curW(); return !!(w.ads && w.ads.scope && wst.adsK > 0.95); }
function updateFov() {
  const v = vfovFromH(settings.fov, Math.max(camera.aspect, 1.0)) / curZoom();
  if (Math.abs(camera.fov - v) > 0.01) { camera.fov = v; camera.updateProjectionMatrix(); }
}

// ------------------------------------------------ Ağ
let ws = null, timeOffset = 0, bestRtt = 1e9;
const serverNow = () => performance.now() + timeOffset;
const send = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onopen = () => { sendHello(); ping(); $('status').textContent = kickedMsg; kickedMsg = ''; };
  ws.onmessage = e => { try { onMessage(JSON.parse(e.data)); } catch (err) { console.error(err); } };
  ws.onclose = () => {
    joined = false;
    $('status').textContent = 'Sunucu bağlantısı koptu. Sunucunun açık olduğundan emin olup sayfayı yenile (F5).';
    showPanel('pMain'); showMenu(true);
  };
}
function ping() { send({ type: 'ping', c: performance.now() }); }
// Sunucunun varsayılan grafik ayarı (kendi seçmediysen) ve isim kilidi
function applyServerPrefs(m) {
  if (m.defPreset && !settings.gfxChosen && settings.gfx !== m.defPreset && !joined) {
    settings.gfx = m.defPreset; saveSettings();
    $('gfx').value = m.defPreset;
    if (!renderer) { QUALITY = m.defPreset; setCharQuality(QUALITY); setGunQuality(QUALITY); }
    else location.reload();
  }
  const ni = $('nameInput');
  ni.disabled = !!m.lockNames && !m.canRename;
  ni.title = m.lockNames ? (m.canRename ? 'İsim kilidi açık: ismini yalnızca bir kez değiştirebilirsin' : 'Sunucu isim değiştirmeyi kilitledi') : '';
  if (m.lockNames && m.yourName && ni.value !== m.yourName) { ni.value = m.yourName; settings.name = m.yourName; saveSettings(); }
  if (m.yourName) confirmedName = m.yourName;
  // kilit açıkken hakkını kullanan için buton gizlenir; kilit kapanınca geri gelir
  $('nameOk').classList.toggle('hidden', !!m.lockNames && !m.canRename);
  // sunucu botları kapattıysa: "Botlarla oyna" devre dışı, oda kurarken bot ayarları gizli
  allowBots = m.allowBots !== false;
  $('btnBots').disabled = !allowBots;
  $('btnBots').title = allowBots ? '' : 'Sunucu botları kapattı';
  if (!allowBots && $('pSetup') && !$('pSetup').classList.contains('hidden') && !setup.lan) showPanel('pMain');
  nameBtnState();
}
// ad onay butonu: textbox'taki ad ayarlı adla aynıysa gri, farklıysa yeşil
let confirmedName = null;
function nameBtnState() {
  const v = $('nameInput').value.trim();
  $('nameOk').classList.toggle('dirty', !!v && v !== confirmedName);
}
function confirmName() {
  if (!$('nameOk').classList.contains('dirty') || $('nameInput').disabled) return;
  sendHello();
}
function maxHp() { return (roomInfo && roomInfo.settings && roomInfo.settings.maxHp) || 100; }
function canDropSpike() {
  return !isDM() && roomInfo && roomInfo.settings.spikeDrop && me.alive && !me.action && spike && spike.state === 'carried' && spike.carrier === me.id;
}
function sendHello() { send({ type: 'hello', name: playerName(), char: settings.char }); }
setInterval(ping, 2000);

const nameOf = id => (roster.find(p => p.id === id) || {}).name || '?';
const playerOf = id => roster.find(p => p.id === id);

function onMessage(m) {
  switch (m.type) {
    case 'lobby':
      applyServerPrefs(m);
      for (const r of m.rooms) if (r.map) pregenTextures(getMap(r.map), QUALITY);
      renderRooms(m.rooms);
      if (m.version !== VERSION) $('status').innerHTML = `<b style="color:#ff6a5a">Sunucu eski sürümde çalışıyor (${m.version || 'eski'} ≠ ${VERSION}).</b><br>start.bat penceresini kapatıp yeniden aç, sonra sayfayı yenile.`;
      break;
    case 'prefs': if ('lockTeams' in m) setLockTeams(!!m.lockTeams); break;
    case 'joinfail': $('status').textContent = m.why; break;
    case 'kicked': joined = false; sessionStorage.setItem('sz_kicked', m.why || ''); location.reload(); break;
    case 'banned': joined = false; document.body.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100vh;color:#ff6a5a;font:600 24px Segoe UI">Bu sunucuya girişin engellendi.</div>'; break;
    case 'welcome': {
      me.id = m.id; me.team = m.team; joined = true;
      setLockTeams(!!m.lockTeams);
      $('status').textContent = '';
      roomInfo = m.room;
      timeOffset = m.t - performance.now();
      vm.setTeam(m.team);
      MAP = getMap(roomInfo.settings.map);
      if (roomInfo.sites) MAP = { ...MAP, sites: roomInfo.sites }; // rastgele alanlar
      buildWorld(scene, QUALITY, MAP);
      renderer.toneMappingExposure = MAP.theme.exposure || 1.05;
      radar = new Radar($('radarCanvas'), MAP);
      if (roomInfo.settings.mode === 'spike') addSiteMarkers(scene, MAP);
      if (renderer.compileAsync) renderer.compileAsync(scene, camera).catch(() => {}); else renderer.compile(scene, camera); // donmadan derle
      showMenu(false); hud.show(true);
      const mode = MODES[roomInfo.settings.mode].name;
      hud.banner(roomInfo.name, `${mode} · ${isFFA() ? 'Herkes tek' : TEAMS[m.team].name + ' takımındasın'} · ${m.map}`, isFFA() ? '#fff' : TEAMS[m.team].css);
      $('roomInfo').textContent = `${roomInfo.name} — ${mode}`;
      break;
    }
    case 'pong': {
      const r = performance.now() - m.c;
      const off = m.t + r / 2 - performance.now();
      if (joined && r < bestRtt * 1.5) { timeOffset += (off - timeOffset) * (bestRtt === 1e9 ? 1 : 0.25); bestRtt = Math.min(bestRtt, r); }
      $('netInfo').textContent = `ping ${Math.round(r)} ms · ${QLABEL[QUALITY]} grafik`;
      break;
    }
    case 's': onSnapshot(m); break;
    case 'me': {
      const prevTeam = me.team;
      if (m.hp > me.hp && me.alive && m.alive) audio.healSound();
      Object.assign(me, { hp: m.hp, armor: m.armor, team: m.team, cdNade: m.cdNade, cdHeal: m.cdHeal, cdSmoke: m.cdSmoke || 0, protectUntil: m.protectUntil });
      if (m.ammo) me.ammo = JSON.parse(JSON.stringify(m.ammo));
      if (prevTeam !== m.team) { vm.setTeam(m.team); for (const r of remotes.values()) r.char && r.char.setName(r.name, true); }
      if (!m.alive && me.alive) die(null);
      me.alive = m.alive;
      if (m.ammo && m.cur && m.cur !== me.cur) switchWeapon(m.cur, true);
      break;
    }
    case 'spawn':
      if (myCorpse) myCorpse.root.visible = false;
      me.deathText = null; me.killerId = null; me.killerFrozen = false;
      me.pos.x = m.x; me.pos.y = m.y; me.pos.z = m.z; me.yaw = m.yaw; me.pitch = 0;
      me.vel.x = me.vel.y = me.vel.z = 0; me.alive = true; me.crouch = false; me.crouchWant = false; me.hp = maxHp(); me.action = null;
      wst.reloadEnd = 0; wst.recoilP = wst.recoilY = 0; wst.bloom = 0; wst.adsK = 0;
      hud.death(null);
      if (!isDM() && (round.phase === 'buy' || round.phase === 'warmup')) fx.clearHoles();
      break;
    case 'round': {
      const prev = round.phase;
      round = m;
      if (prev !== m.phase && m.phase === 'buy') audio.ui('round');
      if (prev !== m.phase && m.phase === 'live' && m.mode === 'spike') { audio.ui('go'); if (ui === 'buy') closeUI(); }
      if (prev !== m.phase && (m.phase === 'end' || m.phase === 'over') && m.winner != null) {
        const won = m.ffa ? m.winner === me.id : m.winner === me.team;
        audio.ui(won ? 'win' : 'lose');
      }
      break;
    }
    case 'spike': {
      const prev = spike;
      spike = m.s;
      if (spike && spike.state === 'planted' && (!prev || prev.state !== 'planted')) audio.ui('spike');
      if (spike && spike.state === 'dropped' && prev && prev.state === 'carried' && me.team === round.atk) audio.ui('spikeDrop');
      if (spike && spike.state === 'carried' && prev && prev.state === 'dropped' && prev.n === spike.n && me.team === round.atk) audio.ui('spikePick');
      break;
    }
    case 'action': me.action = { kind: m.kind, start: m.start, dur: m.dur }; audio.ui('plant'); break;
    case 'actend': me.action = null; break;
    case 'actfail': hud.notice(m.why); audio.ui('deny'); break;
    case 'boom': spikeView.boom(m.pos); wst.recoilP += 0.05; break;
    case 'nboom': {
      fx.explosion(m.pos); audio.boom({ x: m.pos[0], y: m.pos[1], z: m.pos[2] }, 0.5);
      const d = Math.hypot(m.pos[0] - me.pos.x, m.pos[2] - me.pos.z);
      if (d < 20) wst.recoilP += 0.06 * (1 - d / 20);
      break;
    }
    case 'throw': { const r = remotes.get(m.id); if (r && r.cur) audio.whoosh({ x: r.cur.x, y: r.cur.y + 1.5, z: r.cur.z }); break; }
    case 'heal': break;
    case 'smoke': fx.smoke(m.id, m.pos, m.r, performance.now() + (m.until - serverNow()), MAP.solids); audio.whoosh({ x: m.pos[0], y: m.pos[1], z: m.pos[2] }); break;
    case 'smokeclear': fx.clearSmokes(); break;
    case 'msg':
      if (m.small) hud.notice(m.text);
      else hud.banner(m.text, m.sub, m.team ? TEAMS[m.team].css : (m.go ? '#6effa0' : '#fff'));
      break;
    case 'roster':
      roster = m.list;
      for (const p of roster) {
        const r = remotes.get(p.id); if (!r) continue;
        if (r.char && p.char && r.char.gender !== p.char) { r.char.dispose(scene); r.char = new Character(r.team, p.char); scene.add(r.char.root); r.char.setName(p.name, true); }
        if (r.name !== p.name) { r.name = p.name; r.char && r.char.setName(p.name, true); }
      }
      break;
    case 'shot': onRemoteShot(m); break;
    case 'hit':
      hud.hitmarker(m.hs, m.k);
      if (m.hs) {
        const n = Math.max(1, m.n || 1);
        for (let i = 0; i < n; i++) {
          hud.popup('Kafadan!', new THREE.Vector3(m.x + (i ? (Math.random() - 0.5) * 0.4 : 0), m.y + (m.c ? 1.55 : 2.05) + i * 0.12, m.z));
          audio.xp(i * 0.07);
        }
        if (m.k) audio.ui('kill');
      } else audio.ui(m.k ? 'kill' : 'hit');
      break;
    case 'hurt': {
      const dx = m.x - me.pos.x, dz = m.z - me.pos.z, sy = Math.sin(me.yaw), cy = Math.cos(me.yaw);
      hud.damageFrom(Math.atan2(dx * cy - dz * sy, -dx * sy - dz * cy));
      audio.hurt(m.d);
      wst.recoilP += 0.015;
      break;
    }
    case 'kill': {
      const k = playerOf(m.k), v = playerOf(m.v);
      hud.killfeed(m.k ? k : null, v, m.w, m.hs, m.k === me.id || m.v === me.id);
      if (m.k === me.id && m.v !== me.id && v) {
        const t = performance.now();
        killStreak = t - lastKillT < 4000 ? killStreak + 1 : 1; lastKillT = t;
        hud.killSub(v.name, m.hs, TEAMS[v.team]?.css || '#fff', killStreak);
      }
      if (m.v === me.id) { me.killerId = m.k && m.k !== me.id ? m.k : null; me.killerFrozen = false; }
      if (m.v === me.id) die(m.k && m.k !== me.id ? `${nameOf(m.k)} seni ${WEAPONS[m.w]?.name || KILL_NAMES[m.w] || ''} ile vurdu` : m.w === 'spike' ? 'Spike patlamasında öldün' : 'Öldün');
      const r = remotes.get(m.v); if (r) r.alive = false;
      break;
    }
    case 'leave': { const r = remotes.get(m.id); if (r) { r.char && r.char.dispose(scene); remotes.delete(m.id); } break; }
    case 'buyfail': hud.notice(m.why); audio.ui('deny'); break;
    case 'chat': hud.chat(m.name, m.team, m.text); audio.ui('tick'); break;
  }
}

function die(text) {
  if (!me.alive && me.deathText && !text) return;
  me.deathText = text || me.deathText || 'Öldün';
  if (!me.alive && me.deathT && performance.now() - me.deathT < 500) return; // aynı ölümün ikinci mesajı
  me.alive = false; me.deathT = performance.now(); me.action = null;
  wst.reloadEnd = 0; wst.adsK = 0;
  // yeniden doğma süresi: Kaos'ta oda ayarı, ısınmada 2.5 sn, Spike'ta sonraki raunt
  me.respawnTotal = isDM() ? (roomInfo?.settings?.respawnTime || 2) : round.phase === 'warmup' ? 2.5 : null;
  // kendi cesedimiz (3. şahıs kamerada görünür)
  if (!myCorpse || myCorpse.team !== (me.team || 'A') || myCorpse.gender !== settings.char) {
    if (myCorpse) myCorpse.dispose(scene);
    myCorpse = new Character(me.team || 'A', settings.char);
  }
  myCorpse.dead = false; myCorpse.body.rotation.set(0, 0, 0); myCorpse.body.position.y = 0; myCorpse.gunPivot.visible = true;
  myCorpse.setWeapon(me.cur);
  myCorpse.update(0, { x: me.pos.x, y: me.pos.y, z: me.pos.z, yaw: me.yaw, pitch: me.pitch, crouch: me.crouch, alive: true, speed: 0, onGround: true });
  scene.add(myCorpse.root); myCorpse.root.visible = true;
  spec.init = false; spec.target = 'self'; spec.yaw = me.yaw; spec.pitch = 0.5; spec.lastMouse = -1e9;
}
let myCorpse = null;

function onSnapshot(m) {
  const seen = new Set();
  for (const p of m.p) {
    const [id, x, y, z, yaw, pitch, c, wi, alive, ti, act, prot] = p;
    if (id === me.id) continue;
    seen.add(id);
    const team = ti === 0 ? 'A' : ti === 1 ? 'B' : 'F';
    let r = remotes.get(id);
    if (!r) { r = { id, snaps: [], name: nameOf(id), team: null, char: null, stepT: 0, prev: null, speed: 0, lastFire: -1e9 }; remotes.set(id, r); }
    if (r.team !== team) {
      if (r.char) r.char.dispose(scene);
      r.team = team; r.char = new Character(team, playerOf(id)?.char || 'm'); scene.add(r.char.root);
      r.char.setName(r.name, true);
      r.snaps.length = 0;
    }
    r.snaps.push({ t: m.t, x, y, z, yaw, pitch, c: c || act, w: WEAPON_IDS[wi] || 'p9', alive: !!alive, prot: !!prot });
    if (r.snaps.length > 40) r.snaps.shift();
  }
  for (const [id, r] of remotes) if (!seen.has(id)) { r.char && r.char.dispose(scene); remotes.delete(id); }
  // bombalar
  const live = new Set();
  for (const [id, x, y, z, ex, sk] of m.n || []) {
    live.add(id);
    let n = nades.get(id);
    if (!n) { n = { snaps: [], mesh: makeNadeMesh(sk), nextBeep: 0, smoke: !!sk }; scene.add(n.mesh); nades.set(id, n); }
    n.explodeAt = ex;
    n.snaps.push({ t: m.t, x, y, z }); if (n.snaps.length > 10) n.snaps.shift();
  }
  for (const [id, n] of nades) if (!live.has(id)) { n.gone = (n.gone || 0) + 1; if (n.gone > 3) { scene.remove(n.mesh); nades.delete(id); } }
}

const nades = new Map();
let nadeGeo = null, nadeMat = null;
function makeNadeMesh(smoke) {
  if (smoke) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.17, 12), new THREE.MeshStandardMaterial({ color: 0x5d646c, roughness: 0.6, metalness: 0.3 }));
    b.castShadow = true; g.add(b);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.001, 4, 4), new THREE.MeshBasicMaterial({ color: 0x000000 })); led.visible = false; g.add(led); g.userData.led = led;
    return g;
  }
  if (!nadeGeo) {
    nadeGeo = new THREE.SphereGeometry(0.075, 14, 10); nadeGeo.scale(1, 1.2, 1);
    nadeMat = new THREE.MeshStandardMaterial({ color: 0x3d4a2a, roughness: 0.6, metalness: 0.2 });
  }
  const g = new THREE.Group();
  const b = new THREE.Mesh(nadeGeo, nadeMat); b.castShadow = true; g.add(b);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.05, 8), new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.8, roughness: 0.3 }));
  top.position.y = 0.1; g.add(top);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), new THREE.MeshBasicMaterial({ color: 0x400000 }));
  led.position.set(0, 0.06, 0.06); g.add(led); g.userData.led = led;
  return g;
}
function updateNades(rt, dt) {
  for (const n of nades.values()) {
    const s = n.snaps; if (!s.length) continue;
    let p = s[s.length - 1];
    for (let i = s.length - 1; i > 0; i--) if (s[i - 1].t <= rt) { const a = s[i - 1], b = s[i]; const k = Math.min(1, Math.max(0, (rt - a.t) / Math.max(1, b.t - a.t))); p = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }; break; }
    if (rt < s[0].t) p = s[0];
    n.mesh.position.set(p.x, p.y, p.z);
    // patlamaya yaklaştıkça hızlanan bip + yanıp sönen ışık
    if (n.explodeAt && !n.smoke) {
      const now = serverNow(), left = Math.max(0, (n.explodeAt - now) / 1000), k = 1 - Math.min(1, left / GEAR.nade.fuse);
      if (now >= n.nextBeep && left > 0.03) {
        n.nextBeep = now + Math.max(60, 420 - k * 370);
        audio.nadeBeep({ x: p.x, y: p.y, z: p.z }, k);
        n.blink = 1;
      }
      n.blink = Math.max(0, (n.blink || 0) - dt * 10);
      n.mesh.userData.led.material.color.setRGB(0.25 + n.blink * 0.75, n.blink * 0.1, 0);
    }
    n.mesh.rotation.x += dt * 8; n.mesh.rotation.z += dt * 5;
  }
}

function lerpAngle(a, b, k) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * k; }

const INTERP = 100;
function sampleRemote(r, t) {
  const s = r.snaps;
  if (!s.length) return null;
  if (t <= s[0].t) return s[0];
  for (let i = s.length - 1; i > 0; i--) {
    if (s[i - 1].t <= t) {
      const a = s[i - 1], b = s[i];
      if (t >= b.t) return b;
      const k = (t - a.t) / Math.max(1, b.t - a.t);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, yaw: lerpAngle(a.yaw, b.yaw, k),
        pitch: a.pitch + (b.pitch - a.pitch) * k, c: k < 0.5 ? a.c : b.c, w: b.w, alive: b.alive };
    }
  }
  return s[s.length - 1];
}

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();

function onRemoteShot(m) {
  const r = remotes.get(m.id);
  const o = m.o;
  _v1.set(o[0], o[1], o[2]);
  if (r && r.char) { r.char.root.updateMatrixWorld(true); r.char.muzzleWorld(_v1); r.lastFire = performance.now(); }
  const w = WEAPONS[m.w];
  if (!w.melee) fx.muzzleFlash(_v1);
  audio.shot(m.w, { x: o[0], y: o[1], z: o[2] });
  for (const e of m.e) {
    _v2.set(e[0], e[1], e[2]);
    if (!w.melee) fx.tracer(_v1, _v2, w.pellets ? 0.35 : 0.6);
    if (e[3]) { if (!camera || camera.position.distanceTo(_v2) > 2) fx.burst(e, [0, 0.5, 0], 'blood'); continue; }
    const d = [e[0] - o[0], e[1] - o[1], e[2] - o[2]];
    const len = Math.hypot(...d); if (len < 0.01) continue;
    const dn = d.map(v => v / len);
    const h = raycastMap(o, dn, len + 0.2, MAP.solids);
    if (h) { const p = [o[0] + dn[0] * h.t, o[1] + dn[1] * h.t, o[2] + dn[2] * h.t]; fx.hole(p, h.n); fx.burst(p, h.n, ['metal', 'container', 'tread'].includes(h.box.mat) ? 'spark' : 'dust'); }
  }
}

// ------------------------------------------------ Silah mantığı
function owns(id) { return HOTBAR.includes(id); }
function curW() { return WEAPONS[me.cur]; }
function reloading() { return wst.reloadEnd > 0; }

function switchWeapon(id, silent) {
  if (!id || !owns(id)) return;
  if (id === me.cur && !silent) return;
  if (id !== me.cur) me.last = me.cur;
  me.cur = id;
  wst.reloadEnd = 0; wst.shots = 0; wst.adsK = 0;
  wst.drawEnd = performance.now() + WEAPONS[id].draw * 1000;
  vm.setWeapon(id);
  if (!silent) audio.ui('swap');
  hud.showWeaponName(WEAPONS[id].name);
  sendState(true);
}

function slotWeapon(n) { return HOTBAR[n]; }
function cycleWeapon(dir) {
  const list = HOTBAR;
  const i = list.indexOf(me.cur);
  switchWeapon(list[(i + dir + list.length) % list.length]);
}

function tryReload() {
  const w = curW();
  if (w.melee || reloading() || !me.alive || me.action) return;
  const a = me.ammo[w.id];
  if (!a || a[0] >= w.mag || a[1] <= 0) return;
  const t = performance.now();
  wst.reloadStart = t; wst.reloadEnd = t + w.reload * 1000; wst.reloadW = w.id;
  send({ type: 'reload' });
  audio.mech('magOut');
  const rs = wst.reloadEnd;
  setTimeout(() => { if (wst.reloadEnd === rs) audio.mech('magIn'); }, w.reload * 550);
}

function eyePos() {
  const eh = PLAYER.crouchEye + (PLAYER.eye - PLAYER.crouchEye) * me.eyeK;
  return [me.pos.x, me.pos.y + eh, me.pos.z];
}
function hSpeed() { return Math.hypot(me.vel.x, me.vel.z); }
function adsForSpread(w) { return w.ads && w.ads.scope ? (scoped() ? 1 : 0) : wst.adsK; }

function updateWeapon(dt) {
  const t = performance.now();
  const w = curW();
  if (wst.reloadEnd && t >= wst.reloadEnd) {
    const a = me.ammo[wst.reloadW];
    if (a && wst.reloadW === me.cur) { const need = Math.min(WEAPONS[wst.reloadW].mag - a[0], a[1]); a[0] += need; a[1] -= need; }
    wst.reloadEnd = 0; audio.mech('bolt');
  }
  // nişan alma (sağ tık basılı)
  const wantAds = rmbDown && locked && me.alive && !ui && !w.melee && !reloading() && !me.action && t >= wst.drawEnd && t >= wst.boltUntil;
  const prevScoped = scoped();
  wst.adsK += ((wantAds ? 1 : 0) - wst.adsK) * Math.min(1, dt * (w.ads && w.ads.scope ? 16 : 12));
  if (!wantAds && wst.adsK < 0.02) wst.adsK = 0;
  if (scoped() !== prevScoped) audio.ui('scope');

  // geri tepme toparlanması: seri atışta atışlar arası beklenir, ama en fazla 120 ms (yavaş silahlarda kamera yukarıda takılı kalmasın)
  if (t - wst.lastShot > Math.min(1000 / (w.rate || 5) + 60, 120)) {
    const k = Math.exp(-dt * 8);
    wst.recoilP *= k; wst.recoilY *= k;
  }
  if (w.bloomMax) wst.bloom = Math.max(0, wst.bloom - dt * w.bloomMax * 3);
  if (t - wst.lastShot > 400) wst.shots = 0;

  const canFire = me.alive && round.phase !== 'buy' && !ui && locked && !me.action && t >= wst.drawEnd && !reloading() && t >= wst.nextFire;
  if (!mouseDown) wst.needRelease = false;
  if (mouseDown && canFire && (w.auto || !wst.needRelease)) {
    const a = me.ammo[w.id];
    if (!w.melee && (!a || a[0] <= 0)) {
      if (!wst.needRelease) { audio.mech('empty'); wst.needRelease = true; if (a && a[1] > 0) tryReload(); }
      return;
    }
    fire(w, a);
    wst.needRelease = true;
  }
}

function fire(w, a) {
  const t = performance.now();
  wst.nextFire = Math.max(t, wst.nextFire) + 1000 / w.rate;
  me.protectUntil = 0;
  if (!w.melee) a[0]--;
  // şarjör bitti: tetiğe yeniden basmadan doldurmaya başla (atış sesi/animasyonu bitsin diye kısa gecikme)
  if (!w.melee && a[0] === 0 && a[1] > 0) {
    const wid = w.id;
    setTimeout(() => { const aa = me.ammo[wid]; if (curW().id === wid && aa && aa[0] === 0) tryReload(); }, Math.min(260, 1000 / w.rate + 60));
  }
  const eye = eyePos();
  const yaw = me.yaw + wst.recoilY, pitch = me.pitch + wst.recoilP;
  const spread = spreadFor(w, { speed: hSpeed(), onGround: me.onGround, crouch: me.crouch, ads: adsForSpread(w), bloom: wst.bloom }, dynCross());
  const fwd = new THREE.Vector3(...dirFromAngles(yaw, pitch));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  const dirs = [];
  for (let i = 0; i < (w.pellets || 1); i++) {
    const rr = spread * Math.sqrt(Math.random()), th = Math.random() * Math.PI * 2;
    const d = fwd.clone().addScaledVector(right, Math.cos(th) * rr).addScaledVector(up, Math.sin(th) * rr).normalize();
    dirs.push([+d.x.toFixed(5), +d.y.toFixed(5), +d.z.toFixed(5)]);
  }
  send({ type: 'shoot', w: w.id, o: eye.map(v => +v.toFixed(3)), d: dirs, t: Math.round(serverNow() - INTERP) });

  vm.fire(w.melee);
  audio.shot(w.id, null);
  if (!w.melee) {
    vm.holder.updateMatrixWorld(true);
    const mz = vm.muzzleWorld(_v1);
    camera.updateMatrixWorld();
    mz.applyMatrix4(camera.matrixWorld);
    if (scoped()) mz.set(eye[0], eye[1] - 0.1, eye[2]);
    fx.localFlash(mz);
    const rt = serverNow() - INTERP;
    for (const d of dirs) {
      const h = raycastMap(eye, d, 250, MAP.solids);
      let best = h ? h.t : 250, flesh = false;
      for (const r of remotes.values()) {
        if (!isEnemy(r)) continue;
        const s = sampleRemote(r, rt); if (!s || !s.alive) continue;
        const ph = rayPlayer(eye, d, s.x, s.y, s.z, !!s.c, best);
        if (ph) { best = ph.t; flesh = true; }
      }
      const p = [eye[0] + d[0] * best, eye[1] + d[1] * best, eye[2] + d[2] * best];
      fx.tracer(mz, _v2.set(...p), w.pellets ? 0.3 : 0.5);
      if (flesh) fx.burst(p, [-d[0], 0.4, -d[2]], 'blood');
      else if (h) { fx.hole(p, h.n); fx.burst(p, h.n, ['metal', 'container', 'tread'].includes(h.box.mat) ? 'spark' : 'dust'); }
    }
    const rc = w.recoil, adsCut = 1 - 0.25 * wst.adsK;
    wst.recoilP += rc.v * (wst.shots < rc.climb ? 1 : 0.3) * adsCut;
    wst.recoilY += (wst.shots > 2 ? Math.sin(wst.shots * 0.75) * rc.h * 2 : (Math.random() - 0.5) * rc.h) * adsCut;
    wst.recoilP = Math.min(wst.recoilP, 0.22);
    wst.bloom = Math.min(w.bloomMax, wst.bloom + w.bloom);
    if (w.ads && w.ads.scope) { wst.boltUntil = wst.nextFire; wst.adsK = 0; } // sürgü: dürbünden çık
  }
  wst.shots++; wst.lastShot = t;
}

// ------------------------------------------------ Satın alma / menüler
// Ekipman: Q bomba, E sağlık kiti (bekleme süreli)
function gearLeft(k) { return Math.max(0, ((k === 'nade' ? me.cdNade : k === 'smoke' ? me.cdSmoke : me.cdHeal) - serverNow()) / 1000); }
function throwNade() {
  if (!me.alive || me.action || round.phase === 'buy' && !isDM()) return;
  if (gearLeft('nade') > 0) { audio.ui('deny'); return; }
  const d = dirFromAngles(me.yaw + wst.recoilY, me.pitch + wst.recoilP);
  send({ type: 'throw', d: d.map(v => +v.toFixed(4)) });
  me.cdNade = serverNow() + GEAR.nade.cd * 1000; me.protectUntil = 0;
  vm.fire(true); audio.whoosh(null);
}
function throwSmoke() {
  if (!me.alive || me.action || round.phase === 'buy' && !isDM()) return;
  if (gearLeft('smoke') > 0) { audio.ui('deny'); return; }
  const d = dirFromAngles(me.yaw + wst.recoilY, me.pitch + wst.recoilP);
  send({ type: 'throw', kind: 'smoke', d: d.map(v => +v.toFixed(4)) });
  me.cdSmoke = serverNow() + GEAR.smoke.cd * 1000; me.protectUntil = 0;
  vm.fire(true); audio.whoosh(null);
}
function useHeal() {
  if (!me.alive) return;
  if (gearLeft('heal') > 0 || me.hp >= maxHp()) { audio.ui('deny'); if (me.hp >= maxHp()) hud.notice('Canın zaten dolu'); return; }
  send({ type: 'heal' });
}

function openUI(name) {
  $('menu').classList.add('hidden');
  ui = name;
  $('teamMenu').classList.toggle('hidden', name !== 'team');
  if (name === 'team') {
    $('tmA').textContent = roster.filter(p => p.team === 'A').length + ' oyuncu';
    $('tmB').textContent = roster.filter(p => p.team === 'B').length + ' oyuncu';
  }
  if (document.pointerLockElement) document.exitPointerLock();
}
function closeUI(relock = true) {
  const was = ui; ui = null;
  $('teamMenu').classList.add('hidden');
  $('chatInput').classList.add('hidden');
  showMenu(false);
  if (was && joined && relock) lockPointer();
}
function lockPointer() {
  const c = $('game');
  try { const p = c.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => { try { c.requestPointerLock(); } catch {} }); } catch { try { c.requestPointerLock(); } catch {} }
}

let pauseOpenedAt = 0;
function showMenu(on) {
  $('menu').classList.toggle('hidden', !on);
  if (joined) showPanel('pPause');
  if (on && joined) { ui = 'pause'; pauseOpenedAt = performance.now(); }
  else if (!on && ui === 'pause') ui = null;
}
function showPanel(id) { for (const p of ['pMain', 'pSetup', 'pLan', 'pPause']) $(p).classList.toggle('hidden', p !== id); }

// ------------------------------------------------ Ana menü: karakter, modlar ve odalar
const preview = new Preview($('charPreview'), () => !$('menu').classList.contains('hidden') && !$('pMain').classList.contains('hidden'));
function setChar(g) {
  settings.char = g; saveSettings(); if (vm) vm.setChar(g);
  document.querySelectorAll('#charSeg button').forEach(b => b.classList.toggle('on', b.dataset.char === g));
  preview.set(g); sendHello();
}
document.querySelectorAll('#charSeg button').forEach(b => b.addEventListener('click', () => setChar(b.dataset.char)));
setChar(settings.char === 'f' ? 'f' : 'm');

const setup = { lan: false, mode: 'spike', values: null };
function setupKey() { return `sz_setup_${setup.mode}_${setup.lan ? 'lan' : 'bot'}`; }
function openSetup(lan) {
  setup.lan = lan;
  $('setupTitle').textContent = lan ? 'Yerel Ağ Odası Oluştur' : 'Botlarla Oyna';
  $('roomNameLbl').classList.toggle('hidden', !lan);
  $('roomName').value = localStorage.getItem('sz_roomname') || `${playerName()} odası`;
  $('setupGo').textContent = lan ? 'ODA OLUŞTUR ›' : 'BAŞLAT ›';
  selectMode(setup.mode);
  showPanel('pSetup');
}
function selectMode(mode, reset) {
  setup.mode = mode;
  document.querySelectorAll('.mode-card').forEach(t => t.classList.toggle('on', t.dataset.mode === mode));
  const saved = reset ? null : JSON.parse(localStorage.getItem(setupKey()) || 'null');
  setup.values = saved ? sanitize(mode, saved, setup.lan) : defaults(mode, setup.lan);
  pregenTextures(getMap(setup.values.map), QUALITY); // seçili haritanın dokularını şimdiden hazırla
  const save = () => localStorage.setItem(setupKey(), JSON.stringify(setup.values));
  if (reset) save();
  const groups = new Map();
  for (const f of fieldsFor(mode, setup.lan)) { if (!allowBots && f.g === 'Botlar') continue; if (!groups.has(f.g)) groups.set(f.g, []); groups.get(f.g).push(f); }
  const form = $('setupForm');
  form.innerHTML = '';
  for (const [g, fields] of groups) {
    const box = document.createElement('div'); box.className = 'fgroup';
    box.innerHTML = `<h4>${g.toUpperCase()}</h4>`;
    for (const f of fields) {
      const row = document.createElement('div'); row.className = 'frow';
      row.innerHTML = `<span>${f.l}</span>`;
      if (f.t === 'num' && f.ui === 'slider') {
        const sl = document.createElement('div'); sl.className = 'slider';
        sl.innerHTML = `<input type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${setup.values[f.k]}"><output>${fmtValue(f, setup.values[f.k])}</output>`;
        const inp = sl.querySelector('input'), out = sl.querySelector('output');
        inp.addEventListener('input', () => { setup.values[f.k] = +inp.value; out.textContent = fmtValue(f, +inp.value); save(); });
        row.appendChild(sl);
      } else if (f.t === 'num') {
        const st = document.createElement('div'); st.className = 'stepper';
        st.innerHTML = `<button type="button">−</button><output>${fmtValue(f, setup.values[f.k])}</output><button type="button">+</button>`;
        const [minus, plus] = st.querySelectorAll('button'), out = st.querySelector('output');
        const change = d => {
          let v = f.min + Math.round((setup.values[f.k] + d * f.step - f.min) / f.step) * f.step;
          v = Math.min(f.max, Math.max(f.min, +v.toFixed(2)));
          setup.values[f.k] = v; out.textContent = fmtValue(f, v); save();
        };
        let rep = null;
        const hold = d => { change(d); rep = setInterval(() => change(d), 130); };
        for (const [btn, d] of [[minus, -1], [plus, 1]]) {
          btn.addEventListener('pointerdown', () => { clearInterval(rep); rep = setTimeout(() => { rep = setInterval(() => change(d), 90); }, 380); change(d); });
          for (const ev of ['pointerup', 'pointerleave']) btn.addEventListener(ev, () => { clearTimeout(rep); clearInterval(rep); });
        }
        void hold;
        row.appendChild(st);
      } else if (f.t === 'bool') {
        const tg = document.createElement('label'); tg.className = 'toggle';
        tg.innerHTML = `<input type="checkbox" ${setup.values[f.k] ? 'checked' : ''}><i></i>`;
        tg.querySelector('input').addEventListener('change', e => { setup.values[f.k] = e.target.checked; save(); });
        row.appendChild(tg);
      } else {
        const sg = document.createElement('div'); sg.className = 'seg small';
        sg.innerHTML = f.opts.map(o => `<button type="button" data-v="${o[0]}" class="${o[0] === setup.values[f.k] ? 'on' : ''}">${o[1]}</button>`).join('');
        sg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
          setup.values[f.k] = b.dataset.v; save();
          if (f.k === 'map') pregenTextures(getMap(b.dataset.v), QUALITY);
          sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
        }));
        row.appendChild(sg);
      }
      box.appendChild(row);
    }
    form.appendChild(box);
  }
}
document.querySelectorAll('.mode-card').forEach(t => t.addEventListener('click', () => selectMode(t.dataset.mode)));
$('setupReset').addEventListener('click', () => selectMode(setup.mode, true));

function playerName() {
  const n = $('nameInput').value.trim() || settings.name || ('Oyuncu' + Math.floor(Math.random() * 900 + 100));
  if (n !== settings.name) { settings.name = n; saveSettings(); }
  if (!$('nameInput').value.trim()) $('nameInput').value = n;
  return n;
}

async function enterGame(msg) {
  if (!ws || ws.readyState !== 1) { $('status').textContent = 'Sunucuya bağlı değil. Sunucu açık mı?'; return; }
  audio.init();
  sendHello();
  $('status').textContent = 'Harita hazırlanıyor…';
  init3D();
  lockPointer();
  send(msg);
}

function renderRooms(rooms) {
  const el = $('roomList');
  if (!rooms.length) { el.innerHTML = '<div class="empty-rooms"><b>Henüz açık oda yok</b>“Oda oluştur” ile ilk odayı sen kur, arkadaşların buradan katılsın.</div>'; return; }
  el.innerHTML = rooms.map(r => `<div class="room"><span class="badge ${r.mode}">${r.mode === 'dm' ? 'KAOS' : 'SPIKE'}</span>
    <div class="rn"><b>${esc(r.name)}</b><small>${esc(r.desc)}</small></div>
    <div class="rc">${r.humans} oyuncu${r.bots ? ` + ${r.bots} bot` : ''} / ${r.max}</div>
    <button class="primary" data-id="${r.id}" ${r.humans >= r.max ? 'disabled' : ''}>KATIL</button></div>`).join('');
  el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => enterGame({ type: 'joinRoom', id: +b.dataset.id })));
}

let allowBots = true;
// maçtan atıldıysak (ör. sunucu botları kapattı) ana menüde sebebi göster
let kickedMsg = sessionStorage.getItem('sz_kicked') || ''; sessionStorage.removeItem('sz_kicked');
$('btnBots').addEventListener('click', () => { if (!allowBots) return; audio.init(); openSetup(false); });
$('btnLan').addEventListener('click', () => { audio.init(); send({ type: 'list' }); showPanel('pLan'); });
$('lanBack').addEventListener('click', () => showPanel('pMain'));
$('lanCreate').addEventListener('click', () => openSetup(true));
$('setupBack').addEventListener('click', () => showPanel(setup.lan ? 'pLan' : 'pMain'));
$('setupGo').addEventListener('click', () => {
  if (setup.lan) localStorage.setItem('sz_roomname', $('roomName').value.trim());
  enterGame({ type: 'create', private: !setup.lan, mode: setup.mode, settings: setup.values, name: setup.lan ? $('roomName').value.trim() : 'Bot maçı' });
});
$('nameInput').addEventListener('input', nameBtnState);
$('nameInput').addEventListener('keydown', e => { if (e.key === 'Enter') { confirmName(); $('nameInput').blur(); } });
$('nameOk').addEventListener('click', confirmName);
const openModal = id => $(id).classList.remove('hidden');
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m || e.target.hasAttribute('data-close')) m.classList.add('hidden'); }));
$('btnSettings').addEventListener('click', () => openModal('settingsModal'));
$('btnControls').addEventListener('click', () => openModal('controlsModal'));
$('pauseSettings').addEventListener('click', () => openModal('settingsModal'));
$('pauseControls').addEventListener('click', () => openModal('controlsModal'));

// ------------------------------------------------ Girdi
addEventListener('keydown', e => {
  if (ui === 'chat') {
    if (e.code === 'Enter') { const t = $('chatInput').value.trim(); if (t) send({ type: 'chat', text: t }); $('chatInput').value = ''; closeUI(); }
    else if (e.code === 'Escape') { e.preventDefault(); $('chatInput').value = ''; $('chatInput').blur(); closeUI(false); hud.notice('Oyuna dönmek için ekrana tıkla'); }
    return;
  }
  if (!joined) return;
  if (e.code === 'Tab') { e.preventDefault(); hud.scoreboard(true, roster, me.id, MAP.name, isFFA()); return; }
  if (e.code === 'KeyM') { if (isFFA() || lockTeams) return; if (ui === 'team') closeUI(); else if (!ui || ui === 'pause') openUI('team'); return; }
  if (e.code === 'Escape' && (ui === 'buy' || ui === 'team')) { closeUI(); return; }
  if (e.code === 'Escape' && ui === 'pause') { // menüdeyken Esc: açık pencere varsa onu, yoksa menüyü kapat
    const modal = [...document.querySelectorAll('.modal')].find(m => !m.classList.contains('hidden'));
    if (modal) modal.classList.add('hidden');
    else if (performance.now() - pauseOpenedAt > 250) { showMenu(false); ui = null; lockPointer(); }
    return;
  }
  if (ui) return;
  if ((e.code === 'KeyT' || e.code === 'Enter') && locked) {
    e.preventDefault(); ui = 'chat'; $('chatInput').classList.remove('hidden');
    document.exitPointerLock(); setTimeout(() => $('chatInput').focus(), 0); return;
  }
  if (e.ctrlKey || e.code === 'Space' || e.code.startsWith('Control') || e.code.startsWith('Alt')) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  switch (e.code) {
    case 'KeyR': tryReload(); break;
    case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5': case 'Digit6': case 'Digit7':
      switchWeapon(slotWeapon(+e.code.slice(5) - 1)); break;
    case 'KeyQ': throwNade(); break;
    case 'KeyE': useHeal(); break;
    case 'KeyG': throwSmoke(); break;
    case 'KeyC': case 'ControlLeft': case 'ControlRight': if (me.alive) me.crouchWant = !me.crouchWant; break;
    case 'KeyX': if (canDropSpike()) send({ type: 'dropspike' }); break;
    case 'KeyF': if (!isDM() && me.alive) { useHeld = true; send({ type: 'use', on: true }); } break;
  }
});
addEventListener('keyup', e => {
  keys.delete(e.code);
  if (e.code === 'Tab') hud.scoreboard(false);
  if (e.code === 'KeyF' && useHeld) { useHeld = false; send({ type: 'use', on: false }); }
});
addEventListener('blur', () => { keys.clear(); mouseDown = false; rmbDown = false; if (useHeld) { useHeld = false; send({ type: 'use', on: false }); } });

const canvas = $('game');
canvas.addEventListener('mousedown', e => {
  if (!joined) return;
  if (!locked) { if (!ui) lockPointer(); return; }
  if (e.button === 0) { mouseDown = true; if (!me.alive) specIdx++; }
  if (e.button === 2) rmbDown = true;
});
addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; if (e.button === 2) rmbDown = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => {
  if (!locked || ui) return;
  if (!me.alive) { spec.dist = Math.max(2, Math.min(9, spec.dist + (e.deltaY > 0 ? 0.6 : -0.6))); return; }
  cycleWeapon(e.deltaY > 0 ? 1 : -1);
}, { passive: true });
addEventListener('mousemove', e => {
  if (!locked) return;
  if (!me.alive && joined) { // izleme kamerasını döndür
    const ks = settings.sens * 0.0026;
    spec.yaw -= e.movementX * ks; spec.pitch = Math.max(-0.3, Math.min(1.25, spec.pitch + e.movementY * ks));
    spec.lastMouse = performance.now();
    return;
  }
  const k = settings.sens * 0.0022 / curZoom();
  me.yaw -= e.movementX * k; me.pitch -= e.movementY * k;
  me.pitch = Math.max(-1.52, Math.min(1.52, me.pitch));
  mouseDX += e.movementX; mouseDY += e.movementY;
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (locked) { if (ui === 'pause') showMenu(false); }
  else { mouseDown = false; rmbDown = false; keys.clear(); if (joined && !ui) showMenu(true); }
});
addEventListener('beforeunload', e => { if (joined) { e.preventDefault(); e.returnValue = ''; } });

document.querySelectorAll('.tbtn').forEach(b => b.addEventListener('click', () => { send({ type: 'team', team: b.dataset.team }); closeUI(); }));
$('resumeBtn').addEventListener('click', () => { showMenu(false); ui = null; lockPointer(); });
$('teamBtn').addEventListener('click', () => { if (isFFA() || lockTeams) return; showMenu(false); openUI('team'); });
// sunucu takım kilidi: M ekranı açılmaz, Esc menüsündeki buton tıklanamaz
let lockTeams = false;
function setLockTeams(v) {
  lockTeams = v;
  $('teamBtn').disabled = v;
  $('teamBtn').title = v ? 'Sunucu takım değiştirmeyi kilitledi' : '';
  if (v && ui === 'team') closeUI();
}
$('teamBtn').style.display = '';
$('leaveBtn').addEventListener('click', () => { joined = false; location.reload(); });

function bindSetting(id, key, fmt, apply) {
  const el = $(id), out = $(id + 'Out');
  el.value = settings[key];
  const upd = () => { settings[key] = el.type === 'range' ? +el.value : el.value; if (out) out.textContent = fmt(settings[key]); saveSettings(); apply && apply(); };
  el.addEventListener('input', upd); if (out) out.textContent = fmt(settings[key]);
}
bindSetting('sens', 'sens', v => v.toFixed(2));
bindSetting('fov', 'fov', v => v + '°', () => camera && updateFov());
bindSetting('vol', 'vol', v => Math.round(v * 100) + '%', () => audio.setVolume(settings.vol));
bindSetting('gfx', 'gfx', v => v, () => { settings.gfxChosen = true; saveSettings(); hud.notice('Grafik ayarı sayfa yenilenince uygulanır'); });
// Çözünürlük: pencere çözünürlüğünün yüzdesi; 'auto' => FPS'e göre dinamik
bindSetting('res', 'res', v => v, () => {
  if (!renderer) return;
  pixelScale = settings.res === 'auto' ? maxScale : maxScale * +settings.res;
  renderer.setPixelRatio(pixelScale); renderer.setSize(innerWidth, innerHeight, false);
});
$('addr').textContent = location.host;
$('nameInput').value = settings.name || '';

// ------------------------------------------------ Hareket
function updateMovement(dt) {
  const frozen = !me.alive || (round.phase === 'buy' && !isDM()) || ui === 'chat' || !!me.action;
  const active = !frozen && !ui;
  let f = 0, s = 0;
  if (active) {
    if (keys.has('KeyW')) f += 1; if (keys.has('KeyS')) f -= 1;
    if (keys.has('KeyD')) s += 1; if (keys.has('KeyA')) s -= 1;
  }
  const wantCrouch = active && me.crouchWant; // eğilme aç/kapa (Ctrl / C)
  if (wantCrouch) me.crouch = true;
  else if (me.crouch && !blockedAt(MAP.solids, me.pos.x, me.pos.y, me.pos.z, PLAYER.height)) me.crouch = false;
  me.eyeK += ((me.crouch ? 0 : 1) - me.eyeK) * Math.min(1, dt * 14);

  const w = curW();
  const sprint = active && (keys.has('ShiftLeft') || keys.has('ShiftRight')) && wst.adsK < 0.3;
  let max = me.crouch ? PLAYER.crouchSpeed : sprint ? PLAYER.run : PLAYER.walk;
  max *= w.speed;
  if (w.ads) max *= 1 - (1 - w.ads.speed) * wst.adsK;
  const sy = Math.sin(me.yaw), cy = Math.cos(me.yaw);
  let wx = -sy * f + cy * s, wz = -cy * f - sy * s;
  const wl = Math.hypot(wx, wz); if (wl > 0) { wx /= wl; wz /= wl; }

  if (me.onGround) {
    const k = 1 - Math.exp(-dt * (wl > 0 ? 11 : 13));
    me.vel.x += (wx * max - me.vel.x) * k; me.vel.z += (wz * max - me.vel.z) * k;
    if (active && keys.has('Space')) {
      if (me.crouch && !blockedAt(MAP.solids, me.pos.x, me.pos.y, me.pos.z, PLAYER.height)) { me.crouch = false; me.crouchWant = false; }
      if (!me.crouch) {
        // yön tuşu basılı değilken zıplama yerinde olur: boşluk basılı tutulunca eski hızla seke seke kaymasın
        if (wl === 0) { me.vel.x *= 0.15; me.vel.z *= 0.15; }
        me.vel.y = PLAYER.jump; me.onGround = false;
      }
    }
  } else if (wl > 0) {
    const k = 1 - Math.exp(-dt * 2);
    me.vel.x += (wx * max - me.vel.x) * k; me.vel.z += (wz * max - me.vel.z) * k;
  }
  if (frozen) { me.vel.x = 0; me.vel.z = 0; }
  me.vel.y -= PLAYER.gravity * dt;
  if (me.vel.y < 0) fallV = Math.min(fallV, me.vel.y);
  const h = me.crouch ? PLAYER.crouchHeight : PLAYER.height;
  const steps = dt > 0.017 ? 2 : 1;
  for (let i = 0; i < steps; i++) moveAndCollide(me, dt / steps, h, MAP.solids);
  if (me.onGround && !wasGround && fallV < -5) audio.ui('jumpland');
  if (me.onGround) fallV = 0;
  wasGround = me.onGround;
  const sp = hSpeed();
  if (me.onGround && sp > 3.0) { stepT -= dt; if (stepT <= 0) { const run = sp > 4.6; audio.step(null, run ? 0.24 : 0.1); stepT = run ? 0.33 : 0.42; } } else stepT = 0.1;
}

function sendState(force) {
  const t = performance.now();
  if (!force && t - lastSend < 33) return;
  lastSend = t;
  if (!me.alive) return;
  send({ type: 'st', x: +me.pos.x.toFixed(3), y: +me.pos.y.toFixed(3), z: +me.pos.z.toFixed(3), yaw: +me.yaw.toFixed(3), pitch: +me.pitch.toFixed(3), c: me.crouch ? 1 : 0, w: me.cur });
}

// ------------------------------------------------ Kamera
function updateCamera(dt) {
  if (me.alive) {
    spec.init = false; spec.target = null; hud.spec(null); hud.deathTint(false);
    const e = eyePos();
    camera.position.set(e[0], e[1], e[2]);
    camera.rotation.set(me.pitch + wst.recoilP, me.yaw + wst.recoilY, 0);
    return;
  }
  const now = performance.now();
  const since = now - me.deathT;
  const alive = [...remotes.values()].filter(r => r.cur && r.cur.alive);
  const mates = alive.filter(r => !isEnemy(r));
  const list = isDM() ? [] : mates.length ? mates : alive;
  // Kaos: kamera seni öldüreni izler; o da ölürse (ya da çıkarsa) kamera o anki yerinde kalır
  if (isDM() && me.killerId) {
    const k = remotes.get(me.killerId);
    const kAlive = k && k.cur && k.cur.alive && k.alive !== false;
    if (!kAlive) me.killerFrozen = true;
    if (myCorpse) myCorpse.update(dt, { x: me.pos.x, y: me.pos.y, z: me.pos.z, yaw: me.yaw, pitch: 0, crouch: false, alive: false, speed: 0, onGround: true });
    hud.spec(null); hud.deathTint(true);
    if (!me.killerFrozen) {
      const s = k.cur, tf = _v1.set(s.x, s.y + (s.c ? 1.1 : 1.45), s.z);
      if (spec.target !== k.id) { // birinci şahıstan öldürene doğru süzül
        spec.target = k.id; spec.yaw = s.yaw;
        spec.pos.copy(camera.position); spec.focus.set(me.pos.x, me.pos.y + 1.2, me.pos.z); spec.init = true;
      }
      const desired = k.speed > 1.2 && k.moveYaw != null ? k.moveYaw : s.yaw;
      orbitCamera(dt, tf, desired, k.speed > 1.2 ? 2.2 : 0.8);
    } // donmuşsa kamera konumu ve bakışı olduğu gibi kalır
    const left = me.respawnTotal ? Math.max(0, me.respawnTotal - since / 1000) : null;
    hud.death(me.deathText || 'Öldün', me.killerFrozen ? 'Öldüren de öldü' : `İzleniyor: ${k ? k.name : ''}`, left, me.respawnTotal);
    return;
  }
  // ceset ekranı: Kaos/ısınmada doğana kadar, Spike'ta ilk 3 sn (ya da izlenecek kimse yoksa)
  if (isDM() || round.phase === 'warmup' || since < 3000 || !list.length) {
    hud.spec(null); hud.deathTint(true);
    if (myCorpse) myCorpse.update(dt, { x: me.pos.x, y: me.pos.y, z: me.pos.z, yaw: me.yaw, pitch: 0, crouch: false, alive: false, speed: 0, onGround: true });
    if (spec.target !== 'self') { spec.target = 'self'; spec.init = false; }
    if (!spec.init) { // birinci şahıstan yumuşakça dışarı çık
      spec.focus.set(me.pos.x, me.pos.y + 0.7, me.pos.z);
      spec.pos.set(me.pos.x, me.pos.y + 1.6, me.pos.z);
      spec.init = true;
    }
    orbitCamera(dt, _v1.set(me.pos.x, me.pos.y + 0.6, me.pos.z), null, 0);
    let left = null;
    if (me.respawnTotal) left = Math.max(0, me.respawnTotal - since / 1000);
    const sub = me.respawnTotal ? 'Fare: kamerayı döndür · Tekerlek: yakınlaştır'
      : (list.length ? 'Birazdan takım arkadaşlarını izleyeceksin · ' : '') + 'Sonraki rauntta doğacaksın';
    hud.death(me.deathText || 'Öldün', sub, left, me.respawnTotal);
    return;
  }
  // Yumuşak takip kamerası: oyuncunun hareket yönüne göre arkasına süzülür, fareyle döndürülebilir
  const r = list[((specIdx % list.length) + list.length) % list.length];
  const s = r.cur;
  const tf = _v1.set(s.x, s.y + (s.c ? 1.1 : 1.45), s.z);
  if (spec.target !== r.id) { if (spec.target == null) spec.yaw = s.yaw; spec.target = r.id; }
  const desired = r.speed > 1.2 && r.moveYaw != null ? r.moveYaw : s.yaw;
  orbitCamera(dt, tf, desired, r.speed > 1.2 ? 2.2 : 0.8);
  hud.death(null); hud.deathTint(false);
  hud.spec(r.name, TEAMS[r.team]?.css || '#fff', isEnemy(r));
}

// Ortak yörünge kamerası: odak noktasını yumuşak takip eder, fare ile döner, duvara girmez
function orbitCamera(dt, tf, desiredYaw, followRate) {
  const now = performance.now();
  if (!spec.init) spec.focus.copy(tf); else spec.focus.lerp(tf, 1 - Math.exp(-dt * 10));
  if (desiredYaw != null && now - spec.lastMouse > 1500) spec.yaw = lerpAngle(spec.yaw, desiredYaw, 1 - Math.exp(-dt * followRate));
  const cp = Math.cos(spec.pitch), sp = Math.sin(spec.pitch);
  const back = [Math.sin(spec.yaw) * cp, sp, Math.cos(spec.yaw) * cp];
  const f = [spec.focus.x, spec.focus.y, spec.focus.z];
  const hit = raycastMap(f, back, spec.dist + 0.3, MAP.solids);
  const dist = hit ? Math.max(0.6, hit.t - 0.3) : spec.dist;
  const want = _v2.set(f[0] + back[0] * dist, f[1] + back[1] * dist, f[2] + back[2] * dist);
  if (!spec.init) { spec.pos.copy(want); spec.init = true; }
  else spec.pos.lerp(want, 1 - Math.exp(-dt * (hit ? 14 : 7)));
  camera.position.copy(spec.pos);
  camera.lookAt(spec.focus);
}

// ------------------------------------------------ Spike arayüzü
function updateSpikeHud() {
  // etkileşim kartı: kurulabilir / imha edilebilir yerdeyken görünür, bar basılı tutunca içinde dolar
  const PLANT_T = 'Spike\'ı kurmak için basılı tut: <kbd>F</kbd>', DEFUSE_T = 'İmha etmek için basılı tut: <kbd>F</kbd>';
  const PICK_T = 'Spike\'ı almak için: <kbd>F</kbd>';
  let canPlant = false, canDefuse = false, canPick = false;
  if (spike && me.alive && !isDM() && round.phase !== 'warmup' && round.phase !== 'over') {
    const atk0 = me.team === round.atk;
    canPlant = atk0 && spike.state === 'carried' && spike.carrier === me.id && !!siteAt(MAP, me.pos.x, me.pos.z);
    const reach = () => spikeReachable(MAP.solids, me.pos.x, me.pos.y, me.pos.z, spike.pos);
    canDefuse = !atk0 && spike.state === 'planted' && Math.hypot(me.pos.x - spike.pos[0], me.pos.z - spike.pos[2]) < 1.6 && reach();
    canPick = atk0 && spike.state === 'dropped' && Math.hypot(me.pos.x - spike.pos[0], me.pos.z - spike.pos[2]) < 1.7 && reach();
  }
  if (me.action) {
    const k = (serverNow() - me.action.start) / me.action.dur;
    hud.progress(me.action.kind === 'plant' ? PLANT_T : DEFUSE_T, k, (1 - k) * me.action.dur / 1000, 'spike');
  } else if (canPlant) hud.progress(PLANT_T, 0, 0, 'spike');
  else if (canDefuse) hud.progress(DEFUSE_T, 0, 0, 'spike');
  else if (canPick) hud.progress(PICK_T, 0, 0, 'pick');
  else hud.progress(null);
  hud.reload(me.alive && reloading() ? (performance.now() - wst.reloadStart) / (wst.reloadEnd - wst.reloadStart) : null);
  if (isDM() || !spike || round.phase === 'warmup' || round.phase === 'over') { hud.spikeInfo(null); return; }
  const atk = me.team === round.atk;
  if (spike.state === 'planted') {
    const left = Math.max(0, (spike.explodeAt - serverNow()) / 1000);
    const near = !atk && me.alive && Math.hypot(me.pos.x - spike.pos[0], me.pos.z - spike.pos[2]) < 1.6 && spikeReachable(MAP.solids, me.pos.x, me.pos.y, me.pos.z, spike.pos);
    hud.spikeInfo({ kind: 'planted', urgent: left < 10, title: `SPIKE KURULDU — ${spike.site} ALANI`,
      sub: near ? 'Spike\'ı imha et!' : atk ? 'Spike\'ı koru!' : `${spike.site} alanına git ve imha et!`, time: String(Math.ceil(left)) });
  } else if (spike.state === 'carried' && atk) {
    if (spike.carrier === me.id) {
      const site = me.alive && siteAt(MAP, me.pos.x, me.pos.z);
      hud.spikeInfo(site ? { kind: 'mine', urgent: true, title: `${site.id} ALANINDASIN`, sub: 'Spike\'ı kur!', hint: roomInfo.settings.spikeDrop ? '<kbd>X</kbd> ile bırak' : '' }
        : { kind: 'mine', title: 'SPIKE SENDE', sub: 'A veya B alanına götür ve kur', hint: roomInfo.settings.spikeDrop ? '<kbd>X</kbd> ile bırak' : '' });
    } else hud.spikeInfo({ kind: 'info', title: `Spike: ${nameOf(spike.carrier)}`, sub: 'Takım arkadaşını koru' });
  } else if (spike.state === 'dropped' && atk) hud.spikeInfo({ kind: 'dropped', title: 'SPIKE YERDE', sub: 'Yanına git ve F ile al (radarda sarı kare)' });
  else hud.spikeInfo(null);
}

const _pv = new THREE.Vector3(), _sv = new THREE.Vector3();
// Görüş dışındaki karakterleri sahneden çıkar (çizim ve animasyon durur).
const _frus = new THREE.Frustum(), _pm = new THREE.Matrix4(), _cs = new THREE.Sphere();
function cullRemotes() {
  camera.updateMatrixWorld();
  _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frus.setFromProjectionMatrix(_pm);
  for (const r of remotes.values()) {
    const c = r.char; if (!c || !c.lastSt) continue;
    const p = c.root.position;
    _cs.center.set(p.x, p.y + 0.9, p.z); _cs.radius = 2.0; // yatan ceset ve silah dahil
    c.setInView(_frus.intersectsSphere(_cs), scene);
  }
}
// Rakip görüşte mi? Ekranın içinde ve kameradan göğsüne/başına giden ışın duvara çarpmıyor (100 ms'de bir yenilenir)
function enemyInSight(r, s, t) {
  if (r.sightT && t - r.sightT < 100) return r.inSight;
  r.sightT = t;
  r.inSight = false;
  const c = camera.position;
  for (const hy of [1.25, s.c ? 1.1 : 1.6]) {
    _sv.set(s.x, s.y + hy, s.z);
    const d = c.distanceTo(_sv);
    if (d > 90) break;
    _pv.copy(_sv).project(camera);
    if (_pv.z > 1 || Math.abs(_pv.x) > 1.02 || Math.abs(_pv.y) > 1.02) continue;
    const dir = [(_sv.x - c.x) / d, (_sv.y - c.y) / d, (_sv.z - c.z) / d];
    if (!raycastMap([c.x, c.y, c.z], dir, d - 0.2, MAP.solids) && !smokeBlocks(fx.activeSmokes(), [c.x, c.y, c.z], [_sv.x, _sv.y, _sv.z])) { r.inSight = true; break; }
  }
  return r.inSight;
}
function projectToScreen(x, y, z) {
  _pv.set(x, y, z).project(camera);
  if (_pv.z > 1 || _pv.z < -1) return null;
  return { x: (_pv.x * 0.5 + 0.5) * innerWidth, y: (-_pv.y * 0.5 + 0.5) * innerHeight };
}

// ------------------------------------------------ Ana döngü
let last = performance.now(), fpsAcc = 0, fpsN = 0, fpsT = 0;
function loop() {
  requestAnimationFrame(loop);
  const t = performance.now();
  let dt = (t - last) / 1000; last = t;
  if (dt > 0.05) dt = 0.05;
  if (!joined) return;
  if (pendingScale) { pixelScale = pendingScale; pendingScale = 0; renderer.setPixelRatio(pixelScale); renderer.setSize(innerWidth, innerHeight, false); }

  updateMovement(dt);
  updateWeapon(dt);
  sendState(false);
  updateFov();

  const rt = serverNow() - INTERP;
  const radarOthers = [];
  const smokeList = fx.activeSmokes();
  for (const r of remotes.values()) {
    const s = sampleRemote(r, rt);
    if (!s || !r.char) continue;
    let speed = 0, vy = 0;
    if (r.prev) {
      speed = Math.hypot(s.x - r.prev.x, s.z - r.prev.z) / dt; vy = (s.y - r.prev.y) / dt;
      if (speed > 1.2) r.moveYaw = Math.atan2(-(s.x - r.prev.x), -(s.z - r.prev.z));
    }
    r.speed += (speed - r.speed) * Math.min(1, dt * 10);
    r.prev = { x: s.x, y: s.y, z: s.z };
    r.cur = s; r.alive = s.alive;
    r.char.setWeapon(s.w);
    r.char.setProtected(s.alive && s.prot, t);
    const behindSmoke = smokeList.length && smokeBlocks(smokeList, [camera.position.x, camera.position.y, camera.position.z], [s.x, s.y + 1.3, s.z]);
    r.char.setOutline(!isFFA() && s.alive && isEnemy(r) && !behindSmoke, camera.position.distanceTo(r.char.root.position));
    if (r.char.tag) r.char.tag.visible = s.alive && !behindSmoke;
    r.char.update(dt, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, crouch: !!s.c, alive: s.alive, speed: r.speed, onGround: Math.abs(vy) < 0.6 });
    if (s.alive && r.speed > 3.0 && Math.abs(vy) < 0.6) {
      r.stepT -= dt;
      if (r.stepT <= 0) { const run = r.speed > 4.6; audio.step({ x: s.x, y: s.y + 0.1, z: s.z }, run ? 0.6 : 0.28); r.stepT = run ? 0.33 : 0.42; }
    }
    const enemy = isEnemy(r);
    // Kaos'ta "Haritada konumları göster" açıksa herkes takım renginde canlı görünür
    const showAll = isDM() && roomInfo && roomInfo.settings.showPositions;
    if (showAll) { if (s.alive) radarOthers.push({ x: s.x, z: s.z, team: r.team, alive: true, enemy: false }); }
    // kapalıyken: takım arkadaşları her zaman, rakipler yalnızca gerçekten görüşteyse (önünde + arada duvar yok)
    else if (!enemy || (s.alive && enemyInSight(r, s, t))) radarOthers.push({ x: s.x, z: s.z, team: r.team, alive: s.alive, enemy });
  }

  updateCamera(dt);
  cullRemotes();
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  audio.setListener(camera.position, fwd);

  const w = curW();
  const rk = reloading() ? (t - wst.reloadStart) / (wst.reloadEnd - wst.reloadStart) : null;
  vm.setWeapon(me.cur);
  vm.update({ dt, speed: hSpeed(), onGround: me.onGround, mouseDX, mouseDY, reloading: rk, scoped: scoped(), crouch: me.crouch, ads: w.ads && !w.ads.scope ? wst.adsK : 0 });
  mouseDX = mouseDY = 0;
  fx.update(dt);
  spikeView.update(spike, dt, serverNow());

  hud.vitals(me.hp, me.armor, me.alive ? (me.protectUntil - serverNow()) / 1000 : 0, maxHp());
  hud.hotbar(me, { nade: gearLeft('nade'), heal: gearLeft('heal'), smoke: gearLeft('smoke') });
  fx.updateSmokes(dt);
  updateNades(rt, dt);
  hud.updatePops(dt, projectToScreen);
  hud.dmBoard(isDM(), roster, me.id, isFFA());
  $('topbar').classList.toggle('dm', isDM());
  hud.weapon(me, rk);
  const mine = roster.find(p => p.id === me.id);
  const leader = roster.filter(p => p.id !== me.id).sort((a, b) => b.k - a.k)[0];
  hud.round(round, serverNow(), { myTeam: me.team, ffa: isFFA(), myKills: mine ? mine.k : 0, leader, spike });
  updateSpikeHud();
  const sp = spreadFor(w, { speed: hSpeed(), onGround: me.onGround, crouch: me.crouch, ads: adsForSpread(w), bloom: wst.bloom }, dynCross());
  const px = sp / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * (innerHeight / 2);
  hud.crosshair(px, w.melee);
  hud.scope(me.alive && scoped());
  $('crosshair').classList.toggle('hidden', !me.alive || scoped()); // izlerken ve dürbünde nişangah yok
  const showSpike = spike && spike.pos && (spike.state === 'planted' || (spike.state === 'dropped' && me.team === round.atk));
  const flip = !isDM() && round.phase !== 'warmup' ? me.team !== round.atk : me.team === 'B';
  radar.draw(me.alive ? { x: me.pos.x, z: me.pos.z, yaw: me.yaw } : null, radarOthers, flip,
    { sites: !isDM(), spike: showSpike ? { x: spike.pos[0], z: spike.pos[2], planted: spike.state === 'planted' } : null });

  renderer.clear();
  renderer.render(scene, camera);
  if (me.alive && !scoped()) vm.render(renderer);

  fpsAcc += dt; fpsN++;
  if (settings.res === 'auto' && t - fpsT > 1500) {
    const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; fpsT = t;
    let ns = pixelScale;
    if (fps < 50 && pixelScale > minScale) ns = Math.max(minScale, pixelScale - 0.1);
    else if (fps > 75 && pixelScale < maxScale) ns = Math.min(maxScale, pixelScale + 0.05);
    // çözünürlük değişimi bir sonraki karenin BAŞINDA uygulanır; çizimden sonra yapılırsa tuval temizlenir ve o kare siyah görünür
    if (ns !== pixelScale) pendingScale = ns;
  }
}

showPanel('pMain');
// Menüdeyken boşta: grafik motorunu kur ve son seçilen haritanın dokularını hazırla (odaya girişteki donmayı azaltır)
setTimeout(() => {
  const last = JSON.parse(localStorage.getItem('sz_setup_spike_bot') || 'null');
  pregenTextures(getMap(last && last.map), QUALITY);
  (window.requestIdleCallback || setTimeout)(() => { try { init3D(); } catch (e) { console.error(e); } });
}, 800);
showMenu(true);
connect();
if (location.search.includes('debug')) window.sz = { me, wst, remotes, get camera() { return camera; }, get round() { return round; }, get spike() { return spike; }, get renderer() { return renderer; }, pause() { showMenu(true); }, get ui() { return ui; }, get scene() { return scene; }, get fx() { return fx; }, get map() { return MAP; }, send, input(o) { if ('locked' in o) locked = o.locked; if ('rmb' in o) rmbDown = o.rmb; if ('lmb' in o) mouseDown = o.lmb; } };
