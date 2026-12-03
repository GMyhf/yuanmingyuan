// 海晏堂（1759）西立面：十一开间两层主楼（中央科林斯双柱门 + 巴洛克山花女儿墙，琉璃庑殿顶，两端翼亭），
// 正门前双跑弧形台阶夹着十二生肖喷水池（池左右各六座兽首人身铜像的台座）、大贝壳喷泉、池前花瓶喷泉，
// 广场两角的雕花大台座。局部：原点 = 西立面中点地坪，+Z = 西（正面），+X = 南。
import * as THREE from 'three';
import { XB } from './build.js';
import { box, sweep, surface, lathe, ellipsoid, lerp, fbm3 } from './geom.js';
import { columnGeometry } from './orders.js';
import { facade, entablatureProfile, bandProfile, plinthProfile, balustrade, stairs, moulding, wallWithHoles } from './elements.js';
import { hipRoof } from './roof.js';
import { pavedSlab, poolBasin, flatPoly, offsetPoly, orient } from './site.js';
import { finial, shell, cScroll, cartouche, rosette, garland, raisedPanel, sg } from './ornament.js';
import { addTopiary } from './topiary.js';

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
    const x1 = s * (xM0 + 4.2);
    box(B.marble, [Math.min(s * xM0, x1), 0, 0.3], [Math.max(s * xM0, x1), yM - 0.18, 8.0], 0, [0.1, 0, 0.3, 3.05]);
    box(B.stone, [Math.min(s * xM0, x1) - 0.1, yM - 0.18, 0.2], [Math.max(s * xM0, x1) + 0.1, yM, 8.1], 0.03, [0, 0.5, 0, 5.1]);
  }
  // 下跑（r2）：弧形大台阶——自中间平台西缘向西下行，并向外侧弯出 60°（ref8 两翼环抱水池的弧形台阶）
  const lenL = Math.round(yM / rise) * tread;
  const xL = xM0 + 2.1, Th = Math.PI / 3, Rl = lenL / Th, sw = 1.9;
  const arcXZ = (s, th, r) => [s * (xL + Rl - r * Math.cos(th)), 8.0 + r * Math.sin(th)];
  const thOf = (x, z) => Math.atan2(z - 8.0, xL + Rl - Math.abs(x));
  const yArc = (x, z) => (z < 8.0 ? yM : yM * (1 - Math.min(1, Math.max(0, thOf(x, z) / Th))));
  {
    const n = Math.round(yM / rise), hS = yM / n;
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      const t0 = (i / n) * Th, t1 = ((i + 1) / n) * Th;
      const q = [arcXZ(s, t0, Rl - sw), arcXZ(s, t0, Rl + sw), arcXZ(s, t1 + 0.004, Rl + sw), arcXZ(s, t1 + 0.004, Rl - sw)];
      const yt = yM - i * hS;
      const mb = B.stone;
      flatPoly(mb, orient(q), yt, [0.05, 0.5, 0, 5.06]);
      // 踢面（朝下行方向）与两侧
      const [a0, a1, a2, a3] = q;
      for (const [u, v] of [[a3, a2], [a1, a0]]) {
        mb.quadP([u[0], 0, u[1]], [v[0], 0, v[1]], [v[0], yt, v[1]], [u[0], yt, u[1]], [0.1, 0.35, 0.2, 0]);
        mb.quadP([v[0], 0, v[1]], [u[0], 0, u[1]], [u[0], yt, u[1]], [v[0], yt, v[1]], [0.1, 0.35, 0.2, 0]);
      }
      // 踏步前缘的圆线（踏面出沿）
    }
  }
  // 台阶栏杆：上跑与弧形下跑都做成"跌水栏"——阶梯状实心栏墩，墩顶凿水槽，水自上而下一级级跌落入生肖池
  const yUpper = (x) => yM + (yL - yM) * Math.min(1, Math.max(0, (xM0 - Math.abs(x)) / lenU));
  for (const s of [-1, 1]) {
    const inner = [], outer = [];
    for (let k = 0; k <= 10; k++) { const th = (k / 10) * Th; inner.push(arcXZ(s, th, Rl + sw + 0.15)); outer.push(arcXZ(s, th, Rl - sw - 0.15)); }
    // 上跑：内侧（台阶与平台之间）跌水栏
    cascadeRail(B, [[s * 4.6, 4.0], [s * xM0, 4.0]], yUpper, 1.1, jets, '海晏堂生肖池', d);
    balustrade(B, [[s * xM0, 4.0], [s * (xM0 - 0.2), 8.0 - 0.1]], yM, 1.1, { postEvery: 4, solid: true, detail: d });
    // 下跑：内侧跌水栏（沿弧），外侧实心雕花栏
    cascadeRail(B, [[s * (xM0 - 0.2), 8.0 - 0.1], ...inner], yArc, 1.1, jets, '海晏堂生肖池', d);
    balustrade(B, [[s * (xM0 + 4.1), 0.4], [s * (xM0 + 4.1), 8.0], ...outer.slice(1)], yArc, 1.1, { postEvery: 2.3, finial: 'urn', finialH: 0.9, solid: true, detail: d });
    // 弧形台阶下的实心台体外墙（挡住阶下空腔）
    for (let k = 0; k < 10; k++) {
      const [x0, z0] = outer[k], [x1, z1] = outer[k + 1];
      const y0 = yArc(x0, z0), y1 = yArc(x1, z1);
      B.marble.quadP([x0, 0, z0], [x1, 0, z1], [x1, y1, z1], [x0, y0, z0], [0.15, 0.2, 0.3, 3.04]);
      B.marble.quadP([x1, 0, z1], [x0, 0, z0], [x0, y0, z0], [x1, y1, z1], [0.15, 0.2, 0.3, 3.04]);
    }
  }
  balustrade(B, [[-4.6, 0.4], [-4.6, lz], [4.6, lz], [4.6, 0.4]], yL, 1.1, { postEvery: 3, finial: 'urn', finialH: 1.0, solid: true, detail: d });

  // ------------------------------------------------------------------ 十二生肖水池
  const pz0 = lz, pz1 = 8.0 + lenL - 0.5, px = xM0 - 0.4;
  // 池后壁（平台正面）：大贝壳喷泉 + 双鱼
  {
    const mb = B.carved;
    mb.push(); mb.translate(0, 1.4, lz + 0.05); mb.rotateX(-0.25); shell(mb, 2.4, { depth: 1.0, ribs: 15, ang: Math.PI * 0.95, detail: d }); mb.pop();
    // 贝壳承盘（半碗）
    surface(mb, (u, v, out) => {
      const a = Math.PI * u, rr = 2.0 * Math.sin((v * Math.PI) / 2);
      out[0] = Math.cos(a) * rr; out[1] = 1.4 - 0.9 * Math.cos((v * Math.PI) / 2); out[2] = lz + Math.sin(a) * rr * 0.8;
    }, 20, 6, { aux: (u, v) => [0.2 + 0.4 * Math.abs(Math.sin(u * Math.PI * 12)), 0.2, 0.2, 0] });
    mb.push(); mb.translate(0, yL - 1.6, lz + 0.05); cartouche(mb, 1.8, 1.5, { detail: d }); mb.pop();
    mb.push(); mb.translate(0, yL - 2.9, lz + 0.05); rosette(mb, 0.5, { petals: 10, detail: d }); mb.pop();
    jets.push({ pos: [0, 3.9, lz + 0.6], dir: [0, 0.3, 1], height: 2.0, kind: 'arc', pool: '海晏堂生肖池' });
    // 贝壳下的叠石（水中）
    const rk = B.stone;
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI, rr = 1.6 + (i % 3) * 0.7;
      rk.push(); rk.translate(Math.cos(a) * rr, 0.3, lz + 1.2 + Math.sin(a) * rr * 0.7); rk.rotateY(i * 1.3);
      rock(rk, 0.7 + (i % 2) * 0.3, 0.5 + (i % 3) * 0.2, 0.6, i * 1.7, d); rk.pop();
    }
  }
  // 池体：后半为矩形（两侧是台座墙），前缘做成卷草曲线
  const outline = [];
  outline.push([-px, pz0 + 0.3], [px, pz0 + 0.3]);
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, x = lerp(px, -px, t);
    const z = pz1 + 1.6 * Math.sin(Math.PI * t) ** 0.5 + 1.1 * Math.sin(Math.PI * t * 3) * Math.sin(Math.PI * t);
    outline.push([x, z]);
  }
  const lvl = poolBasin(B, outline, 0, { rim: 0.55, curbW: 0.5 });
  // (r2) 池前沿卷草浮雕：沿弧形池壁外侧一列 S/C 形卷草（ref8 池沿的海兽卷浪纹），压顶上间隔放卷草饰
  {
    const cv = B.carved;
    const front = outline.slice(2);
    for (let i = 1; i < front.length - 1; i++) {
      const [x0, z0] = front[i - 1], [x1, z1] = front[i + 1], [x, z] = front[i];
      let nx = z1 - z0, nz = -(x1 - x0); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      if (nx * (x - 0) + nz * (z - (pz0 + pz1) / 2) < 0) { nx = -nx; nz = -nz; }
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
  // 池两侧的生肖台（六座一排，墙顶台座），面向池中轴
  const zTop = 1.9;
  for (const s of [-1, 1]) {
    const xw = s * (px - 0.9);
    box(B.marble, [Math.min(xw, s * px) - (s < 0 ? 0.6 : 0), 0, pz0 + 0.4], [Math.max(xw, s * px) + (s > 0 ? 0.6 : 0), zTop - 0.6, pz1 - 0.2], 0, [0.15, 0.2, 0.3, 3.04]);
    // 墙面镶板
    for (let i = 0; i < 6; i++) {
      const zc = lerp(pz0 + 1.6, pz1 - 1.4, i / 5);
      const mb = B.carved;
      mb.push(); mb.translate(xw - s * 0.62, (zTop - 0.6) / 2 + 0.1, zc); mb.rotateY(s > 0 ? -Math.PI / 2 : Math.PI / 2);
      raisedPanel(mb, -0.75, -0.45, 0.75, 0.45, { fp: 0.05, rosette: true, detail: 0.5 });
      mb.pop();
      // 台座：须弥座式（下枭 + 束腰 + 上枭）
      box(B.marble, [xw - 0.6, zTop - 0.6, zc - 0.65], [xw + 0.6, zTop - 0.45, zc + 0.65], 0.03, [0.1, 0.4, 0.2, 0]);
      box(B.marble, [xw - 0.48, zTop - 0.45, zc - 0.52], [xw + 0.48, zTop - 0.15, zc + 0.52], 0.02, [0.3, 0.2, 0.3, 0]);
      box(B.marble, [xw - 0.58, zTop - 0.15, zc - 0.62], [xw + 0.58, zTop, zc + 0.62], 0.03, [0.1, 0.5, 0.2, 0]);
      // 生肖序号：南侧（+X）子寅辰午申戌，北侧（-X）丑卯巳未酉亥；自池前（西）向后排列
      const k = s > 0 ? i * 2 : i * 2 + 1;
      zodiac.push({ pos: [xw, zTop, zc], facing: s > 0 ? 270 : 90, size: 1.5, index: k });
      jets.push({ pos: [xw - s * 0.5, zTop + 1.0, zc], dir: [-s * 0.8, 0.45, 0], height: 1.2, kind: 'arc', pool: '海晏堂生肖池' });
    }
  }
  // 池前花瓶喷泉
  {
    const z = pz1 + 2.4, mb = B.carved;
    mb.push(); mb.translate(0, 0, z);
    lathe(mb, [[1.1, 0, 0.3, 0, true], [1.1, 0.5], [0.6, 0.7], [0.45, 1.2], [0.9, 1.6], [1.7, 1.85, 0, 0.4], [1.75, 2.0, 0, 0.5, true], [1.5, 2.0, 0.3, 0, true], [1.2, 1.85, 0.5, 0, true], [0.0001, 1.85]].map(([r, y, c, e, s]) => [r, y, c ?? 0, e ?? 0, s]), sg(d, 16, 32), {});
    mb.pop();
    jets.push({ pos: [0, 2.2, z], dir: [0, 1, 0], height: 3.5, kind: 'tier', pool: '海晏堂生肖池', rim: 1.72, lip: 2.0 });
  }
  // 两侧鱼形 / 海兽喷口（池前缘）
  for (const s of [-1, 1]) jets.push({ pos: [s * 4.5, 0.75, pz1 + 1.2], dir: [-s * 0.2, 0.6, -0.8], height: 1.5, kind: 'arc', pool: '海晏堂生肖池' });
  // ------------------------------------------------------------------ 广场两角的雕花大台座
  for (const s of [-1, 1]) {
    const x = s * 17, z = 22; // r2：内收到池前两侧（ref8 中落在画面 0.08/0.92）
    B.push(); B.translate(x, 0, z);
    box(B.marble, [-2.6, 0, -2.6], [2.6, 0.6, 2.6], 0.04, [0.2, 0.3, 0.2, 0]);
    box(B.marble, [-2.1, 0.6, -2.1], [2.1, 3.6, 2.1], 0.02, [0.1, 0.2, 0.4, 3.05]);
    sweep(B.marble, entablatureProfile(0.7, 0.35, { back: -2.1 }), [[-2.1, -2.1], [2.1, -2.1], [2.1, 2.1], [-2.1, 2.1]], 3.6, { closed: true });
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      B.push(); B.rotateY(r); B.translate(0, 0, 2.1);
      const mb = B.carved; cartoucheAt(mb, 0, 2.1, 1.9, 2.2, d); B.pop();
    }
    // 上部收分的雕饰方锥 + 花瓶
    lathe(B.marble, [[1.6, 4.3, 0.2, 0, true], [1.25, 5.6], [0.8, 6.6, 0, 0.3, true], [0.95, 6.7, 0, 0.5, true], [0.0001, 6.7]], 4, { a0: Math.PI / 4, a1: Math.PI / 4 + Math.PI * 2 });
    const mb = B.carved; mb.push(); mb.translate(0, 6.7, 0); finial(mb, 3.0, 'urn', { detail: d }); mb.pop();
    B.pop();
  }
  // 楼前的造型树（台阶两侧）
  let v = 0;
  for (const s of [-1, 1]) for (const [x, z, h] of [[21.5, 12.5, 3.0], [25, 18, 2.6]]) {
    box(B.marble, [s * x - 0.6, 0, z - 0.6], [s * x + 0.6, 0.6, z + 0.6], 0.03, [0.2, 0.4, 0.3, 0]);
    addTopiary(B, v % 2 ? 'tiered' : 'tcone', [s * x, 0.55, z], h, { variant: v++, detail: d });
  }
  // 楼前两侧的孤植大树（ref8 台阶两侧的树），由 vegetation 按挂点种植
  const trees = [];
  for (const s of [-1, 1]) { trees.push({ pos: [s * 21.5, 0, 4.5], species: 'huai', size: 10.5 }, { pos: [s * 28.5, 0, 9], species: 'pine', size: 9 }); }
  return { B, jets, pools, zodiac, trees, bbox: { min: [-38, -1, -Dp - 76], max: [38, yEave + 8, 46] } };
}

/** 不规则石块（叠石）：带噪声位移的椭球 */
export function rock(mb, rx, ry, rz, seed, d = 1) {
  surface(mb, (u, v, out) => {
    const a = u * Math.PI * 2, p = v * Math.PI;
    let x = Math.sin(p) * Math.sin(a), y = -Math.cos(p), z = Math.sin(p) * Math.cos(a);
    const n = fbm3(x * 1.6 + seed, y * 1.6, z * 1.6 - seed, 4);
    const k = 0.7 + 0.6 * n;
    // 平切面：把高频噪声量化出棱角
    const f = 1 + 0.12 * Math.round((n - 0.5) * 4) / 2;
    out[0] = x * rx * k * f; out[1] = Math.max(y * ry * k, -ry * 0.55); out[2] = z * rz * k * f;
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
