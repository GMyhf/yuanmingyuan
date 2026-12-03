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
 * 谐奇趣南湖（r4 重做）：北岸是谐奇趣场院前缘（直线条石驳岸），东、南、西三面改为弯曲的自然岸——
 * 草坡岸（自水边微微隆起，再缓坡落到地形）+ 沿水线一圈半浸水的叠石，东岸一组高起的石矶（ref6 右侧
 * 临水的石坡与大树），西岸小组叠石。湖面高于地坪（地形未挖湖），岸坡外缘埋入地形。
 * o: { z0 北岸 z, yW 水位, yTop 场院面, yGround 地坪, detail }
 * 返回 ring（水面轮廓，局部）、trees（岸上大树挂点，局部；y 由调用方取地形高）、rocks（rockery 挂点，局部）。
 */
export function buildSouthLake(o) {
  const d = o.detail ?? 1;
  const B = new XB('谐奇趣南湖', { detail: d, seed: 63 });
  const { z0, yW, yTop, yGround } = o;
  const hx = o.hx ?? 44;
  // 自然岸控制点（东北角 → 东岸 → 南岸 → 西岸 → 西北角），Catmull-Rom 加密
  const C = [[hx, z0], [hx - 3, z0 + 5], [hx - 8, z0 + 11], [hx - 12.5, z0 + 18], [hx - 15, z0 + 26], [hx - 14, z0 + 34], [hx - 9, z0 + 42],
    [hx - 9, z0 + 50], [hx - 22, z0 + 55], [0, z0 + 57], [-hx + 20, z0 + 55.5], [-hx + 7, z0 + 49], [-hx + 4.5, z0 + 40], [-hx + 6.5, z0 + 31],
    [-hx + 7.5, z0 + 22], [-hx + 5, z0 + 13], [-hx + 2, z0 + 5.5], [-hx, z0]];
  const S = [];
  const sub = Math.max(3, Math.round(6 * Math.min(1, d + 0.2)));
  for (let i = 0; i < C.length - 1; i++) {
    const p0 = C[Math.max(0, i - 1)], p1 = C[i], p2 = C[i + 1], p3 = C[Math.min(C.length - 1, i + 2)];
    for (let k = 0; k < sub; k++) {
      const t = k / sub, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, e) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3);
      S.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  S.push(C[C.length - 1]);
  // 水面轮廓：自然岸 + 北岸直线（S 末点 = 西北角，首点 = 东北角，闭合即北岸）
  const ring = orient(S.slice());
  // 北岸：条石驳岸（只在场院前缘那一段）
  sweep(B.stone, revetProfile(yW, yTop, yW - 0.5), [[-hx, z0], [hx, z0]], yTop, { closed: false, outward: -1, streak: 0.5 });
  // 湖底
  flatPoly(B.stone, offsetPoly(ring, -0.2), yW - 0.45, [0.95, 0, 0, 0]);
  // 自然岸：逐段的外法线（远离水面）
  const n = S.length;
  const nrm = S.map((p, i) => {
    const a = S[Math.max(0, i - 1)], b = S[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    return [dz, -dx];
  });
  // 法线朝向校正：应指向远离湖心
  {
    const m = S[Math.floor(n / 2)], nm = nrm[Math.floor(n / 2)];
    if (nm[0] * (m[0] - 0) + nm[1] * (m[1] - (z0 + 25)) < 0) for (const v of nrm) { v[0] = -v[0]; v[1] = -v[1]; }
  }
  // 岸坡剖面：[外移 m, 高度]——水下坡脚 → 水线 → 岸肩 → 埋入地形
  const prof = [[-1.2, yW - 0.45], [0.15, yW + 0.03], [1.6, yW + 0.4], [4.0, yW + 0.3], [9.5, yGround - 0.25]];
  const lawn = B.m('lawn'), st = B.stone;
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < prof.length - 1; k++) {
      const [o0, y0] = prof[k], [o1, y1] = prof[k + 1];
      const P = (j, off, y) => [S[j][0] + nrm[j][0] * off, y, S[j][1] + nrm[j][1] * off];
      // 水下坡与岸坡同用草坪材质（水下部分由水体吸收染色）；r4 原来水下段用石材，水线处露出一道白边
      const mb = lawn;
      const aux = [0, 0, 0, 0];
      // 朝上的面：(i,k) → (i+1,k) → (i+1,k+1) → (i,k+1)，两种绕序各一（岸线走向不定，双面最稳）
      const q = [P(i, o0, y0), P(i + 1, o0, y0), P(i + 1, o1, y1), P(i, o1, y1)];
      mb.quadP(q[0], q[1], q[2], q[3], aux);
      mb.quadP(q[3], q[2], q[1], q[0], aux);
    }
  }
  // 叠石：以 rockery 挂点交给叠石库（黄石/太湖石，材质与全园一致）。东岸一组高起的黄石石矶（ref6 右侧
  // 临水的石坡），沿东西两岸水线每 ~5 m 一组湖石点石，西岸一组黄石
  const R = (k) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const at = (side, dz) => { let best = 0, bd = 1e9; for (let j = 0; j < n; j++) if (Math.sign(S[j][0]) === side) { const dd = Math.abs(S[j][1] - (z0 + dz)); if (dd < bd) { bd = dd; best = j; } } return best; };
  const rocks = [];
  const yBank = yW + 0.4;
  const rockAt = (j, off, size, kind) => { const [x, z] = S[j], [nx, nz] = nrm[j]; rocks.push({ pos: [x + nx * off, off < 0.8 ? yW + 0.05 : yBank, z + nz * off], size, kind }); };
  for (const [dz, off, sz] of [[10, 3.2, 2.6], [17, 4.0, 3.8], [24, 3.6, 4.4], [31, 4.2, 3.4], [38, 3.5, 2.4]]) rockAt(at(1, dz), off, sz, 'yellow');
  for (const [dz, off, sz] of [[20, 3.0, 2.4], [30, 3.5, 2.0]]) rockAt(at(-1, dz), off, sz, 'yellow');
  for (const side of [-1, 1]) for (let dz = 4; dz <= 50; dz += 4.5 + R(dz * side) * 2) rockAt(at(side, dz), 0.6, 1.0 + R(dz + side * 7) * 0.5, 'lump');
  // 岸上大树挂点（局部 x,z；ref6 右侧近景的大树、左侧的树丛）
  const tree = (j, off, species, size) => { const [x, z] = S[j], [nx, nz] = nrm[j]; return { x: x + nx * off, z: z + nz * off, species, size }; };
  const trees = [
    tree(at(1, 24), 4.5, 'elm', 23), tree(at(1, 33), 9, 'pine', 17), tree(at(1, 12), 8, 'huai', 19), tree(at(1, 44), 7, 'huai', 16),
    tree(at(-1, 30), 4.5, 'huai', 18), tree(at(-1, 40), 8, 'pine', 15), tree(at(-1, 14), 9, 'elm', 16),
  ];
  let mnx = Infinity, mxx = -Infinity, mxz = -Infinity;
  for (const [x, z] of S) { mnx = Math.min(mnx, x); mxx = Math.max(mxx, x); mxz = Math.max(mxz, z); }
  return { B, ring, trees, rocks, jets: [], pools: [], bbox: { min: [mnx - 10, yW - 1, z0 - 1], max: [mxx + 10, yTop + 3, mxz + 10] } };
}
