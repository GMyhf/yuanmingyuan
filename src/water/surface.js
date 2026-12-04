// 圆明园静水面（后湖、前湖、福海、河道、长春园水系、方河）。
// 改写自 athenaion src/water/surface.js（MIT，见 NOTICE）：去掉了河流流场、瀑布冲击、激流、礁石、泡沫，
// 保留并重新调校了：
//  1. "吸收"pass（乘法混合）：先画好的湖底地形乘以水柱的逐通道透射率（Beer–Lambert，视线 + 阳光路径）
//     → 近岸变浅变清、深处墨绿，岸线天然无缝。
//  2. "表面"pass（预乘混合，受光 MeshPhysical + 级联阴影）：水体内散射（墨绿—青灰）、FFT 细波纹（LEAN
//     方差 → 远处粗糙度/倒影竖向拖影）、风吹的波纹斑块（猫爪风）与平滑无风带、平面反射（倒影里的物体
//     有正确的空气透视）、太阳 GGX 高光，以及预乘大气。
// 另导出 createPoolWater(opts)：西洋楼喷泉池等任意水位的小水面（无平面反射，用天空 IBL 反射）。
import * as THREE from 'three';
import { proceduralMaterial } from '../core/materials.js';
import { atmoUniforms } from '../core/atmosphere.js';
import { ATMO_GLSL } from '../core/atmosphere.js';
import { NOISE_GLSL } from '../core/glsl.js';
import { hashString } from '../core/rng.js';
import { SKY } from '../core/sky.js';
import { PlanarReflection, ALL_WATER } from './reflection.js';

// ------------------------------------------------------------------ 公共 GLSL
export const WATER_COMMON_GLSL = /* glsl */`
uniform sampler2D tHNear; uniform vec4 uHNearB;
uniform sampler2D tHFar; uniform vec4 uHFarB;
uniform float uLevel;
uniform float uPoolDepth;   // > 0：小水池，水深为常数（不查地形）
uniform vec3 uAbsorb;
float wInBounds(vec2 uv){ vec2 e = min(uv, 1.0 - uv); return smoothstep(0.0, 0.004, min(e.x, e.y)); }
// 水下地形高度（捕获的网格），bias = 纹理 LOD 偏移（模糊）
float wTerrainH(vec2 xz, float bias){
  if (uPoolDepth > 0.0) return uLevel - uPoolDepth;
  vec2 un = (xz - uHNearB.xy) / (uHNearB.zw - uHNearB.xy);
  vec2 uf = (xz - uHFarB.xy) / (uHFarB.zw - uHFarB.xy);
  float hn = texture(tHNear, un, bias).r;
  float hf = texture(tHFar, uf, bias).r;
  float h = mix(-6.0, hf, wInBounds(uf));
  return mix(h, hn, wInBounds(un));
}
// 湖水含藻、含泥：浑浊度随位置缓慢变化（大片水色不均匀，避免一张纯色板）
float wTurbid(vec2 xz){
  float n = cgVnoise2(xz * 0.004 + 1.7) * 0.6 + cgVnoise2(xz * 0.013 + 4.1) * 0.4;
  return 0.8 + 0.6 * n;
}
// 视线方向余弦 cv、阳光余弦 ls 下水柱对湖底的透射率
vec3 wBedTransmittance(float depth, float cv, float ls){
  float ct = sqrt(max(0.0, 1.0 - (1.0 - cv * cv) / 1.777));
  float cs = sqrt(max(0.0, 1.0 - (1.0 - ls * ls) / 1.777));
  vec3 T = exp(-uAbsorb * depth * (1.0 / max(ct, 0.05) + 1.0 / max(cs, 0.2)));
  // 湖底的湿泥与藻膜：更暗、偏橄榄绿（前 30 cm 内逐渐出现）
  // r5：浅水台（蓬岛岸外、金水河）在 4K 下透出成片亮绿水底——湿泥再压暗，并把透射的绿色去饱和一部分
  vec3 wet = mix(vec3(1.0), vec3(0.27, 0.30, 0.245), smoothstep(0.0, 0.35, depth));
  T = mix(T, vec3(dot(T, vec3(0.3, 0.45, 0.25))), 0.4 * smoothstep(0.1, 0.6, depth));
  // r6：悬浮泥沙（不分通道的额外消光，0.6 m 以下起作用）。福海 1–1.8 m 深的湖底在镜头 5 的 32° 俯角下
  // 透出一片亮玉绿（像泳池，lookdev r5）；真实的湖水过了岸边浅带就看不到底，只剩墨绿水体
  T *= exp(-0.85 * max(depth - 0.6, 0.0) * (1.0 / max(cv, 0.25)));
  return T * wet;
}
`;

const SURF_HEAD = /* glsl */`
${ATMO_GLSL}
${WATER_COMMON_GLSL}
uniform float uTime;
uniform sampler2D tWaves;
uniform vec4 uWaveScale; uniform vec4 uWaveAmp; uniform vec4 uWaveAng;
uniform sampler2D tRefl; uniform sampler2D tReflDepth;
uniform mat4 uReflMatrix; uniform mat4 uReflInvVP; uniform float uReflOn; uniform float uReflPix; uniform vec2 uReflSize;
uniform vec3 uScatter;
uniform vec3 uScatter2;
uniform float uDebug;
uniform float uEnvBoost;
uniform vec3 uSkyRefl;
uniform float uFrameW;
uniform float uReflGain;
uniform float uReflSmear; uniform float uReflLod;
uniform vec2 uWind;        // 风向（单位向量），猫爪风斑块沿它漂移
uniform float uCalm;       // 无风带比例（0..1）
uniform vec3 uSunIrrW;     // r6：太阳辐照（= SKY.uSunIrr）
uniform float uBodyUnshadow; // r6：水体散射里不受投影遮挡的份额

uniform sampler2D tLotus; uniform vec4 uLotusB;
uniform float uNearW;      // 第 7 轮：近景镜头（12 起）= 1，打开近处细节（毛细波纹、浮萍）；镜头 1–11 = 0，画面不变

vec3 wSkyT; vec3 wN; float wVar; vec3 wRefl; float wReflW; vec3 wTbed; float wRough;
float wLeaf; vec3 wLeafCol; vec3 wLeafN;

// 浮叶（荷叶贴水）：在荷花遮罩内按 0.8 m 胞格散布圆叶，3×3 邻域取最上层的一片。
// pxw = 像素在水面上的尺寸（米）：叶缘按它抗锯齿；远到一片叶不足一像素时退化为平均覆盖率。
float wLotusMask(vec2 xz){
  vec2 lu = (xz - uLotusB.xy) / (uLotusB.zw - uLotusB.xy);
  return texture(tLotus, lu).r * wInBounds(lu);
}
void wLotus(vec2 xz, float pxw){
  wLeaf = 0.0; wLeafN = vec3(0.0, 1.0, 0.0); wLeafCol = vec3(0.0);
  float m = wLotusMask(xz);
  if (m < 0.01) return;
  const float C = 0.85;
  vec2 gi = floor(xz / C);
  float best = -1.0; float bestR = 0.0; vec2 bestD = vec2(0.0); float bestS = 0.0; float bestEdge = 1.0;
  float covSum = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = gi + vec2(float(i), float(j));
    float pres = cgHash12(c + 31.7);
    if (pres > m * 1.25) continue;
    vec2 h = cgHash22(c);
    vec2 ctr = (c + 0.15 + 0.7 * h) * C;
    float r = mix(0.24, 0.48, cgHash12(c + 7.3)) * mix(0.7, 1.0, m);
    vec2 d = xz - ctr;
    float rr = length(d);
    if (rr > r * 1.1 + pxw) continue;
    float ang = atan(d.y, d.x);
    vec2 dn = d / max(rr, 1e-4);
    float edge = r * (1.0 + 0.05 * (cgVnoise2(dn * 2.2 + h * 37.0) - 0.5) + 0.03 * (cgVnoise2(dn * 6.0 + h * 11.0) - 0.5));
    float cov = 1.0 - smoothstep(edge - pxw * 0.7, edge + pxw * 0.7, rr);
    covSum += cov * 0.6;
    float z = cgHash12(c + 3.1);
    if (cov > 0.02 && z > best) { best = z; bestR = rr / edge; bestD = d; bestS = cgHash12(c + 11.9); bestEdge = cov; }
  }
  // 远处：叶片小于像素时改用期望覆盖率（遮罩 × 0.88），避免稀疏闪烁的斑点
  float far = smoothstep(0.06, 0.3, pxw);
  // r5：远处覆盖率的边缘按 1–3 m 的噪声打碎（远看是一丛丛荷叶，不是边缘光滑的贴片）
  float covFar = smoothstep(0.05, 0.5, m + 0.26 * (cgVnoise2(xz * 0.3 + 4.1) - 0.5) * (1.0 - smoothstep(0.6, 2.0, pxw)) + 0.18 * (cgVnoise2(xz * 0.08 + 1.3) - 0.5)) * (0.7 + 0.2 * cgVnoise2(xz * 0.21 + 3.7));
  if (best < 0.0) { bestR = 0.5; bestS = cgHash12(floor(xz * 0.7)); bestEdge = 0.0; }
  wLeaf = mix(bestEdge, covFar, far);
  if (wLeaf <= 0.0) return;
  float an = atan(bestD.y, bestD.x);
  float nv = 19.0;
  float vein = 1.0 - smoothstep(0.0, 0.09 + 0.05 * bestR, abs(fract(an / 6.2832 * nv + bestS) - 0.5) * 2.0 * (0.6 + bestR));
  vein *= smoothstep(0.06, 0.25, bestR) * (1.0 - far);
  vec3 base = mix(vec3(0.028, 0.072, 0.022), vec3(0.050, 0.105, 0.030), bestS);
  base *= 0.85 + 0.3 * cgVnoise2(xz * 3.0 + bestS * 17.0);
  base = mix(base, vec3(0.11, 0.13, 0.06), (1.0 - smoothstep(0.03, 0.12, bestR)) * 0.8);
  base = mix(base, base * 1.3, vein * 0.5);
  // 少数老叶：叶缘焦黄
  base = mix(base, vec3(0.10, 0.09, 0.04), step(0.94, fract(bestS * 7.31)) * smoothstep(0.8, 1.0, bestR));
  // 叶缘微微上卷，呈一圈稍暗的湿边
  base *= 1.0 - 0.25 * smoothstep(0.88, 1.0, bestR);
  wLeafCol = base * 0.8;
  // r5：远处（叶片小于像素）的浮叶层压暗并按 2–6 m 斑驳，与立叶的深绿一致，不再像一层浅绿薄膜
  wLeafCol *= mix(1.0, 0.72 + 0.35 * cgVnoise2(xz * 0.45 + 6.1), far);
  float curl = 0.35 * smoothstep(0.82, 1.0, bestR) * (1.0 - far);
  vec2 dir = bestD / max(length(bestD), 1e-4);
  wLeafN = normalize(vec3(-dir.x * curl, 1.0, -dir.y * curl));
}

vec3 wOct(vec2 p, float scale, float ang, float amp){
  float c = cos(ang), s = sin(ang);
  vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y) / scale;
  vec4 w = texture(tWaves, q);
  vec2 g = vec2(c * w.x + s * w.y, -s * w.x + c * w.y) * amp;
  float v = max(0.0, 0.5 * (w.z + w.w - w.x * w.x - w.y * w.y)) * amp * amp;
  return vec3(g, v);
}
// FFT 波纹的 4 个八度；amp4 = 各八度斜率幅度
vec3 wWaves(vec2 p, vec4 amp4){
  // 最大八度做域扭曲，高空俯瞰时看不出平铺网格
  vec2 wq = p * 0.0125;
  vec2 warp = vec2(cgVnoise2(wq), cgVnoise2(wq + 5.3)) * 28.0;
  vec3 r = wOct(p + warp, uWaveScale.x, uWaveAng.x, amp4.x);
  r += wOct(p + vec2(13.7, 5.1), uWaveScale.y, uWaveAng.y, amp4.y);
  r += wOct(p + vec2(3.3, 17.9), uWaveScale.z, uWaveAng.z, amp4.z);
  r += wOct(p + vec2(7.9, 1.3), uWaveScale.w, uWaveAng.w, amp4.w);
  return r;
}
`;

const SURF_COLOR = /* glsl */`
  vec3 P = vec3(cgP.x, uLevel, cgP.z);
  vec3 V = cgV;
  float hT = wTerrainH(P.xz, 0.0);
  float depth = max(0.0, uLevel - hT);
  float depthSoft = max(0.0, uLevel - wTerrainH(P.xz, 2.5));
  float turbid = wTurbid(P.xz);
  float pxw = max(length(dFdx(P.xz)), length(dFdy(P.xz)));
  wLotus(P.xz, pxw);
  float lotusCalm = wLotusMask(P.xz);
  // ---- 风：大片的猫爪风（细碎波纹）与平滑如镜的无风带，斑块随风缓慢漂移
  vec2 wd = uWind * uTime;
  float slick = cgVnoise2((P.xz - wd * 0.6) * 0.0075 + 3.1) * 0.6 + cgVnoise2((P.xz - wd * 0.9) * 0.021 + 7.7) * 0.4;
  float gust = smoothstep(uCalm - 0.1, uCalm + 0.16, slick);
  // 近岸、浅水处受遮蔽（岸树挡风），开阔水面波纹更多
  float shelter = mix(0.35, 1.0, smoothstep(0.0, 1.6, depthSoft));
  vec4 amp = uWaveAmp * shelter * (1.0 - 0.75 * smoothstep(0.1, 0.6, lotusCalm));
  amp.xy *= mix(0.2, 1.0, gust);
  amp.zw *= mix(0.06, 1.25, gust);
  amp.x *= mix(1.0, 1.5, smoothstep(1.5, 2.2, depthSoft));
  // ---- 波纹（两相位交替，随风缓慢平移）
  const float TP = 6.0;
  float ph0 = fract(uTime / TP), ph1 = fract(uTime / TP + 0.5);
  float b0 = 1.0 - abs(2.0 * ph0 - 1.0), b1 = 1.0 - b0;
  vec2 drift = uWind * 0.12;
  vec2 o0 = drift * (ph0 - 0.5) * TP, o1 = drift * (ph1 - 0.5) * TP;
  vec3 w0 = wWaves(P.xz - o0, amp);
  vec3 w1 = wWaves(P.xz - o1 + vec2(37.3, 11.9), amp);
  float bn = inversesqrt(b0 * b0 + b1 * b1);
  vec2 slope = (w0.xy * b0 + w1.xy * b1) * bn;
  wVar = (w0.z * b0 + w1.z * b1);
  wN = normalize(vec3(-slope.x, 1.0, -slope.y));
  // ---- 第 7 轮近景：毛细波纹（3–8 cm，风斑里更多）与荷丛间的浮萍（只在近景镜头、像素足迹 < 1 cm 时）
  float wDuck = 0.0;
  if (uNearW > 0.5) {
    float nearK = 1.0 - smoothstep(0.004, 0.03, pxw);
    if (nearK > 0.0) {
      vec2 q = (P.xz - uWind * uTime * 0.05) * 18.0;
      float e = 0.35;
      float n0 = cgVnoise2(q) + 0.5 * cgVnoise2(q * 2.3 + 7.1);
      float nx = cgVnoise2(q + vec2(e, 0.0)) + 0.5 * cgVnoise2((q + vec2(e, 0.0)) * 2.3 + 7.1);
      float nz = cgVnoise2(q + vec2(0.0, e)) + 0.5 * cgVnoise2((q + vec2(0.0, e)) * 2.3 + 7.1);
      vec2 cg = vec2(nx - n0, nz - n0) / e * 18.0 * 0.0016 * (0.4 + 0.8 * gust) * (1.0 - 0.7 * smoothstep(0.1, 0.6, lotusCalm));
      wN = normalize(wN + vec3(-cg.x, 0.0, -cg.y) * nearK);
    }
    // 浮萍：荷丛里与叶间成片漂浮的 3–5 mm 小圆叶，聚成 2–10 cm 的小团，再按 0.3–1.5 m 的斑块聚集；
    // 像素足迹大于小团时改画平均覆盖率（远看是一层黄绿的薄膜斑）
    float dist = length(P - cameraPosition);
    float duckM = smoothstep(0.08, 0.45, lotusCalm) * smoothstep(0.42, 0.72, cgVnoise2(P.xz * 0.9 + 2.7) * 0.7 + cgVnoise2(P.xz * 3.1) * 0.3) * (1.0 - smoothstep(40.0, 80.0, dist));
    if (duckM > 0.0) {
      float clump = smoothstep(0.35, 0.65, cgVnoise2(P.xz * 22.0 + 4.0) + 0.4 * duckM - 0.2);
      vec3 vo = cgVoronoi2(P.xz * 190.0);
      float fr = (1.0 - smoothstep(0.30, 0.42, vo.x)) * step(0.15, vo.z);
      float fine = fr * clump;
      float avg = duckM * 0.75 * (0.55 + 0.45 * clump);
      wDuck = mix(fine * step(0.0, duckM - 0.05), avg, smoothstep(0.0015, 0.005, pxw)) * min(1.0, duckM * 3.0);
    }
  }
  // ---- 水体：单次散射，随视线方向的光学深度饱和；深处墨绿，浑处偏青灰
  float cv = max(dot(wN, V), 0.02);
  float ls = max(uSunDir.y, 0.03);
  vec3 Tv = exp(-uAbsorb * depth * turbid / max(sqrt(max(0.0, 1.0 - (1.0 - cv * cv) / 1.777)), 0.05));
  wTbed = wBedTransmittance(depth * turbid, max(V.y, 0.02), ls);
  float tint = cgVnoise2(P.xz * 0.006 + 9.1);
  vec3 body = mix(uScatter, uScatter2, smoothstep(0.3, 0.75, tint)) * (1.0 - Tv);
  // 浅水湖底的焦散（只作为额外漫反射：阳光照到的地方）
  // r5：焦散网纹在 4K 俯视里读成亮绿 Voronoi 石纹——胞元缩小一半、网线变软、强度降到 1/3，只在近处可见
  vec2 cp = P.xz * 1.1 + slope * 3.0;
  vec3 cvn = cgVoronoi2(cp + vec2(uTime * 0.08, uTime * 0.05));
  float caus = pow(1.0 - smoothstep(0.0, 0.5, cvn.y - cvn.x), 2.0) * (0.6 + 0.4 * cgVnoise2(P.xz * 0.35 + 2.0));
  body += vec3(0.30, 0.33, 0.28) * caus * 0.06 * wTbed * smoothstep(0.05, 0.3, depth) * (1.0 - smoothstep(0.4, 1.0, depth)) * (1.0 - smoothstep(0.02, 0.08, pxw));
  float F = 0.02 + 0.98 * pow(1.0 - cv, 5.0);
  diffuseColor.rgb = body;
  diffuseColor.a = F;
  wSkyT = uSkyRefl;
  // ---- 平面反射（扰动后的反射线；倒影物体的空气透视）
  {
    vec3 R = reflect(-V, wN); R.y = max(R.y, 0.004); R = normalize(R);
    vec4 c0 = uReflMatrix * vec4(P, 1.0); vec2 uv0 = c0.xy / c0.w;
    // 到倒影物体的距离：5 个采样按 1/D 平均（单个采样在近物与天空交界处会成块跳变）
    float iD = 0.0;
    vec2 tx = 3.0 / uReflSize;
    for (int k = 0; k < 5; k++) {
      vec2 o2 = k == 0 ? vec2(0.0) : k == 1 ? vec2(tx.x, 0.0) : k == 2 ? vec2(-tx.x, 0.0) : k == 3 ? vec2(0.0, tx.y) : vec2(0.0, -tx.y);
      float dk = textureLod(tReflDepth, uv0 + o2, 0.0).r;
      // （圆明园：重建点在水面以下的采样是漏进倒影的水下几何——地形分块裙边——当作未命中）
      if (dk < 0.99999) { vec4 o = uReflInvVP * vec4((uv0 + o2) * 2.0 - 1.0, dk * 2.0 - 1.0, 1.0); if (o.y / o.w > uLevel - 0.1) iD += 1.0 / max(distance(o.xyz / o.w, P), 1.0); }
    }
    iD *= 0.2;
    float D = iD > 1e-5 ? 1.0 / iD : 1e6;
    vec4 c1 = D > 3e4 ? uReflMatrix * vec4(R, 0.0) : uReflMatrix * vec4(P + R * D, 1.0);
    vec2 uv1 = c1.xy / c1.w;
    float lod = clamp(log2(max(1.0, 2.0 * sqrt(wVar) / max(uReflPix, 1e-5))) * 0.5, 0.0, 2.5);
    // 分辨不出的细波纹把倒影竖向拉长（倒影的竖条纹、日光路）：沿反射图 v 轴 4 个抖动采样
    float vs = clamp(sqrt(wVar) * uReflSmear, 0.0, 0.03);
    float jt = cgHash12(gl_FragCoord.xy + vec2(uFrameW * 7.13, uFrameW * 3.71)) - 0.5;
    vec3 rc = vec3(0.0);
    // r6b：同时数一下这几个采样里有几个是天空（深度 = 1）。颜色是 mip + 竖向抖动的平均，深度只取中心一点：
    // 芦苇、树梢这类细物体前后都是天空时，中心深度落在物体上而颜色大半是未压暗的天空，倒影里就成了发白的溅点
    // 深度按 mip 足迹的 3 列 × 4 行取样，和颜色的模糊范围对齐
    float skyN = 0.0;
    vec2 tm = vec2(0.75 * exp2(lod * uReflLod) / uReflSize.x, 0.0);
    for (int k = 0; k < 4; k++) {
      vec2 uk = uv1 + vec2(0.0, (float(k) - 1.5 + jt) * vs);
      rc += textureLod(tRefl, uk, lod * uReflLod).rgb;
      skyN += step(0.99999, textureLod(tReflDepth, uk, 0.0).r);
      skyN += step(0.99999, textureLod(tReflDepth, uk - tm, 0.0).r);
      skyN += step(0.99999, textureLod(tReflDepth, uk + tm, 0.0).r);
    }
    rc *= 0.25;
    float d1 = textureLod(tReflDepth, uv1, 0.0).r;
    // 天空远比倒影里的物体亮，颜色平均里天空的权重大于它的采样占比：占比放大一倍（宁可把细物体的倒影压暗一点）
    float skyF = min(skyN / 6.0, 1.0);
    // 倒影里的天空压暗、偏青（湖面在浅灰蓝的天空下呈墨绿—青灰）；倒影里的物体保持原色。
    // 按天空所占比例压暗（细物体与天空的交界不再发白）
    rc *= mix(vec3(1.0), wSkyT, skyF);
    float under = 0.0;
    if (d1 < 0.99999) { vec4 o = uReflInvVP * vec4(uv1 * 2.0 - 1.0, d1 * 2.0 - 1.0, 1.0); under = step(o.y / o.w, uLevel - 0.1); rc = atmoApplyFrom(rc, P + vec3(0.0, 0.05, 0.0), o.xyz / o.w); }
    vec2 e = min(uv1, 1.0 - uv1);
    wReflW = uReflOn * smoothstep(0.0, 0.06, min(e.x, e.y)) * step(0.0, c1.w) * (1.0 - under);
    wRefl = rc;
    if (uDebug > 6.5 && uDebug < 7.5) wRefl = textureLod(tRefl, uv0, 0.0).rgb;
  }
  // 子像素波纹方差 → GGX 粗糙度（减半：远处波纹读作竖向闪光，而不是把镜面糊成乳白）
  float a2 = pow(0.045, 4.0) + 1.0 * wVar;
  wRough = pow(a2, 0.25);
  // 浮叶：不透明、蜡质（粗糙度 0.45），挡住倒影与水体
  if (wDuck > 0.0 && wLeaf < 0.99) {
    // 浮萍并进浮叶层（叶片之上不画）：亮黄绿、哑光
    float dk = wDuck * (1.0 - wLeaf);
    wLeafCol = mix(wLeafCol, vec3(0.055, 0.10, 0.018) * (0.85 + 0.3 * cgHash12(floor(P.xz * 190.0))), dk / max(wLeaf + dk, 1e-4));
    wLeaf = wLeaf + dk;
    wLeafN = normalize(mix(wLeafN, vec3(0.0, 1.0, 0.0), dk));
  }
  if (wLeaf > 0.0) {
    diffuseColor.rgb = mix(diffuseColor.rgb, wLeafCol, wLeaf);
    diffuseColor.a = mix(diffuseColor.a, 1.0, wLeaf);
    wN = normalize(mix(wN, wLeafN, wLeaf));
    wReflW *= 1.0 - wLeaf;
    wRough = mix(wRough, 0.62, wLeaf);
  }
`;

// r6：水体散射光不全被投影挡住（director r6 §8 镜头 5：台基投在水面上的影子成了边缘锐利的纯黑块）。
// 水体单次散射来自整段水柱，阳光从周围受光的水体斜射进来，影子只该压暗高光和倒影、轻微压暗水色：
// 把体散射的一部分（uBodyUnshadow）改成不受阴影的自发光项，受光处亮度不变（荷叶等浮叶仍全受阴影）
const SURF_EMISSIVE = /* glsl */`
{
  float kU = uBodyUnshadow * (1.0 - wLeaf);
  totalEmissiveRadiance += diffuseColor.rgb * uSunIrrW * max(dot(wN, uSunDir), 0.0) * RECIPROCAL_PI * kU;
  diffuseColor.rgb *= 1.0 - kU;
}
`;
const SURF_ROUGH = /* glsl */`roughnessFactor = wRough;`;
const SURF_NORMAL = /* glsl */`cgBump = wN - cgN;`;
const INJECT_REFL = /* glsl */`
#if defined( RE_IndirectSpecular )
  // IBL 是可见天空的 SKY.uEnvScale 倍：镜面需要可见亮度的天空
  // r5：浮叶的天空镜面减半（远看浮叶层不再是一张发白的浅绿薄膜）
  radiance = mix(radiance * mix(uEnvBoost * wSkyT, vec3(0.5), wLeaf), wRefl, wReflW);
  radiance *= mix(uReflGain, 1.0, wLeaf);
#endif
`;
const FOG_PREMUL = /* glsl */`
#ifdef USE_FOG
{
  vec3 cgA = atmoApply(vec3(0.0), vAtmoWorldPos);
  vec3 cgB = atmoApply(vec3(1.0), vAtmoWorldPos) - cgA;
  float a = gl_FragColor.a;
  gl_FragColor.rgb = gl_FragColor.rgb * cgB + cgA * a + (1.0 - a) * cgA * (1.0 - wTbed);
}
#endif
if (uDebug > 0.5) {
  if (uDebug < 1.5 || (uDebug > 6.5 && uDebug < 7.5)) gl_FragColor = vec4(wRefl, 1.0);
  else if (uDebug < 2.5) gl_FragColor = vec4(vec3(wReflW), 1.0);
  else if (uDebug < 3.5) gl_FragColor = vec4(wN * 0.5 + 0.5, 1.0);
  else if (uDebug < 5.5) gl_FragColor = vec4(wTbed, 1.0);
  else gl_FragColor = vec4(vec3(sqrt(wVar) * 10.0), 1.0);
}
`;

// ------------------------------------------------------------------ 吸收 pass
const ABSORB_VERT = /* glsl */`
varying vec3 vW;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }
`;
const ABSORB_FRAG = /* glsl */`
varying vec3 vW;
uniform vec3 uSunDir;
${NOISE_GLSL}
${WATER_COMMON_GLSL}
void main(){
  float depth = max(0.0, uLevel - wTerrainH(vW.xz, 0.0));
  vec3 V = normalize(cameraPosition - vW);
  vec3 T = wBedTransmittance(depth * wTurbid(vW.xz), max(V.y, 0.02), max(uSunDir.y, 0.03));
  gl_FragColor = vec4(T, 1.0);
}
`;

/** 受光的水面材质（uniforms 由调用方提供） */
export function makeSurfaceMaterial(uniforms) {
  const mat = proceduralMaterial({
    name: 'waterSurface',
    type: 'physical',
    params: {
      color: 0xffffff, roughness: 0.08, metalness: 0, ior: 1.333, specularIntensity: 1,
      transparent: true, depthWrite: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    },
    uniforms,
    head: SURF_HEAD,
    color: SURF_COLOR,
    roughness: SURF_ROUGH,
    normal: SURF_NORMAL,
    emissive: SURF_EMISSIVE,
  });
  // 额外注入：平面反射并入 IBL 镜面辐亮度；预乘大气
  const baseCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    baseCompile(shader, r);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${INJECT_REFL}`)
      .replace('#include <fog_fragment>', FOG_PREMUL);
  };
  mat.userData.shaderKey += ':w' + hashString(INJECT_REFL + FOG_PREMUL).toString(36);
  return mat;
}

function makeAbsorbMaterial(common) {
  return new THREE.ShaderMaterial({
    name: 'waterAbsorb',
    uniforms: { ...common, ...atmoUniforms() },
    vertexShader: ABSORB_VERT,
    fragmentShader: ABSORB_FRAG,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    fog: false,
  });
}

// 水色（线性）：墨绿到青灰（ART_BIBLE）
export const WATER_LOOK = {
  absorb: [0.95, 0.40, 0.78],          // 每米光学深度：红光最先被吸收，蓝光次之（藻类）→ 绿
  scatter: [0.010, 0.026, 0.012],      // 墨绿
  scatter2: [0.013, 0.024, 0.022],     // 青灰（大片水面的缓慢色差）
  skyRefl: [0.22, 0.27, 0.16],         // 倒影天空压暗偏青
};

/** 第 7 轮：近景细节开关（所有水面共用；water 模块按镜头设：近景镜头 1，其余 0） */
export const NEAR_W = { value: 0 };

function baseUniforms({ level, poolDepth = 0, maps = null, ocean, reflection = null, time, engine, lotus = null }) {
  const dummy = (() => { const t = new THREE.DataTexture(new Float32Array([-6]), 1, 1, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return t; })();
  const common = {
    tHNear: { value: maps ? maps.near.tex : dummy }, uHNearB: { value: new THREE.Vector4(...(maps ? maps.near.bounds : [0, 0, 1, 1])) },
    tHFar: { value: maps ? maps.far.tex : dummy }, uHFarB: { value: new THREE.Vector4(...(maps ? maps.far.bounds : [0, 0, 1, 1])) },
    uLevel: { value: level },
    uPoolDepth: { value: poolDepth },
    uAbsorb: { value: new THREE.Vector3(...WATER_LOOK.absorb) },
  };
  const refl = reflection ? reflection.uniforms : {
    tRefl: { value: dummy }, tReflDepth: { value: dummy }, uReflMatrix: { value: new THREE.Matrix4() },
    uReflInvVP: { value: new THREE.Matrix4() }, uReflOn: { value: 0 }, uReflSize: { value: new THREE.Vector2(1, 1) },
  };
  const uniforms = {
    ...common,
    uTime: time,
    tWaves: { value: ocean.texture },
    uWaveScale: { value: new THREE.Vector4(29.0, 9.3, 3.1, 0.93) },
    uWaveAmp: { value: new THREE.Vector4(0.016, 0.02, 0.018, 0.008) },   // 静水：长而缓的涟漪，倒影清晰
    uWaveAng: { value: new THREE.Vector4(0.0, 1.9, 4.1, 2.7) },
    uWind: { value: new THREE.Vector2(0.8, -0.6) },
    uCalm: { value: 0.55 },
    uEnvBoost: { value: 1 / 0.34 },
    uFrameW: SKY.uFrame,
    uSunIrrW: SKY.uSunIrr, uBodyUnshadow: { value: 0.55 },
    uReflGain: { value: 1.0 },
    uReflSmear: { value: 0.35 }, uReflLod: { value: 0.25 },
    uSkyRefl: { value: new THREE.Vector3(...WATER_LOOK.skyRefl) },
    uDebug: { value: Number(engine?.params?.get?.('waterDebug') || 0) },
    ...refl,
    uReflPix: { value: 0.001 },
    uScatter: { value: new THREE.Vector3(...WATER_LOOK.scatter) },
    uScatter2: { value: new THREE.Vector3(...WATER_LOOK.scatter2) },
    uNearW: NEAR_W,
    tLotus: { value: lotus ? lotus.tex : dummy }, uLotusB: { value: new THREE.Vector4(...(lotus ? lotus.bounds : [1e6, 1e6, 1e6 + 1, 1e6 + 1])) },
  };
  return { common, uniforms };
}

function pairMeshes(geo, uniforms, common) {
  const mat = makeSurfaceMaterial(uniforms);
  const surface = new THREE.Mesh(geo, mat);
  surface.name = 'waterSurface';
  surface.renderOrder = -20;
  surface.castShadow = false; surface.receiveShadow = true;
  surface.userData.castShadow = false; surface.userData.receiveShadow = true;
  surface.userData.isWater = true;
  const absorbMat = makeAbsorbMaterial(common);
  const absorb = new THREE.Mesh(geo, absorbMat);
  absorb.name = 'waterAbsorb';
  absorb.renderOrder = -21;
  absorb.castShadow = false; absorb.receiveShadow = false;
  absorb.userData.castShadow = false; absorb.userData.receiveShadow = false;
  absorb.userData.noPatch = true; absorb.userData.isWater = true;
  ALL_WATER.add(surface); ALL_WATER.add(absorb);
  return { surface, absorb, material: mat, absorbMaterial: absorbMat };
}

/**
 * 大水面（常水位）。geo 为水面网格（已在世界坐标、y = level）。
 * @returns {{ group, surface, absorb, material, uniforms }}
 */
export function createWaterSurface(engine, { geo, maps, ocean, reflection, level = 0, time, lotus = null }) {
  const { common, uniforms } = baseUniforms({ level, maps, ocean, reflection, time, engine, lotus });
  const { surface, absorb, material } = pairMeshes(geo, uniforms, common);
  surface.frustumCulled = absorb.frustumCulled = false;
  reflection.hidden.push(surface, absorb);
  surface.onBeforeRender = (renderer, scene, camera) => {
    reflection.update(renderer, scene, camera);
    const fovR = (camera.fov * Math.PI) / 180;
    uniforms.uReflPix.value = (2 * Math.tan(fovR / 2)) / reflection.rt.height;
  };
  const group = new THREE.Group();
  group.name = 'water';
  group.add(absorb, surface);
  return { group, surface, absorb, material, uniforms };
}

// 小水池共享的波纹纹理与时间（大水面构建后与其共用；独立测试时懒创建）
export const POOL_SHARED = { ocean: null, time: { value: 0 } };

/**
 * 任意水位的小水面（喷泉池、方池）。无平面反射（反射天空 IBL），水深为常数。
 * @param {object} o
 * @param {THREE.BufferGeometry} [o.geometry] 水面几何（世界坐标；水平、y = level）；或给 shape
 * @param {Array<[number,number]>} [o.shape] 水面轮廓 [x, z] 顶点（世界坐标），自动三角化
 * @param {number} [o.level=0] 水面高度
 * @param {number} [o.depth=0.8] 水深（米），控制池底被染色的程度
 * @param {number} [o.calm=0.35] 波纹大小（0 = 镜面；喷泉附近可调大）
 * @param {Engine} [o.engine]
 * @param {number[]} [o.tint]    r3：体散射色（线性 RGB，如墨绿 [0.008, 0.03, 0.022]），给院内小池调深色；缺省沿用湖水
 * @param {number[]} [o.absorb]  r3：吸收系数（每米，RGB），越大越浑、越深色
 * @param {boolean|'auto'} [o.reflect='auto'] r4：自带平面反射（按本池水位）。'auto' = 水面面积 ≥ 3000 m² 时开启
 *   （谐奇趣南湖这类开阔湖面：镜头 6 要倒映楼体）；池面在画面里很小时自动跳过反射 pass
 * @returns {THREE.Group} 含 surface（受光）+ absorb（乘法染池底）；group.userData.uniforms 可调
 */
export async function createPoolWater({ geometry, shape, level = 0, depth = 0.8, calm = 0.35, engine = null, tint = null, absorb = null, reflect = 'auto' } = {}) {
  if (!POOL_SHARED.ocean) {
    const { OceanTile } = await import('./ocean.js');
    POOL_SHARED.ocean = new OceanTile({ n: 128, size: 12, wind: 3.0, windDir: 0.9, seed: 5 });
  }
  let geo = geometry;
  if (!geo) {
    const s = new THREE.Shape(shape.map(([x, z]) => new THREE.Vector2(x, -z)));
    geo = new THREE.ShapeGeometry(s, 6).rotateX(-Math.PI / 2);
  }
  geo = geo.clone();
  // 统一到 y = level（调用方给的几何若已在 level 上则不受影响）
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, level);
  p.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  // r4：开阔的池面自带平面反射
  let area = 0;
  {
    const ix = geo.index, P = geo.attributes.position;
    const tri = ix ? ix.count : P.count;
    for (let t = 0; t + 2 < tri; t += 3) {
      const a = ix ? ix.getX(t) : t, b = ix ? ix.getX(t + 1) : t + 1, c = ix ? ix.getX(t + 2) : t + 2;
      area += Math.abs((P.getX(b) - P.getX(a)) * (P.getZ(c) - P.getZ(a)) - (P.getX(c) - P.getX(a)) * (P.getZ(b) - P.getZ(a))) * 0.5;
    }
  }
  const useRefl = engine && (reflect === true || (reflect === 'auto' && area >= 3000)) && engine.params?.get?.('poolRefl') !== '0';
  const reflection = useRefl ? new PlanarReflection(engine, { level, scale: engine.quality?.name === 'preview' ? 0.6 : 0.7 }) : null;
  const { common, uniforms } = baseUniforms({ level, poolDepth: Math.max(0.05, depth), ocean: POOL_SHARED.ocean, time: POOL_SHARED.time, engine, reflection });
  uniforms.uWaveAmp.value.multiplyScalar(calm / 0.35);
  uniforms.uCalm.value = 0.35;
  if (tint) { uniforms.uScatter.value.fromArray(tint); uniforms.uScatter2.value.fromArray(tint); }
  if (absorb) uniforms.uAbsorb.value.fromArray(absorb);
  const { surface, absorb: absorbMesh } = pairMeshes(geo, uniforms, common);
  if (reflection) {
    // 池面投影太小（< 画面高度 6%）时不做反射 pass，倒影退回天空 IBL
    const _s = new THREE.Sphere(), _v = new THREE.Vector3();
    surface.onBeforeRender = (renderer, scene, camera) => {
      _s.copy(geo.boundingSphere).applyMatrix4(surface.matrixWorld);
      camera.getWorldPosition(_v);
      const d = Math.max(1, _v.distanceTo(_s.center) - _s.radius * 0.5);
      const fovR = (camera.fov * Math.PI) / 180;
      const frac = _s.radius / (d * Math.tan(fovR / 2));
      if (frac < 0.06) { uniforms.uReflOn.value = 0; return; }
      uniforms.uReflOn.value = 1;
      reflection.update(renderer, scene, camera);
      uniforms.uReflPix.value = (2 * Math.tan(fovR / 2)) / reflection.rt.height;
    };
    console.log(`[water] 小水面 ${Math.round(area)} m² 水位 ${level.toFixed(2)}：开启平面反射`);
  }
  const g = new THREE.Group();
  g.name = 'poolWater';
  g.userData.reflection = reflection;
  g.add(absorbMesh, surface);
  g.userData.uniforms = uniforms;
  return g;
}
