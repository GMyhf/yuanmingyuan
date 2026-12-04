// FUHAI：福海景区——湖心蓬岛瑶台（一大两小三岛）、东北岸方壶胜境、沿岸景点（平湖秋月、接秀山房、涵虚朗鉴、雷峰夕照等）。
// 归属：fuhai 代理。构件实现见 src/sites/fuhai/*。
// 导出：build(engine)、test(engine)。
// 发布：engine.registry.fuhai = { islands, surfaceAt(x,z), sites }；slots：lantern / plaque / urn（含 tag hall 盆花位、kind vat 太平缸）/ statue / boat / rock / specimen_tree / planter（牡丹台）。
// 第 2 轮：两层楼阁改用 arch-cn storeys:2；西岸拱桥（arch1）+ 爬山廊（arch-cn 游廊三元组折线）；蓬岛岛岸点缀、北岛高台；沿岸景点近景 LOD。
// 第 3 轮：蓬岛大岛东半部改为自然岸柳园、南码头放大、湖面游船；方壶拱桥移到前台一线 + 西岸沿岸堤与跌落廊、
//   屋面按 ref5 配色、水中亭两级台与垂带栏杆踏跺、前排月台；arch-cn 建筑近景 / 远景双版本按相机距离切换。
// 第 4 轮：蓬岛柳园与东小岛改自然土坡岸（bankSkirt）、柳园疏密重排与卵石土径；院落甬路、牡丹台、盆花、香炉、太平缸挂点；
//   正殿后殿对中轴；垂带栏杆改平行四边形华板 + 抱鼓石；爬山廊折点加密防插坡；arch-cn 合并按 144 m 空间格子切块、
//   每格按相机距离（420 m）切近 / 远景版，近景版不进最远一级阴影级联。
// 第 5 轮：西岸爬山廊沿岗脊三折上到岗顶六角亭（ref5 左侧折线，地坪随 heightAt 起落）、岗上廊朝机位一侧让出植被；
//   柳园 / 东小岛土坡岸起伏加大、草皮铺到水边、坡面成簇灌丛；后台前庭甬路、香炉、峰石、盆花与两翼松柏；
//   近景版 arch-cn 按到定稿机位的距离降 detail（ctx.detailByDistance，镜头 5 fuhai 三角形 13.1 M → 9.2 M）。
// 第 6 轮：汉白玉改旧白并加水线湿痕 / 苔线 / 旧水位印（mats.marble 着色追加）；方砖逐块色差收窄；
//   方壶水中三亭放大加高（中亭 9 m、两侧 7.2 m）、各台加石灯；岗上爬山廊亭挪到平缓处（台帮不再露出 4–5 m 高墙）；
//   蓬岛岸坡圆肩、草地法线起伏、东小岛岸线不规则、码头前角石灯。
// 第 6 轮补做：爬山廊折点前后各一间拉平成同一地坪（arch-cn 跌落廊在此按角平分面搭交）；柳园缓丘、东小岛土墩（微地形网格，
//   surfaceAt 与树石挂点随之抬高）；方壶各台改旧方砖（ground kind 6：降亮、积尘砖缝、雨渍斑）、前台加铜鹤与太平缸挂点；
//   近水的 arch-cn 汉白玉 / 青白石合并网格换成带水线湿痕的副本（mats.waterlineVariant）。
// 第 7 轮（近景镜头 16 画舫望蓬岛）：蓬岛南码头石作做距离 LOD（closeup.js）：相机离码头 < 100 m 时才生成近景精模并摘掉
//   合并网格里的原版区间——条石拼缝、圆角磕缺、踏面磨低的踏跺，莲瓣望柱头、起框华板、车旋净瓶、卷涡抱鼓石；
//   汉白玉近景材质 marbleNear（压掉麻点凹凸、棱角磕损、雨痕、加重的水线湿痕与苔线、踏面磨亮）。
//   ctx.detailByDistance 接入 CLOSE_SHOTS（30 m 内满档）。镜头 1–11 逐像素、三角形不变。
import * as THREE from 'three';
import { Kit } from '../sites/fuhai/kit.js';
import { hall, gallery } from '../sites/fuhai/hall.js';
import { TILE, WALL } from '../sites/fuhai/mats.js';

export async function build(engine) {
  const t0 = performance.now();
  const { buildFuhai } = await import('../sites/fuhai/site.js');
  const stats = await buildFuhai(engine);
  console.log(`[fuhai] built in ${Math.round(performance.now() - t0)} ms, ${(stats.tris / 1e3).toFixed(0)} k tris, ${stats.meshes} meshes`);
}

/** 构件样张：几种屋顶与建筑类型排开 */
function sampler(engine) {
  const kit = new Kit('sampler');
  const q = engine.quality.detail >= 1 ? 2 : 1.4;
  const put = (x, z, s) => { kit.pushAll(x, 0, z, 0); hall(kit, { seg: q, ...s }); kit.popAll(); };
  put(-30, 0, { w: 22, d: 11, bays: 7, roof: 'xieshan', tile: TILE.yellow, trim: TILE.green, dougong: true, porch: true, front: 'lattice', back: 'wall', side: 'wall', plinth: 1.0, beasts: 5 });
  put(0, 0, { w: 16, d: 10, bays: 5, roof: 'juanpeng', tile: TILE.gray, front: 'window', back: 'wall', side: 'wall', wall: WALL.white });
  put(26, 0, { w: 15, d: 10, bays: 5, stories: 2, roof: 'xieshan', tile: TILE.green, trim: TILE.yellow, front: 'lattice', back: 'window', side: 'wall', dougong: true });
  put(-30, 24, { w: 6, d: 6, bays: 1, roof: 'cuanjian', sides: 4, double: true, tile: TILE.blue, trim: TILE.yellow, front: 'open', back: 'open', side: 'open', rail: true, plinth: 0.8 });
  put(-14, 24, { w: 5, d: 5, bays: 1, roof: 'cuanjian', sides: 6, tile: TILE.yellow, front: 'open', back: 'open', side: 'open', plinth: 0.6 });
  put(6, 24, { w: 18, d: 12, bays: 5, roof: 'wudian', double: true, tile: TILE.yellow, dougong: true, front: 'lattice', back: 'wall', side: 'wall', plinth: 1.4 });
  gallery(kit, [20, 22], [44, 22], 0, { tile: TILE.green, trim: TILE.yellow });
  kit.finish(engine);
}

export async function test(engine) {
  const mode = engine.params.get('fh') || 'kit';
  if (mode === 'kit') {
    sampler(engine);
    return { views: [
      { pos: [10, 22, 70], target: [2, 5, 10], fov: 42 },
      { pos: [-45, 9, 40], target: [-25, 6, 15], fov: 40 },
      { pos: [40, 14, 10], target: [20, 7, -2], fov: 45 },
    ] };
  }
  // 世界模式：地形 + 水 + 福海，隐藏测试地面
  const g = engine.scene.getObjectByName('testGround');
  if (g) g.visible = false;
  for (const name of ['terrain', 'water']) {
    try { const m = await import(`./${name}.js`); await m.build(engine); } catch (e) { console.log(`[fuhai:test] ${name} 不可用`, String(e).slice(0, 80)); }
  }
  await build(engine);
  const { TEST_VIEWS } = await import('../sites/fuhai/site.js');
  return { views: TEST_VIEWS };
}
void THREE;
