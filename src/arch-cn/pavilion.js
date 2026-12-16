// 中式木构库：亭（方/六角/八角/圆，单檐/重檐攒尖；也可做方亭歇山/卷棚）。
import * as THREE from 'three';
import { Kit } from './kit.js';
import { withClose } from './close.js';
import { buildRoof } from './roof.js';
import { column, paintedBeam, queti, PI, balustrade } from './parts.js';
import { extrudeXY, box, clamp, lerp } from './geom.js';
import { atlasRect } from '../materials/painted.js';
import { tileSpec } from '../materials/glazed.js';
import { asRng, tileKeyOf } from './hall.js';

const SIDES = { square: 4, hex: 6, oct: 8, round: 16 };

/**
 * @param {object} o
 *   shape: 'square'|'hex'|'oct'|'round'；size: 柱中距（方亭边长 / 多边形外接圆直径），默认 4
 *   columnHeight；tiers: 1|2；tiles；painting：'suzhi'|'xuanzi'|'hexi'；columnColor：'red'|'green'
 *   platform: { height, material:'marble'|'bluestone', steps: n 个入口（默认 1，正面）, balustrade }
 *   seats: 坐凳栏杆（默认 true）；roof: 'cuanjian'（默认）| 'xieshan' | 'juanpeng_xieshan'（仅方亭）
 *   finial: 'gold'|'tile'；rng；detail；lod
 * @returns {THREE.Group} 局部原点 = 台基中心地面，正面朝 +Z。userData.footprint = { r }
 */
export function buildPavilion(o = {}) {
  // 第 7 轮：近景精模档（close.js）
  return withClose(pavilionBody, o, asRng, 'pavilion');
}
function pavilionBody(o) {
  const close = o.close === true;
  const rng = asRng(o.rng ?? o.seed, 'pavilion');
  const det = o.detail ?? 1, lod = o.lod || 'near';
  const kit = new Kit(o.name || 'pavilion', { tileKey: tileKeyOf(o.tiles), close });
  const shape = o.shape || 'square';
  const N = SIDES[shape] || 4;
  const size = o.size ?? 4;
  const Rc = N === 4 ? size / Math.SQRT2 : size / 2;
  const H = (o.columnHeight ?? clamp(size * 0.75, 2.6, 4.5)) * (1 + (rng.random() - 0.5) * 0.04);
  const r = clamp(H / 20, 0.1, 0.22);
  const paint = o.painting || 'suzhi';
  const cc = o.columnColor || 'red';
  const pf = { height: 0.45, material: 'bluestone', steps: 1, balustrade: false, ...(o.platform || {}) };
  const yP = pf.height;
  const tiers = o.tiers === 2 ? 2 : 1;
  // 顶点：第 k 个在角度 (k+0.5)·2π/N（自 +z 起算），使一条边正对 +z
  const vert = (R, k, n = N) => { const a = ((k + 0.5) * 2 * PI) / n; return [R * Math.sin(a), R * Math.cos(a)]; };
  const NC = shape === 'round' ? 8 : N; // 圆亭：屋面 16 面，柱 8 根
  // ---- 台基（多边形石台）
  const st = kit.mb(pf.material === 'marble' ? 'marble' : 'bluestone');
  const Rp = Rc + clamp(H * 0.3, 0.6, 1.2);
  if (yP > 0.02) {
    const outline = []; for (let k = 0; k < N; k++) outline.push(vert(Rp, k));
    st.push(); st.rotateX(-PI / 2);
    // rotateX(-90°)：局部 (x, y, z) → (x, z, -y)；轮廓 (x, -z)
    extrudeXY(st, outline.map(([x, z]) => [x, -z]), [], 0, yP, { aux: [0.1, 0.8, 0.3, 3.0 + Math.min(0.09, yP / 10)] });
    st.pop();
    // 踏跺：正面（以及更多入口）
    const nst = pf.steps ?? 1;
    const ap = Rp * Math.cos(PI / N);
    for (let e = 0; e < nst; e++) {
      const ang = (e * 2 * PI) / Math.max(1, nst) * (N === 4 && nst === 2 ? 1 : 1);
      const m = new THREE.Matrix4().makeRotationY(ang);
      st.push(); st.apply(m);
      const n = Math.max(1, Math.round(yP / 0.15)), rise = yP / n, tr = 0.32, w = Math.min(size * 0.55, 2.2);
      for (let i = 0; i < n; i++) box(st, [-w / 2, yP - (i + 1) * rise - 0.02, ap + i * tr - 0.02], [w / 2, yP - i * rise, ap + (i + 1) * tr], { aux: [0.05, 0.9, 0.1, 0], faces: { bottom: false } });
      st.pop();
    }
    if (pf.balustrade) {
      const pts = []; for (let k = 0; k <= N; k++) { const [x, z] = vert(Rp - 0.15, k % N); pts.push([x, yP, z]); }
      for (let k = 0; k < N; k++) { if (k === N - 1) continue; balustrade(kit, [pts[k], pts[k + 1]], { matKey: pf.material === 'marble' ? 'marble' : 'bluestone', detail: det, height: 0.85 }); }
    }
    // 亭内地面
    const pv = kit.mb('paving');
    const ring = []; for (let k = 0; k < N; k++) ring.push(vert(Rp - 0.3, k));
    for (let k = 1; k < N - 1; k++) pv.tri([ring[0][0], yP + 0.002, ring[0][1]], [ring[k + 1][0], yP + 0.002, ring[k + 1][1]], [ring[k][0], yP + 0.002, ring[k][1]], null, [0, 0, 0, 0]);
  }
  // ---- 柱、枋、楣子、坐凳
  const ringFrame = (R, y0, Hc, isOuter, withSeats) => {
    const yC = y0 + Hc;
    const cols = []; for (let k = 0; k < NC; k++) cols.push(vert(R, k, NC));
    for (const [x, z] of cols) column(kit, x, z, y0, Hc, r, { color: cc, detail: det, base: y0 <= yP + 0.01 });
    const L = 2 * R * Math.sin(PI / NC);
    const ap = R * Math.cos(PI / NC);
    const bh = clamp(Hc * 0.08, 0.2, 0.35);
    for (let k = 0; k < NC; k++) {
      // 第 k 条边（顶点 k 与 k+1 之间）的中心角
      const ang = ((k + 1) * 2 * PI) / NC;
      const m = new THREE.Matrix4().makeRotationY(ang);
      const P = kit.mb('painted');
      P.push(); P.apply(m);
      paintedBeam(kit, -L / 2 - r * 0.5, L / 2 + r * 0.5, yC, yC + bh * 1.3, ap, bh * 1.2, paint, 0);
      paintedBeam(kit, -L / 2 + r, L / 2 - r, yC - bh * 0.5, yC, ap, bh * 0.4, paint, 1);
      paintedBeam(kit, -L / 2 + r, L / 2 - r, yC - bh * 1.6, yC - bh * 0.5, ap, bh * 0.8, paint, 2);
      if (isOuter && det > 0.3) {
        // 倒挂楣子（透空图案贴图，两面）
        const mr = atlasRect('railing', 0, 2);
        const yA = yC - bh * 1.6 - Math.min(0.45, Hc * 0.12);
        box(P, [-L / 2 + r, yA, ap - 0.03], [L / 2 - r, yC - bh * 1.6, ap + 0.03], { uv: (fi) => (fi <= 1 ? mr : atlasRect('swatch', 'green', 4)) });
        // 花牙子
        queti(kit, -L / 2 + r, yA, ap, 1, Math.min(0.5, L * 0.15), 0.3, 0.06, { swatch: 'greenW' });
        queti(kit, L / 2 - r, yA, ap, -1, Math.min(0.5, L * 0.15), 0.3, 0.06, { swatch: 'greenW' });
      }
      // 坐凳栏杆（入口除外：入口边 = 正对 +z 的那条，即 ang ≡ 0）
      const isEntrance = Math.abs(((ang % (2 * PI)) + 2 * PI) % (2 * PI)) < 1e-3 || (Math.abs(Math.abs(ang % (2 * PI)) - 2 * PI) < 1e-3);
      if (isOuter && o.enclosed) {
        // 有围护的八角亭：保留南向入口；不把未考证的内部佛像补作通用资产。
        const wall = kit.mb('red'); wall.push(); wall.apply(m);
        const left = -L / 2 + r, right = L / 2 - r;
        if (isEntrance) {
          const door = Math.min(1.6, L * .65) / 2;
          box(wall, [left,y0,ap-.1], [-door,yC-bh,ap+.05]);
          box(wall, [door,y0,ap-.1], [right,yC-bh,ap+.05]);
        } else box(wall, [left,y0,ap-.1], [right,yC-bh,ap+.05]);
        wall.pop();
      }
      if (withSeats && !isEntrance && o.seats !== false) {
        const sr = atlasRect('railing', 1, 2);
        const ys = y0 + 0.45;
        box(P, [-L / 2 + r, y0, ap - 0.03], [L / 2 - r, ys - 0.06, ap + 0.03], { uv: (fi) => (fi <= 1 ? sr : atlasRect('swatch', 'red', 4)) });
        const red = kit.mb(cc === 'green' ? 'green' : 'red');
        red.push(); red.apply(m);
        box(red, [-L / 2 + r, ys - 0.06, ap - 0.2], [L / 2 - r, ys, ap + 0.08], { aux: [0.05, 0.6, 0, 0] });
        red.pop();
      }
      P.pop();
    }
    return { yPur: yC + bh * 1.3, ap: R * Math.cos(PI / N) };
  };
  const outer = ringFrame(Rc, yP, H, true, true);
  const isCuan = !o.roof || o.roof === 'cuanjian';
  const spec = tileSpec(o.tiles || 'grey');
  const tileSp = clamp(size / 22, 0.16, 0.24);
  const ovh = 0.3 * H;
  const T = 0.14;
  let info;
  const prof = (d, Rr, k0, k1, p) => { const t = clamp(d / Rr, 0, 1.2); return d * (k0 + (k1 - k0) * Math.pow(t, p) / (p + 1)); };
  if (isCuan) {
    const A = outer.ap + ovh;
    if (tiers === 1) {
      const k0 = 0.45, k1 = o.k1 ?? 1.5, p = 2.0;
      const yEave = outer.yPur + T - prof(ovh, A, k0, k1, p);
      info = buildRoof(kit, { type: 'cuanjian', sides: N, apothem: A, round: shape === 'round', yEave, k0, k1, p, lift: shape === 'round' ? 0 : clamp(size * 0.09, 0.3, 0.7) * (0.9 + 0.2 * rng.random()), out: shape === 'round' ? 0 : clamp(size * 0.08, 0.25, 0.55), tileSp, tileR: tileSp * 0.3, ridgeH: clamp(size * 0.09, 0.3, 0.55), beasts: spec.field === 'grey' ? 0 : 3, edgeW: spec.edge !== spec.field ? 0.6 : 0, soffit: A, thick: T, finial: o.finial || 'gold', detail: det, lod, rng });
    } else {
      // 重檐：外圈下檐 + 内圈上檐
      const Ri = Rc * 0.62;
      const k0 = 0.42, k1 = 0.9, p = 1.6;
      const yEave = outer.yPur + T - prof(ovh, A, k0, k1, p);
      const skirtD = A - Ri * Math.cos(PI / N) - 0.05;
      buildRoof(kit, { type: 'cuanjian', sides: N, apothem: A, skirtD, yEave, k0, k1, p, lift: clamp(size * 0.08, 0.3, 0.6), out: clamp(size * 0.07, 0.25, 0.5), tileSp, tileR: tileSp * 0.3, ridgeH: clamp(size * 0.07, 0.3, 0.5), beasts: 0, edgeW: spec.edge !== spec.field ? 0.6 : 0, soffit: ovh + 0.6, thick: T, detail: det, lod, rng, round: shape === 'round' });
      const ySk = yEave + prof(skirtD, A, k0, k1, p);
      const H2 = ySk + clamp(H * 0.35, 0.8, 1.4) - yP;
      // 内圈柱从地面通上去；上下檐之间的围板
      const inner = ringFrame(Ri, yP, H2, false, false);
      const red = kit.mb('red');
      for (let k = 0; k < N; k++) {
        const ang = ((k + 1) * 2 * PI) / N;
        const L = 2 * Ri * Math.sin(PI / N), ap = Ri * Math.cos(PI / N);
        red.push(); red.apply(new THREE.Matrix4().makeRotationY(ang));
        box(red, [-L / 2, ySk - 0.3, ap - 0.12], [L / 2, yP + H2 - 0.3, ap + 0.04], { aux: [0.1, 0.3, 0, 0] });
        red.pop();
      }
      const A2 = inner.ap + ovh * 0.9;
      const k02 = 0.45, k12 = o.k1 ?? 1.5, p2 = 2.0;
      const yEave2 = inner.yPur + T - prof(ovh * 0.9, A2, k02, k12, p2);
      info = buildRoof(kit, { type: 'cuanjian', sides: N, apothem: A2, round: shape === 'round', yEave: yEave2, k0: k02, k1: k12, p: p2, lift: clamp(size * 0.08, 0.3, 0.6), out: clamp(size * 0.07, 0.25, 0.5), tileSp, tileR: tileSp * 0.3, ridgeH: clamp(size * 0.07, 0.3, 0.5), beasts: spec.field === 'grey' ? 0 : 3, edgeW: spec.edge !== spec.field ? 0.6 : 0, soffit: A2, thick: T, finial: o.finial || 'gold', detail: det, lod, rng });
    }
  } else {
    // 方亭歇山 / 卷棚歇山
    const jp = String(o.roof).startsWith('juanpeng');
    const hx = size / 2 + ovh, hz = size / 2 + ovh;
    const k0 = 0.42, k1 = jp ? 0.8 : 1.0, p = 1.6;
    const b = jp ? Math.min(0.45, hz * 0.12) : 0;
    const yEave = outer.yPur + T - prof(ovh, hz - b, k0, k1, p);
    info = buildRoof(kit, { type: 'xieshan', juanpeng: jp, hx, hz, yEave, k0, k1, p, gableX: size / 2 - 0.3, lift: clamp(size * 0.09, 0.3, 0.6), out: 0.35, tileSp, tileR: tileSp * 0.3, ridgeH: 0.45, beasts: spec.field === 'grey' ? 0 : 3, edgeW: spec.edge !== spec.field ? 0.6 : 0, soffit: hz, thick: T, detail: det, lod, rng });
  }
  // 顶棚（遮住屋面背面：亭内仰视看到的是望板）—— soffit 已铺满；这里补一块藻井色的平顶
  const g = kit.finalize();
  g.userData.footprint = { r: Rp + 0.8, hw: Rp + 0.8, hd: Rp + 0.8 };
  g.userData.height = (info.top ?? info.yRidge) + 0.2;
  g.userData.eaveY = info.yEave;
  g.userData.kind = 'pavilion';
  g.userData.slots = { lantern: [], plaque: [] };
  void lerp;
  return g;
}
