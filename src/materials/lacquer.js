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

// ------------------------------------------------------------------ 第 7 轮：近景精模（close）
// 人眼高度的近景镜头里柱子、坐凳占画面 10–30%：在原漆面之上再加
//   断纹：一麻五灰地仗的漆皮开裂——立面以横向"蛇腹断"为主（裂缝沿水平方向、间距 1.5–3 cm，偶有竖向连缝），
//         水平面为"龟背断"（多边形小块）；裂缝发暗、略凹（法线），按屏幕导数抗锯齿，远处自动淡出；
//   剥落：成片断纹区里个别小块漆皮脱落，露出浅灰褐的灰地仗；
//   柱根：aux.w ≥ 10 时 aux.w - 10 = 离柱脚高度（米），0.45 m 以下泼溅泥污、发暗发灰、更粗糙；
//   顶面：积尘与磨亮（坐凳面中部更光滑）。
const CLOSE_COLOR = /* glsl */ `
  {
    vec3 pc = cgP + uLP.w * 7.0;
    float vert = 1.0 - abs(cgN.y);
    float dist = length(cameraPosition - cgP);
    float near = 1.0 - smoothstep(6.0, 30.0, dist);
    // 断纹：立面横向蛇腹断（y 方向压缩的胞元），水平面龟背断
    vec3 sc = mix(vec3(34.0, 34.0, 34.0), vec3(16.0, 58.0, 16.0), vert);
    vec2 vo = cgVoronoi3(pc * sc);
    float e = vo.y - vo.x;
    float aa = fwidth(e) * 1.2 + 0.015;
    float patchM = smoothstep(0.45, 0.7, cgN4(pc * 1.3 + 3.1).x) * (0.5 + 0.5 * smoothstep(0.35, 0.7, cgN4(pc * 4.1).y));
    // 第 8 轮：4K 下断纹网读成长颈鹿纹——线收细、覆盖面收小、压暗减半
    float crk = (1.0 - smoothstep(0.0, aa + 0.008, e)) * patchM * smoothstep(0.3, 0.6, cgN4(pc * 2.7 + 8.0).z) * near;
    // 剥落：断纹区内少数胞元整块脱落
    float cid = cgHash13(floor(pc * sc * 0.5) + 0.37);
    float flake = step(0.965, cid) * smoothstep(0.6, 0.85, patchM) * near * smoothstep(aa, aa + 0.08, e);
    vec3 ground = vec3(0.17, 0.15, 0.12);
    c = mix(c, ground * (0.8 + 0.3 * hi.x), flake * 0.85);
    c *= 1.0 - 0.2 * crk;
    // 柱根：泥污、磨损（aux.w = 10 + 高度）
    if (vCgAux.w >= 9.5) {
      float hb = vCgAux.w - 10.0;
      float g = 1.0 - smoothstep(0.04, 0.5 + 0.12 * (mid.x - 0.5), hb);
      float spl = smoothstep(0.45, 0.7, cgN4(pc * vec3(22.0, 6.0, 22.0)).z) * (1.0 - smoothstep(0.0, 0.32, hb));
      vec3 mud = vec3(0.11, 0.095, 0.075);
      c = mix(c, mix(c, vec3(dot(c, vec3(0.3, 0.5, 0.2))), 0.5) * 0.75, g * 0.7);
      c = mix(c, mud, clamp(spl * 0.6 + g * 0.18, 0.0, 0.8));
    }
    // 顶面积尘（坐凳、枋上皮）：凹处更多
    float up = smoothstep(0.7, 0.95, cgN.y);
    c = mix(c, vec3(0.16, 0.145, 0.12), up * (0.04 + 0.22 * cav) * (0.6 + 0.4 * lo.z));
    cgCloseCrack = crk;
    cgCloseFlake = flake;
  }
`;
const CLOSE_HEAD = /* glsl */ `
float cgCloseCrack = 0.0;
float cgCloseFlake = 0.0;
`;
const CLOSE_ROUGH = /* glsl */ `
  {
    float hb = vCgAux.w >= 9.5 ? vCgAux.w - 10.0 : 9.0;
    roughnessFactor = mix(roughnessFactor, 0.85, max(cgCloseCrack * 0.6, cgCloseFlake));
    roughnessFactor = mix(roughnessFactor, 0.8, 1.0 - smoothstep(0.05, 0.45, hb));
    // 坐面 / 扶手磨亮：朝上的面、棱边
    roughnessFactor = mix(roughnessFactor, 0.26, smoothstep(0.8, 0.98, cgN.y) * 0.5 * (1.0 - clamp(vCgAux.x, 0.0, 1.0)));
  }
`;
const CLOSE_NORMAL = /* glsl */ `
  {
    // 断纹凹缝、剥落块的台阶：高度（米）按屏幕导数做凹凸（Mikkelsen 法，同 painted.js）
    float hgt = -cgCloseCrack * 0.0007 - cgCloseFlake * 0.0005;
    vec3 sx = dFdx(cgP), sy = dFdy(cgP);
    vec3 R1 = cross(sy, cgN), R2 = cross(cgN, sx);
    float fDet = dot(sx, R1);
    vec3 grad = sign(fDet) * (dFdx(hgt) * R1 + dFdy(hgt) * R2);
    vec3 nn = normalize(abs(fDet) * cgN - grad);
    cgBump += nn - cgN;
  }
`;

// ------------------------------------------------------------------ 第 8 轮：坐凳面（close + seat）
// 坐凳面在镜头 13 里占画面下半，原精模的龟背断在水平面上读成"鳞片"。坐凳版不用断纹，改为：
//   木纹：沿凳长（uv.x，米）的年轮条纹（域扭曲 + 纤维细纹），隔着薄漆隐约透出；
//   磨损：朝上的坐面中部成片磨薄（漆色发灰发暗）→ 磨穿露出本色木（年轮清楚、沟里残留漆），棱边磨得更多；
//   顺纹细裂：漆皮沿木纹方向的细长裂缝；
//   粗糙度：坐磨处较光（0.3），露木处较糙（0.75）。
// uv 由 geom.box 写入（米）：顶面 u = 沿凳长、v = 横向；立面 u = 沿凳长、v = 竖向。
const SEAT_VHEAD = AUX_VERTEX_HEAD + /* glsl */ `varying vec2 vLUv;`;
const SEAT_VPRE = AUX_VERTEX_PRE + /* glsl */ `vLUv = uv;`;
const SEAT_HEAD = /* glsl */ `
varying vec2 vLUv;
float cgSeatWear = 0.0;   // 0 原漆 … 1 露木
float cgSeatPol = 0.0;    // 坐磨抛光
float cgSeatRing = 0.0;   // 年轮高度（法线用）
`;
const SEAT_COLOR = /* glsl */ `
  {
    vec2 su = vLUv + vec2(uLP.w * 3.1, 0.0);
    float pf = length(fwidth(su)) + 1e-5;            // 每像素跨多少米
    float nearS = 1.0 - smoothstep(0.006, 0.03, pf);
    float up = smoothstep(0.75, 0.95, cgN.y);
    // 年轮：沿 u 方向拉长，域扭曲成弧形纹
    float w1 = cgN4(vec3(su.x * 0.55, su.y * 2.5, 1.7)).x;
    float w2 = cgN4(vec3(su.x * 2.1, su.y * 9.0, 5.1)).y;
    float ring = su.y * (22.0 + 8.0 * w2) + w1 * 9.0 + w2 * 1.5 + su.x * 0.25;
    float fr = fract(ring);
    float aaR = clamp(fwidth(ring) * 1.5, 0.0, 0.5);
    float late = smoothstep(0.72 - aaR, 0.84 + aaR, fr) * (1.0 - smoothstep(0.9, 0.98, fr));   // 晚材（深色窄带）
    float fib = cgN4(vec3(su.x * 6.0, su.y * 220.0, 9.3)).z;                                   // 纤维细纹
    float grainT = mix(0.5, late * 0.75 + fib * 0.25, nearS * (1.0 - smoothstep(0.25, 0.6, aaR)));
    cgSeatRing = grainT;
    // 薄漆透出木纹
    c *= 0.95 + 0.1 * (0.5 - grainT) + 0.05 * (fib - 0.5) * nearS;
    // 磨损：坐面上一块块磨穿的漆皮（边缘清楚的不规则斑，横向中段更多），棱边成串的磕掉
    float pw = cgN4(vec3(su.x * 2.4, su.y * 7.0, 2.2)).x * 0.62 + cgN4(vec3(su.x * 8.0, su.y * 22.0, 6.6)).y * 0.38;
    float midBand = smoothstep(0.03, 0.1, su.y) * (1.0 - smoothstep(0.26, 0.34, su.y));
    float aaW = fwidth(pw) + 0.004;
    float wear = up * smoothstep(0.69 - aaW, 0.69 + aaW, pw + 0.08 * midBand);
    wear = max(wear, clamp(edge, 0.0, 1.0) * smoothstep(0.6 - aaW, 0.6 + aaW, pw));
    float halo = up * smoothstep(0.55, 0.66, pw + 0.08 * midBand) * (1.0 - wear);   // 磨穿处周围漆面磨薄发灰
    // 磨穿处年轮沟里残留漆（早材磨得深，漆留在晚材线里）
    float bare = wear * smoothstep(0.25, 0.55, (1.0 - grainT) + 0.25 * (fib - 0.5));
    vec3 wood = mix(vec3(0.2, 0.155, 0.11), vec3(0.11, 0.08, 0.055), clamp(late * 0.7 + (fib - 0.5) * 0.5 + 0.15, 0.0, 1.0)) * (0.88 + 0.24 * w2);
    vec3 thinC = mix(c, vec3(dot(c, vec3(0.3, 0.5, 0.2))) * 1.1 + vec3(0.02, 0.016, 0.01), 0.45);
    c = mix(c, thinC, halo * 0.45 * nearS);
    c = mix(c, c * 0.8, wear * (1.0 - bare) * 0.5 * nearS);
    c = mix(c, wood, bare * nearS);
    // 顺纹细裂（漆皮，未磨穿处）
    float crl = abs(fract(ring * 0.5 + 0.25 * w2) - 0.5);
    float crk = (1.0 - smoothstep(0.0, 0.02 + aaR, crl)) * smoothstep(0.65, 0.8, cgN4(vec3(su.x * 2.6, su.y * 5.0, 3.9)).w) * (1.0 - wear) * nearS;
    c *= 1.0 - 0.15 * crk;
    // 顶面积尘：凹处、未磨处
    c = mix(c, vec3(0.15, 0.14, 0.12), up * (1.0 - wear) * 0.06 * (0.5 + lo.z));
    cgSeatWear = bare * nearS;
    cgSeatPol = halo * nearS;
  }
`;
const SEAT_ROUGH = /* glsl */ `
  roughnessFactor = max(roughnessFactor, 0.58);   // 旧漆面发乌、不反天光
  roughnessFactor = mix(roughnessFactor, 0.4, cgSeatPol * 0.7);
  roughnessFactor = mix(roughnessFactor, 0.72, cgSeatWear);
`;
const SEAT_NORMAL = /* glsl */ `
  {
    // 露木处的年轮凹凸（早材软、磨得更低），按屏幕导数（Mikkelsen 法）
    float hgt = -cgSeatRing * 0.00035 * cgSeatWear;
    vec3 sx = dFdx(cgP), sy = dFdy(cgP);
    vec3 R1 = cross(sy, cgN), R2 = cross(cgN, sx);
    float fDet = dot(sx, R1);
    vec3 grad = sign(fDet) * (dFdx(hgt) * R1 + dFdy(hgt) * R2);
    vec3 nn = normalize(abs(fDet) * cgN - grad);
    cgBump += nn - cgN;
  }
`;

/**
 * @param {object} o
 * @param {'red'|'green'|'dark'|'black'|'wood'|'blue'|'gold'} [o.color='red']
 * @param {boolean} [o.vertexColors]
 * @param {number} [o.seed]
 * @param {number} [o.side]
 */
export function lacquerMaterial(o = {}) {
  const name = o.color || 'red';
  const close = !!o.close;   // 第 7 轮：近景精模（断纹、剥落、柱根泥污、坐面磨亮）
  const seat = close && !!o.seat;   // 第 8 轮：坐凳面（木纹 + 漆面磨损，见 SEAT_COLOR）
  const key = `lacquer:${name}:${o.vertexColors ? 1 : 0}:${o.seed ?? 0}:${o.side ?? 0}` + (close ? ':c' : '') + (seat ? ':s' : '');
  if (seat) return cached(key, () => {
    const C = LACQUER_COLORS[name] || LACQUER_COLORS.red;
    return proceduralMaterial({
      name: 'lacquer-' + name + '-seat',
      params: { color: 0xffffff, roughness: C.rough, metalness: C.metal || 0, vertexColors: !!o.vertexColors, side: o.side ?? THREE.FrontSide },
      uniforms: {
        uLCol: { value: new THREE.Vector3(...C.c) },
        uLP: { value: new THREE.Vector4(C.fade, C.rough, C.metal || 0, o.seed ?? 0) },
        uNoise3D: { value: noiseTexture() },
      },
      vertexHead: SEAT_VHEAD, vertexPre: SEAT_VPRE,
      head: HEAD + SEAT_HEAD,
      color: COLOR.replace('c *= 1.0 - 0.35 * crack;', '').replace('diffuseColor.rgb *= c;', SEAT_COLOR + '\n  diffuseColor.rgb *= c;'),
      roughness: ROUGH + SEAT_ROUGH, metalness: METAL, normal: NORMAL + SEAT_NORMAL, ao: AO,
    });
  });
  return cached(key, () => {
    const C = LACQUER_COLORS[name] || LACQUER_COLORS.red;
    const m = proceduralMaterial({
      name: 'lacquer-' + name + (close ? '-close' : ''),
      params: { color: 0xffffff, roughness: C.rough, metalness: C.metal || 0, vertexColors: !!o.vertexColors, side: o.side ?? THREE.FrontSide },
      uniforms: {
        uLCol: { value: new THREE.Vector3(...C.c) },
        uLP: { value: new THREE.Vector4(C.fade, C.rough, C.metal || 0, o.seed ?? 0) },
        uNoise3D: { value: noiseTexture() },
      },
      vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
      head: close ? HEAD + CLOSE_HEAD : HEAD,
      // 精模：去掉原来的等值线"龟裂"（近看是一圈圈蚯蚓状长线），换成 CLOSE_COLOR 的断纹
      color: close ? COLOR.replace('c *= 1.0 - 0.35 * crack;', '').replace('diffuseColor.rgb *= c;', CLOSE_COLOR + '\n  diffuseColor.rgb *= c;') : COLOR,
      roughness: close ? ROUGH + CLOSE_ROUGH : ROUGH, metalness: METAL, normal: close ? NORMAL + CLOSE_NORMAL : NORMAL, ao: AO,
    });
    return m;
  });
}
