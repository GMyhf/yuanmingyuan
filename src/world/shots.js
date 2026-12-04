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
  { id: 1, name: '正大光明', ref: '四十景图·正大光明', pos: [22, 70, 662], target: [-30, -3, 477], fov: 33 }, // director r4：机位西移、略后退，正殿前檐避开院内古松、居画面中上
  { id: 2, name: '九州清晏', ref: '四十景图·九州清晏', pos: [1.2, 100, 475.1], target: [-14.6, 43.8, 172.3], fov: 28 }, // director r4：俯角 12°→10.5°、fov 26→28，顶边多留约 2.5° 让军都山成片
  { id: 3, name: '上下天光', ref: '四十景图·上下天光', pos: [-4.2, 51.3, -40.9], target: [-4.2, 13.9, -121.1], fov: 50 }, // r6：采纳 director §8.3 方案 B（俯角 25°，主体上移、楼前留 13% 水面、顶边满幅山林）；director r4：target 抬高（俯角 23°→20.5°）、fov 54→50，楼阁更大、楼后山更多
  { id: 4, name: '蓬岛瑶台', ref: '四十景图·蓬岛瑶台', pos: [846.2, 73.5, 96.6], target: [831.1, 22.2, -43], fov: 32 }, // director r4：推近到 ref4 取景，大岛约占画宽 60%，南码头踏跺完整，东岛可见
  { id: 5, name: '方壶胜境', ref: '四十景图·方壶胜境', pos: [912.7, 138.6, -219.4], target: [886.2, 17.2, -408.2], fov: 38 }, // director r4：采纳 fuhai，整体西移 12 m，西岸廊、临水轩与拱桥入画
  { id: 6, name: '谐奇趣南面', ref: '西洋楼铜版画·谐奇趣南面', pos: [1330, 30, -370], target: [1330, 17.5, -513], fov: 30 }, // xiyanglou r3：隔南湖长焦、抬高到 ~28 m 俯看海棠池（ref6），八角楼厅落在 0.2/0.8
  { id: 7, name: '万花阵', ref: '西洋楼铜版画·花园正面', pos: [1326, 32, -594], target: [1326, 2, -684], fov: 45 }, // xiyanglou r3：压低、前移，迷宫背后林带与天际入画（ref7）
  { id: 8, name: '海晏堂西面', ref: '西洋楼铜版画·海晏堂西面', pos: [1489, 17, -575], target: [1547, 5.5, -575], fov: 42 }, // xiyanglou r5：后退 8 m、抬高 1 m、fov 40→42，弧形台阶整体与两角大台座入画（r3：(1497,16,−575) fov 40）
  { id: 9, name: '大水法', ref: '西洋楼铜版画·大水法正面', pos: [1712, 10, -552], target: [1712, 9.5, -606], fov: 55 }, // xiyanglou r2：观水法宝座台前（原画视点）
  { id: 10, name: '远瀛观', ref: '西洋楼铜版画·远瀛观正面', pos: [1712, 14, -609.5], target: [1712, 9.2, -645], fov: 55 }, // xiyanglou r5：抬高 3.5 m、略后退（背后即大水法石龛，不能再退）、fov 57→55，主楼顶饰不再顶格、近景宝瓶栏杆只露栏头，平台更深远（r3：(1712,10.5,−610.3)→(1712,7.6,−645) fov 57）
  // 11：东北高空向西南——近景西洋楼一线、中景长春园湖与福海、远景九州与西山（director r2）
  { id: 11, name: '全园鸟瞰', ref: null, pos: [2480, 420, -560], target: [1600, 210, -180], fov: 45 }, // director r4：采纳 changchun，机位南移，绮春园入画左侧，三园同框
];

// ---------------------------------------------------------------- 第 7 轮：人眼高度近景（director r7）
// 标杆是 athenaion 展示图：低机位、前景压一个近物（占画面边缘 10–30%）+ 中景主体 + 远景，近处材质要经得起 4K 近看。
// 单独成表、不并入 SHOTS：各模块按 SHOTS 做的镜头保护、散布密度（植被避让、驳岸点石概率等）会改变随机序列，
// 并进来会让镜头 1–11 的树、石整体重排（实测镜头 3 岛上树全变）。各模块的距离 LOD 需要近景精模时显式引用
// CLOSE_SHOTS（或 ALL_SHOTS），只加精模、不改散布。见 docs/COMPOSITION.md §9。
export const CLOSE_SHOTS = [
  { id: 12, name: '荷塘望九州清晏', ref: null, close: true, pos: [58, 0.9, 276], target: [8, 6, 228], fov: 45 }, // 前景立叶荷 + 中景九州清晏南岸殿宇与西侧拱桥 + 远景岛上林冠
  { id: 13, name: '勤政亲贤游廊', ref: null, close: true, pos: [108, 2.9, 476], target: [44, 2.6, 476], fov: 50 }, // 廊内一点透视：近处廊柱、坐凳栏杆、梁枋彩画 + 中景重复的柱列 + 尽头院墙与林
  { id: 14, name: '叠石拱桥', ref: null, close: true, pos: [-82, 0.9, 247], target: [-105, 3, 236], fov: 45 }, // 贴水面：左前景驳岸叠石 + 中景单孔石拱桥与倒影 + 右上垂柳、远景岛林
  { id: 15, name: '正大光明铜鹤', ref: null, close: true, pos: [-16, 4.3, 486.5], target: [-2, 8.8, 474], fov: 45 }, // 月台上：左下铜鹤、铜鼎作前景 + 正大光明殿前檐斗拱彩画、匾额 + 东侧林冠（阶段 B：target 10→8.8，俯仰低约 3.6°，props 换精模后铜鹤身体被下框切掉，压低后连腿入画，天空从约 40% 收到约 30%）
  { id: 16, name: '画舫望蓬岛', ref: null, close: true, pos: [806, 1.1, 1], target: [812, 7, -40], fov: 42 }, // 水面：左下小舟船头 + 中景蓬岛南码头踏跺、栏杆、石灯与主殿 + 岛上林冠
  { id: 17, name: '海晏堂兽首', ref: null, close: true, pos: [1528.5, 4.2, -558], target: [1549, 7.5, -578], fov: 45 }, // 北侧兽首一列与螺壳、栏杆作前景 + 海晏堂西立面 + 左侧林带
  { id: 18, name: '大水法石作', ref: null, close: true, pos: [1696, 2.6, -578], target: [1712, 7.5, -606], fov: 45 }, // 西侧花盆台上的修剪松作前景 + 大水法石龛、水柱 + 远瀛观顶
  { id: 19, name: '万花阵', ref: null, close: true, pos: [1326, 3.0, -630], target: [1326, 4.6, -684], fov: 45 }, // 南入口：近处迷宫矮墙墙顶作前景 + 中轴甬路、修剪树 + 中心圆亭 + 林带
];
/** 全部镜头（1–11 + 近景 12 起）：按 id 取镜头、渲染、调色用这个 */
export const ALL_SHOTS = [...SHOTS, ...CLOSE_SHOTS];

// 开发用（director）：URL 参数 camN=px,py,pz,tx,ty,tz[,fov] 临时覆盖镜头 N 的机位，便于反求相机时一次构建试多个镜头。
// 例：--params "cam4=853,102,63,822,3,-106,34"。node 端（无 location）不生效。
{
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
  if (q) for (const s of ALL_SHOTS) {
    const v = q.get('cam' + s.id);
    if (!v) continue;
    const n = v.split(',').map(Number);
    if (n.length < 6 || n.some((x) => !Number.isFinite(x))) continue;
    s.pos = n.slice(0, 3); s.target = n.slice(3, 6); if (n.length > 6) s.fov = n[6];
  }
}
