// 大水法"猎犬逐鹿"铜像：梅花鹿 + 猎犬（SDF 雕塑，烘焙方式同 zodiac.js）。
// 解剖按真实动物分块：躯干（胸、腹、臀、鬐甲）、颈、头（颅、面、耳、内嵌的眼），四肢逐节（肩 / 臂 / 肘 /
// 前臂 / 腕 / 掌 / 球节 / 系 / 蹄；股 / 膝 / 胫 / 飞节 / 跖），关节处有骨突，上段有肌肉块——不是等粗的管子。
// 毛发同生肖：几何不雕细毛，烘焙 eng（毛流方向 + 类型）由 fountain/bronze.js 在着色器里刻出。
// 名义坐标：米，地面（底座顶面）y = 0，面朝 +Z。鹿肩高 ≈ 1.0，犬肩高 ≈ 0.62；放置时按 slot.size 缩放。
//   import { animalGeometry } from '../sculpt/animals.js';
//   const { geo, spout, spoutDir } = await animalGeometry('hound', 1, lod);   // 犬有三种姿态 0..2
import { meshSDF } from './mesher.js';
import { loadOrBuild } from '../core/cache.js';
import { bakeAux, bakeEng, partOf as P, partE as E, partER as ER, partC as C, partBX as BX, partT as T, earPart, eyeParts } from './zodiac.js';
import { sd, smin, smax, clamp, sstep, vnoise3, Group, bezier, rotX, rotY, mmul, mv, mT, norm, sub, add, scale, cross, dot, len, hash1 } from './sdf.js';

export const ANIMAL_VERSION = 4;   // v4：毛流改为逐顶点方向（flw）；新增 lod 2

/**
 * 一条腿：pts = 关节点（自上而下），radii = 各点半径，knobs = 关节骨突 [点序号, 半径, 偏移]。
 * 每段用圆锥台连接，上段与躯干大圆滑融合，下段小圆滑（关节清楚）。
 */
function leg(g, pts, radii, knobs = [], kTop = 0.05) {
  for (let i = 0; i < pts.length - 1; i++) g.add(C(pts[i], pts[i + 1], radii[i], radii[i + 1], i === 0 ? kTop : i === 1 ? 0.02 : 0.008));
  for (const [i, r, off] of knobs) g.add(E(add(pts[i], off || [0, 0, 0]), [r * 0.8, r, r], 0.01));
}
/** 偶蹄（鹿）：两瓣楔形蹄 */
function hoofCloven(g, p, dir) {
  const d = norm(dir);
  for (const s of [1, -1]) g.add(C(add(p, [0.011 * s, 0.025, 0]), add(add(p, scale(d, 0.045)), [0.009 * s, 0.004, 0]), 0.017, 0.009, 0.006));
}
/** 犬爪：掌垫 + 四趾 */
function paw(g, p, dir) {
  const d = norm([dir[0], 0, dir[2]]);
  const sd_ = [d[2], 0, -d[0]];
  g.add(E(add(p, [0, 0.018, 0]), [0.025, 0.018, 0.028], 0.01));
  for (let i = 0; i < 4; i++) {
    const o = (i - 1.5) * 0.012;
    g.add(E(add(add(p, scale(sd_, o)), add(scale(d, 0.024 - Math.abs(i - 1.5) * 0.004), [0, 0.01, 0])), [0.008, 0.009, 0.01], 0.004));
  }
}

// ------------------------------------------------------------------ 梅花鹿：昂首回望、右前蹄抬起的惊立姿态
function deer() {
  const g = new Group([], 0.05);
  g.add(E([0, 0.86, 0.27], [0.14, 0.2, 0.21], 0.08));     // 胸
  g.add(E([0, 0.86, -0.05], [0.145, 0.165, 0.3], 0.08));  // 腹（上提）
  g.add(E([0, 0.91, -0.37], [0.14, 0.15, 0.17], 0.08));   // 臀
  g.add(E([0, 1.0, 0.2], [0.07, 0.07, 0.16], 0.06));      // 鬐甲
  for (const s of [1, -1]) {
    g.add(ER([0.09 * s, 0.86, 0.28], rotX(-0.35), [0.06, 0.16, 0.09], 0.05));    // 肩胛肌
    g.add(ER([0.09 * s, 0.8, -0.38], rotX(0.25), [0.065, 0.17, 0.13], 0.05));    // 股肌
  }
  // 颈：粗根细梢，前缘弧
  g.add(C([0, 0.94, 0.34], [0, 1.3, 0.56], 0.12, 0.065, 0.08));
  g.add(ER([0, 1.06, 0.45], rotX(-0.6), [0.06, 0.13, 0.055], 0.07));            // 喉颈下缘
  // 头（向右回望）
  const hr = rotY(0.35);
  const HC = [0, 1.36, 0.6];
  const H = (p) => add(mv(hr, p[0], p[1], p[2]), HC);
  const hg = new Group([], 0.015);
  hg.add(E([0, 0.0, -0.01], [0.058, 0.062, 0.075], 0.03));
  hg.add(BX([0, 0.01, 0.0], [0, -0.05, 0.2], 0.048, 0.05, 0.022, 0.026, 0.02, 0.03));   // 面（窄长）
  hg.add(E([0, -0.05, 0.2], [0.024, 0.024, 0.022], 0.012));                             // 鼻镜
  for (const s of [1, -1]) hg.add(ER([0.012 * s, -0.045, 0.218], rotY(0.4 * s), [0.005, 0.007, 0.006], 0.003, { sub: true }));
  hg.add(P((x, y, z) => smax(sd.ellipsoid(x, y + 0.072, z - 0.17, 0.02, 0.003, 0.04), 0.13 - z, 0.006), [0, -0.072, 0.17], 0.04, 0.003, { sub: true }));
  for (const s of [1, -1]) hg.add(earPart([0.04 * s, 0.045, -0.03], [0.13 * s, 0.1, -0.06], [0.3 * s, 0.4, 1], 0.032, 0.004, 0.85, 0.012, 0.35, 0.004));
  eyeParts(hg, [0.042, 0.02, 0.05], 0.014, [0.85, 0.1, 0.5], { w: 0.9, h: 0.5, tilt: 0.1, lid: 0.18 });
  // 鹿角：主枝向后上弯，眉叉向前，上部两叉
  const antl = new Group([], 0.008);
  for (const s of [1, -1]) {
    const beam = bezier([0.03 * s, 0.06, -0.02], [0.1 * s, 0.2, -0.06], [0.14 * s, 0.36, -0.03], [0.12 * s, 0.5, 0.04], 12);
    antl.add(T(beam, 0.021, 0.008, 0.01, [40, 0.0012]));
    antl.add(T([[0.055 * s, 0.12, -0.04], [0.075 * s, 0.16, 0.06], [0.07 * s, 0.19, 0.12]], 0.012, 0.005, 0.008));
    antl.add(T([[0.135 * s, 0.33, -0.04], [0.17 * s, 0.38, -0.11], [0.19 * s, 0.43, -0.15]], 0.011, 0.004, 0.008));
    antl.add(E([0.03 * s, 0.065, -0.02], [0.022, 0.014, 0.022], 0.006));                 // 角基（珍珠盘）
  }
  g.add(P((x, y, z) => { const q = mv(mT(hr), x - HC[0], y - HC[1], z - HC[2]); return Math.min(hg.eval(q[0], q[1], q[2]), antl.eval(q[0], q[1], q[2])); }, H([0, 0.15, 0]), 0.45, 0.03));
  g.add(C([0, 0.93, -0.53], [0, 0.86, -0.6], 0.038, 0.022, 0.03));                     // 短尾
  // 前腿：左腿直立，右前腿抬起（腕关节屈）
  for (const s of [1, -1]) {
    const lift = s > 0;
    const sh = [0.095 * s, 0.84, 0.32];
    const el = lift ? [0.11 * s, 0.63, 0.3] : [0.1 * s, 0.6, 0.24];
    const kn = lift ? [0.11 * s, 0.53, 0.47] : [0.095 * s, 0.33, 0.27];
    const fe = lift ? [0.105 * s, 0.33, 0.43] : [0.095 * s, 0.09, 0.27];
    const ho = lift ? [0.105 * s, 0.27, 0.39] : [0.095 * s, 0.025, 0.29];
    leg(g, [sh, el, kn, fe, ho], [0.075, 0.05, 0.03, 0.019, 0.016], [[2, 0.03, [0, 0, 0.008]], [3, 0.023, [0, 0, -0.004]]]);
    hoofCloven(g, lift ? [0.105 * s, 0.25, 0.37] : [0.095 * s, 0.0, 0.29], lift ? [0, -0.6, -0.5] : [0, 0, 1]);
    // 后腿：股—膝—胫—飞节（向后尖）—跖—球节—蹄
    const hip = [0.1 * s, 0.9, -0.36];
    const st = [0.11 * s, 0.66, -0.22];
    const hk = s > 0 ? [0.1 * s, 0.42, -0.5] : [0.1 * s, 0.43, -0.46];
    const fe2 = s > 0 ? [0.1 * s, 0.1, -0.44] : [0.1 * s, 0.1, -0.4];
    const ho2 = s > 0 ? [0.1 * s, 0.025, -0.42] : [0.1 * s, 0.025, -0.38];
    leg(g, [hip, st, hk, fe2, ho2], [0.1, 0.058, 0.03, 0.019, 0.016], [[2, 0.028, [0, 0.01, -0.015]], [3, 0.022, [0, 0, -0.004]]]);
    hoofCloven(g, [ho2[0], 0.0, ho2[2]], [0, 0, 1]);
  }
  const tex = (x, y, z) => {
    // 梅花斑：背部与体侧成行的浅凹圆点（行间错位、大小不一）
    if (y > 0.72 && y < 1.04 && z > -0.55 && z < 0.42 && Math.abs(x) > 0.03) {
      const sx = y * 20, row = Math.floor(sx);
      const sz = z * 20 + (row & 1) * 0.5 + hash1(row * 3.1) * 0.6;
      const fx = sx - row - 0.5, fz = sz - Math.floor(sz) - 0.5;
      const rr = 0.16 + 0.1 * hash1(Math.floor(sz) * 7.7 + row);
      return 0.0028 * (1 - sstep(rr, rr + 0.08, Math.hypot(fx, fz))) * sstep(0.74, 0.8, y);
    }
    return 0;
  };
  const flow = (x, y, z) => {
    if (y > 1.25) { const f = mv(hr, 0, -0.3, -1); return [f[0], f[1], f[2], 1]; }        // 头：向后
    if (y < 0.62) return [0, -1, 0, 1];                                                      // 腿：向下
    if (z > 0.3 && y > 0.9) return [0, -0.5, -0.8, 1];                                       // 颈
    const n = norm([x * 0.3, -0.35, -1]);
    return [n[0], n[1], n[2], 1];
  };
  return { g, tex, flow, bounds: { min: [-0.45, 0, -0.75], max: [0.45, 2.05, 0.95] }, spout: H([0, -0.075, 0.21]), spoutDir: norm(mv(hr, 0, 0.6, 1)) };
}

// ------------------------------------------------------------------ 猎犬：深胸细腰，三种奔跑 / 腾空 / 扑起姿态，张口喷水
// 关节点直接给出（名义坐标，躯干在 y≈0.5），比角度链更好控制形体
const HOUND_POSES = [
  { // 伸展奔跑：前腿前伸、后腿后蹬
    pitch: 0.0, lift: 0.0, head: 0.05, tail: 0.25,
    front: [[[0.06, 0.47, 0.28], [0.065, 0.32, 0.38], [0.06, 0.2, 0.5], [0.06, 0.12, 0.58], [0.06, 0.08, 0.63]], [[-0.06, 0.47, 0.28], [-0.065, 0.3, 0.33], [-0.06, 0.12, 0.38], [-0.06, 0.05, 0.42], [-0.06, 0.0, 0.46]]],
    hind: [[[0.065, 0.5, -0.24], [0.07, 0.36, -0.2], [0.065, 0.26, -0.42], [0.065, 0.15, -0.55], [0.065, 0.1, -0.62]], [[-0.065, 0.5, -0.24], [-0.07, 0.35, -0.16], [-0.065, 0.2, -0.32], [-0.065, 0.06, -0.38], [-0.065, 0.0, -0.42]]],
  },
  { // 收拢腾空：四腿收于腹下
    pitch: -0.05, lift: 0.06, head: -0.1, tail: 0.5,
    front: [[[0.06, 0.47, 0.28], [0.065, 0.36, 0.2], [0.06, 0.27, 0.06], [0.06, 0.24, 0.0], [0.06, 0.23, -0.05]], [[-0.06, 0.47, 0.28], [-0.065, 0.35, 0.22], [-0.06, 0.25, 0.1], [-0.06, 0.2, 0.05], [-0.06, 0.18, 0.0]]],
    hind: [[[0.065, 0.5, -0.24], [0.07, 0.4, -0.06], [0.065, 0.28, -0.14], [0.065, 0.22, -0.02], [0.065, 0.2, 0.04]], [[-0.065, 0.5, -0.24], [-0.07, 0.38, -0.04], [-0.065, 0.26, -0.1], [-0.065, 0.2, 0.0], [-0.065, 0.18, 0.06]]],
  },
  { // 扑起：前身抬高，后腿蹲撑
    pitch: -0.4, lift: 0.0, head: 0.3, tail: 0.1,
    front: [[[0.06, 0.6, 0.24], [0.065, 0.5, 0.36], [0.06, 0.48, 0.5], [0.06, 0.43, 0.56], [0.06, 0.4, 0.6]], [[-0.06, 0.6, 0.24], [-0.065, 0.47, 0.33], [-0.06, 0.4, 0.46], [-0.06, 0.34, 0.5], [-0.06, 0.3, 0.53]]],
    hind: [[[0.065, 0.42, -0.24], [0.07, 0.25, -0.12], [0.065, 0.16, -0.32], [0.065, 0.05, -0.26], [0.065, 0.0, -0.22]], [[-0.065, 0.42, -0.24], [-0.07, 0.25, -0.1], [-0.065, 0.16, -0.3], [-0.065, 0.05, -0.24], [-0.065, 0.0, -0.2]]],
  },
];

function hound(poseIdx) {
  const pose = HOUND_POSES[poseIdx % HOUND_POSES.length];
  const g = new Group([], 0.04);
  const Bm = rotX(pose.pitch);
  const piv = [0, 0.48, -0.24];
  const Tf = (p) => add(mv(Bm, p[0] - piv[0], p[1] - piv[1], p[2] - piv[2]), add(piv, [0, pose.lift, 0]));
  g.add(ER(Tf([0, 0.46, 0.19]), Bm, [0.095, 0.155, 0.16], 0.07));     // 深胸
  g.add(ER(Tf([0, 0.53, -0.04]), Bm, [0.066, 0.075, 0.19], 0.07));    // 细腰（上收）
  g.add(ER(Tf([0, 0.52, -0.22]), Bm, [0.085, 0.095, 0.11], 0.06));    // 臀
  for (const s of [1, -1]) {
    g.add(ER(Tf([0.065 * s, 0.47, 0.26]), mmul(Bm, rotX(-0.4)), [0.04, 0.11, 0.06], 0.04));   // 肩
    g.add(ER(Tf([0.06 * s, 0.45, -0.24]), mmul(Bm, rotX(0.3)), [0.045, 0.12, 0.085], 0.04));  // 股
  }
  const neckBase = Tf([0, 0.55, 0.3]);
  const hr = mmul(Bm, rotX(-pose.head - 0.25));
  const headC = Tf([0, 0.74, 0.44]);
  const H = (p) => add(mv(hr, p[0], p[1], p[2]), headC);
  g.add(C(neckBase, H([0, -0.025, -0.04]), 0.07, 0.042, 0.05));
  const hg = new Group([], 0.012);
  hg.add(E([0, 0.005, -0.01], [0.045, 0.048, 0.06], 0.025));
  hg.add(BX([0, 0.012, 0.02], [0, 0.0, 0.17], 0.034, 0.024, 0.016, 0.015, 0.012, 0.025));      // 上颌（长吻）
  hg.add(BX([0, -0.03, 0.0], [0, -0.052, 0.14], 0.03, 0.014, 0.012, 0.008, 0.007, 0.015));     // 下颌（张开）
  hg.add(E([0, 0.004, 0.172], [0.016, 0.013, 0.011], 0.007));                                  // 鼻头
  hg.add(P((x, y, z) => smax(sd.ellipsoid(x, y + 0.02, z - 0.11, 0.02, 0.012, 0.07), 0.03 - z, 0.008), [0, -0.02, 0.11], 0.08, 0.004, { sub: true })); // 口腔
  for (const s of [1, -1]) {
    hg.add(C([0.014 * s, -0.006, 0.15], [0.013 * s, -0.022, 0.152], 0.004, 0.001, 0.002));     // 犬齿
    hg.add(earPart([0.032 * s, 0.035, -0.025], [0.07 * s, 0.04, -0.09], [0.6 * s, 0.7, 0.2], 0.022, 0.004, 0.5, 0.01, 0.5, 0.008)); // 玫瑰耳（向后折）
  }
  eyeParts(hg, [0.028, 0.02, 0.045], 0.01, [0.55, 0.1, 0.83], { w: 0.85, h: 0.45, lid: 0.2 });
  g.add(P((x, y, z) => { const q = mv(mT(hr), x - headC[0], y - headC[1], z - headC[2]); return hg.eval(q[0], q[1], q[2]); }, H([0, 0, 0.06]), 0.18, 0.03));
  // 项圈
  {
    const c = add(neckBase, scale(sub(H([0, -0.025, -0.04]), neckBase), 0.55)), ax = norm(sub(H([0, -0.025, -0.04]), neckBase));
    g.add(P((x, y, z) => { const q = sub([x, y, z], c); const h = dot(q, ax); const r = len(sub(q, scale(ax, h))); return Math.hypot(Math.max(Math.abs(h) - 0.012, 0), r - 0.058) - 0.006; }, c, 0.08, 0.006));
  }
  // 尾：长而弯
  const tb = Tf([0, 0.54, -0.31]);
  g.add(T(bezier(tb, add(tb, [0, 0.04 + pose.tail * 0.1, -0.15]), add(tb, [0.04, pose.tail * 0.25, -0.3]), null, 10), 0.02, 0.007, 0.02));
  // 腿（关节点给定；肘、腕、飞节骨突）
  pose.front.forEach((pts, i) => {
    const P2 = pts.map((p) => (i >= 0 ? Tf(p) : p));
    leg(g, P2, [0.055, 0.03, 0.019, 0.016, 0.015], [[1, 0.026, [0, 0, -0.01]], [2, 0.02, [0, 0, 0]]], 0.04);
    paw(g, P2[4], sub(P2[4], P2[3]));
  });
  pose.hind.forEach((pts) => {
    const P2 = pts.map((p) => Tf(p));
    leg(g, P2, [0.07, 0.036, 0.02, 0.016, 0.015], [[1, 0.028, [0, 0, 0.01]], [2, 0.022, [0, 0.008, -0.012]]], 0.04);
    paw(g, P2[4], sub(P2[4], P2[3]));
  });
  const tex = () => 0;
  const flow = (x, y, z) => {
    if (y < 0.35) return [0, -1, 0, 1];
    const n = norm([x * 0.2, -0.2, -1]);
    return [n[0], n[1], n[2], 1];
  };
  // 底部支撑：腾空的犬由一段铜铸水草 / 岩座撑起（与底座相连）
  let sup = null;
  if (pose.lift > 0.02 || poseIdx === 1) {
    const c = Tf([0, 0.4, -0.02]);
    sup = (x, y, z) => smin(sd.roundCone(x, y, z, c[0], 0, c[2], c[0], c[1], c[2], 0.045, 0.032) + 0.004 * Math.sin(y * 90 + Math.atan2(x - c[0], z - c[2]) * 3), sd.ellipsoid(x - c[0], y, z - c[2], 0.12, 0.05, 0.12), 0.04);
  }
  return { g, tex, flow, sup, bounds: { min: [-0.3, 0, -0.85], max: [0.3, 1.15, 0.9] }, spout: H([0, -0.02, 0.16]), spoutDir: norm(mv(hr, 0, 0.25, 1)) };
}

export function animalSdf(kind, variant = 0, relief = true) {
  const A = kind === 'deer' ? deer() : hound(variant);
  const band = 0.012;
  const sdf = (x, y, z) => {
    let d = A.g.eval(x, y, z);
    const ad = Math.abs(d);
    if (relief && ad < band) d += A.tex(x, y, z) * (1 - sstep(band * 0.5, band, ad));
    if (A.sup) d = smin(d, A.sup(x, y, z), 0.03);
    return Math.max(d, -y);
  };
  return { ...A, sdf };
}

export function buildAnimalGeometry(kind, variant = 0, lod = 0, detail = 1, relief = true) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const A = animalSdf(kind, variant, relief);
  const f = 1 / Math.sqrt(Math.max(0.05, detail));
  const cell = (kind === 'deer' ? [0.0045, 0.011, 0.018] : [0.0035, 0.009, 0.016])[lod] * f;   // lod 2 = 远景
  const geo = meshSDF(A.sdf, { min: A.bounds.min.map((v) => v - cell * 2), max: A.bounds.max.map((v) => v + cell * 2), cell, smooth: 1, smoothFactor: 0.4, project: 1, bandScale: 1.6 });
  bakeAux(geo, A.sdf, { aoDist: 0.06, cavDist: 0.006 });
  bakeEng(geo, A.flow);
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
