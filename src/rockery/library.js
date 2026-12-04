// 叠石变体库：一次生成（或从 generated/ 读取烘焙结果）一批太湖石/黄石/青石变体，供实例化摆放。
// 归属：rockery。
//
//   import { loadLibrary } from '../rockery/library.js';
//   const lib = await loadLibrary(engine.quality.name);   // { taihuPeak: [geo…], taihuLump, taihuLumpLo, huang, huangLo, qing, qingLo }
//
// 每一组变体合并成一个几何体烘焙（属性 aVar = 变体序号），读入后再拆开，减少文件数与请求数。
// 生成器或参数一变就改 VERSION（否则会读到旧的烘焙文件）。烘焙：tools/remote.sh node tools/bake.mjs rockery
import * as THREE from 'three';
import { loadOrBuild } from '../core/cache.js';
import { buildTaihu } from './taihu.js';
import { buildBlock } from './blocks.js';
import { mulberry32 } from './gen.js';

export const VERSION = 'v3';

// 各组的数量与分辨率（preview 组用更少、更粗的变体）
const SETS = {
  taihuPeak: { h: { n: 10, res: 30 }, p: { n: 7, res: 22 } },
  taihuLump: { h: { n: 12, res: 17 }, p: { n: 8, res: 15 } },
  taihuLumpLo: { h: { n: 6, res: 9 }, p: { n: 6, res: 8 } },
  huang: { h: { n: 16, res: 12 }, p: { n: 12, res: 9 } },
  huangLo: { h: { n: 8, res: 3 }, p: { n: 8, res: 3 } },
  qing: { h: { n: 12, res: 7 }, p: { n: 10, res: 6 } },
  qingLo: { h: { n: 8, res: 2 }, p: { n: 6, res: 2 } },
};

// 黄石/青石的变体比例（米，规范尺寸；摆放时再按需缩放）
const HUANG_SIZES = [[1.6, 0.9, 1.1], [1.6, 0.42, 0.95], [2.0, 0.8, 1.2], [0.9, 1.4, 0.8], [1.7, 1.3, 1.1], [2.6, 0.8, 1.5], [1.2, 0.7, 0.9], [1.5, 0.5, 1.3]];
const QING_SIZES = [[1.4, 0.5, 0.8], [1.1, 0.45, 0.7], [1.7, 0.55, 0.9], [1.2, 0.65, 0.75], [0.9, 0.4, 0.7], [1.5, 0.42, 0.85]];

function buildSet(name, tier) {
  const cfg = SETS[name][tier];
  const geos = [];
  const R = mulberry32(0x9e37 + name.length * 131 + (tier === 'h' ? 7 : 3));
  for (let i = 0; i < cfg.n; i++) {
    const seed = 1000 + i * 37 + (name.startsWith('taihu') ? 0 : name.startsWith('huang') ? 5000 : 9000);
    let g;
    if (name === 'taihuPeak') g = buildTaihu(seed, { kind: i % 4 === 3 ? 'slab' : 'peak', height: 3.2, res: cfg.res });
    else if (name.startsWith('taihuLump')) g = buildTaihu(seed + 300, { kind: i % 5 === 4 ? 'slab' : 'lump', height: i % 5 === 4 ? 1.3 : 0.9, res: cfg.res });
    else if (name.startsWith('huang')) g = buildBlock(seed, { type: 'huang', size: HUANG_SIZES[i % HUANG_SIZES.length].map((v) => v * (0.9 + 0.2 * R())), res: cfg.res });
    else g = buildBlock(seed, { type: 'qing', size: QING_SIZES[i % QING_SIZES.length].map((v) => v * (0.9 + 0.2 * R())), res: cfg.res });
    geos.push(g);
  }
  return packSet(geos);
}

/** 多个几何体打包成一个（aVar 记录变体序号） */
export function packSet(geos) {
  let nv = 0, ni = 0;
  for (const g of geos) { nv += g.attributes.position.count; ni += g.index.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv), V = new Float32Array(nv);
  const I = new Uint32Array(ni);
  let vo = 0, io = 0;
  geos.forEach((g, k) => {
    const n = g.attributes.position.count;
    P.set(g.attributes.position.array, vo * 3);
    N.set(g.attributes.normal.array, vo * 3);
    C.set(g.attributes.aCavity.array, vo);
    V.fill(k, vo, vo + n);
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i++) I[io + i] = idx[i] + vo;
    vo += n; io += idx.length;
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('aCavity', new THREE.BufferAttribute(C, 1));
  out.setAttribute('aVar', new THREE.BufferAttribute(V, 1));
  out.setIndex(new THREE.BufferAttribute(I, 1));
  return out;
}

/** 拆包：按 aVar 还原各变体（顶点在打包时是连续的） */
export function unpackSet(geo) {
  const V = geo.attributes.aVar.array, P = geo.attributes.position.array, N = geo.attributes.normal.array, C = geo.attributes.aCavity.array;
  const I = geo.index.array;
  const out = [];
  let start = 0;
  const nv = V.length;
  // 顶点区间
  const ranges = [];
  for (let i = 1; i <= nv; i++) if (i === nv || V[i] !== V[start]) { ranges.push([start, i]); start = i; }
  // 三角形按第一个顶点归属（打包时三角形也是按变体连续排列的）
  let t = 0;
  for (const [a, b] of ranges) {
    const tris = [];
    while (t < I.length && I[t] >= a && I[t] < b) { tris.push(I[t] - a, I[t + 1] - a, I[t + 2] - a); t += 3; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P.slice(a * 3, b * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N.slice(a * 3, b * 3), 3));
    g.setAttribute('aCavity', new THREE.BufferAttribute(C.slice(a, b), 1));
    g.setIndex(new THREE.BufferAttribute(b - a > 65535 ? new Uint32Array(tris) : new Uint16Array(tris), 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    out.push(g);
  }
  return out;
}

/**
 * 第 7 轮：近景精模变体（与库里第 i 个变体同一个 SDF、同样尺寸，只是网格更细；'…Lo' 组按对应精模组的造型）。
 * 只在近景镜头（shots.js CLOSE_SHOTS）附近换上，见 batch.js。同步生成（第一次进近景镜头时，约 0.07–0.5 s 一个），按 (name, tier, i) 缓存。
 */
const _hi = new Map();
export function variantHi(name, tier, i) {
  const key = `${name}|${tier}|${i}`;
  if (_hi.has(key)) return _hi.get(key);
  const R = mulberry32(0x9e37 + name.length * 131 + (tier === 'h' ? 7 : 3));
  let size = null;
  for (let k = 0; k <= i; k++) {
    if (name.startsWith('huang')) size = HUANG_SIZES[k % HUANG_SIZES.length].map((v) => v * (0.9 + 0.2 * R()));
    else if (name.startsWith('qing')) size = QING_SIZES[k % QING_SIZES.length].map((v) => v * (0.9 + 0.2 * R()));
  }
  const seed = 1000 + i * 37 + (name.startsWith('taihu') ? 0 : name.startsWith('huang') ? 5000 : 9000);
  let g;
  if (name === 'taihuPeak') g = buildTaihu(seed, { kind: i % 4 === 3 ? 'slab' : 'peak', height: 3.2, res: 56 });
  else if (name.startsWith('taihuLump')) g = buildTaihu(seed + 300, { kind: i % 5 === 4 ? 'slab' : 'lump', height: i % 5 === 4 ? 1.3 : 0.9, res: 40 });
  else if (name.startsWith('huang')) g = buildBlock(seed, { type: 'huang', size, res: 30 });
  else g = buildBlock(seed, { type: 'qing', size, res: 22, round: 0.2, rough: 1.7 });   // 第 8 轮：棱更利、面更不平（0.4 / 1 时近看仍像枕头）
  _hi.set(key, g);
  return g;
}

/** 第 7 轮：近景镜头的前景孤石（镜头 14 水边太湖石组）：独立造型、高分辨率（同步，约 1 s 一块） */
export function taihuHero(seed, kind = 'peak', height = 2.2, res = 60, porosity = 0.6) {
  const key = `hero|${seed}|${kind}|${height}|${res}|${porosity}`;
  if (!_hi.has(key)) _hi.set(key, buildTaihu(seed, { kind, height, res, porosity, width: kind === 'peak' ? height * 0.5 : undefined }));
  return _hi.get(key);
}

export const bakeName = (name, tier) => `rk-${VERSION}-${tier}-${name}`;
export const tierOf = (qualityName) => (qualityName === 'preview' ? 'p' : 'h');

const _libs = new Map();
/** 读入（或生成）全部变体组。返回 { [set]: BufferGeometry[] }（同一页面内缓存） */
export async function loadLibrary(qualityName = 'high', only = null) {
  const tier = tierOf(qualityName);
  const key = tier + ':' + (only ? only.join(',') : '*');
  if (_libs.has(key)) return _libs.get(key);
  const lib = {};
  for (const name of Object.keys(SETS)) {
    if (only && !only.includes(name)) continue;
    const packed = await loadOrBuild(bakeName(name, tier), () => buildSet(name, tier));
    lib[name] = unpackSet(packed);
  }
  _libs.set(key, lib);
  return lib;
}

/** 烘焙用：生成全部组（两档） */
export async function bakeAll() {
  for (const tier of ['p', 'h']) for (const name of Object.keys(SETS)) await loadOrBuild(bakeName(name, tier), () => buildSet(name, tier));
}
