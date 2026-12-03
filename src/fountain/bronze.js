// 喷泉铜像材质：铸铜（兽首打磨的红铜色 / 袍身深色包浆 / 鹿犬带铜绿）+ 着色器里的规则錾刻纹。
// 基于 materials/metal.js 的做法（读 aux：x 凹腔 → 锈暗与 AO，y 凸棱 → 磨亮），另读烘焙的：
//   flw.xyz = 逐顶点毛流方向（名义坐标，见 sculpt/zodiac.js bakeEng）；
//   aux.z  = 类型 × 32 / 255（0 光面，1 短毛，2 长鬃，3 羽枝，4 皱纹）。
// 錾刻纹（v6，稀疏卷积）：在三维抖动格点上撒一绺一绺的发束，每绺沿本像素的毛流排布（绺内 4~8 道平行
// 发丝，向绺梢收拢，绺梢压在下一绺上），没有全局参数化，所以没有接缝；用屏幕导数做凹凸（无需切线），
// 按"每像素的发丝数 / 绺宽"分两级淡出——近看锐利、远看不闪；凹槽里积暗色。
//   import { zodiacBronze } from '../fountain/bronze.js';
//   const m = zodiacBronze({ color, dark, roughness, wear, patina, engrave: true });
import * as THREE from 'three';
import { proceduralMaterial } from '../core/materials.js';
import { AUX_VERTEX_HEAD, AUX_VERTEX_PRE, AO_HEAD, NOISE_TEX_HEAD, aoUniforms } from '../materials/marble.js';

const ENG_VERTEX_HEAD = /* glsl */`
attribute vec4 flw;
varying vec3 vFlw;
varying vec3 vEngP;
varying float vEngS;
flat varying float vEngT;   // v9：类型不插值（相邻类型之间插值会冒出第三种类型的一小块"补丁"）
`;
// 毛流（转到世界朝向）+ 类型；以模型原点为中心的世界坐标（数值小、精度够），模型缩放
const ENG_VERTEX_PRE = /* glsl */`
  vFlw = mat3(modelMatrix) * flw.xyz;
  vEngT = floor(aux.z * 255.0 / 32.0 + 0.5);
  vEngP = (modelMatrix * vec4(transformed, 1.0)).xyz - modelMatrix[3].xyz;
  vEngS = length(modelMatrix[0].xyz);
`;

const HEAD = /* glsl */`
${NOISE_TEX_HEAD}
${AO_HEAD}
uniform vec3 uBase;     // 亮铜色（线性 F0）
uniform vec3 uDark;     // 锈暗色
uniform vec4 uMet;      // x 磨损, y 铜绿, z 粗糙度, w 錾刻深度（m）
uniform vec3 uPatina;
uniform float uEngDbg;  // 调试：1 显示錾刻高度，2 显示可见度
varying vec3 vFlw;
varying vec3 vEngP;
varying float vEngS;
flat varying float vEngT;
float cgEngH;           // 錾刻高度（0 槽底 … 1 绺面）
float cgEngK;           // 錾刻可见度（距离淡出后）
vec3 cgEngHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
/**
 * v8：连续的錾刻发丝——相量噪声（phasor noise）。每个格点一个沿毛流拉长的 Gabor 核，相位 = 2π·F·(横向位移) + 随机相位；
 * 取复数和的辐角得到条纹：方向一律取本像素的毛流，所以发丝跨格连续、没有接缝，只有自然的分岔与汇合。返回 0..1（0 为槽底）。
 */
float cgStrands(vec3 p, vec3 f, vec3 a, float F) {
  float C2 = 2.2 / F;
  vec3 cell = floor(p / C2);
  vec2 acc = vec2(0.0);
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) for (int l = -1; l <= 1; l++) {
    vec3 cc = cell + vec3(float(i), float(j), float(l));
    vec3 hh = cgEngHash(cc + 41.3);
    vec3 d = p - (cc + hh) * C2;
    float u = dot(d, a), v = dot(d, f);
    float g = exp(-(u * u + v * v * 0.2) / (C2 * C2 * 0.45));
    float ph = 6.2832 * (F * u + hh.z);
    acc += g * vec2(cos(ph), sin(ph));
  }
  float s = 0.5 + 0.5 * sin(atan(acc.y, acc.x + 1e-6));
  return smoothstep(0.05, 0.42, s);
}
/**
 * 錾刻纹高度场（稀疏卷积）：在名义坐标的三维抖动格点上撒"绺"，每绺沿本像素的毛流 f 排布——
 * 绺根低、绺梢高（梢压在下一绺上），宽度向梢收拢，绺内 nS 道平行发丝；几绺重叠时取最高者。
 * 只用相对格点的小位移，没有全局参数，所以没有接缝；格点以模型为参照，随像移动。
 * 返回 h（0 槽底 … 1 绺面），k 为可见度（0..1）。
 */
float cgEngrave(vec3 N, out float k) {
  k = 0.0;
  vec3 p = vEngP / max(vEngS, 1e-4);
  float pix = length(fwidth(p));        // 每像素的名义长度（导数放在分支之前）
  float type = vEngT;
  if (type < 0.5 || type > 4.5) return 1.0;
  vec3 f = vFlw - N * dot(vFlw, N);
  float fl = length(f);
  f = fl > 1e-3 ? f / fl : normalize(cross(N, vec3(0.0, 0.0, 1.0)) + vec3(1e-4));
  vec3 a = cross(N, f);
  float W, L, nS;
  if (type < 1.5) { W = 0.02; L = 0.045; nS = 5.0; }         // 短毛（绺只做成组的起伏，发丝由 cgStrands 连续刻出）
  else if (type < 2.5) { W = 0.024; L = 0.08; nS = 6.0; }    // 长鬃
  else if (type < 3.5) { W = 0.018; L = 0.026; nS = 8.0; }   // 羽枝
  else { W = 0.028; L = 0.012; nS = 1.0; }                   // 皱纹
  float C = max(W, L) * 0.55;
  vec3 cell = floor(p / C);
  float top = -1.0, tx = 0.0, tt = 0.0, tu = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) for (int l = -1; l <= 1; l++) {
    vec3 cc = cell + vec3(float(i), float(j), float(l));
    vec3 hh = cgEngHash(cc + type * 17.0);
    vec3 d = p - (cc + hh) * C;
    float u = dot(d, a), v = dot(d, f);
    // 每绺略有偏转与长短（不像复制粘贴）；v8 偏转减小，长短按 3×3 格的组取值——相邻几绺成组、有节奏
    vec3 hg = cgEngHash(floor(cc / 3.0) + type * 5.0 + 0.5);
    float rot = (hh.z - 0.5) * 0.1;
    float u2 = u * cos(rot) - v * sin(rot), v2 = u * sin(rot) + v * cos(rot);
    float Lk = L * (0.75 + 0.5 * mix(hh.x, hg.x, 0.7));
    float t = v2 / Lk + 0.5;
    if (t < 0.0 || t > 1.0) continue;
    float wid = 0.5 * W * (1.0 - 0.55 * t * t) * (0.8 + 0.4 * hh.y);
    float x = u2 / wid;
    if (abs(x) > 1.0) continue;
    float hl = type > 3.5 ? (1.0 - x * x) * exp(-pow((t - 0.5) * 3.5, 2.0)) : (0.35 + 0.65 * t) * sqrt(1.0 - x * x);
    if (hl > top) { top = hl; tx = x; tt = t; tu = u2; }
  }
  // 可见度：绺的轮廓 < ~3 像素淡出；发丝 < ~2.5 像素淡出
  float kL = 1.0 - smoothstep(0.12, 0.35, pix / W);
  float kS = 1.0 - smoothstep(0.3, 0.6, pix * nS / W);
  k = kL;
  if (type > 3.5) {
    // v9 皱纹（类型 4）：沿毛流方向的连续浅刻线（口鼻、面部横纹），用低频噪声把线断成长短不一的几段
    float Fw = 1.0 / 0.0055;
    float kW = 1.0 - smoothstep(0.25, 0.5, pix * Fw);
    if (kW < 0.001) return 1.0;
    float sw = cgStrands(p * vec3(1.0), f, a, Fw);
    float seg = smoothstep(0.35, 0.7, cgN4(p * 55.0 + 3.1).x);
    return 1.0 - (1.0 - sw) * seg * kW * 0.5;
  }
  if (type < 2.5) {
    // 短毛 / 长鬃：成组的绺（起伏）+ 连续的发丝刻线
    float F = type < 1.5 ? 1.0 / 0.0032 : 1.0 / 0.0038;
    float kF = 1.0 - smoothstep(0.25, 0.5, pix * F);
    float sh = kF > 0.001 ? cgStrands(p, f, a, F) : 0.5;
    float lock = top < 0.0 ? 0.12 : 0.3 + 0.7 * top;
    return lock * mix(1.0, 0.35 + 0.65 * sh, kF);
  }
  if (top < 0.0) return 0.0;                                  // 羽片之间的槽
  // v9 羽枝（类型 3）：连续的斜向羽枝刻线——羽轴两侧各一组与毛流成 ±40° 的相量噪声条纹，跨格连续、
  // 不再是每片羽一组孤立的人字纹；羽轴处两组条纹平滑交接，羽轴本身是一道细脊
  float Fb = 1.0 / 0.0024;
  float kB = 1.0 - smoothstep(0.25, 0.5, pix * Fb);
  float st = 0.5;
  if (kB > 0.001) {
    vec3 f1 = normalize(f * 0.766 + a * 0.643), f2 = normalize(f * 0.766 - a * 0.643);
    float s1 = cgStrands(p, f1, cross(N, f1), Fb), s2 = cgStrands(p, f2, cross(N, f2), Fb);
    st = mix(s2, s1, smoothstep(-0.12, 0.12, tx));
  }
  st = min(st, smoothstep(0.04, 0.12, abs(tx)) * 0.6 + 0.4);  // 羽轴
  return top * mix(1.0, 0.62 + 0.38 * st, kB * kL);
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
  float engDark = mix(0.12, groove * 0.5, cgEngK) * step(0.5, vEngT) * step(vEngT, 4.5);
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
