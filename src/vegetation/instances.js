// 移植自 athenaion src/vegetation/instances.js（MIT，见 NOTICE）：植被实例管理（按镜头分 LOD、逐实例剔除、阴影体扩展）。
// Instance manager: every tree variant has 4 LOD geometries (each split into bark / blob / card
// parts, one material each). Instances are re-bucketed into LODs from the CURRENT camera
// (projected size in pixels) and culled per instance against the view frustum extended toward
// the sun (so off-screen trees still cast their shadows into view). Re-bucketing runs on every
// shot change, whenever the camera moved (video / interactive), and costs a few ms.
import * as THREE from 'three';
import { ATMO } from '../core/atmosphere.js';
import { windDepthMaterial, FOL_NEAR } from '../materials/foliage.js';
import { decimateCell } from '../core/decimate.js';
import { SHADOW_CULL } from '../core/shadowcull.js';
import { normalAt, isWater } from '../world/heightfield.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0), _up = new THREE.Vector3(), _qt = new THREE.Quaternion();
const _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
const MAX_TRIS = 350000;
// 第 8 轮：近景镜头水面反射的分档系数（投影像素 × REFL_K 再按 PX 阈值选级）
const REFL_K = 0.3;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/**
 * 第 9 轮：叶团的阴影代理。把几何按连通分量（顶点按位置合并）拆开，每个分量（一个叶团 / 云片垫）换成一个
 * 六棱双锥（小叶团用八面体）：赤道顶点取分量在各水平方向上的支撑距离（贴合扁长的云片），上下两个顶点取最高、最低点。
 * 8–12 个三角形代替 16–60 个。只用于中远级联（纹素 ≥ 0.25 m）的阴影深度：轮廓误差 < 叶团尺度的 15%，
 * 叶团之间的透空完全保留（不像顶点聚类那样把相邻叶团粘成一团）。顶点属性（aFol 等，风摆用）取分量的平均。
 * 小于 minTris 的分量原样保留。结果按几何缓存。
 */
const _hullCache = new WeakMap(), _hullCache2 = new WeakMap();
// coarse = true（第 2 级起的远级联，纹素 ≥ 0.3 m）：大分量用八面体（8 面）、小叶团用三棱双锥（6 面）。
// （试过把相交的叶团并组：簇团半径 ≈ 1.3 m，合并后要么几乎不并、要么层层相连粘成一团，不划算）
// cell > 0（纹素 ≥ 0.5 m 的远级联）：质心落在同一个 cell 米立方格里的分量并成一组再求双锥（叶团间的缝本来就小于纹素）。
export function blobHullProxy(geo, coarse = false, cell = 0, minTris = 10) {
  const HC = coarse ? _hullCache2 : _hullCache;
  let hc = HC.get(geo);
  if (!hc) HC.set(geo, (hc = new Map()));
  if (hc.has(cell)) return hc.get(cell);
  const pos = geo.attributes.position, n = pos.count;
  const idx = geo.index ? geo.index.array : null;
  const T = idx ? idx.length : n;
  // 并查集：共享索引 + 位置相同（接缝处的重复顶点）
  const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
  const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  const pmap = new Map();
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos.getX(i) * 1e4) + ',' + Math.round(pos.getY(i) * 1e4) + ',' + Math.round(pos.getZ(i) * 1e4);
    const j = pmap.get(k); if (j === undefined) pmap.set(k, i); else uni(i, j);
  }
  for (let t = 0; t + 2 < T; t += 3) { const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2; uni(a, b); uni(b, c); }
  const comp = new Map(); // 根 → { verts:[], tris:[] }
  for (let t = 0; t + 2 < T; t += 3) {
    const a = idx ? idx[t] : t, r = find(a);
    let e = comp.get(r); if (!e) comp.set(r, (e = { tris: [] }));
    e.tris.push(a, idx ? idx[t + 1] : t + 1, idx ? idx[t + 2] : t + 2);
  }
  if (cell > 0) {
    const grp = new Map();
    for (const e of comp.values()) {
      let x = 0, y = 0, z = 0;
      for (const v of e.tris) { x += pos.getX(v); y += pos.getY(v); z += pos.getZ(v); }
      const k3 = e.tris.length;
      const key = Math.floor(x / k3 / cell) + ',' + Math.floor(y / k3 / cell) + ',' + Math.floor(z / k3 / cell);
      const gg = grp.get(key);
      if (gg) for (const v of e.tris) gg.tris.push(v); else grp.set(key, { tris: e.tris.slice() });
    }
    comp.clear();
    let gi = 0;
    for (const gg of grp.values()) comp.set(gi++, gg);
  }
  const names = Object.keys(geo.attributes).filter((k) => !geo.attributes[k].isInstancedBufferAttribute);
  const out = Object.fromEntries(names.map((k) => [k, []]));
  const oidx = [];
  let nv = 0;
  const DIRS6 = [0, 1, 2, 3, 4, 5].map((k) => [Math.cos((k * Math.PI) / 3), Math.sin((k * Math.PI) / 3)]);
  const DIRS4 = [0, 1, 2, 3].map((k) => [Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)]);
  const DIRS3 = [0, 1, 2].map((k) => [Math.cos((k * 2 * Math.PI) / 3), Math.sin((k * 2 * Math.PI) / 3)]);
  const avg = {};
  for (const e of comp.values()) {
    const tr = e.tris;
    if (tr.length / 3 < minTris) {
      // 原样复制
      const remap = new Map();
      for (const v of tr) {
        let o = remap.get(v);
        if (o === undefined) { o = nv++; remap.set(v, o); for (const k of names) { const A = geo.attributes[k]; for (let j = 0; j < A.itemSize; j++) out[k].push(A.getComponent(v, j)); } }
        oidx.push(o);
      }
      continue;
    }
    const vs = [...new Set(tr)];
    // 大分量（云片垫、大叶团）用六棱双锥（12 面），小叶团用八面体（8 面）
    const big = tr.length / 3 >= 30;
    const DIRS = coarse ? (big ? DIRS4 : DIRS3) : big ? DIRS6 : DIRS4, nd = DIRS.length;
    let cx = 0, cy = 0, cz = 0, y0 = Infinity, y1 = -Infinity;
    for (const v of vs) { const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v); cx += x; cy += y; cz += z; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    cx /= vs.length; cy /= vs.length; cz /= vs.length;
    const sup = DIRS.map(([dx, dz]) => { let m = 0; for (const v of vs) m = Math.max(m, (pos.getX(v) - cx) * dx + (pos.getZ(v) - cz) * dz); return Math.max(m, 0.02); });
    for (const k of names) {
      const A = geo.attributes[k], sz = A.itemSize, acc = (avg[k] = new Float32Array(sz));
      for (const v of vs) for (let j = 0; j < sz; j++) acc[j] += A.getComponent(v, j);
      for (let j = 0; j < sz; j++) acc[j] /= vs.length;
    }
    const P = [];
    for (let k = 0; k < nd; k++) P.push([cx + DIRS[k][0] * sup[k], cy, cz + DIRS[k][1] * sup[k]]);
    P.push([cx, y1, cz], [cx, y0, cz]);
    const base = nv;
    for (const p of P) {
      for (const k of names) {
        if (k === 'position') out[k].push(p[0], p[1], p[2]);
        else if (k === 'normal') { const dx = p[0] - cx, dy = p[1] - cy, dz = p[2] - cz, l = Math.hypot(dx, dy, dz) || 1; out[k].push(dx / l, dy / l, dz / l); }
        else for (const x of avg[k]) out[k].push(x);
      }
      nv++;
    }
    // 逆时针为外侧正面（从外向内看）：赤道按 +x → +z 方向排列，俯视为顺时针，所以上锥用 (top, k+1, k)
    for (let k = 0; k < nd; k++) { const a = base + k, b = base + ((k + 1) % nd); oidx.push(base + nd, b, a, base + nd + 1, a, b); }
  }
  const g = new THREE.BufferGeometry();
  for (const k of names) g.setAttribute(k, new THREE.Float32BufferAttribute(out[k], geo.attributes[k].itemSize));
  g.setIndex(oidx);
  g.computeBoundingBox(); g.computeBoundingSphere();
  const res = oidx.length < T * 0.8 ? g : geo;
  hc.set(cell, res);
  return res;
}

// ---------------------------------------------------------------- 第 9 轮：树根与地面的接触暗化
// 每棵近处的树脚下一张贴地的乘性暗化圆片（2 个三角形）：冠下一圈很淡的天光遮蔽（冠幅 0.9 倍，中心 ≈ 0.8），
// 根颈处一小圈更深的接触暗（≈ 0.55，半径 ≈ 0.7 m × 树的缩放），外缘平滑到 1。帧缓冲 × 片元颜色（不受光、不进阴影与反射）。
// 草叶、露根、落叶等立在地面上的东西挡在它前面（深度测试），所以只压暗它们之间露出的地面。
const CONTACT_VERT = /* glsl */ `
attribute vec4 aCt;          // x 冠下遮蔽强度，y 根颈半径 / 圆片半径，z 根颈暗化强度（x、z 已乘距离淡出），w 随机种子
varying vec2 vUv2; varying vec4 vCt;
#include <common>
#include <logdepthbuf_pars_vertex>
void main(){
  vUv2 = position.xz; vCt = aCt;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;
const CONTACT_FRAG = /* glsl */ `
varying vec2 vUv2; varying vec4 vCt;
#include <common>
#include <logdepthbuf_pars_fragment>
void main(){
  #include <logdepthbuf_fragment>
  float r = length(vUv2);
  if (r > 1.0) discard;
  // 冠下：中心平、外缘平滑；方向噪声让边缘不是正圆
  float ang = atan(vUv2.y, vUv2.x);
  float wob = 1.0 + 0.12 * sin(ang * 3.0 + vCt.w * 17.0) + 0.07 * sin(ang * 7.0 + vCt.w * 5.0);
  float crown = 1.0 - smoothstep(0.25, 1.0, r * wob);
  float core = exp(-pow(r / max(vCt.y, 1e-3), 2.0) * 1.6);
  float k = 1.0 - vCt.x * crown - vCt.z * core * (1.0 - vCt.x * crown);
  gl_FragColor = vec4(vec3(clamp(k, 0.0, 1.0)), 1.0);
}`;

export class VegSystem {
  constructor(engine) {
    this.engine = engine;
    this.group = new THREE.Group();
    this.group.name = 'vegetation';
    this.variants = [];
    this.lastCam = null;
    this.stats = { instances: 0 };
    this.detail = engine.quality.detail ?? 1;
  }

  /**
   * @param {object} def { name, lods:[{bark,blob,card}], materials:{bark,blob,card}, H (nominal height),
   *                       px: [lod0, lod1, lod2] pixel-height thresholds, cullPx, shadowLod (max LOD casting shadows) }
   */
  addVariant(def) {
    const v = { ...def, inst: [], meshes: [] };
    this.variants.push(v);
    return v;
  }

  /**
   * add an instance: position, yaw (rad, about the tree's own axis), scale (uniform), opts:
   *   width (crown width multiplier), tint [r,g,b],
   *   up [x,y,z] (world-space growth direction; default +Y) or tilt [ax, az] (world rotations about X then Z, rad)
   */
  add(v, x, y, z, yaw, scale, opts = {}) {
    v.inst.push({ x, y, z, yaw, s: scale, w: opts.width || 1, up: opts.up || (opts.tilt ? [-Math.sin(opts.tilt[1]) * Math.cos(opts.tilt[0]), Math.cos(opts.tilt[1]) * Math.cos(opts.tilt[0]), Math.cos(opts.tilt[1]) * Math.sin(opts.tilt[0])] : null), tint: opts.tint || [1, 1, 1], h: v.H * scale });
  }

  finalize() {
    for (const v of this.variants) {
      const n = v.inst.length;
      if (!n) continue;
      // precompute matrices
      v.mat = new Float32Array(n * 16);
      v.col = new Float32Array(n * 3);
      v.ctr = new Float32Array(n * 4);
      v.lastLod = new Int8Array(n).fill(-1);
      for (let i = 0; i < n; i++) {
        const it = v.inst[i];
        // world-space tilt (growth direction) applied after the yaw about the tree's own axis
        _q.setFromAxisAngle(_Y, it.yaw);
        if (it.up) { _up.set(it.up[0], it.up[1], it.up[2]).normalize(); _qt.setFromUnitVectors(_Y, _up); _q.premultiply(_qt); }
        _s.set(it.s * it.w, it.s, it.s * it.w);
        _p.set(it.x, it.y, it.z);
        _m.compose(_p, _q, _s);
        _m.toArray(v.mat, i * 16);
        v.col.set(it.tint, i * 3);
        v.ctr[i * 4] = it.x; v.ctr[i * 4 + 1] = it.y + it.h * 0.5; v.ctr[i * 4 + 2] = it.z; v.ctr[i * 4 + 3] = it.h;
      }
      // LOD buckets are split into pages (separate instanced draws of ≤ ~MAX_TRIS triangles each):
      // keeps every single draw call short on the integrated GPU. Pages are created on demand.
      v.lodMeshes = v.lods.map((lod, l) => ({ l, lod, pages: [], page: clamp(Math.floor(MAX_TRIS / Math.max(1, lod.tris || 1)), 16, 4096) }));
      this.stats.instances += n;
    }
    for (const card of [false, true]) this.engine.patchMaterial?.(windDepthMaterial(card));
    // instanced pages are created lazily (first LOD update happens after engine.prepareScene()), so patch
    // every variant material here: atmosphere + CSM, and a per-shader program cache key (unpatched
    // procedural materials would all share three's default key and silently swap programs)
    for (const v of this.variants) for (const k in v.materials) this.engine.patchMaterial?.(v.materials[k]);
    this._buildContact();
    // sentinel: re-bucket when the interactive camera moves (onBeforeRender of the main pass)
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    const sm = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const sentinel = new THREE.Mesh(sg, sm);
    sentinel.frustumCulled = false; sentinel.castShadow = false; sentinel.receiveShadow = false;
    sentinel.userData.castShadow = false; sentinel.userData.noPatch = true;
    sentinel.onBeforeRender = (renderer, scene, camera) => { if (camera === this.engine.camera) this.maybeUpdate(camera); };
    this.group.add(sentinel);
  }

  /**
   * refl = true：第 8 轮水面反射专用的一页（近景镜头里反射 pass 画它、主通道与阴影不画；见 _update 的 reflMode）
   */
  _newPage(v, L, refl = false) {
    const cap = L.page;
    const list = refl ? (L.rpages ||= []) : L.pages;
    const im = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16);
    im.setUsage(THREE.DynamicDrawUsage);
    const ic = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    ic.setUsage(THREE.DynamicDrawUsage);
    const parts = [];
    const P = this.engine.params;
    for (const part of ['bark', 'blob', 'card', 'bb']) {
      const geo = L.lod[part];
      if (!geo) continue;
      if (P?.get?.('vegNoCards') && part === 'card') continue;
      const mesh = new THREE.InstancedMesh(geo, v.materials[part], cap);
      mesh.instanceMatrix = im;
      mesh.instanceColor = ic;
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.name = `veg:${v.name}:L${L.l}:${part}:p${list.length}${refl ? ':r' : ''}`;
      // far LODs and mid-range leaf cards add nothing visible to the (coarse) shadow cascades
      const cast = !refl && (L.near || (L.l <= (v.shadowLod ?? 3) && !(part === 'card' && L.l > 0))) && !P?.get?.('vegNoShadow');
      mesh.castShadow = cast; mesh.receiveShadow = true;
      mesh.userData.castShadow = cast; mesh.userData.receiveShadow = true;
      mesh.customDepthMaterial = windDepthMaterial(part === 'card' || part === 'bb');
      this._passGate(mesh, refl);
      this.group.add(mesh);
      parts.push(mesh);
    }
    const pg = { im, ic, parts, cap };
    list.push(pg);
    return pg;
  }

  /**
   * 第 8 轮：按渲染 pass 门控实例数。水面反射 pass（相机 ≠ engine.camera；阴影 pass 走 onBeforeShadow，不经过这里）：
   *   reflMode 0（镜头 1–11、自由机位，与第 7 轮相同）：反射 pass 画主通道的分档，反射页不画；
   *   reflMode 1（近景镜头）：反射 pass 只画反射页（按 REFL_K 降一档的分档），主通道页在反射 pass 里不画；
   *   reflMode 2（调试 ?vegRefl=off）：反射 pass 里不画植被。
   * 实例数为 0 时 three 不提交绘制（renderInstances 直接返回）。
   */
  _passGate(mesh, refl) {
    const sys = this;
    mesh.onBeforeRender = function (renderer, scene, camera) {
      const main = camera === sys.engine.camera;
      const draw = refl ? !main && sys.reflMode === 1 : main || sys.reflMode === 0;
      if (!draw && this.count) { this.userData.gateN = this.count; this.count = 0; }
    };
    mesh.onAfterRender = function () {
      if (this.userData.gateN !== undefined) { this.count = this.userData.gateN; this.userData.gateN = undefined; }
    };
  }

  /** 第 9 轮：树根接触暗化的实例网格（见 CONTACT_FRAG）。?vegContact=0 关闭 */
  _buildContact() {
    if (this.engine.params?.get?.('vegContact') === '0') return;
    let n = 0;
    for (const v of this.variants) if (v.inst.length && !v.closeOnly && v.kind !== 'shrub' && v.kind !== 'thicket') n += v.inst.length;
    if (!n) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    const ca = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    ca.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCt', ca);
    const mat = new THREE.ShaderMaterial({
      vertexShader: CONTACT_VERT, fragmentShader: CONTACT_FRAG,
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    mat.userData.noPatch = true;
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name = 'veg:contact'; mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = -1;
    mesh.castShadow = false; mesh.receiveShadow = false; mesh.userData.castShadow = false; mesh.userData.noPatch = true;
    mesh.userData.instCull = false; // 逐实例属性 aCt 随分档改写：不交给 core/instcull.js 重排
    const sys = this;
    mesh.onBeforeRender = function (renderer, scene, camera) { if (camera !== sys.engine.camera && this.count) { this.userData.gateN = this.count; this.count = 0; } };
    mesh.onAfterRender = function () { if (this.userData.gateN !== undefined) { this.count = this.userData.gateN; this.userData.gateN = undefined; } };
    // 逐实例：贴地朝向（地形法线）、半径与强度
    const Y = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3(), q = new THREE.Quaternion(), M = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3();
    for (const v of this.variants) {
      if (!v.inst.length || v.closeOnly || v.kind === 'shrub' || v.kind === 'thicket') { v.ct = null; continue; }
      const m = v.inst.length;
      v.ct = { mat: new Float32Array(m * 16), a: new Float32Array(m * 4) };
      const bam = v.kind === 'bamboo', pch = v.kind === 'peach';
      for (let i = 0; i < m; i++) {
        const it = v.inst[i];
        if (isWater(it.x, it.z)) { v.ct.a[i * 4 + 3] = -1; continue; }
        const nn = normalAt(it.x, it.z, 1.5);
        N.set(nn[0], nn[1], nn[2]).normalize();
        q.setFromUnitVectors(Y, N);
        const rd = Math.max(1.2, (v.R || 3) * it.s * it.w * (bam ? 0.7 : 0.85));
        P.set(it.x, it.y + 0.03, it.z); S.set(rd, 1, rd);
        M.compose(P, q, S).toArray(v.ct.mat, i * 16);
        const coreR = (bam ? 1.0 : pch ? 0.45 : 0.75) * Math.sqrt(it.s);
        const seed = ((Math.sin(it.x * 12.9898 + it.z * 78.233) * 43758.5453) % 1 + 1) % 1;
        v.ct.a.set([bam ? 0.2 : 0.24, coreR / rd, bam ? 0.3 : 0.38, seed], i * 4);
      }
    }
    this.contact = { mesh, ca, n };
    this.group.add(mesh);
  }

  /**
   * r9b：根颈周围的地面硬质比例 hard ∈ [0,1]（understory 按铺地 / 台基顶面判定）。硬质地面上接地片改成很淡、很宽的冠下渐变：
   * 冠下遮蔽 ×(1 − 0.7·hard)、根颈暗化 ×(1 − 0.85·hard)、根颈半径放宽到 1.8 倍（浅色方砖上清晰的暗圆读成油渍）。
   * 总是从原值算，可重复调用（多个镜头共用一株树时取最大的 hard）；草地（hard = 0）不变。
   */
  setContactGround(v, i, hard) {
    const ct = v && v.ct;
    if (!ct || !(hard > 0) || ct.a[i * 4 + 3] < 0) return;
    if (!ct.hard) { ct.hard = new Float32Array(ct.a.length / 4); ct.a0 = ct.a.slice(); }
    if (hard <= ct.hard[i]) return;
    ct.hard[i] = hard;
    const o = i * 4, A = ct.a, B = ct.a0;
    A[o] = B[o] * (1 - 0.7 * hard);
    A[o + 1] = Math.min(0.9, B[o + 1] * (1 + 0.8 * hard));
    A[o + 2] = B[o + 2] * (1 - 0.85 * hard);
    this.lastCam = null; // 下一次 maybeUpdate 重新分档，写入新的强度
  }

  /** forget LOD history (a camera cut): stills are then independent of previously rendered shots */
  resetHistory() { for (const v of this.variants) if (v.lastLod) v.lastLod.fill(-1); }

  maybeUpdate(camera = this.engine.camera) {
    if (this.engine.lodLocked) return false; // 成片：整段运镜锁定 LOD（engine.lockLod）
    const c = camera;
    const key = [c.position.x, c.position.y, c.position.z, c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w, c.fov];
    if (this.lastCam) {
      const dp = Math.hypot(key[0] - this.lastCam[0], key[1] - this.lastCam[1], key[2] - this.lastCam[2]);
      const dq = Math.abs(key[3] - this.lastCam[3]) + Math.abs(key[4] - this.lastCam[4]) + Math.abs(key[5] - this.lastCam[5]) + Math.abs(key[6] - this.lastCam[6]);
      if (dp < 0.75 && dq < 0.004 && key[7] === this.lastCam[7]) return false;
    }
    this.update(camera);
    return true;
  }

  /**
   * re-bucket every instance into LODs for this camera. Keeps the drawn vegetation under a triangle budget
   * (default 9 M, URL param vegTris): when a view would exceed it, the LOD distances shrink (≤ 3 retries).
   */
  update(camera = this.engine.camera) {
    const t0 = performance.now();
    // (r5) the budget grows with the output height: a 4K still keeps the LOD distances of the 941 px frame
    // (otherwise the doubled projected sizes would just be traded back for coarser LODs)
    // r4：4K 下预算只放宽到 1.5 倍（原 2.4 倍：4K high 植被主通道可到 30 M，连阴影超出全帧 4000 万预算）
    // 第 9 轮：鸟瞰（非近景镜头）4K 下只放宽到 1.2 倍：镜头 1、2、11 主通道 + 阴影要 ≤ 40 M；配合 _update 的分级缩放，
    // 收紧的是中远景的粗级（L2→L3、L3→billboard），前景 L0 树不动。近景镜头仍 1.5 倍
    const closeB = !!(this.engine.shot && this.engine.shot.close);
    const resK = clamp((this.engine.height || 941) / 941, 1, closeB ? 1.5 : 1.2);
    // (r5: 9 M → 13 M at high: vegetation costs ≈ 65 ms of a ≈ 0.6-0.9 s sample on the 780M, and the finer
    //  LODs are what keeps the mid-distance crowns textured instead of smooth)
    let budget = Number(this.engine.params?.get?.('vegTris')) || (this.engine.quality.name === 'ultra' ? 14e6 : this.detail >= 1 ? 10e6 : 8e6) * resK;
    let k = 1, st = this._update(camera, 1, false);
    // 第 9 轮：鸟瞰全景（画面里同时有上万棵树，如镜头 11 的 6 万棵）每棵树都只有十几到几十像素，
    // 预算按画出的实例数收紧：≤ 2 万棵不变，更多时 × √(2 万 / n)，下限 0.85（只对非近景镜头；0.7 时 A/B 可见树冠变圆变亮，见 veg-r9）
    if (!closeB && !this.engine.params?.get?.('vegTris') && st.drawn > 20000) budget *= Math.max(0.85, Math.sqrt(20000 / st.drawn));
    // 分级缩放下三角形对 k 的响应比整体缩放弱：多迭代两次
    for (let i = 0; i < 5 && this.forceLod === undefined && st.tris > budget; i++) {
      k *= Math.max(0.5, Math.sqrt(budget / st.tris) * 0.94);
      st = this._update(camera, k, true);
    }
    st.lodScale = +k.toFixed(3);
    st.updateMs = +(performance.now() - t0).toFixed(1);
    return st;
  }

  _update(camera, kScale, noHyst) {
    const t0 = performance.now();
    const c = camera;
    c.updateMatrixWorld(true);
    this.lastCam = [c.position.x, c.position.y, c.position.z, c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w, c.fov];
    // a slightly wider frustum (jitter / DOF / edge popping)
    const cam2 = c.clone();
    cam2.fov = Math.min(170, c.fov * 1.12);
    cam2.aspect = c.aspect * 1.04;
    cam2.near = 0.1; cam2.far = 40000;
    cam2.updateProjectionMatrix();
    cam2.updateMatrixWorld(true);
    _pm.multiplyMatrices(cam2.projectionMatrix, cam2.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pm);
    // 成片锁定 LOD 时：视锥取整段运镜各采样机位的并集（分级仍按 camera 的距离）
    const frs = [_frustum];
    for (const lc of this.lockCams || []) {
      const q = lc.clone(); q.fov = Math.min(170, lc.fov * 1.12); q.aspect = lc.aspect * 1.04; q.near = 0.1; q.far = 40000;
      q.updateProjectionMatrix(); q.updateMatrixWorld(true);
      frs.push(new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(q.projectionMatrix, q.matrixWorldInverse)));
    }
    const hitAny = (s) => { for (const f of frs) if (f.intersectsSphere(s)) return true; return false; };
    const focalPx = (this.engine.height * 0.5) / Math.tan((c.fov * Math.PI) / 360);
    const sun = ATMO.uSunDir.value;
    const sy = Math.max(0.12, sun.y);
    const cx = c.position.x, cy = c.position.y, cz = c.position.z;
    let drawn = 0, tris = 0;
    // preview switches LODs earlier; ultra (video) later, so transitions happen far from the camera
    const qn = this.engine.quality.name;
    const lodK = qn === 'ultra' ? 1.35 : this.detail >= 1 ? 1 : 0.7;
    // 第 9 轮：预算缩放分级——超预算时粗级阈值（L1→L2、L2→L3…）按 kScale 全额收紧，L0 阈值只按 kScale^0.25，
    // 近处的细级树保住（第 8 轮之前是所有阈值一起缩，鸟瞰前景的油松会从 L0 掉到 L1）。?vegGrade=0 恢复整体缩放
    const grade = this.engine.params?.get?.('vegGrade') !== '0';
    const GW = grade ? [0.25, 0.6, 1, 1, 1, 1] : [1, 1, 1, 1, 1, 1];
    const kq = GW.map((w) => Math.pow(kScale, w));
    const closeShot = !!(this.engine.shot && this.engine.shot.close) && this.forceLod === undefined;
    const nearPx = (this.engine.height || 941) * 0.32;
    // 第 8 轮：人眼高度的叶片着色（foliage.js FOL_NEAR）。只认近景镜头（成片锁 LOD 时 engine.shot 仍是该段镜头），
    // 镜头 1–11 与自由机位保持 0，着色与第 7 轮相同；测试场景可用 ?vegNear=1 强制打开、?vegNear=0 强制关闭（A/B）
    const qNear = this.engine.params?.get?.('vegNear');
    FOL_NEAR.value = qNear === '0' ? 0 : qNear === '1' || (this.engine.shot && this.engine.shot.close) ? 1 : 0;
    // 第 8 轮：近景镜头的水面反射另按粗一档分（反射是半分辨率、被波纹扰动的倒影，L0 叶卡与近景精模在里面看不出；
    // 镜头 12、16 的反射 pass 原来要再画一遍 13–15 M 的植被主通道）。?vegRefl=full 关闭（反射画主通道分档），=off 反射里不画植被
    const qRefl = this.engine.params?.get?.('vegRefl');
    this.reflMode = !closeShot || qRefl === 'full' ? 0 : qRefl === 'off' ? 2 : 1;
    const reflK = REFL_K;
    let rtris = 0;
    const byKind = {};
    const CT = this.contact; let ctN = 0;
    const ctOn = !!CT && this.engine.params?.get?.('vegContact') !== '0';
    for (const v of this.variants) {
      if (!v.inst.length) continue;
      // 第 8 轮：closeOnly 变体（overhang.js 的压顶柳）只在近景镜头、相机离指定机位 < R 时画；
      // V13.8：再按镜头 id 门控——审查机位（id 11 + close）离镜头 16 机位 20 m 时不再带出这株柳
      const co = v.closeOnly;
      const gateOK = !co || (!!(this.engine.shot && this.engine.shot.close) && (co.shot === undefined || this.engine.shot.id === co.shot) && Math.hypot(cx - co.pos[0], cz - co.pos[2]) < co.R);
      const n = gateOK ? v.inst.length : 0;
      const counts = new Array(v.lodMeshes.length + 1).fill(0);
      const rcounts = new Array(v.lodMeshes.length + 1).fill(0);
      const lastBase = v.lodMeshes.length - 1 - (v.nearIdx !== undefined ? 1 : 0);   // 最后一级常规 LOD（billboard）
      const px = v.px;
      for (let i = 0; i < n; i++) {
        const x = v.ctr[i * 4], y = v.ctr[i * 4 + 1], z = v.ctr[i * 4 + 2], h = v.ctr[i * 4 + 3];
        const r = h * 0.5 + 1.5;
        _sph.center.set(x, y, z); _sph.radius = r;
        let vis = hitAny(_sph);
        const inView = vis;
        if (!vis) {
          // shadow volume: from the crown away from the sun down to the ground
          const L = Math.min(220, (h * 0.6) / sy);
          _sph.center.set(x - sun.x * L * 0.5, y - sun.y * L * 0.5, z - sun.z * L * 0.5);
          _sph.radius = r + L * 0.5;
          vis = hitAny(_sph);
          if (vis) {
            // only near trees can cast meaningful shadows into view
            const d = Math.hypot(x - cx, y - cy, z - cz);
            if (d > 1500) vis = false;
          }
        }
        if (!vis) continue;
        const d = Math.max(0.1, Math.hypot(x - cx, y - cy, z - cz) - h * 0.25);
        const p = (h * focalPx) / d * lodK;
        if (p * kScale < (v.cullPx ?? 0.6)) continue;
        // px：各级 LOD 的像素高度阈值（任意级数），低于最后一个阈值 → 最后一级（billboard）
        let l = this.forceLod;
        if (l === undefined) { l = px.length; for (let q = 0; q < px.length; q++) if (p * kq[q] > px[q]) { l = q; break; } }
        // hysteresis: keep the previous LOD while within ±12% of the switching threshold (less popping in motion)
        const prev = v.lastLod[i];
        if (prev >= 0 && prev !== l && this.forceLod === undefined && !noHyst) {
          const qq = Math.min(prev, l), th = px[qq], pq = p * kq[qq];
          if (pq > th * 0.88 && pq < th * 1.12) l = prev;
        }
        // 第 7 轮：近景镜头（shots.js CLOSE_SHOTS）里占画面高度近半的树换近景精模（树种提供 nearBuild 时；首次用到才生成）
        if (closeShot && v.nearBuild && p * kq[0] > nearPx * (v.nearPxK ?? 1)) {
          if (v.nearIdx === undefined) this._addNear(v);
          l = v.nearIdx;
        }
        v.lastLod[i] = l;
        // 第 9 轮：近处（L0 / L1 / 精模）的树脚下画接触暗化，120–160 m 淡出
        if (ctOn && inView && v.ct && (l <= 1 || l === v.nearIdx) && v.ct.a[i * 4 + 3] >= 0) {
          const dd = Math.hypot(x - cx, v.inst[i].y - cy, z - cz);
          const f = 1 - clamp((dd - 120) / 40, 0, 1);
          if (f > 0) {
            CT.mesh.instanceMatrix.array.set(v.ct.mat.subarray(i * 16, i * 16 + 16), ctN * 16);
            const A = v.ct.a, o = i * 4, ca = CT.ca.array, oc = ctN * 4;
            ca[oc] = A[o] * f; ca[oc + 1] = A[o + 1]; ca[oc + 2] = A[o + 2] * f; ca[oc + 3] = A[o + 3];
            ctN++;
          }
        }
        const li = l === v.nearIdx ? l : Math.min(l, v.lodMeshes.length - 1 - (v.nearIdx !== undefined ? 1 : 0));
        const L = v.lodMeshes[li];
        const k = counts[li]++;
        const pi = Math.floor(k / L.page), s = k - pi * L.page;
        const pg = L.pages[pi] || this._newPage(v, L);
        pg.im.array.set(v.mat.subarray(i * 16, i * 16 + 16), s * 16);
        pg.ic.array[s * 3] = v.col[i * 3]; pg.ic.array[s * 3 + 1] = v.col[i * 3 + 1]; pg.ic.array[s * 3 + 2] = v.col[i * 3 + 2];
        if (this.reflMode === 1) {
          // 反射分档：投影按 REFL_K 缩小后重新选级，且不细于主通道（近景精模 → 按常规级算）
          const pr = p * reflK;
          let lr = px.length; for (let q = 0; q < px.length; q++) if (pr * kq[q] > px[q]) { lr = q; break; }
          if (l !== v.nearIdx) lr = Math.max(lr, l);
          lr = Math.min(lr, lastBase);
          const Lr = v.lodMeshes[lr];
          const kr = rcounts[lr]++;
          const pir = Math.floor(kr / Lr.page), sr = kr - pir * Lr.page;
          const pgr = (Lr.rpages && Lr.rpages[pir]) || this._newPage(v, Lr, true);
          pgr.im.array.set(v.mat.subarray(i * 16, i * 16 + 16), sr * 16);
          pgr.ic.array[sr * 3] = v.col[i * 3]; pgr.ic.array[sr * 3 + 1] = v.col[i * 3 + 1]; pgr.ic.array[sr * 3 + 2] = v.col[i * 3 + 2];
        }
      }
      for (let l = 0; l < v.lodMeshes.length; l++) {
        const L = v.lodMeshes[l];
        L.count = counts[l];
        for (let pi = 0; pi < L.pages.length; pi++) {
          const pg = L.pages[pi];
          const c = clamp(counts[l] - pi * L.page, 0, L.page);
          for (const m of pg.parts) { m.count = c; m.visible = c > 0; }
          pg.im.clearUpdateRanges(); pg.ic.clearUpdateRanges();
          if (c) {
            pg.im.addUpdateRange(0, c * 16); pg.ic.addUpdateRange(0, c * 3);
            pg.im.needsUpdate = true; pg.ic.needsUpdate = true;
          }
        }
        for (let pi = 0; pi < (L.rpages ? L.rpages.length : 0); pi++) {
          const pg = L.rpages[pi];
          const c = clamp(rcounts[l] - pi * L.page, 0, L.page);
          for (const m of pg.parts) { m.count = c; m.visible = c > 0; }
          pg.im.clearUpdateRanges(); pg.ic.clearUpdateRanges();
          if (c) {
            pg.im.addUpdateRange(0, c * 16); pg.ic.addUpdateRange(0, c * 3);
            pg.im.needsUpdate = true; pg.ic.needsUpdate = true;
          }
        }
        drawn += counts[l];
        tris += counts[l] * (v.lods[l].tris || 0);
        if (counts[l]) { const kk = v.kind + ':' + (l === v.nearIdx ? 'N' : 'L' + l); byKind[kk] = (byKind[kk] || 0) + counts[l] * (v.lods[l].tris || 0); }
        rtris += rcounts[l] * (v.lods[l].tris || 0);
      }
    }
    if (CT) {
      CT.mesh.count = ctOn ? ctN : 0; CT.mesh.visible = CT.mesh.count > 0;
      CT.mesh.instanceMatrix.clearUpdateRanges(); CT.ca.clearUpdateRanges();
      if (CT.mesh.count) { CT.mesh.instanceMatrix.addUpdateRange(0, ctN * 16); CT.ca.addUpdateRange(0, ctN * 4); CT.mesh.instanceMatrix.needsUpdate = true; CT.ca.needsUpdate = true; }
      this.stats.contact = ctN;
    }
    this.stats.drawn = drawn;
    this.stats.tris = tris;
    this.stats.reflTris = rtris;
    this.stats.byKind = byKind;
    this.stats.updateMs = +(performance.now() - t0).toFixed(1);
    return this.stats;
  }

  /** 第 7 轮：给变体加上近景精模一级（v.nearBuild()），放在 lods / lodMeshes 的最后 */
  _addNear(v) {
    const t0 = performance.now();
    const lod = v.nearBuild();
    v.lods.push(lod);
    v.nearIdx = v.lods.length - 1;
    v.lodMeshes.push({ l: v.nearIdx, lod, pages: [], page: clamp(Math.floor(MAX_TRIS / Math.max(1, lod.tris || 1)), 1, 64), near: true });
    console.log(`[vegetation] ${v.name} 近景精模 ${(lod.tris / 1e3).toFixed(0)} k 三角形，${Math.round(performance.now() - t0)} ms`);
  }

  /** 调试（?vegHist=1）：按树种、到相机的距离段统计各级 LOD 的实例数（只算本次画出的） */
  distHistogram(camera) {
    const B = [20, 50, 100, 150, 300, 1e9], acc = {};
    const cp = camera.position;
    for (const v of this.variants) {
      if (!v.lastLod) continue;
      const a = acc[v.kind] || (acc[v.kind] = B.map(() => ({})));
      for (let i = 0; i < v.inst.length; i++) {
        const l = v.lastLod[i];
        if (l < 0) continue;
        const d = Math.hypot(v.ctr[i * 4] - cp.x, v.ctr[i * 4 + 2] - cp.z);
        const b = B.findIndex((x) => d < x);
        const key = l === v.nearIdx ? 'N' : 'L' + l;
        a[b][key] = (a[b][key] || 0) + 1;
      }
    }
    const bk = Object.entries(this.stats.byKind || {}).sort((x, y) => y[1] - x[1]).map(([k, t]) => `${k} ${(t / 1e6).toFixed(2)}`).join(', ');
    return Object.entries(acc).map(([k, a]) => `  ${k}: ` + a.map((o, b) => `<${B[b] > 1e8 ? '∞' : B[b]}m{${Object.entries(o).sort().map(([l, n]) => l + ':' + n).join(' ')}}`).join(' ')).join('\n') + `\n  主通道三角形（M，树种:级）：${bk}`;
  }

  /**
   * 第 9 轮：植被阴影的逐级联几何（SHADOW_CULL.lodResolver，world/index.js 登记）。在 base（perf r4/r5 的
   * vegShadowResolver：远级联换 L2 / L3）之上：
   *   叶团（不透明，阴影深度不用贴图）：纹素 ≥ 0.12 m 的级联换 blobHullProxy（每团一个六棱双锥 / 八面体；
   *     第 2 级起且纹素 ≥ 0.2 m 用更粗的八面体 / 三棱双锥；纹素 ≥ 0.5 m 再按 3 纹素的格子并团）。叶团间的透空保留。
   *   树干：纹素 ≥ 0.12 m 时按 2 个纹素的格距顶点聚类（decimate.js）。
   *   叶卡（alpha 测试）不换。近景精模不换。近景镜头的近级联纹素只有 2–8 cm，保持原几何。
   * 鸟瞰镜头 1、2 的植被阴影 12.9 → 约 9 M（4K high）。
   * ?vegShDec=0 关闭（A/B）；?vegShDecK= 树干格距纹素数（默认 2）；?vegShHull= / ?vegShCoarse= 起始级联（默认 1 / 2）。
   */
  shadowResolver(base) {
    const P = this.engine.params;
    if (P?.get?.('vegShDec') === '0') return base;
    const K = Number(P?.get?.('vegShDecK')) || 2;
    const from = P?.get?.('vegShDecFrom') !== null && P?.get?.('vegShDecFrom') !== undefined ? Number(P.get('vegShDecFrom')) : 1;
    const byName = new Map(this.variants.map((v) => [v.name, v]));
    const re = /^veg:(.+):L(\d+):(bark|blob):p\d+$/;
    const memo = new Map();
    const hullFrom = P?.get?.('vegShHull') !== null && P?.get?.('vegShHull') !== undefined ? Number(P.get('vegShHull')) : 1;
    const coarseFrom = P?.get?.('vegShCoarse') !== null && P?.get?.('vegShCoarse') !== undefined ? Number(P.get('vegShCoarse')) : 2;
    return (o, c) => {
      const g = base ? base(o, c) : undefined;
      if (g === null || c < from) return g;
      let m = memo.get(o);
      if (m === undefined) {
        const r = re.exec(o.name || '');
        const v = r && byName.get(r[1]);
        m = v ? { v, l: Number(r[2]), part: r[3] } : null;
        memo.set(o, m);
      }
      if (!m || m.l === m.v.nearIdx) return g;
      const src = g || o.geometry;
      const tri = (src.index ? src.index.count : src.attributes.position.count) / 3;
      if (tri < 120) return g;
      const S = SHADOW_CULL;
      const texel = Math.min(S.widths[c] ?? Infinity, S.heights?.[c] ?? Infinity) / S.mapSize;
      if (!(texel > 0) || !Number.isFinite(texel)) return g;
      // 叶团换双锥：只在纹素 ≥ 0.12 m 的级联（鸟瞰的第 1 级起；近景镜头的近级联纹素 2–8 cm，保持原几何）
      if (m.part === 'blob' && c >= hullFrom && texel >= 0.12) {
        const cell = texel >= 0.5 ? Math.pow(2, Math.round(Math.log2(texel * 3) * 2) / 2) : 0;   // √2 倍频程量化（缓存）
        const h = blobHullProxy(src, c >= coarseFrom && texel >= 0.2, cell);
        return h === src ? g : h;
      }
      if (texel < 0.12) return g;
      // 实例缩放约 0.8–1.25（散布），格距按几何局部单位
      const d = decimateCell(src, texel * K);
      return d === src ? g : d;
    };
  }

  lodHistogram() {
    return this.variants.map((v) => `${v.name}:${v.lodMeshes ? v.lodMeshes.map((l) => l.count).join('/') : '-'}`).join(' ');
  }
}
