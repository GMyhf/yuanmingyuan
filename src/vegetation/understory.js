// 第 9 轮（understory）：近景镜头里树下与路边的地被层次。
// 只在几个人眼高度镜头（CLOSE_SHOTS 里挑出的、画面里有裸地面 / 生硬草地边界的那几个）的视锥内撒：
//   - 草地边缘带：高低不同的禾草丛、带穗禾草、狗尾草，打碎草地与铺地 / 路牙 / 驳岸顶的直线边界；
//   - 树冠下：玉簪、二月兰、紫花地丁、车前莲座，落叶与碎枝（松下是松针）；
//   - 树根颈：苔藓垫、小石、落叶 / 松针（铺地上的树只有零星散落的针叶、落叶与小石，r9b）；
//   - 开阔草地：稀疏的草丛与带穗禾草、零星野花。
// 规则：
//   - 读 VegSystem 已摆好的树（只读位置、H、R），独立 RNG（'understory-<id>'）：不进入 scatter 的随机序列，不登记 footprints / slots；
//   - 避开水面（waterSDF）与非地形顶面（铺地、台基、墙、建筑；只有树根颈的苔与针叶可以落在铺地上）；
//   - 被墙 / 建筑挡住的地面不撒（沿视线对顶面高度图做遮挡步进）；
//   - 只在相机离对应近景机位 < GATE_R 时画（自管 InstancedMesh，onShot / onLodLock / 相机移动时分档），
//     镜头 1–11 与自由机位一律 count = 0，鸟瞰三角形零增量；
//   - 按投影像素分两级 + 剔除，按 engine.quality.detail 缩放几何细节、density 缩放数量。
// 调试：?usOff=1 关闭；?usDbg=1 打印各镜头的地面分类统计；?usShots=12,13 只做这些镜头。
import * as THREE from 'three';
import { herbMaterial, swayDepthMaterial } from '../flora/foliage.js';
import { TiledSurface, shotDepthMap } from '../flora/surface.js';
import { shotFrame } from '../flora/util.js';
import * as PL from '../flora/plants.js';
import * as UP from '../flora/understory-plants.js';
import { proceduralMaterial } from '../core/materials.js';
import { heightAt, waterSDF } from '../world/heightfield.js';
import { CLOSE_SHOTS } from '../world/shots.js';
import { RNG } from '../core/rng.js';

/** 做地被的近景镜头（见 docs/rounds/veg-r9.md：12 荷塘对岸、13 游廊两侧草地与油松根、14 拱桥右岸、15 月台东侧草地、20 院外古松的根颈与岸边草地；20 号是 director r9 新加的，不存在时自动跳过）。
 *  18 号右下的暗绿带是大水法的修剪绿篱（boxhedge），不是地面，不做；16、17、19 看不到地面。 */
const SHOT_IDS = [12, 13, 14, 15, 20];
const GATE_R = 30;          // 相机离近景机位多远以内才画（成片运镜幅度 ≤ 3 m）
const D_MAX = { 12: 75, 13: 48, 14: 48, 15: 60, 20: 45 };   // 各镜头撒到多远（m）
const TRI_BUDGET = 1.8e6;   // 每镜头三角形上限（简报 ≤ 2 M）

// ------------------------------------------------------------------ 材质
let MATS = null;
function mats() {
  if (MATS) return MATS;
  // 第 9 轮：近景地被不用 leafMaterial——它在细草叶上会出单像素的彩色亮点（A/B 见 veg-r9.md），改用 foliage.js 的 herbMaterial
  MATS = {
    herb: herbMaterial({ name: 'us-herb', trans: [0.3, 0.3, 0.08], roughTop: 0.72, roughUnder: 0.85, specTop: 0.14, specUnder: 0.08, midrib: 0.3 }),
    // 玉簪：叶面蜡质略有光泽，中脉亮
    broad: herbMaterial({ name: 'us-broad', under: [1.15, 1.2, 1.05], trans: [0.3, 0.34, 0.08], roughTop: 0.5, roughUnder: 0.75, specTop: 0.22, specUnder: 0.1, midrib: 0.5, veins: 1 }),
    litter: herbMaterial({ name: 'us-litter', sway: false, under: [0.9, 0.88, 0.8], trans: [0.12, 0.09, 0.03], roughTop: 0.85, roughUnder: 0.9, specTop: 0.1, specUnder: 0.08, midrib: 0.25 }),
    debris: proceduralMaterial({
      name: 'us-debris',
      params: { color: 0xffffff, roughness: 0.9, metalness: 0, vertexColors: true },
      color: /* glsl */ `
        vec3 vc = vColor.rgb * 2.0;
        float n = cgVnoise3(cgP * 38.0) * 0.6 + cgVnoise3(cgP * 110.0) * 0.4;
        diffuseColor.rgb = vc * (0.72 + 0.5 * n);
      `,
      normal: /* glsl */ `cgBump = (vec3(cgVnoise3(cgP * 90.0), cgVnoise3(cgP * 90.0 + 5.3), cgVnoise3(cgP * 90.0 + 9.1)) - 0.5) * 0.35;`,
      ao: 'cgAO = vColor.a;',
    }),
    depth: swayDepthMaterial(),
  };
  // 贴地卡（松针层、落叶层、苔藓斑、腐殖土）：图集 alpha 镂空 + alphaToCoverage，粗糙不反天光，略向相机偏移深度防 z-fighting
  const atlas = UP.groundDecalAtlas();
  MATS.decal = proceduralMaterial({
    name: 'us-decal',
    params: { color: 0xffffff, roughness: 0.92, metalness: 0, map: atlas, alphaTest: 0.42, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 },
    color: /* glsl */ `diffuseColor.rgb *= (0.85 + 0.3 * cgVnoise3(cgP * 3.0)) * 0.72;`,   // 图集按 sRGB 画得偏亮，阳光下读成沙土斑，压到落叶层的反照率（≈0.06–0.1）
    normal: /* glsl */ `cgBump = (vec3(cgVnoise3(cgP * 60.0), 0.0, cgVnoise3(cgP * 60.0 + 4.7)) - 0.5) * 0.5;`,
  });
  MATS.decal.alphaToCoverage = true;
  return MATS;
}

// ------------------------------------------------------------------ 植物库：kind → 变体 [{ l0, l1 }]
function library(q) {
  const det = q.detail;
  const R = (s) => new RNG('understory-lib-' + s);
  const L = {};
  const two = (f, s) => ({ l0: f(R(s), det), l1: f(R(s), 0.3) });
  // 禾草：矮、中、高三档（高的带穗）
  L.grassS = [0, 1, 2].map((i) => two((r, d) => PL.grassTuft(r, { blades: Math.round((d > 0.5 ? 26 : 9) + i * 4), height: 0.1 + i * 0.03, radius: 0.04 + i * 0.01, dry: 0.08, detail: d }), 'gs' + i));
  L.grassM = [0, 1, 2].map((i) => two((r, d) => PL.grassTuft(r, { blades: Math.round((d > 0.5 ? 34 : 11) + i * 6), height: 0.22 + i * 0.06, radius: 0.06 + i * 0.015, dry: 0.12, detail: d }), 'gm' + i));
  // 草皮团：宽而矮、叶多，颜色贴近地形草地（打碎平涂草地的质感与边界）
  L.sward = [0, 1, 2].map((i) => two((r, d) => PL.grassTuft(r, { blades: Math.round(d > 0.5 ? 64 + i * 16 : 22 + i * 4), height: 0.09 + i * 0.035, radius: 0.16 + i * 0.05, dry: 0.06, detail: d > 0.5 ? 0.6 : 0.3 }), 'sw' + i));
  L.seed = [0, 1, 2].map((i) => two((r, d) => UP.seedGrass(r, { blades: d > 0.5 ? 30 + i * 6 : 10, height: 0.3 + i * 0.1, radius: 0.07 + i * 0.015, panicles: d > 0.5 ? 3 + i * 2 : 2 + i, dry: 0.15 + i * 0.05, detail: d }), 'sg' + i));
  L.foxtail = [0, 1].map((i) => two((r, d) => PL.foxtail(r, { stems: 4 + i * 3, height: 0.38 + i * 0.12, detail: d }), 'fx' + i));
  L.hosta = [0, 1, 2].map((i) => two((r, d) => UP.hosta(r, { leaves: d > 0.5 ? 12 + i * 3 : 9 + i * 2, r: 0.24 + i * 0.05, detail: d }), 'ho' + i));
  L.eryue = [0, 1].map((i) => two((r, d) => UP.eryuelan(r, { stems: 5 + i * 2, height: 0.34 + i * 0.08, flowers: d > 0.5 ? 4 + i * 2 : 3, detail: d }), 'ey' + i));
  L.violet = [0, 1].map((i) => two((r, d) => PL.wildflowers(r, { kind: 'violet', stems: 6 + i * 3, height: 0.09 + i * 0.03, detail: d }), 'vi' + i));
  L.rosette = [0, 1].map((i) => ({ l0: PL.rosette(R('ro' + i), { leaves: 8 + i * 3, r: 0.1 + i * 0.03, dandelion: i === 1 }), l1: null }));
  L.litter = [0, 1].map((i) => ({ l0: PL.leafLitter(R('lt' + i), { n: 14 + i * 10, r: 0.3 + i * 0.2 }), l1: null }));
  L.twigs = [0, 1].map((i) => two((r, d) => UP.twigs(r, { n: 6 + i * 5, r: 0.35 + i * 0.2, detail: d }), 'tw' + i));
  L.pebbles = [0, 1, 2].map((i) => two((r, d) => UP.pebbles(r, { n: 3 + i * 2, r: 0.18 + i * 0.1, size: 0.045 + i * 0.015, moss: 0.3, detail: d }), 'pb' + i));
  // r9b：铺地上的散落松针（一根根两针一束的细针几何，不是贴地卡；浅色方砖上成片的针叶层贴花读成油渍）
  L.needles = [0, 1].map((i) => ({ l0: UP.needles(R('nd' + i), { n: 22 + i * 18, r: 0.3 + i * 0.15 }), l1: null }));
  L.dNeedle = [{ l0: UP.decalGeo(UP.DECAL.needle), l1: null }];
  L.dLeaf = [{ l0: UP.decalGeo(UP.DECAL.leaf), l1: null }];
  L.dMoss = [{ l0: UP.decalGeo(UP.DECAL.moss), l1: null }];
  L.dHumus = [{ l0: UP.decalGeo(UP.DECAL.humus), l1: null }];
  return L;
}

// 每种地被：材质、投影像素门槛（L0 / L1 / 剔除）、是否投影
const KIND = {
  grassS: { mat: 'herb', px0: 22, px1: 5, cull: 4, cast: false },
  sward: { mat: 'herb', px0: 40, px1: 6, cull: 5, cast: false },
  grassM: { mat: 'herb', px0: 24, px1: 5, cull: 4, cast: true },
  seed: { mat: 'herb', px0: 30, px1: 6, cull: 5, cast: true },
  foxtail: { mat: 'herb', px0: 30, px1: 6, cull: 5, cast: true },
  hosta: { mat: 'broad', px0: 24, px1: 6, cull: 4, cast: true },
  eryue: { mat: 'herb', px0: 26, px1: 6, cull: 5, cast: true },
  violet: { mat: 'herb', px0: 14, px1: 5, cull: 4, cast: false },
  rosette: { mat: 'herb', px0: 5, px1: 5, cull: 5, cast: false },
  litter: { mat: 'litter', px0: 5, px1: 5, cull: 6, cast: false },
  needles: { mat: 'litter', px0: 5, px1: 5, cull: 6, cast: false },
  twigs: { mat: 'debris', px0: 30, px1: 7, cull: 7, cast: false },
  pebbles: { mat: 'debris', px0: 18, px1: 4, cull: 4, cast: false },
  dNeedle: { mat: 'decal', px0: 3, px1: 3, cull: 3, cast: false },
  dLeaf: { mat: 'decal', px0: 3, px1: 3, cull: 3, cast: false },
  dMoss: { mat: 'decal', px0: 3, px1: 3, cull: 3, cast: false },
  dHumus: { mat: 'decal', px0: 3, px1: 3, cull: 3, cast: false },
};

const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** 一种地被的实例集：两级 + 剔除，只画当前活跃近景镜头的实例 */
class USet {
  constructor(name, variants, spec, M, parent) {
    this.name = name; this.spec = spec; this.items = [];
    this.levels = [];
    const mat = M[spec.mat];
    this.unit = variants.map((v) => { v.l0.computeBoundingBox(); const b = v.l0.boundingBox; return Math.max(b.max.y - b.min.y, 0.5 * Math.max(b.max.x - b.min.x, b.max.z - b.min.z), 0.02); });
    this.vars = variants.map((v) => ({ l0: v.l0, l1: v.l1 || null }));
    this.parent = parent; this.mat = mat; this.depth = M.depth;
  }
  add(v, m, size, shot) { const e = m.elements; this.items.push({ v, m, size, shot, x: e[12], y: e[13], z: e[14] }); }
  /** 建 InstancedMesh：每变体每级一个 */
  attach() {
    this.meshes = this.vars.map((V, vi) => {
      const n = this.items.filter((it) => it.v === vi).length;
      if (!n) return [null, null];
      return [V.l0, V.l1].map((g, li) => {
        if (!g) return null;
        const im = new THREE.InstancedMesh(g, this.mat, n);
        im.name = `understory-${this.name}${vi}-l${li}`;
        im.count = 0; im.visible = false; im.frustumCulled = false;
        im.castShadow = this.spec.cast && li === 0; im.receiveShadow = true;
        im.customDepthMaterial = this.depth;
        im.userData.castShadow = im.castShadow; im.userData.receiveShadow = true;
        im.userData.instCull = false;
        this.parent.add(im);
        return im;
      });
    });
  }
  update(cam, H, shotId, pxK = 1) {
    const k = H / (2 * Math.tan((cam.fov * Math.PI) / 360)) / pxK;
    const cp = cam.position;
    const cnt = this.meshes.map(() => [0, 0]);
    let tris = 0;
    if (shotId != null) {
      for (const it of this.items) {
        if (it.shot !== shotId) continue;
        const d = Math.max(0.3, Math.hypot(it.x - cp.x, it.y - cp.y, it.z - cp.z));
        const px = (it.size / d) * k;
        if (px < this.spec.cull) continue;
        let li = px >= this.spec.px0 ? 0 : px >= this.spec.px1 ? 1 : -1;
        if (li < 0) continue;
        const ms = this.meshes[it.v];
        if (li === 1 && !ms[1]) li = 0;
        const im = ms[li];
        if (!im) continue;
        im.setMatrixAt(cnt[it.v][li]++, it.m);
      }
    }
    this.meshes.forEach((ms, vi) => ms.forEach((im, li) => {
      if (!im) return;
      im.count = cnt[vi][li]; im.visible = im.count > 0; im.instanceMatrix.needsUpdate = true;
      tris += triCount(im.geometry) * im.count;
    }));
    return tris;
  }
}

/** 相机附近的（本模块做了的）近景机位 id；没有则 null */
function activeShot(cp, ids) {
  let best = null, bd = GATE_R;
  for (const s of CLOSE_SHOTS) {
    if (!ids.includes(s.id)) continue;
    const d = Math.hypot(s.pos[0] - cp.x, s.pos[1] - cp.y, s.pos[2] - cp.z);
    if (d < bd) { bd = d; best = s.id; }
  }
  return best;
}

// ------------------------------------------------------------------ 构建
export function buildUnderstory(engine, sys) {
  const P = engine.params;
  if (P?.get?.('usOff')) return null;
  const t0 = performance.now();
  const q = engine.quality;
  const dbg = !!P?.get?.('usDbg');
  const only = P?.get?.('usShots') ? P.get('usShots').split(',').map(Number) : null;
  const onlyKinds = P?.get?.('usKinds') ? P.get('usKinds').split(',') : null;   // 调试：只放这些种类
  const ids = SHOT_IDS.filter((id) => (!only || only.includes(id)) && CLOSE_SHOTS.some((s) => s.id === id));
  if (!ids.length) return null;
  const M = mats();
  const lib = library(q);
  const tLib = performance.now() - t0;
  const root = new THREE.Group();
  root.name = 'understory';
  const sets = {};
  for (const k of Object.keys(KIND)) sets[k] = new USet(k, lib[k], KIND[k], M, root);

  // 顶面高度图：排除植被、水、喷泉、云（与 flora 相同）
  const roots = engine.moduleRoots || {};
  const exclude = [sys.group, ...(roots.water || []), ...(roots.fountains || []), ...(roots.clouds || [])];
  const surf = new TiledSurface(engine, { tile: 96, texel: 0.12, exclude });
  const isNatural = (x, z) => {
    const o = surf.obj(x, z);
    return !o || /^terrain/.test(o.name || '');
  };
  // 树：只读 VegSystem 的实例（灌木、灌丛也算：下面有落叶、碎枝）
  const trees = [];
  for (const v of sys.variants) v.inst.forEach((it, i) => trees.push({ x: it.x, y: it.y, z: it.z, kind: v.kind, R: v.R * it.s, H: v.H * it.s, v, i }));

  const stats = {};
  const bump = (k) => { stats[k] = (stats[k] || 0) + 1; };
  const AXIS_Y = new THREE.Vector3(0, 1, 0);
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), vp = new THREE.Vector3(), vs = new THREE.Vector3();
  const dens = Math.min(1.2, q.density);

  for (const id of ids) {
    const shot = CLOSE_SHOTS.find((s) => s.id === id);
    const rng = new RNG('understory-' + id);
    const fr = shotFrame(shot, 16 / 9);
    const cam = fr.pos;
    const Dm = D_MAX[id] || 45;
    const near = trees.filter((t) => Math.hypot(t.x - cam.x, t.z - cam.z) < Dm + 15);
    // r9b：根颈周围是铺地 / 台基等硬质地面的树，告诉 VegSystem 把接地暗化改成很淡、很宽的冠下渐变（不消耗 rng）
    if (sys.setContactGround) {
      for (const t of near) {
        const trunkR = Math.max(0.12, 0.018 * t.H);
        let hardN = 0, n = 0;
        for (const r of [trunkR + 0.4, trunkR + 1.2, trunkR + 2.5]) {
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * 6.2832 + r, px = t.x + Math.cos(a) * r, pz = t.z + Math.sin(a) * r;
            if (waterSDF(px, pz) < 0.2) continue;
            n++;
            if (!isNatural(px, pz)) hardN++;
          }
        }
        if (n) sys.setContactGround(t.v, t.i, hardN / n);
      }
    }
    // 采样框：视锥在地面上的外接框（水平前向 × 横向）
    const fwd = new THREE.Vector3(fr.fwd.x, 0, fr.fwd.z).normalize(), right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const tanH = fr.tanH * 1.12;
    const cls = { water: 0, hard: 0, hidden: 0, offscreen: 0, natural: 0, root: 0 };
    const objNames = {};
    const place = (kind, v, x, y, z, s, tiltN = null) => {
      const set = sets[kind];
      if (onlyKinds && !onlyKinds.includes(kind)) { rng.random(); return; }
      const rot = rng.range(0, 6.28);
      qa.setFromAxisAngle(AXIS_Y, rot);
      if (tiltN) { qb.setFromUnitVectors(AXIS_Y, vs.set(tiltN[0], tiltN[1], tiltN[2])); qa.premultiply(qb); }
      const m = new THREE.Matrix4().compose(vp.set(x, y, z), qa, new THREE.Vector3(s, s, s));
      set.add(v, m, set.unit[v] * s, id);
      bump(kind);
    };
    // 视线遮挡：从机位渲染的距离图（墙、廊顶、台基、建筑；不含植被）。3×3 邻域取最远，细柱、栏杆后的地面也算可见（运镜时会露出来）
    const dm = shotDepthMap(engine, shot, { aspect: 16 / 9, w: 640, exclude });
    const vq = new THREE.Vector3();
    const visible = (x, y, z) => {
      if (!dm) return true;
      const d = dm.dist(vq.set(x, y + 0.05, z), 1);
      if (d < 0) return false;
      const L = Math.hypot(x - cam.x, y + 0.05 - cam.y, z - cam.z);
      return L <= d + 0.3 + 0.012 * L;
    };
    // 离"非自然地面 / 台阶"的距离（0.25–2.4 m 的环形探测；更远记 9）
    const edgeDist = (x, z, h0) => {
      for (const r of [0.25, 0.5, 0.9, 1.5, 2.4]) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * 6.2832 + r;
          const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
          if (waterSDF(px, pz) < 0.2 || !isNatural(px, pz) || Math.abs(surf.h(px, pz) - h0) > 0.15) return r;
        }
      }
      return 9;
    };
    // 逐点：分类并按区域放一株（rootRing：树根颈环带的专门采样，只放根颈类）
    const consider = (x, z, rootRing = false) => {
      const u = rng.random(), rk = rng.random(), rs = rng.random(), rv = rng.random();
      const wsdf = waterSDF(x, z);
      if (wsdf < 0.35) { cls.water++; return; }
      const y = surf.h(x, z);
      const pr = fr.project(vp.set(x, y, z));
      if (pr.d < 0.8 || Math.abs(pr.x) > 1.12 || pr.y < -1.12 || pr.y > 1.1) { cls.offscreen++; return; }
      // 最近的树
      let tr = null, td = 1e9;
      for (const t of near) { const dd = Math.hypot(t.x - x, t.z - z); if (dd < td) { td = dd; tr = t; } }
      const trunkR = tr ? Math.max(0.12, 0.018 * tr.H) : 0;
      const nat = isNatural(x, z) && Math.abs(y - heightAt(x, z)) < 0.6;
      if (dbg) { const o = surf.obj(x, z); const nm = o ? (o.name || '?').slice(0, 28) : '(none)'; objNames[nm] = (objNames[nm] || 0) + 1; if (/^terrain/.test(nm) && (cls.dbgT = (cls.dbgT || 0) + 1) % 60 === 1) console.log(`[understory] dbg ${id} (${x.toFixed(1)},${z.toFixed(1)}) y ${y.toFixed(2)} hAt ${heightAt(x, z).toFixed(2)} nrm ${surf.normal(x, z, 0.25)[1].toFixed(2)} vis ${visible(x, y, z)}`); }
      const inRoot = tr && td < trunkR + 0.75 && td > trunkR * 0.75 && Math.abs(y - tr.y) < 0.5;
      if (rootRing && !inRoot) return;
      if (!nat && !inRoot) { cls.hard++; return; }
      if (!visible(x, y, z)) { cls.hidden++; return; }
      const nrm = surf.normal(x, z, 0.25);
      if (nrm[1] < 0.7 && !inRoot) { cls.hard++; return; }
      // 噪声斑块（成片的花、草穗）
      const patch = 0.5 + 0.5 * Math.sin(x * 0.53 + Math.sin(z * 0.41) * 2.2) * Math.sin(z * 0.47 - x * 0.19);
      const isPine = tr && (tr.kind === 'pine' || tr.kind === 'baipi' || tr.kind === 'bai');
      const isShrub = tr && (tr.kind === 'shrub' || tr.kind === 'thicket' || tr.kind === 'bamboo');
      // ---- 树根颈：苔、石、落叶 / 松针（铺地上也有）
      if (inRoot) {
        cls.root++;
        const k = 1 - (td - trunkR) / 0.75;
        if (!nat) {
          // r9b：铺地上的根颈只撒零星的散落松针 / 落叶与小石：不贴成片的针叶层、腐殖土、苔斑（浅色方砖上读成一摊油渍）
          if (u > 0.1 + 0.25 * k) return;
          if (rk < 0.8) place(isPine ? 'needles' : 'litter', Math.floor(rv * 2), x, y + 0.002, z, isPine ? 0.9 + 0.5 * rs : 0.6 + 0.4 * rs);
          else place('pebbles', Math.floor(rv * 3), x, y, z, 0.6 + 0.5 * rs);
          return;
        }
        if (u > 0.35 + 0.45 * k) return;
        if (rk < 0.34) place('dMoss', 0, x, y + 0.01, z, 0.3 + 0.4 * rs, nrm);
        else if (rk < 0.6) place(isPine ? 'dNeedle' : 'dLeaf', 0, x, y + 0.012, z, 0.4 + 0.5 * rs, nrm);
        else if (rk < 0.72) place('pebbles', Math.floor(rv * 3), x, y, z, 0.7 + 0.6 * rs);
        else if (rk < 0.8) place(isPine || !nat ? 'dHumus' : 'twigs', isPine || !nat ? 0 : Math.floor(rv * 2), x, y + 0.008, z, isPine || !nat ? 0.3 + 0.3 * rs : 0.7 + 0.4 * rs, nrm);
        else if (nat) place(isPine ? 'grassS' : 'hosta', Math.floor(rv * (isPine ? 3 : 2)), x, y, z, 0.7 + 0.4 * rs);
        else place('dMoss', 0, x, y + 0.01, z, 0.25 + 0.3 * rs, nrm);
        return;
      }
      cls.natural++;
      const ed = edgeDist(x, z, y);
      const shade = tr && td < tr.R * 0.85 ? 1 - td / (tr.R * 0.85) : 0;
      // 贴边 0.6 m 内按边缘带处理（树冠下的岸边也是草压边，不是玉簪）
      if (shade > 0 && !isShrub && ed >= 0.6) {
        // ---- 树冠下：玉簪 / 二月兰成丛，落叶碎枝，零星草
        const p = 0.22 + 0.35 * shade + (ed < 1 ? 0.15 : 0);
        if (u > p) return;
        // 松柏下以针叶层、草为主，玉簪只零星；阔叶树下玉簪 / 二月兰成丛
        const hostaZone = isPine ? patch > 0.85 : patch > 0.5;
        if (rk < (isPine ? 0.16 : 0.3)) place(hostaZone ? 'hosta' : 'eryue', hostaZone ? Math.floor(rv * 3) : Math.floor(rv * 2), x, y, z, 0.75 + 0.45 * rs);
        else if (rk < 0.45) { if (isPine || rv < 0.6) place(isPine ? 'dNeedle' : 'dLeaf', 0, x, y + 0.012, z, 0.45 + 0.55 * rs, nrm); else place('litter', Math.floor(rv * 2), x, y, z, 0.8 + 0.6 * rs); }
        else if (rk < 0.55) place('twigs', Math.floor(rv * 2), x, y, z, 0.8 + 0.5 * rs);
        else if (rk < 0.65) place('violet', Math.floor(rv * 2), x, y, z, 0.8 + 0.5 * rs);
        else if (rk < 0.72) place('pebbles', Math.floor(rv * 3), x, y, z, 0.7 + 0.5 * rs);
        else place(rk < 0.86 ? 'grassS' : 'grassM', Math.floor(rv * 3), x, y, z, 0.8 + 0.5 * rs);
        return;
      }
      if (shade > 0 && isShrub && ed >= 0.6) {
        // ---- 灌丛下：落叶、碎枝、苔
        if (u > 0.45) return;
        if (rk < 0.45) place('dLeaf', 0, x, y + 0.012, z, 0.6 + 0.7 * rs, nrm);
        else if (rk < 0.75) place('twigs', Math.floor(rv * 2), x, y, z, 0.8 + 0.5 * rs);
        else place('dHumus', 0, x, y + 0.008, z, 0.4 + 0.5 * rs, nrm);
        return;
      }
      if (ed < 1.0) {
        // ---- 草地边缘带：贴边最密、最高，打碎直线边界
        const k = 1 - ed / 1.0;
        if (u > 0.4 + 0.5 * k) return;
        // 临水的岸顶：草丛向水面一侧倒伏，叶梢探出驳岸边
        let lean = null;
        if (wsdf < 1.6) {
          const e = 0.3, gx = waterSDF(x + e, z) - waterSDF(x - e, z), gz = waterSDF(x, z + e) - waterSDF(x, z - e);
          const gl = Math.hypot(gx, gz);
          if (gl > 1e-4) { const t = 0.5 * (1 - wsdf / 1.6) + 0.15; const n = [-gx / gl * t, 1, -gz / gl * t], nl = Math.hypot(...n); lean = n.map((c) => c / nl); }
        }
        if (rk < 0.34) place('sward', Math.floor(rv * 3), x, y, z, 0.8 + 0.5 * rs, lean);
        else if (rk < 0.58) place('grassM', Math.floor(rv * 3), x, y, z, 0.8 + 0.5 * rs, lean);
        else if (rk < 0.7) place('seed', Math.floor(rv * 3), x, y, z, 0.8 + 0.4 * rs, lean);
        else if (rk < 0.78) place('foxtail', Math.floor(rv * 2), x, y, z, 0.85 + 0.3 * rs, lean);
        else if (rk < 0.85) place('rosette', Math.floor(rv * 2), x, y, z, 0.8 + 0.4 * rs);
        else if (rk < 0.9 && patch > 0.55) place('violet', Math.floor(rv * 2), x, y, z, 0.8 + 0.4 * rs);
        else place('grassS', Math.floor(rv * 3), x, y, z, 0.8 + 0.5 * rs);
        return;
      }
      // ---- 开阔草地：稀疏，成片
      // 机位 8 m 内加密（人眼高度下近处草地占下缘，稀疏的草丛露出平涂的地面）
      const dc = Math.hypot(x - cam.x, z - cam.z);
      const p = (0.1 + 0.3 * patch * patch) * (1 + 1.6 * Math.max(0, 1 - dc / 8));
      if (u > p) return;
      if (rk < 0.4) place('sward', Math.floor(rv * 3), x, y, z, 0.8 + 0.6 * rs);
      else if (rk < 0.58) place('grassS', Math.floor(rv * 3), x, y, z, 0.8 + 0.5 * rs);
      else if (rk < 0.72) place('grassM', Math.floor(rv * 3), x, y, z, 0.7 + 0.5 * rs);
      else if (rk < 0.79) place('seed', Math.floor(rv * 3), x, y, z, 0.75 + 0.4 * rs);
      else if (rk < 0.87) place('rosette', Math.floor(rv * 2), x, y, z, 0.8 + 0.4 * rs);
      else place(patch > 0.6 ? 'violet' : 'grassS', Math.floor(rv * 2), x, y, z, 0.8 + 0.4 * rs);
    };
    const STEP = 0.15 / Math.sqrt(dens);
    const D0 = 1.2;
    for (let d = D0; d < Dm; d += STEP * (1 + d / 30)) {
      const cell = STEP * (1 + d / 30);
      const half = d * tanH + 2;
      for (let w = -half; w < half; w += cell) {
        const jd = d + rng.range(0, cell), jw = w + rng.range(0, cell);
        consider(cam.x + fwd.x * jd + right.x * jw, cam.z + fwd.z * jd + right.z * jw);
      }
    }
    // 树根颈环带：每株近处的树在根颈外 0–0.9 m 的环里加密采样（网格在远处太疏，根颈一圈要连续）
    for (const t of near) {
      const dd = Math.hypot(t.x - cam.x, t.z - cam.z);
      if (dd > Dm) continue;
      const trunkR = Math.max(0.12, 0.018 * t.H);
      const n = Math.round(Math.min(60, 26 * (1 + 12 / Math.max(6, dd))) * dens);
      for (let i = 0; i < n; i++) {
        const a = rng.range(0, 6.2832), r = trunkR * 0.85 + rng.range(0, 0.9) ** 1.4;
        consider(t.x + Math.cos(a) * r, t.z + Math.sin(a) * r, true);
      }
    }
    if (dbg) {
      console.log(`[understory] shot ${id} 分类 ${JSON.stringify(cls)}`);
      console.log(`[understory] shot ${id} 顶面 ${Object.entries(objNames).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}:${v}`).join(' ')}`);
    }
  }

  for (const s of Object.values(sets)) s.attach();
  engine.add(root);
  let lastShot = undefined;
  const update = (cam, force = false) => {
    const sid = activeShot(cam.position, ids);
    if (!force && sid === null && lastShot === null) return 0;
    lastShot = sid;
    // 超预算（4K 下投影像素大、剔除得少）就按比例收紧像素门槛，最多 4 次
    let tris = 0;
    for (let pxK = 1, i = 0; i < 5; i++, pxK *= 1.35) {
      tris = 0;
      for (const s of Object.values(sets)) tris += s.update(cam, engine.height, sid, pxK);
      if (tris <= TRI_BUDGET) break;
    }
    return tris;
  };
  engine.onShot((shot) => {
    const tris = update(engine.camera, true);
    if (shot && shot.close && ids.includes(shot.id)) {
      const counts = Object.values(sets).map((s) => s.meshes.flat().reduce((a, im) => a + (im ? im.count : 0), 0));
      console.log(`[understory] shot ${shot.id}: drawn ${counts.reduce((a, b) => a + b, 0)} instances, ~${(tris / 1e6).toFixed(2)} M tris`);
      if (tris > TRI_BUDGET) console.warn(`[understory] shot ${shot.id} 三角形 ${(tris / 1e6).toFixed(2)} M 超过预算 ${(TRI_BUDGET / 1e6).toFixed(1)} M`);
    }
  });
  engine.onLodLock?.((cam) => update(cam, true));
  let last = new THREE.Vector3(1e9, 0, 0);
  engine.onUpdate(() => {
    if (engine.lodLocked) return;
    if (engine.camera.position.distanceToSquared(last) > 4) { last.copy(engine.camera.position); update(engine.camera); }
  });
  const ms = Math.round(performance.now() - t0);
  const inst = Object.values(sets).reduce((a, s) => a + s.items.length, 0);
  engine.registry.understory = { stats, instances: inst, buildMs: ms, shots: ids };
  console.log(`[understory] built in ${ms} ms (lib ${Math.round(tLib)} ms, ${surf.renders} surface tiles; shots ${ids.join(',')}); ${inst} instances ${JSON.stringify(stats)}`);
  return root;
}
