// 中式木构库：屋顶生成器——全库的核心。
// 支持：庑殿 wudian、歇山 xieshan、硬山 yingshan、悬山 xuanshan、攒尖 cuanjian（N 边形）、盝顶 luding，
// 以及卷棚（juanpeng：无正脊，前后坡以罗锅弧面相接）；重檐的下檐用 skirt（只做到围脊为止的一圈坡）。
//
// 几何思路：屋面由若干"坡"组成，每个坡有局部坐标（u 沿檐口方向，d = 距本坡檐口的水平距离），
//   y = yEave + prof(d)，prof 是举架曲线（坡度从檐口 k0 渐增到脊部 k1，下凹）；
//   角部：在戗脊附近按 g = f(距戗脊的檐向距离) · h(d) 抬高（起翘 lift）并沿角平分线外推（冲出 out），
//   相邻两坡在戗脊上用同一公式，所以严丝合缝。瓦垄（筒瓦）沿坡向，按 u 等距排布，在戗脊处截止。
// 部件材质键：tile（瓦/脊）、red（望板）、painted（椽头、博风、山花）。
import * as THREE from 'three';
import { atlasRect } from '../materials/painted.js';
import { beastMesh, wenMesh, taoshouMesh, BEAST_ORDER, pillow } from './beasts.js';
import { sweep, extrudeXY, lathe, clamp, lerp, norm, cross, sub, add, mul, hexa, polygon, quadAway } from './geom.js';

const PI = Math.PI;
// 滴水轮廓（局部 x ∈ [-1,1] 横向，y ∈ [0,1] 自上而下）：右上 → 如意头尖 → 左上，闭合回右上
const DISHUI = (() => {
  const R = [[1, 0], [1, 0.32], [0.9, 0.52], [0.74, 0.6], [0.62, 0.72], [0.44, 0.76], [0.3, 0.86], [0.14, 0.9], [0, 1]];
  const L = R.slice(0, -1).reverse().map(([x, y]) => [-x, y]);
  return [...R, ...L, [1, 0]];
})();

/**
 * 生成屋顶并写入 kit。
 * @param {Kit} kit
 * @param {object} R
 *   type: 'wudian'|'xieshan'|'yingshan'|'xuanshan'|'cuanjian'|'luding'|'skirt'
 *   juanpeng: bool
 *   hx, hz: 檐口外缘半宽/半深（矩形）；cuanjian: sides(N), apothem(檐口边心距) 或 radius
 *   yEave: 檐口瓦口高度
 *   k0, k1, p: 举架（檐口坡度、脊部坡度、曲率指数）
 *   gableX: 歇山山花板位置（x）；skirtD: 下檐坡的水平长度（skirt 类型）
 *   lift, out, liftLen: 起翘、冲出、翼角长度
 *   tileSp: 瓦垄距；tileR: 筒瓦半径；ridgeH: 正脊高；beasts: 走兽数
 *   thick: 屋面厚度（檐口处可见）；soffit: 檐下望板/椽子向内延伸的水平长度
 *   edgeW: 剪边宽度（米，0 = 不剪边）
 *   rng, detail(0..1), lod: 'near'|'far'
 * @returns {object} info { yRidge, yEave, ridgeLen, ... }
 */
export function buildRoof(kit, R) {
  const det = R.detail ?? 1;
  const far = R.lod === 'far';
  const rng = R.rng;
  const type = R.type;
  const jp = !!R.juanpeng && (type === 'xieshan' || type === 'yingshan' || type === 'xuanshan');
  const k0 = R.k0 ?? 0.42, k1 = R.k1 ?? (jp ? 0.75 : 0.95), pw = R.p ?? 1.6;
  const sp = R.tileSp ?? 0.27, tr = R.tileR ?? sp * 0.3;
  const T = R.thick ?? 0.22;
  const yE = R.yEave;
  const lift = R.lift ?? 0.5, out = R.out ?? 0.45;
  const edgeW = R.edgeW ?? 0;
  const info = { yEave: yE };

  // ---------------------------------------------------------------- 坡面定义
  const slopes = [];
  let Rr; // 脊（或攒尖顶点）处的 d
  const prof = (d) => { const t = clamp(d / Rr, 0, 1.2); return d * (k0 + (k1 - k0) * Math.pow(t, pw) / (pw + 1)); };
  if (type === 'cuanjian') {
    const N = R.sides ?? 4;
    const A = R.apothem ?? (R.radius ? R.radius * Math.cos(PI / N) : 3);
    Rr = A;
    const tn = Math.tan(PI / N);
    const Lc = R.liftLen ?? A * tn * 0.85;
    const dh = R.skirtD ? Math.min(R.skirtD, A * 0.75) : A * 0.75;
    for (let i = 0; i < N; i++) {
      slopes.push({
        kind: 'facet', rot: (i / N) * PI * 2 + (R.facetRot ?? 0), eave: A,
        lim: (d) => Math.max(0, (A - d) * tn), hip: R.round ? null : (d) => (A - d) * tn, hipR: (d) => (A - d) * tn, dEnd: () => R.skirtD ?? A,
        cdir: (s) => [s * Math.sin(PI / N), Math.cos(PI / N)], Lc, dh, lifted: true,
      });
    }
    info.yRidge = yE + prof(A);
  } else {
    const hx = R.hx, hz = R.hz;
    const b = jp ? (R.topR ?? Math.min(0.6, hz * 0.12)) : 0;
    Rr = hz - b;
    const hipped = type === 'wudian' || type === 'xieshan' || type === 'luding' || type === 'skirt';
    const diag = [Math.SQRT1_2, Math.SQRT1_2];
    const Lc = R.liftLen ?? Math.min(hz * 0.75, hx * 0.4, 4.5);
    const bo = R.bargeOut ?? 0.3;
    let dHip = Rr; // 戗脊截止
    let gx = 0;
    if (type === 'xieshan') { gx = R.gableX ?? Math.max(hx - hz * 0.55, hx * 0.35); dHip = Math.min(Rr, hx - gx - bo); }
    if (type === 'luding') dHip = Math.min(Rr, R.flatD ?? hz * 0.5);
    if (type === 'skirt') dHip = R.skirtD;
    if (type === 'wudian') dHip = Math.min(Rr, hx);
    const dh = dHip;
    info.gableX = gx; info.dHip = dHip; info.bargeOut = bo; info.topR = b;
    const limMain = (dd) => {
      if (type === 'xieshan') return Math.max(hx - dd, gx + bo);
      if (type === 'wudian' || type === 'luding' || type === 'skirt') return Math.max(0, hx - dd);
      return hx;
    };
    const mainEnd = type === 'luding' || type === 'skirt' ? dHip : Rr;
    if (jp) {
      // 卷棚：前后坡一个连续面，d ∈ [0, 2hz]
      slopes.push({ kind: 'main', rot: 0, eave: hz, full: 2 * hz, jp: true, lim: (d) => limMain(Math.min(d, 2 * hz - d)), hip: hipped ? (d) => hx - Math.min(d, 2 * hz - d) : null, dEnd: () => 2 * hz, cdir: (s) => [s * diag[0], diag[1]], Lc, dh, lifted: hipped, gable: type !== 'wudian' });
    } else {
      for (const rot of [0, PI]) slopes.push({ kind: 'main', rot, eave: hz, lim: limMain, hip: hipped ? (d) => hx - d : null, dEnd: () => mainEnd, cdir: (s) => [s * diag[0], diag[1]], Lc, dh, lifted: hipped, gable: type === 'xieshan' || type === 'yingshan' || type === 'xuanshan' });
    }
    if (hipped) {
      for (const rot of [PI / 2, -PI / 2]) {
        // 歇山：撒头坡一直铺到山花板脚下（x = gableX），博脊贴山花；伸进正坡出际之下的部分被正坡遮住
        const end = type === 'wudian' ? Math.min(Rr, hx) : type === 'xieshan' ? Math.min(Rr, hx - gx - 0.02) : dHip;
        slopes.push({ kind: 'side', rot, eave: hx, lim: (d) => Math.max(0, hz - d), hip: (d) => hz - d, dEnd: () => end, cdir: (s) => [s * diag[1], diag[0]], Lc, dh, lifted: true });
      }
    }
    info.yRidge = yE + prof(Rr) + (jp ? (k1 * b) / 2 : 0);
    info.ridgeHalf = limMain(Rr);
    info.hx = hx; info.hz = hz; info.Rr = Rr;
  }
  info.Rr = Rr;

  // 高度：卷棚顶部的抛物线
  const height = (S, d) => {
    if (S.jp) {
      const hz = S.eave;
      if (d <= Rr) return yE + prof(d);
      if (d >= 2 * hz - Rr) return yE + prof(2 * hz - d);
      const z = hz - d, b = hz - Rr;
      return yE + prof(Rr) + (k1 * b / 2) * (1 - (z * z) / (b * b));
    }
    return yE + prof(d);
  };
  // 局部 → 世界（建筑局部坐标）
  const toW = (S, lx, y, lz) => { const c = Math.cos(S.rot), s = Math.sin(S.rot); return [lx * c + lz * s, y, -lx * s + lz * c]; };
  // 起翘权重
  const liftG = (S, u, d) => {
    if (!S.lifted || !S.hip) return 0;
    let dd = d, side = 1;
    if (S.jp && d > S.eave) { dd = 2 * S.eave - d; side = -1; }
    void side;
    const a = S.hip(dd) - Math.abs(u);
    if (a < -1e-6 && S.kind !== 'main') return 0;
    const f = Math.pow(clamp(1 - Math.max(a, 0) / S.Lc, 0, 1), 2.2);
    const h = Math.pow(clamp(1 - dd / S.dh, 0, 1), 1.6);
    return f * h;
  };
  /** 坡面上一点（不含厚度），u 横向（米），d 距檐口水平距离 */
  const P = (S, u, d) => {
    const g = liftG(S, u, d);
    let lz = S.eave - d;
    const sgnZ = S.jp && d > S.eave ? -1 : 1;
    const cd = S.cdir(Math.sign(u) || 1);
    const lx = u + cd[0] * out * g;
    lz += sgnZ * cd[1] * out * g;
    return toW(S, lx, height(S, d) + lift * g, lz);
  };
  const frame = (S, u, d) => {
    const e = 0.02;
    const p = P(S, u, d);
    const pu = sub(P(S, u + e, d), P(S, u - e, d));
    const pd = sub(P(S, u, d + e), P(S, u, d - e));
    let n = norm(cross(pu, pd));
    if (n[1] < 0) n = mul(n, -1);
    return { p, n, tu: norm(pu), td: norm(pd) };
  };
  info.P = P; info.frame = frame; info.slopes = slopes; info.height = height;

  const tile = kit.mb('tile');
  const isEdge = (S, u, d) => {
    if (!edgeW) return 0;
    let dd = d; if (S.jp && d > S.eave) dd = 2 * S.eave - d;
    if (dd < edgeW) return 1;
    const lim = S.lim(d);
    if (lim - Math.abs(u) < edgeW * 0.8) return 1;
    if (!S.jp && S.kind === 'main' && Math.abs(dd - S.dEnd()) < edgeW * 0.6 && type !== 'luding' && type !== 'skirt') return 1;
    if (S.kind !== 'main' && S.dEnd() - dd < edgeW * 0.6) return 1;
    if (type === 'luding' && Math.abs(dd - S.dEnd()) < edgeW * 0.6) return 1;
    return 0;
  };

  // ---------------------------------------------------------------- 坡面网格（板瓦底面）
  const nS = Math.max(8, Math.round(26 * det));
  for (const S of slopes) {
    const dEnd = S.dEnd();
    const nD = Math.max(6, Math.round((S.jp ? 34 : 20) * det));
    const ds = [];
    for (let j = 0; j <= nD; j++) { const t = j / nD; ds.push(dEnd * (S.jp ? t : 1 - Math.pow(1 - t, 1.3))); }
    if (edgeW) { for (const e of [edgeW * 0.98, edgeW * 1.02]) if (e < dEnd) ds.push(e); ds.sort((a, b) => a - b); }
    const base = tile.count;
    const cols = nS * 2;
    for (let j = 0; j < ds.length; j++) {
      const d = ds[j];
      const lim = S.lim(d);
      // 弧长坐标（瓦长接缝）
      const v = d;
      for (let i = 0; i <= cols; i++) {
        const t = (i / cols) * 2 - 1;
        const s = Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 1.7));
        const u = s * lim;
        const F = frame(S, u, d);
        tile.v(F.p[0], F.p[1], F.p[2], F.n[0], F.n[1], F.n[2], u / sp + 0.5, v * 1.08, [0, 0, isEdge(S, u, d), 0]);
      }
    }
    for (let j = 0; j < ds.length - 1; j++) for (let i = 0; i < cols; i++) {
      const a = base + j * (cols + 1) + i, b2 = a + 1, c = a + cols + 2, dd = a + cols + 1;
      tile.q(a, b2, c, dd);
    }
    S._ds = ds;
  }

  // ---------------------------------------------------------------- 筒瓦、勾头、滴水
  // 第 4 轮：筒瓦截面段数 det≥0.95 为 6，其余 5×det；沿坡分段改为非均匀（檐口端密、脊端疏），步长放宽，
  // 三角形约降 40%，轮廓与起翘处不变
  // 第 5 轮：近景 6 → 5 段（法线平滑，4K 下看不出棱），沿坡步长 0.72 → 0.8 m；省下的三角形抵消正吻/垂兽圆边造型的增量
  const tubeSeg = det >= 0.95 ? 5 : Math.max(3, Math.round(5 * det));
  if (!far) {
    for (const S of slopes) {
      const dEnd = S.dEnd();
      const lim0 = S.lim(0);
      const n = Math.floor(lim0 / sp);
      for (let i = -n; i <= n; i++) {
        const u = i * sp;
        // 该垄的 d 范围
        const runs = [];
        const dMaxOf = () => {
          // 在 [0, dEnd] 上找 lim(d) >= |u| 的最大 d（单调）
          if (S.lim(S.jp ? Rr : dEnd) >= Math.abs(u) - 1e-6) return S.jp ? null : dEnd;
          let lo = 0, hi = S.jp ? S.eave : dEnd;
          for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (S.lim(m) >= Math.abs(u)) lo = m; else hi = m; }
          return lo;
        };
        const dm = dMaxOf();
        if (S.jp) {
          if (dm === null) runs.push([0, 2 * S.eave]);
          else { runs.push([0, dm]); runs.push([2 * S.eave - dm, 2 * S.eave]); }
        } else runs.push([0, dm]);
        for (const [d0, d1] of runs) {
          if (d1 - d0 < 0.15) continue;
          const len = d1 - d0;
          const nT = Math.max(3, Math.ceil(len / (far ? 2 : lerp(2.2, 0.8, det))));
          const base = tile.count;
          const fr = [];
          // 卷棚（跨脊）或无檐口端的垄保持均匀；否则 t^1.45 分布让檐口端（d0）更密
          const eaveAt0 = !S.jp && d0 < 0.05;
          for (let k = 0; k <= nT; k++) {
            const d = d0 + len * (eaveAt0 ? Math.pow(k / nT, 1.45) : k / nT);
            const F = frame(S, u, d);
            fr.push(F);
            const e = isEdge(S, u, d);
            for (let q = 0; q <= tubeSeg; q++) {
              const ph = (q / tubeSeg) * PI;
              const cx = Math.cos(ph), sy = Math.sin(ph);
              const nn = add(mul(F.tu, cx), mul(F.n, sy));
              const p = add(add(F.p, mul(F.n, tr * 0.15)), mul(nn, tr));
              tile.v(p[0], p[1], p[2], nn[0], nn[1], nn[2], i + 0.5, d * 1.08, [0, 0, e, 1]);
            }
          }
          for (let k = 0; k < nT; k++) for (let q = 0; q < tubeSeg; q++) {
            const a = base + k * (tubeSeg + 1) + q, b2 = a + 1, c = a + tubeSeg + 2, d = a + tubeSeg + 1;
            tile.q(a, d, c, b2);
          }
          // 勾头：檐口端的圆形瓦当
          for (const [end, F] of [[d0, fr[0]], [d1, fr[fr.length - 1]]]) {
            const atEave = (S.jp ? Math.min(end, 2 * S.eave - end) : end) < 0.05;
            if (!atEave) continue;
            const down = S.jp && end > S.eave ? F.td : mul(F.td, -1);
            const c0 = add(add(F.p, mul(F.n, tr * 0.15)), mul(down, 0.015));
            const e = isEdge(S, u, end);
            const segs = Math.max(6, tubeSeg * 2);
            const cb = tile.count;
            // uv = 瓦当面局部单位圆坐标，aux.y = 1 标记勾头：着色器据此画出边轮、连珠与当心（浮雕法线）
            tile.v(...add(c0, mul(F.n, tr * 0.45)), ...down, 0, 0, [0, 1, e, 3]);
            for (let q = 0; q <= segs; q++) {
              const ph = (q / segs) * PI * 2;
              const p = add(add(c0, mul(F.n, tr * 0.45)), add(mul(F.tu, Math.cos(ph) * tr * 1.12), mul(F.n, Math.sin(ph) * tr * 1.12)));
              tile.v(...p, ...down, Math.cos(ph), Math.sin(ph), [0, 1, e, 3]);
            }
            const sgn = (S.jp && end > S.eave) ? 1 : -1;
            for (let q = 0; q < segs; q++) { if (sgn < 0) tile.t(cb, cb + q + 1, cb + q + 2); else tile.t(cb, cb + q + 2, cb + q + 1); }
            // 勾头外缘回折到筒身。侧壁独立法线，避免圆面纹样被拉到侧面。
            if (kit.close) {
              const rim = tile.count, center = add(c0, mul(F.n, tr * 0.45));
              for (let q = 0; q <= segs; q++) {
                const ph = q * PI * 2 / segs;
                const radial = add(mul(F.tu, Math.cos(ph)), mul(F.n, Math.sin(ph)));
                const front = add(center, mul(radial, tr * 1.12));
                tile.v(...front, ...radial, q / segs, 0, [0, 0, e, 3]);
                tile.v(...add(front, mul(down, -tr * 0.52)), ...radial, q / segs, tr * 0.52, [0.35, 0, e, 3]);
                if (q) {
                  const a = rim + 2 * (q - 1);
                  if (sgn < 0) tile.q(a, a + 1, a + 3, a + 2);
                  else tile.q(a, a + 2, a + 3, a + 1);
                }
              }
            }
          }
        }
        // 滴水：本垄与下一垄之间的板瓦沟口，檐口下垂的如意形瓦头
        if (i < n) {
          const uc = u + sp / 2;
          if (Math.abs(uc) < lim0 - sp * 0.4) {
            for (const dEave of S.jp ? [0, 2 * S.eave] : [0]) {
              const F = frame(S, uc, dEave);
              const down = dEave > 0 ? F.td : mul(F.td, -1);
              // 如意形滴水：上缘平直，两侧下收成三曲如意头；uv = 局部 (横向 -1..1, 自上而下 0..1)，aux.y = 2 标记滴水
              const w = sp * 0.46, hgt = tr * 1.55;
              const c0 = add(F.p, mul(down, 0.01));
              const e = isEdge(S, uc, 0);
              const ax = [0.2, 2, e, 3];
              const nrm = norm(add(mul(down, 1), [0, -0.25, 0]));
              const P2 = (x, y) => add(add(c0, mul(F.tu, x * w)), add([0, -y * hgt, 0], mul(down, 0.025 * y)));
              const cb = tile.count;
              tile.v(...P2(0, 0.45), ...nrm, 0, 0.45, ax);
              for (const [x, y] of DISHUI) tile.v(...P2(x, y), ...nrm, x, y, ax);
              const nn = DISHUI.length;
              for (let q = 0; q < nn - 1; q++) { if (dEave > 0) tile.t(cb, cb + 1 + q, cb + 2 + q); else tile.t(cb, cb + 2 + q, cb + 1 + q); }
            }
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- 檐口：连檐瓦口带 + 望板（檐下）+ 椽子
  const soffit = R.soffit ?? 1.6;
  const red = kit.mb('red');
  const painted = kit.mb('painted');
  const fei = atlasRect('swatch', 'feiTou'), yan = atlasRect('swatch', 'yanTou'), grn = atlasRect('swatch', 'greenW'), blu = atlasRect('swatch', 'blueW');
  for (const S of slopes) {
    const lim0 = S.lim(0);
    const ends = S.jp ? [0, 2 * S.eave] : [0];
    for (const dE of ends) {
      const dirIn = dE > 0 ? -1 : 1;
      // 望板：檐口向内 soffit 米，厚度 T 以下的倒置曲面
      const nU = Math.max(8, Math.round(30 * det)), nDs = Math.max(3, Math.round(6 * det));
      const sb = red.count;
      for (let j = 0; j <= nDs; j++) {
        const d = dE + dirIn * (soffit * j) / nDs;
        const lim = S.lim(Math.min(d, S.jp ? 2 * S.eave - d : d));
        for (let i = 0; i <= nU; i++) {
          const t = (i / nU) * 2 - 1;
          const s = Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 1.7));
          const F = frame(S, s * lim, d);
          const p = sub(F.p, mul(F.n, T));
          red.v(p[0], p[1], p[2], -F.n[0], -F.n[1], -F.n[2], 0, 0, [0.4, 0, 0, 0]);
        }
      }
      for (let j = 0; j < nDs; j++) for (let i = 0; i < nU; i++) {
        const a = sb + j * (nU + 1) + i, b2 = a + 1, c = a + nU + 2, d = a + nU + 1;
        if (dirIn > 0) red.q(a, d, c, b2); else red.q(a, b2, c, d);
      }
      // 连檐（檐口立面带）：外缘 0..T
      const nE = Math.max(10, Math.round(40 * det));
      for (let i = 0; i < nE; i++) {
        const u0 = -lim0 + (2 * lim0 * i) / nE, u1 = -lim0 + (2 * lim0 * (i + 1)) / nE;
        const A = frame(S, u0, dE), B = frame(S, u1, dE);
        const a0 = A.p, b0 = B.p, a1 = sub(A.p, mul(A.n, T)), b1 = sub(B.p, mul(B.n, T));
        if (dirIn > 0) red.quad(a1, b1, b0, a0, null, [0.2, 0.5, 0, 0]); else red.quad(b1, a1, a0, b0, null, [0.2, 0.5, 0, 0]);
      }
      // 椽子：飞椽（方，绿）在外，檐椽（圆→方近似，青）在内
      if (!far && det >= 0.35) {
        const rsp = sp * 1.25;
        const nR = Math.floor(lim0 / rsp);
        for (let i = -nR; i <= nR; i++) {
          const u = i * rsp;
          if (Math.abs(u) > lim0 - 0.15) continue;
          const g = S.hip ? clamp(1 - (S.hip(0) - Math.abs(u)) / S.Lc, 0, 1) : 0;
          // 翼角处椽子向角部放射：终点沿檐口、起点收向角梁根部
          const uIn = u * (1 - 0.35 * g * g);
          // 椽尾不能越过戗脊（否则会从相邻坡面上穿出）
          let dIn = soffit * (1 - 0.3 * g);
          const dLimEnd = S.jp ? S.eave : S.dEnd();
          for (let k = 0; k < 20 && dIn > 0.3; k++) {
            const dd = dIn;
            const uu = uIn + (u - uIn) * 0;
            if (dd < dLimEnd && S.lim(dd) - Math.abs(uu) > 0.15) break;
            dIn *= 0.85;
          }
          const rafter = (dA, dB, w, h, below, uvr, round = false) => {
            const A = frame(S, u, dE + dirIn * dA), B = frame(S, uIn + (u - uIn) * (1 - dB / dIn), dE + dirIn * dB);
            const pa = sub(A.p, mul(A.n, T + below + h / 2)), pb = sub(B.p, mul(B.n, T + below + h / 2));
            const ax = norm(sub(pb, pa));
            const side = norm(cross(ax, A.n));
            const up = norm(cross(side, ax));
            const corners = (p) => [add(add(p, mul(side, -w / 2)), mul(up, -h / 2)), add(add(p, mul(side, w / 2)), mul(up, -h / 2)), add(add(p, mul(side, w / 2)), mul(up, h / 2)), add(add(p, mul(side, -w / 2)), mul(up, h / 2))];
            const ca = corners(pa), cb = corners(pb);
            const uvF = [[uvr[0], uvr[1]], [uvr[2], uvr[1]], [uvr[2], uvr[3]], [uvr[0], uvr[3]]];
            const body = atlasRect('swatch', w > 0.1 ? 'green' : 'blue', 4);
            const uvB = [[body[0], body[1]], [body[2], body[1]], [body[2], body[3]], [body[0], body[3]]];
            if (round) {
              // 第 7 轮近景精模：圆檐椽（12 段圆柱，端头圆盘贴龙眼椽头），略带收分
              const n = 12, rA = w / 2, rB = w * 0.46;
              const b0 = painted.count;
              for (let q = 0; q <= n; q++) {
                const a = (q / n) * PI * 2, cs = Math.cos(a), sn = Math.sin(a);
                const nn = add(mul(side, cs), mul(up, sn));
                const u = lerp(body[0], body[2], q / n);
                painted.v(...add(pa, mul(nn, rA)), ...nn, u, body[1]);
                painted.v(...add(pb, mul(nn, rB)), ...nn, u, body[3]);
              }
              for (let q = 0; q < n; q++) { const a = b0 + q * 2; painted.q(a, a + 1, a + 3, a + 2); }
              const nE = mul(ax, -1), cE = painted.v(...pa, ...nE, (uvr[0] + uvr[2]) / 2, (uvr[1] + uvr[3]) / 2);
              for (let q = 0; q <= n; q++) {
                const a = (q / n) * PI * 2, cs = Math.cos(a), sn = Math.sin(a);
                painted.v(...add(pa, add(mul(side, cs * rA), mul(up, sn * rA))), ...nE, lerp(uvr[0], uvr[2], 0.5 + 0.5 * cs), lerp(uvr[1], uvr[3], 0.5 + 0.5 * sn));
              }
              for (let q = 0; q < n; q++) painted.t(cE, cE + 1 + q, cE + 2 + q);
              return;
            }
            // 端头（朝外）+ 底面与两侧（顶面贴望板，省略）
            hexa(painted, ca, cb, (fi) => (fi === 0 ? uvF : uvB), undefined, false);
          };
          rafter(0.04, dIn * 0.45, sp * 0.4, sp * 0.4, 0, fei);
          rafter(0.3, dIn, sp * 0.45, sp * 0.45, sp * 0.4, yan, !!kit.close);
          // 第 7 轮近景精模：卷棚顶的罗锅椽——两坡檐椽之间跨过脊部的弯椽（原来脊下露一条望板）
          if (kit.close && S.jp && dE === 0 && g === 0 && 2 * S.eave - 2 * dIn > 0.05) {
            const path = [], ups = [], nP = 10;
            for (let k = 0; k <= nP; k++) {
              const d = lerp(dIn - 0.06, 2 * S.eave - dIn + 0.06, k / nP), F = frame(S, u, d);
              path.push(sub(F.p, mul(F.n, T + sp * 0.4 + sp * 0.225))); ups.push(F.n);
            }
            const prof = []; for (let k = 0; k < 10; k++) { const a = (k / 10) * PI * 2; prof.push([Math.cos(a) * sp * 0.215, Math.sin(a) * sp * 0.215]); }
            const b0 = painted.count;
            sweep(painted, path, prof, { up: (i) => ups[i], caps: false });
            const body = atlasRect('swatch', 'blue', 4), cu = (body[0] + body[2]) / 2, cv = (body[1] + body[3]) / 2;
            for (let i = b0; i < painted.count; i++) { painted.U.a[i * 2] = cu; painted.U.a[i * 2 + 1] = cv; }
          }
        }
      }
    }
  }
  void grn; void blu;

  // ---------------------------------------------------------------- 脊
  const ridgeH = R.ridgeH ?? (far ? 0.6 : 0.8);
  const ridgeW = R.ridgeW ?? Math.max(0.28, ridgeH * 0.45);
  const ridgeEdge = edgeW ? 1 : 0;
  const ridgeProfile = (w, h) => [[-w * 0.5, -0.15], [w * 0.5, -0.15], [w * 0.5, h * 0.55], [w * 0.42, h * 0.62], [w * 0.42, h * 0.85], [w * 0.3, h], [-w * 0.3, h], [-w * 0.42, h * 0.85], [-w * 0.42, h * 0.62], [-w * 0.5, h * 0.55]];
  const ridgeAux = [0.1, 0.3, ridgeEdge, 2];
  // 正脊 + 正吻
  if (!jp && (type === 'wudian' || type === 'xieshan' || type === 'yingshan' || type === 'xuanshan')) {
    const xr = info.ridgeHalf + (type === 'xieshan' || type === 'yingshan' || type === 'xuanshan' ? 0 : 0);
    const yR = info.yRidge - 0.1;
    sweep(tile, [[-xr, yR, 0], [xr, yR, 0]], ridgeProfile(ridgeW, ridgeH), { up: [0, 1, 0], caps: true, aux: ridgeAux });
    // 正吻（大吻）：鱼尾上卷，龙口吞脊
    if (R.wen !== false) for (const s of [-1, 1]) wen(tile, s * xr, yR, 0, s, ridgeH * (far ? 1.9 : 2.5), ridgeW * 0.9, ridgeAux, far ? -1 : det >= 0.9 ? 1 : 0);
    info.ridgeTop = yR + ridgeH;
  }
  // 垂脊（歇山上段 / 硬山悬山全长）与卷棚的罗锅脊
  const smallH = ridgeH * 0.62, smallW = ridgeW * 0.75;
  const bq = far ? -1 : det >= 0.9 ? 1 : 0; // 脊兽精度：-1 旧式低模，0/1 SDF 造型
  const clipZ = R.ridgeClipZ; // 建筑局部 z 下限：后坡在主殿檐下收头时，垂脊不得伸入主殿檐口
  if (type === 'xieshan' || type === 'yingshan' || type === 'xuanshan') {
    for (const S of slopes.filter((s) => s.kind === 'main')) {
      for (const sg of [-1, 1]) {
        const path = [];
        const dStart = type === 'xieshan' ? info.dHip * 0.92 : 0.05;
        let dStop = S.jp ? 2 * S.eave - dStart : S.dEnd();
        const n = Math.max(6, Math.round(24 * det));
        const atZ = (d) => frame(S, sg * (S.lim(Math.min(d, S.jp ? 2 * S.eave - d : d)) - smallW * 0.5), d).p[2];
        let clipped = false;
        if (clipZ !== undefined && atZ(dStop) < clipZ) {
          if (atZ(dStart) < clipZ) continue; // 整段垂脊都在檐下
          let lo = dStart, hi = dStop;
          for (let i = 0; i < 32; i++) { const m = (lo + hi) / 2; if (atZ(m) < clipZ) hi = m; else lo = m; }
          dStop = lo; clipped = true;
        }
        for (let k = 0; k <= n; k++) {
          const d = lerp(dStart, dStop, k / n);
          const lim = S.lim(Math.min(d, S.jp ? 2 * S.eave - d : d));
          const F = frame(S, sg * (lim - smallW * 0.5), d);
          path.push(add(F.p, mul(F.n, 0.02)));
        }
        sweep(tile, path, ridgeProfile(smallW, smallH), { up: (i) => { const d = lerp(dStart, dStop, i / n); return frame(S, sg * (S.lim(Math.min(d, S.jp ? 2 * S.eave - d : d)) - smallW * 0.5), d).n; }, caps: true, aux: ridgeAux });
        if (type === 'xieshan' && det > 0.3) {
          // 垂兽
          const F = frame(S, sg * (S.lim(dStart) - smallW * 0.5), dStart + 0.25);
          beast(tile, F.p, F.td, F.n, smallH * 1.2, ridgeAux, true, false, bq);
          if (S.jp && !clipped) { const G = frame(S, sg * (S.lim(dStart) - smallW * 0.5), dStop - 0.25); beast(tile, G.p, mul(G.td, -1), G.n, smallH * 1.2, ridgeAux, true, false, bq); }
        }
      }
    }
  }
  // 戗脊（角脊）+ 仙人走兽
  const nBeasts = far ? 0 : (R.beasts ?? 3);
  for (const S of slopes) {
    if (!S.hip || S.kind === 'side') continue;
    const hipStops = [];
    if (S.jp) hipStops.push([0, info.dHip], [2 * S.eave, 2 * S.eave - info.dHip]);
    else hipStops.push([0, S.kind === 'facet' ? (R.skirtD ? S.dEnd() : S.dEnd() * 0.97) : (type === 'xieshan' ? info.dHip : type === 'wudian' ? S.dEnd() : info.dHip)]);
    for (const sg of [-1, 1]) {
      if (S.kind === 'facet' && sg < 0) continue; // 攒尖：每个面只画一侧的戗脊
      for (const [dA, dB] of hipStops) {
        const n = Math.max(6, Math.round(18 * det));   // 第 6 轮 20 → 18：抵消端头圆鼻多出的两圈截面
        const path = [], ups = [];
        for (let k = 0; k <= n; k++) {
          const d = lerp(dA, dB, k / n);
          const dd = S.jp && d > S.eave ? 2 * S.eave - d : d;
          const u = sg * S.hip(dd);
          const F = frame(S, u - sg * 0.001, d);
          path.push(F.p); ups.push([0, 1, 0]);
        }
        // 第 6 轮：戗脊分"兽前 / 兽后"——戗兽以前（檐角一段）截面收到 0.64，端头不再是一块齐头大方墩，
        // 而是三步收分、微微上翘的圆鼻（撺头 / 㧟头），仰视不再像一根粗方柱
        const core = path.slice();
        const nC = core.length;
        const kB = Math.min(nC - 2, Math.round(nC * 0.55));   // 戗兽位置（core 下标）
        const FRONT = 0.64;
        const p0 = core[0], p1 = core[1];
        const ext = norm(sub(p0, p1));
        const nose = far || det < 0.9 ? [[0.14, 0.05, 0.56]] : [[0.05, 0.012, 0.94], [0.1, 0.03, 0.8], [0.14, 0.05, 0.56]];   // 近景三步圆鼻，中远景一步
        for (const [e, lift] of nose) path.unshift(add(add(p0, mul(ext, e)), [0, lift, 0]));
        const nN = nose.length;
        const hh = type === 'cuanjian' ? smallH * 0.85 : smallH;
        const scaleAt = (i) => {
          if (i < nN) return FRONT * nose[nN - 1 - i][2];
          const k = i - nN;   // core 下标：兽前 FRONT，戗兽后两点内过渡到 1
          return k <= kB ? FRONT : k >= kB + 2 ? 1 : FRONT + (1 - FRONT) * (k - kB) / 2;
        };
        // 端头圆鼻与檐角第一圈：截面下沿抬到屋面附近（原来埋入屋面的 0.15 m 伸出檐角后仰视像一根悬空方柱）
        sweep(tile, path, ridgeProfile(smallW, hh), { up: [0, 1, 0], caps: true, aux: ridgeAux, scale: scaleAt, floor: (i) => (i <= nN ? -0.03 : -Infinity) });
        // 仙人走兽（沿戗脊前段，仙人在最前）
        if (nBeasts > 0 && det > 0.3) {
          const hf = hh * FRONT;
          const step = Math.max(0.28, smallH * 0.55);
          let acc = 0.4;
          let idx = 0;
          for (let k = 0; k < nC - 1 && idx <= nBeasts; k++) {
            const seg = Math.hypot(...sub(core[k + 1], core[k]));
            while (acc < seg && idx <= nBeasts) {
              const t = acc / seg;
              const p = add(core[k], mul(sub(core[k + 1], core[k]), t));
              const dir = norm(sub(core[k], core[k + 1]));
              beast(tile, add(p, [0, hf - 0.04, 0]), [dir[0], 0, dir[2]], [0, 1, 0], hh * (idx === 0 ? 1.0 : 0.85), ridgeAux, false, idx === 0, bq, idx === 0 ? 'xianren' : BEAST_ORDER[(idx - 1) % BEAST_ORDER.length]);
              idx++; acc += step;
            }
            acc -= seg;
          }
          // 戗兽
          const dir = norm(sub(core[kB - 1], core[kB + 1]));
          beast(tile, add(core[kB], [0, hf - 0.04, 0]), [dir[0], 0, dir[2]], [0, 1, 0], hh * 1.3, ridgeAux, true, false, bq);
        }
        // 套兽（角梁头）：painted 金/绿
        // 翼角：老角梁 + 仔角梁（随起翘上弯）+ 套兽 + 风铎
        const bw = clamp(sp * 0.8, 0.12, 0.26);
        const dirIn = S.jp && dA > S.eave ? -1 : 1;
        const under = [];
        const nU = far ? 2 : 6;
        for (let k = 0; k <= nU; k++) {
          const d = dA + dirIn * 1.9 * Math.pow(k / nU, 1.3);
          const dd = S.jp && d > S.eave ? 2 * S.eave - d : d;
          const F = frame(S, sg * S.hip(dd) - sg * 0.001, d);
          under.push(sub(F.p, mul(F.n, T + bw * 0.62 + 0.015)));
        }
        cornerAssembly(kit, under, ext, bw, ridgeAux, far ? -1 : det >= 0.9 ? 1 : 0, !far && det > 0.3);
      }
    }
  }
  // 博脊（歇山侧坡上缘，贴山花板）
  if (type === 'xieshan') {
    for (const S of slopes.filter((s) => s.kind === 'side')) {
      const d = S.dEnd();
      const lim = S.lim(d);
      const path = [];
      for (let k = 0; k <= 8; k++) { const u = lerp(-lim, lim, k / 8); const F = frame(S, u, d - 0.05); path.push(F.p); }
      sweep(tile, path, ridgeProfile(smallW * 0.9, smallH * 0.55), { up: [0, 1, 0], caps: true, aux: ridgeAux });
    }
  }
  // 围脊（skirt 上缘 / 盝顶平台边）
  if (type === 'skirt' || type === 'luding') {
    for (const S of slopes) {
      const d = S.dEnd();
      const lim = S.lim(d);
      const path = [];
      for (let k = 0; k <= 8; k++) { const u = lerp(-lim - 0.1, lim + 0.1, k / 8); path.push(frame(S, u, d - 0.05).p); }
      sweep(tile, path, ridgeProfile(smallW, smallH * 0.7), { up: [0, 1, 0], caps: true, aux: ridgeAux });
    }
    if (type === 'luding') {
      // 平顶：屋面以上的平台（灰背 / 琉璃）
      const S = slopes[0];
      const d = S.dEnd();
      const hx2 = R.hx - d, hz2 = R.hz - d, y = yE + prof(d) + 0.05;
      tile.quad([-hx2, y, hz2], [hx2, y, hz2], [hx2, y, -hz2], [-hx2, y, -hz2], [[0, 0], [hx2 * 2 / sp, 0], [hx2 * 2 / sp, hz2 * 2], [0, hz2 * 2]], [0, 0, 0, 0]);
      info.yRidge = y;
    }
  }
  // 攒尖重檐的下檐：围脊一圈
  if (type === 'cuanjian' && R.skirtD) {
    for (const S of slopes) {
      const d = S.dEnd(), lim = S.lim(d);
      const path = [];
      for (let k = 0; k <= 6; k++) path.push(frame(S, lerp(-lim - 0.05, lim + 0.05, k / 6), d - 0.04).p);
      sweep(tile, path, ridgeProfile(smallW, smallH * 0.7), { up: [0, 1, 0], caps: true, aux: ridgeAux });
    }
  }
  // 宝顶（攒尖）
  if (type === 'cuanjian' && !R.skirtD) {
    const y = info.yRidge;
    const h = R.finialH ?? Math.max(0.8, Rr * 0.32);
    const prof2 = [[h * 0.32, -0.25], [h * 0.36, 0], [h * 0.22, h * 0.12], [h * 0.3, h * 0.3], [h * 0.26, h * 0.48], [h * 0.12, h * 0.56], [h * 0.2, h * 0.7], [h * 0.16, h * 0.86], [h * 0.05, h * 0.98], [0.001, h]];
    const fin = kit.mb(R.finial === 'tile' ? 'tile' : 'gold');
    fin.push(); fin.translate(0, y, 0);
    lathe(fin, prof2, Math.max(8, Math.round(16 * det)), { aux: [0.1, 0.4, 1, 2] });
    fin.pop();
    info.top = y + h;
  }

  // ---------------------------------------------------------------- 山花板 + 博风板
  if ((type === 'xieshan' || type === 'xuanshan') && R.gableWall !== false) {
    const S = slopes.find((s) => s.kind === 'main');
    const gx = type === 'xieshan' ? info.gableX : R.hx - (R.bargeOut ?? 0.6);
    const dS = type === 'xieshan' ? info.dHip : 0;
    for (const sg of [-1, 1]) {
      // 山花轮廓（z, y），沿屋面下皮；位置 x = sg*gx，法线朝外
      const dTop = S.jp ? 2 * S.eave - dS : S.dEnd();
      const mainS = slopes.filter((s) => s.kind === 'main');
      const yUnder = (z) => {
        const Sx = mainS[0];
        if (Sx.jp) return height(Sx, Sx.eave - z) - T - 0.03;
        return height(Sx, Sx.eave - Math.abs(z)) - T - 0.03;
      };
      const hx2g = Math.min(Rr, R.hx - gx - 0.02); // 撒头坡顶（山花脚）的 d
      const zA = type === 'xieshan' ? S.eave - dS : (R.gableZ ?? S.eave - 0.8);
      const yBot = type === 'xieshan' ? yE + prof(hx2g) + 0.02 : (R.yWallTop ?? yUnder(zA) - 0.3);
      const n = 18;
      const pts = [[sg * gx, yBot, zA]];
      for (let k = 0; k <= n; k++) { const z = lerp(zA, -zA, k / n); pts.push([sg * gx, Math.max(yBot + 0.01, yUnder(z)), z]); }
      pts.push([sg * gx, yBot, -zA]);
      const r = atlasRect('gable');
      const ymax = Math.max(...pts.map((p) => p[1]));
      // 山花板投影（落在歇山撒头坡上），单独的材质键 'painted:cast'（同一彩画材质；'painted' 本身不投影）
      polygon(kit.mb('painted:cast'), pts, [sg, 0, 0], (p) => [lerp(r[0], r[2], (p[2] + zA) / (2 * zA)), lerp(r[1], r[3], clamp((p[1] - yBot) / Math.max(0.1, ymax - yBot), 0, 1))]);
      void dTop;
      // 博风板：沿山面屋檐下缘的竖板
      const bf = atlasRect('swatch', 'bofeng');
      const bh = Math.max(0.35, sp * 1.6);
      const pts2 = [];
      const nb = 20;
      const dTop2 = S.jp ? 2 * S.eave - dS : S.dEnd();
      for (let k = 0; k <= nb; k++) {
        const d = lerp(dS, dTop2, k / nb);
        const lim = S.jp ? S.lim(Math.min(d, 2 * S.eave - d)) : S.lim(d);
        pts2.push(frame(S, sg * (lim - 0.02), d).p);
      }
      if (!S.jp) {
        // 普通歇山：后坡另一侧
        const Sb = slopes.filter((s) => s.kind === 'main')[1];
        for (let k = nb; k >= 0; k--) { const d = lerp(dS, Sb.dEnd(), k / nb); pts2.push(frame(Sb, -sg * (Sb.lim(d) - 0.02), d).p); }
      }
      for (let k = 0; k < pts2.length - 1; k++) {
        const a = pts2[k], b = pts2[k + 1];
        if (Math.abs(a[2] - b[2]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4) continue;
        const a2 = [a[0], a[1] - T - bh, a[2]], b2 = [b[0], b[1] - T - bh, b[2]];
        const uv = [[bf[0], bf[1]], [bf[2], bf[1]], [bf[2], bf[3]], [bf[0], bf[3]]];
        const aT = [a[0], a[1] - T * 0.2, a[2]], bT = [b[0], b[1] - T * 0.2, b[2]];
        const ai = [a2[0] - sg * 0.06, a2[1], a2[2]], bi = [b2[0] - sg * 0.06, b2[1], b2[2]], aTi = [aT[0] - sg * 0.06, aT[1], aT[2]], bTi = [bT[0] - sg * 0.06, bT[1], bT[2]];
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        quadAway(painted, a2, b2, bT, aT, [mid[0] - sg * 5, mid[1] - T, mid[2]], uv);
        quadAway(painted, ai, bi, bTi, aTi, [mid[0] + sg * 5, mid[1] - T, mid[2]], uv);
        quadAway(painted, ai, bi, b2, a2, [mid[0], mid[1] + 5, mid[2]], uv);
      }
      // 出际望板：正坡出际（x ∈ [gx, lim]）的下皮。瓦面是单面网格，仰视时被背面剔除，
      // 从博风板下缘与山花板上缘之间能直接看穿屋面，故补一层朝下的望板。
      if (R.gableSoffit && type === 'xieshan') {
        const nG = Math.max(6, Math.round(16 * det));
        for (const Sm of mainS) {
          const us = Math.cos(Sm.rot) >= 0 ? sg : -sg; // 后坡局部 u 轴反向
          const dA = dS, dB = Sm.jp ? 2 * Sm.eave - dS : Sm.dEnd();
          const sb = red.count;
          for (let k = 0; k <= nG; k++) {
            const d = lerp(dA, dB, k / nG);
            const lim = Sm.jp ? Sm.lim(Math.min(d, 2 * Sm.eave - d)) : Sm.lim(d);
            for (const u of [us * (gx - 0.02), us * (lim - 0.07)]) {
              const F = frame(Sm, u, d);
              const p = sub(F.p, mul(F.n, T));
              red.v(p[0], p[1], p[2], -F.n[0], -F.n[1], -F.n[2], 0, 0, [0.4, 0, 0, 0]);
            }
          }
          for (let k = 0; k < nG; k++) {
            const a = sb + k * 2, b2 = a + 1, c = a + 3, d2 = a + 2;
            if (us > 0) red.q(a, d2, c, b2); else red.q(a, b2, c, d2);
          }
        }
      }
    }
  }
  // 硬山 / 悬山的排山勾滴在瓦垄末端已含；硬山山墙由 hall 生成
  info.Rr = Rr;
  info.prof = prof;
  return info;
}

// ------------------------------------------------------------------ 正吻：鱼尾上卷、龙口吞脊
function wen(mb, x, y, z, side, H, W, aux, q = -1) {
  if (q >= 0) {
    // 龙吻（SDF 造型）：龙口吞脊、鱼尾上卷、背兽、剑把
    const w = Math.round(clamp(W / H, 0.22, 0.36) * 50) / 50;
    mb.push(); mb.translate(x, y - 0.02, z); if (side < 0) mb.scale(-1, 1, 1); mb.scale(H, H, H);
    const b0 = mb.count;
    mb.merge(wenMesh(w, q));
    for (let i = b0; i < mb.count; i++) mb.A.a.set(aux, i * 4);
    mb.pop();
    return;
  }
  // 轮廓在 (局部 x=向外, y) 平面内，挤出厚度 W
  const o = [];
  // 吻座与吻身
  o.push([-0.25 * H, 0], [0.32 * H, 0], [0.36 * H, 0.35 * H], [0.3 * H, 0.62 * H]);
  // 外侧背鳍（锯齿）
  for (let k = 0; k < 4; k++) { const t = k / 4; o.push([0.3 * H - 0.02 * H * k, (0.62 + 0.06 * k) * H], [0.38 * H - 0.03 * H * k, (0.66 + 0.06 * k) * H]); }
  // 尾巴向内上卷（螺旋）
  const cx = 0.05 * H, cy = 0.82 * H;
  for (let k = 0; k <= 14; k++) { const a = -0.1 + (k / 14) * PI * 1.25; const r = 0.26 * H * (1 - k / 30); o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  for (let k = 14; k >= 0; k--) { const a = -0.1 + (k / 14) * PI * 1.25; const r = 0.12 * H * (1 - k / 30); o.push([cx + Math.cos(a) * r - 0.02 * H, cy + Math.sin(a) * r - 0.03 * H]); }
  // 龙口
  o.push([-0.12 * H, 0.55 * H], [-0.3 * H, 0.5 * H], [-0.24 * H, 0.38 * H], [-0.34 * H, 0.3 * H], [-0.25 * H, 0.18 * H]);
  mb.push();
  mb.translate(x, y, z);
  if (side < 0) mb.scale(-1, 1, 1);
  extrudeXY(mb, o, [], -W / 2, W / 2, { aux });
  // 背兽、剑把
  mb.translate(0.1 * H, 0.95 * H, 0);
  mb.pop();
}

// ------------------------------------------------------------------ 小兽：蹲兽 / 仙人 / 垂兽（低模剪影）
function beast(mb, p, dir, up, h, aux, big = false, immortal = false, q = -1, kind = 'long') {
  const f = norm([dir[0], 0, dir[2]]);
  const side = norm(cross(f, [0, 1, 0]));
  mb.push();
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...side), new THREE.Vector3(0, 1, 0), new THREE.Vector3(...f)).setPosition(...p);
  mb.apply(m);
  if (q >= 0) {
    // 可辨认的动物造型（SDF 网格化缓存）；垂兽/戗兽用张口龙头
    mb.scale(h, h, h);
    const b0 = mb.count;
    mb.merge(beastMesh(big ? 'chuishou' : kind, q));
    for (let i = b0; i < mb.count; i++) mb.A.a.set(aux, i * 4);
    mb.pop();
    return;
  }
  const s = h;
  if (immortal) {
    // 仙人骑凤：底座 + 身体 + 头
    lathe(mb, [[0.16 * s, 0], [0.2 * s, 0.12 * s], [0.12 * s, 0.4 * s], [0.14 * s, 0.6 * s], [0.08 * s, 0.75 * s], [0.1 * s, 0.85 * s], [0.001, 1.0 * s]], 6, { aux });
  } else {
    // 蹲兽：圆雕体块——蹲坐的身体（旋转体）+ 前探的头 + 双耳
    const b = big ? 1.25 : 1;
    lathe(mb, [[0.2 * s * b, 0], [0.22 * s * b, 0.1 * s], [0.17 * s * b, 0.35 * s], [0.12 * s * b, 0.5 * s], [0.001, 0.56 * s]], 6, { aux });
    mb.push(); mb.translate(0, 0.55 * s, 0.1 * s);
    lathe(mb, [[0.001, -0.14 * s], [0.12 * s * b, -0.1 * s], [0.14 * s * b, 0.0], [0.11 * s * b, 0.1 * s], [0.001, 0.15 * s]], 6, { aux });
    for (const sx of [-1, 1]) { mb.push(); mb.translate(sx * 0.08 * s, 0.13 * s, -0.03 * s); lathe(mb, [[0.03 * s, 0], [0.001, 0.12 * s]], 4, { aux }); mb.pop(); }
    mb.translate(0, -0.02 * s, 0.13 * s);
    lathe(mb, [[0.06 * s, -0.05 * s], [0.07 * s, 0], [0.001, 0.05 * s]], 5, { aux });
    mb.pop();
  }
  mb.pop();
  void up;
}

// ------------------------------------------------------------------ 翼角：老角梁、仔角梁、套兽、风铎
/**
 * under：沿戗脊投影、贴在望板之下的仔角梁中线（自檐角向内）；ext：角部水平外伸方向；w：角梁宽。
 * q：-1 远景（只出一根方梁）/ 0 低精度兽头 / 1 高精度；bell：是否挂风铎。
 */
function cornerAssembly(kit, under, ext, w, aux, q, bell) {
  const painted = kit.mb('painted'), tile = kit.mb('tile');
  const d = norm([ext[0], 0, ext[2]]);
  const side = norm(cross(d, [0, 1, 0]));
  const h = w * 1.25;
  const g = atlasRect('swatch', 'greenG', 3), bl = atlasRect('swatch', 'blueG', 3);
  const uvc = (r) => () => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
  // 仔角梁：沿 under（自内向外），梁头再外伸 0.55w 并微微上挑
  const tip0 = under[0];
  const t0 = norm(sub(under[0], under[1]));
  const tip = add(tip0, add(mul(t0, w * 0.55), [0, w * 0.12, 0]));
  const path = [tip, ...under];
  const sect = (p, t, ww, hh) => {
    const s2 = norm(cross(t, [0, 1, 0])), u2 = norm(cross(s2, t));
    return [add(add(p, mul(s2, -ww / 2)), mul(u2, -hh / 2)), add(add(p, mul(s2, ww / 2)), mul(u2, -hh / 2)), add(add(p, mul(s2, ww / 2)), mul(u2, hh / 2)), add(add(p, mul(s2, -ww / 2)), mul(u2, hh / 2))];
  };
  for (let k = 0; k < path.length - 1; k++) {
    const a = path[k], b = path[k + 1];
    const t = norm(sub(a, b));
    hexa(painted, sect(a, t, w, h), sect(b, t, w, h), uvc(g), undefined, k > 0 && k < path.length - 2);
  }
  // 老角梁：在仔角梁之下、梁头缩进 0.35 m，直梁，梁头"霸王拳"做成下抹斜的端面
  if (q >= 0) {
    const n = path.length;
    const a = add(path[2], [0, -h * 1.02, 0]), b = add(path[n - 1], [0, -h * 1.02 - 0.12, 0]);
    const t = norm(sub(a, b));
    if (q >= 1) {
      // 近景（第 5 轮）：梁头做"霸王拳"——端面自下而上三道凸弧、两道凹口，圆边挤出
      const L = Math.hypot(...sub(a, b));
      const s2 = norm(cross(t, [0, 1, 0])), u2 = norm(cross(s2, t));
      const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...t), new THREE.Vector3(...u2), new THREE.Vector3(...s2)).setPosition(...a);
      const H = h;
      const prof = [[-L, -H / 2], [-0.46 * H, -H / 2], [-0.3 * H, -0.47 * H], [-0.2 * H, -0.38 * H], [-0.17 * H, -0.26 * H], [-0.08 * H, -0.22 * H], [-0.03 * H, -0.12 * H],
        [-0.04 * H, -0.02 * H], [-0.09 * H, 0.04 * H], [-0.03 * H, 0.1 * H], [0, 0.22 * H], [0, 0.5 * H], [-L, H / 2]];
      painted.push(); painted.apply(m);
      pillow(painted, prof, w * 0.525, w * 0.12, 2, { uv: [(bl[0] + bl[2]) / 2, (bl[1] + bl[3]) / 2], aux: [0.2, 0.5, 0, 0] });
      painted.pop();
    } else {
      const A = sect(a, t, w * 1.05, h), B = sect(b, t, w * 1.05, h);
      A[0] = add(A[0], mul(t, -h * 0.45)); A[1] = add(A[1], mul(t, -h * 0.45)); // 下抹斜
      hexa(painted, A, B, uvc(bl));
    }
  }
  // 套兽：套在仔角梁头上，兽面朝外略向下
  const s = w * 1.9;
  if (q >= 0) {
    const fwd = norm(add(t0, [0, -0.25, 0]));
    const sd2 = norm(cross(fwd, [0, 1, 0])), up = norm(cross(sd2, fwd));
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...sd2).negate(), new THREE.Vector3(...up), new THREE.Vector3(...fwd)).setPosition(...add(tip, mul(fwd, s * 0.22)));
    tile.push(); tile.apply(m); tile.scale(s, s, s);
    const b0 = tile.count;
    tile.merge(taoshouMesh(q));
    for (let i = b0; i < tile.count; i++) tile.A.a.set(aux, i * 4);
    tile.pop();
  } else {
    const t2 = add(tip, mul(d, w * 0.7));
    hexa(tile, sect(tip, t0, w * 1.1, h * 1.1), sect(t2, t0, w * 0.9, h * 0.9), null, aux);
  }
  // 风铎：仔角梁头下的铜铃（钩 + 铃身 + 风摆）
  if (bell) {
    const br = kit.mb('bronze');
    const hb = clamp(w * 1.15, 0.16, 0.3);
    const p = add(add(tip, mul(t0, -w * 1.3)), [0, -h * 0.55, 0]);
    br.push(); br.translate(p[0], p[1], p[2]);
    // 吊钩
    lathe(br, [[0.006, -hb * 0.32], [0.012, -hb * 0.3], [0.012, 0], [0.006, 0.01]], 5, { aux: [0, 0.6, 0, 0] });
    // 铃身（钟形）
    br.translate(0, -hb * 0.32, 0);
    lathe(br, [[0.001, 0], [hb * 0.12, -hb * 0.02], [hb * 0.17, -hb * 0.1], [hb * 0.19, -hb * 0.3], [hb * 0.24, -hb * 0.52], [hb * 0.23, -hb * 0.56], [hb * 0.2, -hb * 0.55]].map(([r, y]) => [r, y]).reverse(), q > 0 ? 12 : 7, { aux: [0.1, 0.7, 0, 0] });
    // 铃舌 + 风摆（薄片，云头形）
    lathe(br, [[0.006, -hb * 0.95], [0.006, -hb * 0.3]], 4, { aux: [0, 0.6, 0, 0] });
    br.translate(0, -hb * 1.18, 0); br.rotateY(Math.atan2(side[0], side[2]));
    extrudeXY(br, [[-hb * 0.12, hb * 0.22], [hb * 0.12, hb * 0.22], [hb * 0.16, 0], [hb * 0.08, -hb * 0.18], [0, -hb * 0.24], [-hb * 0.08, -hb * 0.18], [-hb * 0.16, 0]], [], -0.004, 0.004, { aux: [0.1, 0.7, 0, 0] });
    br.pop();
  }
}
