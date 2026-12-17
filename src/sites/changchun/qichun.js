import { approach } from '../../arch-cn/approach.js';
// 绮春园建筑群（乾隆三十余年并入，嘉庆时扩建；这里按乾隆末年的规模取其主要院落）：
// 南宫门与迎晖殿、中湖大岛敷春堂、西岸正觉寺、西北湖心凤麟洲、东北湖心涵秋馆、东南湖心鉴碧亭、四宜书屋、春泽斋。
// 五湖群岛之间以小桥相连；建筑灰瓦卷棚为主，寺庙黄/绿琉璃。锚点见 layout.QICHUN_SITES。归属：changchun 代理。
import { CSite, crossing, bridgeBetween } from './site.js';
import * as L from '../../world/layout.js';
import {ZHENGJUE} from '../../world/calibration.js';
import { includeDated, phaseFor } from '../../world/period.js';

const GG = { field: 'grey', edge: 'green' };
const YG = 'yellow_green_edge';

function gongmen(S) {
  S.court(-56, 38, 56, 52, 'paving');
  S.hall(0, 38, 'S', { n: 5, bw: 4.2, depth: 9, roof: 'xieshan', tiles: GG, dougong: 'sandou', painting: 'xuanzi', doors: { front: 'gatemid', back: 'open', sides: 'wall' }, platform: { height: 0.9, material: 'marble', steps: 'both' } }, { slots: true, text: '绮春园', name: '绮春园宫门' });
  S.wall([[-11, 38], [-44, 38], [-44, -36], [44, -36], [44, 38], [11, 38]], 'red');
  S.court(-42, -34, 42, 37, 'paving');
  S.hall(0, -12, 'S', { n: 5, bw: 4.4, depth: 11, roof: 'xieshan', tiles: GG, painting: 'xuanzi', platform: { height: 1.0, material: 'bluestone', steps: 'front' } }, { slots: true, text: '迎晖殿', name: '迎晖殿' });
  S.hall(-30, 14, 'E', { n: 3, bw: 3.6, depth: 7 });
  S.hall(30, 14, 'W', { n: 3, bw: 3.6, depth: 7 });
  for (const sx of [-1, 1]) { S.tree(sx * 16, 22, 'pine', 10); S.lantern(sx * 6, 8); }
}

function fuchuntang(S) {
  S.court(-40, 18, 40, 52, 'paving');
  S.clear(-40, -56, 40, 18);
  S.court(-1.3, -30, 1.3, 18, 'path', { fp: false });
  S.court(-14, -30, 14, -26, 'paving', { fp: false });
  S.wall([[-6, 52], [-42, 52], [-42, -58], [42, -58], [42, 52], [6, 52]], 'white');
  S.hall(0, 52, 'S', { n: 3, bw: 4.0, depth: 6.5, doors: { front: 'gatemid', back: 'open', sides: 'wall' }, roof: 'juanpeng_xieshan', tiles: 'grey', platform: { height: 0.6, material: 'bluestone', steps: 'both' } });
  S.hall(0, 14, 'S', { n: 7, bw: 4.2, depth: 11, roof: 'juanpeng_xieshan', tiles: 'grey', platform: { height: 0.9, material: 'bluestone', steps: 'front' } }, { slots: true, text: '敷春堂', name: '敷春堂', near: true });
  S.hall(-30, 34, 'E', { n: 3, bw: 3.4, depth: 6.5 });
  S.hall(30, 34, 'W', { n: 3, bw: 3.4, depth: 6.5 });
  S.corridor([[-6.5, 49], [-38, 49], [-38, 14], [-17, 14]], {});
  S.corridor([[6.5, 49], [38, 49], [38, 14], [17, 14]], {});
  S.tower(0, -36, 'S', { storeys: 2, n: 5, bw: 3.8, depth: 9.5, roof: 'xieshan', tiles: 'grey' }, { slots: true, text: '问月楼', name: '问月楼' });
  S.hall(-30, -18, 'E', { n: 3, bw: 3.2, depth: 6 });
  S.hall(30, -18, 'W', { n: 3, bw: 3.2, depth: 6 });
  for (const sx of [-1, 1]) { S.tree(sx * 16, 32, 'pine', 10); S.tree(sx * 16, -8, 'peach', 7); S.lantern(sx * 6, 2); }
  // 岛缘亭与岸柳
  S.pav(-52, 34, 'S', { shape: 'hex', size: 4.8, tiles: 'grey' });
  S.pav(52, -44, 'S', { shape: 'square', size: 4.6, tiles: { field: 'green', edge: 'yellow' } });
  for (const [x, z] of [[-60, -10], [58, 10], [-40, -62], [40, 62], [-55, 58]]) S.tree(x, z, 'willow', 11);
  const c = crossing(S.w(0, 58), 180);
  if (c) bridgeBetween(S.engine, S.out, c[0], c[1], { width: 4.5, detail: S.detail });
  const c2 = crossing(S.w(-40, 0), 270);
  if (c2) bridgeBetween(S.engine, S.out, c2[0], c2[1], { type: c2[2] > 40 ? 'zigzag' : undefined, width: 3.2, detail: S.detail });
}

function zhengjuesi(S) {
  S.court(-38, -56, 38, 50, 'paving');
  S.hall(0, 52, 'S', { n: 3, bw: 4.2, depth: 7, roof: 'xieshan', tiles: YG, painting: 'xuanzi', doors: { front: 'gatemid', back: 'open', sides: 'wall' }, platform: { height: 0.7, material: 'bluestone', steps: 'both' } }, { near: true, name: '正觉寺山门' });
  // 北侧与园墙共用边界，避免两面墙重叠；北角门由园墙模块统一开口。
  S.wall([[-7,52],[-40,52],[-40,-58]],'red',{openings:[{seg:0,at:10,type:'door',width:2.2,height:2.9}]});
  S.wall([[40,-58],[40,52],[7,52]],'red',{openings:[{seg:1,at:23,type:'door',width:2.2,height:2.9}]});
  for(const x of ZHENGJUE.northGateOffsets)S.court(x-1.2,-60,x+1.2,-48,'path',{fp:false});
  S.engine.registry.zhengjueCalibration={...ZHENGJUE,center:[S.cx,S.cz],templeRearZ:S.cz-58,templeFrontZ:S.cz+52};
  S.hall(0, 28, 'S', { n: 3, bw: 4.0, depth: 8, roof: 'xieshan', tiles: YG, painting: 'xuanzi', doors: { front: 'doors', back: 'doors', sides: 'wall' } }, { name: '天王殿' });
  S.hall(0, -4, 'S', { n: 5, bw: 4.4, depth: 12, roof: 'xieshan', tiers: 2, tiles: 'yellow', dougong: 'sandou', painting: 'xuanzi', platform: { height: 1.1, material: 'marble', balustrade: true, steps: 'front' } }, { slots: true, text: '三圣殿', near: true, name: '三圣殿' });
  // 山门两侧角门、钟鼓楼和两对配殿。楼层、间距及檐色属工作推演。
  for (const sx of [-1,1]) {
    const face=sx<0?'E':'W';
    S.court(sx*17-1.1,47,sx*17+1.1,56,'path',{fp:false,top:S.top-.01});
    S.tower(sx*28,39,face,{storeys:2,n:3,bw:2.8,depth:7.8,roof:'xieshan',tiles:YG},
      {name:sx<0?'正觉寺鼓楼':'正觉寺钟楼'});
    for(const z of [11,-20]) S.hall(sx*28,z,face,
      {n:5,bw:3.35,depth:7,tiles:{field:'grey',edge:'yellow'}},
      {name:'正觉寺'+(sx<0?'西':'东')+(z>0?'前':'后')+'配殿'});
  }
  // 三圣殿后、最上楼前补八角重檐文殊亭；尺寸与装修为明确标注的推演。
  S.pav(0, -24, 'S', { shape: 'oct', size: 9.4, tiers: 2, enclosed: true, seats: false, columnHeight: 4.2, tiles: YG, painting: 'xuanzi', platform: { height: .6, material: 'bluestone', steps: 1 } }, { name: '文殊亭', near: true });
  S.tower(0, -42, 'S', { storeys: 2, n: 9, bw: 3.55, depth: 9, roof: 'xieshan', tiles: YG, dougong: 'sandou', painting: 'xuanzi' }, { slots: true, text: '最上楼', name: '最上楼' });
  for (const sx of [-1, 1]) { S.tree(sx * 15, 40, 'bai', 9); S.tree(sx * 20, -24, 'pine', 10); S.lantern(sx * 6, 12); }
}

function fenglinzhou(S) {
  S.courtyard({ x: 0, z: -2, w: 52, d: 44, main: { tower: true, storeys: 2, n: 5, bw: 3.6, depth: 8.5, roof: 'xieshan', tiles: GG }, wings: { n: 3, bw: 3.2, depth: 6 }, gate: 'chuihua', wall: 'white', trees: ['peach', 'peach'], mainName: '凤麟洲', slots: true });
  S.pav(-26, 24, 'S', { shape: 'hex', size: 4.6, tiles: { field: 'green', edge: 'yellow' } });
  for (const [x, z] of [[28, 20], [-30, -6], [26, -26]]) S.tree(x, z, 'willow', 10);
  const c = crossing(S.w(0, 20), 180);
  if (c) bridgeBetween(S.engine, S.out, c[0], c[1], { type: c[2] > 30 ? 'zigzag' : undefined, width: 2.6, detail: S.detail });
}

function hanqiuguan(S) {
  S.courtyard({ x: 0, z: 4, w: 72, d: 58, main: { n: 5, bw: 3.8, depth: 9 }, wings: { n: 3, bw: 3.4, depth: 6.5 }, gate: 'chuihua', wall: 'white', trees: ['huai', 'huai', 'peach', 'peach'], mainName: '涵秋馆', slots: true });
  S.pav(-44, -30, 'S', { shape: 'square', size: 4.6, tiles: 'grey' });
  S.tower(42, -26, 'S', { storeys: 2, n: 3, bw: 3.6, depth: 7.5, roof: 'xieshan', tiles: 'grey' });
  for (const [x, z] of [[-48, 20], [48, 22], [0, 46]]) S.tree(x, z, 'willow', 11);
  const c = crossing(S.w(0, -30), 0);
  if (c) bridgeBetween(S.engine, S.out, c[0], c[1], { type: c[2] > 30 ? 'zigzag' : undefined, width: 3, detail: S.detail });
}

function jianbiting(S) {
  S.court(-12, -12, 12, 12, 'bluestone');
  S.pav(0, 0, 'S', { shape: 'oct', size: 8, tiers: 2, tiles: YG, painting: 'xuanzi', platform: { height: 0.8, material: 'marble', steps: 1, balustrade: true } }, { name: '鉴碧亭' });
  S.hall(0, -20, 'S', { n: 3, bw: 3.4, depth: 6 });
  for (const [x, z] of [[-18, 10], [18, 12], [16, -22]]) S.tree(x, z, 'willow', 10);
  const c = crossing(S.w(0, 12), 180);
  if (c) {
    const zig = c[2] > 30;
    const bridge = bridgeBetween(S.engine,S.out,c[0],c[1],{type:zig?'zigzag':undefined,width:2.6,detail:S.detail,straightEnds:true});
    const deck = bridge.position.y + (zig ? -.25 : 0);
    approach(S.engine,S.out.groups,'鉴碧亭北堍',c[0],deck,2.35,[[1990,897],[1987,888],[1987,881],[1990,876],[1990,872]]);
    approach(S.engine,S.out.groups,'鉴碧亭南堍',c[1],deck,2.35,[[1990,955],[1986,953.79]],'slab');
  }
}

function siyishuwu(S) {
  S.courtyard({ x: 0, z: 10, w: 64, d: 56, main: { n: 5, bw: 3.6, depth: 8.5 }, wings: { n: 3, bw: 3.2, depth: 6 }, gate: 'chuihua', wall: 'white', trees: ['bamboo', 'bamboo', 'wutong', 'wutong'], mainName: '四宜书屋', slots: true });
  S.court(-24, -38, 24, -18, 'paving');
  S.hall(0, -28, 'S', { n: 5, bw: 3.4, depth: 7 });
  S.tree(-30, -30, 'pine', 10); S.tree(30, -30, 'pine', 9);
}

function chunzezhai(S) {
  S.courtyard({ x: 0, z: -4, w: 50, d: 42, main: { n: 5, bw: 3.4, depth: 8 }, wings: { n: 3, bw: 3.0, depth: 5.5 }, gate: 'chuihua', wall: 'white', trees: ['peach', 'peach'], mainName: '春泽斋', slots: true });
  S.pav(28, 20, 'S', { shape: 'square', size: 4.4, tiles: 'grey' });
  S.tree(-28, 18, 'willow', 10);
}

function qingxiazhai(S) {
  S.courtyard({ x: 0, z: 0, w: 46, d: 40, main: { n: 5, bw: 3.4, depth: 7.5, roof: 'juanpeng_xieshan' }, wings: { n: 3, bw: 3.0, depth: 5.5 }, gate: 'chuihua', wall: 'white', trees: ['wutong', 'wutong'], mainName: '清夏斋', slots: true });
  S.pav(-26, 18, 'S', { shape: 'square', size: 4.2, tiles: 'grey' });
}

function shengdongshi(S) {
  S.courtyard({ x: 0, z: 2, w: 48, d: 44, main: { n: 5, bw: 3.6, depth: 8 }, wings: { n: 3, bw: 3.2, depth: 6 }, gate: 'chuihua', wall: 'grey', trees: ['pine', 'pine', 'bai', 'bai'], mainName: '生冬室', slots: true });
  S.tower(30, -20, 'S', { storeys: 2, n: 3, bw: 3.4, depth: 7, roof: 'xieshan', tiles: 'grey' });
}

function weizaotang(S) {
  S.courtyard({ x: 0, z: 0, w: 48, d: 44, main: { n: 5, bw: 3.6, depth: 8, roof: 'xieshan', tiles: GG }, wings: { n: 3, bw: 3.2, depth: 6 }, gate: 'hall', wall: 'white', trees: ['huai', 'huai'], mainName: '蔚藻堂', slots: true });
}

function hanhuilou(S) {
  const title=phaseFor(S.engine).year===1790?'联辉楼':'含晖楼';
  S.court(-20, -18, 20, 6, 'paving');
  S.tower(0, -8, 'S', { storeys: 2, n: 5, bw: 3.8, depth: 9, roof: 'xieshan', tiles: GG, painting: 'suzhi' }, { slots: true, text: title, name: title });
  S.hall(-24, 10, 'E', { n: 3, bw: 3.2, depth: 6 });
  S.hall(24, 10, 'W', { n: 3, bw: 3.2, depth: 6 });
  S.corridor([[-10, 6], [-10, 26], [10, 26], [10, 6]], {});
  S.court(-6, 26, 6, 34, 'bluestone');
  S.pav(0, 31, 'S', { shape: 'square', size: 4.6, tiles: { field: 'green', edge: 'yellow' } });
  S.tree(-22, 26, 'willow', 11); S.tree(22, 28, 'willow', 10);
}

// ---- 第 5 轮：镜头 11 新机位下绮春园岸上空地补的小院落（远景体量，全部 lod far、灰瓦卷棚为主）
// 锚点由脚本在 layout.QICHUN_SITES 之外的陆地上选取：离水 22–40 m（临水）、彼此相距 ≥ 120 m、离已有景区 ≥ 95 m。
const EXTRA = {
  chengxintang: { name: '澄心堂', center: [1270, 600], heading: 180, extent: [26, 24] },
  zhanqingxuan: { name: '湛清轩', center: [1400, 390], heading: 180, extent: [24, 20] },
  changhetang: { name: '畅和堂', center: [1560, 410], heading: 180, extent: [26, 24] },
  lvmanxuan: { name: '绿满轩', center: [1740, 640], heading: 180, extent: [26, 24] },
  zhaoliangxie: { name: '招凉榭', center: [1950, 730], heading: 270, extent: [22, 20] },
  jinglvting: { name: '镜绿亭', center: [2010, 540], heading: 180, extent: [20, 18] },
  zhanshi: { name: '展诗应律', center: [1480, 950], heading: 180, extent: [26, 24] },
  yanshousi: { name: '延寿寺', center: [1850, 940], heading: 180, extent: [24, 30] },
};
const smallCourt = (S, o = {}) => {
  S.courtyard({ x: 0, z: 0, w: o.w ?? 44, d: o.d ?? 38, main: { n: 5, bw: 3.4, depth: 7.5, roof: 'juanpeng_xieshan', tiles: 'grey', ...(o.main || {}) }, wings: { n: 3, bw: 3.0, depth: 5.5 }, gate: 'chuihua', wall: o.wall ?? 'white', trees: o.trees || ['pine', 'pine'], mainName: S.name, slots: false });
};
const EXTRA_BUILDERS = {
  chengxintang: (S) => { smallCourt(S, { trees: ['wutong', 'wutong'] }); S.pav(-26, 18, 'S', { shape: 'square', size: 4.2, tiles: 'grey' }); },
  zhanqingxuan: (S) => { S.court(-16, -10, 16, 8, 'bluestone'); S.hall(0, -2, 'S', { n: 5, bw: 3.4, depth: 7, roof: 'juanpeng_xieshan', tiles: 'grey' }, { name: S.name }); S.hall(-20, 8, 'E', { n: 3, bw: 3.0, depth: 5.5 }); S.pav(18, 12, 'S', { shape: 'hex', size: 4.4, tiles: 'grey' }); S.tree(-14, 14, 'willow', 10); },
  changhetang: (S) => smallCourt(S, { main: { roof: 'xieshan', tiles: { field: 'grey', edge: 'green' } }, trees: ['huai', 'huai'] }),
  lvmanxuan: (S) => { smallCourt(S, { w: 40, d: 36, trees: ['bamboo', 'bamboo'] }); S.tower(28, -14, 'S', { storeys: 2, n: 3, bw: 3.2, depth: 6.5, roof: 'xieshan', tiles: 'grey' }); },
  zhaoliangxie: (S) => { S.court(-14, -8, 14, 8, 'bluestone'); S.hall(0, 0, 'S', { n: 3, bw: 3.6, depth: 6.5, roof: 'juanpeng_xieshan', tiles: 'grey', lower: 'open' }, { name: S.name }); S.corridor([[-14, 6], [-24, 6], [-24, -12]], {}); S.tree(14, 12, 'willow', 10); },
  jinglvting: (S) => { S.court(-8, -8, 8, 8, 'bluestone'); S.pav(0, 0, 'S', { shape: 'square', size: 5.6, tiers: 2, tiles: { field: 'green', edge: 'yellow' }, painting: 'xuanzi' }, { name: S.name }); S.hall(0, -16, 'S', { n: 3, bw: 3.2, depth: 5.5 }); S.tree(-12, 6, 'willow', 9); },
  zhanshi: (S) => smallCourt(S, { trees: ['peach', 'peach'], wall: 'grey' }),
  yanshousi: (S) => {
    S.court(-22, -28, 22, 28, 'paving');
    S.wall([[-5, 30], [-24, 30], [-24, -30], [24, -30], [24, 30], [5, 30]], 'red');
    S.hall(0, 30, 'S', { n: 3, bw: 3.8, depth: 6.5, roof: 'xieshan', tiles: YG, doors: { front: 'gatemid', back: 'open', sides: 'wall' }, platform: { height: 0.6, material: 'bluestone', steps: 'both' } }, { name: '延寿寺山门' });
    S.hall(0, -8, 'S', { n: 5, bw: 4.0, depth: 10, roof: 'xieshan', tiles: YG, dougong: 'sandou', painting: 'xuanzi', platform: { height: 0.9, material: 'bluestone', steps: 'front' } }, { name: S.name });
    S.hall(-16, 12, 'E', { n: 3, bw: 3.2, depth: 6, tiles: { field: 'grey', edge: 'yellow' } });
    S.hall(16, 12, 'W', { n: 3, bw: 3.2, depth: 6, tiles: { field: 'grey', edge: 'yellow' } });
    S.tree(-10, 20, 'bai', 9); S.tree(10, 20, 'bai', 9);
  },
};

const BUILDERS = { gongmen, fuchuntang, zhengjuesi, fenglinzhou, hanqiuguan, jianbiting, siyishuwu, chunzezhai, qingxiazhai, shengdongshi, weizaotang, hanhuilou };

export function buildQichun(engine, out) {
  const sites = [];
  for (const [key, def] of Object.entries(L.QICHUN_SITES)) {
    // 研究将这些组群的现有形制归入嘉庆营建。1796 只是朝代分界，并非各自落成年。
    if (['fuchuntang','fenglinzhou','siyishuwu','chunzezhai','shengdongshi'].includes(key)
        && !includeDated(engine, def.name+'（嘉庆方案）',1796,'refs/V134.md#绮春园')) continue;
    if (key === 'gongmen' && !includeDated(engine, '绮春新宫门区', 1809, 'refs/V131.md#宫门')) continue;
    if (key === 'hanqiuguan' && !includeDated(engine, '涵秋馆', 1809, 'refs/V131.md#宫门')) continue;
    // V13.14：嘉庆“绮春园三十景”题咏名单（refs/V1312.md E1e/E1f）与确年（鉴碧亭 1811，refs/V1313.md E9a）：1790 默认隐藏
    if (['qingxiazhai','weizaotang','hanhuilou'].includes(key)
        && !includeDated(engine, def.name+'（嘉庆方案）',1796,'refs/V1312.md#判读')) continue;
    if (key === 'jianbiting' && !includeDated(engine, '鉴碧亭', 1811, 'refs/V1313.md#判读')) continue;
    if (key === 'zhengjuesi' && !includeDated(engine, '正觉寺', 1773, 'refs/V131.md#正觉寺')) continue;
    const S = new CSite(engine, def, out);
    try { BUILDERS[key]?.(S); } catch (e) { console.error(`[changchun] ${def.name} 构建出错:`, e.stack || e); }
    sites.push(S);
  }
  if (engine.params.get('qcExtra') !== '0') for (const [key, def] of Object.entries(EXTRA)) {
    // V13.14：展诗应律 嘉庆六年（1801）建成（refs/V1313.md E8a/E8b）；澄心堂、湛清轩、畅和堂、招凉榭列嘉庆三十景题咏（refs/V1312.md E1e/E1f）：1790 默认隐藏
    if (['chengxintang','zhanqingxuan','changhetang','zhaoliangxie'].includes(key)
        && !includeDated(engine, def.name+'（嘉庆方案）',1796,'refs/V1312.md#判读')) continue;
    if (key === 'zhanshi' && !includeDated(engine, def.name, 1801, 'refs/V1313.md#判读')) continue;
    const S = new CSite(engine, def, out);
    if (S.hidden) continue;
    try { EXTRA_BUILDERS[key](S); } catch (e) { console.error(`[changchun] ${def.name} 构建出错:`, e.stack || e); }
    sites.push(S);
  }
  return sites;
}
