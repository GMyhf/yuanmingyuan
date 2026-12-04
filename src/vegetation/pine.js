// 油松（Pinus tabuliformis）生成器：四十景图里最多的树。苍劲的主干（S 形弯曲、常倾斜），
// 近水平伸展的主枝分成数层，枝端是扁平的“云片”状针叶层（层片状），老树平顶如伞。
//
//   buildPine(seed, style) → { H, R, lods: [{bark, blob, card}, ...] }
//   style: 'old'（老松，平顶，层少而长）| 'tiered'（壮年，层多，塔形渐收）| 'leaning'（斜干，临水/山石旁）
//
// 结构：主干折线 → 每层 1~3 根主枝（中段微垂、梢头上翘）→ 侧枝 → 每个枝梢一片“云片”
// （扁的穹顶形区域，里面布满针叶簇）。各级 LOD 共用同一骨架：
//   LOD0：全部枝条为管 + 每个针叶簇约 6 张平面针叶卡（平展卡 + 外缘立卡），不要叶团（r8）
//   LOD1：主干与主枝 + 每片云片一个压低的扁底盘 + 每簇约 3 张针叶卡（r8）   LOD2：主干 + 凹凸扁叶团 + 少量大立卡
//   LOD3：主干 + 每片云片一个低面数叶团（更远由 library 换成 billboard）
import { GeoBuilder, v3, perp, rotAxis, clamp, lerp, smoothstep, cellRect, addBlob, addCard, addTube } from './util.js';
import { CON, GRID } from './atlas.js';
import { Simplex } from '../core/noise.js';
import { RNG, hashString } from '../core/rng.js';

// r8：油松树皮尺度。树皮着色器（materials/foliage.js BARK.pine，scale [5.0, 2.6] /m）按 aAux（米）出块，
// 一块约 20 × 38 cm，人眼高度近看像龟背 / 泥裂。油松老干的鳞状块片实际约 6–12 cm 宽、10–20 cm 高：
// 只在油松的树皮几何上把 aAux 放大（环向 ×2.4、纵向 ×1.5 → 块片约 8 × 25 cm，纵向拉长、沿纵裂排列），
// 着色器与其它树种不动。
const BARK_UV = [2.4, 1.5];
function barkScale(g) {
  const a = g.getAttribute('aAux');
  for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * BARK_UV[0], a.getY(i) * BARK_UV[1]);
  return g;
}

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
  // r8：针叶卡重做。r7 的卡片全部竖立、上段弯折，卡底埋在簇心、上半截伸出云片顶面，人眼高度以天空为背景时
  // 只剩一个个孤立的针簇剪影；"黑色碎三角"的根因是卡片 uv 越界采到邻格（见下方 rect 的注释），另外弯折卡上下两段
  // 面法线不同，掠射淡出（foliage.js uCardFade 按逐三角形面法线）只溶掉其中一段。现在：
  //   ① 全部平面卡（bend = 0），整张卡一起淡入淡出；
  //   ② 两类卡：“平展卡”沿云片径向向外平伸、略上翘（卡面朝上——鸟瞰与平视都读成层片状的针叶面），
  //      “立卡”只在云片外缘、向外上方斜出（平视时云片边缘是一圈参差的针尖，而不是光滑的叶团轮廓）；
  //   ③ 卡片收在云片包络里：立卡最多高出簇心 0.34 卡高，平展卡伸出云片边缘约半张卡。
  const _Y = [0, 1, 0];
  // upK：立卡比例的下限（LOD2 全用立卡：鸟瞰 / 中远景时竖着的针叶簇撑起云片的体量与参差轮廓）
  function emitCards(gb, rC, per, sizeK, keep, upK = 0) {
    for (const c of clusters) {
      if (keep < 1 && !rC.chance(keep)) continue;
      const pd = c.pad;
      const n = per + (rC.chance(0.35) ? 1 : 0);
      let rad = [c.p[0] - pd.c[0], 0, c.p[2] - pd.c[2]];
      const rl = Math.hypot(rad[0], rad[2]);
      rad = rl > 0.05 * pd.r ? [rad[0] / rl, 0, rad[2] / rl] : v3.norm([pd.out[0] + 1e-3, 0, pd.out[1]]);
      const rim = smoothstep(0.4, 0.9, c.q);
      const ao0 = padAO(pd, c.p);
      for (let i = 0; i < n; i++) {
        const upright = upK >= 1 || (i % 2 === 1 && rC.chance(0.35 + 0.6 * rim));
        let g, side;
        if (!upright) {
          // 平展卡：径向偏转 ±50°，上翘 20–45°；卡面绕生长方向小幅滚转
          const h = rotAxis(rad, _Y, rC.range(-0.9, 0.9));
          g = v3.norm(v3.mad(h, _Y, Math.tan(rC.range(0.35, 0.8))));
          side = rotAxis(v3.norm(v3.cross(_Y, g)), g, rC.range(-0.6, 0.6));
        } else {
          // 立卡：向外上方斜出，卡面大致朝外
          g = v3.norm(v3.add(v3.mul(rad, rC.range(0.45, 0.9)), [rC.range(-0.25, 0.25), 1, rC.range(-0.25, 0.25)]));
          side = rotAxis(v3.norm(v3.cross(g, rad)), g, rC.range(-0.5, 0.5));
        }
        const sz = c.r * rC.range(1.3, 1.7) * sizeK * (upright ? 0.85 : 1);
        const o = v3.mad(v3.mad(c.p, g, -sz * (upright ? 0.66 : 0.4)), [rC.range(-1, 1), rC.range(-0.5, 0.2), rC.range(-1, 1)], c.r * 0.3);
        // r8：uv 内缩 5%（约 26 px），卡片边缘落在图集格的透明留边里。原来 uv 正好到格界：卡片边缘像素（MSAA 下着色点在
        // 三角形外、uv 外推）与掠射时的各向异性 / mip 采样都会越界采到邻格（上方的柏叶格、深色密实面），
        // 于是卡片边缘出现一条条直边的深色碎片——r7"松树周围飘着黑色碎三角"的根因（与卡片朝向、法线、阴影无关，已逐项排除）
        const rect = cellRect(CON.pine[Math.floor(rC.random() * CON.pine.length)], GRID, 0.05);
        addCard(gb, o, g, side, sz * 0.95, sz, rect,
          (p) => v3.norm(v3.add(v3.mul(bentAt(p, pd), 0.8), v3.mul(upright ? rad : _Y, 0.3))),
          (p, t) => [clamp(ao0 * (0.62 + 0.38 * t), 0.08, 1), t * smoothstep(0.35, 0.9, ao0), c.rnd, sway(p)],
          0, rC.chance(0.5));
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
    // r8：LOD0 不再要云片底盘——平视 / 仰视时它是一只只光滑的深色“碟子”。云片全由针叶卡组成（卡底朝下的一面
    // 就是云片底面），云片间透出天空是油松本来的样子
    emitCards(card, new RNG('pc0' + seed + style), 6, 1.1, 1);
    lods.push({ bark: barkScale(bark.build()), blob: blob.count ? blob.build() : null, card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD1
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 1, [7, 4], 0.04);
    const rC = new RNG('pc1' + seed + style);
    // r8：L1（4K 下约 140–350 px 高）原来是大底盘 + 簇团 + 少量卡，人眼高度以天空为背景读成一朵朵光滑的"西兰花"。
    // 改为与 L0 同构：底盘收小、压低（远一些时针叶卡在 mip 里变稀，底盘保住云片的体量——鸟瞰镜头 1、2 的山林不变薄），
    // 云片外缘与顶面由每簇约 3 张平面针叶卡组成。
    // 三角形比 r7 的 L1 少（不再有 [4,3] 簇团与弯折卡）
    for (const pd of pads) emitPadBlob(blob, pd, [8, 4], 0.72, 0.26, 0.5, pd.rnd, -0.12);
    emitCards(card, rC, 3, 1.2, 0.9);
    lods.push({ bark: barkScale(bark.build()), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD2
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 1, [5, 3], 0.06);
    const rC2 = new RNG('pc2' + seed + style);
    for (const pd of pads) emitPadBlob(blob, pd, [7, 4], 0.88, 0.38, 0.55, pd.rnd, -0.04);
    emitClusterBlobs(blob, [4, 3], 1.3, 0.38, rC2);
    emitCards(card, rC2, 1, 1.7, 0.4, 1);
    lods.push({ bark: barkScale(bark.build()), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD3
    const bark = new GeoBuilder(), blob = new GeoBuilder();
    emitWood(bark, 0, [4], 0.1);
    for (const pd of pads) if (pd.r > 1.0 || pd.top) emitPadBlob(blob, pd, [5, 3], 1.1, 0.34, 0.3, pd.rnd);
    lods.push({ bark: barkScale(bark.build()), blob: blob.build(), tris: bark.triangles + blob.triangles });
  }
  return { H, R, lods, pads: pads.length, clusters: clusters.length };
}
