// 彩画与小木作图集：一张 canvas 图集（颜色，逻辑 2048²、实际 4096²）+ 一张同布局的掩码图（R 浮雕高度 / G 粗糙度 / B 金属），全部在代码里画。
// 归属：chinese-arch 代理。其他模块只引用，不修改。
//
//   import { paintedMaterial, ATLAS, atlasRect } from '../materials/painted.js';
//   const mat = paintedMaterial();           // 共享：所有建筑的彩画、斗拱、椽头、槅扇、山花都用这一个材质
//   atlasRect('band', 'hexi')  → [u0, v0, u1, v1]  （UV 矩形，v 向上）
//
// 图集区域（ATLAS）：
//   band.<style>     梁枋彩画带（上→下：檩 / 垫板 / 枋，各占 0.36 / 0.22 / 0.42），style = hexi 和玺 | xuanzi 旋子 | suzhi 苏式 | plain 素
//   swatch.<name>    64² 色块（四周描金/白线，斗拱、椽头、雀替用）：blue green red gold blueW greenW feiTou yanTou dark white
//   gable            山花（红地金绶带）
//   leaf.<k>         槅扇（整扇：棂心/绦环板/裙板），k = 0..7（0 步步锦 1 灯笼框 2 龟背锦 3 冰裂纹，4..7 绿边框版本）
//   plaque           匾额底（蓝地金边）
//   railing.<k>      木栏杆/倒挂楣子（透空图案做在贴图里，0 楣子 1 坐凳栏杆）
//   dizhu.<k>        滴珠板 / 挂檐板彩画长条（16:1；0 绿地青如意，1 青地绿如意；第 4 轮）
// 颜色按 ART_BIBLE 线性反照率换算为 sRGB 绘制（纹理 colorSpace = sRGB）。
import * as THREE from 'three';
import { proceduralMaterial, cached } from '../core/materials.js';
import { NOISE_TEX_HEAD, noiseTexture } from './marble.js';
import { mulberry32 } from '../core/rng.js';

const S = 2048;          // 逻辑尺寸（布局坐标）
const SC = 2;            // 实际画布 = S × SC（4096²）
// ------------------------------------------------------------------ 图集布局（像素，y 自上而下）
const BAND_H = 320;
const STYLES = ['hexi', 'xuanzi', 'suzhi', 'plain'];
const SW = 64, SW_Y = 1280;
const SWATCHES = ['blue', 'green', 'red', 'gold', 'blueW', 'greenW', 'feiTou', 'yanTou', 'dark', 'white', 'blueG', 'greenG', 'redG', 'paper', 'bofeng', 'zhu'];
const LEAF_Y = 1344, LEAF_W = 192, LEAF_H = 704, LEAF_X = 512;
const RECTS = {};
STYLES.forEach((s, i) => { RECTS['band.' + s] = [0, i * BAND_H, S, BAND_H]; });
SWATCHES.forEach((s, i) => { RECTS['swatch.' + s] = [i * SW, SW_Y, SW, SW]; });
// 第二行色块区（x 1024 起）
RECTS.gable = [0, LEAF_Y, 512, 256];
RECTS.plaque = [0, LEAF_Y + 256, 512, 192];
RECTS['railing.0'] = [0, LEAF_Y + 448, 512, 128];
RECTS['railing.1'] = [0, LEAF_Y + 576, 512, 128];
for (let k = 0; k < 8; k++) RECTS['leaf.' + k] = [LEAF_X + k * LEAF_W, LEAF_Y, LEAF_W, LEAF_H];
// 第 4 轮：滴珠板 / 挂落彩画板（16:1 长条，绿地如意云头 + 金边），占用色块行右半的空白区
RECTS['dizhu.0'] = [1024, SW_Y, 1024, 32];   // 绿地青如意（楼阁平坐滴珠板）
RECTS['dizhu.1'] = [1024, SW_Y + 32, 1024, 32]; // 青地绿如意 + 金点（平坐枋 / 挂檐板）

/** UV 矩形 [u0, v0, u1, v1]（three 纹理 flipY：v=1 在图片顶部）；inset 像素内缩防渗色 */
export function atlasRect(kind, name, inset = 1.5) {
  const r = RECTS[name === undefined ? kind : `${kind}.${name}`];
  if (!r) throw new Error('painted atlas: no rect ' + kind + '.' + name);
  const [x, y, w, h] = r;
  return [(x + inset) / S, 1 - (y + h - inset) / S, (x + w - inset) / S, 1 - (y + inset) / S];
}
export const ATLAS = { rects: RECTS, size: S, styles: STYLES, swatches: SWATCHES, bandSplit: [0.36, 0.22, 0.42] };

// ------------------------------------------------------------------ 颜色（sRGB）
const C = {
  qing: '#2f5f86',      // 青（群青）
  qingD: '#1d3f60',
  lv: '#3a8466',        // 绿（石绿）
  lvD: '#245a43',
  zhu: '#8f2218',       // 朱红地
  zhuD: '#6a170f',
  gold: '#d6a23a',
  goldD: '#a8761f',
  white: '#e8e4d8',
  black: '#1a1a1c',
  cream: '#e9dfc4',
  xiang: '#d9b48a',     // 香色
  zi: '#6b3f6b',
  fen: '#d8a3a0',
};

function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

// 金色绘制：同时写入颜色画布（金）与掩码画布。掩码通道：R = 浮雕高度（沥粉贴金凸起、棂条、边梃；第 3 轮），
// G = 粗糙度，B = 金属度。this.h / this.hg：普通颜料 / 金的当前高度（0..255）。
class Painter {
  constructor(ctx, mctx) { this.c = ctx; this.m = mctx; this.h = 90; this.hg = 225; }
  _mc(gold) { return gold ? `rgb(${this.hg},90,255)` : `rgb(${this.h},192,0)`; }
  fill(color, pathFn, gold = false) {
    const { c, m } = this;
    c.fillStyle = color; c.beginPath(); pathFn(c); c.fill();
    m.fillStyle = this._mc(gold); m.beginPath(); pathFn(m); m.fill();
  }
  stroke(color, width, pathFn, gold = false) {
    const { c, m } = this;
    c.strokeStyle = color; c.lineWidth = width; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath(); pathFn(c); c.stroke();
    m.strokeStyle = this._mc(gold); m.lineWidth = width; m.lineJoin = 'round'; m.lineCap = 'round'; m.beginPath(); pathFn(m); m.stroke();
  }
  rect(color, x, y, w, h, gold = false) { this.fill(color, (g) => g.rect(x, y, w, h), gold); }
  goldRect(x, y, w, h) { this.rect(C.gold, x, y, w, h, true); }
  goldLine(w, pathFn) { this.stroke(C.gold, w, pathFn, true); }
  /** 临时设定高度后绘制 */
  at(h, fn, hg) { const a = this.h, b = this.hg; this.h = h; if (hg !== undefined) this.hg = hg; fn(); this.h = a; this.hg = b; }
  /** 颜色与掩码画布同时 save/变换/restore */
  save() { this.c.save(); this.m.save(); }
  restore() { this.c.restore(); this.m.restore(); }
  tf(fn) { fn(this.c); fn(this.m); }
}

// ------------------------------------------------------------------ 纹样
function clouds(P, x, y, w, h, rnd, color, gold) {
  // 卷云：若干螺旋
  const n = Math.max(2, Math.floor(w / (h * 0.9)));
  for (let i = 0; i < n; i++) {
    const cx = x + (i + 0.5) * w / n + (rnd() - 0.5) * w / n * 0.3, cy = y + h * (0.35 + rnd() * 0.3), r = h * (0.18 + rnd() * 0.1);
    P.stroke(color, Math.max(2, h * 0.045), (g) => {
      for (let t = 0; t < 2.6 * Math.PI; t += 0.2) {
        const rr = r * (1 - t / (3 * Math.PI)), a = t * (i % 2 ? 1 : -1);
        const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
        if (t === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
    }, gold);
  }
}
function dragon(P, x, y, w, h, rnd, o = {}) {
  // 金龙（第 3 轮重画）：行龙 / 升降龙。龙头朝左（o.flip 镜像朝右）。
  // 龙身是一条 S 形渐细的金带：深金描边、浅金腹甲分节、鳞纹；背上一条连续的火焰脊鳍（不再是一排大刺）；
  // 四足（肘毛 + 张开的四爪），前后足一伸一曲；龙头大而张口：长吻上卷、獠牙、怒目、双角后掠、鬃毛与须髯飘向身后。
  const c = P.c;
  if (o.flip) { P.save(); P.tf((g) => { g.translate(x + w, 0); g.scale(-1, 1); }); x = 0; }
  const rise = o.rise ?? 0; // 升降龙：龙身沿对角线（>0 头在上）
  // 第 4 轮：比例重调——龙身更粗、起伏更大（约 1.3 个波，振幅 ≈ 0.28 h，"蜿蜒"而不是"爬行"），龙头加大到身长的 1/5 左右
  const T0 = h * (o.thick ?? 0.1) * 1.22;
  const amp = h * (o.amp ?? 0.2) * 1.75, ph0 = rnd() * 0.4;
  const C0 = (t) => [x + w * (0.22 + 0.72 * t), y + h * (0.55 - rise * (0.3 - 0.55 * t)) + Math.sin(t * Math.PI * 2.7 + 0.35 + ph0) * amp * (0.75 + 0.25 * t)];
  const th = (t) => T0 * (0.75 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 2.2 + 0.25))) * (1 - 0.8 * Math.pow(t, 1.6)) + T0 * 0.1;
  const N = 72;
  const pts = [], nrm = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = C0(t), q = C0(Math.min(1, t + 0.01)), o2 = C0(Math.max(0, t - 0.01));
    let dx = q[0] - o2[0], dy = q[1] - o2[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    pts.push(p); nrm.push([-dy, dx]); // nrm 指向龙身"下"侧（腹）
  }
  const side = (sg, k = 1) => pts.map((p, i) => [p[0] + nrm[i][0] * th(i / N) * sg * k, p[1] + nrm[i][1] * th(i / N) * sg * k]);
  const outline = (g, k = 1) => { const u = side(-1, k), d = side(1, k); g.moveTo(u[0][0], u[0][1]); for (const q of u) g.lineTo(q[0], q[1]); for (let i = d.length - 1; i >= 0; i--) g.lineTo(d[i][0], d[i][1]); g.closePath(); };
  const limb = (i, sg, reach, bend) => {
    // 一条腿：肩 → 肘 → 腕 → 四爪
    const [px, py] = pts[i], [nx, ny] = nrm[i], t = th(i / N);
    const sx = px + nx * t * 0.6 * sg, sy = py + ny * t * 0.6 * sg;
    const ex = sx + nx * T0 * 1.7 * sg + T0 * bend, ey = sy + ny * T0 * 1.7 * sg;
    const wx = ex + T0 * reach * 1.2, wy = ey + ny * T0 * 0.6 * sg;
    const wl = T0 * 0.55;
    P.stroke(C.goldD, wl * 1.45, (g) => { g.moveTo(sx, sy); g.quadraticCurveTo(ex - T0 * 0.3 * Math.sign(reach), ey, wx, wy); }, true);
    P.stroke(C.gold, wl, (g) => { g.moveTo(sx, sy); g.quadraticCurveTo(ex - T0 * 0.3 * Math.sign(reach), ey, wx, wy); }, true);
    // 肘毛：向后飘的三缕火焰
    for (let f = 0; f < 3; f++) P.fill(C.goldD, (g) => { g.moveTo(ex - T0 * 0.15, ey); g.quadraticCurveTo(ex + T0 * (0.5 + f * 0.25), ey + sg * T0 * (0.1 + f * 0.1), ex + T0 * (1.0 + f * 0.25), ey - sg * T0 * (0.25 - f * 0.25)); g.quadraticCurveTo(ex + T0 * 0.5, ey - sg * T0 * 0.05, ex + T0 * 0.15, ey - sg * T0 * 0.2); }, true);
    // 四爪
    for (let f = 0; f < 4; f++) {
      const a = (f - 1.5) * 0.55 + (reach < 0 ? Math.PI : 0) + sg * 0.4;
      P.stroke(C.gold, T0 * 0.2, (g) => { g.moveTo(wx, wy); g.quadraticCurveTo(wx + Math.cos(a) * T0 * 0.5, wy + Math.sin(a) * T0 * 0.5, wx + Math.cos(a + 0.5) * T0 * 0.75, wy + Math.sin(a + 0.5) * T0 * 0.75); }, true);
    }
  };
  // 后侧的两足（被身体压住）
  limb(Math.round(N * 0.33), -1, 0.9, 0.2); limb(Math.round(N * 0.7), -1, -0.8, -0.2);
  // 火焰脊鳍：沿背侧的一条连续锯齿带
  const up = side(-1, 1.0);
  P.fill(C.goldD, (g) => {
    g.moveTo(up[3][0], up[3][1]);
    for (let i = 3; i < N - 4; i += 2) {
      const [px, py] = up[i], [nx, ny] = nrm[i], t = th(i / N) * 0.55 + T0 * 0.08;
      const j = Math.min(N, i + 2), [qx, qy] = up[j];
      g.quadraticCurveTo(px - nx * t * 0.3 + t * 0.6, py - ny * t * 0.3, (px + qx) / 2 - nx * t * 1.1 + t * 0.7, (py + qy) / 2 - ny * t * 1.1);
      g.quadraticCurveTo((px + qx) / 2 - nx * t * 0.2, (py + qy) / 2 - ny * t * 0.2, qx, qy);
    }
    for (let i = N - 4; i >= 3; i--) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
  }, true);
  // 龙身
  P.fill(C.goldD, (g) => outline(g, 1.18), true);
  P.fill(C.gold, (g) => outline(g, 1.0), true);
  // 鳞纹：交错的细弧（墨金）
  P.at(P.h, () => {
    for (let row = -1; row <= 1; row++) for (let i = 4 + (row & 1); i < N - 3; i += 2) {
      const t = i / N, [px, py] = pts[i], [nx, ny] = nrm[i];
      const off = row * th(t) * 0.45, rr = th(t) * 0.32;
      const ang = Math.atan2(ny, nx);
      P.stroke(C.goldD, Math.max(0.8, h * 0.008), (g) => g.arc(px + nx * off, py + ny * off, rr, ang - Math.PI * 1.35, ang - Math.PI * 0.65), true);
    }
  }, 200);
  // 腹甲：腹侧浅金带 + 分节横纹
  const belly = side(1, 0.62);
  P.stroke('#f1d48a', T0 * 0.42, (g) => { g.moveTo(belly[3][0], belly[3][1]); for (let i = 3; i < N - 5; i++) g.lineTo(belly[i][0], belly[i][1]); }, true);
  for (let i = 4; i < N - 6; i += 2) { const [bx, by] = belly[i], [nx, ny] = nrm[i], t = th(i / N) * 0.3; P.stroke(C.goldD, Math.max(0.8, h * 0.006), (g) => { g.moveTo(bx - nx * t, by - ny * t); g.lineTo(bx + nx * t, by + ny * t); }, true); }
  // 前侧两足
  limb(Math.round(N * 0.18), 1, -0.9, -0.3); limb(Math.round(N * 0.56), 1, 0.8, 0.3);
  // 火焰尾
  const [tx, ty] = pts[N], tn = nrm[N];
  for (let f = 0; f < 5; f++) P.fill(f % 2 ? C.goldD : C.gold, (g) => { const a = (f - 2) * 0.35; g.moveTo(tx, ty); g.quadraticCurveTo(tx + T0 * 1.2, ty + (tn[1] * a) * T0 * 2, tx + T0 * (1.6 + 0.2 * f), ty + a * T0 * 2.2 - T0 * 0.6); g.quadraticCurveTo(tx + T0 * 0.8, ty + a * T0 * 0.6, tx, ty + T0 * 0.15); }, true);
  // 龙头（朝左）
  const [hx, hy] = pts[0];
  const s = T0 * 1.5;
  // 鬃毛：向后上方飘的火焰
  for (let f = 0; f < 6; f++) P.fill(f % 2 ? C.goldD : '#c08a2c', (g) => { const a = -0.2 - f * 0.28; g.moveTo(hx + s * 0.3, hy - s * 0.4); g.quadraticCurveTo(hx + s * (1.2 + Math.cos(a) * 0.4), hy + s * Math.sin(a) * 1.6, hx + s * (2.2 + f * 0.18), hy + s * (Math.sin(a) * 1.5 + 0.1)); g.quadraticCurveTo(hx + s * 1.3, hy + s * Math.sin(a) * 0.5, hx + s * 0.5, hy + s * 0.2); }, true);
  // 双角
  for (const k of [0, 1]) {
    const path = (g) => { g.moveTo(hx + s * (0.0 + k * 0.3), hy - s * 0.75); g.bezierCurveTo(hx + s * (0.4 + k * 0.3), hy - s * 1.5, hx + s * (1.1 + k * 0.3), hy - s * 1.6, hx + s * (1.6 + k * 0.4), hy - s * (1.75 - k * 0.15)); };
    P.stroke(C.goldD, s * 0.2, path, true); P.stroke(C.gold, s * 0.11, path, true);
  }
  // 头颅
  P.fill(C.goldD, (g) => g.ellipse(hx + s * 0.05, hy - s * 0.15, s * 0.95, s * 0.75, -0.15, 0, Math.PI * 2), true);
  P.fill(C.gold, (g) => g.ellipse(hx + s * 0.05, hy - s * 0.15, s * 0.85, s * 0.66, -0.15, 0, Math.PI * 2), true);
  // 口腔（朱）+ 上下颚
  P.fill('#9b2a1c', (g) => { g.moveTo(hx - s * 0.4, hy - s * 0.05); g.lineTo(hx - s * 1.75, hy - s * 0.35); g.lineTo(hx - s * 1.55, hy + s * 0.55); g.closePath(); });
  const jawU = (g) => { g.moveTo(hx + s * 0.1, hy - s * 0.75); g.quadraticCurveTo(hx - s * 0.9, hy - s * 0.95, hx - s * 1.75, hy - s * 0.7); g.quadraticCurveTo(hx - s * 2.05, hy - s * 0.95, hx - s * 2.0, hy - s * 0.45); g.quadraticCurveTo(hx - s * 1.9, hy - s * 0.3, hx - s * 1.7, hy - s * 0.32); g.lineTo(hx - s * 0.4, hy - s * 0.08); g.closePath(); };
  P.fill(C.goldD, jawU, true); P.at(P.h, () => P.fill(C.gold, (g) => { g.save(); g.translate(hx, hy); g.scale(0.9, 0.85); g.translate(-hx, -hy); jawU(g); g.restore(); }, true));
  const jawL = (g) => { g.moveTo(hx - s * 0.3, hy + s * 0.15); g.lineTo(hx - s * 1.5, hy + s * 0.5); g.quadraticCurveTo(hx - s * 1.62, hy + s * 0.72, hx - s * 1.35, hy + s * 0.75); g.lineTo(hx + s * 0.2, hy + s * 0.5); g.closePath(); };
  P.fill(C.goldD, jawL, true);
  // 獠牙
  for (const [ax, ay, dy] of [[-1.55, -0.38, 0.3], [-0.7, -0.15, 0.22], [-1.3, 0.5, -0.28]]) P.fill(C.white, (g) => { g.moveTo(hx + s * ax - s * 0.07, hy + s * ay); g.lineTo(hx + s * ax + s * 0.07, hy + s * ay); g.lineTo(hx + s * ax, hy + s * (ay + dy)); g.closePath(); });
  // 鼻卷
  P.stroke(C.goldD, s * 0.09, (g) => { g.arc(hx - s * 1.8, hy - s * 0.78, s * 0.18, 0, Math.PI * 1.6); }, true);
  // 怒目 + 火焰眉
  P.fill(C.white, (g) => g.ellipse(hx - s * 0.45, hy - s * 0.5, s * 0.26, s * 0.19, -0.2, 0, Math.PI * 2));
  P.fill(C.black, (g) => g.arc(hx - s * 0.52, hy - s * 0.5, s * 0.1, 0, Math.PI * 2));
  P.fill(C.goldD, (g) => { g.moveTo(hx - s * 0.85, hy - s * 0.62); g.quadraticCurveTo(hx - s * 0.4, hy - s * 1.05, hx + s * 0.35, hy - s * 1.0); g.quadraticCurveTo(hx - s * 0.2, hy - s * 0.82, hx - s * 0.75, hy - s * 0.55); }, true);
  // 须髯：两缕长须自鼻下向后上飘，下颚须向下
  for (const k of [0, 1]) P.stroke(C.gold, Math.max(1, s * 0.07), (g) => { g.moveTo(hx - s * 1.7, hy - s * 0.45); g.bezierCurveTo(hx - s * 2.4, hy - s * (1.2 + k * 0.5), hx - s * 0.9, hy - s * (1.7 + k * 0.3), hx - s * (0.4 - k * 0.6), hy - s * (2.1 + k * 0.1)); }, true);
  P.stroke(C.gold, Math.max(1, s * 0.07), (g) => { g.moveTo(hx - s * 1.1, hy + s * 0.65); g.bezierCurveTo(hx - s * 1.3, hy + s * 1.3, hx - s * 0.4, hy + s * 1.1, hx - s * 0.6, hy + s * 1.7); }, true);
  // 火焰珠（龙前）
  if (o.pearl !== false) {
    const fx = x + w * 0.06, fy = y + h * 0.45, R = Math.min(h * 0.11, w * 0.05);
    for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; P.fill(C.gold, (g) => { g.moveTo(fx + Math.cos(a - 0.3) * R, fy + Math.sin(a - 0.3) * R); g.quadraticCurveTo(fx + Math.cos(a) * R * 1.9, fy + Math.sin(a) * R * 1.9, fx + Math.cos(a + 0.45) * R * 2.1, fy + Math.sin(a + 0.45) * R * 2.1); g.quadraticCurveTo(fx + Math.cos(a + 0.3) * R * 1.3, fy + Math.sin(a + 0.3) * R * 1.3, fx + Math.cos(a + 0.3) * R, fy + Math.sin(a + 0.3) * R); }, true); }
    const rg = c.createRadialGradient(fx - R * 0.3, fy - R * 0.3, R * 0.1, fx, fy, R);
    rg.addColorStop(0, '#f7c77a'); rg.addColorStop(0.6, '#d0502c'); rg.addColorStop(1, '#8a2414');
    P.fill(rg, (g) => g.arc(fx, fy, R, 0, Math.PI * 2));
    P.stroke(C.gold, Math.max(1, R * 0.12), (g) => { for (let t = 0; t < 4 * Math.PI; t += 0.3) { const rr = R * 0.8 * (1 - t / (4.4 * Math.PI)); const px = fx + Math.cos(t) * rr, py = fy + Math.sin(t) * rr; if (!t) g.moveTo(px, py); else g.lineTo(px, py); } }, true);
  }
  // 金云（少量点缀）
  if (o.clouds !== false) { clouds(P, x + w * 0.55, y + h * 0.02, w * 0.25, h * 0.22, rnd, C.gold, true); clouds(P, x + w * 0.3, y + h * 0.8, w * 0.22, h * 0.18, rnd, C.gold, true); }
  if (o.flip) P.restore();
}
function xuanhua(P, cx, cy, r, base, light) {
  // 旋花：外圈二路瓣（旋转的逗号形瓣，退晕：白 → 浅 → 本色，墨线勾边）+ 内圈头路瓣 + 旋眼（螺旋）+ 四角栀花
  const c = P.c;
  const ring = (rIn, rOut, n, rot, cA, cB) => {
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2 + rot, da = (Math.PI * 2) / n;
      const path = (g) => {
        g.moveTo(cx + Math.cos(a0) * rIn, cy + Math.sin(a0) * rIn);
        g.quadraticCurveTo(cx + Math.cos(a0 + da * 0.1) * rOut * 1.05, cy + Math.sin(a0 + da * 0.1) * rOut * 1.05, cx + Math.cos(a0 + da * 0.7) * rOut, cy + Math.sin(a0 + da * 0.7) * rOut);
        g.quadraticCurveTo(cx + Math.cos(a0 + da * 1.05) * rOut * 0.8, cy + Math.sin(a0 + da * 1.05) * rOut * 0.8, cx + Math.cos(a0 + da) * rIn, cy + Math.sin(a0 + da) * rIn);
        g.closePath();
      };
      const gr = c.createRadialGradient(cx, cy, rIn, cx, cy, rOut);
      gr.addColorStop(0, C.white); gr.addColorStop(0.35, cA); gr.addColorStop(1, cB);
      P.fill(gr, path);
      P.stroke(C.black, Math.max(1, r * 0.025), path);
    }
  };
  ring(r * 0.5, r * 1.0, 10, 0.2, light === C.white ? '#9fc0d8' : light, base);
  ring(r * 0.26, r * 0.56, 7, -0.4, '#d8e6ee', base);
  P.fill(C.lv, (g) => g.arc(cx, cy, r * 0.25, 0, Math.PI * 2));
  P.stroke(C.gold, Math.max(1.5, r * 0.05), (g) => { for (let t = 0; t < 3.2 * Math.PI; t += 0.25) { const rr = r * 0.22 * (1 - t / (3.6 * Math.PI)); const px = cx + Math.cos(t) * rr, py = cy + Math.sin(t) * rr; if (!t) g.moveTo(px, py); else g.lineTo(px, py); } }, true);
  P.stroke(C.black, Math.max(1, r * 0.03), (g) => g.arc(cx, cy, r * 0.25, 0, Math.PI * 2));
  // 栀花（四角四瓣小花）
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const px = cx + sx * r * 0.98, py = cy + sy * r * 0.82;
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; P.fill(C.white, (g) => g.ellipse(px + Math.cos(a) * r * 0.09, py + Math.sin(a) * r * 0.09, r * 0.09, r * 0.05, a, 0, Math.PI * 2)); }
    P.fill(C.gold, (g) => g.arc(px, py, r * 0.04, 0, Math.PI * 2), true);
  }
}
function pine(c, x, y, s, col) {
  // 一株小松：斜干 + 几簇扁平松针团
  c.strokeStyle = '#5a4030'; c.lineWidth = Math.max(1, s * 0.07); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + s * 0.2, y - s * 0.5, x - s * 0.1, y - s); c.stroke();
  c.fillStyle = col;
  for (const [dx, dy, w] of [[-0.1, -1.0, 0.45], [0.18, -0.72, 0.38], [-0.22, -0.55, 0.3], [0.05, -0.38, 0.28]]) { c.beginPath(); c.ellipse(x + dx * s, y + dy * s, w * s, w * s * 0.28, -0.1, 0, Math.PI * 2); c.fill(); }
}
function landscape(P, x, y, w, h, rnd, big = false) {
  // 包袱心：青绿山水（远山石青石绿退晕 + 皴线、湖水与小舟、近岸松石、亭子、飞鸟），或花鸟（按种子交替）
  const c = P.c;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  const grd = c.createLinearGradient(0, y, 0, y + h); grd.addColorStop(0, '#f4eedc'); grd.addColorStop(1, '#e6dcc0');
  c.fillStyle = grd; c.fillRect(x, y, w, h);
  if (rnd() < 0.35) { c.__r2 = P.close ? P.r2 : null; flowerBird(c, x, y, w, h, rnd); c.__r2 = null; c.restore(); return; }
  // 第 8 轮：近景图集的大包袱心另画一幅工笔青绿长卷（见 landscapeClose）
  if (P.close && big) { landscapeClose(c, x, y, w, h, mulberry32(Math.floor(rnd() * 4294967296))); c.restore(); return; }
  // 远山 → 中山
  const layers = [['#b7c6c4', '#dfe3d6', 0.42], ['#6f9a92', '#c9d5c2', 0.52], ['#3f7a6c', '#9bb59a', 0.6]];
  for (let L = 0; L < layers.length; L++) {
    const [top, bot, base] = layers[L];
    const g2 = c.createLinearGradient(0, y + h * (base - 0.3), 0, y + h * (base + 0.08)); g2.addColorStop(0, top); g2.addColorStop(1, bot);
    c.fillStyle = g2; c.beginPath(); c.moveTo(x, y + h);
    const peaks = [];
    const ph = rnd() * 6, fq = 2.2 + L * 1.3;
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const yy = y + h * base - h * (0.08 + 0.22 * Math.pow(Math.abs(Math.sin(t * fq + ph)), 1.5) * (1 - L * 0.15) + 0.04 * Math.sin(t * 17 + L));
      c.lineTo(x + w * t, yy); peaks.push([x + w * t, yy]);
    }
    c.lineTo(x + w, y + h); c.fill();
    if (P.close) {
      // 第 7 轮近景图集：山脊墨线勾勒（粗细起伏）+ 披麻皴短线 + 苔点（另用一个随机流，原图集不受影响）
      const r2 = P.r2;
      c.strokeStyle = L === 2 ? 'rgba(22,40,34,0.85)' : 'rgba(60,84,78,0.7)';
      for (let i = 0; i < peaks.length - 1; i++) { c.lineWidth = Math.max(0.6, h * (0.004 + 0.006 * r2())); c.beginPath(); c.moveTo(peaks[i][0], peaks[i][1]); c.lineTo(peaks[i + 1][0], peaks[i + 1][1]); c.stroke(); }
      c.lineWidth = Math.max(0.5, h * 0.0035);
      for (let i = 0; i < 70; i++) {
        const k = Math.floor(r2() * (peaks.length - 1)), [px, py] = peaks[k];
        const d = h * (0.03 + r2() * 0.22), xx = px + (r2() - 0.5) * w * 0.03, yy = py + d;
        c.strokeStyle = `rgba(${L === 2 ? '28,52,44' : '70,96,88'},${0.35 + 0.4 * r2()})`;
        c.beginPath(); c.moveTo(xx, yy); c.quadraticCurveTo(xx + w * 0.006, yy + h * 0.03, xx - w * 0.004 + (r2() - 0.5) * w * 0.01, yy + h * (0.05 + 0.04 * r2())); c.stroke();
      }
      c.fillStyle = L === 2 ? 'rgba(20,48,36,0.8)' : 'rgba(48,80,64,0.6)';
      for (let i = 0; i < 40; i++) { const k = Math.floor(r2() * (peaks.length - 1)), [px, py] = peaks[k]; c.beginPath(); c.arc(px + (r2() - 0.5) * w * 0.02, py + h * 0.006, Math.max(0.6, h * 0.006 * (0.5 + r2())), 0, Math.PI * 2); c.fill(); }
    }
    // 皴线
    c.strokeStyle = L === 2 ? '#24483f' : '#5d7c74'; c.lineWidth = Math.max(1, h * 0.006);
    for (let i = 2; i < 38; i += 3) { const [px, py] = peaks[i]; c.beginPath(); c.moveTo(px, py + h * 0.01); c.quadraticCurveTo(px + w * 0.01, py + h * 0.05, px - w * 0.005, py + h * 0.09); c.stroke(); }
  }
  // 水面
  c.fillStyle = '#dfe2d2'; c.fillRect(x, y + h * 0.66, w, h * 0.34);
  c.strokeStyle = '#a9b5ad'; c.lineWidth = Math.max(1, h * 0.005);
  for (let i = 0; i < 10; i++) { const yy = y + h * (0.7 + rnd() * 0.25), xx = x + w * rnd(); c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx + w * 0.06, yy); c.stroke(); }
  // 小舟
  const bx = x + w * (0.25 + rnd() * 0.4), by = y + h * 0.78;
  c.fillStyle = '#4b3a2c'; c.beginPath(); c.moveTo(bx - w * 0.03, by); c.quadraticCurveTo(bx, by + h * 0.025, bx + w * 0.03, by); c.closePath(); c.fill();
  c.fillRect(bx - w * 0.002, by - h * 0.05, Math.max(1, w * 0.003), h * 0.05);
  // 近岸石 + 松 + 亭
  const sx = rnd() < 0.5 ? x + w * 0.08 : x + w * 0.7;
  c.fillStyle = '#6e7a6a'; c.beginPath(); c.moveTo(sx, y + h * 0.86); c.quadraticCurveTo(sx + w * 0.05, y + h * 0.66, sx + w * 0.12, y + h * 0.7); c.quadraticCurveTo(sx + w * 0.2, y + h * 0.72, sx + w * 0.22, y + h * 0.86); c.closePath(); c.fill();
  pine(c, sx + w * 0.06, y + h * 0.72, h * 0.32, '#2e5a44');
  pine(c, sx + w * 0.15, y + h * 0.74, h * 0.24, '#3d6b50');
  if (P.close) {
    // 近景：石头墨线与皴、松针（放射短线）、水波纹、远帆、岸边点叶树
    const r2 = P.r2;
    c.strokeStyle = 'rgba(30,36,32,0.85)'; c.lineWidth = Math.max(0.7, h * 0.005);
    c.beginPath(); c.moveTo(sx, y + h * 0.86); c.quadraticCurveTo(sx + w * 0.05, y + h * 0.66, sx + w * 0.12, y + h * 0.7); c.quadraticCurveTo(sx + w * 0.2, y + h * 0.72, sx + w * 0.22, y + h * 0.86); c.stroke();
    for (let i = 0; i < 14; i++) { const xx = sx + w * (0.04 + 0.16 * r2()), yy = y + h * (0.74 + 0.1 * r2()); c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx + w * 0.012 * (r2() - 0.3), yy + h * 0.035); c.stroke(); }
    for (const [px, py, ss] of [[sx + w * 0.06, y + h * 0.72, h * 0.32], [sx + w * 0.15, y + h * 0.74, h * 0.24]]) {
      for (const [dx, dy, ww] of [[-0.1, -1.0, 0.45], [0.18, -0.72, 0.38], [-0.22, -0.55, 0.3], [0.05, -0.38, 0.28]]) {
        const cx = px + dx * ss, cy = py + dy * ss;
        c.strokeStyle = 'rgba(16,40,28,0.9)'; c.lineWidth = Math.max(0.5, ss * 0.012);
        for (let k = 0; k < 18; k++) { const a = Math.PI * (1.05 + 0.9 * k / 17); c.beginPath(); c.moveTo(cx, cy + ss * 0.02); c.lineTo(cx + Math.cos(a) * ww * ss * (0.75 + 0.3 * r2()), cy + Math.sin(a) * ww * ss * 0.3); c.stroke(); }
      }
    }
    c.strokeStyle = 'rgba(120,138,130,0.7)'; c.lineWidth = Math.max(0.5, h * 0.003);
    for (let i = 0; i < 36; i++) { const yy = y + h * (0.69 + r2() * 0.29), xx = x + w * r2(), ll = w * (0.02 + 0.05 * r2()); c.beginPath(); c.moveTo(xx, yy); c.quadraticCurveTo(xx + ll / 2, yy - h * 0.006, xx + ll, yy); c.stroke(); }
    const fx = x + w * (0.55 + 0.3 * r2()), fy = y + h * 0.62;
    c.fillStyle = 'rgba(70,64,56,0.8)'; c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx + w * 0.012, fy - h * 0.05); c.lineTo(fx + w * 0.014, fy); c.closePath(); c.fill();
    const tx2 = sx < x + w * 0.5 ? x + w * 0.82 : x + w * 0.12, ty2 = y + h * 0.68;
    c.strokeStyle = '#4a3a2c'; c.lineWidth = Math.max(0.6, h * 0.006); c.beginPath(); c.moveTo(tx2, ty2); c.lineTo(tx2 + w * 0.005, ty2 - h * 0.14); c.stroke();
    for (let i = 0; i < 60; i++) { const a = r2() * Math.PI * 2, rr = h * 0.06 * Math.sqrt(r2()); c.fillStyle = i % 3 ? 'rgba(44,84,60,0.85)' : 'rgba(150,40,30,0.75)'; c.beginPath(); c.arc(tx2 + Math.cos(a) * rr * 1.3, ty2 - h * 0.16 + Math.sin(a) * rr, Math.max(0.6, h * 0.007), 0, Math.PI * 2); c.fill(); }
  }
  const tx = sx + w * 0.11, ty = y + h * 0.69;
  c.fillStyle = '#7a2a1e'; c.fillRect(tx - w * 0.012, ty - h * 0.07, Math.max(1, w * 0.004), h * 0.07); c.fillRect(tx + w * 0.008, ty - h * 0.07, Math.max(1, w * 0.004), h * 0.07);
  c.fillStyle = '#3c4446'; c.beginPath(); c.moveTo(tx - w * 0.03, ty - h * 0.065); c.quadraticCurveTo(tx, ty - h * 0.1, tx, ty - h * 0.13); c.quadraticCurveTo(tx, ty - h * 0.1, tx + w * 0.03, ty - h * 0.065); c.closePath(); c.fill();
  // 飞鸟
  c.strokeStyle = '#3a3a3a'; c.lineWidth = Math.max(1, h * 0.006);
  for (let i = 0; i < 3; i++) { const px = x + w * (0.4 + rnd() * 0.3), py = y + h * (0.12 + rnd() * 0.12), s = h * 0.02; c.beginPath(); c.moveTo(px - s, py); c.quadraticCurveTo(px - s * 0.4, py - s * 0.6, px, py); c.quadraticCurveTo(px + s * 0.4, py - s * 0.6, px + s, py); c.stroke(); }
  c.restore();
}
/**
 * 第 8 轮：近景图集的包袱心——工笔青绿山水长卷。人眼高度近景（镜头 13）里一幅包袱宽约 1.5 m、离机位 2–6 m；
 * 檩、枋各只露出包袱的上段 / 下段，原画面上段几乎全是空天、下段全是平涂水面，近看是一片糊白。这一幅按
 * 三段布置内容：上段（檩）远山群峰（石青→石绿退晕、墨线勾勒、披麻皴）、云带与飞雁；中段远寺、塔与中山；
 * 下段（枋，只剩中间约一半宽）近岸山石、松、柳、亭、桥、渔舟、芦苇和细密的鱼鳞水纹。
 * 随机数用本幅自己的种子（同一包袱在檩 / 垫板 / 枋三段各画一次，必须完全一致才能对缝）。
 */
function landscapeClose(c, x, y, w, h, r) {
  const lw = (k) => Math.max(0.35, h * k);
  const ink = (a = 0.9) => `rgba(34,36,30,${a})`;
  // 绢底：略带暖黄的旧绢色 + 天空淡青晕
  let g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#e6e6d4'); g.addColorStop(0.35, '#efe8d0'); g.addColorStop(1, '#e8dcba');
  c.fillStyle = g; c.fillRect(x, y, w, h);
  // 山脊线生成：若干尖峰叠加 + 碎齿
  const ridge = (base, amp, nPk, x0, x1, seedK) => {
    const pk = [];
    for (let i = 0; i < nPk; i++) pk.push([x0 + (x1 - x0) * ((i + 0.2 + r() * 0.6) / nPk), amp * (0.45 + 0.55 * r()), (x1 - x0) / nPk * (0.35 + 0.35 * r())]);
    const pts = [];
    const N = 140;
    for (let i = 0; i <= N; i++) {
      const xx = x0 + (x1 - x0) * i / N;
      let hh = 0;
      for (const [px, a, wd] of pk) { const t = (xx - px) / wd; hh = Math.max(hh, a * Math.exp(-t * t * 1.6) * (1 + 0.08 * Math.sin(t * 9 + seedK))); }
      hh += amp * 0.04 * Math.sin(xx * 0.9 + seedK) + amp * 0.025 * Math.sin(xx * 2.3 + seedK * 2);
      pts.push([xx, base - hh]);
    }
    return { pts, pk };
  };
  const fillRidge = (R, base, cols, stops) => {
    const top = Math.min(...R.pts.map((p) => p[1]));
    const gg = c.createLinearGradient(0, top, 0, base);
    cols.forEach((col, i) => gg.addColorStop(stops[i], col));
    c.fillStyle = gg; c.beginPath(); c.moveTo(R.pts[0][0], base + h);
    for (const p of R.pts) c.lineTo(p[0], p[1]);
    c.lineTo(R.pts[R.pts.length - 1][0], base + h); c.closePath(); c.fill();
  };
  const contour = (R, k, a) => {
    c.strokeStyle = ink(a); c.lineJoin = 'round'; c.lineCap = 'round';
    for (let i = 0; i < R.pts.length - 1; i++) { c.lineWidth = lw(k * (0.6 + 0.8 * r())); c.beginPath(); c.moveTo(...R.pts[i]); c.lineTo(...R.pts[i + 1]); c.stroke(); }
  };
  // 披麻皴：顺坡而下的长弧线，峰下密
  const cun = (R, n, len, col, k) => {
    c.strokeStyle = col; c.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const j = Math.floor(r() * (R.pts.length - 2)) + 1, [px, py] = R.pts[j];
      const sl = (R.pts[j + 1][1] - R.pts[j - 1][1]) / (R.pts[j + 1][0] - R.pts[j - 1][0] + 1e-6);
      const d = len * (0.3 + 0.7 * r()), y0 = py + h * 0.006 + r() * len * 0.6, x0 = px + (r() - 0.5) * w * 0.006;
      c.lineWidth = lw(k * (0.5 + r()));
      c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x0 + sl * d * 0.3 + (r() - 0.5) * d * 0.2, y0 + d * 0.5, x0 + sl * d * 0.5, y0 + d); c.stroke();
    }
  };
  // 苔点（墨绿横点）
  const dots = (R, n, col) => {
    c.fillStyle = col;
    for (let i = 0; i < n; i++) { const j = Math.floor(r() * R.pts.length), [px, py] = R.pts[j]; c.beginPath(); c.ellipse(px + (r() - 0.5) * w * 0.01, py + h * (0.004 + r() * 0.012), lw(0.006 + r() * 0.004), lw(0.0035), 0, 0, Math.PI * 2); c.fill(); }
  };
  // 祥云带（勾云：白粉填、淡墨勾）
  const cloud = (cx, cy, s) => {
    c.fillStyle = 'rgba(250,248,240,0.92)'; c.strokeStyle = 'rgba(80,96,110,0.7)'; c.lineWidth = lw(0.0035);
    c.beginPath();
    c.moveTo(cx - s * 1.6, cy + s * 0.25);
    c.bezierCurveTo(cx - s * 1.7, cy - s * 0.35, cx - s * 0.9, cy - s * 0.55, cx - s * 0.6, cy - s * 0.2);
    c.bezierCurveTo(cx - s * 0.4, cy - s * 0.85, cx + s * 0.5, cy - s * 0.85, cx + s * 0.55, cy - s * 0.25);
    c.bezierCurveTo(cx + s * 1.0, cy - s * 0.55, cx + s * 1.75, cy - s * 0.3, cx + s * 1.6, cy + s * 0.25);
    c.closePath(); c.fill(); c.stroke();
    for (const [ox, rr] of [[-0.95, 0.28], [0.05, 0.33], [1.05, 0.25]]) { c.beginPath(); c.arc(cx + ox * s, cy - s * 0.12, s * rr, Math.PI * 0.9, Math.PI * 2.3); c.stroke(); }
  };
  // ---------------- 上段：远山群峰
  const far = ridge(y + h * 0.46, h * 0.4, 7, x - w * 0.02, x + w * 1.02, 1.3);
  fillRidge(far, y + h * 0.46, ['#2c5f86', '#4f8aa2', '#9dbdb6', '#e3e0cc'], [0, 0.35, 0.75, 1]);
  cun(far, 260, h * 0.09, 'rgba(28,60,86,0.55)', 0.003);
  contour(far, 0.005, 0.85);
  dots(far, 60, 'rgba(26,58,52,0.75)');
  // 云带穿山
  for (let i = 0; i < 5; i++) cloud(x + w * (0.08 + 0.21 * i + (r() - 0.5) * 0.05), y + h * (0.3 + 0.08 * r()), h * (0.035 + 0.015 * r()));
  // 飞雁（人字形一行）
  c.strokeStyle = ink(0.8); c.lineWidth = lw(0.0035);
  const gx = x + w * (0.3 + 0.35 * r()), gy = y + h * 0.07;
  for (let i = 0; i < 7; i++) { const px = gx + i * w * 0.018, py = gy + Math.abs(i - 3) * h * 0.012, s = h * 0.012; c.beginPath(); c.moveTo(px - s, py - s * 0.2); c.quadraticCurveTo(px - s * 0.4, py - s * 0.7, px, py); c.quadraticCurveTo(px + s * 0.4, py - s * 0.7, px + s, py - s * 0.2); c.stroke(); }
  // ---------------- 中段：中山（石绿）+ 山间寺塔
  const mid = ridge(y + h * 0.6, h * 0.28, 5, x + w * 0.05, x + w * 0.95, 4.1);
  fillRidge(mid, y + h * 0.6, ['#2f7a5c', '#5b9c78', '#b9c79c', '#d8c49a'], [0, 0.4, 0.8, 1]);
  cun(mid, 220, h * 0.08, 'rgba(24,62,44,0.6)', 0.0032);
  contour(mid, 0.0055, 0.9);
  dots(mid, 80, 'rgba(18,50,34,0.85)');
  // 塔（七级，立在最高的中山峰上）
  {
    const top = mid.pk.reduce((a, b) => (b[1] > a[1] ? b : a));
    const tx = top[0], ty = y + h * 0.6 - top[1] + h * 0.02;
    for (let k = 0; k < 7; k++) {
      const ww = h * (0.026 - k * 0.0025), yy = ty - k * h * 0.017;
      c.fillStyle = '#d9d2bf'; c.fillRect(tx - ww * 0.5, yy - h * 0.012, ww, h * 0.012);
      c.fillStyle = '#3c4446'; c.beginPath(); c.moveTo(tx - ww * 0.9, yy - h * 0.011); c.quadraticCurveTo(tx, yy - h * 0.017, tx + ww * 0.9, yy - h * 0.011); c.lineTo(tx + ww * 0.6, yy - h * 0.016); c.lineTo(tx - ww * 0.6, yy - h * 0.016); c.closePath(); c.fill();
    }
    c.strokeStyle = '#3c4446'; c.lineWidth = lw(0.003); c.beginPath(); c.moveTo(tx, ty - h * 0.12); c.lineTo(tx, ty - h * 0.14); c.stroke();
  }
  // ---------------- 水面
  g = c.createLinearGradient(0, y + h * 0.58, 0, y + h); g.addColorStop(0, '#dfe6dc'); g.addColorStop(1, '#cfdad0');
  c.fillStyle = g; c.fillRect(x, y + h * 0.58, w, h * 0.42);
  // 鱼鳞水纹：一排排错位的小弧
  c.strokeStyle = 'rgba(70,110,118,0.55)'; c.lineWidth = lw(0.0025);
  for (let row = 0; row < 22; row++) {
    const yy = y + h * (0.6 + row * 0.018), s = w * (0.008 + row * 0.0004), off = (row % 2) * s;
    for (let xx = x - s + off; xx < x + w + s; xx += s * 2) { c.beginPath(); c.arc(xx, yy, s, Math.PI * 1.15, Math.PI * 1.85); c.stroke(); }
  }
  // 远帆
  for (let i = 0; i < 3; i++) {
    const fx = x + w * (0.25 + 0.5 * r()), fy = y + h * (0.6 + 0.02 * r()), s = h * 0.035;
    c.fillStyle = 'rgba(232,226,206,0.95)'; c.strokeStyle = ink(0.7); c.lineWidth = lw(0.0025);
    c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx, fy - s); c.lineTo(fx + s * 0.45, fy - s * 0.1); c.closePath(); c.fill(); c.stroke();
  }
  // ---------------- 下段：近岸（只剩中段宽度可见：内容集中在 0.25–0.75 w）
  const rock = (cx, by, rw, rh, flip) => {
    const P2 = [[cx - rw, by], [cx - rw * 0.9, by - rh * 0.5], [cx - rw * 0.5, by - rh * 0.85], [cx - rw * 0.1, by - rh], [cx + rw * 0.35, by - rh * 0.8], [cx + rw * 0.7, by - rh * 0.55], [cx + rw, by]];
    if (flip) for (const p of P2) p[0] = 2 * cx - p[0];
    const gg = c.createLinearGradient(0, by - rh, 0, by); gg.addColorStop(0, '#3f7f68'); gg.addColorStop(0.45, '#7fa88a'); gg.addColorStop(1, '#b8946a');
    c.fillStyle = gg; c.beginPath(); c.moveTo(...P2[0]); for (let i = 1; i < P2.length; i++) { const a = P2[i - 1], b = P2[i]; c.quadraticCurveTo(a[0] + (b[0] - a[0]) * 0.2, b[1], b[0], b[1]); } c.closePath(); c.fill();
    c.strokeStyle = ink(0.9); c.lineWidth = lw(0.006); c.stroke();
    // 折带皴
    c.lineWidth = lw(0.0035); c.strokeStyle = ink(0.6);
    for (let i = 0; i < 16; i++) { const xx = cx + (r() - 0.5) * rw * 1.4, yy = by - rh * (0.15 + 0.6 * r()), d = rw * (0.1 + 0.2 * r()); c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx + d, yy); c.lineTo(xx + d * 1.1, yy + rh * 0.12); c.stroke(); }
    c.fillStyle = 'rgba(16,46,30,0.85)';
    for (let i = 0; i < 14; i++) { c.beginPath(); c.ellipse(cx + (r() - 0.5) * rw * 1.2, by - rh * (0.6 + 0.35 * r()), lw(0.006), lw(0.0035), 0, 0, Math.PI * 2); c.fill(); }
  };
  const pineT = (px, py, s) => {
    c.strokeStyle = '#4d3524'; c.lineWidth = lw(0.012) * s / (h * 0.25); c.lineCap = 'round';
    c.beginPath(); c.moveTo(px, py); c.bezierCurveTo(px + s * 0.25, py - s * 0.35, px - s * 0.2, py - s * 0.65, px + s * 0.05, py - s); c.stroke();
    c.strokeStyle = ink(0.8); c.lineWidth = lw(0.003); c.stroke();
    for (const [dx, dy, ww] of [[0.05, -1.0, 0.36], [0.28, -0.78, 0.3], [-0.22, -0.66, 0.28], [0.18, -0.48, 0.24], [-0.12, -0.36, 0.2]]) {
      const cx = px + dx * s, cy = py + dy * s;
      c.fillStyle = 'rgba(30,78,52,0.92)'; c.beginPath(); c.ellipse(cx, cy, ww * s, ww * s * 0.26, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(12,34,22,0.95)'; c.lineWidth = lw(0.0022);
      for (let k = 0; k < 22; k++) { const a = Math.PI * (1.02 + 0.96 * k / 21); c.beginPath(); c.moveTo(cx, cy + ww * s * 0.05); c.lineTo(cx + Math.cos(a) * ww * s * (0.8 + 0.25 * r()), cy + Math.sin(a) * ww * s * 0.32); c.stroke(); }
    }
  };
  const willow = (px, py, s) => {
    c.strokeStyle = '#5a4432'; c.lineWidth = lw(0.008); c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px - s * 0.1, py - s * 0.5, px + s * 0.05, py - s * 0.9); c.stroke();
    c.strokeStyle = 'rgba(78,128,64,0.85)'; c.lineWidth = lw(0.0024);
    for (let k = 0; k < 40; k++) { const sx = px + s * (r() - 0.5) * 0.7, sy = py - s * (0.6 + 0.35 * r()); c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx + s * 0.05, sy + s * 0.2, sx + s * (r() - 0.5) * 0.08, sy + s * (0.35 + 0.25 * r())); c.stroke(); }
  };
  const pavilion = (px, py, s) => {
    c.fillStyle = '#c9bfa6'; c.fillRect(px - s * 0.6, py - s * 0.08, s * 1.2, s * 0.08);
    c.fillStyle = '#9a2a1e'; for (const ox of [-0.42, -0.14, 0.14, 0.42]) c.fillRect(px + ox * s - s * 0.025, py - s * 0.5, s * 0.05, s * 0.42);
    c.fillStyle = '#34403f'; c.beginPath(); c.moveTo(px - s * 0.78, py - s * 0.48); c.quadraticCurveTo(px - s * 0.5, py - s * 0.56, px - s * 0.3, py - s * 0.72); c.lineTo(px, py - s * 0.95); c.lineTo(px + s * 0.3, py - s * 0.72); c.quadraticCurveTo(px + s * 0.5, py - s * 0.56, px + s * 0.78, py - s * 0.48); c.closePath(); c.fill();
    c.strokeStyle = ink(0.9); c.lineWidth = lw(0.0028); c.stroke();
    c.fillStyle = '#d6a23a'; c.beginPath(); c.arc(px, py - s * 0.98, s * 0.03, 0, Math.PI * 2); c.fill();
  };
  const by = y + h * 0.76;
  rock(x + w * 0.32, by, w * 0.09, h * 0.2, false);
  rock(x + w * 0.69, by - h * 0.01, w * 0.08, h * 0.17, true);
  pavilion(x + w * 0.35, by - h * 0.17, h * 0.17);
  pineT(x + w * 0.27, by - h * 0.12, h * 0.3);
  pineT(x + w * 0.72, by - h * 0.13, h * 0.26);
  willow(x + w * 0.63, by - h * 0.12, h * 0.24);
  // 石拱小桥（连两岸）
  c.strokeStyle = ink(0.85); c.lineWidth = lw(0.004); c.fillStyle = '#d7cfbc';
  c.beginPath(); c.moveTo(x + w * 0.42, by - h * 0.06); c.quadraticCurveTo(x + w * 0.5, by - h * 0.14, x + w * 0.58, by - h * 0.06); c.lineTo(x + w * 0.58, by - h * 0.04); c.quadraticCurveTo(x + w * 0.5, by - h * 0.1, x + w * 0.42, by - h * 0.04); c.closePath(); c.fill(); c.stroke();
  // 渔舟 + 蓑笠翁
  const bx = x + w * 0.5, bY = by + h * 0.005;
  c.fillStyle = '#5a4030'; c.beginPath(); c.moveTo(bx - w * 0.035, bY - h * 0.012); c.quadraticCurveTo(bx, bY + h * 0.02, bx + w * 0.04, bY - h * 0.016); c.lineTo(bx + w * 0.03, bY - h * 0.005); c.quadraticCurveTo(bx, bY + h * 0.008, bx - w * 0.028, bY - h * 0.004); c.closePath(); c.fill();
  c.fillStyle = '#3a3a34'; c.beginPath(); c.moveTo(bx - w * 0.006, bY - h * 0.012); c.lineTo(bx + w * 0.006, bY - h * 0.012); c.lineTo(bx + w * 0.003, bY - h * 0.04); c.lineTo(bx - w * 0.003, bY - h * 0.04); c.closePath(); c.fill();
  c.fillStyle = '#c8b07a'; c.beginPath(); c.moveTo(bx - w * 0.01, bY - h * 0.038); c.lineTo(bx, bY - h * 0.055); c.lineTo(bx + w * 0.01, bY - h * 0.038); c.closePath(); c.fill();
  c.strokeStyle = ink(0.8); c.lineWidth = lw(0.0025); c.beginPath(); c.moveTo(bx + w * 0.004, bY - h * 0.03); c.lineTo(bx + w * 0.05, bY - h * 0.09); c.quadraticCurveTo(bx + w * 0.055, bY - h * 0.04, bx + w * 0.052, bY); c.stroke();
  // 芦苇
  c.strokeStyle = 'rgba(96,110,60,0.85)'; c.lineWidth = lw(0.0022);
  for (let i = 0; i < 26; i++) { const rx = x + w * (0.4 + 0.08 * r()) + (i % 2 ? w * 0.17 : 0), ry = by + h * 0.015; c.beginPath(); c.moveTo(rx, ry); c.quadraticCurveTo(rx + w * 0.004, ry - h * 0.03, rx + w * (r() - 0.3) * 0.01, ry - h * (0.04 + 0.03 * r())); c.stroke(); }
}

function flowerBird(c, x, y, w, h, rnd) {
  // 花鸟：一枝折枝花（梅/桃）+ 立在枝上的小鸟
  c.strokeStyle = '#4a3426'; c.lineCap = 'round';
  const bx = x + w * 0.1, by = y + h * 0.95;
  const br = [[bx, by, x + w * 0.45, y + h * 0.45, h * 0.035], [x + w * 0.45, y + h * 0.45, x + w * 0.85, y + h * 0.3, h * 0.022], [x + w * 0.3, y + h * 0.66, x + w * 0.35, y + h * 0.2, h * 0.018]];
  for (const [x0, y0, x1, y1, lw] of br) { c.lineWidth = lw; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2 + w * 0.05, (y0 + y1) / 2 + h * 0.08, x1, y1); c.stroke(); }
  const pink = rnd() < 0.5;
  if (c.__r2) {
    // 第 7 轮近景：枝上的叶片（双勾填色）
    const r2 = c.__r2;
    for (let i = 0; i < 12; i++) {
      const b = br[Math.floor(r2() * 3)], t = r2();
      const px = b[0] + (b[2] - b[0]) * t, py = b[1] + (b[3] - b[1]) * t, a = r2() * Math.PI * 2, L = h * (0.06 + 0.04 * r2());
      c.save(); c.translate(px, py); c.rotate(a);
      c.fillStyle = '#4f7a4a'; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(L * 0.5, -L * 0.28, L, 0); c.quadraticCurveTo(L * 0.5, L * 0.28, 0, 0); c.fill();
      c.strokeStyle = '#243c22'; c.lineWidth = Math.max(0.5, h * 0.004); c.stroke(); c.beginPath(); c.moveTo(0, 0); c.lineTo(L * 0.9, 0); c.stroke();
      c.restore();
    }
  }
  for (let i = 0; i < 16; i++) {
    const t = rnd(), b = br[Math.floor(rnd() * 3)];
    const px = b[0] + (b[2] - b[0]) * t + (rnd() - 0.5) * w * 0.03, py = b[1] + (b[3] - b[1]) * t + (rnd() - 0.5) * h * 0.06;
    const r = h * (0.025 + rnd() * 0.02);
    c.fillStyle = pink ? '#e9a6a6' : '#f5f2ea';
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; c.beginPath(); c.arc(px + Math.cos(a) * r * 0.6, py + Math.sin(a) * r * 0.6, r * 0.55, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = '#d09030'; c.beginPath(); c.arc(px, py, r * 0.25, 0, Math.PI * 2); c.fill();
    if (c.__r2) { c.strokeStyle = pink ? 'rgba(150,60,60,0.8)' : 'rgba(120,110,90,0.8)'; c.lineWidth = Math.max(0.5, r * 0.08); for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; c.beginPath(); c.arc(px + Math.cos(a) * r * 0.6, py + Math.sin(a) * r * 0.6, r * 0.55, 0, Math.PI * 2); c.stroke(); } }
  }
  // 小鸟
  const qx = x + w * 0.52, qy = y + h * 0.4;
  c.fillStyle = '#4c5f7a'; c.beginPath(); c.ellipse(qx, qy, w * 0.05, h * 0.07, -0.4, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#e8e0cc'; c.beginPath(); c.ellipse(qx + w * 0.01, qy + h * 0.025, w * 0.03, h * 0.04, -0.4, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#3b4a60'; c.beginPath(); c.arc(qx - w * 0.04, qy - h * 0.06, h * 0.04, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#c87a2a'; c.beginPath(); c.moveTo(qx - w * 0.065, qy - h * 0.065); c.lineTo(qx - w * 0.085, qy - h * 0.055); c.lineTo(qx - w * 0.065, qy - h * 0.05); c.fill();
  c.strokeStyle = '#3b4a60'; c.lineWidth = h * 0.02; c.beginPath(); c.moveTo(qx + w * 0.04, qy + h * 0.04); c.lineTo(qx + w * 0.1, qy + h * 0.12); c.stroke();
}
function jujin(P, x, y, w, h, rnd, shape) {
  // 聚锦：找头里的小画框（扇面 / 圆光 / 海棠），框内小景
  const c = P.c;
  c.save();
  const path = (g) => {
    if (shape === 0) { g.ellipse(x + w / 2, y + h / 2, w * 0.45, h * 0.42, 0, 0, Math.PI * 2); }
    else if (shape === 1) { const cx = x + w / 2, cy = y + h * 1.05; g.arc(cx, cy, h * 0.95, Math.PI * 1.22, Math.PI * 1.78); g.arc(cx, cy, h * 0.35, Math.PI * 1.78, Math.PI * 1.22, true); g.closePath(); }
    else { for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2; const k = 0.8 + 0.2 * Math.abs(Math.cos(2 * a)); const px = x + w / 2 + Math.cos(a) * w * 0.45 * k, py = y + h / 2 + Math.sin(a) * h * 0.42 * k; if (!i) g.moveTo(px, py); else g.lineTo(px, py); } g.closePath(); }
  };
  P.fill(C.white, path);
  c.beginPath(); path(c); c.clip();
  landscape(P, x, y, w, h, rnd);
  c.restore();
  P.stroke(C.gold, Math.max(2, h * 0.04), path, true);
}

// 一条彩画带：区域 (x0,y0,w,h)，按"檩 / 垫板 / 枋"三段
function drawBand(P, style, x0, y0, w, h, seed) {
  const rnd = mulberry32(seed);
  const [a, b] = ATLAS.bandSplit;
  const parts = [[y0, h * a], [y0 + h * a, h * b], [y0 + h * (a + b), h * (1 - a - b)]];
  const c = P.c;
  for (let pi = 0; pi < 3; pi++) {
    const [py, ph] = parts[pi];
    const isDian = pi === 1;
    // 青绿互换（"青箍头、青楞线"规则：上下构件青绿相反）
    const main = pi === 0 ? C.qing : C.lv, alt = pi === 0 ? C.lv : C.qing;
    const mainD = pi === 0 ? C.qingD : C.lvD;
    if (style === 'plain') {
      P.rect(isDian ? C.zhu : (pi === 0 ? C.lvD : C.zhuD), x0, py, w, ph);
      P.rect(C.black, x0, py + ph - 3, w, 3);
      continue;
    }
    if (isDian && style !== 'suzhi') {
      // 垫板：朱红地，和玺画金龙/行龙，旋子画小池子
      P.rect(C.zhu, x0, py, w, ph);
      if (style === 'hexi') { for (let k = 0; k < 3; k++) dragon(P, x0 + w * (0.06 + k * 0.31), py + ph * 0.04, w * 0.26, ph * 0.92, rnd, { flip: k % 2 === 1, thick: 0.11, amp: 0.16, clouds: false }); }
      else if (style === 'xuanzi') { for (let k = 0; k < 6; k++) clouds(P, x0 + w * (0.05 + k * 0.155), py + ph * 0.1, w * 0.12, ph * 0.8, rnd, C.lv, false); }
      else { for (let k = 0; k < 5; k++) clouds(P, x0 + w * (0.08 + k * 0.18), py + ph * 0.15, w * 0.1, ph * 0.7, rnd, C.lv, false); }
      P.goldRect(x0, py, w, 3); P.goldRect(x0, py + ph - 3, w, 3);
      continue;
    }
    // 底色（苏式垫板：朱红地）
    P.rect(isDian ? C.zhu : main, x0, py, w, ph);
    if (isDian) { clouds(P, x0 + w * 0.06, py + ph * 0.15, w * 0.2, ph * 0.7, rnd, C.lv, false); clouds(P, x0 + w * 0.74, py + ph * 0.15, w * 0.2, ph * 0.7, rnd, C.lv, false); }
    // 箍头（两端）
    const gt = w * 0.035;
    for (const ex of isDian ? [] : [x0, x0 + w - gt]) {
      P.rect(alt, ex, py, gt, ph);
      P.goldRect(ex + gt * 0.15, py, gt * 0.08, ph); P.goldRect(ex + gt * 0.77, py, gt * 0.08, ph);
      if (style === 'hexi') P.goldRect(ex + gt * 0.45, py, gt * 0.1, ph);
    }
    // 枋心范围
    const fx0 = x0 + w * 0.34, fx1 = x0 + w * 0.66;
    if (style === 'suzhi') {
      // 包袱：半圆形大画框（只在檩/枋两段画出对应的上/下部分）
      const bx = x0 + w * 0.5, bw = w * 0.24, top = y0 + h * 0.03, bot = y0 + h * 0.99;
      // 找头：聚锦小画框（檩、枋各一对，形状交替）
      if (!isDian) for (const [jx, k] of [[x0 + w * 0.17, 0], [x0 + w * 0.72, 1]]) jujin(P, jx, py + ph * 0.12, w * 0.1, ph * 0.76, mulberry32(seed * 3 + pi * 7 + k), (pi + k) % 3);
      c.save(); c.beginPath(); c.rect(x0, py, w, ph); c.clip();
      P.c.save(); P.m.save();
      // 烟云退晕（多层轮廓）
      const layers = ['#3d4f7a', '#5d72a0', '#8fa0c4', '#c9d2e6', C.white];
      for (let L = 0; L < layers.length; L++) {
        const k = 1 - L * 0.045;
        P.fill(layers[L], (g) => { g.moveTo(bx - bw * k, top); g.lineTo(bx + bw * k, top); g.quadraticCurveTo(bx + bw * k, bot * k + top * (1 - k), bx, bot - (bot - top) * (1 - k) * 0.5); g.quadraticCurveTo(bx - bw * k, bot * k + top * (1 - k), bx - bw * k, top); });
      }
      P.c.restore(); P.m.restore();
      c.restore();
      // 包袱心画在中段（只画一次，跨三段：在第二段时画会被垫板覆盖，所以在每段都画同一画面裁剪）
      c.save(); c.beginPath(); c.rect(x0, py, w, ph); c.clip();
      c.beginPath(); const k = 0.78; c.moveTo(bx - bw * k, top); c.lineTo(bx + bw * k, top); c.quadraticCurveTo(bx + bw * k, bot * 0.8 + top * 0.2, bx, bot - (bot - top) * 0.22); c.quadraticCurveTo(bx - bw * k, bot * 0.8 + top * 0.2, bx - bw * k, top); c.clip();
      landscape(P, bx - bw, top, bw * 2, bot - top, mulberry32(seed + 7), true);
      c.restore();
      // 卡子（软卡子：卷草）
      if (!isDian) for (const sx of [x0 + w * 0.07, x0 + w * 0.88]) clouds(P, sx, py + ph * 0.15, w * 0.05, ph * 0.7, rnd, C.gold, true);
      continue;
    }
    // 藻头与枋心分界的"圭线光"/ 括号线
    const zigzag = (xa, dir) => {
      P.goldLine(Math.max(3, ph * 0.05), (g) => {
        if (style === 'hexi') { g.moveTo(xa, py); g.lineTo(xa + dir * ph * 0.45, py + ph * 0.5); g.lineTo(xa, py + ph); }
        else { g.moveTo(xa, py); g.quadraticCurveTo(xa + dir * ph * 0.6, py + ph * 0.5, xa, py + ph); }
      });
    };
    zigzag(fx0, -1); zigzag(fx1, 1);
    // 皮条线（藻头内）
    zigzag(x0 + w * 0.12, 1); zigzag(x0 + w * 0.88, -1);
    // 枋心
    P.rect(mainD, fx0 + ph * 0.1, py + ph * 0.18, fx1 - fx0 - ph * 0.2, ph * 0.64);
    P.goldRect(fx0 + ph * 0.1, py + ph * 0.16, fx1 - fx0 - ph * 0.2, 3); P.goldRect(fx0 + ph * 0.1, py + ph * 0.82, fx1 - fx0 - ph * 0.2, 3);
    if (style === 'hexi') {
      // 枋心：二龙戏珠（左龙朝右、右龙朝左，珠在当中）
      const mw = (fx1 - fx0) / 2;
      dragon(P, fx0 + ph * 0.12, py + ph * 0.18, mw - ph * 0.12, ph * 0.64, rnd, { flip: true, pearl: false, thick: 0.1, amp: 0.17 });
      dragon(P, fx0 + mw, py + ph * 0.18, mw - ph * 0.12, ph * 0.64, rnd, { thick: 0.1, amp: 0.17 });
    }
    else { // 旋子枋心：一字枋心/墨线
      P.rect(C.black, fx0 + ph * 0.3, py + ph * 0.47, fx1 - fx0 - ph * 0.6, Math.max(2, ph * 0.06));
    }
    // 藻头：和玺画升降龙（金），旋子画旋花
    for (const [zx0, zx1] of [[x0 + w * 0.05, fx0 - ph * 0.3], [fx1 + ph * 0.3, x0 + w * 0.95]]) {
      const zw = zx1 - zx0;
      if (style === 'hexi') {
        // 藻头：圭线光内的升降龙（朝向枋心）
        P.rect(alt, zx0 + zw * 0.15, py + ph * 0.12, zw * 0.7, ph * 0.76);
        P.goldLine(Math.max(2, ph * 0.03), (g) => g.rect(zx0 + zw * 0.15, py + ph * 0.12, zw * 0.7, ph * 0.76));
        dragon(P, zx0 + zw * 0.16, py + ph * 0.1, zw * 0.68, ph * 0.8, rnd, { flip: zx0 < x0 + w * 0.5, rise: 0.6, thick: 0.1, amp: 0.12, clouds: false });
      } else {
        // 旋子"一整二破"：当中一整团、两端各半团（按长度加整团），找头底色青绿
        const r = ph * 0.42;
        const n = Math.max(1, Math.round(zw / (2.1 * r)) - 1);
        c.save(); c.beginPath(); c.rect(zx0, py, zw, ph); c.clip(); P.m.save(); P.m.beginPath(); P.m.rect(zx0, py, zw, ph); P.m.clip();
        const ends = [zx0, zx1];
        for (const ex of ends) xuanhua(P, ex, py + ph * 0.5, r, alt, C.white);
        for (let k = 0; k < n; k++) xuanhua(P, zx0 + (k + 1) * zw / (n + 1), py + ph * 0.5, r, alt, C.white);
        c.restore(); P.m.restore();
        for (const ex of ends) P.goldLine(Math.max(2, ph * 0.03), (g) => { g.moveTo(ex, py); g.lineTo(ex, py + ph); });
      }
    }
    // 上下棱线
    P.goldRect(x0, py, w, 2.5); P.rect(C.black, x0, py + ph - 3, w, 3);
  }
}

function drawSwatch(P, name, x, y) {
  const s = SW;
  const fill = { blue: C.qing, green: C.lv, red: C.zhu, gold: C.gold, blueW: C.qing, greenW: C.lv, dark: '#2a2420', white: C.white, blueG: C.qing, greenG: C.lv, redG: C.zhu, paper: '#d9cfb2', bofeng: C.zhu, zhu: C.zhu }[name] || C.qing;
  P.rect(fill, x, y, s, s, name === 'gold');
  if (/W$/.test(name)) { P.rect(C.white, x, y, s, 3); P.rect(C.white, x, y + s - 3, s, 3); P.rect(C.white, x, y, 3, s); P.rect(C.white, x + s - 3, y, 3, s); P.rect(C.black, x + 3, y + 3, s - 6, 1.5); }
  if (/G$/.test(name)) {
    // 第 6 轮：金线内加一道晕色（浅一色阶，斗拱"金线 + 晕"），4K 近景斗拱不再是平涂色块
    const yun = { blueG: '#5b86ab', greenG: '#62a487', redG: '#b0442f' }[name];
    if (yun) { P.rect(yun, x + 4, y + 4, s - 8, 5); P.rect(yun, x + 4, y + s - 9, s - 8, 5); P.rect(yun, x + 4, y + 4, 5, s - 8); P.rect(yun, x + s - 9, y + 4, 5, s - 8); }
    P.goldRect(x, y, s, 4); P.goldRect(x, y + s - 4, s, 4); P.goldRect(x, y, 4, s); P.goldRect(x + s - 4, y, 4, s);
  }
  if (name === 'feiTou') { // 飞椽头：绿地金万字
    P.rect(C.lv, x, y, s, s);
    P.goldLine(6, (g) => { const c = s / 2, r = s * 0.28; g.moveTo(x + c - r, y + c - r); g.lineTo(x + c, y + c - r); g.lineTo(x + c, y + c + r); g.lineTo(x + c + r, y + c + r); g.moveTo(x + c + r, y + c - r); g.lineTo(x + c + r, y + c); g.lineTo(x + c - r, y + c); g.lineTo(x + c - r, y + c + r); });
    P.goldRect(x, y, s, 3); P.goldRect(x, y + s - 3, s, 3); P.goldRect(x, y, 3, s); P.goldRect(x + s - 3, y, 3, s);
  }
  if (name === 'yanTou') { // 檐椽头：青地龙眼（同心圆退晕）
    P.rect(C.qingD, x, y, s, s);
    for (const [r, col] of [[0.46, C.qing], [0.34, '#6f93b3'], [0.22, C.white], [0.1, C.qingD]]) P.fill(col, (g) => g.arc(x + s / 2, y + s / 2, s * r, 0, Math.PI * 2));
  }
  if (name === 'bofeng') { // 博风板：朱红地，金梅花钉
    for (let k = 0; k < 3; k++) P.fill(C.gold, (g) => g.arc(x + s * (0.2 + k * 0.3), y + s / 2, 5, 0, Math.PI * 2), true);
  }
}

function drawGable(P, x, y, w, h) {
  // 山花：朱红地 + 金绶带（中央下垂的博缝绶带，两侧卷草）
  P.rect(C.zhu, x, y, w, h);
  const cx = x + w / 2;
  P.goldLine(10, (g) => { g.moveTo(cx - w * 0.3, y + h * 0.3); g.quadraticCurveTo(cx, y + h * 0.55, cx + w * 0.3, y + h * 0.3); });
  P.goldLine(7, (g) => { g.moveTo(cx - w * 0.06, y + h * 0.45); g.lineTo(cx - w * 0.09, y + h * 0.9); g.moveTo(cx + w * 0.06, y + h * 0.45); g.lineTo(cx + w * 0.09, y + h * 0.9); });
  P.fill(C.gold, (g) => g.arc(cx, y + h * 0.42, h * 0.08, 0, Math.PI * 2), true);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const px = cx + s * w * (0.18 + k * 0.1), py = y + h * (0.55 + k * 0.08);
    P.goldLine(5, (g) => { g.arc(px, py, h * 0.06, 0, Math.PI * 1.5); });
  }
}

function drawPlaque(P, x, y, w, h) {
  P.rect(C.goldD, x, y, w, h, true);
  P.goldRect(x + 6, y + 6, w - 12, h - 12);
  P.rect('#203a64', x + 22, y + 22, w - 44, h - 44);
  // 金字：程序化笔画组成的"字"（横、竖、撇、捺、点），不对应具体文字
  const rnd = mulberry32(4242);
  for (let k = 0; k < 3; k++) {
    const cx = x + w * (0.25 + k * 0.25), cy = y + h / 2, r = h * 0.24;
    const n = 5 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      const t = rnd();
      const ax = cx + (rnd() - 0.5) * r * 1.4, ay = cy + (rnd() - 0.5) * r * 1.6;
      P.goldLine(5 + rnd() * 3, (g) => {
        if (t < 0.35) { g.moveTo(ax - r * (0.3 + rnd() * 0.4), ay); g.quadraticCurveTo(ax, ay - r * 0.06, ax + r * (0.3 + rnd() * 0.4), ay + r * 0.03); }
        else if (t < 0.6) { g.moveTo(ax, ay - r * (0.3 + rnd() * 0.5)); g.lineTo(ax + r * 0.02, ay + r * (0.3 + rnd() * 0.5)); }
        else if (t < 0.78) { g.moveTo(ax + r * 0.2, ay - r * 0.3); g.quadraticCurveTo(ax, ay + r * 0.1, ax - r * 0.4, ay + r * 0.45); }
        else if (t < 0.92) { g.moveTo(ax - r * 0.15, ay - r * 0.2); g.quadraticCurveTo(ax + r * 0.1, ay + r * 0.2, ax + r * 0.45, ay + r * 0.4); }
        else { g.moveTo(ax, ay); g.lineTo(ax + r * 0.1, ay + r * 0.12); }
      });
    }
  }
}

// 槅扇：外框（大边/抹头）、棂心（上 0.6）、绦环板、裙板、下绦环板
function drawLeaf(P, k, x, y, w, h) {
  const pattern = k % 4, green = k >= 4;
  const frame = green ? '#2e5e44' : C.zhu, frameD = green ? '#1f4430' : C.zhuD;
  const paper = '#d8cfb4', shadow = '#3a332c';
  const h0 = P.h, hg0 = P.hg;
  P.h = 175; P.hg = 215;   // 浮雕高度：边梃/抹头凸起，棂条最高，窗纸、绦环板、裙板心下凹
  P.rect(frame, x, y, w, h);
  const b = w * 0.09; // 边梃宽
  const lx = x + b, lw = w - 2 * b;
  const ly = y + b, lh = h * 0.58;
  // 棂心底：窗纸（背光呈暖灰）+ 阴影
  P.h = 25; P.rect(paper, lx, ly, lw, lh);
  P.h = 240;
  const c = P.c;
  const g2 = c.createLinearGradient(0, ly, 0, ly + lh); g2.addColorStop(0, 'rgba(40,30,20,0.25)'); g2.addColorStop(1, 'rgba(40,30,20,0.05)');
  c.fillStyle = g2; c.fillRect(lx, ly, lw, lh);
  const bar = Math.max(3, w * 0.03);
  const line = (x0, y0, x1, y1) => P.stroke(frame, bar, (g) => { g.moveTo(x0, y0); g.lineTo(x1, y1); });
  c.save(); c.beginPath(); c.rect(lx, ly, lw, lh); c.clip(); P.m.save(); P.m.beginPath(); P.m.rect(lx, ly, lw, lh); P.m.clip();
  if (pattern === 0) {
    // 步步锦：由外向内的一圈圈短棂交错
    for (let r = 0; r < 5; r++) {
      const ix = lx + r * lw * 0.1, iy = ly + r * lh * 0.045, iw = lw - 2 * r * lw * 0.1, ih = lh - 2 * r * lh * 0.045;
      if (iw <= 0 || ih <= 0) break;
      const ho = r % 2 === 0;
      for (let t = 0; t < 4; t++) {
        if (ho) line(ix, iy + ih * (0.15 + t * 0.23), ix + iw * 0.35, iy + ih * (0.15 + t * 0.23));
        else line(ix + iw * (0.2 + t * 0.2), iy, ix + iw * (0.2 + t * 0.2), iy + ih * 0.06);
      }
      line(ix, iy, ix + iw, iy); line(ix, iy + ih, ix + iw, iy + ih); line(ix, iy, ix, iy + ih); line(ix + iw, iy, ix + iw, iy + ih);
    }
    for (let t = 1; t < 8; t++) line(lx + lw * 0.5, ly + lh * t / 8 - lh * 0.03, lx + lw * 0.5, ly + lh * t / 8 + lh * 0.03);
  } else if (pattern === 1) {
    // 灯笼框：中央大空心框 + 四周细格
    const ix = lx + lw * 0.22, iy = ly + lh * 0.1, iw = lw * 0.56, ih = lh * 0.8;
    for (let t = 0; t <= 6; t++) { line(lx, ly + lh * t / 6, ix, ly + lh * t / 6); line(ix + iw, ly + lh * t / 6, lx + lw, ly + lh * t / 6); }
    for (let t = 0; t <= 3; t++) { line(ix + iw * t / 3, ly, ix + iw * t / 3, iy); line(ix + iw * t / 3, iy + ih, ix + iw * t / 3, ly + lh); }
    line(ix, iy, ix + iw, iy); line(ix, iy + ih, ix + iw, iy + ih); line(ix, iy, ix, iy + ih); line(ix + iw, iy, ix + iw, iy + ih);
    // 团花卡子
    for (const [px, py] of [[ix, iy], [ix + iw, iy], [ix, iy + ih], [ix + iw, iy + ih]]) P.fill(C.gold, (g) => g.arc(px, py, bar * 1.6, 0, Math.PI * 2), true);
  } else if (pattern === 2) {
    // 龟背锦：六边形网格
    const r = lw * 0.13, hgt = r * Math.sqrt(3);
    for (let j = -1; j * hgt < lh + hgt; j++) for (let i = -1; i * r * 1.5 < lw + r; i++) {
      const cx = lx + i * r * 1.5, cy = ly + j * hgt + (i % 2 ? hgt / 2 : 0);
      P.stroke(frame, bar, (g) => { for (let a = 0; a <= 6; a++) { const t = (a / 6) * Math.PI * 2; const px = cx + Math.cos(t) * r * 0.82, py = cy + Math.sin(t) * r * 0.82; if (!a) g.moveTo(px, py); else g.lineTo(px, py); } });
    }
  } else {
    // 冰裂纹：随机折线
    const rnd = mulberry32(991 + k);
    const pts = []; for (let i = 0; i < 70; i++) pts.push([lx + rnd() * lw, ly + rnd() * lh]);
    for (const p of pts) { let best = null, bd = 1e9; for (const q of pts) { if (q === p) continue; const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d < bd) { bd = d; best = q; } } line(p[0], p[1], best[0], best[1]); const q2 = pts[Math.floor(rnd() * pts.length)]; let b2 = null, bd2 = 1e9; for (const q of pts) { if (q === p || q === best) continue; const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d < bd2) { bd2 = d; b2 = q; } } if (b2) line(p[0], p[1], b2[0], b2[1]); void q2; }
  }
  c.restore(); P.m.restore();
  // 仔边
  P.h = 205;
  P.stroke(frameD, bar, (g) => g.rect(lx, ly, lw, lh));
  // 绦环板（板心下凹，金线与团花凸起）
  P.h = 105;
  const ty = ly + lh + b * 0.8, th = h * 0.07;
  P.rect(frameD, lx, ty, lw, th);
  P.goldLine(2.5, (g) => g.rect(lx + 5, ty + 5, lw - 10, th - 10));
  P.fill(C.gold, (g) => g.ellipse(lx + lw / 2, ty + th / 2, lw * 0.18, th * 0.22, 0, 0, Math.PI * 2), true);
  // 裙板
  const qy = ty + th + b * 0.8, qh = h * 0.2;
  P.rect(frameD, lx, qy, lw, qh);
  P.goldLine(3, (g) => g.rect(lx + 7, qy + 7, lw - 14, qh - 14));
  P.goldLine(3, (g) => { g.ellipse(lx + lw / 2, qy + qh / 2, lw * 0.25, qh * 0.3, 0, 0, Math.PI * 2); });
  // 下绦环板
  const dy = qy + qh + b * 0.8, dh = y + h - b - dy;
  if (dh > 4) { P.rect(frameD, lx, dy, lw, dh); P.goldLine(2, (g) => g.rect(lx + 4, dy + 4, lw - 8, dh - 8)); }
  // 面叶（金属合页饰件）
  for (const yy of [ty, qy]) P.goldRect(x, yy - 2, b * 1.3, th * 0.6);
  P.h = h0; P.hg = hg0;
}

/** 滴珠板：上下金线，连续如意云头（白粉勾边、退晕），云头之间金点 */
function drawDizhu(P, k, x, y, w, h) {
  const ground = k === 0 ? C.lvD : C.qingD, cloud = k === 0 ? C.qing : C.lv, cloudL = k === 0 ? '#6f93b3' : '#77b096';
  P.rect(ground, x, y, w, h);
  const n = 16, cw = w / n;
  for (let i = 0; i < n; i++) {
    const cx = x + (i + 0.5) * cw, cy = y + h * 0.56, r = h * 0.3;
    // 如意头：三瓣云 + 下垂尖
    const ruyi = (g, s2) => {
      const rr = r * s2;
      g.moveTo(cx - rr * 1.9, cy + rr * 0.2);
      g.quadraticCurveTo(cx - rr * 2.0, cy - rr * 1.2, cx - rr * 0.9, cy - rr * 0.9);
      g.quadraticCurveTo(cx - rr * 0.6, cy - rr * 2.0, cx, cy - rr * 1.5);
      g.quadraticCurveTo(cx + rr * 0.6, cy - rr * 2.0, cx + rr * 0.9, cy - rr * 0.9);
      g.quadraticCurveTo(cx + rr * 2.0, cy - rr * 1.2, cx + rr * 1.9, cy + rr * 0.2);
      g.quadraticCurveTo(cx + rr * 0.8, cy + rr * 0.3, cx, cy + rr * 1.35);
      g.quadraticCurveTo(cx - rr * 0.8, cy + rr * 0.3, cx - rr * 1.9, cy + rr * 0.2);
    };
    P.at(150, () => P.fill(C.white, (g) => ruyi(g, 1.12)));
    P.at(130, () => P.fill(cloudL, (g) => ruyi(g, 1.0)));
    P.at(115, () => P.fill(cloud, (g) => ruyi(g, 0.72)));
    P.at(100, () => P.fill(k === 0 ? C.qingD : C.lvD, (g) => ruyi(g, 0.36)));
    // 云头之间金点
    P.fill(C.gold, (g) => g.arc(x + i * cw, y + h * 0.42, h * 0.07, 0, Math.PI * 2), true);
  }
  P.goldRect(x, y, w, 2.2); P.goldRect(x, y + h - 2.2, w, 2.2);
  P.rect(C.white, x, y + 2.2, w, 1.2); P.rect(C.white, x, y + h - 3.4, w, 1.2);
}

function drawRailing(P, k, x, y, w, h) {
  // 透空图案：背景用暗色（阴影里看到的远处），格子用绿/红漆
  P.rect('#2a2a26', x, y, w, h);
  const col = k === 0 ? '#2e5e44' : C.zhu;
  const bar = 6;
  const line = (x0, y0, x1, y1) => P.stroke(col, bar, (g) => { g.moveTo(x0, y0); g.lineTo(x1, y1); });
  line(x, y + bar / 2, x + w, y + bar / 2); line(x, y + h - bar / 2, x + w, y + h - bar / 2);
  if (k === 0) { // 倒挂楣子：步步锦
    for (let i = 0; i < 16; i++) { const px = x + (i + 0.5) * w / 16; line(px, y, px, y + h * (i % 2 ? 0.5 : 0.75)); }
    line(x, y + h * 0.5, x + w, y + h * 0.5);
    for (let i = 0; i < 8; i++) line(x + (i + 0.25) * w / 8, y + h * 0.75, x + (i + 0.75) * w / 8, y + h * 0.75);
  } else { // 坐凳栏杆：竖棂
    for (let i = 0; i <= 20; i++) { const px = x + i * w / 20; line(px, y, px, y + h); }
    line(x, y + h * 0.5, x + w, y + h * 0.5);
  }
}

// ------------------------------------------------------------------ 构建
let _tex = null, _texC = null;
/** 第 7 轮：close = 近景精模图集（同布局；包袱心、聚锦加墨线勾勒、皴、松针、点叶、叶片等细节） */
function atlasTextures(close = false) {
  if (close) {
    if (_texC) return _texC;
    _texC = buildAtlas(true);
    return _texC;
  }
  if (_tex) return _tex;
  _tex = buildAtlas(false);
  return _tex;
}
/**
 * 第 8 轮：近景图集的颜色画布按输出分辨率自适应——输出宽 ≥ 3000 px（4K）且显卡允许时用 3 倍（6144²），
 * 否则同原图集 2 倍（4096²）。掩码画布（浮雕 / 粗糙度 / 金属）仍是 2 倍。只影响近景图集，镜头 1–11 不变。
 */
function closeScale() {
  if (typeof window === 'undefined') return SC;
  const r = window.engine?.renderer;
  const wpx = r?.domElement?.width || 0, maxT = r?.capabilities?.maxTextureSize || 4096;
  return wpx >= 3000 && maxT >= S * 3 ? 3 : SC;
}
function buildAtlas(close) {
  let _tex = null;
  // 第 3 轮：画布按 SC 倍超采样（布局仍按 2048 逻辑像素，atlasRect 不变），4K 近景下彩画不糊
  const SCc = close ? closeScale() : SC;
  const cv = makeCanvas(S * SCc, S * SCc), mv = makeCanvas(S * SC, S * SC);
  if (!cv) { // 非浏览器（node 测试）：返回占位纹理
    const d = new Uint8Array([200, 60, 40, 255]);
    const t = new THREE.DataTexture(d, 1, 1); t.needsUpdate = true;
    _tex = { map: t, mask: t };
    return _tex;
  }
  const ctx = cv.getContext('2d'), mctx = mv.getContext('2d');
  ctx.scale(SCc, SCc); mctx.scale(SC, SC);
  if (close) console.log(`[arch-cn] 近景彩画图集 ${S * SCc}²`);
  ctx.fillStyle = C.zhu; ctx.fillRect(0, 0, S, S);
  mctx.fillStyle = 'rgb(90,192,0)'; mctx.fillRect(0, 0, S, S);
  const P = new Painter(ctx, mctx);
  P.close = close; P.r2 = mulberry32(77013);
  STYLES.forEach((s, i) => drawBand(P, s, 0, i * BAND_H, S, BAND_H, 1000 + i));
  SWATCHES.forEach((s, i) => drawSwatch(P, s, i * SW, SW_Y));
  drawGable(P, ...RECTS.gable);
  drawPlaque(P, ...RECTS.plaque);
  drawRailing(P, 0, ...RECTS['railing.0']);
  drawRailing(P, 1, ...RECTS['railing.1']);
  drawDizhu(P, 0, ...RECTS['dizhu.0']);
  drawDizhu(P, 1, ...RECTS['dizhu.1']);
  for (let k = 0; k < 8; k++) drawLeaf(P, k, ...RECTS['leaf.' + k]);
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16;   // 第 6 轮 8 → 16：掠射角下梁枋彩画不糊（渲染器按硬件上限截断）
  map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter;
  const mask = new THREE.CanvasTexture(mv);
  mask.colorSpace = THREE.NoColorSpace; mask.anisotropy = 8;
  _tex = { map, mask };
  return _tex;
}

const HEAD = /* glsl */ `${NOISE_TEX_HEAD}
uniform float uBump;`;
// 浮雕：掩码 R 通道为高度（沥粉贴金、棂条、边梃），按屏幕导数做凹凸（Mikkelsen 法），近处才生效
const NORMAL = /* glsl */ `
  {
    vec2 uv = vRoughnessMapUv;
    float fade = 1.0 - smoothstep(12.0, 45.0, length(cameraPosition - cgP));
    if (fade > 0.0) {
      vec2 dx = dFdx(uv), dy = dFdy(uv);
      float H0 = texture2D(roughnessMap, uv).r;
      float dBx = uBump * fade * (texture2D(roughnessMap, uv + dx).r - H0);
      float dBy = uBump * fade * (texture2D(roughnessMap, uv + dy).r - H0);
      vec3 sx = dFdx(cgP), sy = dFdy(cgP);
      vec3 R1 = cross(sy, cgN), R2 = cross(cgN, sx);
      float fDet = dot(sx, R1);
      vec3 grad = sign(fDet) * (dBx * R1 + dBy * R2);
      vec3 nn = normalize(abs(fDet) * cgN - grad);
      cgBump = nn - cgN;
    }
  }
`;
const COLOR = /* glsl */ `
  {
    vec4 lo = cgN4(cgP * 0.6), hi = cgN4(cgR1 * cgP * 9.0);
    // 褪色、积尘：整体轻微发灰，低频斑驳
    float f = 0.15 * lo.x + 0.08 * hi.y;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))) * 1.05, f);
    diffuseColor.rgb *= 0.9 + 0.14 * lo.y;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.19, 0.17), clamp(cgN.y, 0.0, 1.0) * 0.25);
  }
`;
// 第 7 轮：近景精模（close）——人眼高度近景里梁枋、斗拱离机位 2–20 m：
//   沥粉凸起的淡出距离 12–45 m → 30–90 m、凸起加强；颜料旧色（青绿褪浅、朱红发暗）、
//   小片剥落露出浅灰地仗（成片区域内的胞元，避开贴金：掩码 B 通道），棱边与下皮积尘。
const NORMAL_CLOSE = NORMAL.replace('smoothstep(12.0, 45.0,', 'smoothstep(30.0, 90.0,');
const COLOR_CLOSE = COLOR + /* glsl */ `
  {
    vec4 pigment = texture2D(roughnessMap, vRoughnessMapUv);
    float gold = pigment.b;
    float near = 1.0 - smoothstep(8.0, 40.0, length(cameraPosition - cgP));
    // 只在沥粉线脚的低侧收暗，贴金随凸起提亮；不烘入固定方向的阴影。
    vec2 texel = 1.0 / vec2(textureSize(roughnessMap, 0));
    vec2 uv = vRoughnessMapUv;
    float surround = (texture2D(roughnessMap, uv + texel.xy).r + texture2D(roughnessMap, uv - texel.xy).r
                    + texture2D(roughnessMap, uv + vec2(texel.x, -texel.y)).r
                    + texture2D(roughnessMap, uv + vec2(-texel.x, texel.y)).r) * 0.25;
    float foot = max(0.0, surround - pigment.r);
    diffuseColor.rgb *= 1.0 + near * (0.12 * gold * pigment.r - 0.52 * foot - 0.09 * max(0.0, -cgN.y));
    vec2 vo = cgVoronoi3(cgP * 55.0);
    float region = smoothstep(0.74, 0.9, cgN4(cgP * 2.3 + 11.0).x);
    float cid = cgHash13(floor(cgP * 27.5) + 0.71);
    float aa = fwidth(vo.y - vo.x) + 0.02;
    float flake = region * step(0.72, cid) * smoothstep(aa * 0.5, aa * 1.5, vo.y - vo.x) * (1.0 - gold) * near;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.26, 0.245, 0.215) * (0.85 + 0.3 * cgN4(cgP * 40.0).x), flake * 0.8);
    // 细裂纹（颜料层龟裂，极淡）
    float crk = (1.0 - smoothstep(0.0, aa + 0.02, vo.y - vo.x)) * smoothstep(0.5, 0.8, cgN4(cgP * 3.7).y) * (1.0 - gold) * near;
    diffuseColor.rgb *= 1.0 - 0.18 * crk;
    cgPaintFlake = flake;
  }
`;
const HEAD_CLOSE = HEAD + `\nfloat cgPaintFlake = 0.0;\n`;
/** 共享彩画材质（图集 + 金/粗糙度掩码）；o.close = 第 7 轮近景精模 */
export function paintedMaterial(o = {}) {
  const close = !!o.close;
  return cached('painted:' + (o.side ?? 0) + (close ? ':c' : ''), () => {
    const { map, mask } = atlasTextures(close);
    const m = proceduralMaterial({
      name: close ? 'painted-close' : 'painted',
      params: { color: 0xffffff, map, roughness: 1, metalness: 1, roughnessMap: mask, metalnessMap: mask, side: o.side ?? THREE.FrontSide },
      uniforms: { uNoise3D: { value: noiseTexture() }, uBump: { value: close ? 0.006 : 0.004 } },
      head: close ? HEAD_CLOSE : HEAD, color: close ? COLOR_CLOSE : COLOR, normal: close ? NORMAL_CLOSE : NORMAL,
      ...(close ? { roughness: 'roughnessFactor = mix(roughnessFactor, 0.95, cgPaintFlake);' } : {}),
    });
    return m;
  });
}
