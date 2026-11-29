// Ana menüde dönen karakter önizlemesi
import * as THREE from 'three';
import { Character } from './characters.js';

export class Preview {
  constructor(canvas, isVisible) {
    this.canvas = canvas; this.isVisible = isVisible;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);
    this.camera.position.set(0, 1.05, 5.6); this.camera.lookAt(0, 0.98, 0);
    this.scene.add(new THREE.HemisphereLight(0xdde8ff, 0x3a3530, 1.6));
    const key = new THREE.DirectionalLight(0xffeedd, 2.4); key.position.set(2, 3, 3); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x6effa0, 1.6); rim.position.set(-2, 2, -3); this.scene.add(rim);
    this.chars = {}; this.gender = 'm'; this.rot = 0.5; this.drag = null; this.t = 0;
    canvas.addEventListener('pointerdown', e => { this.drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (this.drag != null) { this.rot += (e.clientX - this.drag) * 0.012; this.drag = e.clientX; } });
    canvas.addEventListener('pointerup', () => { this.drag = null; });
    for (const g of ['m', 'f']) {
      const c = new Character('A', g); c.setWeapon(g === 'm' ? 'ranger' : 'viper');
      this.scene.add(c.root); this.chars[g] = c;
    }
    this.set(this.gender);
    let last = performance.now();
    const loop = () => {
      requestAnimationFrame(loop);
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!this.isVisible()) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      if (canvas.width !== Math.round(w * this.renderer.getPixelRatio())) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
      if (this.drag == null) this.rot += dt * 0.5;
      this.t += dt;
      const c = this.chars[this.gender];
      if (c) c.update(dt, { x: 0, y: 0, z: 0, yaw: this.rot, pitch: Math.sin(this.t * 0.8) * 0.12, crouch: false, alive: true, speed: 0, onGround: true });
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }
  set(g) {
    this.gender = g;
    for (const [k, c] of Object.entries(this.chars)) c.root.visible = k === g;
  }
}
