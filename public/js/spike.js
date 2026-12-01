// Spike modeli, bip sesi, patlama ve alan işaretleri
import * as THREE from 'three';
import { glowTexture } from './textures.js';

export class SpikeView {
  constructor(scene, audio) {
    this.scene = scene; this.audio = audio;
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.7, roughness: 0.35 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.34, 20), metal); body.position.y = 0.17; g.add(body);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.08, 16), metal); cap.position.y = 0.38; g.add(cap);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xff3020 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 8, 28), this.ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.24; g.add(ring);
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.3, 0.1), metal);
      fin.position.set(Math.cos(i * Math.PI / 2) * 0.16, 0.15, Math.sin(i * Math.PI / 2) * 0.16); fin.rotation.y = -i * Math.PI / 2; g.add(fin);
    }
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff3020, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.glow.scale.set(0.8, 0.8, 1); this.glow.position.y = 0.42; g.add(this.glow);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    g.scale.setScalar(1.3); // biraz büyük: uzaktan da seçilsin
    g.visible = false; scene.add(g);
    this.g = g; this.nextBeep = 0; this.blink = 0;
    // patlama
    this.boomMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.boomMesh.visible = false; scene.add(this.boomMesh);
    this.boomT = -1;
  }

  update(s, dt, nowS) {
    const vis = s && (s.state === 'dropped' || s.state === 'planted' || s.state === 'defused');
    this.g.visible = !!vis;
    if (vis) {
      // yere düşen / atılan spike: bırakıldığı yükseklikten yer çekimiyle zemine iner
      const key = s.state + ':' + s.pos.join(',');
      if (key !== this.fallKey) {
        this.fallKey = key;
        this.fallY = s.state === 'dropped' && s.fy != null && s.fy > s.pos[1] + 0.05 ? s.fy : null; this.fallV = 0;
      }
      let y = s.pos[1];
      if (this.fallY != null) {
        this.fallV -= 18 * dt; this.fallY += this.fallV * dt;
        if (this.fallY <= s.pos[1]) this.fallY = null; else y = this.fallY;
      }
      this.g.position.set(s.pos[0], y, s.pos[2]);
      this.g.rotation.y += dt * (s.state === 'dropped' ? 1 : 0);
      if (s.state === 'planted') {
        const left = Math.max(0, (s.explodeAt - nowS) / 1000);
        const iv = left > 20 ? 1 : left > 10 ? 0.5 : left > 5 ? 0.25 : 0.12;
        if (nowS >= this.nextBeep) { this.nextBeep = nowS + iv * 1000; this.blink = 1; this.audio.beep({ x: s.pos[0], y: s.pos[1] + 0.3, z: s.pos[2] }, left < 5); }
      } else this.blink = s.state === 'dropped' ? 0.4 + Math.sin(nowS / 300) * 0.3 : 0;
      this.blink = Math.max(0, this.blink - dt * 4);
      this.glow.material.opacity = 0.25 + this.blink * 0.75;
      this.ringMat.color.setRGB(0.4 + this.blink * 0.6, 0.08, 0.05);
    }
    if (this.boomT >= 0) {
      this.boomT += dt;
      const k = this.boomT / 1.4;
      this.boomMesh.scale.setScalar(1 + k * 15);
      this.boomMesh.material.opacity = Math.max(0, 1 - k);
      if (k >= 1) { this.boomT = -1; this.boomMesh.visible = false; }
    }
  }

  boom(pos) {
    this.boomMesh.position.set(pos[0], pos[1] + 0.5, pos[2]);
    this.boomMesh.visible = true; this.boomT = 0;
    this.audio.boom({ x: pos[0], y: pos[1], z: pos[2] });
  }
}

function letterTexture(letter) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,200,40,.85)'; g.lineWidth = 14;
  g.strokeRect(14, 14, 228, 228);
  g.fillStyle = 'rgba(255,200,40,.9)'; g.font = 'bold 190px Bahnschrift, Segoe UI, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(letter, 128, 140);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// alan işaretleri tek grupta (alanlar yeniden seçilince kaldırılıp yeniden eklenir)
export function addSiteMarkers(scene, MAP) {
  const root = new THREE.Group(); scene.add(root);
  scene = root;
  for (const s of MAP.sites) {
    // zemin harfi
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({ map: letterTexture(s.id), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.x = -Math.PI / 2; m.position.set(s.center[0], 0.015, s.center[2]); scene.add(m);
    // alan sınırı çizgisi
    const w = s.max[0] - s.min[0], d = s.max[2] - s.min[2];
    const mat = new THREE.MeshBasicMaterial({ color: 0xffc828, transparent: true, opacity: 0.55, depthWrite: false });
    const strips = [[w, 0.12, s.min[0] + w / 2, s.min[2]], [w, 0.12, s.min[0] + w / 2, s.max[2]], [0.12, d, s.min[0], s.min[2] + d / 2], [0.12, d, s.max[0], s.min[2] + d / 2]];
    for (const [sw, sd, x, z] of strips) {
      const st = new THREE.Mesh(new THREE.PlaneGeometry(sw, sd), mat);
      st.rotation.x = -Math.PI / 2; st.position.set(x, 0.012, z); scene.add(st);
    }
  }
  return root;
}
