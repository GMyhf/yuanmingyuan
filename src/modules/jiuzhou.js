// JIUZHOU：圆明园中轴与后湖 —— 大宫门、出入贤良门、正大光明殿院落、勤政亲贤、前湖、九州清晏三进殿宇与游廊、
// 后湖环列八岛院落（镂月开云、天然图画、碧桐书院、慈云普护、上下天光、杏花春馆、坦坦荡荡、茹古涵今）、
// 上下天光临水楼阁与曲桥桥亭、岛间桥梁。
// 建筑构件暂用 src/sites/jiuzhou/arch.js（临时版）；arch-cn 就绪后替换。
// 产出：engine.footprints（建筑/院落/墙/廊/桥占地）、engine.slots（lantern、lion、plaque、urn、rock、specimen_tree）、
// engine.registry.jiuzhou（各景区锚点与地坪高度）。归属：jiuzhou。
import { Geo } from '../sites/jiuzhou/geo.js';
import { materials, C } from '../sites/jiuzhou/materials.js';
import * as A from '../sites/jiuzhou/arch.js';
import { buildSites } from '../sites/jiuzhou/sites.js';

export async function build(engine) {
  const t0 = performance.now();
  const M = materials();
  const stats = buildSites(engine, M);
  console.log(`[jiuzhou] ${stats.sites} 处景区、${stats.buildings} 座建筑、${(stats.tris / 1e6).toFixed(2)} M 三角形、${stats.meshes} 个网格，构建 ${Math.round(performance.now() - t0)} ms`);
}

// 近景检查：?world=1 时在测试场景里构建真实地形、水面与本模块（以及 extra= 指定的模块），返回各景区近景机位
const WORLD_VIEWS = [
  { pos: [-62, 42, 560], target: [0, 5, 478], fov: 45 },     // 0 正大光明殿与出入贤良门
  { pos: [75, 38, 268], target: [5, 4, 185], fov: 45 },      // 1 九州清晏三进
  { pos: [-28, 20, -40], target: [0, 6, -112], fov: 45 },    // 2 上下天光
  { pos: [60, 40, 660], target: [0, 4, 600], fov: 45 },      // 3 大宫门
  { pos: [-150, 30, 60], target: [-175, 3, 0], fov: 45 },    // 4 坦坦荡荡
  { pos: [80, 35, 60], target: [125, 3, 120], fov: 50 },     // 5 镂月开云
];
async function worldTest(engine) {
  for (const o of engine.scene.children) if (o.name === 'testGround') o.visible = false;
  const extra = (engine.params.get('extra') || '').split(',').filter(Boolean);
  for (const name of ['terrain', 'water', ...extra]) {
    try { const m = await import(`./${name}.js`); await m.build(engine); } catch (e) { console.error(`[jiuzhou] test: ${name} 构建失败`, e.stack || e); }
  }
  await build(engine);
  return { views: WORLD_VIEWS };
}

export async function test(engine) {
  if (engine.params.get('world')) return worldTest(engine);
  const M = materials();
  const G = new Geo();
  const det = engine.quality.detail;
  // 主殿（七开间歇山，斗拱，月台栏杆）
  G.frame(0, 0, 0, 0);
  A.hall(G, M, { n: 7, mb: 5.4, dec: 0.93, d: 15, colH: 5.2, platH: 1.6, porch: 2.4, front: 'mixed', dougong: true, roof: 'xieshan', balustrade: true, steps: 'triple', beasts: 5, detail: det });
  // 硬山小屋
  G.frame(-34, 0, 6, 0);
  A.hall(G, M, { n: 3, mb: 3.6, d: 6.5, colH: 3.2, platH: 0.45, front: 'mixed', roof: 'yingshan', detail: det });
  // 卷棚歇山
  G.frame(34, 0, 6, 0);
  A.hall(G, M, { n: 5, mb: 3.6, d: 7.5, colH: 3.4, platH: 0.6, porch: 1.4, front: 'mixed', roof: 'xieshan', juan: true, detail: det });
  // 六角亭、八角重檐、四角
  G.frame(-20, 0, 32, 0);
  A.pavilion(G, M, { sides: 6, R: 2.4 });
  G.frame(-8, 0, 34, 0);
  A.pavilion(G, M, { sides: 4, R: 2.0, roof: 'cross' });
  // 楼阁
  G.frame(22, 0, 34, 0);
  A.tower(G, M, { lower: { n: 3, mb: 3.8, d: 9, colH: 3.8, platH: 0.9, front: 'open', back: 'open', sideWalls: 'open', colColor: C.green }, upper: { n: 3, mb: 3.8, d: 9, colH: 3.2, front: 'doors', roof: 'xieshan', colColor: C.green }, detail: det });
  // 游廊 + 院墙 + 门
  G.frame(0, 0, 0, 0);
  A.corridor(G, M, [[-30, 22], [-22, 22], [-22, 30]], {});
  A.wall(G, M, [[-48, -16], [-48, 20], [-40, 20]], { style: 'white' });
  A.wall(G, M, [[-48, -18], [-26, -18]], { style: 'red' });
  A.wall(G, M, [[40, 20], [52, 20], [52, -16]], { style: 'rubble' });
  G.frame(-35.5, 0, 20, 0);
  A.gate(G, M, {});
  G.frame(0, 0, 0, 0);
  A.pave(G, M, 0, 22, 20, 8, { mode: 0 });
  A.pave(G, M, 0, 22, 3, 8, { mode: 1, y: 0.1 });
  // 石拱桥、曲桥
  G.frame(-40, 0, 45, Math.PI / 2);
  A.archBridge(G, M, { L: 22, w: 4.5, span: 7, rise: 3, yWater: -1.5 });
  G.frame(0, 0, 0, 0);
  A.flatBridge(G, M, [[10, 48], [18, 52], [26, 48], [34, 52]], { y: 1.0, yWater: -0.5, rail: 'wood' });
  for (const m of G.meshes('jztest')) engine.add(m, { castShadow: true, receiveShadow: true });
  return {
    views: [
      { pos: [-38, 30, 75], target: [0, 4, 10], fov: 42, sun: { azimuth: 140, elevation: 35 } },
      { pos: [10, 7, 34], target: [0, 6, 6], fov: 50, sun: { azimuth: 140, elevation: 35 } },
      { pos: [40, 14, 60], target: [20, 5, 34], fov: 40, sun: { azimuth: 140, elevation: 35 } },
    ],
  };
}
