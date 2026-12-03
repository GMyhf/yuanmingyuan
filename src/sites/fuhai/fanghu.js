// 方壶胜境（ref5）：福海东北伸入水中的半岛，三面临水。
// 由前到后三级汉白玉台：
//   水中三亭——中亭（重檐四角攒尖黄琉璃）坐十字形石台，经殿桥连前台；左右两亭（重檐蓝琉璃）各坐方台。
//   前台（伸入水中，须弥座）：前殿七间 + 两侧二层方楼 + 二层楼廊，台前汉白玉栏杆、码头。
//   中台：院落（铜鼎、松、花树），琼华楼（二层、七间）+ 两侧二层配楼 + 楼廊。
//   后台：三座二层大楼（翠蓝琉璃黄剪边），楼廊相连。
// 西侧：单孔汉白玉拱桥跨水，接西岸爬山廊与亭；东岸：红墙院落一组。
import * as L from '../../world/layout.js';
import { Site } from './ctx.js';
import { revetment, roundRect, terrace, balustrade, stairs, flatBridge, offsetPoly, pointInPoly, fillPoly } from './masonry.js';
import { TILE, WALL } from './mats.js';
import { waterSDF, heightAt } from '../../world/heightfield.js';
import { whiteWall } from './pengdao.js';

const YEL = { tile: TILE.yellow, trim: TILE.green };
const GRN = { tile: TILE.green, trim: TILE.yellow };
const BLU = { tile: TILE.blue, trim: TILE.yellow };

export function buildFanghu(engine, kit) {
  const [cx, cz] = L.FANGHU_SHENGJING.center;
  const S = new Site(engine, kit, [cx, cz], 0, '方壶胜境');
  const YF = 2.6, YM = 5.2, YB = 7.8;

  // ---------------- 前台（伸入水中）
  const FT = [[-66, 22], [66, 22], [66, 54], [17, 54], [17, 62], [-17, 62], [-17, 54], [-66, 54]];
  terrace(kit, S.wp(FT), YF, -1.8, { xumi: true, paveKind: 0, rim: 0.6 });
  S.surface(FT, YF);
  S.fpPoly(FT, 'fuhai-terrace', 4);

  // 半岛驳岸（只砌临水的段；前台所在处跳过）
  const pen = roundRect(900, -460, 91.5, 79.5, 9, 4);
  {
    const keep = [];
    const segs = [];
    for (let i = 0; i < pen.length; i++) {
      const a = pen[i], b = pen[(i + 1) % pen.length];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const ox = mx - 900, oz = mz + 460, ol = Math.hypot(ox, oz) || 1;
      const wet = waterSDF(mx + (ox / ol) * 4, mz + (oz / ol) * 4) < 0;
      const inFT = pointInPoly(mx - cx, mz - cz + 1.5, FT);
      segs.push(wet && !inFT);
    }
    // 连续段分组后各自砌成开放折线：这里复用闭合驳岸函数，按段逐条建
    let run = [];
    const flush = () => { if (run.length >= 2) keep.push(run); run = []; };
    for (let i = 0; i < pen.length; i++) {
      if (segs[i]) { if (!run.length) run.push(pen[i]); run.push(pen[(i + 1) % pen.length]); } else flush();
    }
    flush();
    for (const r of keep) {
      revetOpen(kit, r, 1.6, [900, -460]);
      engine.footprints.addPath(r, 3.2, 'fuhai-revet');
    }
  }

  // ---------------- 水中三亭
  const CP = [[-7, 76], [7, 76], [7, 82], [13, 82], [13, 96], [7, 96], [7, 102], [-7, 102], [-7, 96], [-13, 96], [-13, 82], [-7, 82]];
  terrace(kit, S.wp(CP), YF, -1.8, { xumi: true, paveKind: 0, rim: 0.55 });
  S.surface(CP, YF); S.fpPoly(CP, 'fuhai-terrace', 3);
  balustrade(kit, S.wp(offsetPoly(CP, -0.3)), YF, { closed: true, skipSeg: (i) => i === 0 || i === 3 || i === 6 || i === 9 });
  S.hall(0, YF, 89, 180, { name: '方壶胜境亭', w: 7.4, d: 7.4, bays: 1, roof: 'cuanjian', sides: 4, double: true, ...YEL, plinth: 0.45, front: 'open', back: 'open', side: 'open', rail: false, colH: 3.8, steps: false, dougong: true, finial: 0.9, plaque: false });
  for (const [sx, sz, rot] of [[13, 89, Math.PI / 2], [-13, 89, -Math.PI / 2], [0, 102, 0]]) stairs(kit, ...S.w(sx, sz), rot, 4.2, YF, 0.1, {});
  // 殿桥：前台 → 中亭
  flatBridge(kit, S.w(0, 61.8), S.w(0, 76.2), YF, 6.5, { span: 4.8 });
  engine.footprints.addPath([S.w(0, 62), S.w(0, 76)], 3.5, 'fuhai-bridge');
  for (const sx of [-1, 1]) {
    const px = sx * 50;
    const SP = [[px - 7, 70], [px + 7, 70], [px + 7, 84], [px - 7, 84]];
    terrace(kit, S.wp(SP), YF, -1.8, { xumi: true, paveKind: 0, rim: 0.5 });
    S.surface(SP, YF); S.fpPoly(SP, 'fuhai-terrace', 3);
    balustrade(kit, S.wp(offsetPoly(SP, -0.3)), YF, { closed: true, skipSeg: (i) => i === 0 || i === 2 });
    S.hall(px, YF, 77, 180, { w: 5.6, d: 5.6, bays: 1, roof: 'cuanjian', sides: 4, double: true, ...BLU, plinth: 0.4, front: 'open', back: 'open', side: 'open', rail: true, colH: 3.4, steps: false, finial: 0.75, plaque: false });
    stairs(kit, ...S.w(px, 84), 0, 4, YF, 0.1, {});
    flatBridge(kit, S.w(px, 53.8), S.w(px, 70.2), YF, 4.2, { span: 4.2 });
    engine.footprints.addPath([S.w(px, 54), S.w(px, 70)], 2.4, 'fuhai-bridge');
    // 铜鹤、铜鹿（ref5 中亭台上）
    S.slot('statue', sx * 9.5, YF, 86, { kind: 'crane', size: 1.8, facing: 180 });
    S.slot('statue', sx * 9.5, YF, 92.5, { kind: 'deer', size: 1.5, facing: 180 });
  }

  // ---------------- 前台：前殿 + 二层方楼 + 楼廊
  // 前台临水栏杆（留出殿桥、侧桥、码头口）
  const ftEdge = S.wp([[-65.6, 22.5], [-65.6, 53.6], [-17.4, 53.6], [-17.4, 61.6], [17.4, 61.6], [17.4, 53.6], [65.6, 53.6], [65.6, 22.5]]);
  balustrade(kit, splitAt(ftEdge, [[S.w(0, 61.6), 3.6], [S.w(-50, 53.6), 2.4], [S.w(50, 53.6), 2.4], [S.w(-30, 53.6), 2.4], [S.w(30, 53.6), 2.4]]), YF, { segments: true });
  for (const sx of [-1, 1]) stairs(kit, ...S.w(sx * 30, 53.8), 0, 4.4, YF, 0.1, {});
  S.hall(0, YF, 41, 180, { name: '哕鸾殿', w: 23, d: 11, bays: 7, roof: 'xieshan', double: true, ...YEL, plinth: 0.7, porch: true, dougong: true, front: 'lattice', back: 'lattice', side: 'wall', colH: 4.3, beasts: 5, lanterns: true });
  for (const sx of [-1, 1]) {
    S.hall(sx * 40, YF, 40, 180, { w: 11, d: 10, bays: 3, stories: 2, roof: 'xieshan', ...GRN, plinth: 0.6, front: 'lattice', back: 'window', side: 'window', colH: 3.6, dougong: true, beasts: 3, setback: 0.4, steps: true });
    S.gallery([sx * 12.8, 40.5], [sx * 34, 40.5], YF, { ...GRN, stories: 2, d: 4, colH: 3.2, front: 'open', back: 'window' });
    S.gallery([sx * 46, 40.5], [sx * 63.6, 40.5], YF, { ...GRN, stories: 2, d: 4, colH: 3.2, front: 'open', back: 'window' });
    S.gallery([sx * 63.6, 38.3], [sx * 63.6, 24.5], YF, { ...GRN, d: 3.4, colH: 3.0 });
    S.slot('lantern', sx * 6, YF, 59.8, { kind: 'stone', size: 1.7 });
    S.slot('lantern', sx * 14, YF, 57.6, { kind: 'stone', size: 1.7 });
  }

  // ---------------- 中台（院落进深约 20 m：两厢二层配楼 + 铜鼎、松、花树）
  const MT = [[-62, -20], [62, -20], [62, 28], [-62, 28]];
  terrace(kit, S.wp(MT), YM, 0.8, { xumi: true, paveKind: 0, paveAng: 0.7854, rim: 0.6 });
  S.surface(MT, YM); S.fpPoly(MT, 'fuhai-terrace', 4);
  balustrade(kit, splitAt(S.wp([[-61.6, 27.6], [61.6, 27.6]]), [[S.w(-22, 27.6), 4.6], [S.w(22, 27.6), 4.6]]), YM, { segments: true });
  for (const sx of [-1, 1]) stairs(kit, ...S.w(sx * 22, 28), 0, 4, YM, YF, {});
  // 御路：台阶到正殿的汉白玉甬路
  pavedStrip(kit, S, [[0, 26.5], [0, 9]], 3.2, YM);
  pavedStrip(kit, S, [[-22, 26.5], [-8, 14], [8, 14], [22, 26.5]], 2.0, YM);
  S.hall(0, YM, -2, 180, { name: '琼华楼', w: 28, d: 13, bays: 7, stories: 2, roof: 'xieshan', ...YEL, plinth: 0.9, porch: true, dougong: true, front: 'lattice', back: 'window', side: 'wall', colH: 4.3, beasts: 7, lanterns: true, setback: 0.9 });
  for (const sx of [-1, 1]) {
    S.hall(sx * 40, YM, 0, 180, { w: 16, d: 11, bays: 5, stories: 2, roof: 'xieshan', ...GRN, plinth: 0.6, front: 'lattice', back: 'window', side: 'wall', colH: 3.6, dougong: true, beasts: 3, setback: 0.6 });
    S.gallery([sx * 15.4, -0.5], [sx * 31.6, -0.5], YM, { ...GRN, stories: 2, d: 3.6, colH: 3.1, front: 'open', back: 'window' });
    // 东西配楼（面向院心）
    S.hall(sx * 44, YM, 16.5, sx < 0 ? 90 : 270, { w: 15, d: 8, bays: 5, stories: 2, roof: 'juanpeng', ...GRN, plinth: 0.5, front: 'lattice', back: 'wall', side: 'wall', colH: 3.2, setback: 0.4 });
    S.gallery([sx * 58.6, -16], [sx * 58.6, 24], YM, { ...GRN, d: 3, colH: 3.0, back: 'wall' });
    // 院内：铜鼎、香炉、松、花树
    S.slot('urn', sx * 8, YM, 13, { kind: 'ding', size: 2.0 });
    S.slot('urn', sx * 4.5, YM, 21, { kind: 'incense', size: 1.4 });
    S.courtTree(sx * 30, YM, 19, 'pine', 9);
    S.courtTree(sx * 15, YM, 20, 'peach', 5);
    S.courtTree(sx * 22, YM, 10, 'cypress', 7);
    S.slot('rock', sx * 31, YM, 9, { kind: 'peak', size: 2.6 });
    // ref5 中台：殿前铜鹤、铜鹿、香炉一字排开，白花树（以桃代玉兰）成对
    S.slot('statue', sx * 11.5, YM, 6.5, { kind: 'crane', size: 1.7, facing: 180 });
    S.slot('statue', sx * 17.5, YM, 6.5, { kind: 'deer', size: 1.4, facing: 180 });
    S.slot('urn', sx * 4.5, YM, 4.5, { kind: 'incense', size: 1.5 });
    S.courtTree(sx * 8.5, YM, 9.5, 'peach', 5, { tag: 'magnolia', alt: 'magnolia' });
  }
  // ---------------- 后台
  const BT = [[-56, -74], [56, -74], [56, -20], [-56, -20]];
  terrace(kit, S.wp(BT), YB, 0.8, { xumi: true, paveKind: 0, rim: 0.6 });
  S.surface(BT, YB); S.fpPoly(BT, 'fuhai-terrace', 4);
  stairs(kit, ...S.w(0, -20), 0, 6, YB, YM, {});
  pavedStrip(kit, S, [[0, -21], [0, -30]], 3.2, YB);
  S.hall(0, YB, -43, 180, { name: '蕊珠宫', w: 26, d: 14, bays: 7, stories: 2, roof: 'wudian', ...BLU, plinth: 1.0, porch: true, dougong: true, front: 'lattice', back: 'wall', side: 'wall', colH: 4.4, beasts: 7, setback: 0.9 });
  for (const sx of [-1, 1]) {
    S.hall(sx * 37, YB, -40, 180, { w: 15, d: 11, bays: 5, stories: 2, roof: 'xieshan', ...BLU, plinth: 0.6, front: 'lattice', back: 'wall', side: 'wall', colH: 3.6, dougong: true, beasts: 3, setback: 0.6 });
    S.gallery([sx * 14.4, -39.5], [sx * 28.6, -39.5], YB, { ...GRN, stories: 2, d: 3.6, colH: 3.1, front: 'open', back: 'wall' });
    S.hall(sx * 38, YB, -64, 180, { w: 13, d: 7, bays: 5, roof: 'juanpeng', ...GRN, plinth: 0.4, front: 'window', back: 'wall', side: 'wall', colH: 3.0, plaque: false });
    S.courtTree(sx * 50, YB, -25, 'pine', 10);
    S.courtTree(sx * 20, YB, -26, 'cypress', 8);
  }
  balustrade(kit, splitAt(S.wp([[-55.6, -20.4], [55.6, -20.4]]), [[S.w(0, -20.4), 3.6]]), YB, { segments: true });

  // ---------------- 西：单孔汉白玉拱桥 + 西岸爬山廊（ref5 左侧）
  buildWest(engine, kit, S, cx, cz);

  // ---------------- 东岸红墙院落
  const SE = buildEastCompound(engine, kit, S);

  // 半岛园地点景
  {
    const rng = engine.rng('fanghu-garden');
    const pts = [[-80, 40, 'willow', 11], [-84, 8, 'willow', 10], [80, 44, 'willow', 11], [84, 6, 'willow', 10], [-78, -30, 'pine', 11], [78, -34, 'pine', 12],
      [-70, -60, 'pine', 10], [70, -66, 'pine', 11], [0, -90, 'pine', 13], [-30, -92, 'cypress', 10], [30, -92, 'cypress', 10]];
    // 两侧园地与后山脚：松、槐、桃杏、柳成团
    for (let i = 0; i < 26; i++) {
      const sx = i % 2 ? 1 : -1;
      const x = sx * rng.range(68, 87), z = rng.range(-95, 44);
      const k = z > 20 ? (rng.chance(0.6) ? 'willow' : 'peach') : rng.pick(['pine', 'pine', 'locust', 'cypress', 'peach']);
      pts.push([x, z, k, k === 'peach' ? rng.range(4, 6) : rng.range(8, 13)]);
    }
    for (let i = 0; i < 10; i++) { const x = rng.range(-50, 50), z = rng.range(-104, -80); pts.push([x, z, rng.pick(['pine', 'pine', 'cypress', 'locust']), rng.range(9, 14)]); }
    for (const [x, z, k, h] of pts) S.slot('specimen_tree', x, S.hAt(x, z), z, { tag: k, species: k, size: h });
  }
  for (const [x, z, h] of [[-75, 50, 2.4], [76, 52, 2.0], [-86, -10, 1.8], [86, -14, 1.8]]) S.slot('rock', x, S.hAt(x, z), z, { kind: 'group', size: h });
  S.slot('boat', -30, 0, 70, { facing: 90, size: 10, kind: 'dragon' });
  S.slot('boat', 30, 0, 66, { facing: 100, size: 7, kind: 'pleasure' });
  return [S, SE];
}

/** 东岸红墙院落（ref5 右侧） */
function buildEastCompound(engine, kit, S0) {
  const S = new Site(engine, kit, [1066, -468], 0, '方壶胜境东院');
  S.seg = S0.seg * 0.8; S.marble = false;
  const g = Math.max(...[[-26, -22], [26, -22], [26, 22], [-26, 22], [0, 0]].map(([x, z]) => S.hAt(x, z))) + 0.25;
  const P = [[-27, -23], [27, -23], [27, 23], [-27, 23]];
  terrace(kit, S.wp(P), g, g - 1.6, { xumi: false, paveKind: 0, rim: 0.3 });
  S.surface(P, g); S.fpPoly(P, 'fuhai-court', 4);
  whiteWall(S, [[-26.5, 22.5], [-26.5, -22.5], [26.5, -22.5], [26.5, 22.5], [4, 22.5]], g, 3.2, WALL.red);
  whiteWall(S, [[-4, 22.5], [-26.5, 22.5]], g, 3.2, WALL.red);
  S.hall(0, g, 21, 180, { name: '宫门', w: 9, d: 6, bays: 3, roof: 'xieshan', ...GRN, plinth: 0.5, front: 'lattice', back: 'open', side: 'wall', colH: 3.4 });
  S.hall(0, g, -12, 180, { w: 20, d: 10, bays: 5, roof: 'xieshan', ...GRN, plinth: 0.8, porch: true, front: 'lattice', back: 'wall', side: 'wall', colH: 3.8, lanterns: true });
  for (const sx of [-1, 1]) S.hall(sx * 18, g, 4, sx < 0 ? 90 : 270, { w: 13, d: 7, bays: 5, roof: 'juanpeng', ...GRN, plinth: 0.5, front: 'window', back: 'wall', side: 'wall', colH: 3.2, plaque: false });
  S.slot('specimen_tree', -8, g, 6, { tag: 'pine', species: 'pine', size: 8 });
  S.slot('specimen_tree', 8, g, 6, { tag: 'locust', species: 'locust', size: 9 });
  return S;
}

/** 开放折线驳岸（外侧 = 远离 center） */
function revetOpen(kit, pts, yTop, center) { revetment(kit, pts, yTop, { open: true, center, step: 2.5 }); }

/** 在折线上按若干 [点, 半宽] 断开，返回多段折线（用于栏杆留口） */
function splitAt(path, gaps) {
  // 先把折线按 0.5 m 采样，再删去落在缺口内的点
  const pts = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
    for (let k = 0; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, i]);
  }
  pts.push([...path[path.length - 1], path.length - 2]);
  const out = [];
  let cur = [];
  for (const p of pts) {
    const inGap = gaps.some(([c, hw]) => Math.hypot(p[0] - c[0], p[1] - c[1]) < hw);
    if (inGap) { if (cur.length > 1) out.push(cur); cur = []; continue; }
    // 只保留原折点与段端点，减少望柱数量：同段内只记首尾
    if (cur.length >= 2 && cur[cur.length - 1][2] === p[2] && cur[cur.length - 2][2] === p[2]) cur[cur.length - 1] = p; else cur.push(p);
  }
  if (cur.length > 1) out.push(cur);
  return out.map((c) => c.map(([x, z]) => [x, z]));
}
void heightAt;

/** 汉白玉甬路（御路）：沿折线的条石铺装带，略高于铺地 */
function pavedStrip(kit, S, ptsLocal, w, y) {
  const Mb = kit.b('marble');
  const P = S.wp(ptsLocal);
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    const L2 = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = -(b[1] - a[1]) / L2 * w / 2, nz = (b[0] - a[0]) / L2 * w / 2;
    const aux = [0, 0.2, 0, 5.08];
    const q = [[a[0] - nx, y + 0.04, a[1] - nz], [b[0] - nx, y + 0.04, b[1] - nz], [b[0] + nx, y + 0.04, b[1] + nz], [a[0] + nx, y + 0.04, a[1] + nz]];
    // 朝上
    const cr = (q[1][0] - q[0][0]) * (q[3][2] - q[0][2]) - (q[1][2] - q[0][2]) * (q[3][0] - q[0][0]);
    if (cr < 0) Mb.quadP(q[0], q[1], q[2], q[3], aux); else Mb.quadP(q[3], q[2], q[1], q[0], aux);
  }
}

/**
 * 西侧：横跨西湾的单孔汉白玉拱桥（arch-cn arch1），两端以青石驳岸桥台接岸；
 * 西岸一路爬山廊（arch-cn 游廊，三元组折线 = 随坡升高）串起三座重檐方亭，尽端小轩。
 * 桥位、桥长、廊与亭的地坪都按当前地形/水体动态求取（地形改动后自动适配）。
 */
function buildWest(engine, kit, S, cx, cz) {
  const A = S.arch;
  const zB = cz + 4;
  // 沿 zB 从半岛驳岸向西找水面区间 [xW, xE]
  let xE = cx - 80;
  while (waterSDF(xE, zB) >= 0 && xE > cx - 130) xE -= 0.5;
  let xW = xE - 1;
  while (waterSDF(xW, zB) < 0 && xW > cx - 200) xW -= 0.5;
  const wid = xE - xW;
  const YBR = 1.6;                                   // 桥头地坪（与半岛驳岸顶齐）
  const span = Math.max(14, Math.min(22, wid - 12)); // 桥身长；余下的水面由两端桥台补齐
  const xm = (xW + xE) / 2;
  const bw = 4.2;
  if (A) {
    const g = A.ARCH.buildBridge({ type: 'arch1', span, width: bw, rise: Math.min(4.6, span * 0.22), material: 'marble', waterY: -YBR, detail: engine.quality.detail, rng: engine.rng('fanghu-bridge') });
    A.ARCH.placeOnSite(engine, g, [xm, YBR, zB], 180);
    S.groups.push(g);
  }
  engine.footprints.addPath([[xm - span / 2 - 2.5, zB], [xm + span / 2 + 2.5, zB]], 3.2, 'fuhai-bridge');
  // 桥台：桥头 → 岸，青石驳岸围合 + 条石铺面（宽于桥身，容纳雁翅）
  const hw = bw / 2 + 2.2;
  for (const sx of [-1, 1]) {
    const x0 = xm + sx * (span / 2 - 0.3);
    const x1 = sx < 0 ? xW - 3 : xE + 3;
    const P = [[Math.min(x0, x1), zB - hw], [Math.max(x0, x1), zB - hw], [Math.max(x0, x1), zB + hw], [Math.min(x0, x1), zB + hw]];
    revetment(kit, P, YBR, { style: 0, step: 2.0 });
    fillPoly(kit, offsetPoly(P, -0.55), YBR, 2);
    engine.footprints.addRect((x0 + x1) / 2, zB, Math.abs(x1 - x0) / 2, hw, 0, 'fuhai-revet');
  }

  // ---- 爬山廊：沿西岸南北一线，北段爬上西北土岗（岗顶六角重檐亭），中段亭为桥头亭（与西桥台齐平相接），
  //      南段一亭后止于临水小轩（ref5 左侧）。节点由北向南。
  const PAV = 5.0, PH = 0.55;            // 亭柱距、亭台高
  const RP = PAV / 2 + 1.9;              // 亭台半宽
  const nodes = [
    { p: [xW - 14, zB - 64], kind: 'pav', sides: 6 },
    { p: [xW - 10, zB - 34], kind: 'pav' },
    { p: [xW - 3 - RP, zB], kind: 'pav', bridge: true },
    { p: [xW - 13, zB + 26], kind: 'pav' },
    { p: [xW - 18, zB + 49], kind: 'hall' },
  ];
  const ground = (x, z, r) => {
    let lo = 1e9, hi = -1e9;
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, -r * 0.7]]) {
      const h = heightAt(x + dx, z + dz); lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    return [lo, hi];
  };
  const pavY = [];                        // 亭台/轩台顶面高
  for (const nd of nodes) {
    const [x, z] = nd.p;
    if (nd.kind === 'pav') {
      const [lo, hi] = ground(x, z, RP);
      // 台面：取台座范围地形高点（坡地上一侧露出虎皮石台帮）；桥头亭与桥台同高
      const y = nd.bridge ? Math.max(YBR, hi - 0.3) : hi + 0.15;
      nd.r = RP; pavY.push(y);
      const P = [[x - RP, z - RP], [x + RP, z - RP], [x + RP, z + RP], [x - RP, z + RP]];
      revetment(kit, P, y, { style: 1, step: 2.0, yBot: lo - 0.6, batter: 0.05, capH: 0.22 });
      fillPoly(kit, offsetPoly(P, -0.5), y, 2);
      S.surfaces.push({ poly: P, y });
      S.hallWorld(x, y, z, 90, { w: nd.sides === 6 ? 4.2 : PAV, d: PAV, bays: 1, roof: 'cuanjian', sides: nd.sides ?? 4, double: true, tile: TILE.gray, trim: TILE.green, plinth: PH, front: 'open', back: 'open', side: 'open', rail: false, colH: 3.1, steps: false, plaque: false });
    } else {
      // 小轩（面东朝湖）
      const [lo, hi] = ground(x, z, 7);
      const y = hi + 0.1;
      nd.r = 6; pavY.push(y);
      const P = [[x - 8, z - 6], [x + 8, z - 6], [x + 8, z + 6], [x - 8, z + 6]];
      revetment(kit, P, y, { style: 1, step: 2.0, yBot: lo - 0.6, batter: 0.05, capH: 0.22 });
      fillPoly(kit, offsetPoly(P, -0.5), y, 2);
      S.surfaces.push({ poly: P, y });
      S.hallWorld(x, y, z, 90, { w: 11, d: 7, bays: 3, roof: 'juanpeng', tile: TILE.gray, trim: TILE.green, plinth: 0.5, front: 'lattice', back: 'wall', side: 'window', colH: 3.1 });
      stairs(kit, x + 8, z, Math.PI / 2, 3.2, y, heightAt(x + 10, z), { cheeks: true });
    }
  }
  // 廊段：相邻节点之间，端点退到亭台/轩台边；廊地坪 = 两端台面
  const FH = 0.35;
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i].p, b = nodes[i + 1].p;
    const L2 = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / L2, uz = (b[1] - a[1]) / L2;
    const ra = nodes[i].r / Math.max(Math.abs(ux), Math.abs(uz)), rb = nodes[i + 1].r / Math.max(Math.abs(ux), Math.abs(uz));
    const pa = [a[0] + ux * ra, a[1] + uz * ra], pb = [b[0] - ux * rb, b[1] - uz * rb];
    const ya = pavY[i] + PH - FH, yb = pavY[i + 1] + PH - FH;
    // 中间按地形抬起：保证廊地坪高出地形 ≥ 0.15 m（坡上凸起处加折点，屋面随之分段）
    const pts = [[pa[0] - ux * 0.4, ya, pa[1] - uz * 0.4]];
    const Lr = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    const nSub = Math.max(1, Math.round(Lr / 9));
    for (let k = 1; k < nSub; k++) {
      const t = k / nSub, x = pa[0] + (pb[0] - pa[0]) * t, z = pa[1] + (pb[1] - pa[1]) * t;
      let need = -1e9;
      for (const o of [-1.3, 0, 1.3]) need = Math.max(need, heightAt(x - uz * o, z + ux * o) + 0.15 - FH);
      const lin = ya + (yb - ya) * t;
      pts.push([x, Math.max(lin, need), z]);
    }
    pts.push([pb[0] + ux * 0.4, yb, pb[1] + uz * 0.4]);
    if (A) {
      const g = A.archCorridor(pts, { d: 2.6, colH: 2.7, tile: TILE.gray, trim: TILE.green, plinth: FH, columnColor: 'red', stepped: true }, S.archCtx());
      A.ARCH.placeOnSite(engine, g, [0, 0, 0], 180);
      S.groups.push(g);
    }
    engine.footprints.addPath([pa, pb], 2.4, 'fuhai-gallery');
    for (let k = 0; k < pts.length - 1; k++) corridorFooting(kit, [pts[k][0], pts[k][2]], [pts[k + 1][0], pts[k + 1][2]], pts[k][1], pts[k + 1][1], 1.75);
    // 廊外侧（背湖一侧）点景：松、桃、柏；湖侧一株柳
    const mx = (pa[0] + pb[0]) / 2, mz = (pa[1] + pb[1]) / 2;
    const wx = mx - 7.5, wz = mz;
    const sp = ['pine', 'cypress', 'pine', 'peach'][i % 4];
    if (waterSDF(wx, wz) > 3) (engine.slots.specimen_tree ||= []).push({ pos: [wx, heightAt(wx, wz), wz], tag: sp, species: sp, size: sp === 'peach' ? 5 : 10, site: S.name });
    // 廊与湖之间留空（不让植被散布遮住镜头 5 里的爬山廊）：沿廊东侧登记一条空地带
    engine.footprints.addPath([[pa[0] + 6.5, pa[1]], [pb[0] + 6.5, pb[1]]], 4.5, 'fuhai-clear');
    (engine.slots.rock ||= []).push({ pos: [mx - 4.5, heightAt(mx - 4.5, mz + 2), mz + 2], tag: 'rock', kind: 'group', size: 1.4 + (i % 3) * 0.4, site: S.name, facing: 90 });
  }
}

/** 爬山廊下的虎皮石护基：沿廊两侧从廊基下皮砌到地形以下，盖住坡地上的悬空/穿插 */
function corridorFooting(kit, a, b, ya, yb, hw) {
  const R = kit.b('revet');
  const L2 = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / L2, uz = (b[1] - a[1]) / L2;
  const n = Math.max(2, Math.ceil(L2 / 1.5));
  for (const s of [-1, 1]) {
    const nx = -uz * s, nz = ux * s;
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n;
      const p0 = [a[0] + (b[0] - a[0]) * t0 + nx * hw, a[1] + (b[1] - a[1]) * t0 + nz * hw];
      const p1 = [a[0] + (b[0] - a[0]) * t1 + nx * hw, a[1] + (b[1] - a[1]) * t1 + nz * hw];
      const top0 = ya + (yb - ya) * t0 - 0.28, top1 = ya + (yb - ya) * t1 - 0.28;
      const bot0 = Math.min(top0, heightAt(p0[0], p0[1])) - 0.5, bot1 = Math.min(top1, heightAt(p1[0], p1[1])) - 0.5;
      const u0 = L2 * t0, u1 = L2 * t1;
      const base = R.count;
      const P = [[p0[0], bot0, p0[1]], [p1[0], bot1, p1[1]], [p1[0], top1, p1[1]], [p0[0], top0, p0[1]]];
      const aux = [[u0, top0 - bot0, 0, 1], [u1, top1 - bot1, 0, 1], [u1, 0, 0, 1], [u0, 0, 0, 1]];
      for (let q = 0; q < 4; q++) R.v(P[q][0], P[q][1], P[q][2], nx, 0, nz, aux[q]);
      // 绕序：法线朝外（nx,nz）
      const cr = (P[1][0] - P[0][0]) * nz - (P[1][2] - P[0][2]) * nx;
      if (cr > 0) R.q(base, base + 3, base + 2, base + 1); else R.q(base, base + 1, base + 2, base + 3);
    }
  }
}
