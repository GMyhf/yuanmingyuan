// 喷泉铜像材质：铸铜（兽首打磨的红铜色 / 袍身深色包浆 / 鹿犬带铜绿）+ 着色器里的规则錾刻纹。
// 基于 materials/metal.js 的做法（读 aux：x 凹腔 → 锈暗与 AO，y 凸棱 → 磨亮），另读烘焙的：
//   eng.xy = 曲面上的錾刻参数 (φ 横过毛流, ψ 沿毛流)，单位米（名义坐标，见 sculpt/zodiac.js bakeEng）；
//   aux.z  = 类型 × 32 / 255（0 光面，1 短毛，2 长鬃，3 羽枝，4 皱纹）。
// 錾刻纹：沿毛流排成一绺一绺的发束（绺内 4~6 道平行发丝，向绺梢收拢，绺梢压在下一绺上），
// 用屏幕导数做凹凸（无需切线），并按"每像素的发丝数"淡出——近看锐利、远看不闪；凹槽里积暗色。
//   import { zodiacBronze } from '../fountain/bronze.js';
//   const m = zodiacBronze({ color, dark, roughness, wear, patina, engrave: true });
import * as THREE from 'three';
import { proceduralMaterial } from '../core/materials.js';
import { AUX_VERTEX_HEAD, AUX_VERTEX_PRE, AO_HEAD, NOISE_TEX_HEAD, aoUniforms } from '../materials/marble.js';

const ENG_VERTEX_HEAD = /* glsl */`
attribute vec2 eng;
varying vec3 vEng;
varying vec3 vEngP;
`;
// 曲面参数 + 类型；以模型原点为中心的世界坐标（只用来求屏幕导数，数值小、精度够）
const ENG_VERTEX_PRE = /* glsl */`
  vEng = vec3(eng, floor(aux.z * 255.0 / 32.0 + 0.5));
  vEngP = (modelMatrix * vec4(transformed, 1.0)).xyz - modelMatrix[3].xyz;
`;

const HEAD = /* glsl */`
${NOISE_TEX_HEAD}
${AO_HEAD}
uniform vec3 uBase;     // 亮铜色（线性 F0）
uniform vec3 uDark;     // 锈暗色
uniform vec4 uMet;      // x 磨损, y 铜绿, z 粗糙度, w 錾刻深度（m）
uniform vec3 uPatina;
uniform float uEngDbg;  // 调试：1 显示錾刻高度，2 显示可见度
varying vec3 vEng;
varying vec3 vEngP;
float cgEngH;           // 錾刻高度（0 槽底 … 1 绺面）
float cgEngK;           // 錾刻可见度（距离淡出后）
float cgHash1(float n){ return fract(sin(n * 91.7) * 43758.5453); }
/** 錾刻纹高度场：返回 h，k 为可见度（0..1） */
float cgEngrave(vec3 N, out float k) {
  k = 0.0;
  // 屏幕导数放在任何分支之前（非一致控制流里求导是未定义的）
  float a = vEng.x, b = vEng.y;
  float pa = max(abs(dFdx(a)) + abs(dFdy(a)), 1e-7);     // 每像素的参数变化
  float pb = max(abs(dFdx(b)) + abs(dFdy(b)), 1e-7);
  float type = vEng.z;
  if (type < 0.5 || type > 4.5) return 1.0;
  float h, lw, pix;
  if (type > 3.5) {
    // 皱纹：横过"毛流"的细横纹，长短不一
    lw = 0.004; pix = pb;
    float w = sin(b / lw * 6.2832 + 1.2 * sin(a * 70.0));
    h = 0.55 + 0.45 * w * (0.5 + 0.5 * sin(a * 110.0 + b * 25.0));
  } else if (type > 2.5) {
    // 羽枝：羽片内斜向的平行细纹（人字形）
    lw = 0.0026; pix = max(pa, pb);
    float side = sign(fract(a / 0.016) - 0.5);
    h = 0.5 + 0.5 * cos((a * 0.55 * side + b * 0.83) / lw * 6.2832);
  } else {
    float W = type > 1.5 ? 0.016 : 0.009;               // 绺宽
    float nL = type > 1.5 ? 6.0 : 4.0;                  // 绺内发丝数
    float Lk = W * (type > 1.5 ? 5.0 : 2.6);            // 绺长
    float col = floor(a / W);
    float v = fract(b / Lk + cgHash1(col + type * 17.0));
    float u = fract(a / W) - 0.5;
    float wid = 0.5 * (1.0 - 0.42 * v);
    float inL = 1.0 - smoothstep(wid - 0.07, wid, abs(u));
    float ph = u / max(wid, 0.05) * nL * 0.5;
    float strands = 0.5 + 0.5 * cos(6.2832 * ph);
    lw = W / nL; pix = pa;
    // 绺面：根低梢高（梢压在下一绺之上），发丝槽
    h = inL * (0.45 + 0.55 * v) * (0.55 + 0.45 * strands);
  }
  // 可见度：一根发丝 < ~2.5 像素时淡出
  k = 1.0 - smoothstep(0.25, 0.5, pix / lw);
  return h;
}
`;

const COLOR = /* glsl */`
  float cav = clamp(vCgAux.x, 0.0, 1.0), edge = clamp(vCgAux.y, 0.0, 1.0);
  vec3 p = cgP;
  vec4 NA = cgN4(p * 2.6 + cgSeed * 9.0) * 0.6 + cgN4(cgR1 * p * 5.7) * 0.4;
  float n1 = NA.x;
  float n2 = cgN4(p * 14.0).y;
  vec3 c = mix(uBase * 0.82, uBase, n1);
  c *= 0.94 + 0.08 * n2;
  cgEngH = cgEngrave(cgN, cgEngK);
  // 錾刻槽里积暗（远处淡出后仍保留一点"毛面发暗"的平均效果）
  float groove = (1.0 - cgEngH);
  float engDark = mix(0.18, groove * 0.55, cgEngK) * step(0.5, vEng.z) * step(vEng.z, 4.5);
  float tar = clamp(cav * 0.85 + engDark + smoothstep(0.55, 0.8, cgN4(p * 0.9 + 4.0).z) * uMet.x * 0.6, 0.0, 1.0);
  c = mix(c, uDark, tar);
  c = mix(c, uBase * 1.1, edge * 0.5);
  float pv = smoothstep(0.45, 0.7, cgN4(p * 1.7 + 2.0).w + cav * 0.5 + max(cgN.y, 0.0) * 0.2) * uMet.y;
  c = mix(c, uPatina, pv);
  diffuseColor.rgb *= c;
  if (uEngDbg > 0.5) diffuseColor.rgb = uEngDbg > 1.5 ? vec3(cgEngK) : vec3(cgEngH * cgEngK);
`;

const ROUGH = /* glsl */`
  {
    float cav = clamp(vCgAux.x, 0.0, 1.0);
    float n = cgN4(cgP * 5.0).x;
    float pv = smoothstep(0.45, 0.7, cgN4(cgP * 1.7 + 2.0).w + cav * 0.5 + max(cgN.y, 0.0) * 0.2) * uMet.y;
    float eng = (1.0 - cgEngH) * cgEngK * 0.25;
    roughnessFactor = clamp(uMet.z + 0.12 * (n - 0.5) + 0.3 * cav + 0.45 * pv + eng, 0.12, 1.0);
  }
`;

const METAL = /* glsl */`
  {
    float cav = clamp(vCgAux.x, 0.0, 1.0);
    float pv = smoothstep(0.45, 0.7, cgN4(cgP * 1.7 + 2.0).w + cav * 0.5 + max(cgN.y, 0.0) * 0.2) * uMet.y;
    metalnessFactor = clamp(1.0 - pv - cav * 0.35, 0.0, 1.0);
  }
`;

const NORMAL = /* glsl */`
  {
    float dist = length(cameraPosition - cgP);
    float f = 1.0 - smoothstep(4.0, 40.0, dist);
    if (f > 0.0) {
      vec3 q = cgP * 9.0; float d0 = cgN4(q).x;
      vec3 g = vec3(cgN4(q + vec3(0.3,0,0)).x - d0, cgN4(q + vec3(0,0.3,0)).x - d0, cgN4(q + vec3(0,0,0.3)).x - d0) / 0.3;
      cgBump = (g - cgN * dot(g, cgN)) * 0.03 * f;
    }
    // 錾刻纹的凹凸：屏幕导数求表面梯度（Mikkelsen 的 bump 公式）
    vec3 dpx = dFdx(vEngP), dpy = dFdy(vEngP);
    float hx = dFdx(cgEngH), hy = dFdy(cgEngH);
    if (cgEngK > 0.001) {
      vec3 r1 = cross(dpy, cgN), r2 = cross(cgN, dpx);
      float det = dot(dpx, r1);
      if (abs(det) > 1e-14) {
        vec3 grad = (hx * r1 + hy * r2) / det;
        cgBump -= grad * uMet.w * cgEngK;
      }
    }
  }
`;

const AO = /* glsl */`
  cgAO = cgAOVolume(cgP, cgN) * (1.0 - 0.6 * clamp(vCgAux.x, 0.0, 1.0)) * mix(1.0, 1.6, metalnessFactor);
  cgAO *= mix(1.0, 0.75 + 0.25 * cgEngH, cgEngK);
`;

/**
 * @param {object} o color/dark/patinaColor（线性 THREE.Color）、roughness、wear、patina、engrave（錾刻深度 m，0 关闭）
 */
export function zodiacBronze(o = {}) {
  const base = new THREE.Color(o.color ?? new THREE.Color(0.5, 0.26, 0.12));
  const dark = new THREE.Color(o.dark ?? new THREE.Color(0.07, 0.035, 0.018));
  const pat = new THREE.Color(o.patinaColor ?? new THREE.Color(0.16, 0.36, 0.28));
  const uniforms = {
    uBase: { value: new THREE.Vector3(base.r, base.g, base.b) },
    uDark: { value: new THREE.Vector3(dark.r, dark.g, dark.b) },
    uPatina: { value: new THREE.Vector3(pat.r, pat.g, pat.b) },
    uMet: { value: new THREE.Vector4(o.wear ?? 0.5, o.patina ?? 0.05, o.roughness ?? 0.4, o.engrave ?? 0.00035) },
    uEngDbg: { value: o.debug ?? 0 },
    ...aoUniforms(o.ao),
  };
  return proceduralMaterial({
    name: o.name || 'fountainBronze', uniforms,
    params: { color: 0xffffff, metalness: 1, roughness: o.roughness ?? 0.4 },
    vertexHead: AUX_VERTEX_HEAD + ENG_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE + ENG_VERTEX_PRE,
    head: HEAD, color: COLOR, roughness: ROUGH, metalness: METAL, normal: NORMAL, ao: AO,
  });
}
