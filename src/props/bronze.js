// 铜作与石作陈设：鼎（tripod / ding）、亭式香炉（censer / incense）、铜鹤（crane）、太平缸（vat）、
// 日晷（sundial）、嘉量（jialiang）、铜鹿（deer，复用 sculpt/animals.js 的鹿）。
// 名义尺寸：总高 1（含石座），放置时按实际高度缩放。返回 [{key, geo}]。
import * as THREE from 'three';
import { Parts, M } from './geo.js';
import { xumizuo, roundXumizuo, finial, miniRoof, rectLathe } from './parts.js';
import { C } from './mats.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function normalize(parts, top) {
  for (const p of parts) p.geo.scale(1 / top, 1 / top, 1 / top);
  return parts;
}

/** 三足蹄形腿：从 (r0, y0) 外撇向下到 (r1, 0) */
function legs(B, n, r0, y0, r1, th, seg, a0 = 0) {
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2;
    const s = Math.sin(a), c = Math.cos(a);
    const pts = [V(s * r0, y0, c * r0), V(s * (r0 + r1) * 0.55, y0 * 0.6, c * (r0 + r1) * 0.55), V(s * r1 * 0.98, y0 * 0.22, c * r1 * 0.98), V(s * r1 * 1.05, 0.02, c * r1 * 1.05)];
    B.tube(pts, (t) => th * (1 - 0.35 * Math.sin(t * Math.PI) + 0.25 * Math.pow(t, 6)), seg, null, { segs: 10 });
    // 兽面足根（膝部隆起）与蹄
    B.sphere(1, M(s * r0 * 1.02, y0 * 0.92, c * r0 * 1.02, a, [th * 1.5, th * 1.6, th * 1.2]), { ws: 10, hs: 8 });
    B.cyl(th * 1.25, th * 1.1, 0.03, seg, M(s * r1 * 1.05, 0, c * r1 * 1.05));
  }
}

/** 鼎：圆腹、立耳、三蹄足，带盖（镂空盖面简化为穹顶 + 狮钮）；下有汉白玉须弥座 */
export function tripod(lod = 0) {
  const P = new Parts();
  const S = P.get('hanbaiyu'), B = P.get('bronze');
  const seg = [32, 16, 8][lod];
  const hb = 0.55; // 石座高（米），鼎身约 1.3 m
  S.set({ edge: 0.3 });
  if (lod < 2) xumizuo(S, 1.3, 1.3, hb, null, { lotus: lod === 0, panels: lod === 0 }); else S.boxB(1.3, hb, 1.3);
  const y0 = hb, yl = 0.42;
  B.set({ cav: 0.1, edge: 0.2 });
  legs(B, 3, 0.3, yl + 0.06, 0.4, 0.05, lod === 0 ? 8 : 5, Math.PI / 3);
  const body = [[0.001, yl], [0.22, yl], [0.38, yl + 0.06], [0.47, yl + 0.18], [0.5, yl + 0.32], [0.48, yl + 0.44], [0.44, yl + 0.5],
    [0.46, yl + 0.52], [0.47, yl + 0.56], [0.44, yl + 0.57], [0.4, yl + 0.56]];
  B.lathe(body, seg);
  // 腹部纹带（凸起的弦纹 + 兽面）
  B.torus(0.495, 0.012, M(0, yl + 0.4, 0, 0, 1, Math.PI / 2), { rs: 5, ts: seg });
  B.torus(0.49, 0.01, M(0, yl + 0.22, 0, 0, 1, Math.PI / 2), { rs: 5, ts: seg });
  if (lod === 0) for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    B.sphere(1, M(Math.sin(a) * 0.49, yl + 0.31, Math.cos(a) * 0.49, a, [0.07, 0.06, 0.02]), { ws: 8, hs: 6 });
  }
  // 立耳：两只方环
  for (const s of [-1, 1]) {
    const pts = [V(s * 0.4, yl + 0.55, 0), V(s * 0.43, yl + 0.72, 0), V(s * 0.4, yl + 0.86, 0), V(s * 0.3, yl + 0.86, 0), V(s * 0.27, yl + 0.72, 0), V(s * 0.3, yl + 0.55, 0)];
    B.tube(pts, 0.03, lod === 0 ? 6 : 4, null, { segs: 14 });
  }
  // 盖：穹顶 + 镂空感的环带 + 宝钮
  B.lathe([[0.42, yl + 0.56], [0.44, yl + 0.6], [0.4, yl + 0.66], [0.32, yl + 0.74], [0.2, yl + 0.8], [0.08, yl + 0.83], [0.001, yl + 0.84]], seg);
  if (lod === 0) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      B.torus(0.04, 0.008, M(Math.sin(a) * 0.36, yl + 0.68, Math.cos(a) * 0.36, a, 1, -0.6), { rs: 4, ts: 10 });
    }
  }
  finial(B, 0.06, M(0, yl + 0.83, 0));
  const parts = P.build({ yAO: [0.2, 0.4] });
  // 铜件整体抬到石座顶
  for (const p of parts) if (p.key === 'bronze') p.geo.translate(0, y0, 0);
  return normalize(parts, y0 + yl + 0.98);
}

/** 亭式香炉：三足圆炉 + 两层六角亭式炉顶（重檐）+ 宝顶；下有石座 */
export function censer(lod = 0) {
  const P = new Parts();
  const S = P.get('hanbaiyu'), B = P.get('bronze');
  const seg = [28, 14, 8][lod];
  const hb = 0.45;
  if (lod < 2) roundXumizuo(S, 0.55, hb, seg); else S.cyl(0.55, 0.55, hb, 8);
  const yl = 0.3;
  legs(B, 3, 0.24, yl + 0.04, 0.34, 0.04, lod === 0 ? 7 : 5);
  B.lathe([[0.001, yl], [0.2, yl], [0.34, yl + 0.08], [0.38, yl + 0.2], [0.35, yl + 0.3], [0.3, yl + 0.34], [0.33, yl + 0.36], [0.33, yl + 0.39], [0.001, yl + 0.39]], seg);
  // 冲天耳
  for (const s of [-1, 1]) B.tube([V(s * 0.3, yl + 0.36, 0), V(s * 0.36, yl + 0.48, 0), V(s * 0.32, yl + 0.58, 0), V(s * 0.24, yl + 0.56, 0), V(s * 0.24, yl + 0.4, 0)], 0.022, 5, null, { segs: 12 });
  // 亭式炉顶：六柱 + 两层檐
  const y1 = yl + 0.39;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    B.cyl(0.018, 0.018, 0.3, 6, M(Math.sin(a) * 0.2, y1, Math.cos(a) * 0.2));
  }
  B.prism(6, 0.16, 0.16, 0.28, M(0, y1, 0));
  miniRoof(B, 6, 0.3, 0.12, M(0, y1 + 0.3, 0), { thick: 0.035 });
  B.prism(6, 0.12, 0.12, 0.16, M(0, y1 + 0.42, 0));
  miniRoof(B, 6, 0.22, 0.18, M(0, y1 + 0.58, 0), { thick: 0.03 });
  finial(B, 0.045, M(0, y1 + 0.78, 0));
  const parts = P.build({ yAO: [0.2, 0.4] });
  for (const p of parts) if (p.key === 'bronze') p.geo.translate(0, hb, 0);
  return normalize(parts, hb + y1 + 0.78 + 0.1);
}

/** 铜鹤：立于山石座（铜铸）上，长颈 S 形上扬，喙朝天 */
export function crane(lod = 0) {
  const P = new Parts();
  const B = P.get('bronze'), S = P.get('hanbaiyu');
  const seg = lod === 0 ? 10 : 6;
  // 石座：小圆须弥座
  const hb = 0.3;
  if (lod < 2) roundXumizuo(S, 0.32, hb, lod === 0 ? 24 : 12); else S.cyl(0.32, 0.32, hb, 8);
  // 铜山石座（几块揉在一起的扁球）
  B.set({ cav: 0.2 });
  for (const [x, z, r, h] of [[0, 0, 0.22, 0.1], [0.08, 0.06, 0.13, 0.13], [-0.09, -0.04, 0.12, 0.09]]) B.sphere(1, M(x, hb + 0.03, z, x * 7, [r, h, r * 0.85]), { ws: 10, hs: 6 });
  const yb = hb + 0.1;
  // 腿：细长，两条，膝向后
  for (const s of [-1, 1]) {
    B.tube([V(s * 0.05, yb, 0.02), V(s * 0.05, yb + 0.25, -0.02), V(s * 0.055, yb + 0.33, -0.05), V(s * 0.06, yb + 0.55, 0.0)], 0.014, 5, null, { segs: 8 });
    // 趾
    for (const a of [-0.5, 0, 0.5]) B.cyl(0.008, 0.006, 0.09, 4, M(s * 0.05 + Math.sin(a) * 0.04, yb, 0.02 + Math.cos(a) * 0.04, a, 1, Math.PI / 2));
  }
  // 身体：卵形，略前倾（第 6 轮加丰满：原 0.17 × 0.18 × 0.34 在远处读成一根细杆）
  const yBody = yb + 0.62;
  B.sphere(1, M(0, yBody, -0.02, 0, [0.2, 0.21, 0.37], -0.3), { ws: 18, hs: 12 });
  // 胸：前凸
  B.sphere(1, M(0, yBody + 0.08, 0.17, 0, [0.12, 0.13, 0.12], -0.2), { ws: 12, hs: 8 });
  // 合拢的翅：每侧三层叠羽（覆羽 → 飞羽 → 初级飞羽，层层向后下错开），近景才做后两层
  for (const s of [-1, 1]) {
    B.sphere(1, M(s * 0.15, yBody + 0.05, -0.06, s * 0.1, [0.075, 0.16, 0.34], -0.38), { ws: 14, hs: 8 });
    if (lod === 0) {
      B.sphere(1, M(s * 0.16, yBody - 0.0, -0.2, s * 0.14, [0.06, 0.12, 0.28], -0.5), { ws: 12, hs: 6 });
      B.sphere(1, M(s * 0.14, yBody - 0.05, -0.36, s * 0.18, [0.045, 0.09, 0.2], -0.65), { ws: 10, hs: 6 });
    }
  }
  // 尾羽：下垂的黑羽束（几片压扁的羽）
  for (const [x, ry] of lod === 0 ? [[-0.05, -0.25], [0, 0], [0.05, 0.25]] : [[0, 0]]) B.sphere(1, M(x, yBody - 0.07, -0.36, ry, [0.07, 0.06, 0.2], 0.65), { ws: 10, hs: 6 });
  // 颈：S 形向上（加粗：0.055 → 0.07，上端收到 0.03）
  const neck = [V(0, yBody + 0.08, 0.24), V(0, yBody + 0.26, 0.34), V(0, yBody + 0.44, 0.31), V(0, yBody + 0.58, 0.21), V(0, yBody + 0.72, 0.21), V(0, yBody + 0.82, 0.28)];
  B.tube(neck, (t) => 0.07 * (1.0 - 0.55 * t), seg, null, { segs: 18 });
  // 头 + 长喙（指向斜上）+ 丹顶（略隆起）
  const hy = yBody + 0.84, hz = 0.3;
  B.sphere(1, M(0, hy, hz, 0, [0.05, 0.05, 0.068]), { ws: 12, hs: 8 });
  B.sphere(1, M(0, hy + 0.04, hz - 0.01, 0, [0.03, 0.018, 0.035]), { ws: 8, hs: 5 });
  B.add(new THREE.ConeGeometry(0.02, 0.22, 8).rotateX(Math.PI / 2).translate(0, 0, 0.11), M(0, hy + 0.01, hz + 0.045, 0, 1, -0.55));
  const parts = P.build({ yAO: [0.15, 0.4] });
  return normalize(parts, hy + 0.15);
}

/** 太平缸：鼓腹铜缸，两侧兽面衔环，缸内水面；下有石座 */
export function vat(lod = 0) {
  const P = new Parts();
  const B = P.get('bronze'), S = P.get('granite'), Wt = P.get('paint');
  const seg = [40, 20, 10][lod];
  const hb = 0.22;
  S.set({ edge: 0.3 });
  if (lod < 2) roundXumizuo(S, 0.7, hb, seg); else S.cyl(0.7, 0.7, hb, 10);
  const y0 = hb;
  B.lathe([[0.001, y0], [0.42, y0], [0.6, y0 + 0.12], [0.7, y0 + 0.36], [0.72, y0 + 0.56], [0.68, y0 + 0.78], [0.66, y0 + 0.84], [0.7, y0 + 0.86], [0.7, y0 + 0.9],
    [0.64, y0 + 0.9], [0.62, y0 + 0.86], [0.64, y0 + 0.7], [0.001, y0 + 0.7]], seg);
  B.torus(0.715, 0.012, M(0, y0 + 0.62, 0, 0, 1, Math.PI / 2), { rs: 5, ts: seg });
  B.torus(0.69, 0.012, M(0, y0 + 0.2, 0, 0, 1, Math.PI / 2), { rs: 5, ts: seg });
  // 兽面铺首 + 衔环
  for (const s of [-1, 1]) {
    B.sphere(1, M(s * 0.71, y0 + 0.62, 0, 0, [0.03, 0.1, 0.1]), { ws: 10, hs: 8 });
    B.torus(0.09, 0.016, M(s * 0.74, y0 + 0.5, 0, Math.PI / 2, 1, 0, 0), { rs: 6, ts: 18 });
  }
  // 水面（墨绿，略反光）
  Wt.set({ col: [0.012, 0.022, 0.018], z: 0.02, w: 0, ao: 1 });
  Wt.cyl(0.63, 0.63, 0.005, seg, M(0, y0 + 0.8, 0));
  const parts = P.build({ yAO: [0.12, 0.35] });
  return normalize(parts, y0 + 0.9);
}

/** 日晷：赤道式石晷盘（盘面平行赤道，北京纬度 40° → 盘面与地面成 50°），铜晷针；石柱 + 须弥座 */
export function sundial(lod = 0) {
  const P = new Parts();
  const S = P.get('hanbaiyu'), B = P.get('bronze');
  const seg = [40, 20, 10][lod];
  xumizuo(S, 1.1, 1.1, 0.62, null, { lotus: lod === 0, panels: lod === 0 });
  // 方柱（四面浅刻纹）
  S.boxB(0.46, 0.6, 0.46, 0, 0.62);
  S.boxB(0.6, 0.08, 0.6, 0, 1.22);
  // 晷盘托（斜向石座）
  const yc = 1.66, tilt = (50 * Math.PI) / 180;
  // 斜托：楔形石块承托晷盘
  S.box(0.3, 0.36, 0.14, M(0, 1.46, 0, 0, 1, -tilt));
  // 晷盘：圆盘面朝南上方（局部 +Z 为南）
  const disc = M(0, yc, 0, 0, 1, -tilt);
  S.cyl(0.52, 0.52, 0.08, seg, disc.clone().multiply(M(0, -0.04, 0)));
  // 刻度：盘面 24 条凸线（时辰）
  if (lod === 0) for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    S.box(0.012, 0.008, 0.12, disc.clone().multiply(M(Math.sin(a) * 0.42, 0.04, Math.cos(a) * 0.42, a)));
  }
  // 晷针：穿过盘心，垂直盘面
  B.cyl(0.012, 0.012, 0.9, 8, disc.clone().multiply(M(0, -0.45, 0)));
  const parts = P.build({ yAO: [0.2, 0.4] });
  return normalize(parts, 2.1);
}

/** 嘉量：须弥座 + 方形石亭（四柱、庑殿小顶），亭内置铜嘉量（圆筒） */
export function jialiang(lod = 0) {
  const P = new Parts();
  const S = P.get('hanbaiyu'), B = P.get('bronze'), D = P.get('paint');
  xumizuo(S, 1.1, 1.1, 0.62, null, { lotus: lod === 0, panels: lod === 0 });
  const y0 = 0.62;
  // 亭基
  S.boxB(0.86, 0.08, 0.86, 0, y0);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) S.boxB(0.08, 0.62, 0.08, x * 0.36, y0 + 0.08, z * 0.36);
  // 亭内暗部 + 铜量
  D.set({ col: [0.03, 0.028, 0.025], ao: 0.3, z: 0.9 });
  D.boxB(0.62, 0.02, 0.62, 0, y0 + 0.08);
  B.cyl(0.17, 0.17, 0.3, 20, M(0, y0 + 0.1, 0));
  B.cyl(0.19, 0.19, 0.03, 20, M(0, y0 + 0.4, 0));
  for (const s of [-1, 1]) B.boxB(0.12, 0.05, 0.05, s * 0.22, y0 + 0.3, 0);
  // 额枋 + 小庑殿顶（四坡）
  S.boxB(0.86, 0.1, 0.86, 0, y0 + 0.7);
  miniRoof(S, 4, 0.66, 0.38, M(0, y0 + 0.8, 0, Math.PI / 4), { thick: 0.07 });
  finial(S, 0.05, M(0, y0 + 1.22, 0));
  const parts = P.build({ yAO: [0.2, 0.4] });
  return normalize(parts, y0 + 1.36);
}

/** 铜鹿：props/deer.js 的 SDF 雄鹿，立于汉白玉须弥座上 */
export async function deer(lod = 0) {
  const { deerGeometry } = await import('./deer.js');
  const g = (await deerGeometry(Math.min(2, lod))).clone();
  const P = new Parts();
  const S = P.get('hanbaiyu');
  if (lod < 2) xumizuo(S, 0.6, 1.1, 0.4, null, { lotus: lod === 0, panels: lod === 0 }); else S.boxB(0.6, 0.4, 1.1);
  const parts = P.build({ yAO: [0.1, 0.3] });
  g.translate(0, 0.4, 0);
  parts.push({ key: 'bronze', geo: g });
  return normalize(parts, 0.4 + 1.86);
}
