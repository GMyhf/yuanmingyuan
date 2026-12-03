// 巴洛克石作雕饰构件库（西洋楼）。全部写入 MeshBuilder 的当前变换（局部坐标：墙面 = XY 平面，
// +Z 朝外，y 向上，单位米）。构件：涡卷带（C/S 形）、贝壳、团花、花环、卷草框（cartouche）、
// 宝瓶/花瓶/菠萝顶饰、栏杆宝瓶、壁柱柱头（爱奥尼/科林斯）、窗套、拱券、凸起镶板。
import * as THREE from 'three';
import { MeshBuilder, box, boxC, lathe, surface, tube, ellipsoid, lerp, clamp, smooth, hash3 } from './geom.js';
import { scroll, leaf } from './acanthus.js';

const TAU = Math.PI * 2;
/** detail → 段数 */
export const sg = (detail, lo, hi) => Math.max(lo, Math.round(lerp(lo, hi, clamp(detail, 0, 1))));

// ------------------------------------------------------------------ 曲线工具
/** Catmull-Rom 插值：pts = [[x,y,z]...] → 函数 t∈[0,1] → [x,y,z] */
export function crCurve(pts) {
  const n = pts.length - 1;
  return (t, out) => {
    const f = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), k = f - i;
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
    const k2 = k * k, k3 = k2 * k;
    for (let c = 0; c < 3; c++) {
      out[c] = 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * k + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * k2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * k3);
    }
    return out;
  };
}

/**
 * 涡卷线（2D，XY 平面）：从旋心向外 turns 圈，止于 (cx, cy) 外侧角度 aEnd。
 * 返回由内到外的点列。dir = ±1 旋向。
 */
export function spiral2(cx, cy, R, turns, aEnd, dir, n = 24) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const r = R * (0.18 + 0.82 * Math.pow(s, 0.9));
    const a = aEnd - dir * (1 - s) * turns * TAU;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/**
 * 浮雕涡卷带：沿 2D 点列（XY）扫出扁椭圆截面的带子。w = 宽（平行墙面），t = 厚（凸出），
 * taper(s) 可选宽度系数。z0 = 带子中心离墙面距离（默认 t/2，即贴墙）。
 */
export function band(mb, pts2, w, t, o = {}) {
  const pts = pts2.map((p) => [p[0], p[1], 0]);
  const curve = crCurve(pts);
  const nT = o.nT ?? Math.max(8, pts.length * 2);
  const nR = o.nR ?? 6;
  const taper = o.taper || ((s) => 1);
  const z0 = o.z0 ?? t * 0.5;
  mb.push();
  mb.translate(0, 0, z0);
  mb.scale(1, 1, t / w);
  tube(mb, curve, (s) => (w / 2) * taper(s), nT, nR, { aux: o.aux || [0.25, 0.3, 0.2, 0] });
  mb.pop();
}

/**
 * C 形 / S 形涡卷（巴洛克卷草的骨架）。从 a 到 b（2D），两端各卷入一个涡旋。
 * kind 'C'：两端涡旋同侧（向 side 方向）；'S'：反向。R = 涡旋半径。
 */
export function scrollShape(a, b, R, kind = 'C', side = 1, turns = 1.25, n = 18) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  const ux = dx / L, uy = dy / L, nx = -uy * side, ny = ux * side;
  // 局部坐标 (s 沿 a→b, q 沿法向)
  const P = (s, q) => [a[0] + ux * s + nx * q, a[1] + uy * s + ny * q];
  const out = [];
  // 起点涡旋（中心在 a 的法向侧），由内向外
  const sA = spiral2(0, R, R, turns, -Math.PI / 2, 1, n).map(([s, q]) => [s + R * 0.0, q]);
  for (const [s, q] of sA) out.push(P(s, q));
  // 中段：略弓起
  const m = 8;
  for (let i = 1; i < m; i++) { const t = i / m; out.push(P(lerp(0, L, t), Math.sin(Math.PI * t) * R * 0.35 * (kind === 'S' ? Math.cos(Math.PI * t) * 2 : 1))); }
  // 终点涡旋，由外向内
  const qs = kind === 'C' ? 1 : -1;
  const sB = spiral2(0, qs * R, R, turns, qs > 0 ? -Math.PI / 2 : Math.PI / 2, qs > 0 ? -1 : 1, n).reverse();
  for (const [s, q] of sB) out.push(P(L + s, q));
  return out;
}

/** 便捷：C/S 涡卷浮雕 */
export function cScroll(mb, a, b, R, o = {}) {
  const pts = scrollShape(a, b, R, o.kind || 'C', o.side ?? 1, o.turns ?? 1.2, o.n ?? 14);
  band(mb, pts, o.w ?? R * 0.5, o.t ?? R * 0.35, { taper: (s) => 0.55 + 0.45 * Math.sin(Math.PI * clamp(s * 1.05, 0, 1)) ** 0.5, nR: o.nR ?? 6, aux: [0.3, 0.35, 0.2, 0] });
  // 涡心小圆台（眼）
  for (const [p, q] of [[a, 0], [b, 1]]) void p, q;
}

// ------------------------------------------------------------------ 贝壳 / 团花 / 花环
/**
 * 扇贝（凸面朝 +Z），铰合点在原点，向 +Y 张开。R = 半径，ribs = 棱数，ang = 张角（弧度）。
 */
export function shell(mb, R, o = {}) {
  const ribs = o.ribs ?? 11, ang = o.ang ?? Math.PI * 0.85, depth = o.depth ?? R * 0.35;
  const nu = sg(o.detail ?? 1, ribs * 3, ribs * 6), nv = sg(o.detail ?? 1, 5, 10);
  const prof = (u) => { const k = (u * ribs) % 1; return Math.pow(Math.abs(Math.sin(Math.PI * k)), 0.6); };
  surface(mb, (u, v, out) => {
    const a = -ang / 2 + u * ang;
    const rr = R * (0.08 + 0.92 * v) * (1 + 0.06 * prof(u) * v);
    const bump = depth * Math.sin(Math.PI * clamp(v * 0.95, 0, 1)) ** 0.7 * (0.75 + 0.25 * Math.cos(a * 0.9)) + depth * 0.18 * prof(u) * v;
    out[0] = rr * Math.sin(a); out[1] = rr * Math.cos(a); out[2] = bump;
  }, nu, nv, { aux: (u, v) => [0.5 * (1 - prof(u)) * v, 0.3 * prof(u), 0.2, 0] });
  // 底边厚度：外缘一圈立边，避免露出背面
  surface(mb, (u, v, out) => {
    const a = -ang / 2 + u * ang;
    const rr = R * (1 + 0.06 * prof(u));
    out[0] = rr * Math.sin(a); out[1] = rr * Math.cos(a); out[2] = lerp(0, depth * 0.18 * prof(u) + 0.001, v);
  }, nu, 1, { aux: [0.3, 0.5, 0.2, 0] });
}

/** 团花（凸面朝 +Z）：花瓣 petals，半径 r */
export function rosette(mb, r, o = {}) {
  const petals = o.petals ?? 8, h = o.h ?? r * 0.35;
  const nu = sg(o.detail ?? 1, petals * 3, petals * 6), nv = sg(o.detail ?? 1, 4, 7);
  surface(mb, (u, v, out) => {
    const a = u * TAU;
    const k = Math.abs(Math.cos((a * petals) / 2));
    const rr = r * v * (0.75 + 0.25 * k);
    const z = h * (Math.sqrt(Math.max(0, 1 - v * v)) * 0.6 + 0.4 * k * Math.sin(Math.PI * v)) + (v < 0.3 ? h * 0.3 * (1 - v / 0.3) : 0);
    out[0] = rr * Math.cos(a); out[1] = rr * Math.sin(a); out[2] = z;
  }, nu, nv, { closedU: true, flip: true, aux: (u, v) => [0.4 * v * (1 - Math.abs(Math.cos((u * TAU * petals) / 2))), 0.2, 0.2, 0] });
}

/** 花环（垂花彩带）：a、b 两悬挂点（2D，墙面），下垂 sag，粗 r；两端可垂下坠饰 */
export function garland(mb, a, b, sag, r, o = {}) {
  const n = o.n ?? 16;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * Math.sin(Math.PI * t), r * 0.9]);
  }
  const nb = o.bumps ?? 9;
  tube(mb, crCurve(pts), (t) => r * (0.45 + 0.55 * Math.sin(Math.PI * t) ** 0.6) * (0.85 + 0.25 * Math.abs(Math.sin(t * nb * Math.PI))), n * 2, 6, { aux: (t, j) => [0.35 + 0.3 * Math.abs(Math.cos(t * nb * Math.PI)), 0.1, 0.3, 0] });
  if (o.drops !== false) {
    for (const p of [a, b]) {
      const d = o.drop ?? sag * 1.1;
      const dp = [[p[0], p[1], r * 0.8], [p[0], p[1] - d * 0.5, r * 0.9], [p[0], p[1] - d, r * 0.7]];
      tube(mb, crCurve(dp), (t) => r * (0.5 + 0.35 * Math.sin(Math.PI * t * 2) ** 2) * (1 - 0.6 * t), 6, 5, { aux: [0.4, 0.1, 0.3, 0] });
    }
  }
}

/** 卷草框 cartouche：椭圆框 + 微鼓心 + 两侧涡卷 + 顶部贝壳。中心在原点，凸向 +Z */
export function cartouche(mb, w, h, o = {}) {
  const d = o.detail ?? 1;
  const t = Math.min(w, h) * 0.09;
  const n = sg(d, 20, 40);
  const ring = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * TAU; ring.push([Math.cos(a) * w * 0.38, Math.sin(a) * h * 0.4, t * 0.5]); }
  tube(mb, (s, out) => { const a = s * TAU; out[0] = Math.cos(a) * w * 0.38; out[1] = Math.sin(a) * h * 0.4; out[2] = t * 0.6; }, (s) => t * (0.8 + 0.25 * Math.cos(s * TAU * 2)), n, 6, { aux: [0.2, 0.4, 0.2, 0] });
  // 微鼓的心
  surface(mb, (u, v, out) => {
    const a = u * TAU, rr = 1 - v;
    out[0] = Math.cos(a) * w * 0.36 * rr; out[1] = Math.sin(a) * h * 0.38 * rr; out[2] = t * 0.3 + t * 0.9 * Math.sqrt(Math.max(0, 1 - rr * rr));
  }, n, sg(d, 3, 6), { closedU: true, aux: [0.05, 0, 0.2, 0] });
  // 两侧涡卷
  for (const s of [-1, 1]) {
    cScroll(mb, [s * w * 0.42, h * 0.32], [s * w * 0.42, -h * 0.32], w * 0.1, { side: s, w: t * 1.4, t: t * 1.2 });
  }
  // 顶贝壳 + 底垂饰
  mb.push(); mb.translate(0, h * 0.36, t * 0.4); shell(mb, w * 0.22, { ribs: 9, detail: d * 0.7, depth: t * 1.5 }); mb.pop();
  mb.push(); mb.translate(0, -h * 0.42, t * 0.5); mb.rotateZ(Math.PI); shell(mb, w * 0.12, { ribs: 7, detail: d * 0.5, depth: t }); mb.pop();
}

// ------------------------------------------------------------------ 瓶饰 / 顶饰 / 栏杆宝瓶
/** 顶饰（底座 y=0，沿 +Y）：style 'urn' 带盖花瓶，'pine' 菠萝，'flame' 火焰瓶，'ball' 球 */
export function finial(mb, h, style = 'urn', o = {}) {
  const d = o.detail ?? 1;
  const segs = sg(d, 10, 24);
  const P = (pts) => pts.map(([r, y, c = 0, e = 0, s]) => [r * h, y * h, c, e, s]);
  if (style === 'ball') {
    lathe(mb, P([[0.16, 0, 0.3, 0, true], [0.16, 0.08], [0.06, 0.12], [0.06, 0.2], [0.18, 0.25], [0.24, 0.4], [0.24, 0.5], [0.17, 0.67], [0.04, 0.74], [0.0001, 0.75]]), segs, {});
    return;
  }
  if (style === 'pine') {
    lathe(mb, P([[0.2, 0, 0.3, 0, true], [0.2, 0.06], [0.12, 0.1], [0.1, 0.16], [0.18, 0.22]]), segs, {});
    // 菠萝体：鳞片凹凸
    const nu = sg(d, 16, 32), nv = sg(d, 8, 18);
    surface(mb, (u, v, out) => {
      const a = u * TAU, y = 0.22 + v * 0.55;
      const env = Math.sin(Math.PI * Math.min(1, v * 1.05 + 0.05)) ** 0.7 * 0.22;
      const sc = 1 + 0.12 * Math.abs(Math.sin(a * 6 + v * 18)) * Math.abs(Math.sin(v * 18 * Math.PI / 2));
      const r = env * sc;
      out[0] = r * h * Math.sin(a); out[1] = y * h; out[2] = r * h * Math.cos(a);
    }, nu, nv, { closedU: true, aux: (u, v) => [0.35 * (1 - Math.abs(Math.sin(u * TAU * 6 + v * 18))), 0.2, 0.3, 0] });
    // 顶叶
    lathe(mb, P([[0.05, 0.76], [0.08, 0.82], [0.03, 0.95], [0.0001, 1.0]]), segs, {});
    return;
  }
  // urn / flame
  lathe(mb, P([[0.2, 0, 0.3, 0, true], [0.2, 0.05], [0.16, 0.06, 0.4, 0, true], [0.1, 0.1], [0.08, 0.15], [0.15, 0.2, 0, 0.4, true], [0.22, 0.28], [0.25, 0.38], [0.23, 0.48], [0.17, 0.55], [0.14, 0.57, 0.3, 0, true], [0.19, 0.6, 0, 0.4], [0.17, 0.63], [0.1, 0.66]]), segs, {});
  if (style === 'flame') {
    const nu = sg(d, 10, 20), nv = sg(d, 6, 12);
    surface(mb, (u, v, out) => {
      const a = u * TAU, y = 0.66 + v * 0.34;
      const r = 0.1 * (1 - v) ** 0.8 * (1 + 0.25 * Math.sin(a * 5 + v * 9));
      const tw = v * 1.5;
      out[0] = r * h * Math.sin(a + tw); out[1] = y * h; out[2] = r * h * Math.cos(a + tw);
    }, nu, nv, { closedU: true, aux: [0.3, 0.2, 0.3, 0] });
  } else {
    lathe(mb, P([[0.1, 0.66], [0.13, 0.7], [0.07, 0.78], [0.05, 0.84], [0.08, 0.9], [0.0001, 0.98]]), segs, {});
  }
}

const _geoCache = new Map();
function cachedGeo(key, fn) {
  if (!_geoCache.has(key)) { const mb = new MeshBuilder(); fn(mb); _geoCache.set(key, mb.geometry()); }
  return _geoCache.get(key);
}
export function finialGeometry(h, style, detail = 1) { return cachedGeo(`fin:${h}:${style}:${detail}`, (mb) => finial(mb, h, style, { detail })); }

/** 栏杆宝瓶（底 y=0，高 h） */
export function balusterGeometry(h, detail = 1, style = 'vase') {
  return cachedGeo(`bal:${h}:${detail}:${style}`, (mb) => {
    const segs = sg(detail, 8, 16);
    const P = (pts) => pts.map(([r, y, c = 0, e = 0, s]) => [r * h, y * h, c, e, s]);
    if (style === 'double') {
      lathe(mb, P([[0.11, 0, 0.3, 0, true], [0.11, 0.06], [0.06, 0.09], [0.09, 0.18], [0.12, 0.3], [0.08, 0.42], [0.045, 0.48], [0.08, 0.5, 0, 0.3], [0.045, 0.52], [0.08, 0.58], [0.12, 0.7], [0.09, 0.82], [0.06, 0.91], [0.11, 0.94], [0.11, 1.0, 0.2, 0, true], [0.0001, 1.0]]), segs, {});
    } else {
      lathe(mb, P([[0.12, 0, 0.3, 0, true], [0.12, 0.07], [0.07, 0.1], [0.08, 0.14], [0.14, 0.32], [0.15, 0.42], [0.12, 0.56], [0.06, 0.74], [0.045, 0.8], [0.08, 0.84, 0, 0.3], [0.05, 0.87], [0.12, 0.9], [0.12, 1.0, 0.2, 0, true], [0.0001, 1.0]]), segs, {});
    }
  });
}

// ------------------------------------------------------------------ 壁柱 / 柱头
/**
 * 壁柱（贴墙，正面朝 +Z，墙面 z=0）：x 中心，y0..y1，宽 w，凸出 p。
 * o: { order:'ionic'|'corinthian'|'tuscan', panel:true 凹镶板 / flutes:n 凹槽, detail, rustic:false }
 * 返回柱头顶 y。
 */
export function pilaster(mb, x, y0, y1, w, p, o = {}) {
  const d = o.detail ?? 1;
  const baseH = w * 0.45, capH = o.order === 'corinthian' ? w * 1.05 : o.order === 'ionic' ? w * 0.5 : w * 0.3;
  // 柱础：方座 + 圆线脚（以叠台近似）
  box(mb, [x - w * 0.66, y0, -0.05], [x + w * 0.66, y0 + baseH * 0.4, p + w * 0.16], 0.01, [0.2, 0.3, 0.1, 0]);
  box(mb, [x - w * 0.6, y0 + baseH * 0.4, -0.05], [x + w * 0.6, y0 + baseH * 0.7, p + w * 0.1], w * 0.06, [0.1, 0.4, 0.1, 0]);
  box(mb, [x - w * 0.55, y0 + baseH * 0.7, -0.05], [x + w * 0.55, y0 + baseH, p + w * 0.05], w * 0.03, [0.2, 0.3, 0.1, 0]);
  const ys = y0 + baseH, ye = y1 - capH;
  // 柱身
  box(mb, [x - w / 2, ys, -0.05], [x + w / 2, ye, p], 0.008, [0.05, 0.3, 0.5, 0]);
  if (o.panel) {
    const m = w * 0.16;
    // 凹镶板边框（四条凸线）
    for (const [a, b, c, e] of [[x - w / 2 + m, ys + m, x - w / 2 + m * 1.6, ye - m], [x + w / 2 - m * 1.6, ys + m, x + w / 2 - m, ye - m], [x - w / 2 + m, ys + m, x + w / 2 - m, ys + m * 1.6], [x - w / 2 + m, ye - m * 1.6, x + w / 2 - m, ye - m]]) {
      box(mb, [a, b, p - 0.01], [c, e, p + w * 0.05], 0.006, [0.3, 0.4, 0.3, 0]);
    }
    if (o.panelOrn !== false && d > 0.3) {
      // 镶板内垂饰：小团花 + 下垂花串
      const cy = ye - m * 3.2;
      mb.push(); mb.translate(x, cy, p); rosette(mb, w * 0.17, { detail: d * 0.6 }); mb.pop();
      // (r2) 下垂的钟形花串（husk chain）：自团花下逐个缩小的三瓣花萼 + 细连珠，代替原来的扭曲长条
      const nH = Math.max(4, Math.min(9, Math.round((ye - ys) * 0.22 / (w * 0.13))));
      let hy = cy - w * 0.17;
      const eu = sg(d, 5, 8), ev = sg(d, 4, 6);
      for (let i = 0; i < nH; i++) {
        const k = 1 - (i / nH) * 0.55, hs = w * 0.075 * k;
        mb.push(); mb.translate(x, hy - hs, p + hs * 0.35);
        ellipsoid(mb, hs * 0.42, hs * 0.95, hs * 0.38, eu, ev, [0.35, 0.3, 0.2, 0]);
        if (d > 0.3) for (const sd of [-1, 1]) { mb.push(); mb.translate(sd * hs * 0.55, hs * 0.15, -hs * 0.1); mb.rotateZ(sd * 0.5); ellipsoid(mb, hs * 0.3, hs * 0.7, hs * 0.26, eu, ev, [0.4, 0.3, 0.2, 0]); mb.pop(); }
        mb.pop();
        hy -= hs * 2.1;
        mb.push(); mb.translate(x, hy + hs * 0.1, p + hs * 0.2); ellipsoid(mb, hs * 0.18, hs * 0.18, hs * 0.18, 5, 4, [0.3, 0.3, 0.2, 0]); mb.pop();
        hy -= hs * 0.3;
      }
    }
  } else if (o.flutes) {
    const n = o.flutes, fw = (w * 0.8) / n;
    for (let i = 0; i <= n; i++) {
      const fx = x - w * 0.4 + i * fw;
      box(mb, [fx - fw * 0.14, ys + w * 0.2, p - 0.005], [fx + fw * 0.14, ye - w * 0.2, p + fw * 0.22], 0.004, [0.35, 0.4, 0.4, 0]);
    }
  }
  pilasterCapital(mb, x, ye, w, p, o.order || 'ionic', d);
  return y1;
}

/** 壁柱柱头：ionic = 双涡卷 + 卵箭线；corinthian = 两层叶片 + 角涡卷；tuscan = 叠线 */
export function pilasterCapital(mb, x, y, w, p, order, d = 1) {
  if (order === 'tuscan') {
    box(mb, [x - w * 0.55, y, -0.05], [x + w * 0.55, y + w * 0.12, p + w * 0.05], w * 0.04, [0.2, 0.4, 0.2, 0]);
    box(mb, [x - w * 0.62, y + w * 0.12, -0.05], [x + w * 0.62, y + w * 0.3, p + w * 0.12], 0.01, [0.1, 0.4, 0.2, 0]);
    return;
  }
  if (order === 'ionic') {
    // 卵形线 + 涡卷 + 顶板
    box(mb, [x - w * 0.52, y, -0.05], [x + w * 0.52, y + w * 0.16, p + w * 0.08], w * 0.05, [0.3, 0.3, 0.2, 0]);
    const ne = 5;
    for (let i = 0; i < ne; i++) {
      const ex = x - w * 0.4 + (i + 0.5) * (w * 0.8 / ne);
      mb.push(); mb.translate(ex, y + w * 0.08, p + w * 0.07); mb.scale(w * 0.06, w * 0.065, w * 0.04);
      ellipsoid(mb, 1, 1, 1, sg(d, 5, 8), sg(d, 4, 6), [0.3, 0.2, 0.2, 0]); mb.pop();
    }
    box(mb, [x - w * 0.62, y + w * 0.16, -0.05], [x + w * 0.62, y + w * 0.34, p + w * 0.1], 0.006, [0.15, 0.3, 0.2, 0]);
    for (const s of [-1, 1]) {
      mb.push(); mb.translate(x + s * w * 0.52, y + w * 0.17, p + w * 0.12);
      scroll(mb, w * 0.2, w * 0.12 + p * 0.5, s, d * 0.6, 2.2);
      mb.pop();
    }
    box(mb, [x - w * 0.7, y + w * 0.38, -0.05], [x + w * 0.7, y + w * 0.5, p + w * 0.16], w * 0.02, [0.1, 0.5, 0.2, 0]);
    return;
  }
  // corinthian（r2）：钟形体 + 两排茛苕叶（acanthus.leaf：分裂叶缘、叶脉、外卷叶尖）+ 两角斜出的角叶 +
  // 茎梗与角涡卷、中心小涡卷 + 凹边顶板与花心。叶片法线朝外（+Z），角叶斜 45°。
  const H = w * 1.05;
  const hi = d >= 0.75, mid = d >= 0.4;
  const nv = hi ? 16 : mid ? 11 : 7, nu = hi ? 5 : 3;
  box(mb, [x - w * 0.42, y, -0.05], [x + w * 0.42, y + H * 0.84, p + w * 0.0], w * 0.03, [0.55, 0.2, 0.2, 0]);
  const Yv = new THREE.Vector3(0, 1, 0), Nz = new THREE.Vector3(0, 0, 1);
  const LC = { nu, nv, back: false, rims: hi, serrAmp: hi ? 0.12 : 0.06 };
  // 下排：三片短叶，叶尖大幅外翻
  for (const i of [-1, 0, 1]) {
    leaf(mb, { ...LC, O: new THREE.Vector3(x + i * w * 0.29, y + w * 0.01, p + w * 0.02), U: Yv, N: Nz, length: H * 0.42, width: w * 0.36, lean: 0.22, curl: 2.7, curlStart: 0.6, cup: w * 0.03, rib: w * 0.014, thick: w * 0.018, hug: 0, lobes: [{ t: 0.34, d: 0.32 }, { t: 0.58, d: 0.28 }, { t: 0.78, d: 0.22 }] });
  }
  // 上排：两片高叶（在下排叶之间）
  for (const i of [-0.5, 0.5]) {
    leaf(mb, { ...LC, O: new THREE.Vector3(x + i * w * 0.29, y + H * 0.2, p - w * 0.01), U: Yv, N: Nz, length: H * 0.5, width: w * 0.32, lean: 0.12, curl: 2.9, curlStart: 0.7, cup: w * 0.028, rib: w * 0.012, thick: w * 0.016 });
  }
  // 角叶：斜向两角，承托角涡卷
  for (const sd of [-1, 1]) {
    const N2 = new THREE.Vector3(sd * 0.75, 0, 0.66).normalize();
    leaf(mb, { ...LC, O: new THREE.Vector3(x + sd * w * 0.4, y + H * 0.22, p - w * 0.04), U: Yv, N: N2, length: H * 0.5, width: w * 0.24, lean: 0.18, curl: 2.6, curlStart: 0.66, cup: w * 0.022, rib: w * 0.01, thick: w * 0.014 });
  }
  // 角涡卷（茎梗自叶间升起，卷在顶板角下）+ 中央小涡卷对
  for (const sd of [-1, 1]) {
    tube(mb, (t, out) => { out[0] = x + sd * lerp(w * 0.12, w * 0.46, t * t); out[1] = y + lerp(H * 0.55, H * 0.8, t); out[2] = p + w * (0.04 + 0.06 * t); }, (t) => w * lerp(0.035, 0.028, t), 8, 5, { aux: [0.35, 0.2, 0.2, 0] });
    mb.push(); mb.translate(x + sd * w * 0.5, y + H * 0.78, p + w * 0.12); mb.rotateY(sd * 0.5);
    scroll(mb, w * 0.12, w * 0.1, sd, d * 0.6, 2.0);
    mb.pop();
    mb.push(); mb.translate(x + sd * w * 0.1, y + H * 0.8, p + w * 0.07);
    scroll(mb, w * 0.055, w * 0.05, -sd, d * 0.4, 1.6);
    mb.pop();
  }
  // 凹边顶板（三层叠线）+ 花心
  box(mb, [x - w * 0.6, y + H * 0.84, -0.05], [x + w * 0.6, y + H * 0.9, p + w * 0.11], w * 0.02, [0.2, 0.4, 0.2, 0]);
  box(mb, [x - w * 0.64, y + H * 0.9, -0.05], [x + w * 0.64, y + H, p + w * 0.15], w * 0.025, [0.1, 0.5, 0.2, 0]);
  mb.push(); mb.translate(x, y + H * 0.92, p + w * 0.16); rosette(mb, w * 0.08, { petals: 6, detail: d * 0.4 }); mb.pop();
}

// ------------------------------------------------------------------ 窗套 / 拱券 / 镶板
/**
 * 窗套（正面 +Z）：矩形窗洞 [x0,x1]×[y0,y1]，外框宽 fw，凸出 fp。top: 'rect'|'arch'|'seg'（弓形）。
 * crown: 'cartouche'|'shell'|'scroll'|'pediment'|null；apron：窗下卷草裙板
 */
export function windowSurround(mb, x0, y0, x1, y1, o = {}) {
  const fw = o.fw ?? 0.22, fp = o.fp ?? 0.1, d = o.detail ?? 1;
  const top = o.top || 'rect';
  const w = x1 - x0, cx = (x0 + x1) / 2;
  const A = [0.25, 0.4, 0.3, 0];
  // 竖框（两层台阶式线脚）
  for (const [a, b] of [[x0 - fw, x0], [x1, x1 + fw]]) {
    box(mb, [a, y0 - fw * 0.3, -0.02], [b, top === 'rect' ? y1 + fw : y1, fp * 0.6], 0.008, A);
    box(mb, [a + fw * 0.25, y0 - fw * 0.3, -0.02], [b - fw * 0.25, top === 'rect' ? y1 + fw * 0.75 : y1, fp], fw * 0.08, A);
  }
  // 窗台（出挑）
  box(mb, [x0 - fw * 1.4, y0 - fw * 0.55, -0.05], [x1 + fw * 1.4, y0 - fw * 0.05, fp + 0.12], 0.02, [0.15, 0.5, 0.2, 0]);
  if (top === 'rect') {
    box(mb, [x0 - fw, y1, -0.02], [x1 + fw, y1 + fw, fp * 0.6], 0.008, A);
    box(mb, [x0 - fw * 0.75, y1 + fw * 0.25, -0.02], [x1 + fw * 0.75, y1 + fw * 0.75, fp], fw * 0.08, A);
    // 檐口小线脚
    box(mb, [x0 - fw * 1.3, y1 + fw, -0.03], [x1 + fw * 1.3, y1 + fw * 1.35, fp + 0.08], fw * 0.1, [0.1, 0.5, 0.2, 0]);
  } else {
    const R = top === 'arch' ? w / 2 : w * 0.75;
    const cy = top === 'arch' ? y1 : y1 - Math.sqrt(R * R - (w / 2) ** 2);
    const a0 = top === 'arch' ? 0 : Math.asin((w / 2) / R);
    const n = sg(d, 10, 22);
    // 券框：沿弧线的方截面带
    surface(mb, (u, v, out) => {
      const a = top === 'arch' ? Math.PI * (1 - u) : Math.PI / 2 + a0 - u * 2 * a0;
      const rr = R + fw * v;
      out[0] = cx + rr * Math.cos(a); out[1] = cy + rr * Math.sin(a); out[2] = fp * (0.6 + 0.4 * Math.sin(Math.PI * v));
    }, n, 3, { aux: A });
    // 券框外侧边与内侧边（立面）
    for (const [rr, fl] of [[R, false], [R + fw, true]]) {
      surface(mb, (u, v, out) => {
        const a = top === 'arch' ? Math.PI * (1 - u) : Math.PI / 2 + a0 - u * 2 * a0;
        out[0] = cx + rr * Math.cos(a); out[1] = cy + rr * Math.sin(a); out[2] = lerp(-0.02, fp * 0.6, v);
      }, n, 1, { flip: fl, aux: A });
    }
    // 拱心石
    mb.push(); mb.translate(cx, cy + R + fw * 0.4, 0);
    box(mb, [-fw * 0.7, -fw * 0.6, -0.02], [fw * 0.7, fw * 1.1, fp * 1.6], 0.015, [0.2, 0.5, 0.2, 0]);
    mb.pop();
  }
  const yTop = top === 'rect' ? y1 + fw * 1.35 : y1 + (top === 'arch' ? w / 2 : w * 0.3) + fw;
  const crown = o.crown;
  if (crown && d > 0.25) {
    mb.push(); mb.translate(cx, yTop, fp * 0.4);
    if (crown === 'cartouche') { mb.translate(0, w * 0.32, 0); cartouche(mb, w * 0.7, w * 0.6, { detail: d * 0.7 }); }
    else if (crown === 'shell') { shell(mb, w * 0.36, { detail: d * 0.7, depth: w * 0.14 }); for (const s of [-1, 1]) cScroll(mb, [s * w * 0.18, w * 0.05], [s * w * 0.62, w * 0.02], w * 0.1, { side: -s, w: w * 0.08, t: w * 0.06 }); }
    else if (crown === 'scroll') {
      for (const s of [-1, 1]) cScroll(mb, [s * w * 0.06, w * 0.45], [s * w * 0.6, w * 0.05], w * 0.12, { side: s, kind: 'S', w: w * 0.09, t: w * 0.07 });
      mb.translate(0, w * 0.22, 0); rosette(mb, w * 0.14, { detail: d * 0.6 });
    } else if (crown === 'pediment') {
      // 断山花：两段斜檐 + 中央瓶饰
      for (const s of [-1, 1]) {
        mb.push(); mb.translate(s * w * 0.42, w * 0.08, 0); mb.rotateZ(-s * 0.38);
        box(mb, [-w * 0.32, 0, -0.03], [w * 0.32, fw * 0.8, fp + 0.08], fw * 0.1, [0.1, 0.5, 0.2, 0]);
        mb.pop();
      }
      mb.push(); mb.translate(0, 0, 0.05); finial(mb, w * 0.42, 'urn', { detail: d * 0.6 }); mb.pop();
    }
    mb.pop();
  }
  if (o.apron && d > 0.25) {
    mb.push(); mb.translate(cx, y0 - fw * 0.6, 0.02);
    for (const s of [-1, 1]) cScroll(mb, [s * w * 0.04, -w * 0.03], [s * w * 0.42, -w * 0.18], w * 0.08, { side: -s, w: w * 0.07, t: w * 0.05 });
    mb.translate(0, -w * 0.14, 0); shell(mb, w * 0.13, { detail: d * 0.5, depth: w * 0.05 });
    mb.pop();
  }
  return yTop;
}

/** 凸起镶板（正面 +Z）：外框线 + 微凸心，可选中心团花 */
export function raisedPanel(mb, x0, y0, x1, y1, o = {}) {
  const fp = o.fp ?? 0.05, fw = o.fw ?? Math.min(x1 - x0, y1 - y0) * 0.08;
  const A = [0.3, 0.4, 0.3, 0];
  box(mb, [x0, y0, -0.02], [x1, y0 + fw, fp], fw * 0.2, A);
  box(mb, [x0, y1 - fw, -0.02], [x1, y1, fp], fw * 0.2, A);
  box(mb, [x0, y0 + fw, -0.02], [x0 + fw, y1 - fw, fp], fw * 0.2, A);
  box(mb, [x1 - fw, y0 + fw, -0.02], [x1, y1 - fw, fp], fw * 0.2, A);
  if (o.rosette) { mb.push(); mb.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); rosette(mb, Math.min(x1 - x0, y1 - y0) * 0.22, { detail: o.detail ?? 0.6 }); mb.pop(); }
  if (o.scrolls) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = x1 - x0, h = y1 - y0;
    for (const s of [-1, 1]) cScroll(mb, [cx + s * w * 0.05, cy + h * 0.3], [cx + s * w * 0.3, cy - h * 0.3], Math.min(w, h) * 0.1, { side: s, kind: 'S', w: Math.min(w, h) * 0.06, t: Math.min(w, h) * 0.05 });
  }
}

/** 阶梯形横线脚（沿 X，长 L，从 x0 起；正面 +Z）：levels = [[h, proj]...] 自下而上 */
export function stepMoulding(mb, x0, x1, y, levels, aux = [0.15, 0.45, 0.25, 0]) {
  let yy = y;
  for (const [h, p] of levels) { box(mb, [x0 - p * 0.0, yy, -0.1], [x1, yy + h, p], Math.min(h, p) * 0.15, aux); yy += h; }
  return yy;
}

export { scroll, hash3, smooth };
