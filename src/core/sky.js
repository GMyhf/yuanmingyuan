// Sky dome: art-directed clear-sky gradient + raymarched volumetric cumulus layer + sun disk.
// Shares the atmosphere uniforms so the horizon matches the aerial perspective of distant terrain.
// Also used (with uEnvPass = 1, no sun disk, fewer steps) to build the image-based lighting environment.
//
// Volumetric clouds use two tileable 3D noise textures generated once on the GPU
// (ensureCloudTextures(renderer), called by core/lighting.js):
//   tCloudShape  128³ RGBA: R = Perlin-Worley, G/B/A = Worley fbm at 3 frequencies
//   tCloudDetail  32³ RGBA: R/G/B = Worley fbm at 3 frequencies (edge erosion)
// CLOUD_GLSL (exported) holds the shared lighting helpers so modules/clouds.js can light its
// mountain banks and valley mist exactly like the sky clouds.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ATMO, ATMO_GLSL } from './atmosphere.js';
import { NOISE_GLSL } from './glsl.js';

export const SKY = {
  // ---- clear sky
  uZenith: { value: new THREE.Color(0.13, 0.30, 0.82) },  // lookdev r2：北京初夏有轻霾，天顶比地中海天空浅一些
  uSkyFalloff: { value: 4.5 },  // lookdev r2：6 → 4.5，地平线的乳白更缓地过渡到天顶（轻霾）        // exponent of the zenith→horizon blend (higher = deep blue lower down)
  uSkyAureole: { value: new THREE.Vector3(0.3, 0.7, 4.0) }, // broad glow, mid glow, tight glow around the sun
  uGround: { value: new THREE.Color(0.36, 0.30, 0.22) },  // radiance below the horizon (env map bounce: warm sunlit ground → warm shadows)
  uSunDisk: { value: 1600.0 },     // radiance multiplier of the solar disk
  uSunSize: { value: 0.0048 },     // angular radius (rad), real sun ≈ 0.0046
  // art-directed visible sun: when uSunDiskMode = 1 the disk, aureole and lens glare use uSunDiskDir
  // instead of the light direction (refs 3/7/8 show the sun in frame while the scene is lit from the left)
  uSunDiskMode: { value: 0 },
  uSunDiskDir: { value: new THREE.Vector3(0, 0.34, -0.94) },
  // ---- cumulus layer
  uCloudCover: { value: 0.5 },     // 每个格子有云的概率（约 0.5 → 天空 25–35% 有云）
  uCloudScale: { value: 1.0 },     // 水平尺度倍数（云团大小与间距）
  uCloudOffset: { value: new THREE.Vector2(0, 0) }, // km, shifts the weather pattern (composition per shot)
  // lookdev r3：远处少云——x..y 米（离机位的水平距离）之间，有云概率乘到 z。人眼高度的镜头（西洋楼）
  // 把地平线一带的云收掉，云只在画面上缘成团，不在建筑轮廓后面堆成一排排"爆米花"
  uCloudFar: { value: new THREE.Vector3(5000, 26000, 0.45) },
  // lookdev r3：碎云（最小一套格网）只作为大云团周围的"卫星"出现：x = 碎云概率倍数，y = 离大云团多远（以大云半径计）就缩没
  uCloudSat: { value: new THREE.Vector2(0.35, 2.2) },
  // r5: softer, shaded, higher cumulus (bright 4.2 / sigma 0.09 / base 1900 read as flat white paper cut-outs
  // from below, shots 2/6/7): thinner extinction → gradual edges, less multiple-scattering lift → grey bases
  uCloudBright: { value: 2.8 },    // sun-lit cloud brightness (multiple-scattering compensation)
  uCloudBase: { value: 1700 },     // m，北京初夏淡积云云底约 1.5–2 km
  uCloudThick: { value: 900 },     // m，云层最大厚度（单朵云高 ≈ 半径 × 0.5–1.1）
  uCloudSigma: { value: 0.03 },   // 密度 1 时的消光系数（1/m）
  uCloudMaxDist: { value: 50000 }, // m
  uCloudWind: { value: new THREE.Vector2(6.0, -2.0) }, // m/s drift (video)
  uCloudAmbient: { value: 2.1 },
  uCloudPowder: { value: 0.6 },
  uCloudErode: { value: 1.0 },     // detail-noise erosion of the cumulus edges (higher = more ragged, structured)
  // lookdev r6：逐朵云的差异（镜头 11：同一高度、同一尺寸的平底积云读成复制粘贴的阵列）。
  // x = 半径的对数抖动（云半径乘 2^(±x)），y = 云底抬升的最大值（m，每朵云在 0..y 间取值）。默认 0 = 关闭（与 r5 完全相同）
  uCloudVar: { value: new THREE.Vector2(0, 0) },
  // ---- high cirrus / altocumulus streaks (refs 1, 3, 7): x amount, y altitude (m), z streak direction (rad)
  uCirrus: { value: new THREE.Vector3(0.12, 8500, 0.6) },
  // lookdev r6：卷云成片出现的阈值（大尺度噪声 > 此值处才有卷云；越低卷云天区越大）。默认 0.8 = r5
  uCirrusField: { value: 0.8 },
  uEnvPass: { value: 0 },
  uEnvScale: { value: 0.21 },       // IBL fill relative to the visible sky (art-directed contrast: deep shadows)
  uEnvBlue: { value: 0.1 },         // IBL bias toward the zenith blue (0 = neutral sky fill, higher = cooler shadows)
  uEnvSat: { value: 0.65 },         // IBL saturation (refs: near shadows are warm-neutral grey, not sky-blue)
  uSkyTime: { value: 0 },
  uCloudSteps: { value: 24 },
  // lookdev r4（perf 请求）：云内细步进的步长倍数。1 = 正式渲染；交互运动时可设 2–3 降精度（代替直接关云）
  uCloudFine: { value: 1.0 },
  // ---- shared by every volumetric (sky clouds, mountain banks, mist)
  uFrame: { value: 0 },                                   // sub-frame index (jitter decorrelation)
  uSunIrr: { value: new THREE.Vector3(8, 7, 6) },  // sun irradiance = colour * intensity (set by lighting)
  tCloudShape: { value: null },
  tCloudDetail: { value: null },
  uCloudReady: { value: 0 },
};

/** GLSL helpers shared by all volumetrics (needs SKY uniforms bound). */
export const CLOUD_GLSL = /* glsl */ `
#ifndef CG_CLOUD_INCLUDED
#define CG_CLOUD_INCLUDED
uniform sampler3D tCloudShape;
uniform sampler3D tCloudDetail;
uniform float uCloudReady;
uniform float uFrame;
uniform vec3 uSunIrr;
float cgRemapU(float x, float a, float b, float c, float d){ return c + (x - a) / (b - a) * (d - c); }
float cgHGp(float mu, float g){ float g2 = g * g; return (1.0 - g2) / (12.5663706 * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5)); }
// interleaved gradient noise, decorrelated per accumulated sub-frame
float cgIGN(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float cgFrameJitter(){ return fract(cgIGN(gl_FragCoord.xy) + uFrame * 0.61803398875); }
// sky light reaching cloud tops / bases (cyan-shifted: avoids lavender edges when mixed with warm sun)
uniform vec3 uZenith;
float cgSkyLevel(){ return dot(uZenith, vec3(0.2126, 0.7152, 0.0722)) / 0.263; }
vec3 cgCloudAmbTop(){ return vec3(0.40, 0.62, 1.05) * cgSkyLevel(); }
vec3 cgCloudAmbBot(){ return vec3(0.30, 0.38, 0.55) * cgSkyLevel(); }
// Light scattered toward the eye by a cloud sample.
//   odSun: optical depth toward the sun, mu: cos(view, sun), dens: local extinction-weighted density 0..1
// Multiple scattering approximated with octaves (Wrenninge 2013); powder term darkens thin edges
// seen away from the sun (Schneider 2015); returns radiance per unit (σs/σt ≈ 1).
vec3 cgCloudSun(float odSun, float mu, float dens, float powderK){
  float s = 0.0, a = 1.0, b = 1.0, c = 1.0;
  for (int k = 0; k < 4; k++) {
    float ph = mix(mix(cgHGp(mu, 0.82 * c), cgHGp(mu, -0.28 * c), 0.28), 0.0795775, float(k) * 0.3);
    s += a * exp(-odSun * b) * ph;
    a *= 0.5; b *= 0.4; c *= 0.55;
  }
  float powder = 1.0 - exp(-dens * 12.0);
  s *= mix(1.0, powder, powderK * clamp(0.6 - 0.6 * mu, 0.0, 1.0));
  return uSunIrr * s;
}
#endif
`;

/** Clear-sky gradient (no sun disk, no clouds). Needs ATMO + SKY uniforms. */
export const SKY_GLSL = /* glsl */ `
#ifndef CG_SKY_INCLUDED
#define CG_SKY_INCLUDED
uniform float uSkyFalloff;
uniform vec3 uSkyAureole;
uniform vec3 uGround;
uniform float uSunDiskMode;
uniform vec3 uSunDiskDir;
vec3 cgVisibleSunDir(){ return uSunDiskMode > 0.5 ? normalize(uSunDiskDir) : uSunDir; }
vec3 cgSkyGradient(vec3 d){
  float h = clamp(d.y, -1.0, 1.0);
  float mu = dot(d, cgVisibleSunDir());
  vec3 hor = atmoHazeInscatter(d);
  float hh = max(h, 0.0);
  // optical air mass grows quickly near the horizon: deep blue overhead, milky near the horizon
  float t = pow(1.0 - hh, uSkyFalloff);
  // the clear sky brightens a little from the zenith down to mid elevations before it pales
  vec3 zen = uZenith * (1.0 + 0.38 * (1.0 - hh));
  vec3 col = mix(zen, hor, t);
  // Rayleigh angular structure: sky is darkest/deepest ~90° from the sun, brighter on the sun side
  float ray = 0.75 * (1.0 + mu * mu);
  col *= mix(1.0, 0.9 + 0.12 * ray, 1.0 - t);
  // Mie aureole (warm) around the sun, strongest near the horizon where the light path is long
  float m = max(mu, 0.0);
  col += uSunColor * (uSkyAureole.x * pow(m, 6.0) * (0.35 + 0.65 * t) + uSkyAureole.y * pow(m, 40.0) + uSkyAureole.z * pow(m, 600.0));
  return col;
}
#endif
`;

const vert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 );
  gl_Position = p.xyww; // at the far plane
}
`;

// lookdev r4：积云密度场单独成块，天空与云影图（renderCloudShadow）共用
const CU_UNIFORMS = /* glsl */ `
uniform float uCloudCover;
uniform float uCloudScale;
uniform vec2 uCloudOffset;
uniform vec3 uCloudFar;
uniform vec2 uCloudSat;
uniform float uCloudBright;
uniform float uCloudBase;
uniform float uCloudThick;
uniform float uCloudSigma;
uniform float uCloudMaxDist;
uniform vec2 uCloudWind;
uniform float uCloudAmbient;
uniform float uCloudPowder;
uniform float uCloudErode;
uniform vec2 uCloudVar;
uniform float uSkyTime;
`;
const CU_GLSL = /* glsl */ `
// ---- 第 2 轮（lookdev）：北京初夏淡积云（cumulus humilis）
// 原 athenaion 版本用阈值化的 3D 噪声，近看成了"噪声贴片"（小、碎、边缘镂空）。改为显式的云团：
// 三套错开、旋转的格网（大朵 / 中朵 / 碎云），每格至多一朵：平底、腰部最宽、穹顶，
// 再用 Worley（花椰菜状鼓包）+ Perlin-Worley 扰动轮廓，细节噪声只轻微侵蚀边缘。
// 返回"内部度" s（以云半径为单位，> 0 在云内）；R 为该云半径，h 为点在该云中的相对高度。
vec2 gCamQ = vec2(0.0); // 机位在云图坐标中的位置（skyClouds 设置）
// 大尺度天气：有的天区云多、有的几乎晴空（按格中心取值，否则等值线会把云切出直边）
float cuCover(vec2 q){ return uCloudCover * mix(0.12, 1.7, smoothstep(0.38, 0.68, cgVfbm2(q * (1.0 / 14000.0) + 3.7, 2))); }
float cuOne(vec2 p, vec2 id, float alt, float cell, float rot, vec2 off, float seed, vec2 rr, float hk, float covK, out float R, out float h){
  R = 1.0; h = 0.0;
  vec2 pc = (id + 0.5) * cell - off;
  float cs = cos(rot), sn = sin(rot);
  vec2 pq = vec2(cs * pc.x + sn * pc.y, -sn * pc.x + cs * pc.y);
  // 离机位越远的格子越少有云：地平线附近不至于铺成一片棉絮（按格中心算，不会切出边）
  covK *= mix(1.0, uCloudFar.z, smoothstep(uCloudFar.x, uCloudFar.y, length(pq - gCamQ) * uCloudScale));
  if (cgHash12(id + seed) > covK * cuCover(pq)) return -9.0;
  vec2 hc = cgHash22(id + seed * 1.37 + 11.0);
  float hr = cgHash12(id * 1.91 + seed + 5.3);
  R = cell * mix(rr.x, rr.y, hr);
  // r6：逐朵云的尺寸与云底差异（uCloudVar = 0 时不改变任何值）
  float bo = 0.0;
  if (uCloudVar.x > 0.0 || uCloudVar.y > 0.0) {
    R = min(R * exp2(uCloudVar.x * (2.0 * cgHash12(id * 2.71 + seed + 9.1) - 1.0)), cell * 0.46);
    bo = uCloudVar.y * cgHash12(id * 3.17 + seed + 2.3);
  }
  // 中心在格内随机偏移；邻格也会被查询（2×2），所以云团可以越过格边
  vec2 c = (id + 0.5) * cell + (hc - 0.5) * max(cell - 2.2 * R, 0.0);
  float H = min(R * hk * mix(0.65, 1.3, hc.x), uCloudThick - bo);
  h = (alt - uCloudBase - bo) / H;
  vec2 d = p - c;
  float a = hc.y * 6.2831853;
  vec2 ax = vec2(cos(a), sin(a));
  float r = length(vec2(dot(d, ax) * 0.85, dot(d, vec2(-ax.y, ax.x)))) / R;
  if (h <= 0.0 || h >= 1.0) {
    // r6：云底抬升后，云下方的空层也在云层厚度内：返回保守的距离估计（以 R 计），否则粗步进会一步跨过整朵云、切出横条
    if (bo > 0.0) return -max(max(-h, h - 1.0) * H / R, r - 1.0) - 0.02;
    return -9.0;
  }
  // 平底、约 25% 高度处最宽、穹顶
  float prof = sqrt(max(1.0 - h * h, 0.0)) * mix(0.82, 1.0, smoothstep(0.0, 0.25, h));
  return prof - r;
}
float cuCell(vec2 q, float alt, float cell, float rot, vec2 off, float seed, vec2 rr, float hk, float cov,
             out float R, out float h){
  float cs = cos(rot), sn = sin(rot);
  vec2 p = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y) + off;
  vec2 g = p / cell - 0.5;
  vec2 i0 = floor(g);
  float best = -9.0; R = 1.0; h = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 id = i0 + vec2(mod(float(k), 2.0), floor(float(k) * 0.5));
    float Rk, hk_;
    float sk = cuOne(p, id, alt, cell, rot, off, seed, rr, hk, cov, Rk, hk_);
    if (sk > best) { best = sk; R = Rk; h = hk_; }
  }
  return best;
}

// 细节侵蚀强度（随距离衰减：远处细节频率接近步长，只会变成抖动噪点）
float gCloudDetail = 1.0;
float gCloudR = 1000.0; // 当前采样点所属云团的半径（细步长随之缩小，薄小的云不会抖成点阵）
// 密度 0..1；sd ≈ 到云面的有符号距离（m，> 0 在云内，用于粗步进探测）；hn = 云内相对高度
float skyDensity(vec3 p, bool detail, out float sd, out float hn){
  sd = -1e4; hn = 0.0;
  float alt = p.y;
  if (alt <= uCloudBase || alt >= uCloudBase + uCloudThick) return 0.0;
  vec2 q = (p.xz + uCloudOffset * 1000.0 + uCloudWind * uSkyTime) / uCloudScale;
  float RA, RB, RC, hA, hB, hC;
  float sA = cuCell(q, alt, 2600.0, 0.0, vec2(0.0), 1.0, vec2(0.2, 0.31), 0.8, 1.0, RA, hA);
  float sB = cuCell(q, alt, 1700.0, 0.61, vec2(530.0, 910.0), 7.0, vec2(0.18, 0.31), 0.85, 0.85, RB, hB);
  float sC = cuCell(q, alt, 760.0, 1.33, vec2(-210.0, 370.0), 13.0, vec2(0.13, 0.29), 0.75, uCloudSat.x, RC, hC);
  // 碎云离大云团越远越小（平滑收缩，不切边）：碎云成为大云旁边的卫星，而不是满天均匀的小棉球
  float sAB = max(sA, sB);
  sC -= 1.2 * (1.0 - smoothstep(-uCloudSat.y, -0.6, sAB));
  float s = sA, R = RA;
  if (sB > s) { s = sB; R = RB; }
  if (sC > s) { s = sC; R = RC; }
  // 云内相对高度按各云的"内部度"平滑加权（取最大者会在两朵云交叠处出现环境光的硬边）
  vec3 wv = smoothstep(-0.3, 0.3, vec3(sA, sB, sC)) + 1e-4;
  hn = dot(vec3(hA, hB, hC), wv) / (wv.x + wv.y + wv.z);
  sd = s * R; gCloudR = R;
  if (s < -0.45) return 0.0;
  // 鼓包：底部平整，向上越来越翻滚
  vec3 sp = vec3(q.x, alt * 1.15, q.y) * (1.0 / 1500.0);
  vec4 n = textureLod(tCloudShape, sp, 0.0);
  float bill = clamp((n.g * 0.625 + n.b * 0.25 + n.a * 0.125 - 0.6) / 0.3, 0.0, 1.0);
  float pw = clamp((n.r - 0.62) / 0.3, 0.0, 1.0);
  float lump = bill * 0.65 + pw * 0.35;
  float amp = mix(0.12, 0.6, smoothstep(0.0, 0.35, hn));
  s += (lump - 0.5) * amp;
  if (detail) {
    float n2 = textureLod(tCloudShape, sp * 2.9 + vec3(0.31, 0.17, 0.53), 0.0).g;
    s += (clamp((n2 - 0.6) / 0.3, 0.0, 1.0) - 0.5) * 0.16 * smoothstep(0.0, 0.3, hn);
  }
  sd = s * R;
  float dens = smoothstep(0.0, 0.2, s) * mix(0.55, 1.0, smoothstep(0.0, 0.5, s));
  // 底部 30 m 内略虚
  dens *= smoothstep(0.0, 30.0, alt - uCloudBase);
  if (detail && dens > 0.0) {
    vec3 dn = textureLod(tCloudDetail, vec3(q.x, alt, q.y) * (1.0 / 520.0) + vec3(0.0, uSkyTime * 0.002, 0.0), 0.0).rgb;
    float dfbm = clamp((dn.r * 0.625 + dn.g * 0.25 + dn.b * 0.125 - 0.6) / 0.3, 0.0, 1.0);
    float mod_ = mix(1.0 - dfbm, dfbm, smoothstep(0.0, 0.3, hn)); // 底部絮状、顶部鼓包
    float e = mod_ * uCloudErode * 0.3 * gCloudDetail;
    dens = clamp((dens - e) / max(1.0 - e, 1e-3), 0.0, 1.0);
  }
  return dens;
}

`;

const frag = /* glsl */ `
varying vec3 vDir;
uniform float uSunDisk;
uniform float uSunSize;
${CU_UNIFORMS}
uniform vec3 uCirrus;
uniform float uCirrusField;
uniform float uEnvPass;
uniform float uEnvScale;
uniform float uEnvBlue;
uniform float uEnvSat;
uniform float uCloudSteps;
uniform float uCloudFine;
${ATMO_GLSL}
${NOISE_GLSL}
${CLOUD_GLSL}
${SKY_GLSL}

const float RE = 6360000.0;
float raySphereFar(vec3 ro, vec3 rd, float R){
  float b = dot(ro, rd), c = dot(ro, ro) - R * R, disc = b * b - c;
  if (disc < 0.0) return -1.0;
  return -b + sqrt(disc);
}

${CU_GLSL}
float skyLightOD(vec3 p, float alt){
  float od = 0.0, ds = 30.0, t = 0.0, sd, hn;
  for (int j = 0; j < 6; j++) {
    float tt = t + ds * 0.5;
    vec3 q = p + uSunDir * tt;
    float a = alt + uSunDir.y * tt;
    od += skyDensity(vec3(q.x, a, q.z), j < 2, sd, hn) * ds;
    t += ds; ds *= 2.0;
  }
  return od * uCloudSigma;
}

// returns scattered radiance (rgb) and transmittance (a); dist = transmittance-weighted cloud distance
vec4 skyClouds(vec3 cam, vec3 rd, float steps, float jit, out float dist){
  dist = 0.0;
  vec3 ro = vec3(0.0, RE + cam.y, 0.0);
  float tIn = raySphereFar(ro, rd, RE + uCloudBase);
  float tOut = raySphereFar(ro, rd, RE + uCloudBase + uCloudThick);
  if (tIn < 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  tOut = min(tOut, uCloudMaxDist);
  if (tOut <= tIn) return vec4(0.0, 0.0, 0.0, 1.0);
  float len = tOut - tIn;
  gCamQ = (cam.xz + uCloudOffset * 1000.0 + uCloudWind * uSkyTime) / uCloudScale;
  // 粗步长有上限（云团约 0.3–2 km）：近地平线的长射线不会跨过整朵云
  float dt = clamp(len / steps, 40.0, 380.0);
  float t = tIn + dt * jit;
  float mu = dot(rd, uSunDir);
  vec3 ambTop = cgCloudAmbTop();
  vec3 ambBot = cgCloudAmbBot();
  vec3 scat = vec3(0.0);
  float T = 1.0, wsum = 0.0, dsum = 0.0;
  bool fine = false;
  float fineUntil = 0.0;
  float st = clamp(dt * 0.22, 12.0, 45.0);
  for (int i = 0; i < 260; i++) {
    if (T < 0.01 || t > tOut) break;
    vec3 rp = ro + rd * t;
    float alt = length(rp) - RE;
    vec3 p = vec3(cam.x + rd.x * t, alt, cam.z + rd.z * t);
    float sd, hn;
    gCloudDetail = 1.0 - smoothstep(3000.0, 14000.0, t);
    float dens = skyDensity(p, fine && t < 14000.0, sd, hn);
    float stc = clamp(min(st, gCloudR * 0.15), 8.0, 45.0) * max(uCloudFine, 1.0); // 在光线步进覆盖 gCloudR 之前取值
    if (!fine) {
      // 粗步进：接近云面（考虑鼓包外凸）就退半步转入细步进
      if (sd > -max(dt * 0.6, 60.0)) { fine = true; t = max(tIn, t - dt); fineUntil = t + dt * 2.5; continue; }
      t += dt; continue;
    }
    // 离开云足够远（且已细步进过至少两个粗步长）才回到粗步进，避免在云边来回振荡
    if (t > fineUntil && sd < -dt * 1.2) { fine = false; t += st; continue; }
    // 远处稀疏一些，地平线不成为一片均匀的棉絮
    dens *= mix(1.0, 0.35, smoothstep(10000.0, 36000.0, t));
    if (dens > 0.002) {
      float sigma = dens * uCloudSigma;
      float od = skyLightOD(p, alt);
      vec3 sun = cgCloudSun(od, mu, dens, uCloudPowder);
      float ao = mix(0.62, 1.0, smoothstep(0.0, 0.75, hn));
      vec3 amb = mix(ambBot, ambTop, pow(clamp(hn, 0.0, 1.0), 0.6)) * ao * uCloudAmbient;
      vec3 Ls = sun * uCloudBright + amb;
      float Ts = exp(-sigma * stc);
      float w = T * (1.0 - Ts);
      scat += Ls * w;
      dsum += t * w; wsum += w;
      T *= Ts;
    }
    t += stc;
  }
  dist = wsum > 0.0 ? dsum / wsum : tIn;
  return vec4(scat, T);
}

void main() {
  vec3 d = normalize(vDir);
  vec3 col = cgSkyGradient(d);
  // ---- thin high cirrus streaks (behind the cumulus): flat layer, anisotropic noise, lit by sun + sky
  if (uCirrus.x > 0.0 && uCloudReady > 0.5 && d.y > 0.0) {
    float tc = (uCirrus.y - cameraPosition.y) / max(d.y, 0.035);
    vec2 q = cameraPosition.xz + d.xz * tc + uCloudOffset * 1000.0 + uCloudWind * uSkyTime * 2.0;
    float ca = cos(uCirrus.z), sa = sin(uCirrus.z);
    q = vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y);
    // 第 2 轮：稀疏、低对比、纤维状的高空卷云（原来是高阈值的硬笔触）：沿风向强烈拉长的两层噪声
    vec4 n1 = textureLod(tCloudShape, vec3(q.x / 60000.0, q.y / 6000.0, 0.21), 0.0);
    vec4 n2 = textureLod(tCloudShape, vec3(q.x / 22000.0 + 0.3, q.y / 1600.0, 0.63), 0.0);
    vec4 n3 = textureLod(tCloudShape, vec3(q / 60000.0, 0.47), 0.0);
    float field = smoothstep(uCirrusField, uCirrusField + 0.15, n3.r);                        // 成片出现，其余天区晴空
    float wisp = smoothstep(0.64, 0.92, n1.g * 0.8 + n2.b * 0.2) * mix(0.7, 1.0, smoothstep(0.62, 0.88, n2.g));
    float a = wisp * field * uCirrus.x;
    a *= smoothstep(0.03, 0.2, d.y) * (1.0 - smoothstep(30000.0, 110000.0, tc));
    float muC = max(dot(d, cgVisibleSunDir()), 0.0);
    vec3 cir = atmoHazeInscatter(d) * 0.85 + uSunColor * (0.5 + 3.0 * pow(muC, 10.0));
    col = mix(col, cir, clamp(a, 0.0, 0.6));
  }
  float Tc = 1.0;
  if (uCloudReady > 0.5 && d.y > -0.02) {
    float steps = uEnvPass > 0.5 ? max(8.0, floor(uCloudSteps * 0.5)) : uCloudSteps;
    float dist;
    vec3 rd = normalize(vec3(d.x, max(d.y, 0.0005), d.z));
    vec4 c = skyClouds(cameraPosition, rd, steps, cgFrameJitter(), dist);
    if (c.a < 0.999) {
      float od = atmoHazeOD(cameraPosition.y, rd.y, dist);
      vec3 Th = exp(-od * uExtinction * 0.8);
      vec3 hz = atmoHazeInscatter(rd);
      float fadeH = smoothstep(-0.02, 0.03, d.y);
      // in the env map clouds are subdued (keeps the fill light cool and the shadows deep)
      vec3 cl = c.rgb * Th * (uEnvPass > 0.5 ? 0.3 : 1.0) + hz * (1.0 - Th) * (1.0 - c.a);
      col = mix(col, col * c.a + cl, fadeH);
      Tc = mix(1.0, c.a, fadeH);
    }
  }
  // IBL: bias toward the saturated zenith blue (cool shadows) and scale down for contrast
  if (uEnvPass > 0.5) {
    col = mix(col, uZenith * 1.25, uEnvBlue * smoothstep(0.0, 0.3, d.y)) * uEnvScale;
    col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, uEnvSat);
  }
  // ---- below the horizon: ground bounce (absolute radiance; mostly matters for the env map)
  if (d.y < 0.0) col = mix(col, uGround, smoothstep(0.0, -0.18, d.y));
  // ---- sun disk (not in the env map, the directional light handles it)
  if (uEnvPass < 0.5) {
    float mu = dot(d, cgVisibleSunDir());
    float cosR = cos(uSunSize);
    float disk = smoothstep(cosR - 0.00002, cosR + 0.00001, mu);
    col += uSunColor * uSunDisk * disk * (0.6 + 0.4 * smoothstep(cosR, 1.0, mu)) * Tc;
  }
  // r5: alpha 0 = sky in the HDR target (the grade uses the accumulated alpha as a sky mask: no local
  // contrast boost on clouds); the env pass ignores alpha
  gl_FragColor = vec4(col, uEnvPass > 0.5 ? 1.0 : 0.0);
}
`;

export function createSky() {
  const geo = new THREE.SphereGeometry(1, 64, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...ATMO, ...SKY },
    vertexShader: vert,
    fragmentShader: frag,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1e6; // after opaque geometry: only shades uncovered pixels
  mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.userData.noPatch = true;
  return mesh;
}

// ------------------------------------------------------------------------------------------
// lookdev r4：云影图。正交俯视一块以 box 为范围的地面（y = 0），每个纹素沿太阳方向穿过积云层积分光学厚度，
// 存直射光透射率 T（R 通道）。与天空里看到的云是同一个密度场（同 uCloudOffset / 风 / 机位远处少云），
// 所以云影落在它的云正下方（沿太阳方向）。材质端在 atmosphere.js 的 cgCloudShadow() 里查。确定性：无抖动。
const SHADOW_FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec4 uBox;     // 中心 x、z，边长，未用
uniform vec3 uSunD;    // 指向太阳
uniform vec3 uCamPos;
${CU_UNIFORMS}
${NOISE_GLSL}
${CLOUD_GLSL}
${CU_GLSL}
void main(){
  vec2 g = uBox.xy + (vUv - 0.5) * uBox.z;
  gCamQ = (uCamPos.xz + uCloudOffset * 1000.0 + uCloudWind * uSkyTime) / uCloudScale;
  float sy = max(uSunD.y, 0.05);
  float t0 = uCloudBase / sy, t1 = (uCloudBase + uCloudThick) / sy;
  const int N = 28;
  float dt = (t1 - t0) / float(N);
  float od = 0.0;
  for (int i = 0; i < N; i++) {
    vec3 p = vec3(g.x, 0.0, g.y) + uSunD * (t0 + (float(i) + 0.5) * dt);
    float sd, hn;
    od += skyDensity(p, false, sd, hn) * dt;
  }
  float T = exp(-od * uCloudSigma);
  gl_FragColor = vec4(T, T, T, 1.0);
}
`;
let shadowMat = null, shadowQuad = null;
/**
 * 渲染云影图到 rt（2D、RGBA8、线性过滤）。box = [中心 x, 中心 z, 边长]（m），camPos / sunDir 为 THREE.Vector3。
 * 调用方负责在需要时（太阳、云参数、机位变了）才调用；本函数保存并恢复渲染目标。
 */
export function renderCloudShadow(renderer, rt, box, camPos, sunDir) {
  if (!shadowMat) {
    shadowMat = new THREE.ShaderMaterial({
      uniforms: { ...SKY, uBox: { value: new THREE.Vector4() }, uSunD: { value: new THREE.Vector3() }, uCamPos: { value: new THREE.Vector3() } },
      vertexShader: GEN_VERT, fragmentShader: SHADOW_FRAG, depthTest: false, depthWrite: false,
    });
    shadowQuad = new FullScreenQuad(shadowMat);
  }
  const U = shadowMat.uniforms;
  U.uBox.value.set(box[0], box[1], box[2], 0);
  U.uSunD.value.copy(sunDir).normalize();
  U.uCamPos.value.copy(camPos);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  shadowQuad.render(renderer);
  renderer.setRenderTarget(prev);
}

// ------------------------------------------------------------------------------------------
// Tileable 3D noise generation (GPU, once)
const GEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }
`;
const GEN_FRAG = /* glsl */ `
varying vec2 vUv;
uniform float uZ;
uniform float uMode; // 0 shape, 1 detail
vec3 h33(vec3 p){
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453123);
}
// tileable gradient noise, period = freq (integer lattice)
float gnoise(vec3 x, float freq){
  vec3 p = floor(x), w = fract(x);
  vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0);
  vec3 ga = h33(mod(p + vec3(0,0,0), freq)) * 2.0 - 1.0;
  vec3 gb = h33(mod(p + vec3(1,0,0), freq)) * 2.0 - 1.0;
  vec3 gc = h33(mod(p + vec3(0,1,0), freq)) * 2.0 - 1.0;
  vec3 gd = h33(mod(p + vec3(1,1,0), freq)) * 2.0 - 1.0;
  vec3 ge = h33(mod(p + vec3(0,0,1), freq)) * 2.0 - 1.0;
  vec3 gf = h33(mod(p + vec3(1,0,1), freq)) * 2.0 - 1.0;
  vec3 gg = h33(mod(p + vec3(0,1,1), freq)) * 2.0 - 1.0;
  vec3 gh = h33(mod(p + vec3(1,1,1), freq)) * 2.0 - 1.0;
  float va = dot(ga, w - vec3(0,0,0)), vb = dot(gb, w - vec3(1,0,0)), vc = dot(gc, w - vec3(0,1,0)), vd = dot(gd, w - vec3(1,1,0));
  float ve = dot(ge, w - vec3(0,0,1)), vf = dot(gf, w - vec3(1,0,1)), vg = dot(gg, w - vec3(0,1,1)), vh = dot(gh, w - vec3(1,1,1));
  return va + u.x * (vb - va) + u.y * (vc - va) + u.z * (ve - va) + u.x * u.y * (va - vb - vc + vd)
       + u.y * u.z * (va - vc - ve + vg) + u.z * u.x * (va - vb - ve + vf) + u.x * u.y * u.z * (-va + vb + vc - vd + ve - vf - vg + vh);
}
float worley(vec3 uv, float freq){
  vec3 id = floor(uv), p = fract(uv);
  float minD = 10000.0;
  for (float x = -1.0; x <= 1.0; x++) for (float y = -1.0; y <= 1.0; y++) for (float z = -1.0; z <= 1.0; z++) {
    vec3 off = vec3(x, y, z);
    vec3 h = h33(mod(id + off, vec3(freq))) * 0.5 + 0.5;
    h += off;
    vec3 d = p - h;
    minD = min(minD, dot(d, d));
  }
  return 1.0 - minD; // inverted
}
float perlinfbm(vec3 p, float freq, int octaves){
  float G = exp2(-0.85), amp = 1.0, noise = 0.0;
  for (int i = 0; i < 8; ++i) {
    if (i >= octaves) break;
    noise += amp * gnoise(p * freq, freq);
    freq *= 2.0; amp *= G;
  }
  return noise;
}
float worleyFbm(vec3 p, float freq){
  return worley(p * freq, freq) * 0.625 + worley(p * freq * 2.0, freq * 2.0) * 0.25 + worley(p * freq * 4.0, freq * 4.0) * 0.125;
}
float remap(float x, float a, float b, float c, float d){ return (((x - a) / (b - a)) * (d - c)) + c; }
void main(){
  vec3 p = vec3(vUv, uZ);
  vec4 col;
  if (uMode < 0.5) {
    float freq = 4.0;
    float pfbm = mix(1.0, perlinfbm(p, 4.0, 7), 0.5);
    pfbm = abs(pfbm * 2.0 - 1.0); // billowy
    col.g = worleyFbm(p, freq);
    col.b = worleyFbm(p, freq * 2.0);
    col.a = worleyFbm(p, freq * 4.0);
    col.r = remap(pfbm, 0.0, 1.0, col.g, 1.0); // perlin-worley
  } else {
    float freq = 2.0;
    col.r = worleyFbm(p, freq);
    col.g = worleyFbm(p, freq * 2.0);
    col.b = worleyFbm(p, freq * 4.0);
    col.a = 1.0;
  }
  gl_FragColor = clamp(col, 0.0, 1.0);
}
`;

function make3D(n) {
  const rt = new THREE.WebGL3DRenderTarget(n, n, n, {
    format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
  });
  const t = rt.texture;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return rt;
}

/** Generate the cloud noise textures (idempotent). Needs a renderer; call outside of render(). */
export function ensureCloudTextures(renderer) {
  if (SKY.uCloudReady.value > 0.5) return;
  const t0 = performance.now();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uZ: { value: 0 }, uMode: { value: 0 } },
    vertexShader: GEN_VERT, fragmentShader: GEN_FRAG, depthTest: false, depthWrite: false,
  });
  const quad = new FullScreenQuad(mat);
  const prev = renderer.getRenderTarget();
  // r5: detail 32³ → 64³ (the trilinear 32³ worley read as blocky, cut-out cloud edges)
  const shape = make3D(128), detail = make3D(64);
  for (const [rt, n, mode] of [[shape, 128, 0], [detail, 64, 1]]) {
    mat.uniforms.uMode.value = mode;
    for (let z = 0; z < n; z++) {
      mat.uniforms.uZ.value = (z + 0.5) / n;
      renderer.setRenderTarget(rt, z);
      quad.render(renderer);
    }
  }
  renderer.setRenderTarget(prev);
  quad.dispose(); mat.dispose();
  SKY.tCloudShape.value = shape.texture;
  SKY.tCloudDetail.value = detail.texture;
  SKY.uCloudReady.value = 1;
  console.log(`[sky] cloud noise generated in ${Math.round(performance.now() - t0)} ms`);
}
