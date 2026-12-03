// 道具材质：统一缓存，所有道具共享（减少着色器程序数）。
//   stone('hanbaiyu'|'qingbaishi'|'granite')  石作（marble.js 预设，乘顶点色）
//   bronze() / darkBronze() / gilt()          铜作（metal.js）
//   paint()                                   彩绘 / 漆木 / 贴金：顶点色 = 反照率，color.a = AO，
//                                              aux.z = 粗糙度，aux.w = 金属度（贴金处为 1）
//   silk()                                    灯笼绢面：薄、透光（日间受光，逆光微亮）
import * as THREE from 'three';
import { proceduralMaterial, cached } from '../core/materials.js';
import { marbleMaterial, AUX_VERTEX_HEAD, AUX_VERTEX_PRE } from '../materials/marble.js';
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

export const MATS = { stone, darkBronze, bronze, gilt, paint, silk };

/** 材质键 → 材质 */
export function matFor(key) {
  switch (key) {
    case 'hanbaiyu': case 'qingbaishi': case 'granite': return stone(key);
    case 'bronze': return darkBronze();
    case 'patina': return bronze();
    case 'gilt': return gilt();
    case 'silk': return silk();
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
