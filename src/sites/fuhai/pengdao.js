// 蓬岛瑶台：福海湖心一大两小三岛（ref4）。
// 大岛：青石驳岸 + 沿岸条石甬路；南面临水宫门（踏跺直下水面）与左右配房组成前排，院内正殿七间、
//   东侧二层配楼、西侧高台露台（红栏杆、小亭）、后殿；东端垂柳。
// 西北小岛"北岛玉宇"：白粉墙小院 + 三间灰瓦房，经曲桥与大岛相连。
// 东小岛"瀛海仙山"：重檐六角亭、湖石、垂柳，经平桥相连。
import * as L from '../../world/layout.js';
import { Site } from './ctx.js';
import { revetment, roundRect, fillPoly, offsetPoly, terrace, balustrade, stairs, flatBridge, zigzagBridge, densify, pointInPoly, signedArea, railStairs, splitAt } from './masonry.js';
import { TILE, WALL, TIMBER } from './mats.js';
import { boxAt } from './roof.js';
import { waterSDF } from '../../world/heightfield.js';

const GREEN = { tile: TILE.green, trim: TILE.yellow };   // 主体：绿琉璃黄剪边（正殿、宫门、畅襟楼）
const GREEN2 = { tile: TILE.green, trim: TILE.green };   // 前排配房：纯绿琉璃（ref4 前排屋面为橄榄绿）
const GREY = { tile: TILE.gray, trim: TILE.green };      // 附属：灰瓦绿剪边

/** 岛：驳岸 + 沿岸甬路环带（内缘小台阶下到岛内园地） */
function islandEdge(site, outlineW, yTop, o = {}) {
  const kit = site.kit;
  const pts = revetment(kit, outlineW, yTop, { style: o.style ?? 0, step: 2.0 });
  const inner = offsetPoly(outlineW, -(o.ring ?? 2.6));
  const capIn = offsetPoly(outlineW, -0.55); // 压面石内沿（环带从这里开始，避免与压面石顶面重叠闪烁）
  // 环带：外缘 yTop，内缘同高，再以条石立面落到岛内地面
  const mb = kit.b('ground');
  const n = outlineW.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = capIn[i], b = capIn[j], c = inner[j], d = inner[i];
    const base = mb.count;
    for (const p of [a, b, c, d]) mb.v(p[0], yTop, p[1], 0, 1, 0, [p[0], p[1], 0, 2]);
    // 朝上：按叉积定绕序
    const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (cr < 0) mb.q(base, base + 1, base + 2, base + 3); else mb.q(base, base + 3, base + 2, base + 1);
  }
  // 内缘立面（落到 yTop - 0.7，埋入地形）
  const R = kit.b('revet');
  let u = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = inner[i], b = inner[j];
    const L2 = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = (b[1] - a[1]) / L2, nz = -(b[0] - a[0]) / L2;
    // 朝岛内（远离驳岸）：检查中心方向
    const cx = o.center[0] - (a[0] + b[0]) / 2, cz = o.center[1] - (a[1] + b[1]) / 2;
    const s = nx * cx + nz * cz > 0 ? 1 : -1;
    const P = [[a[0], yTop - 0.75, a[1]], [b[0], yTop - 0.75, b[1]], [b[0], yTop, b[1]], [a[0], yTop, a[1]]];
    const base = R.count;
    const aux = [[u, 0.75, 1, 0], [u + L2, 0.75, 1, 0], [u + L2, 0, 1, 0], [u, 0, 1, 0]];
    for (let k = 0; k < 4; k++) R.v(P[k][0], P[k][1], P[k][2], nx * s, 0, nz * s, aux[k]);
    // 绕序：法线 = (b-a) × up = (-(bz-az), 0, bx-ax)·…，与 s 方向一致时用正序
    const fx = -(b[1] - a[1]), fz = b[0] - a[0];
    if ((fx * nx + fz * nz) * s > 0) R.q(base, base + 1, base + 2, base + 3); else R.q(base, base + 3, base + 2, base + 1);
    u += L2;
  }
  // 岛内园地：整片草地盖住地形（岛内地形在岸线附近有落差），略低于环带
  fillPoly(kit, inner, yTop - 0.42, 1);
  // 占地：驳岸一圈（让 rockery 跳过这里的自然驳岸），水生植物也会避开
  site.engine.footprints.addPath([...outlineW, outlineW[0]], 3.2, 'fuhai-revet');
  return { pts, inner };
}

export function buildPengdao(engine, kit) {
  const [ix, iz, r] = L.PENGDAO_YAOTAI.islands[0];
  const S = new Site(engine, kit, [ix, iz], 0, '蓬岛瑶台');
  const Y = 1.6;                 // 驳岸顶 / 甬路
  const YC = 1.78;               // 院落铺地
  const YG = 1.1;                // 东部园地（自然岸）草地（略低于院落台内草地 1.18，免得重叠处闪烁）
  // 第 3 轮按 ref4：大岛西、中部为规整驳岸的院落台（x −44.6 … 14.6），东半部是自然岸的垂柳园地。
  const hz = r * 0.9 + 1.6;      // 南北半深（驳岸外皮）
  const fx0 = -44.6, fx1 = 14.6; // 院落台东西界（局部）
  const fcx = (fx0 + fx1) / 2, fhx = (fx1 - fx0) / 2;
  const outline = roundRect(ix + fcx, iz, fhx, hz, 9, 4);
  islandEdge(S, outline, Y, { center: [ix + fcx, iz] });
  S.surface(outline.map(([x, z]) => [x - ix, z - iz]), Y);
  S.fpPoly(outline.map(([x, z]) => [x - ix, z - iz]), 'fuhai-island', 6);
  // ---- 东部园地：外缘贴着地形岛岸（圆角矩形 42 × 37.8，r 12）略向外、带起伏；草坡入水，湖石散置
  const lobe = naturalLobe(ix, iz, r, engine.rng('pengdao-lobe'));
  fillPoly(kit, lobe, YG, 1);
  // 岸：虎皮乱石护坡（大收分、低压面），外缘再由 shoreDress 压黄石、太湖石成组
  revetment(kit, lobe.filter(([x]) => x - ix > 3.5), YG + 0.06, { open: true, center: [ix + 20, iz], style: 1, yBot: -1.4, batter: 0.42, capH: 0.1, capW: 0.35, step: 2.0 });
  S.surfaces.push({ poly: lobe, y: YG });
  S.fpPoly(lobe.map(([x, z]) => [x - ix, z - iz]), 'fuhai-island', 6);
  engine.footprints.addPath([...lobe.filter(([x]) => x - ix > 8)], 2.2, 'fuhai-revet');
  stairs(kit, ...S.w(fx1, 2), Math.PI / 2, 3.2, Y, YG, { cheeks: true });

  // ---------------- 院落台（低台基，方砖铺地）
  const court = [[-41, -33], [11, -33], [11, 34.5], [-41, 34.5]];
  terrace(kit, S.wp(court), YC, 1.0, { xumi: false, paveKind: 0, paveAng: 0.7854, rim: 0.45 });
  S.surface(court, YC);
  const GX = -11;                // 宫门、码头中线（ref4 踏跺在前排偏左）

  // ---------------- 前排：宫门 + 配房 + 转角房
  S.hall(GX, YC, 29, 180, { name: '蓬岛瑶台', w: 13, d: 7.5, bays: 5, roof: 'xieshan', ...GREEN, plinth: 0.55, front: 'lattice', back: 'lattice', side: 'wall', colH: 3.6, beasts: 3, lanterns: true });
  S.hall(-25.5, YC, 29.5, 180, { w: 16, d: 6.5, bays: 5, roof: 'juanpeng', ...GREEN2, plinth: 0.4, steps: false, front: 'window', back: 'window', side: 'wall', colH: 3.1, plaque: false });
  S.hall(-37.25, YC, 27.5, 180, { w: 7.5, d: 10, bays: 3, roof: 'xieshan', ...GREEN2, plinth: 0.45, steps: false, front: 'window', back: 'wall', side: 'window', colH: 3.2, plaque: false });
  S.hall(2.75, YC, 29.5, 180, { w: 14.5, d: 6.5, bays: 5, roof: 'juanpeng', ...GREEN2, plinth: 0.4, steps: false, front: 'window', back: 'window', side: 'wall', colH: 3.1, plaque: false });
  // ---------------- 正殿（七间，前廊）
  S.hall(-15, YC, -5, 180, { name: '镜中阁', w: 22, d: 12, bays: 7, roof: 'xieshan', ...GREEN, plinth: 1.1, porch: true, front: 'lattice', back: 'window', side: 'wall', colH: 4.1, beasts: 5, lanterns: true });
  // 后殿（卷棚）与后院西厢
  S.hall(-15, YC, -26, 180, { w: 23, d: 8, bays: 7, roof: 'juanpeng', ...GREY, plinth: 0.5, front: 'window', back: 'wall', side: 'wall', colH: 3.3 });
  S.hall(-35.5, YC, -24, 90, { w: 9, d: 6.5, bays: 3, roof: 'juanpeng', ...GREY, plinth: 0.4, front: 'window', back: 'wall', side: 'wall', colH: 3.0, plaque: false });
  // ---------------- 东配楼（二层，面西；东面临柳园）
  S.hall(5, YC, 8, 270, { name: '畅襟楼', w: 15, d: 8.5, bays: 5, stories: 2, roof: 'xieshan', ...GREEN, plinth: 0.5, front: 'lattice', back: 'window', side: 'wall', wall: WALL.brick, colH: 3.3, setback: 0.5 });
  S.hall(5, YC, -16, 270, { w: 9, d: 7, bays: 3, roof: 'juanpeng', ...GREY, plinth: 0.4, front: 'window', back: 'wall', side: 'wall', colH: 3.0, plaque: false });
  // ---------------- 西侧高台露台（红栏杆）+ 小方亭
  const YT = 3.3;
  const ter = [[-41, -13], [-29, -13], [-29, 19], [-41, 19]];
  terrace(kit, S.wp(ter), YT, YC - 0.2, { xumi: true, paveKind: 0, rim: 0.5 });
  S.surface(ter, YT);
  const terW = S.wp([[-40.7, -12.7], [-29.3, -12.7], [-29.3, 0.5], [-29.3, 4.5], [-29.3, 18.7], [-40.7, 18.7]]);
  balustrade(kit, [...terW], YT, { closed: true, wood: true, h: 0.95, skipSeg: (i) => i === 2 });
  stairs(kit, ...S.w(-29, 2.5), Math.PI / 2, 3.6, YT, YC, { cheeks: true });
  S.hall(-35, YT, 8, 180, { name: '自得亭', w: 5, d: 5, bays: 1, roof: 'cuanjian', sides: 4, ...GREEN, plinth: 0.3, front: 'open', back: 'open', side: 'open', rail: true, colH: 3.0, steps: false, plaque: false });
  // ---------------- 抄手游廊（宫门两侧 → 正殿两侧）
  S.gallery([-21.6, 24.6], [-21.6, 3.6], YC, { ...GREY });
  S.gallery([-2.2, 24.6], [-2.2, 3.6], YC, { ...GREY });

  // ---------------- 南面码头（第 3 轮放大）：宫门前汉白玉月台伸入水中，正面大踏跺、两侧小踏跺，垂带栏杆
  stairs(kit, ...S.w(GX, 34.5), 0, 6, YC, Y, { cheeks: false });
  {
    const PZ0 = hz - 0.3, PZ1 = hz + 6.5, PW = 9;
    const P = [[GX - PW, PZ0], [GX + PW, PZ0], [GX + PW, PZ1], [GX - PW, PZ1]];
    terrace(kit, S.wp(P), Y, -1.6, { xumi: true, paveKind: 0, rim: 0.5 });
    S.surface(P, Y);
    S.fpPoly(P, 'fuhai-terrace', 3);
    engine.footprints.addRect(...S.w(GX, (PZ0 + PZ1) / 2 + 3), PW + 2, 7, 0, 'pier');
    const ring = S.wp([[GX - PW + 0.3, PZ0 + 0.4], [GX - PW + 0.3, PZ1 - 0.3], [GX + PW - 0.3, PZ1 - 0.3], [GX + PW - 0.3, PZ0 + 0.4]]);
    balustrade(kit, splitAt(ring, [[S.w(GX, PZ1 - 0.3), 5.4], [S.w(GX - PW + 0.3, (PZ0 + PZ1) / 2 + 0.6), 2.0], [S.w(GX + PW + -0.3, (PZ0 + PZ1) / 2 + 0.6), 2.0]]), Y, { segments: true });
    railStairs(kit, ...S.w(GX, PZ1), 0, 9.6, Y, 0.05);
    railStairs(kit, ...S.w(GX - PW, (PZ0 + PZ1) / 2 + 0.6), -Math.PI / 2, 3.0, Y, 0.05);
    railStairs(kit, ...S.w(GX + PW, (PZ0 + PZ1) / 2 + 0.6), Math.PI / 2, 3.0, Y, 0.05);
    // 系船石桩
    for (const sx of [-1, 1]) for (const dz of [1.6, 4.6]) {
      const [X, Z] = S.w(GX + sx * (PW + 0.35), PZ0 + dz);
      const mb = kit.b('marble'); mb.push(); mb.translate(X, 0, Z); boxAt(mb, 0, 0.55, 0, 0.36, 1.1, 0.36, [0.1, 0.5, 0.3, 0]); mb.pop();
    }
    S.slot('lantern', GX - 4.2, Y, PZ0 + 1.2, { kind: 'stone', size: 1.6 });
    S.slot('lantern', GX + 4.2, Y, PZ0 + 1.2, { kind: 'stone', size: 1.6 });
    // 码头泊船：画舫靠东侧、两只小舟靠西侧与前方
    S.slot('boat', GX + PW + 7, 0, PZ0 + 3.5, { facing: 0, size: 11, kind: 'pleasure' });
    S.slot('boat', GX - PW - 4.5, 0, PZ0 + 4, { facing: 175, size: 6.5, kind: 'skiff' });
    S.slot('boat', GX - 6, 0, PZ1 + 9, { facing: 100, size: 6, kind: 'skiff' });
  }

  // ---------------- 院内点景
  for (const [x, z, k] of [[-19, 16, 'pine'], [-3, 16, 'pine'], [-22, 7, 'peach'], [-7.5, 6, 'cypress']]) S.courtTree(x, YC, z, k, k === 'pine' ? 9 : 6);
  S.slot('urn', GX - 4.5, YC, 10, { kind: 'incense', size: 1.6 }); S.slot('urn', GX + 4.5, YC, 10, { kind: 'incense', size: 1.6 });
  S.slot('rock', GX, YC, 20.5, { kind: 'peak', size: 2.8 });
  // 西北角老松、西南垂柳
  for (const [x, z, k, h] of [[-43, -31, 'pine', 10], [-44, 25, 'willow', 9], [-25, -36.5, 'pine', 8], [-2, -36.8, 'willow', 9]]) S.slot('specimen_tree', x, Y - 0.42, z, { tag: k, species: k, size: h });
  for (const [x, z, h] of [[-43.5, 33, 1.8], [-43, -18, 1.6]]) S.slot('rock', x, Y - 0.42, z, { kind: 'group', size: h });
  shoreDress(engine, S, outline.filter(([x]) => x - ix < fx1 - 4), Y - 0.42, [ix + fcx, iz], [[ix + GX, iz + hz, 11], [ix - 28, iz - hz, 4], [ix + fx1, iz + 2, 4]], 'pengdao-shore', 1, true);
  // ---- 东部柳园（ref4 右半：成片垂柳、杂以桃杏，岸边湖石）
  {
    const rng = engine.rng('pengdao-willows');
    const trees = [];
    const inner = offsetPoly(lobe, -1.8);
    // 抖动网格（间距约 6.5 m），随机去掉约四分之一，留出几处草地空当
    for (let gx = 17.5; gx < 44; gx += 6.5) for (let gz = -35; gz < 36; gz += 6.2) {
      const x = gx + rng.range(-2, 2) + ((gz / 6.2) & 1) * 3.2, z = gz + rng.range(-2, 2);
      if (rng.chance(0.24)) continue;
      if (!pointInPoly(ix + x, iz + z, inner)) continue;
      if (Math.hypot(x - 42, z - 16) < 5) continue; // 平桥桥头
      trees.push([x, z]);
    }
    trees.forEach(([x, z], i) => {
      const k = i % 6 === 5 ? 'peach' : i % 9 === 4 ? 'locust' : 'willow';
      S.slot('specimen_tree', x, YG, z, { tag: k, species: k, size: k === 'peach' ? rng.range(4.5, 6) : rng.range(10, 13.5) });
    });
    for (const [x, z, h] of [[28, -6, 2.4], [24, 20, 1.8], [33, -24, 2.0]]) S.slot('rock', x, YG, z, { kind: 'group', size: h });
    shoreDress(engine, S, lobe.filter(([x]) => x - ix > 15), YG, [ix + 26, iz], [[ix + 42, iz + 16, 4.5]], 'pengdao-lobe-shore', 1.6, true);
  }

  // ============ 西北小岛：北岛玉宇
  const [nx, nz, nr] = L.PENGDAO_YAOTAI.islands[1];
  const N = new Site(engine, kit, [nx, nz], 0, '北岛玉宇');
  const circ = (cx, cz, R, n, seed) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const rr = R * (1 + 0.035 * Math.sin(a * 3 + seed) + 0.02 * Math.sin(a * 5 + seed * 2));
    return [cx + Math.cos(a) * rr, cz + Math.sin(a) * rr];
  });
  const nOut = circ(nx, nz, nr + 1.6, 28, 1.3);
  islandEdge(N, nOut, Y, { center: [nx, nz], ring: 1.8 });
  N.surface(nOut.map(([x, z]) => [x - nx, z - nz]), Y);
  N.fpPoly(nOut.map(([x, z]) => [x - nx, z - nz]), 'fuhai-island', 4);
  // 小院坐在虎皮石高台上（ref4：北岛地势高起，湖石环抱，踏跺上下）
  const YN = YC + 1.25;
  const nCourt = [[-7.5, -7], [7.5, -7], [7.5, 6.5], [-7.5, 6.5]];
  revetment(kit, N.wp(nCourt), YN, { style: 1, step: 2.0, yBot: Y - 0.9, batter: 0.06, capH: 0.24 });
  fillPoly(kit, offsetPoly(N.wp(nCourt), -0.5), YN, 0);
  N.surface(nCourt, YN);
  stairs(kit, ...N.w(0, 6.5), 0, 2.4, YN, Y - 0.42, { cheeks: true });
  N.hall(0, YN, -2.2, 180, { name: '北岛玉宇', w: 10, d: 6, bays: 3, roof: 'juanpeng', tile: TILE.gray, plinth: 0.45, front: 'lattice', back: 'wall', side: 'wall', wall: WALL.white, colH: 3.1 });
  // 白粉墙小院（南墙开月洞门）
  whiteWall(N, [[-7.0, 1.2], [-7.0, 6.0], [-1.6, 6.0]], YN, 2.1);
  whiteWall(N, [[1.6, 6.0], [7.0, 6.0], [7.0, 1.2]], YN, 2.1);
  moonGate(N, 0, 6.0, YN, 1.0, 2.1);
  for (const [x, z, h] of [[-8.6, 7.4, 1.6], [8.4, 7.6, 1.3], [-9, -6, 2.0], [9, -5, 1.7], [-3.5, -8.6, 1.4], [4, -8.4, 1.8]]) N.slot('rock', x, Y - 0.42, z, { kind: 'group', size: h });
  N.slot('specimen_tree', -4.5, YN, 4, { tag: 'pine', species: 'pine', size: 7 });
  N.slot('specimen_tree', 9.5, Y - 0.42, -6, { tag: 'pine', species: 'pine', size: 9 });
  N.slot('specimen_tree', -9.5, Y - 0.42, -5, { tag: 'locust', species: 'locust', size: 8 });
  N.slot('specimen_tree', 6, Y - 0.42, 10, { tag: 'peach', species: 'peach', size: 5 });
  N.slot('rock', 4.5, YN, 3.5, { kind: 'peak', size: 2.2 });
  N.slot('rock', -11, Y - 0.42, 6, { kind: 'group', size: 1.6 });
  shoreDress(engine, N, nOut, Y - 0.42, [nx, nz], [[nx + 4, nz + nr + 1.4, 4]], 'pengdao-n-shore', 0.6);

  // 曲桥：大岛北岸 → 小岛南岸
  const bA = S.w(-28, -hz + 0.2), bE = [nx + 4, nz + nr + 1.4];
  const zz = [bA, [bA[0] - 1, bA[1] - 4.5], [bA[0] - 10, bA[1] - 5.5], [bA[0] - 11.5, bA[1] - 10], [bE[0], bE[1]]];
  // 第 3 轮：岛间桥改用 arch-cn 曲桥（镂空卍字彩色木栏杆，arch r2 新增），不可用时退回自家石作
  if (S.arch) S.archAdd((ctx) => S.arch.ARCH.buildBridge({ type: 'zigzag', points: zz, width: 2.4, deckY: 1.25 - Y, rail: 'wood', railPattern: 'wan', detail: ctx.detail, lod: ctx.lod, rng: ctx.rng }), [0, Y, 0], 180);
  else zigzagBridge(kit, zz, 1.25, 2.4, { wood: true });
  engine.footprints.addPath([bA, [bA[0] - 1, bA[1] - 4.5], [bA[0] - 10, bA[1] - 5.5], [bA[0] - 11.5, bA[1] - 10], bE], 1.6, 'fuhai-bridge');

  // ============ 东小岛：瀛海仙山
  const [ex, ez, er] = L.PENGDAO_YAOTAI.islands[2];
  const E = new Site(engine, kit, [ex, ez], 0, '瀛海仙山');
  const eOut = circ(ex, ez, er + 1.6, 28, 4.1);
  islandEdge(E, eOut, Y, { center: [ex, ez], ring: 1.8, style: 1 });
  E.surface(eOut.map(([x, z]) => [x - ex, z - ez]), Y);
  E.fpPoly(eOut.map(([x, z]) => [x - ex, z - ez]), 'fuhai-island', 4);
  const hexR = 4.6;
  const hexTer = Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; return [1.5 + Math.cos(a) * hexR, 1 + Math.sin(a) * hexR]; });
  terrace(kit, E.wp(hexTer), 2.3, 1.0, { xumi: false, paveKind: 0, rim: 0.4 });
  E.surface(hexTer, 2.3);
  E.hall(1.5, 2.3, 1, 180, { name: '瀛海仙山', w: 4.2, d: 4.2, bays: 1, roof: 'cuanjian', sides: 6, double: true, ...GREEN, plinth: 0.2, front: 'open', back: 'open', side: 'open', rail: true, colH: 3.0, steps: false, plaque: false, finial: 0.55 });
  stairs(kit, ...E.w(1.5 - hexR * 0.87, 1), -Math.PI / 2, 2.4, 2.3, Y, { cheeks: false });
  for (const [x, z, k, h] of [[-8, -7, 'willow', 10], [8, -8, 'willow', 11], [9, 8, 'willow', 9], [-6, 9, 'peach', 5], [-10, 3, 'willow', 9]]) E.slot('specimen_tree', x, Y - 0.42, z, { tag: k, species: k, size: h });
  for (const [x, z, h] of [[-4, -9, 2.6], [10, -1, 1.8], [-2, 10, 2.0]]) E.slot('rock', x, Y - 0.42, z, { kind: 'group', size: h });
  E.slot('boat', 16, 0, 6, { facing: 0, size: 6, kind: 'skiff' });
  shoreDress(engine, E, eOut, Y - 0.42, [ex, ez], [[ex - er - 1.2, ez, 4]], 'pengdao-e-shore', 0.6);
  // 平桥：大岛东岸 → 东小岛西岸
  const eA = S.w(42, 16), eB = [ex - er - 1.2, ez];
  if (S.arch) S.archAdd((ctx) => S.arch.ARCH.buildBridge({ type: 'zigzag', points: [eA, eB], width: 2.6, deckY: 1.45 - Y, rail: 'wood', railPattern: 'wan', detail: ctx.detail, lod: ctx.lod, rng: ctx.rng }), [0, Y, 0], 180);
  else flatBridge(kit, eA, eB, 1.45, 2.6, { wood: true, span: 4 });
  stairs(kit, eA[0] + 0.2, eA[1], -Math.PI / 2, 2.4, 1.45, YG, { cheeks: false });
  engine.footprints.addPath([eA, eB], 1.8, 'fuhai-bridge');

  // ---- 福海湖面游船（ref4 未画，导演第 3 轮要求）：龙舟一、画舫二、小舟数只，只放在深水处
  for (const [x, z, f, sz, k] of [[842, -176, 100, 15, 'dragon'], [748, -18, 35, 11, 'pleasure'], [935, 30, 260, 10, 'pleasure'],
    [905, -128, 205, 6, 'skiff'], [705, -112, 150, 6, 'skiff'], [880, -250, 80, 6.5, 'skiff'], [700, 60, 20, 6, 'skiff']]) {
    if (waterSDF(x, z) > -10) continue;
    (engine.slots.boat ||= []).push({ pos: [x, 0, z], facing: f, size: sz, kind: k, tag: 'boat', site: '福海' });
  }
  return [S, N, E];
}

/**
 * 岛岸点缀：沿岸线内侧放湖石（lump）、灌木与花树（ref4 岛缘湖石、花木不规整）。
 * outlineW 世界坐标岸线；keep = [[x, z, r]] 留空处（踏跺、桥头）；density 0..2；
 * open = 开放折线；natural = 自然岸（湖石压在水边半入水、垂柳更多）
 */
function shoreDress(engine, site, outlineW, y, center, keep, label, density = 1, open = false) {
  const rng = engine.rng(label);
  const natural = open && density > 1.2;
  const pts = densify(outlineW, 6.5 / density, !open);
  for (let i = 0; i < pts.length; i++) {
    const [px, pz] = pts[i];
    if (keep.some(([x, z, r]) => Math.hypot(px - x, pz - z) < r)) continue;
    const dx = center[0] - px, dz = center[1] - pz, l = Math.hypot(dx, dz) || 1;
    const ux = dx / l, uz = dz / l;
    const t = rng.random();
    const S = engine.slots;
    if (natural) {
      // 自然岸：水边湖石成组（半入水），其后灌木、桃；垂柳由柳园统一布置
      const d = rng.range(-0.6, 1.2);
      const yel = rng.chance(0.6);
      (S.rock ||= []).push({ pos: [px + ux * d, 0.35 + d * 0.3, pz + uz * d], tag: 'rock', kind: yel ? 'yellow' : 'lump', size: yel ? rng.range(1.0, 1.7) : rng.range(0.9, 1.9), facing: rng.range(0, 360), site: site.name });
      if (t < 0.45) {
        const d2 = rng.range(2.4, 4.0);
        (S.specimen_tree ||= []).push({ pos: [px + ux * d2, y, pz + uz * d2], tag: 'shrub', species: 'shrub', size: rng.range(1.3, 2.2), site: site.name });
      } else if (t < 0.6) {
        const d2 = rng.range(3.0, 4.5);
        (S.specimen_tree ||= []).push({ pos: [px + ux * d2, y, pz + uz * d2], tag: 'peach', species: 'peach', size: rng.range(4, 5.5), site: site.name });
      }
      continue;
    }
    if (t < 0.45) {
      const d = rng.range(3.2, 4.2);
      (S.rock ||= []).push({ pos: [px + ux * d, y, pz + uz * d], tag: 'rock', kind: 'lump', size: rng.range(0.7, 1.5), facing: rng.range(0, 360), site: site.name });
    } else if (t < 0.8) {
      const d = rng.range(3.4, 4.6);
      (S.specimen_tree ||= []).push({ pos: [px + ux * d, y, pz + uz * d], tag: 'shrub', species: 'shrub', size: rng.range(1.2, 2.0), site: site.name });
    } else {
      const d = rng.range(4.0, 5.0);
      const k = rng.chance(0.5) ? 'peach' : 'willow';
      (S.specimen_tree ||= []).push({ pos: [px + ux * d, y, pz + uz * d], tag: k, species: k, size: k === 'peach' ? rng.range(4, 5.5) : rng.range(8, 11), site: site.name });
    }
  }
}

/**
 * 大岛东部自然岸园地轮廓（世界坐标）：沿地形岛岸（圆角矩形 r × 0.9r，圆角 12）的东半部略向外，
 * 加确定性起伏；西界为局部 x = 3 的直线（压在院落台驳岸之下）。顺序：北界西端 → 东 → 南界西端。
 */
function naturalLobe(ix, iz, r, rng) {
  const hx = r + 0.7, hz = r * 0.9 + 0.6, rc = 12;
  const raw = [];
  // 北边（z = −hz）自西向东
  for (let x = 3; x < hx - rc; x += 3) raw.push([x, -hz]);
  for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * Math.PI / 2; raw.push([hx - rc + Math.cos(a) * rc, -hz + rc + Math.sin(a) * rc]); }
  for (let z = -hz + rc + 3; z < hz - rc; z += 3) raw.push([hx, z]);
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; raw.push([hx - rc + Math.cos(a) * rc, hz - rc + Math.sin(a) * rc]); }
  for (let x = hx - rc - 3; x > 3; x -= 3) raw.push([x, hz]);
  raw.push([3, hz]);
  const ph = rng.range(0, 6.28);
  const out = raw.map(([x, z], i) => {
    // 外法线（近似：相对园地中心）
    const cx = x - (hx - rc) * 0.5, l = Math.hypot(cx, z) || 1;
    const w = x < 10 ? 0 : 1.1 * Math.sin(i * 0.55 + ph) + 0.7 * Math.sin(i * 1.37 + ph * 2) + rng.range(-0.3, 0.3);
    return [ix + x + (cx / l) * w, iz + z + (z / l) * w];
  });
  return out;
}

/** 自然岸草坡：从园地外缘（yTop）向外 2.6 m 斜落到水下；pred(局部点) 为真的边才做 */
export function bankSkirt(kit, polyW, yTop, pred) {
  const mb = kit.b('ground');
  const n = polyW.length;
  const s = signedArea(polyW) > 0 ? 1 : -1;
  for (let i = 0; i < n - 1; i++) {
    const a = polyW[i], b = polyW[i + 1];
    if (!pred(a) || !pred(b)) continue;
    const pa = polyW[Math.max(0, i - 1)], pb = polyW[Math.min(n - 1, i + 2)];
    const nrm = (p, q) => { const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1; return [(-dz / l) * -s, (dx / l) * -s]; };
    const na = nrm(pa, b), nb = nrm(a, pb);
    const A0 = [a[0], yTop, a[1]], B0 = [b[0], yTop, b[1]];
    const A1 = [a[0] + na[0] * 1.2, yTop - 0.35, a[1] + na[1] * 1.2], B1 = [b[0] + nb[0] * 1.2, yTop - 0.35, b[1] + nb[1] * 1.2];
    const A2 = [a[0] + na[0] * 2.8, -1.0, a[1] + na[1] * 2.8], B2 = [b[0] + nb[0] * 2.8, -1.0, b[1] + nb[1] * 2.8];
    for (const [P, Q, R, T, k] of [[A0, B0, B1, A1, 1], [A1, B1, B2, A2, 1]]) {
      const base = mb.count;
      const nx = (na[0] + nb[0]) * 0.35, nz = (na[1] + nb[1]) * 0.35;
      for (const v of [P, Q, R, T]) mb.v(v[0], v[1], v[2], nx, 0.8, nz, [v[0], v[2], 0, k]);
      // 法线朝上偏外：按叉积定绕序
      const ux = Q[0] - P[0], uy = Q[1] - P[1], uz = Q[2] - P[2], vx = T[0] - P[0], vy = T[1] - P[1], vz = T[2] - P[2];
      const cy = uz * vx - ux * vz;
      if (cy > 0) mb.q(base, base + 1, base + 2, base + 3); else mb.q(base, base + 3, base + 2, base + 1);
      void uy; void vy;
    }
  }
}

/** 白粉墙（带灰瓦墙帽） */
export function whiteWall(site, ptsLocal, y, h = 2.6, id = WALL.white) {
  const kit = site.kit;
  const P = site.wp(ptsLocal);
  const W = kit.b('walls');
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    const L2 = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const rot = Math.atan2(b[0] - a[0], b[1] - a[1]);
    W.push(); W.translate((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2); W.rotateY(rot);
    boxAt(W, 0, h / 2, 0, 0.45, h, L2 + 0.45, [0, 0, 0, id]);
    boxAt(W, 0, h + 0.12, 0, 0.75, 0.24, L2 + 0.75, [0, 0, 0, WALL.cap]);
    boxAt(W, 0, h + 0.3, 0, 0.25, 0.14, L2 + 0.6, [0, 0, 0, WALL.cap]);
    W.pop();
    site.engine.footprints.addPath([a, b], 0.6, 'fuhai-wall');
  }
}

/** 月洞门：门洞两侧墙垛 + 圆洞上方墙（用分段盒近似圆弧） */
export function moonGate(site, x, z, y, R = 1.25, h = 2.6) {
  const W = site.kit.b('walls');
  const [X, Z] = site.w(x, z);
  W.push(); W.translate(X, y, Z); W.rotateY(site.rot);
  const half = 1.6;
  const n = 10;
  for (let i = 0; i < n; i++) {
    const x0 = -half + (i / n) * 2 * half, x1 = -half + ((i + 1) / n) * 2 * half, xm = (x0 + x1) / 2;
    const cy = 1.3;
    const inside = Math.abs(xm) < R;
    const yTop = inside ? cy + Math.sqrt(R * R - xm * xm) : 0;
    const yBot = inside ? Math.max(0, cy - Math.sqrt(R * R - xm * xm)) : 0;
    if (inside) {
      boxAt(W, xm, (yTop + h) / 2, 0, x1 - x0, h - yTop, 0.45, [0, 0, 0, WALL.white]);
      if (yBot > 0.02) boxAt(W, xm, yBot / 2, 0, x1 - x0, yBot, 0.45, [0, 0, 0, WALL.white]);
    } else boxAt(W, xm, h / 2, 0, x1 - x0, h, 0.45, [0, 0, 0, WALL.white]);
  }
  boxAt(W, 0, h + 0.12, 0, 2 * half + 0.3, 0.24, 0.75, [0, 0, 0, WALL.cap]);
  W.pop();
}
void densify; void TIMBER;
