// 西洋楼的水工石作（xiyanglou r2）：
//   方河石砌驳岸（规整条石 + 压面石 + 水位青苔线，四角的下水台阶）；
//   谐奇趣南湖（平面图 1 号"透视桥"一带的水面，ref6 前景）：若 terrain 未挖出水体，则在本模块里砌一个
//   条石驳岸的浅湖（湖面高于地坪，四周做铺装台岸遮住地形），水面交给 water.createPoolWater。
// 局部坐标：原点 = 水体中心（世界 y = 0 基准，几何直接写世界高度），+X 东，+Z 南。
import { XB } from './build.js';
import { box, sweep } from './geom.js';
import { flatPoly, skirt, offsetPoly, orient } from './site.js';
import { balustrade, stairs } from './elements.js';

/** 条石驳岸剖面（向水面一侧 = outward）：自水下到压面石。yW 水位，yTop 岸顶（压面石顶） */
function revetProfile(yW, yTop, yBot) {
  const h = yTop - yBot;
  return [
    [0.0, yBot - yTop, 0.6, 0, true],
    [0.04, (yW - 0.15) - yTop, 0.5, 0.1],          // 水下略外倾（青苔、淤泥）
    [0.02, (yW + 0.2) - yTop, 0.3, 0.2, true],      // 水位线
    [0.0, -0.22, 0.1, 0.2, true],
    [0.12, -0.2, 0.1, 0.5, true],                   // 压面石出挑
    [0.14, -0.06, 0.05, 0.6],
    [0.1, 0.0, 0.05, 0.6, true],
    [-0.9, 0.0, 0.05, 0.4, true],                   // 压面石顶（宽 1 m）
    [-0.9, -Math.min(1.2, h), 0.2, 0, true],
  ];
}

/**
 * 方河：w × h 的圆角矩形石池（与 heightfield 的 sdRoundRect(…, 2) 对齐）。
 * o: { yW 水位, yTop 岸顶（≈ 地坪 + 0.15）, detail }
 */
export function buildFanghe(o) {
  const d = o.detail ?? 1;
  const B = new XB('方河', { detail: d, seed: 61 });
  const hw = o.size[0] / 2, hh = o.size[1] / 2;
  const yW = o.yW ?? 0, yTop = o.yTop ?? 1.35;
  // 岸线（略向水内 0.25 m，盖住地形的陡坎），圆角 2 m
  const P = [];
  const rr = 2, k = 6;
  for (const [cx, cz, a0] of [[hw - rr, -hh + rr, -90], [hw - rr, hh - rr, 0], [-hw + rr, hh - rr, 90], [-hw + rr, -hh + rr, 180]]) {
    for (let i = 0; i <= k; i++) {
      const a = ((a0 + (i / k) * 90) * Math.PI) / 180;
      P.push([cx + Math.cos(a) * (rr - 0.25), cz + Math.sin(a) * (rr - 0.25)]);
    }
  }
  const ring = orient(P);
  // 驳岸：outward = -1 → 剖面的"外"指向池内
  sweep(B.stone, revetProfile(yW, yTop, yW - 1.4), ring, yTop, { closed: true, outward: -1, streak: 0.5 });
  // 岸顶外圈铺装带（1.6 m，盖住压面石与地形的接缝）
  const outer = offsetPoly(ring, 2.4), inner = offsetPoly(ring, 0.85);
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const a = inner[i], b = inner[j], c = outer[j], e = outer[i];
    B.stone.quadP([a[0], yTop - 0.02, a[1]], [e[0], yTop - 0.02, e[1]], [c[0], yTop - 0.02, c[1]], [b[0], yTop - 0.02, b[1]], [0.05, 0, 0, 5.07]);
  }
  skirt(B.stone, outer, yTop - 1.0, yTop - 0.02, [0.2, 0.2, 0.2, 0]);
  // 池底（深色淤泥石面，挡住地形下挖的边坡）
  flatPoly(B.stone, offsetPoly(ring, -0.3), yW - 1.3, [0.9, 0, 0, 0]);
  // 两长边中段各一处下水码头台阶（伸入水中）
  for (const s of [-1, 1]) {
    B.push(); B.translate(0, 0, s * (hh - 0.25)); B.rotateY(s > 0 ? 0 : Math.PI);
    // 局部：台阶正面朝 +Z（池内），从岸顶下到水位
    B.translate(0, 0, -0.9 - 0.2);
    B.push(); B.translate(0, 0, ((yTop - yW + 0.3) / 0.16) * 0.34); stairs(B.stone, 4.0, yW - 0.3, yTop, { rise: 0.16, tread: 0.34, cheeks: true, cheekW: 0.5 }); B.pop();
    B.pop();
  }
  return { B, jets: [], pools: [], bbox: { min: [-hw - 3, yW - 1.5, -hh - 3], max: [hw + 3, yTop + 1.2, hh + 3] } };
}

/**
 * 谐奇趣南湖：圆角矩形浅湖，北岸贴谐奇趣场院（场院前缘本身是驳岸），东南西三面条石驳岸 + 栏杆，
 * 南岸中央出一座观景平台（镜头 6 的机位下方）。o: { hw, z0, z1, yW, yTop, yGround, detail }
 */
export function buildSouthLake(o) {
  const d = o.detail ?? 1;
  const B = new XB('谐奇趣南湖', { detail: d, seed: 63 });
  const { hw, z0, z1, yW, yTop, yGround } = o;
  const rr = 6, k = 6;
  const P = [];
  // 北边是直线（贴场院），南侧两角圆
  P.push([-hw, z0], [hw, z0]);
  for (const [cx, cz, a0] of [[hw - rr, z1 - rr, 0], [-hw + rr, z1 - rr, 90]]) {
    for (let i = 0; i <= k; i++) { const a = ((a0 + (i / k) * 90) * Math.PI) / 180; P.push([cx + Math.cos(a) * rr, cz + Math.sin(a) * rr]); }
  }
  const ring = orient(P);
  sweep(B.stone, revetProfile(yW, yTop, yW - 0.5), ring, yTop, { closed: true, outward: -1, streak: 0.5 });
  // 湖底
  flatPoly(B.stone, offsetPoly(ring, -0.2), yW - 0.45, [0.95, 0, 0, 0]);
  // 台岸：外扩 7 m 的铺装/草地台，裙边落到地形
  const bank = offsetPoly(ring, 7), inner = offsetPoly(ring, 0.88);
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const a = inner[i], b = inner[j], c = bank[j], e = bank[i];
    B.stone.quadP([a[0], yTop - 0.02, a[1]], [e[0], yTop - 0.02, e[1]], [c[0], yTop - 0.02, c[1]], [b[0], yTop - 0.02, b[1]], [0.08, 0, 0, 5.12]);
  }
  skirt(B.stone, bank, yGround - 0.8, yTop - 0.02, [0.25, 0.2, 0.3, 0]);
  // 东、西、南三面栏杆（北面由场院栏杆负责）
  const ro = 1.1;
  for (const sx of [-1, 1]) {
    const seg = [[sx * (hw + ro), z0 + 1.0], [sx * (hw + ro), z1 - rr]];
    for (let i = 1; i <= k; i++) { const a = (i / k) * Math.PI / 2; seg.push([sx * (hw - rr + Math.cos(a) * (rr + ro)), z1 - rr + Math.sin(a) * (rr + ro)]); }
    seg.push([0, z1 + ro]);
    balustrade(B, sx < 0 ? seg : seg.slice().reverse(), yTop, 1.0, { postEvery: 2.6, finial: 'pine', finialEvery: 3, finialH: 0.75, solid: true, detail: d * 0.7 });
  }
  return { B, ring, jets: [], pools: [], bbox: { min: [-hw - 8, yW - 1, z0 - 1], max: [hw + 8, yTop + 2, z1 + 8] } };
}
