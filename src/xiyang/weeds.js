// r7：石缝小草（西洋楼近景版专用）——athenaion 近景台阶缝里的草丛是"近看经得起"的关键细节。
// 一丛 = 7–11 片细长弯叶（每片 4 段、渐尖、自然外弯），实例化；材质 'weed'（xiyang/materials.js weedMaterial）。
// aux.x = 叶片自下而上的位置 t（材质按 t 由暗绿过渡到黄绿/枯黄叶尖），aux.y = 片随机值。
// 只在近景变体里、近景机位 R 以内撒，不改任何散布与随机序列（用自己的整数哈希）。
import * as THREE from 'three';
import { MeshBuilder } from './geom.js';

const cache = new Map();
/** 确定性哈希 [0,1) */
export function hashN(...a) {
  let h = 2166136261 >>> 0;
  for (const x of a) { h ^= Math.floor(x * 1000) | 0; h = Math.imul(h, 16777619) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; }
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** 一丛草（高 1 归一，底在原点），variant 0..3 */
export function weedTuftGeometry(variant = 0) {
  const key = 'tuft:' + variant;
  if (cache.has(key)) return cache.get(key);
  const mb = new MeshBuilder();
  const nb = 7 + (variant % 3) * 2;
  for (let i = 0; i < nb; i++) {
    const r = (k) => hashN(variant, i, k);
    const az = (i / nb) * Math.PI * 2 + r(1) * 0.9;
    const lean = 0.25 + r(2) * 0.55;              // 外倾
    const h = 0.55 + r(3) * 0.45, w = 0.035 + r(4) * 0.025;
    const ca = Math.cos(az), sa = Math.sin(az);
    const segs = 4, base = mb.count;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const out = lean * t * t * h * 0.9, y = h * (t - 0.18 * lean * t * t);
      const ww = w * (1 - t * 0.92);
      const cx = ca * out, cz = sa * out;
      // 叶宽方向 = 水平切向；法线大致朝上外（草丛按体积受光）
      const tx = -sa, tz = ca;
      const nx = ca * 0.5, ny = 0.85, nz = sa * 0.5;
      mb.v(cx - tx * ww, y, cz - tz * ww, nx, ny, nz, [t, r(5), 0, 0]);
      mb.v(cx + tx * ww, y, cz + tz * ww, nx, ny, nz, [t, r(5), 0, 0]);
    }
    for (let s = 0; s < segs; s++) { const a = base + s * 2; mb.q(a, a + 1, a + 3, a + 2); }
  }
  const g = mb.geometry();
  cache.set(key, g);
  return g;
}

/** 向 XB 加一丛草：pos 局部 [x,y,z]，h 高（m） */
export function addWeed(B, pos, h, seed) {
  const v = Math.floor(hashN(seed, 7) * 4);
  const m = new THREE.Matrix4().makeTranslation(pos[0], pos[1], pos[2])
    .multiply(new THREE.Matrix4().makeRotationY(hashN(seed, 3) * Math.PI * 2))
    .multiply(new THREE.Matrix4().makeScale(h * (0.8 + 0.5 * hashN(seed, 5)), h, h * (0.8 + 0.5 * hashN(seed, 6))));
  B.addInstance('weed:' + v, weedTuftGeometry(v), m, 'weed');
}

/**
 * 沿一条线（局部 a→b，离地 y）撒草：每 step 米一个候选，按哈希保留 keep 比例，横向抖动 jit。
 * near(x, z) → 是否在近景机位范围内。
 */
export function weedsAlong(B, a, b, y, o = {}) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const step = o.step ?? 0.45, keep = o.keep ?? 0.45, jit = o.jit ?? 0.04, seed = o.seed ?? 0;
  const nx = -(b[1] - a[1]) / (L || 1), nz = (b[0] - a[0]) / (L || 1);
  let k = 0;
  for (let s = step * 0.5; s < L; s += step, k++) {
    if (hashN(seed, k, 1) > keep) continue;
    const t = (s + (hashN(seed, k, 2) - 0.5) * step * 0.8) / L;
    const off = (hashN(seed, k, 3) - 0.5) * 2 * jit + (o.side ?? 0);
    const x = a[0] + (b[0] - a[0]) * t + nx * off, z = a[1] + (b[1] - a[1]) * t + nz * off;
    if (o.near && !o.near(x, z)) continue;
    addWeed(B, [x, y, z], (o.h ?? 0.13) * (0.6 + 0.8 * hashN(seed, k, 4)), seed * 131 + k);
  }
}

/** 落叶（一片，长 1 归一、平放）：aux.z = 1（weed 材质画成黄褐落叶色） */
export function leafGeometry() {
  if (cache.has('leaf')) return cache.get('leaf');
  const mb = new MeshBuilder();
  const n = 6, base = mb.count;
  mb.v(0, 0.02, -0.5, 0, 1, 0, [1, 0.95, 1, 0]);
  for (let i = 1; i < n; i++) {
    const t = i / n, z = -0.5 + t, w = 0.22 * Math.sin(Math.PI * t) ** 0.8, y = 0.04 * Math.sin(Math.PI * t);
    mb.v(-w, y + 0.03, z, 0, 1, 0, [1, 0.95, 1, 0]); mb.v(w, y + 0.03, z, 0, 1, 0, [1, 0.95, 1, 0]);
  }
  mb.v(0, 0.02, 0.5, 0, 1, 0, [1, 0.95, 1, 0]);
  const last = mb.count - 1;
  mb.t(base, base + 2, base + 1);
  for (let i = 0; i < n - 2; i++) { const a = base + 1 + i * 2; mb.q(a, a + 1, a + 3, a + 2); }
  mb.t(last - 2, last - 1, last);
  const g = mb.geometry();
  cache.set('leaf', g);
  return g;
}
/** 沿线（局部 a→b，高 y：数值，或横向偏移 → 高度的函数）撒落叶：每米 density 片，横向在 ±hw 内 */
export function leavesAlong(B, a, b, y, o = {}) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const nx = -(b[1] - a[1]) / (L || 1), nz = (b[0] - a[0]) / (L || 1);
  const N = Math.floor(L * (o.density ?? 1.2)), seed = o.seed ?? 0, hw = o.hw ?? 0.2;
  for (let k = 0; k < N; k++) {
    const t = hashN(seed, k, 11), off = (hashN(seed, k, 12) - 0.5) * 2 * hw;
    const x = a[0] + (b[0] - a[0]) * t + nx * off, z = a[1] + (b[1] - a[1]) * t + nz * off;
    if (o.near && !o.near(x, z)) continue;
    const s = 0.04 + 0.03 * hashN(seed, k, 13);
    const m = new THREE.Matrix4().makeTranslation(x, typeof y === 'function' ? y(off) : y, z)
      .multiply(new THREE.Matrix4().makeRotationY(hashN(seed, k, 14) * Math.PI * 2))
      .multiply(new THREE.Matrix4().makeRotationZ((hashN(seed, k, 15) - 0.5) * 0.5))
      .multiply(new THREE.Matrix4().makeScale(s, s, s));
    B.addInstance('leaf', leafGeometry(), m, 'weed');
  }
}
