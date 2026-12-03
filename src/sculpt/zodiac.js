// 十二生肖兽首人身铜像（海晏堂前水法）：SDF 雕塑 + 烘焙。
// 参照传世的圆明园兽首铜像（鼠牛虎兔龙蛇马羊猴鸡狗猪）：兽首写实，錾刻细密的毛发、鬃毛、角的环纹、鳞片；
// 身体为穿交领宽袖袍服、拱手端坐的人身。流程参考 athenaion src/sculpt（figure / face / statuary / bake）：
// SDF → meshSDF（surface nets）→ 烘焙 aux（x 凹腔/AO，y 凸棱）→ loadOrBuild 缓存（node tools/bake.mjs fountains）。
//
// 坐标：名义尺寸（米，真人大小的坐像），坐面所在台面 y = 0，面朝 +Z，头顶约 y ≈ 1.35。放置时按 slot.size 缩放。
//   import { zodiacGeometries, ZODIAC } from '../sculpt/zodiac.js';
//   const { head, body, spout } = await zodiacGeometries(i, lod);   // spout: 名义坐标的嘴部喷口 + 方向
import * as THREE from 'three';
import { meshSDF } from './mesher.js';
import { loadOrBuild } from '../core/cache.js';
import { sd, smin, smax, clamp, sstep, lerp, vnoise3, fbm3, hash1, Group, bezier, mmul, ellipse2, rotX, rotY, rotZ, mv, mT, norm, sub, add, scale, cross, len, dot } from './sdf.js';

export const ZODIAC_VERSION = 4;
export const ZODIAC = ['rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake', 'horse', 'goat', 'monkey', 'rooster', 'dog', 'pig'];
export const ZODIAC_CN = ['子鼠', '丑牛', '寅虎', '卯兔', '辰龙', '巳蛇', '午马', '未羊', '申猴', '酉鸡', '戌狗', '亥猪'];

// ------------------------------------------------------------------ 小工具
const P = (f, c, r, k, extra) => ({ f, c, r, k, ...(extra || {}) });
/** 椭球部件 */
const E = (c, r, k = 0.01, extra) => P((x, y, z) => sd.ellipsoid(x - c[0], y - c[1], z - c[2], r[0], r[1], r[2]), c, Math.max(...r), k, extra);
/** 带旋转的椭球（m = 局部→世界 旋转） */
const ER = (c, m, r, k = 0.01, extra) => {
  const mt = mT(m);
  return P((x, y, z) => { const q = mv(mt, x - c[0], y - c[1], z - c[2]); return sd.ellipsoid(q[0], q[1], q[2], r[0], r[1], r[2]); }, c, Math.max(...r), k, extra);
};
/** 圆锥台（两端半径不同的胶囊） */
const C = (a, b, ra, rb, k = 0.01, extra) => P((x, y, z) => sd.roundCone(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], ra, rb),
  [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + Math.max(ra, rb), k, extra);
const mirror = (p) => [-p[0], p[1], p[2]];
/** 左右对称地添加一对部件 */
function pair(g, mk) { g.add(mk(1)); g.add(mk(-1)); }

/** 沿折线的管（角、须、鬃），半径 ra→rb；可选环纹（角）rings: [频率(每米), 深度] */
function tubeSdf(pts, ra, rb, rings = null) {
  const n = pts.length - 1;
  const segLen = []; let total = 0;
  for (let i = 0; i < n; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2]); segLen.push(l); total += l; }
  return (x, y, z) => {
    let best = 1e9, acc = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1];
      const t0 = acc / total, t1 = (acc + segLen[i]) / total;
      const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
      let h = ((x - a[0]) * bax + (y - a[1]) * bay + (z - a[2]) * baz) / (segLen[i] * segLen[i]);
      h = h < 0 ? 0 : h > 1 ? 1 : h;
      const t = t0 + (t1 - t0) * h;
      let r = ra + (rb - ra) * Math.pow(t, 0.85);
      if (rings) r -= rings[1] * Math.pow(Math.abs(Math.sin(t * total * rings[0] * Math.PI)), 0.4) * (1 - t * 0.7);
      const d = Math.hypot(x - a[0] - bax * h, y - a[1] - bay * h, z - a[2] - baz * h) - r;
      if (d < best) best = d;
      acc += segLen[i];
    }
    return best;
  };
}
const T = (pts, ra, rb, k = 0.01, rings = null) => {
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of pts) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p[i]); mx[i] = Math.max(mx[i], p[i]); }
  const c = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
  return P(tubeSdf(pts, ra, rb, rings), c, Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2 + ra, k);
};

/** 耳朵：基部→耳尖的扁平圆锥，前面（法线 n 一侧）挖出耳窝 */
function earPart(base, tip, n, w, t, cup = 0.7, k = 0.012, tipR = 0.25) {
  n = norm(n);
  const ax = norm(sub(tip, base));
  const ra = w, rb = w * tipR;
  const sh = scale(n, t + w * 0.55);
  const b2 = add(add(base, sh), scale(ax, w * 0.35)), t2 = add(tip, add(sh, scale(ax, -w * 0.25)));
  const f = (x, y, z) => {
    const rc = sd.roundCone(x, y, z, base[0], base[1], base[2], tip[0], tip[1], tip[2], ra, rb);
    const h = (x - base[0]) * n[0] + (y - base[1]) * n[1] + (z - base[2]) * n[2];
    let d = smax(rc, Math.abs(h) - t, t * 0.8);
    if (cup > 0) {
      const c2 = sd.roundCone(x, y, z, b2[0], b2[1], b2[2], t2[0], t2[1], t2[2], ra * 0.78, rb * 0.6);
      d = smax(d, -(c2 + (1 - cup) * w * 0.3), t * 0.6);
    }
    return d;
  };
  return P(f, [(base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, (base[2] + tip[2]) / 2], Math.hypot(tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]) / 2 + w + t, k);
}

/** 眼睛：眼窝 + 凸起的眼球 + 上下眼睑 + 錾刻瞳孔 */
function eyeParts(g, c, r, look = [0, 0, 1], o = {}) {
  const lid = o.lid ?? 0.35, k = o.k ?? 0.006;
  for (const s of [1, -1]) {
    const cc = [c[0] * s, c[1], c[2]];
    const L = norm([look[0] * s, look[1], look[2]]);
    // 眼球
    g.add(P((x, y, z) => {
      const dx = x - cc[0], dy = y - cc[1], dz = z - cc[2];
      let d = Math.hypot(dx, dy, dz) - r;
      // 瞳孔：沿视线方向刻一圈浅槽 + 中心小凹
      const a = (dx * L[0] + dy * L[1] + dz * L[2]) / r;
      const ring = Math.abs(a - 0.82);
      d += 0.1 * r * (1 - sstep(0.0, 0.07, ring)) + 0.12 * r * sstep(0.9, 0.97, a);
      return d;
    }, cc, r * 1.2, k));
    // 眼睑（眼球外的一圈厚皮，上睑更重）
    g.add(P((x, y, z) => {
      const dx = x - cc[0], dy = y - cc[1], dz = z - cc[2];
      const rr = Math.hypot(dx, dy, dz);
      const a = (dx * L[0] + dy * L[1] + dz * L[2]) / Math.max(rr, 1e-6);
      let d = rr - r * (1.08 + (dy > 0 ? lid * 0.1 : 0));
      // 睑缘开口（视线方向露出眼球）
      d = smax(d, (a - (dy > 0 ? 0.62 - lid * 0.25 : 0.55)) * r * 1.4, r * 0.25);
      return d;
    }, cc, r * 1.5, k * 0.6));
  }
}

// ------------------------------------------------------------------ 表面錾刻纹理（只在表面附近计算）
function basis(f) {
  const a = Math.abs(f[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(f, a)), v = cross(f, u);
  return [u, v];
}
/** 毛发：沿流向的细长发丝槽 + 成簇起伏。flowFn(x,y,z) → 单位流向 */
function hair(x, y, z, flow, freq, amp, seed = 0) {
  const [u, v] = basis(flow);
  const a = x * u[0] + y * u[1] + z * u[2], b = x * v[0] + y * v[1] + z * v[2], c = x * flow[0] + y * flow[1] + z * flow[2];
  // 成簇的发束（低频）里再分细发丝（高频）；沿流向拉长 10 倍
  const w = 0.3 * vnoise3(a * freq * 0.2, b * freq * 0.2, c * freq * 0.05);   // 发丝轻微弯曲
  const n1 = vnoise3(a * freq * 0.7 + seed + w * 3, b * freq * 0.7, c * freq * 0.07);
  const n2 = vnoise3(a * freq * 0.25 + 7.1, b * freq * 0.25 + seed, c * freq * 0.035);
  const groove = 1 - sstep(0.0, 0.18, Math.abs(n1));
  const clump = 1 - sstep(0.0, 0.25, Math.abs(n2));
  return amp * (0.55 * groove + 0.9 * clump - 0.2 * n2);
}
/** 3D Voronoi 的 F2-F1（鳞片边界）与 F1 */
function vor(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let f1 = 9, f2 = 9;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const cx = ix + i, cy = iy + j, cz = iz + k;
    const h = hash1(cx * 17.1 + cy * 59.3 + cz * 113.7);
    const px = cx + 0.15 + 0.7 * h, py = cy + 0.15 + 0.7 * hash1(h * 91.7 + 3.1), pz = cz + 0.15 + 0.7 * hash1(h * 37.3 + 7.7);
    const d = (x - px) * (x - px) + (y - py) * (y - py) + (z - pz) * (z - pz);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return [Math.sqrt(f2) - Math.sqrt(f1), Math.sqrt(f1)];
}
/** 鳞片：凸起的鳞片 + 鳞缝 */
function scales(x, y, z, freq, amp, stretch = [1, 1, 1]) {
  const [e, f1] = vor(x * freq * stretch[0], y * freq * stretch[1], z * freq * stretch[2]);
  return amp * (1.0 - sstep(0.0, 0.18, e)) + amp * 0.6 * f1 * f1 - amp * 0.3;
}
/** 羽毛：成排的覆瓦状羽片（沿 flow 方向排列） */
function feathers(x, y, z, flow, freq, amp) {
  const [u] = basis(flow);
  const a = (x * u[0] + y * u[1] + z * u[2]) * freq, c = (x * flow[0] + y * flow[1] + z * flow[2]) * freq * 1.3;
  const row = Math.floor(c);
  const a2 = a + (row % 2) * 0.5;
  const fa = a2 - Math.floor(a2) - 0.5, fc = c - row;
  // 每片羽毛：前端圆弧，越往后越低（覆瓦）
  const edge = Math.hypot(fa * 1.4, (1 - fc) * 0.9);
  const shingle = fc * 0.8 + 0.25 * (1 - sstep(0.0, 0.08, Math.abs(edge - 0.55)));
  const vane = 1 - sstep(0.0, 0.06, Math.abs(fa)); // 羽轴
  return amp * (shingle * 0.8 + vane * 0.3 - 0.4) + hair(x, y, z, flow, freq * 4, amp * 0.25);
}

// ------------------------------------------------------------------ 十二兽首（局部坐标：头颅中心为原点，+Z 吻部，+Y 上；米）
// 每个返回 { g: Group, tex(x,y,z) → 位移, R, neck: 颈接点, spout: 嘴部喷口, spoutDir, pitch }
const radial = (x, y, z, o) => norm([x - o[0], (y - o[1]) * 0.8 - 0.25 * len([x - o[0], y - o[1], z - o[2]]), z - o[2]]);

function headRat() {
  const g = new Group([], 0.02);
  g.add(E([0, 0.012, -0.01], [0.07, 0.064, 0.085], 0.03));
  g.add(C([0, 0.0, 0.03], [0, -0.022, 0.165], 0.052, 0.014, 0.03));        // 尖吻
  g.add(E([0, -0.019, 0.172], [0.014, 0.012, 0.012], 0.008));              // 鼻头
  pair(g, (s) => E([0.022 * s, -0.03, 0.122], [0.024, 0.02, 0.032], 0.012)); // 须垫
  g.add(C([0, -0.05, 0.04], [0, -0.048, 0.135], 0.03, 0.012, 0.015));      // 下颌
  pair(g, (s) => earPart([0.042 * s, 0.055, -0.02], [0.085 * s, 0.11, -0.03], [0.45 * s, 0.1, 1], 0.042, 0.0045, 0.8, 0.012, 0.65));
  eyeParts(g, [0.04, 0.024, 0.066], 0.013, [0.6, 0.1, 0.8], { lid: 0.2 });
  // 门齿
  g.add(P((x, y, z) => sd.roundBox(Math.abs(x) - 0.006, y + 0.046, z - 0.152, 0.0045, 0.009, 0.003, 0.001), [0, -0.046, 0.152], 0.02, 0.003));
  // 嘴缝（喷口）
  g.add(P((x, y, z) => sd.ellipsoid(x, y + 0.04, z - 0.15, 0.016, 0.005, 0.03), [0, -0.04, 0.15], 0.03, 0.004, { sub: true }));
  // 须：几根细长的须从须垫伸出
  const tex = (x, y, z) => hair(x, y, z, radial(x, y, z, [0, -0.02, 0.17]), 260, 0.0011);
  return { g, tex, R: 0.2, neck: [0, -0.06, -0.06], spout: [0, -0.04, 0.165], spoutDir: [0, -0.3, 1], pitch: -0.05 };
}

function headOx() {
  const g = new Group([], 0.025);
  g.add(E([0, 0.02, -0.02], [0.095, 0.088, 0.1], 0.035));
  g.add(C([0, 0.01, 0.03], [0, -0.05, 0.16], 0.082, 0.066, 0.04));         // 长面
  g.add(E([0, -0.075, 0.195], [0.074, 0.058, 0.058], 0.025));               // 宽鼻镜
  g.add(E([0, -0.085, 0.07], [0.058, 0.04, 0.09], 0.03));                   // 下颌
  g.add(C([-0.085, 0.085, -0.035], [0.085, 0.085, -0.035], 0.03, 0.03, 0.03)); // 角基横脊
  // 鼻孔
  pair(g, (s) => ER([0.035 * s, -0.062, 0.245], rotY(0.5 * s), [0.013, 0.011, 0.022], 0.006, { sub: true }));
  // 角：向外、向上、略向前弯，带环纹
  pair(g, (s) => T(bezier([0.08 * s, 0.085, -0.035], [0.2 * s, 0.07, -0.03], [0.25 * s, 0.13, 0.02], [0.24 * s, 0.21, 0.06], 14), 0.031, 0.005, 0.015, [55, 0.0022]));
  pair(g, (s) => earPart([0.09 * s, 0.035, -0.05], [0.175 * s, 0.005, -0.04], [0.5 * s, 0.1, 1], 0.033, 0.006, 0.7, 0.012, 0.35));
  eyeParts(g, [0.074, 0.025, 0.07], 0.017, [0.75, 0.05, 0.6], { lid: 0.5 });
  pair(g, (s) => ER([0.06 * s, 0.05, 0.075], rotZ(0.3 * s), [0.04, 0.016, 0.03], 0.012)); // 眉骨
  // 嘴缝 + 喷口
  g.add(P((x, y, z) => sd.ellipsoid(x, y + 0.107, z - 0.2, 0.06, 0.006, 0.045), [0, -0.107, 0.2], 0.06, 0.004, { sub: true }));
  const tex = (x, y, z) => {
    // 额上卷毛：小圆卷
    const fore = sstep(0.06, 0.0, Math.hypot(x * 1.1, y - 0.05, (z - 0.09) * 0.8) - 0.03);
    const curl = fore > 0 ? fore * 0.0035 * (Math.abs(vnoise3(x * 140, y * 140, z * 140)) - 0.25) : 0;
    return hair(x, y, z, radial(x, y, z, [0, -0.05, 0.22]), 200, 0.0009) - curl;
  };
  return { g, tex, R: 0.3, neck: [0, -0.07, -0.08], spout: [0, -0.107, 0.24], spoutDir: [0, -0.2, 1], pitch: 0.05 };
}

function headTiger() {
  const g = new Group([], 0.022);
  g.add(E([0, 0.02, -0.005], [0.096, 0.082, 0.088], 0.03));
  pair(g, (s) => E([0.052 * s, -0.025, 0.035], [0.058, 0.052, 0.064], 0.04));  // 颊
  g.add(E([0, -0.028, 0.095], [0.056, 0.042, 0.05], 0.025));                // 吻
  g.add(C([0, 0.04, 0.06], [0, 0.002, 0.128], 0.032, 0.02, 0.02));          // 鼻梁
  g.add(ER([0, -0.004, 0.136], rotX(0.4), [0.026, 0.014, 0.014], 0.008));    // 鼻头
  pair(g, (s) => E([0.026 * s, -0.04, 0.12], [0.03, 0.024, 0.026], 0.01));   // 须垫
  g.add(E([0, -0.085, 0.07], [0.044, 0.024, 0.05], 0.015));                  // 下颌
  // 张口 + 獠牙
  g.add(P((x, y, z) => sd.ellipsoid(x, y + 0.063, z - 0.105, 0.036, 0.016, 0.045), [0, -0.063, 0.105], 0.05, 0.006, { sub: true }));
  pair(g, (s) => C([0.022 * s, -0.048, 0.118], [0.021 * s, -0.073, 0.12], 0.006, 0.0015, 0.003));
  pair(g, (s) => C([0.02 * s, -0.082, 0.11], [0.02 * s, -0.064, 0.113], 0.005, 0.0012, 0.003));
  // 颊毛：向两侧张开的鬃
  pair(g, (s) => ER([0.095 * s, -0.045, -0.015], rotZ(-0.5 * s), [0.022, 0.055, 0.05], 0.035));
  pair(g, (s) => earPart([0.07 * s, 0.075, -0.02], [0.098 * s, 0.112, -0.03], [0.35 * s, 0.15, 1], 0.034, 0.005, 0.8, 0.014, 0.7));
  pair(g, (s) => ER([0.042 * s, 0.05, 0.072], rotZ(0.25 * s), [0.036, 0.016, 0.022], 0.012));    // 眉骨
  eyeParts(g, [0.044, 0.03, 0.082], 0.016, [0.35, 0.05, 0.94], { lid: 0.45 });
  const tex = (x, y, z) => {
    const fl = x * x > 0.0049 && y < 0.0 ? norm([Math.sign(x) * 1, -0.6, -0.4]) : radial(x, y, z, [0, -0.01, 0.15]);
    let d = hair(x, y, z, fl, 190, 0.0012);
    // 斑纹：額上 "王" 字与颊上横纹（浅刻）
    if (z > 0.02 && y > 0.02 && Math.abs(x) < 0.04) {
      const wang = Math.min(Math.abs(y - 0.08), Math.abs(y - 0.065), Math.abs(y - 0.05));
      if (Math.abs(x) < 0.028) d += 0.0018 * (1 - sstep(0.002, 0.0045, wang));
      if (y > 0.048 && y < 0.082) d += 0.0018 * (1 - sstep(0.002, 0.0045, Math.abs(x)));
    }
    const stripe = Math.sin(Math.atan2(y, Math.abs(x)) * 9 + vnoise3(x * 30, y * 30, z * 30) * 2.2);
    if (Math.abs(x) > 0.05) d += 0.0016 * sstep(0.7, 0.95, stripe);
    return d;
  };
  return { g, tex, R: 0.23, neck: [0, -0.07, -0.07], spout: [0, -0.063, 0.14], spoutDir: [0, -0.25, 1], pitch: 0.0 };
}

function headRabbit() {
  const g = new Group([], 0.022);
  g.add(E([0, 0.02, -0.005], [0.072, 0.072, 0.085], 0.03));
  g.add(E([0, -0.02, 0.07], [0.048, 0.044, 0.055], 0.03));
  pair(g, (s) => E([0.026 * s, -0.035, 0.088], [0.032, 0.03, 0.034], 0.012));
  g.add(E([0, 0.0, 0.122], [0.012, 0.009, 0.008], 0.006));
  g.add(E([0, -0.065, 0.07], [0.03, 0.02, 0.035], 0.012));
  // 三瓣嘴（上唇裂）
  g.add(P((x, y, z) => sd.roundBox(x, y + 0.03, z - 0.118, 0.0015, 0.016, 0.01, 0.001), [0, -0.03, 0.118], 0.02, 0.003, { sub: true }));
  g.add(P((x, y, z) => sd.ellipsoid(x, y + 0.055, z - 0.1, 0.022, 0.005, 0.03), [0, -0.055, 0.1], 0.03, 0.004, { sub: true }));
  pair(g, (s) => earPart([0.03 * s, 0.07, -0.025], [0.062 * s, 0.27, -0.075], [0.45 * s, 0.05, 1], 0.042, 0.007, 0.85, 0.016, 0.5));
  eyeParts(g, [0.056, 0.03, 0.045], 0.02, [0.9, 0.05, 0.45], { lid: 0.15 });
  const tex = (x, y, z) => {
    const ear = y > 0.09;
    const fl = ear ? [0, 1, -0.2] : radial(x, y, z, [0, 0, 0.12]);
    return hair(x, y, z, norm(fl), 230, 0.0009);
  };
  return { g, tex, R: 0.31, neck: [0, -0.06, -0.07], spout: [0, -0.055, 0.12], spoutDir: [0, -0.3, 1], pitch: 0.05 };
}

function headDragon() {
  const g = new Group([], 0.02);
  g.add(E([0, 0.03, -0.02], [0.082, 0.072, 0.088], 0.03));
  g.add(C([0, 0.012, 0.03], [0, 0.002, 0.2], 0.058, 0.042, 0.03));        // 上颌
  pair(g, (s) => E([0.03 * s, 0.022, 0.2], [0.026, 0.022, 0.026], 0.012));  // 鼻翼
  pair(g, (s) => E([0.033 * s, 0.026, 0.222], [0.009, 0.008, 0.012], 0.004, { sub: true })); // 鼻孔
  g.add(C([0, -0.055, 0.0], [0, -0.07, 0.17], 0.04, 0.024, 0.025));          // 下颌（张口）
  g.add(P((x, y, z) => { // 口腔：上下颌之间的楔形
    const yy = y + 0.032 + (z - 0.08) * 0.1;
    return smax(sd.ellipsoid(x, yy, z - 0.13, 0.04, 0.016, 0.1), -z + 0.03, 0.01);
  }, [0, -0.035, 0.13], 0.11, 0.006, { sub: true }));
  // 牙
  for (let i = 0; i < 5; i++) pair(g, (s) => C([0.032 * s - 0.002 * i * s, -0.02, 0.09 + i * 0.022], [0.03 * s - 0.002 * i * s, -0.035, 0.095 + i * 0.022], 0.004, 0.001, 0.002));
  pair(g, (s) => C([0.025 * s, -0.022, 0.19], [0.024 * s, -0.052, 0.188], 0.006, 0.0015, 0.003)); // 犬齿
  pair(g, (s) => ER([0.05 * s, 0.065, 0.06], rotZ(0.4 * s), [0.042, 0.022, 0.04], 0.014));       // 粗眉
  eyeParts(g, [0.054, 0.042, 0.072], 0.022, [0.6, 0.1, 0.8], { lid: 0.3 });
  // 鹿角：主干向后上，中段分叉向上
  pair(g, (s) => T(bezier([0.035 * s, 0.09, -0.04], [0.05 * s, 0.16, -0.07], [0.07 * s, 0.2, -0.12], [0.085 * s, 0.24, -0.17], 12), 0.015, 0.005, 0.01, [80, 0.0012]));
  pair(g, (s) => T(bezier([0.055 * s, 0.17, -0.085], [0.07 * s, 0.21, -0.06], [0.085 * s, 0.24, -0.06], null, 8), 0.009, 0.004, 0.008));
  // 龙须：从鼻翼两侧向外后方飘
  pair(g, (s) => T(bezier([0.04 * s, 0.0, 0.2], [0.1 * s, -0.01, 0.2], [0.16 * s, -0.05, 0.14], [0.2 * s, -0.11, 0.1], 14), 0.0075, 0.0035, 0.008));
  // 脑后鬃毛：一排向后飘的火焰形发束
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.32;
    g.add(T(bezier([Math.sin(a) * 0.06, 0.04 + Math.cos(a) * 0.04, -0.07], [Math.sin(a) * 0.1, 0.02 + Math.cos(a) * 0.06, -0.13], [Math.sin(a) * 0.12, -0.04 + Math.cos(a) * 0.03, -0.17], null, 8), 0.028, 0.006, 0.02));
  }
  // 颌下须
  g.add(T(bezier([0, -0.09, 0.05], [0, -0.12, 0.04], [0, -0.16, 0.0], null, 8), 0.022, 0.006, 0.02));
  const tex = (x, y, z) => {
    const mane = z < -0.07 || y < -0.09;
    if (mane) return hair(x, y, z, norm([x * 0.5, -0.4, -1]), 180, 0.0016);
    if (y > 0.09 && Math.abs(x) > 0.025) return 0; // 鹿角（环纹已在几何中）
    return scales(x, y, z, 95, 0.0011, [1, 1, 0.8]);
  };
  return { g, tex, R: 0.3, neck: [0, -0.06, -0.08], spout: [0, -0.035, 0.2], spoutDir: [0, -0.2, 1], pitch: -0.05 };
}

function headSnake() {
  const g = new Group([], 0.025);
  g.add(E([0, 0.01, 0.02], [0.068, 0.05, 0.11], 0.04));
  g.add(C([0, 0.005, 0.06], [0, -0.008, 0.165], 0.046, 0.026, 0.04));
  g.add(E([0, -0.03, 0.06], [0.06, 0.02, 0.1], 0.03));                       // 下颌
  pair(g, (s) => ER([0.042 * s, 0.035, 0.07], rotZ(0.3 * s), [0.028, 0.01, 0.03], 0.01)); // 眶上鳞
  eyeParts(g, [0.05, 0.025, 0.068], 0.013, [0.9, 0.1, 0.4], { lid: 0.1 });
  pair(g, (s) => E([0.014 * s, 0.006, 0.172], [0.004, 0.004, 0.006], 0.003, { sub: true }));
  g.add(P((x, y, z) => sd.ellipsoid(x, y + 0.02, z - 0.09, 0.07 - Math.max(0, (z - 0.09)) * 0.2, 0.0025, 0.1), [0, -0.02, 0.09], 0.1, 0.004, { sub: true })); // 长嘴缝
  // 信子：分叉舌从嘴前伸出
  g.add(T([[0, -0.02, 0.15], [0, -0.024, 0.19], [0, -0.022, 0.215]], 0.004, 0.0028, 0.003));
  pair(g, (s) => T([[0, -0.022, 0.212], [0.007 * s, -0.02, 0.232]], 0.0028, 0.0015, 0.002));
  const tex = (x, y, z) => {
    // 头顶大鳞板（拉长的鳞），身侧细鳞
    if (y > 0.02 && z > -0.03) return scales(x, y, z, 55, 0.0013, [1, 0.6, 0.8]);
    return scales(x, y, z, 120, 0.0011, [1, 1, 0.75]);
  };
  return { g, tex, R: 0.2, neck: [0, -0.04, -0.06], spout: [0, -0.02, 0.175], spoutDir: [0, -0.3, 1], pitch: 0.05, neckR: 0.05, neckScales: true };
}

function headHorse() {
  const g = new Group([], 0.025);
  g.add(E([0, 0.045, -0.045], [0.066, 0.066, 0.076], 0.03));
  g.add(C([0, 0.03, 0.0], [0, -0.065, 0.21], 0.058, 0.044, 0.04));          // 长面
  pair(g, (s) => E([0.042 * s, -0.035, -0.005], [0.036, 0.066, 0.068], 0.03)); // 圆腮
  g.add(E([0, -0.082, 0.215], [0.048, 0.044, 0.052], 0.045));                 // 口鼻
  pair(g, (s) => ER([0.03 * s, -0.07, 0.262], rotY(0.6 * s), [0.012, 0.016, 0.014], 0.005, { sub: true }));
  pair(g, (s) => ER([0.034 * s, -0.068, 0.255], rotY(0.6 * s), [0.018, 0.024, 0.012], 0.006)); // 鼻翼
  g.add(P((x, y, z) => sd.ellipsoid(x, y + 0.115, z - 0.22, 0.045, 0.005, 0.045), [0, -0.115, 0.22], 0.05, 0.004, { sub: true }));
  pair(g, (s) => earPart([0.04 * s, 0.1, -0.06], [0.05 * s, 0.19, -0.075], [0.45 * s, 0.05, 1], 0.026, 0.005, 0.85, 0.012, 0.18));
  eyeParts(g, [0.056, 0.04, 0.03], 0.015, [0.9, 0.05, 0.45], { lid: 0.3 });
  pair(g, (s) => ER([0.05 * s, 0.065, 0.035], rotZ(0.4 * s), [0.03, 0.014, 0.03], 0.012));
  // 额发：两耳间垂向额前的一绺
  g.add(T(bezier([0, 0.11, -0.05], [0, 0.11, 0.0], [0.01, 0.075, 0.05], null, 8), 0.026, 0.008, 0.018));
  // 鬃：沿颈背的厚鬃脊
  g.add(T(bezier([0, 0.11, -0.08], [0, 0.08, -0.15], [0.01, -0.02, -0.17], [0.015, -0.12, -0.16], 12), 0.032, 0.03, 0.03));
  const tex = (x, y, z) => {
    const inMane = (z < -0.1 && y > -0.14) || (y > 0.08 && z > -0.07 && Math.abs(x) < 0.03);
    if (inMane) return hair(x, y, z, norm([0.4 * Math.sign(x || 1), -1, z > -0.07 ? 0.6 : -0.15]), 140, 0.0028);
    return hair(x, y, z, radial(x, y, z, [0, -0.06, 0.25]), 260, 0.0006);
  };
  return { g, tex, R: 0.3, neck: [0, -0.07, -0.1], spout: [0, -0.115, 0.255], spoutDir: [0, -0.4, 1], pitch: 0.15 };
}

function headGoat() {
  const g = new Group([], 0.022);
  g.add(E([0, 0.03, -0.02], [0.07, 0.072, 0.082], 0.03));
  g.add(C([0, 0.02, 0.02], [0, -0.045, 0.165], 0.052, 0.034, 0.03));
  g.add(E([0, -0.055, 0.175], [0.038, 0.034, 0.038], 0.02));
  pair(g, (s) => ER([0.022 * s, -0.045, 0.205], rotY(0.5 * s), [0.008, 0.01, 0.012], 0.004, { sub: true }));
  g.add(P((x, y, z) => sd.ellipsoid(x, y + 0.08, z - 0.17, 0.03, 0.004, 0.035), [0, -0.08, 0.17], 0.04, 0.003, { sub: true }));
  // 盘角：向后再向下向前盘绕，粗环纹
  pair(g, (s) => {
    const pts = [];
    for (let i = 0; i <= 26; i++) {
      const t = i / 26, a = -0.3 + t * 4.6, r = 0.085 - t * 0.045;
      pts.push([(0.045 + t * 0.075) * s, 0.02 + Math.cos(a) * r, -0.07 - Math.sin(a) * r * 1.1 + 0.0]);
    }
    pts.unshift([0.035 * s, 0.085, 0.0]);
    return T(pts, 0.03, 0.007, 0.014, [70, 0.0028]);
  });
  pair(g, (s) => earPart([0.07 * s, 0.02, -0.03], [0.13 * s, -0.01, 0.0], [0.3 * s, -0.4, 1], 0.026, 0.005, 0.8, 0.012, 0.3));
  eyeParts(g, [0.054, 0.032, 0.05], 0.016, [0.9, 0.05, 0.45], { lid: 0.2 });
  // 山羊须
  g.add(T(bezier([0, -0.085, 0.14], [0, -0.13, 0.13], [0, -0.17, 0.1], null, 8), 0.02, 0.005, 0.02));
  const tex = (x, y, z) => {
    if (y < -0.08 && z > 0.06) return hair(x, y, z, [0, -1, -0.3], 160, 0.0018);
    if (Math.abs(x) > 0.045 && y > -0.06 && z < 0.02) return 0; // 角（环纹已在几何中）
    return hair(x, y, z, radial(x, y, z, [0, -0.05, 0.2]), 220, 0.0009);
  };
  return { g, tex, R: 0.27, neck: [0, -0.06, -0.08], spout: [0, -0.08, 0.2], spoutDir: [0, -0.3, 1], pitch: 0.1 };
}

function headMonkey() {
  const g = new Group([], 0.02);
  g.add(E([0, 0.04, -0.015], [0.078, 0.078, 0.08], 0.03));
  g.add(C([-0.05, 0.045, 0.07], [0.05, 0.045, 0.07], 0.019, 0.019, 0.02));   // 眉弓
  g.add(E([0, -0.025, 0.07], [0.048, 0.04, 0.045], 0.025));                   // 吻
  g.add(E([0, -0.06, 0.065], [0.04, 0.025, 0.04], 0.015));                    // 下巴
  pair(g, (s) => E([0.03 * s, 0.022, 0.07], [0.022, 0.02, 0.02], 0.008, { sub: true })); // 深眼窝
  eyeParts(g, [0.028, 0.02, 0.064], 0.014, [0.2, 0.0, 1], { lid: 0.3 });
  g.add(E([0, 0.0, 0.11], [0.016, 0.01, 0.01], 0.008));                       // 扁鼻
  pair(g, (s) => E([0.008 * s, -0.008, 0.115], [0.004, 0.003, 0.005], 0.002, { sub: true }));
  g.add(P((x, y, z) => sd.ellipsoid(x, y + 0.035, z - 0.105, 0.03, 0.004, 0.02), [0, -0.035, 0.105], 0.03, 0.003, { sub: true }));
  pair(g, (s) => earPart([0.078 * s, 0.025, -0.005], [0.095 * s, 0.05, -0.012], [1 * s, 0.1, 0.4], 0.03, 0.005, 0.8, 0.01, 0.9));
  // 颊毛环：面部四周一圈蓬毛
  g.add(P((x, y, z) => {
    const r = Math.hypot(x, (y - 0.0) * 0.9);
    return Math.hypot(r - 0.072, (z - 0.035) * 1.2) - 0.022;
  }, [0, 0, 0.035], 0.1, 0.025));
  const tex = (x, y, z) => {
    const face = z > 0.045 && Math.hypot(x, y) < 0.055;
    if (face) return 0.0005 * vnoise3(x * 300, y * 300, z * 300); // 皮肤细纹
    const fl = norm([x, y - 0.0, -0.4 * (0.1 - z)]);
    return hair(x, y, z, fl, 170, 0.0016);
  };
  return { g, tex, R: 0.2, neck: [0, -0.07, -0.05], spout: [0, -0.035, 0.115], spoutDir: [0, -0.3, 1], pitch: -0.05 };
}

function headRooster() {
  const g = new Group([], 0.018);
  g.add(E([0, 0.03, 0.0], [0.055, 0.062, 0.068], 0.025));
  g.add(C([0, 0.02, 0.045], [0, -0.006, 0.122], 0.026, 0.004, 0.012));     // 喙
  g.add(C([0, 0.012, 0.11], [0, -0.004, 0.128], 0.008, 0.002, 0.006));     // 喙尖下勾
  g.add(P((x, y, z) => sd.ellipsoid(x, y - 0.012 + (z - 0.06) * 0.15, z - 0.085, 0.03, 0.002, 0.045), [0, 0.012, 0.085], 0.05, 0.002, { sub: true }));
  // 鸡冠：薄片，上缘锯齿
  g.add(P((x, y, z) => {
    const u = clamp((0.085 - z) / 0.16, 0, 1);
    const top = 0.105 + 0.045 * Math.sin(u * Math.PI) ** 0.6 + 0.022 * Math.abs(Math.sin(u * Math.PI * 5.5)) ** 0.7;
    const prof = Math.max(y - top, 0.06 - y, z - 0.09, -0.075 - z);
    return smax(prof, Math.abs(x) - 0.008 + 0.004 * (y - 0.06) / 0.08, 0.004);
  }, [0, 0.11, 0.005], 0.11, 0.008));
  pair(g, (s) => E([0.012 * s, -0.045, 0.065], [0.011, 0.03, 0.018], 0.01));  // 肉垂
  pair(g, (s) => E([0.045 * s, 0.0, 0.025], [0.012, 0.02, 0.014], 0.008));    // 耳叶
  eyeParts(g, [0.04, 0.042, 0.045], 0.012, [0.9, 0.05, 0.45], { lid: 0.1 });
  // 颈羽（蓑羽）：向下披的长羽
  g.add(P((x, y, z) => sd.ellipsoid(x, y + 0.06, z + 0.02, 0.07, 0.085, 0.07), [0, -0.06, -0.02], 0.09, 0.03));
  const tex = (x, y, z) => {
    if (Math.abs(x) < 0.012 && y > 0.09) return 0.0006 * vnoise3(x * 400, y * 400, z * 400); // 冠
    if (z > 0.04 && y < 0.03 && y > -0.02) return 0;
    if (y < -0.015 && z > 0.02 && Math.abs(x) < 0.03) return 0.0007 * vnoise3(x * 300, y * 300, z * 300);
    return feathers(x, y, z, norm([x * 0.6, -1, -0.5]), 70, 0.0022);
  };
  return { g, tex, R: 0.2, neck: [0, -0.08, -0.03], spout: [0, 0.008, 0.115], spoutDir: [0, -0.3, 1], pitch: -0.1, neckR: 0.06 };
}

function headDog() {
  const g = new Group([], 0.022);
  g.add(E([0, 0.03, -0.02], [0.078, 0.072, 0.085], 0.03));
  g.add(C([0, 0.004, 0.05], [0, -0.022, 0.165], 0.048, 0.034, 0.03));
  g.add(E([0, -0.006, 0.178], [0.024, 0.019, 0.017], 0.01));                  // 鼻头
  pair(g, (s) => ER([0.01 * s, -0.008, 0.192], rotY(0.4 * s), [0.005, 0.004, 0.006], 0.002, { sub: true }));
  pair(g, (s) => E([0.026 * s, -0.048, 0.13], [0.024, 0.028, 0.04], 0.012));   // 垂唇
  g.add(E([0, -0.062, 0.1], [0.03, 0.02, 0.05], 0.015));
  g.add(P((x, y, z) => sd.ellipsoid(x, y + 0.055, z - 0.13, 0.04, 0.004, 0.05), [0, -0.055, 0.13], 0.05, 0.003, { sub: true }));
  pair(g, (s) => ER([0.04 * s, 0.05, 0.075], rotZ(0.3 * s), [0.03, 0.013, 0.025], 0.012));
  eyeParts(g, [0.04, 0.035, 0.08], 0.015, [0.45, 0.05, 0.9], { lid: 0.35 });
  // 垂耳
  pair(g, (s) => earPart([0.07 * s, 0.06, -0.03], [0.1 * s, -0.07, 0.0], [1 * s, 0.1, 0.2], 0.04, 0.007, 0.5, 0.015, 0.55));
  const tex = (x, y, z) => hair(x, y, z, radial(x, y, z, [0, -0.01, 0.18]), 210, 0.0011);
  return { g, tex, R: 0.22, neck: [0, -0.06, -0.08], spout: [0, -0.055, 0.17], spoutDir: [0, -0.3, 1], pitch: 0.0 };
}

function headPig() {
  const g = new Group([], 0.025);
  g.add(E([0, 0.02, -0.01], [0.088, 0.082, 0.088], 0.035));
  pair(g, (s) => E([0.05 * s, -0.04, 0.03], [0.058, 0.058, 0.068], 0.035));    // 腮
  g.add(C([0, -0.01, 0.07], [0, -0.022, 0.172], 0.05, 0.042, 0.03));          // 吻
  g.add(P((x, y, z) => { // 鼻盘（平端面 + 圆边）
    const d = sd.cylinder(x, z - 0.178, y + 0.022, 0.043, 0.01);
    return d - 0.004;
  }, [0, -0.022, 0.178], 0.05, 0.008));
  pair(g, (s) => ER([0.017 * s, -0.022, 0.19], rotX(0), [0.008, 0.012, 0.012], 0.003, { sub: true }));
  g.add(P((x, y, z) => sd.ellipsoid(x, y + 0.075, z - 0.12, 0.05, 0.005, 0.05), [0, -0.075, 0.12], 0.05, 0.004, { sub: true }));
  // 吻上横皱
  g.add(P((x, y, z) => { const r = Math.hypot(x, y + 0.012); return Math.max(Math.abs(r - 0.05) - 0.003, Math.abs(z - 0.12) - 0.012 + 0.003 * Math.sin(z * 900)); }, [0, -0.01, 0.12], 0.06, 0.004));
  eyeParts(g, [0.045, 0.028, 0.085], 0.011, [0.5, 0.05, 0.85], { lid: 0.6 });
  // 大耳前垂，盖住眼上方
  pair(g, (s) => earPart([0.055 * s, 0.085, -0.01], [0.105 * s, 0.07, 0.12], [0.6 * s, 1, 0.1], 0.052, 0.006, 0.4, 0.015, 0.4));
  const tex = (x, y, z) => hair(x, y, z, radial(x, y, z, [0, -0.02, 0.18]), 160, 0.0007) + 0.0004 * vnoise3(x * 220, y * 220, z * 220);
  return { g, tex, R: 0.24, neck: [0, -0.07, -0.08], spout: [0, -0.075, 0.165], spoutDir: [0, -0.3, 1], pitch: 0.0, neckR: 0.075 };
}

const HEADS = { rat: headRat, ox: headOx, tiger: headTiger, rabbit: headRabbit, dragon: headDragon, snake: headSnake, horse: headHorse, goat: headGoat, monkey: headMonkey, rooster: headRooster, dog: headDog, pig: headPig };

/** 兽首 SDF（头部局部坐标） */
export function zodiacHeadLocal(kind) {
  const h = HEADS[kind]();
  const band = 0.012;
  h.sdf = (x, y, z) => {
    let d = h.g.eval(x, y, z);
    const ad = Math.abs(d);
    if (ad < band) d += h.tex(x, y, z) * (1 - sstep(band * 0.5, band, ad));
    return d;
  };
  return h;
}

// ------------------------------------------------------------------ 人身：交领右衽宽袖袍，拱手端坐
const HEAD_POS = [0, 1.2, 0.07];   // 头颅中心（名义坐标）
const NECK_BASE = [0, 1.0, 0.0];
const HEAD_SCALE = 1.25;           // 兽首相对真兽略放大（铜像的头比例偏大，远看才认得出）

function robeBody(seed = 0, variant = 0) {
  // 袖手端坐：双手笼在对襟的宽袖里，袖口在腹前相合，袖尾垂到膝上；交领右衽，腰系大带，带端垂于两膝之间。
  const g = new Group([], 0.04);
  g.add(E([0, 0.5, -0.06], [0.2, 0.13, 0.17], 0.06));                  // 臀
  g.add(E([0, 0.68, -0.01], [0.172, 0.15, 0.128], 0.06));              // 腹
  g.add(E([0, 0.865, -0.005], [0.19, 0.14, 0.12], 0.06));              // 胸
  g.add(C([-0.165, 0.965, -0.015], [0.165, 0.965, -0.015], 0.068, 0.068, 0.06)); // 肩
  g.add(C(NECK_BASE, [0, 1.06, 0.015], 0.06, 0.055, 0.04));            // 颈根（衣领内）
  for (const s of [1, -1]) {
    g.add(C([0.1 * s, 0.5, -0.02], [0.13 * s, 0.5, 0.34], 0.11, 0.095, 0.05));   // 大腿
    g.add(C([0.13 * s, 0.5, 0.34], [0.14 * s, 0.1, 0.4], 0.088, 0.092, 0.05));   // 小腿（袍内）
    g.add(C([0.2 * s, 0.95, -0.015], [0.235 * s, 0.74, 0.05], 0.07, 0.074, 0.04)); // 上臂（袖）
    g.add(C([0.235 * s, 0.74, 0.05], [0.05 * s, 0.71, 0.26], 0.076, 0.088, 0.04)); // 前臂（袖，向前渐宽）
    // 垂袖：袖底布料自前臂下垂，搭在大腿上
    g.add(ER([0.15 * s, 0.6, 0.19], mmul(rotY(-0.35 * s), rotX(-0.35)), [0.065, 0.12, 0.13], 0.05));
  }
  g.add(C([-0.07, 0.71, 0.27], [0.07, 0.71, 0.27], 0.09, 0.09, 0.04));  // 两袖口相合（袖手）
  // 袍裙：膝前垂到地面的前幅 + 后身钟形下摆
  g.add(P((x, y, z) => {
    const sag = 0.025 * Math.cos(clamp(x / 0.16, -1, 1) * Math.PI * 0.5);
    const yc = Math.min(y, 0.5);
    const front = 0.43 + (0.5 - yc) * 0.07 + sag;
    const half = 0.235 + (0.55 - Math.min(y, 0.55)) * 0.12;
    // 圆角盒：膝前与两侧的布面转折是圆的
    const r = 0.06;
    const zc = (front - 0.1) * 0.5, hz = (front + 0.1) * 0.5;
    const qx = Math.abs(x) - half + r, qy = Math.abs(y - 0.275) - 0.275 + r, qz = Math.abs(z - zc) - hz + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
  }, [0, 0.3, 0.1], 0.5, 0.05));
  g.add(P((x, y, z) => {
    const r = 0.235 + (0.6 - clamp(y, 0, 0.66)) * 0.13;
    return Math.max(sd.ellipsoid(x, (y - 0.3) * 0.6, z + 0.03, r, 0.3, r * 0.95), y - 0.66, -y);
  }, [0, 0.3, -0.03], 0.42, 0.05));
  // 云头履
  const shoes = new Group([], 0.0);
  for (const s of [1, -1]) {
    shoes.add(C([0.14 * s, 0.045, 0.42], [0.15 * s, 0.04, 0.535], 0.046, 0.036, 0.01));
    shoes.add(E([0.15 * s, 0.07, 0.55], [0.032, 0.026, 0.018], 0.01));
  }
  const fold = (x, y, z, d) => {
    const ad = Math.abs(d);
    if (ad > 0.03) return 0;
    const fade = 1 - sstep(0.012, 0.03, ad);
    let f = 0;
    // 下摆：自膝与臀垂下的长褶，越近地面越深、越宽
    if (y < 0.56) {
      const w = 1 - sstep(0.28, 0.56, y);
      const a = Math.atan2(x, z + 0.06);
      const wob = 1.4 * vnoise3(x * 5 + seed, y * 1.5, z * 5);
      f += 0.011 * w * Math.sin(a * 9 + wob) + 0.004 * w * Math.sin(a * 23 + 2.0 * wob + seed);
    }
    // 袖：袖底垂坠的弧形褶（以前臂为轴的悬链）
    if (y > 0.5 && y < 0.95 && Math.abs(x) > 0.04) {
      const ax = Math.abs(x);
      const u = ax * 0.75 + z * 0.65;
      f += 0.007 * Math.sin(u * 55 + (0.78 - y) * 18 + vnoise3(x * 9, y * 9, z * 9) * 1.5) * sstep(0.52, 0.6, y);
    }
    // 胸腹：自右腋斜向左腰的浅褶
    if (y > 0.6 && y < 0.98 && Math.abs(x) < 0.21 && z > -0.02) f += 0.0028 * Math.sin((x * 0.6 - y * 0.8) * 60 + seed) * sstep(0.6, 0.66, y);
    f += 0.0015 * fbm3(x * 30 + seed, y * 30, z * 30, 2);
    return f * fade;
  };
  // 交领（右衽）、腰带、带端：凸起的布边
  const trims = (x, y, z) => {
    let d = 1e9;
    // 腰带：腹部一圈宽带
    const ring = ellipse2(x, z + 0.01, 0.192, 0.152);
    d = Math.min(d, Math.max(Math.abs(y - 0.62) - 0.03, Math.abs(ring + 0.004) - 0.012));
    // 带端：两条自带结垂到两膝之间
    for (const s of [1, -1]) {
      const bx = 0.03 * s + (0.6 - y) * 0.03 * s;
      const zf = 0.15 + (0.62 - y) * 1.35;
      if (y < 0.62 && y > 0.16) d = Math.min(d, sd.roundBox(x - bx, y - 0.39, z - Math.min(zf, 0.44 + (0.5 - Math.min(y, 0.5)) * 0.07 + 0.012), 0.022, 0.23, 0.006, 0.004));
    }
    d = Math.min(d, sd.ellipsoid(x, y - 0.615, z - 0.155, 0.035, 0.028, 0.02)); // 带结
    if (y > 0.62 && y < 1.1) {
      // 交领：两道布边自颈两侧斜下，右衽交于胸右侧
      const chest = sd.ellipsoid(x, y - 0.865, z + 0.005, 0.205, 0.155, 0.133);
      // 外襟（大襟）边：自颈部左侧斜向右腋下；内襟边：短，自颈部右侧斜下，被外襟压住
      const u = (y - 1.0), t1 = x - (-0.05 + u * -0.62);
      const l1 = smax(Math.abs(t1) - 0.02, Math.max(0.72 - y, y - 1.02), 0.01);
      const t2 = x - (0.05 + u * 0.3);
      const l2 = smax(Math.abs(t2) - 0.014, Math.max(0.86 - y, y - 1.02), 0.01);
      const lap = Math.min(l1, smax(l2, -t1, 0.006));
      d = Math.min(d, Math.max(lap, Math.abs(chest) - 0.011));
      // 衣领绕颈
      d = Math.min(d, sd.torus(x, (y - 1.01) * 1.15, z - 0.005, 0.068, 0.022));
    }
    return d;
  };
  const sdf = (x, y, z) => {
    let d = g.eval(x, y, z);
    d -= fold(x, y, z, d);
    d = smin(d, trims(x, y, z), 0.008);
    d = Math.min(d, shoes.eval(x, y, z));
    // 袖口：两个袖口在腹前相合处的布边环（略凹进的袖筒口）
    for (const s of [1, -1]) {
      const cx = 0.07 * s;
      const q = Math.hypot(y - 0.71, z - 0.27);
      const rim = Math.max(Math.abs(x - cx) - 0.008, Math.abs(q - 0.088) - 0.008);
      d = smin(d, rim, 0.006);
    }
    return Math.max(d, -y); // 坐底切平
  };
  return { sdf, bounds: { min: [-0.42, 0, -0.38], max: [0.42, 1.12, 0.62] } };
}

/** 完整坐像（名义坐标）：{ sdf, headSdf, bodySdf, headBounds, bodyBounds, spout, spoutDir } */
export function zodiacFigure(index) {
  const kind = ZODIAC[index];
  const H = zodiacHeadLocal(kind);
  const body = robeBody(index * 3.1);
  const pitch = H.pitch || 0;
  const R = rotX(-pitch);           // 局部→名义
  const Rt = mT(R);
  const hp = HEAD_POS;
  const HS = HEAD_SCALE;
  const toLocal = (x, y, z) => { const q = mv(Rt, x - hp[0], y - hp[1], z - hp[2]); return [q[0] / HS, q[1] / HS, q[2] / HS]; };
  const toFig = (p) => add(mv(R, p[0] * HS, p[1] * HS, p[2] * HS), hp);
  const neckTop = toFig(H.neck);
  const neckR = (H.neckR || 0.06) * HS;
  // 兽颈：从衣领伸出，接到兽首
  const neckSdf = (x, y, z) => sd.roundCone(x, y, z, NECK_BASE[0], NECK_BASE[1] + 0.02, NECK_BASE[2] + 0.01, neckTop[0], neckTop[1], neckTop[2], neckR * 1.05, neckR);
  const headOnly = (x, y, z) => {
    const q = toLocal(x, y, z);
    let d = H.sdf(q[0], q[1], q[2]) * HS;
    // 颈部并入头部网格（毛发同纹理）
    let dn = neckSdf(x, y, z);
    if (dn < 0.006 && dn > -0.006) dn += H.neckScales ? scales(q[0], q[1], q[2], 120, 0.001) : hair(q[0], q[1], q[2], norm([0, -1, -0.3]), 200, 0.0009);
    d = smin(d, dn, 0.03);
    // 颈根埋进衣领（衣领以下切掉，避免与身体网格重叠太多）
    return Math.max(d, 0.985 - y);
  };
  const bodySdf = body.sdf;
  const sdf = (x, y, z) => Math.min(bodySdf(x, y, z), headOnly(x, y, z));
  const hb = H.R * HS + 0.04;
  const headBounds = { min: [-hb, 0.96, hp[2] - hb], max: [hb, hp[1] + hb, hp[2] + hb + 0.05] };
  const spout = toFig(H.spout), spoutDir = norm(mv(R, ...H.spoutDir));
  return { kind, sdf, headSdf: headOnly, bodySdf, headBounds, bodyBounds: body.bounds, spout, spoutDir };
}

// ------------------------------------------------------------------ 网格化 + 烘焙 aux
/** aux（Uint8 归一化 vec4）：x = 凹腔 + 遮蔽（锈暗），y = 凸棱（磨亮） */
function bakeAux(geo, sdf, { aoDist = 0.05, cavDist = 0.006 } = {}) {
  const Pp = geo.attributes.position.array, N = geo.attributes.normal.array;
  const n = Pp.length / 3;
  const aux = new Uint8Array(n * 4);
  const steps = [0.1, 0.25, 0.5, 1.0];
  for (let i = 0; i < n; i++) {
    const x = Pp[i * 3], y = Pp[i * 3 + 1], z = Pp[i * 3 + 2];
    const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
    let occ = 0, ws = 0;
    for (let s = 0; s < steps.length; s++) {
      const h = steps[s] * aoDist, w = 1 / (1 + s * 0.6);
      occ += w * clamp((h - sdf(x + nx * h, y + ny * h, z + nz * h)) / h, 0, 1); ws += w;
    }
    occ /= ws;
    const ground = clamp(1 - y / 0.06, 0, 1) * 0.4;
    const dc = sdf(x + nx * cavDist, y + ny * cavDist, z + nz * cavDist);
    const cav = clamp(1 - dc / cavDist, 0, 1);
    const di = sdf(x - nx * cavDist, y - ny * cavDist, z - nz * cavDist);
    const edge = clamp(1 - (-di) / cavDist, 0, 1);
    aux[i * 4] = Math.round(clamp(cav * 0.75 + occ * 0.9 + ground, 0, 1) * 255);
    aux[i * 4 + 1] = Math.round(clamp(edge * 1.3 - 0.15, 0, 1) * 255);
    aux[i * 4 + 2] = 0; aux[i * 4 + 3] = 255;
  }
  geo.setAttribute('aux', new THREE.BufferAttribute(aux, 4, true));
  return geo;
}
export { bakeAux };

/** 单个生肖坐像的头、身网格（名义坐标）。lod 0 = 近景，1 = 远景 */
export function buildZodiacGeometry(index, lod = 0, detail = 1) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const F = zodiacFigure(index);
  const f = 1 / Math.sqrt(Math.max(0.05, detail));
  const ch = [0.0024, 0.005][lod] * f, cb = [0.008, 0.014][lod] * f;
  const pad = (b, p) => ({ min: b.min.map((v) => v - p), max: b.max.map((v) => v + p) });
  const hb = pad(F.headBounds, ch * 2), bb = pad(F.bodyBounds, cb * 2);
  const head = meshSDF(F.headSdf, { min: hb.min, max: hb.max, cell: ch, smooth: 1, smoothFactor: 0.4, project: 1, bandScale: 1.6 });
  const body = meshSDF(F.bodySdf, { min: bb.min, max: bb.max, cell: cb, smooth: 1, smoothFactor: 0.45, project: 1, bandScale: 1.6 });
  bakeAux(head, F.sdf, { aoDist: 0.035, cavDist: 0.003 });
  bakeAux(body, F.sdf, { aoDist: 0.08, cavDist: 0.008 });
  const ms = typeof performance !== 'undefined' ? Math.round(performance.now() - t0) : 0;
  console.log(`[zodiac] ${ZODIAC_CN[index]} lod${lod}: head ${head.index.count / 3} + body ${body.index.count / 3} tris, ${ms} ms`);
  return { head, body, spout: F.spout, spoutDir: F.spoutDir };
}

/** 缓存版本（浏览器从 generated/ 读取；缺失时现场构建） */
export async function zodiacGeometries(index, lod = 0, detail = 1) {
  const name = `zodiac-${ZODIAC[index]}-l${lod}-v${ZODIAC_VERSION}`;
  let built = null;
  const get = () => (built ||= buildZodiacGeometry(index, lod, detail));
  const head = await loadOrBuild(name + '-head', () => get().head);
  const body = await loadOrBuild(name + '-body', () => get().body);
  const F = built || zodiacFigure(index);
  return { head, body, spout: F.spout, spoutDir: F.spoutDir };
}

/** 本地预览用：返回 { sdf, center, radius } */
export function previewHead(index) {
  const H = zodiacHeadLocal(ZODIAC[index]);
  return { sdf: H.sdf, center: [0, 0.02, 0.03], radius: H.R * 0.75 };
}
export function previewFigure(index) {
  const F = zodiacFigure(index);
  return { sdf: F.sdf, center: [0, 0.65, 0.1], radius: 0.75 };
}
