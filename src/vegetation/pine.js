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
//   近景精模 buildNear()（r9，人眼高度镜头、投影 > 画高 × 0.32 × nearPxK 时由 instances.js 首次用到才生成）：
//     主干加密 + 根颈板根与露根（util.js flare / addRoots）、主侧枝折线式弯折 + 枝领，云片 = 放射小枝 → 互生细梢 →
//     梢头轮生新梢 + 瓶刷针簇（atlas CON.pineShoot 三张星形卡）+ 小枝中段的密叶垫（CON.pine 平伸卡）；层间透空
import { GeoBuilder, v3, perp, rotAxis, clamp, lerp, smoothstep, cellRect, addBlob, addCard, addTube, addRoots } from './util.js';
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

// r9：近景精模的起用门槛（相对 instances.js 的 nearPx = 画高 × 0.32）：油松冠幅大、透空，画高 0.16 起就看得出针簇与小枝
const NEAR_PX_K = 0.5;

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
      pads.push({ c: [tip[0], tip[1] + 0.15, tip[2]], r: pr, out: [dir[0], dir[2]], rnd: rng.random(), br: branches.length - 1 });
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
        branches.push({ pts: sp, rad: sr, depth: 2, parent: branches.length - 1 - q, fork: bi });
        const e = sp[4];
        pads.push({ c: [e[0], e[1] + 0.12, e[2]], r: clamp(pr * rng.range(0.55, 0.8), 0.8, 2.2), out: [sd[0], sd[2]], rnd: rng.random(), br: branches.length - 1 });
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
    pads.push({ c: [pts[n][0], pts[n][1] + 0.1, pts[n][2]], r: old ? R0 * rng.range(0.42, 0.55) : rng.range(1.1, 1.6), out: [0, 0], rnd: rng.random(), top: true, br: branches.length - 1 });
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
  function emitPadBlob(gb, pd, seg, rk, hk, lump, rnd, dy = 0, aoFloor = 0.06) {
    const ax = [0, 1, 0], b1 = perp(ax), b2 = v3.cross(ax, b1);
    const c = [pd.c[0] + pd.out[0] * pd.r * 0.12, pd.c[1] + pd.r * 0.06 + dy * pd.r, pd.c[2] + pd.out[1] * pd.r * 0.12];
    addBlob(gb, c, ax, b1, b2, pd.r * hk, pd.r * rk, pd.r * rk * 0.95, {
      lon: seg[0], lat: seg[1], rect: patch, pointy: 0, lump, noise: nz, seed: rnd * 9,
      normalFn: (p, nl) => v3.norm(v3.add(v3.mul(nl, 0.55), v3.mul(bentAt(p, pd), 0.6))),
      fol: (p, nl, ph) => [clamp(padAO(pd, p) * (0.55 + 0.45 * ph), aoFloor, 1), smoothstep(0.55, 1, ph) * 0.8, rnd, sway(p)],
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
    // r9：底盘再收小、抬进针叶卡层里（底面高于卡层底），底面 AO 下限提到 0.34：平视时不再露出一只只暗色"透镜"。
    // 仍保留它，是因为 L1 的针叶卡不投影（instances.js），云片的影子靠它
    // r9（鸟瞰预算）：底盘 [8,4] → [6,3]；每簇 3 → 2 张卡、卡放大 1.2 → 1.4（覆盖面积约不变）
    for (const pd of pads) emitPadBlob(blob, pd, [6, 3], 0.62, 0.2, 0.5, pd.rnd, 0.02, 0.34);
    emitCards(card, rC, 2, 1.4, 0.9);
    lods.push({ bark: barkScale(bark.build()), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD2
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, 1, [5, 3], 0.06);
    const rC2 = new RNG('pc2' + seed + style);
    // r9（鸟瞰预算，vegsys 请求 ≤ 2000）：L2 在 4K 下只有 55–140 px 高。云片垫 [7,4] → [5,3]；簇团 [4,3] → [3,2]、
    // 只留约 1/7、放大 1.3 → 1.9（凹凸轮廓仍在）；立卡不变
    for (const pd of pads) emitPadBlob(blob, pd, [5, 3], 0.88, 0.38, 0.55, pd.rnd, -0.04);
    emitClusterBlobs(blob, [3, 2], 1.9, 0.14, rC2);
    emitCards(card, rC2, 1, 1.7, 0.4, 1);
    lods.push({ bark: barkScale(bark.build()), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  { // LOD3
    const bark = new GeoBuilder(), blob = new GeoBuilder();
    emitWood(bark, 0, [4], 0.1);
    for (const pd of pads) if (pd.r > 1.0 || pd.top) emitPadBlob(blob, pd, [5, 3], 1.1, 0.34, 0.3, pd.rnd);
    lods.push({ bark: barkScale(bark.build()), blob: blob.build(), tris: bark.triangles + blob.triangles });
  }

  // ---- 近景精模（r9）：镜头 12、13 等人眼高度近看的油松。骨架（主干中心线、主枝、侧枝、云片位置）与 LOD0 相同，
  // 在此之上补出 LOD0 没有的层级：
  //   ① 主干按 axisAt 加密重采样，根颈板根扩张 + 4–5 条露根没入土中（bark 的 util.js flare / addRoots；不再是"插进地里的柱子"）；
  //   ② 主枝 / 侧枝加密并加两端为零的苍劲弯折（侧枝跟随母枝在分叉点的偏移，不脱节；枝梢云片位置不变）；
  //   ③ 每片云片由枝梢托起：放射状小枝（2–4 cm → 7 mm）沿云片穹面伸出、梢头上翘，小枝两侧互生细梢（1.2 → 0.4 cm）；
  //   ④ 每个梢头一簇针叶：3 张针叶卡绕梢轴 60° 星形排列（瓶刷状针簇，任何视角都不会只剩一条掠射的细边——
  //      LOD0 平展卡在平视时的"水平深色楔形"不会出现），卡底压住细梢末端，卡内画出的主梢接着几何细梢往外长。
  // 层间不放叶团、不放底盘：云片之间透空。独立随机流 pNear，不影响各级 LOD 与散布。
  function buildNear() {
    const rN = new RNG('pNear:' + style + ':' + seed);
    const bark = new GeoBuilder(), card = new GeoBuilder();
    const woodFol = (d) => (t, p) => [d === 0 ? 0.85 - 0.35 * smoothstep(trunkTopY * 0.6, trunkTopY, p[1]) : 0.5, 0, 0.5, d === 0 ? 0 : sway(p) * 0.6];
    // 折线加密（Catmull-Rom，半径线性插值）
    const densify = (pts, rad, k) => {
      const P = [], Rr = [];
      const n = pts.length;
      for (let i = 0; i < n - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
        for (let j = 0; j < k; j++) {
          const t = j / k, t2 = t * t, t3 = t2 * t;
          const c = (a, b, cc, d) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
          P.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1]), c(p0[2], p1[2], p2[2], p3[2])]);
          Rr.push(lerp(rad[i], rad[i + 1], t));
        }
      }
      P.push(pts[n - 1]); Rr.push(rad[n - 1]);
      return [P, Rr];
    };
    // ① 主干：加密重采样；根颈扩张与露根用 bark 的 util.js addTube({flare}) / addRoots（板根瓣与露根方位对齐）
    const flSeed = 3 + Math.floor(rN.random() * 97);
    {
      const n = 32, pts = [], rad = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const y = -0.6 + (trunkTopY + 0.6) * t;
        pts.push(axisAt(y));
        rad.push(r0 * (1.0 - 0.62 * Math.pow(t, 0.8)) * (1 + 0.08 * nz.noise2(t * 6, 3)));
      }
      addTube(bark, pts, rad, { radial: 22, rect: patch, noise: nz, gnarl: 0.35, twist: 0.25, seed: 17, fol: woodFol(0),
        flare: { k: 0.6, h: clamp(r0 * 2.4, 0.6, 1.1), lobes: 5, seed: flSeed } });
      const b0 = axisAt(0);
      addRoots(bark, [b0[0], 0, b0[2]], r0, { n: rN.int(4, 5), seed: flSeed, len: r0 * 4.5, radial: 10, rect: patch, noise: nz, fol: woodFol(0), phase: flSeed * 2.399 });
    }
    // ② 主枝 / 侧枝 / 顶梢：加密 + 苍劲弯折
    const kinkOf = new Map();   // 枝序号 → 各点偏移
    branches.forEach((b, bi) => {
      if (b.depth === 0) return;
      const n = b.pts.length - 1;
      const L = v3.len(v3.sub(b.pts[n], b.pts[0]));
      const dir = v3.norm(v3.sub(b.pts[n], b.pts[0]));
      const sideH = v3.norm(v3.cross([0, 1, 0], dir));
      const A = (b.depth === 1 ? 0.055 : 0.045) * L;
      const par = b.parent !== undefined ? kinkOf.get(b.parent) : null;
      const pOff = par ? par[b.fork] : [0, 0, 0];
      // 折线式弯折（老松枝"苍劲"：几处突然转折，而不是软管似的平滑摆动）：2–3 个折点的侧向 / 竖向偏移线性插值，
      // 两端为零（枝根在干上、枝梢托着云片）；侧枝再叠加母枝在分叉点的偏移（向梢渐减），不脱节
      const nk = 2 + (Math.abs(Math.floor(nz.noise2(bi * 1.3, 0.7) * 10)) % 2);
      const ks = [[0, 0, 0]];
      for (let q = 1; q <= nk; q++) ks.push([0.25 + 0.7 * (q - 0.5 + 0.35 * nz.noise2(bi * 2.1, q * 3.3)) / nk, A * 1.3 * nz.noise2(bi * 0.9 + q * 5.1, 1.9), A * 0.9 * nz.noise2(bi * 1.7 + q * 2.3, 6.1)]);
      ks.push([1, 0, 0]);
      ks.sort((x, y) => x[0] - y[0]);
      const off = b.pts.map((p, i) => {
        const s = i / n;
        let q = 0; while (q < ks.length - 2 && s > ks[q + 1][0]) q++;
        const u = clamp((s - ks[q][0]) / Math.max(1e-3, ks[q + 1][0] - ks[q][0]), 0, 1);
        const h = lerp(ks[q][1], ks[q + 1][1], u), v = lerp(ks[q][2], ks[q + 1][2], u);
        return [sideH[0] * h + pOff[0] * (1 - s), v + pOff[1] * (1 - s), sideH[2] * h + pOff[2] * (1 - s)];
      });
      kinkOf.set(bi, off);
      const pts = b.pts.map((p, i) => v3.add(p, off[i]));
      const [P, Rr] = densify(pts, b.rad, 2);
      // 枝领：主枝按着生处的主干半径、侧枝按母枝在分叉点的半径
      const collar = bi === branches.length - 1 ? 0 : b.depth === 1 ? trunkR(b.pts[0][1]) : b.parent !== undefined ? branches[b.parent].rad[b.fork] : 0;
      addTube(bark, P, Rr, { radial: b.depth === 1 ? 12 : 9, rect: patch, noise: nz, gnarl: 0.14, twist: 0.25, seed: bi, cap: true, fol: woodFol(b.depth), collar });
    });
    // ③ ④ 云片：放射小枝 → 互生细梢 → 梢头星形针叶簇
    const shootRect = cellRect(CON.pineShoot, GRID, 0.0);
    // 一簇瓶刷状针叶：3 张松梢卡绕梢轴 60° 星形排列；卡内画的细梢（卡高 0–0.6）压在几何细梢的末段上
    const tuft = (pd, tip, d, sz) => {
      const o = v3.mad(tip, d, -sz * 0.5);
      const s0 = v3.norm(v3.cross(Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], d));
      const roll0 = rN.range(0, Math.PI);
      const ao0 = padAO(pd, tip);
      const rnd = pd.rnd * 0.5 + rN.random() * 0.5;
      for (let c = 0; c < 3; c++) {
        const side = rotAxis(s0, d, roll0 + (c * Math.PI) / 3 + rN.range(-0.2, 0.2));
        const k = rN.range(0.88, 1.1);
        addCard(card, o, d, side, sz * 0.92 * k, sz * k, shootRect,
          (p) => v3.norm(v3.add(v3.mul(bentAt(p, pd), 0.8), v3.mul(_Y, 0.3))),
          (p, t) => [clamp(ao0 * (0.66 + 0.34 * t), 0.1, 1), t * smoothstep(0.35, 0.9, ao0), rnd, sway(p)],
          0, rN.chance(0.5));
      }
    };
    // 梢头轮生：油松枝端常是一轮 3–5 根新梢（中央一根 + 周围 2–4 根斜出），每根一簇针
    const whorl = (pd, tip, d, sz, r0w) => {
      tuft(pd, tip, d, sz);
      const nW = rN.int(2, 3);
      const b1 = v3.norm(v3.cross(Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], d)), b2 = v3.cross(d, b1);
      const ph = rN.range(0, Math.PI * 2);
      for (let w = 0; w < nW; w++) {
        const az = ph + (w / nW) * Math.PI * 2 + rN.range(-0.4, 0.4);
        const cone = rN.range(0.45, 0.85);
        const dir = v3.norm(v3.add(v3.mul(d, Math.cos(cone)), v3.add(v3.mul(b1, Math.sin(cone) * Math.cos(az)), v3.mul(b2, Math.sin(cone) * Math.sin(az)))));
        const dw = v3.norm(v3.add(dir, [0, 0.25, 0]));
        const lw = rN.range(0.05, 0.11);
        const e = v3.mad(tip, dw, lw);
        // 新梢本身不建几何（5–11 cm、3 mm，任何镜头里都不到一个像素宽）：松梢卡下半段画着的细梢正好接回梢头
        void r0w;
        tuft(pd, e, dw, sz * rN.range(0.8, 0.95));
      }
    };
    for (const pd of pads) {
      const br = branches[pd.br];
      const off = kinkOf.get(pd.br);
      const bn = br.pts.length - 1;
      const bp = (i) => v3.add(br.pts[i], off ? off[i] : [0, 0, 0]);
      const tipR = br.rad[bn];
      const m = clamp(Math.round(pd.r * 6), 7, 18);
      const th0 = rN.range(0, Math.PI * 2);
      for (let j = 0; j < m; j++) {
        const th = th0 + (j / m) * Math.PI * 2 + rN.range(-0.25, 0.25);
        const dh = [Math.cos(th), 0, Math.sin(th)];
        const w = pd.top ? 0.85 : 0.5 + 0.5 * Math.max(0, dh[0] * pd.out[0] + dh[2] * pd.out[1]);
        const Lb = pd.r * w * rN.range(0.8, 1.08);
        if (Lb < 0.35) continue;
        // 起点：枝梢或枝梢后退 1–2 节（小枝沿主枝末段互生，不全挤在一点）
        const back = Math.min(bn, j % 3);
        const st = bp(bn - back);
        const ns = 7, pts = [], rad = [];
        const rb = Math.min(Math.max(tipR * 1.4, 0.018), 0.04);
        const ph = rN.range(0, 9);
        for (let i = 0; i <= ns; i++) {
          const s = i / ns;
          const wob = 0.06 * Lb * nz.noise2(s * 2.2 + ph, j * 1.3);
          pts.push([
            st[0] + dh[0] * Lb * s - dh[2] * wob,
            st[1] + 0.12 + pd.r * (0.3 * s - 0.2 * s * s) + 0.12 * Lb * s * s * s + 0.04 * nz.noise2(s * 3 + ph, 2.2),
            st[2] + dh[2] * Lb * s + dh[0] * wob,
          ]);
          rad.push(lerp(rb, 0.007, Math.pow(s, 0.8)));
        }
        pts[0] = st;
        addTube(bark, pts, rad, { radial: 5, rect: patch, seed: j, fol: woodFol(2) });
        // 小枝中段的密叶垫：平伸、略上翘的枝梢卡（11、12 格：一段带 6–7 根侧梢的小枝），云片的"实心"部分；
        // 梢头与外缘的瓶刷针簇在它外面，仰视时是一团团放射的针，平视时是参差的针尖轮廓
        for (let q = 0, nq = Math.max(1, Math.round(Lb / 0.24)); q < nq; q++) {
          const s = (q + rN.range(0.35, 0.75)) / (nq + 0.4);
          const fi = s * ns, i0 = Math.min(ns - 1, Math.floor(fi));
          const p0 = v3.lerp(pts[i0], pts[i0 + 1], fi - i0);
          const bdir = v3.norm(v3.sub(pts[i0 + 1], pts[i0]));
          const g = v3.norm(v3.add(rotAxis(bdir, _Y, rN.range(-0.6, 0.6)), [0, rN.range(0.25, 0.6), 0]));
          const sideF = rotAxis(v3.norm(v3.cross(_Y, g)), g, rN.range(-0.5, 0.5));
          const sz = rN.range(0.7, 0.95);
          const rect = cellRect(CON.pine[Math.floor(rN.random() * CON.pine.length)], GRID, 0.05);
          const ao0 = padAO(pd, p0) * 0.85;
          addCard(card, v3.mad(p0, g, -sz * 0.3), g, sideF, sz * 0.95, sz, rect,
            (p) => v3.norm(v3.add(v3.mul(bentAt(p, pd), 0.8), v3.mul(_Y, 0.3))),
            (p, t) => [clamp(ao0 * (0.6 + 0.4 * t), 0.08, 1), t * smoothstep(0.35, 0.9, ao0), pd.rnd, sway(p)],
            0, rN.chance(0.5));
        }
        // 小枝梢头的针叶簇（略大、上翘）
        const dEnd = v3.norm(v3.add(v3.norm(v3.sub(pts[ns], pts[ns - 1])), [0, 0.55, 0]));
        whorl(pd, pts[ns], dEnd, rN.range(0.42, 0.52), 0.006);
        // 互生细梢：每 12–18 cm 一根，梢头一簇针，长梢中段再一簇
        let sd = rN.sign();
        for (let s = rN.range(0.14, 0.22); s < 0.97; s += rN.range(0.09, 0.14) / Math.max(0.5, Lb)) {
          const fi = s * ns, i0 = Math.floor(fi), f = fi - i0;
          const p0 = v3.lerp(pts[i0], pts[Math.min(ns, i0 + 1)], f);
          const bdir = v3.norm(v3.sub(pts[Math.min(ns, i0 + 1)], pts[i0]));
          sd = -sd;
          const up = rN.chance(0.25);
          let td = rotAxis(bdir, _Y, sd * rN.range(0.5, 0.95));
          td = v3.norm(v3.add(td, [0, up ? rN.range(0.8, 1.4) : rN.range(0.12, 0.45), 0]));
          const lt = rN.range(0.18, 0.36) * (1 - 0.3 * s);
          const tp = [p0], tr = [lerp(rad[i0], rad[Math.min(ns, i0 + 1)], f) * 0.6];
          for (let q = 1; q <= 3; q++) {
            const u = q / 3;
            tp.push(v3.add(v3.mad(p0, td, lt * u), [0, 0.08 * lt * u * u, 0]));
            tr.push(lerp(tr[0], 0.0035, u));
          }
          // 细梢只用两段三棱管（中点 + 梢头）：精模的木质部分在阴影 pass 里也要画，细梢数以千计
          addTube(bark, [tp[0], tp[2], tp[3]], [tr[0], tr[2], tr[3]], { radial: 3, rect: patch, seed: j + 3, fol: woodFol(2) });
          const dT = v3.norm(v3.sub(tp[3], tp[2]));
          whorl(pd, tp[3], v3.norm(v3.add(dT, [0, 0.3, 0])), rN.range(0.36, 0.46), 0.004);
          if (lt > 0.26) {
            // 长梢中段侧出的一簇（短梢）
            const pm = tp[2];
            tuft(pd, v3.mad(pm, rotAxis(dT, _Y, -sd * 0.7), 0.06), v3.norm(v3.add(rotAxis(dT, _Y, -sd * 0.7), [0, 0.5, 0])), rN.range(0.28, 0.36));
          }
        }
      }
    }
    const lod = { bark: barkScale(bark.build()), blob: null, card: card.build(), tris: bark.triangles + card.triangles };
    return lod;
  }
  return { H, R, lods, buildNear, nearPxK: NEAR_PX_K, pads: pads.length, clusters: clusters.length };
}
