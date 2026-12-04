// 按镜头的地形 LOD（perf r3 添加）。
//
// buildTerrain() 用全部 11 个镜头的并集规划地块：每个镜头附近都细到 0.5–1 m，结果任何一个镜头都要
// 画所有镜头的细地块（镜头 11 主通道 11.6 M、四级阴影再 30–40 M 三角形，约 7 个三角形/像素）。
// 这里在 applyShot 时只为当前镜头重新规划（同样的 K、最小格距与岸线/陡坎加密规则，所以该镜头的
// 画面精度不变），按 512 m 桶合并以便视锥剔除和阴影剔除；并集网格保留（水面高度捕获、交互/自由机位用），
// 只是在正式镜头下隐藏。地块按 (x0, z0, size, 邻块倍数) 缓存，镜头之间共用。
//   ?terrainShotLod=0 关闭（对比用）
import * as THREE from 'three';
import { planChunks, neighborFactors } from './lod.js';
import { buildChunk } from './chunks.js';
import { SHOTS, CLOSE_SHOTS } from '../world/shots.js';
import { backFacingSubset } from '../core/shadowcull.js';

const BUCKET = 512;

function mergeBuckets(leaves, chunks) {
  const buckets = new Map();
  leaves.forEach((l, i) => {
    const B = Math.max(BUCKET, l.size);
    const key = `${Math.floor(l.x0 / B)},${Math.floor(l.z0 / B)},${B}`;
    let b = buckets.get(key);
    if (!b) { b = []; buckets.set(key, b); }
    b.push(i);
  });
  const out = [];
  for (const [key, ids] of buckets) {
    const c0 = chunks[ids[0]];
    const ox = c0.ox, oz = c0.oz;
    let nv = 0, ni = 0, minCell = Infinity;
    for (const i of ids) { nv += chunks[i].position.length / 3; ni += chunks[i].index.length; minCell = Math.min(minCell, leaves[i].cell); }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const i of ids) {
      const c = chunks[i], p = c.position, dx = c.ox - ox, dz = c.oz - oz;
      for (let k = 0; k < p.length; k += 3) { pos[vo * 3 + k] = p[k] + dx; pos[vo * 3 + k + 1] = p[k + 1]; pos[vo * 3 + k + 2] = p[k + 2] + dz; }
      nor.set(c.normal, vo * 3);
      for (let k = 0; k < c.index.length; k++) idx[io + k] = c.index[k] + vo;
      vo += p.length / 3; io += c.index.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    out.push({ key, geo, ox, oz, minCell, tris: ni / 3 });
  }
  return out;
}

/**
 * @param engine
 * @param unionRoot buildTerrain() 的并集网格组
 * @param mat 地面材质
 * @param planOpts 与并集相同的 planChunks 参数（不含 shots）
 */
export function installShotLOD(engine, unionRoot, mat, planOpts) {
  if (engine.params?.get?.('terrainShotLod') === '0') return;
  const chunkCache = new Map();
  const sets = new Map();
  const parent = new THREE.Group();
  parent.name = 'terrain-shot';
  unionRoot.add(parent); // 挂在并集组下：模块根的可见性开关（剖析、only=）一并生效
  let active = null;
  const show = (g) => {
    for (const c of unionRoot.children) if (c !== parent) c.visible = !g;
    for (const c of parent.children) c.visible = c === g;
    active = g;
  };
  const buildSet = (shot) => {
    const t0 = performance.now();
    const leaves = planChunks([shot], planOpts);
    const nbk = neighborFactors(leaves, planOpts.rootSize, planOpts.center);
    let reused = 0;
    const chunks = leaves.map((l, i) => {
      const k = `${l.x0},${l.z0},${l.size},${nbk[i].join('')}`;
      let c = chunkCache.get(k);
      if (c) reused++; else { c = buildChunk(l, nbk[i]); chunkCache.set(k, c); }
      return c;
    });
    const g = new THREE.Group();
    g.name = 'terrain-shot-' + shot.id;
    let tris = 0;
    for (const m of mergeBuckets(leaves, chunks)) {
      const mesh = new THREE.Mesh(m.geo, mat);
      mesh.name = 'terrain:' + shot.id + ':' + m.key;
      mesh.position.set(m.ox, 0, m.oz);
      const near = m.minCell <= 16; // 与并集相同：远处大块不投影
      mesh.castShadow = near; mesh.receiveShadow = true;
      mesh.userData.castShadow = near; mesh.userData.receiveShadow = true;
      // perf r4：阴影通道只画背光面子集（core/shadowcull.js backFacingSubset：高度场的遮挡只取决于背光面，
      // 结果与整块投影一致），四级级联都保留——远山脊、土山的投影不丢。地形阴影 6–11 M → 约 0.3–1 M 三角形。
      // （landscape r4 曾在这里设 shadowCascades = 2 来省三角形，背光面子集更省且不丢远处的山影，故替换）
      mesh.userData.shadowGeometry = (sun) => backFacingSubset(m.geo, sun);
      mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
      g.add(mesh);
      tris += m.tris;
    }
    parent.add(g);
    g.updateMatrixWorld(true);
    console.log(`[terrain] shot ${shot.id} LOD: ${leaves.length} chunks (${reused} reused) → ${g.children.length} meshes, ${(tris / 1e6).toFixed(2)} M tris, ${Math.round(performance.now() - t0)} ms`);
    return g;
  };
  engine.onShot((shot) => {
    // landscape r7：近景镜头 12 起（CLOSE_SHOTS）也按本镜头单独规划地块；并集网格仍只按 SHOTS（1–11 不变）
    const base = SHOTS.find((s) => String(s.id) === String(shot.id)) || CLOSE_SHOTS.find((s) => String(s.id) === String(shot.id));
    const same = base && base.pos.every((v, i) => Math.abs(v - shot.pos[i]) < 1e-3) && base.target.every((v, i) => Math.abs(v - shot.target[i]) < 1e-3);
    if (!same) { show(null); return; }
    let g = sets.get(base.id);
    if (!g) { g = buildSet(base); sets.set(base.id, g); }
    show(g);
    engine.ensurePatched?.();
  });
}
