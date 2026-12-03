// 中式木构库：门（垂花门、宫门、月洞门）与牌楼。
import * as THREE from 'three';
import { Kit } from './kit.js';
import { buildRoof } from './roof.js';
import { buildHall, asRng, tileKeyOf, gateLeaves } from './hall.js';
import { buildWall } from './wall.js';
import { column, paintedBeam, queti, platform, dougongGeometry, PI } from './parts.js';
import { box, lathe, clamp } from './geom.js';
import { atlasRect } from '../materials/painted.js';
import { tileSpec } from '../materials/glazed.js';

/**
 * @param {object} o
 *   type: 'chuihua'（垂花门）| 'gongmen'（宫门：三/五开间门殿，明间实榻大门）| 'yuedong'（月洞门：一段带圆洞的墙）
 *   width：开口宽（垂花门柱距，默认 3.2）；tiles；painting；wall: 月洞门墙样式 'white'|'grey'|'red'
 *   宫门可传 buildHall 的全部参数（bays、roof、dougong…）
 * @returns {THREE.Group} 局部原点 = 门中心地面，正面 +Z
 */
export function buildGate(o = {}) {
  const type = o.type || 'chuihua';
  if (type === 'gongmen') {
    const bays = o.bays || [4.2, 3.6];
    const n = bays.length * 2 - 1;
    return buildHall({
      roof: 'xieshan', tiles: 'yellow', dougong: 'sandou', painting: 'xuanzi', depth: 7.5, porch: 0,
      platform: { height: 0.9, material: 'bluestone', steps: 'both' }, ...o,
      bays, doors: { front: n <= 3 ? 'gate' : 'gatemid', back: 'open', sides: 'wall', ...(o.doors || {}) },
      name: o.name || 'gongmen',
    });
  }
  if (type === 'yuedong') {
    const w = o.width ?? 6;
    const g = buildWall([[-w / 2, 0], [w / 2, 0]], { style: o.wall || 'white', height: o.height, openings: [{ type: 'moon', at: w / 2, r: o.r ?? 1.1 }], detail: o.detail });
    g.userData.kind = 'gate';
    return g;
  }
  // ---------------- 垂花门（一殿一卷简化为卷棚悬山 + 前檐垂柱）
  const rng = asRng(o.rng ?? o.seed, 'chuihua');
  const det = o.detail ?? 1;
  const kit = new Kit(o.name || 'chuihua', { tileKey: tileKeyOf(o.tiles || 'grey') });
  const w = o.width ?? 3.2, d = o.depth ?? 2.6;
  const H = o.height ?? 3.0;
  const yP = 0.45;
  platform(kit, { x0: -w / 2 - 0.6, x1: w / 2 + 0.6, z0: -d / 2 - 0.4, z1: d / 2 + 0.6, h: yP, material: 'bluestone', steps: [{ side: 'front', width: w - 0.4 }, { side: 'back', width: w - 0.4 }], detail: det });
  const r = 0.13;
  const paint = o.painting || 'suzhi';
  // 后排落地柱（门在后柱间），前排垂柱（悬在檐下）
  const zb = -d / 2 + 0.3, zf = d / 2;
  for (const s of [-1, 1]) column(kit, s * w / 2, zb, yP, H, r, { color: 'red', detail: det });
  const yC = yP + H;
  // 麻叶抱头梁（前后贯通，挑出前檐承垂柱）
  for (const s of [-1, 1]) {
    const m = new THREE.Matrix4().makeRotationY(PI / 2).setPosition(s * w / 2, 0, 0);
    paintedBeam(kit, -d / 2 - 0.1, d / 2 + 0.35, yC - 0.3, yC, 0, 0.22, paint, 2, { matrix: m });
    // 垂柱 + 莲瓣垂头
    const red = kit.mb('green');
    red.push(); red.translate(s * w / 2, 0, zf);
    box(red, [-0.1, yC - 1.0, -0.1], [0.1, yC - 0.3, 0.1], { aux: [0, 0.3, 0, 0] });
    red.pop();
    const pt = kit.mb('painted');
    pt.push(); pt.translate(s * w / 2, yC - 1.0, zf);
    const rr = atlasRect('swatch', 'greenG', 4);
    const b0 = pt.count;
    lathe(pt, [[0.001, -0.42], [0.08, -0.4], [0.15, -0.3], [0.17, -0.18], [0.13, -0.06], [0.1, 0]], 10);
    for (let i = b0; i < pt.count; i++) { pt.U.a[i * 2] = (rr[0] + rr[2]) / 2; pt.U.a[i * 2 + 1] = (rr[1] + rr[3]) / 2; }
    pt.pop();
  }
  // 前檐檩垫枋 + 花罩（楣子），后檐枋
  const fr = new THREE.Matrix4().makeTranslation(0, 0, zf);
  paintedBeam(kit, -w / 2 - 0.15, w / 2 + 0.15, yC, yC + 0.28, 0, 0.26, paint, 0, { matrix: fr });
  paintedBeam(kit, -w / 2 + 0.1, w / 2 - 0.1, yC - 0.18, yC, 0, 0.1, paint, 1, { matrix: fr });
  paintedBeam(kit, -w / 2 + 0.1, w / 2 - 0.1, yC - 0.45, yC - 0.18, 0, 0.2, paint, 2, { matrix: fr });
  const mbP = kit.mb('painted');
  box(mbP, [-w / 2 + 0.1, yC - 0.95, zf - 0.025], [w / 2 - 0.1, yC - 0.45, zf + 0.025], { uv: (fi) => (fi <= 1 ? atlasRect('railing', 0, 2) : atlasRect('swatch', 'green', 4)) });
  queti(kit, -w / 2 + 0.1, yC - 0.95, zf, 1, 0.5, 0.35, 0.06, { swatch: 'greenG' });
  queti(kit, w / 2 - 0.1, yC - 0.95, zf, -1, 0.5, 0.35, 0.06, { swatch: 'greenG' });
  const br = new THREE.Matrix4().makeTranslation(0, 0, zb);
  paintedBeam(kit, -w / 2 - 0.15, w / 2 + 0.15, yC, yC + 0.28, 0, 0.26, paint, 0, { matrix: br });
  paintedBeam(kit, -w / 2 + r, w / 2 - r, yC - 0.45, yC, 0, 0.2, paint, 2, { matrix: br });
  // 门（攒边门：用实榻门近似，门钉少）
  gateLeaves(kit, br, -w / 2 + r, w / 2 - r, yP, yC - 0.45, det, 0);
  // 屋顶
  const ovh = 0.7;
  const hz = d / 2 + ovh, hx = w / 2 + 0.6;
  const k0 = 0.42, k1 = 0.75, p = 1.4, T = 0.12, b = 0.3;
  const prof = (dd) => { const t = clamp(dd / (hz - b), 0, 1.2); return dd * (k0 + (k1 - k0) * Math.pow(t, p) / (p + 1)); };
  const yEave = yC + 0.28 + T - prof(ovh);
  buildRoof(kit, { type: 'xuanshan', juanpeng: true, hx, hz, yEave, k0, k1, p, lift: 0, out: 0, tileSp: 0.19, tileR: 0.055, ridgeH: 0.3, beasts: 0, soffit: hz, thick: T, yWallTop: yC, gableZ: d / 2, bargeOut: 0.45, detail: det, rng });
  const g = kit.finalize();
  g.userData.footprint = { hw: w / 2 + 1.0, hd: d / 2 + 1.6 };
  g.userData.kind = 'gate';
  g.userData.slots = { lion: [{ pos: [-w / 2 - 0.9, 0, d / 2 + 1.4], facing: 0 }, { pos: [w / 2 + 0.9, 0, d / 2 + 1.4], facing: 0 }] };
  return g;
}

/**
 * 牌楼（三间四柱三楼 / 一间二柱一楼）。
 * @param {object} o bays: 1|3（默认 3）；width: 明间宽（默认 4.2）；sideWidth（默认 3.2）；height: 柱高（默认 5.5）
 *   tiles（默认 yellow）；painting（默认 hexi）；material: 'wood'（朱红木柱）|'stone'（石牌坊，汉白玉）；rng；detail；lod（'far' 第 5 轮）
 */
export function buildPaifang(o = {}) {
  const rng = asRng(o.rng ?? o.seed, 'paifang');
  // 第 5 轮：lod 'far'——斗拱退为一条彩画斗栱带、不出雀替与柱础细部，楼顶用远景屋面（无瓦垄实体、无走兽）
  const far = o.lod === 'far';
  const det = far ? Math.min(o.detail ?? 1, 0.4) : o.detail ?? 1;
  const kit = new Kit(o.name || 'paifang', { tileKey: tileKeyOf(o.tiles || 'yellow') });
  const nb = o.bays === 1 ? 1 : 3;
  const bw = o.width ?? 4.2, sw = o.sideWidth ?? 3.2;
  const H = o.height ?? 5.5;
  const stone = o.material === 'stone';
  const xs = nb === 1 ? [-bw / 2, bw / 2] : [-bw / 2 - sw, -bw / 2, bw / 2, bw / 2 + sw];
  const r = 0.26;
  const paint = o.painting || 'hexi';
  for (const x of xs) {
    if (stone) box(kit.mb('marble'), [x - r, 0, -r], [x + r, H + 0.4, r], { aux: [0.05, 0.8, 0.4, 0] });
    else column(kit, x, 0, 0, H + 0.4, r, { color: 'red', detail: det, base: false });
    // 夹杆石
    box(kit.mb('bluestone'), [x - r * 1.9, 0, -r * 1.9], [x + r * 1.9, 1.6, r * 1.9], { aux: [0.1, 0.8, 0.3, 3.04] });
    box(kit.mb('bluestone'), [x - r * 1.6, 1.6, -r * 1.6], [x + r * 1.6, 1.8, r * 1.6], { aux: [0.1, 0.8, 0.3, 0] });
  }
  const spec = tileSpec(o.tiles || 'yellow');
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1];
    const main = nb === 1 || i === 1;
    const top = main ? H + 0.9 : H;
    // 大小额枋 + 折柱花板（彩画）
    paintedBeam(kit, a + r, b - r, top - 1.5, top - 1.05, 0, 0.4, paint, 2);
    paintedBeam(kit, a + r, b - r, top - 1.05, top - 0.75, 0, 0.16, paint, 1);
    paintedBeam(kit, a + r, b - r, top - 0.75, top - 0.2, 0, 0.42, paint, 0);
    if (!far) {
      queti(kit, a + r, top - 1.5, 0, 1, Math.min(1.0, (b - a) * 0.2), 0.5, 0.16, { swatch: 'greenG' });
      queti(kit, b - r, top - 1.5, 0, -1, Math.min(1.0, (b - a) * 0.2), 0.5, 0.16, { swatch: 'greenG' });
    }
    if (main) {
      const pr = atlasRect('plaque');
      box(kit.mb('painted'), [-(b - a) * 0.22, top - 1.0, 0.18], [(b - a) * 0.22, top - 0.25, 0.26], { uv: (fi) => (fi === 0 || fi === 1 ? pr : atlasRect('swatch', 'gold', 4)) });
    }
    // 平板枋 + 斗拱
    const yD = top - 0.2;
    box(kit.mb('painted'), [a - 0.1, yD, -0.3], [b + 0.1, yD + 0.15, 0.3], { uv: () => atlasRect('swatch', 'blueG', 4) });
    const dk = 0.06;
    const n = Math.max(2, Math.round((b - a) / (11 * dk)));
    const gH = dougongGeometry('wucai', dk, 0, 'G');
    if (far) box(kit.mb('painted'), [a - 0.05, yD + 0.15, -gH.proj * 0.8], [b + 0.05, yD + 0.15 + gH.height, gH.proj * 0.8], { uv: () => atlasRect('swatch', 'blueG', 4) });
    else for (let k = 0; k <= n; k++) {
      const x = a + (k / n) * (b - a);
      for (const ang of [0, PI]) {
        const gi = dougongGeometry('wucai', dk, k % 2, 'G');
        const P = kit.mb('painted');
        P.push(); P.translate(x, yD + 0.15, 0); P.rotateY(ang); P.merge(gi.mb); P.pop();
      }
    }
    // 楼顶：庑殿
    const ovh = 0.55, hx = (b - a) / 2 + ovh + 0.2, hz = 0.5 + gH.proj + ovh;
    const k0 = 0.45, k1 = 1.1, p = 1.6, T = 0.14;
    const prof = (d) => { const t = clamp(d / hz, 0, 1.2); return d * (k0 + (k1 - k0) * Math.pow(t, p) / (p + 1)); };
    const yEave = yD + 0.15 + gH.height + T - prof(ovh);
    const sub = new Kit('lou', { tileKey: kit.tileKey });
    buildRoof(sub, { type: 'wudian', hx, hz, yEave, k0, k1, p, lift: 0.35, out: 0.3, liftLen: 1.2, tileSp: 0.18, tileR: 0.055, ridgeH: 0.45, beasts: spec.field === 'grey' ? 0 : 3, edgeW: spec.edge !== spec.field ? 0.5 : 0, soffit: hz, thick: T, detail: det, lod: far ? 'far' : undefined, rng });
    kit.absorb(sub, new THREE.Matrix4().makeTranslation((a + b) / 2, 0, 0));
  }
  // 戗杆（斜撑）
  if (!stone && o.braces) for (const x of [xs[0], xs[xs.length - 1]]) for (const s of [-1, 1]) {
    const mb = kit.mb('red');
    const A = [x, 0, s * 1.6], B = [x, H * 0.55, s * 0.25];
    const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2];
    const L = Math.hypot(dx, dy, dz);
    mb.push(); mb.translate(...A); mb.apply(new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), new THREE.Vector3(dx, dy, dz), new THREE.Vector3(1, 0, 0)));
    box(mb, [-0.045, -0.045, 0], [0.045, 0.045, -L], { aux: [0, 0.3, 0, 0] });
    mb.pop();
  }
  const g = kit.finalize();
  const W = xs[xs.length - 1] - xs[0];
  g.userData.footprint = { hw: W / 2 + 1.2, hd: 2.3 };
  g.userData.kind = 'paifang';
  g.userData.height = H + 3.5;
  void lathe;
  return g;
}
