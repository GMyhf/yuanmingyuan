import { OUTLINE } from '../world/boundary.js';
// 地面材质：一个世界空间程序化着色器覆盖全部地形。
//  园内：自然草地（大中小三级杂色、团块深浅、裸土斑、野花点）、湖滨土路、湿岸泥带、水下淤泥与水草、
//        青石驳岸（陡面画条石砌筑，岸顶压一道青石压面）、建筑台地（夯土/修剪草地，铺装由各景区自己做）。
//  园外：初夏的麦田棋盘（黄熟与青绿相间）、田埂、村落树团、土路。
//  远山：林地/灌丛/裸岩/黄土按坡度、高度、曲率混合；宏观法线扰动补足远处网格缺失的冲沟细节。
// 反照率为线性值（植被 0.04–0.15）。掩膜纹理见 masks.js（R 水体 SDF，G 驳岸，B 土路距离，A 台地）。
import * as THREE from 'three';
import { proceduralMaterial } from '../core/materials.js';
import * as L from '../world/layout.js';

// landscape r6b：万寿山、玉泉山的林地范围（椭圆：中心、半轴），着色器里铺成片的松柏林
const f2 = (v) => Number(v).toFixed(1);
const WS = L.FAR.wanshoushan, YQ = L.FAR.yuquanshan;
const LM_HILLS = `vec4(${f2(WS.center[0])}, ${f2(WS.center[1])}, ${f2(WS.radius[0] * 1.08)}, ${f2(WS.radius[1] * 1.5)}), vec4(${f2(YQ.center[0])}, ${f2(YQ.center[1])}, ${f2(YQ.radius[0] * 1.25)}, ${f2(YQ.radius[1] * 1.1)})`;

const HEAD = /* glsl */`
uniform sampler2D uTerMask;
uniform vec4 uTerBox;     // x0, z0, x1, z1
float tRough;
vec3 tBump;

// 园区外轮廓（与 heightfield.gardenSD 一致）
float tGardenSD(vec2 p) {
  const vec2 ring[${OUTLINE.length}] = vec2[](${OUTLINE.map(([x,z])=>`vec2(${f2(x)},${f2(z)})`).join(',')});
  float d2 = 1e20;
  bool inside = false;
  for(int i=0; i<${OUTLINE.length}; i++) {
    vec2 a=ring[i], b=ring[(i+1)%${OUTLINE.length}], edge=b-a, q=p-a;
    vec2 v=q-edge*clamp(dot(q,edge)/dot(edge,edge),0.0,1.0);
    d2=min(d2,dot(v,v));
    // 跨越扫描线时才计算交点，包括正觉寺西南斜段。
    if ((a.y>p.y)!=(b.y>p.y)) {
      if (p.x<a.x+edge.x*q.y/edge.y) inside=!inside;
    }
  }
  return (inside ? -1.0 : 1.0)*sqrt(d2);
}

// 值噪声 fbm 的梯度（数值差分），用于法线扰动
vec2 tGrad(vec2 p, int oct){
  float e = 0.05;
  float c = cgVfbm2(p, oct);
  return vec2(cgVfbm2(p + vec2(e, 0.0), oct) - c, cgVfbm2(p + vec2(0.0, e), oct) - c) / e;
}

// 条石砌筑：行高 hRow，每块长随机；返回 (灰缝 0..1, 块 id)
vec2 tAshlar(vec2 uv, float hRow){
  float row = floor(uv.y / hRow);
  float fy = fract(uv.y / hRow);
  float len = 0.9 + 0.6 * cgHash11(row * 7.13);
  float u = uv.x / len + cgHash11(row * 3.71) * 3.0;
  float col = floor(u);
  float fx = fract(u);
  float id = cgHash12(vec2(col, row));
  float jx = 0.035 / len, jy = 0.05;
  float m = 1.0 - smoothstep(0.0, jx, fx) * smoothstep(0.0, jx, 1.0 - fx) * smoothstep(0.0, jy, fy) * smoothstep(0.0, jy, 1.0 - fy);
  return vec2(m, id);
}
`;

const COLOR = /* glsl */`
vec2 xz = cgP.xz;
float dist = length(cameraPosition - cgP);
// 细节随距离淡出（避免远处闪烁）
float fNear = 1.0 - smoothstep(60.0, 260.0, dist);
float fMid = 1.0 - smoothstep(400.0, 2200.0, dist);
float slope = 1.0 - cgN.y;

// ---- 掩膜
vec2 muv = (xz - uTerBox.xy) / (uTerBox.zw - uTerBox.xy);
bool inBox = muv.x > 0.0 && muv.x < 1.0 && muv.y > 0.0 && muv.y < 1.0;
vec4 tm = inBox ? texture2D(uTerMask, muv) : vec4(1.0, 0.0, 1.0, 0.0);
float sdf = tm.r * 64.0 - 16.0;
float revet = tm.g;
float trailD = tm.b * 8.0;
float pad = tm.a;
float gsd = tGardenSD(xz);

// ---- 草地（园内）：大中小多级杂色，近处有草丛团簇与细碎叶片明暗
float nL = cgVfbm2(xz * 0.0065, 4);                 // 150 m 级：干湿片区
float nM = cgVfbm2(xz * 0.045 + 7.3, 4);            // 20 m 级：团块
float nS = cgVfbm2(xz * 0.42 + 1.7, 3);             // 2 m 级：草丛
vec3 lush = vec3(0.046, 0.084, 0.026);
vec3 fresh = vec3(0.062, 0.098, 0.030);
vec3 dry = vec3(0.092, 0.094, 0.042);
vec3 dark = vec3(0.030, 0.052, 0.020);
vec3 grass = mix(lush, fresh, smoothstep(0.3, 0.7, cgVfbm2(xz * 0.015 + 2.0, 3)));
// r5：园内土山（林下）少干黄草片、偏深的橄榄绿（镜头 5 背山林间地面在 high 下发沙黄）
float hillFloor = smoothstep(2.5, 7.0, cgP.y) * (1.0 - smoothstep(40.0, 120.0, cgP.y));
grass = mix(grass, dry, smoothstep(0.45, 0.78, nL) * 0.55 * (1.0 - 0.75 * hillFloor));
grass = mix(grass, grass * vec3(0.82, 0.9, 0.78), hillFloor * 0.7);
// r6（director r6 §8 镜头 1/3/5：土山读成"种了松树的高尔夫草坪"）：林下整体压暗，并按 15–40 m 斑块铺深橄榄褐的
// 松针落叶层与林荫地被，坡面有明暗斑驳；山脚（hillFloor 渐入段）保持草坡
float litter = smoothstep(0.44, 0.6, cgVfbm2(xz * 0.045 + 13.1, 3) + 0.15 * (nS - 0.5)) * hillFloor;
grass *= 1.0 - 0.15 * hillFloor;
grass = mix(grass, vec3(0.021, 0.025, 0.014) * (0.85 + 0.3 * nS), litter * 0.8);
// r6b（director r6 §8.1 镜头 3 第 2 条：楼后土山像"种了松树的草坪圆丘"）：土山坡面的灌丛层（荆条、酸枣、黄栌一类）——
// 2–5 m 的深色团块连成片，坡陡处与山腰更密，几处林窗露出草坡；山脚（hillFloor 渐入段）仍是草
float shrubZ = hillFloor * smoothstep(0.22, 0.46, cgVfbm2(xz * 0.018 + 21.0, 3) + 0.3 * smoothstep(0.06, 0.25, slope));
vec3 sv = cgVoronoi2(xz * 0.3 + 0.9 * vec2(cgVnoise2(xz * 0.21), cgVnoise2(xz * 0.21 + 5.0)));
float shrubC = 1.0 - smoothstep(0.2, 0.6, sv.x);
vec3 shrubCol = mix(vec3(0.024, 0.037, 0.016), vec3(0.040, 0.052, 0.021), sv.z) * (0.7 + 0.55 * shrubC);
shrubCol = mix(shrubCol, vec3(0.055, 0.050, 0.024), step(0.9, sv.z) * 0.6);   // 少数偏黄褐的灌丛（黄栌、枯枝）
// 团心是灌丛、丛间露草：明暗反差要够（镜头的自动曲线按分位拉伸，整体压暗只会被拉回来，读得出的是局部反差）
// 灌丛冠内的自阴影平面贴图做不出来，折进反照率：团心有效反照率约为叶片的一半（与树冠在画面里的明度相当）
grass = mix(grass * 1.12, shrubCol * 0.5, shrubZ * mix(0.08, 1.0, smoothstep(0.05, 0.55, shrubC)));
grass *= 1.0 - 0.35 * shrubZ * smoothstep(0.35, 0.05, abs(shrubC - 0.2));   // 丛缘的荫蔽线
grass = mix(grass, dark, smoothstep(0.55, 0.78, nM) * 0.5);
grass *= mix(1.0, 0.8 + 0.4 * nS, mix(0.4, 1.0, fMid));
// 草丛团簇（0.3–1 m）：扭曲的胞元，明暗幅度小、随机，避免规则斑点
vec2 wq = xz * 1.8 + 0.6 * vec2(cgVnoise2(xz * 0.7), cgVnoise2(xz * 0.7 + 9.1));
vec3 tv = cgVoronoi2(wq);
float tuft = smoothstep(0.6, 0.0, tv.x) * (0.5 + tv.z);
grass *= mix(1.0, 0.9 + 0.16 * tuft + 0.1 * (cgVnoise2(xz * 5.0) - 0.5), fNear);
// 细碎叶片：多尺度高频噪声，只在近处
float fClose = 1.0 - smoothstep(6.0, 40.0, dist);
float blade = 0.6 * cgVnoise2(xz * vec2(31.0, 23.0)) + 0.4 * cgVnoise2(xz * vec2(13.0, 17.0) + 3.0);
grass *= mix(1.0, 0.8 + 0.4 * blade, fClose * 0.7);
grass = mix(grass, grass * vec3(1.18, 1.1, 0.78), smoothstep(0.72, 0.85, blade) * fClose * 0.45);   // 枯叶尖
// 杂草/矮灌丛斑（1–3 m 的深绿团）
vec3 wv = cgVoronoi2(xz * 0.35 + 3.3 + 0.8 * vec2(cgVnoise2(xz * 0.4), cgVnoise2(xz * 0.4 + 4.0)));
float weed = (1.0 - smoothstep(0.1, 0.3, wv.x + 0.35 * (cgVfbm2(xz * 1.1, 3) - 0.5))) * step(0.86, wv.z) * (1.0 - pad);
grass = mix(grass, vec3(0.028, 0.05, 0.02) * (0.8 + 0.4 * nS), weed * 0.6);
// 裸土斑：坡上与磨损处，边缘被草打碎
vec3 loess = vec3(0.16, 0.128, 0.09);
vec3 soil = mix(loess, vec3(0.10, 0.08, 0.058), 0.3 + 0.5 * cgVfbm2(xz * 0.3, 3));
float edgeN = cgVfbm2(xz * 0.9, 3);
float bare = smoothstep(0.80, 0.90, cgVfbm2(xz * 0.035 + 3.1, 4) + 0.18 * (edgeN - 0.5)) * 0.6;
bare = max(bare, smoothstep(0.18, 0.36, slope) * smoothstep(0.5, 0.72, nM + 0.3 * (edgeN - 0.5)) * 0.8);
bare *= mix(0.6, 1.0, smoothstep(0.35, 0.65, edgeN));
bare *= 1.0 - 0.55 * hillFloor;   // r5：林下土山少裸黄土
bare *= 1.0 - 0.85 * shrubZ * shrubC;   // r6b：灌丛盖住的地方不露黄土（丛间仍可见）
// 野花：近处成簇的小点（白、黄、紫）
vec3 fl = cgVoronoi2(xz * 9.0);
float flowerZone = smoothstep(0.55, 0.7, cgVfbm2(xz * 0.08 + 11.0, 3)) * (1.0 - pad);
float flower = (1.0 - smoothstep(0.08, 0.16, fl.x)) * step(0.7, fl.z) * flowerZone * (1.0 - smoothstep(15.0, 70.0, dist));
vec3 flowerCol = fl.z > 0.93 ? vec3(0.50, 0.48, 0.40) : (fl.z > 0.83 ? vec3(0.42, 0.33, 0.05) : vec3(0.20, 0.11, 0.28));
vec3 col = mix(grass, soil, bare);
col = mix(col, flowerCol, flower * (1.0 - bare) * 0.85);
// 台地：修剪过的草地（更匀、更绿），基址边缘略显夯土
col = mix(col, mix(lush * 1.1, grass, 0.35), pad * 0.6);
float rough = mix(0.92, 1.0, shrubZ);   // r6b：灌丛层不要掠射的天光反射

// ---- 湖滨土路
if (trailD < 7.5) {
  float w = 1.05 + 0.35 * cgVnoise2(xz * 0.15);
  float tr = 1.0 - smoothstep(w - 0.35, w + 0.45 + 0.4 * nS, trailD);
  vec3 dirt = mix(vec3(0.20, 0.155, 0.105), vec3(0.15, 0.115, 0.08), cgVfbm2(xz * 1.3, 3));
  // 碎石点
  dirt = mix(dirt, vec3(0.26, 0.24, 0.21), step(0.82, cgVnoise2(xz * 9.0)) * 0.6 * fNear);
  // 路肩：草被踩稀
  col = mix(col, mix(col, dirt, 0.45), (1.0 - smoothstep(w, w + 1.4, trailD)) * 0.6);
  col = mix(col, dirt, tr);
  rough = mix(rough, 0.95, tr);
}

// ---- 岸带：湿泥、潮湿草根、水下淤泥
float y = cgP.y;
if (sdf < 4.0 && inBox) {
  vec3 mud = mix(vec3(0.062, 0.052, 0.038), vec3(0.09, 0.075, 0.052), cgVfbm2(xz * 0.8, 3));
  float wet = 1.0 - smoothstep(0.06, 0.32 + 0.3 * nS, y);
  col = mix(col, col * 0.75, (1.0 - smoothstep(0.3, 2.5, sdf)) * 0.5);   // 近岸草更深
  col = mix(col, mud, wet * (1.0 - revet * 0.7));
  rough = mix(rough, 0.5, wet * 0.85);
  // 水下：淤泥 + 水草团块
  float under = smoothstep(0.0, -0.4, y);
  vec3 silt = mix(vec3(0.085, 0.08, 0.055), vec3(0.04, 0.055, 0.03), smoothstep(0.45, 0.7, cgVfbm2(xz * 0.12, 3)));
  col = mix(col, silt, under);
  rough = mix(rough, 0.55, under);
}

// ---- 青石驳岸：陡面画条石，岸顶一道压面石
if (revet > 0.02 && sdf > -3.0 && sdf < 3.5) {
  float face = smoothstep(0.25, 0.5, slope) * revet;
  vec2 uvx = vec2(abs(cgN.x) > abs(cgN.z) ? cgP.z : cgP.x, cgP.y + 0.05);
  vec2 ash = tAshlar(uvx, 0.34);
  vec3 stone = vec3(0.105, 0.112, 0.115) * (0.75 + 0.45 * ash.y) * (0.85 + 0.3 * cgVfbm2(cgP.xz * 2.0 + cgP.y, 3));
  // 雨渍：自上而下的竖向暗纹
  stone *= 1.0 - 0.25 * smoothstep(0.55, 0.8, cgVnoise2(vec2(uvx.x * 3.0, cgP.y * 0.4)));
  stone = mix(stone, vec3(0.05, 0.05, 0.045), ash.x * 0.8);
  // 水位线附近的青苔与水渍
  stone = mix(stone, vec3(0.05, 0.065, 0.035), (1.0 - smoothstep(0.0, 0.35, y)) * 0.6);
  col = mix(col, stone, face);
  rough = mix(rough, 0.7, face);
  // 岸顶压面石：岸线内 0.6–1.5 m 一条青石
  float cap = revet * (1.0 - smoothstep(0.08, 0.2, slope)) * smoothstep(0.6, 0.75, sdf) * (1.0 - smoothstep(1.05, 1.2, sdf));
  vec2 cs = tAshlar(vec2(cgP.x + cgP.z, sdf * 3.0), 1.0);
  vec3 capCol = vec3(0.12, 0.125, 0.125) * (0.8 + 0.35 * cs.y) * (0.85 + 0.3 * cgVfbm2(xz * 0.7, 3));
  col = mix(col, mix(capCol, vec3(0.06), cs.x * 0.5), cap);
  rough = mix(rough, 0.6, cap);
}

// ---- 园外：麦田棋盘、田埂、村落
// r3：田块从不规则的林缘处开始（与 heightfield.gardenEdge 的外溢宽度同量级），园界外不再有一条光秃草带
float gEdge = gsd - max(0.0, 15.0 + 110.0 * (cgVfbm2(xz * 0.0038 + 1.3, 3) - 0.5) + 30.0 * (cgVfbm2(xz * 0.018, 2) - 0.5));
gEdge -= (60.0 + 140.0 * cgVfbm2(xz * 0.0055 + 7.0, 2)) * smoothstep(-600.0, -760.0, xz.y); // 园北林带加宽
gEdge -= 110.0 * (1.0 - smoothstep(0.8, 1.5, length(vec2((xz.x - 960.0) / 380.0, (xz.y + 790.0) / 160.0)))); // 方壶背后的园外林地
float outside = smoothstep(0.0, 45.0, gEdge);
if (outside > 0.0) {
  // 田块：大区方向随区块旋转，条田 40×110 m
  vec2 reg = floor(xz / 900.0);
  float ang = (cgHash12(reg) - 0.5) * 0.5;
  mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec2 q = R * xz;
  vec2 fsz = vec2(42.0, 115.0) * (0.8 + 0.5 * cgHash12(reg + 3.1));
  vec2 fid = floor(q / fsz);
  vec2 ff = fract(q / fsz);
  float h1 = cgHash12(fid + reg * 17.0);
  // r5：田块远看灰黄（镜头 11）——初夏麦田以青绿为主：黄熟麦收成暖金色、压暗，休耕地压暗偏褐，黄熟块减少
  vec3 wheatRipe = vec3(0.15, 0.128, 0.045);
  vec3 wheatGreen = vec3(0.066, 0.094, 0.030);
  vec3 veg = vec3(0.048, 0.080, 0.028);
  vec3 fallow = vec3(0.10, 0.084, 0.055);
  float h2 = cgHash11(h1 * 91.0);
  vec3 crop = h1 < 0.2 ? mix(wheatRipe, wheatGreen, h2 * 0.6) : (h1 < 0.72 ? mix(wheatGreen, wheatRipe, h2 * 0.3) : (h1 < 0.92 ? veg : fallow));
  // 大片区的整体色调（同一村的地块相近），压低棋盘感
  vec3 regTone = mix(wheatGreen, wheatRipe, 0.12 + 0.3 * cgVfbm2(xz * 0.0012, 3));
  crop = mix(crop, regTone, 0.35);
  crop *= 0.88 + 0.24 * cgVfbm2(xz * 0.05 + h1 * 10.0, 3);
  // 垄沟条纹（近处）
  crop *= 1.0 - 0.12 * fMid * step(0.5, fract(q.x / 1.6));
  // 田埂
  vec2 eb = min(ff, 1.0 - ff) * fsz;
  float bund = 1.0 - smoothstep(0.6, 1.6, min(eb.x, eb.y));
  crop = mix(crop, vec3(0.09, 0.10, 0.05), bund * 0.8);
  // 村落：成团的树与灰瓦屋顶
  vec3 vv = cgVoronoi2(xz / 520.0);
  float village = (1.0 - smoothstep(0.12, 0.2, vv.x + 0.06 * cgVfbm2(xz * 0.02, 3))) * step(0.35, vv.z);
  // 零散树丛
  vec3 gv = cgVoronoi2(xz / 110.0 + 0.35 * vec2(cgVfbm2(xz * 0.01, 3), cgVfbm2(xz * 0.01 + 5.0, 3)));
  float grove = 1.0 - smoothstep(0.0, 0.05, gv.x - 0.16 + 0.22 * (cgVfbm2(xz * 0.045, 4) - 0.5));
  // r6：零散树丛减少约 2/3（镜头 11 的平原读成均布的"迷彩"斑点），林木改由下面的路旁/渠旁树带承担
  village = max(village, grove * step(0.86, gv.z) * 0.75);
  float treesN = cgVfbm2(xz * 0.06, 4);
  // 树冠：约 7 m 的胞元，冠心暗、冠隙露出地面；边缘被树冠打碎
  vec3 cr = cgVoronoi2(xz / 7.0);
  float crown = 1.0 - smoothstep(0.35, 0.65, cr.x);
  vec3 vcol = mix(vec3(0.034, 0.052, 0.024), vec3(0.05, 0.068, 0.032), cr.z) * (0.75 + 0.35 * crown);
  vcol = mix(vcol, vec3(0.028, 0.045, 0.02), smoothstep(0.5, 0.7, treesN) * 0.5);
#ifdef USE_FOG
  vcol *= 1.0 + uFolFar.x * smoothstep(uFolFar.y, uFolFar.z, dist);
#endif
  float vm = village * mix(crown, 1.0, smoothstep(0.4, 0.9, village)) * mix(1.0, 0.6 + 0.4 * crown, 1.0 - fMid);
  crop = mix(crop, mix(vec3(0.09, 0.085, 0.07), vcol, 0.4 + 0.6 * crown), vm);
  // r6（director r6 §8 镜头 11：园外平原没有道路、田埂、河渠）：大尺度斜网格上的土路与灌渠（随机取舍、缓慢弯曲），
  // 两侧成行的树带——平原读成"田块 + 路渠林网 + 村落"。线宽按像素足迹放宽，远处不闪
  {
    float pw = max(length(dFdx(xz)), length(dFdy(xz)));
    vec2 rq = mat2(0.94, -0.34, 0.34, 0.94) * xz;
    rq += 45.0 * vec2(cgVfbm2(xz * 0.0013, 2), cgVfbm2(xz * 0.0013 + 7.0, 2));
    vec2 cellR = vec2(820.0, 1240.0);
    vec2 kq = floor(rq / cellR + 0.5);
    vec2 dq = abs(rq - kq * cellR);                         // 到最近的纵线 / 横线的距离（米）
    float isRoad = step(0.35, cgHash12(vec2(kq.x, 3.1)));
    float isCanal = step(0.45, cgHash12(vec2(kq.y, 9.7)));
    float road = isRoad * (1.0 - smoothstep(2.2, 2.2 + 1.5 * pw + 0.8, dq.x));
    float canal = isCanal * (1.0 - smoothstep(2.6, 2.6 + 1.5 * pw + 0.8, dq.y));
    float beltR = isRoad * (1.0 - smoothstep(3.0, 3.0 + 1.5 * pw + 1.0, abs(dq.x - 7.5)));
    float beltC = isCanal * (1.0 - smoothstep(3.5, 3.5 + 1.5 * pw + 1.0, abs(dq.y - 7.0)));
    // 树带断续（村口、路口、缺株）
    float gapN = cgVnoise2(rq * 0.018 + 4.0);
    float belt = max(beltR, beltC) * smoothstep(0.25, 0.4, gapN);
    crop = mix(crop, vec3(0.115, 0.098, 0.072) * (0.9 + 0.2 * cgVnoise2(xz * 0.3)), road * 0.9);
    crop = mix(crop, vec3(0.022, 0.032, 0.03), canal * 0.85);
    crop = mix(crop, vcol * mix(0.85, 1.0, crown), belt * mix(0.75 + 0.25 * crown, 0.9, 1.0 - fMid));
  }
  // r4：园外林地——大片连贯的杂木林（离园越远越多），北望镜头 2、3 里 1–5 km 的平原读成"林地 + 田块 + 村落"
  // 而不是满地散树；scatter.js 的 farWood() 用同一公式在林地里种树（3.6 km 以内），更远处只靠这里的树冠纹理
  float wdN = cgVfbm2(xz * 0.0021 + vec2(13.1, 4.7), 3) - mix(0.6, 0.5, smoothstep(600.0, 2600.0, gsd));
  float wood = smoothstep(-0.012, 0.03, wdN + 0.05 * (cgVfbm2(xz * 0.03, 2) - 0.5));
  // 园外低丘（layout.FAR.lowhills 等）：坡上不开田，草坡灌丛 + 成片林地（高出平原 6–22 m 起渐入）
  float hillM = smoothstep(6.0, 22.0, y - 3.0 - 18.0 * smoothstep(2000.0, 14000.0, gsd));
  if (hillM > 0.0) {
    vec3 scrubH = mix(vec3(0.075, 0.08, 0.045), vec3(0.055, 0.068, 0.034), cgVfbm2(xz * 0.02 + 4.0, 3));
    crop = mix(crop, scrubH, hillM);
    wood = max(wood, hillM * smoothstep(0.3, 0.42, cgVfbm2(xz * 0.0045 + 3.3, 3)));
    // landscape r6b：万寿山（前后山满植松柏）、玉泉山（林间露出岩坡）——成片深色林，山形从平原里分出来
    vec4 lmH[2] = vec4[2](${LM_HILLS});
    for (int k = 0; k < 2; k++) {
      float q = length((xz - lmH[k].xy) / lmH[k].zw);
      float lmW = (1.0 - smoothstep(0.75, 1.0, q)) * smoothstep(0.12, 0.3, cgVfbm2(xz * 0.012 + float(k) * 7.0, 3) + 0.25 * float(1 - k));
      wood = max(wood, hillM * lmW);
    }
  }
  if (wood > 0.0) {
    vec3 wc = cgVoronoi2(xz / 6.0 + 2.7);
    float wcr = 1.0 - smoothstep(0.3, 0.75, wc.x);
    // 修补：林地树冠底色提亮约 25%（原值在镜头 11 读成黑色团块），并与立体树一样按距离补偿（ATMO.uFolFar）
    vec3 wcol = mix(vec3(0.036, 0.055, 0.026), vec3(0.057, 0.076, 0.035), wc.z) * (0.66 + 0.42 * wcr);
    wcol = mix(wcol, vec3(0.031, 0.049, 0.024), smoothstep(0.55, 0.75, treesN) * 0.5);
#ifdef USE_FOG
    wcol *= 1.0 + uFolFar.x * smoothstep(uFolFar.y, uFolFar.z, dist);
#endif
    crop = mix(crop, wcol, wood * mix(1.0, 0.9 + 0.1 * wcr, fMid));
  }
  // 树行：沿田块长边的防护林带
  float treeLine = (1.0 - smoothstep(1.5, 4.5, eb.x)) * step(0.7, cgHash12(fid.yx + 5.0));
  crop = mix(crop, vec3(0.03, 0.048, 0.022), treeLine * 0.85);
  col = mix(col, crop, outside);
  rough = mix(rough, 0.95, outside);
}

// ---- 远山：林地 / 灌丛 / 裸岩 / 黄土
float mtn = smoothstep(25.0, 90.0, y) * smoothstep(400.0, 1200.0, gsd);
if (mtn > 0.0) {
  float n1 = cgVfbm2(xz * 0.004, 5);
  float n2 = cgVfbm2(xz * 0.03 + 9.0, 4);
  vec3 forest = mix(vec3(0.028, 0.042, 0.022), vec3(0.045, 0.058, 0.03), n2);
  vec3 scrub = mix(vec3(0.085, 0.082, 0.05), vec3(0.06, 0.07, 0.038), n2);
  vec3 rock = mix(vec3(0.20, 0.19, 0.17), vec3(0.15, 0.145, 0.135), cgVfbm2(xz * 0.02, 3));
  vec3 m = mix(forest, scrub, smoothstep(0.35, 0.65, n1 + 0.25 * smoothstep(300.0, 1000.0, y)));
  m = mix(m, loess * 0.9, smoothstep(0.55, 0.75, n2) * (1.0 - smoothstep(150.0, 400.0, y)) * 0.6);
  float rk = smoothstep(0.32, 0.55, slope + 0.25 * (n2 - 0.5)) * 0.85;
  m = mix(m, rock, rk);
  col = mix(col, m, mtn);
  rough = mix(rough, 0.9, mtn);
}

diffuseColor.rgb = col;
tRough = rough;

// ---- 法线扰动：近处草丛，远山宏观冲沟
vec2 g = vec2(0.0);
g += tGrad(xz * 0.5, 2) * 0.05 * fNear;
g += tGrad(xz * 3.0, 2) * 0.03 * (1.0 - smoothstep(10.0, 60.0, dist));
g += tGrad(xz * 0.06, 3) * 0.05 * fMid * (1.0 - outside);
// r6b：坡面灌丛一团团鼓起（2–5 m 的圆丘，向阳面亮、背阴面暗），远看是灌木覆盖的山坡而不是草皮；600 m 外淡出
{
  float shrubFade = shrubZ * (1.0 - smoothstep(250.0, 650.0, dist));
  if (shrubFade > 0.01) {
    float e = 0.12;
    vec2 wp = xz * 0.3 + 0.9 * vec2(cgVnoise2(xz * 0.21), cgVnoise2(xz * 0.21 + 5.0));
    float h0 = 1.0 - smoothstep(0.1, 0.75, sv.x);
    float hx = 1.0 - smoothstep(0.1, 0.75, cgVoronoi2(wp + vec2(e, 0.0)).x);
    float hz = 1.0 - smoothstep(0.1, 0.75, cgVoronoi2(wp + vec2(0.0, e)).x);
    g += vec2(hx - h0, hz - h0) / (e / 0.3) * 0.55 * shrubFade;
  }
}
g += tGrad(xz * 0.0025, 4) * 0.6 * mtn;
g += tGrad(xz * 0.012, 3) * 0.25 * mtn;
tBump = vec3(-g.x, 0.0, -g.y);
`;

export function terrainMaterial(maskTex, box) {
  const mat = proceduralMaterial({
    name: 'terrainGround',
    params: { color: 0xffffff, roughness: 0.92, metalness: 0 },
    uniforms: {
      uTerMask: { value: maskTex },
      uTerBox: { value: new THREE.Vector4(box[0], box[1], box[2], box[3]) },
    },
    head: HEAD,
    color: COLOR,
    roughness: 'roughnessFactor = tRough;',
    normal: 'cgBump = tBump;',
  });
  return mat;
}

/** 掩膜纹理（RGBA8，线性过滤 + mipmap） */
export function maskTexture(m) {
  const tex = new THREE.DataTexture(m.data, m.width, m.height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}
