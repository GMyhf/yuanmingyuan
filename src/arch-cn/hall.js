// 中式木构库：殿/堂/轩/馆（buildHall）。矩形柱网 + 台基 + 梁枋彩画 + 斗拱 + 门窗墙 + 屋顶（单檐/重檐）。
import * as THREE from 'three';
import { Kit } from './kit.js';
import { buildRoof } from './roof.js';
import { platform, column, paintedBeam, queti, dougongGeometry, PI } from './parts.js';
import { box, polygon, lathe, clamp, lerp, extrudeXY } from './geom.js';
import { atlasRect } from '../materials/painted.js';
import { tileSpec } from '../materials/glazed.js';
import { RNG } from '../core/rng.js';
import { buildTower } from './tower.js';
import { withClose } from './close.js';

export function asRng(r, label = 'hall') {
  if (r && typeof r.random === 'function') return r;
  return new RNG(r === undefined ? label : typeof r === 'number' ? r : String(r));
}
export function parseRoof(roof) {
  const s = String(roof || 'juanpeng_xieshan');
  const jp = s.startsWith('juanpeng');
  const type = s.replace(/^juanpeng_?/, '') || 'xieshan';
  return { type: jp && !type ? 'xieshan' : type, juanpeng: jp };
}
export function tileKeyOf(tiles) {
  const t = tileSpec(tiles || 'grey');
  return `tile:${t.field}:${t.edge}`;
}
const BEASTS = { none: 1, sandou: 3, wucai: 5, qicai: 7 };

/** 举架曲线（与 roof.js 同式），用来反求檐口高度 */
export function profAt(d, Rr, k0, k1, p) { const t = clamp(d / Rr, 0, 1.2); return d * (k0 + (k1 - k0) * Math.pow(t, p) / (p + 1)); }

/**
 * 殿堂。
 * @param {object} o
 *   bays: [明间, 次间, 梢间, …]（半列表，自动对称）或数字（开间数，配合 bayWidth）
 *   depth: 进深（前后檐柱中距，米）；porch: 前廊深（0 = 无廊，门窗在檐柱上）；backPorch
 *   columnHeight: 檐柱高（默认 明间 × 0.8）
 *   roof: 'xieshan'|'wudian'|'juanpeng_xieshan'|'yingshan'|'juanpeng_yingshan'|'xuanshan'|'juanpeng_xuanshan'|'luding'
 *   tiers: 1|2（重檐：外圈檐柱一圈回廊，内圈金柱承上檐）
 *   tiles: 'grey'|'yellow'|'green'|'blue'|'yellow_green_edge'|{field,edge}
 *   dougong: 'none'|'sandou'|'wucai'|'qicai'；painting: 'hexi'|'xuanzi'|'suzhi'|'plain'
 *   platform: { height, material:'marble'|'bluestone'|'brick', balustrade, steps:[{side,at,width}] | 'front'|'both'|'all'|'none' }
 *   doors: { front:'doors'|'windows'|'mixed'|'open'|'wall', back:..., sides:... }；lattice: 'red'|'green'
 *   columnColor: 'red'|'green'；plaque: bool | 'outer'（第 5 轮：挂到檐柱额枋下、柱列外）；beasts: 走兽数
 *   rng: RNG 或种子；detail: 0..1（默认 1）；lod: 'near'|'far'
 * @returns {THREE.Group} 局部原点 = 台基中心地面，正面朝 +Z。
 *   userData: { footprint:{hw,hd}, height, triangles, slots:{plaque,lion,urn,lantern}, eaveY, ridgeY }
 */
export function buildHall(o = {}) {
  // 两层及以上楼阁交给 buildTower（向后兼容：storeys / upperHeight / doors2）
  if ((o.storeys ?? 1) >= 2 && o.tiers !== 2) {
    return buildTower({ lower: 'closed', setback: 0, ...o, heights: o.heights ?? [o.columnHeight, o.upperHeight] });
  }
  // 第 7 轮：近景精模档（close.js）——照常生成，并挂上 closeRebuild（随机数重放）
  return withClose(hallBody, o, asRng, 'hall');
}
function hallBody(o) {
  const close = o.close === true;
  const rng = asRng(o.rng ?? o.seed, 'hall');
  const det = o.detail ?? 1;
  const lod = o.lod || 'near';
  const kit = o.kit || new Kit(o.name || 'hall', { tileKey: tileKeyOf(o.tiles), close });
  if (o.kit) kit.tileKey = tileKeyOf(o.tiles);
  const roof = parseRoof(o.roof);
  // ---------------- 开间
  let half = Array.isArray(o.bays) ? o.bays.slice() : null;
  if (!half) {
    const n = o.bays || 5, bw = o.bayWidth || 3.6;
    half = [bw]; for (let i = 1; i < Math.ceil(n / 2); i++) half.push(bw * Math.pow(0.92, i));
  }
  const bayList = [...half.slice(1).reverse(), half[0], ...half.slice(1)];
  const W = bayList.reduce((a, b) => a + b, 0);
  const xs = [-W / 2]; for (const b of bayList) xs.push(xs[xs.length - 1] + b);
  const b0 = half[0];
  const D = o.depth ?? clamp(W * 0.45, 5, 18);
  const tiers = o.tiers === 2 ? 2 : 1;
  const H = (o.columnHeight ?? clamp(b0 * 0.8, 2.6, 7)) * (1 + (rng.random() - 0.5) * 0.03);
  const r = o.columnRadius ?? clamp(H / 22, 0.11, 0.36);
  const dg = o.dougong || 'none';
  const paint = o.painting || (dg === 'none' ? 'suzhi' : dg === 'sandou' ? 'xuanzi' : 'hexi');
  const colColor = o.columnColor || 'red';
  // 台基
  const pf = { height: 0.6, material: 'bluestone', balustrade: false, steps: 'front', ...(o.platform || {}) };
  const yP = pf.height;
  const plat = o.platformExtra ?? clamp(H * 0.32, 0.8, 2.2);
  const px = W / 2 + plat, pz = D / 2 + plat;
  if (pf.height > 0.02) {
    let st = pf.steps;
    const sw = Math.min(b0 + 0.6, W);
    if (typeof st === 'string') st = st === 'none' ? [] : st === 'both' ? [{ side: 'front', width: sw }, { side: 'back', width: sw }] : st === 'all' ? [{ side: 'front', width: sw }, { side: 'back', width: sw }, { side: 'left', width: Math.min(2.4, D * 0.5) }, { side: 'right', width: Math.min(2.4, D * 0.5) }] : [{ side: 'front', width: sw }];
    platform(kit, { x0: -px, x1: px, z0: o.attachedRear ? -D / 2 + o.attachedRear : -pz, z1: pz, h: yP, material: pf.material, balustrade: pf.balustrade, sumeru: pf.sumeru, steps: st, detail: det, lod });
  }
  const zF = D / 2, zB = -D / 2;
  const slots = { plaque: [], lion: [], urn: [], lantern: [] };
  const beastN = o.beasts ?? (tileSpec(o.tiles || 'grey').field === 'grey' && dg === 'none' ? 0 : BEASTS[dg] ?? 3);
  const lattice = o.lattice === 'green' ? 4 : 0;
  const leafPattern = lattice + (o.leafPattern ?? Math.floor(rng.random() * 4));

  // ---------------- 一层构架（tiers=2 时为下檐回廊）
  const inset = tiers === 2 ? (o.porch ?? clamp(D * 0.18, 1.6, 3.2)) : 0;
  const frame1 = buildFrame(kit, {
    xs, zF, zB, yP, H, r, dg, paint, colColor, det, rng, lod,
    sides: true, b0, W, D, sharedBack: !!o.attachedRear,
  });
  let roofInfo;
  let upper = null; // 两层楼阁的上层信息
  if (tiers === 1 && o.storeys === 2) {
    // ---------------- 两层楼阁：下层 + 腰檐 + 平坐（挑台栏杆）+ 上层
    const ovhS = clamp(H * 0.24, 0.8, 1.5);
    const hxS = W / 2 + frame1.proj + ovhS, hzS = D / 2 + frame1.proj + ovhS;
    const k0 = 0.45, k1 = 0.62, p = 1.2, T = 0.15;
    const yEaveS = frame1.yPur + T - profAt(ovhS, hzS, k0, k1, p);
    const skirtD = ovhS + frame1.proj + 0.12;
    const spec = tileSpec(o.tiles || 'grey');
    buildRoof(kit, { type: 'skirt', hx: hxS, hz: hzS, yEave: yEaveS, k0, k1, p, skirtD, lift: clamp(W * 0.015, 0.2, 0.45), out: 0.25, tileSp: clamp(W / 120, 0.2, 0.3), ridgeH: 0.4, beasts: 0, edgeW: spec.edge !== spec.field ? 0.7 : 0, soffit: ovhS + frame1.proj + 0.2, detail: det, lod, rng, thick: T });
    const ySk = yEaveS + profAt(skirtD, hzS, k0, k1, p);
    const y2 = ySk + 0.3;
    const bal = clamp(H * 0.2, 0.7, 1.1);
    // 平坐：楼板 + 挑出的走道（周圈）+ 挂落板
    const pb = kit.mb('painted');
    const uvE = () => atlasRect('swatch', 'greenW', 4);
    box(pb, [-W / 2 - bal, y2 - 0.32, -D / 2 - bal], [W / 2 + bal, y2, D / 2 + bal], { uv: uvE, faces: { top: false } });
    kit.mb('paving').quad([-W / 2 - bal, y2 + 0.003, D / 2 + bal], [W / 2 + bal, y2 + 0.003, D / 2 + bal], [W / 2 + bal, y2 + 0.003, -D / 2 - bal], [-W / 2 - bal, y2 + 0.003, -D / 2 - bal], null, [0, 0, 0, 0]);
    // 平坐栏杆（寻杖栏杆：红色望柱 + 透空栏板贴图）
    const rail = kit.mb(colColor === 'green' ? 'green' : 'red');
    const rr = atlasRect('railing', 1, 2);
    const corners = [[-W / 2 - bal + 0.08, D / 2 + bal - 0.08], [W / 2 + bal - 0.08, D / 2 + bal - 0.08], [W / 2 + bal - 0.08, -D / 2 - bal + 0.08], [-W / 2 - bal + 0.08, -D / 2 - bal + 0.08]];
    for (let k = 0; k < 4; k++) {
      const a = corners[k], b = corners[(k + 1) % 4];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.round(L / 1.4));
      const ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      const m = new THREE.Matrix4().makeRotationY(ang).setPosition(a[0], 0, a[1]);
      rail.push(); rail.apply(m); pb.push(); pb.apply(m);
      for (let i = 0; i <= n; i++) box(rail, [(i / n) * L - 0.06, y2, -0.06], [(i / n) * L + 0.06, y2 + 1.05, 0.06], { aux: [0, 0.4, 0, 0] });
      box(rail, [0, y2 + 0.88, -0.07], [L, y2 + 0.96, 0.07], { aux: [0, 0.6, 0, 0] });
      box(pb, [0, y2 + 0.05, -0.02], [L, y2 + 0.82, 0.02], { uv: (fi) => (fi <= 1 ? rr : atlasRect('swatch', 'red', 4)) });
      rail.pop(); pb.pop();
    }
    const H2 = (o.upperHeight ?? H * 0.85);
    const frame2 = buildFrame(kit, { xs, zF, zB, yP: y2, H: H2, r: r * 0.92, dg, paint, colColor, det, rng, lod, sides: true, b0, W, D, noBase: true });
    roofInfo = buildRoofFor(kit, { W, D, H: H2, frame: frame2, roof, o, det, lod, rng, beastN, yP: y2, dg });
    upper = { y2, H2, frame2 };
  } else if (tiers === 1) {
    roofInfo = buildRoofFor(kit, { W, D, H, frame: frame1, roof, o, det, lod, rng, beastN, yP, dg });
  } else {
    // 下檐：skirt
    const ovh = 0.28 * H * (dg === 'none' ? 1 : 1.1);
    const hx = W / 2 + frame1.proj + ovh, hz = D / 2 + frame1.proj + ovh;
    const k0 = 0.4, k1 = 0.7, p = 1.4;
    const T = 0.18;
    const Rr = hz;
    const yEave = frame1.yPur + T - profAt(ovh, Rr, k0, k1, p);
    const skirtD = ovh + frame1.proj + inset - 0.02;
    const ri = buildRoof(kit, { type: 'skirt', hx, hz, yEave, k0, k1, p, skirtD, lift: clamp(W * 0.02, 0.3, 0.6) * (0.9 + 0.2 * rng.random()), out: 0.35, tileSp: clamp(W / 120, 0.2, 0.32), ridgeH: clamp(W * 0.025, 0.4, 0.9), beasts: Math.max(0, beastN - 2), edgeW: tileSpec(o.tiles).edge !== tileSpec(o.tiles).field ? 0.9 : 0, soffit: ovh + frame1.proj + 0.3, detail: det, lod, rng, thick: T });
    const ySk = ri.yEave + profAt(skirtD, Rr, k0, k1, p);
    // 上层：内圈金柱
    const xsIn = xs.filter((x) => x > -W / 2 + inset - 0.01 && x < W / 2 - inset + 0.01);
    if (xsIn[0] > -W / 2 + inset + 0.05) xsIn.unshift(-W / 2 + inset);
    if (xsIn[xsIn.length - 1] < W / 2 - inset - 0.05) xsIn.push(W / 2 - inset);
    const bandH = clamp(H * 0.25, 0.7, 1.6);
    const H2 = ySk + bandH - yP;
    const W2 = W - 2 * inset, D2 = D - 2 * inset;
    // 承椽枋 + 走马板（上下檐之间的红板带）
    const zf2 = D2 / 2, zb2 = -D2 / 2;
    const red = kit.mb('red');
    for (const [xa, xb2, z, nx] of [[-W2 / 2, W2 / 2, zf2, 0], [-W2 / 2, W2 / 2, zb2, 0], [-D2 / 2, D2 / 2, W2 / 2, 1], [-D2 / 2, D2 / 2, -W2 / 2, 1]]) {
      const t = 0.3;
      if (nx) box(red, [z - t / 2, ySk - 0.4, xa], [z + t / 2, ySk + bandH * 0.6, xb2], { aux: [0.1, 0.3, 0, 0] });
      else box(red, [xa, ySk - 0.4, z - t / 2], [xb2, ySk + bandH * 0.6, z + t / 2], { aux: [0.1, 0.3, 0, 0] });
    }
    const frame2 = buildFrame(kit, { dk: frame1.dk, xs: xsIn, zF: zf2, zB: zb2, yP, H: H2, r: r * 0.95, dg, paint, colColor, det, rng, lod, sides: true, b0, W: W2, D: D2, upperOnly: ySk + bandH * 0.6 });
    roofInfo = buildRoofFor(kit, { W: W2, D: D2, H: H2, frame: frame2, roof, o, det, lod, rng, beastN, yP, dg });
  }
  // ---------------- 门窗墙（在 facade 线上）
  const porch = tiers === 2 ? inset : (o.porch ?? (W > 8 && D > 6 && o.storeys !== 2 ? clamp(D * 0.16, 1.2, 2.2) : 0));
  const backPorch = tiers === 2 ? inset : (o.backPorch ?? 0);
  const zFac = zF - porch, zBac = zB + backPorch;
  const xFacL = tiers === 2 ? -W / 2 + inset : -W / 2, xFacR = -xFacL;
  const xsFac = tiers === 2 ? xs.filter((x) => x >= xFacL - 0.01 && x <= xFacR + 0.01) : xs;
  if (tiers === 2) { if (xsFac[0] > xFacL + 0.05) xsFac.unshift(xFacL); if (xsFac[xsFac.length - 1] < xFacR - 0.05) xsFac.push(xFacR); }
  const doors = { front: 'mixed', back: 'wall', sides: roof.type === 'yingshan' ? 'none' : 'wall', ...(o.doors || {}) };
  const yTop = yP + H - (frame1.beamStack || 0.6) - (tiers === 2 ? 0 : 0);
  const yTopInner = tiers === 2 ? yP + H : yTop;
  const yWallTop = porch > 0 || tiers === 2 ? yTopInner : yTop;
  // 金柱（廊柱后的门窗柱）
  if (porch > 0 && tiers === 1) {
    for (const x of xs) column(kit, x, zFac, yP, H, r * 0.95, { color: colColor, detail: det, baseKey: 'bluestone' });
    // 廊内枋 + 穿插枋
    for (let i = 0; i < xs.length - 1; i++) paintedBeam(kit, xs[i], xs[i + 1], yP + H - 0.55, yP + H - 0.05, zFac, r * 1.3, paint, 2);
    // 穿插枋：檐柱 → 金柱（沿进深方向，跨整个廊深）
    const hp = (zF - zFac) / 2 - r * 0.6;
    if (hp > 0.1) for (const x of xs) paintedBeam(kit, -hp, hp, yP + H - 0.85, yP + H - 0.55, 0, 0.18, paint, 2, { matrix: new THREE.Matrix4().makeRotationY(PI / 2).setPosition(x, 0, (zF + zFac) / 2) });
  }
  const leafRect = atlasRect('leaf', leafPattern, 2);
  const facadeTop = tiers === 2 ? yP + H : (porch > 0 ? yP + H - 0.55 : yTop);
  const fill = (xa, xb2, z, kind, isMid, facing) => fillBay(kit, { xa, xb: xb2, z, y0: yP, y1: facadeTop, kind, isMid, facing, leafRect, rng, r, det });
  for (let i = 0; i < xsFac.length - 1; i++) {
    const isMid = Math.abs((xsFac[i] + xsFac[i + 1]) / 2) < 0.1;
    let kind = doors.front;
    if (kind === 'mixed') kind = isMid || (xsFac.length - 1 <= 3) ? 'doors' : 'windows';
    if (kind === 'gatemid') kind = isMid ? 'gate' : 'wall';
    fill(xsFac[i], xsFac[i + 1], zFac, kind, isMid, 1);
    let kb = doors.back;
    if (kb === 'mixed') kb = isMid ? 'doors' : 'windows';
    // 抱厦接入处保留主殿后檐柱，不再用隔扇封住共享的三间。
    if (!o.rearOpenBays || Math.abs(i-(xsFac.length-2)/2)>=o.rearOpenBays/2)
      fill(xsFac[i], xsFac[i + 1], zBac, kb, isMid, -1);
  }
  // 两山
  if (doors.sides !== 'none') {
    const zs = [zBac, ...(D > 7 && tiers === 1 ? [(zBac + zFac) / 2] : []), zFac];
    for (const sx of [-1, 1]) for (let i = 0; i < zs.length - 1; i++) {
      fillBay(kit, { xa: zs[i], xb: zs[i + 1], z: sx * xFacR, y0: yP, y1: facadeTop, kind: doors.sides, isMid: false, facing: sx, leafRect, rng, r, det, side: true });
      if (zs.length > 2 && i === 0) column(kit, sx * xFacR, zs[1], yP, H, r, { color: colColor, detail: det });
    }
  }
  // 硬山 / 悬山山墙
  if (roof.type === 'yingshan' || roof.type === 'xuanshan') gableWalls(kit, { W, D, yP, H, roofInfo, type: roof.type, plat, rng });
  // 两层楼阁的上层门窗
  if (upper) {
    const d2 = { front: 'doors', back: 'windows', sides: 'windows', ...(o.doors2 || {}) };
    const top2 = upper.y2 + upper.H2 - (upper.frame2.beamStack || 0.5);
    for (let i = 0; i < xs.length - 1; i++) {
      const isMid = Math.abs((xs[i] + xs[i + 1]) / 2) < 0.1;
      fillBay(kit, { xa: xs[i], xb: xs[i + 1], z: zF, y0: upper.y2, y1: top2, kind: d2.front, isMid, facing: 1, leafRect, rng, r, det });
      fillBay(kit, { xa: xs[i], xb: xs[i + 1], z: zB, y0: upper.y2, y1: top2, kind: d2.back, isMid, facing: -1, leafRect, rng, r, det });
    }
    for (const sx of [-1, 1]) fillBay(kit, { xa: zB, xb: zF, z: sx * W / 2, y0: upper.y2, y1: top2, kind: d2.sides, isMid: false, facing: sx, leafRect, rng, r, det, side: true });
    kit.mb('dark').quad([-W / 2, upper.y2 + upper.H2 - 0.02, zB], [W / 2, upper.y2 + upper.H2 - 0.02, zB], [W / 2, upper.y2 + upper.H2 - 0.02, zF], [-W / 2, upper.y2 + upper.H2 - 0.02, zF], null, [0.5, 0, 0, 0]);
  }
  // 室内天花（遮挡从门窗缝看到的屋面背面）
  const ceilY = (tiers === 2 ? yP + H : yP + H) - 0.02;
  kit.mb('dark').quad([xFacL, ceilY, zBac], [xFacR, ceilY, zBac], [xFacR, ceilY, zFac], [xFacL, ceilY, zFac], null, [0.5, 0, 0, 0]);
  // facade 线以上到屋面下皮的封板（廊内可见）
  if (porch > 0 || tiers === 2) {
    const S0 = roofInfo.slopes.find((s) => s.kind === 'main') || roofInfo.slopes[0];
    const yU = (z) => roofInfo.height(S0, S0.eave - z) - 0.28;
    // 两端被撒头坡（歇山/庑殿的侧坡）压低：上沿取正坡与侧坡下皮的较低者，避免板角从侧坡上穿出
    const sideS = roofInfo.slopes.find((s) => s.kind === 'side');
    const ySide = (x) => {
      if (!sideS) return 1e9;
      const d = sideS.eave - Math.abs(x);
      return d >= 0 && d <= sideS.dEnd() ? roofInfo.height(sideS, d) - 0.28 : 1e9;
    };
    for (const [z, f] of [[zFac, 1], [zBac, -1]]) {
      const y0 = facadeTop - 0.02, yM = yU(Math.abs(z)) + 0.05;
      const pts = [[xFacL, y0, z], [xFacR, y0, z]];
      const ns = 16;
      for (let k = 0; k <= ns; k++) { const x = lerp(xFacR, xFacL, k / ns); pts.push([x, Math.max(y0 + 0.02, Math.min(yM, ySide(x))), z]); }
      polygon(kit.mb('red'), pts, [0, 0, f], null, [0.3, 0, 0, 0]);
    }
  }
  // ---------------- 匾额
  if (o.plaque !== false && b0 >= 2.8) {
    const pw = Math.min(b0 * 0.5, 3.2), ph = pw * 0.36;
    // 第 5 轮：plaque: 'outer' —— 有前廊时也挂到檐柱额枋下正中（柱列外），俯视镜头不被廊下额枋遮住
    const outer = o.plaque === 'outer' && tiers !== 2;
    const zq = outer ? zF + 0.3 : (porch > 0 || tiers === 2 ? zFac : zF) + 0.12;
    const yq = outer ? yTop - ph / 2 - 0.02 : (porch > 0 || tiers === 2 ? facadeTop : yTop) - ph / 2 - 0.12;
    const pr = atlasRect('plaque');
    const mb = kit.mb('painted');
    box(mb, [-pw / 2, yq - ph / 2, zq], [pw / 2, yq + ph / 2, zq + 0.08], { uv: (fi) => (fi === 0 ? pr : atlasRect('swatch', 'gold', 4)) });
    slots.plaque.push({ pos: [0, yq, zq + 0.09], facing: 0, size: [pw, ph] });
  }
  // ---------------- 挂点
  const front = pz + 1.2;
  slots.lion.push({ pos: [-(Math.min(b0 + 0.6, W) / 2 + 1.0), 0, front + 1.5], facing: 0 }, { pos: [Math.min(b0 + 0.6, W) / 2 + 1.0, 0, front + 1.5], facing: 0 });
  slots.urn.push({ pos: [-px + 0.6, yP, pz - 0.6], facing: 0 }, { pos: [px - 0.6, yP, pz - 0.6], facing: 0 });
  for (const s of [-1, 1]) slots.lantern.push({ pos: [s * (W / 2), roofInfo.yEave - 0.6, zF + 0.6], facing: 0 });

  const g = kit.finalize();
  g.userData.footprint = { hw: px + 0.2, hd: pz + (pf.height > 0.05 ? Math.ceil(yP / 0.15) * 0.32 : 0) + 0.2, w: W, d: D };
  g.userData.eaveY = roofInfo.yEave; g.userData.ridgeY = roofInfo.ridgeTop ?? roofInfo.yRidge;
  g.userData.height = (roofInfo.ridgeTop ?? roofInfo.yRidge) + (roofInfo.ridgeTop ? 0.8 : 0.6);
  g.userData.slots = slots;
  g.userData.kind = 'hall';
  return g;
}

/** 柱网 + 梁枋 + 斗拱（一圈） */
export function buildFrame(kit, f) {
  const { xs, zF, zB, yP, H, r, dg, paint, colColor, det, rng, W, D } = f;
  const qOk = f.lod !== 'far';
  const yC = yP + H;
  const big = dg !== 'none';
  // 斗口（清式斗口制）：檐柱高 ≈ 60 斗口（不含斗拱），明间 ≈ 77 斗口；取两者的较大者再放大一点，
  // 让斗拱层在画面里读得出来（五踩总高 ≈ 10 斗口 ≈ 柱高的 1/5~1/4）。
  const dk = f.dk ?? (dg === 'sandou' ? clamp(H / 60, 0.06, 0.1) : clamp(Math.max(H / 44, (f.b0 || 0) / 62), 0.075, 0.15));
  // 柱位：前后檐 + 两山
  const ring = [];
  for (const x of xs) { ring.push([x, zF]); if (!f.sharedBack) ring.push([x, zB]); }
  const nz = Math.max(1, Math.round(D / 4.5));
  for (let k = 1; k < nz; k++) { const z = lerp(zF, zB, k / nz); ring.push([xs[0], z]); ring.push([xs[xs.length - 1], z]); }
  if (!f.upperOnly) for (const [x, z] of ring) column(kit, x, z, yP, H, r, { color: colColor, detail: det, base: !f.noBase });
  else for (const [x, z] of ring) column(kit, x, z, f.upperOnly - 0.4, yC - f.upperOnly + 0.4, r, { color: colColor, detail: det, base: false });
  // 梁枋
  const lines = [];
  for (let i = 0; i < xs.length - 1; i++) { lines.push({ a: xs[i], b: xs[i + 1], z: zF, n: 1, rot: false }); lines.push({ a: xs[i], b: xs[i + 1], z: zB, n: -1, rot: false }); }
  const zsSide = [zB]; for (let k = 1; k < nz; k++) zsSide.push(lerp(zB, zF, k / nz)); zsSide.push(zF);
  for (let i = 0; i < zsSide.length - 1; i++) for (const sx of [-1, 1]) lines.push({ a: zsSide[i], b: zsSide[i + 1], z: sx * (W / 2), n: sx, rot: true });
  const t = r * 1.5;
  let beamStack;
  let yPur, proj = 0, dgH = 0;
  const bh1 = clamp(H * (big ? 0.11 : 0.085), 0.25, 0.75);
  for (const L of lines) {
    const m = L.rot ? new THREE.Matrix4().makeRotationY(PI / 2).setPosition(L.z, 0, 0) : null;
    const A = L.rot ? -L.b : L.a, B = L.rot ? -L.a : L.b;
    const z = L.rot ? 0 : L.z;
    const ins = r * 0.85;
    if (big) {
      // 大额枋 / 由额垫板 / 小额枋 + 平板枋
      paintedBeam(kit, A + ins, B - ins, yC - bh1, yC, z, t, paint, 0, { matrix: m });
      paintedBeam(kit, A + ins, B - ins, yC - bh1 - bh1 * 0.35, yC - bh1, z, t * 0.4, paint, 1, { matrix: m });
      paintedBeam(kit, A + ins, B - ins, yC - bh1 * 2.05, yC - bh1 * 1.35, z, t * 0.85, paint, 2, { matrix: m });
      // 平板枋
      const mb = kit.mb('painted');
      if (m) { mb.push(); mb.apply(m); }
      box(mb, [A - r, yC, z - t * 0.55], [B + r, yC + bh1 * 0.38, z + t * 0.55], { uv: () => atlasRect('swatch', 'blueG', 4) });
      if (m) mb.pop();
      beamStack = bh1 * 2.05;
    } else {
      // 小式：檐檩 / 垫板 / 檐枋
      const rp = clamp(r * 1.0, 0.12, 0.3);
      paintedBeam(kit, A - r * 0.2, B + r * 0.2, yC, yC + rp * 1.6, z, rp * 1.6, paint, 0, { matrix: m });
      paintedBeam(kit, A + ins, B - ins, yC - bh1 * 0.6, yC, z, t * 0.35, paint, 1, { matrix: m });
      paintedBeam(kit, A + ins, B - ins, yC - bh1 * 1.6, yC - bh1 * 0.6, z, t * 0.8, paint, 2, { matrix: m });
      beamStack = bh1 * 1.6;
    }
    // 雀替（柱头两侧）
    if (det > 0.3 && f.queti !== false && qOk) {
      const len = Math.min((B - A) * 0.22, 1.4), hq = Math.min(bh1 * 1.1, 0.7);
      const yq = yC - beamStack;
      const mb = kit.mb('painted');
      if (m) { mb.push(); mb.apply(m); }
      queti(kit, A + r * 0.9, yq, z, 1, len, hq, r * 0.6, { swatch: paint === 'suzhi' ? 'greenW' : 'greenG' });
      queti(kit, B - r * 0.9, yq, z, -1, len, hq, r * 0.6, { swatch: paint === 'suzhi' ? 'greenW' : 'greenG' });
      if (m) mb.pop();
    }
  }
  if (big) {
    const yD0 = yC + bh1 * 0.38;
    const kind = dg;
    let gInfo = dougongGeometry(kind, dk, 0, paint === 'hexi' ? 'G' : 'W', false, kit.close ? 'close' : det > 0.75 ? true : det < 0.6 ? 'lo' : false);
    dgH = gInfo.height; proj = gInfo.proj;
    const mbP = kit.mb('painted');
    const farLod = f.lod === 'far';
    const dgAt = [];   // 第 7 轮近景精模：记下平身科 / 柱头科位置（垫栱板火焰）
    const place = (x, z, ang, pal) => {
      if (farLod) return;
      if (kit.close) dgAt.push([x, z, ang]);
      const gi = dougongGeometry(kind, dk, pal, paint === 'hexi' ? 'G' : 'W', false, kit.close ? 'close' : det > 0.75 ? true : det < 0.6 ? 'lo' : false);
      mbP.push(); mbP.translate(x, yD0, z); mbP.rotateY(ang); mbP.merge(gi.mb); mbP.pop();
    };
    if (farLod) {
      // 远景：斗拱层用一圈外挑的彩画带代替
      const x0 = xs[0] - proj, x1 = xs[xs.length - 1] + proj, z0 = zB - proj, z1 = zF + proj;
      box(mbP, [x0, yD0, z0], [x1, yD0 + dgH, z1], { uv: () => atlasRect('swatch', 'blueG', 4), faces: { top: false, bottom: false } });
    }
    // 每条边：柱头科 + 平身科（间距 ≈ 11 斗口）
    const sp = 11 * dk;
    let idx = 0;
    const edges = [
      { p0: [xs[0], zF], p1: [xs[xs.length - 1], zF], ang: 0, cols: xs.map((x) => [x, zF]) },
      { p0: [xs[xs.length - 1], zB], p1: [xs[0], zB], ang: PI, cols: xs.map((x) => [x, zB]).reverse() },
      { p0: [xs[xs.length - 1], zF], p1: [xs[xs.length - 1], zB], ang: PI / 2, cols: zsSide.slice().reverse().map((z) => [xs[xs.length - 1], z]) },
      { p0: [xs[0], zB], p1: [xs[0], zF], ang: -PI / 2, cols: zsSide.map((z) => [xs[0], z]) },
    ];
    for (const E of edges) {
      const C = E.cols;
      for (let i = 0; i < C.length; i++) {
        const isCorner = i === 0 || i === C.length - 1;
        if (!isCorner) place(C[i][0], C[i][1], E.ang, (idx++) % 2);
        if (i < C.length - 1) {
          const L = Math.hypot(C[i + 1][0] - C[i][0], C[i + 1][1] - C[i][1]);
          const n = Math.max(1, Math.round(L / sp));
          for (let k = 1; k < n; k++) { const t2 = k / n; place(lerp(C[i][0], C[i + 1][0], t2), lerp(C[i][1], C[i + 1][1], t2), E.ang, (idx++) % 2); }
        }
      }
    }
    // 角科：45° 斜出 + 两向
    for (const [x, z, a] of [[xs[xs.length - 1], zF, PI / 4], [xs[0], zF, -PI / 4], [xs[0], zB, -3 * PI / 4], [xs[xs.length - 1], zB, 3 * PI / 4]]) {
      place(x, z, a, 0); place(x, z, a + PI / 4, 1); place(x, z, a - PI / 4, 1);
    }
    // 垫栱板（攒档之间红板）+ 正心枋 + 挑檐枋
    const red = kit.mb('red');
    const yTopDg = yD0 + dgH;
    for (const [ax, az, bx, bz] of [[xs[0], zF, xs[xs.length - 1], zF], [xs[0], zB, xs[xs.length - 1], zB], [xs[0], zB, xs[0], zF], [xs[xs.length - 1], zB, xs[xs.length - 1], zF]]) {
      const isX = Math.abs(az - bz) < 1e-6;
      if (isX) box(red, [ax, yD0, az - 0.04], [bx, yTopDg - dk * 2, az + 0.04], { aux: [0.4, 0, 0, 0] });
      else box(red, [ax - 0.04, yD0, az], [ax + 0.04, yTopDg - dk * 2, bz], { aux: [0.4, 0, 0, 0] });
      // 正心枋、挑檐枋（青绿）
      const pb = kit.mb('painted');
      const uvB = () => atlasRect('swatch', 'blueW', 4);
      const nrm = isX ? (az > 0 ? 1 : -1) : (ax > 0 ? 1 : -1);
      const o2 = proj * nrm;
      if (isX) {
        box(pb, [ax - proj, yTopDg - dk * 2, az - dk * 0.6], [bx + proj, yTopDg, az + dk * 0.6], { uv: uvB });
        box(pb, [ax - proj, yTopDg - dk * 2.2, az + o2 - dk * 0.6], [bx + proj, yTopDg - dk * 0.2, az + o2 + dk * 0.6], { uv: uvB });
      } else {
        box(pb, [ax - dk * 0.6, yTopDg - dk * 2, az - proj], [ax + dk * 0.6, yTopDg, bz + proj], { uv: uvB });
        box(pb, [ax + o2 - dk * 0.6, yTopDg - dk * 2.2, az - proj], [ax + o2 + dk * 0.6, yTopDg - dk * 0.2, bz + proj], { uv: uvB });
      }
    }
    if (kit.close) dianbanFlames(kit, dgAt, { xs, zF, zB, yD0, yTop: yTopDg - dk * 2, dk });
    yPur = yD0 + dgH;
  } else {
    const rp = clamp(r * 1.0, 0.12, 0.3);
    yPur = yC + rp * 1.6;
  }
  void rng;
  return { yC, yPur, proj, dgH, beamStack, dk };
}

// 第 7 轮近景精模：垫栱板（攒档间的红板）上的贴金火焰（三焰头，沥粉凸起约 8 mm）+ 板上下沿两道金线。
// 火焰轮廓：单位高宽，底中心为原点，右半边自下而上，左半边镜像。
const FLAME = (() => {
  const R = [[0, 0], [0.26, 0.04], [0.42, 0.18], [0.44, 0.34], [0.34, 0.46], [0.42, 0.6], [0.26, 0.58], [0.22, 0.74], [0.1, 0.7], [0, 1]];
  return [...R, ...R.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
})();
function dianbanFlames(kit, dgAt, b) {
  const G = kit.mb('gold');
  const { xs, zF, zB, yD0, yTop, dk } = b;
  const Hb = yTop - yD0;
  if (Hb < 0.12) return;
  const x0 = xs[0], x1 = xs[xs.length - 1];
  const edges = [
    { on: (x, z) => Math.abs(z - zF) < 1e-3, t: (x) => x, P: (t, o) => [t, zF + o], rot: 0 },
    { on: (x, z) => Math.abs(z - zB) < 1e-3, t: (x) => -x, P: (t, o) => [-t, zB - o], rot: PI },
    { on: (x, z) => Math.abs(x - x1) < 1e-3, t: (x, z) => -z, P: (t, o) => [x1 + o, -t], rot: PI / 2 },
    { on: (x, z) => Math.abs(x - x0) < 1e-3, t: (x, z) => z, P: (t, o) => [x0 - o, t], rot: -PI / 2 },
  ];
  const off = 0.046;
  for (const E of edges) {
    const ts = dgAt.filter(([x, z, a]) => E.on(x, z) && Math.abs(Math.round(a / (PI / 2)) * (PI / 2) - a) < 1e-3).map(([x, z]) => E.t(x, z)).sort((p, q) => p - q);
    const uniq = ts.filter((t, i) => i === 0 || t - ts[i - 1] > 1e-3);
    for (let i = 0; i < uniq.length - 1; i++) {
      const gap = uniq[i + 1] - uniq[i];
      if (gap < dk * 4) continue;
      const tm = (uniq[i] + uniq[i + 1]) / 2, [px, pz] = E.P(tm, off);
      const fw = Math.min(gap * 0.2, Hb * 0.36), fh = Hb * 0.5;
      // 沥粉金线勾边（空心轮廓）+ 中间小火苗，地子仍是红板
      const inner = FLAME.map(([x, y]) => [x * 0.78, 0.1 + y * 0.8]).reverse();
      const core = FLAME.map(([x, y]) => [x * 0.32, 0.22 + y * 0.42]);
      G.push(); G.translate(px, yD0 + Hb * 0.2, pz); G.rotateY(E.rot); G.scale(fw, fh, 1);
      extrudeXY(G, FLAME, [inner], 0, 0.008, { aux: [0.15, 0.8, 0, 0] });
      extrudeXY(G, core, [], 0, 0.006, { aux: [0.15, 0.8, 0, 0] });
      G.pop();
    }
    // 板上下沿金线（沿整条边）
    if (uniq.length > 1) {
      const ta = uniq[0], tb = uniq[uniq.length - 1];
      for (const y of [yD0 + 0.02, yTop - 0.02]) {
        const [ax, az] = E.P(ta, off), [bx2, bz] = E.P(tb, off);
        G.push(); G.translate(0, 0, 0);
        const L = Math.hypot(bx2 - ax, bz - az);
        G.translate(ax, y, az); G.rotateY(E.rot);
        box(G, [0, -0.008, 0], [L, 0.008, 0.008], { aux: [0.1, 0.8, 0, 0] });
        G.pop();
      }
    }
  }
}

export function buildRoofFor(kit, a) {
  const { W, D, H, frame, roof, o, det, lod, rng, beastN, dg } = a;
  const big = dg !== 'none';
  const ovh = (o.overhang ?? 0.28 * H) * (big ? 1.1 : 1);
  let hx = W / 2 + frame.proj + ovh, hz = D / 2 + frame.proj + ovh;
  const jp = roof.juanpeng;
  const k0 = o.k0 ?? (jp ? 0.4 : 0.42);
  const k1 = (o.k1 ?? (jp ? 0.78 : roof.type === 'wudian' ? 1.05 : 0.98)) * (1 + (rng.random() - 0.5) * 0.06);
  const p = 1.6;
  const T = big ? 0.2 : 0.15;
  const b = jp ? Math.min(0.6, hz * 0.12) : 0;
  if (roof.type === 'yingshan') hx = W / 2 + 0.5;
  if (roof.type === 'xuanshan') hx = W / 2 + 0.75;
  const Rr = hz - b;
  const yEave = frame.yPur + T - profAt(ovh + frame.proj * 0.5, Rr, k0, k1, p) + (big ? 0.05 : 0.0);
  const spec = tileSpec(o.tiles || 'grey');
  const tileSp = o.tileSp ?? clamp(W / 110, 0.2, 0.32);
  const hipped = roof.type === 'xieshan' || roof.type === 'wudian' || roof.type === 'luding';
  const R = {
    type: roof.type, juanpeng: jp, hx, hz, yEave, k0, k1, p,
    gableX: W / 2 - clamp(D * 0.1, 0.35, 1.4),
    lift: hipped ? (o.lift ?? clamp(0.25 + W * 0.012, 0.3, 0.75)) * (0.9 + 0.2 * rng.random()) : 0,
    out: hipped ? (o.out ?? clamp(0.2 + W * 0.01, 0.25, 0.6)) : 0,
    tileSp, tileR: tileSp * 0.3,
    ridgeH: o.ridgeH ?? clamp(W * 0.035, 0.45, 1.6),
    beasts: beastN,
    edgeW: spec.edge !== spec.field ? 0.9 : 0,
    soffit: ovh + frame.proj + 0.5,
    thick: T,
    yWallTop: a.yP + H,
    gableZ: D / 2,
    // 后抱厦（attachedRear）补出际望板：仰视山花时正坡单面瓦面会从博风板下缘露洞
    gableSoffit: !!o.attachedRear,
    // 垂脊收头：抱厦台明退入主殿后廊的接缝处（attachedRear）截断，后坡垂脊不伸入主殿檐口
    ridgeClipZ: o.attachedRear ? -D / 2 + o.attachedRear : undefined,
    detail: det, lod, rng,
  };
  return buildRoof(kit, R);
}

/**
 * 一个开间的填充：doors（槅扇）/ windows（槛墙 + 槛窗）/ wall（墙）/ open（空）。
 * 局部沿 x（side=true 时沿 z），facing = +1 朝 +z（或 +x），-1 反向。
 */
export function fillBay(kit, f) {
  const { xa, xb, z, y0, y1, kind, facing, leafRect, r, det } = f;
  if (kind === 'open' || kind === 'none') return;
  const m = new THREE.Matrix4();
  if (f.side) m.makeRotationY(facing > 0 ? PI / 2 : -PI / 2).setPosition(z, 0, 0);
  else if (facing < 0) m.makeRotationY(PI).setPosition(0, 0, z);
  else m.makeTranslation(0, 0, z);
  // 变换后局部：沿 x 的开间，正面 +z，z=0 为墙中线
  let a = xa, b = xb;
  if (f.side) { a = facing > 0 ? -xb : xa; b = facing > 0 ? -xa : xb; }
  else if (facing < 0) { a = -xb; b = -xa; }
  const W = b - a;
  const red = kit.mb('red');
  const ins = r * 0.9;
  if (kind === 'wall') {
    // 墙：下碱青砖 + 上身红灰抹面
    const brick = kit.mb('brick'), wall = kit.mb('redwall');
    const t = Math.max(0.36, r * 2.6);
    brick.push(); brick.apply(m); wall.push(); wall.apply(m);
    const yb = y0 + Math.min(1.0, (y1 - y0) * 0.3);
    box(brick, [a + ins * 0.2, y0, -t / 2], [b - ins * 0.2, yb, t / 2], { aux: [0, 0.3, y0, 0], faces: { bottom: false } });
    box(wall, [a + ins * 0.4, yb, -t / 2 + 0.03], [b - ins * 0.4, y1, t / 2 - 0.03], { aux: [0, 0.1, y0, 0], faces: { bottom: false } });
    brick.pop(); wall.pop();
    return;
  }
  const mbP = kit.mb('painted');
  if (kind === 'gate') { gateLeaves(kit, m, a + ins * 0.6, b - ins * 0.6, y0, y1, det); return; }
  red.push(); red.apply(m); mbP.push(); mbP.apply(m);
  // 槛框：抱框（两侧）、下槛、上槛
  const fw = Math.max(0.1, r * 0.55), ft = 0.14;
  box(red, [a + ins * 0.6, y0, -ft / 2], [a + ins * 0.6 + fw, y1, ft / 2], { aux: [0.1, 0.4, 0, 0] });
  box(red, [b - ins * 0.6 - fw, y0, -ft / 2], [b - ins * 0.6, y1, ft / 2], { aux: [0.1, 0.4, 0, 0] });
  box(red, [a + ins * 0.6, y0, -ft / 2], [b - ins * 0.6, y0 + 0.16, ft / 2 + 0.02], { aux: [0.2, 0.5, 0, 0] });
  box(red, [a + ins * 0.6, y1 - 0.14, -ft / 2], [b - ins * 0.6, y1, ft / 2], { aux: [0.1, 0.4, 0, 0] });
  const ia = a + ins * 0.6 + fw, ib = b - ins * 0.6 - fw;
  const ih = y1 - y0;
  // 横披（门高 > 3.3m 时）
  let yTopLeaf = y1 - 0.14;
  if (ih > 3.3) {
    const th = Math.min(0.9, ih * 0.18);
    const yM = y1 - 0.14 - th;
    box(red, [ia, yM - 0.14, -ft / 2], [ib, yM, ft / 2], { aux: [0.1, 0.4, 0, 0] });
    const n = 3;
    for (let k = 0; k < n; k++) {
      const xa2 = lerp(ia, ib, k / n) + 0.02, xb2 = lerp(ia, ib, (k + 1) / n) - 0.02;
      const r2 = [leafRect[0], lerp(leafRect[1], leafRect[3], 0.62), leafRect[2], leafRect[3]];
      box(mbP, [xa2, yM, -0.03], [xb2, y1 - 0.14, 0.03], { uv: (fi) => (fi <= 1 ? r2 : atlasRect('swatch', 'red', 4)) });
    }
    yTopLeaf = yM - 0.14;
  }
  let yLeaf0 = y0 + 0.16;
  if (kind === 'windows') {
    // 槛墙（青砖）+ 榻板
    const hw = Math.min(1.0, ih * 0.3);
    const brick = kit.mb('brick');
    brick.push(); brick.apply(m);
    box(brick, [ia, y0, -0.22], [ib, y0 + hw, 0.22], { aux: [0, 0.3, y0, 0], faces: { bottom: false } });
    brick.pop();
    box(red, [ia - 0.02, y0 + hw, -0.26], [ib + 0.02, y0 + hw + 0.08, 0.26], { aux: [0.05, 0.6, 0, 0] });
    yLeaf0 = y0 + hw + 0.08 + 0.1;
    box(red, [ia, yLeaf0 - 0.1, -ft / 2], [ib, yLeaf0, ft / 2], { aux: [0.1, 0.4, 0, 0] });
  }
  // 扇
  const n = Math.max(2, Math.min(6, Math.round((ib - ia) / 0.95 / 2) * 2));
  const lw = (ib - ia) / n;
  for (let k = 0; k < n; k++) {
    const xa2 = ia + k * lw + 0.008, xb2 = ia + (k + 1) * lw - 0.008;
    let rr = leafRect;
    if (kind === 'windows') rr = [leafRect[0], lerp(leafRect[1], leafRect[3], 0.36), leafRect[2], leafRect[3]];
    // 门扇略退后、明间一扇微开（变化）
    const open = kind === 'doors' && f.isMid && det > 0.5 && (k === n / 2 - 1) && f.rng.random() < 0.5;
    if (open) {
      const mm = new THREE.Matrix4().makeTranslation(xa2, 0, -0.02).multiply(new THREE.Matrix4().makeRotationY(-0.6)).multiply(new THREE.Matrix4().makeTranslation(-xa2, 0, 0));
      mbP.push(); mbP.apply(mm);
      box(mbP, [xa2, yLeaf0, -0.035], [xb2, yTopLeaf, 0.035], { uv: (fi) => (fi <= 1 ? rr : atlasRect('swatch', 'red', 4)) });
      mbP.pop();
      // 门后是暗的室内
      kit.mb('dark').push(); kit.mb('dark').apply(m);
      kit.mb('dark').quad([xa2, yLeaf0, -0.3], [xb2, yLeaf0, -0.3], [xb2, yTopLeaf, -0.3], [xa2, yTopLeaf, -0.3], null, [1, 0, 0, 0]);
      kit.mb('dark').pop();
    } else box(mbP, [xa2, yLeaf0, -0.035], [xb2, yTopLeaf, 0.035], { uv: (fi) => (fi <= 1 ? rr : atlasRect('swatch', 'red', 4)) });
  }
  // 门簪（中槛上的圆柱头，金）
  if (kind === 'doors' && f.isMid) {
    const gold = kit.mb('painted');
    for (const s of [-1, -0.33, 0.33, 1]) box(gold, [(ia + ib) / 2 + s * (ib - ia) * 0.3 - 0.06, yTopLeaf + 0.02, 0.07], [(ia + ib) / 2 + s * (ib - ia) * 0.3 + 0.06, yTopLeaf + 0.12, 0.17], { uv: () => atlasRect('swatch', 'gold', 4) });
  }
  red.pop(); mbP.pop();
}

/**
 * 宫门/垂花门的实榻大门：两扇朱红板门 + 门钉（金）+ 铺首 + 门框门槛。xa..xb 为门洞宽（局部 x），y0..y1 高。
 * matrix：放置变换（局部正面 +z）。
 */
export function gateLeaves(kit, m, xa, xb, y0, y1, det = 1, studs = 9) {
  const red = kit.mb('red'), gold = kit.mb('gold');
  red.push(); red.apply(m); gold.push(); gold.apply(m);
  const fw = 0.16;
  box(red, [xa, y0, -0.1], [xa + fw, y1, 0.1], { aux: [0.1, 0.4, 0, 0] });
  box(red, [xb - fw, y0, -0.1], [xb, y1, 0.1], { aux: [0.1, 0.4, 0, 0] });
  box(red, [xa, y1 - 0.22, -0.1], [xb, y1, 0.1], { aux: [0.1, 0.4, 0, 0] });
  box(red, [xa, y0, -0.12], [xb, y0 + 0.3, 0.12], { aux: [0.2, 0.6, 0, 0] });
  const ia = xa + fw, ib = xb - fw, iy0 = y0 + 0.3, iy1 = y1 - 0.22;
  const lw = (ib - ia) / 2;
  for (let k = 0; k < 2; k++) {
    const la = ia + k * lw + 0.005, lb = ia + (k + 1) * lw - 0.005;
    box(red, [la, iy0, -0.06], [lb, iy1, 0.04], { aux: [0.05, 0.3, 0, 0] });
    if (det > 0.3) {
      const rows = studs, cols = Math.max(3, Math.min(studs, Math.round((lb - la) / ((iy1 - iy0) / rows))));
      const rs = Math.min((lb - la) / cols, (iy1 - iy0) / rows) * 0.22;
      for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
        const x = lerp(la, lb, (j + 0.5) / cols), y = lerp(iy0 + (iy1 - iy0) * 0.06, iy1 - (iy1 - iy0) * 0.06, (i + 0.5) / rows);
        gold.push(); gold.translate(x, y, 0.04); gold.rotateX(PI / 2);
        lathe(gold, [[rs, 0], [rs * 0.9, rs * 0.5], [rs * 0.5, rs * 0.85], [0.001, rs]], det > 0.7 ? 6 : 4, { aux: [0, 0.6, 0, 0] });
        gold.pop();
      }
      // 铺首（兽面衔环）
      const x = k === 0 ? lb - 0.22 : la + 0.22, y = lerp(iy0, iy1, 0.48);
      gold.push(); gold.translate(x, y, 0.05); gold.rotateX(PI / 2);
      lathe(gold, [[0.16, 0], [0.14, 0.04], [0.06, 0.07], [0.001, 0.08]], 10, { aux: [0, 0.6, 0, 0] });
      gold.pop();
    }
  }
  red.pop(); gold.pop();
}

/** 硬山 / 悬山山墙 */
function gableWalls(kit, a) {
  const { W, D, yP, H, roofInfo, type } = a;
  const t = 0.55;
  const x = W / 2 + t / 2 - 0.1;
  const S = roofInfo.slopes.find((s) => s.kind === 'main');
  const yU = (z) => (S.jp ? roofInfo.height(S, S.eave - z) : roofInfo.height(S, S.eave - Math.abs(z))) - 0.25;
  const brick = kit.mb('brick');
  const zE = D / 2 + 0.15;
  for (const sx of [-1, 1]) {
    const pts = [];
    const top = type === 'xuanshan' ? null : yU;
    const n = 16;
    for (const side of [1, -1]) {
      const xx = sx * (x + side * t / 2);
      const P = [[xx, 0, zE], [xx, 0, -zE]];
      if (top) for (let k = 0; k <= n; k++) { const z = lerp(-zE, zE, k / n); P.push([xx, top(z), z]); }
      else { P.push([xx, yP + H, -zE], [xx, yP + H, zE]); }
      polygon(brick, P, [sx * side, 0, 0], null, [0, 0.2, 0, 0]);
      pts.push(P);
    }
    // 端面（前后）
    for (const zs of [1, -1]) {
      const z = zs * zE;
      const yt = top ? top(z) : yP + H;
      const x0 = sx * (x - t / 2), x1 = sx * (x + t / 2);
      kit.mb('brick').quad(zs * sx > 0 ? [x0, 0, z] : [x1, 0, z], zs * sx > 0 ? [x1, 0, z] : [x0, 0, z], zs * sx > 0 ? [x1, yt, z] : [x0, yt, z], zs * sx > 0 ? [x0, yt, z] : [x1, yt, z], null, [0, 0.4, 0, 0]);
      // 墀头（前檐：砖叠涩挑出）
      if (type === 'yingshan') {
        for (let k = 0; k < 4; k++) box(brick, [Math.min(x0, x1) - 0.02, yt - 0.9 + k * 0.16, z - zs * 0.02], [Math.max(x0, x1) + 0.02, yt - 0.9 + (k + 1) * 0.16, z + zs * (0.06 + k * 0.06)], { aux: [0.1, 0.6, 0, 0] });
      }
    }
  }
  void yP;
}
