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
  }
  o.__shView = vis;
  return vis;
}

function shadowTest(o) {
  const S = SHADOW_CULL;
  S.stats.tested++;
  const n = o.userData.shadowCascades;
  if (n !== undefined && S.cascade >= n) { S.stats.culledCascade++; return false; }
  if (!castsIntoView(o)) { S.stats.culledView++; return false; }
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
      if (S.active && S.enabled && !shadowTest(this)) return false;
      // 实例网格（core/instcull.js 分箱后）带世界 AABB：阴影通道里用它代替过于保守的包围球
      if (S.active && S.enabled && this.userData.__icBox && !frustum.intersectsBox(this.userData.__icBox)) { S.stats.culledBox = (S.stats.culledBox || 0) + 1; return false; }
      const r = orig.call(this, frustum);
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
  sm.render = function (...a) {
    if (!S.enabled) return render.apply(this, a);
    S.widths = lighting.csm.lights.map((l) => l.shadow.camera.right - l.shadow.camera.left);
    S.heights = lighting.csm.lights.map((l) => l.shadow.camera.top - l.shadow.camera.bottom);
    S.active = true; S.cascade = -1; S.texel = 0;
    try { return render.apply(this, a); } finally { S.active = false; S.cascade = -1; S.texel = 0; }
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
