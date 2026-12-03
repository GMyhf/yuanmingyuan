// 中式木构库：墙（宫墙红墙黄瓦、青砖墙、粉墙、虎皮石墙），带墙帽瓦顶、下碱，可开月洞门、门洞、漏窗。
import * as THREE from 'three';
import { Kit } from './kit.js';
import { box, extrudeXY, sweep, clamp, lerp } from './geom.js';
import { atlasRect } from '../materials/painted.js';
import { asRng } from './hall.js';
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
 *   detail；rng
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
      if (det > 0.4) {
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
