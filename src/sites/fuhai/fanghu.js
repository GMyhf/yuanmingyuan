// 方壶胜境（ref5）：福海东北伸入水中的半岛，三面临水。
// 由前到后三级汉白玉台：
//   水中三亭——中亭（重檐四角攒尖黄琉璃）坐十字形石台，经殿桥连前台；左右两亭（重檐蓝琉璃）各坐方台。
//   前台（伸入水中，须弥座）：前殿七间 + 两侧二层方楼 + 二层楼廊，台前汉白玉栏杆、码头。
//   中台：院落（铜鼎、松、花树），琼华楼（二层、七间）+ 两侧二层配楼 + 楼廊。
//   后台：三座二层大楼（中楼黄琉璃蓝剪边、两侧绿琉璃蓝剪边），楼廊相连。
// 西侧：单孔汉白玉拱桥（前台一线）连码头与西岸沿岸堤，堤上与西北岗上爬山廊、亭、轩；东岸：红墙院落一组。
import * as L from '../../world/layout.js';
import { Site } from './ctx.js';
import { revetment, roundRect, terrace, balustrade, stairs, flatBridge, offsetPoly, pointInPoly, fillPoly, railStairs, splitAt } from './masonry.js';
import { TILE, WALL } from './mats.js';
import { waterSDF, heightAt } from '../../world/heightfield.js';
import { whiteWall, flowerBed } from './pengdao.js';
import { SHOTS } from '../../world/shots.js';

// 镜头 5 机位（爬山廊让出朝机位一侧的植被）
const SHOT5_POS = (SHOTS.find((s) => s.id === 5) || { pos: [912.7, 138.6, -219.4] }).pos;

// 屋面配色按 ref5 核对（第 3 轮）：
//   水中中亭纯黄琉璃；左右两亭翠蓝琉璃（黄剪边）；
//   前台一排（哕鸾殿、两方楼、楼廊）黄琉璃绿剪边；
//   中台琼华楼紫琉璃绿剪边（ref5 呈灰紫色），两侧配楼绿琉璃黄剪边；
//   后台蕊珠宫黄琉璃蓝剪边，两侧楼绿琉璃蓝剪边；附属卷棚、东院、西岸廊亭为灰瓦绿剪边。
const YEL = { tile: TILE.yellow, trim: TILE.green };
const YEL1 = { tile: TILE.yellow, trim: TILE.yellow };
const GRN = { tile: TILE.green, trim: TILE.yellow };
const BLU = { tile: TILE.blue, trim: TILE.yellow };
const PUR = { tile: TILE.purple, trim: TILE.green };
const YLB = { tile: TILE.yellow, trim: TILE.blue };
const GB = { tile: TILE.green, trim: TILE.blue };
const GRY = { tile: TILE.gray, trim: TILE.green };

export function buildFanghu(engine, kit) {
  const [cx, cz] = L.FANGHU_SHENGJING.center;
  const S = new Site(engine, kit, [cx, cz], 0, '方壶胜境');
  const YF = 2.6, YM = 5.2, YB = 7.8;

  // ---------------- 前台（伸入水中）
  const FT = [[-66, 22], [66, 22], [66, 54], [17, 54], [17, 62], [-17, 62], [-17, 54], [-66, 54]];
  terrace(kit, S.wp(FT), YF, -1.8, { xumi: true, paveKind: 6, rim: 0.6 });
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

  // ---------------- 水中三亭（ref5：两级汉白玉台——下层十字/方形大台，上层方台承亭；各向踏跺带垂带栏杆）
  // 四十景图中亭南面可辨三跑；宽度、间距按现有十四米台面推演。
  const flights = [[-4.65,2.35],[0,3.6],[4.65,2.35]];
  const CP = [[-7, 76], [7, 76], [7, 82], [13, 82], [13, 96], [7, 96], [7, 102], [-7, 102], [-7, 96], [-13, 96], [-13, 82], [-7, 82]];
  terrace(kit, S.wp(CP), YF, -1.8, { xumi: true, paveKind: 6, rim: 0.55 });
  S.surface(CP, YF); S.fpPoly(CP, 'fuhai-terrace', 3);
  // 下层台栏杆：三个臂端踏跺处留口，其余全围
  {
    const ring = offsetPoly(CP, -0.3);
    const path = S.wp([...ring, ring[0]]);
    balustrade(kit, splitAt(path, [[S.w(0, 61.8 + 14.2), 3.4], [S.w(12.7, 89), 2.5], [S.w(-12.7, 89), 2.5], ...flights.map(([x,w])=>[S.w(x,101.7),w/2+.4])]), YF, { segments: true });
  }
  // 上层方台（第 6 轮 director r6 镜头 5 第 2 条：亭小台空 → 上层台 11.6 → 12.4 m（再大会压到十字台北臂的栏杆），亭面阔 7 → 9 m、柱高 3.8 → 4.8 m）
  const YU = YF + 0.85;
  const CU = [[-6.2, 82.8], [6.2, 82.8], [6.2, 95.2], [-6.2, 95.2]];
  terrace(kit, S.wp(CU), YU, YF - 0.2, { xumi: true, paveKind: 6, rim: 0.4 });
  S.surface(CU, YU);
  balustrade(kit, splitAt(S.wp([...offsetPoly(CU, -0.25), offsetPoly(CU, -0.25)[0]]), [[S.w(0, 94.95), 2.0], [S.w(0, 83.05), 2.0]]), YU, { segments: true, h: 0.85, spacing: 1.3 });
  railStairs(kit, ...S.w(0, 95.2), 0, 3.0, YU, YF);
  railStairs(kit, ...S.w(0, 82.8), Math.PI, 3.0, YU, YF);
  S.hall(0, YU, 89, 180, { name: '方壶胜境', w: 9.0, d: 9.0, bays: 1, roof: 'cuanjian', sides: 4, double: true, ...YEL1, plinth: 0.3, front: 'open', back: 'open', side: 'open', rail: false, colH: 4.8, steps: false, dougong: true, finial: 1.1, plaque: false });
  // 臂端踏跺：东、西、南三向，南臂另加两侧小踏跺（ref5 中亭前三跑）
  railStairs(kit, ...S.w(13, 89), Math.PI / 2, 4.2, YF, 0.05);
  railStairs(kit, ...S.w(-13, 89), -Math.PI / 2, 4.2, YF, 0.05);
  for(const [x,w] of flights) railStairs(kit, ...S.w(x,102),0,w,YF,.05);
  engine.registry.fanghuFlights=flights;
  // 殿桥：前台 → 中亭
  flatBridge(kit, S.w(0, 61.8), S.w(0, 76.2), YF, 6.5, { span: 4.8 });
  engine.footprints.addPath([S.w(0, 62), S.w(0, 76)], 3.5, 'fuhai-bridge');
  for (const sx of [-1, 1]) {
    const px = sx * 50;
    const SP = [[px - 7, 70], [px + 7, 70], [px + 7, 84], [px - 7, 84]];
    terrace(kit, S.wp(SP), YF, -1.8, { xumi: true, paveKind: 6, rim: 0.5 });
    S.surface(SP, YF); S.fpPoly(SP, 'fuhai-terrace', 3);
    {
      const ring = offsetPoly(SP, -0.3);
      balustrade(kit, splitAt(S.wp([...ring, ring[0]]), [[S.w(px, 70.3), 2.6], [S.w(px, 83.7), 2.4], [S.w(px - sx * 6.7, 79.5), 1.9]]), YF, { segments: true });
    }
    const YS = YF + 0.6;
    // 第 6 轮：上层台 8.8 → 10.8 m、亭面阔 5.4 → 7.2 m、柱高 3.4 → 4.3 m（ref5 两亭为重檐高亭，几乎占满台面）
    const SU = [[px - 5.4, 71.6], [px + 5.4, 71.6], [px + 5.4, 82.4], [px - 5.4, 82.4]];
    terrace(kit, S.wp(SU), YS, YF - 0.2, { xumi: true, paveKind: 6, rim: 0.35 });
    S.surface(SU, YS);
    balustrade(kit, splitAt(S.wp([...offsetPoly(SU, -0.22), offsetPoly(SU, -0.22)[0]]), [[S.w(px, 82.18), 1.7], [S.w(px, 71.82), 1.7]]), YS, { segments: true, h: 0.8, spacing: 1.25 });
    railStairs(kit, ...S.w(px, 82.4), 0, 2.6, YS, YF);
    railStairs(kit, ...S.w(px, 71.6), Math.PI, 2.6, YS, YF);
    S.hall(px, YS, 77, 180, { name: sx < 0 ? '凝祥亭' : '集瑞亭', w: 7.2, d: 7.2, bays: 1, roof: 'cuanjian', sides: 4, double: true, ...BLU, plinth: 0.25, front: 'open', back: 'open', side: 'open', rail: true, colH: 4.3, steps: false, finial: 0.9, plaque: false });
    // 下层台四角石灯（台面不再空）
    for (const [lx, lz] of [[px - sx * 6.05, 70.95], [px + sx * 6.05, 70.95], [px + sx * 6.05, 83.1]]) S.slot('lantern', lx, YF, lz, { kind: 'stone', size: 1.5 });
    railStairs(kit, ...S.w(px, 84), 0, 4, YF, 0.05);
    railStairs(kit, ...S.w(px - sx * 7, 79.5), -sx * Math.PI / 2, 3.2, YF, 0.05);
    flatBridge(kit, S.w(px, 53.8), S.w(px, 70.2), YF, 4.2, { span: 4.2 });
    engine.footprints.addPath([S.w(px, 54), S.w(px, 70)], 2.4, 'fuhai-bridge');
    // 铜鹤、铜鹿（ref5 中亭台上）
    S.slot('statue', sx * 9.5, YF, 86, { kind: 'crane', size: 1.8, facing: 180 });
    S.slot('statue', sx * 9.5, YF, 92.5, { kind: 'deer', size: 1.5, facing: 180 });
  }

  // ---------------- 前台：前殿 + 二层方楼 + 楼廊
  // 前台临水栏杆（留出殿桥、侧桥、码头口）
  const ftEdge = S.wp([[-65.6, 50.6], [-65.6, 53.6], [-17.4, 53.6], [-17.4, 61.6], [17.4, 61.6], [17.4, 53.6], [65.6, 53.6], [65.6, 50.6]]);
  balustrade(kit, splitAt(ftEdge, [[S.w(0, 61.6), 3.6], [S.w(-50, 53.6), 2.4], [S.w(50, 53.6), 2.4], [S.w(-30, 53.6), 2.4], [S.w(30, 53.6), 2.4], [S.w(-65.6, 52), 2.0]]), YF, { segments: true });
  for (const sx of [-1, 1]) railStairs(kit, ...S.w(sx * 30, 53.8), 0, 4.4, YF, 0.1);
  // 第 6 轮（director r6：前台白石面大而空）：伸出部前沿两角一对石灯
  for (const sx of [-1, 1]) S.slot('lantern', sx * 15.6, YF, 60.4, { kind: 'stone', size: 1.6 });
  // 前排殿楼坐在高 0.9 m 的汉白玉月台上（ref5 前排殿楼下的层叠台基），台前栏杆、五处踏跺下到临水台面
  const YFU = YF + 0.9;
  const FU = [[-65.3, 22.2], [65.3, 22.2], [65.3, 50], [-65.3, 50]];
  terrace(kit, S.wp(FU), YFU, YF - 0.2, { xumi: true, paveKind: 6, rim: 0.5 });
  S.surface(FU, YFU);
  const fuStairs = [[0, 8], [-30, 4.4], [30, 4.4], [-50, 4], [50, 4]];
  balustrade(kit, splitAt(S.wp([[-65, 22.6], [-65, 49.7], [65, 49.7], [65, 22.6]]), fuStairs.map(([x, w]) => [S.w(x, 49.7), w / 2 + 0.5])), YFU, { segments: true, h: 0.9 });
  for (const [x, w] of fuStairs) railStairs(kit, ...S.w(x, 50), 0, w, YFU, YF);
  S.hall(0, YFU, 41, 180, { name: '哕鸾殿', w: 23, d: 11, bays: 7, roof: 'xieshan', double: true, ...YEL, plinth: 0.7, porch: true, dougong: true, front: 'lattice', back: 'lattice', side: 'wall', colH: 4.3, beasts: 5, lanterns: true });
  for (const sx of [-1, 1]) {
    S.hall(sx * 40, YFU, 40, 180, { w: 11, d: 10, bays: 3, stories: 2, roof: 'xieshan', ...YEL, plinth: 0.6, front: 'lattice', back: 'window', side: 'window', colH: 3.6, dougong: true, beasts: 3, setback: 0.4, steps: true });
    S.gallery([sx * 12.8, 40.5], [sx * 34, 40.5], YFU, { ...YEL, stories: 2, d: 4, colH: 3.2, front: 'open', back: 'window' });
    S.gallery([sx * 46, 40.5], [sx * 63.6, 40.5], YFU, { ...YEL, stories: 2, d: 4, colH: 3.2, front: 'open', back: 'window' });
    S.gallery([sx * 63.6, 38.3], [sx * 63.6, 24.5], YFU, { ...YEL, d: 3.4, colH: 3.0 });
    S.slot('lantern', sx * 6, YF, 59.8, { kind: 'stone', size: 1.7 });
    // 第 4 轮：前排月台前沿盆花（踏跺之间）
    for (const x of [10, 20, 40, 58]) S.slot('urn', sx * x, YFU, 48.4, { tag: 'hall', facing: 180 });
    S.slot('lantern', sx * 14, YF, 57.6, { kind: 'stone', size: 1.7 });
    // 第 6 轮补做（前台临水长条台面大而空）：踏跺之间一对铜鹤、两对太平缸，与中台的铜鹤铜鹿、太平缸成套
    S.slot('statue', sx * 21, YF, 51.9, { kind: 'crane', size: 1.7, facing: 180 });
    for (const x of [40, 58.5]) S.slot('urn', sx * x, YF, 51.9, { kind: 'vat', tag: 'vat', size: 1.1, facing: 180 });
  }

  // ---------------- 中台（院落进深约 20 m：两厢二层配楼 + 铜鼎、松、花树）
  const MT = [[-62, -20], [62, -20], [62, 28], [-62, 28]];
  terrace(kit, S.wp(MT), YM, 0.8, { xumi: true, paveKind: 6, paveAng: 0.7854, rim: 0.6 });
  S.surface(MT, YM); S.fpPoly(MT, 'fuhai-terrace', 4);
  balustrade(kit, splitAt(S.wp([[-61.6, 27.6], [61.6, 27.6]]), [[S.w(-22, 27.6), 4.6], [S.w(22, 27.6), 4.6]]), YM, { segments: true });
  for (const sx of [-1, 1]) stairs(kit, ...S.w(sx * 22, 28), 0, 4, YM, YF + 0.9, {});
  // 御路：台阶到正殿的汉白玉甬路
  pavedStrip(kit, S, [[0, 26.5], [0, 9]], 3.2, YM);
  pavedStrip(kit, S, [[-22, 26.5], [-8, 14], [8, 14], [22, 26.5]], 2.0, YM);
  S.hall(0, YM, -2, 180, { name: '琼华楼', w: 28, d: 13, bays: 7, stories: 2, roof: 'xieshan', ...PUR, plinth: 0.9, porch: true, dougong: true, front: 'lattice', back: 'window', side: 'wall', colH: 4.3, beasts: 7, lanterns: true, setback: 0.9 });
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
    // 第 4 轮：牡丹台、太平缸、御路两侧盆花（中台铺地不再大而空）
    flowerBed(S, sx * 13, 24.6, 4.2, 3.0, YM);
    S.slot('urn', sx * 7.6, YM, 25.4, { kind: 'vat', tag: 'vat', size: 1.1, facing: 180 });
    for (const z of [12, 16.5, 21, 25]) S.slot('urn', sx * 2.4, YM, z, { tag: 'hall', facing: 180 });
  }
  // ---------------- 后台
  const BT = [[-56, -74], [56, -74], [56, -20], [-56, -20]];
  terrace(kit, S.wp(BT), YB, 0.8, { xumi: true, paveKind: 6, rim: 0.6 });
  S.surface(BT, YB); S.fpPoly(BT, 'fuhai-terrace', 4);
  stairs(kit, ...S.w(0, -20), 0, 6, YB, YM, {});
  pavedStrip(kit, S, [[0, -21], [0, -30]], 3.2, YB);
  S.hall(0, YB, -43, 180, { name: '蕊珠宫', w: 26, d: 14, bays: 7, stories: 2, roof: 'wudian', ...YLB, plinth: 1.0, porch: true, dougong: true, front: 'lattice', back: 'wall', side: 'wall', colH: 4.4, beasts: 7, setback: 0.9 });
  for (const sx of [-1, 1]) {
    S.hall(sx * 37, YB, -40, 180, { w: 15, d: 11, bays: 5, stories: 2, roof: 'xieshan', ...GB, plinth: 0.6, front: 'lattice', back: 'wall', side: 'wall', colH: 3.6, dougong: true, beasts: 3, setback: 0.6 });
    S.gallery([sx * 14.4, -39.5], [sx * 28.6, -39.5], YB, { ...GB, stories: 2, d: 3.6, colH: 3.1, front: 'open', back: 'wall' });
    S.hall(sx * 38, YB, -64, 180, { w: 13, d: 7, bays: 5, roof: 'juanpeng', ...GRY, plinth: 0.4, front: 'window', back: 'wall', side: 'wall', colH: 3.0, plaque: false });
    S.courtTree(sx * 50, YB, -25, 'pine', 10);
    S.courtTree(sx * 20, YB, -26, 'cypress', 8);
    // 第 4 轮：后台殿前牡丹台、盆花、太平缸
    flowerBed(S, sx * 8, -27.5, 4.2, 3.0, YB);
    for (const z of [-23, -26.5]) S.slot('urn', sx * 2.4, YB, z, { tag: 'hall', facing: 180 });
    S.slot('urn', sx * 13.5, YB, -31.5, { kind: 'vat', tag: 'vat', size: 1.1, facing: 180 });
    // 第 5 轮：后台前庭两翼（镜头 5 里一大片空白方砖）——横甬路通到两侧楼踏跺，楼前香炉一对，
    // 台角峰石一座、沿栏杆盆花
    pavedStrip(kit, S, [[sx * 12, -22.8], [sx * 37, -22.8], [sx * 37, -33]], 2.0, YB);
    for (const x of [33, 41]) S.slot('urn', sx * x, YB, -31.4, { kind: 'incense', size: 1.3, facing: 180 });
    S.slot('rock', sx * 47.5, YB, -30.5, { kind: 'peak', size: 2.2 });
    for (const x of [16, 26, 45]) S.slot('urn', sx * x, YB, -21.3, { tag: 'hall', facing: 180 });
    // 后台两翼台边（楼外 x ±44.5…±56 的空台面）：松柏成行
    S.courtTree(sx * 50.5, YB, -44, 'pine', 10);
    S.courtTree(sx * 50.5, YB, -56, 'cypress', 8);
    S.courtTree(sx * 50.5, YB, -68, 'pine', 9);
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
  S.hall(0, g, 21, 180, { name: '宫门', w: 9, d: 6, bays: 3, roof: 'xieshan', ...GRY, plinth: 0.5, front: 'lattice', back: 'open', side: 'wall', colH: 3.4 });
  S.hall(0, g, -12, 180, { w: 20, d: 10, bays: 5, roof: 'xieshan', ...GRY, plinth: 0.8, porch: true, front: 'lattice', back: 'wall', side: 'wall', colH: 3.8, lanterns: true });
  for (const sx of [-1, 1]) S.hall(sx * 18, g, 4, sx < 0 ? 90 : 270, { w: 13, d: 7, bays: 5, roof: 'juanpeng', ...GRY, plinth: 0.5, front: 'window', back: 'wall', side: 'wall', colH: 3.2, plaque: false });
  S.slot('specimen_tree', -8, g, 6, { tag: 'pine', species: 'pine', size: 8 });
  S.slot('specimen_tree', 8, g, 6, { tag: 'locust', species: 'locust', size: 9 });
  return S;
}

/** 开放折线驳岸（外侧 = 远离 center） */
function revetOpen(kit, pts, yTop, center) { revetment(kit, pts, yTop, { open: true, center, step: 2.5 }); }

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
 * 西侧（第 3 轮按 ref5 重排）：单孔汉白玉拱桥移到前台一线（与水中左亭同一进深），
 * 东端落在前台西侧的青石码头（踏跺上前台），西端落在西岸的石砌廊基（沿岸堤）上。
 * 爬山廊：岗顶六角重檐亭 → 坡上方亭 → 堤北亭 → 桥头亭 → 尽端临水轩，由北向南，跌落廊随坡逐间跌落。
 * 西湾岸线、地形高度都在运行时查询（地形改动后自动适配）。
 */
function buildWest(engine, kit, S, cx, cz) {
  const A = S.arch;
  const YBR = 1.6;                                   // 桥头、码头、堤顶地坪
  const zB = cz + 53;                                // 桥轴（世界 z ≈ −377，前台南沿一线）
  // 西岸岸线：沿若干 z 向西找第一个陆地点
  const shoreX = (z) => { let x = cx - 100; while (waterSDF(x, z) < 0 && x > cx - 200) x -= 0.5; return x; };
  const xS = shoreX(zB);                             // 桥轴处西岸
  // ---- 沿岸堤（廊基）：从岸线向东伸入西湾约 18 m，青石条石驳岸，顶面园土
  const zN = cz - 2, zS = cz + 90;                   // 堤北、南端（世界 −432 … −340）
  const xE = xS + 25;                                // 堤东沿（离半岛西岸留约 12 m 水道）
  const dyke = [[xS - 8, zN], [xE - 4, zN], [xE, zN + 5], [xE, zS - 6], [xE - 5, zS], [xS - 8, zS]];
  revetment(kit, dyke, YBR, { style: 0, step: 2.2, yBot: -1.9 });
  fillPoly(kit, offsetPoly(dyke, -0.5), YBR - 0.06, 1);
  S.surfaces.push({ poly: dyke, y: YBR - 0.06 });
  engine.footprints.addPath([...dyke, dyke[0]], 2.4, 'fuhai-revet');
  for (let z = zN + 4; z < zS - 2; z += 4) engine.footprints.addRect((xS - 8 + xE) / 2, z, (xE - xS + 8) / 2, 2, 0, 'fuhai-island');

  // ---- 拱桥：堤东沿 → 码头
  const span = 22, bw = 4.2;
  const xm = xE + span / 2 - 0.6;
  if (A) {
    const g = A.ARCH.buildBridge({ type: 'arch1', span, width: bw, rise: 4.6, material: 'marble', waterY: -YBR, detail: engine.quality.detail, rng: engine.rng('fanghu-bridge') });
    A.ARCH.placeOnSite(engine, g, [xm, YBR, zB], 180);
    g.userData.fhBoth = true; S.groups.push(g);
  }
  engine.footprints.addPath([[xm - span / 2 - 2.5, zB], [xm + span / 2 + 2.5, zB]], 3.2, 'fuhai-bridge');
  // ---- 码头：桥东端 → 前台西端（前台局部 x −66），青石驳岸，踏跺上前台
  const xFT = cx - 66;
  const pier = [[xm + span / 2 - 0.8, zB - 6.5], [xFT + 0.2, zB - 6.5], [xFT + 0.2, zB + 4.5], [xm + span / 2 - 0.8, zB + 4.5]];
  revetment(kit, pier, YBR, { style: 0, step: 2.0, yBot: -1.9 });
  fillPoly(kit, offsetPoly(pier, -0.55), YBR, 2);
  S.surfaces.push({ poly: pier, y: YBR });
  engine.footprints.addRect((pier[0][0] + pier[1][0]) / 2, zB - 1, (pier[1][0] - pier[0][0]) / 2, 5.5, 0, 'fuhai-revet');
  stairs(kit, xFT, zB - 1, -Math.PI / 2, 3.2, 2.6, YBR, { cheeks: true });
  // 码头南沿：系船石阶 + 小舟
  stairs(kit, (pier[0][0] + xFT) / 2 + 3, zB + 4.5, 0, 3.2, YBR, -0.05, { cheeks: true });
  (engine.slots.boat ||= []).push({ pos: [(pier[0][0] + xFT) / 2 + 4, 0, zB + 14], facing: 80, size: 6, kind: 'skiff', tag: 'boat', site: S.name });

  // ---- 爬山廊节点（由北向南）
  // 第 5 轮（ref5 左侧显眼的折线）：爬山廊从西岸亭继续向北上土岗，沿岗脊三折上到岗顶六角重檐亭，
  // 全长约 130 m、升高约 13 m；'turn' 为不设亭的折点（廊身搭交 / 跌落相接）。节点坐标相对方壶中心，
  // 地坪全部运行时按 heightAt 取（岗形改了也不悬空、不插坡）。
  const PAV = 5.0, PH = 0.55;            // 亭柱距、亭台高
  const RP = PAV / 2 + 1.9;              // 亭台半宽
  const xDyke = (xS + xE) / 2 + 1;       // 堤上廊中线
  const nodes = [
    // 第 6 轮（r5 缺口 1：陡坡上亭台一侧露出 4–5 m 高的虎皮石台帮）：岗上三亭挪到台座范围内地形高差最小处
    // （按 heightAt 扫 ±10 m，台座 8.8 m 见方内高差 2.4 / 4.1 / 1.2 m → 1.3 / 0.9 / 0.5 m）；
    // 原岗脊南坡的第四座亭（坡降 5 m）改为不设亭的折点，廊身在这里跌落而下。
    { p: [cx - 131, cz - 173], kind: 'pav', sides: 6, name: '翠微亭', hill: true },   // 岗顶
    { p: [cx - 154, cz - 154], kind: 'turn', hill: true },
    { p: [cx - 150, cz - 127], kind: 'pav', single: true, hill: true },
    { p: [cx - 155, cz - 106], kind: 'turn', hill: true },
    { p: [cx - 129, cz - 81], kind: 'pav', single: true, hill: true },
    { p: [cx - 135, cz - 60], kind: 'turn', hill: true },
    { p: [shoreX(cz - 30) - 9, cz - 30], kind: 'pav' },
    { p: [xDyke - 1, cz + 8], kind: 'pav', flat: true },
    { p: [xDyke + 0.5, cz + 31], kind: 'pav', flat: true },
    { p: [xE - RP - 2.6, zB], kind: 'pav', flat: true },
    { p: [xDyke - 1, cz + 80], kind: 'hall' },
  ];
  const ground = (x, z, r) => {
    let lo = 1e9, hi = -1e9;
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, -r * 0.7]]) {
      const h = Math.max(heightAt(x + dx, z + dz), YBR - 0.06); lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    return [lo, hi];
  };
  for (const nd of nodes) {
    const [x, z] = nd.p;
    if (nd.kind === 'turn') { nd.r = 0; continue; }
    if (nd.name === '翠微亭') {
      // 岗顶亭：朝机位一侧再让出一片（镜头 5 里亭子正落在顶边树冠之间）
      const l = Math.hypot(SHOT5_POS[0] - x, SHOT5_POS[2] - z);
      engine.footprints.addCircle(x + (SHOT5_POS[0] - x) / l * 9, z + (SHOT5_POS[2] - z) / l * 9, 11, 'fuhai-clear');
    } else if (nd.hill && nd.kind === 'pav') {
      // 第 6 轮：岗上其余亭（空地带收窄后，树冠开始压到亭顶）朝机位一侧让出 r = 8 m
      const l = Math.hypot(SHOT5_POS[0] - x, SHOT5_POS[2] - z);
      engine.footprints.addCircle(x + (SHOT5_POS[0] - x) / l * 7, z + (SHOT5_POS[2] - z) / l * 7, 8, 'fuhai-clear');
    }
    if (nd.kind === 'pav') {
      const [lo, hi] = ground(x, z, RP);
      // 台面：坡地上取台座范围地形高点（一侧露出虎皮石台帮）；堤上的亭与桥头同高
      const y = nd.flat ? Math.max(YBR + 0.25, hi + 0.1) : hi + 0.15;
      nd.r = RP; nd.y = y;
      const P = [[x - RP, z - RP], [x + RP, z - RP], [x + RP, z + RP], [x - RP, z + RP]];
      revetment(kit, P, y, { style: 1, step: 2.0, yBot: lo - 0.6, batter: 0.05, capH: 0.22 });
      fillPoly(kit, offsetPoly(P, -0.5), y, 2);
      S.surfaces.push({ poly: P, y });
      S.hallWorld(x, y, z, 90, { name: nd.name, w: nd.sides === 6 ? 4.2 : PAV, d: PAV, bays: 1, roof: 'cuanjian', sides: nd.sides ?? 4, double: !nd.single, tile: TILE.gray, trim: TILE.green, plinth: PH, front: 'open', back: 'open', side: 'open', rail: false, colH: 3.1, steps: false, plaque: false });
      if (nd === nodes[9]) { stairs(kit, x + RP, zB, Math.PI / 2, 3.6, y, YBR, { cheeks: true }); fillPoly(kit, [[x + RP, zB - 2.6], [xE - 0.4, zB - 2.6], [xE - 0.4, zB + 2.6], [x + RP, zB + 2.6]], YBR + 0.01, 2); }
    } else {
      // 尽端临水轩（面东朝湖，ref5 左下的卷棚敞轩），坐汉白玉台
      const y = YBR + 0.45;
      nd.r = 6; nd.y = y;
      const P = [[x - 7.5, z - 5.5], [x + 7.5, z - 5.5], [x + 7.5, z + 5.5], [x - 7.5, z + 5.5]];
      terrace(kit, P, y, YBR - 0.3, { xumi: false, paveKind: 0, rim: 0.4 });
      S.surfaces.push({ poly: P, y });
      S.hallWorld(x, y, z, 90, { name: '临水轩', w: 10, d: 7, bays: 3, roof: 'juanpeng', tile: TILE.gray, trim: TILE.green, plinth: 0.35, front: 'lattice', back: 'wall', side: 'window', colH: 3.1 });
      stairs(kit, x + 7.5, z, Math.PI / 2, 3.2, y, YBR - 0.06, { cheeks: true });
    }
  }
  // 廊段：相邻两座亭（台）之间为一段，中间可夹 'turn' 折点；端点退到亭台/轩台边。
  // 地坪：两端为亭台面，中间每约 4.5 m 一个折点，取其前后半段内（含两侧檐柱位）的地形最高点 + 0.15 m，
  // 且最多高出该值 0.6 m（第 5 轮：岗脊起伏处随地形起落，不再按两端直线架空）；坡陡则用跌落廊（每间水平）。
  const FH = 0.35;
  const [camX, , camZ] = SHOT5_POS;
  const anchors = nodes.map((nd, i) => (nd.kind === 'turn' ? -1 : i)).filter((i) => i >= 0);
  for (let r = 0; r < anchors.length - 1; r++) {
    const ia = anchors[r], ib = anchors[r + 1];
    const run = nodes.slice(ia, ib + 1);
    const hill = run.every((nd) => nd.hill);
    const P0 = run[0].p, P1 = run[1].p, Q0 = run[run.length - 2].p, Q1 = run[run.length - 1].p;
    const dirOf = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const u0 = dirOf(P0, P1), u1 = dirOf(Q0, Q1);
    const ra = run[0].r / Math.max(Math.abs(u0[0]), Math.abs(u0[1])), rb = run[run.length - 1].r / Math.max(Math.abs(u1[0]), Math.abs(u1[1]));
    const pa = [P0[0] + u0[0] * ra, P0[1] + u0[1] * ra], pb = [Q1[0] - u1[0] * rb, Q1[1] - u1[1] * rb];
    const legs = [pa, ...run.slice(1, -1).map((nd) => nd.p), pb];
    const ya = run[0].y + PH - FH, yb = run[run.length - 1].y + PH - FH;
    let total = 0;
    for (let k = 0; k < legs.length - 1; k++) total += Math.hypot(legs[k + 1][0] - legs[k][0], legs[k + 1][1] - legs[k][1]);
    const pts = [[pa[0] - u0[0] * 0.4, ya, pa[1] - u0[1] * 0.4]];
    const turnIdx = [];
    let acc = 0;
    for (let k = 0; k < legs.length - 1; k++) {
      const a = legs[k], b = legs[k + 1];
      const Lr = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ux = (b[0] - a[0]) / Lr, uz = (b[1] - a[1]) / Lr;
      const nSub = Math.max(1, Math.round(Lr / 4.5));
      const last = k === legs.length - 2;
      for (let j = 1; j <= (last ? nSub - 1 : nSub); j++) {
        const t = j / nSub, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
        let need = YBR - 0.06 + 0.1 - FH;
        for (let q = -2; q <= 2; q++) {
          // 折点处（j = nSub）两侧都查：本段末与下一段起点一样处理（半段窗口）
          const tq = Math.min(1, Math.max(0, t + (q / 4) / nSub)), qx = a[0] + (b[0] - a[0]) * tq, qz = a[1] + (b[1] - a[1]) * tq;
          for (const o of [-1.3, 0, 1.3]) need = Math.max(need, heightAt(qx - uz * o, qz + ux * o) + 0.15 - FH);
        }
        // 折点：下一段的起始半段也要压得住，按半径 2.2 m 一圈补查
        if (j === nSub) for (let q = 0; q < 8; q++) need = Math.max(need, heightAt(x + 2.2 * Math.cos(q * 0.785), z + 2.2 * Math.sin(q * 0.785)) + 0.15 - FH);
        const lin = ya + (yb - ya) * ((acc + Lr * t) / total);
        if (j === nSub && !last) turnIdx.push(pts.length);
        pts.push([x, Math.max(need, Math.min(lin, need + 0.6)), z]);
      }
      acc += Lr;
    }
    pts.push([pb[0] + u1[0] * 0.4, yb, pb[1] + u1[1] * 0.4]);
    levelTurns(pts, turnIdx, FH, YBR);
    let steep = false;
    for (let k = 0; k < pts.length - 1; k++) {
      const h = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][2] - pts[k][2]);
      if (Math.abs(pts[k + 1][1] - pts[k][1]) / Math.max(0.5, h) > 0.06) steep = true;
    }
    if (A) {
      // 镜头 5 里廊离机位 150 m 以上：挂落、坐凳棂格看不出，用远景 LOD（色板棂格）省三角形
      const g = A.archCorridor(pts, { d: 2.6, colH: 2.7, tile: TILE.gray, trim: TILE.green, plinth: FH, columnColor: 'red', stepped: steep }, { ...S.archCtx(), lod: 'far' });
      A.ARCH.placeOnSite(engine, g, [0, 0, 0], 180);
      g.userData.fhBoth = true; S.groups.push(g);
    }
    engine.footprints.addPath(legs, 2.4, 'fuhai-gallery');
    for (let k = 0; k < pts.length - 1; k++) corridorFooting(kit, [pts[k][0], pts[k][2]], [pts[k + 1][0], pts[k + 1][2]], pts[k][1], pts[k + 1][1], 1.75);
    for (let k = 0; k < legs.length - 1; k++) {
      const a = legs[k], b = legs[k + 1];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      // 岗上各段：植被让出朝机位一侧（镜头 5 俯看，廊前的树冠会把廊身盖住），树种在背机位一侧；
      // 岸边各段沿用第 3 轮做法（廊东侧临湖留空、西侧点树）
      let ox = 1, oz = 0;
      if (hill) { const l = Math.hypot(camX - mx, camZ - mz); ox = (camX - mx) / l; oz = (camZ - mz) / l; }
      const wx = mx - ox * 7.5, wz = mz - oz * 7.5;
      const sp = ['pine', 'peach', 'pine', 'cypress'][(r + k) % 4];
      const gy = Math.max(heightAt(wx, wz), S.surfaces.some((q) => pointInPoly(wx, wz, q.poly)) ? YBR - 0.06 : -9);
      if (waterSDF(wx, wz) > 2 || gy > 1) (engine.slots.specimen_tree ||= []).push({ pos: [wx, gy, wz], tag: sp, species: sp, size: sp === 'peach' ? 5 : 10, site: S.name });
      // 廊与机位之间留空（不让植被散布遮住镜头 5 里的爬山廊）
      // 第 6 轮（r5 缺口 2：让出的林间空地偏宽）：岗上空地带由距廊 1–19 m 收为 1.5–16.5 m，树冠更贴近廊身
      const off = hill ? 9 : 6.5;
      engine.footprints.addPath([[a[0] + ox * off, a[1] + oz * off], [b[0] + ox * off, b[1] + oz * off]], hill ? 7.5 : 4.5, 'fuhai-clear');
    }
  }
  // 堤上点景：廊西侧湖石、桃花（ref5 廊边粉桃）、临水垂柳
  const dz = [[xS - 3, cz + 22, 'peach', 5], [xS - 2, cz + 44, 'pine', 9], [xS - 3, cz + 66, 'peach', 5.5], [xE - 2, cz + 94, 'willow', 10], [xS - 4, cz + 2, 'willow', 10]];
  for (const [x, z, k, h] of dz) (engine.slots.specimen_tree ||= []).push({ pos: [x, Math.max(YBR - 0.06, heightAt(x, z)), z], tag: k, species: k, size: h, site: S.name });
  for (const [x, z, h] of [[xS - 1, cz + 30, 1.6], [xS, cz + 58, 1.3], [xE - 1.5, cz + 16, 1.1]]) (engine.slots.rock ||= []).push({ pos: [x, Math.max(YBR - 0.06, heightAt(x, z)), z], tag: 'rock', kind: 'group', size: h, site: S.name, facing: 90 });
}

/**
 * 第 6 轮补做（r5/r6 已知缺口：爬山廊跌落处两个山面没有做转角搭交）：arch-cn 跌落廊在折点两侧两间地坪相同时才按
 * 角平分面搭交（miter，外角成戗、内角窝角沟），否则两间各出山面、在转角处互相插穿或露出楔形缺口。
 * 这里把每个折点前后各一间（约 3 m）拉平成同一地坪：删去离折点 4 m 以内的原分点，在折点前后 3 m 处各补一点，
 * 三点同高（取三间范围内地形最高点 + 0.15 m，且不低于折点原高），跌落改在补点之外发生。pts 原地修改。
 */
function levelTurns(pts, turnIdx, FH, YBR) {
  const D = 3.0;
  const needAt = (x, z, ux, uz) => {
    let n = YBR - 0.06 + 0.1 - FH;
    for (const s of [-1.5, -0.75, 0, 0.75, 1.5]) for (const o of [-1.3, 0, 1.3]) n = Math.max(n, heightAt(x + ux * s - uz * o, z + uz * s + ux * o) + 0.15 - FH);
    return n;
  };
  for (const k0 of [...turnIdx].sort((a, b) => b - a)) {
    let k = k0;
    const T = pts[k];
    const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; };
    const ui = dir(pts[k - 1], T), uo = dir(T, pts[k + 1]);
    const dist = (p) => Math.hypot(p[0] - T[0], p[2] - T[2]);
    // 折点后：删去 4 m 以内的分点（末点是亭台口，不删）
    while (k + 1 < pts.length - 1 && dist(pts[k + 1]) < D + 1.0) pts.splice(k + 1, 1);
    // 折点前：同上（首点不删）
    while (k - 1 > 0 && dist(pts[k - 1]) < D + 1.0) { pts.splice(k - 1, 1); k--; }
    const dB = Math.min(D, dist(pts[k + 1]) - 0.8), dA = Math.min(D, dist(pts[k - 1]) - 0.8);
    if (dA < 1.5 || dB < 1.5) continue;   // 腿太短：保持原样
    const a = [T[0] - ui[0] * dA, 0, T[2] - ui[1] * dA], b = [T[0] + uo[0] * dB, 0, T[2] + uo[1] * dB];
    const y = Math.max(T[1], needAt(a[0], a[2], ui[0], ui[1]), needAt(b[0], b[2], uo[0], uo[1]), needAt(T[0], T[2], ui[0], ui[1]));
    a[1] = b[1] = T[1] = y;
    pts.splice(k + 1, 0, b);
    pts.splice(k, 0, a);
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
