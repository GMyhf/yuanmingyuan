// JIUZHOU：圆明园中轴与后湖 —— 大宫门、出入贤良门、正大光明殿院落、勤政亲贤、前湖、九州清晏三进殿宇与游廊、
// 后湖环列八岛院落（镂月开云、天然图画、碧桐书院、慈云普护、上下天光、杏花春馆、坦坦荡荡、茹古涵今）、
// 上下天光临水楼阁与曲桥桥亭、岛间桥梁。
// 建筑全部用 arch-cn（殿堂、楼阁、亭、游廊、墙、门、桥、木栏杆）；院落地面与小品（海墁、甬路、散水、树池、影壁、
// 旗杆、驳岸、踏跺）在 src/sites/jiuzhou/ground.js，同样写进 arch-cn Kit 并按材质合并。
// 产出：engine.footprints（建筑/院落/墙/廊/桥占地）、engine.slots（lantern、lion、plaque、urn、rock、specimen_tree）、
// engine.registry.jiuzhou（各景区锚点与地坪高度）。归属：jiuzhou。
import { buildSites } from '../sites/jiuzhou/sites.js';

export async function build(engine) {
  const t0 = performance.now();
  const stats = await buildSites(engine, null);
  console.log(`[jiuzhou] ${stats.sites} 处景区、${stats.buildings} 座建筑、${(stats.tris / 1e6).toFixed(2)} M 三角形、${stats.meshes} 个网格组（${stats.draws} 个绘制网格），构建 ${Math.round(performance.now() - t0)} ms`);
}

// 近景检查：?world=1 时在测试场景里构建真实地形、水面与本模块（以及 extra= 指定的模块），返回各景区近景机位
const WORLD_VIEWS = [
  { pos: [-62, 42, 560], target: [0, 5, 478], fov: 45 },     // 0 正大光明殿与出入贤良门
  { pos: [75, 38, 268], target: [5, 4, 185], fov: 45 },      // 1 九州清晏三进
  { pos: [-22, 9, -76], target: [0, 4, -106], fov: 50 },     // 2 上下天光：水上楼阁与平台
  { pos: [60, 40, 660], target: [0, 4, 600], fov: 45 },      // 3 大宫门
  { pos: [-150, 30, 60], target: [-175, 3, 0], fov: 45 },    // 4 坦坦荡荡
  { pos: [80, 35, 60], target: [125, 3, 120], fov: 50 },     // 5 镂月开云
  { pos: [16, 5.5, 522], target: [0, 3, 486], fov: 50 },     // 6 正大光明殿前院近景（人眼略高）
  { pos: [-34, 11, 590], target: [-2, 0.5, 556], fov: 50 },  // 7 金水河、出入贤良门
  { pos: [38, 16, 706], target: [0, 4, 640], fov: 50 },      // 8 大宫门外：影壁、旗杆
  { pos: [66, 22, 238], target: [58, 1, 200], fov: 50 },     // 9 九州清晏东路院落
  { pos: [0, 160, 600.1], target: [0, 0, 600], fov: 50 },    // 10 俯视：宫门区（检查用）
  { pos: [62, 3.2, 214.5], target: [57.5, 1.6, 196], fov: 55 }, // 11 东路四合院内（人眼）：甬路、树池、散水
  { pos: [12, 4.5, 571], target: [0, 1.0, 556], fov: 55 },   // 12 金水河御桥近景
  { pos: [-160, 6.5, 17], target: [-168, 0.5, 2], fov: 55 },  // 13 坦坦荡荡金鱼池近景
  { pos: [-28, 5, -82], target: [-42, 1.5, -98], fov: 50 },   // 14 上下天光曲桥与方亭（桥下木柱）
  { pos: [-62, 22, 548], target: [-28, 2, 506], fov: 45 },    // 15 正大光明西配殿与中院古松（r4：拉远）
  { pos: [64, 6, -94], target: [50, 1.2, -112], fov: 50 },    // 16 上下天光东桥头：青石月台与踏步
  { pos: [42, 14, 272], target: [12, 1.5, 232], fov: 50 },    // 17 九州清晏南面临水草坪与码头
  { pos: [12, 12, 525], target: [0, 6, 476], fov: 40 },       // 18 正大光明殿前檐、匾额、月台（4K 细节）
  { pos: [96, 16, -126], target: [72, 6, -158], fov: 45 },    // 19 慈云普护：六角自鸣钟楼
  { pos: [90, 34, -116], target: [86, 0, -160], fov: 50 },    // 20 慈云普护院落俯视：铺装、石灯、香炉（r5）
  { pos: [-44, 7, -86], target: [-62, 1.5, -100], fov: 55 },  // 21 上下天光西桥头：月台、望柱收头、抱鼓石（r6）
];
async function worldTest(engine) {
  for (const o of engine.scene.children) if (o.name === 'testGround') o.visible = false;
  const extra = (engine.params.get('extra') || '').split(',').filter(Boolean);
  const run = async (name) => { try { const m = await import(`./${name}.js`); await m.build(engine); } catch (e) { console.error(`[jiuzhou] test: ${name} 构建失败`, e.stack || e); } };
  for (const name of ['terrain', 'water']) await run(name);
  await build(engine);
  // r4：extra（vegetation、props、rockery…）消费本模块的挂点，放在本模块之后构建
  for (const name of extra) await run(name);
  return { views: WORLD_VIEWS };
}

// 模块测试：构建真实地形、水面与本模块（以及 extra= 指定的模块），返回各景区近景机位（--view 0..21）
export async function test(engine) {
  return worldTest(engine);
}
