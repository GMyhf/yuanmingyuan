// 太湖石生成器：SDF 体 + 侵蚀式孔洞 → 表面网格（"瘦、皱、漏、透"）。
// 归属：rockery。
//
//   import { buildTaihu } from '../rockery/taihu.js';
//   const geo = buildTaihu(1234, { kind: 'peak', height: 3.2 });   // 孤赏石/峰石（瘦高、头重脚轻）
//   const geo = buildTaihu(77, { kind: 'lump', height: 0.9 });     // 湖岸点石、叠山用的团块
//
// 形体思路（依据园林叠石的品评标准）：
//   瘦 —— 沿一条扭曲的脊线串起若干椭圆截面（平扁、上下粗细起伏，冠部常比腰部宽）；侧向伸出的"臂"形成悬挑。
//   皱 —— 纵向拉长的噪声折痕（溶蚀沟槽）+ 起伏的团块位移。
//   漏 —— 自上而下的竖向孔道；透 —— 沿扁平方向贯穿的横孔；
//   另有两组噪声零值面相交得到的"虫蛀"孔道网（侵蚀孔洞）与 Worley 涡洞（表面浅窝）。
// 网格只保留最大连通块，杜绝悬空碎块；aCavity 由 SDF 环境光遮蔽得到（孔洞内部发暗）。
// 输出：底面在 y≈0（向下多留 4% 高度供埋入地面），竖直向上；尺寸单位米。
import { meshRock, mulberry32, simplex, worley3, smin, smax, sstep, clamp, lerp } from './gen.js';

// 圆锥台（两端半径不同的胶囊）距离
export function roundCone(x, y, z, ax, ay, az, bx, by, bz, ra, rb) {
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz, rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
  const pax = x - ax, pay = y - ay, paz = z - az;
  const yv = pax * bax + pay * bay + paz * baz, zv = yv - l2;
  const cx = pax * l2 - bax * yv, cy = pay * l2 - bay * yv, cz = paz * l2 - baz * yv;
  const x2 = cx * cx + cy * cy + cz * cz, y2 = yv * yv * l2, z2 = zv * zv * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(zv) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
  if (Math.sign(yv) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
  return (Math.sqrt(x2 * a2 * il2) + yv * rr) * il2 - ra;
}
export function capsule(x, y, z, ax, ay, az, bx, by, bz, r) {
  const pax = x - ax, pay = y - ay, paz = z - az, bax = bx - ax, bay = by - ay, baz = bz - az;
  const h = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1);
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}

// 竖向剖面（自下而上的相对半径）：峰石"头重脚轻、中间收腰"；团块下宽上窄
const PROFILES = {
  peak: [[0.78, 0.52, 0.62, 0.95, 1.12, 0.70], [0.92, 0.62, 0.48, 0.80, 1.05, 0.60], [0.72, 0.80, 0.52, 0.66, 0.98, 0.78], [0.85, 0.55, 0.90, 0.60, 1.0, 0.55]],
  lump: [[1.0, 0.85, 0.55], [0.95, 1.0, 0.62], [1.0, 0.72, 0.70]],
  slab: [[0.9, 1.0, 0.9, 0.6], [1.0, 0.85, 0.95, 0.7]],
};

/**
 * 构造太湖石 SDF。返回 { sdf, min, max, H, W }。
 * @param {number} seed
 * @param {{kind?:'peak'|'lump'|'slab', height?:number, width?:number, porosity?:number}} o
 */
export function taihuSDF(seed, o = {}) {
  const R = mulberry32((seed * 2654435761) >>> 0 ^ 0x5bd1e995);
  const kind = o.kind || 'peak';
  const H = o.height ?? (kind === 'peak' ? 3.2 : kind === 'slab' ? 1.6 : 0.9);
  const W = o.width ?? (kind === 'peak' ? H * (0.30 + 0.12 * R()) : kind === 'slab' ? H * 0.95 : H * (1.25 + 0.5 * R()));
  const por = o.porosity ?? 1;
  const prof = PROFILES[kind][Math.floor(R() * PROFILES[kind].length)];
  const N = prof.length;

  // ---- 扁平方向（透孔沿此方向贯穿）与扭转
  const a0 = R() * Math.PI * 2;
  const twist = (R() - 0.5) * (kind === 'peak' ? 1.4 : 0.6);
  const flat = kind === 'peak' ? 0.55 + 0.22 * R() : kind === 'slab' ? 0.42 + 0.15 * R() : 0.7 + 0.2 * R();

  // ---- 脊线节点（在"拉伸空间"里：u 横向，v 为扁平方向 / flat）
  const nodes = [];
  let u = 0, v = 0;
  const lean = (R() - 0.5) * W * (kind === 'peak' ? 0.5 : 0.2);
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    if (i > 0) { u += (R() - 0.5) * W * (kind === 'peak' ? 0.55 : 0.35) + lean / N; v += (R() - 0.5) * W * 0.25; }
    const r = W * 0.5 * prof[i] * (0.82 + 0.36 * R());
    const y = kind === 'lump' ? lerp(r * 0.55, H - r * 0.75, t) : lerp(r * 0.45, H - r * 0.6, t);
    nodes.push([u, y, v, r]);
  }
  // 重心回到原点上方
  const cu = nodes.reduce((s, n) => s + n[0], 0) / N, cv = nodes.reduce((s, n) => s + n[2], 0) / N;
  for (const n of nodes) { n[0] -= cu * 0.8; n[2] -= cv * 0.8; }

  // ---- 侧臂/悬挑（太湖石的"云头"、"鹰嘴"）
  const arms = [];
  const nArm = kind === 'peak' ? 2 + Math.floor(R() * 3) : kind === 'slab' ? 2 + Math.floor(R() * 2) : 1 + Math.floor(R() * 3);
  for (let i = 0; i < nArm; i++) {
    const t = kind === 'peak' ? 0.35 + 0.6 * R() : 0.2 + 0.6 * R();
    const fi = t * (N - 1), i0 = Math.min(N - 2, Math.floor(fi)), ft = fi - i0;
    const A = nodes[i0], B = nodes[i0 + 1];
    const ax = lerp(A[0], B[0], ft), ay = lerp(A[1], B[1], ft), az = lerp(A[2], B[2], ft), ar = lerp(A[3], B[3], ft);
    const ang = R() * Math.PI * 2;
    const reach = ar * (1.0 + 1.0 * R());
    const rise = (R() - 0.35) * ar * 1.2;
    arms.push([ax, ay, az, ax + Math.cos(ang) * reach, Math.min(H - 0.15 * W, ay + rise), az + Math.sin(ang) * reach * 0.6, ar * (0.5 + 0.2 * R()), ar * (0.12 + 0.18 * R())]);
  }

  // ---- 贯穿孔：透（沿扁平方向）与漏（竖向）
  const holes = [];
  const nT = Math.round((kind === 'peak' ? 2 + R() * 2.5 : kind === 'slab' ? 2 + R() * 2.5 : 0.4 + R() * 1.6) * por);
  for (let i = 0; i < nT; i++) {
    const t = 0.2 + 0.7 * R();
    const fi = t * (N - 1), i0 = Math.min(N - 2, Math.floor(fi)), ft = fi - i0;
    const A = nodes[i0], B = nodes[i0 + 1];
    const cx = lerp(A[0], B[0], ft) + (R() - 0.5) * W * 0.25, cy = lerp(A[1], B[1], ft), cz = lerp(A[2], B[2], ft), cr = lerp(A[3], B[3], ft);
    const dx = (R() - 0.5) * 0.8, dy = (R() - 0.5) * 0.6;
    const L = W * 2;
    holes.push([cx - dx * L, cy - dy * L, cz - L, cx + dx * L, cy + dy * L, cz + L, cr * (0.28 + 0.26 * R())]);
  }
  if (kind !== 'lump' && R() < 0.75 * por) {
    // 漏：自顶向下的竖孔（只在上半部）
    const n = nodes[N - 2];
    holes.push([n[0] + (R() - 0.5) * n[3] * 0.4, H * 1.2, n[2], n[0] + (R() - 0.5) * n[3], H * (0.45 + 0.2 * R()), n[2] + (R() - 0.5) * n[3] * 0.3, n[3] * (0.2 + 0.12 * R())]);
  }

  // ---- 噪声场
  const s1 = simplex(seed * 7 + 1), s2 = simplex(seed * 7 + 2), s3 = simplex(seed * 7 + 3), s4 = simplex(seed * 7 + 4);
  const f1 = 1.25 / W, f2 = 2.3 / W, f3 = (kind === 'peak' ? 1.25 : 1.1) / W, fp = 1 / (0.3 * W);
  const o1 = R() * 50, o2 = R() * 50, o3 = R() * 50;
  const wsd = (seed * 31 + 7) | 0;
  const wo = [0, 0];
  const kU = W * 0.16;          // 平滑并半径
  const rt0 = (kind === 'peak' ? 0.30 : kind === 'slab' ? 0.28 : 0.2) * por;

  const sdf = (x, y, z) => {
    // 世界 → 拉伸空间（绕 y 扭转，扁平方向压缩）
    const ang = a0 + twist * y / H;
    const c = Math.cos(ang), s = Math.sin(ang);
    const pu = c * x - s * z, pv = (s * x + c * z) / flat;
    // 主体：脊线圆锥台串 + 侧臂
    let d = 1e9;
    for (let i = 0; i < N - 1; i++) {
      const A = nodes[i], B = nodes[i + 1];
      d = smin(d, roundCone(pu, y, pv, A[0], A[1], A[2], B[0], B[1], B[2], A[3], B[3]), kU);
    }
    for (const a of arms) d = smin(d, roundCone(pu, y, pv, a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7]), kU);
    d *= flat;
    if (d > W * 0.45) return d;   // 远离表面：省去噪声

    // 皱：团块起伏 + 纵向溶蚀沟（零值附近的折痕）
    d += 0.12 * W * s1.fbm3(x * f1 + o1, y * f1 * 0.7, z * f1 + o2, 2, 2.1, 0.45);
    const cr = s2.noise3(x * f2 + o2, y * f2 * 0.4, z * f2 + o3);
    d += 0.035 * W * (1 - sstep(0, 0.3, Math.abs(cr)));
    // 侵蚀孔道网：两组噪声零值面的交线（虫蛀状隧道），近地处减弱，保证底座结实
    const base = sstep(0.04 * H, 0.28 * H, y);
    if (base > 0 && rt0 > 0) {
      const n1 = s3.noise3(x * f3 + o3, y * f3 * 0.8, z * f3 + o1), n2 = s4.noise3(x * f3 + o1, y * f3 * 0.8 + 9.1, z * f3 + o2);
      const tun = (Math.hypot(n1, n2) - rt0 * base) / (f3 * 2.6);
      d = smax(d, -tun, 0.05 * W);
      // 保留脊线细芯：虫蛀孔道不许把石身蛀断（贯穿孔仍可打穿）
      let dc = 1e9;
      for (let i = 0; i < N - 1; i++) {
        const A = nodes[i], B = nodes[i + 1];
        dc = Math.min(dc, roundCone(pu, y, pv, A[0], A[1], A[2], B[0], B[1], B[2], A[3] * 0.3, B[3] * 0.3));
      }
      d = smin(d, dc * flat, 0.04 * W);
    }
    // 透/漏贯穿孔（在拉伸空间里计算，再乘 flat 换回米）
    for (const h of holes) {
      const hd = capsule(pu, y, pv, h[0], h[1], h[2], h[3], h[4], h[5], h[6]) * flat;
      d = smax(d, -hd, 0.06 * W);
    }
    // 涡洞：表面浅窝
    worley3(x * fp + o1, y * fp + o2, z * fp + o3, wsd, wo);
    if (wo[1] > 0.5) d = smax(d, -((wo[0] - 0.3) / fp), 0.07 * W);
    // 平底（多留 4% 埋入地面）
    return Math.max(d, -(y + 0.04 * H));
  };

  // 包围盒
  let mnx = 0, mxx = 0, mnz = 0, mxz = 0;
  const ext = Math.max(...nodes.map((n) => Math.hypot(n[0], n[2] * flat) + n[3])) + Math.max(0, ...arms.map((a) => Math.hypot(a[3], a[5] * flat) + a[7]));
  mnx = mnz = -ext - 0.3 * W; mxx = mxz = ext + 0.3 * W;
  const top = Math.max(...nodes.map((n) => n[1] + n[3]), ...arms.map((a) => a[4] + a[7])) + 0.2 * W;
  return { sdf, min: [mnx, -0.06 * H, mnz], max: [mxx, top, mxz], H, W };
}

/**
 * 太湖石网格。cell 缺省按尺寸（约 W/40）；quality 低时可放大 cell。
 * @returns {THREE.BufferGeometry} position / normal / aCavity，带 userData { H, W, kind }
 */
export function buildTaihu(seed, o = {}) {
  const S = taihuSDF(seed, o);
  const cell = o.cell ?? Math.max(0.018, Math.min(S.W, S.H) / (o.res ?? 30));
  const geo = meshRock(S.sdf, { min: S.min, max: S.max, cell, smooth: 1, project: 1, aoDist: Math.min(S.W, S.H) * 0.22 });
  geo.userData = { H: S.H, W: S.W, kind: o.kind || 'peak' };
  return geo;
}
