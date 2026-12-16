// 第 7 轮：福海近景精模（COMPOSITION §9 镜头 16 画舫望蓬岛：离水 1.1 m，蓬岛南码头前约 40 m）。
// 机制：只给离 CLOSE_SHOTS 机位不远的构件准备精模，按相机距离与原版互换（距离 LOD，见 dockLod）：
//   - 原版构件照旧生成在合并网格里（几何、材质、生成顺序都不变），只记下它的索引区间；
//   - 相机进入范围（< NEAR_SWAP_D）时才生成精模（汉白玉换 marbleNear），并从合并网格里摘掉原版区间；
//   - 成片 lockLod：整段任一采样机位进入范围就用精模（engine.onLodLock）。
// 不调用 engine.rng（不动任何随机序列）、不登记占地与挂点（原版已登记）。
// 精模内容：
//   踏跺——每级由 约 1.85 m 的条石拼成（6 mm 灰缝），前沿圆角（中部磨得更圆），踏面中部磨低约 1.2 cm，
//     前沿沿长度方向随机磕缺（几何内凹 0.5–2 cm）；aux.w = 9 + 磨损量 交给 marbleNear 做磨亮。
//   垂带——带倒角的斜条石。
//   栏杆——望柱倒角、莲瓣石榴头（12 瓣）；栏板地栿倒角、华板起框与盒子心、寻杖圆角、净瓶改车旋瓶身加荷叶托；
//     垂带栏杆同样处理，抱鼓石加段数、鼓面卷涡浮雕。
//   系船石桩——倒角、顶部收分。
import * as THREE from 'three';
import { CLOSE_SHOTS } from '../../world/shots.js';
import { box, lathe, surface, hash3, vnoise3, ellipsoid, quadOut, tube } from './geom.js';

/** 相机离构件包围盒多近时换精模（m）。镜头 16 离码头约 30–45 m；镜头 4 约 150 m，不受影响 */
export const NEAR_SWAP_D = 100;

/** p = [x, y, z] 到最近的近景机位的距离 */
export function closeShotDist(p) {
  let d = Infinity;
  for (const s of CLOSE_SHOTS) d = Math.min(d, Math.hypot(s.pos[0] - p[0], s.pos[1] - (p[1] ?? 0), s.pos[2] - p[2]));
  return d;
}

/**
 * 近景精模的距离 LOD（第 7 轮）。o.box：构件包围盒（世界）；o.meshName：原版所在的合并网格名；
 * o.range：原版在该网格索引里的区间 [i0, i1)；o.build()：生成并返回精模 Group（首次进入范围时才调用）。
 * 进入范围：精模显示，合并网格换成摘掉原版区间的索引；离开：换回原索引、精模隐藏。
 * 镜头 1–11 从不进入范围，因此不生成任何新对象和材质（画面逐像素不变）。
 * onShot、逐帧（未锁定时）、成片锁定（整段任一采样机位进入范围即用精模）时更新。
 */
export function dockLod(engine, o, D = NEAR_SWAP_D) {
  let near = false, group = null, mesh = null, idxFull = null, idxCut = null;
  const set = (want) => {
    if (want === near) return;
    if (!mesh) {
      mesh = engine.scene.getObjectByName(o.meshName);
      if (!mesh?.geometry?.index) return;
      idxFull = mesh.geometry.index;
      const a = idxFull.array, [i0, i1] = o.range;
      const cut = new a.constructor(a.length - (i1 - i0));
      cut.set(a.subarray(0, i0), 0); cut.set(a.subarray(i1), i0);
      idxCut = new THREE.BufferAttribute(cut, 1);
    }
    if (want && !group) {
      group = o.build();
      group.traverse((m) => { if (m.isMesh) engine.patchMaterial(m.material); });
    }
    near = want;
    mesh.geometry.setIndex(near ? idxCut : idxFull);
    group.visible = near;
  };
  const apply = (cam) => set(o.box.distanceToPoint(cam) < D);
  engine.onShot(() => apply(engine.camera.position));
  let last = -1;
  engine.onUpdate((tm) => { if (engine.lodLocked) return; if (tm - last > 0.25 || tm < last) { last = tm; apply(engine.camera.position); } });
  engine.onLodLock?.((cam, cams) => set(cams.some((c) => o.box.distanceToPoint(c.position) < D)));
}

const AUXN = (cav, edge, strk, w = 0) => [cav, edge, strk, w];

// ------------------------------------------------------------------ 踏跺
/**
 * 近景踏跺：同 masonry.stairs 的定位（自 (x, z) 朝局部 +z 下行，yTop → yBot），每级条石拼缝、圆角前沿、
 * 踏面中部磨低、前沿磕缺。o.cheeks：两侧垂带。o.seed：拼缝与磕缺的种子。o.step：沿宽度的网格步长（m）。
 */
export function nearStairs(mb, x, z, rotY, w, yTop, yBot, o = {}) {
  const h = yTop - yBot;
  const n = Math.max(1, Math.round(h / (o.rise ?? 0.16)));
  const r = h / n, tread = o.tread ?? 0.34;
  const seed = o.seed ?? 1;
  const du = o.step ?? 0.03;
  const gap = 0.003;
  mb.push(); mb.translate(x, 0, z); mb.rotateY(rotY);
  for (let i = 0; i < n; i++) {
    const top = yTop - i * r;
    const z0 = i * tread, z1 = (i + 1) * tread;
    const yLow = i === n - 1 ? yBot - 0.4 : top - r - 0.05;
    // 沿宽度切成条石（错缝：每级的切点不同）
    const cuts = [-w / 2];
    const blocks = Math.max(1, Math.round(w / 1.85));
    for (let k = 1; k < blocks; k++) {
      const shift = (i % 2 ? 0.18 : -0.18) + 0.18 * (hash3(seed, i, k + 11) - 0.5);
      cuts.push(w * ((k + shift) / blocks - 0.5));
    }
    cuts.push(w / 2);
    for (let s = 0; s < cuts.length - 1; s++) {
      const xa = cuts[s] + (s > 0 ? gap : 0), xb = cuts[s + 1] - (s < cuts.length - 2 ? gap : 0);
      stepStone(mb, xa, xb, z0, z1, top, yLow, w, { seed, i, s, du });
    }
  }
  const L = n * tread;
  if (o.cheeks !== false) for (const sx of [-1, 1]) cheek(mb, sx * (w / 2 + 0.25), yTop, yBot, L);
  mb.pop();
  return L;
}

/** 一块踏步条石：剖面（z, y）沿宽度 x 放样，前沿圆角、踏面磨低、前沿磕缺；两端封口（灰缝里暗） */
function stepStone(mb, xa, xb, z0, z1, top, yLow, W, c) {
  const nu = Math.max(2, Math.ceil((xb - xa) / c.du));
  const tone = 0.04 + 0.2 * hash3(c.seed, c.i * 31 + c.s, 3);           // 逐块色差（cav → 污渍深浅）
  const wearX = (x) => Math.exp(-((x / (W * 0.3)) ** 2));                // 横向：中部走得多
  // 剖面控制点：[z, y, edge, isTread, 前沿参数 t（0 立面 … 1 踏面，圆角处）]
  const prof = (x) => {
    const wx = wearX(x);
    const rn = 0.022 + 0.03 * wx;                                        // 前沿圆角半径：中部磨得更圆
    const P = [[z1, yLow, 0, 0], [z1, top - rn - 0.06, 0, 0], [z1, top - rn - 0.02, 0.5, 0]];
    for (let k = 0; k <= 4; k++) {
      const a = (k / 4) * Math.PI / 2;
      P.push([z1 - rn + rn * Math.cos(a), top - rn + rn * Math.sin(a), 1, k === 4 ? 1 : 0]);
    }
    for (const f of [0.06, 0.16, 0.4, 0.7, 1.0]) P.push([z1 - rn - (z1 - z0 - rn) * f, top, f < 0.1 ? 0.5 : 0, 1]);
    return P;
  };
  const NV = prof(0).length;
  const pos = new Array((nu + 1) * NV), aux = new Array((nu + 1) * NV);
  for (let iu = 0; iu <= nu; iu++) {
    const x = xa + (xb - xa) * (iu / nu);
    const wx = wearX(x);
    const P = prof(x);
    // 前沿磕缺：沿长度的块状噪声，只在圆角及其上下 2 cm 内向里凹
    const ch = vnoise3(x * 7 + c.seed * 3.1, c.i * 5.3, 0.5);
    const chip = Math.max(0, (ch - 0.72) / 0.28) * (0.006 + 0.01 * hash3(c.seed, c.i, Math.floor(x * 7)));
    for (let iv = 0; iv < NV; iv++) {
      let [zz, yy, edge, isT] = P[iv];
      // 踏面磨低：中部、靠前沿 1/3 处最深（脚踩的位置），往后渐浅
      if (isT) {
        const dz = (z1 - zz) / (z1 - z0);
        yy -= 0.012 * wx * Math.exp(-(((dz - 0.35) / 0.3) ** 2));
      }
      if (edge > 0 && chip > 0) {
        const k = edge >= 1 ? 1 : 0.45;
        zz -= chip * k * 0.8; yy -= chip * k * 0.7;
      }
      pos[iu * NV + iv] = [x, yy, zz];
      const wear = isT ? Math.min(0.95, 0.15 + 0.75 * wx) : 0;
      aux[iu * NV + iv] = AUXN(tone, edge, isT ? 0 : 0.1, 9 + wear);
    }
  }
  // 网格 + 中心差分法线
  const base = mb.count;
  const P = (iu, iv) => pos[Math.max(0, Math.min(nu, iu)) * NV + Math.max(0, Math.min(NV - 1, iv))];
  for (let iu = 0; iu <= nu; iu++) for (let iv = 0; iv < NV; iv++) {
    const a = P(iu + 1, iv), b = P(iu - 1, iv), cc = P(iu, iv + 1), d = P(iu, iv - 1);
    const tx = a[0] - b[0], ty = a[1] - b[1], tz = a[2] - b[2];
    const vx = cc[0] - d[0], vy = cc[1] - d[1], vz = cc[2] - d[2];
    // 剖面自立面底部 → 前沿 → 踏面后部，沿 +x 放样：外法线 = t × v
    let nx = ty * vz - tz * vy, ny = tz * vx - tx * vz, nz = tx * vy - ty * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    const p = pos[iu * NV + iv];
    mb.v(p[0], p[1], p[2], nx / l, ny / l, nz / l, aux[iu * NV + iv]);
  }
  for (let iu = 0; iu < nu; iu++) for (let iv = 0; iv < NV - 1; iv++) {
    const a = base + iu * NV + iv, b = a + NV, cc = b + 1, d = a + 1;
    mb.q(a, b, cc, d);
  }
  // 两端封口（扇形；灰缝深处，暗）
  const capAux = AUXN(0.55, 0, 0, 0);
  for (const [iu, sx] of [[0, -1], [nu, 1]]) {
    const ring = [];
    for (let iv = 0; iv < NV; iv++) ring.push(pos[iu * NV + iv]);
    ring.push([ring[0][0], yLow, z0]);
    const cz = ring.reduce((s, p) => s + p[2], 0) / ring.length, cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    const c0 = mb.v(ring[0][0], cy, cz, sx, 0, 0, capAux);
    const b0 = mb.count;
    for (const p of ring) mb.v(p[0], p[1], p[2], sx, 0, 0, capAux);
    for (let k = 0; k < ring.length; k++) {
      const a = b0 + k, b = b0 + ((k + 1) % ring.length);
      if (sx < 0) mb.t(c0, a, b); else mb.t(c0, b, a);
    }
  }
}

/** 垂带：斜置条石，顶面两棱倒角；外侧立面落到水下 */
function cheek(mb, x0, yTop, yBot, L) {
  const hw = 0.25, bv = 0.03, y0 = yTop + 0.03, y1 = yBot + 0.03, yb = yBot - 0.4;
  const top = AUXN(0.06, 0.1, 0.1, 0), ed = AUXN(0.06, 1, 0.2, 0), side = AUXN(0.1, 0.1, 0.5, 0);
  const pt = (dx, dy, s) => [x0 + dx, (s ? y1 : y0) + dy, s ? L : 0];
  const up = [0, 1, (y0 - y1) / L];
  quadOut(mb, pt(-hw + bv, 0, 0), pt(-hw + bv, 0, 1), pt(hw - bv, 0, 1), pt(hw - bv, 0, 0), up, top);
  quadOut(mb, pt(hw - bv, 0, 0), pt(hw - bv, 0, 1), pt(hw, -bv, 1), pt(hw, -bv, 0), [1, 1, 0], ed);
  quadOut(mb, pt(-hw, -bv, 0), pt(-hw, -bv, 1), pt(-hw + bv, 0, 1), pt(-hw + bv, 0, 0), [-1, 1, 0], ed);
  for (const sx of [-1, 1]) {
    const xx = x0 + sx * hw;
    quadOut(mb, [xx, y0 - bv, 0], [xx, y1 - bv, L], [xx, yb, L], [xx, yb, 0], [sx, 0, 0], side);
  }
  quadOut(mb, [x0 - hw, yb, L], [x0 + hw, yb, L], [x0 + hw, y1 - bv, L], [x0 - hw, y1 - bv, L], [0, 0, 1], side);
  quadOut(mb, [x0 - hw + bv, y1, L], [x0 + hw - bv, y1, L], [x0 + hw, y1 - bv, L], [x0 - hw, y1 - bv, L], [0, 0, 1], ed);
}

// ------------------------------------------------------------------ 望柱头、净瓶
/** 莲瓣石榴头：坐在 y0（望柱顶）上；12 瓣仰莲 + 束腰 + 石榴头。s 缩放 */
export function postHead(mb, y0, s = 1, nu = 36) {
  const K = [[0.118, 0.0], [0.126, 0.014], [0.126, 0.036], [0.106, 0.052], [0.094, 0.064], [0.112, 0.082], [0.13, 0.115], [0.134, 0.15], [0.12, 0.182], [0.098, 0.198],
    [0.084, 0.212], [0.09, 0.232], [0.1, 0.262], [0.097, 0.3], [0.078, 0.334], [0.045, 0.36], [0.012, 0.372], [0.0, 0.374]];
  const band = (t) => (t >= 5 && t <= 9 ? Math.sin(((t - 5) / 4) * Math.PI) : 0);
  const NV = K.length - 1;
  surface(mb, (u, v, out) => {
    const t = v * NV, i = Math.min(NV - 1, Math.floor(t)), f = t - i;
    let rr = K[i][0] + (K[i + 1][0] - K[i][0]) * f;
    const yy = K[i][1] + (K[i + 1][1] - K[i][1]) * f;
    const th = u * Math.PI * 2;
    // 仰莲：12 瓣，瓣心鼓、瓣间凹；石榴头上 6 道浅棱
    const pet = 1 - Math.abs(Math.sin(th * 6)) ** 1.4;
    rr += 0.016 * (pet - 0.5) * band(t);
    if (t > 11 && t < 15) rr += 0.004 * Math.cos(th * 6 + 0.5) * Math.sin(((t - 11) / 4) * Math.PI);
    out[0] = rr * s * Math.sin(th); out[1] = y0 + yy * s; out[2] = rr * s * Math.cos(th);
  }, nu, NV * 2, {
    closedU: true,
    aux: (u, v) => {
      const t = v * NV, th = u * Math.PI * 2;
      const pet = 1 - Math.abs(Math.sin(th * 6)) ** 1.4;
      return AUXN(0.08 + 0.5 * (1 - pet) * band(t) + (t > 3 && t < 5 ? 0.35 : 0), 0.25, 0.3, 0);
    },
  });
}

/** 净瓶：车旋瓶身 + 荷叶托（扁圆）。底 y0、顶 y1（顶接寻杖） */
function vase(mb, x, z, y0, y1, segs = 12) {
  const H = y1 - y0;
  mb.push(); mb.translate(x, y0, z);
  const pr = [[0.0, 0], [0.036, 0], [0.04, 0.035], [0.024, 0.09], [0.034, 0.24], [0.04, 0.4], [0.033, 0.54], [0.017, 0.66], [0.015, 0.72], [0.03, 0.76], [0.0, 0.76]];
  lathe(mb, pr.map(([r, y]) => [r, y * H, 0.15, y > 0.4 && y < 0.5 ? 0.3 : 0]), segs);
  mb.translate(0, H * 0.87, 0);
  ellipsoid(mb, 0.1, H * 0.09, 0.055, segs, 6, AUXN(0.2, 0.3, 0.2, 0));
  mb.pop();
}

// ------------------------------------------------------------------ 栏杆
/** 近景版 balustrade（汉白玉、开放折线；望柱、栏板位置与原版一致）。path 可为折线数组（segments） */
export function nearBalustrade(mb, path, y, o = {}) {
  if (o.segments) { for (const p of path) nearBalustrade(mb, p, y, { ...o, segments: false }); return; }
  const h = o.h ?? 1.0, sp = o.spacing ?? 1.45, pw = 0.2;
  const segs = path.length - 1;
  const postAux = AUXN(0.1, 0.2, 0.3, 0), panAux = AUXN(0.15, 0.15, 0.2, 0);
  for (let i = 0; i < segs; i++) {
    const a = path[i], b = path[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.3) continue;
    const k = Math.max(1, Math.round(L / sp));
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
    const rot = Math.atan2(dx, dz);
    for (let j = 0; j <= k; j++) {
      if (j === k && i < segs - 1) break;
      const x = a[0] + dx * L * j / k, z = a[1] + dz * L * j / k;
      mb.push(); mb.translate(x, y, z); mb.rotateY(rot);
      box(mb, [-pw / 2, 0, -pw / 2], [pw / 2, h + 0.1, pw / 2], 0.022, postAux);
      postHead(mb, h + 0.1, 1);
      mb.pop();
    }
    for (let j = 0; j < k; j++) {
      const x0 = a[0] + dx * L * j / k, z0 = a[1] + dz * L * j / k;
      const x1 = a[0] + dx * L * (j + 1) / k, z1 = a[1] + dz * L * (j + 1) / k;
      const ll = L / k - pw;
      mb.push(); mb.translate((x0 + x1) / 2, y, (z0 + z1) / 2); mb.rotateY(rot);
      panelSpan(mb, ll, h, panAux);
      mb.pop();
    }
  }
}

/** 一跨栏板（局部：沿 z，长 ll，居中）：地栿、华板（起框 + 盒子心）、净瓶 ×3、寻杖 */
function panelSpan(mb, ll, h, aux) {
  const hb = ll / 2;
  box(mb, [-0.13, 0, -hb], [0.13, 0.12, hb], 0.018, aux);                              // 地栿
  const y0 = 0.12, y1 = 0.12 + h * 0.48;
  box(mb, [-0.045, y0, -hb], [0.045, y1, hb], 0.006, aux);                              // 华板芯
  const fr = 0.05;
  for (const sx of [-1, 1]) {
    const x0 = sx > 0 ? 0.045 : -0.058, x1 = sx > 0 ? 0.058 : -0.045;
    // 起框（四边）
    box(mb, [x0, y0, -hb], [x1, y0 + fr, hb], 0.004, aux);
    box(mb, [x0, y1 - fr, -hb], [x1, y1, hb], 0.004, aux);
    box(mb, [x0, y0 + fr, -hb], [x1, y1 - fr, -hb + fr], 0.004, aux);
    box(mb, [x0, y0 + fr, hb - fr], [x1, y1 - fr, hb], 0.004, aux);
    // 盒子心（浅浮起的海棠池子：两段，中间以束腰隔开）
    const m = 0.045, cx0 = sx > 0 ? 0.045 : -0.052, cx1 = sx > 0 ? 0.052 : -0.045;
    const zA = -hb + fr + m, zB = hb - fr - m, zm = (zA + zB) / 2;
    if (zB - zA > 0.3) {
      box(mb, [cx0, y0 + fr + m, zA], [cx1, y1 - fr - m, zm - 0.04], 0.005, AUXN(0.15, 0.4, 0.2, 0));
      box(mb, [cx0, y0 + fr + m, zm + 0.04], [cx1, y1 - fr - m, zB], 0.005, AUXN(0.15, 0.4, 0.2, 0));
    }
  }
  const yr = h * 0.86;
  for (const f of [-0.3, 0, 0.3]) vase(mb, 0, f * ll, y1, yr - 0.055);
  box(mb, [-0.065, yr - 0.055, -hb - 0.02], [0.065, yr + 0.055, hb + 0.02], 0.035, AUXN(0.08, 0.3, 0.2, 0)); // 寻杖
}

/** 近景版 slopeRail（与 masonry.slopeRail 同参数与同布置） */
export function nearSlopeRail(mb, a, b, ya, yb, o = {}) {
  const h = o.h ?? 0.85, sp = o.spacing ?? 1.2;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 0.3) return;
  const rot = Math.atan2(b[0] - a[0], b[1] - a[1]);
  const k = Math.max(1, Math.round(L / sp));
  const yAt = (s) => ya + (yb - ya) * (s / L);
  const postAux = AUXN(0.1, 0.2, 0.3, 0), panAux = AUXN(0.15, 0.15, 0.2, 0);
  const pw = 0.18;
  mb.push(); mb.translate(a[0], 0, a[1]); mb.rotateY(rot);
  for (let j = 0; j < k; j++) {
    const s = (L * j) / k, y = yAt(s);
    mb.push(); mb.translate(0, y, s);
    box(mb, [-pw / 2, 0, -pw / 2], [pw / 2, h + 0.12, pw / 2], 0.02, postAux);
    postHead(mb, h + 0.12, 0.92);
    mb.pop();
  }
  for (let j = 0; j < k; j++) {
    const s0 = (L * j) / k + pw / 2, s1 = (L * (j + 1)) / k - (j === k - 1 ? 0.05 : pw / 2);
    const y0 = yAt(s0), y1 = yAt(s1);
    shear(mb, s0, s1, y0, y1, 0, 0.12, 0.24, panAux, 0.015);                 // 地栿
    shear(mb, s0, s1, y0, y1, 0.12, 0.12 + h * 0.46, 0.09, panAux, 0.006);   // 华板
    shear(mb, s0 + 0.05, s1 - 0.05, y0, y1, 0.17, 0.12 + h * 0.41, 0.112, AUXN(0.15, 0.4, 0.2, 0), 0.005); // 盒子心
    shear(mb, s0, s1, y0, y1, h * 0.8, h * 0.91, 0.12, AUXN(0.08, 0.3, 0.2, 0), 0.03); // 寻杖
    for (const f of [0.25, 0.5, 0.75]) {
      const sm = s0 + (s1 - s0) * f, ym = yAt(sm);
      vase(mb, 0, sm, ym + 0.12 + h * 0.46, ym + h * 0.8, 10);
    }
  }
  {
    const y = yAt(L), R = 0.36;
    mb.push(); mb.translate(0, y, L - 0.3);
    shear(mb, -0.3, 0.32, 0, 0, 0, 0.18, 0.26, panAux, 0.015);
    mb.translate(0, 0.18 + R * 0.92, 0); mb.rotateZ(Math.PI / 2);
    // 抱鼓石：鼓面微凸、鼓边一圈鼓钉线
    lathe(mb, [[0, -0.11, 0.1], [R * 0.55, -0.112], [R * 0.86, -0.104], [R * 0.92, -0.1, 0.4, 0.6], [R * 0.97, -0.085, 0, 1], [R, -0.05], [R * 1.01, 0, 0.1], [R, 0.05], [R * 0.97, 0.085, 0, 1], [R * 0.92, 0.1, 0.4, 0.6], [R * 0.86, 0.104], [R * 0.55, 0.112], [0, 0.11, 0.1]], 28);
    // 鼓面浮雕：两面各一道两圈半的卷涡（凸起的圆条，半埋在鼓面里）
    for (const sy of [-1, 1]) {
      tube(mb, (t, out) => {
        const th = t * Math.PI * 5 * sy, rr = 0.04 + 0.24 * t;
        out[0] = rr * Math.sin(th); out[1] = sy * (0.1 + 0.004 * (1 - t)); out[2] = rr * Math.cos(th);
      }, (t) => 0.011 + 0.004 * t, 90, 6, { aux: AUXN(0.3, 0.5, 0.2, 0) });
    }
    mb.pop();
  }
  mb.pop();
}

/** 平行四边形棱柱（同 masonry.shearBox），顶面两棱倒角 bv（aux.y = 1） */
function shear(mb, s0, s1, y0, y1, hb, ht, t, aux, bv = 0) {
  const x0 = -t / 2, x1 = t / 2;
  const yb = (s) => (s === s0 ? y0 : y1);
  const P = (x, s, yy) => [x, yb(s) + yy, s];
  const ed = [aux[0], 1, aux[2], aux[3]];
  const b = Math.min(bv, (ht - hb) * 0.4, t * 0.4);
  const q = (A, B, C, D, dir, a) => {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = D[0] - A[0], wy = D[1] - A[1], wz = D[2] - A[2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    if (nx * dir[0] + ny * dir[1] + nz * dir[2] >= 0) mb.quadP(A, B, C, D, a); else mb.quadP(D, C, B, A, a);
  };
  const sl = (y1 - y0) / Math.max(1e-6, s1 - s0);
  // 侧面
  q(P(x0, s0, hb), P(x0, s1, hb), P(x0, s1, ht - b), P(x0, s0, ht - b), [-1, 0, 0], aux);
  q(P(x1, s0, hb), P(x1, s1, hb), P(x1, s1, ht - b), P(x1, s0, ht - b), [1, 0, 0], aux);
  // 顶面与倒角
  q(P(x0 + b, s0, ht), P(x0 + b, s1, ht), P(x1 - b, s1, ht), P(x1 - b, s0, ht), [0, 1, -sl], aux);
  if (b > 0) {
    q(P(x0, s0, ht - b), P(x0, s1, ht - b), P(x0 + b, s1, ht), P(x0 + b, s0, ht), [-1, 1, -sl], ed);
    q(P(x1 - b, s0, ht), P(x1 - b, s1, ht), P(x1, s1, ht - b), P(x1, s0, ht - b), [1, 1, -sl], ed);
  }
  q(P(x0, s0, hb), P(x0, s1, hb), P(x1, s1, hb), P(x1, s0, hb), [0, -1, sl], aux);
  // 端面（含倒角处的五边形：拆成矩形 + 两个三角）
  for (const [s, dz] of [[s0, -1], [s1, 1]]) {
    q(P(x0, s, hb), P(x1, s, hb), P(x1, s, ht - b), P(x0, s, ht - b), [0, 0, dz], aux);
    q(P(x0 + b, s, ht - b), P(x1 - b, s, ht - b), P(x1 - b, s, ht), P(x0 + b, s, ht), [0, 0, dz], aux);
    if (b > 0) {
      const tri = (A, B, C) => {
        const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = C[0] - A[0], wy = C[1] - A[1], wz = C[2] - A[2];
        const nz = ux * wy - uy * wx; void uz; void wz;
        if (nz * dz >= 0) mb.triP(A, B, C, aux); else mb.triP(A, C, B, aux);
      };
      tri(P(x0, s, ht - b), P(x0 + b, s, ht - b), P(x0 + b, s, ht));
      tri(P(x1 - b, s, ht - b), P(x1, s, ht - b), P(x1 - b, s, ht));
    }
  }
}

/** 近景版 railStairs：踏跺 + 两侧垂带栏杆（同 masonry.railStairs 的定位） */
export function nearRailStairs(mb, x, z, rotY, w, yTop, yBot, o = {}) {
  const L2 = nearStairs(mb, x, z, rotY, w, yTop, Math.max(yBot, -0.05), { cheeks: true, seed: o.seed ?? 1, step: o.step });
  const fx = Math.sin(rotY), fz = Math.cos(rotY), sx = Math.cos(rotY), sz = -Math.sin(rotY);
  const yb = Math.max(yBot, 0.05) + 0.03;
  for (const s of [-1, 1]) {
    const off = s * (w / 2 + 0.25);
    const a = [x + sx * off, z + sz * off], b = [a[0] + fx * L2, a[1] + fz * L2];
    nearSlopeRail(mb, a, b, yTop + 0.03, yb, { h: 0.85, spacing: 1.2 });
  }
  return L2;
}

/** 系船石桩：倒角方柱、顶部收成覆斗 */
export function mooringPost(mb, X, Z) {
  mb.push(); mb.translate(X, 0, Z);
  box(mb, [-0.18, -0.3, -0.18], [0.18, 1.0, 0.18], 0.03, AUXN(0.12, 0.2, 0.35, 0));
  lathe(mb, [[0.255, 1.0], [0.255, 1.03, 0, 1], [0.19, 1.1], [0.0, 1.14]], 4, { a0: Math.PI / 4, a1: Math.PI / 4 + Math.PI * 2 });
  mb.pop();
}

void THREE;
