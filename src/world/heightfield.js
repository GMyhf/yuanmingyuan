// 圆明园地形高度场（CPU 解析函数，地形网格、水体、植被散布等模块都依赖它）。
// 归属：terrain。其他模块只读。
//
// 构成：
//   平原地坪 GROUND（园外缓缓抬高）→ 叠山土阜 HILLS（8–20 m 的土山，长条起伏）
//   → 平整台地 PADS（各景区建筑基地：抹平噪声与土山）
//   → 水体下挖（waterSDF < 0 为水；岸线分"自然缓坡"与"青石驳岸"两类，revetAt() 给出驳岸权重）
//   → 园外远景（西山、军都山、百望山、玉泉山、万寿山；带侵蚀感的山脊）。
//
// 性能：waterSDF 在园区范围内用 2 m 栅格缓存（首次调用时构建，约 1–2 s），双线性插值；
// 园外返回解析值。所有函数确定性（种子噪声），node 与浏览器皆可运行（不依赖 three）。
import { Simplex, noiseA, noiseB, noiseC, smoothstep, clamp, lerp, smin } from '../core/noise.js';
import * as L from './layout.js';

const nShore = new Simplex(2101);  // 岸线摆动
const nRev = new Simplex(2102);    // 驳岸/缓坡分段
const nHill = new Simplex(2103);   // 土山形体
const nBed = new Simplex(2104);    // 湖底
const nMtn = new Simplex(2105);    // 远山
const nMtn2 = new Simplex(2106);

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

/** 线段胶囊 */
function sdCapsule(px, pz, ax, az, bx, bz, r) {
  const ex = bx - ax, ez = bz - az;
  const t = clamp(((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez), 0, 1);
  return Math.hypot(px - ax - ex * t, pz - az - ez * t) - r;
}

// ------------------------------------------------------------ 平整台地（建筑基地）
// 景区建筑所在的基地：土山与地面起伏在此抹平到 GROUND，岸线做青石驳岸。
// rect: [cx, cz, 半宽, 半深]；circle: [cx, cz, r]
/** 九州清晏岛矩形（读 layout.JIUZHOU_QINGYAN.island 的包围盒）→ [cx, cz, 半宽 + mx, 半深 + mz] */
function jzRect(mx, mz) {
  const P = L.JIUZHOU_QINGYAN.island;
  const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  return [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2 + mx, (z1 - z0) / 2 + mz];
}
export const PADS = [
  { name: '大宫门', rect: [0, 600, 95, 50] },
  { name: '正大光明', rect: [0, 530, 115, 90] },
  { name: '九州清晏', rect: jzRect(0, 0) }, // terrain r3：读 layout.JIUZHOU_QINGYAN.island（director r2 收窄到 ±114）
  ...L.NINE_ISLANDS.filter((s) => s.id !== 1).map((s) => ({ name: s.name, circle: [s.center[0], s.center[1], 40] })),
  { name: '上下天光', circle: [L.SHANGXIA_TIANGUANG.center[0], L.SHANGXIA_TIANGUANG.center[1] - 6, 34] },
  ...L.PENGDAO_YAOTAI.islands.map(([x, z, r], i) => ({ name: '蓬岛瑶台' + i, circle: [x, z, r + 4] })),
  { name: '方壶胜境', rect: [L.FANGHU_SHENGJING.center[0], L.FANGHU_SHENGJING.center[1] - 10, 90, 62] },
  // 西洋楼：东西主带按 layout.XIYANGLOU.strip 外扩；黄花阵、方外观等单体台地按 layout 锚点与尺寸（terrain r2）
  ...xiyangPads(),
];
function xiyangPads() {
  const X = L.XIYANGLOU, out = [];
  const [sx0, sx1] = X.strip.x, [sz0, sz1] = X.strip.z;
  out.push({ name: '西洋楼', rect: [(sx0 + sx1) / 2, (sz0 + sz1) / 2, (sx1 - sx0) / 2 + 15, (sz1 - sz0) / 2 + 15] });
  const hz = X.huanghuazhen, hs = hz.size || [59, 89];
  out.push({ name: '黄花阵', rect: [hz.center[0], hz.center[1], hs[0] / 2 + 6, hs[1] / 2 + 6] });
  // 其余单体：主带外的部分也要平整（方外观、养雀笼、远瀛观高台等，按 30×30 m 兜底）
  for (const k of ['xieqiqu', 'yangquelong', 'fangwaiguan', 'haiyantang', 'yuanyingguan', 'dashuifa', 'guanshuifa', 'xianfahua']) {
    const b = X[k];
    if (!b || !b.center) continue;
    const sz = b.size || (k === 'fangwaiguan' ? [44, 40] : [60, 50]);
    out.push({ name: b.name || k, rect: [b.center[0], b.center[1], sz[0] / 2 + 6, sz[1] / 2 + 6] });
  }
  return out;
}
for (const p of PADS) {
  if (p.rect) { const [cx, cz, hx, hz] = p.rect; p.bb = [cx - hx, cz - hz, cx + hx, cz + hz]; }
  else { const [cx, cz, r] = p.circle; p.bb = [cx - r, cz - r, cx + r, cz + r]; }
}

/** 到最近平整台地的有符号距离（< 0 在台地内）；超过 maxD 时返回 maxD */
export function padSD(x, z, maxD = 120) {
  let d = maxD;
  for (const p of PADS) {
    const b = p.bb;
    if (x < b[0] - d || x > b[2] + d || z < b[1] - d || z > b[3] + d) continue;
    const s = p.rect ? sdRoundRect(x, z, p.rect[0], p.rect[1], p.rect[2], p.rect[3], 6) : Math.hypot(x - p.circle[0], z - p.circle[1]) - p.circle[2];
    if (s < d) d = s;
  }
  return d;
}
/** 台地权重：台地内 1，外缘 30 m 内渐变到 0 */
export function padMask(x, z) { return 1 - smoothstep(0, 30, padSD(x, z, 40)); }

// ------------------------------------------------------------ 园区与水域定义
// 长春园、绮春园水系与园内若干小池（layout 未给出形体，terrain 负责；water 模块按 waterSDF 取形）
export const CHANGCHUN = {
  lake: { center: [1680, -95], half: [385, 285], corner: 130 },
  // 含经堂主岛（长春园中心）与湖中小岛 [cx, cz, 半宽, 半深, 圆角] / [cx, cz, r]
  islands: [
    { rect: [1690, -80, 205, 150, 40] },
    { circle: [1560, 20, 70] }, { circle: [1830, -190, 60] },
    { circle: [1345, -110, 46] },   // 海岳开襟（圆岛）
    { circle: [1990, -300, 36] },
    { circle: [1460, 140, 30] },
  ],
};
export const QICHUN = {
  lakes: [[1430, 520, 150, 95], [1790, 470, 190, 110], [1640, 790, 230, 125], [1990, 860, 125, 95], [1360, 900, 90, 70]],
  islands: [[1450, 525, 45], [1800, 470, 70], [1610, 800, 80], [1990, 860, 40]],
  links: [[[1560, 510], [1620, 480]], [[1720, 560], [1680, 680]], [[1520, 860], [1440, 880]], [[1860, 820], [1930, 840]], [[1960, 540], [2010, 760]]],
};
// 园内其他小池（西部、北部、东南），[cx, cz, rx, rz]
export const PONDS = [
  [-390, -300, 72, 52], [420, 360, 85, 52], [-120, -520, 80, 46], [300, -470, 70, 45],
];

/** 驳岸基础权重：建筑基地附近、九州诸岛、蓬岛为青石驳岸，其余以自然缓坡为主 */
function revetBase(x, z) {
  let r = 0.18;
  const pd = padSD(x, z, 60);
  r = Math.max(r, 1 - smoothstep(12, 50, pd));
  const dh = Math.hypot(x, z);
  if (dh < 300) r = Math.max(r, 0.6 * (1 - smoothstep(260, 300, dh)));       // 九州诸岛
  if (Math.hypot(x - 820, z + 60) < 90) r = 1;                                 // 蓬岛瑶台
  if (x > 1220 && x < 2140 && z > -440 && z < 260) r = Math.max(r, 0.42);      // 长春园
  if (Math.abs(x) < 130 && z > 230 && z < 370) r = Math.max(r, 0.75);          // 前湖
  if (regularNear(x, z) < 16) r = 1.5;                                          // 金水河等石砌御河
  return r;
}
/** 驳岸权重 0..1（1 = 青石驳岸，0 = 自然缓坡），带分段噪声 */
export function revetAt(x, z) {
  const v = revetBase(x, z) + 0.32 * nRev.fbm2(x / 75, z / 75, 3);
  return smoothstep(0.42, 0.58, v);
}

// ---- 后湖与九岛：环湖一圈陆地按九个岛心做 Voronoi 分割（岛间窄水道），外围一圈河道。
// 九州清晏岛以 layout 的矩形为准（矩形优先），其余八岛为楔形。
// terrain r3：九州清晏矩形改读 layout.JIUZHOU_QINGYAN.island（外扩 4 × 3.5 m 的岸带，圆角 30）
const RING = L.NINE_ISLANDS.map((s) => (s.id === 1 ? { id: 1, rect: [...jzRect(4, 3.5), 30] } : { id: s.id, c: s.center }));
function ringSiteD(i, x, z) {
  const s = RING[i];
  // 矩形岛的距离加偏置：镂月开云、茹古涵今的岛心离九州清晏矩形角只有约 15 m，偏置把水道推向矩形一侧
  if (s.rect) return sdRoundRect(x, z, s.rect[0], s.rect[1], s.rect[2], s.rect[3], s.rect[4]) + 20;
  // 上下天光岛（6 号）加偏置：Voronoi 胞向两侧各扩约 7 m，临湖处的岛更宽（terrain r2，jiuzhou 请求）
  return Math.hypot(x - s.c[0], z - s.c[1]) - (s.id === 6 ? 15 : 0);
}
const CHANNEL = 12, MOAT = 18;
/** 九州外环（外河外岸）的轮廓 SDF */
function ringOuter(x, z) { return sdEllipse(x, z, 0, -12, 287, 270) + 6 * nShore.fbm2(x / 120 + 2.2, z / 120, 2); }
function jiuzhouWater(x, z) {
  // 扭曲坐标让水道不成直线
  const wx = x + 6 * nShore.noise2(x / 70 + 4.1, z / 70), wz = z + 6 * nShore.noise2(x / 70, z / 70 - 3.7);
  let d1 = 1e9, d2 = 1e9;
  for (let i = 0; i < RING.length; i++) {
    const d = ringSiteD(i, wx, wz);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  const cw = CHANNEL + 3 * nShore.noise2(x / 45, z / 45);
  const outer = ringOuter(x, z);
  // 岛 = 外环内缩 MOAT 的范围，减去岛间水道（< 0 为岛）
  const island = Math.max(outer + MOAT, 0.5 * (cw - (d2 - d1)));
  let lake = sdEllipse(x, z, L.HOUHU.center[0], L.HOUHU.center[1], L.HOUHU.radii[0], L.HOUHU.radii[1]);
  // 上下天光：湖面北伸到楼前，楼临水
  const st = L.SHANGXIA_TIANGUANG.center;
  lake = smin(lake, sdRoundRect(x, z, st[0], st[1] + 24, 70, 14, 10), 14);
  return Math.min(lake, Math.max(outer, -island));
}

function fuhaiWater(x, z) {
  const F = L.FUHAI;
  let f = sdRoundRect(x, z, F.center[0], F.center[1], F.half[0], F.half[1], F.corner);
  // 岸线大湾：低频起伏让方湖不显呆板
  f += 7 * nShore.fbm2(x / 160 + 3.1, z / 160, 2);
  const P = L.PENGDAO_YAOTAI.islands;
  for (let i = 0; i < P.length; i++) {
    const [ix, iz, r] = P[i];
    const s = i === 0 ? sdRoundRect(x, z, ix, iz, r, r * 0.9, 12) : Math.hypot(x - ix, z - iz) - r;
    f = Math.max(f, -s);
  }
  // 方壶胜境：建筑台地为伸入水中的半岛，东、西、南三面临水（layout 的 bay 在其南面）
  const fc = L.FANGHU_SHENGJING.center;
  let bay = Math.min(sdRoundRect(x, z, fc[0], fc[1] + 35, 128, 105, 34), sdPolygon(x, z, L.FANGHU_SHENGJING.bay));
  bay = Math.max(bay, -sdRoundRect(x, z, fc[0], fc[1] - 30, 90, 78, 8));
  return smin(f, bay, 25);
}

function changchunWater(x, z) {
  const C = CHANGCHUN;
  let d = sdRoundRect(x, z, C.lake.center[0], C.lake.center[1], C.lake.half[0], C.lake.half[1], C.lake.corner);
  d += 9 * nShore.fbm2(x / 140 + 7.7, z / 140, 2);
  for (const is of C.islands) {
    const s = is.rect ? sdRoundRect(x, z, is.rect[0], is.rect[1], is.rect[2], is.rect[3], is.rect[4]) : Math.hypot(x - is.circle[0], z - is.circle[1]) - is.circle[2];
    d = Math.max(d, -(s + 4 * nShore.noise2(x / 40, z / 40)));
  }
  return d;
}

function qichunWater(x, z) {
  const Q = QICHUN;
  let d = 1e9;
  for (const [cx, cz, rx, rz] of Q.lakes) d = Math.min(d, sdEllipse(x, z, cx, cz, rx, rz));
  for (const l of Q.links) d = Math.min(d, distPolyline(x, z, l).d - 8);
  d += 8 * nShore.fbm2(x / 110 + 1.3, z / 110, 2);
  for (const [cx, cz, r] of Q.islands) d = Math.max(d, r - Math.hypot(x - cx, z - cz) + 5 * nShore.noise2(x / 35, z / 35));
  return d;
}

// 各组成部分的包围盒（外扩），用于跳过远处的计算。regular 河道（金水河等石砌御河）不加岸线噪声，单独计算。
const CANAL_BB = L.CANALS.map((c) => {
  const xs = c.points.map((p) => p[0]), zs = c.points.map((p) => p[1]);
  return [Math.min(...xs) - c.width - 20, Math.min(...zs) - c.width - 20, Math.max(...xs) + c.width + 20, Math.max(...zs) + c.width + 20];
});
const inBB = (x, z, b) => x > b[0] && x < b[2] && z > b[1] && z < b[3];

/** 未加岸线噪声的精确水体 SDF（米）：< 0 在水中 */
function waterCore(x, z) {
  let d = 1e9;
  if (x > -400 && x < 400 && z > -400 && z < 400) d = Math.min(d, jiuzhouWater(x, z));
  if (x > -200 && x < 200 && z > 180 && z < 420) d = Math.min(d, sdEllipse(x, z, L.QIANHU.center[0], L.QIANHU.center[1], L.QIANHU.radii[0], L.QIANHU.radii[1]));
  if (x > 520 && x < 1120 && z > -580 && z < 240) d = Math.min(d, fuhaiWater(x, z));
  for (let i = 0; i < L.CANALS.length; i++) {
    if (L.CANALS[i].regular || !inBB(x, z, CANAL_BB[i])) continue;
    const c = L.CANALS[i];
    d = Math.min(d, distPolyline(x, z, c.points).d - c.width / 2);
  }
  for (const [cx, cz, rx, rz] of PONDS) {
    if (Math.abs(x - cx) < rx + 40 && Math.abs(z - cz) < rz + 40) d = Math.min(d, sdEllipse(x, z, cx, cz, rx, rz));
  }
  if (x > 1240 && x < 2120 && z > -440 && z < 250) d = Math.min(d, changchunWater(x, z));
  if (x > 1180 && x < 2180 && z > 340 && z < 1050) d = Math.min(d, qichunWater(x, z));
  return d;
}

/** 规整水体（不加岸线噪声）：西洋楼方河、金水河等 regular 河道。远处返回 1e9 */
function regularWater(x, z) {
  let d = 1e9;
  const fh = L.XIYANGLOU.fanghe;
  if (Math.abs(x - fh.center[0]) < fh.size[0] / 2 + 60 && Math.abs(z - fh.center[1]) < fh.size[1] / 2 + 60) {
    d = sdRoundRect(x, z, fh.center[0], fh.center[1], fh.size[0] / 2, fh.size[1] / 2, 2);
  }
  for (let i = 0; i < L.CANALS.length; i++) {
    const c = L.CANALS[i];
    if (!c.regular || !inBB(x, z, CANAL_BB[i])) continue;
    // 御河宽度沿程略有收放（±6%），岸线保持规整
    const q = distPolyline(x, z, c.points);
    d = Math.min(d, q.d - c.width / 2 * (1 + 0.06 * Math.sin(q.t * 17.0 + i)));
  }
  return d;
}
/** 到规整河道的距离（驳岸权重用） */
function regularNear(x, z) { return regularWater(x, z); }

function shoreNoise(x, z) {
  const amp = lerp(4.0, 1.2, revetAt(x, z));
  return amp * nShore.fbm2(x / 55, z / 55, 3) + 0.8 * noiseB.noise2(x / 14, z / 14) * (amp / 4);
}

// ---- 园外：昆明湖（landscape r6b，只在镜头 11 鸟瞰里看得到；园区 2 m 栅格之外，解析计算）
const KM_BB = (() => {
  const P = L.FAR.kunminghu?.poly || [];
  const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
  return P.length ? [Math.min(...xs) - 320, Math.min(...zs) - 320, Math.max(...xs) + 320, Math.max(...zs) + 320] : null;
})();
/** 昆明湖有符号距离（米，< 0 为水）；包围盒外返回 1e9 */
export function kunmingSD(x, z) {
  const K = L.FAR.kunminghu;
  if (!K || !KM_BB || x < KM_BB[0] || x > KM_BB[2] || z < KM_BB[1] || z > KM_BB[3]) return 1e9;
  let d = sdPolygon(x, z, K.poly) + 14 * nShore.fbm2(x / 160 + 9.1, z / 160, 3) + 3 * nShore.noise2(x / 40, z / 40);
  if (K.island) d = Math.max(d, K.island[2] - Math.hypot(x - K.island[0], z - K.island[1]));
  return d;
}

/** 不经缓存的精确水体 SDF */
export function waterSDFExact(x, z) {
  const d = waterCore(x, z), r = regularWater(x, z);
  if (d > 40) return Math.min(d, r); // 远离岸线：噪声无关紧要
  return Math.min(d + shoreNoise(x, z), r);
}

// ---- 2 m 栅格缓存（园区范围）
export const WATER_GRID = { x0: -800, z0: -820, x1: 2240, z1: 1120, cell: 2 };
let WG = null;
function buildWaterGrid() {
  const G = WATER_GRID;
  const nx = Math.round((G.x1 - G.x0) / G.cell) + 1, nz = Math.round((G.z1 - G.z0) / G.cell) + 1;
  const data = new Float32Array(nx * nz);
  // 先用 8 m 粗网格判断是否远离岸线，远处直接取粗值（核心 SDF 已足够），近岸精确计算
  const C = 8, k = C / G.cell;
  const cnx = Math.ceil((nx - 1) / k) + 1, cnz = Math.ceil((nz - 1) / k) + 1;
  const coarse = new Float32Array(cnx * cnz);
  for (let j = 0; j < cnz; j++) for (let i = 0; i < cnx; i++) coarse[j * cnx + i] = Math.min(waterCore(G.x0 + i * C, G.z0 + j * C), regularWater(G.x0 + i * C, G.z0 + j * C));
  for (let j = 0; j < nz; j++) {
    const z = G.z0 + j * G.cell;
    for (let i = 0; i < nx; i++) {
      const x = G.x0 + i * G.cell;
      const ci = Math.min(cnx - 1, Math.round(i / k)), cj = Math.min(cnz - 1, Math.round(j / k));
      const c = coarse[cj * cnx + ci];
      data[j * nx + i] = c > 60 ? c : waterSDFExact(x, z);
    }
  }
  WG = { nx, nz, data };
  return WG;
}

/** 水体有符号距离（米）：< 0 在水中，> 0 在岸上。由 terrain 定义，water 等模块据此取形。 */
export function waterSDF(x, z) {
  const G = WATER_GRID;
  if (x <= G.x0 || x >= G.x1 || z <= G.z0 || z >= G.z1) return Math.min(Math.max(Math.min(waterCore(x, z), regularWater(x, z)), 50), kunmingSD(x, z));
  const g = WG || buildWaterGrid();
  const fx = (x - G.x0) / G.cell, fz = (z - G.z0) / G.cell;
  const i = Math.min(g.nx - 2, Math.floor(fx)), j = Math.min(g.nz - 2, Math.floor(fz));
  const tx = fx - i, tz = fz - j, d = g.data, o = j * g.nx + i;
  return (d[o] * (1 - tx) + d[o + 1] * tx) * (1 - tz) + (d[o + g.nx] * (1 - tx) + d[o + g.nx + 1] * tx) * tz;
}

export function isWater(x, z) { return waterSDF(x, z) < 0; }

/** 水体 SDF 的 2 m 栅格（只读；等值线提取、掩膜纹理用）：{ x0, z0, cell, nx, nz, data } */
export function waterGrid() {
  const g = WG || buildWaterGrid();
  return { x0: WATER_GRID.x0, z0: WATER_GRID.z0, cell: WATER_GRID.cell, nx: g.nx, nz: g.nz, data: g.data };
}

// ------------------------------------------------------------ 土山
// HILLS 项：[x, z, 半径, 高, 拉长倍数=1, 走向角(罗盘度)=0, 贴台地=0]；拉长的是长条土岗（园林里分隔景区的"岗"）
// 第 7 项（terrain r3）> 0 表示"贴台地的小土阜"：不按台地外缘 30 m 渐变抹平，只在台地内 2 m 以内收到 0、
// 台地外该距离（米）内恢复全高——用于院落两侧紧贴院墙的土阜（上下天光楼后）。
const HILLS_N = L.HILLS.map((h, i) => {
  const [x, z, r, hh, st = 1, ang = 0, soft = 0] = h;
  const a = (ang * Math.PI) / 180;
  const ext = r * Math.max(st, 1) * 1.7;
  const exempt = padSD(x, z) < 0;
  return { x, z, r, hh, st, ux: Math.sin(a), uz: -Math.cos(a), seed: i * 13.7, bb: [x - ext, z - ext, x + ext, z + ext], exempt, soft, kind: exempt ? 2 : soft > 0 ? 1 : 0 };
});
const SOFT_MAX = Math.max(0, ...HILLS_N.map((H) => H.soft));
/**
 * 土山高度（未经台地抹平与水体下挖）。exempt = true 时只算台地内的特例山（线法山）；
 * 默认（false）返回普通土山与贴台地土阜的合成高度。
 */
export function hillsAt(x, z, exempt = false) {
  if (exempt === true) return hillsPart(x, z, 2);
  const a = hillsPart(x, z, 0);
  if (!SOFT_MAX) return a;
  const b = hillsPart(x, z, 1);
  return b > 0 ? Math.max(0, smax0(a, b, 1.5)) : a;
}
/** kind：0 普通土山，1 贴台地土阜，2 台地内特例山 */
function hillsPart(x, z, kind) {
  let h = 0;
  for (const H of HILLS_N) {
    if (H.kind !== kind) continue;
    if (x < H.bb[0] || x > H.bb[2] || z < H.bb[1] || z > H.bb[3]) continue;
    const dx = x - H.x, dz = z - H.z;
    const u = dx * H.ux + dz * H.uz, v = -dx * H.uz + dz * H.ux;
    // 外形扭曲，避免圆锥感
    const w1 = nHill.noise2(x / 70 + H.seed, z / 70), w2 = nHill.noise2(x / 70 - H.seed, z / 70 + 5.3);
    let q = Math.hypot(u / (H.r * H.st), v / H.r) + 0.22 * w1 + 0.08 * w2;
    if (q >= 1.6) continue;
    const w = 1 - q / 1.6;
    // 山脊沿走向起伏（鞍部与次峰）
    const along = H.st > 1.2 ? 0.72 + 0.28 * nHill.noise2(u / (H.r * 0.9) + H.seed, 3.7) : 1;
    // r3：起伏噪声放大尺度、减少倍频（原 38 m 三倍频在俯视镜头里像一片小土包）
    let hv = H.hh * along * w * w * (3 - 2 * w) * (0.87 + 0.22 * noiseA.fbm2(x / 58, z / 58, 2));
    // 冲沟：小尺度的负向起伏，坡上明显、顶上和脚下弱
    hv -= 0.9 * Math.abs(nHill.noise2(x / 22, z / 22)) * Math.sin(Math.PI * w) * Math.min(1, H.hh / 10);
    if (hv > h) h = smax0(h, hv, 1.5);
  }
  return Math.max(0, h);
}
function smax0(a, b, k) { return -smin(-a, -b, k); }

// ------------------------------------------------------------ 园外远景
// 园区外轮廓（圆明、长春、绮春三园合成的矩形并集）的有符号距离
export function gardenSD(x, z) {
  // 长春园北界外扩到 z ≈ -780（terrain r2：西洋楼 r2 校正后黄花阵北缘到 z ≈ -716，园墙与林带要包住它）
  return Math.min(sdRoundRect(x, z, 275, -25, 925, 675, 40), sdRoundRect(x, z, 1675, 135, 475, 915, 40));
}

const nEdge = new Simplex(2107);
/**
 * 园林边缘的"林缘"距离（terrain r3）：gardenSD 减去一段不规则的外溢宽度（0–120 m），
 * 园内林木按它外溢到园界之外，打破鸟瞰里园界那道直线；园外田块、林带也从它算起。
 */
export function gardenEdge(x, z) {
  let sp = 55 + 55 * nEdge.fbm2(x / 260 + 1.3, z / 260 - 0.7, 3) + 18 * nEdge.noise2(x / 55, z / 55);
  // 园北（镜头 2、3、5 北望）：园外林带再加宽 60–200 m，远看连成林海而不是麦田里的散树
  if (z < -600) sp += (60 + 140 * (0.5 + 0.5 * nEdge.fbm2(x / 180 - 4.1, z / 180, 2))) * smoothstep(-600, -760, z);
  // 方壶胜境背后（镜头 5 画面顶边落在 z≈−800）：园外林地多铺出一段，不露麦田
  const fh = Math.hypot((x - 960) / 380, (z + 790) / 160);
  if (fh < 1.5) sp += 110 * (1 - smoothstep(0.8, 1.5, fh));
  return gardenSD(x, z) - Math.max(0, sp);
}

/** 远山包络 + 侵蚀纹理。单条山脉：沿 spine 折线、宽 width、峰高 height[lo,hi] */
function rangeAt(x, z, R) {
  const { d, t } = distPolyline(x, z, R.spine);
  const w = R.width;
  if (d > w * 2.6) return 0;
  const peak = lerp(R.height[0], R.height[1], 0.5 + 0.5 * nMtn.fbm2(t * R.waves, 0.37 + R.seed, 2));
  const dd = d * (1 + 0.35 * nMtn2.noise2(x / 5000 + R.seed, z / 5000));
  return peak * Math.exp(-((dd / w) ** 2));
}

/** 大山包络（西山、军都山）：farfield.js 以此为抬升场做侵蚀 */
export function mountainEnvelope(x, z) {
  const F = L.FAR;
  let env = 0;
  for (const k of ['xishan', 'jundushan']) {
    const R = F[k];
    if (!R) continue;
    env = Math.max(env, rangeAt(x, z, { spine: R.spine || [R.from, R.to], width: R.width || 3000, height: R.height, waves: R.waves || 4, seed: R.seed || 0 }));
  }
  return env * smoothstep(500, 1800, gardenSD(x, z));
}

// ---- 侵蚀后的远山网格（terrain 模块构建后注册；未注册时用解析近似）
let FG = null;
export function setFarGrid(g) { FG = g; }
function cubic(p0, p1, p2, p3, t) {
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}
function sampleFar(x, z) {
  const g = FG;
  const fx = (x - g.x0) / g.cell, fz = (z - g.z0) / g.cell;
  if (fx < 1 || fz < 1 || fx > g.nx - 3 || fz > g.nz - 3) return 0;
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, d = g.data, nx = g.nx;
  const row = (jj) => { const o = jj * nx; return cubic(d[o + i - 1], d[o + i], d[o + i + 1], d[o + i + 2], tx); };
  return Math.max(0, cubic(row(j - 1), row(j), row(j + 1), row(j + 2), tz));
}

/**
 * 万寿山（landscape r6b）：东西向长脊，脊顶略平、两端收；脊线偏北，南坡（前山）陡、北坡（后山）缓；
 * 前山中轴（佛香阁）一带略隆起；坡面几道浅沟。临湖处收到 0（山脚直接入昆明湖）。
 */
function wanshouAt(x, z) {
  const m = L.FAR.wanshoushan, R = L.FAR.wanshouRidge;
  const u = (x - m.center[0]) / m.radius[0], v = (z - m.center[1]) / m.radius[1];
  if (Math.abs(u) > 1.15 || v < -2.0 || v > 1.5) return 0;
  const uw = u * (1 + 0.06 * nMtn2.noise2(z / 300, 3.3));
  const a = Math.max(0, 1 - Math.abs(uw) ** 2.4) ** 0.9 * (1 + 0.07 * Math.exp(-((u / 0.22) ** 2)) - 0.08 * smoothstep(-0.2, -0.9, u));
  if (a <= 0) return 0;
  const dv = v - R.ridgeV - 0.08 * Math.sin(u * 2.6);
  const w = dv > 0 ? R.south : R.north;
  const c = Math.max(0, 1 - (dv / w) ** 2) ** 1.25;
  if (c <= 0) return 0;
  const gully = 1 - 0.14 * smoothstep(0.45, 0.85, nMtn.ridged2(x / 170, z / 120, 2)) * smoothstep(0.15, 0.5, Math.abs(dv));
  let h = m.height * a * c * gully * (0.93 + 0.1 * nMtn2.fbm2(x / 240, z / 240, 3));
  // 山脚入湖：离昆明湖岸 0–45 m 收到 0
  h *= smoothstep(0, 45, kunmingSD(x, z));
  return h;
}
/** 玉泉山（landscape r6b）：南北向长条，三峰（主峰玉峰塔、北峰妙高塔、南端低峰），峰间鞍部 */
function yuquanAt(x, z) {
  const m = L.FAR.yuquanshan, R = L.FAR.yuquanRidge;
  const u = (x - m.center[0]) / m.radius[0], v = (z - m.center[1]) / m.radius[1];
  if (Math.abs(u) > 1.7 || Math.abs(v) > 1.5) return 0;
  // 山体底座：长条，脊线随峰略弯
  const base = Math.max(0, 1 - Math.abs(v) ** 2.2) ** 1.1 * 0.5;
  let pk = base;
  for (const [px, pz, k] of R.peaks) {
    const dx = (x - px) / (m.radius[0] * 0.62), dz = (z - pz) / (m.radius[1] * 0.3);
    pk = Math.max(pk, k * Math.exp(-(dx * dx + dz * dz)) );
  }
  const c = Math.max(0, 1 - u * u / 2.4) ** 1.6;
  const h = m.height * pk * c * (0.9 + 0.16 * nMtn2.fbm2(x / 200 + 3.7, z / 200, 3));
  return Math.max(0, h);
}

/** 园外远景：西山、军都山、百望山、玉泉山、万寿山。园内返回 0。 */
export function farLand(x, z) {
  const F = L.FAR;
  const gs = gardenSD(x, z);
  if (gs < 500) return 0;
  let h = 0;
  if (FG) {
    h = sampleFar(x, z);
    // 网格以下的细部：小冲沟与岩坎（幅度随山高）
    if (h > 5) h += h * 0.05 * (nMtn.ridged2(x / 900, z / 900, 3) - 0.45) + Math.min(h, 200) * 0.04 * nMtn2.noise2(x / 260, z / 260);
  } else {
    const env = mountainEnvelope(x, z);
    if (env > 1) h = env * clamp(0.3 + 0.55 * noiseA.ridged2(x / 5200, z / 5200, 4), 0.05, 1.1);
  }
  // landscape r6b：昆明湖一带是平原，西山山麓的缓坡尾巴在湖周 250 m 内收平（湖面与岸齐平，不成"火山口"）
  if (h > 0) { const kd = kunmingSD(x, z); if (kd < 250) h *= smoothstep(0, 250, kd); }
  // landscape r6b：万寿山、玉泉山按真实山形（长脊 / 三峰），其余低山丘圆浑
  if (F.wanshouRidge) h = Math.max(h, wanshouAt(x, z));
  if (F.yuquanRidge) h = Math.max(h, yuquanAt(x, z));
  // 低山丘：百望山（以及没有专门山形时的玉泉山、万寿山）（土石小山，圆浑）
  for (const k of ['baiwangshan', 'yuquanshan', 'wanshoushan']) {
    const m = F[k];
    if (!m) continue;
    if ((k === 'wanshoushan' && F.wanshouRidge) || (k === 'yuquanshan' && F.yuquanRidge)) continue;
    const q = Math.hypot((x - m.center[0]) / m.radius[0], (z - m.center[1]) / m.radius[1]);
    if (q > 1.6) continue;
    let base = m.height * Math.max(0, 1 - (q * q) / 2.56) ** 1.6 * (0.88 + 0.22 * nMtn2.fbm2(x / 260, z / 260, 3));
    if (m.pagoda) {
      // 玉峰塔所在主峰：塔址处为峰顶
      const dp = Math.hypot(x - m.pagoda[0], z - m.pagoda[1]);
      base = Math.max(base, m.height * 1.08 * Math.exp(-((dp / (m.radius[0] * 0.55)) ** 2)));
    }
    h = Math.max(h, base);
  }
  // terrain r4：园北中景低丘（圆浑的土丘，长轴随走向旋转；相邻丘之间平滑相接）
  if (F.lowhills) {
    for (const [cx, cz, H, ra, rb, az] of F.lowhills) {
      const dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz > (ra * 1.7) ** 2) continue;
      const a = (az * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a);
      const u = (dx * ux + dz * uz) / ra, v = (dz * ux - dx * uz) / rb;
      const wob = 0.12 * nMtn2.fbm2(x / 420 + cx * 1e-3, z / 420, 2);
      const q = Math.hypot(u, v) * (1 + wob);
      if (q > 1.6) continue;
      const hh = H * Math.max(0, 1 - (q * q) / 2.56) ** 1.8 * (0.86 + 0.24 * nMtn2.fbm2(x / 300 + 7.1, z / 300, 3));
      h = h + hh - h * hh / Math.max(h + hh, 1) * 0.6; // 软并集：重叠处略高于单丘，不出折线
    }
  }
  return h * smoothstep(500, 1800, gs);
}

// ------------------------------------------------------------ 地形
/** 园外地坪：平原向外缓缓抬高（北京西北郊的冲积扇） */
function plainAt(x, z) {
  const gs = gardenSD(x, z);
  if (gs <= 0) return 0;
  const k = smoothstep(0, 900, gs);
  return k * (2.2 + 1.4 * noiseC.fbm2(x / 1800, z / 1800, 3)) + smoothstep(2000, 14000, gs) * 18;
}

// ------------------------------------------------------------ 叠山陡坎（terrain r2）
// 土山坡上切出近乎直立的陡坎：坎前挖出一片平台（坎脚高 = 原坡在坎脚处的高度），坎后抬起一道石岗，
// 坎面由 rockery 沿坎脚线用黄石垒成叠石峭壁（registry.terrain.scarps）。
// 每项：c 坎脚中点 [x,z]；az 坎面朝向（罗盘度，朝外/朝镜头）；hl 半长（m）；H 坎高（m）；bend 弧度（坎脚线弯向山内的矢高，m）。
export const SCARPS = [
  { name: '寿山南坎', c: [-22, 412], az: 185, hl: 20, H: 4.6, bend: 4 },
  { name: '寿山东坎', c: [44, 404], az: 160, hl: 12, H: 3.6, bend: 2.5 },
  { name: '上下天光后山坎', c: [-36, -296], az: 175, hl: 22, H: 5.2, bend: 5 },
  { name: '方壶后山坎', c: [878, -547], az: 192, hl: 26, H: 6.0, bend: 6 },
].map((S) => {
  const a = (S.az * Math.PI) / 180;
  const nx = Math.sin(a), nz = -Math.cos(a);   // 朝外（坎前）
  const tx = -nz, tz = nx;                        // 沿坎脚线
  return { ...S, nx, nz, tx, tz, bb: [S.c[0] - S.hl - 40, S.c[1] - S.hl - 40, S.c[0] + S.hl + 40, S.c[1] + S.hl + 40] };
});
function scarpBase(S) {
  if (S.yF == null) {
    S.yF = 0; // 防递归
    S.yF = hillsAt(S.c[0], S.c[1]);
  }
  return S.yF;
}
/** 坎脚线的局部坐标：u 沿线（-hl..hl），d 离坎脚（> 0 在坎后/山内） */
function scarpLocal(S, x, z) {
  const dx = x - S.c[0], dz = z - S.c[1];
  const u = dx * S.tx + dz * S.tz;
  const t = clamp(u / S.hl, -1.3, 1.3);
  // 弧形坎脚：中段向山内凹进 bend
  const d = -(dx * S.nx + dz * S.nz) - S.bend * (1 - t * t) - 0.8 * nHill.noise2(u / 7 + S.c[0], 1.7);
  return { u, d };
}
/** 在土山高度 h 上切出陡坎（只作用于土山分量） */
function applyScarps(x, z, h) {
  for (const S of SCARPS) {
    if (x < S.bb[0] || x > S.bb[2] || z < S.bb[1] || z > S.bb[3]) continue;
    const { u, d } = scarpLocal(S, x, z);
    const lat = 1 - smoothstep(S.hl - 10, S.hl + 3, Math.abs(u));
    if (lat <= 0 || d < -28 || d > 26) continue;
    const yF = scarpBase(S);
    // 坎顶起伏：几处高起的石峰与低垭，两端随 lat 渐低
    const crest = 0.72 + 0.2 * Math.cos(u / S.hl * 2.2) + 0.1 * nHill.noise2(u / 9 + S.c[1], 4.2);
    const top = yF + S.H * crest * (0.55 + 0.45 * lat);
    // 坎前：挖到坎脚高度，向外 18 m 渐回原坡；坎后：抬到坎顶，向内约 10 m 渐回原坡（圆浑的石岗，不成平台）
    const front = Math.min(h, lerp(yF, h, smoothstep(0.5, 18, -d)));
    const back = Math.max(h, lerp(top, h, Math.sqrt(smoothstep(1.2, 11, d))));
    const k = smoothstep(-0.4, 1.1, d);
    const hv = lerp(front, back, k);
    h = lerp(h, hv, lat);
  }
  return h;
}

// ------------------------------------------------------------ 蓬岛瑶台三岛：岛内压平到 fuhai 驳岸内侧（略低于其岛内草地 1.18）
const PENGDAO_Y = 1.0;
function pengdaoSD(x, z) {
  const P = L.PENGDAO_YAOTAI.islands;
  let d = 1e9;
  for (let i = 0; i < P.length; i++) {
    const [ix, iz, r] = P[i];
    if (Math.abs(x - ix) > r + 30 || Math.abs(z - iz) > r + 30) continue;
    d = Math.min(d, i === 0 ? sdRoundRect(x, z, ix, iz, r, r * 0.9, 12) : Math.hypot(x - ix, z - iz) - r);
  }
  return d;
}

// ------------------------------------------------------------ 坦坦荡荡金鱼池（terrain r2）
// jiuzhou 的院落中心是自适应求出的（岛上离水最远点，见 sites.js islandSite），这里按同一算法复算，
// 在池内把地形下挖到池底以下，让池水可以降到池壁之下。导出 tantanPond() 供 jiuzhou 核对。
let TANTAN;
export function tantanPond() {
  if (TANTAN !== undefined) return TANTAN;
  TANTAN = null; // 计算期间（heightAt 递归）视为无池
  const s = L.NINE_ISLANDS.find((q) => q.id === 8);
  if (!s) return TANTAN;
  const a = (s.bearing * Math.PI) / 180, r0 = 168;
  const c0 = [Math.sin(a) * r0, -Math.cos(a) * r0];
  const R = 48, M2 = 40, st = 2, ext = [30, 32];
  const wet = [];
  for (let x = c0[0] - R - M2; x <= c0[0] + R + M2; x += st) for (let z = c0[1] - R - M2; z <= c0[1] + R + M2; z += st) if (waterSDF(x, z) < 0) wet.push(x, z);
  const want = Math.hypot(ext[0], ext[1]) + 3;
  let best = c0, bestScore = -1e9;
  for (let dx = -R; dx <= R; dx += 3) for (let dz = -R; dz <= R; dz += 3) {
    const x = c0[0] + dx, z = c0[1] + dz;
    if (Math.abs(x) < 132 && z > 106 && z < 250) continue;
    if (waterSDF(x, z) <= 0) continue;
    let own = true;
    for (const t of L.NINE_ISLANDS) if (t.id !== 1 && t.id !== 8 && Math.hypot(x - t.center[0], z - t.center[1]) < Math.hypot(x - s.center[0], z - s.center[1])) { own = false; break; }
    if (!own) continue;
    let d2 = 1e9;
    for (let i = 0; i < wet.length; i += 2) { const ex = wet[i] - x, ez = wet[i + 1] - z; const q = ex * ex + ez * ez; if (q < d2) d2 = q; }
    const sc = Math.min(Math.sqrt(d2), want) - 0.05 * Math.hypot(dx, dz) - 0.5 * Math.max(0, heightAt(x, z) - L.GROUND - 1);
    if (sc > bestScore) { bestScore = sc; best = [x, z]; }
  }
  // 池：院落局部 (0, +2)，内壁半边长 12.7 × 8.7（坐北朝南，局部轴与世界轴一致）
  TANTAN = { center: [best[0], best[1] + 2], inner: [12.7, 8.7], outer: [13.3, 9.3], floor: L.GROUND - 1.75 };
  return TANTAN;
}
function pondCut(x, z, h) {
  const P = TANTAN === undefined ? tantanPond() : TANTAN;
  if (!P) return h;
  const qx = Math.abs(x - P.center[0]), qz = Math.abs(z - P.center[1]);
  if (qx > P.outer[0] || qz > P.outer[1]) return h;
  // 内壁以内挖到池底以下；内壁到外壁之间（池壁石块覆盖）陡升回地面
  const e = Math.max((qx - P.inner[0]) / (P.outer[0] - P.inner[0]), (qz - P.inner[1]) / (P.outer[1] - P.inner[1]));
  return Math.min(h, lerp(P.floor, h, clamp(e, 0, 1)));
}
/** 需要加密地形网格的小区域（[x0,z0,x1,z1]，lod.js 用）：池、陡坎 */
export function detailZones() {
  const out = [];
  const P = tantanPond();
  if (P) out.push([P.center[0] - 16, P.center[1] - 12, P.center[0] + 16, P.center[1] + 12]);
  for (const S of SCARPS) out.push([S.c[0] - S.hl - 6, S.c[1] - S.hl - 6, S.c[0] + S.hl + 6, S.c[1] + S.hl + 6]);
  return out;
}
/** 陡坎描述（rockery 用）：坎脚线点列 [{x,z,nx,nz}]（nx,nz 朝外）、坎脚高 yF、坎高 H */
export function scarpLines(step = 1.15) {
  return SCARPS.map((S) => {
    const pts = [];
    const n = Math.max(4, Math.round((2 * S.hl) / step));
    for (let i = 0; i <= n; i++) {
      const u = -S.hl + (2 * S.hl * i) / n, t = u / S.hl;
      const dIn = S.bend * (1 - t * t) + 0.8 * nHill.noise2(u / 7 + S.c[0], 1.7);
      // d = 0 处：沿法线向内移 dIn
      const x = S.c[0] + S.tx * u - S.nx * dIn, z = S.c[1] + S.tz * u - S.nz * dIn;
      pts.push({ x, z, nx: S.nx, nz: S.nz });
    }
    return { name: S.name, pts, yF: L.GROUND + scarpBase(S), H: S.H, az: S.az };
  });
}

/** 平地（未下挖水体）的高度：地坪 + 起伏 + 土山（含陡坎），台地处抹平 */
export function groundAt(x, z) {
  const pad = padMask(x, z);
  const micro = 0.32 * noiseA.fbm2(x / 80, z / 80, 4) + 0.12 * noiseB.noise2(x / 19, z / 19);
  let land = (1 - pad) * (micro + applyScarps(x, z, hillsPart(x, z, 0)));
  if (SOFT_MAX) {
    // 贴台地土阜：只在台地内收到 0（院墙外几米即恢复全高）
    const sh = hillsPart(x, z, 1);
    if (sh > 0) land = Math.max(land, sh * smoothstep(-2, SOFT_MAX, padSD(x, z, SOFT_MAX + 2)) + (1 - pad) * micro);
  }
  const g = L.GROUND + Math.max(land, hillsPart(x, z, 2)) + plainAt(x, z);
  if (x > 700 && x < 940 && z > -180 && z < 60) {
    const pd = pengdaoSD(x, z);
    if (pd < 2.5) return lerp(PENGDAO_Y, g, smoothstep(1.6, 2.5, pd));
  }
  return g;
}

/** 驳岸岸顶高度（terrain r3）：地坪 g 不高于 GROUND + 1.3 时即 g；更高（土山临水）时限在 GROUND + 1.3 */
export function revetTop(g) { return Math.min(g, L.GROUND + 1.3); }
/** 岸坡剖面：s = waterSDF，g = 平地高度，r = 驳岸权重 */
function bankProfile(x, z, s, g, r) {
  const depth = 1.7 + 0.7 * nBed.fbm2(x / 90, z / 90, 3);
  let hn, hr;
  if (s >= 0) {
    // 自然缓坡：坡宽随岸上高度增加；近水处略陡、坡顶圆缓
    const wn = 6 + 3.5 * (0.5 + 0.5 * nRev.noise2(x / 30, z / 30)) + 2.2 * Math.max(0, g - L.GROUND);
    const t = clamp(s / wn, 0, 1);
    hn = g * (1 - (1 - t) * (1 - t));
    // 青石驳岸：0.8 m 内从水下直立到岸顶（石块由 rockery 摆放，地形着色给出石面兜底）。
    // terrain r3：岸顶限高 revetTop(g)——土山临水处不再整面直立成十几米的石壁（镜头 5 的两处白色陡坎），
    // 驳岸以上按自然坡退回山坡。
    const top = revetTop(g);
    if (s <= 0.8) hr = lerp(-0.35, top, smoothstep(0, 0.8, s));
    else if (g <= top) hr = g;
    else { const t2 = clamp((s - 0.8) / (3 + 1.6 * (g - top)), 0, 1); hr = lerp(top, g, 1 - (1 - t2) * (1 - t2)); }
  } else {
    const ws = -s;
    hn = -depth * Math.pow(smoothstep(0, 22, ws), 0.8);
    hr = -0.35 - (depth - 0.35) * smoothstep(0, 7, ws);
  }
  return lerp(hn, hr, r);
}

export function heightAt(x, z) {
  const g = groundAt(x, z);
  let h = g;
  const s = waterSDF(x, z);
  if (s < 40) {
    const wn = 6 + 3.5 + 2.2 * Math.max(0, g - L.GROUND);
    if (s < wn + 1) h = bankProfile(x, z, s, g, revetAt(x, z));
  }
  h = pondCut(x, z, h);
  const far = farLand(x, z);
  return far > 0 ? h + far : h;
}

export function normalAt(x, z, e = 1) {
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  const nx = -hx, ny = 2 * e, nz = -hz;
  const l = Math.hypot(nx, ny, nz);
  return [nx / l, ny / l, nz / l];
}
export function slopeAt(x, z, e = 1) { return 1 - normalAt(x, z, e)[1]; }
