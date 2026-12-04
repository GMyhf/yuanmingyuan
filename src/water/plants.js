// 水生植物：荷叶（浮叶 + 立叶）、荷花（盛开 + 花苞）、芦苇、菖蒲。全部实例化。
// 时令：初夏（5 月下旬）——荷叶已出水成片，荷花零星初开、花苞多；芦苇青绿未抽穗；菖蒲剑叶挺立。
//
//   buildAquaticPlants(engine, { depthAt, sdf, level }) → { group, cullByFootprints(), stats, update(t) }
//   depthAt(x,z)：水深（> 0 为水下），sdf(x,z)：waterSDF。
import * as THREE from 'three';
import { proceduralMaterial } from '../core/materials.js';
import { noiseA, noiseC, smoothstep, clamp } from '../core/noise.js';
import { SHOTS } from '../world/shots.js';
import { nearClose, closeSwap, CLOSE_SHOTS } from '../terrain/closelod.js';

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

// ------------------------------------------------------------------ 近景精模（第 7 轮，只在近景镜头 12 起换上，见 terrain/closelod.js）
/** 简单的种子随机数（只用于近景精模的造型，不碰散布用的随机流） */
function seeded(seed) { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * 立叶近景精模：盾状圆叶，96 段 × 18 环。叶面漏斗形下凹、叶缘 5–8 个大波 + 细碎皱褶、最外一圈向外下卷；
 * 沿 19 条主脉有浅沟（叶面）/ 凸棱（叶背由着色器反相）；部分变体有被风撕开的缺口（老叶）。半径 1（实例缩放）。
 */
function leafGeometryNear(variant = 0) {
  const R = seeded(variant * 97 + 13);
  const segs = 96, rings = 18;
  const nBig = 5 + Math.floor(R() * 4), phB = R() * 6.28, aB = 0.022 + 0.022 * R();
  const nSm = 13 + Math.floor(R() * 6), phS = R() * 6.28;
  const cup = 0.36 + 0.12 * R(), center = -0.1;
  // 缺口：老叶（variant ≥ 3）1–2 处自叶缘向内的撕裂
  const tears = [];
  if (variant >= 3) for (let k = 0; k < 1 + (variant % 2); k++) tears.push([R() * Math.PI * 2, 0.05 + 0.06 * R(), 0.25 + 0.3 * R()]);
  const tearAt = (a) => { let cut = 0; for (const [ta, w, dep] of tears) { let d = Math.abs(((a - ta + Math.PI * 3) % (Math.PI * 2)) - Math.PI); cut = Math.max(cut, dep * (1 - smoothstep(0, w, d))); } return cut; };
  const pos = [], uv = [], idx = [];
  pos.push(0, center, 0); uv.push(0, 0);
  for (let r = 1; r <= rings; r++) {
    const t = r / rings;
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const edgeR = 1 + 0.03 * Math.sin(a * 3 + 1.1 + variant) + 0.02 * Math.sin(a * 7 + 0.4) - tearAt(a) * smoothstep(0.55, 1, t);
      const rr = t * edgeR;
      // 主脉浅沟（19 条），离叶缘越近越浅
      const vein = Math.pow(Math.abs(Math.cos(a * 19 / 2 + variant)), 6);
      let y = center * (1 - t) + cup * t * t;
      y += aB * t * t * t * Math.sin(a * nBig + phB + 0.8 * Math.sin(a * 2 + variant));   // 大波
      y += 0.007 * smoothstep(0.7, 1, t) * Math.sin(a * nSm + phS + 3 * t);                // 细皱
      y -= 0.0025 * vein * smoothstep(0.1, 0.4, t) * (1 - 0.5 * t);
      // 最外 12%：叶缘外卷下垂
      const curl = smoothstep(0.86, 1, t);
      y -= 0.035 * curl * curl * (0.6 + 0.4 * Math.sin(a * 4 + phS));
      const rc = rr * (1 - 0.035 * curl * curl);
      pos.push(Math.cos(a) * rc, y, Math.sin(a) * rc);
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

/**
 * 荷花近景精模。open：0 花苞 / 0.55 初开 / 1 盛开 / -1 莲蓬（花瓣已落，只剩莲蓬与几根残雄蕊）。
 * 花瓣是带中棱的船形（宽 ≈ 长的 0.5，尖端收成一点），10 × 6 段；盛开的花有一圈金黄雄蕊（细三角片）。
 * aPet.x 花瓣基→尖，aPet.y：0 花瓣 / 1 莲蓬 / 2 雄蕊，aPet.z 花瓣横向 -1..1
 */
function flowerGeometryNear(open = 1, variant = 0) {
  const R = seeded(variant * 31 + 7 + Math.round(open * 10));
  const pos = [], pet = [], idx = [];
  const nu = 10, nv = 6;
  const pod = open < 0;
  const op = Math.max(0, open);
  const rings = pod ? [] : open < 0.3 ? [
    { n: 5, len: 0.15, tilt: 0.16, rot: 0 }, { n: 5, len: 0.145, tilt: 0.1, rot: Math.PI / 5 },
  ] : [
    { n: 7, len: 0.14, tilt: 1.05 - 0.45 * op, rot: 0 },
    { n: 7, len: 0.135, tilt: 0.85 - 0.4 * op, rot: Math.PI / 7 },
    { n: 6, len: 0.115, tilt: 0.62 - 0.3 * op, rot: 0.25 },
  ];
  for (const Rg of rings) {
    for (let p = 0; p < Rg.n; p++) {
      const az = Rg.rot + (p / Rg.n) * Math.PI * 2 + 0.15 * (R() - 0.5);
      const ca = Math.cos(az), sa = Math.sin(az);
      const len = Rg.len * (0.9 + 0.2 * R()), tl = Rg.tilt * (0.85 + 0.3 * R());
      const base = pos.length / 3;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        // 沿长度：基部窄、中上部最宽、尖端收尖；勺形内凹，尖端略内收
        const bud = open < 0.3;
        const tilt = bud ? tl * (1 - 0.9 * u) : tl * (1 - 0.3 * u * u);
        const along = u * len;
        const rad = 0.014 + Math.sin(tilt) * along * (bud ? 1 : 1) - (bud ? 0.04 * u * u * len / 0.15 : 0);
        const up = Math.cos(tilt) * along + 0.008;
        const wShape = Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.88 + 0.12)), 0.75) * (1 - 0.75 * Math.pow(u, 4));
        const w = len * (bud ? 0.5 : 0.48) * wShape;
        for (let j = 0; j <= nv; j++) {
          const v = (j / nv) * 2 - 1;
          const cupIn = (1 - v * v) * w * (bud ? 0.5 : 0.42);        // 横向内凹（船形）
          const keel = (1 - Math.abs(v)) * 0.004;                     // 中棱
          const lx = rad - cupIn * 0.55 + keel, ly = up + cupIn * 0.3 * Math.sin(tilt);
          const lt = v * w * (bud ? 0.92 : 1);
          pos.push(ca * lx - sa * lt, ly, sa * lx + ca * lt);
          pet.push(u, 0, v);
        }
      }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = base + i * (nv + 1) + j, b = a + nv + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  // 莲蓬：倒圆锥台（初开时小而嫩黄，莲蓬单独时大、青绿）
  if (op > 0.4 || pod) {
    const n = 20, k = pod ? 1.35 : 1;
    const r0 = 0.014 * k, r1 = 0.034 * k, h0 = 0.02, h1 = 0.06 * (pod ? 1.15 : 1);
    const base = pos.length / 3;
    for (let s = 0; s < n; s++) {
      const a = (s / n) * Math.PI * 2;
      pos.push(Math.cos(a) * r0, h0, Math.sin(a) * r0); pet.push(0, 1, 0);
      pos.push(Math.cos(a) * r1, h1 - 0.004, Math.sin(a) * r1); pet.push(0.9, 1, 0);
      pos.push(Math.cos(a) * r1 * 0.93, h1, Math.sin(a) * r1 * 0.93); pet.push(1, 1, 0);
    }
    pos.push(0, h1 + 0.003, 0); pet.push(1, 1, 0);
    const c = base + n * 3;
    for (let s = 0; s < n; s++) {
      const s1 = (s + 1) % n, A = base + s * 3, B = base + s1 * 3;
      idx.push(A, B, A + 1, B, B + 1, A + 1, A + 1, B + 1, A + 2, B + 1, B + 2, A + 2, A + 2, B + 2, c);
    }
    // 雄蕊：莲蓬周围一圈细长的金黄片（盛开时向外散开；莲蓬只剩几根）
    const ns = pod ? 6 : 90;
    for (let i = 0; i < ns; i++) {
      const a = (i / ns) * Math.PI * 2 + 0.3 * R();
      const L = 0.03 + 0.012 * R(), tilt = 0.5 + 0.6 * R() * op + (pod ? 0.8 : 0);
      const ca = Math.cos(a), sa = Math.sin(a), b0 = r0 * 1.15;
      const bx = ca * b0, bz = sa * b0, y0 = h0 + 0.004;
      const tx = bx + ca * Math.sin(tilt) * L, tz = bz + sa * Math.sin(tilt) * L, ty = y0 + Math.cos(tilt) * L;
      const w = 0.0016;
      const b = pos.length / 3;
      pos.push(bx - sa * w, y0, bz + ca * w, bx + sa * w, y0, bz - ca * w, tx, ty, tz, tx + ca * 0.002, ty + 0.004, tz + sa * 0.002);
      pet.push(0, 2, 0, 0, 2, 0, 0.8, 2, 0, 1, 2, 0);
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPet', new THREE.Float32BufferAttribute(pet, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 草本丛（芦苇/菖蒲）：一丛 n 片叶，aBl.x = 叶基→叶尖，aBl.y = 每片叶随机数 */
function bladeClumpGeometry(rng, { n = 24, hMin = 1.6, hMax = 2.8, width = 0.022, spread = 0.35, lean = 0.35, segs = 5, stalks = 0, fan = false }) {
  const pos = [], nrm = [], bl = [], idx = [], sd = [];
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
      sd.push(-1, 1);   // 第 7 轮：叶片横向坐标（近景材质画中脉用；原材质不读）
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
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(sd, 1));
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

function bladeMaterial(kind, near = false) {
  const reed = kind === 'reed';
  if (near) return reedMaterialNear();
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

// ------------------------------------------------------------------ 近景材质（第 7 轮：只给近景精模用，原材质不动）
/**
 * 立叶近景：叶面三级叶脉（主脉放射 + 二叉分枝 + 网状细脉，叶面是沟、叶背是凸棱），蜡质白霜（掠射泛白），
 * 叶心浅窝里的水珠（实例 40% 有；水珠用球面法线 + 低粗糙度画），老叶叶缘焦枯，叶背浅黄绿。
 * 对象空间叶半径 = 1（实例缩放 0.26–0.46 m）。
 */
function leafMaterialNear() {
  return proceduralMaterial({
    name: 'lotusLeafNear',
    params: { color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide },
    uniforms: { ...AQ_WIND },
    vertexHead: `uniform float uAqTime; varying vec3 vLfX; varying vec3 vLfZ;`,
    vertexPre: `
      vec3 ip = vec3(0.0);
      vLfX = vec3(1.0, 0.0, 0.0); vLfZ = vec3(0.0, 0.0, 1.0);
      #ifdef USE_INSTANCING
        ip = instanceMatrix[3].xyz;
        vLfX = normalize(mat3(instanceMatrix) * vec3(1.0, 0.0, 0.0));
        vLfZ = normalize(mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0));
      #endif
      float ph = dot(ip.xz, vec2(0.37, 0.53));
      float raised = smoothstep(0.08, 0.3, ip.y);
      transformed.y += (sin(uAqTime * 1.3 + ph + transformed.x * 2.0) * 0.015 + sin(uAqTime * 2.1 + ph * 1.7 + transformed.z * 2.5) * 0.01) * length(transformed.xz) * (1.0 + 2.0 * raised);
    `,
    head: `
      varying vec3 vLfX; varying vec3 vLfZ;
      float lfH; float lfVein; float lfDrop; vec3 lfDropN; float lfFp;
      // 叶面高度（叶脉沟）与叶脉强度；fp = 像素足迹（对象单位），细脉按它淡出
      void lfVeins(vec3 o, float seed, float fp) {
        float r = length(o.xz), an = atan(o.z, o.x);
        float nv = 19.0 + floor(seed * 3.0);
        float x = an / 6.2832 * nv + seed;
        float arc = 6.2832 / nv * max(r, 0.02);
        float d1 = abs(fract(x) - 0.5) * arc;                         // 到主脉的弧长
        float w1 = 0.0045 + 0.004 * (1.0 - r) + fp * 0.7;
        float v1 = (1.0 - smoothstep(0.0, w1, d1)) * smoothstep(0.03, 0.12, r) * (1.0 - 0.45 * smoothstep(0.7, 1.0, r));
        // 二叉分枝：r > 0.42 处主脉间再出一条（自分叉点斜出，宽度减半）
        float fork = smoothstep(0.38, 0.5, r);
        float x2 = x + 0.5 + 0.18 * (1.0 - smoothstep(0.42, 0.75, r)) * sign(fract(x) - 0.5);
        float d2 = abs(fract(x2) - 0.5) * arc;
        float v2 = (1.0 - smoothstep(0.0, w1 * 0.6, d2)) * fork * (1.0 - 0.6 * smoothstep(0.8, 1.0, r));
        // 网状细脉：极坐标里拉长的 Voronoi 边（约 1 cm 胞元），近处才有
        vec2 q = vec2(an * r * 38.0, r * 34.0) + seed * 17.0;
        vec3 vo = cgVoronoi2(q);
        float net = (1.0 - smoothstep(0.0, 0.09 + fp * 30.0, vo.y - vo.x)) * (1.0 - smoothstep(0.004, 0.012, fp)) * smoothstep(0.08, 0.2, r);
        lfVein = max(max(v1, v2 * 0.8), net * 0.35);
        lfH = -(v1 * 0.006 + v2 * 0.004 + net * 0.0012);
      }
      // 叶心浅窝里的水珠（对象空间 3.3 cm 格，每格至多一颗）：返回覆盖与球面法线（对象空间）
      void lfDrops(vec3 o, float seed) {
        lfDrop = 0.0; lfDropN = vec3(0.0, 1.0, 0.0);
        float r = length(o.xz);
        float has = step(0.6, fract(seed * 13.7));
        if (has < 0.5 || r > 0.5) return;
        vec2 g = o.xz * 30.0;
        vec2 gi = floor(g);
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 c = gi + vec2(float(i), float(j));
          float pr = cgHash12(c + seed * 31.0);
          if (pr > 0.32 * (1.0 - smoothstep(0.15, 0.5, length(c / 30.0)))) continue;
          vec2 ctr = c + 0.2 + 0.6 * cgHash22(c + 3.7 + seed);
          float rb = mix(0.12, 0.42, cgHash12(c + 9.1)) * (1.0 + 1.4 * step(0.93, cgHash12(c + 5.3)));
          vec2 d = g - ctr;
          float dd = length(d);
          if (dd < rb) {
            float z = sqrt(max(rb * rb - dd * dd, 0.0));
            lfDrop = 1.0 - smoothstep(rb * 0.85, rb, dd);
            lfDropN = normalize(vec3(d.x, z * 0.8, d.y));
          }
        }
      }
    `,
    color: `
      float r = length(cgO.xz);
      lfFp = max(length(fwidth(cgO)), 1e-5);
      lfVeins(cgO, cgSeed, lfFp);
      lfDrops(cgO, cgSeed);
      float fs = gl_FrontFacing ? 1.0 : -1.0;
      vec3 base = mix(vec3(0.030, 0.074, 0.026), vec3(0.052, 0.108, 0.034), cgSeed);
      float blotch = cgVnoise2(cgO.xz * 6.0 + cgSeed * 17.0) * 0.6 + cgVnoise2(cgO.xz * 23.0 + 3.0) * 0.4;
      base *= 0.86 + 0.28 * blotch;
      base = mix(base, vec3(0.13, 0.15, 0.06), (1.0 - smoothstep(0.03, 0.09, r)) * 0.85);   // 叶心（叶柄着生点）
      // 叶面的叶脉略浅、偏黄；叶背的叶脉是明显的浅色凸棱
      if (gl_FrontFacing) base = mix(base, base * 1.25 + vec3(0.008, 0.01, 0.0), lfVein * 0.55);
      else base = mix(base * 1.2 + vec3(0.016, 0.018, 0.004), vec3(0.15, 0.16, 0.07), lfVein * 0.7);
      // 老叶：叶缘焦枯（褐）+ 黄斑
      float old = step(0.9, fract(cgSeed * 7.31));
      float burn = smoothstep(0.78, 0.98, r + 0.18 * blotch - 0.1 * lfVein);
      base = mix(base, mix(vec3(0.10, 0.085, 0.035), vec3(0.06, 0.04, 0.02), smoothstep(0.9, 1.0, r)), old * burn);
      base = mix(base, vec3(0.11, 0.11, 0.035), old * smoothstep(0.55, 0.8, cgVnoise2(cgO.xz * 4.0 + 7.0)) * 0.6);
      // 蜡质白霜：叶面掠射时泛灰白（荷叶"出淤泥"的蓝灰光泽）
      float nv = abs(dot(cgN, cgV));
      if (gl_FrontFacing) base = mix(base, vec3(0.11, 0.13, 0.12), pow(1.0 - nv, 3.0) * 0.45);
      // 水珠下的叶面略暗（透过水珠看）
      base *= 1.0 - 0.35 * lfDrop;
      diffuseColor.rgb = base;
    `,
    normal: `
      {
        float fs = gl_FrontFacing ? 1.0 : -1.0;
        vec3 N = normalize(vCgWorldNormal);
        vec3 dpx = dFdx(cgP), dpy = dFdy(cgP);
        vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
        float det = dot(dpx, r1);
        // 高度按实例缩放换成米（对象单位 × ~0.35）
        float h = lfH * 0.2;
        vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
        vec3 nb = normalize(abs(det) * N - grad * 1.0);
        cgBump = (nb - N) * step(1e-12, abs(det)) * fs;
        if (lfDrop > 0.0 && gl_FrontFacing) {
          vec3 dn = normalize(vLfX * lfDropN.x + N * lfDropN.y + vLfZ * lfDropN.z);
          cgBump = mix(cgBump, dn - N, lfDrop);
        }
      }
    `,
    roughness: `roughnessFactor = mix(gl_FrontFacing ? 0.72 + 0.16 * cgVnoise2(cgO.xz * 9.0) : 0.55, 0.06, lfDrop);`,
  });
}

/** 荷花近景：花瓣纵向细脉、自基部乳白到尖端粉红的退晕、瓣尖深粉；莲蓬嫩黄绿带莲子孔；雄蕊金黄；逆光透光 */
function flowerMaterialNear() {
  return proceduralMaterial({
    name: 'lotusFlowerNear',
    params: { color: 0xffffff, roughness: 0.5, side: THREE.DoubleSide },
    vertexHead: `attribute vec3 aPet; varying vec3 vPet;`,
    vertexPre: `vPet = aPet;`,
    head: `varying vec3 vPet;`,
    color: `
      float pinkAmt = smoothstep(0.22, 0.5, cgSeed);
      vec3 cream = vec3(0.80, 0.76, 0.64);
      vec3 pink = mix(vec3(0.74, 0.50, 0.56), vec3(0.60, 0.15, 0.28), pinkAmt);
      float tip = smoothstep(0.2, 1.0, vPet.x);
      vec3 c = mix(cream, pink, tip * (0.3 + 0.7 * pinkAmt));
      // 瓣尖一点深粉、瓣基淡黄绿
      c = mix(c, pink * 0.8, smoothstep(0.88, 1.0, vPet.x) * 0.6);
      c = mix(c, vec3(0.55, 0.55, 0.30), (1.0 - smoothstep(0.0, 0.18, vPet.x)) * 0.5);
      // 纵向细脉（沿花瓣长度），中棱处一条
      float vz = vPet.z * 9.0;
      float vein = 1.0 - smoothstep(0.0, 0.25, abs(fract(vz) - 0.5));
      c *= 1.0 - 0.10 * vein * smoothstep(0.1, 0.6, vPet.x);
      c *= 1.0 - 0.06 * (1.0 - smoothstep(0.0, 0.12, abs(vPet.z)));
      // 莲蓬：嫩黄绿，顶面有一圈圈莲子孔
      if (vPet.y > 0.5 && vPet.y < 1.5) {
        vec3 pc = mix(vec3(0.10, 0.14, 0.035), vec3(0.20, 0.22, 0.06), vPet.x);   // 嫩莲蓬：黄绿
        vec3 vo = cgVoronoi2(cgO.xz * 140.0);
        float hole = (1.0 - smoothstep(0.12, 0.22, vo.x)) * step(0.95, vPet.x);
        pc = mix(pc, vec3(0.12, 0.14, 0.03), hole * 0.85);
        c = pc;
      }
      if (vPet.y > 1.5) c = mix(vec3(0.62, 0.46, 0.08), vec3(0.75, 0.62, 0.20), vPet.x);  // 雄蕊
      diffuseColor.rgb = c;
    `,
    emissive: `
      #ifdef USE_FOG
      {
        float back = pow(max(dot(-cgV, uSunDir), 0.0), 3.0);
        totalEmissiveRadiance += diffuseColor.rgb * uSunColor * back * 0.35 * step(vPet.y, 0.5);
      }
      #endif
    `,
  });
}

/** 叶柄/花梗近景：带细刺点（凸起的小疣） */
function stemMaterialNear() {
  return proceduralMaterial({
    name: 'lotusStemNear',
    params: { color: 0xffffff, roughness: 0.55 },
    color: `
      vec3 c = mix(vec3(0.07, 0.10, 0.035), vec3(0.11, 0.13, 0.05), cgSeed) * (0.85 + 0.3 * cgVnoise2(cgP.xz * 20.0 + cgP.y * 9.0));
      vec3 vo = cgVoronoi2(vec2(atan(cgO.z, cgO.x) * 2.2, cgO.y * 160.0));
      float sp = 1.0 - smoothstep(0.08, 0.2, vo.x);
      c = mix(c, vec3(0.13, 0.12, 0.05), sp * 0.6);
      diffuseColor.rgb = c;
    `,
  });
}

/** 芦苇近景（第 7 轮）：叶片中脉（浅色细线）、叶缘略暗、约四成叶片叶尖枯黄、少数整片枯叶；叶鞘带褐色 */
function reedMaterialNear() {
  return proceduralMaterial({
    name: 'reedBladeNear',
    params: { color: 0xffffff, roughness: 0.65, side: THREE.DoubleSide },
    uniforms: { ...AQ_WIND },
    vertexHead: `attribute vec2 aBl; attribute float aSide; varying vec2 vBl; varying float vSide; uniform float uAqTime;`,
    vertexPre: `
      vBl = aBl; vSide = aSide;
      vec3 ip = vec3(0.0);
      #ifdef USE_INSTANCING
        ip = instanceMatrix[3].xyz;
      #endif
      float ph = dot(ip.xz, vec2(0.11, 0.07)) + aBl.y * 2.0;
      float k = aBl.x * aBl.x * 0.16;
      transformed.x += (sin(uAqTime * 1.1 + ph) * 0.7 + sin(uAqTime * 2.9 + ph * 2.3) * 0.3) * k;
      transformed.z += (cos(uAqTime * 0.9 + ph * 1.3) * 0.5) * k;
    `,
    head: `varying vec2 vBl; varying float vSide;`,
    color: `
      vec3 c = mix(vec3(0.030, 0.055, 0.020), vec3(0.078, 0.108, 0.036), smoothstep(0.0, 1.0, vBl.x));
      c *= 0.8 + 0.4 * fract(vBl.y * 13.7);
      // 中脉与两侧平行细脉
      float mid = 1.0 - smoothstep(0.05, 0.16, abs(vSide));
      float par = (1.0 - smoothstep(0.0, 0.3, abs(fract(abs(vSide) * 3.0) - 0.5))) * 0.4;
      c = mix(c, c * 1.45 + vec3(0.01, 0.012, 0.0), mid * 0.7);
      c *= 1.0 + 0.08 * par - 0.18 * smoothstep(0.8, 1.0, abs(vSide));
      // 叶尖枯黄（约四成叶片），枯段边界不齐
      float dryTip = step(0.6, fract(vBl.y * 5.31));
      float tipL = mix(0.72, 0.9, fract(vBl.y * 3.7)) + 0.03 * sin(vSide * 3.0 + vBl.y * 40.0);
      float dry = dryTip * smoothstep(tipL - 0.04, tipL + 0.02, vBl.x);
      c = mix(c, mix(vec3(0.24, 0.19, 0.09), vec3(0.32, 0.27, 0.15), fract(vBl.y * 9.1)), dry);
      // 少数整片枯叶
      c = mix(c, vec3(0.20, 0.16, 0.08), step(0.93, vBl.y) * smoothstep(0.2, 0.8, vBl.x));
      // 近水面的叶鞘：褐绿、湿
      c = mix(c, vec3(0.05, 0.05, 0.025), 1.0 - smoothstep(0.0, 0.1, vBl.x));
      diffuseColor.rgb = c;
    `,
    roughness: `roughnessFactor = 0.55 + 0.25 * smoothstep(0.7, 1.0, vBl.x);`,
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
  // 第 7 轮：原模网格一概不拆（镜头 1–11 的网格、包围球、阴影剔除与原来完全相同）。
  // 近景镜头下隐藏含近景机位附近实例的原模（closeLo），换上"去掉近处实例的原模副本 + 近处精模"（closeHi）。
  const CLOSE_R = 34;
  const isClose = (it) => nearClose(it.x, it.z, CLOSE_R);
  const closeHi = [], closeLo = [];
  // 原模 m（实例表 list）若含近处实例：登记为 closeLo，并建一份只含远处实例的副本进 closeHi
  const splitClose = (m, geo, mat, list, fn) => {
    if (!list.some(isClose)) return;
    closeLo.push(m);
    const rest = inst(geo, mat, list.filter((it) => !isClose(it)), fn, m.name + 'CloseRest');
    rest.userData.closeCount = rest.count;
    rest.visible = false;
    meshes.push(rest); closeHi.push(rest);
  };
  const lrList = leafRaised.filter((it) => !isFar(it));
  const lrMesh = inst(gRaised, leafMat, lrList, raisedFn, 'lotusLeafRaised');
  meshes.push(lrMesh);
  // 远处立叶：7 边形浅杯（7 三角形，原 80）
  const gRaisedFar = leafGeometry({ segs: 7, rings: 1, cup: 0.42, wave: 0.0, rimUp: -0.04, center: -0.08 });
  meshes.push(inst(gRaisedFar, leafMat, leafRaised.filter(isFar), raisedFn, 'lotusLeafRaisedFar'));
  // 叶柄：从水面到立叶中心（带倾斜）。第 7 轮：近景机位附近的叶柄、花、苞另成一组（近景镜头下换精模）
  const stemItems = [...leafRaised.map((it) => ({ x: it.x, z: it.z, h: it.h, lean: it.lean, r: 1 })), ...flowers.map((it) => ({ x: it.x, z: it.z, h: it.h, lean: it.tilt, r: 0.8 })), ...buds.map((it) => ({ x: it.x, z: it.z, h: it.h, lean: it.tilt, r: 0.8 }))];
  const stemFn0 = (it) => {
    const tx = it.lean[0] * it.h, tz = it.lean[1] * it.h;
    const len = Math.hypot(tx, it.h, tz);
    qt.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.set(tx, it.h, tz).normalize());
    m4.compose(v.set(it.x, level - 0.05, it.z), qt, sc.set(it.r, len + 0.05, it.r));
  };
  const stemMesh = inst(gStem, stemMat, stemItems, stemFn0, 'lotusStem');
  meshes.push(stemMesh);
  const flowerFn = (it) => {
    e.set(it.tilt[0], it.yaw, it.tilt[1]); qt.setFromEuler(e);
    m4.compose(v.set(it.x + it.tilt[0] * it.h, level + it.h, it.z + it.tilt[1] * it.h), qt, sc.set(it.s, it.s, it.s));
  };
  const gFl1 = flowerGeometry(1, detail), gFl0 = flowerGeometry(0, detail);
  const flMesh = inst(gFl1, flMat, flowers, flowerFn, 'lotusFlower');
  const budMesh = inst(gFl0, flMat, buds, flowerFn, 'lotusBud');
  meshes.push(flMesh, budMesh);
  splitClose(lrMesh, gRaised, leafMat, lrList, raisedFn);
  splitClose(stemMesh, gStem, stemMat, stemItems, stemFn0);
  splitClose(flMesh, gFl1, flMat, flowers, flowerFn);
  splitClose(budMesh, gFl0, flMat, buds, flowerFn);

  // 芦苇、菖蒲：3 种丛形轮换，减少重复感
  const reedMat = bladeMaterial('reed'), calMat = bladeMaterial('calamus'), reedNearMat = bladeMaterial('reed', true);
  // 近景镜头视轴 ±4°（40 m 内）的苇丛在近景镜头下不画（挡在主体正前方）
  const onCloseAxis = (x, z) => CLOSE_SHOTS.some((S) => {
    const dx = x - S.pos[0], dz = z - S.pos[2], d = Math.hypot(dx, dz);
    if (d > 40 || d < 0.5) return false;
    const fx = S.target[0] - S.pos[0], fz = S.target[2] - S.pos[2];
    const c = (dx * fx + dz * fz) / (d * Math.hypot(fx, fz));
    return Math.acos(Math.min(1, c)) < (4 * Math.PI) / 180 + Math.atan(0.7 / d);
  });
  const R1 = engine.rng('aquaticClumps'), brng = () => R1.next();
  for (let v3 = 0; v3 < 3; v3++) {
    const gR = bladeClumpGeometry(brng, { n: detail ? 20 : 15, stalks: detail ? 6 : 4, hMin: 1.4, hMax: 2.6 + 0.3 * v3, width: 0.024, spread: 0.45, lean: 0.4, segs: 4 });
    const reedFn = (it) => {
      e.set(0, it.yaw, 0); qt.setFromEuler(e);
      m4.compose(v.set(it.x, level - 0.1, it.z), qt, sc.set(it.s, it.s * (0.85 + 0.3 * ((it.x * 7.1 + it.z) % 1 + 1) % 1), it.s));
    };
    const rv = reeds.filter((_, k) => k % 3 === v3);
    const rvNear = rv.filter((it) => !isFar(it));
    const reedMesh = inst(gR, reedMat, rvNear, reedFn, 'reed' + v3);
    meshes.push(reedMesh);
    // 第 7 轮：近景机位附近的苇丛在近景镜头下换成精模（独立随机流），并让开该镜头视轴 ±4°（镜头 14 桥洞前的一丛）
    const rc0 = rvNear.filter(isClose);
    if (rc0.length) {
      splitClose(reedMesh, gR, reedMat, rvNear, reedFn);
      const RN = engine.rng('aquaticClumpsNear' + v3);
      const gN = bladeClumpGeometry(() => RN.next(), { n: 26, stalks: 7, hMin: 1.4, hMax: 2.6 + 0.3 * v3, width: 0.02, spread: 0.45, lean: 0.4, segs: 10 });
      const hi = inst(gN, reedNearMat, rc0.filter((it) => !onCloseAxis(it.x, it.z)), reedFn, 'reedNear' + v3);
      meshes.push(hi); closeHi.push(hi);
    }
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

  // ---------- 第 7 轮近景精模（只在近景镜头 12 起显示，镜头 1–11 不变）：
  //   立叶换 96 段精模（5 种叶形，含老叶撕裂），另用独立随机流在近景机位 CLOSE_R 内补花、苞、莲蓬、残叶（不碰原随机序列）
  {
    const near = leafRaised.filter((it) => !isFar(it) && isClose(it));
    const NV = 5;
    const lmN = leafMaterialNear();
    for (let k = 0; k < NV; k++) {
      const list = near.filter((it, i) => i % NV === k);
      const m = inst(leafGeometryNear(k), lmN, list, raisedFn, 'lotusLeafNear' + k);
      meshes.push(m); closeHi.push(m);
    }
    // 补花：每个近景机位周围 6–CLOSE_R 米、荷花遮罩内（独立随机流 'aquaticClose'）
    const RC = engine.rng('aquaticClose'), rc = () => RC.next();
    const extraF = [], extraB = [], extraP = [], extraOld = [];
    for (const it of near) {
      const w = mask.sample(it.x, it.z);
      if (w < 0.25) continue;
      const u = rc();
      const p = { x: it.x + (rc() - 0.5) * 0.9, z: it.z + (rc() - 0.5) * 0.9, h: 0.55 + 0.85 * rc(), s: 1.15 + 0.5 * rc(), yaw: rc() * Math.PI * 2, tilt: [(rc() - 0.5) * 0.4, (rc() - 0.5) * 0.4] };
      if (u < 0.07) extraF.push(p); else if (u < 0.17) extraB.push(p); else if (u < 0.2) extraP.push(p);
      else if (u < 0.27) extraOld.push({ x: it.x + (rc() - 0.5) * 1.2, z: it.z + (rc() - 0.5) * 1.2, s: 0.22 + 0.12 * rc(), h: 0.1 + 0.35 * rc(), yaw: rc() * Math.PI * 2, tiltX: (rc() - 0.5) * 1.4, tiltZ: (rc() - 0.5) * 1.4, lean: [(rc() - 0.5) * 0.4, (rc() - 0.5) * 0.4] });
    }
    // 近景镜头视野里（机位前 3–26 m、视轴 ±20°、荷花遮罩 > 0.3）再点几朵花、苞和莲蓬，保证前景里读得到
    for (const S of CLOSE_SHOTS) {
      const fx = S.target[0] - S.pos[0], fz = S.target[2] - S.pos[2], fl = Math.hypot(fx, fz);
      let nF = 0, nB = 0, nP = 0;
      for (let t = 0; t < 400 && nF + nB + nP < 16; t++) {
        const d = 3 + 23 * Math.sqrt(rc()), a = (rc() - 0.5) * 0.7;
        const ca = Math.cos(a), sa = Math.sin(a);
        const x = S.pos[0] + (fx * ca - fz * sa) / fl * d, z = S.pos[2] + (fx * sa + fz * ca) / fl * d;
        if (mask.sample(x, z) < 0.3 || depthAt(x, z) < 0.3) continue;
        const p = { x, z, h: 0.5 + 0.9 * rc(), s: 1.2 + 0.5 * rc(), yaw: rc() * Math.PI * 2, tilt: [(rc() - 0.5) * 0.35, (rc() - 0.5) * 0.35] };
        const u = rc();
        if (u < 0.4 && nF < 6) { extraF.push(p); nF++; } else if (u < 0.85 && nB < 8) { extraB.push(p); nB++; } else if (nP < 2) { extraP.push(p); nP++; }
      }
    }
    const fmN = flowerMaterialNear();
    const add = (g, mat, list, fn, name) => { const m = inst(g, mat, list, fn, name); meshes.push(m); closeHi.push(m); return m; };
    add(flowerGeometryNear(1, 0), fmN, extraF.filter((_, i) => i % 2 === 0), flowerFn, 'lotusFlowerNear0');
    add(flowerGeometryNear(0.6, 1), fmN, extraF.filter((_, i) => i % 2 === 1), flowerFn, 'lotusFlowerNear1');
    add(flowerGeometryNear(0, 2), fmN, extraB, flowerFn, 'lotusBudNear');
    add(flowerGeometryNear(-1, 3), fmN, extraP, flowerFn, 'lotusPodNear');
    // 残叶：低处半卷的老叶（老叶变体 3、4）
    add(leafGeometryNear(3), lmN, extraOld.filter((_, i) => i % 2 === 0), raisedFn, 'lotusLeafOldNear0');
    add(leafGeometryNear(4), lmN, extraOld.filter((_, i) => i % 2 === 1), raisedFn, 'lotusLeafOldNear1');
    // 近景的叶柄/花梗：8 棱、带刺点；原叶柄网格里离近景机位近的那部分在近景镜头下隐藏
    const smN = stemMaterialNear();
    const gStemN = new THREE.CylinderGeometry(0.0105, 0.0135, 1, 10, 4, true).translate(0, 0.5, 0);
    const stemFn = (it) => {
      const tx = it.lean[0] * it.h, tz = it.lean[1] * it.h;
      const len = Math.hypot(tx, it.h, tz);
      qt.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.set(tx, it.h, tz).normalize());
      m4.compose(v.set(it.x, level - 0.05, it.z), qt, sc.set(it.r, len + 0.05, it.r));
    };
    // 原有的近处花、苞也换精模
    add(flowerGeometryNear(1, 4), fmN, flowers.filter(isClose), flowerFn, 'lotusFlowerNear2');
    add(flowerGeometryNear(0, 5), fmN, buds.filter(isClose), flowerFn, 'lotusBudNear1');
    const nearStems = [
      ...stemItems.filter(isClose),
      ...[...extraF, ...extraB, ...extraP].map((it) => ({ x: it.x, z: it.z, h: it.h, lean: it.tilt, r: 0.8 })),
      ...extraOld.map((it) => ({ x: it.x, z: it.z, h: it.h, lean: it.lean, r: 0.9 })),
    ];
    add(gStemN, smN, nearStems, stemFn, 'lotusStemNear');
    closeSwap(engine, closeLo, closeHi);
    console.log(`[water] 近景精模：立叶 ${near.length}、补花 ${extraF.length}、苞 ${extraB.length}、莲蓬 ${extraP.length}、残叶 ${extraOld.length}；原模 ${closeLo.map((m) => m.count).join('/')}`);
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
      if (!closeHi.includes(im)) removed += items.length - keep.length;   // 近景副本/精模不计（日志与原来一致）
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
  for (const im of meshes) if (!closeHi.includes(im)) tris += (im.geometry.index.count / 3) * im.count;   // 近景精模另计
  const stats = { lotusMask: mask, leafFloat: leafFloat.length, leafRaised: leafRaised.length, flowers: flowers.length, buds: buds.length, reeds: reeds.length, calamus: calamus.length, tris };
  return { group, meshes, cullByFootprints, stats, mask };
}
