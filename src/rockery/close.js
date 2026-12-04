// 第 7 轮：近景镜头（shots.js CLOSE_SHOTS）的前景叠石。归属：rockery。
// 镜头 14（叠石拱桥）左下要一组落进水里的太湖石（1.5–2.5 m 高，"瘦、皱、漏、透"近看读得出）。
// 只在该近景镜头下显示（镜头 1–11 完全不变）；不登记占地、不消耗散布用的随机流，所以别的模块的摆放一概不变。
// 位置按机位反求：在画面左侧（NDC x ∈ screen）、离机位 dist 米、紧贴岸线的水里（waterSDF ∈ [-1.6, -0.25]）取点。
import * as THREE from 'three';
import { heightAt, waterSDF } from '../world/heightfield.js';
import { CLOSE_SHOTS } from '../terrain/closelod.js';
import { buildTaihuHero } from './hero.js';
import { taihuMaterial } from '../materials/stone.js';
import { RNG } from '../core/rng.js';

export const HEROES = [
  // shot：镜头 id；screen：画面横向 NDC 范围；dist：离机位水平距离；rocks：[种类, 高度, 种子?, 孔隙度?]（高度含水下约 0.4 m）
  { shot: 14, screen: [-1.0, -0.4], dist: [5.5, 12.5], rocks: [['peak', 2.8], ['lump', 1.3, null, 0.6], ['lump', 0.9, null, 0.45]] },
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

/** 第 8 轮：近景太湖石精模（hero.js，"瘦皱漏透"读得出），按 (镜头, 序号) 缓存 */
const _geo = new Map();
export function heroGeo(H, i) {
  const key = H.shot + '|' + i;
  if (!_geo.has(key)) {
    const [kind, Ht, seed, porosity] = H.rocks[i];
    _geo.set(key, buildTaihuHero(seed ?? 4100 + H.shot * 13 + i * 7, { kind, height: Ht, porosity }));
  }
  return _geo.get(key);
}

/** 第 8 轮：近景孤石材质——青灰偏暖（库里的太湖石偏冷青绿、偏暗，近看像一团灰泥），带水痕、窝底苔、湿痕上爬 */
let _heroMat = null;
export function heroMaterial() {
  return (_heroMat ||= taihuMaterial({ near: 'hero', c0: [0.225, 0.222, 0.2], c1: [0.145, 0.148, 0.135], c2: [0.262, 0.258, 0.24], variation: 0.12, moss: 0.75 }));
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
  const mat = heroMaterial();
  const build = (G, shot) => {
    const t0 = performance.now();
    const rng = new RNG('rockery-close-hero-' + G.H.shot);
    let tris = 0;
    G.spots.forEach((sp, i) => {
      const [kind, Ht] = G.H.rocks[i];
      const geo = heroGeo(G.H, i);
      const m = new THREE.Mesh(geo, mat);
      // 底部落到水底（至多 0.9 m 深），石脚埋进 0.15 m
      const bed = Math.max(heightAt(sp.x, sp.z), -0.9);
      m.position.set(sp.x, bed - 0.15, sp.z);
      // 第 8 轮：扁平面（透孔方向）大致对着机位（±0.35 rad），孔洞里透出背后的天光与树
      //         再向太阳方位偏 12%（偏多了扁平面侧对机位，孔就看不透了）
      const camAz = Math.atan2(G.S.pos[0] - sp.x, G.S.pos[2] - sp.z);
      const saz = ((shot?.sun?.azimuth ?? 180) * Math.PI) / 180, sunA = Math.atan2(Math.sin(saz), -Math.cos(saz));
      const dA = Math.atan2(Math.sin(sunA - camAz), Math.cos(sunA - camAz));
      m.rotation.set(rng.range(-0.06, 0.06), camAz + 0.12 * dA - geo.userData.faceAng + rng.range(-0.2, 0.2), rng.range(-0.06, 0.06), 'YXZ');
      const k = rng.range(0.95, 1.08);
      m.scale.set(k, 1, k);
      m.castShadow = m.receiveShadow = true;
      m.userData.shadowCascades = 2;   // 离机位 5–12 m：只进前两级级联（第 8 轮，省阴影三角形）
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
      if (on && !G.built) build(G, shot);
      G.g.visible = on;
    }
  });
}
