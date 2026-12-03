// 水生植物：荷叶（浮叶 + 立叶）、荷花（盛开 + 花苞）、芦苇、菖蒲。全部实例化。
// 时令：初夏（5 月下旬）——荷叶已出水成片，荷花零星初开、花苞多；芦苇青绿未抽穗；菖蒲剑叶挺立。
//
//   buildAquaticPlants(engine, { depthAt, sdf, level }) → { group, cullByFootprints(), stats, update(t) }
//   depthAt(x,z)：水深（> 0 为水下），sdf(x,z)：waterSDF。
import * as THREE from 'three';
import { proceduralMaterial } from '../core/materials.js';
import { noiseA, noiseC, smoothstep, clamp } from '../core/noise.js';
import { SHOTS } from '../world/shots.js';

// ------------------------------------------------------------------ 荷花分布（成片的区域）
// [x, z, 半径, 强度]：后湖、前湖、福海湖湾、长春园水面
export const LOTUS_PATCHES = [
  // 后湖：西岸、东北湾、西南（九州清晏岛北侧两翼），中轴留出水面倒影
  [-82, 15, 34, 1], [-70, -45, 26, 0.9], [72, -48, 30, 1], [86, 30, 24, 0.8], [-58, 70, 22, 0.9], [55, 72, 20, 0.85],
  // 前湖：两翼
  [-70, 300, 34, 1], [72, 298, 30, 1], [-20, 332, 16, 0.7],
  // 福海：四角湖湾 + 蓬岛瑶台附近两小片
  [620, 120, 60, 1], [1010, 115, 55, 1], [640, -250, 50, 0.9], [1000, -240, 45, 0.9], [740, 20, 18, 0.7], [905, -120, 16, 0.6],
  [820, 150, 30, 0.7],
  // 长春园湖
  [1420, -300, 34, 0.9], [1620, -190, 40, 1], [1850, -190, 30, 0.8],
  // 前湖-后湖河道一段
  [-148, 140, 14, 0.8],
];

// r5：荷叶团块边缘自然化——每片按自身角度拉长（1.0–1.6 倍）、更大的域扭曲（外缘分出小团）、
// 团内有几处露水的空隙、边缘一圈逐渐稀疏，不再是一块圆形贴片
const LOTUS_FORM = LOTUS_PATCHES.map((_, i) => { const a = i * 2.399 + 0.7; return [Math.cos(a), Math.sin(a), 1.0 + 0.35 * (0.5 + 0.5 * Math.sin(i * 1.73 + 0.4))]; });
function lotusWeight(x, z) {
  let w = 0;
  for (let i = 0; i < LOTUS_PATCHES.length; i++) {
    const [cx, cz, r, s] = LOTUS_PATCHES[i];
    const dx = x - cx, dz = z - cz;
    if (Math.abs(dx) > r * 2.1 || Math.abs(dz) > r * 2.1) continue;
    const [ca, sa, st] = LOTUS_FORM[i];
    const d = Math.hypot((dx * ca + dz * sa) / st, (-dx * sa + dz * ca) * Math.sqrt(st)) / r;
    if (d > 2.0) continue;
    const warp = 0.42 * noiseA.fbm2(x / 21 + i * 3.1, z / 21, 3) + 0.16 * noiseC.noise2(x / 7.5 - i, z / 7.5 + 2.3);
    let v = s * (1 - smoothstep(0.4, 1.05, d + warp));
    // 团内露水的空隙（5–10 m）
    v *= 1 - 0.75 * smoothstep(0.35, 0.65, noiseC.noise2(x / 11 + 5.7 + i, z / 11 - 1.3)) * smoothstep(0.25, 0.6, 1.1 - d);
    w = Math.max(w, v);
  }
  return w;
}


// 镜头 1–5 的机位（LOD 用；取 xz）
const SHOT_CAMS = SHOTS.filter((s) => s.id <= 5).map((s) => [s.pos[0], s.pos[2]]);
// r6（perf 请求）：除鸟瞰（11）外所有机位；离它们都 > FAR_D 的立叶/苇丛只在鸟瞰里出现（≥ 600 m 外、
// 4K 下一片叶约 2 px），换用低模几何
const NEAR_CAMS = SHOTS.filter((s) => s.id !== 11).map((s) => [s.pos[0], s.pos[2]]);
const FAR_D = 420;
const isFar = (it) => NEAR_CAMS.every(([cx, cz]) => Math.hypot(it.x - cx, it.z - cz) > FAR_D);

/** 荷花遮罩：lotusWeight × 水深条件，2 m 栅格；返回 { tex, bounds, sample } */
export function buildLotusMask(depthAt, cell = 2) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const [cx, cz, r] of LOTUS_PATCHES) { x0 = Math.min(x0, cx - r * 2.2); z0 = Math.min(z0, cz - r * 2.2); x1 = Math.max(x1, cx + r * 2.2); z1 = Math.max(z1, cz + r * 2.2); }
  const W = Math.ceil((x1 - x0) / cell), H = Math.ceil((z1 - z0) / cell);
  x1 = x0 + W * cell; z1 = z0 + H * cell;
  const f = new Float32Array(W * H), u8 = new Uint8Array(W * H);
  for (const [cx, cz, r] of LOTUS_PATCHES) {
    const i0 = Math.max(0, Math.floor((cx - r * 2.1 - x0) / cell)), i1 = Math.min(W - 1, Math.ceil((cx + r * 2.1 - x0) / cell));
    const j0 = Math.max(0, Math.floor((cz - r * 2.1 - z0) / cell)), j1 = Math.min(H - 1, Math.ceil((cz + r * 2.1 - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * W + i;
      if (f[k] > 0) continue;
      const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
      const w = lotusWeight(x, z) * smoothstep(0.3, 0.7, depthAt(x, z));
      f[k] = w > 0 ? w : -1;
    }
  }
  for (let k = 0; k < f.length; k++) { if (f[k] < 0) f[k] = 0; u8[k] = Math.round(clamp(f[k], 0, 1) * 255); }
  const tex = new THREE.DataTexture(u8, W, H, THREE.RedFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  const bounds = [x0, z0, x1, z1];
  function sample(x, z) {
    const fx = (x - x0) / cell - 0.5, fz = (z - z0) / cell - 0.5;
    if (fx < 0 || fz < 0 || fx > W - 1 || fz > H - 1) return 0;
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const i1 = Math.min(W - 1, i + 1), j1 = Math.min(H - 1, j + 1);
    return (f[j * W + i] * (1 - tx) + f[j * W + i1] * tx) * (1 - tz) + (f[j1 * W + i] * (1 - tx) + f[j1 * W + i1] * tx) * tz;
  }
  return { tex, bounds, sample, W, H };
}

// ------------------------------------------------------------------ 几何
/** 荷叶：盾状圆叶（叶柄着生在中心），cup = 叶缘上翘，wave = 叶缘波状 */
function leafGeometry({ segs = 20, rings = 4, cup = 0.05, wave = 0.03, rimUp = 0.04, center = -0.02 }) {
  const pos = [], uv = [], idx = [];
  pos.push(0, center, 0); uv.push(0, 0);
  for (let r = 1; r <= rings; r++) {
    const t = r / rings;
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const rr = t * (1 + 0.035 * Math.sin(a * 3 + 1.1) + 0.02 * Math.sin(a * 7 + 0.4));
      const y = center * (1 - t) + cup * t * t + rimUp * smoothstep(0.75, 1, t) + wave * t * t * t * Math.sin(a * 7 + 0.6 * Math.sin(a * 3));
      pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
      uv.push(t, s / segs);
    }
  }
  for (let s = 0; s < segs; s++) idx.push(0, 1 + ((s + 1) % segs), 1 + s);
  for (let r = 1; r < rings; r++) {
    const a0 = 1 + (r - 1) * segs, a1 = 1 + r * segs;
    for (let s = 0; s < segs; s++) {
      const s1 = (s + 1) % segs;
      idx.push(a0 + s, a0 + s1, a1 + s, a0 + s1, a1 + s1, a1 + s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 荷花：两到三轮勺形花瓣 + 莲蓬。open = 0（花苞）… 1（盛开）。aPet.x = 花瓣基部→尖，aPet.y = 1 莲蓬 */
function flowerGeometry(open = 1, detail = 1) {
  const pos = [], pet = [], idx = [];
  const nu = detail >= 1 ? 4 : 3, nv = 2;
  const rings = [
    { n: 6, len: 0.13, tilt: 0.95 - 0.55 * open, rot: 0 },
    { n: 6, len: 0.12, tilt: 1.15 - 0.45 * open, rot: Math.PI / 6 },
    ...(open > 0.5 ? [{ n: 5, len: 0.09, tilt: 1.32 - 0.25 * open, rot: 0.3 }] : []),
  ];
  for (const R of rings) {
    for (let p = 0; p < R.n; p++) {
      const az = R.rot + (p / R.n) * Math.PI * 2 + 0.12 * Math.sin(p * 2.7);
      const ca = Math.cos(az), sa = Math.sin(az);
      const base = pos.length / 3;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        // 花瓣沿长度方向：先外展后内收（勺形），长度方向与竖直夹角 tilt
        const tilt = R.tilt * (1 - 0.35 * u * u) * (open > 0.5 ? 1 : 1 - 0.5 * u);
        const along = u * R.len;
        const rad = 0.012 + Math.sin(tilt) * along, up = Math.cos(tilt) * along * (1.0) + 0.01;
        const w = R.len * 0.42 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.08)), 0.7) * (1 - 0.6 * u * u * u);
        for (let j = 0; j <= nv; j++) {
          const v = j / nv * 2 - 1;
          const cupIn = (1 - v * v) * w * 0.35;             // 横向内凹
          const lx = rad - cupIn * 0.4, ly = up + cupIn * 0.25 * Math.sin(tilt);
          const lt = v * w;
          pos.push(ca * lx - sa * lt, ly, sa * lx + ca * lt);
          pet.push(u, 0);
        }
      }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = base + i * (nv + 1) + j, b = a + nv + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  if (open > 0.5) {
    // 莲蓬：倒圆锥台，顶面平
    const base = pos.length / 3, n = 10, r0 = 0.012, r1 = 0.032, h0 = 0.02, h1 = 0.055;
    for (let s = 0; s < n; s++) {
      const a = (s / n) * Math.PI * 2;
      pos.push(Math.cos(a) * r0, h0, Math.sin(a) * r0); pet.push(0, 1);
      pos.push(Math.cos(a) * r1, h1, Math.sin(a) * r1); pet.push(1, 1);
    }
    pos.push(0, h1 + 0.004, 0); pet.push(1, 1);
    const c = base + n * 2;
    for (let s = 0; s < n; s++) {
      const s1 = (s + 1) % n;
      idx.push(base + s * 2, base + s1 * 2, base + s * 2 + 1, base + s1 * 2, base + s1 * 2 + 1, base + s * 2 + 1);
      idx.push(base + s * 2 + 1, base + s1 * 2 + 1, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPet', new THREE.Float32BufferAttribute(pet, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 草本丛（芦苇/菖蒲）：一丛 n 片叶，aBl.x = 叶基→叶尖，aBl.y = 每片叶随机数 */
function bladeClumpGeometry(rng, { n = 24, hMin = 1.6, hMax = 2.8, width = 0.022, spread = 0.35, lean = 0.35, segs = 5, stalks = 0, fan = false }) {
  const pos = [], nrm = [], bl = [], idx = [];
  const total = n + stalks;
  const fanDir = rng() * Math.PI * 2;
  for (let b = 0; b < total; b++) {
    const isStalk = b >= n;
    const r = Math.sqrt(rng()) * spread, a = rng() * Math.PI * 2;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const h = (hMin + (hMax - hMin) * rng()) * (isStalk ? 1.12 : 1);
    // 菖蒲：叶片在一个平面里扇形展开；芦苇：各向外倾
    const dirA = fan ? fanDir + (rng() < 0.5 ? 0 : Math.PI) : a + (rng() - 0.5) * 1.2;
    const lk = isStalk ? lean * 0.15 : lean * (0.3 + 0.9 * rng()) * (fan ? 0.6 + 0.8 * Math.abs(rng() - 0.5) : 1);
    const dx = Math.cos(dirA), dz = Math.sin(dirA);
    const sideX = -dz, sideZ = dx;
    const w0 = width * (isStalk ? 0.45 : 0.7 + 0.6 * rng());
    const twist = (rng() - 0.5) * 0.8;
    const rnd = rng();
    const base = pos.length / 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      // 弯曲：外倾量随高度二次增长（叶尖下垂一些）
      const out = lk * h * t * t * (fan ? 0.6 : 1);
      const y = h * t * (1 - 0.18 * lk * t * t);
      const cx = bx + dx * out, cz = bz + dz * out;
      const w = w0 * (fan ? (1 - Math.pow(t, 3)) : (1 - 0.85 * t)) * (isStalk ? 1 : 1);
      const tw = twist * t;
      const sx = sideX * Math.cos(tw) + dx * Math.sin(tw) * 0.3, sz = sideZ * Math.cos(tw) + dz * Math.sin(tw) * 0.3;
      pos.push(cx - sx * w, y, cz - sz * w, cx + sx * w, y, cz + sz * w);
      // 法线偏上 + 外（体积感光照，不分正反面）
      const nx = dx * 0.6, nz = dz * 0.6, ny = 0.8;
      nrm.push(nx, ny, nz, nx, ny, nz);
      bl.push(t, rnd, t, rnd);
    }
    for (let s = 0; s < segs; s++) {
      const a0 = base + s * 2;
      idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aBl', new THREE.Float32BufferAttribute(bl, 2));
  g.setIndex(idx);
  return g;
}

// ------------------------------------------------------------------ 材质
export const AQ_WIND = { uAqTime: { value: 0 } };

function leafMaterial() {
  return proceduralMaterial({
    name: 'lotusLeaf',
    params: { color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide },
    uniforms: { ...AQ_WIND },
    vertexHead: `uniform float uAqTime;`,
    // 立叶随风轻摇（整片绕叶柄晃动），浮叶随波微微起伏
    vertexPre: `
      vec3 ip = vec3(0.0);
      #ifdef USE_INSTANCING
        ip = instanceMatrix[3].xyz;
      #endif
      float ph = dot(ip.xz, vec2(0.37, 0.53));
      float raised = smoothstep(0.08, 0.3, ip.y);
      transformed.y += (sin(uAqTime * 1.3 + ph + transformed.x * 2.0) * 0.015 + sin(uAqTime * 2.1 + ph * 1.7 + transformed.z * 2.5) * 0.01) * length(transformed.xz) * (1.0 + 2.0 * raised);
    `,
    color: `
      float r = length(cgO.xz);
      float an = atan(cgO.z, cgO.x);
      // 叶脉：约 19 条主脉放射，近叶缘分叉变细
      float nv = 19.0;
      float vein = 1.0 - smoothstep(0.0, 0.06 + 0.05 * r, abs(fract(an / 6.2832 * nv + 0.5 * cgSeed) - 0.5) * 2.0 * (0.6 + r));
      float vein2 = 1.0 - smoothstep(0.0, 0.08, abs(fract(an / 6.2832 * nv * 2.0 + 0.3) - 0.5) * 2.0);
      vein = max(vein, vein2 * 0.5 * smoothstep(0.45, 0.8, r));
      vein *= smoothstep(0.05, 0.2, r);
      // 叶面：灰绿带白霜（蜡质），中心一小圈浅黄绿（叶柄着生点）
      vec3 base = mix(vec3(0.028, 0.072, 0.022), vec3(0.050, 0.105, 0.030), cgSeed);
      float blotch = cgVnoise2(cgP.xz * 3.0 + cgSeed * 17.0);
      base *= 0.85 + 0.3 * blotch;
      base = mix(base, vec3(0.13, 0.15, 0.06), (1.0 - smoothstep(0.03, 0.1, r)) * 0.8);
      base = mix(base, base * 1.35 + vec3(0.01, 0.012, 0.0), vein * 0.6);
      // 少数老叶叶缘焦黄、破损色斑
      float old = step(0.94, fract(cgSeed * 7.31));
      base = mix(base, vec3(0.10, 0.09, 0.04), old * smoothstep(0.8, 1.0, r + 0.15 * blotch));
      // 背面：更浅、更黄
      if (!gl_FrontFacing) base = base * 1.15 + vec3(0.01, 0.012, 0.0);
      diffuseColor.rgb = base;
    `,
    roughness: `roughnessFactor = 0.68 + 0.2 * cgVnoise2(cgP.xz * 5.0);`,
  });
}

function flowerMaterial() {
  return proceduralMaterial({
    name: 'lotusFlower',
    params: { color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide },
    vertexHead: `attribute vec2 aPet; varying vec2 vPet;`,
    vertexPre: `vPet = aPet;`,
    head: `varying vec2 vPet;`,
    color: `
      // 粉荷与白荷：基部乳白，尖端粉红；cgSeed 决定粉的程度（约四分之一为白荷）
      float pinkAmt = smoothstep(0.22, 0.5, cgSeed);
      vec3 cream = vec3(0.78, 0.74, 0.62);
      vec3 pink = mix(vec3(0.74, 0.50, 0.56), vec3(0.62, 0.17, 0.30), pinkAmt);
      float tip = smoothstep(0.25, 1.0, vPet.x);
      vec3 c = mix(cream, mix(cream, pink, 0.85), tip * (0.25 + 0.75 * pinkAmt));
      // 花瓣纵向细脉
      c *= 0.93 + 0.07 * sin(cgO.x * 260.0 + cgO.z * 240.0);
      // 莲蓬：黄绿
      c = mix(c, mix(vec3(0.30, 0.30, 0.06), vec3(0.42, 0.36, 0.05), vPet.x), vPet.y);
      diffuseColor.rgb = c;
    `,
  });
}

function stemMaterial() {
  return proceduralMaterial({
    name: 'lotusStem',
    params: { color: 0xffffff, roughness: 0.6 },
    color: `diffuseColor.rgb = mix(vec3(0.07, 0.10, 0.035), vec3(0.11, 0.13, 0.05), cgSeed) * (0.85 + 0.3 * cgVnoise2(cgP.xz * 20.0 + cgP.y * 9.0));`,
  });
}

function bladeMaterial(kind) {
  const reed = kind === 'reed';
  return proceduralMaterial({
    name: reed ? 'reedBlade' : 'calamusBlade',
    params: { color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide },
    uniforms: { ...AQ_WIND },
    vertexHead: `attribute vec2 aBl; varying vec2 vBl; uniform float uAqTime;`,
    vertexPre: `
      vBl = aBl;
      vec3 ip = vec3(0.0);
      #ifdef USE_INSTANCING
        ip = instanceMatrix[3].xyz;
      #endif
      float ph = dot(ip.xz, vec2(0.11, 0.07)) + aBl.y * 2.0;
      float k = aBl.x * aBl.x * ${reed ? '0.16' : '0.06'};
      transformed.x += (sin(uAqTime * 1.1 + ph) * 0.7 + sin(uAqTime * 2.9 + ph * 2.3) * 0.3) * k;
      transformed.z += (cos(uAqTime * 0.9 + ph * 1.3) * 0.5) * k;
    `,
    head: `varying vec2 vBl;`,
    color: reed ? `
      // 芦苇：初夏青绿，叶基偏暗、叶尖偏黄绿；少量枯黄老叶
      vec3 c = mix(vec3(0.030, 0.055, 0.020), vec3(0.075, 0.105, 0.035), smoothstep(0.0, 1.0, vBl.x));
      c *= 0.8 + 0.4 * fract(vBl.y * 13.7);
      c = mix(c, vec3(0.20, 0.16, 0.07), step(0.93, vBl.y) * smoothstep(0.3, 0.9, vBl.x));
      c = mix(c, vec3(0.045, 0.055, 0.03), 1.0 - smoothstep(0.0, 0.12, vBl.x));   // 近水面的叶鞘
      diffuseColor.rgb = c;
    ` : `
      // 菖蒲：深绿剑叶，中脉略浅，基部带一点紫红
      vec3 c = mix(vec3(0.030, 0.070, 0.025), vec3(0.06, 0.12, 0.04), vBl.x);
      c *= 0.85 + 0.3 * fract(vBl.y * 9.1);
      c = mix(c, vec3(0.09, 0.04, 0.035), (1.0 - smoothstep(0.0, 0.1, vBl.x)) * 0.7);
      diffuseColor.rgb = c;
    `,
  });
}

// ------------------------------------------------------------------ 散布
/**
 * @param {Engine} engine
 * @param {object} o
 * @param {(x,z)=>number} o.depthAt 水深（米，> 0 为水下）
 * @param {(x,z)=>number} o.sdf waterSDF
 * @param {object} o.scan 粗扫描（shore.js scanWater）
 * @param {number} [o.level=0]
 */
export function buildAquaticPlants(engine, { depthAt, sdf, scan, level = 0 }) {
  const q = engine.quality;
  const dens = q.density;
  const R0 = engine.rng('aquatic'), rng = () => R0.next();
  const group = new THREE.Group();
  group.name = 'aquaticPlants';

  // ---------- 荷花分布遮罩（2 m 栅格）：浮叶由水面着色器按遮罩逐片画出（零三角形、任意密度），
  //            立叶、荷花、花苞用实例几何
  const mask = buildLotusMask(depthAt);
  const leafFloat = [], leafRaised = [], flowers = [], buds = [];
  // 机位距离 LOD：离镜头 1–5 的机位越远，立叶越稀（远处浮叶遮罩已足够读出"成片"）
  const cams = SHOT_CAMS;
  const lod = (x, z) => { let d = 1e9; for (const [cx, cz] of cams) d = Math.min(d, Math.hypot(x - cx, z - cz)); return clamp(1.3 - d / 500, 0.2, 1); };
  const step = 0.8 / Math.sqrt(Math.max(0.2, dens));
  for (const [cx, cz, r] of LOTUS_PATCHES) {
    const R = r * 1.5;
    for (let z = cz - R; z < cz + R; z += step) for (let x = cx - R; x < cx + R; x += step) {
      const px = x + (rng() - 0.5) * step * 0.9, pz = z + (rng() - 0.5) * step * 0.9;
      // 多个片区重叠时只由最近的片区负责，避免重复
      const lead = LOTUS_PATCHES.reduce((best, p) => { const v = Math.hypot(px - p[0], pz - p[1]) / p[2]; return v < best[0] ? [v, p] : best; }, [9, null])[1];
      if (lead && (lead[0] !== cx || lead[1] !== cz)) { rng(); continue; }
      const w = mask.sample(px, pz);
      if (w <= 0.05) continue;
      const inner = smoothstep(0.3, 0.9, w);
      // 立叶：片区中心密，边缘只有零星几片
      const keep = (0.12 + 0.55 * inner) * smoothstep(0.05, 0.4, w) * lod(px, pz);
      if (rng() < keep) {
        const s = 0.26 + 0.14 * rng() + 0.06 * inner;
        const h = 0.2 + (0.35 + 0.75 * inner) * rng();
        leafRaised.push({ x: px, z: pz, s, h, yaw: rng() * Math.PI * 2, tiltX: (rng() - 0.5) * 0.8, tiltZ: (rng() - 0.5) * 0.8, lean: [(rng() - 0.5) * 0.3, (rng() - 0.5) * 0.3] });
      }
      // 初夏：花苞多于盛开的花；只在片区内部
      if (inner > 0.2 && rng() < 0.035 * inner * lod(px, pz)) {
        const h = 0.6 + 0.8 * rng();
        (rng() < 0.42 ? flowers : buds).push({ x: px + (rng() - 0.5) * 0.4, z: pz + (rng() - 0.5) * 0.4, h, s: 1.2 + 0.45 * rng(), yaw: rng() * Math.PI * 2, tilt: [(rng() - 0.5) * 0.35, (rng() - 0.5) * 0.35] });
      }
    }
  }

  // ---------- 芦苇 / 菖蒲：沿岸水线附近成丛（片状分布，不是均匀一圈）
  const reeds = [], calamus = [];
  const { cell, nx, nz, x0, z0 } = scan;
  const rs = 1.7 / Math.sqrt(Math.max(0.2, dens));
  // r2（fuhai 请求）：镜头 5 前景的芦苇稀一些——机位 260 m 内只留约四成
  const S5 = SHOTS.find((s) => s.id === 5);
  const thin5 = (x, z) => (S5 ? 0.4 + 0.6 * smoothstep(160, 260, Math.hypot(x - S5.pos[0], z - S5.pos[2])) : 1);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = scan.sdf[j * (nx + 1) + i];
    if (a > 10 || a < -14) continue;
    const bx = x0 + i * cell, bz = z0 + j * cell;
    for (let zz = 0; zz < cell; zz += rs) for (let xx = 0; xx < cell; xx += rs) {
      const px = bx + xx + rng() * rs, pz = bz + zz + rng() * rs;
      const d = depthAt(px, pz);
      if (d < -0.15 || d > 0.8) continue;
      const lw = lotusWeight(px, pz);
      // 芦苇：长条状的苇丛，主要在福海、长春园、北界河与河道；后湖/前湖（宫苑核心）少
      const core = Math.hypot(px, pz - 150) < 330 ? 0.35 : 1;
      const reedMask = smoothstep(0.45, 0.68, noiseC.fbm2(px / 45, pz / 45, 3) * 0.5 + 0.5) * core;
      const calMask = smoothstep(0.55, 0.75, noiseA.fbm2(px / 23 + 40, pz / 23, 3) * 0.5 + 0.5);
      const u = rng() / lod(px, pz);
      if (u < reedMask * smoothstep(-0.15, 0.25, d) * (1 - lw) * thin5(px, pz)) {
        reeds.push({ x: px, z: pz, s: 0.75 + 0.5 * rng() * (0.6 + 0.4 * reedMask), yaw: rng() * Math.PI * 2 });
      } else if (u < calMask * 0.55 * (1 - smoothstep(0.25, 0.5, d))) {
        calamus.push({ x: px, z: pz, s: 0.7 + 0.5 * rng(), yaw: rng() * Math.PI * 2 });
      }
    }
  }

  // ---------- 实例化
  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const inst = (geo, mat, list, fn, name) => {
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    im.name = name;
    list.forEach((it, k) => { fn(it); im.setMatrixAt(k, m4); });
    im.count = list.length;
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.userData.items = list;
    im.userData.fn = fn;
    group.add(im);
    return im;
  };
  const detail = q.detail >= 1 ? 1 : 0;
  const gRaised = leafGeometry({ segs: detail ? 16 : 13, rings: 3, cup: 0.42, wave: 0.11, rimUp: -0.04, center: -0.08 });
  const leafMat = leafMaterial();
  const stemMat = stemMaterial();
  const flMat = flowerMaterial();
  const gStem = new THREE.CylinderGeometry(0.011, 0.014, 1, 5, 1, true).translate(0, 0.5, 0);

  const meshes = [];
  const raisedFn = (it) => {
    e.set(it.tiltX, it.yaw, it.tiltZ); qt.setFromEuler(e);
    m4.compose(v.set(it.x + it.lean[0] * it.h, level + it.h, it.z + it.lean[1] * it.h), qt, sc.set(it.s, it.s, it.s));
  };
  meshes.push(inst(gRaised, leafMat, leafRaised.filter((it) => !isFar(it)), raisedFn, 'lotusLeafRaised'));
  // 远处立叶：7 边形浅杯（7 三角形，原 80）
  const gRaisedFar = leafGeometry({ segs: 7, rings: 1, cup: 0.42, wave: 0.0, rimUp: -0.04, center: -0.08 });
  meshes.push(inst(gRaisedFar, leafMat, leafRaised.filter(isFar), raisedFn, 'lotusLeafRaisedFar'));
  // 叶柄：从水面到立叶中心（带倾斜）
  const stemItems = [...leafRaised.map((it) => ({ x: it.x, z: it.z, h: it.h, lean: it.lean, r: 1 })), ...flowers.map((it) => ({ x: it.x, z: it.z, h: it.h, lean: it.tilt, r: 0.8 })), ...buds.map((it) => ({ x: it.x, z: it.z, h: it.h, lean: it.tilt, r: 0.8 }))];
  meshes.push(inst(gStem, stemMat, stemItems, (it) => {
    const tx = it.lean[0] * it.h, tz = it.lean[1] * it.h;
    const len = Math.hypot(tx, it.h, tz);
    qt.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.set(tx, it.h, tz).normalize());
    m4.compose(v.set(it.x, level - 0.05, it.z), qt, sc.set(it.r, len + 0.05, it.r));
  }, 'lotusStem'));
  const flowerFn = (it) => {
    e.set(it.tilt[0], it.yaw, it.tilt[1]); qt.setFromEuler(e);
    m4.compose(v.set(it.x + it.tilt[0] * it.h, level + it.h, it.z + it.tilt[1] * it.h), qt, sc.set(it.s, it.s, it.s));
  };
  meshes.push(inst(flowerGeometry(1, detail), flMat, flowers, flowerFn, 'lotusFlower'));
  meshes.push(inst(flowerGeometry(0, detail), flMat, buds, flowerFn, 'lotusBud'));

  // 芦苇、菖蒲：3 种丛形轮换，减少重复感
  const reedMat = bladeMaterial('reed'), calMat = bladeMaterial('calamus');
  const R1 = engine.rng('aquaticClumps'), brng = () => R1.next();
  for (let v3 = 0; v3 < 3; v3++) {
    const gR = bladeClumpGeometry(brng, { n: detail ? 20 : 15, stalks: detail ? 6 : 4, hMin: 1.4, hMax: 2.6 + 0.3 * v3, width: 0.024, spread: 0.45, lean: 0.4, segs: 4 });
    const reedFn = (it) => {
      e.set(0, it.yaw, 0); qt.setFromEuler(e);
      m4.compose(v.set(it.x, level - 0.1, it.z), qt, sc.set(it.s, it.s * (0.85 + 0.3 * ((it.x * 7.1 + it.z) % 1 + 1) % 1), it.s));
    };
    const rv = reeds.filter((_, k) => k % 3 === v3);
    meshes.push(inst(gR, reedMat, rv.filter((it) => !isFar(it)), reedFn, 'reed' + v3));
    // 远处苇丛：叶片减半、两段（独立随机流，不打乱近处丛形）
    const RF = engine.rng('aquaticClumpsFar' + v3);
    const gRF = bladeClumpGeometry(() => RF.next(), { n: 9, stalks: 2, hMin: 1.4, hMax: 2.6 + 0.3 * v3, width: 0.034, spread: 0.45, lean: 0.4, segs: 2 });
    meshes.push(inst(gRF, reedMat, rv.filter(isFar), reedFn, 'reedFar' + v3));
    const gC = bladeClumpGeometry(brng, { n: detail ? 16 : 11, hMin: 0.55, hMax: 1.0, width: 0.03, spread: 0.18, lean: 0.25, segs: detail ? 4 : 3, fan: true });
    meshes.push(inst(gC, calMat, calamus.filter((_, k) => k % 3 === v3), (it) => {
      e.set(0, it.yaw, 0); qt.setFromEuler(e);
      m4.compose(v.set(it.x, level - 0.05, it.z), qt, sc.set(it.s, it.s, it.s));
    }, 'calamus' + v3));
  }

  /** 剔除与建筑/桥/码头占地重叠的实例（所有模块构建完之后调用一次） */
  function cullByFootprints(fp) {
    let removed = 0;
    // r2：浮叶遮罩也按占地清零（福海驳岸 'fuhai-revet'、岛内、台基、桥、码头下不再画浮叶）；土路不算
    {
      const [mx0, mz0] = mask.bounds, cs = (mask.bounds[2] - mx0) / mask.W;
      const u8 = mask.tex.image.data;
      let n = 0;
      for (let j = 0; j < mask.H; j++) for (let i = 0; i < mask.W; i++) {
        const k = j * mask.W + i;
        if (!u8[k]) continue;
        const x = mx0 + (i + 0.5) * cs, z = mz0 + (j + 0.5) * cs;
        const hits = fp.query(x, z, 1.2);
        if (hits.some((h) => h.tag !== 'trail')) { u8[k] = 0; n++; }
      }
      if (n) mask.tex.needsUpdate = true;
      removed += n;
    }
    for (const im of meshes) {
      const items = im.userData.items, fn = im.userData.fn;
      const keep = items.filter((it) => fp.isFree(it.x, it.z, 0.6));
      removed += items.length - keep.length;
      if (keep.length === items.length) continue;
      keep.forEach((it, k) => { fn(it); im.setMatrixAt(k, m4); });
      im.count = keep.length;
      im.userData.items = keep;
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
    }
    return removed;
  }

  let tris = 0;
  for (const im of meshes) tris += (im.geometry.index.count / 3) * im.count;
  const stats = { lotusMask: mask, leafFloat: leafFloat.length, leafRaised: leafRaised.length, flowers: flowers.length, buds: buds.length, reeds: reeds.length, calamus: calamus.length, tris };
  return { group, meshes, cullByFootprints, stats, mask };
}
