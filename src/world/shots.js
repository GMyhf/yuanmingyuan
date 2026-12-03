// 镜头：与 refs/refN.png（1672×941）一一对应，另加全园鸟瞰。
// fov = 垂直视场角（度）。这里只管构图；每个镜头的光照/调色在 src/world/looks.js。
// 归属：director。构图说明见 docs/COMPOSITION.md。阶段 0 为粗略机位，后续按参考图逐轮校准。
//
// 四十景图是界画式的高视点鸟瞰（视点高、俯角 20–35°）；西洋楼铜版画是近乎正投影的人眼高度正立面
// （长焦、视点居中、俯角很小）。
export const SHOTS = [
  // director r2：1–5、11 按参考图反求（针孔模型拟合主殿/主楼阁角点，见 docs/COMPOSITION.md §2）。
  // 界画的进深方向画成向右上斜的平行投影，透视相机做不到；这里折中：相机略偏中轴东侧、朝向略偏西，
  // 让中轴向右上退去，同时东西向的檐口不至于明显倾斜。
  { id: 1, name: '正大光明', ref: '四十景图·正大光明', pos: [38.4, 64.8, 647.6], target: [-32, -3.7, 473.4], fov: 34 },
  { id: 2, name: '九州清晏', ref: '四十景图·九州清晏', pos: [1.2, 100, 475.1], target: [-14.6, 35.6, 172.3], fov: 26 },
  { id: 3, name: '上下天光', ref: '四十景图·上下天光', pos: [-4.2, 51.3, -40.9], target: [-4.2, 16.1, -123.8], fov: 54 },
  { id: 4, name: '蓬岛瑶台', ref: '四十景图·蓬岛瑶台', pos: [849.6, 107, 107.7], target: [833.7, 25.6, -74.4], fov: 34 },
  { id: 5, name: '方壶胜境', ref: '四十景图·方壶胜境', pos: [924.7, 138.6, -219.4], target: [898.2, 17.2, -408.2], fov: 38 },
  { id: 6, name: '谐奇趣南面', ref: '西洋楼铜版画·谐奇趣南面', pos: [1330, 17.5, -370], target: [1330, 20.5, -513], fov: 30 }, // xiyanglou r2：隔南湖长焦，八角楼厅落在 0.2/0.8
  { id: 7, name: '万花阵', ref: '西洋楼铜版画·花园正面', pos: [1326, 41, -582], target: [1326, 1.2, -679], fov: 45 }, // xiyanglou r2：黄花阵新址 (1326,-672)
  { id: 8, name: '海晏堂西面', ref: '西洋楼铜版画·海晏堂西面', pos: [1489, 13, -575], target: [1547, 7.4, -575], fov: 36 }, // xiyanglou r2：二层高的视点，立面占 0.12–0.88
  { id: 9, name: '大水法', ref: '西洋楼铜版画·大水法正面', pos: [1712, 10, -552], target: [1712, 9.5, -606], fov: 55 }, // xiyanglou r2：观水法宝座台前（原画视点）
  { id: 10, name: '远瀛观', ref: '西洋楼铜版画·远瀛观正面', pos: [1712, 13.8, -610.3], target: [1712, 14.6, -645], fov: 57 }, // xiyanglou r2：大水法石龛背后、高台南沿上空
  // 11：东北高空向西南——近景西洋楼一线、中景长春园湖与福海、远景九州与西山（director r2）
  { id: 11, name: '全园鸟瞰', ref: null, pos: [2410.5, 380.2, -648.3], target: [1631.5, 218, -349.3], fov: 45 },
];

// 开发用（director）：URL 参数 camN=px,py,pz,tx,ty,tz[,fov] 临时覆盖镜头 N 的机位，便于反求相机时一次构建试多个镜头。
// 例：--params "cam4=853,102,63,822,3,-106,34"。node 端（无 location）不生效。
{
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
  if (q) for (const s of SHOTS) {
    const v = q.get('cam' + s.id);
    if (!v) continue;
    const n = v.split(',').map(Number);
    if (n.length < 6 || n.some((x) => !Number.isFinite(x))) continue;
    s.pos = n.slice(0, 3); s.target = n.slice(3, 6); if (n.length > 6) s.fov = n[6];
  }
}
