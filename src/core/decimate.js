// 顶点聚类减面（perf r3）：给远处的实例（屏幕上不到十几个像素的石块、雕塑）用的粗模。
// 均匀网格把顶点按格合并（属性取平均，法线重新归一化），丢掉退化三角形。结果按几何体缓存。
// 只在投影尺寸很小时使用（core/instcull.js），此时轮廓与明暗都看不出差别。
import * as THREE from 'three';

const CACHE = new WeakMap();

function cluster(geo, res) {
  const pos = geo.attributes.position;
  const n = pos.count;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const size = new THREE.Vector3().subVectors(bb.max, bb.min);
  const cell = Math.max(size.x, size.y, size.z) / res || 1;
  const nx = Math.max(1, Math.ceil(size.x / cell) + 1), ny = Math.max(1, Math.ceil(size.y / cell) + 1);
  const map = new Map();
  const rep = new Int32Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const ix = Math.floor((pos.getX(i) - bb.min.x) / cell), iy = Math.floor((pos.getY(i) - bb.min.y) / cell), iz = Math.floor((pos.getZ(i) - bb.min.z) / cell);
    const key = ix + nx * (iy + ny * iz);
    let r = map.get(key);
    if (r === undefined) { r = m++; map.set(key, r); }
    rep[i] = r;
  }
  const idx = geo.index;
  const tri = idx ? idx.count : n;
  const out = [];
  for (let t = 0; t + 2 < tri; t += 3) {
    const a = rep[idx ? idx.getX(t) : t], b = rep[idx ? idx.getX(t + 1) : t + 1], c = rep[idx ? idx.getX(t + 2) : t + 2];
    if (a === b || b === c || a === c) continue;
    out.push(a, b, c);
  }
  return { rep, m, out };
}

/**
 * @param {THREE.BufferGeometry} geo
 * @param {number} ratio 目标三角形比例（约）
 * @returns {THREE.BufferGeometry} 粗模（与原几何体共享不了缓冲；只含非实例属性）
 */
export function decimate(geo, ratio = 0.15) {
  const c = CACHE.get(geo);
  if (c && c.ratio === ratio) return c.geo;
  const triIn = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
  const target = Math.max(60, triIn * ratio);
  // 表面上的格子数 ≈ 2.5·res²；三角形 ≈ 2 × 顶点
  let res = Math.max(4, Math.round(Math.sqrt(target / 5)));
  let r = cluster(geo, res);
  for (let k = 0; k < 4 && r.out.length / 3 > target * 1.4 && res > 4; k++) { res = Math.max(4, Math.round(res * 0.75)); r = cluster(geo, res); }
  const g = build(geo, r, triIn);
  CACHE.set(geo, { ratio, geo: g });
  return g;
}

function build(geo, r, triIn) {
  const { rep, m, out } = r;
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) {
    if (a.isInstancedBufferAttribute) continue;
    const sz = a.itemSize;
    const acc = new Float32Array(m * sz), cnt = new Float32Array(m);
    for (let i = 0; i < a.count; i++) {
      const R = rep[i];
      cnt[R]++;
      for (let j = 0; j < sz; j++) acc[R * sz + j] += a.getComponent(i, j);
    }
    for (let R = 0; R < m; R++) for (let j = 0; j < sz; j++) acc[R * sz + j] /= Math.max(1, cnt[R]);
    if (name === 'normal' && sz === 3) {
      for (let R = 0; R < m; R++) {
        const x = acc[R * 3], y = acc[R * 3 + 1], z = acc[R * 3 + 2], l = Math.hypot(x, y, z) || 1;
        acc[R * 3] = x / l; acc[R * 3 + 1] = y / l; acc[R * 3 + 2] = z / l;
      }
    }
    g.setAttribute(name, new THREE.BufferAttribute(acc, sz, false));
  }
  g.setIndex(new THREE.BufferAttribute(m > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.userData.decimatedFrom = triIn;
  return g;
}

/**
 * 按绝对格距（几何局部单位）减面（perf r4，阴影代理用）：格距按 √2 倍频程量化后缓存。
 * 省不到 35% 时返回原几何（不值得多一份缓冲）。
 */
const CELL_CACHE = new WeakMap();
export function decimateCell(geo, cell) {
  const q = Math.pow(2, Math.round(Math.log2(Math.max(1e-4, cell)) * 2) / 2);
  let m = CELL_CACHE.get(geo);
  if (!m) { m = new Map(); CELL_CACHE.set(geo, m); }
  if (m.has(q)) return m.get(q);
  if (!geo.boundingBox) geo.computeBoundingBox();
  const size = new THREE.Vector3().subVectors(geo.boundingBox.max, geo.boundingBox.min);
  const res = Math.max(3, Math.ceil(Math.max(size.x, size.y, size.z) / q));
  const triIn = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
  let out = geo;
  if (res < 4096) {
    const r = cluster(geo, res);
    if (r.out.length / 3 < triIn * 0.65) out = build(geo, r, triIn);
  }
  m.set(q, out);
  return out;
}
