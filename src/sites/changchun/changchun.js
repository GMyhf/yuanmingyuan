// 长春园建筑群（乾隆中期，约 1751–1770）：南岸宫门区澹怀堂 → 长桥 → 湖心大岛含经堂（三进 + 东西跨院 + 戏台），
// 西湖圆岛海岳开襟，西岸思永斋、茜园，北岸法慧寺（多宝琉璃塔）、宝相寺、泽兰堂，东北狮子林，东岸映清斋、如园、玉玲珑馆。
// 史料不全处按清代皇家园林的通常做法补全：宫门区红墙、殿宇灰筒瓦卷棚为主，寺庙与仙境题材用黄/绿琉璃。
// 坐标锚点见 layout.CHANGCHUN_SITES；局部坐标 +z = 正面（南）。归属：changchun 代理。
import { CSite, crossing, bridgeBetween, longBridge } from './site.js';
import { haiyueKaijin, glazedPagoda } from './special.js';
import * as L from '../../world/layout.js';

const GG = { field: 'grey', edge: 'green' };     // 灰瓦绿剪边
const YG = 'yellow_green_edge';                  // 绿心黄剪边

function danhuaitang(S) {
  // 宫门（长春园大宫门）+ 门前广场 + 宫墙
  S.court(-40, 36, 40, 54, 'paving');
  S.hall(0, 36, 'S', { n: 5, bw: 4.3, depth: 9, roof: 'xieshan', tiles: GG, dougong: 'sandou', painting: 'xuanzi', doors: { front: 'gatemid', back: 'open', sides: 'wall' }, platform: { height: 0.9, material: 'marble', steps: 'both' } }, { slots: true, text: '长春园', name: '长春园宫门' });
  S.wall([[-11, 36], [-46, 36], [-46, -12], [-24, -12]], 'red');
  S.wall([[11, 36], [46, 36], [46, -12], [24, -12]], 'red');
  // 宫门外东西朝房
  S.hall(-30, 46, 'S', { n: 5, bw: 3.3, depth: 6, doors: { front: 'mixed', back: 'wall', sides: 'wall' } });
  S.hall(30, 46, 'S', { n: 5, bw: 3.3, depth: 6, doors: { front: 'mixed', back: 'wall', sides: 'wall' } });
  // 澹怀堂院
  S.court(-45, -10, 45, 31.5, 'paving');
  S.hall(0, -2, 'S', { n: 9, bw: 4.2, depth: 12, roof: 'juanpeng_xieshan', tiles: 'grey', painting: 'suzhi', platform: { height: 0.9, material: 'bluestone', steps: 'front' } }, { slots: true, text: '澹怀堂', name: '澹怀堂' });
  S.hall(-33, 18, 'E', { n: 5, bw: 3.4, depth: 7 });
  S.hall(33, 18, 'W', { n: 5, bw: 3.4, depth: 7 });
  for (const sx of [-1, 1]) { S.tree(sx * 17, 22, 'pine', 10); S.lantern(sx * 6, 12); }
  // 东西跨院（值房）
  for (const sx of [-1, 1]) {
    S.courtyard({ x: sx * 74, z: 10, w: 44, d: 44, main: { n: 5, bw: 3.3, depth: 7 }, wings: { n: 3, bw: 3.0, depth: 5.5 }, gate: 'chuihua', wall: 'grey', trees: ['huai', 'huai'] });
  }
  // 后出廊到湖岸水榭（云容水态）
  S.corridor([[0, -10], [0, -40]], { seats: 'both' });
  S.court(-16, -60, 16, -40, 'bluestone');
  S.hall(0, -50, 'N', { n: 3, bw: 4.4, depth: 7, roof: 'juanpeng_xieshan', tiles: GG, doors: { front: 'open', back: 'open', sides: 'open' }, columnColor: 'red', platform: { height: 0.5, material: 'bluestone', steps: 'none' } }, { name: '云容水态' });
  for (const sx of [-1, 1]) { S.tree(sx * 24, -48, 'willow', 11); S.tree(sx * 40, -30, 'willow', 10); }
  // 北渡长桥 → 含经堂岛
  const a = S.w(0, -40);
  const c = crossing(a, 0);
  if (c) longBridge(S.engine, S.out, c[0], c[1], { width: 5, name: '含经堂长桥', detail: S.detail });
  void bridgeBetween;
}

function hanjingtang(S) {
  // ---------------- 中路（红墙三进）
  // 南端：码头 + 牌楼广场（三座牌楼）
  S.court(-30, 114, 30, 146, 'paving');
  S.paifang(0, 140, 'S', { width: 4.8, sideWidth: 3.6, height: 7.2 });
  S.paifang(-26, 126, 'W', { width: 4.2, sideWidth: 3.2, height: 6.4 });
  S.paifang(26, 126, 'E', { width: 4.2, sideWidth: 3.2, height: 6.4 });
  for (const sx of [-1, 1]) { S.tree(sx * 38, 120, 'pine', 10); S.tree(sx * 40, 138, 'willow', 11); }
  for (const sx of [-1, 1]) S.lantern(sx * 8, 120);
  S.hall(0, 109, 'S', { n: 5, bw: 4.2, depth: 8.5, roof: 'xieshan', tiles: GG, dougong: 'sandou', painting: 'xuanzi', doors: { front: 'gatemid', back: 'open', sides: 'wall' }, platform: { height: 0.9, material: 'marble', steps: 'both' } }, { slots: true, text: '含经堂', name: '含经堂宫门' });
  S.wall([[-10.5, 109], [-44, 109], [-44, -128], [44, -128], [44, 109], [10.5, 109]], 'red');
  // 一进：配殿、抄手廊、含经堂
  S.court(-43, 54, 43, 104.5, 'paving');
  S.hall(-27, 80, 'E', { n: 5, bw: 3.6, depth: 8 });
  S.hall(27, 80, 'W', { n: 5, bw: 3.6, depth: 8 });
  S.corridor([[-10.5, 105.5], [-40, 105.5], [-40, 46], [-16, 46]], {});
  S.corridor([[10.5, 105.5], [40, 105.5], [40, 46], [16, 46]], {});
  for (const sx of [-1, 1]) { S.tree(sx * 13, 94, 'pine', 11); S.tree(sx * 13, 66, 'baipi', 9); S.tree(sx * 33, 96, 'bai', 8); S.tree(sx * 33, 62, 'bai', 8); }
  // 第 6 轮（director §8 镜头 11：院内大片空铺地读成平面图）：一进院、牌楼广场、三进院补对植
  for (const sx of [-1, 1]) { S.tree(sx * 20, 58, 'huai', 10); S.tree(sx * 20, 101, 'huai', 10); S.tree(sx * 15, 120, 'huai', 10); S.tree(sx * 18, -30, 'bai', 8); }
  S.hall(0, 46, 'S', { n: 7, bw: 5.0, depth: 15, roof: 'xieshan', tiles: GG, dougong: 'sandou', painting: 'xuanzi', platform: { height: 1.3, material: 'marble', balustrade: true, steps: 'front' }, doors: { front: 'doors', back: 'doors', sides: 'wall' } }, { slots: true, text: '含经堂', name: '含经堂' });
  // 二进：淳化阁帖廊（东西长廊，外侧实墙嵌什锦窗）+ 淳化轩
  S.court(-43, -8, 43, 38.5, 'paving');
  S.corridor([[-36, 36], [-36, -6]], { wall: 'left', wallStyle: 'white', windows: true });
  S.corridor([[36, 36], [36, -6]], { wall: 'right', wallStyle: 'white', windows: true });
  S.hall(0, -14, 'S', { n: 7, bw: 4.6, depth: 13, roof: 'juanpeng_xieshan', tiles: 'grey', painting: 'suzhi', platform: { height: 1.0, material: 'bluestone', steps: 'front' } }, { slots: true, text: '淳化轩', name: '淳化轩' });
  for (const sx of [-1, 1]) { S.tree(sx * 21, 28, 'baipi', 9); S.tree(sx * 24, 14, 'pine', 10); S.tree(sx * 20, 2, 'huai', 10); S.tree(sx * 10, 20, 'peach', 6); }
  // 三进：蕴真斋（两层楼）、东西配房；北为花园院与后罩楼
  S.court(-43, -46, 43, -21, 'paving');
  S.tower(0, -52, 'S', { storeys: 2, n: 5, bw: 4.0, depth: 11, roof: 'xieshan', tiles: 'grey', lower: 'gallery' }, { slots: true, text: '蕴真斋', name: '蕴真斋' });
  S.hall(-31, -36, 'E', { n: 3, bw: 3.4, depth: 6.5 });
  S.hall(31, -36, 'W', { n: 3, bw: 3.4, depth: 6.5 });
  S.clear(-43, -104, 43, -58);
  S.court(-1.3, -104, 1.3, -58, 'path', { fp: false });
  for (const [x, z, sp] of [[-22, -72, 'pine'], [22, -70, 'pine'], [-24, -94, 'peach'], [24, -95, 'bai'], [-8, -86, 'peach']]) S.tree(x, z, sp, sp === 'pine' ? 10 : 8);
  S.rock(10, -84, 3.4, 'peak');
  S.court(-43, -126.5, 43, -104, 'paving');
  S.tower(0, -114, 'S', { storeys: 2, n: 9, bw: 3.6, depth: 9, roof: 'juanpeng_xieshan', tiles: 'grey', lower: 'closed', gallery: 1.2 }, { name: '后罩楼' });
  S.hall(-31, -114, 'S', { n: 3, bw: 3.2, depth: 7 });
  S.hall(31, -114, 'S', { n: 3, bw: 3.2, depth: 7 });

  // ---------------- 东路：戏台院、三友轩、静莲斋、待月楼
  S.court(50, 54, 104, 110, 'paving');
  S.wall([[50, 62], [50, 110], [104, 110], [104, 54], [50, 54], [50, 58]], 'white');
  S.hall(77, 63, 'S', { n: 5, bw: 3.6, depth: 8.5, roof: 'juanpeng_xieshan', tiles: 'grey' }, { name: '看戏殿' });
  S.hall(77, 100, 'N', { bays: [7.2], depth: 7.2, columnHeight: 4.2, roof: 'xieshan', tiles: GG, painting: 'hexi', columnColor: 'red', doors: { front: 'open', back: 'wall', sides: 'open' }, platform: { height: 1.5, material: 'bluestone', steps: 'none' } }, { name: '戏台' });
  S.corridor([[54, 72], [54, 102]], { wall: 'left', wallStyle: 'white' });
  S.corridor([[100, 72], [100, 102]], { wall: 'right', wallStyle: 'white' });
  S.courtyard({ x: 77, z: 22, w: 54, d: 54, main: { n: 5, bw: 3.6, depth: 8.5 }, wings: { n: 3, bw: 3.2, depth: 6 }, gate: 'chuihua', wall: 'white', trees: ['peach', 'peach', 'bamboo', 'bamboo'], mainName: '三友轩', slots: true });
  S.courtyard({ x: 77, z: -36, w: 54, d: 54, main: { n: 5, bw: 3.6, depth: 8.5, roof: 'xieshan', tiles: GG }, wings: { n: 3, bw: 3.2, depth: 6 }, gate: 'chuihua', wall: 'white', trees: ['huai', 'huai', 'peach', 'peach'], mainName: '静莲斋', slots: true });
  S.wall([[52, -128], [102, -128], [102, -66], [52, -66], [52, -128]], 'white', { openings: [{ seg: 2, at: 25, type: 'moon', r: 1.2 }] });
  S.clear(52, -128, 102, -66);
  S.court(60, -124, 94, -104, 'paving', { fp: false });
  S.tower(77, -114, 'S', { storeys: 2, n: 5, bw: 3.8, depth: 9, roof: 'juanpeng_xieshan', tiles: 'grey' }, { slots: true, text: '待月楼', name: '待月楼' });
  S.pav(92, -80, 'S', { shape: 'square', size: 4.6, tiles: 'grey' });
  S.corridor([[58, -104], [58, -76], [86, -76]], {});
  S.tree(68, -90, 'pine', 10); S.tree(84, -94, 'peach', 7);

  // ---------------- 西路：涵光室、霞翥楼、梵香楼、西北花园
  S.courtyard({ x: -77, z: 82, w: 54, d: 56, main: { n: 5, bw: 3.8, depth: 9 }, wings: { n: 3, bw: 3.4, depth: 6.5 }, gate: 'chuihua', wall: 'white', trees: ['pine', 'pine', 'huai', 'huai'], mainName: '涵光室', slots: true });
  S.courtyard({ x: -77, z: 24, w: 54, d: 54, main: { tower: true, storeys: 2, n: 5, bw: 3.8, depth: 9, roof: 'xieshan', tiles: 'grey' }, wings: { n: 3, bw: 3.2, depth: 6 }, gate: 'chuihua', wall: 'white', trees: ['wutong', 'wutong'], mainName: '霞翥楼', slots: true });
  S.court(-104, -63, -50, -9, 'paving');
  S.wall([[-80, -9], [-104, -9], [-104, -63], [-50, -63], [-50, -9], [-74, -9]], 'white');
  S.tower(-77, -40, 'S', { storeys: 2, n: 3, bw: 4.4, depth: 9, roof: 'xieshan', tiles: YG, dougong: 'sandou', painting: 'xuanzi' }, { slots: true, text: '梵香楼', name: '梵香楼' });
  S.hall(-96, -22, 'E', { n: 3, bw: 3.2, depth: 6, tiles: { field: 'grey', edge: 'yellow' } });
  S.hall(-58, -22, 'W', { n: 3, bw: 3.2, depth: 6, tiles: { field: 'grey', edge: 'yellow' } });
  S.tree(-94, -56, 'bai', 9); S.tree(-60, -56, 'bai', 9);
  S.courtyard({ x: -77, z: -98, w: 54, d: 58, main: { n: 5, bw: 3.6, depth: 8, roof: 'juanpeng_xieshan' }, wings: false, gate: 'chuihua', wall: 'white', trees: ['pine', 'pine', 'peach', 'peach'], mainName: '理心楼' });
  S.pav(-62, -86, 'S', { shape: 'hex', size: 4.2, tiles: 'grey' });

  // ---------------- 岛缘：亭、水榭、叠石、岸柳（其余由植被模块成林）
  S.pav(-150, 118, 'S', { shape: 'hex', size: 5.2, tiles: 'grey', platform: { height: 0.6, material: 'bluestone', steps: 1 } });
  S.pav(150, 120, 'S', { shape: 'square', size: 5.0, tiles: 'grey' });
  S.pav(-160, -118, 'S', { shape: 'oct', size: 6.0, tiers: 2, tiles: { field: 'green', edge: 'yellow' }, painting: 'xuanzi', platform: { height: 0.9, material: 'bluestone', steps: 1 } }, { name: '得胜概' });
  S.pav(160, -120, 'S', { shape: 'square', size: 4.8, tiers: 2, tiles: GG });
  S.court(186, -16, 200, 8, 'bluestone');
  S.hall(192, -4, 'E', { n: 3, bw: 4.0, depth: 6, doors: { front: 'open', back: 'open', sides: 'open' }, columnColor: 'red', platform: { height: 0.4, material: 'bluestone', steps: 'none' } }, { name: '东水榭' });
  S.court(-200, -6, -186, 18, 'bluestone');
  S.hall(-192, 6, 'W', { n: 3, bw: 4.0, depth: 6, doors: { front: 'open', back: 'open', sides: 'open' }, columnColor: 'red', platform: { height: 0.4, material: 'bluestone', steps: 'none' } }, { name: '西水榭' });
  // 东翼园林：澄波小院（临东湖）+ 曲廊；西翼：山房
  S.courtyard({ x: 150, z: 40, w: 40, d: 34, main: { n: 3, bw: 3.8, depth: 7 }, wings: false, gate: 'chuihua', wall: 'white', trees: ['peach', 'pine'], mainName: '澄波榭' });
  S.corridor([[150, 23], [150, 4], [186, -4]], {});
  S.tower(140, -62, 'S', { storeys: 2, n: 3, bw: 3.6, depth: 7.5, roof: 'xieshan', tiles: 'grey' }, { name: '观澜楼' });
  S.court(126, -52, 154, -48, 'paving', { fp: false });
  S.courtyard({ x: -150, z: -30, w: 40, d: 36, main: { n: 3, bw: 3.8, depth: 7 }, wings: false, gate: 'chuihua', wall: 'white', trees: ['pine', 'bamboo'], mainName: '山房' });
  S.corridor([[-150, -48], [-150, -86], [-158, -112]], {});
  S.rock(-150, -104, 3.4, 'group'); S.rock(-170, -134, 2.8, 'group'); S.rock(140, 108, 2.6, 'group'); S.rock(150, -104, 3.0, 'group');
  for (const [x, z] of [[-200, 50], [-200, -40], [200, 36], [200, -50], [-120, 148], [120, 146], [-140, -150], [140, -150], [60, -148], [-60, -148]]) S.tree(x, z, 'willow', 11);
}

function siyongzhai(S) {
  const f = S.courtyard({ x: 0, z: 24, w: 62, d: 48, main: { n: 7, bw: 3.8, depth: 9.5 }, wings: { n: 3, bw: 3.4, depth: 6.5 }, gate: 'hall', wall: 'white', trees: ['pine', 'pine', 'peach', 'peach'], mainName: '思永斋', slots: true });
  S.court(-30, -48, 30, -1, 'paving');
  S.wall([[-31, 0], [-31, -48], [31, -48], [31, 0]], 'white');
  S.tower(0, -34, 'S', { storeys: 2, n: 5, bw: 3.6, depth: 9, roof: 'juanpeng_xieshan', tiles: 'grey' }, { name: '山色湖光共一楼' });
  S.corridor([[-22, -6], [-22, -28]], {}); S.corridor([[22, -6], [22, -28]], {});
  S.tree(-14, -16, 'wutong', 9); S.tree(14, -16, 'huai', 9);
  void f;
}

function qianyuan(S) {
  S.courtyard({ x: 0, z: 0, w: 52, d: 46, main: { n: 5, bw: 3.6, depth: 8.5 }, wings: { n: 3, bw: 3.2, depth: 6 }, gate: 'hall', wall: 'white', trees: ['peach', 'peach', 'pine', 'pine'], mainName: '茜园', slots: true });
  S.pav(-34, -26, 'S', { shape: 'hex', size: 4.4, tiles: 'grey' });
  S.rock(-30, -20, 2.8, 'peak');
}

function xiaoyoutian(S) {
  S.court(-14, -10, 14, 14, 'bluestone');
  S.pav(0, -2, 'S', { shape: 'hex', size: 7.0, tiers: 2, tiles: { field: 'green', edge: 'yellow' }, painting: 'xuanzi', platform: { height: 0.6, material: 'marble', steps: 1 } }, { name: '小有天' });
  S.hall(0, 12, 'S', { n: 3, bw: 3.6, depth: 5.5, doors: { front: 'open', back: 'open', sides: 'open' }, platform: { height: 0.4, material: 'bluestone', steps: 'none' } });
  for (const [x, z] of [[-16, 6], [16, -6], [-10, -18]]) S.tree(x, z, 'willow', 10);
  const c = crossing(S.w(0, 10), 180);
  if (c) bridgeBetween(S.engine, S.out, c[0], c[1], { width: 3.6, detail: S.detail });
}

function fahuisi(S) {
  S.court(-30, -56, 30, 48, 'paving');
  S.hall(0, 50, 'S', { n: 3, bw: 4.2, depth: 7, roof: 'xieshan', tiles: YG, painting: 'xuanzi', doors: { front: 'gatemid', back: 'open', sides: 'wall' }, platform: { height: 0.7, material: 'bluestone', steps: 'both' } }, { name: '法慧寺山门' });
  S.wall([[-7, 50], [-32, 50], [-32, -58], [32, -58], [32, 50], [7, 50]], 'red');
  S.hall(0, 14, 'S', { n: 5, bw: 4.4, depth: 12, roof: 'xieshan', tiers: 2, tiles: YG, dougong: 'sandou', painting: 'xuanzi', platform: { height: 1.1, material: 'marble', balustrade: true, steps: 'front' } }, { slots: true, text: '法慧寺', name: '法慧寺' });
  S.hall(-23, 34, 'E', { n: 3, bw: 3.6, depth: 7, tiles: { field: 'grey', edge: 'yellow' } });
  S.hall(23, 34, 'W', { n: 3, bw: 3.6, depth: 7, tiles: { field: 'grey', edge: 'yellow' } });
  // 多宝琉璃塔（殿后正中）
  const [px, pz] = S.w(0, -32);
  const h = glazedPagoda(S.kit, px, S.top, pz, { storeys: 7, r: 4.0 });
  S.engine.footprints.addCircle(px, pz, 7.5, 'changchun-court');
  S.out.stats.pagodaH = h;
  S.hall(-23, -36, 'E', { n: 3, bw: 3.4, depth: 6 });
  S.hall(23, -36, 'W', { n: 3, bw: 3.4, depth: 6 });
  S.hall(0, -51, 'S', { n: 5, bw: 3.4, depth: 6.5, tiles: { field: 'grey', edge: 'yellow' } });
  for (const sx of [-1, 1]) {
    S.tower(sx * 18, 42, sx < 0 ? 'E' : 'W', { storeys: 2, bays: [4.2], depth: 4.2, roof: 'xieshan', tiles: { field: 'grey', edge: 'yellow' }, lower: 'closed', platform: { height: 0.6, material: 'bluestone', steps: 'front' } }, { name: sx < 0 ? '钟楼' : '鼓楼', lanterns: false });
    S.tree(sx * 12, 26, 'pine', 10); S.tree(sx * 15, -12, 'bai', 9); S.tree(sx * 26, 2, 'bai', 8); S.tree(sx * 12, -46, 'pine', 9); S.lantern(sx * 6, 28);
  }
  S.urn(0, 27, 'incense', 1.9);
}

function baoxiangsi(S) {
  S.court(-34, -58, 34, 52, 'paving');
  S.hall(0, 54, 'S', { n: 3, bw: 4.2, depth: 7, roof: 'xieshan', tiles: GG, painting: 'xuanzi', doors: { front: 'gatemid', back: 'open', sides: 'wall' }, platform: { height: 0.7, material: 'bluestone', steps: 'both' } }, { name: '宝相寺山门' });
  S.wall([[-7, 54], [-36, 54], [-36, -60], [36, -60], [36, 54], [7, 54]], 'red');
  S.hall(0, 30, 'S', { n: 3, bw: 4.0, depth: 8, roof: 'xieshan', tiles: GG, painting: 'xuanzi', doors: { front: 'doors', back: 'doors', sides: 'wall' } }, { name: '天王殿' });
  S.hall(0, -6, 'S', { n: 5, bw: 4.6, depth: 13, roof: 'wudian', tiers: 2, tiles: 'yellow', dougong: 'sandou', painting: 'xuanzi', platform: { height: 1.2, material: 'marble', balustrade: true, steps: 'front' } }, { slots: true, text: '宝相寺', name: '宝相寺' });
  S.hall(-26, 14, 'E', { n: 3, bw: 3.6, depth: 7, tiles: GG });
  S.hall(26, 14, 'W', { n: 3, bw: 3.6, depth: 7, tiles: GG });
  S.hall(-26, -44, 'S', { n: 3, bw: 3.2, depth: 6 });
  S.hall(26, -44, 'S', { n: 3, bw: 3.2, depth: 6 });
  S.tower(0, -44, 'S', { storeys: 2, n: 5, bw: 3.8, depth: 9, roof: 'xieshan', tiles: { field: 'green', edge: 'yellow' }, dougong: 'sandou', painting: 'xuanzi' }, { name: '宝相寺后楼' });
  for (const sx of [-1, 1]) {
    S.tower(sx * 22, 44, sx < 0 ? 'E' : 'W', { storeys: 2, bays: [4.2], depth: 4.2, roof: 'xieshan', tiles: GG, lower: 'closed', platform: { height: 0.6, material: 'bluestone', steps: 'front' } }, { name: sx < 0 ? '钟楼' : '鼓楼', lanterns: false });
    S.tree(sx * 14, 40, 'bai', 9); S.tree(sx * 22, -26, 'pine', 10); S.tree(sx * 26, 30, 'pine', 9); S.tree(sx * 6, 22, 'baipi', 8); S.lantern(sx * 5, 9);
    // 碑亭
    S.pav(sx * 13, 15, 'S', { shape: 'square', size: 4.4, tiers: 2, tiles: 'yellow', painting: 'xuanzi', seats: false, platform: { height: 0.5, material: 'marble', steps: 1 } });
  }
  S.urn(0, 12, 'incense', 2.0); S.urn(0, 20, 'ding', 1.8);
}

function zelantang(S) {
  S.courtyard({ x: 0, z: 16, w: 60, d: 54, main: { n: 5, bw: 3.9, depth: 9, roof: 'xieshan', tiles: GG }, wings: { n: 3, bw: 3.4, depth: 6.5 }, gate: 'hall', wall: 'white', trees: ['huai', 'huai', 'peach', 'peach'], mainName: '泽兰堂', slots: true });
  S.clear(-30, -48, 40, -14);
  S.court(-16, -27, 4, -24, 'paving', { fp: false });
  S.hall(-6, -32, 'S', { n: 5, bw: 3.4, depth: 7, roof: 'juanpeng_xieshan' });
  S.tree(-22, -20, 'peach', 7); S.tree(10, -20, 'peach', 7); S.tree(20, -42, 'pine', 9);
  S.corridor([[16, -32], [34, -32], [34, -44]], {});
  S.pav(34, -48, 'S', { shape: 'square', size: 4.6, tiles: 'grey' });
  S.tree(-36, -30, 'pine', 10); S.tree(42, -24, 'willow', 10);
}

function shizilin(S) {
  // 仿苏州狮子林：白粉墙围合、湖石假山为主，散置小轩与亭
  S.wall([[-44, 48], [-44, -48], [44, -48], [44, 48], [-44, 48]], 'white', { openings: [{ seg: 3, at: 40, type: 'moon', r: 1.2 }] });
  S.clear(-42, -46, 42, 46);
  S.court(-40, 22, 0, 44, 'paving');
  S.hall(-20, 30, 'S', { n: 5, bw: 3.4, depth: 7.5, roof: 'juanpeng_xieshan' }, { slots: true, text: '狮子林', name: '狮子林' });
  S.hall(24, 32, 'W', { n: 3, bw: 3.2, depth: 6 }, { name: '纳景堂' });
  S.corridor([[-38, 18], [-38, -30], [-12, -40]], { wall: 'left', wallStyle: 'white', windows: true });
  S.pav(22, -30, 'S', { shape: 'hex', size: 4.4, tiles: 'grey', platform: { height: 1.8, material: 'bluestone', steps: 1 } });
  S.tower(30, -4, 'W', { storeys: 2, n: 3, bw: 3.4, depth: 7, roof: 'xieshan', tiles: 'grey' }, { name: '清閟阁' });
  for (const [x, z, s] of [[-8, 0, 4.2], [6, -14, 3.6], [-20, -18, 3.4], [10, 10, 2.8], [-2, -30, 3.0], [14, -34, 2.6]]) S.rock(x, z, s, 'group');
  S.tree(-30, 0, 'pine', 9); S.tree(36, 22, 'bai', 8);
}

function yulinglong(S) {
  S.courtyard({ x: 0, z: 2, w: 46, d: 38, main: { n: 5, bw: 3.4, depth: 7.5 }, wings: { n: 3, bw: 3.0, depth: 5.5 }, gate: 'chuihua', wall: 'white', trees: ['peach', 'peach'], mainName: '玉玲珑馆', slots: true });
  for (const [x, z] of [[-26, 18], [24, -18], [-22, -20]]) S.tree(x, z, 'willow', 10);
  const c = crossing(S.w(20, 0), 90);
  if (c) bridgeBetween(S.engine, S.out, c[0], c[1], { width: 4, detail: S.detail });
}

function yingqingzhai(S) {
  S.courtyard({ x: 0, z: -4, w: 56, d: 48, main: { n: 5, bw: 3.6, depth: 8.5 }, wings: { n: 3, bw: 3.2, depth: 6 }, gate: 'chuihua', wall: 'white', trees: ['pine', 'pine'], mainName: '映清斋', slots: true });
  S.court(-12, 24, 12, 34, 'bluestone');
  S.hall(0, 30, 'S', { n: 3, bw: 3.8, depth: 6, doors: { front: 'open', back: 'open', sides: 'open' }, columnColor: 'red', platform: { height: 0.4, material: 'bluestone', steps: 'none' } });
  S.tree(-22, 30, 'willow', 11); S.tree(22, 30, 'willow', 10);
}

function ruyuan(S) {
  S.courtyard({ x: -12, z: 6, w: 52, d: 46, main: { n: 5, bw: 3.6, depth: 8 }, wings: { n: 3, bw: 3.2, depth: 6 }, gate: 'chuihua', wall: 'white', trees: ['peach', 'peach', 'bamboo', 'bamboo'], mainName: '如园', slots: true });
  S.tower(32, -26, 'S', { storeys: 2, n: 3, bw: 3.6, depth: 7.5, roof: 'xieshan', tiles: 'grey' }, { name: '延清堂' });
  S.pav(32, 22, 'S', { shape: 'square', size: 4.6, tiles: 'grey' });
  S.corridor([[32, -18], [32, 16]], {});
  S.rock(28, 2, 3.0, 'peak');
}

const BUILDERS = { danhuaitang, hanjingtang, haiyuekaijin: (S) => haiyueKaijin(S), siyongzhai, qianyuan, xiaoyoutian, fahuisi, baoxiangsi, zelantang, shizilin, yulinglong, yingqingzhai, ruyuan };

/** 长春园全部景区；返回各景区 CSite */
export function buildChangchun(engine, out) {
  const sites = [];
  for (const [key, def] of Object.entries(L.CHANGCHUN_SITES)) {
    const S = new CSite(engine, def, out);
    try { BUILDERS[key]?.(S); } catch (e) { console.error(`[changchun] ${def.name} 构建出错:`, e.stack || e); }
    sites.push(S);
  }
  return sites;
}
