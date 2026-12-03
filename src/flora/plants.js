// 近景小植物几何（北京初夏）：杂草丛、狗尾草、车前 / 蒲公英莲座、野花（紫花地丁、委陵菜、荠菜）、苔藓垫、
// 牡丹 / 芍药、白菜与葱（菜畦）、盆栽（石榴、修剪柑橘球）、落叶。
// 全部为真实尺寸（米），原点在根部，颜色是绝对线性反照率（顶点色），配合 flora/foliage.js 的 leafMaterial。
import * as THREE from 'three';
import { GeoBuilder, tube } from './util.js';

const V = THREE.Vector3;
export const lin = (r, g, b) => [Math.pow(r / 255, 2.2), Math.pow(g / 255, 2.2), Math.pow(b / 255, 2.2)];
const mulc = (c, k) => c.map((x) => x * k);
const mixc = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

/** 一片弯曲渐尖的草叶（条带） */
export function blade(B, rng, base, dirXZ, h, w, lean, o = {}) {
  const segs = o.segs ?? 5;
  const curl = o.curl ?? rng.range(0.2, 0.9);
  const twist = rng.range(-0.8, 0.8);
  const side0 = new V(-dirXZ.z, 0, dirXZ.x);
  const startI = B.n;
  let p = base.clone();
  let ang = lean;
  const dl = h / segs;
  const c0 = o.c0, c1 = o.c1;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ww = w * (1 - Math.pow(t, 1.4)) * (i === segs ? 0 : 1) + (i === segs ? 0 : 0.0004);
    const side = side0.clone().applyAxisAngle(new V(0, 1, 0), twist * t * 0.3);
    B.c = [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
    B.s = t * t * h * 0.08;
    B.a = 0.4 + 0.6 * Math.min(1, t * 1.6);
    B.v(p.x - side.x * ww, p.y, p.z - side.z * ww, 0, t);
    B.v(p.x + side.x * ww, p.y, p.z + side.z * ww, 1, t);
    ang += curl * dl / h * 1.6;
    p = p.clone().add(new V(dirXZ.x * Math.sin(ang) * dl, Math.cos(ang) * dl, dirXZ.z * Math.sin(ang) * dl));
  }
  for (let i = 0; i < segs; i++) { const a = startI + i * 2; B.tri(a, a + 1, a + 3); B.tri(a, a + 3, a + 2); }
  return p;
}

/** 叶片（中脉 + 两侧），dir 叶尖方向、nrm 叶面法线；shape：'lance' 披针 / 'oval' 卵圆 / 'lobed' 三裂 */
export function leaf(B, base, dir, nrm, len, wid, o = {}) {
  const rows = o.rows ?? 5;
  const side = new V().crossVectors(dir, nrm).normalize();
  const curl = o.curl ?? 0.12, fold = o.fold ?? 0.1;
  const shape = o.shape || 'lance';
  const startI = B.n;
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    let w;
    if (shape === 'oval') w = wid * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)), 0.6);
    else if (shape === 'lobed') w = wid * 0.5 * Math.pow(Math.sin(Math.PI * t), 0.7) * (0.75 + 0.25 * Math.cos(t * Math.PI * 4));
    else w = wid * 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.85)), 0.75);
    if (t < 0.02) w *= 0.3;
    const along = t * len, bend = curl * len * t * t;
    const cx = base.x + dir.x * along - nrm.x * bend, cy = base.y + dir.y * along - nrm.y * bend, cz = base.z + dir.z * along - nrm.z * bend;
    const fz = fold * w;
    B.v(cx - side.x * w + nrm.x * fz, cy - side.y * w + nrm.y * fz, cz - side.z * w + nrm.z * fz, 0, t);
    B.v(cx, cy, cz, 0.5, t);
    B.v(cx + side.x * w + nrm.x * fz, cy + side.y * w + nrm.y * fz, cz + side.z * w + nrm.z * fz, 1, t);
  }
  for (let r = 0; r < rows - 1; r++) {
    const a = startI + r * 3;
    B.tri(a, a + 1, a + 4); B.tri(a, a + 4, a + 3);
    B.tri(a + 1, a + 2, a + 5); B.tri(a + 1, a + 5, a + 4);
  }
}

/** 平面星形小花（朝 n） */
export function flowerHead(B, rng, p, n, r, { petal, center, petals = 5 }) {
  const t1 = Math.abs(n.y) < 0.9 ? new V(0, 1, 0) : new V(1, 0, 0);
  const u = new V().crossVectors(n, t1).normalize(), w = new V().crossVectors(n, u);
  const c = B.n;
  B.c = center; B.s = 0.014;
  B.v(p.x + n.x * r * 0.25, p.y + n.y * r * 0.25, p.z + n.z * r * 0.25, 0.5, 0.0);
  const N = petals * 2, rot0 = rng.range(0, 6.28);
  for (let i = 0; i < N; i++) {
    const a = rot0 + (i / N) * Math.PI * 2;
    const rr = i % 2 === 0 ? r : r * 0.45, drop = i % 2 === 0 ? -0.15 * r : 0;
    B.c = i % 2 === 0 ? petal : mixc(petal, center, 0.2);
    B.v(p.x + (u.x * Math.cos(a) + w.x * Math.sin(a)) * rr + n.x * drop, p.y + (u.y * Math.cos(a) + w.y * Math.sin(a)) * rr + n.y * drop,
      p.z + (u.z * Math.cos(a) + w.z * Math.sin(a)) * rr + n.z * drop, 0.5, 0.6);
  }
  for (let i = 0; i < N; i++) B.tri(c, c + 1 + i, c + 1 + ((i + 1) % N));
}

// ------------------------------------------------------------------ 杂草
const GREEN0 = lin(40, 54, 24), GREEN1 = lin(96, 116, 52), DRY0 = lin(90, 84, 56), DRY1 = lin(176, 160, 112);

/** 杂草丛（初夏：以绿为主，少量去年的枯叶） */
export function grassTuft(rng, { blades = 24, height = 0.3, radius = 0.06, dry = 0.12, detail = 1 } = {}) {
  const B = new GeoBuilder();
  const segs = detail >= 0.9 ? 5 : detail >= 0.45 ? 4 : 3;
  for (let i = 0; i < blades; i++) {
    const a = rng.range(0, Math.PI * 2), r = radius * Math.sqrt(rng.random());
    const base = new V(Math.cos(a) * r, 0, Math.sin(a) * r);
    const out = new V(Math.cos(a + rng.range(-0.6, 0.6)), 0, Math.sin(a + rng.range(-0.6, 0.6))).normalize();
    const isDry = rng.chance(dry), k = rng.range(0.8, 1.2);
    blade(B, rng, base, out, height * rng.range(0.45, 1.1), rng.range(0.003, 0.006), rng.range(0.08, 0.4) + (r / radius) * 0.45,
      { segs, c0: mulc(isDry ? DRY0 : GREEN0, k * 0.7), c1: mulc(isDry ? DRY1 : GREEN1, k), curl: rng.range(0.5, 1.6) });
  }
  return B.toGeometry();
}

/** 狗尾草：一丛草叶 + 几支弯垂的毛穗 */
export function foxtail(rng, { stems = 5, height = 0.45, detail = 1 } = {}) {
  const B = new GeoBuilder();
  for (let i = 0; i < 14; i++) {
    const a = rng.range(0, 6.28), out = new V(Math.cos(a), 0, Math.sin(a));
    blade(B, rng, new V(out.x * 0.02, 0, out.z * 0.02), out, height * rng.range(0.4, 0.75), rng.range(0.004, 0.007), rng.range(0.2, 0.6), { segs: 4, c0: mulc(GREEN0, 0.8), c1: GREEN1 });
  }
  const spikeCol = lin(150, 160, 90);
  for (let s = 0; s < stems; s++) {
    const a = rng.range(0, 6.28), lean = rng.range(0.1, 0.35);
    const h = height * rng.range(0.8, 1.15);
    const d = new V(Math.cos(a), 0, Math.sin(a));
    const p0 = new V(0, 0, 0), p1 = new V(d.x * h * lean * 0.5, h * 0.6, d.z * h * lean * 0.5), p2 = new V(d.x * h * lean * 1.4, h * 0.95, d.z * h * lean * 1.4);
    B.c = mulc(GREEN0, 1.1); B.s = 0.01;
    tube(B, [p0, p1, p2], (t) => 0.0016 * (1 - 0.4 * t), 3, { sway: (t) => t * 0.03 });
    // 毛穗：沿弯垂方向的一束细刺
    const tip = p2.clone(), dd = new V(d.x * 0.7, -0.45, d.z * 0.7).normalize();
    const L = rng.range(0.05, 0.08), nb = detail >= 0.9 ? 26 : 12;
    for (let k = 0; k < nb; k++) {
      const t = k / nb, c = tip.clone().addScaledVector(dd, t * L);
      const r = new V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
      B.c = mulc(spikeCol, rng.range(0.8, 1.1)); B.s = 0.03;
      blade(B, rng, c, new V(r.x, 0, r.z).normalize(), 0.012 * (1 - 0.5 * t) + 0.004, 0.0035, 1.2 + rng.range(-0.3, 0.3), { segs: 1, c0: spikeCol, c1: mulc(spikeCol, 1.2), curl: 0 });
    }
  }
  return B.toGeometry();
}

/** 车前 / 蒲公英莲座：贴地放射状宽叶，蒲公英带黄花 */
export function rosette(rng, { leaves = 9, r = 0.12, dandelion = false } = {}) {
  const B = new GeoBuilder();
  const c0 = lin(46, 70, 26), c1 = lin(80, 106, 44);
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * 6.28 + rng.range(-0.2, 0.2);
    const d = new V(Math.cos(a), rng.range(0.12, 0.35), Math.sin(a)).normalize();
    const n = new V(-d.x * d.y, 1 - d.y * d.y, -d.z * d.y).normalize();
    B.c = mulc(mixc(c0, c1, rng.random()), rng.range(0.85, 1.1)); B.s = 0.003; B.a = 0.7;
    leaf(B, new V(0, 0.004, 0), d, n, r * rng.range(0.7, 1.1), r * (dandelion ? 0.32 : 0.5), { shape: dandelion ? 'lobed' : 'oval', rows: 6, curl: -0.1 });
  }
  if (dandelion) {
    const nf = rng.int(1, 3);
    for (let f = 0; f < nf; f++) {
      const a = rng.range(0, 6.28), h = rng.range(0.08, 0.18);
      const tip = new V(Math.cos(a) * 0.03, h, Math.sin(a) * 0.03);
      B.c = lin(70, 96, 40); B.s = 0.01;
      tube(B, [new V(0, 0, 0), tip.clone().multiplyScalar(0.5).setY(h * 0.55), tip], 0.0015, 3, {});
      B.a = 1;
      for (let ring = 0; ring < 3; ring++) flowerHead(B, rng, tip.clone().add(new V(0, ring * 0.003, 0)), new V(0, 1, 0), 0.018 - ring * 0.005, { petal: lin(240, 196, 30), center: lin(220, 160, 20), petals: 9 });
    }
  }
  return B.toGeometry();
}

/** 野花丛：kind 'violet'（紫花地丁）/ 'yellow'（委陵菜）/ 'white'（荠菜 / 小白花） */
export function wildflowers(rng, { kind = 'violet', stems = 8, height = 0.14, detail = 1 } = {}) {
  const B = new GeoBuilder();
  const P = { violet: [lin(120, 70, 170), lin(240, 220, 120), 5], yellow: [lin(236, 196, 46), lin(200, 150, 30), 5], white: [lin(236, 234, 224), lin(220, 200, 90), 4] }[kind];
  const leafC = lin(52, 80, 32);
  for (let i = 0; i < 10; i++) {
    const a = rng.range(0, 6.28), d = new V(Math.cos(a), rng.range(0.3, 0.8), Math.sin(a)).normalize();
    const n = new V(-d.x * d.y, 1 - d.y * d.y, -d.z * d.y).normalize();
    B.c = mulc(leafC, rng.range(0.85, 1.2)); B.s = 0.004;
    leaf(B, new V(Math.cos(a) * 0.01, 0, Math.sin(a) * 0.01), d, n, rng.range(0.03, 0.06), rng.range(0.018, 0.03), { shape: kind === 'violet' ? 'oval' : 'lobed', rows: 4 });
  }
  for (let s = 0; s < stems; s++) {
    const a = rng.range(0, 6.28), r = rng.range(0, 0.05), h = height * rng.range(0.6, 1.1);
    const b0 = new V(Math.cos(a) * r, 0, Math.sin(a) * r), tip = b0.clone().add(new V(Math.cos(a) * h * 0.25, h, Math.sin(a) * h * 0.25));
    B.c = mulc(leafC, 1.1); B.s = 0.01;
    tube(B, [b0, b0.clone().lerp(tip, 0.5).add(new V(0, 0.01, 0)), tip], 0.0012, 3, { sway: (t) => t * 0.02 });
    const nn = new V(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize();
    const nh = kind === 'white' ? rng.int(3, 6) : 1;
    for (let k = 0; k < nh; k++) {
      const p = tip.clone().add(new V(rng.range(-0.012, 0.012), rng.range(-0.01, 0.005), rng.range(-0.012, 0.012)));
      flowerHead(B, rng, p, nn, kind === 'white' ? 0.004 : rng.range(0.008, 0.012), { petal: mulc(P[0], rng.range(0.85, 1.1)), center: P[1], petals: P[2] });
    }
  }
  return B.toGeometry();
}

/** 苔藓垫：贴地的绒状小丘 */
export function mossCushion(rng, { r = 0.15, h = 0.03 } = {}) {
  const B = new GeoBuilder();
  const n = Math.round(200 * (r / 0.15) ** 1.5);
  const dark = lin(30, 46, 14), light = lin(84, 104, 30);
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, Math.PI * 2), rr = r * Math.sqrt(rng.random());
    const dome = 1 - (rr / r) ** 2;
    const base = new V(Math.cos(a) * rr, h * 0.5 * dome, Math.sin(a) * rr);
    const k = rng.range(0.75, 1.25);
    blade(B, rng, base, new V(Math.cos(a), 0, Math.sin(a)), h * rng.range(0.5, 1.0) * (0.4 + 0.6 * dome), rng.range(0.003, 0.006), rng.range(0.1, 0.9) * (rr / r) + 0.1,
      { segs: 2, c0: mulc(dark, k * 0.7), c1: mulc(light, k), curl: rng.range(0.2, 0.8) });
  }
  return B.toGeometry();
}

// ------------------------------------------------------------------ 牡丹 / 芍药
export const PEONY_COLORS = {
  pink: [lin(236, 150, 172), lin(250, 210, 220)], red: [lin(170, 18, 40), lin(214, 60, 80)], white: [lin(240, 236, 226), lin(250, 246, 236)],
  purple: [lin(150, 40, 96), lin(200, 96, 150)], rose: [lin(214, 70, 110), lin(240, 140, 170)],
};

/** 重瓣大花：几轮杯状花瓣 + 花心黄蕊 */
function bigFlower(B, rng, p, n, r, cols, coarse = false) {
  const t1 = Math.abs(n.y) < 0.9 ? new V(0, 1, 0) : new V(1, 0, 0);
  const u = new V().crossVectors(n, t1).normalize(), w = new V().crossVectors(n, u);
  const rings = coarse ? 2 : 4;
  for (let ring = 0; ring < rings; ring++) {
    const k = ring / (rings - 1);
    const np = coarse ? 6 - ring : 7 + ring * 2;
    const rr = r * (1 - k * 0.55);
    const rise = 0.35 + k * 0.9; // 内圈更直立
    for (let i = 0; i < np; i++) {
      const a = (i / np) * Math.PI * 2 + ring * 0.7 + rng.range(-0.15, 0.15);
      const out = new V().addScaledVector(u, Math.cos(a)).addScaledVector(w, Math.sin(a));
      const d = out.clone().multiplyScalar(Math.cos(rise)).addScaledVector(n, Math.sin(rise)).normalize();
      const nrm = n.clone().multiplyScalar(Math.cos(rise)).addScaledVector(out, -Math.sin(rise)).normalize();
      B.c = mulc(mixc(cols[0], cols[1], k * 0.7 + rng.range(-0.1, 0.1)), rng.range(0.9, 1.05)); B.s = 0.01; B.a = 1 - k * 0.3;
      leaf(B, p.clone().addScaledVector(out, r * 0.08), d, nrm, rr * (coarse ? 1.1 : 1), rr * (coarse ? 1.15 : 0.95), { shape: 'oval', rows: coarse ? 3 : 4, curl: -0.25, fold: 0.25 });
    }
  }
  if (coarse) return; // 远景：花心黄蕊不足一像素
  B.c = lin(230, 190, 60); B.a = 0.8;
  flowerHead(B, rng, p.clone().addScaledVector(n, r * 0.25), n, r * 0.22, { petal: lin(236, 196, 70), center: lin(200, 150, 40), petals: 8 });
}

/** 牡丹（木本，0.7–1.0 m）/ 芍药（草本，更直立、花茎更长）
 *  detail < 0.15 为远景粗级（第 6 轮）：叶数约 1/3、每叶只留一组三裂、不做叶柄与花梗、花只两轮瓣，
 *  三角形约为中级的 1/8，用于镜头 1 等俯视远处的牡丹台（投影 3–12 px）。 */
export function peony(rng, { color = 'pink', herb = false, h = 0.8, r = 0.5, flowers = 9, detail = 1 } = {}) {
  const B = new GeoBuilder();
  const coarse = detail < 0.15;
  const cols = PEONY_COLORS[color] || PEONY_COLORS.pink;
  const leafA = lin(38, 66, 28), leafB = lin(78, 104, 50);
  const stemC = herb ? lin(84, 70, 40) : lin(78, 60, 44);
  const nStems = herb ? 12 : 9;
  const stems = [];
  // 枝 / 茎：从根部扇形长出，顶端落在半球形冠面上
  for (let s = 0; s < nStems; s++) {
    const a = (s / nStems) * 6.28 + rng.range(-0.3, 0.3);
    const el = rng.range(herb ? 0.15 : 0.1, 1.0); // 冠面上的"纬度"：0 外缘低，1 顶部
    const tr = r * Math.cos(el * 1.25), th = h * (0.45 + 0.55 * Math.sin(el * 1.4));
    const d = new V(Math.cos(a), 0, Math.sin(a));
    const p0 = new V(d.x * 0.04, 0, d.z * 0.04), p2 = new V(d.x * tr, th, d.z * tr);
    const p1 = new V(d.x * tr * 0.35, th * 0.55, d.z * tr * 0.35);
    B.c = stemC; B.s = 0; B.a = 0.5;
    if (!coarse) tube(B, [p0, p1, p2], (t) => (herb ? 0.0045 : 0.009) * (1 - 0.5 * t), 3, { sway: (t) => t * 0.015 });
    stems.push({ p0, p1, p2, a });
  }
  const along = (st, t) => (t < 0.5 ? st.p0.clone().lerp(st.p1, t * 2) : st.p1.clone().lerp(st.p2, t * 2 - 1));
  // 二回三出复叶：叶柄 → 3 组 × 3 片裂叶，铺满冠面
  const nLeaves = coarse ? (herb ? 16 : 22) : Math.round((herb ? 40 : 52) * (0.6 + 0.4 * detail));
  for (let l = 0; l < nLeaves; l++) {
    const st = stems[l % nStems];
    const t = rng.range(0.1, 0.95);
    const base = along(st, t);
    const la = st.a + rng.range(-1.3, 1.3);
    const ld = new V(Math.cos(la), rng.range(0.15, 0.55), Math.sin(la)).normalize();
    const plen = rng.range(0.06, 0.12);
    const pe = base.clone().addScaledVector(ld, plen);
    B.c = mulc(leafA, 1.2); B.s = 0.01; B.a = 0.6;
    if (!coarse) tube(B, [base, pe], 0.0022, 3, {});
    for (let g = -1; g <= 1; g++) {
      if (coarse && g !== 0) continue; // 远景：一组三裂、叶片放大补足冠面覆盖
      const gd = ld.clone().applyAxisAngle(new V(0, 1, 0), g * 0.75).setY(ld.y * 0.5 - Math.abs(g) * 0.1).normalize();
      const gb = pe.clone().addScaledVector(gd, g === 0 ? 0.02 : 0.03);
      for (let k = -1; k <= 1; k++) {
        const kd = gd.clone().applyAxisAngle(new V(0, 1, 0), k * 0.55).add(new V(0, k === 0 ? 0.05 : -0.08, 0)).normalize();
        const n = new V(-kd.x * kd.y, 1 - kd.y * kd.y, -kd.z * kd.y).normalize();
        const outer = Math.min(1, base.length() / Math.max(r, h));
        B.c = mulc(mixc(leafA, leafB, rng.random()), rng.range(0.85, 1.1) * (0.8 + 0.25 * outer)); B.s = 0.012 * t; B.a = 0.45 + 0.55 * t;
        const ks = coarse ? 1.7 : 1;
        leaf(B, gb, kd, n, rng.range(0.1, 0.15) * (herb ? 0.85 : 1) * ks, rng.range(0.05, 0.07) * ks * (coarse ? 1.3 : 1), { shape: coarse ? 'oval' : herb ? 'lance' : 'lobed', rows: coarse ? 3 : detail >= 0.9 ? 6 : 4, curl: 0.18, fold: 0.15 });
      }
    }
  }
  // 花：开在枝顶，略高于叶冠；芍药另有花梗
  for (let f = 0; f < flowers; f++) {
    const st = stems[(f * 5) % nStems];
    const tip = st.p2;
    const p = tip.clone().add(new V(rng.range(-0.03, 0.03), herb ? rng.range(0.05, 0.1) : rng.range(0.02, 0.05), rng.range(-0.03, 0.03)));
    const n = new V(tip.x * 1.2, 1, tip.z * 1.2).normalize();
    B.c = stemC; B.a = 0.7; if (!coarse) tube(B, [tip, p], herb ? 0.003 : 0.005, 3, {});
    const bud = rng.chance(herb ? 0.3 : 0.12);
    if (bud) { if (!coarse) { B.c = herb ? mulc(cols[0], 0.8) : lin(70, 96, 46); B.a = 1; addGeo(B, new THREE.SphereGeometry(0.022, 7, 5), p); } }
    else bigFlower(B, rng, p, n, (herb ? 0.065 : 0.085) * rng.range(0.85, 1.15), cols, coarse);
  }
  return B.toGeometry();
}

/** 把 three 几何（无色）加入 GeoBuilder，平移到 p */
function addGeo(B, g, p) {
  const pa = g.attributes.position, base = B.n;
  for (let i = 0; i < pa.count; i++) B.v(pa.getX(i) + p.x, pa.getY(i) + p.y, pa.getZ(i) + p.z, 0.5, 0.5);
  if (g.index) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) B.tri(base + ix[i], base + ix[i + 1], base + ix[i + 2]); }
  else for (let i = 0; i < pa.count; i += 3) B.tri(base + i, base + i + 1, base + i + 2);
  g.dispose();
}

// ------------------------------------------------------------------ 菜畦作物
/** 白菜：一棵直立包心的叶丛 */
export function cabbage(rng, { r = 0.16 } = {}) {
  const B = new GeoBuilder();
  const outer = lin(46, 84, 32), inner = lin(170, 190, 110), rib = lin(200, 210, 170);
  const n = 18;
  for (let i = 0; i < n; i++) {
    const k = i / n;
    const a = i * 2.4;
    const up = 0.5 + k * 0.45;
    const d = new V(Math.cos(a) * (1 - up), up, Math.sin(a) * (1 - up)).normalize();
    const nrm = new V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(-1).addScaledVector(d, 0.2).normalize();
    B.c = mixc(outer, inner, k * 0.8); B.s = 0.003; B.a = 0.5 + 0.5 * (1 - k);
    leaf(B, new V(Math.cos(a) * 0.02, 0.005, Math.sin(a) * 0.02), d, nrm.multiplyScalar(-1), r * (1.6 - k * 0.6), r * (1.1 - k * 0.4), { shape: 'oval', rows: 5, curl: -0.3 + k * 0.5, fold: 0.3 });
  }
  void rib;
  return B.toGeometry();
}

/** 一行葱：若干细管叶 */
export function scallions(rng, { len = 1.0, n = 14 } = {}) {
  const B = new GeoBuilder();
  const c0 = lin(150, 170, 120), c1 = lin(60, 100, 40);
  for (let i = 0; i < n; i++) {
    const z = -len / 2 + (i + 0.5) * (len / n) + rng.range(-0.02, 0.02);
    for (let k = 0; k < 4; k++) {
      const a = rng.range(0, 6.28), lean = rng.range(0.05, 0.3), h = rng.range(0.22, 0.36);
      const p0 = new V(rng.range(-0.01, 0.01), 0, z), p2 = p0.clone().add(new V(Math.cos(a) * lean * h, h, Math.sin(a) * lean * h));
      B.c = mixc(c0, c1, 0.6); B.s = 0.01;
      tube(B, [p0, p0.clone().lerp(p2, 0.5).add(new V(0, 0.02, 0)), p2], (t) => 0.0045 * (1 - 0.7 * t), 4, { sway: (t) => t * 0.02 });
    }
  }
  return B.toGeometry();
}

// ------------------------------------------------------------------ 盆栽植物（盆另建）
/** 石榴（盆栽小树）：短干、圆冠、橙红花；h 总高（不含盆） */
export function pomegranate(rng, { h = 1.1, r = 0.45, flowers = 18, detail = 1 } = {}) {
  const B = new GeoBuilder();
  const bark = lin(84, 66, 50);
  const crownC = new V(0, h * 0.62, 0);
  // 主干 + 3–5 分枝
  B.c = bark; B.s = 0;
  const trunkTop = new V(rng.range(-0.04, 0.04), h * 0.38, rng.range(-0.04, 0.04));
  tube(B, [new V(0, 0, 0), new V(0.02, h * 0.18, -0.01), trunkTop], (t) => 0.03 * (1 - 0.4 * t), 5, {});
  const nb = rng.int(3, 5);
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * 6.28 + rng.range(-0.3, 0.3);
    const e = crownC.clone().add(new V(Math.cos(a) * r * 0.55, rng.range(-0.05, 0.15), Math.sin(a) * r * 0.55));
    tube(B, [trunkTop, trunkTop.clone().lerp(e, 0.5).add(new V(0, 0.06, 0)), e], (t) => 0.016 * (1 - 0.6 * t), 4, { sway: (t) => t * 0.004 });
  }
  const leafA = lin(40, 70, 26), leafB = lin(76, 108, 40);
  // 细枝：从各分枝端向冠面辐射，叶沿细枝对生成簇（不再是悬空散叶）
  const nTw = Math.round(26 * (0.6 + 0.4 * detail));
  const perTw = Math.round(34 * (0.6 + 0.4 * detail));
  const twigs = [];
  for (let i = 0; i < nTw; i++) {
    const u = new V(rng.range(-1, 1), rng.range(-0.5, 1), rng.range(-1, 1)).normalize();
    const e = crownC.clone().add(new V(u.x * r, u.y * r * 0.75, u.z * r).multiplyScalar(rng.range(0.85, 1.05)));
    const s0 = crownC.clone().add(new V(u.x * r, u.y * r * 0.75, u.z * r).multiplyScalar(0.3));
    twigs.push([s0, e, u]);
    B.c = bark; B.s = 0.005; B.a = 0.6;
    tube(B, [s0, s0.clone().lerp(e, 0.5).add(new V(0, 0.03, 0)), e], (t) => 0.006 * (1 - 0.6 * t), 3, { sway: (t) => 0.004 + t * 0.01 });
    for (let k = 0; k < perTw; k++) {
      const t = rng.range(0.25, 1.0);
      const p = s0.clone().lerp(e, t).add(new V(rng.range(-0.04, 0.04), rng.range(-0.03, 0.04), rng.range(-0.04, 0.04)));
      const d = u.clone().multiplyScalar(0.6).add(new V(rng.range(-1, 1), rng.range(-0.2, 0.8), rng.range(-1, 1))).normalize();
      const n0 = u.clone().addScaledVector(d, -u.dot(d));
      const outerK = t;
      B.c = mulc(mixc(leafA, leafB, rng.random()), 0.75 + 0.35 * outerK); B.s = 0.01 + 0.01 * t; B.a = 0.4 + 0.6 * outerK;
      leaf(B, p, d, n0.lengthSq() > 0.01 ? n0.normalize() : new V(0, 1, 0), rng.range(0.05, 0.075), 0.022, { rows: 3, curl: 0.1 });
    }
  }
  // 花：喇叭形橙红花，开在细枝上（萼筒 + 花瓣）
  for (let f = 0; f < flowers; f++) {
    const [s0, e, u] = twigs[(f * 7) % twigs.length];
    const p = s0.clone().lerp(e, rng.range(0.7, 1.02));
    const n = u.clone().add(new V(rng.range(-0.4, 0.4), 0.3, rng.range(-0.4, 0.4))).normalize();
    B.a = 1; B.s = 0.012;
    B.c = lin(200, 50, 24);
    const g = new THREE.ConeGeometry(0.011, 0.028, 6); g.rotateX(-Math.PI / 2); g.lookAt(n); // 尖端朝枝内
    addGeo(B, g, p);
    flowerHead(B, rng, p.clone().addScaledVector(n, 0.014), n, 0.022, { petal: lin(232, 70, 30), center: lin(240, 200, 60), petals: 6 });
  }
  return B.toGeometry();
}

/** 修剪柑橘球（西洋楼方木桶栽）：圆球形树冠 + 橙色果 */
export function citrus(rng, { h = 1.6, r = 0.5, fruits = 24, detail = 1 } = {}) {
  const B = new GeoBuilder();
  B.c = lin(90, 74, 56); B.s = 0;
  const c = new V(0, h - r, 0);
  tube(B, [new V(0, 0, 0), new V(0.01, (h - r) * 0.5, 0), new V(0, h - r * 1.3, 0)], (t) => 0.035 * (1 - 0.3 * t), 6, {});
  const leafA = lin(24, 48, 22), leafB = lin(54, 84, 36);
  const nLeaf = Math.round(1700 * (0.4 + 0.6 * detail));
  for (let i = 0; i < nLeaf; i++) {
    const u = new V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
    const p = c.clone().addScaledVector(u, r * rng.range(0.7, 1.0));
    const d = new V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
    const n = u.clone().addScaledVector(d, -u.dot(d)).normalize();
    const outerK = p.distanceTo(c) / r;
    B.c = mulc(mixc(leafA, leafB, rng.random()), 0.7 + 0.35 * outerK); B.s = 0.004; B.a = 0.4 + 0.6 * outerK;
    leaf(B, p, d, n.lengthSq() > 0.01 ? n : new V(0, 1, 0), rng.range(0.07, 0.1), 0.042, { shape: 'oval', rows: 3, curl: 0.1 });
  }
  for (let f = 0; f < fruits; f++) {
    const u = new V(rng.range(-1, 1), rng.range(-0.6, 1), rng.range(-1, 1)).normalize();
    B.c = mulc(lin(236, 130, 20), rng.range(0.85, 1.05)); B.a = 1; B.s = 0.004;
    addGeo(B, new THREE.IcosahedronGeometry(0.035, 1), c.clone().addScaledVector(u, r * 0.98));
  }
  return B.toGeometry();
}

/** 落叶一小片：r 米半径内散落 n 片微卷的干叶（槐 / 柳 / 杨的混合色），贴地 */
export function leafLitter(rng, { n = 14, r = 0.5, len = 0.06 } = {}) {
  const B = new GeoBuilder();
  const cols = [lin(150, 120, 60), lin(120, 96, 50), lin(170, 150, 80), lin(110, 120, 56), lin(96, 76, 44)];
  for (let i = 0; i < n; i++) {
    B.c = mulc(rng.pick(cols), rng.range(0.8, 1.1)); B.s = 0; B.a = 0.8;
    const [dx, dz] = rng.disk();
    const a = rng.range(0, 6.28), l = len * rng.range(0.7, 1.3);
    const d = new V(Math.cos(a), rng.range(-0.05, 0.12), Math.sin(a)).normalize();
    const c = new V(dx * r, 0.006 + rng.range(0, 0.006), dz * r);
    leaf(B, c.clone().addScaledVector(d, -l * 0.5), d, new V(rng.range(-0.2, 0.2), 1, rng.range(-0.2, 0.2)).normalize(), l, l * 0.45, { shape: 'oval', rows: 4, curl: -0.3, fold: 0.45 });
  }
  return B.toGeometry();
}
