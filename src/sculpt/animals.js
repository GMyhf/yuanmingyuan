// 大水法"猎犬逐鹿"铜像：梅花鹿 + 猎犬（SDF 雕塑，烘焙方式同 zodiac.js）。
// 名义坐标：米，地面（底座顶面）y = 0，面朝 +Z。鹿肩高 ≈ 1.0，犬肩高 ≈ 0.62；放置时按 slot.size 缩放。
//   import { animalGeometry } from '../sculpt/animals.js';
//   const { geo, spout, spoutDir } = await animalGeometry('hound', 1, lod);   // 犬有三种姿态 0..2
import { meshSDF } from './mesher.js';
import { loadOrBuild } from '../core/cache.js';
import { bakeAux } from './zodiac.js';
import { sd, smin, smax, clamp, sstep, vnoise3, fbm3, Group, bezier, rotX, rotY, rotZ, mv, mT, norm, sub, add, scale, cross } from './sdf.js';

export const ANIMAL_VERSION = 2;

const P = (f, c, r, k, extra) => ({ f, c, r, k, ...(extra || {}) });
const E = (c, r, k = 0.02, extra) => P((x, y, z) => sd.ellipsoid(x - c[0], y - c[1], z - c[2], r[0], r[1], r[2]), c, Math.max(...r), k, extra);
const ER = (c, m, r, k = 0.02, extra) => {
  const mt = mT(m);
  return P((x, y, z) => { const q = mv(mt, x - c[0], y - c[1], z - c[2]); return sd.ellipsoid(q[0], q[1], q[2], r[0], r[1], r[2]); }, c, Math.max(...r), k, extra);
};
const C = (a, b, ra, rb, k = 0.02, extra) => P((x, y, z) => sd.roundCone(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], ra, rb),
  [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + Math.max(ra, rb), k, extra);

/** 腿链：起点 + 各段长度 + 各段与竖直向下方向的夹角（弧度，正 = 向前 +Z） */
function legChain(start, lens, angs) {
  const pts = [start];
  let p = start;
  for (let i = 0; i < lens.length; i++) {
    p = [p[0], p[1] - Math.cos(angs[i]) * lens[i], p[2] + Math.sin(angs[i]) * lens[i]];
    pts.push(p);
  }
  return pts;
}
function addLeg(g, pts, radii, k = 0.03) {
  for (let i = 0; i < pts.length - 1; i++) g.add(C(pts[i], pts[i + 1], radii[i], radii[i + 1], i === 0 ? k * 1.5 : k * 0.5));
}
/** 扁耳 */
function ear(base, tip, n, w, t) {
  n = norm(n);
  const sh = scale(n, t + w * 0.5);
  return P((x, y, z) => {
    const rc = sd.roundCone(x, y, z, base[0], base[1], base[2], tip[0], tip[1], tip[2], w, w * 0.3);
    const h = (x - base[0]) * n[0] + (y - base[1]) * n[1] + (z - base[2]) * n[2];
    let d = smax(rc, Math.abs(h) - t, t);
    const c2 = sd.roundCone(x, y, z, base[0] + sh[0], base[1] + sh[1], base[2] + sh[2], tip[0] + sh[0] * 0.8, tip[1] + sh[1] * 0.8, tip[2] + sh[2] * 0.8, w * 0.8, w * 0.2);
    return smax(d, -c2, t * 0.6);
  }, [(base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, (base[2] + tip[2]) / 2], Math.hypot(tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]) / 2 + w + t, 0.02);
}
function hairTex(x, y, z, flow, freq, amp) {
  const a = Math.abs(flow[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(flow, a)), v = cross(flow, u);
  const n1 = vnoise3((x * u[0] + y * u[1] + z * u[2]) * freq, (x * v[0] + y * v[1] + z * v[2]) * freq, (x * flow[0] + y * flow[1] + z * flow[2]) * freq * 0.15);
  return amp * (1 - sstep(0.0, 0.25, Math.abs(n1)));
}

// ------------------------------------------------------------------ 梅花鹿：昂首回望、右前蹄抬起的惊立姿态
function deer() {
  const g = new Group([], 0.05);
  g.add(E([0, 0.84, 0.3], [0.16, 0.21, 0.23], 0.08));    // 胸
  g.add(E([0, 0.83, -0.05], [0.15, 0.16, 0.34], 0.08));  // 腹
  g.add(E([0, 0.88, -0.38], [0.15, 0.17, 0.18], 0.08));  // 臀
  g.add(C([0, 0.92, 0.36], [0.0, 1.3, 0.56], 0.13, 0.075, 0.07));   // 颈
  // 头（向右回望）
  const hr = rotY(0.35);
  const H = (p) => add(mv(hr, p[0], p[1], p[2]), [0, 1.36, 0.6]);
  g.add(ER(H([0, 0, 0]), hr, [0.065, 0.07, 0.085], 0.04));
  g.add(C(H([0, -0.01, 0.04]), H([0, -0.07, 0.2]), 0.055, 0.03, 0.04));
  g.add(ER(H([0, -0.08, 0.205]), hr, [0.03, 0.025, 0.025], 0.015));
  for (const s of [1, -1]) {
    g.add(ER(H([0.045 * s, 0.025, 0.06]), hr, [0.016, 0.016, 0.016], 0.008));      // 眼
    g.add(ear(H([0.05 * s, 0.06, -0.03]), H([0.15 * s, 0.11, -0.06]), mv(hr, 0.3 * s, 0.2, 1), 0.035, 0.006));
    g.add(P((x, y, z) => { const q = mv(mT(hr), x, y - 1.36, z - 0.6); return sd.ellipsoid(q[0] - 0.012 * s, q[1] + 0.07, q[2] - 0.225, 0.006, 0.008, 0.01); }, H([0.012 * s, -0.07, 0.225]), 0.02, 0.004, { sub: true }));
    // 鹿角：主枝向后上弯，三个分叉
    const beam = bezier(H([0.03 * s, 0.07, -0.01]), H([0.1 * s, 0.22, -0.05]), H([0.14 * s, 0.38, -0.02]), H([0.12 * s, 0.52, 0.05]), 12);
    g.add(P(tube(beam, 0.022, 0.008, 60, 0.0015), H([0.1 * s, 0.3, -0.02]), 0.3, 0.01));
    g.add(P(tube([H([0.06 * s, 0.13, -0.03]), H([0.08 * s, 0.17, 0.08]), H([0.07 * s, 0.2, 0.13])], 0.012, 0.005), H([0.07 * s, 0.17, 0.05]), 0.12, 0.008));
    g.add(P(tube([H([0.135 * s, 0.33, -0.04]), H([0.17 * s, 0.38, -0.11]), H([0.19 * s, 0.43, -0.15])], 0.011, 0.004), H([0.16 * s, 0.38, -0.1]), 0.12, 0.008));
  }
  g.add(P((x, y, z) => { const q = mv(mT(hr), x, y - 1.36, z - 0.6); return sd.ellipsoid(q[0], q[1] + 0.095, q[2] - 0.19, 0.022, 0.004, 0.03); }, H([0, -0.095, 0.19]), 0.04, 0.003, { sub: true }));
  // 短尾
  g.add(C([0, 0.93, -0.52], [0, 0.85, -0.6], 0.04, 0.025, 0.03));
  // 腿：右前抬起
  for (const s of [1, -1]) {
    const lift = s > 0;
    const fp = legChain([0.09 * s, 0.86, 0.33], [0.24, 0.24, 0.2, 0.09], lift ? [-0.5, 0.9, 0.2, -0.2] : [0.05, -0.05, 0.02, 0.05]);
    addLeg(g, fp, [0.075, 0.045, 0.03, 0.024, 0.026]);
    g.add(E(add(fp[4], [0, 0.015, 0.025]), [0.025, 0.02, 0.035], 0.01));
    const hp = legChain([0.1 * s, 0.88, -0.4], [0.27, 0.27, 0.28, 0.08], s > 0 ? [-0.35, 0.55, -0.12, 0.05] : [-0.25, 0.5, -0.15, 0.05]);
    addLeg(g, hp, [0.1, 0.055, 0.032, 0.024, 0.026]);
    g.add(E(add(hp[4], [0, 0.015, 0.025]), [0.025, 0.02, 0.035], 0.01));
  }
  const tex = (x, y, z) => {
    // 梅花斑：背部与体侧的浅凹圆点（成排）
    let d = hairTex(x, y, z, norm([0, -0.3, -1]), 120, 0.0012);
    if (y > 0.7 && y < 1.05 && z > -0.55 && z < 0.45) {
      const sx = y * 22, sz = z * 22 + (Math.floor(y * 22) % 2) * 0.5;
      const fx = sx - Math.floor(sx) - 0.5, fz = sz - Math.floor(sz) - 0.5;
      const r = Math.hypot(fx, fz);
      d += 0.003 * (1 - sstep(0.18, 0.26, r)) * sstep(0.72, 0.8, y);
    }
    return d;
  };
  const spoutH = H([0, -0.09, 0.22]);
  return { g, tex, bounds: { min: [-0.45, 0, -0.75], max: [0.45, 2.05, 0.95] }, spout: spoutH, spoutDir: norm(mv(hr, 0, 0.6, 1)) };
}

function tube(pts, ra, rb, rings = 0, ringAmp = 0) {
  return (x, y, z) => {
    let best = 1e9;
    const n = pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1];
      const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
      const l2 = bax * bax + bay * bay + baz * baz;
      let h = ((x - a[0]) * bax + (y - a[1]) * bay + (z - a[2]) * baz) / l2;
      h = h < 0 ? 0 : h > 1 ? 1 : h;
      const t = (i + h) / n;
      let r = ra + (rb - ra) * t;
      if (rings) r -= ringAmp * Math.abs(Math.sin(t * rings));
      const d = Math.hypot(x - a[0] - bax * h, y - a[1] - bay * h, z - a[2] - baz * h) - r;
      if (d < best) best = d;
    }
    return best;
  };
}

// ------------------------------------------------------------------ 猎犬：细腰深胸，三种奔跑/扑跃姿态，张口喷水
const HOUND_POSES = [
  // 伸展奔跑：前腿前伸、后腿后蹬
  { body: [0, 0, 0], front: [[0.9, 0.5, 0.6, 0.5], [0.6, 0.2, 0.3, 0.6]], hind: [[-0.9, -0.3, -1.1, -1.3], [-0.6, -0.1, -0.9, -1.0]], head: 0.0, tail: 0.3 },
  // 收拢腾空：四腿收于腹下
  { body: [0, 0.04, 0], front: [[-0.3, -0.9, -0.2, 0.3], [-0.1, -0.7, 0.0, 0.4]], hind: [[0.5, 1.0, 0.4, 0.2], [0.3, 0.8, 0.2, 0.1]], head: -0.15, tail: 0.6 },
  // 扑起：前身抬高，后腿蹲撑
  { body: [-0.35, 0.05, 0], front: [[0.2, -0.6, -0.3, 0.2], [0.4, -0.4, -0.1, 0.3]], hind: [[0.7, -0.6, 0.15, 0.0], [0.6, -0.5, 0.2, 0.0]], head: 0.25, tail: 0.1 },
];

function hound(poseIdx) {
  const pose = HOUND_POSES[poseIdx % HOUND_POSES.length];
  const g = new Group([], 0.04);
  const pitch = pose.body[0], lift = pose.body[1];
  const B = rotX(pitch);
  const T = (p) => add(mv(B, p[0], p[1] - 0.48, p[2]), [0, 0.48 + lift, 0]);
  g.add(ER(T([0, 0.46, 0.2]), B, [0.1, 0.16, 0.17], 0.07));     // 深胸
  g.add(ER(T([0, 0.5, -0.04]), B, [0.075, 0.085, 0.2], 0.07));  // 细腰
  g.add(ER(T([0, 0.52, -0.22]), B, [0.09, 0.1, 0.11], 0.06));   // 臀
  const neckBase = T([0, 0.56, 0.3]);
  const hr = mmul3(B, rotX(-pose.head));
  const headC = add(T([0, 0.74, 0.44]), [0, 0, 0]);
  const H = (p) => add(mv(hr, p[0], p[1], p[2]), headC);
  g.add(C(neckBase, H([0, -0.03, -0.03]), 0.07, 0.045, 0.05));
  g.add(ER(H([0, 0, 0]), hr, [0.05, 0.052, 0.065], 0.03));
  g.add(C(H([0, 0.0, 0.04]), H([0, -0.012, 0.165]), 0.04, 0.024, 0.03));   // 上颌
  g.add(C(H([0, -0.04, 0.03]), H([0, -0.055, 0.14]), 0.026, 0.016, 0.02)); // 下颌（张开）
  g.add(ER(H([0, -0.002, 0.172]), hr, [0.018, 0.015, 0.012], 0.008));      // 鼻头
  g.add(P((x, y, z) => { const q = mv(mT(hr), x - headC[0], y - headC[1], z - headC[2]); return smax(sd.ellipsoid(q[0], q[1] + 0.028, q[2] - 0.11, 0.022, 0.012, 0.07), 0.03 - q[2], 0.01); }, H([0, -0.028, 0.11]), 0.08, 0.005, { sub: true }));
  for (const s of [1, -1]) {
    g.add(ER(H([0.032 * s, 0.022, 0.05]), hr, [0.011, 0.011, 0.011], 0.006));
    // 玫瑰耳：向后折叠
    g.add(ear(H([0.035 * s, 0.04, -0.02]), H([0.07 * s, 0.03, -0.1]), mv(hr, 1 * s, 0.6, 0.1), 0.03, 0.005));
    // 项圈
  }
  g.add(P((x, y, z) => { const c = add(mix(neckBase, H([0, -0.03, -0.03]), 0.55), [0, 0, 0]); const ax = norm(sub(H([0, -0.03, -0.03]), neckBase)); const q = sub([x, y, z], c); const h = q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2]; const r = Math.hypot(q[0] - ax[0] * h, q[1] - ax[1] * h, q[2] - ax[2] * h); return Math.hypot(Math.max(Math.abs(h) - 0.012, 0), r - 0.06) - 0.006; }, mix(neckBase, H([0, -0.03, -0.03]), 0.55), 0.09, 0.006));
  // 尾：长而弯
  const tb = T([0, 0.55, -0.3]);
  const tail = bezier(tb, add(tb, [0, 0.05 + pose.tail * 0.1, -0.15]), add(tb, [0.04, pose.tail * 0.25, -0.3]), null, 10);
  g.add(P(tube(tail, 0.022, 0.008), add(tb, [0, 0.1, -0.15]), 0.25, 0.02));
  // 腿
  for (const [si, s] of [[0, 1], [1, -1]]) {
    const fp = legChain(T([0.06 * s, 0.55, 0.26]), [0.17, 0.2, 0.08, 0.05], pose.front[si]);
    addLeg(g, fp, [0.06, 0.035, 0.022, 0.02, 0.022], 0.03);
    g.add(E(fp[4], [0.024, 0.018, 0.03], 0.01));
    const hp = legChain(T([0.065 * s, 0.56, -0.24]), [0.19, 0.2, 0.13, 0.05], pose.hind[si]);
    addLeg(g, hp, [0.075, 0.04, 0.022, 0.02, 0.022], 0.03);
    g.add(E(hp[4], [0.024, 0.018, 0.03], 0.01));
  }
  const tex = (x, y, z) => hairTex(x, y, z, norm([0, -0.2, -1]), 140, 0.0009) + 0.0008 * fbm3(x * 40, y * 40, z * 40, 2);
  // 底部支撑：跃起的犬由一段铜铸水草/岩座撑起（与地面相连）
  let sup = null;
  if (lift > 0.02 || poseIdx === 1) {
    const c = T([0, 0.4, -0.02]);
    sup = (x, y, z) => smin(sd.roundCone(x, y, z, c[0], 0, c[2], c[0], c[1], c[2], 0.05, 0.035) + 0.004 * Math.sin(y * 90 + Math.atan2(x - c[0], z - c[2]) * 3), sd.ellipsoid(x - c[0], y, z - c[2], 0.12, 0.05, 0.12), 0.04);
  }
  return { g, tex, sup, bounds: { min: [-0.3, 0, -0.75], max: [0.3, 1.15, 0.85] }, spout: H([0, -0.028, 0.17]), spoutDir: norm(mv(hr, 0, 0.25, 1)) };
}
function mmul3(a, b) { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return r; }
function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

export function animalSdf(kind, variant = 0) {
  const A = kind === 'deer' ? deer() : hound(variant);
  const band = 0.012;
  const sdf = (x, y, z) => {
    let d = A.g.eval(x, y, z);
    const ad = Math.abs(d);
    if (ad < band) d += A.tex(x, y, z) * (1 - sstep(band * 0.5, band, ad));
    if (A.sup) d = smin(d, A.sup(x, y, z), 0.03);
    return Math.max(d, -y);
  };
  return { ...A, sdf };
}

export function buildAnimalGeometry(kind, variant = 0, lod = 0, detail = 1) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const A = animalSdf(kind, variant);
  const f = 1 / Math.sqrt(Math.max(0.05, detail));
  const cell = (kind === 'deer' ? [0.0045, 0.011] : [0.0035, 0.009])[lod] * f;
  const geo = meshSDF(A.sdf, { min: A.bounds.min.map((v) => v - cell * 2), max: A.bounds.max.map((v) => v + cell * 2), cell, smooth: 1, smoothFactor: 0.45, project: 1, bandScale: 1.6 });
  bakeAux(geo, A.sdf, { aoDist: 0.06, cavDist: 0.006 });
  const ms = typeof performance !== 'undefined' ? Math.round(performance.now() - t0) : 0;
  console.log(`[animals] ${kind}${variant} lod${lod}: ${geo.index.count / 3} tris, ${ms} ms`);
  return geo;
}

export async function animalGeometry(kind, variant = 0, lod = 0, detail = 1) {
  const geo = await loadOrBuild(`animal-${kind}${kind === 'deer' ? '' : variant}-l${lod}-v${ANIMAL_VERSION}`, () => buildAnimalGeometry(kind, variant, lod, detail));
  const A = kind === 'deer' ? deer() : hound(variant);
  return { geo, spout: A.spout, spoutDir: A.spoutDir };
}

export function previewAnimal(kind, variant = 0) {
  const A = animalSdf(kind, variant);
  return { sdf: A.sdf, center: kind === 'deer' ? [0, 0.9, 0] : [0, 0.5, 0], radius: kind === 'deer' ? 1.1 : 0.7 };
}
