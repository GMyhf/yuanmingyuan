// 九州景区布局：各院落的建筑位置/尺寸/屋顶/朝向，铺装、围墙、踏道、桥；登记 footprints 与 slots。
// 局部坐标：每个景区以其锚点为原点、正面朝 +Z（heading 180 时 +Z = 南，+X = 东）。
// 依据：《圆明园四十景图》（refs/ref1–3）、ART_BIBLE；尺度为近似值。归属：jiuzhou。
import * as THREE from 'three';
import * as L from '../../world/layout.js';
import { heightAt, waterSDF } from '../../world/heightfield.js';
import { Geo } from './geo.js';
import { C } from './materials.js';
import * as A from './arch.js';
import * as ARCH from '../../arch-cn/index.js';
import { hallCN, upperCN, pavCN } from './archcn.js';
import { SHOTS } from '../../world/shots.js';

// 近景镜头（1–3）的机位：离所有近景机位都远的建筑用 arch-cn 的远景 LOD
const NEAR_CAMS = SHOTS.filter((s) => s.id <= 3).map((s) => s.pos);

const ROT = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };
const D2R = Math.PI / 180;

// ------------------------------------------------------------------ 景区上下文
class Site {
  constructor(engine, M, name, origin, heading, extent) {
    this.engine = engine; this.M = M; this.name = name;
    this.origin = origin; this.heading = heading; this.rotY = L.headingToRotY(heading);
    this.G = new Geo();
    this.det = engine.quality.detail;
    this.count = 0;
    this.groups = [];
    // 地坪：范围内陆地高度的中位数（建筑台基向下延伸，吸收起伏）
    const hs = [];
    const [ex, ez] = extent;
    const c = Math.cos(this.rotY), s = Math.sin(this.rotY);
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const lx = -ex + (2 * ex * i) / 8, lz = -ez + (2 * ez * j) / 8;
      const wx = origin[0] + lx * c + lz * s, wz = origin[1] - lx * s + lz * c;
      if (waterSDF(wx, wz) > 1) hs.push(heightAt(wx, wz));
    }
    hs.sort((a, b) => a - b);
    this.level = (hs.length ? hs[Math.floor(hs.length * 0.6)] : L.GROUND) + 0.04;
    this.G.frame(origin[0], this.level, origin[1], this.rotY);
  }
  /** 局部 → 世界 [x, z] */
  w(x, z) { const p = this.G.W([x, 0, z]); return [p[0], p[2]]; }
  /** 当前坐标系下 +Z 方向的罗盘角 */
  facing(G = this.G) { const d = G.WD([0, 0, 1]); return ((Math.atan2(d[0], -d[2]) / D2R) + 360) % 360; }
  fpRect(x, z, hx, hz, tag = 'building') {
    const G = this.G, p = G.W([x, 0, z]);
    this.engine.footprints.addRect(p[0], p[2], hx, hz, Math.atan2(G.fs, G.fc), tag);
  }
  fpPath(pts, hw, tag) {
    this.engine.footprints.addPath(pts.map(([x, z]) => { const p = this.G.W([x, 0, z]); return [p[0], p[2]]; }), hw, tag);
  }
  slot(kind, x, y, z, { face = 0, size = 1, tag = kind, ...extra } = {}) {
    const p = this.G.W([x, y, z]);
    const arr = (this.engine.slots[kind] ||= []);
    arr.push({ pos: p, facing: (this.facing() + face + 360) % 360, size, tag, site: this.name, ...extra });
  }
  /** 局部点的世界水体 SDF */
  water(x, z) { const [wx, wz] = this.w(x, z); return waterSDF(wx, wz); }
  /** 局部矩形（四角 + 中心）都在岸上 */
  dry(x, z, hx, hz, m = 0.5) { for (const [a, b] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (this.water(x + a * hx, z + b * hz) < m) return false; return true; }
  ground(x, z) { const [wx, wz] = this.w(x, z); return heightAt(wx, wz) - this.level; }

  // ---------------------------------------------------------------- 建筑（arch-cn）
  /** 世界位置处的 LOD 参数 */
  lodAt(wx, wz) {
    let d = 1e9;
    for (const p of NEAR_CAMS) d = Math.min(d, Math.hypot(wx - p[0], wz - p[2]));
    return d > 420 ? { lod: 'far', detail: Math.min(this.det, 0.4) } : { lod: 'near', detail: this.det };
  }
  /** 把 arch-cn Group 放在局部 (x, y, z)、局部朝向 face 处；登记占地；只发布允许的挂点 */
  place(grp, x, y, z, face = 'S', { slots = ['plaque'], footprint = true } = {}) {
    const G = this.G;
    G.push(); G.sub(x, y, z, typeof face === 'number' ? face : ROT[face]);
    const p = G.W([0, 0, 0]);
    const heading = this.facing();
    G.pop();
    ARCH.placeOnSite(this.engine, grp, p, heading, { slots: false, footprint });
    const S0 = grp.userData.slots || {};
    const keep = {};
    for (const k of slots) if (S0[k]) keep[k] = S0[k].map((q) => ({ ...q, site: this.name, building: grp.name }));
    grp.userData.slots = keep;
    ARCH.publishSlots(this.engine, grp);
    this.groups.push(grp);
    return grp;
  }
  rngFor(tag) { return this.engine.rng(`jz:${this.name}:${tag}`); }
  /** kind: 'hall' | 'tower' | 'pav'；face: 'S'|'N'|'E'|'W'（局部朝向）或弧度 */
  bld(x, z, face, spec, kind = 'hall') {
    const [wx, wz] = this.w(x, z);
    const L0 = this.lodAt(wx, wz);
    const opt = { rng: this.rngFor(`${spec.name || kind}:${x}:${z}`), ...L0 };
    const slots = spec.plaque === false ? (spec.slots || []) : ['plaque', ...(spec.slots || [])];
    let r;
    if (kind === 'pav') {
      const grp = pavCN(spec, opt);
      this.place(grp, x, spec.y || 0, z, face, { slots: spec.slots || [] });
      r = { plat: [spec.R + 1, spec.R + 1], eaveY: grp.userData.eaveY };
    } else if (kind === 'tower') {
      // 下层（临时构件：敞廊 + 平座栏杆）+ 上层（arch-cn 殿堂）
      const G = this.G;
      G.push(); G.sub(x, 0, z, typeof face === 'number' ? face : ROT[face]);
      const low = A.tower(G, this.M, { detail: L0.detail, ...spec, noUpper: true });
      G.pop();
      const up = { ...spec, ...spec.upper, n: spec.upper?.n || spec.lower?.n, mb: spec.upper?.mb || spec.lower?.mb, d: spec.upper?.d ?? spec.lower?.d, name: spec.name };
      const grp = upperCN(up, opt);
      this.place(grp, x, low.floorY, z, face, { slots, footprint: false });
      const [pw, pd] = low.plat;
      this.fpRect(x, z, (typeof face === 'string' && (face === 'E' || face === 'W')) ? pd + 0.3 : pw + 0.3, (typeof face === 'string' && (face === 'E' || face === 'W')) ? pw + 0.3 : pd + 0.3, 'building');
      r = { plat: low.plat, platH: low.platH, eaveY: low.floorY + (grp.userData.eaveY || 4), hd: low.hd };
    } else {
      const grp = hallCN(spec, opt);
      this.place(grp, x, 0, z, face, { slots });
      const fp = grp.userData.footprint || { hw: 5, hd: 5 };
      r = { plat: [fp.hw, fp.hd], platH: spec.platH ?? 0.6, eaveY: grp.userData.eaveY, hd: (spec.d || 6) / 2 };
    }
    this.count++;
    return r;
  }
  /** 局部折线 → 世界三元组 [x, 地坪, z] */
  wpts(pts, y = 0) { return pts.map(([x, z]) => { const p = this.G.W([x, y, z]); return [p[0], p[1], p[2]]; }); }
  corridor(pts, o = {}) {
    const [wx, wz] = this.w(pts[0][0], pts[0][1]);
    const L0 = this.lodAt(wx, wz);
    const grp = ARCH.buildCorridor(this.wpts(pts), { width: o.w ?? 2.4, height: o.h ?? 2.6, columnColor: o.red ? 'red' : 'green', seats: o.wallSide ? 'inner' : 'both', rng: this.rngFor('corr' + pts[0]), ...L0 });
    grp.name = 'corridor';
    ARCH.footprintTo(this.engine, grp);
    this.groups.push(grp);
  }
  wall(pts, o = {}) {
    const style = o.style === 'rubble' ? 'tiger' : o.style || 'white';
    const P = o.closed ? pts.concat([pts[0]]) : pts;
    const grp = ARCH.buildWall(this.wpts(P), { style, height: o.h, thickness: o.t, detail: this.det, rng: this.rngFor('wall' + P[0]) });
    grp.name = 'wall';
    ARCH.footprintTo(this.engine, grp);
    this.groups.push(grp);
  }
  gate(x, z, face, o = {}) {
    const grp = ARCH.buildGate({ type: 'chuihua', width: (o.w ?? 2.4) + 0.8, height: Math.max(3.0, (o.wallH ?? 3.0) + 0.1), rng: this.rngFor('gate' + x + z), detail: this.det });
    grp.name = 'gate';
    this.place(grp, x, 0, z, face, { slots: [] });
  }
  pave(x, z, hx, hz, o = {}) { A.pave(this.G, this.M, x, z, hx, hz, o); this.fpRect(x, z, hx, hz, o.mode === 1 ? 'path' : 'paving'); }
  path(x0, z0, x1, z1, w = 3, o = {}) {
    // 甬路（条石），任意方向
    const L2 = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0);
    const G = this.G; G.push(); G.sub((x0 + x1) / 2, 0, (z0 + z1) / 2, ang);
    A.pave(G, this.M, 0, 0, w / 2, L2 / 2, { mode: 1, y: o.y ?? 0.1, kerb: true, skirt: 0.4 });
    G.pop();
    this.fpPath([[x0, z0], [x1, z1]], w / 2 + 0.3, 'path');
  }
  meshes() {
    const out = this.G.meshes('jz:' + this.name);
    if (this.groups.length) {
      const merged = ARCH.mergeByMaterial(this.groups, { name: 'jz:' + this.name + ':arch' });
      out.push(merged);
    }
    return out;
  }
}

// ------------------------------------------------------------------ 通用院落
/** 四合院单元：正房 + 东西厢房 + 院墙 + 门。局部 (x, z) 为院子中心，face 为整体朝向（默认 'S'） */
function courtyard(S, x, z, { w = 22, d = 24, main = {}, side = {}, wallStyle = 'white', gateAt = 'S', sides = true, paveMode = 0, rock = true, tree = null, name = '' } = {}) {
  const G = S.G;
  S.pave(x, z + 1, w / 2 - 1.2, d / 2 - 1.2, { mode: paveMode, y: 0.05 });
  S.bld(x, z - d / 2 + 5.2, 'S', { n: 5, mb: 3.4, dec: 0.9, d: 7, colH: 3.3, platH: 0.55, porch: 1.3, front: 'mixed', roof: 'yingshan', juan: true, name: name + '正房', ...main });
  if (sides) {
    S.bld(x - w / 2 + 3.6, z + 2.5, 'E', { n: 3, mb: 3.2, d: 5.6, colH: 3.0, platH: 0.4, front: 'mixed', roof: 'yingshan', juan: true, name: name + '西厢', plaque: false, ...side });
    S.bld(x + w / 2 - 3.6, z + 2.5, 'W', { n: 3, mb: 3.2, d: 5.6, colH: 3.0, platH: 0.4, front: 'mixed', roof: 'yingshan', juan: true, name: name + '东厢', plaque: false, ...side });
  }
  const hw = w / 2, hd = d / 2;
  const gw = 1.6;
  if (gateAt === 'S') {
    S.wall([[x - gw, z + hd], [x - hw, z + hd], [x - hw, z - hd], [x + hw, z - hd], [x + hw, z + hd], [x + gw, z + hd]], { style: wallStyle, h: 3.0, t: 0.5 });
    S.gate(x, z + hd, 'S', { w: 2.4, h: 2.8, wallH: 3.0 });
  } else {
    S.wall([[x - hw, z + hd], [x - hw, z - hd], [x + hw, z - hd], [x + hw, z + hd], [x - hw, z + hd]], { style: wallStyle, h: 3.0, t: 0.5 });
  }
  if (rock) S.slot('rock', x + (S.engine.rng(S.name + x + z).next() - 0.5) * 4, 0.05, z + 2, { size: 1.6, tag: 'taihu' });
  if (tree) S.slot('specimen_tree', x + 4.5, 0.05, z + 3, { size: 1, species: tree });
}

// ------------------------------------------------------------------ 正大光明、大宫门、勤政亲贤
function zhengda(engine, M) {
  const S = new Site(engine, M, '正大光明', L.ZHENGDA_GUANGMING.center, 180, [100, 80]);
  const det = S.det;
  // 正大光明殿：七开间单檐歇山，灰筒瓦，五踩斗拱，三出陛
  const hall = S.bld(0, 0, 'S', { name: '正大光明', n: 7, mb: 5.4, dec: 0.93, d: 15, colH: 5.3, platH: 1.6, porch: 2.4, front: 'mixed', back: 'windows', dougong: true, roof: 'xieshan', balustrade: true, steps: 'triple', beasts: 5, detail: det, paint: 0 });
  // 殿前月台香炉、铜鹤（props 消费）
  for (const sx of [-1, 1]) {
    S.slot('urn', sx * 7.5, hall.platH, hall.plat[1] - 1.2, { size: 1.4, tag: 'tripod' });
    S.slot('urn', sx * 13, hall.platH, hall.plat[1] - 1.0, { size: 1.0, tag: 'crane' });
  }
  // 殿前院落：方砖地 + 中轴甬路 + 两侧古松
  const zc0 = hall.plat[1] + 4.0, zGate = 74;
  S.pave(0, (zc0 + zGate - 6) / 2, 44.5, (zGate - 6 - zc0) / 2, { mode: 3, y: 0.04 });
  S.path(0, zc0 - 3.6, 0, zGate - 4, 6.5, { y: 0.1 });
  for (const sx of [-1, 1]) for (const z of [26, 46]) S.slot('specimen_tree', sx * 24, 0.04, z, { size: 1.2, species: 'pine', tag: 'specimen_tree' });
  for (const sx of [-1, 1]) for (const z of [30, 48, 62]) S.slot('lantern', sx * 5.5, 0.1, z, { size: 1, tag: 'stone_lantern' });
  // 殿两山接游廊，东接勤政亲贤
  S.corridor([[19.8, -3], [44, -3], [44, -16]], { w: 2.6, h: 2.8 });
  S.corridor([[-19.8, -3], [-40, -3]], { w: 2.6, h: 2.8 });
  // 寿山：殿后叠石与古松（rockery / vegetation）
  S.slot('rock', -10, 0.05, -20, { size: 4, tag: 'yellowstone' });
  S.slot('rock', 12, 0.05, -22, { size: 3, tag: 'yellowstone' });

  // 出入贤良门：五开间门殿 + 两侧朝房，虎皮石墙
  S.bld(0, zGate, 'S', { name: '出入贤良门', n: 5, mb: 4.6, dec: 0.9, d: 8, colH: 4.4, platH: 0.9, front: 'gate', back: 'gate', roof: 'xieshan', juan: true, steps: 'both', sideWalls: 'wall' });
  for (const sx of [-1, 1]) {
    S.bld(sx * 21.5, zGate + 0.5, 'S', { name: sx < 0 ? '西朝房' : '东朝房', n: 5, mb: 3.2, dec: 0.95, d: 6.4, colH: 3.3, platH: 0.45, front: 'windows', roof: 'yingshan', plaque: false, steps: 'none' });
    if (sx < 0) { S.wall([[-30, zGate], [-46, zGate], [-46, 41.4]], { style: 'rubble', h: 3.4, t: 0.7 }); S.wall([[-46, 38.6], [-46, -48], [-22, -48]], { style: 'rubble', h: 3.4, t: 0.7 }); }
    else {
      S.wall([[30, zGate], [46, zGate], [46, 10]], { style: 'rubble', h: 3.4, t: 0.7 });
      S.wall([[46, 2], [46, -48], [22, -48]], { style: 'rubble', h: 3.4, t: 0.7 });
    }
    S.slot('lion', sx * 4.5, 0.05, zGate + 8, { size: 1.0, tag: 'lion' });
  }
  S.wall([[-22, -48], [22, -48]], { style: 'rubble', h: 3.4, t: 0.7 });

  // 金水河（若 terrain 开挖了水道，则架石桥与栏杆）
  const zRiver = 90;
  const wl = S.water(0, zRiver);
  if (wl < -1) {
    S.G.push(); S.G.sub(0, 0, zRiver, 0);
    A.archBridge(S.G, M, { L: 20, w: 7, span: 6, rise: 1.6, yWater: L.WATER_LEVEL - S.level, rail: 'stone' });
    S.G.pop();
    S.fpPath([[0, zRiver - 10], [0, zRiver + 10]], 4, 'bridge');
  }
  // 宫门前院（出入贤良门与大宫门之间）
  const zDa = L.DAGONGMEN.center[1] - L.ZHENGDA_GUANGMING.center[1];
  S.pave(0, (zGate + 7 + zDa - 7) / 2, 26, (zDa - 7 - zGate - 7) / 2, { mode: 3, y: 0.04 });
  S.path(0, zGate + 5, 0, zDa - 6, 6.5, { y: 0.1 });
  for (const sx of [-1, 1]) {
    S.bld(sx * 34, (zGate + zDa) / 2 + 2, sx < 0 ? 'E' : 'W', { name: sx < 0 ? '西配房' : '东配房', n: 7, mb: 3.2, dec: 0.97, d: 6, colH: 3.2, platH: 0.45, front: 'windows', roof: 'yingshan', plaque: false, steps: 'none' });
  }
  // 大宫门：五开间，红墙，石狮
  S.bld(0, zDa, 'S', { name: '大宫门', n: 5, mb: 5.0, dec: 0.92, d: 10, colH: 4.8, platH: 1.1, front: 'gate', back: 'gate', roof: 'xieshan', dougong: true, steps: 'both', sideWalls: 'wall', wallColor: C.wallRed, beasts: 3 });
  for (const sx of [-1, 1]) {
    S.wall([[sx * 14, zDa], [sx * 46, zDa], [sx * 46, zGate + 1]], { style: 'red', h: 4.2, t: 0.9 });
    S.slot('lion', sx * 6.5, 0.05, zDa + 12, { size: 1.3, tag: 'lion' });
    S.slot('lantern', sx * 4.0, 0.1, zDa + 20, { size: 1, tag: 'stone_lantern' });
    // 门外东西朝房
    S.bld(sx * 30, zDa + 30, sx < 0 ? 'E' : 'W', { name: '外朝房', n: 9, mb: 3.2, dec: 0.98, d: 6, colH: 3.2, platH: 0.45, front: 'windows', roof: 'yingshan', plaque: false, steps: 'none' });
  }
  S.pave(0, zDa + 30, 26, 22, { mode: 3, y: 0.04 });
  S.path(0, zDa + 7, 0, zDa + 52, 7.5, { y: 0.1 });

  // 西侧：值房院落（ref1 左侧错落的小院）
  courtyard(S, -84, -6, { w: 24, d: 26, name: '西值房', main: { n: 5 } });
  courtyard(S, -84, 30, { w: 24, d: 24, name: '西值房二', main: { n: 3, mb: 3.6 }, rock: false });
  S.bld(-58, 32, 'E', { n: 3, mb: 3.4, d: 6, colH: 3.1, platH: 0.45, front: 'mixed', roof: 'yingshan', name: '值房', plaque: false });
  S.bld(-58, 50, 'S', { n: 3, mb: 3.4, d: 6, colH: 3.1, platH: 0.45, front: 'mixed', roof: 'yingshan', name: '值房', plaque: false });
  S.gate(-46, 40, 'E', { wallH: 3.4 });

  // 东侧：勤政亲贤（勤政殿、芳碧丛、保合太和）
  S.bld(70, -16, 'S', { name: '勤政亲贤', n: 5, mb: 4.0, d: 9, colH: 3.8, platH: 0.8, porch: 1.6, front: 'mixed', roof: 'xieshan', juan: true });
  S.bld(98, -18, 'S', { name: '芳碧丛', n: 3, mb: 3.8, d: 7.5, colH: 3.4, platH: 0.6, porch: 1.4, front: 'mixed', roof: 'xieshan', juan: true });
  S.bld(88, 22, 'S', { name: '保合太和', n: 5, mb: 3.6, d: 8, colH: 3.5, platH: 0.6, porch: 1.4, front: 'mixed', roof: 'yingshan', juan: true });
  S.bld(60, 26, 'E', { name: '富春楼', n: 3, mb: 3.4, d: 6.5, colH: 3.2, platH: 0.5, front: 'mixed', roof: 'yingshan', juan: true, plaque: false });
  S.pave(80, 2, 26, 9, { mode: 0 });
  S.corridor([[44, -16], [44, 6], [112, 6]], { w: 2.4, h: 2.7 });
  S.wall([[47, 44], [118, 44], [118, -40], [47, -40]], { style: 'white', h: 3.2, t: 0.55 });
  S.slot('rock', 80, 0.05, -2, { size: 2.2, tag: 'taihu' });
  S.slot('specimen_tree', 100, 0.05, 2, { size: 1, species: 'pine' });
  S.slot('specimen_tree', 74, 0.05, 34, { size: 1, species: 'bamboo' });
  return S;
}

// ------------------------------------------------------------------ 九州清晏
function jiuzhouQingyan(engine, M) {
  const J = L.JIUZHOU_QINGYAN;
  const S = new Site(engine, M, '九州清晏', [0, 177.5], 180, [95, 55]);
  // 中轴三进：圆明园殿 → 奉三无私殿 → 九州清晏殿
  const h1 = S.bld(0, 40, 'S', { name: '圆明园', n: 5, mb: 4.2, dec: 0.9, d: 10, colH: 4.2, platH: 0.9, porch: 1.6, front: 'mixed', back: 'windows', roof: 'xieshan', juan: true, steps: 'both' });
  const h2 = S.bld(0, 8, 'S', { name: '奉三无私', n: 7, mb: 4.3, dec: 0.92, d: 12, colH: 4.5, platH: 1.0, porch: 1.8, front: 'mixed', back: 'windows', roof: 'xieshan', juan: true, steps: 'both' });
  const h3 = S.bld(0, -31, 'S', { name: '九州清晏', n: 7, mb: 4.4, dec: 0.92, d: 13, colH: 4.6, platH: 1.0, porch: 1.8, backPorch: 1.8, front: 'mixed', back: 'mixed', roof: 'xieshan', juan: true, steps: 'both', beasts: 0 });
  // 抄手游廊
  const e1 = h1.plat[0], e2 = h2.plat[0], e3 = h3.plat[0];
  for (const sx of [-1, 1]) {
    S.corridor([[sx * e1, 38], [sx * 25, 38], [sx * 25, 8], [sx * e2, 8]], { w: 2.4, h: 2.7 });
    S.corridor([[sx * e2, 6], [sx * 27, 6], [sx * 27, -31], [sx * e3, -31]], { w: 2.4, h: 2.7 });
  }
  S.pave(0, 24, 22, 7.2, { mode: 0 });
  S.pave(0, -12, 24, 10.5, { mode: 0 });
  S.path(0, 17, 0, 31, 3.6);
  S.path(0, -21, 0, -2, 3.6);
  for (const sx of [-1, 1]) {
    S.slot('urn', sx * 6, h2.platH, h2.plat[1] - 1, { size: 1.0, tag: 'tripod' });
    S.slot('specimen_tree', sx * 14, 0.05, 24, { size: 1, species: 'pine' });
    S.slot('specimen_tree', sx * 15, 0.05, -12, { size: 1, species: 'pine' });
    S.slot('lantern', sx * 3.5, 0.1, -12, { size: 0.8, tag: 'stone_lantern' });
  }
  // 南面（前湖）码头月台
  let zS = 48; while (zS < 75 && S.water(0, zS + 2) > 0.5) zS += 1;
  S.pave(0, (h1.plat[1] + 40 + zS) / 2 + 1, 14, (zS - h1.plat[1] - 40) / 2, { mode: 1, kerb: true });
  if (S.water(0, zS + 3) < 0) A.railing(S.G, M, [[-14, 0.06, zS + 0.5], [-3, 0.06, zS + 0.5]], { style: 'stone' }), A.railing(S.G, M, [[3, 0.06, zS + 0.5], [14, 0.06, zS + 0.5]], { style: 'stone' });
  // 北面（后湖）临水平台：九州清晏殿后
  let zN = -40; while (zN > -75 && S.water(0, zN - 2) > 0.5) zN -= 1;
  const zb = -31 - h3.plat[1];
  if (zb - zN > 3) {
    S.pave(0, (zb + zN) / 2, 22, (zb - zN) / 2, { mode: 0, kerb: true });
    A.railing(S.G, M, [[-22, 0.06, zN + 0.3], [-3, 0.06, zN + 0.3]], { style: 'stone' });
    A.railing(S.G, M, [[3, 0.06, zN + 0.3], [22, 0.06, zN + 0.3]], { style: 'stone' });
    A.steps(S.G, M, 0, zN, 5, 0.9, { dir: -1 });
  }
  // 东路：天地一家春（寝宫院落，2 × 3 个四合院）
  for (const [i, x] of [38, 59, 80].entries()) {
    courtyard(S, x, 26, { w: 20, d: 24, name: '东路' + i, tree: i === 1 ? 'crabapple' : null });
    courtyard(S, x, -10, { w: 20, d: 26, name: '东路北' + i, main: { n: i === 1 ? 5 : 3, mb: 3.6 }, tree: i === 0 ? 'magnolia' : null });
  }
  S.corridor([[28, -36], [90, -36]], { w: 2.2, h: 2.6 });
  // 西路：乐安和、清晖阁（楼）、怡情悦性
  S.bld(-46, 22, 'S', { name: '乐安和', n: 5, mb: 3.8, d: 9, colH: 3.7, platH: 0.7, porch: 1.5, front: 'mixed', roof: 'xieshan', juan: true });
  S.bld(-50, -22, 'S', { name: '清晖阁', lower: { n: 5, mb: 3.6, d: 9, colH: 3.6, platH: 0.7, porch: 1.4, front: 'mixed', back: 'windows' }, upper: { n: 5, mb: 3.6, d: 9, colH: 3.0, front: 'windows', back: 'windows', roof: 'xieshan', juan: true }, balcony: 0.9 }, 'tower');
  S.bld(-76, 18, 'S', { name: '怡情悦性', n: 3, mb: 3.6, d: 7, colH: 3.3, platH: 0.5, porch: 1.2, front: 'mixed', roof: 'yingshan', juan: true });
  S.bld(-74, -8, 'E', { name: '西配', n: 3, mb: 3.4, d: 6, colH: 3.1, platH: 0.45, front: 'mixed', roof: 'yingshan', juan: true, plaque: false });
  S.corridor([[-36, 22], [-28, 22], [-28, -22], [-38, -22]], { w: 2.4, h: 2.7 });
  S.pave(-46, 2, 13, 11, { mode: 2 });
  S.wall([[-88, 40], [-88, -44], [-62, -44]], { style: 'white', h: 3.0, t: 0.5 });
  S.wall([[-88, 40], [-34, 40]], { style: 'white', h: 3.0, t: 0.5 });
  S.slot('rock', -46, 0.05, 2, { size: 2.4, tag: 'taihu' });
  S.slot('specimen_tree', -60, 0.05, 2, { size: 1, species: 'pine' });
  // 西北临水小亭
  S.bld(-78, -46, 'S', { sides: 4, R: 2.2, roof: 'xieshan', name: '临水亭' }, 'pav');
  return S;
}

// ------------------------------------------------------------------ 上下天光
function shangxia(engine, M) {
  const SX = L.SHANGXIA_TIANGUANG;
  // 求岸线：自岛心向南（湖心）找第一处水面
  let zs = SX.center[1] - 30;
  while (zs < SX.center[1] + 40 && waterSDF(SX.center[0], zs) > 0) zs += 0.5;
  const S = new Site(engine, M, '上下天光', [SX.center[0], zs - 9], 180, [30, 20]);
  const G = S.G;
  // 临水楼阁：两层，下层敞廊，上层四面平座白栏杆，歇山灰瓦，绿柱
  const T = S.bld(0, 0, 'S', {
    name: '上下天光',
    lower: { n: 5, mb: 3.4, dec: 0.92, d: 12, colH: 4.0, platH: 0.9, porch: 2.0, front: 'doors', back: 'windows', sideWalls: 'wall', colColor: C.green, steps: 'none', panelColor: C.green },
    upper: { n: 5, mb: 3.4, dec: 0.92, d: 12, colH: 3.3, porch: 1.6, front: 'windows', back: 'windows', roof: 'xieshan', colColor: C.green, panelColor: C.green, sideWindows: true },
    balcony: 1.6, railStyle: 'white',
  }, 'tower');
  void T;
  // 前出水上月台（码头）：石砌，下临水，踏跺下水
  const yW = L.WATER_LEVEL - S.level;
  const deckY = 0.5;
  const dz0 = 7, dz1 = 15;
  G.color = C.marble.map((v) => v * 0.82); G.mode = 1;
  G.box(M.stone, 0, (dz0 + dz1) / 2, 9.5, (dz1 - dz0) / 2, yW - 1.5, deckY);
  A.pave(G, M, 0, (dz0 + dz1) / 2, 9.2, (dz1 - dz0) / 2 - 0.3, { y: deckY + 0.02, mode: 0, skirt: 0.1 });
  A.railing(G, M, [[-3.5, deckY, dz1 - 0.25], [-9.2, deckY, dz1 - 0.25], [-9.2, deckY, dz0]], { style: 'wood', color: C.red });
  A.railing(G, M, [[3.5, deckY, dz1 - 0.25], [9.2, deckY, dz1 - 0.25], [9.2, deckY, dz0]], { style: 'wood', color: C.red });
  A.steps(G, M, 0, dz1, 6, deckY - yW - 0.2, { dir: 1 });
  S.fpRect(0, (dz0 + dz1) / 2, 9.5, (dz1 - dz0) / 2, 'pier');
  // 曲桥：自月台两侧伸出，沿湖岸（凸岸）折行于水上，左端方亭、右端六角亭，两端回岸
  const landZ = (x) => { // 自湖心向岸（局部 -z）扫描，返回第一处陆地的局部 z
    for (let z = 60; z > -20; z -= 0.5) if (S.water(x, z) >= 0) return z;
    return null;
  };
  const zOff = (x) => { const v = [landZ(x - 2), landZ(x), landZ(x + 2)].filter((q) => q !== null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : 9; };
  const by = 1.25 + yW; // 桥面高出水面 1.25 m
  const zc = zOff(0);
  for (const sx of [-1, 1]) {
    const pat = [[14, 5], [18, 10], [25, 10], [29, 6], [35, 6], [39, 11], [46, 11]];
    const base = (x) => Math.max(zc, zOff(sx * x));
    const P = [[sx * 9.5, 12.5]];
    for (const [x, o] of pat) P.push([sx * x, base(x) + o]);
    const node = P[P.length - 1];
    const px = node[0] + sx * 4.5, pz = node[1];
    const tail = [[px + sx * 4.5, pz], [sx * 62, base(62) + 6]];
    const zl = zOff(sx * 68);
    tail.push([sx * 68, Math.min(base(62) + 6, zl + 4)]);
    tail.push([sx * 68, zl - 1.5]);
    A.flatBridge(G, M, P.concat([[px - sx * 3.2, pz]]), { y: by, w: 2.8, yWater: yW, rail: 'wood', railColor: C.red, posts: 'wood' });
    A.flatBridge(G, M, [[px + sx * 3.2, pz]].concat(tail), { y: by, w: 2.8, yWater: yW, rail: 'wood', railColor: C.red, posts: 'wood' });
    S.fpPath(P.concat(tail), 2, 'bridge');
    G.push(); G.sub(px, by - 0.05, pz, 0);
    // 亭台：石墩平台
    G.color = C.marble.map((v) => v * 0.8); G.mode = 1;
    G.box(M.stone, 0, 0, 3.6, 3.6, yW - by - 1.5, 0.05);
    G.pop();
    const pv = sx < 0
      ? pavCN({ name: '桥亭', sides: 4, R: 2.4, roof: 'xieshan', noPlatform: true }, { rng: S.rngFor('qiaoting' + sx), detail: S.det })
      : pavCN({ name: '桥亭', sides: 6, R: 2.3, noPlatform: true }, { rng: S.rngFor('qiaoting' + sx), detail: S.det });
    S.place(pv, px, by + 0.04, pz, 'S', { slots: [] });
    S.count++;
  }
  // 右岸临水小轩（ref3 右）：只在岸上有地时建
  {
    let xr = 30; while (xr < 64 && !S.dry(xr, zOff(xr) - 8, 7, 5)) xr += 2;
    if (xr < 64) S.bld(xr, zOff(xr) - 8, 'S', { name: '平安院', n: 3, mb: 3.4, d: 6.5, colH: 3.3, platH: 0.7, porch: 1.2, front: 'mixed', roof: 'xieshan', juan: true });
  }
  // 后院：山坡上的院落（ref3 中景）
  const bx = -6;
  S.wall([[bx - 3, -20], [bx - 20, -20], [bx - 20, -52], [bx + 20, -52], [bx + 20, -20], [bx + 3, -20]], { style: 'white', h: 3.0, t: 0.5 });
  S.gate(bx, -20, 'S', {});
  S.bld(bx, -42, 'S', { name: '平安院正殿', n: 5, mb: 3.4, d: 7.5, colH: 3.4, platH: 0.7, porch: 1.3, front: 'mixed', roof: 'xieshan', juan: true });
  S.bld(bx - 13, -31, 'E', { n: 3, mb: 3.2, d: 5.6, colH: 3.0, platH: 0.5, front: 'mixed', roof: 'yingshan', juan: true, plaque: false });
  S.bld(bx + 13, -31, 'W', { n: 3, mb: 3.2, d: 5.6, colH: 3.0, platH: 0.5, front: 'mixed', roof: 'yingshan', juan: true, plaque: false });
  S.pave(bx, -30, 8, 6, { mode: 0 });
  S.path(bx, -20, bx * 0.3, -9, 3);
  S.slot('specimen_tree', bx - 7, 0.05, -28, { size: 1.1, species: 'pine' });
  S.slot('specimen_tree', bx + 7, 0.05, -26, { size: 1.0, species: 'pine' });
  S.slot('specimen_tree', -16, 0.05, 6, { size: 1, species: 'willow' });
  S.slot('specimen_tree', 18, 0.05, 4, { size: 1, species: 'willow' });
  return S;
}

// ------------------------------------------------------------------ 后湖诸岛
function islandSite(engine, M, id, r, heading, extent) {
  // 自适应：在岛心附近找"离水最远"的陆地点作为院落中心（地形岸线调整后仍能落在岛上）。
  // waterSDF 在岛内并非欧氏距离，这里用 2 m 栅格的水点求真实最近距离。
  const s = L.NINE_ISLANDS.find((q) => q.id === id);
  const a = s.bearing * D2R;
  const c0 = [Math.sin(a) * r, -Math.cos(a) * r];
  const R = 48, M2 = 40, st = 2;
  const wet = [];
  for (let x = c0[0] - R - M2; x <= c0[0] + R + M2; x += st) for (let z = c0[1] - R - M2; z <= c0[1] + R + M2; z += st) if (waterSDF(x, z) < 0) wet.push(x, z);
  const want = Math.hypot(extent[0], extent[1]) + 3;
  let best = c0, bestScore = -1e9;
  for (let dx = -R; dx <= R; dx += 3) for (let dz = -R; dz <= R; dz += 3) {
    const x = c0[0] + dx, z = c0[1] + dz;
    if (Math.abs(x) < 132 && z > 106 && z < 250) continue; // 九州清晏主岛
    if (waterSDF(x, z) <= 0) continue;
    let own = true;
    for (const t of L.NINE_ISLANDS) if (t.id !== 1 && t.id !== id && Math.hypot(x - t.center[0], z - t.center[1]) < Math.hypot(x - s.center[0], z - s.center[1])) { own = false; break; }
    if (!own) continue;
    let d2 = 1e9;
    for (let i = 0; i < wet.length; i += 2) { const ex = wet[i] - x, ez = wet[i + 1] - z; const q = ex * ex + ez * ez; if (q < d2) d2 = q; }
    const d = Math.sqrt(d2);
    const sc = Math.min(d, want) - 0.05 * Math.hypot(dx, dz) - 0.5 * Math.max(0, heightAt(x, z) - L.GROUND - 1);
    if (sc > bestScore) { bestScore = sc; best = [x, z]; }
  }
  return new Site(engine, M, s.name, best, heading, extent);
}

function loueyue(engine, M) {
  // 镂月开云：纪恩堂（二色琉璃瓦）、牡丹台层台、御兰芬
  const S = islandSite(engine, M, 2, 172, 180, [32, 32]);
  S.bld(0, -6, 'S', { name: '纪恩堂', n: 5, mb: 3.8, d: 9, colH: 3.8, platH: 1.0, porch: 1.6, front: 'mixed', roof: 'xieshan', tile: C.tileYellow, glazed: true, ridgeColor: C.tileGreen, dougong: true, beasts: 3, gableColor: C.redDark });
  S.bld(0, -25, 'S', { name: '御兰芬', n: 5, mb: 3.4, d: 7, colH: 3.3, platH: 0.6, front: 'mixed', roof: 'yingshan', juan: true });
  for (const sx of [-1, 1]) S.bld(sx * 14.5, -12, sx < 0 ? 'E' : 'W', { n: 3, mb: 3.0, d: 5.6, colH: 3.1, platH: 0.5, front: 'mixed', roof: 'yingshan', juan: true, plaque: false });
  // 牡丹台：三层石砌花台
  const G = S.G;
  for (let k = 0; k < 3; k++) {
    const z0 = 5 + k * 5, hgt = 0.9 - k * 0.3, hw = 14 - k * 1.5;
    G.color = C.marble.map((v) => v * 0.8); G.mode = 1;
    G.box(M.stone, 0, z0 + 2.2, hw, 2.2, -0.3, hgt);
    G.color = [0.13, 0.10, 0.07]; G.mode = 0;
    G.box(M.dark, 0, z0 + 2.2, hw - 0.3, 1.9, hgt, hgt + 0.06, { sides: '' });
    for (let i = -3; i <= 3; i++) S.slot('planter', i * hw / 3.6, hgt + 0.06, z0 + 2.2, { size: 1, tag: 'peony', species: 'peony' });
  }
  S.fpRect(0, 12, 14, 8, 'paving');
  S.path(-16.5, 4, -16.5, 22, 2.2);
  S.path(16.5, 4, 16.5, 22, 2.2);
  S.wall([[-4, 27], [-21, 27], [-21, -31], [21, -31], [21, 27], [4, 27]], { style: 'white', h: 3.0, t: 0.5 });
  S.gate(0, 27, 'S', {});
  S.slot('specimen_tree', -10, 0.05, -16, { size: 1, species: 'pine' });
  S.slot('specimen_tree', 10, 0.05, -16, { size: 1, species: 'pine' });
  return S;
}

function tianran(engine, M) {
  // 天然图画：朗吟阁（临湖二层楼，面西）、竹薖楼、五福堂；竹丛
  const S = islandSite(engine, M, 3, 165, 270, [32, 32]);
  S.bld(0, 14, 'S', { name: '朗吟阁', lower: { n: 3, mb: 3.6, d: 8, colH: 3.6, platH: 0.8, porch: 1.4, front: 'mixed', back: 'windows' }, upper: { n: 3, mb: 3.6, d: 8, colH: 3.0, front: 'windows', back: 'windows', roof: 'xieshan', juan: true, sideWindows: true }, balcony: 1.1 }, 'tower');
  S.bld(-14, -12, 'S', { name: '竹薖楼', lower: { n: 5, mb: 3.4, d: 8, colH: 3.4, platH: 0.6, porch: 1.2, front: 'mixed', back: 'windows' }, upper: { n: 5, mb: 3.4, d: 8, colH: 2.9, front: 'windows', back: 'windows', roof: 'yingshan', juan: true }, balcony: 0.8 }, 'tower');
  S.bld(16, -10, 'S', { name: '五福堂', n: 5, mb: 3.6, d: 8, colH: 3.5, platH: 0.6, porch: 1.3, front: 'mixed', roof: 'xieshan', juan: true });
  S.corridor([[-4, -12], [4, -12]], { w: 2.4 });
  S.corridor([[6.5, 14], [24, 14], [24, 0]], { w: 2.4 });
  S.pave(2, 0, 12, 6, { mode: 2 });
  S.wall([[-30, 26], [-30, -26], [30, -26], [30, -2]], { style: 'white', h: 3.0, t: 0.5 });
  for (const [x, z] of [[-24, 6], [-22, 18], [-8, 24], [28, 20]]) S.slot('specimen_tree', x, 0.05, z, { size: 1, species: 'bamboo' });
  S.slot('rock', 4, 0.05, 2, { size: 2, tag: 'taihu' });
  return S;
}

function bitong(engine, M) {
  // 碧桐书院：前后三进，围墙，院中梧桐
  const S = islandSite(engine, M, 4, 168, 180, [26, 30]);
  S.bld(0, 22, 'S', { name: '碧桐书院', n: 3, mb: 3.8, d: 6.5, colH: 3.4, platH: 0.6, front: 'gate', back: 'gate', roof: 'yingshan', juan: true, steps: 'both' });
  S.bld(0, 2, 'S', { name: '碧桐书院正殿', n: 5, mb: 3.8, d: 9, colH: 3.7, platH: 0.7, porch: 1.5, front: 'mixed', back: 'windows', roof: 'xieshan', juan: true });
  S.bld(0, -18, 'S', { name: '后殿', n: 5, mb: 3.5, d: 7.5, colH: 3.4, platH: 0.6, porch: 1.3, front: 'mixed', roof: 'yingshan', juan: true });
  for (const sx of [-1, 1]) {
    S.corridor([[sx * 4, 22], [sx * 17, 22], [sx * 17, 2], [sx * 12.5, 2]], { w: 2.2, wallSide: sx });
    S.slot('specimen_tree', sx * 7, 0.05, 12, { size: 1.1, species: 'wutong' });
    S.slot('specimen_tree', sx * 9, 0.05, -9, { size: 0.9, species: 'wutong' });
  }
  S.pave(0, 12, 12, 6, { mode: 0 });
  S.pave(0, -8, 12, 4.5, { mode: 0 });
  S.wall([[-19, 23], [-19, -26], [19, -26], [19, 23]], { style: 'white', h: 3.2, t: 0.5 });
  S.path(0, 25, 0, 36, 3);
  S.slot('rock', -5, 0.05, -8, { size: 1.5, tag: 'taihu' });
  return S;
}

function ciyun(engine, M) {
  // 慈云普护：前殿、慈云普护殿、自鸣钟楼（六角三层）、龙王殿
  const S = islandSite(engine, M, 5, 168, 180, [30, 30]);
  S.bld(0, 18, 'S', { name: '慈云普护', n: 3, mb: 4.0, d: 7, colH: 3.6, platH: 0.7, front: 'mixed', back: 'mixed', roof: 'xieshan', juan: true, steps: 'both' });
  S.bld(0, -6, 'S', { name: '欢喜佛场', n: 5, mb: 3.8, d: 9, colH: 3.8, platH: 0.9, porch: 1.5, front: 'mixed', roof: 'xieshan', dougong: true, beasts: 3 });
  S.bld(20, 2, 'W', { name: '龙王殿', n: 3, mb: 3.6, d: 7, colH: 3.4, platH: 0.6, front: 'mixed', roof: 'xieshan', juan: true });
  // 自鸣钟楼：三层六角，逐层收分
  const G = S.G;
  G.push(); G.sub(-18, 0, 4, 0);
  let y = 0;
  for (let k = 0; k < 3; k++) {
    const R = 3.4 - k * 0.6;
    G.push(); G.sub(0, y, 0, 0);
    const r = A.pavilion(G, M, { sides: 6, R, colH: 3.4 - k * 0.3, platH: k === 0 ? 0.7 : 0.05, noPlatform: k > 0, bench: k === 0 ? false : true, roofH: k < 2 ? R * 0.35 : undefined, overhang: R * 0.35 + 0.5 });
    G.pop();
    if (k === 0) { G.color = C.white; G.mode = 0; }
    y = r.eaveY + (k < 2 ? 0.35 : 0) - 0.2;
    if (k < 2) {
      // 上层楼板与白墙鼓座
      G.color = C.white; G.mode = 0;
      G.cyl(M.plaster, 0, 0, y - 1.0, y, R - 0.4, R - 0.5, 6, { top: true });
    }
  }
  G.pop();
  S.fpRect(-18, 4, 5, 5);
  S.slot('plaque', -18, 4.2, 4 + 3.4, { size: 1.2, text: '自鸣钟' });
  S.count++;
  S.pave(0, 6, 14, 5, { mode: 0 });
  S.wall([[-3, 23], [-28, 23], [-28, -20], [28, -20], [28, 23], [3, 23]], { style: 'white', h: 3.0, t: 0.5 });
  S.slot('urn', 0, 0.9, 1.2, { size: 1.0, tag: 'censer' });
  for (const sx of [-1, 1]) S.slot('specimen_tree', sx * 10, 0.05, 10, { size: 1, species: 'pine' });
  return S;
}

function xinghua(engine, M) {
  // 杏花春馆：村舍式 —— 土墙小屋、矮石墙、井亭、菜圃、杏林
  const S = islandSite(engine, M, 7, 168, 180, [32, 30]);
  const rng = engine.rng('xinghua');
  S.bld(0, -14, 'S', { name: '杏花春馆', n: 5, mb: 3.4, d: 7, colH: 3.3, platH: 0.5, porch: 1.2, front: 'mixed', roof: 'yingshan', juan: true, colColor: C.wood.map((v) => v * 2) });
  const cottages = [[-18, -2, 'E'], [-14, 14, 'S'], [16, 6, 'W'], [20, -14, 'S'], [4, 18, 'S']];
  for (const [x, z, f] of cottages) {
    S.bld(x + (rng.next() - 0.5) * 2, z + (rng.next() - 0.5) * 2, f, { n: 3, mb: 3.0 + rng.next() * 0.5, d: 5.2, colH: 2.8, platH: 0.3, front: rng.next() < 0.5 ? 'windows' : 'mixed', window: 'zhizhai', roof: 'yingshan', colColor: [0.12, 0.07, 0.04], panelColor: [0.14, 0.09, 0.05], plaque: false, steps: 'none', queti: false });
  }
  // 井亭
  S.bld(-2, 4, 'S', { sides: 4, R: 1.5, colH: 2.6, platH: 0.3, roof: 'xieshan', colColor: [0.12, 0.07, 0.04], bench: false }, 'pav');
  // 菜圃（田畦，flora 读取 slot）
  for (let i = 0; i < 4; i++) S.slot('planter', 8 + i * 3.2, 0.02, 24, { size: 3, tag: 'vegetable_bed', species: 'vegetable' });
  S.wall([[-30, 28], [-30, -26], [30, -26], [30, 28], [6, 28]], { style: 'rubble', h: 1.6, t: 0.5 });
  for (let i = 0; i < 10; i++) S.slot('specimen_tree', -26 + rng.next() * 52, 0.05, -22 + rng.next() * 46, { size: 0.8 + rng.next() * 0.4, species: 'apricot' });
  return S;
}

function tantan(engine, M) {
  // 坦坦荡荡：金鱼池 —— 石砌方池，池中知鱼亭，北素心堂，三面游廊
  const S = islandSite(engine, M, 8, 168, 180, [30, 32]);
  const G = S.G;
  const pw = 13, pd = 9, pz = 2, depth = 1.3;
  // 池壁与池底（池水面由本模块给出简单静水面）
  G.color = C.marble.map((v) => v * 0.75); G.mode = 1;
  for (const [x, z, hx, hz] of [[0, pz - pd, pw + 0.6, 0.3], [0, pz + pd, pw + 0.6, 0.3], [-pw, pz, 0.3, pd], [pw, pz, 0.3, pd]]) G.box(M.stone, x, z, hx, hz, -depth - 0.2, 0.25);
  // 内壁（朝池内）
  G.color = C.stoneGray.map((v) => v * 0.7); G.mode = 0;
  A.pave(G, M, 0, pz, pw - 0.3, pd - 0.3, { y: -depth, mode: 2, color: [0.08, 0.08, 0.07], skirt: 0.1 });
  for (const [a, b, out] of [
    [[-pw + 0.3, pz - pd + 0.3], [pw - 0.3, pz - pd + 0.3], [0, 0, 1]], [[pw - 0.3, pz + pd - 0.3], [-pw + 0.3, pz + pd - 0.3], [0, 0, -1]],
    [[-pw + 0.3, pz + pd - 0.3], [-pw + 0.3, pz - pd + 0.3], [1, 0, 0]], [[pw - 0.3, pz - pd + 0.3], [pw - 0.3, pz + pd - 0.3], [-1, 0, 0]]]) {
    G.color = C.stoneGray.map((v) => v * 0.7);
    // eslint-disable-next-line no-unused-vars
    const q = [[a[0], -depth, a[1]], [b[0], -depth, b[1]], [b[0], 0.25, b[1]], [a[0], 0.25, a[1]]];
    quadOutLocal(G, M.stone, q, out);
  }
  A.railing(G, M, [[-pw, 0.25, pz - pd], [pw, 0.25, pz - pd], [pw, 0.25, pz + pd], [-pw, 0.25, pz + pd], [-pw, 0.25, pz - pd]], { style: 'stone', h: 0.85 });
  S.fpRect(0, pz, pw + 0.6, pd + 0.6, 'pond');
  S.engine.registry.jiuzhouPonds = (S.engine.registry.jiuzhouPonds || []).concat([{ center: S.w(0, pz), half: [pw - 0.3, pd - 0.3], rotY: S.rotY, y: S.level + 0.06, site: S.name }]);
  S.pond = { x: 0, z: pz, hx: pw - 0.3, hz: pd - 0.3, y: 0.06 };
  // 池中知鱼亭（石台 + 平桥）
  G.push(); G.sub(0, 0, pz, 0);
  G.color = C.marble.map((v) => v * 0.8); G.mode = 1;
  G.box(M.stone, 0, 0, 3.2, 3.2, -depth, 0.3);
  G.pop();
  S.place(pavCN({ name: '知鱼亭', sides: 4, R: 2.1, noPlatform: true }, { rng: S.rngFor('zhiyu'), detail: S.det }), 0, 0.31, pz, 'S', { slots: [] });
  A.flatBridge(G, M, [[0, pz - pd - 0.2], [0, pz - 3.3]], { y: 0.3, w: 1.8, yWater: -depth, rail: 'stone' });
  S.count++;
  // 素心堂（北）、光风霁月（南门殿）、东西游廊
  S.bld(0, -16, 'S', { name: '素心堂', n: 5, mb: 3.8, d: 8.5, colH: 3.7, platH: 0.7, porch: 1.5, front: 'mixed', roof: 'xieshan', juan: true });
  S.bld(0, 20, 'S', { name: '光风霁月', n: 5, mb: 3.6, d: 7.5, colH: 3.5, platH: 0.6, porch: 1.3, front: 'mixed', back: 'mixed', roof: 'xieshan', juan: true, steps: 'both' });
  for (const sx of [-1, 1]) {
    S.corridor([[sx * 9.5, -16], [sx * 17, -16], [sx * 17, 20], [sx * 11, 20]], { w: 2.4, wallSide: sx });
  }
  S.pave(0, -8.5, 14, 1.6, { mode: 1 });
  S.wall([[-4, 26], [-21, 26], [-21, -24], [21, -24], [21, 26], [4, 26]], { style: 'white', h: 3.0, t: 0.5 });
  S.slot('specimen_tree', -7, 0.05, -8.5, { size: 0.8, species: 'crabapple' });
  S.slot('specimen_tree', 7, 0.05, -8.5, { size: 0.8, species: 'crabapple' });
  return S;
}

function rugu(engine, M) {
  // 茹古涵今：方院，中央韶景轩（方殿），北茂育斋（楼），两侧回廊
  const S = islandSite(engine, M, 9, 170, 180, [21, 22]);
  S.bld(0, 1, 'S', { name: '韶景轩', n: 3, mb: 4.2, dec: 0.95, d: 12, depthN: 4, colH: 3.9, platH: 0.9, porch: 1.5, backPorch: 1.5, front: 'mixed', back: 'mixed', roof: 'xieshan', steps: 'both', sideWindows: true });
  S.bld(0, -15, 'S', { name: '茂育斋', lower: { n: 5, mb: 3.0, d: 6.5, colH: 3.2, platH: 0.5, front: 'mixed', back: 'windows' }, upper: { n: 5, mb: 3.0, d: 6.5, colH: 2.8, front: 'windows', back: 'windows', roof: 'yingshan', juan: true }, balcony: 0.7 }, 'tower');
  S.bld(0, 17, 'S', { name: '茹古涵今', n: 3, mb: 3.6, d: 5.6, colH: 3.2, platH: 0.5, front: 'gate', back: 'gate', roof: 'yingshan', juan: true, steps: 'both' });
  for (const sx of [-1, 1]) S.corridor([[sx * 5.8, 17], [sx * 15.5, 17], [sx * 15.5, -15], [sx * 11.5, -15]], { w: 2.2, wallSide: sx });
  S.pave(0, 10.5, 10, 2.5, { mode: 0 });
  S.wall([[-17, 18], [-17, -20], [17, -20], [17, 18]], { style: 'white', h: 3.2, t: 0.5 });
  S.path(0, 19, 0, 26, 3);
  for (const sx of [-1, 1]) S.slot('specimen_tree', sx * 10.5, 0.05, 3, { size: 0.9, species: 'pine' });
  return S;
}

function quadOutLocal(G, mat, q, out) {
  // 与 roof.quadOut 相同（避免循环依赖）
  const [a, b, c] = q;
  const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
  const d = n[0] * out[0] + n[1] * out[1] + n[2] * out[2];
  const uv = q.map((p) => [p[0] + p[2], p[1]]);
  if (d >= 0) G.quad(mat, q[0], q[1], q[2], q[3], uv); else G.quad(mat, q[3], q[2], q[1], q[0], [uv[3], uv[2], uv[1], uv[0]]);
}

// ------------------------------------------------------------------ 岛间桥
/** 在世界点 a→b 的连线上寻找水段，若有则架桥（石拱桥或平桥） */
function bridgeAcross(engine, M, G, a, b, kind = 'arch', groups = []) {
  const n = 160;
  let i0 = -1, i1 = -1;
  for (let i = 0; i <= n; i++) {
    const x = a[0] + (b[0] - a[0]) * (i / n), z = a[1] + (b[1] - a[1]) * (i / n);
    if (waterSDF(x, z) < 0) { if (i0 < 0) i0 = i; i1 = i; } else if (i0 >= 0) break;
  }
  if (i0 < 0) return false;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const t0 = i0 / n, t1 = i1 / n;
  const wlen = (t1 - t0) * len;
  if (wlen > 32 || wlen < 2) return false;
  const tm = (t0 + t1) / 2;
  const cx = a[0] + (b[0] - a[0]) * tm, cz = a[1] + (b[1] - a[1]) * tm;
  const ang = Math.atan2(b[0] - a[0], b[1] - a[1]);
  // 两端地面高度
  const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
  const L2 = wlen + 10;
  const ya = heightAt(cx - ux * L2 / 2, cz - uz * L2 / 2), yb = heightAt(cx + ux * L2 / 2, cz + uz * L2 / 2);
  const y0 = Math.max(Math.min(ya, yb), L.WATER_LEVEL + 0.6);
  G.frame(cx, y0, cz, ang);
  if (kind === 'arch' && wlen < 24) {
    const grp = ARCH.buildBridge({ type: 'arch1', span: L2, width: 4.2, waterY: L.WATER_LEVEL - y0, material: 'marble', detail: engine.quality.detail, rng: engine.rng('br' + cx) });
    grp.position.set(cx, y0, cz); grp.rotation.y = Math.atan2(-uz, ux);
    groups.push(grp);
  } else A.flatBridge(G, M, [[0, -L2 / 2], [0, L2 / 2]], { y: Math.max(0.4, 1.2 - (y0 - L.WATER_LEVEL)), w: 3.0, yWater: L.WATER_LEVEL - y0, rail: 'wood', posts: 'stone' });
  engine.footprints.addPath([[cx - ux * L2 / 2, cz - uz * L2 / 2], [cx + ux * L2 / 2, cz + uz * L2 / 2]], 2.6, 'bridge');
  return true;
}

function bridges(engine, M) {
  const G = new Geo();
  const groups = [];
  const isl = L.NINE_ISLANDS;
  let n = 0;
  // 环上相邻两岛：在两岛方位角之间的中点处横跨水道
  const order = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let k = 0; k < order.length; k++) {
    if (order[k] === 5 || order[k] === 6) continue; // 5–6、6–7 之间由上下天光曲桥连通
    const A1 = isl.find((s) => s.id === order[k]), B1 = isl.find((s) => s.id === order[(k + 1) % order.length]);
    let b0 = A1.bearing, b1 = B1.bearing;
    let d = ((b1 - b0 + 540) % 360) - 180;
    const mid = b0 + d / 2;
    const r = 150;
    for (const rr of [r, r + 18, r - 14]) {
      const p0 = [Math.sin((mid - 14) * D2R) * rr, -Math.cos((mid - 14) * D2R) * rr];
      const p1 = [Math.sin((mid + 14) * D2R) * rr, -Math.cos((mid + 14) * D2R) * rr];
      if (bridgeAcross(engine, M, G, p0, p1, (k % 2) ? 'flat' : 'arch', groups)) { n++; break; }
    }
  }
  // 正大光明 → 前湖东西两岸 → 九州清晏（前湖两侧的桥若有水道）
  for (const sx of [-1, 1]) {
    if (bridgeAcross(engine, M, G, [sx * 105, 262], [sx * 105, 232], 'arch', groups)) n++;
  }
  return { G, n, groups };
}

// ------------------------------------------------------------------ 坦坦荡荡池水（简易静水面）
function pondWater(engine) {
  const ponds = engine.registry.jiuzhouPonds || [];
  const out = [];
  for (const p of ponds) {
    const g = new THREE.PlaneGeometry(p.half[0] * 2, p.half[1] * 2).rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.018, 0.04, 0.038), roughness: 0.06, metalness: 0.0 });
    m.name = 'jz_pond';
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(p.center[0], p.y, p.center[1]);
    mesh.rotation.y = p.rotY;
    out.push(mesh);
  }
  return out;
}

function triCount(o) {
  let t = 0;
  o.traverse((m) => { if (m.isMesh && m.geometry) { const g = m.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  return t;
}

// ------------------------------------------------------------------ 入口
export function buildSites(engine, M) {
  const sites = [];
  const fns = [zhengda, jiuzhouQingyan, shangxia, loueyue, tianran, bitong, ciyun, xinghua, tantan, rugu];
  let tris = 0, meshes = 0, buildings = 0;
  const reg = (engine.registry.jiuzhou = { sites: {} });
  for (const fn of fns) {
    let S;
    try { S = fn(engine, M); } catch (e) { console.error(`[jiuzhou] 景区 ${fn.name} 构建失败:`, e.stack || e); continue; }
    sites.push(S);
    reg.sites[S.name] = { origin: S.origin, heading: S.heading, level: S.level };
    buildings += S.count;
    for (const m of S.meshes()) { tris += triCount(m); engine.add(m, { castShadow: true, receiveShadow: true }); meshes++; }
  }
  const br = bridges(engine, M);
  for (const m of br.G.meshes('jz:bridges').concat(br.groups.length ? [ARCH.mergeByMaterial(br.groups, { name: 'jz:bridges:arch' })] : [])) { tris += triCount(m); engine.add(m, { castShadow: true, receiveShadow: true }); meshes++; }
  for (const m of pondWater(engine)) { engine.add(m, { castShadow: false, receiveShadow: true }); meshes++; }
  reg.bridges = br.n;
  return { sites: sites.length, buildings, tris, meshes };
}
