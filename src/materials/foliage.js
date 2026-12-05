// 叶片 + 树皮材质族（归属：vegetation；其他模块可引用）。移植自 athenaion（MIT），改为北京乡土树种：
//   针叶：bai（侧柏/桧柏）、pine（油松）、baipi（白皮松）；阔叶：willow（垂柳）、huai（国槐）、elm（榆）、
//   ginkgo（银杏）、wutong（梧桐）、peach（桃杏）、bamboo（竹）、shrub（灌木）。
// Foliage + bark material family (owned by the vegetation agent; others may import).
//
//   foliageMaterials(species)  → { blob, card }  opaque clump material and alpha-tested card material
//   barkMaterial(species)      → procedural bark (fissures, plates, lichen, moss) driven by aAux coords
//   billboardMaterial(species) → far-LOD camera-facing impostor (procedural silhouette)
//   windDepthMaterial()        → custom depth material reproducing the wind sway for shadow maps
//   WIND                       → shared uniforms { uWindTime, uWindAmp }  (vegetation module animates)
//
// Geometry contract (see src/vegetation/util.js): attributes aFol (vec4) and aAux (vec2).
//   aFol.x interior AO (0 deep .. 1 outer), aFol.y tip factor, aFol.z per-clump random, aFol.w sway weight.
// Bent ("volumetric") normals: card/clump normals point away from the crown centre; the shader
// ignores the face direction so both sides of a card light like part of the crown volume.
import * as THREE from 'three';
import { proceduralMaterial, col } from '../core/materials.js';
import { SKY } from '../core/sky.js';
import { ATMO } from '../core/atmosphere.js';

/** 第 7 轮：近景镜头（shots.js CLOSE_SHOTS）打开树皮近看细节；vegetation 模块按镜头设 0/1 */
export const BARK_NEAR = { value: 0 };
/**
 * 第 8 轮：人眼高度的叶片着色（vegsys）。VegSystem 每次分档时按 engine.shot.close 设 0/1（URL ?vegNear=1 强制）。
 * = 0 时所有叶片材质的着色与第 7 轮逐像素相同（镜头 1–11 不变）。= 1 时：
 *   叶卡：按真实叶面朝向算薄叶透射（太阳 + 天光），背光面不再发黑；外层叶卡的法线部分取真实叶面朝向（片片明暗不同）；
 *   叶团：轮廓处（掠射）按叶片尺度的 Voronoi 镂空，打碎"生菜"式的圆疙瘩边，并叠加细一级的叶簇凹凸。
 */
export const FOL_NEAR = { value: 0 };

export const WIND = {
  uWindTime: { value: 0 },
  uWindAmp: { value: 1 },
};

const VERT_HEAD = /* glsl */ `
attribute vec4 aFol;
attribute vec2 aAux;
varying vec4 vFol;
varying vec2 vAux;
uniform float uWindTime;
uniform float uWindAmp;
`;

// runs after <begin_vertex> (object space, before instancing)
const VERT_WIND = /* glsl */ `
vFol = aFol; vAux = aAux;
vec3 vgIP = vec3(0.0);
#ifdef USE_INSTANCING
  vgIP = instanceMatrix[3].xyz;
#endif
float vgPh = dot(vgIP, vec3(0.071, 0.013, 0.053));
float vgW = aFol.w * aFol.w * uWindAmp;
vec2 vgS = vec2(sin(uWindTime * 0.83 + vgPh) + 0.35 * sin(uWindTime * 2.3 + vgPh * 1.7),
                0.6 * cos(uWindTime * 0.61 + vgPh * 1.3));
transformed.xz += vgS * vgW * 0.08;
float vgF = sin(uWindTime * 5.7 + vgPh * 3.0 + dot(position, vec3(2.1, 1.7, 2.9)));
transformed += normal * (vgF * 0.015 * aFol.y * uWindAmp);
`;

const FRAG_HEAD = /* glsl */ `
varying vec4 vFol;
varying vec2 vAux;
uniform vec3 uTipTint;
uniform vec3 uDeepTint;
uniform vec3 uDryTint;
uniform float uTipAmt;
uniform float uDeep;
uniform float uTransl;
uniform float uVar;
uniform float uRelief;
uniform float uAmb;
uniform float uUpBias;
uniform float uGain;
uniform float uCardFade;
uniform float uFolNear;   // 第 8 轮：人眼高度 = 1
uniform float uIsBlob;    // 叶团材质 = 1（叶卡、billboard = 0）
uniform float uScat;      // 第 9 轮：人眼高度的冠内多次散射补光强度（按树种）
uniform float uTranslN;   // 第 9 轮：人眼高度的薄叶透射强度（缺省 = transl）
uniform vec2 uFadeN;      // 第 9 轮：人眼高度的叶卡掠射淡出区间（针叶类放宽，见 FOL_COLOR）
uniform vec3 uSunIrr;     // 太阳辐照度（颜色 × 强度，sky.js）
uniform vec3 uZenith;     // 天顶色（只取色相）
uniform vec3 uSunDirT;    // 朝向太阳（= ATMO.uSunDir）
// 叶片尺度的胞元：F1、F2、胞元随机值（叶团轮廓镂空用）
vec3 vgLeafCell(vec3 p){
  vec3 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = cgHash33(i + g);
    vec3 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = o.x; } else if (d < d2) { d2 = d; }
  }
  return vec3(sqrt(d1), sqrt(d2), id);
}
// 叶卡的真实叶面法线（世界空间，朝向相机一侧）
vec3 vgFaceN(vec3 p, vec3 V){ vec3 n = normalize(cross(dFdx(p), dFdy(p))); return dot(n, V) < 0.0 ? -n : n; }
// (uGain: per-species albedo factor; effective linear albedo ≈ atlas × color × gain: cypress ≈ 0.034 (r5b),
//  olive ≈ 0.053, broadleaf ≈ 0.048, pine ≈ 0.041, shrubs ≈ 0.041 green channel (crown AO darkens further))
// leaf-cluster micro relief (object space, so it sticks to each instance)
float vgRelief(vec3 o, float r){ return cgVnoise3(o * 3.2 + r * 7.0) * 0.62 + cgVnoise3(o * 8.5 + 3.0) * 0.38; }
`;

// foliage colour: interior darkening, sunlit young tips, per-instance + per-clump variation,
// slow world-space patches (drier / lusher stands)
const FOL_COLOR = /* glsl */ `
float vgAO = clamp(vFol.x, 0.0, 1.0);
float vgTip = clamp(vFol.y, 0.0, 1.0);
vec3 c = diffuseColor.rgb;
c *= mix(uDeep, 1.0, vgAO);
c = mix(c, c * uDeepTint, (1.0 - vgAO) * 0.6);
c = mix(c, c * uTipTint, vgTip * uTipAmt);
float vgR = vFol.z;
c *= 1.0 + uVar * (vgR - 0.5) * 0.5;
float vgWv = cgVnoise2(cgP.xz * 0.013 + vec2(cgSeed * 3.7, 0.0));
c = mix(c, c * uDryTint, smoothstep(0.45, 0.95, vgWv) * 0.6 * uVar);
c *= (0.88 + 0.24 * cgSeed) * uGain;
#ifdef USE_FOG
// 远景树冠补偿（ATMO.uFolFar）：远处 LOD 没有近景受光叶梢，平均反照率偏低，按距离提亮
c *= 1.0 + uFolFar.x * smoothstep(uFolFar.y, uFolFar.z, length(cameraPosition - cgP));
#endif
if (uRelief > 0.0) c *= mix(1.0, 0.55 + 0.75 * vgRelief(cgO + cgSeed * 13.7, vFol.z), uRelief);
diffuseColor.rgb = c;
// r6：叶片卡侧对视线时淡出（alpha 测试剔除）。2 m 大小的叶卡掠射时被压成一道道细长笔触，
// 4K 下树冠像"刷子抹过"的团块；按几何面法线与视线夹角把掠射卡片溶掉，露出后面的卡片与叶团
if (uCardFade > 0.0) {
  vec3 vgNg = normalize(cross(dFdx(cgP), dFdy(cgP)));
  float vgFace = abs(dot(vgNg, cgV));
  // 第 9 轮：人眼高度下针叶类（油松、白皮松、侧柏）放宽到约 0.12–0.42：掠射 10–20° 的针叶卡被压扁 3–5 倍，
  // mip 把针叶平均成深色、覆盖率仍过阈值，冠顶外剩一串深色短划（conifer 报告）。FOL_NEAR = 0 时不变
  vec2 vgFr = mix(vec2(0.05, 0.26), uFadeN, uFolNear);
  diffuseColor.a *= mix(1.0, smoothstep(vgFr.x, vgFr.y, vgFace), uCardFade);
}
// 第 8 轮（人眼高度）：叶团轮廓镂空。以天空为背景时叶团的边缘是一圈光滑的圆疙瘩（"生菜"）；
// 按几何法线与视线的掠射程度，用叶片尺度（约 12–20 cm）的 Voronoi 胞元整片地剔除，边缘读成一片片叶子和透光的缝。
if (uFolNear > 0.5 && uIsBlob > 0.5) {
  vec3 vgNg = normalize(cross(dFdx(cgP), dFdy(cgP)));
  float vgGraz = 1.0 - abs(dot(vgNg, cgV));
  vec3 vgO = cgO * 6.5 + cgSeed * 17.0;
  vec3 vgC = vgLeafCell(vgO);
  float vgCut = smoothstep(0.42, 0.95, vgGraz) * (0.55 + 0.45 * (1.0 - clamp(vFol.x, 0.0, 1.0) * 0.4));
  if (vgC.z < vgCut * 0.9 - 0.08) discard;
  // 胞元边缘（叶缘）一圈暗线 + 胞元间明暗跳动：叶片一片片可数
  float vgEdge = smoothstep(0.0, 0.12, vgC.y - vgC.x);
  diffuseColor.rgb *= mix(0.78, 1.04, vgEdge) * (0.9 + 0.2 * vgC.z);
}
`;

const FOL_NORMAL = /* glsl */ `
// bent normals, biased upward: foliage facing down still sees sky through the gaps of the crown
normal = normalize( normalize( vNormal ) + ( viewMatrix * vec4( 0.0, uUpBias, 0.0, 0.0 ) ).xyz );
// 第 8 轮（人眼高度）：外层叶卡的法线部分取真实叶面朝向（朝相机一侧），每片叶卡有自己的明暗；
// 叶面背着太阳时的暗面由 FOL_EMISSIVE 的透射补上
if (uFolNear > 0.5 && uCardFade > 0.0) {
  vec3 vgFn = vgFaceN(cgP, cgV);
  normal = normalize( mix( normal, ( viewMatrix * vec4( vgFn, 0.0 ) ).xyz, 0.3 * smoothstep(0.25, 0.9, vFol.x) ) );
}
if (uRelief > 0.0) {
  float h = vgRelief(cgO + cgSeed * 13.7, vFol.z);
  vec3 dpx = dFdx(cgP), dpy = dFdy(cgP);
  vec3 N = normalize(vCgWorldNormal);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  vec3 nb = normalize(abs(det) * N - grad * (0.22 * uRelief));
  cgBump = (nb - N) * step(1e-10, abs(det));
}
`;

const FOL_ROUGH = /* glsl */ `
roughnessFactor = clamp(roughnessFactor - 0.12 * vFol.y, 0.3, 1.0);
`;

const FOL_AO = /* glsl */ `
cgAO = mix(0.52, 1.0, clamp(vFol.x, 0.0, 1.0)) * uAmb;
#ifdef USE_FOG
// 远处冠内 AO 放松（远级 LOD 叶团少、冠隙看不见，AO 再乘上去整团发黑）
cgAO = mix(cgAO, uAmb, uFolFar.w * smoothstep(uFolFar.y, uFolFar.z, length(cameraPosition - cgP)));
#endif
// foliage: rough, sub-pixel leaves → much weaker sky reflection than a smooth surface
reflectedLight.indirectSpecular *= 0.3 * cgAO;
// 叶片卡片的边缘法线在逆光时会产生白色闪点：直射高光压到很弱
reflectedLight.directSpecular *= 0.22;
`;

// cheap sun transmission through thin outer foliage (back-lit glow)
const FOL_EMISSIVE = /* glsl */ `
{
  // warm bounce light from the sunlit ground onto the underside of crowns (the sky-only IBL has none)
  float vgDown = clamp(0.5 - 0.5 * normalize(vCgWorldNormal).y, 0.0, 1.0);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.2, 0.17, 0.11) * (0.35 + 0.65 * vgDown) * mix(0.5, 1.0, clamp(vFol.x, 0.0, 1.0));
}
#ifdef USE_FOG
{
  float vgBack = pow(max(dot(-cgV, uSunDir), 0.0), 4.0);
  float vgEdge = 1.0 - abs(dot(normalize(vCgWorldNormal), cgV));
  totalEmissiveRadiance += diffuseColor.rgb * uSunColor * (vgBack * (0.35 + 0.65 * vgEdge) * uTransl * (0.3 + 0.7 * vFol.y) * vFol.x);
}
#endif
// 第 8 轮（人眼高度）：薄叶透射。叶卡按真实叶面朝向：太阳在叶片背面时，透过叶片的光（偏黄绿）；
// 从下往上看时叶片背后是天空，天光透过来。只给外层（vFol.x 大）的叶，冠内的叶本来就在阴影里。
// 叶团没有真实叶面，用弯曲法线的一半强度近似。
if (uFolNear > 0.5) {
  vec3 vgFn = uCardFade > 0.0 ? vgFaceN(cgP, cgV) : normalize(vCgWorldNormal);
  float vgOut = uCardFade > 0.0 ? smoothstep(0.05, 0.75, clamp(vFol.x, 0.0, 1.0)) : smoothstep(0.3, 0.95, clamp(vFol.x, 0.0, 1.0));
  float vgSunT = max(-dot(vgFn, uSunDirT), 0.0);
  float vgSkyT = clamp(0.5 - 0.5 * vgFn.y, 0.0, 1.0);
  vec3 vgTint = diffuseColor.rgb * vec3(1.15, 1.2, 0.55);       // 透射光比反射光更黄、更饱和
  float vgK = uTranslN * (uCardFade > 0.0 ? 1.0 : 0.5) * vgOut;
  vec3 vgSky = uSunIrr * 0.07 * normalize(uZenith + vec3(0.35)) * 1.6;
  totalEmissiveRadiance += vgTint * vgK * (uSunIrr * vgSunT * 0.2 + vgSky * vgSkyT * 0.5);
  // 第 9 轮：冠内多次散射。真实树冠里背光、自阴影的叶片仍被周围受光叶片透射 / 反射的绿光照着，
  // 所以背光面是偏黄绿的中暗调，不是发黑的橄榄绿。按太阳辐照度给一份与阴影无关的黄绿补光：
  // 外层（vFol.x 大）多、冠心少（冠心仍暗，体积感保留）；朝下的叶（仰视看到的冠底）略多一点（地面与下层叶的反光）。
  float vgIn = clamp(vFol.x, 0.0, 1.0);
  float vgDn = clamp(0.5 - 0.5 * normalize(vCgWorldNormal).y, 0.0, 1.0);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.92, 1.06, 0.62) * uSunIrr * (0.03 * uScat * mix(0.3, 1.0, vgIn) * (0.8 + 0.4 * vgDn));
}
`;

// r5b (colour): base albedo / ambient / interior darkening lowered (≈ ×0.7 gain, ×0.85 amb, ×0.8 deepK; ×0.62 made near shaded cypresses read black, shot 6): graded foliage
// was OkLab L 0.36-0.47 vs refs 0.21-0.33 and the grade had to pull greens down; sunlit tips of broadleaf / shrubs warmer
// and more saturated (vegetation request), less blue in the crown interiors
// 每个树种：color × 图集 × gain ≈ 线性反照率；柳/槐偏黄绿，松柏偏蓝黑绿（ART_BIBLE：0.04–0.15）
// r2：阔叶与松类 deepK 上调 ~0.06–0.08（低机位近景大树的背光面不再发黑）
const SPECIES = {
  bai: { relief: 0.6, amb: 1.0, gain: 2.6, up: 0.18, color: '#a3a896', rough: 0.8, tip: [1.35, 1.3, 0.75], deep: [0.95, 1.0, 0.95], dry: [1.08, 1.02, 0.85], tipAmt: 0.85, deepK: 0.42, transl: 0.45, vari: 1.1, fadeN: [0.12, 0.42] },
  pine: { amb: 1.05, gain: 1.65, up: 0.3, color: '#949e86', rough: 0.7, tip: [1.25, 1.22, 0.8], deep: [0.85, 0.98, 1.0], dry: [1.1, 1.02, 0.82], tipAmt: 0.6, deepK: 0.4, transl: 0.45, vari: 0.8, fadeN: [0.12, 0.42] },
  baipi: { amb: 1.05, gain: 1.9, up: 0.3, color: '#9aa68a', rough: 0.7, tip: [1.25, 1.22, 0.85], deep: [0.85, 0.98, 1.0], dry: [1.1, 1.02, 0.85], tipAmt: 0.6, deepK: 0.42, transl: 0.45, vari: 0.8, fadeN: [0.12, 0.42] },
  // r4：柳色由亮黄绿收为沉一些的橄榄绿（ref3/ref4）：去掉嫩黄梢、降低逆光透射与反照率，略带灰
  // r9：scat = 人眼高度的冠内散射补光（只在 FOL_NEAR = 1 时生效）；柳背光面不再是暗橄榄绿
  willow: { amb: 1.05, gain: 1.12, up: 0.35, color: '#a2a286', rough: 0.62, tip: [1.1, 1.08, 0.84], deep: [0.86, 0.94, 0.88], dry: [1.08, 1.03, 0.86], tipAmt: 0.45, deepK: 0.5, transl: 0.5, vari: 0.75, scat: 1.6, translN: 0.72 },
  // r4：槐、榆收成中绿——向阳梢的黄色减弱（4K 下树冠顶读成一片黄绿高光）
  // r6：槐、榆向阳梢再收约 10%（director r6：近景树冠高光发白发黄）
  huai: { amb: 1.1, gain: 1.9, up: 0.3, color: '#979f7c', rough: 0.6, tip: [1.2, 1.2, 0.84], deep: [0.82, 0.95, 0.9], dry: [1.1, 1.02, 0.8], tipAmt: 0.55, deepK: 0.44, transl: 0.6, vari: 0.9 },
  elm: { amb: 1.1, gain: 1.9, up: 0.3, color: '#929a78', rough: 0.6, tip: [1.19, 1.18, 0.84], deep: [0.82, 0.95, 0.9], dry: [1.1, 1.02, 0.8], tipAmt: 0.53, deepK: 0.43, transl: 0.58, vari: 0.9 },
  ginkgo: { amb: 1.1, gain: 1.32, up: 0.3, color: '#98a280', rough: 0.55, tip: [1.2, 1.2, 0.8], deep: [0.85, 0.95, 0.88], dry: [1.12, 1.06, 0.78], tipAmt: 0.7, deepK: 0.45, transl: 0.8, vari: 0.8 },
  wutong: { amb: 1.1, gain: 1.6, up: 0.3, color: '#9aa27e', rough: 0.55, tip: [1.22, 1.2, 0.8], deep: [0.82, 0.95, 0.9], dry: [1.1, 1.04, 0.8], tipAmt: 0.7, deepK: 0.44, transl: 0.85, vari: 0.85 },
  peach: { amb: 1.1, gain: 1.7, up: 0.3, color: '#a0a49c', rough: 0.6, tip: [1.15, 1.15, 1.0], deep: [0.85, 0.95, 0.9], dry: [1.05, 1.0, 0.95], tipAmt: 0.5, deepK: 0.4, transl: 0.7, vari: 0.9 },
  bamboo: { amb: 1.1, gain: 1.6, up: 0.3, color: '#a0a87e', rough: 0.55, tip: [1.3, 1.26, 0.7], deep: [0.85, 0.95, 0.88], dry: [1.12, 1.05, 0.75], tipAmt: 0.7, deepK: 0.38, transl: 0.85, vari: 0.9 },
  shrub: { amb: 1.1, gain: 2.1, up: 0.3, color: '#8a9270', rough: 0.72, tip: [1.38, 1.3, 0.7], deep: [0.8, 0.95, 0.9], dry: [1.15, 1.02, 0.75], tipAmt: 0.75, deepK: 0.34, transl: 0.5, vari: 1.0 },
};
SPECIES.thicket = SPECIES.shrub;

const _cache = new Map();
// 透射用的太阳方向：FOL_EMISSIVE 的透射项不在 USE_FOG 宏里，自带一份（与 ATMO.uSunDir 共用同一个值对象）
const SKY_SUN_DIR = ATMO.uSunDir;

function folUniforms(sp) {
  return {
    uWindTime: WIND.uWindTime, uWindAmp: WIND.uWindAmp,
    uTipTint: { value: new THREE.Vector3(...sp.tip) },
    uDeepTint: { value: new THREE.Vector3(...sp.deep) },
    uDryTint: { value: new THREE.Vector3(...sp.dry) },
    uTipAmt: { value: sp.tipAmt }, uDeep: { value: sp.deepK },
    uTransl: { value: sp.transl }, uVar: { value: sp.vari }, uRelief: { value: 0 }, uAmb: { value: sp.amb ?? 1.0 }, uUpBias: { value: sp.up ?? 0.5 }, uGain: { value: sp.gain ?? 1.0 },
    uCardFade: { value: 0 },
    uFolNear: FOL_NEAR, uIsBlob: { value: 0 }, uScat: { value: sp.scat ?? 1.0 }, uTranslN: { value: sp.translN ?? sp.transl }, uFadeN: { value: new THREE.Vector2(...(sp.fadeN || [0.05, 0.26])) }, uSunIrr: SKY.uSunIrr, uZenith: SKY.uZenith, uSunDirT: SKY_SUN_DIR,
  };
}

/**
 * @param {string} species 见 SPECIES
 * @param {THREE.Texture} map atlas
 * @returns {{blob: THREE.Material, card: THREE.Material}}
 */
export function foliageMaterials(species, map) {
  const key = 'fol:' + species + ':' + map.uuid;
  if (_cache.has(key)) return _cache.get(key);
  const sp = SPECIES[species] || SPECIES.huai;
  const mk = (card) => {
    const m = proceduralMaterial({
      name: `foliage-${species}-${card ? 'card' : 'blob'}`,
      params: {
        color: col(sp.color), roughness: sp.rough, metalness: 0, map,
        side: card ? THREE.DoubleSide : THREE.FrontSide,
        alphaTest: card ? 0.5 : 0,
        vertexColors: false,
      },
      uniforms: (() => { const u = folUniforms(sp); u.uRelief.value = card ? 0.0 : (sp.relief ?? 1.0); u.uCardFade.value = card ? 1.0 : 0.0; u.uIsBlob.value = card ? 0 : 1; return u; })(),
      vertexHead: VERT_HEAD,
      vertexPre: VERT_WIND,
      head: FRAG_HEAD,
      color: FOL_COLOR,
      normal: FOL_NORMAL,
      roughness: FOL_ROUGH,
      ao: FOL_AO,
      emissive: FOL_EMISSIVE,
    });
    if (card) { m.alphaToCoverage = true; m.shadowSide = THREE.DoubleSide; }
    return m;
  };
  const res = { blob: mk(false), card: mk(true) };
  _cache.set(key, res);
  return res;
}

// ---------------------------------------------------------------- far LOD impostors
// Camera-facing (cylindrical, around the tree's own axis) quads with a procedural silhouette:
// 2 triangles per far tree instead of 40-140. Geometry: billboardQuad() in src/vegetation/util.js
// (position = (±R, 0..H, 0), aAux = (±1, 0..1) normalised quad coords, uv over an opaque patch cell).
// The silhouette (uBBShape: 0 flame / 1 dome / 2 umbrella / 3 low mound) is cut with alphaTest and the
// normal is a rounded "crown" normal so the far trees keep a lit side, a shadow side and a dark base.
const BB_VERT = /* glsl */ `
#ifdef USE_INSTANCING
  mat4 vgM = modelMatrix * instanceMatrix;
#else
  mat4 vgM = modelMatrix;
#endif
vec3 vgCam = (inverse(vgM) * vec4(cameraPosition, 1.0)).xyz;      // camera in object space
vec2 vgD = vgCam.xz; float vgL = length(vgD); vgD = vgL > 1e-4 ? vgD / vgL : vec2(0.0, 1.0);
vec3 vgRight = vec3(vgD.y, 0.0, -vgD.x);
transformed = vec3(0.0, position.y, 0.0) + vgRight * position.x;
float vgU = aAux.x, vgV = aAux.y;
float vgCv = uBBShape > 5.5 ? 0.55 : uBBShape > 4.5 ? 0.6 : uBBShape > 3.5 ? 0.62 : uBBShape > 2.5 ? 0.5 : uBBShape > 1.5 ? 0.72 : uBBShape > 0.5 ? 0.6 : 0.5;          // crown centre height
vec3 vgN = normalize(vgRight * vgU * 0.85 + vec3(0.0, 0.25 + 1.1 * (vgV - vgCv), 0.0) + vec3(vgD.x, 0.0, vgD.y) * 0.55);
objectNormal = vgN;
transformedNormal = vgN;
#ifdef USE_INSTANCING
{
  mat3 vgIm = mat3(instanceMatrix);
  transformedNormal /= vec3(dot(vgIm[0], vgIm[0]), dot(vgIm[1], vgIm[1]), dot(vgIm[2], vgIm[2]));
  transformedNormal = vgIm * transformedNormal;
}
#endif
transformedNormal = normalMatrix * transformedNormal;
vNormal = normalize(transformedNormal);
vFol = vec4(uBBShape < 0.5 ? 0.28 + 0.42 * vgV : 0.4 + 0.55 * smoothstep(0.0, 0.9, vgV), 0.5 * vgV * vgV, 0.5, 0.0);
vAux = aAux;
`;

// 剪影：0 尖塔/火焰（桧柏、侧柏）1 团状（槐、榆、梧桐、桃杏）2 平顶层片（油松）3 矮丘（灌木）
//       4 垂柳（圆顶 + 垂到低处的柳丝裙）5 竹丛（上部散开的羽状）6 卵圆尖顶（银杏、白皮松）
const BB_SHAPE = /* glsl */ `
{
  float u = vAux.x, v = vAux.y;
  float n = cgVnoise2(vec2(u * 2.6, v * (uBBShape < 0.5 ? 9.0 : 4.0)) + cgSeed * 37.0);
  float a;
  if (uBBShape < 0.5) {
    float w = 0.98 * pow(sin(3.14159 * min(1.0, v * 0.82 + 0.08)), 0.5) * (1.0 - 0.55 * v);
    a = step(abs(u), w * (0.78 + 0.4 * n));
  } else if (uBBShape < 1.5) {
    float n2 = cgVnoise2(vec2(u * 7.0, v * 7.0) + cgSeed * 19.0);
    float d = length(vec2(u, (v - 0.6) / 0.42));
    float edge = 0.88 + 0.34 * (n - 0.5) + 0.16 * (n2 - 0.5);
    a = max(step(d, edge), step(abs(u), 0.07) * step(v, 0.3));
    if (d > edge) diffuseColor.rgb *= 0.45;
  } else if (uBBShape < 2.5) {
    // 油松：几层扁平的叶片（层片状），树干在层间露出
    float tier = 0.0;
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float cy = 0.86 - fk * 0.2, hw = 0.95 - fk * 0.12 + 0.1 * cgHash12(vec2(cgSeed * 7.0, fk));
      float off = (cgHash12(vec2(fk, cgSeed * 3.0)) - 0.5) * 0.5;
      float d = length(vec2((u - off * 0.4) / hw, (v - cy) / 0.085));
      tier = max(tier, step(d, 0.95 + 0.4 * (n - 0.5)));
    }
    a = max(tier, step(abs(u + 0.06 * sin(v * 6.0 + cgSeed * 5.0)), 0.05) * step(v, 0.85));
    if (tier < 0.5) diffuseColor.rgb *= 0.45;
  } else if (uBBShape < 3.5) {
    float d = length(vec2(u, v / 0.95));
    a = step(d, 0.88 + 0.3 * (n - 0.5));
  } else if (uBBShape < 4.5) {
    // 垂柳：上半圆顶，下半竖向的柳丝条（锯齿状下缘）
    float d = length(vec2(u, (v - 0.62) / 0.4));
    float strands = cgVnoise2(vec2(u * 14.0 + cgSeed * 11.0, 0.5));
    float skirt = step(abs(u), 0.92) * step(0.12 + 0.45 * strands * (1.0 - abs(u) * 0.6), v) * step(v, 0.7);
    a = max(max(step(d, 0.92 + 0.22 * (n - 0.5)), skirt), step(abs(u), 0.06) * step(v, 0.4));
  } else if (uBBShape < 5.5) {
    // 竹丛：秆基收拢，中上部蓬松，顶端圆收
    float w = mix(0.3, 0.95, smoothstep(0.0, 0.5, v)) * (1.0 - 0.85 * smoothstep(0.72, 1.0, v));
    a = step(abs(u), w * (0.75 + 0.45 * n));
  } else {
    // 卵圆尖顶
    float w = 0.95 * pow(sin(3.14159 * min(1.0, v * 0.95 + 0.04)), 0.7) * (1.0 - 0.25 * v);
    a = max(step(abs(u), w * (0.8 + 0.35 * n)) * step(0.18, v), step(abs(u), 0.06) * step(v, 0.3));
  }
  diffuseColor.a = a;
}
`;

const BB_HEAD = /* glsl */ `
uniform float uBBShape;
`;

const BB_SHAPES = { bai: 0, huai: 1, elm: 1, wutong: 1, peach: 1, pine: 2, shrub: 3, thicket: 3, willow: 4, bamboo: 5, ginkgo: 6, baipi: 6 };
/** far-LOD impostor material for a species (shares the foliage colour pipeline) */
export function billboardMaterial(species, map) {
  const key = 'bb:' + species + ':' + map.uuid;
  if (_cache.has(key)) return _cache.get(key);
  const sp = SPECIES[species] || SPECIES.huai;
  const shape = BB_SHAPES[species] ?? 1;
  const u = folUniforms(sp);
  u.uBBShape = { value: shape };
  const m = proceduralMaterial({
    name: `foliage-${species}-bb`,
    params: { color: col(sp.color), roughness: Math.max(0.9, sp.rough), metalness: 0, map, side: THREE.DoubleSide, alphaTest: 0.5, vertexColors: false },
    uniforms: u,
    vertexHead: VERT_HEAD + 'uniform float uBBShape;\n',
    vertexPre: BB_VERT,
    head: FRAG_HEAD + BB_HEAD,
    color: BB_SHAPE + FOL_COLOR,
    normal: FOL_NORMAL,
    roughness: FOL_ROUGH,
    ao: FOL_AO,
    emissive: FOL_EMISSIVE,
  });
  m.alphaToCoverage = true;
  _cache.set(key, m);
  return m;
}

// a 亮面、b 次色、c 裂隙色、lichen 地衣/斑块色；scale = 纹理密度（环向, 纵向，每米）；plates 片状程度；
// patchy > 0：白皮松那样的迷彩剥落斑块；nodes > 0：竹节间距（米）
const BARK = {
  pine: { a: '#685044', b: '#4a3830', c: '#2a201a', lichen: '#7a7266', scale: [5.0, 2.6], plates: 0.7, rough: 0.9 },
  baipi: { a: '#d2cdbd', b: '#8e9a80', c: '#4a4a3c', lichen: '#a88f68', scale: [2.2, 1.4], plates: 0.9, patchy: 1, rough: 0.8 },
  bai: { a: '#6e6253', b: '#4f453a', c: '#221d18', lichen: '#8e8a78', scale: [12.0, 0.8], plates: 0.0, rough: 0.9 },
  willow: { a: '#5e574c', b: '#46403a', c: '#1c1915', lichen: '#8e8c78', scale: [6.0, 1.0], plates: 0.15, rough: 0.92 },
  huai: { a: '#4e4840', b: '#3a352f', c: '#181512', lichen: '#8c8a76', scale: [7.0, 1.4], plates: 0.35, rough: 0.92 },
  elm: { a: '#56504a', b: '#403a34', c: '#1a1714', lichen: '#8c8a76', scale: [8.0, 1.6], plates: 0.3, rough: 0.92 },
  ginkgo: { a: '#6a645a', b: '#4e4a42', c: '#1e1c18', lichen: '#9a9682', scale: [7.0, 1.2], plates: 0.25, rough: 0.9 },
  wutong: { a: '#74806a', b: '#5e6a54', c: '#3a4034', lichen: '#9aa088', scale: [3.0, 1.0], plates: 0.05, rough: 0.7 },
  peach: { a: '#5a3a32', b: '#432a25', c: '#1e1412', lichen: '#7e6e62', scale: [9.0, 6.0], plates: 0.2, rough: 0.7 },
  bamboo: { a: '#7d8c46', b: '#5f7034', c: '#3c4424', lichen: '#a6a46a', scale: [4.0, 0.5], plates: 0.0, nodes: 0.32, rough: 0.45 },
  shrub: { a: '#5a4f42', b: '#433a30', c: '#1e1a15', lichen: '#8a8670', scale: [10.0, 3.0], plates: 0.3, rough: 0.9 },
};
BARK.thicket = BARK.shrub;

// 第 9 轮（bark）：近景树皮（BARK_NEAR = 1 时取代上面的着色；= 0 时着色与第 8 轮逐像素相同）。
//   style 1 油松龟甲厚鳞块（下部）+ 红褐薄片（上部与大枝）；2 纵裂交织脊（槐、柳、榆、银杏）；3 纵向撕裂长条（侧柏）；
//   4 斑块剥落（白皮松）。scale：主块密度（环向、纵向，块 / 米）；up：上部薄片密度；xc：横裂把纵脊切段的程度；
//   depth：裂缝深（米，陡峭视差 + 高度场法线）；top 板面 / wall 片缘新鲜层 / deep 缝底 / upc 油松上部红褐 / moss 苔藓
//   auxK：aAux → 米（pine.js 把油松的 aAux 乘了 BARK_UV [2.4, 1.5]）；upH：油松转红褐的离根高度 (m)
const BARK_NEAR_SP = {
  pine: { style: 1, scale: [14.0, 4.6], up: [24.0, 8.0], xc: 0, depth: 0.034, top: '#615c56', wall: '#523528', deep: '#21150f', upc: '#8c5238', moss: '#4e5a2c', auxK: [1 / 2.4, 1 / 1.5], upH: [3.2, 7.5] },
  huai: { style: 2, scale: [17.0, 2.4], xc: 0.55, depth: 0.026, top: '#5d5850', wall: '#3c3732', deep: '#131110', moss: '#4a5530' },
  willow: { style: 2, scale: [14.0, 1.9], xc: 0.3, depth: 0.03, top: '#6c6457', wall: '#4a4238', deep: '#16130f', moss: '#4f5a2e' },
  elm: { style: 2, scale: [20.0, 3.2], xc: 0.75, depth: 0.02, top: '#6a645b', wall: '#4c4037', deep: '#18140f', moss: '#4f5a2e' },
  ginkgo: { style: 2, scale: [14.0, 2.0], xc: 0.4, depth: 0.018, top: '#706a60', wall: '#4e4a42', deep: '#1e1c18', moss: '#55603a' },
  bai: { style: 3, scale: [13.0, 0.9], xc: 0, depth: 0.016, top: '#786856', wall: '#5e3f2c', deep: '#1c1611', moss: '#4f5a2e' },
  baipi: { style: 4, scale: [9.0, 6.0], xc: 0, depth: 0.007, top: '#d6d2c6', wall: '#7f8c70', deep: '#4a4a3c', moss: '#6a7448' },
};

const BARK_HEAD = /* glsl */ `
varying vec4 vFol;
varying vec2 vAux;
uniform vec3 uBarkA;
uniform vec3 uBarkB;
uniform vec3 uBarkC;
uniform vec3 uLichen;
uniform vec2 uBarkScale;
uniform float uPlates;
uniform float uPatchy;
uniform float uNodes;
uniform float uBarkNear;   // 第 7 轮：近景镜头 = 1（树皮近看细节），其余 = 0（画面不变）
float vgBarkH(vec2 b){
  // b.x around (m), b.y along (m)
  // 第 7 轮近景：树皮块域扭曲（不再是规则的六边形格），块内再分小鳞片、片缘层层翘起、细纤维与横裂
  vec2 b0 = b;
  if (uBarkNear > 0.5) b += vec2(cgVnoise2(b * vec2(2.3, 1.1)) - 0.5, cgVnoise2(b * vec2(1.6, 0.9) + 5.0) - 0.5) * vec2(1.0 / uBarkScale.x, 1.0 / uBarkScale.y) * 1.1;
  vec3 v = cgVoronoi2(vec2(b.x * uBarkScale.x, b.y * uBarkScale.y));
  float crack = smoothstep(0.02, 0.22, v.y - v.x);             // plate edges
  float fib = cgVnoise2(vec2(b.x * 38.0, b.y * 4.0));           // long fibres
  float stri = cgVnoise2(vec2(b.x * 14.0 + cgVnoise2(b * 3.0) * 2.0, b.y * 0.9));
  float h = mix(stri, crack, uPlates) * 0.75 + fib * 0.25;
  if (uBarkNear > 0.5) {
    vec3 v2 = cgVoronoi2(vec2(b.x * uBarkScale.x * 2.6, b.y * uBarkScale.y * 2.1) + 3.1);
    float sub = smoothstep(0.01, 0.1, v2.y - v2.x);
    float layer = fract((v.y - v.x) * 9.0 + v.z * 3.0);           // 片缘的层层剥落台阶
    float flake = cgVnoise2(b0 * vec2(90.0, 30.0)) * 0.6 + cgVnoise2(b0 * vec2(200.0, 60.0)) * 0.4;
    float xcrk = 1.0 - smoothstep(0.0, 0.12, abs(cgVnoise2(vec2(b0.x * 6.0, b0.y * 26.0)) - 0.5));
    h = h * mix(1.0, 0.72 + 0.28 * sub, uPlates) + 0.05 * (layer - 0.5) * crack * uPlates + 0.1 * (flake - 0.5) - 0.06 * xcrk * (1.0 - uPlates);
  }
  return h;
}
// ---------------- 第 9 轮（bark）：近景树皮高度场（BARK_NEAR = 1 且 uBarkStyle > 0）----------------
uniform float uBarkStyle;
uniform vec2 uAuxK;
uniform float uBarkDepth;
uniform vec4 uNearScale;   // xy 主块密度，zw 油松上部薄片密度
uniform float uXc;
uniform vec3 uNTop;
uniform vec3 uNWall;
uniform vec3 uNDeep;
uniform vec3 uNUp;
uniform vec3 uMoss;
uniform vec2 uUpH;
uniform vec3 uSunDirB;
// 颜色钩子里算好，法线 / AO 钩子取用（片元着色器全局变量）
vec3 vgNBump;
float vgNAO;
float vgNFp;   // 像素足迹（米 / 像素）
float vgNUp;   // 油松上部红褐薄片权重
// Voronoi：x F1，y F2 − F1（≈ 到块缘的距离），z 胞随机；rel = 当前点相对胞心（胞单位）
// vgNMerge：最近两胞的"合并"随机值（对称）——小于阈值的相邻两块之间只留浅裂（块大小不一、成组）
float vgNMerge;
float vgNOri;   // 最近块缘的走向：1 = 竖缝（左右相邻），0 = 横缝（上下相邻）
vec3 vgVor(vec2 p, out vec2 rel){
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0, id2 = 0.0; vec2 r1 = vec2(0.0), r2 = vec2(1.0, 0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = cgHash22(i + g) * 0.8 + 0.1;
    vec2 r = g + o - f;
    float d = dot(r, r);
    float h = cgHash12(i + g);
    if (d < d1) { d2 = d1; id2 = id; r2 = r1; d1 = d; id = h; r1 = r; } else if (d < d2) { d2 = d; id2 = h; r2 = r; }
  }
  rel = -r1;
  d1 = sqrt(d1);
  vgNMerge = fract((id + id2) * 37.13 + id * id2 * 11.7);
  vec2 dr = r2 - r1;
  vgNOri = smoothstep(0.35, 0.75, abs(dr.x) / max(length(dr), 1e-4));
  return vec3(d1, sqrt(d2) - d1, id);
}
// h：1 = 外表面，0 = 缝底；inf：x 块随机，y 板面度（0 缝 → 1 板面），z 片缘新鲜层权重
float vgNearH(vec2 b, out vec3 inf){
  float fpk = 1.0 - smoothstep(0.004, 0.02, vgNFp);   // 像素足迹大时细碎项淡出（防闪烁）
  float h = 1.0;
  inf = vec3(0.5, 1.0, 0.0);
  vec2 w = vec2(cgVnoise2(b * vec2(2.2, 0.8)), cgVnoise2(b * vec2(1.8, 0.7) + 9.3)) - 0.5;
  if (uBarkStyle < 1.5) {
    // 油松老干：纵向拉长、大小不一的龟甲厚鳞块；块缘分层台阶、上缘翘起；块面再分浅裂小鳞片
    vec2 q = b * uNearScale.xy + w * vec2(1.1, 1.0);
    vec2 rel; vec3 v = vgVor(q, rel);
    float ori = vgNOri;
    // 竖向深纵裂宽而深；横裂窄、浅（块底不到缝底）；约 40% 的上下相邻块之间只有浅横裂 → 厚鳞块纵向拉长、大小不一
    float mg = 1.0 - (1.0 - smoothstep(0.38, 0.48, vgNMerge)) * (1.0 - ori);
    float wid = (0.16 + 0.26 * cgVnoise2(b * vec2(5.0, 1.4) + 2.0)) * mix(0.55, 1.25, ori);
    // 缝缘参差（不是光滑的弧线）
    float jag = (cgVnoise2(b * vec2(90.0, 45.0)) - 0.5) * 0.1 + (cgVnoise2(b * vec2(31.0, 14.0)) - 0.5) * 0.1;
    float pl = smoothstep(0.02, wid, v.y + jag * mix(0.4, 1.0, fpk));
    pl = max(pl, 0.4 * (1.0 - ori));
    pl = mix(mix(0.72, 1.0, smoothstep(0.0, 0.06, v.y)), pl, mg);
    float st = pl * 3.0;
    float terr = (floor(st) + smoothstep(0.5, 1.0, fract(st))) / 3.0;
    float plt = mix(pl, terr, 0.7 * fpk);
    float top = 0.8 + 0.12 * (v.z - 0.5) + 0.1 * smoothstep(-0.25, 0.45, rel.y) - 0.06 * smoothstep(0.2, 0.6, length(rel * vec2(1.4, 0.8)));
    vec2 rel2; vec3 v2 = vgVor(q * vec2(2.3, 1.8) + 4.1, rel2);
    top -= 0.14 * (1.0 - smoothstep(0.0, 0.1, v2.y)) * fpk;
    top += 0.05 * smoothstep(-0.2, 0.4, rel2.y) * fpk;
    top += (0.1 * (cgVnoise2(b * vec2(70.0, 26.0)) - 0.5) + 0.06 * (cgVnoise2(b * vec2(180.0, 90.0)) - 0.5)) * fpk;
    // 板面细横纹（薄层剥落的层理）
    top -= 0.045 * (1.0 - smoothstep(0.0, 0.16, abs(fract(b.y * 30.0 + cgVnoise2(b * vec2(9.0, 4.0)) * 0.7 + v.z * 3.0) - 0.5))) * fpk * smoothstep(0.3, 0.8, pl);
    float fib = 0.1 * cgVnoise2(vec2(b.x * 55.0, b.y * 5.0));
    h = mix(fib, top, plt);
    inf = vec3(v.z, pl, smoothstep(0.02, 0.2, pl) * (1.0 - smoothstep(0.55, 0.95, pl)));
    if (vgNUp > 0.01) {
      // 上部与大枝：红褐薄片，浅、片缘微翘
      vec2 ru; vec3 vu = vgVor(b * uNearScale.zw + w * vec2(1.2, 0.6), ru);
      float fe = smoothstep(0.0, 0.06, vu.y);
      float hu = 0.78 + 0.12 * smoothstep(-0.3, 0.5, ru.y) * fe - 0.3 * (1.0 - fe) + 0.05 * (cgVnoise2(b * vec2(60.0, 20.0)) - 0.5) * fpk;
      h = mix(h, hu, vgNUp);
      inf = mix(inf, vec3(vu.z, fe, (1.0 - fe) * 0.6), vgNUp);
    }
  } else if (uBarkStyle < 2.5) {
    // 槐 / 柳 / 榆 / 银杏：纵向拉长的胞 = 交织纵脊，横裂把脊切段（槐、榆多，柳少）
    vec2 q = b * uNearScale.xy + w * vec2(1.8, 0.5);
    vec2 rel; vec3 v = vgVor(q, rel);
    float mg = smoothstep(0.25, 0.35, vgNMerge);   // 部分相邻脊只隔浅沟：脊宽不一、分叉合并
    float wid = 0.14 + 0.24 * cgVnoise2(b * vec2(4.0, 1.0) + 1.0);
    float jag = (cgVnoise2(b * vec2(70.0, 20.0)) - 0.5) * 0.1 + (cgVnoise2(b * vec2(25.0, 6.0)) - 0.5) * 0.1;
    float rg = pow(smoothstep(0.0, wid, v.y + jag * mix(0.4, 1.0, fpk)), 0.75);
    rg = mix(mix(0.7, 1.0, smoothstep(0.0, 0.08, v.y)), rg, mg);
    float xc = 1.0 - smoothstep(0.0, 0.06, abs(cgVnoise2(vec2(b.x * 3.0 + v.z * 7.0, b.y * uNearScale.y * 5.0)) - 0.5));
    rg *= 1.0 - 0.75 * xc * uXc;
    float top = 0.8 + 0.12 * (v.z - 0.5) - 0.08 * smoothstep(0.15, 0.5, abs(rel.x))
              + (0.14 * (cgVnoise2(vec2(b.x * 45.0, b.y * 4.0)) - 0.5) + 0.08 * (cgVnoise2(b * vec2(110.0, 40.0)) - 0.5)
                 - 0.1 * (1.0 - smoothstep(0.0, 0.06, abs(cgVnoise2(b * vec2(30.0, 9.0)) - 0.5)))) * fpk;
    h = mix(0.08 * cgVnoise2(vec2(b.x * 50.0, b.y * 4.0)), top, rg);
    inf = vec3(v.z, rg, smoothstep(0.05, 0.3, rg) * (1.0 - smoothstep(0.5, 0.9, rg)) * 0.6);
  } else if (uBarkStyle < 3.5) {
    // 侧柏：纵向长条纤维撕裂，条缘单侧翘起
    vec2 q = b * uNearScale.xy + w * vec2(1.2, 0.3);
    vec2 rel; vec3 v = vgVor(q, rel);
    float rg = smoothstep(0.0, 0.1, v.y);
    float fibre = cgVnoise2(vec2(b.x * 60.0 + w.x * 3.0, b.y * 2.5)) * 0.6 + cgVnoise2(vec2(b.x * 140.0, b.y * 6.0)) * 0.4;
    float top = 0.72 + 0.14 * (v.z - 0.5) + 0.12 * smoothstep(-0.4, 0.4, rel.x) + 0.18 * (fibre - 0.5) * mix(0.4, 1.0, fpk);
    h = mix(0.15 * fibre, top, rg);
    inf = vec3(v.z, rg, (1.0 - smoothstep(-0.2, 0.3, rel.x)) * rg * 0.5);
  } else {
    // 白皮松：大块剥落斑，斑块厚薄不同（新斑低、老斑高），斑缘一圈翘起的薄缘
    vec2 q = b * uNearScale.xy + w * 0.6 + 5.0;
    vec2 rel; vec3 v = vgVor(q, rel);
    float e = smoothstep(0.0, 0.035, v.y);
    float top = 0.7 + 0.25 * floor(v.z * 3.0) / 2.0 + 0.04 * (cgVnoise2(b * 40.0) - 0.5) * fpk;
    float lip = 0.08 * (1.0 - smoothstep(0.035, 0.1, v.y));
    h = mix(0.4, top + lip, e);
    inf = vec3(v.z, e, 0.0);
  }
  return h;
}
float vgNearHf(vec2 b){ vec3 i; return vgNearH(b, i); }
`;

const BARK_COLOR = /* glsl */ `
if (uBarkNear > 0.5 && uBarkStyle > 0.5) {
  // ---- 第 9 轮近景：陡峭视差 + 高度场法线 + 缝内自阴影 ----
  vec2 b0 = vAux * uAuxK;
  vgNFp = max(length(fwidth(b0)), 1e-5);
  vgNUp = uUpH.y > 0.0 ? max(smoothstep(uUpH.x, uUpH.y, cgO.y), smoothstep(0.02, 0.12, vFol.w)) : 0.0;
  vec3 N = cgN;
  vec3 dp1 = dFdx(cgP), dp2 = dFdy(cgP);
  vec2 du1 = dFdx(b0), du2 = dFdy(b0);
  vec3 T = cross(dp2, N) * du1.x + cross(N, dp1) * du2.x;
  vec3 B = cross(dp2, N) * du1.y + cross(N, dp1) * du2.y;
  float okF = step(1e-12, dot(T, T)) * step(1e-12, dot(B, B));
  T = okF > 0.5 ? normalize(T - N * dot(T, N)) : vec3(1.0, 0.0, 0.0);
  B = okF > 0.5 ? normalize(B - N * dot(B, N)) : vec3(0.0, 1.0, 0.0);
  vec3 Vt = vec3(dot(cgV, T), dot(cgV, B), dot(cgV, N));
  // 像素足迹 < 4 mm 才做满视差，> 1.2 cm 关掉；掠射（轮廓附近）淡出
  float pomK = uBarkDepth * okF * (1.0 - smoothstep(0.004, 0.012, vgNFp)) * smoothstep(0.1, 0.3, Vt.z);
  vec2 b = b0;
  if (pomK > 1e-5) {
    vec2 P = Vt.xy / max(Vt.z, 0.3) * pomK;
    // 步数随掠射角增加（正视 10 步，掠射 28 步），免得斜看时出现分层台阶纹
    float ns = floor(mix(28.0, 10.0, clamp(Vt.z, 0.0, 1.0)));
    float dd = 1.0 / ns;
    vec2 db = P * dd;
    float d = 0.0, hd = 1.0 - vgNearHf(b);
    float dPrev = 0.0, hPrev = hd; vec2 bPrev = b;
    for (int i = 0; i < 28; i++) {
      if (float(i) >= ns) break;
      if (d >= hd) break;
      bPrev = b; dPrev = d; hPrev = hd;
      b -= db; d += dd; hd = 1.0 - vgNearHf(b);
    }
    float a0 = hPrev - dPrev, a1 = hd - d;
    b = mix(bPrev, b, clamp(a0 / max(a0 - a1, 1e-5), 0.0, 1.0));
  }
  vec3 inf; float h = vgNearH(b, inf);
  // 高度场法线（有限差分，步长随像素足迹）
  float ep = max(vgNFp * 0.75, 0.0015);
  vec2 g = vec2(vgNearHf(b + vec2(ep, 0.0)) - vgNearHf(b - vec2(ep, 0.0)), vgNearHf(b + vec2(0.0, ep)) - vgNearHf(b - vec2(0.0, ep))) / (2.0 * ep);
  g *= uBarkDepth * 1.3 * (1.0 - 0.5 * smoothstep(0.006, 0.03, vgNFp));
  vec3 nb = normalize(N - T * g.x - B * g.y);
  vgNBump = nb - N;
  // 缝内自阴影：沿太阳方向在高度场里走 5 步
  float sh = 0.0;
  vec3 Lt = vec3(dot(uSunDirB, T), dot(uSunDirB, B), dot(uSunDirB, N));
  if (pomK > 1e-5 && Lt.z > 0.05 && h < 0.97) {
    vec2 sl = Lt.xy / max(Lt.z, 0.12) * uBarkDepth;
    for (int i = 1; i <= 5; i++) {
      float s = float(i) * 0.2 * (1.0 - h);
      sh = max(sh, (vgNearHf(b + sl * s) - (h + s)) * 5.0);
    }
    sh = clamp(sh, 0.0, 1.0) * (pomK / uBarkDepth);
  }
  // 颜色：板面风化灰褐 → 片缘新鲜层红褐 → 缝底近黑
  vec3 c = mix(uNWall, uNTop, smoothstep(0.3, 0.85, inf.y));
  c = mix(c, uNWall * 1.1, inf.z * 0.45);
  c *= 0.84 + 0.32 * inf.x;
  c = mix(c, uNWall * 0.95, smoothstep(0.55, 0.95, fract(inf.x * 7.31)) * 0.45 * inf.y);   // 部分鳞块偏褐
  if (uBarkStyle > 3.5) {
    // 白皮松：斑块灰白 / 灰绿 / 赭黄
    vec3 pc = inf.x < 0.4 ? uNTop : inf.x < 0.75 ? uNWall : uLichen;
    c = mix(uNDeep, pc * (0.9 + 0.2 * cgVnoise2(b * 9.0)), inf.y);
  }
  float bloom = cgVnoise2(b * vec2(5.0, 2.0) + 7.0) * 0.6 + cgVnoise2(b * 19.0) * 0.4;
  c = mix(c, c * vec3(1.15, 1.13, 1.1), smoothstep(0.5, 0.8, bloom) * inf.y * 0.6);
  c = mix(uNDeep, c, smoothstep(0.06, 0.5, h));
  if (vgNUp > 0.01) {
    vec3 cu = uNUp * (0.8 + 0.4 * inf.x);
    cu = mix(cu * 0.62, cu, smoothstep(0.35, 0.8, inf.y));
    cu = mix(uNDeep * 1.4, cu, smoothstep(0.25, 0.6, h));
    // 薄片间残留的灰褐老皮
    cu = mix(cu, uNTop * 0.95, smoothstep(0.62, 0.8, cgVnoise2(b * vec2(9.0, 3.5) + 2.0)) * 0.55);
    c = mix(c, cu, vgNUp);
  }
  // 地衣（偏北的板面上的灰绿壳斑）与苔藓（北侧、根部、缝里，少量）
  float north = smoothstep(-0.15, 0.75, -N.z);
  float low = 1.0 - smoothstep(0.15, 1.4, cgO.y);
  float li = cgVnoise2(b * vec2(7.0, 4.0) + 11.0) * 0.6 + cgVnoise2(b * 26.0) * 0.4;
  c = mix(c, uLichen, smoothstep(0.66, 0.8, li + 0.08 * north) * smoothstep(0.6, 0.85, h) * 0.5);
  float mz = cgVnoise2(b * vec2(6.0, 3.0) + 3.0) * 0.6 + cgVnoise2(b * 21.0) * 0.4;
  float moss = smoothstep(0.62, 0.8, mz + 0.22 * north * low + 0.18 * low + 0.12 * (1.0 - h) * north - 0.08) * max(north, low);
  c = mix(c, uMoss * (0.75 + 0.5 * mz), moss * 0.5);
  c *= 0.9 + 0.2 * cgSeed;
  c *= mix(0.55, 1.0, clamp(vFol.x, 0.0, 1.0));
  c *= 1.0 - 0.45 * sh;
  vgNAO = mix(0.3, 1.0, smoothstep(0.0, 0.6, h)) * mix(0.5, 1.0, clamp(vFol.x, 0.0, 1.0));
  diffuseColor.rgb = c;
} else {
vec2 b = vAux;
float h = vgBarkH(b);
vec3 v = cgVoronoi2(vec2(b.x * uBarkScale.x, b.y * uBarkScale.y));
vec3 c = mix(uBarkB, uBarkA, smoothstep(0.25, 0.85, h + 0.25 * (v.z - 0.5)));
c = mix(uBarkC, c, smoothstep(0.12, 0.45, h));
// lichen + sun-bleaching blotches
float li = cgVnoise2(b * vec2(6.0, 4.0) + 11.0) * 0.65 + cgVnoise2(b * 23.0) * 0.35;
c = mix(c, uLichen, smoothstep(0.62, 0.78, li) * 0.55);
// moss/damp near the root and on the underside
float base = 1.0 - smoothstep(0.0, 0.18, vFol.w);
c = mix(c, c * vec3(0.55, 0.62, 0.42), base * 0.6 * smoothstep(0.3, 0.7, cgVnoise2(b * 5.0)));
if (uPatchy > 0.0) {
  // 白皮松：大块剥落斑（灰白 / 灰绿 / 赭黄），斑块边缘暗线
  vec3 pv = cgVoronoi2(vec2(b.x * 3.4, b.y * 2.2) + 5.0);
  vec3 pc = pv.z < 0.4 ? uBarkA : pv.z < 0.75 ? uBarkB : uLichen;
  c = mix(c, pc * (0.9 + 0.2 * cgVnoise2(b * 9.0)), uPatchy * smoothstep(0.02, 0.12, pv.y - pv.x));
}
if (uNodes > 0.0) {
  // 竹节：节环略亮略凸，节下一圈白粉
  float f = fract(b.y / uNodes);
  c *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.025, f)) + 0.18 * (1.0 - smoothstep(0.0, 0.08, abs(f - 0.04)));
  c = mix(c, vec3(0.55, 0.56, 0.48), 0.3 * smoothstep(0.96, 1.0, f));
}
c *= 0.9 + 0.2 * cgSeed;
c *= mix(0.55, 1.0, clamp(vFol.x, 0.0, 1.0));
diffuseColor.rgb = c;
}
`;

const BARK_NORMAL = /* glsl */ `
if (uBarkNear > 0.5 && uBarkStyle > 0.5) {
  cgBump = vgNBump;
} else {
  float h = vgBarkH(vAux);
  vec3 dpx = dFdx(cgP), dpy = dFdy(cgP);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 N = cgN;
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  float k = 0.035;
  vec3 nb = normalize(abs(det) * N - grad * k);
  cgBump = (nb - N) * step(1e-9, abs(det));
}
`;

const BARK_AO = /* glsl */ `
if (uBarkNear > 0.5 && uBarkStyle > 0.5) cgAO = vgNAO; else
cgAO = mix(0.4, 1.0, smoothstep(0.05, 0.5, vgBarkH(vAux))) * mix(0.5, 1.0, clamp(vFol.x, 0.0, 1.0));
`;

export function barkMaterial(species) {
  const key = 'bark:' + species;
  if (_cache.has(key)) return _cache.get(key);
  const b = BARK[species] || BARK.huai;
  const nr = BARK_NEAR_SP[species] || null;
  const m = proceduralMaterial({
    name: `bark-${species}`,
    params: { color: 0xffffff, roughness: b.rough, metalness: 0 },
    uniforms: {
      uWindTime: WIND.uWindTime, uWindAmp: WIND.uWindAmp,
      uBarkA: { value: srgbVec(b.a) }, uBarkB: { value: srgbVec(b.b) }, uBarkC: { value: srgbVec(b.c) },
      uLichen: { value: srgbVec(b.lichen) },
      uBarkScale: { value: new THREE.Vector2(...b.scale) }, uPlates: { value: b.plates },
      uPatchy: { value: b.patchy || 0 }, uNodes: { value: b.nodes || 0 },
      uBarkNear: BARK_NEAR,
      // 第 9 轮近景树皮
      uBarkStyle: { value: nr ? nr.style : 0 }, uAuxK: { value: new THREE.Vector2(...(nr?.auxK || [1, 1])) },
      uBarkDepth: { value: nr ? nr.depth : 0 }, uXc: { value: nr ? nr.xc : 0 },
      uNearScale: { value: new THREE.Vector4(...(nr ? nr.scale : [1, 1]), ...(nr?.up || [1, 1])) },
      uNTop: { value: srgbVec(nr ? nr.top : b.a) }, uNWall: { value: srgbVec(nr ? nr.wall : b.b) }, uNDeep: { value: srgbVec(nr ? nr.deep : b.c) },
      uNUp: { value: srgbVec(nr?.upc || b.a) }, uMoss: { value: srgbVec(nr ? nr.moss : '#4e5a2c') },
      uUpH: { value: new THREE.Vector2(...(nr?.upH || [0, 0])) },
      uSunDirB: ATMO.uSunDir,
    },
    vertexHead: VERT_HEAD,
    vertexPre: VERT_WIND,
    head: BARK_HEAD,
    color: BARK_COLOR,
    normal: BARK_NORMAL,
    ao: BARK_AO,
  });
  _cache.set(key, m);
  return m;
}

function srgbVec(hex) { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); }

/** depth material that applies the same wind sway (three copies map/alphaTest/side per object) */
export function windDepthMaterial(card = false) {
  const key = 'depth:' + (card ? 'card' : 'opaque');
  if (_cache.has(key)) return _cache.get(key);
  const m = new THREE.MeshDepthMaterial();
  m.userData.shaderKey = 'vg-wind-depth-v1';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = WIND.uWindTime;
    shader.uniforms.uWindAmp = WIND.uWindAmp;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n{\n${VERT_WIND}\n}`);
  };
  m.customProgramCacheKey = () => 'vg-wind-depth-v1';
  if (card) m.alphaTest = 0.5;
  _cache.set(key, m);
  return m;
}
