// 石作材质：汉白玉 / 青白石（圆明园），以及从 athenaion 移植的大理石预设。
// 归属：xiyanglou 代理（arch-cn 等也会引用：保持导出签名与旧预设向后兼容）。
//   marbleMaterial({ variant: 'hanbaiyu' })   汉白玉：维护良好、偏冷的洁白石（台基、栏板、西洋楼立面）
//   marbleMaterial({ variant: 'qingbaishi' }) 青白石：青灰色石材（阶条、地栿、铺地、勒脚）
//   marbleMaterial({ variant: 'hanbaiyuCarved' }) 雕刻件：同汉白玉，缝隙脏污更重（浮雕、柱头）
// 以下为 athenaion 原说明（英文）：
// Weathered white marble — the stone of every temple, column, pedestal and ruin.
//
//   import { marbleMaterial } from '../materials/marble.js';
//   const m = marbleMaterial({ variant: 'weathered' });   // 'weathered' | 'polished' | 'ruined' | 'mossy' | 'interior'
//   const m2 = marbleMaterial({ variant: 'ruined', tint: 0xf2e8d8, ao: aoVolume, vertexColors: true });
//
// Fully procedural, world space (no UVs needed). Features: warm cream base with per-stone tone
// variation, faint grey veining, grey-black lichen speckles and patches, ochre patina, vertical
// drip streaks, grime in crevices, lighter worn edges, pitted micro-normal, moss (mossy/ruined),
// masonry joints (column drums, ashlar courses, paving) driven by aux.w.
//
// Performance: all noise comes from one tileable 64³ RGBA noise texture (4 independent smooth
// value-noise channels per fetch, see cgN4) — fast to compile on ANGLE/D3D and cheap to run.
//
// Optional per-vertex data attribute `aux` (vec4, see src/arch/geom.js):
//   x = cavity (0 exposed … 1 deep crevice)  → grime + ambient occlusion
//   y = edge/arris exposure (0 … 1)          → worn, lighter edges with chips
//   z = streak source (0 … 1)                → stronger drip streaks (faces under ledges, column shafts)
//   w = masonry flag: [1,2) column drum joints (y=(w-1)*100), [3,4) ashlar (course h=(w-3)*10), [5,6) paving (slab=(w-5)*10)
// Geometry without `aux` works (all zeros). With `vertexColors: true` the `color` attribute tints it.
// `ao` = an AO volume from src/arch/ao.js (directional sky-visibility grid) for big buildings.
import * as THREE from 'three';
import { proceduralMaterial } from '../core/materials.js';
import { mulberry32 } from '../core/rng.js';

// --------------------------------------------------------------------------- noise texture
let _noiseTex = null;
/** shared 64³ RGBA tileable white-noise texture (linear, repeat); sampled with smooth interpolation */
export function noiseTexture() {
  if (_noiseTex) return _noiseTex;
  const N = 64, data = new Uint8Array(N * N * N * 4);
  const rnd = mulberry32(0x5eed1234);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(rnd() * 256);
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.unpackAlignment = 1; t.generateMipmaps = false; t.needsUpdate = true;
  _noiseTex = t;
  return t;
}
export const NOISE_TEX_HEAD = /* glsl */ `
#ifndef CG_NTEX
#define CG_NTEX
uniform highp sampler3D uNoise3D;
// 4 independent smooth value-noise channels in [0,1], lattice = 1 unit, period 64
vec4 cgN4(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise3D, (i + f + 0.5) * (1.0 / 64.0));
}
const mat3 cgR1 = mat3(0.80, 0.60, 0.00, -0.48, 0.64, 0.60, 0.36, -0.48, 0.80);
const mat3 cgR2 = mat3(0.60, 0.00, 0.80, 0.64, 0.60, -0.48, -0.48, 0.80, 0.36);
#endif
`;

// --------------------------------------------------------------------------- shared GLSL
export const AUX_VERTEX_HEAD = /* glsl */ `
attribute vec4 aux;
varying vec4 vCgAux;
`;
export const AUX_VERTEX_PRE = /* glsl */ `vCgAux = aux;`;

export const AO_HEAD = /* glsl */ `
varying vec4 vCgAux;
uniform highp sampler3D uAOA;   // +X -X +Y -Y visibility
uniform highp sampler3D uAOB;   // +Z -Z
uniform mat4 uAOMat;            // world -> volume uvw
uniform mat3 uAORot;            // world dir -> volume local dir
uniform float uAOOn;
uniform float uAOCell;          // voxel size (m)
float cgAOVolume(vec3 p, vec3 n){
  if (uAOOn < 0.5) return 1.0;
  vec3 sp = p + n * uAOCell * 0.85;
  vec3 uvw = (uAOMat * vec4(sp, 1.0)).xyz;
  vec3 ins = step(vec3(0.0), uvw) * step(uvw, vec3(1.0));
  float inside = ins.x * ins.y * ins.z;
  if (inside < 0.5) return 1.0;
  vec3 ln = normalize(uAORot * n);
  vec4 a = texture(uAOA, uvw);
  vec2 b = texture(uAOB, uvw).xy;
  vec3 w = ln * ln;
  float v = w.x * (ln.x > 0.0 ? a.x : a.y) + w.y * (ln.y > 0.0 ? a.z : a.w) + w.z * (ln.z > 0.0 ? b.x : b.y);
  vec3 e = min(uvw, 1.0 - uvw);
  float edgeFade = smoothstep(0.0, 0.03, min(e.x, min(e.y, e.z)));
  return mix(1.0, v, edgeFade);
}
`;

const MARBLE_HEAD = /* glsl */ `
${NOISE_TEX_HEAD}
${AO_HEAD}
uniform vec3 uMTint;
uniform vec4 uMP;   // x weather, y lichen, z moss, w streaks
uniform vec4 uMQ;   // x roughness base, y polish, z veins, w chips
uniform vec4 uMR;   // x warmth, y darkness (interior), z wet, w seedShift
uniform vec4 uMS;   // x heavy weathering (hero temple: dense runs, black crust), y ochre iron stains, z black lichen crusts (ruins)
uniform float uMDebug; // debug views (see marbleMaterial)
uniform vec3 uBounce;   // warm sun-bounce fill radiance for occluded areas (× albedo)
// ---- (xiyanglou r7) 近景精细档：uMClose 由模块在 onShot 里按 shot.close 置 1（镜头 1–11 恒为 0，像素不变），
// uMS.w = 本材质的近景系数（overrides.close，默认 1；0 = 关闭）。只在 if (uMClose > 0.0) 的统一分支里生效：
// 去掉大面积均匀麻点和 2 m 级鼓包，换成石材晶粒、细裂纹、细脉、块间色差和更清楚的雨痕/磕边。
uniform float uMClose;
float cgFC = 0.0;            // 近景权重（uMClose × 材质系数 × 距离淡出）
float cgCrack = 0.0;         // 细裂纹线强度
float cgCrackHalo = 0.0;     // 裂纹两侧的积灰晕
vec3 cgCrackDir = vec3(0.0); // 裂纹法线倾斜方向（世界）
float cgGrain = 0.5;         // 晶粒
float cgPix = 0.01;          // 像素足迹（米）
// 细裂纹：域扭曲的 voronoi 格界（F2 − F1 ≈ 0）——折线状、长短不一；另一层噪声把格界截成断续的几段
// （不成闭合圈），大尺度掩码让它们只出现在部分石块上。线宽按物理宽度，小于像素时按覆盖率淡出
float cgCrackE(vec3 q){ vec2 f = cgVoronoi3(q); return f.y - f.x; }
void cgCracks(vec3 p, vec3 n){
  vec4 w = cgN4(p * 0.55 + 21.0);
  vec4 w2 = cgN4(p * 2.6 + 3.0);
  vec3 q = p * 1.7 + (w.xyz - 0.5) * 0.9 + (w2.xyz - 0.5) * 0.12;
  float ed = cgCrackE(q);
  float fe = fwidth(ed) + 1e-5;
  float pw = 0.0016;                                  // 裂纹物理宽度（米）
  float cov = clamp(pw / cgPix, 0.0, 1.0);
  float wpx = max(0.7, pw / cgPix);
  float la = 1.0 - smoothstep(0.0, wpx, ed / fe);
  float keep = smoothstep(0.5, 0.6, cgN4(p * 2.2 + 7.0).z);   // 截成断续的段
  float mA = smoothstep(0.5, 0.64, w.w) * keep;
  cgCrack = clamp(la * mA, 0.0, 1.0) * mix(0.35, 1.0, cov);
  cgCrackHalo = (1.0 - smoothstep(0.0, 0.06, ed)) * mA * 0.5;
  // 槽的倾斜：沿 (F2 − F1) 的梯度（指离格界），两侧相反 → 近似 V 形槽
  float e = 0.015;
  vec3 g = vec3(cgCrackE(q + vec3(e, 0, 0)) - ed, cgCrackE(q + vec3(0, e, 0)) - ed, cgCrackE(q + vec3(0, 0, e)) - ed);
  g -= n * dot(g, n);
  cgCrackDir = length(g) > 1e-6 ? normalize(g) : vec3(0.0);
}
float cgJoint = 0.0;      // shared between hooks: masonry joint mask at this fragment
float cgBlockId = 0.0;    // per-block random (ashlar / drums / paving)
float cgH1(float x){ return fract(sin(x * 91.3458) * 47453.5453); }
float cgH2(vec2 v){ return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
// anti-aliased joint line of half-width w at distance d, pixel footprint aa (m): crisp up close,
// coverage-weighted (never vanishing abruptly) when the line is thinner than a pixel — joints must
// still read at 4K from 70–300 m (ref 5 drum joints, ref 1/3 ashlar courses)
float cgLine(float d, float w, float aa){
  float l = 1.0 - smoothstep(w - 0.5 * aa, w + 0.5 * aa, d);
  return l * min(1.0, 2.2 * w / aa) * (1.0 - smoothstep(0.12, 0.45, aa));
}
float cgJointChip = 0.0;  // chipped / spalled margin along joints (0..1)
void cgMasonry(vec3 p, vec3 n, float w, float seed){
  cgJoint = 0.0; cgBlockId = seed; cgJointChip = 0.0;
  if (w < 0.5) return;
  if (w < 2.0) {
    float y = (w - 1.0) * 100.0;
    float dh = mix(0.9, 1.35, fract(seed * 7.31 + 0.13));
    float yy = y + fract(seed * 3.7) * dh;
    float k = floor(yy / dh);
    float jd = abs(fract(yy / dh + 0.5) - 0.5) * dh;
    float aa = fwidth(yy) + 1e-4;
    // irregular chipped margin: the joint widens where the arris has spalled (ref 5 columns)
    float ch = texture(uNoise3D, p * vec3(0.9, 0.35, 0.9) * (1.0 / 6.4) + 0.31).x;
    float wj = 0.006 + 0.016 * smoothstep(0.6, 0.85, ch);
    cgJoint = cgLine(jd, wj, aa);
    cgJointChip = (1.0 - smoothstep(wj, wj + 0.045, jd)) * smoothstep(0.55, 0.8, ch);
    cgBlockId = cgH2(vec2(k, seed * 91.0));
    return;
  }
  if (w >= 3.0 && w < 4.0 && abs(n.y) < 0.6) {
    float ch = max(0.15, (w - 3.0) * 10.0);
    vec3 t = normalize(vec3(-n.z, 0.0, n.x) + vec3(1e-5, 0.0, 0.0));
    float h = dot(p, t);
    float ci = floor(p.y / ch);
    float bl = ch * (2.0 + 0.6 * cgH1(ci + 3.1));
    float off = fract(ci * 0.5) * bl + cgH1(ci * 1.7 + 7.7) * bl * 0.4;
    float bi = floor((h + off) / bl);
    float dy = abs(fract(p.y / ch + 0.5) - 0.5) * ch;
    float dx = abs(fract((h + off) / bl + 0.5) - 0.5) * bl;
    float aa = max(fwidth(p.y), fwidth(h)) + 1e-4;
    float jv = texture(uNoise3D, p * (1.7 / 64.0) + 0.2).z;   // tight / open joints vary along their length
    cgJoint = max(cgLine(dy, 0.008, aa), cgLine(dx, 0.006, aa) * 0.6) * (0.55 + 0.45 * smoothstep(0.3, 0.7, jv));
    cgJointChip = (1.0 - smoothstep(0.01, 0.05, dy)) * smoothstep(0.62, 0.85, texture(uNoise3D, p * (2.2 / 64.0) + 0.7).y);
    cgBlockId = cgH2(vec2(ci * 1.37 + bi, bi * 0.71 - ci));
    return;
  }
  if (w >= 5.0 && w < 6.0 && n.y > 0.5) {
    float sz = max(0.3, (w - 5.0) * 10.0);
    float ri = floor(p.z / sz);
    float off = cgH1(ri + 1.3) * sz;
    float bl = sz * (1.3 + 0.5 * cgH1(ri * 2.1 + 5.9));
    float bi = floor((p.x + off) / bl);
    float dz = abs(fract(p.z / sz + 0.5) - 0.5) * sz;
    float dx = abs(fract((p.x + off) / bl + 0.5) - 0.5) * bl;
    float aa = max(fwidth(p.x), fwidth(p.z)) + 1e-4;
    cgJoint = cgLine(min(dx, dz), 0.008, aa);
    cgBlockId = cgH2(vec2(ri * 1.7 + bi, bi * 0.37 + ri));
  }
}

// ---- (xiyanglou r3) 浮雕纹样：aux.w ∈ [7,8)，类型 k = round((w-7)*10)
//   0 = 卷草/回纹交替的长方镶板带（黄花阵墙身花带） 1 = 卷草带 2 = 回纹带   —— 竖直面，带底 = aux.z、带高 = aux.y（对象空间 y）
//   3 = 葡萄藤缠柱（圆柱面：按法线方位角展开，aux.y = 柱半径）
// 只改法线与缝隙明暗，不加几何；像素过小时自动淡出成平均灰度（远处不闪）。
float cgRelH = 0.0;          // 0 = 底面 … 1 = 凸起面
vec3 cgRelBump = vec3(0.0);  // 世界空间法线扰动
float cgRelOn = 0.0;
float cgSdRect(vec2 p, vec2 a, vec2 b){ vec2 c = (a + b) * 0.5, e = (b - a) * 0.5; vec2 d = abs(p - c) - e; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float cgSpiralD(vec2 p, float r0, float r1, float turns){
  float a = atan(p.y, p.x); if (a < 0.0) a += 6.2831853;
  float rho = length(p), T = turns * 6.2831853, b = (r1 - r0) / T, d = 1e3;
  for (int k = 0; k < 3; k++) { float th = a + 6.2831853 * float(k); if (th <= T) d = min(d, abs(rho - (r0 + b * th))); }
  return d;
}
// 卷草（单位周期 x∈[0,1)，带内 y∈[0,1]）：波形主茎 + 每半周期一只涡卷 + 叶片
float cgRelScrollD(vec2 q){
  float x = fract(q.x), y = q.y;
  float w = 6.2831853 * x;
  float ys = 0.5 + 0.2 * sin(w), sl = 0.2 * 6.2831853 * cos(w);
  float d = abs(y - ys) / sqrt(1.0 + sl * sl) - 0.05;
  float hx = fract(x * 2.0), up = x < 0.5 ? 1.0 : -1.0;   // 前半周期茎在上，涡卷落在下方
  vec2 c = vec2((hx - 0.55) * 0.5, (y - 0.5) * up + 0.16);
  c.x *= up;
  d = min(d, cgSpiralD(c, 0.03, 0.17, 1.35) - 0.034);
  // 叶：主茎下降段的小椭圆叶
  vec2 l = vec2((fract(x * 2.0 + 0.5) - 0.5) * 0.5, (y - 0.5) * up - 0.2);
  l = mat2(0.8, 0.6, -0.6, 0.8) * l;
  d = min(d, length(l / vec2(0.09, 0.035)) * 0.035 - 0.035);
  return d;
}
// 回纹（6×5 单位格，线宽 0.8）
float cgRelFretD(vec2 q){
  vec2 p = vec2(fract(q.x) * 6.0, q.y * 5.0);
  float d = cgSdRect(p, vec2(0.0, 0.0), vec2(6.0, 0.8));
  d = min(d, cgSdRect(p, vec2(0.0, 0.0), vec2(0.8, 4.2)));
  d = min(d, cgSdRect(p, vec2(0.0, 3.4), vec2(4.2, 4.2)));
  d = min(d, cgSdRect(p, vec2(3.4, 1.6), vec2(4.2, 4.2)));
  d = min(d, cgSdRect(p, vec2(1.6, 1.6), vec2(4.2, 2.4)));
  d = min(d, cgSdRect(p, vec2(0.0, 4.6), vec2(6.0, 5.0)));
  return d / 5.0;
}
// 葡萄藤（x 沿柱周 3 个周期，y 竖向周期 0.8 m）：斜向螺旋主茎 + 五裂叶 + 葡萄串
float cgRelVineD(vec2 q){
  vec2 s = vec2(q.x + q.y * 0.55, q.y);
  float d = abs(fract(s.x + 0.06 * sin(q.y * 12.566)) - 0.5) * 0.7 - 0.035;
  vec2 cell = vec2(fract(s.x) - 0.5, fract(q.y) - 0.5);
  // 叶（茎左侧）
  vec2 lp = cell - vec2(-0.24, 0.12);
  float la = atan(lp.y, lp.x), lr = length(lp);
  d = min(d, lr - 0.17 * (0.72 + 0.28 * abs(cos(la * 2.5))));
  // 葡萄串（茎右侧，倒三角排列的圆粒）
  vec2 gp = cell - vec2(0.2, -0.05);
  float g = 1e3;
  for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
    if (j > 3 - i) continue;
    vec2 o = vec2((float(j) - (3.0 - float(i)) * 0.5) * 0.075, 0.1 - float(i) * 0.07);
    g = min(g, length(gp - o) - 0.034);
  }
  d = min(d, g);
  // 卷须
  d = min(d, cgSpiralD(cell - vec2(0.05, 0.3), 0.01, 0.07, 1.2) - 0.012);
  return d;
}
float cgReliefH(vec2 q, float k, float aa){
  float d;
  if (k < 0.5) {
    // 镶板带：长方镶板（每块 6 个纹样周期），卷草与回纹逐块交替，四边起框
    float panel = floor(q.x / 6.0);
    float lx = q.x - panel * 6.0;
    float ed = min(min(lx, 6.0 - lx) * 1.55, min(q.y, 1.0 - q.y));   // 到镶板边的距离（带高单位）
    vec2 qi = vec2(q.x, (q.y - 0.12) / 0.76);                         // 框内纹样坐标
    d = mod(panel, 2.0) < 0.5 ? cgRelScrollD(qi) : cgRelFretD(qi);
    float h = (1.0 - smoothstep(-aa, aa, d)) * smoothstep(0.1 - aa, 0.1 + aa, ed);
    float fr = 1.0 - smoothstep(0.065 - aa, 0.065 + aa, ed);
    return max(h * 0.85, fr);
  }
  if (k < 1.5) d = cgRelScrollD(q);
  else if (k < 2.5) d = cgRelFretD(q);
  else d = cgRelVineD(q);
  return 1.0 - smoothstep(-aa, aa, d);
}
// ---- (arch r8) 汉白玉栏板近景浮雕：aux.w = 7.4 华板（中央宝瓶托如意、两侧卷云带、四角岔角云），
//   7.5 荷叶净瓶（颈箍两道、瓶腹如意云线、荷叶放射叶脉与卷边）。只出现在 arch-cn 近景精模（kit.close）的几何上，
//   镜头 1–11 没有这类顶点。aux.y / aux.z = 面内归一化坐标（华板 u,v ∈ 0..1；净瓶 u ∈ -0.5..0.5、v ∈ 0..1），
//   面的物理尺寸与切向由屏幕导数反解（u、v 在平面上是位置的仿射函数，反解是精确的）。
// 华板：p = 框内坐标（y 0..1 = 框内高，x 0..A）
float cgHbD(vec2 p, float A){
  float cx = A * 0.5;
  vec2 q = vec2(abs(p.x - cx), p.y);
  // 宝瓶：瓶足、瓶腹、细颈、口沿（占框内高约 85%）
  float d = length((q - vec2(0.0, 0.42)) / vec2(0.2, 0.23)) * 0.2 - 0.2;
  d = min(d, cgSdRect(q, vec2(-0.065, 0.6), vec2(0.065, 0.76)) - 0.01);
  d = min(d, length((q - vec2(0.0, 0.79)) / vec2(0.13, 0.035)) * 0.035 - 0.035);
  d = min(d, cgSdRect(q, vec2(-0.13, 0.07), vec2(0.13, 0.17)) - 0.015);
  // 瓶口插三支如意云头
  d = min(d, length(q - vec2(0.0, 0.9)) - 0.065);
  d = min(d, length(q - vec2(0.1, 0.86)) - 0.05);
  // 卷云：靠瓶一对大涡卷（向外翻）、外侧一对中涡卷（向内翻），之间一道波形云带
  float x1 = 0.52, x2 = min(cx - 0.32, 1.15);
  d = min(d, cgSpiralD(q - vec2(x1, 0.5), 0.03, 0.27, 1.5) - 0.045);
  d = min(d, length(q - vec2(x1, 0.5)) - 0.07);
  d = min(d, cgSpiralD((q - vec2(x2, 0.46)) * vec2(-1.0, 1.0), 0.03, 0.21, 1.35) - 0.04);
  d = min(d, length(q - vec2(x2, 0.46)) - 0.055);
  float yc = 0.5 - 0.2 * sin((q.x - x1) / max(x2 - x1, 0.1) * 3.1416);
  float band = max(abs(q.y - yc) - 0.045, max(x1 + 0.15 - q.x, q.x - x2 + 0.08));
  d = min(d, band);
  // 云尾：外涡卷向框角甩出的尾巴（渐细）
  float tt = clamp((q.x - x2) / max(cx - x2 - 0.1, 0.1), 0.0, 1.0);
  float tl = max(abs(q.y - (0.28 - 0.18 * tt)) - mix(0.04, 0.012, tt), max(x2 + 0.05 - q.x, q.x - cx + 0.1));
  d = min(d, tl);
  // 岔角云：四角同心弧
  vec2 cr = vec2(cx - q.x, min(q.y, 1.0 - q.y));
  float rr = length(cr);
  d = min(d, max(abs(rr - 0.22) - 0.035, -min(cr.x, cr.y)));
  d = min(d, max(abs(rr - 0.09) - 0.03, -min(cr.x, cr.y)));
  return d;
}
// 荷叶净瓶：p = (u × 宽/高, v)，单位 = 净瓶高
float cgJpD(vec2 p){
  float d = 1e3;
  d = min(d, abs(p.y - 0.505) - 0.016);
  d = min(d, abs(p.y - 0.585) - 0.013);
  d = min(d, abs(p.y - (0.27 + 0.03 * cos(p.x * 40.0))) - 0.012);   // 瓶腹如意云线
  d = min(d, abs(p.y - 0.11) - 0.012);
  if (p.y > 0.64) {
    vec2 c = p - vec2(0.0, 0.6);
    float a = atan(c.x, c.y), r = length(c);
    float vein = abs(fract(a / 0.3 + 0.5) - 0.5) * 0.3 * r - 0.007;
    d = min(d, max(vein, 0.06 - r));
    d = min(d, abs(p.y - 0.93) - 0.012);   // 荷叶卷边
  }
  return d;
}
void cgReliefArch(vec3 p, vec3 n, vec4 aux, float k){
  // 由屏幕导数反解 u、v 方向的世界向量（每单位 u / v 的米数与方向）
  vec3 dpx = dFdx(p), dpy = dFdy(p);
  float ux = dFdx(aux.y), uy = dFdy(aux.y), vx = dFdx(aux.z), vy = dFdy(aux.z);
  float det = ux * vy - vx * uy;
  if (abs(det) < 1e-12) return;
  vec3 Lt = (vy * dpx - vx * dpy) / det, Hb = (-uy * dpx + ux * dpy) / det;
  float Lm = length(Lt), Hm = length(Hb);
  if (Lm < 1e-4 || Hm < 1e-4) return;
  vec3 T = Lt / Lm, B = Hb / Hm;
  vec2 q; float unitM, A;
  if (k < 4.5) {
    // 华板：去掉起边框（内缩 0.095 m）后的框内
    float fi = 0.095;
    float Hin = max(Hm - 2.0 * fi, 0.05);
    A = max(Lm - 2.0 * fi, 0.05) / Hin;
    q = vec2((aux.y * Lm - fi) / Hin, (aux.z * Hm - fi) / Hin);
    if (q.x < -0.02 || q.y < -0.02 || q.x > A + 0.02 || q.y > 1.02) return;
    unitM = Hin;
  } else {
    q = vec2(aux.y * Lm / Hm, aux.z);
    unitM = Hm; A = 1.0;
  }
  float px = max(fwidth(q.x), fwidth(q.y)) + 1e-5;
  float fade = 1.0 - smoothstep(0.02, 0.05, px);   // 框内高 < ~25 px 时淡出
  if (fade <= 0.0) return;   // 太远：按普通石面着色
  float e = 0.006;
  float d0 = k < 4.5 ? cgHbD(q, A) : cgJpD(q);
  float du = (k < 4.5 ? cgHbD(q + vec2(e, 0.0), A) : cgJpD(q + vec2(e, 0.0))) - d0;
  float dv = (k < 4.5 ? cgHbD(q + vec2(0.0, e), A) : cgJpD(q + vec2(0.0, e))) - d0;
  // 浅浮雕：轮廓外 0、轮廓内 2 cm（框内高单位）的斜坡升到 1，再往里是平顶（铲地起突）
  float bev = 0.03;
  float h = clamp(-d0 / bev, 0.0, 1.0);
  float onSlope = step(-bev, d0) * step(d0, 0.0);
  float depth = 0.014;   // 1.4 cm
  vec2 g = -vec2(du, dv) / e / bev * onSlope * depth / unitM;
  g = clamp(g, -1.5, 1.5) * fade;
  // 抗锯齿：斜坡比像素窄时按覆盖率收
  g *= smoothstep(0.0, 1.0, bev / max(px, 1e-4) * 0.8);
  cgRelBump = -(T * g.x + B * g.y);
  float crev = smoothstep(0.05, 0.0, d0) * step(0.0, d0);   // 紧贴凸起外缘的积尘
  // cgRelH 0.913 ≈ 底色不变（MARBLE_COLOR 按 mix(0.58, 1.04, cgRelH) 压暗）：铲地略暗、凸起略亮、凸起外缘积尘
  cgRelH = mix(0.913, mix(0.78 - 0.5 * crev, 1.0, h), fade);
  cgRelOn = 1.0;
}
void cgRelief(vec3 p, vec3 o, vec3 n, vec4 aux){
  cgRelOn = 0.0; cgRelH = 0.0; cgRelBump = vec3(0.0);
  if (aux.w < 7.0 || aux.w >= 8.0) return;
  float k = floor((aux.w - 7.0) * 10.0 + 0.5);
  if (k > 3.5) { cgReliefArch(p, n, aux, k); return; }
  vec3 t; vec2 q; float scaleU, scaleV, depth;
  if (k < 2.5) {
    if (abs(n.y) > 0.6) return;
    float bh = max(aux.y, 0.05), b0 = aux.z;
    t = normalize(vec3(-n.z, 0.0, n.x) + vec3(1e-5, 0.0, 0.0));
    scaleV = bh; scaleU = bh * 1.55;
    q = vec2(dot(p, t) / scaleU, (o.y - b0) / bh);
    if (q.y < 0.0 || q.y > 1.0) return;
    depth = 0.026; // r5：0.018 → 0.026，雕花更深
  } else {
    float R = max(aux.y, 0.05);
    t = normalize(vec3(-n.z, 0.0, n.x) + vec3(1e-5, 0.0, 0.0));
    float ang = atan(n.x, n.z);
    scaleU = R * 6.2831853 / 3.0; scaleV = 0.8;
    q = vec2(ang / 6.2831853 * 3.0, p.y / scaleV);
    depth = 0.03;
  }
  float pxU = fwidth(q.x) + 1e-5, pxV = fwidth(q.y) + 1e-5;
  float aa = max(max(pxU, pxV) * 0.75, 0.004);
  float fade = 1.0 - smoothstep(0.1, 0.25, max(pxU, pxV));    // 纹样周期 < ~5 px 时淡出（之前保留抗锯齿的细线）
  float h = cgReliefH(q, k, aa);
  float e = 0.012;
  float hu = cgReliefH(q + vec2(e, 0.0), k, aa), hv = cgReliefH(q + vec2(0.0, e), k, aa);
  vec2 g = vec2((hu - h) / (e * scaleU), (hv - h) / (e * scaleV)) * depth;   // 高度梯度（米/米）
  g = clamp(g, -1.2, 1.2) * fade;
  cgRelBump = -(t * g.x + vec3(0.0, 1.0, 0.0) * g.y);
  cgRelH = mix(0.55, h, fade);
  cgRelOn = 1.0;
}
`;

const MARBLE_COLOR = /* glsl */ `
  vec4 aux = vCgAux;
  cgRelief(cgP, cgO, cgN, aux);
  if (cgRelOn > 0.5 || (aux.w > 7.35 && aux.w < 7.55)) { aux.y = 0.0; aux.z = 0.0; }   // (arch r8) 7.4/7.5 的 y、z 是面内坐标
  float cav = clamp(aux.x, 0.0, 1.0), edge = clamp(aux.y, 0.0, 1.0), strk = clamp(aux.z, 0.0, 1.0);
  float weather = uMP.x, lichenAmt = uMP.y, mossAmt = uMP.z, streakAmt = uMP.w;
  vec3 n = cgN;
  float dist = length(cameraPosition - cgP);
  float fHi = 1.0 - smoothstep(25.0, 160.0, dist);
  float fMid = 1.0 - smoothstep(120.0, 900.0, dist);
  float seed = cgSeed;
  vec3 p = cgP + vec3(uMR.w * 37.0 + seed * 17.0);
  float up = clamp(n.y, 0.0, 1.0);
  float vert = 1.0 - up;
  cgMasonry(cgP, n, aux.w, seed);
  if (uMClose > 0.0) {
    cgPix = length(fwidth(cgP)) * 0.7 + 1e-5;
    cgFC = uMClose * uMS.w * (1.0 - smoothstep(18.0, 70.0, dist));
    cgCracks(cgP + vec3(uMR.w * 37.0 + seed * 17.0), n);
  }

  // ---- noise fetches (4 channels each)
  vec4 L = cgN4(p * 0.09) * 0.62 + cgN4(cgR1 * p * 0.21 + 3.3) * 0.38;      // x tone, y patina, z moss, w streak mask
  vec4 M = cgN4(p * 0.6 + 11.0) * 0.6 + cgN4(cgR2 * p * 1.35 + 5.0) * 0.4;  // x mid tone, y cluster, z lichen patch, w orange
  vec4 H = cgN4(cgR1 * p * 23.0);                                            // x speck, y chip, z wash, w moss colour
  vec4 H2 = cgN4(p * 61.0 + 2.0);                                            // x speck2
  vec4 S = cgN4(vec3(p.x * 3.2, p.y * 0.10, p.z * 3.2));                     // x streak, y vein warp
  vec4 S2 = cgN4(vec3(p.x * 9.0, p.y * 0.22, p.z * 9.0) + 5.0);              // x fine streak, y wash
  vec4 V = cgN4(cgR2 * p * vec3(0.28, 0.55, 0.28) + 9.0);                    // vein warp

  // ---- base tone: stone-to-stone variation (cream / ivory / faintly grey)
  float big = L.x + (cgBlockId - 0.5) * 0.35 * step(0.5, aux.w) + (seed - 0.5) * 0.2;
  vec3 cream = vec3(0.660, 0.612, 0.535);   // look-dev: less yellow (refs: lit marble ≈ #deccb8 under a golden sun)
  vec3 ivory = vec3(0.655, 0.622, 0.565);
  vec3 greyish = vec3(0.590, 0.575, 0.545);
  vec3 col = mix(cream, ivory, smoothstep(0.35, 0.65, big));
  col = mix(col, greyish, smoothstep(0.58, 0.8, big) * 0.6);
  col *= 0.90 + 0.18 * M.x;
  col = mix(col, col * vec3(1.04, 0.98, 0.90), uMR.x);  // warmth

  // ---- veining (subtle, grey)
  float vein = 1.0 - smoothstep(0.0, 0.05 + 0.04 * M.x, abs(sin((p.x * 0.7 + p.y * 1.1 - p.z * 0.5) * 1.6 + (V.x + V.y) * 9.0)));
  float vein2 = 1.0 - smoothstep(0.0, 0.03, abs(V.z - 0.5));
  col *= 1.0 - (vein * 0.10 + vein2 * 0.05) * uMQ.z * fMid;

  // ---- ochre / honey patina (iron staining)
  float pat = smoothstep(0.42, 0.72, L.y + 0.15 * strk);
  col = mix(col, col * vec3(1.0, 0.88, 0.72), pat * 0.45 * weather);

  // ---- grey-black lichen speckles + patches
  float cluster = M.y;
  // two speck populations: sparse larger dots + dense fine pitting, both clustered
  float spBig = smoothstep(0.87 - 0.12 * cluster * lichenAmt, 0.93, H.x) * smoothstep(0.35, 0.65, cluster);
  float spFine = smoothstep(0.82 - 0.14 * cluster * lichenAmt, 0.9, H2.x) * 0.55;
  float speck = max(spBig, spFine) * fHi;
  // (r5) no solid grey blotches any more (they read as camouflage at 1:1): lichen is a speckle field
  // whose dots thicken into colonies; broad tone drift stays within ±7 %
  vec4 Lb = cgN4(p * 4.2 + 41.0);
  float colony = smoothstep(0.6, 0.78, Lb.x * 0.6 + cluster * 0.4) * lichenAmt;
  float dots = smoothstep(0.58, 0.72, H2.y) * colony * fHi;
  float speckFar = smoothstep(0.5, 0.75, cluster) * lichenAmt * (1.0 - fHi) * 0.22;
  // (xiyanglou r2) 维护良好的汉白玉/青白石（lichen < 0.2）只留稀疏细点：粗黑斑在近景里像麻点
  float speckK = mix(0.22, 1.0, smoothstep(0.1, 0.3, lichenAmt));
  col = mix(col, vec3(0.15, 0.15, 0.14), clamp((speck * (0.55 + 0.4 * lichenAmt) + dots * 0.75) * speckK, 0.0, 1.0));
  col *= 1.0 - clamp((L.z - 0.5) * 0.14 * lichenAmt * (0.6 + 0.4 * vert), -0.05, 0.07);
  col = mix(col, vec3(0.36, 0.35, 0.32), speckFar + colony * 0.12 * (1.0 - fHi));
  float orange = smoothstep(0.66, 0.78, M.w) * smoothstep(0.45, 0.7, cluster) * (0.35 + 0.65 * up);
  col = mix(col, vec3(0.62, 0.42, 0.14), orange * 0.55 * lichenAmt * fMid);
  // ruins only (uMS.z): solid black lichen crusts with ragged edges, white stone between (refs 8, 9)
  if (uMS.z > 0.0) {
    float crustM = Lb.x * 0.55 + cluster * 0.3 + (H.x - 0.5) * 0.22 + (H2.x - 0.5) * 0.1;
    float crustA = smoothstep(0.62, 0.655, crustM) * uMS.z;
    col = mix(col, vec3(0.085, 0.085, 0.08), clamp(crustA * mix(0.55, 0.92, fHi), 0.0, 0.92));
    col = mix(col, col * 1.06, (1.0 - crustA) * uMS.z * 0.5);   // the clean stone between reads whiter
  }

  // ---- rain-wash runs: long thin vertical streaks starting at random heights (joints / ledges) and
  // fading downward, dark grime runs + paler washed lanes (ref 5 columns, entablature, walls)
  float sMask = smoothstep(0.35, 0.65, L.w);
  vec4 SF = cgN4(vec3(p.x * 19.0, p.y * 0.45, p.z * 19.0) + 7.0);    // ~5 cm wide runs
  vec4 SM = cgN4(vec3(p.x * 5.0, p.y * 0.16, p.z * 5.0) + 13.0);     // ~20 cm lanes
  float sawF = fract(-p.y * 0.42 + SM.z * 3.0);                       // 0 at a run's source, 1 at its tail
  float lenF = smoothstep(0.0, 0.04, sawF) * pow(1.0 - sawF, 1.4);
  float runs = smoothstep(0.6, 0.82, SF.x) * lenF * (0.5 + 0.5 * sMask + strk * 0.6);
  float lanes = smoothstep(0.55, 0.8, SM.x * 0.7 + S.x * 0.3) * (0.4 + 0.6 * sMask + strk * 0.5);
  float runAmt = streakAmt * vert * fMid;
  col = mix(col, col * vec3(0.50, 0.48, 0.45), clamp(runs * 0.85 * runAmt, 0.0, 0.85));
  col = mix(col, col * vec3(0.70, 0.68, 0.65), clamp(lanes * 0.45 * runAmt, 0.0, 0.6));
  float wash = smoothstep(0.62, 0.85, S2.y) * vert * 0.35 * streakAmt;
  col = mix(col, col * vec3(1.10, 1.09, 1.07), wash * (1.0 - runs));

  // ---- heavy weathering (opt-in, uMS; ref 5 hero temple): denser runs, black crust in sheltered
  // zones (undersides, crevices), lichen colonies thicker, ochre iron stains — all fine-grained
  if (uMS.x + uMS.y > 0.0) {
    vec4 G2 = cgN4(vec3(p.x * 1.3, p.y * 0.07, p.z * 1.3) + 29.0);
    float runs2 = smoothstep(0.58, 0.8, SF.y) * smoothstep(0.0, 0.05, fract(-p.y * 0.3 + SM.w * 2.0)) * (1.0 - fract(-p.y * 0.3 + SM.w * 2.0));
    col = mix(col, col * vec3(0.55, 0.53, 0.50), clamp(runs2 * (0.5 + 0.5 * strk) * 0.75 * uMS.x * vert, 0.0, 0.8) * fMid);
    float crust = clamp(cav * 1.4 + max(-n.y, 0.0) * 0.5, 0.0, 1.0) * smoothstep(0.35, 0.6, M.z);
    col = mix(col, col * vec3(0.48, 0.46, 0.44), crust * 0.6 * uMS.x);
    col = mix(col, vec3(0.13, 0.13, 0.12), clamp(dots * 0.35 * uMS.x, 0.0, 0.6));
    float och = smoothstep(0.58, 0.78, G2.y * 0.6 + Lb.z * 0.4);
    col = mix(col, col * vec3(1.03, 0.84, 0.62), clamp(och * 0.5 * uMS.y, 0.0, 0.8));
  }

  // ---- grime in crevices + masonry joints
  col = mix(col, col * vec3(0.50, 0.47, 0.42), cav * (0.55 + 0.35 * weather));
  col = mix(col, col * vec3(0.42, 0.40, 0.37), cgJoint * 0.85);
  col = mix(col, col * vec3(0.66, 0.64, 0.60), cgJointChip * 0.6 * fHi);
  // 浮雕：地子（凹底）积灰偏暗，凸面略亮
  if (cgRelOn > 0.5) col *= mix(vec3(0.58, 0.56, 0.53), vec3(1.04), cgRelH); // r5：底面压暗（0.66→0.58），镜头 7 迷宫矮墙的卷草/回纹带在 4K 下更清楚
  // ---- worn edges: lighter, with darker chips
  float chip = smoothstep(0.6, 0.76, H.y) * edge * uMQ.w;
  col = mix(col, col * 1.07, edge * 0.6);
  col = mix(col, col * vec3(0.62, 0.60, 0.56), chip * 0.8);

  // ---- (r7) 近景精细档：晶粒、细脉、块间色差、细裂纹、雨痕加深、棱边磕损
  if (uMClose > 0.0) {
    float fc = cgFC;
    float fadeG = 1.0 - smoothstep(0.003, 0.014, cgPix);          // 晶粒在像素 < ~1 cm 时可见
    vec4 G = cgN4(cgR2 * p * 140.0 + 3.0);                          // ~7 mm 晶粒
    vec4 G2 = cgN4(p * 47.0 + 17.0);                                // ~2 cm 晶簇
    cgGrain = G.x;
    float gr = (G.x - 0.5) * 0.09 * fadeG + (G2.x - 0.5) * 0.06;
    float sparkle = smoothstep(0.8, 0.94, G.y) * 0.05 * fadeG;      // 方解石亮晶
    col *= 1.0 + (gr + sparkle) * fc;
    // 云絮状的石料色差（10–30 cm）与稀疏的细小风化凹点（深色、2–5 mm，不再是满面麻点）
    vec4 Cl = cgN4(p * 3.1 + 51.0);
    col *= 1.0 + ((Cl.x - 0.5) * 0.14 + (Cl.y - 0.5) * 0.06) * fc;
    col = mix(col, col * vec3(0.55, 0.53, 0.5), smoothstep(0.88, 0.96, G.z) * smoothstep(0.4, 0.7, Cl.z) * 0.6 * fadeG * fc);
    // 细脉：扭曲域里的窄等值线，灰中带一点青
    // 方向性细脉：沿一斜向成组、被两级噪声扭曲的平行细线，大尺度掩码截成一段段（不成闭合圈）
    vec4 Vw = cgN4(p * vec3(0.35, 0.22, 0.35) + 31.0);
    vec4 Vw2 = cgN4(cgR1 * p * 1.4 + 9.0);
    float vt = dot(p, vec3(0.55, 0.8, -0.35)) * 1.6 + (Vw.x - 0.5) * 0.9 + (Vw2.x - 0.5) * 0.25;   // 扭曲幅度小于方向项：不出闭合圈
    float fvt = fwidth(vt) + 1e-5, dvt = abs(fract(vt) - 0.5);
    float fineVein = (1.0 - smoothstep(0.0, 1.0, (dvt - 0.0) / fvt)) * smoothstep(0.55, 0.7, Vw.z) * smoothstep(0.3, 0.6, Vw2.y) * mix(0.4, 1.0, 1.0 - smoothstep(0.004, 0.02, cgPix));
    float softVein = (1.0 - smoothstep(0.0, 0.05, dvt)) * smoothstep(0.45, 0.7, Vw.z);
    col = mix(col, col * vec3(0.80, 0.82, 0.84), clamp((fineVein * 0.75 + softVein * 0.3) * (0.4 + uMQ.z) * fc, 0.0, 0.6));
    // 块间色差（砌块、鼓段、铺地各自一块石料）
    float blk = (cgBlockId - 0.5) * step(0.5, aux.w);
    col *= 1.0 + blk * 0.14 * fc;
    col = mix(col, col * vec3(1.02, 0.99, 0.95), smoothstep(0.6, 0.9, cgBlockId) * 0.5 * fc * step(0.5, aux.w));
    // 细裂纹与两侧积灰
    col = mix(col, col * vec3(0.34, 0.33, 0.31), cgCrack * 0.85 * fc);
    col = mix(col, col * vec3(0.86, 0.85, 0.82), cgCrackHalo * fc);
    // 雨痕加深（立面），水平面积灰落在低洼处
    col = mix(col, col * vec3(0.62, 0.60, 0.57), clamp(runs * 0.35 * streakAmt * vert * fc, 0.0, 0.4));
    float dust = smoothstep(0.55, 0.8, M.y * 0.6 + G2.z * 0.4) * up;
    col = mix(col, col * vec3(0.88, 0.85, 0.80), dust * 0.35 * fc);
  }

  // ---- moss: up-facing + crevices
  float moss = smoothstep(0.50, 0.68, L.z + 0.35 * up + 0.35 * cav - 0.25 * vert) * mossAmt;
  vec3 mossCol = mix(vec3(0.075, 0.095, 0.03), vec3(0.17, 0.18, 0.07), H.w);
  col = mix(col, mossCol, clamp(moss, 0.0, 0.92));

  // ---- interior darkening / wet
  col *= 1.0 - uMR.y;
  col = mix(col, col * 0.62, uMR.z * (0.4 + 0.6 * vert));

  diffuseColor.rgb *= col * uMTint;
  if (uMDebug > 0.5) diffuseColor.rgb = vec3(0.0);
  diffuseColor.a = 1.0;
`;

const MARBLE_ROUGH = /* glsl */ `
  {
    float cav2 = clamp(vCgAux.x, 0.0, 1.0), edge2 = (vCgAux.w > 7.35 && vCgAux.w < 7.55) ? 0.0 : clamp(vCgAux.y, 0.0, 1.0);
    float rn = cgN4(cgP * 2.3).x;
    float r = uMQ.x + 0.14 * (rn - 0.5) + 0.18 * cav2 - 0.12 * uMQ.y * (1.0 - cav2) + 0.06 * edge2;
    r = mix(r, 0.35, uMR.z * 0.6);
    if (uMClose > 0.0) r += ((cgGrain - 0.5) * 0.16 + cgCrack * 0.25) * cgFC;
    roughnessFactor = clamp(r, 0.18, 0.98);
  }
`;

const MARBLE_NORMAL = /* glsl */ `
  {
    float dist = length(cameraPosition - cgP);
    float fHi = 1.0 - smoothstep(6.0, 70.0, dist);
    float fMid = 1.0 - smoothstep(30.0, 260.0, dist);
    if (fMid > 0.0) {
      vec3 q = cgR2 * cgP * 15.0;
      vec4 a0 = cgN4(q), ax = cgN4(q + vec3(0.35, 0.0, 0.0)), ay = cgN4(q + vec3(0.0, 0.35, 0.0)), az = cgN4(q + vec3(0.0, 0.0, 0.35));
      vec3 g = transpose(cgR2) * vec3(ax.x - a0.x, ay.x - a0.x, az.x - a0.x) / 0.35;
      float pit = smoothstep(0.32, 0.18, a0.x);
      vec3 q2 = cgP * 2.2 + 13.0;
      vec4 b0 = cgN4(q2), bx = cgN4(q2 + vec3(0.3, 0.0, 0.0)), by = cgN4(q2 + vec3(0.0, 0.3, 0.0)), bz = cgN4(q2 + vec3(0.0, 0.0, 0.3));
      vec3 g2 = vec3(bx.y - b0.y, by.y - b0.y, bz.y - b0.y) / 0.3;
      vec3 bump = g * (0.05 + 0.12 * pit) * fHi + g2 * 0.04 * fMid * (0.4 + uMP.x);
      if (uMClose > 0.0) {
        // r7 近景：去掉大部分均匀麻点（读作海绵）与 2 m 级鼓包（读作枕头），换成细晶粒起伏
        bump -= (g * (0.03 + 0.11 * pit) * fHi + g2 * 0.032 * fMid * (0.4 + uMP.x)) * cgFC;
        vec3 qg = cgR1 * cgP * 70.0 + 5.0;
        vec4 c0 = cgN4(qg), cx = cgN4(qg + vec3(0.3, 0.0, 0.0)), cy = cgN4(qg + vec3(0.0, 0.3, 0.0)), cz = cgN4(qg + vec3(0.0, 0.0, 0.3));
        vec3 gg = transpose(cgR1) * vec3(cx.x - c0.x, cy.x - c0.x, cz.x - c0.x) / 0.3;
        float fadeG = 1.0 - smoothstep(0.004, 0.02, cgPix);
        bump += gg * 0.012 * fadeG * cgFC;
      }
      // masonry joint groove: tilt normals across the joint (fake bevel)
      cgBump = (bump - cgN * dot(bump, cgN)) * (1.0 - uMQ.y * 0.7);
    }
    if (cgRelOn > 0.5) cgBump += cgRelBump - cgN * dot(cgRelBump, cgN);
    if (uMClose > 0.0) cgBump += cgCrackDir * cgCrack * 0.35 * cgFC;   // r7：裂纹的 V 形槽
  }
`;

const MARBLE_AO = /* glsl */ `
  float cavA = clamp(vCgAux.x, 0.0, 1.0);
  float aoV = cgAOVolume(cgP, cgN);
  cgAO = aoV * aoV * (1.0 - 0.55 * cavA) * (1.0 - 0.5 * cgJoint);
  // approximate one-bounce GI from sunlit floors / walls into porches, ceilings and cella
  float occl = (1.0 - aoV) * (uAOOn > 0.5 ? 1.0 : 0.0);
  totalEmissiveRadiance += diffuseColor.rgb * uBounce * occl * (0.55 + 0.45 * max(-cgN.y, 0.0)) * (1.0 - 0.5 * cavA);
`;

const MARBLE_DEBUG_EMISSIVE = /* glsl */ `
  if (uMDebug > 2.5) { vec3 uvw = (uAOMat * vec4(cgP, 1.0)).xyz; totalEmissiveRadiance = (uMDebug > 3.5) ? texture(uAOA, uvw).rgb : clamp(uvw, 0.0, 1.0); }
  else if (uMDebug > 0.5) totalEmissiveRadiance = vec3(cgAOVolume(cgP, cgN)) * (uMDebug > 1.5 ? vec3(uAOOn, 1.0, 0.0) : vec3(1.0));
`;

/** shared bounce-fill radiance (warm). Scale with the sun if needed: BOUNCE.value.setRGB(...) */
export const BOUNCE = { value: new THREE.Vector3(0.30, 0.28, 0.255) }; // r5b: was 0.40/0.32/0.24 (× cream albedo → orange cella / porch walls, shots 5/6)

/**
 * (xiyanglou r7) 全局近景精细档开关（所有 marbleMaterial 共享）：0 = 原样（镜头 1–11），1 = 近景镜头。
 * 由 modules/xiyanglou.js 在 engine.onShot 里按 shot.close 设置；单个材质可用 overrides.close = 0 退出。
 */
export const MARBLE_CLOSE = { value: 0 };

/** shared debug switch: 1 = AO volume (unlit), 2 = AO × (uAOOn,1,0), 3 = volume uvw, 4 = raw AO texture */
export const MARBLE_DEBUG = { value: 0 };

// --------------------------------------------------------------------------- presets
const PRESETS = {
  weathered: { weather: 0.75, lichen: 0.75, moss: 0.0, streaks: 0.85, rough: 0.62, polish: 0.15, veins: 0.8, chips: 0.7, warmth: 0.35 },
  polished: { weather: 0.25, lichen: 0.2, moss: 0.0, streaks: 0.3, rough: 0.34, polish: 0.8, veins: 1.0, chips: 0.2, warmth: 0.25 },
  ruined: { weather: 1.0, lichen: 1.0, moss: 0.25, streaks: 1.0, rough: 0.78, polish: 0.0, veins: 0.6, chips: 1.0, warmth: 0.45, crust: 0.85 },
  mossy: { weather: 1.0, lichen: 0.9, moss: 0.75, streaks: 1.0, rough: 0.82, polish: 0.0, veins: 0.5, chips: 1.0, warmth: 0.35, wet: 0.15, crust: 0.5 },
  interior: { weather: 0.5, lichen: 0.3, moss: 0.0, streaks: 0.4, rough: 0.7, polish: 0.1, veins: 0.6, chips: 0.3, warmth: 0.2, dark: 0.35 },
  // 圆明园（乾隆鼎盛期，维护良好）：轻度做旧，几乎无地衣，无黄斑；颜色由默认 tint 校到美术圣经的目标反照率
  hanbaiyu: { weather: 0.22, lichen: 0.08, moss: 0.0, streaks: 0.28, rough: 0.5, polish: 0.3, veins: 0.45, chips: 0.15, warmth: 0.0, tint: [0.945, 0.985, 1.05] },
  hanbaiyuCarved: { weather: 0.3, lichen: 0.1, moss: 0.0, streaks: 0.35, rough: 0.56, polish: 0.15, veins: 0.3, chips: 0.2, warmth: 0.0, tint: [0.93, 0.975, 1.045] },
  // xiyanglou r5：喷泉池中叠石（逐鹿、生肖池贝壳下）用的灰色湖石——反照率约 0.25，粗糙、带水渍与苔痕
  taihu: { weather: 0.85, lichen: 0.35, moss: 0.08, streaks: 0.8, rough: 0.84, polish: 0.0, veins: 0.15, chips: 0.6, warmth: 0.05, dark: 0.12, crust: 0.2, tint: [0.40, 0.425, 0.42] },
  qingbaishi: { weather: 0.35, lichen: 0.12, moss: 0.0, streaks: 0.3, rough: 0.66, polish: 0.1, veins: 0.25, chips: 0.25, warmth: 0.0, tint: [0.56, 0.63, 0.70] },
};

let _dummy3D = null;
export function dummy3DTexture() {
  if (!_dummy3D) {
    _dummy3D = new THREE.Data3DTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, 1);
    _dummy3D.format = THREE.RGBAFormat; _dummy3D.type = THREE.UnsignedByteType;
    _dummy3D.needsUpdate = true;
  }
  return _dummy3D;
}

/** AO uniforms for a material (shared by marble / metal). `ao` = AOVolume or null */
export function aoUniforms(ao) {
  return {
    uAOA: { value: ao ? ao.texA : dummy3DTexture() },
    uAOB: { value: ao ? ao.texB : dummy3DTexture() },
    uAOMat: { value: ao ? ao.worldToUvw.clone() : new THREE.Matrix4() },
    uAORot: { value: ao ? ao.worldToLocalRot.clone() : new THREE.Matrix3() },
    uAOOn: { value: ao ? 1 : 0 },
    uAOCell: { value: ao ? ao.cell : 1 },
    uNoise3D: { value: noiseTexture() },
  };
}

/**
 * @param {object} o
 * @param {'weathered'|'polished'|'ruined'|'mossy'|'interior'|'hanbaiyu'|'hanbaiyuCarved'|'qingbaishi'|'taihu'} [o.variant='weathered']
 * @param {number|string|THREE.Color} [o.tint]  multiplies albedo (default white)
 * @param {object} [o.ao] AO volume (src/arch/ao.js)
 * @param {boolean} [o.vertexColors] multiply by the geometry's `color` attribute
 * @param {number} [o.seed] shifts the noise so neighbouring buildings differ
 * @param {object} [o.overrides] any of weather, lichen, moss, streaks, rough, polish, veins, chips, warmth, dark, wet,
 *        heavy (0..1 opt-in dense rain-wash runs + black crust in sheltered zones), ochre (0..1 iron stains),
 *        crust (0..1 solid black lichen crusts; default 0.85 for 'ruined', 0.5 for 'mossy')
 * @param {number} [o.side] THREE.FrontSide (default) / DoubleSide
 */
export function marbleMaterial(o = {}) {
  const P = { wet: 0, dark: 0, ...(PRESETS[o.variant || 'weathered'] || PRESETS.weathered), ...(o.overrides || {}) };
  const tint = o.tint != null ? new THREE.Color(o.tint) : P.tint ? new THREE.Color(P.tint[0], P.tint[1], P.tint[2]) : new THREE.Color(0xffffff);
  const uniforms = {
    uMTint: { value: new THREE.Vector3(tint.r, tint.g, tint.b) },
    uMP: { value: new THREE.Vector4(P.weather, P.lichen, P.moss, P.streaks) },
    uMQ: { value: new THREE.Vector4(P.rough, P.polish, P.veins, P.chips) },
    uMR: { value: new THREE.Vector4(P.warmth, P.dark, P.wet, o.seed ?? 0) },
    uMS: { value: new THREE.Vector4(P.heavy ?? 0, P.ochre ?? 0, P.crust ?? 0, P.close ?? 1) },
    uMDebug: MARBLE_DEBUG,
    uMClose: MARBLE_CLOSE,
    uBounce: BOUNCE,
    ...aoUniforms(o.ao),
  };
  const mat = proceduralMaterial({
    name: 'marble-' + (o.variant || 'weathered'),
    params: { color: 0xffffff, roughness: P.rough, metalness: 0, vertexColors: !!o.vertexColors, side: o.side ?? THREE.FrontSide },
    uniforms,
    vertexHead: AUX_VERTEX_HEAD,
    vertexPre: AUX_VERTEX_PRE,
    head: MARBLE_HEAD,
    color: MARBLE_COLOR,
    roughness: MARBLE_ROUGH,
    normal: MARBLE_NORMAL,
    ao: MARBLE_AO,
    emissive: MARBLE_DEBUG_EMISSIVE,
  });
  mat.userData.marble = P;
  return mat;
}

/** convenience: change AO volume of an existing marble/metal material */
export function setMaterialAO(mat, ao) {
  const U = mat.userData.cgUniforms;
  if (!U || !U.uAOOn) return;
  const u = aoUniforms(ao);
  for (const k in u) U[k].value = u[k].value;
}
