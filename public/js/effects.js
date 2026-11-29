// Mermi izleri, delikler, kıvılcım/kan parçacıkları, namlu alevi
import * as THREE from 'three';
import { bulletHoleTexture, flashTexture } from './textures.js';
import { smokeShape, smokeReach } from '/shared/physics.js';

export class Effects {
  constructor(scene, quality = 'mid') {
    this.scene = scene;
    // izler
    const tg = new THREE.BoxGeometry(1, 1, 1); tg.translate(0, 0, 0.5); // lookAt +Z'yi hedefe çevirir
    this.tracers = [];
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false; m.frustumCulled = false; scene.add(m);
      this.tracers.push({ m, life: 0 });
    }
    this.ti = 0;
    // delikler
    const hg = new THREE.PlaneGeometry(0.09, 0.09);
    const hm = new THREE.MeshBasicMaterial({ map: bulletHoleTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.holes = [];
    for (let i = 0; i < 120; i++) { const m = new THREE.Mesh(hg, hm); m.visible = false; m.matrixAutoUpdate = false; scene.add(m); this.holes.push(m); }
    this.hi = 0;
    // parçacıklar
    this.N = 400;
    const g = new THREE.BufferGeometry();
    this.pp = new Float32Array(this.N * 3).fill(-999);
    this.pc = new Float32Array(this.N * 3);
    this.pv = new Float32Array(this.N * 3);
    this.pl = new Float32Array(this.N);
    this.pg = new Float32Array(this.N);
    g.setAttribute('position', new THREE.BufferAttribute(this.pp, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.pc, 3));
    const dc = document.createElement('canvas'); dc.width = dc.height = 32;
    const dg = dc.getContext('2d'); dg.fillStyle = '#fff'; dg.beginPath(); dg.arc(16, 16, 14, 0, Math.PI * 2); dg.fill();
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.05, vertexColors: true, transparent: true, depthWrite: false, map: new THREE.CanvasTexture(dc), alphaTest: 0.4 })); // yuvarlak damlalar
    this.points.frustumCulled = false; scene.add(this.points);
    this.pi = 0;
    // uzak namlu alevleri
    this.flashes = [];
    const fm = new THREE.SpriteMaterial({ map: flashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    for (let i = 0; i < 12; i++) { const s = new THREE.Sprite(fm); s.visible = false; s.scale.set(0.45, 0.45, 1); scene.add(s); this.flashes.push({ s, life: 0 }); }
    this.fi = 0;
    this.booms = [];
    const bm = new THREE.SphereGeometry(1, 20, 14);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(bm, new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false; scene.add(m); this.booms.push({ m, t: -1 });
    }
    this.bi = 0;
    this.light = new THREE.PointLight(0xffb860, 0, 9, 2);
    if (quality !== 'low') scene.add(this.light); // düşükte namlu ışığı yok (her pikselde ışık hesabı kalkar)
    this.lightT = 0;
    this._v = new THREE.Vector3(); this._n = new THREE.Vector3();
  }

  tracer(from, to, chance = 1) {
    if (Math.random() > chance) return;
    const t = this.tracers[this.ti++ % this.tracers.length];
    const len = from.distanceTo(to);
    if (len < 1) return;
    t.m.position.copy(from);
    t.m.lookAt(to);
    t.m.scale.set(0.012, 0.012, len);
    t.m.visible = true; t.m.material.opacity = 0.85; t.life = 0.07;
  }

  hole(p, n) {
    const m = this.holes[this.hi++ % this.holes.length];
    this._n.set(n[0], n[1], n[2]);
    m.position.set(p[0] + n[0] * 0.004, p[1] + n[1] * 0.004, p[2] + n[2] * 0.004);
    m.lookAt(m.position.x + n[0], m.position.y + n[1], m.position.z + n[2]);
    m.rotateZ(Math.random() * 6.28);
    const s = 0.8 + Math.random() * 0.5; m.scale.set(s, s, 1);
    m.updateMatrix(); m.visible = true;
  }

  burst(p, n, kind) {
    const count = kind === 'blood' ? 14 : 9;
    for (let k = 0; k < count; k++) {
      const i = this.pi++ % this.N;
      this.pp[i * 3] = p[0]; this.pp[i * 3 + 1] = p[1]; this.pp[i * 3 + 2] = p[2];
      const sp = kind === 'blood' ? 1.6 : 3;
      this.pv[i * 3] = (n[0] + (Math.random() - 0.5) * 1.4) * sp;
      this.pv[i * 3 + 1] = (n[1] + Math.random() * 0.9) * sp;
      this.pv[i * 3 + 2] = (n[2] + (Math.random() - 0.5) * 1.4) * sp;
      this.pl[i] = 0.3 + Math.random() * 0.35;
      this.pg[i] = kind === 'spark' ? 4 : 9;
      let c;
      if (kind === 'blood') c = [0.55 + Math.random() * 0.2, 0.02, 0.02];
      else if (kind === 'spark' && k < 3) c = [1, 0.8, 0.4];
      else { const v = 0.45 + Math.random() * 0.25; c = [v, v * 0.95, v * 0.88]; }
      this.pc[i * 3] = c[0]; this.pc[i * 3 + 1] = c[1]; this.pc[i * 3 + 2] = c[2];
    }
  }

  muzzleFlash(pos) {
    const f = this.flashes[this.fi++ % this.flashes.length];
    f.s.position.copy(pos); f.s.visible = true; f.life = 0.05;
    f.s.material.rotation = Math.random() * 6.28;
    this.light.position.copy(pos); this.light.intensity = 6; this.lightT = 0.05;
  }

  explosion(p) {
    const b = this.booms[this.bi++ % this.booms.length];
    b.m.position.set(p[0], p[1], p[2]); b.m.visible = true; b.t = 0;
    for (let k = 0; k < 4; k++) this.burst(p, [0, 1, 0], k % 2 ? 'spark' : 'dust');
    this.light.position.set(p[0], p[1] + 0.5, p[2]); this.light.intensity = 60; this.light.distance = 22; this.lightT = 0.22;
    for (let k = 0; k < 3; k++) this.burst(p, [0, 1, 0], 'spark');
  }

  localFlash(pos) { this.light.position.copy(pos); this.light.intensity = 5; this.lightT = 0.04; }

  update(dt) {
    for (const t of this.tracers) if (t.life > 0) { t.life -= dt; t.m.material.opacity = Math.max(0, t.life / 0.07) * 0.85; if (t.life <= 0) t.m.visible = false; }
    for (const f of this.flashes) if (f.life > 0) { f.life -= dt; if (f.life <= 0) f.s.visible = false; }
    if (this.lightT > 0) { this.lightT -= dt; if (this.lightT <= 0) { this.light.intensity = 0; this.light.distance = 9; } }
    for (const b of this.booms) if (b.t >= 0) {
      b.t += dt; const k = b.t / 0.55;
      b.m.scale.setScalar(0.5 + k * 7); b.m.material.opacity = Math.max(0, 1 - k);
      if (k >= 1) { b.t = -1; b.m.visible = false; }
    }
    let any = false;
    for (let i = 0; i < this.N; i++) {
      if (this.pl[i] <= 0) continue;
      any = true;
      this.pl[i] -= dt;
      if (this.pl[i] <= 0) { this.pp[i * 3 + 1] = -999; continue; }
      this.pv[i * 3 + 1] -= this.pg[i] * dt;
      this.pp[i * 3] += this.pv[i * 3] * dt; this.pp[i * 3 + 1] += this.pv[i * 3 + 1] * dt; this.pp[i * 3 + 2] += this.pv[i * 3 + 2] * dt;
    }
    if (any || this._any) this.points.geometry.attributes.position.needsUpdate = true, this.points.geometry.attributes.color.needsUpdate = true;
    this._any = any;
  }

  // ---- sis bulutları
  smoke(id, pos, r, untilLocal, boxes) {
    if (!this.smokeTex) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      this.smokeTex = new THREE.CanvasTexture(c);
      this.smokes = [];
    }
    // bulut merkezi (sunucudaki ile aynı) ve duvarlara göre şekli
    const cy = r * 0.45;
    const reach = boxes ? smokeShape(pos[0], pos[1] + cy, pos[2], r, boxes) : null;
    const grp = new THREE.Group(); grp.position.set(pos[0], pos[1], pos[2]);
    const parts = [];
    for (let i = 0; i < 24; i++) {
      const m = new THREE.SpriteMaterial({ map: this.smokeTex, color: new THREE.Color().setHSL(0.58, 0.05, 0.72 + Math.random() * 0.12), transparent: true, depthWrite: false, opacity: 0 });
      const s = new THREE.Sprite(m);
      // rastgele yön; parça merkezi duvara varmadan durur, boyu da duvara olan payla sınırlı
      const a = Math.random() * Math.PI * 2, el = (Math.random() - 0.45) * 1.3;
      const dx = Math.cos(a) * Math.cos(el), dy = Math.sin(el), dz = Math.sin(a) * Math.cos(el);
      const lim = smokeReach(reach, r, dx, dy, dz);
      const rr = Math.min(Math.sqrt(Math.random()) * r * 0.8, Math.max(0, lim - 0.6));
      s.position.set(dx * rr, Math.max(0.5, cy + dy * rr), dz * rr);
      let sc = r * (0.9 + Math.random() * 0.7);
      sc = Math.min(sc, Math.max(1.4, (lim - rr) * 2 + 1.2));
      s.scale.set(sc, sc, 1);
      m.rotation = Math.random() * 6.28;
      grp.add(s); parts.push({ s, spin: (Math.random() - 0.5) * 0.2, base: sc });
    }
    this.scene.add(grp);
    this.smokes.push({ id, grp, parts, born: performance.now(), until: untilLocal, r, reach, pos: { x: pos[0], y: pos[1] + r * 0.45, z: pos[2] } });
  }

  // görüş testi için aktif sis listesi (dünya koordinatı)
  activeSmokes() { return (this.smokes || []).filter(s => s.alpha > 0.35).map(s => ({ x: s.pos.x, y: s.pos.y, z: s.pos.z, r: s.r, reach: s.reach })); }

  updateSmokes(dt) {
    if (!this.smokes) return;
    const now = performance.now();
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      const age = (now - s.born) / 1000, left = (s.until - now) / 1000;
      s.alpha = Math.min(1, age / 1.2) * Math.max(0, Math.min(1, left / 2));
      const grow = 0.6 + 0.4 * Math.min(1, age / 1.5);
      for (const p of s.parts) { p.s.material.opacity = 0.92 * s.alpha; p.s.material.rotation += p.spin * dt; p.s.scale.setScalar(p.base * grow); }
      if (left <= 0) { this.scene.remove(s.grp); for (const p of s.parts) p.s.material.dispose(); this.smokes.splice(i, 1); }
    }
  }

  clearSmokes() { if (!this.smokes) return; for (const s of this.smokes) this.scene.remove(s.grp); this.smokes.length = 0; }

  clearHoles() { for (const h of this.holes) h.visible = false; }
}
