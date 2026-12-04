// 植被叶片图集（纯 canvas 绘制，零外部素材）。改写自 athenaion src/vegetation/atlas.js（MIT，见 NOTICE），
// 换成北京乡土树种。三张 2048² 图集，4×4 格（每格 512²）：
//
//  CONIFER 针叶图集（柏、松）               LEAF 阔叶图集                    WILLOW 垂柳图集（竖条 512×2048）
//   0..7   侧柏/桧柏鳞叶小枝（透明）         0,1  国槐羽状复叶小枝             第 0..2 列：下垂柳丝（透明）
//   8,9    柏叶密实面（不透明）              2    榆叶小枝                     第 3 列：柳叶密实面（不透明）
//   10     柏叶暗部密实面（不透明）          3    银杏扇形叶短枝
//   11..13 油松针叶簇（透明，二针一束）      4    梧桐大掌状叶
//   14     油松密实面（不透明）              5,6  桃/杏小枝（5 带花，6 叶多花少）
//   15     白皮松密实面（偏浅，不透明）      7,8  竹叶小枝
//                                            9    灌木小叶小枝（丁香/黄杨类）
//                                            10   桃杏密实面   11 槐/榆密实面   12 银杏密实面
//                                            13   梧桐密实面   14 竹叶密实面    15 灌木密实面
//
// 纹理用 DataTexture 上传，手工构建“保覆盖率”的 mip 链，alpha 测试的叶片在远处不会变稀、变黑。
import * as THREE from 'three';
import { RNG } from '../core/rng.js';

export const ATLAS_SIZE = 2048;
export const GRID = 4;
const CELL = ATLAS_SIZE / GRID;

export const CON = { bai: [0, 1, 2, 3, 4, 5, 6, 7], baiPatch: [8, 9], baiDark: 10, pine: [11, 12, 13], pinePatch: 14, baipiPatch: 15 };
export const LEAF = {
  huai: [0, 1], elm: [2], ginkgo: [3], wutong: [4], peach: [5, 6], bamboo: [7, 8], shrub: [9],
  peachPatch: 10, huaiPatch: 11, ginkgoPatch: 12, wutongPatch: 13, bambooPatch: 14, shrubPatch: 15,
};
// 垂柳图集：竖条（列）→ uv 矩形 [u0, v0, u1, v1]（v0 为画布上沿）
export const WILLOW = { strands: [0, 1, 2], patch: 3 };
export function stripRect(col, inset = 0) {
  const s = 1 / GRID;
  return [col * s + inset * s, inset * 0.25 * s, (col + 1) * s - inset * s, 1 - inset * 0.25 * s];
}

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
const cellXY = (i) => [(i % GRID) * CELL, Math.floor(i / GRID) * CELL];

function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function mixToHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function mixHex(a, b, t, j = 0) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const c = A.map((v, i) => Math.max(0, Math.min(255, Math.round((v + (B[i] - v) * t) * (1 + j)))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** 用图集里已画好的小枝“盖章”拼出不透明的密实叶面（树冠内部/叶团用） */
function stampPatch(ctx, src, cell, sprayCells, rng, o) {
  const [ox, oy] = cellXY(cell);
  ctx.save();
  ctx.beginPath(); ctx.rect(ox, oy, CELL, CELL); ctx.clip();
  ctx.fillStyle = o.bg; ctx.fillRect(ox, oy, CELL, CELL);
  const n = o.count || 70;
  for (let i = 0; i < n; i++) {
    const t = i / n; // 越晚画越靠前、越亮
    const sc = (o.scale || 0.42) * (0.75 + rng.random() * 0.5);
    const x = ox + rng.random() * CELL, y = oy + rng.random() * CELL;
    const s = sprayCells[Math.floor(rng.random() * sprayCells.length)];
    const [sx, sy] = cellXY(s);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rng.random() - 0.5) * (o.rot || 0.7));
    ctx.filter = `brightness(${(0.45 + 0.75 * t * (0.7 + rng.random() * 0.4)).toFixed(3)})`;
    ctx.drawImage(src, sx, sy, CELL, CELL, -CELL * sc / 2, -CELL * sc * 0.75, CELL * sc, CELL * sc);
    ctx.restore();
  }
  ctx.filter = 'none';
  ctx.restore();
}

// ===================================================================== 叶片形状
function leafPath(ctx, L, Wd, shape) {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  if (shape === 'lance') {
    ctx.bezierCurveTo(Wd * 1.1, -L * 0.2, Wd * 1.0, -L * 0.62, 0, -L);
    ctx.bezierCurveTo(-Wd * 1.0, -L * 0.62, -Wd * 1.1, -L * 0.2, 0, 0);
  } else if (shape === 'ovate') {
    ctx.bezierCurveTo(Wd * 1.25, -L * 0.12, Wd * 1.2, -L * 0.75, 0, -L);
    ctx.bezierCurveTo(-Wd * 1.2, -L * 0.75, -Wd * 1.25, -L * 0.12, 0, 0);
  } else if (shape === 'fan') { // 银杏：扇形，顶缘中间微凹
    ctx.lineTo(-Wd * 0.12, -L * 0.25);
    ctx.bezierCurveTo(-Wd * 1.3, -L * 0.55, -Wd * 1.25, -L * 1.0, -Wd * 0.6, -L * 1.02);
    ctx.quadraticCurveTo(-Wd * 0.15, -L * 0.98, 0, -L * 0.86);
    ctx.quadraticCurveTo(Wd * 0.15, -L * 0.98, Wd * 0.6, -L * 1.02);
    ctx.bezierCurveTo(Wd * 1.25, -L * 1.0, Wd * 1.3, -L * 0.55, Wd * 0.12, -L * 0.25);
  } else if (shape === 'palm') { // 梧桐：三至五裂掌状
    const lobes = [[-1.05, 0.62], [-0.55, 0.95], [0, 1.0], [0.55, 0.95], [1.05, 0.62]];
    ctx.moveTo(0, -L * 0.08);
    let px = -Wd * 0.2, py = -L * 0.12;
    ctx.lineTo(px, py);
    for (let i = 0; i < lobes.length; i++) {
      const [lx, ly] = lobes[i];
      const tx = lx * Wd * 1.05, ty = -ly * L;
      ctx.quadraticCurveTo(px + (tx - px) * 0.2 - Wd * 0.25 * Math.sign(lx || 0.001), (py + ty) * 0.5, tx, ty);
      if (i < lobes.length - 1) {
        const nx = lobes[i + 1][0] * Wd * 1.05, ny = -lobes[i + 1][1] * L;
        px = (tx + nx) * 0.32; py = (ty + ny) * 0.5 * 0.62;
        ctx.quadraticCurveTo((tx + px) * 0.5, (ty + py) * 0.5 - L * 0.05, px, py);
      }
    }
    ctx.lineTo(Wd * 0.2, -L * 0.12);
  } else { // 针叶
    ctx.moveTo(-Wd * 0.5, 0); ctx.lineTo(0, -L); ctx.lineTo(Wd * 0.5, 0);
  }
  ctx.closePath();
}

function drawLeaf(ctx, x, y, ang, L, Wd, top, bot, under, shape, rng) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang);
  leafPath(ctx, L, Wd, shape);
  const c = under ? bot : top;
  const g = ctx.createLinearGradient(0, 0, 0, -L);
  const j = (rng.random() - 0.5) * 0.5;
  g.addColorStop(0, mixHex(c[0], c[1], 0.0, j - 0.06));
  g.addColorStop(0.55, mixHex(c[0], c[1], 0.55, j));
  g.addColorStop(1, mixHex(c[0], c[1], 1.0, j + 0.04));
  ctx.fillStyle = g; ctx.fill();
  // 主脉 + 半边暗部（叶片对折感）
  ctx.strokeStyle = under ? 'rgba(235,238,220,0.35)' : 'rgba(20,24,10,0.35)';
  ctx.lineWidth = Math.max(0.8, Wd * 0.12);
  if (shape === 'fan') {
    for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(0, -L * 0.2); ctx.lineTo(k * Wd * 0.4, -L * 0.92); ctx.stroke(); }
  } else if (shape === 'palm') {
    for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) { ctx.beginPath(); ctx.moveTo(0, -L * 0.1); ctx.lineTo(Math.sin(a) * L * 0.8, -Math.cos(a) * L * 0.8); ctx.stroke(); }
  } else {
    ctx.beginPath(); ctx.moveTo(0, -L * 0.03); ctx.lineTo(0, -L * 0.9); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-Wd * 0.9, -L * 0.2, -Wd * 0.85, -L * 0.6, 0, -L); ctx.closePath(); ctx.fill();
  ctx.restore();
}

/** 五瓣小花（桃粉/杏白） */
function drawBlossom(ctx, x, y, r, c0, c1, rng) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rng.random() * 6.28);
  for (let k = 0; k < 5; k++) {
    ctx.rotate(Math.PI * 2 / 5);
    ctx.fillStyle = mixHex(c0, c1, rng.random(), (rng.random() - 0.5) * 0.1);
    ctx.beginPath(); ctx.ellipse(0, -r * 0.55, r * 0.42, r * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#c99a3a'; ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2); ctx.fill();
  // 花瓣基部一圈深粉（桃花花心红），近看有层次
  ctx.fillStyle = 'rgba(190,60,110,0.35)'; ctx.beginPath(); ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// 各树种小枝参数：叶长（像素）、叶宽比、形状、正/背面色、背面比例、枝色、叶距、叶夹角、分枝深度、对生
const TWIG = {
  huai: { L: [26, 36], W: 0.42, shape: 'ovate', top: ['#24391a', '#58772f'], bot: ['#5d6d48', '#8f9d74'], underP: 0.2, wood: '#3e3a2c', gap: [10, 13], ang: [1.0, 1.35], depth: 2, pairs: true, compound: true },
  elm: { L: [30, 44], W: 0.4, shape: 'ovate', top: ['#22341a', '#4f6a2c'], bot: ['#5a6a46', '#87956c'], underP: 0.22, wood: '#45392c', gap: [9, 13], ang: [0.5, 1.0], depth: 3, pairs: false },
  ginkgo: { L: [40, 56], W: 0.62, shape: 'fan', top: ['#3a5a1c', '#86a43e'], bot: ['#6e8a48', '#a9bc76'], underP: 0.2, wood: '#5a4f40', gap: [16, 24], ang: [0.2, 0.9], depth: 2, pairs: false, spur: true },
  wutong: { L: [80, 110], W: 0.62, shape: 'palm', top: ['#2b4a1c', '#6a8c38'], bot: ['#5e7448', '#93a676'], underP: 0.2, wood: '#5a6248', gap: [28, 40], ang: [0.5, 1.0], depth: 2, pairs: false },
  peach: { L: [40, 58], W: 0.17, shape: 'lance', top: ['#2d4a1c', '#6a8e36'], bot: ['#61774a', '#94a876'], underP: 0.2, wood: '#4a2f28', gap: [9, 13], ang: [0.4, 0.8], depth: 3, pairs: false },
  shrub: { L: [18, 28], W: 0.4, shape: 'ovate', top: ['#22341a', '#4f6a2c'], bot: ['#56624a', '#7e8a6c'], underP: 0.25, wood: '#4a3f30', gap: [5, 8], ang: [0.4, 1.1], depth: 4, pairs: true },
};

// r6：各树种叶片尺寸缩放（见 drawTwig）
const LEAF_K = { huai: 0.55, elm: 0.55, ginkgo: 0.55, wutong: 0.62, peach: 0.72, shrub: 0.8 };

/** 带叶小枝。kind 见 TWIG；blossom 0..1 = 花量 */
function drawTwig(ctx, cell, rng, kind, blossom = 0) {
  const [ox, oy] = cellXY(cell);
  // r6：叶片按 LEAF_K 缩小、叶距同比加密。原叶长约为 2 m 叶卡的 1/15（≈ 12–40 cm），
  // 比真实叶片大 3 倍，4K 近景树冠读成一笔笔放射状的大笔触；缩小后每张卡是一团细碎的叶
  // r8：原来小枝分到 3~4 级、叶片铺满整根枝，一张卡是一团圆滚滚的实心叶球（树冠"生菜"感的来源）。
  // 改成"主枝 + 4~6 根张开的侧枝（各带 1~3 根小枝）"，叶只长在每根枝的外侧一半、梢头成簇：
  // 卡的轮廓是几簇参差的叶丛，簇与簇之间透空、露出枝条，叶丛边缘有探出的单片叶
  const B = TWIG[kind], lk = LEAF_K[kind] ?? 1;
  const P = { ...B, L: B.L.map((x) => x * lk), gap: B.gap.map((x) => x * lk) };
  const twigs = [];
  const grow = (x, y, ang, len, th, depth) => {
    const steps = Math.max(3, Math.ceil(len / 10));
    const pts = [[x, y]]; let a = ang;
    const bendK = (rng.random() - 0.5) * 0.05;
    for (let i = 0; i < steps; i++) {
      a += (rng.random() - 0.5) * 0.16 + bendK; a *= 0.985;
      x += Math.sin(a) * len / steps; y -= Math.cos(a) * len / steps;
      x = Math.max(ox + 26, Math.min(ox + CELL - 26, x)); y = Math.max(oy + 28, Math.min(oy + CELL - 4, y));
      pts.push([x, y]);
    }
    twigs.push({ pts, th, depth, a });
    if (depth >= 2) return;
    const nk = depth === 0 ? 4 + rng.int(0, 2) : 1 + rng.int(0, 2);
    for (let k = 0; k < nk; k++) {
      const t = depth === 0 ? 0.16 + 0.7 * (k + rng.random() * 0.6) / nk : 0.3 + 0.55 * (k + rng.random() * 0.6) / nk;
      const idx = Math.max(1, Math.floor(t * (pts.length - 1)));
      const side = (k + (depth === 0 ? 0 : rng.int(0, 1))) % 2 ? 1 : -1;
      const ca = a + side * (depth === 0 ? 0.6 + rng.random() * 0.55 : 0.45 + rng.random() * 0.45);
      const cl = depth === 0 ? CELL * (0.46 - 0.2 * t) * (0.8 + rng.random() * 0.4) : len * (0.42 + rng.random() * 0.22);
      grow(pts[idx][0], pts[idx][1], ca, cl, th * (depth === 0 ? 0.55 : 0.6), depth + 1);
    }
  };
  grow(ox + CELL * (0.46 + rng.random() * 0.08), oy + CELL - 6, (rng.random() - 0.5) * 0.3, CELL * 0.8, kind === 'shrub' ? 5 : 6, 0);
  ctx.lineCap = 'round';
  for (const t of twigs) {
    ctx.strokeStyle = mixHex(P.wood, '#8a7d6c', t.depth * 0.15, 0); ctx.lineWidth = Math.max(1, t.th);
    ctx.beginPath(); ctx.moveTo(t.pts[0][0], t.pts[0][1]);
    for (const p of t.pts) ctx.lineTo(p[0], p[1]);
    ctx.stroke();
  }
  const leaves = [], flowers = [];
  for (const t of twigs) {
    // 叶只长在枝的外侧：主枝上部 40%、侧枝与小枝外侧 55%；越近梢头越密
    // 灌木（丁香/黄杨类）的叶卡仍要密实：叶从枝的下部就开始长；桃杏叶小枝密，也多长一些
    const t0 = (t.depth === 0 ? 0.6 : t.depth === 1 ? 0.45 : 0.25) * (kind === 'shrub' ? 0.35 : kind === 'peach' ? 0.55 : 1);
    let acc = 0, tot = 0;
    for (let i = 1; i < t.pts.length; i++) tot += Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][1] - t.pts[i - 1][1]);
    let run = 0;
    for (let i = 1; i < t.pts.length; i++) {
      const [x0, y0] = t.pts[i - 1], [x1, y1] = t.pts[i];
      const sl = Math.hypot(x1 - x0, y1 - y0); const a = Math.atan2(x1 - x0, -(y1 - y0));
      run += sl;
      if (run / tot < t0) continue;
      acc += sl;
      const tipK = 0.75 + 0.5 * (run / tot);
      const gap = (P.gap[0] + rng.random() * (P.gap[1] - P.gap[0])) / tipK;
      while (acc > gap) {
        acc -= gap;
        const f = 1 - acc / sl; const x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f;
        if (blossom > 0 && rng.chance(blossom * 0.5)) { flowers.push({ x, y, r: 9 + rng.random() * 5 }); continue; }
        const L = (P.L[0] + rng.random() * (P.L[1] - P.L[0])) * (0.8 + 0.25 * (run / tot));
        if (P.compound) {
          // 槐：一片羽状复叶 = 叶轴 + 7~13 枚对生小叶
          const side = rng.random() < 0.5 ? -1 : 1;
          const ra = a + side * (0.6 + rng.random() * 0.5);
          const rl = L * (2.4 + rng.random() * 0.8);
          const nPair = 3 + rng.int(0, 2);
          ctx.strokeStyle = '#4f5f2e'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(ra) * rl, y - Math.cos(ra) * rl); ctx.stroke();
          for (let k = 1; k <= nPair; k++) {
            const tt = k / (nPair + 0.6);
            const lx = x + Math.sin(ra) * rl * tt, ly = y - Math.cos(ra) * rl * tt;
            for (const s of [-1, 1]) leaves.push({ x: lx, y: ly, a: ra + s * (P.ang[0] + rng.random() * 0.3), L, W: L * P.W, under: rng.random() < P.underP, z: rng.random() });
          }
          leaves.push({ x: x + Math.sin(ra) * rl * 0.98, y: y - Math.cos(ra) * rl * 0.98, a: ra, L, W: L * P.W, under: false, z: rng.random() });
          continue;
        }
        if (P.spur) {
          // 银杏：短枝上 3~5 片簇生扇叶
          const n = 3 + rng.int(0, 2);
          for (let k = 0; k < n; k++) {
            const la = a + (k - (n - 1) / 2) * 0.55 + (rng.random() - 0.5) * 0.3;
            const pl = L * 0.6;
            ctx.strokeStyle = '#4e5a2a'; ctx.lineWidth = 1.2;
            const ex = x + Math.sin(la) * pl, ey = y - Math.cos(la) * pl;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
            leaves.push({ x: ex, y: ey, a: la, L, W: L * P.W, under: rng.random() < P.underP, z: rng.random() });
          }
          continue;
        }
        const sides = P.pairs ? [-1, 1] : [rng.random() < 0.5 ? -1 : 1];
        for (const s of sides) {
          const la = a + s * (P.ang[0] + rng.random() * (P.ang[1] - P.ang[0]));
          let lx = x, ly = y;
          if (kind === 'wutong') { // 长叶柄
            const pl = L * 0.5; ctx.strokeStyle = '#56663a'; ctx.lineWidth = 2;
            const ex = x + Math.sin(la) * pl, ey = y - Math.cos(la) * pl;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke(); lx = ex; ly = ey;
          }
          leaves.push({ x: lx, y: ly, a: la, L, W: L * P.W * (0.85 + rng.random() * 0.3), under: rng.random() < P.underP, z: rng.random() });
        }
      }
    }
    const e = t.pts[t.pts.length - 1];
    if (!P.compound && !P.spur) leaves.push({ x: e[0], y: e[1], a: t.a + (rng.random() - 0.5) * 0.3, L: P.L[1] * 0.85, W: P.L[1] * 0.85 * P.W, under: false, z: 1 });
    if (blossom > 0) for (let k = 0; k < 2; k++) flowers.push({ x: e[0] + (rng.random() - 0.5) * 20, y: e[1] + rng.random() * 16, r: 10 + rng.random() * 5 });
  }
  leaves.sort((a, b) => a.z - b.z);
  for (const l of leaves) drawLeaf(ctx, l.x, l.y, l.a, l.L, l.W, P.top, P.bot, l.under, P.shape, rng);
  // r8：花色偏冷一点（叶片材质的梢色、干色偏黄，原色在 4K 下读成橙粉）
  for (const f of flowers) drawBlossom(ctx, f.x, f.y, f.r, '#f7d4e4', '#dc7ca8', rng);
}

/** 竹叶小枝：细枝上成扇形下垂的披针形长叶 */
function drawBambooSpray(ctx, cell, rng) {
  const [ox, oy] = cellXY(cell);
  // r8：画在格内留 16 px 透明边的区域里（原来叶片可以画出格、压到邻格）；bamboo.js 的卡片 uv 内缩 3%
  ctx.save(); ctx.beginPath(); ctx.rect(ox + 16, oy + 16, CELL - 32, CELL - 32); ctx.clip();
  ctx.lineCap = 'round';
  const base = [ox + CELL * 0.5, oy + CELL - 18];
  const leaves = [];
  const nb = 4 + rng.int(0, 2);
  for (let b = 0; b < nb; b++) {
    const a = (b - (nb - 1) / 2) * 0.32 + (rng.random() - 0.5) * 0.2;
    const len = CELL * (0.45 + rng.random() * 0.35);
    const pts = [base.slice()];
    let x = base[0], y = base[1], aa = a;
    for (let k = 0; k < 6; k++) { aa += (rng.random() - 0.5) * 0.15; x += Math.sin(aa) * len / 6; y -= Math.cos(aa) * len / 6; pts.push([x, y]); }
    ctx.strokeStyle = '#5c6a32'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const p of pts) ctx.lineTo(p[0], p[1]); ctx.stroke();
    // 节点处 2~4 片叶，叶尖朝外下垂
    for (let k = 2; k < pts.length; k++) {
      const n = 2 + rng.int(0, 2);
      for (let i = 0; i < n; i++) {
        const s = i % 2 ? 1 : -1;
        const la = aa + s * (0.5 + rng.random() * 0.9);
        leaves.push({ x: pts[k][0], y: pts[k][1], a: la, L: 70 + rng.random() * 40, z: rng.random() });
      }
    }
  }
  leaves.sort((p, q) => p.z - q.z);
  for (const l of leaves) drawLeaf(ctx, l.x, l.y, l.a, l.L, l.L * 0.11, ['#2c4a1a', '#7a9c40'], ['#5e7448', '#9aad78'], rng.random() < 0.15, 'lance', rng);
  ctx.restore();
}

/**
 * 油松针叶小枝（第 8 轮重画）：一格 ≈ 0.9 m 见方的一段枝梢，从格底中央长出——主梢 + 左右 2~3 根侧梢，
 * 每根梢的后段两针一束（二针松）斜向前互生，梢头一大簇“瓶刷”状针叶向前上方张开，顶芽浅褐。
 * 针长 10–15 cm（≈ 60–85 px），宽约 2 px（mip 后仍成针）。
 * r7 的旧版针尖被钳在格边、画满到格界，alpha 边缘是一条条直线，又紧贴邻格（卡片边缘越界采样会采到邻格，见 pine.js），
 * 两者一起成了飘在树冠外的“黑色碎三角”；
 * 现在所有针都收在安全区里（离格边 ≥ 24 px，卡片 uv 再内缩 5%），超出就缩短，整簇外轮廓是参差的针尖。
 * cols：[深处, 中间, 向阳针尖]（sRGB）
 */
function drawPineTuft(ctx, cell, rng, cols) {
  const [ox, oy] = cellXY(cell);
  const M = 24;
  const bx = ox + CELL * 0.5, by = oy + CELL - 28;
  const inside = (x, y) => x > ox + M && x < ox + CELL - M && y > oy + M && y < by && Math.hypot(x - bx, (y - by) * 0.92) < CELL * 0.9;
  ctx.lineCap = 'round';
  // ---- 梢的骨架（折线，略向上弯）
  const shoots = [];
  const mkShoot = (x, y, a, len, w0) => {
    const pts = [[x, y]];
    let aa = a;
    for (let k = 0; k < 8; k++) {
      aa = aa * 0.93 + (rng.random() - 0.5) * 0.08;    // 向上（a → 0）回弯
      x += Math.sin(aa) * len / 8; y -= Math.cos(aa) * len / 8;
      if (!inside(x, y)) break;
      pts.push([x, y]);
    }
    if (pts.length > 2) shoots.push({ pts, w0, a: aa });
    return pts;
  };
  const main = mkShoot(bx, by, (rng.random() - 0.5) * 0.2, CELL * (0.66 + rng.random() * 0.1), 4.2);
  const nSide = 6 + rng.int(0, 2);
  for (let s = 0; s < nSide; s++) {
    const t = 0.08 + (s / nSide) * 0.6 + rng.random() * 0.06;
    const p = main[Math.min(main.length - 1, Math.round(t * (main.length - 1)))];
    const side = s % 2 ? 1 : -1;
    mkShoot(p[0], p[1], side * (0.75 + rng.random() * 0.5), CELL * (0.36 + rng.random() * 0.16) * (1 - t * 0.45), 2.8);
  }
  // 枝：褐灰，由粗到细。r8：枝画细、画浅——卡片掠射淡出时针先变稀，粗深的枝会单独剩成一道深色短划
  for (const sh of shoots) {
    for (let k = 0; k < sh.pts.length - 1; k++) {
      const t = k / (sh.pts.length - 1);
      ctx.strokeStyle = mixHex('#4a3a2c', '#7a6448', t * 0.7);
      ctx.lineWidth = sh.w0 * (1 - 0.6 * t);
      ctx.beginPath(); ctx.moveTo(sh.pts[k][0], sh.pts[k][1]); ctx.lineTo(sh.pts[k + 1][0], sh.pts[k + 1][1]); ctx.stroke();
    }
  }
  // ---- 针叶
  const needles = [];
  const addNeedle = (sx, sy, na, L, z) => {
    // 针尖出安全区就缩短（不钳坐标：钳出来的直边就是旧版的“碎三角”）
    for (let k = 0; k < 6 && !inside(sx + Math.sin(na) * L, sy - Math.cos(na) * L); k++) L *= 0.8;
    if (L < 14 || !inside(sx + Math.sin(na) * L, sy - Math.cos(na) * L)) return;
    needles.push({ sx, sy, na, L, z });
  };
  for (const sh of shoots) {
    const P = sh.pts, n = P.length - 1;
    // 后段：二针一束，斜向前互生
    for (let k = Math.max(1, Math.floor(n * 0.3)); k < n; k++) {
      const da = Math.atan2(P[k + 1][0] - P[k][0], -(P[k + 1][1] - P[k][1]));
      for (let f = 0; f < 5; f++) {
        const u = rng.random();
        const sx = P[k][0] + (P[k + 1][0] - P[k][0]) * u, sy = P[k][1] + (P[k + 1][1] - P[k][1]) * u;
        for (const sd of [-1, 1]) addNeedle(sx, sy, da + sd * (0.3 + rng.random() * 0.75), CELL * (0.12 + rng.random() * 0.06), 0.15 + rng.random() * 0.7);
      }
    }
    // 梢头：瓶刷状针簇
    const e = P[n];
    const nb = sh.w0 > 3.5 ? 64 : 44;
    for (let i = 0; i < nb; i++) {
      const back = rng.random() * 34;
      addNeedle(e[0] - Math.sin(sh.a) * back, e[1] + Math.cos(sh.a) * back, sh.a + (rng.random() - 0.5) * 2.3, CELL * (0.13 + rng.random() * 0.06), 0.35 + rng.random() * 0.65);
    }
  }
  needles.sort((p, q) => p.z - q.z);
  for (const nd of needles) {
    const j = (rng.random() - 0.5) * 0.14;
    const ex = nd.sx + Math.sin(nd.na) * nd.L, ey = nd.sy - Math.cos(nd.na) * nd.L;
    const mx = (nd.sx + ex) / 2 + Math.cos(nd.na) * 3, my = (nd.sy + ey) / 2 + 2;
    ctx.lineWidth = 1.8 + rng.random() * 0.7;
    // 针基段偏深、针尖段偏亮（前排更亮），两段画
    ctx.strokeStyle = mixHex(cols[0], cols[1], 0.25 + 0.6 * nd.z, j);
    ctx.beginPath(); ctx.moveTo(nd.sx, nd.sy); ctx.lineTo(mx, my); ctx.stroke();
    ctx.strokeStyle = mixHex(cols[1], cols[2], Math.max(0, nd.z * 1.15 - 0.25), j);
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(ex, ey); ctx.stroke();
  }
  // 顶芽（浅褐）
  for (const sh of shoots) {
    const e = sh.pts[sh.pts.length - 1];
    ctx.fillStyle = mixHex('#7a6448', '#a08866', rng.random());
    ctx.beginPath(); ctx.ellipse(e[0], e[1], 3.2, 7, sh.a, 0, Math.PI * 2); ctx.fill();
  }
}

// ===================================================================== mip + 纹理
/** 透明像素填充平均色，构建保覆盖率 mip 链（同 athenaion） */
function buildTexture(canvas, alphaRef = 0.5, opaqueCells = []) {
  const S = canvas.width;
  const ctx = canvas.getContext('2d');
  const img = ctx.getImageData(0, 0, S, S);
  const d = new Uint8Array(img.data.buffer.slice(0));
  const covTarget = new Float32Array(GRID * GRID);
  for (let c = 0; c < GRID * GRID; c++) {
    const [ox, oy] = cellXY(c);
    let r = 0, g = 0, b = 0, n = 0, cov = 0;
    for (let y = oy; y < oy + CELL; y += 2) for (let x = ox; x < ox + CELL; x += 2) {
      const i = (y * S + x) * 4;
      if (d[i + 3] > 128) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    }
    if (n) { r /= n; g /= n; b /= n; }
    const opaque = opaqueCells.includes(c);
    const aRef = alphaRef * 255;
    for (let y = oy; y < oy + CELL; y++) {
      let i = (y * S + ox) * 4;
      for (let x = 0; x < CELL; x++, i += 4) {
        if (opaque) { d[i + 3] = 255; cov++; continue; }
        const a = d[i + 3];
        if (a < 250) {
          const k = a / 255, k1 = 1 - k;
          d[i] = d[i] * k + r * k1; d[i + 1] = d[i + 1] * k + g * k1; d[i + 2] = d[i + 2] * k + b * k1;
        }
        if (a > aRef) cov++;
      }
    }
    covTarget[c] = cov / (CELL * CELL);
  }
  const mips = [{ data: d, width: S, height: S }];
  const toLin = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; toLin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const LN = 4096, toS = new Uint8Array(LN + 1);
  for (let i = 0; i <= LN; i++) { const l = i / LN; const c = l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055; toS[i] = Math.max(0, Math.min(255, Math.round(c * 255))); }
  const hist = new Uint32Array(256);
  let prev = d, ps = S;
  while (ps > 1) {
    const ns = ps >> 1;
    const out = new Uint8Array(ns * ns * 4);
    const alpha = new Uint8Array(ns * ns);
    for (let y = 0; y < ns; y++) {
      let i0 = (y * 2 * ps) * 4, i1 = ((y * 2 + 1) * ps) * 4, o = y * ns * 4;
      for (let x = 0; x < ns; x++, i0 += 8, i1 += 8, o += 4) {
        out[o] = toS[((toLin[prev[i0]] + toLin[prev[i0 + 4]] + toLin[prev[i1]] + toLin[prev[i1 + 4]]) * 0.25 * LN) | 0];
        out[o + 1] = toS[((toLin[prev[i0 + 1]] + toLin[prev[i0 + 5]] + toLin[prev[i1 + 1]] + toLin[prev[i1 + 5]]) * 0.25 * LN) | 0];
        out[o + 2] = toS[((toLin[prev[i0 + 2]] + toLin[prev[i0 + 6]] + toLin[prev[i1 + 2]] + toLin[prev[i1 + 6]]) * 0.25 * LN) | 0];
        alpha[y * ns + x] = (prev[i0 + 3] + prev[i0 + 7] + prev[i1 + 3] + prev[i1 + 7] + 2) >> 2;
      }
    }
    const cs = ns / GRID;
    for (let c = 0; c < GRID * GRID; c++) {
      const cx = (c % GRID) * cs, cy = Math.floor(c / GRID) * cs;
      const x0 = Math.floor(cx), y0 = Math.floor(cy), x1 = Math.max(x0 + 1, Math.floor(cx + cs)), y1 = Math.max(y0 + 1, Math.floor(cy + cs));
      const target = covTarget[c];
      let scale = 1;
      if (cs >= 2 && target > 0.001 && target < 0.999) {
        hist.fill(0);
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) hist[alpha[y * ns + x]]++;
        const total = (x1 - x0) * (y1 - y0), want = target * total;
        let acc = 0, th = 255;
        for (let v = 255; v >= 1; v--) { acc += hist[v]; if (acc >= want) { th = v; break; } }
        scale = (alphaRef * 255) / Math.max(1, th - 0.5);
      }
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const v = alpha[y * ns + x] * scale;
        out[(y * ns + x) * 4 + 3] = v > 255 ? 255 : v;
      }
    }
    mips.push({ data: out, width: ns, height: ns });
    prev = out; ps = ns;
  }
  const tex = new THREE.DataTexture(mips[0].data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.mipmaps = mips;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

let _con = null, _leaf = null, _wil = null;

// ---------------------------------------------------------------- 柏叶（侧柏/桧柏鳞叶）
// 反照率色阶：树冠深处 → 向阳嫩梢（偏蓝黑绿，北京柏树的沉郁色）
const BAI_RAMP = ['#040605', '#090e0b', '#0f1710', '#152015', '#1c2a1a', '#24351f', '#2e4226', '#3b522d', '#4f6634', '#6a7d40'];
const rampCol = (l, j = 0) => {
  const li = Math.max(0, Math.min(0.999, l)) * (BAI_RAMP.length - 1);
  const i = Math.floor(li);
  return mixHex(BAI_RAMP[i], BAI_RAMP[Math.min(BAI_RAMP.length - 1, i + 1)], li - i, j);
};

/** 一束鳞叶小枝：侧柏的扁平扇形枝，竖立 */
function drawSubSpray(ctx, x, y, w, h, ang, rng, L) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  const j = (rng.random() - 0.5) * 0.18;
  const flame = (k) => {
    ctx.beginPath(); ctx.moveTo(-w * k, 0);
    ctx.bezierCurveTo(-w * 1.15 * k, -h * 0.42, -w * 0.4 * k, -h * 0.78, 0, -h * (0.96 + 0.04 * k));
    ctx.bezierCurveTo(w * 0.4 * k, -h * 0.78, w * 1.15 * k, -h * 0.42, w * k, 0);
    ctx.closePath();
  };
  ctx.fillStyle = rampCol(L * 0.3, j); flame(1.0); ctx.fill();
  ctx.fillStyle = rampCol(L * 0.5, j); flame(0.62); ctx.fill();
  ctx.lineCap = 'round';
  const nf = 6 + Math.floor(rng.random() * 5);
  const lw = Math.max(1.2, w * 0.2);
  for (let i = 0; i < nf; i++) {
    const s = (i + 0.5) / nf * 2 - 1;
    let px = s * w * 0.75 + (rng.random() - 0.5) * w * 0.25, py = -rng.random() * h * 0.25;
    let a = s * 0.55 + (rng.random() - 0.5) * 0.3;
    const len = h * (0.5 + rng.random() * 0.42) * (1 - Math.abs(s) * 0.35);
    const n = 5;
    const pts = [[px, py]];
    for (let k = 0; k < n; k++) { a = a * 0.86 + (rng.random() - 0.5) * 0.28; px += Math.sin(a) * len / n; py -= Math.cos(a) * len / n; pts.push([px, py]); }
    const front = 0.5 + 0.5 * (1 - Math.abs(s));
    for (let pass = 0; pass < 2; pass++) {
      const k0 = pass ? 2 : 0;
      ctx.strokeStyle = rampCol(L * (pass ? 0.78 : 0.55) * (0.8 + 0.3 * front) + (pass ? 0.08 : 0), j + (rng.random() - 0.5) * 0.1);
      ctx.lineWidth = lw * (pass ? 0.75 : 1.15);
      ctx.beginPath(); ctx.moveTo(pts[k0][0], pts[k0][1]);
      for (let k = k0 + 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.stroke();
    }
    // 侧柏的羽状小鳞枝：沿主索两侧交互的短枝
    ctx.lineWidth = lw * 0.6;
    for (let k = 1; k < pts.length; k++) {
      const t = k / (pts.length - 1);
      for (const sd of [-1, 1]) {
        const ta = a + sd * (0.7 + rng.random() * 0.35);
        const tl = h * 0.12 * (1.1 - t * 0.5);
        ctx.strokeStyle = rampCol(L * (0.5 + 0.45 * t) * (0.85 + 0.25 * front) + 0.05, j);
        ctx.beginPath(); ctx.moveTo(pts[k][0], pts[k][1]); ctx.lineTo(pts[k][0] + Math.sin(ta) * tl, pts[k][1] - Math.cos(ta) * tl); ctx.stroke();
      }
    }
    const e = pts[pts.length - 1];
    ctx.fillStyle = rampCol(Math.min(1, L * 0.95 + 0.18), j);
    ctx.beginPath(); ctx.ellipse(e[0], e[1], lw * 0.55, lw * 1.1, a, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** 柏叶簇卡片（一格）：火焰形、边缘参差，由 26~40 束鳞叶组成 */
function drawTuft(ctx, ox, oy, W, H, rng, o = {}) {
  const cx = ox + W / 2, base = oy + H * 0.99, top = oy + H * 0.015;
  const wide = o.wide || 0.4;
  const lean = (rng.random() - 0.5) * 0.12;
  const env = (t) => W * wide * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.16)), 0.6) * (1 - 0.3 * t);
  const X = (t, k) => cx + lean * t * W * 0.5 + k * env(t);
  const Y = (t) => base - t * (base - top);
  ctx.fillStyle = rampCol(0.03);
  ctx.beginPath();
  const N = 24;
  for (let i = 0; i <= N; i++) { const t = i / N * 0.93; ctx.lineTo(X(t, -0.72 - 0.15 * rng.random()), Y(t)); }
  for (let i = N; i >= 0; i--) { const t = i / N * 0.93; ctx.lineTo(X(t, 0.72 + 0.15 * rng.random()), Y(t)); }
  ctx.fill();
  const subs = [];
  const n = o.n || 32;
  for (let i = 0; i < n; i++) {
    const t = Math.min(0.9, Math.pow(rng.random(), 0.85) * 0.92);
    const k = (rng.random() * 2 - 1) * 0.78;
    const sh = H * (0.2 + rng.random() * 0.14) * (1 - 0.35 * t);
    subs.push({ t, k, w: W * (0.08 + rng.random() * 0.06) * (1 - 0.3 * t), h: sh, a: k * 0.3 + lean + (rng.random() - 0.5) * 0.3, z: rng.random() });
  }
  subs.push({ t: 0.66, k: 0, w: W * 0.09, h: H * 0.34, a: lean, z: 1 });
  subs.sort((p, q) => (p.z - p.t * 0.3) - (q.z - q.t * 0.3));
  for (const s of subs) {
    const centre = 1 - Math.abs(s.k);
    const L = Math.max(0.1, Math.min(1, 0.22 + 0.32 * s.t + 0.25 * centre * s.z + 0.3 * s.z));
    const x = X(s.t, s.k), y = Y(s.t) + s.h * 0.55;
    ctx.globalAlpha = 0.55; ctx.fillStyle = rampCol(0.02);
    ctx.beginPath(); ctx.ellipse(x, y - s.h * 0.45, s.w * 1.25, s.h * 0.55, s.a, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    drawSubSpray(ctx, x, y, s.w, s.h, s.a, rng, L);
  }
}

function drawBaiPatch(ctx, cell, rng, o) {
  const [ox, oy] = cellXY(cell);
  ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, CELL, CELL); ctx.clip();
  ctx.fillStyle = rampCol(o.bg ?? 0.04); ctx.fillRect(ox, oy, CELL, CELL);
  const n = o.count || 260;
  const subs = [];
  for (let i = 0; i < n; i++) subs.push({ x: rng.random() * 1.1 - 0.05, y: rng.random() * 1.25 - 0.05, z: rng.random() });
  subs.sort((p, q) => p.z - q.z);
  for (const s of subs) {
    const h = CELL * (o.size || 0.13) * (0.7 + rng.random() * 0.6);
    const L = Math.max(0.08, Math.min(1, (o.lo ?? 0.18) + (o.hi ?? 0.62) * s.z * (0.75 + 0.5 * rng.random())));
    drawSubSpray(ctx, ox + s.x * CELL, oy + s.y * CELL, h * 0.4, h, (rng.random() - 0.5) * 0.5, rng, L);
  }
  ctx.restore();
}

/** 针叶图集：柏 + 松 */
export function coniferAtlas() {
  if (_con) return _con;
  const t0 = performance.now();
  const cv = makeCanvas(ATLAS_SIZE, ATLAS_SIZE);
  const ctx = cv.getContext('2d');
  const rng = new RNG('ymy-conifer-atlas-v1');
  // r8：柏叶小枝四周留 16 px 透明边（原 3–4 px），配合 juniper.js 卡片 uv 内缩 3%：卡边越界采样不再采到邻格
  for (const c of CON.bai) { const [ox, oy] = cellXY(c); drawTuft(ctx, ox + 16, oy + 16, CELL - 32, CELL - 32, rng, { wide: 0.4 + (c % 4) * 0.05, n: 28 + (c % 3) * 6 }); }
  drawBaiPatch(ctx, CON.baiPatch[0], rng, { count: 300, size: 0.14, lo: 0.16, hi: 0.66 });
  drawBaiPatch(ctx, CON.baiPatch[1], rng, { count: 380, size: 0.12, lo: 0.16, hi: 0.66 });
  drawBaiPatch(ctx, CON.baiDark, rng, { count: 260, size: 0.14, lo: 0.08, hi: 0.4, bg: 0.02 });
  // 油松：深绿偏蓝；针叶颜色（深处 → 中间 → 向阳针尖）。r8：针尖提亮一档（原 #4d6630 近看发黑）
  for (const c of CON.pine) drawPineTuft(ctx, c, rng, ['#1a2c12', '#38541f', '#66823a']);
  const src = makeCanvas(ATLAS_SIZE, ATLAS_SIZE);
  src.getContext('2d').drawImage(cv, 0, 0);
  stampPatch(ctx, src, CON.pinePatch, CON.pine, rng, { bg: '#0c140a', count: 90, scale: 0.55, rot: 1.6 });
  stampPatch(ctx, src, CON.baipiPatch, CON.pine, rng, { bg: '#14200f', count: 70, scale: 0.5, rot: 2.0 });
  const opaque = [...CON.baiPatch, CON.baiDark, CON.pinePatch, CON.baipiPatch];
  _con = buildTexture(cv, 0.5, opaque);
  // r8：密实面格（叶团 / billboard 用）各级 mip 的 alpha 清零。这几格的 alpha 没人用：叶团材质不做 alpha 测试，
  // billboard 的轮廓是着色器里程序化算的（覆盖 diffuseColor.a）。它们与松针、柏叶卡片格相邻：卡片边缘越界采样
  // （MSAA 着色点外推、掠射时的各向异性 / 高级 mip）采到邻格时，现在拿到的是 alpha 0，被 alpha 测试剔掉，
  // 不再在卡片边缘留下直边的深色碎片（配合 pine.js / juniper.js 卡片 uv 内缩）。
  for (const mp of _con.mipmaps) {
    const cs = mp.width / GRID;
    if (cs < 1) break;
    for (const c of opaque) {
      const x0 = (c % GRID) * cs, y0 = Math.floor(c / GRID) * cs;
      for (let y = y0; y < y0 + cs; y++) for (let x = x0; x < x0 + cs; x++) mp.data[(y * mp.width + x) * 4 + 3] = 0;
    }
  }
  _con.name = 'coniferAtlas';
  console.log(`[vegetation] conifer atlas ${Math.round(performance.now() - t0)} ms`);
  return _con;
}

/** 阔叶图集 */
export function leafAtlas() {
  if (_leaf) return _leaf;
  const t0 = performance.now();
  const cv = makeCanvas(ATLAS_SIZE, ATLAS_SIZE);
  const ctx = cv.getContext('2d');
  const rng = new RNG('ymy-leaf-atlas-v1');
  for (const c of LEAF.huai) drawTwig(ctx, c, rng, 'huai');
  for (const c of LEAF.elm) drawTwig(ctx, c, rng, 'elm');
  for (const c of LEAF.ginkgo) drawTwig(ctx, c, rng, 'ginkgo');
  for (const c of LEAF.wutong) drawTwig(ctx, c, rng, 'wutong');
  drawTwig(ctx, LEAF.peach[0], rng, 'peach', 0.16);
  drawTwig(ctx, LEAF.peach[1], rng, 'peach', 0);
  for (const c of LEAF.bamboo) drawBambooSpray(ctx, c, rng);
  for (const c of LEAF.shrub) drawTwig(ctx, c, rng, 'shrub');
  const src = makeCanvas(ATLAS_SIZE, ATLAS_SIZE);
  src.getContext('2d').drawImage(cv, 0, 0);
  stampPatch(ctx, src, LEAF.peachPatch, [LEAF.peach[1]], rng, { bg: '#1a2410', count: 70, scale: 0.5, rot: 2.5 });
  stampPatch(ctx, src, LEAF.huaiPatch, [...LEAF.huai, ...LEAF.elm], rng, { bg: '#111a0b', count: 80, scale: 0.5, rot: 2.5 });
  stampPatch(ctx, src, LEAF.ginkgoPatch, LEAF.ginkgo, rng, { bg: '#18240c', count: 80, scale: 0.45, rot: 2.5 });
  stampPatch(ctx, src, LEAF.wutongPatch, LEAF.wutong, rng, { bg: '#132010', count: 60, scale: 0.55, rot: 2.5 });
  stampPatch(ctx, src, LEAF.bambooPatch, LEAF.bamboo, rng, { bg: '#132010', count: 70, scale: 0.55, rot: 1.2 });
  stampPatch(ctx, src, LEAF.shrubPatch, LEAF.shrub, rng, { bg: '#121a0c', count: 70, scale: 0.5, rot: 2.5 });
  _leaf = buildTexture(cv, 0.5, [LEAF.peachPatch, LEAF.huaiPatch, LEAF.ginkgoPatch, LEAF.wutongPatch, LEAF.bambooPatch, LEAF.shrubPatch]);
  _leaf.name = 'leafAtlas';
  console.log(`[vegetation] leaf atlas ${Math.round(performance.now() - t0)} ms`);
  return _leaf;
}

/**
 * 垂柳图集（第 8 轮重画）：第 0..2 列各是一片 0.75 m 宽、6 m 长的“柳丝幕”（按物理尺度画：横向 1.46 mm/px，
 * 纵向 2.93 mm/px，纵向压缩 0.5，几何按同一比例取 uv —— 见 willow.js 的 COL_W / COL_H）。
 * 每列 10–18 根细柳枝，成 3–4 束、束间留空；起点错落（有的从顶端垂下，有的是半路分出的侧枝），长短差 3 倍，
 * 末梢自然收细。枝上每 1.6–2.6 cm 互生一片狭披针形柳叶（长 6–13 cm、宽 1–1.8 cm），叶尖斜向下外，
 * 初夏黄绿到嫩绿：向阳面黄绿，背面灰白绿，嫩梢偏黄。第 3 列为不透明柳叶密实面（远景叶团 / billboard / 近景精模取色）。
 */
export function willowAtlas() {
  if (_wil) return _wil;
  const t0 = performance.now();
  const S = ATLAS_SIZE, W = CELL;
  const cv = makeCanvas(S, S);
  const ctx = cv.getContext('2d');
  const rng = new RNG('ymy-willow-atlas-v3');
  const MPX = 0.75 / W;          // 每 x 像素的米数（列宽 0.75 m）
  const KY = (0.75 / W) / (6.0 / S); // 纵向压缩：画在“横向像素”单位里，再按 KY 压到图集
  const px = (m) => m / MPX;
  // 叶色（sRGB）：[基部, 叶尖]；dark 后排、mid、lit 前排；under 叶背；young 嫩梢
  // （阳光下仍要是黄绿而非荧光柠檬绿：红通道压住）
  const LIT = ['#5b7e3c', '#7e9c56'], MID = ['#4c6c36', '#70904a'], DARK = ['#36502b', '#526e3a'];
  const UNDER = ['#86947c', '#a2ad92'], YOUNG = ['#789a4e', '#93ac60'];
  /** 一根柳枝：x0 起点（px），y0/len 以米计；bright 0..1 前后层次 */
  const strand = (x0, y0, len, sway, k0, bright, lean) => {
    const n = Math.max(12, Math.round(len / 0.06));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      // 先略外偏再下垂：横向位移随深度增长，叠两层低频摆动
      const x = x0 + px(lean * t * t + sway * Math.sin(t * 2.1 + k0) * t + 0.012 * Math.sin(t * 9.0 + k0 * 3));
      pts.push([x, px(y0 + len * t)]);
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, KY, 0, 0);
    ctx.lineCap = 'round';
    // 枝：上段 3 mm、末梢 1 mm，褐绿
    for (let i = 0; i < n; i++) {
      const t = i / n;
      ctx.strokeStyle = mixToHex('#5e5432', '#748040', t);
      ctx.lineWidth = Math.max(0.9, 2.1 * (1 - 0.6 * t));
      ctx.beginPath(); ctx.moveTo(pts[i][0], pts[i][1]); ctx.lineTo(pts[i + 1][0], pts[i + 1][1]); ctx.stroke();
    }
    // 叶：沿弧长互生
    const leaves = [];
    let side = rng.chance(0.5) ? 1 : -1;
    for (let a = rng.range(0.02, 0.06); a < len - 0.02; a += rng.range(0.016, 0.026)) {
      const t = a / len;
      const i = Math.min(n - 1, Math.floor(t * n));
      const f = t * n - i;
      const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f;
      side = rng.chance(0.85) ? -side : side;
      // 叶与枝夹角 15°–45°（叶尖向下外斜；画布 y 向下 → 角度 π 附近）
      const ang = Math.PI + side * rng.range(0.26, 0.8);
      const L = px(rng.range(0.08, 0.135) * (1 - 0.35 * t * t));
      leaves.push({ x, y, ang, L, Wd: L * rng.range(0.11, 0.15), t, z: rng.random() });
      if (rng.chance(0.1)) leaves.push({ x, y, ang: Math.PI - side * rng.range(0.2, 0.6), L: L * 0.8, Wd: L * 0.1, t, z: rng.random() });
    }
    leaves.sort((p, q) => p.z - q.z);
    for (const l of leaves) {
      const under = rng.random() < 0.22;
      const base = bright > 0.66 ? LIT : bright > 0.33 ? MID : DARK;
      const yk = Math.min(1, Math.max(0, (l.t - 0.6) / 0.4)) * 0.7;       // 末梢偏嫩黄
      const top = [mixToHex(base[0], YOUNG[0], yk), mixToHex(base[1], YOUNG[1], yk)];
      drawLeaf(ctx, l.x, l.y, l.ang, l.L, l.Wd, top, UNDER, under, 'lance', rng);
    }
    ctx.restore();
  };
  for (const col of WILLOW.strands) {
    const ox = col * W;
    ctx.save(); ctx.beginPath(); ctx.rect(ox, 0, W, S); ctx.clip();
    // 3–4 束，束内 3–5 根，束间留空（透光）
    const nb = 3 + (col % 2);
    const list = [];
    for (let b = 0; b < nb; b++) {
      const cx = ox + W * (0.12 + 0.76 * (b + rng.range(0.15, 0.85)) / nb);
      const nk = rng.int(3, 5);
      for (let k = 0; k < nk; k++) {
        const main = k === 0 || rng.chance(0.55);
        const y0 = main ? rng.range(0.0, 0.25) : rng.range(0.4, 1.6);      // 主枝从顶端垂下；侧枝半路分出
        const len = Math.min(5.95 - y0, main ? rng.range(2.2, 5.9) : rng.range(1.2, 3.2));
        list.push({ x: cx + px(rng.range(-0.07, 0.07)), y0, len, sway: rng.range(0.015, 0.05), k0: rng.random() * 6, lean: rng.range(-0.05, 0.05), z: rng.random() });
      }
    }
    list.sort((p, q) => p.z - q.z);   // 先画后排（暗）再画前排（亮）
    for (const s of list) strand(s.x, s.y0, s.len, s.sway, s.k0, s.z, s.lean);
    ctx.restore();
  }
  // 不透明密实面：竖向的柳丝层层叠叠（底色为冠内的暗黄绿）
  {
    const ox = WILLOW.patch * W;
    ctx.save(); ctx.beginPath(); ctx.rect(ox, 0, W, S); ctx.clip();
    ctx.fillStyle = '#34461e'; ctx.fillRect(ox, 0, W, S);
    const src = makeCanvas(S, S); src.getContext('2d').drawImage(cv, 0, 0);
    for (let i = 0; i < 60; i++) {
      const t = i / 60;
      const c = WILLOW.strands[i % 3];
      const w = W * (0.5 + rng.random() * 0.5), h = S * (0.45 + rng.random() * 0.4);
      ctx.filter = `brightness(${(0.55 + 0.65 * t).toFixed(3)})`;
      ctx.drawImage(src, c * W, 0, W, S, ox + rng.random() * W - w / 2, rng.random() * S * 0.9 - h * 0.3, w, h);
    }
    ctx.filter = 'none';
    ctx.restore();
  }
  _wil = buildTexture(cv, 0.5, [3, 7, 11, 15]);
  _wil.name = 'willowAtlas';
  console.log(`[vegetation] willow atlas ${Math.round(performance.now() - t0)} ms`);
  return _wil;
}

/** 调试：取回图集原始画布（导出 PNG 用） */
export function debugAtlasCanvas(which) {
  const tex = which === 'leaf' ? leafAtlas() : which === 'willow' ? willowAtlas() : coniferAtlas();
  const S = ATLAS_SIZE, cv = makeCanvas(S, S), ctx = cv.getContext('2d');
  const id = ctx.createImageData(S, S); id.data.set(tex.mipmaps[0].data); ctx.putImageData(id, 0, 0);
  return cv;
}
