// 第 7 轮：近景镜头（shots.js CLOSE_SHOTS）的前景叠石。归属：rockery。
// 镜头 14（叠石拱桥）左下要一组落进水里的太湖石（1.5–2.5 m 高，"瘦、皱、漏、透"近看读得出）。
// 只在该近景镜头下显示（镜头 1–11 完全不变）；不登记占地、不消耗散布用的随机流，所以别的模块的摆放一概不变。
// 位置按机位反求：在画面左侧（NDC x ∈ screen）、离机位 dist 米、紧贴岸线的水里（waterSDF ∈ [-1.6, -0.25]）取点。
import * as THREE from 'three';
import { heightAt, waterSDF } from '../world/heightfield.js';
import { CLOSE_SHOTS } from '../terrain/closelod.js';
import { taihuHero } from './library.js';
import { taihuMaterial } from '../materials/stone.js';
import { RNG } from '../core/rng.js';

const HEROES = [
  // shot：镜头 id；screen：画面横向 NDC 范围；dist：离机位水平距离；rocks：[种类, 高度]（高度含水下约 0.4 m）
  { shot: 14, screen: [-1.0, -0.4], dist: [5.5, 12.5], rocks: [['peak', 2.4], ['lump', 1.3], ['lump', 0.9]] },
];

/** 机位基：前、右（水平）与 NDC 投影 */
function camBasis(S) {
  const f = new THREE.Vector3(S.target[0] - S.pos[0], S.target[1] - S.pos[1], S.target[2] - S.pos[2]).normalize();
  const r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
  const u = new THREE.Vector3().crossVectors(r, f);
  const tanV = Math.tan((S.fov * Math.PI) / 360), tanH = tanV * (16 / 9);
  return (x, y, z) => {
    const dx = x - S.pos[0], dy = y - S.pos[1], dz = z - S.pos[2];
    const zf = dx * f.x + dy * f.y + dz * f.z;
    if (zf <= 0.1) return null;
    return [(dx * r.x + dy * r.y + dz * r.z) / (zf * tanH), (dx * u.x + dy * u.y + dz * u.z) / (zf * tanV), zf];
  };
}

/** 选点：岸线外侧的水里、画面指定区域内，彼此相隔 ≥ gap */
function pickSpots(S, H, n, gap = 1.3) {
  const proj = camBasis(S);
  const cand = [];
  for (let dz = -10; dz <= 10; dz += 0.25) for (let dx = -10; dx <= 10; dx += 0.25) {
    const x = S.pos[0] + dx, z = S.pos[2] + dz;
    const d = Math.hypot(dx, dz);
    if (d < H.dist[0] || d > H.dist[1]) continue;
    const s = waterSDF(x, z);
    if (s > -0.2 || s < -2.4) continue;
    const p = proj(x, 0.6, z);
    if (!p || p[0] < H.screen[0] || p[0] > H.screen[1]) continue;
    // 偏好：贴岸（s ≈ -0.7）、画面左缘内侧
    cand.push({ x, z, score: Math.abs(s + 0.7) + 0.15 * Math.abs(p[0] - (H.screen[0] + H.screen[1]) / 2) + 0.03 * d });
  }
  cand.sort((a, b) => a.score - b.score);
  const out = [];
  for (const c of cand) {
    if (out.every((o) => Math.hypot(o.x - c.x, o.z - c.z) >= gap)) out.push(c);
    if (out.length >= n) break;
  }
  return out;
}

export function buildCloseHeroes(engine) {
  const groups = [];
  for (const H of HEROES) {
    const S = CLOSE_SHOTS.find((s) => s.id === H.shot);
    if (!S) continue;
    const spots = pickSpots(S, H, H.rocks.length);
    if (!spots.length) { console.log(`[rockery] 近景镜头 ${H.shot}：岸边找不到放石的位置`); continue; }
    const g = new THREE.Group();
    g.name = 'rockery-close-hero-' + H.shot;
    g.visible = false;
    g.userData.spots = spots;
    groups.push({ H, S, g, built: false, spots });
    engine.add(g, { castShadow: true, receiveShadow: true });
  }
  if (!groups.length) return;
  const mat = taihuMaterial({ near: true });
  const build = (G) => {
    const t0 = performance.now();
    const rng = new RNG('rockery-close-hero-' + G.H.shot);
    let tris = 0;
    G.spots.forEach((sp, i) => {
      const [kind, Ht] = G.H.rocks[i];
      const geo = taihuHero(4100 + G.H.shot * 13 + i * 7, kind, Ht, kind === 'peak' ? 64 : 48);
      const m = new THREE.Mesh(geo, mat);
      // 底部落到水底（至多 0.9 m 深），石脚埋进 0.15 m
      const bed = Math.max(heightAt(sp.x, sp.z), -0.9);
      m.position.set(sp.x, bed - 0.15, sp.z);
      m.rotation.set(rng.range(-0.06, 0.06), rng.range(0, Math.PI * 2), rng.range(-0.06, 0.06), 'YXZ');
      const k = rng.range(0.95, 1.08);
      m.scale.set(k, 1, k);
      m.castShadow = m.receiveShadow = true;
      G.g.add(m);
      tris += geo.index.count / 3;
    });
    G.built = true;
    engine.ensurePatched?.();
    console.log(`[rockery] 近景镜头 ${G.H.shot} 前景太湖石 ${G.spots.length} 块：${G.spots.map((p) => `(${p.x.toFixed(1)}, ${p.z.toFixed(1)})`).join(' ')}，${(tris / 1e3).toFixed(0)} k 三角形，${Math.round(performance.now() - t0)} ms`);
  };
  engine.onShot((shot) => {
    for (const G of groups) {
      const on = !!(shot && shot.close && String(shot.id) === String(G.H.shot));
      if (on && !G.built) build(G);
      G.g.visible = on;
    }
  });
}
