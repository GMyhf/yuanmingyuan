// 地块网格：规则 n×n 格高度网格 + 四周裙边（向下垂的条带，遮住相邻不同格距地块之间的 T 形裂缝）。
// 纯 JS（不依赖 three），返回类型化数组；法线由带一圈外延的高度网格中心差分得到，跨地块连续。
import { heightAt } from '../world/heightfield.js';

/**
 * @param {{x0,z0,size,cell,n}} leaf
 * @returns {{ox, oz, position: Float32Array, normal: Float32Array, index: Uint32Array, hmin, hmax}}
 *   position 相对于 (ox, 0, oz)（地块中心），保证远处顶点的浮点精度
 */
export function buildChunk(leaf, nbK = [1, 1, 1, 1]) {
  const { x0, z0, cell, n } = leaf;
  const N = n + 1, E = N + 2; // 带一圈外延
  const H = new Float32Array(E * E);
  for (let j = 0; j < E; j++) {
    const z = z0 + (j - 1) * cell;
    for (let i = 0; i < E; i++) H[j * E + i] = heightAt(x0 + (i - 1) * cell, z);
  }
  // 缝合：邻块粗 k 倍时，边上非公共顶点取相邻公共顶点的线性插值（与粗块的边完全重合）
  const Hp = Float32Array.from(H);
  const stitch = (k, at) => {
    if (k <= 1) return;
    for (let t = 0; t < N; t++) {
      const r = t % k;
      if (!r) continue;
      const a = t - r, b = Math.min(N - 1, a + k);
      Hp[at(t)] = H[at(a)] + (H[at(b)] - H[at(a)]) * (r / k);
    }
  };
  stitch(nbK[0], (t) => 1 * E + (t + 1));            // 北边 j = 0
  stitch(nbK[1], (t) => (N) * E + (t + 1));          // 南边 j = n
  stitch(nbK[2], (t) => (t + 1) * E + 1);            // 西边 i = 0
  stitch(nbK[3], (t) => (t + 1) * E + N);            // 东边 i = n
  const ox = x0 + (n * cell) / 2, oz = z0 + (n * cell) / 2;
  const nv = N * N + 4 * N;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
  let hmin = Infinity, hmax = -Infinity;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const e = (j + 1) * E + (i + 1);
    const h = Hp[e];
    const v = (j * N + i) * 3;
    pos[v] = x0 + i * cell - ox; pos[v + 1] = h; pos[v + 2] = z0 + j * cell - oz;
    const gx = H[e + 1] - H[e - 1], gz = H[e + E] - H[e - E];
    const nx = -gx, ny = 2 * cell, nz = -gz, l = Math.hypot(nx, ny, nz);
    nor[v] = nx / l; nor[v + 1] = ny / l; nor[v + 2] = nz / l;
    if (h < hmin) hmin = h; if (h > hmax) hmax = h;
  }
  // 裙边：沿四条边复制顶点并下压
  const drop = Math.max(0.6, cell * 0.6);
  const edges = [
    (k) => k,                      // 北边 j = 0
    (k) => (N - 1) * N + k,        // 南边 j = n
    (k) => k * N,                  // 西边 i = 0
    (k) => k * N + (N - 1),        // 东边 i = n
  ];
  let s = N * N;
  const skirtStart = [];
  for (const ed of edges) {
    skirtStart.push(s);
    for (let k = 0; k < N; k++, s++) {
      const src = ed(k) * 3, dst = s * 3;
      pos[dst] = pos[src]; pos[dst + 1] = pos[src + 1] - drop; pos[dst + 2] = pos[src + 2];
      nor[dst] = nor[src]; nor[dst + 1] = nor[src + 1]; nor[dst + 2] = nor[src + 2];
    }
  }
  const idx = new Uint32Array(n * n * 6 + 4 * n * 12);
  let o = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
    // 对角线方向交替，减少条纹感
    if ((i + j) & 1) { idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d; }
    else { idx[o++] = a; idx[o++] = c; idx[o++] = d; idx[o++] = a; idx[o++] = d; idx[o++] = b; }
  }
  // 裙边三角形
  for (let e = 0; e < 4; e++) {
    const ss = skirtStart[e];
    for (let k = 0; k < n; k++) {
      const t0 = edges[e](k), t1 = edges[e](k + 1), b0 = ss + k, b1 = ss + k + 1;
      // 北边/东边与南边/西边的外法线方向相反，绕序相反
      // 两面都画（terrain r2，water 请求）：浅水处从湖面看进分块缝隙时，不会透过单面裙边看到湖底以下
      idx[o++] = t0; idx[o++] = t1; idx[o++] = b0; idx[o++] = t1; idx[o++] = b1; idx[o++] = b0;
      idx[o++] = t0; idx[o++] = b0; idx[o++] = t1; idx[o++] = t1; idx[o++] = b0; idx[o++] = b1;
    }
  }
  return { ox, oz, position: pos, normal: nor, index: idx, hmin, hmax };
}
