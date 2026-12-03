// 九州景区的临时材质（arch-cn 的 glazed/painted/lacquer/brick 材质族就绪前使用）。
// 全部为世界空间/米制 uv 的程序着色，无贴图。几何带属性：aUv（米制 uv）、aMode（子类型）、color（顶点色）。
// 归属：jiuzhou。
import * as THREE from 'three';
import { proceduralMaterial } from '../../core/materials.js';

const VHEAD = /* glsl */`attribute vec2 aUv; attribute float aMode; varying vec2 vJzUv; varying float vJzMode;`;
const VPRE = /* glsl */`vJzUv = aUv; vJzMode = aMode;`;
const FHEAD = /* glsl */`
varying vec2 vJzUv; varying float vJzMode;
// 屏幕导数凹凸（Mikkelsen surface gradient）：h 为高度（米）
vec3 jzBump(vec3 p, vec3 n, float h) {
  vec3 dpdx = dFdx(p), dpdy = dFdy(p);
  float dhdx = dFdx(h), dhdy = dFdy(h);
  vec3 r1 = cross(dpdy, n), r2 = cross(n, dpdx);
  float det = dot(dpdx, r1);
  vec3 g = sign(det) * (dhdx * r1 + dhdy * r2);
  return normalize(abs(det) * n - g);
}
// 抗锯齿：按像素足迹淡出周期为 period 的纹样
float jzFade(vec2 uv, float period) { float fp = length(fwidth(uv)); return 1.0 - smoothstep(0.25, 0.6, fp / period); }
// 抗锯齿的方波线：x 周期 1 内，宽 w 的线
float jzLine(float x, float w) { float f = fwidth(x) + 1e-5; float d = abs(fract(x) - 0.5); return smoothstep(0.5 - w - f, 0.5 - w + f, d); }
`;

const cache = new Map();
function make(key, o) {
  if (cache.has(key)) return cache.get(key);
  const m = proceduralMaterial({
    ...o,
    name: 'jz_' + key,
    vertexHead: VHEAD, vertexPre: VPRE,
    head: FHEAD + (o.head || ''),
    params: { vertexColors: true, ...(o.params || {}) },
  });
  cache.set(key, m);
  return m;
}

/** 屋面瓦：aUv.x 沿檐口（米），aUv.y 沿坡（米）。顶点色给瓦色（灰/黄/绿琉璃）。mode 1 = 琉璃（更亮的高光）。 */
export function tileMat() {
  return make('tile', {
    params: { color: 0xffffff, roughness: 0.62, metalness: 0 },
    color: /* glsl */`
      vec2 uv = vJzUv;
      float fade = jzFade(uv, 0.36);
      // 筒瓦垄：每 0.36 m 一垄，垄间为板瓦沟（略暗）
      float s = fract(uv.x / 0.36);
      float ridge = smoothstep(0.0, 0.25, s) * smoothstep(0.62, 0.35, s);
      float course = fract(uv.y / 0.42);
      float lap = smoothstep(0.85, 1.0, course);
      float macro = cgVfbm2(cgP.xz * 0.15 + cgP.y * 0.05, 3);
      float rowv = cgHash12(vec2(floor(uv.x / 0.36), floor(uv.y / 0.42)));
      vec3 c = diffuseColor.rgb;
      c *= mix(1.0, 0.78 + 0.32 * ridge - 0.12 * lap + 0.08 * (rowv - 0.5), fade);
      c *= 0.88 + 0.24 * macro;
      // 积尘：朝上平缓处略灰白
      c = mix(c, vec3(0.2, 0.19, 0.17), 0.18 * smoothstep(0.6, 0.95, cgN.y) * (1.0 - vJzMode));
      diffuseColor.rgb = c;`,
    roughness: /* glsl */`roughnessFactor = mix(0.78, 0.3, vJzMode) + 0.08 * cgVnoise2(cgP.xz * 0.8);`,
    normal: /* glsl */`
      vec2 uv = vJzUv; float fade = jzFade(uv, 0.36);
      float s = fract(uv.x / 0.36);
      float h = 0.05 * sin(clamp(s / 0.62, 0.0, 1.0) * 3.14159) - 0.012 * smoothstep(0.85, 1.0, fract(uv.y / 0.42));
      vec3 nb = jzBump(cgP, cgN, h * fade);
      cgBump = nb - cgN;`,
  });
}

/** 屋脊、博缝、檐口连檐：深灰（或琉璃色），轻微噪声。 */
export function ridgeMat() {
  return make('ridge', {
    params: { color: 0xffffff, roughness: 0.7 },
    color: /* glsl */`diffuseColor.rgb *= 0.85 + 0.25 * cgVfbm2(cgP.xz * 0.7 + cgP.y, 3);`,
    roughness: /* glsl */`roughnessFactor = mix(0.75, 0.32, vJzMode);`,
  });
}

/** 朱红/绿 油饰木构（柱、门框、栏杆）：顶点色给颜色；轻微木纹与磨损。 */
export function lacquerMat() {
  return make('lacquer', {
    params: { color: 0xffffff, roughness: 0.45 },
    color: /* glsl */`
      float g = cgVnoise2(vec2(vJzUv.x * 3.0, vJzUv.y * 0.6) + cgP.xz * 0.1);
      diffuseColor.rgb *= 0.9 + 0.12 * g;
      diffuseColor.rgb *= 1.0 - 0.18 * smoothstep(0.6, 0.0, cgP.y - 1.0) * step(0.5, 1.0 - cgN.y);`,
    roughness: /* glsl */`roughnessFactor = 0.42 + 0.15 * cgVnoise2(cgP.xz * 2.0 + cgP.y);`,
  });
}

/**
 * 彩画（额枋、檩、垫板）：aUv.x 沿构件（米），aUv.y 截面方向（米）。
 * mode 0 = 旋子彩画（青绿），mode 1 = 苏式（包袱心），mode 2 = 斗拱/垫栱板（青绿相间）。
 */
export function paintMat() {
  return make('paint', {
    params: { color: 0xffffff, roughness: 0.7 },
    head: /* glsl */`uniform float uJzSeg;`,
    uniforms: { uJzSeg: { value: 1 } },
    color: /* glsl */`
      vec2 uv = vJzUv;
      vec3 blue = vec3(0.025, 0.09, 0.20), green = vec3(0.04, 0.17, 0.10), gold = vec3(0.55, 0.40, 0.12);
      vec3 red = vec3(0.30, 0.045, 0.025), white = vec3(0.55, 0.55, 0.52);
      float fade = jzFade(uv, 0.4);
      vec3 c;
      if (vJzMode < 1.5) {
        // 分段：每 3.2 m 一组 —— 箍头(青) | 藻头(绿/旋花) | 枋心(青，长) 交替
        float seg = uv.x / 3.2; float f = fract(seg); float id = floor(seg);
        float alt = mod(id, 2.0);
        c = mix(blue, green, alt);
        float head = step(f, 0.12) + step(0.88, f);
        c = mix(c, mix(green, blue, alt), head);
        // 金线：分段线 + 上下边线
        float edge = smoothstep(0.03, 0.0, min(f, 1.0 - f)) + smoothstep(0.035, 0.0, abs(f - 0.12)) + smoothstep(0.035, 0.0, abs(f - 0.88));
        float hy = fract(uv.y / 0.5);
        edge += smoothstep(0.05, 0.0, min(hy, 1.0 - hy));
        // 旋花：藻头处的圆形图案
        vec2 q = vec2((f - 0.22) * 3.2, hy - 0.5);
        float rose = smoothstep(0.17, 0.14, length(q)) - smoothstep(0.09, 0.06, length(q));
        vec2 q2 = vec2((f - 0.78) * 3.2, hy - 0.5);
        rose += smoothstep(0.17, 0.14, length(q2)) - smoothstep(0.09, 0.06, length(q2));
        c = mix(c, white * 0.8, clamp(rose, 0.0, 1.0) * fade);
        if (vJzMode > 0.5) {
          // 苏式包袱：中部半圆形白底画框
          vec2 b = vec2((f - 0.5) * 3.2 / 1.0, hy - 1.0);
          float bag = smoothstep(0.62, 0.58, length(b * vec2(0.8, 1.0)));
          c = mix(c, vec3(0.45, 0.42, 0.34) + 0.08 * cgVnoise2(uv * 9.0), bag);
          edge += smoothstep(0.04, 0.0, abs(length(b * vec2(0.8, 1.0)) - 0.6));
        }
        c = mix(c, gold, clamp(edge, 0.0, 1.0) * fade * 0.9);
      } else {
        // 斗拱层：每 0.6 m 青绿相间的拱件，红色垫栱板
        float f = fract(uv.x / 0.75);
        float k = mod(floor(uv.x / 0.75), 2.0);
        c = mix(blue, green, k);
        c = mix(c, red, smoothstep(0.3, 0.32, f) * smoothstep(0.7, 0.68, f) * step(0.3, fract(uv.y / 0.6)));
        c = mix(c, gold, smoothstep(0.03, 0.0, abs(f - 0.3)) * fade * 0.6);
      }
      diffuseColor.rgb = c * (0.92 + 0.15 * cgVnoise2(cgP.xz * 0.6 + cgP.y)) * diffuseColor.rgb;`,
  });
}

/**
 * 门窗装修面板：aUv.x ∈ [0, n]（每单位一扇槅扇），aUv.y ∈ [0,1] 高度。
 * mode 0 = 槅扇门（上部棂心，下部裙板），1 = 槛窗（全棂心），2 = 实榻大门（朱红门钉），3 = 支摘窗（横向分两段）。
 * 顶点色 = 边框油饰色。
 */
export function panelMat() {
  return make('panel', {
    params: { color: 0xffffff, roughness: 0.55 },
    color: /* glsl */`
      vec2 uv = vJzUv; float m = vJzMode;
      vec3 frame = diffuseColor.rgb;
      // 窗纸（檐下阴影中偏暗的米灰）与透空（镂空栏杆，透出的暗部）
      vec3 paper = vec3(0.30, 0.28, 0.23);
      vec3 hole = vec3(0.035, 0.035, 0.03);
      float fx = fract(uv.x); float fy = uv.y;
      float fp = max(fwidth(uv.x), fwidth(uv.y) * 0.4);
      float lw = 0.05;
      float border = 1.0 - step(lw, fx) * step(fx, 1.0 - lw) * step(0.03, fy) * step(fy, 0.97);
      vec3 c = frame;
      // 棂条图案：步步锦近似 —— 主格 + 半格错位短棂
      vec2 g = vec2(fx * 6.0, fy * 14.0);
      float b1 = max(1.0 - jzLine(g.x, 0.1), 1.0 - jzLine(g.y, 0.1));
      float b2 = (1.0 - jzLine(g.x * 2.0 + 0.5 * step(0.5, fract(g.y * 0.5)), 0.12)) * step(0.5, fract(g.y));
      float bar = max(b1, b2);
      float latFade = smoothstep(0.03, 0.09, fp * 6.0);
      if (m < 0.5) {
        float inL = step(0.42, fy) * step(fy, 0.95) * (1.0 - border);
        vec3 latc = mix(paper * (0.85 + 0.15 * cgVnoise2(uv * 7.0)), frame * 0.95, mix(bar, 0.42, latFade));
        c = mix(c, latc, inL);
        float pan = step(0.05, fy) * step(fy, 0.36) * (1.0 - border);
        float ring = step(0.37, fy) * step(fy, 0.41) * (1.0 - border);
        float inset = step(0.18, fx) * step(fx, 0.82) * step(0.09, fy) * step(fy, 0.32);
        c = mix(c, frame * 0.72, pan * 0.5 + ring * 0.3);
        c = mix(c, frame * 0.5 + vec3(0.05, 0.035, 0.0), inset * 0.55);
        c = mix(c, vec3(0.5, 0.36, 0.1), smoothstep(0.012, 0.0, abs(fy - 0.385)) * (1.0 - border) * 0.6);
      } else if (m < 1.5) {
        float inL = step(0.06, fy) * step(fy, 0.94) * (1.0 - border);
        vec3 latc = mix(paper * (0.85 + 0.15 * cgVnoise2(uv * 7.0)), frame * 0.95, mix(bar, 0.42, latFade));
        c = mix(c, latc, inL);
      } else if (m < 2.5) {
        // 实榻大门：门钉 9 × 9，金色
        vec2 q = fract(vec2(fx * 9.0, fy * 11.0)) - 0.5;
        float stud = smoothstep(0.26, 0.16, length(q)) * step(0.06, fx) * step(fx, 0.94) * step(0.08, fy) * step(fy, 0.92) * (1.0 - smoothstep(0.03, 0.08, fp * 9.0));
        c = mix(frame, vec3(0.6, 0.42, 0.12), stud);
        c = mix(c, frame * 0.45, smoothstep(0.03, 0.0, min(fx, 1.0 - fx)));
      } else if (m < 3.5) {
        float inL = step(0.06, fy) * step(fy, 0.94) * (1.0 - border);
        vec3 latc = mix(paper * (0.85 + 0.15 * cgVnoise2(uv * 7.0)), frame * 0.95, mix(bar, 0.42, latFade));
        c = mix(c, latc, inL);
        c = mix(c, frame, smoothstep(0.03, 0.0, abs(fy - 0.5) - 0.02));
      } else {
        // 镂空栏杆花板：回纹/卍字近似（透空处为暗部）
        vec2 h = vec2(fx * 4.0, fy * 3.0);
        vec2 f = fract(h);
        float k = max(1.0 - jzLine(h.x, 0.14), 1.0 - jzLine(h.y, 0.14));
        k = max(k, step(abs(f.x - 0.5), 0.07) * step(f.y, 0.6));
        k = max(k, step(abs(f.y - 0.5), 0.07) * step(0.4, f.x));
        float inL = step(0.08, fy) * step(fy, 0.92) * (1.0 - border);
        c = mix(c, mix(hole, frame, mix(k, 0.55, latFade)), inL);
      }
      diffuseColor.rgb = c;`,
    roughness: /* glsl */`roughnessFactor = vJzMode > 1.5 && vJzMode < 2.5 ? 0.4 : 0.6;`,
  });
}

/** 粉墙 / 红墙：顶点色给颜色；墙脚返潮雨渍；mode 1 = 红墙（宫墙）。 */
export function plasterMat() {
  return make('plaster', {
    params: { color: 0xffffff, roughness: 0.9 },
    color: /* glsl */`
      float n = cgVfbm2(vec2(cgP.x + cgP.z, cgP.y) * vec2(0.35, 0.9), 4);
      float n2 = cgVnoise2(vec2(cgP.x + cgP.z, cgP.y) * 3.0);
      vec3 c = diffuseColor.rgb * (0.93 + 0.1 * n + 0.03 * n2);
      // 雨渍：竖向条纹，自上而下
      float streak = cgVnoise2(vec2((cgP.x + cgP.z) * 2.2, cgP.y * 0.12));
      c *= 1.0 - 0.10 * smoothstep(0.55, 0.9, streak);
      // 墙脚返潮
      float base = smoothstep(0.9, 0.0, vJzUv.y);
      c *= 1.0 - 0.22 * base * (0.6 + 0.4 * n);
      diffuseColor.rgb = c;`,
  });
}

/** 青砖（槛墙、下碱、墙体）：uv 米制，顺砖错缝。 */
export function brickMat() {
  return make('brick', {
    params: { color: 0xffffff, roughness: 0.88 },
    color: /* glsl */`
      vec2 uv = vJzUv * vec2(1.0 / 0.29, 1.0 / 0.075);
      uv.x += 0.5 * step(0.5, fract(uv.y * 0.5));
      vec2 id = floor(uv); vec2 f = fract(uv);
      float fade = jzFade(vJzUv, 0.075);
      float joint = 1.0 - smoothstep(0.0, 0.06, min(min(f.x, 1.0 - f.x) * 0.26, min(f.y, 1.0 - f.y)));
      float bv = cgHash12(id);
      vec3 c = diffuseColor.rgb * (0.88 + 0.22 * bv);
      c = mix(c, vec3(0.30, 0.30, 0.28), joint * 0.6 * fade);
      c *= 0.9 + 0.18 * cgVfbm2(cgP.xz * 0.3 + cgP.y * 0.3, 3);
      diffuseColor.rgb = mix(diffuseColor.rgb * (0.95 + 0.1 * cgVfbm2(cgP.xz * 0.3 + cgP.y * 0.3, 3)), c, fade);`,
  });
}

/** 青白石 / 汉白玉（台基、阶条、踏跺、栏板、桥）：块石缝 + 雨渍青苔。顶点色调亮度。 */
export function stoneMat() {
  return make('stone', {
    params: { color: 0xffffff, roughness: 0.7 },
    color: /* glsl */`
      vec3 p = cgP;
      vec3 w = cgTriWeights(cgN, 4.0);
      float n = cgVfbm2(p.xz * 0.5 + p.y, 3) * w.y + cgVfbm2(p.xy * 0.5, 3) * w.z + cgVfbm2(p.zy * 0.5, 3) * w.x;
      vec3 c = diffuseColor.rgb * (0.9 + 0.14 * n);
      // 块石缝：按 uv（米）1.2 × 0.5 的块
      vec2 uv = vJzUv / vec2(1.25, 0.6);
      uv.x += 0.37 * floor(uv.y);
      vec2 f = fract(uv);
      float fade = jzFade(vJzUv, 0.5);
      float j = 1.0 - smoothstep(0.0, 0.02, min(min(f.x, 1.0 - f.x) * 0.5, min(f.y, 1.0 - f.y)));
      c *= 1.0 - 0.25 * j * fade * step(vJzMode, 0.5);
      c *= 0.94 + 0.12 * cgHash12(floor(uv));
      // 底部雨渍、青苔
      float low = smoothstep(1.2, 0.0, p.y - 0.6);
      c = mix(c, c * vec3(0.62, 0.66, 0.55), low * 0.4 * (0.5 + 0.5 * n));
      diffuseColor.rgb = c;`,
    roughness: /* glsl */`roughnessFactor = 0.62 + 0.2 * cgVnoise2(cgP.xz * 1.3 + cgP.y);`,
  });
}

/** 地面铺装（方砖、条石甬路、卵石）：mode 0 方砖 0.6 m 斜/正铺，1 条石甬路（沿 uv.x），2 卵石花街 */
export function pavingMat() {
  return make('paving', {
    params: { color: 0xffffff, roughness: 0.9 },
    color: /* glsl */`
      vec2 p = vJzUv;
      float fade;
      vec3 c = diffuseColor.rgb;
      float n = cgVfbm2(cgP.xz * 0.12, 4);
      float n2 = cgVnoise2(cgP.xz * 1.7);
      if (vJzMode < 0.5) {
        vec2 g = p / 0.62; vec2 f = fract(g); fade = jzFade(p, 0.62);
        float j = 1.0 - smoothstep(0.0, 0.035, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
        c *= 0.86 + 0.2 * cgHash12(floor(g));
        c = mix(c, c * 0.6, j * fade);
      } else if (vJzMode < 1.5) {
        vec2 g = vec2(p.x / 1.1, p.y / 0.55); g.x += 0.5 * floor(g.y); vec2 f = fract(g); fade = jzFade(p, 0.55);
        float j = 1.0 - smoothstep(0.0, 0.03, min(min(f.x, 1.0 - f.x) * 0.5, min(f.y, 1.0 - f.y)));
        c *= 0.88 + 0.18 * cgHash12(floor(g));
        c = mix(c, c * 0.62, j * fade);
      } else if (vJzMode > 2.5) {
        // 三合土/灰土地面：暖灰，带车辙与积尘斑块
        fade = 1.0;
        float big = cgVfbm2(cgP.xz * 0.05, 3);
        c *= 0.9 + 0.2 * big + 0.06 * cgVnoise2(cgP.xz * 3.0);
      } else {
        vec3 v = cgVoronoi2(p / 0.09); fade = jzFade(p, 0.09);
        float pebble = smoothstep(0.0, 0.25, v.y - v.x);
        c *= mix(1.0, (0.7 + 0.5 * v.z) * (0.6 + 0.4 * pebble), fade);
      }
      // 积土、苔、磨损
      c *= 0.85 + 0.25 * n + 0.05 * n2;
      c = mix(c, vec3(0.13, 0.12, 0.08), 0.25 * smoothstep(0.55, 0.85, n));
      diffuseColor.rgb = c;`,
  });
}

/** 虎皮石墙（乱石砌，浅色灰缝）：uv 米制 */
export function rubbleMat() {
  return make('rubble', {
    params: { color: 0xffffff, roughness: 0.85 },
    color: /* glsl */`
      vec3 v = cgVoronoi2(vJzUv / vec2(0.55, 0.38));
      float fade = jzFade(vJzUv, 0.38);
      float mortar = 1.0 - smoothstep(0.03, 0.09, v.y - v.x);
      vec3 st = mix(vec3(0.20, 0.17, 0.13), vec3(0.33, 0.29, 0.22), v.z) * (0.85 + 0.3 * cgVnoise2(vJzUv * 3.0));
      st = mix(st, vec3(0.12, 0.12, 0.11), 0.3 * step(0.8, v.z));
      vec3 mort = vec3(0.55, 0.54, 0.50);
      vec3 c = mix(st, mort, mortar * fade);
      c = mix(vec3(0.3, 0.27, 0.22), c, fade);
      diffuseColor.rgb = c * diffuseColor.rgb;`,
  });
}

/** 檐下（椽望、檐底）：沿 uv.x 的椽子条纹，青绿椽头 */
export function soffitMat() {
  return make('soffit', {
    params: { color: 0xffffff, roughness: 0.8 },
    color: /* glsl */`
      float f = fract(vJzUv.x / 0.32);
      float fade = jzFade(vJzUv, 0.32);
      float raft = smoothstep(0.1, 0.18, f) * smoothstep(0.62, 0.54, f);
      vec3 c = mix(vec3(0.10, 0.05, 0.03), vec3(0.04, 0.12, 0.08), raft * fade);
      // 椽头（近檐口 0.25 m）：青色圆椽头 + 金点
      float tip = smoothstep(0.3, 0.2, vJzUv.y);
      c = mix(c, vec3(0.03, 0.09, 0.19), tip * raft);
      diffuseColor.rgb = c * diffuseColor.rgb;`,
  });
}

/** 深色木（门洞内、阴影内部）、桥板等 */
export function darkMat() {
  return make('dark', {
    params: { color: 0xffffff, roughness: 0.9 },
    color: /* glsl */`diffuseColor.rgb *= 0.85 + 0.2 * cgVnoise2(cgP.xz * 2.0 + cgP.y);`,
  });
}

/** 金属（宝顶、铜饰）：鎏金 */
export function goldMat() {
  if (cache.has('gold')) return cache.get('gold');
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.75, 0.52, 0.18), metalness: 1, roughness: 0.32 });
  m.name = 'jz_gold';
  cache.set('gold', m);
  return m;
}

/** 所有材质一次取齐 */
export function materials() {
  return {
    tile: tileMat(), ridge: ridgeMat(), lacquer: lacquerMat(), paint: paintMat(), panel: panelMat(),
    plaster: plasterMat(), brick: brickMat(), stone: stoneMat(), paving: pavingMat(), rubble: rubbleMat(),
    soffit: soffitMat(), dark: darkMat(), gold: goldMat(),
  };
}

// 线性颜色常量（ART_BIBLE）
export const C = {
  red: [0.35, 0.05, 0.03],
  redDark: [0.24, 0.035, 0.025],
  green: [0.04, 0.16, 0.09],
  tileGray: [0.085, 0.088, 0.092],
  tileYellow: [0.55, 0.38, 0.06],
  tileGreen: [0.08, 0.25, 0.12],
  ridgeGray: [0.075, 0.075, 0.08],
  white: [0.50, 0.49, 0.455],
  wallRed: [0.36, 0.09, 0.06],
  marble: [0.62, 0.60, 0.56],
  stoneGray: [0.42, 0.42, 0.40],
  brick: [0.16, 0.17, 0.17],
  pave: [0.24, 0.225, 0.20],
  earth: [0.135, 0.12, 0.095],
  paveStone: [0.36, 0.35, 0.33],
  soffit: [1, 1, 1],
  wood: [0.12, 0.08, 0.05],
};
