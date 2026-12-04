// 中式木构库：游廊（抄手廊 / 爬山廊 / 跌落廊 / 曲廊 / 靠墙单面廊）。v2
// 沿折线逐段（slope 模式）或逐间（step 跌落模式）生成：柱、檩垫枋（苏式彩画）、挂落（真实镂空棂格）、坐凳楣子
// （可加美人靠）、石基方砖地面、卷棚悬山屋面。
// 转角：corner 'miter'（默认，搭交）——两翼屋面各自延长后按角平分面裁剪，截面相同所以严丝合缝，
//   外角自然成戗、内角成窝角沟，外角加一道角脊；柱子落在角平分线上（内外各一根）。
//   corner 'cuanjian'——转角处再加一座小攒尖顶（转角亭式）。
// 单侧实墙：wall 'left'|'right'|'both'——该侧柱间砌粉墙（或红墙/青砖），每间开一个什锦窗。
import * as THREE from 'three';
import { Kit } from './kit.js';
import { buildRoof } from './roof.js';
import { column, paintedBeam, PI } from './parts.js';
import { box, hexa, clamp, lerp, clipBuilder, sweep } from './geom.js';
import { asRng, tileKeyOf } from './hall.js';
import { guaLuo, zuoDeng, wallWithWindows, SHIJIN_SHAPES } from './joinery.js';
import { withClose } from './close.js';

/**
 * @param {Array<[x,z]|[x,y,z]>} points 廊中线折线（坐标即返回 Group 的局部坐标；三元组的 y = 该点地坪高）
 * @param {object} o
 *   width 廊宽（柱中距，2.4）；height 柱高（2.6）；bay 柱距（3.0）；tiles（grey）；painting（suzhi）；columnColor（green）
 *   seats: 'both'|'outer'|'inner'|'left'|'right'|'none'（outer = right = 行进方向右侧，默认 both；有墙的一侧自动不做）
 *   back: 坐凳加美人靠（水边游廊）；guaLuo: 挂落（默认 true）；guaLuoPattern（'bujin'）；seatPattern（'deng'）
 *   floorH 廊基高（0.3）；ends 两端山面（true）；foundation 基座下埋深（0.6）
 *   wall: 'none'|'left'|'right'|'both'|'outer'|'inner'——单侧实墙（靠院墙的廊）；wallStyle: 'white'|'red'|'grey'
 *   windows: 墙上什锦窗（默认 true）；windowShapes: 形状数组（默认轮换 SHIJIN_SHAPES）
 *   corner: 'miter'|'cuanjian'；climb: 'slope'（爬山廊连续坡）|'step'（跌落廊：每间水平、逐间跌落）
 *   heightAt: (x,z)=>y（二元点或跌落模式按间取地坪）
 *   rng；detail；lod
 * @returns {THREE.Group} userData.footprint = { path, width }
 */
export function buildCorridor(points, o = {}) {
  // 第 7 轮：近景精模档（close.js）
  return withClose((oo) => corridorBody(points, oo), o, asRng, 'corridor');
}
function corridorBody(points, o) {
  const close = o.close === true;
  const rng = asRng(o.rng ?? o.seed, 'corridor');
  const det = o.detail ?? 1, lod = o.lod || 'near';
  const kit = new Kit(o.name || 'corridor', { tileKey: tileKeyOf(o.tiles), close });
  const hAt = o.heightAt;
  const P = points.map((p) => (p.length === 3 ? p : [p[0], hAt ? hAt(p[0], p[1]) : 0, p[1]]));
  const w = o.width ?? 2.4, H = o.height ?? 2.6;
  const bay = o.bay ?? 3.0;
  const r = clamp(H / 24, 0.08, 0.14);
  const paint = o.painting || 'suzhi';
  const cc = o.columnColor || 'green';
  const fh = o.floorH ?? 0.3;
  const found = o.foundation ?? 0.6;
  const seatsOpt = o.seats || 'both';
  const wallOpt = o.wall === 'outer' ? 'right' : o.wall === 'inner' ? 'left' : (o.wall || 'none');
  const hasWall = (s) => wallOpt === 'both' || (wallOpt === 'right' && s > 0) || (wallOpt === 'left' && s < 0);
  const wantSeat = (s) => !hasWall(s) && (seatsOpt === 'both' || ((seatsOpt === 'outer' || seatsOpt === 'right') && s > 0) || ((seatsOpt === 'inner' || seatsOpt === 'left') && s < 0));
  const wallKey = o.wallStyle === 'red' ? 'redwall' : o.wallStyle === 'grey' ? 'brick' : 'whitewall';
  const shapes = o.windowShapes || SHIJIN_SHAPES;
  let shapeIdx = Math.floor(rng.random() * shapes.length);
  const ovh = 0.6;
  const climb = o.climb || (o.stepped ? 'step' : 'slope'); // stepped: true = climb 'step'（fuhai 第 2 轮已在传）
  const bh = 0.2;
  const hz = w / 2 + ovh;

  // ---------------- 折线 → 单元（slope：每段一个；step：每间一个）
  const segs = [];
  for (let i = 0; i < P.length - 1; i++) {
    const A = P[i], B = P[i + 1];
    const dx = B[0] - A[0], dz = B[2] - A[2];
    const L = Math.hypot(dx, dz);
    if (L < 0.5) continue;
    segs.push({ A, B, L, d: [dx / L, dz / L] });
  }
  const units = [];
  for (let i = 0; i < segs.length; i++) {
    const S = segs[i];
    const n = Math.max(1, Math.round(S.L / bay));
    if (climb === 'step') {
      for (let j = 0; j < n; j++) {
        const t0 = j / n, t1 = (j + 1) / n, tc = (j + 0.5) / n;
        const a = [lerp(S.A[0], S.B[0], t0), 0, lerp(S.A[2], S.B[2], t0)], b = [lerp(S.A[0], S.B[0], t1), 0, lerp(S.A[2], S.B[2], t1)];
        const cx = lerp(S.A[0], S.B[0], tc), cz = lerp(S.A[2], S.B[2], tc);
        const y = hAt ? hAt(cx, cz) : lerp(S.A[1], S.B[1], tc);
        a[1] = b[1] = y;
        units.push({ A: a, B: b, L: S.L / n, d: S.d, n: 1, seg: i, first: j === 0, last: j === n - 1 });
      }
    } else units.push({ A: S.A, B: S.B, L: S.L, d: S.d, n, seg: i, first: true, last: true });
  }
  // 单元之间的连接：同一折点、地坪相同 → 搭交（miter）；否则跌落（各自山面）
  const nU = units.length;
  for (let u = 0; u < nU; u++) {
    const U = units[u];
    U.nr = [-U.d[1], U.d[0]]; // 局部 +z（行进方向右侧）
    const prev = units[u - 1], next = units[u + 1];
    const same = (a, b) => Math.abs(a.B[1] - b.A[1]) < 0.06 || (climb === 'slope');
    U.join0 = !!prev && same(prev, U);
    U.join1 = !!next && same(U, next);
    const kOf = (dA, dB) => { // 端部角平分面：x = L + z·k（末端）/ x = z·k（始端）
      const nr = U.nr;
      const dot = dA[0] * dB[0] + dA[1] * dB[1];
      return { dot, nd: null, k: 0, nr, dA, dB };
    };
    void kOf;
    U.k0 = 0; U.k1 = 0;
    if (U.join0 && prev.seg !== U.seg) { const dp = prev.d; U.k0 = clamp(-(U.nr[0] * dp[0] + U.nr[1] * dp[1]) / Math.max(0.25, 1 + U.d[0] * dp[0] + U.d[1] * dp[1]), -2.5, 2.5); }
    if (U.join1 && next.seg !== U.seg) { const dn = next.d; U.k1 = clamp(-(U.nr[0] * dn[0] + U.nr[1] * dn[1]) / Math.max(0.25, 1 + U.d[0] * dn[0] + U.d[1] * dn[1]), -2.5, 2.5); }
    U.turn0 = U.join0 && prev.seg !== U.seg; U.turn1 = U.join1 && next.seg !== U.seg;
  }
  // 边界柱归属：较高的一侧负责（等高时前一单元负责），柱脚落到较低地坪
  for (let u = 0; u < nU; u++) {
    const U = units[u], prev = units[u - 1], next = units[u + 1];
    U.colStart = !prev || (!U.join0 && U.A[1] > prev.B[1] + 0.001);
    U.colStartBase = prev && !U.join0 ? Math.min(prev.B[1], U.A[1]) : U.A[1];
    U.colEnd = !next || U.join1 || U.B[1] >= next.A[1] - 0.001;
    U.colEndBase = next && !U.join1 ? Math.min(next.A[1], U.B[1]) : U.B[1];
    if (next && U.join1) U.colEnd = true;
    if (prev && U.join0) U.colStart = false;
  }
  const corners = [];
  for (let u = 0; u < nU; u++) {
    const U = units[u];
    const { A, L, n } = U;
    const slope = (U.B[1] - U.A[1]) / L;
    const sub = new Kit('seg', { tileKey: kit.tileKey, close });
    const isFirst = u === 0, isLast = u === nU - 1;
    // 每侧柱位：x_s(j) = lerp(x 始端, x 末端)，始末端在角平分线上
    const xS = (s) => s * (w / 2) * U.k0, xE = (s) => L + s * (w / 2) * U.k1;
    const colX = (s, j) => lerp(xS(s), xE(s), j / n);
    // ---------------- 基座 + 地面（端部按角平分线切）
    const e0 = U.join0 ? 0 : (isFirst ? 0.5 : 0.25), e1 = U.join1 ? 0 : (isLast ? 0.5 : 0.25);
    {
      const zo = w / 2 + 0.45;
      const xa = (z) => z * U.k0 - e0, xb = (z) => L + z * U.k1 + e1;
      // 跌落：基座落到相邻较低单元的地坪以下
      const nb = [units[u - 1]?.B[1], units[u + 1]?.A[1]].filter((v) => v !== undefined);
      const lowExtra = Math.max(0, U.A[1] - Math.min(U.A[1], ...nb));
      const yb = -found - lowExtra;
      const a = [[xa(-zo), yb, -zo], [xa(zo), yb, zo], [xa(zo), fh, zo], [xa(-zo), fh, -zo]];
      const b = [[xb(-zo), yb, -zo], [xb(zo), yb, zo], [xb(zo), fh, zo], [xb(-zo), fh, -zo]];
      hexa(sub.mb('bluestone'), a, b, null, [0.1, 0.7, 0.3, 3.03]);
      const zi = w / 2 + 0.3;
      sub.mb('paving').quad([xa(zi), fh + 0.004, zi], [xb(zi), fh + 0.004, zi], [xb(-zi), fh + 0.004, -zi], [xa(-zi), fh + 0.004, -zi], null, [0, 0, 0, 0]);
    }
    const yC = fh + H;
    // ---------------- 柱
    for (let j = 0; j <= n; j++) {
      if (j === 0 && !U.colStart) continue;
      if (j === n && !U.colEnd) continue;
      const base = j === 0 ? U.colStartBase - U.A[1] : j === n ? U.colEndBase - U.B[1] + slope * L * 0 : 0;
      for (const s of [-1, 1]) {
        const x = colX(s, j);
        const yb = (j === 0 ? U.colStartBase : j === n ? U.colEndBase : null);
        const drop = yb === null ? 0 : (j === 0 ? U.A[1] - yb : U.B[1] - yb);
        column(sub, x, s * w / 2, fh - drop, H + drop, r, { color: cc, detail: det });
      }
      void base;
    }
    // ---------------- 檩垫枋（沿每侧）、挂落、坐凳、墙
    for (const s of [-1, 1]) {
      const z = s * w / 2;
      const x0 = colX(s, 0), x1 = colX(s, n);
      void x0; void x1;
      for (let j = 0; j < n; j++) {
        const a = colX(s, j) + r, b = colX(s, j + 1) - r;
        // 檩：按间分段（彩画包袱与垫板、枋对齐，每间一幅）
        paintedBeam(sub, a - r * (j === 0 && !U.join0 ? 2 : 1), b + r * (j === n - 1 && !U.join1 ? 2 : 1), yC, yC + bh * 1.2, z, bh * 1.1, paint, 0);
        paintedBeam(sub, a, b, yC - bh * 0.45, yC, z, bh * 0.35, paint, 1);
        paintedBeam(sub, a, b, yC - bh * 1.35, yC - bh * 0.45, z, bh * 0.7, paint, 2);
        const yTopGL = yC - bh * 1.35;
        if (hasWall(s)) {
          const shp = shapes[shapeIdx++ % shapes.length];
          const sz = clamp((b - a) * 0.32, 0.55, 0.95);
          const wantWin = o.windows !== false && b - a > 1.3;
          wallWithWindows(sub, a - r * 0.6, b + r * 0.6, fh, yTopGL, { matrix: new THREE.Matrix4().makeTranslation(0, 0, z + s * 0.02), thickness: 0.34, wall: wallKey, base: 'brick', frame: 'bluestone', lattice: 'green', windows: wantWin ? [{ at: (a + b) / 2, y: fh + clamp(H * 0.55, 1.2, 1.7), shape: shp, size: sz, pattern: ['bujin', 'ice', 'gui', 'wan'][shapeIdx % 4] }] : [], detail: det, lod });
          continue;
        }
        if (o.guaLuo !== false && det > 0.2) guaLuo(sub, a, b, yTopGL, z, { h: 0.36, pattern: o.guaLuoPattern || 'bujin', color: cc === 'red' ? 'green' : 'green', frame: cc === 'red' ? 'red' : 'green', accent: 'gold', detail: det, lod });
        if (wantSeat(s)) zuoDeng(sub, a, b, fh, z, { inward: -s, pattern: o.seatPattern || 'deng', color: cc === 'red' ? 'red' : 'green', top: cc === 'red' ? 'red' : 'green', back: !!o.back, detail: det, lod });
      }
    }
    // 穿插枋（两侧对应柱之间，转角处沿角平分线）
    for (let j = 0; j <= n; j++) {
      if (j === 0 && !U.colStart && !U.turn0) continue;
      if (j === n && !U.colEnd) continue;
      const pa = [colX(-1, j), -w / 2], pb = [colX(1, j), w / 2];
      const dx = pb[0] - pa[0], dz = pb[1] - pa[1], len = Math.hypot(dx, dz);
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(-dz, dx)).setPosition((pa[0] + pb[0]) / 2, 0, (pa[1] + pb[1]) / 2);
      paintedBeam(sub, -len / 2, len / 2, yC - bh * 1.2, yC - bh * 0.5, 0, 0.12, paint, 2, { matrix: m });
    }
    // 廊内天花（卷棚顶下的望板之下：暗色）
    // ---------------- 屋面：卷棚悬山，转角处延长后按角平分面裁剪
    const ext0 = U.join0 ? hz * Math.abs(U.k0) + 0.9 : ovh, ext1 = U.join1 ? hz * Math.abs(U.k1) + 0.9 : ovh;
    const hxx = (L + ext0 + ext1) / 2, shiftX = (L + ext1 - ext0) / 2;
    const yPur = yC + bh * 1.2;
    const k0 = 0.42, k1 = 0.7, p = 1.4, T = 0.12;
    const bTop = Math.min(0.35, hz * 0.14);
    const prof = (d) => { const t = clamp(d / (hz - bTop), 0, 1.2); return d * (k0 + (k1 - k0) * Math.pow(t, p) / (p + 1)); };
    const yEave = yPur + T - prof(ovh);
    const roofKit = new Kit('roof', { tileKey: kit.tileKey, close });
    const endWall = (!U.join0 && isFirst) || (!U.join1 && isLast);
    const info = buildRoof(roofKit, { type: 'xuanshan', juanpeng: true, hx: hxx, hz, yEave, k0, k1, p, lift: 0, out: 0, tileSp: 0.2, tileR: 0.06, ridgeH: 0.3, beasts: 0, soffit: hz, thick: T, gableWall: endWall && o.ends !== false, yWallTop: yC, gableZ: w / 2, bargeOut: 0.5, detail: det * 0.8, lod, rng });
    const shiftM = new THREE.Matrix4().makeTranslation(shiftX, 0, 0);
    if (U.join0 || U.join1) {
      // 在单元局部坐标（平移后）裁剪：始端 x - z·k0 ≥ 0，末端 L + z·k1 - x ≥ 0
      const fs = [];
      if (U.join0) fs.push((x, y, z) => (x + shiftX) - z * U.k0);
      if (U.join1) fs.push((x, y, z) => L + z * U.k1 - (x + shiftX));
      for (const [key, b] of roofKit.builders) roofKit.builders.set(key, clipBuilder(b, fs));
    }
    sub.absorb(roofKit, shiftM);
    // 转角外侧的角脊（沿角平分线、屋面之上）
    if (U.turn1 && lod !== 'far') {
      const S0 = info.slopes.find((s) => s.kind === 'main');
      const sOut = Math.sign(U.k1) || 1;
      const path = [];
      for (let q = 0; q <= 10; q++) {
        const z = sOut * lerp(0.0, hz - 0.02, q / 10);
        const yy = info.height(S0, hz - z) + 0.03;
        path.push([L + z * U.k1, yy, z]);
      }
      sweep(sub.mb('tile'), path, [[-0.09, -0.04], [0.09, -0.04], [0.09, 0.08], [0.05, 0.13], [-0.05, 0.13], [-0.09, 0.08]], { up: [0, 1, 0], caps: true, aux: [0.1, 0.3, 0, 2] });
      corners.push({ u, x: L, yE: yEave, info });
    }
    // 放回：先剪切（爬山），再旋转平移
    const ang = Math.atan2(-U.d[1], U.d[0]);
    const shear = new THREE.Matrix4().set(1, 0, 0, 0, slope, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
    const M = new THREE.Matrix4().makeTranslation(A[0], A[1], A[2]).multiply(new THREE.Matrix4().makeRotationY(ang)).multiply(shear);
    kit.absorb(sub, M);
    // 转角攒尖（转角亭式）
    if (U.turn1 && o.corner === 'cuanjian') {
      const ck = new Kit('corner', { tileKey: kit.tileKey, close });
      const A2 = hz + 0.15;
      buildRoof(ck, { type: 'cuanjian', sides: 4, apothem: A2, yEave: yEave - 0.04, k0: 0.5, k1: 1.25, p: 1.5, lift: 0.22, out: 0.18, tileSp: 0.2, tileR: 0.06, ridgeH: 0.28, beasts: 0, soffit: A2, thick: T, finial: 'tile', finialH: 0.6, detail: det * 0.8, lod, rng });
      const V = U.B;
      const Mc = new THREE.Matrix4().makeTranslation(V[0], V[1], V[2]).multiply(new THREE.Matrix4().makeRotationY(ang));
      kit.absorb(ck, Mc);
    }
  }
  const g = kit.finalize();
  g.userData.footprint = { path: P.map((p) => [p[0], p[2]]), width: w + 1.2 };
  g.userData.kind = 'corridor';
  return g;
}
