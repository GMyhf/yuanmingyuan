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
  island: [[-120, 120], [120, 120], [120, 235], [-120, 235]],
  heading: 180,
};

// ------------------------------------------------------------------ 后湖与九岛环列
export const HOUHU = { center: [0, 0], radii: [105, 95], name: '后湖' };
// 九州：环绕后湖的九个岛（含九州清晏主岛），以后湖中心为圆心
export const NINE_ISLANDS = [
  { id: 1, name: '九州清晏', bearing: 180 },
  { id: 2, name: '镂月开云', bearing: 135 },
  { id: 3, name: '天然图画', bearing: 90 },
  { id: 4, name: '碧桐书院', bearing: 55 },
  { id: 5, name: '慈云普护', bearing: 20 },
  { id: 6, name: '上下天光', bearing: 0 },
  { id: 7, name: '杏花春馆', bearing: 320 },
  { id: 8, name: '坦坦荡荡', bearing: 270 },
  { id: 9, name: '茹古涵今', bearing: 225 },
].map((s) => {
  const r = s.id === 1 ? 175 : 185, a = (s.bearing * Math.PI) / 180;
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
export const PENGDAO_YAOTAI = { name: '蓬岛瑶台', center: [820, -60], islands: [[820, -60, 34], [770, -45, 14], [868, -78, 14]], heading: 180 };
export const FANGHU_SHENGJING = { name: '方壶胜境', center: [900, -430], heading: 180, bay: [[820, -390], [980, -390], [980, -340], [820, -340]] };

// ------------------------------------------------------------------ 西洋楼（长春园北界，东西向长条）
// 按平面图：西端谐奇趣 → 黄花阵(北) → 养雀笼 → 方外观 → 海晏堂 → 远瀛观/大水法/观水法 → 线法山 → 方河 → 线法画
export const XIYANGLOU = {
  name: '西洋楼',
  strip: { x: [1260, 2080], z: [-640, -470] }, // 东西主带
  xieqiqu: { center: [1330, -520], heading: 180, name: '谐奇趣' },
  huanghuazhen: { center: [1330, -640], heading: 180, size: [90, 60], name: '黄花阵（万花阵）' },
  yangquelong: { center: [1450, -540], heading: 270, name: '养雀笼' },
  fangwaiguan: { center: [1560, -545], heading: 180, name: '方外观' },
  haiyantang: { center: [1660, -540], heading: 270, name: '海晏堂', fountain: [1610, -540] }, // 正立面朝西，十二生肖喷泉在西侧
  yuanyingguan: { center: [1820, -585], heading: 180, name: '远瀛观' },
  dashuifa: { center: [1820, -545], heading: 180, name: '大水法' },
  guanshuifa: { center: [1820, -485], heading: 0, name: '观水法' },
  xianfashan: { center: [1940, -540], height: 12, name: '线法山' },
  fanghe: { center: [2010, -540], size: [80, 40], name: '方河' },
  xianfahua: { center: [2060, -540], name: '线法画' },
};

// ------------------------------------------------------------------ 水系（主要河道，折线 + 宽度）
export const CANALS = [
  { name: '前湖-后湖', points: [[-120, 260], [-150, 120], [-110, 0]], width: 18 },
  { name: '后湖-福海', points: [[110, -40], [300, -60], [560, -60]], width: 22 },
  { name: '福海南出', points: [[820, 175], [820, 330], [700, 520]], width: 20 },
  { name: '北界河', points: [[-600, -650], [400, -660], [1100, -650]], width: 16 },
  { name: '长春园湖', points: [[1300, -380], [1500, -250], [1700, -150], [1900, -200]], width: 70 },
];

// ------------------------------------------------------------------ 叠山土阜（园内假山/土山，用于地形）
// [x, z, 半径, 高]
export const HILLS = [
  [-220, -60, 70, 14], [210, 60, 60, 11], [-200, 250, 55, 9], [200, 260, 60, 10],
  [-90, -250, 80, 12], [120, -260, 70, 13], [560, -300, 90, 16], [560, 200, 80, 12],
  [1090, -60, 90, 15], [820, -330, 60, 10], [-450, 0, 110, 18], [-420, -450, 90, 14],
  [1940, -540, 22, 12], // 线法山
];

// ------------------------------------------------------------------ 远景（园外）
// 西山山脉、玉泉山（玉峰塔）、万寿山（清漪园）。距离为到原点的近似值。
export const FAR = {
  xishan: { from: [-14000, -9000], to: [-9000, 12000], height: [500, 1100] }, // 西山：西侧南北走向
  yuquanshan: { center: [-4600, 300], height: 55, radius: [700, 300], pagoda: [-4560, 250] },
  wanshoushan: { center: [-2300, 800], height: 58, radius: [500, 220] },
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
