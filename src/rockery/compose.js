// 叠石构图：把变体库里的石块组织成驳岸、叠山石面、蹬道、山洞、孤赏石组、湖岸点石。
// 归属：rockery。与世界无关（地面高度、朝向由调用者以函数给出），test() 与 build() 共用。
//
// 约定：几何体底面在 y≈0；朝向 rotY 使本地 +x 对齐给定切线；ground(x,z) → 地面高度。
// 每个函数返回占地记录 [{x,z,r}]（调用者登记到 engine.footprints）。

const lerp = (a, b, t) => a + (b - a) * t;

/** 折线 → 按弧长等距重采样（step 米），返回 [{x,z,tx,tz,s}] */
export function resample(pts, step) {
  const out = [];
  let acc = 0, carry = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const tx = (bx - ax) / L, tz = (bz - az) / L;
    let d = carry;
    while (d <= L) { out.push({ x: ax + tx * d, z: az + tz * d, tx, tz, s: acc + d }); d += step; }
    carry = d - L; acc += L;
  }
  return out;
}

/** 本地 +x 对齐切线 (tx,tz) 的 rotY */
export const yawOf = (tx, tz) => Math.atan2(-tz, tx);

/** 让变体 box 精确缩放到目标尺寸 [L(沿切线), h, d(进深)] */
function fit(batch, set, v, L, h, d) {
  const b = batch.box(set, v);
  return [L / (b.max.x - b.min.x), h / Math.max(0.05, b.max.y), d / (b.max.z - b.min.z)];
}

/**
 * 青石驳岸（自然式叠石驳岸）。
 * @param {RockBatch} batch
 * @param {RNG} rng
 * @param {number[][]} pts   岸线折线 [[x,z]…]（水线位置）
 * @param {object} o
 *   ground(x,z)   岸上地坪高度
 *   toWater(x,z)  → [nx,nz] 指向水面的单位向量
 *   lod(x,z)      → 0 精模 / 1 粗模
 *   bottom        墙脚高度（水下，默认 -0.5）
 *   face          墙面相对水线的外移（米，默认 0.12，略伸入水中盖住地形的直立岸）
 */
export function revetment(batch, rng, pts, o) {
  const fp = [];
  const bottom = o.bottom ?? -0.5;
  const face = o.face ?? 0.12;
  const total = resample(pts, 0.25);
  if (total.length < 3) return fp;
  const at = (s) => total[Math.min(total.length - 1, Math.max(0, Math.round(s / 0.25)))];
  const len = total[total.length - 1].s;
  // r2：按景区等级的驳岸变体：'ashlar' 条石规整驳岸（宫苑核心、御河）、'rubble' 虎皮石墙（一般院落临水）
  if (o.style === 'ashlar' || o.style === 'rubble') return dressedRevetment(batch, rng, total, len, at, o, fp, bottom, face);
  // 两皮石：下皮（入水）与上皮（压顶），接缝错开；偶有通高的大石
  for (const course of [0, 1]) {
    let s = rng.range(0, 0.6);
    while (s < len - 0.3) {
      const big = course === 1 && rng.chance(0.16);
      const L = big ? rng.range(1.4, 2.2) : course === 0 ? rng.range(0.9, 1.9) : rng.range(0.7, 1.6);
      const m = at(s + L / 2);
      const [nx, nz] = o.toWater(m.x, m.z);
      const lod = o.lod(m.x, m.z);
      // 很远处（lod 2）省去下皮：只露出水面 0.3 m，远看与上皮连成一体
      if (lod >= 2 && course === 0) { s += L * 0.85; continue; }
      const set = lod ? 'qingLo' : 'qing';
      // 岸顶：岸上 1.2 m 处的地坪（地形在 0.8 m 内直立到地坪）
      const top = o.ground(m.x - nx * 1.4, m.z - nz * 1.4) + rng.range(-0.08, 0.2) + (course === 1 && rng.chance(0.12) ? rng.range(0.2, 0.5) : 0);
      const H = Math.max(0.6, top - bottom);
      let y0, h, dep, f;
      // 下皮石块大、外凸（收分），盖住地形网格在水线处的斜坡；上皮略退进
      if (course === 0) {
        h = H * rng.range(0.45, 0.7); y0 = bottom + rng.range(-0.08, 0.05); dep = rng.range(1.0, 1.5); f = face + rng.range(0.2, 0.6);
      } else {
        y0 = big || lod >= 2 ? bottom : bottom + H * rng.range(0.3, 0.44);
        h = top - y0; dep = rng.range(0.8, 1.2); f = face + (big ? rng.range(0.15, 0.45) : rng.range(-0.05, 0.28));
      }
      // 石块中心：墙面在水线外 f 处，向岸内延伸 dep
      const cx = m.x + nx * (f - dep / 2), cz = m.z + nz * (f - dep / 2);
      const v = batch.pick(set, L, h, dep, rng);
      const yaw = yawOf(m.tx, m.tz) + rng.range(-0.1, 0.1);
      const sc = fit(batch, set, v, L * 1.12, h, dep);
      batch.add(set, v, [cx, y0, cz], yaw, sc, [rng.range(-0.03, 0.03), rng.range(-0.04, 0.04)]);
      if (course === 1) fp.push({ x: cx, z: cz, r: Math.max(L, dep) * 0.55 });
      s += L * rng.range(0.78, 0.92);
    }
  }
  // 压顶点石：每隔 6–16 m 一块略大的太湖石/青石半骑在岸沿上
  let s = rng.range(2, 8);
  while (s < len - 1) {
    const m = at(s);
    const [nx, nz] = o.toWater(m.x, m.z);
    const lod = o.lod(m.x, m.z);
    const taihu = rng.chance(0.35);
    const set = taihu ? (lod ? 'taihuLumpLo' : 'taihuLump') : (lod ? 'qingLo' : 'qing');
    const v = rng.int(0, 99);
    const sz = rng.range(0.9, 1.8);
    const px = m.x - nx * rng.range(0.1, 0.6), pz = m.z - nz * rng.range(0.1, 0.6);
    const y = o.ground(m.x - nx * 1.4, m.z - nz * 1.4) - 0.12 * sz;
    const b = batch.box(set, v);
    const k = sz / Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
    batch.add(set, v, [px, y, pz], rng.range(0, Math.PI * 2), [k, k * rng.range(0.7, 1.1), k], [rng.range(-0.06, 0.06), rng.range(-0.06, 0.06)]);
    fp.push({ x: px, z: pz, r: sz * 0.6 });
    s += rng.range(6, 16);
  }
  return fp;
}

/** 规整驳岸：条石（同皮等高、长条、对缝错开、墙面齐平）或虎皮石（小块乱石多皮、面平缝乱） */
function dressedRevetment(batch, rng, total, len, at, o, fp, bottom, face) {
  const ashlar = o.style === 'ashlar';
  const lod0 = o.lod(total[0].x, total[0].z);
  const set0 = lod0 ? 'qingLo' : 'qing';
  // 岸顶高按段取一次（规整驳岸顶面平直）
  const tops = [];
  for (let s = 0; s <= len; s += 4) { const m = at(s); const [nx, nz] = o.toWater(m.x, m.z); tops.push(o.ground(m.x - nx * 1.4, m.z - nz * 1.4)); }
  const topAt = (s) => tops[Math.min(tops.length - 1, Math.round(s / 4))];
  const courses = ashlar ? 3 : 4;
  for (let c = 0; c < courses; c++) {
    let s = ashlar ? (c % 2) * rng.range(0.6, 0.9) : rng.range(0, 0.5);
    while (s < len - 0.2) {
      const L = ashlar ? rng.range(1.5, 2.3) : rng.range(0.45, 1.05);
      const m = at(s + L / 2);
      const [nx, nz] = o.toWater(m.x, m.z);
      const lod = o.lod(m.x, m.z);
      const set = lod ? 'qingLo' : set0;
      const top = topAt(s) + (ashlar ? 0.06 : 0.02);
      const H = Math.max(0.6, top - bottom);
      const hC = H / courses;
      const y0 = bottom + c * hC + (ashlar ? 0 : rng.range(-0.1, 0.1) * hC);
      const h = ashlar ? hC * 1.02 : hC * rng.range(0.85, 1.35);
      const dep = ashlar ? rng.range(0.7, 0.9) : rng.range(0.5, 0.8);
      const f = face + (ashlar ? 0.04 : rng.range(0.0, 0.08)) - c * (ashlar ? 0.03 : 0.0);
      const cx = m.x + nx * (f - dep / 2), cz = m.z + nz * (f - dep / 2);
      const v = batch.pick(set, L, h, dep, rng);
      const yaw = yawOf(m.tx, m.tz) + (ashlar ? rng.range(-0.015, 0.015) : rng.range(-0.06, 0.06));
      batch.add(set, v, [cx, y0, cz], yaw, fit(batch, set, v, L * (ashlar ? 1.04 : 1.12), h, dep), ashlar ? [0, 0] : [rng.range(-0.03, 0.03), rng.range(-0.04, 0.04)]);
      if (c === courses - 1) fp.push({ x: cx, z: cz, r: Math.max(L, dep) * 0.55 });
      s += L * (ashlar ? 0.97 : rng.range(0.82, 0.95));
    }
  }
  return fp;
}

/**
 * 湖岸点石：岸线某点附近 1–4 块石头，半埋、半入水。
 * kind: 'taihu' | 'qing' | 'huang' | 'mix'
 */
export function shoreCluster(batch, rng, x, z, o) {
  const fp = [];
  const n = o.fan ? rng.int(3,6) : rng.int(1, 4);
  const side = o.fan ? rng.sign() : 1;
  const [nx, nz] = o.toWater(x, z);
  const lod = o.lod(x, z);
  for (let i = 0; i < n; i++) {
    const kind = o.kind === 'mix' ? rng.pick(['taihu', 'taihu', 'qing', 'huang']) : o.kind || 'taihu';
    const set = kind === 'taihu' ? (lod ? 'taihuLumpLo' : 'taihuLump') : kind === 'qing' ? (lod ? 'qingLo' : 'qing') : (lod ? 'huangLo' : 'huang');
    const v = rng.int(0, 99);
    const sz = (i === 0 ? rng.range(0.9, 1.7) : rng.range(0.4, 1.0)) * (o.scale ?? 1);
    // r5：点石多偏岸上（off > 0 向水里），只有少数探进浅水；水中的石块坐在湖底、露出水面足够高，
    // 不再是"漂在水面上的一小团"
    const along = o.fan ? side*i*.68+rng.range(-.25,.25) : rng.range(-1.6,1.6);
    const off = o.fan ? -.95+i*.24+rng.range(-.35,.35) : rng.range(-1.6,.5);
    let px = x + nz * along + nx * off, pz = z - nx * along + nz * off;
    let g = o.ground(px, pz);
    const b = batch.box(set, v);
    const k = sz / Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
    const h = b.max.y * k;
    if (g < 0 && h * 0.7 + g < 0.3) {
      // 水太深、露不出来：沿法线往岸上挪到水深 ≤ 0.25 m 处
      for (let t = 0; t < 6 && g < -0.25; t++) { px -= nx * 0.5; pz -= nz * 0.5; g = o.ground(px, pz); }
      if (g < -0.25) continue;
    }
    if (o.clear && !o.clear(px,pz,sz*.7)) continue;
    // 岸上埋 35–45%（水线附近埋得更深，像从坡里长出来）；水中坐底再埋 20%
    const bury = g >= 0 ? (g < 0.6 ? rng.range(0.4, 0.5) : rng.range(0.3, 0.4)) : 0.2;
    const y = g - bury * h;
    batch.add(set, v, [px, y, pz], rng.range(0, Math.PI * 2), [k, k * rng.range(0.75, 1.15), k], [rng.range(-0.12, 0.12), rng.range(-0.12, 0.12)]);
    fp.push({ x: px, z: pz, r: sz * 0.6 });
  }
  return fp;
}

/**
 * 太湖石孤赏石/峰石组：主峰一块 + 配石若干。
 * o: ground, height（主峰高，米），companions（配石数，默认 2–4），lod
 */
export function taihuGroup(batch, rng, x, z, o) {
  const fp = [];
  const H = o.height ?? 3;
  const v = o.variant ?? rng.int(0, 99);
  const b = batch.box('taihuPeak', v);
  const k = H / b.max.y * rng.range(0.95, 1.05);
  const wx = (b.max.x - b.min.x) * k, wz = (b.max.z - b.min.z) * k;
  // 底面取占地范围内的最低地面，再下沉 4% 高度（几何体本身已多留 4%）
  let g = Infinity;
  for (const [dx, dz] of [[0, 0], [wx * 0.3, 0], [-wx * 0.3, 0], [0, wz * 0.3], [0, -wz * 0.3]]) g = Math.min(g, o.ground(x + dx, z + dz));
  const yaw = o.yaw ?? rng.range(0, Math.PI * 2);
  batch.add('taihuPeak', v, [x, g - 0.02 * H, z], yaw, [k * rng.range(0.9, 1.1), k, k * rng.range(0.9, 1.1)]);
  fp.push({ x, z, r: Math.max(wx, wz) * 0.5 });
  const nC = o.companions ?? rng.int(2, 4);
  for (let i = 0; i < nC; i++) {
    const a = rng.range(0, Math.PI * 2), r = Math.max(wx, wz) * rng.range(0.45, 0.85);
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    const set = o.lod ? 'taihuLumpLo' : 'taihuLump';
    const vv = rng.int(0, 99);
    const bb = batch.box(set, vv);
    const sz = H * rng.range(0.18, 0.38);
    const kk = sz / Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    batch.add(set, vv, [px, o.ground(px, pz) - 0.06 * sz, pz], rng.range(0, Math.PI * 2), [kk, kk * rng.range(0.8, 1.2), kk]);
    fp.push({ x: px, z: pz, r: sz * 0.6 });
  }
  return fp;
}

/**
 * 黄石叠山石面：沿等高线（自下而上分 tiers 层）垒砌块石，正面朝外（下坡方向）。
 * @param {Array<{x,z,nx,nz}>} line  等高线点（≈1 m 间距），n 指向下坡
 * o: ground, tiers（默认 2–3）, height（单层高度范围 [a,b]）, lod, cave（山洞位置 0..1 或 null）
 */
export function yellowBand(batch, rng, line, o) {
  const fp = [];
  const tiers = o.tiers ?? rng.int(2, 3);
  const [ha, hb] = o.height ?? [0.9, 1.8];
  const n = line.length;
  if (n < 3) return fp;
  const tops = new Float32Array(n).fill(-1e9);   // 下层顶高（按点）
  const caveAt = o.cave != null ? Math.max(2, Math.min(n - 3, Math.floor(o.cave * n))) : -1;
  const caveHalf = 1;   // 洞口占 ±1 个点（≈2.3 m）
  const inGap = (k) => caveAt >= 0 && Math.abs(k - caveAt) <= caveHalf;
  const put = (p, W, h, dep, inset, y0, small) => {
    const lod = o.lod(p.x, p.z);
    const set = lod ? 'huangLo' : 'huang';
    const v = batch.pick(set, W, h, dep, rng);
    const fx = p.x - p.nx * inset, fz = p.z - p.nz * inset;
    const cx = fx - p.nx * dep / 2, cz = fz - p.nz * dep / 2;
    batch.add(set, v, [cx, y0, cz], yawOf(-p.nz, p.nx) + rng.range(-0.12, 0.12) + (rng.chance(0.3) ? Math.PI : 0),
      fit(batch, set, v, W, h, dep), [rng.range(-0.06, 0.06), rng.range(-0.08, 0.08)]);
    if (!small) fp.push({ x: cx, z: cz, r: Math.max(W, dep) * 0.6 });
  };
  for (let t = 0; t < tiers; t++) {
    // 上层缩短：两端随机收进
    const trim = (o.trim ?? 1) * (t ? 0.25 : 0.06);
    const i0 = Math.floor(rng.range(0, trim) * n), i1 = n - 1 - Math.floor(rng.range(0, trim) * n);
    let i = i0;
    while (i <= i1) {
      const W = rng.range(0.9, 2.4) * (t ? 0.9 : 1) * (o.wide ?? 1);
      const step = Math.max(1, Math.round(W * 0.85));
      const mid = Math.min(n - 1, i + (step >> 1));
      const p = line[mid];
      if (inGap(mid) && t < tiers) { i += step; continue; }
      const below = t ? tops[mid] : -1e9;
      if (t > 0 && below < -1e8) { i += step; continue; }
      const inset = o.setback ? o.setback(t, rng) : t * rng.range(0.6, 1.2) + rng.range(-0.3, 0.3);
      const dep = rng.range(1.2, 1.9) + t * 0.4;
      const gF = o.ground(p.x - p.nx * inset + p.nx * 0.2, p.z - p.nz * inset + p.nz * 0.2);
      const h = rng.range(ha, hb) * (1 - 0.15 * Math.min(t, 2)) * (t === 0 && rng.chance(0.18) ? 1.45 : 1);
      // r6：sink > 0 时底层按自身高度的一部分埋进坡面（横纹石层从坡里露出，而不是摆在草坪上的一摞块石）
      const y0 = Math.max(gF - 0.35 - (t ? 0 : (o.sink ?? 0) * h), below - rng.range(0.15, 0.4));
      put(p, W, h, dep, inset, y0, false);
      for (let k = i; k < Math.min(n, i + step); k++) tops[k] = Math.max(t ? tops[k] : -1e9, y0 + h);
      // 接缝处的小填石（略靠前、略低）
      if (rng.chance(0.35) && !inGap(Math.min(n - 1, i + step))) {
        const q = line[Math.min(n - 1, i + step)];
        const hs = h * rng.range(0.35, 0.6);
        put(q, rng.range(0.5, 0.9), hs, rng.range(0.6, 0.9), inset - rng.range(0.1, 0.4), Math.max(gF - 0.3, y0 + rng.range(-0.1, h - hs)), true);
      }
      i += step;
    }
  }
  // 山洞：洞口两侧是相邻石块，上架过梁石，洞内深处放一块背石（形成凹进的阴影）
  if (caveAt >= 0) {
    const p = line[caveAt];
    const tl = tops[Math.max(0, caveAt - caveHalf - 1)], tr = tops[Math.min(n - 1, caveAt + caveHalf + 1)];
    const g = o.ground(p.x, p.z);
    const yL = Math.min(tl, tr) > -1e8 ? Math.min(tl, tr) - 0.3 : g + 1.7;
    const lod = o.lod(p.x, p.z);
    const set = lod ? 'huangLo' : 'huang';
    const span = Math.min(3.6, (2 * caveHalf + 1) * 1.15 + 1.2);
    const lh = rng.range(0.85, 1.1);
    const v = batch.pick(set, span, lh, 2.0, rng);
    batch.add(set, v, [p.x - p.nx * 0.9, Math.max(yL, g + 1.6), p.z - p.nz * 0.9], yawOf(-p.nz, p.nx) + rng.range(-0.06, 0.06), fit(batch, set, v, span, lh, 2.0));
    const v2 = rng.int(0, 99);
    batch.add(set, v2, [p.x - p.nx * 3.0, g - 0.4, p.z - p.nz * 3.0], yawOf(-p.nz, p.nx), fit(batch, set, v2, span, Math.max(2.2, yL - g + 1.0), 1.6));
    // 洞口两侧的立石（补齐洞壁）
    for (const sd of [-1, 1]) {
      const q = line[Math.max(0, Math.min(n - 1, caveAt + sd * (caveHalf + 1)))];
      const vv = rng.int(0, 99);
      batch.add(set, vv, [q.x - q.nx * 1.4, g - 0.35, q.z - q.nz * 1.4], yawOf(-q.nz, q.nx) + Math.PI / 2 + rng.range(-0.2, 0.2), fit(batch, set, vv, 1.6, Math.max(1.8, yL - g + 0.3), 0.9));
    }
  }
  return fp;
}

/**
 * 蹬道：沿一条上山路线铺黄石踏步（每步一块扁平块石，顶面高出地面一点，两侧偶有护石）。
 * @param {number[][]} path [[x,z]…] 自下而上
 */
export function steps(batch, rng, path, o) {
  const fp = [];
  const pts = resample(path, o.tread ?? 0.95);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const lod = o.lod(p.x, p.z);
    const set = lod ? 'huangLo' : 'huang';
    const w = rng.range(1.3, 1.8), d = rng.range(0.75, 1.0), h = rng.range(0.28, 0.4);
    const v = batch.pick(set, w, h, d, rng);
    // 顶面 = 本步上坡边缘的地面 + 5 cm（形成踏步）
    const ux = p.x + p.tx * d * 0.45, uz = p.z + p.tz * d * 0.45;
    const top = Math.max(o.ground(ux, uz), o.ground(p.x, p.z)) + 0.06;
    batch.add(set, v, [p.x, top - h, p.z], yawOf(-p.tz, p.tx) + rng.range(-0.1, 0.1), fit(batch, set, v, w, h, d));
    if (rng.chance(0.3)) {
      const side = rng.sign();
      const sx = p.x - p.tz * side * (w / 2 + 0.35), sz = p.z + p.tx * side * (w / 2 + 0.35);
      const vv = rng.int(0, 99);
      const hh = rng.range(0.4, 0.9);
      batch.add(set, vv, [sx, o.ground(sx, sz) - 0.2, sz], rng.range(0, Math.PI * 2), fit(batch, set, vv, rng.range(0.6, 1.1), hh, rng.range(0.5, 0.9)));
    }
    fp.push({ x: p.x, z: p.z, r: w * 0.55 });
  }
  return fp;
}

/**
 * 黄石叠石堆（院中、殿后的小型假山）：底层 3–5 块围合，中层 2–3 块内收，顶上一块立石。
 * o: ground, height（总高，米）, lod
 */
export function yellowPile(batch, rng, x, z, o) {
  const fp = [];
  const H = o.height ?? 3;
  const set = o.lod ? 'huangLo' : 'huang';
  const R0 = H * rng.range(0.55, 0.75);
  const a0 = rng.range(0, Math.PI * 2);
  let top = -1e9;
  const g0 = o.ground(x, z);
  const levels = [
    { n: rng.int(3, 5), r: R0, h: [0.35, 0.5], w: [0.7, 1.0] },
    { n: rng.int(2, 3), r: R0 * 0.45, h: [0.3, 0.42], w: [0.55, 0.8] },
  ];
  let base = g0 - 0.15;
  for (const [li, lv] of levels.entries()) {
    let lvTop = -1e9;
    for (let i = 0; i < lv.n; i++) {
      const a = a0 + (i / lv.n) * Math.PI * 2 + rng.range(-0.35, 0.35);
      const r = lv.r * rng.range(0.7, 1.05);
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      const h = H * rng.range(lv.h[0], lv.h[1]), W = H * rng.range(lv.w[0], lv.w[1]), d = W * rng.range(0.6, 0.9);
      const v = batch.pick(set, W, h, d, rng);
      const y0 = li === 0 ? o.ground(px, pz) - 0.12 : base - rng.range(0.05, 0.2);
      batch.add(set, v, [px, y0, pz], -a + Math.PI / 2 + rng.range(-0.3, 0.3), fit(batch, set, v, W, h, d), [rng.range(-0.08, 0.08), rng.range(-0.08, 0.08)]);
      lvTop = Math.max(lvTop, y0 + h);
      if (li === 0) fp.push({ x: px, z: pz, r: W * 0.6 });
    }
    base = lvTop;
    top = lvTop;
  }
  // 中心填石 + 顶部立石
  const vc = batch.pick(set, R0 * 1.2, top - g0, R0 * 1.2, rng);
  batch.add(set, vc, [x, g0 - 0.15, z], rng.range(0, 6.28), fit(batch, set, vc, R0 * 1.3, Math.max(0.5, top - g0 - 0.1), R0 * 1.1));
  const hp = H - (top - g0) + 0.2;
  if (hp > 0.3) {
    const vp = batch.pick(set, hp * 0.55, hp, hp * 0.45, rng);
    batch.add(set, vp, [x + rng.range(-0.2, 0.2) * H, top - 0.2, z + rng.range(-0.2, 0.2) * H], rng.range(0, 6.28), fit(batch, set, vp, hp * 0.55, hp, hp * 0.45), [rng.range(-0.1, 0.1), rng.range(-0.1, 0.1)]);
  }
  fp.push({ x, z, r: R0 + H * 0.3 });
  return fp;
}
