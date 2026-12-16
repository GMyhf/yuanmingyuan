// 石作：驳岸、汉白玉台基、望柱栏板、台阶码头、桥（平桥、曲桥、单孔石拱桥）、岛面填充。
import * as THREE from 'three';
import { box, lathe } from './geom.js';
import { boxAt } from './roof.js';
import { TIMBER } from './mats.js';

// ------------------------------------------------------------------ 多边形工具
export function signedArea(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]);
  return a / 2;
}
/** 圆角矩形轮廓（中心、半边、圆角半径、每角分段），可加确定性抖动 */
export function roundRect(cx, cz, hx, hz, r, n = 5, jitter = null) {
  const pts = [];
  const cs = [[hx - r, hz - r, 0], [-(hx - r), hz - r, 1], [-(hx - r), -(hz - r), 2], [hx - r, -(hz - r), 3]];
  for (const [ox, oz, q] of cs) {
    for (let i = 0; i <= n; i++) {
      const a = (q + i / n) * Math.PI / 2;
      pts.push([cx + ox + Math.cos(a) * r, cz + oz + Math.sin(a) * r]);
    }
  }
  if (jitter) for (let i = 0; i < pts.length; i++) { const [dx, dz] = jitter(i, pts[i]); pts[i][0] += dx; pts[i][1] += dz; }
  return pts;
}
/** 按最大边长细分折线（闭合） */
export function densify(poly, step, closed = true) {
  const out = [];
  const n = poly.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.ceil(L / step));
    for (let j = 0; j < k; j++) out.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]);
  }
  if (!closed) out.push(poly[n - 1]);
  return out;
}
export function pointInPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
/** 多边形偏移（简单斜接）：d > 0 向外，d < 0 向内 */
export function offsetPoly(poly, d) {
  const s = signedArea(poly) > 0 ? 1 : -1;
  const n = poly.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = poly[(i - 1 + n) % n], c = poly[i], q = poly[(i + 1) % n];
    const n1 = norm2([(c[1] - p[1]) * s, -(c[0] - p[0]) * s]), n2 = norm2([(q[1] - c[1]) * s, -(q[0] - c[0]) * s]);
    // s>0（逆时针，x→右 z→下 的屏幕系里）：右法线朝外的约定在下面 outwardNormal 统一处理
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1];
    const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    const k = 1 / Math.max(0.3, mx * n1[0] + mz * n1[1]);
    out.push([c[0] + mx * d * k, c[1] + mz * d * k]);
  }
  return out;
}
const norm2 = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

/** 段 a→b 的外法线（对于给定多边形朝向） */
function outward(poly, a, b) {
  const s = signedArea(poly) > 0 ? 1 : -1;
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
  // signedArea>0 的多边形（x 右、z 下）沿边前进时，外侧为 (−dz, dx)·(−1)…以中心测试为准
  return [(-dz / L) * -s, (dx / L) * -s];
}

// ------------------------------------------------------------------ 平面填充
/** 多边形水平面（ground 材质，kind = aux.w），可选 aux.z（铺砖角度） */
export function fillPoly(kit, poly, y, kind = 1, ang = 0, mat = 'ground') {
  const mb = kit.b(mat);
  const v2 = poly.map(([x, z]) => new THREE.Vector2(x, z));
  const tris = THREE.ShapeUtils.triangulateShape(v2, []);
  const base = mb.count;
  for (const [x, z] of poly) mb.v(x, y, z, 0, 1, 0, [x, z, ang, kind]);
  for (const [a, b, c] of tris) {
    const A = poly[a], B = poly[b], C = poly[c];
    const cr = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    // 法线朝上：在 x 右 z 下 的平面里，cr < 0 为朝上
    if (cr < 0) mb.t(base + a, base + b, base + c); else mb.t(base + a, base + c, base + b);
  }
}

// ------------------------------------------------------------------ 驳岸
/**
 * 沿闭合岸线砌驳岸：墙身略带收分，顶部压面石。outline 为岸线（墙外皮）。
 * style 0 = 青石条石；1 = 虎皮乱石
 */
export function revetment(kit, outline, yTop, o = {}) {
  const mb = kit.b('revet');
  const yBot = o.yBot ?? -1.6, batter = o.batter ?? 0.12, capH = o.capH ?? 0.28, capOut = 0.08, capW = o.capW ?? 0.55;
  const style = o.style ?? 0;
  const open = !!o.open;
  const pts = densify(outline, o.step ?? 2.5, !open);
  const n = pts.length;
  // 每个顶点的外法线（相邻边平均）；开放折线按 o.center 定外侧
  const nrm = [];
  for (let i = 0; i < n; i++) {
    if (open) {
      const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)];
      let v = norm2([q[1] - p[1], -(q[0] - p[0])]);
      if (v[0] * (pts[i][0] - o.center[0]) + v[1] * (pts[i][1] - o.center[1]) < 0) v = [-v[0], -v[1]];
      nrm.push(v);
      continue;
    }
    const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
    const a = outward(pts, p, c), b = outward(pts, c, q);
    nrm.push(norm2([a[0] + b[0], a[1] + b[1]]));
  }
  // 墙顶微起伏（确定性）
  let s = 0;
  const arc = [0];
  for (let i = 1; i <= n; i++) { const a = pts[i - 1], b = pts[i % n]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); arc.push(s); }
  const yC = yTop - capH;
  for (let i = 0; i < (open ? n - 1 : n); i++) {
    const j = (i + 1) % n;
    const a = pts[i], b = pts[j], na = nrm[i], nb = nrm[j];
    const u0 = arc[i], u1 = arc[i + 1];
    const bot = (p, nn) => [p[0] + nn[0] * batter * (yC - yBot), yBot, p[1] + nn[1] * batter * (yC - yBot)];
    // 墙身
    const A0 = bot(a, na), B0 = bot(b, nb), A1 = [a[0], yC, a[1]], B1 = [b[0], yC, b[1]];
    quadOut(mb, A0, B0, B1, A1, [(na[0] + nb[0]) / 2, 0, (na[1] + nb[1]) / 2], [[u0, yTop - yBot, 0, style], [u1, yTop - yBot, 0, style], [u1, capH, 0, style], [u0, capH, 0, style]]);
    // 压面石：外立面 + 顶面
    const ca0 = [a[0] + na[0] * capOut, yC, a[1] + na[1] * capOut], cb0 = [b[0] + nb[0] * capOut, yC, b[1] + nb[1] * capOut];
    const bevel = Math.min(0.025, capH * 0.25);
    const lipA = [ca0[0], yTop - bevel, ca0[2]], lipB = [cb0[0], yTop - bevel, cb0[2]];
    const ca1 = [ca0[0] - na[0] * bevel, yTop, ca0[2] - na[1] * bevel];
    const cb1 = [cb0[0] - nb[0] * bevel, yTop, cb0[2] - nb[1] * bevel];
    const capUV = (d0, d1) => [[u0, d0, 1, 0], [u1, d0, 1, 0], [u1, d1, 1, 0], [u0, d1, 1, 0]];
    quadOut(mb, ca0, cb0, lipB, lipA, [na[0] + nb[0], 0, na[1] + nb[1]], capUV(capH, bevel));
    quadOut(mb, lipA, lipB, cb1, ca1, [0, 1, 0], capUV(bevel, 0));
    const ia = [a[0] - na[0] * capW, yTop, a[1] - na[1] * capW], ib = [b[0] - nb[0] * capW, yTop, b[1] - nb[1] * capW];
    quadOut(mb, ia, ib, cb1, ca1, [0, 1, 0], [[u0, 0, 1, 0], [u1, 0, 1, 0], [u1, 0, 1, 0], [u0, 0, 1, 0]]);
    // 底边（压面石下沿挑出的窄底）
    quadOut(mb, A1, B1, cb0, ca0, [0, -1, 0], [[u0, capH, 1, 0], [u1, capH, 1, 0], [u1, capH, 1, 0], [u0, capH, 1, 0]]);
  }
  return pts;
}

/** 四边形，法线与 dir 同向，逐顶点 aux */
function quadOut(mb, p0, p1, p2, p3, dir, auxes) {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
  const wx = p3[0] - p0[0], wy = p3[1] - p0[1], wz = p3[2] - p0[2];
  const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
  const ok = nx * dir[0] + ny * dir[1] + nz * dir[2] >= 0;
  const P = ok ? [p0, p1, p2, p3] : [p3, p2, p1, p0];
  const A = ok ? auxes : [auxes[3], auxes[2], auxes[1], auxes[0]];
  let l = Math.hypot(nx, ny, nz) || 1; const s = ok ? 1 : -1;
  const N = [nx / l * s, ny / l * s, nz / l * s];
  const base = mb.count;
  for (let i = 0; i < 4; i++) mb.v(P[i][0], P[i][1], P[i][2], N[0], N[1], N[2], A[i]);
  mb.q(base, base + 1, base + 2, base + 3);
  void l;
}

// ------------------------------------------------------------------ 汉白玉台基（须弥座简化：上枋、束腰、下枋）
/**
 * 多边形台基：外立面汉白玉（三段线脚），顶面方砖铺地 + 阶条石镶边。
 * yBot 可低于水面（临水台基）。paveKind: ground kind（0 方砖）
 */
export function terrace(kit, poly, yTop, yBot, o = {}) {
  const Mb = kit.b('marble');
  const pts = poly;
  const n = pts.length;
  const H = yTop - yBot;
  const xumi = o.xumi ?? H > 1.2;
  // 线脚剖面（相对外皮：out 正为外凸）
  const prof = xumi
    ? [[0.12, 0], [0.12, H - 1.05], [0.0, H - 0.95], [-0.08, H - 0.8], [-0.08, H - 0.45], [0.02, H - 0.36], [0.1, H - 0.3], [0.1, H]]
    : [[0.04, 0], [0.04, H - 0.32], [0.08, H - 0.3], [0.08, H]];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    if (o.skip && o.skip(i)) continue;
    const nn = outward(pts, a, b);
    for (let k = 0; k < prof.length - 1; k++) {
      const [o0, y0] = prof[k], [o1, y1] = prof[k + 1];
      const p0 = [a[0] + nn[0] * o0, yBot + y0, a[1] + nn[1] * o0], p1 = [b[0] + nn[0] * o0, yBot + y0, b[1] + nn[1] * o0];
      const p2 = [b[0] + nn[0] * o1, yBot + y1, b[1] + nn[1] * o1], p3 = [a[0] + nn[0] * o1, yBot + y1, a[1] + nn[1] * o1];
      const dirY = o1 - o0 > 0.01 ? -1 : o1 - o0 < -0.01 ? 1 : 0;
      const ash = y1 - y0 > 0.5 ? 3.04 : 0;
      const aux = [0.1, Math.abs(dirY) * 0.5, 0.4, ash];
      quadOut(Mb, p0, p1, p2, p3, [nn[0], dirY * 0.5, nn[1]], [aux, aux, aux, aux]);
    }
  }
  // 顶面：阶条石边 + 方砖
  const rim = o.rim ?? 0.55;
  const inner = offsetPoly(pts, -rim);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const p0 = [pts[i][0] + outward(pts, pts[i], pts[j])[0] * 0.1, yTop, pts[i][1] + outward(pts, pts[i], pts[j])[1] * 0.1];
    const a = pts[i], b = pts[j], ia = inner[i], ib = inner[j];
    void p0;
    const aux = [0, 0.3, 0, 5.12];
    quadOut(Mb, [a[0], yTop, a[1]], [b[0], yTop, b[1]], [ib[0], yTop, ib[1]], [ia[0], yTop, ia[1]], [0, 1, 0], [aux, aux, aux, aux]);
  }
  if (o.pave !== false) fillPoly(kit, inner, yTop, o.paveKind ?? 0, o.paveAng ?? 0);
  return inner;
}

// ------------------------------------------------------------------ 望柱栏板
/**
 * 沿折线（闭合或开放）布置汉白玉栏杆。yAt(x,z) 可为函数（桥面坡度）。
 * o.wood = true：红色木栏杆（曲桥、楼廊用）
 */
export function balustrade(kit, path, yAt, o = {}) {
  if (o.segments) { for (const p of path) balustrade(kit, p, yAt, { ...o, segments: false }); return; }
  const closed = !!o.closed;
  const wood = !!o.wood;
  const mb = wood ? kit.b('timber') : kit.b('marble');
  const h = o.h ?? (wood ? 0.95 : 1.0), sp = o.spacing ?? (wood ? 1.6 : 1.45);
  const yF = typeof yAt === 'function' ? yAt : () => yAt;
  const n = path.length;
  const segs = closed ? n : n - 1;
  const postAux = wood ? [0, 0, 1, TIMBER.rail] : [0.1, 0.5, 0.3, 0];
  const panAux = wood ? [0, 0, 1, TIMBER.rail] : [0.15, 0.3, 0.2, 0];
  const pw = wood ? 0.12 : 0.2;
  for (let i = 0; i < segs; i++) {
    if (o.skipSeg && o.skipSeg(i)) continue;
    const a = path[i], b = path[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.3) continue;
    const k = Math.max(1, Math.round(L / sp));
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
    const rot = Math.atan2(dx, dz);
    for (let j = 0; j <= k; j++) {
      if (j === k && (closed || i < segs - 1)) break; // 下一段起点会放
      const x = a[0] + dx * L * j / k, z = a[1] + dz * L * j / k;
      const y = yF(x, z);
      mb.push(); mb.translate(x, y, z); mb.rotateY(rot);
      if (wood) boxAt(mb, 0, (h + 0.1) / 2, 0, pw, h + 0.1, pw, postAux);
      else {
        box(mb, [-pw / 2, 0, -pw / 2], [pw / 2, h + 0.1, pw / 2], 0.02, postAux);
        // 柱头（莲瓣/石榴头的简化）
        lathe(mb, [[0.0, h + 0.1], [0.12, h + 0.12], [0.13, h + 0.22], [0.09, h + 0.34], [0.0, h + 0.4]], 8, { masonry: 0 });
      }
      mb.pop();
    }
    // 栏板（相邻望柱之间）
    for (let j = 0; j < k; j++) {
      const x0 = a[0] + dx * L * j / k, z0 = a[1] + dz * L * j / k;
      const x1 = a[0] + dx * L * (j + 1) / k, z1 = a[1] + dz * L * (j + 1) / k;
      const y0 = yF(x0, z0), y1 = yF(x1, z1);
      const ll = L / k - pw;
      const xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, ym = (y0 + y1) / 2;
      const tilt = Math.atan2(y1 - y0, L / k);
      mb.push(); mb.translate(xm, ym, zm); mb.rotateY(rot); mb.rotateX(-tilt);
      if (wood) {
        boxAt(mb, 0, h - 0.05, 0, 0.08, 0.08, ll + pw, panAux); // 扶手 (沿局部 z)
        boxAt(mb, 0, 0.1, 0, 0.08, 0.08, ll, panAux);
        const m = Math.max(2, Math.round(ll / 0.22));
        for (let q = 1; q < m; q++) boxAt(mb, 0, h * 0.5, -ll / 2 + (q / m) * ll, 0.04, h * 0.8, 0.04, panAux);
      } else {
        boxAt(mb, 0, 0.06, 0, 0.26, 0.12, ll, panAux); // 地栿
        boxAt(mb, 0, 0.12 + h * 0.24, 0, 0.1, h * 0.48, ll, panAux); // 下段栏板（华板）
        boxAt(mb, 0, h * 0.86, 0, 0.13, 0.11, ll, panAux); // 寻杖扶手
        for (const f of [-0.3, 0, 0.3]) boxAt(mb, 0, h * 0.72, f * ll, 0.08, h * 0.22, 0.12, panAux); // 荷叶净瓶
      }
      mb.pop();
    }
  }
}

// ------------------------------------------------------------------ 台阶（任意朝向）
/** 从 (x,z) 处、朝 heading 方向（局部 +z）下行的踏跺；yTop → yBot */
export function stairs(kit, x, z, rotY, w, yTop, yBot, o = {}) {
  const Mb = kit.b('marble');
  const h = yTop - yBot;
  const n = Math.max(1, Math.round(h / (o.rise ?? 0.16)));
  const r = h / n, tread = o.tread ?? 0.34;
  Mb.push(); Mb.translate(x, 0, z); Mb.rotateY(rotY);
  for (let i = 0; i < n; i++) {
    const yy = yTop - (i + 1) * r;
    box(Mb, [-w / 2, yBot - 0.4, i * tread], [w / 2, yy + r, (i + 1) * tread], 0.012, [0.1, 0.6, 0.15, 0]);
  }
  if (o.cheeks !== false) {
    const L = n * tread;
    for (const sx of [-1, 1]) {
      const x0 = sx * (w / 2 + 0.25);
      // 垂带：斜置条石（侧面三角形 + 顶面斜条）
      Mb.quadP([x0 - 0.25, yTop + 0.03, 0], [x0 - 0.25, yBot + 0.03, L], [x0 + 0.25, yBot + 0.03, L], [x0 + 0.25, yTop + 0.03, 0], [0, 0.4, 0.2, 0]);
      for (const ex of [-0.25, 0.25]) {
        const xx = x0 + ex;
        const tri = [[xx, yTop + 0.03, 0], [xx, yBot - 0.4, L], [xx, yBot - 0.4, 0]];
        if (ex > 0) Mb.triP(tri[0], tri[1], tri[2], [0.2, 0.2, 0.2, 0]); else Mb.triP(tri[0], tri[2], tri[1], [0.2, 0.2, 0.2, 0]);
        const tri2 = [[xx, yTop + 0.03, 0], [xx, yBot + 0.03, L], [xx, yBot - 0.4, L]];
        if (ex > 0) Mb.triP(tri2[0], tri2[1], tri2[2], [0.2, 0.2, 0.2, 0]); else Mb.triP(tri2[0], tri2[2], tri2[1], [0.2, 0.2, 0.2, 0]);
      }
      // 垂带端头竖面
      Mb.quadP([x0 - 0.25, yBot - 0.4, L], [x0 + 0.25, yBot - 0.4, L], [x0 + 0.25, yBot + 0.03, L], [x0 - 0.25, yBot + 0.03, L], [0, 0.3, 0, 0]);
    }
  }
  Mb.pop();
  return n * tread;
}

// ------------------------------------------------------------------ 垂带栏杆踏跺、栏杆留口
/** 踏跺 + 两侧垂带上的汉白玉垂带栏杆（ref5 水中亭各向踏跺）。第 4 轮：望柱竖直、栏板为平行四边形华板，下端抱鼓石 */
export function railStairs(kit, x, z, rotY, w, yTop, yBot) {
  const L2 = stairs(kit, x, z, rotY, w, yTop, Math.max(yBot, -0.05), { cheeks: true });
  const fx = Math.sin(rotY), fz = Math.cos(rotY), sx = Math.cos(rotY), sz = -Math.sin(rotY);
  const yb = Math.max(yBot, 0.05) + 0.03;
  for (const s of [-1, 1]) {
    const o = s * (w / 2 + 0.25);
    const a = [x + sx * o, z + sz * o], b = [a[0] + fx * L2, a[1] + fz * L2];
    slopeRail(kit, a, b, yTop + 0.03, yb, { h: 0.85, spacing: 1.2 });
  }
  return L2;
}

/**
 * 斜栏杆（垂带栏杆）：a→b 水平投影，栏杆底线自 ya 线性降到 yb。望柱竖直，地栿、华板、寻杖扶手都是
 * 平行四边形棱柱（竖直端面、上下沿随坡），低端加抱鼓石。o.h 栏高、o.spacing 望柱水平间距。
 */
export function slopeRail(kit, a, b, ya, yb, o = {}) {
  const mb = kit.b('marble');
  const h = o.h ?? 0.85, sp = o.spacing ?? 1.2;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 0.3) return;
  const rot = Math.atan2(b[0] - a[0], b[1] - a[1]);
  const k = Math.max(1, Math.round(L / sp));
  const yAt = (s) => ya + (yb - ya) * (s / L);
  const postAux = [0.1, 0.5, 0.3, 0], panAux = [0.15, 0.3, 0.2, 0];
  const pw = 0.18;
  mb.push(); mb.translate(a[0], 0, a[1]); mb.rotateY(rot);
  // 望柱（最低一根由抱鼓石代替）
  for (let j = 0; j < k; j++) {
    const s = (L * j) / k, y = yAt(s);
    mb.push(); mb.translate(0, y, s);
    box(mb, [-pw / 2, 0, -pw / 2], [pw / 2, h + 0.12, pw / 2], 0.02, postAux);
    lathe(mb, [[0.0, h + 0.12], [0.11, h + 0.14], [0.12, h + 0.24], [0.08, h + 0.35], [0.0, h + 0.41]], 8, { masonry: 0 });
    mb.pop();
  }
  // 栏板：每跨一组平行四边形棱柱
  for (let j = 0; j < k; j++) {
    const s0 = (L * j) / k + pw / 2, s1 = (L * (j + 1)) / k - (j === k - 1 ? 0.05 : pw / 2);
    const y0 = yAt(s0), y1 = yAt(s1);
    shearBox(mb, s0, s1, y0, y1, 0, 0.12, 0.24, panAux);                 // 地栿
    shearBox(mb, s0, s1, y0, y1, 0.12, 0.12 + h * 0.46, 0.09, panAux);    // 华板
    shearBox(mb, s0 + 0.04, s1 - 0.04, y0, y1, 0.17, 0.12 + h * 0.41, 0.115, [0.15, 0.45, 0.2, 0]); // 华板盒子心（略凸）
    shearBox(mb, s0, s1, y0, y1, h * 0.8, h * 0.91, 0.12, panAux);         // 寻杖扶手
    // 荷叶净瓶（竖直短柱，随坡就位）
    for (const f of [0.25, 0.5, 0.75]) {
      const sm = s0 + (s1 - s0) * f, ym = yAt(sm);
      boxAt(mb, 0, ym + (0.12 + h * 0.46 + h * 0.8) / 2, sm, 0.08, h * 0.8 - 0.12 - h * 0.46, 0.1, panAux);
    }
  }
  // 抱鼓石：栏杆下端的半圆鼓形石（鼓轴横向）
  {
    const y = yAt(L), R = 0.36;
    mb.push(); mb.translate(0, y, L - 0.3);
    shearBox(mb, -0.3, 0.32, 0, 0, 0, 0.18, 0.26, panAux);
    mb.translate(0, 0.18 + R * 0.92, 0); mb.rotateZ(Math.PI / 2);
    lathe(mb, [[0, -0.1], [R * 0.9, -0.1], [R, -0.06], [R, 0.06], [R * 0.9, 0.1], [0, 0.1]], 12, { masonry: 0 });
    mb.pop();
  }
  mb.pop();
}

/** 平行四边形棱柱：局部 z ∈ [s0, s1]（沿栏杆），底线 y 从 y0 线性到 y1，自底线起 [hb, ht]，横向厚 t */
function shearBox(mb, s0, s1, y0, y1, hb, ht, t, aux) {
  const x0 = -t / 2, x1 = t / 2;
  const P = (x, s, top) => [x, (s === s0 ? y0 : y1) + (top ? ht : hb), s];
  const A = P(x0, s0, 0), B = P(x0, s1, 0), C = P(x0, s1, 1), D = P(x0, s0, 1);
  const E = P(x1, s0, 0), F = P(x1, s1, 0), G = P(x1, s1, 1), H = P(x1, s0, 1);
  const sl = (y1 - y0) / Math.max(1e-6, s1 - s0);
  quadOut(mb, A, B, C, D, [-1, 0, 0], [aux, aux, aux, aux]);
  quadOut(mb, E, F, G, H, [1, 0, 0], [aux, aux, aux, aux]);
  quadOut(mb, D, C, G, H, [0, 1, -sl], [aux, aux, aux, aux]);
  quadOut(mb, A, B, F, E, [0, -1, sl], [aux, aux, aux, aux]);
  quadOut(mb, A, D, H, E, [0, 0, -1], [aux, aux, aux, aux]);
  quadOut(mb, B, C, G, F, [0, 0, 1], [aux, aux, aux, aux]);
}

/** 在折线上按若干 [点, 半宽] 断开，返回多段折线（用于栏杆留口） */
export function splitAt(path, gaps) {
  // 先把折线按 0.5 m 采样，再删去落在缺口内的点
  const pts = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
    for (let k = 0; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, i]);
  }
  pts.push([...path[path.length - 1], path.length - 2]);
  const out = [];
  let cur = [];
  for (const p of pts) {
    const inGap = gaps.some(([c, hw]) => Math.hypot(p[0] - c[0], p[1] - c[1]) < hw);
    if (inGap) { if (cur.length > 1) out.push(cur); cur = []; continue; }
    // 只保留原折点与段端点，减少望柱数量：同段内只记首尾
    if (cur.length >= 2 && cur[cur.length - 1][2] === p[2] && cur[cur.length - 2][2] === p[2]) cur[cur.length - 1] = p; else cur.push(p);
  }
  if (cur.length > 1) out.push(cur);
  return out.map((c) => c.map(([x, z]) => [x, z]));
}
// ------------------------------------------------------------------ 桥
/** 平桥（石板桥面 + 石墩 + 栏杆）：a→b，宽 w，桥面高 y */
export function flatBridge(kit, a, b, y, w, o = {}) {
  const Mb = kit.b('marble');
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const rot = Math.atan2(b[0] - a[0], b[1] - a[1]);
  const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
  Mb.push(); Mb.translate(cx, 0, cz); Mb.rotateY(rot);
  box(Mb, [-w / 2, y - 0.45, -L / 2], [w / 2, y, L / 2], 0.03, [0.1, 0.4, 0.3, 5.1]);
  const np = Math.max(1, Math.round(L / (o.span ?? 4.5)));
  for (let i = 1; i < np; i++) {
    const z = -L / 2 + (i / np) * L;
    box(Mb, [-w / 2 + 0.1, -1.8, z - 0.35], [w / 2 - 0.1, y - 0.45, z + 0.35], 0.03, [0.3, 0.3, 0.3, 3.04]);
  }
  Mb.pop();
  if (o.rail !== false) {
    const dx = Math.sin(rot), dz = Math.cos(rot);
    const px = dz * (w / 2 - 0.12), pz = -dx * (w / 2 - 0.12);
    for (const s of [-1, 1]) balustrade(kit, [[a[0] + s * px, a[1] + s * pz], [b[0] + s * px, b[1] + s * pz]], y, { wood: o.wood, h: o.railH });
  }
}

/** 单孔石拱桥：桥面为抛物线拱背，下有半圆券洞。a→b 为两岸桥头，y0 两端桥面高，rise 拱背矢高 */
export function archBridge(kit, a, b, y0, w, rise, o = {}) {
  const Mb = kit.b('marble');
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const rot = Math.atan2(b[0] - a[0], b[1] - a[1]);
  const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
  const span = o.span ?? L * 0.42;      // 券洞跨度
  const rA = span / 2;
  const yS = o.springY ?? -0.2;         // 起拱线
  const deck = (z) => y0 + rise * (1 - Math.pow((2 * z) / L, 2));
  const N = 28;
  Mb.push(); Mb.translate(cx, 0, cz); Mb.rotateY(rot);
  // 两侧拱肩（带券洞的竖直面）：轮廓 = 桥面曲线 + 底线，洞 = 半圆
  for (const sx of [-1, 1]) {
    const x = sx * w / 2;
    const shape = [];
    for (let i = 0; i <= N; i++) { const z = -L / 2 + (i / N) * L; shape.push(new THREE.Vector2(z, deck(z) - 0.25)); }
    shape.push(new THREE.Vector2(L / 2, -1.6)); shape.push(new THREE.Vector2(-L / 2, -1.6));
    const hole = [];
    for (let i = 0; i <= 16; i++) { const t = Math.PI * (i / 16); hole.push(new THREE.Vector2(Math.cos(t) * rA, yS + Math.sin(t) * rA)); }
    hole.push(new THREE.Vector2(-rA, -1.6 + 0.01)); hole.push(new THREE.Vector2(rA, -1.6 + 0.01));
    // 洞贴底：把外轮廓在洞处断开更简单的做法是把洞做成封闭多边形（底部略高于外框底）
    const tris = THREE.ShapeUtils.triangulateShape(shape, [hole.map((p) => new THREE.Vector2(p.x, Math.max(p.y, -1.55)))]);
    const all = shape.concat(hole);
    const base = Mb.count;
    for (const p of all) Mb.v(x, p.y, p.x, sx, 0, 0, [0.1, 0.2, 0.5, 3.035]);
    for (const [i, j, k] of tris) {
      const A = all[i], B = all[j], C = all[k];
      const cr = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
      // 局部坐标：面内 (z, y)，法线 +x 时需要 (z,y) 顺时针
      if ((cr > 0) === (sx < 0)) Mb.t(base + i, base + j, base + k); else Mb.t(base + i, base + k, base + j);
    }
  }
  // 券洞内表面（半圆筒）
  for (let i = 0; i < 16; i++) {
    const t0 = Math.PI * (i / 16), t1 = Math.PI * ((i + 1) / 16);
    const p0 = [Math.cos(t0) * rA, yS + Math.sin(t0) * rA], p1 = [Math.cos(t1) * rA, yS + Math.sin(t1) * rA];
    quadOut(Mb, [-w / 2, p0[1], p0[0]], [w / 2, p0[1], p0[0]], [w / 2, p1[1], p1[0]], [-w / 2, p1[1], p1[0]], [0, -Math.sin((t0 + t1) / 2), -Math.cos((t0 + t1) / 2)], Array(4).fill([0.5, 0, 0.2, 3.035]));
  }
  // 券脸石（拱圈外缘一圈凸起）
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const t0 = Math.PI * (i / 16), t1 = Math.PI * ((i + 1) / 16);
      const ri = rA, ro = rA + 0.55;
      const P = (r, t) => [sx * (w / 2 + 0.04), yS + Math.sin(t) * r, Math.cos(t) * r];
      quadOut(Mb, P(ri, t0), P(ro, t0), P(ro, t1), P(ri, t1), [sx, 0, 0], Array(4).fill([0.1, 0.6, 0.3, 0]));
    }
  }
  // 桥面（台阶状的坡道：分段斜面）
  for (let i = 0; i < N; i++) {
    const z0 = -L / 2 + (i / N) * L, z1 = -L / 2 + ((i + 1) / N) * L;
    const auxT = [0, 0.2, 0, 5.06];
    quadOut(Mb, [-w / 2, deck(z0), z0], [w / 2, deck(z0), z0], [w / 2, deck(z1), z1], [-w / 2, deck(z1), z1], [0, 1, 0], [auxT, auxT, auxT, auxT]);
    // 桥面侧沿（盖住拱肩顶）
    for (const sx of [-1, 1]) quadOut(Mb, [sx * w / 2, deck(z0) - 0.3, z0], [sx * w / 2, deck(z1) - 0.3, z1], [sx * w / 2, deck(z1), z1], [sx * w / 2, deck(z0), z0], [sx, 0, 0], Array(4).fill([0, 0.6, 0.3, 0]));
  }
  Mb.pop();
  // 栏杆
  const dx = Math.sin(rot), dz = Math.cos(rot);
  for (const s of [-1, 1]) {
    const path = [];
    const px = dz * (w / 2 - 0.15) * s, pz = -dx * (w / 2 - 0.15) * s;
    const m = 8;
    for (let i = 0; i <= m; i++) { const t = i / m; path.push([a[0] + (b[0] - a[0]) * t + px, a[1] + (b[1] - a[1]) * t + pz]); }
    balustrade(kit, path, (x, z) => {
      const along = (x - cx) * dx + (z - cz) * dz;
      return deck(along);
    }, { h: 0.9, spacing: 1.5 });
  }
  return { deck, L, rot };
}

/** 曲桥：多段折线平桥（低桥面、红木栏杆或石栏），pts 为折点 */
export function zigzagBridge(kit, pts, y, w, o = {}) {
  for (let i = 0; i < pts.length - 1; i++) flatBridge(kit, pts[i], pts[i + 1], y, w, { ...o, rail: false });
  // 栏杆按整条折线连续布置（左右各一）
  for (const s of [-1, 1]) {
    const path = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[Math.max(0, i - 1)], c = pts[i], q = pts[Math.min(pts.length - 1, i + 1)];
      const d1 = norm2([c[0] - p[0] || q[0] - c[0], c[1] - p[1] || q[1] - c[1]]), d2 = norm2([q[0] - c[0] || c[0] - p[0], q[1] - c[1] || c[1] - p[1]]);
      let mx = d1[1] + d2[1], mz = -(d1[0] + d2[0]);
      const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
      const k = 1 / Math.max(0.4, Math.abs(mx * d1[1] - mz * d1[0]));
      path.push([c[0] + s * mx * (w / 2 - 0.1) * k, c[1] + s * mz * (w / 2 - 0.1) * k]);
    }
    balustrade(kit, path, y, { wood: o.wood, h: o.railH });
  }
}
