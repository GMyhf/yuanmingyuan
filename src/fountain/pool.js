// 喷泉池水面：按 pool.outline 三角化的水平面，受光 MeshStandard（天空反射 + 太阳高光 + 阴影 + 大气）。
// 漫射项 = 透过浅水看到的池底（按光程吸收 + 焦散），pool.depth 缺省 0.7 m。
// 法线：微风细纹 + 每个落水点的同心涟漪（沿半径向外传播、衰减），落水点经 uniform 数组传入。
//   const mesh = poolSurface(pool, impacts, engine);   // impacts: [[x, z, 强度(0..1), 半径(m)], ...]
// v9（r5）：大池（生肖池、大水法池）加"局部平面反射"——借用 water 的 PlanarReflection，反射 pass 里只画池边
//   REFL_R 米内的物体与天空（其余隐藏），大网格换成顶点聚类粗模，三角形开销很小；池面在画面里太小时跳过。
//   池水按浅色石砌池底重调（原来偏黑绿）：池底石色提亮、吸收减弱，读起来是清浅的池水而不是墨池。
import * as THREE from 'three';
import { proceduralMaterial } from '../core/materials.js';
import { PlanarReflection, ALL_WATER } from '../water/reflection.js';
import { decimateCell } from '../core/decimate.js';

const MAXI = 48;
const DUMMY = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
DUMMY.needsUpdate = true;
const REFL_R = 24;          // 反射 pass 只画池心这么远以内的物体（再远的在池面倒影里也只是天空边缘的一线）
const REFL_MAX = 4;         // 最多几个池子带反射（各自一张反射图）
const REFL_MIN_AREA = 60;   // m²
let reflCount = 0;
/** 池面面积（m²，鞋带公式） */
function polyArea(ol) { let a = 0; for (let i = 0; i < ol.length; i++) { const p = ol[i], q = ol[(i + 1) % ol.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; }
const POOL_T = { uTime: { value: 0 } };
export function setPoolTime(t) { POOL_T.uTime.value = t; }

export function poolMaterial(engine, impacts = [], origin = [0, 0], depth = 0.7) {
  const arr = [];
  // 只取最强的 MAXI 个落水点
  const imp = impacts.slice().sort((a, b) => b[2] - a[2]).slice(0, MAXI);
  for (let i = 0; i < MAXI; i++) arr.push(imp[i] ? new THREE.Vector4(imp[i][0] - origin[0], imp[i][1] - origin[1], imp[i][2], imp[i][3]) : new THREE.Vector4(0, 0, 0, 1));
  const mat = proceduralMaterial({
    name: 'fountainPool',
    uniforms: { uTime: POOL_T.uTime, uDepth: { value: depth }, uImp: { value: arr }, uImpN: { value: imp.length }, uOrigin: { value: new THREE.Vector2(...origin) },
      tRefl: { value: DUMMY }, uReflMatrix: { value: new THREE.Matrix4() }, uReflOn: { value: 0 } },
    params: { color: 0xffffff, roughness: 0.04, metalness: 0 },
    head: /* glsl */`
      uniform float uTime; uniform float uDepth; uniform vec4 uImp[${MAXI}]; uniform int uImpN; uniform vec2 uOrigin;  // 局部坐标原点（避免大世界坐标下噪声精度不足）
      uniform sampler2D tRefl; uniform mat4 uReflMatrix; uniform float uReflOn;
      // 水面高度场的梯度（解析）：两层微风细纹 + 落水点涟漪
      vec2 cgPoolGrad(vec2 p){
        vec2 g = vec2(0.0);
        float e = 0.05;
        float h0 = cgVfbm2(p * 1.7 + vec2(uTime * 0.25, uTime * 0.1), 3);
        g += vec2(cgVfbm2((p + vec2(e, 0.0)) * 1.7 + vec2(uTime * 0.25, uTime * 0.1), 3) - h0,
                  cgVfbm2((p + vec2(0.0, e)) * 1.7 + vec2(uTime * 0.25, uTime * 0.1), 3) - h0) / e * 0.012;
        float h1 = cgVnoise2(p * 9.0 - vec2(uTime * 0.6, uTime * 0.35));
        g += vec2(cgVnoise2((p + vec2(0.01, 0.0)) * 9.0 - vec2(uTime * 0.6, uTime * 0.35)) - h1,
                  cgVnoise2((p + vec2(0.0, 0.01)) * 9.0 - vec2(uTime * 0.6, uTime * 0.35)) - h1) / 0.01 * 0.0016;
        for (int i = 0; i < ${MAXI}; i++) {
          if (i >= uImpN) break;
          vec4 I = uImp[i];
          vec2 d = p - I.xy;
          float r = length(d);
          float R = I.w;
          if (r > R * 6.0 || r < 1e-4) continue;
          // 同心涟漪：波长随距离略增，振幅随距离衰减；中心区翻涌（随机细纹）
          float k = 26.0 / (1.0 + r * 0.6);
          float w = cos(r * k - uTime * 9.0) * exp(-r / (R * 1.6)) * I.z;
          g += d / r * w * 0.09;
          float churn = (1.0 - smoothstep(0.0, R, r)) * I.z;
          g += (vec2(cgVnoise2(p * 30.0 + uTime * 3.0), cgVnoise2(p * 30.0 - uTime * 3.0 + 7.0)) - 0.5) * churn * 0.6;
        }
        return g;
      }`,
    color: /* glsl */`
      // 池水：浅（约 0.6~0.9 m）而清，透出池底的石色——按水深的光程做选择性吸收（红光先被吃掉 → 青绿），
      // 池底有随波纹游动的焦散亮纹（只在受光处可见：漫射项本身受阴影）。视线越斜，光程越长、越暗。
      vec2 pl = cgP.xz - uOrigin;
      float mu = max(abs(cgV.y), 0.08);
      float path = uDepth * (1.0 + 1.0 / mu);                       // 下去 + 斜着上来
      vec3 Tr = exp(-vec3(0.36, 0.12, 0.15) * path);             // 偏黄绿的清水（不是泳池的青蓝）；r5 吸收减弱
      vec3 bottom = vec3(0.42, 0.4, 0.34) * (0.8 + 0.4 * cgVfbm2(pl * 0.45, 2));    // 汉白玉砌的池底，有沉积斑驳（r5 提亮）
      // 焦散：两层平移的噪声取"脊"，相乘得到网状亮纹
      vec2 cq = pl * 2.3;
      float c1 = 1.0 - abs(cgVnoise2(cq + vec2(uTime * 0.23, uTime * 0.11)) * 2.0 - 1.0);
      float c2 = 1.0 - abs(cgVnoise2(cq * 1.37 - vec2(uTime * 0.17, -uTime * 0.2) + 7.3) * 2.0 - 1.0);
      float caus = pow(c1 * c2, 5.0) * 1.3;
      float Fr = 0.02 + 0.98 * pow(1.0 - mu, 5.0);                   // 斜看时更多是反射，透过的池底更暗
      diffuseColor.rgb = (bottom * Tr * (0.8 + caus) * 0.62 + vec3(0.006, 0.014, 0.014)) * (1.0 - Fr);`,
    normal: /* glsl */`
      vec2 gr = cgPoolGrad(cgP.xz - uOrigin);
      cgBump = vec3(-gr.x, 0.0, -gr.y);`,
    // 局部平面反射：投影到反射图（按波纹法线扰动），乘 Fresnel 加到出射；此时材质的天空 IBL 反射关掉（见 poolSurface）
    emissive: /* glsl */`
      if (uReflOn > 0.5) {
        vec3 Nw = normalize(vec3(0.0, 1.0, 0.0) + cgBump);
        vec4 c0 = uReflMatrix * vec4(cgP, 1.0);
        vec2 uv = c0.xy / c0.w + Nw.xz * 0.35;
        vec3 rc = texture2D(tRefl, clamp(uv, 0.002, 0.998)).rgb;
        float mu = clamp(dot(Nw, cgV), 0.0, 1.0);
        float Fr = 0.02 + 0.98 * pow(1.0 - mu, 5.0);
        totalEmissiveRadiance += rc * Fr;
      }`,
  });
  mat.envMapIntensity = 1 / Math.max(0.05, engine.registry.skyEnvScale ?? 0.21);
  return mat;
}

/** 水池轮廓 → 水面网格 */
export function poolSurface(pool, impacts, engine) {
  const ol = pool.outline;
  const shape = new THREE.Shape(ol.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ShapeGeometry(shape, 24);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, pool.level, 0);
  geo.computeVertexNormals();
  let cx = 0, cz = 0;
  for (const [x, z] of ol) { cx += x; cz += z; }
  const origin = [Math.round(cx / ol.length), Math.round(cz / ol.length)];
  const mat = poolMaterial(engine, impacts, origin, pool.depth ?? 0.7);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'fountainPool:' + (pool.name || '');
  mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.userData.castShadow = false;
  ALL_WATER.add(mesh);                                                  // 其他水面的反射 pass 里隐藏
  const area = polyArea(ol);
  if (engine && area >= REFL_MIN_AREA && reflCount < REFL_MAX && engine.params?.get?.('poolRefl') !== '0') {
    reflCount++;
    attachLocalReflection(engine, mesh, mat, pool.level, [cx / ol.length, pool.level, cz / ol.length], Math.sqrt(area));
  }
  return mesh;
}

/**
 * 局部平面反射：池面 onBeforeRender 里按需渲染反射图。反射 pass 只保留天空与池心 REFL_R 米内的网格
 * （按包围球判断；frustumCulled = false 的植被分页、半径 > 300 m 的地形等一律隐藏），
 * 三角形多的网格临时换成顶点聚类粗模（格距 0.15 m：倒影被波纹扰动、又只占几个百分点的 Fresnel，看不出差别）。
 */
function attachLocalReflection(engine, mesh, mat, level, center, size) {
  const refl = new PlanarReflection(engine, { level, scale: engine.quality?.name === 'preview' ? 0.4 : 0.5 });
  const U = mat.userData.cgUniforms;
  const C = new THREE.Vector3(...center);
  const envI = mat.envMapIntensity;
  let hideList = null, swaps = null, sceneN = -1;
  const _s = new THREE.Sphere(), _v = new THREE.Vector3();
  const collect = (scene) => {
    const hide = [], sw = [];
    let kept = 0;
    scene.updateMatrixWorld();
    scene.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || o === mesh) return;
      if (o.name === 'sky' || ALL_WATER.has(o)) return;
      const g = o.geometry;
      if (!g || !g.attributes.position) return;
      if (o.frustumCulled === false) { hide.push(o); return; }
      if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); _s.copy(o.boundingSphere).applyMatrix4(o.matrixWorld); }
      else { if (!g.boundingSphere) g.computeBoundingSphere(); _s.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); }
      if (_s.radius > 300 || _s.center.distanceTo(C) - _s.radius > REFL_R + size * 0.5) { hide.push(o); return; }
      const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
      let lo = g;
      if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && tris > 8000) {
        lo = decimateCell(g, 0.15);
        if (lo !== g) sw.push([o, g, lo]);
      }
      kept += ((lo.index ? lo.index.count : lo.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1);
    });
    console.log(`[fountains] 池面局部反射 ${mesh.name}：保留 ${Math.round(kept / 1000)}k 三角形（上限，未计视锥剔除），隐藏 ${hide.length} 个网格，${sw.length} 个换粗模`);
    return [hide, sw];
  };
  const off = () => { U.uReflOn.value = 0; mat.envMapIntensity = envI; };
  mesh.onBeforeRender = (renderer, scene, camera) => {
    // 投影太小（池的包围球 < 画面高度 8%）或相机在水面下：不做反射 pass，退回天空 IBL
    const g = mesh.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    _s.copy(g.boundingSphere).applyMatrix4(mesh.matrixWorld);
    camera.getWorldPosition(_v);
    const d = Math.max(1, _v.distanceTo(_s.center) - _s.radius * 0.5);
    const frac = camera.isPerspectiveCamera ? _s.radius / (d * Math.tan((camera.fov * Math.PI) / 360)) : 0;
    if (frac < 0.08 || _v.y < level + 0.05) { off(); return; }
    let n = 0; scene.traverse(() => { n++; });
    if (!hideList || n !== sceneN) { [hideList, swaps] = collect(scene); sceneN = n; }
    refl.hidden = hideList;
    for (const [o, , lo] of swaps) o.geometry = lo;
    try { refl.update(renderer, scene, camera); } finally { for (const [o, g0] of swaps) o.geometry = g0; }
    if (!refl.renders) { off(); return; }
    U.tRefl.value = refl.rt.texture;
    U.uReflMatrix.value.copy(refl.uniforms.uReflMatrix.value);
    U.uReflOn.value = 1;
    mat.envMapIntensity = 0;
  };
  mesh.userData.reflection = refl;
}
