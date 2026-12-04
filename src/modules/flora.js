// 近景花草（flora）：真实几何的小植物，补 terrain 着色与 vegetation 树木之间的那一层。
//   墙根 / 台基根杂草与苔藓、甬路与铺地缝草、草地上的野花丛与车前莲座、树下铺地的落叶；
//   planter 挂点：牡丹台（peony）、菜畦（vegetable_bed）；
//   盆栽：arch-cn 殿堂台角（urn 挂点 tag 'hall'）、九州各殿踏跺两侧、西洋楼楼前的方桶柑橘球。
// 全部实例化（props/lod.js 的 InstSet），每次 applyShot 按投影像素选 LOD；构建后写 engine.registry.flora。
// 贴地：flora/surface.js 俯视渲染各模块已建好的顶面（铺地、台基、地形），按 96 m 瓦片懒加载。
import * as THREE from 'three';
import { InstSet } from '../props/lod.js';
import { Parts, M } from '../props/geo.js';
import { C } from '../props/mats.js';
import { leafMaterial, swayDepthMaterial, FLORA_U } from '../flora/foliage.js';
import { TiledSurface } from '../flora/surface.js';
import * as PL from '../flora/plants.js';
import { heightAt, waterSDF } from '../world/heightfield.js';
import { headingToRotY } from '../world/layout.js';
import { SHOTS } from '../world/shots.js';
import { RNG } from '../core/rng.js';

const D2R = Math.PI / 180;
let MATS = null;

function floraMats() {
  if (MATS) return MATS;
  MATS = {
    herb: leafMaterial({ name: 'flora-herb', kind: 'grass', midrib: 0.4, top: [1, 1, 1], under: [0.9, 0.92, 0.85], trans: [0.42, 0.4, 0.12], roughTop: 0.72, roughUnder: 0.85, specTop: 0.14, specUnder: 0.08 }), // r5：细叶片侧视时掠射 Fresnel 反射蓝天，暗处读成蓝紫点 → 压低镜面
    moss: leafMaterial({ name: 'flora-moss', kind: 'moss', midrib: 0, top: [1, 1, 1], under: [1, 1, 1], trans: [0.1, 0.12, 0.02], roughTop: 0.95, roughUnder: 0.95, specTop: 0.2, specUnder: 0.2 }),
    depth: swayDepthMaterial(),
  };
  for (const m of [MATS.herb, MATS.moss]) m.userData.isFoliage = true;
  return MATS;
}

/** 植物库：每个物种若干变体，每个变体 [近景几何, 中景几何] */
function library(q) {
  const det = q.detail;
  const R = (s) => new RNG('flora-lib-' + s);
  const L = {};
  L.grass = [0, 1, 2, 3].map((i) => [
    PL.grassTuft(R('g' + i), { blades: Math.round((26 + i * 8) * (0.6 + 0.4 * det)), height: 0.16 + i * 0.07, radius: 0.04 + i * 0.015, dry: [0.06, 0.1, 0.18, 0.12][i], detail: det }),
    PL.grassTuft(R('g' + i), { blades: 10 + i * 2, height: 0.18 + i * 0.07, radius: 0.05 + i * 0.015, dry: 0.1, detail: 0.3 }),
  ]);
  L.foxtail = [0, 1].map((i) => [PL.foxtail(R('fx' + i), { stems: 4 + i * 3, height: 0.38 + i * 0.12, detail: det }), PL.grassTuft(R('fxm' + i), { blades: 12, height: 0.35, radius: 0.05, detail: 0.3 })]);
  L.rosette = [false, true].map((d, i) => [PL.rosette(R('ro' + i), { leaves: 8 + i * 3, r: 0.1 + i * 0.03, dandelion: d }), null]);
  L.flower = ['violet', 'yellow', 'white'].map((k, i) => [PL.wildflowers(R('wf' + i), { kind: k, stems: 7 + i * 2, height: 0.1 + i * 0.05, detail: det }), null]);
  L.moss = [0, 1, 2].map((i) => [PL.mossCushion(R('m' + i), { r: 0.12 + i * 0.08, h: 0.025 + i * 0.01 }), null]);
  L.litter = [0, 1].map((i) => [PL.leafLitter(R('lt' + i), { n: 10 + i * 8, r: 0.35 + i * 0.25 }), null]);
  const PC = ['pink', 'red', 'white', 'purple', 'rose'];
  // 第 6 轮：牡丹加第三级远景粗级（detail 0.1，约为中级的 1/8），镜头 1 远处的几处牡丹台不再按中级画
  L.peony = PC.map((c, i) => [PL.peony(R('pe' + i), { color: c, h: 0.85, r: 0.5, flowers: 8 + (i % 3) * 2, detail: det }), PL.peony(R('pe' + i), { color: c, h: 0.85, r: 0.5, flowers: 6, detail: 0.3 }), PL.peony(R('pe' + i), { color: c, h: 0.85, r: 0.5, flowers: 5, detail: 0.1 })]);
  L.shaoyao = ['pink', 'rose', 'white'].map((c, i) => [PL.peony(R('sy' + i), { color: c, herb: true, h: 0.75, r: 0.4, flowers: 10, detail: det }), null]);
  L.cabbage = [0, 1].map((i) => [PL.cabbage(R('cb' + i), { r: 0.15 + i * 0.03 }), null]);
  L.scallion = [[PL.scallions(R('sc'), { len: 1.0, n: 12 }), null]];
  L.pomegranate = [0, 1].map((i) => [PL.pomegranate(R('pg' + i), { h: 1.0 + i * 0.25, r: 0.42 + i * 0.08, flowers: 14 + i * 6, detail: det }), PL.pomegranate(R('pg' + i), { h: 1.0 + i * 0.25, r: 0.42 + i * 0.08, flowers: 10, detail: 0.25 })]);
  L.citrus = [[PL.citrus(R('ct'), { h: 1.7, r: 0.55, detail: det }), PL.citrus(R('ct'), { h: 1.7, r: 0.55, fruits: 14, detail: 0.2 })]];
  return L;
}

/** 花盆（props 彩绘材质）：'jar' 青花缸盆、'celadon' 豆青釉、'tub' 西洋楼方木桶（朱漆金箍） */
function potGeo(kind, lod = 0) {
  const P = new Parts();
  const B = P.get('paint');
  const seg = lod === 0 ? 28 : 12;
  if (kind === 'tub') {
    B.set({ col: [0.32, 0.06, 0.035], z: 0.45, w: 0 });
    B.boxB(0.62, 0.55, 0.62, 0, 0.08);
    B.set({ col: C.gold, z: 0.35, w: 1 });
    for (const y of [0.14, 0.56]) B.boxB(0.64, 0.035, 0.64, 0, y);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { B.boxB(0.07, 0.66, 0.07, x * 0.31, 0.0, z * 0.31); B.sphere(0.045, M(x * 0.31, 0.7, z * 0.31)); }
    B.set({ col: [0.06, 0.045, 0.03], z: 0.95, w: 0, ao: 0.6 });
    B.boxB(0.56, 0.01, 0.56, 0, 0.6);
    return { parts: P.build(), top: 0.61 };
  }
  const glaze = kind === 'celadon' ? [0.36, 0.46, 0.36] : [0.62, 0.62, 0.6];
  B.set({ col: glaze, z: 0.12, w: 0 });
  const prof = [[0.001, 0], [0.2, 0], [0.24, 0.03], [0.3, 0.2], [0.33, 0.36], [0.34, 0.42], [0.37, 0.44], [0.37, 0.47], [0.33, 0.47], [0.31, 0.43]];
  if (kind === 'jar') {
    // 青花：白釉身 + 三道钴蓝带
    B.lathe(prof, seg, null, { colFn: (x, y) => (Math.abs(y - 0.3) < 0.07 || (y > 0.4 && y < 0.445) || (y > 0.05 && y < 0.08) ? [0.04, 0.08, 0.32] : glaze) });
  } else B.lathe(prof, seg);
  B.set({ col: [0.05, 0.035, 0.025], z: 0.95, ao: 0.6 });
  B.cyl(0.31, 0.31, 0.005, seg, M(0, 0.42, 0));
  // 盆托（矮木座）
  B.set({ col: [0.12, 0.05, 0.03], z: 0.5, ao: 1 });
  B.cyl(0.22, 0.24, 0.05, Math.min(seg, 16), M(0, -0.05, 0));
  return { parts: P.build().map((p) => { p.geo.translate(0, 0.05, 0); return p; }), top: 0.47 };
}

/**
 * 第 7 轮：西洋楼方木桶的近景精模（镜头 18 右侧约 10 m）。同尺寸：0.62 m 见方、顶面 0.61 m。
 * 四角方柱倒棱、柱头车旋宝珠；每面框档（上下抹头、左右边梃凸起）+ 退进的心板；上下两道贴金箍带带铆钉；
 * 顶沿线脚压口；四角矮足。朱漆按 props 彩绘材质（凹处积垢、凸棱磨亮）。
 */
function tubClose() {
  const P = new Parts();
  const B = P.get('paint');
  const red = [0.3, 0.055, 0.032], gold = C.gold;
  // 心板（退进）
  B.set({ col: red.map((c) => c * 0.92), z: 0.5, w: 0, cav: 0.15, edge: 0, ao: 0.9 });
  B.boxB(0.6, 0.5, 0.6, 0, 0.1);
  // 框档：每面上下抹头、左右边梃
  B.set({ col: red, z: 0.42, cav: 0, edge: 0.5, ao: 1 });
  for (let f = 0; f < 4; f++) {
    const ry = (f * Math.PI) / 2;
    const fm = (x, y, z, w, h, d) => B.box(w, h, d, M(Math.sin(ry) * z + Math.cos(ry) * x, y, Math.cos(ry) * z - Math.sin(ry) * x, ry));
    fm(0, 0.13, 0.305, 0.52, 0.06, 0.02);  // 下抹头
    fm(0, 0.57, 0.305, 0.52, 0.06, 0.02);  // 上抹头
    for (const sx of [-1, 1]) fm(sx * 0.225, 0.35, 0.305, 0.05, 0.4, 0.02); // 边梃
    // 心板中的菱形贴金线
    B.set({ col: gold, z: 0.35, w: 1, edge: 0.6 });
    for (const [a, b] of [[[0, 0.48], [0.13, 0.35]], [[0.13, 0.35], [0, 0.22]], [[0, 0.22], [-0.13, 0.35]], [[-0.13, 0.35], [0, 0.48]]]) {
      const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      B.box(len, 0.012, 0.006, M(Math.sin(ry) * 0.301 + Math.cos(ry) * cx, cy, Math.cos(ry) * 0.301 - Math.sin(ry) * cx, ry, 1, 0, ang));
    }
    B.set({ col: red, z: 0.42, w: 0, edge: 0.5 });
  }
  // 贴金箍带 + 铆钉
  for (const y of [0.15, 0.55]) {
    B.set({ col: gold, z: 0.35, w: 1, edge: 0.6, cav: 0.1 });
    B.boxB(0.66, 0.03, 0.66, 0, y - 0.015);
    for (let f = 0; f < 4; f++) for (const t of [-0.2, -0.07, 0.07, 0.2]) {
      const ry = (f * Math.PI) / 2;
      B.sphere(1, M(Math.sin(ry) * 0.331 + Math.cos(ry) * t, y, Math.cos(ry) * 0.331 - Math.sin(ry) * t, ry, [0.008, 0.008, 0.005]), { ws: 8, hs: 6 });
    }
  }
  // 四角方柱（八棱倒角）+ 车旋宝珠柱头 + 矮足
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    B.set({ col: red, z: 0.4, w: 0, edge: 0.7, cav: 0 });
    B.prism(8, 0.046, 0.046, 0.62, M(x * 0.31, 0.04, z * 0.31), { rot: Math.PI / 8 });
    B.set({ col: gold, z: 0.32, w: 1, edge: 0.7 });
    B.lathe([[0.001, 0.66], [0.04, 0.66], [0.042, 0.675], [0.03, 0.685], [0.026, 0.695], [0.045, 0.725], [0.047, 0.745], [0.038, 0.77], [0.018, 0.785], [0.012, 0.8], [0.001, 0.805]], 24, M(x * 0.31, 0, z * 0.31));
    B.set({ col: red.map((c) => c * 0.7), z: 0.6, w: 0, edge: 0.3, cav: 0.2 });
    B.prism(8, 0.03, 0.04, 0.04, M(x * 0.31, 0, z * 0.31), { rot: Math.PI / 8 });
  }
  // 顶沿压口线脚
  B.set({ col: red, z: 0.4, w: 0, edge: 0.6, cav: 0 });
  for (let f = 0; f < 4; f++) { const ry = (f * Math.PI) / 2; B.box(0.6, 0.025, 0.04, M(Math.sin(ry) * 0.3, 0.615, Math.cos(ry) * 0.3, ry)); }
  // 盆土：深褐，带细碎起伏
  B.set({ col: [0.05, 0.036, 0.024], z: 0.95, w: 0, ao: 0.55, edge: 0, cav: 0.3 });
  B.boxB(0.56, 0.012, 0.56, 0, 0.595);
  for (let i = 0; i < 18; i++) {
    const a = i * 2.39996, r = 0.05 + 0.2 * Math.sqrt((i + 0.5) / 18);
    B.sphere(1, M(Math.cos(a) * r, 0.607, Math.sin(a) * r, a, [0.025, 0.006, 0.018]), { ws: 6, hs: 4 });
  }
  return P.build();
}

// 地被物种（铺地缝草、墙根杂草、草地野花、落叶）：投影像素下限
const GROUND_KINDS = new Set(['grass', 'foxtail', 'rosette', 'flower', 'moss', 'litter']);
const GROUND_CULL_PX = 12; // 约 0.3 m 的草丛在 4K 下 120 m 外只剩几像素的暗点（俯视镜头 1–5 全部在此之外）
// 第 6 轮：细叶草（杂草、狗尾草）的包围盒有十几像素时，单根叶片仍远不足一像素，背光处读成成簇的黑点
// （镜头 1 金水河南岸栏杆脚下，距机位约 85 m）。细叶类提高到 20 px：4K 下 0.3 m 草丛只在约 50 m 内出现。
const THIN_CULL_PX = 20;
const THIN_KINDS = new Set(['grass', 'foxtail']);

/** 一组 InstSet 的小工厂（按物种变体） */
class Sets {
  constructor(lib, M) { this.lib = lib; this.M = M; this.sets = new Map(); }
  get(kind, v, pxNear = 14, pxMid = 2.5, mat = null, pxFar = 0) {
    const key = kind + v;
    let s = this.sets.get(key);
    if (!s) {
      const [near, mid, far] = this.lib[kind][v];
      const mm = mat || (kind === 'moss' ? this.M.moss : this.M.herb);
      const lv = [{ parts: [{ geo: near, mat: mm, depth: this.M.depth }], px: mid ? pxNear : pxMid }];
      if (mid) lv.push({ parts: [{ geo: mid, mat: mm, depth: this.M.depth }], px: pxMid });
      // 可选第三级（远景粗级）：投影介于 pxFar 与 pxMid 之间；远景粗级不投影（几像素的花丛阴影看不出）
      if (mid && far && pxFar > 0) lv.push({ parts: [{ geo: far, mat: mm, depth: this.M.depth }], px: pxFar, cast: false });
      // 第 5 轮：地被（草、苔、野花、落叶）投影小于 GROUND_CULL_PX 不画——亚像素的细叶在 4K 下只会是孤立的噪点
      const ground = GROUND_KINDS.has(kind);
      s = new InstSet('flora-' + key, lv, { cast: kind !== 'moss' && kind !== 'litter', cull: THIN_KINDS.has(kind) ? THIN_CULL_PX : ground ? GROUND_CULL_PX : 0 });
      // 真实尺寸（米）：近景几何包围盒的高、半宽取大者，用于按投影像素选 LOD
      near.computeBoundingBox();
      const bb = near.boundingBox;
      s.unit = Math.max(bb.max.y - bb.min.y, 0.5 * Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z), 0.02);
      this.sets.set(key, s);
    }
    return s;
  }
}

export async function build(engine) {
  const t0 = performance.now();
  const q = engine.quality;
  const S = engine.slots;
  const FM = floraMats();
  engine.onUpdate((t) => { FLORA_U.uFloraTime.value = t; });
  const lib = library(q);
  const tLib = performance.now() - t0;
  const sets = new Sets(lib, FM);
  const root = new THREE.Group();
  root.name = 'flora';
  const rng = new RNG('flora-place');
  const roots = engine.moduleRoots || {};
  const exclude = [...(roots.vegetation || []), ...(roots.water || []), ...(roots.fountains || []), ...(roots.clouds || [])];
  const surf = new TiledSurface(engine, { tile: 96, texel: 0.15, exclude });
  const F = engine.footprints;
  const stats = {};
  const bump = (k, n = 1) => { stats[k] = (stats[k] || 0) + n; };
  const dens = q.density;
  const IS_TEST = !!engine.__floraTest;
  // 离各镜头（1–10）机位的最近距离：远处稀一些（镜头 11 是千米级鸟瞰，不计）
  const cams = SHOTS.filter((s) => s.id <= 10).map((s) => s.pos);
  const camD = (x, z) => { let d = 1e9; for (const p of cams) d = Math.min(d, Math.hypot(x - p[0], z - p[2])); return d; };
  // 三维距离（含机位高度）：俯视镜头的水平距离会严重低估实际视距
  const camD3 = (x, y, z) => { let d = 1e9; for (const p of cams) d = Math.min(d, Math.hypot(x - p[0], y - p[1], z - p[2])); return d; };
  const keepFar = (x, z, near = 60, far = 420) => IS_TEST ? 1 : Math.max(0.25, 1 - Math.max(0, camD(x, z) - near) / (far - near));
  const groundOk = (x, z) => (IS_TEST ? true : waterSDF(x, z) > 0.6);
  const ignoreSoft = ['paving', 'path', 'pond', 'bridge', 'pier', 'fuhai-revet', 'trail'];
  const onBuilding = (x, z, r = 0.05) => F.query(x, z, r, ignoreSoft).length > 0;
  const addPlant = (kind, v, x, y, z, s, rot, pxN, pxM, pxF = 0) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(s, s, s));
    const set = sets.get(kind, v, pxN, pxM, null, pxF);
    set.add(m, set.unit * s);
    bump(kind);
  };

  // ------------------------------------------------------------------ 1. 墙根 / 台基根：杂草、苔藓
  const hard = F.items.filter((it) => !ignoreSoft.includes(it.tag) && it.type === 'r' && !/specimen|rock|jet|pool/.test(it.tag));
  const step = 0.4 / Math.sqrt(dens);
  for (const it of hard) {
    const per = 4 * (it.hw + it.hd);
    if (per > 600) continue;
    const kf = keepFar(it.x, it.z);
    if (kf <= 0.26 && rng.random() < 0.5) continue;
    const n = Math.floor(per / step);
    for (let i = 0; i < n; i++) {
      // 沿矩形周边取点（局部坐标），外推 0.12–0.35 m
      let u = (i + rng.random()) * step, lx, lz, nx, nz;
      const W = 2 * it.hw, D = 2 * it.hd;
      if (u < W) { lx = -it.hw + u; lz = it.hd; nx = 0; nz = 1; }
      else if ((u -= W) < D) { lx = it.hw; lz = it.hd - u; nx = 1; nz = 0; }
      else if ((u -= D) < W) { lx = it.hw - u; lz = -it.hd; nx = 0; nz = -1; }
      else { u -= W; lx = -it.hw; lz = -it.hd + u; nx = -1; nz = 0; }
      const off = rng.range(0.1, 0.35);
      lx += nx * off; lz += nz * off;
      // 局部 → 世界（footprints 约定：局部 z 轴 = (sin, cos)）
      const x = it.x + lx * it.cos + lz * it.sin, z = it.z - lx * it.sin + lz * it.cos;
      // 成簇：低频噪声决定一段墙根是否长草；维护良好的宫苑总体偏稀
      const cl = 0.5 + 0.5 * Math.sin(x * 0.37 + z * 0.21) * Math.cos(x * 0.13 - z * 0.29);
      if (rng.random() > (0.22 + 0.6 * cl * cl) * kf) continue;
      if (!groundOk(x, z) || onBuilding(x, z, 0.04)) continue;
      const y = surf.h(x, z);
      if (Math.abs(y - heightAt(x, z)) > 3.5 && !IS_TEST) continue;
      const r = rng.random();
      // 苔藓垫贴地发暗，远看是黑斑：只在机位三维距离 50 m 内放（远处改成杂草；第 6 轮由水平 80 m 改为三维 50 m）
      if (r < 0.3 && (IS_TEST || camD3(x, y, z) < 50)) addPlant('moss', rng.int(0, 2), x, y, z, rng.range(0.7, 1.3), rng.range(0, 6.28), 10, 2);
      else if (r < 0.3) addPlant('grass', rng.int(1, 3), x, y, z, rng.range(0.7, 1.1), rng.range(0, 6.28), 14, 2.5);
      else if (r < 0.42) addPlant('foxtail', rng.int(0, 1), x, y, z, rng.range(0.8, 1.15), rng.range(0, 6.28), 16, 2.5);
      else if (r < 0.5) addPlant('rosette', rng.int(0, 1), x, y, z, rng.range(0.8, 1.2), rng.range(0, 6.28), 6, 2);
      else addPlant('grass', rng.int(0, 3), x, y, z, rng.range(0.7, 1.2), rng.range(0, 6.28), 14, 2.5);
    }
  }

  // ------------------------------------------------------------------ 2. 铺地 / 甬路缝草 + 树下落叶
  const pav = F.items.filter((it) => (it.tag === 'paving' || it.tag === 'path') && it.type === 'r');
  // 第 5 轮：砖缝草——只长在方砖接缝上（局部坐标吸附到 0.64 m 砖格线），且只在离机位 45 m 内；
  // 远处的海墁不再撒（俯视镜头 1–5 都在 100 m 以外，原来的孤立草点在 4K 下读成脏点）。不放苔藓垫。
  const JOINT = 0.64;
  for (const it of pav) {
    const area = 4 * it.hw * it.hd;
    if (area > 40000) continue;
    if (!IS_TEST && camD(it.x, it.z) - Math.hypot(it.hw, it.hd) > 45) continue;
    const n = Math.round(area * 0.25 * dens);
    for (let i = 0; i < n; i++) {
      let lx = rng.range(-it.hw, it.hw), lz = rng.range(-it.hd, it.hd);
      if (rng.random() < 0.5) lx = Math.round(lx / JOINT) * JOINT; else lz = Math.round(lz / JOINT) * JOINT;
      const x = it.x + lx * it.cos + lz * it.sin, z = it.z - lx * it.sin + lz * it.cos;
      const p = IS_TEST ? 0.5 : 0.5 * Math.exp(-camD(x, z) / 14);
      if (rng.random() > p) continue;
      if (onBuilding(x, z, 0.1)) continue;
      const y = surf.h(x, z);
      addPlant('grass', 0, x, y, z, rng.range(0.3, 0.5), rng.range(0, 6.28), 10, 2);
    }
  }
  for (const s of S.specimen_tree || []) {
    const [tx, , tz] = s.pos;
    const kf = keepFar(tx, tz);
    const n = Math.round(4 * dens * kf + rng.random());
    for (let i = 0; i < n; i++) {
      const [dx, dz] = rng.disk();
      const x = tx + dx * 4.5, z = tz + dz * 4.5;
      if (onBuilding(x, z, 0.3) || !groundOk(x, z)) continue;
      addPlant('litter', rng.int(0, 1), x, surf.h(x, z), z, rng.range(0.8, 1.2), rng.range(0, 6.28), 6, 2);
    }
  }

  // ------------------------------------------------------------------ 3. 草地野花（景区周边的非铺装地面）
  const anchors = [];
  for (const [, v] of Object.entries(engine.registry.jiuzhou?.sites || {})) if (v.origin) anchors.push([v.origin[0], v.origin[1] ?? v.origin[2], 70]);
  for (const v of engine.registry.fuhai?.sites || []) if (v.origin) anchors.push([v.origin[0], v.origin[1] ?? v.origin[2], 60]);
  for (const s of SHOTS) if (s.id >= 6 && s.id <= 10) anchors.push([s.pos[0], s.pos[2], 45]);
  if (IS_TEST) anchors.push([0, 0, 12]);
  for (const [ax, az, R] of anchors) {
    if (!Number.isFinite(ax) || !Number.isFinite(az)) continue;
    const xi = ax >= 1200; // 西洋楼：修剪草坪，只点缀极少的小白花与三叶草状莲座
    const n = Math.round(R * R * (xi ? 0.05 : 0.4) * dens);
    for (let i = 0; i < n; i++) {
      const [dx, dz] = rng.disk();
      const x = ax + dx * R, z = az + dz * R;
      if (!groundOk(x, z) || F.query(x, z, 0.3, ['fuhai-clear']).length) continue;
      const near = IS_TEST ? 1 : 0.25 + 0.75 * Math.exp(-camD(x, z) / 40);
      if (rng.random() > near) continue;
      const y = surf.h(x, z);
      if (!IS_TEST && Math.abs(y - heightAt(x, z)) > 0.25) continue; // 落在别的东西上
      // r5：没登记占地的铺地（殿前海墁、台基散水）只高出地形几厘米，上一条拦不住 → 按顶面网格判断：
      // 只有顶面属于地形时才种野花（原来紫花地丁落在正大光明殿前铺地上，4K 下是一串蓝紫点）
      if (!IS_TEST) { const o = surf.obj(x, z); if (o && !/^terrain/.test(o.name || '')) continue; }
      const nrm = surf.normal(x, z, 0.3);
      if (nrm[1] < 0.85) continue;
      // 成片：噪声控制花斑
      const patch = 0.5 + 0.5 * Math.sin(x * 0.21 + Math.sin(z * 0.17) * 2.0) * Math.sin(z * 0.19 - x * 0.07);
      if (rng.random() > 0.15 + 0.85 * patch * patch) continue;
      const r = rng.random();
      if (xi) {
        if (r < 0.6) addPlant('flower', 2, x, y, z, rng.range(0.6, 0.9), rng.range(0, 6.28), 8, 2);
        else addPlant('rosette', 0, x, y, z, rng.range(0.5, 0.8), rng.range(0, 6.28), 6, 2);
        continue;
      }
      if (r < 0.32) addPlant('flower', (Math.floor(patch * 7 + x * 0.01) % 3 + 3) % 3, x, y, z, rng.range(0.8, 1.25), rng.range(0, 6.28), 8, 2);
      else if (r < 0.5) addPlant('rosette', rng.int(0, 1), x, y, z, rng.range(0.8, 1.2), rng.range(0, 6.28), 6, 2);
      else if (r < 0.62) addPlant('foxtail', rng.int(0, 1), x, y, z, rng.range(0.8, 1.2), rng.range(0, 6.28), 16, 2.5);
      else addPlant('grass', rng.int(1, 3), x, y, z, rng.range(0.8, 1.2), rng.range(0, 6.28), 14, 2.5);
    }
  }

  // ------------------------------------------------------------------ 4. planter 挂点：牡丹台、菜畦
  const bedParts = new Parts();
  for (const s of S.planter || []) {
    const k = s.species || s.tag;
    const [x, y0, z] = s.pos;
    const y = Math.max(y0, IS_TEST ? y0 : surf.h(x, z) - 0.05);
    const rot = headingToRotY(s.facing ?? 180);
    if (k === 'peony') {
      // 牡丹台：挂点占一段花台，铺一块松土，网格错落种满；宽度取到同排相邻挂点的距离
      let dNN = 4;
      for (const o of S.planter) if (o !== s && o.tag === 'peony' && Math.abs(o.pos[1] - y0) < 0.1) dNN = Math.min(dNN, Math.hypot(o.pos[0] - x, o.pos[2] - z));
      const bw = Math.max(1.2, dNN * 0.94), bd = Math.min(2.8, Math.max(1.2, bw * 0.75));
      const B = bedParts.get('paint');
      B.set({ col: [0.085, 0.06, 0.04], z: 0.97, w: 0, ao: 0.9 });
      B.box(bw, 0.05, bd, M(x, y0 - 0.03, z, rot));
      const nx = Math.max(1, Math.round(bw / 0.8)), nz = Math.max(1, Math.round(bd / 0.8));
      const ci = rng.int(0, 4);
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        if (rng.random() < 0.12) continue;
        const lx = (a - (nx - 1) / 2) * (bw / nx) + rng.range(-0.12, 0.12), lz = (b - (nz - 1) / 2) * (bd / nz) + rng.range(-0.12, 0.12);
        const px = x + lx * Math.cos(rot) + lz * Math.sin(rot), pz = z - lx * Math.sin(rot) + lz * Math.cos(rot);
        // 同一块花台以一两种颜色为主
        const v = rng.random() < 0.7 ? ci : rng.int(0, 4);
        addPlant('peony', v, px, y0 + 0.01, pz, rng.range(0.8, 1.1), rng.range(0, 6.28), 30, 12, 3);
      }
    } else if (k === 'vegetable_bed' || k === 'vegetable') {
      // 菜畦：3 × 1.3 m 的垄（土垄 + 青砖埂），垄上两行白菜或三行葱
      const len = 3 * (s.size ? s.size / 3 : 1), wid = 1.3;
      const B = bedParts.get('paint');
      const m = M(x, y, z, rot);
      B.set({ col: [0.06, 0.042, 0.03], z: 0.97, w: 0, ao: 0.85 });
      B.box(wid, 0.12, len, m.clone().multiply(M(0, 0.04, 0)));
      // 土面起伏的垄沟
      for (let r = 0; r < 3; r++) { B.set({ col: [0.075, 0.052, 0.036], z: 0.97, ao: 0.9 }); B.box(0.26, 0.05, len - 0.3, m.clone().multiply(M(-0.4 + r * 0.4, 0.1, 0))); }
      B.set({ col: [0.16, 0.17, 0.17], z: 0.8, ao: 1 });
      for (const sx of [-1, 1]) B.box(0.1, 0.14, len + 0.1, m.clone().multiply(M(sx * (wid / 2 + 0.05), 0.04, 0)));
      for (const sz of [-1, 1]) B.box(wid + 0.2, 0.14, 0.1, m.clone().multiply(M(0, 0.04, sz * (len / 2 + 0.05))));
      const useCab = (Math.round(x * 7 + z * 3) & 1) === 0;
      if (useCab) {
        for (const r of [-0.3, 0.3]) for (let i = 0; i < 7; i++) {
          const lz = -len / 2 + 0.25 + i * ((len - 0.5) / 6);
          const px = x + r * Math.cos(rot) + lz * Math.sin(rot), pz = z - r * Math.sin(rot) + lz * Math.cos(rot);
          addPlant('cabbage', rng.int(0, 1), px, y + 0.14, pz, rng.range(0.85, 1.15), rng.range(0, 6.28), 10, 2);
        }
      } else {
        for (const r of [-0.4, 0, 0.4]) for (const lz of [-len / 4, len / 4]) {
          const px = x + r * Math.cos(rot) + lz * Math.sin(rot), pz = z - r * Math.sin(rot) + lz * Math.cos(rot);
          addPlant('scallion', 0, px, y + 0.14, pz, 1, rot + rng.range(-0.02, 0.02), 10, 2);
        }
      }
      bump('vegetable_bed');
    }
  }
  if (bedParts.map.size) {
    for (const p of bedParts.build()) {
      const mesh = new THREE.Mesh(p.geo, (await import('../props/mats.js')).matFor(p.key));
      mesh.name = 'flora-vegbeds'; mesh.castShadow = true; mesh.receiveShadow = true;
      root.add(mesh);
    }
  }

  // ------------------------------------------------------------------ 5. 盆栽
  const pots = { jar: null, celadon: null, tub: null };
  const potSets = {};
  const potSet = (kind) => {
    if (!potSets[kind]) {
      const g0 = potGeo(kind, 0), g1 = potGeo(kind, 1);
      pots[kind] = g0.top;
      potSets[kind] = new InstSet('flora-pot-' + kind, [{ parts: g0.parts, px: 30 }, { parts: g1.parts, px: 3 }]);
    }
    return potSets[kind];
  };
  const placedPots = [];
  const potFree = (x, z) => placedPots.every(([px, pz]) => Math.hypot(px - x, pz - z) > 0.9);
  const addPot = (kind, plant, x, y, z, rot, s = 1, ps = s) => {
    if (!potFree(x, z)) return false;
    placedPots.push([x, z]);
    if (!IS_TEST) F.addCircle(x, z, 0.45 * s, 'flora-pot');
    const set = potSet(kind);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(s, s, s));
    set.add(m, 0.6 * s);
    addPlant(plant, plant === 'citrus' ? 0 : rng.int(0, 1), x, y + pots[kind] * s - 0.02, z, ps, rot + 0.7, 24, 3);
    bump('pot');
    return true;
  };
  // 5a. arch-cn 殿堂台角 / 景区盆花位（urn 挂点 tag 'hall'）：第 5 轮覆盖率 ≈ 90%（原约一半）。
  //     盆景以石榴为主，约四分之一换成金桔球（柑橘，缩小到盆景尺度）；同一处成对的两盆用同一种
  const pairKey = (s) => `${s.site || ''}|${Math.round(s.pos[1] * 4)}|${Math.round(Math.abs(s.pos[0] - (engine.registry.fuhai?.sites?.find((t) => t.name === s.site)?.origin?.[0] ?? s.pos[0])) * 2)}|${Math.round(s.pos[2] * 2)}`;
  const pairPlant = new Map();
  for (const s of S.urn || []) {
    if (s.tag !== 'hall' || s.kind) continue;
    if (rng.random() > 0.9) continue;
    const [x, y, z] = s.pos;
    const key = pairKey(s);
    let plant = pairPlant.get(key);
    if (!plant) { plant = rng.random() < 0.25 ? 'citrus' : 'pomegranate'; pairPlant.set(key, plant); }
    if (plant === 'citrus') addPot('celadon', 'citrus', x, y, z, rng.range(0, 6.28), 1.0, 0.62);
    else addPot(rng.chance(0.5) ? 'jar' : 'celadon', 'pomegranate', x, y, z, rng.range(0, 6.28), rng.range(1.1, 1.3));
  }
  // 5b. 九州各殿踏跺两侧（由匾额挂点找殿前沿）
  for (const s of S.plaque || []) {
    if (!s.site || !engine.registry.jiuzhou?.sites?.[s.site]) continue;
    const f = (s.facing ?? 180) * D2R, dir = [Math.sin(f), -Math.cos(f)], left = [dir[1], -dir[0]];
    let d = 0.5;
    while (d < 25 && onBuilding(s.pos[0] + dir[0] * d, s.pos[2] + dir[1] * d, 0.05)) d += 0.25;
    if (d >= 25) continue;
    const kf = keepFar(s.pos[0], s.pos[2]);
    if (rng.random() > 0.35 + 0.65 * kf) continue;
    for (const sg of [-1, 1]) {
      const lat = 2.6 + rng.range(0, 0.6);
      const x = s.pos[0] + dir[0] * (d + 0.9) + left[0] * lat * sg, z = s.pos[2] + dir[1] * (d + 0.9) + left[1] * lat * sg;
      if (onBuilding(x, z, 0.35) || !groundOk(x, z)) continue;
      const y = surf.h(x, z);
      if (Math.abs(surf.edge(x, z, 0.4)) > 0.12) continue; // 不压在台阶 / 台沿上
      addPot('jar', 'pomegranate', x, y, z, rng.range(0, 6.28), rng.range(1.25, 1.45));
    }
  }
  // 5c. 西洋楼：主要楼前成对的方桶柑橘球
  for (const [name, b] of Object.entries(engine.registry.xiyanglou?.buildings || {})) {
    if (!b.min || !b.max || /xianfa|线法|maze|黄花|huanghua/.test(name)) continue;
    const f = (b.heading ?? 180) * D2R, dir = [Math.sin(f), -Math.cos(f)], left = [dir[1], -dir[0]];
    const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    const hx = (b.max[0] - b.min[0]) / 2, hz = (b.max[2] - b.min[2]) / 2;
    const halfDepth = Math.abs(dir[0]) * hx + Math.abs(dir[1]) * hz, halfW = Math.abs(left[0]) * hx + Math.abs(left[1]) * hz;
    for (const lat of [0.25, 0.42]) for (const sg of [-1, 1]) {
      const x = cx + dir[0] * (halfDepth + 2.5) + left[0] * halfW * lat * 2 * sg, z = cz + dir[1] * (halfDepth + 2.5) + left[1] * halfW * lat * 2 * sg;
      if (F.query(x, z, 0.6).length || !groundOk(x, z) || waterSDF(x, z) < 2) continue;
      const y = surf.h(x, z);
      if (Math.abs(y - heightAt(x, z)) > 0.4 || surf.edge(x, z, 0.5) > 0.1) continue;
      addPot('tub', 'citrus', x, y, z, headingToRotY(b.heading ?? 180), 1);
    }
  }

  // 5d. 西洋楼镜头（6–10）前景：沿视线方向成对排列的方桶柑橘（铜版画里花园甬路两侧的盆树）
  if (!IS_TEST) {
    const asp = 1672 / 941;
    for (const sh of SHOTS.filter((t) => t.id >= 6 && t.id <= 10)) {
      const [cx, , cz] = sh.pos;
      let dx = sh.target[0] - cx, dz = sh.target[2] - cz;
      const dl = Math.hypot(dx, dz); dx /= dl; dz /= dl;
      const lx = -dz, lz = dx;
      const th = Math.tan((sh.fov * D2R) / 2) * asp * 0.85;
      const ok = (x, z) => {
        if (!groundOk(x, z) || waterSDF(x, z) < 1.5) return null;
        // 西洋楼整楼包围盒（含前庭）都登记为 'xiyanglou'，这里只靠顶面判断：平整、在地形附近、低于机位
        if (F.query(x, z, 0.8, ['paving', 'path', 'trail', 'xiyanglou']).length) return null;
        const y = surf.h(x, z), g = heightAt(x, z);
        if (y < g - 1 || y > g + 6 || y > sh.pos[1] - 1.5) return null;
        if (surf.edge(x, z, 0.6) > 0.04 || surf.edge(x, z, 1.4) > 0.08) return null;
        return y;
      };
      let best = null;
      for (const L of [5, 6.5, 8, 10, 12.5, 15]) {
        const row = [];
        for (let d = 10; d < 60 && row.length < 4; d += 0.5) {
          if (L / d > th) continue;
          if (row.length && d - row[row.length - 1].d < 7) continue;
          const xa = cx + dx * d + lx * L, za = cz + dz * d + lz * L, xb = cx + dx * d - lx * L, zb = cz + dz * d - lz * L;
          const ya = ok(xa, za), yb = ok(xb, zb);
          if (ya === null || yb === null || Math.abs(ya - yb) > 0.3) continue;
          row.push({ d, a: [xa, ya, za], b: [xb, yb, zb] });
        }
        if (row.length >= 2 && (!best || row.length > best.length)) best = row;
        if (best && best.length >= 3) break;
      }
      for (const r of best || []) for (const p of [r.a, r.b]) addPot('tub', 'citrus', p[0], p[1], p[2], Math.atan2(dx, dz), 1.15);
      if (best) bump('xiyang-row-' + sh.id, best.length);
    }
  }

  // ------------------------------------------------------------------ 收尾
  for (const s of sets.sets.values()) s.attach(engine, root);
  // 第 7 轮：近景机位附近的方木桶换精模（只在 CLOSE_SHOTS 机位附近出，不改摆放；见 props/lod.js）
  if (potSets.tub && potSets.tub.nearCloseShot(40)) potSets.tub.setClose(tubClose(), { px: 0, R: 22 });
  for (const s of Object.values(potSets)) s.attach(engine, root);
  engine.add(root);
  let tris = 0, inst = 0;
  for (const s of [...sets.sets.values(), ...Object.values(potSets)]) { tris += s.tris(); inst += s.count; }
  const ms = Math.round(performance.now() - t0);
  engine.registry.flora = { stats, instances: inst, surfaceTiles: surf.renders, buildMs: ms, surface: surf };
  console.log(`[flora] built in ${ms} ms (${q.name}; lib ${Math.round(tLib)} ms, ${surf.renders} surface tiles); ${inst} instances ${JSON.stringify(stats)}; shot tris ${(tris / 1e6).toFixed(2)}M`);
}

// ------------------------------------------------------------------ 测试
export async function test(engine) {
  const P = engine.params;
  if (P.get('world')) return worldTest(engine);
  engine.__floraTest = true;
  // 一个小院子：一段墙 + 一块铺地 + 牡丹挂点 + 菜畦 + 台角盆
  const F = engine.footprints;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(8, 2.5, 0.6).translate(0, 1.25, 0), new THREE.MeshStandardMaterial({ color: 0x8a8580, roughness: 0.9 }));
  wall.position.set(0, 0, -3); wall.name = 'test-wall';
  engine.scene.add(wall);
  F.addRect(0, -3, 4, 0.3, 0, 'wall');
  F.addRect(0, 1, 3, 1.2, 0, 'paving');
  const add = (k, s) => (engine.slots[k] ||= []).push(s);
  for (let i = 0; i < 4; i++) add('planter', { pos: [-4 + i * 1.6, 0, 5], facing: 180, size: 1, tag: 'peony', species: 'peony' });
  add('planter', { pos: [5, 0, 5], facing: 180, size: 3, tag: 'vegetable_bed', species: 'vegetable' });
  add('planter', { pos: [7, 0, 5], facing: 180, size: 3, tag: 'vegetable_bed', species: 'vegetable' });
  add('urn', { pos: [-5.5, 0, 1], facing: 180, tag: 'hall' });
  add('urn', { pos: [-6.6, 0, 1], facing: 180, tag: 'hall' });
  add('urn', { pos: [-7.7, 0, 1], facing: 180, tag: 'hall' });
  add('specimen_tree', { pos: [2, 0, 1], species: 'pine' });
  await build(engine);
  return {
    views: [
      { pos: [0, 1.6, 9], target: [0, 0.4, 0], fov: 50 },        // 0 全景
      { pos: [-2.5, 1.3, 7.5], target: [-2.5, 0.5, 5], fov: 40 }, // 1 牡丹
      { pos: [6, 1.6, 8.5], target: [6, 0.2, 5], fov: 40 },       // 2 菜畦
      { pos: [-6.6, 1.5, 4], target: [-6.6, 0.8, 1], fov: 40 },   // 3 盆栽
      { pos: [1.5, 0.6, 0.2], target: [0, 0.1, -2.5], fov: 45 },  // 4 墙根
    ],
  };
}

async function worldTest(engine) {
  for (const o of engine.scene.children) if (o.name === 'testGround') o.visible = false;
  const mods = (engine.params.get('mods') || 'terrain,water,jiuzhou,fuhai,xiyanglou,rockery,vegetation').split(',').filter(Boolean);
  for (const name of mods) {
    const t = performance.now();
    try { const m = await import(`./${name}.js`); const before = new Set(engine.scene.children); await m.build(engine); (engine.moduleRoots ||= {})[name] = engine.scene.children.filter((c) => !before.has(c)); } catch (e) { console.error(`[flora] test: ${name} 构建失败`, e.stack || e); }
    console.log(`[flora] test: ${name} ${Math.round(performance.now() - t)} ms`);
  }
  await build(engine);
  if (engine.params.get('props')) { const m = await import('./props.js'); await m.build(engine); }
  const S = engine.slots;
  const pe = (S.planter || []).filter((s) => s.tag === 'peony');
  const vb = (S.planter || []).filter((s) => s.tag === 'vegetable_bed');
  const fwd = (s, d, h, side = 0, th = 0.5, fov = 40) => {
    const f = (s?.facing ?? 180) * D2R, dir = [Math.sin(f), -Math.cos(f)];
    const [x, y, z] = s ? s.pos : [0, 0, 0];
    return { pos: [x + dir[0] * d - dir[1] * side, y + h, z + dir[1] * d + dir[0] * side], target: [x, y + th, z], fov };
  };
  const views = [
    fwd(pe[Math.floor(pe.length / 2)], 7, 3, 2),           // 0 牡丹台
    fwd(vb[1], -6, 3, 2, 0.2),                               // 1 菜畦
    { pos: [14, 3.2, 520], target: [3, 1.3, 500], fov: 45 },  // 2 正大光明院内（铺地、墙根）
    { pos: [836, 6, -62], target: [826, 3, -72], fov: 45 },   // 3 蓬岛瑶台台角盆栽
    { pos: [1330, 2.2, -440], target: [1330, 1.5, -470], fov: 45 }, // 4 谐奇趣前（西洋楼方桶）
    { pos: [-30, 3, 40], target: [-20, 1.2, 30], fov: 45 },   // 5 九州清晏附近草地
  ];
  const pv = engine.params.get('pv');
  if (pv) { const a = pv.split(',').map(Number); views[0] = { pos: a.slice(0, 3), target: a.slice(3, 6), fov: a[6] || 40 }; }
  return { views };
}
