// 移植自 athenaion（MIT，src/flora/surface.js）：俯视渲染"可站立的顶面"高度图，供 flora / props 贴地放置。
// 圆明园改动：TiledSurface 按 96 m 瓦片懒加载；排除植被、水面、喷泉等模块的网格。
// Top-down "what is the walkable top surface here" map. Renders the world Y of every opaque lit mesh
// (terrain, paving, ruin blocks, walls, stairs…) from above with an orthographic camera into a float
// target and reads it back, so ground cover can sit exactly on surfaces built by other modules and
// grow in the cracks along block bases. Vegetation and our own meshes are excluded.
import * as THREE from 'three';
import { heightAt } from '../world/heightfield.js';

const LAYER = 29;

const VERT = /* glsl */ `
#include <common>
#include <batching_pars_vertex>
varying float vY;
void main() {
  #include <batching_vertex>
  vec4 p = vec4(position, 1.0);
  #ifdef USE_BATCHING
    p = batchingMatrix * p;
  #endif
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  vec4 wp = modelMatrix * p;
  vY = wp.y;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG = /* glsl */ `
varying float vY;
uniform float uId;
void main() { gl_FragColor = vec4(vY, 1.0, uId, 1.0); }`;

/**
 * @param engine
 * @param {number} cx, cz  centre; size (m) square extent; res texels per side
 * @param {object} [o] { exclude: Object3D[] }
 * @returns {{ h:(x,z)=>number, has:(x,z)=>boolean, grad:(x,z)=>number, edge:(x,z,r)=>number, size, res }}
 */
export function surfaceMap(engine, cx, cz, size, res, o = {}) {
  const { renderer, scene } = engine;
  const excluded = new Set();
  for (const e of o.exclude || []) if (e) e.traverse((c) => excluded.add(c));
  const tagged = [];
  scene.traverse((obj) => {
    if (!(obj.isMesh || obj.isInstancedMesh || obj.isBatchedMesh)) return;
    if (excluded.has(obj) || !obj.visible) return;
    const m = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!m || m.transparent || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return;
    if (m.alphaTest > 0 || m.userData?.isFoliage) return;
    // skip things hanging in the air that are clearly not ground (e.g. our hero leaves) by name
    if (/leaf|leaves|foliage|cypress|tree|ivy|grass|water/i.test(obj.name || '')) return;
    obj.layers.enable(LAYER);
    tagged.push(obj);
  });
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: { uId: { value: 0 } } });
  // per-object id in the blue channel (which mesh owns the top surface)
  const prevOBR = tagged.map((o) => o.onBeforeRender);
  tagged.forEach((o, i) => { const prev = prevOBR[i]; o.onBeforeRender = function (...args) { if (prev) prev.apply(this, args); if (args[4] === mat) { mat.uniforms.uId.value = i + 1; mat.uniformsNeedUpdate = true; } }; });
  const rt = new THREE.WebGLRenderTarget(res, res, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const half = size / 2;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 4000);
  cam.position.set(cx, 2000, cz);
  cam.up.set(0, 0, -1);
  cam.lookAt(cx, 0, cz);
  cam.layers.set(LAYER);
  cam.updateMatrixWorld(true);
  const prevOverride = scene.overrideMaterial, prevBg = scene.background, prevRT = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  scene.overrideMaterial = mat; scene.background = null;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, false);
  renderer.render(scene, cam);
  const buf = new Float32Array(res * res * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, res, res, buf);
  renderer.setRenderTarget(prevRT);
  renderer.setClearColor(prevClear, prevAlpha);
  scene.overrideMaterial = prevOverride; scene.background = prevBg;
  tagged.forEach((t, i) => { t.layers.disable(LAYER); t.onBeforeRender = prevOBR[i]; });
  rt.dispose(); mat.dispose();

  const H = new Float32Array(res * res);
  const valid = new Uint8Array(res * res);
  const IDS = new Uint32Array(res * res);
  for (let i = 0; i < res * res; i++) {
    const y = buf[i * 4], g = buf[i * 4 + 1];
    if (g > 0.5 && y > -9000) { H[i] = y; valid[i] = 1; IDS[i] = Math.round(buf[i * 4 + 2]); } else H[i] = NaN;
  }
  const texel = size / res;
  // texel (i, j): i along +x, j: render target row 0 = bottom of image = +z (camera up is -z)
  const idx = (x, z) => {
    const i = Math.floor((x - (cx - half)) / texel), j = Math.floor((z - (cz - half)) / texel);
    if (i < 0 || j < 0 || i >= res || j >= res) return -1;
    return (res - 1 - j) * res + i;
  };
  const h = (x, z) => { const k = idx(x, z); return k >= 0 && valid[k] ? H[k] : heightAt(x, z); };
  const has = (x, z) => { const k = idx(x, z); return k >= 0 && valid[k] === 1; };
  /** max |Δh| to the 4 neighbours at distance r (step / crack detector) */
  const edge = (x, z, r = texel) => {
    const c = h(x, z);
    return Math.max(Math.abs(h(x + r, z) - c), Math.abs(h(x - r, z) - c), Math.abs(h(x, z + r) - c), Math.abs(h(x, z - r) - c));
  };
  const normal = (x, z, r = texel) => {
    const nx = h(x - r, z) - h(x + r, z), nz = h(x, z - r) - h(x, z + r), ny = 2 * r;
    const l = Math.hypot(nx, ny, nz);
    return [nx / l, ny / l, nz / l];
  };
  /** the mesh whose top surface covers (x, z), or null (terrain fallback / outside) */
  const obj = (x, z) => { const k = idx(x, z); return k >= 0 && IDS[k] ? tagged[IDS[k] - 1] : null; };
  return { h, has, edge, normal, obj, size, res, texel, cx, cz };
}


/**
 * 瓦片化的顶面高度：surf.h(x, z) 首次访问某瓦片时渲染该瓦片（tile m 见方，texel m 分辨率）。
 * exclude：不参与的对象（植被、水面……）。没有渲染器（node）时退回 heightAt。
 */
export class TiledSurface {
  constructor(engine, { tile = 96, texel = 0.125, exclude = [] } = {}) {
    this.engine = engine; this.tile = tile; this.texel = texel; this.exclude = exclude;
    this.tiles = new Map();
    this.renders = 0;
  }
  _get(x, z) {
    const i = Math.floor(x / this.tile), j = Math.floor(z / this.tile);
    const k = i * 100003 + j;
    let t = this.tiles.get(k);
    if (t === undefined) {
      t = null;
      if (this.engine.renderer) {
        const res = Math.round(this.tile / this.texel);
        t = surfaceMap(this.engine, (i + 0.5) * this.tile, (j + 0.5) * this.tile, this.tile, res, { exclude: this.exclude });
        this.renders++;
      }
      this.tiles.set(k, t);
    }
    return t;
  }
  h(x, z) { const t = this._get(x, z); return t ? t.h(x, z) : heightAt(x, z); }
  has(x, z) { const t = this._get(x, z); return t ? t.has(x, z) : false; }
  edge(x, z, r) { const c = this.h(x, z); return Math.max(Math.abs(this.h(x + r, z) - c), Math.abs(this.h(x - r, z) - c), Math.abs(this.h(x, z + r) - c), Math.abs(this.h(x, z - r) - c)); }
  normal(x, z, r = 0.25) {
    const nx = this.h(x - r, z) - this.h(x + r, z), nz = this.h(x, z - r) - this.h(x, z + r), ny = 2 * r;
    const l = Math.hypot(nx, ny, nz);
    return [nx / l, ny / l, nz / l];
  }
  obj(x, z) { const t = this._get(x, z); return t ? t.obj(x, z) : null; }
}

const DEPTH_FRAG = /* glsl */ `
varying float vY;
varying vec3 vWp;
uniform vec3 uCam;
void main() { gl_FragColor = vec4(length(vWp - uCam), vY, 0.0, 1.0); }`;
const DEPTH_VERT = VERT.replace('varying float vY;', 'varying float vY;\nvarying vec3 vWp;').replace('vY = wp.y;', 'vY = wp.y; vWp = wp.xyz;');

/**
 * 第 9 轮（understory）：从镜头机位渲染一张"到最近不透明受光表面的距离"图（与 surfaceMap 相同的对象筛选），
 * 供近景地被判断地面点是否被墙、廊顶、台基、建筑挡住。返回 { dist(p:Vector3) → 该方向可见表面的距离（无则 Infinity） }。
 * shot：{ pos, target, fov }；aspect 画幅宽高比；w 图宽（像素）。
 */
export function shotDepthMap(engine, shot, { aspect = 16 / 9, w = 640, exclude = [] } = {}) {
  const { renderer, scene } = engine;
  if (!renderer) return null;
  const h = Math.round(w / aspect);
  const excluded = new Set();
  for (const e of exclude) if (e) e.traverse((c) => excluded.add(c));
  const tagged = [];
  scene.traverse((obj) => {
    if (!(obj.isMesh || obj.isInstancedMesh || obj.isBatchedMesh)) return;
    if (excluded.has(obj) || !obj.visible) return;
    const m = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!m || m.transparent || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return;
    if (m.alphaTest > 0 || m.userData?.isFoliage) return;
    if (/leaf|leaves|foliage|cypress|tree|ivy|grass|water/i.test(obj.name || '')) return;
    obj.layers.enable(LAYER);
    tagged.push(obj);
  });
  const cam = new THREE.PerspectiveCamera(shot.fov ?? 45, aspect, 0.3, 3000);
  cam.position.set(...shot.pos); cam.up.set(0, 1, 0); cam.lookAt(...shot.target);
  cam.layers.set(LAYER);
  cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
  const mat = new THREE.ShaderMaterial({ vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide, uniforms: { uCam: { value: cam.position.clone() } } });
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const prevOverride = scene.overrideMaterial, prevBg = scene.background, prevRT = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  scene.overrideMaterial = mat; scene.background = null;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, false);
  renderer.render(scene, cam);
  const buf = new Float32Array(w * h * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
  renderer.setRenderTarget(prevRT);
  renderer.setClearColor(prevClear, prevAlpha);
  scene.overrideMaterial = prevOverride; scene.background = prevBg;
  for (const t of tagged) t.layers.disable(LAYER);
  rt.dispose(); mat.dispose();
  const D = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) D[i] = buf[i * 4 + 3] > 0.5 && buf[i * 4] > 0 ? buf[i * 4] : Infinity;
  const v = new THREE.Vector3();
  /** p 方向上可见表面的距离；p 出画返回 -1。r：取 (2r+1)² 邻域里的最大值（容忍细柱、栏杆） */
  const dist = (p, r = 0) => {
    v.copy(p).project(cam);
    if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return -1;
    const px = Math.min(w - 1, Math.floor((v.x * 0.5 + 0.5) * w)), py = Math.min(h - 1, Math.floor((v.y * 0.5 + 0.5) * h));
    let m = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = px + dx, y = py + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      m = Math.max(m, D[y * w + x]);
    }
    return m;
  };
  return { dist, w, h, camera: cam };
}
