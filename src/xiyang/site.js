// 场地构件：铺装、草坪/花坛、水池池壁（喷泉水面由 fountains 模块负责）、围墙、基座台、
// 以及在多边形/弧线上布置立面的工具。局部坐标同 elements.js。
import * as THREE from 'three';
import { box, sweep, surface, extrudeOutline, lerp, clamp, hash3 } from './geom.js';
import { heightAt } from '../world/heightfield.js';

/** 多边形面积符号（俯视，x 右 z 下）：> 0 表示 (x,z) 坐标系下的逆时针 = 俯视（-Z 北）顺时针 */
export function signedArea(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]);
  return a / 2;
}
/** 统一为 sweep(outward=+1) 需要的方向（与 rectPath 相同：NW→NE→SE→SW） */
export function orient(poly) {
  const ref = signedArea([[-1, -1], [1, -1], [1, 1], [-1, 1]]);
  return Math.sign(signedArea(poly)) === Math.sign(ref) ? poly : poly.slice().reverse();
}

/** 水平多边形面（朝上），y 高度；w = aux.w 铺地标记（5.x：石板尺寸 (w-5)*10 m） */
export function flatPoly(mb, poly, y, aux = [0, 0, 0, 0], down = false) {
  const tris = THREE.ShapeUtils.triangulateShape(poly.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const base = mb.count;
  for (const [x, z] of poly) mb.v(x, y, z, 0, down ? -1 : 1, 0, aux);
  for (const [a, b, c] of tris) {
    const A = poly[a], Bp = poly[b], C = poly[c];
    const cr = (Bp[0] - A[0]) * (C[1] - A[1]) - (Bp[1] - A[1]) * (C[0] - A[0]);
    // 法线 +Y 需要 (x,z) 平面内顺时针（因为 z 朝下）：cr < 0
    const up = cr < 0;
    if (up !== down) mb.t(base + a, base + b, base + c); else mb.t(base + a, base + c, base + b);
  }
}

/** 竖直裙边：沿多边形从 y0 到 y1 的外立面 */
export function skirt(mb, poly, y0, y1, aux = [0.2, 0.2, 0.3, 0]) {
  const P = orient(poly);
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    // 外法线 = 行进方向右侧
    mb.quadP([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], aux);
  }
}

/** 铺装台（顶面铺地 + 裙边） */
export function pavedSlab(mb, poly, yTop, yBot, slab = 0.9) {
  flatPoly(mb, poly, yTop, [0, 0, 0, 5 + slab / 10]);
  skirt(mb, poly, yBot, yTop, [0.1, 0.3, 0.2, 0]);
}

/**
 * 水池：池壁（压顶石 + 内外立面）+ 池底。outline 局部多边形，rim = 压顶高（相对 y0），depth 池深。
 * 返回水面高度（压顶下 0.18 m）。
 */
export function poolBasin(B, outline, y0, o = {}) {
  // 池底抬在场地铺装之上（地形网格不能被挖开）：池深 = 压顶高 - 0.03
  const rim = o.rim ?? 0.6, cw = o.curbW ?? 0.55;
  const depth = -0.03;
  const P = orient(outline);
  const pr = [[0.08, -0.05, 0.4, 0, true], [0.08, rim - 0.12, 0.1, 0.3, true], [0.14, rim - 0.08, 0.1, 0.5], [0.12, rim, 0.05, 0.6, true],
    [-cw, rim, 0.05, 0.6, true], [-cw - 0.04, rim - 0.06, 0.1, 0.5], [-cw, rim - 0.12, 0.2, 0.3, true], [-cw, -depth, 0.7, 0, true]];
  sweep(B.m(o.mat || 'marble'), pr, P, y0, { closed: true, outward: 1, streak: 0.2 });
  void 0;
  // 池底（深色石）
  const inner = offsetPoly(P, -cw);
  flatPoly(B.m('stone'), inner, y0 - depth, [0.8, 0, 0, 0]);
  return y0 + rim - 0.16;
}

/** 简单多边形法向偏移（凸角处斜接；d < 0 向内） */
export function offsetPoly(P, d) {
  const n = P.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n];
    const d1 = [b[0] - a[0], b[1] - a[1]], d2 = [c[0] - b[0], c[1] - b[1]];
    const l1 = Math.hypot(...d1) || 1, l2 = Math.hypot(...d2) || 1;
    const n1 = [d1[1] / l1, -d1[0] / l1], n2 = [d2[1] / l2, -d2[0] / l2];
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1];
    const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    const k = 1 / Math.max(0.3, mx * n1[0] + mz * n1[1]);
    out.push([b[0] + mx * d * k, b[1] + mz * d * k]);
  }
  return out;
}

/** 海棠式（四瓣带尖角）水池轮廓：中心 (cx,cz)，半轴 rx, rz */
export function haitangOutline(cx, cz, rx, rz, n = 96, lobes = 4, amp = 0.16) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = Math.abs(Math.cos((a * lobes) / 2));
    const r = 1 - amp + amp * 2 * Math.pow(k, 0.6) - amp * 0.6;
    out.push([cx + Math.sin(a) * rx * r, cz - Math.cos(a) * rz * r]);
  }
  return out;
}

/** 菊花式（多瓣）椭圆：petals 瓣 */
export function chrysanthemumOutline(cx, cz, rx, rz, petals = 16, amp = 0.06, n = 160) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = Math.abs(Math.sin((a * petals) / 2));
    const r = 1 - amp + amp * Math.pow(k, 0.5);
    out.push([cx + Math.sin(a) * rx * r, cz - Math.cos(a) * rz * r]);
  }
  return out;
}

/** 场地基准高：在矩形范围内取地形最大值（避免铺装陷入地面） */
export function siteLevel(x0, z0, x1, z1, step = 6) {
  let h = -Infinity;
  for (let x = x0; x <= x1 + 1e-6; x += step) for (let z = z0; z <= z1 + 1e-6; z += step) h = Math.max(h, heightAt(x, z));
  return h;
}

/** 围墙（沿折线，青砖或粉墙，带石压顶）：path 局部 [[x,z]...] */
export function wallAlong(B, path, y0, H, o = {}) {
  const T = o.T ?? 0.6;
  const mat = o.mat || 'brick';
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    const m = B.m(mat), s = B.m(o.capMat || 'marble');
    for (const mb of [m, s]) { mb.push(); mb.translate(a[0], y0, a[1]); mb.rotateY(ang); }
    box(m, [0, -0.6, -T / 2], [L, H, T / 2], 0, [0.1, 0, 0.2, 0]);
    box(s, [-0.05, H, -T / 2 - 0.08], [L + 0.05, H + 0.16, T / 2 + 0.08], 0.03, [0.1, 0.5, 0.3, 0]);
    box(s, [-0.05, -0.1, -T / 2 - 0.06], [L + 0.05, 0.35, T / 2 + 0.06], 0.02, [0.3, 0.3, 0.2, 0]);
    for (const mb of [m, s]) mb.pop();
  }
}

export { box, lerp, clamp, hash3, extrudeOutline, surface };
