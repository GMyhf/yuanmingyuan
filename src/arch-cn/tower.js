// 中式木构库：楼阁（buildTower）——1~3 层。
// 每层：一圈檐柱（构架 + 可选斗拱）；下层可做敞厅（open）/ 周围檐廊（gallery）/ 封闭（closed）；
// 层间：腰檐（skirt 一圈坡）+ 平坐（楼板挑出、滴珠板、真实镂空木栏杆）；上层可退进（setback），
// 也可做走马廊（upperGallery：檐柱间木栏杆 + 挂落，门窗退到金柱）。顶层按 roof 生成屋顶。
// 比例（清式楼阁经验值）：底层柱高 ≈ 明间 × 0.85，上层柱高 ≈ 下层 × 0.85；腰檐出檐 ≈ 柱高 × 0.26；
// 平坐层高 ≈ 0.45 m（腰檐围脊到楼面）；栏杆高 ≈ 0.95 m。
import * as THREE from 'three';
import { Kit } from './kit.js';
import { withClose } from './close.js';
import { buildRoof } from './roof.js';
import { platform, column, paintedBeam, queti, balustrade, dougongGeometry, PI } from './parts.js';
import { box, clamp, lerp, extrudeXY } from './geom.js';
import { atlasRect } from '../materials/painted.js';
import { tileSpec } from '../materials/glazed.js';
import { asRng, parseRoof, tileKeyOf, profAt, buildFrame, buildRoofFor, fillBay } from './hall.js';
import { woodRailing, guaLuo, zuoDeng } from './joinery.js';

const BEASTS = { none: 1, sandou: 3, wucai: 5, qicai: 7 };

/** 滴珠板（第 4 轮）：彩画长条按 16:1 分段贴图（正面），其余面绿色带白线 */
function dizhuBoard(pb, xa, xb, y0, y1, z, t = 0.04, k = 0) {
  const r = atlasRect('dizhu', k, 1), side = atlasRect('swatch', 'greenW', 3);
  const seg = (y1 - y0) * 32;
  const n = Math.max(1, Math.round((xb - xa) / seg));
  for (let i = 0; i < n; i++) box(pb, [lerp(xa, xb, i / n), y0, z], [lerp(xa, xb, (i + 1) / n), y1, z + t], { uv: (fi) => (fi === 0 ? r : side), faces: { back: false, left: i === 0, right: i === n - 1 } });
}
/** 平坐斗栱（第 4 轮）：滴珠板下、腰檐之上的一排一斗三升（下垫平板枋），斗口按可用高度；空间不足或中景退回托木 */
function pingzuoBrackets(pb, xa, xb, zBack, zFront, yTop, yFloor, det, far, uvs) {
  if (far) return;
  const dk = Math.min(0.1, (yTop - yFloor) / 3.9);
  if (det > 0.5 && dk >= 0.045) {
    const g0 = dougongGeometry('sandou', dk, 0, 'G', false, det > 0.75 ? true : det < 0.6 ? 'lo' : false);
    const yU = yTop - g0.height;
    const n = Math.max(2, Math.round((xb - xa) / (8.5 * dk)));
    const zc = zBack + 1.6 * dk;
    for (let j = 0; j <= n; j++) {
      const gi = dougongGeometry('sandou', dk, j % 2, 'G', false, det > 0.75 ? true : det < 0.6 ? 'lo' : false);
      pb.push(); pb.translate(lerp(xa + 3.2 * dk, xb - 3.2 * dk, j / n), yU, zc); pb.merge(gi.mb); pb.pop();
    }
    // 平板枋（承斗栱，绿地金边）
    box(pb, [xa, yU - 0.45 * dk, zBack - 0.01], [xb, yU, zc + 1.7 * dk], { uv: () => atlasRect('swatch', 'greenG', 3), faces: { back: false } });
    return;
  }
  const n = Math.max(2, Math.round((xb - xa) / 0.55));
  for (let i = 0; i <= n; i++) {
    const xc = lerp(xa, xb, i / n), uv = i % 2 ? uvs[1] : uvs[0];
    // 托木：上平下卷的挑头（两层）
    box(pb, [xc - 0.07, yTop - 0.16, zBack], [xc + 0.07, yTop, zFront], { uv: () => uv });
    box(pb, [xc - 0.06, yTop - 0.3, zBack], [xc + 0.06, yTop - 0.16, zBack + (zFront - zBack) * 0.55], { uv: () => uv });
  }
}

/** 山面柱位（与 hall.js buildFrame 同式） */
function sideZs(zF, zB) {
  const D = zF - zB;
  const nz = Math.max(1, Math.round(D / 4.5));
  const zs = [zB]; for (let k = 1; k < nz; k++) zs.push(lerp(zB, zF, k / nz)); zs.push(zF);
  return zs;
}
/** 柱网退进：两端柱内移 s，太靠近端柱的中间柱去掉 */
function insetXs(xs, s) {
  if (s <= 0.001) return xs.slice();
  const a = xs[0] + s, b = xs[xs.length - 1] - s;
  const mid = xs.filter((x) => x > a + 0.9 && x < b - 0.9);
  return [a, ...mid, b];
}
/** 沿矩形柱网四边的柱间档：返回 [{a, b, z, side: 'front'|'back'|'left'|'right', m: 放置矩阵, isMid}] */
function bayRuns(xs, zF, zB) {
  const runs = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const isMid = Math.abs((xs[i] + xs[i + 1]) / 2) < 0.1;
    runs.push({ a: xs[i], b: xs[i + 1], z: zF, side: 'front', m: new THREE.Matrix4(), isMid, inward: -1 });
    runs.push({ a: -xs[i + 1], b: -xs[i], z: -zB, side: 'back', m: new THREE.Matrix4().makeRotationY(PI), isMid, inward: -1 });
  }
  const zs = sideZs(zF, zB);
  const W2 = xs[xs.length - 1];
  for (let i = 0; i < zs.length - 1; i++) {
    // rotationY(+90°)：局部 x → 世界 -z，局部 z → 世界 +x（右山）
    runs.push({ a: -zs[i + 1], b: -zs[i], z: W2, side: 'right', m: new THREE.Matrix4().makeRotationY(PI / 2), isMid: false, inward: -1 });
    runs.push({ a: zs[i], b: zs[i + 1], z: -xs[0], side: 'left', m: new THREE.Matrix4().makeRotationY(-PI / 2), isMid: false, inward: -1 });
  }
  return runs;
}

/**
 * 楼阁。
 * @param {object} o
 *   storeys: 1|2|3（默认 2）
 *   bays, bayWidth, depth：同 buildHall（底层檐柱网）
 *   heights: [底层柱高, 二层柱高, 三层柱高]（默认 明间×0.85，逐层 ×0.85）
 *   lower: 'gallery'（周围檐廊，默认）| 'open'（敞厅：只有柱、挂落、坐凳）| 'closed'（门窗直接在檐柱上）
 *   gallery: 底层檐廊深（默认 进深×0.16，1.2~2.0）
 *   setback: 上层退进（数字或 [二层, 三层]；默认二层 = gallery，三层 = 0）
 *   waist: 腰檐（默认 true）；pingzuoH: 平坐层高（腰檐围脊顶到楼板底，默认 0.3）
 *   balcony: { out: 平坐挑出（默认 有退进 0.12 / 无退进 0.9）, pattern: 栏杆棂格 'wan'|'bujin'|'gui'|'ice'|…,
 *              style: 'xunzhang'|'hua', frame: 'red', lattice: 'green', accent }
 *   upperGallery: 上层走马廊深（0 = 门窗在檐柱上；默认 0）
 *   seats: 底层檐柱间坐凳楣子（open 默认 true，其余 false）；guaLuo: 挂落（默认 true）；guaLuoPattern
 *   doors: 每层门窗（对象用于所有层，或数组按层）{ front, back, sides }：doors|windows|mixed|wall|open
 *   roof, tiles, dougong, painting, columnColor, platform, plaque, beasts, lattice, rng, detail, lod：同 buildHall
 * @returns {THREE.Group} 原点 = 台基中心地面，正面 +Z。userData: footprint, height, eaveY, ridgeY, floors:[楼面高], slots, triangles
 */
export function buildTower(o = {}) {
  // 第 7 轮：近景精模档（close.js）
  return withClose(towerBody, o, asRng, o.plan === 'hex' || o.plan === 'oct' ? 'ptower' : 'tower');
}
function towerBody(o) {
  if (o.plan === 'hex' || o.plan === 'oct') return buildPolyTower(o);
  const close = o.close === true;
  const rng = asRng(o.rng ?? o.seed, 'tower');
  const det = o.detail ?? 1, lod = o.lod || 'near';
  const kit = new Kit(o.name || 'tower', { tileKey: tileKeyOf(o.tiles), close });
  const N = Math.round(clamp(o.storeys ?? 2, 1, 3));
  const roof = parseRoof(o.roof || 'xieshan');
  // ---------------- 柱网
  let half = Array.isArray(o.bays) ? o.bays.slice() : null;
  if (!half) { const n = o.bays || 3, bw = o.bayWidth || 3.6; half = [bw]; for (let i = 1; i < Math.ceil(n / 2); i++) half.push(bw * Math.pow(0.92, i)); }
  const bayList = [...half.slice(1).reverse(), half[0], ...half.slice(1)];
  const W = bayList.reduce((a, b) => a + b, 0);
  const xs0 = [-W / 2]; for (const b of bayList) xs0.push(xs0[xs0.length - 1] + b);
  const b0 = half[0];
  const D = o.depth ?? clamp(W * 0.55, 5, 14);
  const dg = o.dougong || 'none';
  const paint = o.painting || (dg === 'none' ? 'suzhi' : dg === 'sandou' ? 'xuanzi' : 'hexi');
  const colColor = o.columnColor || 'red';
  const lower = o.lower || 'gallery';
  const gal = lower === 'closed' ? 0 : (o.gallery ?? clamp(D * 0.16, 1.2, 2.0));
  const sbIn = Array.isArray(o.setback) ? o.setback : [o.setback ?? gal, 0];
  const sb = [0, sbIn[0] ?? gal, sbIn[1] ?? 0];
  const Hs = [];
  for (let k = 0; k < N; k++) Hs.push((o.heights?.[k]) ?? (k === 0 ? clamp(b0 * 0.85, 2.8, 5.6) : Hs[k - 1] * 0.85) * (1 + (rng.random() - 0.5) * 0.02));
  const r0 = o.columnRadius ?? clamp(Hs[0] / 20, 0.12, 0.34);
  const waist = o.waist !== false;
  const bal = { pattern: 'wan', style: 'xunzhang', frame: colColor === 'green' ? 'green' : 'red', lattice: colColor === 'green' ? 'red' : 'green', ...(o.balcony || {}) };
  const upG = o.upperGallery ?? 0;
  const seats = o.seats ?? (lower === 'open');
  const wantGL = o.guaLuo !== false;
  const spec = tileSpec(o.tiles || 'grey');
  const beastN = o.beasts ?? (spec.field === 'grey' && dg === 'none' ? 0 : BEASTS[dg] ?? 3);
  const lattice = o.lattice === 'green' ? 4 : 0;
  const leafRect = atlasRect('leaf', lattice + (o.leafPattern ?? Math.floor(rng.random() * 4)), 2);
  const doorsOf = (k) => {
    const base = k === 0 ? { front: 'mixed', back: 'windows', sides: 'windows' } : { front: 'doors', back: 'windows', sides: 'windows' };
    const d = Array.isArray(o.doors) ? o.doors[k] : (k === 0 ? o.doors : (o.doors2 && k === 1 ? o.doors2 : null));
    return { ...base, ...(d || {}) };
  };
  // ---------------- 台基
  const pf = { height: 0.6, material: 'bluestone', balustrade: false, steps: 'front', ...(o.platform || {}) };
  const y0 = pf.height;
  const plat = o.platformExtra ?? clamp(Hs[0] * 0.3, 0.8, 2.0);
  const px = W / 2 + plat, pz = D / 2 + plat;
  if (pf.height > 0.02) {
    let st = pf.steps;
    const sw = Math.min(b0 + 0.6, W);
    if (typeof st === 'string') st = st === 'none' ? [] : st === 'both' ? [{ side: 'front', width: sw }, { side: 'back', width: sw }] : st === 'all' ? [{ side: 'front', width: sw }, { side: 'back', width: sw }, { side: 'left', width: Math.min(2.4, D * 0.5) }, { side: 'right', width: Math.min(2.4, D * 0.5) }] : [{ side: 'front', width: sw }];
    platform(kit, { x0: -px, x1: px, z0: -pz, z1: pz, h: y0, material: pf.material, balustrade: pf.balustrade, sumeru: pf.sumeru, steps: st, detail: det, lod });
  }
  const slots = { plaque: [], lion: [], urn: [], lantern: [] };
  const floors = [y0];
  let yk = y0, inset = 0;
  let roofInfo = null, topFront = null;
  let firstEave = null;
  let dk0; // 全楼统一斗口（取底层）
  for (let k = 0; k < N; k++) {
    inset += sb[k];
    const xs = insetXs(xs0, inset);
    const zF = D / 2 - inset, zB = -zF;
    const Wk = xs[xs.length - 1] - xs[0], Dk = zF - zB;
    const Hk = Hs[k];
    const r = r0 * (1 - 0.06 * k);
    const isTop = k === N - 1;
    const dgk = isTop || waist ? dg : 'none';
    const frame = buildFrame(kit, { dk: dk0, xs, zF, zB, yP: yk, H: Hk, r, dg: dgk, paint, colColor, det, rng, lod, sides: true, b0, W: Wk, D: Dk, noBase: k > 0 });
    dk0 = dk0 ?? frame.dk;
    const yBeamBot = yk + Hk - (frame.beamStack || 0.5);
    // ---------------- 本层围护（金柱圈）
    const e = k === 0 ? gal : (isTop || k > 0 ? upG : 0);
    const eIn = Math.min(e, Dk / 2 - 1.2, Wk / 2 - 1.2);
    const xsE = insetXs(xs, eIn), zFE = zF - (eIn > 0 ? eIn : 0), zBE = -zFE;
    const nextSb = isTop ? 0 : sb[k + 1];
    // 下层金柱（有廊时）：一直通到上一层楼板下（与上层檐柱对位时形成通柱）
    const yNextGuess = yk + Hk + 1.8;
    if (eIn > 0.3) {
      const ring = [];
      for (const x of xsE) { ring.push([x, zFE]); ring.push([x, zBE]); }
      for (const z of sideZs(zFE, zBE).slice(1, -1)) { ring.push([xsE[0], z]); ring.push([xsE[xsE.length - 1], z]); }
      const hIn = Hk;
      for (const [x, z] of ring) column(kit, x, z, yk, hIn, r * 0.96, { color: colColor, detail: det, base: k === 0, baseKey: 'bluestone' });
      // 金柱圈额枋
      const yT = yk + Hk;
      for (let i = 0; i < xsE.length - 1; i++) {
        paintedBeam(kit, xsE[i], xsE[i + 1], yT - 0.55, yT - 0.05, zFE, r * 1.3, paint, 2);
        paintedBeam(kit, xsE[i], xsE[i + 1], yT - 0.55, yT - 0.05, zBE, r * 1.3, paint, 2);
      }
      for (const sx of [-1, 1]) paintedBeam(kit, zBE, zFE, yT - 0.55, yT - 0.05, 0, r * 1.3, paint, 2, { matrix: new THREE.Matrix4().makeRotationY(PI / 2).setPosition(sx * xsE[xsE.length - 1], 0, 0) });
      // 穿插枋（檐柱 → 金柱）
      for (const x of xs) if (x >= xsE[0] - 0.01 && x <= xsE[xsE.length - 1] + 0.01) for (const s of [-1, 1]) {
        const m = new THREE.Matrix4().makeRotationY(PI / 2).setPosition(x, 0, s * (zF + zFE) / 2);
        paintedBeam(kit, -eIn / 2, eIn / 2, yBeamBot - 0.25, yBeamBot + 0.05, 0, 0.16, paint, 2, { matrix: m });
      }
      // 廊顶天花（暗）
      const yc = yk + Hk - 0.02;
      const dk = kit.mb('dark');
      dk.quad([xs[0], yc, zB], [xs[xs.length - 1], yc, zB], [xs[xs.length - 1], yc, zF], [xs[0], yc, zF], null, [0.6, 0, 0, 0]);
      dk.quad([xs[0], yc, zF], [xs[xs.length - 1], yc, zF], [xs[xs.length - 1], yc, zB], [xs[0], yc, zB], null, [0.6, 0, 0, 0]);
    }
    void yNextGuess;
    const encl0 = !(k === 0 && lower === 'open');
    if (!encl0 && eIn <= 0.3) {
      const yc = yk + Hk - 0.02;
      kit.mb('dark').quad([xs[0], yc, zB], [xs[xs.length - 1], yc, zB], [xs[xs.length - 1], yc, zF], [xs[0], yc, zF], null, [0.6, 0, 0, 0]);
    }
    // 门窗：在围护圈上
    const encl = !(k === 0 && lower === 'open');
    const dK = doorsOf(k);
    const facTop = eIn > 0.3 ? yk + Hk - 0.55 : yBeamBot;
    if (encl) {
      for (let i = 0; i < xsE.length - 1; i++) {
        const isMid = Math.abs((xsE[i] + xsE[i + 1]) / 2) < 0.1;
        let kf = dK.front; if (kf === 'mixed') kf = isMid || xsE.length - 1 <= 3 ? 'doors' : 'windows';
        let kb = dK.back; if (kb === 'mixed') kb = isMid ? 'doors' : 'windows';
        fillBay(kit, { xa: xsE[i], xb: xsE[i + 1], z: zFE, y0: yk, y1: facTop, kind: kf, isMid, facing: 1, leafRect, rng, r, det });
        fillBay(kit, { xa: xsE[i], xb: xsE[i + 1], z: zBE, y0: yk, y1: facTop, kind: kb, isMid, facing: -1, leafRect, rng, r, det });
      }
      const zs = sideZs(zFE, zBE);
      for (const sx of [-1, 1]) for (let i = 0; i < zs.length - 1; i++) fillBay(kit, { xa: zs[i], xb: zs[i + 1], z: sx * xsE[xsE.length - 1], y0: yk, y1: facTop, kind: dK.sides, isMid: false, facing: sx, leafRect, rng, r, det, side: true });
      // 室内天花
      const yc = yk + Hk - 0.04;
      kit.mb('dark').quad([xsE[0], yc, zBE], [xsE[xsE.length - 1], yc, zBE], [xsE[xsE.length - 1], yc, zFE], [xsE[0], yc, zFE], null, [0.5, 0, 0, 0]);
      if (eIn > 0.3) {
        // 门窗上槛到额枋之间的走马板
        const red = kit.mb('red');
        for (const [z, f] of [[zFE, 1], [zBE, -1]]) {
          if (f > 0) red.quad([xsE[0], facTop, z], [xsE[xsE.length - 1], facTop, z], [xsE[xsE.length - 1], yk + Hk, z], [xsE[0], yk + Hk, z], null, [0.3, 0, 0, 0]);
          else red.quad([xsE[xsE.length - 1], facTop, z], [xsE[0], facTop, z], [xsE[0], yk + Hk, z], [xsE[xsE.length - 1], yk + Hk, z], null, [0.3, 0, 0, 0]);
        }
      }
    }
    // 檐柱间：挂落、坐凳、（上层走马廊）栏杆
    const runs = bayRuns(xs, zF, zB);
    const openRing = (k === 0 && lower !== 'closed') || (k > 0 && eIn > 0.3);
    if (openRing) {
      for (const R of runs) {
        const xa = R.a + r * 0.9, xb = R.b - r * 0.9;
        if (wantGL && det > 0.2) guaLuo(kit, xa, xb, yBeamBot, R.z, { matrix: R.m, h: clamp(Hk * 0.1, 0.3, 0.45), pattern: o.guaLuoPattern || 'bujin', color: colColor === 'green' ? 'green' : 'green', accent: 'gold', detail: det, lod });
        const entry = R.isMid && (R.side === 'front' || (R.side === 'back' && k === 0 && lower === 'open'));
        if (k === 0 && seats && !entry) zuoDeng(kit, xa, xb, yk, R.z, { matrix: R.m, inward: R.inward, color: 'green', top: colColor === 'green' ? 'green' : 'red', detail: det, lod });
        if (k > 0 && !entry) woodRailing(kit, [[xa, yk, R.z], [xb, yk, R.z]].map((p) => { const v = new THREE.Vector3(...p).applyMatrix4(R.m); return [v.x, v.y, v.z]; }), { ...bal, endPosts: false, detail: det, lod });
      }
    }
    // ---------------- 屋面：顶层 / 层间腰檐 + 平坐
    if (isTop) {
      roofInfo = buildRoofFor(kit, { W: Wk, D: Dk, H: Hk, frame, roof, o, det, lod, rng, beastN, yP: yk, dg: dgk });
      topFront = { zF, zFE, eIn, facTop, xsE };
      // 有走马廊时：门窗线以上到屋面下皮的封板
      if (eIn > 0.3) {
        const S0 = roofInfo.slopes.find((s) => s.kind === 'main') || roofInfo.slopes[0];
        const yU = (z) => roofInfo.height(S0, S0.eave - z) - 0.28;
        for (const [z, f] of [[zFE, 1], [zBE, -1]]) {
          const ya = yk + Hk - 0.02, yb = Math.max(ya + 0.1, yU(Math.abs(z)) + 0.05);
          const mb = kit.mb('red');
          if (f > 0) mb.quad([xsE[0], ya, z], [xsE[xsE.length - 1], ya, z], [xsE[xsE.length - 1], yb, z], [xsE[0], yb, z], null, [0.3, 0, 0, 0]);
          else mb.quad([xsE[xsE.length - 1], ya, z], [xsE[0], ya, z], [xsE[0], yb, z], [xsE[xsE.length - 1], yb, z], null, [0.3, 0, 0, 0]);
        }
      }
      break;
    }
    // 层间
    const T = 0.15;
    const xsN = insetXs(xs, nextSb), zFN = zF - nextSb;
    const WN = xsN[xsN.length - 1], DN = zFN;
    let yNext;
    let skirtH = null; // (d) → 腰檐面高
    const out = bal.out ?? (nextSb > 0.05 ? 0.12 : 0.9);
    const ex = Wk / 2 + (nextSb > 0.05 ? out : out), ez = Dk / 2 + out;
    if (waist) {
      const ovhS = clamp(Hk * 0.26, 0.8, 1.6) * (dgk === 'none' ? 1 : 1.1);
      const hxS = Wk / 2 + frame.proj + ovhS, hzS = Dk / 2 + frame.proj + ovhS;
      const k0 = 0.42, k1 = 0.62, p = 1.3;
      const yEaveS = frame.yPur + T - profAt(ovhS + frame.proj * 0.5, hzS, k0, k1, p);
      const skirtD = ovhS + frame.proj + nextSb + (nextSb > 0.05 ? -0.02 : 0.15);
      buildRoof(kit, { type: 'skirt', hx: hxS, hz: hzS, yEave: yEaveS, k0, k1, p, skirtD, lift: clamp(Wk * 0.015, 0.2, 0.45) * (0.9 + 0.2 * rng.random()), out: 0.28, tileSp: clamp(Wk / 120, 0.2, 0.3), ridgeH: clamp(Wk * 0.022, 0.35, 0.7), beasts: Math.max(0, beastN - 2), edgeW: spec.edge !== spec.field ? 0.7 : 0, soffit: ovhS + frame.proj + 0.25, detail: det, lod, rng, thick: T });
      const ySk = yEaveS + profAt(skirtD, hzS, k0, k1, p);
      yNext = ySk + (o.pingzuoH ?? 0.3) + 0.2;
      skirtH = (dist) => yEaveS + profAt(clamp(dist, 0, skirtD), hzS, k0, k1, p);
      if (!firstEave) firstEave = yEaveS;
      // 平坐下的围脊之上：承重枋 + 走马板（上层柱圈线上）
      const red = kit.mb('red');
      const yb0 = yk + Hk - 0.1, yb1 = yNext - 0.2;
      for (const [a, b, z, rot] of [[-WN, WN, zFN, false], [-WN, WN, -zFN, false], [-zFN, zFN, WN, true], [-zFN, zFN, -WN, true]]) {
        if (rot) box(red, [z - 0.1, yb0, a], [z + 0.1, yb1, b], { aux: [0.1, 0.3, 0, 0] });
        else box(red, [a, yb0, z - 0.1], [b, yb1, z + 0.1], { aux: [0.1, 0.3, 0, 0] });
      }
      // 腰檐坡面高（用于滴珠板下沿）：d = 距腰檐檐口
      skirtH.hz = hzS;
    } else {
      yNext = frame.yPur + 0.28;
    }
    // 平坐：楼板 + 滴珠板 + 栏杆
    const wood = kit.mb('wood');
    box(wood, [-ex, yNext - 0.2, -ez], [ex, yNext, ez], { aux: [0.1, 0.4, 0, 0], faces: { bottom: !waist } });
    kit.mb('paving').quad([-ex + 0.01, yNext + 0.004, ez - 0.01], [ex - 0.01, yNext + 0.004, ez - 0.01], [ex - 0.01, yNext + 0.004, -ez + 0.01], [-ex + 0.01, yNext + 0.004, -ez + 0.01], null, [0, 0, 0, 0]);
    {
      // 滴珠板：楼板外缘下垂的彩画挂檐板（高 0.3），下沿做如意头齿
      const pb = kit.mb('painted');
      const uvF = atlasRect('swatch', 'greenW', 3), uvT = atlasRect('swatch', 'blueW', 3), uvT2 = atlasRect('swatch', 'greenG', 3);
      const yTopF = yNext - 0.02;
      const fasH = waist ? 0.3 : 0.42;
      const yBot = yNext - fasH;
      const far = lod === 'far';
      const sides = [[-ex, ex, ez, 0], [-ex, ex, -ez, PI], [-ez, ez, ex, PI / 2], [-ez, ez, -ex, -PI / 2]];
      for (const [a, b, z, rot] of sides) {
        const zz = Math.abs(z);
        pb.push(); pb.apply(new THREE.Matrix4().makeRotationY(rot));
        dizhuBoard(pb, a - 0.03, b + 0.03, yBot, yTopF, zz, 0.04, 0);
        if (det > 0.4 && !far) {
          const n = Math.max(2, Math.round((b - a) / 0.32));
          for (let i = 0; i < n; i++) { const xc = lerp(a, b, (i + 0.5) / n); box(pb, [xc - 0.08, yBot - 0.08, zz + 0.005], [xc + 0.08, yBot, zz + 0.035], { uv: () => uvF }); }
        }
        pb.pop();
      }
      if (waist) {
        // 平坐层：滴珠板之下、腰檐之上的退进走马板 + 一排挑头（云头托木），读出"楼面坐在腰檐上"
        const rec = 0.32;
        const yRB = skirtH(skirtH.hz - (ez - rec)) - 0.06;
        const red = kit.mb('red');
        for (const [a, b, z, rot] of sides) {
          const zz = Math.abs(z) - rec;
          red.push(); red.apply(new THREE.Matrix4().makeRotationY(rot));
          box(red, [a + rec, Math.min(yRB, yBot - 0.05), zz - 0.05], [b - rec, yBot + 0.02, zz + 0.05], { aux: [0.3, 0.2, 0, 0], faces: { back: false, bottom: false } });
          red.pop();
          if (far) continue;
          pb.push(); pb.apply(new THREE.Matrix4().makeRotationY(rot));
          pingzuoBrackets(pb, a + rec, b - rec, zz + 0.05, Math.abs(z) + 0.02, yBot, Math.max(yRB, skirtH(skirtH.hz - (ez - rec * 0.3))) + 0.02, det, far, [uvT, uvT2]);
          pb.pop();
        }
      } else if (!far) {
        // 挑梁头（无腰檐时露在滴珠板下）
        for (const x of xs) for (const s of [-1, 1]) box(pb, [x - 0.09, yNext - 0.42, s > 0 ? Dk / 2 : -ez], [x + 0.09, yNext - 0.2, s > 0 ? ez : -Dk / 2], { uv: () => uvT });
      }
    }
    woodRailing(kit, [[-ex + 0.07, yNext, ez - 0.07], [ex - 0.07, yNext, ez - 0.07], [ex - 0.07, yNext, -ez + 0.07], [-ex + 0.07, yNext, -ez + 0.07]], { ...bal, closed: true, detail: det, lod });
    floors.push(yNext);
    yk = yNext;
  }
  // ---------------- 匾额（顶层正面；有廊则挂在金柱额枋下）
  if (o.plaque !== false && b0 >= 2.6 && topFront) {
    const pw = Math.min(b0 * 0.5, 2.8), ph = pw * 0.36;
    const zq = (topFront.eIn > 0.3 ? topFront.zFE : topFront.zF) + 0.12;
    const yq = topFront.facTop - ph / 2 - 0.1;
    const mb = kit.mb('painted');
    box(mb, [-pw / 2, yq - ph / 2, zq], [pw / 2, yq + ph / 2, zq + 0.08], { uv: (fi) => (fi === 0 ? atlasRect('plaque') : atlasRect('swatch', 'gold', 4)) });
    slots.plaque.push({ pos: [0, yq, zq + 0.09], facing: 0, size: [pw, ph] });
  }
  const front = pz + 1.2;
  const sw = Math.min(b0 + 0.6, W);
  slots.lion.push({ pos: [-(sw / 2 + 1.0), 0, front + 1.5], facing: 0 }, { pos: [sw / 2 + 1.0, 0, front + 1.5], facing: 0 });
  slots.urn.push({ pos: [-px + 0.6, y0, pz - 0.6], facing: 0 }, { pos: [px - 0.6, y0, pz - 0.6], facing: 0 });
  for (const s of [-1, 1]) slots.lantern.push({ pos: [s * (W / 2), (firstEave ?? roofInfo.yEave) - 0.6, D / 2 + 0.6], facing: 0 });
  const g = kit.finalize();
  g.userData.footprint = { hw: px + 0.2, hd: pz + (pf.height > 0.05 ? Math.ceil(y0 / 0.15) * 0.32 : 0) + 0.2, w: W, d: D };
  g.userData.eaveY = roofInfo.yEave; g.userData.ridgeY = roofInfo.ridgeTop ?? roofInfo.yRidge;
  g.userData.height = (roofInfo.ridgeTop ?? roofInfo.yRidge) + 0.8;
  g.userData.floors = floors;
  g.userData.slots = slots;
  g.userData.kind = 'tower';
  return g;
}

// ==================================================================================== 多边形楼阁
/**
 * 六角 / 八角楼阁（第 4 轮新增；buildTower({ plan:'hex'|'oct' }) 自动转到这里）。
 * 用法同 buildTower，柱网由 size（底层檐柱外接圆直径，默认 9）给出，bays/depth 忽略。
 * 每层：一圈檐柱（多边形）+ 额枋 / 平板枋 / 斗拱（角科沿角平分线）；底层可有周围廊（gallery，内圈金柱装门窗）；
 * 层间：多边形腰檐（攒尖下檐 skirt）+ 平坐（楼板、滴珠板、托木、木栏杆）；顶层攒尖顶 + 宝顶。
 * 正面（入口边）朝 +Z；其余与 buildTower 一致：userData.floors、eaveY、height、slots（plaque/lantern/lion/urn）、footprint {r,hw,hd}。
 * 实现：每条边的构件在"标准边"坐标系（边心在 +z、边沿 x）里生成一次，再按 N 个角度旋转并入（kit.absorb）。
 */
function buildPolyTower(o) {
  const rng = asRng(o.rng ?? o.seed, 'ptower');
  const det = o.detail ?? 1, lod = o.lod || 'near', far = lod === 'far';
  const kit = new Kit(o.name || 'ptower', { tileKey: tileKeyOf(o.tiles), close: o.close === true });
  const N = o.plan === 'oct' ? 8 : 6;
  const NS = Math.round(clamp(o.storeys ?? 2, 1, 3));
  const R0 = (o.size ?? 9) / 2;
  const sin = Math.sin(PI / N), cos = Math.cos(PI / N);
  const side0 = 2 * R0 * sin;
  const dg = o.dougong || 'none';
  const paint = o.painting || (dg === 'none' ? 'suzhi' : dg === 'sandou' ? 'xuanzi' : 'hexi');
  const colColor = o.columnColor || 'red';
  const lower = o.lower || 'gallery';
  const gal = lower === 'closed' ? 0 : (o.gallery ?? clamp(R0 * 0.24, 1.1, 2.0));
  const sbIn = Array.isArray(o.setback) ? o.setback : [o.setback ?? gal, 0];
  const sb = [0, sbIn[0] ?? gal, sbIn[1] ?? 0];
  const Hs = [];
  for (let k = 0; k < NS; k++) Hs.push((o.heights?.[k]) ?? (k === 0 ? clamp(side0 * 0.9, 2.8, 5.2) : Hs[k - 1] * 0.86) * (1 + (rng.random() - 0.5) * 0.02));
  const r0 = o.columnRadius ?? clamp(Hs[0] / 20, 0.12, 0.3);
  const waist = o.waist !== false;
  const bal = { pattern: 'wan', style: 'xunzhang', frame: colColor === 'green' ? 'green' : 'red', lattice: colColor === 'green' ? 'red' : 'green', ...(o.balcony || {}) };
  const upG = o.upperGallery ?? 0;
  const seats = o.seats ?? (lower === 'open');
  const spec = tileSpec(o.tiles || 'grey');
  const beastN = o.beasts ?? (spec.field === 'grey' && dg === 'none' ? 0 : BEASTS[dg] ?? 3);
  const leafRect = atlasRect('leaf', (o.lattice === 'green' ? 4 : 0) + (o.leafPattern ?? Math.floor(rng.random() * 4)), 2);
  const doorsOf = (k) => {
    const base = k === 0 ? { front: 'doors', back: 'windows', sides: 'windows' } : { front: 'doors', back: 'windows', sides: 'windows' };
    const d = Array.isArray(o.doors) ? o.doors[k] : (k === 0 ? o.doors : null);
    return { ...base, ...(d || {}) };
  };
  // 顶点 k 的方位角：(k+0.5)·2π/N（自 +z 起算），使边 N-1 正对 +z；边 i 的中心角 = (i+1)·2π/N
  const vert = (R, k) => { const a = ((k + 0.5) * 2 * PI) / N; return [R * Math.sin(a), R * Math.cos(a), a]; };
  const edgeRot = (i) => new THREE.Matrix4().makeRotationY(((i + 1) * 2 * PI) / N);
  const isFrontEdge = (i) => i === N - 1;
  const isBackEdge = (i) => N % 2 === 0 ? i === N / 2 - 1 : false;
  /** 标准边构件：fnFront(sk) / fnOther(sk) 各生成一次，旋转并入 N 条边 */
  const perEdge = (fn) => {
    const cache = new Map();
    for (let i = 0; i < N; i++) {
      const role = isFrontEdge(i) ? 'front' : isBackEdge(i) ? 'back' : 'side';
      if (!cache.has(role)) { const sk = new Kit('edge', { tileKey: kit.tileKey }); fn(sk, role); cache.set(role, sk); }
      kit.absorb(cache.get(role), edgeRot(i));
    }
  };
  const prof = (d, Rr, k0, k1, p) => { const t = clamp(d / Rr, 0, 1.2); return d * (k0 + (k1 - k0) * Math.pow(t, p) / (p + 1)); };
  // ---------------- 台基（多边形，正面踏跺；可加石栏杆）
  const pf = { height: 0.6, material: 'bluestone', balustrade: false, steps: 'front', ...(o.platform || {}) };
  const y0 = pf.height;
  const plat = o.platformExtra ?? clamp(Hs[0] * 0.3, 0.8, 1.8);
  const apP = R0 * cos + plat, RP = apP / cos;
  const stKey = pf.material === 'marble' ? 'marble' : 'bluestone';
  if (y0 > 0.02) {
    const st = kit.mb(stKey);
    const outline = []; for (let k = 0; k < N; k++) { const [x, z] = vert(RP, k); outline.push([x, -z]); }
    st.push(); st.rotateX(-PI / 2);
    extrudeXY(st, outline, [], 0, y0, { aux: [0.1, 0.8, 0.3, 3.0 + Math.min(0.09, y0 / 10)] });
    st.pop();
    // 角柱石（近景）
    if (!far && det > 0.4) for (let k = 0; k < N; k++) {
      const [x, z, a] = vert(RP - 0.12, k);
      st.push(); st.translate(x, 0, z); st.rotateY(a);
      box(st, [-0.14, 0, -0.14], [0.14, y0 + 0.005, 0.14], { aux: [0.1, 0.8, 0.3, 0] });
      st.pop();
    }
    // 台面（方砖）
    const pv = kit.mb('paving');
    const ring = []; for (let k = 0; k < N; k++) ring.push(vert(RP - 0.02, k));
    for (let k = 1; k < N - 1; k++) pv.tri([ring[0][0], y0 + 0.004, ring[0][1]], [ring[k + 1][0], y0 + 0.004, ring[k + 1][1]], [ring[k][0], y0 + 0.004, ring[k][1]], null, [0, 0, 0, 0]);
    const nStep = Math.max(1, Math.round(y0 / 0.15)), rise = y0 / nStep, tr = 0.32, sw = Math.min(2 * RP * sin * 0.62, 3.2);
    const stepSides = pf.steps === 'none' ? [] : pf.steps === 'all' ? [...Array(N).keys()] : pf.steps === 'both' ? [N - 1, N % 2 === 0 ? N / 2 - 1 : -1].filter((i) => i >= 0) : [N - 1];
    for (const i of stepSides) {
      st.push(); st.apply(edgeRot(i));
      for (let j = 0; j < nStep; j++) box(st, [-sw / 2, y0 - (j + 1) * rise - 0.02, apP + j * tr - 0.02], [sw / 2, y0 - j * rise, apP + (j + 1) * tr], { aux: [0.05, 0.9, 0.1, 0], faces: { bottom: false } });
      // 垂带
      for (const sx of [-1, 1]) {
        const xa = sx * (sw / 2 + 0.2);
        const prof2 = [[apP, y0 + 0.02], [apP + nStep * tr, 0.18], [apP + nStep * tr, 0], [apP, 0]];
        st.push(); st.rotateY(-PI / 2);
        extrudeXY(st, prof2, [], xa - 0.2, xa + 0.2, { aux: [0.05, 0.9, 0.1, 0] });
        st.pop();
      }
      st.pop();
    }
    if (pf.balustrade) {
      for (let i = 0; i < N; i++) {
        const a = vert(RP - 0.15, i), b = vert(RP - 0.15, (i + 1) % N);
        if (stepSides.includes(i)) {
          // 踏跺处断开
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]), f = (L - sw - 0.6) / 2 / L;
          if (f > 0.08) {
            balustrade(kit, [[a[0], y0, a[1]], [lerp(a[0], b[0], f), y0, lerp(a[1], b[1], f)]], { matKey: stKey, detail: det, height: 0.85, lod });
            balustrade(kit, [[lerp(b[0], a[0], f), y0, lerp(b[1], a[1], f)], [b[0], y0, b[1]]], { matKey: stKey, detail: det, height: 0.85, lod });
          }
        } else balustrade(kit, [[a[0], y0, a[1]], [b[0], y0, b[1]]], { matKey: stKey, detail: det, height: 0.85, lod });
      }
    }
  }
  const slots = { plaque: [], lion: [], urn: [], lantern: [] };
  const floors = [y0];
  let yk = y0, inset = 0, roofInfo = null, firstEave = null, dk0 = null, topInfo = null;
  for (let k = 0; k < NS; k++) {
    inset += sb[k];
    const R = R0 - inset, ap = R * cos, L = 2 * R * sin;
    const Hk = Hs[k], r = r0 * (1 - 0.06 * k), isTop = k === NS - 1;
    const dgk = isTop || waist ? dg : 'none', big = dgk !== 'none';
    const yC = yk + Hk;
    // ---- 檐柱
    for (let i = 0; i < N; i++) { const [x, z] = vert(R, i); column(kit, x, z, yk, Hk, r, { color: colColor, detail: det, base: k === 0 }); }
    const dk = dk0 ?? (dgk === 'sandou' ? clamp(Hk / 60, 0.06, 0.1) : clamp(Math.max(Hk / 44, L / 62), 0.07, 0.13));
    if (big) dk0 = dk0 ?? dk;
    const bh1 = clamp(Hk * (big ? 0.11 : 0.085), 0.22, 0.6);
    const t = r * 1.5;
    let yPur, proj = 0, beamStack;
    let gInfo = null;
    if (big) gInfo = dougongGeometry(dgk, dk, 0, paint === 'hexi' ? 'G' : 'W', false, kit.close ? 'close' : det > 0.75 ? true : det < 0.6 ? 'lo' : false);
    // ---- 本层围护（金柱圈 / 走马廊）
    const e = k === 0 ? gal : upG;
    const eIn = Math.min(e, ap - 1.0);
    const Rin = R - (eIn > 0.3 ? eIn / cos : 0), apIn = Rin * cos, Lin = 2 * Rin * sin;
    const encl = !(k === 0 && lower === 'open');
    const dK = doorsOf(k);
    perEdge((sk, role) => {
      const ins = r * 0.85;
      const xa = -L / 2, xb = L / 2;
      // 额枋（两端斜接到角柱）
      if (big) {
        paintedBeam(sk, xa + ins, xb - ins, yC - bh1, yC, ap, t, paint, 0);
        paintedBeam(sk, xa + ins, xb - ins, yC - bh1 * 1.35, yC - bh1, ap, t * 0.4, paint, 1);
        paintedBeam(sk, xa + ins, xb - ins, yC - bh1 * 2.05, yC - bh1 * 1.35, ap, t * 0.85, paint, 2);
        box(sk.mb('painted'), [xa - r * 0.6, yC, ap - t * 0.55], [xb + r * 0.6, yC + bh1 * 0.38, ap + t * 0.55], { uv: () => atlasRect('swatch', 'blueG', 4) });
        beamStack = bh1 * 2.05;
      } else {
        const rp = clamp(r, 0.12, 0.3);
        paintedBeam(sk, xa - r * 0.3, xb + r * 0.3, yC, yC + rp * 1.6, ap, rp * 1.6, paint, 0);
        paintedBeam(sk, xa + ins, xb - ins, yC - bh1 * 0.6, yC, ap, t * 0.35, paint, 1);
        paintedBeam(sk, xa + ins, xb - ins, yC - bh1 * 1.6, yC - bh1 * 0.6, ap, t * 0.8, paint, 2);
        beamStack = bh1 * 1.6;
      }
      const yBB = yC - beamStack;
      if (det > 0.3 && !far) {
        const lq = Math.min(L * 0.2, 1.2), hq = Math.min(bh1 * 1.1, 0.6);
        queti(sk, xa + r * 0.9, yBB, ap, 1, lq, hq, r * 0.6, { swatch: paint === 'suzhi' ? 'greenW' : 'greenG' });
        queti(sk, xb - r * 0.9, yBB, ap, -1, lq, hq, r * 0.6, { swatch: paint === 'suzhi' ? 'greenW' : 'greenG' });
      }
      // 平身科斗拱 + 垫栱板 + 正心枋 / 挑檐枋
      if (big) {
        const yD0 = yC + bh1 * 0.38;
        const pb = sk.mb('painted');
        if (far) box(pb, [xa - gInfo.proj * sin, yD0, ap - 0.05], [xb + gInfo.proj * sin, yD0 + gInfo.height, ap + gInfo.proj], { uv: () => atlasRect('swatch', 'blueG', 4), faces: { top: false, bottom: false, back: false } });
        else {
          const n = Math.max(1, Math.round(L / (11 * dk)));
          for (let j = 1; j < n; j++) {
            const gi = dougongGeometry(dgk, dk, j % 2, paint === 'hexi' ? 'G' : 'W', false, kit.close ? 'close' : det > 0.75 ? true : det < 0.6 ? 'lo' : false);
            pb.push(); pb.translate(lerp(xa, xb, j / n), yD0, ap); pb.merge(gi.mb); pb.pop();
          }
          const yT = yD0 + gInfo.height;
          box(sk.mb('red'), [xa, yD0, ap - 0.04], [xb, yT - dk * 2, ap + 0.04], { aux: [0.4, 0, 0, 0] });
          const uvB = () => atlasRect('swatch', 'blueW', 4);
          const pj = gInfo.proj, ex2 = pj * sin / cos;
          box(pb, [xa, yT - dk * 2, ap - dk * 0.6], [xb, yT, ap + dk * 0.6], { uv: uvB });
          box(pb, [xa - ex2, yT - dk * 2.2, ap + pj - dk * 0.6], [xb + ex2, yT - dk * 0.2, ap + pj + dk * 0.6], { uv: uvB });
        }
      }
      // 廊：挂落、坐凳、上层栏杆
      const openRing = (k === 0 && lower !== 'closed') || (k > 0 && eIn > 0.3);
      const entry = role === 'front' || (role === 'back' && k === 0 && lower === 'open');
      if (openRing) {
        const xa2 = xa + r * 0.9, xb2 = xb - r * 0.9;
        if (o.guaLuo !== false && det > 0.2) guaLuo(sk, xa2, xb2, yBB, ap, { h: clamp(Hk * 0.1, 0.28, 0.42), pattern: o.guaLuoPattern || 'bujin', color: 'green', accent: 'gold', detail: det, lod });
        if (k === 0 && seats && !entry) zuoDeng(sk, xa2, xb2, yk, ap, { inward: -1, color: 'green', top: colColor === 'green' ? 'green' : 'red', detail: det, lod });
        if (k > 0 && !entry) woodRailing(sk, [[xa2, yk, ap], [xb2, yk, ap]], { ...bal, endPosts: false, detail: det, lod });
      }
      // 门窗（围护圈）
      if (encl) {
        const facTop = eIn > 0.3 ? yC - 0.5 : yBB;
        const kind = role === 'front' ? dK.front : role === 'back' ? dK.back : dK.sides;
        fillBay(sk, { xa: -Lin / 2 + (eIn > 0.3 ? r * 0.3 : 0), xb: Lin / 2 - (eIn > 0.3 ? r * 0.3 : 0), z: apIn, y0: yk, y1: facTop, kind: kind === 'mixed' ? (role === 'front' ? 'doors' : 'windows') : kind, isMid: role === 'front', facing: 1, leafRect, rng, r, det });
        if (eIn > 0.3) {
          // 金柱圈额枋 + 门上走马板 + 穿插枋 + 廊顶
          paintedBeam(sk, -Lin / 2, Lin / 2, yC - 0.5, yC - 0.05, apIn, r * 1.3, paint, 2);
          box(sk.mb('red'), [-Lin / 2, facTop, apIn - 0.03], [Lin / 2, yC - 0.5, apIn + 0.03], { aux: [0.3, 0, 0, 0] });
          const yc = yC - 0.02;
          sk.mb('dark').quad([-Lin / 2, yc, apIn], [-L / 2, yc, ap], [L / 2, yc, ap], [Lin / 2, yc, apIn], null, [0.6, 0, 0, 0]);
          sk.mb('dark').quad([-Lin / 2, yc, apIn], [Lin / 2, yc, apIn], [L / 2, yc, ap], [-L / 2, yc, ap], null, [0.6, 0, 0, 0]);
        }
      }
      if (!encl || eIn <= 0.3) {
        // 室内 / 敞厅天花：本边对应的三角形
        const yc = yC - 0.04;
        sk.mb('dark').quad([0, yc, 0], [-L / 2, yc, ap], [L / 2, yc, ap], [0, yc, 0], null, [0.5, 0, 0, 0]);
      } else {
        const yc = yC - 0.04;
        sk.mb('dark').quad([0, yc, 0], [-Lin / 2, yc, apIn], [Lin / 2, yc, apIn], [0, yc, 0], null, [0.5, 0, 0, 0]);
      }
    });
    // 金柱（内圈）
    if (eIn > 0.3) for (let i = 0; i < N; i++) { const [x, z] = vert(Rin, i); column(kit, x, z, yk, Hk, r * 0.96, { color: colColor, detail: det, base: k === 0 }); }
    // 角科斗拱：沿角平分线 + 两向
    if (big) {
      const yD0 = yC + bh1 * 0.38;
      if (!far) {
        const pb = kit.mb('painted');
        for (let i = 0; i < N; i++) {
          const [x, z, a] = vert(R, i);
          for (const [da, pal] of [[0, 0], [PI / N, 1], [-PI / N, 1]]) {
            const gi = dougongGeometry(dgk, dk, pal, paint === 'hexi' ? 'G' : 'W', false, kit.close ? 'close' : det > 0.75 ? true : det < 0.6 ? 'lo' : false);
            pb.push(); pb.translate(x, yD0, z); pb.rotateY(a + da); pb.merge(gi.mb); pb.pop();
          }
        }
      }
      yPur = yD0 + gInfo.height; proj = gInfo.proj;
    } else yPur = yC + clamp(r, 0.12, 0.3) * 1.6;
    void beamStack;
    const T = 0.15;
    if (isTop) {
      // ---- 顶层攒尖
      const ovh = clamp(Hk * 0.3, 0.9, 1.7) * (big ? 1.1 : 1);
      const A = ap + proj + ovh;
      const k0 = 0.45, k1 = o.k1 ?? 1.35, p = 2.0;
      const yEave = yPur + T - prof(ovh + proj * 0.5, A, k0, k1, p);
      const tileSp = clamp(L / 18, 0.18, 0.27);
      roofInfo = buildRoof(kit, { type: 'cuanjian', sides: N, apothem: A, yEave, k0, k1, p, lift: clamp(L * 0.1, 0.3, 0.7) * (0.9 + 0.2 * rng.random()), out: clamp(L * 0.09, 0.3, 0.6), tileSp, tileR: tileSp * 0.3, ridgeH: clamp(L * 0.08, 0.3, 0.6), beasts: Math.min(beastN, 5), edgeW: spec.edge !== spec.field ? 0.7 : 0, soffit: A, thick: T, finial: o.finial || 'gold', finialH: o.finialH, detail: det, lod, rng });
      topInfo = { ap, apIn, eIn, yC, Lin };
      break;
    }
    // ---- 层间：腰檐 + 平坐
    const nextSb = sb[k + 1];
    const Rn = R - nextSb, apN = Rn * cos;
    const out = bal.out ?? (nextSb > 0.05 ? 0.12 : 0.9);
    const apF = (nextSb > 0.05 ? ap : apN) + out;   // 平坐楼板边心距
    let yNext, skirtTop = null;
    if (waist) {
      const ovhS = clamp(Hk * 0.26, 0.8, 1.5) * (big ? 1.1 : 1);
      const A = ap + proj + ovhS;
      const k0 = 0.42, k1 = 0.62, p = 1.3;
      const yEaveS = yPur + T - prof(ovhS + proj * 0.5, A, k0, k1, p);
      const skirtD = Math.max(0.6, A - apN + 0.1);
      const tileSp = clamp(L / 18, 0.18, 0.27);
      buildRoof(kit, { type: 'cuanjian', sides: N, apothem: A, skirtD, yEave: yEaveS, k0, k1, p, lift: clamp(L * 0.08, 0.25, 0.55) * (0.9 + 0.2 * rng.random()), out: clamp(L * 0.07, 0.25, 0.5), tileSp, tileR: tileSp * 0.3, ridgeH: clamp(L * 0.06, 0.28, 0.5), beasts: Math.max(0, Math.min(beastN, 5) - 2), edgeW: spec.edge !== spec.field ? 0.7 : 0, soffit: ovhS + proj + 0.25, thick: T, detail: det, lod, rng });
      skirtTop = yEaveS + prof(skirtD, A, k0, k1, p);
      yNext = skirtTop + (o.pingzuoH ?? 0.3) + 0.2;
      if (!firstEave) firstEave = yEaveS;
      // 腰檐面在边心距 d 处的高
      const skirtAt = (apX) => yEaveS + prof(clamp(A - apX, 0, skirtD), A, k0, k1, p);
      // 平坐下：退进的走马板 + 托木；承重枋
      const rec = 0.32;
      const yRB = skirtAt(apF - rec) - 0.06;
      perEdge((sk) => {
        const Lf = 2 * (apF - rec) * sin / cos;
        box(sk.mb('red'), [-Lf / 2, Math.min(yRB, yNext - 0.35), apF - rec - 0.05], [Lf / 2, yNext - 0.28, apF - rec + 0.05], { aux: [0.3, 0.2, 0, 0], faces: { back: false, bottom: false } });
        if (far) return;
        const pb = sk.mb('painted');
        const uvT = atlasRect('swatch', 'blueW', 3), uvT2 = atlasRect('swatch', 'greenG', 3);
        pingzuoBrackets(pb, -Lf / 2 * 0.94, Lf / 2 * 0.94, apF - rec + 0.05, apF + 0.02, yNext - 0.3, Math.max(yRB, skirtAt(apF - rec * 0.3)) + 0.02, det, far, [uvT, uvT2]);
      });
    } else yNext = yPur + 0.28;
    // 楼板（多边形板）+ 楼面
    {
      const RF = apF / cos;
      const wood = kit.mb('wood'), pv = kit.mb('paving');
      const ring = []; for (let i = 0; i < N; i++) ring.push(vert(RF, i));
      const ringB = ring.map(([x, z]) => [x, z]);
      for (let i = 1; i < N - 1; i++) {
        pv.tri([ring[0][0], yNext + 0.004, ring[0][1]], [ring[i + 1][0], yNext + 0.004, ring[i + 1][1]], [ring[i][0], yNext + 0.004, ring[i][1]], null, [0, 0, 0, 0]);
        if (!waist) wood.tri([ringB[0][0], yNext - 0.2, ringB[0][1]], [ringB[i][0], yNext - 0.2, ringB[i][1]], [ringB[i + 1][0], yNext - 0.2, ringB[i + 1][1]], null, [0.1, 0.4, 0, 0]);
      }
      // 滴珠板（彩画挂檐板，下沿如意齿）
      const fasH = waist ? 0.3 : 0.42;
      perEdge((sk) => {
        const Lf = 2 * apF * sin / cos;
        const pb = sk.mb('painted');
        const uvF = atlasRect('swatch', 'greenW', 3);
        box(sk.mb('wood'), [-Lf / 2, yNext - 0.2, apF - 0.3], [Lf / 2, yNext, apF], { aux: [0.1, 0.4, 0, 0], faces: { back: false, bottom: !waist } });
        dizhuBoard(pb, -Lf / 2 - 0.02, Lf / 2 + 0.02, yNext - fasH, yNext - 0.02, apF, 0.04, 0);
        void uvF;
        if (det > 0.4 && !far) {
          const n = Math.max(2, Math.round(Lf / 0.32));
          for (let j = 0; j < n; j++) { const xc = lerp(-Lf / 2, Lf / 2, (j + 0.5) / n); box(pb, [xc - 0.08, yNext - fasH - 0.08, apF + 0.005], [xc + 0.08, yNext - fasH, apF + 0.035], { uv: () => uvF }); }
        }
      });
      // 平坐栏杆（闭合多边形）
      const RR = (apF - 0.07) / cos;
      const pts = []; for (let i = 0; i < N; i++) { const [x, z] = vert(RR, i); pts.push([x, yNext, z]); }
      woodRailing(kit, pts, { ...bal, closed: true, detail: det, lod });
    }
    floors.push(yNext);
    yk = yNext;
  }
  // ---- 匾额（顶层正面）
  if (o.plaque !== false && topInfo) {
    const Lw = 2 * (topInfo.eIn > 0.3 ? topInfo.apIn : topInfo.ap) * sin / cos;
    const pw = Math.min(Lw * 0.5, 2.2), ph = pw * 0.36;
    const zq = (topInfo.eIn > 0.3 ? topInfo.apIn : topInfo.ap) + 0.14;
    const yq = topInfo.yC - (topInfo.eIn > 0.3 ? 0.5 : 0.6) - ph / 2 - 0.12;
    box(kit.mb('painted'), [-pw / 2, yq - ph / 2, zq], [pw / 2, yq + ph / 2, zq + 0.08], { uv: (fi) => (fi === 0 ? atlasRect('plaque') : atlasRect('swatch', 'gold', 4)) });
    slots.plaque.push({ pos: [0, yq, zq + 0.09], facing: 0, size: [pw, ph] });
  }
  const front = apP + Math.ceil(y0 / 0.15) * 0.32;
  slots.lion.push({ pos: [-(side0 * 0.4 + 1.0), 0, front + 1.2], facing: 0 }, { pos: [side0 * 0.4 + 1.0, 0, front + 1.2], facing: 0 });
  for (const s of [-1, 1]) slots.lantern.push({ pos: [s * side0 / 2, (firstEave ?? roofInfo.yEave) - 0.6, R0 * cos + 0.6], facing: 0 });
  const g = kit.finalize();
  const rf = RP + 0.3;
  g.userData.footprint = { r: rf, hw: rf, hd: rf + (y0 > 0.05 ? Math.ceil(y0 / 0.15) * 0.32 : 0) };
  g.userData.eaveY = roofInfo.yEave;
  g.userData.ridgeY = roofInfo.yRidge;
  g.userData.height = (roofInfo.top ?? roofInfo.yRidge) + 0.3;
  g.userData.floors = floors;
  g.userData.slots = slots;
  g.userData.kind = 'tower';
  return g;
}
