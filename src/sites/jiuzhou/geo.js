// 九州景区几何累加器：按材质分桶收集三角形（位置、法线、uv（米）、顶点色、aMode），最后合并成网格。
// 所有图元在"当前局部坐标系"下给出（frame：平移 + 绕 Y 旋转），便于按建筑朝向摆放。
// 归属：jiuzhou。
import * as THREE from 'three';

class Bucket {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.m = []; }
  get tris() { return this.p.length / 9; }
}

export class Geo {
  constructor() {
    this.buckets = new Map();
    this.fx = 0; this.fy = 0; this.fz = 0; this.fc = 1; this.fs = 0;
    this.color = [1, 1, 1];
    this.mode = 0;
    this._stack = [];
  }
  // ---------------------------------------------------------------- 坐标系
  /** 设置局部坐标系：原点 (x,y,z)，rotY（局部 +Z 指向的朝向，用 headingToRotY 求） */
  frame(x, y, z, rotY = 0) { this.fx = x; this.fy = y; this.fz = z; this.fc = Math.cos(rotY); this.fs = Math.sin(rotY); return this; }
  push() { this._stack.push([this.fx, this.fy, this.fz, this.fc, this.fs]); return this; }
  pop() { [this.fx, this.fy, this.fz, this.fc, this.fs] = this._stack.pop(); return this; }
  /** 在当前坐标系内再平移/旋转（子坐标系） */
  sub(x, y, z, rotY = 0) {
    const [wx, wy, wz] = this.W([x, y, z]);
    const a = Math.atan2(this.fs, this.fc) + rotY;
    return this.frame(wx, wy, wz, a);
  }
  /** 局部 → 世界 */
  W(p) {
    const x = p[0], z = p[2];
    return [this.fx + x * this.fc + z * this.fs, this.fy + p[1], this.fz - x * this.fs + z * this.fc];
  }
  /** 局部方向 → 世界 */
  WD(n) { return [n[0] * this.fc + n[2] * this.fs, n[1], -n[0] * this.fs + n[2] * this.fc]; }
  _b(mat) { let b = this.buckets.get(mat); if (!b) { b = new Bucket(); this.buckets.set(mat, b); } return b; }

  // ---------------------------------------------------------------- 基本面片
  /** 世界坐标三角形（含每顶点法线、uv） */
  _triW(b, P, N, U, C) {
    for (let i = 0; i < 3; i++) {
      b.p.push(P[i][0], P[i][1], P[i][2]);
      b.n.push(N[i][0], N[i][1], N[i][2]);
      b.uv.push(U[i][0], U[i][1]);
      const c = C || this.color;
      b.c.push(c[0], c[1], c[2]);
      b.m.push(this.mode);
    }
  }
  /** 局部四边形 a b c d（从正面看逆时针），平面法线；uv 四角 */
  quad(mat, a, b, c, d, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const A = this.W(a), B = this.W(b), Cc = this.W(c), D = this.W(d);
    const n = faceN(A, B, Cc, D);
    const bk = this._b(mat);
    this._triW(bk, [A, B, Cc], [n, n, n], [uv[0], uv[1], uv[2]]);
    this._triW(bk, [A, Cc, D], [n, n, n], [uv[0], uv[2], uv[3]]);
  }
  /** 四边形，uv 自动按米：u 沿 a→b，v 沿 a→d */
  quadM(mat, a, b, c, d, u0 = 0, v0 = 0) {
    const lu = dist(a, b), lv = dist(a, d);
    this.quad(mat, a, b, c, d, [[u0, v0], [u0 + lu, v0], [u0 + lu, v0 + lv], [u0, v0 + lv]]);
  }
  tri(mat, a, b, c, uv = [[0, 0], [1, 0], [0, 1]]) {
    const A = this.W(a), B = this.W(b), C = this.W(c);
    const n = faceN(A, B, C, C);
    this._triW(this._b(mat), [A, B, C], [n, n, n], uv);
  }

  /**
   * 轴对齐长方体（局部坐标）：中心 x,z，底 y0、顶 y1，半宽 hx、半深 hz；
   * faces 可省略底面；uv 为米（侧面 u 水平 v 竖直，顶面 xz）。
   */
  box(mat, x, z, hx, hz, y0, y1, { bottom = false, top = true, sides = 'nsew' } = {}) {
    const x0 = x - hx, x1 = x + hx, z0 = z - hz, z1 = z + hz;
    if (top) this.quad(mat, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]);
    if (bottom) this.quad(mat, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    const h = y1 - y0;
    if (sides.includes('s')) this.quad(mat, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    if (sides.includes('n')) this.quad(mat, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [[-x1, y0], [-x0, y0], [-x0, y1], [-x1, y1]]);
    if (sides.includes('e')) this.quad(mat, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [[-z1, y0], [-z0, y0], [-z0, y1], [-z1, y1]]);
    if (sides.includes('w')) this.quad(mat, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]]);
    void h;
  }
  /** 任意方向的长方体：从 a 到 b（局部点）的梁，截面宽 w、高 h（上沿对齐 a/b 的 y + h/2） */
  beam(mat, a, b, w, h, { ends = true } = {}) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz);
    if (L < 1e-5) return;
    const t = [dx / L, dy / L, dz / L];
    let s = [t[2], 0, -t[0]]; const ls = Math.hypot(s[0], s[2]) || 1; s = [s[0] / ls, 0, s[2] / ls];
    if (Math.hypot(t[0], t[2]) < 1e-6) s = [1, 0, 0];
    const u = cross(s, t);
    const hw = w / 2, hh = h / 2;
    const P = (p, i, j) => [p[0] + s[0] * hw * i + u[0] * hh * j, p[1] + s[1] * hw * i + u[1] * hh * j, p[2] + s[2] * hw * i + u[2] * hh * j];
    const a00 = P(a, -1, -1), a10 = P(a, 1, -1), a11 = P(a, 1, 1), a01 = P(a, -1, 1);
    const b00 = P(b, -1, -1), b10 = P(b, 1, -1), b11 = P(b, 1, 1), b01 = P(b, -1, 1);
    this.quad(mat, a01, a11, b11, b01, [[0, 0], [w, 0], [w, L], [0, L]]); // 顶
    this.quad(mat, a10, a00, b00, b10, [[0, 0], [w, 0], [w, L], [0, L]]); // 底
    this.quad(mat, a11, a10, b10, b11, [[0, 0], [h, 0], [h, L], [0, L]].map(([p, q]) => [q, p]));
    this.quad(mat, a00, a01, b01, b00, [[0, 0], [h, 0], [h, L], [0, L]].map(([p, q]) => [q, p]));
    if (ends) {
      this.quad(mat, a00, a10, a11, a01);
      this.quad(mat, b10, b00, b01, b11);
    }
  }
  /** 竖直圆柱（局部），seg 段；收分：r1 为顶半径 */
  cyl(mat, x, z, y0, y1, r0, r1 = r0, seg = 10, { top = true } = {}) {
    const bk = this._b(mat);
    const n = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      n.push([Math.sin(a), Math.cos(a)]);
    }
    const slope = (r0 - r1) / (y1 - y0);
    for (let i = 0; i < seg; i++) {
      const [s0, c0] = n[i], [s1, c1] = n[i + 1];
      const A = this.W([x + s0 * r0, y0, z + c0 * r0]), B = this.W([x + s1 * r0, y0, z + c1 * r0]);
      const C = this.W([x + s1 * r1, y1, z + c1 * r1]), D = this.W([x + s0 * r1, y1, z + c0 * r1]);
      const nA = norm(this.WD([s0, slope, c0])), nB = norm(this.WD([s1, slope, c1]));
      const u0 = (i / seg) * 6.283 * r0, u1 = ((i + 1) / seg) * 6.283 * r0;
      this._triW(bk, [A, B, C], [nA, nB, nB], [[u0, y0], [u1, y0], [u1, y1]]);
      this._triW(bk, [A, C, D], [nA, nB, nA], [[u0, y0], [u1, y1], [u0, y1]]);
      if (top) {
        const T = this.W([x, y1, z]);
        this._triW(bk, [D, C, T], [[0, 1, 0], [0, 1, 0], [0, 1, 0]], [[0, 0], [1, 0], [0.5, 0.5]]);
      }
    }
  }
  /** 旋转体：profile = [[r, y], ...]（自下而上），中心 x,z */
  lathe(mat, x, z, profile, seg = 12) {
    const bk = this._b(mat);
    for (let k = 0; k < profile.length - 1; k++) {
      const [r0, y0] = profile[k], [r1, y1] = profile[k + 1];
      const dr = r1 - r0, dy = y1 - y0; const l = Math.hypot(dr, dy) || 1;
      const ny = -dr / l, nr = dy / l;
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
        const s0 = Math.sin(a0), c0 = Math.cos(a0), s1 = Math.sin(a1), c1 = Math.cos(a1);
        const A = this.W([x + s0 * r0, y0, z + c0 * r0]), B = this.W([x + s1 * r0, y0, z + c1 * r0]);
        const C = this.W([x + s1 * r1, y1, z + c1 * r1]), D = this.W([x + s0 * r1, y1, z + c0 * r1]);
        const n0 = norm(this.WD([s0 * nr, ny, c0 * nr])), n1 = norm(this.WD([s1 * nr, ny, c1 * nr]));
        this._triW(bk, [A, B, C], [n0, n1, n1], [[a0 * r0, y0], [a1 * r0, y0], [a1 * r1, y1]]);
        this._triW(bk, [A, C, D], [n0, n1, n0], [[a0 * r0, y0], [a1 * r1, y1], [a0 * r1, y1]]);
      }
    }
  }
  /**
   * 网格曲面：pts[i][j]（局部点），uvs[i][j]；平滑法线（由网格差分求），flip 翻转朝向。
   */
  grid(mat, pts, uvs, { flip = false } = {}) {
    const R = pts.length, C = pts[0].length;
    const Wp = pts.map((row) => row.map((p) => this.W(p)));
    const Nn = [];
    for (let i = 0; i < R; i++) {
      const row = [];
      for (let j = 0; j < C; j++) {
        const a = Wp[Math.min(i + 1, R - 1)][j], b = Wp[Math.max(i - 1, 0)][j];
        const c = Wp[i][Math.min(j + 1, C - 1)], d = Wp[i][Math.max(j - 1, 0)];
        const di = sub(a, b), dj = sub(c, d);
        let n = norm(cross(dj, di));
        if (flip) n = [-n[0], -n[1], -n[2]];
        row.push(n);
      }
      Nn.push(row);
    }
    const bk = this._b(mat);
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) {
      const a = [i, j], b = [i, j + 1], c = [i + 1, j + 1], d = [i + 1, j];
      const q = flip ? [a, d, c, b] : [a, b, c, d];
      const P = q.map(([r, s]) => Wp[r][s]), N = q.map(([r, s]) => Nn[r][s]), U = q.map(([r, s]) => uvs[r][s]);
      this._triW(bk, [P[0], P[1], P[2]], [N[0], N[1], N[2]], [U[0], U[1], U[2]]);
      this._triW(bk, [P[0], P[2], P[3]], [N[0], N[2], N[3]], [U[0], U[2], U[3]]);
    }
  }
  /** 沿折线扫掠矩形截面（脊、扶手等）；pts 局部点，w 宽、h 高（截面中心在折线上方 h/2 处，bottom 对齐折线） */
  sweep(mat, pts, w, h, { ends = true } = {}) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      this.beam(mat, [a[0], a[1] + h / 2, a[2]], [b[0], b[1] + h / 2, b[2]], w, h, { ends: ends && (i === 0 || i === pts.length - 2) });
    }
  }
  /** 水平多边形（局部，凸或星形，逆时针俯视），y 高度，uv=xz 米 */
  poly(mat, pts, y, { down = false } = {}) {
    let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= pts.length; cz /= pts.length;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if (down) this.tri(mat, [cx, y, cz], [b[0], y, b[1]], [a[0], y, a[1]], [[cx, cz], [b[0], b[1]], [a[0], a[1]]]);
      else this.tri(mat, [cx, y, cz], [a[0], y, a[1]], [b[0], y, b[1]], [[cx, cz], [a[0], a[1]], [b[0], b[1]]]);
    }
  }

  get tris() { let t = 0; for (const b of this.buckets.values()) t += b.tris; return t; }

  /** 输出网格（每材质一个）；返回 Mesh 数组 */
  meshes(name = 'jz') {
    const out = [];
    for (const [mat, b] of this.buckets) {
      if (!b.p.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
      g.setAttribute('aUv', new THREE.Float32BufferAttribute(b.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
      g.setAttribute('aMode', new THREE.Float32BufferAttribute(b.m, 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      const m = new THREE.Mesh(g, mat);
      m.name = `${name}:${mat.name}`;
      out.push(m);
    }
    this.buckets.clear();
    return out;
  }
}

// ---------------------------------------------------------------- 向量小工具
export function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
export function norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
export function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
function faceN(a, b, c, d) {
  const n1 = cross(sub(b, a), sub(c, a)), n2 = cross(sub(c, a), sub(d, a));
  return norm([n1[0] + n2[0], n1[1] + n2[1], n1[2] + n2[2]]);
}
