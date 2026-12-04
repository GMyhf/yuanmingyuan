// 西洋楼专用材质：琉璃瓦屋面（筒瓦/鱼鳞瓦）、五彩琉璃砖嵌饰、玻璃窗棂、门扇、青砖墙、
// 修剪绿篱（圆锥/球形树）、草坪、花坛。石作（汉白玉/青白石）在 src/materials/marble.js。
// 全部世界空间程序化（无 UV），确定性。几何体若带 aux(vec4) 属性：x=缝隙/凹度 → 变暗。
import * as THREE from 'three';
import { proceduralMaterial, cached } from '../core/materials.js';
import { AUX_VERTEX_HEAD, AUX_VERTEX_PRE, MARBLE_CLOSE } from '../materials/marble.js';

const AUX_FRAG = /* glsl */ `varying vec4 vCgAux;`;

// 竖直面上的局部坐标：u 沿墙水平方向，v = 高度
const PLANE_UV = /* glsl */ `
vec2 xyPlaneUV(vec3 p, vec3 n){
  vec3 t = abs(n.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(-n.z, 0.0, n.x));
  if (abs(n.y) > 0.95) return p.xz;
  return vec2(dot(p, t), p.y);
}
`;

// ------------------------------------------------------------------------------- 琉璃瓦屋面
/**
 * 琉璃瓦。pattern 'tong' = 筒瓦垄（沿坡向的凸垄 + 横向瓦节）；'scale' = 鱼鳞瓦（谐奇趣八角楼厅、远瀛观）。
 * color = 线性反照率 [r,g,b]。
 */
export function glazedRoofMaterial(o = {}) {
  const c = o.color || [0.08, 0.25, 0.12];
  const key = `xyRoof:${o.pattern || 'tong'}:${c.join(',')}:${o.pitch ?? 0.3}`;
  return cached(key, () => proceduralMaterial({
    name: 'xyGlazedRoof',
    params: { color: 0xffffff, roughness: 0.32, metalness: 0 },
    uniforms: { uRC: { value: new THREE.Vector3(...c) }, uPitch: { value: o.pitch ?? 0.3 } },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
    head: AUX_FRAG + /* glsl */ `
      uniform vec3 uRC; uniform float uPitch;
      float rfRib = 0.0, rfRibD = 0.0, rfCourse = 0.0, rfDust = 0.0;
      vec3 rfT = vec3(1.0, 0.0, 0.0);
      void rfPattern(vec3 p, vec3 n){
        vec3 t = abs(n.y) > 0.985 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), n));
        vec3 b = normalize(cross(n, t));
        rfT = t;
        float u = dot(p, t) / uPitch, v = dot(p, b) / (uPitch * 0.9);
        #if ${o.pattern === 'scale' ? 1 : 0}
          float row = floor(v);
          float uu = u + 0.5 * mod(row, 2.0);
          vec2 f = vec2(fract(uu) - 0.5, fract(v));
          float r = length(vec2(f.x, f.y * 0.8 - 0.1));
          rfRib = 1.0 - smoothstep(0.38, 0.5, r);      // 鳞片隆起
          rfRibD = f.x * 2.0;
          rfCourse = smoothstep(0.42, 0.5, r) * (1.0 - smoothstep(0.5, 0.56, r));
        #else
          float fu = fract(u) - 0.5;
          float tong = smoothstep(0.30, 0.18, abs(fu));   // 筒瓦（凸）占约 40%
          rfRib = tong; rfRibD = -fu * tong * 3.0 + (1.0 - tong) * fu * 0.6;
          float fv = fract(v * 0.75);
          rfCourse = smoothstep(0.9, 0.97, fv) * (0.4 + 0.6 * tong);   // 瓦节
        #endif
        rfDust = 1.0 - rfRib;
      }
    `,
    color: /* glsl */ `
      rfPattern(cgP, cgN);
      vec3 base = uRC;
      float tv = cgVnoise2(floor(vec2(dot(cgP, rfT), cgP.y) / vec2(uPitch, 0.3)) * 1.7);  // 每片瓦釉色差
      base *= 0.82 + 0.3 * tv;
      base *= 0.86 + 0.22 * rfRib;
      base = mix(base, base * 0.55, rfCourse * 0.6);
      float dust = rfDust * (0.25 + 0.5 * cgVfbm2(cgP.xz * 0.15, 3));
      base = mix(base, vec3(0.20, 0.19, 0.17), dust * 0.28);
      base *= 1.0 - 0.6 * clamp(vCgAux.x, 0.0, 1.0);
      diffuseColor.rgb = base;
    `,
    roughness: `roughnessFactor = mix(0.55, 0.16, rfRib) + 0.1 * rfCourse;`,
    normal: `cgBump = rfT * rfRibD * 0.35;`,
  }));
}

// ------------------------------------------------------------------------------- 五彩琉璃砖
/** 五彩琉璃砖嵌饰（墙面方砖拼花：蓝/绿/黄/紫，砖心凸起四瓣花）。size = 砖边长（米） */
export function glazedInlayMaterial(o = {}) {
  const size = o.size ?? 0.42;
  return cached(`xyInlay:${size}`, () => proceduralMaterial({
    name: 'xyGlazedInlay',
    params: { color: 0xffffff, roughness: 0.22, metalness: 0 },
    uniforms: { uSz: { value: size } },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
    head: AUX_FRAG + PLANE_UV + /* glsl */ `
      uniform float uSz;
      float inFl = 0.0, inGr = 0.0; vec2 inG = vec2(0.0);
    `,
    color: /* glsl */ `
      vec2 uv = xyPlaneUV(cgP, cgN) / uSz;
      vec2 id = floor(uv), f = fract(uv) - 0.5;
      float h = cgHash12(id * vec2(1.0, 0.5));
      float chk = mod(id.x + id.y, 2.0);
      // 色板（线性）：孔雀蓝、翠绿、明黄、茄紫、宝蓝
      vec3 c0 = vec3(0.02, 0.16, 0.24), c1 = vec3(0.05, 0.22, 0.09), c2 = vec3(0.50, 0.34, 0.05), c3 = vec3(0.13, 0.05, 0.14), c4 = vec3(0.02, 0.06, 0.25);
      vec3 bg = chk > 0.5 ? mix(c0, c4, step(0.6, h)) : mix(c1, c3, step(0.75, h));
      vec3 fg = chk > 0.5 ? c2 : mix(c2, vec3(0.55, 0.52, 0.45), step(0.5, h));
      // 四瓣花 + 菱形外框
      float a = atan(f.y, f.x), r = length(f);
      float petal = 0.17 + 0.11 * abs(cos(2.0 * a));
      inFl = 1.0 - smoothstep(petal - 0.02, petal + 0.02, r);
      float dia = abs(f.x) + abs(f.y);
      float ring = smoothstep(0.36, 0.38, dia) * (1.0 - smoothstep(0.41, 0.43, dia));
      inGr = smoothstep(0.455, 0.49, max(abs(f.x), abs(f.y)));
      inG = f;
      vec3 c = mix(bg, fg, max(inFl, ring * 0.9));
      c = mix(c, vec3(0.42, 0.40, 0.36), inGr);
      c *= 0.9 + 0.2 * cgHash12(id + 7.0);
      c *= 1.0 - 0.6 * clamp(vCgAux.x, 0.0, 1.0);
      diffuseColor.rgb = c;
    `,
    roughness: `roughnessFactor = mix(0.12, 0.7, inGr);`,
    normal: /* glsl */ `
      vec3 t = abs(cgN.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(-cgN.z, 0.0, cgN.x));
      vec3 b = abs(cgN.y) > 0.95 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
      // 砖面微鼓（枕形）+ 花心凸起
      cgBump = (t * inG.x + b * inG.y) * (0.35 + 0.6 * inFl) * (1.0 - inGr);`,
  }));
}

// ------------------------------------------------------------------------------- 玻璃窗 / 门
/** 西式玻璃窗：深色玻璃（有反射）+ 方格窗棂 */
export function windowMaterial() {
  return cached('xyWindow', () => proceduralMaterial({
    name: 'xyWindow',
    params: { color: 0xffffff, roughness: 0.1, metalness: 0 },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
    head: AUX_FRAG + PLANE_UV + `float wnBar = 0.0;`,
    color: /* glsl */ `
      vec2 uv = xyPlaneUV(cgP, cgN);
      vec2 g = abs(fract(uv / vec2(0.3, 0.34)) - 0.5);
      wnBar = 1.0 - smoothstep(0.42, 0.45, max(g.x, g.y) * 1.0);
      wnBar = 1.0 - wnBar;
      vec3 glass = vec3(0.025, 0.03, 0.035) * (0.8 + 0.4 * cgVnoise2(uv * 0.7));
      vec3 bar = vec3(0.16, 0.10, 0.05);
      diffuseColor.rgb = mix(glass, bar, wnBar);
    `,
    roughness: `roughnessFactor = mix(0.06, 0.6, wnBar);`,
  }));
}

/** 门扇：深朱漆地 + 金色团花（简化） */
export function doorMaterial() {
  return cached('xyDoor', () => proceduralMaterial({
    name: 'xyDoor',
    params: { color: 0xffffff, roughness: 0.45, metalness: 0 },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
    head: AUX_FRAG + PLANE_UV + `float drG = 0.0;`,
    color: /* glsl */ `
      vec2 uv = xyPlaneUV(cgP, cgN);
      // 门板：竖向长镶板（凹框）+ 镶板中心的鎏金团花 + 门钉
      vec2 cell = uv / vec2(0.62, 1.1);
      vec2 f = fract(cell) - 0.5;
      float r = length(f * vec2(1.0, 0.56));
      float a = atan(f.y, f.x);
      drG = (1.0 - smoothstep(0.07 + 0.025 * cos(8.0 * a), 0.085 + 0.025 * cos(8.0 * a), r));
      float frame = smoothstep(0.36, 0.38, abs(f.x)) * (1.0 - smoothstep(0.42, 0.44, abs(f.x)))
                  + smoothstep(0.40, 0.42, abs(f.y)) * (1.0 - smoothstep(0.455, 0.47, abs(f.y)));
      drG = max(drG, clamp(frame, 0.0, 1.0) * 0.55);
      vec3 lac = vec3(0.13, 0.03, 0.018) * (0.85 + 0.3 * cgVnoise2(uv * 3.0));
      diffuseColor.rgb = mix(lac, vec3(0.62, 0.42, 0.14), drG);
      diffuseColor.rgb *= 1.0 - 0.6 * clamp(vCgAux.x, 0.0, 1.0);
    `,
    roughness: `roughnessFactor = mix(0.42, 0.3, drG);`,
    metalness: `metalnessFactor = drG * 0.85;`,
  }));
}

/** 洞口内部（深色，用于窗洞、龛背、门洞深处） */
export function darkMaterial() {
  return cached('xyDark', () => new THREE.MeshStandardMaterial({ color: new THREE.Color(0.02, 0.018, 0.016), roughness: 0.95, name: 'xyDark' }));
}

// ------------------------------------------------------------------------------- 青砖墙
export function brickMaterial() {
  return cached('xyBrick', () => proceduralMaterial({
    name: 'xyBrick',
    params: { color: 0xffffff, roughness: 0.88 },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
    head: AUX_FRAG + PLANE_UV + `float bkJ = 0.0;`,
    color: /* glsl */ `
      vec2 uv = xyPlaneUV(cgP, cgN);
      float row = floor(uv.y / 0.075);
      float u = uv.x / 0.29 + 0.5 * mod(row, 2.0);
      float jx = abs(fract(u) - 0.5) * 0.29, jy = abs(fract(uv.y / 0.075) - 0.5) * 0.075;
      float aa = max(fwidth(uv.x), fwidth(uv.y));
      bkJ = abs(cgN.y) > 0.95 ? 0.0 : (1.0 - smoothstep(0.004, 0.004 + aa, min(jx, jy))) * (1.0 - smoothstep(0.03, 0.2, aa));
      float id = cgHash12(vec2(floor(u), row));
      vec3 c = vec3(0.16, 0.17, 0.17) * (0.82 + 0.3 * id) * (0.85 + 0.3 * cgVfbm2(cgP.xz * 0.4 + cgP.y, 3));
      c = mix(c, vec3(0.42, 0.41, 0.38), bkJ * 0.8);
      float base = 1.0 - smoothstep(0.0, 0.8, cgP.y - 1.0);
      c *= 1.0 - 0.25 * base * cgVnoise2(cgP.xz * 2.0);
      c *= 1.0 - 0.5 * clamp(vCgAux.x, 0.0, 1.0);
      diffuseColor.rgb = c;
    `,
  }));
}

// ------------------------------------------------------------------------------- 灰泥墙（粉墙，偏暖白）
export function stuccoMaterial(o = {}) {
  const c = o.color || [0.55, 0.50, 0.44];
  return cached(`xyStucco:${c.join(',')}`, () => proceduralMaterial({
    name: 'xyStucco',
    params: { color: 0xffffff, roughness: 0.9 },
    uniforms: { uSC: { value: new THREE.Vector3(...c) } },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
    head: AUX_FRAG + `uniform vec3 uSC;`,
    color: /* glsl */ `
      float n = cgVfbm2(vec2(cgP.x + cgP.z, cgP.y) * 0.6, 4);
      vec3 c = uSC * (0.88 + 0.2 * n);
      float streak = cgVnoise2(vec2((cgP.x + cgP.z) * 3.0, cgP.y * 0.2)) * (1.0 - smoothstep(0.0, 3.0, cgP.y - 1.2));
      c *= 1.0 - 0.12 * streak;
      c *= 1.0 - 0.55 * clamp(vCgAux.x, 0.0, 1.0);
      diffuseColor.rgb = c;
    `,
  }));
}

// ------------------------------------------------------------------------------- 修剪绿篱 / 造型树
/** 修剪植物（黄杨、桧柏造型）：密实、深绿、细碎叶簇凹凸。tone 0..1 调色差 */
export function topiaryMaterial(o = {}) {
  const tone = o.tone ?? 0.5;
  return cached(`xyTopiary:${tone}`, () => proceduralMaterial({
    name: 'xyTopiary',
    params: { color: 0xffffff, roughness: 0.82 },
    // r7：uTClose = 近景镜头开关（与汉白玉共用 MARBLE_CLOSE）：近景加单叶尺度（约 2.5 cm）的叶片与叶簇缝
    uniforms: { uTone: { value: tone }, uTClose: MARBLE_CLOSE },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
    head: AUX_FRAG + `uniform float uTone; uniform float uTClose; float tpV = 0.0; vec3 tpG = vec3(0.0); float tpLeaf = 1.0; float tpFade = 0.0; float tpGap = 0.0; float tpHole = 0.0; vec3 tpTilt = vec3(0.0); float tpBark = 0.0;
    // r7：单叶 voronoi（F1、F2、格心随机向量）
    vec4 tpLeafCell(vec3 p, out vec3 rnd){
      vec3 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0; rnd = vec3(0.5);
      for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z)); vec3 o = cgHash33(i + g); vec3 r = g + o - f; float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; rnd = cgHash33(i + g + 17.3); } else if (d < d2) d2 = d;
      }
      return vec4(sqrt(d1), sqrt(d2), 0.0, 0.0);
    }`,
    color: /* glsl */ `
      vec3 q = cgP * 9.0;
      float v1 = cgVoronoi3(q).x;
      float v2 = cgVoronoi3(q * 2.7 + 3.1).x;
      tpV = v1 * 0.65 + v2 * 0.35;
      float big = cgFbm3(cgP * 0.9 + cgSeed * 13.0, 3);
      vec3 dark = mix(vec3(0.018, 0.04, 0.014), vec3(0.025, 0.045, 0.02), uTone);
      vec3 lite = mix(vec3(0.07, 0.12, 0.035), vec3(0.06, 0.10, 0.045), uTone);
      vec3 c = mix(lite, dark, smoothstep(0.15, 0.75, tpV));
      c *= 0.8 + 0.45 * big;
      // 新梢：少量黄绿嫩叶
      c = mix(c, vec3(0.12, 0.17, 0.04), smoothstep(0.82, 0.95, cgVnoise3(cgP * 6.0 + 7.0)) * 0.5);
      if (uTClose > 0.0) {
        // 近景：黄杨/侧柏的小叶（约 1.5 cm 一片）——逐片明暗与朝向不同、少量透空的深洞、簇间暗缝；
        // 像素大于叶片 1/3 时淡出到原来的远看着色。aux.w = 1 的是树干（树皮色）
        float pix = length(fwidth(cgP)) + 1e-5;
        tpFade = uTClose * (1.0 - smoothstep(0.005, 0.016, pix));
        vec3 rnd;
        vec4 lf = tpLeafCell(cgP * vec3(62.0, 50.0, 62.0) + 1.7, rnd);
        tpLeaf = smoothstep(0.0, 0.09, lf.y - lf.x);
        tpHole = step(rnd.z, 0.11);
        tpTilt = rnd - 0.5;
        vec3 leafC = mix(vec3(0.035, 0.07, 0.022), vec3(0.075, 0.125, 0.035), rnd.x);
        leafC = mix(leafC, vec3(0.12, 0.16, 0.045), step(0.9, rnd.y) * 0.7);   // 新梢嫩叶
        leafC *= 0.75 + 0.5 * (1.0 - lf.x);
        tpGap = smoothstep(0.42, 0.68, cgVoronoi3(cgP * 7.0 + 9.0).x);           // 叶簇之间的缝
        vec3 cc = mix(c * 0.5 + leafC * 0.6, leafC, 0.6) * mix(0.45, 1.0, tpLeaf);
        cc = mix(cc, vec3(0.008, 0.015, 0.006), max(tpHole * 0.85, tpGap * 0.6));
        tpBark = step(0.5, vCgAux.w);
        vec3 bark = vec3(0.10, 0.085, 0.065) * (0.7 + 0.5 * cgVnoise3(vec3(cgP.x * 40.0, cgP.y * 6.0, cgP.z * 40.0)));
        cc = mix(cc, bark, tpBark);
        c = mix(c, cc, max(tpFade, tpBark * uTClose));
      }
      diffuseColor.rgb = c;
    `,
    normal: /* glsl */ `
      float e = 0.03;
      vec3 q = cgP * 9.0;
      float a0 = cgVoronoi3(q).x;
      vec3 g = vec3(cgVoronoi3(q + vec3(e * 9.0, 0.0, 0.0)).x - a0, cgVoronoi3(q + vec3(0.0, e * 9.0, 0.0)).x - a0, cgVoronoi3(q + vec3(0.0, 0.0, e * 9.0)).x - a0) / e;
      g -= cgN * dot(g, cgN);
      cgBump = g * 0.05;
      if (uTClose > 0.0) {
        // 叶片：逐片随机倾斜（阳光下逐片明暗跳动），洞与缝处法线不动
        vec3 t = tpTilt - cgN * dot(tpTilt, cgN);
        cgBump = mix(cgBump, cgBump * 0.3 + t * 1.1 * tpLeaf * (1.0 - tpHole), tpFade * (1.0 - tpBark));
      }
    `,
    ao: `cgAO = 0.55 + 0.45 * (1.0 - smoothstep(0.1, 0.8, tpV)); if (uTClose > 0.0) cgAO *= mix(1.0, mix(0.6, 1.0, tpLeaf) * (1.0 - 0.5 * tpGap) * (1.0 - 0.6 * tpHole), tpFade * (1.0 - tpBark));`,
  }));
}

// ------------------------------------------------------------------------------- 紫藤（r6）
/**
 * 紫藤藤冠与下垂藤串（黄花阵四角花亭）。和修剪绿篱不同：叶团更碎、更不规则，竖向有成串的明暗条
 * （下垂的枝条），团间缝隙更深；少量淡紫的花穗，多在下部。
 */
export function vineMaterial() {
  return cached('xyVine', () => proceduralMaterial({
    name: 'xyVine',
    params: { color: 0xffffff, roughness: 0.9 },
    // aux.x = 花穗权重（藤串下部大、冠顶 0），aux.y = 冠内遮蔽（冠底面、贴近圈梁处变暗）
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
    head: AUX_FRAG + /* glsl */ `
      float vnV = 0.0; float vnS = 0.0; float vnC = 0.0;
      // 叶簇场：扭曲的大格 voronoi（约 0.3 m 一簇，形状不规则）；格界 = 簇间深缝
      float vnCluster(vec3 p){ vec3 w = vec3(cgFbm3(p * 1.3, 2), cgFbm3(p * 1.3 + 4.1, 2), cgFbm3(p * 1.3 + 8.7, 2)) - 0.5; return cgVoronoi3(p * 3.4 + w * 0.7).x; }
    `,
    color: /* glsl */ `
      vnC = vnCluster(cgP);
      vnV = cgVoronoi3(cgP * 21.0).x;                 // 单片叶（约 5 cm）
      // 竖向成串：横向高频、竖向低频的噪声 → 下垂枝条的明暗条（藤串与冠缘侧面）
      vnS = cgFbm3(vec3(cgP.x * 6.0, cgP.y * 0.9, cgP.z * 6.0) + 3.3, 3);
      float big = cgFbm3(cgP * 0.7 + 11.0, 3);
      float gap = smoothstep(0.42, 0.78, vnC);        // 簇间缝隙
      vec3 lite = mix(vec3(0.085, 0.145, 0.045), vec3(0.07, 0.125, 0.06), big);
      vec3 c = lite * mix(1.15, 0.75, smoothstep(0.1, 0.7, vnV));
      c = mix(c, vec3(0.11, 0.16, 0.04), (1.0 - smoothstep(0.0, 0.3, vnC)) * 0.3); // 簇心嫩叶偏黄
      c = mix(c, vec3(0.014, 0.028, 0.011), gap * 0.85);
      c *= mix(0.7, 1.15, smoothstep(0.3, 0.7, vnS)) * (0.8 + 0.4 * big);
      // 花穗：淡紫小斑，按 aux.x 分布（藤串下部多，冠顶几乎没有）
      float fl = smoothstep(0.6, 0.8, cgVnoise3(vec3(cgP.x * 5.0, cgP.y * 1.6, cgP.z * 5.0) + 17.0));
      fl *= (1.0 - gap) * clamp(vCgAux.x, 0.0, 1.0);
      c = mix(c, vec3(0.20, 0.15, 0.27), fl * 0.75);
      c *= 1.0 - 0.6 * clamp(vCgAux.y, 0.0, 1.0);
      diffuseColor.rgb = c;
    `,
    normal: /* glsl */ `
      float e = 0.015;
      float c0 = vnCluster(cgP);
      vec3 g = vec3(vnCluster(cgP + vec3(e, 0.0, 0.0)) - c0, vnCluster(cgP + vec3(0.0, e, 0.0)) - c0, vnCluster(cgP + vec3(0.0, 0.0, e)) - c0) / e;
      vec3 q = cgP * 21.0;
      float a0 = cgVoronoi3(q).x;
      vec3 g2 = vec3(cgVoronoi3(q + vec3(e * 21.0, 0.0, 0.0)).x - a0, cgVoronoi3(q + vec3(0.0, e * 21.0, 0.0)).x - a0, cgVoronoi3(q + vec3(0.0, 0.0, e * 21.0)).x - a0) / e;
      g = g * 0.03 + g2 * 0.045;
      g -= cgN * dot(g, cgN);
      cgBump = g;
    `,
    ao: `cgAO = (1.0 - 0.6 * smoothstep(0.4, 0.85, vnC)) * mix(0.75, 1.0, smoothstep(0.3, 0.7, vnS));`,
  }));
}

// ------------------------------------------------------------------------------- 草坪 / 花坛
/** r7：石缝小草（近景版）。aux.x = 叶片自下而上 t，aux.y = 片随机：叶基暗绿 → 叶尖黄绿，少量枯黄叶尖 */
export function weedMaterial() {
  return cached('xyWeed', () => proceduralMaterial({
    name: 'xyWeed',
    params: { color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE,
    head: AUX_FRAG,
    color: /* glsl */ `
      float t = clamp(vCgAux.x, 0.0, 1.0), r = vCgAux.y;
      vec3 c = mix(vec3(0.035, 0.065, 0.018), mix(vec3(0.10, 0.17, 0.04), vec3(0.15, 0.19, 0.05), r), smoothstep(0.0, 0.6, t));
      c = mix(c, vec3(0.2, 0.16, 0.07), smoothstep(0.7, 1.0, t) * step(0.6, r) * 0.8);   // 枯黄叶尖
      if (vCgAux.z > 0.5) c = mix(vec3(0.30, 0.2, 0.08), vec3(0.42, 0.3, 0.1), cgVnoise3(cgP * 30.0)) * (0.8 + 0.4 * cgSeed);   // 落叶
      diffuseColor.rgb = c;
    `,
    ao: `cgAO = mix(0.55, 1.0, smoothstep(0.0, 0.5, clamp(vCgAux.x, 0.0, 1.0)));`,
  }));
}

/** 修剪草坪（西洋楼方形草地）：整齐、略有剪草条纹 */
export function lawnMaterial() {
  return cached('xyLawn', () => proceduralMaterial({
    name: 'xyLawn',
    params: { color: 0xffffff, roughness: 0.92 },
    color: /* glsl */ `
      float n = cgVfbm2(cgP.xz * 0.25, 4);
      float f = cgVnoise2(cgP.xz * 18.0);
      float stripe = step(0.5, fract(cgP.x / 2.4));
      vec3 c = mix(vec3(0.045, 0.085, 0.022), vec3(0.075, 0.12, 0.03), n);
      c *= 0.9 + 0.2 * f + 0.06 * stripe;
      diffuseColor.rgb = c;
    `,
  }));
}

/** 花坛：深色土 + 成簇花点（粉/红/黄/白/紫） */
export function flowerbedMaterial() {
  return cached('xyFlowerbed', () => proceduralMaterial({
    name: 'xyFlowerbed',
    params: { color: 0xffffff, roughness: 0.9 },
    head: `float fbF = 0.0;`,
    color: /* glsl */ `
      vec2 q = cgP.xz * 5.0;
      vec3 v = cgVoronoi2(q);
      float leaf = cgVfbm2(cgP.xz * 3.0, 3);
      vec3 c = mix(vec3(0.03, 0.06, 0.018), vec3(0.06, 0.10, 0.03), leaf);
      float k = v.z;
      fbF = (1.0 - smoothstep(0.12, 0.22, v.x)) * step(0.35, k);
      vec3 fl = k < 0.5 ? vec3(0.62, 0.12, 0.16) : k < 0.65 ? vec3(0.70, 0.45, 0.55) : k < 0.8 ? vec3(0.65, 0.50, 0.08) : k < 0.9 ? vec3(0.62, 0.60, 0.56) : vec3(0.25, 0.10, 0.40);
      c = mix(c, fl, fbF);
      diffuseColor.rgb = c;
    `,
  }));
}
