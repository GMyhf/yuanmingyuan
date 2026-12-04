// 块石生成器：黄石（叠山主体，棕黄、块状、平整断面、阶状缺口）与青石（驳岸条石，扁平、层理、水蚀圆棱）。
// 归属：rockery。
//
//   import { buildBlock } from '../rockery/blocks.js';
//   const g = buildBlock(seed, { type: 'huang', size: [1.6, 0.9, 1.1] });   // 黄石
//   const g = buildBlock(seed, { type: 'qing', size: [1.4, 0.45, 0.8] });   // 青石
//
// 形体：抖动的六个主断面 + 若干切角断面构成凸多面体（log-sum-exp 平滑最大值 → 棱角清楚但不锐利），
// 再减去 1–2 个阶状缺口（黄石的"折带"台阶），面上叠加竖向劈理（黄石）或水平层理（青石）与细微起伏。
// 输出：底面在 y≈0、中心在原点上方；aCavity 由 SDF 环境光遮蔽得到。
import { meshRock, mulberry32, simplex, sstep, smax } from './gen.js';

export function blockSDF(seed, o = {}) {
  const R = mulberry32((seed * 2246822519) >>> 0 ^ 0x27d4eb2f);
  const type = o.type || 'huang';
  const qing = type === 'qing';
  const sz = o.size || (qing ? [1.4, 0.45, 0.8] : [1.5, 0.95, 1.1]);
  const hx = sz[0] / 2, hy = sz[1] / 2, hz = sz[2] / 2;
  const planes = [];
  const add = (nx, ny, nz, d) => { const l = Math.hypot(nx, ny, nz); planes.push([nx / l, ny / l, nz / l, d]); };
  // 主断面：黄石倾角小（平整），青石上下面略斜（层面）
  const tj = qing ? 0.10 : 0.34;
  add(1, (R() - 0.5) * tj, (R() - 0.5) * tj, hx * (qing ? 0.9 + 0.1 * R() : 0.78 + 0.22 * R()));
  add(-1, (R() - 0.5) * tj, (R() - 0.5) * tj, hx * (qing ? 0.9 + 0.1 * R() : 0.78 + 0.22 * R()));
  add((R() - 0.5) * tj * 0.6, 1, (R() - 0.5) * tj * 0.6, hy);
  add((R() - 0.5) * 0.04, -1, (R() - 0.5) * 0.04, hy);
  add((R() - 0.5) * tj, (R() - 0.5) * tj, 1, hz * (0.9 + 0.1 * R()));
  add((R() - 0.5) * tj, (R() - 0.5) * tj, -1, hz * (0.9 + 0.1 * R()));
  // 切角：随机角点方向的斜断面
  const nChip = qing ? 2 + Math.floor(R() * 3) : 4 + Math.floor(R() * 4);
  for (let i = 0; i < nChip; i++) {
    const sx = R() < 0.5 ? -1 : 1, sy = R() < (qing ? 0.6 : 0.7) ? 1 : -1, sz2 = R() < 0.5 ? -1 : 1;
    const nx = sx / hx * (0.6 + 0.8 * R()), ny = sy / hy * (0.4 + 0.8 * R()) * (qing ? 0.6 : 1), nz = sz2 / hz * (0.6 + 0.8 * R());
    const l = Math.hypot(nx, ny, nz);
    // 断面到中心的距离：角点投影的 70–92%
    const corner = (Math.abs(nx) * hx + Math.abs(ny) * hy + Math.abs(nz) * hz) / l;
    add(nx, ny, nz, corner * (qing ? 0.70 + 0.22 * R() : 0.58 + 0.25 * R()));
  }
  const k = (qing ? Math.min(hy, 0.1) * 0.55 : 0.016) * (o.round ?? 1);   // 棱角圆滑程度（青石水蚀圆棱）；o.round：第 7 轮近景精模用 < 1 的棱更清楚
  // 阶状缺口（黄石）：在某条上棱处挖去一块，形成台阶/折带
  const notches = [];
  const nN = qing ? (R() < 0.3 ? 1 : 0) : (R() < 0.75 ? 1 : 0) + (R() < 0.35 ? 1 : 0);
  for (let i = 0; i < nN; i++) {
    // 沿 x 或 z 方向的一整条上棱挖去（台阶贯通整个面，不留"窗洞"）
    if (R() < 0.5) notches.push([(R() < 0.5 ? -1 : 1) * hx, hy, 0, hx * (0.25 + 0.3 * R()), hy * (0.3 + 0.45 * R()), hz * 2]);
    else notches.push([0, hy, (R() < 0.5 ? -1 : 1) * hz, hx * 2, hy * (0.3 + 0.45 * R()), hz * (0.25 + 0.3 * R())]);
  }
  // 黄石的竖向裂隙（节理）：一条不贯穿到底的窄楔形缝
  const fis = [];
  if (!qing && R() < 0.45) {
    const a = R() * Math.PI;
    fis.push([Math.cos(a), Math.sin(a), (R() - 0.5) * Math.min(hx, hz), 0.025 + 0.03 * R(), hy * (0.1 + 0.8 * R())]);
  }
  const s1 = simplex(seed * 5 + 11), s2 = simplex(seed * 5 + 12);
  const o1 = R() * 40, o2 = R() * 40;
  const vals = new Float64Array(planes.length);
  const rough = o.rough ?? 1;
  const sdf = (x, y0, z) => {
    const y = y0 - hy;   // 底面在 y=0
    let m = -1e9;
    for (let i = 0; i < planes.length; i++) { const p = planes[i]; const v = x * p[0] + y * p[1] + z * p[2] - p[3]; vals[i] = v; if (v > m) m = v; }
    let s = 0;
    for (let i = 0; i < planes.length; i++) s += Math.exp((vals[i] - m) / k);
    let d = m + k * Math.log(s) - k * 0.9;
    for (const n of notches) {
      const qx = Math.abs(x - n[0]) - n[3], qy = Math.abs(y - n[1]) - n[4], qz = Math.abs(z - n[2]) - n[5];
      const bd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0);
      d = smax(d, -bd, qing ? 0.05 : 0.02);
    }
    for (const f of fis) {
      // 缝宽随深度收窄：上宽下窄，止于 f[4]
      const w = f[3] * Math.max(0, (y - (hy - f[4] * 2)) / (f[4] * 2));
      const fd = Math.abs(x * f[0] + z * f[1] - f[2]) - w;
      d = smax(d, -fd, 0.015);
    }
    if (d > 0.25) return d;
    // 表面：大起伏 + 劈理/层理
    d += 0.022 * rough * s1.fbm3(x * 1.6 + o1, y * 1.6, z * 1.6 + o2, 3, 2.0, 0.5);
    if (qing) {
      // 水平层理：细浅沟 + 层间微错台
      const yb = y * 6.5 + 0.6 * s2.noise3(x * 0.8, 0.3, z * 0.8);
      d += 0.012 * rough * (1 - sstep(0, 0.16, Math.abs(yb - Math.round(yb))));
    } else {
      // 竖向劈理（斧劈状）：沿 y 拉长的噪声折痕
      const g = s2.noise3(x * 5.5 + o2, y * 0.9, z * 5.5 + o1);
      d += 0.014 * rough * (1 - sstep(0, 0.2, Math.abs(g)));
    }
    return Math.max(d, -(y0 + 0.02));
  };
  const m = Math.max(hx, hy, hz) * 0.15 + 0.08;
  return { sdf, min: [-hx - m, -0.04, -hz - m], max: [hx + m, sz[1] + m, hz + m], size: sz };
}

/** 块石网格。cell 缺省约为最短边的 1/9（青石 1/7），lo=true 时为粗模（远景）。 */
export function buildBlock(seed, o = {}) {
  const S = blockSDF(seed, o);
  const short = Math.min(...S.size);
  const cell = o.cell ?? Math.max(0.03, short / (o.res ?? (o.type === 'qing' ? 8 : 12)));
  const geo = meshRock(S.sdf, { min: S.min, max: S.max, cell, smooth: 1, project: 2, aoDist: short * 0.35 });
  geo.userData = { size: S.size, type: o.type || 'huang' };
  return geo;
}
