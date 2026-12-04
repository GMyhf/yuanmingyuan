// 第 8 轮：近景孤赏太湖石精模（"瘦、皱、漏、透"在人眼高度 2–10 m 内读得出）。归属：rockery。
//
//   import { buildTaihuHero } from '../rockery/hero.js';
//   const geo = buildTaihuHero(4100, { kind: 'peak', height: 2.4 });   // 峰石：瘦高、头大腰细、多处贯通孔
//   const geo = buildTaihuHero(4107, { kind: 'lump', height: 1.3 });   // 团石：卧伏、涡洞密布
//
// 与 taihu.js（库变体，鸟瞰/中景用）的区别：
//   瘦 —— 脊线更长、扭转更大，冠部宽于腰部，侧臂多为上翘的"云头"；
//   透 —— 4–8 个沿扁平方向贯通的大孔（孔缘圆润），另有 1–2 个斜穿孔；漏 —— 自顶向下的竖孔；
//   皱 —— 两级 Worley 涡洞（大涡 ≈ 0.2 W、小涡 ≈ 0.07 W）整面挖窝，窝与窝之间留下锐利的棱脊；
//         再叠竖向溶蚀沟（雨水冲刷的"水痕"沟槽）；
//   虫蛀孔道 —— 两组噪声零值面的交线，比库变体更密。
// 只用于近景镜头（shots.js CLOSE_SHOTS）的前景，同步生成（约 1–3 s 一块），不参与散布。
// 输出：底面在 y≈0（向下多留 4% 高度供埋入），aCavity 为 SDF 环境光遮蔽（孔内 → 1）。
import { meshRock, cavityAO, mulberry32, simplex, worley3, smin, smax, sstep, lerp } from './gen.js';
import { roundCone, capsule } from './taihu.js';

const PROFILES = {
  // 自下而上的相对半径：峰石"头重脚轻、中间收腰"，团石下宽上窄
  peak: [[0.80, 0.55, 0.50, 0.72, 1.05, 1.10, 0.66], [0.90, 0.60, 0.46, 0.62, 0.95, 1.12, 0.80], [0.75, 0.70, 0.48, 0.80, 1.10, 0.92, 0.58]],
  lump: [[1.0, 0.92, 0.70, 0.50], [0.95, 1.0, 0.78, 0.55]],
};

export function heroSDF(seed, o = {}) {
  const R = mulberry32((seed * 2654435761) >>> 0 ^ 0x2c1b3c6d);
  const kind = o.kind === 'lump' ? 'lump' : 'peak';
  const peak = kind === 'peak';
  const H = o.height ?? (peak ? 2.4 : 1.2);
  const W = o.width ?? (peak ? H * (0.34 + 0.06 * R()) : H * (1.35 + 0.3 * R()));
  const por = o.porosity ?? 1;
  const prof = PROFILES[kind][Math.floor(R() * PROFILES[kind].length)];
  const N = prof.length;
  const a0 = R() * Math.PI * 2;
  const twist = (R() - 0.5) * (peak ? 1.6 : 0.7);
  const flat = peak ? 0.42 + 0.1 * R() : 0.68 + 0.12 * R();

  // ---- 脊线（拉伸空间：u 横向，v 为扁平方向 / flat）
  const nodes = [];
  let u = 0, v = 0;
  const lean = (R() - 0.5) * W * (peak ? 0.6 : 0.2);
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    if (i > 0) { u += (R() - 0.5) * W * (peak ? 0.42 : 0.3) + lean / N; v += (R() - 0.5) * W * 0.2; }
    const r = W * 0.5 * prof[i] * (0.86 + 0.28 * R());
    const y = peak ? lerp(r * 0.5, H - r * 0.55, t) : lerp(r * 0.55, H - r * 0.7, t);
    nodes.push([u, y, v, r]);
  }
  const cu = nodes.reduce((s, n) => s + n[0], 0) / N, cv = nodes.reduce((s, n) => s + n[2], 0) / N;
  for (const n of nodes) { n[0] -= cu * 0.85; n[2] -= cv * 0.85; }
  const at = (t) => {
    const fi = Math.min(N - 1.001, Math.max(0, t * (N - 1))), i0 = Math.floor(fi), ft = fi - i0;
    const A = nodes[i0], B = nodes[i0 + 1];
    return [lerp(A[0], B[0], ft), lerp(A[1], B[1], ft), lerp(A[2], B[2], ft), lerp(A[3], B[3], ft)];
  };

  // ---- 侧臂：峰石多为上翘的"云头"，团石为伏卧的"鹰嘴"
  const arms = [];
  const nArm = peak ? 3 + Math.floor(R() * 3) : 2 + Math.floor(R() * 2);
  for (let i = 0; i < nArm; i++) {
    const [ax, ay, az, ar] = at(peak ? 0.3 + 0.62 * R() : 0.25 + 0.5 * R());
    const side = (i % 2 ? 1 : -1) * (0.7 + 0.3 * R());
    const reach = ar * (0.9 + 0.9 * R());
    const rise = peak ? ar * (0.2 + 0.9 * R()) : (R() - 0.4) * ar * 0.6;
    arms.push([ax, ay, az, ax + side * reach, Math.min(H - 0.1 * W, ay + rise), az + (R() - 0.5) * reach * 0.5, ar * (0.45 + 0.2 * R()), ar * (0.26 + 0.14 * R())]);   // 臂梢不能太细：细梢被涡洞蚀成悬丝
  }

  // ---- 透：沿扁平方向贯通的大孔；漏：自顶向下的竖孔；斜穿孔
  const holes = [];
  const nT = Math.round((peak ? 4 + R() * 2.5 : 2 + R() * 2) * por);
  for (let i = 0; i < nT; i++) {
    const t = peak ? 0.18 + 0.74 * (i + R() * 0.8) / nT : 0.25 + 0.6 * R();
    const [cx0, cy, cz, cr] = at(t);
    const cx = cx0 + (R() - 0.5) * cr * 0.8;
    const dx = (R() - 0.5) * 0.7, dy = (R() - 0.5) * 0.5;
    const L = W * 2;
    holes.push([cx - dx * L, cy - dy * L, cz - L, cx + dx * L, cy + dy * L, cz + L, cr * (0.26 + 0.18 * R())]);
  }
  for (let i = 0; i < (peak ? 2 : 1); i++) {
    // 斜穿（沿 u 方向斜向打穿一段）
    const [cx, cy, cz, cr] = at(0.3 + 0.55 * R());
    const ang = (R() - 0.5) * 1.2;
    const L = cr * 1.8;
    holes.push([cx - Math.cos(ang) * L, cy - Math.sin(ang) * L * 0.6, cz + cr * 0.3, cx + Math.cos(ang) * L, cy + Math.sin(ang) * L * 0.6, cz - cr * 0.3, cr * (0.18 + 0.1 * R())]);
  }
  if (peak && R() < 0.85 * por) {
    const n = nodes[N - 2];
    holes.push([n[0] + (R() - 0.5) * n[3] * 0.4, H * 1.2, n[2], n[0] + (R() - 0.5) * n[3] * 0.8, H * (0.5 + 0.15 * R()), n[2] + (R() - 0.5) * n[3] * 0.3, n[3] * (0.2 + 0.1 * R())]);
  }

  // ---- 噪声与涡洞
  const s1 = simplex(seed * 11 + 1), s2 = simplex(seed * 11 + 2), s3 = simplex(seed * 11 + 3), s4 = simplex(seed * 11 + 4), s5 = simplex(seed * 11 + 5);
  const f1 = 1.2 / W, f2 = 2.6 / W, f3 = (peak ? 1.45 : 1.25) / W;
  const o1 = R() * 50, o2 = R() * 50, o3 = R() * 50;
  const kU = W * 0.14;
  const rt0 = 0.24 * por;
  const sA = W * 0.21, sB = W * 0.075;          // 大涡、小涡的胞元尺寸（米）
  const wsA = (seed * 31 + 7) | 0, wsB = (seed * 17 + 3) | 0;
  const wo = [0, 0];
  const coreR = 0.3;

  const sdf = (x, y, z) => {
    const ang = a0 + twist * y / H;
    const c = Math.cos(ang), s = Math.sin(ang);
    const pu = c * x - s * z, pv = (s * x + c * z) / flat;
    let d = 1e9;
    for (let i = 0; i < N - 1; i++) {
      const A = nodes[i], B = nodes[i + 1];
      d = smin(d, roundCone(pu, y, pv, A[0], A[1], A[2], B[0], B[1], B[2], A[3], B[3]), kU);
    }
    for (const a of arms) d = smin(d, roundCone(pu, y, pv, a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7]), kU);
    d *= flat;
    if (d > W * 0.4) return d;

    // 团块起伏
    d += 0.10 * W * s1.fbm3(x * f1 + o1, y * f1 * 0.7, z * f1 + o2, 2, 2.1, 0.45);
    // 竖向溶蚀沟（雨水冲刷的长沟，沿 y 拉长）
    const gr = s2.noise3(x * f2 + o2, y * f2 * 0.22, z * f2 + o3);
    d += 0.03 * W * (1 - sstep(0, 0.25, Math.abs(gr)));
    // 虫蛀孔道（底座处减弱）
    const base = sstep(0.05 * H, 0.3 * H, y);
    if (base > 0 && rt0 > 0) {
      const n1 = s3.noise3(x * f3 + o3, y * f3 * 0.8, z * f3 + o1), n2 = s4.noise3(x * f3 + o1, y * f3 * 0.8 + 9.1, z * f3 + o2);
      const tun = (Math.hypot(n1, n2) - rt0 * base) / (f3 * 2.6);
      // 深处不挖（d + T 封顶）：否则石心里出一堆封闭空腔，白白多出网格与求值
      if (d > -0.36 * W) d = smax(d, Math.min(-tun, d + 0.18 * W), 0.04 * W);
    }
    // 域扭曲（孔与涡共用）：孔壁不是正圆柱、窝不是正球面，而是水流冲出的歪扭形状
    const wx = s5.noise3(x * f2 + 7.1, y * f2 * 0.6, z * f2), wy = s5.noise3(x * f2, y * f2 * 0.6 + 3.3, z * f2 + 5.2), wz = s5.noise3(x * f2 + 2.7, y * f2 * 0.6 + 8.4, z * f2);
    const qx = x + wx * 0.07 * W, qy = y + wy * 0.05 * W, qz = z + wz * 0.07 * W;
    // 透 / 漏（孔径沿孔道起伏 ±30%）
    for (const h of holes) {
      const hd = capsule(pu + wx * h[6] * 0.35, y + wy * h[6] * 0.3, pv + wz * h[6] * 0.35 / flat, h[0], h[1], h[2], h[3], h[4], h[5], h[6]) * flat;
      d = smax(d, -hd, 0.05 * W);
    }
    // 皱：大涡（整面挖窝，窝间留棱）
    // 只挖贴近表面的窝（d + 1.1 sA 封顶，同上）
    if (d > -2.2 * sA) {
      worley3(qx / sA + o1, qy / (sA * 1.35) + o2, qz / sA + o3, wsA, wo);   // 竖向拉长 1.35 倍：顺水流方向的长窝
      const rA = (0.44 + 0.14 * wo[1]) * sA;   // 窝半径约为胞元一半：窝窝相叠，窝间留下水蚀圆棱
      d = smax(d, Math.min(rA - wo[0] * sA, d + 1.1 * sA), 0.07 * sA);   // 过渡窄：窝缘是利棱，不是圆鼓包
    }
    // 小涡（只在部分区域密集，模拟"弹子窝"）
    const zone = s5.noise3(x * f1 * 1.3 + 3.0, y * f1, z * f1 * 1.3);
    if (zone > 0.0 && d > -2.2 * sB) {
      worley3(qx / sB + o2, qy / (sB * 1.25) + o3, qz / sB + o1, wsB, wo);
      const rB = (0.42 + 0.14 * wo[1]) * sB * sstep(0.0, 0.35, zone);
      d = smax(d, Math.min(rB - wo[0] * sB, d + 1.1 * sB), 0.08 * sB);
    }
    // 细芯：不许孔洞把石身切断（贯穿孔除外——先算芯再与贯穿孔相交）；远离表面的点芯不起作用
    if (d < -0.12 * W || d > 0.3 * W) return Math.max(d, -(y + 0.04 * H));
    let dc = 1e9;
    for (let i = 0; i < N - 1; i++) {
      const A = nodes[i], B = nodes[i + 1];
      dc = Math.min(dc, roundCone(pu, y, pv, A[0], A[1], A[2], B[0], B[1], B[2], A[3] * coreR, B[3] * coreR));
    }
    dc *= flat;
    for (const h of holes) dc = Math.max(dc, -capsule(pu, y, pv, h[0], h[1], h[2], h[3], h[4], h[5], h[6] * 0.8) * flat);
    d = smin(d, dc, 0.03 * W);
    return Math.max(d, -(y + 0.04 * H));
  };

  const ext = Math.max(...nodes.map((n) => Math.hypot(n[0], n[2] * flat) + n[3])) + Math.max(0, ...arms.map((a) => Math.hypot(a[3], a[5] * flat) + a[7]));
  const e = ext + 0.45 * W;
  const top = Math.max(...nodes.map((n) => n[1] + n[3]), ...arms.map((a) => a[4] + a[7])) + 0.3 * W;
  // faceAng：半高处扁平方向（透孔贯穿方向）在 xz 平面的方位角 atan2(x, z)；摆放时让它对着机位，孔才透得出天光
  const am = a0 + twist * 0.5;
  return { sdf, min: [-e, -0.06 * H, -e], max: [e, top, e], H, W, faceAng: Math.atan2(Math.sin(am), Math.cos(am)) };
}

/** 近景太湖石网格（cell 缺省：峰石 1.4 cm，团石 2.6 cm——团石在峰石后面、多半被挡） */
export function buildTaihuHero(seed, o = {}) {
  const S = heroSDF(seed, o);
  const cell = o.cell ?? (o.kind === 'lump' ? 0.026 : 0.014);
  // keep 0.3：挖窝、虫蛀会切下小碎块，近景下悬空碎块一眼就看出来，只留主体
  const geo = meshRock(S.sdf, { min: S.min, max: S.max, cell, smooth: 1, project: 1, aoDist: 0, bandScale: 1.6, keep: 0.3 });
  // aCavity 重算：满身涡洞时单一尺度、1.6 倍增益的遮蔽几乎处处饱和（45% 顶点 ≥ 0.9，整块发黑）。
  // 改成两级（窝 6 cm + 孔 22 cm）、增益 1：只有窝底与孔内真正暗下去
  const a = cavityAO(geo, S.sdf, 0.06, 1.0).attributes.aCavity.array.slice();
  const b = cavityAO(geo, S.sdf, 0.22, 1.0).attributes.aCavity.array;
  for (let i = 0; i < b.length; i++) b[i] = Math.min(1, 0.45 * a[i] + 0.75 * b[i] * b[i]);
  geo.userData = { H: S.H, W: S.W, kind: o.kind || 'peak', faceAng: S.faceAng };
  return geo;
}
