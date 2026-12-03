// 临时中式建筑生成器（福海模块私有；arch-cn 的 READY 出现后，近景主体换用 arch-cn，本文件保留作中远景 LOD）。
// 一座建筑 = 台明 + 柱网 + 梁枋/斗拱层 + 槅扇/墙 + （平座栏杆 + 上层）+ 屋顶（单檐/重檐）。
// spec（局部坐标，+z 为正立面，原点 = 台明底面中心）：
//   w, d          面阔 / 进深（柱中到柱中，m）
//   bays          开间数（奇数）；dbays 进深间数（默认按 d 估）
//   colH          檐柱高；plinth 台明高（汉白玉，0 = 无）
//   roof          'xieshan'|'juanpeng'|'wudian'|'cuanjian'|'yingshan'(按卷棚处理两山砖墙)；sides（攒尖边数）
//   double        重檐；stories 层数（1/2）
//   tile, trim    TILE id；dougong（是否斗拱层）；porch 前廊（檐柱后退一步架作装修）
//   front/back/side 装修：'lattice' 槅扇 | 'window' 槛窗 | 'wall' 墙 | 'open' 敞开（亭、廊）
//   wall          WALL id（墙体颜色）；rail 敞开面是否加坐凳栏杆
import { lerp, lathe, box } from './geom.js';
import { roof, boxAt } from './roof.js';
import { TIMBER, WALL } from './mats.js';
import { revetment } from './masonry.js';

/** 开间宽：明间最宽，次、梢、尽间递减；返回柱中线坐标（-w/2 … w/2） */
export function bayLines(w, n) {
  const k = [];
  const h = (n - 1) / 2;
  for (let i = 0; i < n; i++) { const r = Math.abs(i - h); k.push(r === 0 ? 1 : r === 1 ? 0.9 : r === 2 ? 0.84 : 0.76); }
  const s = k.reduce((a, b) => a + b, 0);
  const xs = [-w / 2];
  for (let i = 0; i < n; i++) xs.push(xs[i] + (k[i] / s) * w);
  return xs;
}

function column(kit, x, z, y0, h, r, marbleBase = true) {
  const T = kit.b('timber');
  T.push(); T.translate(x, y0, z);
  lathe(T, [[r * 1.04, 0], [r, h * 0.5], [r * 0.93, h]], 10, { aux: [0, 0, h, TIMBER.column] });
  // lathe 用 profile 的 aux 生成：这里改写为统一 aux
  T.pop();
  if (marbleBase) {
    const Mb = kit.b('marble');
    Mb.push(); Mb.translate(x, y0, z);
    lathe(Mb, [[r * 1.55, -0.02], [r * 1.55, 0.06], [r * 1.25, 0.16], [r * 1.02, 0.2]], 10, {});
    Mb.pop();
  }
}

/** 梁枋：两柱间的彩画枋子（沿 x 方向的局部盒，自带 aux u） */
function beam(kit, x0, x1, z, y, h, t, id = TIMBER.beam) {
  const T = kit.b('timber');
  const L = Math.abs(x1 - x0);
  const xa = Math.min(x0, x1);
  // 用分段四边形写出沿长度的 u
  const y0 = y - h / 2, y1 = y + h / 2, z0 = z - t / 2, z1 = z + t / 2;
  const A = (u, v) => [u, v, L, id];
  const xb = xa + L;
  // 前后面
  T.quadP([xa, y0, z1], [xb, y0, z1], [xb, y1, z1], [xa, y1, z1], null);
  setLastQuadAux(T, [A(0, 0), A(L, 0), A(L, h), A(0, h)]);
  T.quadP([xb, y0, z0], [xa, y0, z0], [xa, y1, z0], [xb, y1, z0], null);
  setLastQuadAux(T, [A(L, 0), A(0, 0), A(0, h), A(L, h)]);
  // 底、顶
  T.quadP([xa, y0, z0], [xb, y0, z0], [xb, y0, z1], [xa, y0, z1], [0, 0, L, TIMBER.column]);
  T.quadP([xa, y1, z1], [xb, y1, z1], [xb, y1, z0], [xa, y1, z0], [0, 0, L, TIMBER.column]);
}
/** 直接改写最后 4 个顶点的 aux */
function setLastQuadAux(mb, auxes) {
  const A = mb.A.a, n = mb.A.n;
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) A[n - 16 + i * 4 + k] = auxes[i][k];
}

/** 平面板（装修/墙）：从 (x0,z0) 到 (x1,z1) 竖直面，厚 t，高 y0..y1；aux u 沿长度、v 高度 */
function panel(kit, mat, x0, z0, x1, z1, y0, y1, t, id, H = y1 - y0) {
  const mb = kit.b(mat);
  const L = Math.hypot(x1 - x0, z1 - z0);
  const dx = (x1 - x0) / L, dz = (z1 - z0) / L;
  const nx = dz * t / 2, nz = -dx * t / 2;
  const a = (u, v) => [u, v, H, id];
  const F0 = [x0 - nx, y0, z0 - nz], F1 = [x1 - nx, y0, z1 - nz], F2 = [x1 - nx, y1, z1 - nz], F3 = [x0 - nx, y1, z0 - nz];
  const B0 = [x0 + nx, y0, z0 + nz], B1 = [x1 + nx, y0, z1 + nz], B2 = [x1 + nx, y1, z1 + nz], B3 = [x0 + nx, y1, z0 + nz];
  const v0 = y0 - (y1 - H), v1 = H; void v0;
  mb.quadP(F0, F1, F2, F3, null); setLastQuadAux(mb, [a(0, 0), a(L, 0), a(L, y1 - y0), a(0, y1 - y0)]);
  mb.quadP(B1, B0, B3, B2, null); setLastQuadAux(mb, [a(L, 0), a(0, 0), a(0, y1 - y0), a(L, y1 - y0)]);
  mb.quadP(F3, F2, B2, B3, a(0, 0));
  void v1;
}

/** 坐凳栏杆 / 平座栏杆（红） */
function railing(kit, x0, z0, x1, z1, y, h = 0.9) {
  const T = kit.b('timber');
  const L = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(L / 1.2));
  const dx = (x1 - x0) / L, dz = (z1 - z0) / L;
  const rot = Math.atan2(dx, dz) - Math.PI / 2;
  T.push(); T.translate(x0, y, z0); T.rotateY(rot);
  // 扶手、下槛
  boxAt(T, L / 2, h, 0, L, 0.09, 0.1, [0, 0, L, TIMBER.rail]);
  boxAt(T, L / 2, 0.12, 0, L, 0.1, 0.1, [0, 0, L, TIMBER.rail]);
  for (let i = 0; i <= n; i++) boxAt(T, (i / n) * L, h / 2, 0, 0.1, h, 0.1, [0, 0, L, TIMBER.rail]);
  T.pop();
  // 中部绿色棂条板
  panel(kit, 'timber', x0, z0, x1, z1, y + 0.2, y + h - 0.1, 0.03, TIMBER.fret);
}

/** 踏跺（台阶）+ 垂带：沿 +z 下行，起点 z=zTop，宽 w，总高 h */
export function steps(kit, cx, zTop, yTop, w, h, dir = 1, rise = 0.15, tread = 0.32) {
  const Mb = kit.b('marble');
  const n = Math.max(1, Math.round(h / rise));
  const r = h / n;
  for (let i = 0; i < n; i++) {
    const yTopI = yTop - i * r;
    const z0 = zTop + dir * i * tread, z1 = zTop + dir * (i + 1) * tread;
    box(Mb, [cx - w / 2, yTopI - r - 0.05, Math.min(z0, z1)], [cx + w / 2, yTopI - r + 0.0 + r, Math.max(z0, z1)], 0.015, [0.1, 0.6, 0.1, 0]);
  }
  // 垂带石（两侧斜条）
  const L = n * tread;
  for (const sx of [-1, 1]) {
    const x = cx + sx * (w / 2 + 0.22);
    const zA = zTop, zB = zTop + dir * L;
    Mb.quadP([x - 0.22, yTop + 0.02, zA], [x + 0.22, yTop + 0.02, zA], [x + 0.22, yTop - h + 0.02, zB], [x - 0.22, yTop - h + 0.02, zB], [0, 0.4, 0.2, 0]);
    // 侧面三角
    Mb.triP([x + sx * 0.22, yTop + 0.02, zA], [x + sx * 0.22, yTop - h, zB], [x + sx * 0.22, yTop - h, zA], [0.2, 0.2, 0.2, 0]);
    Mb.triP([x + sx * 0.22, yTop + 0.02, zA], [x + sx * 0.22, yTop - h, zA], [x + sx * 0.22, yTop - h, zB], [0.2, 0.2, 0.2, 0]);
  }
}

/** 一层柱网 + 梁枋 + 装修。返回该层柱顶高度 */
function storey(kit, s, y0, w, d, colH, opts) {
  const xs = bayLines(w, s.bays);
  const zsN = opts.dbays ?? Math.max(1, Math.round(d / 3.2));
  const zs = bayLines(d, zsN);
  const r = Math.max(0.13, colH / 22);
  const porchD = s.porch ? Math.min(1.8, d * 0.18) : 0;
  // 檐柱（外圈）
  const ring = [];
  for (const x of xs) { ring.push([x, d / 2]); ring.push([x, -d / 2]); }
  for (const z of zs.slice(1, -1)) { ring.push([-w / 2, z]); ring.push([w / 2, z]); }
  for (const [x, z] of ring) column(kit, x, z, y0, colH, r, opts.bases !== false);
  // 金柱（前廊内一排）
  if (porchD > 0) for (const x of xs.slice(1, -1)) column(kit, x, d / 2 - porchD, y0, colH * 1.05, r, false);
  // 额枋（外圈四面）+ 垫板
  const bh = colH * 0.11, yB = y0 + colH - bh * 0.6;
  const T = kit.b('timber');
  for (const [za, sgn] of [[d / 2, 1], [-d / 2, -1]]) {
    for (let i = 0; i < xs.length - 1; i++) beam(kit, xs[i], xs[i + 1], za, yB, bh, r * 1.5);
    void sgn;
  }
  for (const sx of [-1, 1]) {
    T.push(); T.translate(sx * w / 2, 0, 0); T.rotateY(Math.PI / 2);
    for (let i = 0; i < zs.length - 1; i++) beam(kit, zs[i], zs[i + 1], 0, yB, bh, r * 1.5);
    T.pop();
  }
  // 斗拱层（彩色带），或挂落
  let top = y0 + colH;
  if (s.dougong) {
    const dh = Math.max(0.45, colH * 0.16);
    const Tb = kit.b('timber');
    const hw = w / 2 + r * 0.6, hd = d / 2 + r * 0.6;
    for (const [a, b] of [[[-hw, hd], [hw, hd]], [[hw, -hd], [-hw, -hd]], [[hw, hd], [hw, -hd]], [[-hw, -hd], [-hw, hd]]]) {
      panel(kit, 'timber', a[0], a[1], b[0], b[1], top, top + dh, 0.35, TIMBER.bracket);
    }
    void Tb;
    top += dh;
  }
  // 装修
  const facade = (side) => (side === 'front' ? s.front : side === 'back' ? s.back : s.side) || 'wall';
  const inner = porchD;
  const yS = y0, yT = yB - bh / 2;
  const doFace = (kind, pts, isFront) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const mid = i === (pts.length - 2) / 2;
      if (kind === 'open') { if (s.rail) railing(kit, ax, az, bx, bz, yS, 0.55); continue; }
      if (kind === 'wall') { panel(kit, 'walls', ax, az, bx, bz, yS, yT + bh, 0.45, s.wall ?? WALL.red); continue; }
      if (kind === 'lattice' || (kind === 'window' && mid && isFront)) { panel(kit, 'timber', ax, az, bx, bz, yS, yT, 0.12, TIMBER.lattice); continue; }
      // 槛窗：下砌槛墙，上为窗
      panel(kit, 'walls', ax, az, bx, bz, yS, yS + 0.9, 0.4, s.sill ?? WALL.brick);
      panel(kit, 'timber', ax, az, bx, bz, yS + 0.9, yT, 0.1, TIMBER.lattice, yT - yS - 0.9);
    }
  };
  const fz = d / 2 - inner;
  doFace(facade('front'), xs.map((x) => [x, fz]), true);
  doFace(facade('back'), xs.slice().reverse().map((x) => [x, -d / 2]), false);
  doFace(facade('side'), zs.map((z) => [w / 2, z]), false);
  doFace(facade('side'), zs.map((z) => [-w / 2, z]), false);
  // 前廊两端的廊心墙 / 室内暗部（避免透视看穿）
  // 地面（室内金砖）
  boxAt(kit.b('ground'), 0, y0 + 0.01, 0, w + 0.6, 0.02, d + 0.6, [0, 0, 0.7854, 0]);
  return { top, xs, zs, r, porchD };
}

/**
 * 建一座建筑（写入 kit 的当前变换下）。
 * 返回 { height }（屋脊高，相对地面）
 */
export function hall(kit, s) {
  const seg = s.seg ?? 1;
  const w = s.w, d = s.d;
  const plinth = s.plinth ?? 0.6;
  const colH = s.colH ?? Math.min(4.6, Math.max(2.8, (w / s.bays) * 0.85));
  const Mb = kit.b('marble');
  if (s.onlyFoundation) {
    // 仅虎皮石基座（arch-cn 建筑的坡地垫层）：顶面 y=0，向下 foundation[2]
    const [fx, fz, dep] = s.foundation;
    revetment(kit, [[-fx, -fz], [fx, -fz], [fx, fz], [-fx, fz]], 0.0, { yBot: -dep, style: 1, batter: 0.04, capH: 0.14, capW: 0.6, step: 4 });
    return { height: 0 };
  }
  // 台明
  const pe = s.plinthOut ?? Math.max(0.9, colH * 0.32);
  if (plinth > 0) {
    const dep = s.plinthDepth ?? 0.3;
    if (dep > 0.45) {
      // 深基础：汉白玉台明只做地面以上，下部为虎皮石基座（坡地、岸边）
      box(Mb, [-w / 2 - pe, -0.08, -d / 2 - pe], [w / 2 + pe, plinth, d / 2 + pe], 0.04, [0.15, 0.4, 0.3, 3.04]);
      const fx = w / 2 + pe + 0.06, fz = d / 2 + pe + 0.06;
      revetment(kit, [[-fx, -fz], [fx, -fz], [fx, fz], [-fx, fz]], -0.06, { yBot: -dep, style: 1, batter: 0.04, capH: 0.12, capW: 0.3, step: 4 });
    } else box(Mb, [-w / 2 - pe, -dep, -d / 2 - pe], [w / 2 + pe, plinth, d / 2 + pe], 0.04, [0.15, 0.4, 0.3, 3.04]);
    if (s.steps !== false) steps(kit, 0, d / 2 + pe, plinth, Math.min(w * 0.4, 4.5), plinth);
  }
  let y = plinth;
  let res = storey(kit, s, y, w, d, colH, s);
  const overhang = s.overhang ?? Math.max(1.1, colH * 0.36 + (s.dougong ? 0.45 : 0));
  const pitch = s.pitch ?? 0.6;
  const tile = s.tile ?? 3, trim = s.trim ?? tile;

  if ((s.stories ?? 1) === 2) {
    // 下层腰檐 + 平座 + 上层
    const w2 = w - (s.setback ?? 0.8) * 2, d2 = d - (s.setback ?? 0.8) * 2;
    const yE1 = res.top + 0.1;
    const yTop1 = yE1 + overhang * 0.55 + 0.6;
    roof(kit, { kind: 'skirt', ex: w / 2 + overhang * 0.85, ez: d / 2 + overhang * 0.85, yE: yE1, yR: yTop1, top: [w2 / 2 + 0.05, d2 / 2 + 0.05], tile, trim, lift: 0.35, flare: 0.25, seg, liftLen: 3 });
    // 平座地面与栏杆（腰檐之上，上层檐柱外一圈）
    const yF = yTop1 - 0.05;
    const T = kit.b('timber');
    boxAt(T, 0, yF - 0.15, 0, w2 + 1.4, 0.3, d2 + 1.4, [0, 0, 1, TIMBER.column]);
    const hw = w2 / 2 + 0.6, hd = d2 / 2 + 0.6;
    railing(kit, -hw, hd, hw, hd, yF, 0.95); railing(kit, hw, -hd, -hw, -hd, yF, 0.95);
    railing(kit, hw, hd, hw, -hd, yF, 0.95); railing(kit, -hw, -hd, -hw, hd, yF, 0.95);
    const colH2 = s.colH2 ?? colH * 0.82;
    res = storey(kit, { ...s, porch: false, front: s.front2 ?? 'lattice', back: s.back2 ?? 'window', side: s.side2 ?? 'window' }, yF, w2, d2, colH2, { ...s, bases: false });
    return topRoof(kit, s, res.top, w2, d2, overhang, pitch, tile, trim, seg);
  }
  if (s.double) {
    // 重檐：下檐 + 围脊 + 上檐（由金柱升起的短柱身）
    const yE1 = res.top + 0.1;
    const ins = Math.min(w, d) * 0.18 + 0.6;
    const w2 = w - ins * 2 + overhang * 0.2, d2 = d - ins * 2 + overhang * 0.2;
    const yTop1 = yE1 + overhang * 0.6 + 0.8;
    if (s.roof === 'cuanjian') {
      const R = (s.R ?? w / 2 / Math.cos(Math.PI / (s.sides ?? 4))) + overhang;
      roof(kit, { kind: 'skirt', ex: R * Math.SQRT1_2, ez: R * Math.SQRT1_2, yE: yE1, yR: yTop1, top: [w2 / 2, d2 / 2], tile, trim, lift: 0.45, flare: 0.3, seg, liftLen: 2.5 });
    } else {
      roof(kit, { kind: 'skirt', ex: w / 2 + overhang, ez: d / 2 + overhang, yE: yE1, yR: yTop1, top: [w2 / 2, d2 / 2], tile, trim, lift: 0.5, flare: 0.3, seg, liftLen: 3.5 });
    }
    // 上檐柱身（围脊板 + 斗拱层）
    const band = 1.5 + (s.dougong ? 0.4 : 0);
    const hw = w2 / 2, hd = d2 / 2;
    for (const [a, b] of [[[-hw, hd], [hw, hd]], [[hw, -hd], [-hw, -hd]], [[hw, hd], [hw, -hd]], [[-hw, -hd], [-hw, hd]]]) {
      panel(kit, 'timber', a[0], a[1], b[0], b[1], yTop1 - 0.3, yTop1 + band * 0.55, 0.3, TIMBER.beam, band);
      panel(kit, 'timber', a[0] * 1.02, a[1] * 1.02, b[0] * 1.02, b[1] * 1.02, yTop1 + band * 0.55, yTop1 + band, 0.35, TIMBER.bracket, band);
    }
    return topRoof(kit, s, yTop1 + band, w2, d2, overhang * 0.95, pitch, tile, trim, seg);
  }
  return topRoof(kit, s, res.top, w, d, overhang, pitch, tile, trim, seg);
}

function topRoof(kit, s, yE, w, d, overhang, pitch, tile, trim, seg) {
  const kind = s.roof || 'xieshan';
  if (kind === 'cuanjian') {
    const n = s.sides ?? 4;
    const R = (Math.min(w, d) / 2) / Math.cos(Math.PI / n) + overhang * 1.1;
    const yR = yE + R * (s.pitch ?? 0.95);
    roof(kit, { kind, sides: n, R, yE: yE + 0.1, yR, tile, trim, lift: s.lift ?? 0.55, flare: 0.35, seg, liftLen: 2.5, finial: s.finial ?? Math.max(0.45, R * 0.12), rot: n === 4 ? 0 : (n === 8 ? 0 : 0) });
    return { height: yR + 1 };
  }
  const ex = w / 2 + overhang, ez = d / 2 + overhang;
  const yR = yE + ez * pitch;
  roof(kit, { kind: kind === 'yingshan' ? 'juanpeng' : kind, ex, ez, yE: yE + 0.1, yR, tile, trim, lift: s.lift ?? Math.min(0.9, 0.25 + ez * 0.07), flare: s.flare ?? 0.4, seg, beasts: s.beasts ?? 0, liftLen: s.liftLen ?? 4 });
  return { height: yR + 0.8 };
}

/** 游廊：沿 a→b 的直廊（卷棚、敞开、坐凳栏杆）。twoStorey = 楼廊 */
export function gallery(kit, a, b, y, o = {}) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const bays = Math.max(1, Math.round(L / (o.bay ?? 3.2)));
  const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
  const rot = Math.atan2(b[0] - a[0], b[1] - a[1]) - Math.PI / 2; // 局部 +x 沿 a→b
  kit.pushAll(cx, y, cz, rot);
  hall(kit, {
    w: L, d: o.d ?? 2.6, bays: bays % 2 ? bays : bays + 1, dbays: 1, colH: o.colH ?? 2.7, plinth: o.plinth ?? 0.35, plinthOut: 0.35, steps: false,
    roof: 'juanpeng', tile: o.tile ?? 3, trim: o.trim, front: o.front ?? 'open', back: o.back ?? 'open', side: 'open', rail: true,
    overhang: 0.75, pitch: 0.55, lift: 0.0, flare: 0.0, stories: o.stories ?? 1, front2: o.front2 ?? 'window', back2: o.back2 ?? 'window', side2: 'wall', setback: 0.15,
    seg: o.seg,
  });
  kit.popAll();
  return { L, rot };
}
export { lerp };
