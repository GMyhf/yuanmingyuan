// 道具几何构建器：把若干 three 基本体（旋转体、盒、棱柱、管、挤出体）按变换累加成一块
// BufferGeometry，并写入每顶点的 color（rgb + a=AO）与 aux。aux 语义随材质而定：
//   石材 / 金属（marble.js、metal.js）：x 凹处、y 棱边、z 雨痕、w=0（不画石缝）
//   彩绘材质（props/mats.js paintMat）：x 凹处、y 棱边、z 粗糙度、w 金属度（贴金）
// 全部确定性。
//
//   const B = new PB();
//   B.set({ col: [1,1,1], ao: 1, cav: 0, edge: 0 });
//   B.lathe([[0,0],[0.3,0],[0.3,0.2]], 24, M);     // 轮廓 [r, y]
//   B.box(w, h, d, M);  B.prism(n, rBot, rTop, h, M);  B.tube(points, r, 8);
//   const geo = B.build();
import * as THREE from 'three';

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();

/** 组合矩阵：平移 [x,y,z]、绕 Y 旋转 ry、绕 X 旋转 rx、绕 Z 旋转 rz、缩放 s（数或 [sx,sy,sz]） */
export function M(x = 0, y = 0, z = 0, ry = 0, s = 1, rx = 0, rz = 0) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  const sc = Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s);
  return m.compose(new THREE.Vector3(x, y, z), q, sc);
}

export class PB {
  constructor() {
    this.P = []; this.N = []; this.U = []; this.C = []; this.A = []; this.I = [];
    this.n = 0;
    this.st = { col: [1, 1, 1], ao: 1, cav: 0, edge: 0, z: 0, w: 0 };
  }
  /** 设置后续顶点的颜色 / AO / aux */
  set(o) { Object.assign(this.st, o); return this; }
  /** 追加一个 three 几何（可带索引）；flat=true 时拆成平面法线（棱柱等硬边体） */
  add(geo, m = null, { flat = false, aoFn = null, colFn = null } = {}) {
    let g = geo;
    if (flat) { g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); }
    const p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv;
    if (m) _m3.getNormalMatrix(m);
    const base = this.n, st = this.st;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i);
      if (nr) _n.fromBufferAttribute(nr, i); else _n.set(0, 1, 0);
      const lx = _v.x, ly = _v.y, lz = _v.z;
      if (m) { _v.applyMatrix4(m); _n.applyMatrix3(_m3).normalize(); }
      this.P.push(_v.x, _v.y, _v.z); this.N.push(_n.x, _n.y, _n.z);
      this.U.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      const ao = aoFn ? aoFn(lx, ly, lz, _v) : st.ao;
      const c = colFn ? colFn(lx, ly, lz, _v) : st.col;
      this.C.push(c[0], c[1], c[2], ao);
      this.A.push(st.cav, st.edge, st.z, st.w);
      this.n++;
    }
    if (g.index) { const ix = g.index.array; for (let i = 0; i < ix.length; i++) this.I.push(base + ix[i]); }
    else for (let i = 0; i < p.count; i++) this.I.push(base + i);
    if (g !== geo) g.dispose();
    geo.dispose();
    return this;
  }
  /** 旋转体：profile = [[r, y], ...]（自下而上），seg 段 */
  lathe(profile, seg = 24, m = null, o = {}) {
    const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y));
    const g = new THREE.LatheGeometry(pts, seg, o.phi0 ?? 0, o.phiLen ?? Math.PI * 2);
    // Lathe 法线在接缝有时朝内：按轮廓方向重算
    g.computeVertexNormals();
    return this.add(g, m, o);
  }
  /** 盒（中心在 m 原点） */
  box(w, h, d, m = null, o = {}) { return this.add(new THREE.BoxGeometry(w, h, d), m, o); }
  /** 底面在 y=0 的盒 */
  boxB(w, h, d, x = 0, y = 0, z = 0, ry = 0, o = {}) { return this.box(w, h, d, M(x, y + h / 2, z, ry), o); }
  /** n 边棱台（底在 y=0）：n 边、底半径、顶半径、高；硬边 */
  prism(n, rb, rt, h, m = null, o = {}) {
    const g = new THREE.CylinderGeometry(rt, rb, h, n, 1, false, o.rot ?? Math.PI / n);
    g.translate(0, h / 2, 0);
    return this.add(g, m, { flat: true, ...o });
  }
  /** 圆柱 / 圆台（底在 y=0），平滑 */
  cyl(rb, rt, h, seg = 16, m = null, o = {}) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!o.open);
    g.translate(0, h / 2, 0);
    return this.add(g, m, o);
  }
  sphere(r, m = null, o = {}) { return this.add(new THREE.SphereGeometry(r, o.ws ?? 12, o.hs ?? 8), m, o); }
  torus(R, r, m = null, o = {}) { return this.add(new THREE.TorusGeometry(R, r, o.rs ?? 6, o.ts ?? 24, o.arc ?? Math.PI * 2), m, o); }
  /** 管：沿折线 pts（Vector3 数组），半径 r（数或 fn(t)） */
  tube(pts, r, radial = 6, m = null, o = {}) {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const segs = o.segs ?? Math.max(4, pts.length * 3);
    const g = new THREE.TubeGeometry(curve, segs, typeof r === 'number' ? r : 1, radial, false);
    if (typeof r === 'function') {
      // 按管长缩放半径
      const pa = g.attributes.position, fr = curve.computeFrenetFrames(segs, false);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs, c = curve.getPointAt(t), k = r(t);
        for (let j = 0; j <= radial; j++) {
          const vi = i * (radial + 1) + j;
          _v.fromBufferAttribute(pa, vi).sub(c).multiplyScalar(k).add(c);
          pa.setXYZ(vi, _v.x, _v.y, _v.z);
        }
      }
      g.computeVertexNormals();
      void fr;
    }
    return this.add(g, m, o);
  }
  /** 挤出：shape（THREE.Shape，xy 平面）沿 +z 挤出 depth，可带倒角 */
  extrude(shape, depth, m = null, o = {}) {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: !!o.bevel, bevelSize: o.bevel || 0, bevelThickness: o.bevel || 0, bevelSegments: o.bevelSeg ?? 1, curveSegments: o.curveSeg ?? 8 });
    return this.add(g, m, o);
  }
  /** 直接加三角面（世界坐标，法线自动） */
  quad(a, b, c, d, nrm = null) {
    const base = this.n, st = this.st;
    const n = nrm || new THREE.Vector3().subVectors(new THREE.Vector3(...c), new THREE.Vector3(...a)).cross(new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...d))).normalize().toArray();
    for (const [p, uv] of [[a, [0, 0]], [b, [1, 0]], [c, [1, 1]], [d, [0, 1]]]) {
      this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.U.push(uv[0], uv[1]);
      this.C.push(st.col[0], st.col[1], st.col[2], st.ao); this.A.push(st.cav, st.edge, st.z, st.w); this.n++;
    }
    this.I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    return this;
  }
  get tris() { return this.I.length / 3; }
  /** 生成 BufferGeometry（color 为 Uint8 归一化 rgba，aux 为 Uint8 归一化） */
  build({ yAO = null } = {}) {
    const g = new THREE.BufferGeometry();
    const n = this.n;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    const c = new Uint8Array(n * 4), a = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      let ao = this.C[i * 4 + 3];
      // 贴地 AO：底部 yAO 米内逐渐变暗
      if (yAO) ao *= 1 - yAO[1] * Math.max(0, 1 - this.P[i * 3 + 1] / yAO[0]);
      for (let k = 0; k < 3; k++) c[i * 4 + k] = Math.round(Math.min(1, Math.max(0, this.C[i * 4 + k])) * 255);
      c[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, ao)) * 255);
      // aux.x（凹处污渍）同时并入 AO，石材 / 金属材质据此压暗缝隙
      const ax = Math.max(this.A[i * 4], (1 - ao) * 0.75);
      a[i * 4] = Math.round(Math.min(1, Math.max(0, ax)) * 255);
      for (let k = 1; k < 4; k++) a[i * 4 + k] = Math.round(Math.min(1, Math.max(0, this.A[i * 4 + k])) * 255);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 4, true));
    g.setAttribute('aux', new THREE.BufferAttribute(a, 4, true));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

/** 一组按材质分开的构建器：parts.get('stone').box(...) */
export class Parts {
  constructor() { this.map = new Map(); }
  get(k) { let b = this.map.get(k); if (!b) { b = new PB(); this.map.set(k, b); } return b; }
  /** → [{ key, geo }] */
  build(o) { const out = []; for (const [k, b] of this.map) if (b.n) out.push({ key: k, geo: b.build(o) }); return out; }
  get tris() { let t = 0; for (const b of this.map.values()) t += b.tris; return t; }
}

/** 给已有几何（如 SDF 网格）补齐 color / aux / uv 属性，使之可用于道具材质 */
export function ensureAttrs(geo, col = [1, 1, 1]) {
  const n = geo.attributes.position.count;
  if (!geo.attributes.color) {
    const c = new Uint8Array(n * 4);
    const ax = geo.attributes.aux;
    for (let i = 0; i < n; i++) {
      c[i * 4] = col[0] * 255; c[i * 4 + 1] = col[1] * 255; c[i * 4 + 2] = col[2] * 255;
      c[i * 4 + 3] = ax ? 255 - Math.round(ax.getX(i) * 0.55 * 255) : 255;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 4, true));
  }
  if (!geo.attributes.aux) geo.setAttribute('aux', new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true));
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return geo;
}
