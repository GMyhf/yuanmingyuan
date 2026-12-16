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
import { waterSDF, heightAt } from '../world/heightfield.js';
import { buildFanghe, buildSouthLake } from '../xiyang/waterworks.js';
import { buildXieqiqu } from '../xiyang/xieqiqu.js';
import { buildMaze } from '../xiyang/maze.js';
import { buildHaiyantang } from '../xiyang/haiyantang.js';
import { buildDashuifa, buildGuanshuifa, buildYuanyingguan } from '../xiyang/dashuifa.js';
import { buildYangquelong, buildFangwaiguan, buildXianfashan, buildXianfahua } from '../xiyang/minor.js';
import { MARBLE_CLOSE } from '../materials/marble.js';
import { CLOSE_SHOTS } from '../world/shots.js';

function pushSlot(engine, tag, s) { (engine.slots[tag] ||= []).push({ ...s, tag }); }
function inPoly(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
  return c;
}

// r6：大合并网格第 0 级阴影换低模（xiyang/build.js cascade0Proxy）；?xyC0=0 关闭（A/B 用）
let C0_MIN = 3e5;
/** 把一个局部建造结果放进世界：返回 group，并把喷口/水池等转换到世界坐标后登记 */
function place(engine, res, name, pos, heading, stats, opt = {}) {
  const rotY = L.headingToRotY(heading);
  const g = res.B.finalize({ position: pos, rotY, ao: false, c0MinTris: C0_MIN });
  // (r3) 距离 LOD：opt.lo = 同一建筑的低细节版本（detail × 0.3）；相机远于 loDist 时换用
  let root = g;
  if (opt.lo) {
    const lod = new THREE.LOD();
    lod.name = name + ':LOD';
    lod.position.set(pos[0], pos[1], pos[2]);
    g.position.set(0, 0, 0);
    const g2 = opt.lo.B.finalize({ position: [0, 0, 0], rotY, ao: false });
    lod.addLevel(g, 0);
    lod.addLevel(g2, opt.loDist ?? 230);
    // (r4) 第三档（镜头 11 等 600 m 外的鸟瞰）：detail × 0.12，再省一半三角形（perf 请求）
    const lo2 = opt.lo2 || null;
    if (lo2) {
      const g3 = lo2.B.finalize({ position: [0, 0, 0], rotY, ao: false });
      lod.addLevel(g3, opt.loDist2 ?? 600);
      stats.trisLo2 = (stats.trisLo2 || 0) + lo2.B.triangles;
    }
    lod.updateMatrixWorld(true);
    stats.trisLo = (stats.trisLo || 0) + opt.lo.B.triangles;
    root = lod;
  }
  // 另成网格的附件（贴图画面等）：局部矩阵，挂在建筑组下
  for (const e of res.extras || []) {
    const mesh = new THREE.Mesh(e.geometry, e.material);
    mesh.matrixAutoUpdate = false; mesh.matrix.copy(e.matrix);
    mesh.castShadow = false; mesh.receiveShadow = true;
    g.add(mesh);
  }
  root.updateMatrixWorld(true);
  engine.add(root);
  stats.tris += res.B.triangles;
  const m = g.matrixWorld;
  const R = new THREE.Matrix3().setFromMatrix4(m);
  const P = (p) => new THREE.Vector3(...p).applyMatrix4(m).toArray().map((v) => +v.toFixed(3));
  const D = (d) => new THREE.Vector3(...d).applyMatrix3(R).normalize().toArray().map((v) => +v.toFixed(4));
  const H = (f) => ((((f ?? 0) + heading - 180) % 360) + 360) % 360; // 局部罗盘角 → 世界罗盘角
  // jet：tier 型带 rim（盘沿半径，m）与 lip（盘沿顶面世界高度）；其余型号 rim 缺省
  for (const j of res.jets || []) {
    const s = { ...j, pos: P(j.pos), dir: D(j.dir) };
    if (j.lip != null) s.lip = +(j.lip + pos[1]).toFixed(3);
    // (r4) 落点 hit 也是局部坐标：一并变换到世界（海晏堂跌水栏的逐级落水，fountains 请求）
    if (j.hit) s.hit = P(j.hit);
    pushSlot(engine, 'jet', s);
  }
  // pool：level = 静水面世界高度（= 池壁压顶顶面 rimY − 0.16）；rimY = 压顶顶面世界高度
  for (const p of res.pools || []) {
    const outline = p.outline.map(([x, z]) => { const w = P([x, 0, z]); return [w[0], w[2]]; });
    const s = { name: p.name, outline, level: +(p.level + pos[1]).toFixed(3) };
    s.rimY = +((p.rimY ?? p.level + 0.16) + pos[1]).toFixed(3); // 所有池子都由 site.poolBasin 砌出：水面 = 压顶 − 0.16
    pushSlot(engine, 'pool', s);
    // (r4) 池面登记占地（2 m 格点上的圆，tag 'pool'）：flora 的盆树、植被、叠石不再落进喷泉池
    if (engine.footprints?.addCircle) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of outline) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      for (let x = x0 + 1; x < x1; x += 2) for (let z = z0 + 1; z < z1; z += 2) if (inPoly(outline, x, z)) engine.footprints.addCircle(x, z, 1.45, 'pool');
    }
  }
  for (const z of res.zodiac || []) pushSlot(engine, 'zodiac', { ...z, pos: P(z.pos), facing: H(z.facing) });
  for (const a of res.deer || []) pushSlot(engine, 'deer', { ...a, pos: P(a.pos), facing: H(a.facing) });
  // 孤植树挂点（vegetation 按 pos/species/size 种植；y = 建筑地坪）
  for (const t of res.trees || []) pushSlot(engine, 'specimen_tree', { ...t, pos: P(t.pos) });
  for (const a of res.hound || []) pushSlot(engine, 'hound', { ...a, pos: P(a.pos), facing: H(a.facing) });
  // (r4) 叠石挂点（rockery 读取：kind 'yellow' 黄石堆 / 'lump' 湖岸点石 / 'group' 太湖石组）
  for (const r of res.rocks || []) pushSlot(engine, 'rock', { ...r, pos: P(r.pos) });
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

/**
 * r7：近景变体。离某个近景机位（shots.js CLOSE_SHOTS）R 以内的建筑，另建一份"近景版"（同 detail，
 * 构件在机位附近换精模：线脚压顶、雕花花台、修剪树叶簇……），平时隐藏；onShot 切到这些近景镜头时显示近景版、
 * 隐藏原建筑（含其 LOD）。镜头 1–11 只看到原建筑，像素与三角形不变。近景版不登记任何挂点、占地与水池。
 * mk({ cams: [[局部x, 局部z]...], R }) → 建造结果（同 SITES 的返回）。
 */
function placeClose(engine, name, pos, heading, normalG, mk, stats, R = 90) {
  if (engine.params?.get?.('xyClose') === '0') return null;
  const cams = CLOSE_SHOTS.filter((s) => Math.hypot(s.pos[0] - pos[0], s.pos[2] - pos[2]) < R);
  if (!cams.length) return null;
  const rotY = L.headingToRotY(heading), Y = new THREE.Vector3(0, 1, 0);
  const loc = cams.map((s) => { const v = new THREE.Vector3(s.pos[0] - pos[0], 0, s.pos[2] - pos[2]).applyAxisAngle(Y, -rotY); return [v.x, v.z]; });
  const res = mk({ cams: loc, R: 25 });
  const g = res.B.finalize({ position: pos, rotY, ao: false, c0MinTris: C0_MIN });
  for (const e of res.extras || []) {
    const mesh = new THREE.Mesh(e.geometry, e.material);
    mesh.matrixAutoUpdate = false; mesh.matrix.copy(e.matrix);
    mesh.castShadow = false; mesh.receiveShadow = true;
    g.add(mesh);
  }
  g.name = name + ':近景';
  g.visible = false;
  g.updateMatrixWorld(true);
  engine.add(g);
  const root = normalG.parent?.isLOD ? normalG.parent : normalG;
  const ids = new Set(cams.map((s) => s.id));
  engine.onShot((shot) => { const on = !!shot?.close && ids.has(shot.id); g.visible = on; root.visible = !on; });
  stats.trisClose = (stats.trisClose || 0) + res.B.triangles;
  return g;
}

/** 自砌湖面：优先用 water 模块的小水面（受光、细波纹），没有 water 时退回 fountains 的池面槽位 */
async function addLakeWater(engine, shape, level, name) {
  const W = engine.registry.water;
  if (W?.createPoolWater && engine.params?.get?.('lakeWater') !== 'pool') {
    // r3：波纹调小（0.55 → 0.2），低掠视角下多反射天空，不再是一片暗绿的"平地"
    const g = await W.createPoolWater({ shape, level, depth: 1.4, calm: +(engine.params?.get?.('lakeCalm') ?? 0.2), engine, reflect: true }); // r4：water 的小水面平面反射（楼体倒影）
    g.name = name + ':水面';
    // 小水面没有平面反射，天空 IBL 倒影默认按大湖压暗（0.22,0.27,0.16），开阔湖面上读成一片暗绿"平地"：
    // 这片湖单独提亮倒影（只改本湖的 uniform 实例）
    const U = g.userData.uniforms;
    if (U?.uSkyRefl) { const k = (engine.params?.get?.('lakeSky') ?? '0.62,0.7,0.66').split(',').map(Number); U.uSkyRefl.value.set(k[0], k[1], k[2]); }
    engine.add(g);
  } else {
    pushSlot(engine, 'pool', { name, outline: shape, level, rimY: level + 0.3 });
  }
}

/** 低细节版本（远景 LOD）用的细节系数 */
const LO = 0.3;
const LO2 = 0.12; // r4：600 m 外的第三档
const SITES = {
  xieqiqu: (d) => buildXieqiqu({ detail: d }),
  maze: (d, close) => buildMaze({ detail: d, close }),
  haiyantang: (d, close) => buildHaiyantang({ detail: d, close }),
  dashuifa: (d, close) => buildDashuifa({ detail: d, close }),
  guanshuifa: (d) => buildGuanshuifa({ detail: d }),
  yuanyingguan: (d) => buildYuanyingguan({ detail: d }),
  yangquelong: (d) => buildYangquelong({ detail: d }),
  fangwaiguan: (d) => buildFangwaiguan({ detail: d }),
  xianfashan: (d) => buildXianfashan({ detail: d, center: [0, 0], gateW: -62, gateE: 52 }),
  xianfahua: (d) => buildXianfahua({ detail: d }),
};

export async function build(engine) {
  const t0 = performance.now();
  const d = engine.quality.detail ?? 1;
  const stats = { tris: 0 };
  const X = L.XIYANGLOU;
  C0_MIN = engine.params?.get?.('xyC0') === '0' ? Infinity : 3e5;
  // r7：近景镜头（shots.js CLOSE_SHOTS，close: true）打开全部汉白玉/青白石的近景精细档（materials/marble.js），
  // 镜头 1–11 恒为 0：着色器走原分支，像素不变。?xyClose=0 关闭（A/B）
  const closeOff = engine.params?.get?.('xyClose') === '0';
  MARBLE_CLOSE.value = 0;
  engine.onShot?.((shot) => { MARBLE_CLOSE.value = shot?.close && !closeOff ? 1 : 0; });
  // 谐奇趣：局部原点 = 主楼南立面中点（主楼进深 14 m → 中心北移 7 m）。
  // 南面是浅湖（ref6 前景；平面图 1 号一带）：terrain 未挖水体时由本模块砌湖，场院抬高到湖面以上 1 m，
  // 场院前缘的码头台阶正好下到水面。
  {
    const c = X.xieqiqu.center;
    const o = [c[0], c[1] + 7];
    const lake = { hw: 58, z0: 40.2, z1: 86 }; // 局部（相对 o）
    const carved = waterSDF(o[0], o[1] + 60) < -3; // terrain 已有水面则不再砌湖
    let yW = null;
    if (!carved) yW = siteLevel(o[0] - lake.hw - 8, o[1] + lake.z0, o[0] + lake.hw + 8, o[1] + lake.z1 + 8) + 0.5;
    const y = Math.max(siteLevel(o[0] - 44, o[1] - 18, o[0] + 44, o[1] + 40) + 0.12, yW != null ? yW + 1.0 : -Infinity);
    place(engine, SITES.xieqiqu(d), '谐奇趣', [o[0], y, o[1]], X.xieqiqu.heading, stats, { lo: SITES.xieqiqu(d * LO), lo2: SITES.xieqiqu(d * LO2) });
    if (!carved) {
      // r4：弯曲自然岸（东岸石矶 + 岸上大树）；远景档 0.3 细节
      const mk = (dd) => buildSouthLake({ z0: lake.z0, hx: 44, yW, yTop: y, yGround: yW - 0.5, detail: dd });
      const res = mk(d);
      res.trees = res.trees.map((t) => ({ pos: [t.x, heightAt(o[0] + t.x, o[1] + t.z), t.z], species: t.species, size: t.size }));
      // 几何直接写世界高度：组 y = 0
      place(engine, res, '谐奇趣南湖', [o[0], 0, o[1]], 180, stats, { lo: mk(d * LO) });
      const shape = res.ring.map(([x, z]) => [o[0] + x, o[1] + z]);
      await addLakeWater(engine, shape, yW, '谐奇趣南湖');
    }
  }
  // 黄花阵：局部原点 = 迷宫中心
  {
    const c = X.huanghuazhen.center;
    const y = siteLevel(c[0] - 32, c[1] - 47, c[0] + 32, c[1] + 47) + 0.12;
    const gM = place(engine, SITES.maze(d), '黄花阵', [c[0], y, c[1]], X.huanghuazhen.heading, stats, { lo: SITES.maze(d * LO), lo2: SITES.maze(d * LO2) });
    placeClose(engine, '黄花阵', [c[0], y, c[1]], X.huanghuazhen.heading, gM, (cl) => SITES.maze(d, cl), stats);
    // r6 补：南门前留一片 18 × 18 m 的门前空场（植被按冠幅避让）。镜头 7 运镜段首（crane −1.5）机位降低后，
    // 门前约 8 m 处一株散布树的树冠从画面下缘冒出，正好挡住门楼与两座瓶墩
    const zS = c[1] + X.huanghuazhen.size[1] / 2;
    engine.footprints?.addRect?.(c[0], zS + 9, 9, 9, 0, 'xiyanglou');
  }
  // 海晏堂：局部原点 = 西立面中点（主楼进深 18 m → 中心东移 9 m），正面朝西
  {
    const c = X.haiyantang.center;
    const o = [c[0] - 9, c[1]];
    const y = siteLevel(o[0] - 46, o[1] - 34, o[0] + 20, o[1] + 34) + 0.12;
    const gH = place(engine, SITES.haiyantang(d), '海晏堂', [o[0], y, o[1]], X.haiyantang.heading, stats, { lo: SITES.haiyantang(d * LO), lo2: SITES.haiyantang(d * LO2) });
    placeClose(engine, '海晏堂', [o[0], y, o[1]], X.haiyantang.heading, gH, (cl) => SITES.haiyantang(d, cl), stats);
  }
  // 大水法 / 观水法 / 远瀛观：共用大水法场地标高；远瀛观在其北的高台上
  {
    const c = X.dashuifa.center;
    const yD = siteLevel(c[0] - 44, c[1] - 6, c[0] + 44, c[1] + 56) + 0.12;
    const gD = place(engine, SITES.dashuifa(d), '大水法', [c[0], yD, c[1]], X.dashuifa.heading, stats, { lo: SITES.dashuifa(d * LO), lo2: SITES.dashuifa(d * LO2) });
    placeClose(engine, '大水法', [c[0], yD, c[1]], X.dashuifa.heading, gD, (cl) => SITES.dashuifa(d, cl), stats);
    const g = X.guanshuifa.center;
    place(engine, SITES.guanshuifa(d), '观水法', [g[0], yD, g[1]], X.guanshuifa.heading, stats);
    const yy = X.yuanyingguan.center;
    const tS = c[1] - 6 - yy[1]; // 高台南沿落在石龛背后
    const yTop = Math.max(yD + 3.4, siteLevel(yy[0] - 27, yy[1] - 26, yy[0] + 27, yy[1] + tS) + 3.0);
    const yyo = { terraceH: yTop - yD + 0.6, terraceSouth: tS };
    place(engine, buildYuanyingguan({ detail: d, ...yyo }), '远瀛观', [yy[0], yTop, yy[1]], X.yuanyingguan.heading, stats, { lo: buildYuanyingguan({ detail: d * LO, ...yyo }), lo2: buildYuanyingguan({ detail: d * LO2, ...yyo }) });
    (engine.registry.xiyanglou ||= { buildings: {}, pools: [] }).levels = { dashuifa: yD, yuanyingguan: yTop };
  }
  // 黄花阵、谐奇趣周边的林木（ref7 迷宫背后的林丘、两侧树带；ref6 两侧大树）：以挂点交给 vegetation
  {
    const R = engine.rng('xiyanglou-grove');
    const sp = ['pine', 'huai', 'elm', 'pine', 'locust', 'cypress'];
    const add = (x, z, size, species) => {
      if (waterSDF(x, z) < 3) return;
      const y = heightAt(x, z);
      pushSlot(engine, 'specimen_tree', { pos: [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)], species, size });
    };
    const m = X.huanghuazhen.center;
    for (let i = 0; i < 34; i++) { // 北侧林带（迷宫北墙外 8–40 m）
      const x = m[0] + (R.random() - 0.5) * 96, z = m[1] - 52 - R.random() * 34;
      add(x, z, 9 + R.random() * 6, sp[Math.floor(R.random() * sp.length)]);
    }
    for (const sd of [-1, 1]) for (let i = 0; i < 12; i++) { // 东西两侧树带
      const x = m[0] + sd * (38 + R.random() * 12), z = m[1] - 44 + R.random() * 80;
      add(x, z, 8 + R.random() * 5, sp[Math.floor(R.random() * sp.length)]);
    }
    // r3（ref7）：迷宫东西墙外各一片竹丛；北面林带再加一层更高的大树，挡住园外田野
    for (const sd of [-1, 1]) for (let i = 0; i < 9; i++) add(m[0] + sd * (33.5 + R.random() * 3.5), m[1] - 30 + i * 7 + R.random() * 3, 5 + R.random() * 2, 'bamboo');
    for (let i = 0; i < 22; i++) {
      const x = m[0] + (R.random() - 0.5) * 120, z = m[1] - 70 - R.random() * 40;
      add(x, z, 14 + R.random() * 6, ['pine', 'huai', 'elm', 'locust'][Math.floor(R.random() * 4)]);
    }
    const c = X.xieqiqu.center;
    for (const sd of [-1, 1]) for (let i = 0; i < 5; i++) add(c[0] + sd * (52 + R.random() * 10), c[1] + 4 + i * 7 + R.random() * 3, 11 + R.random() * 5, i % 2 ? 'huai' : 'elm');
  }
  // 养雀笼（西向门楼，进深 9 m）
  {
    const c = X.yangquelong.center, o = [c[0] - 4.5, c[1]];
    const y = siteLevel(o[0] - 12, o[1] - 18, o[0] + 8, o[1] + 18) + 0.12;
    place(engine, SITES.yangquelong(d), '养雀笼', [o[0], y, o[1]], X.yangquelong.heading, stats, { lo: SITES.yangquelong(d * LO) });
  }
  // 方外观（南向，进深 10 m）
  {
    const c = X.fangwaiguan.center, o = [c[0], c[1] + 5];
    const y = siteLevel(o[0] - 18, o[1] - 14, o[0] + 18, o[1] + 22) + 0.12;
    place(engine, SITES.fangwaiguan(d), '方外观', [o[0], y, o[1]], X.fangwaiguan.heading, stats, { lo: SITES.fangwaiguan(d * LO) });
  }
  // 线法山（几何直接按地形贴合，组 y = 0）
  {
    const c = X.xianfashan.center;
    place(engine, buildXianfashan({ detail: d, center: c, gateW: -62, gateE: 52 }), '线法山', [c[0], 0, c[1]], 180, stats, { footprint: false });
    engine.footprints?.addCircle?.(c[0], c[1], 5, 'xiyanglou');
    // V13.9：线法山此前只有山顶 r=5 圆占地，散布树落进东西门楼（东门中央拱一株桃、拱间实墙一株灌木、西门一株松），
    // 树干也站在盘山道上。不登记 footprints（会让植被散布随机流整体重排），由 vegetation 模块在 scatter 之后
    // 按位置剔除这些树干：门楼矩形（台基局部 x ±9.4、z ±3.9）与盘山道中线 1.05 m 内（路宽 2.2 m，同 buildXianfashan 螺旋式）
    {
      const rects = [-62, 52].map((gx) => [c[0] + gx, c[1], 4.1, 9.7]);
      const path = [];
      for (let i = 0; i <= 144; i++) { const t = i / 144, a = t * 3.2 * Math.PI * 2 + Math.PI, r = 30 + (4.6 - 30) * t; path.push([c[0] + Math.sin(a) * r, c[1] - Math.cos(a) * r]); }
      (engine.registry.xiyangVegCull ||= {}).xianfashan = { rects, path, pathR: 1.05 };
    }
  }
  // 方河：条石驳岸（水面由 terrain/water 按 fanghe.center/size 挖出）
  {
    const f = X.fanghe;
    const yTop = siteLevel(f.center[0] - f.size[0] / 2 - 3, f.center[1] - f.size[1] / 2 - 3, f.center[0] + f.size[0] / 2 + 3, f.center[1] + f.size[1] / 2 + 3, 4) + 0.1;
    place(engine, buildFanghe({ size: f.size, yW: L.WATER_LEVEL, yTop, detail: d }), '方河', [f.center[0], 0, f.center[1]], 180, stats);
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
  reg.trianglesLo = stats.trisLo || 0;
  reg.trianglesLo2 = stats.trisLo2 || 0;
  reg.trianglesClose = stats.trisClose || 0;
  console.log(`[xiyanglou] built in ${ms} ms, ${(stats.tris / 1e6).toFixed(2)} M tris（近景级；远景 LOD 级 ${((stats.trisLo || 0) / 1e6).toFixed(2)} M，600 m 外 ${((stats.trisLo2 || 0) / 1e6).toFixed(2)} M；近景版 ${((stats.trisClose || 0) / 1e6).toFixed(2)} M，只在镜头 12 起显示）, jets ${(engine.slots.jet || []).length}, pools ${(engine.slots.pool || []).length}, zodiac ${(engine.slots.zodiac || []).length}`);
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
      { pos: [75, 40, -110], target: [0, 6, -45], fov: 45, sun: { azimuth: 150, elevation: 35 } },
      { pos: [-70, 14, -20], target: [0, 8, -25], fov: 45, sun: { azimuth: 225, elevation: 35 } },
      { pos: [27, 5, 27], target: [10, 3, 8], fov: 55, sun: { azimuth: 225, elevation: 30 } },
      { pos: [-6.5, 11.0, 5.5], target: [-6.9, 12.0, 0], fov: 30, sun: { azimuth: 235, elevation: 30 } },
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
    xianfahua: [{ pos: [-10, 3, 0], target: [20, 2.5, 0], fov: 55, sun: { azimuth: 140, elevation: 35 } }, { pos: [6, 2.5, -3], target: [12, 3, -12], fov: 55, sun: { azimuth: 200, elevation: 35 } }],
    xianfashan: [{ pos: [-75, 6, 10], target: [-62, 4, 0], fov: 55, sun: { azimuth: 200, elevation: 35 } }],
    maze: [
      { pos: [0, 45, 95], target: [0, 2, -10], fov: 45, sun: { azimuth: 150, elevation: 40 } },
      { pos: [8, 6, 10], target: [0, 5, -8], fov: 55, sun: { azimuth: 150, elevation: 40 } },
    ],
  };
  return { views: V[part] };
}
