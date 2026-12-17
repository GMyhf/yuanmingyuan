// 大水法（石龛式巨型拱门牌坊 + 菊花式椭圆池 + 逐鹿铜像 + 两侧十三层方塔喷泉 + 绣花花坛）、
// 观水法（宝座台 + 雕甲胄刀剑的五扇石屏风）、远瀛观（高台主楼，葡萄藤纹柱，两侧方亭）。
// 局部：大水法原点 = 石龛正面中点地坪，+Z = 南；观水法原点 = 宝座台前缘中点，+Z = 北（朝大水法）；
// 远瀛观原点 = 主楼南立面中点（高台台面），+Z = 南。
import * as THREE from 'three';
import { XB } from './build.js';
import { box, sweep, surface, lathe, tube, extrudeOutline, lerp, clamp, fbm3 } from './geom.js';
import { columnGeometry } from './orders.js';
import { facade, entablatureProfile, corniceProfile, bandProfile, plinthProfile, balustrade, stairs, wallWithHoles } from './elements.js';
import { hipRoof, pyramidRoof } from './roof.js';
import { pavedSlab, poolBasin, flatPoly, offsetPoly, orient, chrysanthemumOutline, haitangOutline, skirt } from './site.js';
import { finial, finialGeometry, shell, cScroll, cartouche, rosette, garland, raisedPanel, sg, crCurve } from './ornament.js';
import { addTopiary, hedgeGeometry, isNearClose } from './topiary.js';
import { rectPath } from './geom.js';
import { weedsAlong } from './weeds.js';
import { rock } from './haiyantang.js';

const M4 = () => new THREE.Matrix4();

/**
 * r7 近景花台（镜头 18 前景）：1.4 m 见方的西式石花台——勒脚线脚的下枋、四面凸框镶板里挂浮雕花环与团花的
 * 束腰、檐口线脚的上枋和盆沿。外形尺寸与原来两只素箱相同（顶面 0.9 m，盆沿 1.6 m），造型树照旧落在 0.85 m。
 */
function closePlanter(B, px, pz, d) {
  const mb = B.marble, cv = B.carved;
  B.push(); B.translate(px, 0, pz);
  const path = rectPath(1.4, 1.4);
  sweep(mb, plinthProfile(0.17, 0.06), path, 0, { closed: true, streak: 0.2 });
  box(mb, [-0.7, 0.17, -0.7], [0.7, 0.66, 0.7], 0.008, [0.15, 0.2, 0.35, 0]);
  for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    B.push(); B.rotateY(r); B.translate(0, 0, 0.7);
    raisedPanel(cv, -0.6, 0.22, 0.6, 0.61, { fp: 0.022, fw: 0.035 });
    garland(cv, [-0.44, 0.53], [0.44, 0.53], 0.15, 0.032, { drop: 0.15, n: 22, bumps: 13 });
    cv.push(); cv.translate(0, 0.54, 0.004); rosette(cv, 0.045, { petals: 8, detail: d }); cv.pop();
    for (const sx of [-1, 1]) { cv.push(); cv.translate(sx * 0.44, 0.56, 0.006); rosette(cv, 0.03, { petals: 6, detail: d * 0.7 }); cv.pop(); }
    B.pop();
  }
  sweep(mb, corniceProfile(0.16, 0.1), path, 0.66, { closed: true, streak: 0.3 });
  box(mb, [-0.8, 0.82, -0.8], [0.8, 0.9, 0.8], 0.012, [0.1, 0.5, 0.25, 0]);
  B.pop();
}

/** 折线 → 等宽带状多边形 */
function bandPoly(pts, w) {
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l, nz = dx / l;
    L.push([pts[i][0] + nx * w / 2, pts[i][1] + nz * w / 2]); R.push([pts[i][0] - nx * w / 2, pts[i][1] - nz * w / 2]);
  }
  return L.concat(R.reverse());
}

/** 绿篱墙（沿折线，高 h，厚 t） */
function hedgeRun(B, path, y, h, t, d) {
  const g = hedgeGeometry(d * 0.7);
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    B.addInstance('hedge', g, M4().makeTranslation((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2).multiply(M4().makeRotationY(ang)).multiply(M4().makeScale(L + t, h, t)), 'topiary');
  }
}

/** 绣花花坛：草坪底 + 卷草花带 + 黄杨矮篱边 */
function parterre(B, x0, z0, x1, z1, y, d, mirror = 1) {
  const lawn = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  flatPoly(B.m('lawn'), lawn, y + 0.04);
  skirt(B.m('stone'), lawn, y - 0.05, y + 0.05);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, h = z1 - z0;
  const fl = B.m('flower');
  // 外圈花带
  const inset = 0.9, bw = 1.0;
  for (const [a, b] of [[[x0 + inset, z0 + inset], [x1 - inset, z0 + inset]], [[x1 - inset, z0 + inset], [x1 - inset, z1 - inset]], [[x1 - inset, z1 - inset], [x0 + inset, z1 - inset]], [[x0 + inset, z1 - inset], [x0 + inset, z0 + inset]]]) {
    flatPoly(fl, bandPoly([a, b], bw), y + 0.07);
  }
  // 卷草花带（对称的 S 形）
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const a = t * Math.PI * 1.6;
      const r = lerp(0.42, 0.12, t);
      pts.push([cx + sx * (w * 0.12 + Math.sin(a) * w * r * 0.55), cz + sz * (h * 0.08 + (1 - Math.cos(a)) * h * r * 0.35)]);
    }
    flatPoly(fl, bandPoly(pts, 0.8), y + 0.075);
  }
  const ring = [];
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; ring.push([cx + Math.sin(a) * Math.min(w, h) * 0.12, cz - Math.cos(a) * Math.min(w, h) * 0.12]); }
  flatPoly(fl, ring, y + 0.075);
  // 矮篱边
  const g = hedgeGeometry(d * 0.5);
  for (const [a, b] of [[[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]]]) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    B.addInstance('boxhedge', g, M4().makeTranslation((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2).multiply(M4().makeRotationY(-Math.atan2(b[1] - a[1], b[0] - a[0]))).multiply(M4().makeScale(L + 0.4, 0.55, 0.45)), 'topiary2');
  }
  void mirror;
}

// =====================================================================================  大水法
export function buildDashuifa(o = {}) {
  const d = o.detail ?? 1;
  const B = new XB('大水法', { detail: d, seed: 41 });
  const jets = [], pools = [], deer = [], hound = [];
  // 场地铺装
  pavedSlab(B.stone, [[-44, -6], [44, -6], [44, 56], [-44, 56]], 0, -1.2, 1.0);
  // ------------------------------------------------------------------ 石龛（中央拱门）
  const mb = B.marble, cv = B.carved;
  wallWithHoles(B, -6, 6, 0, 11.2, 3.2, [{ x0: -2.6, x1: 2.6, y0: 1.2, y1: 7.0, top: 'arch', kind: 'niche', depth: 2.4 }], { aux: [0.1, 0.1, 0.4, 3.06] });
  // 龛内七级跌水台
  for (let i = 0; i < 7; i++) {
    const y = 1.2 + i * 0.85, zf = -0.3 - i * 0.3;
    box(mb, [-2.5, 1.2, zf - 0.32], [2.5, y + 0.3, zf], 0.03, [0.3, 0.4, 0.3, 0]);
    jets.push({ pos: [0, y + 0.3, zf + 0.05], dir: [0, -0.2, 1], height: 0.6, kind: 'arc', pool: '大水法菊花池' });
  }
  { cv.push(); cv.translate(0, 7.6, -2.2); rosette(cv, 0.6, { petals: 12, detail: d }); cv.pop(); }
  jets.push({ pos: [0, 7.6, -1.9], dir: [0, -0.3, 1], height: 1.0, kind: 'arc', pool: '大水法菊花池' });
  // 拱框（双层券套）
  for (const [R, t] of [[2.6, 0.6], [3.3, 0.45]]) {
    surface(cv, (u, v, out) => { const a = Math.PI * (1 - u); const r = R + t * v; out[0] = r * Math.cos(a); out[1] = 7 + r * Math.sin(a); out[2] = 0.12 + 0.18 * Math.sin(Math.PI * v); }, sg(d, 14, 28), 3, { aux: [0.3, 0.4, 0.3, 0] });
    for (const s of [-1, 1]) box(cv, [s > 0 ? R : -R - t, 1.2, -0.05], [s > 0 ? R + t : -R, 7, 0.25], 0.02, [0.3, 0.4, 0.3, 0]);
  }
  // 两侧壁柱 + 花环垂饰
  for (const s of [-1, 1]) {
    for (const x of [4.6, 5.5]) box(mb, [s * x - 0.4, 0, -0.1], [s * x + 0.4, 10.4, 0.35], 0.02, [0.1, 0.3, 0.5, 3.03]);
    cv.push(); cv.translate(s * 4.15, 0, 0.1);
    garland(cv, [-0.25, 9.6], [0.25, 9.6], 0.3, 0.16, { drop: 4.5 });
    for (let k = 0; k < 4; k++) { cv.push(); cv.translate(0, 3 + k * 1.5, 0.1); rosette(cv, 0.28, { detail: d * 0.6 }); cv.pop(); }
    cv.pop();
  }
  sweep(mb, entablatureProfile(1.0, 0.55, { back: -3.2 }), [[-6.3, -3.2], [-6.3, 0], [6.3, 0], [6.3, -3.2]], 10.4, { closed: false, outward: -1, caps: true });
  // 顶部：巨大的 S 形涡卷山花 + 贝壳冠
  cv.push(); cv.translate(0, 11.4, 0.1);
  for (const s of [-1, 1]) {
    cScroll(cv, [s * 0.6, 3.6], [s * 5.4, 0.3], 1.0, { kind: 'S', side: s, w: 0.75, t: 0.8 });
    cScroll(cv, [s * 0.9, 2.2], [s * 3.6, 0.4], 0.5, { kind: 'C', side: s, w: 0.35, t: 0.4 });
  }
  box(cv, [-2.4, 0, -1.6], [2.4, 2.4, 0.0], 0.05, [0.2, 0.3, 0.3, 0]);
  cv.push(); cv.translate(0, 3.0, 0.2); shell(cv, 2.3, { depth: 0.9, ribs: 13, detail: d }); cv.pop();
  cv.push(); cv.translate(0, 1.2, 0.05); cartouche(cv, 2.2, 1.8, { detail: d }); cv.pop();
  cv.pop();
  // 两侧高墩 + 方尖瓶饰
  for (const s of [-1, 1]) {
    const x = s * 9;
    B.push(); B.translate(x, 0, -0.5);
    box(mb, [-1.6, 0, -1.6], [1.6, 0.8, 1.6], 0.03, [0.2, 0.3, 0.2, 0]);
    box(mb, [-1.35, 0.8, -1.35], [1.35, 8.2, 1.35], 0.02, [0.1, 0.2, 0.4, 3.05]);
    for (const r of [0, Math.PI / 2, -Math.PI / 2]) {
      B.push(); B.rotateY(r); B.translate(0, 0, 1.35);
      raisedPanel(cv, -0.95, 1.4, 0.95, 7.4, { fp: 0.07 });
      cv.push(); cv.translate(0, 6.6, 0.05); rosette(cv, 0.32, { detail: d * 0.6 }); cv.pop();
      cv.push(); cv.translate(0, 0, 0.05); garland(cv, [-0.5, 6.0], [0.5, 6.0], 0.3, 0.12, { drop: 3.2 }); cv.pop();
      B.pop();
    }
    sweep(mb, entablatureProfile(0.9, 0.4, { back: -1.35 }), [[-1.35, -1.35], [1.35, -1.35], [1.35, 1.35], [-1.35, 1.35]], 8.2, { closed: true });
    // 方尖瓶：收分方锥 + 花瓶
    lathe(mb, [[1.25, 9.1, 0.2, 0, true], [1.05, 9.6], [0.7, 12.4, 0, 0.3, true], [0.85, 12.5, 0, 0.5, true], [0.0001, 12.5]], 4, { a0: Math.PI / 4, a1: Math.PI / 4 + Math.PI * 2 });
    cv.push(); cv.translate(0, 12.5, 0); finial(cv, 3.6, 'flame', { detail: d }); cv.pop();
    B.pop();
  }
  // 两翼：扇形（孔雀开屏）挡墙
  for (const s of [-1, 1]) {
    const cx = s * 10.6, R = 8.6;
    const outline = [];
    for (let i = 0; i <= 18; i++) { const a = (Math.PI / 2) * (1 - i / 18); outline.push([s * R * Math.cos(a), R * Math.sin(a)]); }
    outline.push([0, 0]);
    const ol = s > 0 ? outline : outline.slice().reverse();
    mb.push(); mb.translate(cx, 0, -1.4); extrudeOutline(mb, ol, 1.2, { aux: [0.1, 0.1, 0.3, 0], auxSide: [0.2, 0.3, 0.3, 0] }); mb.pop();
    // 放射肋
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI / 2) * ((i + 0.5) / 16);
      cv.push(); cv.translate(cx, 0, -0.2); cv.rotateZ(s > 0 ? a - Math.PI / 2 : Math.PI / 2 - a);
      box(cv, [-0.09, R * 0.55, 0], [0.09, R - 0.25, 0.14], 0.02, [0.3, 0.4, 0.2, 0]);
      cv.pop();
    }
    // 外缘卷边
    tube(cv, (t, out) => { const a = (Math.PI / 2) * t; out[0] = cx + s * (R - 0.1) * Math.cos(a); out[1] = (R - 0.1) * Math.sin(a); out[2] = -0.25; }, 0.28, 24, 8, { aux: [0.2, 0.4, 0.2, 0] });
    cv.push(); cv.translate(cx + s * 2.2, 2.0, -0.15); rosette(cv, 1.3, { petals: 12, h: 0.35, detail: d }); cv.pop();
    cv.push(); cv.translate(cx + s * (R + 0.3), 0.9, -0.6); finial(cv, 1.6, 'pine', { detail: d * 0.7 }); cv.pop();
  }
  // ------------------------------------------------------------------ 龛前小跌水池 + 菊花式椭圆大池
  const cascade = [];
  for (let i = 0; i <= 16; i++) { const a = Math.PI * (i / 16); cascade.push([Math.cos(a) * 5.6, Math.sin(a) * 3.2 + 0.2]); }
  cascade.reverse();
  cascade.unshift([-5.6, -0.2]); cascade.push([5.6, -0.2]);
  const lvA = poolBasin(B, cascade.map(([x, z]) => [x, z]), 0.6, { rim: 0.6, curbW: 0.45 });
  box(mb, [-5.6, 0, -0.2], [5.6, 0.62, 3.2], 0, [0.2, 0, 0.2, 3.04]);
  pools.push({ name: '大水法龛前池', outline: offsetPoly(orient(cascade), -0.45), level: lvA }); // r2：poolBasin 已含 y0（r1 多加了 0.6）
  const pc = [0, 12.5];
  const outline = chrysanthemumOutline(pc[0], pc[1], 15, 8.5, 20, 0.05, 160);
  const lvl = poolBasin(B, outline, 0, { rim: 0.6, curbW: 0.55 });
  pools.push({ name: '大水法菊花池', outline: offsetPoly(orient(outline), -0.55), level: lvl });
  // 逐鹿：中央叠石上立鹿，十只猎犬环逐
  // r5：逐鹿是 ref9 前景的主角——鹿像放大（像高 1.6 → 3.2 m）、立在更高更大的灰色湖石堆上（原来的青白石偏白，
  // 在镜头 9 里读成一摊白块，把鹿淹没）；鹿角上的散喷随之抬高
  const rk = B.m('rock');
  for (let i = 0; i < 11; i++) { rk.push(); rk.translate(Math.cos(i * 0.7) * (i % 3) * 0.95, 0.2, pc[1] - 0.6 + Math.sin(i * 0.7) * (i % 3) * 0.7); rk.rotateY(i * 0.9); rock(rk, 1.15 - (i % 3) * 0.15, i % 3 ? 0.75 : 1.2, 1.0, i * 2.3 + 1, d); rk.pop(); }
  // 鹿身转成斜侧（罗盘 150°，朝镜头偏东），正对镜头时只剩一条窄影；叠石堆整体后移 0.6 m，鹿腿不被前面的石头挡住
  const deerH = 3.2, deerY = 1.35, deerZ = pc[1] - 0.4;
  // 鹿脚下的主峰石（两块高石叠成石台，鹿蹄略陷进石面，不再悬空）
  for (const [ox, oz, ry, sd] of [[-0.25, 0.1, 1.6, 7.7], [0.3, -0.15, 1.5, 9.1], [0.05, 0.45, 1.25, 4.4]]) { rk.push(); rk.translate(ox, 0.15, deerZ + oz); rk.rotateY(sd); rock(rk, 0.85, ry, 0.75, sd, d); rk.pop(); }
  deer.push({ pos: [0, deerY, deerZ], facing: 150, size: deerH });
  for (let k = 0; k < 8; k++) jets.push({ pos: [Math.cos(k / 8 * Math.PI * 2) * 0.45, deerY + deerH * 0.95, deerZ + Math.sin(k / 8 * Math.PI * 2) * 0.25], dir: [Math.cos(k / 8 * Math.PI * 2) * 0.3, 1, Math.sin(k / 8 * Math.PI * 2) * 0.2], height: 2.0, kind: 'spray', pool: '大水法菊花池' });
  for (let i = 0; i < 10; i++) {
    const side = i < 5 ? -1 : 1, j = i % 5;
    const x = side * (3.6 + j * 1.9), z = pc[1] + (j % 2 ? 1.6 : -1.2) + j * 0.3;
    rk.push(); rk.translate(x, 0.15, z); rock(rk, 0.8, 0.5, 0.7, i * 3.1, d); rk.pop();
    const facing = (Math.atan2(-x, -(pc[1] - z)) * 180) / Math.PI;
    hound.push({ pos: [x, 0.78, z], facing: (facing + 360) % 360, size: 1.15 }); // r5：0.9 → 1.15 m，与放大的鹿相称
    jets.push({ pos: [x - side * 0.5, 1.4, z], dir: [-side * 0.9, 0.35, 0], height: 1.2, kind: 'arc', pool: '大水法菊花池' });
  }
  // 池沿一圈小喷口 + 盆栽造型树
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    jets.push({ pos: [pc[0] + Math.sin(a) * 13.3, lvl + 0.05, pc[1] - Math.cos(a) * 7.4], dir: [-Math.sin(a) * 0.5, 1, Math.cos(a) * 0.5], height: 2.2, kind: 'arc', pool: '大水法菊花池' });
  }
  // (r4) 盆栽造型树只放在池的左右两侧（ref9：两侧各两排，前排在池前角外），池前正中留空——原来 12 盆沿前弧
  // 一字排开，正好挡住镜头 9 里的逐鹿群。每侧 6 盆：内排 3 盆沿池侧、外排 3 盆在池前角外侧。
  let v = 0;
  for (const s of [-1, 1]) {
    const spots = [[17.6, 9.5], [16.6, 14.0], [15.6, 18.5], [11.8, 23.0], [14.6, 24.0], [17.4, 23.2]];
    spots.forEach(([x, pz], i) => {
      const px = s * x;
      // r7：近景机位（镜头 18）附近的花台换成带线脚与浮雕花环的近景精模，其余照旧
      if (isNearClose(o.close, px, pz)) {
        closePlanter(B, px, pz, d);
        // 花台脚下与铺地缝的小草
        const e = 0.8;
        [[[-e, -e], [e, -e]], [[e, -e], [e, e]], [[e, e], [-e, e]], [[-e, e], [-e, -e]]].forEach(([a, b], k) =>
          weedsAlong(B, [px + a[0], pz + a[1]], [px + b[0], pz + b[1]], 0, { step: 0.35, keep: 0.4, jit: 0.03, h: 0.11, seed: 180 + v * 4 + k, side: -0.02 }));
      }
      else {
        box(mb, [px - 0.7, 0, pz - 0.7], [px + 0.7, 0.75, pz + 0.7], 0.03, [0.2, 0.4, 0.3, 0]);
        box(mb, [px - 0.8, 0.75, pz - 0.8], [px + 0.8, 0.9, pz + 0.8], 0.03, [0.1, 0.5, 0.3, 0]);
      }
      addTopiary(B, i % 3 === 1 ? 'tcone' : 'tiered', [px, 0.85, pz], 2.5 + (i % 2) * 0.5 + (i >= 3 ? 0.3 : 0), { variant: v++, detail: d, close: o.close });
    });
  }
  // ------------------------------------------------------------------ 两侧十三层方塔喷泉
  // r3：按 ref9 改为方尖锥形塔——高须弥塔座（四面浮雕镶板）上十三层逐层强收分的方层，层层出檐，顶上喷泉；
  // 塔位内移、前移（画面 0.13/0.87 处，与菊花池同一进深），池周一圈铜管喷柱。层间不再喷水（r2 的层角
  // 喷口射得太远，在天空里画出弧线）。
  for (const s of [-1, 1]) {
    const tx = s * 25, tz = 18;
    const pl = haitangOutline(tx, tz, 7.6, 7.6, 64, 4, 0.12);
    const lv = poolBasin(B, pl, 0, { rim: 0.55, curbW: 0.5 });
    const pname = `大水法方塔池${s < 0 ? '西' : '东'}`;
    pools.push({ name: pname, outline: offsetPoly(orient(pl), -0.5), level: lv });
    B.push(); B.translate(tx, 0, tz);
    // 塔座：下枋 + 束腰（四面浮雕） + 上枋
    box(mb, [-2.5, 0, -2.5], [2.5, 0.7, 2.5], 0.03, [0.2, 0.3, 0.2, 0]);
    box(mb, [-2.2, 0.7, -2.2], [2.2, 3.5, 2.2], 0.02, [0.1, 0.2, 0.4, 3.06]);
    sweep(mb, entablatureProfile(0.55, 0.32, { back: -2.2 }), [[-2.2, -2.2], [2.2, -2.2], [2.2, 2.2], [-2.2, 2.2]], 3.5, { closed: true });
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      B.push(); B.rotateY(r); B.translate(0, 0, 2.2);
      raisedPanel(cv, -1.7, 1.0, 1.7, 3.2, { fp: 0.06, scrolls: true });
      cv.push(); cv.translate(0, 2.1, 0.06); rosette(cv, 0.42, { petals: 12, detail: d * 0.7 }); cv.pop();
      B.pop();
      // 塔座四角的海兽卷草喷口（向池内低喷）
    }
    for (const [cx, cz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      cv.push(); cv.translate(cx * 2.35, 0.75, cz * 2.35); cv.rotateY(Math.atan2(cx, cz));
      cScroll(cv, [0, 1.6], [0, 0.0], 0.35, { kind: 'S', side: 1, w: 0.28, t: 0.3 }); cv.pop();
      jets.push({ pos: [tx + cx * 2.6, 1.3, tz + cz * 2.6], dir: [cx * 0.62, 0.48, cz * 0.62], speed: 4.2, height: 0.9, kind: 'arc', pool: pname });
    }
    // 十三层方锥：每层 = 层身（四面小镶板）+ 出檐压顶，逐层收分约 9%
    let y = 4.05, w = 3.5;
    for (let k = 0; k < 13; k++) {
      const h = lerp(0.98, 0.56, k / 12);
      box(mb, [-w / 2, y, -w / 2], [w / 2, y + h * 0.8, w / 2], 0.02, [0.1, 0.2, 0.3, 0]);
      box(cv, [-w * 0.57, y + h * 0.8, -w * 0.57], [w * 0.57, y + h, w * 0.57], 0.03, [0.1, 0.5, 0.2, 0]);
      if (d > 0.5 || k < 7) for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { cv.push(); cv.rotateY(r); cv.translate(0, y + h * 0.4, w / 2); raisedPanel(cv, -w * 0.36, -h * 0.26, w * 0.36, h * 0.26, { fp: 0.025, rosette: true, detail: 0.3 }); cv.pop(); }
      y += h; w *= 0.905;
    }
    // 顶：莲座承盘 + 喷泉冠（ref9：塔尖上棕榈状的散喷）
    lathe(cv, [[w * 0.6, y, 0.2, 0, true], [w * 0.9, y + 0.25], [w * 1.15, y + 0.35, 0, 0.4, true], [w * 0.4, y + 0.42], [0.0001, y + 0.42]], sg(d, 12, 24), {});
    cv.push(); cv.translate(0, y + 0.4, 0); finial(cv, 1.0, 'pine', { detail: d * 0.7 }); cv.pop();
    jets.push({ pos: [tx, y + 1.45, tz], dir: [0, 1, 0], height: 1.8, kind: 'vertical', pool: pname });
    // 棕榈状散喷：短而低，水落回塔身层檐（hit 截断），不再划过天空
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; jets.push({ pos: [tx, y + 1.3, tz], dir: [Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5], speed: 3.2, height: 0.5, kind: 'arc', pool: pname, hit: [tx + Math.cos(a) * 1.1, y - 1.2, tz + Math.sin(a) * 1.1], hitR: 0.05 }); }
    // 一圈铜管喷柱
    const pipeG = finialGeometry(1, 'ball', 0.4);
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2, r = 4.6 + (k % 2) * 0.9;
      const px = Math.sin(a) * r, pz = -Math.cos(a) * r, ph = 1.8 + (k % 4) * 0.55;
      box(B.m('bronze'), [px - 0.06, 0, pz - 0.06], [px + 0.06, ph, pz + 0.06], 0.01, [0.2, 0.3, 0, 0]);
      B.addInstance('pipecap', pipeG, M4().makeTranslation(px, ph - 0.05, pz).multiply(M4().makeScale(0.35, 0.35, 0.35)), 'bronze');
      jets.push({ pos: [tx + px, ph + 0.2, tz + pz], dir: [0, 1, 0], height: 2.6, kind: 'vertical', pool: pname });
    }
    B.pop();
  }
  // ------------------------------------------------------------------ 绣花花坛 + 伞形高造型树 + 甬路
  for (const s of [-1, 1]) {
    // V13.17：花坛南端裁到局部 z=51（世界 z=−555），与观水法石板北缘同线，不再重叠 1 m
    parterre(B, s > 0 ? 3.0 : -22, 26, s > 0 ? 22 : -3.0, 51, 0, d, s);
    // 伞形高树（ref9 前景）
    // r3：伞形树外移到花坛内侧（fountains 请求：别挡逐鹿），去掉底部大球，层叠冠按 ref9 变小变疏
    box(B.stone, [s * 8.6 - 0.9, 0, 30.6 - 0.9], [s * 8.6 + 0.9, 0.35, 30.6 + 0.9], 0.03, [0.2, 0.4, 0.2, 0]);
    addTopiary(B, 'umbrella', [s * 8.6, 0.3, 30.6], 18, { variant: s > 0 ? 1 : 2, detail: d });
  }
  // ------------------------------------------------------------------ 背景绿篱墙
  for (const s of [-1, 1]) hedgeRun(B, [[s * 19.5, -2.5], [s * 43, -2.5], [s * 43, 54]], 0, 4.2, 1.2, d);
  return { B, jets, pools, deer, hound, bbox: { min: [-44, -1, -6], max: [44, 18, 56] } };
}

// =====================================================================================  观水法
export function buildGuanshuifa(o = {}) {
  const d = o.detail ?? 1;
  const B = new XB('观水法', { detail: d, seed: 43 });
  const mb = B.marble, cv = B.carved;
  // 宝座台（三层）
  pavedSlab(B.stone, [[-16, -12], [16, -12], [16, 8], [-16, 8]], 0, -1.2, 0.9);
  let y = 0;
  for (const [w, dd, h] of [[18, 10, 0.4], [16, 8.6, 0.4], [14.4, 7.4, 0.45]]) {
    box(mb, [-w / 2, y, -dd], [w / 2, y + h - 0.1, 0], 0.02, [0.1, 0.2, 0.3, 3.04]);
    box(B.stone, [-w / 2 - 0.1, y + h - 0.1, -dd - 0.1], [w / 2 + 0.1, y + h, 0.1], 0.03, [0, 0.5, 0, 5.08]);
    y += h;
  }
  B.push(); B.translate(0, 0, 1.6); stairs(B.stone, 5, 0, y, { rise: 0.15, tread: 0.34, cheeks: false }); B.pop();
  balustrade(B, [[-2.7, -0.2], [-7.1, -0.2], [-7.1, -7.2]], y, 1.0, { postEvery: 2.2, finial: 'urn', finialH: 0.7, solid: true, detail: d });
  balustrade(B, [[2.7, -0.2], [7.1, -0.2], [7.1, -7.2]], y, 1.0, { postEvery: 2.2, finial: 'urn', finialH: 0.7, solid: true, detail: d });
  // 宝座（石雕须弥座 + 椅背）
  box(mb, [-1.4, y, -5.2], [1.4, y + 0.5, -3.4], 0.03, [0.2, 0.4, 0.2, 0]);
  box(mb, [-1.2, y + 0.5, -5.2], [1.2, y + 1.9, -4.8], 0.03, [0.2, 0.4, 0.2, 0]);
  // 石屏风：五扇，中高侧低，雕甲胄刀剑（战利品浮雕）
  const panels = [[-6.8, 2.6, 4.2], [-3.4, 3.0, 5.0], [0, 3.6, 6.0], [3.4, 3.0, 5.0], [6.8, 2.6, 4.2]];
  for (const [x, w, h] of panels) {
    B.push(); B.translate(x, y, -6.4);
    box(mb, [-w / 2 - 0.15, 0, -0.45], [w / 2 + 0.15, 0.5, 0.45], 0.03, [0.2, 0.4, 0.2, 0]);
    box(mb, [-w / 2, 0.5, -0.3], [w / 2, h, 0.3], 0.02, [0.1, 0.2, 0.4, 0]);
    sweep(mb, corniceProfile(0.45, 0.25), [[-w / 2, -0.3], [w / 2, -0.3], [w / 2, 0.3], [-w / 2, 0.3]], h, { closed: true });
    B.translate(0, 0, 0.3);
    raisedPanel(cv, -w / 2 + 0.25, 0.75, w / 2 - 0.25, h - 0.3, { fp: 0.06 });
    trophy(cv, 0, 0.75 + (h - 1.05) * 0.5, Math.min(w, h) * 0.52, d); // r5：战利品浮雕放大（0.42→0.52），屏风上的甲胄刀剑可读
    // 顶上卷草冠
    cv.push(); cv.translate(0, h + 0.45, -0.3);
    for (const s of [-1, 1]) cScroll(cv, [s * 0.1, 0.9], [s * w * 0.42, 0.05], 0.22, { kind: 'S', side: s, w: 0.18, t: 0.18 });
    cv.translate(0, 0.85, 0); finial(cv, 0.9, 'urn', { detail: d * 0.6 }); cv.pop();
    B.pop();
  }
  // 两侧小方塔（石塔，五层）
  for (const s of [-1, 1]) {
    B.push(); B.translate(s * 11.5, 0, -4);
    let yy = 0, w = 2.0;
    box(mb, [-1.4, 0, -1.4], [1.4, 1.2, 1.4], 0.03, [0.1, 0.3, 0.3, 0]);
    yy = 1.2;
    for (let k = 0; k < 5; k++) { box(mb, [-w / 2, yy, -w / 2], [w / 2, yy + 0.9, w / 2], 0.02, [0.1, 0.2, 0.3, 0]); box(cv, [-w * 0.58, yy + 0.9, -w * 0.58], [w * 0.58, yy + 1.08, w * 0.58], 0.03, [0.1, 0.5, 0.2, 0]); yy += 1.08; w *= 0.86; }
    cv.push(); cv.translate(0, yy, 0); finial(cv, 1.4, 'urn', { detail: d * 0.7 }); cv.pop();
    B.pop();
  }
  return { B, jets: [], pools: [], bbox: { min: [-16, -1, -12], max: [16, 12, 8] } };
}

/** 战利品浮雕（甲胄 + 交叉刀剑 + 盾 + 旗），墙面 +Z */
function trophy(mb, x, y, s, d) {
  mb.push(); mb.translate(x, y, 0.06);
  // 交叉刀剑与长枪
  for (const [a, l] of [[0.6, 1.9], [-0.6, 1.9], [0.25, 2.2], [-0.25, 2.2]]) {
    mb.push(); mb.rotateZ(a);
    box(mb, [-0.025 * s, -l * s * 0.5, 0], [0.025 * s, l * s * 0.5, 0.05 * s], 0.005, [0.3, 0.3, 0.2, 0]);
    box(mb, [-0.12 * s, -l * s * 0.28, 0], [0.12 * s, -l * s * 0.26, 0.07 * s], 0.005, [0.3, 0.3, 0.2, 0]);
    mb.pop();
  }
  // 胸甲（鼓起的椭圆 + 甲片）
  surface(mb, (u, v, out) => {
    const a = (u - 0.5) * Math.PI * 0.9, h = (v - 0.5) * 2;
    out[0] = Math.sin(a) * 0.42 * s * (1 - 0.25 * h); out[1] = h * 0.5 * s; out[2] = 0.08 * s + Math.cos(a) * 0.18 * s * (1 - h * h * 0.4);
  }, sg(d, 8, 14), sg(d, 6, 10), { aux: (u, v) => [0.2 + 0.3 * Math.abs(Math.sin(v * 25)), 0.3, 0.2, 0] });
  // 头盔
  mb.push(); mb.translate(0, 0.72 * s, 0.12 * s);
  surface(mb, (u, v, out) => { const a = u * Math.PI * 2, p = v * Math.PI * 0.55; out[0] = Math.sin(p) * Math.sin(a) * 0.2 * s; out[1] = Math.cos(p) * 0.22 * s; out[2] = Math.sin(p) * Math.cos(a) * 0.2 * s; }, 12, 6, { closedU: true, flip: true, aux: [0.2, 0.3, 0.2, 0] });
  mb.pop();
  // 两侧圆盾
  for (const sd of [-1, 1]) { mb.push(); mb.translate(sd * 0.62 * s, -0.15 * s, 0.04 * s); rosette(mb, 0.26 * s, { petals: 16, h: 0.08 * s, detail: d * 0.5 }); mb.pop(); }
  mb.pop();
}

// =====================================================================================  远瀛观
export function buildYuanyingguan(o = {}) {
  const d = o.detail ?? 1;
  const B = new XB('远瀛观', { detail: d, seed: 47 });
  const mb = B.marble, cv = B.carved;
  const tH = o.terraceH ?? 3.4;  // 高台高
  const tS = o.terraceSouth ?? 34; // 高台南沿（相对主楼南立面）
  // 高台（整体以台面为 y=0）。r3（ref10 前景）：台南部是低 2.1 m 的前台，上下台之间正中出一个月台，
  // 月台两端各一跑弧形台阶向外、向南转下到前台；月台前沿是一道直栏杆（望柱顶宝瓶），弧形台阶两侧随阶栏杆。
  const zU = tS - 10.5, yLow = -2.1, zP = zU + 2.2, xP = 8.5;
  B.push(); B.translate(0, 0, 0);
  box(mb, [-27, -tH - 0.5, -26], [27, -0.2, zU], 0, [0.1, 0.1, 0.4, 3.05]);
  box(mb, [-27, -tH - 0.5, zU], [27, yLow - 0.2, tS], 0, [0.1, 0.1, 0.4, 3.05]);
  box(mb, [-xP, yLow - 0.2, zU - 0.1], [xP, -0.2, zP], 0, [0.1, 0.1, 0.4, 3.05]);
  pavedSlab(B.stone, [[-27, -26], [27, -26], [27, zU], [xP, zU], [xP, zP], [-xP, zP], [-xP, zU], [-27, zU]], 0, -0.25, 1.1);
  pavedSlab(B.stone, [[-27, zU], [27, zU], [27, tS], [-27, tS]], yLow, yLow - 0.25, 1.1);
  sweep(mb, plinthProfile(0.8, 0.18), orient([[-27, -26], [27, -26], [27, tS], [-27, tS]]), -tH, { closed: true });
  sweep(mb, bandProfile(0.35, 0.15), orient([[-27, -26], [27, -26], [27, zU], [-27, zU]]), -0.55, { closed: true });
  sweep(mb, bandProfile(0.35, 0.15), orient([[-27, zU], [27, zU], [27, tS], [-27, tS]]), yLow - 0.55, { closed: true });
  // 上台南沿栏杆（月台两侧）+ 月台前沿直栏杆
  for (const s of [-1, 1]) balustrade(B, s < 0 ? [[-26.7, -25.7], [-26.7, zU - 0.3], [-xP - 0.3, zU - 0.3]] : [[xP + 0.3, zU - 0.3], [26.7, zU - 0.3], [26.7, -25.7]], 0, 1.05, { postEvery: 2.4, finial: 'urn', finialH: 0.65, detail: d });
  balustrade(B, [[-xP + 0.3, zP - 0.3], [xP - 0.3, zP - 0.3]], 0, 1.1, { postEvery: 2.1, finial: 'urn', finialH: 0.85, detail: d }); // 宝瓶栏杆（ref10 前景）
  // 弧形台阶：圆心 (±(xP), zU + R + 1)，自月台端头向外起步、转 90° 向南落到前台
  {
    const R = 4.2, hw = 1.05, n = Math.round(-yLow / 0.15), cz = zU + R + hw;
    for (const s of [-1, 1]) {
      const P = (phi, r) => [s * (xP + r * Math.sin(phi)), cz - r * Math.cos(phi)];
      const yOf = (x, z) => { const phi = Math.atan2(Math.abs(x) - xP, cz - z); return yLow * Math.min(1, Math.max(0, phi / (Math.PI / 2))); };
      for (let i = 0; i < n; i++) {
        const f0 = (i / n) * Math.PI / 2, f1 = ((i + 1) / n) * Math.PI / 2 + 0.004;
        const q = [P(f0, R - hw), P(f0, R + hw), P(f1, R + hw), P(f1, R - hw)];
        const yt = (yLow * i) / n;
        flatPoly(B.stone, orient(q), yt, [0.05, 0.5, 0, 5.06]);
        for (const [u, v] of [[q[2], q[3]], [q[0], q[1]]]) {
          B.stone.quadP([u[0], yLow, u[1]], [v[0], yLow, v[1]], [v[0], yt, v[1]], [u[0], yt, u[1]], [0.1, 0.35, 0.2, 0]);
          B.stone.quadP([v[0], yLow, v[1]], [u[0], yLow, u[1]], [u[0], yt, u[1]], [v[0], yt, v[1]], [0.1, 0.35, 0.2, 0]);
        }
      }
      for (const r of [R - hw - 0.12, R + hw + 0.12]) {
        const pts = []; for (let k = 0; k <= 12; k++) pts.push(P((k / 12) * Math.PI / 2, r));
        balustrade(B, pts, yOf, 1.05, { postEvery: 1.9, finial: 'urn', finialH: 0.7, detail: d });
        // 阶下实心外墙
        for (let k = 0; k < 12; k++) {
          const [x0, z0] = pts[k], [x1, z1] = pts[k + 1], y0 = yOf(x0, z0), y1 = yOf(x1, z1);
          mb.quadP([x0, yLow, z0], [x1, yLow, z1], [x1, y1, z1], [x0, y0, z0], [0.15, 0.2, 0.3, 3.04]);
          mb.quadP([x1, yLow, z1], [x0, yLow, z0], [x0, y0, z0], [x1, y1, z1], [0.15, 0.2, 0.3, 3.04]);
        }
      }
    }
  }
  // 前台南沿：中段连续栏杆，两侧各一跑贴台壁向外下行到地面的台阶（台南是大水法石龛与扇墙）
  const yF = yLow, hF = tH + yLow;
  balustrade(B, [[-26.7, zU + 0.3], [-26.7, tS - 0.3], [-20.2, tS - 0.3]], yF, 1.05, { postEvery: 2.4, finial: 'urn', finialH: 0.65, detail: d });
  balustrade(B, [[20.2, tS - 0.3], [26.7, tS - 0.3], [26.7, zU + 0.3]], yF, 1.05, { postEvery: 2.4, finial: 'urn', finialH: 0.65, detail: d });
  balustrade(B, [[-9.5, tS - 0.3], [9.5, tS - 0.3]], yF, 1.1, { postEvery: 2.1, finial: 'urn', finialH: 0.8, solid: true, detail: d });
  {
    const rise = 0.15, tread = 0.33, n = Math.max(2, Math.round(hF / rise)), run = n * tread, x0 = 9.6, sw = 2.3;
    for (const s of [-1, 1]) {
      B.push(); B.translate(s * (x0 + run), -tH, tS + sw / 2 + 0.05); B.rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2);
      stairs(B.stone, sw, 0, hF, { rise, tread, cheeks: false });
      B.pop();
      const zB = tS + sw + 0.05;
      { const a0 = [s * x0, yF, zB], b0 = [s * x0, -tH, zB], c0 = [s * (x0 + run), -tH, zB]; if (s > 0) mb.triP(a0, b0, c0); else mb.triP(a0, c0, b0); }
      box(B.stone, [Math.min(s * 8.2, s * x0), yF - 0.2, tS - 0.2], [Math.max(s * 8.2, s * x0), yF, zB], 0.03, [0, 0.5, 0, 5.08]);
      box(mb, [Math.min(s * 8.2, s * x0), -tH, tS], [Math.max(s * 8.2, s * x0), yF - 0.2, zB], 0, [0.1, 0.1, 0.3, 3.05]);
      balustrade(B, [[s * 9.5, tS - 0.3], [s * 9.5, zB - 0.15], [s * (x0 + run + 0.3), zB - 0.15]], (x) => (Math.abs(x) <= x0 ? yF : yF - hF * Math.min(1, (Math.abs(x) - x0) / run)), 1.05, { postEvery: 2.0, finial: 'urn', finialH: 0.75, solid: true, detail: d });
      balustrade(B, [[s * 20.2, tS - 0.3], [s * 9.9, tS - 0.3]], yF, 1.05, { postEvery: 2.4, finial: 'urn', finialH: 0.65, detail: d * 0.8 });
    }
  }
  // 主楼：中央五开间 + 两侧方楼 + 连接翼
  const yB = 0.9; // 台基
  box(mb, [-22, 0, -16], [22, yB - 0.15, 1.8], 0.02, [0.1, 0.2, 0.3, 3.04]);
  box(B.stone, [-22.2, yB - 0.15, -16.2], [22.2, yB, 2.0], 0.03, [0, 0.5, 0, 5.08]);
  for (const x of [-9, 0, 9]) { B.push(); B.translate(x, 0, 2.0 + yB / 0.15 * 0.32); stairs(B.stone, 2.6, 0, yB, { rise: 0.15, tread: 0.32, cheeks: false }); B.pop(); }
  const hC = 9.0;
  // 中央
  B.push(); B.translate(0, yB, 0);
  facade(B, { x0: -7.5, x1: 7.5, y0: 0, T: 0.9, bays: [3.6, 2.6, 2.6, 2.6, 3.6], detail: d, storeys: [
    { h: hC, order: 'corinthian', pil: { w: 0.7, p: 0.25, panel: true }, win: { w: 1.6, h: 4.6, sill: 0.6, top: 'arch', kind: 'window', crown: 'cartouche', apron: true },
      bayWin: { 2: { w: 2.2, h: 5.6, sill: 0.1, top: 'arch', kind: 'door', crown: 'cartouche' } }, skip: [1, 3], ent: { H: 1.2, P: 0.7, full: true } },
  ] });
  B.pop();
  // 葡萄藤纹柱（门两侧）
  // r3：葡萄藤柱加粗、立在高柱础上（ref10 门两侧的两根雕满葡萄藤的独立柱）
  for (const s of [-1, 1]) grapeColumn(B, s * 2.75, yB, 1.25, hC - 0.1, 0.95, d);
  // 门前石狮台座 → 由 props 放石狮：这里只放台座
  for (const s of [-1, 1]) box(mb, [s * 2.75 - 0.75, yB, 2.3], [s * 2.75 + 0.75, yB + 0.9, 3.5], 0.03, [0.2, 0.4, 0.2, 0]);
  // 两侧方楼（r3，ref10）：一层高楼身（抹角）+ 四坡琉璃顶，顶上一座小方阁（四面圆窗团花、四周栏杆、攒尖顶）
  for (const s of [-1, 1]) {
    const tx = s * 16.5;
    B.push(); B.translate(tx, yB, 0);
    facade(B, { x0: -4.5, x1: 4.5, y0: 0, T: 0.8, bays: [9], detail: d, storeys: [
      { h: hC, order: 'ionic', pil: { w: 0.7, p: 0.22, double: true }, win: { w: 2.0, h: 5.2, sill: 0.8, top: 'arch', kind: 'window', crown: 'cartouche', apron: true }, ent: { H: 1.2, P: 0.7, full: true } },
    ] });
    for (const [x2, z2, r] of [[4.5, -4.5, Math.PI / 2], [-4.5, -4.5, -Math.PI / 2], [0, -9, Math.PI]]) {
      B.push(); B.translate(x2, 0, z2); B.rotateY(r);
      facade(B, { x0: -4.5, x1: 4.5, y0: 0, T: 0.8, bays: [9], detail: d * 0.5, storeys: [
        { h: hC, order: 'ionic', pil: { w: 0.7, p: 0.22 }, win: { w: 1.8, h: 4.6, sill: 1.0, top: 'arch' }, ent: { H: 1.2, P: 0.7, full: true } }] });
      B.pop();
    }
    // 抹角：正面两角的斜切壁柱（ref10 方楼的折角）
    for (const sx of [-1, 1]) {
      B.push(); B.translate(sx * 4.75, 0, 0.25); B.rotateY(sx * Math.PI / 4);
      box(mb, [-0.55, 0, -0.2], [0.55, hC, 0.25], 0.02, [0.1, 0.3, 0.4, 3.05]);
      cv.push(); cv.translate(0, hC * 0.55, 0.26); garland(cv, [-0.25, 2.4], [0.25, 2.4], 0.2, 0.1, { drop: 2.6 }); cv.pop();
      B.pop();
    }
    B.translate(0, 0, -4.5);
    const yR = hC + 1.2;
    pyramidRoof(B, 0, 2.4, { rect: [9.0, 9.0], y0: yR, over: 0.8, apex: 4.6, mat: 'roofS', trim: 'roofY', finial: false, lift: 0.35, flare: 0.3, detail: d });
    // 小方阁（r4：放大约 1.2 倍——ref10 里小阁几乎与下层四坡顶同宽、圆窗很醒目）；下垫方墩坐在四坡顶上
    const yC = yR + 2.0;
    box(mb, [-3.3, yR + 1.1, -3.3], [3.3, yC - 0.2, 3.3], 0.02, [0.1, 0.2, 0.3, 3.05]);
    box(mb, [-3.65, yC - 0.2, -3.65], [3.65, yC, 3.65], 0.03, [0.1, 0.4, 0.2, 0]);
    balustrade(B, [[-3.5, -3.5], [3.5, -3.5], [3.5, 3.5], [-3.5, 3.5]], yC, 0.75, { closed: true, postEvery: 1.9, finial: 'urn', finialH: 0.5, detail: d * 0.6 });
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      B.push(); B.rotateY(r); B.translate(0, yC, 2.45);
      facade(B, { x0: -2.45, x1: 2.45, y0: 0, T: 0.45, bays: [4.9], detail: d * 0.6, storeys: [{ h: 3.5, order: 'tuscan', pil: { w: 0.48, p: 0.14 }, win: null, ent: { H: 0.6, P: 0.36, full: true } }] });
      cv.push(); cv.translate(0, 1.8, 0.06); rosette(cv, 0.92, { petals: 16, h: 0.26, detail: d * 0.8 }); cv.pop();
      surface(cv, (u, v, out) => { const a = Math.PI * 2 * u, rr = 1.04 + 0.2 * v; out[0] = Math.cos(a) * rr; out[1] = 1.8 + Math.sin(a) * rr; out[2] = 0.08 + 0.12 * Math.sin(Math.PI * v); }, 32, 2, { closedU: true, aux: [0.2, 0.4, 0.2, 0] });
      B.pop();
    }
    pyramidRoof(B, 0, 3.0, { rect: [4.9, 4.9], y0: yC + 4.1, over: 0.65, mat: 'roofS', trim: 'roofY', finial: 'urn', finialH: 1.5, lift: 0.3, flare: 0.25, detail: d });
    B.pop();
  }
  // 连接翼（单层，平顶栏杆）
  for (const s of [-1, 1]) {
    B.push(); B.translate(s * 9.75, yB, -0.6);
    facade(B, { x0: -2.25, x1: 2.25, y0: 0, T: 0.8, bays: [4.5], detail: d, storeys: [{ h: hC, order: 'ionic', pil: { w: 0.6, p: 0.2, panel: true }, win: { w: 1.8, h: 4.6, sill: 0.8, top: 'arch', kind: 'window', crown: 'shell' }, ent: { H: 1.2, P: 0.7, full: true } }] });
    B.pop();
    box(mb, [s * 7.5 - (s > 0 ? 0 : 4.5), yB, -14], [s * 7.5 + (s > 0 ? 4.5 : 0), yB + hC, -1.4], 0, [0.1, 0, 0.3, 3.05]);
    hipRoofAt(B, s * 9.75, -7.5, 4.5, 13, 2.6, yB + hC + 1.2, 'roofB', d, 0.8);
  }
  // 中央：重檐庑殿 + 圆窗山花（ref10）
  box(mb, [-7.5, yB, -15], [7.5, yB + hC, -0.9], 0, [0.1, 0, 0.3, 3.05]);
  const yE = yB + hC + 1.2;
  hipRoofAt(B, 0, -7.5, 15.6, 15.6, 3.0, yE, 'roofS', d, 1.4);
  // 上檐鼓座 + 上层庑殿
  // r3：上檐鼓座压低（ref10：下檐鱼鳞瓦之上只露一圈矮壁，上层是陡峻的四坡攒尖，顶上卷草脊饰）
  box(mb, [-5.6, yE + 1.6, -13.1], [5.6, yE + 4.4, -1.9], 0.02, [0.1, 0.1, 0.3, 3.05]);
  sweep(mb, corniceProfile(0.5, 0.35), orient([[-5.6, -13.1], [5.6, -13.1], [5.6, -1.9], [-5.6, -1.9]]), yE + 4.4, { closed: true });
  hipRoofAt(B, 0, -7.5, 11.2, 11.2, 6.0, yE + 4.9, 'roofS', d, 1.2);
  // 顶部脊饰：方座 + 一对 S 卷草 + 宝瓶（ref10 屋顶上的卷草顶饰）
  {
    const yT = yE + 4.9 + 6.0 + 0.5;
    B.push(); B.translate(0, yT, -7.5);
    box(mb, [-1.1, 0, -0.8], [1.1, 0.7, 0.8], 0.04, [0.1, 0.4, 0.2, 0]);
    for (const s of [-1, 1]) cScroll(cv, [s * 0.2, 1.7], [s * 1.0, 0.7], 0.22, { kind: 'C', side: s, w: 0.3, t: 0.35 });
    cv.push(); cv.translate(0, 0.7, 0); finial(cv, 1.8, 'urn', { detail: d }); cv.pop();
    B.pop();
  }
  // 正面巴洛克山花（r3，ref10）：穿过下檐的圆头高山花——矩形下段 + 半圆顶，一圈凸起的线脚框，
  // 上部大圆窗（团花），下部雕花镶板，基脚两侧大涡卷，圆顶上一枚小卷草顶饰
  {
    const gw = 2.8, gh = 6.2, yG0 = yE - 0.6;
    const ol = [[-gw, 0], [gw, 0], [gw, gh]];
    for (let i = 1; i < 20; i++) { const a = (i / 20) * Math.PI; ol.push([Math.cos(a) * gw, gh + Math.sin(a) * gw]); }
    ol.push([-gw, gh]);
    mb.push(); mb.translate(0, yG0, -0.6); extrudeOutline(mb, ol, 1.0, { aux: [0.1, 0.1, 0.3, 3.05], auxSide: [0.2, 0.3, 0.3, 0] }); mb.pop();
    // 线脚框（沿轮廓内缩 0.25 m 的半圆管）
    tube(cv, (t, out) => {
      const L1 = gh - 0.3, L2 = Math.PI * (gw - 0.25), tot = 2 * L1 + L2;
      let u = t * tot, x, y;
      if (u < L1) { x = gw - 0.25; y = 0.3 + u; }
      else if (u < L1 + L2) { const a = ((u - L1) / L2) * Math.PI; x = Math.cos(a) * (gw - 0.25); y = gh + Math.sin(a) * (gw - 0.25); }
      else { x = -(gw - 0.25); y = gh - (u - L1 - L2); }
      out[0] = x; out[1] = yG0 + y; out[2] = 0.42;
    }, 0.12, 48, 6, { aux: [0.3, 0.4, 0.2, 0] });
    cv.push(); cv.translate(0, yG0 + gh + 0.3, 0.42); rosette(cv, 1.45, { petals: 20, h: 0.4, detail: d }); cv.pop();
    surface(cv, (u, v, out) => { const a = Math.PI * 2 * u, r = 1.55 + 0.3 * v; out[0] = Math.cos(a) * r; out[1] = yG0 + gh + 0.3 + Math.sin(a) * r; out[2] = 0.45 + 0.14 * Math.sin(Math.PI * v); }, 40, 2, { closedU: true, aux: [0.2, 0.4, 0.2, 0] });
    cv.push(); cv.translate(0, yG0 + 2.6, 0.42); raisedPanel(cv, -1.7, -1.9, 1.7, 1.9, { fp: 0.06, scrolls: true }); cv.pop();
    cv.push(); cv.translate(0, yG0 + 2.6, 0.5); cartouche(cv, 1.5, 1.7, { detail: d }); cv.pop();
    // 基脚两侧涡卷（坐在下檐上）
    for (const sd of [-1, 1]) { cv.push(); cv.translate(0, 0, 0.1); cScroll(cv, [sd * gw, yG0 + 3.2], [sd * (gw + 1.9), yG0 + 0.9], 0.6, { kind: 'S', side: -sd, w: 0.55, t: 0.6 }); cv.pop(); }
    cv.push(); cv.translate(0, yG0 + gh + gw, 0); finial(cv, 1.3, 'urn', { detail: d }); cv.pop();
  }
  // 台上两侧的成行小乔木（ref10）
  // r2：两侧各两行高干修剪树；r3：高干卵圆冠；r4：改为 vegetation 的真树（槐、榆，按挂点种植，高 4.6–5.6 m）——
  // ref10 的行树是自然树冠，修剪体的轮廓太规整。方石树池保留。
  const trees = [];
  for (const s of [-1, 1]) for (const x0 of [12.5, 19.5]) for (let i = 0; i < 4; i++) {
    const x = s * (x0 + (i % 2) * 0.4), z = 8 + i * 6.4 + (x0 > 15 ? 3.2 : 0);
    if (z > zU - 1.5) continue;
    box(B.stone, [x - 0.8, 0, z - 0.8], [x + 0.8, 0.3, z + 0.8], 0.03, [0.2, 0.4, 0.2, 0]);
    const k = i + (x0 > 15 ? 1 : 0) + (s > 0 ? 2 : 0);
    trees.push({ pos: [x, 0.28, z], species: k % 3 === 1 ? 'elm' : 'huai', size: 4.6 + (k % 3) * 0.5 });
  }
  B.pop();
  return { B, jets: [], pools: [], trees, bbox: { min: [-27, -tH - 0.5, -26], max: [27, 26, tS] } };
}

/** 葡萄藤纹柱：圆柱身 + 螺旋藤 + 叶 + 葡萄串 */
function grapeColumn(B, x, y0, z, H, D, d) {
  const mb = B.carved;
  mb.push(); mb.translate(x, y0, z);
  // 柱础
  lathe(mb, [[D * 0.75, 0, 0.3, 0, true], [D * 0.75, 0.35], [D * 0.6, 0.45], [D * 0.62, 0.55], [D * 0.52, 0.65]], sg(d, 16, 28), {});
  // 柱身
  // 柱身：着色器浮雕（aux.w = 7.3 葡萄藤，aux.y = 柱半径）+ 几何螺旋藤叶增加轮廓
  lathe(mb, [[D * 0.5, 0.65, 0.15, D * 0.5, true], [D * 0.47, H - 0.9, 0.15, D * 0.5, true]], sg(d, 16, 28), { masonry: 7.3 });
  // 螺旋藤
  const turns = 5.5, nT = sg(d, 80, 220);
  for (const ph of [0, Math.PI]) {
    tube(mb, (t, out) => { const a = ph + t * turns * Math.PI * 2, y = lerp(0.8, H - 1.0, t); out[0] = Math.sin(a) * D * 0.52; out[1] = y + Math.sin(t * 60) * 0.03; out[2] = Math.cos(a) * D * 0.52; }, D * 0.06, nT, 5, { aux: [0.4, 0.3, 0.2, 0] });
    const nL = Math.round(turns * (d > 0.6 ? 9 : 5));
    for (let i = 0; i < nL; i++) {
      const t = (i + 0.5) / nL, a = ph + t * turns * Math.PI * 2, y = lerp(0.8, H - 1.0, t);
      mb.push(); mb.translate(Math.sin(a) * D * 0.55, y, Math.cos(a) * D * 0.55); mb.rotateY(a);
      // 叶（五裂的鼓面）
      surface(mb, (u, v, out) => { const b = u * Math.PI * 2, r = 0.17 * D * v * (0.75 + 0.25 * Math.abs(Math.cos(b * 2.5))); out[0] = Math.cos(b) * r; out[1] = Math.sin(b) * r; out[2] = 0.04 * D * (1 - v * v); }, 10, 2, { closedU: true, aux: [0.35, 0.2, 0.2, 0] });
      if (i % 3 === 1) for (let g = 0; g < 4; g++) { mb.push(); mb.translate((g % 2 - 0.5) * 0.05, -0.12 - g * 0.05, 0.05); lathe(mb, [[0.0001, -0.035], [0.035, 0], [0.0001, 0.035]], 6, {}); mb.pop(); }
      mb.pop();
    }
  }
  // 柱头（简化科林斯）
  lathe(mb, [[D * 0.5, H - 0.9, 0.3, 0, true], [D * 0.55, H - 0.6], [D * 0.7, H - 0.25], [D * 0.78, H - 0.2, 0, 0.4, true], [D * 0.78, H, 0, 0.4, true], [0.0001, H]], sg(d, 12, 24), {});
  mb.pop();
}

function hipRoofAt(B, x, z, W, D, H, y0, mat, d, over = 1.1) {
  B.push(); B.translate(x, 0, z);
  hipRoof(B, W, D, H, { y0, over, mat, trim: 'roofY', lift: 0.5, flare: 0.3, detail: d, finialH: 1.4, ridgeH: 0.7 });
  B.pop();
}
