// 中式屋顶生成器（临时版，arch-cn 就绪后可替换）：庑殿、歇山、硬山/悬山、攒尖；可选卷棚（圆脊）。
// 屋面按"环"参数化：t ∈ [0,1] 自檐口到脊，平面半宽 hx(t)、半深 hz(t)，高度 y(t)（举架：下缓上陡）。
// 翼角：角部按到角点的檐口距离做起翘（抬高）与冲出（外推），前后坡与山坡在戗脊处严格共点。
// 局部坐标：建筑中心为原点，正面朝 +Z。归属：jiuzhou。
import { C } from './materials.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** 网格曲面：自动按 outward 方向定朝向 */
function gridOut(G, mat, pts, uvs, out) {
  const R = pts.length, Cn = pts[0].length;
  const i = Math.floor((R - 1) / 2), j = Math.floor((Cn - 1) / 2);
  const a = pts[Math.min(i + 1, R - 1)][j], b = pts[i][j], c = pts[i][Math.min(j + 1, Cn - 1)];
  const di = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dj = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
  const n = [dj[1] * di[2] - dj[2] * di[1], dj[2] * di[0] - dj[0] * di[2], dj[0] * di[1] - dj[1] * di[0]];
  const flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0;
  G.grid(mat, pts, uvs, { flip });
}
/** 竖直多边形条带（山花）：front/back 轮廓点 [z, y]，底 yb，x 位置；outward ±1 */
function gableFill(G, mat, x, prof, yb, outSign) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [z0, y0] = prof[i], [z1, y1] = prof[i + 1];
    const q = [[x, yb, z0], [x, yb, z1], [x, y1, z1], [x, y0, z0]];
    quadOut(G, mat, q, [outSign, 0, 0]);
  }
}
export function quadOut(G, mat, q, out, uv) {
  const [a, b, c] = q;
  const n = [
    (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
    (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
  ];
  const d = n[0] * out[0] + n[1] * out[1] + n[2] * out[2];
  const u = uv || [[q[0][2] * out[0] + q[0][0], q[0][1]], [q[1][2] * out[0] + q[1][0], q[1][1]], [q[2][2] * out[0] + q[2][0], q[2][1]], [q[3][2] * out[0] + q[3][0], q[3][1]]];
  if (d >= 0) G.quad(mat, q[0], q[1], q[2], q[3], u);
  else G.quad(mat, q[3], q[2], q[1], q[0], [u[3], u[2], u[1], u[0]]);
}

/**
 * 屋顶。
 * @param o.type 'wudian' | 'xieshan' | 'yingshan' | 'xuanshan' | 'cuanjian'
 * @param o.hw o.hd 檐口平面半宽/半深（含出檐）；攒尖用 o.R（角点半径）与 o.sides
 * @param o.y0 檐口高度；o.H 举高（檐口到脊）
 * @param o.juan 卷棚（圆脊，无正脊）
 * @param o.wall [wx, wz] 墙/柱线半宽半深（檐下望板内缘、硬山山墙位置）；攒尖为柱圈半径 o.wallR
 * @param o.soffitY 檐下内缘高度
 * @param o.tile 瓦色 [r,g,b]；o.glazed 琉璃；o.ridge 脊色
 * @param o.upturn 翼角起翘（米）
 * @param o.K 环数（细分）
 * @param o.gableColor 山花/山墙颜色；o.gableMat 'lacquer' | 'plaster'
 */
export function roof(G, M, o) {
  const type = o.type || 'xieshan';
  if (type === 'cuanjian') return roofCuanjian(G, M, o);
  const hw = o.hw, hd = o.hd, y0 = o.y0;
  const H = o.H ?? hd * 0.62;
  const juan = !!o.juan;
  const K = Math.max(4, o.K ?? 8);
  const tile = o.tile || C.tileGray, glz = o.glazed ? 1 : 0;
  const rcol = o.ridge || (o.glazed ? tile.map((v) => v * 0.9) : C.ridgeGray);
  const up = type === 'yingshan' || type === 'xuanshan' ? 0 : (o.upturn ?? clamp(hd * 0.09, 0.35, 1.1));
  const rr = juan ? clamp(hd * 0.07, 0.35, 0.8) : 0;
  const tg = o.tg ?? 0.45;
  const prof = juan ? (t) => 0.55 * t + 0.45 * t * t : (t) => 0.40 * t + 0.60 * t * t;
  const Y = (t) => y0 + H * prof(t);
  const hz = (t) => hd - (hd - rr) * t;
  const chu = 0.5; // 歇山出际
  let hx;
  if (type === 'wudian') { const R = Math.max(hw - hd * 0.95, 0.6); hx = (t) => hw - (hw - R) * t; }
  else if (type === 'xieshan') hx = (t) => (t < tg ? hw - (hd - rr) * t : hw - (hd - rr) * tg);
  else hx = () => hw;
  const gx = type === 'xieshan' ? hx(tg) - chu : hw;
  const hips = type === 'wudian' || type === 'xieshan';
  const Lf = o.Lf ?? clamp(Math.min(hw, hd) * 0.55, 1.4, 5.5);
  const lift = (dc, t) => up * (1 - sstep(0, Lf, dc)) ** 2 * (1 - clamp(t / 0.6, 0, 1)) ** 2;
  const th = o.thick ?? clamp(hd * 0.035, 0.18, 0.42);

  // 行参数：t 采样（下密上疏不必要，均匀即可）+ 卷棚圆脊行
  const ts = [];
  for (let i = 0; i <= K; i++) ts.push(i / K);
  const tsXie = type === 'xieshan' ? mergeT(ts, tg) : ts;
  const arc = [];
  if (juan) for (let k = 1; k <= 4; k++) arc.push((k / 4) * Math.PI / 2);
  const nCols = (len) => Math.max(6, Math.min(40, Math.ceil(len / 1.3))) | 0;
  // 采样 s ∈ [-1,1]：角部加密
  const sCols = (n) => { const a = []; for (let j = 0; j <= n; j++) { const u = j / n * 2 - 1; a.push(Math.sign(u) * Math.abs(u) ** 0.8); } return a; };

  // ---- 前后坡
  for (const sz of [1, -1]) {
    const pts = [], uvs = [];
    const cols = sCols(nCols(2 * hw));
    let v = 0, prev = null;
    const rows = [];
    for (const t of tsXie) rows.push({ t, z: hz(t), y: Y(t) });
    for (const a of arc) rows.push({ t: 1, z: rr * Math.cos(a), y: Y(1) + rr * 0.55 * Math.sin(a) });
    for (const r of rows) {
      const row = [], urow = [];
      const half = hx(r.t);
      for (const s of cols) {
        const dc = (1 - Math.abs(s)) * half;
        const L = hips ? lift(dc, r.t) : 0;
        const x = s * half + Math.sign(s) * L * 0.55, z = (r.z + L * 0.55) * sz;
        row.push([x, r.y + L, z]);
        urow.push([s * half, 0]);
      }
      if (prev) v += Math.hypot(r.z - prev.z, r.y - prev.y);
      for (const u of urow) u[1] = v;
      prev = r;
      pts.push(row); uvs.push(urow);
    }
    G.color = tile; G.mode = glz;
    gridOut(G, M.tile, pts, uvs, [0, 1, sz]);
    eaveEdge(G, M, pts[0], th, [0, 0, sz], rcol);
    if (o.wall) soffit(G, M, pts[0], th, cols.map((s) => [s * o.wall[0], o.soffitY, o.wall[1] * sz]), [0, -1, 0]);
    // 垂脊 / 戗脊
    G.color = rcol; G.mode = glz;
    const rw = clamp(hd * 0.04, 0.2, 0.42), rh = rw * 0.9;
    if (type === 'xieshan' || type === 'yingshan' || type === 'xuanshan') {
      for (const sx of [1, -1]) {
        const j = sx > 0 ? cols.length - 1 : 0;
        const line = [];
        for (let i = 0; i < rows.length; i++) if (type !== 'xieshan' || rows[i].t >= tg - 1e-6) line.push(pts[i][j]);
        const inset = type === 'xieshan' ? 0.25 : 0.12;
        G.sweep(M.ridge, line.map((p) => [p[0] - sx * inset, p[1] - 0.02, p[2]]), rw, rh);
      }
    }
    if (hips) {
      for (const sx of [1, -1]) {
        const j = sx > 0 ? cols.length - 1 : 0;
        const line = [];
        for (let i = 0; i < rows.length; i++) if (type === 'wudian' || rows[i].t <= tg + 1e-6) line.push(pts[i][j]);
        G.sweep(M.ridge, line.map((p) => [p[0], p[1] - 0.02, p[2]]), rw * 1.1, rh * 1.1);
        // 仙人走兽：戗脊端部的小兽
        const nb = o.beasts ?? 0;
        for (let k = 0; k < nb; k++) {
          const p = line[0], q = line[1];
          const f = 0.25 + k * 0.45 / Math.max(1, nb);
          const bx = p[0] + (q[0] - p[0]) * f, by = p[1] + (q[1] - p[1]) * f, bz = p[2] + (q[2] - p[2]) * f;
          G.box(M.ridge, bx, bz, rw * 0.35, rw * 0.35, by + rh, by + rh + rw * 0.9);
        }
      }
    }
  }

  // ---- 山面（庑殿、歇山的下段）
  if (hips) {
    for (const sx of [1, -1]) {
      const rows = [];
      for (const t of tsXie) if (type === 'wudian' || t <= tg + 1e-6) rows.push(t);
      if (type === 'wudian' && juan) rows.push(1);
      const cols = sCols(nCols(2 * hd));
      const pts = [], uvs = [];
      let v = 0, prevT = null;
      for (const t of rows) {
        const row = [], urow = [];
        const half = hz(t), X = hx(t);
        for (const s of cols) {
          const dc = (1 - Math.abs(s)) * half;
          const L = lift(dc, t);
          row.push([(X + L * 0.55) * sx, Y(t) + L, s * half + Math.sign(s) * L * 0.55]);
          urow.push([s * half, 0]);
        }
        if (prevT !== null) v += Math.hypot(hx(prevT) - X, Y(t) - Y(prevT));
        for (const u of urow) u[1] = v;
        prevT = t;
        pts.push(row); uvs.push(urow);
      }
      G.color = tile; G.mode = glz;
      gridOut(G, M.tile, pts, uvs, [sx, 1, 0]);
      eaveEdge(G, M, pts[0], th, [sx, 0, 0], rcol);
      if (o.wall) soffit(G, M, pts[0], th, cols.map((s) => [o.wall[0] * sx, o.soffitY, s * o.wall[1]]), [0, -1, 0]);
    }
  }

  // ---- 山花 / 山墙
  if (type !== 'wudian') {
    const tgable = type === 'xieshan' ? tg : 0;
    const prof2 = [];
    const tsF = tsXie.filter((t) => t >= tgable - 1e-6);
    for (const t of tsF) prof2.push([hz(t), Y(t) - th * 0.6]);
    for (const a of arc) prof2.push([rr * Math.cos(a), Y(1) + rr * 0.55 * Math.sin(a) - th * 0.6]);
    const full = prof2.concat(prof2.slice().reverse().map(([z, y]) => [-z, y]));
    const yb = type === 'xieshan' ? Y(tg) : y0 - th;
    const gm = o.gableMat === 'plaster' ? M.plaster : (o.gableMat === 'brick' ? M.brick : M.lacquer);
    G.color = o.gableColor || (type === 'xieshan' ? C.redDark : C.white); G.mode = 0;
    for (const sx of [1, -1]) {
      const x = sx * (type === 'xieshan' ? gx : gx - 0.08);
      gableFill(G, gm, x, full, yb, sx);
      if (type === 'xieshan') {
        // 博缝板：沿山花上沿的朱红/深色板
        G.color = C.redDark;
        const line = full.map(([z, y]) => [x + sx * 0.06, y - 0.3, z]);
        G.sweep(M.lacquer, line, 0.1, 0.42);
        // 博脊：山花底部的小脊
        G.color = rcol; G.mode = glz;
        G.beam(M.ridge, [x + sx * 0.25, yb + 0.1, -hz(tg) * 0.98], [x + sx * 0.25, yb + 0.1, hz(tg) * 0.98], 0.6, 0.28);
        G.color = C.redDark; G.mode = 0;
      }
    }
  }

  // ---- 正脊与吻兽
  if (!juan) {
    const R = hx(1) - (type === 'xieshan' ? 0.15 : 0.05);
    const rh = clamp(hd * 0.07, 0.35, 0.95), rw = clamp(hd * 0.045, 0.25, 0.55);
    G.color = rcol; G.mode = glz;
    G.beam(M.ridge, [-R, Y(1) + rh * 0.4, 0], [R, Y(1) + rh * 0.4, 0], rw, rh);
    G.beam(M.ridge, [-R, Y(1) + rh * 0.95, 0], [R, Y(1) + rh * 0.95, 0], rw * 1.15, rh * 0.18);
    if (o.wenshou !== false) {
      for (const sx of [1, -1]) {
        const x = sx * R;
        const wh = rh * 1.9;
        G.box(M.ridge, x - sx * rw * 0.2, 0, rw * 0.7, rw * 0.55, Y(1), Y(1) + rh + wh);
        // 吻尾卷向内侧
        G.beam(M.ridge, [x - sx * rw * 0.1, Y(1) + rh + wh, 0], [x - sx * rw * 1.6, Y(1) + rh + wh * 0.72, 0], rw * 0.7, rw * 0.7);
      }
    }
  }
  return { top: Y(1), gx };
}

function mergeT(ts, tg) { const a = ts.filter((t) => Math.abs(t - tg) > 0.03); a.push(tg); return a.sort((p, q) => p - q); }

/** 檐口：连檐与瓦头（沿 row 竖直下垂 th） */
function eaveEdge(G, M, row, th, out, rcol) {
  const pts = [row.map((p) => [p[0], p[1] - th, p[2]]), row.map((p) => [p[0], p[1] + 0.02, p[2]])];
  const uvs = [row.map((p) => [p[0] + p[2], 0]), row.map((p) => [p[0] + p[2], th])];
  G.color = rcol.map((v) => v * 0.8);
  gridOut(G, M.ridge, pts, uvs, out);
}
/** 檐下望板：檐口下沿 → 墙线 */
function soffit(G, M, row, th, inner, out) {
  const outer = row.map((p) => [p[0], p[1] - th, p[2]]);
  const pts = [inner, outer];
  const uvs = [inner.map((p, j) => [Math.hypot(row[j][0], row[j][2]) * 0 + (row[j][0] + row[j][2]), Math.hypot(outer[j][0] - p[0], outer[j][2] - p[2])]), outer.map((p) => [p[0] + p[2], 0])];
  G.color = [1, 1, 1]; G.mode = 0;
  gridOut(G, M.soffit, pts, uvs, out);
}

/** 攒尖（正多边形）：o.R 角点半径，o.sides，o.wallR 柱圈半径 */
function roofCuanjian(G, M, o) {
  const n = o.sides || 4, R = o.R, y0 = o.y0, H = o.H ?? R * 0.95;
  const K = Math.max(5, o.K ?? 8);
  const tile = o.tile || C.tileGray, glz = o.glazed ? 1 : 0;
  const rcol = o.ridge || (o.glazed ? tile.map((v) => v * 0.9) : C.ridgeGray);
  const up = o.upturn ?? clamp(R * 0.12, 0.3, 0.9);
  const off = o.rot ?? Math.PI / n;
  const corner = (k) => { const a = off + (k / n) * Math.PI * 2; return [Math.sin(a), Math.cos(a)]; };
  // 攒尖举高曲线更陡
  const prof = (t) => 0.30 * t + 0.70 * t * t;
  const Y = (t) => y0 + H * prof(t);
  const Lf = clamp(R * Math.sin(Math.PI / n) * 0.9, 0.8, 3.5);
  const lift = (dc, t) => up * (1 - sstep(0, Lf, dc)) ** 2 * (1 - clamp(t / 0.65, 0, 1)) ** 2;
  const th = clamp(R * 0.05, 0.14, 0.3);
  const edgeHalf = R * Math.sin(Math.PI / n);
  const cols = []; const nc = 10; for (let j = 0; j <= nc; j++) { const u = j / nc * 2 - 1; cols.push(Math.sign(u) * Math.abs(u) ** 0.8); }
  G.color = rcol; G.mode = glz;
  const rw = clamp(R * 0.06, 0.14, 0.32);
  for (let k = 0; k < n; k++) {
    const c0 = corner(k), c1 = corner(k + 1);
    const mid = [(c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2];
    const pts = [], uvs = [];
    let v = 0;
    for (let i = 0; i <= K; i++) {
      const t = i / K * 0.985; const r = R * (1 - t);
      const row = [], urow = [];
      for (const s of cols) {
        const f = (s + 1) / 2;
        const px = (c0[0] + (c1[0] - c0[0]) * f) * r, pz = (c0[1] + (c1[1] - c0[1]) * f) * r;
        const dc = (1 - Math.abs(s)) * edgeHalf * (1 - t);
        const L = lift(dc, t);
        const cc = s < 0 ? c0 : c1;
        row.push([px + cc[0] * L * 0.55, Y(t) + L, pz + cc[1] * L * 0.55]);
        urow.push([s * edgeHalf, 0]);
      }
      if (i > 0) v += Math.hypot(R / K, Y(t) - Y((i - 1) / K * 0.985));
      for (const u of urow) u[1] = v;
      pts.push(row); uvs.push(urow);
    }
    G.color = tile; G.mode = glz;
    gridOut(G, M.tile, pts, uvs, [mid[0], 1, mid[1]]);
    eaveEdge(G, M, pts[0], th, [mid[0], 0, mid[1]], rcol);
    if (o.wallR) {
      const inner = cols.map((s) => { const f = (s + 1) / 2; return [(c0[0] + (c1[0] - c0[0]) * f) * o.wallR, o.soffitY, (c0[1] + (c1[1] - c0[1]) * f) * o.wallR]; });
      soffit(G, M, pts[0], th, inner, [0, -1, 0]);
    }
    // 角脊
    G.color = rcol; G.mode = glz;
    G.sweep(M.ridge, pts.map((row) => row[cols.length - 1]).map((p) => [p[0], p[1] - 0.02, p[2]]), rw, rw * 0.9);
  }
  // 宝顶
  const top = Y(0.985);
  G.color = o.finial || [0.75, 0.55, 0.2]; G.mode = 0;
  const s = clamp(R * 0.11, 0.25, 0.7);
  G.lathe(o.finialMat === 'tile' ? M.ridge : M.gold, 0, 0, [[s * 0.9, top - 0.1], [s * 1.0, top + s * 0.3], [s * 0.55, top + s * 0.6], [s * 0.75, top + s * 1.2], [s * 0.6, top + s * 1.7], [0.02, top + s * 2.3]], 10);
  return { top };
}
