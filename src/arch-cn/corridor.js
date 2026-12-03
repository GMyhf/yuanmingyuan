// 中式木构库：游廊（抄手廊 / 爬山廊 / 曲廊）。沿折线逐段生成：柱、檩垫枋（苏式彩画）、倒挂楣子、坐凳栏杆、
// 石基方砖地面、卷棚悬山屋面（段与段在转角处搭接）。
import * as THREE from 'three';
import { Kit } from './kit.js';
import { buildRoof } from './roof.js';
import { column, paintedBeam, queti, PI } from './parts.js';
import { box, clamp } from './geom.js';
import { atlasRect } from '../materials/painted.js';
import { asRng, tileKeyOf } from './hall.js';

/**
 * @param {Array<[x,z]|[x,y,z]>} points 廊中线折线（坐标即返回 Group 的局部坐标；三元组的 y = 该点地坪高，用于爬山廊）
 * @param {object} o
 *   style: 'chaoshou'|'pashan'|'qu'（只影响默认值）；width 廊宽（柱中距，默认 2.4）；height 柱高（默认 2.6）
 *   bay: 柱距（默认 3.0）；tiles（默认 grey）；painting（默认 suzhi）；columnColor（默认 'green'，园林游廊多绿柱；宫廷用 'red'）
 *   seats: 'both'|'outer'|'inner'|'none'（默认 both）；floorH: 廊基高（默认 0.3）；ends: 两端是否做山面（默认 true）
 *   rng；detail；lod
 * @returns {THREE.Group} userData.footprint = { path, width }
 */
export function buildCorridor(points, o = {}) {
  const rng = asRng(o.rng ?? o.seed, 'corridor');
  const det = o.detail ?? 1, lod = o.lod || 'near';
  const kit = new Kit(o.name || 'corridor', { tileKey: tileKeyOf(o.tiles) });
  const P = points.map((p) => (p.length === 3 ? p : [p[0], 0, p[1]]));
  const w = o.width ?? 2.4, H = o.height ?? 2.6;
  const bay = o.bay ?? 3.0;
  const r = clamp(H / 24, 0.08, 0.14);
  const paint = o.painting || 'suzhi';
  const cc = o.columnColor || 'green';
  const fh = o.floorH ?? 0.3;
  const seats = o.seats || 'both';
  const ovh = 0.6;
  for (let i = 0; i < P.length - 1; i++) {
    const A = P[i], B = P[i + 1];
    const dx = B[0] - A[0], dz = B[2] - A[2], dy = B[1] - A[1];
    const L = Math.hypot(dx, dz);
    if (L < 0.5) continue;
    const ang = Math.atan2(-dz, dx); // 局部 +x 沿段方向
    const slope = dy / L;
    const sub = new Kit('seg', { tileKey: kit.tileKey });
    const first = i === 0, last = i === P.length - 2;
    // 局部：x ∈ [0, L]，z 横向，y 自 A 点地坪起
    const n = Math.max(1, Math.round(L / bay));
    const xs = []; for (let k = 0; k <= n; k++) xs.push((k / n) * L);
    // 石基 + 地面
    const ext0 = first ? 0.5 : w / 2, ext1 = last ? 0.5 : w / 2;
    box(sub.mb('bluestone'), [-ext0, -0.3, -w / 2 - 0.45], [L + ext1, fh, w / 2 + 0.45], { aux: [0.1, 0.7, 0.3, 3.03], faces: { bottom: false } });
    sub.mb('paving').quad([-ext0, fh + 0.003, w / 2 + 0.3], [L + ext1, fh + 0.003, w / 2 + 0.3], [L + ext1, fh + 0.003, -w / 2 - 0.3], [-ext0, fh + 0.003, -w / 2 - 0.3], null, [0, 0, 0, 0]);
    const yC = fh + H;
    for (let k = 0; k <= n; k++) {
      if (k === 0 && !first) continue;
      for (const s of [-1, 1]) column(sub, xs[k], s * w / 2, fh, H, r, { color: cc, detail: det });
    }
    const bh = 0.2;
    const mbP = sub.mb('painted');
    for (const s of [-1, 1]) {
      const z = s * w / 2;
      paintedBeam(sub, -r, L + r, yC, yC + bh * 1.2, z, bh * 1.1, paint, 0);
      for (let k = 0; k < n; k++) {
        const a = xs[k] + r, b = xs[k + 1] - r;
        paintedBeam(sub, a, b, yC - bh * 0.45, yC, z, bh * 0.35, paint, 1);
        paintedBeam(sub, a, b, yC - bh * 1.35, yC - bh * 0.45, z, bh * 0.7, paint, 2);
        if (det > 0.3) {
          // 倒挂楣子 + 花牙子
          const yA = yC - bh * 1.35 - 0.4;
          box(mbP, [a, yA, z - 0.025], [b, yC - bh * 1.35, z + 0.025], { uv: (fi) => (fi <= 1 ? atlasRect('railing', 0, 2) : atlasRect('swatch', 'green', 4)) });
          queti(sub, a, yA, z, 1, Math.min(0.45, (b - a) * 0.15), 0.26, 0.05, { swatch: 'greenW' });
          queti(sub, b, yA, z, -1, Math.min(0.45, (b - a) * 0.15), 0.26, 0.05, { swatch: 'greenW' });
        }
        // 坐凳栏杆
        const want = seats === 'both' || (seats === 'outer' && s > 0) || (seats === 'inner' && s < 0);
        if (want) {
          const ys = fh + 0.46;
          box(mbP, [a, fh, z - 0.025], [b, ys - 0.05, z + 0.025], { uv: (fi) => (fi <= 1 ? atlasRect('railing', 1, 2) : atlasRect('swatch', 'red', 4)) });
          box(sub.mb(cc === 'red' ? 'red' : 'green'), [a, ys - 0.05, z - s * 0.22 - 0.08], [b, ys, z + 0.08], { aux: [0.05, 0.6, 0, 0] });
        }
      }
    }
    // 穿插枋（横向）
    for (let k = 0; k <= n; k++) {
      if (k === 0 && !first) continue;
      const m = new THREE.Matrix4().makeRotationY(PI / 2).setPosition(xs[k], 0, 0);
      paintedBeam(sub, -w / 2, w / 2, yC - bh * 1.2, yC - bh * 0.5, 0, 0.12, paint, 2, { matrix: m });
    }
    // 屋面：卷棚悬山，转角处向外延伸半个廊宽搭接
    const e0 = first ? ovh : w / 2 + ovh * 0.6, e1 = last ? ovh : w / 2 + ovh * 0.6;
    const hxx = (L + e0 + e1) / 2, shiftX = (L + e1 - e0) / 2;
    const hz = w / 2 + ovh;
    const yPur = yC + bh * 1.2;
    const k0 = 0.42, k1 = 0.7, p = 1.4, T = 0.12, b = Math.min(0.35, hz * 0.14);
    const prof = (d) => { const t = clamp(d / (hz - b), 0, 1.2); return d * (k0 + (k1 - k0) * Math.pow(t, p) / (p + 1)); };
    const yEave = yPur + T - prof(ovh);
    const roofKit = new Kit('roof', { tileKey: kit.tileKey });
    buildRoof(roofKit, { type: 'xuanshan', juanpeng: true, hx: hxx, hz, yEave, k0, k1, p, lift: 0, out: 0, tileSp: 0.2, tileR: 0.06, ridgeH: 0.3, beasts: 0, soffit: hz, thick: T, gableWall: (first || last) && o.ends !== false, yWallTop: yC, gableZ: w / 2, bargeOut: 0.5, detail: det * 0.8, lod, rng });
    // 屋面按两端外延居中
    sub.absorb(roofKit, new THREE.Matrix4().makeTranslation(shiftX, 0, 0));
    // 放回世界：先剪切（爬山），再旋转平移
    const shear = new THREE.Matrix4().set(1, 0, 0, 0, slope, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
    const M = new THREE.Matrix4().makeTranslation(A[0], A[1], A[2]).multiply(new THREE.Matrix4().makeRotationY(ang)).multiply(shear);
    kit.absorb(sub, M);
  }
  const g = kit.finalize();
  g.userData.footprint = { path: P.map((p) => [p[0], p[2]]), width: w + 1.2 };
  g.userData.kind = 'corridor';
  return g;
}
