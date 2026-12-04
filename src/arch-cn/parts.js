// 中式木构库：构件层。台基、踏跺垂带、望柱栏板、柱与柱础、彩画梁枋、雀替、斗拱、槅扇门窗、墙。
// 全部写入 Kit（按材质分桶），局部坐标：y 向上，正面 +Z，单位米。
import * as THREE from 'three';
import { box, boxC, cylinder, lathe, extrudeXY, hexa, quadAway, lerp, clamp, MeshBuilder, sweep, surface } from './geom.js';
import { atlasRect, ATLAS } from '../materials/painted.js';

export const PI = Math.PI;
const uv4 = (r) => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
/** 盒子所有面映射到同一图集矩形 */
export const swatchUV = (name, inset = 4) => { const r = atlasRect('swatch', name, inset); return () => r; };

// ================================================================== 台基
/**
 * 矩形台基。x0..x1, z0..z1（局部），高 h。
 * @param {Kit} kit
 * @param {object} o { x0,x1,z0,z1,h, material:'marble'|'bluestone'|'brick', balustrade:bool, steps:[{side,at,width,n}], detail, lod,
 *   sumeru: bool（须弥座；默认 汉白玉且 h ≥ 0.9 时启用） }
 * @returns {object} { top: h, openings }
 */
export function platform(kit, o) {
  const { x0, x1, z0, z1, h } = o;
  const det = o.detail ?? 1, far = o.lod === 'far' || det < 0.42;
  const matKey = o.material === 'marble' ? 'marble' : 'bluestone';
  const bodyKey = o.material === 'brick' ? 'brick' : matKey;
  const stone = kit.mb(matKey), body = kit.mb(bodyKey);
  const edgeW = Math.min(0.45, (x1 - x0) * 0.1);
  const capH = Math.min(0.16, h * 0.25);
  const sumeru = (o.sumeru ?? (o.material === 'marble' && h >= 0.9)) && !far && h >= 0.6;
  if (sumeru) {
    // 须弥座：圭角 → 下枋 → 下枭（仰覆莲）→ 束腰（四角马蹄柱）→ 上枭 → 上枋（压阶条），截面绕台基一圈放样（转角自动斜接）
    const H2 = h - capH;
    const prof = sumeruProfile(H2, det);
    ringLoft(stone, x0, x1, z0, z1, prof, [0.12, 0.6, 0.25, 3.0 + Math.min(0.09, H2 / 10)]);
    if (det > 0.6) sumeruDetail(stone, x0, x1, z0, z1, H2, det);
  } else {
    // 土衬石（略宽于台身，贴地）
    box(stone, [x0 - 0.08, -0.3, z0 - 0.08], [x1 + 0.08, 0.06, z1 + 0.08], { aux: [0.3, 0.5, 0.2, 3.03], faces: { bottom: false } });
    // 陡板（台身）
    if (h - capH > 0.07) box(body, [x0 + 0.03, 0.06, z0 + 0.03], [x1 - 0.03, h - capH, z1 - 0.03], { aux: [0.15, 0.3, 0.5, bodyKey === 'brick' ? 0 : 3.0 + Math.min(0.09, (h - capH) / 10)], faces: { top: false, bottom: false } });
    // 角柱石：四角竖立的整石，略凸出陡板（砖台基同样用石角柱）
    if (!far && h - capH > 0.25) {
      const cw = clamp(h * 0.28, 0.22, 0.42), e = 0.018;
      for (const [cx, cz, sx, sz] of [[x0, z0, 1, 1], [x1, z0, -1, 1], [x1, z1, -1, -1], [x0, z1, 1, -1]]) {
        const xa = cx + (sx > 0 ? 0.03 - e : -0.03 + e), xb = cx + sx * cw;
        const za = cz + (sz > 0 ? 0.03 - e : -0.03 + e), zb = cz + sz * cw;
        box(stone, [Math.min(xa, cx + sx * 0.04), 0.06, Math.min(za, zb)], [Math.max(xa, cx + sx * 0.04), h - capH, Math.max(za, zb)], { aux: [0.1, 0.7, 0.3, 3.0 + Math.min(0.09, (h - capH) / 10)], faces: { top: false, bottom: false } });
        box(stone, [Math.min(xa, xb), 0.06, Math.min(za, cz + sz * 0.04)], [Math.max(xa, xb), h - capH, Math.max(za, cz + sz * 0.04)], { aux: [0.1, 0.7, 0.3, 3.0 + Math.min(0.09, (h - capH) / 10)], faces: { top: false, bottom: false } });
      }
    }
  }
  // 阶条石（压面一圈）
  const capAux = [0.05, 0.9, 0.2, 5.0 + 0.12];
  box(stone, [x0, h - capH, z0], [x1, h, z0 + edgeW], { aux: capAux, faces: { bottom: false } });
  box(stone, [x0, h - capH, z1 - edgeW], [x1, h, z1], { aux: capAux, faces: { bottom: false } });
  box(stone, [x0, h - capH, z0 + edgeW], [x0 + edgeW, h, z1 - edgeW], { aux: capAux, faces: { bottom: false, front: false, back: false } });
  box(stone, [x1 - edgeW, h - capH, z0 + edgeW], [x1, h, z1 - edgeW], { aux: capAux, faces: { bottom: false, front: false, back: false } });
  // 室外地面：方砖
  const pv = kit.mb('paving');
  pv.quad([x0 + edgeW, h - 0.005, z1 - edgeW], [x1 - edgeW, h - 0.005, z1 - edgeW], [x1 - edgeW, h - 0.005, z0 + edgeW], [x0 + edgeW, h - 0.005, z0 + edgeW], null, [0, 0, 0, 0]);
  // 踏跺
  const openings = [];
  for (const st of o.steps || []) openings.push(steps(kit, { ...st, x0, x1, z0, z1, h, matKey, detail: o.detail, lod: o.lod, balustrade: o.balustrade }));
  if (o.balustrade) {
    const inset = 0.12;
    const corners = [[x0 + inset, z1 - inset], [x1 - inset, z1 - inset], [x1 - inset, z0 + inset], [x0 + inset, z0 + inset]];
    const sides = { front: [corners[0], corners[1]], right: [corners[1], corners[2]], back: [corners[2], corners[3]], left: [corners[3], corners[0]] };
    for (const [side, [a, b]] of Object.entries(sides)) {
      // 按开口切分
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const cuts = openings.filter((op) => op.side === side).map((op) => [op.c - op.w / 2 - 0.1, op.c + op.w / 2 + 0.1]).sort((p, q) => p[0] - q[0]);
      // 沿边的参数位置：front 从 x0→x1，right z1→z0，back x1→x0，left z0→z1
      const toT = (v) => (side === 'front' ? v - a[0] : side === 'back' ? a[0] - v : side === 'right' ? a[1] - v : v - a[1]);
      let t0 = 0;
      const segs = [];
      for (const [c0, c1] of cuts.map(([p, q]) => [toT(p), toT(q)].sort((m, n) => m - n))) { if (c0 > t0 + 0.3) segs.push([t0, c0]); t0 = Math.max(t0, c1); }
      if (L > t0 + 0.3) segs.push([t0, L]);
      for (const [ta, tb] of segs) {
        const P = (t) => [lerp(a[0], b[0], t / L), h, lerp(a[1], b[1], t / L)];
        balustrade(kit, [P(ta), P(tb)], { matKey, detail: o.detail, lod: o.lod, endPosts: true });
      }
    }
  }
  return { top: h, openings };
}

/** 须弥座截面 [[外伸 e, y], …]（自下而上；e 相对台基外皮），H = 座身高（不含阶条） */
function sumeruProfile(H, det) {
  const P = [];
  const n = det > 0.85 ? 5 : 3; // 枭（弧面）的分段
  P.push([0.1, -0.3], [0.1, H * 0.1], [0.085, H * 0.125]);           // 圭角（土衬以上）
  P.push([0.07, H * 0.125], [0.07, H * 0.25]);                         // 下枋
  for (let k = 0; k <= n; k++) { const t = k / n; P.push([0.07 - 0.11 * (1 - Math.cos(t * PI / 2)), H * (0.25 + 0.1 * Math.sin(t * PI / 2))]); } // 下枭（凸弧向内收）
  P.push([-0.045, H * 0.37], [-0.03, H * 0.375], [-0.03, H * 0.395]); // 皮条线
  P.push([-0.075, H * 0.4], [-0.075, H * 0.6]);                       // 束腰
  P.push([-0.03, H * 0.605], [-0.03, H * 0.625], [-0.045, H * 0.63]); // 皮条线
  for (let k = 0; k <= n; k++) { const t = k / n; P.push([-0.04 + 0.11 * Math.sin(t * PI / 2), H * (0.63 + 0.1 * (1 - Math.cos(t * PI / 2)))]); } // 上枭
  P.push([0.07, H * 0.75], [0.07, H]);                                 // 上枋
  return P;
}
/** 矩形环放样：截面 prof[[e,y]] 在每个高度生成外扩 e 的矩形环并相连（四边各自平面，转角斜接） */
function ringLoft(mb, x0, x1, z0, z1, prof, aux) {
  for (let k = 0; k < prof.length - 1; k++) {
    const [e0, y0] = prof[k], [e1, y1] = prof[k + 1];
    if (Math.abs(y1 - y0) < 1e-5 && Math.abs(e1 - e0) < 1e-5) continue;
    const R = (e, y) => [[x0 - e, y, z1 + e], [x1 + e, y, z1 + e], [x1 + e, y, z0 - e], [x0 - e, y, z0 - e]];
    const A = R(e0, y0), B = R(e1, y1);
    for (let s = 0; s < 4; s++) { const s2 = (s + 1) % 4; mb.quad(A[s], A[s2], B[s2], B[s], null, aux); }
  }
}
/** 须弥座雕饰：上下枭的莲瓣（贴枭面隆起的浮雕瓣）、束腰的玛瑙柱子与转角马蹄柱 */
function sumeruDetail(mb, x0, x1, z0, z1, H, det) {
  const aux = [0.25, 0.7, 0.3, 0];
  const edges = [[[x0, z1], [x1, z1], [0, 1]], [[x1, z1], [x1, z0], [1, 0]], [[x1, z0], [x0, z0], [0, -1]], [[x0, z0], [x0, z1], [-1, 0]]];
  // 枭面：t ∈ [0,1] → [外伸 e, y]（与 sumeruProfile 同式）
  const lower = (t) => [0.07 - 0.11 * (1 - Math.cos(t * PI / 2)), H * (0.25 + 0.1 * Math.sin(t * PI / 2))];
  const upper = (t) => [-0.04 + 0.11 * Math.sin((1 - t) * PI / 2), H * (0.63 + 0.1 * (1 - Math.cos((1 - t) * PI / 2)))]; // t=0 枭顶外缘 → t=1 枭底内缘
  const petals = det > 0.88;
  for (const [a, b, nrm] of edges) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L;
    if (petals) {
      const n = Math.max(2, Math.round(L / 0.34));
      const w = L / n;
      for (let i = 0; i < n; i++) {
        const c = lerp(0.0, L, (i + 0.5) / n);
        for (const [prof, up] of [[lower, 1], [upper, -1]]) {
          // 仰莲（下枭，瓣尖朝上）/ 覆莲（上枭，瓣尖朝下）：瓣宽随 t 收尖，中部隆起
          surface(mb, (s, t) => {
            const [e, y] = prof(t * 0.92 + 0.04);
            const k = t; // 0 = 瓣根 → 1 = 瓣尖
            const hw = (w / 2) * 0.94 * Math.pow(Math.max(0, 1 - k * k), 0.55) * (1 - 0.15 * k);
            const u = (s * 2 - 1) * hw;
            const bulge = 0.016 * (1 - (s * 2 - 1) ** 2) * Math.sin(Math.min(1, k * 1.15) * PI * 0.92);
            const ee = e + 0.003 + bulge;
            return [a[0] + tx * (c + u) + nrm[0] * ee, y, a[1] + tz * (c + u) + nrm[1] * ee];
          }, 4, 4, { aux, flip: up < 0 });
        }
      }
    }
    // 束腰：玛瑙柱子（等距竖条）
    const nb = Math.max(2, Math.round(L / 1.7));
    for (let i = 1; i < nb; i++) {
      const t = i / nb;
      const cx = lerp(a[0], b[0], t), cz = lerp(a[1], b[1], t);
      mb.push(); mb.translate(cx, H * 0.5, cz); mb.rotateY(Math.atan2(nrm[0], nrm[1]));
      box(mb, [-0.06, -H * 0.1, -0.1], [0.06, H * 0.1, -0.045], { aux, faces: { back: false } });
      mb.pop();
    }
  }
  for (const [cx, cz] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) {
    // 马蹄柱：转角处方柱
    const sx = cx > (x0 + x1) / 2 ? 1 : -1, sz = cz > (z0 + z1) / 2 ? 1 : -1;
    const xa = cx - sx * 0.22, xb = cx - sx * 0.035, za = cz - sz * 0.22, zb = cz - sz * 0.035;
    box(mb, [Math.min(xa, xb), H * 0.4, Math.min(za, zb)], [Math.max(xa, xb), H * 0.6, Math.max(za, zb)], { aux });
  }
}

/** 踏跺（台阶）+ 垂带；side: front/back/left/right；at: 沿边中心偏移；width */
export function steps(kit, o) {
  const { x0, x1, z0, z1, h, matKey } = o;
  const st = kit.mb(matKey);
  const n = Math.max(1, Math.round(h / 0.15));
  const rise = h / n, tread = o.tread ?? 0.32;
  const w = o.width ?? 3;
  const run = n * tread;
  const side = o.side || 'front';
  const at = o.at ?? 0;
  // 在"正面朝 +z"的局部系里造，再旋转到对应边
  const m = new THREE.Matrix4();
  let edge, c;
  if (side === 'front') { edge = z1; c = (x0 + x1) / 2 + at; m.makeTranslation(c, 0, edge); }
  else if (side === 'back') { edge = -z0; c = (x0 + x1) / 2 + at; m.makeRotationY(PI).setPosition(c, 0, z0); }
  else if (side === 'right') { c = (z0 + z1) / 2 + at; m.makeRotationY(PI / 2).setPosition(x1, 0, c); }
  else { c = (z0 + z1) / 2 + at; m.makeRotationY(-PI / 2).setPosition(x0, 0, c); }
  st.push(); st.apply(m);
  for (let i = 0; i < n; i++) {
    const y1 = h - i * rise, zf = (i + 1) * tread;
    box(st, [-w / 2, y1 - rise - 0.02, i * tread - 0.02], [w / 2, y1, zf], { aux: [0.05, 0.9, 0.1, 3.0 + rise / 10], faces: { back: i === 0 ? false : true, bottom: false } });
  }
  // 垂带：两侧斜石
  const cw = 0.42;
  for (const s of [-1, 1]) {
    const xa = s * (w / 2), xb = s * (w / 2 + cw);
    const xl = Math.min(xa, xb), xr = Math.max(xa, xb);
    const top = h + 0.0, th = 0.14;
    const A = [[xl, 0, 0], [xr, 0, 0], [xr, top + th, 0], [xl, top + th, 0]];
    const B = [[xl, 0, run], [xr, 0, run], [xr, th, run], [xl, th, run]];
    hexa(st, A, B, null, [0.05, 0.8, 0.2, 0]);
    // 垂带下的象眼（三角侧面）
  }
  st.pop();
  if (o.balustrade) {
    // 垂带上的斜栏杆 + 抱鼓石
    for (const s of [-1, 1]) {
      const x = s * (w / 2 + cw / 2);
      const pA = new THREE.Vector3(x, h, 0.05).applyMatrix4(m), pB = new THREE.Vector3(x, 0.15, run - 0.5).applyMatrix4(m);
      balustrade(kit, [[pA.x, pA.y, pA.z], [pB.x, pB.y, pB.z]], { matKey, detail: o.detail, lod: o.lod, endPosts: true, drum: true });
    }
  }
  return { side, c, w: w + 2 * cw };
}

/**
 * 望柱栏板（汉白玉/青白石），沿折线 pts [[x,y,z],...]（y = 底面高度，可倾斜）。
 * o: { matKey, height(1.0), postSp(1.5), detail, lod, endPosts, drum（末端抱鼓石） }
 * lod 'far' 或 detail < 0.42：只出地栿 + 方柱 + 整块栏板 + 扶手（每间约 40 个三角形）。
 */
export function balustrade(kit, pts, o = {}) {
  const st = kit.mb(o.matKey || 'marble');
  const H = o.height ?? 1.0, ps = o.postSp ?? 1.55, pw = 0.2;
  const det = o.detail ?? 1;
  // 第 4 轮：中景（detail < 0.6，约 60 m 以外）也用简化栏杆（地栿 + 素望柱 + 栏板 + 寻杖），七开间殿省约 4.5 万三角形
  const far = o.lod === 'far' || det < 0.6;
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k], b = pts[k + 1];
    const dx = b[0] - a[0], dz = b[2] - a[2], dy = b[1] - a[1];
    const Lh = Math.hypot(dx, dz);
    if (Lh < 0.2) continue;
    const n = Math.max(1, Math.round(Lh / ps));
    const ang = Math.atan2(dx, dz);
    // 局部：沿 +z 前进
    const slope = dy / Lh;
    const m = new THREE.Matrix4().makeRotationY(ang).setPosition(a[0], a[1], a[2]);
    const shear = new THREE.Matrix4().set(1, 0, 0, 0, 0, 1, slope, 0, 0, 0, 1, 0, 0, 0, 0, 1);
    st.push(); st.apply(m);
    // 地栿
    st.push(); st.apply(shear);
    box(st, [-0.16, 0, 0], [0.16, 0.12, Lh], { aux: [0.1, 0.7, 0.2, 0], faces: { bottom: false } });
    if (far) {
      // 远景：整块栏板 + 扶手
      box(st, [-0.06, 0.12, 0], [0.06, 0.12 + H * 0.84, Lh], { aux: [0.15, 0.5, 0.3, 0], faces: { bottom: false } });
      box(st, [-0.075, 0.12 + H * 0.84, 0], [0.075, 0.12 + H * 0.92, Lh], { aux: [0.05, 0.9, 0.1, 0], faces: { bottom: false } });
    }
    st.pop();
    for (let i = 0; i <= n; i++) {
      if (i === 0 && k > 0) continue;
      const z = (i / n) * Lh, y = z * slope;
      const isEnd = (k === 0 && i === 0) || (k === pts.length - 2 && i === n);
      if (!isEnd || o.endPosts !== false) {
        if (far) box(st, [-pw / 2, y + 0.12, z - pw / 2], [pw / 2, y + 0.12 + H + 0.2, z + pw / 2], { aux: [0.05, 0.8, 0.3, 0], faces: { bottom: false } });
        else post(st, 0, y + 0.12, z, pw, H + 0.25, kit.close ? 1.5 : det);
      }
      if (isEnd && o.drum && i === n && !far) {
        // 抱鼓石：鼓身 + 鼓心螺旋（两面浅浮雕）
        st.push(); st.translate(0, y + 0.12, z + 0.1);
        st.rotateY(PI / 2);
        const prof = [];
        for (let q = 0; q <= 14; q++) { const t = (q / 14) * PI; prof.push([Math.cos(t) * 0.35 + 0.35, Math.sin(t) * 0.35 + 0.25]); }
        prof.unshift([0.75, 0], [0.75, 0.25]); prof.push([-0.05, 0.25], [-0.05, 0]);
        extrudeXY(st, prof.reverse().map(([u, v]) => [u * 1.1, v * 1.2]), [], -0.09, 0.09, { aux: [0.1, 0.6, 0.2, 0] });
        if (det > 0.6) for (const sz of [-1, 1]) {
          // 鼓面：外圈凸环 + 中心圆饼（浅浮雕）
          const circ = (cx, cy, r, nq = 24) => { const c = []; for (let q = 0; q < nq; q++) { const t = (q / nq) * PI * 2; c.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); } return c; };
          const z0 = sz > 0 ? 0.09 : -0.105, z1 = sz > 0 ? 0.105 : -0.09;
          extrudeXY(st, circ(0.385, 0.36, 0.25), [circ(0.385, 0.36, 0.215).reverse()], z0, z1, { aux: [0.25, 0.6, 0.2, 0] });
          extrudeXY(st, circ(0.385, 0.36, 0.09, 16), [], z0, z1, { aux: [0.25, 0.6, 0.2, 0] });
        }
        st.pop();
      }
    }
    if (far) { st.pop(); continue; }
    // 栏板（清式寻杖栏板）：寻杖（圆扶手）+ 荷叶净瓶（中间一整瓶、两端各半瓶）+ 盆唇 + 华板（起边框、内起二道线）
    for (let i = 0; i < n; i++) {
      const za = (i / n) * Lh + pw / 2, zb = ((i + 1) / n) * Lh - pw / 2;
      if (zb - za < 0.2) continue;
      st.push(); st.translate(0, 0.12, 0); st.apply(shear);
      const L = zb - za;
      const yP = H * 0.5, yR = H * 0.84;
      // 华板
      const relief = kit.close && L > 0.5;
      box(st, [-0.06, 0, za], [0.06, yP, zb], { aux: [0.15, 0.5, 0.3, 0], faces: { front: false, back: false, bottom: false, ...(relief ? { left: false, right: false } : {}) } });
      if (relief) {
        // 第 8 轮近景精模：华板两面单独出面，aux = (积尘, u, v, 7.4)，marble.js 着色器画浮雕（宝瓶、卷云、岔角云）
        for (const sx of [1, -1]) {
          const xf = sx * 0.06, b0 = st.count;
          const P4 = sx > 0 ? [[xf, 0, zb], [xf, 0, za], [xf, yP, za], [xf, yP, zb]] : [[xf, 0, za], [xf, 0, zb], [xf, yP, zb], [xf, yP, za]];
          st.quad(...P4, [[0, 0], [1, 0], [1, 1], [0, 1]], [0.12, 0, 0, 7.4]);
          for (let q = 0; q < 4; q++) st.A.a.set([0.12, (P4[q][2] - za) / L, P4[q][1] / yP, 7.4], (b0 + q) * 4);
        }
      }
      if (det > 0.45) {
        for (const sx of [-1, 1]) {
          // 起边框（凸起一圈）+ 内二道线
          const fr = (e0, e1, inset, wdt) => {
            const xa = Math.min(sx * e0, sx * e1), xb = Math.max(sx * e0, sx * e1);
            box(st, [xa, inset, za + inset], [xb, inset + wdt, zb - inset], { aux: [0.2, 0.6, 0.3, 0] });
            box(st, [xa, yP - inset - wdt, za + inset], [xb, yP - inset, zb - inset], { aux: [0.2, 0.6, 0.3, 0] });
            box(st, [xa, inset + wdt, za + inset], [xb, yP - inset - wdt, za + inset + wdt], { aux: [0.2, 0.6, 0.3, 0] });
            box(st, [xa, inset + wdt, zb - inset - wdt], [xb, yP - inset - wdt, zb - inset], { aux: [0.2, 0.6, 0.3, 0] });
          };
          fr(0.06, 0.075, 0.05, 0.035);
          if (det > 0.85 && L > 0.5 && !relief) fr(0.06, 0.068, 0.12, 0.016);
        }
      }
      // 盆唇
      box(st, [-0.085, yP, za - 0.02], [0.085, yP + 0.055, zb + 0.02], { aux: [0.05, 0.85, 0.2, 0] });
      // 荷叶净瓶
      const hv = yR - (yP + 0.055) - 0.01;
      if (det > 0.3) {
        const prof = vaseProfile(hv, det);
        const vw = Math.min(0.2, L * 0.16);
        const place = (zc, half) => {
          st.push(); st.translate(0, yP + 0.055, zc); st.rotateY(-PI / 2);
          const P = half ? prof.filter(([u]) => (half > 0 ? u >= -1e-6 : u <= 1e-6)).concat(half > 0 ? [[0, hv], [0, 0]] : [[0, 0], [0, hv]]) : prof;
          if (kit.close) {
            // 第 8 轮近景精模：净瓶两面写 aux = (积尘, u, v, 7.5)，着色器画颈箍、瓶腹云线、荷叶叶脉（侧壁不变）
            const tmp = new MeshBuilder();
            extrudeXY(tmp, P.map(([u, v]) => [u * vw * 2.2, v]), [], -0.05, 0.05, { aux: [0.2, 0.6, 0.3, 0] });
            const Pa = tmp.P.a, Na = tmp.N.a;
            for (let q = 0; q < tmp.count; q++) if (Math.abs(Na[q * 3 + 2]) > 0.9) tmp.A.a.set([0.15, Pa[q * 3] / (vw * 2.2), Pa[q * 3 + 1] / hv, 7.5], q * 4);
            st.merge(tmp);
          } else extrudeXY(st, P.map(([u, v]) => [u * vw * 2.2, v]), [], -0.05, 0.05, { aux: [0.2, 0.6, 0.3, 0] });
          st.pop();
        };
        place((za + zb) / 2, 0);
        place(za, 1); place(zb, -1);
      } else box(st, [-0.04, yP + 0.055, za], [0.04, yR, zb], { aux: [0.2, 0.6, 0.3, 0] });
      // 寻杖（八角圆扶手）
      const r8 = 0.055;
      const oct = []; for (let q = 0; q < 8; q++) { const a2 = ((q + 0.5) / 8) * PI * 2; oct.push([Math.cos(a2) * r8, Math.sin(a2) * r8]); }
      sweep(st, [[0, yR + r8 * 0.8, za - 0.03], [0, yR + r8 * 0.8, zb + 0.03]], oct, { up: [0, 1, 0], caps: true, aux: [0.05, 0.9, 0.1, 0] });
      st.pop();
    }
    st.pop();
  }
}
/** 荷叶净瓶轮廓（u ∈ [-0.5,0.5]，v ∈ [0,h]）：瓶座、瓶腹、细颈、上部翻卷的荷叶托住寻杖（Catmull-Rom 平滑） */
const _vaseCP = [[0.3, 0], [0.3, 0.05], [0.2, 0.09], [0.27, 0.17], [0.35, 0.29], [0.33, 0.38], [0.2, 0.48], [0.1, 0.55], [0.1, 0.6],
  [0.18, 0.64], [0.34, 0.71], [0.47, 0.79], [0.53, 0.86], [0.44, 0.9], [0.5, 0.95], [0.5, 1.0]];
function vaseProfile(h, det = 1) {
  const sub = det > 0.85 ? 2 : 1;
  const R = [];
  const cp = _vaseCP;
  for (let i = 0; i < cp.length - 1; i++) {
    const p0 = cp[Math.max(0, i - 1)], p1 = cp[i], p2 = cp[i + 1], p3 = cp[Math.min(cp.length - 1, i + 2)];
    for (let k = 0; k < sub; k++) {
      const t = k / sub, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      R.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  R.push(cp[cp.length - 1]);
  const right = R.map(([u, v]) => [u, v * h]);
  const left = R.slice().reverse().map(([u, v]) => [-u, v * h]);
  return [...right, ...left];
}
const _postCache = new Map();
/** 望柱头（缓存）：方座 + 束腰 + 八瓣仰莲 + 火焰宝珠 */
function postHead(w, h, det) {
  if (det > 1.2) return postHeadClose(w, h);
  const key = `${w.toFixed(3)}:${h.toFixed(3)}:${det > 0.7 ? 1 : 0}`;
  if (_postCache.has(key)) return _postCache.get(key);
  const mb = new MeshBuilder();
  const aux = [0.1, 0.7, 0.2, 0];
  const segs = det > 0.7 ? 12 : 8;
  box(mb, [-w * 0.56, 0, -w * 0.56], [w * 0.56, h * 0.08, w * 0.56], { aux, faces: { bottom: false } });
  lathe(mb, [[w * 0.42, h * 0.08], [w * 0.36, h * 0.16], [w * 0.4, h * 0.22]], segs, { aux });
  // 仰莲：8 瓣，每瓣是一片向外微张的尖拱形厚片
  const petal = [[-0.5, 0], [0.5, 0], [0.48, 0.35], [0.3, 0.75], [0, 1], [-0.3, 0.75], [-0.48, 0.35]];
  const pwid = w * 0.34, ph = h * 0.3;
  for (let k = 0; k < 8; k++) {
    mb.push(); mb.rotateY((k / 8) * PI * 2 + (k % 2 ? PI / 8 : 0)); mb.translate(0, h * 0.2, w * 0.3); mb.rotateX(-0.35 - (k % 2) * 0.15);
    extrudeXY(mb, petal.map(([u, v]) => [u * pwid, v * ph * (k % 2 ? 0.85 : 1)]), [], -0.012, 0.012, { aux });
    mb.pop();
  }
  lathe(mb, [[w * 0.3, h * 0.2], [w * 0.38, h * 0.4], [w * 0.32, h * 0.52]], segs, { aux });
  // 火焰宝珠
  lathe(mb, [[w * 0.12, h * 0.52], [w * 0.3, h * 0.62], [w * 0.32, h * 0.72], [w * 0.22, h * 0.84], [w * 0.06, h * 0.95], [0.001, h]], segs, { aux });
  _postCache.set(key, mb);
  return mb;
}
/**
 * 第 7 轮近景精模望柱头（det > 1.2，balustrade 在 kit.close 时传入）：圆滑车旋（28 段、轮廓加密）、
 * 双层仰莲 16 瓣（内层瓣尖外翻）、莲座下一道连珠、火焰宝珠表面六道螺旋火焰棱。
 */
function postHeadClose(w, h) {
  const key = `c:${w.toFixed(3)}:${h.toFixed(3)}`;
  if (_postCache.has(key)) return _postCache.get(key);
  const mb = new MeshBuilder();
  const aux = [0.1, 0.7, 0.2, 0];
  const segs = 28;
  box(mb, [-w * 0.56, 0, -w * 0.56], [w * 0.56, h * 0.08, w * 0.56], { aux, faces: { bottom: false } });
  const sm = (pts, n = 3) => { const o = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const t = k / n, a = pts[i], b = pts[i + 1], e = t * t * (3 - 2 * t); o.push([lerp(a[0], b[0], e), lerp(a[1], b[1], t)]); } o.push(pts[pts.length - 1]); return o; };
  lathe(mb, sm([[w * 0.42, h * 0.08], [w * 0.36, h * 0.13], [w * 0.4, h * 0.2]]), segs, { aux });
  // 连珠一圈
  for (let k = 0; k < 16; k++) { const a = (k / 16) * PI * 2; mb.push(); mb.translate(Math.cos(a) * w * 0.39, h * 0.165, Math.sin(a) * w * 0.39); lathe(mb, [[0.001, -w * 0.035], [w * 0.03, -w * 0.02], [w * 0.035, 0], [w * 0.03, w * 0.02], [0.001, w * 0.035]], 6, { aux }); mb.pop(); }
  // 双层仰莲：瓣中起脊（三列点的厚片），外层 8 瓣、内层 8 瓣错开且更立
  const petal = [[-0.5, 0], [0.5, 0], [0.5, 0.3], [0.38, 0.62], [0.18, 0.86], [0, 1], [-0.18, 0.86], [-0.38, 0.62], [-0.5, 0.3]];
  for (const [layer, tilt, sc, r0] of [[0, -0.45, 1, 0.3], [1, -0.18, 0.86, 0.22]]) {
    const pwid = w * 0.36 * sc, ph = h * 0.32 * sc;
    for (let k = 0; k < 8; k++) {
      mb.push(); mb.rotateY((k / 8) * PI * 2 + layer * PI / 8); mb.translate(0, h * 0.2 + layer * h * 0.03, w * r0); mb.rotateX(tilt);
      extrudeXY(mb, petal.map(([u, v]) => [u * pwid, v * ph]), [], -0.01, 0.01, { aux });
      // 瓣脊
      sweep(mb, [[0, ph * 0.08, 0.008], [0, ph * 0.5, 0.012], [0, ph * 0.9, 0.006]], [[-0.006, 0], [0.006, 0], [0, 0.006]], { up: [0, 0, 1], caps: true, aux });
      mb.pop();
    }
  }
  lathe(mb, sm([[w * 0.3, h * 0.2], [w * 0.36, h * 0.3], [w * 0.38, h * 0.4], [w * 0.32, h * 0.52]]), segs, { aux });
  // 火焰宝珠 + 螺旋火焰棱
  const pearl = sm([[w * 0.12, h * 0.52], [w * 0.3, h * 0.62], [w * 0.32, h * 0.72], [w * 0.22, h * 0.84], [w * 0.06, h * 0.95], [0.001, h]], 3);
  lathe(mb, pearl, segs, { aux });
  const rAt = (y) => { for (let i = 0; i < pearl.length - 1; i++) { const a = pearl[i], b = pearl[i + 1]; if (y >= a[1] && y <= b[1]) return lerp(a[0], b[0], (y - a[1]) / Math.max(1e-6, b[1] - a[1])); } return 0.001; };
  for (let k = 0; k < 6; k++) {
    const path = [];
    for (let q = 0; q <= 14; q++) { const t = q / 14, y = lerp(h * 0.55, h * 0.97, t), a = (k / 6) * PI * 2 + t * 2.2; const r = rAt(y) + 0.002; path.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
    sweep(mb, path, [[-0.007, 0], [0.007, 0], [0, 0.008]], { up: (i) => { const p = path[i]; const l = Math.hypot(p[0], p[2]) || 1; return [p[0] / l, 0, p[2] / l]; }, caps: true, aux });
  }
  _postCache.set(key, mb);
  return mb;
}

function post(st, x, y, z, w, H, det) {
  // 望柱：柱身（四面起线的方柱）+ 柱头
  box(st, [x - w / 2, y, z - w / 2], [x + w / 2, y + H * 0.72, z + w / 2], { aux: [0.05, 0.8, 0.3, 0] });
  if (det > 0.5) {
    // 柱身"海棠池"起线：四面浅浮雕框
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const cx = x + nx * (w / 2 + 0.006), cz = z + nz * (w / 2 + 0.006);
      const hx = nx ? 0.006 : w * 0.34, hz = nz ? 0.006 : w * 0.34;
      box(st, [cx - hx, y + H * 0.12, cz - hz], [cx + hx, y + H * 0.15, cz + hz], { aux: [0.2, 0.6, 0.3, 0] });
      box(st, [cx - hx, y + H * 0.64, cz - hz], [cx + hx, y + H * 0.67, cz + hz], { aux: [0.2, 0.6, 0.3, 0] });
      if (det > 0.85) for (const s2 of [-1, 1]) {
        // 竖向起线（与上下横线围成海棠池）
        const ox = nz ? s2 * w * 0.31 : 0, oz = nx ? s2 * w * 0.31 : 0;
        const hx2 = nx ? 0.006 : 0.015, hz2 = nz ? 0.006 : 0.015;
        box(st, [cx + ox - hx2, y + H * 0.15, cz + oz - hz2], [cx + ox + hx2, y + H * 0.64, cz + oz + hz2], { aux: [0.2, 0.6, 0.3, 0] });
      }
    }
  }
  if (det > 0.3) {
    st.push(); st.translate(x, y + H * 0.72, z);
    st.merge(postHead(w, H * 0.3, det));
    st.pop();
  } else box(st, [x - w / 2, y + H * 0.72, z - w / 2], [x + w / 2, y + H, z + w / 2]);
}

// ================================================================== 柱
/** 木柱 + 柱础。color: 'red'|'green'|'dark'；baseKey: 柱础石材 */
export function column(kit, x, z, y0, H, r, o = {}) {
  const det = o.detail ?? 1;
  const segs = Math.max(8, Math.round(18 * det));
  const mb = kit.mb(o.color || 'red');
  mb.push(); mb.translate(x, y0, z);
  if (kit.close) {
    // 第 7 轮近景精模：柱身 32 段、分 3 节（柱根 0.5 m 一节，便于柱根泥污渐变），aux.w = 10 + 离柱脚高度（lacquer 精模读）
    const sg = Math.max(segs, 32);
    const yb = new THREE.Vector3(0, 0, 0).applyMatrix4(mb.m).y;
    const b0 = mb.count;
    const hs = [0, Math.min(0.5, H * 0.2), H];
    for (let k = 0; k < 2; k++) cylinder(mb, lerp(r, r * 0.93, hs[k] / H), lerp(r, r * 0.93, hs[k + 1] / H), hs[k], hs[k + 1], sg, { aux: [0, 0.2, 0, 0] });
    for (let i = b0; i < mb.count; i++) mb.A.a[i * 4 + 3] = 10 + Math.max(0, mb.P.a[i * 3 + 1] - yb);
  } else cylinder(mb, r, r * 0.93, 0, H, segs, { aux: [0, 0.2, 0, 0] });
  mb.pop();
  if (o.base !== false) {
    const st = kit.mb(o.baseKey || 'bluestone');
    st.push(); st.translate(x, y0, z);
    // 古镜式柱础
    lathe(st, [[r * 1.55, -0.02], [r * 1.55, 0.03], [r * 1.35, 0.1], [r * 1.12, 0.14], [r * 1.02, 0.16]], Math.max(8, segs), { aux: [0.3, 0.6, 0.2, 0] });
    st.pop();
  }
}

// ================================================================== 彩画梁枋
/**
 * 沿 x 方向的彩画枋（局部），从 xa 到 xb，截面 z 方向厚 t、y 从 y0 到 y1，中心 zc。
 * part: 0 檩/大额枋, 1 垫板, 2 枋/小额枋（映射彩画带对应条段）。可传 matrix 放置。
 */
export function paintedBeam(kit, xa, xb, y0, y1, zc, t, style = 'xuanzi', part = 2, o = {}) {
  const mb = kit.mb('painted');
  const r = atlasRect('band', style, 2);
  const [a, b] = ATLAS.bandSplit;
  const span = r[3] - r[1];
  // 彩画带 v：part 0 在最上（v 高）
  const v1s = [r[3], r[3] - span * a, r[3] - span * (a + b)];
  const v0s = [r[3] - span * a, r[3] - span * (a + b), r[1]];
  const v0 = v0s[part], v1 = v1s[part];
  const side = atlasRect('swatch', part === 1 ? 'red' : 'green', 6);
  const uvFn = (fi) => (fi <= 1 ? [r[0], v0, r[2], v1] : side);
  if (o.matrix) { mb.push(); mb.apply(o.matrix); }
  box(mb, [xa, y0, zc - t / 2], [xb, y1, zc + t / 2], { uv: uvFn, aux: [0, 0.3, 0, 0], faces: o.faces });
  if (o.matrix) mb.pop();
}

/** 雀替：柱头两侧、额枋下的三角托木（彩画），在 x=xc（柱中心），向 dir(±1) 伸出 len */
export function queti(kit, xc, yTop, zc, dir, len, h, t, o = {}) {
  if (kit.close) return quetiClose(kit, xc, yTop, zc, dir, len, h, t, o);
  const mb = kit.mb('painted');
  const r = atlasRect('swatch', o.swatch || 'greenG', 4);
  const prof = [];
  // 卷草外轮廓：上缘水平，下缘为若干卷曲
  prof.push([0, 0], [len, 0]);
  const n = 7;
  for (let k = 0; k <= n; k++) { const s = k / n; const x = len * (1 - s); const y = -h * Math.pow(s, 0.65) * (1 + 0.12 * Math.sin(s * 16)); prof.push([x, y]); }
  prof.push([0, -h]);
  const b0 = mb.count;
  mb.push(); mb.translate(xc, yTop, zc); if (dir < 0) mb.scale(-1, 1, 1);
  extrudeXY(mb, prof, [], -t / 2, t / 2, { aux: [0.1, 0.4, 0, 0] });
  mb.pop();
  // uv：按局部轮廓映射到色块（边缘描金线落在轮廓外缘附近）
  for (let i = b0; i < mb.count; i++) { const k = i - b0; void k; mb.U.a[i * 2] = lerp(r[0], r[2], 0.5); mb.U.a[i * 2 + 1] = lerp(r[1], r[3], 0.5); }
}

/**
 * 第 7 轮近景精模：雕花板（雀替、花牙子共用）。outline 在 XY 平面（局部），板厚 t（z 居中）。
 * 板身写入 plateKey（uv 取色块中心 = 平涂底色），沿下缘内侧一道贴金边框（rim 路径），板两面各起几道
 * 贴金卷草（spirals：[{c:[x,y], r, turns, dir}]、stems：折线），均为真实凸起几何（约 8 mm），近景下有投影与高光。
 */
export function carvedBoard(kit, outline, rim, spirals, stems, t, o = {}) {
  const mb = kit.mb(o.plateKey || 'painted');
  const gd = kit.mb(o.goldKey || 'gold');
  const b0 = mb.count;
  extrudeXY(mb, outline, o.holes || [], -t / 2, t / 2, { aux: [0.15, 0.5, 0, 0] });
  if (o.uv) for (let i = b0; i < mb.count; i++) { mb.U.a[i * 2] = o.uv[0]; mb.U.a[i * 2 + 1] = o.uv[1]; }
  const rw = o.rimW ?? 0.014, rh = o.relief ?? 0.007;
  // 边框：横跨板厚、两面各凸出 rh
  if (rim && rim.length > 1) sweep(gd, rim.map(([x, y]) => [x, y, 0]), [[-rw / 2, -t / 2 - rh], [rw / 2, -t / 2 - rh], [rw / 2, t / 2 + rh], [-rw / 2, t / 2 + rh]], { up: [0, 0, 1], caps: true, aux: [0.1, 0.7, 0, 0] });
  const ribbon = (path, w) => {
    for (const sz of [1, -1]) {
      const z0 = sz * (t / 2 - 0.001);
      // 截面：圆顶的窄条（5 点），沿 +z（正面）或 −z（背面）凸起
      const prof = [[-w / 2, 0], [w / 2, 0], [w * 0.35, rh * 0.8], [0, rh], [-w * 0.35, rh * 0.8]];
      sweep(gd, path.map(([x, y]) => [x, y, z0]), prof, { up: [0, 0, sz], caps: true, aux: [0.2, 0.8, 0, 0] });
    }
  };
  for (const sp of spirals || []) {
    const pts = [], n = Math.max(12, Math.round(18 * (sp.turns ?? 1.4)));
    for (let k = 0; k <= n; k++) {
      const u = k / n, a = (sp.a0 ?? 0) + (sp.dir ?? 1) * u * (sp.turns ?? 1.4) * PI * 2;
      const rr = sp.r * (1 - 0.82 * u);
      pts.push([sp.c[0] + Math.cos(a) * rr, sp.c[1] + Math.sin(a) * rr]);
    }
    ribbon(pts, sp.w ?? 0.016);
  }
  for (const st of stems || []) ribbon(st, 0.014);
}

function quetiClose(kit, xc, yTop, zc, dir, len, h, t, o = {}) {
  // 雀替：上缘贴额枋，下缘三瓣卷草曲线收向柱身，近柱端下部一个大卷头
  const r = atlasRect('swatch', o.swatch || 'greenG', 4);
  const yb = (s) => -h * Math.pow(s, 0.72) - h * 0.075 * Math.pow(Math.abs(Math.sin(s * PI * 3.5)), 0.8) * s;
  const prof = [[0, 0], [len, 0]];
  const n = 36;
  for (let k = 0; k <= n; k++) { const s2 = k / n; prof.push([len * (1 - s2), yb(s2)]); }
  prof.push([0, -h * 1.02]);
  const rim = [];
  for (let k = 1; k < n; k++) { const s2 = k / n; rim.push([len * (1 - s2) - 0.004, yb(s2) + 0.012]); }
  const spirals = [], stems = [];
  for (const [s2, k] of [[0.34, 0], [0.62, 1], [0.86, 2]]) {
    const ybh = -yb(s2);
    const rr = Math.min(ybh * 0.3, len * 0.09);
    spirals.push({ c: [len * (1 - s2), -ybh * 0.55], r: rr, turns: 1.35, dir: k % 2 ? 1 : -1, a0: k * 1.3 });
  }
  const stem = [];
  for (let k = 0; k <= 20; k++) { const s2 = 0.12 + 0.8 * (k / 20); const ybh = -yb(s2); stem.push([len * (1 - s2), -ybh * (0.42 + 0.14 * Math.sin(s2 * PI * 5))]); }
  stems.push(stem);
  const P = kit.mb('painted'), G = kit.mb('gold');
  // 调用方只给 painted 套了放置矩阵（buildFrame 的两山枋）：金作同步同一矩阵
  G.push(); G.m.copy(P.m); G._upd();
  P.push();
  for (const mb of [P, G]) { mb.translate(xc, yTop, zc); if (dir < 0) mb.scale(-1, 1, 1); }
  carvedBoard(kit, prof, rim, spirals, stems, t, { uv: [lerp(r[0], r[2], 0.5), lerp(r[1], r[3], 0.5)] });
  for (const mb of [P, G]) mb.pop();
}

// ================================================================== 斗拱
const _dgCache = new Map();
/**
 * 一攒斗拱的几何（MeshBuilder，painted 图集 uv）。局部：x 沿面阔，z 向外，y 向上，原点 = 坐斗底中心。
 * kind: 'sandou'(一斗三升) | 'wucai'(五踩) | 'qicai'(七踩)；dk: 斗口(m)；pal: 0/1 青绿互换；grade: 'G'(金线)|'W'(墨线白粉)
 * 返回 { mb, height, proj }
 */
export function dougongGeometry(kind, dk, pal = 0, grade = 'G', corner = false, hq = false) {
  const key = `${kind}:${dk.toFixed(3)}:${pal}:${grade}:${corner ? 1 : 0}:${hq === 'lo' ? 'lo' : hq === 'close' ? 'c' : hq ? 1 : 0}`;
  // 第 7 轮：hq 'close' = 近景精模（拱头卷杀分瓣、斗欹凹弧四段、翘头卷杀、蚂蚱头耍头、昂嘴上翘），其余同 hq true
  const cl = hq === 'close';
  if (_dgCache.has(key)) return _dgCache.get(key);
  const mb = new MeshBuilder();
  // 第 6 轮：内缩 4 → 1.5 像素，色块四周的金线（4 px）与晕色带落在构件轮廓上（原来内缩恰好把金线裁掉，读成平涂色块）；
  // 中景（hq 'lo'）保持 4，免得远处被金线染黄
  const ins = hq === 'lo' ? 4 : 1.5;
  const A = atlasRect('swatch', (pal ? 'green' : 'blue') + grade, ins), B = atlasRect('swatch', (pal ? 'blue' : 'green') + grade, ins);
  const uA = () => A, uB = () => B;
  // 只有构件正侧面（拱的 ±z 面、翘昂的 ±x 面）显示四周金线与晕色；顶面、底面、卷杀端面收进色块内部（纯底色）
  const inner = (b0, r, axis) => {
    const u0 = lerp(r[0], r[2], 0.17), u1 = lerp(r[0], r[2], 0.83), v0 = lerp(r[1], r[3], 0.17), v1 = lerp(r[1], r[3], 0.83);
    for (let i = b0; i < mb.count; i++) {
      if (Math.abs(mb.N.a[i * 3 + axis]) > 0.9) continue;
      mb.U.a[i * 2] = clamp(mb.U.a[i * 2], u0, u1); mb.U.a[i * 2 + 1] = clamp(mb.U.a[i * 2 + 1], v0, v1);
    }
  };
  const steps = kind === 'qicai' ? 3 : kind === 'wucai' ? 2 : 0;
  const armH = 1.4 * dk, lvl = 2 * dk;
  // 斗：上方下收
  const dou = (x, y, z, w, d, hh, uv, ears = false) => {
    if (hq === 'lo') {
      // 中景：斗只做一个上大下小的棱台（12 三角形，原 22）
      const a = [[x - w * 0.36, y, z - d * 0.36], [x + w * 0.36, y, z - d * 0.36], [x + w * 0.36, y, z + d * 0.36], [x - w * 0.36, y, z + d * 0.36]];
      const b = [[x - w / 2, y + hh, z - d / 2], [x + w / 2, y + hh, z - d / 2], [x + w / 2, y + hh, z + d / 2], [x - w / 2, y + hh, z + d / 2]];
      hexa(mb, a, b, () => uv4(uv()), undefined, false);
      return;
    }
    if (hq) {
      // 第 4 轮：清式斗形分层——斗耳 0.4、斗腰 0.2、斗底 0.4（斗底内收并带鰤（凹弧）），
      // 斗耳与斗腰之间退进一线；坐斗的斗耳按十字口开槽（四角四块耳）。
      const yE = y + hh * 0.6, yW = y + hh * 0.4;
      const wi = w - dk * 0.08, di = d - dk * 0.08;
      box(mb, [x - wi / 2, yW, z - di / 2], [x + wi / 2, yE, z + di / 2], { uv, faces: { top: false, bottom: false } });
      if (ears) {
        const gx = dk * 0.55, gz = dk * 0.55;   // 槽口半宽（容拱 / 翘）
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const xa = sx < 0 ? x - w / 2 : x + gx, xb = sx < 0 ? x - gx : x + w / 2;
          const za = sz < 0 ? z - d / 2 : z + gz, zb = sz < 0 ? z - gz : z + d / 2;
          box(mb, [xa, yE, za], [xb, y + hh, zb], { uv, faces: { bottom: false } });
        }
        box(mb, [x - w / 2 + dk * 0.04, yE, z - d / 2 + dk * 0.04], [x + w / 2 - dk * 0.04, yE + hh * 0.08, z + d / 2 - dk * 0.04], { uv });
      } else box(mb, [x - w / 2, yE, z - d / 2], [x + w / 2, y + hh, z + d / 2], { uv, faces: { bottom: false } });
      // 斗底：两段内收（上缓下急，读成凹弧鰤）
      const ring = (s, yy) => [[x - w * s / 2, yy, z - d * s / 2], [x + w * s / 2, yy, z - d * s / 2], [x + w * s / 2, yy, z + d * s / 2], [x - w * s / 2, yy, z + d * s / 2]];
      if (cl) {
        // 斗欹：四段凹弧（宽度 s(t) = 0.72 + (wi/w − 0.72)·t²，t 自下而上），读成内凹的鰤
        const s1 = wi / w, ns = 4;
        for (let k = 0; k < ns; k++) {
          const ta = k / ns, tb = (k + 1) / ns;
          hexa(mb, ring(0.72 + (s1 - 0.72) * ta * ta, y + (yW - y) * ta), ring(0.72 + (s1 - 0.72) * tb * tb, y + (yW - y) * tb), () => uv4(uv()), undefined, k > 0);
        }
        return;
      }
      hexa(mb, ring(0.86, y + hh * 0.16), ring(wi / w, yW), () => uv4(uv()), undefined, true);
      hexa(mb, ring(0.72, y), ring(0.86, y + hh * 0.16), () => uv4(uv()), undefined, false);
      return;
    }
    const t = hh * 0.4, bot = hh * 0.6;
    box(mb, [x - w / 2, y + bot, z - d / 2], [x + w / 2, y + hh, z + d / 2], { uv });
    const a = [[x - w * 0.36, y, z - d * 0.36], [x + w * 0.36, y, z - d * 0.36], [x + w * 0.36, y, z + d * 0.36], [x - w * 0.36, y, z + d * 0.36]];
    const b = [[x - w / 2, y + bot, z - d / 2], [x + w / 2, y + bot, z - d / 2], [x + w / 2, y + bot, z + d / 2], [x - w / 2, y + bot, z + d / 2]];
    hexa(mb, a, b, () => uv4(uv()), undefined, false);
    void t;
  };
  // 拱（沿 x 的横拱）：两端下抹斜（卷杀）
  // 卷杀：拱头下角的凸折线（n 瓣，清式瓜拱 4 瓣、万拱 3 瓣、厢拱 5 瓣），四分之一椭圆上取点
  const juansha = (xEnd, sgn, y, e, hJ, n) => {
    const pts = [];
    for (let k = 0; k <= n; k++) { const th = (k / n) * PI / 2; pts.push([xEnd - sgn * e * (1 - Math.sin(th)), y + hJ * (1 - Math.cos(th))]); }
    return pts; // 自下（拱底）到端面
  };
  const gongX = (len, y, z, w, uv, ban = 4) => {
    const L = len / 2, e = dk * 0.9;
    const prof = cl
      ? [...juansha(-L, -1, y, e * 1.15, armH * 0.5, ban).reverse(), ...juansha(L, 1, y, e * 1.15, armH * 0.5, ban), [L, y + armH], [-L, y + armH]]
      : [[-L, y + armH * 0.45], [-L + e * 0.4, y + armH * 0.12], [-L + e, y], [L - e, y], [L - e * 0.4, y + armH * 0.12], [L, y + armH * 0.45], [L, y + armH], [-L, y + armH]];
    const b0 = mb.count;
    extrudeXY(mb, prof, [], z - w / 2, z + w / 2);
    const r = uv();
    for (let i = b0; i < mb.count; i++) { mb.U.a[i * 2] = lerp(r[0], r[2], clamp((mb.P.a[i * 3] + L) / len, 0, 1)); mb.U.a[i * 2 + 1] = lerp(r[1], r[3], clamp((mb.P.a[i * 3 + 1] - y) / armH, 0, 1)); }
    if (hq !== 'lo') inner(b0, r, 2);
  };
  // 翘/昂（沿 z 的出挑构件），从 z0 到 z1，可带下垂昂嘴
  const armZ = (z0, z1, y, w, uv, ang = false, top = false) => {
    const b0 = mb.count;
    const prof = cl && top
      // 蚂蚱头（耍头）：上皮向前下斜收成尖，尖下回勾
      ? [[z0, y], [z1 + dk * 0.15, y], [z1 + dk * 0.75, y + armH * 0.18], [z1 + dk * 0.55, y + armH * 0.42], [z1 + dk * 0.1, y + armH * 0.7], [z1 - dk * 0.2, y + armH], [z0, y + armH]]
      : cl && ang
      // 昂：昂身下斜、昂嘴略上翘（象鼻昂）
      ? [[z0, y], [z1 - dk * 0.6, y], [z1 + dk * 0.55, y - dk * 0.75], [z1 + dk * 0.95, y - dk * 0.85], [z1 + dk * 1.05, y - dk * 0.65], [z1 + dk * 0.8, y - dk * 0.45], [z1, y + armH * 0.6], [z1, y + armH], [z0, y + armH]]
      : cl
      // 翘：翘头卷杀 4 瓣
      ? [[z0, y], ...juansha(z1, 1, y, dk * 1.0, armH * 0.5, 4), [z1, y + armH], [z0, y + armH]]
      : ang
      ? [[z0, y], [z1 - dk * 0.6, y], [z1 + dk * 0.9, y - dk * 0.9], [z1 + dk * 0.7, y - dk * 0.5], [z1, y + armH * 0.6], [z1, y + armH], [z0, y + armH]]
      : [[z0, y], [z1 - dk * 0.9, y], [z1 - dk * 0.3, y + armH * 0.15], [z1, y + armH * 0.45], [z1, y + armH], [z0, y + armH]];
    mb.push(); mb.rotateY(-PI / 2);
    // rotateY(-90°)：局部 x → 世界 +z
    extrudeXY(mb, prof, [], -w / 2, w / 2);
    mb.pop();
    const r = uv();
    for (let i = b0; i < mb.count; i++) { mb.U.a[i * 2] = lerp(r[0], r[2], clamp((mb.P.a[i * 3 + 2] - z0) / (z1 - z0 + dk), 0, 1)); mb.U.a[i * 2 + 1] = lerp(r[1], r[3], clamp((mb.P.a[i * 3 + 1] - y + dk) / (armH + dk), 0, 1)); }
    if (hq !== 'lo') inner(b0, r, 0);
  };
  // 坐斗
  dou(0, 0, 0, 3 * dk, 3 * dk, 2 * dk, uB, true);
  let y = 2 * dk * 0.6 + 0.8 * dk * 0.5;
  y = 1.2 * dk;
  if (steps === 0) {
    gongX(6.2 * dk, y, 0, 1.24 * dk, uA);
    for (const x of [-2.6 * dk, 0, 2.6 * dk]) dou(x, y + armH, 0, 1.3 * dk, 1.5 * dk, 1.0 * dk, uB);
    // 正心枋
    const res = { mb, height: y + armH + 1.0 * dk, proj: 0 };
    _dgCache.set(key, res);
    return res;
  }
  for (let k = 0; k <= steps; k++) {
    const zk = 3 * k * dk;
    // 本层出挑构件：k<steps 为翘/昂，最上层为耍头
    const isTop = k === steps;
    armZ(-1.5 * dk, 3 * (k + 1) * dk, y, dk, k % 2 ? uB : uA, !isTop && k >= 1, isTop);
    // 各跳上的横拱（瓜拱 + 万拱）
    for (let j = 0; j <= k; j++) {
      const zj = 3 * j * dk;
      if (j === k && k > 0) {
        // 新一跳端头的升 + 瓜拱
        dou(0, y - 0.0, zj, 1.4 * dk, 1.6 * dk, 0.9 * dk, uB);
      }
    }
    if (k < steps) {
      gongX(6.2 * dk, y, zk, 1.24 * dk, k % 2 ? uA : uB, 4);
      for (const x of [-2.6 * dk, 2.6 * dk]) dou(x, y + armH, zk, 1.3 * dk, 1.5 * dk, 0.9 * dk, uB);
      if (k >= 1 || steps === 1) gongX(9.2 * dk, y + armH + 0.9 * dk, zk, 1.24 * dk, k % 2 ? uB : uA, 3);
    } else {
      // 厢拱
      gongX(7.2 * dk, y, 3 * k * dk, 1.24 * dk, uA, 5);
      for (const x of [-3 * dk, 3 * dk]) dou(x, y + armH, 3 * k * dk, 1.3 * dk, 1.5 * dk, 0.9 * dk, uB);
    }
    y += lvl;
  }
  // 撑头木（最上一层出挑，承挑檐桁）+ 桁椀
  const proj = 3 * steps * dk;
  armZ(-1.5 * dk, proj + 0.6 * dk, y, dk, uB, false);
  y += lvl;
  const res = { mb, height: y + armH * 0.3, proj };
  void corner;
  _dgCache.set(key, res);
  return res;
}
