// 彩画与小木作图集：一张 2048² canvas 图集（颜色）+ 一张同布局的掩码图（金/粗糙度），全部在代码里画。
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
// 颜色按 ART_BIBLE 线性反照率换算为 sRGB 绘制（纹理 colorSpace = sRGB）。
import * as THREE from 'three';
import { proceduralMaterial, cached } from '../core/materials.js';
import { NOISE_TEX_HEAD, noiseTexture } from './marble.js';
import { mulberry32 } from '../core/rng.js';

const S = 2048;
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

// 金色绘制：同时写入颜色画布（金）与掩码画布（金属）
class Painter {
  constructor(ctx, mctx) { this.c = ctx; this.m = mctx; }
  fill(color, pathFn, gold = false) {
    const { c, m } = this;
    c.fillStyle = color; c.beginPath(); pathFn(c); c.fill();
    m.fillStyle = gold ? '#00' + '5aff' : '#00c000'; m.beginPath(); pathFn(m); m.fill();
  }
  stroke(color, width, pathFn, gold = false) {
    const { c, m } = this;
    c.strokeStyle = color; c.lineWidth = width; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath(); pathFn(c); c.stroke();
    m.strokeStyle = gold ? '#005aff' : '#00c000'; m.lineWidth = width; m.lineJoin = 'round'; m.lineCap = 'round'; m.beginPath(); pathFn(m); m.stroke();
  }
  rect(color, x, y, w, h, gold = false) { this.fill(color, (g) => g.rect(x, y, w, h), gold); }
  goldRect(x, y, w, h) { this.rect(C.gold, x, y, w, h, true); }
  goldLine(w, pathFn) { this.stroke(C.gold, w, pathFn, true); }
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
function dragon(P, x, y, w, h, rnd) {
  // 金龙（意象）：粗壮波浪龙身（描深金边、鳞点）、背鳍、四爪、龙头、火焰珠、周围金云
  const amp = h * 0.2, cy = y + h * 0.52;
  const body = (t) => [x + w * (0.14 + 0.7 * t), cy + Math.sin(t * Math.PI * 2.2 + 0.6) * amp * (0.7 + 0.3 * t)];
  const path = (g, off = 0) => { for (let i = 0; i <= 48; i++) { const t = i / 48; const [px, py] = body(t); if (!i) g.moveTo(px, py + off); else g.lineTo(px, py + off); } };
  P.stroke(C.goldD, h * 0.2, (g) => path(g), true);
  P.stroke(C.gold, h * 0.15, (g) => path(g), true);
  // 鳞
  for (let i = 2; i < 46; i += 2) { const [px, py] = body(i / 48); P.fill(C.goldD, (g) => g.arc(px, py, h * 0.025, 0, Math.PI * 2), true); }
  // 背鳍
  for (let i = 3; i < 44; i += 4) { const [px, py] = body(i / 48); P.fill(C.gold, (g) => { g.moveTo(px - h * 0.03, py - h * 0.06); g.lineTo(px, py - h * 0.16); g.lineTo(px + h * 0.04, py - h * 0.06); }, true); }
  // 爪
  for (let k = 0; k < 4; k++) {
    const [px, py] = body(0.16 + k * 0.2);
    const sgn = k % 2 ? -1 : 1;
    P.goldLine(h * 0.04, (g) => { g.moveTo(px, py); g.lineTo(px + h * 0.1, py + sgn * h * 0.18); g.lineTo(px + h * 0.18, py + sgn * h * 0.2); });
    for (let f = -1; f <= 1; f++) P.goldLine(h * 0.02, (g) => { g.moveTo(px + h * 0.18, py + sgn * h * 0.2); g.lineTo(px + h * 0.24, py + sgn * h * (0.2 + f * 0.05)); });
  }
  // 龙头：鬃毛 + 角 + 口
  const [hx, hy] = body(0);
  P.fill(C.gold, (g) => g.ellipse(hx - h * 0.04, hy, h * 0.15, h * 0.11, -0.2, 0, Math.PI * 2), true);
  P.goldLine(h * 0.03, (g) => { g.moveTo(hx, hy - h * 0.08); g.lineTo(hx + h * 0.1, hy - h * 0.25); g.moveTo(hx - h * 0.05, hy - h * 0.08); g.lineTo(hx + h * 0.02, hy - h * 0.27); });
  P.fill(C.goldD, (g) => g.arc(hx - h * 0.09, hy - h * 0.02, h * 0.025, 0, Math.PI * 2), true);
  P.goldLine(h * 0.02, (g) => { g.moveTo(hx - h * 0.18, hy + h * 0.02); g.quadraticCurveTo(hx - h * 0.3, hy + h * 0.12, hx - h * 0.22, hy + h * 0.2); });
  // 火焰珠
  const fx = x + w * 0.04, fy = cy - amp * 0.9;
  P.fill('#c8462a', (g) => g.arc(fx, fy, h * 0.07, 0, Math.PI * 2));
  for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; P.goldLine(h * 0.018, (g) => { g.moveTo(fx + Math.cos(a) * h * 0.08, fy + Math.sin(a) * h * 0.08); g.lineTo(fx + Math.cos(a + 0.3) * h * 0.14, fy + Math.sin(a + 0.3) * h * 0.14); }); }
  // 金云
  clouds(P, x + w * 0.55, y + h * 0.02, w * 0.3, h * 0.3, rnd, C.gold, true);
}
function xuanhua(P, cx, cy, r, base, light) {
  // 旋花：同心花瓣环（头路瓣、二路瓣）+ 旋眼
  for (let ring = 2; ring >= 0; ring--) {
    const rr = r * (0.4 + ring * 0.3), n = 6 + ring * 3;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + ring * 0.3;
      P.fill(ring % 2 ? light : base, (g) => g.ellipse(cx + Math.cos(a) * rr * 0.75, cy + Math.sin(a) * rr * 0.75, rr * 0.32, rr * 0.2, a, 0, Math.PI * 2));
      P.stroke(C.white, Math.max(1, r * 0.035), (g) => g.ellipse(cx + Math.cos(a) * rr * 0.75, cy + Math.sin(a) * rr * 0.75, rr * 0.32, rr * 0.2, a, 0, Math.PI * 2));
    }
  }
  P.fill(C.gold, (g) => g.arc(cx, cy, r * 0.2, 0, Math.PI * 2), true);
  P.stroke(C.black, Math.max(1, r * 0.03), (g) => g.arc(cx, cy, r * 0.2, 0, Math.PI * 2));
}
function landscape(P, x, y, w, h, rnd) {
  // 包袱心：淡彩山水（远山、近树、水面）
  const c = P.c;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  const grd = c.createLinearGradient(0, y, 0, y + h); grd.addColorStop(0, '#f2ecda'); grd.addColorStop(1, '#e2d8bd');
  c.fillStyle = grd; c.fillRect(x, y, w, h);
  for (let layer = 0; layer < 3; layer++) {
    const col = ['#a9b8b6', '#7f9a8c', '#4f6f5c'][layer];
    c.fillStyle = col; c.beginPath(); c.moveTo(x, y + h);
    const base = y + h * (0.55 + layer * 0.12);
    for (let i = 0; i <= 24; i++) { const t = i / 24; c.lineTo(x + w * t, base - h * (0.12 + 0.25 * Math.abs(Math.sin(t * (3 + layer) + rnd() * 0.5 + layer))) * (1 - layer * 0.2)); }
    c.lineTo(x + w, y + h); c.fill();
  }
  // 小树点
  for (let i = 0; i < 8; i++) { c.fillStyle = '#2d4a35'; c.beginPath(); c.arc(x + w * rnd(), y + h * (0.7 + rnd() * 0.2), h * 0.04, 0, Math.PI * 2); c.fill(); }
  c.restore();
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
    if (isDian) {
      // 垫板：朱红地，和玺画金龙/行龙，旋子画小池子，苏式画卡子
      P.rect(C.zhu, x0, py, w, ph);
      if (style === 'hexi') { for (let k = 0; k < 3; k++) dragon(P, x0 + w * (0.08 + k * 0.3), py, w * 0.25, ph, rnd); }
      else if (style === 'xuanzi') { for (let k = 0; k < 6; k++) clouds(P, x0 + w * (0.05 + k * 0.155), py + ph * 0.1, w * 0.12, ph * 0.8, rnd, C.lv, false); }
      else { for (let k = 0; k < 5; k++) clouds(P, x0 + w * (0.08 + k * 0.18), py + ph * 0.15, w * 0.1, ph * 0.7, rnd, C.lv, false); }
      P.goldRect(x0, py, w, 3); P.goldRect(x0, py + ph - 3, w, 3);
      continue;
    }
    // 底色
    P.rect(main, x0, py, w, ph);
    // 箍头（两端）
    const gt = w * 0.035;
    for (const ex of [x0, x0 + w - gt]) {
      P.rect(alt, ex, py, gt, ph);
      P.goldRect(ex + gt * 0.15, py, gt * 0.08, ph); P.goldRect(ex + gt * 0.77, py, gt * 0.08, ph);
      if (style === 'hexi') P.goldRect(ex + gt * 0.45, py, gt * 0.1, ph);
    }
    // 枋心范围
    const fx0 = x0 + w * 0.34, fx1 = x0 + w * 0.66;
    if (style === 'suzhi') {
      // 包袱：半圆形大画框（只在檩/枋两段画出对应的上/下部分）
      const bx = x0 + w * 0.5, bw = w * 0.24, top = y0 + h * 0.3, bot = y0 + h * 0.99;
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
      landscape(P, bx - bw, top, bw * 2, bot - top, mulberry32(seed + 7));
      c.restore();
      // 卡子（软卡子：卷草）
      for (const sx of [x0 + w * 0.12, x0 + w * 0.82]) clouds(P, sx, py + ph * 0.15, w * 0.06, ph * 0.7, rnd, C.gold, true);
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
    if (style === 'hexi') dragon(P, fx0, py + ph * 0.1, fx1 - fx0, ph * 0.8, rnd);
    else { // 旋子枋心：一字枋心/墨线
      P.rect(C.black, fx0 + ph * 0.3, py + ph * 0.47, fx1 - fx0 - ph * 0.6, Math.max(2, ph * 0.06));
    }
    // 藻头：和玺画升降龙（金），旋子画旋花
    for (const [zx0, zx1] of [[x0 + w * 0.05, fx0 - ph * 0.3], [fx1 + ph * 0.3, x0 + w * 0.95]]) {
      const zw = zx1 - zx0;
      if (style === 'hexi') {
        P.rect(alt, zx0 + zw * 0.15, py + ph * 0.12, zw * 0.7, ph * 0.76);
        dragon(P, zx0 + zw * 0.12, py + ph * 0.05, zw * 0.76, ph * 0.9, rnd);
      } else {
        const n = Math.max(1, Math.round(zw / ph * 0.8));
        for (let k = 0; k < n; k++) xuanhua(P, zx0 + (k + 0.5) * zw / n, py + ph * 0.5, ph * 0.42, alt, C.white);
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
  if (/G$/.test(name)) { P.goldRect(x, y, s, 4); P.goldRect(x, y + s - 4, s, 4); P.goldRect(x, y, 4, s); P.goldRect(x + s - 4, y, 4, s); }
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
  P.rect(frame, x, y, w, h);
  const b = w * 0.09; // 边梃宽
  const lx = x + b, lw = w - 2 * b;
  const ly = y + b, lh = h * 0.58;
  // 棂心底：窗纸（背光呈暖灰）+ 阴影
  P.rect(paper, lx, ly, lw, lh);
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
  P.stroke(frameD, bar, (g) => g.rect(lx, ly, lw, lh));
  // 绦环板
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
let _tex = null;
function atlasTextures() {
  if (_tex) return _tex;
  const cv = makeCanvas(S, S), mv = makeCanvas(S, S);
  if (!cv) { // 非浏览器（node 测试）：返回占位纹理
    const d = new Uint8Array([200, 60, 40, 255]);
    const t = new THREE.DataTexture(d, 1, 1); t.needsUpdate = true;
    _tex = { map: t, mask: t };
    return _tex;
  }
  const ctx = cv.getContext('2d'), mctx = mv.getContext('2d');
  ctx.fillStyle = C.zhu; ctx.fillRect(0, 0, S, S);
  mctx.fillStyle = '#00c000'; mctx.fillRect(0, 0, S, S);
  const P = new Painter(ctx, mctx);
  STYLES.forEach((s, i) => drawBand(P, s, 0, i * BAND_H, S, BAND_H, 1000 + i));
  SWATCHES.forEach((s, i) => drawSwatch(P, s, i * SW, SW_Y));
  drawGable(P, ...RECTS.gable);
  drawPlaque(P, ...RECTS.plaque);
  drawRailing(P, 0, ...RECTS['railing.0']);
  drawRailing(P, 1, ...RECTS['railing.1']);
  for (let k = 0; k < 8; k++) drawLeaf(P, k, ...RECTS['leaf.' + k]);
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter;
  const mask = new THREE.CanvasTexture(mv);
  mask.colorSpace = THREE.NoColorSpace; mask.anisotropy = 8;
  _tex = { map, mask };
  return _tex;
}

const HEAD = /* glsl */ `${NOISE_TEX_HEAD}`;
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
/** 共享彩画材质（图集 + 金/粗糙度掩码） */
export function paintedMaterial(o = {}) {
  return cached('painted:' + (o.side ?? 0), () => {
    const { map, mask } = atlasTextures();
    const m = proceduralMaterial({
      name: 'painted',
      params: { color: 0xffffff, map, roughness: 1, metalness: 1, roughnessMap: mask, metalnessMap: mask, side: o.side ?? THREE.FrontSide },
      uniforms: { uNoise3D: { value: noiseTexture() } },
      head: HEAD, color: COLOR,
    });
    return m;
  });
}
