// 砖石墙面与铺地：青砖（干摆/丝缝）、红墙（宫墙红灰抹面）、粉墙（白灰）、虎皮石墙、方砖/条砖铺地、卵石花街。
// 归属：chinese-arch 代理。其他模块只引用，不修改。
//
//   import { brickMaterial } from '../materials/brick.js';
//   brickMaterial({ variant: 'grey' })    // 青砖墙（世界空间砌缝：竖直面按墙面方向自动对齐）
//   brickMaterial({ variant: 'red' })     // 宫墙红（抹灰，底部返碱泛白）
//   brickMaterial({ variant: 'white' })   // 粉墙
//   brickMaterial({ variant: 'tiger' })   // 虎皮石墙（不规则石块 + 白灰勾缝）
//   brickMaterial({ variant: 'paving' })  // 方砖铺地（水平面 0.5 m 方砖，错缝）
//   brickMaterial({ variant: 'path' })    // 条砖甬路（人字/斜纹不做，直缝错砌）
//   brickMaterial({ variant: 'pebble' })  // 卵石花街
// 竖直面：沿墙方向的水平坐标 = dot(P.xz, 墙面切向)，所以任意朝向的墙砌缝都正确；水平面用 P.xz。
// 可选 uv：如果几何写了 uv（米制，沿路线方向），aux.w = 1 时铺地用 uv 对齐路线方向。
import * as THREE from 'three';
import { proceduralMaterial, cached } from '../core/materials.js';
import { AUX_VERTEX_HEAD, AUX_VERTEX_PRE, NOISE_TEX_HEAD, noiseTexture } from './marble.js';

const V = {
  grey: { id: 0, c: [0.16, 0.17, 0.17], mortar: [0.42, 0.42, 0.40], rough: 0.88, course: 0.09, len: 0.30 },
  // 第 6 轮：宫墙红往赭红、低明度收（原 0.34/0.075/0.045 在日光 + AgX 下读成鲑鱼粉，director §8 镜头 1、11）
  red: { id: 1, c: [0.19, 0.046, 0.028], mortar: [0, 0, 0], rough: 0.88 },
  white: { id: 2, c: [0.66, 0.65, 0.62], mortar: [0, 0, 0], rough: 0.9 },
  tiger: { id: 3, c: [0.30, 0.26, 0.21], mortar: [0.62, 0.61, 0.58], rough: 0.9 },
  paving: { id: 4, c: [0.20, 0.205, 0.20], mortar: [0.33, 0.32, 0.30], rough: 0.85, len: 0.55 },
  path: { id: 5, c: [0.21, 0.215, 0.21], mortar: [0.34, 0.33, 0.31], rough: 0.86, len: 0.30 },
  pebble: { id: 6, c: [0.30, 0.29, 0.27], mortar: [0.22, 0.21, 0.19], rough: 0.8, len: 0.06 },
};

const VHEAD = AUX_VERTEX_HEAD + /* glsl */ `varying vec2 vCnUv;`;
const VPRE = AUX_VERTEX_PRE + /* glsl */ `vCnUv = uv;`;

const HEAD = /* glsl */ `
${NOISE_TEX_HEAD}
varying vec4 vCgAux;
varying vec2 vCnUv;
uniform vec3 uBC, uMC;
uniform vec4 uBP;   // x 变体, y 皮高, z 砖长, w 种子
float cnBRough;
float cnBH;         // 浮雕高度（法线用）
// 砌体图案：返回 (砖内距离缝的最小距离, 砖 id hash)
vec2 cnBond(vec2 q, float L, float H){
  float row = floor(q.y / H);
  float x = q.x / L + 0.5 * mod(row, 2.0);
  float colI = floor(x);
  vec2 f = vec2(fract(x) * L, fract(q.y / H) * H);
  float d = min(min(f.x, L - f.x), min(f.y, H - f.y));
  return vec2(d, cgHash12(vec2(colI, row)));
}
`;

const COLOR = /* glsl */ `
  float vid = uBP.x;
  vec3 N = cgN;
  bool horiz = abs(N.y) > 0.7;
  vec2 q;
  if (horiz) q = (vCgAux.w > 0.5) ? vCnUv : cgP.xz;
  else { vec2 t = normalize(vec2(-N.z, N.x) + 1e-5); q = vec2(dot(cgP.xz, t), cgP.y); }
  q += uBP.w * 3.7;
  vec3 p = cgP + uBP.w * 5.0;
  vec4 lo = cgN4(p * 0.3), mi = cgN4(cgR1 * p * 2.1), hi = cgN4(cgR2 * p * 17.0);
  vec3 c = uBC;
  cnBRough = 0.86;
  cnBH = 0.0;
  if (vid < 0.5 || (vid > 3.5 && vid < 5.5)) {
    // 青砖 / 方砖 / 条砖
    float L = uBP.z, H = vid < 0.5 ? uBP.y : uBP.z * (vid > 4.5 ? 0.5 : 1.0);
    vec2 b = cnBond(q, L, H);
    float joint = vid < 0.5 ? 0.006 : 0.004;
    float m = 1.0 - smoothstep(joint, joint + 0.006, b.x);
    vec3 bc = c * (0.8 + 0.4 * b.y) * (0.9 + 0.2 * lo.x);
    bc = mix(bc, bc * vec3(1.06, 1.0, 0.94), step(0.8, cgHash11(b.y * 91.0)));
    bc *= 0.94 + 0.12 * hi.x;
    c = mix(bc, uMC * (0.85 + 0.2 * mi.x), m);
    cnBH = -m;
    cnBRough = 0.84 + 0.1 * m;
    // 墙脚返碱泛白 + 青苔
    if (!horiz) {
      float base = 1.0 - smoothstep(0.0, 0.7 + 0.4 * lo.y, cgO.y - vCgAux.z);
      c = mix(c, vec3(0.32, 0.31, 0.28), base * 0.25 * mi.z);
      c = mix(c, vec3(0.05, 0.08, 0.03), base * smoothstep(0.55, 0.8, lo.w) * 0.4);
    } else {
      // 铺地：缝里的土与苔
      c = mix(c, vec3(0.09, 0.10, 0.05), m * smoothstep(0.5, 0.8, lo.z) * 0.6);
      c *= 0.92 + 0.12 * smoothstep(0.3, 0.7, mi.w);
    }
  } else if (vid < 1.5) {
    // 宫墙红：抹灰面，色斑、雨渍、墙脚泛白
    c *= 0.86 + 0.22 * lo.x + 0.06 * hi.y;
    float drip = cgN4(vec3(q.x * 3.0, q.y * 0.25, 1.0)).x;
    c = mix(c, c * 0.72, smoothstep(0.55, 0.85, drip) * 0.5);
    float base = 1.0 - smoothstep(0.0, 1.0 + 0.5 * lo.y, cgO.y - vCgAux.z);
    c = mix(c, vec3(0.42, 0.30, 0.26), base * 0.3 * mi.x);
    cnBRough = 0.86;
  } else if (vid < 2.5) {
    // 粉墙
    c *= 0.9 + 0.12 * lo.x + 0.04 * hi.y;
    float drip = cgN4(vec3(q.x * 2.0, q.y * 0.2, 3.0)).x;
    c = mix(c, c * vec3(0.78, 0.78, 0.74), smoothstep(0.5, 0.9, drip) * 0.6);
    float base = 1.0 - smoothstep(0.0, 0.9 + 0.5 * lo.y, cgO.y - vCgAux.z);
    c = mix(c, vec3(0.28, 0.29, 0.24), base * 0.45 * mi.x);
    cnBRough = 0.92;
  } else if (vid < 3.5) {
    // 虎皮石：Voronoi 石块 + 白灰勾缝
    vec3 vr = cgVoronoi2(q * 2.4);
    float edge = vr.y - vr.x;
    float m = 1.0 - smoothstep(0.04, 0.1, edge);
    vec3 sc = c * (0.6 + 0.8 * vr.z);
    sc = mix(sc, sc * vec3(1.25, 1.05, 0.8), step(0.6, cgHash11(vr.z * 53.0)) * 0.6);
    sc *= 0.85 + 0.3 * hi.x;
    c = mix(sc, uMC, m);
    cnBH = -m + 0.4 * smoothstep(0.1, 0.4, edge);
    cnBRough = 0.9;
  } else {
    // 卵石花街：小卵石密排，图案框用砖条（几何负责），这里只做卵石
    vec3 vr = cgVoronoi2(q * 14.0);
    float r = vr.x;
    float stone = 1.0 - smoothstep(0.25, 0.42, r);
    vec3 sc = mix(vec3(0.42, 0.40, 0.36), vec3(0.16, 0.16, 0.17), step(0.55, vr.z));
    sc = mix(sc, vec3(0.45, 0.33, 0.22), step(0.85, vr.z));
    c = mix(uMC * (0.8 + 0.3 * lo.x), sc * (0.85 + 0.3 * hi.x), stone);
    cnBH = stone * (1.0 - r * 2.0);
    cnBRough = mix(0.9, 0.55, stone);
  }
  c = mix(c, vec3(0.04), clamp(vCgAux.x, 0.0, 1.0) * 0.5);
  diffuseColor.rgb *= c;
`;
const ROUGH = /* glsl */ `roughnessFactor = cnBRough;`;
const NORMAL = /* glsl */ `
  {
    float dist = length(cameraPosition - cgP);
    float k = (1.0 - smoothstep(15.0, 80.0, dist)) * 0.35;
    vec3 dx = dFdx(cgP), dy = dFdy(cgP);
    float hx = dFdx(cnBH), hy = dFdy(cnBH);
    vec3 r1 = cross(dy, cgN), r2 = cross(cgN, dx);
    float det = dot(dx, r1);
    vec3 grad = (hx * r1 + hy * r2) / (abs(det) > 1e-12 ? det : 1e-12);
    vec3 n = -grad * 0.003 * k;
    vec4 mi = cgN4(cgP * 23.0);
    n += (mi.xyz - 0.5) * 0.1;
    cgBump = clamp(n - cgN * dot(n, cgN), -0.6, 0.6);
  }
`;
const AO = /* glsl */ `cgAO = (1.0 - 0.6 * clamp(vCgAux.x, 0.0, 1.0)) * (1.0 + 0.3 * min(cnBH, 0.0));`;

/**
 * @param {object} o
 * @param {'grey'|'red'|'white'|'tiger'|'paving'|'path'|'pebble'} [o.variant='grey']
 * @param {number} [o.seed]
 * @param {number|string} [o.tint] 乘在底色上
 */
export function brickMaterial(o = {}) {
  const vname = o.variant || 'grey';
  const key = `brick:${vname}:${o.seed ?? 0}:${o.tint ?? ''}`;
  return cached(key, () => {
    const P = V[vname] || V.grey;
    const tint = new THREE.Color(o.tint ?? 0xffffff);
    const c = [P.c[0] * tint.r, P.c[1] * tint.g, P.c[2] * tint.b];
    const m = proceduralMaterial({
      name: 'brick-' + vname,
      params: { color: 0xffffff, roughness: P.rough, metalness: 0 },
      uniforms: {
        uBC: { value: new THREE.Vector3(...c) },
        uMC: { value: new THREE.Vector3(...P.mortar) },
        uBP: { value: new THREE.Vector4(P.id, P.course ?? 0.09, P.len ?? 0.3, o.seed ?? 0) },
        uNoise3D: { value: noiseTexture() },
      },
      vertexHead: VHEAD, vertexPre: VPRE,
      head: HEAD, color: COLOR, roughness: ROUGH, normal: NORMAL, ao: AO,
    });
    // aux.z = 网格局部坐标里的地面高度（墙脚泛碱/青苔用）；合并几何时平移量要加到 aux.z 上
    m.userData.auxZGround = true;
    return m;
  });
}
