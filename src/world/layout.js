// 圆明园世界布局：所有景区、建筑锚点、水体与山体的世界坐标。
// 归属：director（导演）。其他模块只读；如需新增锚点，在本文件末尾做最小的追加式修改。
//
// 坐标约定（沿用 athenaion）：1 单位 = 1 米；-Z 为北，+X 为东，+Y 向上。
// 原点 = 后湖中心。地坪约 +1.2 m，常水位 0 m。
// 罗盘角：0 = 北(-Z)，90 = 东(+X)，180 = 南(+Z)，270 = 西(-X)。建筑 heading = 正立面朝向。
//
// 依据：西洋楼平面图（refs/plans，100 m 比例尺）、《圆明园四十景图》、导览示意图的相对方位
// （比例约 2.3 m/像素）。尺度为近似值，以参考图构图为准逐轮修正，见 docs/COMPOSITION.md。

export const WATER_LEVEL = 0;
export const GROUND = 1.2; // 一般地坪高出水面

// ------------------------------------------------------------------ 园林边界
// 圆明园（西）、长春园（东北）、绮春园（东南）。多边形为 [x, z] 顶点，顺时针。
export const GARDENS = {
  yuanming: { name: '圆明园', poly: [[-650, -700], [1200, -700], [1200, 650], [-650, 650]] },
  changchun: { name: '长春园', poly: [[1200, -700], [2150, -700], [2150, 300], [1200, 300]] },
  qichun: { name: '绮春园', poly: [[1200, 300], [2150, 300], [2150, 1050], [1200, 1050]] },
};

// ------------------------------------------------------------------ 中轴线：大宫门 → 正大光明 → 前湖 → 九州清晏 → 后湖
export const AXIS_X = 0;
export const DAGONGMEN = { center: [0, 610], heading: 180, name: '大宫门' };
export const ZHENGDA_GUANGMING = { center: [0, 470], heading: 180, name: '正大光明殿', hall: { w: 38, d: 20, h: 16 } };
export const QIANHU = { center: [0, 300], radii: [110, 55], name: '前湖' };
export const JIUZHOU_QINGYAN = {
  name: '九州清晏',
  center: [0, 175], // 后湖南岸的主岛，三进殿宇：圆明园殿 → 奉三无私殿 → 九州清晏殿
  // director r2：东西收窄到 ±114（建筑实际只到 x≈±100），给镂月开云、茹古涵今让出水道（terrain r1 请求）
  island: [[-114, 120], [114, 120], [114, 235], [-114, 235]],
  heading: 180,
};

// ------------------------------------------------------------------ 后湖与九岛环列
export const HOUHU = { center: [0, 0], radii: [105, 95], name: '后湖' };
// 九州：环绕后湖的九个岛（含九州清晏主岛），以后湖中心为圆心
export const NINE_ISLANDS = [
  { id: 1, name: '九州清晏', bearing: 180 },
  { id: 2, name: '镂月开云', bearing: 135, r: 200 }, // director r2：r 185→200，离九州清晏岛角远一些（terrain r1 请求）
  { id: 3, name: '天然图画', bearing: 90 },
  { id: 4, name: '碧桐书院', bearing: 58 },
  { id: 5, name: '慈云普护', bearing: 29 }, // jiuzhou r1：20→29、碧桐 55→58、杏花 320→329，给上下天光岛留出宽度
  { id: 6, name: '上下天光', bearing: 0 },
  { id: 7, name: '杏花春馆', bearing: 329 },
  { id: 8, name: '坦坦荡荡', bearing: 270 },
  { id: 9, name: '茹古涵今', bearing: 225, r: 200 }, // director r2：同上
].map((s) => {
  const r = s.r ?? (s.id === 1 ? 175 : 185), a = (s.bearing * Math.PI) / 180;
  return { ...s, center: [Math.sin(a) * r, -Math.cos(a) * r], radius: s.id === 1 ? 0 : 55 };
});
export const SHANGXIA_TIANGUANG = { center: [0, -120], heading: 180, name: '上下天光', pier: 40 }; // 临水高阁 + 曲桥

// ------------------------------------------------------------------ 福海
export const FUHAI = {
  name: '福海',
  center: [820, -60],
  half: [240, 230],      // 近似圆角方形湖面半边长
  corner: 70,
};
// fuhai r1：三岛按 ref4 重排——大岛（圆角矩形，半宽 r、半深 0.9r）居中；西北小岛"北岛玉宇"经曲桥相连；
// 东小岛"瀛海仙山"（六角亭）经平桥相连。驳岸由 fuhai 模块砌在岸线外约 1.5 m。
export const PENGDAO_YAOTAI = { name: '蓬岛瑶台', center: [820, -60], islands: [[820, -60, 42], [762, -126, 12], [890, -44, 12]], heading: 180 };
export const FANGHU_SHENGJING = { name: '方壶胜境', center: [900, -430], heading: 180, bay: [[820, -390], [980, -390], [980, -340], [820, -340]] };

// ------------------------------------------------------------------ 西洋楼（长春园北界，东西向长条）
// 按平面图：西端谐奇趣 → 黄花阵(北) → 养雀笼 → 方外观 → 海晏堂 → 远瀛观/大水法/观水法 → 线法山 → 方河 → 线法画
export const XIYANGLOU = {
  // xiyanglou r2：全部锚点按 refs/plans/xiyanglou-plan.jpg 重新量取（100 m 比例尺 = 202 px；平面图整体逆时针
  // 转了约 6.5°，已转正；以谐奇趣主楼为基准点）。r1 的黄花阵以东诸建筑整体偏东约 108 m、偏南约 60 m，已校正。
  // terrain 的 xiyangPads() 按 strip 与各锚点自动生成台地；方河水面由 heightfield 按 fanghe.center/size 挖出。
  name: '西洋楼',
  strip: { x: [1255, 2140], z: [-638, -538] }, // 东西主带（平面图：北墙 z≈-635，南墙 z≈-540）
  xieqiqu: { center: [1330, -520], heading: 180, name: '谐奇趣' },
  huanghuazhen: { center: [1326, -672], heading: 180, size: [59, 89], name: '黄花阵（万花阵）', // 东西 59 m × 南北 89 m，谐奇趣正北 150 m
    backHill: [1326, -800, 45, 32, 2.6, 90] }, // xiyanglou r4：迷宫北面的东西向土岗（实高约 20 m），镜头 7 背后挡住园外平地（HILLS 引用）
  yangquelong: { center: [1368, -585], heading: 270, name: '养雀笼' }, // 西区与东带之间的门楼
  fangwaiguan: { center: [1450, -603], heading: 180, name: '方外观' },
  haiyantang: { center: [1556, -575], heading: 270, name: '海晏堂', fountain: [1538, -575] }, // 主楼中心；西立面 x≈1547，生肖池心 x≈1538；东侧蓄水楼至 x≈1640
  yuanyingguan: { center: [1712, -645], heading: 180, name: '远瀛观', size: [58, 64] },
  dashuifa: { center: [1712, -606], heading: 180, name: '大水法' }, // 石龛正面中点；菊花池心 z≈-593
  guanshuifa: { center: [1712, -547], heading: 0, name: '观水法' },
  xianfashan: { center: [1854, -579], height: 12, name: '线法山' }, // 西门 x≈1792，东门 x≈1906
  fanghe: { center: [2015, -581], size: [143, 50], name: '方河' },
  xianfahua: { center: [2115, -580], name: '线法画' },
};

// ------------------------------------------------------------------ 水系（主要河道，折线 + 宽度）
export const CANALS = [
  // terrain r1：前两条改道，避免穿过九岛（经岛间水道/外环河相连）；长春园湖改为北湖湾（湖体见 heightfield CHANGCHUN）
  { name: '前湖-后湖', points: [[-100, 292], [-160, 262], [-185, 200]], width: 16 },
  { name: '后湖-福海', points: [[245, -78], [330, -92], [440, -58], [590, -62]], width: 20 },
  { name: '福海南出', points: [[820, 175], [820, 330], [700, 520]], width: 20 },
  // terrain r3：北界河加弯（鸟瞰镜头 11 里原来是一条直线）
  { name: '北界河', points: [[-600, -650], [-470, -628], [-330, -672], [-140, -650], [20, -628], [170, -676], [320, -652], [460, -680], [600, -655], [740, -668], [900, -662], [1100, -650]], width: 16 },
  { name: '长春园湖', points: [[1300, -330], [1500, -345], [1700, -350], [1900, -330]], width: 40 },
  // terrain r1 追加：园内支流
  { name: '西部溪', points: [[-600, -650], [-612, -300], [-590, 0], [-622, 300], [-560, 560]], width: 12 },
  { name: '福海东出', points: [[1055, 110], [1150, 118], [1230, 80], [1305, 60]], width: 16 },
  { name: '南池引水', points: [[495, 365], [600, 400], [740, 445]], width: 12 },
  // terrain r2：出入贤良门前的金水河（东西向、略弯；宫门区段石砌规整岸），西接西部溪、东入东南小池（jiuzhou 请求）
  { name: '金水河', regular: true, width: 7, points: [[-175, 546], [-106, 554], [-60, 560], [-20, 561], [20, 560], [60, 557], [106, 554], [175, 546]] },
  { name: '金水河西段', width: 10, points: [[-170, 546], [-250, 541], [-340, 551], [-450, 546], [-560, 560]] },
  { name: '金水河东段', width: 10, points: [[170, 546], [240, 541], [305, 515], [355, 465], [398, 398]] },
  { name: '北池入河甲', points: [[-120, -560], [-140, -650]], width: 10 },
  { name: '北池入河乙', points: [[300, -510], [320, -650]], width: 10 },
];

// ------------------------------------------------------------------ 叠山土阜（园内假山/土山，用于地形）
// [x, z, 半径, 高, 拉长倍数=1, 走向(罗盘度)=0]。土山真实高度 8–20 m，长条土岗分隔景区（terrain r1 重排）。
// 中心落在 heightfield PADS 台地内的山（线法山）不被台地抹平。
export const HILLS = [
  // 九州外环土岗（外环河之外，留出视线缺口）
  // terrain r3：上下天光楼后的北岗前移到外环河北岸（z≈−322，再南就被外环河岸坡削低）、实高 22–24 m（名义高 × ~0.62 ≈ 实高），
  // 其后再叠两道 16–20 m 的岗，镜头 3 楼后层层是山（director r2 待办）
  [-300, -200, 50, 13, 1.9, 45], [-15, -322, 50, 37, 2.6, 92], [230, -250, 48, 12, 1.6, 140],
  [75, -385, 55, 30, 2.1, 70], [-120, -378, 52, 27, 2.0, 108],
  [-168, -302, 45, 30, 1.8, 130], [168, -306, 45, 30, 1.8, 50], // r3：两翼土山（镜头 3 左上、右上），成环抱之势
  [-205, -150, 42, 15, 1.7, 120], [200, -165, 42, 14, 1.7, 60], // r5：后湖北岸两侧的土岗（镜头 2 左右两侧林冠高低起伏）
  // terrain r3：上下天光楼后院两侧的小土阜（实高 6–8 m；第 7 项 = 贴台地，院墙外几米即恢复全高）
  [-38, -220, 14, 12, 1.5, 150, 6], [34, -222, 14, 12, 1.5, 30, 6],
  [350, 110, 46, 10, 1.7, 165], [-345, 40, 55, 12, 2.0, 170], [-285, 215, 46, 10, 1.6, 135], [270, 215, 46, 10, 1.6, 45],
  // 正大光明殿后的寿山；前湖两翼
  [0, 388, 32, 19, 2.8, 90], // terrain r2：寿山 8→13 m；r3：名义 19（实高 10–12 m）
  [-170, 430, 45, 30, 1.8, 160], // terrain r3：正大光明西侧土山（镜头 1 左半）；r5：名义 22→30（实高约 18 m），山形读得出
  [-230, 300, 48, 9, 1.5, 60], [215, 300, 48, 9, 1.5, 120],
  // 福海周边
  [560, -300, 70, 16, 1.6, 20], [560, 210, 60, 12, 1.8, 160], [1130, -70, 58, 14, 1.5, 0], [740, -345, 48, 10, 1.6, 95],
  // terrain r2：方壶胜境背山加高到 ~21 m 并向两侧延展成环抱之势（fuhai 请求，背山面水）
  // terrain r3：背山主脊 x 780–1060、z −540…−640 实高 ≥ 22 m，后面再叠一道岗，挡住园外（镜头 5）
  [905, -588, 60, 40, 2.6, 92], [772, -505, 42, 18, 1.6, 140], [1042, -503, 44, 19, 1.7, 40],
  [800, -628, 48, 34, 1.9, 70], [1010, -630, 50, 34, 1.9, 112],
  [1010, -330, 45, 11, 1.5, 30], [1000, 240, 50, 9, 1.8, 100],
  // 西部、北部
  [-470, -60, 85, 18, 1.4, 10], [-400, -460, 75, 14, 1.5, 70], [-250, -560, 50, 16, 1.8, 95], [120, -560, 55, 20, 2.0, 80], // r3：加高，作镜头 3 远层山
  // 长春园、绮春园
  [1262, -300, 40, 9, 1.5, 10], [2110, -150, 45, 10, 1.8, 0], [1500, 250, 45, 9, 2.0, 90], [1880, 240, 45, 8, 2.0, 90],
  [1300, 650, 50, 8, 1.5, 30], [2080, 600, 45, 8, 1.6, 0], [1800, 1000, 50, 7, 2.0, 90],
  [...XIYANGLOU.xianfashan.center, 22, 12], // 线法山（xiyanglou r2：随 XIYANGLOU.xianfashan 锚点）
  XIYANGLOU.huanghuazhen.backHill, // 黄花阵北岗（xiyanglou r4：随 XIYANGLOU.huanghuazhen.backHill）
];

// ------------------------------------------------------------------ 远景（园外）
// 西山山脉、玉泉山（玉峰塔）、万寿山（清漪园）。距离为到原点的近似值。
export const FAR = {
  // 西山：西侧南北走向，向西北折入军都山（terrain r1：spine 折线、宽度为山体半宽）
  xishan: { from: [-14000, -9000], to: [-9000, 12000], height: [450, 1150], width: 3200, waves: 5, seed: 0.0,
    spine: [[-9500, 13000], [-9000, 4000], [-10500, -4000], [-13000, -11000], [-19000, -16000]] },
  // 军都山（燕山余脉）：北方 25–35 km 的远山，北望镜头的最远层
  // terrain r3：加高 [700,1300]→[900,1600]、spine 的 z × 0.85 拉近，北望镜头 2、3 的远山成片（FAR_VERSION v2）
  jundushan: { height: [900, 1600], width: 5000, waves: 6, seed: 3.3,
    spine: [[-26000, -14450], [-14000, -21250], [0, -25500], [16000, -26350], [34000, -23800]] },
  // 百望山：西北 4–5 km 的低山（中景层次）
  baiwangshan: { center: [-3800, -3000], height: 150, radius: [1500, 550] },
  yuquanshan: { center: [-4600, 300], height: 55, radius: [320, 700], pagoda: [-4560, 250] }, // 南北向长条，玉峰塔在主峰
  wanshoushan: { center: [-2300, 800], height: 58, radius: [500, 220] },
  // terrain r4：园北 2.5–5 km 的中景低丘（北望镜头 2、3 的"近—中—远"三层：园外林地 → 低丘 → 军都山）。
  // [x, z, 高 m, 长半轴 m, 短半轴 m, 长轴走向（罗盘度）]；解析计算（不进远山烘焙）
  lowhills: [
    [-900, -3050, 80, 720, 380, 75],
    [350, -3650, 115, 950, 430, 95],
    [1500, -3250, 70, 620, 340, 60],
    [-2250, -3750, 105, 820, 440, 60],
    [2650, -3950, 90, 780, 400, 110],
    [-250, -4850, 150, 1200, 520, 90],
    [1700, -5000, 125, 900, 480, 80],
  ],
};

// ------------------------------------------------------------------ 太阳
// 北京初夏上午：东南偏东，高度角约 35°。各镜头在 looks.js 中按画面方向覆盖。
export const SUN = { azimuth: 125, elevation: 35 };

/** 罗盘方位角/高度角（度）→ 指向太阳的单位向量。az 0 = 北(-Z)，90 = 东(+X) */
export function dirFromAzEl(azDeg, elDeg) {
  const az = (azDeg * Math.PI) / 180, el = (elDeg * Math.PI) / 180;
  return [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];
}
/** 罗盘朝向（度）→ 本地正面为 +Z 的物体的 rotation.y */
export function headingToRotY(deg) { return Math.PI - (deg * Math.PI) / 180; }
/** 从锚点出发沿罗盘方向走 d 米 */
export function offset([x, z], bearingDeg, d) {
  const a = (bearingDeg * Math.PI) / 180;
  return [x + Math.sin(a) * d, z - Math.cos(a) * d];
}

// ------------------------------------------------------------------ 长春园、绮春园景区锚点（changchun r3 追加）
// center = 景区中心 [x, z]；heading = 正立面朝向；extent = 取地坪 / 布置的半尺寸 [局部 x, 局部 z]。
// 湖岛位置依 heightfield 的 CHANGCHUN / QICHUN 水体（含经堂主岛 = CHANGCHUN.islands[0]）。
export const CHANGCHUN_SITES = {
  danhuaitang: { name: '澹怀堂', center: [1690, 245], heading: 180, extent: [90, 60] },     // 长春园宫门区（南岸中轴）
  hanjingtang: { name: '含经堂', center: [1690, -80], heading: 180, extent: [165, 140] },   // 湖心大岛：宫门、含经堂、淳化轩、蕴真斋及东西跨院
  haiyuekaijin: { name: '海岳开襟', center: [1345, -110], heading: 180, extent: [40, 40] }, // 西湖圆岛：两层圆台 + 三层楼阁
  siyongzhai: { name: '思永斋', center: [1244, -40], heading: 180, extent: [38, 55] },
  qianyuan: { name: '茜园', center: [1340, 245], heading: 180, extent: [42, 34] },
  xiaoyoutian: { name: '小有天', center: [1460, 140], heading: 180, extent: [24, 22] },     // 西南小岛亭榭
  fahuisi: { name: '法慧寺', center: [1450, -458], heading: 180, extent: [42, 62] },        // 多宝琉璃塔
  baoxiangsi: { name: '宝相寺', center: [1565, -458], heading: 180, extent: [45, 62] },
  zelantang: { name: '泽兰堂', center: [1800, -458], heading: 180, extent: [50, 55] },
  shizilin: { name: '狮子林', center: [2005, -455], heading: 180, extent: [45, 50] },
  yulinglong: { name: '玉玲珑馆', center: [1990, -300], heading: 180, extent: [28, 25] },   // 东北小岛
  yingqingzhai: { name: '映清斋', center: [2108, 30], heading: 270, extent: [45, 38] },
  ruyuan: { name: '如园', center: [2092, 245], heading: 180, extent: [48, 45] },
};
export const QICHUN_SITES = {
  gongmen: { name: '绮春园宫门', center: [1580, 995], heading: 180, extent: [45, 40] },     // 宫门 + 迎晖殿
  fuchuntang: { name: '敷春堂', center: [1610, 800], heading: 180, extent: [62, 62] },     // 中湖大岛
  zhengjuesi: { name: '正觉寺', center: [1322, 790], heading: 180, extent: [40, 55] },
  fenglinzhou: { name: '凤麟洲', center: [1450, 525], heading: 180, extent: [36, 32] },    // 西北湖心岛
  hanqiuguan: { name: '涵秋馆', center: [1800, 470], heading: 180, extent: [55, 50] },     // 东北湖心岛
  jianbiting: { name: '鉴碧亭', center: [1990, 860], heading: 180, extent: [30, 28] },     // 东南湖心亭
  siyishuwu: { name: '四宜书屋', center: [1250, 410], heading: 180, extent: [40, 45] },
  chunzezhai: { name: '春泽斋', center: [1530, 650], heading: 180, extent: [35, 30] },
  qingxiazhai: { name: '清夏斋', center: [1600, 592], heading: 180, extent: [30, 25] },
  shengdongshi: { name: '生冬室', center: [1890, 640], heading: 180, extent: [30, 30] },
  weizaotang: { name: '蔚藻堂', center: [2050, 720], heading: 270, extent: [28, 28] },
  hanhuilou: { name: '含晖楼', center: [1245, 955], heading: 90, extent: [30, 35] },     // 西南湖畔楼
};
