// 等值线提取（marching squares）+ 折线串接 + Douglas–Peucker 简化。纯 JS。
// 用于：岸线（waterSDF = 0）、湖滨土路（waterSDF = 偏移量）。

/**
 * @param {(i:number,j:number)=>number} f 网格值（< 0 视为内部）
 * @param {number} nx @param {number} nz 网格点数
 * @param {number} x0 @param {number} z0 @param {number} cell
 * @returns {{pts:number[][], closed:boolean}[]}
 */
export function marchingSquares(f, nx, nz, x0, z0, cell) {
  // 每条边上的交点用 key 标识：水平边 (i,j)-(i+1,j) → 2*(j*nx+i)，竖直边 (i,j)-(i,j+1) → 2*(j*nx+i)+1
  const segA = [], segB = [];
  const P = new Map();
  const pt = (key, i, j, horiz) => {
    if (P.has(key)) return key;
    const a = f(i, j), b = horiz ? f(i + 1, j) : f(i, j + 1);
    const t = a / (a - b);
    P.set(key, horiz ? [x0 + (i + t) * cell, z0 + j * cell] : [x0 + i * cell, z0 + (j + t) * cell]);
    return key;
  };
  let prev = new Float32Array(nx), cur = new Float32Array(nx);
  for (let i = 0; i < nx; i++) prev[i] = f(i, 0);
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx; i++) cur[i] = f(i, j + 1);
    for (let i = 0; i < nx - 1; i++) {
      const a = prev[i], b = prev[i + 1], c = cur[i + 1], d = cur[i];
      const code = (a < 0 ? 1 : 0) | (b < 0 ? 2 : 0) | (c < 0 ? 4 : 0) | (d < 0 ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const eT = () => pt(2 * (j * nx + i), i, j, true);
      const eB = () => pt(2 * ((j + 1) * nx + i), i, j + 1, true);
      const eL = () => pt(2 * (j * nx + i) + 1, i, j, false);
      const eR = () => pt(2 * (j * nx + i + 1) + 1, i + 1, j, false);
      const add = (p, q) => { segA.push(p); segB.push(q); };
      switch (code) {
        case 1: case 14: add(eL(), eT()); break;
        case 2: case 13: add(eT(), eR()); break;
        case 3: case 12: add(eL(), eR()); break;
        case 4: case 11: add(eR(), eB()); break;
        case 6: case 9: add(eT(), eB()); break;
        case 7: case 8: add(eL(), eB()); break;
        case 5: add(eL(), eT()); add(eR(), eB()); break;
        case 10: add(eT(), eR()); add(eL(), eB()); break;
      }
    }
    const t = prev; prev = cur; cur = t;
  }
  // 串接：每个交点最多连两条线段
  const adj = new Map();
  const link = (p, s) => { const l = adj.get(p); if (l) l.push(s); else adj.set(p, [s]); };
  for (let s = 0; s < segA.length; s++) { link(segA[s], s); link(segB[s], s); }
  const used = new Uint8Array(segA.length);
  const lines = [];
  const walk = (start, s0) => {
    const keys = [start];
    let p = start, s = s0;
    while (s !== undefined && !used[s]) {
      used[s] = 1;
      const q = segA[s] === p ? segB[s] : segA[s];
      keys.push(q);
      p = q;
      s = (adj.get(p) || []).find((t) => !used[t]);
    }
    return keys;
  };
  // 先从端点（度为 1）开始，得到开放折线；其余为闭合环
  for (const [p, l] of adj) {
    if (l.length !== 1 || used[l[0]]) continue;
    const keys = walk(p, l[0]);
    lines.push({ pts: keys.map((k) => P.get(k)), closed: false });
  }
  for (let s = 0; s < segA.length; s++) {
    if (used[s]) continue;
    const keys = walk(segA[s], s);
    lines.push({ pts: keys.map((k) => P.get(k)), closed: keys[0] === keys[keys.length - 1] });
  }
  return lines;
}

/** Douglas–Peucker 折线简化 */
export function simplify(pts, tol) {
  if (pts.length < 3) return pts.slice();
  // 闭合环：首尾重合时从中点劈开分别简化
  const f = pts[0], l = pts[pts.length - 1];
  if (pts.length > 4 && Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6) {
    const m = pts.length >> 1;
    const a = simplify(pts.slice(0, m + 1), tol), b = simplify(pts.slice(m), tol);
    return a.concat(b.slice(1));
  }
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, az] = pts[a], [bx, bz] = pts[b];
    const ex = bx - ax, ez = bz - az, el = Math.hypot(ex, ez) || 1e-9;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * ez - (pts[i][1] - az) * ex) / el;
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** 折线长度 */
export function polyLength(pts) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
}
