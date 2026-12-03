// 中式木构库：桥（单孔/三孔石拱桥、平桥、曲桥）与甬路铺装。
import * as THREE from 'three';
import { Kit } from './kit.js';
import { balustrade, PI } from './parts.js';
import { box, extrudeXY, sweep, clamp, lerp } from './geom.js';
import { asRng } from './hall.js';

/**
 * 桥。局部：桥身沿 x，y=0 为两岸地坪（桥头），水面在 y = waterY（默认 -1.2），正面朝 +z。
 * @param {object} o
 *   type: 'arch1'|'arch3'|'flat'|'zigzag'
 *   span: 桥长（拱桥/平桥，默认 arch1 14、arch3 28、flat 16）；width: 桥面宽（默认 4.5）；rise: 拱顶桥面高出桥头（默认按跨度）
 *   points: 曲桥折线 [[x,z],...]（zigzag）；deckY: 曲桥/平桥桥面高（默认 -0.2）
 *   material: 'marble'|'bluestone'；balustrade: true；rail: 'stone'|'wood'（曲桥栏杆）
 *   waterY；detail；rng
 * @returns {THREE.Group} userData.footprint = { path, width }
 */
export function buildBridge(o = {}) {
  const type = o.type || 'arch1';
  const det = o.detail ?? 1;
  void asRng(o.rng ?? o.seed, 'bridge');
  const kit = new Kit(o.name || 'bridge', {});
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
      if (rail === 'wood') woodRail(kit, [a.x, a.y, a.z], [b.x, b.y, b.z]);
      else balustrade(kit, [[a.x, a.y, a.z], [b.x, b.y, b.z]], { matKey: mk, detail: det, height: 0.75, postSp: 1.8 });
    }
  }
  const g = kit.finalize();
  g.userData.footprint = { path: pts, width: w + 0.6 };
  g.userData.kind = 'bridge';
  return g;
}

function woodRail(kit, a, b) {
  const mb = kit.mb('red');
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const L = Math.hypot(dx, dz);
  const m = new THREE.Matrix4().makeRotationY(Math.atan2(-dz, dx)).setPosition(...a);
  mb.push(); mb.apply(m);
  const n = Math.max(1, Math.round(L / 1.5));
  for (let k = 0; k <= n; k++) box(mb, [(k / n) * L - 0.06, 0, -0.06], [(k / n) * L + 0.06, 0.95, 0.06], { aux: [0, 0.4, 0, 0] });
  box(mb, [0, 0.82, -0.05], [L, 0.9, 0.05], { aux: [0, 0.5, 0, 0] });
  box(mb, [0, 0.35, -0.035], [L, 0.4, 0.035], { aux: [0, 0.5, 0, 0] });
  mb.pop();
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
        mb.v(x, hAt(x, z) + lift + dy, z, 0, 1, 0, off, acc, [0, 0, 0, key === 'bluestone' ? 5.12 : 1]);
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
