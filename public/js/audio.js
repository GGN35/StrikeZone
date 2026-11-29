// Sentezlenmiş sesler (WebAudio) - dosya gerektirmez
import { WEAPONS } from '/shared/weapons.js';

export class Audio {
  constructor() { this.ctx = null; this.volume = 0.8; }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    this.ctx = new C();
    // Miks: silahlar kendi (kısık + sıkıştırılmış) kanalında, diğer efektler ayrı kanalda.
    // Ana çıkışta yalnızca hafif bir sınırlayıcı var, böylece silah tepeleri diğer sesleri bastırmaz.
    const C2 = (th, knee, ratio, atk, rel) => { const c = this.ctx.createDynamicsCompressor(); c.threshold.value = th; c.knee.value = knee; c.ratio.value = ratio; c.attack.value = atk; c.release.value = rel; return c; };
    this.master = this.ctx.createGain(); this.master.gain.value = this.volume;
    const limiter = C2(-2, 0, 20, 0.002, 0.12);
    this.master.connect(limiter); limiter.connect(this.ctx.destination);
    this.gunBus = this.ctx.createGain(); this.gunBus.gain.value = 0.42;
    const gunComp = C2(-20, 8, 4, 0.003, 0.18);
    this.gunBus.connect(gunComp); gunComp.connect(this.master);
    this.fxBus = this.ctx.createGain(); this.fxBus.gain.value = 1.0;
    this.fxBus.connect(this.master);
    const len = this.ctx.sampleRate * 1.2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // basit yankı
    this.verb = this.ctx.createConvolver();
    const ir = this.ctx.createBuffer(2, this.ctx.sampleRate * 0.9, this.ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 3.2) * 0.5; }
    this.verb.buffer = ir;
    this.verbGain = this.ctx.createGain(); this.verbGain.gain.value = 0.16;
    this.verb.connect(this.verbGain); this.verbGain.connect(this.master);
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  setListener(pos, fwd) {
    if (!this.ctx) return;
    const L = this.ctx.listener, t = this.ctx.currentTime;
    if (L.positionX) {
      L.positionX.setValueAtTime(pos.x, t); L.positionY.setValueAtTime(pos.y, t); L.positionZ.setValueAtTime(pos.z, t);
      L.forwardX.setValueAtTime(fwd.x, t); L.forwardY.setValueAtTime(fwd.y, t); L.forwardZ.setValueAtTime(fwd.z, t);
      L.upX.setValueAtTime(0, t); L.upY.setValueAtTime(1, t); L.upZ.setValueAtTime(0, t);
    } else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
  }

  out(pos, gain = 1, bus = 'fx') {
    const g = this.ctx.createGain(); g.gain.value = gain;
    const dest = bus === 'gun' ? this.gunBus : this.fxBus;
    if (pos) {
      const p = this.ctx.createPanner();
      p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 3; p.rolloffFactor = 1.1; p.maxDistance = 200;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
      g.connect(p); p.connect(dest); p.connect(this.verb);
    } else { g.connect(dest); g.connect(this.verb); }
    return g;
  }

  noiseHit(dest, t, dur, type, freq, q, vol, attack = 0.001) {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.5, dur + 0.05);
  }

  tone(dest, t, f0, f1, dur, vol, type = 'sine') {
    const o = this.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
  }

  shot(wid, pos) {
    if (!this.ctx) return;
    const w = WEAPONS[wid]; const t = this.ctx.currentTime;
    if (w.melee) { const d = this.out(pos, 0.5); this.noiseHit(d, t, 0.12, 'bandpass', 2500, 1.5, 0.5, 0.03); return; }
    const s = w.sound;
    const d = this.out(pos, s.vol * (pos ? 1.0 : 0.8), 'gun');
    this.noiseHit(d, t, s.len, 'lowpass', s.f, 0.8, 0.9);
    this.noiseHit(d, t, 0.05, 'highpass', 3500, 0.7, 0.5);
    this.tone(d, t, 140 * (1 + Math.random() * 0.1), 38, 0.09 + s.thump * 0.06, 0.9 * s.thump);
    if (!pos) this.tone(d, t + 0.04, 3200, 2600, 0.03, 0.04, 'square'); // mekanik tık
  }

  step(pos, vol = 0.35) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const d = this.out(pos, vol);
    this.noiseHit(d, t, 0.07, 'bandpass', 380 + Math.random() * 300, 1.2, 0.8, 0.004);
    this.noiseHit(d, t + 0.01, 0.04, 'highpass', 2800, 0.6, 0.12, 0.002);
  }

  impact(pos, flesh) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const d = this.out(pos, 0.35);
    if (flesh) this.noiseHit(d, t, 0.09, 'lowpass', 700, 1, 0.8);
    else { this.noiseHit(d, t, 0.05, 'bandpass', 1800 + Math.random() * 1500, 2, 0.6); }
  }

  beep(pos, fast) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, d = this.out(pos, fast ? 0.7 : 0.55);
    this.tone(d, t, fast ? 2100 : 1750, fast ? 2100 : 1750, 0.09, 0.5, 'square');
  }

  // Kafadan vuruş: kısa, parlak, rastgele perdeli "tın" (deneyim küresi tadında)
  xp(delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, d = this.out(null, 0.5);
    const f = 1500 + Math.random() * 700;
    this.tone(d, t, f, f * 1.02, 0.09, 0.35, 'sine');
    this.tone(d, t + 0.045, f * 1.5, f * 1.52, 0.12, 0.25, 'sine');
    this.tone(d, t, f * 3, f * 3, 0.04, 0.05, 'triangle');
  }

  nadeBeep(pos, k) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, d = this.out(pos, 0.55);
    const f = 1500 + k * 900;
    this.tone(d, t, f, f, 0.06, 0.45, 'square');
  }

  whoosh(pos) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, d = this.out(pos, 0.5);
    this.noiseHit(d, t, 0.25, 'bandpass', 900, 0.8, 0.5, 0.06);
    this.tone(d, t + 0.02, 2600, 2400, 0.03, 0.08, 'square');
  }

  healSound() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, d = this.out(null, 0.45);
    [660, 880, 1100, 1320].forEach((f, i) => this.tone(d, t + i * 0.06, f, f, 0.18, 0.18, 'triangle'));
  }

  boom(pos, scale = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, d = this.out(pos, 2.2 * scale, 'gun');
    this.noiseHit(d, t, 2.2, 'lowpass', 500, 0.7, 1, 0.01);
    this.noiseHit(d, t, 0.6, 'lowpass', 2500, 0.7, 0.8, 0.005);
    this.tone(d, t, 90, 25, 1.6, 1);
  }

  // Hasar alma: tok vuruş + kısa et "şap" sesi + düşük sarsıntı; hasar büyüdükçe daha yüksek
  hurt(dmg = 20) {
    if (!this.ctx) return;
    // silah kanalından, Ranger atış sesinin %85'i seviyesinde (atış: vol 0.9 x 0.8 = 0.72)
    const t = this.ctx.currentTime;
    const d = this.out(null, 0.72 * 0.85, 'gun');
    this.tone(d, t, 170, 55, 0.18, 0.9, 'sine');
    this.noiseHit(d, t, 0.12, 'lowpass', 1100, 0.9, 0.75, 0.002);
    this.noiseHit(d, t, 0.05, 'bandpass', 2600, 2.5, 0.45, 0.001);
    this.tone(d, t + 0.02, 420, 300, 0.07, 0.18, 'triangle');
  }

  // Silah mekanik sesleri (şarjör çıkar/tak, sürgü, boş tetik) — efekt kanalında, adım/isabet sesleriyle aynı seviyede
  mech(kind) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, d = this.out(null, 0.85);
    switch (kind) {
      case 'magOut':
        this.noiseHit(d, t, 0.06, 'bandpass', 1800, 2, 0.5, 0.002);
        this.tone(d, t, 900, 600, 0.05, 0.3, 'square');
        break;
      case 'magIn':
        this.noiseHit(d, t, 0.08, 'lowpass', 800, 1, 0.7, 0.002);
        this.tone(d, t, 230, 120, 0.07, 0.5, 'triangle');
        this.tone(d, t + 0.01, 2600, 2400, 0.025, 0.3, 'square');
        break;
      case 'bolt':
        this.noiseHit(d, t, 0.05, 'bandpass', 3000, 2, 0.55, 0.001);
        this.tone(d, t, 1400, 900, 0.04, 0.35, 'square');
        this.noiseHit(d, t + 0.08, 0.05, 'bandpass', 2400, 2, 0.5, 0.001);
        this.tone(d, t + 0.08, 1100, 800, 0.04, 0.3, 'square');
        break;
      case 'empty':
        this.tone(d, t, 2200, 1900, 0.035, 0.45, 'square');
        this.noiseHit(d, t, 0.025, 'highpass', 4000, 0.7, 0.35, 0.001);
        break;
    }
  }

  ui(kind) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, d = this.out(null, 0.5);
    switch (kind) {
      case 'hit': this.tone(d, t, 1600, 1500, 0.05, 0.25, 'triangle'); break;
      case 'head': this.tone(d, t, 2400, 2300, 0.09, 0.32, 'triangle'); this.tone(d, t, 3600, 3500, 0.06, 0.12); break;
      case 'kill': this.tone(d, t, 880, 860, 0.08, 0.3, 'triangle'); this.tone(d, t + 0.07, 1320, 1300, 0.12, 0.25, 'triangle'); break;
      case 'hurt': this.noiseHit(d, t, 0.15, 'lowpass', 400, 1, 0.6); break;
      case 'reload': this.tone(d, t, 900, 700, 0.04, 0.12, 'square'); this.tone(d, t + 0.25, 600, 500, 0.05, 0.12, 'square'); break;
      case 'reloadEnd': this.tone(d, t, 1200, 900, 0.04, 0.14, 'square'); break;
      case 'empty': this.tone(d, t, 2000, 1800, 0.02, 0.15, 'square'); break;
      case 'buy': this.tone(d, t, 700, 1000, 0.08, 0.15, 'triangle'); break;
      case 'deny': this.tone(d, t, 300, 250, 0.12, 0.2, 'square'); break;
      case 'round': this.tone(d, t, 520, 520, 0.18, 0.25, 'triangle'); this.tone(d, t + 0.2, 780, 780, 0.3, 0.25, 'triangle'); break;
      case 'go': this.tone(d, t, 660, 660, 0.12, 0.3, 'sawtooth'); this.tone(d, t + 0.12, 990, 990, 0.25, 0.25, 'sawtooth'); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => this.tone(d, t + i * 0.12, f, f, 0.3, 0.2, 'triangle')); break;
      case 'lose': [440, 370, 311].forEach((f, i) => this.tone(d, t + i * 0.16, f, f, 0.35, 0.2, 'triangle')); break;
      case 'tick': this.tone(d, t, 1000, 1000, 0.03, 0.1, 'square'); break;
      case 'scope': this.noiseHit(d, t, 0.05, 'bandpass', 3000, 3, 0.2); break;
      case 'plant': this.tone(d, t, 600, 600, 0.06, 0.2, 'square'); this.tone(d, t + 0.1, 900, 900, 0.06, 0.2, 'square'); break;
      case 'spike': [880, 660, 880].forEach((f, i) => this.tone(d, t + i * 0.13, f, f, 0.12, 0.25, 'square')); break;
      case 'swap': this.noiseHit(d, t, 0.08, 'bandpass', 1500, 2, 0.25, 0.01); break;
      case 'spikeDrop': [988, 740, 988, 740].forEach((f, i) => this.tone(d, t + i * 0.11, f, f * 0.98, 0.09, 0.3, 'square')); break;
      case 'spikePick': [740, 988, 1245].forEach((f, i) => this.tone(d, t + i * 0.1, f, f, 0.1, 0.3, 'square')); break;
      case 'jumpland': this.noiseHit(d, t, 0.1, 'lowpass', 300, 1, 0.5); break;
    }
  }
}
