// 第 9 轮（understory）：树下与路边地被的近景几何（北京初夏乡土地被）。
//   seedGrass  带穗的禾草丛（早熟禾 / 野燕麦一类：细叶 + 几支疏散圆锥花序）
//   hosta      玉簪（宽卵形叶、弧形叶脉、长叶柄，成丛半球形）
//   eryuelan   二月兰（花期已近尾声：几支紫花 + 细长角果，基部羽裂叶）
//   twigs      落枝碎枝（贴地的细枝，带分叉）
//   needles    松针落叶层（贴地的褐色细针）
//   pebbles    小石（半埋的不规则卵石，带苔斑）
//   rootMoss   树根颈处的苔藓垫（成片低矮绒状，比 plants.mossCushion 扁、更碎）
// 全部是真实尺寸（米），原点在根部，颜色为线性反照率（顶点色，GeoBuilder 存一半），配合 flora/foliage.js 的 leafMaterial；
// 石头与枝条用 understory.js 里的 groundDebrisMaterial（同样读顶点色）。
import * as THREE from 'three';
import { GeoBuilder, tube } from './util.js';
import { blade, leaf, flowerHead, lin } from './plants.js';
import { RNG } from '../core/rng.js';

const V = THREE.Vector3;
const mulc = (c, k) => c.map((x) => x * k);
const mixc = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

const G0 = lin(38, 52, 22), G1 = lin(98, 118, 50), DRY0 = lin(96, 86, 56), DRY1 = lin(184, 166, 116);

/**
 * 带穗禾草丛。height 叶层高，panicles 花序数（0 = 无穗），detail 控制分段。
 * 穗是一根细秆 + 疏散的小枝，小穗是两片细小的叶状片（黄绿到稻草色）。
 */
export function seedGrass(rng, { blades = 30, height = 0.35, radius = 0.07, panicles = 4, dry = 0.15, detail = 1 } = {}) {
  const B = new GeoBuilder();
  const segs = detail >= 0.9 ? 5 : detail >= 0.45 ? 3 : 2;
  for (let i = 0; i < blades; i++) {
    const a = rng.range(0, Math.PI * 2), r = radius * Math.sqrt(rng.random());
    const base = new V(Math.cos(a) * r, 0, Math.sin(a) * r);
    const out = new V(Math.cos(a + rng.range(-0.5, 0.5)), 0, Math.sin(a + rng.range(-0.5, 0.5))).normalize();
    const isDry = rng.chance(dry), k = rng.range(0.78, 1.2);
    blade(B, rng, base, out, height * rng.range(0.4, 1.05), rng.range(0.0025, 0.005), rng.range(0.05, 0.35) + (r / radius) * 0.5,
      { segs, c0: mulc(isDry ? DRY0 : G0, k * 0.7), c1: mulc(isDry ? DRY1 : G1, k), curl: rng.range(0.6, 1.8) });
  }
  const stemC = lin(104, 116, 60), spC0 = lin(122, 124, 70), spC1 = lin(160, 146, 100);
  for (let p = 0; p < panicles; p++) {
    const a = rng.range(0, 6.28), lean = rng.range(0.05, 0.25), h = height * rng.range(1.25, 1.7);
    const d = new V(Math.cos(a), 0, Math.sin(a));
    const pts = [];
    for (let i = 0; i <= 4; i++) { const t = i / 4; pts.push(new V(d.x * h * lean * t * t, h * t, d.z * h * lean * t * t)); }
    B.c = mulc(stemC, rng.range(0.85, 1.1)); B.s = 0.02; B.a = 0.9;
    tube(B, pts, (t) => 0.0013 * (1 - 0.5 * t), 3, { sway: (t) => 0.01 + t * 0.05 });
    // 圆锥花序：顶端 30% 段上分出 6–12 根细枝，每枝 2–4 个小穗
    const top = pts[4], axis = new V().subVectors(pts[4], pts[3]).normalize();
    const nb = detail >= 0.9 ? rng.int(7, 12) : 5;
    const ripe = rng.random();
    for (let b = 0; b < nb; b++) {
      const t = b / nb;
      const at = top.clone().addScaledVector(axis, -h * 0.28 * t);
      const ba = rng.range(0, 6.28);
      const bd = new V(Math.cos(ba), 0.25 + rng.range(-0.2, 0.3), Math.sin(ba)).normalize();
      const bl = (0.025 + 0.05 * t) * rng.range(0.7, 1.2);
      const end = at.clone().addScaledVector(bd, bl).add(new V(0, -bl * 0.25, 0));
      B.c = mulc(stemC, 1.1); B.s = 0.06;
      // 细枝：单片极窄条带（比管省三角形）
      const side = new V(-bd.z, 0, bd.x).normalize().multiplyScalar(0.0005);
      const i0 = B.v(at.x - side.x, at.y, at.z - side.z, 0, 0), i1 = B.v(at.x + side.x, at.y, at.z + side.z, 1, 0);
      const i2 = B.v(end.x - side.x, end.y, end.z - side.z, 0, 1), i3 = B.v(end.x + side.x, end.y, end.z + side.z, 1, 1);
      B.tri(i0, i1, i3); B.tri(i0, i3, i2);
      const ns = detail >= 0.9 ? rng.int(2, 4) : 1;
      for (let s = 0; s < ns; s++) {
        const sp = at.clone().lerp(end, 0.45 + 0.55 * (s + 1) / ns);
        const c = mixc(spC0, spC1, Math.min(1, ripe * 0.8 + rng.range(0, 0.3)));
        blade(B, rng, sp, new V(bd.x, 0, bd.z).normalize(), rng.range(0.006, 0.01), 0.0018, 1.0 + rng.range(-0.3, 0.4), { segs: 1, c0: c, c1: mulc(c, 1.12), curl: 0.2 });
      }
    }
  }
  return B.toGeometry();
}

/**
 * 玉簪：10–18 片宽卵形叶，叶柄从中心斜出、叶片外弯下垂，成半球形丛。初夏未开花。
 * r 丛半径（米）。叶色偏亮黄绿（Hosta plantaginea），蜡质。
 */
export function hosta(rng, { leaves = 14, r = 0.28, detail = 1 } = {}) {
  const B = new GeoBuilder();
  const rows = detail >= 0.9 ? 8 : 5;
  const cA = lin(42, 70, 22), cB = lin(74, 104, 36), cY = lin(96, 112, 44), petC = lin(96, 118, 60);
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * 6.28 + rng.range(-0.25, 0.25);
    const inner = i % 3 === 0;            // 内圈叶更直立、更短
    const rise = inner ? rng.range(0.9, 1.25) : rng.range(0.45, 0.8);
    const pl = r * (inner ? 0.45 : 0.6) * rng.range(0.85, 1.15);  // 叶柄长
    const out = new V(Math.cos(a), 0, Math.sin(a));
    const pTop = new V(out.x * pl * Math.cos(rise * 0.75), pl * Math.sin(rise) * 0.9 + 0.01, out.z * pl * Math.cos(rise * 0.75));
    B.c = mulc(petC, rng.range(0.85, 1.1)); B.s = 0.01; B.a = 0.7;
    tube(B, [new V(0, 0, 0), new V(out.x * pl * 0.25, pTop.y * 0.55, out.z * pl * 0.25), pTop], (t) => 0.0035 * (1 - 0.3 * t), 3, { sway: (t) => t * 0.012 });
    // 叶片：从叶柄顶端朝外、略下倾；叶面法线朝上偏外
    const dir = new V(out.x, inner ? 0.35 : rng.range(-0.15, 0.15), out.z).normalize();
    const side = new V(-out.z, 0, out.x);
    const nrm = new V().crossVectors(side, dir).normalize();
    if (nrm.y < 0) nrm.negate();
    const len = r * (inner ? 0.62 : 0.75) * rng.range(0.85, 1.12);
    // 叶色逐片不同：深绿 / 中绿，少数偏黄（老叶）
    const lc = rng.chance(0.15) ? mixc(cB, cY, rng.random()) : mixc(cA, cB, rng.random());
    B.c = mulc(lc, rng.range(0.72, 1.1)); B.s = 0.03; B.a = inner ? 0.7 : 0.95;
    leaf(B, pTop, dir, nrm, len, len * rng.range(0.62, 0.75), { shape: 'oval', rows, curl: inner ? 0.18 : 0.32, fold: 0.22 });
  }
  return B.toGeometry();
}

/** 二月兰（诸葛菜）：初夏花期末尾，4–8 支茎，顶端零星淡紫花 + 细长角果；基部羽裂叶 */
export function eryuelan(rng, { stems = 6, height = 0.38, flowers = 5, detail = 1 } = {}) {
  const B = new GeoBuilder();
  const leafC = lin(52, 84, 34), stemC = lin(84, 110, 56), podC = lin(110, 128, 66);
  const petal = lin(158, 132, 206), center = lin(220, 200, 120);
  for (let i = 0; i < 9; i++) {
    const a = rng.range(0, 6.28), d = new V(Math.cos(a), rng.range(0.25, 0.6), Math.sin(a)).normalize();
    const n = new V(-d.x * d.y, 1 - d.y * d.y, -d.z * d.y).normalize();
    B.c = mulc(leafC, rng.range(0.85, 1.15)); B.s = 0.006; B.a = 0.7;
    leaf(B, new V(Math.cos(a) * 0.01, 0, Math.sin(a) * 0.01), d, n, rng.range(0.07, 0.11), rng.range(0.035, 0.05), { shape: 'lobed', rows: detail >= 0.9 ? 6 : 4, curl: 0.15 });
  }
  let fl = 0;
  for (let s = 0; s < stems; s++) {
    const a = rng.range(0, 6.28), r = rng.range(0, 0.04), h = height * rng.range(0.7, 1.1), lean = rng.range(0.05, 0.25);
    const b0 = new V(Math.cos(a) * r, 0, Math.sin(a) * r);
    const pts = [];
    for (let i = 0; i <= 4; i++) { const t = i / 4; pts.push(b0.clone().add(new V(Math.cos(a) * h * lean * t * t, h * t, Math.sin(a) * h * lean * t * t))); }
    B.c = mulc(stemC, rng.range(0.9, 1.1)); B.s = 0.02; B.a = 0.9;
    tube(B, pts, (t) => 0.0022 * (1 - 0.4 * t), 3, { sway: (t) => t * 0.04 });
    // 茎生叶（抱茎）两片
    for (let k = 0; k < 2; k++) {
      const p = pts[1 + k], la = a + (k ? 2.6 : -0.5);
      const d = new V(Math.cos(la), 0.4, Math.sin(la)).normalize(), n = new V(-d.x * d.y, 1 - d.y * d.y, -d.z * d.y).normalize();
      B.c = mulc(leafC, 1.05); B.s = 0.02;
      leaf(B, p, d, n, 0.05, 0.03, { shape: 'oval', rows: 4, curl: 0.1 });
    }
    // 顶端：角果（细长条，斜上）+ 少量花
    const tip = pts[4];
    const np = rng.int(3, 6);
    for (let k = 0; k < np; k++) {
      const pa = rng.range(0, 6.28), at = tip.clone().add(new V(0, -k * 0.018, 0));
      const pd = new V(Math.cos(pa) * 0.6, 1, Math.sin(pa) * 0.6).normalize();
      blade(B, rng, at, new V(pd.x, 0, pd.z).normalize(), rng.range(0.04, 0.07), 0.0014, 0.55, { segs: 2, c0: podC, c1: mulc(podC, 1.15), curl: 0.3 });
    }
    if (fl < flowers && rng.chance(0.85)) {
      const nf = rng.int(1, 3);
      for (let k = 0; k < nf && fl < flowers; k++, fl++) {
        const p = tip.clone().add(new V(rng.range(-0.012, 0.012), 0.008 + k * 0.006, rng.range(-0.012, 0.012)));
        const nn = new V(Math.cos(a) * 0.7 + rng.range(-0.3, 0.3), 0.8, Math.sin(a) * 0.7 + rng.range(-0.3, 0.3)).normalize();
        B.a = 1;
        flowerHead(B, rng, p, nn, rng.range(0.011, 0.014), { petal: mulc(petal, rng.range(0.85, 1.1)), center, petals: 4 });
      }
    }
  }
  return B.toGeometry();
}

/** 落枝碎枝：n 根贴地细枝（带一两个分叉），散在半径 r 内 */
export function twigs(rng, { n = 8, r = 0.5, detail = 1 } = {}) {
  const B = new GeoBuilder({ sway: false });
  const cols = [lin(70, 58, 46), lin(92, 80, 64), lin(56, 48, 40), lin(110, 98, 80)];
  const radial = detail >= 0.9 ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const [dx, dz] = rng.disk();
    const c = new V(dx * r, 0, dz * r);
    const a = rng.range(0, 6.28), L = rng.range(0.08, 0.32), rad = rng.range(0.0025, 0.006) * (0.6 + L * 2);
    const d = new V(Math.cos(a), 0, Math.sin(a));
    const pts = [];
    const segs = 4;
    let bend = rng.range(-0.4, 0.4);
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const off = new V(-d.z, 0, d.x).multiplyScalar(Math.sin(t * 3.14) * bend * L * 0.15);
      pts.push(c.clone().addScaledVector(d, (t - 0.5) * L).add(off).setY(rad * 0.7 + Math.sin(t * 3.14) * rng.range(0, 0.006)));
    }
    B.c = mulc(rng.pick(cols), rng.range(0.8, 1.15)); B.a = 0.75;
    tube(B, pts, (t) => rad * (1 - 0.45 * t), radial, {});
    // 分叉
    if (rng.chance(0.6)) {
      const k = rng.int(1, 3), p = pts[k];
      const ba = a + rng.sign() * rng.range(0.4, 0.9), bl = L * rng.range(0.25, 0.5);
      const bd = new V(Math.cos(ba), 0, Math.sin(ba));
      tube(B, [p, p.clone().addScaledVector(bd, bl * 0.5).setY(rad * 0.6), p.clone().addScaledVector(bd, bl).setY(rad * 0.4)], (t) => rad * 0.55 * (1 - 0.5 * t), 3, {});
    }
  }
  return B.toGeometry();
}

/** 松针落叶层：贴地的褐色细针（两针一束），半径 r */
export function needles(rng, { n = 90, r = 0.35 } = {}) {
  const B = new GeoBuilder({ sway: false });
  const cols = [lin(120, 82, 46), lin(150, 108, 62), lin(96, 66, 40), lin(168, 132, 80)];
  for (let i = 0; i < n; i++) {
    const [dx, dz] = rng.disk();
    const c = new V(dx * r, 0.003 + rng.range(0, 0.006), dz * r);
    const a = rng.range(0, 6.28), L = rng.range(0.07, 0.13);
    const col = mulc(rng.pick(cols), rng.range(0.8, 1.1));
    B.a = 0.8;
    for (const s of [-1, 1]) {
      const d = new V(Math.cos(a + s * 0.08), 0, Math.sin(a + s * 0.08));
      const side = new V(-d.z, 0, d.x).multiplyScalar(0.0007);
      const p0 = c, p1 = c.clone().addScaledVector(d, L).setY(c.y + rng.range(-0.002, 0.004));
      B.c = col;
      const i0 = B.v(p0.x - side.x, p0.y, p0.z - side.z, 0, 0), i1 = B.v(p0.x + side.x, p0.y, p0.z + side.z, 1, 0);
      const i2 = B.v(p1.x - side.x, p1.y, p1.z - side.z, 0, 1), i3 = B.v(p1.x + side.x, p1.y, p1.z + side.z, 1, 1);
      B.tri(i0, i1, i3); B.tri(i0, i3, i2);
    }
  }
  return B.toGeometry();
}

/** 小石：n 块半埋的不规则卵石（变形的二十面体），半径 r 内；moss 苔斑比例 */
export function pebbles(rng, { n = 5, r = 0.35, size = 0.06, moss = 0.35, detail = 1 } = {}) {
  const B = new GeoBuilder({ sway: false });
  const ico = new THREE.IcosahedronGeometry(1, detail >= 0.9 ? 2 : 1);
  const P = ico.attributes.position;
  // 去重顶点（IcosahedronGeometry 非索引）
  const key = (i) => `${P.getX(i).toFixed(4)},${P.getY(i).toFixed(4)},${P.getZ(i).toFixed(4)}`;
  const uniq = new Map(), tris = [];
  for (let i = 0; i < P.count; i++) { const k = key(i); if (!uniq.has(k)) uniq.set(k, uniq.size); tris.push(uniq.get(k)); }
  const base = []; for (const k of uniq.keys()) base.push(k.split(',').map(Number));
  const greys = [lin(118, 114, 104), lin(98, 94, 86), lin(136, 128, 112), lin(110, 100, 86)];
  const mossC = lin(52, 70, 26);
  for (let s = 0; s < n; s++) {
    const [dx, dz] = rng.disk();
    const cx = dx * r, cz = dz * r;
    const sz = size * rng.range(0.5, 1.5);
    const sx = sz * rng.range(0.9, 1.4), sy = sz * rng.range(0.45, 0.75), szz = sz * rng.range(0.7, 1.1);
    const rot = rng.range(0, 6.28), ca = Math.cos(rot), sa = Math.sin(rot);
    const col = mulc(rng.pick(greys), rng.range(0.8, 1.15));
    const f1 = rng.range(0, 10), f2 = rng.range(0, 10);
    const i0 = B.n;
    for (const [x, y, z] of base) {
      // 低频起伏：让石头有棱面
      const bump = 1 + 0.18 * Math.sin(x * 3.1 + f1) * Math.cos(z * 2.7 + f2) + 0.08 * Math.sin(y * 5 + f1 * 2);
      let lx = x * sx * bump, ly = y * sy * bump, lz = z * szz * bump;
      ly -= sy * 0.35;                       // 半埋
      if (ly < -sy * 0.6) ly = -sy * 0.6;
      const wx = cx + lx * ca - lz * sa, wz = cz + lx * sa + lz * ca;
      // 上表面朝北 / 背阴处的苔斑；下部贴地发暗
      const up = Math.max(0, y);
      const m = moss > 0 && up > 0.35 && Math.sin(x * 7 + z * 5 + f1) > 1 - moss * 2 ? 1 : 0;
      B.c = m ? mulc(mossC, rng.range(0.8, 1.2)) : col;
      B.a = 0.55 + 0.45 * Math.min(1, (y + 0.5) * 1.2);
      B.v(wx, ly, wz, (x + 1) * 0.5, (y + 1) * 0.5);
    }
    for (let t = 0; t < tris.length; t += 3) B.tri(i0 + tris[t], i0 + tris[t + 2], i0 + tris[t + 1]);
  }
  ico.dispose();
  return B.toGeometry();
}

/** 树根颈苔藓：扁平成片的绒状苔（不规则斑块，中心厚、边缘碎） */
export function rootMoss(rng, { r = 0.3, h = 0.018, density = 1 } = {}) {
  const B = new GeoBuilder();
  const n = Math.round(260 * density * (r / 0.3) ** 1.6);
  const dark = lin(34, 50, 16), light = lin(96, 116, 36), olive = lin(88, 92, 40);
  const f = rng.range(0, 10);
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, Math.PI * 2), rr = r * Math.sqrt(rng.random());
    // 斑块：角向噪声让轮廓不圆
    const edge = r * (0.7 + 0.3 * Math.sin(a * 3 + f) * Math.cos(a * 5 - f));
    if (rr > edge) continue;
    const dome = 1 - (rr / edge) ** 2;
    const base = new V(Math.cos(a) * rr, h * 0.3 * dome, Math.sin(a) * rr);
    const k = rng.range(0.7, 1.25);
    const c1 = rng.chance(0.2) ? olive : light;
    blade(B, rng, base, new V(Math.cos(a), 0, Math.sin(a)), h * rng.range(0.4, 1.0) * (0.35 + 0.65 * dome), rng.range(0.003, 0.0055), rng.range(0.3, 1.1),
      { segs: 2, c0: mulc(dark, k * 0.7), c1: mulc(c1, k), curl: rng.range(0.2, 0.8) });
  }
  return B.toGeometry();
}

// ------------------------------------------------------------------ 贴地图集（松针层、落叶层、苔藓斑、腐殖土碎枝）
// 0.5–1.5 mm 宽的松针、苔藓的绒点在 1080–4K 下都是亚像素，做成几何会闪成彩色亮点或黑点；
// 改为贴地的透明卡（2 三角形），在画布里按约 1.6 mm/像素画，靠 mipmap 过滤。2 × 2 格，每格 512 px ≈ 0.8 m。
export const DECAL = { needle: 0, leaf: 1, moss: 2, humus: 3 };
let DECAL_TEX = null;

function mkCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

/** 贴地图集（CanvasTexture，sRGB，带 mipmap）；node 下返回 null */
export function groundDecalAtlas() {
  if (DECAL_TEX !== null) return DECAL_TEX;
  if (typeof OffscreenCanvas === 'undefined' && typeof document === 'undefined') return (DECAL_TEX = null);
  const S = 1024, C = 512;
  const cv = mkCanvas(S, S);
  const g = cv.getContext('2d');
  g.clearRect(0, 0, S, S);
  const rng = new RNG('understory-decal');
  const rgb = (r, gg, b, a = 1) => `rgba(${Math.round(r)},${Math.round(gg)},${Math.round(b)},${a})`;
  // 每格的斑块轮廓：角向噪声半径（中心密、边缘碎）
  const blob = (seed) => { const f = [rng.range(0, 6), rng.range(0, 6), rng.range(0, 6)]; return (a) => 0.78 + 0.12 * Math.sin(a * 2 + f[0]) + 0.08 * Math.sin(a * 5 + f[1]) + 0.05 * Math.sin(a * 9 + f[2] + seed); };
  const inBlob = (shape, x, y) => { const r = Math.hypot(x, y), a = Math.atan2(y, x); return r / shape(a); };
  const randIn = (shape, pow = 0.75) => {
    for (;;) {
      const a = rng.range(0, 6.2832), r = Math.pow(rng.random(), pow);
      if (r < shape(a)) return [Math.cos(a) * r, Math.sin(a) * r, r / shape(a)];
    }
  };
  // ---- 0 松针层：两针一束，锈褐 / 灰褐，新落的略带黄绿；下层更暗
  {
    const ox = 0, oy = 0, sh = blob(1);
    for (let layer = 0; layer < 3; layer++) {
      const n = [900, 1400, 900][layer];
      for (let i = 0; i < n; i++) {
        const [x, y, rr] = randIn(sh, 0.6);
        if (rng.random() < rr * rr * 0.8) continue;
        const cx = ox + C / 2 + x * C * 0.48, cy = oy + C / 2 + y * C * 0.48;
        const a = rng.range(0, 6.2832), L = rng.range(32, 70);   // 5–11 cm
        const k = [0.55, 0.8, 1.0][layer] * rng.range(0.8, 1.15);
        const base = rng.pick([[126, 88, 54], [108, 80, 56], [140, 106, 70], [96, 78, 60], [124, 116, 80]]);   // 锈褐、灰褐，新落的略带黄绿
        g.strokeStyle = rgb(base[0] * k, base[1] * k, base[2] * k);
        g.lineWidth = rng.range(1.1, 1.8); g.lineCap = 'round';
        for (const s of [-1, 1]) {
          const aa = a + s * rng.range(0.03, 0.12);
          g.beginPath(); g.moveTo(cx, cy);
          g.quadraticCurveTo(cx + Math.cos(aa) * L * 0.5 + rng.range(-3, 3), cy + Math.sin(aa) * L * 0.5 + rng.range(-3, 3), cx + Math.cos(aa) * L, cy + Math.sin(aa) * L);
          g.stroke();
        }
      }
    }
  }
  // ---- 1 落叶层：槐 / 榆小叶、旧叶，黄褐到褐，少量灰绿；夹细枝
  {
    const ox = C, oy = 0, sh = blob(2);
    for (let i = 0; i < 520; i++) {
      const [x, y, rr] = randIn(sh, 0.65);
      if (rng.random() < rr * rr * 0.7) continue;
      const cx = ox + C / 2 + x * C * 0.48, cy = oy + C / 2 + y * C * 0.48;
      const a = rng.range(0, 6.2832), L = rng.range(14, 40), W = L * rng.range(0.35, 0.55);
      const k = rng.range(0.6, 1.1);
      const base = rng.pick([[150, 118, 62], [126, 92, 52], [168, 140, 76], [104, 104, 60], [96, 72, 44], [140, 100, 50]]);
      g.save(); g.translate(cx, cy); g.rotate(a);
      g.fillStyle = rgb(base[0] * k, base[1] * k, base[2] * k);
      g.beginPath(); g.ellipse(0, 0, L / 2, W / 2, 0, 0, 6.2832); g.fill();
      g.strokeStyle = rgb(base[0] * k * 0.7, base[1] * k * 0.7, base[2] * k * 0.7, 0.8); g.lineWidth = 1;
      g.beginPath(); g.moveTo(-L / 2, 0); g.lineTo(L / 2, 0); g.stroke();
      g.restore();
    }
    for (let i = 0; i < 26; i++) {
      const [x, y] = randIn(sh, 0.8);
      const cx = ox + C / 2 + x * C * 0.45, cy = oy + C / 2 + y * C * 0.45, a = rng.range(0, 6.28), L = rng.range(40, 120);
      g.strokeStyle = rgb(78, 62, 48); g.lineWidth = rng.range(1.5, 3);
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L); g.stroke();
    }
  }
  // ---- 2 苔藓斑：成团的绒点（深绿底、亮黄绿尖），轮廓碎
  {
    const ox = 0, oy = C, sh = blob(3);
    for (let layer = 0; layer < 3; layer++) {
      const n = [1600, 2600, 1800][layer];
      for (let i = 0; i < n; i++) {
        const [x, y, rr] = randIn(sh, 0.7);
        // 团块：低频噪声控制有无
        const cl = Math.sin(x * 9 + 1.3) * Math.sin(y * 7 - 0.4) + Math.sin(x * 17 + y * 13) * 0.5;
        if (cl < -0.6 + rr * 0.9) continue;
        const cx = ox + C / 2 + x * C * 0.48, cy = oy + C / 2 + y * C * 0.48;
        const k = rng.range(0.75, 1.2);
        const c = [[34, 52, 18], [58, 82, 26], [96, 118, 40]][layer];
        g.fillStyle = rgb(c[0] * k, c[1] * k, c[2] * k);
        g.beginPath(); g.arc(cx, cy, rng.range(1.5, 3.5) * (layer === 2 ? 0.7 : 1), 0, 6.2832); g.fill();
      }
    }
  }
  // ---- 3 腐殖土与碎枝：深褐土斑 + 细枝 + 小土粒
  {
    const ox = C, oy = C, sh = blob(4);
    for (let i = 0; i < 2600; i++) {
      const [x, y, rr] = randIn(sh, 0.6);
      if (rng.random() < rr * rr) continue;
      const cx = ox + C / 2 + x * C * 0.48, cy = oy + C / 2 + y * C * 0.48;
      const k = rng.range(0.6, 1.15);
      g.fillStyle = rgb(72 * k, 56 * k, 40 * k);
      g.beginPath(); g.arc(cx, cy, rng.range(2, 6), 0, 6.2832); g.fill();
    }
    for (let i = 0; i < 60; i++) {
      const [x, y] = randIn(sh, 0.8);
      const cx = ox + C / 2 + x * C * 0.45, cy = oy + C / 2 + y * C * 0.45, a = rng.range(0, 6.28), L = rng.range(30, 110);
      const k = rng.range(0.7, 1.2);
      g.strokeStyle = rgb(92 * k, 78 * k, 62 * k); g.lineWidth = rng.range(1.5, 3.2); g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L); g.stroke();
    }
    for (let i = 0; i < 140; i++) {
      const [x, y] = randIn(sh, 0.7);
      const k = rng.range(0.7, 1.2);
      g.fillStyle = rgb(120 * k, 112 * k, 98 * k);
      g.beginPath(); g.arc(C + C / 2 + x * C * 0.46, C + C / 2 + y * C * 0.46, rng.range(1.5, 4), 0, 6.2832); g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.flipY = false;
  return (DECAL_TEX = tex);
}

/** 贴地卡：边长 1 m、原点在中心、朝上的四边形，uv 映射到图集第 cell 格（内缩 4 px） */
export function decalGeo(cell) {
  const g = new THREE.PlaneGeometry(1, 1, 1, 1);
  g.rotateX(-Math.PI / 2);
  const cx = cell % 2, cy = Math.floor(cell / 2), e = 4 / 1024;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    uv.setXY(i, (cx + e * 2 + u * (1 - e * 4)) * 0.5, (cy + e * 2 + (1 - v) * (1 - e * 4)) * 0.5);
  }
  g.computeBoundingBox();
  return g;
}
