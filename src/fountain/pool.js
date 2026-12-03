// 喷泉池水面：按 pool.outline 三角化的水平面，受光 MeshStandard（天空反射 + 太阳高光 + 阴影 + 大气）。
// 法线：微风细纹 + 每个落水点的同心涟漪（沿半径向外传播、衰减），落水点经 uniform 数组传入。
//   const mesh = poolSurface(pool, impacts, engine);   // impacts: [[x, z, 强度(0..1), 半径(m)], ...]
import * as THREE from 'three';
import { proceduralMaterial } from '../core/materials.js';

const MAXI = 48;
const POOL_T = { uTime: { value: 0 } };
export function setPoolTime(t) { POOL_T.uTime.value = t; }

export function poolMaterial(engine, impacts = [], origin = [0, 0]) {
  const arr = [];
  // 只取最强的 MAXI 个落水点
  const imp = impacts.slice().sort((a, b) => b[2] - a[2]).slice(0, MAXI);
  for (let i = 0; i < MAXI; i++) arr.push(imp[i] ? new THREE.Vector4(imp[i][0] - origin[0], imp[i][1] - origin[1], imp[i][2], imp[i][3]) : new THREE.Vector4(0, 0, 0, 1));
  const mat = proceduralMaterial({
    name: 'fountainPool',
    uniforms: { uTime: POOL_T.uTime, uImp: { value: arr }, uImpN: { value: imp.length }, uOrigin: { value: new THREE.Vector2(...origin) } },
    params: { color: 0xffffff, roughness: 0.04, metalness: 0 },
    head: /* glsl */`
      uniform float uTime; uniform vec4 uImp[${MAXI}]; uniform int uImpN; uniform vec2 uOrigin;  // 局部坐标原点（避免大世界坐标下噪声精度不足）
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
      // 池水：清而深，池底石色透出一点（近岸更浅）
      diffuseColor.rgb = vec3(0.02, 0.036, 0.036) * (0.85 + 0.3 * cgVfbm2((cgP.xz - uOrigin) * 0.3, 2));`,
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
  const mesh = new THREE.Mesh(geo, poolMaterial(engine, impacts, origin));
  mesh.name = 'fountainPool:' + (pool.name || '');
  mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.userData.castShadow = false;
  return mesh;
}
