// 远山高度网格：西山、军都山。
//  1. 山体包络（heightfield.mountainEnvelope，沿 layout.FAR 的 spine 折线）+ 脊状噪声作初值；
//  2. 构造抬升 / 河流侵蚀平衡（stream power，Braun & Willett 隐式格式）→ 树枝状沟谷、主分水岭、支脊；
//  3. 按包络把起伏重新标定到设计高度；坡面松弛（thermal）。
// 结果注册给 heightfield.setFarGrid()，farLand() 以双三次插值采样并叠加细部。
// 思路参考 athenaion src/terrain/farfield.js（MIT），按北京西山/燕山的低中山地貌重写（无冰川、无雪线）。
// 纯 JS，确定性；node 与浏览器均可运行。
import { mountainEnvelope } from '../world/heightfield.js';
import { streamPower, thermal } from './erosion.js';
import { Simplex } from '../core/noise.js';
import { loadOrBuild } from '../core/cache.js';
import * as THREE from 'three';

export const FAR_VERSION = 'v2'; // r3：军都山加高拉近

export const FAR_DOMAIN = { x0: -36000, z0: -42000, x1: 40000, z1: 18000 };

export function boxBlur(src, nx, nz, r, passes = 2) {
  let a = Float32Array.from(src), b = new Float32Array(src.length);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < nz; j++) {
      let acc = 0; const row = j * nx;
      for (let i = -r; i <= r; i++) acc += a[row + Math.min(nx - 1, Math.max(0, i))];
      for (let i = 0; i < nx; i++) {
        b[row + i] = acc / (2 * r + 1);
        acc += a[row + Math.min(nx - 1, i + r + 1)] - a[row + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < nx; i++) {
      let acc = 0;
      for (let j = -r; j <= r; j++) acc += b[Math.min(nz - 1, Math.max(0, j)) * nx + i];
      for (let j = 0; j < nz; j++) {
        a[j * nx + i] = acc / (2 * r + 1);
        acc += b[Math.min(nz - 1, j + r + 1) * nx + i] - b[Math.max(0, j - r) * nx + i];
      }
    }
  }
  return a;
}

/**
 * @param {object} o { cell=160, iters=40, K, U0, dt, log }
 * @returns {{x0,z0,cell,nx,nz,data:Float32Array}} 远山相对高度（米，平原为 0）
 */
export function generateFarGrid(o = {}) {
  const D = o.domain || FAR_DOMAIN;
  const cell = o.cell ?? 160;
  const log = o.log || (() => {});
  const t0 = performance.now();
  const nx = Math.floor((D.x1 - D.x0) / cell) + 1, nz = Math.floor((D.z1 - D.z0) / cell) + 1, N = nx * nz;
  const E = new Float32Array(N);
  let emax = 1;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const e = mountainEnvelope(D.x0 + i * cell, D.z0 + j * cell);
    E[j * nx + i] = e; if (e > emax) emax = e;
  }
  const nA = new Simplex(5101), nB = new Simplex(5102), nC = new Simplex(5103);
  const h = new Float32Array(N), U = new Float32Array(N), K = new Float32Array(N);
  const active = new Uint8Array(N);
  for (let c = 0; c < N; c++) {
    const i = c % nx, j = (c - i) / nx, x = D.x0 + i * cell, z = D.z0 + j * cell;
    const e = E[c];
    active[c] = e > 4 ? 1 : 0;
    if (!active[c]) continue;
    const wx = x + 1500 * nC.fbm2(x / 9000, z / 9000, 2), wz = z + 1500 * nC.fbm2(x / 9000 + 4.4, z / 9000, 2);
    const r = nA.ridged2(wx / 7000, wz / 7000, 4);
    h[c] = e * (0.25 + 0.5 * r) + 25 * nB.fbm2(x / 1500, z / 1500, 4);
    U[c] = (o.U0 ?? 150) * Math.pow(e / emax, 1.2) * (0.7 + 0.6 * r);
    K[c] = (o.K ?? 0.03) * (1 + 0.45 * nB.fbm2(x / 5000 + 9.3, z / 5000, 3));
  }
  const ti = performance.now();
  streamPower(h, nx, nz, cell, { iters: o.iters ?? 70, K, U, m: 0.5, dt: o.dt ?? 1, baseLevel: 0.5, active });
  const ts = performance.now();
  // 重新标定：局部平均高度 ≈ 包络 × 0.5（主峰略高出包络）
  const hb = boxBlur(h, nx, nz, 6, 2);
  for (let c = 0; c < N; c++) {
    if (!active[c]) { h[c] = 0; continue; }
    const s = Math.min(4, (E[c] * 0.5) / Math.max(hb[c], 5));
    h[c] = Math.max(0, h[c] * s);
  }
  // 坡面松弛：约 35° 休止角，抹去孤立尖峰；再轻微模糊，去掉 D8 流向的 45° 条纹
  thermal(h, nx, nz, cell, { iters: 6, talus: 0.7, rate: 0.3 });
  const hs = boxBlur(h, nx, nz, 1, 1);
  for (let c = 0; c < N; c++) h[c] = 0.4 * h[c] + 0.6 * hs[c];
  // 山脚与平原平滑相接
  for (let c = 0; c < N; c++) h[c] *= Math.min(1, E[c] / 40);
  log(`[terrain] far grid ${nx}x${nz} @ ${cell} m: init ${Math.round(ti - t0)} ms, erosion ${Math.round(ts - ti)} ms, total ${Math.round(performance.now() - t0)} ms`);
  return { x0: D.x0, z0: D.z0, cell, nx, nz, data: h };
}

/**
 * 远山网格的烘焙缓存（terrain r2）：node tools/bake.mjs terrain → generated/terrain-far-<版本>-<格距>.bin。
 * 网格以 BufferGeometry 的属性 h（高度）+ meta（x0,z0,cell,nx,nz）存放；没有烘焙文件时运行时生成。
 * 生成器或 layout.FAR 改了要改 FAR_VERSION。
 */
export async function loadFarGrid(o = {}) {
  const cell = o.cell ?? 160;
  const t0 = performance.now();
  const name = `terrain-far-${FAR_VERSION}-${cell}`;
  const geo = await loadOrBuild(name, () => {
    const g = generateFarGrid({ ...o, cell });
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0]), 3));
    b.setAttribute('h', new THREE.BufferAttribute(g.data, 1));
    b.setAttribute('meta', new THREE.BufferAttribute(new Float32Array([g.x0, g.z0, g.cell, g.nx, g.nz]), 1));
    return b;
  });
  const m = geo.attributes.meta.array;
  const grid = { x0: m[0], z0: m[1], cell: m[2], nx: m[3], nz: m[4], data: geo.attributes.h.array };
  (o.log || (() => {}))(`[terrain] far grid ${name}: ${Math.round(performance.now() - t0)} ms`);
  return grid;
}
