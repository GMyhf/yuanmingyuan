// CHANGCHUN：长春园与绮春园的建筑群（镜头 11 全园鸟瞰的中远景）。
// 归属：changchun 代理。景区实现见 src/sites/changchun/*，建筑全部用 src/arch-cn/（lod 'far'，按到镜头的可见距离降细节）。
// 长春园：澹怀堂宫门区、含经堂湖心大岛、海岳开襟圆岛、思永斋、茜园、法慧寺（多宝琉璃塔）、宝相寺、泽兰堂、
//         狮子林、玉玲珑馆、映清斋、如园、西南小岛小有天。
// 绮春园：宫门与迎晖殿、敷春堂、正觉寺、凤麟洲、涵秋馆、鉴碧亭、四宜书屋、春泽斋。
// 发布：engine.registry.changchun = { sites: [{ name, garden, center, y0, view }], tris }；
//       footprints 'changchun-court'（铺地院面/空地，植被避让）、各建筑占地（arch-cn placeOnSite）；
//       slots：specimen_tree、lantern（石灯 + 主殿宫灯）、plaque（主殿，带 text）、lion（主殿/宫门）、rock、boat。
import * as THREE from 'three';
import * as ARCH from '../arch-cn/index.js';
import { waterSDF } from '../world/heightfield.js';
import { plantGroves } from '../sites/changchun/site.js';

/** 湖面画舫与小舟（世界坐标；只放在水深处） */
const BOATS = [
  // 长春园
  [1585, -300, 80, 'pleasure', 14], [1880, -330, 260, 'skiff', 6], [1395, 30, 10, 'skiff', 6], [1930, 140, 300, 'pleasure', 12],
  [1350, -260, 170, 'skiff', 5.5], [2010, -120, 20, 'skiff', 6], [1610, 150, 95, 'skiff', 6],
  // 绮春园
  [1400, 470, 60, 'skiff', 5.5], [1690, 720, 120, 'pleasure', 11], [1760, 560, 200, 'skiff', 5.5],
];

export async function build(engine) {
  const t0 = performance.now();
  const { buildChangchun } = await import('../sites/changchun/changchun.js');
  const { buildQichun } = await import('../sites/changchun/qichun.js');
  const reg = { sites: [], tris: 0 };
  let tris = 0, meshes = 0, nb = 0;
  for (const [garden, fn] of [['长春园', buildChangchun], ['绮春园', buildQichun]]) {
    const t1 = performance.now();
    const out = { groups: [], kit: new ARCH.Kit(garden + '-ground'), stats: { buildings: 0, slots: 0, bridges: 0 } };
    const sites = fn(engine, out);
    // 景区外缘成团林木（在所有建筑登记占地之后）
    let ng = 0;
    for (const S of sites) ng += plantGroves(engine, S, { extent: S.extent, clusters: S.groves });
    out.stats.groveTrees = ng;
    // 按 ~350 m 的格子分块合并：画外的块可被视锥整体剔除（如镜头 6 背后的长春园西部）
    const CELL = 350;
    const parts = { ground: [out.kit.finalize()] };
    const bb = new THREE.Box3(), c = new THREE.Vector3();
    for (const g of out.groups) {
      g.updateMatrixWorld(true); bb.setFromObject(g).getCenter(c);
      const k = `${Math.floor(c.x / CELL)}_${Math.floor(c.z / CELL)}`;
      (parts[k] ||= []).push(g);
    }
    const mergedTris = [], m0 = meshes;
    for (const [k, list] of Object.entries(parts)) {
      if (!list.length) continue;
      const merged = ARCH.mergeByMaterial(list, { name: (garden === '长春园' ? 'changchun-' : 'qichun-') + k });
      for (const g of list) g.traverse((m) => { if (m.isMesh && m.geometry) m.geometry.dispose(); });
      // 阴影只由屋面与墙体投射（远景柱、彩画、门窗、铺地的阴影贡献很小，省下约 2/3 的阴影三角形）
      for (const m of merged.children) if (m.isMesh) m.userData.castShadow = m.castShadow = /^(tile|redwall|whitewall|brick|tiger|marble|bluestone)/.test(m.userData.matKey || '') && !/paving|path/.test(m.userData.matKey || '');
      engine.add(merged, { castShadow: true, receiveShadow: true });
      tris += merged.userData.triangles; meshes += merged.children.length; mergedTris.push(merged.userData.triangles);
    }
    const merged = { userData: { triangles: mergedTris.reduce((a, b) => a + b, 0) }, children: { length: meshes - m0 } };
    nb += out.stats.buildings;
    for (const S of sites) reg.sites.push({ name: S.name, garden, center: [S.cx, S.cz], y0: S.y0, view: Math.round(S.view) });
    console.log(`[changchun] ${garden}: ${sites.length} 景区, ${out.stats.buildings} 座建筑, ${out.stats.bridges} 桥, ${(merged.userData.triangles / 1e3).toFixed(0)} k tris, ${merged.children.length} meshes, ${Math.round(performance.now() - t1)} ms; 林木 ${out.stats.groveTrees}; 桥 ${(out.stats.bridgeList || []).join(' / ')}; 分类 k tris ${JSON.stringify(Object.fromEntries(Object.entries(out.stats.tri || {}).map(([k, v]) => [k, Math.round(v / 1e3)])))}`);
  }
  // 含经堂四周、澹怀堂两侧土阜 + 叠石 / 松柏挂点（第 4 轮）
  if (engine.params.get('ccMounds') !== '0') {
    try { const { buildMounds } = await import('../sites/changchun/mounds.js'); tris += buildMounds(engine); }
    catch (e) { console.error('[changchun] 土阜构建失败', e.stack || e); }
  }
  // 园墙（第 4 轮）：三园外界一圈虎皮石墙 + 门楼（在各景区登记占地之后，避让建筑）
  if (engine.params.get('gardenWall') !== '0') {
    try { const { buildGardenWalls } = await import('../sites/changchun/gardenwall.js'); tris += buildGardenWalls(engine); }
    catch (e) { console.error('[changchun] 园墙构建失败', e.stack || e); }
  }
  // 船
  for (const [x, z, facing, kind, size] of BOATS) {
    if (waterSDF(x, z) > -8) continue;
    (engine.slots.boat ||= []).push({ pos: [x, 0, z], facing, size, kind, tag: 'boat' });
  }
  reg.tris = tris;
  engine.registry.changchun = reg;
  console.log(`[changchun] built in ${Math.round(performance.now() - t0)} ms, ${nb} buildings, ${(tris / 1e6).toFixed(2)} M tris, ${meshes} meshes`);
}

/** 独立测试：地形 + 水 + 本模块，视角为含经堂、海岳开襟、法慧寺与镜头 11 */
export async function test(engine) {
  const g = engine.scene.getObjectByName('testGround');
  if (g) g.visible = false;
  for (const name of ['terrain', 'water']) {
    try { const m = await import(`./${name}.js`); await m.build(engine); } catch (e) { console.log(`[changchun:test] ${name} 不可用`, String(e).slice(0, 80)); }
  }
  await build(engine);
  return { views: [
    { pos: [2410.5, 380.2, -648.3], target: [1631.5, 218, -349.3], fov: 45 },   // 0 镜头 11
    { pos: [1880, 170, 160], target: [1690, 0, -60], fov: 40 },                 // 1 含经堂东南俯瞰
    { pos: [1420, 60, -30], target: [1345, 5, -110], fov: 40 },                 // 2 海岳开襟
    { pos: [1520, 80, -330], target: [1490, 8, -458], fov: 40 },                // 3 法慧寺、宝相寺
    { pos: [1700, 260, 360], target: [1520, 0, 720], fov: 45 },                 // 4 绮春园
  ] };
}
void THREE;
