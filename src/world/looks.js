// 每个镜头的光照与调色覆盖（与 shots.js 的构图分开）。
// 键：sun {azimuth, elevation, color?, intensity?}、grade {...GRADE}、atmo {...ATMO}、sky {...SKY}、envIntensity。
// 合并顺序（engine.applyShot）：默认值 → LOOKS[id] → shot 对象上的显式覆盖。
// 归属：lookdev。
//
// 布光一律相对机位朝向（sunRel），导演改机位后光仍然成立：
//   sunRel(id, dAz, el)：dAz = 太阳方位 − 镜头朝向。0 = 正逆光（太阳在画面正前方），±180 = 顺光（太阳在身后），
//   -90 = 光从画面左侧来，+90 = 从右侧来。
// 物理约束（北京 40°N，5 月下旬）：太阳方位只会在约 60°（日出 ENE）… 180°（正午 S，高度 73°）… 300°（日落 WNW）之间，
// 所以北向的镜头（1–7、9、10）光可以从左（下午）或右（上午）来，东向的海晏堂（8）只能是右后方的午后光。
//
// 调色：LV() 打开自动色调曲线，把 sRGB 亮度分位推向美术圣经目标（p02 5–15，p10 25–40，p50 95–115，
// p90 195–205，p98 230–242）；不模仿参考图（绢本、铜版画）的颜色。
import { SHOTS } from './shots.js';

/** 镜头朝向（罗盘角） */
export function heading(id) {
  const s = SHOTS.find((x) => x.id === id);
  if (!s) return 0;
  const dx = s.target[0] - s.pos[0], dz = s.target[2] - s.pos[2];
  return ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
}
/** 相对镜头朝向布光：dAz < 0 = 光从画面左侧来 */
export const sunRel = (id, dAz, el, extra = {}) => ({ azimuth: (heading(id) + dAz + 720) % 360, elevation: el, ...extra });

// 自动色调曲线目标（sRGB 亮度分位）
const LV = (p02, p10, p50, p90, p98, s = 1.0) => ({ uAutoLevels: s, uLevelTarget: [p02, p10, p50, p90, p98] });
// 初夏上午的阳光：略暖的白（按高度角推出的颜色在 35–45° 几乎是纯白，汉白玉会发灰）
const SUN_WARM = [1.0, 0.9, 0.76];
// 俯瞰：空气更通透一些、远处林带分层（低层霾负责近中景层次，远霾负责西山）
const AERIAL_ATMO = { uHazeLow: [0.00008, 300], uHaze: [0.000012, 1500, 0] };

// 西洋楼：画面多是受光的汉白玉立面 + 天空，全强度的自动曲线会把天空压成暗灰蓝、石面发"HDR"
const XY_GRADE = { ...LV(8, 30, 108, 202, 238, 0.9), uExposure: 0.78 };
// 人眼高度仰看的天空占画面近半：云少一些、留出成片的蓝天
const XY_SKY = { uCloudCover: 0.4 };

export const LOOKS = {
  // 1 正大光明：北偏东俯瞰。上午光从右侧（东南）来，宫门院落的南立面受光、屋面东坡亮西坡暗
  1: { sun: sunRel(1, 100, 38, { color: SUN_WARM }), atmo: AERIAL_ATMO, grade: { ...LV(9, 32, 104, 200, 236) } },
  // 2 九州清晏：北偏西俯瞰后湖南岸
  2: { sun: sunRel(2, 105, 38, { color: SUN_WARM }), atmo: AERIAL_ATMO, grade: { ...LV(9, 32, 104, 200, 236) } },
  // 3 上下天光：向北隔湖
  3: { sun: sunRel(3, 100, 36, { color: SUN_WARM }), atmo: AERIAL_ATMO, grade: { ...LV(9, 32, 104, 200, 236) } },
  // 4 蓬岛瑶台：福海向北
  4: { sun: sunRel(4, 105, 36, { color: SUN_WARM }), atmo: AERIAL_ATMO, grade: { ...LV(9, 32, 104, 200, 236) } },
  // 5 方壶胜境：向北偏东
  5: { sun: sunRel(5, 100, 38, { color: SUN_WARM }), atmo: AERIAL_ATMO, grade: { ...LV(9, 32, 104, 200, 236) } },
  // 6 谐奇趣南立面：午后光从左前方掠射（西南），勾出壁柱与窗套
  6: { sky: XY_SKY, sun: sunRel(6, -110, 40, { color: SUN_WARM }), grade: { ...XY_GRADE } },
  // 7 万花阵：南侧高处俯瞰，午后光从左侧，迷宫矮墙投下短影
  7: { sun: sunRel(7, -120, 40, { color: SUN_WARM }), grade: { ...XY_GRADE } },
  // 8 海晏堂西立面（朝东看）：午后西南光从右后方掠射
  8: { sky: XY_SKY, sun: sunRel(8, 120, 50, { color: SUN_WARM }), grade: { ...XY_GRADE } },
  // 9 大水法：从观水法向北，午后光从左前方
  9: { sky: XY_SKY, sun: sunRel(9, -125, 38, { color: SUN_WARM }), grade: { ...XY_GRADE } },
  // 10 远瀛观：同轴
  10: { sky: XY_SKY, sun: sunRel(10, -120, 40, { color: SUN_WARM }), grade: { ...XY_GRADE } },
  // 11 全园鸟瞰：director r2 改为自东向西俯瞰；正午前后的南光从画面左侧来
  11: { sun: sunRel(11, -115, 50, { color: SUN_WARM }), atmo: AERIAL_ATMO, grade: { ...LV(9, 32, 104, 200, 236) } },
};
