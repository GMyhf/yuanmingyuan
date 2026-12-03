// 木作油饰：朱红漆（柱、槛框、门窗）、绿漆（廊柱、倒挂楣子）、深色木（室内/阴影里的板）、黑漆、本色木。
// 归属：chinese-arch 代理。其他模块只引用，不修改。
//
//   import { lacquerMaterial } from '../materials/lacquer.js';
//   lacquerMaterial({ color: 'red' })   // 'red' | 'green' | 'dark' | 'black' | 'wood' | 'gold' | 'white' | 'yellow'
//   lacquerMaterial({ color: 'red', vertexColors: true })  // 顶点色再乘一层（同一网格多种漆色）
//
// 世界空间程序化：一麻五灰地仗上的漆面——整体轻微褪色（上部受晒更淡、下部更脏）、细碎龟裂纹、
// 低频色斑、磨亮的棱边（aux.y）、缝隙积灰（aux.x）。反照率按 ART_BIBLE：朱红 ≈ (0.35, 0.05, 0.03)。
import * as THREE from 'three';
import { proceduralMaterial, cached } from '../core/materials.js';
import { AUX_VERTEX_HEAD, AUX_VERTEX_PRE, NOISE_TEX_HEAD, noiseTexture } from './marble.js';

export const LACQUER_COLORS = {
  // 第 6 轮：朱红压回 ART_BIBLE 的深朱（AgX 会把高亮饱和红漂成橙粉，所以明度与 G/B 都收一些；褪色不再提亮偏粉）
  red: { c: [0.30, 0.034, 0.021], rough: 0.46, fade: 1.0 },
  green: { c: [0.035, 0.13, 0.075], rough: 0.45, fade: 0.8 },
  dark: { c: [0.05, 0.03, 0.022], rough: 0.7, fade: 0.2 },
  black: { c: [0.018, 0.016, 0.015], rough: 0.35, fade: 0.4 },
  wood: { c: [0.18, 0.115, 0.075], rough: 0.7, fade: 0.25 },   // 第 6 轮：褪色减弱、偏棕灰（旧木）
  blue: { c: [0.03, 0.07, 0.17], rough: 0.45, fade: 0.8 },
  gold: { c: [0.85, 0.62, 0.30], rough: 0.32, fade: 0.2, metal: 1 },
  // 第 3 轮：白漆（上下天光平坐栏杆等，略带暖灰的铅粉白）
  white: { c: [0.6, 0.58, 0.53], rough: 0.5, fade: 0.35 },
  // 第 5 轮：暖黄漆（石黄 / 土黄，曲桥花栏的棂格；不同于鎏金 gold 的金属感）
  yellow: { c: [0.42, 0.25, 0.055], rough: 0.5, fade: 0.55 },
};

const HEAD = /* glsl */ `
${NOISE_TEX_HEAD}
varying vec4 vCgAux;
uniform vec3 uLCol;
uniform vec4 uLP;   // x 褪色强度, y 粗糙度, z 金属度, w 种子
`;

const COLOR = /* glsl */ `
  float cav = clamp(vCgAux.x, 0.0, 1.0), edge = clamp(vCgAux.y, 0.0, 1.0);
  vec3 p = cgP + uLP.w * 13.0;
  vec4 lo = cgN4(p * 0.55);
  vec4 mid = cgN4(cgR1 * p * 3.1);
  vec4 hi = cgN4(cgR2 * p * 23.0);
  vec3 c = uLCol;
  // 低频色斑与褪色（第 6 轮：原来是提亮 + 偏粉偏橙，日光下整体读成鲑鱼粉；改为略降饱和、略发暗的旧漆色）
  float fade = uLP.x * (0.25 * lo.x + 0.18 * mid.y);
  c = mix(c, c * vec3(0.92, 1.12, 1.1), fade * 0.6);
  c *= 0.9 + 0.16 * lo.y + 0.06 * hi.x;
  // 细碎龟裂：沿木纹方向拉长的高频沟纹
  vec3 q = p * vec3(9.0, 2.5, 9.0);
  float cr = abs(cgN4(q).z - 0.5);
  float crack = smoothstep(0.035, 0.0, cr) * smoothstep(0.35, 0.7, mid.w);
  c *= 1.0 - 0.35 * crack;
  // 缝隙积灰 / 棱边磨亮
  c = mix(c, vec3(0.06, 0.05, 0.045), cav * 0.45);
  c = mix(c, c * 1.22 + vec3(0.006, 0.002, 0.0015), edge * 0.35 * hi.y);
  diffuseColor.rgb *= c;
`;
const ROUGH = /* glsl */ `
  {
    vec3 p = cgP + uLP.w * 13.0;
    float r = uLP.y + 0.16 * (cgN4(p * 1.7).x - 0.5) + 0.12 * clamp(vCgAux.x, 0.0, 1.0);
    roughnessFactor = clamp(r, 0.18, 0.95);
  }
`;
const METAL = /* glsl */ `metalnessFactor = uLP.z;`;
const NORMAL = /* glsl */ `
  {
    vec3 p = (cgP + uLP.w * 13.0) * 18.0;
    vec4 a = cgN4(p), b = cgN4(p + vec3(0.31, 0.17, 0.43));
    cgBump = (vec3(a.x, b.y, a.z) - 0.5) * 0.06;
    cgBump -= cgN * dot(cgBump, cgN);
  }
`;
const AO = /* glsl */ `cgAO = 1.0 - 0.6 * clamp(vCgAux.x, 0.0, 1.0);`;

/**
 * @param {object} o
 * @param {'red'|'green'|'dark'|'black'|'wood'|'blue'|'gold'} [o.color='red']
 * @param {boolean} [o.vertexColors]
 * @param {number} [o.seed]
 * @param {number} [o.side]
 */
export function lacquerMaterial(o = {}) {
  const name = o.color || 'red';
  const key = `lacquer:${name}:${o.vertexColors ? 1 : 0}:${o.seed ?? 0}:${o.side ?? 0}`;
  return cached(key, () => {
    const C = LACQUER_COLORS[name] || LACQUER_COLORS.red;
    const m = proceduralMaterial({
      name: 'lacquer-' + name,
      params: { color: 0xffffff, roughness: C.rough, metalness: C.metal || 0, vertexColors: !!o.vertexColors, side: o.side ?? THREE.FrontSide },
      uniforms: {
        uLCol: { value: new THREE.Vector3(...C.c) },
        uLP: { value: new THREE.Vector4(C.fade, C.rough, C.metal || 0, o.seed ?? 0) },
        uNoise3D: { value: noiseTexture() },
      },
      vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
      head: HEAD, color: COLOR, roughness: ROUGH, metalness: METAL, normal: NORMAL, ao: AO,
    });
    return m;
  });
}
