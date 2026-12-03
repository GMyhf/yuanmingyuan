// 西洋楼次要建筑：养雀笼（西向巴洛克门楼 + 两翼鸟笼）、方外观（两层小楼 + 楼前双弧形台阶）、
// 线法山（盘山道 + 山顶八角亭 + 东西门）、线法画（方河东端的透视画墙，七对）。
// 这些不在主镜头里，细节适中；局部坐标约定同其他西洋楼构件。
import * as THREE from 'three';
import { XB } from './build.js';
import { box, sweep, surface, lathe, lerp } from './geom.js';
import { facade, entablatureProfile, bandProfile, balustrade, stairs, wallWithHoles } from './elements.js';
import { hipRoof, pyramidRoof } from './roof.js';
import { polyPavilion, polyVerts } from './pavilion.js';
import { pavedSlab, poolBasin, offsetPoly, orient, flatPoly } from './site.js';
import { finial, shell, cScroll, cartouche, rosette } from './ornament.js';
import { addTopiary } from './topiary.js';
import { heightAt } from '../world/heightfield.js';
import { muralMaterial } from './mural.js';

const PLANE = new THREE.PlaneGeometry(1, 1);

// =====================================================================================  养雀笼
/** 原点 = 西立面中点地坪，+Z = 西 */
export function buildYangquelong(o = {}) {
  const d = o.detail ?? 1;
  const B = new XB('养雀笼', { detail: d, seed: 51 });
  pavedSlab(B.stone, [[-18, -12], [18, -12], [18, 8], [-18, 8]], 0, -1.2, 0.9);
  const W = 30, D = 9, H = 6.4;
  // 中央门楼（高一截）
  B.push();
  facade(B, { x0: -4, x1: 4, y0: 0, T: 0.9, bays: [8], detail: d, storeys: [{ h: 8.2, order: 'corinthian', pil: { w: 0.75, p: 0.25, panel: true, double: true }, win: { w: 3.4, h: 4.6, sill: 0, top: 'arch', kind: 'open', crown: 'cartouche' }, ent: { H: 1.0, P: 0.6, full: true } }] });
  B.pop();
  // 门楼顶：涡卷山花 + 瓶饰
  { const cv = B.carved; cv.push(); cv.translate(0, 9.2, 0.1); for (const s of [-1, 1]) cScroll(cv, [s * 0.4, 2.0], [s * 3.6, 0.2], 0.5, { kind: 'S', side: s, w: 0.36, t: 0.4 }); cv.translate(0, 2.0, 0); finial(cv, 1.8, 'urn', { detail: d }); cv.pop(); }
  // 两翼（鸟笼：拱形开口挂铜丝网 → 用深色开口表现）
  for (const s of [-1, 1]) {
    B.push(); B.translate(s * 9.5, 0, -0.5);
    facade(B, { x0: -5.5, x1: 5.5, y0: 0, T: 0.7, bays: [3.67, 3.66, 3.67], detail: d * 0.8, storeys: [{ h: H, order: 'ionic', pil: { w: 0.6, p: 0.2 }, win: { w: 2.2, h: 4.0, sill: 0.6, top: 'arch', kind: 'window', crown: 'shell' }, ent: { H: 0.8, P: 0.5, full: true } }] });
    B.pop();
    balustrade(B, [[s * 4.2, -0.1], [s * 15, -0.1]], H + 0.8, 0.9, { postEvery: 2.6, finial: 'urn', finialH: 0.7, detail: d * 0.6 });
  }
  // 背面与侧墙（简化体块）+ 屋顶
  box(B.marble, [-15, 0, -D], [15, H + 0.8, -0.7], 0, [0.1, 0, 0.3, 3.05]);
  box(B.marble, [-4, 0, -D], [4, 9.2, -0.9], 0, [0.1, 0, 0.3, 3.05]);
  B.m('dark').quadP([-1.7, 0, -D - 0.01], [1.7, 0, -D - 0.01], [1.7, 4.6, -D - 0.01], [-1.7, 4.6, -D - 0.01]);
  B.push(); B.translate(0, 0, -D / 2 - 0.4);
  hipRoof(B, 8.4, D + 0.6, 3.6, { y0: 9.2, over: 1.0, mat: 'roofG', trim: 'roofY', detail: d });
  for (const s of [-1, 1]) { B.push(); B.translate(s * 10, 0, 0); hipRoof(B, 10, D - 1.2, 2.4, { y0: H + 0.8, over: 0.6, mat: 'roofG', trim: 'roofY', detail: d, ornaments: false }); B.pop(); }
  B.pop();
  return { B, jets: [], pools: [], bbox: { min: [-18, -1, -12], max: [18, 16, 8] } };
}

// =====================================================================================  方外观
/** 原点 = 南立面中点地坪，+Z = 南 */
export function buildFangwaiguan(o = {}) {
  const d = o.detail ?? 1;
  const B = new XB('方外观', { detail: d, seed: 53 });
  const jets = [], pools = [];
  pavedSlab(B.stone, [[-18, -14], [18, -14], [18, 22], [-18, 22]], 0, -1.2, 0.9);
  const W = 14, D = 10, h1 = 4.6, h2 = 4.8;
  const st = (dd) => [
    { h: h1, order: 'tuscan', pil: { w: 0.6, p: 0.18 }, win: { w: 1.4, h: 2.4, sill: 0.9, top: 'arch' }, inlay: true, ent: { H: 0.5, P: 0.3 } },
    { h: h2, order: 'ionic', pil: { w: 0.6, p: 0.2, panel: true }, win: { w: 1.5, h: 3.0, sill: 0.4, top: 'rect', crown: dd > 0.6 ? 'cartouche' : 'shell', kind: 'window' }, ent: { H: 0.8, P: 0.5, full: true } },
  ];
  facade(B, { x0: -W / 2, x1: W / 2, y0: 0, T: 0.8, bays: [4.4, 5.2, 4.4], detail: d, storeys: st(d) });
  for (const [tx, tz, rot, L, nb] of [[W / 2, -D / 2, Math.PI / 2, D, 2], [-W / 2, -D / 2, -Math.PI / 2, D, 2], [0, -D, Math.PI, W, 3]]) {
    B.push(); B.translate(tx, 0, tz); B.rotateY(rot); facade(B, { x0: -L / 2, x1: L / 2, y0: 0, T: 0.8, bays: Array(nb).fill(L / nb), detail: d * 0.5, storeys: st(0.3) }); B.pop();
  }
  B.push(); B.translate(0, 0, -D / 2);
  hipRoof(B, W + 0.4, D + 0.4, 4.2, { y0: h1 + 0.5 + h2 + 0.8, over: 1.0, mat: 'roofY', trim: 'roofG', detail: d });
  B.pop();
  // 二层前出平台 + 两道弧形台阶（Ω 形）
  const yL = h1 + 0.5;
  box(B.marble, [-3, 0, 0], [3, yL - 0.2, 3], 0, [0.1, 0, 0.3, 3.05]);
  box(B.stone, [-3.2, yL - 0.2, 0], [3.2, yL, 3.2], 0.03, [0, 0.5, 0, 5.08]);
  balustrade(B, [[-3, 0.3], [-3, 3], [3, 3], [3, 0.3]], yL, 1.0, { postEvery: 2.2, finial: 'urn', finialH: 0.7, solid: true, detail: d });
  for (const s of [-1, 1]) {
    // 弧形台阶：沿圆弧逐级下降
    const cx = s * 3, cz = 7.5, R = 6.0, n = Math.round(yL / 0.16);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 0.75, a1 = ((i + 1) / n) * Math.PI * 0.75;
      const y = yL - (i + 1) * (yL / n);
      const P = (a, r) => [cx + s * Math.sin(a) * r, cz - Math.cos(a) * r];
      const p0 = P(a0, R - 1.4), p1 = P(a0, R + 1.4), p2 = P(a1, R + 1.4), p3 = P(a1, R - 1.4);
      const mb = B.stone;
      // 踏步块（四边形柱体）
      const quad = [p0, p1, p2, p3];
      flatPoly(mb, orient(quad), y + yL / n, [0, 0.5, 0, 5.06]);
      for (let k = 0; k < 4; k++) { const a = quad[k], b = quad[(k + 1) % 4]; mb.quadP([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], y + yL / n, b[1]], [a[0], y + yL / n, a[1]], [0.1, 0.3, 0.2, 0]); mb.quadP([b[0], 0, b[1]], [a[0], 0, a[1]], [a[0], y + yL / n, a[1]], [b[0], y + yL / n, b[1]], [0.1, 0.3, 0.2, 0]); }
    }
  }
  // 楼前圆池
  const ring = [];
  for (let k = 0; k < 48; k++) { const a = (k / 48) * Math.PI * 2; ring.push([Math.sin(a) * 3.2, 14 - Math.cos(a) * 3.2]); }
  const lv = poolBasin(B, ring, 0, { rim: 0.5, curbW: 0.45 });
  pools.push({ name: '方外观圆池', outline: offsetPoly(orient(ring), -0.45), level: lv });
  jets.push({ pos: [0, lv + 0.2, 14], dir: [0, 1, 0], height: 3.5, kind: 'vertical', pool: '方外观圆池' });
  let v = 0;
  for (const s of [-1, 1]) for (const z of [6, 12, 18]) addTopiary(B, v % 2 ? 'tcone' : 'tiered', [s * 12, 0, z], 3.2, { variant: v++, detail: d });
  return { B, jets, pools, bbox: { min: [-18, -1, -14], max: [18, 17, 22] } };
}

// =====================================================================================  线法山
/** 原点 = 山心（世界 y=0 基准，几何按 heightAt 贴地）。wx, wz = 世界坐标中心（用于采样地形） */
export function buildXianfashan(o = {}) {
  const d = o.detail ?? 1;
  const B = new XB('线法山', { detail: d, seed: 57 });
  const [wx, wz] = o.center;
  const H = (x, z) => heightAt(wx + x, wz + z);
  // 盘山道：三圈半螺旋，宽 2.2 m，路面贴地形（略高 0.12），外侧矮石栏
  const turns = 3.2, n = Math.round(160 * Math.max(0.5, d));
  const r0 = 30, r1 = 4.6;
  const path = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = t * turns * Math.PI * 2 + Math.PI;
    const r = lerp(r0, r1, t);
    path.push([Math.sin(a) * r, -Math.cos(a) * r]);
  }
  const mb = B.stone;
  for (let i = 0; i < n; i++) {
    const a = path[i], b = path[i + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l * 1.1, nz = dx / l * 1.1;
    const pts = [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]];
    const ys = pts.map(([x, z]) => H(x, z) + 0.12);
    const yc = Math.max(...ys);
    mb.quadP([pts[3][0], yc, pts[3][1]], [pts[2][0], yc, pts[2][1]], [pts[1][0], yc, pts[1][1]], [pts[0][0], yc, pts[0][1]], [0, 0, 0, 5.05]);
    // 外缘路牙
    const oa = [a[0] + nx * 1.05, a[1] + nz * 1.05], ob = [b[0] + nx * 1.05, b[1] + nz * 1.05];
    mb.push(); mb.translate(oa[0], yc, oa[1]); mb.rotateY(-Math.atan2(ob[1] - oa[1], ob[0] - oa[0]));
    box(mb, [0, -0.6, -0.15], [Math.hypot(ob[0] - oa[0], ob[1] - oa[1]) + 0.05, 0.3, 0.15], 0.02, [0.1, 0.4, 0.2, 0]);
    mb.pop();
    // 路面裙边（遮住路面与地形之间的缝）
    for (const [p, q] of [[pts[0], pts[1]], [pts[2], pts[3]]]) mb.quadP([p[0], yc - 0.8, p[1]], [q[0], yc - 0.8, q[1]], [q[0], yc, q[1]], [p[0], yc, p[1]], [0.3, 0, 0, 0]);
  }
  // 山顶：八角亭（中式八角攒尖，西洋石柱）
  const yt = H(0, 0) + 0.1;
  B.push(); B.translate(0, yt, 0);
  polyPavilion(B, { n: 8, r: 3.4, detail: d, base: { h: 0.7 }, storeys: [
    { h: 4.2, order: 'ionic', cols: 'single', colD: 0.36, win: { w: 1.4, h: 3.0, sill: 0.1, top: 'arch', kind: 'open' }, ent: { H: 0.6, P: 0.4 } },
  ], roof: { H: 3.4, mat: 'roofY', trim: 'roofG', finial: 'urn', finialH: 1.2, over: 1.0, lift: 0.5, flare: 0.4 } });
  B.pop();
  // 东西两门（r2：三券穿堂门楼——前后两道券门立面，中间三条筒拱门洞，顶上平台栏杆）
  const gateSpec = (dd) => ({ x0: -9, x1: 9, y0: 0, T: 1.2, bays: [5.4, 7.2, 5.4], detail: dd, storeys: [{ h: 7.2, order: 'corinthian', pil: { w: 0.7, p: 0.22, panel: true, double: true }, win: { w: 3.0, h: 3.8, sill: 0, top: 'arch', kind: 'through', crown: 'shell' }, bayWin: { 1: { w: 3.8, h: 4.4, sill: 0, top: 'arch', kind: 'through', crown: 'cartouche' } }, ent: { H: 0.9, P: 0.55, full: true } }] });
  const Dg = 7.0;
  const holes = [[-6.3, 3.0, 3.8], [0, 3.8, 4.4], [6.3, 3.0, 3.8]];
  for (const [gx, rot] of [[o.gateW ?? -52, -Math.PI / 2], [o.gateE ?? 24, Math.PI / 2]]) {
    const gy = Math.max(H(gx, -8), H(gx, 8), H(gx, 0), H(gx - 4, 0), H(gx + 4, 0)) + 0.05;
    B.push(); B.translate(gx, gy, 0); B.rotateY(rot); B.translate(0, 0, Dg / 2);
    facade(B, gateSpec(d * 0.8));
    B.push(); B.translate(0, 0, -Dg); B.rotateY(Math.PI); facade(B, gateSpec(d * 0.55)); B.pop();
    // 台基与门洞地面
    box(B.stone, [-9.4, -0.9, -Dg - 0.4], [9.4, 0.04, 0.4], 0.02, [0.2, 0.3, 0.2, 5.08]);
    // 两端山墙 + 门洞之间的实心墙体（顶面以下）
    const mb = B.marble;
    for (const s of [-1, 1]) box(mb, [s > 0 ? 8.4 : -9, 0, -Dg + 1.2], [s > 0 ? 9 : -8.4, 7.2, -1.2], 0, [0.1, 0.1, 0.3, 3.05]);
    // 筒拱门洞：侧墙 + 拱腹（深处更暗）+ 洞间填充
    let xPrev = -8.4;
    for (const [cx, w, hh] of holes) {
      const r = w / 2, ys = hh - r;
      box(mb, [xPrev, 0, -Dg + 1.2], [cx - r, 7.2, -1.2], 0, [0.1, 0.1, 0.3, 3.05]);
      // 拱腹（内表面，法线朝内）
      surface(B.carved, (u, v, out) => { const a = Math.PI * (1 - u); out[0] = cx + r * Math.cos(a); out[1] = ys + r * Math.sin(a); out[2] = -1.2 - v * (Dg - 2.4); }, 16, 4, { flip: true, aux: (u, v) => [0.55 + 0.35 * Math.sin(Math.PI * v), 0.1, 0.3, 0] });
      for (const sd of [-1, 1]) {
        const x = cx + sd * r;
        const za = sd < 0 ? -1.2 : -Dg + 1.2, zb = sd < 0 ? -Dg + 1.2 : -1.2; // 法线朝门洞内
        B.carved.quadP([x, 0, za], [x, 0, zb], [x, ys, zb], [x, ys, za], [0.6, 0.1, 0.3, 0]);
      }
      // 拱顶以上的填充墙
      box(mb, [cx - r, hh, -Dg + 1.2], [cx + r, 7.2, -1.2], 0, [0.1, 0.1, 0.3, 3.05]);
      xPrev = cx + r;
    }
    box(mb, [xPrev, 0, -Dg + 1.2], [8.4, 7.2, -1.2], 0, [0.1, 0.1, 0.3, 3.05]);
    // 门洞地面（条石，湿暗）
    flatPoly(B.stone, [[-8.4, -1.2], [8.4, -1.2], [8.4, -Dg + 1.2], [-8.4, -Dg + 1.2]], 0.05, [0.5, 0, 0, 5.06]);
    // 顶部平台 + 栏杆 + 中央涡卷山花
    box(B.stone, [-9.3, 8.1, -Dg - 0.3], [9.3, 8.35, 0.3], 0.02, [0.05, 0.4, 0.1, 5.08]);
    balustrade(B, [[-9, 0.1], [9, 0.1], [9, -Dg - 0.1], [-9, -Dg - 0.1]], 8.35, 0.9, { closed: true, postEvery: 2.4, finial: 'urn', finialH: 0.6, detail: d * 0.6 });
    const cv = B.carved; cv.push(); cv.translate(0, 8.35, 0.05); for (const s of [-1, 1]) cScroll(cv, [s * 0.3, 1.8], [s * 4.5, 0.2], 0.45, { kind: 'S', side: s, w: 0.34, t: 0.38 }); cv.translate(0, 1.8, 0); finial(cv, 1.6, 'urn', { detail: d }); cv.pop();
    B.pop();
  }
  return { B, jets: [], pools: [], bbox: { min: [Math.min(-56, (o.gateW ?? -52) - 6), -1, -32], max: [Math.max(34, (o.gateE ?? 24) + 6), 30, 32] } };
}

// =====================================================================================  线法画
/** 方河东端的透视画墙：七对斜置的画墙（舞台侧幕式），原点 = 中轴西端，+X = 东 */
export function buildXianfahua(o = {}) {
  const d = o.detail ?? 1;
  const B = new XB('线法画', { detail: d, seed: 59 });
  const extras = [];
  pavedSlab(B.stone, [[-2, -26], [28, -26], [28, 26], [-2, 26]], 0, -1.2, 0.9);
  for (let i = 0; i < 7; i++) {
    const x = 2 + i * 3.6, off = 7 + i * 2.2, L = 5.6 - i * 0.35, H = 5.6 - i * 0.3;
    for (const s of [-1, 1]) {
      B.push(); B.translate(x, 0, s * off); B.rotateY(s > 0 ? Math.PI + 0.35 : -0.35);
      // 正面朝向中轴：粉墙 + 透视画（r2：canvas 程序化画面，另成网格）+ 石框 + 小顶
      box(B.m('stucco'), [-L / 2, 0, -0.35], [L / 2, H, 0], 0, [0.05, 0, 0, 0]);
      {
        const pw = L - 0.3, ph = H - 0.65;
        const m = B.xf.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.5 + ph / 2, 0.012)).multiply(new THREE.Matrix4().makeScale(pw, ph, 1));
        extras.push({ geometry: PLANE, material: muralMaterial((i * 2 + (s > 0 ? 1 : 0)) % 6, s > 0), matrix: m });
      }
      box(B.marble, [-L / 2 - 0.15, 0, -0.45], [L / 2 + 0.15, 0.5, 0.1], 0.02, [0.2, 0.3, 0.2, 0]);
      box(B.marble, [-L / 2 - 0.15, H, -0.45], [L / 2 + 0.15, H + 0.3, 0.1], 0.02, [0.1, 0.4, 0.2, 0]);
      for (const e of [-1, 1]) box(B.marble, [e * L / 2 - 0.15, 0.5, -0.4], [e * L / 2 + 0.15, H, 0.05], 0.01, [0.1, 0.3, 0.3, 0]);
      B.pop();
    }
  }
  return { B, jets: [], pools: [], extras, bbox: { min: [-2, -1, -26], max: [28, 7, 26] } };
}
