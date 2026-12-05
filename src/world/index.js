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

import { SHADOW_CULL } from '../core/shadowcull.js';

/**
 * perf r4：植被的远级联阴影 LOD。植被分页网格名为 veg:<变体>:L<l>:<部件>:p<k>。
 *   第 1 级：L1 → L2（松树 L1 树冠 5792 三角形，L2 2204，分层形状相同）；
 *   第 farFrom 级（纹素 ≈ 0.15–0.2 m）：L0/L1 的树干与树冠改用 L2 几何投影（L2 仍保留松树分层的透光）；
 *   第 farFrom+1 级起（纹素 ≥ 0.3 m，画面上的远林带）：改用 L3（树冠约 280 三角形，L2 约 2200）。
 * 实测 L3 在第 2 级会让中景松林的影子变成实心团块（out/jpg/perf/vl），所以只用在最远一级。
 * L3 及更远的树本来就不投影（vegetation 的 shadowLod = 2）。
 */
function vegShadowResolver(engine) {
  const sys = engine.registry.vegetation;
  // r4 默认关闭：A/B（out/jpg/perf/vl2、vl3）显示粗一级树冠投在细一级树冠上会自遮挡变暗（中景阔叶树明显）。
  // perf r5：默认 'far'——只在第 farFrom 级起换（第 2 级 L0/L1 → L2，最后一级 → L3），近处两级保持原 LOD，
  // 自遮挡变暗只发生在远处几个像素大小的树上（4K A/B 见 out/jpg/perf/r5vl*）。?shadowVegLod=1 全开（含第 1 级），=0 关闭
  const mode = engine.params.get('shadowVegLod') ?? 'far';
  if (!sys?.variants || mode === '0') return null;
  const byName = new Map(sys.variants.map((v) => [v.name, v]));
  const re = /^veg:(.+):L(\d+):(bark|blob):p\d+$/;
  const memo = new Map();
  return (o, c) => {
    const f = SHADOW_CULL.farFrom;
    if (c < (mode === 'far' ? f : 1)) return undefined;
    let m = memo.get(o);
    if (m === undefined) {
      m = null;
      const r = re.exec(o.name || '');
      const v = r && byName.get(r[1]);
      if (v) m = { l: Number(r[2]), part: r[3], lods: v.lods };
      memo.set(o, m);
    }
    if (!m) return undefined;
    // 第 1 级：只把 L1（树冠约 5800 三角形，比 L0 的树冠还重）换成 L2；第 farFrom 级：L0/L1 → L2；再远：→ L3
    const target = c <= f ? 2 : 3;
    if (m.l >= target || (c < f && m.l !== 1) || !m.lods[target]) return undefined;
    return m.lods[target][m.part] ?? null; // 目标级没有这个部件：不投影
  };
}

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
  SHADOW_CULL.lodResolver = vegShadowResolver(engine);
  // 第 9 轮（vegsys）：植被在中远级联再按纹素减面投影（vegetation/instances.js shadowResolver）
  if (engine.registry.vegetation?.shadowResolver) SHADOW_CULL.lodResolver = engine.registry.vegetation.shadowResolver(SHADOW_CULL.lodResolver);
}
