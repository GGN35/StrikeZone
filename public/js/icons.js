// Envanter barı ikonları: silah modelleri bir kez küçük bir görüntüye çizilir
import * as THREE from 'three';
import { makeGun } from './guns.js';

function nadeIcon() {
  const c = document.createElement('canvas'); c.width = 160; c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#3d4a2a'; g.beginPath(); g.ellipse(80, 46, 22, 26, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2;
  for (const y of [36, 46, 56]) { g.beginPath(); g.moveTo(60, y); g.lineTo(100, y); g.stroke(); }
  g.fillStyle = '#9aa0a6'; g.fillRect(72, 14, 16, 10);
  g.fillStyle = '#c8ccd0'; g.beginPath(); g.moveTo(86, 16); g.lineTo(108, 30); g.lineTo(104, 34); g.lineTo(84, 22); g.fill();
  g.strokeStyle = '#d8b040'; g.lineWidth = 3; g.beginPath(); g.arc(68, 16, 6, 0, Math.PI * 2); g.stroke();
  return c.toDataURL();
}

function healIcon() {
  const c = document.createElement('canvas'); c.width = 160; c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#f2f2f2'; g.beginPath(); g.roundRect(48, 14, 64, 54, 8); g.fill();
  g.fillStyle = '#c9c9c9'; g.fillRect(70, 8, 20, 8);
  g.fillStyle = '#e02a2a'; g.fillRect(74, 24, 12, 34); g.fillRect(63, 35, 34, 12);
  return c.toDataURL();
}

function smokeIcon() {
  const c = document.createElement('canvas'); c.width = 160; c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#5d646c'; g.beginPath(); g.roundRect(64, 18, 32, 54, 6); g.fill();
  g.fillStyle = '#c9ced4'; g.fillRect(64, 32, 32, 6); g.fillRect(64, 56, 32, 6);
  g.fillStyle = '#9aa0a6'; g.fillRect(72, 10, 16, 10);
  g.fillStyle = 'rgba(220,225,230,.75)';
  for (const [x, y, r] of [[104, 26, 12], [116, 16, 9], [52, 22, 10], [44, 12, 7]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  return c.toDataURL();
}

export function makeIcons(ids) {
  const out = { nade: nadeIcon(), heal: healIcon(), smoke: smokeIcon() };
  const W = 160, H = 80;
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  let r;
  try { r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true }); }
  catch { return out; }
  r.outputColorSpace = THREE.SRGBColorSpace; r.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 2.4));
  const d = new THREE.DirectionalLight(0xffffff, 2.6); d.position.set(1, 2, 3); scene.add(d);
  const cam = new THREE.OrthographicCamera(-1, 1, 0.5, -0.5, 0.01, 20); cam.position.set(0, 0, 5);
  const box = new THREE.Box3(), size = new THREE.Vector3(), ctr = new THREE.Vector3();
  for (const id of ids) {
    const g = makeGun(id);
    g.rotation.set(0, -Math.PI / 2, id === 'knife' ? -0.6 : 0.12);
    scene.add(g); g.updateMatrixWorld(true);
    box.setFromObject(g); box.getSize(size); box.getCenter(ctr);
    const w = Math.max(size.x, size.y * (W / H)) * 1.12;
    cam.left = ctr.x - w / 2; cam.right = ctr.x + w / 2; cam.top = ctr.y + w / 2 * (H / W); cam.bottom = ctr.y - w / 2 * (H / W);
    cam.updateProjectionMatrix();
    r.clear(); r.render(scene, cam);
    out[id] = canvas.toDataURL();
    scene.remove(g);
  }
  r.dispose(); r.forceContextLoss();
  return out;
}
