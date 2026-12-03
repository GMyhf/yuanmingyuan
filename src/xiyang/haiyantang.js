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
  // 其余三面（简化）
  for (const [tx, tz, rot, L, nb] of [[W / 2, -Dp / 2, Math.PI / 2, Dp, 4], [-W / 2, -Dp / 2, -Math.PI / 2, Dp, 4], [0, -Dp, Math.PI, W, 11]]) {
    B.push(); B.translate(tx, 0, tz); B.rotateY(rot);
    facade(B, { x0: -L / 2, x1: L / 2, y0: 0, T: 1.0, bays: Array(nb).fill(L / nb), detail: d * 0.5, storeys: [
      { h: h1, order: 'tuscan', pil: { w: 0.8, p: 0.2 }, win: { w: 1.6, h: 2.6, sill: 1.0, top: 'arch' }, ent: { H: 0.55, P: 0.35 } },
      { h: h2, order: 'corinthian', pil: { w: 0.85, p: 0.24 }, win: { w: 1.8, h: 3.6, sill: 0.9, top: 'rect', crown: 'shell' }, ent },
    ] });
    B.pop();
  }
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
  hipRoofAt(B, 0, -Dp / 2, 34.8, Dp + 0.4, 5.2, yEave, 'roofG', d);
  for (const s of [-1, 1]) hipRoofAt(B, s * 21.4, -Dp / 2, 8.4, Dp + 0.6, 6.0, yEave + 0.2, 'roofG', d);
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
  // 下跑：从中间平台向 +Z（西）下到广场
  const lenL = Math.round(yM / rise) * tread;
  const xL = xM0 + 2.1;
  for (const s of [-1, 1]) {
    B.push(); B.translate(s * xL, 0, 8.0 + lenL); B.rotateY(0);
    stairs(B.stone, 3.8, 0, yM, { rise, tread, cheeks: false });
    B.pop();
  }
  // 台阶栏杆（实心雕花栏板 + 瓶饰），斜段用高度函数
  const yUpper = (x) => yM + (yL - yM) * Math.min(1, Math.max(0, (xM0 - Math.abs(x)) / lenU));
  const yLower = (x, z) => yM * Math.min(1, Math.max(0, (8.0 + lenL - z) / lenL));
  for (const s of [-1, 1]) {
    balustrade(B, [[s * 4.6, 4.0], [s * xM0, 4.0]], yUpper, 1.1, { postEvery: 2.3, finial: 'urn', finialH: 0.9, solid: true, detail: d });
    balustrade(B, [[s * xM0, 4.0], [s * (xM0 + 0.2), 8.0 - 0.1]], yM, 1.1, { postEvery: 4, solid: true, detail: d });
    balustrade(B, [[s * (xM0 + 0.2), 8.0], [s * (xM0 + 0.2), 8.0 + lenL]], yLower, 1.1, { postEvery: 2.5, finial: 'pine', finialH: 0.9, solid: true, detail: d });
    balustrade(B, [[s * (xM0 + 4.1), 0.4], [s * (xM0 + 4.1), 8.0 + lenL]], (x, z) => (z < 8 ? yM : yLower(x, z)), 1.1, { postEvery: 2.5, finial: 'urn', finialH: 0.9, solid: true, detail: d });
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
    jets.push({ pos: [0, 2.2, z], dir: [0, 1, 0], height: 3.5, kind: 'tier', pool: '海晏堂生肖池' });
  }
  // 两侧鱼形 / 海兽喷口（池前缘）
  for (const s of [-1, 1]) jets.push({ pos: [s * 4.5, 0.75, pz1 + 1.2], dir: [-s * 0.2, 0.6, -0.8], height: 1.5, kind: 'arc', pool: '海晏堂生肖池' });
  // ------------------------------------------------------------------ 广场两角的雕花大台座
  for (const s of [-1, 1]) {
    const x = s * 30, z = 30;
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
  for (const s of [-1, 1]) for (const [x, z, h] of [[xM0 + 6.5, 6, 3.2], [xM0 + 6.5, 13, 3.0], [24, 4, 4.0], [12, 22, 2.6]]) {
    box(B.marble, [s * x - 0.6, 0, z - 0.6], [s * x + 0.6, 0.6, z + 0.6], 0.03, [0.2, 0.4, 0.3, 0]);
    addTopiary(B, v % 2 ? 'tiered' : 'cone', [s * x, 0.55, z], h, { variant: v++, detail: d });
  }
  return { B, jets, pools, zodiac, bbox: { min: [-38, -1, -Dp - 2], max: [38, yEave + 8, 46] } };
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
