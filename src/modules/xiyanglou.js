// XIYANGLOU：西洋楼全部建筑与园林（谐奇趣、黄花阵、养雀笼、方外观、海晏堂、远瀛观、大水法、观水法、
// 线法山、方河、线法画墙），以及修剪造型树。构件库在 src/xiyang/。
// 对外接口（供 fountains 等模块读取）：
//   engine.slots.zodiac  { pos 基座顶面中心, facing 度, size, index 0..11（子鼠…亥猪）, tag:'zodiac' }
//   engine.slots.jet     { pos, dir, height, kind:'vertical'|'arc'|'spray'|'tier', pool, tag:'jet' }
//   engine.slots.deer / engine.slots.hound  { pos, facing, size, tag }
//   engine.slots.pool    { name, outline:[[x,z]...], level, tag:'pool' }
//   engine.registry.xiyanglou = { buildings: { 名称: { min:[x,y,z], max:[x,y,z], center, heading } }, pools, ms, triangles }
import * as THREE from 'three';
import * as L from '../world/layout.js';
import { siteLevel } from '../xiyang/site.js';
import { buildXieqiqu } from '../xiyang/xieqiqu.js';
import { buildMaze } from '../xiyang/maze.js';
import { buildHaiyantang } from '../xiyang/haiyantang.js';
import { buildDashuifa, buildGuanshuifa, buildYuanyingguan } from '../xiyang/dashuifa.js';
import { buildYangquelong, buildFangwaiguan, buildXianfashan, buildXianfahua } from '../xiyang/minor.js';

function pushSlot(engine, tag, s) { (engine.slots[tag] ||= []).push({ ...s, tag }); }

/** 把一个局部建造结果放进世界：返回 group，并把喷口/水池等转换到世界坐标后登记 */
function place(engine, res, name, pos, heading, stats, opt = {}) {
  const rotY = L.headingToRotY(heading);
  const g = res.B.finalize({ position: pos, rotY, ao: false });
  engine.add(g);
  stats.tris += res.B.triangles;
  const m = g.matrixWorld;
  const R = new THREE.Matrix3().setFromMatrix4(m);
  const P = (p) => new THREE.Vector3(...p).applyMatrix4(m).toArray().map((v) => +v.toFixed(3));
  const D = (d) => new THREE.Vector3(...d).applyMatrix3(R).normalize().toArray().map((v) => +v.toFixed(4));
  const H = (f) => ((((f ?? 0) + heading - 180) % 360) + 360) % 360; // 局部罗盘角 → 世界罗盘角
  for (const j of res.jets || []) pushSlot(engine, 'jet', { ...j, pos: P(j.pos), dir: D(j.dir) });
  for (const p of res.pools || []) {
    const outline = p.outline.map(([x, z]) => { const w = P([x, 0, z]); return [w[0], w[2]]; });
    pushSlot(engine, 'pool', { name: p.name, outline, level: +(p.level + pos[1]).toFixed(3) });
  }
  for (const z of res.zodiac || []) pushSlot(engine, 'zodiac', { ...z, pos: P(z.pos), facing: H(z.facing) });
  for (const a of res.deer || []) pushSlot(engine, 'deer', { ...a, pos: P(a.pos), facing: H(a.facing) });
  for (const a of res.hound || []) pushSlot(engine, 'hound', { ...a, pos: P(a.pos), facing: H(a.facing) });
  // 世界包围盒
  const bb = new THREE.Box3();
  const { min, max } = res.bbox;
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) bb.expandByPoint(new THREE.Vector3(...P([x, y, z])));
  const reg = (engine.registry.xiyanglou ||= { buildings: {}, pools: [] });
  reg.buildings[name] = { min: bb.min.toArray().map((v) => +v.toFixed(2)), max: bb.max.toArray().map((v) => +v.toFixed(2)), center: [pos[0], pos[2]], heading };
  // 占地（供植被/叠石避让）
  if (opt.footprint !== false && engine.footprints?.addRect) {
    const c = bb.getCenter(new THREE.Vector3()), s = bb.getSize(new THREE.Vector3());
    engine.footprints.addRect(c.x, c.z, s.x / 2, s.z / 2, 0, 'xiyanglou');
  }
  return g;
}

const SITES = {
  xieqiqu: (d) => buildXieqiqu({ detail: d }),
  maze: (d) => buildMaze({ detail: d }),
  haiyantang: (d) => buildHaiyantang({ detail: d }),
  dashuifa: (d) => buildDashuifa({ detail: d }),
  guanshuifa: (d) => buildGuanshuifa({ detail: d }),
  yuanyingguan: (d) => buildYuanyingguan({ detail: d }),
  yangquelong: (d) => buildYangquelong({ detail: d }),
  fangwaiguan: (d) => buildFangwaiguan({ detail: d }),
  xianfashan: (d) => buildXianfashan({ detail: d, center: [0, 0] }),
  xianfahua: (d) => buildXianfahua({ detail: d }),
};

export async function build(engine) {
  const t0 = performance.now();
  const d = engine.quality.detail ?? 1;
  const stats = { tris: 0 };
  const X = L.XIYANGLOU;
  // 谐奇趣：局部原点 = 主楼南立面中点（主楼进深 14 m → 中心北移 7 m）
  {
    const c = X.xieqiqu.center;
    const o = [c[0], c[1] + 7];
    const y = siteLevel(o[0] - 44, o[1] - 18, o[0] + 44, o[1] + 40) + 0.12;
    place(engine, SITES.xieqiqu(d), '谐奇趣', [o[0], y, o[1]], X.xieqiqu.heading, stats);
  }
  // 黄花阵：局部原点 = 迷宫中心
  {
    const c = X.huanghuazhen.center;
    const y = siteLevel(c[0] - 32, c[1] - 47, c[0] + 32, c[1] + 47) + 0.12;
    place(engine, SITES.maze(d), '黄花阵', [c[0], y, c[1]], X.huanghuazhen.heading, stats);
  }
  // 海晏堂：局部原点 = 西立面中点（主楼进深 18 m → 中心东移 9 m），正面朝西
  {
    const c = X.haiyantang.center;
    const o = [c[0] - 9, c[1]];
    const y = siteLevel(o[0] - 46, o[1] - 34, o[0] + 20, o[1] + 34) + 0.12;
    place(engine, SITES.haiyantang(d), '海晏堂', [o[0], y, o[1]], X.haiyantang.heading, stats);
  }
  // 大水法 / 观水法 / 远瀛观：共用大水法场地标高；远瀛观在其北的高台上
  {
    const c = X.dashuifa.center;
    const yD = siteLevel(c[0] - 44, c[1] - 6, c[0] + 44, c[1] + 56) + 0.12;
    place(engine, SITES.dashuifa(d), '大水法', [c[0], yD, c[1]], X.dashuifa.heading, stats);
    const g = X.guanshuifa.center;
    place(engine, SITES.guanshuifa(d), '观水法', [g[0], yD, g[1]], X.guanshuifa.heading, stats);
    const yy = X.yuanyingguan.center;
    const tS = c[1] - 6 - yy[1]; // 高台南沿落在石龛背后
    const yTop = Math.max(yD + 3.4, siteLevel(yy[0] - 27, yy[1] - 26, yy[0] + 27, yy[1] + tS) + 3.0);
    place(engine, buildYuanyingguan({ detail: d, terraceH: yTop - yD + 0.6, terraceSouth: tS }), '远瀛观', [yy[0], yTop, yy[1]], X.yuanyingguan.heading, stats);
  }
  // 养雀笼（西向门楼，进深 9 m）
  {
    const c = X.yangquelong.center, o = [c[0] - 4.5, c[1]];
    const y = siteLevel(o[0] - 12, o[1] - 18, o[0] + 8, o[1] + 18) + 0.12;
    place(engine, SITES.yangquelong(d), '养雀笼', [o[0], y, o[1]], X.yangquelong.heading, stats);
  }
  // 方外观（南向，进深 10 m）
  {
    const c = X.fangwaiguan.center, o = [c[0], c[1] + 5];
    const y = siteLevel(o[0] - 18, o[1] - 14, o[0] + 18, o[1] + 22) + 0.12;
    place(engine, SITES.fangwaiguan(d), '方外观', [o[0], y, o[1]], X.fangwaiguan.heading, stats);
  }
  // 线法山（几何直接按地形贴合，组 y = 0）
  {
    const c = X.xianfashan.center;
    place(engine, buildXianfashan({ detail: d, center: c }), '线法山', [c[0], 0, c[1]], 180, stats, { footprint: false });
    engine.footprints?.addCircle?.(c[0], c[1], 5, 'xiyanglou');
  }
  // 线法画（方河东端）
  {
    const c = X.xianfahua.center, o = [c[0] - 8, c[1]];
    const y = siteLevel(o[0], o[1] - 26, o[0] + 28, o[1] + 26) + 0.12;
    place(engine, SITES.xianfahua(d), '线法画', [o[0], y, o[1]], 180, stats);
  }
  const ms = Math.round(performance.now() - t0);
  const reg = (engine.registry.xiyanglou ||= { buildings: {}, pools: [] });
  reg.ms = ms; reg.triangles = stats.tris;
  reg.pools = engine.slots.pool || [];
  console.log(`[xiyanglou] built in ${ms} ms, ${(stats.tris / 1e6).toFixed(2)} M tris, jets ${(engine.slots.jet || []).length}, pools ${(engine.slots.pool || []).length}, zodiac ${(engine.slots.zodiac || []).length}`);
}

// ------------------------------------------------------------------ 单模块测试
// ?test=xiyanglou&params=part=xieqiqu
export async function test(engine) {
  const part = engine.params.get('part') || 'xieqiqu';
  const d = engine.quality.detail ?? 1;
  const t0 = performance.now();
  const res = SITES[part](d);
  const stats = { tris: 0 };
  place(engine, res, part, [0, 0.12, 0], 180, stats);
  console.log(`[xiyanglou:test] ${part} ${Math.round(performance.now() - t0)} ms, ${(stats.tris / 1e6).toFixed(2)} M tris`);
  const V = {
    xieqiqu: [
      { pos: [0, 6, 120], target: [0, 9, 0], fov: 40, sun: { azimuth: 150, elevation: 35 } },
      { pos: [-30, 10, 45], target: [0, 9, 0], fov: 45, sun: { azimuth: 150, elevation: 35 } },
      { pos: [18, 9, 30], target: [30, 9, 25], fov: 50, sun: { azimuth: 150, elevation: 35 } },
    ],
    haiyantang: [
      { pos: [0, 6, 120], target: [0, 9, 0], fov: 38, sun: { azimuth: 225, elevation: 30 } },
      { pos: [-14, 4, 34], target: [0, 4, 6], fov: 50, sun: { azimuth: 225, elevation: 30 } },
    ],
    dashuifa: [
      { pos: [0, 5, 75], target: [0, 9, -10], fov: 40, sun: { azimuth: 140, elevation: 35 } },
      { pos: [-12, 3, 24], target: [0, 5, 4], fov: 55, sun: { azimuth: 140, elevation: 35 } },
    ],
    guanshuifa: [
      { pos: [0, 4, 22], target: [0, 3, -4], fov: 45, sun: { azimuth: 20, elevation: 35 } },
    ],
    yuanyingguan: [
      { pos: [0, 6, 60], target: [0, 8, -8], fov: 40, sun: { azimuth: 140, elevation: 35 } },
      { pos: [-6, 2.5, 9], target: [-2.6, 5, 1], fov: 55, sun: { azimuth: 140, elevation: 35 } },
    ],
    yangquelong: [{ pos: [10, 5, 30], target: [0, 5, -3], fov: 50, sun: { azimuth: 140, elevation: 35 } }],
    fangwaiguan: [{ pos: [14, 6, 30], target: [0, 5, 0], fov: 50, sun: { azimuth: 140, elevation: 35 } }],
    xianfahua: [{ pos: [-10, 3, 0], target: [20, 2.5, 0], fov: 55, sun: { azimuth: 140, elevation: 35 } }],
    maze: [
      { pos: [0, 45, 95], target: [0, 2, -10], fov: 45, sun: { azimuth: 150, elevation: 40 } },
      { pos: [8, 6, 10], target: [0, 5, -8], fov: 55, sun: { azimuth: 150, elevation: 40 } },
    ],
  };
  return { views: V[part] };
}
