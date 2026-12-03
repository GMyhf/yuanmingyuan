// 铜鹿（宫殿陈设，与铜鹤成对）：静立昂首的雄鹿，SDF 雕刻。名义坐标：米，蹄底 y = 0，面朝 +Z，
// 肩高 ≈ 0.95，角尖高 ≈ 1.75。
import * as THREE from 'three';
import { meshSDF } from '../sculpt/mesher.js';
import { sd, Group, mT, mv, rotX, rotZ, vnoise3 } from '../sculpt/sdf.js';
import { loadOrBuild } from '../core/cache.js';

export const DEER_VERSION = 1;

const P = (f, c, r, k, extra) => ({ f, c, r, k, ...(extra || {}) });
const E = (c, r, k = 0.03) => P((x, y, z) => sd.ellipsoid(x - c[0], y - c[1], z - c[2], r[0], r[1], r[2]), c, Math.max(...r), k);
const ER = (c, m, r, k = 0.03) => { const mt = mT(m); return P((x, y, z) => { const q = mv(mt, x - c[0], y - c[1], z - c[2]); return sd.ellipsoid(q[0], q[1], q[2], r[0], r[1], r[2]); }, c, Math.max(...r), k); };
const Cn = (a, b, ra, rb, k = 0.02) => P((x, y, z) => sd.roundCone(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], ra, rb),
  [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + Math.max(ra, rb), k);

export function deerSdf() {
  const g = new Group([], 0.04);
  g.add(ER([0, 0.86, 0.0], rotX(0.05), [0.15, 0.17, 0.4], 0.08));        // 躯干
  g.add(E([0, 0.9, 0.24], [0.15, 0.19, 0.18], 0.07));                     // 胸肩
  g.add(E([0, 0.88, -0.28], [0.15, 0.17, 0.17], 0.07));                   // 臀
  // 腿：前腿直立，后腿略弯
  for (const s of [-1, 1]) {
    const fx = s * 0.08;
    g.add(Cn([fx, 0.82, 0.27], [fx, 0.5, 0.29], 0.06, 0.035, 0.04));
    g.add(Cn([fx, 0.5, 0.29], [fx, 0.06, 0.3], 0.03, 0.022, 0.015));
    g.add(E([fx, 0.03, 0.315], [0.025, 0.03, 0.04], 0.01));               // 蹄
    g.add(Cn([fx, 0.85, -0.3], [fx, 0.52, -0.37], 0.08, 0.04, 0.05));     // 后大腿
    g.add(Cn([fx, 0.52, -0.37], [fx, 0.34, -0.33], 0.04, 0.03, 0.02));    // 跗关节
    g.add(Cn([fx, 0.34, -0.33], [fx, 0.06, -0.31], 0.028, 0.022, 0.015));
    g.add(E([fx, 0.03, -0.295], [0.025, 0.03, 0.04], 0.01));
  }
  // 颈：前上斜
  g.add(Cn([0, 0.98, 0.28], [0, 1.32, 0.42], 0.11, 0.07, 0.06));
  // 头
  g.add(ER([0, 1.38, 0.5], rotX(0.45), [0.065, 0.075, 0.14], 0.04));
  g.add(ER([0, 1.33, 0.6], rotX(0.45), [0.04, 0.045, 0.07], 0.03));       // 吻
  for (const s of [-1, 1]) {
    g.add(ER([s * 0.09, 1.46, 0.45], rotZ(-0.9 * s), [0.02, 0.07, 0.035], 0.02)); // 耳
    // 鹿角：主枝后上弯，两个分叉
    const a0 = [s * 0.035, 1.47, 0.47], a1 = [s * 0.1, 1.62, 0.42], a2 = [s * 0.15, 1.74, 0.34], a3 = [s * 0.13, 1.82, 0.22];
    g.add(Cn(a0, a1, 0.018, 0.015, 0.01));
    g.add(Cn(a1, a2, 0.015, 0.012, 0.008));
    g.add(Cn(a2, a3, 0.012, 0.006, 0.006));
    g.add(Cn(a1, [s * 0.08, 1.7, 0.52], 0.011, 0.005, 0.006));
    g.add(Cn(a2, [s * 0.2, 1.84, 0.4], 0.01, 0.005, 0.006));
  }
  g.add(Cn([0, 0.92, -0.42], [0, 0.86, -0.48], 0.035, 0.02, 0.02));      // 短尾
  // 梅花斑：表面浅凹点
  const sdf = (x, y, z) => {
    let d = g.eval(x, y, z);
    if (d < 0.02 && y > 0.7 && y < 1.02 && Math.abs(z) < 0.42) {
      const n = vnoise3(x * 28, y * 28, z * 28);
      d += 0.003 * Math.max(0, n - 0.35) * 4;
    }
    return d;
  };
  return { sdf, bounds: { min: [-0.26, -0.02, -0.56], max: [0.26, 1.9, 0.72] } };
}

export function buildDeerGeometry(lod = 0) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const D = deerSdf();
  const cell = [0.01, 0.022, 0.05][lod];
  const geo = meshSDF(D.sdf, { min: D.bounds.min, max: D.bounds.max, cell, smooth: 1, smoothFactor: 0.45, project: 1, bandScale: 1.6 });
  const Pp = geo.attributes.position.array, N = geo.attributes.normal.array, n = Pp.length / 3;
  const aux = new Uint8Array(n * 4), col = new Uint8Array(n * 4);
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  for (let i = 0; i < n; i++) {
    const x = Pp[i * 3], y = Pp[i * 3 + 1], z = Pp[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
    let occ = 0;
    for (const h of [0.01, 0.025, 0.05]) occ += cl((h - D.sdf(x + nx * h, y + ny * h, z + nz * h)) / h) / 3;
    const cav = cl(1 - D.sdf(x + nx * 0.006, y + ny * 0.006, z + nz * 0.006) / 0.006);
    aux[i * 4] = Math.round(cl(cav * 0.6 + occ * 0.8) * 255);
    aux[i * 4 + 1] = Math.round(cl(1 - (-D.sdf(x - nx * 0.006, y - ny * 0.006, z - nz * 0.006)) / 0.006) * 255);
    col[i * 4] = col[i * 4 + 1] = col[i * 4 + 2] = 255; col[i * 4 + 3] = Math.round((1 - occ * 0.8) * 255);
  }
  geo.setAttribute('aux', new THREE.BufferAttribute(aux, 4, true));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  console.log(`[props] deer lod${lod}: ${geo.index.count / 3} tris, ${typeof performance !== 'undefined' ? Math.round(performance.now() - t0) : 0} ms`);
  return geo;
}

export async function deerGeometry(lod = 0) {
  return loadOrBuild(`props-deer-l${lod}-v${DEER_VERSION}`, () => buildDeerGeometry(lod));
}
