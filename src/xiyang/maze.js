// 黄花阵（万花阵）：南北 89 m × 东西 59 m 的方形迷宫。雕花矮墙（汉白玉压顶 + 束带）组成的同心回环
// 与南北两端的蛇形折墙，中央圆形高台上立西式穹顶八角亭，北端敞厅，南面大门（菠萝顶门柱），
// 四角紫藤花架，沿墙的修剪球树。局部：原点 = 迷宫中心地坪，+Z = 南。
import * as THREE from 'three';
import { XB } from './build.js';
import { box, lathe, surface, lerp, tube } from './geom.js';
import { columnGeometry } from './orders.js';
import { balustrade, stairs, entablatureProfile, bandProfile, plinthProfile, corniceProfile, facade, wallWithHoles } from './elements.js';
import { polyVerts, eachFace } from './pavilion.js';
import { hipRoof, pyramidRoof } from './roof.js';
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
    // (r3) 雕花带：卷草/回纹交替的长方镶板，由 marble 着色器的浮雕纹样（aux.w = 7.0，带底/带高在 aux.z/aux.y）
    // 画出——ref7 墙身的花纹带；不再用几何卷草（省三角形，远处自动淡出）
    const b0 = wallH * 0.2, b1 = wallH * 0.62;
    box(mbC, [-0.05, b0, -wallT / 2 - 0.015], [L + 0.05, b1, wallT / 2 + 0.015], 0, [0.12, b1 - b0, b0, 7.0]);
    // 花带上下的线脚
    box(mbC, [-0.05, b1, -wallT / 2 - 0.04], [L + 0.05, b1 + 0.05, wallT / 2 + 0.04], 0.01, [0.2, 0.4, 0.2, 0]);
    box(mbC, [-0.05, b0 - 0.05, -wallT / 2 - 0.04], [L + 0.05, b0, wallT / 2 + 0.04], 0.01, [0.2, 0.4, 0.2, 0]);
    // 压顶
    box(mbC, [-0.08, wallH, -wallT / 2 - 0.07], [L + 0.08, wallH + 0.12, wallT / 2 + 0.07], 0.03, [0.05, 0.5, 0.2, 0]);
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
  const pr = 7.2, ph = 2.5; // r3：高台加高加大（ref7 中央亭体量更大）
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
  // r4：亭身收瘦（ref7 的八角亭比 r3 的瘦高）：半径 3.8 → 3.3，柱高 5.2 → 6.0，穹顶拉高
  const r = 3.3, colH = 6.0;
  const { geometry: cg } = columnGeometry({ order: 'ionic', height: colH, diameter: 0.38, detail: d * 0.8 });
  for (const [x, z] of polyVerts(8, r)) B.addInstance('mzcol', cg, new THREE.Matrix4().makeTranslation(x, ph + 0.35, z), 'marble');
  sweep(B.marble, plinthProfile(0.35, 0.1), polyVerts(8, r + 0.5), ph, { closed: true });
  // r3：柱间砌墙（ref7 亭身是围合的八角殿，每面开一拱窗，南北两面开门）；墙退在柱内侧
  eachFace(B, 8, r - 0.12, (k, L) => {
    const door = k === 3 || k === 7;
    B.push(); B.translate(0, ph + 0.35, 0);
    wallWithHoles(B, -L / 2 + 0.2, L / 2 - 0.2, 0, colH, 0.25, [door ? { x0: -0.8, x1: 0.8, y0: 0.0, y1: 4.0, top: 'arch', kind: 'door' } : { x0: -0.62, x1: 0.62, y0: 1.2, y1: 4.3, top: 'arch', kind: 'window' }]);
    const m = B.carved; m.push(); m.translate(0, (door ? 4.0 : 4.3) + 0.7, 0.03); shell(m, 0.38, { depth: 0.15, detail: d * 0.6 }); m.pop();
    B.pop();
  });
  const ye = ph + 0.35 + colH;
  sweep(B.marble, entablatureProfile(0.85, 0.45, { back: -r }), polyVerts(8, r + 0.3), ye, { closed: true });
  // r3（ref7）：檐上先出一圈八角琉璃短檐（翼角起翘），檐上八角鼓座，再上为带瓦垄的葱头式穹顶，
  // 顶上八柱小灯亭 + 鎏金宝珠
  const yd = ye + 0.85;
  B.push(); B.translate(0, 0, 0);
  pyramidRoof(B, r + 0.3, 1.5, { y0: yd - 0.05, over: 1.1, sides: 8, apex: r * 0.62, mat: 'roofB', trim: 'roofY', finial: false, lift: 0.45, flare: 0.35, cornerLen: 1.2, detail: d });
  B.pop();
  const yDr = yd + 1.0;
  sweep(B.marble, plinthProfile(1.3, 0.08), polyVerts(8, r * 0.7), yDr, { closed: true });
  sweep(B.carved, corniceProfile(0.32, 0.22), polyVerts(8, r * 0.7), yDr + 1.3, { closed: true });
  for (const [x, z] of polyVerts(8, r * 0.7 + 0.02, 0)) { const m = B.carved; m.push(); m.translate(x, yDr + 0.65, z); m.rotateY(Math.atan2(x, z)); rosette(m, 0.22, { petals: 8, detail: 0.4 }); m.pop(); }
  const domeR = r * 0.74, y0d = yDr + 1.6;
  // 葱头式穹顶：下段外鼓、上段收成尖，八条脊
  const domeProf = (v) => (v < 0.55 ? Math.sin((Math.PI / 2) * (0.35 + v / 0.55 * 0.65)) * (1 + 0.08 * Math.sin(Math.PI * v / 0.55)) : Math.pow(Math.max(0, 1 - (v - 0.55) / 0.45), 1.3) * 1.0);
  const domeH = domeR * 1.8;
  surface(B.m('roofB'), (u, v, out) => {
    const a = u * Math.PI * 2;
    const rr = domeR * domeProf(v) * (1 + 0.035 * Math.abs(Math.cos(a * 4)) ** 6) + 0.005;
    out[0] = Math.sin(a) * rr; out[1] = y0d + domeH * v; out[2] = Math.cos(a) * rr;
  }, 48, 16, { closedU: true, aux: [0, 0, 0, 0] });
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    tube(B.m('roofY'), (t, out) => { const v = t * 0.96; const rr = domeR * domeProf(v) * 1.035 + 0.02; out[0] = Math.sin(a) * rr; out[1] = y0d + domeH * v; out[2] = Math.cos(a) * rr; }, 0.08, 14, 5, { aux: [0.1, 0.3, 0, 0] });
  }
  // 灯亭：八根小柱 + 小攒尖 + 宝珠
  const yl = y0d + domeH - 0.35;
  lathe(B.marble, [[0.55, yl, 0.2, 0, true], [0.62, yl + 0.18, 0, 0.4, true], [0.0001, yl + 0.18]], 16, {});
  for (const [x, z] of polyVerts(8, 0.45)) box(B.marble, [x - 0.05, yl + 0.18, z - 0.05], [x + 0.05, yl + 1.0, z + 0.05], 0.01, [0.1, 0.3, 0.2, 0]);
  lathe(B.marble, [[0.6, yl + 1.0, 0.1, 0.4, true], [0.6, yl + 1.12, 0.1, 0.4, true], [0.0001, yl + 1.12]], 16, {});
  { const mb = B.m('gilt'); mb.push(); mb.translate(0, yl + 1.1, 0); finial(mb, 1.2, 'ball', { detail: d }); mb.pop(); }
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
