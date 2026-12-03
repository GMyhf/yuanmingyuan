// 黄花阵（万花阵）：南北 89 m × 东西 59 m 的方形迷宫。雕花矮墙（汉白玉压顶 + 束带）组成的同心回环
// 与南北两端的蛇形折墙，中央圆形高台上立西式穹顶八角亭，北端敞厅，南面大门（菠萝顶门柱），
// 四角紫藤花架，沿墙的修剪球树。局部：原点 = 迷宫中心地坪，+Z = 南。
import * as THREE from 'three';
import { XB } from './build.js';
import { box, lathe, surface, lerp } from './geom.js';
import { columnGeometry } from './orders.js';
import { balustrade, stairs, entablatureProfile, bandProfile, plinthProfile, facade } from './elements.js';
import { polyVerts } from './pavilion.js';
import { hipRoof } from './roof.js';
import { pavedSlab, flatPoly, wallAlong } from './site.js';
import { finial, finialGeometry, rosette, shell, cScroll } from './ornament.js';
import { addTopiary, topiaryGeometry } from './topiary.js';
import { sweep } from './geom.js';

/** 圆角矩形折线（中心 cx,cz，半宽 hx,hz，圆角 r），从 start 角度开始顺时针，返回点列 */
function roundRect(cx, cz, hx, hz, r, n = 6) {
  const pts = [];
  const corners = [[hx - r, -(hz - r), -Math.PI / 2], [hx - r, hz - r, 0], [-(hx - r), hz - r, Math.PI / 2], [-(hx - r), -(hz - r), Math.PI]];
  for (const [x, z, a0] of corners) for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * (Math.PI / 2); pts.push([cx + x + Math.cos(a) * r, cz + z + Math.sin(a) * r]); }
  return pts;
}

export function buildMaze(o = {}) {
  const d = o.detail ?? 1;
  const B = new XB('黄花阵', { detail: d, seed: 23 });
  const W = 59, D = 89, hx = W / 2, hz = D / 2;
  const wallH = 1.25, wallT = 0.42;
  const segs = []; // 迷宫墙段 [[x,z],[x,z]]
  // ------------------------------------------------------------------ 地面：碎石甬路（浅色铺地）
  pavedSlab(B.stone, [[-hx - 3, -hz - 3], [hx + 3, -hz - 3], [hx + 3, hz + 3], [-hx - 3, hz + 3]], 0, -1.2, 0.6);
  // ------------------------------------------------------------------ 外围墙（南面正中开门）
  const ow = (p) => wallAlong(B, p, 0, 1.6, { T: 0.6, mat: 'marble', capMat: 'carved' });
  ow([[-2.4, hz], [-hx, hz], [-hx, -hz], [hx, -hz], [hx, hz], [2.4, hz]]);
  // ------------------------------------------------------------------ 同心回环（围绕中央高台）
  const C = [0, -8];
  const rings = 7;
  for (let k = 0; k < rings; k++) {
    const rx = 9.5 + k * 2.6, rz = 10 + k * 3.0;
    const pts = roundRect(C[0], C[1], rx, rz, 3 + k * 0.6, 4);
    const n = pts.length;
    // 每环两个缺口，位置随环号旋转
    const gapA = Math.floor(((k * 0.37 + 0.1) % 1) * n), gapB = (gapA + Math.floor(n / 2) + (k % 2 ? 3 : -2)) % n;
    for (let i = 0; i < n; i++) {
      if (i === gapA || i === gapB) continue;
      segs.push([pts[i], pts[(i + 1) % n]]);
    }
    // 环间短隔墙（制造死路）
    if (k < rings - 1) {
      for (let j = 0; j < 3; j++) {
        const i = Math.floor(((k * 0.29 + j * 0.33 + 0.05) % 1) * n);
        const [x, z] = pts[i];
        const dx = x - C[0], dz = z - C[1], l = Math.hypot(dx, dz) || 1;
        segs.push([[x, z], [x + (dx / l) * 2.6, z + (dz / l) * 3.0]]);
      }
    }
  }
  const outerZ0 = C[1] - (10 + (rings - 1) * 3.0) - 1.6, outerZ1 = C[1] + 10 + (rings - 1) * 3.0 + 1.6;
  // 南北蛇形折墙（东西向平行墙，交错开口）
  const comb = (z0, z1, step) => {
    let i = 0;
    for (let z = z0; (step > 0 ? z <= z1 : z >= z1); z += step, i++) {
      const gap = i % 2 ? hx - 3.2 : -hx + 3.2;
      // 正中留主路缺口（南段）
      if (gap > 0) { segs.push([[-hx + 1.4, z], [gap - 1.6, z]]); }
      else { segs.push([[gap + 1.6, z], [hx - 1.4, z]]); }
      if (i % 3 === 1) segs.push([[0, z], [0, z + step * 0.9]]);
    }
  };
  comb(outerZ1 + 0.4, hz - 2.2, 2.3);
  comb(outerZ0 - 0.4, -hz + 9.5, -2.3);
  // 环外两侧的竖向长墙
  for (const s of [-1, 1]) for (const xo of [3, 5.4]) segs.push([[s * (hx - xo), outerZ0 + 2 + xo], [s * (hx - xo), outerZ1 - 2 - xo]]);
  // ------------------------------------------------------------------ 建墙（几何合并）+ 墙边修剪树
  const mbW = B.marble, mbC = B.carved;
  let treeI = 0;
  for (const [a, b] of segs) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.3) continue;
    const ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const mb of [mbW, mbC]) { mb.push(); mb.translate(a[0], 0, a[1]); mb.rotateY(ang); }
    box(mbW, [-0.05, -0.4, -wallT / 2], [L + 0.05, wallH, wallT / 2], 0, [0.1, 0.1, 0.3, 3.035]);
    // 青白石雕花带（两条线脚夹一条深色带，远看是铜版画里墙身的花纹带）
    box(B.stone, [-0.05, wallH * 0.23, -wallT / 2 - 0.012], [L + 0.05, wallH * 0.55, wallT / 2 + 0.012], 0, [0.25, 0, 0.2, 0]);
    // 束带（凸起的雕花带：两条线脚夹一条凹带）
    box(mbC, [-0.05, wallH * 0.55, -wallT / 2 - 0.04], [L + 0.05, wallH * 0.6, wallT / 2 + 0.04], 0.01, [0.2, 0.4, 0.2, 0]);
    box(mbC, [-0.05, wallH * 0.18, -wallT / 2 - 0.04], [L + 0.05, wallH * 0.23, wallT / 2 + 0.04], 0.01, [0.2, 0.4, 0.2, 0]);
    // 压顶
    box(mbC, [-0.08, wallH, -wallT / 2 - 0.07], [L + 0.08, wallH + 0.12, wallT / 2 + 0.07], 0.03, [0.05, 0.5, 0.2, 0]);
    // 波浪浮雕（S 形卷草带，近景才做）
    if (d > 0.6) {
      const n = Math.floor(L / 0.9);
      for (const side of [1, -1]) {
        mbC.push(); mbC.translate(0, 0, side * wallT / 2); if (side < 0) { mbC.translate(L, 0, 0); mbC.rotateY(Math.PI); }
        for (let i = 0; i < n; i++) cScroll(mbC, [0.1 + i * 0.9, wallH * 0.32], [0.8 + i * 0.9, wallH * 0.44], 0.07, { kind: 'S', side: 1, w: 0.045, t: 0.035, n: 6, nR: 4 });
        mbC.pop();
      }
    }
    for (const mb of [mbW, mbC]) mb.pop();
    // 树
    const nt = Math.floor(L / 7.5);
    for (let t = 0; t < nt; t++) {
      const f = (t + 0.5) / nt;
      const x = lerp(a[0], b[0], f), z = lerp(a[1], b[1], f);
      const nx = Math.sin(ang + Math.PI / 2) * 0, side = (treeI % 2 ? 1 : -1) * 0.75;
      const px = x + Math.sin(-ang) * side * 0 + (-(b[1] - a[1]) / L) * side, pz = z + ((b[0] - a[0]) / L) * side;
      void nx;
      addTopiary(B, treeI % 4 ? 'tiered' : 'ball2', [px, 0, pz], 2.6 + (treeI % 4) * 0.3, { variant: treeI, detail: d * 0.6 });
      treeI++;
    }
  }
  // ------------------------------------------------------------------ 中央高台 + 西式穹顶八角亭
  const pr = 6.5, ph = 1.9;
  {
    const ring = polyVerts(24, pr);
    sweep(B.marble, plinthProfile(ph, 0.18), ring, 0, { closed: true });
    const top = B.stone;
    const c = top.v(C[0], ph, C[1], 0, 1, 0, [0, 0, 0, 5.07]);
    const base = top.count;
    for (const [x, z] of ring) top.v(C[0] + x * 1.03, ph, C[1] + z * 1.03, 0, 1, 0, [0, 0, 0, 5.07]);
    for (let k = 0; k < 24; k++) top.t(c, base + (k + 1) % 24, base + k);
  }
  B.push(); B.translate(C[0], 0, C[1]);
  // 高台侧壁实体（plinthProfile 只是外皮，补一个圆柱体芯）
  lathe(B.marble, [[pr, 0, 0.2, 0, true], [pr, ph - 0.05, 0.1, 0]], 24, {});
  // 环形栏杆（南北留口）
  const bp = [];
  for (let k = 0; k <= 20; k++) { const a = 0.35 + (k / 20) * (Math.PI - 0.7); bp.push([Math.cos(a) * (pr - 0.3), Math.sin(a) * (pr - 0.3)]); }
  balustrade(B, bp.map(([x, z]) => [x, -z]), ph, 0.95, { postEvery: 2.2, finial: 'urn', finialH: 0.7, detail: d * 0.8 });
  balustrade(B, bp.map(([x, z]) => [-x, z]), ph, 0.95, { postEvery: 2.2, finial: 'urn', finialH: 0.7, detail: d * 0.8 });
  // 南北台阶
  for (const s of [1, -1]) {
    B.push(); B.rotateY(s > 0 ? 0 : Math.PI); B.translate(0, 0, pr + ph / 0.15 * 0.32 - 0.2);
    stairs(B.stone, 2.4, 0, ph, { rise: 0.15, tread: 0.32, cheeks: false });
    B.pop();
  }
  // 亭：8 根爱奥尼柱 + 檐部 + 鼓座 + 穹顶 + 灯亭
  const r = 3.2, colH = 4.6;
  const { geometry: cg } = columnGeometry({ order: 'ionic', height: colH, diameter: 0.42, detail: d * 0.8 });
  for (const [x, z] of polyVerts(8, r)) B.addInstance('mzcol', cg, new THREE.Matrix4().makeTranslation(x, ph + 0.35, z), 'marble');
  sweep(B.marble, plinthProfile(0.35, 0.1), polyVerts(8, r + 0.5), ph, { closed: true });
  const ye = ph + 0.35 + colH;
  sweep(B.marble, entablatureProfile(0.85, 0.45, { back: -r }), polyVerts(8, r + 0.3), ye, { closed: true });
  // 檐上栏杆 + 鼓座 + 穹顶
  const yd = ye + 0.85;
  balustrade(B, polyVerts(8, r + 0.45), yd, 0.6, { closed: true, postEvery: 3, finial: 'urn', finialH: 0.6, detail: d * 0.7 });
  lathe(B.marble, [[r * 0.85, yd, 0.3, 0, true], [r * 0.85, yd + 0.9, 0.1, 0], [r * 0.92, yd + 1.0, 0.1, 0.4, true], [r * 0.92, yd + 1.15, 0, 0.4, true], [0.0001, yd + 1.15]], 24, {});
  const domeR = r * 0.88, y0d = yd + 1.15;
  surface(B.m('roofB'), (u, v, out) => {
    const a = u * Math.PI * 2, ph2 = v * Math.PI / 2;
    const rr = domeR * Math.cos(ph2) * (1 + 0.04 * Math.abs(Math.cos(a * 4)) ** 8);
    out[0] = Math.sin(a) * rr; out[1] = y0d + domeR * 1.15 * Math.sin(ph2); out[2] = Math.cos(a) * rr;
  }, 48, 12, { closedU: true, aux: [0, 0, 0, 0] });
  // 穹顶肋（8 条）
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const pts = [];
    for (let i = 0; i <= 10; i++) { const ph2 = (i / 10) * Math.PI / 2 * 0.92; pts.push([Math.sin(a) * domeR * Math.cos(ph2) * 1.01, y0d + domeR * 1.15 * Math.sin(ph2), Math.cos(a) * domeR * Math.cos(ph2) * 1.01]); }
    for (let i = 0; i < 10; i++) {
      const p = pts[i], q = pts[i + 1];
      const mb = B.m('roofY');
      const len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      mb.push(); mb.translate(p[0], p[1], p[2]);
      mb.apply(new THREE.Matrix4().lookAt(new THREE.Vector3(), new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0)));
      box(mb, [-0.09, -0.09, -len - 0.02], [0.09, 0.09, 0.02], 0.03, [0.1, 0.3, 0, 0]);
      mb.pop();
    }
  }
  // 灯亭 + 顶饰
  const yl = y0d + domeR * 1.15 - 0.15;
  lathe(B.marble, [[0.75, yl, 0.2, 0, true], [0.75, yl + 0.9, 0, 0], [0.9, yl + 1.0, 0, 0.4, true], [0.9, yl + 1.12, 0, 0.4, true], [0.0001, yl + 1.12]], 16, {});
  { const mb = B.m('gilt'); mb.push(); mb.translate(0, yl + 1.1, 0); finial(mb, 1.4, 'flame', { detail: d }); mb.pop(); }
  B.pop();
  // ------------------------------------------------------------------ 北端敞厅（台上）
  {
    const z0 = -hz + 4.5;
    B.push(); B.translate(0, 0, z0);
    box(B.marble, [-8.5, 0, -3.5], [8.5, 1.1, 3.5], 0.02, [0.1, 0.2, 0.3, 3.05]);
    box(B.stone, [-8.7, 1.1, -3.7], [8.7, 1.3, 3.7], 0.03, [0, 0.5, 0, 5.08]);
    B.translate(0, 1.3, 3.0);
    facade(B, { x0: -7.5, x1: 7.5, y0: 0, T: 0.6, bays: [3, 3, 3, 3, 3], detail: d * 0.8, storeys: [{ h: 4.6, order: 'ionic', pil: { w: 0.5, p: 0.15, panel: true }, win: { w: 1.6, h: 3.2, sill: 0.1, top: 'arch', kind: 'window', crown: 'shell' }, ent: { H: 0.7, P: 0.4, full: true } }] });
    B.translate(0, 0, -3.0);
    for (const [tx, rot] of [[7.5, Math.PI / 2], [-7.5, -Math.PI / 2]]) { B.push(); B.translate(tx, 0, 0); B.rotateY(rot); facade(B, { x0: -3, x1: 3, y0: 0, T: 0.6, bays: [6], detail: d * 0.5, storeys: [{ h: 4.6, order: 'ionic', pil: { w: 0.5, p: 0.15 }, win: { w: 1.4, h: 2.6, sill: 0.8, top: 'rect' }, ent: { H: 0.7, P: 0.4, full: true } }] }); B.pop(); }
    B.push(); B.translate(0, 0, -3); B.rotateY(Math.PI); facade(B, { x0: -7.5, x1: 7.5, y0: 0, T: 0.6, bays: [15], detail: d * 0.4, storeys: [{ h: 4.6, order: 'tuscan', ent: { H: 0.7, P: 0.4, full: true } }] }); B.pop();
    hipRoof(B, 15.4, 6.4, 3.6, { y0: 5.3, over: 1.0, mat: 'roofG', trim: 'roofY', lift: 0.45, flare: 0.3, detail: d, finialH: 1.2 });
    B.pop();
    B.push(); B.translate(0, 0, z0 + 3.5 + 1.1 / 0.15 * 0.32); stairs(B.stone, 4, 0, 1.3, { rise: 0.15, tread: 0.32, cheeks: false }); B.pop();
  }
  // ------------------------------------------------------------------ 南门：门柱 + 菠萝顶饰
  for (const s of [-1, 1]) {
    const x = s * 2.9, z = hz;
    box(B.marble, [x - 0.8, -0.3, z - 0.8], [x + 0.8, 0.5, z + 0.8], 0.03, [0.2, 0.3, 0.2, 0]);
    box(B.marble, [x - 0.65, 0.5, z - 0.65], [x + 0.65, 3.6, z + 0.65], 0.02, [0.05, 0.3, 0.4, 3.04]);
    { const mb = B.carved; mb.push(); mb.translate(x, 2.3, z + 0.65); cScroll(mb, [0, 0.8], [0, -0.8], 0.22, { kind: 'S', w: 0.12, t: 0.1 }); mb.pop(); }
    sweep(B.carved, entablatureProfile(0.6, 0.2, { back: -0.6 }), [[x - 0.65, z - 0.65], [x + 0.65, z - 0.65], [x + 0.65, z + 0.65], [x - 0.65, z + 0.65]], 3.6, { closed: true });
    box(B.marble, [x - 0.5, 4.2, z - 0.5], [x + 0.5, 4.5, z + 0.5], 0.04, [0.1, 0.4, 0.2, 0]);
    { const mb = B.carved; mb.push(); mb.translate(x, 4.5, z); finial(mb, 2.0, 'pine', { detail: d }); mb.pop(); }
    // 门侧的矮墙翼（弧形）
  }
  // 门扇（铁艺：深色细格栅）
  for (const s of [-1, 1]) {
    const mb = B.m('bronze');
    for (let i = 0; i < 9; i++) { const x = s * (0.2 + i * 0.24); box(mb, [x - 0.02, 0, hz - 0.02], [x + 0.02, 2.8 - Math.abs(i - 4) * 0.08, hz + 0.02], 0, [0.2, 0.3, 0, 0]); }
    box(mb, [s > 0 ? 0.1 : -2.15, 1.2, hz - 0.03], [s > 0 ? 2.15 : -0.1, 1.28, hz + 0.03], 0, [0.2, 0.3, 0, 0]);
  }
  // ------------------------------------------------------------------ 四角花架（紫藤）
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const cx = sx * (hx - 7.5), cz = sz > 0 ? hz - 12.5 : -hz + 15;
    const mb = B.m('bronze');
    for (const px of [-3, -1, 1, 3]) for (const pz of [-3, -1, 1, 3]) box(B.marble, [cx + px - 0.09, 0, cz + pz - 0.09], [cx + px + 0.09, 2.7, cz + pz + 0.09], 0.01, [0.1, 0.3, 0.3, 0]);
    for (const p of [-3, -1, 1, 3]) {
      box(mb, [cx - 3.4, 2.7, cz + p - 0.05], [cx + 3.4, 2.8, cz + p + 0.05], 0, [0.2, 0, 0, 0]);
      box(mb, [cx + p - 0.05, 2.8, cz - 3.4], [cx + p + 0.05, 2.9, cz + 3.4], 0, [0.2, 0, 0, 0]);
    }
    // 藤冠：压扁的团块
    for (let i = 0; i < 6; i++) {
      const g = topiaryGeometry('sphere', d * 0.6, i % 3);
      const m = new THREE.Matrix4().makeTranslation(cx + ((i % 3) - 1) * 2.4, 2.55, cz + (Math.floor(i / 3) - 0.5) * 3.2)
        .multiply(new THREE.Matrix4().makeScale(3.6, 1.1, 3.4));
      B.addInstance(`vine${i % 3}`, g, m, 'topiary2');
    }
  }
  return { B, jets: [], pools: [], bbox: { min: [-hx - 3, -1, -hz - 3], max: [hx + 3, 16, hz + 3] }, center: C };
}
