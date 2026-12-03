// 谐奇趣（西洋楼最早的建筑，1747–1751）：三层主楼（底层 + 二层带翼 + 中央三层，鱼鳞瓦庑殿顶），
// 楼前双跑台阶与中央喷泉龛，南面海棠式大水池，两侧弧形游廊连八角楼厅，场院铺装与修剪圆锥树。
// 局部坐标：原点 = 主楼南立面中点的地坪；+Z = 南（朝向镜头 6），x 向东。
import * as THREE from 'three';
import { XB } from './build.js';
import { box, sweep, surface, lerp, tube } from './geom.js';
import { facade, entablatureProfile, bandProfile, plinthProfile, balustrade, stairs, moulding, wallWithHoles } from './elements.js';
import { hipRoof } from './roof.js';
import { polyPavilion } from './pavilion.js';
import { pavedSlab, poolBasin, haitangOutline, flatPoly, offsetPoly, orient, skirt } from './site.js';
import { finial, finialGeometry, shell, cScroll, cartouche, rosette, garland } from './ornament.js';
import { addTopiary } from './topiary.js';
import { rock } from './haiyantang.js';

const R4 = () => new THREE.Matrix4();

/**
 * @returns {{ B: XB, jets: [], pools: [], bbox: {min,max} }}（坐标均为局部）
 */
export function buildXieqiqu(o = {}) {
  const d = o.detail ?? 1;
  const B = new XB('谐奇趣', { detail: d, seed: 11 });
  const jets = [], pools = [];
  const yG = 0; // 地坪（场地铺装顶面）
  // ------------------------------------------------------------------ 场院铺装
  const yard = [[-44, -18], [44, -18], [44, 40], [-44, 40]];
  pavedSlab(B.stone, yard, yG, yG - 1.2, 0.9);

  // ------------------------------------------------------------------ 主楼
  const W0 = 34, D0 = 14;
  // r3：主楼加高（ref6 中央三层更高耸）：一层 5.6、二层 6.4、三层 6.0 m；中央三层收窄为 16 m（三开间）
  const h1 = 5.6, h2 = 6.4, h3 = 6.0, ent = { H: 0.95, P: 0.55, full: true };
  const bay34 = Array(10).fill(3.4);
  // 南立面
  const storeysFront = [
    { h: h1, order: 'tuscan', pil: { w: 0.7, p: 0.18 }, win: { w: 1.5, h: 2.9, sill: 0.9, top: 'arch', fw: 0.2 }, skip: [1, 2, 7, 8], inlay: true, ent: { H: 0.5, P: 0.3 } },
    { h: h2, order: 'ionic', pil: { w: 0.75, p: 0.2, panel: true }, win: { w: 1.6, h: 3.3, sill: 0.8, top: 'rect', crown: 'shell', apron: true },
      bayWin: { 4: { w: 1.6, h: 3.3, sill: 0.8, top: 'rect', crown: 'cartouche', apron: true }, 5: { w: 1.6, h: 3.3, sill: 0.8, top: 'rect', crown: 'cartouche', apron: true } }, ent },
  ];
  B.push(); B.translate(0, yG, 0);
  facade(B, { x0: -W0 / 2, x1: W0 / 2, y0: 0, T: 0.9, bays: bay34, detail: d, storeys: storeysFront });
  B.pop();
  // 东、西、北三面（简化：同样的开间节奏，细节减半）
  const sideSpec = (L, nb) => ({ x0: -L / 2, x1: L / 2, y0: 0, T: 0.9, bays: Array(nb).fill(L / nb), detail: d * 0.6, storeys: [
    { h: h1, order: 'tuscan', pil: { w: 0.7, p: 0.18 }, win: { w: 1.4, h: 2.6, sill: 1.0, top: 'arch' }, ent: { H: 0.5, P: 0.3 } },
    { h: h2, order: 'ionic', pil: { w: 0.75, p: 0.2, panel: true }, win: { w: 1.5, h: 3.1, sill: 0.8, top: 'rect', crown: 'shell' }, ent },
  ] });
  for (const [tx, tz, rot, L, nb] of [[W0 / 2, -D0 / 2, Math.PI / 2, D0, 4], [-W0 / 2, -D0 / 2, -Math.PI / 2, D0, 4], [0, -D0, Math.PI, W0, 10]]) {
    B.push(); B.translate(tx, yG, tz); B.rotateY(rot); facade(B, sideSpec(L, nb)); B.pop();
  }
  const W3 = 16; // 中央三层宽
  const yWing = yG + h1 + 0.5 + h2 + ent.H; // 翼楼平顶
  // 翼楼屋面（平台）+ 栏杆
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -W0 / 2 : W3 / 2, x1 = s < 0 ? -W3 / 2 : W0 / 2;
    box(B.stone, [x0, yWing - 0.3, -D0], [x1, yWing + 0.02, 0], 0, [0, 0, 0, 5.08]);
    const e = W3 / 2 + 0.2;
    const path = s < 0 ? [[-e, 0.25], [-W0 / 2 - 0.25, 0.25], [-W0 / 2 - 0.25, -D0 - 0.25], [-e, -D0 - 0.25]] : [[e, -D0 - 0.25], [W0 / 2 + 0.25, -D0 - 0.25], [W0 / 2 + 0.25, 0.25], [e, 0.25]];
    balustrade(B, path, yWing, 1.1, { postEvery: 2.6, finial: 'urn', finialH: 1.0, finialEvery: 2, solid: true, detail: d });
  }
  // 中央三层
  B.push(); B.translate(0, yWing, 0);
  facade(B, { x0: -W3 / 2, x1: W3 / 2, y0: 0, T: 0.8, bays: [2.3, 3.8, 3.8, 3.8, 2.3], detail: d, storeys: [
    { h: h3, order: 'ionic', pil: { w: 0.7, p: 0.22, panel: true, double: true }, win: { w: 1.6, h: 3.0, sill: 0.8, top: 'rect', crown: 'cartouche', apron: true }, skip: [0, 4], ent: { H: 0.85, P: 0.6, full: true } },
  ] });
  B.pop();
  for (const [tx, tz, rot, L, nb] of [[W3 / 2, -D0 / 2, Math.PI / 2, D0, 3], [-W3 / 2, -D0 / 2, -Math.PI / 2, D0, 3], [0, -D0, Math.PI, W3, 5]]) {
    B.push(); B.translate(tx, yWing, tz); B.rotateY(rot);
    facade(B, { x0: -L / 2, x1: L / 2, y0: 0, T: 0.8, bays: Array(nb).fill(L / nb), detail: d * 0.5, storeys: [{ h: h3, order: 'ionic', pil: { w: 0.7, p: 0.2 }, win: { w: 1.5, h: 2.8, sill: 0.8, top: 'rect', crown: 'shell' }, ent: { H: 0.85, P: 0.6, full: true } }] });
    B.pop();
  }
  const yRoof = yWing + h3 + 0.85;
  // 主楼庑殿顶（鱼鳞瓦，四角涡卷顶饰）
  B.push(); B.translate(0, 0, -D0 / 2);
  // r3：屋面压低（ref6 主楼庑殿顶短而陡，脊上巴洛克卷草饰高耸）
  hipRoof(B, W3 + 0.4, D0 + 0.4, 4.9, { y0: yRoof, over: 0.9, mat: 'roofS', trim: 'roofY', lift: 0.5, flare: 0.3, hipK: 0.95, ridgeH: 0.9, finialH: 1.9, detail: d });
  B.pop();
  // 屋脊中央的巴洛克涡卷饰（ref6：正脊上的卷草顶饰）
  {
    const mb = B.m('roofY');
    mb.push(); mb.translate(0, yRoof + 4.9 + 0.9, -D0 / 2);
    for (const s of [-1, 1]) cScroll(mb, [s * 0.2, 1.3], [s * 1.6, 0.1], 0.45, { side: s, kind: 'S', w: 0.28, t: 0.3 });
    mb.translate(0, 1.2, 0.1); shell(mb, 0.8, { depth: 0.3, detail: d });
    mb.pop();
  }
  // 屋檐四角卷饰
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const mb = B.m('roofY');
    mb.push(); mb.translate(sx * (W3 / 2 + 1.2), yRoof + 0.6, -D0 / 2 + sz * (D0 / 2 + 1.2)); mb.rotateY(Math.atan2(sx, sz));
    cScroll(mb, [0, 1.4], [0, 0], 0.4, { side: 1, kind: 'S', w: 0.3, t: 0.3 });
    mb.pop();
  }

  // ------------------------------------------------------------------ 楼前平台 + 双跑台阶 + 喷泉龛
  const yT = yG + h1 + 0.5; // 平台面 = 二层地面
  const tz0 = 0, tz1 = 7.0, tx = 6.0;
  box(B.marble, [-tx, yG - 0.2, tz0 - 0.5], [tx, yT - 0.25, tz1], 0, [0.1, 0.1, 0.3, 3.05]);
  box(B.stone, [-tx - 0.15, yT - 0.25, tz0 - 0.5], [tx + 0.15, yT, tz1 + 0.15], 0.03, [0, 0.5, 0, 5.08]);
  moulding(B.marble, bandProfile(0.4, 0.18), orient([[-tx, tz0], [tx, tz0], [tx, tz1], [-tx, tz1]]), yT - 0.9, { closed: true });
  // 平台正面：拱形喷泉龛（三龛），雕饰与雕像台
  B.push(); B.translate(0, yG, tz1);
  wallWithHoles(B, -tx, tx, 0, yT - 0.9, 0.2, [{ x0: -1.3, x1: 1.3, y0: 0.6, y1: 2.6, top: 'arch', kind: 'niche', depth: 1.2 }, { x0: -4.6, x1: -3.0, y0: 0.9, y1: 2.4, top: 'arch', kind: 'niche', depth: 0.6 }, { x0: 3.0, x1: 4.6, y0: 0.9, y1: 2.4, top: 'arch', kind: 'niche', depth: 0.6 }]);
  for (const cx of [-2.1, 2.1, -5.4, 5.4]) {
    const mb = B.carved;
    mb.push(); mb.translate(cx, 1.0, 0.02); cartouche(mb, 0.95, 1.9, { detail: d * 0.7 }); mb.pop();
  }
  { const mb = B.carved; mb.push(); mb.translate(0, 3.0, 0.05); shell(mb, 1.25, { depth: 0.4, detail: d }); mb.pop(); }
  B.pop();
  // 平台栏杆（前 + 两侧回转）
  // (r4) 两侧中段让出弧形台阶的阶口（z 2.9–5.9），前沿与两侧前端回转
  balustrade(B, [[-tx + 0.2, 6.0], [-tx + 0.2, tz1 - 0.2], [tx - 0.2, tz1 - 0.2], [tx - 0.2, 6.0]], yT, 1.05, { postEvery: 2.2, finial: 'urn', finialH: 1.2, solid: true, detail: d });
  for (const s of [-1, 1]) balustrade(B, [[s * (tx - 0.2), 0.35], [s * (tx - 0.2), 2.8]], yT, 1.05, { postEvery: 2.4, finial: 'urn', finialH: 1.2, solid: true, detail: d });
  // (r4) 弧形对称双跑台阶（ref6）：两跑自平台两侧（x = ±tx，z 2.9–5.9）向外出阶，沿四分之一圆弧一面下行
  // 一面向南（镜头）转出，阶脚落在楼前场院、正对海棠池。弧心 (±tx, zc)，内外半径 rI / rO；
  // 踏步 = 扇形踏面 + 径向踢面，内外两侧是实心阶墙（墙顶随踏步阶梯状），外沿宝瓶栏杆、内沿实心栏板。
  // (r5) 阶脚外展更强（ref6 两跑下段像喇叭口一样张开）：踏面内外半径随下行渐变——上段 rI..rO 3 m 宽，
  // 末 45% 内缘收 1.0 m、外缘放 3.0 m，阶脚宽约 7 m；最后三级是向前外凸的钟形踏步（层层放大的半椭圆台）。
  // 阶身内壁（朝庭院）开两孔拱洞（深色洞内 + 券脸 + 拱心石），读作 ref6 台阶下的拱券。
  const zc = 11.9, rI = 6.0, rO = 9.0, Th = Math.PI / 2;
  const nSt = Math.round((yT - yG) / 0.16), hSt = (yT - yG) / nSt;
  const nBell = 3, nArc = nSt - nBell; // 弧段踏步数 + 阶脚钟形踏步数
  const arcP = (s, th, r) => [s * (tx + r * Math.sin(th)), zc - r * Math.cos(th)];
  const thAt = (x, z) => Math.atan2(Math.abs(x) - tx, zc - z);
  const fl = (th) => { const u = Math.min(1, Math.max(0, (th / Th - 0.55) / 0.45)); return u * u * (3 - 2 * u); };
  const rIn = (th) => rI - 1.0 * fl(th), rOut = (th) => rO + 3.0 * fl(th);
  const yArcBot = yT - (nArc - 1) * hSt; // 弧段最后一级踏面高
  const yStair = (x, z) => yT + (yArcBot - yT) * Math.min(1, Math.max(0, thAt(x, z) / Th));
  // 拱洞（每侧两孔）：[中心角, 半宽 m, 起拱高 m]
  // r6 补：第二孔 0.92 → 0.72 rad、起拱 1.0 → 1.15 m。原位置在镜头 6 视线上正好落在阶脚内侧瓶墩（x ≈ tx + 4.9，近 3.9 m）
  // 的正后方，被瓶墩和瓶饰遮去一半（round5 缺口 5）；0.72 处洞口投影整体落在瓶墩内侧，券脸与第一孔仍留约 8 cm 间隙，
  // 洞顶 + 拱心石（≈ 2.4 m）仍低于该处踏面下沿（≈ 3.1 m）
  const arches = [[0.40, 0.85, 1.55], [0.72, 0.75, 1.15]];
  const archTop = (th, r) => { // 返回该角度处洞口顶高（无洞 → null）
    for (const [c, hw, ys] of arches) {
      const u = (th - c) * r / hw; // 弧长 / 半宽
      if (Math.abs(u) < 1) return yG + ys + hw * Math.sqrt(1 - u * u);
    }
    return null;
  };
  for (const s of [-1, 1]) {
    const st = B.stone, mw = B.marble, dk = B.m('dark');
    // 弧段：每级踏面细分成若干小扇段（拱洞处内壁需要较细的轮廓）
    for (let i = 0; i < nArc; i++) {
      const t0 = (i / nArc) * Th, t1 = ((i + 1) / nArc) * Th;
      const yt = yT - i * hSt;
      const q = [arcP(s, t0, rIn(t0)), arcP(s, t0, rOut(t0)), arcP(s, t1 + 0.003, rOut(t1)), arcP(s, t1 + 0.003, rIn(t1))];
      flatPoly(st, orient(q), yt, [0.05, 0.5, 0, 5.06]);
      const [a0, a1, a2, a3] = q;
      const yb = yt - hSt - 0.02;
      st.quadP([a3[0], yb, a3[1]], [a2[0], yb, a2[1]], [a2[0], yt, a2[1]], [a3[0], yt, a3[1]], [0.1, 0.35, 0.2, 0]);
      st.quadP([a2[0], yb, a2[1]], [a3[0], yb, a3[1]], [a3[0], yt, a3[1]], [a2[0], yt, a2[1]], [0.1, 0.35, 0.2, 0]);
      // 外壁（双面，自地面到踏面）
      for (const [u, v] of [[a2, a1]]) {
        mw.quadP([u[0], yG, u[1]], [v[0], yG, v[1]], [v[0], yt, v[1]], [u[0], yt, u[1]], [0.15, 0.2, 0.3, 3.04]);
        mw.quadP([v[0], yG, v[1]], [u[0], yG, u[1]], [u[0], yt, u[1]], [v[0], yt, v[1]], [0.15, 0.2, 0.3, 3.04]);
      }
      // 内壁：按 3 个子段，拱洞处只砌到洞顶以上
      const nsub = 3;
      for (let j = 0; j < nsub; j++) {
        const ta = t0 + (t1 - t0) * (j / nsub), tb = t0 + (t1 + 0.003 - t0) * ((j + 1) / nsub);
        const ra = rIn(ta), rb = rIn(tb);
        const u = arcP(s, ta, ra), v = arcP(s, tb, rb);
        const ha = archTop(ta, ra), hb = archTop(tb, rb);
        const ya = ha != null ? Math.min(ha, yt) : yG, ybb = hb != null ? Math.min(hb, yt) : yG;
        mw.quadP([u[0], ya, u[1]], [v[0], ybb, v[1]], [v[0], yt, v[1]], [u[0], yt, u[1]], [0.15, 0.2, 0.3, 3.04]);
        mw.quadP([v[0], ybb, v[1]], [u[0], ya, u[1]], [u[0], yt, u[1]], [v[0], yt, v[1]], [0.15, 0.2, 0.3, 3.04]);
      }
    }
    // 拱洞：券底（拱腹）+ 两侧洞壁 + 深色洞内 + 券脸线脚与拱心石
    for (const [c, hw, ys] of arches) {
      const r0 = rIn(c), dep = 1.7, n = 12;
      const ph = (k) => c + ((k / n) * 2 - 1) * hw / r0; // 洞口沿弧的角度
      for (let k = 0; k < n; k++) {
        const pa = ph(k), pb = ph(k + 1);
        const ua = (k / n) * 2 - 1, ub = ((k + 1) / n) * 2 - 1;
        const ya = yG + ys + hw * Math.sqrt(Math.max(0, 1 - ua * ua)), yb2 = yG + ys + hw * Math.sqrt(Math.max(0, 1 - ub * ub));
        const A0 = arcP(s, pa, rIn(pa)), B0 = arcP(s, pb, rIn(pb)), A1 = arcP(s, pa, rIn(pa) + dep), B1 = arcP(s, pb, rIn(pb) + dep);
        mw.quadP([A0[0], ya, A0[1]], [B0[0], yb2, B0[1]], [B1[0], yb2, B1[1]], [A1[0], ya, A1[1]], [0.45, 0.2, 0.2, 0]);
        mw.quadP([B0[0], yb2, B0[1]], [A0[0], ya, A0[1]], [A1[0], ya, A1[1]], [B1[0], yb2, B1[1]], [0.45, 0.2, 0.2, 0]);
        dk.quadP([A1[0], yG, A1[1]], [B1[0], yG, B1[1]], [B1[0], yb2, B1[1]], [A1[0], ya, A1[1]]);
        dk.quadP([B1[0], yG, B1[1]], [A1[0], yG, A1[1]], [A1[0], ya, A1[1]], [B1[0], yb2, B1[1]]);
      }
      for (const pe of [ph(0), ph(n)]) {
        const A0 = arcP(s, pe, rIn(pe)), A1 = arcP(s, pe, rIn(pe) + dep), y1 = yG + ys;
        mw.quadP([A0[0], yG, A0[1]], [A1[0], yG, A1[1]], [A1[0], y1, A1[1]], [A0[0], y1, A0[1]], [0.45, 0.2, 0.2, 0]);
        mw.quadP([A1[0], yG, A1[1]], [A0[0], yG, A0[1]], [A0[0], y1, A0[1]], [A1[0], y1, A1[1]], [0.45, 0.2, 0.2, 0]);
      }
      // 券脸：沿洞口外缘一圈凸起的线脚（管状）+ 拱心石
      const cv = B.carved;
      tube(cv, (t, out) => {
        const uu = t * 2 - 1, pp = c + uu * (hw + 0.12) / r0, rr = rIn(pp) - 0.06;
        const [x, z] = arcP(s, pp, rr);
        out[0] = x; out[1] = yG + ys + (hw + 0.12) * Math.sqrt(Math.max(0, 1 - uu * uu)); out[2] = z;
      }, 0.09, d > 0.5 ? 16 : 8, 5, { aux: [0.25, 0.4, 0.2, 0] });
      const [kx, kz] = arcP(s, c, rIn(c) - 0.05), ang = Math.atan2(-s * Math.sin(c), Math.cos(c));
      cv.push(); cv.translate(kx, yG + ys + hw + 0.05, kz); cv.rotateY(ang);
      box(cv, [-0.17, 0, -0.18], [0.17, 0.42, 0.06], 0.02, [0.2, 0.4, 0.2, 0]);
      cv.pop();
    }
    // 阶脚钟形踏步：自弧段末端向前（+Z）外凸、逐级放大的半椭圆台（实心台身 + 台面）
    {
      const ri = rIn(Th), ro = rOut(Th), cxF = s * (tx + (ri + ro) / 2), hwF = (ro - ri) / 2;
      for (let k = 0; k < nBell; k++) {
        const yt = yArcBot - (k + 1) * hSt, ax = hwF + 0.32 * (k + 1), az = 0.38 * (k + 1);
        const poly = [[cxF - ax, zc - 0.5]];
        for (let j = 0; j <= 14; j++) { const a = Math.PI * (j / 14); poly.push([cxF - Math.cos(a) * ax, zc + Math.sin(a) * az]); }
        poly.push([cxF + ax, zc - 0.5]);
        flatPoly(st, orient(poly), yt, [0.05, 0.5, 0, 5.06]);
        skirt(st, poly, yG - 0.05, yt, [0.1, 0.35, 0.2, 0]);
      }
    }
    const outer = [], inner = [];
    for (let k = 0; k <= 20; k++) { const th = (k / 20) * Th; outer.push(arcP(s, th, rOut(th) + 0.12)); inner.push(arcP(s, th, rIn(th) - 0.12)); }
    // 外沿：宝瓶栏杆（随踏步下行，栏头松果）；内沿：实心雕花栏板
    balustrade(B, outer, yStair, 1.0, { postEvery: 2.0, finial: 'urn', finialEvery: 2, finialH: 0.8, detail: d * 0.8 });
    balustrade(B, inner, yStair, 0.95, { postEvery: 2.2, solid: true, detail: d * 0.7 });
    // 阶脚两端的大花瓶墩（ref6：台阶起步处的瓶饰），立在钟形踏步两侧的地面上
    for (const r of [rIn(Th) - 0.1, rOut(Th) + 0.1]) {
      const [x, z] = arcP(s, Th, r);
      const zz = z + 0.35;
      box(mw, [x - 0.45, yG, zz - 0.45], [x + 0.45, yG + 1.25, zz + 0.45], 0.03, [0.2, 0.4, 0.3, 0]);
      const cv = B.carved; cv.push(); cv.translate(x, yG + 1.25, zz); finial(cv, 1.3, 'urn', { detail: d * 0.8 }); cv.pop();
    }
  }
  // 平台正面下的半圆承水池（ref6：龛前一排弧形喷水落入的浅池）
  {
    const half = [[-tx, tz1 + 0.05]];
    for (let i = 1; i < 20; i++) { const a = Math.PI * (i / 20); half.push([-Math.cos(a) * tx, tz1 + 0.05 + Math.sin(a) * 3.4]); }
    half.push([tx, tz1 + 0.05]);
    const lvF = poolBasin(B, half, yG, { rim: 0.55, curbW: 0.4 });
    pools.push({ name: '谐奇趣龛前池', outline: offsetPoly(orient(half), -0.4), level: lvF });
  }

  // ------------------------------------------------------------------ 海棠式水池
  // r3：海棠池放大（ref6：池宽约为两八角楼厅间距的 2/3）
  const poolC = [0, 23.5]; // r4：南移 2 m，给弧形台阶的阶脚留出场地
  const outline = haitangOutline(poolC[0], poolC[1], 19.5, 9.6, 140, 4, 0.14);
  const lvl = poolBasin(B, outline, yG, { rim: 0.65, curbW: 0.6 });
  pools.push({ name: '谐奇趣海棠池', outline: offsetPoly(orient(outline), -0.6), level: lvl });
  // (r2) 池壁外侧卷草浮雕带 + 池中八组叠石雕塑（ref6 池中的海兽叠石），石上贝壳承盘向池心喷水
  {
    const cv = B.carved;
    const n = outline.length;
    for (let i = 0; i < n; i += 3) {
      const [x0, z0] = outline[(i - 1 + n) % n], [x1, z1] = outline[(i + 1) % n], [x, z] = outline[i];
      let nx = z1 - z0, nz = -(x1 - x0); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      if (nx * (x - poolC[0]) + nz * (z - poolC[1]) < 0) { nx = -nx; nz = -nz; }
      cv.push(); cv.translate(x + nx * 0.15, yG + 0.1, z + nz * 0.15); cv.rotateY(Math.atan2(nx, nz));
      cScroll(cv, [-0.42, 0.36], [0.42, 0.16], 0.11, { kind: (i / 3) % 2 ? 'S' : 'C', side: (i / 6) % 2 < 1 ? 1 : -1, w: 0.1, t: 0.08 });
      cv.pop();
    }
    const rk = B.m('rock'); // r5：灰湖石
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const rx = poolC[0] + Math.sin(a) * 14.8, rz = poolC[1] - Math.cos(a) * 6.4;
      for (let j = 0; j < 3; j++) { rk.push(); rk.translate(rx + (j - 1) * 0.55, yG + 0.1, rz + (j % 2) * 0.4); rk.rotateY(k + j); rock(rk, 0.55 - j * 0.08, 0.5 + (j === 1 ? 0.35 : 0), 0.45, k * 3.1 + j, d); rk.pop(); }
      cv.push(); cv.translate(rx, yG + 1.15, rz); cv.rotateY(Math.atan2(poolC[0] - rx, poolC[1] - rz)); cv.rotateX(-0.5);
      shell(cv, 0.45, { depth: 0.2, ribs: 9, detail: d * 0.6 }); cv.pop();
      jets.push({ pos: [rx, yG + 1.3, rz], dir: [(poolC[0] - rx) * 0.06, 0.6, (poolC[1] - rz) * 0.06], height: 1.2, kind: 'arc', pool: '谐奇趣海棠池' });
    }
  }
  // 池中：中央高喷 + 两只大花瓶台（顶部叠层喷） + 一圈弧形喷 + 石雕（简化为石块）
  jets.push({ pos: [0, lvl + 0.3, poolC[1]], dir: [0, 1, 0], height: 9, kind: 'vertical', pool: '谐奇趣海棠池' });
  for (const s of [-1, 1]) {
    const vx = s * 8.5, vz = poolC[1] + 3.8;
    // 花瓶台座
    box(B.marble, [vx - 0.9, yG - 0.6, vz - 0.9], [vx + 0.9, yG + 1.4, vz + 0.9], 0.04, [0.2, 0.3, 0.3, 0]);
    box(B.marble, [vx - 1.05, yG + 1.4, vz - 1.05], [vx + 1.05, yG + 1.65, vz + 1.05], 0.04, [0.1, 0.5, 0.3, 0]);
    const mb = B.carved; mb.push(); mb.translate(vx, yG + 1.65, vz); finial(mb, 3.0, 'urn', { detail: d }); mb.pop();
    jets.push({ pos: [vx, yG + 1.65 + 3.0, vz], dir: [0, 1, 0], height: 2.5, kind: 'tier', pool: '谐奇趣海棠池', rim: 0.57, lip: yG + 1.65 + 0.6 * 3.0 });
  }
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * 1.25;
    jets.push({ pos: [x, yG + 1.6, tz1 + 0.35], dir: [0, 0.5, 1], height: 1.4, kind: 'arc', pool: '谐奇趣龛前池' });
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const x = poolC[0] + Math.sin(a) * 13.5, z = poolC[1] - Math.cos(a) * 6.3;
    jets.push({ pos: [x, lvl + 0.15, z], dir: [-Math.sin(a) * 0.4, 1, Math.cos(a) * 0.4], height: 1.6, kind: 'spray', pool: '谐奇趣海棠池' });
  }

  // ------------------------------------------------------------------ 弧形游廊 + 八角楼厅
  for (const s of [-1, 1]) {
    const cx = s * 17, cz = 23, rx = 14.5, rz = 20.5;
    const N = 8;
    for (let i = 0; i < N; i++) {
      const t0 = i / N, t1 = (i + 1) / N;
      const P = (t) => { const a = (t * Math.PI) / 2; return [cx + s * Math.sin(a) * rx, cz - Math.cos(a) * rz]; };
      const A = P(t0), Bp = P(t1);
      const L = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]);
      const mx = (A[0] + Bp[0]) / 2, mz = (A[1] + Bp[1]) / 2;
      // 立面朝向椭圆中心（庭院）
      const dx = Bp[0] - A[0], dz = Bp[1] - A[1];
      let nx = -dz / L, nz = dx / L;
      if ((cx - mx) * nx + (cz - mz) * nz < 0) { nx = -nx; nz = -nz; }
      const rot = Math.atan2(nx, nz);
      B.push(); B.translate(mx, yG, mz); B.rotateY(rot);
      facade(B, { x0: -L / 2 - 0.05, x1: L / 2 + 0.05, y0: 0, T: 4.2, bays: [L + 0.1], detail: d * 0.9, storeys: [
        { h: 6.0, order: 'ionic', pil: { w: 0.6, p: 0.2 }, win: { w: 1.7, h: 4.2, sill: 0.4, top: 'arch', kind: 'window', crown: i % 2 ? 'shell' : null }, ent: { H: 0.7, P: 0.45, full: true } },
      ] });
      // 屋面平台 + 栏杆
      box(B.stone, [-L / 2 - 0.05, 6.4, -4.2], [L / 2 + 0.05, 6.72, 0.2], 0, [0, 0, 0, 0]);
      balustrade(B, [[-L / 2, 0.15], [L / 2, 0.15]], 6.7, 0.95, { postEvery: L, finial: i % 2 ? 'urn' : 'pine', finialH: 0.85, detail: d * 0.7 });
      B.pop();
    }
    // 八角楼厅
    const px = s * 32.5, pz = 29;
    B.push(); B.translate(px, yG, pz);
    polyPavilion(B, {
      n: 8, r: 5.6, detail: d,
      base: { h: 0.55 },
      storeys: [
        { h: 7.2, order: 'corinthian', cols: 'pair', colD: 0.6, win: { w: 1.8, h: 3.4, sill: 1.4, top: 'rect', crown: 'cartouche' }, doorWin: { w: 2.3, h: 4.6, sill: 0.1, top: 'arch', kind: 'door', crown: 'shell' }, door: [0, 2, 4, 6], inlay: false, ent: { H: 1.1, P: 0.7 } },
        { h: 4.4, order: 'ionic', facePil: { w: 0.55, p: 0.15, panel: true }, win: { w: 1.5, h: 2.6, sill: 0.8, top: 'rect', crown: 'scroll' }, ent: { H: 0.75, P: 0.5 } },
      ],
      roof: { H: 5.6, prof: 'helmet', mat: 'roofS', trim: 'roofY', drum: 0.6, finial: 'urn', finialH: 2.2, over: 0.7 },
    });
    B.pop();
    // 小圆水池（楼厅前）
    const sc = [s * 25.5, 15.5];
    const ring = [];
    for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2; ring.push([sc[0] + Math.sin(a) * 2.6, sc[1] - Math.cos(a) * 2.6]); }
    const lv2 = poolBasin(B, ring, yG, { rim: 0.5, curbW: 0.4 });
    pools.push({ name: `谐奇趣小池${s < 0 ? '西' : '东'}`, outline: offsetPoly(orient(ring), -0.4), level: lv2 });
    { const mb = B.carved; mb.push(); mb.translate(sc[0], yG - 0.4, sc[1]); finial(mb, 1.8, 'ball', { detail: d * 0.7 }); mb.pop(); }
    jets.push({ pos: [sc[0], yG + 0.95, sc[1]], dir: [0, 1, 0], height: 2.2, kind: 'spray', pool: `谐奇趣小池${s < 0 ? '西' : '东'}` });
  }

  // ------------------------------------------------------------------ 前沿栏杆（临湖）与码头台阶
  balustrade(B, [[-44, 39.4], [-3.2, 39.4]], yG, 1.0, { postEvery: 2.8, finial: 'pine', finialEvery: 3, finialH: 0.8, solid: true, detail: d * 0.8 });
  balustrade(B, [[3.2, 39.4], [44, 39.4]], yG, 1.0, { postEvery: 2.8, finial: 'pine', finialEvery: 3, finialH: 0.8, solid: true, detail: d * 0.8 });
  // r3（ref6）：栏杆正中缺口外是一座伸入湖中的半圆形码头（两级半圆台，下级贴近水面）
  for (const [r, yt] of [[4.4, yG - 0.72], [3.5, yG - 0.36]]) {
    const hp = [[-r, 39.4]];
    for (let i = 1; i < 24; i++) { const a = Math.PI * (i / 24); hp.push([-Math.cos(a) * r, 39.4 + Math.sin(a) * r]); }
    hp.push([r, 39.4]);
    flatPoly(B.stone, orient(hp), yt, [0, 0.4, 0, 5.07]);
    skirt(B.stone, hp, yG - 1.6, yt, [0.15, 0.4, 0.3, 0]);
  }

  // ------------------------------------------------------------------ 修剪树
  let v = 0;
  for (const s of [-1, 1]) {
    for (const [x, z, h, k] of [[22.5, 8.0, 3.8, 'tcone'], [22.5, 34.5, 3.4, 'tcone'], [14, 36, 2.6, 'tiered'], [29.5, 24.5, 3.0, 'cone'], [36.5, 37, 3.6, 'tcone'], [30, 36.5, 2.8, 'tiered']]) {
      // 方形花盆台
      box(B.marble, [s * x - 0.55, yG, z - 0.55], [s * x + 0.55, yG + 0.55, z + 0.55], 0.03, [0.2, 0.4, 0.3, 0]);
      addTopiary(B, k, [s * x, yG + 0.5, z], h, { variant: v++, detail: d });
    }
  }
  return { B, jets, pools, bbox: { min: [-45, -1, -19], max: [45, 30, 41] } };
}
