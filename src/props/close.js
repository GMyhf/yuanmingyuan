// 第 7 轮：近景精模（只给 InstSet 的 close 级用，见 props/lod.js setClose）。
// 人眼高度 2–10 m 处会被看清的道具：铜鹤（镜头 15 左下）、铜鼎（镜头 15 中）、小舟（镜头 16 左下）。
// 名义尺寸、归一化方式与 bronze.js / boat.js 的同名生成器完全一致（同一个实例矩阵可以直接换级）。
//   铜器用 'bronzeC'（props/mats.js closeBronze：包浆、凹处铜绿、凸处磨亮、雨痕、落灰）
//   木作 / 竹篾 / 麻绳用 'craftC'（closeCraft：木纹、人字编、三股绞，aux.w 选种类）
// 细节全部是真几何（浮雕按图案位移网格、羽毛逐片），细纹交给着色器。确定性。
import * as THREE from 'three';
import { Parts, M } from './geo.js';
import { xumizuo, roundXumizuo, finial } from './parts.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Simplex } from '../core/noise.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const NZ = new Simplex(2207);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function normalize(parts, top) {
  for (const p of parts) p.geo.scale(1 / top, 1 / top, 1 / top);
  return parts;
}

/** 由三个基向量（z 轴方向、y 轴大致方向）和原点组成的矩阵；s 为缩放 */
function basis(o, zDir, yHint, s = 1) {
  const z = zDir.clone().normalize();
  const x = new THREE.Vector3().crossVectors(yHint, z).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  if (s !== 1) m.scale(new THREE.Vector3(s, s, s));
  m.setPosition(o);
  return m;
}

/**
 * 网格曲面：fn(i/nu, j/nv) → { p: [x,y,z], cav, edge, z }；返回追加到 B 的顶点区间。
 * wrapU：u 方向首尾相接（旋转体）。法线由三角面平均。
 */
function gridSurface(B, nu, nv, fn, { wrapU = false, m = null } = {}) {
  const P = [], AUX = [], I = [], UV = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const r = fn(i / nu, j / nv);
    P.push(r.p[0], r.p[1], r.p[2]);
    AUX.push([r.cav ?? B.st.cav, r.edge ?? B.st.edge, r.z ?? B.st.z]);
    UV.push(i / nu, j / nv);
  }
  const row = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
    I.push(a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  if (wrapU) {
    // 接缝法线取平均
    const n = g.attributes.normal;
    for (let j = 0; j <= nv; j++) {
      const a = j * row, b = a + nu;
      const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
      n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
    }
  }
  const n0 = B.n;
  B.add(g, m);
  for (let k = 0; k < AUX.length; k++) { const i = n0 + k; B.A[i * 4] = AUX[k][0]; B.A[i * 4 + 1] = AUX[k][1]; B.A[i * 4 + 2] = AUX[k][2]; }
  return [n0, B.n];
}

/** 噪声位移的团块（山石、铜山子）：单位球按 fbm 起伏，凹处写 cav */
function lump(B, m, { amp = 0.28, freq = 2.2, seed = 0, det = 5 } = {}) {
  const g0 = new THREE.IcosahedronGeometry(1, det);
  g0.deleteAttribute('normal'); g0.deleteAttribute('uv');
  const g = mergeVertices(g0);
  g0.dispose();
  const p = g.attributes.position;
  const cav = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = NZ.fbm3(x * freq + seed * 7.1, y * freq + seed * 3.3, z * freq - seed * 5.7, 4);
    const ridge = 1 - Math.abs(NZ.noise3(x * freq * 2.3 + seed, y * freq * 2.3, z * freq * 2.3));
    const k = 1 + amp * n + amp * 0.35 * (ridge - 0.6);
    p.setXYZ(i, x * k, y * k, z * k);
    cav.push(clamp(0.5 - n * 1.6, 0, 1));
  }
  g.computeVertexNormals();
  const n0 = B.n;
  B.add(g, m);
  for (let k = 0; k < cav.length; k++) B.A[(n0 + k) * 4] = Math.max(B.A[(n0 + k) * 4], cav[k]);
}

/** 把 B 中 [n0, n1) 顶点的法线统一翻到与 want(i) 同侧（双面材质下 cgN 不随背面翻转，须朝向正确） */
function orient(B, n0, n1, want) {
  const mid = n0 + ((n1 - n0) >> 1);
  const w = want(mid);
  if (B.N[mid * 3] * w[0] + B.N[mid * 3 + 1] * w[1] + B.N[mid * 3 + 2] * w[2] >= 0) return;
  for (let i = n0; i < n1; i++) { B.N[i * 3] *= -1; B.N[i * 3 + 1] *= -1; B.N[i * 3 + 2] *= -1; }
}

// ------------------------------------------------------------------ 羽毛
/**
 * 单片羽毛（闭合薄片）：根在 z=0、尖在 z=L，宽沿 x，厚沿 +y；中脊（羽轴）隆起，边缘有羽枝的缺刻，
 * 沿长向下弯（curl），横向微拱。
 */
function featherGeo(L, W, T, curl = 0, ns = 10, nw = 6, seed = 0) {
  const P = [], I = [];
  const half = (s, w, top) => {
    const notch = 1 - 0.12 * Math.max(0, Math.sin(s * 37 + seed * 3.1 + (w > 0 ? 0 : 1.7))) * s;
    const wid = W * Math.pow(Math.sin(Math.PI * (0.06 + 0.9 * s)), 0.55) * (s < 0.12 ? 0.5 + s / 0.24 : 1) * notch;
    const x = w * wid;
    const arch = -T * 1.6 * w * w;
    const rachis = T * 0.7 * Math.exp(-(w * w) / 0.012) * (1 - 0.7 * s);
    const th = T * (1 - w * w) * (1 - 0.6 * s);
    const y = -curl * s * s + arch + (top ? th * 0.5 + rachis : -th * 0.5);
    return [x, y, s * L];
  };
  for (const top of [true, false]) {
    const base = P.length / 3;
    for (let j = 0; j <= ns; j++) for (let i = 0; i <= nw; i++) P.push(...half(j / ns, i / nw * 2 - 1, top));
    const row = nw + 1;
    for (let j = 0; j < ns; j++) for (let i = 0; i < nw; i++) {
      const a = base + j * row + i, b = a + 1, c = a + row, d = c + 1;
      if (top) I.push(a, c, d, a, d, b); else I.push(a, d, c, a, b, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

/** 羽根一段（被上一片压住的部分）写凹处：积垢、铜绿落在羽片之间 */
function featherCav(B, n0, ns, nw) {
  const per = (ns + 1) * (nw + 1);
  for (let i = n0; i < B.n; i++) {
    const j = Math.floor(((i - n0) % per) / (nw + 1)), sN = j / ns;
    B.A[i * 4] = Math.max(B.A[i * 4], 0.6 * (1 - sN) * (1 - sN));
    B.A[i * 4 + 1] = Math.max(B.A[i * 4 + 1], 0.35 * sN * sN); // 羽尖略磨亮
  }
}

/**
 * 在椭球表面铺一层羽：E = 椭球（局部系矩阵 em、半径 [a,b,c]）；pts = [[u, v, len, wid, curl, lift]]，
 * u 沿 z（前 + / 后 −）、v 沿 y；羽毛沿 dir（局部）方向贴面伸出，side = ±1 取 x 正 / 负侧的面。
 */
function featherLayer(B, em, rad, side, pts, dir, seedBase = 0) {
  const [a, b, c] = rad;
  const nm = new THREE.Matrix3().getNormalMatrix(em);
  let k = 0;
  for (const [u, v, L, W, curl, lift, thick] of pts) {
    const r2 = 1 - u * u - v * v;
    const x = side * a * Math.sqrt(Math.max(0.02, r2));
    const p = V(x, b * v, c * u);
    const n = V(x / (a * a), p.y / (b * b), p.z / (c * c)).normalize();
    const t = dir.clone().sub(n.clone().multiplyScalar(dir.dot(n))).normalize();
    p.add(n.clone().multiplyScalar(lift));
    const wp = p.applyMatrix4(em), wn = n.applyMatrix3(nm).normalize(), wt = t.transformDirection(em);
    const g = featherGeo(L, W, thick ?? 0.006, curl, 10, 6, seedBase + k++);
    const n0 = B.n;
    B.add(g, basis(wp, wt, wn));
    featherCav(B, n0, 10, 6);
  }
}

// ------------------------------------------------------------------ 铜鹤（近景）
/** 与 bronze.js crane() 同一套尺寸（归一化高 hy + 0.15），细节到 4K 下 3–6 m 可看 */
export function craneClose() {
  const P = new Parts();
  const B = P.get('bronzeC'), S = P.get('hanbaiyu');
  const hb = 0.3;
  S.set({ edge: 0.3 });
  roundXumizuo(S, 0.32, hb, 48);
  // 铜山子：几块噪声团块（有皴、凹处积锈）
  B.set({ cav: 0.15, edge: 0, z: 0 });
  for (const [x, z, r, h, sd] of [[0, 0, 0.22, 0.1, 1], [0.08, 0.06, 0.13, 0.13, 2], [-0.09, -0.04, 0.12, 0.09, 3], [0.02, -0.12, 0.1, 0.07, 4]]) lump(B, M(x, hb + 0.03, z, x * 7, [r, h, r * 0.85]), { amp: 0.3, freq: 2.4, seed: sd, det: 4 });
  const yb = hb + 0.1;
  // 腿：胫部鳞环（半径按 sin 起伏）、跗关节隆起；上端没入腹羽
  for (const s of [-1, 1]) {
    const pts = [V(s * 0.05, yb, 0.02), V(s * 0.05, yb + 0.25, -0.02), V(s * 0.055, yb + 0.33, -0.05), V(s * 0.06, yb + 0.55, 0.0), V(s * 0.062, yb + 0.66, 0.01)];
    B.set({ cav: 0.1, edge: 0.15 });
    B.tube(pts, (t) => 0.014 * (1 + 0.1 * Math.max(0, Math.sin(t * 150)) * (t < 0.55 ? 1 : 0) + 0.5 * Math.exp(-((t - 0.5) ** 2) / 0.002) + (t > 0.8 ? (t - 0.8) * 4 : 0)), 12, null, { segs: 80 });
    // 趾：三前一后，每趾两节 + 爪
    for (const a of [-0.55, 0, 0.55, Math.PI]) {
      const len = a === Math.PI ? 0.045 : a === 0 ? 0.1 : 0.085;
      const dx = Math.sin(a), dz = Math.cos(a);
      const x0 = s * 0.05, z0 = 0.02;
      const tp = [V(x0, yb + 0.006, z0), V(x0 + dx * len * 0.5, yb + 0.01, z0 + dz * len * 0.5), V(x0 + dx * len, yb + 0.004, z0 + dz * len)];
      B.tube(tp, (t) => 0.0085 * (1 - 0.45 * t) * (1 + 0.15 * Math.max(0, Math.sin(t * 30))), 8, null, { segs: 16 });
      B.set({ edge: 0.5 });
      B.add(new THREE.ConeGeometry(0.004, 0.018, 8).rotateX(Math.PI / 2).translate(0, 0, 0.009), basis(tp[2], V(dx, -0.4, dz), V(0, 1, 0)));
      B.set({ edge: 0.15 });
    }
  }
  // 身体（底形，羽毛铺在上面）
  const yBody = yb + 0.62;
  B.set({ cav: 0.05, edge: 0.05 });
  B.sphere(1, M(0, yBody, -0.02, 0, [0.2, 0.21, 0.37], -0.3), { ws: 48, hs: 32 });
  const chestM = M(0, yBody + 0.08, 0.17, 0, [1, 1, 1], -0.2);
  B.sphere(1, chestM.clone().multiply(M(0, 0, 0, 0, [0.12, 0.13, 0.12])), { ws: 32, hs: 24 });
  // 胸羽 / 腹侧羽：铺在身体椭球前下部的鳞状小羽（胸前的小球被身体包住，看不到），左右各半
  {
    const bodyM = M(0, yBody, -0.02, 0, 1, -0.3), rad = [0.2, 0.21, 0.37];
    for (const side of [-1, 1]) {
      const pts = [];
      for (let r = 5; r >= 0; r--) {
        const v = 0.42 - r * 0.19;
        const n = r < 3 ? 5 : 8;
        for (let k = side > 0 ? 0 : 1; k < n; k++) {
          const u = 0.95 - k * (r < 3 ? 0.09 : 0.14) - Math.abs(v) * 0.15 + (r % 2) * 0.04;
          if (u * u + v * v > 0.97) continue;
          pts.push([u, v, 0.06 + r * 0.006, 0.026, 0.006, 0.002 + (5 - r) * 0.0012, 0.004]);
        }
      }
      featherLayer(B, bodyM, rad, side, pts, V(0, -1, 0.2), 100 + (side > 0 ? 50 : 0));
    }
  }
  // 合拢的翅：底形 + 六行覆羽 / 飞羽（上行小、压在外面；下行长、伸过尾部）
  for (const s of [-1, 1]) {
    const em = M(s * 0.15, yBody + 0.05, -0.06, s * 0.1, 1, -0.38);
    const rad = [0.075, 0.16, 0.34];
    B.set({ cav: 0.05, edge: 0.05 });
    B.sphere(1, em.clone().multiply(M(0, 0, 0, 0, rad)), { ws: 32, hs: 20 });
    for (let r = 5; r >= 0; r--) {
      const v = 0.62 - r * 0.21;
      const n = 6 + Math.min(r, 3);
      const pts = [];
      for (let k = 0; k < n; k++) {
        const u = 0.72 - r * 0.07 - (k / n) * (1.25 - r * 0.06);
        const L = r >= 4 ? 0.2 + (1 - k / n) * 0.1 + (r - 4) * 0.06 : 0.07 + r * 0.025;
        const W = r >= 4 ? 0.04 : 0.03 + r * 0.003;
        pts.push([u, v + 0.04 * Math.sin(k * 1.7), L, W, r >= 4 ? 0.03 : 0.008, 0.003 + (5 - r) * 0.0035, r >= 4 ? 0.007 : 0.005]);
      }
      featherLayer(B, em, rad, s, pts, V(0, -0.28, -1), r * 20 + (s > 0 ? 7 : 0));
    }
    // 三级飞羽：披在尾上的下垂卷羽（鹤的"蓬松尾"）
    const tp = [];
    for (let k = 0; k < 5; k++) tp.push([-0.62 - k * 0.05, 0.25 - k * 0.12, 0.26 + 0.03 * Math.sin(k * 2.1), 0.045, 0.12 + k * 0.012, 0.006, 0.007]);
    featherLayer(B, em, rad, s, tp, V(-s * 0.15, -0.55, -1), 300 + (s > 0 ? 9 : 0));
  }
  // 尾羽（短，藏在卷羽下）
  for (const [x, ry] of [[-0.05, -0.25], [0, 0], [0.05, 0.25]]) B.sphere(1, M(x, yBody - 0.07, -0.36, ry, [0.07, 0.06, 0.2], 0.65), { ws: 16, hs: 10 });
  // 颈：S 形，高分段；颈根一圈下垂的颈羽
  const neck = [V(0, yBody + 0.08, 0.24), V(0, yBody + 0.26, 0.34), V(0, yBody + 0.44, 0.31), V(0, yBody + 0.58, 0.21), V(0, yBody + 0.72, 0.21), V(0, yBody + 0.82, 0.28)];
  B.set({ cav: 0.03, edge: 0.12 });
  {
    // 颈：沿曲线的网格，表面铸出细小的鳞状颈羽（每片约 1.5 cm，错行排列；片缘凸、片间凹）
    const curve = new THREE.CatmullRomCurve3(neck, false, 'centripetal');
    const NT = 220, NA = 40, fr = curve.computeFrenetFrames(NT, false);
    // Frenet 法向在拐点会翻转：改用平行移动标架
    const Nn = [fr.normals[0].clone()];
    for (let i = 1; i <= NT; i++) { const t = fr.tangents[i]; const n = Nn[i - 1].clone(); n.sub(t.clone().multiplyScalar(n.dot(t))).normalize(); Nn.push(n); }
    const pts = curve.getSpacedPoints(NT);
    gridSurface(B, NA, NT, (ua, vt) => {
      const i = Math.round(vt * NT), t = fr.tangents[i], n = Nn[i], b = new THREE.Vector3().crossVectors(t, n);
      const a = ua * Math.PI * 2, r0 = 0.07 * (1.0 - 0.55 * vt);
      const ct = vt * 70, row = Math.floor(ct), ca = ua * 14 + (row % 2) * 0.5;
      const fx = ca - Math.floor(ca) - 0.5, fy = ct - row;
      // 片形：下缘圆弧（朝颈根方向的 fy 小端），片中微鼓
      const edgeD = fy - (0.3 - 0.9 * fx * fx);
      const sc = vt > 0.9 ? 0 : sstep(-0.05, 0.25, edgeD) * (1 - fy) * 0.8 + 0.2;
      const r = r0 * (1 + 0.035 * sc * (1 - vt));
      const d = n.clone().multiplyScalar(Math.cos(a)).add(b.clone().multiplyScalar(Math.sin(a)));
      const p = pts[i].clone().add(d.multiplyScalar(r));
      return { p: [p.x, p.y, p.z], cav: 0.05 + (1 - sstep(-0.05, 0.08, edgeD)) * 0.5 * (1 - vt), edge: 0.12 + sc * 0.25 };
    }, { wrapU: true });
    for (let ring = 0; ring < 3; ring++) {
      const t = 0.05 + ring * 0.06, c = curve.getPointAt(t), tg = curve.getTangentAt(t);
      const r = 0.07 * (1 - 0.55 * t);
      const nr = 12 - ring * 2;
      for (let k = 0; k < nr; k++) {
        const a = (k / nr) * Math.PI * 2 + ring * 0.3;
        const side = V(Math.cos(a), 0, Math.sin(a));
        const out = side.clone().sub(tg.clone().multiplyScalar(side.dot(tg))).normalize();
        const p = c.clone().add(out.clone().multiplyScalar(r * 0.92));
        const down = tg.clone().multiplyScalar(-1).add(out.clone().multiplyScalar(0.25)).normalize();
        const n0 = B.n;
        B.add(featherGeo(0.085 - ring * 0.012, 0.024, 0.004, 0.01, 8, 5, 500 + ring * 20 + k), basis(p, down, out));
        featherCav(B, n0, 8, 5);
      }
    }
  }
  // 头：颅、丹顶（粗糙凸起）、眼窝与眼、上下喙（中缝、鼻孔沟）
  const hy = yBody + 0.84, hz = 0.3;
  B.set({ cav: 0.02, edge: 0.4 });
  B.sphere(1, M(0, hy, hz, 0, [0.05, 0.05, 0.068]), { ws: 32, hs: 24 });
  B.set({ cav: 0.25, edge: 0.3 });
  lump(B, M(0, hy + 0.038, hz - 0.005, 0, [0.032, 0.02, 0.038]), { amp: 0.18, freq: 6, seed: 9, det: 3 });
  for (const s of [-1, 1]) {
    B.set({ cav: 0.6, edge: 0 });
    B.torus(0.011, 0.0035, M(s * 0.044, hy + 0.012, hz + 0.024, s * Math.PI / 2, 1), { rs: 8, ts: 20 });
    B.set({ cav: 0.0, edge: 0.9 });
    B.sphere(0.0085, M(s * 0.043, hy + 0.012, hz + 0.024), { ws: 14, hs: 10 });
  }
  // 喙：上喙长、下喙短，中间一道暗缝；尖端磨亮
  const beakM = M(0, hy + 0.006, hz + 0.05, 0, 1, -0.55);
  const beak = (len, r0, yOff, sy) => {
    const g = new THREE.CylinderGeometry(0.0006, r0, len, 16, 12);
    g.rotateX(Math.PI / 2); g.translate(0, 0, len / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i) / len;
      // 横截面：上喙上缘有脊、下喙扁
      const y = p.getY(i);
      p.setY(i, (y > 0 ? y * (1 + 0.25 * (1 - z)) : y * 0.6) * sy + yOff * (1 - z));
      p.setX(i, p.getX(i) * 0.85);
    }
    g.computeVertexNormals();
    return g;
  };
  B.set({ cav: 0.05, edge: 0.55 });
  B.add(beak(0.23, 0.02, 0.005, 1), beakM);
  B.add(beak(0.2, 0.016, -0.008, 0.8), beakM);
  B.set({ cav: 1, edge: 0 });
  for (const s of [-1, 1]) B.box(0.0025, 0.003, 0.04, beakM.clone().multiply(M(s * 0.0125, 0.008, 0.035, s * 0.12)));
  const parts = P.build({ yAO: [0.15, 0.4] });
  return normalize(parts, hy + 0.15);
}

// ------------------------------------------------------------------ 铜鼎（近景）
/** 回纹（回字形同心方框）高度：fx, fy ∈ [0,1) */
function huiwen(fx, fy) {
  const d = Math.max(Math.abs(fx - 0.5), Math.abs(fy - 0.5));
  const line = (c, w) => sstep(w, w * 0.4, Math.abs(d - c));
  return Math.max(line(0.4, 0.07), line(0.2, 0.065), sstep(0.07, 0.03, d));
}
/** 饕餮面（兽面）：x ∈ [-1,1]、y ∈ [0,1]（下 → 上）；返回 0..1 高度，-1 表示不在纹样内 */
function taotie(x, y) {
  const ax = Math.abs(x);
  if (ax > 0.62) return -1;
  let h = 0;
  const band = (d, w) => sstep(w, w * 0.5, Math.abs(d));
  // 鼻梁：中间竖脊
  if (ax < 0.05 && y > 0.12 && y < 0.88) h = Math.max(h, 1 - ax / 0.06);
  // 眼：圆眼珠 + 眼眶，瞳孔下凹
  const er = Math.hypot(ax - 0.2, (y - 0.55) * 1.1);
  h = Math.max(h, sstep(0.085, 0.07, er) * (er < 0.028 ? 0.55 : 1), band(er - 0.105, 0.018) * 0.8);
  // 眉 / 角：上方向外翻卷的 C 形
  const hr = Math.hypot(ax - 0.36, y - 0.66);
  if (y > 0.6 || ax > 0.4) h = Math.max(h, band(hr - 0.2, 0.032) * 0.95);
  const hr2 = Math.hypot(ax - 0.48, y - 0.78);
  h = Math.max(h, band(hr2 - 0.08, 0.025) * 0.9);
  // 颊 / 口：下方内卷
  const cr = Math.hypot(ax - 0.28, y - 0.28);
  if (y < 0.34) h = Math.max(h, band(cr - 0.15, 0.03) * 0.85);
  const cr2 = Math.hypot(ax - 0.14, y - 0.2);
  h = Math.max(h, band(cr2 - 0.06, 0.022) * 0.8);
  // 面内底纹：细云雷
  if (h < 0.05) h = 0.28 * huiwen(((x + 1) * 9) % 1, (y * 6) % 1);
  return h;
}

/** 鼎：尺寸与 bronze.js tripod() 相同；腹部一圈兽面回纹浮雕、上下连珠纹，扁环立耳、兽面膝、蹄足 */
export function tripodClose() {
  const P = new Parts();
  const S = P.get('hanbaiyu'), B = P.get('bronzeC');
  const hb = 0.55;
  S.set({ edge: 0.3 });
  xumizuo(S, 1.3, 1.3, hb, null, { lotus: true, panels: true });
  const yl = 0.42;
  // 三足：外撇蹄形，膝部兽面
  B.set({ cav: 0.1, edge: 0.25 });
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 3 + (i / 3) * Math.PI * 2;
    const s = Math.sin(a), c = Math.cos(a);
    const r0 = 0.3, r1 = 0.4, y0 = yl + 0.06, th = 0.05;
    const pts = [V(s * r0, y0, c * r0), V(s * (r0 + r1) * 0.55, y0 * 0.6, c * (r0 + r1) * 0.55), V(s * r1 * 0.98, y0 * 0.22, c * r1 * 0.98), V(s * r1 * 1.05, 0.04, c * r1 * 1.05)];
    B.tube(pts, (t) => th * (1 - 0.35 * Math.sin(t * Math.PI) + 0.35 * Math.pow(t, 5)), 16, null, { segs: 32 });
    // 膝部兽面：鼓包 + 双目 + 卷眉
    const kp = V(s * r0 * 1.06, y0 * 0.9, c * r0 * 1.06), out = V(s, 0.15, c).normalize();
    const km = basis(kp, out, V(0, 1, 0));
    B.set({ cav: 0.2, edge: 0.4 });
    B.sphere(1, km.clone().multiply(M(0, 0, 0, 0, [th * 1.5, th * 1.7, th * 1.1])), { ws: 20, hs: 14 });
    for (const sx of [-1, 1]) {
      B.set({ cav: 0, edge: 0.8 });
      B.sphere(1, km.clone().multiply(M(sx * th * 0.55, th * 0.35, th * 0.95, 0, [th * 0.28, th * 0.24, th * 0.18])), { ws: 10, hs: 8 });
      B.set({ cav: 0.3, edge: 0.5 });
      B.torus(th * 0.5, th * 0.1, km.clone().multiply(M(sx * th * 0.55, th * 0.7, th * 0.85, 0, 1, -0.3)), { rs: 5, ts: 14, arc: Math.PI });
    }
    // 蹄：两瓣
    B.set({ cav: 0.2, edge: 0.5 });
    const fp = V(s * r1 * 1.05, 0, c * r1 * 1.05);
    for (const sx of [-1, 1]) B.sphere(1, basis(fp.clone().add(V(0, 0.03, 0)), V(s, 0, c), V(0, 1, 0)).multiply(M(sx * th * 0.42, 0, th * 0.25, 0, [th * 0.6, th * 0.7, th * 0.95])), { ws: 14, hs: 10 });
  }
  // 腹：沿轮廓重采样的旋转网格，腹部纹带按图案向外位移
  const prof = [[0.001, yl], [0.22, yl], [0.38, yl + 0.06], [0.47, yl + 0.18], [0.5, yl + 0.32], [0.48, yl + 0.44], [0.44, yl + 0.5],
    [0.46, yl + 0.52], [0.47, yl + 0.56], [0.44, yl + 0.57], [0.4, yl + 0.56]];
  const len = [0];
  for (let i = 1; i < prof.length; i++) len.push(len[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  const total = len[len.length - 1];
  // 平滑轮廓：在折线上做 Catmull-Rom 插值
  const cr = new THREE.CatmullRomCurve3(prof.map(([r, y]) => V(r, y, 0)), false, 'centripetal', 0.5);
  const bandY0 = yl + 0.215, bandY1 = yl + 0.415, sectors = 6;
  // 行：纹带内密（约 2 mm），带外疏
  const rowsV = [];
  {
    const fine = [], N0 = 600;
    for (let i = 0; i <= N0; i++) fine.push(cr.getPointAt(i / N0));
    let last = -1;
    for (let i = 0; i <= N0; i++) {
      const q = fine[i], inBand = q.y > bandY0 - 0.01 && q.y < bandY1 + 0.01;
      if (i === 0 || i === N0 || inBand || i - last >= 8) { rowsV.push(q); last = i; }
    }
  }
  const NU = 768, NV = rowsV.length - 1;
  gridSurface(B, NU, NV, (u, v) => {
    const q = rowsV[Math.round(v * NV)];
    let r = q.x, y = q.y;
    let h = 0, cav = 0.05, edge = 0.1, z = 0;
    if (y > bandY0 && y < bandY1) {
      const t = (y - bandY0) / (bandY1 - bandY0);
      if (t < 0.11 || t > 0.89) {
        // 连珠纹
        const tt = t < 0.11 ? t / 0.11 : (t - 0.89) / 0.11;
        const bu = (u * 120) % 1;
        const d = Math.hypot(bu - 0.5, (tt - 0.5) * 1.1);
        h = sstep(0.42, 0.3, d) * 0.8;
      } else {
        const tm = (t - 0.14) / 0.72;
        const su = (u * sectors) % 1;
        const tx = (su - 0.5) * 2;
        const tv = tm < 0 || tm > 1 ? -1 : taotie(tx * 1.25, tm);
        h = tv >= 0 ? 0.25 + 0.75 * tv : 0.35 * huiwen((u * 60) % 1, (clamp(t, 0.14, 0.86) - 0.14) / 0.72 * 3 % 1);
        // 纹带上下的凹线
        if (t < 0.14 || t > 0.86) h = 0;
      }
      z = (1 - h) * 0.9;
      edge = 0.1 + h * 0.6;
      cav = 0.1;
      r += h * 0.0075;
    }
    const a = u * Math.PI * 2;
    return { p: [Math.sin(a) * r, y, Math.cos(a) * r], cav, edge, z };
  }, { wrapU: true });
  void total;
  // 弦纹
  B.set({ cav: 0.1, edge: 0.5, z: 0 });
  B.torus(0.4975, 0.006, M(0, yl + 0.425, 0, 0, 1, Math.PI / 2), { rs: 8, ts: 128 });
  B.torus(0.4935, 0.006, M(0, yl + 0.205, 0, 0, 1, Math.PI / 2), { rs: 8, ts: 128 });
  // 立耳：扁方环（挤出 + 倒角），外沿一道凹线
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape();
    const w = 0.17, h = 0.33, rr = 0.03, t = 0.038;
    const rect = (path, x0, y0, x1, y1, r) => {
      path.moveTo(x0 + r, y0); path.lineTo(x1 - r, y0); path.quadraticCurveTo(x1, y0, x1, y0 + r); path.lineTo(x1, y1 - r);
      path.quadraticCurveTo(x1, y1, x1 - r, y1); path.lineTo(x0 + r, y1); path.quadraticCurveTo(x0, y1, x0, y1 - r); path.lineTo(x0, y0 + r); path.quadraticCurveTo(x0, y0, x0 + r, y0);
    };
    rect(sh, -w / 2, 0, w / 2, h, rr);
    const hole = new THREE.Path();
    rect(hole, -w / 2 + t, t, w / 2 - t, h - t, rr * 0.5);
    sh.holes.push(hole);
    B.set({ cav: 0.1, edge: 0.7 });
    B.extrude(sh, 0.03, M(s * 0.35, yl + 0.54, -0.015, 0, [1, 1, 1], 0, -s * 0.12), { bevel: 0.006, bevelSeg: 3, curveSeg: 6 });
  }
  // 盖：穹顶 + 一圈镂空云纹（环 + 凹洞写深 cav）+ 莲瓣座宝钮
  B.set({ cav: 0.05, edge: 0.2, z: 0 });
  B.lathe([[0.42, yl + 0.56], [0.44, yl + 0.6], [0.4, yl + 0.66], [0.32, yl + 0.74], [0.2, yl + 0.8], [0.08, yl + 0.83], [0.001, yl + 0.84]], 96);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    B.set({ cav: 0.1, edge: 0.6 });
    B.torus(0.034, 0.0075, M(Math.sin(a) * 0.365, yl + 0.68, Math.cos(a) * 0.365, a, 1, -0.6), { rs: 8, ts: 20 });
    B.torus(0.016, 0.005, M(Math.sin(a + 0.2) * 0.37, yl + 0.665, Math.cos(a + 0.2) * 0.37, a, 1, -0.6), { rs: 6, ts: 14 });
    B.set({ cav: 1, edge: 0 });
    B.sphere(1, M(Math.sin(a) * 0.362, yl + 0.68, Math.cos(a) * 0.362, a, [0.022, 0.022, 0.006], -0.6), { ws: 10, hs: 6 });
  }
  B.set({ cav: 0.1, edge: 0.5 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    B.sphere(1, M(Math.sin(a) * 0.055, yl + 0.845, Math.cos(a) * 0.055, a, [0.02, 0.012, 0.035], -0.9), { ws: 10, hs: 6 });
  }
  finial(B, 0.06, M(0, yl + 0.83, 0));
  const parts = P.build({ yAO: [0.2, 0.4] });
  for (const p of parts) if (p.key === 'bronzeC') p.geo.translate(0, hb, 0);
  return normalize(parts, hb + yl + 0.98);
}

// ------------------------------------------------------------------ 小舟（近景）
/**
 * 小舟（乌篷）近景：船长 1、首朝 +Z、水线 y=0，与 boat.js skiff() 同尺寸。
 * 船壳按列板放样（7 条，搭接处 3 mm 台阶 + 油灰缝）、舷边压条、舱内侧板与肋骨、带板缝的甲板、
 * 三道坐板、系缆桩与垂入水中的缆绳、一盘绳、竹篙（竹节）、竹篾人字编船篷（篷骨、包边）、尾橹、斗笠。
 */
export function skiffClose() {
  const P = new Parts();
  const H = P.get('craftC');
  const L = 1, W = 0.22, D = 0.06, T = 0.025, sheer = 0.06, blunt = 0.25;
  const sec = (t) => {
    const u = t * 2 - 1;
    const hw = (W / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), 0.45) + (u < 0 ? (W / 2) * blunt * Math.pow(Math.max(0, -u), 6) : 0);
    const top = D + sheer * Math.pow(Math.abs(u), 2.2);
    const bot = -T * (1 - Math.pow(Math.abs(u), 3)) + Math.pow(Math.abs(u), 4) * 0.25 * D;
    return { z: (t - 0.5) * L, hw: Math.max(0.02 * W, hw), top, bot };
  };
  const xAt = (s, y, side) => {
    const v = (y - s.bot) / Math.max(1e-4, s.top - s.bot);
    const flare = Math.sin(Math.min(1, v * 1.6) * Math.PI / 2);
    return side * s.hw * (0.55 + 0.45 * flare) * (v < 0.02 ? 0.55 : 1);
  };
  // 列板：自龙骨向上 7 条（v 为占舷高的比例），颜色逐条略变
  const strakes = [0, 0.2, 0.36, 0.5, 0.63, 0.75, 0.87, 1.0];
  const tone = [0.8, 0.95, 1.05, 0.9, 1.08, 0.97, 0.78];
  const wood = [0.085, 0.06, 0.042];   // 桐油旧木，日晒后偏灰
  const NX = 64;
  for (const side of [-1, 1]) {
    for (let k = 0; k < strakes.length - 1; k++) {
      const v0 = strakes[k], v1 = strakes[k + 1];
      const fr = [0, 0.1, 0.2, 0.6, 1];         // 每条板：下沿油灰缝（暗）→ 板面 → 上沿
      const lap = 0.0022;                       // 搭接台阶（名义单位，约 1.3 cm）
      const col = wood.map((c) => c * tone[k]);
      gridSurface(H, NX, fr.length - 1, (i, jf) => {
        const jj = Math.round(jf * (fr.length - 1));
        const s = sec(i);
        const v = v0 + (v1 - v0) * fr[jj];
        const y = s.bot + (s.top - s.bot) * v;
        const x = xAt(s, y, side) + side * (jj === 0 ? lap : lap * (1 - fr[jj]) * 0.6);
        return { p: [x, y, s.z], cav: jj <= 1 && k > 0 ? 1 : 0.05, edge: jj === fr.length - 1 ? 0.3 : 0, z: 0.7 };
      });
      const n1 = H.n, n0 = n1 - (NX + 1) * fr.length;
      for (let i = n0; i < n1; i++) {
        const jj = Math.floor((i - n0) / (NX + 1));
        const dk = jj <= 1 && k > 0 ? 0.25 : 1;   // 油灰缝：近黑
        H.C[i * 4] = col[0] * dk; H.C[i * 4 + 1] = col[1] * dk; H.C[i * 4 + 2] = col[2] * dk; H.A[i * 4 + 3] = 0;
      }
      orient(H, n0, n1, () => [side, 0, 0]);
      // 船钉：沿每条缝一排铁钉头（锈黑）
      if (k > 0) {
        H.set({ col: [0.03, 0.022, 0.018], cav: 0.2, edge: 0.4, z: 0.6, w: 0, ao: 1 });
        for (let t = 0.08 + 0.011 * (k % 3); t < 0.93; t += 0.034) {
          const s = sec(t + 0.004 * Math.sin(t * 91 + k * 3));
          const y = s.bot + (s.top - s.bot) * (v0 + (v1 - v0) * 0.3);
          const x = xAt(s, y, side) + side * lap * 0.9;
          H.sphere(1, M(x, y, s.z, 0, [0.0011, 0.0011, 0.0011]), { ws: 6, hs: 4 });
        }
      }
    }
  }
  // 舷内侧板（甲板到舷边）与舷边压条
  const yDeck = D - 0.016;
  H.set({ col: [0.07, 0.043, 0.026], cav: 0.1, edge: 0, z: 0.75, w: 0, ao: 0.75 });
  for (const side of [-1, 1]) {
    const [i0, i1] = gridSurface(H, NX, 1, (i, j) => {
      const s = sec(0.03 + i * 0.94);
      const y = j ? s.top - 0.0015 : yDeck;
      return { p: [xAt(s, y, side) * 0.94, y, s.z] };
    });
    orient(H, i0, i1, () => [-side, 0, 0]);
    H.set({ col: [0.06, 0.036, 0.022], edge: 0.6, cav: 0, z: 0.55 });
    const rail = [];
    for (let i = 0; i <= 24; i++) { const s = sec(0.02 + (i / 24) * 0.96); rail.push(V(xAt(s, s.top, side) * 1.01, s.top + 0.001, s.z)); }
    H.tube(rail, 0.0042, 8, null, { segs: 96 });
    H.set({ col: [0.07, 0.043, 0.026], cav: 0.1, edge: 0, z: 0.75 });
  }
  // 甲板：纵向木板，每块一条暗缝
  H.set({ col: [0.085, 0.052, 0.03], cav: 0.05, edge: 0, z: 0.8, ao: 0.85 });
  const nb = 9;
  for (let k = 0; k < nb; k++) {
    gridSurface(H, 24, 1, (i, j) => {
      const z = -0.45 + i * 0.9, s = sec(0.5 + z);
      const w = s.hw * 0.9;
      const x = -w + (2 * w) * ((k + j * 0.96) / nb);
      return { p: [x, yDeck, z], cav: j === 0 ? 0.0 : 0.0 };
    });
    const n1 = H.n, n0 = n1 - 50;
    const t = 0.88 + 0.24 * ((k * 0.618) % 1);
    for (let i = n0; i < n1; i++) { H.C[i * 4] *= t; H.C[i * 4 + 1] *= t; H.C[i * 4 + 2] *= t; }
    orient(H, n0, n1, () => [0, 1, 0]);
  }
  // 板缝
  H.set({ col: [0.02, 0.014, 0.01], cav: 1 });
  for (let k = 1; k < nb; k++) {
    const [i0, i1] = gridSurface(H, 24, 1, (i, j) => {
      const z = -0.45 + i * 0.9, s = sec(0.5 + z);
      const w = s.hw * 0.9, x = -w + (2 * w) * (k / nb) + (j - 0.5) * 0.0012;
      return { p: [x, yDeck + 0.0003, z] };
    });
    orient(H, i0, i1, () => [0, 1, 0]);
  }
  // 坐板（带两头的托木）与肋骨（只露在甲板以上的一截）
  H.set({ col: [0.1, 0.062, 0.036], cav: 0.05, edge: 0.6, z: 0.65, ao: 1 });
  for (const z of [-0.27, 0.12, 0.33]) {
    const s = sec(0.5 + z);
    H.boxB(s.hw * 1.78, 0.007, 0.042, 0, D - 0.01, z);
    for (const sx of [-1, 1]) H.boxB(0.008, D - 0.01 - yDeck, 0.03, sx * s.hw * 0.8, yDeck, z);
  }
  // 系缆桩（船头）+ 缆绳：绕桩两圈后越过船头垂入水中
  const bowZ = 0.42, bs = sec(0.5 + bowZ);
  H.set({ col: [0.08, 0.05, 0.03], edge: 0.7, z: 0.5 });
  H.cyl(0.0055, 0.006, 0.03, 12, M(0, yDeck, bowZ));
  H.cyl(0.0085, 0.0085, 0.003, 12, M(0, yDeck + 0.03, bowZ));
  H.set({ col: [0.21, 0.17, 0.11], cav: 0.1, edge: 0, z: 0.9, w: 1, ao: 1 });
  for (let k = 0; k < 2; k++) H.torus(0.0068, 0.0016, M(0, yDeck + 0.012 + k * 0.0045, bowZ, 0, 1, Math.PI / 2), { rs: 8, ts: 24 });
  const rope = [V(0.006, yDeck + 0.014, bowZ), V(0.012, yDeck + 0.016, bowZ + 0.03), V(0.014, bs.top + 0.02, 0.495), V(0.018, 0.03, 0.535), V(0.024, -0.005, 0.56), V(0.03, -0.04, 0.585)];
  H.tube(rope, 0.0016, 8, null, { segs: 64 });
  // 船头甲板上的一盘绳（螺旋）
  {
    const pts = [];
    for (let i = 0; i <= 90; i++) { const a = i * 0.35, r = 0.008 + i * 0.00017; pts.push(V(-0.03 + Math.cos(a) * r, yDeck + 0.0018 + (i % 30 === 0 ? 0.0008 : 0), 0.33 + Math.sin(a) * r)); }
    H.tube(pts, 0.0016, 6, null, { segs: 360 });
  }
  // 乌篷：竹篾人字编（aux.w 0.5），内外两层，前后包边竹条、篷骨
  H.set({ col: [0.05, 0.042, 0.03], cav: 0, edge: 0, z: 0.55, w: 0.5, ao: 1 }); // 乌篷：竹篾刷黑桐油，旧而发灰
  {
    const w = W * 0.82, l = 0.32, h = 0.075, y = D - 0.005, z = -0.06;
    const g = new THREE.CylinderGeometry(1, 1, l, 64, 24, true, -Math.PI / 2, Math.PI);
    g.rotateX(-Math.PI / 2); g.scale(w / 2, h, 1); g.translate(0, y, z);
    H.add(g);
    const g2 = g.clone(); g2.scale(0.985, 0.985, 1); g2.translate(0, y * 0.015, 0);
    const nn = g2.attributes.normal.array; for (let i = 0; i < nn.length; i++) nn[i] = -nn[i];
    H.add(g2);
    H.set({ col: [0.11, 0.08, 0.045], edge: 0.6, z: 0.6, w: 0 });
    for (const ze of [z - l / 2, z + l / 2]) H.torus(1, 0.004 / (w / 2), M(0, y, ze, 0, [w / 2, h, w / 2]), { arc: Math.PI, rs: 6, ts: 40 });
    for (let k = 1; k < 6; k++) H.torus(1, 0.0024 / (w / 2), M(0, y, z - l / 2 + (k / 6) * l, 0, [w / 2 * 0.98, h * 0.98, w / 2]), { arc: Math.PI, rs: 4, ts: 32 });
  }
  // 竹篙：斜搁在船上，竹节一圈凸起，篙头铁箍
  {
    const pm = M(0.05, D + 0.012, -0.45, 0.04, 1, Math.PI / 2 - 0.03);
    H.set({ col: [0.25, 0.2, 0.1], cav: 0, edge: 0.2, z: 0.45, w: 0 });
    H.cyl(0.0042, 0.0034, 0.95, 16, pm);
    H.set({ col: [0.2, 0.16, 0.08], edge: 0.5 });
    for (let k = 1; k < 24; k++) H.torus(0.0042 - k * 0.00003, 0.0007, pm.clone().multiply(M(0, k * 0.04, 0, 0, 1, Math.PI / 2)), { rs: 4, ts: 16 });
    H.set({ col: [0.04, 0.035, 0.03], edge: 0.6, z: 0.5 });
    H.cyl(0.0045, 0.002, 0.03, 10, pm.clone().multiply(M(0, 0.95, 0)));
  }
  // 尾橹：橹柄 + 橹板（入水）
  H.set({ col: [0.11, 0.07, 0.04], cav: 0, edge: 0.4, z: 0.7, w: 0 });
  H.tube([V(0.03, D + 0.06, -0.3), V(0.02, D + 0.01, -0.46), V(0.01, -0.02, -0.62)], 0.0035, 10, null, { segs: 24 });
  H.box(0.003, 0.018, 0.09, M(0.01, -0.02, -0.6, 0, 1, 0.55));
  H.cyl(0.008, 0.008, 0.012, 12, M(0.02, D - 0.002, -0.46));
  // 斗笠：竹编圆锥，搁在前坐板旁
  H.set({ col: [0.2, 0.15, 0.08], cav: 0, edge: 0.2, z: 0.85, w: 0.5 });
  {
    const g = new THREE.ConeGeometry(0.05, 0.022, 48, 6, true);
    g.translate(0, 0.011, 0);
    H.add(g, M(0.035, yDeck + 0.004, 0.2, 0.3, 1, 0.12));
  }
  return P.build();
}
