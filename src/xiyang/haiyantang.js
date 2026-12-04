// 海晏堂（1759）西立面：十一开间两层主楼（中央科林斯双柱门 + 巴洛克山花女儿墙，琉璃庑殿顶，两端翼亭），
// 正门前双跑弧形台阶夹着十二生肖喷水池（池左右各六座兽首人身铜像的台座）、大贝壳喷泉、池前花瓶喷泉，
// 广场两角的雕花大台座。局部：原点 = 西立面中点地坪，+Z = 西（正面），+X = 南。
import * as THREE from 'three';
import { XB } from './build.js';
import { box, sweep, surface, lathe, ellipsoid, lerp, fbm3, tube } from './geom.js';
import { columnGeometry } from './orders.js';
import { facade, entablatureProfile, bandProfile, plinthProfile, balustrade, stairs, moulding, wallWithHoles } from './elements.js';
import { hipRoof } from './roof.js';
import { pavedSlab, poolBasin, flatPoly, offsetPoly, orient, skirt } from './site.js';
import { finial, shell, cScroll, cartouche, rosette, garland, raisedPanel, sg } from './ornament.js';
import { addTopiary, isNearClose } from './topiary.js';
import { weedsAlong } from './weeds.js';

export function buildHaiyantang(o = {}) {
  const d = o.detail ?? 1;
  const B = new XB('海晏堂', { detail: d, seed: 31 });
  const jets = [], pools = [], zodiac = [];
  const W = 50.6, Dp = 18, h1 = 5.6, h2 = 6.8;
  const ent = { H: 1.1, P: 0.65, full: true };
  // ------------------------------------------------------------------ 广场铺装
  pavedSlab(B.stone, [[-38, -Dp - 2], [38, -Dp - 2], [38, 46], [-38, 46]], 0, -1.2, 1.4);
  pavedSlab(B.stone, [[-24, -Dp - 76], [24, -Dp - 76], [24, -Dp - 2], [-24, -Dp - 2]], 0, -1.2, 1.1); // 东院铺装
  // ------------------------------------------------------------------ 主楼西立面
  const bays = Array(11).fill(4.6);
  const winU = { w: 1.9, h: 3.9, sill: 0.9, top: 'rect', crown: 'scroll', apron: true };
  const winU2 = { w: 1.9, h: 3.7, sill: 0.9, top: 'seg', crown: 'shell', apron: true };
  const bayWin = {};
  for (let i = 0; i < 11; i++) bayWin[i] = i === 5 ? { w: 2.6, h: 5.0, sill: 0.15, top: 'arch', kind: 'door', crown: null } : i % 2 ? winU2 : winU;
  facade(B, { x0: -W / 2, x1: W / 2, y0: 0, T: 1.0, bays, detail: d, storeys: [
    { h: h1, order: 'tuscan', pil: { w: 0.8, p: 0.2 }, win: { w: 1.7, h: 2.6, sill: 0.9, top: 'arch' }, skip: [4, 5, 6], inlay: false, ent: { H: 0.55, P: 0.35 } },
    { h: h2, order: 'corinthian', pil: { w: 0.85, p: 0.24, panel: true }, win: winU, bayWin, inlay: true, ent },
  ] });
  // 南北两山面（r2：中景质量——与正立面同样的柱式、窗套、五彩琉璃，二层中间开间出阳台）
  for (const sd of [-1, 1]) {
    B.push(); B.translate(sd * W / 2, 0, -Dp / 2); B.rotateY(sd * Math.PI / 2);
    facade(B, { x0: -Dp / 2, x1: Dp / 2, y0: 0, T: 1.0, bays: [4.5, 4.5, 4.5, 4.5], detail: d * 0.85, storeys: [
      { h: h1, order: 'tuscan', pil: { w: 0.8, p: 0.2 }, win: { w: 1.6, h: 2.6, sill: 0.9, top: 'arch' }, bayWin: { 1: { w: 2.0, h: 3.4, sill: 0.15, top: 'arch', kind: 'door' } }, ent: { H: 0.55, P: 0.35 } },
      { h: h2, order: 'corinthian', pil: { w: 0.85, p: 0.24, panel: true }, win: winU, bayWin: { 1: winU2, 2: winU2 }, inlay: true, ent },
    ] });
    // 二层阳台（山面中段）
    box(B.marble, [-4.6, h1 + 0.25, 0], [4.6, h1 + 0.55, 1.5], 0.03, [0.1, 0.4, 0.2, 0]);
    for (const xx of [-3.6, 0, 3.6]) { const m = B.carved; m.push(); m.translate(xx, h1 - 0.6, 0); cScroll(m, [0, 0.8], [0, -0.3], 0.25, { kind: 'C', side: 1, w: 0.2, t: 0.35 }); m.pop(); }
    balustrade(B, [[-4.5, 0.1], [-4.5, 1.35], [4.5, 1.35], [4.5, 0.1]], h1 + 0.55, 1.0, { postEvery: 2.2, finial: 'urn', finialH: 0.6, detail: d * 0.7 });
    B.pop();
  }
  // 东面（背立面，大部分被连廊挡住）
  B.push(); B.translate(0, 0, -Dp); B.rotateY(Math.PI);
  facade(B, { x0: -W / 2, x1: W / 2, y0: 0, T: 1.0, bays: Array(11).fill(W / 11), detail: d * 0.45, storeys: [
    { h: h1, order: 'tuscan', pil: { w: 0.8, p: 0.2 }, win: { w: 1.6, h: 2.6, sill: 1.0, top: 'arch' }, skip: [5], ent: { H: 0.55, P: 0.35 } },
    { h: h2, order: 'corinthian', pil: { w: 0.85, p: 0.24 }, win: { w: 1.8, h: 3.6, sill: 0.9, top: 'rect', crown: 'shell' }, ent },
  ] });
  B.pop();
  // 东侧蓄水楼（锡海）与连廊庭院
  buildXushuilou(B, { d, Dp, W, h1, h2, ent, jets, pools });
  const yEave = h1 + 0.55 + h2 + ent.H;
  // 中央门廊：两根独立科林斯柱 + 断山花
  {
    const colH = h2 - 0.1, D = 0.82;
    const { geometry } = columnGeometry({ order: 'corinthian', height: colH, diameter: D, detail: d });
    for (const s of [-1, 1]) {
      B.addInstance('hyt:col', geometry, new THREE.Matrix4().makeTranslation(s * 2.9, h1 + 0.55, 1.1), 'marble');
      box(B.marble, [s * 2.9 - 0.75, h1 + 0.35, 0.3], [s * 2.9 + 0.75, h1 + 0.55, 1.9], 0.03, [0.1, 0.4, 0.2, 0]);
    }
    // 门楣上的大卷草框 + 贝壳
    const mb = B.carved;
    mb.push(); mb.translate(0, h1 + 0.55 + 5.9, 0.1); cartouche(mb, 2.4, 1.6, { detail: d }); mb.pop();
    sweep(B.marble, entablatureProfile(ent.H, 0.7, { back: -1.5 }), [[-3.9, 0.4], [-3.9, 1.9], [3.9, 1.9], [3.9, 0.4]], h1 + 0.55 + h2, { closed: false, outward: -1, caps: true });
  }
  // 巴洛克女儿墙（中央 14 m，高 4.6 m）
  {
    const ya = yEave, Wa = 15, Ha = 4.6;
    B.push(); B.translate(0, ya, 0.2);
    facade(B, { x0: -Wa / 2, x1: Wa / 2, y0: 0, T: 0.9, bays: [3.2, 2.6, 3.4, 2.6, 3.2], detail: d, storeys: [
      { h: Ha, order: 'ionic', pil: { w: 0.6, p: 0.2, panel: true }, win: null, ent: { H: 0.5, P: 0.35 } },
    ] });
    const mb = B.carved;
    // 椭圆窗（两侧开间）+ 中央大贝壳卷草
    for (const s of [-1, 1]) { mb.push(); mb.translate(s * 5.9, Ha * 0.5, 0.05); cartouche(mb, 2.2, 1.9, { detail: d }); mb.pop(); }
    for (const s of [-1, 1]) { mb.push(); mb.translate(s * 3.0, Ha * 0.48, 0.05); raisedPanel(mb, -0.8, -1.3, 0.8, 1.3, { fp: 0.06, scrolls: true }); mb.pop(); }
    mb.push(); mb.translate(0, Ha * 0.15, 0.25); shell(mb, 1.9, { depth: 0.7, ribs: 15, detail: d }); mb.pop();
    // 顶部弧形山花（S 形涡卷对 + 中央花篮 + 两侧瓶饰）
    mb.push(); mb.translate(0, Ha + 0.5, 0.05);
    for (const s of [-1, 1]) {
      cScroll(mb, [s * 0.5, 2.3], [s * 4.2, 0.25], 0.55, { kind: 'S', side: s, w: 0.42, t: 0.42 });
      cScroll(mb, [s * 4.6, 1.0], [s * 7.4, 0.2], 0.35, { kind: 'C', side: -s, w: 0.3, t: 0.3 });
    }
    box(mb, [-0.9, 0, -0.2], [0.9, 2.3, 0.35], 0.04, [0.2, 0.4, 0.2, 0]);
    mb.translate(0, 2.3, 0.05); finial(mb, 2.0, 'urn', { detail: d });
    mb.pop();
    for (const x of [-7.3, -4.1, 4.1, 7.3]) { const m = B.carved; m.push(); m.translate(x, Ha + 0.5, 0); box(m, [-0.45, 0, -0.45], [0.45, 0.5, 0.45], 0.03, [0.1, 0.4, 0.2, 0]); m.translate(0, 0.5, 0); finial(m, Math.abs(x) > 5 ? 1.8 : 1.5, Math.abs(x) > 5 ? 'flame' : 'urn', { detail: d }); m.pop(); }
    // 女儿墙背面（屋顶上可见的实心体）
    box(B.marble, [-Wa / 2, 0, -2.5], [Wa / 2, Ha, -0.9], 0, [0.2, 0, 0.2, 0]);
    B.pop();
  }
  // 屋顶：中段长庑殿 + 两端翼亭（脊垂直于立面）
  // r2：屋面压低（ref8 的屋顶只是一条窄带）
  hipRoofAt(B, 0, -Dp / 2, 34.8, Dp + 0.4, 4.4, yEave, 'roofG', d);
  for (const s of [-1, 1]) hipRoofAt(B, s * 21.4, -Dp / 2, 8.4, Dp + 0.6, 5.2, yEave + 0.2, 'roofG', d);
  // 两端二层阳台
  for (const s of [-1, 1]) {
    const x0 = s * 21.4;
    box(B.marble, [x0 - 3.4, h1 + 0.25, 0], [x0 + 3.4, h1 + 0.55, 1.6], 0.03, [0.1, 0.4, 0.2, 0]);
    for (const xx of [-2.8, 0, 2.8]) { const m = B.carved; m.push(); m.translate(x0 + xx, h1 - 0.6, 0); cScroll(m, [0, 0.8], [0, -0.3], 0.25, { kind: 'C', side: 1, w: 0.2, t: 0.35 }); m.pop(); }
    balustrade(B, [[x0 - 3.3, 0.1], [x0 - 3.3, 1.45], [x0 + 3.3, 1.45], [x0 + 3.3, 0.1]], h1 + 0.55, 1.0, { postEvery: 2.2, finial: 'urn', finialH: 0.6, detail: d * 0.8 });
  }

  // ------------------------------------------------------------------ 双跑台阶 + 平台
  const yL = h1 + 0.55; // 二层地面
  const lz = 4.2;
  box(B.marble, [-4.6, 0, 0], [4.6, yL - 0.2, lz], 0, [0.1, 0.1, 0.3, 3.05]);
  box(B.stone, [-4.8, yL - 0.2, 0], [4.8, yL, lz + 0.2], 0.03, [0, 0.5, 0, 5.1]);
  // 上跑：沿 ±X 向外下行到中间平台（y = yM）
  const yM = 3.0, rise = 0.16, tread = 0.34;
  const lenU = Math.round((yL - yM) / rise) * tread;
  const xM0 = 4.6 + lenU; // 中间平台内缘
  for (const s of [-1, 1]) {
    B.push(); B.translate(s * xM0, yM, 2.1); B.rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2);
    stairs(B.stone, 3.6, 0, yL - yM, { rise, tread, cheeks: false });
    B.pop();
    // 上跑下的实体
    box(B.marble, [Math.min(s * 4.6, s * xM0), 0, 0.3], [Math.max(s * 4.6, s * xM0), yM, 3.9], 0, [0.1, 0, 0.3, 3.05]);
    // 中间平台
    const x1 = s * (xM0 + 5.0); // r3：中间平台加宽（下跑台阶 4.8 m 宽）
    box(B.marble, [Math.min(s * xM0, x1), 0, 0.3], [Math.max(s * xM0, x1), yM - 0.18, 8.0], 0, [0.1, 0, 0.3, 3.05]);
    box(B.stone, [Math.min(s * xM0, x1) - 0.1, yM - 0.18, 0.2], [Math.max(s * xM0, x1) + 0.1, yM, 8.1], 0.03, [0, 0.5, 0, 5.1]);
  }
  // 下跑（r3）：更宽（4.8 m）更长（20 级 × 0.42 m）的弧形大台阶——自中间平台西缘向西下行并向外弯出 60°，
  // 两跑的脚落在广场两侧（ref8：两翼环抱扇形水池，阶脚外展到画面 0.2/0.8）
  // r5：环抱更大（ref8 两跑下段的大弧把生肖池整个抱住）：弧角 60°→75°、弧半径 8.0→9.5 m（踏面随之 0.42→0.62 m），
  // 阶脚落到广场两侧更靠前处；两角大台座相应外移
  const riseL = 0.15;
  const xL = xM0 + 2.5, Th = (Math.PI * 5) / 12, Rl = 9.5, sw = 2.4;
  const arcXZ = (s, th, r) => [s * (xL + Rl - r * Math.cos(th)), 8.0 + r * Math.sin(th)];
  const thOf = (x, z) => Math.atan2(z - 8.0, xL + Rl - Math.abs(x));
  const yArc = (x, z) => (z < 8.0 ? yM : yM * (1 - Math.min(1, Math.max(0, thOf(x, z) / Th))));
  {
    const n = Math.round(yM / riseL), hS = yM / n;
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      const t0 = (i / n) * Th, t1 = ((i + 1) / n) * Th;
      const q = [arcXZ(s, t0, Rl - sw), arcXZ(s, t0, Rl + sw), arcXZ(s, t1 + 0.004, Rl + sw), arcXZ(s, t1 + 0.004, Rl - sw)];
      const yt = yM - i * hS;
      const mb = B.stone;
      flatPoly(mb, orient(q), yt, [0.05, 0.5, 0, 5.06]);
      const [a0, a1, a2, a3] = q;
      for (const [u, v] of [[a3, a2], [a1, a0]]) {
        mb.quadP([u[0], 0, u[1]], [v[0], 0, v[1]], [v[0], yt, v[1]], [u[0], yt, u[1]], [0.1, 0.35, 0.2, 0]);
        mb.quadP([v[0], 0, v[1]], [u[0], 0, u[1]], [u[0], yt, u[1]], [v[0], yt, v[1]], [0.1, 0.35, 0.2, 0]);
      }
      // r7 近景版（镜头 17）：踏步与上一级踢面交接的缝里长出稀疏小草（只在近景机位附近）
      if (o.close) {
        const yb = i + 1 < n ? yM - (i + 1) * hS : 0, th = t1 + 0.012;
        weedsAlong(B, arcXZ(s, th, Rl - sw + 0.15), arcXZ(s, th, Rl + sw - 0.15), yb, { step: 0.4, keep: 0.3, jit: 0.015, h: 0.12, seed: 170 + s * 50 + i, near: (x, z) => isNearClose(o.close, x, z, 16) });
      }
    }
  }
  // 台阶栏杆：上跑与弧形下跑都做成"跌水栏"——阶梯状实心栏墩，墩顶凿水槽，水自上而下一级级跌落入生肖池
  const yUpper = (x) => yM + (yL - yM) * Math.min(1, Math.max(0, (xM0 - Math.abs(x)) / lenU));
  const innerArc = (s) => { const r = []; for (let k = 0; k <= 12; k++) r.push(arcXZ(s, (k / 12) * Th, Rl + sw + 0.15)); return r; };
  for (const s of [-1, 1]) {
    const inner = innerArc(s), outer = [];
    for (let k = 0; k <= 12; k++) outer.push(arcXZ(s, (k / 12) * Th, Rl - sw - 0.15));
    cascadeRail(B, [[s * 4.6, 4.0], [s * xM0, 4.0]], yUpper, 1.1, jets, '海晏堂生肖池', d);
    balustrade(B, [[s * xM0, 4.0], [s * (xM0 - 0.2), 8.0 - 0.1]], yM, 1.1, { postEvery: 4, solid: true, detail: d });
    cascadeRail(B, [[s * (xM0 - 0.2), 8.0 - 0.1], ...inner], yArc, 1.1, jets, '海晏堂生肖池', d);
    balustrade(B, [[s * (xM0 + 4.9), 0.4], [s * (xM0 + 4.9), 8.0], ...outer.slice(1)], yArc, 1.1, { postEvery: 2.3, finial: 'urn', finialH: 0.9, solid: true, detail: d });
    // r5：阶脚两侧的涡卷栏头（ref8 栏杆末端的大卷草）：方墩 + 竖向 S 形大涡卷，卷头朝外
    for (const r of [Rl - sw - 0.15, Rl + sw + 0.15]) {
      const [fx, fz] = arcXZ(s, Th, r);
      const ang = Math.atan2(s * Math.sin(Th), Math.cos(Th)); // 阶脚处的下行方向
      box(B.marble, [fx - 0.45, 0, fz - 0.45], [fx + 0.45, 0.5, fz + 0.45], 0.03, [0.2, 0.4, 0.3, 0]);
      const cv = B.carved;
      cv.push(); cv.translate(fx, 0, fz); cv.rotateY(ang - Math.PI / 2);
      cScroll(cv, [-0.15, 1.75], [0.85, 0.45], 0.42, { kind: 'S', side: 1, w: 0.34, t: 0.36 });
      cv.pop();
    }
    for (let k = 0; k < 12; k++) {
      const [x0, z0] = outer[k], [x1, z1] = outer[k + 1];
      const y0 = yArc(x0, z0), y1 = yArc(x1, z1);
      B.marble.quadP([x0, 0, z0], [x1, 0, z1], [x1, y1, z1], [x0, y0, z0], [0.15, 0.2, 0.3, 3.04]);
      B.marble.quadP([x1, 0, z1], [x0, 0, z0], [x0, y0, z0], [x1, y1, z1], [0.15, 0.2, 0.3, 3.04]);
    }
  }
  balustrade(B, [[-4.6, 0.4], [-4.6, lz], [4.6, lz], [4.6, 0.4]], yL, 1.1, { postEvery: 3, finial: 'urn', finialH: 1.0, solid: true, detail: d });

  // ------------------------------------------------------------------ 十二生肖水池（r3：扇形）
  // ref8：池后窄（平台正面下的叠石与大贝壳）、向前张开；两侧斜边是阶梯形的生肖台座（每侧六座，自后向前
  // 逐级降低），前缘是外凸的卷草浪纹池沿，池前沿正中立花瓶喷泉。
  const pz0 = lz;
  const P0 = [5.2, lz + 0.3], P1 = [13.2, 16.2]; // 右侧（+X）台座斜边：后端 → 前端
  const zFront = (x) => P1[1] + 2.3 * Math.cos((Math.PI / 2) * Math.min(1, Math.abs(x) / P1[0])) ** 0.8;
  // 池后壁（平台正面）：大贝壳喷泉 + 双鱼
  {
    const mb = B.carved;
    mb.push(); mb.translate(0, 1.6, lz + 0.05); mb.rotateX(-0.25); shell(mb, 2.6, { depth: 1.1, ribs: 15, ang: Math.PI * 0.95, detail: d }); mb.pop();
    surface(mb, (u, v, out) => {
      const a = Math.PI * u, rr = 2.2 * Math.sin((v * Math.PI) / 2);
      out[0] = Math.cos(a) * rr; out[1] = 1.6 - 0.9 * Math.cos((v * Math.PI) / 2); out[2] = lz + Math.sin(a) * rr * 0.8;
    }, 20, 6, { aux: (u, v) => [0.2 + 0.4 * Math.abs(Math.sin(u * Math.PI * 12)), 0.2, 0.2, 0] });
    mb.push(); mb.translate(0, yL - 1.6, lz + 0.05); cartouche(mb, 1.8, 1.5, { detail: d }); mb.pop();
    mb.push(); mb.translate(0, yL - 2.9, lz + 0.05); rosette(mb, 0.5, { petals: 10, detail: d }); mb.pop();
    jets.push({ pos: [0, 4.2, lz + 0.7], dir: [0, 0.3, 1], height: 2.2, kind: 'arc', pool: '海晏堂生肖池' });
    // 贝壳下的叠石堆（ref8：横贯池后的一大片叠石）
    const rk = B.m('rock'); // r5：灰湖石（原青白石偏白）
    for (let i = 0; i < 17; i++) {
      const t = i / 16, x = (t - 0.5) * 10.5 * (0.8 + 0.2 * Math.sin(i * 2.1)), zz = lz + 1.0 + (i % 3) * 0.75 + Math.abs(t - 0.5) * 1.2;
      rk.push(); rk.translate(x, 0.25, zz); rk.rotateY(i * 1.3);
      rock(rk, 0.75 + (i % 2) * 0.35, 0.55 + (1 - Math.abs(t - 0.5) * 2) * 0.6 + (i % 3) * 0.15, 0.65, i * 1.7, d); rk.pop();
    }
  }
  // 池体轮廓：后沿 → 右斜边 → 前缘卷草曲线 → 左斜边
  const outline = [[-P0[0], P0[1]], [P0[0], P0[1]], [P1[0], P1[1]]];
  for (let i = 1; i < 28; i++) {
    const t = i / 28, x = lerp(P1[0], -P1[0], t);
    outline.push([x, zFront(x) + 0.45 * Math.sin(Math.PI * t * 6) * Math.sin(Math.PI * t)]);
  }
  outline.push([-P1[0], P1[1]]);
  const lvl = poolBasin(B, outline, 0, { rim: 0.55, curbW: 0.5 });
  // 池前沿卷草浮雕（外侧）
  {
    const cv = B.carved;
    const front = outline.slice(2);
    for (let i = 1; i < front.length - 1; i++) {
      const [x0, z0] = front[i - 1], [x1, z1] = front[i + 1], [x, z] = front[i];
      let nx = z1 - z0, nz = -(x1 - x0); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      if (nx * x + nz * (z - 10) < 0) { nx = -nx; nz = -nz; }
      const ang = Math.atan2(nx, nz), seg = Math.hypot(x1 - x0, z1 - z0) * 0.5;
      cv.push(); cv.translate(x + nx * 0.13, 0.08, z + nz * 0.13); cv.rotateY(ang);
      cScroll(cv, [-seg * 0.45, 0.32], [seg * 0.45, 0.14], 0.11, { kind: i % 2 ? 'S' : 'C', side: i % 4 < 2 ? 1 : -1, w: 0.1, t: 0.08 });
      cv.pop();
      if (i % 4 === 2) {
        cv.push(); cv.translate(x - nx * 0.2, 0.55, z - nz * 0.2); cv.rotateY(ang);
        cScroll(cv, [-0.35, 0.05], [0.35, 0.05], 0.16, { kind: 'S', side: 1, w: 0.13, t: 0.2 });
        cv.pop();
      }
    }
  }
  pools.push({ name: '海晏堂生肖池', outline: offsetPoly(orient(outline), -0.5), level: lvl });
  // 生肖台：沿两条斜边，每侧六级阶梯形台座（后高前低），台座外侧一直填到台阶内栏下
  for (const s of [-1, 1]) {
    const inner = innerArc(s);
    // 斜边上某 z 处的外侧界：z < 8 时为中间平台内缘，之后为弧形下跑内沿（向里收 0.25 m）
    const xOut = (z) => {
      if (z <= 8) return xM0 - 0.25;
      for (let k = 0; k < inner.length - 1; k++) {
        const [xa, za] = inner[k], [xb, zb] = inner[k + 1];
        if (z >= za && z <= zb) return Math.abs(lerp(xa, xb, (z - za) / (zb - za || 1))) - 0.25;
      }
      return Math.abs(inner[inner.length - 1][0]) - 0.25;
    };
    const dx = P1[0] - P0[0], dz = P1[1] - P0[1], dl = Math.hypot(dx, dz);
    const nx = -s * dz / dl, nz = dx / dl; // 斜边内法线（朝池心、略朝前）
    const facing = ((Math.atan2(nx, -nz) * 180) / Math.PI + 360) % 360;
    for (let i = 0; i < 6; i++) {
      const t0 = i / 6, t1 = (i + 1) / 6;
      const A = [s * lerp(P0[0], P1[0], t0), lerp(P0[1], P1[1], t0)], Bq = [s * lerp(P0[0], P1[0], t1), lerp(P0[1], P1[1], t1)];
      const hTop = lerp(2.55, 1.35, i / 5);
      const poly = orient([A, Bq, [s * Math.max(Math.abs(Bq[0]) + 0.6, xOut(Bq[1])), Bq[1]], [s * Math.max(Math.abs(A[0]) + 0.6, xOut(A[1])), A[1]]]);
      // 台身 + 压顶（压顶向池内挑出 0.12 m）
      flatPoly(B.marble, poly, hTop - 0.16, [0.1, 0.3, 0.2, 0]);
      skirt(B.marble, poly, 0, hTop - 0.16, [0.15, 0.25, 0.3, 3.04]);
      const cap = orient(offsetPoly(poly, 0.12));
      flatPoly(B.stone, cap, hTop, [0, 0.5, 0, 0]);
      skirt(B.stone, cap, hTop - 0.16, hTop, [0.1, 0.5, 0.2, 0]);
      // 正面（朝池）凸起镶板
      const mx = (A[0] + Bq[0]) / 2, mz = (A[1] + Bq[1]) / 2, segL = Math.hypot(Bq[0] - A[0], Bq[1] - A[1]);
      const cv = B.carved;
      cv.push(); cv.translate(mx, 0, mz); cv.rotateY(Math.atan2(nx, nz));
      raisedPanel(cv, -segL / 2 + 0.25, 0.75, segL / 2 - 0.25, hTop - 0.4, { fp: 0.05, rosette: true, detail: 0.5 });
      cv.pop();
      // 台座（须弥座）+ 生肖：坐在台面靠池一侧
      const zc = [mx + nx * -0.85 * 1, mz + nz * -0.85];
      const px2 = mx - nx * 0.85, pz2 = mz - nz * 0.85;
      void zc;
      B.push(); B.translate(px2, hTop, pz2); B.rotateY(Math.atan2(nx, nz));
      if (o.close?.cams?.some(([cx, cz]) => Math.hypot(cx - px2, cz - pz2) < 14)) {
        // r7 近景（镜头 17）：西式台座——勒脚线脚、束腰四面凸框镶板与小团花、檐口线脚，顶面高度不变（0.56 m）
        const path = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
        sweep(B.marble, plinthProfile(0.15, 0.12), path, 0, { closed: true, streak: 0.2 });
        box(B.marble, [-0.5, 0.15, -0.5], [0.5, 0.42, 0.5], 0.006, [0.2, 0.2, 0.3, 0]);
        for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          B.push(); B.rotateY(r); B.translate(0, 0, 0.5);
          raisedPanel(B.carved, -0.4, 0.19, 0.4, 0.39, { fp: 0.016, fw: 0.025 });
          B.carved.push(); B.carved.translate(0, 0.29, 0.004); rosette(B.carved, 0.05, { petals: 8, detail: d }); B.carved.pop();
          B.pop();
        }
        sweep(B.marble, entablatureProfile(0.14, 0.1, { back: -0.5 }), path, 0.42, { closed: true, streak: 0.3 });
      } else {
        box(B.marble, [-0.62, 0, -0.62], [0.62, 0.14, 0.62], 0.03, [0.1, 0.4, 0.2, 0]);
        box(B.marble, [-0.5, 0.14, -0.5], [0.5, 0.42, 0.5], 0.02, [0.3, 0.2, 0.3, 0]);
        box(B.marble, [-0.6, 0.42, -0.6], [0.6, 0.56, 0.6], 0.03, [0.1, 0.5, 0.2, 0]);
      }
      B.pop();
      // 生肖序号：南侧（+X）子寅辰午申戌，北侧（-X）丑卯巳未酉亥；自池后向前排列
      const k = s > 0 ? i * 2 : i * 2 + 1;
      const zy = hTop + 0.56;
      zodiac.push({ pos: [+px2.toFixed(3), zy, +pz2.toFixed(3)], facing, size: 1.6, index: k });
      // 口中喷水：射向池心（ref8 时辰喷水），弧线落在池中
      jets.push({ pos: [px2 + nx * 0.45, zy + 1.3, pz2 + nz * 0.45], dir: [nx * 0.85, 0.42, nz * 0.85], height: 1.0, kind: 'arc', pool: '海晏堂生肖池' });
    }
  }
  // 池前花瓶喷泉（前缘正中，压在池沿上）
  const pz1 = zFront(0) - 0.6;
  {
    const z = pz1, mb = B.carved;
    mb.push(); mb.translate(0, 0, z);
    lathe(mb, [[1.1, 0, 0.3, 0, true], [1.1, 0.5], [0.6, 0.7], [0.45, 1.2], [0.9, 1.6], [1.7, 1.85, 0, 0.4], [1.75, 2.0, 0, 0.5, true], [1.5, 2.0, 0.3, 0, true], [1.2, 1.85, 0.5, 0, true], [0.0001, 1.85]].map(([r, y, c, e, s]) => [r, y, c ?? 0, e ?? 0, s]), sg(d, 16, 32), {});
    mb.pop();
    jets.push({ pos: [0, 2.2, z], dir: [0, 1, 0], height: 3.8, kind: 'tier', pool: '海晏堂生肖池', rim: 1.72, lip: 2.0 });
  }
  // 两侧海兽喷口（池前缘）
  for (const s of [-1, 1]) jets.push({ pos: [s * 5.5, 0.75, zFront(s * 5.5) - 0.4], dir: [-s * 0.25, 0.6, -0.8], height: 1.5, kind: 'arc', pool: '海晏堂生肖池' });
  const trees = [], rocks = [];
  // ------------------------------------------------------------------ 广场两角的雕花大台座
  for (const s of [-1, 1]) {
    const x = s * 20.5, z = 26; // r3：随外展的下跑台阶外移；r5：台阶环抱加大、机位后退后前移到广场前角（21.5, 22.5 → 20.5, 26），镜头 8 前景两角入画（ref8）
    B.push(); B.translate(x, 0, z);
    box(B.marble, [-2.6, 0, -2.6], [2.6, 0.6, 2.6], 0.04, [0.2, 0.3, 0.2, 0]);
    box(B.marble, [-2.1, 0.6, -2.1], [2.1, 3.6, 2.1], 0.02, [0.1, 0.2, 0.4, 3.05]);
    sweep(B.marble, entablatureProfile(0.7, 0.35, { back: -2.1 }), [[-2.1, -2.1], [2.1, -2.1], [2.1, 2.1], [-2.1, 2.1]], 3.6, { closed: true });
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      B.push(); B.rotateY(r); B.translate(0, 0, 2.1);
      const mb = B.carved; cartoucheAt(mb, 0, 2.1, 1.9, 2.2, d); B.pop();
    }
    // r3：上部方座（四面卷草垂花）
    box(B.marble, [-1.55, 4.3, -1.55], [1.55, 5.6, 1.55], 0.03, [0.1, 0.3, 0.3, 0]);
    box(B.carved, [-1.75, 5.6, -1.75], [1.75, 5.85, 1.75], 0.04, [0.1, 0.5, 0.2, 0]);
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const m = B.carved; m.push(); m.rotateY(r); m.translate(0, 0, 1.55);
      garland(m, [-1.1, 5.4], [1.1, 5.4], 0.35, 0.12, { drop: 0.9 });
      for (const sx of [-1, 1]) cScroll(m, [sx * 1.25, 5.5], [sx * 1.25, 4.45], 0.18, { kind: 'C', side: sx, w: 0.16, t: 0.14 });
      m.pop();
    }
    // (r4) 顶上的雕花大瓶（ref8 广场两角：高瓶、两侧涡卷瓶耳、盖顶火焰）。
    // r6 补：原来是"暗色瓶芯 + 8 根离开瓶身的 S 形卷草肋"，镜头 8 机位后退后瓶子变大，白肋配黑芯读成鸟笼
    // （round5 缺口 4）。改为实心汉白玉巴洛克瓶：瓶足、下腹一圈凸瓣（gadroon，直接做在瓶面起伏里，没有离面的肋，
    // 也没有横竖交叉的线，不会读成网兜）、腰线、光素上腹、肩线、收颈、瓶口；两侧大涡卷瓶耳；瓶脚叶饰；盖顶与火焰瓶饰。
    {
      const yb = 5.85, yt = 8.55;
      // 瓶身轮廓 [r, y]（自下而上）
      const prof = [[0.66, yb], [0.56, yb + 0.14], [0.62, yb + 0.26], [0.84, yb + 0.62], [0.95, yb + 1.0], [0.93, yb + 1.35], [0.84, yb + 1.75], [0.62, yb + 2.12], [0.48, yb + 2.38], [0.56, yt - 0.06], [0.58, yt]];
      const rB = (y) => {
        for (let i = 0; i < prof.length - 1; i++) {
          const [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
          if (y <= y1 || i === prof.length - 2) { const t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0))); return r0 + (r1 - r0) * t * t * (3 - 2 * t); }
        }
        return prof[prof.length - 1][0];
      };
      const yG0 = yb + 0.26, yG1 = yb + 1.0, nLobe = 12; // 凸瓣带：瓶足之上到最大腹径
      const segU = sg(d, 24, 48), segV = sg(d, 14, 24); // 12 瓣 × 4 段；三角形与原透雕瓶相当
      surface(B.marble, (u, v, out) => {
        const a = u * Math.PI * 2, y = yb + v * (yt - yb);
        let r = rB(y);
        if (y > yG0 && y < yG1) {
          const w = (y - yG0) / (yG1 - yG0);
          const lobe = Math.abs(Math.cos(a * nLobe / 2));               // 瓣间凹槽
          const env = Math.sin(Math.PI * Math.min(1, w * 1.08)) ** 0.6;   // 瓣头圆收
          r *= 1 - 0.07 * (1 - lobe ** 0.5) * env;
        }
        out[0] = Math.sin(a) * r; out[1] = y; out[2] = Math.cos(a) * r;
      }, segU, segV, { closedU: true, aux: (u, v) => { const y = yb + v * (yt - yb); const g = y > yG0 && y < yG1 ? 0.35 * (1 - Math.abs(Math.cos(u * Math.PI * nLobe))) : 0.08; return [g, 0.2, 0.25, 0]; } });
      lathe(B.marble, [[0.0001, yb, 0.3, 0, true], [prof[0][0], yb, 0.3, 0, true]], sg(d, 12, 24), {}); // 瓶底封口
      const cv = B.carved;
      // 腰线、肩线：环形凸线脚（不波动，与瓶身同心）
      for (const [yy, rr] of [[yG1 + 0.02, 0.05], [yb + 1.76, 0.045], [yb + 2.36, 0.04]]) { const r0 = rB(yy) + rr * 0.4; tube(cv, (t, out) => { const a = t * Math.PI * 2; out[0] = Math.sin(a) * r0; out[1] = yy; out[2] = Math.cos(a) * r0; }, rr, sg(d, 24, 48), 5, { aux: [0.25, 0.45, 0.2, 0] }); }
      // 瓶脚叶饰（落在方座顶面上，贴着瓶足）
      for (let k = 0; k < 8; k++) {
        cv.push(); cv.rotateY((k / 8) * Math.PI * 2 + Math.PI / 8);
        cScroll(cv, [0.62, yb + 0.02], [1.02, yb + 0.36], 0.11, { kind: 'C', side: -1, w: 0.11, t: 0.09 });
        cv.pop();
      }
      // 两侧瓶耳：自颈肩外翻、下卷到上腹的大 C 涡卷（局部 ±X，在镜头 8 里是左右两侧的剪影）
      for (const sx of [-1, 1]) {
        cv.push(); if (sx < 0) cv.rotateY(Math.PI);
        cScroll(cv, [rB(yb + 2.25) - 0.04, yb + 2.25], [rB(yb + 1.45) + 0.02, yb + 1.45], 0.26, { kind: 'C', side: 1, w: 0.15, t: 0.13 });
        cv.pop();
      }
      // 盖：比瓶口略宽的厚盖（原 1.1 m 宽檐盖像帽子），盖顶火焰瓶饰
      lathe(cv, [[0.3, yt - 0.04, 0.2, 0, true], [0.74, yt + 0.02, 0.1, 0.4], [0.76, yt + 0.14, 0.1, 0.5, true], [0.62, yt + 0.22, 0.1, 0.3], [0.38, yt + 0.4, 0.1, 0.3], [0.0001, yt + 0.46]], sg(d, 12, 24), {});
      cv.push(); cv.translate(0, yt + 0.42, 0); finial(cv, 1.5, 'flame', { detail: d }); cv.pop();
    }
    B.pop();
    // 台座脚下的湖石与花丛（ref8：台座四周叠石、牡丹）
    rocks.push({ pos: [x - s * 3.2, 0, z - 2.2], size: 1.6, kind: 'group' }, { pos: [x + s * 2.6, 0, z + 3.0], size: 1.2, kind: 'lump' });
    trees.push({ pos: [x - s * 3.6, 0, z + 1.8], species: 'shrub', size: 1.1 }, { pos: [x + s * 3.3, 0, z - 2.5], species: 'shrub', size: 1.0 });
  }
  // 楼前的造型树（台阶两侧）
  let v = 0;
  // r4：广场两侧加密（ref8 台阶脚与台座之间成组的修剪树盆）：原 2 盆 + 阶脚前 2 盆 + 台座外侧 1 盆
  for (const s of [-1, 1]) for (const [x, z, h] of [[23.8, 10.5, 3.0], [27, 16.5, 2.6], [16.0, 22.0, 2.4], [13.2, 25.0, 2.2], [25.5, 28.5, 2.8]]) {
    box(B.marble, [s * x - 0.6, 0, z - 0.6], [s * x + 0.6, 0.6, z + 0.6], 0.03, [0.2, 0.4, 0.3, 0]);
    addTopiary(B, v % 2 ? 'tiered' : 'tcone', [s * x, 0.55, z], h, { variant: v++, detail: d });
  }
  // 楼前两侧的孤植大树（ref8 台阶两侧的树），由 vegetation 按挂点种植
  for (const s of [-1, 1]) { trees.push({ pos: [s * 22.5, 0, 4.0], species: 'huai', size: 10.5 }, { pos: [s * 29.5, 0, 9], species: 'pine', size: 9 }); }
  return { B, jets, pools, zodiac, trees, rocks, bbox: { min: [-38, -1, -Dp - 76], max: [38, yEave + 8, 46] } };
}

/** 不规则石块（叠石）：带噪声位移的椭球 */
export function rock(mb, rx, ry, rz, seed, d = 1) {
  surface(mb, (u, v, out) => {
    const a = u * Math.PI * 2, p = v * Math.PI;
    let x = Math.sin(p) * Math.sin(a), y = -Math.cos(p), z = Math.sin(p) * Math.cos(a);
    const n = fbm3(x * 1.6 + seed, y * 1.6, z * 1.6 - seed, 4);
    // r6 补：太湖石化——脊状噪声起棱、竖向拉长的水蚀沟、顶部不规则拱起成峰（原来是光滑椭球，镜头 9 鹿下读成一堆土豆）。
    // 网格分段不变（三角形不升），只改位移
    const rdg = 1 - Math.abs(2 * fbm3(x * 2.6 - seed, y * 2.6 + seed * 0.7, z * 2.6, 3) - 1);   // 0..1，脊线处 1
    const grv = fbm3(x * 3.2 + seed * 1.3, y * 0.9, z * 3.2, 2);                                // 竖向沟槽
    const k = 0.66 + 0.6 * n + 0.22 * (rdg - 0.5) - 0.16 * Math.max(0, 0.55 - grv);
    // 平切面：把高频噪声量化出棱角
    const f = 1 + 0.14 * Math.round((n - 0.5) * 4) / 2;
    const lift = y > 0 ? 1 + 0.35 * (fbm3(x * 1.1 + seed * 2.1, 0.3, z * 1.1, 2) - 0.45) : 1;   // 顶部高低错落
    out[0] = x * rx * k * f; out[1] = Math.max(y * ry * k * lift, -ry * 0.55); out[2] = z * rz * k * f;
  }, sg(d, 10, 20), sg(d, 7, 14), { closedU: true, aux: (u, v) => [0.3 + 0.3 * Math.sin(u * 40) ** 2, 0.3, 0.1, 0] });
}

function cartoucheAt(mb, x, y, w, h, d) { mb.push(); mb.translate(x, y, 0.02); cartouche(mb, w, h, { detail: d * 0.8 }); mb.pop(); }

function hipRoofAt(B, x, z, W, D, H, y0, mat, d) {
  B.push(); B.translate(x, 0, z);
  hipRoof(B, W, D, H, { y0, over: 1.1, mat, trim: 'roofY', lift: 0.55, flare: 0.35, detail: d, finialH: 1.6, ridgeH: 0.8 });
  B.pop();
}

/**
 * 跌水栏（r2）：沿折线 path 每 ~1.5 m 一级的实心栏墩，墩顶凿浅水槽，每级下坡端出一个卷草水口，
 * 水从水口落入下一级的槽中（jet.hit 截在下一级槽心），最后一级落入 pool。yAt(x,z) = 栏墩所在地面高。
 */
function cascadeRail(B, path, yAt, H, jets, pool, d) {
  // 折线按弧长重采样
  const segL = [];
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) { const l = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]); segL.push(l); total += l; }
  const at = (u) => {
    let r = u * total;
    for (let i = 0; i < segL.length; i++) {
      if (r <= segL[i] || i === segL.length - 1) { const t = segL[i] > 0 ? Math.min(1, r / segL[i]) : 0; return [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t]; }
      r -= segL[i];
    }
    return path[path.length - 1];
  };
  const n = Math.max(2, Math.round(total / 1.5));
  const W = 0.62, cav = [0.55, 0.1, 0.4, 0];
  const steps = [];
  for (let k = 0; k < n; k++) {
    const a = at(k / n), b = at((k + 1) / n), m = at((k + 0.5) / n);
    const ya = yAt(a[0], a[1]), yb = yAt(b[0], b[1]);
    const y0 = Math.min(ya, yb), yTop = Math.max(ya, yb) * 0.5 + Math.min(ya, yb) * 0.5 + H;
    steps.push({ a, b, m, y0, yTop, down: yb < ya ? 1 : -1 });
  }
  for (let k = 0; k < n; k++) {
    const { a, b, yTop } = steps[k];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    const mb = B.marble, cv = B.carved;
    for (const m of [mb, cv, B.stone]) { m.push(); m.translate(a[0], 0, a[1]); m.rotateY(ang); }
    // 栏墩：墩身 + 两侧凸镶板 + 压顶（顶面中间留槽）
    box(mb, [0, 0, -W / 2], [L, yTop - 0.18, W / 2], 0.01, [0.15, 0.25, 0.4, 0]);
    for (const sd of [1, -1]) {
      cv.push(); cv.translate(L / 2, (yTop - 0.18) - 0.55, sd * W / 2); if (sd < 0) cv.rotateY(Math.PI);
      raisedPanel(cv, -L / 2 + 0.12, -0.38, L / 2 - 0.12, 0.38, { fp: 0.035, scrolls: d > 0.6 && L > 1.1, rosette: !(d > 0.6 && L > 1.1), detail: 0.45 });
      cv.pop();
    }
    // r5：墩身两侧的涡卷托（ref8：每个栏墩下坡端外侧一枚卷草托，读成连续的涡卷装饰）
    if (d > 0.25 && yTop > 0.9) for (const sd of [1, -1]) {
      cv.push(); cv.translate(steps[k].down > 0 ? L - 0.12 : 0.12, 0, sd * (W / 2 + 0.02)); if (sd < 0) cv.rotateY(Math.PI);
      const dx0 = (steps[k].down > 0 ? -1 : 1) * sd;
      cScroll(cv, [dx0 * 0.05, yTop - 0.3], [-dx0 * 0.28, Math.max(0.15, yTop - 1.25)], 0.12, { kind: 'S', side: sd, w: 0.12, t: 0.1, n: d > 0.6 ? 14 : 8 });
      cv.pop();
    }
    // 槽沿（两条压顶）+ 槽底（深色湿石）
    for (const sd of [-1, 1]) box(mb, [-0.02, yTop - 0.18, sd > 0 ? W * 0.22 : -W / 2 - 0.04], [L + 0.02, yTop, sd > 0 ? W / 2 + 0.04 : -W * 0.22], 0.02, [0.1, 0.5, 0.3, 0]);
    B.stone.quadP([0, yTop - 0.1, W * 0.22], [L, yTop - 0.1, W * 0.22], [L, yTop - 0.1, -W * 0.22], [0, yTop - 0.1, -W * 0.22], cav);
    // 下坡端水口：小卷草 + 贝壳
    const dn = steps[k].down;
    const xe = dn > 0 ? L : 0;
    cv.push(); cv.translate(xe, yTop - 0.22, 0); cv.rotateY(dn > 0 ? Math.PI / 2 : -Math.PI / 2);
    cScroll(cv, [0, 0.0], [0, -0.42], 0.1, { kind: 'C', side: 1, w: 0.14, t: 0.16 });
    cv.pop();
    for (const m of [mb, cv, B.stone]) m.pop();
    // 水：从水口跌到下一级槽心（最后一级落入池中）
    const lipX = a[0] + (b[0] - a[0]) * (dn > 0 ? 1 : 0), lipZ = a[1] + (b[1] - a[1]) * (dn > 0 ? 1 : 0);
    const nk = k + dn;
    const dx = (b[0] - a[0]) / L * dn, dz = (b[1] - a[1]) / L * dn;
    if (nk >= 0 && nk < n) {
      const t = steps[nk].m;
      jets.push({ pos: [lipX + dx * 0.04, yTop - 0.12, lipZ + dz * 0.04], dir: [dx, 0.05, dz], speed: 0.55, height: 0.2, kind: 'arc', pool, radius: 0.03, hit: [t[0], steps[nk].yTop - 0.1, t[1]], hitR: 0.05 });
    }
  }
}

/** 矩形楼体四面立面：[x0,x1]×[z0,z1]（局部，+Z 西），storeysFn(L) 给出每面的楼层规格，nb(L) 开间数 */
function blockFacades(B, x0, x1, z0, z1, storeysFn, o = {}) {
  const sides = [
    [(x0 + x1) / 2, z1, 0, x1 - x0, 'w'], [(x0 + x1) / 2, z0, Math.PI, x1 - x0, 'e'],
    [x1, (z0 + z1) / 2, Math.PI / 2, z1 - z0, 's'], [x0, (z0 + z1) / 2, -Math.PI / 2, z1 - z0, 'n'],
  ];
  for (const [tx, tz, rot, L, k] of sides) {
    if (o.skip && o.skip.includes(k)) continue;
    const nb = Math.max(1, Math.round(L / (o.bay ?? 4.4)));
    B.push(); B.translate(tx, 0, tz); B.rotateY(rot);
    facade(B, { x0: -L / 2, x1: L / 2, y0: o.y0 ?? 0, T: 0.9, bays: Array(nb).fill(L / nb), detail: (o.detail ?? 0.5) * (o.sideDetail?.[k] ?? 1), storeys: storeysFn(L, k, nb) });
    B.pop();
  }
}

/**
 * 海晏堂东部（r2）：主楼背后经连廊接一个长方形庭院（南北两翼单层廊房），东端是"工"字形蓄水楼——
 * 中央两层楼体顶上是贮水的"锡海"（锡板衬里的大水箱，向西立面诸喷泉供水），两端各一座南北向的翼楼。
 * 依据平面图（主楼 x≈1547–1567，庭院至 x≈1615，蓄水楼至 x≈1640）。
 */
function buildXushuilou(B, o) {
  const { d, Dp, h1, h2, ent, pools } = o;
  const dd = d * 0.55;
  const z0 = -Dp; // 主楼东墙
  const yE2 = h1 + 0.55 + h2 + ent.H;
  // 连廊：两层，宽 9 m，长 10 m
  blockFacades(B, -4.5, 4.5, z0 - 10, z0, () => [
    { h: h1, order: 'tuscan', pil: { w: 0.7, p: 0.18 }, win: { w: 1.5, h: 2.6, sill: 1.0, top: 'arch' }, ent: { H: 0.55, P: 0.35 } },
    { h: h2, order: 'ionic', pil: { w: 0.7, p: 0.2 }, win: { w: 1.6, h: 3.2, sill: 0.9, top: 'rect', crown: 'shell' }, ent },
  ], { skip: ['w'], bay: 3.4, detail: dd });
  box(B.stone, [-4.6, yE2 - 0.25, z0 - 10], [4.6, yE2 + 0.02, z0], 0, [0, 0, 0, 5.08]);
  balustrade(B, [[-4.7, z0], [-4.7, z0 - 10]], yE2, 1.0, { postEvery: 2.6, finial: 'urn', finialH: 0.6, detail: dd });
  balustrade(B, [[4.7, z0 - 10], [4.7, z0]], yE2, 1.0, { postEvery: 2.6, finial: 'urn', finialH: 0.6, detail: dd });
  // 庭院两翼：单层，向院内开拱廊
  const zc0 = z0 - 10, zc1 = z0 - 50, hW = 6.2;
  for (const s of [-1, 1]) {
    const xa = s > 0 ? 9 : -15, xb = s > 0 ? 15 : -9;
    blockFacades(B, xa, xb, zc1, zc0, (L, k) => [
      k === (s > 0 ? 'n' : 's')
        ? { h: hW, order: 'ionic', pil: { w: 0.6, p: 0.2 }, win: { w: 2.2, h: 4.2, sill: 0.1, top: 'arch', kind: 'open', crown: 'shell' }, ent: { H: 0.8, P: 0.5, full: true } }
        : { h: hW, order: 'ionic', pil: { w: 0.6, p: 0.2 }, win: { w: 1.6, h: 3.0, sill: 1.2, top: 'arch', crown: null }, inlay: k !== 'w' && k !== 'e', ent: { H: 0.8, P: 0.5, full: true } },
    ], { bay: 4.0, detail: dd });
    box(B.stone, [xa - 0.1, hW + 0.55, zc1 - 0.1], [xb + 0.1, hW + 0.82, zc0 + 0.1], 0, [0, 0, 0, 5.08]);
    balustrade(B, [[xa - 0.2, zc0 + 0.2], [xb + 0.2, zc0 + 0.2], [xb + 0.2, zc1 - 0.2], [xa - 0.2, zc1 - 0.2]], hW + 0.8, 0.95, { closed: true, postEvery: 2.8, finial: 'pine', finialEvery: 2, finialH: 0.7, detail: dd });
    // 拱廊内的深色（廊房进深）
    B.m('dark').quadP([s > 0 ? xb - 0.85 : xa + 0.85, 0.02, zc0 - 0.5], [s > 0 ? xb - 0.85 : xa + 0.85, 0.02, zc1 + 0.5], [s > 0 ? xb - 0.85 : xa + 0.85, hW, zc1 + 0.5], [s > 0 ? xb - 0.85 : xa + 0.85, hW, zc0 - 0.5]);
  }
  // 庭院：中轴甬路 + 两侧草坪 + 造型树
  flatPoly(B.m('lawn'), [[-8, zc0 - 2], [-2.5, zc0 - 2], [-2.5, zc1 + 2], [-8, zc1 + 2]], 0.04);
  flatPoly(B.m('lawn'), [[2.5, zc0 - 2], [8, zc0 - 2], [8, zc1 + 2], [2.5, zc1 + 2]], 0.04);
  let v = 0;
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) addTopiary(B, i % 2 ? 'sphere' : 'tcone', [s * 5.2, 0.02, zc0 - 5 - i * 6.2], i % 2 ? 1.8 : 3.0, { variant: v++, detail: dd });
  // "工"字形蓄水楼：中央楼体 + 南北翼楼
  const zh1 = zc1, zh0 = zc1 - 22;
  const st2 = (L, k) => [
    { h: h1, order: 'tuscan', pil: { w: 0.8, p: 0.2 }, win: { w: 1.6, h: 2.6, sill: 0.9, top: 'arch' }, inlay: false, ent: { H: 0.55, P: 0.35 } },
    { h: h2, order: 'corinthian', pil: { w: 0.85, p: 0.24, panel: true }, win: { w: 1.8, h: 3.6, sill: 0.9, top: 'rect', crown: k === 'e' ? 'cartouche' : 'shell', apron: k === 'e' }, inlay: k === 'e', ent },
  ];
  blockFacades(B, -12, 12, zh0 + 1, zh1 - 1, st2, { bay: 4.0, detail: dd, sideDetail: { e: 1.4 } });
  for (const s of [-1, 1]) {
    const xa = s > 0 ? 12 : -20, xb = s > 0 ? 20 : -12;
    blockFacades(B, xa, xb, zh0 - 2, zh1 + 4, st2, { bay: 4.2, detail: dd, sideDetail: { e: 1.4 } });
    B.push(); B.translate((xa + xb) / 2, 0, (zh0 - 2 + zh1 + 4) / 2);
    hipRoof(B, 8.4, 28.4, 4.6, { y0: yE2, over: 1.0, mat: 'roofG', trim: 'roofY', lift: 0.5, flare: 0.3, detail: dd, finialH: 1.3, ridgeH: 0.7 });
    B.pop();
  }
  // 东立面中门：台阶 + 门廊双柱
  B.push(); B.translate(0, 0, zh0 + 1); B.rotateY(Math.PI);
  B.translate(0, 0, 1.6); stairs(B.stone, 4.0, 0, 0.9, { rise: 0.15, tread: 0.34, cheeks: true });
  B.pop();
  // 锡海：中央楼体顶上的大水箱（四周石砌箱壁 + 雕花镶板 + 栏杆），内衬锡板，水面登记为 pool
  const yT = yE2, zA = zh0 + 1.4, zB = zh1 - 1.4;
  const tank = [[-11.4, zA], [11.4, zA], [11.4, zB], [-11.4, zB]];
  box(B.stone, [-12, yT - 0.3, zh0 + 1], [12, yT + 0.02, zh1 - 1], 0, [0, 0, 0, 5.08]);
  const wallH = 1.9;
  for (const [a, b] of [[tank[0], tank[1]], [tank[1], tank[2]], [tank[2], tank[3]], [tank[3], tank[0]]]) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const m of [B.marble, B.carved]) { m.push(); m.translate(a[0], yT, a[1]); m.rotateY(ang); }
    box(B.marble, [-0.35, 0, -0.35], [L + 0.35, wallH, 0.35], 0.02, [0.15, 0.3, 0.4, 0]);
    box(B.marble, [-0.45, wallH, -0.45], [L + 0.45, wallH + 0.18, 0.45], 0.03, [0.1, 0.5, 0.3, 0]);
    const np = Math.max(1, Math.round(L / 3.2));
    for (let i = 0; i < np; i++) {
      const cx = (i + 0.5) * (L / np);
      B.carved.push(); B.carved.translate(cx, wallH * 0.5, -0.35); B.carved.rotateY(Math.PI);
      raisedPanel(B.carved, -L / np / 2 + 0.25, -0.6, L / np / 2 - 0.25, 0.6, { fp: 0.04, rosette: true, detail: 0.4 });
      B.carved.pop();
    }
    for (const m of [B.marble, B.carved]) m.pop();
  }
  // 箱内锡板（暗银灰）
  flatPoly(B.m('bronze'), [[-11, zA + 0.4], [11, zA + 0.4], [11, zB - 0.4], [-11, zB - 0.4]], yT + 0.3, [0.6, 0, 0, 0]);
  pools.push({ name: '海晏堂锡海', outline: [[-11, zA + 0.4], [11, zA + 0.4], [11, zB - 0.4], [-11, zB - 0.4]], level: yT + wallH - 0.35, rimY: yT + wallH + 0.18 });
}
