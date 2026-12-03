// 中式木构库：构件层。台基、踏跺垂带、望柱栏板、柱与柱础、彩画梁枋、雀替、斗拱、槅扇门窗、墙。
// 全部写入 Kit（按材质分桶），局部坐标：y 向上，正面 +Z，单位米。
import * as THREE from 'three';
import { box, boxC, cylinder, lathe, extrudeXY, hexa, quadAway, lerp, clamp, MeshBuilder } from './geom.js';
import { atlasRect, ATLAS } from '../materials/painted.js';

export const PI = Math.PI;
const uv4 = (r) => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
/** 盒子所有面映射到同一图集矩形 */
export const swatchUV = (name, inset = 4) => { const r = atlasRect('swatch', name, inset); return () => r; };

// ================================================================== 台基
/**
 * 矩形台基。x0..x1, z0..z1（局部），高 h。
 * @param {Kit} kit
 * @param {object} o { x0,x1,z0,z1,h, material:'marble'|'bluestone'|'brick', balustrade:bool, steps:[{side,at,width,n}], detail }
 * @returns {object} { top: h, openings }
 */
export function platform(kit, o) {
  const { x0, x1, z0, z1, h } = o;
  const matKey = o.material === 'marble' ? 'marble' : 'bluestone';
  const bodyKey = o.material === 'brick' ? 'brick' : matKey;
  const stone = kit.mb(matKey), body = kit.mb(bodyKey);
  const edgeW = Math.min(0.45, (x1 - x0) * 0.1);
  // 土衬石（略宽于台身，贴地）
  box(stone, [x0 - 0.08, -0.3, z0 - 0.08], [x1 + 0.08, 0.06, z1 + 0.08], { aux: [0.3, 0.5, 0.2, 3.03], faces: { bottom: false } });
  // 陡板（台身）
  const capH = Math.min(0.16, h * 0.25);
  if (h - capH > 0.07) box(body, [x0 + 0.03, 0.06, z0 + 0.03], [x1 - 0.03, h - capH, z1 - 0.03], { aux: [0.15, 0.3, 0.5, bodyKey === 'brick' ? 0 : 3.0 + Math.min(0.09, (h - capH) / 10)], faces: { top: false, bottom: false } });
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
  for (const st of o.steps || []) openings.push(steps(kit, { ...st, x0, x1, z0, z1, h, matKey, detail: o.detail, balustrade: o.balustrade }));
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
        balustrade(kit, [P(ta), P(tb)], { matKey, detail: o.detail, endPosts: true });
      }
    }
  }
  return { top: h, openings };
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
      balustrade(kit, [[pA.x, pA.y, pA.z], [pB.x, pB.y, pB.z]], { matKey, detail: o.detail, endPosts: true, drum: true });
    }
  }
  return { side, c, w: w + 2 * cw };
}

/**
 * 望柱栏板（汉白玉/青白石），沿折线 pts [[x,y,z],...]（y = 底面高度，可倾斜）。
 * o: { matKey, height(1.0), postSp(1.5), detail, endPosts, drum（末端抱鼓石） }
 */
export function balustrade(kit, pts, o = {}) {
  const st = kit.mb(o.matKey || 'marble');
  const H = o.height ?? 1.0, ps = o.postSp ?? 1.55, pw = 0.2;
  const det = o.detail ?? 1;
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
    box(st, [-0.16, 0, 0], [0.16, 0.12, Lh], { aux: [0.1, 0.7, 0.2, 0] });
    st.pop();
    for (let i = 0; i <= n; i++) {
      if (i === 0 && k > 0) continue;
      const z = (i / n) * Lh, y = z * slope;
      const isEnd = (k === 0 && i === 0) || (k === pts.length - 2 && i === n);
      if (!isEnd || o.endPosts !== false) post(st, 0, y + 0.12, z, pw, H + 0.25, det);
      if (isEnd && o.drum && i === n) {
        // 抱鼓石
        st.push(); st.translate(0, y + 0.12, z + 0.1);
        st.rotateY(PI / 2);
        const prof = [];
        for (let q = 0; q <= 10; q++) { const t = (q / 10) * PI; prof.push([Math.cos(t) * 0.35 + 0.35, Math.sin(t) * 0.35 + 0.25]); }
        prof.unshift([0.75, 0], [0.75, 0.25]); prof.push([-0.05, 0.25], [-0.05, 0]);
        extrudeXY(st, prof.reverse().map(([u, v]) => [u * 1.1, v * 1.2]), [], -0.09, 0.09, { aux: [0.1, 0.6, 0.2, 0] });
        st.pop();
      }
    }
    // 栏板（寻杖栏板：上部扶手 + 净瓶 + 下部华板）
    for (let i = 0; i < n; i++) {
      const za = (i / n) * Lh + pw / 2, zb = ((i + 1) / n) * Lh - pw / 2;
      if (zb - za < 0.2) continue;
      st.push(); st.translate(0, 0.12, 0); st.apply(shear);
      const L = zb - za;
      const outline = [[za, 0], [zb, 0], [zb, H * 0.88], [za, H * 0.88]];
      const holes = [];
      if (det > 0.3) {
        // 净瓶之间的透空
        const nv = 3, vw = 0.09;
        for (let q = 0; q < nv - 1; q++) {
          const s0 = za + 0.05 + (q / (nv - 1)) * (L - 0.1) + vw, s1 = za + 0.05 + ((q + 1) / (nv - 1)) * (L - 0.1) - vw;
          if (s1 - s0 > 0.06) holes.push([[s0, H * 0.58], [s1, H * 0.58], [s1, H * 0.74], [s0, H * 0.74]].map(([u, v]) => [u, v]));
        }
      }
      // 在 YZ 平面挤出：用 x 作挤出方向
      st.push(); st.rotateY(-PI / 2);
      // rotateY(-90°)：局部 x → 世界 +z
      extrudeXY(st, outline, holes, -0.07, 0.07, { aux: [0.15, 0.6, 0.3, 0] });
      st.pop();
      // 华板浮雕框（盒子凸起）
      if (det > 0.5) { box(st, [-0.085, H * 0.12, za + 0.08], [0.085, H * 0.5, zb - 0.08], { aux: [0.2, 0.5, 0.3, 0], faces: { bottom: false, top: false } }); }
      // 寻杖（扶手）
      box(st, [-0.06, H * 0.8, za - 0.02], [0.06, H * 0.9, zb + 0.02], { aux: [0.05, 0.9, 0.1, 0] });
      st.pop();
    }
    st.pop();
  }
}
function post(st, x, y, z, w, H, det) {
  // 望柱：柱身 + 柱头（莲瓣/云龙，用叠涩 + 宝珠近似）
  box(st, [x - w / 2, y, z - w / 2], [x + w / 2, y + H * 0.75, z + w / 2], { aux: [0.05, 0.8, 0.3, 0] });
  if (det > 0.3) {
    st.push(); st.translate(x, y + H * 0.75, z);
    lathe(st, [[w * 0.62, 0], [w * 0.62, H * 0.04], [w * 0.5, H * 0.06], [w * 0.55, H * 0.12], [w * 0.4, H * 0.18], [w * 0.45, H * 0.22], [w * 0.3, H * 0.25], [0.001, H * 0.26]], det > 0.7 ? 8 : 4, { aux: [0.1, 0.7, 0.2, 0], phase: PI / 4 });
    st.pop();
  } else box(st, [x - w / 2, y + H * 0.75, z - w / 2], [x + w / 2, y + H, z + w / 2]);
}

// ================================================================== 柱
/** 木柱 + 柱础。color: 'red'|'green'|'dark'；baseKey: 柱础石材 */
export function column(kit, x, z, y0, H, r, o = {}) {
  const det = o.detail ?? 1;
  const segs = Math.max(8, Math.round(18 * det));
  const mb = kit.mb(o.color || 'red');
  mb.push(); mb.translate(x, y0, z);
  cylinder(mb, r, r * 0.93, 0, H, segs, { aux: [0, 0.2, 0, 0] });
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

// ================================================================== 斗拱
const _dgCache = new Map();
/**
 * 一攒斗拱的几何（MeshBuilder，painted 图集 uv）。局部：x 沿面阔，z 向外，y 向上，原点 = 坐斗底中心。
 * kind: 'sandou'(一斗三升) | 'wucai'(五踩) | 'qicai'(七踩)；dk: 斗口(m)；pal: 0/1 青绿互换；grade: 'G'(金线)|'W'(墨线白粉)
 * 返回 { mb, height, proj }
 */
export function dougongGeometry(kind, dk, pal = 0, grade = 'G', corner = false) {
  const key = `${kind}:${dk.toFixed(3)}:${pal}:${grade}:${corner ? 1 : 0}`;
  if (_dgCache.has(key)) return _dgCache.get(key);
  const mb = new MeshBuilder();
  const A = atlasRect('swatch', (pal ? 'green' : 'blue') + grade, 4), B = atlasRect('swatch', (pal ? 'blue' : 'green') + grade, 4);
  const uA = () => A, uB = () => B;
  const steps = kind === 'qicai' ? 3 : kind === 'wucai' ? 2 : 0;
  const armH = 1.4 * dk, lvl = 2 * dk;
  // 斗：上方下收
  const dou = (x, y, z, w, d, hh, uv) => {
    const t = hh * 0.4, bot = hh * 0.6;
    box(mb, [x - w / 2, y + bot, z - d / 2], [x + w / 2, y + hh, z + d / 2], { uv });
    const a = [[x - w * 0.36, y, z - d * 0.36], [x + w * 0.36, y, z - d * 0.36], [x + w * 0.36, y, z + d * 0.36], [x - w * 0.36, y, z + d * 0.36]];
    const b = [[x - w / 2, y + bot, z - d / 2], [x + w / 2, y + bot, z - d / 2], [x + w / 2, y + bot, z + d / 2], [x - w / 2, y + bot, z + d / 2]];
    hexa(mb, a, b, () => uv4(uv()), undefined, false);
    void t;
  };
  // 拱（沿 x 的横拱）：两端下抹斜（卷杀）
  const gongX = (len, y, z, w, uv) => {
    const L = len / 2, e = dk * 0.9;
    const prof = [[-L, y + armH * 0.45], [-L + e * 0.4, y + armH * 0.12], [-L + e, y], [L - e, y], [L - e * 0.4, y + armH * 0.12], [L, y + armH * 0.45], [L, y + armH], [-L, y + armH]];
    const b0 = mb.count;
    extrudeXY(mb, prof, [], z - w / 2, z + w / 2);
    const r = uv();
    for (let i = b0; i < mb.count; i++) { mb.U.a[i * 2] = lerp(r[0], r[2], clamp((mb.P.a[i * 3] + L) / len, 0, 1)); mb.U.a[i * 2 + 1] = lerp(r[1], r[3], clamp((mb.P.a[i * 3 + 1] - y) / armH, 0, 1)); }
  };
  // 翘/昂（沿 z 的出挑构件），从 z0 到 z1，可带下垂昂嘴
  const armZ = (z0, z1, y, w, uv, ang = false) => {
    const b0 = mb.count;
    const prof = ang
      ? [[z0, y], [z1 - dk * 0.6, y], [z1 + dk * 0.9, y - dk * 0.9], [z1 + dk * 0.7, y - dk * 0.5], [z1, y + armH * 0.6], [z1, y + armH], [z0, y + armH]]
      : [[z0, y], [z1 - dk * 0.9, y], [z1 - dk * 0.3, y + armH * 0.15], [z1, y + armH * 0.45], [z1, y + armH], [z0, y + armH]];
    mb.push(); mb.rotateY(-PI / 2);
    // rotateY(-90°)：局部 x → 世界 +z
    extrudeXY(mb, prof, [], -w / 2, w / 2);
    mb.pop();
    const r = uv();
    for (let i = b0; i < mb.count; i++) { mb.U.a[i * 2] = lerp(r[0], r[2], clamp((mb.P.a[i * 3 + 2] - z0) / (z1 - z0 + dk), 0, 1)); mb.U.a[i * 2 + 1] = lerp(r[1], r[3], clamp((mb.P.a[i * 3 + 1] - y + dk) / (armH + dk), 0, 1)); }
  };
  // 坐斗
  dou(0, 0, 0, 3 * dk, 3 * dk, 2 * dk, uB);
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
    armZ(-1.5 * dk, 3 * (k + 1) * dk, y, dk, k % 2 ? uB : uA, !isTop && k >= 1);
    // 各跳上的横拱（瓜拱 + 万拱）
    for (let j = 0; j <= k; j++) {
      const zj = 3 * j * dk;
      if (j === k && k > 0) {
        // 新一跳端头的升 + 瓜拱
        dou(0, y - 0.0, zj, 1.4 * dk, 1.6 * dk, 0.9 * dk, uB);
      }
    }
    if (k < steps) {
      gongX(6.2 * dk, y, zk, 1.24 * dk, k % 2 ? uA : uB);
      for (const x of [-2.6 * dk, 2.6 * dk]) dou(x, y + armH, zk, 1.3 * dk, 1.5 * dk, 0.9 * dk, uB);
      if (k >= 1 || steps === 1) gongX(9.2 * dk, y + armH + 0.9 * dk, zk, 1.24 * dk, k % 2 ? uB : uA);
    } else {
      // 厢拱
      gongX(7.2 * dk, y, 3 * k * dk, 1.24 * dk, uA);
      for (const x of [-3 * dk, 3 * dk]) dou(x, y + armH, 3 * k * dk, 1.3 * dk, 1.5 * dk, 0.9 * dk, uB);
    }
    y += lvl;
  }
  // 撑头木 + 挑檐枋位置
  const proj = 3 * steps * dk;
  const res = { mb, height: y + armH * 0.5, proj };
  void corner;
  _dgCache.set(key, res);
  return res;
}
