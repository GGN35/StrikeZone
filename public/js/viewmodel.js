// Birinci şahıs silah + eller (ayrı sahne, duvara girmez)
import * as THREE from 'three';
import { makeGun } from './guns.js';
import { fpArmTexture } from './characters.js';
import { flashTexture } from './textures.js';
import { WEAPONS } from '/shared/weapons.js';

const HOLD = {
  knife:    { p: [0.2, -0.2, -0.36], r: [0.1, 0.25, -0.35] },
  p9:       { p: [0.17, -0.17, -0.38], r: [0, 0, 0] },
  hammer:   { p: [0.17, -0.18, -0.4], r: [0, 0, 0] },
  viper:    { p: [0.16, -0.17, -0.36], r: [0, 0, 0] },
  breacher: { p: [0.15, -0.16, -0.36], r: [0, 0, 0] },
  ranger:   { p: [0.15, -0.16, -0.34], r: [0, 0, 0] },
  longbow:  { p: [0.15, -0.17, -0.33], r: [0, 0, 0] },
};

// Birinci şahıs blok kol: el ucu (−Y) kabzada, kol omuza doğru uzanır
const ARM_W = 0.075, ARM_L = 0.34; // 4 x 18 piksellik doku => kare pikseller
const armGeo = new THREE.BoxGeometry(ARM_W, ARM_L, ARM_W);
const _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
function blockArm(mat, at, toward) {
  const m = new THREE.Mesh(armGeo, mat);
  _d.set(...toward).normalize();
  m.quaternion.setFromUnitVectors(_up, _d);
  m.position.set(...at).addScaledVector(_d, ARM_L / 2 - 0.03); // el kabzayı biraz geçer
  return m;
}

export class ViewModel {
  constructor(aspect, team) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.01, 10);
    this.scene.add(new THREE.HemisphereLight(0xdde8ff, 0x5a4a3a, 1.4));
    const d = new THREE.DirectionalLight(0xffe6c8, 2.0); d.position.set(0.6, 1, 0.3); this.scene.add(d);
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.holder = new THREE.Group(); this.root.add(this.holder);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.flash.visible = false; this.flash.scale.set(0.16, 0.16, 1);
    this.scene.add(this.flash);
    this.team = team || 'A'; this.gender = 'm';
    this.id = null;
    this.t = 0; this.kick = 0; this.kickRot = 0; this.draw = 0; this.reloadK = 0; this.swing = 0;
    this.sway = new THREE.Vector2(); this.bob = 0; this.flashT = 0; this.land = 0;
  }

  setTeam(team) { if (team !== this.team) { this.team = team; const id = this.id; this.id = null; if (id) this.setWeapon(id); } }
  setChar(g) { g = g === 'f' ? 'f' : 'm'; if (g !== this.gender) { this.gender = g; const id = this.id; this.id = null; if (id) this.setWeapon(id); } }

  setWeapon(id) {
    if (this.id === id) return;
    this.id = id;
    this.holder.clear();
    const gun = makeGun(id);
    this.gun = gun;
    this.holder.add(gun);
    // blok kollar: karakterin kendi dokusu (takım rengi kolluk / kızda kısa kol + ten), el kabzada
    const armMat = new THREE.MeshStandardMaterial({ map: fpArmTexture(this.gender, this.team), roughness: 0.85 });
    const grip = gun.userData.grip, fore = gun.userData.fore;
    gun.add(blockArm(armMat, grip, [0.07, -0.16, 0.32]));
    if (fore) gun.add(blockArm(armMat, fore, [-0.2, -0.2, 0.36]));
    gun.traverse(o => { if (o.isMesh) o.castShadow = false; });
    const h = HOLD[id] || HOLD.p9;
    this.base = h;
    this.draw = 1;
  }

  fire(melee) {
    if (melee) { this.swing = 1; return; }
    this.kick = Math.min(1.5, this.kick + 1);
    this.kickRot = Math.min(1.5, this.kickRot + 1);
    this.flashT = 0.05;
    this.flash.material.rotation = Math.random() * Math.PI * 2;
    const s = this.id === 'breacher' || this.id === 'longbow' || this.id === 'hammer' ? 0.24 : 0.16;
    this.flash.scale.set(s, s, 1);
  }

  muzzleWorld(out) { return this.gun.userData.muzzle.getWorldPosition(out); }

  // o: {dt, speed, onGround, mouseDX, mouseDY, reloading(0..1|null), scoped, crouch}
  update(o) {
    const dt = o.dt; this.t += dt;
    const b = this.base || HOLD.p9;
    this.sway.x += (-o.mouseDX * 0.00025 - this.sway.x) * Math.min(1, dt * 10);
    this.sway.y += (o.mouseDY * 0.00025 - this.sway.y) * Math.min(1, dt * 10);
    this.sway.clampScalar(-0.04, 0.04);
    const mv = Math.min(1, o.speed / 5.4) * (o.onGround ? 1 : 0.2);
    this.bob += dt * (6 + o.speed * 1.2) * (mv > 0.05 ? 1 : 0);
    const bx = Math.sin(this.bob) * 0.012 * mv, by = -Math.abs(Math.cos(this.bob)) * 0.012 * mv;
    const idle = Math.sin(this.t * 1.6) * 0.002;
    this.kick = Math.max(0, this.kick - dt * 9);
    this.kickRot = Math.max(0, this.kickRot - dt * 7);
    this.draw = Math.max(0, this.draw - dt * 3.2);
    this.swing = Math.max(0, this.swing - dt * 3.5);
    const rl = o.reloading == null ? 0 : Math.sin(Math.min(1, o.reloading) * Math.PI);
    this.reloadK += (rl - this.reloadK) * Math.min(1, dt * 12);
    const heavy = this.id === 'breacher' || this.id === 'longbow' ? 1.6 : this.id === 'hammer' ? 1.4 : 1;

    const p = this.holder.position, r = this.holder.rotation;
    const ak = o.ads || 0, wd = WEAPONS[this.id], ap = wd && wd.ads && wd.ads.pos;
    const calm = 1 - ak * 0.85;
    const bp = ap ? [b.p[0] + (ap[0] - b.p[0]) * ak, b.p[1] + (ap[1] - b.p[1]) * ak, b.p[2] + (ap[2] - b.p[2]) * ak] : b.p;
    p.set(bp[0] + (bx + this.sway.x) * calm, bp[1] + (by + this.sway.y) * calm + idle * calm - this.draw * 0.25 - this.reloadK * 0.08 - (o.crouch ? 0.01 : 0),
      bp[2] + this.kick * 0.035 * heavy * (1 - ak * 0.5));
    r.set(b.r[0] + this.kickRot * 0.06 * heavy * (1 - ak * 0.6) - this.draw * 0.6 - this.reloadK * 0.5, b.r[1] + this.sway.x * 1.5 * calm, b.r[2] + this.reloadK * 0.6);
    if (this.id === 'knife' && this.swing > 0) {
      const s = Math.sin((1 - this.swing) * Math.PI);
      p.x -= s * 0.14; p.z -= s * 0.14; r.y += s * 1.1; r.x -= s * 0.3;
    }
    this.holder.visible = !o.scoped;

    if (this.flashT > 0) {
      this.flashT -= dt;
      this.flash.visible = !o.scoped;
      this.holder.updateMatrixWorld(true);
      this.muzzleWorld(this.flash.position);
    } else this.flash.visible = false;
  }

  render(renderer) {
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }
}
