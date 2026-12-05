// 垂柳（Salix babylonica）生成器：水边主角。粗短而略扭的主干（常向水面倾斜），
// 3~5 根斜上的主枝撑出圆顶，从枝梢与冠面垂下成百条细长柳丝（嫩黄绿），随风轻摆。
//
//   buildWillow(seed) → { H, R, lods: [{bark, blob, card}, ...] }
//   几何的局部 +X 为倾斜方向：scatter 用 yaw 把它转向水面。
//
// 柳丝 = 竖向带状卡片（多段折线，顶端挂在枝上，先外拱再下垂），贴垂柳图集的竖条纹理；
// aFol.w（摆动权重）沿柳丝从 0.5 增到 ~2，风摆幅度 ∝ w²，末梢摆得最多。
// r8：柳丝成束、卡片窄（按物理宽度取图集列内一段），枝间透光；下垂段越往下越亮（不再发黑）。
// r9：LOD0 冠顶改为一层层短帘（取图集列上段、卡片在挂点收成一点、挂点压到冠面一层），卡片按图集"槽"取整束柳枝，
//   中景读成圆顶 + 垂帘；近景精模骨架连成一体（枝收细到梢、梢头鞭枝、枝上短枝与叶、引枝网把柳丝接到枝上、根颈扩张与露根）。
//   L1–L3 几何逐位不变（只有图集变了）；H、R 不变。
//   LOD0：全部枝条 + 1400 张柳丝卡（r9：一槽 0.25 m 或两槽 0.5 m）   LOD1：主干主枝 + 540 张（0.28–0.68 m）+ 叶团
//   LOD2：主干 + 210 张宽卡 + 叶团                          LOD3：主干 + 7 个下垂的长叶团（更远由 library 换成 billboard）
//   近景精模 buildNear()；“近枝压顶”挂件 buildWillowSpray() / willowSprayObject()（见文件末）
import { GeoBuilder, v3, perp, rotAxis, clamp, lerp, smoothstep, addBlob, addTube, addRoots } from './util.js';
import * as THREE from 'three';
import { WILLOW, stripRect, willowAtlas } from './atlas.js';
import { foliageMaterials, barkMaterial, windDepthMaterial } from '../materials/foliage.js';
import { Simplex } from '../core/noise.js';
import { RNG, hashString } from '../core/rng.js';

export function buildWillow(seed) {
  const rng = new RNG(`willow:${seed}`);
  const nz = new Simplex(hashString(`willowN:${seed}`));
  const trunkH = rng.range(1.8, 3.0);
  const r0 = rng.range(0.28, 0.42);
  const leanK = rng.range(0.12, 0.35);           // 向 +X（水面）倾斜
  const crownW = rng.range(9.0, 12.5);
  const crownH = rng.range(6.0, 8.0);
  const cc = [leanK * (trunkH + crownH * 0.4) + 0.4, trunkH + crownH * 0.55, rng.range(-0.3, 0.3)];
  const branches = [];
  const tips = [];   // 柳丝可挂点 { p, d }
  // ---- 主干（扭曲、粗糙）
  const trunk = [], trad = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, y = -0.5 + (trunkH + 0.5) * t;
    trunk.push([leanK * y + 0.18 * nz.noise2(t * 2, 1), y, 0.18 * nz.noise2(t * 2, 4)]);
    trad.push(r0 * (1.25 - 0.4 * t) * (i === 0 ? 1.3 : 1));
  }
  branches.push({ pts: trunk, rad: trad, depth: 0 });
  const top = trunk[10];
  // ---- 递归分枝
  // r9：记录父枝与挂点序号（parent / at），近景精模据此重算收细、剔除挂在截掉段上的子枝（不动随机序列）
  const grow = (start, dir, len, r, depth, parent = 0, at = 0) => {
    const n = clamp(Math.round(len / 0.35), 3, 12);
    const pts = [start], rad = [r];
    let d = dir, p = start;
    const sk = rng.random() * 50;
    for (let i = 1; i <= n; i++) {
      const w = [nz.noise3(p[0] * 0.8 + sk, p[1] * 0.8, p[2] * 0.8), nz.noise3(p[0] * 0.8, p[1] * 0.8 + sk, p[2] * 0.8) * 0.5, nz.noise3(p[0] * 0.8, p[1] * 0.8, p[2] * 0.8 + sk)];
      // 主枝斜上，越往外越平展、梢头微垂
      const out = v3.norm([p[0] - cc[0] + 1e-3, 0, p[2] - cc[2]]);
      d = v3.norm(v3.add(v3.add(d, v3.mul(w, 0.25)), [out[0] * 0.08, depth >= 2 ? -0.06 : 0.05, out[2] * 0.08]));
      p = v3.mad(p, d, len / n);
      pts.push(p); rad.push(r * (1 - 0.6 * i / n));
      if (depth >= 1 && i > n * 0.35) tips.push({ p, d, depth, r: rad[rad.length - 1] });
    }
    const me = branches.length;
    branches.push({ pts, rad, depth, parent, at });
    if (depth >= 3) return;
    const nk = depth === 1 ? rng.int(3, 5) : rng.int(2, 4);
    for (let k = 0; k < nk; k++) {
      const t = lerp(0.35, 0.95, (k + rng.random() * 0.6) / nk);
      const idx = clamp(Math.round(t * n), 1, n);
      const pd = v3.norm(v3.sub(pts[idx], pts[idx - 1]));
      let cd = rotAxis(pd, rotAxis(perp(pd), pd, rng.random() * Math.PI * 2), rng.range(0.45, 0.9));
      cd = v3.norm([cd[0], cd[1] * 0.6 + 0.15, cd[2]]);
      grow(pts[idx], cd, len * rng.range(0.5, 0.68), rad[idx] * rng.range(0.5, 0.65), depth + 1, me, idx);
    }
  };
  const nl = rng.int(3, 5);
  for (let l = 0; l < nl; l++) {
    const az = (l / nl) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const ang = rng.range(0.4, 0.85);
    const dir = v3.norm([Math.cos(az) * Math.sin(ang) + leanK * 0.6, Math.cos(ang), Math.sin(az) * Math.sin(ang)]);
    grow(top, dir, rng.range(3.4, 5.0), r0 * rng.range(0.55, 0.7), 1);
  }

  // ---- 冠面挂点：枝梢 + 圆顶外壳（保证冠顶也有柳丝覆盖）
  const ell = (d, k) => [cc[0] + d[0] * crownW * 0.5 * k, cc[1] + d[1] * crownH * 0.5 * k, cc[2] + d[2] * crownW * 0.5 * k];
  const shell = [];
  for (let i = 0; i < 160; i++) {
    const d = v3.norm(rng.sphere());
    if (d[1] < -0.15) continue;
    shell.push({ p: ell(d, rng.range(0.7, 1.0) * (1 + 0.15 * nz.noise3(d[0] * 2, d[1] * 2, d[2] * 2))), d: [0, 1, 0], depth: 4 });
  }
  let H = cc[1] + crownH * 0.5;
  for (const t of tips) H = Math.max(H, t.p[1]);
  H += 0.2;
  const R = crownW * 0.5 + 0.6;
  const bentAt = (p) => v3.norm([(p[0] - cc[0]) / (crownW * 0.5), (p[1] - cc[1]) / (crownH * 0.5) + 0.25, (p[2] - cc[2]) / (crownW * 0.5)]);
  const depthAO = (p) => {
    const d = [(p[0] - cc[0]) / (crownW * 0.5), (p[1] - cc[1]) / (crownH * 0.5), (p[2] - cc[2]) / (crownW * 0.5)];
    return clamp(0.3 + 0.7 * smoothstep(0.25, 1.0, v3.len(d)), 0.15, 1);
  };

  /**
   * 第 8 轮：成束的细柳丝。n 张窄卡片分成若干“束”（每束 2–4 张，挂在同一枝梢附近，朝向各异），束与束之间留空透光。
   * 每张卡片 = 一段贴冠面外拱的“肘”（冠顶 0.8–2 m、按 domeW 加宽，侧面 0.3–1 m）+ 一段竖直下垂（长短差 3–4 倍；外圈的长，几乎垂到水面）。
   * wK：卡片宽度系数（LOD0 1 → 0.14–0.34 m，每张含图集里 2–5 根柳枝）；segs：下垂段的段数；
   * domeW：冠顶“肘”的加宽倍数（俯瞰时盖住圆顶；近处平视时宽的肘在天际线上像一片片棕榈叶，故 LOD0 只略加宽）。
   */
  function strands(n, rS, wK, segs = 5, domeW = 1, tier = false) {
    const out = [];
    const rx = crownW * 0.5, ry = crownH * 0.5;
    const yFloor = 0.35;
    let bunch = null, left = 0, nb = 0;
    for (let i = 0; i < n; i++) {
      if (left <= 0) {
        // 新的一束：枝梢 50%、冠面外壳 50%（冠顶要有柳丝盖住）
        let a = rS.chance(0.5) && tips.length ? tips[Math.floor(rS.random() * tips.length)] : shell[Math.floor(rS.random() * shell.length)];
        const q = [(a.p[0] - cc[0]) / rx, (a.p[1] - cc[1]) / ry, (a.p[2] - cc[2]) / rx];
        const radial = v3.norm([q[0] + 1e-3, 0, q[2]]);
        let k0 = v3.len(q);
        // r9（tier）：伸出冠面的挂点收回冠面（冠顶不再孤零零竖起一挂柳帘）
        // 冠面外壳上的挂点压到 0.84–0.97 的一层（原来 0.6–1.15 深浅不一，冠顶轮廓由零星几个高挂点撑出，像竖起的尖刺）
        const kT = tier ? (a.depth === 4 ? 0.84 + 0.13 * clamp((k0 - 0.6) / 0.55, 0, 1) : Math.min(k0, 0.97)) : k0;
        if (tier && kT !== k0) { const f = kT / k0; a = { p: [cc[0] + (a.p[0] - cc[0]) * f, cc[1] + (a.p[1] - cc[1]) * f, cc[2] + (a.p[2] - cc[2]) * f] }; q[0] *= f; q[1] *= f; q[2] *= f; k0 = kT; }
        bunch = { id: nb++, p: a.p, radial, k0, el: Math.asin(clamp(q[1] / Math.max(1e-3, k0), -1, 1)), rd: Math.hypot(q[0], q[2]), ao: depthAO(a.p), col: Math.floor(rS.random() * 3), lenK: rS.range(0.55, 1.0) };
        left = rS.int(2, 4);
      }
      left--;
      const o = v3.add(bunch.p, [rS.range(-0.18, 0.18), rS.range(-0.1, 0.1), rS.range(-0.18, 0.18)]);
      const radial = v3.norm(rotAxis(bunch.radial, [0, 1, 0], rS.range(-0.3, 0.3)));
      // 肘：贴着冠面顺经线向外下方拱出（冠顶的长 0.8–2 m，盖出圆顶；侧面的短），再垂下
      // r9（tier，LOD0 与近景精模）：冠顶的肘改短，冠顶挂点垂下 0.7–2.4 m 的短帘，一层层叠成圆顶（原来冠顶的柳丝垂进冠内看不见，
      // 冠顶只剩一片片侧对视线的长肘，平视时像棕榈叶 / 条纹草）
      const dome = bunch.el > 0.35;
      const arcL = dome ? (tier ? rS.range(0.5, 1.2) : rS.range(0.8, 2.0)) : rS.range(0.3, 1.0);
      // 冠内枝梢上的柳丝就近挂在本层（不再从冠内斜拉到冠面：近看是一张蛛网似的直线）
      const kk = bunch.k0 < 0.8 ? bunch.k0 * rS.range(1.02, 1.12) : bunch.k0 * rS.range(1.0, 1.06);
      // 肘是从挂点 o 出发、平移过去的一段经线弧（不从 o 直接连到冠面上的另一点：近看是一根根斜拉的直线）
      const E = (e) => [radial[0] * Math.cos(e) * rx * kk, Math.sin(e) * ry * kk, radial[2] * Math.cos(e) * rx * kk];
      const e0 = Math.max(-0.25, bunch.el), E0 = E(e0);
      const pts = [o];
      for (let k = 1; k <= 2; k++) {
        const e = Math.max(-0.25, bunch.el - (arcL / Math.max(rx, ry)) * (k / 2));
        pts.push(v3.add(o, v3.sub(E(e), E0)));
      }
      const P2 = pts[2];
      // 下垂段：外圈长（垂到离地 0.4–1.6 m），冠内、冠顶的短；同一束长度相近但不相等
      const full = Math.max(0.6, P2[1] - yFloor - rS.range(0, 1.2));
      const outer = smoothstep(0.55, 0.95, bunch.rd);
      const f = lerp(lerp(0.22, 0.75, Math.pow(rS.random(), 0.8)), lerp(0.55, 1.0, Math.sqrt(rS.random())), outer) * lerp(1, bunch.lenK, 0.5);
      const len = tier && dome ? Math.min(full, rS.range(0.7, 2.4) * lerp(1, bunch.lenK, 0.4)) : Math.max(0.5, full * f);
      const sg = tier && dome ? Math.max(3, segs - 2) : segs;
      // r9（tier）：柳帘外飘减半（原来外圈长帘下端外飘到 0.27 倍长，平视时一条条斜向的"/"）
      const drift = rS.range(0.03, 0.12) * len * (tier ? 0.4 : 1);
      const ph = rS.random() * 40;
      // 肘到下垂的过渡要圆：沿肘末端的外伸方向继续外飘、逐渐转为竖直；下垂段上密下疏（上段弯得多）
      const t2 = v3.norm(v3.sub(P2, pts[1]));
      const hv = clamp(v3.dot(t2, radial) * 0.35, 0, tier ? 0.15 : 0.3);
      for (let k = 1; k <= sg; k++) {
        const s2 = Math.pow(k / sg, 1.35);
        const out = hv * len * (s2 - 0.5 * s2 * s2) + drift * s2 * s2;
        pts.push([
          P2[0] + radial[0] * out + 0.08 * nz.noise2(ph, s2 * 2.5),
          P2[1] - len * s2,
          P2[2] + radial[2] * out + 0.08 * nz.noise2(ph + 7, s2 * 2.5),
        ]);
      }
      // 卡片朝向：肘段贴冠面（沿切向），下垂段逐渐转开（同一束里几张卡片朝向不同，看起来有体积）
      const tang = [-radial[2], 0, radial[0]];
      const roll = rS.range(-1.0, 1.0);
      const side = pts.map((_, k) => v3.norm(rotAxis(tang, [0, 1, 0], roll * smoothstep(1.5, 4, k))));
      let w0 = rS.range(0.14, 0.34) * wK;
      // 图集 uv：横向按物理宽度取列内一段（每张只含 1–3 根柳枝），纵向按弧长取，末端对齐图集下部（柳枝末梢错落）
      let L = 0;
      const acc = [0];
      for (let k = 1; k < pts.length; k++) { L += v3.len(v3.sub(pts[k], pts[k - 1])); acc.push(L); }
      const col = (bunch.col + (rS.chance(0.35) ? 1 : 0)) % 3;
      const cs = 1 / 4;
      let du = Math.min(cs * 0.96, (w0 / COL_W) * cs);
      let u0 = col * cs + cs * 0.02 + rS.random() * (cs * 0.96 - du);
      if (tier) {
        // r9：图集每列 3 个槽（各 0.25 m 宽，一槽一束柳枝，槽间不越界）；卡片按槽取 1–2 束，卡缘落在束间空隙里，
        // 不再从叶片中间竖切（原来卡片两侧是一道道直边，中景读成一面面小旗 / 条纹草）
        const ns = w0 < 0.27 ? 1 : 2, s0 = Math.min(3 - ns, Math.floor((u0 - col * cs) / cs * 3));
        w0 = ns * SLOT_W;
        du = cs * ns / 3; u0 = col * cs + s0 * cs / 3;
      }
      let vEnd = rS.range(0.86, 0.995);
      let vSpan = Math.min(vEnd - 0.004, L / COL_H);
      // r9（tier）：冠顶短帘取图集列的上段（柳枝起点处，枝密叶密）；原来短卡也对齐列的下段，只剩几根稀疏的长枝末梢，冠顶发空。
      // 短帘的下端截断落在下一层短帘后面（层层叠瓦），看不到
      if (tier && dome) { vSpan = Math.min(0.5, L / COL_H); vEnd = vSpan + rS.range(0.006, 0.05); }
      out.push({ pts, side, w0, acc, L, radial, rnd: rS.random(), ao: bunch.ao, u0, u1: u0 + du, v0: vEnd - vSpan, v1: vEnd, dome: dome ? domeW : 1, tier, bid: bunch.id, bp: bunch.p, el: bunch.el });
    }
    return out;
  }
  /** 按弧长贴 uv 的竖向带状卡片；宽度上段略窄（挂点处）、中段最宽、末梢收 */
  function emitStrands(gb, list) {
    for (const s of list) {
      const n = s.pts.length, ids = [];
      for (let k = 0; k < n; k++) {
        const t = s.acc[k] / s.L;
        const p = s.pts[k];
        // 冠顶的“肘”加宽（俯瞰时盖住圆顶，不透地）
        // r9（tier）：卡片在挂点处收成一点（原来起点是一道 0.55 倍宽的平切口，冠顶天际线上露出片状边）
        const w = s.w0 * (k === 0 ? (s.tier ? 0.12 : 0.55) : k === 1 && s.tier ? 0.6 : 0.85 + 0.15 * Math.sin(Math.PI * t)) * (k === n - 1 ? 0.8 : 1) * (k > 0 && k <= 2 ? s.dome : 1);
        const nn = v3.norm(v3.add(v3.mul(bentAt(p), 0.55), v3.add(v3.mul(s.radial, 0.6), [0, 0.2 - 0.15 * t, 0])));
        // 下垂段离开冠体、四面见天：越往下 AO 越亮（原来越往下越暗，整片柳帘发黑）
        const ao = clamp(s.ao * (0.85 + 0.15 * t) + 0.3 * t, s.tier ? 0.4 : 0.12, 1);
        const vv = lerp(s.v0, s.v1, t);
        for (let i = 0; i < 2; i++) {
          const q = v3.mad(p, s.side[k], w * (i === 0 ? -0.5 : 0.5));
          ids.push(gb.v(q[0], q[1], q[2], nn[0], nn[1], nn[2], i === 0 ? s.u0 : s.u1, vv, ao, 0.3 + 0.7 * t, s.rnd, 0.4 + 1.6 * t));
        }
      }
      for (let k = 0; k < n - 1; k++) gb.quad(ids[k * 2], ids[k * 2 + 1], ids[k * 2 + 3], ids[k * 2 + 2]);
    }
  }
  /**
   * r9：骨架整理（不消耗随机数，H、R 不变）。
   * - 细枝（depth ≥ 2）伸出冠面（e > 0.92）的部分截掉（r6：冠外光秃的灰枝），挂在被截掉那段上的子枝整根剔除（原来悬空）；
   * - 重算收细：每根枝从挂点处父枝的粗细起，按保留长度一直收到梢头 1–1.6 cm（原来只收到 40%，梢头是截断的平头）。
   * 返回 [{ pts, rad, depth, T（梢头方向）}]，下标与 branches 对应（剔除的为 null）。
   */
  let _skel = null;
  function skeleton() {
    if (_skel) return _skel;
    const out = [];
    for (let bi = 0; bi < branches.length; bi++) {
      const b = branches[bi];
      if (b.depth === 0) { out.push({ pts: b.pts, rad: b.rad, depth: 0, T: [0, 1, 0] }); continue; }
      const par = out[b.parent];
      if (!par || (b.depth >= 2 && b.at >= par.pts.length)) { out.push(null); continue; }
      let n = b.pts.length;
      if (b.depth >= 2) {
        while (n > 2) {
          const q = b.pts[n - 1];
          const e = Math.hypot((q[0] - cc[0]) / (crownW * 0.5), (q[1] - cc[1]) / (crownH * 0.5), (q[2] - cc[2]) / (crownW * 0.5));
          if (e <= 0.92) break;
          n--;
        }
      }
      const pts = b.pts.slice(0, n);
      const rTip = b.depth === 1 ? 0.016 : b.depth === 2 ? 0.011 : 0.008;
      const rS = Math.max(rTip * 1.5, Math.min(b.rad[0], (par.rad[Math.min(b.at, par.rad.length - 1)] || b.rad[0]) * 0.8));
      let L = 0;
      const acc = [0];
      for (let k = 1; k < n; k++) { L += v3.len(v3.sub(pts[k], pts[k - 1])); acc.push(L); }
      const rad = acc.map((a) => rTip + (rS - rTip) * Math.pow(1 - a / Math.max(1e-6, L), 0.85));
      out.push({ pts, rad, depth: b.depth, T: v3.norm(v3.sub(pts[n - 1], pts[n - 2])) });
    }
    return (_skel = out);
  }
  function emitWood(gb, maxDepth, radials, minR, near = false) {
    const sk = skeleton();
    for (let bi = 0; bi < branches.length; bi++) {
      const b = branches[bi], k = sk[bi];
      if (!k || b.depth > maxDepth || b.rad[0] < minR) continue;
      // r9（LOD0 / 近景精模）：主干顶端封口，主枝从主干里面（下方 0.25 m）长出 —— 原来主干顶是一圈敞口的平切环，主枝细、从环里伸出来
      const full = radials[0] >= 12;
      // L1–L3（只有主干、主枝）沿用原来的枝形与收细，几何逐位不变
      let pts = full ? k.pts : b.pts, rad = full ? k.rad : b.rad;
      if (full && b.depth === 0) {
        // 主干顶收进主枝里（分叉处不再露出一圈台阶）
        rad = rad.slice(); rad[rad.length - 1] *= 0.5; rad[rad.length - 2] *= 0.85;
      }
      if (full && b.depth === 1) {
        const tp = branches[0].pts, tr = branches[0].rad;
        pts = [v3.lerp(tp[tp.length - 1], tp[tp.length - 2], 0.6), ...pts];
        rad = [tr[tr.length - 1] * 0.75, Math.max(rad[0], tr[tr.length - 1] * 0.7), ...rad.slice(1)];
      }
      addTube(gb, pts, rad, {
        radial: radials[Math.min(radials.length - 1, b.depth)], noise: nz, gnarl: b.depth === 0 ? 0.6 : 0.15, twist: 0.4, seed: b.pts.length, cap: b.depth > 0 || full,
        // r9（近景精模）：根颈扩张（bark 的 addTube flare）；主枝枝领
        ...(near && b.depth === 0 ? { flare: { k: 0.55, h: 0.8, lobes: 5, seed: seed % 97 } } : {}),
        ...(near && b.depth === 1 ? { collar: branches[0].rad[branches[0].rad.length - 1] * 0.5 } : {}),
        fol: (t, p) => [b.depth === 0 ? 0.85 : clamp(depthAO(p), 0.35, 1), 0, 0.5, b.depth === 0 ? 0 : clamp(p[1] / H, 0, 1) * 0.5],
      });
    }
  }
  const patch = stripRect(WILLOW.patch, 0.05);
  function emitCore(gb, n, seg, inflate, rC, droop = 0, lift = 0) {
    // 叶团：冠内若干椭球（压暗），远景时再加长成下垂的“帘”
    for (let i = 0; i < n; i++) {
      const d = v3.norm(rC.sphere());
      const dd = [d[0], Math.abs(d[1]) * 0.8 - 0.1, d[2]];
      const c = ell(dd, rC.range(0.25, 0.6));
      const rr = crownW * rC.range(0.11, 0.15) * inflate;
      const ra = rr * (0.8 + droop * 0.9);
      const cy = [c[0], c[1] - droop * rr * 0.7, c[2]];
      addBlob(gb, cy, [0, 1, 0], [1, 0, 0], [0, 0, 1], ra, rr, rr * 0.95, {
        lon: seg[0], lat: seg[1], rect: patch, lump: 0.3, noise: nz, seed: i * 3.1,
        normalFn: (p, nl) => v3.norm(v3.add(v3.mul(nl, 0.55), v3.mul(bentAt(p), 0.6))),
        fol: (p, nl, ph) => [clamp(depthAO(p) * (0.5 + 0.5 * ph) + lift, 0.06, 1), smoothstep(0.5, 1, ph) * (0.5 + lift), rC.random(), 0.4 + 0.4 * (1 - ph)],
      });
    }
  }

  const lods = [];
  // LOD0 的柳丝卡数（r9：冠顶短帘段数少，省下的三角形加了 100 张卡，LOD0 总数仍低于 r8）；近景精模取前 1300 张（同一随机流，前缀相同）
  const NL0 = 1400, NNEAR = 1300;
  { // LOD0
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 3, [12, 7, 5, 4], 0.012);
    const rC = new RNG('w0' + seed);
    // r8：1300 张窄卡片（每张 2–5 根柳枝）成束垂挂，取代 640 条宽带 × 十字交叉（近看像一幅幅黑布帘）；
    // 不再放冠内暗色叶团（柳丝透光后叶团露出来是一个个暗球），冠顶靠贴冠面的“肘”盖住
    emitStrands(card, strands(NL0, rC, 1.0, 5, 1.25, true));
    lods.push({ bark: bark.build(), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD1
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 1, [7, 4], 0.05);
    const rC = new RNG('w1' + seed);
    emitCore(blob, 7, [7, 5], 0.55, rC, 0.15, 0.0);
    emitStrands(card, strands(540, rC, 2.0, 4, 1.8));
    lods.push({ bark: bark.build(), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD2
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 0, [5], 0.1);
    const rC = new RNG('w2' + seed);
    emitCore(blob, 8, [6, 4], 0.8, rC, 0.4, 0.1);
    emitStrands(card, strands(210, rC, 3.0, 3, 2.0));
    lods.push({ bark: bark.build(), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD3
    const bark = new GeoBuilder(), blob = new GeoBuilder();
    emitWood(bark, 0, [4], 0.1);
    emitCore(blob, 7, [5, 4], 1.4, new RNG('w3' + seed), 0.9, 0.3);
    lods.push({ bark: bark.build(), blob: blob.build(), tris: bark.triangles + blob.triangles });
  }
  /**
   * 近景精模（L0 之上的一级，只在近景镜头里树占画面高度近半时由 VegSystem 换上；首次用到时才生成）。
   * r8：与 LOD0 同一组卡片：每张卡片拆成 1–2 根真实的下垂细枝，枝上互生披针形柳叶。换档时冠形不跳。
   * r9：骨架连成一体 ——
   *   ① 各级枝按 skeleton() 收细到梢头 1–1.6 cm，梢头再伸出一根鞭枝（继续外伸、在自重下拱起转垂、收到 1.5 mm），本身就是一条柳丝；
   *   ② 主枝、次级枝上隔 0.3–0.7 m 长出短枝（带叶）和长垂枝；
   *   ③ 每束柳丝从最近的枝上拱出一根引枝（先上拱再转下垂、带叶）连到挂点，柳丝从引枝梢头垂下 —— 不再凭空悬挂。
   */
  function buildNear() {
    const bark = new GeoBuilder(), card = new GeoBuilder();
    const sk = skeleton();
    const parts = {}, tc = () => bark.triangles + card.triangles;   // parts：各部分三角形数（剖析用）
    let t0 = 0;
    emitWood(bark, 3, [14, 9, 6, 5], 0.008, true);
    {
      // 露根：从根颈沿地面向外蜿蜒、没入土中（bark 的 addRoots；与 flare 的板根方位对齐）
      const tp = branches[0].pts, k0 = clamp(0.5 / (tp[tp.length - 1][1] + 0.5) * (tp.length - 1), 0, tp.length - 2);
      const i0 = Math.floor(k0), base = v3.lerp(tp[i0], tp[i0 + 1], k0 - i0);
      addRoots(bark, [base[0], 0, base[2]], r0, { n: 4, seed: seed % 97, len: r0 * 4, radial: 9, noise: nz, phase: (seed % 97) * 2.399, fol: () => [0.6, 0, 0.5, 0] });
    }
    const rC = new RNG('w0' + seed);
    const list = strands(NNEAR, rC, 1.0, 5, 1.25, true);   // 与 LOD0 同一随机流、同一组卡片
    const rN = new RNG('wNear' + seed);
    const yFloor = 0.35;
    // 近景叶片四面见天：AO 下限抬高（冠内柳丝原来压到 0.12，背光面整片发暗橄榄绿）
    const aoN = (p, t) => clamp(0.42 + 0.5 * depthAO(p) + 0.15 * t, 0.42, 1);
    const radialAt = (p) => v3.norm([p[0] - cc[0] + 1e-3, 0, p[2] - cc[2]]);
    /** 自重下垂的枝：从 P 沿 d0 出发，前 arch 比例内逐渐转为竖直向下（拱起再垂），长 len；返回折线 */
    const pendant = (P, d0, len, arch) => {
      const n = clamp(Math.round(len / 0.14), 4, 22);
      const h = len / n, ph = rN.random() * 40;
      const pts = [P];
      let p = P;
      for (let k = 1; k <= n; k++) {
        const s2 = k / n;
        const g = smoothstep(0, arch, s2);
        const d = v3.norm([d0[0] * (1 - g) + 0.12 * nz.noise2(ph, s2 * 3), d0[1] * (1 - g) - g * 1.0, d0[2] * (1 - g) + 0.12 * nz.noise2(ph + 9, s2 * 3)]);
        p = v3.mad(p, d, h);
        if (p[1] < yFloor + 0.15) break;
        pts.push(p);
      }
      return pts;
    };
    const twig = (pts, r0, r1, step, ao0, sw0) => {
      if (pts.length < 2) return;
      const rad = radialAt(pts[pts.length - 1]);
      const fol = (t) => [aoN(pts[0], t) * ao0, 0.3 + 0.7 * t, 0.5, sw0 + (2.0 - sw0) * t];
      addTwigLeaves(bark, card, pts, rad, fol, rN, step, r0, r1);
    };
    // 可挂接的枝节点（depth ≥ 1，保留段）
    const nodes = [];
    for (const k of sk) {
      if (!k || k.depth < 1) continue;
      for (let i = 1; i < k.pts.length; i++) nodes.push({ p: k.pts[i], r: k.rad[i], T: v3.norm(v3.sub(k.pts[i], k.pts[i - 1])) });
    }
    parts.wood = tc() - t0; t0 = tc();
    // 鞭枝、长垂枝的上半段（拱起处）也可挂引枝：柳丝就近从这些垂枝上分出，引枝短
    const addNodes = (pts, r0) => {
      const m = Math.max(1, Math.floor(pts.length * 0.45));
      for (let i = 1; i <= m; i++) nodes.push({ p: pts[i], r: r0 * (1 - 0.5 * i / pts.length), T: v3.norm(v3.sub(pts[i], pts[i - 1])) });
    };
    // ① 梢头鞭枝
    for (const k of sk) {
      if (!k || k.depth < 1) continue;
      const E = k.pts[k.pts.length - 1];
      // 梢头先压平（朝上的枝梢不再继续往天上伸一截光枝），再在自重下转垂
      const hz = radialAt(E);
      const d0 = v3.norm([k.T[0] * 0.6 + hz[0] * 0.5, Math.min(k.T[1], 0.5) * 0.6 + 0.1, k.T[2] * 0.6 + hz[2] * 0.5]);
      const len = Math.min(E[1] - yFloor - 0.2, rN.range(1.4, 3.2) * (k.depth === 1 ? 1.2 : 1));
      if (len < 0.4) continue;
      const pw = pendant(E, d0, len, rN.range(0.12, 0.25));
      twig(pw, k.rad[k.rad.length - 1] * 0.9, 0.0015, 0.05, 1, 0.5);
      addNodes(pw, k.rad[k.rad.length - 1] * 0.9);
    }
    parts.whip = tc() - t0; t0 = tc();
    // ② 枝上短枝与长垂枝（只在 4 cm 以下的枝段）
    for (const k of sk) {
      if (!k || k.depth < 1) continue;
      // 2.5 cm 以下的枝段上直接互生叶（枝不再光秃）
      {
        const sub = [];
        for (let i = 0; i < k.pts.length; i++) if (k.rad[i] < 0.025) sub.push(k.pts[i]);
        if (sub.length >= 2) {
          const fl = (t) => [aoN(sub[0], t), 0.4 + 0.4 * t, 0.5, 0.4 + 0.4 * t];
          addTwigLeaves(null, card, sub, radialAt(sub[sub.length - 1]), fl, rN, 0.06, 0);
        }
      }
      let acc = 0, next = rN.range(0.15, 0.4);
      for (let i = 1; i < k.pts.length; i++) {
        const A = k.pts[i - 1], B = k.pts[i];
        const l = v3.len(v3.sub(B, A));
        while (acc + l >= next) {
          const f = (next - acc) / l;
          const r = lerp(k.rad[i - 1], k.rad[i], f);
          next += r < 0.025 ? rN.range(0.12, 0.3) : rN.range(0.25, 0.6);
          if (r > 0.04) continue;
          const P = v3.lerp(A, B, f), T = v3.norm(v3.sub(B, A));
          const around = rotAxis(perp(T), T, rN.random() * Math.PI * 2);
          const d0 = v3.norm(v3.add(v3.add(v3.mul(around, 0.7), v3.mul(T, 0.45)), [0, 0.35, 0]));
          const P0 = v3.mad(P, around, r * 0.8);
          const long = rN.chance(0.6);
          const len = long ? Math.min(P[1] - yFloor - 0.2, rN.range(0.8, 2.4)) : rN.range(0.15, 0.45);
          if (len < 0.12) continue;
          const pw = pendant(P0, d0, len, long ? rN.range(0.2, 0.35) : 0.9);
          twig(pw, Math.min(0.006, r * 0.5), 0.0015, 0.045, 1, 0.5);
          if (long) addNodes(pw, Math.min(0.006, r * 0.5));
        }
        acc += l;
      }
    }
    parts.spur = tc() - t0; t0 = tc();
    // ③ 引枝 + 柳丝：每束一根引枝从最近的枝节点拱到挂点
    // 引枝网：挂点按离枝远近排序，近的先接；接好的引枝也加入节点表，远处（冠顶）的挂点就近接在前面的引枝上，
    // 一级级分叉长上去（原来冠顶挂点到最近枝条有 4–5 m，一根长弧斜拉过去）
    const cost = (nd, bp) => v3.len(v3.sub(nd.p, bp)) + (nd.r > 0.06 ? 0.6 : 0) + Math.max(0, nd.p[1] - bp[1]) * 0.4;
    const nearest = (bp) => {
      let best = null, bd = 1e9;
      for (const nd of nodes) { const d = cost(nd, bp); if (d < bd) { bd = d; best = nd; } }
      return [best, bd];
    };
    const anchors = [];
    const seen = new Set();
    for (const s of list) { if (!seen.has(s.bid)) { seen.add(s.bid); anchors.push({ bp: s.bp, d: nearest(s.bp)[1] }); } }
    anchors.sort((x, y) => x.d - y.d);
    for (const an of anchors) {
      const bp = an.bp;
      const [best] = nearest(bp);
      if (!best) continue;
      const W = best.p, dl = v3.len(v3.sub(bp, W));
      if (dl < 0.08) continue;
      // 二次 Bézier：中点上抬（先上拱再落到挂点），沿枝的方向略带出
      const C = v3.add(v3.mad(v3.lerp(W, bp, 0.5), best.T, dl * 0.15), [0, 0.22 * dl + 0.05, 0]);
      const n = clamp(Math.round(dl / 0.18), 2, 12);
      const pts = [];
      for (let k = 0; k <= n; k++) {
        const t = k / n, a1 = (1 - t) * (1 - t), b1 = 2 * t * (1 - t), c1 = t * t;
        pts.push([W[0] * a1 + C[0] * b1 + bp[0] * c1, W[1] * a1 + C[1] * b1 + bp[1] * c1, W[2] * a1 + C[2] * b1 + bp[2] * c1]);
      }
      const r0 = clamp(0.003 + 0.004 * dl, 0.0035, Math.min(0.012, best.r * 0.85));
      twig(pts, r0, 0.003, 0.075, 1, 0.4);
      for (let k = 1; k <= n; k++) nodes.push({ p: pts[k], r: lerp(r0, 0.003, k / n), T: v3.norm(v3.sub(pts[k], pts[k - 1])) });
    }
    parts.feed = tc() - t0; t0 = tc();
    for (const s of list) {
      const m = s.pts.length - 1;
      // 一槽（0.25 m）一根；两槽的卡一半拆成两根
      // 冠内深处的柳丝（被外层遮住）七成不出精模
      const deep = s.ao < 0.62 && rN.chance(0.7);
      const nT = deep ? 0 : s.w0 > 0.3 && rN.chance(0.5) ? 2 : 1;
      for (let tw = 0; tw < nT; tw++) {
        const off = nT === 1 ? rN.range(-0.2, 0.2) : lerp(-0.4, 0.4, tw / (nT - 1)) + rN.range(-0.08, 0.08);
        const jx = rN.range(-0.05, 0.05), jz = rN.range(-0.05, 0.05);
        // 有的枝短一截（末梢错落）
        const cut = rN.chance(0.4) ? rN.range(0.55, 0.95) : 1;
        let pts = s.pts.map((p, k) => [p[0] + s.side[k][0] * s.w0 * off + jx * k / m, p[1], p[2] + s.side[k][2] * s.w0 * off + jz * k / m]);
        if (cut < 1) pts = cutPolyline(pts, cut);
        pts.unshift(s.bp);   // 从引枝梢头（束的挂点）长出
        const p0 = s.bp;
        const fol = (t) => [aoN(p0, t) * clamp(0.55 + s.ao * 0.6, 0.7, 1), 0.3 + 0.7 * t, s.rnd, 0.4 + 1.6 * t];
        addTwigLeaves(bark, card, pts, s.radial, fol, rN, 0.054);
      }
    }
    parts.strand = tc() - t0;
    return { bark: bark.build(), card: card.build(), tris: bark.triangles + card.triangles, parts };
  }
  return { H, R, lods, buildNear };
}

// 图集“柳丝幕”的物理尺寸（与 atlas.js willowAtlas 的绘制比例一致）：一列宽 0.75 m、高 6 m；
// r9：每列 3 个槽（SLOT_W = 0.25 m），每槽一束柳枝、槽间留空（willowAtlas 按槽裁切）
const COL_W = 0.75, COL_H = 6.0, SLOT_W = 0.25;
// r9：单片柳叶的色板（willowAtlas 在第 3 列底部 v 0.968–0.998 画了 8 格叶面：基部 → 叶尖渐变、中脉、叶缘略暗）。
// 格序：0–2 向阳黄绿、3–4 中绿、5 嫩黄梢、6–7 叶背灰绿。近景叶片按叶宽 / 叶长贴满一格（不再在密实面上随机取一点，常取到暗底色）。
const LEAF_SW = { u0: 0.75, u1: 1.0, v0: 0.968, v1: 0.998, n: 8 };
const SW_W = [0.17, 0.17, 0.14, 0.13, 0.12, 0.09, 0.1, 0.08];
function leafSwatch(rN, t) {
  let x = rN.random(), i = 0;
  // 末梢多嫩黄
  if (t > 0.75 && rN.chance(0.35)) i = 5;
  else { for (; i < 7 && x > SW_W[i]; i++) x -= SW_W[i]; }
  const w = (LEAF_SW.u1 - LEAF_SW.u0) / LEAF_SW.n;
  const iu = w * 0.12, iv = (LEAF_SW.v1 - LEAF_SW.v0) * 0.06;
  return [LEAF_SW.u0 + i * w + iu, LEAF_SW.v0 + iv, LEAF_SW.u0 + (i + 1) * w - iu, LEAF_SW.v1 - iv];
}

/** 截取折线的前 f（按弧长） */
function cutPolyline(pts, f) {
  let L = 0;
  for (let k = 1; k < pts.length; k++) L += v3.len(v3.sub(pts[k], pts[k - 1]));
  const want = L * f, out = [pts[0]];
  let acc = 0;
  for (let k = 1; k < pts.length; k++) {
    const l = v3.len(v3.sub(pts[k], pts[k - 1]));
    if (acc + l >= want) { out.push(v3.add(pts[k - 1], v3.mul(v3.sub(pts[k], pts[k - 1]), (want - acc) / l))); break; }
    out.push(pts[k]); acc += l;
  }
  return out.length >= 2 ? out : pts.slice(0, 2);
}

/**
 * 一根真实的下垂细枝（2–3 mm 三棱管）+ 枝上互生的披针形柳叶（长 7–12 cm、宽 1–1.6 cm，中脉微折成 V 形），
 * 叶尖朝下、斜向外。step：叶距（m）。fol(t) → aFol（t 为沿枝的弧长比例）。
 */
function addTwigLeaves(bark, card, pts, radial, fol, rN, step, r0 = 0.0032, r1 = 0.0012) {
  const m = pts.length - 1;
  if (r0 > 0) addTube(bark, pts, pts.map((_, k) => lerp(r0, r1, k / m)), { radial: 3, cap: false, seed: 1, fol: (t) => { const f = fol(t); return [clamp(f[0], 0.35, 1), 0, 0.5, f[3]]; } });
  const segL = [];
  let total = 0;
  for (let k = 0; k < m; k++) { const l = v3.len(v3.sub(pts[k + 1], pts[k])); segL.push(l); total += l; }
  let phase = rN.random() * 6.28;
  for (let a = total * rN.range(0.03, 0.1); a < total - 0.02; a += step * rN.range(0.75, 1.25)) {
    let k = 0, acc = 0;
    while (k < m - 1 && acc + segL[k] < a) { acc += segL[k]; k++; }
    const f = clamp((a - acc) / segL[k], 0, 1), t = a / total;
    const P = v3.add(pts[k], v3.mul(v3.sub(pts[k + 1], pts[k]), f));
    const T = v3.norm(v3.sub(pts[k + 1], pts[k]));
    // 互生：叶在细枝周围螺旋排列，偏向外侧（向光）
    phase += 2.4;
    const around = v3.norm(v3.add(rotAxis(perp(T), T, phase), v3.mul(radial, 0.7)));
    const ang = rN.range(0.25, 0.65);
    let dir = v3.norm(v3.add(v3.mul(T, Math.cos(ang)), v3.mul(around, Math.sin(ang))));
    // 枝在“肘”处朝上时，叶仍因自重垂向下（不朝天竖起）
    if (T[1] > -0.6) dir = v3.norm(v3.add(dir, [0, -1.2 * (T[1] + 0.6), 0]));
    const L = rN.range(0.09, 0.145) * (1 - 0.3 * t * t), W = L * rN.range(0.12, 0.15);
    // 叶面绕叶轴随机扭转（±40°），同一枝上的叶受光各不相同
    const wAx = v3.norm(rotAxis(v3.cross(dir, around), dir, rN.range(-0.7, 0.7)));
    const fold = v3.mul(around, W * 0.2);
    const Tp = v3.mad(P, dir, L), mid = v3.mad(P, dir, L * 0.42);
    const mL = v3.add(v3.mad(mid, wAx, W * 0.5), fold), mR = v3.add(v3.mad(mid, wAx, -W * 0.5), fold);
    const n0 = v3.norm(v3.add(v3.mul(around, 0.7), [0, 0.35, 0]));
    const fl = fol(t).slice();
    fl[2] = lerp(fl[2], rN.random(), 0.6);   // 每片叶自己的明暗（材质按 aFol.z 做 ±色差）
    const sw = leafSwatch(rN, t), uc = (sw[0] + sw[2]) * 0.5, vm = lerp(sw[1], sw[3], 0.42);
    const i0 = card.v(P[0], P[1], P[2], n0[0], n0[1], n0[2], uc, sw[1], ...fl);
    const i1 = card.v(mL[0], mL[1], mL[2], n0[0], n0[1], n0[2], sw[0], vm, ...fl);
    const i2 = card.v(Tp[0], Tp[1], Tp[2], n0[0], n0[1], n0[2], uc, sw[3], fl[0], fl[1], fl[2], fl[3] + 0.1);
    const i3 = card.v(mR[0], mR[1], mR[2], n0[0], n0[1], n0[2], sw[2], vm, ...fl);
    card.tri(i0, i1, i2); card.tri(i0, i2, i3);
  }
}

/**
 * 第 8 轮：“近枝压顶”柳枝挂件（给 director / vegsys 在近景镜头 CLOSE_SHOTS 里压在画面上沿用；鸟瞰镜头不要放）。
 * 局部坐标：原点 = 主枝根部（应放在画框外），主枝沿 +X 伸出、先微微上拱再梢头下垂，
 * 沿主枝挂 n 根下垂细枝（长短不一、成束），枝上是真实柳叶。
 *   buildWillowSpray({ seed, length = 3.5 m, drop = 2.2 m, count = 36 }) → { bark, card, tris }（BufferGeometry）
 *   willowSprayObject({ ...同上, pos, yaw（弧度，绕 Y）, roll（弧度，绕主枝）}) → THREE.Group（材质同场景垂柳，可直接 engine.add）
 * 叶距 2.2 cm（近在眼前，比树上的精模密一倍）；三角形约 count × 600（36 处 ≈ 20 k）。
 */
export function buildWillowSpray(o = {}) {
  const seed = o.seed ?? 1, length = o.length ?? 3.5, drop = o.drop ?? 2.2, count = o.count ?? 36;
  const rN = new RNG(`willowSpray:${seed}`);
  const nz = new Simplex(hashString(`willowSprayN:${seed}`));
  const bark = new GeoBuilder(), card = new GeoBuilder();
  // 主枝：根部 4 cm，梢 1 cm；中段微拱，梢头下垂
  const main = [], mr = [];
  const N = 12;
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = length * t;
    main.push([x, 0.35 * Math.sin(Math.PI * t * 0.8) - 0.5 * t * t * t + 0.06 * nz.noise2(t * 3, 1), 0.15 * nz.noise2(t * 2, 5)]);
    mr.push(lerp(0.04, 0.01, t));
  }
  addTube(bark, main, mr, { radial: 7, noise: nz, gnarl: 0.15, twist: 0.3, seed: 3, cap: true, fol: (t) => [0.9, 0, 0.5, 0.3 + 0.5 * t] });
  // 侧出的二级小枝（挂柳丝的“肘”）
  for (let i = 0; i < count; i++) {
    const t = clamp(0.2 + 0.8 * Math.pow((i + rN.random()) / count, 0.8), 0, 1);
    const k = Math.min(N - 1, Math.floor(t * N)), f = t * N - k;
    const P = v3.add(main[k], v3.mul(v3.sub(main[k + 1], main[k]), f));
    const sd = rN.sign();
    const radial = v3.norm([rN.range(0.1, 0.5), 0, sd * rN.range(0.5, 1)]);
    const arcL = rN.range(0.15, 0.45);
    const P1 = v3.add(P, [radial[0] * arcL * 0.6, arcL * 0.25, radial[2] * arcL * 0.6]);
    const P2 = v3.add(P1, [radial[0] * arcL * 0.3, -arcL * 0.4, radial[2] * arcL * 0.3]);
    // 越靠梢越长；同一处成束 1–3 根
    const nb = rN.int(1, 3);
    for (let b = 0; b < nb; b++) {
      const len = drop * rN.range(0.35, 1.0) * (0.55 + 0.45 * t);
      const j = [rN.range(-0.04, 0.04), 0, rN.range(-0.04, 0.04)];
      const pts = [P, v3.add(P1, j), v3.add(P2, j)];
      const ph = rN.random() * 30;
      for (let s = 1; s <= 6; s++) {
        const u = s / 6;
        pts.push([P2[0] + j[0] + 0.06 * nz.noise2(ph, u * 2) + radial[0] * 0.08 * u, P2[1] - len * u, P2[2] + j[2] + 0.06 * nz.noise2(ph + 9, u * 2) + radial[2] * 0.08 * u]);
      }
      const fol = (tt) => [clamp(0.75 + 0.25 * tt, 0, 1), 0.3 + 0.7 * tt, rN.random(), 0.4 + 1.6 * tt];
      addTwigLeaves(bark, card, pts, radial, fol, rN, 0.022, 0.004, 0.0013);
    }
  }
  return { bark: bark.build(), card: card.build(), tris: bark.triangles + card.triangles };
}

export function willowSprayObject(o = {}) {
  const g = buildWillowSpray(o);
  const fm = foliageMaterials('willow', willowAtlas());
  const grp = new THREE.Group();
  grp.name = 'willow-spray';
  const mb = new THREE.Mesh(g.bark, barkMaterial('willow'));
  const mc = new THREE.Mesh(g.card, fm.card);
  mb.customDepthMaterial = windDepthMaterial(false);
  mc.customDepthMaterial = windDepthMaterial(true);
  for (const m of [mb, mc]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; grp.add(m); }
  if (o.pos) grp.position.set(o.pos[0], o.pos[1], o.pos[2]);
  grp.rotation.set(o.roll ?? 0, o.yaw ?? 0, 0, 'YXZ');
  grp.userData.tris = g.tris;
  return grp;
}
