// 屋面瓦材质：琉璃瓦（黄/绿/蓝/紫/黑）与布瓦（灰筒瓦，不上釉）。剪边屋面用 field + edge 两种釉色。
// 归属：chinese-arch 代理。其他模块只引用，不修改。
//
//   import { tileMaterial } from '../materials/glazed.js';
//   tileMaterial({ field: 'yellow' })                      // 满铺黄琉璃
//   tileMaterial({ field: 'green', edge: 'yellow' })       // 黄琉璃剪边、绿琉璃心
//   tileMaterial({ field: 'grey' })                        // 布瓦（灰筒瓦）
//
// 约定的几何属性（src/arch-cn/roof.js 写入；其他模块自制瓦面时照此写）：
//   uv.x = 瓦垄坐标（整数处是筒瓦中心，半整数处是板瓦沟心）   uv.y = 沿坡向下的弧长（米，自屋脊向檐口增大或反之皆可）
//   aux.x = 凹陷/积灰  aux.y = 棱边  aux.z = 剪边标志（>0.5 用 edge 釉色）
//   aux.w = 部件：0 板瓦底面（着色器画板瓦搭接与沟槽）  1 筒瓦  2 脊件（脊筒子、吻兽）  3 勾头滴水
// 釉色不均：每块瓦独立的色相/明度/粗糙度抖动，低频窑变色斑，沿坡流下的雨痕与积尘，剪边。
import * as THREE from 'three';
import { proceduralMaterial, cached } from '../core/materials.js';
import { AUX_VERTEX_HEAD, AUX_VERTEX_PRE, NOISE_TEX_HEAD, noiseTexture } from './marble.js';

export const GLAZE = {
  yellow: { c: [0.56, 0.36, 0.05], rough: 0.22, glazed: 1 },
  // 第 4 轮：绿琉璃压深、偏黄绿（俯视不再被天光洗成薄荷色）；紫琉璃改为 ref5 的灰紫（低饱和、偏暗）
  // 第 6 轮：绿琉璃降饱和约 20%、降明度约 10%，清漆层减弱（director §8 镜头 4/5：读成塑料）
  green: { c: [0.05, 0.125, 0.066], rough: 0.34, glazed: 1, cc: 0.24 },
  blue: { c: [0.03, 0.065, 0.2], rough: 0.24, glazed: 1 },
  purple: { c: [0.085, 0.054, 0.08], rough: 0.34, glazed: 1 },
  black: { c: [0.02, 0.02, 0.022], rough: 0.2, glazed: 1 },
  grey: { c: [0.105, 0.108, 0.112], rough: 0.82, glazed: 0 },
  // 第 5 轮：旧布瓦（园墙墙帽、水关：风化积尘、苔痕，比殿宇布瓦更深，鸟瞰下不再泛浅灰）
  greyDark: { c: [0.058, 0.061, 0.06], rough: 0.88, glazed: 0 },
};

const VHEAD = AUX_VERTEX_HEAD + /* glsl */ `varying vec2 vCnUv;`;
const VPRE = AUX_VERTEX_PRE + /* glsl */ `vCnUv = uv;`;

const HEAD = /* glsl */ `
${NOISE_TEX_HEAD}
varying vec4 vCgAux;
varying vec2 vCnUv;
uniform vec3 uField, uEdge;
uniform vec4 uTP;   // x 瓦长(m), y 场釉是否上釉, z 剪边是否上釉, w 种子
uniform vec2 uRough; // 场/边 基础粗糙度
float cnTileGlazed;
float cnTileRough;
float cnCloseMoss = 0.0;  // 第 8 轮近景：苔藓覆盖
float cnCloseDust = 0.0;
// 余切标架：由屏幕导数求得 uv 在世界空间的切向
void cnFrame(vec3 N, out vec3 T, out vec3 B){
  vec3 dp1 = dFdx(vCgWorldPos), dp2 = dFdy(vCgWorldPos);
  vec2 du1 = dFdx(vCnUv), du2 = dFdy(vCnUv);
  vec3 dp2p = cross(dp2, N), dp1p = cross(N, dp1);
  T = dp2p * du1.x + dp1p * du2.x;
  B = dp2p * du1.y + dp1p * du2.y;
  float im = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
  T *= im; B *= im;
}
// 勾头 / 滴水的浮雕高度（uv 为构件局部坐标；kind：aux.y = 1 勾头，2 滴水）
float cnWaH(vec2 q, float kind){
  if (kind < 1.5) {
    float r = length(q), a = atan(q.y, q.x);
    float h = smoothstep(0.83, 0.89, r) * (1.0 - smoothstep(0.96, 1.0, r));              // 边轮
    float ca = (fract(a * 18.0 / 6.2831853) - 0.5) * 6.2831853 / 18.0 * r;
    h += 0.8 * smoothstep(0.075, 0.035, length(vec2(r - 0.73, ca)));                    // 连珠
    h += 0.5 * smoothstep(0.6, 0.57, r) * smoothstep(0.53, 0.56, r);                    // 内圈细棱
    float c = 1.0 - smoothstep(0.0, 0.45, r);
    h += 0.9 * c * c;                                                                    // 当心隆起
    h += 0.4 * smoothstep(0.52, 0.25, r) * smoothstep(0.08, 0.2, r) * (0.5 + 0.5 * sin(a * 3.0 + r * 11.0)); // 卷云纹
    return h;
  }
  float y = clamp(q.y, 0.0, 1.0), ax = abs(q.x);
  float hw = y < 0.32 ? 1.0 : y < 0.52 ? mix(1.0, 0.9, (y - 0.32) / 0.2) : y < 0.6 ? mix(0.9, 0.74, (y - 0.52) / 0.08) : y < 0.72 ? mix(0.74, 0.62, (y - 0.6) / 0.12)
    : y < 0.76 ? mix(0.62, 0.44, (y - 0.72) / 0.04) : y < 0.86 ? mix(0.44, 0.3, (y - 0.76) / 0.1) : y < 0.9 ? mix(0.3, 0.14, (y - 0.86) / 0.04) : mix(0.14, 0.0, (y - 0.9) / 0.1);
  float e = min(hw - ax, y * 1.4);
  float h = smoothstep(0.0, 0.05, e) * (1.0 - smoothstep(0.1, 0.16, e));              // 边缘起线
  float rc = length(vec2(q.x * 0.8, y - 0.42));
  h += 0.8 * smoothstep(0.3, 0.12, rc);                                                  // 当心团花
  h += 0.4 * smoothstep(0.03, 0.0, abs(rc - 0.36)) * step(0.15, e);                      // 团花外圈
  return h;
}
`;

const COLOR = /* glsl */ `
  float part = vCgAux.w;
  float isEdge = step(0.5, vCgAux.z);
  vec3 base = mix(uField, uEdge, isEdge);
  cnTileGlazed = mix(uTP.y, uTP.z, isEdge);
  cnTileRough = mix(uRough.x, uRough.y, isEdge);
  float L = uTP.x;
  // 筒瓦整条垄的 u 恰在半整数上，按垄取整避免插值误差跨列。
  float col = floor(vCnUv.x + (part > 0.5 && part < 1.5 ? 0.0 : 0.5));
  float row = floor(vCnUv.y / L);
  if (part > 1.5 && part < 2.5) { L *= 1.9; row = floor(vCnUv.y / L); } // 脊筒子更长
  float h1 = cgHash12(vec2(col, row) + uTP.w);
  float h2 = cgHash12(vec2(row * 1.37 + 5.1, col * 0.71) + uTP.w);
  float h3 = cgHash12(vec2(col * 3.1 + 1.7, row * 2.3));
  if (part > 1.5) { vec4 rn = cgN4(cgP * 1.7 + 3.0); h1 = rn.x; h2 = rn.y; h3 = 0.5; }
  vec3 p = cgP + uTP.w * 7.0;
  vec4 lo = cgN4(p * 0.18), mi = cgN4(cgR1 * p * 0.9);
  // 行、列任一方向不足两像素时，将窑色差收回到批次均值。
  float rowFoot = fwidth(vCnUv.y / L);
  float resolve = 1.0 - smoothstep(0.12, 0.55, max(fwidth(vCnUv.x), rowFoot));
  float kiln = part < 1.5 ? resolve : 1.0;
  // 每块瓦的釉色/烧成差异
  vec3 c = base;
  if (cnTileGlazed > 0.5) {
    c *= 0.98 + 0.19 * (h1 - 0.5) * kiln;
    c.r *= 1.0 + 0.09 * kiln * (h2 - 0.5);
    c.g *= 1.0 + 0.07 * kiln * (h3 - 0.5);
    // 窑变：少量瓦偏深偏褐
    c = mix(c, c * vec3(0.62, 0.55, 0.5), step(0.96, h2) * 0.45 * kiln);
    // 第 4 轮：釉色不均——个别瓦釉薄发白（素胎透出）、个别偏橙红（火候高）
    c = mix(c, c * vec3(1.18, 1.12, 1.25) + vec3(0.03), step(0.97, h3) * 0.36 * kiln);
    c = mix(c, c * vec3(1.1, 0.82, 0.6), smoothstep(0.82, 0.9, h1) * step(0.5, h2) * 0.4 * kiln);
    // 每块瓦内的流釉：上端釉薄偏淡，下端积釉偏深偏饱和
    float fvG = fract(vCnUv.y / L);
    c *= mix(0.97, mix(1.035, 0.905, smoothstep(0.15, 0.95, fvG)), kiln);
    // 低频不均（成片的批次色差 + 中频斑驳）
    c *= 0.84 + 0.26 * lo.x;
    c = mix(c, c * vec3(1.06, 0.95, 0.85), smoothstep(0.55, 0.8, lo.y) * 0.5);
    c *= 0.93 + 0.14 * mi.x;
    // 第 6 轮：逐块釉色抖动 ±5%（色相在偏黄 ↔ 偏蓝之间摆动，绿琉璃不再是同一块塑料色）
    float hj = (cgHash12(vec2(col * 1.91 + 3.3, row * 0.77 + uTP.w * 1.3)) - 0.5) * 0.07 * kiln;
    c *= vec3(1.0 + hj, 1.0 + 0.25 * hj, 1.0 - hj);
  } else {
    // 布瓦：灰黑、偏蓝灰或偏暖灰，大片低频不均
    c *= 0.98 + 0.27 * (h1 - 0.5) * kiln;
    c = mix(c, c * vec3(0.92, 0.97, 1.08), mix(0.5, h2, kiln));
    c *= 0.82 + 0.34 * lo.x;
  }
  float fv = fract(vCnUv.y / L);
  float fu = vCnUv.x - col; // -0.5..0.5，0 = 筒瓦中心
  if (part > 1.5 && part < 2.5) {
    // 脊筒子接缝 + 当沟/压当条的横向分层（截面 uv.x = 轮廓位置 0..1）
    c *= 1.0 - 0.45 * smoothstep(0.025, 0.0, min(fv, 1.0 - fv));
    float band = abs(fract(vCnUv.x * 10.0) - 0.5);
    c *= 0.9 + 0.1 * smoothstep(0.0, 0.2, band);
  }
  // 第 6 轮：像素足迹（每像素跨过多少道瓦垄）。法线凹凸按足迹淡出（不再按固定距离），
  // 淡出后由颜色补回瓦垄间的平均明暗（远处屋面不再是一整片平涂）
  float cnFoot = fwidth(vCnUv.x);
  float cnFar = smoothstep(0.18, 0.45, cnFoot);
  if (part < 0.5) {
    // 板瓦：沟心略亮（被雨水冲刷），靠近筒瓦处阴暗积尘；每块下端搭接处有暗线
    float ch = abs(fu) * 2.0;                      // 0 沟心 → 1 筒瓦边
    c *= 0.78 + 0.22 * (1.0 - ch * ch);
    c *= 1.0 - 0.16 * cnFar;
    c *= 1.0 - 0.31 * (1.0 - smoothstep(0.0, 0.09, fv)) * resolve;
  } else if (part < 1.5) {
    // 筒瓦接缝（熊头）：接缝处一圈细暗线 + 灰浆
    float j = 1.0 - smoothstep(0.0, 0.03, fv) + smoothstep(0.97, 1.0, fv) * 0.5;
    c = mix(c, vec3(0.22, 0.21, 0.19), j * 0.48 * resolve);
  }
  if (part > 2.5 && vCgAux.y > 0.5) {
    // 勾头/滴水：浮雕凹处略暗（积尘），凸处釉厚略亮
    float hh = cnWaH(vCnUv, vCgAux.y);
    c *= 0.8 + 0.25 * clamp(hh, 0.0, 1.0);
  }
  // 沿坡流下的雨痕与积尘（沿瓦垄方向拉长）
  float streak = cgN4(vec3(vCnUv.x * 2.3, vCnUv.y * 0.16, uTP.w)).x;
  float dust = smoothstep(0.45, 0.85, streak) * 0.5 + smoothstep(0.55, 0.9, mi.y) * 0.4;
  vec3 dustC = vec3(0.30, 0.28, 0.25) * (cnTileGlazed > 0.5 ? 1.0 : 0.6);
  c = mix(c, dustC, dust * (cnTileGlazed > 0.5 ? 0.22 : 0.12));
  // 积尘：朝上的面更多
  c = mix(c, dustC, clamp(cgN.y, 0.0, 1.0) * 0.08 * (0.5 + lo.z));
  // 缝隙
  c = mix(c, vec3(0.03), clamp(vCgAux.x, 0.0, 1.0) * 0.5);
  diffuseColor.rgb *= c;
  cnTileRough = clamp(cnTileRough + 0.25 * dust + kiln * (cnTileGlazed > 0.5 ? 0.1 * (h3 - 0.5) + 0.16 * step(0.94, h3) : 0.1 * (h2 - 0.5)), 0.08, 0.95);
`;

const ROUGH = /* glsl */ `roughnessFactor = cnTileRough;`;

const NORMAL = /* glsl */ `
  {
    float part = vCgAux.w;
    vec3 T, B; cnFrame(cgN, T, B);
    float L = uTP.x;
    float col = floor(vCnUv.x + 0.5);
    float fu = vCnUv.x - col;
    float fv = fract(vCnUv.y / L);
    // 视距淡出，避免远处闪烁
    float dist = length(cameraPosition - cgP);
    // 第 6 轮：按像素足迹淡出（4K 下更远处仍有瓦垄明暗，预览分辨率下自动收掉，避免闪烁）
    float fadeD = 1.0 - smoothstep(0.12, 0.3, fwidth(vCnUv.x));
    vec2 g = vec2(0.0);
    if (part < 0.5) {
      // 板瓦凹弧：h = -cos(2π fu') → 斜率；搭接台阶
      g.x = sin(6.2831 * (fu + 0.5)) * 0.55;
      g.y = -(1.0 - smoothstep(0.0, 0.1, fv)) * 1.2 + 0.12;
    } else if (part < 1.5) {
      // 筒瓦接缝：熊头处的凸起
      g.y = (smoothstep(0.0, 0.03, fv) - smoothstep(0.03, 0.07, fv)) * 2.0;
    }
    g.y *= 1.0 - smoothstep(0.08, 0.36, fwidth(vCnUv.y / L));
    vec3 n = (g.x * T + g.y * B) * 0.35 * fadeD;
    if (part > 2.5 && vCgAux.y > 0.5) {
      // 勾头 / 滴水浮雕：对高度场做中心差分
      vec2 q = vCnUv; float e = 0.02;
      float hx = cnWaH(q + vec2(e, 0.0), vCgAux.y) - cnWaH(q - vec2(e, 0.0), vCgAux.y);
      float hy = cnWaH(q + vec2(0.0, e), vCgAux.y) - cnWaH(q - vec2(0.0, e), vCgAux.y);
      n = -(hx * T + hy * B) / (2.0 * e) * 0.07 * (1.0 - smoothstep(30.0, 90.0, dist));
    }
    vec4 mi = cgN4(cgP * 9.0);
    n += (mi.xyz - 0.5) * (cnTileGlazed > 0.5 ? 0.03 : 0.12);
    cgBump = n - cgN * dot(n, cgN);
  }
`;
const AO = /* glsl */ `
  {
    float part = vCgAux.w;
    float col = floor(vCnUv.x + 0.5);
    float fu = abs(vCnUv.x - col) * 2.0;
    cgAO = 1.0 - 0.6 * clamp(vCgAux.x, 0.0, 1.0);
    if (part < 0.5) cgAO *= 0.6 + 0.4 * (1.0 - fu * fu * fu);
  }
`;

// ------------------------------------------------------------------ 第 8 轮：近景精模（close）
// 人眼高度近景（镜头 12–15）里屋面离机位 5–50 m，原材质的釉色/布瓦是均匀的一片。近景版在原着色之上加：
//   瓦垄积尘：板瓦沟两侧贴着筒瓦的夹角里积灰土（浅灰褐），沟心被雨水冲得较净；
//   雨痕：沟心沿坡向的深色水渍长条（逐垄不同），筒瓦两侧的钙质白痕；
//   苔斑：成片的深绿黑苔藓（偏向沟角、檐口一带、布瓦更多），筒瓦背上的灰绿/灰白地衣小圆斑；
//   落叶碎屑：沟里零星的深褐小点。
// 全部按像素足迹（每像素跨几道瓦垄）淡出，远处退回原材质的平均明暗，不闪。琉璃瓦只取一半强度（釉面不长苔）。
const CLOSE_COLOR = /* glsl */ `
  {
    float pfN = fwidth(vCnUv.x);
    float nearT = 1.0 - smoothstep(0.1, 0.35, pfN);
    if (nearT > 0.0 && part < 2.5) {
      float gw = cnTileGlazed > 0.5 ? 0.45 : 1.0;
      float vy = vCnUv.y;
      vec3 pw = cgP + uTP.w * 5.0;
      vec4 n1 = cgN4(pw * 2.3), n2 = cgN4(cgR2 * pw * 7.0), n3 = cgN4(cgR1 * pw * 0.7 + 4.0);
      float colH = cgHash12(vec2(col * 1.13, 7.7 + uTP.w));
      // 旧布瓦整体更沉（风化、积尘后的青灰），按瓦片抖动
      if (cnTileGlazed < 0.5) c *= mix(1.0, 0.8 + 0.12 * n2.y, nearT);
      // 逐垄雨痕：沿坡向的长条（筒瓦和板瓦都有），起止随垄变化
      float sk2 = cgN4(vec3(col * 2.37 + 0.5, vy * 0.18, 11.0 + uTP.w)).y;
      float rain2 = smoothstep(0.52, 0.8, sk2) * (0.5 + 0.5 * colH);
      c *= 1.0 - 0.38 * rain2 * nearT * (cnTileGlazed > 0.5 ? 0.5 : 1.0);
      if (part < 0.5) {
        float ch = abs(fu) * 2.0;                       // 0 沟心 → 1 贴筒瓦
        // 瓦垄积尘：贴筒瓦的夹角
        float corner = smoothstep(0.55, 0.92, ch);
        float dustK = corner * (0.45 + 0.55 * smoothstep(0.3, 0.7, n1.x)) * (0.7 + 0.3 * n2.y);
        c = mix(c, vec3(0.175, 0.16, 0.135) * (0.85 + 0.3 * n2.x), dustK * 0.55 * nearT);
        // 雨痕：沟心沿坡向的深色水渍（逐垄起止不同）
        float sk = cgN4(vec3(col * 3.71 + fu * 2.0, vy * 0.22, 3.0 + uTP.w)).x;
        float rain = smoothstep(0.5, 0.78, sk) * (1.0 - smoothstep(0.25, 0.6, ch)) * (0.6 + 0.4 * colH);
        c *= 1.0 - 0.32 * rain * nearT * (cnTileGlazed > 0.5 ? 0.6 : 1.0);
        // 落叶 / 碎屑：沟里的深褐小点
        vec2 cell = vec2(col * 3.0 + floor(fu * 3.0 + 1.5), floor(vy * 6.0));
        float dh = cgHash12(cell + 3.3);
        vec2 cf = vec2(fract(fu * 3.0 + 1.5), fract(vy * 6.0)) - 0.5;
        float deb = step(0.93, dh) * smoothstep(0.32, 0.18, length(cf * vec2(1.0, 1.6))) * (1.0 - smoothstep(0.4, 0.8, ch));
        c = mix(c, vec3(0.07, 0.045, 0.025), deb * 0.75 * nearT);
        cnCloseMoss = corner * 0.6 + 0.25;
        cnCloseDust = dustK;
      } else {
        // 筒瓦：背上的地衣小圆斑（灰白 / 灰绿），两侧的钙质白痕
        vec3 vo = cgVoronoi2(vec2(cgP.x + cgP.z * 0.7, cgP.y * 1.3 + cgP.z) * 14.0 + uTP.w);
        float spot = smoothstep(0.45, 0.2, vo.x) * step(0.72, vo.z);
        vec3 lich = mix(vec3(0.24, 0.245, 0.215), vec3(0.11, 0.13, 0.08), step(0.5, n2.z));
        c = mix(c, lich, spot * 0.8 * gw * nearT);
        float side = 1.0 - smoothstep(0.2, 0.6, abs(dot(cgN, vec3(0.0, 1.0, 0.0))));
        float lime = side * smoothstep(0.55, 0.8, cgN4(vec3(col * 5.1, vy * 0.6, 9.0)).y);
        c = mix(c, vec3(0.2, 0.2, 0.19), lime * 0.35 * nearT * gw);
        cnCloseMoss = 0.75;
      }
      // 苔斑：成片的深绿黑苔（檐口 3 m 内更多；布瓦为主）
      float eave = 1.0 - smoothstep(0.5, 4.0, vy);
      float mm = smoothstep(0.6, 0.78, n3.x * 0.7 + n1.y * 0.3 + 0.12 * eave) * cnCloseMoss;
      mm *= smoothstep(0.25, 0.6, n2.w + 0.2);
      // 顺垄成条：苔沿板瓦沟、筒瓦脚长成断续的长条
      mm *= 0.45 + 0.55 * smoothstep(0.35, 0.7, cgN4(vec3(col * 4.3 + fu * 1.5, vy * 0.9, 17.0 + uTP.w)).z);
      vec3 moss = mix(vec3(0.022, 0.034, 0.016), vec3(0.045, 0.06, 0.024), n2.x);
      c = mix(c, moss, clamp(mm * 1.4, 0.0, 0.85) * gw * nearT);
      cnCloseMoss = mm * gw * nearT;
    } else cnCloseMoss = 0.0;
  }
`;

const CLOSE_ROUGH = /* glsl */ `
  if (cnTileGlazed < 0.5) roughnessFactor = max(roughnessFactor, 0.9);
  roughnessFactor = mix(roughnessFactor, 0.95, clamp(cnCloseMoss * 1.5 + cnCloseDust * 0.5, 0.0, 1.0));
`;
// 苔藓垫子的细碎起伏（像素足迹淡出）
const CLOSE_NORMAL = /* glsl */ `
  if (cnCloseMoss > 0.01) {
    vec4 mz = cgN4(cgP * 60.0), mz2 = cgN4(cgP * 60.0 + vec3(0.37, 0.11, 0.53));
    vec3 nb = (vec3(mz.x, mz2.y, mz.z) - 0.5) * 0.5 * clamp(cnCloseMoss * 1.5, 0.0, 1.0) * (1.0 - smoothstep(0.004, 0.012, length(fwidth(cgP))));
    cgBump += nb - cgN * dot(nb, cgN);
  }
`;
function glaze(k) { return GLAZE[k] || GLAZE.grey; }

/**
 * @param {object} o
 * @param {string} [o.field='grey'] 场心釉色 yellow|green|blue|purple|black|grey
 * @param {string} [o.edge]          剪边釉色（默认同 field）
 * @param {number} [o.tileLen=0.33]  瓦长（米），决定接缝间距
 * @param {number} [o.seed]
 */
export function tileMaterial(o = {}) {
  const field = o.field || 'grey', edge = o.edge || field;
  const L = o.tileLen ?? 0.33;
  const close = !!o.close;   // 第 8 轮：近景精模（苔斑、雨痕、瓦垄积尘）
  const key = `tile:${field}:${edge}:${L}:${o.seed ?? 0}` + (close ? ':c' : '');
  return cached(key, () => {
    const F = glaze(field), E = glaze(edge);
    const anyGlazed = F.glazed || E.glazed;
    const m = proceduralMaterial({
      name: `tile-${field}${edge !== field ? '-' + edge : ''}` + (close ? '-close' : ''),
      type: anyGlazed || close ? 'physical' : 'standard',
      params: anyGlazed
        ? { color: 0xffffff, roughness: 0.25, metalness: 0, clearcoat: (F.glazed ? F : E).cc ?? 0.38, clearcoatRoughness: 0.24, specularIntensity: 0.75 }
        // 第 8 轮近景布瓦：旧瓦面吸水、多孔，掠射角下不该泛出天光（人眼高度仰看屋面几乎都是掠射）
        : close ? { color: 0xffffff, roughness: 0.92, metalness: 0, specularIntensity: 0.45 }
        : { color: 0xffffff, roughness: 0.82, metalness: 0 },
      uniforms: {
        uField: { value: new THREE.Vector3(...F.c) },
        uEdge: { value: new THREE.Vector3(...E.c) },
        uTP: { value: new THREE.Vector4(L, F.glazed, E.glazed, o.seed ?? 0) },
        uRough: { value: new THREE.Vector2(F.rough, E.rough) },
        uNoise3D: { value: noiseTexture() },
      },
      vertexHead: VHEAD, vertexPre: VPRE,
      head: HEAD,
      color: close ? COLOR.replace('diffuseColor.rgb *= c;', CLOSE_COLOR + '\n  diffuseColor.rgb *= c;') : COLOR,
      roughness: close ? ROUGH + CLOSE_ROUGH : ROUGH, normal: close ? NORMAL + CLOSE_NORMAL : NORMAL, ao: AO,
    });
    return m;
  });
}

/** 屋面配色名 → { field, edge }。'yellow_green_edge' = 黄琉璃剪边绿心；'green_yellow_edge' 反之 */
export function tileSpec(name = 'grey') {
  if (typeof name === 'object') return { field: name.field || 'grey', edge: name.edge || name.field || 'grey' };
  const m = /^(\w+?)_(\w+?)_edge$/.exec(name);
  if (m) return { field: m[2], edge: m[1] };
  return { field: name, edge: name };
}
