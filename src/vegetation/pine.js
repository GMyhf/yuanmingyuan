// 油松（Pinus tabuliformis）生成器：四十景图里最多的树。苍劲的主干（S 形弯曲、常倾斜），
// 近水平伸展的主枝分成数层，枝端是扁平的“云片”状针叶层（层片状），老树平顶如伞。
//
//   buildPine(seed, style) → { H, R, lods: [{bark, blob, card}, ...] }
//   style: 'old'（老松，平顶，层少而长）| 'tiered'（壮年，层多，塔形渐收）| 'leaning'（斜干，临水/山石旁）
//
// 结构：主干折线 → 每层 1~3 根主枝（中段微垂、梢头上翘）→ 侧枝 → 每个枝梢一片“云片”
// （扁的穹顶形区域，里面布满针叶簇）。各级 LOD 共用同一骨架：
//   LOD0：全部枝条为管 + 每个针叶簇 3 张向上张开的针叶卡 + 每片云片一个暗色扁叶团（遮住穿透）
//   LOD1：主干与主枝 + 每个针叶簇一个扁叶团 + 少量针叶卡        LOD2：主干 + 每片云片一个凹凸扁叶团 + 少量大卡
//   LOD3：主干 + 每片云片一个低面数叶团（更远由 library 换成 billboard）
import { GeoBuilder, v3, perp, rotAxis, clamp, lerp, smoothstep, cellRect, addBlob, addCard, addTube } from './util.js';
import { CON, GRID } from './atlas.js';
import { Simplex } from '../core/noise.js';
import { RNG, hashString } from '../core/rng.js';

export const PINE_STYLES = ['old', 'tiered', 'leaning', 'old', 'tiered', 'old'];

export function buildPine(seed, style = 'old') {
  const rng = new RNG(`pine:${style}:${seed}`);
  const nz = new Simplex(hashString(`pineN:${style}:${seed}`));
  const old = style === 'old', leaning = style === 'leaning';
  const H0 = old ? rng.range(11, 15) : leaning ? rng.range(9, 12) : rng.range(8.5, 11.5);
  const R0 = old ? rng.range(4.6, 6.2) : leaning ? rng.range(4.0, 5.5) : rng.range(3.4, 4.6);
  const leanK = leaning ? rng.range(0.25, 0.4) : old ? rng.range(0.04, 0.14) : rng.range(0.0, 0.07);
  const leanA = rng.range(0, Math.PI * 2);
  const lean = [Math.cos(leanA) * leanK, Math.sin(leanA) * leanK];
  const sAmp = old ? rng.range(0.4, 0.8) : rng.range(0.15, 0.4);
  const sPh = rng.range(0, Math.PI * 2), sDir = rng.range(0, Math.PI * 2);
  const trunkTopY = H0 * (old ? 0.84 : 0.9);
  // 主干中心线：倾斜 + S 形弯曲（斜干在上部回弯，重心回到根部上方附近）
  const axisAt = (y) => {
    const t = clamp(y / trunkTopY, 0, 1.2);
    const back = leaning ? -0.45 * smoothstep(0.55, 1.0, t) * t * trunkTopY : 0;
    const s = sAmp * Math.sin(t * Math.PI * 1.4 + sPh) * smoothstep(0.0, 0.25, t);
    return [lean[0] * (y + back) + Math.cos(sDir) * s + 0.15 * nz.noise2(t * 3, 1.7), y, lean[1] * (y + back) + Math.sin(sDir) * s + 0.15 * nz.noise2(t * 3, 5.1)];
  };
  const r0 = clamp(H0 * 0.028, 0.22, 0.45) * rng.range(0.9, 1.15);

  const branches = []; // { pts, rad, depth }
  const pads = [];     // { c:[x,y,z], r, th, out:[dx,dz], rnd }
  // ---- 主干
  {
    const n = 16, pts = [], rad = [];
    for (let i = 0; i <= n; i++) {
      const y = -0.6 + (trunkTopY + 0.6) * (i / n);
      pts.push(axisAt(y));
      const t = i / n;
      rad.push(r0 * (1.0 - 0.62 * Math.pow(t, 0.8)) * (i === 0 ? 1.3 : 1) * (1 + 0.08 * nz.noise2(t * 6, 3)));
    }
    branches.push({ pts, rad, depth: 0 });
  }
  const trunkR = (y) => r0 * (1.0 - 0.62 * Math.pow(clamp(y / trunkTopY, 0, 1), 0.8));

  // ---- 分层主枝
  const nT = old ? rng.int(3, 5) : rng.int(4, 6);
  const y0 = H0 * (old ? 0.42 : leaning ? 0.38 : 0.28);
  let az = rng.range(0, Math.PI * 2);
  for (let k = 0; k < nT; k++) {
    const t = nT === 1 ? 1 : k / (nT - 1);
    const y = lerp(y0, trunkTopY * 0.96, t) + rng.range(-0.3, 0.3);
    const nl = old ? rng.int(1, 3) : rng.int(2, 3);
    for (let j = 0; j < nl; j++) {
      az += 2.39996 + rng.range(-0.4, 0.4); // 黄金角错开
      // 层长：老松上层也长（平顶）；壮年塔形向上渐短；斜干树朝倾斜方向的枝更长
      let L = R0 * (old ? lerp(0.85, 0.7, t) : lerp(1.0, 0.4, t)) * rng.range(0.6, 1.15);
      if (leaning) L *= 1 + 0.35 * Math.cos(az - leanA);
      const pitch = (old ? rng.range(-0.08, 0.18) : rng.range(0.05, 0.3)) + (t > 0.85 ? 0.25 : 0);
      const sag = rng.range(0.08, 0.2);
      const start = axisAt(y);
      const dir = [Math.cos(az), 0, Math.sin(az)];
      const n = clamp(Math.round(L / 0.45), 5, 14), pts = [], rad = [];
      const rb = Math.max(0.05, trunkR(y) * rng.range(0.45, 0.6));
      for (let i = 0; i <= n; i++) {
        const s = i / n;
        const wob = 0.25 * nz.noise2(s * 3 + k * 7, j * 3.3);
        const p = [
          start[0] + dir[0] * s * L - dir[2] * wob,
          start[1] + (pitch * s - sag * Math.sin(Math.PI * s) + 0.18 * s * s) * L,
          start[2] + dir[2] * s * L + dir[0] * wob,
        ];
        pts.push(p);
        rad.push(rb * (1 - 0.75 * s));
      }
      branches.push({ pts, rad, depth: 1 });
      const tip = pts[n];
      // 枝梢的主云片
      const pr = clamp(L * rng.range(0.42, 0.55), 1.0, 3.0);
      pads.push({ c: [tip[0], tip[1] + 0.15, tip[2]], r: pr, out: [dir[0], dir[2]], rnd: rng.random() });
      // 侧枝 + 侧云片（主枝外 2/3）
      const ns = L > 2.2 ? rng.int(1, 3) : rng.int(0, 1);
      for (let q = 0; q < ns; q++) {
        const s = rng.range(0.4, 0.75);
        const bi = Math.round(s * n);
        const b0 = pts[bi];
        const side = rng.sign();
        const sa = az + side * rng.range(0.6, 1.1);
        const sd = [Math.cos(sa), 0, Math.sin(sa)];
        const sl = L * rng.range(0.3, 0.45);
        const sp = [b0], sr = [rad[bi] * 0.6];
        for (let i = 1; i <= 4; i++) {
          const u = i / 4;
          sp.push([b0[0] + sd[0] * sl * u, b0[1] + sl * (0.12 * u + 0.1 * u * u), b0[2] + sd[2] * sl * u]);
          sr.push(rad[bi] * 0.6 * (1 - 0.7 * u));
        }
        branches.push({ pts: sp, rad: sr, depth: 2 });
        const e = sp[4];
        pads.push({ c: [e[0], e[1] + 0.12, e[2]], r: clamp(pr * rng.range(0.55, 0.8), 0.8, 2.2), out: [sd[0], sd[2]], rnd: rng.random() });
      }
    }
  }
  // 树顶云片（老松：宽而平的伞顶；壮年：较小的尖顶）
  {
    const top = axisAt(trunkTopY);
    const n = 4, pts = [], rad = [];
    const ht = old ? 0.8 : 1.4;
    for (let i = 0; i <= n; i++) { const p = axisAt(trunkTopY + ht * i / n); pts.push(p); rad.push(trunkR(trunkTopY) * (1 - 0.7 * i / n)); }
    branches.push({ pts, rad, depth: 1 });
    pads.push({ c: [pts[n][0], pts[n][1] + 0.1, pts[n][2]], r: old ? R0 * rng.range(0.42, 0.55) : rng.range(1.1, 1.6), out: [0, 0], rnd: rng.random(), top: true });
    void top;
  }

  // ---- 云片 → 针叶簇
  const clusters = []; // { p, r, pad, rnd, up }
  for (const pd of pads) {
    const area = Math.PI * pd.r * pd.r;
    const n = clamp(Math.round(area / 0.55), 4, 40);
    for (let i = 0; i < n; i++) {
      // 圆盘内（略向外偏）的点；高度呈穹顶（中间高、边缘低），云片厚 ~0.5–0.8 m
      const [dx, dz] = rng.disk();
      const q = Math.hypot(dx, dz);
      const ox = dx * pd.r + pd.out[0] * pd.r * 0.15, oz = dz * pd.r + pd.out[1] * pd.r * 0.15;
      const dome = (1 - q * q) * pd.r * 0.22 + rng.range(-0.12, 0.12);
      clusters.push({ p: [pd.c[0] + ox, pd.c[1] + dome, pd.c[2] + oz], r: rng.range(0.42, 0.62), pad: pd, q, rnd: rng.random() });
    }
  }

  // 整体尺寸
  let H = 0, R = 0;
  for (const c of clusters) { H = Math.max(H, c.p[1] + c.r * 0.8); R = Math.max(R, Math.hypot(c.p[0], c.p[2]) + c.r); }
  const crownC = [0, H * 0.7, 0];
  // 弯曲法线：云片法线（向上 + 外）与整冠法线混合
  const padN = (pd, p) => {
    const d = [(p[0] - pd.c[0]) / pd.r, (p[1] - pd.c[1]) / (pd.r * 0.35) + 0.6, (p[2] - pd.c[2]) / pd.r];
    return v3.norm(d);
  };
  const bentAt = (p, pd) => {
    const g = v3.norm([(p[0] - crownC[0]) / Math.max(1, R), (p[1] - crownC[1]) / Math.max(1, H * 0.5) + 0.3, (p[2] - crownC[2]) / Math.max(1, R)]);
    return pd ? v3.norm(v3.add(v3.mul(padN(pd, p), 0.65), v3.mul(g, 0.5))) : g;
  };
  // 云片内的明暗：上表面亮、下表面暗；靠树干（内侧）更暗
  const padAO = (pd, p) => {
    const up = clamp((p[1] - pd.c[1]) / (pd.r * 0.3) * 0.5 + 0.5, 0, 1);
    const inner = clamp(Math.hypot(p[0], p[2]) / Math.max(1, R), 0, 1);
    return clamp((0.3 + 0.7 * up) * (0.6 + 0.4 * inner), 0.08, 1);
  };
  const sway = (p) => clamp(Math.hypot(p[0], p[2]) / Math.max(1, R) * 0.7 + p[1] / H * 0.35, 0, 1.1);
  const patch = cellRect(CON.pinePatch, GRID, 0.08);

  function emitWood(gb, maxDepth, radials, minR) {
    for (const b of branches) {
      if (b.depth > maxDepth || b.rad[0] < minR) continue;
      const radial = radials[Math.min(radials.length - 1, b.depth)];
      const step = radials[0] <= 5 && b.pts.length > 6 ? 2 : 1;
      const pts = [], rad = [];
      for (let i = 0; i < b.pts.length; i += step) { pts.push(b.pts[i]); rad.push(b.rad[i]); }
      if (pts[pts.length - 1] !== b.pts[b.pts.length - 1]) { pts.push(b.pts[b.pts.length - 1]); rad.push(b.rad[b.rad.length - 1]); }
      addTube(gb, pts, rad, {
        radial, rect: patch, noise: nz, gnarl: b.depth === 0 ? 0.35 : 0.12, twist: 0.25, seed: b.pts.length + b.depth,
        cap: b.depth > 0,
        fol: (t, p) => [b.depth === 0 ? 0.85 - 0.35 * smoothstep(trunkTopY * 0.6, trunkTopY, p[1]) : 0.5, 0, 0.5, b.depth === 0 ? 0 : sway(p) * 0.6],
      });
    }
  }
  function emitCards(gb, rC, per, sizeK, keep) {
    for (const c of clusters) {
      if (keep < 1 && !rC.chance(keep)) continue;
      const n = per + (rC.chance(0.35) ? 1 : 0);
      const bn = bentAt(c.p, c.pad);
      for (let i = 0; i < n; i++) {
        // 针叶簇向上 + 向外张开（油松枝梢的针叶指向天空）
        const up = v3.norm([bn[0] * 0.9 + rC.range(-0.6, 0.6), 0.65 + rC.range(0, 0.4), bn[2] * 0.9 + rC.range(-0.6, 0.6)]);
        const side = rotAxis(perp(up), up, rC.random() * Math.PI * 2);
        const sz = c.r * rC.range(1.25, 1.7) * sizeK;
        const o = v3.mad(v3.mad(c.p, up, -sz * 0.75), [rC.range(-1, 1), 0, rC.range(-1, 1)], c.r * 0.35);
        const rect = cellRect(CON.pine[Math.floor(rC.random() * CON.pine.length)], GRID, 0.0);
        const ao0 = padAO(c.pad, c.p);
        addCard(gb, o, up, side, sz * 0.95, sz, rect,
          (p) => v3.norm(v3.add(v3.mul(bentAt(p, c.pad), 0.8), v3.mul(up, 0.25))),
          (p, t) => [clamp(ao0 * (0.55 + 0.45 * t), 0.06, 1), t * smoothstep(0.35, 0.9, ao0), c.rnd, sway(p)],
          rC.range(0.0, 0.15), rC.chance(0.5));
      }
    }
  }
  function emitPadBlob(gb, pd, seg, rk, hk, lump, rnd, dy = 0) {
    const ax = [0, 1, 0], b1 = perp(ax), b2 = v3.cross(ax, b1);
    const c = [pd.c[0] + pd.out[0] * pd.r * 0.12, pd.c[1] + pd.r * 0.06 + dy * pd.r, pd.c[2] + pd.out[1] * pd.r * 0.12];
    addBlob(gb, c, ax, b1, b2, pd.r * hk, pd.r * rk, pd.r * rk * 0.95, {
      lon: seg[0], lat: seg[1], rect: patch, pointy: 0, lump, noise: nz, seed: rnd * 9,
      normalFn: (p, nl) => v3.norm(v3.add(v3.mul(nl, 0.55), v3.mul(bentAt(p, pd), 0.6))),
      fol: (p, nl, ph) => [clamp(padAO(pd, p) * (0.55 + 0.45 * ph), 0.06, 1), smoothstep(0.55, 1, ph) * 0.8, rnd, sway(p)],
    });
  }
  function emitClusterBlobs(gb, seg, inflate, keep, rC) {
    for (const c of clusters) {
      if (keep < 1 && !rC.chance(keep)) continue;
      const ax = [0, 1, 0], b1 = perp(ax), b2 = v3.cross(ax, b1);
      addBlob(gb, c.p, ax, b1, b2, c.r * inflate * 0.6, c.r * inflate, c.r * inflate * 0.9, {
        lon: seg[0], lat: seg[1], rect: patch, pointy: 0, lump: 0.25, noise: nz, seed: c.rnd * 7,
        normalFn: (p, nl) => v3.norm(v3.add(v3.mul(nl, 0.6), v3.mul(bentAt(p, c.pad), 0.55))),
        fol: (p, nl, ph) => [clamp(padAO(c.pad, p) * (0.5 + 0.5 * ph), 0.06, 1), smoothstep(0.5, 1, ph) * smoothstep(0.3, 0.9, padAO(c.pad, p)), c.rnd, sway(p)],
      });
    }
  }

  const lods = [];
  { // LOD0
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 2, [12, 7, 5], 0.01);
    for (const pd of pads) emitPadBlob(blob, pd, [9, 5], 0.68, 0.2, 0.25, pd.rnd, -0.12);
    emitCards(card, new RNG('pc0' + seed + style), 4, 1.1, 1);
    lods.push({ bark: bark.build(), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD1
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 1, [7, 4], 0.04);
    const rC = new RNG('pc1' + seed + style);
    // r2：云片不再是一张光滑扁盘——收小的暗色底盘 + 大部分针叶簇各自鼓起的小团，边缘起伏成"云头"
    for (const pd of pads) emitPadBlob(blob, pd, [8, 4], 0.74, 0.34, 0.45, pd.rnd, -0.1);
    // r6（perf 请求 + 4K 质感）：L1 原来 80% 针叶簇各鼓一个 [5,3] 小团，三角形比 L0 还多，且 4K 中景读成光滑"菜花"。
    // 改为少量 [4,3] 小团撑起云头 + 每簇约 2 张针叶卡（2 三角形/张）给出针叶质感，总量约降 1/3
    emitClusterBlobs(blob, [4, 3], 1.0, 0.35, rC);
    emitCards(card, rC, 2, 1.15, 0.8);
    lods.push({ bark: bark.build(), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD2
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 1, [5, 3], 0.06);
    const rC2 = new RNG('pc2' + seed + style);
    for (const pd of pads) emitPadBlob(blob, pd, [7, 4], 0.88, 0.38, 0.55, pd.rnd, -0.04);
    emitClusterBlobs(blob, [4, 3], 1.3, 0.38, rC2);
    emitCards(card, rC2, 1, 1.7, 0.3);
    lods.push({ bark: bark.build(), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD3
    const bark = new GeoBuilder(), blob = new GeoBuilder();
    emitWood(bark, 0, [4], 0.1);
    for (const pd of pads) if (pd.r > 1.0 || pd.top) emitPadBlob(blob, pd, [5, 3], 1.1, 0.34, 0.3, pd.rnd);
    lods.push({ bark: bark.build(), blob: blob.build(), tris: bark.triangles + blob.triangles });
  }
  return { H, R, lods, pads: pads.length, clusters: clusters.length };
}
