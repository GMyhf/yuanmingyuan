// 通用分枝树生成器。改写自 athenaion src/vegetation/trees.js（MIT，见 NOTICE）。
// 树种：国槐 huai（团状）、榆 elm、银杏 ginkgo（卵圆、枝条斜上）、梧桐 wutong（青干、圆冠）、
//       桃杏 peach（矮、开展、少量花）、白皮松 baipi（多干丛生、卵圆冠）、灌木 shrub、灌丛 thicket。
// 同一套递归骨架生成多级 LOD：
//   LOD0 近景：每根枝条都是管（树皮材质）+ 每个叶簇周围若干 alpha 叶片卡（+ 暗色内部叶团）
//   LOD1 中景：主干 + 主枝，叶冠为 20~40 个凹凸叶团 + 少量大叶片卡
//   LOD2 远景：主干，8~15 个叶团        LOD3：4~7 个叶团（LOD4 由 library 换成 billboard）
// r8（阔叶）：叶簇按主枝归成叶团、团间透空、按叶团打光，各级 LOD 共用同一组叶团与透空；
//   LOD1 改为每簇 2~3 张平卡 + 封顶的小暗块。H / R 与第 7 轮逐位相同；白皮松、灌木几何不变。
//
//   buildTree(species, seed) → { H, R, lods: [{bark, blob, card}, ...] }
import { GeoBuilder, v3, perp, rotAxis, clamp, lerp, smoothstep, cellRect, addBlob, addCard, addTube, addRoots } from './util.js';
import { LEAF, CON, GRID, SPRAY_M, ATLAS_SIZE, LEAF_GLYPHS } from './atlas.js';
import { Simplex } from '../core/noise.js';
import { RNG, hashString } from '../core/rng.js';

// spread：多干树（白皮松）各干向外张开的程度；leader：主干延伸为中央领导枝；crownY：树冠中心高度（占冠高比例）
const SPEC = {
  huai: {
    trunkH: [2.2, 3.4], trunkR: [0.3, 0.46], stems: [1, 1], gnarl: 0.55, twist: 0.25,
    limbs: [4, 6], limbAng: [0.55, 1.05], limbLen: [3.6, 5.4], depth: 3, kids: [3, 5], kidLen: 0.62,
    tropism: 0.14, wander: 0.45, crownW: [11.0, 15.0], crownH: [7.5, 10.0],
    clusterR: [0.8, 1.15], cards: 4, leafCells: LEAF.huai, patch: LEAF.huaiPatch, inner: 0.9, flat: 0.9, lobes: 0.26,
  },
  elm: {
    trunkH: [2.6, 4.0], trunkR: [0.26, 0.4], stems: [1, 1], gnarl: 0.4, twist: 0.2,
    limbs: [3, 5], limbAng: [0.45, 0.9], limbLen: [3.4, 5.2], depth: 3, kids: [3, 5], kidLen: 0.64,
    tropism: 0.2, wander: 0.5, crownW: [9.0, 13.0], crownH: [8.0, 11.0],
    clusterR: [0.75, 1.1], cards: 4, leafCells: LEAF.elm, patch: LEAF.huaiPatch, inner: 0.85, flat: 0.92, lobes: 0.32,
  },
  ginkgo: {
    trunkH: [2.6, 3.8], trunkR: [0.26, 0.4], stems: [1, 1], gnarl: 0.15, twist: 0.1, leader: true,
    limbs: [5, 8], limbAng: [0.45, 0.75], limbLen: [3.0, 4.6], depth: 3, kids: [3, 4], kidLen: 0.6,
    tropism: 0.35, wander: 0.25, crownW: [6.5, 9.0], crownH: [10.0, 13.5], crownY: 0.48,
    clusterR: [0.7, 1.0], cards: 4, leafCells: LEAF.ginkgo, patch: LEAF.ginkgoPatch, inner: 0.75, flat: 0.95, lobes: 0.22,
  },
  wutong: {
    trunkH: [3.0, 4.4], trunkR: [0.22, 0.34], stems: [1, 1], gnarl: 0.08, twist: 0.1, leader: true,
    limbs: [4, 6], limbAng: [0.45, 0.85], limbLen: [3.0, 4.6], depth: 3, kids: [3, 4], kidLen: 0.62,
    tropism: 0.22, wander: 0.3, crownW: [8.0, 11.0], crownH: [6.5, 8.5],
    clusterR: [0.95, 1.3], cards: 3, leafCells: LEAF.wutong, patch: LEAF.wutongPatch, inner: 0.8, flat: 0.9, lobes: 0.2,
  },
  peach: {
    trunkH: [0.5, 1.0], trunkR: [0.1, 0.16], stems: [1, 2], gnarl: 0.5, twist: 0.3,
    limbs: [3, 5], limbAng: [0.6, 1.1], limbLen: [1.6, 2.6], depth: 3, kids: [3, 4], kidLen: 0.62,
    tropism: 0.2, wander: 0.5, crownW: [4.0, 6.0], crownH: [3.0, 4.2],
    clusterR: [0.4, 0.6], cards: 4, leafCells: LEAF.peach, patch: LEAF.peachPatch, inner: 0.55, flat: 0.85, lobes: 0.2,
  },
  baipi: {
    trunkH: [1.6, 2.6], trunkR: [0.22, 0.3], stems: [2, 4], spread: 2.6, gnarl: 0.2, twist: 0.25,
    limbs: [5, 7], limbAng: [0.35, 0.75], limbLen: [3.0, 4.8], depth: 3, kids: [3, 4], kidLen: 0.62,
    tropism: 0.3, wander: 0.3, crownW: [7.5, 10.5], crownH: [8.0, 11.0], crownY: 0.5,
    clusterR: [0.85, 1.15], cards: 3, leafCells: CON.pine, patch: CON.baipiPatch, inner: 0.9, flat: 0.75, lobes: 0.22, needles: true,
  },
  thicket: {
    trunkH: [0.0, 0.1], trunkR: [0.05, 0.09], stems: [6, 10], gnarl: 0.2, twist: 0.3,
    limbs: [0, 0], limbAng: [0.5, 1.0], limbLen: [0.5, 1.0], depth: 1, kids: [2, 3], kidLen: 0.6,
    tropism: 0.25, wander: 0.4, crownW: [5.0, 9.0], crownH: [2.2, 3.6],
    clusterR: [0.55, 0.95], cards: 3, leafCells: [...LEAF.shrub, ...LEAF.elm], patch: LEAF.shrubPatch, inner: 0.9, flat: 0.75, lobes: 0.25,
  },
  shrub: {
    trunkH: [0.0, 0.1], trunkR: [0.04, 0.07], stems: [3, 6], gnarl: 0.2, twist: 0.3,
    limbs: [0, 0], limbAng: [0.5, 1.0], limbLen: [0.5, 1.0], depth: 1, kids: [2, 3], kidLen: 0.6,
    tropism: 0.3, wander: 0.4, crownW: [1.4, 3.0], crownH: [1.0, 2.0],
    clusterR: [0.3, 0.5], cards: 3, leafCells: LEAF.shrub, patch: LEAF.shrubPatch, inner: 0.9, flat: 0.8, lobes: 0.22,
  },
};
export const TREE_SPECIES = Object.keys(SPEC);

// r9c：桃近景精模的单叶 / 花样本（atlas.js 的 LEAF_GLYPHS，leafAtlas() 画完才有）。
// 只取整片、明暗居中的叶（太暗的是图集里画进去的"冠内阴影"，三维里由打光决定）；node 里没有图集时给一个占位样本（只用于数三角形）
let _peachGL = null;
function peachGlyphs() {
  if (_peachGL) return _peachGL;
  const leaves = [], flowers = [];
  // 叶只取无花的格（LEAF.peach[1]）：带花格里的叶多被后画的花压住，uv 会落到花瓣上；花取带花格（LEAF.peach[0]）
  const gL = LEAF_GLYPHS[LEAF.peach[1]], gF = LEAF_GLYPHS[LEAF.peach[0]];
  if (gL) for (const l of gL.leaves) if (l[3] >= 20 && l[5] > -0.3 && l[5] < 0.45) leaves.push(l);
  if (gF) for (const f of gF.flowers) if (f[3] > -0.05) flowers.push(f);
  const ok = leaves.length > 8 && flowers.length > 4;
  const res = ok ? { leaves, flowers } : { leaves: [[640, 900, 0, 40, 8.4, 0, 0]], flowers: [[640, 900, 6, 0]] };
  if (ok) _peachGL = res;
  return res;
}

// r9c：阔叶（槐、榆、银杏、梧桐）精模的叶卡密度。r9b 每叶簇 5–7 个小叶丛 × 3–4 张卡（约 20 张图集一格大小的卡叠在一起），
// 镜头 14 桃右侧的榆（20–50 m）读成一团团密实、发糊的"生菜"；r8 的 L0 每簇只有 2–3 张卡、叶大、枝间透空。
// 现在：小叶丛数 ≈ 叶簇半径 / NEAR_SUB（2–4 个），每丛 NEAR_CARDS–+1 张卡，卡放大 NEAR_SZ（叶约为真实大小的 1.35 倍，
// 20–50 m 处单叶可辨；屏幕上仍是缩小采样，不放大贴图）。试过 1.8 倍：卡大成片、条纹化，更差。
const NEAR_CARDS = 1, NEAR_SUB = 0.3, NEAR_SZ = 1.35;
export function buildTree(species, seed, opts = {}) {
  const S = SPEC[species];
  const shrubby = species === 'shrub' || species === 'thicket';
  const rng = new RNG(`tree:${species}:${seed}`);
  const nz = new Simplex(hashString(`treeN:${species}:${seed}`));
  const scale = opts.scale || 1;
  const trunkH = rng.range(...S.trunkH) * scale;
  const crownW = rng.range(...S.crownW) * scale;
  const crownH = rng.range(...S.crownH) * scale;
  const lean = [rng.range(-1, 1) * 0.12, rng.range(-1, 1) * 0.12];
  // crown envelope: ellipsoid with lumpy radius (irregular, clumpy outline)
  const cc = [lean[0] * (trunkH + crownH * 0.5), trunkH + crownH * (S.crownY ?? 0.55), lean[1] * (trunkH + crownH * 0.5)];
  if (shrubby) cc[1] = crownH * 0.45;
  const envR = (d) => {
    const n = 1 + S.lobes * nz.noise3(d[0] * 1.7, d[1] * 1.7, d[2] * 1.7) + 0.1 * nz.noise3(d[0] * 4 + 5, d[1] * 4, d[2] * 4);
    return n;
  };
  const insideEnv = (p, k = 1) => {
    const d = [(p[0] - cc[0]) / (crownW * 0.5), (p[1] - cc[1]) / (crownH * 0.5), (p[2] - cc[2]) / (crownW * 0.5)];
    const l = v3.len(d);
    return l / envR(v3.norm(d)) < k;
  };

  // ------------------------------------------------------------------ skeleton
  const branches = [];
  const clusters = []; // {p, r, rnd, limb}
  let curLimb = -1;    // r8：当前正在生长的主枝序号（叶簇、枝条按主枝归组成叶团；不消耗随机数）
  const grow = (start, dir, len, r0, depth, parentTaper = 0.55) => {
    const n = clamp(Math.round(len / 0.22), 3, 14);
    const pts = [start], rad = [r0];
    let d = dir, p = start;
    const seedK = rng.random() * 100;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const w = [nz.noise3(p[0] * 0.9 + seedK, p[1] * 0.9, p[2] * 0.9), nz.noise3(p[0] * 0.9, p[1] * 0.9 + seedK, p[2] * 0.9) * 0.6, nz.noise3(p[0] * 0.9, p[1] * 0.9, p[2] * 0.9 + seedK)];
      const out = v3.norm([p[0] - cc[0] + 1e-3, 0, p[2] - cc[2]]);
      d = v3.norm(v3.add(v3.add(d, v3.mul(w, S.wander * (depth === 0 ? S.gnarl * 1.2 : 1) * 0.35)), [out[0] * 0.05, S.tropism * 0.25, out[2] * 0.05]));
      p = v3.mad(p, d, len / n);
      pts.push(p);
      rad.push(r0 * (1 - (1 - parentTaper) * t));
      if (depth > 0 && !insideEnv(p, 1.08) && i > 1) break;
    }
    const b = { pts, rad, depth, limb: curLimb };
    branches.push(b);
    const isLast = depth >= S.depth;
    if (isLast || rad[rad.length - 1] < 0.012) {
      const e = pts[pts.length - 1];
      clusters.push({ p: e, r: rng.range(...S.clusterR) * Math.sqrt(scale), rnd: rng.random(), limb: curLimb });
      // a second cluster along the twig
      if (pts.length > 3) clusters.push({ p: pts[Math.floor(pts.length * 0.55)], r: rng.range(...S.clusterR) * 0.8 * Math.sqrt(scale), rnd: rng.random(), limb: curLimb });
      return;
    }
    const nk = rng.int(...S.kids);
    for (let k = 0; k < nk; k++) {
      const t = lerp(depth === 0 ? 0.55 : 0.35, 0.95, (k + rng.random() * 0.7) / nk);
      const idx = clamp(Math.round(t * (pts.length - 1)), 1, pts.length - 1);
      const base = pts[idx];
      const pd = v3.norm(v3.sub(pts[idx], pts[idx - 1]));
      const ang = rng.range(0.4, 0.9) * (depth === 0 ? 1 : 0.9);
      const around = rng.random() * Math.PI * 2;
      let cd = rotAxis(pd, rotAxis(perp(pd), pd, around), ang);
      // bias children outward/upward toward the envelope
      const toOut = v3.norm(v3.sub(v3.add(cc, v3.mul(v3.norm(v3.sub(base, cc)), crownW * 0.5)), base));
      cd = v3.norm(v3.add(cd, v3.mul(toOut, 0.35)));
      grow(base, cd, len * S.kidLen * rng.range(0.8, 1.15), rad[idx] * rng.range(0.55, 0.7), depth + 1);
    }
  };

  // trunk(s)
  const stems = rng.int(...S.stems);
  const trunkTops = [];
  for (let s = 0; s < stems; s++) {
    const a0 = (s / stems) * Math.PI * 2 + rng.random();
    const off = species === 'thicket' ? rng.range(0.1, 0.38) * crownW : stems > 1 ? rng.range(0.08, 0.22) * scale * (S.spread ? 1.6 : 1) : 0;
    const base = [Math.cos(a0) * off, -0.4, Math.sin(a0) * off];
    const r0 = rng.range(...S.trunkR) * scale / Math.sqrt(stems) * 1;
    if (shrubby) {
      const dir = v3.norm([Math.cos(a0) * 0.6, 1, Math.sin(a0) * 0.6]);
      grow(base, dir, crownH * rng.range(0.6, 0.9), r0, 0, 0.3);
      continue;
    }
    // gnarled trunk: twisting helix around the common axis for multi-stem olives
    const n = 14;
    const pts = [], rad = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const y = -0.4 + (trunkH + 0.4) * t;
      const helix = stems > 1 ? a0 + t * S.twist * 1.5 : 0;
      const rr = off * (1 + (S.spread ?? 0.6) * t);
      const wob = S.gnarl * 0.25 * scale;
      pts.push([
        Math.cos(helix) * rr + lean[0] * y + wob * nz.noise2(t * 2.2, s * 3.1 + 1),
        y,
        Math.sin(helix) * rr + lean[1] * y + wob * nz.noise2(t * 2.2, s * 3.1 + 7),
      ]);
      rad.push(r0 * (1.35 - 0.35 * Math.pow(t, 0.5)) * (i === 0 ? 1.25 : 1) * (1 + 0.15 * S.gnarl * nz.noise2(t * 5, s)));
    }
    branches.push({ pts, rad, depth: 0, trunk: true });
    trunkTops.push({ p: pts[n], d: v3.norm(v3.sub(pts[n], pts[n - 2])), r: rad[n] });
  }
  // limbs from trunk tops
  if (!shrubby) {
    const nl = rng.int(...S.limbs);
    for (let l = 0; l < nl; l++) {
      const tt = trunkTops[l % trunkTops.length];
      const around = (l / nl) * Math.PI * 2 + rng.range(-0.4, 0.4);
      const ang = rng.range(...S.limbAng);
      const dir = v3.norm([Math.cos(around) * Math.sin(ang), Math.cos(ang), Math.sin(around) * Math.sin(ang)]);
      const d = v3.norm(v3.add(dir, v3.mul(tt.d, 0.3)));
      curLimb = l;
      grow(tt.p, d, rng.range(...S.limbLen) * scale, tt.r * rng.range(0.6, 0.78), 1);
    }
    curLimb = nl;
    // the leader continues for broadleaf
    if (S.leader) grow(trunkTops[0].p, v3.norm([lean[0], 1, lean[1]]), crownH * 0.7, trunkTops[0].r * 0.75, 1);
    else if (species === 'huai' || species === 'elm') grow(trunkTops[0].p, v3.norm([lean[0], 1, lean[1]]), crownH * 0.45, trunkTops[0].r * 0.65, 1);
    curLimb = -1;
  }
  // fill the envelope: extra clusters on the outer shell so the crown reads as a full, lumpy mass
  const extra = Math.round((species === 'shrub' ? 10 : species === 'thicket' ? 44 : species === 'peach' ? 40 : 64) * (S.inner + 0.3));
  for (let i = 0; i < extra; i++) {
    const d = v3.norm(rng.sphere());
    if (d[1] < -0.5 && !shrubby) continue;
    const k = rng.range(0.55, 0.95) * envR(d);
    const p = [cc[0] + d[0] * crownW * 0.5 * k, cc[1] + d[1] * crownH * 0.5 * k, cc[2] + d[2] * crownW * 0.5 * k];
    if (shrubby && p[1] < 0.15) p[1] = 0.15 + rng.random() * 0.2;
    clusters.push({ p, r: rng.range(...S.clusterR) * Math.sqrt(scale) * 1.1, rnd: rng.random() });
  }

  const H = Math.max(cc[1] + crownH * 0.5, ...clusters.map((c) => c.p[1] + c.r));
  const R = crownW * 0.5;
  const crownCenter = cc;
  const bentAt = (p) => {
    const d = [(p[0] - crownCenter[0]) / (crownW * 0.5), (p[1] - crownCenter[1]) / (crownH * 0.5) + 0.15, (p[2] - crownCenter[2]) / (crownW * 0.5)];
    return v3.norm(d);
  };
  const depthAO = (p) => {
    const d = [(p[0] - crownCenter[0]) / (crownW * 0.5), (p[1] - crownCenter[1]) / (crownH * 0.5), (p[2] - crownCenter[2]) / (crownW * 0.5)];
    const l = v3.len(d);
    return clamp(0.25 + 0.75 * smoothstep(0.2, 1.0, l) * (0.7 + 0.3 * smoothstep(-1, 0.6, d[1])), 0.12, 1);
  };
  const sway = (p) => clamp(Math.hypot(p[0], p[2]) / (crownW * 0.5) * 0.6 + p[1] / H * 0.5, 0, 1);
  const patch = cellRect(S.patch, GRID, 0.08);

  // ------------------------------------------------------------------ r8：阔叶树冠重组为"主枝托起的叶团"
  // 问题（第 7 轮 4K 人眼高度镜头 12、14）：叶簇均匀铺满椭球壳面（约 2/3 是不挂在枝上的"填充簇"），
  // 每簇按 1 m 小球打光 → 树冠是一团团重复的圆疙瘩（"生菜"），以天空为背景时轮廓是光滑圆弧，冠底一片死黑。
  // 做法（只用独立的随机序列 tree2:*，H / R 与原来逐位相同，散布不受影响）：
  //  1. 叶簇按所属主枝归成 4~8 个叶团（mass）；填充簇就近挂到最近的枝上（LOD0 补一根细枝把它连上）；
  //  2. 叶团各自朝团心横向收拢（不改径向轮廓），团与团之间让出透空；再按方向噪声挖去部分叶簇
  //     （冠顶少挖、侧面和下部多挖），从下往上、从侧面都能透过冠隙看到天空和枝干；
  //  3. 明暗按叶团（3~6 m）而非单簇（1 m）计算：团顶受光、团底与冠内背光——读成层层叠叠的叶团，
  //     不再是一颗颗同样的小绿球；冠底留出枝杈。
  //  各级 LOD 共用同一组叶团与透空（LOD1~3 的叶团块按叶团分配），远近轮廓一致。
  const broad = !shrubby && !S.needles;
  const masses = []; // {c, r, n, lo}
  let cl = clusters;
  if (broad) {
    const r2 = new RNG(`tree2:${species}:${seed}`);
    const ng = new Simplex(hashString(`treeG:${species}:${seed}`));
    // 1. 归组：带主枝标签的直接用；填充簇（limb 未定）挂到最近的枝点（depth ≥ 1）
    const bpts = [];
    for (const b of branches) if (b.depth >= 1 && b.limb >= 0) for (let i = 1; i < b.pts.length; i++) bpts.push({ p: b.pts[i], r: b.rad[i], limb: b.limb });
    for (const c of clusters) {
      if (c.limb >= 0 || !bpts.length) continue;
      let best = 1e9, bi = 0;
      for (let i = 0; i < bpts.length; i++) {
        const q = bpts[i].p, d = (q[0] - c.p[0]) ** 2 + (q[1] - c.p[1]) ** 2 + (q[2] - c.p[2]) ** 2;
        if (d < best) { best = d; bi = i; }
      }
      c.limb = bpts[bi].limb; c.att = bpts[bi]; c.attD = Math.sqrt(best);
    }
    const nM = clusters.reduce((m, c) => Math.max(m, c.limb + 1), 0);
    for (let m = 0; m < nM; m++) masses.push({ c: [0, 0, 0], r: 0, n: 0 });
    for (const c of clusters) if (c.limb >= 0) { const M = masses[c.limb]; M.c = v3.add(M.c, c.p); M.n++; }
    for (const M of masses) if (M.n) M.c = v3.mul(M.c, 1 / M.n);
    // 2. 横向收拢：去掉相对冠心的径向分量，只沿切向拉向团心（轮廓半径不变，团间让出缝）
    const pull = 0.3;
    for (const c of clusters) {
      if (c.limb < 0 || !masses[c.limb].n) continue;
      const M = masses[c.limb];
      const rd = v3.norm(v3.sub(c.p, cc));
      let t = v3.sub(M.c, c.p);
      t = v3.sub(t, v3.mul(rd, v3.dot(t, rd)));
      c.p = v3.mad(c.p, t, pull * r2.range(0.6, 1.1));
    }
    // 3. 挖透空：方向噪声（低频 = 大缺口，高频 = 碎隙）；冠顶少挖，侧下多挖；叶团边缘（离团心远）更易挖掉
    for (const M of masses) M.r = 0;
    for (const c of clusters) if (c.limb >= 0) { const M = masses[c.limb]; M.r = Math.max(M.r, v3.len(v3.sub(c.p, M.c))); }
    cl = clusters.filter((c) => {
      const d = v3.norm([(c.p[0] - cc[0]) / (crownW * 0.5), (c.p[1] - cc[1]) / (crownH * 0.5), (c.p[2] - cc[2]) / (crownW * 0.5)]);
      const g = ng.noise3(d[0] * 1.6 + 3, d[1] * 1.6, d[2] * 1.6) * 0.65 + ng.noise3(d[0] * 4.2, d[1] * 4.2 + 7, d[2] * 4.2) * 0.35;
      const M = c.limb >= 0 ? masses[c.limb] : null;
      const edge = M && M.r > 0 ? v3.len(v3.sub(c.p, M.c)) / M.r : 0.5;
      // g 约在 ±1、标准差 ~0.35：侧面约挖 1/4，冠顶约 1/10
      const q = -0.22 - 0.22 * smoothstep(0.2, 0.9, d[1]) + 0.1 * smoothstep(0.55, 1.0, edge);
      const keep = r2.random();
      return !(g < q && keep < 0.9);
    });
    // 团心、团半径、团底高度（按留下的叶簇重算）
    for (const M of masses) { M.c = [0, 0, 0]; M.n = 0; M.r = 0; M.lo = 1e9; }
    for (const c of cl) if (c.limb >= 0) { const M = masses[c.limb]; M.c = v3.add(M.c, c.p); M.n++; }
    for (const M of masses) if (M.n) M.c = v3.mul(M.c, 1 / M.n);
    for (const c of cl) if (c.limb >= 0) { const M = masses[c.limb]; const d = v3.len(v3.sub(c.p, M.c)); M.r += d * d; M.lo = Math.min(M.lo, c.p[1]); }
    for (const M of masses) M.r = M.n ? Math.max(0.8, Math.sqrt(M.r / M.n) * 1.25) : 1;
    // 4. 填充簇补一根细枝连到最近的枝点（只进 LOD0 树皮），叶团不再悬空
    for (const c of cl) {
      if (!c.att || c.attD < 0.35) continue;
      const a = c.att.p, e = v3.lerp(a, c.p, 0.82);
      const mid = v3.add(v3.lerp(a, e, 0.5), [0, -0.12 * c.attD, 0]);
      const r0 = clamp(c.att.r * 0.6, 0.012, 0.035);
      branches.push({ pts: [a, mid, e], rad: [r0, r0 * 0.75, r0 * 0.45], depth: 3, limb: c.limb, twig: true });
    }
  }
  // 叶团级法线与明暗（阔叶）；其他树种退回单簇小球打光
  const massOf = (c) => (broad && c.limb >= 0 && masses[c.limb] && masses[c.limb].n ? masses[c.limb] : null);
  const massN = (p, M) => v3.norm(v3.add(v3.mul(v3.sub(p, M.c), 1 / M.r), [0, 0.45, 0]));
  // 团内明暗：团顶 1、团底 ~0.35；冠底的团更暗（仰视时冠底是阴影里的枝杈）
  const massLit = (p, M) => {
    const q = v3.mul(v3.sub(p, M.c), 1 / M.r);
    return clamp(0.32 + 0.68 * smoothstep(-0.9, 0.7, q[1] * 0.85 + v3.dot(v3.norm(q), bentAt(p)) * 0.35), 0.25, 1);
  };

  // ------------------------------------------------------------------ geometry
  function emitWood(gb, maxDepth, radials, minR, minDepth = 0) {
    for (const b of branches) {
      if (b.depth > maxDepth || b.depth < minDepth) continue;
      if (b.rad[0] < minR) continue;
      const radial = radials[Math.min(radials.length - 1, b.depth)];
      // decimate points for lower LODs
      // r6：LOD0 的末级细枝（depth ≥ 3）也隔点取样——细枝弯折在叶卡后看不出，省约 1/4 树皮三角形
      const step = radials[0] <= 5 || (b.depth >= 3 && b.pts.length > 5) ? 2 : 1;
      const pts = [], rad = [];
      for (let i = 0; i < b.pts.length; i += step) { pts.push(b.pts[i]); rad.push(b.rad[i]); }
      if (pts[pts.length - 1] !== b.pts[b.pts.length - 1]) { pts.push(b.pts[b.pts.length - 1]); rad.push(b.rad[b.rad.length - 1]); }
      addTube(gb, pts, rad, {
        radial: b.twig ? 3 : radial, rect: patch, noise: nz, gnarl: b.depth === 0 ? S.gnarl * 0.45 : S.gnarl * 0.15, twist: S.twist, seed: b.pts.length,
        cap: b.depth > 0,
        fol: (t, p) => [clamp(0.45 + 0.55 * (b.depth === 0 ? 1 - smoothstep(trunkH * 0.7, trunkH + 1, p[1]) * 0.4 : depthAO(p)), 0.2, 1), 0, 0.5, sway(p)],
      });
    }
  }
  // bendMax：叶卡上半折弯量上限（0 = 平卡，2 三角形/张；> 0 时 4 三角形/张）
  function emitCards(gb, rngC, perCluster, sizeK = 1, keep = 1, bendMax = 0.22) {
    for (const c of cl) {
      if (keep < 1 && !rngC.chance(keep)) continue;
      const n = perCluster + (rngC.chance(0.4) ? 1 : 0);
      const bn = bentAt(c.p);
      const M = massOf(c);
      for (let i = 0; i < n; i++) {
        let up, side, sz, o;
        if (M) {
          // r8：叶卡从叶团向外、向侧伸出（团底的可下垂），轮廓由一枝枝叶片组成而不是光滑弧面
          const mn = massN(c.p, M);
          up = v3.norm(v3.add(v3.add(v3.mul(bn, 0.45), v3.mul(mn, 0.45)), [rngC.range(-0.7, 0.7), rngC.range(-0.3, 0.75), rngC.range(-0.7, 0.7)]));
          side = rotAxis(perp(up), up, rngC.random() * Math.PI * 2);
          sz = c.r * rngC.range(1.25, 1.8) * sizeK;
          o = v3.mad(v3.mad(c.p, up, -sz * 0.4), [rngC.range(-1, 1), rngC.range(-0.5, 0.5), rngC.range(-1, 1)], c.r * 0.3);
        } else {
          // cards point outward-up from the cluster centre, random roll
          up = v3.norm(v3.add(v3.mul(bn, 0.7), [rngC.range(-0.6, 0.6), rngC.range(0.2, 0.9), rngC.range(-0.6, 0.6)]));
          if (S.needles) up = v3.norm([up[0], Math.abs(up[1]) + 0.4, up[2]]);
          side = rotAxis(perp(up), up, rngC.random() * Math.PI * 2);
          sz = c.r * rngC.range(1.35, 1.85) * sizeK * (S.needles ? 0.8 : 1);
          o = v3.mad(v3.mad(c.p, up, -sz * (S.needles ? 0.6 : 0.45)), [rngC.range(-1, 1), rngC.range(-0.5, 0.5), rngC.range(-1, 1)], c.r * 0.25);
        }
        const rect = cellRect(S.leafCells[Math.floor(rngC.random() * S.leafCells.length)], GRID, 0.0);
        const ao0 = depthAO(c.p);
        if (M) {
          const upW = v3.mul(up, 0.1);
          addCard(gb, o, up, side, sz * 0.92, sz, rect,
            (p) => v3.norm(v3.add(v3.add(v3.mul(bentAt(p), 0.5), v3.mul(massN(p, M), 0.6)), upW)),
            (p, t) => {
              const lit = massLit(p, M);
              return [clamp(ao0 * (0.3 + 0.75 * lit) * (0.82 + 0.22 * t), 0.06, 1), t * smoothstep(0.3, 0.9, ao0) * smoothstep(0.55, 1, lit), c.rnd, sway(p)];
            },
            bendMax > 0 ? rngC.range(0.0, bendMax) : 0, rngC.chance(0.5));
          continue;
        }
        // lumpy lighting: each foliage cluster shades like a small sphere (lit top, dark underside)
        const lumpN = (p) => v3.norm(v3.add(v3.sub(p, c.p), v3.mul(bn, c.r * 0.35)));
        addCard(gb, o, up, side, sz * 0.92, sz, rect,
          (p) => v3.norm(v3.add(v3.add(v3.mul(bentAt(p), 0.6), v3.mul(lumpN(p), 0.65)), v3.mul(up, 0.1))),
          (p, t) => { const ln = lumpN(p); const lo = smoothstep(-0.7, 0.6, ln[1] * 0.8 + v3.dot(ln, bn) * 0.4); return [clamp(ao0 * (0.5 + 0.55 * lo) * (0.8 + 0.25 * t), 0.06, 1), t * smoothstep(0.3, 0.9, ao0) * lo, c.rnd, sway(p)]; },
          rngC.range(0.0, 0.18), rngC.chance(0.5));
      }
    }
  }
  // k-means（固定 6 次迭代）：pts → count 个中心与归属
  function kmeans(pts, count, r2) {
    let cent = [];
    for (let i = 0; i < count; i++) cent.push(pts[Math.floor(r2.random() * pts.length)].slice());
    const assign = new Int32Array(pts.length);
    for (let it = 0; it < 6; it++) {
      for (let i = 0; i < pts.length; i++) {
        let best = 1e9, bi = 0;
        for (let k = 0; k < count; k++) { const d = v3.len(v3.sub(pts[i], cent[k])); if (d < best) { best = d; bi = k; } }
        assign[i] = bi;
      }
      const acc = cent.map(() => [0, 0, 0, 0]);
      for (let i = 0; i < pts.length; i++) { const a = acc[assign[i]]; a[0] += pts[i][0]; a[1] += pts[i][1]; a[2] += pts[i][2]; a[3]++; }
      cent = acc.map((a, k) => (a[3] ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]] : cent[k]));
    }
    return { cent, assign };
  }
  function clusterBlobs(count, list = clusters) {
    // greedy merge of clusters into `count` blobs (k-means, few iterations)
    const pts = list.map((c) => c.p);
    if (pts.length <= count) return list.map((c) => ({ p: c.p, r: c.r * 1.25, rnd: c.rnd }));
    const r2 = new RNG('km' + seed + species + count);
    const { cent, assign } = kmeans(pts, count, r2);
    const out = [];
    for (let k = 0; k < count; k++) {
      let rmax = 0, n = 0;
      for (let i = 0; i < pts.length; i++) if (assign[i] === k) { rmax = Math.max(rmax, v3.len(v3.sub(pts[i], cent[k])) + list[i].r * 0.8); n++; }
      if (!n) continue;
      out.push({ p: cent[k], r: Math.max(rmax * 0.85, S.clusterR[1] * scale), rnd: r2.random() });
    }
    return out;
  }
  // r8：按叶团分配的叶团块（阔叶各级 LOD 共用）：每个叶团按叶簇数分到若干块，块只在本团内聚类，
  // 远近各级的轮廓都是同一组叶团、同样的透空
  function massBlobs(total) {
    const N = cl.length, out = [];
    const r2 = new RNG('kmM' + seed + species + total);
    for (let m = 0; m < masses.length; m++) {
      const mem = cl.filter((c) => c.limb === m);
      if (!mem.length) continue;
      const k = clamp(Math.round((total * mem.length) / N), 1, mem.length);
      const pts = mem.map((c) => c.p);
      const { cent, assign } = kmeans(pts, k, r2);
      for (let j = 0; j < k; j++) {
        let rmax = 0, n = 0;
        for (let i = 0; i < pts.length; i++) if (assign[i] === j) { rmax = Math.max(rmax, v3.len(v3.sub(pts[i], cent[j])) + mem[i].r * 0.8); n++; }
        if (!n) continue;
        out.push({ p: cent[j], r: Math.max(rmax * 0.85, S.clusterR[1] * scale), rnd: r2.random(), M: masses[m], n });
      }
    }
    return out;
  }
  // 块数不足叶团数 2 倍时（LOD2、LOD3）整冠聚类（块数不超），每块就近挂到一个叶团上打光
  const blobsOf = (count) => {
    if (!broad) return clusterBlobs(count);
    if (count >= 2 * masses.filter((M) => M.n).length) return massBlobs(count);
    return clusterBlobs(count, cl).map((b) => {
      let best = 1e9, bm = null;
      for (const M of masses) if (M.n) { const d = v3.len(v3.sub(b.p, M.c)); if (d < best) { best = d; bm = M; } }
      return { ...b, M: bm };
    });
  };
  // r8：暗叶团块只留在叶卡盖得住的地方——半径封顶（kR × 叶簇半径上限），块内 ≥ 5 簇、块心近旁 ≥ 5 个叶簇，
  // 并下沉 sink × 半径；稀疏的叶团（冠顶、透空边）里不再露出一颗颗多面体暗球
  function coveredBlobs(blobs, inflate, kR, sink) {
    const rMax = (S.clusterR[1] * Math.sqrt(scale) * kR) / inflate;
    return blobs.map((b) => ({ ...b, r: Math.min(b.r, rMax), p: v3.add(b.p, [0, -sink * Math.min(b.r, rMax), 0]) }))
      .filter((b) => !(b.n < 5) && cl.reduce((k, c) => k + (v3.len(v3.sub(c.p, b.p)) < c.r + b.r * inflate * 0.7 ? 1 : 0), 0) >= 5);
  }
  // dark < 1：只作冠内暗部的叶团（LOD0）——压暗、去掉受光梢，叶卡之间的空隙里不再露出一个个亮绿"苔球"
  function emitBlobs(gb, blobs, seg, inflate, rectSel, dark = 1) {
    for (const b of blobs) {
      const bn = bentAt(b.p);
      const ax = v3.norm([bn[0] * 0.3, 1, bn[2] * 0.3]);
      const b1 = perp(ax), b2 = v3.cross(ax, b1);
      const flat = S.flat;
      const ao0 = depthAO(b.p);
      const M = b.M;
      addBlob(gb, b.p, ax, b1, b2, b.r * inflate * flat, b.r * inflate, b.r * inflate * 0.95, {
        lon: seg[0], lat: seg[1], rect: rectSel, pointy: 0, lump: M ? 0.42 : 0.34, noise: nz, seed: b.rnd * 7,
        // (r5) clump normal weighted up: every clump keeps its own sunlit cap and shaded underside, so a
        // crown reads as a mosaic of lit pads at a distance instead of one smooth ball
        // r8：阔叶按叶团打光（团顶亮、团底暗），块与块之间不再各自一颗小球
        normalFn: M
          ? (p, nl) => v3.norm(v3.add(v3.add(v3.mul(nl, 0.4), v3.mul(bentAt(p), 0.4)), v3.mul(massN(p, M), 0.55)))
          : (p, nl) => v3.norm(v3.add(v3.mul(nl, 0.68), v3.mul(bentAt(p), 0.55))),
        fol: (p, nl, ph) => {
          const out = v3.dot(nl, bentAt(p));
          const lit = M ? massLit(p, M) : 1;
          const shade = M ? (0.3 + 0.75 * lit) * (0.8 + 0.2 * smoothstep(-0.6, 0.8, out)) : (0.45 + 0.55 * smoothstep(-0.6, 0.8, out)) * (0.7 + 0.3 * ph);
          return [clamp(ao0 * shade * dark, 0.06, 1), smoothstep(0.5, 1, ph) * smoothstep(0, 0.9, out) * ao0 * (dark < 1 ? 0 : 1) * (M ? smoothstep(0.5, 1, lit) : 1), b.rnd, sway(p)];
        },
      });
    }
  }

  const lods = [];
  // LOD0
  {
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    // r6：细枝下限 6 mm → 12 mm（更细的末梢在 4K 下也不足一像素、且藏在叶卡后，perf：L0 bark 偏重）
    emitWood(bark, 9, shrubby ? [4, 3] : [11, 7, 5, 4, 3], shrubby ? 0.006 : 0.012);
    const rC = new RNG('cards' + seed + species);
    emitCards(card, rC, S.cards + 1, 1.12);
    if (S.inner > 0) {
      // r8：阔叶的冠内暗团按叶团收在团心偏下（缩小、多分段），透空处不再露出多面体的暗团
      // 只给叶簇够多（≥ 4）的块，并沉到块心偏下：稀疏处冠隙里不再露出暗团
      let inner = blobsOf(Math.max(4, Math.round(cl.length * 0.18)));
      if (broad) inner = coveredBlobs(inner, (0.42 * S.inner + 0.12) * 0.68 * 0.8, 1.1, 0.25);
      emitBlobs(blob, inner, broad ? [7, 5] : [6, 4], (0.42 * S.inner + 0.12) * 0.68 * (broad ? 0.8 : 1), patch, 0.55);
    }
    lods.push({ bark: bark.build(), blob: blob.count ? blob.build() : null, card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  // LOD1
  {
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    emitWood(bark, shrubby ? 0 : 1, [6, 4], 0.04);
    // r8：阔叶多出一级粗些的二级枝（3 边、隔点取样、≥ 10 cm），仰视时冠底与冠隙里能看到枝杈
    if (broad) emitWood(bark, 2, [3, 3, 3], 0.1, 2);
    // r6：叶卡缩小叶片 + 掠射淡出后，中景叶团从叶卡间露出成一个个光滑的"苔球"（4K 镜头 6、2）：
    // 叶团略缩、压暗成冠内阴影，叶卡放大一档盖住轮廓（叶卡 2 三角形/张，总量不变）
    // r8：阔叶中景以叶卡为主（每簇 2~3 张平卡，与 LOD0 同样的叶团朝向与明暗），暗叶团块缩小、封顶，
    // 只作冠内阴影——4K 下 110~280 px 高的树不再露出多面体叶团（与 LOD0 轮廓一致）
    // 桃杏冠小而疏，暗块露出来就是一颗颗"橄榄"：不要暗块，多一张叶卡
    if (broad && species !== 'peach') emitBlobs(blob, coveredBlobs(blobsOf(20), 0.44, 1.1, 0.2), [6, 4], 0.44, patch, 0.72);
    else emitBlobs(blob, blobsOf(species === 'shrub' ? 7 : species === 'thicket' ? 22 : 30), [6, 4], 0.58, patch, 0.62);
    // fewer, larger leaf cards keep a leafy, broken silhouette at mid range (the blobs are only the dark body)
    const rC = new RNG('cards1' + seed + species);
    if (broad) emitCards(card, rC, species === 'peach' ? 3 : 2, 1.3, 1.0, 0);
    else emitCards(card, rC, 1, 1.62, S.needles ? 0.8 : 1.0);
    lods.push({ bark: bark.count ? bark.build() : null, blob: blob.count ? blob.build() : null, card: card.build(), tris: bark.triangles + blob.triangles + card.triangles });
  }
  // LOD2 (≈ 10-40 px): a smaller dark core + big leaf cards on part of the clusters, so mid-range crowns
  // keep a broken, tufted silhouette with sunlit pads and dark gaps (not a smooth "cauliflower")
  {
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    if (!shrubby) emitWood(bark, S.stems[1] > 1 ? 1 : 0, [5, 3], 0.06);
    // (r5) more, smaller clumps: every clump shades like a small sphere (sunlit cap, dark underside), so the
    // crown reads as a mosaic of lit pads and dark holes at 10-40 px instead of a few smooth lobes
    emitBlobs(blob, blobsOf(species === 'shrub' ? 5 : species === 'peach' ? 9 : species === 'thicket' ? 12 : 15), [5, 3], species === 'shrub' ? 0.95 : 0.7, patch);
    if (species !== 'shrub') emitCards(card, new RNG('cards2' + seed + species), 1, 1.75, species === 'thicket' ? 0.4 : species === 'peach' ? 0.55 : 0.5);
    lods.push({ bark: bark.count ? bark.build() : null, blob: blob.build(), card: card.count ? card.build() : null, tris: bark.triangles + blob.triangles + card.triangles });
  }
  // LOD3
  {
    const bark = new GeoBuilder(), blob = new GeoBuilder();
    if (S.stems[1] > 1 && !shrubby) emitWood(bark, 0, [4], 0.1);
    emitBlobs(blob, blobsOf(species === 'shrub' ? 2 : species === 'thicket' ? 6 : 5), [4, 3], 1.25, patch);
    lods.push({ bark: bark.count ? bark.build() : null, blob: blob.build(), tris: bark.triangles + blob.triangles });
  }
  // ------------------------------------------------------------------ r9：近景精模（阔叶、桃杏）
  // 第 8 轮 4K 人眼高度：L0 的叶卡约 1.5–2.3 m 一张，15–80 m 处读成一片片平的"剪纸"，叶团没有体积。
  // 精模与 L0 同一骨架、同一组叶团与透空（H、R、轮廓不变），叶簇拆成 4~6 个小叶丛，每丛 3~4 张约 1 m 的弯叶卡
  // （图集一格 = SPRAY_M 见方的真实枝梢，叶片按真实大小），小叶丛之间用细枝连回枝上；枝条全部出管、不隔点，
  // 主干根颈扩张 + 露根（util.js 的 flare / addRoots），枝领隆起。每株约 40–80 k 三角形。
  const buildNear = broad ? () => {
    const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder();
    const rN = new RNG(`treeNear:${species}:${seed}`);
    const peach = species === 'peach';
    // 枝：主干 16 边 + 根颈扩张；大枝 10 边、二级 7、三级 5；全部不隔点；枝领隆起
    // r9b：填充簇的连枝（b.twig）不再照搬 L0 的"连到最近枝点"——见下方"填充簇挂枝"
    for (const b of branches) {
      if (b.rad[0] < 0.005 || b.twig) continue;
      const radial = [16, 10, 7, 5, 4][Math.min(4, b.depth)];
      const trunk = !!b.trunk;
      const pts = b.pts, rad = b.rad;
      addTube(bark, pts, rad, {
        radial, rect: patch, noise: nz, gnarl: b.depth === 0 ? S.gnarl * 0.45 : S.gnarl * 0.15, twist: S.twist, seed: b.pts.length,
        cap: b.depth > 0,
        flare: trunk ? { k: peach ? 0.45 : 0.65, h: peach ? 0.35 : 0.9, lobes: 5, seed: seed % 97 } : undefined,
        collar: !trunk && !b.twig && b.depth <= 2 ? b.rad[0] * 1.6 : undefined,
        fol: (t, p) => [clamp(0.45 + 0.55 * (b.depth === 0 ? 1 - smoothstep(trunkH * 0.7, trunkH + 1, p[1]) * 0.4 : depthAO(p)), 0.2, 1), 0, 0.5, sway(p)],
      });
    }
    // 露根（只给单干、不太矮的树；地面在局部 y = 0）
    for (const b of branches) {
      if (!b.trunk) continue;
      const base = [b.pts[0][0], 0, b.pts[0][2]];
      addRoots(bark, base, b.rad[1] * (peach ? 0.9 : 1.05), {
        n: peach ? 3 : 4 + (seed % 2), seed: seed * 7 + 3, len: b.rad[1] * (peach ? 4 : 6), radial: 7, rect: patch, noise: nz,
        phase: (seed % 97) * 2.399, fol: () => [0.5, 0, 0.5, 0],
      });
    }
    // r9b：弯曲、渐细的短小枝（a → e）。先顺出枝方向略上拱、梢头微垂，侧向一点摆动；颜色随树皮（AO 下限抬高，逆光不成黑线）
    const twigTube = (a, e, r0, rTip, nSeg = 0) => {
      const ab = v3.sub(e, a), L = v3.len(ab);
      if (L < 0.06) return;
      const dir = v3.mul(ab, 1 / L), sd = perp(dir);
      const lift = v3.norm(v3.sub([0, 1, 0], v3.mul(dir, dir[1])));
      const n = nSeg || (L > 0.45 ? 5 : 4);
      const pts = [], rad = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, sn = Math.sin(Math.PI * t);
        const w = nz.noise3(a[0] * 3 + t * 1.7, a[1] * 3, a[2] * 3 + 5) * 0.1 * L;
        pts.push(v3.mad(v3.mad(v3.lerp(a, e, t), sd, w * sn), lift, 0.12 * L * sn * (1 - 0.6 * t)));
        rad.push(lerp(r0, rTip, Math.pow(t, 0.8)));
      }
      addTube(bark, pts, rad, { radial: r0 > 0.012 ? 4 : 3, rect: patch, cap: false, fol: (t, p) => [clamp(0.6 + 0.4 * depthAO(p), 0.55, 1), 0, 0.5, sway(p)] });
    };
    // r9b：填充簇挂枝。第 9 轮直接连到"最近的枝点"（只看枝的折点），连枝常有 2–4 m 长、多根汇到同一点，
    // 在天空前读成电线 / 脚手架（镜头 20 右侧槐）。现在：锚点取枝段上的最近点（不只折点）以及已挂好的叶簇中心，
    // 由近及远逐个挂（Prim 式，叶簇彼此串成一串小枝）；连枝长度上限 hangMax，挂不上的叶簇不连（叶丛自己成团，不画线）。
    const hangMax = peach ? 0.7 : 1.0;
    const segs = [];
    for (const b of branches) {
      if (b.twig || b.trunk || b.depth < 1) continue;
      for (let i = 1; i < b.pts.length; i++) segs.push([b.pts[i - 1], b.pts[i], b.rad[i - 1], b.rad[i]]);
    }
    const nearSeg = (p) => {
      let best = 1e9, bq = null, br = 0;
      for (const [a, e, ra, re] of segs) {
        const ab = v3.sub(e, a), l2 = v3.dot(ab, ab) || 1e-9;
        const t = clamp(v3.dot(v3.sub(p, a), ab) / l2, 0, 1);
        const q = v3.mad(a, ab, t), d = v3.len(v3.sub(p, q));
        if (d < best) { best = d; bq = q; br = lerp(ra, re, t); }
      }
      return { d: best, q: bq, r: br };
    };
    // 挂上枝的叶簇 → 叶丛中心（r9c：挂不上的叶簇不在表里，整簇不画）。
    // 桃（冠径 4–6 m、镜头 14 只隔几米）：挂不上的叶簇不让它悬空，而是沿连线拉近到 hangMax 再挂（叶团略收拢）
    const hungAt = new Map();
    // r9c：离锚点 hangMax–chainMax 的叶簇不再悬空（r9b 不画连枝 → 天空前一团团与枝分离的叶），
    // 而是用 2–3 段短而弯、整体渐细的小枝接过去，每个中间节点再长一小丛叶（读成一根带叶的细枝，不是光杆）；
    // 更远的叶簇整簇不画（精模里不出现悬空叶团）。wayPts：中间节点 [位置, 所属叶簇]
    const chainMax = 2.4, wayPts = [];
    {
      const hung = []; // 已挂好的叶簇中心（可作为下一簇的锚点）
      const pend = [];
      for (const c of cl) {
        if (c.att && c.attD >= 0.35) pend.push({ c, a: nearSeg(c.p) });
        else { hung.push(c.p); hungAt.set(c, c.p); }
      }
      for (const P of pend) for (const h of hung) { const d = v3.len(v3.sub(P.c.p, h)); if (d < P.a.d) P.a = { d, q: h, r: 0.014 }; }
      while (pend.length) {
        let bi = 0;
        for (let i = 1; i < pend.length; i++) if (pend[i].a.d < pend[bi].a.d) bi = i;
        const P = pend[bi];
        if (!P.a.q || (P.a.d > chainMax && !peach)) break;
        pend.splice(bi, 1);
        const cp = P.a.d > hangMax && peach ? v3.lerp(P.a.q, P.c.p, hangMax / P.a.d) : P.c.p;
        const r0 = clamp(P.a.r * 0.55, peach ? 0.006 : 0.008, peach ? 0.014 : 0.02);
        if (P.a.d > hangMax && !peach) {
          // 分段：节点沿连线均布、横向错开（各段方向不同，不成一条直线），半径按全长渐细
          const n = Math.ceil(P.a.d / (hangMax * 0.8));
          const ax = v3.norm(v3.sub(cp, P.a.q)), s1 = perp(ax), s2 = v3.cross(ax, s1);
          let prev = P.a.q;
          for (let k = 1; k <= n; k++) {
            const t = k / n;
            let w = v3.lerp(P.a.q, cp, k === n ? 0.92 : t);
            if (k < n) {
              const j = P.a.d / n * 0.3;
              w = v3.mad(v3.mad(w, s1, rN.range(-1, 1) * j), s2, rN.range(-1, 1) * j);
              hung.push(w); wayPts.push([w, P.c]);
              for (const Q of pend) { const d = v3.len(v3.sub(Q.c.p, w)); if (d < Q.a.d) Q.a = { d, q: w, r: 0.012 }; }
            }
            twigTube(prev, w, lerp(r0, r0 * 0.4, (k - 1) / n), lerp(r0, r0 * 0.4, t));
            prev = w;
          }
        } else {
          // 从锚点出发、停在叶簇中心前一点（叶丛把梢头盖住）
          twigTube(P.a.q, v3.lerp(P.a.q, cp, 0.9), r0, r0 * 0.4);
        }
        hung.push(cp); hungAt.set(P.c, cp);
        for (const Q of pend) { const d = v3.len(v3.sub(Q.c.p, cp)); if (d < Q.a.d) Q.a = { d, q: cp, r: 0.014 }; }
      }
    }
    // 叶：每个叶簇拆成小叶丛
    const sprayM = SPRAY_M;
    // 一个小叶丛：q 处 nC 张约 1 m 的弯叶卡（mn = 朝外方向，M = 叶团，ao0 = 冠内深度，rnd = 颜色随机）
    const spray = (q, mn, bn, M, ao0, rnd, nC, szK) => {
      for (let i = 0; i < nC; i++) {
        const up = v3.norm(v3.add(v3.add(v3.mul(mn, 0.5), v3.mul(bn, 0.3)), [rN.range(-0.85, 0.85), rN.range(-0.35, 0.85), rN.range(-0.85, 0.85)]));
        const side = rotAxis(perp(up), up, rN.random() * Math.PI * 2);
        const sz = sprayM * rN.range(0.72, 1.1) * szK;
        const o = v3.mad(v3.mad(q, up, -sz * 0.38), [rN.range(-1, 1), rN.range(-0.5, 0.5), rN.range(-1, 1)], 0.08);
        const rect = cellRect(S.leafCells[Math.floor(rN.random() * S.leafCells.length)], GRID, 0.0);
        const nf = (p) => (M ? v3.norm(v3.add(v3.add(v3.mul(bentAt(p), 0.45), v3.mul(massN(p, M), 0.6)), v3.mul(up, 0.15))) : v3.norm(v3.add(v3.mul(bentAt(p), 0.8), v3.mul(up, 0.2))));
        const folF = (p, t) => {
          const lit = M ? massLit(p, M) : 0.7;
          return [clamp(ao0 * (0.3 + 0.75 * lit) * (0.8 + 0.25 * t), 0.06, 1), t * smoothstep(0.3, 0.9, ao0) * smoothstep(0.55, 1, lit), rnd, sway(p)];
        };
        const bend = rN.range(0.08, 0.3), flip = rN.chance(0.5);
        addCard(card, o, up, side, sz * 0.94, sz, rect, nf, folF, bend, flip);
      }
    };
    // r9c：桃不用叶卡，改成"单叶几何"——叶簇长出一根根 20–45 cm 的新梢，梢上互生一片片三维叶片（每片 2 个三角形，
    // 沿主脉对折、叶尖下垂），梢中下部开花（六边形小片）。叶片 / 花的 uv 落在图集里已画好的某片桃叶 / 桃花内部
    // （atlas.js 的 LEAF_GLYPHS），所以既不放大拉伸贴图，也没有卡片的直边、十字与扇形轮廓。
    // r9b 的问题（镜头 14 左上，离机位约 10–20 m）：0.45–0.65 m 的十字平卡掠射时压成条纹、直边与三角形轮廓清楚、叶片糊。
    const GL = peach ? peachGlyphs() : null;
    const leafFol = (p, M, ao0, rnd, t, aoMin = 0.06) => {
      const lit = M ? massLit(p, M) : 0.7;
      return [clamp(ao0 * (0.3 + 0.75 * lit) * (0.8 + 0.25 * t), aoMin, 1), t * smoothstep(0.3, 0.9, ao0) * smoothstep(0.55, 1, lit), rnd, sway(p)];
    };
    const massNf = (p, M, n) => {
      const m = M ? v3.add(v3.mul(bentAt(p), 0.45), v3.mul(massN(p, M), 0.6)) : v3.mul(bentAt(p), 0.8);
      return v3.norm(v3.add(m, v3.mul(n, 0.3)));
    };
    // 一片叶：b 叶基、d 主脉方向、e 叶面横向（单位），L 叶长；叶面对折（两侧沿法线抬起）、叶尖按 droop 下垂
    const blade = (b, d, e, L, M, ao0, rnd, tt) => {
      const g = GL.leaves[Math.floor(rN.random() * GL.leaves.length)];
      const [gx, gy, ga, gL, gW] = g;
      const ca = Math.cos(ga), sa = Math.sin(ga);
      const uvAt = (t, s) => { const lx = s * gW, ly = -(0.05 + 0.88 * t) * gL; return [(gx + lx * ca - ly * sa) / ATLAS_SIZE, (gy + lx * sa + ly * ca) / ATLAS_SIZE]; };
      let n = v3.cross(d, e);
      if (n[1] < 0) n = v3.mul(n, -1);
      const hw = L * 0.15, fold = rN.range(0.15, 0.45) * hw;
      const tip = v3.add(v3.mad(b, d, L), [0, -L * rN.range(0.05, 0.25), 0]);
      const mid = v3.mad(v3.mad(b, d, L * 0.38), n, fold);
      const lp = v3.mad(mid, e, -hw), rp = v3.mad(mid, e, hw);
      const ids = [];
      for (const [p, t, sx] of [[b, 0, 0], [lp, 0.38, -0.62], [tip, 1, 0], [rp, 0.38, 0.62]]) {
        const nn = massNf(p, M, n), f = leafFol(p, M, ao0, rnd, tt), uv = uvAt(t, sx);
        ids.push(card.v(p[0], p[1], p[2], nn[0], nn[1], nn[2], uv[0], uv[1], f[0], f[1], f[2], f[3]));
      }
      card.tri(ids[0], ids[1], ids[2]); card.tri(ids[0], ids[2], ids[3]);
    };
    // 一朵花：c 花心、n 朝向；六边形（4 个三角形），uv 落在图集里一朵画好的桃花上
    const blossom = (c, n, D, M, ao0, rnd) => {
      const g = GL.flowers[Math.floor(rN.random() * GL.flowers.length)];
      const [gx, gy, gr] = g;
      const e1 = perp(n), e2 = v3.cross(n, e1), a0 = rN.random() * Math.PI;
      const ids = [];
      for (let k = 0; k < 6; k++) {
        const a = a0 + k * Math.PI / 3, ca = Math.cos(a), sa = Math.sin(a);
        const p = v3.mad(v3.mad(c, e1, ca * D * 0.5), e2, sa * D * 0.5);
        const nn = massNf(p, M, n), f = leafFol(p, M, Math.max(ao0, 0.6), rnd, 0.6, 0.5);
        ids.push(card.v(p[0], p[1], p[2], nn[0], nn[1], nn[2], (gx + ca * gr * 1.1) / ATLAS_SIZE, (gy + sa * gr * 1.1) / ATLAS_SIZE, f[0], f[1], f[2], f[3]));
      }
      card.tri(ids[0], ids[1], ids[2]); card.tri(ids[0], ids[2], ids[3]); card.tri(ids[0], ids[3], ids[4]); card.tri(ids[0], ids[4], ids[5]);
    };
    // 一根新梢：s0 起点、dir 方向、Ls 长；梢上每 3–4 cm 一片叶（2/5 叶序），梢头 2–3 片簇生；flowers = 花数
    const shoot = (s0, dir, Ls, M, ao0, rnd, flowers) => {
      const sd = perp(dir);
      const p1 = v3.add(v3.mad(v3.mad(s0, dir, Ls * 0.5), sd, rN.range(-0.04, 0.04)), [0, 0.03 * Ls, 0]);
      const p2 = v3.add(v3.mad(s0, dir, Ls), [0, -rN.range(0, 0.12) * Ls, 0]);
      addTube(bark, [s0, p1, p2], [0.0045, 0.003, 0.0016], { radial: 3, rect: patch, cap: false, fol: (t, p) => [clamp(0.6 + 0.4 * depthAO(p), 0.55, 1), 0, 0.5, sway(p)] });
      const at = (t) => (t < 0.5 ? v3.lerp(s0, p1, t * 2) : v3.lerp(p1, p2, t * 2 - 1));
      const tan = (t) => v3.norm(t < 0.5 ? v3.sub(p1, s0) : v3.sub(p2, p1));
      let phi = rN.random() * 6.28, fl = flowers;
      const gap = rN.range(0.03, 0.04);
      for (let t = rN.range(0.12, 0.25); t < 0.97; t += gap / Ls) {
        const q = at(t), tg = tan(t);
        phi += 2.4;
        const s1 = perp(tg), s2 = v3.cross(tg, s1);
        const rad = v3.add(v3.mul(s1, Math.cos(phi)), v3.mul(s2, Math.sin(phi)));
        if (fl > 0 && t < 0.75 && rN.chance(0.75)) {
          // 花贴着梢开（花梗极短），朝外；常两朵并生
          const n2 = fl > 1 && rN.chance(0.45) ? 2 : 1;
          for (let k = 0; k < n2; k++) {
            fl--;
            const rk = k ? rotAxis(rad, tg, rN.range(0.9, 1.6)) : rad;
            blossom(v3.mad(q, rk, 0.016), v3.norm(v3.add(v3.add(rk, v3.mul(tg, 0.4)), [0, 0.25, 0])), rN.range(0.055, 0.07), M, ao0, rnd);
          }
        }
        const th = rN.range(0.55, 1.0);
        const d = v3.norm(v3.add(v3.add(v3.mul(tg, Math.cos(th)), v3.mul(rad, Math.sin(th))), [0, -rN.range(0.15, 0.5), 0]));
        const e = rotAxis(v3.norm(v3.cross(tg, rad)), d, rN.range(-0.45, 0.45));
        blade(q, d, e, rN.range(0.095, 0.14) * (t > 0.8 ? 0.85 : 1), M, ao0, rnd, 0.4 + 0.6 * t);
      }
      // 梢头簇生 2–3 片嫩叶（略小、向前）
      const tg = tan(1), nt = 2 + (rN.chance(0.5) ? 1 : 0);
      for (let k = 0; k < nt; k++) {
        const s1 = perp(tg);
        const rad = rotAxis(s1, tg, phi + k * 2.1);
        const d = v3.norm(v3.add(v3.add(v3.mul(tg, 0.85), v3.mul(rad, 0.5)), [0, -0.1, 0]));
        blade(p2, d, v3.norm(v3.cross(tg, rad)), rN.range(0.07, 0.1), M, ao0, rnd, 1);
      }
    };
    // 叶簇（及其中间节点）→ 新梢
    const peachCluster = (cp, r, M, mn, bn, ao0, rnd, nS) => {
      for (let k = 0; k < nS; k++) {
        const s0 = v3.add(cp, v3.mul(rN.sphere(), r * 0.5 * Math.cbrt(rN.random())));
        const dir = v3.norm(v3.add(v3.add(v3.mul(mn, 0.6), v3.mul(bn, 0.2)), [rN.range(-0.8, 0.8), rN.range(-0.35, 0.8), rN.range(-0.8, 0.8)]));
        const outer = smoothstep(0.35, 0.85, ao0) * smoothstep(-0.4, 0.5, dir[1] + mn[1] * 0.5);
        const nf = rN.chance(0.35 + 0.6 * outer) ? 1 + Math.floor(rN.random() * 6 * outer + 0.5) : 0;
        shoot(s0, dir, rN.range(0.22, 0.42), M, ao0, rnd, nf);
      }
    };
    for (const c of cl) {
      if (!hungAt.has(c)) continue;   // r9c：挂不上的叶簇不画（不留悬空叶团）
      const cp = hungAt.get(c);
      const bn = bentAt(cp);
      const M = massOf(c);
      const mn = M ? massN(cp, M) : bn;
      const ao0 = depthAO(cp);
      if (peach) { peachCluster(cp, c.r, M, mn, bn, ao0, c.rnd, Math.round(c.r * 32) + (rN.chance(0.5) ? 1 : 0)); continue; }
      const nSub = clamp(Math.round(c.r / NEAR_SUB) + (rN.chance(0.5) ? 1 : 0), 2, 7);
      for (let s = 0; s < nSub; s++) {
        // 小叶丛中心：簇内随机，偏向叶团外侧与上方（团心附近留空，透出枝干）
        const rs = rN.sphere();
        const q = v3.add(v3.add(cp, v3.mul(rs, c.r * 0.8 * Math.cbrt(0.15 + 0.85 * rN.random()))), v3.mul(mn, c.r * 0.25));
        // 细枝把小叶丛连回叶簇中心（叶簇本身挂在枝梢上）。r9b：弯曲渐细、最长 0.6 m（梢头停在叶丛里）
        const lq = v3.len(v3.sub(q, cp));
        if (lq > 0.18) twigTube(cp, lq > 0.6 ? v3.lerp(cp, q, 0.6 / lq) : q, 0.009, 0.0035, 2);
        spray(q, mn, bn, M, ao0, c.rnd, NEAR_CARDS + (rN.chance(0.5) ? 1 : 0), NEAR_SZ);
      }
    }
    // r9c：分段连枝的中间节点各长一小丛叶（2–3 张卡 / 桃无此情形）
    for (const [w, c] of wayPts) {
      const M = massOf(c), bn = bentAt(w);
      spray(w, M ? massN(w, M) : bn, bn, M, depthAO(w), c.rnd, 2 + (rN.chance(0.4) ? 1 : 0), 0.8);
    }
    // 末级枝的外段也长叶（L0 里叶只在枝梢的叶簇上，近看冠顶是一根根细杆顶着一团叶——"棒棒糖"）
    for (const b of branches) {
      if (b.trunk || b.twig || b.depth < S.depth || b.pts.length < 4) continue;
      const M = broad && b.limb >= 0 && masses[b.limb] && masses[b.limb].n ? masses[b.limb] : null;
      const n = 1 + (rN.chance(0.5) ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const t = rN.range(0.35, 0.8);
        const q = b.pts[Math.floor(t * (b.pts.length - 1))];
        const bn = bentAt(q);
        if (peach) { peachCluster(q, 0.2, M, M ? massN(q, M) : bn, bn, depthAO(q), rN.random(), 3); continue; }
        spray(q, M ? massN(q, M) : bn, bn, M, depthAO(q), rN.random(), 2, 0.85);
      }
    }
    // 冠内暗核：与 L0 相同（只作阴影，近景材质会把它的轮廓镂成叶片）
    if (S.inner > 0 && !peach) {
      const inner = coveredBlobs(blobsOf(Math.max(4, Math.round(cl.length * 0.18))), (0.42 * S.inner + 0.12) * 0.68 * 0.8, 1.1, 0.3);
      emitBlobs(blob, inner, [7, 5], (0.42 * S.inner + 0.12) * 0.68 * 0.7, patch, 0.5);
    }
    return { bark: bark.build(), blob: blob.count ? blob.build() : null, card: card.build(), tris: bark.triangles + blob.triangles + card.triangles };
  } : undefined;
  return { H, R, lods, clusters: cl.length, branches: branches.length, buildNear, nearPxK: broad ? 0.5 : undefined };
}
