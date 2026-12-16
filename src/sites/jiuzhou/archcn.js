// 把九州景区的建筑规格（sites.js 里的简写）转换为 arch-cn 的参数并生成 Group。
// 规格字段（与 arch.js 临时版一致）：n 开间、mb 明间宽、dec 递减、d 进深、colH、platH、porch、backPorch、
// front/back 门窗、sideWalls、roof、juan、tile、glazed、dougong、balustrade、steps、colColor、panelColor、beasts。
// 归属：jiuzhou。
import * as THREE from 'three';
import * as ARCH from '../../arch-cn/index.js';
import * as ARCH_GEOM from '../../arch-cn/geom.js';
import * as ARCH_PAINT from '../../materials/painted.js';
import { C } from './materials.js';

const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
function tilesOf(s) {
  if (same(s.tile, C.tileYellow)) return same(s.ridgeColor, C.tileGreen) ? { field: 'yellow', edge: 'green' } : 'yellow';
  if (same(s.tile, C.tileGreen)) return 'green';
  return 'grey';
}
function doorsOf(v, def) {
  if (!v) return def;
  if (v === 'gate') return 'gatemid';
  return v;
}
export function halfBays(n, mb, dec = 0.9) {
  const h = [];
  for (let i = 0; i < Math.ceil(n / 2); i++) h.push(mb * dec ** i);
  return h;
}

/** 殿堂规格 → ARCH.buildHall */
export function hallCN(s, { rng, detail, lod }) {
  const n = s.n || 5, mb = s.mb || 3.6;
  const half = halfBays(n, mb, s.dec ?? 0.9);
  let steps = s.steps || 'front';
  if (steps === 'triple') {
    const xs = []; let x = mb / 2;
    for (let i = 1; i < half.length; i++) { xs.push(x + half[i] / 2); x += half[i]; }
    const side = xs[1] ?? xs[0];
    steps = [{ side: 'front', width: mb + 0.4 }, { side: 'front', at: -side, width: half[2] ?? half[1] }, { side: 'front', at: side, width: half[2] ?? half[1] }];
  }
  const platH = s.platH ?? 0.6;
  const big = n >= 7 || s.dougong;
  // r5：有前廊的殿，arch 内置匾挂在内檐（廊后金柱一线），俯视时额枋下只露一条浅色窄边、且与 props 外檐匾重复。
  // 这里不让 arch 画内檐匾，改由本函数在檐柱额枋正中发布 plaque 挂点（props 画有字匾）；plaqueFront = 尺寸倍数
  const outerPlaque = s.plaque !== false && (s.porch ?? 0) > 0 && mb >= 2.8 && !(s.storeys > 1);
  // r6：棂心只取步步锦 / 灯笼框 / 龟背锦。冰裂纹（arch 图集 3 号）是 70 个随机点连成的细折线，
  // 4K 俯视下朝房槛窗读成米色窗纸上的褐色污渍。这里先于 buildHall 取一个随机数（buildHall 拿到
  // leafPattern 后不再取），单殿随机数的总消耗不变，其余随机细节不受影响
  let leafPattern = s.leafPattern;
  if (leafPattern === undefined && !(s.storeys > 1) && rng && typeof rng.random === 'function') leafPattern = [0, 1, 2, 0][Math.floor(rng.random() * 4)];
  const g = ARCH.buildHall({
    name: s.name || 'hall',
    bays: half, rearOpenBays:s.rearOpenBays, attachedRear:s.attachedRear, platformExtra:s.platformExtra,
    depth: s.d,
    columnHeight: s.colH,
    porch: s.porch ?? 0,
    backPorch: s.backPorch ?? 0,
    roof: (s.juan ? 'juanpeng_' : '') + (s.roof || 'xieshan'),
    tiles: tilesOf(s),
    dougong: s.dougong ? (n >= 7 ? 'wucai' : 'sandou') : 'none',
    painting: s.painting || (s.dougong ? (n >= 7 ? 'hexi' : 'xuanzi') : 'suzhi'),
    platform: { height: platH, material: platH >= 1.0 || big ? 'marble' : platH < 0.35 ? 'brick' : 'bluestone', balustrade: !!s.balustrade, steps },
    doors: { front: doorsOf(s.front, 'mixed'), back: doorsOf(s.back, 'wall'), sides: s.sideWalls === 'open' ? 'open' : 'wall' },
    lattice: same(s.panelColor, C.green) ? 'green' : 'red',
    ...(leafPattern !== undefined ? { leafPattern } : {}),
    columnColor: same(s.colColor, C.green) ? 'green' : 'red',
    plaque: s.plaque !== false && !outerPlaque,
    beasts: s.beasts ?? (s.dougong ? 3 : 0),
    storeys: s.storeys, upperHeight: s.upperHeight, doors2: s.doors2,
    rng, detail, lod,
  });
  if (outerPlaque) {
    // 与 arch hall.js 的匾尺寸一致（明间宽的一半，≤ 3.2 m；高 = 0.36 宽）；挂在檐柱额枋下正中、柱列外 0.43 m
    const W = half.reduce((a, b, i) => a + (i ? 2 * b : b), 0), D = s.d ?? Math.min(18, Math.max(5, 0.45 * W));
    const f = s.plaqueFront || 1, pw = Math.min(mb * 0.5, 3.2) * f, ph = Math.min(mb * 0.5, 3.2) * 0.36 * f;
    const slots = (g.userData.slots ||= {});
    // 匾顶抵住檐枋下皮（柱顶下约 0.45 m）：挂得过高会被出檐挡住，俯视镜头里只剩一条窄边
    slots.plaque = [{ pos: [0, platH + (s.colH ?? 4) - 0.45 - ph / 2, D / 2 + 0.43], facing: 0, size: [pw, ph] }];
  }
  return g;
}

/**
 * 楼阁规格（lower / upper 两段，可选 third）→ ARCH.buildTower（arch-cn 第 2 轮楼阁：下层檐廊/敞厅、腰檐、平坐镂空木栏杆、上层）。
 * arch-cn 尚无 buildTower 时退回 buildHall({ storeys: 2 })。
 */
export function towerCN(s, opt) {
  const lo = s.lower || {}, up = s.upper || {};
  if (typeof ARCH.buildTower !== 'function') {
    const d2 = { front: doorsOf(up.front, 'windows'), back: doorsOf(up.back, 'windows'), sides: up.sideWindows ? 'windows' : 'wall' };
    return hallCN({
      ...lo, name: s.name, n: lo.n || up.n, mb: lo.mb || up.mb, d: lo.d ?? up.d,
      roof: up.roof || 'xieshan', juan: up.juan, tile: up.tile, ridgeColor: up.ridgeColor,
      colColor: lo.colColor || up.colColor, panelColor: lo.panelColor || up.panelColor,
      storeys: 2, upperHeight: up.colH, doors2: d2, plaque: s.plaque, beasts: s.beasts ?? 0,
    }, opt);
  }
  const n = lo.n || up.n || 3, mb = lo.mb || up.mb || 3.6;
  const green = same(lo.colColor || up.colColor, C.green);
  const platH = lo.platH ?? 0.6;
  const storeys = s.storeys || 2;
  const doors = [
    { front: doorsOf(lo.front, 'mixed'), back: doorsOf(lo.back, 'windows'), sides: lo.sideWalls === 'open' ? 'open' : 'windows' },
    { front: doorsOf(up.front, 'windows'), back: doorsOf(up.back, 'windows'), sides: up.sideWindows === false ? 'wall' : 'windows' },
  ];
  if (storeys > 2) doors.push({ front: 'windows', back: 'windows', sides: 'windows' });
  return ARCH.buildTower({
    name: s.name || 'tower',
    storeys,
    bays: halfBays(n, mb, lo.dec ?? 0.9),
    depth: lo.d ?? up.d,
    heights: [lo.colH, up.colH, s.thirdH].filter((v) => v !== undefined),
    lower: s.lowerMode || 'gallery',
    gallery: lo.porch || undefined,
    setback: s.setback,
    ...(s.waist !== undefined ? { waist: s.waist } : {}),
    ...(s.upperGallery !== undefined ? { upperGallery: s.upperGallery } : {}),
    ...(s.pingzuoH !== undefined ? { pingzuoH: s.pingzuoH } : {}),
    ...(s.guaLuoPattern ? { guaLuoPattern: s.guaLuoPattern } : {}),
    ...(s.platformExtra !== undefined ? { platformExtra: s.platformExtra } : {}),
    balcony: { out: s.balcony, pattern: s.railPattern || 'wan', style: s.railStyle || 'xunzhang', ...(s.railColors || {}) },
    doors,
    roof: (up.juan ? 'juanpeng_' : '') + (up.roof || 'xieshan'),
    tiles: tilesOf(up.tile ? up : s),
    dougong: s.dougong ? 'sandou' : 'none',
    painting: s.painting || 'suzhi',
    columnColor: green ? 'green' : 'red',
    lattice: same(lo.panelColor || up.panelColor, C.green) ? 'green' : 'red',
    platform: { height: platH, material: platH >= 1.0 ? 'marble' : 'bluestone', balustrade: false, steps: lo.steps || 'front' },
    plaque: s.plaque !== false,
    beasts: s.beasts ?? 0,
    ...opt,
  });
}

/** 亭规格 → ARCH.buildPavilion */
export function pavCN(s, { rng, detail, lod }) {
  const sides = s.sides || 4;
  const shape = sides === 6 ? 'hex' : sides === 8 ? 'oct' : 'square';
  const R = s.R || 2.2;
  const size = sides === 4 ? R * Math.SQRT2 : R * 2;
  return ARCH.buildPavilion({
    name: s.name || 'pavilion', shape, size, columnHeight: s.colH,
    roof: s.roof === 'xieshan' || s.roof === 'cross' ? (sides === 4 ? 'xieshan' : 'cuanjian') : 'cuanjian',
    tiles: tilesOf(s), columnColor: same(s.colColor, C.green) ? 'green' : 'red',
    platform: { height: s.noPlatform ? 0.01 : (s.platH ?? 0.45), material: 'bluestone', steps: s.noPlatform ? 0 : 1 },
    seats: s.bench !== false,
    finial: s.finialMat === 'tile' ? 'tile' : 'gold',
    rng, detail, lod,
  });
}

// ------------------------------------------------------------------ 六角楼阁（r4）
const prof = (d, Rr, k0, k1, p) => { const t = Math.min(1.2, Math.max(0, d / Rr)); return d * (k0 + (k1 - k0) * Math.pow(t, p) / (p + 1)); };
const clampN = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * 六角多层楼阁（自鸣钟楼）：arch-cn buildTower 只有矩形平面，这里用 arch-cn 的部件
 * （column、paintedBeam、buildRoof 攒尖 / 下檐裙坡、槅扇贴图）组装。
 * s: { name, R: 底层柱网外接圆半径（= 边长）, heights: [各层柱高], setback: 每层内收（米）, platH, tile }
 * 局部原点 = 台基中心地面，正面（门）朝 +Z。userData.footprint / eaveY / height 与 arch-cn 一致。
 */
export function hexTowerCN(s, { rng, detail = 1, lod = 'near' } = {}) {
  const PI = Math.PI, N = 6;
  const det = detail;
  const kit = new ARCH.Kit(s.name || 'hexTower', {});
  const hs = s.heights || [3.6, 3.0, 2.6];
  const R0 = s.R || 3.2, sb = s.setback ?? 0.4;
  const yP = s.platH ?? 0.7;
  const vert = (R, k) => { const a = ((k + 0.5) * 2 * PI) / N; return [R * Math.sin(a), R * Math.cos(a)]; };
  const rot = (k) => new THREE.Matrix4().makeRotationY(((k + 1) * 2 * PI) / N); // 第 k 条边转到 +z
  const near = lod !== 'far';
  // ---- 台基：六角青石台 + 正面踏跺
  const st = kit.mb('bluestone');
  const Rp = R0 + 1.1;
  {
    const ol = []; for (let k = 0; k < N; k++) ol.push(vert(Rp, k));
    st.push(); st.rotateX(-PI / 2);
    ARCH_GEOM.extrudeXY(st, ol.map(([x, z]) => [x, -z]), [], 0, yP, { aux: [0.1, 0.8, 0.3, 3.0 + Math.min(0.09, yP / 10)] });
    st.pop();
    const ap = Rp * Math.cos(PI / N), n = Math.max(1, Math.round(yP / 0.15)), rise = yP / n, w = 2.2;
    for (let i = 0; i < n; i++) ARCH_GEOM.box(st, [-w / 2, yP - (i + 1) * rise - 0.02, ap + i * 0.32 - 0.02], [w / 2, yP - i * rise, ap + (i + 1) * 0.32], { aux: [0.05, 0.9, 0.1, 0], faces: { bottom: false } });
  }
  const red = kit.mb('red'), P = kit.mb('painted');
  const leafR = (k) => ARCH_PAINT.atlasRect('leaf', k);
  const sub = (r, f0, f1) => [r[0], r[1] + (r[3] - r[1]) * f0, r[2], r[1] + (r[3] - r[1]) * f1];
  const swRed = ARCH_PAINT.atlasRect('swatch', 'red', 4);
  let y0 = yP, R = R0, info = null, eaveY0 = 0;
  const tileSp = 0.2, T = 0.14;
  for (let i = 0; i < hs.length; i++) {
    const H = hs[i], top = i === hs.length - 1;
    const r = clampN(H / 18, 0.12, 0.2);
    const ap = R * Math.cos(PI / N), L = R; // 正六边形边长 = 外接圆半径
    for (let k = 0; k < N; k++) { const [x, z] = vert(R, k); ARCH.column(kit, x, z, y0, H, r, { color: 'red', detail: det, base: i === 0 }); }
    const yC = y0 + H, bh = clampN(H * 0.08, 0.2, 0.32);
    for (let k = 0; k < N; k++) {
      const m = rot(k);
      P.push(); P.apply(m);
      ARCH.paintedBeam(kit, -L / 2 - r * 0.5, L / 2 + r * 0.5, yC, yC + bh * 1.3, ap, bh * 1.2, 'xuanzi', 0);
      ARCH.paintedBeam(kit, -L / 2 + r, L / 2 - r, yC - bh * 1.6, yC - bh * 0.5, ap, bh * 0.8, 'xuanzi', 2);
      // 槅扇 / 槛窗（槅扇贴图，柱间两扇；底层正面为门，其余为槛墙 + 槛窗）
      const door = i === 0 && k === N - 1;
      const xa = -L / 2 + r, xb = L / 2 - r, nl = 2, wl = (xb - xa) / nl;
      const yTop = yC - bh * 1.6, zc = ap - 0.06;
      const ySill = door ? y0 : y0 + Math.min(0.85, H * 0.28);
      if (!door) {
        red.push(); red.apply(m);
        ARCH_GEOM.box(red, [xa, y0, zc - 0.14], [xb, ySill, zc + 0.08], { aux: [0.12, 0.6, 0, 0] });
        red.pop();
      }
      for (let j = 0; j < nl; j++) {
        const lr = door ? leafR(j % 2) : sub(leafR(2 + (j % 2)), 0.0, 0.62);
        if (near) ARCH_GEOM.box(P, [xa + j * wl + 0.01, ySill, zc - 0.03], [xa + (j + 1) * wl - 0.01, yTop, zc + 0.03], { uv: (fi) => (fi <= 1 ? lr : swRed) });
        else ARCH_GEOM.box(P, [xa + j * wl, ySill, zc - 0.03], [xa + (j + 1) * wl, yTop, zc + 0.03], { uv: () => swRed });
      }
      P.pop();
    }
    const yPur = yC + bh * 1.3;
    const ovh = top ? 0.32 * H : 0.28 * H;
    const A = ap + ovh;
    if (!top) {
      // 腰檐：六角下檐裙坡，裙坡内缘收到上一层柱网外 5 cm
      const Rn = R - sb, apN = Rn * Math.cos(PI / N);
      const k0 = 0.42, k1 = 0.9, p = 1.6;
      const yEave = yPur + T - prof(ovh, A, k0, k1, p);
      const skirtD = A - apN - 0.05;
      ARCH.buildRoof(kit, { type: 'cuanjian', sides: N, apothem: A, skirtD, yEave, k0, k1, p, lift: 0.4, out: 0.35, tileSp, tileR: tileSp * 0.3, ridgeH: 0.35, beasts: 0, edgeW: 0, soffit: ovh + 0.6, thick: T, detail: det, lod, rng });
      if (i === 0) eaveY0 = yEave;
      const ySk = yEave + prof(skirtD, A, k0, k1, p);
      // 上层自裙坡顶起（下沿 0.3 m 埋进裙坡），裙坡与上层之间的承椽枋（红色围板）
      y0 = ySk + 0.25;
      for (let k = 0; k < N; k++) {
        red.push(); red.apply(rot(k));
        ARCH_GEOM.box(red, [-Rn / 2, ySk - 0.3, apN - 0.12], [Rn / 2, y0, apN + 0.04], { aux: [0.1, 0.3, 0, 0] });
        red.pop();
      }
      R = Rn;
    } else {
      const k0 = 0.45, k1 = 1.45, p = 2.0;
      const yEave = yPur + T - prof(ovh, A, k0, k1, p);
      info = ARCH.buildRoof(kit, { type: 'cuanjian', sides: N, apothem: A, yEave, k0, k1, p, lift: 0.55, out: 0.45, tileSp, tileR: tileSp * 0.3, ridgeH: 0.4, beasts: 0, edgeW: 0, soffit: A, thick: T, finial: 'gold', detail: det, lod, rng });
    }
  }
  const g = kit.finalize();
  g.name = s.name || 'hexTower';
  g.userData.footprint = { r: Rp + 0.8, hw: Rp + 0.8, hd: Rp + 0.8 };
  g.userData.height = (info?.top ?? info?.yRidge ?? y0) + 0.2;
  g.userData.eaveY = eaveY0;
  g.userData.kind = 'tower';
  g.userData.slots = { lantern: [], plaque: [] };
  return g;
}
