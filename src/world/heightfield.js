// 圆明园地形高度场（CPU 解析函数，地形网格、水体、植被散布等模块都依赖它）。
// 归属：terrain。其他模块只读。
//
// 构成：平原地坪 GROUND → 叠山土阜 HILLS → 湖面/河道下挖（waterSDF < 0 为水）→ 园外远景山体。
// 本版为阶段 0 的基础实现，terrain 代理会替换细节（岸线、驳岸、远山侵蚀等），但保持导出签名不变。
import { noiseA, noiseB, noiseC, smoothstep, clamp, lerp, smin } from '../core/noise.js';
import * as L from './layout.js';

// ------------------------------------------------------------ 2D 距离工具（与 athenaion 同名同义）
export function sdPolygon(px, pz, poly) {
  let d = Infinity, s = 1;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i++) {
    const ax = poly[i][0], az = poly[i][1], bx = poly[j][0], bz = poly[j][1];
    const ex = bx - ax, ez = bz - az, wx = px - ax, wz = pz - az;
    const t = clamp((wx * ex + wz * ez) / (ex * ex + ez * ez), 0, 1);
    const dx = wx - ex * t, dz = wz - ez * t;
    const dd = dx * dx + dz * dz;
    if (dd < d) d = dd;
    const c1 = pz >= az, c2 = pz < bz, c3 = ex * wz > ez * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}

/** 到折线的距离；返回 { d, t }，t∈[0,1] 为弧长参数 */
export function distPolyline(px, pz, pts) {
  let best = Infinity, bestT = 0, total = 0;
  const lens = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    lens.push(l); total += l;
  }
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const ex = bx - ax, ez = bz - az;
    const t = clamp(((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez), 0, 1);
    const dx = px - ax - ex * t, dz = pz - az - ez * t;
    const d = dx * dx + dz * dz;
    if (d < best) { best = d; bestT = (acc + t * lens[i]) / total; }
    acc += lens[i];
  }
  return { d: Math.sqrt(best), t: bestT };
}

export function sdEllipse(px, pz, cx, cz, rx, rz) {
  const qx = (px - cx) / rx, qz = (pz - cz) / rz;
  return (Math.hypot(qx, qz) - 1) * Math.min(rx, rz);
}

/** 圆角矩形（中心、半边长、圆角半径） */
export function sdRoundRect(px, pz, cx, cz, hx, hz, r) {
  const qx = Math.abs(px - cx) - hx + r, qz = Math.abs(pz - cz) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
}

// ------------------------------------------------------------ 水体
/** 水体有符号距离（米）：< 0 在水中，> 0 在岸上。岸线加少量噪声，避免几何感太强。 */
export function waterSDF(x, z) {
  let d = sdEllipse(x, z, L.HOUHU.center[0], L.HOUHU.center[1], L.HOUHU.radii[0], L.HOUHU.radii[1]);
  d = Math.min(d, sdEllipse(x, z, L.QIANHU.center[0], L.QIANHU.center[1], L.QIANHU.radii[0], L.QIANHU.radii[1]));
  // 福海（减去蓬岛瑶台三岛）
  let f = sdRoundRect(x, z, L.FUHAI.center[0], L.FUHAI.center[1], L.FUHAI.half[0], L.FUHAI.half[1], L.FUHAI.corner);
  for (const [ix, iz, r] of L.PENGDAO_YAOTAI.islands) f = Math.max(f, r - Math.hypot(x - ix, z - iz));
  d = Math.min(d, f);
  // 方壶胜境前的湖湾
  d = Math.min(d, sdPolygon(x, z, L.FANGHU_SHENGJING.bay));
  // 河道
  for (const c of L.CANALS) d = Math.min(d, distPolyline(x, z, c.points).d - c.width / 2);
  // 西洋楼方河
  const fh = L.XIYANGLOU.fanghe;
  d = Math.min(d, sdRoundRect(x, z, fh.center[0], fh.center[1], fh.size[0] / 2, fh.size[1] / 2, 2));
  return d + 3.0 * noiseB.fbm2(x / 60, z / 60, 3);
}

export function isWater(x, z) { return waterSDF(x, z) < 0; }

// ------------------------------------------------------------ 地形
function hills(x, z) {
  let h = 0;
  for (const [hx, hz, r, hh] of L.HILLS) {
    const q = Math.hypot(x - hx, z - hz) / r;
    if (q < 1.6) {
      const w = 1 - smoothstep(0, 1.6, q);
      h = Math.max(h, hh * w * w * (3 - 2 * w) * (0.85 + 0.3 * noiseA.fbm2(x / 35, z / 35, 3)));
    }
  }
  return h;
}

/** 园外远景：西山（西侧南北走向的山脉）、玉泉山、万寿山。园内返回 0。 */
export function farLand(x, z) {
  const F = L.FAR;
  let h = 0;
  // 西山：沿 from→to 线的山脊，向东逐渐降低
  const { d, t } = distPolyline(x, z, [F.xishan.from, F.xishan.to]);
  const west = x < lerp(F.xishan.from[0], F.xishan.to[0], t);
  const peak = lerp(F.xishan.height[0], F.xishan.height[1], 0.5 + 0.5 * noiseC.noise2(t * 3.0, 0.7));
  const r = noiseA.ridged2(x / 2600, z / 2600, 5);
  h = Math.max(h, peak * Math.exp(-((d / (west ? 4200 : 2200)) ** 2)) * (0.55 + 0.6 * r));
  for (const k of ['yuquanshan', 'wanshoushan']) {
    const m = F[k];
    const q = Math.hypot((x - m.center[0]) / m.radius[0], (z - m.center[1]) / m.radius[1]);
    if (q < 1.5) h = Math.max(h, m.height * Math.max(0, 1 - q * q / 2.25) ** 1.4 * (0.9 + 0.2 * noiseB.noise2(x / 150, z / 150)));
  }
  // 园区遮罩：三园范围内远景高度为 0（以园区中心为圆心，2.6 km 内为 0，4 km 外为 1）
  const pr = Math.hypot(x - 700, z - 100);
  return h * smoothstep(2600, 4000, pr);
}

export function heightAt(x, z) {
  const ground = L.GROUND + 0.35 * noiseA.fbm2(x / 80, z / 80, 4) + hills(x, z);
  const w = waterSDF(x, z);
  // 岸坡：岸线外 0~8 m 降到水面，水下继续降到湖底 -2.2 m
  let h = w > 0 ? lerp(0.25, ground, smoothstep(0, 8, w)) : lerp(0.25, -2.2, smoothstep(0, 14, -w));
  const far = farLand(x, z);
  return far > 0 ? Math.max(h, smin(far, 2000, 50)) : h;
}

export function normalAt(x, z, e = 1) {
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  const nx = -hx, ny = 2 * e, nz = -hz;
  const l = Math.hypot(nx, ny, nz);
  return [nx / l, ny / l, nz / l];
}
export function slopeAt(x, z, e = 1) { return 1 - normalAt(x, z, e)[1]; }
