// 叠石生成器的公共工具：种子噪声、3D Worley、SDF 网格化后处理（去碎块、SDF 环境光遮蔽 → aCavity）。
// 归属：rockery。浏览器与 node（烘焙）通用，不依赖 DOM。
import * as THREE from 'three';
import { Simplex } from '../core/noise.js';
import { mulberry32 } from '../core/rng.js';
import { meshSDF } from '../sculpt/mesher.js';

export { mulberry32 };
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** 多项式平滑并/交（k = 过渡半径，米） */
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };

/** 每个种子一组独立的 simplex（缓存，避免反复建置换表） */
const _sx = new Map();
export function simplex(seed) {
  const k = seed >>> 0;
  let s = _sx.get(k);
  if (!s) { s = new Simplex(k); _sx.set(k, s); }
  return s;
}

function h3(x, y, z, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(s, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 3D Worley：返回 F1（最近特征点距离）与该点的哈希 id，写入 out[0..1] */
export function worley3(x, y, z, s, out) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let d1 = 9, id = 0;
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, cz = zi + k;
    const px = cx + h3(cx, cy, cz, s) - x, py = cy + h3(cx, cy, cz, s + 1) - y, pz = cz + h3(cx, cy, cz, s + 2) - z;
    const d = px * px + py * py + pz * pz;
    if (d < d1) { d1 = d; id = h3(cx, cy, cz, s + 3); }
  }
  out[0] = Math.sqrt(d1); out[1] = id;
  return out;
}

/**
 * SDF → 网格 → 只保留最大连通块（侵蚀孔洞会切出悬空碎块）→ 用 SDF 采样的环境光遮蔽写 aCavity。
 * @param {(x,y,z)=>number} sdf
 * @param {{min:number[], max:number[], cell:number, smooth?:number, project?:number, aoDist?:number, keep?:number}} o
 */
export function meshRock(sdf, o) {
  const geo = meshSDF(sdf, { min: o.min, max: o.max, cell: o.cell, smooth: o.smooth ?? 1, project: o.project ?? 1, bandScale: o.bandScale ?? 1.6 });
  const g = keepLargest(geo, o.keep ?? 0.04);
  if (o.aoDist !== 0) cavityAO(g, sdf, o.aoDist ?? o.cell * 6);   // aoDist = 0：调用方自己算（第 8 轮 hero.js）
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** 删除小于最大连通块 keep 比例的碎块（并查集） */
export function keepLargest(geo, keep = 0.04) {
  const idx = geo.index.array, nV = geo.attributes.position.count;
  const par = new Int32Array(nV);
  for (let i = 0; i < nV; i++) par[i] = i;
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let t = 0; t < idx.length; t += 3) {
    const a = find(idx[t]), b = find(idx[t + 1]), c = find(idx[t + 2]);
    if (a !== b) par[b] = a;
    const a2 = find(a), c2 = find(c);
    if (a2 !== c2) par[c2] = a2;
  }
  const size = new Map();
  for (let t = 0; t < idx.length; t += 3) { const r = find(idx[t]); size.set(r, (size.get(r) || 0) + 1); }
  let maxN = 0;
  for (const v of size.values()) maxN = Math.max(maxN, v);
  const ok = (r) => size.get(r) >= maxN * keep;
  // 重新编号顶点
  const remap = new Int32Array(nV).fill(-1);
  const P = geo.attributes.position.array, N = geo.attributes.normal.array;
  const np = [], nn = [], ni = [];
  for (let t = 0; t < idx.length; t += 3) {
    if (!ok(find(idx[t]))) continue;
    for (let q = 0; q < 3; q++) {
      const v = idx[t + q];
      if (remap[v] < 0) {
        remap[v] = np.length / 3;
        np.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
        nn.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
      }
      ni.push(remap[v]);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(new Float32Array(np), 3));
  out.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nn), 3));
  out.setIndex(new THREE.BufferAttribute(np.length / 3 > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), 1));
  return out;
}

/** SDF 环境光遮蔽（沿法线 5 个采样，Quilez 法）→ aCavity 0..1（1 = 深孔洞）；gain 第 8 轮加（缺省 1.6 = 原行为） */
export function cavityAO(geo, sdf, dist, gain = 1.6) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, n = P.length / 3;
  const cav = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
    let occ = 0, w = 1, wsum = 0;
    for (let k = 1; k <= 5; k++) {
      const h = dist * k / 5;
      const d = sdf(x + nx * h, y + ny * h, z + nz * h);
      occ += w * Math.max(0, h - d) / h;
      wsum += w; w *= 0.7;
    }
    cav[i] = clamp((occ / wsum) * gain, 0, 1);
  }
  geo.setAttribute('aCavity', new THREE.BufferAttribute(cav, 1));
  return geo;
}

/** 三角形数 */
export const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
