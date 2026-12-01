// Grafik ayarı oyun sırasında değişince malzemeleri değiştir: düşükte Lambert, orta/yüksekte Standard.
// Dönüşen malzemeler birbirine bağlanır (userData), böylece paylaşılan malzeme hep aynı karşılığa döner ve geri dönüşte asıl malzeme kullanılır.
import * as THREE from 'three';

export function convMat(m, q) {
  if (!m || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial)) return m;
  const wantStd = q !== 'low';
  if (wantStd === !!m.isMeshStandardMaterial) return m;
  const ud = m.userData;
  if (wantStd && ud.std) return ud.std;
  if (!wantStd && ud.lam) return ud.lam;
  const p = { color: m.color, map: m.map, emissive: m.emissive, vertexColors: m.vertexColors, side: m.side, transparent: m.transparent, opacity: m.opacity, fog: m.fog };
  const n = wantStd ? new THREE.MeshStandardMaterial({ ...p, roughness: 0.8, metalness: 0.05 }) : new THREE.MeshLambertMaterial(p);
  n.userData = wantStd ? { lam: m } : { std: m };
  if (wantStd) ud.std = n; else ud.lam = n;
  return n;
}

// bir nesne ağacındaki tüm malzemeleri dönüştür
export function convTree(root, q) {
  root.traverse(o => {
    if (!o.material) return;
    o.material = Array.isArray(o.material) ? o.material.map(m => convMat(m, q)) : convMat(o.material, q);
  });
}
