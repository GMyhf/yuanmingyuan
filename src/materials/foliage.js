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
  diffuseColor.a *= mix(1.0, smoothstep(0.05, 0.26, vgFace), uCardFade);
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
  float vgK = uTransl * (uCardFade > 0.0 ? 1.0 : 0.5) * vgOut;
  vec3 vgSky = uSunIrr * 0.07 * normalize(uZenith + vec3(0.35)) * 1.6;
  totalEmissiveRadiance += vgTint * vgK * (uSunIrr * vgSunT * 0.2 + vgSky * vgSkyT * 0.5);
}
`;

// r5b (colour): base albedo / ambient / interior darkening lowered (≈ ×0.7 gain, ×0.85 amb, ×0.8 deepK; ×0.62 made near shaded cypresses read black, shot 6): graded foliage
// was OkLab L 0.36-0.47 vs refs 0.21-0.33 and the grade had to pull greens down; sunlit tips of broadleaf / shrubs warmer
// and more saturated (vegetation request), less blue in the crown interiors
// 每个树种：color × 图集 × gain ≈ 线性反照率；柳/槐偏黄绿，松柏偏蓝黑绿（ART_BIBLE：0.04–0.15）
// r2：阔叶与松类 deepK 上调 ~0.06–0.08（低机位近景大树的背光面不再发黑）
const SPECIES = {
  bai: { relief: 0.6, amb: 1.0, gain: 2.6, up: 0.18, color: '#a3a896', rough: 0.8, tip: [1.35, 1.3, 0.75], deep: [0.95, 1.0, 0.95], dry: [1.08, 1.02, 0.85], tipAmt: 0.85, deepK: 0.42, transl: 0.45, vari: 1.1 },
  pine: { amb: 1.05, gain: 1.65, up: 0.3, color: '#949e86', rough: 0.7, tip: [1.25, 1.22, 0.8], deep: [0.85, 0.98, 1.0], dry: [1.1, 1.02, 0.82], tipAmt: 0.6, deepK: 0.4, transl: 0.45, vari: 0.8 },
  baipi: { amb: 1.05, gain: 1.9, up: 0.3, color: '#9aa68a', rough: 0.7, tip: [1.25, 1.22, 0.85], deep: [0.85, 0.98, 1.0], dry: [1.1, 1.02, 0.85], tipAmt: 0.6, deepK: 0.42, transl: 0.45, vari: 0.8 },
  // r4：柳色由亮黄绿收为沉一些的橄榄绿（ref3/ref4）：去掉嫩黄梢、降低逆光透射与反照率，略带灰
  willow: { amb: 1.05, gain: 1.12, up: 0.35, color: '#a2a286', rough: 0.62, tip: [1.1, 1.08, 0.84], deep: [0.86, 0.94, 0.88], dry: [1.08, 1.03, 0.86], tipAmt: 0.45, deepK: 0.5, transl: 0.5, vari: 0.75 },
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
    uFolNear: FOL_NEAR, uIsBlob: { value: 0 }, uSunIrr: SKY.uSunIrr, uZenith: SKY.uZenith, uSunDirT: SKY_SUN_DIR,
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
`;

const BARK_COLOR = /* glsl */ `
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
`;

const BARK_NORMAL = /* glsl */ `
{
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
cgAO = mix(0.4, 1.0, smoothstep(0.05, 0.5, vgBarkH(vAux))) * mix(0.5, 1.0, clamp(vFol.x, 0.0, 1.0));
`;

export function barkMaterial(species) {
  const key = 'bark:' + species;
  if (_cache.has(key)) return _cache.get(key);
  const b = BARK[species] || BARK.huai;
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
