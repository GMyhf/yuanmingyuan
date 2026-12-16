// 蓬岛瑶台：福海湖心一大两小三岛（ref4）。
// 大岛：青石驳岸 + 沿岸条石甬路；南面临水宫门（踏跺直下水面）与左右配房组成前排，院内正殿七间、
//   东侧二层配楼、西侧高台露台（红栏杆、小亭）、后殿；东端垂柳。
// 西北小岛"北岛玉宇"：白粉墙小院 + 三间灰瓦房，经曲桥与大岛相连。
// 东小岛"瀛海仙山"：重檐六角亭、湖石、垂柳，经平桥相连。
import * as L from '../../world/layout.js';
import { Site } from './ctx.js';
import { revetment, roundRect, fillPoly, offsetPoly, terrace, balustrade, stairs, flatBridge, zigzagBridge, densify, pointInPoly, signedArea, railStairs, splitAt } from './masonry.js';
import { TILE, WALL, TIMBER, marbleNear } from './mats.js';
import { Kit } from './kit.js';
import { closeShotDist, dockLod, nearBalustrade, nearRailStairs, mooringPost } from './closeup.js';
import { boxAt } from './roof.js';
import { waterSDF } from '../../world/heightfield.js';
import * as THREE from 'three';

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
  // 第 6 轮：园地草皮与岸坡同用 kind 4（按高度着色），坡肩处颜色连续，不再是"浅色草饼 + 深色坡"
  // 第 6 轮补做（r6 已知缺口 2：柳园草地是一块平板）：改为带微地形的网格——几处 0.4–0.8 m 的缓丘，
  // 在岸肩、院落台、小径、桥头处归零（小径成为丘间的浅谷），树、石、灌丛挂点按丘高抬起
  const hG = gardenMounds(ix, iz, lobe, fx1);
  const cell = engine.quality.detail >= 1 ? 1.8 : 2.6;
  moundFill(kit, lobe, YG, 4, hG, cell);
  // 岸（第 4 轮）：自然土坡圆滑入水（草皮 → 露土 → 湿泥），取代第 3 轮的虎皮乱石护坡；
  // 水边由 shoreDress 点石成组、杂以灌丛（ref4 柳园岸：土坡、灌丛、湖石杂错）
  const bank = bankSkirt(kit, lobe.filter(([x]) => x - ix > 7), YG, [ix + 20, iz], engine.rng('pengdao-bank'));
  S.surfaces.push({ poly: lobe, y: YG, fn: hG });
  S.fpPoly(lobe.map(([x, z]) => [x - ix, z - iz]), 'fuhai-island', 6);
  engine.footprints.addPath([...lobe.filter(([x]) => x - ix > 8)], 2.2, 'fuhai-revet');
  stairs(kit, ...S.w(fx1, 2), Math.PI / 2, 3.2, Y, YG, { cheeks: true });

  // ---------------- 院落台（低台基，方砖铺地）
  const court = [[-41, -33], [11, -33], [11, 34.5], [-41, 34.5]];
  terrace(kit, S.wp(court), YC, 1.0, { xumi: false, paveKind: 0, paveAng: 0.7854, rim: 0.45 });
  S.surface(court, YC);
  const GX = -11;                // 宫门、码头中线（ref4 踏跺在前排偏左）

  // ---------------- 前排：宫门 + 配房 + 转角房
  S.hall(GX, YC, 29, 180, { name: '蓬岛瑶台', w: 13, d: 7.5, bays: 3, roof: 'xieshan', ...GREEN, plinth: 0.55, front: 'lattice', back: 'lattice', side: 'wall', colH: 3.6, beasts: 3, lanterns: true });
  S.hall(-25.5, YC, 29.5, 180, { w: 16, d: 6.5, bays: 5, roof: 'juanpeng', ...GREEN2, plinth: 0.4, steps: false, front: 'window', back: 'window', side: 'wall', colH: 3.1, plaque: false });
  S.hall(-37.25, YC, 27.5, 180, { w: 7.5, d: 10, bays: 3, roof: 'xieshan', ...GREEN2, plinth: 0.45, steps: false, front: 'window', back: 'wall', side: 'window', colH: 3.2, plaque: false });
  S.hall(2.75, YC, 29.5, 180, { w: 14.5, d: 6.5, bays: 5, roof: 'juanpeng', ...GREEN2, plinth: 0.4, steps: false, front: 'window', back: 'window', side: 'wall', colH: 3.1, plaque: false });
  // ---------------- 正殿（七间，前廊）
  S.hall(GX, YC, -5, 180, { name: '蓬岛正殿', plaque: false, w: 20, d: 12, bays: 7, roof: 'xieshan', ...GREEN, plinth: 1.1, porch: true, front: 'lattice', back: 'window', side: 'wall', colH: 4.1, beasts: 5, lanterns: true });
  // 后殿（卷棚）与后院西厢
  S.hall(GX, YC, -26, 180, { w: 22, d: 8, bays: 7, plaque: false, roof: 'juanpeng', ...GREY, plinth: 0.5, front: 'window', back: 'wall', side: 'wall', colH: 3.3 });
  S.hall(-35.5, YC, -24, 90, { w: 9, d: 6.5, bays: 3, roof: 'juanpeng', ...GREY, plinth: 0.4, front: 'window', back: 'wall', side: 'wall', colH: 3.0, plaque: false });
  // ---------------- 东配楼（二层，面西；东面临柳园）
  S.hall(5, YC, 9.5, 270, { name: '畅襟楼', w: 15, d: 8.5, bays: 5, stories: 2, roof: 'xieshan', ...GREEN, plinth: 0.5, front: 'lattice', back: 'window', side: 'wall', wall: WALL.brick, colH: 3.3, setback: 0.5 });
  S.hall(5, YC, -16, 270, { w: 9, d: 7, bays: 3, roof: 'juanpeng', ...GREY, plinth: 0.4, front: 'window', back: 'wall', side: 'wall', colH: 3.0, plaque: false });
  // ---------------- 西侧高台露台（红栏杆）+ 小方亭
  const YT = 3.3;
  const ter = [[-41, -13], [-29, -13], [-29, 19], [-41, 19]];
  terrace(kit, S.wp(ter), YT, YC - 0.2, { xumi: true, paveKind: 0, rim: 0.5 });
  S.surface(ter, YT);
  const terW = S.wp([[-40.7, -12.7], [-29.3, -12.7], [-29.3, 0.5], [-29.3, 4.5], [-29.3, 18.7], [-40.7, 18.7]]);
  balustrade(kit, [...terW], YT, { closed: true, wood: true, h: 0.95, skipSeg: (i) => i === 2 });
  stairs(kit, ...S.w(-29, 2.5), Math.PI / 2, 3.6, YT, YC, { cheeks: true });
  S.hall(-35, YT, 8, 180, { name: '西台方亭', w: 5, d: 5, bays: 1, roof: 'cuanjian', sides: 4, ...GREEN, plinth: 0.3, front: 'open', back: 'open', side: 'open', rail: true, colH: 3.0, steps: false, plaque: false });
  // ---------------- 抄手游廊（宫门两侧 → 正殿两侧）
  S.gallery([-21.6, 24.6], [-21.6, 3.6], YC, { ...GREY });
  S.gallery([-2.2, 24.6], [-2.2, 3.6], YC, { ...GREY });

  // ---------------- 南面码头（第 3 轮放大）：宫门前汉白玉月台伸入水中，正面大踏跺、两侧小踏跺，垂带栏杆
  stairs(kit, ...S.w(GX, 34.5), 0, 6, YC, Y, { cheeks: false });
  {
    const PZ0 = hz - 0.3, PZ1 = hz + 6.5, PW = 9;
    const P = [[GX - PW, PZ0], [GX + PW, PZ0], [GX + PW, PZ1], [GX - PW, PZ1]];
    // 第 7 轮：近景镜头（16 画舫望蓬岛）在码头前约 15–40 m。码头石作做距离 LOD：原版照旧生成在岛的合并网格里
    // （几何、顺序都不变），记下它在汉白玉网格索引里的区间；相机离码头 < NEAR_SWAP_D 时才临时生成近景精模
    // （closeup.js：条石拼缝、圆角磕缺的踏跺，莲瓣望柱头、起框华板、车旋净瓶，marbleNear 材质），并把原版那段索引摘掉。
    // 镜头 1–11 从不进入范围，场景里不多一个对象、一种材质，画面与第 6 轮逐像素相同。?fhClose=0 关闭。
    const [dcx, dcz] = S.w(GX, (PZ0 + PZ1) / 2 + 2);
    const closeDock = engine.params.get('fhClose') !== '0' && closeShotDist([dcx, Y, dcz]) < 160;
    const dmb = kit.b('marble'), dI0 = dmb.I.n;
    terrace(kit, S.wp(P), Y, -1.6, { xumi: true, paveKind: 0, rim: 0.5 });
    S.surface(P, Y);
    S.fpPoly(P, 'fuhai-terrace', 3);
    engine.footprints.addRect(...S.w(GX, (PZ0 + PZ1) / 2 + 3), PW + 2, 7, 0, 'pier');
    const ring = S.wp([[GX - PW + 0.3, PZ0 + 0.4], [GX - PW + 0.3, PZ1 - 0.3], [GX + PW - 0.3, PZ1 - 0.3], [GX + PW - 0.3, PZ0 + 0.4]]);
    const railGaps = [[S.w(GX, PZ1 - 0.3), 5.4], [S.w(GX - PW + 0.3, (PZ0 + PZ1) / 2 + 0.6), 2.0], [S.w(GX + PW + -0.3, (PZ0 + PZ1) / 2 + 0.6), 2.0]];
    balustrade(kit, splitAt(ring, railGaps), Y, { segments: true });
    const flights = [[S.w(GX, PZ1), 0, 9.6], [S.w(GX - PW, (PZ0 + PZ1) / 2 + 0.6), -Math.PI / 2, 3.0], [S.w(GX + PW, (PZ0 + PZ1) / 2 + 0.6), Math.PI / 2, 3.0]];
    for (const [[fx, fz], rot, fw] of flights) railStairs(kit, fx, fz, rot, fw, Y, 0.05);
    // 系船石桩
    const posts = [];
    for (const sx of [-1, 1]) for (const dz of [1.6, 4.6]) posts.push(S.w(GX + sx * (PW + 0.35), PZ0 + dz));
    for (const [X, Z] of posts) {
      const mb = kit.b('marble'); mb.push(); mb.translate(X, 0, Z); boxAt(mb, 0, 0.55, 0, 0.36, 1.1, 0.36, [0.1, 0.5, 0.3, 0]); mb.pop();
    }
    if (closeDock) {
      const dI1 = dmb.I.n;
      const step = engine.quality.detail >= 1 ? 0.025 : 0.05;
      const build = () => {
        const nk = new Kit('pengdao-dock-near', { mats: { marble: marbleNear } });
        const nb = nk.b('marble');
        terrace(nk, S.wp(P), Y, -1.6, { xumi: true, paveKind: 0, rim: 0.5, pave: false });
        nearBalustrade(nb, splitAt(ring, railGaps), Y, { segments: true });
        flights.forEach(([[fx, fz], rot, fw], k) => nearRailStairs(nb, fx, fz, rot, fw, Y, 0.05, { seed: 3 + k, step }));
        for (const [X, Z] of posts) mooringPost(nb, X, Z);
        const g = nk.finish(engine);
        console.log(`[fuhai] 码头近景精模 ${(nk.tris / 1e3).toFixed(0)} k 三角形（替换原版 ${((dI1 - dI0) / 3e3).toFixed(1)} k）`);
        return g;
      };
      const pw = S.wp(P);
      const bb = new THREE.Box3();
      for (const [x, z] of pw) { bb.expandByPoint(new THREE.Vector3(x, -1.6, z)); bb.expandByPoint(new THREE.Vector3(x, Y + 1.5, z)); }
      bb.expandByScalar(5);
      dockLod(engine, { box: bb, meshName: 'fuhai-pengdao-marble', range: [dI0, dI1], build });
    }
    S.slot('lantern', GX - 4.2, Y, PZ0 + 1.2, { kind: 'stone', size: 1.6 });
    S.slot('lantern', GX + 4.2, Y, PZ0 + 1.2, { kind: 'stone', size: 1.6 });
    // 第 6 轮（director r6 镜头 4 第 2 条：码头台面空）：前沿两角再加一对石灯
    S.slot('lantern', GX - 7.3, Y, PZ1 - 1.2, { kind: 'stone', size: 1.4 });
    S.slot('lantern', GX + 7.3, Y, PZ1 - 1.2, { kind: 'stone', size: 1.4 });
    // 码头泊船：画舫靠东侧、两只小舟靠西侧与前方
    S.slot('boat', GX + PW + 7, 0, PZ0 + 3.5, { facing: 0, size: 11, kind: 'pleasure' });
    S.slot('boat', GX - PW - 4.5, 0, PZ0 + 4, { facing: 175, size: 6.5, kind: 'skiff' });
    S.slot('boat', GX - 6, 0, PZ1 + 9, { facing: 100, size: 6, kind: 'skiff' });
  }

  // ---------------- 院内点景
  courtDress(S, kit, GX, YC);
  // 西北角老松、西南垂柳
  for (const [x, z, k, h] of [[-43, -31, 'pine', 10], [-44, 25, 'willow', 9], [-25, -36.5, 'pine', 8], [-2, -36.8, 'willow', 9]]) S.slot('specimen_tree', x, Y - 0.42, z, { tag: k, species: k, size: h });
  for (const [x, z, h] of [[-43.5, 33, 1.8], [-43, -18, 1.6]]) S.slot('rock', x, Y - 0.42, z, { kind: 'group', size: h });
  shoreDress(engine, S, outline.filter(([x]) => x - ix < fx1 - 4), Y - 0.42, [ix + fcx, iz], [[ix + GX, iz + hz, 11], [ix - 28, iz - hz, 4], [ix + fx1, iz + 2, 4]], 'pengdao-shore', 1, true);
  // ---- 东部柳园（ref4 右半：疏密有致的垂柳林、杂以桃杏槐，林间草地与卵石小径，岸边土坡点石、灌丛）
  gardenDress(engine, S, kit, lobe, bank, YG, fx1, hG);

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
  // 第 4 轮：东小岛改为自然岸（ref4：草坡、湖石、花木环抱六角亭），不再是虎皮石驳岸加白石环路
  // 第 6 轮：岸线只向外加两档不规则起伏（小湾、小嘴；不向内收，免得压到岛上的亭台与树），草皮同岸坡用 kind 4
  const eOut = circ(ex, ez, er + 1.6, 36, 4.1).map(([x, z], i) => {
    const a = (i / 36) * Math.PI * 2, k = 1.0 + 0.9 * (0.5 + 0.5 * Math.sin(a * 2 + 0.7)) * (0.6 + 0.4 * Math.sin(a * 5 + 2.1)) + 0.5 * Math.max(0, Math.sin(a * 3 + 4.0));
    return [ex + (x - ex) * (1 + k * 0.06), ez + (z - ez) * (1 + k * 0.06)];
  });
  const YE = 1.1;
  // 第 6 轮补做：东小岛草地改为向六角亭缓缓隆起的土墩（亭台下约 1.0 m，岸肩、西侧踏跺与小径处归零）
  const hE = isleMound(ex, ez, eOut, er);
  moundFill(kit, eOut, YE, 4, hE, engine.quality.detail >= 1 ? 1.6 : 2.4);
  const eBank = bankSkirt(kit, eOut, YE, [ex, ez], engine.rng('pengdao-e-bank'), { closed: true });
  engine.footprints.addPath([...eOut, eOut[0]], 2.2, 'fuhai-revet');
  E.surfaces.push({ poly: eOut, y: YE, fn: hE });
  E.fpPoly(eOut.map(([x, z]) => [x - ex, z - ez]), 'fuhai-island', 4);
  const hexR = 4.6;
  const hexTer = Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; return [1.5 + Math.cos(a) * hexR, 1 + Math.sin(a) * hexR]; });
  terrace(kit, E.wp(hexTer), 2.3, 1.0, { xumi: false, paveKind: 0, rim: 0.4 });
  E.surface(hexTer, 2.3);
  E.hall(1.5, 2.3, 1, 180, { name: '瀛海仙山', w: 4.2, d: 4.2, bays: 1, roof: 'cuanjian', sides: 6, double: true, ...GREEN, plinth: 0.2, front: 'open', back: 'open', side: 'open', rail: true, colH: 3.0, steps: false, plaque: false, finial: 0.55 });
  stairs(kit, ...E.w(1.5 - hexR * 0.87, 1), -Math.PI / 2, 2.4, 2.3, YE, { cheeks: false });
  walk(E, [[1.5 - hexR * 0.87 - 1.2, 1], [-6, 0.4], [-er - 0.6, 0]], 1.4, YE + 0.03, { kind: 5 });
  for (const [x, z, k, h] of [[-8, -7, 'willow', 10], [8, -8, 'willow', 11], [9, 8, 'willow', 9], [-6, 9, 'peach', 5], [-10, 3.5, 'willow', 9]]) E.slot('specimen_tree', x, YE + hE(ex + x, ez + z), z, { tag: k, species: k, size: h });
  for (const [x, z, h] of [[-4, -9, 2.6], [10, -1, 1.8], [-2, 10, 2.0]]) E.slot('rock', x, YE + hE(ex + x, ez + z), z, { kind: 'group', size: h });
  E.slot('boat', 20, 0, 7.5, { facing: 0, size: 6, kind: 'skiff' });   // 第 6 轮：岸线外扩后外移，免得压在泥滩上
  bankDress(engine, E, eBank, YE, engine.rng('pengdao-e-shore'), [[ex - er - 1.2, ez, 4]], 1.3, hE);   // 第 6 轮：0.8 → 1.3，岸肩多些灌丛压线
  // 平桥：大岛东岸 → 东小岛西岸
  const eA = S.w(42, 16), eB = [ex - er - 1.2, ez];
  if (S.arch) S.archAdd((ctx) => S.arch.ARCH.buildBridge({ type: 'zigzag', points: [eA, eB], width: 2.6, deckY: 1.45 - Y, rail: 'wood', railPattern: 'wan', detail: ctx.detail, lod: ctx.lod, rng: ctx.rng }), [0, Y, 0], 180);
  else flatBridge(kit, eA, eB, 1.45, 2.6, { wood: true, span: 4 });
  stairs(kit, eB[0] - 0.2, eB[1], Math.PI / 2, 2.4, 1.45, YE, { cheeks: false });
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

// ------------------------------------------------------------------ 第 4 轮：院落铺地细节与柳园
/** 甬路 / 小径：局部折线 → 地面条带（ground kind 2 条石：aux.x 沿路、aux.y 横向；kind 3 卵石花街），可加汉白玉牙子 */
function walk(S, ptsLocal, w, y, o = {}) {
  const kit = S.kit, kind = o.kind ?? 2;
  const P = S.wp(ptsLocal);
  const mb = kit.b('ground');
  const n = P.length;
  // 各点的横向（相邻段平均法线，折点处斜接）
  const side = P.map((p, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l];
  });
  let u = 0;
  const base = mb.count;
  for (let i = 0; i < n; i++) {
    if (i) u += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    const [sx, sz] = side[i];
    for (const t of [-0.5, 0.5]) mb.v(P[i][0] + sx * w * t, y, P[i][1] + sz * w * t, 0, 1, 0, [u, (t + 0.5) * w, kind === 5 ? w : 0, kind]);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = base + i * 2;
    // 朝上：x 右 z 下 平面里按叉积定绕序
    const A = P[i], B = P[i + 1], sx = side[i][0], sz = side[i][1];
    const cr = (B[0] - A[0]) * sz - (B[1] - A[1]) * sx;
    if (cr < 0) mb.q(a, a + 2, a + 3, a + 1); else mb.q(a, a + 1, a + 3, a + 2);
  }
  if (o.curb) {
    const M = kit.b('marble');
    for (let i = 0; i < n - 1; i++) {
      const A = P[i], B = P[i + 1];
      const L2 = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const rot = Math.atan2(B[0] - A[0], B[1] - A[1]);
      for (const t of [-1, 1]) {
        M.push(); M.translate((A[0] + B[0]) / 2, y, (A[1] + B[1]) / 2); M.rotateY(rot);
        boxAt(M, t * (w / 2 + 0.07), -0.02, 0, 0.16, 0.12, L2 + 0.1, [0.1, 0.5, 0.3, 0]);
        M.pop();
      }
    }
  }
  if (o.fp !== false) S.engine.footprints.addPath(P, w / 2 + 0.2, 'path');
}

/** 花坛（牡丹台）：汉白玉须弥小座围成的方池，内填园土；planter 挂点由 flora 种满牡丹 */
export function flowerBed(S, x, z, w, d, y, o = {}) {
  const M = S.kit.b('marble');
  const [X, Z] = S.w(x, z);
  const h = o.h ?? 0.45, t = 0.26, aux = [0.1, 0.5, 0.3, 0];
  M.push(); M.translate(X, y, Z); M.rotateY(S.rot);
  for (const [cx, cz, sx, sz] of [[0, d / 2 - t / 2, w, t], [0, -d / 2 + t / 2, w, t], [w / 2 - t / 2, 0, t, d - 2 * t], [-w / 2 + t / 2, 0, t, d - 2 * t]]) {
    boxAt(M, cx, 0.06, cz, sx + 0.1, 0.12, sz + 0.1, aux);          // 圭脚
    boxAt(M, cx, 0.12 + (h - 0.22) / 2, cz, sx, h - 0.22, sz, aux); // 束腰
    boxAt(M, cx, h - 0.05, cz, sx + 0.08, 0.1, sz + 0.08, aux);     // 上枋
  }
  M.pop();
  fillPoly(S.kit, S.wp([[x - w / 2 + t, z - d / 2 + t], [x + w / 2 - t, z - d / 2 + t], [x + w / 2 - t, z + d / 2 - t], [x - w / 2 + t, z + d / 2 - t]]), y + h - 0.12, 1);
  S.fpRect(x, z, w / 2, d / 2, 0, 'fuhai-bed');
  S.slot('planter', x, y + h - 0.1, z, { tag: o.tag ?? 'peony', species: o.tag ?? 'peony', facing: 180, size: w });
}

/** 院落：甬路、花坛、树池、香炉、铜鹤、太平缸、盆花（ref4 院内点景；4K 近景不再是大片空砖地） */
function courtDress(S, kit, GX, YC) {
  const y = YC + 0.05;
  // 前院：宫门 → 正殿踏跺的中轴甬路（汉白玉牙子），两侧对称点景
  walk(S, [[GX, 25.6], [GX, 4.2]], 2.6, y, { curb: true });
  // 前院东西向的横甬路（连抄手游廊）
  walk(S, [[-20.2, 12.2], [GX - 1.45, 12.2]], 1.6, y - 0.01, { curb: true });
  walk(S, [[GX + 1.45, 12.2], [-3.6, 12.2]], 1.6, y - 0.01, { curb: true });
  for (const sx of [-1, 1]) {
    flowerBed(S, GX + sx * 5.6, 20.2, 4.2, 3.0, YC);
    S.courtTree(GX + sx * 6.6, YC, 15.6, 'pine', 9, { pit: 1.4 });
    S.courtTree(GX + sx * 6.8, YC, 7.4, 'cypress', 6.5);
    S.slot('urn', GX + sx * 3.3, YC, 9.0, { kind: 'incense', size: 1.6, facing: 180 });
    S.slot('urn', GX + sx * 8.4, YC, 23.4, { kind: 'vat', tag: 'vat', size: 1.1, facing: 180 }); // 太平缸（props 支持后出现）
    for (const z of [14.2, 17.6, 22.6]) S.slot('urn', GX + sx * 2.15, y, z, { tag: 'hall', facing: 180 }); // 甬路边盆花（flora）
    S.slot('urn', GX + sx * 1.9, y, 10.4, { tag: 'hall', facing: 180 });
  }
  // 后院：正殿后檐 → 后殿踏跺；西侧峰石、东侧古松、盆花
  walk(S, [[GX, -12.6], [GX, -19.6]], 2.2, y, { curb: true });
  S.slot('rock', GX - 6.5, YC, -16, { kind: 'peak', size: 2.8 });
  S.courtTree(GX + 6.5, YC, -16, 'pine', 8);
  for (const sx of [-1, 1]) S.slot('urn', GX + sx * 1.9, y, -15.8, { tag: 'hall', facing: 180 });
  // 西侧高台：牡丹台、古松、峰石、盆花
  const YT = 3.3;
  flowerBed(S, -35, 0.5, 4.2, 3.0, YT);
  S.courtTree(-37.6, YT, -8.6, 'pine', 7);
  S.slot('rock', -32.4, YT, -9.2, { kind: 'peak', size: 2.2 });
  for (const [x, z] of [[-38.6, 13.6], [-31.4, 13.6], [-31.4, 4.6]]) S.slot('urn', x, YT, z, { tag: 'hall', facing: 180 });
  // 西夹道：侧柏一对
  for (const z of [9, 19]) S.courtTree(-25.4, YC, z, 'cypress', 6);
  void kit;
}

/**
 * 东部柳园：卵石小径（院落东踏跺 → 平桥头，另一条环向北）；垂柳多沿岸、枝条探出水面，
 * 园心留出草地，杂以槐、桃、榆；水边湖石成组、灌丛与花树错落（不再是满铺成团的柳林）。
 */
function gardenDress(engine, S, kit, lobe, bank, YG, fx1, hG = () => 0) {
  const [ix, iz] = S.o;
  const rng = engine.rng('pengdao-garden');
  const yP = YG + 0.03;
  const main = [[fx1 + 1.4, 2], [20.5, 3.2], [25.5, 6.8], [31, 10.6], [36.5, 14.2], [40.6, 16]];
  const loop = [[25.5, 6.8], [24.6, 0.5], [26.2, -6.5], [30.6, -12.5], [31.2, -19.5], [27.4, -26]];
  walk(S, main, 1.6, yP, { kind: 5 });
  walk(S, loop, 1.4, yP - 0.005, { kind: 5 });
  const nearPath = (x, z, r) => {
    for (const P of [main, loop]) for (let i = 0; i < P.length - 1; i++) {
      const [ax, az] = P[i], [bx, bz] = P[i + 1];
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < r) return true;
    }
    return false;
  };
  const inner = offsetPoly(lobe, -2.2);
  const trees = [];
  const ok = (x, z, r) => x > fx1 + 2.5 && pointInPoly(ix + x, iz + z, inner) && !nearPath(x, z, 2.2) && Math.hypot(x - 42, z - 16) > 5
    && trees.every(([tx, tz, tr]) => Math.hypot(tx - x, tz - z) > Math.max(r, tr));
  const yAt = (x, z) => YG + hG(ix + x, iz + z);
  const put = (x, z, k, size, r) => { trees.push([x, z, r]); S.slot('specimen_tree', x, yAt(x, z), z, { tag: k, species: k, size }); };
  // 1. 沿岸垂柳：沿土坡每隔 8–11 m 一株，退进岸线 2.5–4.5 m（树冠探出水面）
  let acc = rng.range(0, 5);
  for (let i = 1; i < bank.length; i++) {
    const a = bank[i - 1].p, b = bank[i].p;
    acc += Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (acc < 13) continue;
    const { p, n } = bank[i];
    const d = rng.range(2.6, 4.6);
    const x = p[0] - n[0] * d - ix, z = p[1] - n[1] * d - iz;
    if (!ok(x, z, 9)) continue;
    acc = rng.range(-2, 2);
    put(x, z, 'willow', rng.range(10.5, 13.5), 9);
  }
  // 2. 园内：几株大树成团，留出草地
  const want = [['locust', 11, 8], ['willow', 12, 9], ['peach', 5, 4], ['peach', 5.5, 4], ['elm', 9.5, 7]];
  for (const [k, h, r] of want) {
    for (let tries = 0; tries < 40; tries++) {
      const x = rng.range(fx1 + 3, 40), z = rng.range(-34, 34);
      // 园心 (30, -2) 附近留一片草地
      if (Math.hypot(x - 31, z + 1) < 6.5) continue;
      if (!ok(x, z, r)) continue;
      put(x, z, k, h * rng.range(0.92, 1.08), r);
      break;
    }
  }
  // 3. 林下与林缘灌丛（成簇），草地边的花树
  for (let i = 0; i < 12; i++) {
    const x = rng.range(fx1 + 2, 41), z = rng.range(-34, 34);
    if (!pointInPoly(ix + x, iz + z, inner) || nearPath(x, z, 1.4) || Math.hypot(x - 31, z + 1) < 5) continue;
    const k = rng.chance(0.3) ? 'thicket' : 'shrub';
    S.slot('specimen_tree', x, yAt(x, z), z, { tag: k, species: k, size: rng.range(1.1, 1.6) });
  }
  // 4. 园心草地一组湖石，小径转角两处点石
  for (const [x, z, h, k] of [[33.5, -4.5, 2.0, 'group'], [23.4, 8.8, 1.3, 'lump'], [29.4, -14.6, 1.5, 'group']]) S.slot('rock', x, yAt(x, z), z, { kind: k, size: h });
  // 5. 岸边：沿土坡点石成组、灌丛与花树
  bankDress(engine, S, bank, YG, rng, [[ix + 42, iz + 16, 5]], 1, hG);
  void kit;
}

/** 自然岸点缀：沿土坡（bankSkirt 返回的岸点）点石成组（1–2 块，组间留空）、组旁灌丛与花树（ref4 柳园岸） */
function bankDress(engine, S, bank, YG, rng, keep = [], density = 1, hFn = () => 0) {
  let gap = rng.range(2, 6);
  for (let i = 0; i < bank.length; i++) {
    const { p, n, w } = bank[i];
    if (keep.some(([x, z, r]) => Math.hypot(p[0] - x, p[1] - z) < r)) continue;
    gap -= 1.6 * density;
    if (gap > 0) continue;
    gap = rng.range(9, 17);
    const m = rng.int(1, 2);
    for (let j = 0; j < m; j++) {
      const dw = rng.range(1.0, 2.3), d = w * dw; // 坡上到水线（土坡 y≈0.1–0.8）
      const tx = -n[1], tz = n[0], off = (j - (m - 1) / 2) * rng.range(1.0, 1.6);
      (engine.slots.rock ||= []).push({ pos: [p[0] + n[0] * d + tx * off, bankY(dw, YG) - 0.12, p[1] + n[1] * d + tz * off], tag: 'rock', kind: j ? 'lump' : 'group', size: rng.range(1.0, 1.6) * (j ? 0.7 : 1), facing: rng.range(0, 360), site: S.name });
    }
    if (rng.chance(0.55)) {
      const d = rng.range(0.2, 1.0), k = rng.chance(0.3) ? 'peach' : 'shrub';
      (engine.slots.specimen_tree ||= []).push({ pos: [p[0] - n[0] * d, YG + hFn(p[0] - n[0] * d, p[1] - n[1] * d), p[1] - n[1] * d], tag: k, species: k, size: k === 'peach' ? rng.range(3.5, 5) : rng.range(1.2, 1.9), site: S.name });
    }
  }
  // 第 5 轮（ref4 柳园岸"灌丛杂错"）：坡面上另撒成簇灌丛，簇距 5–12 m、每簇 1–3 丛，高低大小不一，
  // 有的压到水线（坡上 y≈0.2），有的留在坡肩，中间留出几段开敞草坡入水
  let g2 = rng.range(1, 5);
  for (let i = 0; i < bank.length; i++) {
    const { p, n, w } = bank[i];
    g2 -= 1.6 * density;
    if (g2 > 0) continue;
    g2 = rng.range(5, 12);
    if (keep.some(([x, z, r]) => Math.hypot(p[0] - x, p[1] - z) < r + 1.5) || rng.chance(0.25)) continue;
    const m = rng.int(1, 3);
    const tx = -n[1], tz = n[0];
    for (let j = 0; j < m; j++) {
      const dw = rng.range(0.15, 1.7), d = w * dw, off = rng.range(-1.8, 1.8);
      const k = rng.chance(0.35) ? 'thicket' : 'shrub';
      (engine.slots.specimen_tree ||= []).push({ pos: [p[0] + n[0] * d + tx * off, bankY(dw, YG) - 0.05, p[1] + n[1] * d + tz * off], tag: k, species: k, size: rng.range(0.9, 1.7) * (dw > 1.2 ? 0.8 : 1), site: S.name });
    }
  }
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

// 自然岸土坡剖面：[外移（乘坡宽系数）, 相对坡顶的落差]（坡顶≈1.1）
// 水线外一段缓缓入水的泥滩，约在湖底（−1.7）处收进地形
// 第 6 轮（r5 缺口 3：坡肩边缘偏利）：坡肩加两档、曲率放缓（凸圆肩），明暗从草地顶面到坡面渐变，不再是一道折线
const BANK_PROF = [[0, 0], [0.45, -0.025], [0.9, -0.09], [1.35, -0.22], [1.85, -0.45], [2.4, -0.8], [3.0, -1.17], [3.6, -1.4], [4.4, -1.65], [5.0, -2.1], [5.6, -3.0]];
/** 土坡上外移 dw（以坡宽系数为单位）处的高度 */
function bankY(dw, yTop) {
  const P = BANK_PROF;
  for (let k = 1; k < P.length; k++) if (dw <= P[k][0]) { const t = (dw - P[k - 1][0]) / (P[k][0] - P[k - 1][0]); return yTop + P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t; }
  return yTop + P[P.length - 1][1];
}
/**
 * 自然岸土坡（第 4 轮启用，取代整齐的虎皮石护坡）：从园地外缘（yTop）圆滑落到水下。
 * polyW 开放折线（世界坐标；o.closed 时首尾相接、两端不收窄），center 定外侧；坡宽沿岸确定性起伏（0.7–1.6 倍），局部有小湾、小嘴。
 * 剖面：坡肩微圆 → 中段 → 水线缓 → 水下。材质 ground kind 4（按高度：草皮 → 露土 → 湿泥）。
 * 返回每个岸点的 { p:[x,z], n:[nx,nz], w }（供点石、灌丛沿水线放置）。
 */
export function bankSkirt(kit, polyW, yTop, center, rng, o = {}) {
  const mb = kit.b('ground');
  const pts = densify(o.closed ? [...polyW, polyW[0]] : polyW, o.step ?? 1.6, false);
  const n = pts.length;
  const PROF = BANK_PROF;
  const ph = rng.range(0, 6.28), ph2 = rng.range(0, 6.28), ph3 = rng.range(0, 6.28);
  const nr = [], wv = [];
  let arc = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)];
    let v = [q[1] - p[1], -(q[0] - p[0])];
    const l = Math.hypot(v[0], v[1]) || 1; v = [v[0] / l, v[1] / l];
    if (v[0] * (pts[i][0] - center[0]) + v[1] * (pts[i][1] - center[1]) < 0) v = [-v[0], -v[1]];
    nr.push(v);
    if (i) arc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    // 坡宽起伏：长波（小湾/小嘴）+ 短波
    // 第 5 轮：起伏加大并多一档短波，水线进出 2–4 m，岸线不再是一条顺滑的弧
    const w = 1.15 + 0.5 * Math.sin(arc * 0.09 + ph) + 0.26 * Math.sin(arc * 0.31 + ph2) + 0.12 * Math.sin(arc * 0.83 + ph3) + rng.range(-0.06, 0.06);
    // 两端收窄（接院落台驳岸处）
    const t = Math.min(i, n - 1 - i);
    wv.push(Math.max(0.5, w) * (o.closed ? 1 : Math.min(1, 0.45 + t * 0.12)));
  }
  const R = PROF.length;
  const base = mb.count;
  for (let i = 0; i < n; i++) {
    const [x, z] = pts[i], [nx, nz] = nr[i], w = wv[i];
    for (let k = 0; k < R; k++) {
      const d = PROF[k][0] * w, dy = PROF[k][1];
      // 剖面切线 → 法线（外向分量 = -dy'，竖直 = dd'）
      const a = PROF[Math.max(0, k - 1)], b = PROF[Math.min(R - 1, k + 1)];
      const dd = (b[0] - a[0]) * w, ddy = b[1] - a[1];
      const L = Math.hypot(dd, ddy) || 1;
      const ho = -ddy / L, vy = dd / L;
      const y = yTop + dy;
      mb.v(x + nx * d, y, z + nz * d, nx * ho, vy, nz * ho, [x, z, 0, 4]);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < R - 1; k++) {
    const a = base + i * R + k, b = a + R, c = b + 1, d = a + 1;
    // 法线朝上：按第一段的叉积定绕序
    const P0 = pts[i], P1 = pts[i + 1];
    const ex = P1[0] - P0[0], ez = P1[1] - P0[1];
    const cr = ex * nr[i][1] - ez * nr[i][0];
    if (cr > 0) mb.q(a, b, c, d); else mb.q(a, d, c, b);
  }
  return pts.map((p, i) => ({ p, n: nr[i], w: wv[i] }));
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
// ------------------------------------------------------------------ 第 6 轮补做：岛上微地形
const sstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
function distSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
function distLine(x, z, P, closed = false) {
  let d = Infinity;
  const n = P.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) { const a = P[i], b = P[(i + 1) % n]; d = Math.min(d, distSeg(x, z, a[0], a[1], b[0], b[1])); }
  return d;
}
const bump = (x, z, cx, cz, R) => { const q = ((x - cx) ** 2 + (z - cz) ** 2) / (R * R); return q >= 1 ? 0 : (1 - q) * (1 - q); };

/** 柳园缓丘（世界坐标 → 高出园地的米数）：园心草地一处低平的大丘、四角几处略高的小丘；小径、岸肩、院落台、桥头归零 */
function gardenMounds(ix, iz, lobe, fx1) {
  const main = [[fx1 + 1.4, 2], [20.5, 3.2], [25.5, 6.8], [31, 10.6], [36.5, 14.2], [40.6, 16]];
  const loop = [[25.5, 6.8], [24.6, 0.5], [26.2, -6.5], [30.6, -12.5], [31.2, -19.5], [27.4, -26]];
  const B = [[32, -2, 12, 0.7], [21.5, 20, 9, 0.75], [35, 25, 8.5, 0.55], [22.5, -21, 10, 0.8], [38, -27, 8, 0.5], [39, 2, 7, 0.4], [19.5, -6, 6, 0.3]];
  return (X, Z) => {
    const x = X - ix, z = Z - iz;
    let h = 0;
    for (const [cx, cz, R, A] of B) h += A * bump(x, z, cx, cz, R);
    if (h <= 0) return 0;
    h *= 1 + 0.15 * Math.sin(x * 0.21 + z * 0.13) + 0.08 * Math.sin(x * 0.53 - z * 0.37);
    h *= sstep(fx1 + 1.5, fx1 + 7, x) * sstep(0.6, 5.5, distLine(X, Z, lobe, false));
    h *= sstep(1.1, 4.0, Math.min(distLine(x, z, main), distLine(x, z, loop)));
    h *= sstep(4, 7.5, Math.hypot(x - 42, z - 16));
    return h;
  };
}

/** 东小岛土墩：向六角亭缓缓隆起（亭台下约 1.0 m），岸肩、西侧踏跺与小径归零 */
function isleMound(ex, ez, eOut, er) {
  const path = [[1.5, 1], [-6, 0.4], [-er - 2, 0]];
  return (X, Z) => {
    const x = X - ex, z = Z - ez;
    const rT = Math.hypot(x - 1.5, z - 1);
    let h = 1.0 * (1 - sstep(4.5, 13, rT)) + 0.25 * bump(x, z, 6, -7, 5.5) + 0.2 * bump(x, z, -5, 8, 5);
    h *= sstep(0.6, 3.6, distLine(X, Z, eOut, true));
    h *= sstep(1.6, 5.0, distLine(x, z, path));
    return h;
  };
}

/**
 * 带微地形的草地填充：polyW 世界坐标多边形，基面 y，hFn(X, Z) 抬高量（多边形边缘应归零，与岸坡顶面无缝相接）。
 * 内部为 cell 米方格（共用顶点），跨边界的格子用多边形裁剪后三角化；法线按 hFn 差分。
 */
export function moundFill(kit, polyW, y, kind, hFn, cell = 2) {
  const mb = kit.b('ground');
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of polyW) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell);
  const e = 0.4;
  const vert = (x, z) => {
    const h = hFn(x, z), hx = hFn(x + e, z) - hFn(x - e, z), hz = hFn(x, z + e) - hFn(x, z - e);
    const gx = -hx / (2 * e), gz = -hz / (2 * e), l = Math.hypot(gx, 1, gz);
    mb.v(x, y + h, z, gx / l, 1 / l, gz / l, [x, z, 0, kind]);
    return mb.count - 1;
  };
  const up = (a, b, c, A, Bp, C) => {
    const cr = (Bp[0] - A[0]) * (C[1] - A[1]) - (Bp[1] - A[1]) * (C[0] - A[0]);
    if (cr < 0) mb.t(a, b, c); else mb.t(a, c, b);
  };
  const grid = new Map();
  const node = (i, j) => { const k = i * (nz + 1) + j; if (!grid.has(k)) grid.set(k, vert(x0 + i * cell, z0 + j * cell)); return grid.get(k); };
  const hc = cell * 0.7072;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const ax = x0 + i * cell, az = z0 + j * cell, bx = ax + cell, bz = az + cell;
    const cx = ax + cell / 2, cz = az + cell / 2;
    const inC = pointInPoly(cx, cz, polyW);
    const dE = distLine(cx, cz, polyW, true);
    if (inC && dE > hc + 0.01) {
      const a = node(i, j), b = node(i + 1, j), c = node(i + 1, j + 1), d = node(i, j + 1);
      up(a, b, c, [ax, az], [bx, az], [bx, bz]);
      up(a, c, d, [ax, az], [bx, bz], [ax, bz]);
      continue;
    }
    if (!inC && dE > hc + 0.01) continue;
    // 跨边界：多边形按格子矩形裁剪（Sutherland–Hodgman，裁剪窗为凸矩形）
    let P = polyW;
    for (const [axis, v, keepGreater] of [[0, ax, true], [0, bx, false], [1, az, true], [1, bz, false]]) {
      const out = [];
      const ins = (p) => (keepGreater ? p[axis] >= v : p[axis] <= v);
      for (let k = 0; k < P.length; k++) {
        const p = P[k], q = P[(k + 1) % P.length];
        const pi = ins(p), qi = ins(q);
        if (pi) out.push(p);
        if (pi !== qi) { const t = (v - p[axis]) / (q[axis] - p[axis]); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
      }
      P = out;
      if (P.length < 3) break;
    }
    if (P.length < 3) continue;
    const tris = THREE.ShapeUtils.triangulateShape(P.map(([x, z]) => new THREE.Vector2(x, z)), []);
    if (!tris.length) continue;
    const ids = P.map(([x, z]) => vert(x, z));
    for (const [a, b, c] of tris) up(ids[a], ids[b], ids[c], P[a], P[b], P[c]);
  }
}
void densify; void TIMBER;
