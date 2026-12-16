// 中式木构库：桥（单孔/三孔石拱桥、平桥、曲桥）与甬路铺装。
import * as THREE from 'three';
import { Kit } from './kit.js';
import { balustrade, PI } from './parts.js';
import { box, extrudeXY, sweep, clamp, lerp } from './geom.js';
import { asRng } from './hall.js';
import { taoshouMesh } from './beasts.js';
import { woodRailing } from './joinery.js';

/**
 * 桥。局部：桥身沿 x，y=0 为两岸地坪（桥头），水面在 y = waterY（默认 -1.2），正面朝 +z。
 * @param {object} o
 *   type: 'arch1'|'arch3'|'flat'|'zigzag'
 *   span: 桥长（拱桥/平桥，默认 arch1 14、arch3 28、flat 16）；width: 桥面宽（默认 4.5）；rise: 拱顶桥面高出桥头（默认按跨度）
 *   points: 曲桥折线 [[x,z],...]（zigzag）；deckY: 曲桥/平桥桥面高（默认 -0.2）
 *   material: 'marble'|'bluestone'；balustrade: true；rail: 'stone'|'wood'（曲桥栏杆）
 *   木栏杆（rail 'wood'）：railPattern（wan|bujin|gui|ice|huizi|yaxi|deng|zhi）、railStyle（hua 花栏杆|xunzhang 寻杖）、railFrame、railLattice、railAccent（漆色键，含 'white'）
 *     第 3 轮：railHeight（0.9）、railPostSp（1.5）、railCell（棂格格眼，默认 0.16；0.1 = 更细密）、railBar（棂条宽，默认按格眼）
 *   waterY；detail；rng
 * @returns {THREE.Group} userData.footprint = { path, width }
 */
export function buildBridge(o = {}) {
  // 第 7 轮：近景精模（o.close: true）——撞券错缝分块、券脸放射缝、拱腹纵横缝、拱顶吸水兽。
  // 拱桥不自动挂 closeRebuild：九州的拱桥由 jiuzhou/closeup.js 另做券石、吸水兽与水渍贴皮（贴在原桥身外），
  // 调用方还会改原模型的 aux（做旧），自动重建的精模对不上；需要时显式传 close: true。
  return bridgeBody({ ...o, close: o.close === true });
}
function bridgeBody(o) {
  const close = o.close === true;
  const type = o.type || 'arch1';
  const det = o.detail ?? 1;
  void asRng(o.rng ?? o.seed, 'bridge');
  const kit = new Kit(o.name || 'bridge', { close });
  const mk = o.material === 'bluestone' ? 'bluestone' : 'marble';
  const st = kit.mb(mk);
  const wY = o.waterY ?? -1.2;
  const W = o.width ?? 4.5;
  let path;
  if (type === 'arch1' || type === 'arch3') {
    const L = o.span ?? (type === 'arch3' ? 28 : 14);
    const rise = o.rise ?? (type === 'arch3' ? clamp(L * 0.12, 2, 5) : clamp(L * 0.2, 1.8, 4.5));
    const deckY = (x) => { const t = clamp(Math.abs(x) / (L / 2), 0, 1); return rise * (1 - t * t * (1.6 - 0.6 * t)); };
    const yb = wY - 1.2;
    const ys = wY + 0.25;
    const arches = [];
    if (type === 'arch1') arches.push([0, Math.min(L * 0.3, rise - 0.75 - wY - 0.25)]);
    else {
      const rc = Math.min(L * 0.13, rise - 0.75 - wY - 0.25);
      const xs = L * 0.29;
      const rs = Math.min(rc * 0.68, deckY(xs) - 0.7 - ys + 0.0);
      arches.push([-xs, rs], [0, rc], [xs, rs]);
    }
    const outline = [[-L / 2, yb]];
    for (const [xc, r] of arches) {
      outline.push([xc - r, yb], [xc - r, ys]);
      const n = Math.max(10, Math.round(28 * det));
      for (let k = 1; k < n; k++) { const a = PI - (k / n) * PI; outline.push([xc + Math.cos(a) * r, ys + Math.sin(a) * r]); }
      outline.push([xc + r, ys], [xc + r, yb]);
    }
    outline.push([L / 2, yb]);
    const nd = Math.max(12, Math.round(40 * det));
    for (let k = 0; k <= nd; k++) { const x = L / 2 - (k / nd) * L; outline.push([x, deckY(x)]); }
    extrudeXY(st, outline, [], -W / 2, W / 2, { aux: [0.1, 0.4, 0.5, 3.0 + 0.045] });
    // 券脸石（拱圈外露一圈）+ 吸水兽（拱顶）
    for (const [xc, r] of arches) for (const s of [-1, 1]) {
      const pts = [];
      for (let k = 0; k <= 24; k++) { const a = PI - (k / 24) * PI; pts.push([xc + Math.cos(a) * (r + 0.22), ys + Math.sin(a) * (r + 0.22), s * (W / 2 + 0.03)]); }
      sweep(st, pts, [[-0.22, -0.04], [0.22, -0.04], [0.22, 0.04], [-0.22, 0.04]], { up: [0, 0, s], caps: true, aux: [0.15, 0.7, 0.4, 0] });
      box(st, [xc - 0.25, ys + r - 0.05, s * W / 2 - 0.1], [xc + 0.25, ys + r + 0.5, s * W / 2 + 0.15], { aux: [0.2, 0.6, 0.3, 0] });
    }
    if (close) bridgeJoints(kit, { outline, arches, W, L, ys, yb, deckY, st });
    // 桥面铺装（条石，略高出）+ 仰天石（桥面两侧压边）
    for (const s of [-1, 1]) {
      const pts = []; for (let k = 0; k <= nd; k++) { const x = -L / 2 + (k / nd) * L; pts.push([x, deckY(x), s * (W / 2 - 0.15)]); }
      sweep(st, pts, [[-0.18, -0.05], [0.18, -0.05], [0.18, 0.1], [-0.18, 0.1]], { up: [0, 1, 0], caps: true, aux: [0.05, 0.9, 0.2, 0] });
    }
    // 雁翅（桥头两侧斜出的护墙）
    for (const sx of [-1, 1]) for (const s of [-1, 1]) {
      const A = [sx * L / 2, 0, s * W / 2], B = [sx * (L / 2 + 2.2), 0, s * (W / 2 + 1.4)];
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(-(B[2] - A[2]), B[0] - A[0])).setPosition(...A);
      const Lw = Math.hypot(B[0] - A[0], B[2] - A[2]);
      st.push(); st.apply(m);
      box(st, [0, yb, -0.3], [Lw, 0.05, 0.3], { aux: [0.1, 0.5, 0.4, 3.04] });
      st.pop();
    }
    if (o.balustrade !== false) {
      const ps = 1.6;
      const n = Math.max(2, Math.round(L / ps));
      for (const s of [-1, 1]) {
        const pts = []; for (let k = 0; k <= n; k++) { const x = -L / 2 + 0.4 + (k / n) * (L - 0.8); pts.push([x, deckY(x) + 0.05, s * (W / 2 - 0.15)]); }
        // 桥头延伸到雁翅端（抱鼓石）
        pts.unshift([-L / 2 - 1.6, 0.02, s * (W / 2 + 0.85)]); pts.push([L / 2 + 1.6, 0.02, s * (W / 2 + 0.85)]);
        // 按段生成（balustrade 内部逐段处理坡度）；首末两段作为抱鼓石端
        balustrade(kit, pts.slice(0, 2).reverse(), { matKey: mk, detail: det, drum: true, postSp: 1.6 });
        balustrade(kit, pts.slice(1, pts.length - 1), { matKey: mk, detail: det, postSp: 1.6 });
        balustrade(kit, pts.slice(pts.length - 2), { matKey: mk, detail: det, drum: true, postSp: 1.6 });
      }
    }
    path = [[-L / 2 - 2, 0], [L / 2 + 2, 0]];
    const g = kit.finalize();
    g.userData.footprint = { path, width: W + 1 };
    g.userData.deckY = deckY;
    g.userData.kind = 'bridge';
    return g;
  }
  // ---------------- 平桥 / 曲桥
  const pts = type === 'zigzag' ? (o.points || [[-12, 0], [-6, 3], [0, -2], [6, 3], [12, 0]]) : [[-(o.span ?? 16) / 2, 0], [(o.span ?? 16) / 2, 0]];
  const dY = o.deckY ?? -0.2;
  const w = o.width ?? (type === 'zigzag' ? 2.2 : 3.5);
  const rail = o.rail || (type === 'zigzag' ? 'stone' : 'stone');
  for (let i = 0; i < pts.length - 1; i++) {
    const A = pts[i], B = pts[i + 1];
    const dx = B[0] - A[0], dz = B[1] - A[1];
    const L = Math.hypot(dx, dz);
    const ang = Math.atan2(-dz, dx);
    const m = new THREE.Matrix4().makeRotationY(ang).setPosition(A[0], 0, A[1]);
    st.push(); st.apply(m);
    const e0 = i === 0 ? 0 : w / 2, e1 = w / 2;
    // 桥面石板（分块）
    const nS = Math.max(1, Math.round(L / 2.0));
    for (let k = 0; k < nS; k++) box(st, [-e0 + (k / nS) * (L + e0 + (i === pts.length - 2 ? 0 : e1)), dY - 0.35, -w / 2], [-e0 + ((k + 1) / nS) * (L + e0 + (i === pts.length - 2 ? 0 : e1)) - 0.01, dY, w / 2], { aux: [0.05, 0.8, 0.3, 0] });
    // 桥墩
    const nP = Math.max(1, Math.round(L / 3.2));
    for (let k = 0; k <= nP; k++) {
      if (k === 0 && i > 0) continue;
      const x = (k / nP) * L;
      box(st, [x - 0.35, wY - 1.2, -w / 2 + 0.15], [x + 0.35, dY - 0.35, w / 2 - 0.15], { aux: [0.2, 0.5, 0.6, 3.04] });
    }
    st.pop();
    // 栏杆
    for (const s of [-1, 1]) {
      const a = new THREE.Vector3(-e0 + 0.1, dY, s * (w / 2 - 0.12)).applyMatrix4(m), b = new THREE.Vector3(L + (i === pts.length - 2 ? -0.1 : e1 - 0.1), dY, s * (w / 2 - 0.12)).applyMatrix4(m);
      if (rail === 'wood') woodRailing(kit, [[a.x, a.y, a.z], [b.x, b.y, b.z]], { height: o.railHeight ?? 0.9, pattern: o.railPattern || 'wan', style: o.railStyle || 'hua', frame: o.railFrame || 'red', lattice: o.railLattice || 'green', accent: o.railAccent || 'gold', postSp: o.railPostSp ?? 1.5, cell: o.railCell, bar: o.railBar, detail: det, lod: o.lod });
      else balustrade(kit, [[a.x, a.y, a.z], [b.x, b.y, b.z]], { matKey: mk, detail: det, height: 0.75, postSp: 1.8 });
    }
  }
  const g = kit.finalize();
  g.userData.footprint = { path: pts, width: w + 0.6 };
  g.userData.kind = 'bridge';
  return g;
}

/**
 * 甬路铺装：沿折线的带状铺地（随地形），两侧牙子石。
 * @param {Array<[x,z]>} points
 * @param {object} o width（默认 2.4）；style: 'brick'（条砖）|'paving'（方砖）|'pebble'（卵石花街，砖边）|'slab'（条石）
 *   y: 常数高度，或 heightAt: (x,z) => y（世界坐标函数，返回地面高）；lift: 高出地面（默认 0.03）；curb（默认 true）；step: 采样间距（默认 1）
 * @returns {THREE.Group}
 */
export function buildPavingPath(points, o = {}) {
  const kit = new Kit(o.name || 'path', {});
  const w = o.width ?? 2.4;
  const style = o.style || 'brick';
  const lift = o.lift ?? 0.03;
  const hAt = o.heightAt || (() => o.y ?? 0);
  const step = o.step ?? 1.0;
  // 重采样
  const S = [];
  for (let i = 0; i < points.length - 1; i++) {
    const A = points[i], B = points[i + 1];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const n = Math.max(1, Math.ceil(L / step));
    for (let k = 0; k < n; k++) S.push([lerp(A[0], B[0], k / n), lerp(A[1], B[1], k / n)]);
  }
  S.push(points[points.length - 1]);
  const N = [];
  for (let i = 0; i < S.length; i++) {
    const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    N.push([-tz, tx]);
  }
  const keyMid = style === 'brick' ? 'path' : style === 'paving' ? 'paving' : style === 'pebble' ? 'pebble' : 'bluestone';
  const strip = (key, o0, o1, dy) => {
    const mb = kit.mb(key);
    const base = mb.count;
    let acc = 0;
    for (let i = 0; i < S.length; i++) {
      if (i > 0) acc += Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]);
      for (const off of [o0, o1]) {
        const x = S[i][0] + N[i][0] * off, z = S[i][1] + N[i][1] * off;
        mb.v(x, hAt(x, z) + lift + dy, z, 0, 1, 0, off, acc, [o.wear?.(x,z,off) ?? 0, 0, 0, key === 'bluestone' ? 5.12 : 1]);
      }
    }
    for (let i = 0; i < S.length - 1; i++) { const a = base + i * 2; mb.q(a, a + 1, a + 3, a + 2); }
  };
  if (style === 'pebble') { strip('pebble', -w / 2 + 0.3, w / 2 - 0.3, 0); strip('path', -w / 2, -w / 2 + 0.3, 0.005); strip('path', w / 2 - 0.3, w / 2, 0.005); }
  else strip(keyMid, -w / 2, w / 2, 0);
  if (o.curb !== false) {
    for (const s of [-1, 1]) {
      const pts = S.map((p, i) => { const x = p[0] + N[i][0] * s * (w / 2 + 0.06), z = p[1] + N[i][1] * s * (w / 2 + 0.06); return [x, hAt(x, z) + lift - 0.05, z]; });
      sweep(kit.mb('bluestone'), pts, [[-0.07, -0.1], [0.07, -0.1], [0.07, 0.09], [-0.07, 0.09]], { up: [0, 1, 0], caps: true, aux: [0.1, 0.7, 0.1, 0] });
    }
  }
  const g = kit.finalize();
  g.userData.footprint = { path: points, width: w + 0.3 };
  g.userData.kind = 'path';
  return g;
}

// ------------------------------------------------------------------ 第 7 轮近景精模：石作分缝与吸水兽
function inPoly(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/**
 * 拱桥近景：撞券（拱肩）墙面按 0.42 m 一层错缝分块、券脸石按约 0.45 m 弧长放射分缝、券洞内（拱腹）
 * 顺券纵缝与错缝横缝；缝是贴在石面外 4 mm 的暗色窄条（'dark'，宽 1.6 cm）。拱顶券脸石上加吸水兽（套兽龙头，朝外）。
 */
function bridgeJoints(kit, b) {
  const { outline, arches, W, L, ys, yb, deckY, st } = b;
  const J = kit.mb('dark');
  const jw = 0.008, off = 0.004, AUX = [0.6, 0, 0, 0];
  const inRing = (x, y) => arches.some(([xc, r]) => { const d = Math.hypot(x - xc, y - ys); return y > ys - 0.01 && d < r + 0.46; });
  const solid = (x, y) => inPoly(outline, x, y) && !inRing(x, y) && y < deckY(x) - 0.08;
  for (const sz of [-1, 1]) {
    const z = sz * (W / 2 + off);
    const hq = (x0, y0, x1, y1) => { // 面上的窄条（x0,y0 → x1,y1）
      const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * jw, ny = (dx / l) * jw;
      const a = [x0 - nx, y0 - ny, z], bb = [x1 - nx, y1 - ny, z], c = [x1 + nx, y1 + ny, z], d = [x0 + nx, y0 + ny, z];
      if (sz > 0) J.quad(a, bb, c, d, null, AUX); else J.quad(bb, a, d, c, null, AUX);
    };
    // 拱肩：水平层缝 + 错缝竖缝
    const course = 0.42, step = 0.05;
    let row = 0;
    for (let y = yb + 0.3; y < deckY(0); y += course, row++) {
      let x0 = null;
      for (let x = -L / 2; x <= L / 2 + 1e-6; x += step) {
        const ok = solid(x, y);
        if (ok && x0 === null) x0 = x;
        if ((!ok || x > L / 2 - step) && x0 !== null) { if (x - x0 > 0.2) hq(x0, y, x - step, y); x0 = null; }
      }
      const bl = 0.85, sh = (row % 2) * bl / 2;
      for (let x = -L / 2 + sh; x < L / 2; x += bl) {
        if (solid(x, y + 0.03) && solid(x, y + course - 0.03)) hq(x, y + 0.008, x, y + course - 0.008);
      }
    }
    // 券脸石：放射缝
    const zr = sz * (W / 2 + 0.03 + 0.04 + off);
    for (const [xc, r] of arches) {
      const n = Math.max(7, Math.round((PI * (r + 0.22)) / 0.45));
      for (let k = 1; k < n; k++) {
        const a = PI - (k / n) * PI, ca = Math.cos(a), sa = Math.sin(a);
        const p0 = [xc + ca * (r - 0.0), ys + sa * r], p1 = [xc + ca * (r + 0.44), ys + sa * (r + 0.44)];
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy), nx = (-dy / l) * jw, ny = (dx / l) * jw;
        const A = [p0[0] - nx, p0[1] - ny, zr], B = [p1[0] - nx, p1[1] - ny, zr], C = [p1[0] + nx, p1[1] + ny, zr], D = [p0[0] + nx, p0[1] + ny, zr];
        if (sz > 0) J.quad(A, B, C, D, null, AUX); else J.quad(B, A, D, C, null, AUX);
      }
    }
  }
  // 拱腹：顺券纵缝（沿桥宽 z）+ 每 0.6 m 一道错缝横缝（沿券弧）
  for (const [xc, r] of arches) {
    const n = Math.max(7, Math.round((PI * r) / 0.42));
    const rr = r - off;
    const P = (a, z) => [xc + Math.cos(a) * rr, ys + Math.sin(a) * rr, z];
    for (let k = 1; k < n; k++) {
      const a = PI - (k / n) * PI, ca = Math.cos(a), sa = Math.sin(a);
      const t = [-sa * jw, ca * jw, 0];   // 沿弧的切向半宽
      const p0 = P(a, -W / 2), p1 = P(a, W / 2);
      J.quad([p0[0] - t[0], p0[1] - t[1], p0[2]], [p1[0] - t[0], p1[1] - t[1], p1[2]], [p1[0] + t[0], p1[1] + t[1], p1[2]], [p0[0] + t[0], p0[1] + t[1], p0[2]], null, AUX);
    }
    const nz = Math.max(2, Math.round(W / 0.6));
    for (let j = 1; j < nz; j++) {
      const z = -W / 2 + (j / nz) * W;
      for (let k = 0; k < n; k++) {
        if ((k + j) % 2) continue;
        const a0 = PI - (k / n) * PI, a1 = PI - ((k + 1) / n) * PI;
        const m = 6;
        for (let q = 0; q < m; q++) {
          const aa = a0 + (a1 - a0) * (q / m), ab = a0 + (a1 - a0) * ((q + 1) / m);
          const A = P(aa, z - jw), B = P(ab, z - jw), C = P(ab, z + jw), D = P(aa, z + jw);
          J.quad(A, B, C, D, null, AUX);
        }
      }
    }
    // 吸水兽：拱顶券脸石外的龙头（套兽几何，朝外）
    for (const sz of [-1, 1]) {
      st.push(); st.translate(xc, ys + r + 0.18, sz * (W / 2 + 0.12)); if (sz < 0) st.rotateY(PI); st.scale(0.7);
      st.merge(taoshouMesh(1));
      st.pop();
    }
  }
}
