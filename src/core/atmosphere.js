// Aerial perspective + height fog shared by every material.
//
// We replace three.js' fog chunks so ANY built-in material (with fog: true, the default) gets
// physically-motivated atmosphere: chromatic extinction (distant things turn blue-grey), sun-
// directional in-scatter (Mie glow toward the sun) and a low valley mist layer.
//
// Uniform objects in ATMO are shared by reference: engine.patchMaterial() injects them into every
// material's shader, so changing ATMO.uX.value updates all materials at once.
// Custom ShaderMaterials: add `...atmoUniforms()` to uniforms, include ATMO_GLSL in the fragment
// shader and call `col = atmoApply(col, worldPos);`.
import * as THREE from 'three';

/** engine 在 applyShot 时用 clone()/copy() 快照与还原 ATMO 的默认值；纹理不能被克隆或覆盖，这里让二者成为空操作 */
export function stableTexture(t) {
  t.clone = function () { return this; };
  t.copy = function () { return this; };
  return t;
}

export const ATMO = {
  uSunDir: { value: new THREE.Vector3(-0.7, 0.35, 0.6).normalize() }, // direction TOWARD the sun
  uSunColor: { value: new THREE.Color(1.0, 0.86, 0.68) },             // sun radiance tint used for in-scatter
  // haze: x = density at base height (1/m), y = scale height (m), z = base height (m)
  uHaze: { value: new THREE.Vector3(0.00001, 1600, 0) },  // r4: 0.000007 → 0.00001 (+ uHazeLow for the mid-ground; more veiled the snow range); r2: lowered (mountains agent test w4_s9_h2m: crisp blue-grey range, ref 9)
  // far haze (art-directed): extra optical depth (dist / y)^2 * x — keeps 2-15 km crisp, fades the far horizon
  uHazeFar: { value: new THREE.Vector2(0.32, 15000) },  // 11-18 km ranges stay readable blue-grey (refs), not a white veil
  // r4: low aerial-perspective layer (density 1/m at y = 0, scale height m): separates fore / mid / background
  // (city, terraces, foothills at 0.3-3 km) without veiling the high snow
  uHazeLow: { value: new THREE.Vector2(0.000022, 300) },
  // lookdev r4：园外平原的空气透视（俯瞰镜头 1–5、11）。x = 密度（1/m），y = 起始距离（m，此距离内不加），
  // z = 渐入距离（m），w = 标高（m，按射线中点高度衰减）；有效路程在约 4 km 处饱和。1–3 km 的田块与散树压低对比、退成灰蓝，
  // 近中景（< y）不受影响。默认 0 = 关闭。
  uHazePlain: { value: new THREE.Vector4(0, 700, 900, 450) },
  // lookdev r4：积云在地面投下的云影。x = 强度（0 关闭，1 = 云下直射光按云的透射率全部遮掉），
  // 云影图由 lighting.js 按镜头渲染（sky.js renderCloudShadow），见 CLOUD_SHADOW。
  uCloudShadow: { value: 0.0 },
  tCloudShadow: { value: stableTexture(Object.assign(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1), { needsUpdate: true })) },
  uCloudShadowBox: { value: new THREE.Vector4(0, 0, 0, 0) },
  // lookdev r6：云影随距离变强（镜头 11：近景树冠只受很弱的云影，远处西山落下成片云影、显出山形与远近）。
  // x = 远处强度（< 0 关闭，此时全程用 uCloudShadow），y/z = 由 uCloudShadow 过渡到 x 的起止距离（m，到机位）。
  uCloudShadowFar: { value: new THREE.Vector3(-1, 3000, 9000) },
  // lookdev r6：云影图覆盖范围（只在 CPU 端用，lighting.js 读取）：x = 边长（m），y = 中心在视线前方的距离（m）
  uCloudShadowRange: { value: new THREE.Vector2(14000, 5000) },
  // 远景树冠补偿（vegetation 的 foliage 材质读取；地形林地树冠纹理同步）：x = 反照率增益（距离权重 1 处 ×(1+x)），
  // y/z = 渐入起止距离（m），w = 远处冠内 AO 放松比例。远处的 L2/L3 叶团与 billboard 没有近景叶片卡片的受光梢，
  // 冠内 AO、背光面与远级联阴影叠在一起，平均下来比同树近看暗得多（镜头 11 读成黑块）；按距离把它补回来。
  uFolFar: { value: new THREE.Vector4(0.3, 700, 2500, 0.5) },
  uHazeColor: { value: new THREE.Color(1.28, 1.55, 2.0) },           // ambient sky in-scatter (pale horizon, refs ≈ #dfe3e8)
  uExtinction: { value: new THREE.Vector3(0.62, 0.85, 1.25) },        // per-channel extinction weights (rayleigh-ish)
  // mist: low, dense, white layer (valleys, waterfalls, lagoon)
  uMist: { value: new THREE.Vector3(0.00016, 16, 0) },
  uMistColor: { value: new THREE.Color(1.35, 1.45, 1.6) },
  // lookdev r5：远处水雾（镜头 4：ref4 远岸是一片水雾）。x = 密度（1/m），y = 起始距离（m，此距离内不加），
  // z = 渐入距离（m），w = 标高（m，按射线中点高度衰减：贴水面浓、高处淡）。用 uMistColor 的近中性白，
  // 消光不分通道（不像 uHazePlain 那样把远岸染成冰蓝）。默认 0 = 关闭。
  uMistFar: { value: new THREE.Vector4(0, 350, 300, 60) },
  // x = Mie g, y = sun glow strength in haze, z = sun glow strength in mist
  uMie: { value: new THREE.Vector3(0.76, 0.55, 0.8) },
  uAtmoTime: { value: 0 },
  uAtmoEnabled: { value: 1 },
};

export function atmoUniforms() { return { ...ATMO }; }

export const ATMO_GLSL = /* glsl */ `
#ifndef CG_ATMO_INCLUDED
#define CG_ATMO_INCLUDED
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uHaze;
uniform vec2 uHazeFar;
uniform vec2 uHazeLow;
uniform vec4 uHazePlain;
uniform vec4 uFolFar;
uniform vec3 uHazeColor;
uniform vec3 uExtinction;
uniform vec3 uMist;
uniform vec3 uMistColor;
uniform vec4 uMistFar;
uniform vec3 uMie;
uniform float uAtmoTime;
uniform float uAtmoEnabled;

// Optical depth of an exponential height-density layer along a ray.
float atmoOD(float y0, float dy, float dist, float dens, float H, float h0){
  float a = dens * exp(clamp(-(y0 - h0) / H, -60.0, 60.0));
  float k = dy * dist / H;
  float f = abs(k) > 1e-3 ? (1.0 - exp(-clamp(k, -60.0, 60.0))) / k : 1.0 - 0.5 * k;
  return a * dist * f;
}
float atmoHG(float mu, float g){
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5));
}
// Colour the haze adds when looking along dir (also used by the sky at the horizon).
vec3 atmoHazeInscatter(vec3 dir){
  float mu = dot(dir, uSunDir);
  float ph = atmoHG(mu, uMie.x) * 4.0 * 3.14159265; // normalised so isotropic ≈ 1
  return uHazeColor + uSunColor * uMie.y * ph * 0.25;
}
vec3 atmoMistInscatter(vec3 dir){
  float mu = dot(dir, uSunDir);
  float ph = atmoHG(mu, 0.6) * 4.0 * 3.14159265;
  return uMistColor + uSunColor * uMie.z * ph * 0.2;
}
// haze optical depth (exponential layer + far-distance term)
float atmoHazeOD(float y0, float dy, float dist){
  float f = dist / uHazeFar.y;
  float ym = max(y0 + dy * dist * 0.5, 0.0);
  float od = atmoOD(y0, dy, dist, uHaze.x, uHaze.y, uHaze.z) + atmoOD(y0, dy, dist, uHazeLow.x, uHazeLow.y, 0.0) + uHazeFar.x * f * f * exp(-ym / 2500.0);
  // lookdev r4：平原远景霾——超过起始距离的那段路程才计入，按射线中点高度衰减（天空、云不受影响：中点高）
  if (uHazePlain.x > 0.0) {
    float e = max(dist - uHazePlain.y, 0.0);
    e = e * e / (e + uHazePlain.z);   // 平滑渐入（不出现一条起始线）
    e = e * 4000.0 / (e + 4000.0);     // 饱和：远山（> 5 km）只多一层固定的薄霾，层次交给 uHazeFar
    od += uHazePlain.x * e * exp(-ym / uHazePlain.w);
  }
  return od;
}
// 雾的光学厚度：x = 霾（再乘 uExtinction 分通道），y = 雾（不分通道）
vec2 atmoODs(vec3 camPos, vec3 dir, float dist){
  float tH = atmoHazeOD(camPos.y, dir.y, dist);
  float tM = atmoOD(camPos.y, dir.y, dist, uMist.x, uMist.y, uMist.z);
  // lookdev r5：远处水雾（只计超过起始距离的那段路程，平滑渐入，按射线中点高度衰减）
  if (uMistFar.x > 0.0) {
    float e = max(dist - uMistFar.y, 0.0);
    e = e * e / (e + uMistFar.z);
    tM += uMistFar.x * e * exp(-max(camPos.y + dir.y * dist * 0.5, 0.0) / uMistFar.w);
  }
  return vec2(tH, tM);
}
// lookdev r6：大气透射率（亮度加权的标量）。给"乘法混合"的贴花（如岸边湿痕）用：
// 它们乘在已经加过雾的颜色上，远处会在雾里留下一道黑线；按 mix(vec3(1.0), m, atmoTransmit(cameraPosition, wp)) 淡出。
float atmoTransmit(vec3 camPos, vec3 wp){
  if (uAtmoEnabled < 0.5) return 1.0;
  vec3 V = wp - camPos;
  float dist = length(V);
  vec2 od = atmoODs(camPos, V / max(dist, 1e-4), dist);
  return dot(exp(-od.x * uExtinction), vec3(0.2126, 0.7152, 0.0722)) * exp(-od.y);
}
vec3 atmoApplyFrom(vec3 col, vec3 camPos, vec3 wp){
  if (uAtmoEnabled < 0.5) return col;
  vec3 V = wp - camPos;
  float dist = length(V);
  vec3 dir = V / max(dist, 1e-4);
  vec2 od = atmoODs(camPos, dir, dist);
  vec3 TH = exp(-od.x * uExtinction);
  float TM = exp(-od.y);
  col = col * TH + atmoHazeInscatter(dir) * (1.0 - TH);
  col = col * TM + atmoMistInscatter(dir) * (1.0 - TM);
  return col;
}
vec3 atmoApply(vec3 col, vec3 wp){ return atmoApplyFrom(col, cameraPosition, wp); }
#endif
`;

const FOG_PARS_VERTEX = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vAtmoWorldPos;
#endif
`;
const FOG_VERTEX = /* glsl */ `
#ifdef USE_FOG
  {
    vec4 atmoWP = vec4( transformed, 1.0 );
    #ifdef USE_BATCHING
      atmoWP = batchingMatrix * atmoWP;
    #endif
    #ifdef USE_INSTANCING
      atmoWP = instanceMatrix * atmoWP;
    #endif
    vAtmoWorldPos = ( modelMatrix * atmoWP ).xyz;
  }
#endif
`;
const FOG_PARS_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vAtmoWorldPos;
  ${ATMO_GLSL}
#endif
`;
const FOG_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = atmoApply( gl_FragColor.rgb, vAtmoWorldPos );
#endif
`;

// lookdev r4：云影。注入到 getDirectionalLightInfo（lights_pars_begin），只对引擎打过补丁的受光材质
// （USE_CSM + USE_FOG，fog 片段里已有 vAtmoWorldPos 与 uSunDir）生效：把世界点沿太阳方向投到 y = 0，
// 在云影图里查直射光透射率。云影图（tCloudShadow）与覆盖范围（uCloudShadowBox：中心 x/z、1/边长、有效）
// 由 lighting.js 设置；它们放在 CLOUD_SHADOW 里，engine.patchMaterial 经 ATMO 一并注入（见 installAtmosphere）。
const CLOUD_SHADOW_GLSL = /* glsl */ `
#if defined( USE_CSM ) && defined( USE_FOG )
uniform sampler2D tCloudShadow;
uniform vec4 uCloudShadowBox;
uniform float uCloudShadow;
uniform vec3 uCloudShadowFar;
float cgCloudShadow(){
  if ((uCloudShadow <= 0.0 && uCloudShadowFar.x <= 0.0) || uCloudShadowBox.w < 0.5) return 1.0;
  vec3 p = vAtmoWorldPos;
  // r6：强度随到机位的距离由 uCloudShadow 过渡到 uCloudShadowFar.x
  float k = uCloudShadowFar.x < 0.0 ? uCloudShadow
          : mix(uCloudShadow, uCloudShadowFar.x, smoothstep(uCloudShadowFar.y, uCloudShadowFar.z, distance(p, cameraPosition)));
  if (k <= 0.0) return 1.0;
  vec2 g = p.xz - uSunDir.xz * (p.y / max(uSunDir.y, 0.05));
  vec2 uv = (g - uCloudShadowBox.xy) * uCloudShadowBox.z + 0.5;
  vec2 e = min(uv, 1.0 - uv);
  float edge = smoothstep(0.0, 0.06, min(e.x, e.y));
  if (edge <= 0.0) return 1.0;
  float T = texture2D(tCloudShadow, uv).r;
  return mix(1.0, T, k * edge);
}
#else
float cgCloudShadow(){ return 1.0; }
#endif
`;

let installed = false;
/** Replace three's fog chunks globally and enable fog on the scene. */
export function installAtmosphere(scene) {
  if (!installed) {
    THREE.ShaderChunk.fog_pars_vertex = FOG_PARS_VERTEX;
    THREE.ShaderChunk.fog_vertex = FOG_VERTEX;
    THREE.ShaderChunk.fog_pars_fragment = FOG_PARS_FRAGMENT;
    THREE.ShaderChunk.fog_fragment = FOG_FRAGMENT;
    installed = true;
  }
  // a Fog instance is only needed so three defines USE_FOG; its values are unused.
  scene.fog = new THREE.Fog(0xffffff, 1, 2);
}

/**
 * lookdev r4：云影注入（直射光颜色乘以云的透射率）。CSM 插件在构造时会整体替换 lights_pars_begin，
 * 所以由 lighting.js 在 new CSM() 之后调用。幂等。
 */
export function installCloudShadowChunk() {
  const lp = THREE.ShaderChunk.lights_pars_begin;
  if (lp.includes('cgCloudShadow')) return;
  const key = 'light.color = directionalLight.color;';
  if (!lp.includes(key)) { console.warn('[atmosphere] lights_pars_begin changed: cloud shadows disabled'); return; }
  THREE.ShaderChunk.lights_pars_begin = CLOUD_SHADOW_GLSL + lp.replace(key, 'light.color = directionalLight.color * cgCloudShadow();');
}

/** Set the sun direction (vector pointing toward the sun). */
export function setAtmoSun(dir) { ATMO.uSunDir.value.copy(dir).normalize(); }
