// 十二生肖兽首人身铜像（海晏堂前水法）：SDF 雕塑 + 烘焙。
// 以传世的圆明园兽首铜像为准（鼠牛虎兔龙蛇马羊猴鸡狗猪）：兽首写实，结构按真实头骨（颅、眉弓、颧弓、鼻梁、
// 口鼻、下颌）分块雕出，眼睛内嵌（眼窝 + 眼睑 + 刻出的瞳孔），毛发用规则的錾刻纹：
//   几何上只雕大的毛簇 / 鬃绺 / 鳞 / 羽；细密的錾刻发丝由材质（src/fountain/bronze.js）按烘焙的 eng 属性
//   （每顶点的毛流方向 + 纹理类型）在着色器里画出，近看锐利、远看不闪。
// 人身：按铜版画（西洋楼铜版画·海晏堂西面）——穿交领宽袖袍、盘腿或支一膝坐在台座上，手持扇、杖、卷轴等，
//   十二尊按序号区分坐姿、手势、衣褶走向与持物。
// 流程参考 athenaion src/sculpt：SDF → meshSDF（surface nets）→ 烘焙 aux（x 凹腔/AO，y 凸棱）、eng（錾刻毛流）
//   → loadOrBuild 缓存（node tools/bake.mjs fountains，在渲染节点执行）。
//
// 坐标：名义尺寸（米，真人大小的坐像），台面 y = 0，面朝 +Z，头顶约 y ≈ ZODIAC_TOP。放置时按 slot.size 缩放。
//   import { zodiacGeometries, ZODIAC, ZODIAC_TOP } from '../sculpt/zodiac.js';
//   const { head, body, spout, spoutDir } = await zodiacGeometries(i, lod);   // spout: 名义坐标的嘴部喷口
import * as THREE from 'three';
import { meshSDF } from './mesher.js';
import { loadOrBuild } from '../core/cache.js';
import { sd, smin, smax, clamp, sstep, lerp, vnoise3, fbm3, hash1, Group, bezier, mmul, ellipse2, rotX, rotY, rotZ, mv, mT, norm, sub, add, scale, cross, len, dot } from './sdf.js';

export const ZODIAC_VERSION = 11;
// r7：只改 LOD0（近景精模）的兽首另加修订后缀，LOD1/2 的烘焙名与几何不变（镜头 1–11 不受影响）。
//   dog：垂耳改薄、贴颊、耳梢外翻，耳面加长毛绺浮雕（镜头 17 从侧后方 5 m 看到的就是狗的耳背）
export const ZODIAC_L0_REV = { dog: 'r7' };  // v11（r6 补）：袍前缘管状褶去团块、布边 / 袖缘改圆截面（去锯齿）、袖筒截面下垂成水滴形（袖口非正圆）、虎颊毛流连续、鸡冠竖向肉褶
// v10（r6）：鸡冠侧面改为透镜形凸面 + 浅肉褶。v9：膝上袍裾改为悬链布面 + 张力褶 + 前缘管状垂褶、支膝帐篷褶；垂袖 U 形悬垂褶、腰腹压褶、束带上鼓；手下布面让开；鸡冠降低、羽披收窄；毛流跨类型弱平滑
// v8：毛流沿网格平滑成组；袍身镶边/袖口圆润、衣褶分区平滑窗口、扇贝形袍摆；搭膝臂重摆；手指分节（细网格）；鸡颈羽、猴眉嵴、龙须重做
// v7：毛流改为逐顶点方向（flw），袍褶圆脊加深（石雕袍身）、兔耳缩短；新增 lod 2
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
/** 左右对称地添加一对部件 */
function pair(g, mk) { g.add(mk(1)); g.add(mk(-1)); }
const X = (p, s) => [p[0] * s, p[1], p[2]];

/**
 * 圆角矩形截面的渐缩块：a→b 为轴，截面半宽 wa→wb、半高 ha→hb，倒角 r；up 为截面"上"方向。
 * 用于吻部、鼻梁、下颌这类有"面"的结构（椭球拼不出平整的颊面与鼻梁）。端面也按 r 倒圆。
 */
function boxSeg(a, b, wa, ha, wb, hb, r, up = [0, 1, 0]) {
  const L = len(sub(b, a)), ax = norm(sub(b, a));
  const sx = norm(cross(up, ax)), uy = cross(ax, sx);
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    const t = px * ax[0] + py * ax[1] + pz * ax[2];
    const tc = clamp(t / L, 0, 1);
    const w = lerp(wa, wb, tc), h = lerp(ha, hb, tc);
    const lx = px * sx[0] + py * sx[1] + pz * sx[2], ly = px * uy[0] + py * uy[1] + pz * uy[2];
    const rr = Math.min(r, w * 0.98, h * 0.98);
    const qx = Math.abs(lx) - w + rr, qy = Math.abs(ly) - h + rr;
    const d2 = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
    return smax(d2, Math.max(-t, t - L), rr * 1.2);
  };
}
const BX = (a, b, wa, ha, wb, hb, r, k = 0.01, up, extra) => P(boxSeg(a, b, wa, ha, wb, hb, r, up), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
  len(sub(b, a)) / 2 + Math.hypot(Math.max(wa, wb), Math.max(ha, hb)), k, extra);

/** 沿折线的管（角、须、鬃），半径 ra→rb；可选环纹（角）rings: [频率(每米), 深度]；flat: 截面压扁（鬃绺） */
function tubeSdf(pts, ra, rb, rings = null, pw = 0.85) {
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
      let r = ra + (rb - ra) * Math.pow(t, pw);
      // 角的环棱：锐利的脊（|sin| 的尖谷朝外）
      if (rings) r -= rings[1] * (1 - Math.pow(1 - Math.abs(Math.sin(t * total * rings[0] * Math.PI)), 3)) * (1 - t * 0.75);
      const d = Math.hypot(x - a[0] - bax * h, y - a[1] - bay * h, z - a[2] - baz * h) - r;
      if (d < best) best = d;
      acc += segLen[i];
    }
    return best;
  };
}
const T = (pts, ra, rb, k = 0.01, rings = null, pw) => {
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of pts) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p[i]); mx[i] = Math.max(mx[i], p[i]); }
  const c = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
  return P(tubeSdf(pts, ra, rb, rings, pw), c, Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2 + Math.max(ra, rb), k);
};

/**
 * 耳：有厚度的耳壳。base→tip 为耳轴，n 为耳窝朝向；w 耳根半宽，t 耳壳壁厚；截面压扁成椭圆，n 一侧挖出耳窝（边缘成卷起的耳廓）。
 * tipR：耳尖相对半宽；bend：耳尖沿 -n 方向弯（耳廓后卷 / 耳尖下折）。
 */
function earPart(base, tip, n, w, t, cup = 0.7, k = 0.012, tipR = 0.25, bend = 0, flat = 0.3) {
  const ax = norm(sub(tip, base));
  n = norm(sub(n, scale(ax, dot(n, ax))));
  const L = len(sub(tip, base));
  const th = Math.max(t * 2.2, w * flat);    // 耳壳半厚（含耳窝深）；flat：最小厚宽比（r7 加，缺省 0.3 与原来一致）
  const sc = w / th;
  const tb = sub(tip, base);
  // 耳窝：内缩同形体沿 n 平移，留下 ≈1.6t 厚的耳背；cup 越大窝越深
  const sh = lerp(th, -0.24 * th + 1.6 * t, cup);
  const f = (x, y, z) => {
    let px = x - base[0], py = y - base[1], pz = z - base[2];
    const s = clamp((px * ax[0] + py * ax[1] + pz * ax[2]) / L, 0, 1);
    if (bend) { const b = bend * s * s; px += n[0] * b; py += n[1] * b; pz += n[2] * b; }
    const h = px * n[0] + py * n[1] + pz * n[2];
    const e = h * (sc - 1);
    let d = sd.roundCone(px + n[0] * e, py + n[1] * e, pz + n[2] * e, 0, 0, 0, tb[0], tb[1], tb[2], w, w * tipR) / sc;
    if (cup > 0) {
      const h2 = h - sh, e2 = h2 * (sc - 1);
      const qx = px - n[0] * sh + n[0] * e2 - ax[0] * w * 0.25, qy = py - n[1] * sh + n[1] * e2 - ax[1] * w * 0.25, qz = pz - n[2] * sh + n[2] * e2 - ax[2] * w * 0.25;
      const ci = sd.roundCone(qx, qy, qz, 0, 0, 0, tb[0] * 0.9, tb[1] * 0.9, tb[2] * 0.9, w * 0.76, w * tipR * 0.55) / sc;
      d = smax(d, -ci, t * 0.8);
    }
    return d;
  };
  return P(f, [(base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, (base[2] + tip[2]) / 2], L / 2 + w + th + Math.abs(bend), k);
}

/**
 * 内嵌的眼：先挖眼窝，再放眼球（刻瞳孔），最后是包住眼球的上下眼睑（杏仁形睑裂）。
 * c：右眼中心（x>0，左眼镜像），r：眼球半径，look：视线方向（x>0 侧）。
 * o.w / o.h：睑裂半宽 / 半高（以 r 为单位的方向余弦），o.tilt：睑裂倾角（外眼角上挑为正），o.lid：睑厚。
 */
function eyeParts(g, c, r, look = [0, 0, 1], o = {}) {
  const ow = o.w ?? 0.8, oh = o.h ?? 0.42, tilt = o.tilt ?? 0.12, lidT = o.lid ?? 0.18, k = o.k ?? r * 0.35;
  // 自动定深：把眼球中心沿视线推到"面"下 depth·r 处（只露出前面一片眼球），不靠手调坐标
  const L0 = norm(look);
  let c0 = c.slice();
  if (o.auto !== false) {
    for (let it = 0; it < 4; it++) {
      const d0 = g.eval(c0[0], c0[1], c0[2]);
      const want = -(o.depth ?? 0.45) * r;
      c0 = add(c0, scale(L0, -(d0 - want) * 0.8));
    }
  }
  c = c0;
  for (const s of [1, -1]) {
    const cc = [c[0] * s, c[1], c[2]];
    const Lv = norm([look[0] * s, look[1], look[2]]);
    let U = norm(sub([0, 1, 0], scale(Lv, Lv[1])));
    let S = cross(U, Lv);                      // 指向外眼角一侧（s 侧）
    if (S[0] * s < 0) S = scale(S, -1);
    // 倾斜睑裂：在 (S, U) 平面里转 tilt
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const S2 = add(scale(S, ct), scale(U, st)), U2 = add(scale(U, ct), scale(S, -st));
    // 眼窝
    g.add(P((x, y, z) => Math.hypot(x - cc[0] - Lv[0] * r * 0.35, y - cc[1] - Lv[1] * r * 0.35, z - cc[2] - Lv[2] * r * 0.35) - r * 1.18, cc, r * 1.6, r * 0.25, { sub: true }));
    // 眼球 + 瞳孔（浅刻的圆圈与中心钻孔，铜像兽首的做法）
    g.add(P((x, y, z) => {
      const dx = x - cc[0], dy = y - cc[1], dz = z - cc[2];
      const rr = Math.hypot(dx, dy, dz);
      let d = rr - r;
      const a = (dx * Lv[0] + dy * Lv[1] + dz * Lv[2]) / Math.max(rr, 1e-6);
      d += 0.06 * r * (1 - sstep(0.0, 0.05, Math.abs(a - 0.86))) + 0.14 * r * sstep(0.935, 0.97, a);
      return d;
    }, cc, r * 1.2, r * 0.1));
    // 眼睑：眼球外的一层壳，睑裂（杏仁形）处开口
    g.add(P((x, y, z) => {
      const dx = x - cc[0], dy = y - cc[1], dz = z - cc[2];
      const rr = Math.max(Math.hypot(dx, dy, dz), 1e-6);
      const fl = (dx * Lv[0] + dy * Lv[1] + dz * Lv[2]) / rr;
      const fu = (dx * S2[0] + dy * S2[1] + dz * S2[2]) / rr / ow;
      const fv = (dx * U2[0] + dy * U2[1] + dz * U2[2]) / rr;
      // 杏仁形：上睑弧高、下睑弧平；内眼角（fu<0）略低
      const lim = (fv > 0 ? oh : oh * 0.7) * Math.max(0, 1 - fu * fu) * (1 + 0.15 * fu);
      const open = Math.abs(fv) - lim;                // <0 在睑裂内
      const shell = Math.abs(rr - r * (1.02 + lidT * 0.5)) - r * lidT;
      let d = smax(shell, -open * r * 1.2, r * 0.12);
      d = smax(d, (-fl - 0.25) * r, r * 0.2);        // 只要前半
      return d;
    }, cc, r * 1.5, k));
  }
}

// ------------------------------------------------------------------ 表面纹理（几何只做大尺度：毛簇、鬃绺、鳞、羽、皱）
function basis(f) {
  const a = Math.abs(f[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(f, a)), v = cross(f, u);
  return [u, v];
}
/** 毛簇：沿流向排列的覆瓦状发绺（每绺根部低、梢部高并压在下一绺上），只到毫米级，不做细发丝 */
function locks(x, y, z, flow, w, amp, seed = 0) {
  const [u] = basis(flow);
  const a = (x * u[0] + y * u[1] + z * u[2]) / w + seed;
  const c = (x * flow[0] + y * flow[1] + z * flow[2]) / (w * 2.6);
  const col = Math.floor(a);
  const cc = c + hash1(col * 7.3 + seed) * 0.9;
  const row = Math.floor(cc), v = cc - row;
  const fa = a - col - 0.5;
  // 绺宽随 v 收窄，梢尖圆
  const wid = 0.5 * (1 - 0.55 * v);
  const inside = 1 - sstep(wid - 0.12, wid, Math.abs(fa));
  return amp * (inside * (0.35 + 0.65 * v) - 0.3);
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
/** 规则鳞片：沿 flow 的错列覆瓦鳞（龙、蛇），比 Voronoi 整齐 */
function rowScales(x, y, z, flow, w, amp) {
  const [u] = basis(flow);
  const a = (x * u[0] + y * u[1] + z * u[2]) / w;
  const c = (x * flow[0] + y * flow[1] + z * flow[2]) / (w * 0.8);
  const row = Math.floor(c);
  const a2 = a + (row & 1) * 0.5;
  const fa = a2 - Math.floor(a2) - 0.5, fc = c - row;
  // 每片鳞：前缘圆弧（压在后一排上），根部低
  const e = Math.hypot(fa * 1.25, (1 - fc) * 0.9);
  const edge = sstep(0.5, 0.62, e);
  return amp * ((1 - edge) * (0.3 + 0.7 * fc) - 0.35);
}
/** 羽：成排的覆瓦羽片（沿 flow），每片带羽轴 */
function feathers(x, y, z, flow, freq, amp) {
  const [u] = basis(flow);
  const a = (x * u[0] + y * u[1] + z * u[2]) * freq, c = (x * flow[0] + y * flow[1] + z * flow[2]) * freq * 1.3;
  const row = Math.floor(c);
  const a2 = a + (row & 1) * 0.5;
  const fa = a2 - Math.floor(a2) - 0.5, fc = c - row;
  const edge = Math.hypot(fa * 1.4, (1 - fc) * 0.9);
  const shingle = fc * 0.8 + 0.25 * (1 - sstep(0.0, 0.08, Math.abs(edge - 0.55)));
  const vane = 1 - sstep(0.0, 0.05, Math.abs(fa));
  return amp * (shingle * 0.8 + vane * 0.25 - 0.4);
}

// ------------------------------------------------------------------ 十二兽首（局部坐标：颅中心为原点，+Z 吻部，+Y 上；米）
// 每个返回 { g, tex(x,y,z) → 位移, flow(x,y,z) → [fx,fy,fz,type], R, neck, spout, spoutDir, pitch, yaw?, neckR? }
// flow.type：0 光面，1 短毛錾纹，2 长鬃 / 长毛錾纹，3 羽枝纹，4 皱纹（细横纹）
const radial = (x, y, z, o, back = 0.25) => norm([x - o[0], (y - o[1]) * 0.8 - back * len([x - o[0], y - o[1], z - o[2]]), z - o[2]]);
const F = (v, type) => { const n = norm(v); return [n[0], n[1], n[2], type]; };

function headRat() {
  const g = new Group([], 0.016);
  g.add(E([0, 0.015, -0.025], [0.056, 0.05, 0.072], 0.03));                       // 颅
  g.add(BX([0, 0.002, -0.01], [0, -0.012, 0.15], 0.044, 0.046, 0.013, 0.016, 0.014, 0.03)); // 尖吻（含下颌）
  g.add(E([0, -0.006, 0.152], [0.011, 0.0095, 0.009], 0.007));                     // 鼻头
  pair(g, (s) => E([0.014 * s, -0.019, 0.118], [0.016, 0.014, 0.026], 0.01));     // 须垫
  pair(g, (s) => E([0.038 * s, -0.022, 0.02], [0.022, 0.03, 0.045], 0.025));      // 颊
  pair(g, (s) => earPart([0.034 * s, 0.045, -0.035], [0.07 * s, 0.092, -0.048], [0.5 * s, 0.15, 1], 0.033, 0.0032, 0.9, 0.01, 0.95, 0.004));
  pair(g, (s) => ER([0.03 * s, 0.036, 0.04], rotZ(0.3 * s), [0.016, 0.007, 0.016], 0.008)); // 眶上
  eyeParts(g, [0.032, 0.026, 0.05], 0.0095, [0.75, 0.15, 0.65], { w: 0.85, h: 0.6, lid: 0.16 });
  g.add(P((x, y, z) => sd.roundBox(Math.abs(x) - 0.0038, y + 0.027, z - 0.142, 0.0033, 0.0075, 0.0024, 0.001), [0, -0.027, 0.142], 0.02, 0.002)); // 门齿
  g.add(P((x, y, z) => smax(sd.ellipsoid(x, y + 0.03, z - 0.13, 0.013, 0.0038, 0.03), 0.095 - z, 0.004), [0, -0.03, 0.13], 0.03, 0.003, { sub: true }));
  for (let i = 0; i < 3; i++) pair(g, (s) => T(bezier([0.022 * s, -0.018 + i * 0.005, 0.125], [0.065 * s, -0.022 + i * 0.01, 0.125], [0.1 * s, -0.035 + i * 0.018, 0.1], null, 8), 0.0021, 0.0012, 0.003));
  const tex = () => 0;
  const flow = (x, y, z) => (y > 0.05 && Math.abs(x) > 0.035) ? F([0, 1, 0], 0) : F(radial(x, y, z, [0, -0.01, 0.17]), 1);
  return { g, tex, flow, R: 0.2, neck: [0, -0.045, -0.07], spout: [0, -0.03, 0.15], spoutDir: [0, -0.3, 1], pitch: 0.1 };
}

function headOx() {
  const g = new Group([], 0.02);
  g.add(E([0, 0.035, -0.035], [0.085, 0.075, 0.085], 0.035));                         // 颅
  g.add(BX([0, 0.02, -0.03], [0, -0.03, 0.19], 0.08, 0.085, 0.064, 0.055, 0.035, 0.04)); // 长方脸（含下颌）
  g.add(E([0, -0.035, 0.195], [0.068, 0.05, 0.04], 0.03));                            // 宽鼻镜
  g.add(C([-0.082, 0.092, -0.045], [0.082, 0.092, -0.045], 0.03, 0.03, 0.03));          // 角基横脊（额顶）
  pair(g, (s) => ER([0.034 * s, -0.025, 0.225], rotY(0.5 * s), [0.014, 0.012, 0.02], 0.005, { sub: true })); // 鼻孔
  pair(g, (s) => ER([0.038 * s, -0.022, 0.218], rotY(0.5 * s), [0.022, 0.018, 0.014], 0.008));  // 鼻翼
  pair(g, (s) => T(bezier([0.08 * s, 0.092, -0.045], [0.19 * s, 0.08, -0.045], [0.25 * s, 0.14, -0.005], [0.23 * s, 0.22, 0.045], 16), 0.03, 0.006, 0.014, [45, 0.0024]));
  pair(g, (s) => earPart([0.082 * s, 0.05, -0.07], [0.165 * s, 0.032, -0.06], [0.45 * s, 0.25, 1], 0.028, 0.005, 0.8, 0.012, 0.45, 0.004));
  pair(g, (s) => ER([0.06 * s, 0.062, 0.045], rotZ(0.25 * s), [0.03, 0.014, 0.026], 0.012)); // 眉骨
  eyeParts(g, [0.07, 0.035, 0.05], 0.015, [0.8, 0.08, 0.6], { w: 0.85, h: 0.48, lid: 0.22 });
  g.add(P((x, y, z) => smax(sd.ellipsoid(x, y + 0.077, z - 0.2, 0.055, 0.0055, 0.045), 0.15 - z, 0.01), [0, -0.077, 0.2], 0.06, 0.004, { sub: true }));
  for (let i = 0; i < 7; i++) {                                                         // 额上旋毛（几何小卷）
    const a = i * 2.4, rr = 0.012 + i * 0.0045;
    g.add(E([Math.cos(a) * rr, 0.075 + Math.sin(a) * rr * 0.8, 0.075 + 0.01 * Math.sin(a)], [0.01, 0.008, 0.007], 0.006));
  }
  const tex = () => 0;
  const flow = (x, y, z) => {
    if (Math.abs(x) > 0.085 && y > 0.065) return F([0, 1, 0], 0);
    if (Math.hypot(x, y - 0.075, z - 0.075) < 0.045) return F([-(y - 0.075), x, 0.01], 1);
    if (z > 0.17 && y > -0.07) return F([1, 0, 0], 4);
    return F(radial(x, y, z, [0, -0.04, 0.22]), 1);
  };
  return { g, tex, flow, R: 0.3, neck: [0, -0.07, -0.1], spout: [0, -0.077, 0.22], spoutDir: [0, -0.2, 1], pitch: 0.15, neckR: 0.075 };
}

function headTiger() {
  const g = new Group([], 0.018);
  g.add(E([0, 0.03, -0.015], [0.082, 0.07, 0.08], 0.03));                            // 颅
  g.add(BX([0, 0.0, -0.01], [0, -0.035, 0.125], 0.07, 0.072, 0.048, 0.04, 0.028, 0.03)); // 面（短、方）
  g.add(BX([0, 0.052, 0.02], [0, 0.012, 0.125], 0.036, 0.02, 0.026, 0.016, 0.014, 0.02)); // 宽平鼻梁
  pair(g, (s) => E([0.024 * s, -0.03, 0.112], [0.026, 0.021, 0.022], 0.01));         // 须垫
  g.add(ER([0, 0.006, 0.133], rotX(0.35), [0.022, 0.012, 0.011], 0.007));             // 鼻头
  pair(g, (s) => E([0.055 * s, -0.018, 0.03], [0.03, 0.036, 0.045], 0.03));          // 颊
  g.add(P((x, y, z) => smax(sd.ellipsoid(x, y + 0.054, z - 0.11, 0.032, 0.013, 0.05), 0.045 - z, 0.01), [0, -0.054, 0.11], 0.06, 0.005, { sub: true }));
  pair(g, (s) => C([0.02 * s, -0.042, 0.116], [0.019 * s, -0.062, 0.118], 0.005, 0.0011, 0.002));  // 上犬齿
  pair(g, (s) => C([0.018 * s, -0.07, 0.11], [0.018 * s, -0.055, 0.112], 0.0042, 0.001, 0.002));   // 下犬齿
  for (let i = -2; i <= 2; i++) g.add(E([i * 0.0062, -0.045, 0.121], [0.0028, 0.0038, 0.0028], 0.001));
  // 颊鬃：贴着颊面向后下张开的成排鬃绺
  for (let i = 0; i < 5; i++) pair(g, (s) => {
    const y0 = 0.005 - i * 0.016, z0 = 0.04 - i * 0.012;
    return T(bezier([0.06 * s, y0, z0], [0.085 * s, y0 - 0.01, z0 - 0.025], [0.098 * s, y0 - 0.028, z0 - 0.055], null, 8), 0.013, 0.003, 0.022);
  });
  for (let i = 0; i < 3; i++) g.add(C([-0.02, 0.04 - i * 0.008, 0.103 - i * 0.004], [0.02, 0.04 - i * 0.008, 0.103 - i * 0.004], 0.0024, 0.0024, 0.004)); // 鼻梁皱
  pair(g, (s) => earPart([0.058 * s, 0.07, -0.03], [0.08 * s, 0.103, -0.04], [0.35 * s, 0.15, 1], 0.028, 0.0045, 0.85, 0.012, 0.85, 0.003));
  pair(g, (s) => ER([0.038 * s, 0.056, 0.068], rotZ(0.25 * s), [0.028, 0.01, 0.018], 0.012));   // 眉骨
  eyeParts(g, [0.04, 0.035, 0.07], 0.012, [0.32, 0.05, 0.95], { w: 0.85, h: 0.4, tilt: 0.25, lid: 0.22 });
  const tex = (x, y, z) => {
    let d = 0;
    // v11：虎纹是宽而缓的浅浮起（原来 0.75→0.9 的陡边 + |x|>0.035 的硬截断，在颊上读成一道道焊缝 / 补丁边）
    const stripe = Math.sin(Math.atan2(y - 0.02, Math.abs(x)) * 8 + vnoise3(x * 25, y * 25, z * 25) * 1.6);
    d += 0.0008 * sstep(0.45, 0.95, stripe) * sstep(0.03, 0.05, Math.abs(x));
    if (z > 0.03 && y > 0.04 && Math.abs(x) < 0.03) {                                   // 额上"王"字
      const wang = Math.min(Math.abs(y - 0.088), Math.abs(y - 0.074), Math.abs(y - 0.06));
      if (Math.abs(x) < 0.02) d += 0.0014 * (1 - sstep(0.0015, 0.0035, wang));
      if (y > 0.058 && y < 0.09) d += 0.0014 * (1 - sstep(0.0015, 0.0035, Math.abs(x)));
    }
    return d;
  };
  // v11：颊部毛流不再按 |x|>0.06 && y<0.02 硬切成长鬃（类型 2）——那一块的錾刻方向、纹样都与周围不同，
  // 4K 下读成颊上贴了一块补丁。现在全头同为短毛錾纹，颊鬃处的方向由面部放射方向平滑转向后下方。
  const flow = (x, y, z) => {
    const r = radial(x, y, z, [0, -0.01, 0.15]);
    const w = sstep(0.045, 0.075, Math.abs(x)) * (1 - sstep(0.0, 0.035, y)) * (1 - sstep(0.06, 0.1, z));
    const c = norm([Math.sign(x || 1), -0.4, -0.6]);
    return F([lerp(r[0], c[0], w), lerp(r[1], c[1], w), lerp(r[2], c[2], w)], 1);
  };
  return { g, tex, flow, R: 0.24, neck: [0, -0.06, -0.07], spout: [0, -0.054, 0.13], spoutDir: [0, -0.25, 1], pitch: 0.08, neckR: 0.07 };
}

function headRabbit() {
  const g = new Group([], 0.018);
  g.add(E([0, 0.022, -0.022], [0.055, 0.056, 0.072], 0.03));                          // 颅
  g.add(BX([0, 0.008, -0.01], [0, -0.012, 0.102], 0.046, 0.052, 0.026, 0.028, 0.024, 0.03)); // 面（短吻，含下颌）
  pair(g, (s) => E([0.013 * s, -0.02, 0.098], [0.015, 0.014, 0.015], 0.009));         // 须垫
  g.add(E([0, -0.004, 0.107], [0.009, 0.0065, 0.0055], 0.005));                       // 鼻
  g.add(P((x, y, z) => sd.roundBox(x, y + 0.022, z - 0.108, 0.0011, 0.011, 0.008, 0.0007), [0, -0.022, 0.108], 0.02, 0.002, { sub: true })); // 唇裂
  g.add(P((x, y, z) => smax(sd.ellipsoid(x, y + 0.035, z - 0.093, 0.016, 0.0035, 0.022), 0.075 - z, 0.004), [0, -0.035, 0.093], 0.03, 0.003, { sub: true }));
  pair(g, (s) => earPart([0.022 * s, 0.062, -0.045], [0.06 * s, 0.2, -0.105], [0.42 * s, 0.06, 1], 0.03, 0.0045, 0.9, 0.014, 0.5, -0.006));
  pair(g, (s) => ER([0.036 * s, 0.045, 0.032], rotZ(0.3 * s), [0.02, 0.008, 0.02], 0.01)); // 眶上
  eyeParts(g, [0.042, 0.028, 0.034], 0.0115, [0.9, 0.12, 0.42], { w: 0.85, h: 0.5, tilt: 0.05, lid: 0.18, depth: 0.5 });
  const tex = () => 0;
  const flow = (x, y, z) => y > 0.07 ? F([0.05 * Math.sign(x), 1, -0.25], 1) : F(radial(x, y, z, [0, 0, 0.12]), 1);
  return { g, tex, flow, R: 0.3, neck: [0, -0.045, -0.07], spout: [0, -0.035, 0.105], spoutDir: [0, -0.3, 1], pitch: 0.12 };
}

function headDragon() {
  const g = new Group([], 0.016);
  g.add(E([0, 0.03, -0.035], [0.07, 0.065, 0.08], 0.03));                             // 颅
  g.add(BX([0, 0.02, -0.02], [0, 0.015, 0.2], 0.052, 0.036, 0.04, 0.025, 0.018, 0.03)); // 上颌（长、上平）
  pair(g, (s) => E([0.042 * s, -0.022, -0.02], [0.032, 0.045, 0.055], 0.03));        // 颊（连接上下颌）
  g.add(BX([0, -0.045, -0.035], [0, -0.07, 0.17], 0.045, 0.028, 0.026, 0.012, 0.01, 0.025)); // 下颌（张口）
  pair(g, (s) => E([0.03 * s, 0.03, 0.188], [0.024, 0.019, 0.026], 0.012));           // 鼻翼（卷）
  pair(g, (s) => E([0.032 * s, 0.035, 0.208], [0.008, 0.0075, 0.011], 0.004, { sub: true }));
  g.add(P((x, y, z) => smax(sd.ellipsoid(x, y + 0.022 + (z - 0.08) * 0.13, z - 0.125, 0.034, 0.014, 0.1), 0.035 - z, 0.01), [0, -0.03, 0.125], 0.11, 0.006, { sub: true }));
  for (let i = 0; i < 5; i++) pair(g, (s) => C([(0.03 - 0.0025 * i) * s, -0.004, 0.09 + i * 0.022], [(0.028 - 0.0025 * i) * s, -0.017, 0.095 + i * 0.022], 0.0032, 0.0009, 0.002));
  pair(g, (s) => C([0.023 * s, -0.006, 0.18], [0.022 * s, -0.04, 0.178], 0.005, 0.0011, 0.002));
  pair(g, (s) => ER([0.042 * s, 0.064, 0.055], rotZ(0.4 * s), [0.036, 0.016, 0.034], 0.012));   // 粗眉
  pair(g, (s) => T(bezier([0.03 * s, 0.072, 0.075], [0.06 * s, 0.098, 0.035], [0.08 * s, 0.098, -0.015], null, 8), 0.009, 0.0025, 0.01)); // 眉梢上卷
  eyeParts(g, [0.048, 0.042, 0.065], 0.016, [0.6, 0.12, 0.79], { w: 0.85, h: 0.5, tilt: 0.2, lid: 0.25 });
  pair(g, (s) => T(bezier([0.035 * s, 0.085, -0.055], [0.05 * s, 0.155, -0.085], [0.07 * s, 0.195, -0.135], [0.085 * s, 0.235, -0.185], 12), 0.013, 0.005, 0.01, [70, 0.0009]));
  pair(g, (s) => T(bezier([0.052 * s, 0.16, -0.095], [0.07 * s, 0.2, -0.07], [0.085 * s, 0.23, -0.07], null, 8), 0.0075, 0.0032, 0.008));
  pair(g, (s) => {                                                                      // 龙须：粗根、圆梢，S 形下垂、梢端回卷
    const a = bezier([0.036 * s, 0.026, 0.19], [0.085 * s, 0.03, 0.205], [0.13 * s, -0.01, 0.17], [0.14 * s, -0.06, 0.13], 12);
    const b = bezier([0.14 * s, -0.06, 0.13], [0.15 * s, -0.1, 0.095], [0.115 * s, -0.125, 0.1], [0.112 * s, -0.105, 0.118], 10);
    return T(a.concat(b.slice(1)), 0.0085, 0.0042, 0.008, null, 1.4);
  });
  for (let i = 0; i < 7; i++) {                                                            // 脑后火焰鬃
    const a = (i - 3) * 0.28;
    g.add(T(bezier([Math.sin(a) * 0.055, 0.04 + Math.cos(a) * 0.04, -0.08], [Math.sin(a) * 0.095, 0.02 + Math.cos(a) * 0.06, -0.135], [Math.sin(a) * 0.115, -0.04 + Math.cos(a) * 0.04, -0.185], null, 8), 0.02, 0.003, 0.016));
  }
  pair(g, (s) => T(bezier([0.065 * s, -0.025, -0.03], [0.1 * s, -0.045, -0.06], [0.125 * s, -0.075, -0.1], null, 8), 0.016, 0.003, 0.016)); // 腮鬃
  g.add(T(bezier([0, -0.08, 0.04], [0, -0.115, 0.03], [0.005, -0.155, -0.01], null, 8), 0.016, 0.004, 0.016)); // 颌下须
  const mane = (x, y, z) => z < -0.075 || y < -0.08 || (Math.abs(x) > 0.07 && y < 0 && z < 0.03);
  const tex = (x, y, z) => {
    if (mane(x, y, z)) return 0;
    if (y > 0.085 && Math.abs(x) > 0.025 && z < -0.03) return 0;
    return rowScales(x, y, z, norm([x * 0.3, 0.05, -1]), 0.01, 0.0009);
  };
  const flow = (x, y, z) => mane(x, y, z) ? F([x * 0.5, -0.4, -1], 2) : F([0, 0, 1], 0);
  return { g, tex, flow, R: 0.3, neck: [0, -0.05, -0.09], spout: [0, -0.03, 0.19], spoutDir: [0, -0.2, 1], pitch: 0.0, neckScales: true, neckR: 0.065 };
}

function headSnake() {
  const g = new Group([], 0.018);
  g.add(BX([0, 0.004, -0.07], [0, -0.004, 0.15], 0.058, 0.04, 0.028, 0.02, 0.022, 0.04)); // 扁平三角头（含下颌）
  g.add(E([0, -0.006, -0.03], [0.062, 0.042, 0.07], 0.04));                          // 颞部
  pair(g, (s) => ER([0.034 * s, 0.03, 0.06], rotZ(0.25 * s), [0.022, 0.007, 0.03], 0.008)); // 眶上鳞
  eyeParts(g, [0.038, 0.022, 0.06], 0.011, [0.9, 0.15, 0.4], { w: 0.95, h: 0.85, lid: 0.12, depth: 0.35 });
  pair(g, (s) => E([0.011 * s, 0.006, 0.148], [0.0033, 0.0033, 0.005], 0.002, { sub: true }));
  g.add(P((x, y, z) => sd.ellipsoid(x, y + 0.016, z - 0.065, 0.062 - Math.max(0, z - 0.065) * 0.3, 0.002, 0.09), [0, -0.016, 0.065], 0.1, 0.003, { sub: true }));
  g.add(T([[0, -0.017, 0.135], [0, -0.021, 0.168], [0, -0.019, 0.192]], 0.0033, 0.0024, 0.003));     // 信子
  pair(g, (s) => T([[0, -0.019, 0.189], [0.007 * s, -0.017, 0.208]], 0.0024, 0.0013, 0.002));
  const tex = (x, y, z) => {
    if (y > 0.015 && z > -0.045) return rowScales(x, y, z, [0, 0, -1], 0.018, 0.0013);   // 头顶大鳞板
    return rowScales(x, y, z, norm([0, -0.2, -1]), 0.0085, 0.001);
  };
  const flow = () => F([0, 0, 1], 0);
  return { g, tex, flow, R: 0.2, neck: [0, -0.03, -0.075], spout: [0, -0.016, 0.152], spoutDir: [0, -0.3, 1], pitch: -0.05, neckR: 0.05, neckScales: true };
}

function headHorse() {
  const g = new Group([], 0.018);
  g.add(E([0, 0.035, -0.075], [0.056, 0.055, 0.065], 0.03));                         // 颅
  g.add(BX([0, 0.0, -0.06], [0, -0.03, 0.205], 0.05, 0.068, 0.034, 0.042, 0.024, 0.035)); // 面（后高前低的楔形）
  g.add(BX([0, 0.05, -0.05], [0, 0.012, 0.19], 0.046, 0.02, 0.031, 0.018, 0.015, 0.03)); // 额—鼻梁（直、平）
  pair(g, (s) => ER([0.034 * s, -0.04, -0.045], rotX(-0.25), [0.024, 0.058, 0.064], 0.03)); // 颊（下颌角圆）
  g.add(E([0, -0.034, 0.212], [0.036, 0.042, 0.04], 0.03));                          // 口鼻
  pair(g, (s) => ER([0.028 * s, -0.022, 0.244], mmul(rotY(0.5 * s), rotZ(-0.4 * s)), [0.0105, 0.016, 0.011], 0.004, { sub: true })); // 鼻孔
  pair(g, (s) => ER([0.031 * s, -0.018, 0.236], mmul(rotY(0.5 * s), rotZ(-0.4 * s)), [0.013, 0.021, 0.011], 0.008)); // 鼻翼
  g.add(E([0, -0.064, 0.228], [0.031, 0.016, 0.026], 0.014));                        // 上唇
  g.add(E([0, -0.083, 0.205], [0.022, 0.014, 0.026], 0.014));                        // 下唇 / 颏
  g.add(P((x, y, z) => smax(sd.ellipsoid(x, y + 0.075, z - 0.21, 0.036, 0.004, 0.04), 0.17 - z, 0.01), [0, -0.075, 0.21], 0.05, 0.003, { sub: true }));
  pair(g, (s) => C([0.048 * s, 0.008, 0.0], [0.038 * s, -0.022, 0.09], 0.008, 0.005, 0.014)); // 颧嵴
  pair(g, (s) => ER([0.044 * s, 0.058, -0.02], rotZ(0.4 * s), [0.026, 0.012, 0.026], 0.012)); // 眶上
  eyeParts(g, [0.05, 0.036, -0.015], 0.015, [0.88, 0.12, 0.45], { w: 0.9, h: 0.5, tilt: 0.1, lid: 0.22 });
  pair(g, (s) => T(bezier([0.052 * s, -0.01, -0.07], [0.054 * s, -0.035, -0.01], [0.042 * s, -0.035, 0.06], [0.034 * s, -0.04, 0.12], 12), 0.0024, 0.0018, 0.004)); // 面部血管
  pair(g, (s) => earPart([0.03 * s, 0.08, -0.095], [0.045 * s, 0.165, -0.085], [0.6 * s, 0.05, 1], 0.023, 0.0045, 0.85, 0.012, 0.22, 0.006));
  g.add(T(bezier([0, 0.088, -0.085], [0, 0.098, -0.035], [0.01, 0.07, 0.015], null, 8), 0.02, 0.005, 0.016)); // 额发
  const inMane = (x, y, z) => (z < -0.12) || (y > 0.06 && z > -0.1 && Math.abs(x) < 0.022);
  const tex = () => 0;
  const flow = (x, y, z) => {
    if (inMane(x, y, z)) return F([0.4 * Math.sign(x || 1), -1, z > -0.09 ? 0.6 : -0.15], 2);
    if (y > 0.07 && Math.abs(x) > 0.022) return F([0, 1, 0], 1);
    return F(radial(x, y, z, [0, -0.05, 0.26], 0.15), 1);
  };
  return { g, tex, flow, R: 0.3, neck: [0, -0.055, -0.12], spout: [0, -0.075, 0.232], spoutDir: [0, -0.4, 1], pitch: 0.4, neckR: 0.068, mane: true };
}

function headGoat() {
  const g = new Group([], 0.018);
  g.add(E([0, 0.03, -0.035], [0.058, 0.06, 0.07], 0.03));
  g.add(BX([0, 0.012, -0.02], [0, -0.02, 0.17], 0.05, 0.062, 0.027, 0.034, 0.022, 0.03)); // 面（含下颌）
  g.add(BX([0, 0.05, -0.01], [0, 0.008, 0.16], 0.042, 0.02, 0.026, 0.016, 0.014, 0.025)); // 鼻梁（略隆）
  g.add(E([0, -0.026, 0.168], [0.03, 0.03, 0.032], 0.02));                           // 口鼻
  pair(g, (s) => ER([0.018 * s, -0.016, 0.194], rotY(0.5 * s), [0.0065, 0.009, 0.009], 0.004, { sub: true }));
  g.add(P((x, y, z) => smax(sd.ellipsoid(x, y + 0.046, z - 0.165, 0.024, 0.0033, 0.03), 0.13 - z, 0.006), [0, -0.046, 0.165], 0.04, 0.003, { sub: true }));
  pair(g, (s) => {                                                                     // 盘角
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const t = i / 28, a = -0.3 + t * 4.4, r = 0.072 - t * 0.038;
      pts.push([(0.038 + t * 0.075) * s, 0.025 + Math.cos(a) * r, -0.07 - Math.sin(a) * r * 1.1]);
    }
    pts.unshift([0.03 * s, 0.075, -0.005]);
    return T(pts, 0.026, 0.007, 0.012, [60, 0.003]);
  });
  pair(g, (s) => earPart([0.055 * s, 0.02, -0.045], [0.112 * s, -0.008, -0.02], [0.3 * s, -0.5, 1], 0.02, 0.0045, 0.8, 0.012, 0.35, 0.003));
  pair(g, (s) => ER([0.04 * s, 0.048, 0.03], rotZ(0.35 * s), [0.022, 0.01, 0.022], 0.01));
  eyeParts(g, [0.045, 0.032, 0.03], 0.0125, [0.9, 0.1, 0.42], { w: 0.9, h: 0.42, tilt: -0.15, lid: 0.2 });
  for (let i = -1; i <= 1; i++) g.add(T(bezier([i * 0.008, -0.05, 0.13], [i * 0.012, -0.095, 0.125], [i * 0.006, -0.15, 0.1], null, 8), 0.011, 0.003, 0.012)); // 山羊须
  const beard = (x, y, z) => y < -0.055 && z > 0.07;
  const tex = (x, y, z) => beard(x, y, z) ? locks(x, y, z, [0, -1, -0.3], 0.007, 0.0012) : 0;
  const flow = (x, y, z) => {
    if (beard(x, y, z)) return F([0, -1, -0.3], 2);
    if (Math.abs(x) > 0.04 && y > -0.06 && z < -0.005) return F([0, 1, 0], 0);
    return F(radial(x, y, z, [0, -0.04, 0.2]), 1);
  };
  return { g, tex, flow, R: 0.27, neck: [0, -0.05, -0.085], spout: [0, -0.046, 0.185], spoutDir: [0, -0.3, 1], pitch: 0.3 };
}

function headMonkey() {
  const g = new Group([], 0.015);
  g.add(E([0, 0.04, -0.022], [0.068, 0.072, 0.075], 0.03));                          // 颅
  pair(g, (s) => T(bezier([0.004 * s, 0.041, 0.067], [0.02 * s, 0.054, 0.068], [0.042 * s, 0.053, 0.058], [0.058 * s, 0.037, 0.04], 12), 0.0105, 0.0065, 0.012, null, 1.3)); // 眉嵴（拱形）
  g.add(E([0, 0.038, 0.066], [0.009, 0.008, 0.007], 0.008));                         // 眉间
  g.add(E([0, -0.022, 0.06], [0.042, 0.035, 0.04], 0.02));                            // 吻
  g.add(E([0, -0.054, 0.052], [0.033, 0.019, 0.033], 0.014));                         // 下巴
  pair(g, (s) => E([0.043 * s, 0.002, 0.032], [0.022, 0.026, 0.028], 0.018));        // 颧
  eyeParts(g, [0.023, 0.024, 0.05], 0.011, [0.15, 0.0, 1], { w: 0.8, h: 0.5, lid: 0.25, depth: 0.55 });
  g.add(E([0, 0.004, 0.09], [0.013, 0.0085, 0.008], 0.008));                         // 扁鼻
  pair(g, (s) => E([0.0065 * s, -0.002, 0.097], [0.0032, 0.0026, 0.0038], 0.002, { sub: true }));
  g.add(P((x, y, z) => smax(sd.ellipsoid(x, y + 0.032, z - 0.09, 0.026, 0.0032, 0.02), 0.07 - z, 0.004), [0, -0.032, 0.09], 0.03, 0.003, { sub: true }));
  for (let i = 0; i < 3; i++) g.add(C([-0.028, 0.03 + i * 0.005, 0.07 - i * 0.003], [0.028, 0.03 + i * 0.005, 0.07 - i * 0.003], 0.0014, 0.0014, 0.003)); // 额皱
  pair(g, (s) => earPart([0.068 * s, 0.025, -0.008], [0.085 * s, 0.045, -0.015], [1 * s, 0.1, 0.4], 0.024, 0.0045, 0.85, 0.01, 0.95, 0.003));
  for (let i = 0; i < 16; i++) {                                                         // 面周一圈毛绺
    const a = (i / 16) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    if (sa > 0.55) continue;
    g.add(T(bezier([ca * 0.055, 0.005 + sa * 0.058, 0.035], [ca * 0.068, 0.0 + sa * 0.07, 0.022], [ca * 0.078, -0.005 + sa * 0.08, 0.002], null, 6), 0.014, 0.004, 0.02));
  }
  const face = (x, y, z) => z > 0.032 && Math.hypot(x, (y + 0.005) * 0.9) < 0.05;
  const tex = () => 0;
  const flow = (x, y, z) => face(x, y, z) ? F([1, 0, 0], 4) : F([x, y, -0.4 * (0.1 - z)], 2);
  return { g, tex, flow, R: 0.2, neck: [0, -0.055, -0.05], spout: [0, -0.032, 0.095], spoutDir: [0, -0.3, 1], pitch: 0.0 };
}

function headRooster() {
  const g = new Group([], 0.015);
  g.add(E([0, 0.03, 0.0], [0.048, 0.054, 0.062], 0.022));
  g.add(C([0, 0.018, 0.045], [0, -0.004, 0.116], 0.02, 0.004, 0.01));                // 喙
  g.add(C([0, 0.01, 0.104], [0, -0.006, 0.122], 0.0065, 0.0017, 0.005));             // 喙尖下勾
  g.add(P((x, y, z) => sd.ellipsoid(x, y - 0.01 + (z - 0.06) * 0.15, z - 0.085, 0.026, 0.0017, 0.045), [0, 0.01, 0.085], 0.05, 0.002, { sub: true }));
  pair(g, (s) => E([0.0055 * s, 0.02, 0.076], [0.0023, 0.0019, 0.0038], 0.001, { sub: true }));
  g.add(P((x, y, z) => {                                                                // 鸡冠
    const u = clamp((0.085 - z) / 0.16, 0, 1);
    // v9：冠低一些、齿圆润（单冠五齿，前低后高再回落），冠基厚、齿尖薄
    // 冠身两端收低（前端贴着额、后端搭在颅后），齿尖明显、齿间圆凹；冠侧略鼓，不是平板
    const env = Math.pow(Math.sin(clamp(u * 1.08 - 0.02, 0, 1) * Math.PI), 0.55);
    const top = 0.068 + 0.04 * env + 0.02 * env * Math.pow(Math.abs(Math.sin(u * Math.PI * 5 + 0.3)), 0.7);
    const prof = smax(smax(y - top, 0.05 - 0.014 * sstep(0.02, 0.07, z) - y, 0.004), smax(z - 0.074, -0.074 - z, 0.016), 0.006);   // 前端压到额上、圆收
    // v10：冠侧是肉质的凸面（横截面像透镜：冠根略收、中段最鼓、向齿尖收薄），侧面带几道
    // 沿齿方向的浅肉褶与小疙瘩，不再是一块等厚的平板
    const hn = clamp((y - 0.05) / Math.max(0.01, top - 0.05), 0, 1);
    // v11：v10 的透镜凸面太鼓（像充气），改回"厚冠根、薄冠片"的肉质刀形：中段只略鼓
    const lens = (0.9 + 0.2 * Math.sin(Math.min(1, hn * 1.6) * Math.PI * 0.5 + 0.35)) * (1 - 0.58 * Math.pow(hn, 1.5));
    // v11：竖向肉褶——每个冠齿上 3 道自冠根放射到齿尖的浅沟（齿中线是一道脊），沟深约冠片半厚的 30%，
    // 间距约 11 mm（名义 ×1.3），LOD1 的网格（5 mm）也能留住；齿尖与冠根处渐浅
    const U = u * Math.PI * 5 + 0.3 - Math.PI / 2;
    const ph = U * 6 + 0.5 * Math.sin(hn * 2.2 + u * 7);
    const groove = (1 - crisp(ph)) * sstep(0.08, 0.3, hn) * (1 - sstep(0.75, 0.97, hn));
    const wr = (1 + 0.1 * Math.sin(u * 9 + 1.3)) * (1 - 0.3 * groove);
    const th = 0.0086 * lens * wr;
    return smax(prof, Math.abs(x) - th, 0.003);
  }, [0, 0.1, 0.005], 0.1, 0.006));
  // v9：肉垂是两片扁的肉叶（侧扁、下缘圆），不是两根圆柱
  pair(g, (s) => ER([0.0085 * s, -0.026, 0.07], mmul(rotZ(0.12 * s), rotX(0.15)), [0.0062, 0.024, 0.015], 0.01));
  pair(g, (s) => E([0.04 * s, 0.002, 0.02], [0.009, 0.016, 0.012], 0.006));         // 耳叶
  eyeParts(g, [0.034, 0.038, 0.04], 0.0105, [0.92, 0.1, 0.38], { w: 0.95, h: 0.8, lid: 0.14, depth: 0.35 });
  // 蓑羽（颈羽）：自脑后、两颊向下披到领口的一片羽披——几何是平滑的钟形披肩（喉前留空，露出肉垂），
  // 柳叶形的长羽片由 tex 浮雕出来：一列列尖梢长羽错列相压，梢端压在下一排上，每片中间一道羽轴。
  // v9：羽披贴着颅后与颈收窄（上端比颅小，不再把头包成"兜帽"），向下渐宽到领口、下缘羽梢略外翻
  const capeC = (y) => { const t = clamp((0.005 - y) / 0.155, 0, 1); return [-0.012 - 0.018 * t, 0.036 + 0.02 * Math.pow(t, 0.8) + 0.006 * sstep(0.75, 1.0, t)]; };
  g.add(P((x, y, z) => {
    const [cz, rr] = capeC(y);
    const rh = Math.hypot(x, (z - cz) * 1.05);
    let d = rh - rr;
    const back = clamp(-(z - cz) / Math.max(rh, 1e-4), 0, 1);
    d = smax(d, y - (-0.03 + 0.042 * back), 0.02);                     // 上缘：脑后高、两侧低（颈羽从颅后与颊下披出，不包住头）
    d = smax(d, -0.15 - y, 0.01);
    d = smax(d, (z - cz) - 0.25 * rh - 0.004, 0.008);                  // 喉前开口（露出肉垂与喉）
    return d;
  }, [0, -0.06, -0.02], 0.13, 0.016));
  const capeTex = (x, y, z) => {
    const [cz, rr] = capeC(y);
    const a = Math.atan2(x, -(z - cz));                                // 0 = 正后方
    const v = (0.03 - y) / 0.034;
    const row = Math.floor(v), fc = v - row;
    const u = a * rr / 0.0125 + (row & 1) * 0.5 + hash1(row * 3.7) * 0.4;
    const col = Math.floor(u), fa = u - col - 0.5;
    const len = 0.85 + 0.3 * hash1(col * 7.1 + row * 13.3);
    const f2 = clamp(fc / len, 0, 1);
    const wd = 0.5 * (1 - Math.pow(f2, 2.4)) * (0.85 + 0.3 * hash1(col * 3.3 + row));
    const inside = (1 - sstep(wd - 0.1, wd, Math.abs(fa))) * (fc < len ? 1 : 0);
    const rach = (1 - sstep(0.0, 0.07, Math.abs(fa))) * inside;
    const fade = sstep(-0.02, 0.01, 0.03 - y);
    return 0.0017 * fade * (inside * (0.25 + 0.75 * f2) + rach * 0.3 - 0.45);   // v9：浮雕减浅，与长鬃錾刻叠加时不再显乱
  };
  const comb = (x, y) => Math.abs(x) < 0.0135 && y > 0.05;   // 冠身一律光面（冠根不带羽纹；v10 冠侧变鼓，范围放宽）
  const bare = (x, y, z) => (z > 0.04 && y < 0.03 && y > -0.02) || (y < -0.012 && z > 0.035 && Math.abs(x) < 0.025);
  const neckF = (x, y, z) => y < 0.02 && !bare(x, y, z) && !(z > 0.03 && Math.abs(x) < 0.03);
  // 头顶、脑后的小覆羽仍用覆瓦羽纹（浅）；颈羽为柳叶形长羽浮雕
  const tex = (x, y, z) => (comb(x, y) || bare(x, y, z)) ? 0 : neckF(x, y, z) ? capeTex(x, y, z) : feathers(x, y, z, norm([x * 0.6, -1, -0.5]), 95, 0.0008);
  const flow = (x, y, z) => comb(x, y) ? F([0, 1, 0], 0) : bare(x, y, z) ? F([1, 0, 0], 4) : neckF(x, y, z) ? F([x * 0.3, -1, -0.35], 2) : F([x * 0.6, -1, -0.5], 3);
  return { g, tex, flow, R: 0.2, neck: [0, -0.065, -0.035], spout: [0, 0.004, 0.11], spoutDir: [0, -0.3, 1], pitch: 0.0, neckR: 0.052, neckK: 0.008 };
}

function headDog(o = {}) {
  const g = new Group([], 0.016);
  g.add(E([0, 0.03, -0.03], [0.064, 0.062, 0.076], 0.03));                            // 颅
  g.add(BX([0, 0.005, 0.0], [0, -0.022, 0.16], 0.048, 0.055, 0.026, 0.03, 0.02, 0.03)); // 吻（含下颌）
  g.add(BX([0, 0.045, 0.02], [0, 0.006, 0.158], 0.034, 0.018, 0.022, 0.014, 0.012, 0.025)); // 鼻梁（额段明显）
  g.add(E([0, 0.004, 0.165], [0.019, 0.015, 0.013], 0.008));                          // 鼻头
  pair(g, (s) => ER([0.0085 * s, 0.0, 0.176], rotY(0.4 * s), [0.0042, 0.0033, 0.0045], 0.002, { sub: true }));
  pair(g, (s) => E([0.024 * s, -0.035, 0.115], [0.018, 0.022, 0.036], 0.012));       // 垂唇
  g.add(P((x, y, z) => smax(sd.ellipsoid(x, y + 0.045, z - 0.125, 0.033, 0.0033, 0.045), 0.08 - z, 0.006), [0, -0.045, 0.125], 0.05, 0.003, { sub: true }));
  pair(g, (s) => ER([0.038 * s, 0.05, 0.06], rotZ(0.3 * s), [0.026, 0.011, 0.022], 0.012));
  eyeParts(g, [0.036, 0.035, 0.065], 0.0125, [0.45, 0.08, 0.89], { w: 0.85, h: 0.45, tilt: 0.1, lid: 0.22 });
  // 垂耳：耳根在颅侧上方，耳片厚而软，垂在颊侧（耳窝朝内）
  if (!o.near) {
    pair(g, (s) => earPart([0.05 * s, 0.07, -0.04], [0.078 * s, -0.025, -0.01], [-0.9 * s, 0.1, 0.3], 0.03, 0.0055, 0.6, 0.014, 0.7, 0.0));
    const tex = () => 0;
    const flow = (x, y, z) => F(radial(x, y, z, [0, -0.01, 0.18]), 1);
    return { g, tex, flow, R: 0.22, neck: [0, -0.045, -0.085], spout: [0, -0.045, 0.16], spoutDir: [0, -0.3, 1], pitch: 0.1 };
  }
  // r7 近景（LOD0）：耳片薄而宽（厚宽比 0.18），贴着颊侧下垂，耳梢略外翻；耳背是顺耳轴下垂的长毛绺（浮雕）+ 长鬃錾刻
  pair(g, (s) => earPart([0.052 * s, 0.072, -0.045], [0.08 * s, -0.022, -0.006], [-0.95 * s, 0.12, 0.28], 0.031, 0.0036, 0.68, 0.012, 0.78, 0.007, 0.18));
  const isEar = (x, y, z) => Math.abs(x) > 0.05 && y < 0.08 && z < 0.03;
  const earDir = [0.25, -1, 0.3];
  const tex = (x, y, z) => isEar(x, y, z) ? locks(x * Math.sign(x), y, z, norm(earDir), 0.011, 0.0011, x > 0 ? 0.3 : 5.1) * sstep(0.05, 0.06, Math.abs(x)) : 0;
  const flow = (x, y, z) => isEar(x, y, z) ? F([0.25 * Math.sign(x), -1, 0.3], 2) : F(radial(x, y, z, [0, -0.01, 0.18]), 1);
  return { g, tex, flow, R: 0.22, neck: [0, -0.045, -0.085], spout: [0, -0.045, 0.16], spoutDir: [0, -0.3, 1], pitch: 0.1 };
}

function headPig() {
  const g = new Group([], 0.02);
  g.add(E([0, 0.022, -0.02], [0.078, 0.072, 0.082], 0.035));                         // 颅
  pair(g, (s) => E([0.045 * s, -0.035, 0.02], [0.045, 0.045, 0.06], 0.035));        // 腮（肥）
  g.add(BX([0, 0.0, 0.03], [0, -0.018, 0.165], 0.05, 0.045, 0.04, 0.038, 0.03, 0.03)); // 吻（粗短）
  g.add(P((x, y, z) => sd.cylinder(x, z - 0.168, y + 0.018, 0.038, 0.012) - 0.005, [0, -0.018, 0.168], 0.05, 0.008)); // 鼻盘
  pair(g, (s) => ER([0.015 * s, -0.02, 0.183], rotX(0), [0.007, 0.0105, 0.012], 0.003, { sub: true }));
  g.add(P((x, y, z) => smax(sd.ellipsoid(x, y + 0.062, z - 0.11, 0.044, 0.0045, 0.05), 0.06 - z, 0.008), [0, -0.062, 0.11], 0.05, 0.004, { sub: true }));
  for (let i = 0; i < 3; i++) g.add(P((x, y, z) => { const r = Math.hypot(x, (y + 0.012) * 1.1); return Math.hypot(r - 0.047 - i * 0.0015, z - 0.1 + i * 0.016) - 0.0032; }, [0, -0.01, 0.1 - i * 0.016], 0.06, 0.004)); // 吻皱
  pair(g, (s) => ER([0.038 * s, 0.045, 0.065], rotZ(0.3 * s), [0.024, 0.011, 0.02], 0.012));
  eyeParts(g, [0.04, 0.03, 0.068], 0.0095, [0.5, 0.05, 0.86], { w: 0.85, h: 0.35, tilt: 0.1, lid: 0.3 });
  // 大耳：耳根在头顶两侧，宽厚的耳片向前下垂，遮住眼上方
  pair(g, (s) => earPart([0.05 * s, 0.08, -0.03], [0.1 * s, 0.045, 0.1], [0.45 * s, 1, 0.2], 0.046, 0.006, 0.55, 0.016, 0.5, 0.012));
  const tex = () => 0;
  const flow = (x, y, z) => {
    if (z > 0.15) return F([1, 0, 0], 0);
    if (z > 0.07 && Math.hypot(x, y + 0.012) < 0.05) return F([1, 0, 0], 4);
    return F(radial(x, y, z, [0, -0.02, 0.18]), 1);
  };
  return { g, tex, flow, R: 0.24, neck: [0, -0.06, -0.085], spout: [0, -0.062, 0.15], spoutDir: [0, -0.3, 1], pitch: 0.15, neckR: 0.08 };
}

const HEADS = { rat: headRat, ox: headOx, tiger: headTiger, rabbit: headRabbit, dragon: headDragon, snake: headSnake, horse: headHorse, goat: headGoat, monkey: headMonkey, rooster: headRooster, dog: headDog, pig: headPig };

/** 兽首 SDF（头部局部坐标） */
export function zodiacHeadLocal(kind, o = {}) {
  const h = HEADS[kind](o);
  const band = 0.01;
  h.sdf = (x, y, z) => {
    let d = h.g.eval(x, y, z);
    const ad = Math.abs(d);
    if (ad < band) d += h.tex(x, y, z) * (1 - sstep(band * 0.5, band, ad));
    return d;
  };
  return h;
}

// ------------------------------------------------------------------ 人身：交领宽袖袍，盘腿 / 支一膝坐于台座，手持器物
// 名义坐标：台面 y = 0，面朝 +Z；+X 为像的左侧（s = +1），-X 为右侧。
export const ZODIAC_TOP = 1.06;          // 名义像高（头顶，不计长耳 / 角）
const HEAD_POS = [0, 0.8, 0.075];       // 兽首颅中心
const NECK_BASE = [0, 0.625, -0.03];
const HEAD_SCALE = 1.3;                  // 兽首相对真兽略放大（铜像兽首比例偏大）

// 坐姿表（按序号）：legs 'cross' 盘腿 | 'knee' 支一膝（side：支起的一侧）；arms[0] 为右手(-X)、arms[1] 为左手(+X)
//   臂：{ e 肘, w 腕, hand: 'fist'|'flat'|'none', hd 指向, pn 掌心朝向 }；prop：持物
const A = (e, w, hand, hd, pn) => ({ e, w, hand, hd, pn });
/**
 * 搭膝的臂（支一膝的一侧，s = 膝所在侧）：前臂自膝外侧横搭到膝顶内前方，袖口朝内斜前（不再正对观者），
 * 手越过膝头自然下垂（flat），或握卷轴横在膝上（fist）；垂袖挂在膝外侧。
 */
const KNEE = (s, hand = 'flat') => ({
  e: [0.31 * s, 0.43, 0.1], w: [0.12 * s, 0.47, 0.235], hand, drape: true,
  hd: hand === 'flat' ? [-0.2 * s, -0.85, 0.5] : [-0.6 * s, -0.25, 0.75], pn: hand === 'flat' ? [0.05 * s, 0.25, -1] : [0.2 * s, -0.9, -0.3],
});
const POSES = [
  // 0 鼠：盘腿，右手持笔于胸前，左手抚膝
  { legs: 'cross', lean: 0.06, yaw: 0.15, arms: [A([-0.25, 0.36, 0.0], [-0.1, 0.43, 0.19], 'fist', [0.3, 0.6, 0.6], [0.8, 0, 0.3]), A([0.25, 0.34, 0.0], [0.2, 0.17, 0.17], 'flat', [0.2, -0.5, 0.8], [0, -1, 0])], prop: 'brush' },
  // 1 牛：支左膝，左臂搭膝，右手执鞭横于身前
  { legs: 'knee', side: 1, lean: 0.04, yaw: -0.1, arms: [A([-0.26, 0.33, 0.04], [-0.12, 0.29, 0.22], 'fist', [0.6, 0.2, 0.7], [0.2, 0, -1]), KNEE(1)], prop: 'whip' },
  // 2 虎：盘腿，袖手
  { legs: 'cross', lean: 0.03, yaw: 0.0, arms: [A([-0.25, 0.34, 0.02], [-0.05, 0.35, 0.22], 'none'), A([0.25, 0.34, 0.02], [0.05, 0.35, 0.22], 'none')], prop: 'sleeves' },
  // 3 兔：盘腿，双手执折扇于胸前
  { legs: 'cross', lean: 0.05, yaw: 0.2, arms: [A([-0.24, 0.35, 0.03], [-0.07, 0.39, 0.21], 'fist', [0.5, 0.4, 0.5], [1, 0, 0]), A([0.24, 0.35, 0.03], [0.06, 0.37, 0.22], 'fist', [-0.5, 0.4, 0.5], [-1, 0, 0])], prop: 'fan' },
  // 4 龙：支右膝，右臂搭膝，左手托宝珠于腿上
  { legs: 'knee', side: -1, lean: 0.0, yaw: 0.1, arms: [KNEE(-1), A([0.25, 0.33, 0.02], [0.17, 0.22, 0.2], 'flat', [-0.3, -0.1, 0.9], [0, 1, 0.1])], prop: 'pearl' },
  // 5 蛇：盘腿，袖手，略前倾
  { legs: 'cross', lean: 0.1, yaw: -0.15, arms: [A([-0.24, 0.33, 0.03], [-0.05, 0.33, 0.23], 'none'), A([0.24, 0.33, 0.03], [0.05, 0.33, 0.23], 'none')], prop: 'sleeves' },
  // 6 马：支左膝，左臂搭膝，右手按剑于膝前
  { legs: 'knee', side: 1, lean: 0.02, yaw: 0.25, arms: [A([-0.26, 0.32, 0.03], [-0.14, 0.24, 0.2], 'fist', [0.2, 0.2, 1], [0.3, 0, -1]), KNEE(1)], prop: 'sword' },
  // 7 羊：支右膝，右手持卷轴搭在膝上，左手抚膝
  { legs: 'knee', side: -1, lean: 0.04, yaw: -0.2, arms: [KNEE(-1, 'fist'), A([0.25, 0.34, 0.0], [0.2, 0.17, 0.17], 'flat', [0.2, -0.5, 0.8], [0, -1, 0])], prop: 'scroll' },
  // 8 猴：盘腿，右手持长杖斜倚肩头，左手执环
  { legs: 'cross', lean: 0.02, yaw: 0.1, arms: [A([-0.26, 0.35, 0.02], [-0.13, 0.36, 0.2], 'fist', [0.6, 0.0, 0.4], [0, 0, -1]), A([0.25, 0.33, 0.02], [0.17, 0.3, 0.2], 'fist', [-0.4, 0.3, 0.6], [-0.6, 0, -0.2])], prop: 'staff' },
  // 9 鸡：盘腿，双手抚膝
  { legs: 'cross', lean: 0.0, yaw: -0.1, arms: [A([-0.25, 0.34, 0.0], [-0.2, 0.17, 0.17], 'flat', [-0.2, -0.5, 0.8], [0, -1, 0]), A([0.25, 0.34, 0.0], [0.2, 0.17, 0.17], 'flat', [0.2, -0.5, 0.8], [0, -1, 0])], prop: null },
  // 10 狗：支左膝，左臂搭膝，右手托书于腿上
  { legs: 'knee', side: 1, lean: 0.06, yaw: -0.25, arms: [A([-0.25, 0.32, 0.03], [-0.12, 0.22, 0.2], 'flat', [0.5, -0.1, 0.8], [0, -1, 0]), KNEE(1)], prop: 'book' },
  // 11 猪：盘腿，袖手，大腹
  { legs: 'cross', lean: -0.04, yaw: 0.12, belly: 1.15, arms: [A([-0.26, 0.34, 0.03], [-0.05, 0.36, 0.25], 'none'), A([0.26, 0.34, 0.03], [0.05, 0.36, 0.25], 'none')], prop: 'sleeves' },
];

/** 局部标架：a 为主轴，返回 local→world 旋转（列 = a, up', b） */
function frameOf(a, upHint = [0, 1, 0]) {
  a = norm(a);
  let u = sub(upHint, scale(a, dot(upHint, a)));
  if (len(u) < 1e-4) u = sub([1, 0, 0], scale(a, a[0]));
  u = norm(u);
  const b = cross(a, u);
  return [a[0], u[0], b[0], a[1], u[1], b[1], a[2], u[2], b[2]];
}
/** 衣褶脊：圆润的脊、宽而缓的谷（v 为相位）。v5 的锐脊细于网格分辨率，近看像一道道焊缝 */
const crisp = (v) => Math.pow(0.5 + 0.5 * Math.cos(v), 1.6);

/**
 * v9：膝上袍裾的 SDF（名义坐标）。knees：cross = [左膝, 右膝]；knee = [支起的膝, 平放的膝]。
 * 返回 (x,y,z) → 距离（顶面高度场 + 前缘布帘 + 俯视椭圆侧缘，三者圆角相交）。
 */
function lapCloth(pose, knees, seed) {
  const cross = pose.legs === 'cross';
  const KR = cross ? null : knees[0];                         // 支起的膝
  const flat = cross ? knees : [knees[1], [-knees[1][0], knees[1][1], knees[1][2]]];
  const xk0 = Math.abs(flat[0][0]);
  // 张力褶的放射中心：两膝（支膝像只取平放的膝，外加一个虚拟的对称点让布面对称下垂）
  const fanK = cross ? knees : [knees[1]];
  const top = (x, z) => {
    const ax = Math.abs(x);
    const t = clamp((z + 0.06) / 0.34, 0, 1);
    const xk = lerp(0.17, xk0, t);
    const edge = lerp(0.196, 0.135, t);                          // 大腿 / 膝顶一线（略低于腿形：腿在布下顶出圆棱）
    const ctr = lerp(0.186, 0.085, Math.pow(t, 1.1));              // 两膝之间的布：自腹前下垂到交叠的足踝上
    const q = ax / xk;
    let h = q < 1 ? ctr + (edge - ctr) * q * q : edge - 1.4 * (ax - xk) * (ax - xk) / 0.06;
    // 张力褶：自膝头向两膝间最低处放射的扇形褶（圆脊），离膝 4~30 cm 之间最明显
    for (const K of fanK) {
      const sx = Math.sign(K[0]) || 1;
      const dx = (K[0] - x) * sx, dz = z - K[2];
      const dist = Math.hypot(dx, dz);
      if (dx < -0.02 || dist > 0.34) continue;
      const phi = Math.atan2(dz, Math.max(dx, 1e-4));
      const w = sstep(0.03, 0.09, dist) * (1 - sstep(0.22, 0.34, dist)) * sstep(-0.02, 0.04, dx);
      h += 0.011 * w * (crisp(phi * 6.5 + seed + 0.8 * vnoise3(x * 6, seed, z * 6)) - 0.35);
    }
    // 支膝：膝头撑起的"帐篷"——自膝顶向四周下垂的圆锥面，绕膝放射一组垂褶
    if (KR) {
      const dx = x - KR[0], dz = z - KR[2];
      const dist = Math.hypot(dx, dz);
      const a = Math.atan2(dx, dz);
      const ridge = crisp(a * 7 + seed * 1.3 + 0.9 * vnoise3(dx * 8, seed, dz * 8)) * sstep(0.04, 0.12, dist);
      const tent = KR[1] + 0.05 - 1.45 * dist + 0.016 * ridge;
      h = smax(h, tent, 0.04);
    }
    return h;
  };
  return (x, y, z) => {
    const h = top(x, z);
    // 前缘布帘：自膝上垂到座面，竖向管状褶越往下越深（布在下摆处张开）
    const hang = clamp(1 - y / Math.max(h, 0.05), 0, 1);
    // v11：管状褶的相位只随 x 变（原来带 y 方向的噪声，褶在竖直方向上扭来扭去，前缘读成一团团面疙瘩）；
    // 每道褶深浅不一（按褶序号的平滑噪声），自上缘向下摆逐渐加深、张开
    const pa = x * 40 + seed * 2.3 + 1.1 * vnoise3(x * 4, 0.5, seed);
    const pipe = (crisp(pa) - 0.4) * (0.65 + 0.35 * vnoise3(pa * 0.16, 1.7, seed));
    const zf = 0.29 - 0.34 * x * x + 0.016 * pipe * (0.15 + 0.85 * hang) + 0.012 * hang * hang;
    const side = (Math.hypot(x / 0.39, (z - 0.07) / 0.27) - 1) * 0.3;
    let d = smax((y - h) * 0.85, (z - zf) * 0.9, 0.035);
    d = smax(d, side, 0.05);
    return smax(d, -0.2 - z, 0.02);
  };
}

function robeBody(index) {
  const pose = POSES[index % 12];
  const seed = index * 3.7 + 1.3;
  const lean = pose.lean || 0, bel = pose.belly || 1;
  // 上身前倾：绕臀部横轴转
  const piv = [0, 0.12, -0.06];
  const tf = (p) => { const q = mv(rotX(lean), p[0] - piv[0], p[1] - piv[1], p[2] - piv[2]); return add(q, piv); };
  // ---- 躯干
  const torso = new Group([], 0.05);
  torso.add(E([0, 0.13, -0.07], [0.19, 0.12, 0.16], 0.06));                                  // 臀
  torso.add(E(tf([0, 0.28, -0.04 + (bel - 1) * 0.08]), [0.165 * bel, 0.13 * bel, 0.125 * bel], 0.06)); // 腹
  torso.add(E(tf([0, 0.45, -0.045]), [0.16, 0.13, 0.108], 0.06));                          // 胸
  torso.add(C(tf([-0.13, 0.56, -0.06]), tf([0.13, 0.56, -0.06]), 0.058, 0.058, 0.06));      // 肩
  torso.add(C(tf([0, 0.58, -0.045]), tf(NECK_BASE), 0.06, 0.055, 0.04));                    // 颈根
  const torsoD = (x, y, z) => torso.eval(x, y, z);
  // 腹前（束带处）表面位置
  const yb = tf([0, 0.3, 0])[1];
  let zf = 0.0;
  for (let i = 0; i < 40 && torsoD(0, yb, zf) < 0; i++) zf += 0.005;
  for (let i = 0; i < 12; i++) zf -= torsoD(0, yb, zf) * 0.9;

  const g = new Group([], 0.05);
  g.add(P(torsoD, torso.c, torso.r, 0.05));
  // ---- 腿（袍内）
  const knees = [];
  if (pose.legs === 'cross') {
    for (const s of [1, -1]) {
      const K = [0.33 * s, 0.1 + (s > 0 ? -0.01 : 0), 0.16];
      knees.push(K);
      g.add(C([0.09 * s, 0.12, -0.04], K, 0.1, 0.076, 0.06));
      const ank = s < 0 ? [0.1, 0.065, 0.29] : [-0.1, 0.06, 0.2];
      g.add(C(K, ank, 0.066, 0.046, 0.05));
    }
  } else {
    const s = pose.side;
    const K = [0.17 * s, 0.42, 0.2], K2 = [-0.33 * s, 0.1, 0.15];
    knees.push(K, K2);
    g.add(C([0.1 * s, 0.13, -0.03], K, 0.1, 0.075, 0.06));
    g.add(C(K, [0.16 * s, 0.08, 0.3], 0.07, 0.05, 0.05));
    g.add(ER([0.165 * s, 0.2, 0.262], mmul(rotY(0.12 * s), rotX(-0.08)), [0.118, 0.19, 0.042], 0.045));   // 膝前垂下的袍幅：薄而宽，贴着小腿
    g.add(C([-0.09 * s, 0.12, -0.04], K2, 0.1, 0.076, 0.06));
    g.add(C(K2, [0.05 * s, 0.06, 0.25], 0.066, 0.046, 0.05));
  }
  // v9：膝上铺开的袍裾——不再用两膝间的大椭球（读成一团"坐垫"），改成一块真正的布：
  //   顶面是从腰腹搭到两膝、在两膝之间下垂的悬链面（中间低、膝头高），膝头向下垂处放射出一组张力褶；
  //   前缘是从膝上垂到座面的一道布帘（竖向的管状悬垂褶，越往下越深，上缘圆）；侧缘按俯视椭圆收圆。
  //   支膝像：支起的膝头把布撑成"帐篷"（圆锥面 + 绕膝放射的垂褶），与平放一侧的布面平滑相接。
  g.add(P(lapCloth(pose, knees, seed), [0, 0.12, 0.08], 0.48, 0.022));
  // 袍摆铺在座面：外缘是起伏的扇贝形（布在座面上堆出的波折），上缘圆、贴座面处略外翻
  g.add(P((x, y, z) => {
    const zx = (z - 0.03) / 0.31, xx = x / 0.42;
    const q = Math.hypot(xx, zx), th = Math.atan2(xx, zx);
    // v11：波折减浅、去掉高频项（原来 0.038 + 0.018 的两层正弦在前缘下摆鼓出一个个圆包）
    const sc = 0.024 * Math.sin(th * 11 + 1.1 * Math.sin(th * 3 + seed)) + 0.006 * Math.sin(th * 23 + seed * 2.1);
    const dp = (q - 1 - sc * (0.5 + 0.5 * sstep(-0.2, 0.6, zx))) * 0.3;
    const top = 0.085 - 0.06 * q - 0.012 * sc;
    return smax(dp, y - top, 0.02);
  }, [0, 0.04, 0.03], 0.5, 0.06));
  // ---- 臂（宽袖）
  const arms = [];
  pose.arms.forEach((ar, k) => {
    const s = k === 0 ? -1 : 1;
    const S = tf([0.162 * s, 0.545, -0.06]);
    const e = ar.e, w = ar.w;
    const dir = norm(sub(w, e));
    const cuff = sub(w, scale(dir, 0.03));
    g.add(C(S, e, 0.056, 0.064, 0.04));                                                        // 上臂
    const cr = ar.drape ? 0.08 : 0.094;                                                        // 袖口半径（搭膝的袖口收小，口朝内斜前）
    // 垂袖：前臂下方垂坠的袖袋（扁）
    const fm = frameOf(dir);
    const flen = len(sub(cuff, e));
    // v11：前臂（袖筒）不再是正圆截面的圆锥台——宽袖的布受重力下垂：截面向下拉长成水滴形、上沿略压平，
    // 越近袖口越明显，口沿再带几道大的波折（3、5 瓣）。袖口挖空与镶边都沿这个截面走（见 cuffs），袖口不再是正圆
    const fU = [fm[1], fm[4], fm[7]], fB = [fm[2], fm[5], fm[8]];
    const wph = s * 1.7 + seed;
    const fa = (x, y, z, cap = true) => {                 // cap = false：只要截面（袖口挖空 / 镶边用，不带袖端封口）
      const vx = x - e[0], vy = y - e[1], vz = z - e[2];
      const u = vx * dir[0] + vy * dir[1] + vz * dir[2];
      const t = clamp(u / flen, 0, 1);
      const ly = vx * fU[0] + vy * fU[1] + vz * fU[2], lx = vx * fB[0] + vy * fB[1] + vz * fB[2];
      const R = lerp(0.072, cr + 0.004, t);
      const ly2 = ly < 0 ? ly / (1 + 0.32 * t) : ly / (1 - 0.08 * t);
      const th = Math.atan2(ly, lx);
      const wob = 1 + t * t * (0.05 * Math.sin(3 * th + wph) + 0.025 * Math.sin(5 * th + wph * 1.9));
      const dc = (Math.hypot(Math.min(u, 0), lx, ly2) - R * wob) * 0.8;     // 肘端为球面（同原圆锥台）
      return cap ? smax(dc, u - flen, 0.012) : dc;
    };
    g.add(P(fa, add(e, scale(dir, flen * 0.5)), flen * 0.5 + 0.16, 0.04));                     // 前臂（袖口渐宽、下垂）
    if (ar.drape) {
      // 搭膝：袖袋从肘下垂到膝外侧（不在膝前堆成团）
      const bc = add(e, [0.035 * s, -0.1, 0.02]);
      g.add(ER(bc, mmul(rotY(-0.4 * s), rotZ(0.15 * s)), [0.05, 0.11, 0.085], 0.05));
    } else {
      const bagC = add(add(e, scale(dir, flen * 0.55)), [0, -0.075, 0]);
      g.add(ER(bagC, fm, [flen * 0.5, 0.085, 0.05], 0.05));
    }
    arms.push({ s, S, e, w, dir, cuff, flen, cr, fa, drape: !!ar.drape, hand: ar.hand, hd: ar.hd ? norm(ar.hd) : dir, pn: ar.pn ? norm(ar.pn) : [0, -1, 0] });
  });
  // ---- 交领、束带、带结、带端（凸起的布边，硬接，不留缝）
  const trims = (x, y, z) => {
    const td = torsoD(x, y, z);
    if (td > 0.05) return 1e9;
    // v11：布边截面是圆角矩形（倒角半径 8–9 mm，大于网格）：原来用两两 smax 相交的扁带，倒角 6–7 mm
    // 与网格同量级，沿边一路是锯齿；另外衣褶不再落到布边上（见 sdfNoHands：布边附近衣褶淡出）
    const band = (dl, w, h, rr) => {                       // dl：离布边中线的距离；w 半宽；h 高出躯干；向内埋 0.03
      const tc = (h - 0.03) / 2, hh = (h + 0.03) / 2;
      const qx = dl - w + rr, qy = Math.abs(td - tc) - hh + rr;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
    };
    let d = 1e9;
    d = Math.min(d, band(Math.abs(y - yb), 0.024, 0.011, 0.009));                                // 束带
    if (z > -0.04) {
      // 外襟边：自颈左(+X)斜向右腋(-X)；内襟边：自颈右短斜下
      const p = tf([0.07, 0.6, 0]), q = tf([-0.13, 0.37, 0]);
      const lx = q[0] - p[0], ly = q[1] - p[1], ll = Math.hypot(lx, ly);
      const t = clamp(((x - p[0]) * lx + (y - p[1]) * ly) / (ll * ll), 0, 1);
      const dl = Math.hypot(x - p[0] - lx * t, y - p[1] - ly * t);
      d = Math.min(d, smax(band(dl, 0.019, 0.009, 0.008), yb + 0.02 - y, 0.012));
      const p2 = tf([-0.065, 0.6, 0]), q2 = tf([0.0, 0.47, 0]);
      const lx2 = q2[0] - p2[0], ly2 = q2[1] - p2[1], ll2 = Math.hypot(lx2, ly2);
      const t2 = clamp(((x - p2[0]) * lx2 + (y - p2[1]) * ly2) / (ll2 * ll2), 0, 1);
      const dl2 = Math.hypot(x - p2[0] - lx2 * t2, y - p2[1] - ly2 * t2);
      d = Math.min(d, band(dl2, 0.015, 0.007, 0.007));
    }
    return d;
  };
  const nb = tf(NECK_BASE);
  const knot = new Group([], 0.008);
  knot.add(E([0, yb - 0.004, zf + 0.012], [0.03, 0.025, 0.02], 0.01));
  for (const s of [1, -1]) {
    knot.add(ER([0.03 * s, yb + 0.002, zf + 0.008], rotZ(0.5 * s), [0.03, 0.016, 0.012], 0.01));            // 结耳
    knot.add(BX([0.01 * s, yb - 0.02, zf + 0.018], [0.035 * s, yb - 0.17, zf + 0.09 + 0.02 * s], 0.017, 0.006, 0.02, 0.005, 0.004, 0.008, [0, 0, 1])); // 带端
  }
  // ---- 手：掌 + 分节的四指（每指三节，逐节向掌心弯）+ 两节拇指；指间留缝，单独用细网格（见 buildZodiacGeometry）
  const hands = new Group([], 0.006);
  const handBoxes = [];
  const rotTo = (d, p, a) => norm(add(scale(d, Math.cos(a)), scale(p, Math.sin(a))));   // d 朝 p 转 a
  const finger = (b0, d0, toward, L, curl, r0, k = 0.0025) => {
    const pts = [b0];
    let d = d0, p = b0;
    const seg = [0.45, 0.31, 0.24];
    for (let j = 0; j < 3; j++) {
      p = add(p, scale(d, L * seg[j]));
      pts.push(p);
      d = rotTo(d, toward, curl * (j === 0 ? 0.8 : 1.1));
    }
    hands.add(T(pts, r0, r0 * 0.78, k, null, 1));
    // 指节：关节处略鼓
    hands.add(E(pts[1], [r0 * 1.06, r0 * 1.06, r0 * 1.06], k));
  };
  for (const a of arms) {
    if (a.hand === 'none') continue;
    const hd = a.hd, pn = a.pn;
    const side = norm(cross(hd, pn));
    const m = [hd[0], pn[0], side[0], hd[1], pn[1], side[1], hd[2], pn[2], side[2]];       // 列：指向、掌心、侧
    const wr = sub(a.w, scale(a.dir, 0.03));
    hands.add(C(wr, a.w, 0.028, 0.03, 0.008));                                                 // 腕（伸进袖口）
    const fist = a.hand === 'fist';
    const c = add(a.w, scale(hd, fist ? 0.032 : 0.038));
    hands.add(ER(c, m, fist ? [0.04, 0.026, 0.034] : [0.043, 0.0135, 0.037], 0.01));            // 掌
    for (let f = 0; f < 4; f++) {
      const o = (f - 1.5) * 0.0175;
      const L = (fist ? 0.056 : 0.064) * [0.9, 1.0, 0.96, 0.78][f];
      const spread = (f - 1.5) * (fist ? 0.02 : a.drape ? 0.035 : 0.07);
      const d0 = norm(add(hd, scale(side, spread)));
      const b0 = add(add(c, scale(hd, 0.03)), add(scale(side, o), scale(pn, fist ? 0.004 : 0.0)));
      finger(b0, d0, pn, L, fist ? 1.45 : a.drape ? 0.42 : 0.28, 0.0082 - Math.abs(f - 1.3) * 0.0006);
    }
    // 拇指：自掌侧根部斜出，两节
    const tb = add(add(c, scale(side, 0.03)), add(scale(hd, -0.012), scale(pn, 0.006)));
    const td0 = norm(add(add(scale(hd, 0.75), scale(side, 0.45)), scale(pn, fist ? 0.55 : 0.25)));
    const t1 = add(tb, scale(td0, 0.03)), td1 = rotTo(td0, fist ? norm(sub(scale(side, -1), scale(hd, 0.2))) : hd, 0.5);
    hands.add(T([tb, t1, add(t1, scale(td1, 0.026))], 0.0105, 0.0078, 0.004, null, 1));
    handBoxes.push({ min: [c[0] - 0.13, c[1] - 0.13, c[2] - 0.13], max: [c[0] + 0.13, c[1] + 0.13, c[2] + 0.13] });
  }
  // ---- 持物
  const props = new Group([], 0.006);
  const pr = pose.prop;
  const R0 = arms[0], R1 = arms[1];
  const fistC = (a) => add(a.w, scale(a.hd, 0.035));
  if (pr === 'brush') {
    const c = fistC(R0);
    props.add(C(add(c, [0.0, -0.07, -0.02]), add(c, [0.01, 0.13, 0.03]), 0.009, 0.008, 0.002));
    props.add(C(add(c, [0.01, 0.13, 0.03]), add(c, [0.012, 0.17, 0.04]), 0.011, 0.002, 0.004)); // 笔头
  } else if (pr === 'whip') {
    const c = fistC(R0);
    props.add(T(bezier(add(c, [-0.06, -0.03, -0.01]), add(c, [0.15, 0.06, 0.05]), add(c, [0.32, 0.2, 0.03]), add(c, [0.38, 0.34, -0.05]), 14), 0.011, 0.007, 0.003));
  } else if (pr === 'fan') {
    const o = [0, 0.37, 0.235], up = norm([0, 1, 0.25]), rt = [1, 0, 0], nm = norm(cross(rt, up));
    props.add(P((x, y, z) => {
      const v = [x - o[0], y - o[1], z - o[2]];
      const a = dot(v, rt), b = dot(v, up), c = dot(v, nm);
      const rho = Math.hypot(a, b), phi = Math.atan2(a, b);
      const zig = 0.006 * (1 - 2 * Math.abs(((phi * 16 / Math.PI) % 2 + 2) % 2 - 1));
      const ds = Math.max(Math.abs(phi) - 1.05, 0) * rho;
      const dr = Math.max(0.02 - rho, rho - 0.21);
      return Math.max(Math.abs(c - zig * 1.4) - 0.0055, Math.max(ds, dr));
    }, add(o, scale(up, 0.12)), 0.24, 0.002));
    props.add(C(add(o, [0, -0.02, 0]), add(o, scale(up, 0.03)), 0.009, 0.009, 0.002));       // 扇骨根
  } else if (pr === 'sword') {
    const c = fistC(R0);
    const a0 = add(c, [-0.03, -0.01, -0.06]), a1 = add(c, [0.38, -0.12, 0.18]);
    props.add(C(add(c, [-0.06, 0.0, -0.11]), add(c, [0.0, -0.005, 0.0]), 0.013, 0.013, 0.002));  // 剑柄
    props.add(ER(add(c, [0.015, -0.005, 0.02]), frameOf(sub(a1, a0)), [0.01, 0.045, 0.02], 0.003)); // 剑格
    props.add(BX(add(c, [0.03, -0.01, 0.04]), a1, 0.02, 0.011, 0.016, 0.009, 0.006, 0.003));     // 剑鞘
  } else if (pr === 'scroll') {
    const c = fistC(R0);
    props.add(C(add(c, [-0.02, -0.01, -0.12]), add(c, [0.03, 0.01, 0.13]), 0.024, 0.024, 0.002));
    for (const t of [-0.13, 0.14]) props.add(C(add(c, [0.002 + t * 0.2, t * 0.08, t]), add(c, [0.004 + t * 0.22, t * 0.085, t * 1.12]), 0.012, 0.012, 0.002));
  } else if (pr === 'staff') {
    const c = fistC(R0);
    const top = add(c, [-0.2, 0.62, -0.1]), bot = add(c, [0.07, -0.33, 0.07]);
    props.add(C(bot, top, 0.012, 0.011, 0.002));
    props.add(E(top, [0.022, 0.03, 0.022], 0.004));
    const c1 = fistC(R1);
    props.add(P((x, y, z) => sd.torus(x - c1[0], (z - c1[2] - 0.0), (y - c1[1] - 0.05), 0.04, 0.007), add(c1, [0, 0.05, 0]), 0.05, 0.003)); // 环
  } else if (pr === 'pearl') {
    const c = add(add(R1.w, scale(R1.hd, 0.045)), scale(R1.pn, 0.045));
    props.add(E(c, [0.04, 0.04, 0.04], 0.002));
    for (let i = 0; i < 3; i++) props.add(T(bezier(add(c, [0.04, -0.01 + i * 0.01, 0]), add(c, [0.06, 0.03 + i * 0.02, -0.02]), add(c, [0.04, 0.08 + i * 0.02, -0.03]), null, 6), 0.008, 0.002, 0.004)); // 火焰
  } else if (pr === 'book') {
    const c = add(R0.w, [0.03, -0.012, 0.03]);
    props.add(P((x, y, z) => { const q = mv(mT(rotY(0.5)), x - c[0], y - c[1], z - c[2]); return sd.roundBox(q[0], q[1], q[2], 0.07, 0.016, 0.1, 0.004); }, c, 0.13, 0.002));
  }
  // 云头履：盘腿时右足尖自袍下露出；支膝时支起一侧的足
  const shoes = new Group([], 0.006);
  const shoe = (a, b) => {                       // 云头履：鞋身 + 上卷的鞋头
    const dd = norm(sub(b, a));
    shoes.add(BX(a, b, 0.034, 0.024, 0.024, 0.016, 0.012, 0.006));
    shoes.add(T(bezier(sub(b, scale(dd, 0.02)), add(b, [0, 0.025, 0]), add(add(b, scale(dd, -0.012)), [0, 0.035, 0]), null, 6), 0.012, 0.006, 0.004));
  };
  if (pose.legs === 'cross') shoe([0.12, 0.03, 0.3], [0.21, 0.025, 0.35]);
  else { const s = pose.side; shoe([0.16 * s, 0.03, 0.3], [0.17 * s, 0.025, 0.4]); }

  // ---- 衣褶
  const fold = (x, y, z, d) => {
    const ad = Math.abs(d);
    if (ad > 0.04) return 0;
    const fade = 1 - sstep(0.02, 0.04, ad);
    let f = 0;
    // 下身：自腰向膝、自膝向座面放射的褶
    if (y < 0.3) {
      // v11：膝前布帘（z > 0.2）的褶已由 lapCloth 的管状褶给出，这里的放射褶在那里叠上去只会搅成团块，淡出
      const w = (1 - sstep(0.18, 0.3, y)) * (1 - sstep(0.16, 0.24, z));
      const a = Math.atan2(x, z + 0.12);
      const wob = 0.8 * vnoise3(x * 4 + seed, y * 2, z * 4);
      // v9：膝上布面的张力褶、前缘管状褶已做进 lapCloth 的形体，这里只留腰下浅的放射褶
      f += 0.006 * w * crisp(a * 9 + wob) * sstep(0.12, 0.2, y) + 0.003 * w * Math.sin(a * 23 + 2.0 * wob + seed);
      // 腰腹与膝上布面相接处的压褶：布被大腿顶起、在腹前挤出几道横向弧形褶
      let cw = sstep(0.13, 0.17, y) * (1 - sstep(0.24, 0.29, y)) * sstep(-0.02, 0.05, z) * (1 - sstep(0.12, 0.2, Math.abs(x)));
      if (cw > 0) cw *= 1 - sstep(0.015, 0.05, torsoD(x, y, z));   // 只在贴近腰腹处（不落到支起的膝前垂幅上）
      if (cw > 0) f += 0.007 * cw * crisp((y + 0.9 * x * x - 0.04 * z) * 105 + 1.2 * vnoise3(x * 9, y * 9, seed));
    }
    // 袖：袖袋上沿前臂方向排开的竖褶、肘弯的横褶
    // （所有分区都用平滑的窗口：硬截断会在表面留下一道道撕裂状的台阶）
    for (const a of arms) {
      const v = [x - a.e[0], y - a.e[1], z - a.e[2]];
      const u = dot(v, a.dir);
      const wu = sstep(-0.09, -0.03, u) * (1 - sstep(a.flen - 0.03, a.flen + 0.03, u));
      if (wu <= 0) continue;
      const r = len(sub(v, scale(a.dir, u)));
      const wr = a.drape ? 1 - sstep(0.075, 0.1, r) : 1 - sstep(0.13, 0.2, r);   // 搭膝的臂下方就是膝头：袖褶不落到膝上
      if (wr <= 0) continue;
      const below = sstep(0.0, -0.06, v[1] - u * a.dir[1]);
      // v9：垂袖的悬垂褶——自前臂下沿垂向袖袋底的一组 U 形弧（两端挂在肘与袖口，中段最低）
      const vd = -(v[1] - u * a.dir[1]), uc = u - a.flen * 0.5;
      f += wu * wr * 0.013 * crisp((vd + 2.2 * uc * uc) * 62 + vnoise3(x * 6, y * 6, z * 6) * 1.4 + a.s * 1.7) * below;
      f += wu * wr * 0.008 * crisp(Math.atan2(v[1], dot(v, cross(a.dir, [0, 1, 0]))) * 5 + u * 20) * (1 - below) * (1 - sstep(0.0, 0.08, u));
    }
    // 上身：自右腋斜向左腰的浅褶
    {
      const win = sstep(0.32, 0.38, y) * (1 - sstep(0.54, 0.6, y)) * (1 - sstep(0.15, 0.2, Math.abs(x))) * sstep(-0.05, 0.0, z);
      if (win > 0) {
        const w = vnoise3(x * 5 + seed, y * 5, z * 5);
        f += 0.006 * Math.sin((x * 0.55 - y * 0.85) * 26 + w * 2.5 + seed) * win * (0.6 + 0.4 * w);
      }
    }
    // 束带上：上身的布被带子收紧后略向外鼓出一圈，带竖向的碎褶
    {
      const bw = Math.exp(-(((y - yb - 0.042) / 0.022) ** 2)) * sstep(-0.06, 0.0, z);
      if (bw > 0.02) f += bw * (0.004 + 0.004 * crisp(Math.atan2(x, 0.12) * 14 + seed * 0.7));
    }
    // 束带下：腹前向下放射的碎褶（布料被带子收紧）
    f += 0.008 * crisp(Math.atan2(x, 0.1) * 9 + seed) * sstep(yb - 0.15, yb - 0.06, y) * (1 - sstep(yb - 0.035, yb - 0.015, y)) * sstep(-0.03, 0.02, z);
    f += 0.001 * fbm3(x * 30 + seed, y * 30, z * 30, 2);
    return f * fade;
  };
  // 袖口：开口挖空（锐利的袖缘 + 一道镶边）
  const cuffs = (x, y, z, d) => {
    for (const a of arms) {
      if (pose.prop === 'sleeves') continue;
      const v = [x - a.cuff[0], y - a.cuff[1], z - a.cuff[2]];
      const u = dot(v, a.dir);
      if (u < -0.08 || u > 0.05) continue;
      const r = len(sub(v, scale(a.dir, u)));
      const fa = a.fa(x, y, z, false);
      if (r < 0.17) d = smax(d, u - 0.004 * (r / 0.1) ** 2, 0.008);                          // 袖端齐口
      // v11：镶边是沿袖筒实际截面（下垂的水滴形）走的一圈圆管（截面为圆：原来是两组 |·| 相交的扁带，
      // 棱角细于网格，4K 下沿口一圈锯齿）；然后挖袖筒口，口沿内侧即镶边的内缘
      d = smin(d, Math.hypot(u + 0.012, fa + 0.004) - 0.012, 0.01);                          // 袖缘镶边（圆管）
      d = smax(d, -smax(fa + 0.024, -u - (a.drape ? 0.03 : 0.05), 0.006), 0.007);            // 袖筒口（挖空，口沿圆；搭膝的袖口挖浅，侧前方不露黑洞）
    }
    if (pose.prop === 'sleeves') {
      // 袖手：两袖口相合处的一道合缝 + 两圈镶边（同样沿袖筒截面的圆管）
      for (const a of arms) {
        const v = [x - a.cuff[0], y - a.cuff[1], z - a.cuff[2]];
        const u = dot(v, a.dir);
        if (Math.abs(u) < 0.06) d = smin(d, Math.hypot(u + 0.01, a.fa(x, y, z, false) + 0.004) - 0.011, 0.01);
      }
      if (Math.abs(x) < 0.012 && Math.hypot(y - arms[0].cuff[1], z - arms[0].cuff[2]) < 0.1) d = smax(d, -(Math.abs(x) - 0.003), 0.002);
    }
    return d;
  };
  const sdfNoHands = (x, y, z) => {
    let d = g.eval(x, y, z);
    // v11：布边两侧 2.5 cm 内衣褶淡出——斜褶切过襟边处，凸起的布边被褶的起伏咬出一排齿
    const tr = d < 0.05 ? trims(x, y, z) : 1e9;
    d -= fold(x, y, z, d) * sstep(0.004, 0.028, tr);
    d = cuffs(x, y, z, d);
    // v9：手按在膝 / 腿上——布面在手下让开（略大于手的压痕），手指不再插进袍里只露几截
    if (d < 0.03) { const dh = hands.eval(x, y, z); if (dh < 0.02) d = smax(d, -(dh - 0.0025), 0.006); }
    d = smin(d, tr, 0.014);                                                                    // v11：布边与袍面相接处是圆角（> 2 格网格），夹角处不再出一排锯齿状的暗缝
    d = Math.min(d, knot.eval(x, y, z));
    d = Math.min(d, props.eval(x, y, z));
    d = Math.min(d, shoes.eval(x, y, z));
    // 衣领绕颈
    d = Math.min(d, sd.torus(x - nb[0], (y - nb[1] - 0.005) * 1.1, z - nb[2] - 0.01, 0.07, 0.022));
    d = Math.min(d, Math.max(sd.cylinder(x - nb[0], y - nb[1] - 0.035, z - nb[2] - 0.01, 0.075, 0.03), -(Math.hypot(x - nb[0], z - nb[2] - 0.01) - 0.06))); // 立领
    return smax(d, -y, 0.005);                                                                 // 坐底切平（略倒圆：下摆与座面相接处不出锯齿）
  };
  const handsSdf = (x, y, z) => Math.max(hands.eval(x, y, z), -y);
  const sdf = (x, y, z) => Math.min(sdfNoHands(x, y, z), handsSdf(x, y, z));
  // 包围盒：躯干 + 持物
  let mn = [-0.48, 0, -0.32], mx = [0.48, 0.72, 0.5];
  if (pr === 'staff') { mn = [-0.52, 0, -0.32]; mx = [0.48, 1.1, 0.5]; }
  if (pr === 'whip') mx = [0.48, 0.8, 0.5];
  return { sdf, sdfNoHands, handsSdf, handBoxes, bounds: { min: mn, max: mx }, pose };
}

/** 完整坐像（名义坐标）：{ sdf, headSdf, bodySdf, headBounds, bodyBounds, spout, spoutDir, toLocal, R } */
export function zodiacFigure(index, o = {}) {
  const kind = ZODIAC[index];
  const H = zodiacHeadLocal(kind, o);
  const body = robeBody(index);
  const yaw = body.pose.yaw || 0, pitch = H.pitch || 0;
  const R = mmul(rotY(yaw), rotX(pitch));   // 局部→名义（pitch > 0 低头）
  const Rt = mT(R);
  const hp = HEAD_POS, HS = HEAD_SCALE;
  const toLocal = (x, y, z) => { const q = mv(Rt, x - hp[0], y - hp[1], z - hp[2]); return [q[0] / HS, q[1] / HS, q[2] / HS]; };
  const toFig = (p) => add(mv(R, p[0] * HS, p[1] * HS, p[2] * HS), hp);
  const neckTop = toFig(H.neck);
  const neckR = (H.neckR || 0.06) * 0.92;
  const nb = NECK_BASE;
  // 兽颈：从衣领伸出，接到兽首；马加颈背长鬃
  const neckSdf = (x, y, z) => {
    let d = sd.roundCone(x, y, z, nb[0], nb[1] - 0.01, nb[2] + 0.005, neckTop[0], neckTop[1], neckTop[2], neckR * 1.18, neckR);
    if (H.mane) {
      const t0 = toFig([0, 0.07, -0.11]), t1 = [nb[0], nb[1] + 0.03, nb[2] - 0.045];
      d = smin(d, boxSeg(t0, t1, 0.02, 0.035, 0.022, 0.03, 0.012, [0, 0, -1])(x, y, z), 0.02);
    }
    return d;
  };
  const headOnly = (x, y, z) => {
    const q = toLocal(x, y, z);
    let d = H.sdf(q[0], q[1], q[2]) * HS;
    let dn = neckSdf(x, y, z);
    if (dn < 0.006 && dn > -0.006 && H.neckScales) dn += rowScales(q[0], q[1], q[2], [0, -1, 0], 0.009, 0.001);
    d = smin(d, dn, H.neckK ?? 0.03);
    return Math.max(d, nb[1] - 0.02 - y);   // 颈根埋进衣领
  };
  const bodySdf = body.sdf;
  const sdf = (x, y, z) => Math.min(bodySdf(x, y, z), headOnly(x, y, z));
  const hb = H.R * HS + 0.03;
  const headBounds = { min: [hp[0] - hb, nb[1] - 0.03, hp[2] - hb], max: [hp[0] + hb, hp[1] + hb, hp[2] + hb] };
  const spout = toFig(H.spout), spoutDir = norm(mv(R, ...H.spoutDir));
  // 毛流：名义坐标 → [方向(名义), 类型]
  const flowAt = (x, y, z) => {
    const q = toLocal(x, y, z);
    const dh = H.sdf(q[0], q[1], q[2]) * HS, dn = neckSdf(x, y, z);
    if (dn < dh - 0.004) {
      if (H.neckScales) return [0, -1, 0, 0];
      const dd = norm(sub(nb, neckTop));
      return [dd[0], dd[1], dd[2], H.mane && z < neckTop[2] - 0.02 ? 2 : 1];
    }
    const f = H.flow(q[0], q[1], q[2]);
    const fw = norm(mv(R, f[0], f[1], f[2]));
    return [fw[0], fw[1], fw[2], f[3]];
  };
  return { kind, sdf, headSdf: headOnly, bodySdf, bodyNoHands: body.sdfNoHands, handsSdf: body.handsSdf, handBoxes: body.handBoxes, headBounds, bodyBounds: body.bounds, spout, spoutDir, flowAt, pose: body.pose };
}

// ------------------------------------------------------------------ 网格化 + 烘焙 aux / eng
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
/**
 * flw（Int8 归一化 vec4）：每顶点的毛流方向（名义坐标，已投影到切平面），w 未用；
 * 纹理类型写进 aux.z（类型 × 32 / 255：0 光面，1 短毛，2 长鬃，3 羽枝，4 皱纹）。
 * v6 起不再烘焙全局曲面参数 (φ, ψ)（广度优先积分在汇合处有接缝，近看像木纹）：
 * 着色器改为"稀疏卷积"——在三维抖动格点上撒一绺一绺的发束，每绺沿本像素的毛流方向排布，
 * 只用到相对格点的小位移，没有全局相位，也就没有接缝和摩尔纹（见 fountain/bronze.js）。
 */
function bakeEng(geo, flowAt, smoothIter = 0) {
  const Pp = geo.attributes.position.array, N = geo.attributes.normal.array;
  const n = Pp.length / 3;
  if (!flowAt) return geo;                     // 光面（石雕袍身）：不需要毛流
  const fl = new Int8Array(n * 4);
  const aux = geo.attributes.aux?.array;
  // 1) 逐顶点采样毛流（投到切平面）
  const F3 = new Float32Array(n * 3), TY = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const x = Pp[i * 3], y = Pp[i * 3 + 1], z = Pp[i * 3 + 2];
    const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
    const f = flowAt(x, y, z);
    let fx = f[0], fy = f[1], fz = f[2];
    const dn = fx * nx + fy * ny + fz * nz;
    fx -= nx * dn; fy -= ny * dn; fz -= nz * dn;
    let l = Math.hypot(fx, fy, fz);
    if (l < 1e-4) { fx = ny; fy = -nx; fz = 0; l = Math.hypot(fx, fy) || 1; if (l < 1e-3) { fx = 0; fy = nz; fz = -ny; l = Math.hypot(fy, fz) || 1; } }
    F3[i * 3] = fx / l; F3[i * 3 + 1] = fy / l; F3[i * 3 + 2] = fz / l;
    TY[i] = clamp(Math.round(f[3]), 0, 7);
  }
  // 2) v8：沿网格邻接做若干次平滑（只在同类型的顶点之间）——分区之间方向不再突变，
  //    相邻发绺朝向一致、成组，錾刻读起来有节奏，而不是一绺一个方向
  const idx = geo.index?.array;
  if (idx && smoothIter > 0) {
    const deg = new Uint32Array(n + 1);
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { deg[idx[t + e]] += 2; }
    const start = new Uint32Array(n + 1);
    for (let i = 0; i < n; i++) start[i + 1] = start[i] + deg[i];
    const nb = new Uint32Array(start[n]), fill = start.slice(0, n);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      nb[fill[a]++] = b; nb[fill[a]++] = c; nb[fill[b]++] = a; nb[fill[b]++] = c; nb[fill[c]++] = a; nb[fill[c]++] = b;
    }
    let cur = F3, nxt = new Float32Array(n * 3);
    for (let it = 0; it < smoothIter; it++) {
      for (let i = 0; i < n; i++) {
        let sx = cur[i * 3], sy = cur[i * 3 + 1], sz = cur[i * 3 + 2];
        for (let k = start[i]; k < start[i + 1]; k++) {
          const j = nb[k];
          // v9：不同类型之间也弱平滑（光面除外）——类型交界处（如虎颊）的方向渐变过渡，不再有一小块方向突变的补丁
          const w = TY[j] === TY[i] ? 0.5 : TY[j] && TY[i] ? 0.15 : 0;
          if (!w) continue;
          sx += cur[j * 3] * w; sy += cur[j * 3 + 1] * w; sz += cur[j * 3 + 2] * w;
        }
        const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
        const dn = sx * nx + sy * ny + sz * nz;
        sx -= nx * dn; sy -= ny * dn; sz -= nz * dn;
        const l = Math.hypot(sx, sy, sz);
        if (l > 1e-5) { nxt[i * 3] = sx / l; nxt[i * 3 + 1] = sy / l; nxt[i * 3 + 2] = sz / l; }
        else { nxt[i * 3] = cur[i * 3]; nxt[i * 3 + 1] = cur[i * 3 + 1]; nxt[i * 3 + 2] = cur[i * 3 + 2]; }
      }
      const tmp = cur; cur = nxt; nxt = tmp === F3 ? new Float32Array(n * 3) : tmp;
    }
    F3.set(cur);
  }
  for (let i = 0; i < n; i++) {
    fl[i * 4] = Math.round(F3[i * 3] * 127); fl[i * 4 + 1] = Math.round(F3[i * 3 + 1] * 127); fl[i * 4 + 2] = Math.round(F3[i * 3 + 2] * 127);
    if (aux) aux[i * 4 + 2] = TY[i] * 32;
  }
  geo.setAttribute('flw', new THREE.BufferAttribute(fl, 4, true));
  if (aux) geo.attributes.aux.needsUpdate = true;
  return geo;
}
export { bakeAux, bakeEng };

/** 合并若干 position/normal/index 网格（手的细网格并入袍身） */
function mergeGeo(list) {
  list = list.filter((g) => g && g.attributes.position.count);
  let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index.count; }
  const P3 = new Float32Array(nv * 3), N3 = new Float32Array(nv * 3), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let ov = 0, oi = 0;
  for (const g of list) {
    P3.set(g.attributes.position.array, ov * 3); N3.set(g.attributes.normal.array, ov * 3);
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i++) I[oi + i] = ix[i] + ov;
    ov += g.attributes.position.count; oi += ix.length;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P3, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N3, 3));
  geo.setIndex(new THREE.BufferAttribute(I, 1));
  return geo;
}

/** 单个生肖坐像的头、身网格（名义坐标）。lod 0 = 近景，1 = 中景，2 = 远景 */
export function buildZodiacGeometry(index, lod = 0, detail = 1) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const Fg = zodiacFigure(index, { near: lod === 0 && !!ZODIAC_L0_REV[ZODIAC[index]] });
  const f = 1 / Math.sqrt(Math.max(0.05, detail));
  const ch = [0.0026, 0.0052, 0.011][lod] * f, cb = [0.0062, 0.0123, 0.0226][lod] * f;   // v8：袍身略粗（手另用细网格），总量不增   // lod 2 = 远景（≥ 30 m）
  const pad = (b, p) => ({ min: b.min.map((v) => v - p), max: b.max.map((v) => v + p) });
  const hb = pad(Fg.headBounds, ch * 2), bb = pad(Fg.bodyBounds, cb * 2);
  const head = meshSDF(Fg.headSdf, { min: hb.min, max: hb.max, cell: ch, smooth: 1, smoothFactor: 0.35, project: 1, bandScale: 1.6 });
  // 手单独用细网格（指间的缝比袍身网格还细）：LOD0/1 袍身不含手，手按各自的包围盒细分后并入袍身网格
  let body;
  if (lod < 2 && Fg.handBoxes.length) {
    const ckh = lod === 0 ? ch * 1.25 : cb * 0.75;
    const parts = [meshSDF(Fg.bodyNoHands, { min: bb.min, max: bb.max, cell: cb, smooth: 1, smoothFactor: 0.35, project: 1, bandScale: 1.6 })];
    for (const hbx of Fg.handBoxes) parts.push(meshSDF(Fg.handsSdf, { min: hbx.min, max: hbx.max, cell: ckh, smooth: 1, smoothFactor: 0.3, project: 1, bandScale: 1.6 }));
    body = mergeGeo(parts);
  } else body = meshSDF(Fg.bodySdf, { min: bb.min, max: bb.max, cell: cb, smooth: 1, smoothFactor: 0.35, project: 1, bandScale: 1.6 });
  bakeAux(head, Fg.sdf, { aoDist: 0.035, cavDist: 0.003 });
  bakeAux(body, Fg.sdf, { aoDist: 0.07, cavDist: 0.006 });
  bakeEng(head, Fg.flowAt, [10, 5, 2][lod]);
  bakeEng(body, null);
  const ms = typeof performance !== 'undefined' ? Math.round(performance.now() - t0) : 0;
  console.log(`[zodiac] ${ZODIAC_CN[index]} lod${lod}: head ${head.index.count / 3} + body ${body.index.count / 3} tris, ${ms} ms`);
  return { head, body, spout: Fg.spout, spoutDir: Fg.spoutDir };
}

/** 缓存版本（浏览器从 generated/ 读取；缺失时现场构建） */
export async function zodiacGeometries(index, lod = 0, detail = 1) {
  const name = `zodiac-${ZODIAC[index]}-l${lod}-v${ZODIAC_VERSION}${lod === 0 ? ZODIAC_L0_REV[ZODIAC[index]] || '' : ''}`;
  let built = null;
  const get = () => (built ||= buildZodiacGeometry(index, lod, detail));
  const head = await loadOrBuild(name + '-head', () => get().head);
  const body = await loadOrBuild(name + '-body', () => get().body);
  const Fg = built || zodiacFigure(index);
  return { head, body, spout: Fg.spout, spoutDir: Fg.spoutDir };
}

/** 本地预览用 */
export function previewHead(index) {
  const H = zodiacHeadLocal(ZODIAC[index]);
  return { sdf: H.sdf, center: [0, 0.02, 0.03], radius: H.R * 0.75 };
}
export function previewFigure(index) {
  const Fg = zodiacFigure(index);
  return { sdf: Fg.sdf, center: [0, 0.55, 0.1], radius: 0.7 };
}

// 供 animals.js 复用的雕刻小件
export { P as partOf, E as partE, ER as partER, C as partC, BX as partBX, T as partT, earPart, eyeParts, locks, boxSeg, pair as partPair };
