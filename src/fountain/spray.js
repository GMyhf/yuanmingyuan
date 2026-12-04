// 喷泉水花 / 水雾 / 落水白沫：实例化软粒子，全部喷泉一次 draw call。
// 着色方法移植改写自 athenaion src/water/mist.js（MIT）：世界空间噪声决定密度（重叠的粒子融成一团，
// 不像贴片），太阳按 Henyey-Greenstein 相函数前向散射 + 天空环境光，预乘 alpha 输出并套用大气透视。
//
// 粒子种类（iP.w）：
//   0 水滴拖影 —— 沿速度方向拉长的细亮线（运动模糊），弹道运动
//   1 水花团   —— 颗粒状的破碎水团（水柱顶部、破碎段）
//   2 细雾     —— 大而淡的雾团，随风缓慢漂移、上升
//   3 溅起水滴 —— 从落水点向上抛出的短命水滴
//   4 白沫     —— 贴在水面的水平白沫圈（随寿命扩散、破碎）
// 每个粒子循环寿命（确定性：只取决于 engine.time）；iW.xy 是寿命中可见的区间（例如竖直水柱的水滴只在接近顶点后才出现）。
import * as THREE from 'three';
import { ATMO_GLSL, atmoUniforms } from '../core/atmosphere.js';
import { NOISE_GLSL } from '../core/glsl.js';
import { SKY } from '../core/sky.js';
import { G, posAt } from './jets.js';
import { sdPolygon } from '../world/heightfield.js';

// 顶点：sprayPos() 算出粒子面片顶点的世界坐标并写好 varyings；宿主是 MeshLambertMaterial
// （为了让 three 的级联阴影 + 云影算出"这一点照到多少太阳"），见 build()。
const VERT_HEAD = /* glsl */`
attribute vec3 iPos;   // 发射点
attribute vec4 iV;     // 初速度 xyz (m/s), 尺寸 (m)
attribute vec4 iP;     // 寿命 (s), 相位, 种子, 种类
attribute vec4 iW;     // 可见区间起, 止, 密度, 重力倍数
uniform float uTime;
uniform vec3 uWind;
uniform float uPixK;     // 一个像素在单位距离处的世界尺寸
uniform vec3 uSunDir;
varying vec2 vUv; varying vec3 vW; varying vec3 vL; varying float vA; varying float vSeed; varying float vAge; varying float vKind; varying float vSize; varying vec2 vSun2;
vec3 sprayPos(){
  float life = max(iP.x, 0.05);
  float age = fract(uTime / life + iP.y);
  float t = age * life;
  float kind = iP.w;
  float g = ${G.toFixed(2)} * iW.w;
  vec3 c = iPos + iV.xyz * t + vec3(0.0, -0.5 * g * t * t, 0.0);
  if (kind > 1.5 && kind < 2.5) c += uWind * t + vec3(0.0, 0.25 * t, 0.0);
  float size = iV.w;
  if (kind > 0.5 && kind < 1.5) size *= 0.6 + 0.9 * age;
  if (kind > 1.5 && kind < 2.5) size *= 0.7 + 0.8 * age;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec2 q = position.xy;
  // 三种几何一律算出，再按种类选（白沫面片朝下、拖影面片是镜像基：材质必须双面）
  float isF = step(3.5, kind);
  float isS = (1.0 - isF) * clamp(step(kind, 0.5) + step(2.5, kind) * step(kind, 3.5), 0.0, 1.0);
  float isP = 1.0 - isF - isS;
  // 白沫：水平面上的方片
  float sF = size * (0.55 + 0.6 * age);
  vec3 wpF = c + vec3(q.x * sF, 0.0, q.y * sF);
  // 拖影：沿屏幕上的速度方向拉长（曝光时间内的位移 + 水滴本身大小）；细于 1.2 像素时放宽、按比例降低不透明度
  vec3 vel = iV.xyz + vec3(0.0, -g * t, 0.0);
  vec3 vv = (viewMatrix * vec4(vel, 0.0)).xyz;
  vec2 ax = normalize(vv.xy + vec2(1e-4, 0.0));
  vec3 dA = right * ax.x + up * ax.y, dS = right * -ax.y + up * ax.x;
  float pix = length(c - cameraPosition) * uPixK;
  float wEff = max(size, pix * 1.2);
  float sLen = max(size * 1.5 + length(vv.xy) * 0.009, pix * 2.5);
  vec3 wpS = c + dA * q.y * sLen + dS * q.x * wEff;
  // 水花 / 雾：转动的面片
  float ang = iP.z * 6.2831 + age * (iP.z - 0.5) * 1.5;
  float ca = cos(ang), sa = sin(ang);
  vec2 rq = vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y);
  vec3 wpP = c + right * rq.x * size + up * rq.y * size;
  vec3 wp = wpF * isF + wpS * isS + wpP * isP;
  float wk = mix(1.0, size / wEff, isS);
  size = sF * isF + wEff * isS + size * isP;
  vW = wp; vL = wp - iPos; vUv = position.xy * 2.0; vSeed = iP.z; vAge = age; vKind = kind; vSize = size;
  float vis = smoothstep(iW.x, iW.x + 0.06, age) * (1.0 - smoothstep(iW.y - 0.08, iW.y, age));
  float fin = kind > 1.5 && kind < 2.5 ? smoothstep(0.0, 0.25, age) * (1.0 - smoothstep(0.45, 1.0, age)) : 1.0;
  vA = iW.z * vis * fin * wk;
  vec3 sv = (viewMatrix * vec4(normalize(uSunDir), 0.0)).xyz;
  vSun2 = sv.xy;
  return wp;
}
`;

const FRAG_HEAD = /* glsl */`
${ATMO_GLSL}
${NOISE_GLSL}
uniform float uTime;
uniform vec3 uSunIrr;
uniform vec3 uSkyAmb;
uniform vec4 uK;        // x 总不透明度, y 太阳增益, z 天空增益, w 白沫增益
varying vec2 vUv; varying vec3 vW; varying vec3 vL; varying float vA; varying float vSeed; varying float vAge; varying float vKind; varying float vSize; varying vec2 vSun2;
`;

// 片元主体（替换 Lambert 的 opaque_fragment）：cgShK = 本点受太阳直射的比例（级联阴影 × 云影），
// 由 Lambert 的直射漫射反推：法线指向太阳、反照率 1 → directDiffuse = 太阳辐照 × 阴影 / π。
const FRAG_BODY = /* glsl */`
{
  float cgShK = clamp(dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722)) * PI / max(dot(uSunIrr, vec3(0.2126, 0.7152, 0.0722)), 1e-4), 0.0, 1.0);

  float r2 = dot(vUv, vUv);
  float a, lit = 1.0;
  if (vKind > 3.5) {
    // 白沫：不规则的一摊泡沫——翻涌的白芯 + 向外破碎的泡沫网（Voronoi 泡壁），不是同心圆环
    float r = sqrt(r2);
    vec2 p = vL.xz * (5.0 / max(vSize, 0.2));
    float n = cgVfbm2(p * 0.7 + vec2(vSeed * 13.0, uTime * 0.25), 4);
    // 泡沫：细碎成片的白斑（两层噪声相乘，边缘碎开），不画成网
    float walls = smoothstep(0.42, 0.68, cgVfbm2(p * 2.4 + vec2(-vSeed * 17.0, uTime * 0.2), 3)) * smoothstep(0.3, 0.6, cgVnoise2(p * 6.0 + vSeed * 9.0));
    float rr = r + (n - 0.5) * 0.55;
    // r6 补：白芯略放大、外圈泡沫网加密（4K 下原来只剩一个小白点）
    float core = 1.0 - smoothstep(0.05, 0.58, rr);
    float lace = (1.0 - smoothstep(0.35, 0.98, rr)) * walls;
    a = clamp(core * (0.6 + 0.4 * n) + lace * 0.7, 0.0, 1.0) * (1.0 - vAge * 0.6);
    a *= uK.w;
    lit = 0.85;
  } else if (vKind < 0.5 || (vKind > 2.5 && vKind < 3.5)) {
    // 水滴拖影：细亮芯，两端渐细
    // 一簇水滴：沿拖影方向串成几颗亮珠
    float across = vUv.x, along = vUv.y;
    float beads = 0.45 + 0.55 * cgVnoise2(vec2(vSeed * 37.0, along * 2.5 + vSeed * 11.0));
    a = exp(-across * across * 4.0) * (1.0 - along * along) * beads * 1.6;
    // 少数水滴正好把太阳反射 / 折射进镜头：一闪一闪的亮点（确定性：只依赖种子与时间）
    float glint = fract(sin(vSeed * 7919.0 + floor(uTime * 12.0 + vSeed * 5.0) * 1.37) * 43758.5);
    lit = 0.7 + 2.6 * smoothstep(0.9, 1.0, glint);
  } else {
    if (r2 > 1.0) discard;
    float f = (vKind < 1.5 ? 2.6 : 1.6) / max(vSize, 0.1);
    vec3 np = vL * f + vec3(vSeed * 17.3, -uTime * 0.4 - vAge * 1.3, vSeed * 5.1);
    float n = cgVfbm3(np, 4);
    float n2 = cgVnoise3(np * 3.2 + vec3(0.0, uTime * 0.5, 0.0));
    float billow = n * 0.75 + n2 * 0.25;
    float dn = billow - r2 * (vKind < 1.5 ? 0.6 : 0.55) - vAge * (vKind < 1.5 ? 0.25 : 0.3) - (vKind < 1.5 ? 0.18 : 0.12);
    // 雾团边缘按高斯衰减（不留圆形轮廓）；水花团保留较实的边
    float body = vKind < 1.5 ? smoothstep(1.0, 0.75, r2) : exp(-r2 * 3.2) * (1.0 - smoothstep(0.8, 1.0, r2));
    // 水花：颗粒状（一簇小水滴），不是棉花团
    a = vKind < 1.5 ? smoothstep(-0.05, 0.35, dn) * (0.6 + 0.4 * smoothstep(0.3, 0.8, cgVfbm3(np * 3.0, 2))) : smoothstep(-0.12, 0.4, dn);
    a *= body;
    float sl = length(vSun2);
    float side = dot(vUv, vSun2 / max(sl, 1e-3)) * min(sl * 1.4, 1.0);
    lit = clamp(0.65 + 0.35 * side + 0.5 * (billow - 0.55), 0.2, 1.0);
    if (vKind > 1.5) lit = 0.75 + 0.25 * lit;
  }
  a *= vA * uK.x;
  float dc = distance(cameraPosition, vW);
  a *= smoothstep(0.3, 1.5, dc);
#ifndef SPRAY_DEBUG
  if (a < 0.002) discard;
#endif
  vec3 V = normalize(cameraPosition - vW);
  float mu = dot(-V, normalize(uSunDir));
  float gg = 0.65;
  float hg = (1.0 - gg * gg) / pow(max(1.0 + gg * gg - 2.0 * gg * mu, 1e-3), 1.5) / 12.566;
  vec3 sun = uSunIrr * 0.08 * cgShK;
  vec3 col = uSkyAmb * uK.z * (0.8 + 0.4 * lit) + sun * uK.y * ((0.1 + 0.3 * lit) + min(2.0 * hg, 1.6));
  vec3 A = atmoApply(vec3(0.0), vW);
  vec3 B = atmoApply(vec3(1.0), vW) - A;
  // 挡住背景的比例：水滴与雾是透明的散射体，只挡一部分（叠加的散射光为主，不把背景压暗成灰团）
  float occ = vKind > 3.5 ? 0.85 : vKind > 1.5 && vKind < 2.5 ? 0.35 : 0.5;
  gl_FragColor = vec4(col * a * B + A * a, a * occ);
#ifdef SPRAY_DEBUG
  gl_FragColor = vec4(vKind < 0.5 ? vec3(1,0,0) : vKind < 1.5 ? vec3(0,1,0) : vKind < 2.5 ? vec3(0,0,1) : vKind < 3.5 ? vec3(1,1,0) : vec3(1,0,1), 1.0) * (vA > 0.001 ? 1.0 : 0.3);
#endif
}
`;

/** 粒子收集器 */
export class SprayBuilder {
  constructor() { this.items = []; }
  add(p) { this.items.push(p); }

  /** 按一股已求解的喷泉生成水滴、水花、雾、溅水、白沫 */
  addJet(J, rng, density = 1) {
    const h = J.height;
    const gauss = () => rng.gauss(0, 1);
    const jitterV = (v, ang, sp) => {
      const s = 1 + gauss() * sp;
      return [v[0] * s + gauss() * ang * Math.hypot(...v), v[1] * s + gauss() * ang * 0.5 * Math.hypot(...v), v[2] * s + gauss() * ang * Math.hypot(...v)];
    };
    const flight = (p0y, v, lvl) => { const a = 0.5 * G, b = -v[1], c = lvl - p0y; const d = b * b - 4 * a * c; return d < 0 ? 0.3 : (-b + Math.sqrt(d)) / (2 * a); };
    const spd = Math.hypot(...J.v0);
    // 叠落：中央水柱的水滴落回盘中（盘沿高度），不是落到池面
    const lvlC = J.kind === 'tier' ? J.lipY : J.level;
    const big = J.kind === 'vertical' || J.kind === 'tier';
    // ---- 水滴拖影
    const nD = Math.round(Math.min(1400, (big ? 190 + 140 * h : 70 + 45 * spd * J.T)) * density);
    for (let i = 0; i < nD; i++) {
      const src = J.kind === 'spray' ? J.subs[i % J.subs.length].v0 : J.v0;
      // 竖直水柱：速度略分散 → 顶部散开成"菜花"，回落形成外鞘
      const v = jitterV(src, big ? 0.035 : 0.022, big ? 0.06 : 0.03);
      const T = flight(J.p0[1], v, lvlC);
      const apex = Math.max(0, v[1] / G) / T;
      const start = big ? apex * rng.range(0.55, 0.85) : rng.range(0.3, 0.6);
      // 水滴 3~8 mm（拖影长度由速度决定）；单颗不透明度低，成群才显出水幕
      this.add({ pos: J.p0, vel: v, size: rng.range(0.004, 0.009) * (big ? 1.3 : 1), life: T, phase: rng.random(), seed: rng.random(), kind: 0, vis: [start, 0.985], density: rng.range(0.3, 0.75) });
    }
    // ---- 水冠：竖直高喷在顶点失速后向四周翻出、下坠的水滴（与 jets.js 的水瓣衔接），外圈一团团白水
    // r6：水冠强度 cs 与 jets.js 的水瓣一致——矮细喷（方塔池铜管 2.6 m）顶部只是松散地散开、回落在水柱
    // 周围，不再撑成一把"蒲公英"伞；4.5 m 以上的高喷才翻出宽水冠
    const cs = Math.min(1, Math.max(0, (h - 1.2) / 3.3));
    if (J.kind === 'vertical' && h > 0.6) {
      const top = posAt(J.p0, J.v0, J.apexT);
      const vh0 = (0.1 + 0.17 * cs) * Math.sqrt(G * h);
      const nC = Math.round((40 + 40 * h) * density);
      for (let i = 0; i < nC; i++) {
        // 水平初速取平方分布（多数水滴贴着水柱回落、少数甩远），外轮廓是松散的一团，不是整齐的一圈
        const a = rng.random() * Math.PI * 2, vh = vh0 * (0.2 + 1.05 * rng.random() ** 2), vy = rng.range(-0.5, 0.6) * Math.sqrt(h) * 0.35;
        const p = [top[0] + Math.cos(a) * J.r0 * 2, top[1] - rng.range(0, 0.05) * h, top[2] + Math.sin(a) * J.r0 * 2];
        const v = [Math.cos(a) * vh, vy, Math.sin(a) * vh];
        this.add({ pos: p, vel: v, size: rng.range(0.004, 0.01), life: flight(p[1], v, J.level), phase: rng.random(), seed: rng.random(), kind: 0, vis: [0.0, 0.985], density: rng.range(0.35, 0.8) });
      }
      const nK = Math.round((6 + 2 * h) * density * cs);
      for (let i = 0; i < nK; i++) {
        const a = (i / Math.max(1, nK)) * Math.PI * 2 + rng.range(-0.3, 0.3), vh = vh0 * rng.range(0.5, 0.9);
        const p = [top[0] + Math.cos(a) * J.r0 * 3, top[1] - rng.range(0.0, 0.04) * h, top[2] + Math.sin(a) * J.r0 * 3];
        this.add({ pos: p, vel: [Math.cos(a) * vh, rng.range(0.0, 0.4), Math.sin(a) * vh], size: (0.09 + 0.025 * h) * rng.range(0.7, 1.2), life: rng.range(0.35, 0.6), phase: rng.random(), seed: rng.random(), kind: 1, vis: [0, 0.9], density: rng.range(0.15, 0.28), gravity: 1 });
      }
    }
    // ---- 水花团（破碎段、顶部）
    const nP = Math.round((big ? 8 + 4 * h : 4 + 3 * spd * J.T) * density);
    for (let i = 0; i < nP; i++) {
      const v = jitterV(J.kind === 'spray' ? J.subs[i % J.subs.length].v0 : J.v0, big ? 0.03 : 0.02, 0.05);
      const T = flight(J.p0[1], v, lvlC);
      const apex = Math.max(0, v[1] / G) / T;
      const start = big ? apex * rng.range(0.7, 0.95) : rng.range(0.45, 0.75);
      this.add({ pos: J.p0, vel: v, size: (big ? 0.16 + 0.04 * h : 0.08 + 0.015 * spd) * rng.range(0.7, 1.3), life: T, phase: rng.random(), seed: rng.random(), kind: 1, vis: [start, 0.97], density: rng.range(0.06, 0.14) });
    }
    // ---- 细雾：顶部与落水点
    // r6：细雾只给高喷（h ≥ 3）和冲击大的落水点；方塔池一圈 2.6 m 铜管喷柱原来每股 6 团雾，
    // 4K 下在深色树冠前叠成一片片灰烟
    const mistK = big ? Math.min(1, Math.max(0, (h - 2.5) / 2.5)) : Math.min(1, Math.max(0, (spd - 4) / 4));
    const nM = Math.round((big ? 1 + 1.2 * h : 1 + spd * 0.2) * density * mistK);
    for (let i = 0; i < nM; i++) {
      const atTop = big && i % 2 === 0;
      const base = atTop ? posAt(J.p0, J.v0, J.apexT) : J.land;
      const p = [base[0] + rng.gauss(0, 0.25 + 0.05 * h), base[1] + (atTop ? -0.3 * rng.random() * h * 0.3 : 0.1), base[2] + rng.gauss(0, 0.25 + 0.05 * h)];
      this.add({ pos: p, vel: [rng.gauss(0, 0.1), 0.05, rng.gauss(0, 0.1)], size: (0.7 + 0.16 * h) * rng.range(0.8, 1.4), life: rng.range(5, 9), phase: rng.random(), seed: rng.random(), kind: 2, vis: [0, 1], density: (big ? 0.035 : 0.022) * rng.range(0.6, 1.2), gravity: 0 });
    }
    // ---- 落水溅起的水滴与白沫
    const lands = [];
    if (J.kind === 'spray') for (const S of J.subs) lands.push(posAt(J.p0, S.v0, S.T));
    else if (J.kind === 'tier') {
      // 水帘落水线：一圈，并在帘下加下落的水滴
      const rr = J.rim + J.overV * J.fallT, n = Math.max(6, Math.round(rr * 8));
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + J.seed; lands.push([J.p0[0] + Math.cos(a) * rr, J.level, J.p0[2] + Math.sin(a) * rr]); }
      const nV = Math.round((40 + 60 * J.rim) * density);
      for (let i = 0; i < nV; i++) {
        const a = rng.random() * Math.PI * 2, ov = J.overV * rng.range(0.8, 1.25);
        this.add({ pos: [J.p0[0] + Math.cos(a) * J.rim, J.lipY, J.p0[2] + Math.sin(a) * J.rim], vel: [Math.cos(a) * ov, rng.range(-0.2, 0.05), Math.sin(a) * ov], size: rng.range(0.006, 0.012), life: J.fallT * 1.05, phase: rng.random(), seed: rng.random(), kind: 0, vis: [0.35, 0.97], density: rng.range(0.4, 0.8) });
      }
    }
    else lands.push(J.land);
    if (big && J.kind === 'vertical') { // 竖直水柱回落成一圈
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + J.seed; const rr = 0.05 + h * 0.04; lands.push([J.land[0] + Math.cos(a) * rr, J.level, J.land[2] + Math.sin(a) * rr]); }
    }
    const impactV = Math.sqrt(2 * G * Math.max(0.2, (big ? h : 0) + J.p0[1] - J.level));
    for (const L of lands) {
      const nS = Math.round((8 + impactV * 2) * density / Math.sqrt(lands.length));
      for (let i = 0; i < nS; i++) {
        const vy = rng.range(0.6, 1.0) * Math.min(3.2, 0.25 * impactV + 0.4) * (J.hit ? 0.5 : 1);
        const a = rng.random() * Math.PI * 2, vh = rng.range(0.15, 0.6) * vy;
        this.add({ pos: [L[0] + rng.gauss(0, 0.03), L[1], L[2] + rng.gauss(0, 0.03)], vel: [Math.cos(a) * vh, vy, Math.sin(a) * vh], size: rng.range(0.008, 0.016), life: J.hit && !J.hitFoam ? Math.sqrt(2 * Math.max(0.2, L[1] - J.level) / G) + vy / G : (2 * vy) / G, phase: rng.random(), seed: rng.random(), kind: 3, vis: [0.02, 0.97], density: rng.range(0.4, 0.9) });
      }
      if (J.hit && J.hitFoam) {
        // 跌水落进下一级水槽：槽里翻起一小片白沫 + 一团水花（槽窄，白沫小）
        const fr = 0.06 + 0.02 * impactV;
        for (let i = 0; i < 2; i++) this.add({ pos: [L[0], L[1] + 0.012, L[2]], vel: [0, 0, 0], size: fr * (i ? 1.5 : 1), life: i ? 2.6 : 1.3, phase: rng.random(), seed: rng.random(), kind: 4, vis: [0, 1], density: i ? 0.4 : 0.75, gravity: 0 });
        this.add({ pos: [L[0], L[1] + 0.03, L[2]], vel: [0, 0.15, 0], size: 0.07, life: rng.range(0.5, 0.9), phase: rng.random(), seed: rng.random(), kind: 1, vis: [0, 1], density: 0.35, gravity: 0 });
        continue;
      }
      if (J.hit) {
        // 射在铜像身上：溅成一团水花，并顺着身体滴落
        for (let i = 0; i < 3; i++) this.add({ pos: [L[0] + rng.gauss(0, 0.04), L[1] + rng.gauss(0, 0.04), L[2] + rng.gauss(0, 0.04)], vel: [rng.gauss(0, 0.2), rng.range(0.0, 0.4), rng.gauss(0, 0.2)], size: 0.1, life: rng.range(0.4, 0.8), phase: rng.random(), seed: rng.random(), kind: 1, vis: [0, 1], density: 0.5, gravity: 0.5 });
        continue;
      }
      // 落在池外（石面上）的水不起白沫
      if (J.outline && sdPolygon(L[0], L[2], J.outline) > -0.05) continue;
      // r6：落水白沫放大一些（4K 下生肖池细流的落点原来只是几粒亮点，读不出"水落进池里"）
      // r6 补：4K 下仍偏小偏稀——白沫再放大约 30%，并在主沫团周围撒 3 片错开的碎沫（各自的寿命与相位，
      // 连起来是一摊不规则、此起彼伏的白水，而不是一个圆点）；落点多的喷头（莲蓬、竖喷回落圈）按落点数摊薄
      const fr = (0.19 + 0.045 * impactV) * (big ? 1.6 : 1);
      const nSat = lands.length > 4 ? 1 : 3;
      for (let i = 0; i < 2; i++) this.add({ pos: [L[0], J.level + 0.012, L[2]], vel: [0, 0, 0], size: fr * (i ? 1.6 : 1), life: i ? 3.5 : 1.6, phase: rng.random(), seed: rng.random(), kind: 4, vis: [0, 1], density: i ? 0.4 : 0.75, gravity: 0 });
      for (let i = 0; i < nSat; i++) {
        const a = rng.random() * Math.PI * 2, rr = fr * rng.range(0.5, 1.1);
        this.add({ pos: [L[0] + Math.cos(a) * rr, J.level + 0.011, L[2] + Math.sin(a) * rr], vel: [Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04], size: fr * rng.range(0.6, 1.0), life: rng.range(2.0, 4.0), phase: rng.random(), seed: rng.random(), kind: 4, vis: [0, 1], density: rng.range(0.35, 0.55), gravity: 0 });
      }
    }
    // 竖直水柱：顶部翻涌的水花团（固定在顶点附近轻微起伏）
    if (big) {
      const top = posAt(J.p0, J.v0, J.apexT);
      // r6：矮细喷顶上的水花团缩小、变淡（原来 0.22 m 的白团顶在细水柱上，像一根棒棒糖）
      for (let i = 0; i < Math.round(4 * density + 1); i++) {
        this.add({ pos: [top[0] + rng.gauss(0, 0.04 * h), top[1] - rng.range(0.0, 0.08) * h, top[2] + rng.gauss(0, 0.04 * h)], vel: [rng.gauss(0, 0.15), rng.range(-0.3, 0.2), rng.gauss(0, 0.15)], size: (0.12 + 0.04 * h) * (0.55 + 0.45 * cs), life: rng.range(0.8, 1.4), phase: rng.random(), seed: rng.random(), kind: 1, vis: [0, 1], density: 0.2 + 0.25 * cs, gravity: 0.2 });
      }
    }
  }

  /**
   * r7 近景补充（只给离近景机位近的水流，单独成一个网格、只在近景显示）：
   * 沿程甩出的细水珠更多、出现得更早（水柱不再是一根光滑的线）；落点溅起的水珠更多、更高，
   * 落点外再撒一圈碎沫，水面上读得出"水砸进池里"。不改 addJet 的粒子与随机序列。
   */
  addJetNear(J, rng, density = 1) {
    const flight = (p0y, v, lvl) => { const a = 0.5 * G, b = -v[1], c = lvl - p0y; const d = b * b - 4 * a * c; return d < 0 ? 0.3 : (-b + Math.sqrt(d)) / (2 * a); };
    const spd = Math.hypot(...J.v0);
    const big = J.kind === 'vertical' || J.kind === 'tier';
    const lvlC = J.kind === 'tier' ? J.lipY : J.level;
    const jit = (v, a) => { const m = Math.hypot(...v); return [v[0] + rng.gauss(0, a) * m, v[1] + rng.gauss(0, a * 0.6) * m, v[2] + rng.gauss(0, a) * m]; };
    // 沿程水珠：从喷口不远处就开始零星甩出，后半程渐密
    const nD = Math.round(Math.min(900, big ? 60 + 50 * J.height : 40 + 30 * spd * J.T) * density);
    for (let i = 0; i < nD; i++) {
      const src = J.kind === 'spray' ? J.subs[i % J.subs.length].v0 : J.v0;
      const v = jit(src, big ? 0.03 : 0.028);
      const T = flight(J.p0[1], v, lvlC);
      const st = Math.sqrt(rng.random()) * 0.75 + 0.12;
      this.add({ pos: J.p0, vel: v, size: rng.range(0.0025, 0.006), life: T, phase: rng.random(), seed: rng.random(), kind: 0, vis: [st, 0.985], density: rng.range(0.35, 0.8) });
    }
    if (J.hit && !J.hitFoam) return;
    // 落点：溅起的水珠（更多、略高）+ 一圈碎沫
    const L = J.kind === 'spray' ? null : J.land;
    if (!L) return;
    const impactV = Math.sqrt(2 * G * Math.max(0.2, (big ? J.height : 0) + J.p0[1] - J.level));
    const nS = Math.round((14 + impactV * 4) * density);
    for (let i = 0; i < nS; i++) {
      const vy = rng.range(0.5, 1.0) * Math.min(3.0, 0.3 * impactV + 0.5);
      const a = rng.random() * Math.PI * 2, vh = rng.range(0.1, 0.5) * vy;
      this.add({ pos: [L[0] + rng.gauss(0, 0.025), L[1], L[2] + rng.gauss(0, 0.025)], vel: [Math.cos(a) * vh, vy, Math.sin(a) * vh], size: rng.range(0.004, 0.011), life: (2 * vy) / G, phase: rng.random(), seed: rng.random(), kind: 3, vis: [0.02, 0.97], density: rng.range(0.45, 0.9) });
    }
    if (J.outline && sdPolygon(L[0], L[2], J.outline) > -0.05) return;
    if (J.hit) return;
    const fr = (0.12 + 0.03 * impactV) * (big ? 1.5 : 1);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + rng.range(-0.5, 0.5), rr = fr * rng.range(1.0, 1.8);
      this.add({ pos: [L[0] + Math.cos(a) * rr, J.level + 0.013, L[2] + Math.sin(a) * rr], vel: [Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06], size: fr * rng.range(0.5, 0.9), life: rng.range(2.5, 4.5), phase: rng.random(), seed: rng.random(), kind: 4, vis: [0, 1], density: rng.range(0.3, 0.5), gravity: 0 });
    }
  }

  build() {
    const n = this.items.length;
    if (!n) return null;
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('normal', quad.getAttribute('normal'));   // 占位：有 normal 属性 three 才不按平直着色编译（法线在着色器里换成太阳方向）
    // 绘制顺序：白沫 → 雾 → 水花 → 水滴（大致由远及近的层次）
    const order = { 4: 0, 2: 1, 1: 2, 0: 3, 3: 4 };
    this.items.sort((a, b) => order[a.kind] - order[b.kind]);
    const iPos = new Float32Array(n * 3), iV = new Float32Array(n * 4), iP = new Float32Array(n * 4), iW = new Float32Array(n * 4);
    this.items.forEach((it, i) => {
      iPos.set(it.pos, i * 3);
      iV.set([...it.vel, it.size], i * 4);
      iP.set([it.life, it.phase, it.seed, it.kind], i * 4);
      iW.set([it.vis[0], it.vis[1], it.density, it.gravity ?? 1], i * 4);
    });
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 3));
    geo.setAttribute('iV', new THREE.InstancedBufferAttribute(iV, 4));
    geo.setAttribute('iP', new THREE.InstancedBufferAttribute(iP, 4));
    geo.setAttribute('iW', new THREE.InstancedBufferAttribute(iW, 4));
    geo.instanceCount = n;
    this.uniforms = {
      ...atmoUniforms(),
      uTime: { value: 0 },
      uWind: { value: new THREE.Vector3(0.25, 0, 0.12) },
      uPixK: { value: 0.001 },
      uSunIrr: SKY.uSunIrr,
      uSkyAmb: { value: new THREE.Color(0.9, 1.0, 1.15) },
      uK: { value: new THREE.Vector4(1.0, 1.0, 1.6, 1.0) },
    };
    // 宿主材质：MeshLambert（引擎给它注入级联阴影 + 大气 + 云影）。顶点换成粒子面片，法线指向太阳，
    // 片元里用 Lambert 算出的直射漫射反推阴影系数，再按原来的软粒子散射模型输出预乘颜色。
    const mat = new THREE.MeshLambertMaterial({
      name: 'fountainSpray', color: 0xffffff,
      transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    mat.toneMapped = false;
    if (this.debug) mat.defines = { SPRAY_DEBUG: 1 };   // ?sprayDebug=1：按种类着纯色
    const U = this.uniforms;
    mat.userData.shaderKey = 'fountainSpray-v3';
    mat.onBeforeCompile = (shader) => {
      for (const k of ['uTime', 'uWind', 'uPixK', 'uSunIrr', 'uSkyAmb', 'uK']) shader.uniforms[k] = U[k];
      for (const k in U) if (!(k in shader.uniforms)) shader.uniforms[k] = U[k];
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(uSunDir);')
        .replace('#include <begin_vertex>', 'vec3 transformed = sprayPos();')
        .replace('#include <project_vertex>', `#include <project_vertex>
#ifndef SPRAY_DEBUG
  if (vA < 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
#endif`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <opaque_fragment>', FRAG_BODY)
        .replace('#include <fog_fragment>', '');
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'fountainSpray';
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    mesh.castShadow = false; mesh.receiveShadow = true;
    mesh.userData.castShadow = false; mesh.userData.receiveShadow = true;
    this.mesh = mesh;
    this.count = n;
    return mesh;
  }
}
