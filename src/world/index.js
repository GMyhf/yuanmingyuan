// Builds the full world by running each module's build(engine) in dependency order.
// A failing module is logged and skipped so one broken piece never blanks the whole world.
// 顺序：地形 → 水 → 建筑（登记 footprints）→ 植被（避让 footprints）→ 大气。
export const MODULE_ORDER = [
  'terrain',      // 地形：平原、叠山土阜、岸线驳岸、园外远山（西山、玉泉山、万寿山）
  'water',        // 水面：后湖、前湖、福海、河道、方河；平面反射；荷叶荷花、芦苇
  'jiuzhou',      // 正大光明、九州清晏、后湖九岛院落、上下天光（使用 src/arch-cn/）
  'fuhai',        // 蓬岛瑶台、方壶胜境、福海沿岸（使用 src/arch-cn/）
  'changchun',    // 长春园、绮春园建筑群（含经堂、海岳开襟、法慧寺琉璃塔、敷春堂、正觉寺…；镜头 11 中远景，第 3 轮）
  'xiyanglou',    // 西洋楼：谐奇趣、黄花阵、养雀笼、方外观、海晏堂、远瀛观、大水法、观水法、线法山
  'rockery',      // 太湖石/黄石假山、驳岸叠石（避让建筑 footprints）
  'fountains',    // 十二生肖兽首铜像、逐鹿铜像、喷泉水柱与水雾（读取 xiyanglou 的 slots）
  'vegetation',   // 柳、松、柏、槐、银杏、梧桐、桃杏、竹、灌木（避让 footprints）
  'flora',        // 草地、花卉、苔藓（第 2 轮）
  'props',        // 灯笼、石狮、铜鹤铜鹿、日晷、船只、匾额（第 2 轮）
  'clouds',       // 夏日积云、远山薄雾（第 2 轮）
];

export async function buildWorld(engine) {
  const skip = (engine.params.get('skip') || '').split(',').filter(Boolean);
  const only = (engine.params.get('only') || '').split(',').filter(Boolean);
  for (const name of MODULE_ORDER) {
    if (skip.includes(name) || (only.length && !only.includes(name))) continue;
    let mod;
    try {
      mod = await import(`../modules/${name}.js`);
    } catch (e) {
      if (String(e).includes('Failed to fetch') || String(e).includes('404')) { console.log(`[world] module ${name}: not present`); continue; }
      console.error(`[world] module ${name} failed to load:`, e.stack || e);
      continue;
    }
    if (typeof mod.build !== 'function') continue;
    const t0 = performance.now();
    const before = new Set(engine.scene.children);
    try {
      await mod.build(engine);
      (engine.moduleRoots ||= {})[name] = engine.scene.children.filter((c) => !before.has(c));
      console.log(`[world] ${name} built in ${Math.round(performance.now() - t0)} ms`);
    } catch (e) {
      console.error(`[world] module ${name} threw during build:`, e.stack || e);
    }
  }
}
