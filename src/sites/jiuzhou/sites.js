import { approach, dryEnd } from '../../arch-cn/approach.js';
// 九州景区布局：各院落的建筑位置/尺寸/屋顶/朝向，铺装、围墙、踏道、桥；登记 footprints 与 slots。
// 局部坐标：每个景区以其锚点为原点、正面朝 +Z（heading 180 时 +Z = 南，+X = 东）。
// 依据：《圆明园四十景图》（refs/ref1–3）、ART_BIBLE；尺度为近似值。归属：jiuzhou。
import * as THREE from 'three';
import * as L from '../../world/layout.js';
import * as HF from '../../world/heightfield.js';
const { heightAt, waterSDF } = HF;
import { Geo } from './geo.js';
import { C } from './materials.js';
import * as ARCH from '../../arch-cn/index.js';
import { hallCN, towerCN, pavCN, hexTowerCN } from './archcn.js';
import { Ground } from './ground.js';
import { box } from '../../arch-cn/geom.js';
import { SHOTS } from '../../world/shots.js';
import { installCloseups, registerArchBridge } from './closeup.js';

// 近景镜头（1–3）的机位与视锥：只有离某个近景机位 < 320 m 且落在其水平视锥（半角 + 18° 余量）内的建筑
// 才用近景 LOD；其余（远处、或在机位身后/画外）用 arch-cn 的远景 LOD。
const NEAR_CAMS = SHOTS.filter((s) => s.id <= 3).map((s) => {
  const dx = s.target[0] - s.pos[0], dz = s.target[2] - s.pos[2], l = Math.hypot(dx, dz) || 1;
  const half = Math.atan(Math.tan(((s.fov || 45) * Math.PI) / 360) * (1672 / 941)) + 18 * Math.PI / 180;
  return { p: s.pos, d: [dx / l, dz / l], cos: Math.cos(half) };
});

/** 世界点 (wx, wz) 的 LOD 参数 */
function lodFor(wx, wz, det) {
  for (const c of NEAR_CAMS) {
    const ex = wx - c.p[0], ez = wz - c.p[2], d = Math.hypot(ex, ez);
    if (d > 320) continue;
    if (d < 45 || (ex * c.d[0] + ez * c.d[1]) / d > c.cos) return { lod: 'near', detail: det };
  }
  return { lod: 'far', detail: Math.min(det, 0.4) };
}

const ROT = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };
const D2R = Math.PI / 180;

// ------------------------------------------------------------------ 景区上下文
class Site {
  constructor(engine, M, name, origin, heading, extent) {
    this.engine = engine; this.M = M; this.name = name;
    this.origin = origin; this.heading = heading; this.rotY = L.headingToRotY(heading);
    this.G = new Geo();
    this.det = engine.quality.detail;
    // r6 补：模块近景测试（?world=1）里 far 标记的建筑仍用近景 LOD，便于贴近检查
    this.nearAll = !!engine.params?.get?.('world');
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
    this.gd = new Ground(this);
    // 地面小品（栏杆、石栏、木柱）的细节按景区中心的 LOD
    const LS = this.lodAt(origin[0], origin[1]);
    this.gd.det = LS.detail; this.gd.lod = LS.lod;
  }
  /** 景区局部坐标下生成的 Group → 放到景区坐标系 */
  local(grp) { grp.position.set(this.origin[0], this.level, this.origin[1]); grp.rotation.y = this.rotY; grp.updateMatrixWorld(true); return grp; }
  /** 局部朝向（'S'|'N'|'E'|'W' 或弧度）→ 弧度 */
  rot(face) { return typeof face === 'number' ? face : ROT[face]; }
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
  /** 局部 x 处、z ∈ [za, zb] 内的水段 [z 北, z 南]（无水返回 null） */
  waterSpanAt(x, za, zb) {
    let a = null, b = null;
    for (let z = za; z <= zb; z += 0.25) if (this.water(x, z) < 0) { if (a === null) a = z; b = z; }
    return a === null ? null : [a, b];
  }
  /** 局部矩形（四角 + 中心）都在岸上 */
  dry(x, z, hx, hz, m = 0.5) { for (const [a, b] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (this.water(x + a * hx, z + b * hz) < m) return false; return true; }
  ground(x, z) { const [wx, wz] = this.w(x, z); return heightAt(wx, wz) - this.level; }

  // ---------------------------------------------------------------- 建筑（arch-cn）
  /** 世界位置处的 LOD 参数 */
  lodAt(wx, wz) { return lodFor(wx, wz, this.det); }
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
    // r6 补：spec.far 强制远景 LOD（只在中远景镜头里出现的补景建筑）
    const L0 = spec.far && !this.nearAll ? { lod: 'far', detail: Math.min(this.det, 0.4) } : this.lodAt(wx, wz);
    const opt = { rng: this.rngFor(`${spec.name || kind}:${x}:${z}`), ...L0 };
    const slots = spec.plaque === false ? (spec.slots || []) : ['plaque', ...(spec.slots || [])];
    let r;
    if (kind === 'pav') {
      const grp = pavCN(spec, opt);
      this.place(grp, x, spec.y || 0, z, face, { slots: spec.slots || [] });
      r = { plat: [spec.R + 1, spec.R + 1], eaveY: grp.userData.eaveY };
    } else if (kind === 'tower') {
      // 两层楼阁：arch-cn buildHall({ storeys: 2 })（下层 + 腰檐 + 平坐栏杆 + 上层）
      const grp = towerCN(spec, opt);
      this.place(grp, x, 0, z, face, { slots });
      const fp = grp.userData.footprint || { hw: 5, hd: 5 };
      r = { plat: [fp.hw, fp.hd], platH: spec.lower?.platH ?? 0.6, eaveY: grp.userData.eaveY, hd: (spec.lower?.d || 6) / 2 };
      if (spec.apron !== false) this.apronFor(grp, x, z, face);
    } else {
      // r4/r5：前廊殿的匾由 hallCN 挂到外檐（檐柱额枋正中），plaqueFront 为尺寸倍数
      const grp = hallCN(spec, opt);
      this.place(grp, x, 0, z, face, { slots });
      const fp = grp.userData.footprint || { hw: 5, hd: 5 };
      r = { plat: [fp.hw, fp.hd], platH: spec.platH ?? 0.6, eaveY: grp.userData.eaveY, hd: (spec.d || 6) / 2 };
      if (spec.apron !== false) this.apronFor(grp, x, z, face);
    }
    this.count++;
    return r;
  }
  /** 建筑台基四周的散水（由 arch-cn footprint 反推台基外缘：hw = 台基半宽 + 0.2，hd 含踏跺） */
  apronFor(grp, x, z, face) {
    const f = grp.userData.footprint;
    if (!f || !f.w) return;
    const px = f.hw - 0.2, pz = px - f.w / 2 + f.d / 2;
    if (px > 0.5 && pz > 0.5) this.gd.apron(x, z, px, pz, { rot: this.rot(face), w: px > 8 ? 0.9 : 0.65 });
  }
  /** 局部折线 → 世界三元组 [x, 地坪, z] */
  wpts(pts, y = 0) { return pts.map(([x, z]) => { const p = this.G.W([x, y, z]); return [p[0], p[1], p[2]]; }); }
  corridor(pts, o = {}) {
    const [wx, wz] = this.w(pts[0][0], pts[0][1]);
    const L0 = o.far && !this.nearAll ? { lod: 'far', detail: Math.min(this.det, 0.4) } : this.lodAt(wx, wz);
    // wallSide：廊背靠院墙时做单侧实墙廊（墙开什锦窗）。约定：sx > 0 的廊沿逆时针走，外侧 = 行进右侧
    const wall = o.wall || (o.wallSide ? (o.wallSide > 0 ? 'right' : 'left') : 'none');
    const grp = ARCH.buildCorridor(this.wpts(pts), { width: o.w ?? 2.4, height: o.h ?? 2.6, columnColor: o.red ? 'red' : 'green', seats: 'both', wall, back: !!o.back, rng: this.rngFor('corr' + pts[0]), ...L0 });
    grp.name = 'corridor';
    ARCH.footprintTo(this.engine, grp);
    this.groups.push(grp);
  }
  wall(pts, o = {}) {
    const style = o.style === 'rubble' ? 'tiger' : o.style || 'white';
    const P = o.closed ? pts.concat([pts[0]]) : pts;
    const [wx, wz] = this.w(P[0][0], P[0][1]);
    const grp = ARCH.buildWall(this.wpts(P), { style, height: o.h, thickness: o.t, detail: this.lodAt(wx, wz).detail, rng: this.rngFor('wall' + P[0]) });
    grp.name = 'wall';
    ARCH.footprintTo(this.engine, grp);
    this.groups.push(grp);
  }
  gate(x, z, face, o = {}) {
    const [wx, wz] = this.w(x, z);
    const grp = ARCH.buildGate({ type: 'chuihua', width: (o.w ?? 2.4) + 0.8, height: Math.max(3.0, (o.wallH ?? 3.0) + 0.1), rng: this.rngFor('gate' + x + z), ...this.lodAt(wx, wz) });
    grp.name = 'gate';
    this.place(grp, x, 0, z, face, { slots: [] });
  }
  /** 铺地：mode 0/3 方砖海墁、1 条砖、2 卵石花街 */
  pave(x, z, hx, hz, o = {}) {
    const kind = o.mode === 1 ? 'path' : o.mode === 2 ? 'pebble' : 'paving';
    this.gd.court(x, z, hx, hz, { y: o.y ?? 0.05, kind, curb: o.kerb ?? true, dirt: o.dirt ?? 0.22, ...(o.cell ? { cell: o.cell } : {}), ...(o.wear ? { wear: o.wear } : {}), ...(o.dirtMax ? { dirtMax: o.dirtMax } : {}) });
    this.fpRect(x, z, hx, hz, o.mode === 1 ? 'path' : 'paving');
  }
  /**
   * 甬路（中心条石 + 两侧条砖 + 牙子石），任意方向。
   * r6 补（director §8.1：正大光明中轴御路是院里最亮的一条）：宽路（≥ 6 m）中心条石原为汉白玉，反照率约为海墁的 3 倍，
   * 落在色调映射肩部，顶点积尘压 30% 在画面上几乎看不出；改为青白石（清代御路多用青白石），只在 o.slab 指定时用汉白玉
   */
  path(x0, z0, x1, z1, w = 3, o = {}) {
    this.gd.path(x0, z0, x1, z1, { w, y: o.y ?? 0.1, slab: o.slab || 'bluestone' });
    this.fpPath([[x0, z0], [x1, z1]], w / 2 + 0.3, 'path');
  }
  /** 孤植树：铺装院内带树池（pit），挂点 y = 池内土面 */
  tree(x, z, species, { size = 1, pit = false, round = false } = {}) {
    let y = 0.05;
    if (pit) y = this.gd.treePit(x, z, { s: species === 'pine' || species === 'baipi' ? 2.2 : 1.7, round });
    this.slot('specimen_tree', x, y, z, { size, species, tag: 'specimen_tree' });
  }
  meshes() {
    const out = this.G.meshes('jz:' + this.name);
    const gk = this.gd.finalize([this.origin[0], this.level, this.origin[1]], this.rotY);
    if (gk.children.length) { gk.updateMatrixWorld(true); this.groups.push(gk); }
    if (this.groups.length) {
      // r4（perf 请求）：按 128 m 世界格子分桶后再按材质合并，视锥 / 阴影级联剔除才能按块生效
      const CELL = 128, cells = new Map(), bb = new THREE.Box3(), c = new THREE.Vector3();
      for (const g of this.groups) {
        bb.setFromObject(g);
        if (bb.isEmpty()) c.set(this.origin[0], 0, this.origin[1]); else bb.getCenter(c);
        const key = `${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(g);
      }
      for (const [key, gs] of [...cells].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
        out.push(ARCH.mergeByMaterial(gs, { name: `jz:${this.name}:arch:${key}` }));
      }
    }
    return out;
  }
}

// ------------------------------------------------------------------ 通用院落
/** 四合院单元：正房 + 东西厢房 + 院墙 + 门。局部 (x, z) 为院子中心，face 为整体朝向（默认 'S'） */
function courtyard(S, x, z, { w = 22, d = 24, main = {}, side = {}, wallStyle = 'white', gateAt = 'S', sides = true, paveMode = 0, rock = true, tree = null, name = '' } = {}) {
  S.pave(x, z + 1, w / 2 - 1.2, d / 2 - 1.2, { mode: paveMode, y: 0.05 });
  const mainZ = z - d / 2 + 5.2;
  const mh = S.bld(x, mainZ, 'S', { n: 5, mb: 3.4, dec: 0.9, d: 7, colH: 3.3, platH: 0.55, porch: 1.3, front: 'mixed', roof: 'yingshan', juan: true, name: name + '正房', ...main });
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
  // 门 → 正房的十字甬路（条石），两侧院心对称放树池/盆景
  S.path(x, z + hd - 0.6, x, mainZ + mh.plat[1] - 0.2, 2.0, { y: 0.09 });
  if (sides) S.path(x - hw + 6.6, z + 2.5, x + hw - 6.6, z + 2.5, 1.6, { y: 0.085 });
  const rq = S.engine.rng(S.name + ':cy:' + x + ':' + z);
  const rs = rq.next() < 0.5 ? -1 : 1;
  if (rock) S.slot('rock', x + rs * 2.4, 0.05, z + 5 + rq.next() * 2, { size: 1.5, tag: 'taihu' });
  const zt = z + hd - 2.6;
  if (tree) S.tree(x - rs * 2.6, zt, tree, { pit: true });
  else if (rq.next() < 0.6) { const sp = rq.next() < 0.5 ? 'crabapple' : 'magnolia'; for (const sx of [-1, 1]) S.tree(x + sx * 2.6, zt, sp, { size: 0.8, pit: true, round: true }); }
  // 正房前一对盆景缸（props / flora 消费）
  for (const sx of [-1, 1]) S.slot('planter', x + sx * 2.8, 0.06, mainZ + mh.plat[1] + 0.8, { size: 0.8, tag: 'pot_tree', species: 'pomegranate' });
}

// ------------------------------------------------------------------ 岸线追踪
/**
 * 沿水体 SDF 的零等值线追踪岸线（局部坐标）：自 (x0, z0) 附近的岸点出发，朝 dir 方向步进 step，
 * 每步投影回零线；离开 box [x0,z0,x1,z1] 或长度超过 maxLen 即停。返回 [{x, z, nx, nz}]（n = 指向陆地的法线）。
 */
function traceShore(S, x0, z0, dir, { step = 1.2, maxLen = 120, box: bx } = {}) {
  const f = (x, z) => S.water(x, z);
  const grad = (x, z) => { const e = 0.35; const gx = (f(x + e, z) - f(x - e, z)) / (2 * e), gz = (f(x, z + e) - f(x, z - e)) / (2 * e); const l = Math.hypot(gx, gz) || 1; return [gx / l, gz / l]; };
  const proj = (x, z) => { for (let i = 0; i < 4; i++) { const v = f(x, z); if (Math.abs(v) < 0.02) break; const [gx, gz] = grad(x, z); x -= v * gx; z -= v * gz; } return [x, z]; };
  let [x, z] = proj(x0, z0);
  if (Math.abs(f(x, z)) > 0.3) return [];
  const out = [];
  let tPrev = dir;
  for (let len = 0; len <= maxLen; len += step) {
    const [gx, gz] = grad(x, z);
    out.push({ x, z, nx: gx, nz: gz });
    let t = [-gz, gx];
    if (t[0] * tPrev[0] + t[1] * tPrev[1] < 0) t = [gz, -gx];
    tPrev = t;
    let nx = x + t[0] * step, nz = z + t[1] * step;
    [nx, nz] = proj(nx, nz);
    if (Math.abs(f(nx, nz)) > 0.3) break;
    if (bx && (nx < bx[0] || nx > bx[2] || nz < bx[1] || nz > bx[3])) break;
    x = nx; z = nz;
  }
  return out;
}

// ------------------------------------------------------------------ 金水河
/**
 * 出入贤良门前的金水河（ref1 下方）：若 terrain 挖了东西向河道，则沿两岸追踪岸线，砌青石驳岸与压面石，
 * 压面石上立朱红竖棂木栏杆；中轴架一座宽石桥（arch-cn 单孔拱桥，低拱、无栏板，桥头与栏杆衔接），
 * 西段另架一座小平桥通值房。全部按岸线自适应，河道改线后无需改代码。
 */
function jinshui(S, zGate) {
  const zDa = L.DAGONGMEN.center[1] - S.origin[1];
  const z0 = zGate + 3, z1 = zDa - 6;
  // 中轴上的水段
  let zn = null, zs = null;
  for (let z = z0; z <= z1; z += 0.25) { if (S.water(0, z) < 0) { if (zn === null) zn = z; zs = z; } }
  if (zn === null || zs - zn < 1.5) return null;
  const yW = L.WATER_LEVEL - S.level;
  const XW = 45.2; // 宫门区院墙内（墙在 x = ±46）
  const box = [-XW, z0 - 2, XW, z1 + 2];
  const bw = 9; // 中轴桥宽
  // 两岸：北岸从 (0, zn) 起、南岸从 (0, zs) 起，分别向东西追踪
  const banks = [];
  for (const zb of [zn - 0.3, zs + 0.3]) {
    for (const dx of [-1, 1]) {
      const pts = traceShore(S, 0, zb, [dx, 0], { box, maxLen: 80, step: 1.0 });
      if (pts.length > 2) banks.push(pts);
    }
  }
  // 西段小平桥位置（若该处有窄水面）
  let wn = null, ws = null;
  for (let z = z0; z <= z1; z += 0.25) { if (S.water(-40, z) < 0) { if (wn === null) wn = z; ws = z; } }
  const west = wn !== null && ws - wn > 1 && ws - wn < 14;
  const G = S.gd;
  const railY = 0.08;
  for (const pts of banks) {
    // 驳岸：压面石沿岸线，墙身下到水下
    const line = pts.map((p) => [p.x + p.nx * 0.2, p.z + p.nz * 0.2]);
    G.bank(line, { yTop: railY, yBot: yW - 1.0, w: 0.6 });
    // 栏杆：桥头两侧留口
    const rail = pts.map((p) => [p.x + p.nx * 0.25, railY, p.z + p.nz * 0.25]).filter((p) => Math.abs(p[0]) > bw / 2 + 0.6 && (!west || Math.abs(p[0] + 40) > 2.0));
    const segs = [];
    let cur = [];
    for (const p of rail) { if (cur.length && Math.hypot(p[0] - cur[cur.length - 1][0], p[2] - cur[cur.length - 1][2]) > 2.5) { segs.push(cur); cur = []; } cur.push(p); }
    if (cur.length) segs.push(cur);
    for (const sg of segs) if (sg.length > 1) G.woodRail(sg, { color: 'red', pattern: 'slats', H: 1.05, sp: 1.6 });
    S.fpPath(line, 0.6, 'wall');
  }
  // 河道占地（water 据此剔除宫门区御河里的芦苇菖蒲：石砌御河不长水草）
  for (let x = -XW; x < XW; x += 6) {
    const a = S.waterSpanAt(x, z0, z1), b = S.waterSpanAt(x + 6, z0, z1);
    if (a && b) S.fpPath([[x, (a[0] + a[1]) / 2], [x + 6, (b[0] + b[1]) / 2]], Math.max(a[1] - a[0], b[1] - b[0]) / 2 + 0.6, 'river');
  }
  // 中轴石板御河桥（微拱、仰天石、分水尖桥墩、桥头抱鼓石）
  G.slabBridge(0, zn - 1.6, zs + 1.6, { w: bw, y0: railY, camber: 0.45, yBot: yW - 1.2, piers: 2, rail: true });
  S.fpPath([[0, zn - 2], [0, zs + 2]], bw / 2 + 0.5, 'bridge');
  // 西段小平桥（通西值房）
  if (west) {
    const sb = ARCH.buildBridge({ type: 'flat', span: ws - wn + 2.4, width: 2.6, deckY: 0.12, waterY: yW, material: 'bluestone', detail: S.det });
    sb.position.set(-40, 0, (wn + ws) / 2); sb.rotation.y = Math.PI / 2;
    const h2 = new THREE.Group(); h2.add(sb);
    S.groups.push(S.local(h2));
    S.fpPath([[-40, wn - 1.5], [-40, ws + 1.5]], 1.6, 'bridge');
  }
  // 院墙内河道南北岸的极值（铺地避开河道）
  let zMinN = zn, zMaxS = zs;
  for (let x = -XW; x <= XW; x += 3) { const sp = S.waterSpanAt(x, z0, z1); if (sp) { zMinN = Math.min(zMinN, sp[0]); zMaxS = Math.max(zMaxS, sp[1]); } }
  return { zn: zMinN, zs: zMaxS, zn0: zn, zs0: zs };
}

// ------------------------------------------------------------------ 正大光明、大宫门、勤政亲贤
function zhengda(engine, M) {
  const S = new Site(engine, M, '正大光明', L.ZHENGDA_GUANGMING.center, 180, [100, 80]);
  const det = S.det;
  // 正大光明殿：七开间单檐歇山，灰筒瓦，五踩斗拱，三出陛
  const hall = S.bld(0, 0, 'S', { name: '正大光明', n: 7, mb: 5.4, dec: 0.93, d: 15, colH: 5.3, platH: 1.6, porch: 2.4, front: 'mixed', back: 'windows', dougong: true, roof: 'xieshan', balustrade: true, steps: 'triple', beasts: 5, detail: det, paint: 0, plaqueFront: 1.25 });
  // 殿前月台香炉、铜鹤（props 消费）
  for (const sx of [-1, 1]) {
    S.slot('urn', sx * 7.5, hall.platH, hall.plat[1] - 1.2, { size: 1.4, tag: 'tripod' });
    S.slot('urn', sx * 13, hall.platH, hall.plat[1] - 1.0, { size: 1.0, tag: 'crane' });
  }
  // 殿前院落（ref1：院子窄、两侧有树）：东西配殿夹出中院，中院海墁 + 中轴御路 + 树池古松；
  // 配殿外侧到院墙是草地，成排白皮松、侧柏。
  const zc0 = hall.plat[1] + 4.0, zGate = 74;
  const CW = 25.5; // 中院半宽（到配殿前檐踏跺）
  // r6（director §8.1 镜头 1 第 2 条）：中院海墁是画面里最大的高亮块。顶点积尘整体压暗约 10%，1.5 m 尺度的
  // 斑驳色差加大；御路两侧各约 2 m 的行走旧痕；殿前月台脚下 8 m 由深到浅过渡到院心
  const zMid = (0 + zGate - 4.5) / 2;
  // 约 7 m 尺度的平滑值噪声（确定性哈希 + 双线性），做大块的新旧色差
  const h2 = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (x, z) => {
    const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
    const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    return (h2(i, j) * (1 - sx) + h2(i + 1, j) * sx) * (1 - sz) + (h2(i, j + 1) * (1 - sx) + h2(i + 1, j + 1) * sx) * sz;
  };
  const wear = (lx, lz, b) => {
    const zz = zMid + lz, ax = Math.abs(lx);
    const trail = Math.max(0, 1 - Math.abs(ax - 4.6) / 1.6);          // 御路（半宽 3.25 m）外侧的旧痕带
    const foot = Math.max(0, 1 - (zz - (zc0 - 4.0)) / 8.0);            // 月台前缘起 8 m
    const big = vn(lx / 7 + 3.1, zz / 7 + 1.7);
    return 0.17 + 0.16 * big * big + 0.08 * b + 0.15 * trail * (0.6 + 0.4 * b) + 0.14 * Math.min(1, foot);
  };
  S.pave(0, zMid, CW, (zGate - 4.5) / 2, { mode: 3, y: 0.04, cell: 1.5, wear });
  S.path(0, zc0 - 3.6, 0, zGate - 4, 6.5, { y: 0.1 });
  for (const sx of [-1, 1]) {
    // 东西配殿（五开间卷棚歇山，面向中院）
    S.bld(sx * 31.5, 38, sx < 0 ? 'E' : 'W', { name: sx < 0 ? '西配殿' : '东配殿', n: 5, mb: 3.6, dec: 0.94, d: 7.6, colH: 3.6, platH: 0.7, porch: 1.4, front: 'mixed', back: 'windows', roof: 'xieshan', juan: true });
    // 古松：r5 按 ref1 殿前院中心空出（海墁内不再种树），四株松移出海墁、并入配殿南侧两团树丛
    // （西团在西配殿以南贴院墙；东团压在东南角，避开镜头 1 看东配殿的视线）。配殿前一对铜鼎式香炉
    for (const [x, z] of sx < 0 ? [[38, 52], [28, 64]] : [[37.5, 68.5], [43.5, 53.5]]) S.tree(sx * x, z, 'pine', { size: 1.08 });
    S.slot('urn', sx * 22.5, 0.05, 38, { size: 0.9, tag: 'censer', face: sx < 0 ? 90 : -90 });
    // 配殿外侧草地：白皮松、侧柏成排（不铺地）。东侧南段（镜头 1 机位正南方，视线直落东配殿）不种，
    // 并登记 'clearing' 占地，让 vegetation 的院内随机填充也让开
    const row = sx < 0
      ? [[40.5, 8, 'baipi'], [40.5, 25, 'bai'], [41, 33, 'baipi'], [41, 45, 'bai'], [40.5, 57, 'baipi'], [33, 58, 'bai'], [40, 66, 'bai'], [32, 67, 'baipi']]
      : [[40.5, 8, 'baipi'], [41, 22, 'bai'], [42, 31, 'bai'], [43, 46, 'bai'], [42.5, 61, 'bai']];
    for (const [x, z, sp] of row) S.slot('specimen_tree', sx * x, 0.05, z, { size: sp === 'bai' ? 1.0 : 1.1, species: sp });
  }
  S.fpRect(33.5, 56, 6, 16, 'clearing');
  // 东西两侧的横向甬路（通两山游廊 / 值房、勤政亲贤）
  S.path(-44, zc0 + 2, -3.4, zc0 + 2, 2.4, { y: 0.09 });
  S.path(3.4, zc0 + 2, 44, zc0 + 2, 2.4, { y: 0.09 });
  for (const sx of [-1, 1]) for (const z of [30, 48, 62]) S.slot('lantern', sx * 5.5, 0.1, z, { size: 1, tag: 'stone_lantern' });
  // 殿两山接游廊，东接勤政亲贤
  S.corridor([[19.8, -3], [44, -3], [44, -16]], { w: 2.6, h: 2.8 });
  S.corridor([[-19.8, -3], [-40, -3]], { w: 2.6, h: 2.8 });
  // 寿山：殿后叠石与古松（rockery / vegetation）
  S.slot('rock', -10, 0.05, -20, { size: 4, tag: 'yellowstone' });
  S.slot('rock', 12, 0.05, -22, { size: 3, tag: 'yellowstone' });

  // 出入贤良门：五开间门殿 + 两侧朝房，虎皮石墙。r6：前出廊 1.8 m——原来门墙与檐柱平齐，4K 下是一整片红墙；
  // 门墙退到廊后，檐柱、额枋彩画和廊下阴影露出来（ref1 门殿是红柱、廊下门扇）。朝房、配房槛窗改绿边框（ref1）
  S.bld(0, zGate, 'S', { name: '出入贤良门', n: 5, mb: 4.6, dec: 0.9, d: 8, colH: 4.4, platH: 0.9, porch: 1.8, front: 'gate', back: 'gate', roof: 'xieshan', juan: true, steps: 'both', sideWalls: 'wall' });
  for (const sx of [-1, 1]) {
    S.bld(sx * 21.5, zGate + 0.5, 'S', { name: sx < 0 ? '西朝房' : '东朝房', n: 5, mb: 3.2, dec: 0.95, d: 6.4, colH: 3.3, platH: 0.45, front: 'windows', panelColor: C.green, roof: 'yingshan', plaque: false, steps: 'none' });
    if (sx < 0) { S.wall([[-30, zGate], [-46, zGate], [-46, 41.4]], { style: 'rubble', h: 3.4, t: 0.7 }); S.wall([[-46, 38.6], [-46, -48], [-22, -48]], { style: 'rubble', h: 3.4, t: 0.7 }); }
    else {
      S.wall([[30, zGate], [46, zGate], [46, 10]], { style: 'rubble', h: 3.4, t: 0.7 });
      S.wall([[46, 2], [46, -48], [22, -48]], { style: 'rubble', h: 3.4, t: 0.7 });
    }
    S.slot('lion', sx * 4.5, 0.05, zGate + 8, { size: 1.0, tag: 'lion' });
  }
  S.wall([[-22, -48], [22, -48]], { style: 'rubble', h: 3.4, t: 0.7 });

  // 金水河（terrain 在出入贤良门前开挖东西向河道时：两岸石驳岸压面 + 红色竖棂栏杆，中轴石桥）
  const river = jinshui(S, zGate);
  // 宫门前院（出入贤良门与大宫门之间）
  const zDa = L.DAGONGMEN.center[1] - L.ZHENGDA_GUANGMING.center[1];
  // 院子被金水河分成南北两段（无河时一整片）
  const spans = river ? [[zGate + 4.8, river.zn - 1.6], [river.zs + 1.6, zDa - 7]] : [[zGate + 4.8, zDa - 7]];
  for (const [za, zb] of spans) if (zb - za > 2) S.pave(0, (za + zb) / 2, 45.2, (zb - za) / 2, { mode: 3, y: 0.04 });
  const pspans = river ? [[zGate + 5, river.zn0 - 1.2], [river.zs0 + 1.2, zDa - 6]] : [[zGate + 5, zDa - 6]];
  for (const [za, zb] of pspans) if (zb - za > 1) S.path(0, za, 0, zb, 6.5, { y: 0.1 });
  for (const sx of [-1, 1]) {
    S.bld(sx * 34, (zGate + zDa) / 2 + 2, sx < 0 ? 'E' : 'W', { name: sx < 0 ? '西配房' : '东配房', n: 7, mb: 3.2, dec: 0.97, d: 6, colH: 3.2, platH: 0.45, front: 'windows', panelColor: C.green, roof: 'yingshan', plaque: false, steps: 'none' });
  }
  // 大宫门：五开间，红墙，石狮
  S.bld(0, zDa, 'S', { name: '大宫门', n: 5, mb: 5.0, dec: 0.92, d: 10, colH: 4.8, platH: 1.1, front: 'gate', back: 'gate', roof: 'xieshan', dougong: true, steps: 'both', sideWalls: 'wall', wallColor: C.wallRed, beasts: 3 });
  for (const sx of [-1, 1]) {
    // 红墙：金水河穿墙处断开（两端以墙垛收头），河道两侧墙脚有驳岸压面
    if (river) {
      const sp = S.waterSpanAt(sx * 46, zGate + 3, zDa - 6) || [river.zn0, river.zs0];
      const zr0 = sp[0] - 0.9, zr1 = sp[1] + 0.9;
      S.wall([[sx * 14, zDa], [sx * 46, zDa], [sx * 46, zr1]], { style: 'red', h: 4.2, t: 0.9 });
      S.wall([[sx * 46, zr0], [sx * 46, zGate + 1]], { style: 'red', h: 4.2, t: 0.9 });
    } else S.wall([[sx * 14, zDa], [sx * 46, zDa], [sx * 46, zGate + 1]], { style: 'red', h: 4.2, t: 0.9 });
    S.slot('lion', sx * 6.5, 0.05, zDa + 12, { size: 1.3, tag: 'lion' });
    S.slot('lantern', sx * 4.0, 0.1, zDa + 20, { size: 1, tag: 'stone_lantern' });
    // 门外东西朝房
    S.bld(sx * 30, zDa + 30, sx < 0 ? 'E' : 'W', { name: '外朝房', n: 9, mb: 3.2, dec: 0.98, d: 6, colH: 3.2, platH: 0.45, front: 'windows', panelColor: C.green, roof: 'yingshan', plaque: false, steps: 'none' });
  }
  S.pave(0, zDa + 30, 26, 22, { mode: 3, y: 0.04 });
  S.path(0, zDa + 7, 0, zDa + 52, 7.5, { y: 0.1 });
  // 大宫门外：一对旗杆（夹杆石）、南端红墙黄瓦一字影壁
  for (const sx of [-1, 1]) S.gd.flagpole(sx * 13, zDa + 17, { H: 15 });
  S.fpRect(-13, zDa + 17, 1.2, 1.2, 'flagpole'); S.fpRect(13, zDa + 17, 1.2, 1.2, 'flagpole');
  if (S.dry(0, zDa + 58, 15, 2)) {
    S.groups.push(S.local(S.gd.screen(0, zDa + 58, Math.PI, { w: 28, h: 6.2, t: 1.2, style: 'red' })));
    S.fpRect(0, zDa + 58, 15, 1.4, 'wall');
  }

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
  // 院落中心：layout 锚点向南 2.5 m（三进院落的几何中心）
  const S = new Site(engine, M, '九州清晏', [J.center[0], J.center[1] + 2.5], J.heading ?? 180, [95, 55]);
  // 中轴三进：圆明园殿 → 奉三无私殿 → 九州清晏殿
  const h1 = S.bld(0, 40, 'S', { name: '圆明园', n: 5, mb: 4.2, dec: 0.9, d: 10, colH: 4.2, platH: 0.9, porch: 1.6, front: 'mixed', back: 'windows', roof: 'xieshan', juan: true, steps: 'both' });
  const h2 = S.bld(0, 8, 'S', { name: '奉三无私', n: 7, mb: 4.3, dec: 0.92, d: 12, colH: 4.5, platH: 1.0, porch: 1.8, front: 'mixed', back: 'windows', roof: 'xieshan', juan: true, steps: 'both' });
  const h3 = S.bld(0, -31, 'S', { name: '九州清晏', n: 7, mb: 4.4, dec: 0.92, d: 13, colH: 4.6, platH: 1.0, porch: 1.8, backPorch: 1.8, front: 'mixed', back: 'mixed', roof: 'xieshan', juan: true, steps: 'front', beasts: 0, rearOpenBays:3,platformExtra:1.5 });
  // 早期七楹接三间后抱厦，北向观后湖。台明接缝退入主殿后廊，下屋面在主檐下收头。
  const rear = S.bld(0,-40.5,'N',{name:'九州清晏后抱厦',n:3,mb:4.4,dec:.92,d:6,
    colH:3.45,platH:1,porch:1.05,front:'mixed',back:'open',roof:'xieshan',juan:true,
    steps:'front',beasts:0,plaque:false,apron:false,attachedRear:1.5});
  S.engine.registry.jiuzhouAxis={hallBays:7,rearBays:3,backEdge: -40.5-rear.plat[1]};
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
    // 奉三无私殿前院心一对铜鼎（落在院内铺地上，踏跺前 1.6 m）
    S.slot('urn', sx * 5, 0.06, 8 + h2.plat[1] + 1.6, { size: 1.0, tag: 'tripod' });
    // 圆明园殿（九州清晏岛正门殿，面南临前湖码头）踏跺两侧石狮：主殿
    S.slot('lion', sx * 4.6, 0.06, 40 + h1.plat[1] + 0.9, { size: 1.1, tag: 'lion', main: true, building: '圆明园' });
    S.tree(sx * 14, 24, 'pine', { pit: true });
    S.tree(sx * 15, -12, 'pine', { pit: true });
    S.slot('lantern', sx * 3.5, 0.1, -12, { size: 0.8, tag: 'stone_lantern' });
  }
  // 南面（前湖）码头月台
  let zS = 48; while (zS < 75 && S.water(0, zS + 2) > 0.5) zS += 1;
  // r6 补（director §8.1 镜头 2 第 2 条：月台是一块空白亮地）：条砖整体积尘（aux.x +0.36…0.5，上限 0.68，逐格斑驳），
  // 中轴行走带与临水一侧再深一档；石栏做旧；台上一对太平缸、一对石灯（props 消费）
  const yM0 = h1.plat[1] + 40, hzM = (zS - yM0) / 2;
  S.pave(0, yM0 + hzM + 1, 14, hzM, { mode: 1, kerb: true, dirt: 0.35, dirtMax: 0.68, wear: (lx, lz, b) => 0.36 + 0.14 * b + 0.06 * Math.max(0, 1 - Math.abs(lx) / 3) + 0.05 * Math.max(0, lz / hzM) });
  const yWj = L.WATER_LEVEL - S.level;
  if (S.water(0, zS + 3) < 0) {
    S.gd.stoneRail([[-14, 0.06, zS + 0.5], [-3, 0.06, zS + 0.5]], { age: 0.3 }); S.gd.stoneRail([[3, 0.06, zS + 0.5], [14, 0.06, zS + 0.5]], { age: 0.3 });
    S.gd.steps(0, zS + 0.6, Math.PI, { w: 5, top: 0.06, bottom: yWj - 0.3 });
  }
  if (hzM > 2.5) for (const sx of [-1, 1]) {
    S.slot('urn', sx * 8.5, 0.06, yM0 + hzM + 1, { size: 1.0, tag: 'vat', kind: 'vat' });
    S.slot('lantern', sx * 4.2, 0.08, zS - 1.2, { size: 0.8, tag: 'stone_lantern' });
  }
  // r4：南面临水草坪（码头月台两侧）孤植：月台旁一对槐、外侧一对油松、近水一对垂柳；
  // 都在圆明园殿两山以外（|x| ≥ 21），镜头 2 自南俯视时不挡殿身
  for (const sx of [-1, 1]) {
    for (const [x, dz, sp, s] of [[21, -6, 'huai', 1.0], [33, -9, 'pine', 1.05], [27, -2.5, 'willow', 0.95]]) {
      const z = zS + dz;
      if (S.water(sx * x, z) > 3 && S.ground(sx * x, z) > -0.6) S.slot('specimen_tree', sx * x, S.ground(sx * x, z) + 0.02, z, { size: s, species: sp });
    }
  }
  // 北面（后湖）临水平台：九州清晏殿后
  let zN = -40; while (zN > -75 && S.water(0, zN - 2) > 0.5) zN -= 1;
  const zb = -40.5 - rear.plat[1];
  if (zb - zN > 3) {
    S.pave(0, (zb + zN) / 2, 22, (zb - zN) / 2, { mode: 0, kerb: true });
    S.gd.stoneRail([[-22, 0.06, zN + 0.3], [-3, 0.06, zN + 0.3]]);
    S.gd.stoneRail([[3, 0.06, zN + 0.3], [22, 0.06, zN + 0.3]]);
    S.gd.steps(0, zN, 0, { w: 5, top: 0.06, bottom: yWj - 0.3 });
  }
  // 东路：天地一家春（寝宫院落，2 × 3 个四合院）
  for (const [i, x] of [38, 59, 80].entries()) {
    // r6 补（三角形预算）：东路六院在镜头 2 里约 290 m，4K 下近景 / 远景 LOD 看不出差别（窄视角模拟 4K 像素密度核对过），
    // 改用远景 LOD，省下的三角形（模块 −270k）抵掉西路补景（+60k）
    const FF = { far: true };
    courtyard(S, x, 26, { w: 20, d: 24, name: '东路' + i, tree: i === 1 ? 'crabapple' : null, main: { ...FF }, side: { ...FF } });
    courtyard(S, x, -10, { w: 20, d: 26, name: '东路北' + i, main: { n: i === 1 ? 5 : 3, mb: 3.6, ...FF }, side: { ...FF }, tree: i === 0 ? 'magnolia' : null });
  }
  S.corridor([[28, -36], [90, -36]], { w: 2.2, h: 2.6 });
  // 西路：乐安和、清晖阁（楼）、怡情悦性
  S.bld(-46, 22, 'S', { name: '乐安和', n: 5, mb: 3.8, d: 9, colH: 3.7, platH: 0.7, porch: 1.5, front: 'mixed', roof: 'xieshan', juan: true });
  S.bld(-50, -22, 'S', { name: '清晖阁', lower: { n: 5, mb: 3.6, d: 9, colH: 3.6, platH: 0.7, porch: 1.4, front: 'mixed', back: 'windows' }, upper: { n: 5, mb: 3.6, d: 9, colH: 3.0, front: 'windows', back: 'windows', roof: 'xieshan', juan: true }, balcony: 0.9 }, 'tower');
  S.bld(-76, 18, 'S', { name: '怡情悦性', n: 3, mb: 3.6, d: 7, colH: 3.3, platH: 0.5, porch: 1.2, front: 'mixed', roof: 'yingshan', juan: true });
  S.bld(-74, -8, 'E', { name: '西配', n: 3, mb: 3.4, d: 6, colH: 3.1, platH: 0.45, front: 'mixed', roof: 'yingshan', juan: true, plaque: false });
  S.corridor([[-36, 22], [-28, 22], [-28, -22], [-38, -22]], { w: 2.4, h: 2.7 });
  S.pave(-46, 2, 13, 11, { mode: 2 });
  S.wall([[-88, 40], [-88, -44], [-36, -44]], { style: 'white', h: 3.0, t: 0.5 });
  // r6 补：南墙正中偏西开垂花门，对着墙外的临水轩
  S.wall([[-88, 40], [-64, 40]], { style: 'white', h: 3.0, t: 0.5 });
  S.wall([[-60, 40], [-34, 40]], { style: 'white', h: 3.0, t: 0.5 });
  S.gate(-62, 40, 'S', { w: 2.4, h: 2.8, wallH: 3.0 });
  S.slot('rock', -46, 0.05, 2, { size: 2.4, tag: 'taihu' });
  S.slot('specimen_tree', -60, 0.05, 2, { size: 1, species: 'pine' });
  // 西北临水小亭
  S.bld(-78, -46, 'S', { sides: 4, R: 2.2, roof: 'xieshan', name: '临水亭' }, 'pav');
  westCourts(S);
  return S;
}

/**
 * r6 补（director §8.1 镜头 2 第 2 条）：九州清晏西路原来只有四座殿和一座楼，镜头 2 里西半岛几乎都是树，
 * 屋顶连不成片（ref2"层层叠叠的屋顶从树冠间露出"）。补：院内南房 + 南游廊、西北配殿与后罩房、
 * 墙外西侧临水小院、南岸临水轩与方亭。镜头 2 离这里约 290 m，新增建筑一律用远景 LOD（far: true），
 * 三角形大头留给近景。
 */
function westCourts(S) {
  const F = { far: true, plaque: false };
  // 院内：南房（倒座，面北对怡情悦性）+ 前院铺地
  S.bld(-74, 33.5, 'N', { ...F, name: '西路南房', n: 5, mb: 3.3, d: 6, colH: 3.1, platH: 0.45, front: 'mixed', roof: 'yingshan', juan: true });
  S.pave(-75, 26.5, 8, 2.2, { mode: 1 });
  // 南游廊：自垂花门内东折，接西路原有的东廊
  S.corridor([[-58, 36], [-28, 36], [-28, 23.4]], { w: 2.4, h: 2.7, far: true });
  // 西北：西配殿（面东）+ 后罩房（面南，靠北墙）
  S.bld(-74, -30, 'E', { ...F, name: '西路西配北', n: 3, mb: 3.4, d: 6, colH: 3.1, platH: 0.45, front: 'mixed', roof: 'yingshan', juan: true });
  S.bld(-61, -39.5, 'S', { ...F, name: '西路后罩', n: 5, mb: 3.2, d: 5.4, colH: 3.0, platH: 0.4, front: 'mixed', roof: 'yingshan', juan: true });
  S.pave(-64, -31, 5, 4.5, { mode: 1 });
  // 墙外西侧临水小院（岸上有地才建；否则退成一座面西的临水殿）
  if (S.dry(-101, 2, 10.5, 12.5, 1.0)) {
    courtyard(S, -101, 2, { w: 19, d: 23, name: '西岸小院', main: { far: true, n: 5, mb: 3.1 }, side: { far: true }, rock: false });
  } else if (S.dry(-101, 2, 4.5, 9.5, 0.8)) {
    S.bld(-101, 2, 'W', { ...F, name: '西岸临水殿', n: 5, mb: 3.3, d: 7, colH: 3.2, platH: 0.6, porch: 1.2, front: 'mixed', roof: 'xieshan', juan: true });
  }
  // 南岸：临水轩（面南对前湖）+ 西端方亭
  const xs = -62;
  let zs = 44; while (zs < 70 && S.water(xs, zs + 1) > 1.2) zs += 0.5;
  const zx = Math.min(49, zs - 4.5);
  if (zx > 45 && S.dry(xs, zx, 8, 3.5, 0.6)) {
    S.bld(xs, zx, 'S', { far: true, name: '临湖轩', n: 5, mb: 3.4, d: 7, colH: 3.3, platH: 0.6, porch: 1.3, front: 'mixed', back: 'windows', roof: 'xieshan', juan: true });
    S.path(xs, 40.4, xs, zx - 4.2, 1.8, { y: 0.085 });
  }
  if (S.dry(-94, 47, 3, 3, 0.8)) S.bld(-94, 47, 'S', { far: true, sides: 4, R: 2.2, roof: 'xieshan', name: '西岸方亭', slots: [] }, 'pav');
  // 院内添几株树，屋顶从树间露出（vegetation 消费 specimen_tree）
  for (const [x, z, sp] of [[-82, 26, 'huai'], [-66, 25, 'crabapple'], [-80, -20, 'pine'], [-66, -22, 'baipi'], [-40, 33, 'magnolia']]) S.slot('specimen_tree', x, 0.05, z, { size: 1, species: sp });
  // 院外成团的松柳（ref2"松柳成团"）：临湖轩两侧、西岸小院南北；只在岸上且离水 ≥ 3 m 处
  for (const [x, z, sp, sz] of [[-75, 50, 'willow', 1.0], [-49, 51, 'willow', 0.95], [-82, 45, 'pine', 1.1], [-44, 45, 'pine', 1.05], [-104, 28, 'huai', 1.1], [-96, 30, 'pine', 1.0], [-105, -24, 'pine', 1.1], [-97, -28, 'huai', 1.0]]) {
    if (S.water(x, z) > 3) S.slot('specimen_tree', x, S.ground(x, z) + 0.02, z, { size: sz, species: sp });
  }
}

// ------------------------------------------------------------------ 上下天光
function shangxia(engine, M) {
  const SX = L.SHANGXIA_TIANGUANG;
  // 求岸线：自岛心向南（湖心）找第一处水面
  let zs = SX.center[1] - 30;
  while (zs < SX.center[1] + 40 && waterSDF(SX.center[0], zs) > 0) zs += 0.5;
  const S = new Site(engine, M, '上下天光', [SX.center[0], zs - 9], 180, [30, 20]);
  // ref3：楼阁压在水边——后半在岸上，前半与楼前平台一起架在水中木柱上（下层敞廊临水），
  // 平台两侧接曲桥：青石板桥面、白色檐板、朱红木柱入水、镂空彩色花栏；左方亭、右六角亭，两翼约 ±56 m 回岸。
  const gd = S.gd;
  const yW = L.WATER_LEVEL - S.level;
  const landZ = (x) => { // 自湖心向岸（局部 -z）扫描，返回第一处陆地的局部 z
    for (let z = 60; z > -20; z -= 0.5) if (S.water(x, z) >= 0) return z;
    return null;
  };
  const zOff = (x) => { const v = [landZ(x - 2), landZ(x), landZ(x + 2)].filter((q) => q !== null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : 9; };
  const by = Math.max(1.25 + yW, 0.02); // 桥面、平台面：高出水面约 1.25 m（≈ 岸上地坪）
  const zc = zOff(0);                  // 楼前岸线
  const tz = zc + 1.0;                 // 楼心：约一半压在水上
  const T = S.bld(0, tz, 'S', {
    name: '上下天光', apron: false,
    // r5：楼阁放大约 18%（ref3 楼阁画宽 19%，机位不动），两翼曲桥相应收窄
    lower: { n: 5, mb: 4.0, dec: 0.92, d: 12.5, colH: 4.6, platH: 0.16, porch: 1.9, front: 'doors', back: 'windows', sideWalls: 'windows', colColor: C.green, steps: 'none', panelColor: C.green },
    upper: { n: 5, mb: 4.0, dec: 0.92, d: 12.5, colH: 3.8, front: 'windows', back: 'windows', roof: 'xieshan', colColor: C.green, panelColor: C.green, sideWindows: true },
    waist: false, setback: 0, upperGallery: 1.2,
    platformExtra: 0.45, // r6：楼身石台基只出柱外 0.45 m，其余是木挑台
    balcony: 0.9, railStyle: 'xunzhang', railPattern: 'gui', railColors: { frame: 'marble', lattice: 'green', accent: 'marble' },
  }, 'tower');
  // 楼前（及楼身临水部分）木构平台。r6（director §8.1 镜头 3 第 3 条）：平台原比楼宽约 25%、浅灰方砖，
  // 读成"码头上的亭子"。改为面阔 + 每侧 1.5 m、木地板；楼身台基缩到柱外 0.45 m。
  // 前沿位置保持不变（按原台基出沿 1.38 m 补回），曲桥接口与两翼桥亭的位置不动
  const PLAT0 = 1.38, PLAT1 = 0.45;
  const halfW = T.plat[0] - 0.2 - PLAT1;           // 檐柱面阔之半
  const dHW = halfW + 1.5;
  const dz0 = zc - 2.5, dz1 = tz + T.plat[1] + 3.2 + (PLAT0 - PLAT1);
  gd.stiltDeck(0, (dz0 + dz1) / 2, dHW, (dz1 - dz0) / 2, { deckY: by, yW, postSp: 2.7, floor: 'wood' });
  S.fpRect(0, (dz0 + dz1) / 2, dHW + 0.5, (dz1 - dz0) / 2 + 0.5, 'pier');
  // r6：花栏棂格用 arch 第 5 轮新增的暖黄漆（ref3 曲桥花栏橙黄），原 'gold' 金属读成暖棕
  const railO = { frame: 'red', lattice: 'yellow', accent: 'green', pattern: 'wan', style: 'hua', height: 0.85, cell: 0.24, postSp: 1.7 };
  const zB = dz1 - 1.9;               // 曲桥接平台的位置（平台两侧、近前沿）
  const bw = 2.6;
  // 平台栏杆：前沿正中留口（下水踏跺），两侧接桥处留口
  const re = 0.12;
  for (const sx of [-1, 1]) {
    gd.railing([[sx * 1.9, by, dz1 - re], [sx * (dHW - re), by, dz1 - re], [sx * (dHW - re), by, zB + bw / 2 + 0.05]], railO);
    gd.railing([[sx * (dHW - re), by, zB - bw / 2 - 0.05], [sx * (dHW - re), by, zc + 0.5]], railO);
  }
  // r6：平台前沿栏杆内侧一列盆花（ref3 楼前平台沿栏摆盆景）：urn 挂点 tag 'hall'，flora 消费
  for (const sx of [-1, 1]) for (let x = 3.4; x < dHW - 1.0; x += 3.2) S.slot('urn', sx * x, by, dz1 - 0.75, { size: 1, tag: 'hall' });
  gd.woodStair(0, dz1 + 0.04, { w: 3.4, top: by, yW, rail: railO });
  S.fpRect(0, dz1 + 2.2, 2.2, 2.4, 'pier');
  // 曲桥：平台 → 桥亭 → 回岸
  const bridgeO = { w: bw, deckY: by, yW, rail: railO };
  const zig = (x0, x1, z0, nd, d = 2.6, a = 2.7) => { // 自 |x0| 到 |x1| 的折线：nd 个斜段（交替向岸 / 向湖），直段等长
    const sx = Math.sign(x1 - x0), span = Math.abs(x1 - x0);
    const s = (span - nd * d) / (nd + 1);
    const P = [[x0, z0]]; let x = x0, z = z0;
    for (let k = 0; k <= nd; k++) {
      x += sx * s; P.push([x, z]);
      if (k < nd) { x += sx * d; z += (k % 2 === 0 ? -a : a); P.push([x, Math.max(z, zOff(x) + 2.2)]); }
    }
    return P;
  };
  // r5：两翼收窄约 12%（桥亭 −40/+33 → −35/+29.5），ref3 桥亭在画面约 0.2 / 0.73；尾段仍回到原岸点
  const pavs = [{ sx: -1, x: -35, n: 3 }, { sx: 1, x: 29.5, n: 2 }];
  for (const { sx, x: px, n } of pavs) {
    const pz = Math.max(zB, zOff(px) + 5);
    const ph = 3.8;
    const P = zig(sx * dHW, px - sx * ph, zB, n);
    P[P.length - 1][1] = pz;
    // 尾段：亭 → 回岸
    let tail;
    if (sx < 0) {
      // 西尾：折向西南再向西，平接西岛东岸（x ≈ -64）
      let xl = -60; while (xl > -76 && S.water(xl, pz + 2.6) < 0) xl -= 0.5;
      tail = [[px - ph, pz], [-47, pz], [-50, pz + 2.6], [xl - 1.0, pz + 2.6]];
    } else {
      // 东尾：斜向东北回岸
      const xl = 51, zl = zOff(xl);
      tail = [[px + ph, pz], [40, pz], [43.5, pz - 3], [47, pz - 3], [xl, zl - 1.0]];
    }
    for (const pts of [P, tail]) {
      gd.stiltBridge(pts, bridgeO);
      S.fpPath(pts, bw / 2 + 0.4, 'bridge');
    }
    bridgeHead(S, tail[tail.length - 2], tail[tail.length - 1], by, bw);
    // 桥亭台（水上木构平台）+ 栏杆（东西接桥处留口）
    gd.stiltDeck(px, pz, ph, ph, { deckY: by, yW, postSp: 2.5 });
    S.fpRect(px, pz, ph + 0.4, ph + 0.4, 'pier');
    for (const sz of [-1, 1]) gd.railing([[px - ph + re, by, pz + sz * (bw / 2 + 0.05)], [px - ph + re, by, pz + sz * (ph - re)], [px + ph - re, by, pz + sz * (ph - re)], [px + ph - re, by, pz + sz * (bw / 2 + 0.05)]], railO);
    const pv = sx < 0
      ? pavCN({ name: '桥亭', sides: 4, R: 2.5, roof: 'xieshan', noPlatform: true, colH: 3.0 }, { rng: S.rngFor('qiaoting' + sx), detail: S.det })
      : pavCN({ name: '桥亭', sides: 6, R: 2.3, noPlatform: true, colH: 3.0 }, { rng: S.rngFor('qiaoting' + sx), detail: S.det });
    S.place(pv, px, by + 0.02, pz, 'S', { slots: [] });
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

/**
 * r4 桥头：曲桥落岸处的青石月台（压住桥面端头，向下砌到岸土以下）+ 顺桥向下的青石踏步（桥面高出岸上地坪时）。
 * a → e：桥最后一段（局部坐标），e 为桥端；deckY 桥面高；bw 桥宽
 */
function bridgeHead(S, a, e, deckY, bw) {
  const dx = e[0] - a[0], dz = e[1] - a[1], l = Math.hypot(dx, dz) || 1;
  const ux = dx / l, uz = dz / l;
  const rot = Math.atan2(-ux, -uz); // gd.at 的局部 -z = 桥的前进方向（朝岸）
  const LH = 1.4;                   // 月台半长（顺桥向）；r5 加长 0.5 m 容纳抱鼓石
  const cx = e[0] - ux * 0.3, cz = e[1] - uz * 0.3;
  const gAt = (t) => S.ground(e[0] + ux * t, e[1] + uz * t);
  const gMin = Math.min(gAt(-1), gAt(0), gAt(1.5));
  S.gd.plinth(cx, cz, bw / 2 + 0.45, LH, { y0: Math.min(gMin, deckY) - 0.6, y1: deckY + 0.03, rot, key: 'bluestone' });
  const sx = cx + ux * LH, sz = cz + uz * LH;
  const gFoot = S.ground(sx + ux * 1.2, sz + uz * 1.2);
  if (deckY + 0.03 - gFoot > 0.1) S.gd.steps(sx, sz, rot, { w: bw, top: deckY + 0.03, bottom: gFoot });
  // r5 望柱收头 + 抱鼓石（两侧栏杆端点：桥面中线两侧 bw/2 − 0.1）
  for (const sd of [-1, 1]) {
    const ox = -uz * sd * (bw / 2 - 0.1), oz = ux * sd * (bw / 2 - 0.1);
    S.gd.railEnd(e[0] + ox, deckY + 0.03, e[1] + oz, rot);
  }
  S.fpRect(cx + ux * 1.0, cz + uz * 1.0, 2.4, 2.6, 'stair');
}

// ------------------------------------------------------------------ 后湖诸岛
// 九州清晏主岛（layout 矩形外扩 12–15 m）：环岛院落不得落在其上
const MAIN_BB = (() => {
  const P = L.JIUZHOU_QINGYAN.island;
  const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
  return [Math.min(...xs) - 12, Math.min(...zs) - 14, Math.max(...xs) + 12, Math.max(...zs) + 15];
})();
function islandSite(engine, M, id, heading, extent) {
  // 自适应：在岛心附近找"离水最远"的陆地点作为院落中心（地形岸线调整后仍能落在岛上）。
  // waterSDF 在岛内并非欧氏距离，这里用 2 m 栅格的水点求真实最近距离。
  // 搜索起点 = layout.NINE_ISLANDS 的 center（导演改 bearing / r 后自动跟随；layout 未给 center 时按 r 185 推算）
  const s = L.NINE_ISLANDS.find((q) => q.id === id);
  const a = s.bearing * D2R;
  const c0 = s.center ? s.center.slice() : [Math.sin(a) * (s.r ?? 185), -Math.cos(a) * (s.r ?? 185)];
  // 坦坦荡荡：terrain 按同一算法挖了金鱼池（heightfield.tantanPond），院落中心直接取池心 −(0, 2)，保证池壁与池坑对齐
  if (id === 8 && typeof HF.tantanPond === 'function') {
    const P = HF.tantanPond();
    if (P) return new Site(engine, M, s.name, [P.center[0], P.center[1] - 2], heading, extent);
  }
  const R = 48, M2 = 40, st = 2;
  const wet = [];
  for (let x = c0[0] - R - M2; x <= c0[0] + R + M2; x += st) for (let z = c0[1] - R - M2; z <= c0[1] + R + M2; z += st) if (waterSDF(x, z) < 0) wet.push(x, z);
  const want = Math.hypot(extent[0], extent[1]) + 3;
  let best = c0, bestScore = -1e9;
  for (let dx = -R; dx <= R; dx += 3) for (let dz = -R; dz <= R; dz += 3) {
    const x = c0[0] + dx, z = c0[1] + dz;
    if (x > MAIN_BB[0] && x < MAIN_BB[2] && z > MAIN_BB[1] && z < MAIN_BB[3]) continue; // 九州清晏主岛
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
  const S = islandSite(engine, M, 2, 180, [32, 32]);
  S.bld(0, -6, 'S', { name: '纪恩堂', n: 5, mb: 3.8, d: 9, colH: 3.8, platH: 1.0, porch: 1.6, front: 'mixed', roof: 'xieshan', tile: C.tileYellow, glazed: true, ridgeColor: C.tileGreen, dougong: true, beasts: 3, gableColor: C.redDark });
  S.bld(0, -25, 'S', { name: '御兰芬', n: 5, mb: 3.4, d: 7, colH: 3.3, platH: 0.6, front: 'mixed', roof: 'yingshan', juan: true });
  for (const sx of [-1, 1]) S.bld(sx * 14.5, -12, sx < 0 ? 'E' : 'W', { n: 3, mb: 3.0, d: 5.6, colH: 3.1, platH: 0.5, front: 'mixed', roof: 'yingshan', juan: true, plaque: false });
  // 牡丹台：三层石砌花台
  for (let k = 0; k < 3; k++) {
    const z0 = 5 + k * 5, hgt = 0.9 - k * 0.3, hw = 14 - k * 1.5;
    S.gd.plinth(0, z0 + 2.2, hw, 2.2, { y0: -0.3, y1: hgt, key: 'marble' });
    S.gd.court(0, z0 + 2.2, hw - 0.3, 1.9, { y: hgt + 0.02, kind: 'pebble', curb: false, skirt: 0, dirt: 0.9 });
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
  const S = islandSite(engine, M, 3, 270, [32, 32]);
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
  const S = islandSite(engine, M, 4, 180, [26, 30]);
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
  const S = islandSite(engine, M, 5, 180, [30, 30]);
  S.bld(0, 18, 'S', { name: '慈云普护', n: 3, mb: 4.0, d: 7, colH: 3.6, platH: 0.7, front: 'mixed', back: 'mixed', roof: 'xieshan', juan: true, steps: 'both' });
  S.bld(0, -6, 'S', { name: '欢喜佛场', n: 5, mb: 3.8, d: 9, colH: 3.8, platH: 0.9, porch: 1.5, front: 'mixed', roof: 'xieshan', dougong: true, beasts: 3 });
  S.bld(20, 2, 'W', { name: '龙王殿', n: 3, mb: 3.6, d: 7, colH: 3.4, platH: 0.6, front: 'mixed', roof: 'xieshan', juan: true });
  // 自鸣钟楼：六角三层，逐层内收（r4）
  {
    const [wx, wz] = S.w(-18, 4);
    const L0 = S.lodAt(wx, wz);
    let grp = null;
    // arch-cn 第 4 轮 buildTower({ plan:'hex' })（多边形楼阁）；不可用时退回本模块的 hexTowerCN
    try {
      const g = ARCH.buildTower({ name: '自鸣钟', plan: 'hex', storeys: 3, size: 6.4, heights: [3.6, 3.0, 2.6], lower: 'closed', setback: [0.45, 0.45],
        balcony: { out: 0.5, pattern: 'wan', style: 'xunzhang' }, tiles: 'grey', painting: 'suzhi', columnColor: 'red', lattice: 'red',
        platform: { height: 0.7, material: 'bluestone', balustrade: false, steps: 'front' }, plaque: false, beasts: 0, rng: S.rngFor('自鸣钟'), ...L0 });
      if (g && g.userData?.footprint?.r) grp = g;
    } catch (e) { console.warn('[jiuzhou] buildTower(plan:hex) 不可用，改用 hexTowerCN：', e.message); }
    if (!grp) grp = hexTowerCN({ name: '自鸣钟', R: 3.0, heights: [3.6, 3.0, 2.6], setback: 0.45, platH: 0.7 }, { rng: S.rngFor('自鸣钟'), ...L0 });
    S.place(grp, -18, 0, 4, 'S', { slots: [] });
    S.count++;
  }
  S.pave(0, 7, 14, 6, { mode: 0 });
  // r5 院落铺装与小品：钟楼院方砖海墁（西接中院）、甬路、石灯、香炉、峰石；后院银杏对植
  S.pave(-19.4, 4, 5.2, 7.5, { mode: 0, dirt: 0.3 });
  S.path(-18, 11.6, -18, 17.5, 2.2);                       // 钟楼前踏跺 → 南侧草地小径
  S.path(14.2, 2, 15.6, 2, 2.4);                          // 中院 → 龙王殿踏跺
  for (const sx of [-1, 1]) {
    S.slot('lantern', -18 + sx * 3.6, 0.06, 10.2, { size: 0.85, tag: 'stone_lantern' });
    S.slot('lantern', sx * 6.5, 0.06, 4.5, { size: 0.9, tag: 'stone_lantern' });
    S.tree(sx * 14, -15, 'ginkgo', { size: 1.0 });
  }
  S.slot('urn', 0, 0.9, 1.2, { size: 1.0, tag: 'censer' });
  S.slot('urn', 12.2, 0.05, 2, { size: 0.8, tag: 'tripod', face: -90 });
  S.slot('rock', -24.6, 0.05, -1.5, { size: 1.6, tag: 'taihu' });
  S.slot('rock', 23.5, 0.05, 15, { size: 1.3, tag: 'taihu' });
  S.wall([[-3, 23], [-28, 23], [-28, -20], [28, -20], [28, 23], [3, 23]], { style: 'white', h: 3.0, t: 0.5 });
  for (const sx of [-1, 1]) S.tree(sx * 10, 9.5, 'pine', { size: 1, pit: true });
  S.slot('specimen_tree', -24, 0.05, 16.5, { size: 0.9, species: 'bai' });
  return S;
}

function xinghua(engine, M) {
  // 杏花春馆：村舍式 —— 土墙小屋、矮石墙、井亭、菜圃、杏林
  const S = islandSite(engine, M, 7, 180, [32, 30]);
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
  const S = islandSite(engine, M, 8, 180, [30, 32]);
  const gd = S.gd;
  const pw = 13, pd = 9, pz = 2;
  // 池底：terrain 挖到 tantanPond().floor；没有池坑时（旧地形）池底取 -1.3
  const P = typeof HF.tantanPond === 'function' ? HF.tantanPond() : null;
  const floor = P ? Math.max(-2.4, P.floor - S.level) : -1.3;
  const wl = Math.max(floor + 0.5, -0.55); // 池水面：低于池沿约 0.8 m
  // 池壁（青石条石墙 + 压面石），池底卵石
  gd.bank([[-pw, pz - pd], [pw, pz - pd], [pw, pz + pd], [-pw, pz + pd], [-pw, pz - pd]], { yTop: 0.25, yBot: floor - 0.2, w: 0.6, cope: 0.14 });
  gd.court(0, pz, pw - 0.3, pd - 0.3, { y: floor + 0.02, kind: 'pebble', curb: false, skirt: 0, dirt: 0.6 });
  // 池沿汉白玉栏杆（北面正中留口接平桥）
  const ry = 0.25;
  gd.stoneRail([[-1.2, ry, pz - pd], [-pw, ry, pz - pd], [-pw, ry, pz + pd], [pw, ry, pz + pd], [pw, ry, pz - pd], [1.2, ry, pz - pd]], { height: 0.85, drum: false });
  S.fpRect(0, pz, pw + 0.6, pd + 0.6, 'pond');
  const wc = S.w(0, pz);
  const corners = [[-pw + 0.3, pz - pd + 0.3], [pw - 0.3, pz - pd + 0.3], [pw - 0.3, pz + pd - 0.3], [-pw + 0.3, pz + pd - 0.3]].map(([x, z]) => S.w(x, z));
  S.engine.registry.jiuzhouPonds = (S.engine.registry.jiuzhouPonds || []).concat([{ center: wc, half: [pw - 0.3, pd - 0.3], rotY: S.rotY, y: S.level + wl, floor: S.level + floor, shape: corners, site: S.name }]);
  S.pond = { x: 0, z: pz, hx: pw - 0.3, hz: pd - 0.3, y: wl };
  // 池中知鱼亭：方石台（自池底砌起）+ 北面石板平桥
  gd.at(0, 0, pz, 0, (mb) => {
    const st = mb('bluestone');
    box(st, [-3.2, floor, -3.2], [3.2, 0.18, 3.2], { aux: [0.15, 0.6, 0.6, 0], faces: { bottom: false } });
    box(st, [-3.35, 0.18, -3.35], [3.35, 0.3, 3.35], { aux: [0.05, 0.85, 0.3, 0] });
  });
  S.place(pavCN({ name: '知鱼亭', sides: 4, R: 2.1, noPlatform: true }, { rng: S.rngFor('zhiyu'), detail: S.det }), 0, 0.31, pz, 'S', { slots: [] });
  gd.slabBridge(0, pz - pd - 0.5, pz - 3.3, { w: 2.0, y0: 0.3, camber: 0.06, yBot: floor, piers: 1 });
  S.count++;
  // 素心堂（北）、光风霁月（南门殿）、东西游廊
  S.bld(0, -16, 'S', { name: '素心堂', n: 5, mb: 3.8, d: 8.5, colH: 3.7, platH: 0.7, porch: 1.5, front: 'mixed', roof: 'xieshan', juan: true });
  S.bld(0, 20, 'S', { name: '光风霁月', n: 5, mb: 3.6, d: 7.5, colH: 3.5, platH: 0.6, porch: 1.3, front: 'mixed', back: 'mixed', roof: 'xieshan', juan: true, steps: 'both' });
  for (const sx of [-1, 1]) {
    S.corridor([[sx * 9.5, -16], [sx * 17, -16], [sx * 17, 20], [sx * 11, 20]], { w: 2.4, wallSide: sx });
  }
  // 池四周方砖海墁（池北为条砖月台，接素心堂）
  S.pave(0, -9.6, 15.6, 2.0, { mode: 1 });
  S.pave(0, 14.1, 15.6, 2.45, { mode: 0 });
  for (const sx of [-1, 1]) S.pave(sx * 14.7, pz, 0.95, pd + 0.6, { mode: 0, kerb: false });
  S.wall([[-4, 26], [-21, 26], [-21, -24], [21, -24], [21, 26], [4, 26]], { style: 'white', h: 3.0, t: 0.5 });
  for (const sx of [-1, 1]) S.slot('urn', sx * 4, 0.06, 14.2, { size: 0.9, tag: 'fish_vat' });
  S.tree(-9, -9.6, 'crabapple', { size: 0.8, pit: true, round: true });
  S.tree(9, -9.6, 'crabapple', { size: 0.8, pit: true, round: true });
  return S;
}

function rugu(engine, M) {
  // 茹古涵今：方院，中央韶景轩（方殿），北茂育斋（楼），两侧回廊
  const S = islandSite(engine, M, 9, 180, [21, 22]);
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
/**
 * r6 补：arch-cn 生成的 Group 中汉白玉网格做旧——aux.x（凹陷度）加 add、aux.z（雨渍源）抬到 ≥ 0.5。
 * marble 着色器据此整体压暗约 15–20% 并偏灰黄、出竖向雨渍；不改共享材质。几何属性复制后再改，不影响别处共享的几何。
 */
function ageMarble(grp, add) {
  const mm = ARCH.materialFor('marble');
  grp.traverse((o) => {
    if (!o.isMesh || o.material !== mm) return;
    const a = o.geometry.getAttribute('aux');
    if (!a) return;
    const arr = a.array.slice();
    for (let i = 0; i < arr.length; i += 4) { arr[i] = Math.min(0.9, arr[i] + add); arr[i + 2] = Math.max(arr[i + 2], 0.5); }
    o.geometry = o.geometry.clone();
    o.geometry.setAttribute('aux', new THREE.BufferAttribute(arr, 4));
  });
}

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
  const arch = kind === 'arch' && wlen < 24;
  const width = arch ? 4.2 : 3.2;
  let L2 = wlen + 10;
  // 搜索线可能在水中截断；两端必须真的落在岸上，否则换下一条候选线。
  if (waterSDF(cx - ux * L2 / 2, cz - uz * L2 / 2) <= 0 ||
      waterSDF(cx + ux * L2 / 2, cz + uz * L2 / 2) <= 0) return false;
  const endsDry = () => [-1,1].every(k=>dryEnd(cx+k*ux*L2/2,cz+k*uz*L2/2,ux,uz,width));
  while (!endsDry() && L2 < wlen+18) L2 += 1;
  if (!endsDry()) return false;
  const ya = heightAt(cx - ux * L2 / 2, cz - uz * L2 / 2), yb = heightAt(cx + ux * L2 / 2, cz + uz * L2 / 2);
  const y0 = Math.max(ya, yb, L.WATER_LEVEL + 0.9);
  G.frame(cx, y0, cz, ang);
  if (arch) {
    const grp = ARCH.buildBridge({ type: 'arch1', span: L2, width: 4.2, waterY: L.WATER_LEVEL - y0, material: 'marble', ...lodFor(cx, cz, engine.quality.detail), rng: engine.rng('br' + cx) });
    // r6 补（director §8.1 镜头 2 第 3 条、§8.2：前湖岸边的汉白玉拱桥桥栏过曝）：旧白做旧，反照率压到 ≤ 0.6
    ageMarble(grp, 0.6);
    grp.position.set(cx, y0, cz); grp.rotation.y = Math.atan2(-uz, ux);
    groups.push(grp);
    // r7：近景镜头（CLOSE_SHOTS）附近的拱桥另建券石、吸水兽、水渍贴皮精模（默认隐藏，只在近景机位显示）
    registerArchBridge(engine, { cx, y0, cz, rotY: grp.rotation.y, L: L2, W: 4.2, wY: L.WATER_LEVEL - y0 });
  } else {
    // 平桥：arch-cn 石板平桥（桥墩 + 望柱栏板）
    const grp = ARCH.buildBridge({ type: 'flat', span: L2, width: 3.2, deckY: Math.max(0.3, 1.1 - (y0 - L.WATER_LEVEL)), waterY: L.WATER_LEVEL - y0, material: 'bluestone', ...lodFor(cx, cz, engine.quality.detail), rng: engine.rng('brf' + cx) });
    grp.position.set(cx, y0, cz); grp.rotation.y = Math.atan2(-uz, ux);
    groups.push(grp);
  }
  const ends = [-1,1].map(k=>[cx+k*ux*L2/2,cz+k*uz*L2/2]);
  engine.footprints.addPath(ends,2.6,'bridge');
  const deck = y0 + (arch ? 0 : Math.max(.3,1.1-(y0-L.WATER_LEVEL)));
  (engine.registry.ringCrossings ||= []).push({ends,width,deck});
  if (cz < 200) {
    // 岛间桥以短条石散水接地，避免平桥石板下露出一道空隙。
    for (const [i,[x,z]] of ends.entries()) {
      const k = i ? 1 : -1;
      const to = [x+k*ux*3.4,z+k*uz*3.4];
      if (dryEnd(...to,ux,uz,width)) {
        approach(engine,groups,'岛际桥'+engine.registry.ringCrossings.length+'-'+i,[x,z],deck,width-.5,[to],'slab');
      }
    }
  }
  if (Math.abs(cx) === 105 && cz > 220) {
    const [south,north] = ends;
    if (cx < 0) {
      approach(engine,groups,'前湖西桥北',north,deck,2.5,[[-105,227],[-102,224],[-97,222]]);
      const fork = engine.registry.ringCrossings.find(b=>b.ends[0][0]===-118);
      if (fork) {
        const [x,z] = fork.ends[0];
        approach(engine,groups,'前湖西桥南',south,deck,2.5,[[-105,265],[-108,267],[-113,264],[x,264],[x,z-3]]);
      }
    } else {
      approach(engine,groups,'前湖东桥北',north,deck,2.5,[[105,229],[102,223],[92,218],[80,214]]);
      approach(engine,groups,'前湖东桥南',south,deck,2.5,[[105,267],[111,271],[119,270],[127,264],[133,255],[140,250.54]]);
    }
  }
  if (cx === -118 && cz > 270) {
    const [a,b] = ends;
    approach(engine,groups,'西汊北堍',a,deck,2.5,[[-118,a[1]-3]]);
    approach(engine,groups,'西汊南堍',b,deck,2.5,[[-118,b[1]+3],[-123,300],[-130,295.99]]);
  }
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
    // 坦坦荡荡至茹古涵今：旧斜跨切过岬尖，沿同一支汊向西移至两岸较平处。
    if (order[k]===8 && bridgeAcross(engine,M,G,[-159,83],[-159,48],'flat',groups)) {
      n++;
      continue;
    }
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
  // 西桥南端是夹在两道水面之间的狭长陆地；补一段平桥接西岸土径（工作推演）。
  if (bridgeAcross(engine,M,G,[-118,265],[-118,302],'flat',groups)) n++;
  // 正大光明 → 前湖东西两岸 → 九州清晏（前湖两侧的桥若有水道）
  for (const sx of [-1, 1]) {
    if (bridgeAcross(engine, M, G, [sx * 105, 262], [sx * 105, 232], 'arch', groups)) n++;
  }
  return { G, n, groups };
}

// ------------------------------------------------------------------ 坦坦荡荡池水（简易静水面）
async function pondWater(engine) {
  // 金鱼池水面：water 模块的 createPoolWater（波纹、天空反射、按深度染池底）；water 未加载时退回简单深色水面
  const ponds = engine.registry.jiuzhouPonds || [];
  const out = [];
  for (const p of ponds) {
    const W = engine.registry.water;
    if (W && W.createPoolWater && p.shape) {
      try {
        // r4：院内小池墨绿深色（tint 体散射、absorb 加大吸收 → 池底很快看不见），保留天空反射
        const g = await W.createPoolWater({ shape: p.shape, level: p.y, depth: Math.max(0.3, p.y - (p.floor ?? p.y - 1)), calm: 0.2, tint: [0.006, 0.022, 0.015], absorb: [2.2, 1.1, 1.7] });
        out.push(g); continue;
      } catch (e) { console.warn('[jiuzhou] createPoolWater 失败，改用简易水面', e.message); }
    }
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
export async function buildSites(engine, M) {
  const sites = [];
  const fns = [zhengda, jiuzhouQingyan, shangxia, loueyue, tianran, bitong, ciyun, xinghua, tantan, rugu];
  let tris = 0, meshes = 0, buildings = 0, draws = 0;
  const cnt = (m) => m.traverse((o) => { if (o.isMesh) draws++; });
  const reg = (engine.registry.jiuzhou = { sites: {} });
  const per = [];
  const roots = []; // r7：近景镜头换精细材质用
  for (const fn of fns) {
    let S;
    try { S = fn(engine, M); } catch (e) { console.error(`[jiuzhou] 景区 ${fn.name} 构建失败:`, e.stack || e); continue; }
    sites.push(S);
    reg.sites[S.name] = { origin: S.origin, heading: S.heading, level: S.level };
    buildings += S.count;
    let st = 0;
    for (const m of S.meshes()) { const t = triCount(m); st += t; tris += t; engine.add(m, { castShadow: true, receiveShadow: true }); meshes++; cnt(m); roots.push(m); }
    per.push([S.name, st, S.gd.kit.triangles]);
  }
  const br = bridges(engine, M);
  for (const m of br.G.meshes('jz:bridges').concat(br.groups.length ? [ARCH.mergeByMaterial(br.groups, { name: 'jz:bridges:arch' })] : [])) { tris += triCount(m); engine.add(m, { castShadow: true, receiveShadow: true }); meshes++; cnt(m); roots.push(m); }
  for (const m of await pondWater(engine)) { engine.add(m, { castShadow: false, receiveShadow: true }); meshes++; }
  reg.bridges = br.n;
  // r7：近景镜头（CLOSE_SHOTS）附近的铺地换近看版着色（只换材质，镜头 1–11 不受影响）
  const cl = installCloseups(engine, roots);
  console.log(`[jiuzhou] 近景精细档：${cl.swaps} 个铺地网格可换、${cl.bridges} 座拱桥精模（${(cl.tris / 1e3).toFixed(1)}k 三角形，默认隐藏）`);
  if (engine.params?.get?.('jzStats')) console.log('[jiuzhou] 各景区三角形（总 / 地面小品）：' + per.map(([n, t, g]) => `${n} ${(t / 1e3).toFixed(0)}k/${(g / 1e3).toFixed(0)}k`).join('，'));
  return { sites: sites.length, buildings, tris, meshes, draws };
}
