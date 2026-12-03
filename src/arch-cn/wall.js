// 中式木构库：墙（宫墙红墙黄瓦、青砖墙、粉墙、虎皮石墙），带墙帽瓦顶、下碱，可开月洞门、门洞、漏窗。
import * as THREE from 'three';
import { Kit } from './kit.js';
import { box, extrudeXY, sweep, clamp, lerp } from './geom.js';
import { atlasRect } from '../materials/painted.js';
import { asRng, buildHall } from './hall.js';
import { PI } from './parts.js';

const STYLE = {
  red: { body: 'redwall', base: 'brick', cap: 'tile:yellow:yellow', h: 4.2, t: 1.0 },
  grey: { body: 'brick', base: 'brick', cap: 'tile:grey:grey', h: 3.0, t: 0.55 },
  white: { body: 'whitewall', base: 'brick', cap: 'tile:grey:grey', h: 3.0, t: 0.45 },
  tiger: { body: 'tiger', base: 'tiger', cap: 'tile:grey:grey', h: 2.6, t: 0.6 },
};

/**
 * @param {Array<[x,z]|[x,y,z]>} points 墙中线折线（三元组 y = 地坪高）
 * @param {object} o
 *   style: 'red'|'grey'|'white'|'tiger'；height；thickness；capTiles: 覆盖墙帽釉色（如 'green'）
 *   openings: [{ seg: 段号(默认 0), at: 距段起点(米), type: 'moon'|'door'|'window', width, height, r }]
 *   detail；lod（'far'：墙帽不出筒瓦垄实体，第 5 轮）；rng
 * @returns {THREE.Group} userData.footprint = { path, width }
 */
export function buildWall(points, o = {}) {
  const S = STYLE[o.style || 'grey'] || STYLE.grey;
  const det = o.detail ?? 1;
  void asRng(o.rng ?? o.seed, 'wall');
  const kit = new Kit(o.name || 'wall', {});
  const P = points.map((p) => (p.length === 3 ? p : [p[0], 0, p[1]]));
  const H = o.height ?? S.h, t = o.thickness ?? S.t;
  const capKey = o.capTiles ? `tile:${o.capTiles}:${o.capTiles}` : S.cap;
  const baseH = Math.min(1.0, H * 0.3);
  for (let i = 0; i < P.length - 1; i++) {
    const A = P[i], B = P[i + 1];
    const dx = B[0] - A[0], dz = B[2] - A[2];
    const L = Math.hypot(dx, dz);
    if (L < 0.1) continue;
    const ang = Math.atan2(-dz, dx);
    const M = new THREE.Matrix4().makeTranslation(A[0], A[1], A[2]).multiply(new THREE.Matrix4().makeRotationY(ang));
    const sub = new Kit('seg', {});
    const first = i === 0, last = i === P.length - 2;
    const e0 = first ? 0 : t / 2, e1 = last ? 0 : t / 2;
    const ops = (o.openings || []).filter((op) => (op.seg ?? 0) === i).sort((a, b) => a.at - b.at);
    // 墙身：轮廓在 (x, y) 平面，沿 z 挤出（厚 t），洞口作为孔/缺口
    const holesBody = [];
    const outline = [[-e0, 0], [L + e1, 0], [L + e1, H], [-e0, H]];
    const doorCuts = [];
    for (const op of ops) {
      if (op.type === 'moon') {
        const r = op.r ?? Math.min(1.1, H * 0.38), cy = r + 0.05;
        const hole = []; for (let k = 0; k < 40; k++) { const a = (k / 40) * PI * 2; hole.push([op.at + Math.cos(a) * r, cy + 0.02 + Math.sin(a) * r]); }
        // 月洞门贴地：用缺口实现——底部开口宽度为圆在 y=0.02 处的弦
        doorCuts.push({ kind: 'moon', at: op.at, r, cy });
      } else if (op.type === 'door') {
        doorCuts.push({ kind: 'door', at: op.at, w: op.width ?? 1.6, h: op.height ?? Math.min(2.6, H * 0.75) });
      } else if (op.type === 'window') {
        const ww = op.width ?? 0.9, wh = op.height ?? 0.9, cy = op.y ?? H * 0.55;
        const shape = op.shape || 'square';
        const hole = [];
        if (shape === 'round') for (let k = 0; k < 24; k++) { const a = (k / 24) * PI * 2; hole.push([op.at + Math.cos(a) * ww / 2, cy + Math.sin(a) * wh / 2]); }
        else hole.push([op.at - ww / 2, cy - wh / 2], [op.at + ww / 2, cy - wh / 2], [op.at + ww / 2, cy + wh / 2], [op.at - ww / 2, cy + wh / 2]);
        holesBody.push(hole);
        // 漏窗花格（贴图板）
        const pr = atlasRect('railing', 0, 2);
        box(sub.mb('painted'), [op.at - ww / 2, cy - wh / 2, -0.02], [op.at + ww / 2, cy + wh / 2, 0.02], { uv: (fi) => (fi <= 1 ? pr : atlasRect('swatch', 'dark', 4)) });
      }
    }
    // 把门洞做成轮廓上的缺口
    let outl = outline;
    if (doorCuts.length) {
      outl = [[-e0, 0]];
      for (const c of doorCuts) {
        if (c.kind === 'door') { outl.push([c.at - c.w / 2, 0], [c.at - c.w / 2, c.h], [c.at + c.w / 2, c.h], [c.at + c.w / 2, 0]); }
        else {
          const half = Math.sqrt(Math.max(0, c.r * c.r - c.cy * c.cy)) * 0.98;
          const a0 = Math.atan2(-c.cy, -half), a1 = Math.atan2(-c.cy, half);
          outl.push([c.at - half, 0]);
          const n = 36;
          // 从左下沿圆周逆时针上去再到右下（顺时针方向绕过圆顶）
          let s0 = a0; let s1 = a1; if (s1 > s0) s1 -= 2 * PI;
          for (let k = 0; k <= n; k++) { const a = lerp(s0, s1, k / n); outl.push([c.at + Math.cos(a) * c.r, c.cy + Math.sin(a) * c.r]); }
          outl.push([c.at + half, 0]);
        }
      }
      outl.push([L + e1, 0], [L + e1, H], [-e0, H]);
    }
    // 下碱与上身分开材质：先整体用 body，再在下碱高度内贴一层 base 外皮（厚度 +0.02）
    const body = sub.mb(S.body);
    extrudeXY(body, outl, holesBody, -t / 2, t / 2, { aux: [0, 0.2, 0, 0], skipEdge: (p, q) => p[1] === 0 && q[1] === 0 });
    if (S.base !== S.body) {
      const base = sub.mb(S.base);
      // 下碱外皮：按缺口分段
      const xsplit = [[-e0, L + e1]];
      for (const c of doorCuts) {
        const half = c.kind === 'door' ? c.w / 2 : Math.sqrt(Math.max(0, c.r * c.r - (c.cy - Math.min(baseH, c.cy)) ** 2));
        const last2 = xsplit.pop();
        xsplit.push([last2[0], c.at - half], [c.at + half, last2[1]]);
      }
      for (const [x0, x1] of xsplit) if (x1 - x0 > 0.05) box(base, [x0 - 0.02, 0, -t / 2 - 0.025], [x1 + 0.02, baseH, t / 2 + 0.025], { aux: [0, 0.3, 0, 0], faces: { bottom: false } });
    }
    // 墙帽：两坡瓦顶（板瓦底面 + 少量筒瓦垄）+ 脊
    const cap = sub.mb(capKey);
    const ov = 0.18, ch = Math.max(0.28, t * 0.45);
    const zE = t / 2 + ov;
    const x0 = -e0 - (first ? ov * 0.5 : 0), x1 = L + e1 + (last ? ov * 0.5 : 0);
    // 檐口砖（冰盘檐）
    box(sub.mb('brick'), [x0, H - 0.02, -t / 2 - 0.08], [x1, H + 0.12, t / 2 + 0.08], { aux: [0.1, 0.5, 0, 0] });
    const sp = 0.2;
    for (const s of [-1, 1]) {
      const pE = [0, H + 0.1, s * zE], pR = [0, H + 0.12 + ch, 0];
      const slopeLen = Math.hypot(zE, ch);
      const q = s > 0 ? [[x0, pE[1], pE[2]], [x1, pE[1], pE[2]], [x1, pR[1], 0], [x0, pR[1], 0]] : [[x1, pE[1], pE[2]], [x0, pE[1], pE[2]], [x0, pR[1], 0], [x1, pR[1], 0]];
      const uv = s > 0 ? [[x0 / sp, slopeLen], [x1 / sp, slopeLen], [x1 / sp, 0], [x0 / sp, 0]] : [[x1 / sp, slopeLen], [x0 / sp, slopeLen], [x0 / sp, 0], [x1 / sp, 0]];
      cap.quad(q[0], q[1], q[2], q[3], uv, [0, 0, 0, 0]);
      // 檐下封面
      cap.quad(s > 0 ? [x1, pE[1] - 0.06, pE[2]] : [x0, pE[1] - 0.06, pE[2]], s > 0 ? [x0, pE[1] - 0.06, pE[2]] : [x1, pE[1] - 0.06, pE[2]], s > 0 ? [x0, H, s * (t / 2 + 0.08)] : [x1, H, s * (t / 2 + 0.08)], s > 0 ? [x1, H, s * (t / 2 + 0.08)] : [x0, H, s * (t / 2 + 0.08)], null, [0.5, 0, 0, 0]);
      // 筒瓦垄（近景）
      if (det > 0.4 && o.lod !== 'far') { // 第 5 轮：lod far 去掉筒瓦垄实体（瓦面着色器仍画瓦垄）
        const n = Math.floor((x1 - x0) / sp);
        const k0 = Math.ceil((x0 + 0.06) / sp);
        for (let k = 0; k <= n; k++) {
          const x = (k0 + k) * sp;
          if (x > x1 - 0.06) break;
          sweep(cap, [[x, pE[1] + 0.01, pE[2]], [x, pR[1] + 0.01, 0]], [[0.045, 0], [0.032, 0.035], [0, 0.05], [-0.032, 0.035], [-0.045, 0]], { closed: false, up: [0, 1, 0], aux: [0, 0, 0, 1] });
        }
      }
      // 山面封口
      for (const xx of [x0, x1]) {
        const sg = xx === x0 ? -1 : 1;
        const tri = [[xx, pE[1] - 0.06, s * zE], [xx, pR[1], 0], [xx, pE[1], s * zE]];
        if (sg * s > 0) cap.tri(tri[0], tri[2], tri[1], null, [0.3, 0, 0, 0]); else cap.tri(tri[0], tri[1], tri[2], null, [0.3, 0, 0, 0]);
      }
    }
    // 脊
    sweep(cap, [[x0, H + 0.1 + ch, 0], [x1, H + 0.1 + ch, 0]], [[-0.14, -0.06], [0.14, -0.06], [0.14, 0.14], [0.08, 0.2], [-0.08, 0.2], [-0.14, 0.14]], { up: [0, 1, 0], caps: true, aux: [0.1, 0.3, 0, 2] });
    // 月洞门门框（青砖细边）
    for (const c of doorCuts) {
      if (c.kind !== 'moon') continue;
      const ring = [];
      for (let k = 0; k <= 48; k++) { const a = -PI / 2 + 0.25 + (k / 48) * (2 * PI - 0.5); ring.push([c.at + Math.cos(a) * (c.r + 0.06), c.cy + Math.sin(a) * (c.r + 0.06), 0]); }
      for (const s of [-1, 1]) {
        const pts = ring.map(([x, y]) => [x, y, s * (t / 2 + 0.03)]);
        sweep(sub.mb('brick'), pts, [[-0.07, -0.03], [0.07, -0.03], [0.07, 0.03], [-0.07, 0.03]], { up: [0, 0, 1], caps: true, aux: [0.1, 0.5, 0, 0] });
      }
    }
    kit.absorb(sub, M);
  }
  const g = kit.finalize();
  g.userData.footprint = { path: P.map((p) => [p[0], p[2]]), width: t + 0.4 };
  g.userData.kind = 'wall';
  void clamp;
  return g;
}

// ==================================================================================== 园墙（第 4 轮）
/**
 * 园墙：沿很长的折线（数公里）随地形起伏的虎皮石墙 / 灰砖墙，墙顶青砖冰盘檐 + 两坡布瓦墙帽 + 清水脊，可在指定位置开门并建门楼。
 * 几何直接写世界坐标（Group 不动），按 chunk 米分块成多个子 Group，便于视锥 / 阴影剔除。
 * 每 5 m 一段约 26 个三角形（9 km 园墙约 5 万）；瓦垄由瓦面着色器画，不出筒瓦实体。
 * @param {Array<[x,y,z]>} points 墙中线（y = 该点地坪高）
 * @param {object} o
 *   style: 'tiger'（虎皮石，默认）| 'grey'（青砖）| 'white'（粉墙，青砖下碱）
 *   height 3.6；thickness 0.9（墙底，墙顶收分到 0.85 倍）；capTiles 'grey'
 *   gates: [{ at: 沿线距离(m), bays?: [明间, 次间], tiles?, name?, heading?（罗盘角，默认朝折线左侧法线）, detail?, lod? }] 门楼（三开间歇山门殿，实榻大门）
 *   gaps: [[s0, s1], …] 额外断开的区间（沿线距离）；skip(x, z) → true 时该段不建
 *   chunk: 分块长度（默认 250 m）；step: 采样步长（默认 5 m，平地可 10 m）；detail；lod；rng
 * @returns {THREE.Group} children = 墙块 Group（name 'gardenwall-<i>'）与门楼 Group；
 *   userData: { length, gates: [{ pos:[x,y,z], heading, group }], path: [[x,z]…], triangles }
 */
export function buildGardenWall(points, o = {}) {
  const det = o.detail ?? 1, far = o.lod === 'far';
  const style = o.style || 'tiger';
  const H = o.height ?? 3.6, tB = o.thickness ?? 0.9, tT = tB * 0.85;
  const bodyKey = style === 'grey' ? 'brick' : style === 'white' ? 'whitewall' : 'tiger';
  const capKey = `tile:${o.capTiles || 'grey'}:${o.capTiles || 'grey'}`;
  const chunkLen = o.chunk ?? 250;
  const P = points;
  // 沿线累计距离
  const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
  const total = S[S.length - 1];
  const at = (s) => {
    let i = 1; while (i < P.length - 1 && S[i] < s) i++;
    const t = clamp((s - S[i - 1]) / Math.max(1e-6, S[i] - S[i - 1]), 0, 1);
    return { p: [lerp(P[i - 1][0], P[i][0], t), lerp(P[i - 1][1], P[i][1], t), lerp(P[i - 1][2], P[i][2], t)], dir: [P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]] };
  };
  // ---- 门楼
  const out = new THREE.Group(); out.name = o.name || 'gardenwall';
  const gaps = (o.gaps || []).map((g) => g.slice());
  const gates = [];
  let tris = 0;
  for (const G of o.gates || []) {
    const { p, dir } = at(G.at);
    const L = Math.hypot(dir[0], dir[1]) || 1;
    const tx = dir[0] / L, tz = dir[1] / L;
    // 正面朝左侧法线 (−tz, tx)：罗盘角 = atan2(nx, −nz)
    const nx = -tz, nz = tx;
    const heading = G.heading ?? ((Math.atan2(nx, -nz) * 180) / PI + 360) % 360;
    const bays = G.bays || [4.0, 3.2];
    const g = buildHall({
      name: G.name || '园门', bays, depth: G.depth ?? 6.2, columnHeight: G.columnHeight ?? 3.9, porch: 0, roof: G.roof || 'xieshan',
      tiles: G.tiles || 'grey', dougong: 'none', painting: G.painting || 'xuanzi',
      platform: { height: 0.6, material: 'bluestone', steps: 'both' }, doors: { front: 'gate', back: 'open', sides: 'wall' },
      plaque: true, rng: o.rng ?? 'gardengate', detail: G.detail ?? (far ? Math.min(det, 0.4) : det), lod: G.lod ?? o.lod,
    });
    g.position.set(p[0], p[1], p[2]);
    g.rotation.y = (-heading * PI) / 180 + PI;   // 与 layout.headingToRotY 同式：heading 180 → 0
    g.userData.gateHeading = heading;
    const hw = (g.userData.footprint?.w ?? bays.reduce((a, b) => a + 2 * b, -bays[0])) / 2 + 0.35;
    gaps.push([G.at - hw, G.at + hw]);
    out.add(g); tris += g.userData.triangles || 0;
    gates.push({ pos: p, heading, group: g });
  }
  const inGap = (s) => gaps.some(([a, b]) => s > a && s < b);
  // ---- 墙体：连续段（run）按缺口与 skip 切分
  const runs = [];
  let cur = null;
  // 采样：约 5 m 一点，外加折线原有顶点与缺口端点（门楼山墙处精确收头）
  const ss = new Set();
  const nStep = Math.max(1, Math.ceil(total / (o.step ?? 5)));
  for (let k = 0; k <= nStep; k++) ss.add(+((k / nStep) * total).toFixed(3));
  for (const v of S) ss.add(+v.toFixed(3));
  for (const [a, b] of gaps) { if (a > 0 && a < total) ss.add(+a.toFixed(3)); if (b > 0 && b < total) ss.add(+b.toFixed(3)); }
  const sl = [...ss].sort((a, b) => a - b).filter((v, i, arr) => i === 0 || v - arr[i - 1] > 0.05);
  for (let k = 0; k < sl.length; k++) {
    const s = sl[k];
    const { p } = at(s);
    const last = k === sl.length - 1;
    const sMid = last ? s : (s + sl[k + 1]) / 2;
    const ok = !last && !inGap(sMid) && !(o.skip && o.skip(at(sMid).p[0], at(sMid).p[2]));
    if (!cur) { if (ok) cur = [[...p, s]]; continue; }
    cur.push([...p, s]);
    if (!ok) { if (cur.length > 1) runs.push(cur); cur = null; }
  }
  if (cur && cur.length > 1) runs.push(cur);
  const kits = new Map();
  const kitOf = (s) => { const c = Math.floor(s / chunkLen); if (!kits.has(c)) kits.set(c, new Kit(`gardenwall-${c}`)); return kits.get(c); };
  const sp = 0.21;   // 瓦垄间距（墙帽 uv.x）
  const ch = 0.42, ov = 0.26;
  for (const R of runs) {
    const n = R.length;
    // 每点水平切向 / 法向（折线角平分）
    const T = [];
    for (let i = 0; i < n; i++) {
      const a = R[Math.max(0, i - 1)], b = R[Math.min(n - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
      T.push([dx / l, dz / l]);
    }
    const off = (i, w, y) => [R[i][0] - T[i][1] * w, y, R[i][2] + T[i][0] * w];   // w > 0 → 左侧法线 (−tz, tx)
    for (let i = 0; i < n - 1; i++) {
      const kit = kitOf((R[i][3] + R[i + 1][3]) / 2);
      const body = kit.mb(bodyKey), brick = kit.mb('brick'), cap = kit.mb(capKey);
      const ya = R[i][1], yb = R[i + 1][1];
      const auxA = [0, 0.2, ya, 0], auxB = [0, 0.2, yb, 0];
      for (const sd of [1, -1]) {
        const q = (i0, i1, w0, w1, y0a, y0b, y1a, y1b, mb, aux) => {
          // sd>0：左侧面，顺序 i→i+1 底、i+1→i 顶；sd<0 反序
          const A0 = off(i0, sd * w0, y0a), A1 = off(i1, sd * w0, y0b), B1 = off(i1, sd * w1, y1b), B0 = off(i0, sd * w1, y1a);
          if (sd < 0) mb.quad(A0, B0, B1, A1, null, aux); else mb.quad(A0, A1, B1, B0, null, aux);
        };
        // 墙身（埋入地下 0.4，收分）
        q(i, i + 1, tB / 2, tT / 2, ya - 0.4, yb - 0.4, ya + H, yb + H, body, auxA);
        if (style === 'white') q(i, i + 1, tB / 2 + 0.03, tB / 2 + 0.03, ya - 0.4, yb - 0.4, ya + 1.0, yb + 1.0, brick, auxA);
        // 冰盘檐（青砖两层出挑）
        q(i, i + 1, tT / 2 + 0.07, tT / 2 + 0.07, ya + H - 0.02, yb + H - 0.02, ya + H + 0.16, yb + H + 0.16, brick, [0.1, 0.5, 0, 0]);
        // 墙帽坡面（uv.x = 瓦垄，uv.y = 坡长）
        const yE = H + 0.14, yR = H + 0.14 + ch, wE = tT / 2 + ov;
        const sl = Math.hypot(wE, ch);
        const u0 = R[i][3] / sp, u1 = R[i + 1][3] / sp;
        const E0 = off(i, sd * wE, ya + yE), E1 = off(i + 1, sd * wE, yb + yE), K1 = off(i + 1, 0, yb + yR), K0 = off(i, 0, ya + yR);
        if (sd > 0) cap.quad(E0, E1, K1, K0, [[u0, sl], [u1, sl], [u1, 0], [u0, 0]], [0, 0, 0, 0]);
        else cap.quad(E1, E0, K0, K1, [[u1, sl], [u0, sl], [u0, 0], [u1, 0]], [0, 0, 0, 0]);
        // 檐下封面（瓦口到冰盘檐）
        const D0 = off(i, sd * (tT / 2 + 0.07), ya + H + 0.16), D1 = off(i + 1, sd * (tT / 2 + 0.07), yb + H + 0.16);
        const F0 = off(i, sd * wE, ya + yE - 0.05), F1 = off(i + 1, sd * wE, yb + yE - 0.05);
        if (sd > 0) cap.quad(F1, F0, D0, D1, null, [0.5, 0, 0, 0]); else cap.quad(F0, F1, D1, D0, null, [0.5, 0, 0, 0]);
        if (!far && det > 0.5) {
          // 勾头滴水一线（瓦口外沿的一道厚边）
          const G0 = off(i, sd * (wE + 0.03), ya + yE - 0.02), G1 = off(i + 1, sd * (wE + 0.03), yb + yE - 0.02);
          const G0b = off(i, sd * (wE + 0.03), ya + yE - 0.13), G1b = off(i + 1, sd * (wE + 0.03), yb + yE - 0.13);
          if (sd > 0) cap.quad(G0b, G1b, G1, G0, null, [0.2, 0, 0, 3]); else cap.quad(G1b, G0b, G0, G1, null, [0.2, 0, 0, 3]);
        }
      }
      // 清水脊（矩形截面 + 顶面）
      const yR = H + 0.14 + ch;
      const rw = 0.13, rh = 0.24;
      for (const sd of [1, -1]) {
        const A0 = off(i, sd * rw, ya + yR - 0.04), A1 = off(i + 1, sd * rw, yb + yR - 0.04), B1 = off(i + 1, sd * rw, yb + yR + rh), B0 = off(i, sd * rw, ya + yR + rh);
        if (sd > 0) cap.quad(A0, A1, B1, B0, [[u(R[i][3]), 0], [u(R[i + 1][3]), 0], [u(R[i + 1][3]), 1], [u(R[i][3]), 1]], [0.1, 0.3, 0, 2]);
        else cap.quad(A0, B0, B1, A1, [[u(R[i][3]), 0], [u(R[i][3]), 1], [u(R[i + 1][3]), 1], [u(R[i + 1][3]), 0]], [0.1, 0.3, 0, 2]);
      }
      cap.quad(off(i, rw, ya + yR + rh), off(i + 1, rw, yb + yR + rh), off(i + 1, -rw, yb + yR + rh), off(i, -rw, ya + yR + rh), [[u(R[i][3]), 0.5], [u(R[i + 1][3]), 0.5], [u(R[i + 1][3]), 0.6], [u(R[i][3]), 0.6]], [0.1, 0.3, 0, 2]);
      void auxB;
    }
    // 两端：墙身端面 + 墙帽山面封口
    for (const [i, sg] of [[0, -1], [n - 1, 1]]) {
      const kit = kitOf(R[i][3]);
      const body = kit.mb(bodyKey), cap = kit.mb(capKey);
      const y = R[i][1];
      const ex = T[i][0] * sg * 0.0, ez = T[i][1] * sg * 0.0;
      const p = (w, yy) => { const v = off(i, w, yy); return [v[0] + ex, v[1], v[2] + ez]; };
      const a = p(tB / 2, y - 0.4), b = p(-tB / 2, y - 0.4), c = p(-tT / 2, y + H), d = p(tT / 2, y + H);
      if (sg > 0) body.quad(a, b, c, d, null, [0, 0.2, y, 0]); else body.quad(b, a, d, c, null, [0, 0.2, y, 0]);
      const yE = y + H + 0.14, yR = y + H + 0.14 + ch, wE = tT / 2 + ov;
      const t0 = p(wE, yE - 0.05), t1 = p(-wE, yE - 0.05), t2 = p(0, yR + 0.2);
      if (sg > 0) cap.tri(t0, t1, t2, null, [0.3, 0, 0, 2]); else cap.tri(t1, t0, t2, null, [0.3, 0, 0, 2]);
    }
  }
  function u(s) { return s / 0.9; }
  for (const [, kit] of [...kits].sort((a, b) => a[0] - b[0])) {
    const g = kit.finalize();
    tris += g.userData.triangles;
    g.userData.kind = 'wall';
    out.add(g);
  }
  out.userData.length = total;
  out.userData.gates = gates;
  out.userData.path = P.map((p) => [p[0], p[2]]);
  out.userData.runs = runs.map((R) => R.map((p) => [p[0], p[2]]));
  out.userData.triangles = tris;
  out.userData.kind = 'gardenwall';
  out.userData.footprint = { path: P.map((p) => [p[0], p[2]]), width: tB + 0.6 };
  return out;
}

// ==================================================================================== 水关（第 5 轮）
/**
 * 水关：园墙跨河处的石砌券洞，墙身照常从券上越过，券洞里立铁栅（防人出入、过水）。
 * 几何直接写世界坐标。p0 / p1 = 两岸墙端 [x, y, z]（y = 岸顶地坪）。
 * o：height（墙高，自两岸较高者起算，默认 3.6）；thickness 0.9；waterY 0；bed（河底，默认 waterY − 1.6）；
 *   style 'tiger'|'grey'|'white'（上部墙身，与园墙一致）；capTiles（默认 'greyDark'）；span（单券最大净跨 5 m）；detail；lod。
 * @returns {THREE.Group} userData：{ kind: 'watergate', arches, triangles, footprint }
 */
export function buildWaterGate(p0, p1, o = {}) {
  const det = o.detail ?? 1, far = o.lod === 'far';
  const H = o.height ?? 3.6, tB = o.thickness ?? 0.9;
  const wy = o.waterY ?? 0, bed = o.bed ?? wy - 1.6;
  const dx = p1[0] - p0[0], dz = p1[2] - p0[2];
  const Lc = Math.hypot(dx, dz);
  const kit = new Kit(o.name || 'watergate', {});
  const ext = 1.2;                         // 两端压进岸里
  const L = Lc + 2 * ext;
  const yTop = Math.max(p0[1], p1[1]) + H; // 墙顶（帽下）
  // 券洞：等跨，墩宽 1.4，净跨 ≤ span
  const pier = 1.4, maxSpan = o.span ?? 5;
  const n = Math.max(1, Math.ceil((Lc - pier) / (maxSpan + pier)));
  const w = Math.min(maxSpan, (Lc - (n + 1) * pier) / n > 1.5 ? (Lc - (n + 1) * pier) / n : Math.max(1.5, Lc / n - pier));
  const ySpring = wy + 0.9;                // 起券高度（常水位以上 0.9）
  const r = w / 2;
  const yCrown = ySpring + r;
  const ySub = Math.max(yCrown + 0.55, Math.min(p0[1], p1[1]) + 0.4); // 券脸石以上改砌园墙
  const arches = [];
  const holes = [];
  for (let i = 0; i < n; i++) {
    const cx = ext + (Lc - (n * w + (n - 1) * pier)) / 2 + i * (w + pier) + w / 2;
    arches.push(cx);
    const h = [];
    h.push([cx + r, bed + 0.25]);
    const seg = det > 0.5 && !far ? 14 : 7;
    for (let k = 0; k <= seg; k++) { const a = (k / seg) * PI; h.push([cx + Math.cos(a) * r, ySpring + Math.sin(a) * r]); }
    h.push([cx - r, bed + 0.25]);
    holes.push(h.reverse());
  }
  // 局部坐标：x 沿 p0→p1（自 p0 前 ext 起），y 世界高度，z 厚度
  const ang = Math.atan2(-dz, dx);
  const M = new THREE.Matrix4().makeTranslation(p0[0] - (dx / Lc) * ext, 0, p0[2] - (dz / Lc) * ext).multiply(new THREE.Matrix4().makeRotationY(ang));
  const sub = new Kit('wg', {});
  // 石砌券台（青白石）
  const stone = sub.mb('bluestone');
  extrudeXY(stone, [[0, bed], [L, bed], [L, ySub], [0, ySub]], holes, -tB / 2 - 0.1, tB / 2 + 0.1, { aux: [0.15, 0.6, 0.5, 0] });
  // 券脸石（拱券外圈一道略凸的石边）与分水尖（迎水面的墩尖）
  if (!far) for (const cx of arches) {
    const ring = [];
    for (let k = 0; k <= 16; k++) { const a = (k / 16) * PI; ring.push([cx + Math.cos(a) * (r + 0.18), ySpring + Math.sin(a) * (r + 0.18), 0]); }
    for (const s of [-1, 1]) sweep(stone, ring.map(([x, y]) => [x, y, s * (tB / 2 + 0.13)]), [[-0.18, -0.04], [0.18, -0.04], [0.18, 0.04], [-0.18, 0.04]], { up: [0, 0, 1], caps: true, aux: [0.1, 0.7, 0.4, 0] });
  }
  if (!far) for (let i = 0; i <= n; i++) {
    const x = i === 0 ? arches[0] - r - pier / 2 : i === n ? arches[n - 1] + r + pier / 2 : (arches[i - 1] + arches[i]) / 2;
    if (i === 0 || i === n) continue;
    for (const s of [-1, 1]) extrudeXY(stone, [[x - pier / 2, bed], [x + pier / 2, bed], [x + pier / 2, ySpring - 0.2], [x, ySpring + 0.3], [x - pier / 2, ySpring - 0.2]], [], s > 0 ? tB / 2 + 0.1 : -tB / 2 - 0.1 - pier * 0.6, s > 0 ? tB / 2 + 0.1 + pier * 0.6 : -tB / 2 - 0.1, { aux: [0.15, 0.6, 0.5, 0] });
  }
  // 铁栅（券洞正中一排立棂 + 两道横带）
  if (!far && det > 0.3) {
    const iron = sub.mb('black');
    for (const cx of arches) {
      const nb = Math.max(3, Math.round(w / 0.32));
      for (let k = 1; k < nb; k++) {
        const x = cx - r + (k / nb) * w;
        const yT = ySpring + Math.sqrt(Math.max(0, r * r - (x - cx) ** 2)) - 0.03;
        box(iron, [x - 0.025, bed + 0.25, -0.025], [x + 0.025, yT, 0.025], { aux: [0, 0.5, 0, 0] });
      }
      for (const y of [wy + 0.25, ySpring]) box(iron, [cx - r, y - 0.03, -0.035], [cx + r, y + 0.03, 0.035], { aux: [0, 0.5, 0, 0] });
    }
  }
  kit.absorb(sub, M);
  const g = new THREE.Group(); g.name = o.name || 'watergate';
  g.add(kit.finalize());
  // 券台以上：与园墙同式的墙身 + 墙帽（buildGardenWall 的一段直墙）
  const a0 = [p0[0] - (dx / Lc) * ext, ySub, p0[2] - (dz / Lc) * ext], a1 = [p1[0] + (dx / Lc) * ext, ySub, p1[2] + (dz / Lc) * ext];
  const upper = buildGardenWall([a0, a1], { style: o.style || 'tiger', height: yTop - ySub, thickness: tB, capTiles: o.capTiles || 'greyDark', step: 3, detail: det, lod: o.lod });
  for (const c of [...upper.children]) g.add(c);
  let tris = 0; g.traverse((m) => { if (m.isMesh) tris += m.geometry.index ? m.geometry.index.count / 3 : 0; });
  g.userData = { kind: 'watergate', arches: n, span: w, triangles: tris, footprint: { path: [[a0[0], a0[2]], [a1[0], a1[2]]], width: tB + 1.6 } };
  return g;
}
