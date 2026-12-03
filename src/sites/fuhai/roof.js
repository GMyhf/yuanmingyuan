// 中式屋顶（福海临时实现，arch-cn 就绪后由其屋顶替代；保留作远景 LOD）。
// 庑殿 wudian、歇山 xieshan、卷棚歇山 juanpeng、攒尖 cuanjian（n 边）、腰檐/重檐下檐 skirt。
// 屋面 = 若干"坡"的放样曲面：每坡由檐口两角与两条侧边（戗脊/垂脊线）定义，
// 竖向按举架做下凹曲线；翼角起翘（lift）与冲出（flare）按到檐角的距离衰减，相邻两坡共边严格一致。
// 局部坐标：+z 为正立面，y 向上，原点在建筑中心地面。
import { surface, lerp, clamp, lathe } from './geom.js';
import { TIMBER } from './mats.js';

const TAU = Math.PI * 2;

/** 举架曲线：t∈[0,1] 檐口→脊，返回 0..1。卷棚在顶部圆滑过渡（斜率为 0） */
function profile(t, round) {
  const h = Math.pow(t, 1.45);
  if (!round || t < 0.78) return h;
  const t0 = 0.78, h0 = Math.pow(t0, 1.45), m0 = 1.45 * Math.pow(t0, 0.45) * (1 - t0);
  const s = (t - t0) / (1 - t0);
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * h0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * 1;
}

/**
 * @param {object} kit  Kit（glazed / timber / gold）
 * @param {object} o
 *   kind: 'wudian'|'xieshan'|'juanpeng'|'cuanjian'|'skirt'
 *   ex, ez: 檐口半宽/半深（含出檐）；cuanjian 用 R（檐角半径）、sides
 *   yE: 檐口高度；yR: 脊高（skirt 为上沿高度）；top: skirt 上沿半宽 [tx, tz]
 *   tile, trim: 瓦色 / 剪边色 id；lift: 翼角起翘 (m)；flare: 冲出 (m)；th: 檐口厚
 *   seg: 细分倍率（随质量）
 */
export function roof(kit, o) {
  const G = kit.b('glazed'), T = kit.b('timber');
  const kind = o.kind;
  const round = kind === 'juanpeng';
  const t0 = o.t0 ?? 0.42;
  const lift = o.lift ?? 0.6, flare = o.flare ?? 0.35, th = o.th ?? 0.32;
  const seg = o.seg ?? 1;
  const tileW = (o.tile ?? 0) + 8 * (o.trim ?? o.tile ?? 0);
  const yE = o.yE, yR = o.yR;

  // ---- 角点与坡定义
  let corners = [], slopes = [], bis = [];
  if (kind === 'cuanjian') {
    const n = o.sides ?? 4, R = o.R;
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * TAU + (o.rot ?? 0);
      corners.push([Math.sin(a) * R, Math.cos(a) * R]); bis.push([Math.sin(a), Math.cos(a)]);
    }
    for (let i = 0; i < n; i++) {
      const A = corners[i], B = corners[(i + 1) % n];
      slopes.push({ c0: i, c1: (i + 1) % n, L0: (t) => [A[0] * (1 - t), A[1] * (1 - t)], L1: (t) => [B[0] * (1 - t), B[1] * (1 - t)], tMax: 0.97, ridge1: true });
    }
  } else {
    const ex = o.ex, ez = o.ez;
    corners = [[-ex, ez], [ex, ez], [ex, -ez], [-ex, -ez]];
    const s2 = Math.SQRT1_2;
    bis = [[-s2, s2], [s2, s2], [s2, -s2], [-s2, -s2]];
    const C = corners;
    if (kind === 'skirt') {
      const [tx, tz] = o.top;
      const Tp = [[-tx, tz], [tx, tz], [tx, -tz], [-tx, -tz]];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4, A = C[i], B = C[j], TA = Tp[i], TB = Tp[j];
        slopes.push({ c0: i, c1: j, L0: (t) => [lerp(A[0], TA[0], t), lerp(A[1], TA[1], t)], L1: (t) => [lerp(B[0], TB[0], t), lerp(B[1], TB[1], t)], tMax: 1, ridge1: true });
      }
    } else if (kind === 'wudian') {
      const rx = Math.max(0.4, ex - ez * 0.95);
      const Rr = [[-rx, 0], [rx, 0], [rx, 0], [-rx, 0]];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4, A = C[i], B = C[j], RA = Rr[i], RB = Rr[j];
        slopes.push({ c0: i, c1: j, L0: (t) => [lerp(A[0], RA[0], t), lerp(A[1], RA[1], t)], L1: (t) => [lerp(B[0], RB[0], t), lerp(B[1], RB[1], t)], tMax: i % 2 ? 0.985 : 1, ridge1: true });
      }
      o._ridge = [[-rx, 0], [rx, 0]];
    } else {
      // 歇山 / 卷棚歇山：前后坡侧边先沿 45° 戗脊到 t0（山花脚），再竖直到脊端
      const xt = Math.max(0.6, ex - ez * t0);
      const zt = ez * (1 - t0);
      const lat = (sx, sz) => (t) => (t < t0 ? [lerp(sx * ex, sx * xt, t / t0), sz * ez * (1 - t)] : [sx * xt, sz * ez * (1 - t)]);
      const FL = lat(-1, 1), FR = lat(1, 1), BR = lat(1, -1), BL = lat(-1, -1);
      slopes.push({ c0: 0, c1: 1, L0: FL, L1: FR, tMax: round ? 0.999 : 1, ridge0: true, ridge1: true });
      slopes.push({ c0: 2, c1: 3, L0: BR, L1: BL, tMax: round ? 0.999 : 1, ridge0: true, ridge1: true });
      // 两山下段（t ≤ t0）
      slopes.push({ c0: 1, c1: 2, L0: (t) => FR(t), L1: (t) => BR(t), tMax: t0, side: true });
      slopes.push({ c0: 3, c1: 0, L0: (t) => BL(t), L1: (t) => FL(t), tMax: t0, side: true });
      o._ridge = round ? null : [[-xt, 0], [xt, 0]];
      o._gable = { xt, zt, FR, BR, FL, BL };
    }
  }
  // 檐长（用于起翘衰减长度，取最短檐的一半以内，保证相邻坡共边一致）
  let minEave = Infinity;
  for (const s of slopes) {
    const a = s.L0(0), b = s.L1(0);
    s.len = Math.hypot(b[0] - a[0], b[1] - a[1]); minEave = Math.min(minEave, s.len);
    s.dir = [(b[0] - a[0]) / s.len, (b[1] - a[1]) / s.len];
  }
  const Ld = Math.min(o.liftLen ?? 4.5, minEave * 0.5);
  const yAt = (t) => yE + (yR - yE) * profile(t, round);
  const liftF = (d, t) => { const w = Math.max(0, 1 - d / Ld); return w * w; };
  const slopeLen = Math.hypot((o.ez ?? o.R ?? 4), yR - yE);

  /** 坡面上一点（局部坐标）。dy 为整体下移（檐下底面） */
  const point = (sl, s, t, out, dy = 0) => {
    const a = sl.L0(t), b = sl.L1(t);
    let x = lerp(a[0], b[0], s), z = lerp(a[1], b[1], s);
    const d0 = s * sl.len, d1 = (1 - s) * sl.len;
    const w0 = liftF(d0, t), w1 = liftF(d1, t);
    const fall = Math.pow(1 - t, 2.2);
    const up = (w0 + w1) * lift * fall;
    const fo = flare * fall;
    x += (bis[sl.c0][0] * w0 + bis[sl.c1][0] * w1) * fo;
    z += (bis[sl.c0][1] * w0 + bis[sl.c1][1] * w1) * fo;
    out[0] = x; out[1] = yAt(t) + up - dy; out[2] = z;
    return out;
  };

  const nu = Math.max(4, Math.round(seg * 3 + minEave * 0.9 * seg));
  const nv = Math.max(5, Math.round(seg * 9));
  const P = [0, 0, 0];
  for (const sl of slopes) {
    // 朝外判定：檐口中点处法线应与 (外向 + 上) 同向
    const outDir = [sl.dir[1], -sl.dir[0]]; // 右法线（逆时针绕行时朝外）
    const vs = [];
    for (let j = 0; j <= nv; j++) vs.push(Math.pow(j / nv, 1.15));
    const f = (s, v, out) => point(sl, s, v * sl.tMax, out);
    // 计算一个样本法线确定翻转
    const a = point(sl, 0.5, 0.1, [0, 0, 0]), b = point(sl, 0.52, 0.1, [0, 0, 0]), c = point(sl, 0.5, 0.12, [0, 0, 0]);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    const ny = uz * wx - ux * wz;
    const flip = ny < 0;
    void outDir;
    const auxF = (s, v) => {
      const t = v * sl.tMax;
      point(sl, s, t, P);
      const u = P[0] * sl.dir[0] + P[2] * sl.dir[1];
      const la = sl.L0(t), lb = sl.L1(t);
      const W = Math.hypot(lb[0] - la[0], lb[1] - la[1]);
      let edge = Math.min(s, 1 - s) * W;
      if (sl.side) edge = Math.min(edge, (sl.tMax - t) * slopeLen + 0.6); // 山面上缘（博缝下）不算剪边
      return [u, t * slopeLen, edge, tileW];
    };
    surface(G, f, nu, nv, { flip, vs, aux: auxF });
    // 檐下：椽望（底面）
    const vsS = [0, 0.08, 0.18, 0.3];
    surface(T, (s, v, out) => point(sl, s, v * sl.tMax, out, th), nu, 3, { flip: !flip, vs: vsS, aux: (s) => [s * sl.len, 0, sl.len, TIMBER.rafter] });
    // 檐口连檐（竖直窄带）
    const pts = [];
    for (let i = 0; i <= nu; i++) pts.push(point(sl, i / nu, 0, [0, 0, 0]));
    for (let i = 0; i < nu; i++) {
      const p0 = pts[i], p1 = pts[i + 1];
      const q = [[p0[0], p0[1] - th, p0[2]], [p1[0], p1[1] - th, p1[2]], [p1[0], p1[1] + 0.02, p1[2]], [p0[0], p0[1] + 0.02, p0[2]]];
      // quadP 法线 = 沿檐方向 × 上 = (-uz, 0, ux)；应朝外（远离中心）
      const nx = -(p1[2] - p0[2]), nz = p1[0] - p0[0];
      const mid = [(p0[0] + p1[0]) / 2, (p0[2] + p1[2]) / 2];
      const A = [i / nu * sl.len, 0, sl.len, TIMBER.frame];
      if (nx * mid[0] + nz * mid[1] > 0) T.quadP(q[0], q[1], q[2], q[3], A); else T.quadP(q[1], q[0], q[3], q[2], A);
    }
    // 戗脊 / 垂脊（沿侧边 L1，全长）
    if (sl.ridge1) ridgeAlong(G, (t, out) => point(sl, 1, t, out), sl.tMax, o.ridgeW ?? 0.28, o.ridgeH ?? 0.32, (o.trim ?? o.tile ?? 0) + 64, nv * 2);
    if (sl.ridge0 && kind !== 'cuanjian') ridgeAlong(G, (t, out) => point(sl, 0, t, out), sl.tMax, o.ridgeW ?? 0.28, o.ridgeH ?? 0.32, (o.trim ?? o.tile ?? 0) + 64, nv * 2);
    // 翼角套兽 + 仙人走兽（少量小块）
    if (sl.ridge1 && (o.beasts ?? 0) > 0) {
      for (let k = 0; k < o.beasts; k++) {
        const t = 0.05 + k * 0.045;
        point(sl, 1, t, P);
        G.push(); G.translate(P[0], P[1] + (o.ridgeH ?? 0.32), P[2]);
        boxAt(G, 0, 0.12, 0, 0.16, 0.24, 0.16, [0, 0, 0, (o.trim ?? o.tile ?? 0) + 64]);
        G.pop();
      }
    }
  }
  // 正脊 + 吻兽
  if (o._ridge) {
    const [[x0], [x1]] = o._ridge;
    const h = o.mainRidgeH ?? Math.max(0.45, 0.07 * (o.ez ?? 4) + 0.2);
    const w = (o.ridgeW ?? 0.28) * 1.4;
    const id = (o.trim ?? o.tile ?? 0) + 64;
    boxAt(G, 0, yR + h * 0.5 - 0.05, 0, x1 - x0, h, w, [0, 0, 0, id]);
    for (const sx of [-1, 1]) {
      // 正吻：高起、向内卷的块
      G.push(); G.translate(sx * (x1 - 0.1), yR + h, 0);
      boxAt(G, 0, h * 0.7, 0, 0.35, h * 1.8, w * 1.1, [0, 0, 0, id]);
      boxAt(G, -sx * 0.28, h * 1.35, 0, 0.45, 0.28, w * 0.9, [0, 0, 0, id]);
      G.pop();
    }
  }
  // 卷棚顶：无正脊；歇山山花与博缝
  if (o._gable) {
    const { xt, FR, BR } = o._gable;
    const W = kit.b('timber');
    for (const sx of [-1, 1]) {
      const n = 10, pts = [];
      for (let i = 0; i <= n; i++) {
        const t = lerp(t0, kind === 'juanpeng' ? 0.999 : 1, i / n);
        const p = point(slopes[0], sx > 0 ? 1 : 0, t, [0, 0, 0]);
        pts.push([sx * (xt - 0.18), p[1] - 0.05, p[2]]);
      }
      for (let i = n; i >= 0; i--) {
        const t = lerp(t0, kind === 'juanpeng' ? 0.999 : 1, i / n);
        const p = point(slopes[1], sx > 0 ? 0 : 1, t, [0, 0, 0]);
        pts.push([sx * (xt - 0.18), p[1] - 0.05, p[2]]);
      }
      const y0 = pts[0][1];
      const c = [sx * (xt - 0.18), y0 - 0.1, 0];
      for (let i = 0; i < pts.length - 1; i++) {
        const A = pts[i], B = pts[i + 1];
        const aux = [0, 0, 0, TIMBER.board];
        if (sx > 0) W.triP(c, B, A, aux); else W.triP(c, A, B, aux);
        // 博缝板：沿山花上缘一条红板金边
        const d = 0.32;
        const qa = [sx * (xt - 0.1), A[1] + 0.12, A[2]], qb = [sx * (xt - 0.1), B[1] + 0.12, B[2]];
        const qc = [qb[0], qb[1] - d, qb[2]], qd = [qa[0], qa[1] - d, qa[2]];
        const ab = [Math.abs(A[2]), 0.1, 1, TIMBER.board];
        W.quadP(qd, qc, qb, qa, ab); W.quadP(qc, qd, qa, qb, ab);
      }
      void FR; void BR;
    }
  }
  // 攒尖宝顶
  if (kind === 'cuanjian') {
    const yTop = yAt(0.97);
    const Gd = kit.b('gold');
    const s = o.finial ?? 0.6;
    Gd.push(); Gd.translate(0, yTop - 0.15, 0);
    lathe(Gd, [[0.0, 0], [0.42 * s, 0], [0.5 * s, 0.25 * s], [0.3 * s, 0.45 * s], [0.42 * s, 0.75 * s], [0.5 * s, 1.0 * s], [0.38 * s, 1.35 * s], [0.12 * s, 1.6 * s], [0.18 * s, 1.75 * s], [0.0, 2.1 * s]], 12, {});
    Gd.pop();
  }
}

/** 沿一条 3D 曲线做方截面脊（底边贴屋面） */
export function ridgeAlong(mb, curve, tMax, w, h, id, n) {
  const pts = [];
  const p = [0, 0, 0];
  for (let i = 0; i <= n; i++) { curve(tMax * i / n, p); pts.push([p[0], p[1] - 0.04, p[2]]); }
  const aux = [0, 0, 0, id];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[i + 1];
    let tx = b[0] - a[0], tz = b[2] - a[2];
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const sx = -tz * w / 2, sz = tx * w / 2;
    const A0 = [a[0] - sx, a[1], a[2] - sz], A1 = [a[0] + sx, a[1], a[2] + sz];
    const B0 = [b[0] - sx, b[1], b[2] - sz], B1 = [b[0] + sx, b[1], b[2] + sz];
    const A2 = [A1[0], a[1] + h, A1[2]], A3 = [A0[0], a[1] + h, A0[2]];
    const B2 = [B1[0], b[1] + h, B1[2]], B3 = [B0[0], b[1] + h, B0[2]];
    mb.quadP(A3, A2, B2, B3, aux); // 顶
    mb.quadP(A1, B1, B2, A2, aux); // 一侧
    mb.quadP(B0, A0, A3, B3, aux); // 另一侧
  }
}

/** 中心 + 尺寸的轴对齐盒（不倒角，写 aux） */
export function boxAt(mb, cx, cy, cz, sx, sy, sz, aux) {
  const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
  mb.quadP([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], aux);
  mb.quadP([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], aux);
  mb.quadP([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], aux);
  mb.quadP([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], aux);
  mb.quadP([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], aux);
  mb.quadP([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], aux);
}
export { clamp };
