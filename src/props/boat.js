// 船：画舫（pleasure）、小舟（skiff，乌篷）、龙舟（dragon）。
// 名义坐标：船长 1（放置时按 slot.size = 船长缩放），船首朝 +Z，水线 y = 0（船底吃水在水下）。
// 船身由横截面放样而成（平底、外飘舷、首尾起翘），彩绘按高度分带：水下深色、舷侧朱红 / 黑漆、
// 舷边贴金线与青绿彩带。
import * as THREE from 'three';
import { Parts, M } from './geo.js';
import { finial, miniRoof } from './parts.js';
import { C } from './mats.js';

/**
 * 放样船身。L 长、W 宽、D 舷高（水线以上）、T 吃水；sheer = 首尾起翘高度；bands = [[yTop, col, rough, metal], ...]（自下而上）
 */
function hull(B, { L, W, D, T, sheer = 0.3, bowRise = 1, nx = 28, ny = 8, bands, blunt = 0.35 }) {
  const sec = (t) => {
    // t ∈ [0,1]：0 = 船尾，1 = 船首
    const u = t * 2 - 1;
    const hw = (W / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), 0.45) + (u < 0 ? (W / 2) * blunt * Math.pow(Math.max(0, -u), 6) : 0);
    const top = D + sheer * Math.pow(Math.abs(u), 2.2) * (u > 0 ? bowRise : 1);
    const bot = -T * (1 - Math.pow(Math.abs(u), 3)) + Math.pow(Math.abs(u), 4) * 0.25 * D;
    return { z: (t - 0.5) * L, hw: Math.max(0.02 * W, hw), top, bot };
  };
  // 色带按"距舷边的高度"定义（彩带随舷弧起伏），bands = [[dTop, col, rough, metal]]：
  // dTop = 该带上沿到舷边的距离（米，自下而上递减，最后一条为 0）；水线以下另涂深色
  const rows = [];
  // 行：龙骨 → 各色带边界（重复顶点做硬边）→ 舷边
  const bnds = bands.map((b) => b[0]);
  for (let bi = 0; bi < bands.length; bi++) {
    const d0 = bi === 0 ? Infinity : bnds[bi - 1], d1 = bnds[bi];
    const sub = bi === 0 ? Math.max(2, ny - bands.length) : 1;
    for (let k = 0; k <= sub; k++) rows.push({ band: bi, d0, d1, k, sub });
  }
  for (const side of [-1, 1]) {
    const P = [], N = [], U = [], I = [], COL = [], RM = [];
    const nr = rows.length;
    for (let i = 0; i <= nx; i++) {
      const s = sec(i / nx);
      const H = s.top - s.bot;
      for (const r of rows) {
        // 该行的 y：第一条带从龙骨到（舷边 - d1），其余带在 (舷边 - d0) … (舷边 - d1)
        const yA = r.band === 0 ? s.bot : Math.max(s.bot, s.top - r.d0);
        const yB = Math.max(s.bot, s.top - r.d1);
        const y = yA + (yB - yA) * (r.k / r.sub);
        const v = (y - s.bot) / Math.max(1e-4, H);
        const flare = Math.sin(Math.min(1, v * 1.6) * Math.PI / 2);
        const x = side * s.hw * (0.55 + 0.45 * flare) * (v < 0.02 ? 0.55 : 1);
        P.push(x, y, s.z); N.push(0, 0, 0); U.push(i / nx, v);
        const b = bands[r.band];
        const wet = y < 0.0;
        COL.push(wet ? [0.03, 0.028, 0.024] : b[1]); RM.push(wet ? [0.8, 0] : [b[2], b[3]]);
      }
    }
    for (let i = 0; i < nx; i++) for (let j = 0; j < nr - 1; j++) {
      if (rows[j + 1].k === 0) continue; // 色带边界：不连
      const a = i * nr + j, b = a + nr;
      if (side < 0) I.push(a, b, a + 1, a + 1, b, b + 1); else I.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(I);
    g.computeVertexNormals();
    const n0 = B.n;
    let vi = 0;
    B.add(g, null, { colFn: () => COL[vi++] });
    for (let i = n0; i < B.n; i++) { B.A[i * 4 + 2] = RM[i - n0][0]; B.A[i * 4 + 3] = RM[i - n0][1]; }
  }
  return sec;
}

/** 甲板：舷内平板 */
function deck(B, sec, y, z0, z1, n = 12, inset = 0.92) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const z = z0 + (z1 - z0) * (i / n);
    // 找对应 t
    const s = sec(0.5 + z / 1); // L 已归一 1
    pts.push([z, s.hw * inset]);
  }
  for (let i = 0; i < n; i++) {
    const [za, wa] = pts[i], [zb, wb] = pts[i + 1];
    B.quad([-wa, y, za], [-wb, y, zb], [wb, y, zb], [wa, y, za], [0, 1, 0]);
  }
}

/** 甲板纵向板缝（近景）：几条压暗的细条，宽约船宽的 1% */
function deckSeams(B, sec, y, z0, z1, n = 5) {
  const keep = B.st.col;
  B.set({ col: [0.05, 0.032, 0.02] });
  for (let k = 1; k < n; k++) {
    const f = k / n - 0.5;
    const pts = [];
    for (let i = 0; i <= 8; i++) { const z = z0 + (z1 - z0) * (i / 8); pts.push([z, sec(0.5 + z).hw * 0.9 * f * 2]); }
    for (let i = 0; i < 8; i++) {
      const [za, xa] = pts[i], [zb, xb] = pts[i + 1], w = 0.0012;
      B.quad([xa - w, y + 0.0006, za], [xb - w, y + 0.0006, zb], [xb + w, y + 0.0006, zb], [xa + w, y + 0.0006, za], [0, 1, 0]);
    }
  }
  B.set({ col: keep });
}

/** 卷棚船篷顶：沿 z 的拱形屋面，宽 w、长 l、拱高 h */
function archRoof(B, w, l, h, y, z, m = null, seg = 10) {
  const g = new THREE.CylinderGeometry(1, 1, l, seg * 2, 1, true, -Math.PI / 2, Math.PI);
  g.rotateX(-Math.PI / 2);
  g.scale(w / 2, h, 1);
  g.translate(0, y, z);
  B.add(g, m);
  // 内侧（双面）
  const g2 = g.clone();
  const idx = g2.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  const nn = g2.attributes.normal.array; for (let i = 0; i < nn.length; i++) nn[i] = -nn[i];
  B.add(g2, m);
}

/** 画舫：长 1（宽 0.24），首部敞台、中部三间船厅（朱红柱、槛窗、卷棚顶）、尾部小舱 */
export function pleasureBoat(lod = 0) {
  const P = new Parts();
  const H = P.get('paint');
  const L = 1, W = 0.25, D = 0.075, T = 0.03;
  const bands = [[0.046, [0.025, 0.02, 0.017], 0.4, 0], [0.024, C.red, 0.38, 0], [0.02, C.gold, 0.32, 1], [0.007, [0.04, 0.17, 0.2], 0.45, 0], [0.003, C.gold, 0.32, 1], [0, C.red, 0.38, 0]];
  const sec = hull(H, { L, W, D, T, sheer: 0.05, nx: lod === 0 ? 32 : 16, ny: lod === 0 ? 8 : 4, bands });
  // 第 6 轮：甲板压暗（原 0.22/0.14/0.08 在日照下读成新木板）；近景加纵向板缝
  H.set({ col: [0.13, 0.08, 0.045], z: 0.7, w: 0, ao: 0.9 });
  deck(H, sec, D - 0.004, -0.46, 0.46);
  if (lod === 0) deckSeams(H, sec, D - 0.004, -0.44, 0.44);
  // 船厅：中部 0.42 长
  const z0 = -0.18, z1 = 0.2, hw = W * 0.42, ch = 0.11, yD = D - 0.004;
  H.set({ col: C.red, z: 0.4, w: 0, ao: 1 });
  const cols = [];
  for (const z of [z0, (z0 * 2 + z1) / 3, (z0 + z1 * 2) / 3, z1]) for (const s of [-1, 1]) cols.push([s * hw, z]);
  for (const [x, z] of cols) H.cyl(0.006, 0.006, ch, 6, M(x, yD, z));
  // 槛墙 + 槛窗（窗用浅色棂格面 + 绿框）
  H.set({ col: [0.05, 0.16, 0.1], z: 0.45 });
  for (const s of [-1, 1]) {
    H.boxB(0.004, 0.035, z1 - z0, s * hw, yD, (z0 + z1) / 2);
    if (lod === 0) {
      H.set({ col: [0.45, 0.4, 0.3], z: 0.8, ao: 0.8 });
      H.boxB(0.003, 0.055, z1 - z0 - 0.01, s * hw, yD + 0.04, (z0 + z1) / 2);
      // 棂条
      H.set({ col: [0.06, 0.18, 0.11], z: 0.45, ao: 1 });
      for (let k = 0; k <= 12; k++) H.boxB(0.0045, 0.055, 0.0025, s * hw, yD + 0.04, z0 + 0.005 + (k / 12) * (z1 - z0 - 0.01));
      H.boxB(0.0045, 0.003, z1 - z0, s * hw, yD + 0.067, (z0 + z1) / 2);
      H.set({ col: [0.05, 0.16, 0.1], z: 0.45 });
    }
  }
  // 后壁
  H.boxB(hw * 2, ch, 0.004, 0, yD, z0);
  // 额枋（青绿彩画带）+ 挂落
  H.set({ col: [0.04, 0.17, 0.2], z: 0.45 });
  for (const s of [-1, 1]) H.boxB(0.006, 0.016, z1 - z0 + 0.012, s * hw, yD + ch - 0.016, (z0 + z1) / 2);
  H.boxB(hw * 2 + 0.012, 0.016, 0.006, 0, yD + ch - 0.016, z1);
  // 卷棚顶（灰筒瓦色）+ 檐口
  H.set({ col: [0.11, 0.115, 0.12], z: 0.75, ao: 1 });
  archRoof(H, hw * 2 + 0.05, z1 - z0 + 0.06, 0.035, yD + ch, (z0 + z1) / 2, null, lod === 0 ? 10 : 5);
  H.set({ col: C.red, z: 0.4 });
  // 首部敞台栏杆（朱红寻杖）
  for (const s of [-1, 1]) {
    for (let k = 0; k <= 6; k++) { const z = 0.22 + k * 0.035; const s2 = sec(0.5 + z); H.boxB(0.004, 0.03, 0.004, s * s2.hw * 0.88, yD, z); }
    H.tube([new THREE.Vector3(s * sec(0.72).hw * 0.88, yD + 0.03, 0.22), new THREE.Vector3(s * sec(0.8).hw * 0.88, yD + 0.03, 0.3), new THREE.Vector3(s * sec(0.92).hw * 0.88, yD + 0.03, 0.43)], 0.002, 4);
  }
  // 尾舱：小卷棚
  H.set({ col: [0.05, 0.16, 0.1], z: 0.45 });
  H.boxB(hw * 1.6, 0.06, 0.12, 0, yD, -0.3);
  H.set({ col: [0.11, 0.115, 0.12], z: 0.75 });
  archRoof(H, hw * 1.7, 0.14, 0.02, yD + 0.06, -0.3, null, lod === 0 ? 8 : 4);
  // 首尾彩旗杆 + 宝顶
  H.set({ col: C.gold, z: 0.35, w: 1 });
  finial(H, 0.008, M(0, yD + ch + 0.035, (z0 + z1) / 2));
  return P.build();
}

/** 小舟：乌篷小船（木色船身、竹篾拱篷），长 1 */
export function skiff(lod = 0) {
  const P = new Parts();
  const H = P.get('paint');
  const L = 1, W = 0.22, D = 0.06, T = 0.025;
  const wood = [0.095, 0.058, 0.034]; // 第 6 轮：桐油旧木（原 0.2/0.12/0.065 偏新、偏浅）
  const bands = [[0.012, wood, 0.65, 0], [0, [0.12, 0.07, 0.04], 0.6, 0]];
  const sec = hull(H, { L, W, D, T, sheer: 0.06, nx: lod === 0 ? 24 : 12, ny: lod === 0 ? 6 : 4, bands, blunt: 0.25 });
  H.set({ col: [0.085, 0.052, 0.03], z: 0.75, w: 0, ao: 0.85 });
  deck(H, sec, D - 0.012, -0.45, 0.45);
  // 坐板
  for (const z of [-0.25, 0.05, 0.3]) { const s = sec(0.5 + z); H.boxB(s.hw * 1.7, 0.006, 0.04, 0, D - 0.008, z); }
  // 乌篷：中部拱篷（深褐竹篾）
  H.set({ col: [0.06, 0.05, 0.035], z: 0.85, ao: 1 });
  archRoof(H, W * 0.82, 0.32, 0.075, D - 0.005, -0.06, null, lod === 0 ? 10 : 5);
  // 篷骨（细环）
  if (lod === 0) {
    H.set({ col: [0.1, 0.07, 0.04], z: 0.8 });
    for (let k = 0; k <= 5; k++) H.torus(W * 0.41, 0.0025, M(0, D - 0.005, -0.22 + k * 0.064, 0, [1, 0.075 / (W * 0.41), 1]), { arc: Math.PI, rs: 4, ts: 12 });
  }
  // 篙（斜搁船上）
  H.set({ col: [0.24, 0.19, 0.1], z: 0.7 });
  H.cyl(0.004, 0.003, 0.9, 5, M(0.05, D + 0.01, -0.45, 0, 1, Math.PI / 2 - 0.03));
  // 尾橹：橹柄搁在尾部橹檐上，橹板斜插入水（第 6 轮）
  H.set({ col: [0.11, 0.07, 0.04], z: 0.7 });
  H.tube([new THREE.Vector3(0.03, D + 0.06, -0.3), new THREE.Vector3(0.02, D + 0.01, -0.46), new THREE.Vector3(0.01, -0.02, -0.62)], 0.0035, 4, null, { segs: 6 });
  if (lod === 0) H.box(0.003, 0.018, 0.09, M(0.01, -0.02, -0.6, 0, 1, 0.55));
  H.cyl(0.008, 0.008, 0.012, 6, M(0.02, D - 0.002, -0.46));
  return P.build();
}

/** 龙舟：长身，龙首高昂（贴金、绿鳞）、龙尾上卷，中部重檐黄琉璃亭式船楼，长 1 */
export function dragonBoat(lod = 0) {
  const P = new Parts();
  const H = P.get('paint');
  const L = 1, W = 0.2, D = 0.065, T = 0.028;
  const bands = [[0.034, [0.04, 0.16, 0.1], 0.4, 0], [0.03, C.gold, 0.32, 1], [0.008, C.red, 0.4, 0], [0.004, C.gold, 0.32, 1], [0, [0.04, 0.16, 0.1], 0.4, 0]];
  const sec = hull(H, { L, W, D, T, sheer: 0.04, nx: lod === 0 ? 36 : 16, ny: lod === 0 ? 8 : 4, bands });
  H.set({ col: [0.13, 0.08, 0.045], z: 0.7, w: 0, ao: 0.9 });
  deck(H, sec, D - 0.004, -0.46, 0.46);
  const yD = D - 0.004;
  if (lod === 0) deckSeams(H, sec, yD, -0.42, 0.4);
  // 两舷一排划桨（朱红桨杆、桨叶入水），远看是舷侧的节奏线（第 6 轮）
  H.set({ col: C.darkRed, z: 0.5, w: 0 });
  for (let k = 0; k < (lod === 0 ? 9 : 5); k++) {
    const z = -0.3 + (k / ((lod === 0 ? 9 : 5) - 1)) * 0.58, sw = sec(0.5 + z).hw;
    for (const sx of [-1, 1]) {
      H.tube([new THREE.Vector3(sx * sw * 0.7, yD + 0.012, z), new THREE.Vector3(sx * (sw + 0.05), -0.012, z - 0.012)], 0.0022, 3, null, { segs: 2 });
      if (lod === 0) H.box(0.012, 0.002, 0.026, M(sx * (sw + 0.052), -0.012, z - 0.012, 0, 1, 0, sx * 0.5));
    }
  }
  // 龙首：颈（曲管）+ 头（贴金）+ 角 + 须
  H.set({ col: [0.05, 0.2, 0.12], z: 0.4, w: 0 });
  const neck = [new THREE.Vector3(0, yD, 0.42), new THREE.Vector3(0, yD + 0.05, 0.5), new THREE.Vector3(0, yD + 0.12, 0.53), new THREE.Vector3(0, yD + 0.16, 0.56)];
  H.tube(neck, (t) => 0.03 * (1 - 0.35 * t), lod === 0 ? 8 : 5, null, { segs: 12 });
  H.set({ col: C.gold, z: 0.3, w: 1 });
  H.sphere(1, M(0, yD + 0.17, 0.57, 0, [0.028, 0.026, 0.04]), { ws: 12, hs: 8 });
  H.sphere(1, M(0, yD + 0.155, 0.605, 0, [0.02, 0.014, 0.035]), { ws: 10, hs: 6 });     // 吻
  for (const s of [-1, 1]) {
    H.tube([new THREE.Vector3(s * 0.012, yD + 0.19, 0.56), new THREE.Vector3(s * 0.02, yD + 0.22, 0.54), new THREE.Vector3(s * 0.03, yD + 0.24, 0.52)], 0.003, 4); // 角
    H.tube([new THREE.Vector3(s * 0.015, yD + 0.15, 0.62), new THREE.Vector3(s * 0.035, yD + 0.14, 0.6), new THREE.Vector3(s * 0.05, yD + 0.15, 0.57)], 0.0018, 3); // 须
    H.set({ col: C.red, z: 0.4, w: 0 });
    H.sphere(0.006, M(s * 0.02, yD + 0.18, 0.59));
    H.set({ col: C.gold, z: 0.3, w: 1 });
  }
  // 龙尾：上卷
  H.set({ col: [0.05, 0.2, 0.12], z: 0.4, w: 0 });
  H.tube([new THREE.Vector3(0, yD, -0.44), new THREE.Vector3(0, yD + 0.04, -0.5), new THREE.Vector3(0, yD + 0.1, -0.52), new THREE.Vector3(0, yD + 0.13, -0.49)], (t) => 0.025 * (1 - 0.7 * t), lod === 0 ? 7 : 4, null, { segs: 10 });
  H.set({ col: C.gold, z: 0.3, w: 1 });
  H.sphere(1, M(0, yD + 0.14, -0.48, 0, [0.006, 0.03, 0.02]), { ws: 8, hs: 6 });
  // 船楼：两层亭（下层朱柱 + 栏杆，上层小亭），黄琉璃顶
  const hw = W * 0.38;
  H.set({ col: C.red, z: 0.4, w: 0 });
  for (const sx of [-1, 1]) for (const z of [-0.12, -0.02, 0.08]) H.cyl(0.006, 0.006, 0.1, 6, M(sx * hw, yD, z));
  H.set({ col: [0.04, 0.16, 0.2], z: 0.45 });
  H.boxB(hw * 2 + 0.01, 0.012, 0.21, 0, yD + 0.095, -0.02);
  H.set({ col: C.yellow, z: 0.3, w: 0 });
  miniRoof(H, 4, hw * 1.65, 0.035, M(0, yD + 0.107, -0.02, Math.PI / 4, [1, 1, 1.4]), { thick: 0.01 });
  H.set({ col: C.red, z: 0.4 });
  H.boxB(hw * 1.1, 0.06, hw * 1.1, 0, yD + 0.14, -0.02);
  H.set({ col: C.yellow, z: 0.3 });
  miniRoof(H, 4, hw * 1.0, 0.05, M(0, yD + 0.2, -0.02, Math.PI / 4), { thick: 0.008 });
  H.set({ col: C.gold, z: 0.3, w: 1 });
  finial(H, 0.007, M(0, yD + 0.25, -0.02));
  // 两侧彩旗
  for (const z of [0.3, -0.35]) {
    H.set({ col: C.red, z: 0.5, w: 0 });
    H.cyl(0.002, 0.002, 0.16, 4, M(0, yD, z));
    H.set({ col: C.yellow, z: 0.8, w: 0 });
    H.boxB(0.002, 0.05, 0.05, 0, yD + 0.1, z - 0.026);
  }
  return P.build();
}

export const BOATS = { pleasure: pleasureBoat, skiff, dragon: dragonBoat };
