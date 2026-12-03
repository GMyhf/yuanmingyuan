// 喷泉池水面：按 pool.outline 三角化的水平面，受光 MeshStandard（天空反射 + 太阳高光 + 阴影 + 大气）。
// 漫射项 = 透过浅水看到的池底（按光程吸收 + 焦散），pool.depth 缺省 0.7 m。
// 法线：微风细纹 + 每个落水点的同心涟漪（沿半径向外传播、衰减），落水点经 uniform 数组传入。
//   const mesh = poolSurface(pool, impacts, engine);   // impacts: [[x, z, 强度(0..1), 半径(m)], ...]
import * as THREE from 'three';
import { proceduralMaterial } from '../core/materials.js';

const MAXI = 48;
const POOL_T = { uTime: { value: 0 } };
export function setPoolTime(t) { POOL_T.uTime.value = t; }

export function poolMaterial(engine, impacts = [], origin = [0, 0], depth = 0.7) {
  const arr = [];
  // 只取最强的 MAXI 个落水点
  const imp = impacts.slice().sort((a, b) => b[2] - a[2]).slice(0, MAXI);
  for (let i = 0; i < MAXI; i++) arr.push(imp[i] ? new THREE.Vector4(imp[i][0] - origin[0], imp[i][1] - origin[1], imp[i][2], imp[i][3]) : new THREE.Vector4(0, 0, 0, 1));
  const mat = proceduralMaterial({
    name: 'fountainPool',
    uniforms: { uTime: POOL_T.uTime, uDepth: { value: depth }, uImp: { value: arr }, uImpN: { value: imp.length }, uOrigin: { value: new THREE.Vector2(...origin) } },
    params: { color: 0xffffff, roughness: 0.04, metalness: 0 },
    head: /* glsl */`
      uniform float uTime; uniform float uDepth; uniform vec4 uImp[${MAXI}]; uniform int uImpN; uniform vec2 uOrigin;  // 局部坐标原点（避免大世界坐标下噪声精度不足）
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
      vec3 Tr = exp(-vec3(0.5, 0.17, 0.22) * path);              // 偏黄绿的池水（不是泳池的青蓝）
      vec3 bottom = vec3(0.27, 0.26, 0.22) * (0.8 + 0.4 * cgVfbm2(pl * 0.45, 2));   // 池底石面，有沉积斑驳
      // 焦散：两层平移的噪声取"脊"，相乘得到网状亮纹
      vec2 cq = pl * 2.3;
      float c1 = 1.0 - abs(cgVnoise2(cq + vec2(uTime * 0.23, uTime * 0.11)) * 2.0 - 1.0);
      float c2 = 1.0 - abs(cgVnoise2(cq * 1.37 - vec2(uTime * 0.17, -uTime * 0.2) + 7.3) * 2.0 - 1.0);
      float caus = pow(c1 * c2, 5.0) * 1.3;
      float Fr = 0.02 + 0.98 * pow(1.0 - mu, 5.0);                   // 斜看时更多是反射，透过的池底更暗
      diffuseColor.rgb = (bottom * Tr * (0.8 + caus) * 0.5 + vec3(0.004, 0.01, 0.011)) * (1.0 - Fr);`,
    normal: /* glsl */`
      vec2 gr = cgPoolGrad(cgP.xz - uOrigin);
      cgBump = vec3(-gr.x, 0.0, -gr.y);`,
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
  const mesh = new THREE.Mesh(geo, poolMaterial(engine, impacts, origin, pool.depth ?? 0.7));
  mesh.name = 'fountainPool:' + (pool.name || '');
  mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.userData.castShadow = false;
  return mesh;
}
