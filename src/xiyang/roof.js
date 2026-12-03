// 西洋楼的中式琉璃屋顶（简化版，arch-cn 的屋顶库就绪前自给）：
//   hipRoof     庑殿顶（四坡，凹曲屋面 + 翼角起翘 + 黄琉璃剪边 + 脊）
//   pyramidRoof 攒尖顶（任意正多边形 / 矩形，四角/八角，可做盔顶式的鼓形曲面）
// 局部坐标：屋檐口所在高度 y0，屋顶中心在原点。材质键见 build.js（roofG/roofY/roofS/roofB）。
import { surface, tube, box, lathe, lerp, clamp, smooth } from './geom.js';
import { finial, sg } from './ornament.js';

/**
 * 通用：由檐口多边形 C[i] 与顶部多边形 R[i]（可退化为脊线或一点）生成屋面。
 * o: { y0, H, prof(v)→0..1, lift (翼角起翘 m), flare (翼角冲出 m), cornerLen (m), mat, trim, trimV, th (檐厚), wall: 墙线多边形 (底面), detail }
 */
function roofSurface(B, C, R, o) {
  const n = C.length, d = o.detail ?? 1;
  const prof = o.prof || ((v) => 0.3 * v + 0.7 * v * v);
  const lift = o.lift ?? 0.6, flare = o.flare ?? 0.4, cl = o.cornerLen ?? 3;
  const th = o.th ?? 0.28;
  const nv = sg(d, 6, 14);
  const pt = (i, u, v, out) => {
    const a = C[i], b = C[(i + 1) % n], ra = R[i], rb = R[(i + 1) % n];
    const ex = lerp(a[0], b[0], u), ez = lerp(a[1], b[1], u);
    const tx = lerp(ra[0], rb[0], u), tz = lerp(ra[1], rb[1], u);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const du = Math.min(u, 1 - u) * L;
    const c = 1 - smooth(0, cl, du);
    const corner = u < 0.5 ? a : b;
    const cn = Math.hypot(corner[0], corner[1]) || 1;
    const w = (1 - v) * (1 - v) * c * c;
    out[0] = lerp(ex, tx, v) + (corner[0] / cn) * flare * w;
    out[2] = lerp(ez, tz, v) + (corner[1] / cn) * flare * w;
    out[1] = o.y0 + o.H * prof(v) + lift * w;
    return out;
  };
  const tv = o.trimV ?? 0.07;
  for (let i = 0; i < n; i++) {
    const L = Math.hypot(C[(i + 1) % n][0] - C[i][0], C[(i + 1) % n][1] - C[i][1]);
    const nu = Math.max(4, Math.round(sg(d, 6, 16) * Math.min(3, L / 8)));
    const vsMain = [], vsTrim = [];
    for (let k = 0; k <= nv; k++) vsMain.push(lerp(tv, 1, Math.pow(k / nv, 0.9)));
    for (let k = 0; k <= 2; k++) vsTrim.push((k / 2) * tv);
    surface(B.m(o.mat || 'roofG'), (u, v, out) => pt(i, u, v, out), nu, nv, { vs: vsMain, flip: true, aux: (u, v) => [0, 0, 0, 0] });
    surface(B.m(o.trim || 'roofY'), (u, v, out) => pt(i, u, v, out), nu, 2, { vs: vsTrim, flip: true, aux: [0, 0, 0, 0] });
    // 檐口立边（瓦口）
    surface(B.m(o.trim || 'roofY'), (u, v, out) => { pt(i, u, 0, out); out[1] -= th * v; return out; }, nu, 1, { aux: [0.2, 0, 0, 0] });
    // 檐下（底面），从檐口收到墙线
    const W = o.wall;
    if (W) {
      surface(B.m(o.soffit || 'stone'), (u, v, out) => {
        pt(i, u, 0, out);
        const wa = W[i], wb = W[(i + 1) % n];
        const ix = lerp(wa[0], wb[0], u), iz = lerp(wa[1], wb[1], u);
        out[0] = lerp(out[0], ix, v); out[2] = lerp(out[2], iz, v); out[1] = lerp(out[1] - th, o.y0 - th * 0.5, v);
        return out;
      }, nu, 1, { aux: [0.7, 0, 0, 0] });
    }
  }
  // 脊：顶部多边形相邻不同点之间的正脊 + 各角的垂脊/戗脊
  const rm = B.m(o.ridgeMat || o.trim || 'roofY');
  const rr = o.ridgeR ?? 0.16;
  for (let i = 0; i < n; i++) {
    tube(rm, (t, out) => { pt(i, 0, t, out); out[1] += rr * 0.6; return out; }, (t) => rr * (1 - 0.25 * t), nv, sg(d, 5, 8), { aux: [0.1, 0.2, 0, 0] });
  }
  const top = [];
  for (let i = 0; i < n; i++) { const a = R[i], b = R[(i + 1) % n]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.01) top.push([a, b]); }
  const yTop = o.y0 + o.H;
  const seen = new Set();
  for (const [a, b] of top) {
    const k = [a, b].map((p) => p.map((v) => v.toFixed(2)).join(',')).sort().join('|');
    if (seen.has(k)) continue; seen.add(k);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const rh = o.ridgeH ?? 0.7;
    rm.push();
    rm.translate((a[0] + b[0]) / 2, yTop, (a[1] + b[1]) / 2);
    rm.rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0]));
    box(rm, [-L / 2 - 0.2, -0.1, -0.22], [L / 2 + 0.2, rh, 0.22], 0.05, [0.1, 0.2, 0, 0]);
    box(rm, [-L / 2 - 0.3, rh, -0.28], [L / 2 + 0.3, rh + 0.12, 0.28], 0.03, [0.1, 0.2, 0, 0]);
    rm.pop();
  }
  return yTop;
}

/**
 * 庑殿顶。W×D = 墙体平面尺寸，over = 出檐，H = 屋面高（檐口→正脊）。
 * o: { y0, mat, trim, lift, flare, detail, ridgeH, ornaments: true }
 * 返回 { yTop, ridge: [[x,z],[x,z]] }
 */
export function hipRoof(B, W, D, H, o = {}) {
  const ov = o.over ?? 1.2;
  const Wh = W / 2 + ov, Dh = D / 2 + ov;
  const C = [[-Wh, -Dh], [Wh, -Dh], [Wh, Dh], [-Wh, Dh]];
  const wall = [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W / 2, D / 2]];
  let R;
  const k = o.hipK ?? 1;
  if (Wh >= Dh) { const rx = Math.max(0.01, Wh - Dh * k); R = [[-rx, 0], [rx, 0], [rx, 0], [-rx, 0]]; }
  else { const rz = Math.max(0.01, Dh - Wh * k); R = [[0, -rz], [0, -rz], [0, rz], [0, rz]]; }
  const yTop = roofSurface(B, C, R, { ...o, H, wall, cornerLen: o.cornerLen ?? Math.min(Wh, Dh) * 0.6 });
  if (o.ornaments !== false) {
    const ends = Wh >= Dh ? [[R[0][0], 0], [R[1][0], 0]] : [[0, R[0][1]], [0, R[2][1]]];
    const rh = o.ridgeH ?? 0.7;
    for (const [x, z] of ends) {
      B.m(o.ornMat || 'roofY').push(); B.m(o.ornMat || 'roofY').translate(x, yTop + rh + 0.1, z);
      finial(B.m(o.ornMat || 'roofY'), o.finialH ?? 1.4, 'urn', { detail: (o.detail ?? 1) * 0.6 });
      B.m(o.ornMat || 'roofY').pop();
    }
  }
  return { yTop, R };
}

/**
 * 攒尖顶：正 n 边形（外接半径 r，墙线半径 rw）或矩形（o.rect=[W,D]）。prof 可自定义（盔顶）。
 * o: { y0, H, sides, rot, mat, trim, finial:'urn'|'pine'|..., finialH, lift, flare, detail }
 */
export function pyramidRoof(B, r, H, o = {}) {
  let C, wall;
  const ov = o.over ?? 1.0;
  if (o.rect) {
    const [W, D] = o.rect, Wh = W / 2 + ov, Dh = D / 2 + ov;
    C = [[-Wh, -Dh], [Wh, -Dh], [Wh, Dh], [-Wh, Dh]];
    wall = [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W / 2, D / 2]];
  } else {
    const n = o.sides ?? 8, rot = o.rot ?? Math.PI / n;
    C = []; wall = [];
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * Math.PI * 2;
      // 顺时针（俯视）以匹配 sweep/surface 朝向：x = sin, z = -cos
      C.push([Math.sin(a) * (r + ov), -Math.cos(a) * (r + ov)]);
      wall.push([Math.sin(a) * r, -Math.cos(a) * r]);
    }
  }
  const apex = o.apex ?? 0.02;
  const R = C.map(([x, z]) => { const l = Math.hypot(x, z) || 1; return [(x / l) * apex, (z / l) * apex]; });
  const yTop = roofSurface(B, C, R, { ...o, H, wall, cornerLen: o.cornerLen ?? 2, ridgeH: 0.01 });
  if (o.finial !== false) {
    const fm = B.m(o.ornMat || o.trim || 'roofY');
    fm.push(); fm.translate(0, yTop - 0.05, 0);
    finial(fm, o.finialH ?? 1.6, o.finial || 'urn', { detail: (o.detail ?? 1) * 0.7 });
    fm.pop();
  }
  return { yTop };
}

/** 盔顶式鼓形屋面剖面（谐奇趣八角楼厅）：下段凹、上段凸 */
export const helmetProfile = (v) => {
  const a = 0.55 * (0.3 * v + 0.7 * v * v);
  const b = Math.sin((Math.PI / 2) * v);
  return lerp(a, b, smooth(0.25, 0.9, v));
};

export { clamp, lathe };
