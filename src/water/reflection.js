// 移植自 athenaion src/water/reflection.js（MIT，见 NOTICE），圆明园语境下原样使用：y = 常水位 0 的平面反射。
// Planar reflection for the y = waterLevel plane.
//
// Renders the scene from the mirrored camera into a HDR target (+ depth texture) right before
// the water is drawn (mesh.onBeforeRender). The render is cached per frame: the accumulation
// pipeline draws the scene N times per still with sub-pixel jitter, but the reflection only
// needs to be rendered once per camera pose / time.
// The pass is rendered WITHOUT aerial perspective (the mirrored camera sits below the water,
// where the exponential mist/haze layers would explode); the water shader reconstructs the
// reflected point from the depth texture and applies the atmosphere between it and the surface.
import * as THREE from 'three';
import { ATMO } from '../core/atmosphere.js';
import { SKY } from '../core/sky.js';
import { GLQ, OCC } from '../core/occlusion.js';

/** r4：全部水面网格（大湖 + 各小水池）：任一反射 pass 里都隐藏，避免水面互相嵌套反射 */
export const ALL_WATER = new Set();
let BUSY = false; // 同一时刻只做一个反射 pass（小水池的反射 pass 里，大湖的 onBeforeRender 不再嵌套渲染）
/**
 * perf r8：反射 pass 的子视锥剔除。three 的 render() 用 camera.projectionMatrix 同时做剔除与绘制；
 * 这里在 render() 内部那一次 Frustum.setFromProjectionMatrix（参数等于整幅 VP）时换成子视锥 VP，
 * 只影响剔除。pending 只在一次反射 pass 里有效，用完即清。
 */
const CULL = { pending: false, full: new THREE.Matrix4(), sub: new THREE.Matrix4() };
{
  const orig = THREE.Frustum.prototype.setFromProjectionMatrix;
  THREE.Frustum.prototype.setFromProjectionMatrix = function (m, ...rest) {
    if (CULL.pending && m && m.equals(CULL.full)) { CULL.pending = false; return orig.call(this, CULL.sub, ...rest); }
    return orig.call(this, m, ...rest);
  };
}
/** perf r8：全部反射实例（剖析时逐一作废缓存，让"全部"与"主通道"两次测量都含同样的反射 pass） */
export const REFLECTIONS = new Set();
/** perf r8：反射 pass 的剖析计数（src/test/perf.js 置 count = true 后读取 tris / calls / passes） */
export const REFL_STATS = { count: false, tris: 0, calls: 0, passes: 0, objTris: new Map() };

export class PlanarReflection {
  constructor(engine, { level = 0, scale = 0.5 } = {}) {
    this.engine = engine;
    this.level = level;
    this.scale = scale;
    const w = Math.max(64, Math.round(engine.width * scale * 1.12)), h = Math.max(64, Math.round(engine.height * scale * 1.12));
    const depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType);
    depthTexture.minFilter = depthTexture.magFilter = THREE.NearestFilter;
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true,
      depthBuffer: true, stencilBuffer: false, depthTexture,
    });
    this.rt.texture.name = 'waterReflection';
    this.camera = new THREE.PerspectiveCamera();
    this.camera.matrixAutoUpdate = true;
    this.uniforms = {
      tRefl: { value: this.rt.texture },
      tReflDepth: { value: depthTexture },
      uReflMatrix: { value: new THREE.Matrix4() },
      uReflInvVP: { value: new THREE.Matrix4() },
      uReflOn: { value: 1 },
      uReflSize: { value: new THREE.Vector2(w, h) },
    };
    this._key = '';
    this.renders = 0;
    this.enabled = true;
    this.hidden = []; // objects to hide during the pass (water meshes)
    this.margin = 0.18;
    this.cullRect = engine?.params?.get?.('reflRect') !== '0'; // perf r8：?reflRect=0 关闭（A/B）
    this.rectPad = 0.3;        // 波纹扰动余量（反射 NDC，整幅为 2）
    this.occlusion = engine?.params?.get?.('reflOcc') !== '0'; // perf r8：遮挡查询跳过（?reflOcc=0 关闭）
    this._coverage = null;     // 水面格子：[x0, x1, z, z + cell] 行程（懒构建）
    REFLECTIONS.add(this);
  }

  /** perf r8：水面覆盖（本反射所属水面网格，按 16 m 格栅格化成行程）；没有则返回 null */
  _buildCoverage() {
    const C = 16, cells = new Map(); // z 行 → Set(x 列)
    const geos = new Set();
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const o of this._ownerMeshes()) {
      if (!o.geometry?.attributes?.position || geos.has(o.geometry)) continue;
      geos.add(o.geometry);
      o.updateMatrixWorld(true);
      const g = o.geometry, Pa = g.attributes.position, ix = g.index, n = ix ? ix.count : Pa.count;
      for (let t = 0; t + 2 < n; t += 3) {
        for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(Pa, ix ? ix.getX(t + k) : t + k).applyMatrix4(o.matrixWorld);
        const i0 = Math.floor(Math.min(v[0].x, v[1].x, v[2].x) / C), i1 = Math.floor(Math.max(v[0].x, v[1].x, v[2].x) / C);
        const j0 = Math.floor(Math.min(v[0].z, v[1].z, v[2].z) / C), j1 = Math.floor(Math.max(v[0].z, v[1].z, v[2].z) / C);
        for (let j = j0; j <= j1; j++) { let row = cells.get(j); if (!row) cells.set(j, (row = new Set())); for (let i = i0; i <= i1; i++) row.add(i); }
      }
    }
    if (!geos.size) return null;
    const runs = [];
    for (const [j, row] of cells) {
      const xs = [...row].sort((a, b) => a - b);
      let a = xs[0], b = xs[0];
      for (let k = 1; k <= xs.length; k++) {
        if (k < xs.length && xs[k] === b + 1) { b = xs[k]; continue; }
        runs.push(a * C, (b + 1) * C, j * C, (j + 1) * C);
        if (k < xs.length) a = b = xs[k];
      }
    }
    return new Float64Array(runs);
  }

  /** perf r8：水面在反射相机里的 NDC 包围矩形（已外扩、夹到 [-1, 1]）；{empty} 表示不可见；无覆盖信息返回 null */
  _waterRect(vc, P) {
    this._ownerMeshes();
    if (this._coverage === null) this._coverage = this._buildCoverage() || false;
    const R = this._coverage;
    if (!R) return null;
    const V = vc.matrixWorldInverse.elements, M = P.elements, L = this.level, near = vc.near;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const vx = [0, 0, 0, 0], vy = [0, 0, 0, 0], vz = [0, 0, 0, 0];
    const emit = (x, y, z) => { // 视空间点（z ≤ −near）→ NDC
      const cx = M[0] * x + M[4] * y + M[8] * z + M[12], cy = M[1] * x + M[5] * y + M[9] * z + M[13], cw = M[3] * x + M[7] * y + M[11] * z + M[15];
      const nx = cx / cw, ny = cy / cw;
      if (nx < x0) x0 = nx; if (nx > x1) x1 = nx; if (ny < y0) y0 = ny; if (ny > y1) y1 = ny;
    };
    for (let r = 0; r < R.length; r += 4) {
      const X = [R[r], R[r + 1], R[r + 1], R[r]], Z = [R[r + 2], R[r + 2], R[r + 3], R[r + 3]];
      let front = 0;
      for (let k = 0; k < 4; k++) {
        vx[k] = V[0] * X[k] + V[4] * L + V[8] * Z[k] + V[12];
        vy[k] = V[1] * X[k] + V[5] * L + V[9] * Z[k] + V[13];
        vz[k] = V[2] * X[k] + V[6] * L + V[10] * Z[k] + V[14];
        if (vz[k] <= -near) front++;
      }
      if (!front) continue;
      // 四边形对近平面裁剪（Sutherland–Hodgman，只一个平面）
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) & 3, ina = vz[k] <= -near, inb = vz[k2] <= -near;
        if (ina) emit(vx[k], vy[k], vz[k]);
        if (ina !== inb) {
          const t = (-near - vz[k]) / (vz[k2] - vz[k]);
          emit(vx[k] + (vx[k2] - vx[k]) * t, vy[k] + (vy[k2] - vy[k]) * t, -near);
        }
      }
    }
    const p = this.rectPad;
    x0 = Math.max(-1, x0 - p); y0 = Math.max(-1, y0 - p); x1 = Math.min(1, x1 + p); y1 = Math.min(1, y1 + p);
    if (!(x1 > x0 && y1 > y0)) return { empty: true };
    // 按 1/64 量化（景深抖动下矩形稳定）
    const qd = (v) => Math.floor(v * 64) / 64, qu = (v) => Math.ceil(v * 64) / 64;
    return { x0: qd(x0), y0: qd(y0), x1: qu(x1), y1: qu(y1) };
  }

  /** perf r8：作废本帧缓存（下次 update 必然重渲） */
  invalidate() { this._key = ''; }

  _frameKey(camera) {
    const p = camera.position, e = camera.matrixWorld.elements;
    const r = (v) => Math.round(v * 200) / 200;
    return [r(p.x), r(p.y), r(p.z), r(e[8] * 10), r(e[9] * 10), r(e[10] * 10), r(e[4] * 10), camera.fov, camera.aspect, this.engine.time, this.engine.width].join(',');
  }
  /**
   * perf r8：缓存命中判定。原来按 5 mm 取整的键：景深抖动（光圈 3–8 mm）会让相机时而跨格，反射 pass 在一张静帧里
   * 被重渲若干次、又不是每次都重渲（镜头 12/14/16 每次重渲 20–30 M 三角形）。现在朝向、fov、时间等仍须相同，
   * 位置只要与上次渲染相差 < 1 cm 就沿用：一张静帧（含景深）的反射只在第一个样本渲一次。
   */
  _sameFrame(camera) {
    if (this.legacyKey) return this._frameKey(camera) === this._key; // A/B：旧的 5 mm 取整键
    const k = this._frameKey2(camera), o = this._key2;
    if (!o || this._key === '' || k.length !== o.length) return false;
    for (let i = 3; i < k.length; i++) if (k[i] !== o[i]) return false;
    return Math.hypot(k[0] - o[0], k[1] - o[1], k[2] - o[2]) < 0.01;
  }
  _frameKey2(camera) {
    const p = camera.position, e = camera.matrixWorld.elements;
    const r = (v) => Math.round(v * 2000) / 2000;
    return [p.x, p.y, p.z, r(e[8]), r(e[9]), r(e[10]), r(e[4]), r(e[5]), r(e[6]), camera.fov, camera.aspect, this.engine.time, this.engine.width];
  }

  /** perf r8：本反射所属的水面网格（ALL_WATER 里材质 uniform 引用本实例 tRefl 的网格；懒查找） */
  _ownerMeshes() {
    if (this._owners && this._ownersN === ALL_WATER.size) return this._owners;
    this._ownersN = ALL_WATER.size;
    this._owners = [...ALL_WATER].filter((o) => o.isMesh && (o.material?.userData?.cgUniforms?.tRefl === this.uniforms.tRefl || o.material?.uniforms?.tRefl === this.uniforms.tRefl));
    // 遮挡查询的收尾：水面网格画完后结束查询（不覆盖已有的 onAfterRender）
    for (const o of this._owners) {
      if (o.userData.__reflQ) continue;
      o.userData.__reflQ = true;
      const prev = o.onAfterRender;
      o.onAfterRender = (renderer, ...rest) => { this._endQuery(renderer); return prev.call(o, renderer, ...rest); };
    }
    this._coverage = null; // 网格集合变了：覆盖重建
    return this._owners;
  }

  /**
   * perf r8：遮挡查询。水面网格在主画面里的绘制包一层 ANY_SAMPLES_PASSED_CONSERVATIVE；结果（下一个样本起可读）
   * 说"一个像素都没画上"，且相机位姿与当时一致（景深抖动的毫米级位移算一致），就跳过反射 pass——
   * 水面不可见时反射图根本不会被采样，所以画面逐位不变（镜头 15：水面在建筑背后，原来白画 2 × 32 M）。
   * 结果没回来或位姿变了一律照常渲染（运镜中每帧位姿都变，成片行为与原来相同）。
   */
  _poseOf(camera) {
    const e = camera.matrixWorld.elements;
    return [e[12], e[13], e[14], e[8], e[9], e[10], camera.fov, camera.aspect, this.engine.time, this.engine.width];
  }
  _samePose(a, b) {
    if (!a || !b) return false;
    const dp = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), dd = a[3] * b[3] + a[4] * b[4] + a[5] * b[5];
    return dp < 0.05 && dd > 0.99999 && a[6] === b[6] && a[7] === b[7] && Math.abs(a[8] - b[8]) < 1 && a[9] === b[9];
  }
  _pollQueries(gl) {
    const Q = this._queries || (this._queries = []);
    while (Q.length && gl.getQueryParameter(Q[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const { q, pose, epoch } = Q.shift();
      this._vis = { pose, epoch, visible: gl.getQueryParameter(q, gl.QUERY_RESULT) > 0 };
      gl.deleteQuery(q);
    }
    while (Q.length > 8) gl.deleteQuery(Q.shift().q); // 防御：结果迟迟不来时不无限堆积
  }
  _beginQuery(renderer, camera) {
    const gl = renderer.getContext();
    if (GLQ.active || !gl.createQuery || !gl.ANY_SAMPLES_PASSED_CONSERVATIVE) return;
    const q = gl.createQuery();
    gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, q);
    GLQ.active = this;
    (this._queries || (this._queries = [])).push({ q, pose: this._poseOf(camera), epoch: OCC.epoch });
  }
  _endQuery(renderer) {
    if (GLQ.active !== this) return;
    const gl = renderer.getContext();
    gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
    GLQ.active = null;
  }

  /** call from onBeforeRender of the water mesh */
  update(renderer, scene, camera) {
    if (!this.enabled || this._inPass || BUSY) return;
    const useQ = this.cullRect && this.occlusion && this._ownerMeshes().length > 0;
    if (useQ) {
      const gl = renderer.getContext();
      this._pollQueries(gl);
      // 结果只在同一张静帧（OCC.epoch）的样本之间沿用：静帧之间场景可见性可能变（换镜头、剖析里隐藏模块）
      const hidden = this._vis && !this._vis.visible && this._vis.epoch === OCC.epoch && this._samePose(this._vis.pose, this._poseOf(camera));
      if (hidden) {
        if (REFL_STATS.count) REFL_STATS.occluded = (REFL_STATS.occluded || 0) + 1;
      } else this._render(renderer, scene, camera);
      this._beginQuery(renderer, camera);
      return;
    }
    this._render(renderer, scene, camera);
  }

  _render(renderer, scene, camera) {
    if (this._sameFrame(camera)) return;
    this._key = this._frameKey(camera); this._key2 = this._frameKey2(camera);
    this._inPass = true;
    BUSY = true;

    const level = this.level;
    const normal = new THREE.Vector3(0, 1, 0);
    const planePt = new THREE.Vector3(0, level, 0);
    const camPos = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    if (camPos.y < level + 0.05) { this._inPass = false; BUSY = false; return; }

    // mirror the camera
    const vc = this.camera;
    const rotM = new THREE.Matrix4().extractRotation(camera.matrixWorld);
    const lookDir = new THREE.Vector3(0, 0, -1).applyMatrix4(rotM);
    const target = camPos.clone().add(lookDir);
    const mirror = (v) => v.set(v.x, 2 * level - v.y, v.z);
    const vPos = mirror(camPos.clone());
    const vTarget = mirror(target.clone());
    const up = new THREE.Vector3(0, 1, 0).applyMatrix4(rotM);
    up.reflect(normal);
    vc.position.copy(vPos);
    vc.up.copy(up);
    vc.lookAt(vTarget);
    vc.far = camera.far; vc.near = camera.near;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);
    // remove the sub-pixel jitter of the main camera (keeps the reflection identical across samples)
    vc.projectionMatrix.elements[8] = 0; vc.projectionMatrix.elements[9] = 0;
    // wider frustum (margin): ripple-perturbed reflection rays near the frame edges stay inside the
    // reflection image instead of falling back to the (differently lit) IBL in hard-edged blocks
    vc.projectionMatrix.elements[0] /= 1 + this.margin; vc.projectionMatrix.elements[5] /= 1 + this.margin;

    // oblique near plane = water plane (clip everything below the surface)
    const clipBias = 0.05;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, planePt);
    plane.applyMatrix4(vc.matrixWorldInverse);
    const clipPlane = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const P = vc.projectionMatrix, q = new THREE.Vector4();
    q.x = (Math.sign(clipPlane.x) + P.elements[8]) / P.elements[0];
    q.y = (Math.sign(clipPlane.y) + P.elements[9]) / P.elements[5];
    q.z = -1.0;
    q.w = (1.0 + P.elements[10]) / P.elements[14];
    clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));
    P.elements[2] = clipPlane.x; P.elements[6] = clipPlane.y;
    P.elements[10] = clipPlane.z + 1.0 - clipBias; P.elements[14] = clipPlane.w;
    vc.projectionMatrixInverse.copy(P).invert();

    // texture matrix: world → reflection uv (projective)
    const tm = this.uniforms.uReflMatrix.value;
    tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    tm.multiply(P).multiply(vc.matrixWorldInverse);
    // inverse view-projection: ndc → world (for depth reconstruction)
    this.uniforms.uReflInvVP.value.copy(vc.matrixWorld).multiply(vc.projectionMatrixInverse);

    // perf r8：只渲染反射图里真正会被水面采样的矩形。水面格子（_coverage）投到反射相机里求包围矩形，
    // 外扩波纹余量；矩形为空（水面不在画面里）直接跳过整个 pass；矩形小于整幅时，视锥剔除改用只框住
    // 这一块的子视锥（镜头 16 水面只占下四分之一），绘制仍用整幅投影 + 剪裁矩形，所以矩形内的像素与
    // 整幅渲染逐位相同（子视锥投影会带来浮点级的边缘差异，故不用它来画）。
    const rect = this.cullRect ? this._waterRect(vc, P) : null;
    if (rect && rect.empty) {
      if (REFL_STATS.count) REFL_STATS.skipped = (REFL_STATS.skipped || 0) + 1;
      this._inPass = false; BUSY = false; return;
    }
    const sub = !!rect && (rect.x1 - rect.x0) * (rect.y1 - rect.y0) < 3.4; // 整幅 NDC 面积为 4
    if (sub) {
      const sx = (rect.x1 - rect.x0) / 2, sy = (rect.y1 - rect.y0) / 2, cx = (rect.x1 + rect.x0) / 2, cy = (rect.y1 + rect.y0) / 2;
      const S = new THREE.Matrix4().set(1 / sx, 0, 0, -cx / sx, 0, 1 / sy, 0, -cy / sy, 0, 0, 1, 0, 0, 0, 0, 1);
      CULL.full.multiplyMatrices(P, vc.matrixWorldInverse);
      CULL.sub.copy(S).multiply(CULL.full);
      CULL.pending = true;
      const W = this.rt.width, H = this.rt.height;
      const px0 = Math.floor(((rect.x0 + 1) / 2) * W), py0 = Math.floor(((rect.y0 + 1) / 2) * H);
      const px1 = Math.ceil(((rect.x1 + 1) / 2) * W), py1 = Math.ceil(((rect.y1 + 1) / 2) * H);
      this.rt.scissor.set(px0, py0, px1 - px0, py1 - py0);
      if (REFL_STATS.count) REFL_STATS.area = ((px1 - px0) * (py1 - py0)) / (W * H);
    } else if (REFL_STATS.count) REFL_STATS.area = 1;

    // ---- render
    const prevRT = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.autoUpdate;
    const prevXR = renderer.xr.enabled;
    const prevAtmo = ATMO.uAtmoEnabled.value;
    const prevDisk = SKY.uSunDisk ? SKY.uSunDisk.value : 0;
    const hide = [...new Set([...this.hidden, ...ALL_WATER])];
    const vis = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    ATMO.uAtmoEnabled.value = 0;
    // no sun disk (the GGX sun term on the water does the glint). NOT uEnvPass: that would also scale the
    // sky down to the dim IBL level (SKY.uEnvScale) and subdue the clouds — reflections need the visible sky.
    if (SKY.uSunDisk) SKY.uSunDisk.value = 0;
    renderer.setRenderTarget(this.rt);
    renderer.state.buffers.depth.setMask(true);
    renderer.clear(true, true, false); // 整幅清屏（矩形外不留上一帧的残影）
    if (sub) { this.rt.scissorTest = true; renderer.setRenderTarget(this.rt); }
    const i0 = renderer.info.render.triangles, c0 = renderer.info.render.calls;
    const rbd = renderer.renderBufferDirect;
    if (REFL_STATS.count) {
      // 按对象累计（剖析用）
      renderer.renderBufferDirect = function (cam, fog, geometry, material, object, group) {
        let n = geometry.index ? geometry.index.count : geometry.attributes.position?.count || 0;
        if (geometry.drawRange && geometry.drawRange.count !== Infinity) n = Math.min(n, geometry.drawRange.count);
        if (group) n = Math.min(n, group.count);
        n /= 3;
        if (object.isInstancedMesh) n *= object.count;
        else if (geometry.isInstancedBufferGeometry) n *= Math.min(geometry.instanceCount, geometry._maxInstanceCount ?? Infinity);
        REFL_STATS.objTris.set(object, (REFL_STATS.objTris.get(object) || 0) + n);
        return rbd.call(this, cam, fog, geometry, material, object, group);
      };
    }
    try { renderer.render(scene, vc); } finally { if (REFL_STATS.count) renderer.renderBufferDirect = rbd; }
    if (REFL_STATS.count) {
      // info.autoReset 在管线里为 false：差值即本次反射 pass 提交的三角形
      REFL_STATS.tris += renderer.info.render.triangles - i0; REFL_STATS.calls += renderer.info.render.calls - c0; REFL_STATS.passes++;
    }
    CULL.pending = false;
    if (sub) { this.rt.scissor.set(0, 0, this.rt.width, this.rt.height); this.rt.scissorTest = false; }
    renderer.setRenderTarget(prevRT);
    if (SKY.uSunDisk) SKY.uSunDisk.value = prevDisk;
    ATMO.uAtmoEnabled.value = prevAtmo;
    renderer.shadowMap.autoUpdate = prevShadow;
    renderer.xr.enabled = prevXR;
    hide.forEach((o, i) => { o.visible = vis[i]; });
    const vp = camera.viewport; if (vp !== undefined) renderer.state.viewport(vp);
    this.renders++;
    this._inPass = false;
    BUSY = false;
  }
}
