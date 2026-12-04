// 中式木构库：小木作——镂空棂格图案、木栏杆（寻杖栏杆 / 花栏杆）、挂落（倒挂楣子）、坐凳楣子、什锦窗。
// 全部是真实几何（细木条），不靠贴图透空；远景（lod 'far'）退化为实心色板。
// 棂格面板按 (图案, 尺寸) 缓存成 MeshBuilder，再按变换并入 kit，所以几十座建筑重复用同一图案时构建很快。
// 局部约定：面板在 XY 平面，x ∈ [0, W]，y ∈ [0, H]，厚度沿 z 居中。
import * as THREE from 'three';
import { MeshBuilder, box, lathe, extrudeXY, hexa, lerp, clamp } from './geom.js';
import { mulberry32 } from '../core/rng.js';
import { carvedBoard } from './parts.js';

const PI = Math.PI;

// ================================================================== 棂格图案（线段集合）
/**
 * 生成图案线段（面板局部坐标，可超出边界，随后统一裁剪）。
 * pattern：
 *   wan   卍字锦（万字不断头，栏杆常用）
 *   bujin 步步锦（挂落、槛窗常用：横竖短棂交替）
 *   deng  灯笼框（外框 + 内框 + 卡子）
 *   gui   龟背锦（六角网格）
 *   ice   冰裂纹（随机折线分割）
 *   zhi   直棂（竖棂）
 *   huizi 回纹（连续回字，挂落/楣子）
 *   yaxi  亚字（十字套方）
 * cell：图案单元尺寸（米）
 */
export function latticeSegments(pattern, W, H, cell = 0.16, seed = 1) {
  const S = [];
  const L = (x0, y0, x1, y1) => S.push([x0, y0, x1, y1]);
  const c = cell;
  if (pattern === 'zhi') {
    const n = Math.max(1, Math.round(W / c));
    for (let i = 1; i < n; i++) L((i / n) * W, -1, (i / n) * W, H + 1);
    L(-1, H * 0.5, W + 1, H * 0.5);
  } else if (pattern === 'wan') {
    // 每个单元画一个卍：中心十字通到单元边，四个弯钩；相邻单元的十字相连 → 连续不断头
    const nx = Math.max(1, Math.round(W / c)), ny = Math.max(1, Math.round(H / c));
    const cw = W / nx, ch = H / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x0 = i * cw, y0 = j * ch, xm = x0 + cw / 2, ym = y0 + ch / 2;
      L(x0, ym, x0 + cw, ym); L(xm, y0, xm, y0 + ch);
      // 四个弯钩（逆时针旋转对称）
      const hx = cw * 0.5, hy = ch * 0.5;
      L(xm + hx * 0.5, ym, xm + hx * 0.5, ym + hy * 0.5); // 右臂上钩
      L(xm, ym + hy * 0.5, xm - hx * 0.5, ym + hy * 0.5); // 上臂左钩
      L(xm - hx * 0.5, ym, xm - hx * 0.5, ym - hy * 0.5); // 左臂下钩
      L(xm, ym - hy * 0.5, xm + hx * 0.5, ym - hy * 0.5); // 下臂右钩
    }
  } else if (pattern === 'bujin') {
    // 步步锦：一圈圈"步步高升"的短棂——相邻单元横竖交替的短棂 + 卡子
    const nx = Math.max(2, Math.round(W / c)), ny = Math.max(2, Math.round(H / c));
    const cw = W / nx, ch = H / ny;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const x = i * cw, y = j * ch;
      if ((i + j) % 2 === 0) L(x - cw * 0.5, y, x + cw * 0.5, y);
      else L(x, y - ch * 0.5, x, y + ch * 0.5);
    }
    // 横竖长棂框（形成步步锦的骨架）
    for (let j = 1; j < ny; j += 2) L(-1, j * ch + ch * 0.5, W + 1, j * ch + ch * 0.5);
    for (let i = 1; i < nx; i += 2) L(i * cw + cw * 0.5, -1, i * cw + cw * 0.5, H + 1);
  } else if (pattern === 'deng') {
    const m = Math.min(W, H) * 0.22;
    const ix0 = m, ix1 = W - m, iy0 = m * 0.9, iy1 = H - m * 0.9;
    L(ix0, iy0, ix1, iy0); L(ix1, iy0, ix1, iy1); L(ix1, iy1, ix0, iy1); L(ix0, iy1, ix0, iy0);
    // 卡子（内框到外框的短棂）
    const nk = Math.max(1, Math.round((ix1 - ix0) / 0.5));
    for (let k = 0; k <= nk; k++) { const x = lerp(ix0, ix1, (k + 0.5) / (nk + 1)); L(x, -1, x, iy0); L(x, iy1, x, H + 1); }
    for (const y of [(iy0 + iy1) / 2]) { L(-1, y, ix0, y); L(ix1, y, W + 1, y); }
  } else if (pattern === 'gui') {
    // 龟背锦：六边形网格（扁六角）
    const r = c * 0.6, hh = r * Math.sqrt(3) / 2;
    const nx = Math.ceil(W / (r * 1.5)) + 2, ny = Math.ceil(H / (hh * 2)) + 2;
    for (let i = -1; i < nx; i++) for (let j = -1; j < ny; j++) {
      const cx = i * r * 1.5, cy = j * hh * 2 + (i % 2 ? hh : 0);
      for (let k = 0; k < 3; k++) {
        const a0 = (k / 6) * PI * 2, a1 = ((k + 1) / 6) * PI * 2;
        L(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
      }
    }
  } else if (pattern === 'ice') {
    // 冰裂纹：对多边形递归随机切分
    const rnd = mulberry32((seed * 2654435761) >>> 0);
    const polys = [[[0, 0], [W, 0], [W, H], [0, H]]];
    const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a) / 2; };
    const target = c * c * 1.4;
    for (let guard = 0; guard < 400 && polys.length; guard++) {
      let bi = -1, ba = target;
      for (let i = 0; i < polys.length; i++) { const a = area(polys[i]); if (a > ba) { ba = a; bi = i; } }
      if (bi < 0) break;
      const p = polys.splice(bi, 1)[0];
      // 随机方向穿过重心附近的切线
      let cx = 0, cy = 0; for (const v of p) { cx += v[0] / p.length; cy += v[1] / p.length; }
      const ang = rnd() * PI, px = cx + (rnd() - 0.5) * c * 0.4, py = cy + (rnd() - 0.5) * c * 0.4;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      const side = (v) => (v[0] - px) * dy - (v[1] - py) * dx;
      const A = [], B = [], cut = [];
      for (let i = 0; i < p.length; i++) {
        const u = p[i], v = p[(i + 1) % p.length], su = side(u), sv = side(v);
        (su >= 0 ? A : B).push(u);
        if ((su >= 0) !== (sv >= 0)) { const t = su / (su - sv); const q = [lerp(u[0], v[0], t), lerp(u[1], v[1], t)]; A.push(q); B.push(q); cut.push(q); }
      }
      if (cut.length === 2 && A.length >= 3 && B.length >= 3) { polys.push(A, B); L(cut[0][0], cut[0][1], cut[1][0], cut[1][1]); }
    }
  } else if (pattern === 'huizi') {
    // 回纹：每单元一个"回"字 + 单元间连接
    const nx = Math.max(1, Math.round(W / c)), ny = Math.max(1, Math.round(H / c));
    const cw = W / nx, ch = H / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x0 = i * cw, y0 = j * ch;
      const a = 0.22, b = 0.5;
      L(x0 + cw * a, y0 + ch * a, x0 + cw * (1 - a), y0 + ch * a); L(x0 + cw * (1 - a), y0 + ch * a, x0 + cw * (1 - a), y0 + ch * (1 - a));
      L(x0 + cw * (1 - a), y0 + ch * (1 - a), x0 + cw * a, y0 + ch * (1 - a)); L(x0 + cw * a, y0 + ch * (1 - a), x0 + cw * a, y0 + ch * b);
      L(x0 + cw * a, y0 + ch * b, x0 + cw * b, y0 + ch * b);
      L(x0, y0, x0 + cw, y0); L(x0, y0, x0, y0 + ch * a); L(x0 + cw * 0.5, y0, x0 + cw * 0.5, y0 + ch * a);
    }
    L(-1, H, W + 1, H);
  } else { // yaxi 亚字
    const nx = Math.max(1, Math.round(W / c)), ny = Math.max(1, Math.round(H / c));
    const cw = W / nx, ch = H / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x0 = i * cw, y0 = j * ch, a = 0.3;
      L(x0 + cw * a, y0, x0 + cw * a, y0 + ch); L(x0 + cw * (1 - a), y0, x0 + cw * (1 - a), y0 + ch);
      L(x0, y0 + ch * a, x0 + cw * a, y0 + ch * a); L(x0 + cw * (1 - a), y0 + ch * a, x0 + cw, y0 + ch * a);
      L(x0, y0 + ch * (1 - a), x0 + cw * a, y0 + ch * (1 - a)); L(x0 + cw * (1 - a), y0 + ch * (1 - a), x0 + cw, y0 + ch * (1 - a));
      L(x0 + cw * a, y0 + ch * 0.5, x0 + cw * (1 - a), y0 + ch * 0.5);
    }
  }
  return S;
}

/** Liang–Barsky：线段裁剪到矩形 [x0,x1]×[y0,y1] */
function clipSeg(s, x0, y0, x1, y1) {
  let [ax, ay, bx, by] = s;
  const dx = bx - ax, dy = by - ay;
  let t0 = 0, t1 = 1;
  const P = [-dx, dx, -dy, dy], Q = [ax - x0, x1 - ax, ay - y0, y1 - ay];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(P[i]) < 1e-12) { if (Q[i] < 0) return null; continue; }
    const t = Q[i] / P[i];
    if (P[i] < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  if (t1 - t0 < 1e-6) return null;
  return [ax + dx * t0, ay + dy * t0, ax + dx * t1, ay + dy * t1];
}
/** 点在多边形内（偶奇规则） */
function inPoly(x, y, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/** 线段裁剪到任意多边形（逐小段取样，适合什锦窗等非凸形） */
function clipSegPoly(s, poly, step = 0.02) {
  const [ax, ay, bx, by] = s;
  const L = Math.hypot(bx - ax, by - ay);
  const n = Math.max(1, Math.ceil(L / step));
  const out = [];
  let start = -1;
  for (let i = 0; i <= n; i++) {
    const t = (i + 0.5) / n;
    const ok = i < n && inPoly(lerp(ax, bx, t), lerp(ay, by, t), poly);
    if (ok && start < 0) start = i;
    if (!ok && start >= 0) { out.push([lerp(ax, bx, start / n), lerp(ay, by, start / n), lerp(ax, bx, i / n), lerp(ay, by, i / n)]); start = -1; }
  }
  return out;
}

/** 平面内（XY）的一根木条：截面 w（面内）× d（沿 z），两端不封（交接处被别的木条盖住） */
export function bar2(mb, x0, y0, x1, y1, w, d, aux, caps = false) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
  if (L < 1e-4) return;
  const nx = (-dy / L) * w / 2, ny = (dx / L) * w / 2, h = d / 2;
  const a = [[x0 - nx, y0 - ny, -h], [x0 + nx, y0 + ny, -h], [x0 + nx, y0 + ny, h], [x0 - nx, y0 - ny, h]];
  const b = [[x1 - nx, y1 - ny, -h], [x1 + nx, y1 + ny, -h], [x1 + nx, y1 + ny, h], [x1 - nx, y1 - ny, h]];
  hexa(mb, a, b, null, aux, !caps);
}

const _panelCache = new Map();
/**
 * 棂格面板几何（缓存）：x ∈ [0,W]，y ∈ [0,H]，z ∈ [-d/2, d/2]。只有棂条，不含边框。
 * o: { pattern, cell, bar(棂条面宽), depth, seed, clip: 多边形（可选，什锦窗） }
 */
export function latticePanel(W, H, o = {}) {
  const pattern = o.pattern || 'bujin', cell = (o.cell ?? 0.16) * (o.coarse ? 1.4 : 1), bw = o.bar ?? 0.022, d = o.depth ?? 0.03, seed = o.seed ?? 1;
  const key = `${o.coarse ? 'c' : ''}${pattern}:${W.toFixed(2)}:${H.toFixed(2)}:${cell.toFixed(3)}:${bw.toFixed(3)}:${d.toFixed(3)}:${seed}:${o.clipKey || ''}`;
  let mb = _panelCache.get(key);
  if (mb) return mb;
  mb = new MeshBuilder();
  const aux = [0.25, 0.5, 0, 0];
  for (const s of latticeSegments(pattern, W, H, cell, seed)) {
    if (o.clip) { for (const c of clipSegPoly(s, o.clip)) bar2(mb, c[0], c[1], c[2], c[3], bw, d, aux); continue; }
    const c = clipSeg(s, 0, 0, W, H);
    if (c) bar2(mb, c[0], c[1], c[2], c[3], bw, d, aux);
  }
  _panelCache.set(key, mb);
  return mb;
}

/** 在 kit[key] 里放一块棂格面板：matrix 把面板局部（x∈[0,W], y∈[0,H]）放到建筑局部 */
export function placePanel(kit, key, matrix, W, H, o) {
  const src = latticePanel(W, H, o);
  at(kit.mb(key), matrix, (mb) => mb.merge(src));
}
/** 以绝对变换（相对 kit 局部坐标）在 mb 里写几何：不受 mb 当前变换栈影响，避免同一材质键被重复变换 */
export function at(mb, M, fn) { mb.push(); mb.m.copy(M); mb._upd(); fn(mb); mb.pop(); }

// ================================================================== 栏杆
/**
 * 木栏杆（平坐、曲桥、游廊、楼梯）。沿折线 pts [[x,y,z],…]（y = 栏杆底面，可倾斜）。
 * o:
 *   height: 0.95；postSp: 望柱间距（1.5）；style: 'xunzhang' 寻杖栏杆（上部净瓶、下部棂格）| 'hua' 花栏杆（整片棂格）
 *   pattern: 棂格图案（默认 wan）；cell: 0.16（格眼；第 3 轮可传更细的 0.1）；bar: 棂条宽（默认 cell×0.15，0.014~0.024）
 *   frame: 框架漆色材质键（'red'）；lattice: 棂格漆色（'green'）；accent: 净瓶/柱头颜色（'gold' 或漆色键，默认 lattice）
 *   detail；lod（far = 实心色板）；endPosts（true）；closed（首尾相连）
 */
export function woodRailing(kit, pts, o = {}) {
  const H = o.height ?? 0.95, ps = o.postSp ?? 1.5;
  // 第 4 轮：中景（detail < 0.55）也退为色板 + 柱（镂空棂格在 60 m 外已小于一个像素）
  const det = o.detail ?? 1, far = o.lod === 'far' || det < 0.55;
  const style = o.style || 'xunzhang';
  const fk = o.frame || 'red', lk = o.lattice || 'green', ak = o.accent || lk;
  const fr = kit.mb(fk), ac = kit.mb(ak);
  const pw = o.postW ?? 0.11;
  const P = o.closed ? [...pts, pts[0]] : pts;
  for (let k = 0; k < P.length - 1; k++) {
    const a = P[k], b = P[k + 1];
    const dx = b[0] - a[0], dz = b[2] - a[2], dy = b[1] - a[1];
    const Lh = Math.hypot(dx, dz);
    if (Lh < 0.15) continue;
    const n = Math.max(1, Math.round(Lh / ps));
    const slope = dy / Lh;
    const ang = Math.atan2(-dz, dx); // 局部 +x 沿段
    const M = new THREE.Matrix4().makeTranslation(a[0], a[1], a[2]).multiply(new THREE.Matrix4().makeRotationY(ang));
    const shear = new THREE.Matrix4().set(1, 0, 0, 0, slope, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
    const MS = M.clone().multiply(shear);
    // 地栿、寻杖（扶手）、腰枋、下枋
    const yRail = H - 0.07;
    const yW = style === 'xunzhang' ? H * 0.56 : yRail;
    if (far) {
      // 第 6 轮：远景色板压暗约 40%（aux.x 积灰项模拟镂空透出的暗底），预览下花栏不再是一整片亮色板
      at(kit.mb(lk), MS, (mb) => box(mb, [0, 0.05, -0.02], [Lh, H - 0.08, 0.02], { aux: [0.85, 0.3, 0, 0] }));
      at(fr, MS, (mb) => box(mb, [0, H - 0.08, -0.045], [Lh, H, 0.045], { aux: [0, 0.5, 0, 0] }));
    } else {
      at(fr, MS, (mb) => {
        box(mb, [0, 0, -0.05], [Lh, 0.07, 0.05], { aux: [0.2, 0.5, 0, 0] });
        box(mb, [0, yRail, -0.045], [Lh, H, 0.045], { aux: [0, 0.7, 0, 0] });
        box(mb, [0, 0.07, -0.032], [Lh, 0.13, 0.032], { aux: [0.1, 0.4, 0, 0], faces: { bottom: false } });
        if (style === 'xunzhang') box(mb, [0, yW - 0.05, -0.04], [Lh, yW, 0.04], { aux: [0.1, 0.5, 0, 0] });
      });
      // 每档：棂格 + 净瓶
      for (let i = 0; i < n; i++) {
        const x0 = (i / n) * Lh + pw / 2, x1 = ((i + 1) / n) * Lh - pw / 2;
        const Wp = x1 - x0;
        if (Wp < 0.15) continue;
        const yB = 0.13, yT = (style === 'xunzhang' ? yW - 0.05 : yRail);
        // 棂格：按档宽取整的标准面板（缓存命中率高）
        const Wq = Math.max(0.1, Math.round(Wp * 20) / 20);
        const m = MS.clone().multiply(new THREE.Matrix4().makeTranslation(x0, yB, 0)).multiply(new THREE.Matrix4().makeScale(Wp / Wq, 1, 1));
        if (det > 0.25) placePanel(kit, lk, m, Wq, yT - yB, { pattern: o.pattern || 'wan', cell: o.cell ?? 0.16, bar: o.bar ?? clamp((o.cell ?? 0.16) * 0.15, 0.014, 0.024), depth: 0.03, seed: 1, coarse: det < 0.9 });
        else at(kit.mb(lk), MS, (mb) => box(mb, [x0, yB, -0.012], [x1, yT, 0.012]));
        // 寻杖下的净瓶（荷叶墩）：每档两个
        if (style === 'xunzhang' && det > 0.3) {
          const hv = yRail - yW;
          for (const t of [0.25, 0.75]) {
            const xv = lerp(x0, x1, t);
            at(ac, M, (mb) => {
              mb.translate(xv, xv * slope + yW, 0);
              lathe(mb, [[0.045, 0], [0.05, hv * 0.12], [0.03, hv * 0.3], [0.055, hv * 0.55], [0.04, hv * 0.75], [0.022, hv * 0.82], [0.06, hv * 0.92], [0.065, hv]], det > 0.7 ? 8 : 5, { aux: [0.2, 0.6, 0, 0] });
            });
          }
        }
      }
    }
    // 望柱（不剪切：竖直）
    for (let i = 0; i <= n; i++) {
      if (i === 0 && k > 0) continue;
      if (o.closed && k === P.length - 2 && i === n) continue;
      const isEnd = (k === 0 && i === 0) || (k === P.length - 2 && i === n);
      if (isEnd && o.endPosts === false) continue;
      const x = (i / n) * Lh;
      at(fr, M, (mb) => { mb.translate(x, x * slope, 0); box(mb, [-pw / 2, 0, -pw / 2], [pw / 2, H + 0.05, pw / 2], { aux: [0.05, 0.6, 0, 0], faces: { bottom: false } }); });
      if (det > 0.3 && !far) {
        // 柱头：方座 + 莲头（金或漆色）
        at(ac, M, (mb) => { mb.translate(x, x * slope + H + 0.05, 0); lathe(mb, [[pw * 0.62, 0], [pw * 0.66, 0.025], [pw * 0.45, 0.05], [pw * 0.6, 0.09], [pw * 0.5, 0.13], [pw * 0.25, 0.17], [0.002, 0.19]], det > 0.7 ? 8 : 4, { aux: [0.1, 0.7, 0, 0], phase: PI / 4 }); });
      }
    }
  }
}

// ================================================================== 挂落 / 坐凳楣子
/**
 * 挂落（倒挂楣子）：檐枋下、两柱之间的一条镂空棂格带，两端带花牙子。
 * 局部：沿 x 从 xa 到 xb，上皮 yTop，在 z 平面上；matrix 可选。
 * o: { h: 0.38, pattern: 'bujin', color: 'green'（棂格）, frame: 同色, accent: 'gold'|漆色（花牙子）, detail, lod, matrix }
 */
export function guaLuo(kit, xa, xb, yTop, z, o = {}) {
  const h = o.h ?? 0.38, det = o.detail ?? 1;
  const lk = o.color || 'green', fk = o.frame || lk, ak = o.accent || 'gold';
  const W = xb - xa; if (W < 0.4) return;
  const fr = kit.mb(fk), ac = kit.mb(ak);
  const M = (o.matrix ? o.matrix.clone() : new THREE.Matrix4()).multiply(new THREE.Matrix4().makeTranslation(0, 0, z));
  fr.push(); fr.m.copy(M); fr._upd();
  const fw = 0.045;
  box(fr, [xa, yTop - fw, -0.03], [xb, yTop, 0.03], { aux: [0.2, 0.4, 0, 0] });               // 上边框
  box(fr, [xa, yTop - h, -0.03], [xb, yTop - h + fw * 0.8, 0.03], { aux: [0.1, 0.5, 0, 0] }); // 下边框
  box(fr, [xa, yTop - h * 1.05, -0.03], [xa + fw, yTop, 0.03], { aux: [0.1, 0.4, 0, 0] });
  box(fr, [xb - fw, yTop - h * 1.05, -0.03], [xb, yTop, 0.03], { aux: [0.1, 0.4, 0, 0] });
  fr.pop();
  if (o.lod === 'far' || det < 0.55) {
    const mb = kit.mb(lk); mb.push(); mb.m.copy(M); mb._upd();
    box(mb, [xa + fw, yTop - h + fw, -0.01], [xb - fw, yTop - fw, 0.01]); mb.pop();
  } else {
    const Wi = W - 2 * fw, Hi = h - fw * 1.8;
    const Wq = Math.round(Wi * 10) / 10;
    const m = M.clone().multiply(new THREE.Matrix4().makeTranslation(xa + fw, yTop - h + fw * 0.8, 0)).multiply(new THREE.Matrix4().makeScale(Wi / Wq, 1, 1));
    if (kit.close) guaLuoLatticeClose(kit, lk, M.clone().multiply(new THREE.Matrix4().makeTranslation(xa + fw, yTop - h + fw * 0.8, 0)), Wi, Hi, o.pattern || 'bujin');
    else placePanel(kit, lk, m, Wq, Hi, { pattern: o.pattern || 'bujin', cell: o.cell ?? 0.11, bar: 0.02, depth: 0.025, seed: 7, coarse: det < 0.9 });
  }
  // 花牙子：两端下垂的卷草透雕（轮廓 + 两个透孔）
  if (det > 0.3 && o.lod !== 'far') {
    const L = Math.min(0.42, W * 0.16), hh = h * 0.95;
    ac.push(); ac.m.copy(M); ac._upd();
    for (const [x, s] of [[xa + fw, 1], [xb - fw, -1]]) {
      const prof = [[0, 0], [L, 0], [L * 0.86, -hh * 0.16], [L * 0.62, -hh * 0.2], [L * 0.5, -hh * 0.38], [L * 0.32, -hh * 0.42], [L * 0.24, -hh * 0.7], [L * 0.1, -hh * 0.78], [0, -hh]];
      const holes = [[[L * 0.12, -hh * 0.12], [L * 0.38, -hh * 0.12], [L * 0.2, -hh * 0.4]]];
      if (kit.close) {
        // 第 7 轮近景精模：花牙子做成雕花板——轮廓更圆润（16 点），板身用楣子边框漆色，沿外缘贴金边、两面起贴金卷草
        const yy = (u) => -hh * (0.16 + 0.84 * Math.pow(u, 1.3)) - hh * 0.06 * Math.sin(u * PI * 3) * (1 - u);
        const pr = [[0, 0], [L, 0]];
        for (let k = 0; k <= 16; k++) { const u = k / 16; pr.push([L * (1 - u) * (0.95 - 0.1 * Math.sin(u * PI)), yy(u)]); }
        pr.push([0, -hh]);
        const rim = []; for (let k = 1; k < 16; k++) { const u = k / 16; rim.push([L * (1 - u) * (0.95 - 0.1 * Math.sin(u * PI)) - 0.01, yy(u) + 0.012]); }
        const spirals = [{ c: [L * 0.42, -hh * 0.3], r: Math.min(L, hh) * 0.16, turns: 1.3, dir: -1 }, { c: [L * 0.18, -hh * 0.62], r: Math.min(L, hh) * 0.13, turns: 1.3, dir: 1, a0: 2 }];
        const F2 = kit.mb(fk), G2 = kit.mb(ak);
        for (const mb of [F2, G2]) { mb.push(); mb.m.copy(M); mb._upd(); mb.translate(x, yTop - h + fw * 0.8, 0); if (s < 0) mb.scale(-1, 1, 1); }
        carvedBoard(kit, pr, rim, spirals, [], 0.04, { plateKey: fk, goldKey: ak, relief: 0.006, rimW: 0.012 });
        for (const mb of [F2, G2]) mb.pop();
        continue;
      }
      ac.push(); ac.translate(x, yTop - h + fw * 0.8, 0); if (s < 0) ac.scale(-1, 1, 1);
      extrudeXY(ac, prof, holes, -0.022, 0.022, { aux: [0.2, 0.6, 0, 0] });
      ac.pop();
    }
    ac.pop();
  }
}

/**
 * 第 8 轮近景精模：倒挂楣子棂格。原版是按格子交替的短棂（近看是一排粗笨的台阶块）。精模改为：
 *   仔边：棂格外圈一道细框（面宽 1.8 cm，比棂条略厚）；
 *   步步锦：每个单元一圈"套方"，四根棂条各向一侧伸出、搭到相邻单元或仔边上（风车式连续不断头），
 *     棂条面宽 1.3 cm、进深 2.6 cm，比原来细一半；
 *   卡子：套方内再套一圈小方，四边中点各一根短棂连到外圈。
 * 其他图案按原 latticeSegments 生成，只把格眼与棂条收细。局部：x ∈ [0,W]，y ∈ [0,H]，z 居中。
 */
function guaLuoLatticeClose(kit, key, M, W, H, pattern) {
  const mb = kit.mb(key);
  at(mb, M, (mb) => {
    const e = 0.018, bw = 0.013, d = 0.026, ae = [0.2, 0.55, 0, 0];
    // 仔边
    bar2(mb, 0, e / 2, W, e / 2, e, d + 0.006, ae, true);
    bar2(mb, 0, H - e / 2, W, H - e / 2, e, d + 0.006, ae, true);
    bar2(mb, e / 2, e, e / 2, H - e, e, d + 0.006, ae, true);
    bar2(mb, W - e / 2, e, W - e / 2, H - e, e, d + 0.006, ae, true);
    const x0 = e, x1 = W - e, y0 = e, y1 = H - e, Hin = y1 - y0;
    if (pattern !== 'bujin') {
      for (const sg of latticeSegments(pattern, x1 - x0, Hin, 0.085, 7)) {
        const c = clipSeg(sg, 0, 0, x1 - x0, Hin);
        if (c) bar2(mb, c[0] + x0, c[1] + y0, c[2] + x0, c[3] + y0, bw, d, ae);
      }
      return;
    }
    const n = Math.max(1, Math.round((x1 - x0) / (Hin * 0.85)));
    const U = (x1 - x0) / n;
    const ya = y0 + Hin * 0.3, yb = y0 + Hin * 0.7;
    for (let k = 0; k < n; k++) {
      const u0 = x0 + k * U, xa = u0 + U * 0.24, xb = u0 + U * 0.76;
      // 套方四边，各向一侧伸出（风车式）：下边向左搭到上一单元右立棂，上边向右搭到下一单元左立棂
      bar2(mb, k === 0 ? x0 : u0 - U * 0.24, ya, xb + bw / 2, ya, bw, d, ae);
      bar2(mb, xa - bw / 2, yb, k === n - 1 ? x1 : u0 + U * 1.24, yb, bw, d, ae);
      bar2(mb, xa, ya - bw / 2, xa, y1, bw, d, ae);
      bar2(mb, xb, y0, xb, yb + bw / 2, bw, d, ae);
      // 套方内再套一圈小方，四边中点各一根短棂（卡子）连到外圈
      const cx = (xa + xb) / 2, cy = (ya + yb) / 2, ix = (xb - xa) * 0.22, iy = (yb - ya) * 0.24;
      bar2(mb, cx - ix - bw / 2, cy - iy, cx + ix + bw / 2, cy - iy, bw, d, ae);
      bar2(mb, cx - ix - bw / 2, cy + iy, cx + ix + bw / 2, cy + iy, bw, d, ae);
      bar2(mb, cx - ix, cy - iy, cx - ix, cy + iy, bw, d, ae);
      bar2(mb, cx + ix, cy - iy, cx + ix, cy + iy, bw, d, ae);
      bar2(mb, xa, cy, cx - ix, cy, bw * 0.9, d * 0.85, ae);
      bar2(mb, cx + ix, cy, xb, cy, bw * 0.9, d * 0.85, ae);
      bar2(mb, cx, ya, cx, cy - iy, bw * 0.9, d * 0.85, ae);
      bar2(mb, cx, cy + iy, cx, yb, bw * 0.9, d * 0.85, ae);
    }
  });
}

/**
 * 坐凳楣子：两柱之间的坐凳（凳面 + 下部棂格 + 腿）。局部：沿 x 从 xa 到 xb，地面 y0，在 z 平面；
 * 凳面向 inward（+1 = +z 一侧，-1 = -z 一侧）伸出。o: { h: 0.48, pattern: 'deng', color: 'green', top: 'red'|漆色, inward, back: 美人靠, matrix, detail, lod }
 */
export function zuoDeng(kit, xa, xb, y0, z, o = {}) {
  const h = o.h ?? 0.48, det = o.detail ?? 1;
  const lk = o.color || 'green', tk = o.top || 'red';
  const W = xb - xa; if (W < 0.4) return;
  const inw = o.inward ?? 1;
  const M = (o.matrix ? o.matrix.clone() : new THREE.Matrix4()).multiply(new THREE.Matrix4().makeTranslation(0, y0, z));
  // 第 8 轮：精模的凳面用 'seat:<漆色>'（木纹 + 坐磨露木，lacquer.js SEAT_COLOR）
  const fr = kit.mb(lk), top = kit.mb(kit.close ? 'seat:' + tk : tk);
  fr.push(); fr.m.copy(M); fr._upd(); top.push(); top.m.copy(M); top._upd();
  const zi = inw > 0 ? [-0.06, 0.32] : [-0.32, 0.06];
  box(top, [xa, h - 0.06, zi[0]], [xb, h, zi[1]], { aux: [0.05, 0.8, 0, 0] });         // 凳面
  box(fr, [xa, h - 0.12, -0.035], [xb, h - 0.06, 0.035], { aux: [0.1, 0.4, 0, 0] });    // 楣子上框
  box(fr, [xa, 0, -0.04], [xb, 0.06, 0.04], { aux: [0.3, 0.4, 0, 0] });                // 下框
  const nL = Math.max(2, Math.round(W / 1.2) + 1);
  for (let k = 0; k < nL; k++) { const x = lerp(xa + 0.05, xb - 0.05, k / (nL - 1)); box(fr, [x - 0.035, 0, -0.035], [x + 0.035, h - 0.06, 0.035], { aux: [0.1, 0.4, 0, 0] }); }
  // 凳面下的承托（里侧）
  for (let k = 0; k < nL; k++) { const x = lerp(xa + 0.05, xb - 0.05, k / (nL - 1)); box(top, [x - 0.03, h - 0.14, zi[0]], [x + 0.03, h - 0.06, zi[1]], { aux: [0.3, 0.3, 0, 0], faces: { top: false } }); }
  fr.pop(); top.pop();
  if (o.lod !== 'far' && det > 0.25) {
    const Wi = W, Hi = h - 0.18;
    const Wq = Math.round(Wi * 10) / 10;
    const m = M.clone().multiply(new THREE.Matrix4().makeTranslation(xa, 0.06, 0)).multiply(new THREE.Matrix4().makeScale(Wi / Wq, 1, 1));
    placePanel(kit, lk, m, Wq, Hi, { pattern: o.pattern || 'deng', cell: 0.14, bar: 0.02, depth: 0.025, seed: 3, coarse: det < 0.9 });
  } else { const mb = kit.mb(lk); mb.push(); mb.m.copy(M); mb._upd(); box(mb, [xa, 0.06, -0.01], [xb, h - 0.12, 0.01]); mb.pop(); }
  // 美人靠（鹅颈椅背）：外侧向外倾的弯曲靠背
  if (o.back && det > 0.3) {
    const fr2 = kit.mb(tk);
    fr2.push(); fr2.m.copy(M); fr2._upd();
    const so = -inw; // 向外
    const nb = Math.max(3, Math.round(W / 0.13));
    const curve = (t) => [so * (0.05 + 0.28 * Math.sin(t * PI * 0.55)), h + t * 0.55];
    for (let k = 0; k <= nb; k++) {
      const x = lerp(xa + 0.04, xb - 0.04, k / nb);
      let prev = curve(0);
      for (let s = 1; s <= 4; s++) { const c = curve(s / 4); bar3(fr2, [x, prev[1], prev[0]], [x, c[1], c[0]], 0.022); prev = c; }
    }
    const tTop = curve(1);
    box(fr2, [xa, tTop[1] - 0.03, tTop[0] - 0.04], [xb, tTop[1] + 0.03, tTop[0] + 0.04], { aux: [0, 0.7, 0, 0] });
    fr2.pop();
  }
}
function bar3(mb, a, b, w) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(...d); if (L < 1e-4) return;
  const up = Math.abs(d[0] / L) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  let s = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]];
  const sl = Math.hypot(...s); s = s.map((v) => (v / sl) * w / 2);
  const t = [(d[1] * s[2] - d[2] * s[1]) / L, (d[2] * s[0] - d[0] * s[2]) / L, (d[0] * s[1] - d[1] * s[0]) / L];
  const c = (p, i, j) => [p[0] + s[0] * i + t[0] * j, p[1] + s[1] * i + t[1] * j, p[2] + s[2] * i + t[2] * j];
  hexa(mb, [c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1)], [c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)], null, [0.1, 0.5, 0, 0], true);
}

// ================================================================== 什锦窗
export const SHIJIN_SHAPES = ['round', 'hex', 'oct', 'fan', 'peach', 'vase', 'haitang', 'plum', 'square', 'gourd', 'diamond', 'pomegranate'];
/** 什锦窗洞口轮廓（中心原点，尺寸约 size×size，逆时针） */
export function shijinShape(shape, s) {
  const pts = [];
  const r = s / 2;
  const polar = (n, f) => { for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2 + PI / 2; const k = f(a); pts.push([Math.cos(a) * r * k, Math.sin(a) * r * k]); } };
  switch (shape) {
    case 'round': polar(28, () => 1); break;
    case 'hex': for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; pts.push([Math.cos(a) * r, Math.sin(a) * r * 0.92]); } break;
    case 'oct': for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * PI * 2; pts.push([Math.cos(a) * r, Math.sin(a) * r]); } break;
    case 'diamond': pts.push([0, -r], [r * 0.8, 0], [0, r], [-r * 0.8, 0]); break;
    case 'square': { const c = r * 0.22; pts.push([-r + c, -r * 0.8], [r - c, -r * 0.8], [r, -r * 0.8 + c], [r, r * 0.8 - c], [r - c, r * 0.8], [-r + c, r * 0.8], [-r, r * 0.8 - c], [-r, -r * 0.8 + c]); break; }
    case 'haitang': polar(40, (a) => 0.78 + 0.22 * Math.abs(Math.cos(2 * a))); break;
    case 'plum': polar(50, (a) => 0.8 + 0.2 * Math.pow(Math.abs(Math.cos(2.5 * (a - PI / 2))), 0.6)); break;
    case 'fan': {
      const R1 = r * 1.25, R0 = r * 0.45, a0 = PI / 2 - 0.75, a1 = PI / 2 + 0.75, cy = -r * 0.85;
      for (let i = 0; i <= 12; i++) { const a = lerp(a0, a1, i / 12); pts.push([Math.cos(a) * R1, cy + Math.sin(a) * R1]); }
      for (let i = 12; i >= 0; i--) { const a = lerp(a0, a1, i / 12); pts.push([Math.cos(a) * R0, cy + Math.sin(a) * R0]); }
      break;
    }
    case 'peach': for (let i = 0; i < 36; i++) { const t = (i / 36) * PI * 2; const x = Math.sin(t) * r * 0.92; const y = -Math.cos(t) * r * 0.85 + (Math.abs(Math.sin(t)) < 0.35 && Math.cos(t) < 0 ? r * 0.1 * (1 - Math.abs(Math.sin(t)) / 0.35) : 0); pts.push([x, y - r * 0.05 + (Math.cos(t) > 0.6 ? 0 : 0)]); } pts.reverse(); break;
    case 'vase': {
      const prof = [[0.18, -1], [0.42, -0.85], [0.62, -0.5], [0.62, -0.1], [0.45, 0.25], [0.2, 0.45], [0.2, 0.75], [0.34, 0.92], [0.3, 1]];
      for (const [x, y] of prof) pts.push([x * r, y * r]);
      for (let i = prof.length - 1; i >= 0; i--) pts.push([-prof[i][0] * r, prof[i][1] * r]);
      pts.reverse();
      break;
    }
    case 'gourd': {
      const prof = [];
      for (let i = 0; i <= 10; i++) { const a = -PI / 2 + (i / 10) * PI * 0.85; prof.push([Math.cos(a) * 0.62, -0.42 + Math.sin(a) * 0.55]); }
      prof.push([0.18, 0.2]);
      for (let i = 0; i <= 8; i++) { const a = -PI * 0.25 + (i / 8) * PI * 0.75; prof.push([Math.cos(a) * 0.38, 0.52 + Math.sin(a) * 0.38]); }
      prof.push([0.08, 1]);
      for (const [x, y] of prof) pts.push([x * r, y * r]);
      for (let i = prof.length - 1; i >= 0; i--) pts.push([-prof[i][0] * r, prof[i][1] * r]);
      pts.reverse();
      break;
    }
    default: polar(36, (a) => 0.9 + 0.1 * Math.cos(6 * a)); // pomegranate 等：花瓣圆
  }
  // 保证逆时针
  let A = 0; for (let i = 0; i < pts.length; i++) { const q = pts[(i + 1) % pts.length]; A += pts[i][0] * q[1] - q[0] * pts[i][1]; }
  return A < 0 ? pts.reverse() : pts;
}
/** 轮廓外扩（按顶点法向近似） */
export function offsetShape(pts, d) {
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    return [p[0] + ty * d, p[1] - tx * d];
  });
}

/**
 * 一段带什锦窗的墙（廊墙、院墙）。局部：沿 x 从 xa 到 xb，墙中线 z=0，地面 y0，墙顶 y1；matrix 放置。
 * o: { thickness: 0.4, windows: [{ at: x, y: 中心高, shape, size }], wall: 'whitewall'|'redwall'|'brick', base: 'brick'（下碱）,
 *      frame: 'bluestone'|'brick'（窗套）, lattice: 'green'（窗心棂格；null = 空透）, detail, lod }
 */
export function wallWithWindows(kit, xa, xb, y0, y1, o = {}) {
  const t = o.thickness ?? 0.4, det = o.detail ?? 1;
  const M = o.matrix || new THREE.Matrix4();
  const wk = o.wall || 'whitewall', bk = o.base || 'brick', fk = o.frame || 'bluestone';
  const yb = y0 + Math.min(0.9, (y1 - y0) * 0.28);
  const wall = kit.mb(wk), base = kit.mb(bk), frame = kit.mb(fk);
  base.push(); base.m.copy(M); base._upd(); box(base, [xa, y0, -t / 2 - 0.02], [xb, yb, t / 2 + 0.02], { aux: [0, 0.3, y0, 0], faces: { bottom: false } }); base.pop();
  const wins = (o.windows || []).filter((w) => w.at - w.size / 2 > xa + 0.1 && w.at + w.size / 2 < xb - 0.1);
  const holes = [];
  const shapes = wins.map((w) => { const s = shijinShape(w.shape || 'round', w.size); return s.map(([x, y]) => [x + w.at, y + w.y]); });
  for (const s of shapes) holes.push(s);
  // 墙身：在 XY 平面挤出（z 为厚度）
  wall.push(); wall.m.copy(M); wall._upd();
  extrudeXY(wall, [[xa, yb], [xb, yb], [xb, y1], [xa, y1]], holes, -t / 2, t / 2, { aux: [0, 0.1, y0, 0], skipEdge: (p, q) => Math.abs(p[1] - yb) < 1e-6 && Math.abs(q[1] - yb) < 1e-6 });
  wall.pop();
  // 窗套（灰塑/青石贴脸）+ 棂格窗心
  frame.push(); frame.m.copy(M); frame._upd();
  for (let i = 0; i < wins.length; i++) {
    const s = shapes[i];
    const outer = offsetShape(s, 0.07);
    extrudeXY(frame, outer, [s], t / 2, t / 2 + 0.035, { aux: [0.1, 0.6, 0, 0], back: false });
    extrudeXY(frame, outer, [s], -t / 2 - 0.035, -t / 2, { aux: [0.1, 0.6, 0, 0], front: false });
  }
  frame.pop();
  if (o.lattice !== null && det > 0.3 && o.lod !== 'far') {
    for (let i = 0; i < wins.length; i++) {
      const w = wins[i];
      const loc = shijinShape(w.shape || 'round', w.size).map(([x, y]) => [x + w.size / 2, y + w.size / 2]);
      const m = M.clone().multiply(new THREE.Matrix4().makeTranslation(w.at - w.size / 2, w.y - w.size / 2, 0));
      placePanel(kit, o.lattice || 'green', m, w.size, w.size, { pattern: w.pattern || 'bujin', cell: w.size / 5, bar: 0.02, depth: 0.03, clip: loc, clipKey: `${w.shape}:${w.size}`, coarse: det < 0.9 });
    }
  }
  return { holes: shapes };
}

export { clamp };
