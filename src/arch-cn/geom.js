// 中式木构库：几何底层。
// MeshBuilder 累积带 position / normal / uv / aux(vec4) 的索引三角形；所有图元都在当前变换下写入，
// 生成器可以在局部坐标里编写。思路移植自 athenaion src/arch/geom.js（MIT），按圆明园构件需要重写。
//   aux.x = 凹陷度（积尘/AO）  aux.y = 棱边磨损  aux.z = 雨渍源  aux.w = 材质内的标志位（各材质自行解释）
// uv：多数构件用米制 uv（世界空间着色不依赖它），彩画/棂心等贴图构件写入图集 uv。
import * as THREE from 'three';

const _v = new THREE.Vector3(), _n = new THREE.Vector3();

class Grow {
  constructor(n = 1024, T = Float32Array) { this.T = T; this.a = new T(n); this.n = 0; }
  ensure(k) { if (this.n + k > this.a.length) { let L = this.a.length * 2; while (L < this.n + k) L *= 2; const b = new this.T(L); b.set(this.a.subarray(0, this.n)); this.a = b; } }
  get array() { return this.a.subarray(0, this.n); }
}

export class MeshBuilder {
  constructor() {
    this.P = new Grow(3072); this.N = new Grow(3072); this.U = new Grow(2048); this.A = new Grow(4096);
    this.I = new Grow(4096, Uint32Array);
    this.count = 0;
    this.m = new THREE.Matrix4();
    this.nm = new THREE.Matrix3();
    this.stack = [];
    this.aux = [0, 0, 0, 0];
    this.flip = false;
  }
  get triangles() { return this.I.n / 3; }
  get empty() { return this.I.n === 0; }
  // ------------------------------------------------------------ 变换栈
  push() { this.stack.push([this.m.clone(), this.aux.slice()]); return this; }
  pop() { const [m, a] = this.stack.pop(); this.m.copy(m); this.aux = a; this._upd(); return this; }
  _upd() { this.nm.getNormalMatrix(this.m); this.flip = this.m.determinant() < 0; }
  apply(m4) { this.m.multiply(m4); this._upd(); return this; }
  translate(x, y, z) { return this.apply(new THREE.Matrix4().makeTranslation(x, y, z)); }
  rotateY(a) { return this.apply(new THREE.Matrix4().makeRotationY(a)); }
  rotateX(a) { return this.apply(new THREE.Matrix4().makeRotationX(a)); }
  rotateZ(a) { return this.apply(new THREE.Matrix4().makeRotationZ(a)); }
  scale(x, y = x, z = x) { return this.apply(new THREE.Matrix4().makeScale(x, y, z)); }
  setAux(a) { this.aux = a.slice(); return this; }
  // ------------------------------------------------------------ 原始写入
  v(x, y, z, nx, ny, nz, u = 0, w = 0, aux) {
    _v.set(x, y, z).applyMatrix4(this.m);
    _n.set(nx, ny, nz).applyMatrix3(this.nm).normalize();
    const P = this.P, N = this.N, U = this.U, A = this.A;
    P.ensure(3); N.ensure(3); U.ensure(2); A.ensure(4);
    P.a[P.n++] = _v.x; P.a[P.n++] = _v.y; P.a[P.n++] = _v.z;
    N.a[N.n++] = _n.x; N.a[N.n++] = _n.y; N.a[N.n++] = _n.z;
    U.a[U.n++] = u; U.a[U.n++] = w;
    const a = aux || this.aux;
    A.a[A.n++] = a[0]; A.a[A.n++] = a[1]; A.a[A.n++] = a[2]; A.a[A.n++] = a[3];
    return this.count++;
  }
  t(a, b, c) { const I = this.I; I.ensure(3); if (this.flip) { I.a[I.n++] = a; I.a[I.n++] = c; I.a[I.n++] = b; } else { I.a[I.n++] = a; I.a[I.n++] = b; I.a[I.n++] = c; } }
  q(a, b, c, d) { this.t(a, b, c); this.t(a, c, d); }
  /** 平面四边形（从正面看逆时针 p0 p1 p2 p3），uv 可选 [[u,v]×4] */
  quad(p0, p1, p2, p3, uv, aux) {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const wx = p3[0] - p0[0], wy = p3[1] - p0[1], wz = p3[2] - p0[2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    uv = uv || [[0, 0], [1, 0], [1, 1], [0, 1]];
    const a = this.v(...p0, nx, ny, nz, uv[0][0], uv[0][1], aux), b = this.v(...p1, nx, ny, nz, uv[1][0], uv[1][1], aux);
    const c = this.v(...p2, nx, ny, nz, uv[2][0], uv[2][1], aux), d = this.v(...p3, nx, ny, nz, uv[3][0], uv[3][1], aux);
    this.q(a, b, c, d);
  }
  tri(p0, p1, p2, uv, aux) {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const wx = p2[0] - p0[0], wy = p2[1] - p0[1], wz = p2[2] - p0[2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    uv = uv || [[0, 0], [1, 0], [0.5, 1]];
    this.t(this.v(...p0, nx, ny, nz, uv[0][0], uv[0][1], aux), this.v(...p1, nx, ny, nz, uv[1][0], uv[1][1], aux), this.v(...p2, nx, ny, nz, uv[2][0], uv[2][1], aux));
  }
  /** 合并另一个 builder（按当前变换） */
  merge(src) {
    const base = this.count;
    const P = src.P.a, N = src.N.a, U = src.U.a, A = src.A.a;
    for (let i = 0; i < src.count; i++) {
      this.v(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1], [A[i * 4], A[i * 4 + 1], A[i * 4 + 2], A[i * 4 + 3]]);
    }
    const I = src.I.a;
    for (let i = 0; i < src.I.n; i += 3) this.t(base + I[i], base + I[i + 1], base + I[i + 2]);
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.P.array.slice(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.N.array.slice(), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.U.array.slice(), 2));
    g.setAttribute('aux', new THREE.BufferAttribute(this.A.array.slice(), 4));
    g.setIndex(new THREE.BufferAttribute(this.I.array.slice(), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// ============================================================== 常用图元
/**
 * 轴对齐盒（局部坐标 min/max）。uvMode：'m' 米制（默认），'unit' 每个面 0..1，
 * 或函数 (faceIndex) → [u0,v0,u1,v1] 映射到图集区域。faces：可选跳过的面 {top:false,...}
 */
export function box(mb, min, max, o = {}) {
  const [x0, y0, z0] = min, [x1, y1, z1] = max;
  const F = o.faces || {};
  const uvr = (fi, w, h) => {
    if (typeof o.uv === 'function') { const r = o.uv(fi, w, h); return [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]; }
    if (o.uv === 'unit') return [[0, 0], [1, 0], [1, 1], [0, 1]];
    return [[0, 0], [w, 0], [w, h], [0, h]];
  };
  const aux = o.aux;
  // 0 前(+z) 1 后(-z) 2 右(+x) 3 左(-x) 4 顶 5 底
  if (F.front !== false) mb.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], uvr(0, x1 - x0, y1 - y0), aux);
  if (F.back !== false) mb.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], uvr(1, x1 - x0, y1 - y0), aux);
  if (F.right !== false) mb.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], uvr(2, z1 - z0, y1 - y0), aux);
  if (F.left !== false) mb.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], uvr(3, z1 - z0, y1 - y0), aux);
  if (F.top !== false) mb.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], uvr(4, x1 - x0, z1 - z0), aux);
  if (F.bottom !== false) mb.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], uvr(5, x1 - x0, z1 - z0), aux);
}
/** 条石踏跺，向 +z 下行。相邻石块共用下凹的缝底，避免拼缝透空。 */
export function stoneTread(mb, width, low, top, back, front, row) {
  const bevel = Math.min(0.017, (top - low) * 0.18, (front - back) * 0.1);
  const count = Math.max(1, Math.round(width / 1.65));
  const profile = (x, d) => [
    [x, low, front - d], [x, top - bevel, front - d],
    [x, top - d, front - bevel], [x, top - d, back], [x, low, back],
  ];
  const end = (p) => {
    const aux = [0.14, 0.3, 0.1, 0];
    mb.quad(p[0], p[1], p[2], p[3], null, aux);
    mb.tri(p[0], p[3], p[4], null, aux);
  };
  let a = profile(-width / 2, 0);
  end(a);
  function strip(b, aux) {
    for (let j = 0; j < 4; j++) mb.quad(a[j], b[j], b[j+1], a[j+1], null, aux);
    a = b;
  }
  for (let i = 1; i <= count; i++) {
    const shift = (row % 2 ? 0.17 : -0.17) + 0.07 * Math.sin(13 * i + 5 * row);
    const x = i === count ? width / 2 : width * ((i + shift) / count - 0.5);
    const seam = i === count ? 0 : bevel * 0.45;
    strip(profile(x - seam, 0), [0.09 + 0.045 * Math.sin(3 * i + row), 0.72, 0.12, 0]);
    if (seam) {
      strip(profile(x, seam), [0.44, 0.1, 0.3, 0]);
      strip(profile(x + seam, 0), [0.44, 0.1, 0.3, 0]);
    }
  }
  end(a.slice().reverse());
}
/** 中心 + 尺寸的盒 */
export function boxC(mb, cx, cy, cz, sx, sy, sz, o) { box(mb, [cx - sx / 2, cy - sy / 2, cz - sz / 2], [cx + sx / 2, cy + sy / 2, cz + sz / 2], o); }

/** 两点之间的方木（截面 w×h，up 为截面"上"方向的参考），用于斜梁、角梁、栏杆扶手等 */
export function beamBetween(mb, a, b, w, h, o = {}) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A); const L = d.length(); if (L < 1e-6) return;
  d.divideScalar(L);
  const up = new THREE.Vector3(...(o.up || [0, 1, 0]));
  let side = new THREE.Vector3().crossVectors(d, up); if (side.lengthSq() < 1e-8) side.set(1, 0, 0); side.normalize();
  const u2 = new THREE.Vector3().crossVectors(side, d).normalize();
  const m = new THREE.Matrix4().makeBasis(side, u2, d).setPosition(A);
  mb.push(); mb.apply(m);
  box(mb, [-w / 2, -h / 2, 0], [w / 2, h / 2, L], o);
  mb.pop();
}

/** 竖直圆柱/圆台（y0→y1），segs 边，可收分 r0→r1 */
export function cylinder(mb, r0, r1, y0, y1, segs, o = {}) {
  const base = mb.count;
  const slope = (r0 - r1) / (y1 - y0 || 1);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const nl = Math.hypot(1, slope);
    mb.v(c * r0, y0, s * r0, c / nl, slope / nl, s / nl, i / segs * (o.uScale ?? 1), 0, o.aux);
    mb.v(c * r1, y1, s * r1, c / nl, slope / nl, s / nl, i / segs * (o.uScale ?? 1), (y1 - y0) * (o.vScale ?? 1), o.aux);
  }
  for (let i = 0; i < segs; i++) { const a = base + i * 2; mb.q(a, a + 1, a + 3, a + 2); }
  if (o.capTop) disk(mb, r1, y1, segs, true, o.aux);
  if (o.capBottom) disk(mb, r0, y0, segs, false, o.aux);
}
export function disk(mb, r, y, segs, up = true, aux) {
  const c = mb.v(0, y, 0, 0, up ? 1 : -1, 0, 0.5, 0.5, aux);
  const base = mb.count;
  for (let i = 0; i <= segs; i++) { const a = (i / segs) * Math.PI * 2; mb.v(Math.cos(a) * r, y, Math.sin(a) * r, 0, up ? 1 : -1, 0, 0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5, aux); }
  for (let i = 0; i < segs; i++) { if (up) mb.t(c, base + i + 1, base + i); else mb.t(c, base + i, base + i + 1); }
}

/** 旋转体：profile = [[r, y], ...] 自下而上 */
export function lathe(mb, profile, segs, o = {}) {
  const base = mb.count, n = profile.length;
  for (let j = 0; j < n; j++) {
    const [r, y] = profile[j];
    const p0 = profile[Math.max(0, j - 1)], p1 = profile[Math.min(n - 1, j + 1)];
    let dr = p1[0] - p0[0], dy = p1[1] - p0[1]; const l = Math.hypot(dr, dy) || 1; dr /= l; dy /= l;
    const nr = dy, ny = -dr; // 外法线
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2 + (o.phase || 0), c = Math.cos(a), s = Math.sin(a);
      mb.v(c * r, y, s * r, c * nr, ny, s * nr, i / segs, y, o.aux);
    }
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < segs; i++) {
    const a = base + j * (segs + 1) + i, b = a + segs + 1;
    mb.q(a, b, b + 1, a + 1);
  }
}

/**
 * 沿路径扫掠截面。path: [[x,y,z],...]；profile: [[px,py],...]（截面局部：px 沿 side，py 沿 up）
 * o.up: 固定参考上方向（默认 y）或函数 (i)→[x,y,z]；o.closed 截面闭合；o.caps 端面封口
 */
export function sweep(mb, path, profile, o = {}) {
  const n = path.length, m = profile.length;
  if (n < 2) return;
  const frames = [];
  for (let i = 0; i < n; i++) {
    const p = new THREE.Vector3(...path[i]);
    const a = new THREE.Vector3(...path[Math.max(0, i - 1)]), b = new THREE.Vector3(...path[Math.min(n - 1, i + 1)]);
    const T = b.sub(a).normalize();
    const upRef = new THREE.Vector3(...(typeof o.up === 'function' ? o.up(i) : o.up || [0, 1, 0]));
    let S = new THREE.Vector3().crossVectors(T, upRef); if (S.lengthSq() < 1e-8) S.set(1, 0, 0); S.normalize();
    const U = new THREE.Vector3().crossVectors(S, T).normalize();
    const sc = o.scale ? o.scale(i) : 1;
    // 第 6 轮：o.floor(i) 截面纵坐标下限（未缩放的截面坐标；用于戗脊端头：埋入屋面的下沿伸出檐角后不再悬空）
    const fl = o.floor ? o.floor(i) : -Infinity;
    frames.push({ p, T, S, U, sc, fl });
  }
  const closed = o.closed !== false;
  // 截面法线（2D）
  const pn = [];
  for (let k = 0; k < m; k++) {
    const p0 = profile[(k - 1 + m) % m], p1 = profile[(k + 1) % m];
    let dx = p1[0] - p0[0], dy = p1[1] - p0[1];
    if (!closed && k === 0) { dx = profile[1][0] - profile[0][0]; dy = profile[1][1] - profile[0][1]; }
    if (!closed && k === m - 1) { dx = profile[m - 1][0] - profile[m - 2][0]; dy = profile[m - 1][1] - profile[m - 2][1]; }
    const l = Math.hypot(dx, dy) || 1; pn.push([dy / l, -dx / l]);
  }
  const base = mb.count;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const F = frames[i];
    if (i > 0) acc += F.p.distanceTo(frames[i - 1].p);
    for (let k = 0; k < m; k++) {
      const px = profile[k][0], py = Math.max(profile[k][1], F.fl);
      const x = F.p.x + (F.S.x * px + F.U.x * py) * F.sc, y = F.p.y + (F.S.y * px + F.U.y * py) * F.sc, z = F.p.z + (F.S.z * px + F.U.z * py) * F.sc;
      const nx = F.S.x * pn[k][0] + F.U.x * pn[k][1], ny = F.S.y * pn[k][0] + F.U.y * pn[k][1], nz = F.S.z * pn[k][0] + F.U.z * pn[k][1];
      mb.v(x, y, z, nx, ny, nz, k / m, acc, o.aux);
    }
  }
  const segs = closed ? m : m - 1;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < segs; k++) {
    const a = base + i * m + k, b = base + i * m + ((k + 1) % m), c = a + m, d = b + m;
    if (o.flipFaces) mb.q(a, b, d, c); else mb.q(a, c, d, b);
  }
  if (o.caps && closed) {
    for (const [i, s] of [[0, -1], [n - 1, 1]]) {
      const F = frames[i];
      const pts = profile.map(([px, py0]) => { const py = Math.max(py0, F.fl); return [F.p.x + (F.S.x * px + F.U.x * py) * F.sc, F.p.y + (F.S.y * px + F.U.y * py) * F.sc, F.p.z + (F.S.z * px + F.U.z * py) * F.sc]; });
      const tris = THREE.ShapeUtils.triangulateShape(profile.map(([a, b]) => new THREE.Vector2(a, b)), []);
      const b0 = mb.count;
      for (const p of pts) mb.v(p[0], p[1], p[2], F.T.x * s, F.T.y * s, F.T.z * s, 0, 0, o.aux);
      // 第 5 轮：earcut 输出方向不定，先统一为截面平面内逆时针（其正面朝 −T），端面才不会被背面剔除
      for (const [a, b, c] of tris) {
        const A = profile[a], B = profile[b], C = profile[c];
        const ccwT = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0;
        if ((s < 0) === ccwT) mb.t(b0 + a, b0 + b, b0 + c); else mb.t(b0 + a, b0 + c, b0 + b);
      }
    }
  }
}

/** 二维多边形（含孔）挤出：outline 在 XY 平面，沿 z 从 z0 到 z1 挤出，侧壁 + 两端面 */
export function extrudeXY(mb, outline, holes, z0, z1, o = {}) {
  const V2 = (p) => new THREE.Vector2(p[0], p[1]);
  const fixWinding = (pts, ccw) => (THREE.ShapeUtils.isClockWise(pts.map(V2)) === ccw ? pts.slice().reverse() : pts);
  const out = fixWinding(outline, true);
  const hs = (holes || []).map((h) => fixWinding(h, false));
  const tris = THREE.ShapeUtils.triangulateShape(out.map(V2), hs.map((h) => h.map(V2)));
  const all = out.concat(...hs);
  const s = o.uvScale ?? 1;
  // 三角形统一为逆时针（earcut 输出方向不保证）
  for (const t of tris) { const A = all[t[0]], B = all[t[1]], Cc = all[t[2]]; if ((B[0] - A[0]) * (Cc[1] - A[1]) - (B[1] - A[1]) * (Cc[0] - A[0]) < 0) { const x = t[1]; t[1] = t[2]; t[2] = x; } }
  if (o.front !== false) { const b = mb.count; for (const p of all) mb.v(p[0], p[1], z1, 0, 0, 1, p[0] * s, p[1] * s, o.aux); for (const [a, c, d] of tris) mb.t(b + a, b + c, b + d); }
  if (o.back !== false) { const b = mb.count; for (const p of all) mb.v(p[0], p[1], z0, 0, 0, -1, p[0] * s, p[1] * s, o.aux); for (const [a, c, d] of tris) mb.t(b + a, b + d, b + c); }
  const wall = (loop, inward) => {
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i], q = loop[(i + 1) % loop.length];
      if (o.skipEdge && o.skipEdge(p, q)) continue;
      // outline 逆时针：外法线 = (dy, -dx)；孔顺时针同式即指向孔内（实体外）
      mb.quad([p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1], null, o.auxWall || o.aux);
      void inward;
    }
  };
  wall(out, false);
  for (const h of hs) wall(h, true);
}

/** 参数曲面 f(u,v)→[x,y,z]，nu×nv 网格，法线由差分求得 */
export function surface(mb, f, nu, nv, o = {}) {
  const base = mb.count;
  const pts = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(f(i / nu, j / nv));
  const P = (i, j) => pts[Math.max(0, Math.min(nv, j)) * (nu + 1) + Math.max(0, Math.min(nu, i))];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = P(i, j), du = sub(P(i + 1, j), P(i - 1, j)), dv = sub(P(i, j + 1), P(i, j - 1));
    let n = cross(du, dv); if (o.flip) n = n.map((x) => -x);
    const l = Math.hypot(...n) || 1;
    const uv = o.uv ? o.uv(i / nu, j / nv) : [i / nu, j / nv];
    mb.v(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, uv[0], uv[1], o.aux ? (typeof o.aux === 'function' ? o.aux(i / nu, j / nv) : o.aux) : undefined);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    if (o.flip) mb.q(a, c, d, b); else mb.q(a, b, d, c);
  }
}

/** 四边形，法线自动朝离开 center 的方向 */
export function quadAway(mb, p0, p1, p2, p3, center, uv, aux) {
  const n = cross(sub(p1, p0), sub(p3, p0));
  const c = [(p0[0] + p1[0] + p2[0] + p3[0]) / 4, (p0[1] + p1[1] + p2[1] + p3[1]) / 4, (p0[2] + p1[2] + p2[2] + p3[2]) / 4];
  if (dot(n, sub(c, center)) < 0) mb.quad(p1, p0, p3, p2, uv ? [uv[1], uv[0], uv[3], uv[2]] : null, aux);
  else mb.quad(p0, p1, p2, p3, uv, aux);
}
/** 由 8 个角点组成的六面体（a: 起端四角，b: 末端四角，顺序一致），各面自动朝外；uvFn(faceIndex) → uv[4] */
export function hexa(mb, a, b, uvFn, aux, skipEnds = false) {
  const c = [0, 0, 0]; for (const p of [...a, ...b]) { c[0] += p[0] / 8; c[1] += p[1] / 8; c[2] += p[2] / 8; }
  const U = (i) => (uvFn ? uvFn(i) : null);
  if (!skipEnds) { quadAway(mb, a[0], a[1], a[2], a[3], c, U(0), aux); quadAway(mb, b[0], b[1], b[2], b[3], c, U(1), aux); }
  for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; quadAway(mb, a[k], a[k2], b[k2], b[k], c, U(2 + k), aux); }
}
/** 任意平面多边形（3D 点，单面），法线朝 desiredN；uvFn(p) → [u,v] */
export function polygon(mb, pts, desiredN, uvFn, aux) {
  const n = norm(desiredN);
  const ax = Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  const e1 = norm(cross(ax, n)), e2 = cross(n, e1);
  const p2 = pts.map((p) => new THREE.Vector2(dot(p, e1), dot(p, e2)));
  const tris = THREE.ShapeUtils.triangulateShape(p2, []);
  const b = mb.count;
  for (const p of pts) { const uv = uvFn ? uvFn(p) : [dot(p, e1), dot(p, e2)]; mb.v(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], aux); }
  for (const t of tris) {
    const A = pts[t[0]], B = pts[t[1]], C2 = pts[t[2]];
    if (dot(cross(sub(B, A), sub(C2, A)), n) >= 0) mb.t(b + t[0], b + t[1], b + t[2]); else mb.t(b + t[0], b + t[2], b + t[1]);
  }
}

// ============================================================== 小工具
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const len = (a) => Math.hypot(a[0], a[1], a[2]);

/**
 * 用线性函数 f(x,y,z) ≥ 0 裁剪一个 MeshBuilder 的全部三角形（属性线性插值），返回新的 MeshBuilder。
 * 用于游廊转角：两翼屋面各自按角平分面裁掉，截面形状相同，所以严丝合缝（外角成戗、内角成窝角沟）。
 * fs：多个裁剪函数依次应用。
 */
export function clipBuilder(src, fs) {
  let cur = src;
  for (const f of fs) cur = clipOnce(cur, f);
  return cur;
}
function clipOnce(src, f) {
  const out = new MeshBuilder();
  const P = src.P.a, N = src.N.a, U = src.U.a, A = src.A.a, I = src.I.a;
  const nV = src.count;
  const d = new Float32Array(nV);
  for (let i = 0; i < nV; i++) d[i] = f(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  const map = new Int32Array(nV).fill(-1);
  const copy = (i) => {
    if (map[i] < 0) map[i] = out.v(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1], [A[i * 4], A[i * 4 + 1], A[i * 4 + 2], A[i * 4 + 3]]);
    return map[i];
  };
  const edgeCache = new Map();
  const inter = (i, j) => {
    const key = i < j ? i * 4194304 + j : j * 4194304 + i;
    const c = edgeCache.get(key); if (c !== undefined) return c;
    const t = d[i] / (d[i] - d[j]);
    const L = (a, s) => a[i * s] ;
    void L;
    const lp = (arr, s, k) => arr[i * s + k] + (arr[j * s + k] - arr[i * s + k]) * t;
    let nx = lp(N, 3, 0), ny = lp(N, 3, 1), nz = lp(N, 3, 2); const l = Math.hypot(nx, ny, nz) || 1;
    const v = out.v(lp(P, 3, 0), lp(P, 3, 1), lp(P, 3, 2), nx / l, ny / l, nz / l, lp(U, 2, 0), lp(U, 2, 1), [lp(A, 4, 0), lp(A, 4, 1), lp(A, 4, 2), lp(A, 4, 3)]);
    edgeCache.set(key, v);
    return v;
  };
  for (let t = 0; t < src.I.n; t += 3) {
    const tri = [I[t], I[t + 1], I[t + 2]];
    const inside = tri.map((i) => d[i] >= 0);
    const nIn = inside.filter(Boolean).length;
    if (nIn === 0) continue;
    if (nIn === 3) { out.I.ensure(3); out.I.a[out.I.n++] = copy(tri[0]); out.I.a[out.I.n++] = copy(tri[1]); out.I.a[out.I.n++] = copy(tri[2]); continue; }
    // 多边形裁剪（保持绕序）
    const poly = [];
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3];
      if (inside[k]) poly.push(copy(a));
      if (inside[k] !== inside[(k + 1) % 3]) poly.push(inter(a, b));
    }
    for (let k = 1; k < poly.length - 1; k++) { out.I.ensure(3); out.I.a[out.I.n++] = poly[0]; out.I.a[out.I.n++] = poly[k]; out.I.a[out.I.n++] = poly[k + 1]; }
  }
  return out;
}
