// 垂柳（Salix babylonica）生成器：水边主角。粗短而略扭的主干（常向水面倾斜），
// 3~5 根斜上的主枝撑出圆顶，从枝梢与冠面垂下成百条细长柳丝（嫩黄绿），随风轻摆。
//
//   buildWillow(seed) → { H, R, lods: [{bark, blob, card}, ...] }
//   几何的局部 +X 为倾斜方向：scatter 用 yaw 把它转向水面。
//
// 柳丝 = 竖向带状卡片（多段折线，顶端挂在枝上，先外拱再下垂），贴垂柳图集的竖条纹理；
// aFol.w（摆动权重）沿柳丝从 0.5 增到 ~2，风摆幅度 ∝ w²，末梢摆得最多。
//   LOD0：全部枝条 + ~220 条柳丝（十字交叉两片）+ 暗色内部叶团
//   LOD1：主干主枝 + ~110 条单片柳丝 + 叶团     LOD2：主干 + ~45 条宽柳丝 + 叶团
//   LOD3：主干 + 6 个下垂的长叶团（更远由 library 换成 billboard）
import { GeoBuilder, v3, perp, rotAxis, clamp, lerp, smoothstep, addBlob, addTube } from './util.js';
import { WILLOW, stripRect } from './atlas.js';
import { Simplex } from '../core/noise.js';
import { RNG, hashString } from '../core/rng.js';

/** 沿折线的带状卡片：pts 中心线，side 每点的宽度方向（单位），w 每点宽度 */
function addRibbon(gb, pts, side, w, rect, normalFn, folFn) {
  const n = pts.length, ids = [];
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1);
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -0.5 : 0.5;
      const p = v3.mad(pts[k], side[k], w[k] * s);
      const nn = normalFn(p, t);
      const f = folFn(p, t);
      ids.push(gb.v(p[0], p[1], p[2], nn[0], nn[1], nn[2], i === 0 ? rect[0] : rect[2], lerp(rect[1], rect[3], t), f[0], f[1], f[2], f[3]));
    }
  }
  for (let k = 0; k < n - 1; k++) gb.quad(ids[k * 2], ids[k * 2 + 1], ids[k * 2 + 3], ids[k * 2 + 2]);
}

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
  const grow = (start, dir, len, r, depth) => {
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
    branches.push({ pts, rad, depth });
    if (depth >= 3) return;
    const nk = depth === 1 ? rng.int(3, 5) : rng.int(2, 4);
    for (let k = 0; k < nk; k++) {
      const t = lerp(0.35, 0.95, (k + rng.random() * 0.6) / nk);
      const idx = clamp(Math.round(t * n), 1, n);
      const pd = v3.norm(v3.sub(pts[idx], pts[idx - 1]));
      let cd = rotAxis(pd, rotAxis(perp(pd), pd, rng.random() * Math.PI * 2), rng.range(0.45, 0.9));
      cd = v3.norm([cd[0], cd[1] * 0.6 + 0.15, cd[2]]);
      grow(pts[idx], cd, len * rng.range(0.5, 0.68), rad[idx] * rng.range(0.5, 0.65), depth + 1);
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

  /** 选 n 个挂点（枝梢优先），生成柳丝中心线 */
  function strands(n, rS, wK) {
    const out = [];
    const pool = tips.concat(shell);
    const rx = crownW * 0.5, ry = crownH * 0.5;
    for (let i = 0; i < n; i++) {
      const a = rS.chance(0.55) && tips.length ? tips[Math.floor(rS.random() * tips.length)] : pool[Math.floor(rS.random() * pool.length)];
      const o = v3.add(a.p, [rS.range(-0.3, 0.3), rS.range(-0.15, 0.15), rS.range(-0.3, 0.3)]);
      // 挂点在冠面上的方向与“深度”（k < 1 在冠内）
      const q = [(o[0] - cc[0]) / rx, (o[1] - cc[1]) / ry, (o[2] - cc[2]) / rx];
      const k0 = clamp(v3.len(q), 0.55, 1.05);
      let d = v3.norm(q);
      const radial = v3.norm([d[0] + 1e-3, 0, d[2]]);
      let el = Math.asin(clamp(d[1], -1, 1));
      // 第一段：贴着冠面顺经线向外下方拱出（覆盖圆顶），最多 ~2.4 m
      const arcLen = rS.range(1.2, 2.4);
      const m1 = 3, m2 = 6, pts = [];
      const kk = k0 * rS.range(1.0, 1.08);
      for (let k = 0; k <= m1; k++) {
        const e = el - (arcLen / Math.max(rx, ry)) * (k / m1);
        const ce = Math.cos(Math.max(e, -0.25)), se = Math.sin(Math.max(e, -0.25));
        pts.push([cc[0] + radial[0] * ce * rx * kk, cc[1] + se * ry * kk + (k === 0 ? 0 : 0.12), cc[2] + radial[2] * ce * rx * kk]);
      }
      // 第二段：自拱端垂下；外圈垂得长（离地 0.6–2 m），冠顶内侧的短
      const e0 = pts[m1];
      const rd = Math.hypot(e0[0] - cc[0], e0[2] - cc[2]) / rx;
      const yEnd = Math.max(0.5, lerp(e0[1] - rS.range(1.2, 2.6), rS.range(0.6, 2.2), smoothstep(0.55, 0.95, rd) * rS.range(0.7, 1.0)));
      const len = Math.max(0.8, e0[1] - yEnd);
      const drift = rS.range(0.05, 0.18) * len;
      for (let k = 1; k <= m2; k++) {
        const s2 = k / m2;
        pts.push([
          e0[0] + radial[0] * drift * s2 * s2 + 0.1 * nz.noise2(i * 1.7, s2 * 3),
          e0[1] - len * s2,
          e0[2] + radial[2] * drift * s2 * s2 + 0.1 * nz.noise2(i * 2.3 + 9, s2 * 3),
        ]);
      }
      const m = pts.length - 1;
      const tang = [-radial[2], 0, radial[0]];
      const roll = rS.range(-0.5, 0.5);
      const side = pts.map(() => v3.norm(rotAxis(tang, [0, 1, 0], roll)));
      const w0 = rS.range(0.5, 0.8) * wK;
      const w = pts.map((_, k) => w0 * (0.8 + 0.3 * Math.sin(Math.PI * k / m)) * (k === m ? 0.7 : 1));
      out.push({ pts, side, w, radial, rnd: rS.random(), ao: depthAO(o), col: WILLOW.strands[Math.floor(rS.random() * 3)] });
    }
    return out;
  }
  function emitStrands(gb, list, cross) {
    for (const s of list) {
      const rect = stripRect(s.col, 0.02);
      const nf = (p, t) => v3.norm(v3.add(v3.mul(bentAt(p), 0.55), v3.add(v3.mul(s.radial, 0.6), [0, 0.15 - 0.2 * t, 0])));
      const ff = (p, t) => [clamp(s.ao * (0.75 + 0.25 * (1 - t)), 0.08, 1), 0.35 + 0.65 * t, s.rnd, 0.5 + 1.5 * t];
      addRibbon(gb, s.pts, s.side, s.w, rect, nf, ff);
      if (cross) addRibbon(gb, s.pts, s.pts.map(() => s.radial), s.w.map((x) => x * 0.75), stripRect(WILLOW.strands[(s.col + 1) % 3], 0.02), nf, ff);
    }
  }
  function emitWood(gb, maxDepth, radials, minR) {
    for (const b of branches) {
      if (b.depth > maxDepth || b.rad[0] < minR) continue;
      // r6：细枝伸出冠面（柳丝挂不到）的部分截掉，否则近景冠外戳出一根根光秃的灰枝
      let pts = b.pts, rad = b.rad;
      if (b.depth >= 2) {
        let n = pts.length;
        while (n > 2) {
          const q = pts[n - 1];
          const e = Math.hypot((q[0] - cc[0]) / (crownW * 0.5), (q[1] - cc[1]) / (crownH * 0.5), (q[2] - cc[2]) / (crownW * 0.5));
          if (e <= 0.92) break;
          n--;
        }
        if (n < pts.length) { pts = pts.slice(0, n); rad = rad.slice(0, n); }
      }
      addTube(gb, pts, rad, {
        radial: radials[Math.min(radials.length - 1, b.depth)], noise: nz, gnarl: b.depth === 0 ? 0.6 : 0.15, twist: 0.4, seed: b.pts.length, cap: b.depth > 0,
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
  { // LOD0
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 3, [12, 7, 5, 4], 0.012);
    const rC = new RNG('w0' + seed);
    emitCore(blob, 6, [8, 6], 0.5, rC);
    // r2：柳丝更多、更窄（每条只代表几根下垂枝），近看不再像一幅幅布帘
    emitStrands(card, strands(640, rC, 0.62), true);
    lods.push({ bark: bark.build(), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD1
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 1, [7, 4], 0.05);
    const rC = new RNG('w1' + seed);
    // r2：中景不再靠大叶团撑体积（像水母），而是更多、更宽的柳丝成层垂挂；叶团缩小、压暗，只遮内部空洞
    emitCore(blob, 7, [7, 5], 0.6, rC, 0.15, 0.0);
    const s1 = strands(300, rC, 1.35);
    emitStrands(card, s1.slice(0, 120), true);
    emitStrands(card, s1.slice(120), false);
    lods.push({ bark: bark.build(), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD2
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 0, [5], 0.1);
    const rC = new RNG('w2' + seed);
    emitCore(blob, 8, [6, 4], 0.8, rC, 0.4, 0.1);
    emitStrands(card, strands(150, rC, 2.0), false);
    lods.push({ bark: bark.build(), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD3
    const bark = new GeoBuilder(), blob = new GeoBuilder();
    emitWood(bark, 0, [4], 0.1);
    emitCore(blob, 7, [5, 4], 1.4, new RNG('w3' + seed), 0.9, 0.3);
    lods.push({ bark: bark.build(), blob: blob.build(), tris: bark.triangles + blob.triangles });
  }
  /**
   * 第 7 轮：近景精模（L0 之上的一级，只在近景镜头 12 起、树占画面高度近半时由 VegSystem 换上；首次用到时才生成）。
   * 每条柳丝拆成 2 根真实的下垂细枝（2–3 mm 粗的三棱管），枝上每 4–5 cm 互生一片披针形柳叶（长 9–13 cm、宽 1.2–1.7 cm，
   * 中脉微折成 V 形），叶尖朝下、斜向外。与 LOD0 用同一组挂点和柳丝中心线，换档时冠形不跳。
   */
  function buildNear() {
    const bark = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 3, [14, 9, 6, 5], 0.008);
    const rC = new RNG('w0' + seed);
    emitCore(new GeoBuilder(), 6, [8, 6], 0.5, rC);   // 只为与 LOD0 同步随机流；近景不要冠内暗色叶团（近看是一个个暗球）
    const list = strands(640, rC, 0.62);
    const rN = new RNG('wNear' + seed);
    const pr = stripRect(WILLOW.patch, 0.08);
    const tmp = [0, 0, 0];
    for (const s of list) {
      const m = s.pts.length - 1;
      const nf = (p, t) => v3.norm(v3.add(v3.mul(bentAt(p), 0.5), v3.add(v3.mul(s.radial, 0.6), [0, 0.15 - 0.2 * t, 0])));
      for (let tw = 0; tw < 2; tw++) {
        const off = (tw ? 0.28 : -0.28) * rN.range(0.6, 1.2);
        const jx = rN.range(-0.04, 0.04), jz = rN.range(-0.04, 0.04);
        const pts = s.pts.map((p, k) => [p[0] + s.side[k][0] * s.w[k] * off + jx * k / m, p[1], p[2] + s.side[k][2] * s.w[k] * off + jz * k / m]);
        // 细枝：上段略粗，末梢收细
        addTube(bark, pts, pts.map((_, k) => lerp(0.0032, 0.0012, k / m)), {
          radial: 3, cap: false, seed: tw,
          fol: (t) => [clamp(s.ao, 0.35, 1), 0, 0.5, 0.5 + 1.5 * t],
        });
        // 沿弧长取叶位
        const segL = [];
        let total = 0;
        for (let k = 0; k < m; k++) { const l = v3.len(v3.sub(pts[k + 1], pts[k])); segL.push(l); total += l; }
        const step = rN.range(0.04, 0.05);
        let side = rN.chance(0.5) ? 1 : -1, phase = rN.random() * 6.28;
        for (let a = total * rN.range(0.06, 0.14); a < total - 0.03; a += step * rN.range(0.8, 1.2)) {
          let k = 0, acc = 0;
          while (k < m - 1 && acc + segL[k] < a) { acc += segL[k]; k++; }
          const f = clamp((a - acc) / segL[k], 0, 1), t = (k + f) / m;
          const P = v3.add(pts[k], v3.mul(v3.sub(pts[k + 1], pts[k]), f));
          const T = v3.norm(v3.sub(pts[k + 1], pts[k]));
          // 互生：叶在细枝周围螺旋排列，偏向外侧（向光）
          phase += 2.4; side = -side;
          const around = v3.norm(v3.add(rotAxis(perp(T), T, phase), v3.mul(s.radial, 0.8)));
          const ang = rN.range(0.35, 0.75);
          const dir = v3.norm(v3.add(v3.mul(T, Math.cos(ang)), v3.mul(around, Math.sin(ang))));
          const L = rN.range(0.09, 0.13) * (0.75 + 0.25 * Math.min(1, t * 3)), W = L * rN.range(0.12, 0.15);
          const wAx = v3.norm(v3.cross(dir, around));
          const fold = v3.mul(around, W * 0.18);
          const B = P, Tp = v3.mad(P, dir, L);
          const mid = v3.mad(P, dir, L * 0.42);
          const mL = v3.add(v3.mad(mid, wAx, W * 0.5), fold), mR = v3.add(v3.mad(mid, wAx, -W * 0.5), fold);
          const n0 = nf(P, t);
          const fl = [clamp(s.ao * (0.75 + 0.25 * (1 - t)), 0.08, 1), 0.35 + 0.65 * t, s.rnd, 0.5 + 1.5 * t];
          const u0 = lerp(pr[0], pr[2], rN.random()), vv = lerp(pr[1], pr[3], rN.random());
          const du = (pr[2] - pr[0]) * 0.04;
          const i0 = card.v(B[0], B[1], B[2], n0[0], n0[1], n0[2], u0, vv, ...fl);
          const i1 = card.v(mL[0], mL[1], mL[2], n0[0], n0[1], n0[2], u0 + du, vv + du, ...fl);
          const i2 = card.v(Tp[0], Tp[1], Tp[2], n0[0], n0[1], n0[2], u0, vv + 2 * du, fl[0], fl[1], fl[2], fl[3] + 0.1);
          const i3 = card.v(mR[0], mR[1], mR[2], n0[0], n0[1], n0[2], u0 - du, vv + du, ...fl);
          card.tri(i0, i1, i2); card.tri(i0, i2, i3);
          tmp[0] = 0;
        }
      }
    }
    return { bark: bark.build(), card: card.build(), tris: bark.triangles + card.triangles };
  }
  return { H, R, lods, buildNear };
}
