// 福海景区材质（福海模块私有）。
// 汉白玉台基直接用共享的 marbleMaterial；驳岸石、铺地、园土是本模块自有材质。
// 琉璃瓦 / 木作油饰彩画 / 墙体：arch-cn 的 glazed.js / painted.js / lacquer.js / brick.js 就绪前的临时实现，
// 全部世界空间程序化，依赖几何上的 aux(vec4) 属性（语义见各材质注释）。
import * as THREE from 'three';
import { proceduralMaterial, cached } from '../../core/materials.js';
import { marbleMaterial, AUX_VERTEX_HEAD, AUX_VERTEX_PRE } from '../../materials/marble.js';
import { goldMaterial } from '../../materials/metal.js';

const AUX_FRAG = /* glsl */ `varying vec4 vCgAux;\n`;

// ------------------------------------------------------------------ 调色板 id（aux.w）
// 琉璃瓦色：0 黄  1 绿  2 蓝  3 灰筒瓦  4 紫（翠蓝偏紫，方壶后楼）
export const TILE = { yellow: 0, green: 1, blue: 2, gray: 3, purple: 4 };
// 木作：0 朱红柱  1 绿窗框  2 旋子彩画梁枋  3 椽望（檐下）  4 斗拱层  5 槅扇（棂心）  6 博缝/山花板  7 室内暗部  8 红栏杆  9 墨绿挂落
export const TIMBER = { column: 0, frame: 1, beam: 2, rafter: 3, bracket: 4, lattice: 5, board: 6, dark: 7, rail: 8, fret: 9 };
// 墙：0 红墙  1 白粉墙  2 青砖  3 虎皮石  4 墙帽灰瓦
export const WALL = { red: 0, white: 1, brick: 2, rubble: 3, cap: 4 };

/**
 * 汉白玉（台基、栏杆、桥、踏跺）：维护良好的鼎盛期，几乎无地衣。
 * 第 6 轮（director r6 镜头 4 第 2 条：码头像"刚浇好的混凝土"）：改为旧白——反照率降约 10%、带灰带黄的斑驳与雨渍加重；
 * 并在共享汉白玉着色之后追加一段"水线"处理（只在本模块的材质实例上，按世界高度，常水位 y = 0）：
 *   水下压暗；水线上约 0.25–0.5 m（沿水平方向起伏）为深色湿痕，紧贴水线一道暗绿苔线，湿痕上沿再有一层淡黄的旧水位印。
 */
const FH_WET_GLSL = /* glsl */`
  {
    float fhY = cgP.y;
    if (fhY < 1.2) {
      vec4 fhW = cgN4(vec3(cgP.x * 0.55 + cgP.z * 0.35, 5.3, cgP.z * 0.55 - cgP.x * 0.2));
      vec4 fhW2 = cgN4(vec3(cgP.x * 2.3, 9.1, cgP.z * 2.3));
      float fhVert = 1.0 - smoothstep(0.55, 0.9, abs(cgN.y));
      float fhTop = 0.24 + 0.26 * fhW.x + 0.08 * fhW2.y;                  // 湿痕上沿（起伏）
      float fhWet = 1.0 - smoothstep(fhTop - 0.16, fhTop + 0.02, fhY);
      // 湿痕里有竖向的长短渗痕（沿水平方向的高频噪声）
      fhWet = max(fhWet, (1.0 - smoothstep(fhTop, fhTop + 0.35 * fhW2.x, fhY)) * smoothstep(0.55, 0.8, fhW2.z) * 0.7);
      vec3 fhC = diffuseColor.rgb;
      fhC = mix(fhC, fhC * vec3(0.40, 0.42, 0.36), fhWet * mix(0.6, 1.0, fhVert));
      // 旧水位印：湿痕上沿一条很淡的黄灰带
      float fhMark = (1.0 - smoothstep(0.0, 0.09, abs(fhY - fhTop - 0.1))) * fhVert;
      fhC = mix(fhC, fhC * vec3(0.86, 0.83, 0.72), fhMark * 0.6);
      // 苔线：水线上 0–0.15 m，暗绿、斑驳
      float fhAlg = (1.0 - smoothstep(0.02, 0.12 + 0.08 * fhW.y, abs(fhY - 0.05))) * (0.55 + 0.45 * fhW2.w);
      fhC = mix(fhC, fhC * vec3(0.36, 0.44, 0.30), fhAlg * 0.85);
      // 水下：再暗、偏青绿（水面透明时可见）
      fhC *= mix(vec3(1.0), vec3(0.45, 0.52, 0.46), 1.0 - smoothstep(-0.5, -0.02, fhY));
      diffuseColor.rgb = fhC;
    }
  }
`;
export function marble() {
  return cached('fuhai:marble', () => {
    const m = marbleMaterial({
      variant: 'polished', tint: 0xe4dfd3, seed: 3,
      overrides: { weather: 0.6, lichen: 0.14, streaks: 0.65, warmth: 0.2, rough: 0.55, polish: 0.25, veins: 0.5, chips: 0.35, ochre: 0.15 },
    });
    return withWaterline(m);
  });
}

/**
 * 第 7 轮（近景镜头 16 画舫望蓬岛，COMPOSITION §9.1）：码头石作的近景材质。只给近景精模（closeup.js）用，
 * 由距离 LOD 在离 CLOSE_SHOTS 机位附近时才显示，镜头 1–11 用的仍是上面的 marble() 原实例。
 * 共享汉白玉的近景法线是两层噪声凹凸（7 cm 麻点 + 45 cm 起伏），在 30–40 m 处读成"锤过的铁皮 / 海绵"。这里：
 *   - 两层凹凸都压到很弱（石面是剁斧后磨平的平面，只留极轻的起伏）；
 *   - 边沿磕损：几何上 aux.y（edge）= 1 的棱角附近，按噪声出成片的小凹坑（法线）与发灰的旧茬口（颜色）；
 *   - 踏面磨损：aux.w ∈ [9, 10) 是本模块近景石作的标记，fract(aux.w) = 磨损量（踏跺中部大、两侧小）：
 *     磨损处更亮、更光、污渍和地衣被磨掉；
 *   - 每块石头的色差由 aux.x（cav，逐块随机）带出；雨痕、铁锈黄斑加重（共享参数 heavy / ochre / streaks）。
 * 水线湿痕、苔线与原实例相同（withWaterline）。
 */
const FH_NEAR_COLOR = /* glsl */`
  {
    float fnW = aux.w;
    float fnTag = step(8.95, fnW) * (1.0 - step(10.0, fnW));
    float fnWear = fnTag * fract(fnW);
    float fnUp = smoothstep(0.75, 0.97, n.y);
    vec3 fnC = diffuseColor.rgb;
    // 踏面磨损：中部磨亮磨光（去掉地衣点、积尘），磨损的边缘留一圈淡淡的灰
    float fnPol = fnWear * fnUp;
    vec3 fnClean = vec3(0.66, 0.63, 0.575) * uMTint * (0.94 + 0.08 * M.x);
    fnC = mix(fnC, fnClean, clamp(fnPol * 1.3, 0.0, 0.85));
    // 边沿磕损：成片的小缺口（与法线同一噪声），茬口里积灰偏暗，茬口外沿是新一些的白
    vec4 fnK = cgN4(cgP * 9.0 + 3.7);
    float fnChip = smoothstep(0.68, 0.8, fnK.y) * edge;
    fnC = mix(fnC, fnC * vec3(0.78, 0.76, 0.72), fnChip * 0.45);
    fnC = mix(fnC, fnC * 1.06, (1.0 - fnChip) * edge * 0.5);
    // 立面雨痕：上沿下来的细长深色流痕（4–8 cm 宽、长短不一），与踏面无关
    vec4 fnS = cgN4(vec3(cgP.x * 11.0 + cgP.z * 11.0, cgP.y * 0.9, cgP.z * 3.0 - cgP.x * 3.0) + 17.0);
    float fnRun = smoothstep(0.66, 0.86, fnS.x) * (0.5 + 0.5 * fnS.y) * vert * (1.0 - fnTag);
    fnC = mix(fnC, fnC * vec3(0.66, 0.64, 0.6), fnRun * 0.55);
    // 水线（近景加重，§8 镜头 4 第 2 条）：常水位以上 0.25–0.45 m 一道清楚的湿痕上沿，紧贴水面一条深绿苔线，
    // 湿痕里竖向的渗流。随后原有的水线处理再叠一层。
    vec4 fnQ = cgN4(vec3(cgP.x * 1.7 + cgP.z * 1.3, 2.0, cgP.z * 1.7 - cgP.x * 0.9));
    float fnTop = 0.3 + 0.12 * fnQ.x + 0.05 * fnK.z;
    float fnWet = (1.0 - smoothstep(fnTop - 0.03, fnTop + 0.02, cgP.y)) * mix(0.55, 1.0, vert);
    fnC = mix(fnC, fnC * vec3(0.62, 0.62, 0.56), fnWet);
    float fnMoss = (1.0 - smoothstep(0.03, 0.1 + 0.06 * fnQ.y, abs(cgP.y - 0.06))) * smoothstep(0.3, 0.6, fnQ.z + 0.3 * fnK.w);
    fnC = mix(fnC, vec3(0.05, 0.075, 0.035), fnMoss * 0.75 * vert);
    diffuseColor.rgb = fnC;
  }
`;
const FH_NEAR_ROUGH = /* glsl */`
  {
    float fnW = vCgAux.w;
    float fnWear = step(8.95, fnW) * (1.0 - step(10.0, fnW)) * fract(fnW) * smoothstep(0.75, 0.97, cgN.y);
    roughnessFactor = mix(roughnessFactor, 0.3, fnWear * 0.8);
  }
`;
const FH_NEAR_NORMAL = /* glsl */`
  {
    // 边沿磕损的小凹坑（只在棱角 aux.y > 0 处）
    float fnE = clamp(vCgAux.y, 0.0, 1.0);
    if (fnE > 0.02) {
      vec3 q = cgP * 9.0 + 3.7;
      float k0 = cgN4(q).y, kx = cgN4(q + vec3(0.2, 0.0, 0.0)).y, ky = cgN4(q + vec3(0.0, 0.2, 0.0)).y, kz = cgN4(q + vec3(0.0, 0.0, 0.2)).y;
      float m = smoothstep(0.66, 0.8, k0) * fnE;
      vec3 g = vec3(kx - k0, ky - k0, kz - k0) / 0.2;
      cgBump += (g - cgN * dot(g, cgN)) * m * 0.5;
    }
  }
`;
export function marbleNear() {
  return cached('fuhai:marbleNear', () => {
    const m = marbleMaterial({
      variant: 'polished', tint: 0xe4dfd3, seed: 3,
      overrides: { weather: 0.65, lichen: 0.14, moss: 0.05, streaks: 0.8, warmth: 0.2, rough: 0.58, polish: 0.2, veins: 0.5, chips: 0.4, ochre: 0.22, heavy: 0.1 },
    });
    m.name = 'fuhaiMarbleNear';
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = function (shader, renderer) {
      prev.call(this, shader, renderer);
      let fs = shader.fragmentShader;
      // 压掉共享汉白玉的两层噪声凹凸（麻点 ×0.12、大起伏 ×0.15）
      fs = fs.replace('vec3 bump = g * (0.05 + 0.12 * pit) * fHi + g2 * 0.04 * fMid * (0.4 + uMP.x);',
        'vec3 bump = g * (0.05 + 0.12 * pit) * fHi * 0.12 + g2 * 0.04 * fMid * (0.4 + uMP.x) * 0.15;');
      const mark = 'diffuseColor.a = 1.0;';
      fs = fs.replace(mark, FH_NEAR_COLOR + mark);
      const nl = 'normal = normalize( normal + ( viewMatrix * vec4( cgBump, 0.0 ) ).xyz );';
      fs = fs.replace(nl, FH_NEAR_NORMAL + nl);
      fs = fs.replace('roughnessFactor = clamp(r, 0.18, 0.98);\n  }', 'roughnessFactor = clamp(r, 0.18, 0.98);\n  }\n' + FH_NEAR_ROUGH);
      shader.fragmentShader = fs;
    };
    m.userData.shaderKey = 'marble|fhNear2';
    m.customProgramCacheKey = () => 'marble|fhNear2';
    return withWaterline(m);
  });
}

/** 在共享汉白玉着色末尾插入水线处理（只影响该实例；程序缓存键随之区分） */
function withWaterline(m) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = function (shader, renderer) {
    prev.call(this, shader, renderer);
    const mark = 'diffuseColor.a = 1.0;';
    if (shader.fragmentShader.includes(mark)) shader.fragmentShader = shader.fragmentShader.replace(mark, FH_WET_GLSL + mark);
  };
  m.userData.shaderKey = (m.userData.shaderKey || 'marble') + '|fhWet1';
  const key = m.userData.shaderKey;
  m.customProgramCacheKey = () => key;
  return m;
}

/**
 * 第 6 轮补做（r6 已知缺口 1：arch-cn 建筑自带的台基不受水线处理）：给 arch-cn 的汉白玉 / 青白石材质做一份
 * 带水线湿痕的副本，参数从原材质（userData.marble、tint、seed）原样复制——arch-cn 以后改了石材参数，这里自动跟随。
 * 只用于福海合并后的 arch-cn 网格（site.js），不改 arch-cn 的共享实例。base 不是汉白玉族材质时原样返回。
 */
export function waterlineVariant(base, key) {
  const P = base?.userData?.marble, U = base?.userData?.cgUniforms;
  if (!P || !U?.uMTint) return base;
  return cached('fuhai:wet:' + key, () => {
    const t = U.uMTint.value;
    const m = marbleMaterial({ overrides: { ...P }, tint: new THREE.Color(t.x, t.y, t.z), seed: U.uMR.value.w, side: base.side });
    m.name = (base.name || 'marble') + '-fhWet';
    return withWaterline(m);
  });
}

export function gold() { return cached('fuhai:gold', () => goldMaterial({ wear: 0.25 })); }

// ------------------------------------------------------------------ 驳岸石
// aux.x = 沿岸弧长 (m)，aux.y = 相对墙顶的深度 (m，向下为正)，aux.z = 1 压面石 / 0 墙身，aux.w = 风格（0 青石条石，1 虎皮乱石）
export function revetment() {
  return cached('fuhai:revet', () => proceduralMaterial({
    name: 'fuhaiRevetment',
    params: { color: 0xffffff, roughness: 0.85 },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE, head: AUX_FRAG + /* glsl */`
      // 条石砌块：返回 (到缝距离, 石块 id)
      vec2 fhCourse(vec2 uv, float h, float len){
        float row = floor(uv.y / h);
        float off = cgHash11(row * 7.13) * len;
        float lenR = len * (0.75 + 0.5 * cgHash11(row * 3.7 + 1.0));
        float u = uv.x + off;
        float col = floor(u / lenR);
        vec2 f = vec2(fract(u / lenR) * lenR, fract(uv.y / h) * h);
        float d = min(min(f.x, lenR - f.x), min(f.y, h - f.y));
        return vec2(d, cgHash12(vec2(col, row)));
      }
      // 压面石跨越顶面、倒角与立面，仅沿岸分段，不按墙身高度切水平缝。
      vec2 fhStone(vec2 uv){
        if (vCgAux.z > 0.5) {
          float u = uv.x / 1.38;
          return vec2(abs(fract(u + 0.5) - 0.5) * 1.38, cgHash11(floor(u) + 17.0));
        }
        if (vCgAux.w < 0.5) return fhCourse(uv, 0.42, 1.25);
        vec3 v = cgVoronoi2(uv * 2.6);
        return vec2((v.y - v.x) * 0.22, v.z);
      }
      float fhWet;
      float fhRelief;`,
    color: /* glsl */`
      vec2 uv = vec2(vCgAux.x, -vCgAux.y);
      float style = vCgAux.w;
      vec2 c = fhStone(uv);
      float width = mix(0.033, 0.014, vCgAux.z);
      float joint = 1.0 - smoothstep(width * 0.22, width, c.x);
      fhRelief = smoothstep(0.0, width * 1.6, c.x) * width * 0.34;
      vec3 base = mix(vec3(0.17, 0.18, 0.18), vec3(0.25, 0.25, 0.24), c.y);
      if (style > 0.5) base = mix(vec3(0.17, 0.15, 0.12), vec3(0.27, 0.24, 0.19), c.y);
      float n = cgVfbm2(cgP.xz * 0.7 + cgP.y, 3);
      base *= 0.82 + 0.3 * n;
      if (vCgAux.z > 0.5) { base = mix(vec3(0.24, 0.245, 0.24), vec3(0.31, 0.31, 0.30), c.y) * (0.9 + 0.15 * n); joint *= 0.6; }
      vec3 mortar = vec3(0.115, 0.11, 0.096);
      if (style > 0.5) mortar = vec3(0.27, 0.265, 0.24);   // 第 6 轮：虎皮石灰缝压暗（岗上亭台帮在 4K 下读成浅色石墙）
      vec3 col = mix(base, mortar, joint * 0.85);
      // 水线附近：湿暗、藻绿；水下更暗
      float tide = cgP.y - 0.13 * (n - 0.5) - 0.08 * joint;
      fhWet = 1.0 - smoothstep(0.05, 0.45, tide);
      col = mix(col, col * vec3(0.45, 0.5, 0.42), fhWet * 0.8);
      float algae = (1.0 - smoothstep(0.0, 0.35, abs(tide - 0.08))) * (0.5 + 0.5 * cgVnoise2(cgP.xz * 2.0));
      col = mix(col, vec3(0.06, 0.09, 0.05), algae * 0.5);
      // 雨渍竖条
      float streak = cgVnoise2(vec2(vCgAux.x * 3.0, cgP.y * 0.3)) * smoothstep(0.0, 0.6, vCgAux.y);
      col *= 1.0 - 0.18 * streak * (1.0 - vCgAux.z);
      diffuseColor.rgb = col;`,
    roughness: /* glsl */`roughnessFactor = mix(0.88, 0.45, fhWet);`,
    normal: /* glsl */`
      // 直接对石面高度求导，沿弯岸或朝上的压顶也能取得正确的坡向。
      vec3 dx = dFdx(cgP), dy = dFdy(cgP);
      vec3 tx = cross(dy, cgN), ty = cross(cgN, dx);
      float det = dot(dx, tx);
      cgBump = -sign(det) * (dFdx(fhRelief) * tx + dFdy(fhRelief) * ty) / max(abs(det), 1e-9);
      cgBump *= 1.0 - smoothstep(0.025, 0.10, max(length(dx), length(dy)));`,
  }));
}

// ------------------------------------------------------------------ 地面：方砖铺地 / 园土草地 / 卵石
// aux.w：0 方砖（尺二方砖，斜铺/正铺由 aux.z 决定）  1 园土草地  2 条石甬路（aux.x 沿路向）  3 卵石花街  4 自然岸土坡（按高度）  5 园中碎石土径
//        6 旧方砖（方壶各台，第 6 轮补做；aux.z 同 0）
export function ground() {
  return cached('fuhai:ground', () => proceduralMaterial({
    name: 'fuhaiGround',
    params: { color: 0xffffff, roughness: 0.9 },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE, head: AUX_FRAG,
    color: /* glsl */`
      float kind = vCgAux.w;
      vec3 col;
      float n = cgVfbm2(cgP.xz * 0.35, 4), n2 = cgVnoise2(cgP.xz * 3.1);
      if (kind < 0.5) {
        float ang = vCgAux.z;
        vec2 p = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * cgP.xz / 0.62;
        vec2 f = fract(p), id = floor(p);
        float d = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
        float j = 1.0 - smoothstep(0.015, 0.04, d);
        float h = cgHash12(id);
        // 第 6 轮：逐块色差收窄（原 0.20–0.27 在 4K 下读成灰白棋盘），改由大尺度的旧痕、积尘起伏承担变化
        col = mix(vec3(0.212, 0.214, 0.208), vec3(0.252, 0.25, 0.24), h) * (0.84 + 0.3 * n);
        col *= 0.92 + 0.12 * cgVnoise2(cgP.xz * 0.13 + 2.0);
        col = mix(col, vec3(0.29, 0.28, 0.26), j * 0.6);
        col = mix(col, col * vec3(0.8, 0.9, 0.75), smoothstep(0.55, 0.8, n) * 0.4); // 苔痕
      } else if (kind < 1.5) {
        // 第 3 轮：向地形草地靠拢（更绿、更暗、少露土），免得堤、岛上草地与周围地形接缝处色差明显
        vec3 grass = mix(vec3(0.042, 0.078, 0.026), vec3(0.082, 0.118, 0.04), n);
        grass = mix(grass, vec3(0.11, 0.11, 0.05), smoothstep(0.6, 0.9, n2) * 0.4);
        vec3 soil = vec3(0.12, 0.10, 0.07);
        col = mix(grass, soil, smoothstep(0.66, 0.85, cgVfbm2(cgP.xz * 0.9 + 3.0, 3)) * 0.4);
      } else if (kind < 2.5) {
        vec2 p = vec2(vCgAux.x / 1.1, vCgAux.y / 0.55);
        p.x += cgHash11(floor(p.y)) * 0.7;
        vec2 f = fract(p), id = floor(p);
        float d = min(min(f.x * 1.1, (1.0 - f.x) * 1.1), min(f.y * 0.55, (1.0 - f.y) * 0.55));
        float j = 1.0 - smoothstep(0.01, 0.03, d);
        col = mix(vec3(0.24, 0.24, 0.23), vec3(0.32, 0.315, 0.30), cgHash12(id)) * (0.85 + 0.25 * n);
        col = mix(col, vec3(0.14, 0.14, 0.13), j * 0.7);
      } else if (kind > 5.5) {
        // 6 旧方砖（第 6 轮补做，方壶各台：ref5 台面是中灰的旧砖，不是白石面）：反照率约 0.13–0.17（原 kind 0 约 0.21–0.25），
        // 砖缝积尘发暗（不再是浅色网格线）、逐块轻微色差、个别换补的新砖 / 碎裂旧砖、大片的积尘雨渍斑与缝里的苔
        float ang = vCgAux.z;
        vec2 p = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * cgP.xz / 0.62;
        vec2 f = fract(p), id = floor(p);
        float d = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
        float j = 1.0 - smoothstep(0.012, 0.035, d);
        float h = cgHash12(id), h2 = cgHash12(id + 17.3);
        col = mix(vec3(0.138, 0.139, 0.134), vec3(0.165, 0.163, 0.156), h);
        col *= h2 > 0.965 ? 1.12 : (h2 < 0.04 ? 0.8 : 1.0);                       // 换补的新砖 / 碎裂旧砖
        float big = cgVfbm2(cgP.xz * 0.045 + 7.0, 3), mid = cgVfbm2(cgP.xz * 0.21 + 3.0, 3);
        col *= (0.84 + 0.26 * big) * (0.9 + 0.16 * mid);                         // 大片旧痕、积尘起伏
        col = mix(col, vec3(0.105, 0.104, 0.092), smoothstep(0.55, 0.85, mid) * 0.45);  // 雨渍积尘斑（偏褐）
        col = mix(col, col * vec3(0.78, 0.86, 0.7), smoothstep(0.6, 0.85, n) * 0.35);   // 苔痕
        vec3 jc = mix(vec3(0.085, 0.085, 0.078), vec3(0.07, 0.08, 0.06), smoothstep(0.4, 0.8, n2));
        col = mix(col, jc, j * 0.75);                                             // 砖缝：积尘、缝里长苔
      } else if (kind > 4.5) {
        // 5 园中碎石土径（第 4 轮，柳园小径）：灰褐碎石 + 土，路缘渐入草（aux.y 横向 0..宽，aux.z 路宽）
        vec3 v = cgVoronoi2(cgP.xz * 14.0);
        float grit = smoothstep(0.02, 0.1, v.y - v.x);
        vec3 gc = mix(vec3(0.11, 0.10, 0.085), vec3(0.2, 0.185, 0.155), v.z);
        col = mix(vec3(0.085, 0.075, 0.058), gc, grit * 0.8) * (0.85 + 0.3 * n);
        float e = min(vCgAux.y, vCgAux.z - vCgAux.y) / max(0.05, vCgAux.z);
        vec3 grass = mix(vec3(0.042, 0.078, 0.026), vec3(0.082, 0.118, 0.04), n);
        col = mix(grass, col, smoothstep(0.02, 0.2 + 0.12 * n2, e));
      } else if (kind > 3.5) {
        // 4 自然岸土坡（第 4 轮）：坡顶草皮 → 中段露土、草丛斑驳 → 水线湿泥、藻痕
        vec3 grass = mix(vec3(0.040, 0.074, 0.025), vec3(0.078, 0.112, 0.038), n);
        vec3 soil = mix(vec3(0.105, 0.085, 0.058), vec3(0.15, 0.125, 0.085), n2);
        vec3 mud = vec3(0.05, 0.048, 0.034);
        float tuft = smoothstep(0.35, 0.75, cgVfbm2(cgP.xz * 1.7 + 7.0, 3));
        // 第 5 轮：草皮一直铺到水边（ref4 草坡入水），露土只在水线上方成片斑驳出现，不再是一圈整齐的土带
        float bare = smoothstep(0.55, 0.8, cgVfbm2(cgP.xz * 0.45 + 11.0, 3));
        float gH = smoothstep(0.04, 0.3 + 0.5 * bare, cgP.y + 0.25 * tuft - 0.1 * bare);
        grass = mix(grass, vec3(0.055, 0.07, 0.03), smoothstep(0.4, 0.0, cgP.y) * 0.6);   // 近水草色发暗、偏黄
        grass *= 0.8 + 0.4 * cgVnoise2(cgP.xz * 0.9 + 5.0);                               // 草丛高低的明暗斑块
        col = mix(soil, grass, gH);
        col = mix(col, mud, 1.0 - smoothstep(0.02, 0.32, cgP.y));
        col = mix(col, vec3(0.045, 0.07, 0.035), smoothstep(0.25, 0.0, abs(cgP.y - 0.06)) * 0.45 * (0.5 + 0.5 * n2));
      } else {
        vec3 v = cgVoronoi2(cgP.xz * 9.0);
        float pebble = smoothstep(0.02, 0.12, v.y - v.x);
        vec3 pc = mix(vec3(0.30, 0.29, 0.27), vec3(0.52, 0.50, 0.46), v.z);
        col = mix(vec3(0.18, 0.17, 0.15), pc, pebble);
        // 花街纹样：方格菱形分隔的瓦条
        vec2 g = abs(fract(cgP.xz / 1.6 + 0.5) - 0.5);
        float lineD = min(abs(g.x - g.y), min(g.x, g.y));
        col = mix(col, vec3(0.16, 0.16, 0.16), 1.0 - smoothstep(0.012, 0.03, lineD));
      }
      diffuseColor.rgb = col;`,
    roughness: /* glsl */`roughnessFactor = vCgAux.w > 5.5 ? 0.88 : (vCgAux.w > 3.5 ? mix(0.5, 0.95, smoothstep(0.0, 0.3, cgP.y)) : (vCgAux.w > 0.5 && vCgAux.w < 1.5 ? 0.95 : 0.82));`,
    // 第 6 轮（r5 缺口 3：岛上草地读成一块平板）：草地（kind 1、4）加低频法线起伏（约 6 m 一起伏、倾角数度）
    // 与草丛尺度的细碎起伏，受光面出现缓坡明暗，草地与坡肩之间不再是一块平板接一道折线。几何不变。
    normal: /* glsl */`
      float kind = vCgAux.w;
      if ((kind > 0.5 && kind < 1.5) || (kind > 3.5 && kind < 4.5)) {
        float e = 0.5;
        vec2 q = cgP.xz;
        float h0 = cgVfbm2(q * 0.16, 3), hx = cgVfbm2((q + vec2(e, 0.0)) * 0.16, 3), hz = cgVfbm2((q + vec2(0.0, e)) * 0.16, 3);
        float t0 = cgVnoise2(q * 0.9 + 4.0), tx = cgVnoise2((q + vec2(e, 0.0)) * 0.9 + 4.0), tz = cgVnoise2((q + vec2(0.0, e)) * 0.9 + 4.0);
        float up = smoothstep(0.3, 0.9, cgN.y);
        vec2 g = (vec2(hx - h0, hz - h0) * 0.8 + vec2(tx - t0, tz - t0) * 0.12) / e;
        cgBump = -vec3(g.x, 0.0, g.y) * up;
      }`,
  }));
}

// ------------------------------------------------------------------ 琉璃瓦（临时，arch-cn glazed.js 就绪后替换）
// aux.x = 沿檐方向坐标 (m)，aux.y = 沿坡向上距离 (m)，aux.z = 到侧边（戗脊/垂脊/博缝）的距离 (m)，
// aux.w = 瓦色 id + 8 × 剪边色 id（剪边色 = 瓦色时无剪边）；aux.w ≥ 64 = 屋脊（实心脊筒，不做瓦垄）
export function glazed() {
  return cached('fuhai:glazed', () => proceduralMaterial({
    name: 'fuhaiGlazedTile',
    params: { color: 0xffffff, roughness: 0.32, metalness: 0.0 },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE, head: AUX_FRAG + /* glsl */`
      vec3 fhTile(float id){
        if (id < 0.5) return vec3(0.55, 0.37, 0.055);
        if (id < 1.5) return vec3(0.075, 0.23, 0.11);
        if (id < 2.5) return vec3(0.035, 0.085, 0.24);
        if (id < 3.5) return vec3(0.115, 0.118, 0.12);
        return vec3(0.12, 0.07, 0.20);
      }
      float fhGlossy(float id){ return id > 2.5 && id < 3.5 ? 0.0 : 1.0; }`,
    color: /* glsl */`
      float w = vCgAux.w;
      float ridge = step(63.5, w); w = mod(w, 64.0);
      float base = mod(w, 8.0), trim = floor(w / 8.0);
      float useTrim = (1.0 - ridge) * step(0.5, abs(trim - base)) * (1.0 - step(0.6, vCgAux.y) * step(0.55, vCgAux.z));
      float id = useTrim > 0.5 ? trim : base;
      if (ridge > 0.5) id = base;
      vec3 c = fhTile(id);
      // 瓦垄：筒瓦（凸）与板瓦沟（凹，暗）
      float sp = 0.34;
      float ph = fract(vCgAux.x / sp);
      float tube = smoothstep(0.0, 0.32, 0.5 - abs(ph - 0.5));   // 1 = 筒瓦脊线
      float course = fract(vCgAux.y / 0.27);
      vec2 tid = vec2(floor(vCgAux.x / sp), floor(vCgAux.y / 0.27));
      float h = cgHash12(tid);
      float n = cgVfbm2(cgP.xz * 0.25 + cgP.y * 0.1, 3);
      if (ridge < 0.5) {
        c *= mix(0.55, 1.0, tube) * (0.88 + 0.22 * h) * (0.9 + 0.2 * n);
        c *= 1.0 - 0.25 * smoothstep(0.85, 1.0, course) * (1.0 - tube);
        // 檐口勾头滴水一排略暗
        c *= mix(0.75, 1.0, smoothstep(0.0, 0.25, vCgAux.y));
      } else {
        c *= 0.95 + 0.1 * n;
      }
      // 轻微积尘（灰黄），只在朝上的面
      float dust = smoothstep(0.55, 0.95, cgN.y) * (0.25 + 0.35 * n) * fhGlossy(id);
      c = mix(c, vec3(0.30, 0.27, 0.21), dust * 0.25);
      diffuseColor.rgb = c;`,
    roughness: /* glsl */`
      float w = mod(vCgAux.w, 64.0); float b = mod(w, 8.0);
      float ph = fract(vCgAux.x / 0.34);
      float tube = smoothstep(0.0, 0.32, 0.5 - abs(ph - 0.5));
      roughnessFactor = (b > 2.5 && b < 3.5) ? 0.82 : mix(0.5, 0.22, tube);`,
    normal: /* glsl */`
      if (vCgAux.w < 63.5) {
        float sp = 0.34;
        float ph = fract(vCgAux.x / sp) - 0.5;
        // 筒瓦截面近似半圆：坡度 = d(height)/du
        float slope = -sign(ph) * smoothstep(0.05, 0.3, abs(ph)) * (1.0 - smoothstep(0.32, 0.5, abs(ph))) * 2.2;
        float slope2 = (fract(vCgAux.y / 0.27) > 0.88 ? 0.5 : 0.0);
        vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), cgN) + vec3(1e-4, 0.0, 0.0));
        vec3 D = normalize(cross(cgN, T));
        cgBump = (T * slope + D * slope2) * 0.35;
      }`,
  }));
}

// ------------------------------------------------------------------ 木作油饰与彩画（临时，arch-cn painted.js / lacquer.js 就绪后替换）
// aux.x = 沿构件长度 (m)，aux.y = 垂直/横向坐标 (m)，aux.z = 构件长度 (m)（彩画分段用），aux.w = TIMBER id
export function timber() {
  return cached('fuhai:timber', () => proceduralMaterial({
    name: 'fuhaiTimber',
    params: { color: 0xffffff, roughness: 0.55 },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE, head: AUX_FRAG + /* glsl */`
      const vec3 RED = vec3(0.35, 0.05, 0.03);
      const vec3 QING = vec3(0.03, 0.12, 0.22);
      const vec3 LV = vec3(0.05, 0.22, 0.12);
      const vec3 JIN = vec3(0.62, 0.42, 0.12);`,
    color: /* glsl */`
      float id = vCgAux.w;
      float u = vCgAux.x, v = vCgAux.y, L = max(vCgAux.z, 0.01);
      float n = cgVfbm2(cgP.xz * 0.8 + cgP.y * 0.5, 3);
      vec3 c;
      if (id < 0.5) { c = RED * (0.88 + 0.22 * n); }
      else if (id < 1.5) { c = LV * (0.85 + 0.25 * n); }
      else if (id < 2.5) {
        // 旋子彩画：两端箍头（青绿相间），中间枋心（青/绿交替），金线分界
        float e = min(u, L - u);
        float seg = e < 0.35 ? 0.0 : (e < L * 0.28 ? 1.0 : 2.0);
        float band = floor(v / 0.3);
        float alt = mod(band + seg, 2.0);
        c = mix(QING, LV, alt);
        if (seg > 1.5) c = mix(QING, LV, mod(band, 2.0)) * 1.05;
        // 旋花（找头部分的圆形）
        if (seg > 0.5 && seg < 1.5) { vec2 q = vec2(fract(u / 0.6) - 0.5, fract(v / 0.3) - 0.5); float r = length(q * vec2(1.0, 2.0)); c = mix(c, mix(QING, vec3(0.5), 0.25), smoothstep(0.32, 0.28, r) * smoothstep(0.12, 0.16, r)); }
        float gl = min(abs(e - 0.35), abs(e - L * 0.28));
        gl = min(gl, abs(fract(v / 0.3 + 0.5) - 0.5) * 0.3);
        c = mix(c, JIN, 1.0 - smoothstep(0.012, 0.03, gl));
      }
      else if (id < 3.5) {
        float r = fract(u / 0.32);
        float raf = smoothstep(0.08, 0.14, r) * smoothstep(0.62, 0.56, r);
        c = mix(RED * 0.8, mix(LV, QING, step(0.5, fract(u / 0.64))) * 0.9, raf);
        c = mix(c, JIN * 0.7, step(0.0, -v) * step(v, -0.0) * 0.0);
      }
      else if (id < 4.5) {
        // 斗拱层：青绿斗拱块 + 红垫栱板
        float r = fract(u / 1.0);
        float blk = smoothstep(0.1, 0.15, r) * smoothstep(0.6, 0.55, r);
        float tier = fract(v / 0.22);
        c = mix(RED * 0.7, mix(QING, LV, step(0.5, tier)), blk);
        c = mix(c, JIN, (1.0 - smoothstep(0.01, 0.03, abs(tier - 0.5))) * blk * 0.6);
      }
      else if (id < 5.5) {
        // 槅扇：外框红、绦环板/裙板、上部棂心（步步锦格），格内糊纸透暗
        vec2 p = vec2(u, v);
        float pw = 0.9; // 扇宽
        float fu = fract(u / pw) * pw;
        float fr = min(fu, pw - fu);
        float H = vCgAux.z;
        float frame = 1.0 - step(0.06, fr);
        float upper = step(H * 0.42, v) * step(v, H - 0.12);
        vec2 g = fract(vec2(u / 0.15, v / 0.2));
        float bar = 1.0 - step(0.12, min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y)));
        vec3 paper = vec3(0.09, 0.07, 0.05);
        c = RED * 0.9;
        if (upper > 0.5) c = mix(paper, RED * 0.85, bar);
        if (frame > 0.5) c = RED;
        // 裙板上金色团花
        float qun = step(0.12, v) * step(v, H * 0.32);
        vec2 q = vec2(fr - pw * 0.25, v - H * 0.2);
        c = mix(c, JIN, qun * (1.0 - smoothstep(0.1, 0.12, length(q * vec2(1.0, 0.8)))) * 0.6);
      }
      else if (id < 6.5) {
        c = RED;
        float ed = min(v, 0.5);
        c = mix(c, JIN, (1.0 - smoothstep(0.03, 0.06, abs(v - 0.08))) * 0.8);
        // 山花金色绶带纹
        vec2 q = vec2(fract(u / 0.8) - 0.5, fract(v / 0.8) - 0.5);
        c = mix(c, JIN, (1.0 - smoothstep(0.18, 0.22, length(q))) * smoothstep(0.1, 0.14, length(q)) * 0.7);
      }
      else if (id < 7.5) { c = vec3(0.025, 0.02, 0.018); }
      else if (id < 8.5) { c = RED * (0.9 + 0.2 * n); }
      else {
        // 挂落（楣子）：绿地金线回纹
        vec2 g = fract(vec2(u / 0.25, v / 0.25));
        float bar = 1.0 - step(0.15, min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y)));
        c = mix(LV * 0.6, JIN * 0.7, bar * 0.5);
      }
      diffuseColor.rgb = c;`,
    roughness: /* glsl */`float id = vCgAux.w; roughnessFactor = id < 0.5 || (id > 7.5 && id < 8.5) ? 0.42 : (id > 6.5 && id < 7.5 ? 0.95 : 0.6);`,
  }));
}

// ------------------------------------------------------------------ 墙
// aux.x = 沿墙 (m)，aux.y = 高度 (m)，aux.w = WALL id
export function walls() {
  return cached('fuhai:walls', () => proceduralMaterial({
    name: 'fuhaiWalls',
    params: { color: 0xffffff, roughness: 0.9 },
    vertexHead: AUX_VERTEX_HEAD, vertexPre: AUX_VERTEX_PRE, head: AUX_FRAG,
    color: /* glsl */`
      float id = vCgAux.w;
      float n = cgVfbm2(cgP.xz * 0.4 + cgP.y * 0.7, 4);
      float n2 = cgVnoise2(vec2(vCgAux.x * 4.0, vCgAux.y * 0.6));
      vec3 c;
      if (id < 0.5) { c = vec3(0.30, 0.065, 0.04) * (0.85 + 0.3 * n); c *= 1.0 - 0.15 * n2 * smoothstep(1.5, 0.0, vCgAux.y); }
      else if (id < 1.5) {
        c = vec3(0.55, 0.545, 0.51) * (0.88 + 0.18 * n); c *= 1.0 - 0.2 * n2 * smoothstep(1.2, 0.0, vCgAux.y);
        // 下碱（青砖裙肩）
        if (vCgAux.y < 0.85) {
          vec2 p = vec2(vCgAux.x / 0.29, vCgAux.y / 0.075); p.x += 0.5 * mod(floor(p.y), 2.0);
          vec2 f = fract(p);
          float j = 1.0 - smoothstep(0.03, 0.09, min(min(f.x, 1.0 - f.x) * 3.9, min(f.y, 1.0 - f.y)));
          c = mix(vec3(0.15, 0.16, 0.16) * (0.85 + 0.3 * cgHash12(floor(p))), vec3(0.38, 0.38, 0.36), j * 0.6);
        }
      }
      else if (id < 2.5) {
        vec2 p = vec2(vCgAux.x / 0.29, vCgAux.y / 0.075);
        p.x += 0.5 * mod(floor(p.y), 2.0);
        vec2 f = fract(p);
        float j = 1.0 - smoothstep(0.03, 0.09, min(min(f.x, 1.0 - f.x) * 3.9, min(f.y, 1.0 - f.y)));
        c = vec3(0.16, 0.17, 0.17) * (0.85 + 0.3 * cgHash12(floor(p)) ) * (0.9 + 0.2 * n);
        c = mix(c, vec3(0.42, 0.42, 0.40), j * 0.6);
      }
      else if (id < 3.5) {
        vec3 v = cgVoronoi2(vec2(vCgAux.x, vCgAux.y) * 2.8);
        float j = 1.0 - smoothstep(0.03, 0.09, v.y - v.x);
        c = mix(vec3(0.17, 0.15, 0.12), vec3(0.27, 0.24, 0.19), v.z) * (0.85 + 0.25 * n);
        c = mix(c, vec3(0.38, 0.37, 0.34), j);
      }
      else { c = vec3(0.11, 0.115, 0.12) * (0.9 + 0.2 * n); }
      diffuseColor.rgb = c;`,
  }));
}

/** 灯笼/匾额等发光点缀的金属件之外的通用暗色（门洞内部） */
export function voidMat() {
  return cached('fuhai:void', () => {
    const m = new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 1 });
    m.name = 'fuhaiVoid';
    return m;
  });
}
