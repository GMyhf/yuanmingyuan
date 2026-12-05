// 每个镜头的光照与调色覆盖（与 shots.js 的构图分开）。
// 键：sun {azimuth, elevation, color?, intensity?}、grade {...GRADE}、atmo {...ATMO}、sky {...SKY}、envIntensity。
// 合并顺序（engine.applyShot）：默认值 → LOOKS[id] → shot 对象上的显式覆盖。
// 归属：lookdev。
//
// 布光一律相对机位朝向（sunRel），导演改机位后光仍然成立：
//   sunRel(id, dAz, el)：dAz = 太阳方位 − 镜头朝向。0 = 正逆光（太阳在画面正前方），±180 = 顺光（太阳在身后），
//   -90 = 光从画面左侧来，+90 = 从右侧来。
// 物理约束（北京 40°N，5 月下旬）：太阳方位只会在约 60°（日出 ENE）… 180°（正午 S，高度 73°）… 300°（日落 WNW）之间，
// 高度 35–40° 时方位约 95–105°（上午 9 点）或 255–265°（下午 3 点半）。
//
// 调色：LV() 打开自动色调曲线，把 sRGB 亮度分位推向美术圣经目标（p02 5–15，p10 25–40，p50 95–115，
// p90 195–205，p98 230–242）；不模仿参考图（绢本、铜版画）的颜色。
//
// 第 3 轮（lookdev）：
//   * 四十景图镜头（1–5）：初夏上午的鲜润感——白平衡略暖、黄绿/绿色相带提饱和与明度、青色（水）略收，
//     阴影染冷蓝（不是暖褐、不死黑）。
//   * 西洋楼镜头（6–10）：汉白玉要通透温润——主光改为左后方 3/4 光（原来是贴着立面的掠射光，石面只得到
//     cos≈0.3 的照度，读成水泥灰），天光补光加强、地面反弹更暖；局部对比减弱（去掉"HDR 灰"），
//     蓝天饱和度收回（原来人眼高度仰看时天空压成深钴蓝）。
//   * 镜头 11：下午侧光（方位约 200°、高度 30°），西山的南坡受光、北坡背光，山体有明暗。
//   * 云按镜头摆放（uCloudOffset / uCloudCover），只占画面上缘、避开主体轮廓。
import { ALL_SHOTS as SHOTS } from './shots.js'; // director r7：含近景 12 起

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
const SUN_WARM = [1.0, 0.92, 0.8];
// 下午的光：再暖一点（镜头 11、西洋楼）
const SUN_PM = [1.0, 0.88, 0.72];
// 俯瞰：空气更通透一些、远处林带分层（低层霾负责近中景层次，远霾负责西山）
// 第 4 轮：uHazePlain 让园外 1–3 km 的平原、散树压低对比退成灰蓝（近—中—远三层）；uCloudShadow 积云在地面投影
const AERIAL_ATMO = { uHazeLow: [0.00008, 300], uHaze: [0.000012, 1500, 0], uHazePlain: [0.00045, 700, 900, 450], uCloudShadow: 0.8 };

// 色相带（OkLCh）：红 30、橙 65、黄 90、黄绿 115、绿 145、青 195、蓝 255、紫 315
// 四十景图镜头：初夏嫩绿（柳、槐偏黄绿，松柏深绿但不发蓝），水色由青收向墨绿
const CN_GRADE = {
  ...LV(9, 32, 104, 200, 236),
  uWhiteBalance: [1.025, 1.0, 0.96],
  uSaturation: 1.0,
  uVibrance: 0.16,
  uShadowTint: [-0.006, 0.0, 0.014],   // 阴影冷蓝（天光），不是暖褐
  uHighTint: [0.006, 0.006, -0.006],  // 高光只微暖：白石铺地的 R 通道不顶到 255（否则失去纹理、偏黄）
  uShoulder: [0.76, 0.95],
  uChanKnee: 0.92,                     // r4：白石铺地 R、地平线天空 B 软削顶（≤ 248）
  uLift: [0.014, 0.018, 0.028],
  // r4：黄绿带不再提饱和、色相少往黄偏（柳色由亮黄绿收为橄榄绿，与 vegetation 的柳叶反照率调整配合）
  uHueShift: [0, 3, -3, -2, -6, -4, 0, -8],
  uHueSat: [0.95, 0.94, 1.0, 0.97, 1.05, 0.9, 1.1, 0.75],
  uHueLum: [0, 0, 0, -0.035, -0.04, 0, 0, 0],
};

// 西洋楼：画面多是受光的汉白玉立面 + 天空
const XY_GRADE = {
  ...LV(8, 30, 110, 204, 238, 1.0),
  uExposure: 0.8,
  uWhiteBalance: [1.035, 1.0, 0.955],
  uShadowTint: [-0.004, 0.002, 0.012],
  uHighTint: [0.018, 0.01, -0.006],    // 受光汉白玉偏象牙色
  uChanKnee: 0.93,
  uLtmMid: 0.18, uLtmLarge: 0.08, uLtmBase: 0.18, // 局部对比减弱：石面不再"HDR 灰"
  uHueShift: [0, 4, -2, -4, -6, 0, 0, -8],
  uHueSat: [0.95, 1.08, 1.03, 1.0, 1.0, 0.95, 1.2, 0.75], // 蓝天：天空本身调亮（uSkyFalloff），饱和度保持
  uHueLum: [0, 0.01, 0, -0.03, -0.05, 0, 0.02, 0],
};
// 人眼高度仰看的天空占画面近半：云少、成团，留出成片的蓝天；地面反弹更暖更亮（铺地是浅色石）
const XY_SKY = { uCloudCover: 0.42, uCloudFar: [3000, 17000, 0.18], uSkyFalloff: 3.6, uGround: [0.5, 0.42, 0.32], uCirrus: [0.07, 8500, 0.6] };
const cloudsAt = (x, z, extra = {}) => ({ ...XY_SKY, uCloudOffset: [x, z], ...extra });

// lookdev r7：近景镜头的共同设置（阴影级联、景深、空气透视、天空）。look 里显式给出的键优先。
const CLOSE_SHADOW = { splits: [8, 35, 150], maxFar: 1200, margin: 300, bias: [0.03, 0.06, 0.2], normalBias: [0.02, 0.035, 0.06] };
// r8：低层霾 0.00005 → 0.00022（150–400 m 的林带以天空为背景时退后一层、略带灰蓝，70 m 内的主树几乎不变：
//     光学厚度 70 m 处 0.015、300 m 处 0.066）；远景树冠补偿从 60 m 起（人眼高度下中景树冠的冠内 AO 与背光面
//     叠在一起读成黑团，按距离把反照率提 ≤ 20%、冠内 AO 放松 40%）。扫描：out/jpg/lookdev/r8c（12：黑像素 14% → 2%）
const CLOSE_ATMO = { uHazeLow: [0.00022, 300], uMistFar: [0.0008, 150, 250, 80], uMistColor: [0.92, 0.96, 1.02], uFolFar: [0.2, 60, 250, 0.4] };
// 朝北平视（背向太阳）的天空：蓝色相带提饱和、略提亮
const BLUE_SKY = (G) => ({ uHueSat: G.uHueSat.map((v, i) => (i === 6 ? v * 1.2 : v)), uHueLum: (G.uHueLum).map((v, i) => (i === 6 ? v + 0.03 : v)) });
// r8：四十景图近景（12–16）的叶色——黄绿 / 绿色相带只压 0.01（CN_GRADE 是 0.035 / 0.04，那是给鸟瞰的整片树海用的；
// 人眼高度下以天空为背景的树冠再压就发黑），初夏嫩绿
const CN_CLOSE = { ...CN_GRADE, uHueLum: CN_GRADE.uHueLum.map((v, i) => (i === 3 || i === 4 ? -0.01 : v)) };
// 前景是修剪树（黄杨、侧柏）的画面：黄绿 / 绿色相带不再压暗（四十景图和西洋楼的远景林带才需要压）
// r8：镜头 18、19 的修剪树占画面更多（19 机位压低后右侧一株占 1/4），受光档几乎没有（OkL > 0.5 的叶像素 1%），读成墨团：
//     0 → +0.025（暗档叶像素 56% → 48%，无削顶）。扫描：out/jpg/lookdev/r8g → r8h
const GREEN_FG = (G) => ({ uHueLum: (G.uHueLum).map((v, i) => (i === 6 ? v + 0.03 : i === 3 || i === 4 ? 0.025 : v)) });
function CLOSE(look, focus, aperture) {
  return {
    ...look,
    shadow: { ...CLOSE_SHADOW, ...(look.shadow || {}) },
    dof: look.dof || { focus, aperture },
    atmo: { ...CLOSE_ATMO, ...(look.atmo || {}) },
    // 卷云：仰看时一条条平行的卷云丝向灭点汇聚，4K 下读成放射状的条纹（镜头 15 右上），只留很淡的一层
    sky: { uSkyFalloff: 3.4, uCirrus: [0.04, 8500, 0.6], ...(look.sky || {}) },
  };
}

// 云的摆放（km）：每个镜头试出来的天气图偏移，让云团落在画面上缘的空处
export const LOOKS = {
  // 1 正大光明：北偏西俯瞰。上午光从右侧（东）来，宫门院落的南立面受光、屋面东坡亮西坡暗
  //   r4：云影落在左上林带（殿院受光），林带空气透视从 450 m 起
  //   r5：树海空气透视加强——平原霾从 260 m 起（正殿约 190 m 不受影响），再叠一层很薄的中性水汽（350 m 起），
  //   殿后 0.3–0.9 km 的树海逐层退淡，不至于整片染成冰蓝
  1: { sun: sunRel(1, 100, 38, { color: SUN_WARM }), atmo: { ...AERIAL_ATMO, uHazePlain: [0.0008, 260, 500, 450], uMistFar: [0.001, 350, 600, 150], uCloudShadow: 0.7 },
    //   r6（director §8 镜头 1 第 2 条：殿前海墁是画面最大的高亮块）：下半幅渐变压暗 uGradND（底边 −22%，渐变到画高 60%），
    //   海墁约压 9%，正殿（画高约 60%）几乎不变；自动曲线随后把整体中调拉回。扫描：out/jpg/lookdev/r6g
    sky: { uCloudOffset: [3, 1] }, grade: { ...CN_GRADE, uGradND: [0.22, 0.6] } },
  // 2 九州清晏：北偏西俯瞰后湖南岸
  //   r4：云影落在后湖北岸以北的林带（岛上受光），近—中—远三层
  //   r5：复核 e58f662 的默认远景树冠补偿 uFolFar (0.3, 700, 2500)：与关闭相比，各亮度带均值差 ≤ 1/255，不单独设
  2: { sun: sunRel(2, 105, 38, { color: SUN_WARM }), atmo: AERIAL_ATMO, sky: { uCloudOffset: [5, -2] }, grade: { ...CN_GRADE } },
  // 3 上下天光：向北隔湖
  //   r4：云影落在楼后左侧土山（楼阁与曲桥受光）
  //   r6：为 director §8.3 的 B 机位（俯角 25°、没有天空）预先放宽曲线斜率上限 2.8 → 4.0：B 下 p50 由 91 回到 98；
  //   现行机位下曲线不受此上限约束（p50 100），结果不变
  3: { sun: sunRel(3, 100, 36, { color: SUN_WARM }), atmo: AERIAL_ATMO, sky: { uCloudOffset: [3, 1] }, grade: { ...CN_GRADE, uLevelSlope: 4.0 } },
  // 4 蓬岛瑶台：福海向北
  //   r4：ref4 远处是一片水雾——260 m 以外（福海北岸、方壶）加湖面薄霾，岛（约 150 m）不受影响；云影不落岛上
  //   r5：r4 的平原霾把北岸染成冰蓝（像雪景）。改为很淡的平原霾 + 中性珠灰的水雾（uMistFar：330 m 起、300 m 渐入、
  //   标高 60 m）：北岸（约 400 m）保留颜色只略退，方壶（约 550 m）罩一层雾、只剩轮廓与金顶，再往北渐隐成一片水雾；
  //   岛与北岛（< 250 m）不受影响。雾色压成中性灰（uMistColor 1.4 → 0.95，不偏蓝）：纯白或偏蓝的雾在 4K 下
  //   会把远岸树冠和草地读成"雪景/挂霜"（4K high 扫描：out/jpg/lookdev/r5m、r5n）
  //   e1c1e24：水雾调淡偏灰 (0.007, 360, 350, 60)、色 (0.84, 0.86, 0.86)
  //   r6（director §8 镜头 4 第 3 条：方壶金顶仍抢戏；远岸树冠仍有"挂霜"感）：去掉平原霾（它分通道消光、偏冰蓝，是挂霜感的来源），
  //   水雾起点 360 → 320 m、渐入 350 → 250 m、密度 0.007 → 0.011：北岸（约 400 m）略退、仍看得清，方壶前排三亭（约 450 m）
  //   与主楼（约 550–600 m）再退一档、金顶不再是第二视觉中心，再往北隐入水雾（ref4）；雾色压暗为中灰 (0.70, 0.72, 0.71)：
  //   雾只降对比、不把树冠提成白色，远处树冠不再"挂霜"。4K 扫描：out/jpg/lookdev/r6k（0.010/380 起仍太清）；preview：r6c、r6f、r6h
  4: { sun: sunRel(4, 105, 36, { color: SUN_WARM }), atmo: { ...AERIAL_ATMO, uHazePlain: [0, 300, 300, 250], uMistFar: [0.011, 320, 250, 60], uMistColor: [0.70, 0.72, 0.71] }, grade: { ...CN_GRADE } },
  // 5 方壶胜境：向北偏东
  //   r4：中调提到 p50 ≈ 101（原 91）。云影扫描过：任何能压暗背山的偏移都会连带大半画面，画面发闷，故不用云影
  //   r6（director §8 镜头 5 第 3 条：顶部树海没有层次）：背山（约 350–450 m）以外加平原霾与很淡的中性水汽，园外退后一层
  5: { sun: sunRel(5, 100, 38, { color: SUN_WARM }), atmo: { ...AERIAL_ATMO, uCloudShadow: 0, uHazePlain: [0.0012, 420, 400, 300], uMistFar: [0.003, 420, 400, 120] }, grade: { ...CN_GRADE, ...LV(9, 33, 106, 201, 236), uLevelSlope: 4.2 } }, // 斜率上限 2.8 → 4.2：暗部（水 + 松林）挤在一起，原曲线拉不开
  // 6 谐奇趣南立面：下午光从左后方 3/4 照来，立面受光、壁柱在右侧留窄影
  6: { sky: cloudsAt(6, -3), envIntensity: 1.3, sun: sunRel(6, -145, 40, { color: SUN_PM }), grade: { ...XY_GRADE } },
  // 7 万花阵：南侧高处俯瞰，下午光从左侧，迷宫矮墙投下短影
  7: { envIntensity: 1.2, sun: sunRel(7, -125, 40, { color: SUN_PM }), grade: { ...XY_GRADE } },
  // 8 海晏堂西立面（朝东看）：下午 3 点半的西南偏西光从右后方照到立面（方位约 235°）
  //   r5：机位后退 8 m、fov 42 后重扫云偏移（(4, −1) 时云挡住太阳、立面失去直射），(6, −3) 仍最好
  8: { sky: cloudsAt(6, -3), envIntensity: 1.3, sun: sunRel(8, 145, 38, { color: SUN_PM }), grade: { ...XY_GRADE } },
  // 9 大水法：从观水法向北，下午光从左后方
  9: { sky: cloudsAt(-4, 2), envIntensity: 1.3, sun: sunRel(9, -145, 40, { color: SUN_PM }), grade: { ...XY_GRADE } },
  // 10 远瀛观：同轴；太阳偏西（≥ 230°）时左侧树与檐口的影子盖住大半立面，改为午后 2 点的高光（方位约 205°、高度 50°）
  //    r5：xiyanglou 抬高机位后复核——云偏移 (−4, 2) 仍合适；画面多了受光铺地，原曲线（斜率上限 2.8）只到 p90 195 / p98 223，
  //    立面发灰；斜率上限放到 4.0 后 p90 206 / p98 232
  10: { sky: cloudsAt(-4, 2), envIntensity: 1.3, sun: sunRel(10, -155, 50, { color: SUN_PM }), grade: { ...XY_GRADE, ...LV(9, 30, 122, 212, 240), uLtmBase: 0.05, uLevelSlope: 4.0 } },
  // 11 全园鸟瞰（自东北向西南）：下午侧光，太阳方位 195°、高度 25°（画面左前方，导演建议 200°/30°）——
  //    西山南坡受光、沟谷背光；方位再往右（≥ 205°）太阳在长春园湖面上的镜面高光会进画面左下角并过曝
  //    r4：机位南移后复核——195° 时长春园湖面高光仍在画外；平原霾从 1.2 km 起、标高 600 m（高空俯瞰：园内远处的福海、九州也略退），云影落在园外平原
  //    修补（远景树冠发黑）：机位朝西南偏西（约 247°），方位 195° 的太阳在画面左前方，高度 25° 时几乎只看到树冠背光面
  //    和拉长到 2 倍树高的投影，远处林木读成黑色团块、整幅发灰。改为初夏午后 1 点的高日（高度 60°，北京 5 月下旬
  //    方位约 195° 时的真实高度）：冠顶受光、影子短；云影 0.8 → 0.35（高日下云影整片落在福海一带）；
  //    远景树冠补偿 uFolFar 加强；中调目标略提（p10 40、p50 112），整体明快通透
  //    r5：复核——高度 50° 时西山沟谷略多一点明暗，但近景树冠又开始发暗；降低 uHazeFar 反而因自动曲线让山更淡。保持 60°
  //    r6：高日下西山明暗偏平——不动太阳，改用云影给远山"上色"：云影图扩到 32 km（中心在视线前方 12 km，盖住西山），
  //    云影强度随距离由 0.35（园内，近景树冠不变暗）过渡到 1.0（6–12 km 起的平原与西山），山坡上落下成片云影、
  //    山形与前后层次显出来；uHazeFar 0.12 → 0.09（有了云影的明暗，山不再因自动曲线变淡）。扫描：out/jpg/lookdev/r6a、r6b
  11: { sun: { azimuth: 195, elevation: 60, color: SUN_PM },
    atmo: { ...AERIAL_ATMO, uHazeFar: [0.09, 15000], uHazePlain: [0.0002, 1200, 1500, 600], uCloudShadow: 0.35, uFolFar: [0.7, 350, 1800, 0.7],
      uCloudShadowFar: [1.0, 6000, 12000], uCloudShadowRange: [32000, 12000] },
    //    r6（director §8 镜头 11 第 3 条：云像复制粘贴的平底积云阵列）：逐朵云半径 ×2^(±0.5)、云底在 0–350 m 间错开，
    //    云层厚度 900 → 1200 m（大云不被削顶），云底环境光 2.1 → 1.7（云底灰一些、不再整朵纸白）；
    //    加一层很薄的高空卷云（成片阈值 0.8 → 0.5）
    sky: { uCloudCover: 0.4, uCloudFar: [4000, 22000, 0.3], uCloudOffset: [6, -3],
      uCloudVar: [0.5, 350], uCloudThick: 1200, uCloudAmbient: 1.7, uCirrus: [0.22, 8500, 0.6], uCirrusField: 0.5 },
    grade: { ...CN_GRADE, ...LV(12, 40, 112, 205, 236) } },

  // ---------------------------------------------------------------- 第 7 轮近景（director r7 定机位，lookdev r7 定光）
  // 人眼高度、前景近物 + 中景主体 + 远景。共同做法（CLOSE()）：
  //   * 阴影级联按近景重分（shadow.splits 8 / 35 / 150 m，见 lighting._applyShotShadow）：第 0 级纹素约 4 mm，
  //     深度偏移折合 3 cm（默认约 0.86 m，物体根部与影子之间有受光缝）；
  //   * 轻微景深（dof：前景近物在 4K 下约 3–8 px 的弥散圆，主体落在焦平面，远景 < 1 px）；
  //   * 空气透视：人眼高度的远景林带（150 m 外）加一层很淡的中性水汽，近中景不变；
  //   * 天空：平视时天空占上半幅，天顶过渡放缓（uSkyFalloff 小 = 低处更浅），不压成深钴蓝。
  // 太阳方位都在北京 5 月下旬的物理范围（约 64°–296°）内；镜头 14 原来的 56° 超出，已改。
  // 12 荷塘：上午光从右后方（方位 85°、高度 32°），荷叶正面受光、叶脉与叶缘起伏有明暗；殿宇南立面受光。
  //    试过下午逆光（255°/40°）：荷叶背光发暗（叶片没有透光），驳岸与殿宇变平，不用。扫描：out/jpg/lookdev/r7a、r7b
  12: CLOSE({ sun: { azimuth: 85, elevation: 32, color: SUN_WARM }, sky: { uCloudOffset: [5, -2] }, grade: { ...CN_CLOSE } }, 60, 0.006),
  // 13 游廊（朝西）：光从左后方（方位 150°、高度 40°），廊外的柱影与坐凳影斜铺在廊内地面，梁枋南侧受光。
  //    正午高光（141°/62°）时廊内整片落在屋面阴影里，不用
  //    廊内大片屋面阴影，原曲线（斜率上限 2.8）只到 p50 84：上限放到 4.0（同镜头 3 的做法）
  13: CLOSE({ sun: sunRel(13, -120, 40, { color: SUN_WARM }), grade: { ...CN_CLOSE, uLevelSlope: 4.0 } }, 14, 0.003),
  // 14 叠石拱桥（朝西北）：director 原定方位 56° 超出 5 月日出方位（约 64°），改为午后 1 点的左侧掠射光（205°/50°）：
  //    桥的东南立面（法线约 115°）被侧光扫过，券石、栏板浮雕有明暗；垂柳透光。逆光（250°/35°）时桥身全在背光面，不用
  //    r8：rockery 在左前景换上太湖石精模后，205°/50° 下石头落在柳冠影里、读成一团黑；桥身也只有天光。改为上午 8 点 50 分
  //    （100°/45°，北京 5 月下旬真实成对的方位与高度），光从右后方来：太湖石的孔洞、皱褶受光、洞里有影，桥的东南立面与倒影亮，
  //    左侧驳岸落下柳枝的碎影。试过 140°/40°（石头也亮，但这个方位的真实高度约 65°）、146°/62°（石头又进柳影）。扫描：out/jpg/lookdev/r8t*
  14: CLOSE({ sun: { azimuth: 100, elevation: 45, color: SUN_WARM }, grade: { ...CN_CLOSE } }, 26, 0.006),
  // 15 正大光明（朝东北看南立面）：光从右前方（140°/38°），与立面法线成 40°：斗拱、额枋彩画受光且有侧向阴影，
  //    柱子在槅扇上投斜影。高日（117°/50°）时前檐斗拱全落进檐影，不用
  15: CLOSE({ sun: { azimuth: 140, elevation: 38, color: SUN_WARM }, sky: { uCloudOffset: [3, 1] }, grade: { ...CN_CLOSE } }, 18, 0.006),
  // 16 画舫（朝北）：光从右后方，踏跺的踏面亮、踢面暗，栏杆影斜落在台阶上。朝北平视时天空背向太阳、偏灰（石板色）：
  //    天顶过渡放缓、蓝色相带提饱和与明度
  //    r8（水面倒影偏褐发浑）：倒影本身没有偏色（waterDebug=1 的倒影色与码头石色相同），褐色来自暖阳 × 暖白平衡 × 象牙高光
  //    把码头石染成棕褐（OkLCh h≈80、C 0.035），倒影是它压暗 40% 的样子，就读成泥水。改为近中性的阳光、略冷的白平衡，
  //    橙 / 黄色相带收饱和：石面回到青白石的灰白，倒影成灰绿（倒影 C 0.028 → 0.017），金顶与朱红不受影响。扫描：out/jpg/lookdev/r8w*
  16: CLOSE({ sun: sunRel(16, 115, 36, { color: [1.0, 0.96, 0.9] }), sky: { uSkyFalloff: 2.6 },
    grade: { ...CN_CLOSE, ...BLUE_SKY(CN_CLOSE), uWhiteBalance: [0.99, 1.0, 1.02], uHueSat: CN_CLOSE.uHueSat.map((v, i) => (i === 1 ? 0.8 : i === 2 ? 0.9 : i === 6 ? v * 1.2 : v)) } }, 40, 0.008),
  // 17 兽首（朝东北看西立面）：午后 2 点半（215°/45°），光与立面法线成 55°：壁柱、窗楣、贝壳饰有侧影；兽首受光面朝镜头
  //    背向太阳仰看，左上角天空压成深藏青：天顶过渡放缓、蓝色相带提亮（同 16）
  17: CLOSE({ sky: cloudsAt(6, -3, { uSkyFalloff: 2.6 }), envIntensity: 1.3, sun: { azimuth: 215, elevation: 45, color: SUN_PM }, grade: { ...XY_GRADE, ...BLUE_SKY(XY_GRADE) } }, 14, 0.004),
  // 18 大水法（朝北偏东）：光从左后方（约 250°/40°），石龛南立面掠射受光；修剪松受光面朝镜头。叶色与天空同 19
  18: CLOSE({ sky: cloudsAt(-4, 2, { uSkyFalloff: 2.6 }), envIntensity: 1.3, sun: sunRel(18, -140, 40, { color: SUN_PM }), grade: { ...XY_GRADE, ...BLUE_SKY(XY_GRADE), ...GREEN_FG(XY_GRADE) } }, 25, 0.006),
  // 19 万花阵（朝北）：下午 4 点的低光（250°/32°）从左后方来，迷宫矮墙在甬路上投下长影，墙顶与墙面分出明暗。
  //    前景修剪树和远处林带原来读成黑团：绿色相带不再压暗；天空同 16
  19: CLOSE({ sky: cloudsAt(-4, 2, { uSkyFalloff: 2.6 }), envIntensity: 1.2, sun: sunRel(19, -110, 32, { color: SUN_PM }), grade: { ...XY_GRADE, ...BLUE_SKY(XY_GRADE), ...GREEN_FG(XY_GRADE) } }, 50, 0.004),
  // 20 院外古松（r9，director 新增；朝北偏东约 32°，仰看 13 m 外的油松）：上午 9 点的光（105°/40°，北京 5 月下旬真实成对），
  //    光从右侧偏前（相对朝向 +73°）：树干右侧受光、深纵裂有明暗，冠顶透光。试过 director 建议的 85°/32°（3/4 逆光，松冠背光面
  //    整片发暗、槐冠旁有一团亮雾）、132°/55°（顺侧光，树干变平）。扫描：out/jpg/lookdev/r9s20a/b/c、r9t20*
  //    CLOSE() 给出近景阴影级联（默认级联在仰拍时第一级宽约 440 m，树干与地面阴影发软）。焦点落在树干（13 m）
  //    叶色：以天空为背景、顺着阳光看的槐冠在 AgX 下读成荧光青柠（叶像素 OkLCh 中档 C 0.079、亮档 0.087，athenaion 约 0.05，
  //    12/14 号 0.05–0.06）。黄绿 / 绿色相带饱和 ×0.76 → 中档约 0.06、亮档约 0.066；×0.68 已偏灰橄榄。扫描：out/jpg/lookdev/r9u20o/a/b
  20: CLOSE({ sun: { azimuth: 105, elevation: 40, color: SUN_WARM }, sky: { uCloudOffset: [5, -2] },
    grade: { ...CN_CLOSE, uHueSat: CN_CLOSE.uHueSat.map((v, i) => (i === 3 || i === 4 ? v * 0.76 : v)) } }, 13, 0.004),
};

// 开发用：URL 参数 lookN=<JSON> 临时覆盖镜头 N 的观感（与 LOOKS[N] 逐键合并），一次构建试多组参数。
// 例：--params 'look4={"grade":{"uLtmBase":0}}'。node 端（无 location）不生效。
{
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
  // lookcopyK=N：先把镜头 N 的观感整体复制到槽位 K（配合 shots.js 的 camK=<镜头 N 机位>，一次构建扫描 5 组参数）
  if (q) for (const s of SHOTS) {
    const src = Number(q.get('lookcopy' + s.id));
    if (src && LOOKS[src]) LOOKS[s.id] = JSON.parse(JSON.stringify(LOOKS[src]));
  }
  if (q) for (const s of SHOTS) {
    const v = q.get('look' + s.id) || q.get('lookall');
    if (!v) continue;
    try {
      const o = JSON.parse(v);
      const L = (LOOKS[s.id] ||= {});
      for (const k of Object.keys(o)) L[k] = (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) ? { ...(L[k] || {}), ...o[k] } : o[k];
    } catch (e) { console.warn('[looks] bad look param', s.id, e.message); }
  }
}
