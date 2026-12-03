// 九州景区的建筑构件（临时版，arch-cn 就绪后按其 API 替换）：殿/堂/轩、亭、楼、游廊、院墙、门、栏杆、
// 台基踏跺、铺装、石拱桥、曲桥。全部写入 Geo 累加器（局部坐标：建筑中心为原点，正面 +Z，y=0 为室外地坪）。
// 归属：jiuzhou。
import { C } from './materials.js';
import { roof, quadOut } from './roof.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 开间：n（奇数）间，明间宽 mb，向两侧按 dec 递减。返回柱 x 坐标（自左至右） */
export function bayXs(n, mb, dec = 0.9) {
  const w = [];
  const half = (n - 1) / 2;
  for (let i = -half; i <= half; i++) w.push(mb * dec ** Math.abs(i));
  const total = w.reduce((a, b) => a + b, 0);
  const xs = [-total / 2];
  for (const b of w) xs.push(xs[xs.length - 1] + b);
  return xs;
}
function spanXs(a, b, step) {
  const n = Math.max(1, Math.round((b - a) / step));
  const xs = []; for (let i = 0; i <= n; i++) xs.push(a + (b - a) * (i / n));
  return xs;
}

// ------------------------------------------------------------------ 台基与踏跺
/**
 * 台基：半宽 hw、半深 hd、高 h；stone 阶条石外沿；body 'stone' | 'brick'
 */
export function platform(G, M, hw, hd, h, { body = 'stone', top = 'paving', edge = 0.45, below = 1.2, color } = {}) {
  G.mode = 0;
  // 台帮（陡板）
  G.color = color || (body === 'brick' ? C.brick : C.stoneGray);
  G.box(body === 'brick' ? M.brick : M.stone, 0, 0, hw, hd, -below, h - 0.18, { top: false });
  // 阶条石（外圈）
  G.color = C.marble.map((v) => v * 0.88);
  G.mode = 1;
  G.box(M.stone, 0, hd - edge / 2, hw + 0.04, edge / 2, h - 0.18, h);
  G.box(M.stone, 0, -hd + edge / 2, hw + 0.04, edge / 2, h - 0.18, h);
  G.box(M.stone, hw - edge / 2, 0, edge / 2, hd - edge, h - 0.18, h, { sides: 'ew' });
  G.box(M.stone, -hw + edge / 2, 0, edge / 2, hd - edge, h - 0.18, h, { sides: 'ew' });
  // 土衬石（底边一圈略宽的石条）
  G.mode = 0;
  G.color = C.stoneGray.map((v) => v * 0.9);
  G.box(M.stone, 0, 0, hw + 0.12, hd + 0.12, -0.3, 0.06, { top: false });
  if (top) {
    G.color = C.pave.map((v) => v * 1.25); G.mode = 0;
    G.quad(M.paving, [-hw + edge, h - 0.03, hd - edge], [hw - edge, h - 0.03, hd - edge], [hw - edge, h - 0.03, -hd + edge], [-hw + edge, h - 0.03, -hd + edge],
      [[-hw + edge, hd - edge], [hw - edge, hd - edge], [hw - edge, -hd + edge], [-hw + edge, -hd + edge]]);
  }
}

/** 踏跺：在局部 (x, z) 处、朝向 dir（+1 = +Z 方向下行），宽 w，自高 h 下到 0 */
export function steps(G, M, x, z, w, h, { dir = 1, axis = 'z', chuidai = true } = {}) {
  const n = Math.max(1, Math.round(h / 0.15));
  const rise = h / n, run = 0.32;
  G.color = C.marble.map((v) => v * 0.85); G.mode = 1;
  for (let i = 0; i < n; i++) {
    const y1 = h - i * rise;
    const d0 = i * run, d1 = (i + 1) * run;
    const c = (d0 + d1) / 2;
    if (axis === 'z') G.box(M.stone, x, z + dir * c, w / 2, run / 2 + 0.01, y1 - rise - (i === n - 1 ? 0.3 : 0), y1, { sides: dir > 0 ? 'sew' : 'new' });
    else G.box(M.stone, x + dir * c, z, run / 2 + 0.01, w / 2, y1 - rise - (i === n - 1 ? 0.3 : 0), y1, { sides: dir > 0 ? 'nse' : 'nsw' });
  }
  if (chuidai) {
    // 垂带：踏跺两侧的斜石
    const L = n * run;
    G.color = C.marble.map((v) => v * 0.8);
    for (const s of [-1, 1]) {
      if (axis === 'z') {
        const xx = x + s * (w / 2 + 0.22);
        G.beam(M.stone, [xx, h - 0.15, z], [xx, 0.05, z + dir * L], 0.44, 0.3);
        G.box(M.stone, xx, z + dir * L / 2, 0.22, L / 2, -0.2, 0.12, { top: false });
        quadOut(G, M.stone, [[xx - 0.22, 0, z], [xx - 0.22, h - 0.15, z], [xx - 0.22, 0.05, z + dir * L], [xx - 0.22, 0, z + dir * L]], [-1, 0, 0]);
        quadOut(G, M.stone, [[xx + 0.22, 0, z], [xx + 0.22, h - 0.15, z], [xx + 0.22, 0.05, z + dir * L], [xx + 0.22, 0, z + dir * L]], [1, 0, 0]);
      } else {
        const zz = z + s * (w / 2 + 0.22);
        G.beam(M.stone, [x, h - 0.15, zz], [x + dir * L, 0.05, zz], 0.44, 0.3);
      }
    }
  }
  G.mode = 0;
}

// ------------------------------------------------------------------ 栏杆
/**
 * 栏杆：沿折线 pts（局部 [x, y, z]），style 'stone'（望柱栏板）| 'wood'（朱红寻杖栏杆）| 'bench'（坐凳栏杆）| 'white'（白色花栏）
 */
export function railing(G, M, pts, { style = 'stone', h, color } = {}) {
  const H = h ?? (style === 'stone' ? 1.0 : style === 'bench' ? 0.5 : 0.95);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (L < 0.05) continue;
    const n = Math.max(1, Math.round(L / (style === 'stone' ? 1.5 : 1.8)));
    const tx = (b[0] - a[0]) / L, tz = (b[2] - a[2]) / L;
    for (let k = 0; k <= n; k++) {
      if (k === 0 && i > 0) continue;
      const f = k / n;
      const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, z = a[2] + (b[2] - a[2]) * f;
      if (style === 'stone') {
        G.color = C.marble; G.mode = 1;
        G.box(M.stone, x, z, 0.11, 0.11, y, y + H + 0.25);
        G.lathe(M.stone, x, z, [[0.12, y + H + 0.25], [0.13, y + H + 0.33], [0.07, y + H + 0.45], [0.0, y + H + 0.5]], 6);
      } else {
        G.color = color || (style === 'white' ? C.white : C.red); G.mode = 0;
        G.box(M.lacquer, x, z, 0.07, 0.07, y, y + H + 0.1);
      }
    }
    // 扶手 / 栏板
    const y0a = a[1], y0b = b[1];
    if (style === 'stone') {
      G.color = C.marble; G.mode = 1;
      G.beam(M.stone, [a[0], y0a + H * 0.82, a[2]], [b[0], y0b + H * 0.82, b[2]], 0.12, 0.12, { ends: false });
      // 栏板（双面）
      const t = 0.08;
      G.beam(M.stone, [a[0], y0a + H * 0.36, a[2]], [b[0], y0b + H * 0.36, b[2]], t, H * 0.62, { ends: false });
      G.beam(M.stone, [a[0], y0a + 0.04, a[2]], [b[0], y0b + 0.04, b[2]], 0.3, 0.12, { ends: false });
    } else if (style === 'bench') {
      G.color = color || C.red; G.mode = 0;
      G.beam(M.lacquer, [a[0], y0a + H, a[2]], [b[0], y0b + H, b[2]], 0.4, 0.07, { ends: false });
      G.color = C.green;
      G.beam(M.lacquer, [a[0], y0a + H * 0.5, a[2]], [b[0], y0b + H * 0.5, b[2]], 0.05, H * 0.8, { ends: false });
    } else {
      G.color = color || (style === 'white' ? C.white : C.red); G.mode = 0;
      G.beam(M.lacquer, [a[0], y0a + H, a[2]], [b[0], y0b + H, b[2]], 0.1, 0.08, { ends: false });
      G.beam(M.lacquer, [a[0], y0a + 0.12, a[2]], [b[0], y0b + 0.12, b[2]], 0.1, 0.08, { ends: false });
      // 棂格花板（双面面板）
      const nx = -tz, nz = tx, off = 0.015;
      const pc = style === 'white' ? [0.55, 0.55, 0.52] : (color || C.red).map((v) => v * 0.55);
      G.color = pc; G.mode = 4;
      for (const s of [1, -1]) {
        const q = [[a[0] + nx * off * s, y0a + 0.18, a[2] + nz * off * s], [b[0] + nx * off * s, y0b + 0.18, b[2] + nz * off * s],
          [b[0] + nx * off * s, y0b + H - 0.06, b[2] + nz * off * s], [a[0] + nx * off * s, y0a + H - 0.06, a[2] + nz * off * s]];
        const nP = Math.max(1, Math.round(L / 1.2)); const uv = [[0, 0], [nP, 0], [nP, 1], [0, 1]];
        quadOut(G, M.panel, q, [nx * s, 0, nz * s], uv);
      }
      G.mode = 0;
    }
  }
}

// ------------------------------------------------------------------ 殿堂
/**
 * 单体建筑（殿、堂、轩、厢房、门殿）。
 * s.n 开间数；s.mb 明间宽；s.dec 递减；s.d 进深（前后檐柱距）；s.colH 檐柱高；s.platH 台基高；
 * s.porch 前廊深（0 = 无廊）；s.back 'wall' | 'windows'；s.front 'doors' | 'windows' | 'mixed' | 'gate' | 'open'
 * s.roof 类型；s.juan 卷棚；s.tile 瓦色；s.glazed；s.dougong 斗拱；s.balustrade 台基栏杆；
 * s.steps 'front' | 'both' | 'triple' | 'none'；s.colColor 柱色；s.paint 彩画 mode；s.sideWalls 'wall' | 'open'
 * 返回 { hw, hd, eaveY, top, plat: [hw, hd] }
 */
export function hall(G, M, s) {
  const xs = s.xs || bayXs(s.n || 5, s.mb || 3.6, s.dec ?? 0.9);
  const W = xs[xs.length - 1], D = s.d / 2;
  const colH = s.colH ?? clamp((s.mb || 3.6) * 0.85, 2.8, 6.5);
  const platH = s.platH ?? 0.6;
  const dg = s.dougong ? clamp(colH * 0.16, 0.55, 1.1) : 0;
  const oh = s.overhang ?? (colH * 0.28 + dg * 0.8 + 0.3);
  const pm = s.platMargin ?? clamp(oh * 0.65, 0.6, 2.4);
  const det = s.detail ?? 1;
  const colR = s.colR ?? clamp(colH * 0.055, 0.14, 0.36);
  const colColor = s.colColor || C.red;
  const porch = s.porch ?? 0;
  const beamH = clamp(colH * 0.1, 0.3, 0.65);
  const y0 = platH;
  const yTop = y0 + colH;

  // 台基
  const pw = W + pm, pd = D + pm;
  if (!s.noPlatform) platform(G, M, pw, pd, platH, { body: s.platBody || (platH > 0.9 ? 'stone' : 'brick') });
  if (s.balustrade) {
    const r = 0.25, mi = (xs.length - 2) / 2, gap = (xs[mi + 1] - xs[mi]) / 2 + 0.6;
    const L = [[-gap, platH, pd - r], [-pw + r, platH, pd - r], [-pw + r, platH, -pd + r], [pw - r, platH, -pd + r], [pw - r, platH, pd - r], [gap, platH, pd - r]];
    if (s.steps === 'triple') {
      const g2 = Math.abs(xs[1] - xs[2]) / 2 + 0.6;
      const xL = (xs[1] + xs[2]) / 2, xR = (xs[xs.length - 2] + xs[xs.length - 3]) / 2;
      railing(G, M, [[-gap, platH, pd - r], [xL + g2, platH, pd - r]], { style: 'stone' });
      railing(G, M, [[xL - g2, platH, pd - r], [-pw + r, platH, pd - r], [-pw + r, platH, -pd + r], [pw - r, platH, -pd + r], [pw - r, platH, pd - r], [xR + g2, platH, pd - r]], { style: 'stone' });
      railing(G, M, [[xR - g2, platH, pd - r], [gap, platH, pd - r]], { style: 'stone' });
    } else railing(G, M, L, { style: 'stone' });
  }
  // 踏跺
  if (!s.noPlatform && platH > 0.12 && s.steps !== 'none') {
    const mi = (xs.length - 2) / 2, mb = xs[mi + 1] - xs[mi];
    const sw = s.stepW ?? mb * 0.95;
    steps(G, M, 0, pd, sw, platH, { dir: 1 });
    if (s.steps === 'both') steps(G, M, 0, -pd, sw, platH, { dir: -1 });
    if (s.steps === 'triple' && xs.length > 5) {
      for (const k of [1, xs.length - 3]) {
        const cx = (xs[k] + xs[k + 1]) / 2;
        steps(G, M, cx, pd, (xs[k + 1] - xs[k]) * 0.8, platH, { dir: 1 });
      }
    }
  }

  // 柱网：前后檐柱 + 两山柱
  const depthN = s.depthN ?? Math.max(1, Math.round(s.d / 3.2));
  const zs = spanXs(-D, D, s.d / depthN);
  const cols = [];
  for (const x of xs) { cols.push([x, D]); cols.push([x, -D]); }
  for (const z of zs.slice(1, -1)) { cols.push([-W, z]); cols.push([W, z]); }
  const seg = det >= 1 ? 12 : 8;
  G.mode = 0;
  for (const [x, z] of cols) {
    G.color = colColor;
    G.cyl(M.lacquer, x, z, y0, yTop, colR, colR * 0.9, seg, { top: false });
    // 柱顶石（古镜）
    G.color = C.marble.map((v) => v * 0.8); G.mode = 1;
    G.cyl(M.stone, x, z, y0 - 0.02, y0 + 0.1, colR * 1.45, colR * 1.25, seg);
    G.mode = 0;
  }
  // 前廊：廊内金柱线（装修所在）
  const fz = D - porch;
  const bz = -D + (s.backPorch || 0);
  if (porch > 0) {
    for (const x of xs) { G.color = colColor; G.cyl(M.lacquer, x, fz, y0, yTop, colR * 0.95, colR * 0.88, seg, { top: false }); }
    // 廊下：檐柱间的倒挂楣子 / 坐凳
    if (s.front !== 'open') {
      G.color = C.green;
      for (let i = 0; i < xs.length - 1; i++) {
        const a = xs[i] + colR, b = xs[i + 1] - colR;
        G.box(M.lacquer, (a + b) / 2, D, (b - a) / 2, 0.04, yTop - beamH - 0.45, yTop - beamH, { top: false });
      }
    }
  }

  // 墙与装修
  const panelTop = yTop - beamH;
  const wallT = s.wallT ?? 0.42;
  const front = s.front || 'mixed';
  const mid = (xs.length - 1) / 2;
  const facade = (z, dir, kind) => {
    for (let i = 0; i < xs.length - 1; i++) {
      const a = xs[i] + colR * 0.8, b = xs[i + 1] - colR * 0.8;
      const bw = b - a;
      const center = Math.abs(i + 0.5 - mid) < 0.6;
      let k = kind;
      if (kind === 'mixed') k = Math.abs(i + 0.5 - mid) < 1.6 ? 'doors' : 'windows';
      if (kind === 'gate') k = center || Math.abs(i + 0.5 - mid) < 1.6 && xs.length > 6 ? 'gate' : 'wallred';
      const zz = z + dir * 0.05;
      const leaves = Math.max(2, Math.round(bw / 0.95));
      if (k === 'doors' || k === 'gate') {
        G.color = k === 'gate' ? C.red : (s.panelColor || C.red); G.mode = k === 'gate' ? 2 : 0;
        const top = k === 'gate' ? panelTop - 0.5 : panelTop;
        const nL = k === 'gate' ? 2 : leaves;
        quadOut(G, M.panel, [[a, y0, zz], [b, y0, zz], [b, top, zz], [a, top, zz]], [0, 0, dir], dir > 0 ? [[0, 0], [nL, 0], [nL, 1], [0, 1]] : [[nL, 0], [0, 0], [0, 1], [nL, 1]]);
        if (k === 'gate') {
          G.color = C.redDark; G.mode = 0;
          quadOut(G, M.plaster, [[a, top, zz], [b, top, zz], [b, panelTop, zz], [a, panelTop, zz]], [0, 0, dir]);
        }
        // 门内暗部（门槛）
        G.color = C.wood; G.mode = 0;
        G.box(M.lacquer, (a + b) / 2, zz, bw / 2, 0.08, y0, y0 + 0.18);
      } else if (k === 'windows') {
        const sill = y0 + Math.min(0.95, colH * 0.27);
        G.color = C.brick; G.mode = 0;
        G.box(M.brick, (a + b) / 2, z, bw / 2, 0.2, y0, sill);
        G.color = C.marble.map((v) => v * 0.8); G.mode = 1;
        G.box(M.stone, (a + b) / 2, z, bw / 2, 0.24, sill - 0.06, sill);
        G.color = s.panelColor || C.red; G.mode = s.window === 'zhizhai' ? 3 : 1;
        quadOut(G, M.panel, [[a, sill, zz], [b, sill, zz], [b, panelTop, zz], [a, panelTop, zz]], [0, 0, dir], dir > 0 ? [[0, 0], [leaves, 0], [leaves, 1], [0, 1]] : [[leaves, 0], [0, 0], [0, 1], [leaves, 1]]);
      } else if (k === 'wallred') {
        G.color = C.wallRed; G.mode = 1;
        G.box(M.plaster, (a + b) / 2, z, bw / 2 + colR * 0.8, wallT / 2, y0, panelTop, { top: false });
      } else if (k === 'wall') {
        G.color = C.brick; G.mode = 0;
        G.box(M.brick, (a + b) / 2, z, bw / 2 + colR * 0.8, wallT / 2 + 0.03, y0, y0 + 1.0, { top: true });
        G.color = s.wallColor || C.white; G.mode = 0;
        G.box(M.plaster, (a + b) / 2, z, bw / 2 + colR * 0.8, wallT / 2, y0 + 1.0, panelTop + 0.02, { top: false });
      }
    }
    // 装修背后的暗室内（防止透光看穿）
    if (kind !== 'open') {
      G.color = [0.03, 0.025, 0.02]; G.mode = 0;
      quadOut(G, M.dark, [[xs[0], y0, z - dir * 0.3], [xs[xs.length - 1], y0, z - dir * 0.3], [xs[xs.length - 1], panelTop, z - dir * 0.3], [xs[0], panelTop, z - dir * 0.3]], [0, 0, dir]);
    }
  };
  if (front !== 'open') facade(fz, 1, front);
  if (s.back !== 'open') facade(bz, -1, s.back || 'wall');
  // 山墙
  if (s.sideWalls !== 'open') {
    for (const sx of [-1, 1]) {
      const z0 = bz, z1 = porch > 0 && s.sideWalls !== 'full' ? fz : D;
      const zc = (z0 + z1) / 2, hz = (z1 - z0) / 2 + colR * 0.5;
      G.color = C.brick; G.mode = 0;
      G.box(M.brick, sx * W, zc, wallT / 2 + 0.04, hz, y0, y0 + 1.0, { top: true });
      G.color = s.wallColor || C.white; G.mode = 0;
      G.box(M.plaster, sx * W, zc, wallT / 2, hz, y0 + 1.0, panelTop + 0.02, { top: false });
      if (s.sideWindows) {
        G.color = s.panelColor || C.red; G.mode = 1;
        const zz = sx * (W + wallT / 2 + 0.01);
        quadOut(G, M.panel, [[zz, y0 + 1.1, zc - 0.8], [zz, y0 + 1.1, zc + 0.8], [zz, panelTop - 0.3, zc + 0.8], [zz, panelTop - 0.3, zc - 0.8]], [sx, 0, 0], [[0, 0], [2, 0], [2, 1], [0, 1]]);
      }
    }
  }
  // 额枋（彩画）
  G.color = [1, 1, 1]; G.mode = s.paint ?? 0;
  const by = yTop - beamH / 2;
  G.beam(M.paint, [xs[0] - 0.2, by - beamH / 2, D], [W + 0.2, by - beamH / 2, D], 0.3, beamH);
  G.beam(M.paint, [xs[0] - 0.2, by - beamH / 2, -D], [W + 0.2, by - beamH / 2, -D], 0.3, beamH);
  G.beam(M.paint, [-W, by - beamH / 2, -D - 0.2], [-W, by - beamH / 2, D + 0.2], 0.3, beamH);
  G.beam(M.paint, [W, by - beamH / 2, -D - 0.2], [W, by - beamH / 2, D + 0.2], 0.3, beamH);
  if (porch > 0) G.beam(M.paint, [xs[0], by - beamH / 2, fz], [W, by - beamH / 2, fz], 0.28, beamH);
  // 雀替：柱头两侧的小托木
  if (det >= 0.5 && s.queti !== false) {
    G.color = C.red; G.mode = 0;
    for (let i = 0; i < xs.length; i++) {
      for (const sd of [-1, 1]) {
        if ((i === 0 && sd < 0) || (i === xs.length - 1 && sd > 0)) continue;
        const x = xs[i];
        G.beam(M.lacquer, [x + sd * colR, yTop - beamH - 0.12, D], [x + sd * (colR + 0.7), yTop - beamH - 0.02, D], 0.12, 0.22);
      }
    }
  }
  // 平板枋 + 斗拱
  let eaveBase = yTop;
  if (dg > 0) {
    G.color = [1, 1, 1]; G.mode = 2;
    const pl = 0.16;
    G.box(M.paint, 0, 0, W + 0.25, D + 0.25, yTop, yTop + pl, { top: false });
    G.box(M.paint, 0, 0, W + 0.1, D + 0.1, yTop + pl, yTop + dg, { top: false });
    const step = 1.05;
    const ring = [];
    for (const x of spanXs(-W, W, step)) { ring.push([x, D, 0, 1]); ring.push([x, -D, 0, -1]); }
    for (const z of spanXs(-D, D, step).slice(1, -1)) { ring.push([W, z, 1, 0]); ring.push([-W, z, -1, 0]); }
    G.color = [1, 1, 1];
    for (const [x, z, ox, oz] of ring) {
      for (let k = 0; k < 3; k++) {
        const out = 0.12 + k * dg * 0.28, yb = yTop + pl + k * (dg - pl) / 3, yt = yb + (dg - pl) / 3 * 0.85;
        const cx = x + ox * out * 0.5, cz = z + oz * out * 0.5;
        const hx = ox ? out * 0.5 + 0.1 : 0.12 + k * 0.08, hz = oz ? out * 0.5 + 0.1 : 0.12 + k * 0.08;
        G.box(M.paint, cx, cz, hx, hz, yb, yt);
      }
    }
    eaveBase = yTop + dg;
  } else {
    // 檩垫枋（小式）
    G.color = [1, 1, 1]; G.mode = s.paint ?? 0;
    G.box(M.paint, 0, 0, W + 0.15, D + 0.15, yTop, yTop + 0.22, { top: false });
    eaveBase = yTop + 0.22;
  }

  // 屋顶
  const rt = s.roof || 'xieshan';
  const eaveY = eaveBase + 0.25;
  if (rt === 'none' || rt === 'pent') return { hw: W, hd: D, plat: [pw, pd], eaveY, top: eaveY, platH, xs, colH };
  const hwE = rt === 'yingshan' ? W + wallT / 2 + 0.05 : W + oh;
  const r = roof(G, M, {
    type: rt, juan: s.juan, hw: hwE, hd: D + oh, y0: eaveY,
    H: s.roofH ?? (D + oh) * (s.juan ? 0.5 : 0.64), tile: s.tile, glazed: s.glazed, ridge: s.ridgeColor,
    wall: [W, D], soffitY: eaveBase, K: det >= 1 ? 10 : 7, upturn: s.upturn, beasts: s.beasts,
    gableColor: s.gableColor, gableMat: rt === 'yingshan' ? 'plaster' : 'lacquer',
  });
  // 硬山：山墙一直砌到屋面（墀头）
  if (rt === 'yingshan') {
    for (const sx of [-1, 1]) {
      G.color = s.wallColor || C.white; G.mode = 0;
      G.box(M.plaster, sx * W, 0, wallT / 2, D + oh * 0.4, panelTop, eaveY, { top: false });
      G.color = C.brick;
      for (const sz of [-1, 1]) G.box(M.brick, sx * W, sz * (D + oh * 0.4 - 0.25), wallT / 2 + 0.05, 0.3, eaveY - 0.5, eaveY + 0.05);
    }
  }
  return { hw: W, hd: D, plat: [pw, pd], eaveY, top: r.top, platH, xs, colH };
}

// ------------------------------------------------------------------ 亭
/** 亭：sides 4/6/8；R 柱圈半径；双层檐 s.double */
export function pavilion(G, M, s) {
  const n = s.sides || 4, R = s.R || 2.2;
  const colH = s.colH ?? R * 1.25 + 0.8;
  const platH = s.platH ?? 0.45;
  const off = Math.PI / n;
  const corner = (k, r) => { const a = off + (k / n) * Math.PI * 2; return [Math.sin(a) * r, Math.cos(a) * r]; };
  const colR = s.colR ?? clamp(R * 0.06, 0.1, 0.18);
  // 台基（多边形）
  const pr = R + (s.platMargin ?? 0.8);
  if (!s.noPlatform) {
    const ring = []; for (let k = 0; k < n; k++) ring.push(corner(k, pr / Math.cos(Math.PI / n) * Math.cos(Math.PI / n)));
    G.color = C.marble.map((v) => v * 0.85); G.mode = 1;
    G.poly(M.stone, ring, platH);
    for (let k = 0; k < n; k++) {
      const a = ring[k], b = ring[(k + 1) % n];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      quadOut(G, M.stone, [[a[0], -0.8, a[1]], [b[0], -0.8, b[1]], [b[0], platH, b[1]], [a[0], platH, a[1]]], [mx, 0, mz]);
    }
    if (platH > 0.2) steps(G, M, 0, Math.cos(Math.PI / n) * pr, R * 0.8, platH, { dir: 1, chuidai: false });
  }
  const y0 = platH;
  G.mode = 0;
  for (let k = 0; k < n; k++) {
    const [x, z] = corner(k, R);
    G.color = s.colColor || C.red;
    G.cyl(M.lacquer, x, z, y0, y0 + colH, colR, colR * 0.9, 8, { top: false });
  }
  // 坐凳栏杆 + 倒挂楣子
  for (let k = 0; k < n; k++) {
    const a = corner(k, R), b = corner(k + 1, R);
    const front = Math.abs(((off + (k + 0.5) / n * Math.PI * 2) % (2 * Math.PI))) < 0.4 || s.open;
    if (!front && s.bench !== false) railing(G, M, [[a[0], y0, a[1]], [b[0], y0, b[1]]], { style: 'bench' });
    G.color = [1, 1, 1]; G.mode = s.paint ?? 1;
    G.beam(M.paint, [a[0], y0 + colH - 0.3, a[1]], [b[0], y0 + colH - 0.3, b[1]], 0.2, 0.3);
    G.color = C.green; G.mode = 0;
    G.beam(M.lacquer, [a[0], y0 + colH - 0.75, a[1]], [b[0], y0 + colH - 0.75, b[1]], 0.06, 0.3, { ends: false });
  }
  const eaveY = y0 + colH + 0.15;
  const oh = s.overhang ?? R * 0.42 + 0.4;
  if (s.roof === 'xieshan' || s.roof === 'cross') {
    const hw = R * Math.SQRT1_2 + oh;
    const opt = { type: 'xieshan', hw, hd: hw * (s.roof === 'cross' ? 0.8 : 1), y0: eaveY, H: hw * 0.75, tile: s.tile, glazed: s.glazed, wall: [R * Math.SQRT1_2, R * Math.SQRT1_2], soffitY: eaveY - 0.15, K: 7 };
    roof(G, M, opt);
    if (s.roof === 'cross') {
      G.push(); G.sub(0, 0, 0, Math.PI / 2);
      roof(G, M, { ...opt, wall: null });
      G.pop();
    }
    return { eaveY };
  }
  let top = roof(G, M, {
    type: 'cuanjian', sides: n, R: (R + oh) / Math.cos(Math.PI / n) * Math.cos(Math.PI / n), y0: eaveY,
    H: s.roofH ?? (R + oh) * 0.85, tile: s.tile, glazed: s.glazed, wallR: R, soffitY: eaveY - 0.12, K: 8, upturn: s.upturn,
    finialMat: s.finialMat,
  }).top;
  void top;
  return { eaveY };
}

// ------------------------------------------------------------------ 游廊
/**
 * 游廊：沿折线 pts（局部 [x, z]），宽 w，柱高 h，卷棚顶；y 地面高度（局部）。
 * 每段两端外延半个宽度，使转角处屋面搭接。opts.ends 两端是否封山。
 */
export function corridor(G, M, pts, { w = 2.4, h = 2.6, y = 0, color, bench = true, plat = 0.25, wallSide = 0 } = {}) {
  const col = color || C.red;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.5) continue;
    const ang = Math.atan2(bx - ax, bz - az); // 局部 +Z 指向段方向
    const cx = (ax + bx) / 2, cz = (az + bz) / 2;
    G.push(); G.sub(cx, y, cz, ang);
    // 此子坐标系：段沿 z，宽度沿 x
    const hl = L / 2;
    const ext0 = i === 0 ? 0 : w / 2, ext1 = i === pts.length - 2 ? 0 : w / 2;
    // 台明
    G.color = C.marble.map((v) => v * 0.8); G.mode = 1;
    G.box(M.stone, 0, (ext1 - ext0) / 2, w / 2 + 0.35, hl + (ext0 + ext1) / 2 + 0.35, -0.5, plat);
    G.color = C.pave.map((v) => v * 1.2); G.mode = 0;
    G.quad(M.paving, [-w / 2, plat + 0.01, hl + ext1], [w / 2, plat + 0.01, hl + ext1], [w / 2, plat + 0.01, -hl - ext0], [-w / 2, plat + 0.01, -hl - ext0],
      [[-w / 2, hl], [w / 2, hl], [w / 2, -hl], [-w / 2, -hl]]);
    // 柱
    const nb = Math.max(1, Math.round(L / 3.0));
    for (let k = 0; k <= nb; k++) {
      if (k === 0 && i > 0) continue;
      const z = -hl + (L * k) / nb;
      for (const sx of [-1, 1]) {
        G.color = col; G.mode = 0;
        G.cyl(M.lacquer, sx * w / 2, z, plat, plat + h, 0.13, 0.12, 6, { top: false });
      }
    }
    // 坐凳 / 楣子
    for (const sx of [-1, 1]) {
      if (wallSide === sx) {
        G.color = C.white; G.mode = 0;
        G.box(M.plaster, sx * w / 2, (ext1 - ext0) / 2, 0.2, hl + (ext0 + ext1) / 2, plat, plat + h - 0.1, { top: false });
        G.color = C.brick;
        G.box(M.brick, sx * w / 2, (ext1 - ext0) / 2, 0.24, hl + (ext0 + ext1) / 2, plat, plat + 0.8);
        continue;
      }
      if (bench) railing(G, M, [[sx * w / 2, plat, -hl + 0.15], [sx * w / 2, plat, hl - 0.15]], { style: 'bench' });
      G.color = C.green; G.mode = 0;
      G.box(M.lacquer, sx * w / 2, 0, 0.04, hl, plat + h - 0.55, plat + h - 0.2, { top: false });
      G.color = [1, 1, 1]; G.mode = 1;
      G.beam(M.paint, [sx * w / 2, plat + h - 0.1, -hl - ext0], [sx * w / 2, plat + h - 0.1, hl + ext1], 0.2, 0.26);
    }
    // 卷棚顶：两坡 + 圆脊，沿段延伸
    const oh = 0.55, rr = 0.35, Hh = (w / 2 + oh) * 0.5;
    const z0 = -hl - ext0 - (i === 0 ? oh * 0.6 : 0), z1 = hl + ext1 + (i === pts.length - 2 ? oh * 0.6 : 0);
    const y0 = plat + h + 0.1;
    const prof = [];
    for (let k = 0; k <= 4; k++) { const t = k / 4; prof.push([w / 2 + oh - (w / 2 + oh - rr) * t, y0 + Hh * (0.45 * t + 0.55 * t * t)]); }
    for (let k = 1; k <= 3; k++) { const a = (k / 3) * Math.PI / 2; prof.push([rr * Math.cos(a), y0 + Hh + rr * 0.55 * Math.sin(a)]); }
    G.color = C.tileGray; G.mode = 0;
    for (const sx of [1, -1]) {
      const ptsG = [], uvs = [];
      let v = 0;
      for (let k = 0; k < prof.length; k++) {
        if (k > 0) v += Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]);
        ptsG.push([[sx * prof[k][0], prof[k][1], z0], [sx * prof[k][0], prof[k][1], z1]]);
        uvs.push([[z0, v], [z1, v]]);
      }
      const flip = sx < 0 ? false : true;
      G.grid(M.tile, ptsG, uvs, { flip: !flip });
      // 檐口与檐下
      G.color = C.ridgeGray;
      quadOut(G, M.ridge, [[sx * (w / 2 + oh), y0 - 0.2, z0], [sx * (w / 2 + oh), y0 - 0.2, z1], [sx * (w / 2 + oh), y0 + 0.01, z1], [sx * (w / 2 + oh), y0 + 0.01, z0]], [sx, 0, 0]);
      G.color = [1, 1, 1];
      quadOut(G, M.soffit, [[sx * (w / 2 + oh), y0 - 0.2, z0], [sx * (w / 2 + oh), y0 - 0.2, z1], [0, y0 + 0.1, z1], [0, y0 + 0.1, z0]], [0, -1, 0],
        [[z0, 0], [z1, 0], [z1, w / 2 + oh], [z0, w / 2 + oh]]);
      G.color = C.tileGray;
    }
    // 端部山花（只在折线两端）
    const full = prof.map(([x, yy]) => [x, yy]).concat(prof.slice().reverse().map(([x, yy]) => [-x, yy]));
    for (const [zz, isEnd] of [[z0, i === 0], [z1, i === pts.length - 2]]) {
      if (!isEnd) continue;
      G.color = C.white; G.mode = 0;
      const out = zz < 0 ? -1 : 1;
      for (let k = 0; k < full.length - 1; k++) {
        const [x0, yy0] = full[k], [x1, yy1] = full[k + 1];
        quadOut(G, M.plaster, [[x0, y0 - 0.2, zz], [x1, y0 - 0.2, zz], [x1, yy1 - 0.05, zz], [x0, yy0 - 0.05, zz]], [0, 0, out]);
      }
    }
    G.pop();
  }
}

// ------------------------------------------------------------------ 院墙
/**
 * 院墙：沿折线 pts（局部 [x, z]），高 h，厚 t。style 'white'（粉墙 + 青砖下碱）| 'red'（宫墙，黄琉璃帽）| 'rubble'（虎皮石墙）
 * 墙帽为小两坡瓦顶。ground(x,z) 可选：局部地面高度函数（按段跟随地形）。
 */
export function wall(G, M, pts, { h = 3.2, t = 0.6, style = 'white', y = 0, closed = false, capTile } = {}) {
  const P = closed ? pts.concat([pts[0]]) : pts;
  for (let i = 0; i < P.length - 1; i++) {
    const [ax, az] = P[i], [bx, bz] = P[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.2) continue;
    const ang = Math.atan2(bx - ax, bz - az);
    G.push(); G.sub((ax + bx) / 2, y, (az + bz) / 2, ang);
    const hl = L / 2 + t / 2;
    if (style === 'rubble') {
      G.color = [1, 1, 1]; G.mode = 0;
      G.box(M.rubble, 0, 0, t / 2, hl, -0.6, h - 0.35, { top: false });
      G.color = C.white;
      G.box(M.plaster, 0, 0, t / 2 + 0.03, hl, h - 0.35, h - 0.15, { top: false });
    } else if (style === 'red') {
      G.color = C.stoneGray; G.mode = 0;
      G.box(M.stone, 0, 0, t / 2 + 0.06, hl, -0.6, 0.5, { top: true });
      G.color = C.wallRed; G.mode = 1;
      G.box(M.plaster, 0, 0, t / 2, hl, 0.5, h - 0.15, { top: false });
    } else {
      G.color = C.brick; G.mode = 0;
      G.box(M.brick, 0, 0, t / 2 + 0.03, hl, -0.6, 0.9, { top: true });
      G.color = C.white; G.mode = 0;
      G.box(M.plaster, 0, 0, t / 2, hl, 0.9, h - 0.15, { top: false });
    }
    // 墙帽
    const capC = capTile || (style === 'red' ? C.tileYellow : C.tileGray);
    const glz = style === 'red' ? 1 : 0;
    const ov = 0.22, ch = 0.38;
    G.color = capC; G.mode = glz;
    for (const sx of [1, -1]) {
      const q = [[sx * (t / 2 + ov), h - 0.2, -hl], [sx * (t / 2 + ov), h - 0.2, hl], [0, h + ch, hl], [0, h + ch, -hl]];
      quadOut(G, M.tile, q, [sx, 1, 0], [[-hl, 0], [hl, 0], [hl, t / 2 + ov], [-hl, t / 2 + ov]].map(([u, v]) => [u, v]));
    }
    G.color = capC.map((v) => v * 0.85);
    G.box(M.ridge, 0, 0, 0.12, hl, h + ch - 0.1, h + ch + 0.12);
    G.color = C.ridgeGray.map((v) => v * 0.8);
    G.box(M.ridge, 0, 0, t / 2 + ov, hl, h - 0.32, h - 0.2, { top: false });
    G.pop();
  }
}

/** 随墙门 / 垂花门：开口宽 w，门高 h，局部原点在墙中线；kind 'gate'（屋宇式小门）| 'moon'（月洞门，仅框） */
export function gate(G, M, { w = 2.4, h = 3.0, depth = 1.6, wallH = 3.2, tile, kind = 'gate' } = {}) {
  const hw = w / 2;
  G.color = C.red; G.mode = 0;
  for (const sx of [-1, 1]) G.box(M.lacquer, sx * hw, 0, 0.16, 0.16, 0, h);
  G.box(M.lacquer, 0, 0, hw + 0.16, 0.16, h - 0.35, h);
  G.color = C.red; G.mode = 2;
  quadOut(G, M.panel, [[-hw, 0, 0.02], [hw, 0, 0.02], [hw, h - 0.35, 0.02], [-hw, h - 0.35, 0.02]], [0, 0, 1], [[0, 0], [2, 0], [2, 1], [0, 1]]);
  quadOut(G, M.panel, [[hw, 0, -0.02], [-hw, 0, -0.02], [-hw, h - 0.35, -0.02], [hw, h - 0.35, -0.02]], [0, 0, -1], [[0, 0], [2, 0], [2, 1], [0, 1]]);
  // 门楼小屋顶（悬山）
  G.color = [1, 1, 1]; G.mode = 1;
  G.box(M.paint, 0, 0, hw + 0.5, depth / 2, Math.max(h, wallH) + 0.05, Math.max(h, wallH) + 0.35, { top: false });
  roof(G, M, { type: 'xuanshan', hw: hw + 0.9, hd: depth / 2 + 0.5, y0: Math.max(h, wallH) + 0.4, H: (depth / 2 + 0.5) * 0.7, tile, wall: [hw + 0.5, depth / 2], soffitY: Math.max(h, wallH) + 0.35, K: 5, gableColor: C.redDark, wenshou: false });
  void kind;
}

// ------------------------------------------------------------------ 铺装
/** 铺装面（局部矩形）：mode 0 方砖，1 条石甬路，2 卵石；y 顶面高度；skirt 下沿 */
export function pave(G, M, x, z, hx, hz, { y = 0.06, mode = 0, color, skirt = 0.5, kerb = false } = {}) {
  G.color = color || (mode === 1 ? C.paveStone : mode === 3 ? C.earth : C.pave); G.mode = mode;
  G.quad(M.paving, [x - hx, y, z + hz], [x + hx, y, z + hz], [x + hx, y, z - hz], [x - hx, y, z - hz],
    [[x - hx, z + hz], [x + hx, z + hz], [x + hx, z - hz], [x - hx, z - hz]]);
  G.mode = 0;
  G.color = C.stoneGray.map((v) => v * 0.8);
  G.box(M.stone, x, z, hx, hz, y - skirt, y - 0.005, { top: false });
  if (kerb) {
    G.color = C.marble.map((v) => v * 0.75); G.mode = 1;
    G.box(M.stone, x, z + hz, hx + 0.12, 0.12, y - 0.1, y + 0.05);
    G.box(M.stone, x, z - hz, hx + 0.12, 0.12, y - 0.1, y + 0.05);
    G.box(M.stone, x + hx, z, 0.12, hz, y - 0.1, y + 0.05, { sides: 'ew' });
    G.box(M.stone, x - hx, z, 0.12, hz, y - 0.1, y + 0.05, { sides: 'ew' });
    G.mode = 0;
  }
}

// ------------------------------------------------------------------ 桥
/**
 * 石拱桥：局部沿 z 跨越，总长 L（含引桥），宽 w，拱跨 span，桥面最高 rise（高于两端地面 y0），水面 yWater。
 */
export function archBridge(G, M, { L = 24, w = 5, span = 8, rise = 3.2, y0 = 0, yWater = -1.2, rail = 'stone', railColor } = {}) {
  const hl = L / 2;
  const deck = (z) => y0 + rise * Math.cos(Math.min(1, Math.abs(z) / hl) * Math.PI / 2) ** 1.3;
  const ra = span / 2;
  const archTop = Math.max(yWater + ra * 0.9, deck(0) - 0.9);
  const arch = (z) => yWater + (archTop - yWater) * Math.sqrt(Math.max(0, 1 - (z / ra) ** 2));
  const N = 24;
  const zs = []; for (let i = 0; i <= N; i++) zs.push(-hl + (L * i) / N);
  // 桥面
  G.color = C.paveStone; G.mode = 1;
  const top = [], uvt = [];
  for (const z of zs) { top.push([[-w / 2, deck(z), z], [w / 2, deck(z), z]]); uvt.push([[-w / 2, z], [w / 2, z]]); }
  G.grid(M.paving, top, uvt, { flip: false });
  // 侧墙（拱券开口）
  G.color = C.marble.map((v) => v * 0.8); G.mode = 0;
  for (const sx of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      const za = zs[i], zb = zs[i + 1];
      const ba = Math.abs(za) < ra ? arch(za) : yWater - 1.5, bb = Math.abs(zb) < ra ? arch(zb) : yWater - 1.5;
      quadOut(G, M.stone, [[sx * w / 2, ba, za], [sx * w / 2, bb, zb], [sx * w / 2, deck(zb), zb], [sx * w / 2, deck(za), za]], [sx, 0, 0],
        [[za, ba], [zb, bb], [zb, deck(zb)], [za, deck(za)]]);
    }
    // 券脸石
    G.color = C.marble.map((v) => v * 0.9); G.mode = 1;
    const arc = [];
    for (let k = 0; k <= 12; k++) { const z = -ra + (2 * ra * k) / 12; arc.push([sx * (w / 2 + 0.06), arch(z) + 0.0, z]); }
    G.sweep(M.stone, arc, 0.14, 0.4, { ends: false });
    G.color = C.marble.map((v) => v * 0.8); G.mode = 0;
  }
  // 券洞内
  const vault = [], uvv = [];
  for (let k = 0; k <= 12; k++) { const z = -ra + (2 * ra * k) / 12; vault.push([[-w / 2, arch(z), z], [w / 2, arch(z), z]]); uvv.push([[0, z], [w, z]]); }
  G.color = C.stoneGray.map((v) => v * 0.7);
  G.grid(M.stone, vault, uvv, { flip: true });
  // 栏杆
  const railPts = (sx) => zs.filter((_, i) => i % 2 === 0).map((z) => [sx * (w / 2 - 0.15), deck(z), z]);
  for (const sx of [-1, 1]) railing(G, M, railPts(sx), { style: rail, color: railColor });
  // 抱鼓石
  G.color = C.marble; G.mode = 1;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) G.box(M.stone, sx * (w / 2 - 0.15), sz * (hl + 0.4), 0.1, 0.45, y0 - 0.1, y0 + 0.7);
  G.mode = 0;
}

/**
 * 平桥（曲桥）：沿折线 pts（局部 [x, z]），桥面高 y，宽 w，水面 yWater；石墩 / 木柱支撑。
 */
export function flatBridge(G, M, pts, { y = 1.2, w = 2.6, yWater = 0, rail = 'wood', railColor, posts = 'stone' } = {}) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.3) continue;
    const ang = Math.atan2(bx - ax, bz - az);
    G.push(); G.sub((ax + bx) / 2, 0, (az + bz) / 2, ang);
    const hl = L / 2 + (i < pts.length - 2 ? w / 2 : 0), z0 = -L / 2 - (i > 0 ? w / 2 : 0);
    const zc = (hl + z0) / 2, hz = (hl - z0) / 2;
    G.color = C.paveStone.map((v) => v * 1.1); G.mode = 1;
    G.box(M.paving, 0, zc, w / 2, hz, y - 0.05, y);
    G.color = C.marble.map((v) => v * 0.82); G.mode = 1;
    G.box(M.stone, 0, zc, w / 2 + 0.08, hz, y - 0.38, y - 0.05, { top: false, bottom: true });
    // 支撑
    const n = Math.max(1, Math.round(L / 3.2));
    for (let k = 0; k <= n; k++) {
      const z = -L / 2 + (L * k) / n;
      if (posts === 'stone') {
        G.color = C.stoneGray; G.mode = 0;
        G.box(M.stone, 0, z, w / 2 - 0.15, 0.3, yWater - 2.0, y - 0.38);
      } else {
        G.color = C.green.map((v) => v * 0.8); G.mode = 0;
        for (const sx of [-1, 1]) G.cyl(M.lacquer, sx * (w / 2 - 0.25), z, yWater - 2.0, y - 0.38, 0.16, 0.16, 6);
        G.color = C.marble.map((v) => v * 0.7);
        G.box(M.stone, 0, z, w / 2, 0.16, y - 0.7, y - 0.38, { top: false });
      }
    }
    for (const sx of [-1, 1]) railing(G, M, [[sx * (w / 2 - 0.1), y, -L / 2 - (i > 0 ? 0 : 0)], [sx * (w / 2 - 0.1), y, L / 2]], { style: rail, color: railColor });
    G.pop();
  }
}

/** 二层楼阁：下层 lower（hall 参数），上层 upper（hall 参数，platH 由下层决定），可带平座栏杆 */
export function tower(G, M, s) {
  const lower = { ...s, ...s.lower, roof: s.lower?.roof || 'pent' };
  const xs = lower.xs || bayXs(lower.n || 3, lower.mb || 3.6, lower.dec ?? 0.9);
  const W = xs[xs.length - 1], D = lower.d / 2;
  const colH1 = lower.colH ?? 3.6;
  const platH = lower.platH ?? 0.6;
  // 下层：用 hall 但不出屋顶 —— 自己做腰檐
  const r1 = hallBody(G, M, { ...lower, xs, colH: colH1, platH });
  // 平座（上层楼板 + 外挑）
  const floorY = platH + colH1 + 0.5;
  const bal = s.balcony ?? 1.2;
  G.color = [1, 1, 1]; G.mode = 0;
  G.box(M.paint, 0, 0, W + bal, D + bal, floorY - 0.45, floorY, { top: false, bottom: true });
  G.color = C.pave.map((v) => v * 1.3); G.mode = 0;
  G.quad(M.paving, [-W - bal, floorY, D + bal], [W + bal, floorY, D + bal], [W + bal, floorY, -D - bal], [-W - bal, floorY, -D - bal]);
  // 腰檐（平座下的一圈披檐）
  if (s.pent) {
    const oh = 1.3;
    for (const [ax, az, ox, oz, hl] of [[0, D + bal, 0, 1, W + bal], [0, -D - bal, 0, -1, W + bal], [W + bal, 0, 1, 0, D + bal], [-W - bal, 0, -1, 0, D + bal]]) {
      const y1 = floorY - 0.5, y2 = y1 - oh * 0.5;
      const p0 = [ax - Math.abs(oz) * hl, y1, az - Math.abs(ox) * hl], p1 = [ax + Math.abs(oz) * hl, y1, az + Math.abs(ox) * hl];
      const q0 = [p0[0] + ox * oh - Math.abs(oz) * oh, y2, p0[2] + oz * oh - Math.abs(ox) * oh], q1 = [p1[0] + ox * oh + Math.abs(oz) * oh, y2, p1[2] + oz * oh + Math.abs(ox) * oh];
      G.color = s.tile || C.tileGray; G.mode = s.glazed ? 1 : 0;
      quadOut(G, M.tile, [q0, q1, p1, p0], [ox, 1, oz], [[-hl - oh, oh], [hl + oh, oh], [hl, 0], [-hl, 0]]);
      G.color = [1, 1, 1]; G.mode = 0;
      quadOut(G, M.soffit, [q0, q1, [p1[0] - ox * bal, y2 + 0.1, p1[2] - oz * bal], [p0[0] - ox * bal, y2 + 0.1, p0[2] - oz * bal]], [0, -1, 0]);
    }
  }
  // 平座栏杆
  const rp = [[-W - bal + 0.15, floorY, D + bal - 0.15], [W + bal - 0.15, floorY, D + bal - 0.15], [W + bal - 0.15, floorY, -D - bal + 0.15], [-W - bal + 0.15, floorY, -D - bal + 0.15], [-W - bal + 0.15, floorY, D + bal - 0.15]];
  railing(G, M, rp, { style: s.railStyle || 'white', h: 1.0 });
  if (s.noUpper) return { floorY, plat: r1.plat, platH, hd: D, xs };
  // 上层
  const up = { ...s, ...s.upper, xs: s.upper?.xs || xs, platH: floorY, d: s.upper?.d ?? lower.d, steps: 'none', balustrade: false };
  G.push(); G.sub(0, 0, 0, 0);
  const r2 = hall(G, M, { ...up, platform: false, noPlatform: true });
  G.pop();
  void r1;
  return r2;
}

/** hall 的墙柱部分（无屋顶），供楼阁下层使用 */
function hallBody(G, M, s) {
  // 简化：调用 hall 后不需要屋顶 —— 以 roof:'none' 实现
  return hall(G, M, { ...s, roof: 'none' });
}
