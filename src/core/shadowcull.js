// 阴影投射者剔除（perf r3）。
//
// 级联阴影的每一级都会把落在它正交盒子里的网格整个重画一遍；第 2 轮末全世界 high 下阴影通道占了
// 每帧三角形的 80%（镜头外的整片景区、园外的远处网格都在远级联里反复绘制）。这里在 three 的阴影通道里
// 额外做两道剔除，画面不变：
//   1. 视相关：网格的包围球沿太阳光反方向扫掠到地面（影子能落到的范围），扫掠体与主相机视锥
//      （远平面截到 shadowMaxFar）不相交 → 它的影子不可能出现在画面里，不投影。
//   2. 子像素：网格包围球直径小于该级联阴影贴图的 1 个纹素 → 不投影（影子只是噪点）。
// 另外模块可以给网格设 userData.shadowCascades = n：只在前 n 级（近处）级联里投影
// （草、荷叶、芦苇这类贴地的细碎投影者，远级联里看不出来）。
//
// 实现：包住 renderer.shadowMap.render 标记"正在画阴影"，并给 Mesh/Points/Line.intersectsFrustum 打补丁
// （three r186 的主通道和阴影通道都通过它做视锥剔除）。frustumCulled = false 的对象不经过这里。
import * as THREE from 'three';
import { decimateCell } from './decimate.js';

export const SHADOW_CULL = {
  enabled: true,
  active: false,       // 正在渲染阴影贴图
  cascade: -1,         // 当前级联序号（按正交盒子宽度匹配）
  texel: 0,            // 当前级联的纹素世界尺寸（m）
  widths: [],          // 各级联正交盒子宽度
  mapSize: 2048,
  stamp: 0,            // 视相关剔除的缓存戳（相机或太阳变化时 +1）
  frustum: new THREE.Frustum(),
  sunDir: new THREE.Vector3(0, 1, 0), // 指向太阳
  maxLen: 1500,        // 扫掠长度上限（m）
  groundY: -6,         // 扫掠到的最低地面
  instTexels: 1.5,     // 实例直径小于这么多纹素就不进该级联
  count: false,        // 剖析时置 true：按级联累计三角形
  cascadeTris: [],
  cascadeTrisAll: [],   // 剖析：renderBufferDirect 实际提交的三角形（含 frustumCulled = false 的对象）
  objTris: new Map(),   // 剖析：对象 → [级联 0..3, 合计]
  swapGeometry: true,
  sliceCull: true,      // 级联切片剔除（见 cascadeSlices）
  slicePad: [0.25, 0.35], // 切片前后余量（按切片长度）：淡入淡出区与扫掠体近似（slicePadMode = 'fixed' 时用）
  slicePadMode: 'exact',  // perf r5：按 CSMShader 的淡入淡出区精确计算余量（见 cascadeSlices）；?shadowSlicePad=fixed 恢复旧余量
  slices: null,
  proxy: true,          // 逐级联植被代理换顶点聚类低模（格距 proxyTexels 个纹素）；单个实例 ≥ proxyMinTris 才换
  proxyTexels: 1.5, proxyMinTris: 400,
  proxyTexelsFar: 3,    // 第 farFrom 级起植被代理的格距（纹素）
  farProxy: true,       // 大网格在远级联换低模（见 farProxy）
  farFrom: 2, farTexels: 1.5, farMinTris: 20000,
  meshFarFrom: 1,       // 大网格从第几级级联起换低模
  lodResolver: null,    // (源实例网格, 级联) → 阴影用几何 | null（不投影）| undefined（不换）   // 阴影通道里换用 userData.shadowGeometry（地形背光面子集等）
  cullUnbounded: true,  // 阴影通道里把 frustumCulled = false 的实例网格（植被分页、道具 LOD）换成逐级联代理
  stats: { tested: 0, culledView: 0, culledTexel: 0, culledCascade: 0 },
};

const _s = new THREE.Sphere();
const _m = new THREE.Matrix4();
const _key = [];

/** 计算对象的世界包围球（InstancedMesh 用实例包围球）；没有则返回 null */
function worldSphere(o, out) {
  let bs = null;
  if (o.isInstancedMesh || o.isBatchedMesh) {
    if (o.boundingSphere === null) o.computeBoundingSphere();
    bs = o.boundingSphere;
  } else {
    const g = o.geometry;
    if (!g) return null;
    if (g.boundingSphere === null) g.computeBoundingSphere();
    bs = g.boundingSphere;
  }
  if (!bs || !(bs.radius >= 0) || !Number.isFinite(bs.radius)) return null;
  return out.copy(bs).applyMatrix4(o.matrixWorld);
}

/** 实例网格单个实例的世界半径（抽样最多 64 个实例的缩放；按 count 与几何缓存） */
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _sc = new THREE.Vector3();
function instRadius(o) {
  const g = o.geometry;
  if (o.__shInstKey === g && o.__shInstN === o.count) return o.__shInstR;
  if (g.boundingSphere === null) g.computeBoundingSphere();
  let smax = 0;
  const n = o.count, step = Math.max(1, Math.floor(n / 64));
  for (let i = 0; i < n; i += step) {
    o.getMatrixAt(i, _m);
    _m.decompose(_v, _q, _sc);
    smax = Math.max(smax, Math.abs(_sc.x), Math.abs(_sc.y), Math.abs(_sc.z));
  }
  o.matrixWorld.decompose(_v, _q, _sc);
  const ws = Math.max(Math.abs(_sc.x), Math.abs(_sc.y), Math.abs(_sc.z));
  o.__shInstKey = g; o.__shInstN = n;
  o.__shInstR = (g.boundingSphere?.radius || 0) * (smax || 1) * ws;
  return o.__shInstR;
}

/** 视相关测试：影子扫掠体是否可能落进画面 */
function castsIntoView(o) {
  const S = SHADOW_CULL;
  if (o.__shStamp === S.stamp) return o.__shView;
  o.__shStamp = S.stamp;
  let vis = true;
  const s = worldSphere(o, _s);
  if (s) {
    const d = S.sunDir;
    // 沿 -sunDir 从包围球顶走到地面所需长度
    const top = s.center.y + s.radius - S.groundY;
    const t = Math.min(S.maxLen, Math.max(0, top) / Math.max(0.05, d.y));
    // 胶囊 [c, c - d·t] 半径 r 的外接球
    s.center.addScaledVector(d, -t * 0.5);
    s.radius += t * 0.5;
    vis = S.frustum.intersectsSphere(s);
    (o.__shSw ||= new THREE.Sphere()).copy(s);
  } else o.__shSw = null;
  o.__shView = vis;
  return vis;
}

function shadowTest(o) {
  const S = SHADOW_CULL;
  S.stats.tested++;
  const n = o.userData.shadowCascades;
  if (n !== undefined && S.cascade >= n) { S.stats.culledCascade++; return false; }
  if (!castsIntoView(o)) { S.stats.culledView++; return false; }
  // 级联切片：影子扫掠体落不进第 k 级负责的那段视锥（含淡入淡出余量）→ 不进第 k 级
  if (S.sliceCull && S.slices && S.cascade >= 0 && o.__shSw && !S.slices[S.cascade]?.intersectsSphere(o.__shSw)) { S.stats.culledSlice = (S.stats.culledSlice || 0) + 1; return false; }
  // 子像素投影者：普通网格看整体包围球；实例网格看单个实例（草、荷叶、芦苇、碎石在远级联里只是噪点）
  if (S.texel > 0) {
    if (o.isInstancedMesh) {
      if (instRadius(o) * 2 < S.texel * S.instTexels) { S.stats.culledTexel++; return false; }
    } else {
      const s = worldSphere(o, _s);
      if (s && s.radius * 2 < S.texel) { S.stats.culledTexel++; return false; }
    }
  }
  return true;
}

// ------------------------------------------------------------------ 无包围体实例网格的逐级联代理（perf r4）
// 植被（vegetation/instances.js）与道具 LOD（props/lod.js）的实例网格设了 frustumCulled = false（实例随相机
// 重排，包围球会过期），而且每一页的实例散布全园，于是每一页在四级级联里都整页重画：第 3 轮末 4K high 下
// 植被阴影约 70 M 三角形，是全场最大的一项。
// 做法：阴影通道期间让这些网格不投影，换成"每级联一个代理"：代理只装落进该级联正交盒子、且影子能落进
// 画面（沿太阳扫掠与主视锥相交）、且直径不小于 instTexels 个纹素的实例。同一页的 bark/blob/card 共用
// 实例缓冲，所以代理缓冲也按 (源缓冲, 级联) 共用，每个样本每页只筛一次。主通道完全不受影响。
// 结果与原来逐像素一致（被剔掉的实例本来就画不进该级联、或影子落不进画面、或小于纹素）。
const _IDENT = new THREE.Matrix4(), _bm = new THREE.Matrix4();
const _fr = new THREE.Frustum(), _pv = new THREE.Matrix4(), _sp = new THREE.Sphere(), _sw = new THREE.Sphere();
const UNB = { group: null, pool: new Map(), used: [], hidden: [] };

function unboundedList(scene) {
  const out = [];
  scene.traverseVisible((o) => {
    if (!o.isInstancedMesh || o.frustumCulled || !o.castShadow || o.count <= 0 || o.userData.shadowNoCull) return;
    if (!o.matrixWorld.equals(_IDENT)) return;
    for (const a of Object.values(o.geometry.attributes)) if (a.isInstancedBufferAttribute) return; // 几何上另有逐实例属性：不处理
    out.push(o);
  });
  return out;
}

/** 代理（按源网格与级联复用对象，实例缓冲按源缓冲与级联复用） */
function proxyFor(o, c, bufs) {
  let key = o.uuid + ':' + c, p = UNB.pool.get(key);
  if (!p) {
    p = new THREE.InstancedMesh(o.geometry, o.material, 1);
    p.name = o.name + '#sh' + c;
    p.matrixAutoUpdate = false; p.matrixWorldAutoUpdate = false;
    p.userData.__shOnly = c; p.userData.noPatch = true;
    UNB.pool.set(key, p);
  }
  // 阴影低模：按该级联的纹素选顶点聚类格距（格距 ≈ proxyTexels 个纹素 / 实例平均缩放）。
  // 透明测试的叶片卡（alphaTest、贴图）与多材质几何不换（聚类会打乱 uv）
  let geo = o.geometry;
  const S = SHADOW_CULL, dm = o.customDepthMaterial;
  // 模块提供的更粗一级 LOD（world/index.js 为植被注册 lodResolver：远级联用 L3 树冠投影）
  const g2 = S.proxy && S.lodResolver ? S.lodResolver(o, c) : undefined;
  let n = bufs.n;
  if (g2 === null) n = 0;
  else if (g2) geo = g2;
  else if (S.proxy && n && bufs.texel > 0 && !Array.isArray(o.material) && !geo.groups.length && !(o.material.alphaTest > 0) && !o.material.map && !(dm && (dm.alphaTest > 0 || dm.map))) {
    const tri = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    if (tri >= S.proxyMinTris) geo = decimateCell(geo, (bufs.texel * (c >= S.farFrom ? S.proxyTexelsFar : S.proxyTexels)) / Math.max(1e-3, bufs.sSum / n));
  }
  p.geometry = geo; p.material = o.material; p.userData.__shSrc = o;
  p.instanceMatrix = bufs.m; p.instanceColor = bufs.c;
  p.count = n;
  p.castShadow = true; p.receiveShadow = o.receiveShadow; p.frustumCulled = true;
  p.customDepthMaterial = o.customDepthMaterial; p.customDistanceMaterial = o.customDistanceMaterial;
  p.onBeforeShadow = o.onBeforeShadow; p.onAfterShadow = o.onAfterShadow;
  p.layers.mask = o.layers.mask;
  return p;
}

const _bufCache = new Map(); // 源 instanceMatrix → [每级联 {m, c, n, cap}]
function cascadeBuffers(o, cascades) {
  const src = o.instanceMatrix, n = o.count;
  let ent = _bufCache.get(src);
  if (ent && ent.stamp === UNB.stamp) return ent.per;
  const cap = src.count;
  if (!ent || ent.cap !== cap || ent.hasColor !== !!o.instanceColor) {
    ent = { cap, hasColor: !!o.instanceColor, per: cascades.map(() => ({
      m: new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(THREE.DynamicDrawUsage),
      c: o.instanceColor ? new THREE.InstancedBufferAttribute(new Float32Array(cap * o.instanceColor.itemSize), o.instanceColor.itemSize).setUsage(THREE.DynamicDrawUsage) : null,
      n: 0, sSum: 0,
    })) };
    _bufCache.set(src, ent);
  }
  ent.stamp = UNB.stamp;
  const g = o.geometry;
  if (g.boundingSphere === null) g.computeBoundingSphere();
  const gs = g.boundingSphere, a = src.array, col = o.instanceColor;
  const S = SHADOW_CULL, d = S.sunDir, dy = Math.max(0.05, d.y);
  for (const b of ent.per) { b.n = 0; b.sSum = 0; }
  for (let i = 0; i < n; i++) {
    _bm.fromArray(a, i * 16);
    const e = _bm.elements;
    const r = gs.radius * Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10]));
    _sp.center.copy(gs.center).applyMatrix4(_bm); _sp.radius = r;
    const cx = _sp.center.x, cy = _sp.center.y, cz = _sp.center.z;
    // 影子能否落进画面（与 castsIntoView 同一判据，逐实例）
    const t = Math.min(S.maxLen, Math.max(0, cy + r - S.groundY) / dy);
    _sp.center.set(cx - d.x * t * 0.5, cy - d.y * t * 0.5, cz - d.z * t * 0.5); _sp.radius = r + t * 0.5;
    if (!S.frustum.intersectsSphere(_sp)) continue;
    _sp.center.set(cx, cy, cz); _sp.radius = r;
    // 扫掠球（与 castsIntoView 同一判据），用于逐级联切片测试
    _sw.center.set(cx - d.x * t * 0.5, cy - d.y * t * 0.5, cz - d.z * t * 0.5); _sw.radius = r + t * 0.5;
    for (let k = 0; k < cascades.length; k++) {
      const C = cascades[k];
      if (2 * r < C.texel * S.instTexels) continue;
      if (S.sliceCull && S.slices?.[k] && !S.slices[k].intersectsSphere(_sw)) continue;
      if (!C.frustum.intersectsSphere(_sp)) continue;
      const b = ent.per[k];
      b.m.array.set(a.subarray(i * 16, i * 16 + 16), b.n * 16);
      if (col) { const sz = col.itemSize; for (let j = 0; j < sz; j++) b.c.array[b.n * sz + j] = col.array[i * sz + j]; }
      b.n++; b.sSum += r / gs.radius;
    }
  }
  for (const b of ent.per) { if (b.n) { b.m.needsUpdate = true; if (b.c) b.c.needsUpdate = true; } }
  return ent.per;
}

function beginUnbounded(scene, lights) {
  const S = SHADOW_CULL;
  const list = unboundedList(scene);
  if (!list.length) return false;
  UNB.stamp = (UNB.stamp || 0) + 1;
  // 各级联的正交视锥（与 three 阴影通道里的一致：先按灯更新阴影相机矩阵）
  const cascades = lights.map((l, i) => {
    l.shadow.updateMatrices(l);
    const cam = l.shadow.camera;
    _pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const f = new THREE.Frustum().setFromProjectionMatrix(_pv);
    void _fr;
    return { frustum: f, texel: Math.min(S.widths[i] ?? Infinity, S.heights?.[i] ?? Infinity) / S.mapSize };
  });
  if (!UNB.group) { UNB.group = new THREE.Group(); UNB.group.name = 'shadow-proxies'; UNB.group.matrixAutoUpdate = false; UNB.group.matrixWorldAutoUpdate = false; }
  const grp = UNB.group;
  grp.clear();
  UNB.hidden = [];
  for (const o of list) {
    const per = cascadeBuffers(o, cascades);
    o.castShadow = false;
    UNB.hidden.push(o);
    per.forEach((b, c) => { if (b.n) { b.texel = cascades[c].texel; const p = proxyFor(o, c, b); if (p.count) grp.add(p); } });
  }
  scene.add(grp);
  grp.updateMatrixWorld(true);
  return true;
}
function endUnbounded(scene) {
  for (const o of UNB.hidden) o.castShadow = true;
  UNB.hidden = [];
  if (UNB.group) { scene.remove(UNB.group); UNB.group.clear(); }
}


// ------------------------------------------------------------------ 阴影专用几何（perf r4）
// 网格可以设 userData.shadowGeometry = (sunDir) => BufferGeometry | null：阴影通道期间临时换成它
// （null = 这次不投影），渲完换回。用途：地形只投"背光面"（见 backFacingSubset）、叠石用低模投影等。
const SWAP = { list: [] };
function beginSwaps(scene) {
  const S = SHADOW_CULL;
  scene.traverseVisible((o) => {
    const f = o.userData.shadowGeometry;
    if (!f || !o.castShadow) return;
    const g = typeof f === 'function' ? f(S.sunDir) : f;
    if (g === o.geometry) return;
    SWAP.list.push([o, o.geometry, o.castShadow]);
    if (!g) { o.castShadow = false; return; }
    o.geometry = g;
  });
}
function endSwaps() {
  for (const [o, g, cast] of SWAP.list) { o.geometry = g; o.castShadow = cast; }
  SWAP.list.length = 0;
}

/**
 * 只保留背光（面法线 · 太阳方向 < margin）三角形的索引子集，与原几何共用顶点属性。
 * 高度场（地形）自身投出的影子只由背光面决定：太阳光线从受光坡进入地形，必从背光坡穿出，
 * 所以只画背光面得到的深度足以判断遮挡；受光面上的点不会被比它更远的背光面误判（同 three 的
 * shadowSide = BackSide 做法）。太阳 35° 时地形的背光面通常不到 5%。按 (几何, 太阳方向) 缓存。
 * 要求：网格只有平移（不旋转、不缩放），sunDir 为世界方向（指向太阳）。
 */
const _bfCache = new WeakMap();
export function backFacingSubset(geo, sunDir, margin = 0.06) {
  const key = `${sunDir.x.toFixed(3)},${sunDir.y.toFixed(3)},${sunDir.z.toFixed(3)}`;
  const c = _bfCache.get(geo);
  if (c && c.key === key) return c.geo;
  const p = geo.attributes.position.array, idx = geo.index.array;
  const out = new (idx.constructor)(idx.length);
  let n = 0;
  const sx = sunDir.x, sy = sunDir.y, sz = sunDir.z;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[d] - p[a], vy = p[d + 1] - p[a + 1], vz = p[d + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len === 0) continue;
    // 三角形的朝向按其绕序（three 默认逆时针为正面）；ny < 0 说明绕序相反，按朝上处理
    const sgn = ny < 0 ? -1 : 1;
    if ((sgn * (nx * sx + ny * sy + nz * sz)) / len < margin) { out[n++] = idx[t]; out[n++] = idx[t + 1]; out[n++] = idx[t + 2]; }
  }
  let g = null;
  if (n) {
    g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(geo.attributes)) g.setAttribute(name, a);
    g.setIndex(new THREE.BufferAttribute(out.slice(0, n), 1));
    if (geo.boundingSphere === null) geo.computeBoundingSphere();
    g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox;
  }
  // 注意：旧子集不能 dispose()（three 会连同共用的顶点缓冲一起删掉）；太阳方向只随镜头变，泄漏可忽略
  _bfCache.set(geo, { key, geo: g });
  return g;
}

// ------------------------------------------------------------------ 远级联低模（perf r4）
// 按景区合并的大网格（屋面瓦、石作、叠石块）在远级联（第 farFrom 级起，纹素 0.15–0.6 m）里按纹素尺寸
// 做顶点聚类低模投影：intersectsFrustum 通过后、three 取几何之前把 geometry 换掉，阴影通道结束时换回。
// 近处两级保持原模（近景接触阴影、檐下阴影不变）。userData.shadowProxy === false 的网格不换。
const FAR = { swapped: [] };
function farProxy(o) {
  const S = SHADOW_CULL;
  const g0 = o.__shGeo0 || o.geometry;
  if (S.cascade < S.meshFarFrom || o.isInstancedMesh || o.userData.shadowProxy === false || o.userData.shadowGeometry || o.userData.__shOnly !== undefined) {
    if (o.__shGeo0) o.geometry = o.__shGeo0;
    return;
  }
  const tri = (g0.index ? g0.index.count : g0.attributes.position?.count || 0) / 3;
  if (tri < S.farMinTris || g0.groups.length > 1 || Array.isArray(o.material) || Object.keys(g0.morphAttributes || {}).length) return;
  const m = o.material, dm = o.customDepthMaterial;
  if (m.alphaTest > 0 || m.map || m.alphaMap || (dm && (dm.alphaTest > 0 || dm.map))) return;
  const e = o.matrixWorld.elements;
  const sc = Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10])) || 1;
  const t0 = performance.now();
  const g = decimateCell(g0, (S.texel * S.farTexels) / sc);
  S.stats.proxyMs = (S.stats.proxyMs || 0) + performance.now() - t0;
  if (g === g0) { if (o.__shGeo0) o.geometry = g0; return; }
  if (g.boundingSphere !== g0.boundingSphere) { if (g0.boundingSphere === null) g0.computeBoundingSphere(); g.boundingSphere = g0.boundingSphere; }
  if (!o.__shGeo0) { o.__shGeo0 = g0; FAR.swapped.push(o); }
  o.geometry = g;
}
function endFarProxy() {
  for (const o of FAR.swapped) { o.geometry = o.__shGeo0; o.__shGeo0 = null; }
  FAR.swapped.length = 0;
}

// ------------------------------------------------------------------ 级联切片剔除（perf r4）
// 第 k 级阴影贴图只被落在第 k 段视锥（csm.frustums[k]，加上淡入淡出区）里的接收面采样。投影者的影子
// 扫掠体（castsIntoView 里算的胶囊外接球）与这段视锥不相交 → 它画进第 k 级也没有接收面会用到，可以不画。
// 太阳方向接近视线方向（西洋楼镜头逆光 3/4 光）时，远级联的正交盒子在光空间里会把近处整片都包进去，
// 这一步把近处的投影者从远级联里拿掉（第 3 轮末这类网格在四级里各画一遍）。
// perf r5：余量按 three CSMShader 的实际淡入淡出区计算（slicePad = 'exact'）。着色器里归一化深度
// linearDepth = z / (shadowFar − near)，边界 e 两侧各延伸 margin / 2 = 0.125·e²；所以第 k 级的接收面深度
// 范围是 [n − 0.125·n²/D, f + 0.125·f²/D]（D = shadowFar − near，n、f 为切片前后平面的视深）。
// 原来的固定余量（切片长度的 25% / 35%）比这宽得多：中景整片树在相邻两级里各画一遍。
// 再加 5% 切片长度 + 3 m 的安全量（抖动、软阴影太阳盘）。最后一级的远端不收紧（接收面一直用到正交盒子边）。
const _slCam = new THREE.PerspectiveCamera();
function cascadeSlices(csm, camera) {
  const exact = SHADOW_CULL.slicePadMode === 'exact';
  const F = SHADOW_CULL.slicePad;
  const D = Math.max(1, Math.min(camera.far, csm.maxFar) - camera.near);
  const last = csm.frustums.length - 1;
  return csm.frustums.map((fr, i) => {
    const n = -fr.vertices.near[0].z, f = -fr.vertices.far[0].z;
    const safe = (f - n) * 0.05 + 3;
    const padN = exact ? (0.125 * n * n) / D + safe : (f - n) * F[0] + n * 0.05;
    const padF = exact && i < last ? (0.125 * f * f) / D + safe : (f - n) * F[1];
    _slCam.fov = Math.min(170, camera.fov * 1.04); _slCam.aspect = camera.aspect * 1.02;
    _slCam.near = Math.max(camera.near, i === 0 ? camera.near : n - padN);
    _slCam.far = f + padF;
    _slCam.updateProjectionMatrix();
    _pv.multiplyMatrices(_slCam.projectionMatrix, camera.matrixWorldInverse);
    return new THREE.Frustum().setFromProjectionMatrix(_pv);
  });
}

let installed = false;
/** 安装补丁（每个页面一次）。lighting：core/lighting.js 的 Lighting（取 CSM 灯光） */
export function installShadowCull(renderer, lighting, quality) {
  if (installed) return;
  installed = true;
  const S = SHADOW_CULL;
  S.mapSize = quality.shadowMapSize;
  for (const C of [THREE.Mesh, THREE.Points, THREE.Line]) {
    const orig = C.prototype.intersectsFrustum;
    C.prototype.intersectsFrustum = function (frustum) {
      // 逐级联代理：只进自己那一级
      if (S.active && this.userData.__shOnly !== undefined) return S.cascade === this.userData.__shOnly;
      if (S.active && S.enabled && !shadowTest(this)) return false;
      // 实例网格（core/instcull.js 分箱后）带世界 AABB：阴影通道里用它代替过于保守的包围球
      const box = S.active && S.enabled ? this.userData.__icBox : null;
      if (box && !frustum.intersectsBox(box)) { S.stats.culledBox = (S.stats.culledBox || 0) + 1; return false; }
      const r = orig.call(this, frustum);
      if (r && S.active && S.enabled && S.farProxy) farProxy(this);
      // 剖析：按级联累计三角形（src/test/perf.js 读取 SHADOW_CULL.cascadeTris）
      if (r && S.active && S.count) {
        const g = this.geometry;
        let n = (g.index ? g.index.count : g.attributes.position?.count || 0) / 3;
        if (this.isInstancedMesh) n *= this.count;
        S.cascadeTris[S.cascade] = (S.cascadeTris[S.cascade] || 0) + n;
      }
      return r;
    };
  }
  const sm = renderer.shadowMap;
  const render = sm.render;
  // three 的 WebGLShadowMap 按灯光顺序逐个渲染；每个灯的视锥在 intersectsFrustum 之前由它设置。
  // 用平面常数识别当前级联：正交盒子宽度 = 左右两平面常数之和。
  const planesWidth = (f) => f.planes[0].constant + f.planes[1].constant;
  const origSetFrom = THREE.Frustum.prototype.setFromProjectionMatrix;
  THREE.Frustum.prototype.setFromProjectionMatrix = function (...a) {
    const r = origSetFrom.apply(this, a);
    if (S.active) {
      const w = planesWidth(this);
      let best = -1, bd = Infinity;
      const h = this.planes[2].constant + this.planes[3].constant;
      S.widths.forEach((cw, i) => { const dd = Math.abs(cw - w) + Math.abs((S.heights?.[i] ?? 0) - h); if (dd < bd) { bd = dd; best = i; } });
      S.cascade = best;
      S.texel = best >= 0 ? Math.min(S.widths[best], S.heights?.[best] ?? Infinity) / S.mapSize : 0;
    }
    return r;
  };
  // 剖析（S.count）：包住 renderBufferDirect，按级联、按对象累计阴影通道实际提交的三角形
  // （frustumCulled = false 的对象不经过 intersectsFrustum，只有这里能数到）
  const rbd = renderer.renderBufferDirect;
  const countingRBD = function (camera, fog, geometry, material, object, group) {
    let n = geometry.index ? geometry.index.count : geometry.attributes.position?.count || 0;
    if (geometry.drawRange && geometry.drawRange.count !== Infinity) n = Math.min(n, geometry.drawRange.count);
    if (group) n = Math.min(n, group.count);
    n /= 3;
    if (object.isInstancedMesh) n *= object.count;
    else if (geometry.isInstancedBufferGeometry) n *= Math.min(geometry.instanceCount, geometry._maxInstanceCount ?? Infinity);
    const c = Math.max(0, S.cascade);
    S.cascadeTrisAll[c] = (S.cascadeTrisAll[c] || 0) + n;
    const e = S.objTris.get(object) || [0, 0, 0, 0, 0];
    e[c] += n; e[4] += n;
    S.objTris.set(object, e);
    return rbd.call(this, camera, fog, geometry, material, object, group);
  };
  sm.render = function (lights, scene, camera) {
    if (!S.enabled) return render.call(this, lights, scene, camera);
    S.widths = lighting.csm.lights.map((l) => l.shadow.camera.right - l.shadow.camera.left);
    S.heights = lighting.csm.lights.map((l) => l.shadow.camera.top - l.shadow.camera.bottom);
    S.active = true; S.cascade = -1; S.texel = 0;
    if (S.sliceCull) S.slices = cascadeSlices(lighting.csm, camera);
    // 级联序号 = 灯在 CSM 里的序号（lights 里还可能有别的投影灯：只取 CSM 的）
    const csmLights = lighting.csm.lights.filter((l) => lights.includes(l));
    if (S.swapGeometry) beginSwaps(scene);
    const unb = S.cullUnbounded && csmLights.length === lighting.csm.lights.length ? beginUnbounded(scene, csmLights) : false;
    if (S.count) renderer.renderBufferDirect = countingRBD;
    try { return render.call(this, lights, scene, camera); } finally {
      S.active = false; S.cascade = -1; S.texel = 0;
      if (S.count) renderer.renderBufferDirect = rbd;
      if (unb) endUnbounded(scene);
      endFarProxy(); // 先换回远级联低模，再换回阴影专用几何（顺序不能反）
      endSwaps();
    }
  };
}

/** 每个样本前调用：相机或太阳（未抖动）变了就更新视锥与缓存戳 */
export function updateShadowView(camera, sunDir, maxFar) {
  const S = SHADOW_CULL;
  const e = camera.matrixWorld.elements;
  const k = [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10], e[12], e[13], e[14], camera.fov, camera.aspect, camera.near, maxFar, sunDir.x, sunDir.y, sunDir.z];
  let same = _key.length === k.length;
  if (same) for (let i = 0; i < k.length; i++) if (Math.abs(_key[i] - k[i]) > 1e-4) { same = false; break; }
  if (same) return;
  _key.length = 0; _key.push(...k);
  S.stamp++;
  S.sunDir.copy(sunDir).normalize();
  // 视锥：用未抖动的投影，远平面截到阴影最远距离；四周放宽一点（相机抖动、景深）
  const far = Math.min(camera.far, maxFar);
  const pc = new THREE.PerspectiveCamera(Math.min(170, camera.fov * 1.04), camera.aspect * 1.02, camera.near, far);
  _m.multiplyMatrices(pc.projectionMatrix, camera.matrixWorldInverse);
  // 注意：此处不能触发级联识别（S.active 为 false）
  S.frustum.setFromProjectionMatrix(_m);
}

// ------------------------------------------------------------------ 级联盒子贴合接收面（perf r3）
// three 的 CSM 用"旋转不变"的方盒（切片对角线长）做每一级的正交盒子：镜头 3 的第 0 级就有 628 m 宽、
// 第 3 级 5 km 宽，结果每一级都把近处的整片内容重画一遍（四级各 10–20 M 三角形）。
// 这里每个样本在 csm.update() 之后重新贴合：把视锥切片与"接收面高度带"（y ∈ [ymin, ymax]，园内地面、
// 建筑、树都在其中）求交，取它在光空间的 xy 包围盒做正交盒子。切片外的接收者本来就不采样这一级，
// 投影者沿光线方向的深度范围不变（lightMargin），所以影子不会丢；盒子变小 → 纹素更细、阴影更锐，
// 同时视锥剔除能把大部分投影者挡在盒外。盒子尺寸按 1/32 倍频程量化、中心按纹素对齐，减少运镜时的闪烁。
const _lo = new THREE.Matrix4(), _loInv = new THREE.Matrix4(), _o = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _pts = Array.from({ length: 8 }, () => new THREE.Vector3());
const _cand = [];
const _bb = new THREE.Box3(), _c = new THREE.Vector3(), _t = new THREE.Vector3();
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

export const CASCADE_FIT = { enabled: true, ymin: -12, ymax: 80, depthPad: [0.12, 0.2], pad: 0.03 };

export function fitCascades(csm, camera) {
  const F = CASCADE_FIT;
  if (!F.enabled) return;
  _lo.lookAt(_o, csm.lightDirection, _up);
  _loInv.copy(_lo).invert();
  const fr = csm.frustums;
  for (let i = 0; i < fr.length; i++) {
    const vn = fr[i].vertices.near, vf = fr[i].vertices.far;
    // 视空间顶点（含前后余量：级联之间的淡入淡出区）
    for (let j = 0; j < 4; j++) {
      const a = vn[j], b = vf[j];
      _pts[j].lerpVectors(a, b, i === 0 ? 0 : -F.depthPad[0]);
      _pts[j + 4].lerpVectors(a, b, 1 + F.depthPad[1]);
    }
    for (const p of _pts) p.applyMatrix4(camera.matrixWorld);
    _cand.length = 0;
    for (const p of _pts) if (p.y >= F.ymin && p.y <= F.ymax) _cand.push(p.clone());
    for (const [a, b] of EDGES) {
      const A = _pts[a], B = _pts[b];
      for (const y of [F.ymin, F.ymax]) {
        const da = A.y - y, db = B.y - y;
        if (da * db < 0) _cand.push(new THREE.Vector3().lerpVectors(A, B, da / (da - db)));
      }
    }
    const light = csm.lights[i], cam = light.shadow.camera;
    if (_cand.length === 0) continue; // 切片完全在高度带之外：保留 three 的默认盒子
    _bb.makeEmpty();
    for (const p of _cand) _bb.expandByPoint(p.applyMatrix4(_loInv));
    const size = csm.shadowMapSize;
    // 长方形盒子（three 默认是正方形：远级联的正方形会把近处整片也包进去）；尺寸量化 2^(k/32)，不超过默认盒子
    const q = (v) => Math.min(Math.pow(2, Math.ceil(Math.log2(Math.max(v, 1)) * 32) / 32), cam.userData.__defHW0 ?? Infinity);
    const hw = q((_bb.max.x - _bb.min.x) * (0.5 + F.pad)), hh = q((_bb.max.y - _bb.min.y) * (0.5 + F.pad));
    const tx = (2 * hw) / size, ty = (2 * hh) / size;
    _bb.getCenter(_c);
    _c.x = Math.floor(_c.x / tx) * tx;
    _c.y = Math.floor(_c.y / ty) * ty;
    _c.z = _bb.max.z + csm.lightMargin;
    _c.applyMatrix4(_lo);
    light.position.copy(_c);
    light.target.position.copy(_c).add(csm.lightDirection);
    cam.left = -hw; cam.right = hw; cam.top = hh; cam.bottom = -hh;
    cam.updateProjectionMatrix();
  }
}

/** refreshCSM（updateFrustums）之后调用：记下 three 默认盒子的半宽作为上限 */
export function noteDefaultCascades(csm) {
  for (const l of csm.lights) { const c = l.shadow.camera; c.userData.__defHW0 = (c.right - c.left) * 0.5; }
}
