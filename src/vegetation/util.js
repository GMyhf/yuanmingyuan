// 移植自 athenaion src/vegetation/util.js（MIT，见 NOTICE），圆明园植被通用几何工具。
// Small geometry / math helpers shared by the vegetation generators.
// Every generated geometry carries the same attribute layout so any mesh can use either the
// foliage or the bark material (and the shared custom depth material for alpha-tested shadows):
//   position (vec3), normal (vec3), uv (vec2: atlas coords), aFol (vec4), aAux (vec2)
//   aFol.x  = ambient occlusion / interior darkness (0 deep inside .. 1 outer surface)
//   aFol.y  = "tip" factor (young sunlit growth at the outside of clumps, 0..1)
//   aFol.z  = per-clump random (colour variation)
//   aFol.w  = wind sway weight (0 at the root .. 1 at the top / branch tips)
//   aAux    = bark coordinates in metres (x around the branch, y along) for bark shading
import * as THREE from 'three';

export class GeoBuilder {
  constructor() {
    this.p = []; this.n = []; this.uv = []; this.f = []; this.a = []; this.idx = [];
    this.count = 0;
    this.groups = [];
    this._groupStart = 0;
  }
  v(px, py, pz, nx, ny, nz, u, vv, f0, f1, f2, f3, a0 = 0, a1 = 0) {
    this.p.push(px, py, pz); this.n.push(nx, ny, nz); this.uv.push(u, vv);
    this.f.push(f0, f1, f2, f3); this.a.push(a0, a1);
    return this.count++;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  /** close the current material group (call between bark and foliage parts) */
  group(materialIndex) {
    const start = this._groupStart, count = this.idx.length - start;
    if (count > 0) this.groups.push({ start, count, materialIndex });
    this._groupStart = this.idx.length;
  }
  get triangles() { return this.idx.length / 3; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aFol', new THREE.Float32BufferAttribute(this.f, 4));
    g.setAttribute('aAux', new THREE.Float32BufferAttribute(this.a, 2));
    const I = this.count > 65535 ? Uint32Array : Uint16Array;
    g.setIndex(new THREE.BufferAttribute(new I(this.idx), 1));
    for (const gr of this.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------- tiny vec3 helpers (arrays)
export const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};

/** any unit vector perpendicular to n */
export function perp(n) {
  const a = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  return v3.norm(v3.cross(n, a));
}

/** rotate vector v around unit axis k by angle a (Rodrigues) */
export function rotAxis(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a), d = v3.dot(k, v) * (1 - c);
  const cr = v3.cross(k, v);
  return [v[0] * c + cr[0] * s + k[0] * d, v[1] * c + cr[1] * s + k[1] * d, v[2] * c + cr[2] * s + k[2] * d];
}

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** atlas cell → uv rect [u0, v0, u1, v1] (v0 = top of the cell in canvas space) */
export function cellRect(cell, grid = 4, inset = 0.0) {
  const cx = cell % grid, cy = Math.floor(cell / grid), s = 1 / grid;
  return [cx * s + inset * s, cy * s + inset * s, (cx + 1) * s - inset * s, (cy + 1) * s - inset * s];
}

/**
 * Lumpy closed blob (deformed UV sphere) — a foliage clump.
 * c centre, axes: ax (main/up axis, unit), b1, b2 (unit, orthogonal), radii [ra, r1, r2]
 * opts: lon, lat, rect (atlas uv rect for the dense foliage patch), fol(fn(vertexInfo) → [f0..f3]),
 *       normalFn(p, nLocal) → n, pointy (0..1 tapers the top to a flame tip), lump (noise amount), noise
 */
export function addBlob(gb, c, ax, b1, b2, ra, r1, r2, opts) {
  const lon = opts.lon || 6, lat = opts.lat || 5;
  const rect = opts.rect, pointy = opts.pointy || 0, lump = opts.lump || 0, nz = opts.noise;
  const seed = opts.seed || 0;
  const tile = opts.tile !== false;
  const par = (i, n) => (n % 2 === 1 && i === n - 1 ? 0.5 : i % 2);
  const rows = [];
  for (let j = 0; j <= lat; j++) {
    const phi = (j / lat) * Math.PI; // 0 bottom .. PI top
    const row = [];
    if (j === 0 || j === lat) {
      const s = j === 0 ? -1 : 1;
      const rr = j === lat ? ra * (1 + pointy * 0.35) : ra;
      const p = v3.mad(c, ax, s * rr);
      const nl = v3.mul(ax, s);
      row.push(emit(p, nl, 0.5, j / lat, phi, 0, -1, j));
      rows.push(row); continue;
    }
    const sphi = Math.sin(phi), cphi = -Math.cos(phi);
    // teardrop: the upper half narrows faster
    const up = phi / Math.PI;
    const taper = up > 0.5 ? Math.pow(sphi, 1 + pointy * 1.2) / Math.max(sphi, 1e-3) : 1;
    for (let i = 0; i < lon; i++) {
      const lam = (i / lon) * Math.PI * 2 + (j % 2) * (Math.PI / lon) * 0.5;
      const cl = Math.cos(lam), sl = Math.sin(lam);
      let k = 1;
      if (lump && nz) k += lump * (0.6 * nz.noise3(c[0] * 0.7 + cl * 1.3 + seed, c[1] * 0.7 + cphi * 1.3, c[2] * 0.7 + sl * 1.3) + 0.4 * nz.noise3(c[0] + cl * 3.1 + seed, c[1] + cphi * 3.1, c[2] + sl * 3.1));
      const rx = r1 * sphi * taper * k, ry = r2 * sphi * taper * k;
      const p = [
        c[0] + ax[0] * cphi * ra + b1[0] * cl * rx + b2[0] * sl * ry,
        c[1] + ax[1] * cphi * ra + b1[1] * cl * rx + b2[1] * sl * ry,
        c[2] + ax[2] * cphi * ra + b1[2] * cl * rx + b2[2] * sl * ry,
      ];
      // ellipsoid gradient normal
      const g = v3.norm([
        ax[0] * cphi / ra + b1[0] * cl * sphi / r1 + b2[0] * sl * sphi / r2,
        ax[1] * cphi / ra + b1[1] * cl * sphi / r1 + b2[1] * sl * sphi / r2,
        ax[2] * cphi / ra + b1[2] * cl * sphi / r1 + b2[2] * sl * sphi / r2,
      ]);
      row.push(emit(p, g, i / lon, j / lat, phi, lam, i, j));
    }
    rows.push(row);
  }
  // r6：叶团贴图改为逐面镜像平铺（相邻经纬格 0↔1 交替，接缝连续）。原来整团只投影一张密实叶面，
  // 侧面的纹理被拉成一道道长条（4K 下树冠像毛刷抹过）；现在每个面都是不拉伸的一整格叶面
  function emit(p, nl, u, v, phi, lam, i = -1, j = 0) {
    const n = opts.normalFn ? opts.normalFn(p, nl) : nl;
    const f = opts.fol ? opts.fol(p, nl, phi / Math.PI) : [1, 0, 0, 0];
    let uu, vv;
    if (rect && tile) {
      uu = lerp(rect[0], rect[2], i < 0 ? 0.5 : par(i, lon));
      vv = lerp(rect[1], rect[3], j % 2);
    } else {
      uu = rect ? lerp(rect[0], rect[2], 0.5 + 0.45 * Math.cos(lam) * Math.sin(phi)) : u;
      vv = rect ? lerp(rect[1], rect[3], 0.5 - 0.45 * Math.cos(phi)) : v;
    }
    return gb.v(p[0], p[1], p[2], n[0], n[1], n[2], uu, vv, f[0], f[1], f[2], f[3]);
  }
  // stitch
  for (let i = 0; i < lon; i++) gb.tri(rows[0][0], rows[1][(i + 1) % lon], rows[1][i]);
  for (let j = 1; j < lat - 1; j++) {
    for (let i = 0; i < lon; i++) {
      const a = rows[j][i], b = rows[j][(i + 1) % lon], c2 = rows[j + 1][(i + 1) % lon], d = rows[j + 1][i];
      gb.tri(a, b, c2); gb.tri(a, c2, d);
    }
  }
  const top = rows[lat][0];
  for (let i = 0; i < lon; i++) gb.tri(rows[lat - 1][i], rows[lat - 1][(i + 1) % lon], top);
}

/**
 * Alpha-tested card (quad, optionally bent into 2 segments) centred at base point `o`,
 * growing along `up` with width along `side`. Normals come from normalFn(p) (bent normals).
 */
export function addCard(gb, o, up, side, w, h, rect, normalFn, folFn, bend = 0, flip = false) {
  // 2 rows x 2 cols => 3 rows of verts when bent
  const rows = bend ? 3 : 2;
  const nrm = v3.norm(v3.cross(side, up));
  const ids = [];
  for (let j = 0; j < rows; j++) {
    const t = j / (rows - 1);
    // bend the upper part along the normal (cards curl outward)
    const bo = bend * t * t * h;
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -0.5 : 0.5;
      const p = [
        o[0] + up[0] * h * t + side[0] * w * s + nrm[0] * bo,
        o[1] + up[1] * h * t + side[1] * w * s + nrm[1] * bo,
        o[2] + up[2] * h * t + side[2] * w * s + nrm[2] * bo,
      ];
      const n = normalFn(p, nrm);
      const f = folFn(p, t);
      const u = flip ? (i === 0 ? rect[2] : rect[0]) : (i === 0 ? rect[0] : rect[2]);
      const v = lerp(rect[3], rect[1], t); // base of the sprite is the bottom of the cell
      ids.push(gb.v(p[0], p[1], p[2], n[0], n[1], n[2], u, v, f[0], f[1], f[2], f[3]));
    }
  }
  for (let j = 0; j < rows - 1; j++) gb.quad(ids[j * 2], ids[j * 2 + 1], ids[j * 2 + 3], ids[j * 2 + 2]);
}

/**
 * Tube along a polyline with per-point radius. pts: [[x,y,z]...], rad: [r...].
 * opts: radial segments, rect (uv), fol(t) → [f0..f3], noise (Simplex) + gnarl amount for
 * fluted/twisted bark, cap (close the end), barkOffset (metres along, for continuous bark coords)
 * 第 9 轮（bark）可选项（不传时输出与第 8 轮逐位相同）：
 *   flare: { k = 0.7, h = 0.9, lobes = 5, seed = 0 }  根颈扩张：局部 y 低于 h·1.3 的一段加密成约 h/4 一圈，
 *          半径 × (1 + k·瓣状剖面·exp(-y/(0.42h)))，地下部分继续放大（埋进地里），法线按半径变化前倾。
 *          只给主干（局部坐标 y = 0 为地面）用；建议只在 L0 / 近景精模传。
 *   collar: parentR  枝领：枝条出离母枝表面处（沿枝约 parentR）加 3 圈、半径隆起约 30% 再收回（不再是"管插管"）。
 */
export function addTube(gb, pts, rad, opts = {}) {
  const segs = opts.radial || 6;
  if (pts.length < 2) return;
  const shaped = !!(opts.flare || opts.collar);
  if (shaped) ({ pts, rad } = densifyTube(pts, rad, opts));
  const n = pts.length;
  const rect = opts.rect || [0, 0, 1, 1];
  const gn = opts.gnarl || 0, nz = opts.noise, seed = opts.seed || 0, twist = opts.twist || 0;
  const fl = opts.flare ? { k: 0.7, h: 0.9, lobes: 5, seed: 0, ...opts.flare } : null;
  const flPh = fl ? fl.seed * 2.399 : 0;
  // 根颈扩张的半径倍数（a 环向角，y 局部高度）；瓣状：lobes 条板根方向，瓣宽与高度略随机
  const flareMul = (a, y) => {
    if (!fl) return 1;
    const lob = 0.5 + 0.5 * Math.cos(fl.lobes * a + flPh + 0.6 * Math.sin(a * 2 + fl.seed));
    const prof = 0.3 + 0.7 * Math.pow(lob, 2.2);
    const fall = y > 0 ? Math.exp(-y / (0.42 * fl.h)) : 1 + Math.min(0.6, -y / fl.h) * 0.6;
    return 1 + fl.k * prof * fall;
  };
  const cR = opts.collar || 0;
  const collarMul = (s) => {
    if (!cR) return 1;
    const r0 = rad[0];
    if (s < cR) return 1.32;
    return 1 + 0.32 * Math.exp(-Math.pow((s - cR) / (1.1 * r0 + 0.02), 2));
  };
  // parallel-transport frames
  let T = v3.norm(v3.sub(pts[1], pts[0]));
  let N = perp(T);
  let along = opts.barkOffset || 0;
  const along0 = along;
  const ringIds = [];
  const frames = [];
  for (let k = 0; k < n; k++) {
    if (k > 0) {
      const Tn = v3.norm(v3.sub(pts[Math.min(n - 1, k + 1)], pts[k - 1]));
      // rotate N to stay perpendicular
      const ax = v3.cross(T, Tn), sa = v3.len(ax);
      if (sa > 1e-6) N = rotAxis(N, v3.mul(ax, 1 / sa), Math.asin(Math.min(1, sa)));
      T = Tn;
      along += v3.len(v3.sub(pts[k], pts[k - 1]));
    }
    N = v3.norm(v3.sub(N, v3.mul(T, v3.dot(N, T))));
    frames.push({ T, N, along });
  }
  // 每圈每个顶点的半径（先算完，形状项要用相邻圈求法线）
  const radAt = (k, i) => {
    const r = rad[k];
    const a = (i / segs) * Math.PI * 2;
    let rr = r;
    if (gn && nz) {
      // twisted flutes (fibres spiralling up the trunk) + knobbly bulges
      const tw = a + frames[k].along * twist;
      rr *= 1 + gn * (0.12 * Math.sin(tw * 3 + seed) + 0.55 * nz.noise3(Math.cos(a) * 1.4 + seed, Math.sin(a) * 1.4, frames[k].along * 0.7) + 0.25 * nz.noise3(Math.cos(a) * 3.1, Math.sin(a) * 3.1 + seed, frames[k].along * 2.2));
    }
    if (shaped) rr *= flareMul(a, pts[k][1]) * collarMul(frames[k].along - along0);
    return rr;
  };
  for (let k = 0; k < n; k++) {
    const { T, N, along } = frames[k];
    const B = v3.cross(T, N);
    const t = k / (n - 1);
    const f = opts.fol ? opts.fol(t, pts[k]) : [0.7, 0, 0, t];
    const ring = [];
    // 环向树皮坐标按名义半径（不含 flare）：板根处花纹略横向放大，但各圈之间不剪切（按实际弧长累计会让花纹斜成羽毛状）
    const circ = 2 * Math.PI * rad[k];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const rr = radAt(k, i);
      const ca = Math.cos(a), sa2 = Math.sin(a);
      const dir = [N[0] * ca + B[0] * sa2, N[1] * ca + B[1] * sa2, N[2] * ca + B[2] * sa2];
      const p = v3.mad(pts[k], dir, rr);
      let nn = dir;
      if (shaped) {
        // 半径沿管变化时法线前倾：n ∝ dir − T·dr/ds
        const k0 = Math.max(0, k - 1), k1 = Math.min(n - 1, k + 1);
        const ds = frames[k1].along - frames[k0].along;
        if (ds > 1e-6) nn = v3.norm(v3.mad(dir, T, -(radAt(k1, i) - radAt(k0, i)) / ds));
      }
      const u = lerp(rect[0], rect[2], i / segs);
      const v = lerp(rect[3], rect[1], t);
      ring.push(gb.v(p[0], p[1], p[2], nn[0], nn[1], nn[2], u, v, f[0], f[1], f[2], f[3], (i / segs) * circ, along));
    }
    ringIds.push(ring);
  }
  for (let k = 0; k < n - 1; k++) {
    for (let i = 0; i < segs; i++) {
      gb.quad(ringIds[k][i], ringIds[k][i + 1], ringIds[k + 1][i + 1], ringIds[k + 1][i]);
    }
  }
  if (opts.cap) {
    const c = pts[n - 1], f = opts.fol ? opts.fol(1, c) : [0.7, 0, 0, 1];
    const ci = gb.v(c[0], c[1], c[2], T[0], T[1], T[2], rect[0], rect[1], f[0], f[1], f[2], f[3], 0, along);
    for (let i = 0; i < segs; i++) gb.tri(ringIds[n - 1][i], ringIds[n - 1][i + 1], ci);
  }
  return along;
}

// 第 9 轮：根颈 / 枝领处加密折线（线性插值点与半径）。flare：局部 y ∈ [−0.3, 1.3h] 内约每 h/4 一圈；
// collar：沿枝 s = 0.8·parentR、parentR + 0.5r0、parentR + 1.4r0 处各插一圈。原有的点全部保留。
function densifyTube(pts, rad, opts) {
  const P = [pts[0]], R = [rad[0]];
  const fl = opts.flare ? { h: 0.9, ...opts.flare } : null;
  const cR = opts.collar || 0;
  const cuts = cR ? [cR * 0.8, cR + 0.5 * rad[0], cR + 1.4 * rad[0]] : [];
  let s = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    const L = v3.len(v3.sub(b, a));
    const ts = [];
    if (fl) {
      const step = fl.h / 4, y0 = a[1], y1 = b[1];
      const lo = Math.max(Math.min(y0, y1), -0.3), hi = Math.min(Math.max(y0, y1), fl.h * 1.3);
      if (hi > lo && Math.abs(y1 - y0) > 1e-6) {
        for (let y = Math.ceil(lo / step) * step; y < hi; y += step) {
          const t = (y - y0) / (y1 - y0);
          if (t > 0.04 && t < 0.96) ts.push(t);
        }
      }
    }
    for (const c of cuts) { const t = (c - s) / L; if (t > 0.04 && t < 0.96) ts.push(t); }
    ts.sort((x, y) => x - y);
    for (const t of ts) { P.push(v3.lerp(a, b, t)); R.push(lerp(rad[k - 1], rad[k], t)); }
    P.push(b); R.push(rad[k]);
    s += L;
  }
  return { pts: P, rad: R };
}

/**
 * 第 9 轮（bark）：露出地面的主根。从根颈向外蜿蜒、渐细，末端逐渐没入地面（局部 y = 0 为地面，或 ground(x, z)）。
 *   base [x, y, z]：主干在地面处的中心；r0：主干在地面处的半径（不含 flare）
 *   opts: n 根数（默认 4）、seed、len 长度（默认 r0 × 5）、radial（默认 6）、rect、noise（Simplex，可选）、
 *         ground(x, z) → 局部地面高、fol(t, p) → aFol（默认 [0.55, 0, 0.5, 0]）、phase（起始方位，与 flare 的瓣对齐时传 flare.seed × 2.399）
 * 自带种子流（不消耗调用方的 RNG）。返回三角形数。
 */
export function addRoots(gb, base, r0, opts = {}) {
  const n = opts.n ?? 4, len = opts.len ?? r0 * 5, radial = opts.radial ?? 6;
  const ground = opts.ground || (() => 0);
  let st = ((opts.seed ?? 1) * 2654435761) >>> 0;
  const rnd = () => { st = (st + 0x6d2b79f5) >>> 0; let x = st; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const tri0 = gb.triangles;
  const ph = opts.phase ?? rnd() * Math.PI * 2;
  for (let j = 0; j < n; j++) {
    const a0 = ph + (j / n) * Math.PI * 2 + (rnd() - 0.5) * (Math.PI / n) * 0.8;
    const L = len * (0.6 + 0.6 * rnd());
    const rs = r0 * (0.32 + 0.16 * rnd());
    const wig = (rnd() - 0.5) * 2, wig2 = rnd() * 10;
    const m = 8, pts = [], rad = [];
    for (let i = 0; i <= m; i++) {
      const t = i / m;
      const a = a0 + 0.35 * wig * t + 0.12 * Math.sin(t * 5 + wig2);
      const d = r0 * 0.45 + L * t;
      const x = base[0] + Math.cos(a) * d, z = base[2] + Math.sin(a) * d;
      const r = rs * Math.pow(1 - 0.85 * t, 1.2) + 0.012;
      // 根背露出约 0.45r，往外渐沉；末端沉到地下 r + 6 cm
      const gy = ground(x, z);
      const y = gy + r * 0.45 - (r * 1.45 + 0.06) * Math.pow(t, 1.6) + r0 * 0.3 * Math.pow(1 - t, 4);
      pts.push([x, y, z]); rad.push(r);
    }
    addTube(gb, pts, rad, {
      radial, rect: opts.rect, noise: opts.noise, gnarl: opts.noise ? 0.25 : 0, twist: 0.2, seed: j + 1, cap: false,
      fol: opts.fol || (() => [0.55, 0, 0.5, 0]),
    });
  }
  return gb.triangles - tri0;
}

/** far-LOD impostor quad: position (±R, 0..H, 0) (the shader turns it toward the camera), aAux = (±1, 0..1) */
export function billboardQuad(H, R, rect) {
  const gb = new GeoBuilder();
  const ids = [];
  for (const [sx, sy] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
    ids.push(gb.v(sx * R, sy * H, 0, 0, 0, 1, sx < 0 ? rect[0] : rect[2], sy ? rect[1] : rect[3], 0.6, 0, 0.5, 0, sx, sy));
  }
  gb.quad(ids[0], ids[1], ids[2], ids[3]);
  return gb.build();
}
