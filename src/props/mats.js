// 道具材质：统一缓存，所有道具共享（减少着色器程序数）。
//   stone('hanbaiyu'|'qingbaishi'|'granite')  石作（marble.js 预设，乘顶点色）
//   bronze() / darkBronze() / gilt()          铜作（metal.js）
//   paint()                                   彩绘 / 漆木 / 贴金：顶点色 = 反照率，color.a = AO，
//                                              aux.z = 粗糙度，aux.w = 金属度（贴金处为 1）
//   silk()                                    灯笼绢面：薄、透光（日间受光，逆光微亮）
import * as THREE from 'three';
import { proceduralMaterial, cached } from '../core/materials.js';
import { marbleMaterial, AUX_VERTEX_HEAD, AUX_VERTEX_PRE, NOISE_TEX_HEAD, AO_HEAD, aoUniforms } from '../materials/marble.js';
import { bronzeMaterial, goldMaterial, patinaBronzeMaterial } from '../materials/metal.js';

export function stone(variant = 'hanbaiyu') {
  return cached('props-stone-' + variant, () => {
    if (variant === 'granite') {
      // 灰褐色青石（灯座、缸座）：用 qingbaishi 预设再压暖一点
      const m = marbleMaterial({ variant: 'qingbaishi', vertexColors: true, tint: new THREE.Color(0.58, 0.6, 0.6), seed: 3 });
      m.name = 'props-granite';
      return m;
    }
    const m = marbleMaterial({ variant, vertexColors: true, seed: 7 });
    m.name = 'props-' + variant;
    return m;
  });
}

/** 宫廷铜器：深褐近黑、有包浆光泽、少量铜绿（第 6 轮压暗约 15%：4K 下在白石台上偏亮铜色、像新铸件） */
export function darkBronze() {
  return cached('props-darkbronze', () => {
    const m = bronzeMaterial({ color: new THREE.Color(0.25, 0.16, 0.09), dark: new THREE.Color(0.045, 0.03, 0.02), wear: 0.5, patina: 0.14, roughness: 0.4 });
    m.name = 'props-darkbronze';
    return m;
  });
}
export function bronze() {
  return cached('props-bronze', () => { const m = patinaBronzeMaterial({ patina: 0.3 }); m.name = 'props-bronze'; return m; });
}
export function gilt() {
  return cached('props-gilt', () => { const m = goldMaterial({ wear: 0.35 }); m.name = 'props-gilt'; return m; });
}

const PAINT_HEAD = /* glsl */ `
varying vec4 vCgAux;
`;

/** 彩绘 / 漆 / 贴金（顶点色驱动） */
export function paint() {
  return cached('props-paint', () => {
    const m = proceduralMaterial({
      name: 'props-paint',
      params: { color: 0xffffff, roughness: 0.5, metalness: 0, vertexColors: true },
      vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
      head: PAINT_HEAD,
      color: /* glsl */ `
        vec3 c = vColor.rgb;
        float n1 = cgVnoise3(cgP * 3.1 + cgSeed * 17.0);
        float n2 = cgVnoise3(cgP * 29.0);
        float metal = clamp(vCgAux.w, 0.0, 1.0);
        // 漆面：低频褪色 + 细碎斑驳；贴金：轻微磨损露出底漆
        c *= 0.9 + 0.14 * n1 + 0.05 * (n2 - 0.5);
        float cav = clamp(vCgAux.x, 0.0, 1.0);
        c = mix(c, c * vec3(0.55, 0.5, 0.45), cav * 0.6);
        c = mix(c, c * 1.12, clamp(vCgAux.y, 0.0, 1.0) * 0.4);
        diffuseColor = vec4(c, 1.0);
      `,
      roughness: /* glsl */ `roughnessFactor = clamp(mix(0.22, 0.95, vCgAux.z) + 0.08 * (cgVnoise3(cgP * 7.0) - 0.5), 0.1, 1.0);`,
      metalness: /* glsl */ `metalnessFactor = clamp(vCgAux.w, 0.0, 1.0);`,
      normal: /* glsl */ `
        float dd = length(cameraPosition - cgP);
        if (dd < 30.0) {
          vec3 q = cgP * 41.0;
          float d0 = cgVnoise3(q);
          vec3 g = vec3(cgVnoise3(q + vec3(0.2, 0.0, 0.0)) - d0, cgVnoise3(q + vec3(0.0, 0.2, 0.0)) - d0, cgVnoise3(q + vec3(0.0, 0.0, 0.2)) - d0) / 0.2;
          cgBump = (g - cgN * dot(g, cgN)) * 0.02 * (1.0 - dd / 30.0) * (0.3 + vCgAux.z);
        }
      `,
      ao: /* glsl */ `cgAO = vColor.a * (metalnessFactor > 0.5 ? 1.5 : 1.0);`,
    });
    return m;
  });
}

/** 灯笼绢面 / 纱：双面、透光 */
export function silk() {
  return cached('props-silk', () => {
    const m = proceduralMaterial({
      name: 'props-silk',
      params: { color: 0xffffff, roughness: 0.75, metalness: 0, vertexColors: true, side: THREE.DoubleSide },
      color: /* glsl */ `
        vec3 c = vColor.rgb;
        // 绢纹与竖向褶
        float f = 0.92 + 0.08 * sin(cgO.x * 140.0 + cgO.z * 140.0);
        diffuseColor = vec4(c * f, 1.0);
      `,
      emissive: /* glsl */ `
        // 透光：背光一侧（太阳从背后照来）发出绢色微光
        totalEmissiveRadiance += diffuseColor.rgb * 0.05;
      `,
      ao: /* glsl */ `cgAO = vColor.a;`,
    });
    return m;
  });
}


// ------------------------------------------------------------------ 第 7 轮：近景精模专用材质（只挂在 InstSet 的 close 级上，
// 镜头 1–11 不会用到，故不影响其像素）。

/** 屏幕导数凹凸：h 为标量高度场（米），返回世界空间法线增量（加到 cgBump） */
const DERIV_BUMP = /* glsl */ `
vec3 pcBump(vec3 P, vec3 N, float h, float k) {
  vec3 dpx = dFdx(P), dpy = dFdy(P);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  if (abs(det) < 1e-12) return vec3(0.0);
  vec3 g = sign(det) * (dhx * r1 + dhy * r2);
  vec3 nb = normalize(abs(det) * N - g * k);
  return nb - N;
}
`;

/**
 * 近景铜器（铜鹤、鼎等）：宫廷旧铜。aux：x 凹处（积垢 + 铜绿）、y 凸棱（手摸磨亮）、z 浮雕凹槽（填锈）、w 未用。
 * 分布：深褐近黑的包浆底色；凹处与浮雕槽里青绿 / 粉绿锈；顶面落灰；顶部向下的雨痕锈流；凸处磨出暖铜色、粗糙度低。
 */
export function closeBronze() {
  return cached('props-bronze-close', () => {
    const m = proceduralMaterial({
      name: 'props-bronze-close',
      uniforms: { ...aoUniforms() },
      params: { color: 0xffffff, metalness: 1, roughness: 0.4 },
      vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
      head: NOISE_TEX_HEAD + AO_HEAD + DERIV_BUMP + /* glsl */ `
float pcPat;  // 铜绿覆盖（0..1）
float pcRub;  // 磨亮（0..1）
float pcDust; // 落灰（0..1）
void pcBronzeMasks(vec3 p, vec3 n) {
  float cav = clamp(vCgAux.x, 0.0, 1.0), edge = clamp(vCgAux.y, 0.0, 1.0), groove = clamp(vCgAux.z, 0.0, 1.0);
  vec4 a = cgN4(p * 3.1 + 7.0), b = cgN4(cgR1 * p * 11.0), c = cgN4(cgR2 * p * 37.0);
  // 雨痕：沿竖直方向拉长的噪声（竖条），只在侧面
  float streak = cgN4(vec3(p.x * 26.0, p.y * 1.6, p.z * 26.0) + 3.0).x;
  float side = 1.0 - abs(n.y);
  // 露天铜器：朝上的面与其下方的雨痕流挂更易生锈
  float pv = cav * 0.8 + groove * 0.45 + (a.x - 0.5) * 0.7 + (b.y - 0.5) * 0.35 + smoothstep(0.5, 0.78, streak) * side * 0.6 + max(n.y, 0.0) * 0.18;
  pcPat = smoothstep(0.5, 0.8, pv) * (0.5 + 0.5 * c.z);
  pcRub = clamp(smoothstep(0.3, 0.85, edge) + smoothstep(0.68, 0.85, a.z) * 0.25, 0.0, 1.0) * (1.0 - pcPat) * (1.0 - groove * 0.7);
  pcDust = smoothstep(0.55, 0.9, n.y) * smoothstep(0.35, 0.65, b.w) * 0.55 * (1.0 - pcRub);
}
`,
      color: /* glsl */ `
        pcBronzeMasks(cgP, cgN);
        vec4 a = cgN4(cgP * 6.0 + 2.0);
        vec3 base = mix(vec3(0.045, 0.03, 0.02), vec3(0.1, 0.064, 0.038), a.y);         // 包浆：深褐近黑
        base = mix(base, vec3(0.03, 0.024, 0.02), clamp(vCgAux.x, 0.0, 1.0) * 0.6);      // 凹处更黑
        vec3 rub = mix(vec3(0.3, 0.18, 0.085), vec3(0.46, 0.29, 0.13), a.w);              // 磨亮的铜
        vec3 pat = mix(vec3(0.07, 0.17, 0.12), vec3(0.2, 0.32, 0.25), smoothstep(0.3, 0.8, cgN4(cgP * 23.0).x)); // 青绿 / 粉绿锈
        vec3 c = mix(base, rub, pcRub);
        c = mix(c, pat, pcPat);
        c = mix(c, vec3(0.26, 0.23, 0.19), pcDust);
        diffuseColor.rgb = c;
      `,
      roughness: /* glsl */ `roughnessFactor = clamp(mix(mix(0.5 + 0.12 * (cgN4(cgP * 4.0).z - 0.5), 0.26, pcRub), 0.85, max(pcPat, pcDust)) + 0.1 * (cgN4(cgP * 17.0).y - 0.5), 0.15, 1.0);`,
      metalness: /* glsl */ `metalnessFactor = clamp(1.0 - max(pcPat, pcDust) * 1.1, 0.0, 1.0);`,
      normal: /* glsl */ `
        float dd = length(cameraPosition - cgP);
        float f = 1.0 - smoothstep(4.0, 40.0, dd);
        if (f > 0.0) {
          // 铸造砂眼 + 锈层的颗粒起伏（锈处更粗）
          float h = cgN4(cgR1 * cgP * 90.0).x * 0.0006 + cgN4(cgP * 22.0).y * 0.0015 + pcPat * cgN4(cgR2 * cgP * 160.0).z * 0.0012;
          cgBump += pcBump(cgP, cgN, h, 1.0) * f;
        }
      `,
      ao: /* glsl */ `cgAO = cgAOVolume(cgP, cgN) * (1.0 - 0.6 * clamp(vCgAux.x, 0.0, 1.0)) * mix(1.0, 1.25, metalnessFactor);`,
    });
    return m;
  });
}

/**
 * 近景木作 / 竹篾 / 麻绳（小舟）：顶点色 = 反照率、a = AO；aux：x 凹处（缝、积垢）、y 凸棱（磨白）、z 粗糙度、
 * w 种类（0 木纹沿物体 z 向；0.5 竹篾编织，按 uv；1 麻绳，按 uv 绞股）。
 */
export function closeCraft() {
  return cached('props-craft-close', () => {
    const m = proceduralMaterial({
      name: 'props-craft-close',
      uniforms: { ...aoUniforms() },
      params: { color: 0xffffff, metalness: 0, roughness: 0.7, vertexColors: true, side: THREE.DoubleSide },
      vertexHead: AUX_VERTEX_HEAD + 'varying vec2 vPcUv;', vertexPre: AUX_VERTEX_PRE + ' vPcUv = uv;',
      head: NOISE_TEX_HEAD + AO_HEAD + DERIV_BUMP + /* glsl */ `
varying vec2 vPcUv;
float pcH;     // 细部高度（米）
float pcTone;  // 明暗调制
void pcCraft(vec3 o, vec3 p) {
  float kind = vCgAux.w;
  if (kind < 0.25) {
    // 木纹：沿 z 的长纤维，x/y 方向密排年轮，局部扭动
    vec3 q = vec3(o.x * 420.0, o.y * 420.0, o.z * 9.0);
    float w = cgN4(q * vec3(0.05, 0.05, 1.0) + 11.0).x;
    float ring = fract((o.x + o.y * 0.7) * 260.0 + w * 3.0 + cgN4(vec3(o.x * 30.0, o.y * 30.0, o.z * 3.0)).y * 2.0);
    float fib = cgN4(vec3(o.x * 900.0, o.y * 900.0, o.z * 40.0)).z;
    pcTone = 0.85 + 0.2 * smoothstep(0.0, 0.5, ring) * smoothstep(1.0, 0.6, ring) + 0.06 * (fib - 0.5) + 0.25 * (cgN4(vec3(o.x * 40.0, o.y * 40.0, o.z * 1.5) + 5.0).w - 0.5);
    pcH = (fib - 0.5) * 0.0012 + smoothstep(0.85, 1.0, ring) * -0.0008;
  } else if (kind < 0.75) {
    // 竹篾人字编：u 绕篷一周约 70 条，v 沿长约 90 条，二上二下错开
    vec2 g = vPcUv * vec2(70.0, 90.0);
    vec2 i = floor(g), f = fract(g);
    float over = mod(i.x + floor(i.y * 0.5) * 1.0 + floor(i.y), 4.0) < 2.0 ? 1.0 : 0.0;
    float across = over > 0.5 ? f.y : f.x;
    float along = over > 0.5 ? f.x : f.y;
    float strip = sin(across * 3.14159);           // 篾片横截面弧
    float gap = smoothstep(0.0, 0.08, across) * smoothstep(1.0, 0.92, across);
    pcH = strip * 0.0025 * gap + over * 0.0012;
    pcTone = (0.78 + 0.3 * over) * mix(0.55, 1.0, gap) * (0.9 + 0.2 * cgN4(vec3(i, 3.0) * 0.37).x) * (0.94 + 0.06 * sin(along * 40.0));
  } else {
    // 麻绳：三股绞，u 沿绳、v 绕绳
    float t = fract(vPcUv.y * 3.0 - vPcUv.x * 160.0);
    float s = sin(t * 3.14159);
    pcH = s * 0.003;
    pcTone = 0.7 + 0.35 * s + 0.1 * (cgN4(p * 300.0).x - 0.5);
  }
}
`,
      color: /* glsl */ `
        pcCraft(cgO, cgP);
        vec3 c = vColor.rgb * pcTone;
        float cav = clamp(vCgAux.x, 0.0, 1.0);
        c = mix(c, c * vec3(0.4, 0.36, 0.32), cav * 0.8);
        // 风吹日晒：朝上的面泛灰白
        float up = smoothstep(0.5, 0.95, cgN.y) * (0.5 + 0.5 * cgN4(cgP * 4.0).x);
        c = mix(c, vec3(0.15, 0.145, 0.13) * (0.8 + 0.4 * pcTone), up * 0.4 * (1.0 - step(0.75, vCgAux.w)));
        // 水线以上 25 cm 的湿痕（深、略泛绿）
        float wet = 1.0 - smoothstep(0.02, 0.28 + 0.06 * cgN4(cgP * 3.0).y, cgP.y);
        c = mix(c, c * vec3(0.45, 0.5, 0.42), wet * 0.85);
        diffuseColor = vec4(c, 1.0);
      `,
      roughness: /* glsl */ `
        float wetR = 1.0 - smoothstep(0.02, 0.25, cgP.y);
        roughnessFactor = clamp(mix(0.35, 0.95, vCgAux.z) - wetR * 0.35 + 0.1 * (pcTone - 0.9), 0.12, 1.0);`,
      normal: /* glsl */ `
        float dd = length(cameraPosition - cgP);
        float f = 1.0 - smoothstep(4.0, 35.0, dd);
        if (f > 0.0) cgBump += pcBump(cgP, cgN, pcH, 1.0) * f;
      `,
      ao: /* glsl */ `cgAO = vColor.a * cgAOVolume(cgP, cgN);`,
    });
    return m;
  });
}

export const MATS = { stone, darkBronze, bronze, gilt, paint, silk, closeBronze, closeCraft };

/** 材质键 → 材质 */
export function matFor(key) {
  switch (key) {
    case 'hanbaiyu': case 'qingbaishi': case 'granite': return stone(key);
    case 'bronze': return darkBronze();
    case 'patina': return bronze();
    case 'gilt': return gilt();
    case 'silk': return silk();
    case 'bronzeC': return closeBronze();
    case 'craftC': return closeCraft();
    default: return paint();
  }
}

/** 线性反照率小工具 */
export const C = {
  red: [0.36, 0.05, 0.03], darkRed: [0.2, 0.03, 0.02], green: [0.04, 0.16, 0.09], blue: [0.03, 0.07, 0.19],
  black: [0.02, 0.018, 0.016], gold: [0.85, 0.6, 0.28], wood: [0.2, 0.12, 0.07], darkWood: [0.08, 0.05, 0.03],
  yellow: [0.6, 0.42, 0.08], white: [0.62, 0.6, 0.55], cyan: [0.05, 0.2, 0.22], silkRed: [0.5, 0.06, 0.035],
  silkYellow: [0.62, 0.45, 0.12], tassel: [0.45, 0.05, 0.03],
};
