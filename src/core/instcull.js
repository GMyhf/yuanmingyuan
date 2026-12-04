// 实例级视锥剔除（perf r3）。
//
// 水生植物、叠石、苔草、柱子之类常常是一个覆盖全园的 InstancedMesh：three 只按整体包围球剔除，
// 结果画面外的几万个实例照样进主通道和每一级阴影。这里在每次 applyShot 之后（所有模块的 onShot 钩子
// 已经跑完、各自的 LOD 已经选好）把这类网格的实例压缩成"可能出现在画面里或把影子投进画面"的子集：
// 实例包围球沿太阳反方向扫掠到地面，与（略放宽的）镜头视锥相交才保留。画面完全不变。
//   - 只处理包围球半径 > 60 m、实例数 ≥ 32 的 InstancedMesh；userData.instCull === false 的跳过。
//   - 模块之后又改写了实例（instanceMatrix.version 变了）→ 重新取快照，不会丢模块的改动。
//   - 几何上的 InstancedBufferAttribute（逐实例颜色、参数）与 instanceColor 一并重排。
//   - 交互模式下相机会离开镜头：engine.instCull.release() 恢复全部实例。
import * as THREE from 'three';
import { decimate } from './decimate.js';

const _m = new THREE.Matrix4(), _s = new THREE.Sphere(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _sc = new THREE.Vector3();

function snapshot(im) {
  const attrs = [];
  for (const [name, a] of Object.entries(im.geometry.attributes)) if (a.isInstancedBufferAttribute) attrs.push({ name, src: a.array.slice() });
  const snap = {
    count: im.count,
    matrix: im.instanceMatrix.array.slice(0, im.count * 16),
    color: im.instanceColor ? im.instanceColor.array.slice() : null,
    attrs,
    geo: im.geometry,
  };
  return snap;
}

export class InstanceCuller {
  constructor(engine) {
    this.engine = engine;
    this.enabled = engine.params?.get?.('instCull') !== '0';
    this.widen = 1.12;        // 视锥放宽（视频运镜、景深、抖动）
    this.maxFar = 60000;
    this.stats = { meshes: 0, before: 0, after: 0, ms: 0 };
    this.list = [];
    this.binMinTris = 40000;  // 可见三角形超过这个数的实例网格才按级联深度分箱
    // 远处小实例换粗模：单个实例 ≥ lodMinTris 个三角形、投影直径 < lodPx 像素 → 用 decimate() 的粗模
    // （userData.instLod === false 的网格不换）。?instLod=0 关闭
    this.lodPx = 12; this.lodMinTris = 1200; this.lodRatio = 0.15; this.lodMinRadius = 0.6;
    this.lod = engine.params?.get?.('instLod') !== '0';
  }

  /** 恢复所有被压缩 / 分箱的网格 */
  release() {
    for (const im of this.list) {
      const S = im.userData.__ic;
      if (!S) continue;
      this._dropProxies(im);
      if (!S.applied) continue;
      this._write(im, S, null);
      S.applied = false;
    }
  }

  _dropProxies(im) {
    const S = im.userData.__ic;
    if (!S || !S.proxies) return;
    // 注意：代理几何与原网格共用顶点/索引缓冲，不能 geometry.dispose()（会把共用的 GPU 缓冲一起删掉）
    for (const p of S.proxies) { im.remove(p); p.dispose(); }
    S.proxies = null;
    im.userData.__icBox = null;
  }

  /** 把快照里的实例 keep（null = 全部）写进 target（原网格或分箱代理） */
  _writeTo(target, S, keep) {
    const n = keep ? keep.length : S.count;
    const dst = target.instanceMatrix.array;
    if (keep) for (let k = 0; k < n; k++) dst.set(S.matrix.subarray(keep[k] * 16, keep[k] * 16 + 16), k * 16);
    else dst.set(S.matrix, 0);
    target.instanceMatrix.needsUpdate = true;
    if (S.color && target.instanceColor) {
      const c = target.instanceColor.array, sz = target.instanceColor.itemSize;
      if (keep) for (let k = 0; k < n; k++) for (let j = 0; j < sz; j++) c[k * sz + j] = S.color[keep[k] * sz + j];
      else c.set(S.color);
      target.instanceColor.needsUpdate = true;
    }
    for (const { name, src } of S.attrs) {
      const a = target.geometry.attributes[name];
      const sz = a.itemSize, arr = a.array;
      if (keep) for (let k = 0; k < n; k++) for (let j = 0; j < sz; j++) arr[k * sz + j] = src[keep[k] * sz + j];
      else arr.set(src);
      a.needsUpdate = true;
    }
    target.count = n;
    target.computeBoundingSphere();
  }

  _write(im, S, keep) {
    this._writeTo(im, S, keep);
    S.version = im.instanceMatrix.version;
  }

  /** 分箱代理：与原网格共用材质与非实例属性，自己的逐实例数据；作为原网格的子节点（继承可见性与变换） */
  _makeProxy(im, S, n, bin, lo = false) {
    const g0 = im.geometry, g = new THREE.BufferGeometry();
    const base = lo ? decimate(g0, this.lodRatio) : g0;
    for (const [name, a] of Object.entries(g0.attributes)) {
      if (a.isInstancedBufferAttribute) {
        const C = a.array.constructor;
        g.setAttribute(name, new THREE.InstancedBufferAttribute(new C(n * a.itemSize), a.itemSize, a.normalized, a.meshPerAttribute));
      } else if (!lo) g.setAttribute(name, a);
    }
    if (lo) { for (const [name, a] of Object.entries(base.attributes)) g.setAttribute(name, a); }
    g.index = base.index;
    if (!lo) {
      g.morphAttributes = g0.morphAttributes; g.morphTargetsRelative = g0.morphTargetsRelative;
      for (const gr of g0.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
      g.drawRange = { ...g0.drawRange };
    }
    g.boundingSphere = base.boundingSphere?.clone() ?? null; g.boundingBox = base.boundingBox?.clone() ?? null;
    const p = new THREE.InstancedMesh(g, im.material, n);
    if (S.color) p.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * im.instanceColor.itemSize), im.instanceColor.itemSize);
    p.name = im.name + '#bin' + bin + (lo ? 'lo' : '');
    p.castShadow = im.castShadow; p.receiveShadow = im.receiveShadow;
    p.frustumCulled = im.frustumCulled; p.renderOrder = im.renderOrder; p.layers.mask = im.layers.mask;
    p.customDepthMaterial = im.customDepthMaterial; p.customDistanceMaterial = im.customDistanceMaterial;
    p.onBeforeRender = im.onBeforeRender; p.onAfterRender = im.onAfterRender; p.onBeforeShadow = im.onBeforeShadow;
    p.userData = { ...im.userData, __ic: null, __icProxy: true, instCull: false };
    p.matrixAutoUpdate = false;
    return p;
  }

  /** applyShot 之后调用 */
  /** extraCams：成片锁定 LOD 时整段运镜的采样机位，视锥取并集（选粗模仍按当前相机） */
  apply(sunDir, breaks = null, extraCams = null) {
    if (!this.enabled) return;
    const t0 = performance.now();
    const eng = this.engine, cam = eng.camera;
    cam.updateMatrixWorld(true);
    const far = Math.min(cam.far, this.maxFar);
    const pc = new THREE.PerspectiveCamera(Math.min(170, cam.fov * this.widen), cam.aspect * this.widen, cam.near, far);
    const frs = [new THREE.Frustum().setFromProjectionMatrix(_m.multiplyMatrices(pc.projectionMatrix, cam.matrixWorldInverse))];
    for (const c of extraCams || []) {
      const q = new THREE.PerspectiveCamera(Math.min(170, c.fov * this.widen), cam.aspect * this.widen, cam.near, far);
      c.updateMatrixWorld(true);
      frs.push(new THREE.Frustum().setFromProjectionMatrix(_m.multiplyMatrices(q.projectionMatrix, c.matrixWorldInverse)));
    }
    const hitAny = (s) => { for (const f of frs) if (f.intersectsSphere(s)) return true; return false; };
    const d = sunDir.clone().normalize();
    const dy = Math.max(0.05, d.y);
    const camPos = cam.position.clone(), fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    this.list = [];
    eng.scene.traverse((o) => { if (o.isInstancedMesh && o.userData.instCull !== false && !o.userData.__icProxy) this.list.push(o); });
    let before = 0, after = 0, meshes = 0, binned = 0, lodMeshes = 0;
    const box = new THREE.Box3();
    for (const im of this.list) {
      let S = im.userData.__ic;
      // 压缩之后又被模块改写（逐帧动画的实例）→ 恢复原样并永久排除
      if (S && S.applied && S.version !== im.instanceMatrix.version) { this._dropProxies(im); this._write(im, S, null); S.applied = false; im.userData.instCull = false; continue; }
      // 模块改写过实例（或第一次）→ 取快照
      if (!S || S.version !== im.instanceMatrix.version || S.geo !== im.geometry) {
        if (S) this._dropProxies(im);
        if (im.count < 32) { im.userData.__ic = null; continue; }
        if (im.boundingSphere === null) im.computeBoundingSphere();
        if (!im.boundingSphere || im.boundingSphere.radius < 60) { im.userData.__ic = null; continue; }
        S = snapshot(im);
        S.version = im.instanceMatrix.version;
        im.userData.__ic = S;
      }
      const g = im.geometry;
      if (g.boundingSphere === null) g.computeBoundingSphere();
      const gs = g.boundingSphere;
      const keep = [], depth = [], spheres = [];
      im.updateMatrixWorld();
      for (let i = 0; i < S.count; i++) {
        _m.fromArray(S.matrix, i * 16).premultiply(im.matrixWorld);
        _s.copy(gs).applyMatrix4(_m);
        const cx = _s.center.x, cy = _s.center.y, cz = _s.center.z, r = _s.radius;
        const top = cy + r + 6;
        const t = Math.min(1500, Math.max(0, top) / dy);
        _s.center.addScaledVector(d, -t * 0.5);
        _s.radius += t * 0.5;
        if (hitAny(_s)) {
          keep.push(i);
          depth.push((cx - camPos.x) * fwd.x + (cy - camPos.y) * fwd.y + (cz - camPos.z) * fwd.z);
          spheres.push(cx, cy, cz, r);
        }
      }
      before += S.count; after += keep.length; meshes++;
      // 三角形多的网格按级联深度分箱：每箱只进覆盖它的那一两级阴影（三 的整体包围球会让它进全部四级）
      const triPer = (g.index ? g.index.count : g.attributes.position.count) / 3;
      const bins = breaks && breaks.length > 1 && triPer * keep.length >= this.binMinTris ? breaks.length : 1;
      // 远处的小实例换粗模（不含 morph / 多材质分组的几何）
      const useLod = this.lod && im.userData.instLod !== false && triPer >= this.lodMinTris && !g.groups.length && !Object.keys(g.morphAttributes || {}).length;
      const isLo = new Uint8Array(keep.length);
      let nLo = 0;
      if (useLod) {
        const focal = eng.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
        for (let k = 0; k < keep.length; k++) {
          const px = (2 * spheres[k * 4 + 3] * focal) / Math.max(1, depth[k]);
          // 只换块状大件（石块、雕塑）：小于 lodMinRadius 的花草叶片聚类后颜色会混在一起
          if (px < this.lodPx && spheres[k * 4 + 3] >= this.lodMinRadius) { isLo[k] = 1; nLo++; }
        }
        if (nLo * triPer * (1 - this.lodRatio) < 20000) { isLo.fill(0); nLo = 0; } // 省得太少：不值得多一个 draw call
      }
      if (bins === 1 && !nLo) {
        this._write(im, S, keep.length === S.count ? null : keep);
        S.applied = keep.length !== S.count;
        continue;
      }
      const G = bins * 2; // 组 = 箱 × {精模, 粗模}
      const lists = Array.from({ length: G }, () => []);
      const boxes = Array.from({ length: G }, () => new THREE.Box3());
      for (let k = 0; k < keep.length; k++) {
        let b = 0;
        while (b < bins - 1 && depth[k] > breaks[b]) b++;
        const gi = b * 2 + isLo[k];
        lists[gi].push(keep[k]);
        const r = spheres[k * 4 + 3];
        box.min.set(spheres[k * 4] - r, spheres[k * 4 + 1] - r, spheres[k * 4 + 2] - r);
        box.max.set(spheres[k * 4] + r, spheres[k * 4 + 1] + r, spheres[k * 4 + 2] + r);
        boxes[gi].union(box);
      }
      // 第一个非空的精模组留在原网格里（没有就让原网格画 0 个实例），其余做成子代理
      let first = -1;
      for (let gi = 0; gi < G; gi += 2) if (lists[gi].length) { first = gi; break; }
      this._write(im, S, first >= 0 ? lists[first] : []);
      im.userData.__icBox = first >= 0 && !boxes[first].isEmpty() ? boxes[first].clone() : null;
      S.applied = true;
      S.proxies = [];
      for (let gi = 0; gi < G; gi++) {
        if (gi === first || !lists[gi].length) continue;
        const p = this._makeProxy(im, S, lists[gi].length, gi >> 1, (gi & 1) === 1);
        this._writeTo(p, S, lists[gi]);
        p.userData.__icBox = boxes[gi].clone();
        im.add(p);
        p.updateMatrixWorld(true);
        S.proxies.push(p);
      }
      if (nLo) lodMeshes++;
      if (S.proxies.length) binned++;
    }
    // 逐帧动画检测：再跑一次 onUpdate，实例被改写的网格恢复并排除
    const vers = this.list.map((im) => im.instanceMatrix.version);
    eng.setTime(eng.time);
    this.list.forEach((im, k) => {
      const S = im.userData.__ic;
      if (vers[k] === im.instanceMatrix.version || !S) return;
      this._dropProxies(im);
      if (S.applied) { this._write(im, S, null); S.applied = false; }
      im.userData.instCull = false; im.userData.__ic = null;
    });
    this.stats = { meshes, binned, lodMeshes, before, after, ms: Math.round(performance.now() - t0) };
  }
}
