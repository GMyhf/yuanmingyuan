import { bankHabitat } from '../world/bankHabitat.js';
// 全园植被散布。确定性、地形感知（heightAt / waterSDF / hillsAt / padSD）、占地感知（engine.footprints），
// 并保护已知镜头的画面中心（人眼高度镜头的视线走廊里不种树）。结构参考 athenaion scatter.js（MIT），按圆明园重写。
//   1. 挂点：engine.slots.specimen_tree（以及任意 slots 中 tag 为 'specimen_tree' 的挂点）→ 院中对植/孤植
//   2. 岸线：沿 registry.terrain.shores 种垂柳（树干距水 2–5 m，倾向水面），间以桃杏
//   3. 园内：土山上松柏成林；建筑基地四周（台地外缘 0–40 m）浓密环抱；水边柳槐；其余为成团的
//      槐、榆、柳、松杂木林与林间空地；院内（台地内）只在占地空处稀疏点植；竹丛靠院墙，灌木作林下层
//   4. 园外：麦田田埂上的防护林带、村落树团（与地形着色的田块/村落图案对齐），供鸟瞰（镜头 11）
import * as L from '../world/layout.js';
import { heightAt, waterSDF } from '../world/heightfield.js';
import * as HF from '../world/heightfield.js';
import { noiseA, noiseB, noiseC, smoothstep, clamp } from '../core/noise.js';
import { RNG, hashString } from '../core/rng.js';
import { SHOTS } from '../world/shots.js';

/** 简单的点占用网格：树干间距 */
class Occ {
  constructor(cell = 8) { this.c = cell; this.m = new Map(); }
  _k(i, j) { return i * 100003 + j; }
  add(x, z, r) {
    const k = this._k(Math.floor(x / this.c), Math.floor(z / this.c));
    let b = this.m.get(k); if (!b) this.m.set(k, (b = []));
    b.push(x, z, r);
  }
  free(x, z, r) {
    const c = this.c, i0 = Math.floor((x - r - 8) / c), i1 = Math.floor((x + r + 8) / c);
    const j0 = Math.floor((z - r - 8) / c), j1 = Math.floor((z + r + 8) / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const b = this.m.get(this._k(i, j)); if (!b) continue;
      for (let q = 0; q < b.length; q += 3) { const dx = b[q] - x, dz = b[q + 1] - z, rr = b[q + 2] + r; if (dx * dx + dz * dz < rr * rr) return false; }
    }
    return true;
  }
}

// ---- 与地形着色器（src/terrain/material.js）一致的 GLSL 哈希，园外树带与田埂/村落对齐
const fract = (x) => x - Math.floor(x);
function hash12(x, y) {
  let a = fract(x * 0.1031), b = fract(y * 0.1031), c = fract(x * 0.1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return fract((a + b) * c);
}
function hash22(x, y) {
  let a = fract(x * 0.1031), b = fract(y * 0.1030), c = fract(x * 0.0973);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return [fract((a + b) * c), fract((a + c) * b)];
}

// GLSL cgVnoise2 / cgVfbm2（src/core/glsl.js）的 JS 版：园外林地与地形着色（terrain/material.js）对齐
function vnoise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash12(ix, iy), b = hash12(ix + 1, iy), c = hash12(ix, iy + 1), d = hash12(ix + 1, iy + 1);
  return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uy;
}
function vfbm2(x, y, oct) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise2(x, y); n += a; x = x * 2.02 + 5.3; y = y * 2.02 + 1.7; a *= 0.5; }
  return s / n;
}
/** r4：园外林地强度（0..1），与 material.js 的 wood 同一公式；gsd = gardenSD */
export function farWood(x, z, gsd) {
  const th = 0.6 + (0.5 - 0.6) * smoothstep(600, 2600, gsd);
  const w = vfbm2(x * 0.0021 + 13.1, z * 0.0021 + 4.7, 3) - th + 0.05 * (vfbm2(x * 0.03, z * 0.03, 2) - 0.5);
  return smoothstep(-0.012, 0.03, w);
}

// 挂点树种别名 → 库中的树种
const ALIAS = {
  pine: 'pine', yousong: 'pine', '油松': 'pine', cypress: 'bai', juniper: 'bai', bai: 'bai', cebai: 'bai', kuaibai: 'bai', '侧柏': 'bai', '桧柏': 'bai',
  locust: 'huai', huai: 'huai', sophora: 'huai', '国槐': 'huai', willow: 'willow', '垂柳': 'willow', peach: 'peach', apricot: 'peach', plum: 'peach', '桃': 'peach',
  ginkgo: 'ginkgo', '银杏': 'ginkgo', wutong: 'wutong', parasol: 'wutong', '梧桐': 'wutong', baipi: 'baipi', lacebark: 'baipi', whitepine: 'baipi', '白皮松': 'baipi',
  elm: 'elm', '榆': 'elm', bamboo: 'bamboo', '竹': 'bamboo', shrub: 'shrub', thicket: 'thicket',
  // r3：库里还没有的花木先用最接近的树形顶替（白玉兰、海棠 → 桃杏类小乔木；石榴 → 灌木）
  magnolia: 'peach', '玉兰': 'peach', crabapple: 'peach', '海棠': 'peach', pomegranate: 'shrub', '石榴': 'shrub',
};
// 树干间距（米，按单位尺度）
const OCC_R = { pine: 3.0, baipi: 2.8, bai: 1.6, willow: 3.2, huai: 3.3, elm: 3.0, ginkgo: 2.4, wutong: 2.8, peach: 1.8, bamboo: 2.0, shrub: 0.9, thicket: 2.4 };

export function scatterWorld(engine, sys, lib) {
  const t0 = performance.now();
  const q = engine.quality;
  const P = engine.params;
  const D = clamp(Number(P?.get?.('vegDensity')) || (q.density ?? 1), 0.1, 2);
  const fp = engine.footprints;
  const occ = new Occ(8);
  let R = new RNG('ymy-veg-scatter-v1');
  /** r5：新增的定点种植用独立随机流，不打乱全园散布的随机序列 */
  const withRng = (rng, fn) => { const keep = R; R = rng; try { return fn(); } finally { R = keep; } };
  const st = Object.fromEntries(Object.keys(lib).map((k) => [k, 0]));
  const tag = { slot: 0, shore: 0, hill: 0, rim: 0, court: 0, grove: 0, under: 0, belt: 0, village: 0 };
  const rej = { water: 0, fp: 0, occ: 0, shot: 0, pad: 0 };
  // 调试：?vegDbg=x0,z0,x1,z1 → 打印该范围内被占地拒绝时命中的 footprint tag
  const DBG = P?.get?.('vegDbg') ? P.get('vegDbg').split(',').map(Number) : null, dbgTags = {};
  const archPresent = fp.items.some((it) => it.tag !== 'trail');

  // ------------------------------------------------------------ 镜头保护
  // 人眼高度镜头（6–10）：相机到主体之间的视线走廊不种树；所有镜头：相机周围 25 m 不种树
  const prot = SHOTS.map((s) => {
    const dx = s.target[0] - s.pos[0], dz = s.target[2] - s.pos[2], d = Math.hypot(dx, dz);
    const low = s.pos[1] - heightAt(s.pos[0], s.pos[2]) < 20;
    return { x: s.pos[0], z: s.pos[2], ux: dx / d, uz: dz / d, d, low, tan: Math.tan((s.fov * Math.PI) / 360) * (16 / 9) * 0.62 };
  });
  const shotBlocked = (x, z, r) => {
    for (const p of prot) {
      const dx = x - p.x, dz = z - p.z;
      if (dx * dx + dz * dz < (25 + r) ** 2) return true;
      if (!p.low) continue;
      const a = dx * p.ux + dz * p.uz;
      if (a < 0 || a > p.d - 12) continue;
      const b = Math.abs(-dx * p.uz + dz * p.ux);
      if (b < a * p.tan + r) return true;
    }
    return false;
  };

  // ------------------------------------------------------------ 主体保护（r4）
  // 镜头里必须读得出的主体立面：从机位到立面采样点的视线上，树冠（球近似）不得遮挡。
  // 挂点树先逐级缩小（≥ 0.55 倍），仍挡则不种；散布树直接不种。
  const HERO = [];
  {
    const s1 = SHOTS.find((s) => s.id === 1), zg = L.ZHENGDA_GUANGMING;
    if (s1 && zg) {
      // 正大光明殿（七开间约 33.5 m，前檐 z≈480）：柱身、前檐、屋面下半
      const pts = [];
      for (let x = -16; x <= 16; x += 4) for (const y of [4.5, 7.5, 10, 12.5]) pts.push([zg.center[0] + x, L.GROUND + y, zg.center[1] + 10.5]);
      HERO.push({ cam: s1.pos, pts });
    }
  }
  const heroBlocked = (x, y, z, H, Rr) => {
    const cy = y + H * 0.62, rr = Rr * 0.9;
    for (const h of HERO) {
      const [cx0, cy0, cz0] = h.cam;
      for (const p of h.pts) {
        // 点到线段（机位 → 立面点）的距离
        const dx = p[0] - cx0, dy = p[1] - cy0, dz = p[2] - cz0;
        const L2 = dx * dx + dy * dy + dz * dz;
        let t = ((x - cx0) * dx + (cy - cy0) * dy + (z - cz0) * dz) / L2;
        if (t <= 0 || t >= 0.995) continue;
        const qx = cx0 + dx * t - x, qy = cy0 + dy * t - cy, qz = cz0 + dz * t - z;
        // 树冠在竖直方向更扁一些：竖向距离按 0.8 计
        if (qx * qx + qz * qz + (qy * 1.25) ** 2 < rr * rr) return true;
      }
    }
    return false;
  };
  const rej2 = { hero: 0, heroShrunk: 0 };

  // ------------------------------------------------------------ 放置
  const vary = (lo, hi, c) => { const v = R.range(lo, hi); return [v * R.range(c[0], c[1]), v * R.range(c[2], c[3]), v * R.range(c[4], c[5])]; };
  const TINT = {
    pine: () => vary(0.85, 1.08, [0.95, 1.04, 0.96, 1.03, 0.92, 1.04]),
    baipi: () => vary(0.9, 1.08, [0.95, 1.04, 0.96, 1.03, 0.92, 1.04]),
    bai: () => vary(0.82, 1.08, [0.95, 1.03, 0.96, 1.03, 0.94, 1.06]),
    willow: () => vary(0.88, 1.06, [0.96, 1.05, 0.97, 1.03, 0.9, 1.02]),   // r4：橄榄绿，少黄
    peach: () => vary(0.92, 1.08, [0.96, 1.05, 0.96, 1.04, 0.92, 1.04]),
    def: () => vary(0.84, 1.12, [0.94, 1.06, 0.95, 1.04, 0.86, 1.02]),
  };
  /** 林分偏色（r2）：阔叶按 ~150 m 的斑块在黄绿 / 浓绿 / 灰绿之间变化，松柏在蓝绿 / 墨绿之间 */
  const standTint = (sp, x, z, t) => {
    const a = noiseC.noise2(x / 150 + 11.3, z / 150 - 4.1), b = noiseA.noise2(x / 60 - 7.7, z / 60 + 2.9);
    let k;
    if (sp === 'pine' || sp === 'bai' || sp === 'baipi') k = [1 - 0.05 * a, 1 + 0.02 * a, 1 + 0.07 * a];
    else if (sp === 'willow') k = [1 + 0.06 * a, 1 + 0.04 * a, 1 - 0.08 * a];
    else k = [1 + 0.1 * a + 0.05 * b, 1 + 0.05 * a, 1 - 0.12 * a - 0.04 * b];
    const l = 1 + 0.08 * b;
    return [t[0] * k[0] * l, t[1] * k[1] * l, t[2] * k[2] * l];
  };
  // r3：'rockface'（叠山坎面、山面黄石）与路、驳岸一样只让开树干——松树可以长在石壁上方
  const fpSkip = (it) => it.tag === 'trail' || it.tag === 'revetment' || it.tag === 'rockface';
  const ROCKY = new Set(['rock', 'rockery']);
  /**
   * 占地检查：树干离路/驳岸 ≥ 1 m（柳可临驳岸）；树冠离建筑（墙廊桥殿）≥ 冠幅的一部分；
   * 峰石、叠石（'rock' / 'rockery'）让出整个冠幅，峰石不被树冠遮挡（r2，rockery 请求）
   */
  const fpFree = (x, z, crownR, fullR = crownR) => {
    const hits = fp.query(x, z, Math.max(1.2, crownR, fullR));
    for (const it of hits) {
      if (fpSkip(it)) { if (fp._hit(it, x, z, 1.0)) return false; continue; }
      if (ROCKY.has(it.tag)) return false;          // 已按整冠幅查询
      if (fp._hit(it, x, z, Math.max(1.2, crownR))) return false;
    }
    return true;
  };
  /**
   * 种一棵：sp 树种，s 尺度；o: { y, yaw, force（挂点：不查占地/镜头）, crownK（占地检查用的冠幅系数）, occK, variant, tilt }
   * 返回是否成功
   */
  const plant = (sp, x, z, s, o = {}) => {
    const set = lib[sp];
    if (!set || !set.length) return false;
    const v = o.variant ?? set[Math.floor(R.random() * set.length)];
    const occR = OCC_R[sp] * s * (o.occK ?? 1);
    if (!o.force) {
      if (waterSDF(x, z) < (sp === 'willow' ? 1.2 : 2.0)) { rej.water++; return false; }
      if (!occ.free(x, z, occR)) { rej.occ++; return false; }
      if (shotBlocked(x, z, v.R * s * 0.8)) { rej.shot++; return false; }
      if (!fpFree(x, z, v.R * s * (o.crownK ?? 0.7), v.R * s * 0.95)) {
        rej.fp++;
        if (DBG && x > DBG[0] && x < DBG[2] && z > DBG[1] && z < DBG[3]) for (const it of fp.query(x, z, v.R * s)) dbgTags[it.tag] = (dbgTags[it.tag] || 0) + 1;
        return false;
      }
    }
    const y = o.y ?? heightAt(x, z);
    if (HERO.length && Math.abs(x - HERO[0].pts[0][0]) < 260 && heroBlocked(x, y, z, v.H * s, v.R * s)) {
      if (!o.force) { rej2.hero++; return false; }
      let k = 1;
      while (k > 0.55 && heroBlocked(x, y, z, v.H * s * k, v.R * s * k)) k *= 0.88;
      if (heroBlocked(x, y, z, v.H * s * k, v.R * s * k)) { rej2.hero++; return false; }
      s *= k; rej2.heroShrunk++;
    }
    sys.add(v, x, y, z, o.yaw ?? R.random() * Math.PI * 2, s, { tint: standTint(sp, x, z, (TINT[sp] || TINT.def)()), width: R.range(0.9, 1.1), tilt: o.tilt });
    occ.add(x, z, occR);
    st[sp]++;
    return true;
  };
  const pickW = (w) => {
    let tot = 0; for (const k in w) tot += w[k];
    let r = R.random() * tot;
    for (const k in w) { r -= w[k]; if (r <= 0) return k; }
    return Object.keys(w)[0];
  };
  const sizeOf = (sp) => R.range(0.72, 1.2) * (R.chance(0.12) ? 1.2 : 1) * (sp === 'pine' || sp === 'bai' ? R.range(0.9, 1.05) : 1);

  // ------------------------------------------------------------ 1. 挂点（院中对植/孤植）
  const slotList = [];
  for (const k in engine.slots) {
    for (const s of engine.slots[k] || []) if (k === 'specimen_tree' || k === 'tree' || s.tag === 'specimen_tree') slotList.push(s);
  }
  const ZDGM = HF.PADS?.find((p) => p.name === '正大光明');
  for (const s of slotList) {
    const key = String(s.species ?? s.tag ?? 'huai').toLowerCase();
    const sp = ALIAS[key] || ALIAS[s.species] || (lib[key] ? key : 'huai');
    const set = lib[sp];
    const v = set[hashString(`${s.pos[0].toFixed(1)},${s.pos[2].toFixed(1)}`) % set.length];
    // size：≥ 3 视为树高（米）；< 3 视为相对尺度（jiuzhou 的挂点用 0.8–1.2 这样的倍数）
    let sc = s.size ? (s.size >= 3 ? clamp(s.size / v.H, 0.35, 2.2) : clamp(s.size, 0.5, 1.6) * R.range(0.92, 1.08)) : R.range(0.9, 1.1);
    // r3：正大光明殿前院的古松再大一些（镜头 1，director r2 待办）
    // r4：jiuzhou 挂点已给 1.35，这里不再额外放大（叠加后树冠挡住正殿前檐）；遮挡由上面的主体保护处理
    if ((sp === 'pine' || sp === 'baipi') && ZDGM && Math.abs(s.pos[0] - ZDGM.rect[0]) < ZDGM.rect[2] && Math.abs(s.pos[2] - ZDGM.rect[1]) < ZDGM.rect[3]) sc *= 1.05;
    plant(sp, s.pos[0], s.pos[2], sc, { y: s.pos[1], force: true, variant: v });
    tag.slot++;
    // r2：竹挂点扩成一小片（3–6 丛，贴着挂点四周，地面高沿用挂点 y）
    if (sp === 'bamboo') {
      const n = R.int(3, 6);
      for (let k = 0; k < n; k++) {
        const a = R.random() * Math.PI * 2, d = R.range(1.6, 3.6);
        const bx = s.pos[0] + Math.cos(a) * d, bz = s.pos[2] + Math.sin(a) * d;
        if (waterSDF(bx, bz) < 1.5 || !fp.isFree(bx, bz, 0.6)) continue;
        if (plant('bamboo', bx, bz, sc * R.range(0.75, 1.05), { y: s.pos[1], force: true })) tag.slot++;
      }
    }
  }
  // ------------------------------------------------------------ 1b. r5：镜头框景树与峰石林配植（定点，独立随机流）
  // 只查树干处的占地（不压建筑、路面），不查镜头走廊——这些树就是为压画框而种的
  const trunkFree = (x, z, r = 1.2) => {
    for (const it of fp.query(x, z, r)) if (fp._hit(it, x, z, r)) return false;
    return true;
  };
  withRng(new RNG('ymy-veg-frame-r5'), () => {
    // [树种, x, z, 尺度, 朝向（罗盘度，柳倾向水面）]
    const FRAME = [
      // 镜头 2：前湖北岸（九州清晏岛南岸）几株大柳，画面下缘左右的前景框（避开中轴三殿）
      ['willow', -97, 218, 1.85, 180], ['willow', -82, 227, 1.6, 170], ['willow', -60, 228, 1.4, 190],
      ['willow', 50, 228, 1.4, 175], ['willow', 72, 221, 1.65, 185], ['willow', 91, 218, 1.85, 180],
      // 镜头 6：谐奇趣两侧八角楼厅外、楼后的高大古榆古槐（25–30 m，冠顶高出背后林线，ref6 左右大树框景）。
      // 机位 30 m 高，树要高过背后林海的天际线才读得出剪影；画框在楼厅处的半宽约 55 m（x 1275–1385）
      ['elm', 1279, -515, 2.3], ['huai', 1271, -493, 2.0], ['elm', 1285, -541, 1.9],
      ['elm', 1381, -515, 2.3], ['huai', 1389, -493, 2.0], ['elm', 1375, -541, 1.9],
      // 镜头 8：海晏堂西面两侧成排高树（楼两翼外侧，画面左右边缘，ref8）
      ['huai', 1578, -623, 1.55], ['elm', 1591, -625, 1.6], ['huai', 1604, -622, 1.5], ['elm', 1617, -626, 1.55],
      ['elm', 1578, -527, 1.6], ['huai', 1591, -525, 1.55], ['elm', 1604, -528, 1.5], ['huai', 1617, -524, 1.6],
    ];
    let nF = 0;
    const fRej = [];
    for (const [sp, x, z, sc, face] of FRAME) {
      if (!lib[sp]?.length || waterSDF(x, z) < 1.0 || !trunkFree(x, z)) { fRej.push(`${x},${z}:${fp.query(x, z, 1.2).map((it) => it.tag).join('/') || 'water'}`); continue; }
      const yaw = face != null ? L.headingToRotY(face) - Math.PI / 2 + R.range(-0.3, 0.3) : undefined;
      if (plant(sp, x, z, sc * R.range(0.95, 1.05), { force: true, yaw })) nF++;
    }
    tag.frame = nF;
    if (fRej.length) console.log(`[vegetation] frame trees skipped: ${fRej.join('; ')}`);
    // 峰石林（镜头 1 殿后石峰）：峰间、峰后补油松（ref1 青绿石笋夹松），峰脚种灌丛压土
    const peaks = engine.registry.rockery?.peakList || [];
    let nP = 0, nS = 0;
    for (const site of [0, 1, 3]) {
      const pk = peaks.filter((p) => p.site === site);
      if (!pk.length) continue;
      const clearOf = (x, z, m) => pk.every((p) => Math.hypot(x - p.x, z - p.z) > p.r + m);
      // 峰脚灌丛：每峰 2–3 丛矮灌木贴峰脚（只盖住石底与草地的交线，不埋峰身）
      for (const p of pk) {
        const n = R.int(2, 3);
        for (let k = 0; k < n; k++) {
          const a = R.random() * Math.PI * 2, d = p.r * R.range(0.9, 1.3) + 0.4;
          const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
          if (waterSDF(x, z) < 2 || !clearOf(x, z, 0.3)) continue;
          if (plant(R.chance(0.3) ? 'thicket' : 'shrub', x, z, R.range(0.55, 0.85), { force: true })) nS++;
        }
      }
      // 峰后与两端的油松：峰群包围盒向后 4–16 m、两端外 2–10 m，离各峰 ≥ 冠幅的一半（镜头 1 从南看，峰前不种）
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const p of pk) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      const want = site === 0 ? 7 : 2;
      for (let t = 0, got = 0; t < want * 14 && got < want; t++) {
        const x = R.range(x0 - 10, x1 + 10), z = R.range(z0 - 16, z1 - 2);
        const behind = pk.every((p) => Math.abs(x - p.x) > p.r + 4 || z < p.z - p.r - 3);
        if (!behind) continue;
        if (waterSDF(x, z) < 3 || !clearOf(x, z, 3.2) || !occ.free(x, z, 3.0)) continue;
        if (plant(R.chance(0.8) ? 'pine' : 'baipi', x, z, R.range(0.9, 1.15), { force: true })) { got++; nP++; }
      }
    }
    tag.peakPine = nP; tag.peakShrub = nS;
  });
  const tSlots = performance.now();

  // ------------------------------------------------------------ 2. 岸线垂柳
  const shores = engine.registry.terrain?.shores;
  const gradW = (x, z) => {
    const e = 1.5;
    const gx = waterSDF(x + e, z) - waterSDF(x - e, z), gz = waterSDF(x, z + e) - waterSDF(x, z - e);
    const l = Math.hypot(gx, gz) || 1;
    return [gx / l, gz / l]; // 指向陆地
  };
  const bankStats = engine.registry.bankReview ||= {};
  bankStats.trees = bankStats.shrubs = 0;
  const shoreTree = (x,z) => {
    if (HF.gardenSD(x,z)>-5) return;
    const [nx,nz] = gradW(x,z);
    const {canopy,stone} = bankHabitat(x,z,nx,nz);
    const formal = HF.revetAt(x,z)>.6;
    const yaw = Math.atan2(nz,-nx);
    // 主柳、后排杂木、矮丛分层；高树留出桥头和开敞石岸。
    const side = R.sign();
    const place = (sp,along,off,size) => {
      const px=x+nx*off+nz*along, pz=z+nz*off-nx*along;
      if (HF.gardenSD(px,pz)>-2 || HF.slopeAt(px,pz)>.16) return;
      const shrub = sp==='shrub';
      if (!shrub && fp.query(px,pz,5.5).some(f=>f.tag.includes('bridge'))) return;
      if (!plant(sp,px,pz,size,{yaw:sp==='willow'?yaw+R.range(-.55,.55):undefined,
            crownK:.55,occK:shrub ? .68 : .85})) return;
      bankStats[shrub?'shrubs':'trees']++;
      tag.shore++;
    };
    if (R.chance(.16+.8*canopy)) {
      place(R.chance(.76)?'willow':'peach',0,R.range(2.3,5.5),R.range(.72,1.18));
      if (canopy>.6) place(R.pick(['elm','huai','peach']),side*R.range(4,8),R.range(6,10),R.range(.62,.95));
    }
    if (!formal && R.chance(.45+.4*stone)) {
      const count=R.int(3,7);
      for (let i=0;i<count;i++) place('shrub',side*(i*1.2-2),R.range(2.1,5.7),R.range(.48,1.05));
    }
  };
  if (shores && shores.length) {
    for (const sh of shores) {
      const pts = sh.pts;
      let acc = R.range(0, 8);
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
        const l = Math.hypot(bx - ax, bz - az);
        let t = 0;
        while (acc < l - t) {
          t += acc;
          const f = t / l;
          const x = ax + (bx - ax) * f, z = az + (bz - az) * f;
          // 柳带成段出现：噪声决定这一段岸是柳荫还是开敞
          const grp = noiseB.noise2(x / 70, z / 70);
          if (grp > -.55) shoreTree(x, z);
          acc = R.range(8, 15) / Math.sqrt(D) * (grp > 0.2 ? 0.8 : 1.2);
        }
        acc -= l - t;
      }
    }
  } else {
    // 兜底：网格上找岸带
    const cs = 10 / Math.sqrt(D);
    for (let x = -650; x < 2150; x += cs) for (let z = -700; z < 1050; z += cs) {
      const jx = x + R.random() * cs, jz = z + R.random() * cs;
      const w = waterSDF(jx, jz);
      if (w > 1.5 && w < 4.5 && R.chance(0.6)) shoreTree(jx - gradW(jx, jz)[0] * w, jz - gradW(jx, jz)[1] * w);
    }
  }
  const tShore = performance.now();

  // ------------------------------------------------------------ 3. 园内
  const hasHills = typeof HF.hillsAt === 'function', hasPad = typeof HF.padSD === 'function';
  const XL = HF.PADS?.find((p) => p.name === '西洋楼');
  const inXiyang = (x, z) => XL && x > XL.bb[0] && x < XL.bb[2] && z > XL.bb[1] && z < XL.bb[3];
  // 林木密度不随画质大幅变化（否则 preview 的树林会稀成果园）：preview 的格距只放宽 ~25%
  const cell = 6.2 / Math.pow(D, 0.3);
  // r3：园内林木按 gardenEdge（园界外不规则外溢 0–120 m 的林缘）铺到园外，鸟瞰里不再是一道直线园界
  const edgeSD = typeof HF.gardenEdge === 'function' ? HF.gardenEdge : HF.gardenSD;
  // 院内（台地内）按景区史料配置（r2）：正大光明多古松、碧桐书院梧桐、杏花春馆杏、天然图画竹、
  // 蓬岛瑶台与方壶胜境松柳、九州清晏松槐；没有列出的景区用通用院内配置
  const COURT_W = {
    '正大光明': { pine: 40, baipi: 18, bai: 16, huai: 14, ginkgo: 4 },
    '大宫门': { pine: 30, bai: 26, huai: 22, baipi: 8 },
    '九州清晏': { pine: 26, huai: 20, baipi: 10, bai: 10, willow: 8, peach: 8, wutong: 6, bamboo: 4 },
    '碧桐书院': { wutong: 40, pine: 12, huai: 12, bamboo: 10, peach: 6 },
    '杏花春馆': { peach: 46, huai: 12, elm: 12, willow: 10 },
    '天然图画': { bamboo: 30, pine: 18, wutong: 10, huai: 10, peach: 8 },
    '镂月开云': { pine: 24, baipi: 16, peach: 16, huai: 10, bai: 8 },
    '慈云普护': { pine: 26, bai: 22, huai: 14, ginkgo: 12 },
    '上下天光': { willow: 26, pine: 20, huai: 14, peach: 10 },
    '坦坦荡荡': { willow: 22, huai: 18, pine: 14, peach: 12, bamboo: 6 },
    '茹古涵今': { pine: 22, huai: 18, wutong: 12, bamboo: 10, peach: 8 },
    '方壶胜境': { pine: 34, baipi: 12, bai: 14, peach: 10, willow: 8 },
  };
  const ISLE = new Set(['九州清晏', ...L.NINE_ISLANDS.map((s) => s.name), '上下天光']);
  // r3：满栽油松的土山（镜头 1 正大光明西侧土山、寿山）：[cx, cz, 半径]
  const PINE_HILLS = [[-170, 430, 120], [0, 388, 95]];
  const pineHill = (x, z) => PINE_HILLS.some(([cx, cz, r]) => (x - cx) ** 2 + (z - cz) ** 2 < r * r);
  // r4：方壶胜境背山（镜头 5 上半幅）：山顶不留光秃草顶，林隙只留小块
  const FULL_HILLS = [[905, -592, 175], [800, -628, 115], [1010, -630, 115], [760, -560, 70]];
  const fullHill = (x, z) => FULL_HILLS.some(([cx, cz, r]) => (x - cx) ** 2 + (z - cz) ** 2 < r * r);
  // r6b：上下天光楼后的群山（镜头 3，director §8.1 第 2 条与 §8.3 B 机位）：油松成丛、丛间是灌丛（地形着色），高低错落
  const sxHill = (x, z) => x > -250 && x < 250 && z < -262 && z > -540;
  const padName = (x, z) => {
    for (const p of HF.PADS || []) {
      const b = p.bb;
      if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      if (p.rect ? true : Math.hypot(x - p.circle[0], z - p.circle[1]) < p.circle[2]) return p.name.replace(/[0-9]+$/, '');
    }
    return null;
  };
  const W = {
    hill: { pine: 58, bai: 15, huai: 6, elm: 4, baipi: 6, peach: 8, ginkgo: 1 }, // r3：山上以油松为主
    pineHill: { pine: 78, baipi: 8, bai: 8, peach: 6 },
    rim: { pine: 22, huai: 22, elm: 12, willow: 10, bai: 12, baipi: 5, peach: 7, ginkgo: 3, wutong: 4, bamboo: 3 },
    court: { pine: 26, baipi: 14, bai: 18, huai: 16, ginkgo: 6, wutong: 6, peach: 10, bamboo: 4 },
    wet: { willow: 46, huai: 14, elm: 10, peach: 10, pine: 8, bai: 4, wutong: 3 },
    grove: { huai: 24, elm: 20, pine: 20, willow: 12, bai: 9, peach: 6, ginkgo: 3, wutong: 3, baipi: 3 },
  };
  for (let gx = -800; gx < 2300; gx += cell) {
    for (let gz = -1150; gz < 1200; gz += cell) {
      const x = gx + R.random() * cell, z = gz + R.random() * cell;
      if (edgeSD(x, z) > -4) continue;
      const w = waterSDF(x, z);
      if (w < 2.0) continue;
      const hh = hasHills ? HF.hillsAt(x, z) : Math.max(0, heightAt(x, z) - L.GROUND - 0.6);
      const hill = smoothstep(1.0, 5.0, hh);
      const pd = hasPad ? HF.padSD(x, z, 80) : 80;
      const grove = noiseA.fbm2(x / 95 + 3.1, z / 95, 3);
      const fine = noiseC.noise2(x / 23, z / 23);
      // 成团：中尺度噪声把林子切成 20–60 m 的树团与林间空地
      const clump = noiseB.fbm2(x / 38 + 7.7, z / 38, 2);
      let dens, zone;
      if (pd < 0) {
        // 台地（建筑基地）内：建筑在时只在空处稀疏点植；建筑模块缺席时留空
        if (!archPresent) { rej.pad++; continue; }
        dens = inXiyang(x, z) ? 0.3 : 0.55; zone = 'court';  // r2：院内空处更密一些（0.42→0.55）
        // r3：九州诸岛院内"松柳成团"——按树团噪声成丛（团内很密、团间留空），树冠可以压到屋檐上
        if (ISLE.has(padName(x, z))) dens = 0.4 + 0.6 * smoothstep(-0.15, 0.2, clump + 0.35 * fine);
      } else if (hill > 0.15) {
        // r3：土山上油松成丛、丛间留草坡（四十景图：青绿山坡上一丛丛油松）——山形从树冠间读出来，
        // 不再被满铺的树冠盖成和平地一样的树海
        const pc = noiseB.fbm2(x / 26 + 1.7, z / 26 - 3.1, 2) + 0.3 * clump;
        dens = hill * (0.14 + 0.9 * smoothstep(-0.18, 0.22, pc)); zone = 'hill';
        if (grove < -0.5) dens *= 0.7; // 疏林草坡
        // r5：镜头 1 西侧土山——松林成丛、丛间露出草坡，山脊线（相对高 > 0.6）上树稀，山形从树冠间读出来
        if (pineHill(x, z)) {
          const ridge = smoothstep(0.55, 0.85, hh / 19);
          dens = (0.16 + 0.62 * smoothstep(-0.12, 0.25, pc)) * (1 - 0.7 * ridge) * (0.55 + 0.45 * hill);
        }
        else if (fullHill(x, z)) dens = Math.max(dens, 0.42 + 0.38 * hill + 0.25 * clump);
        else if (sxHill(x, z)) {
          // 树丛更紧、丛间更空（空处由地形着色的灌丛层填上），山脊线上留出几处豁口让山形露出来
          const pc2 = noiseB.fbm2(x / 34 + 5.1, z / 34 - 2.2, 2) + 0.25 * clump;
          dens = hill * (0.14 + 1.0 * smoothstep(-0.08, 0.22, pc2)) * (1 - 0.3 * smoothstep(0.75, 0.95, hh / 22) * smoothstep(0.0, 0.3, fine));
        }
      } else if (pd < 45) {
        dens = 0.98 - 0.006 * pd + 0.25 * clump; zone = 'rim';  // 建筑群被浓密树丛环抱，屋顶从树冠间露出
      } else if (w < 14) {
        dens = 0.35 + 0.55 * smoothstep(-0.2, 0.25, clump + 0.3 * grove); zone = 'wet';
      } else {
        // 林团更大、林间空地更少（r2）
        dens = 0.06 + 0.95 * smoothstep(-0.25, 0.15, grove + 0.45 * clump) + 0.06 * fine; zone = 'grove';
        // r6（director r6 §8 镜头 2：中景是一整块均质树毯）：约每 150–200 m 一处林窗 / 草坡（低频噪声的高处清空）
        const glade = noiseA.fbm2(x / 170 - 9.3, z / 170 + 4.7, 2) + 0.25 * clump;
        dens *= 1 - 0.9 * smoothstep(0.32, 0.5, glade);
      }
      if (w<12 && (zone==='wet' || zone==='rim')) {
        const [nx,nz] = gradW(x,z);
        const {canopy} = bankHabitat(x,z,nx,nz);
        dens *= .18+.82*canopy;
      }
      if (!R.chance(clamp(dens, 0, 1))) continue;
      const wz = zone === 'hill' ? W.hill : zone === 'rim' ? (w < 14 ? W.wet : W.rim) : zone === 'court' ? (COURT_W[padName(x, z)] || W.court) : zone === 'wet' ? W.wet : W.grove;
      let sp = zone === 'hill' && pineHill(x, z) ? pickW(W.pineHill) : pickW(wz);
      // 竹丛只在院墙/建筑旁
      if (sp === 'bamboo' && !(pd < 25)) sp = 'huai';
      // r3：山上油松大而舒展（伞形树冠在坡上成剪影）
      let s = sizeOf(sp) * (zone === 'hill' ? (sp === 'pine' ? R.range(1.0, 1.3) : R.range(0.85, 1.05)) : 1);
      // r5：林冠高低起伏——树团核心（~60 m 噪声高处）的乔木放大到 1.2–1.45 倍，树海不再是一张平板
      if (zone === 'grove' || zone === 'hill' || zone === 'wet') {
        const em = noiseC.fbm2(x / 62 - 2.3, z / 62 + 8.1, 2);
        // r6：高岗顶上（土山相对高 > 8 m）不再出挑——镜头 3 楼后山脊中央一株放大的油松冠顶刺出地平线（lookdev r5）
        const ridgeK = zone === 'hill' ? 1 - smoothstep(8, 15, hh) : 1;
        if (sp !== 'peach' && sp !== 'bamboo') s *= 1 + 0.42 * smoothstep(0.05, 0.45, em) * ridgeK - 0.12 * smoothstep(-0.1, -0.45, em);
      }
      // r6b：楼后群山的树高低错落（丛心大、丛缘小；只用确定性噪声，不多取随机数）
      if (zone === 'hill' && sxHill(x, z) && sp !== 'peach') s *= 0.74 + 0.52 * smoothstep(-0.35, 0.35, noiseC.noise2(x / 17 + 2.9, z / 17));
      const isle = zone === 'court' && ISLE.has(padName(x, z));
      const sc = zone === 'court' ? (isle ? R.range(0.9, 1.2) : R.range(0.75, 1.0)) : 1;
      const ck = zone === 'court' ? (inXiyang(x, z) ? 1.0 : isle ? 0.4 : 0.62) : 0.6;
      if (plant(sp, x, z, s * sc, { crownK: ck })) tag[zone === 'wet' ? 'grove' : zone]++;
    }
  }
  // 粉墙前的竹丛（r2）：沿院墙两侧按噪声成段种竹（墙外 1.4–2.4 m，避开建筑与水）
  for (const it of fp.items) {
    if (it.type !== 'r' || !/wall/.test(it.tag) || it.hd < 3) continue;
    const ax = it.sin, az = it.cos;            // 墙的走向（局部 z 轴）
    const nx = az, nz = -ax;                   // 墙的法线
    for (let t = -it.hd + 1.5; t < it.hd - 1.5; t += R.range(2.2, 3.4)) {
      const cx = it.x + ax * t, cz = it.z + az * t;
      if (noiseB.noise2(cx / 22 + 5.1, cz / 22) < 0.15 || !R.chance(0.7 * Math.min(1, D * 1.6))) continue;
      const side = R.chance(0.5) ? 1 : -1, off = it.hw + R.range(1.4, 2.4);
      const bx = cx + nx * off * side, bz = cz + nz * off * side;
      if (HF.gardenSD(bx, bz) > -4 || waterSDF(bx, bz) < 2) continue;
      if (inXiyang(bx, bz)) continue;
      if (plant('bamboo', bx, bz, R.range(0.75, 1.1), { crownK: 0.3, occK: 0.7 })) tag.bamboo = (tag.bamboo || 0) + 1;
    }
  }
  const tGarden = performance.now();
  // 林下层：灌木、灌丛（林缘、山脚、台地外缘）
  const cellU = 9 / Math.sqrt(D);
  for (let gx = -800; gx < 2300; gx += cellU) {
    for (let gz = -1150; gz < 1200; gz += cellU) {
      const x = gx + R.random() * cellU, z = gz + R.random() * cellU;
      if (edgeSD(x, z) > -4 || waterSDF(x, z) < 2.5) continue;
      const pd = hasPad ? HF.padSD(x, z, 80) : 80;
      if (pd < 0 && !archPresent) continue;
      const hh = hasHills ? HF.hillsAt(x, z) : 0;
      const grove = noiseA.fbm2(x / 95 + 3.1, z / 95, 3);
      // 林下层只在树团里、山脚和建筑外缘出现，开敞草坪上不放孤立灌木
      const clump = noiseB.fbm2(x / 38 + 7.7, z / 38, 2);
      const dens = (pd < 0 ? 0.05 : 0.02) + 0.35 * smoothstep(0.5, 3, hh) * (1 - smoothstep(8, 14, hh)) + 0.45 * smoothstep(0.05, 0.4, grove + 0.45 * clump) + (pd > 0 && pd < 30 ? 0.2 : 0);
      if (!R.chance(clamp(dens, 0, 0.9))) continue;
      const sp = R.chance(0.6) ? 'shrub' : 'thicket';
      if (plant(sp, x, z, R.range(0.7, 1.3), { crownK: 0.5, occK: 0.8 })) tag.under++;
    }
  }
  const tUnder = performance.now();

  // ------------------------------------------------------------ 4. 园外：田埂林带 + 村落（与地形着色同一套田块）
  const C0 = [700, 150], RMAX = 3600 * (P?.get?.('vegFar') ? Number(P.get('vegFar')) : 1);
  const farOK = (x, z) => {
    // r3：园外从林缘（gardenEdge）外 6 m 起，不再留 110 m 的光秃草带
    const g = edgeSD(x, z);
    if (g < 6) return false;
    if (Math.hypot(x - C0[0], z - C0[1]) > RMAX) return false;
    if (HF.farLand && HF.farLand(x, z) > 4) return false;
    return waterSDF(x, z) > 3;
  };
  const farPlant = (sp, x, z, s) => {
    if (!farOK(x, z)) return false;
    const set = lib[sp];
    const v = set[Math.floor(R.random() * set.length)];
    if (shotBlocked(x, z, v.R * s)) return false;
    sys.add(v, x, heightAt(x, z), z, R.random() * Math.PI * 2, s, { tint: (TINT[sp] || TINT.def)(), width: R.range(0.9, 1.15) });
    st[sp]++;
    return true;
  };
  const stepB = 7.5 / Math.sqrt(D);
  const r0x = Math.floor((C0[0] - RMAX) / 900), r1x = Math.floor((C0[0] + RMAX) / 900);
  const r0z = Math.floor((C0[1] - RMAX) / 900), r1z = Math.floor((C0[1] + RMAX) / 900);
  for (let rx = r0x; rx <= r1x; rx++) {
    for (let rz = r0z; rz <= r1z; rz++) {
      // 区块整体在园内或太远：跳过
      const cx = (rx + 0.5) * 900, cz = (rz + 0.5) * 900;
      if (Math.hypot(cx - C0[0], cz - C0[1]) > RMAX + 700) continue;
      if (HF.gardenSD(cx, cz) < -700) continue;
      const ang = (hash12(rx, rz) - 0.5) * 0.5, ca = Math.cos(ang), sa = Math.sin(ang);
      const fk = 0.8 + 0.5 * hash12(rx + 3.1, rz + 3.1);
      const fsx = 42 * fk, fsz = 115 * fk;
      // 区块四角 → 田块坐标范围
      let qx0 = 1e9, qx1 = -1e9, qz0 = 1e9, qz1 = -1e9;
      for (const [x, z] of [[rx * 900, rz * 900], [rx * 900 + 900, rz * 900], [rx * 900, rz * 900 + 900], [rx * 900 + 900, rz * 900 + 900]]) {
        const qx = ca * x + sa * z, qz = -sa * x + ca * z;
        qx0 = Math.min(qx0, qx); qx1 = Math.max(qx1, qx); qz0 = Math.min(qz0, qz); qz1 = Math.max(qz1, qz);
      }
      for (let fx = Math.floor(qx0 / fsx); fx <= Math.floor(qx1 / fsx); fx++) {
        for (let fz = Math.floor(qz0 / fsz); fz <= Math.floor(qz1 / fsz); fz++) {
          if (hash12(fz + 5, fx + 5) <= 0.7) continue;   // 该田块长边有林带（同 material.js）
          for (const side of [0, 1]) {
            if (side === 1 && R.chance(0.6)) continue;    // r2：多数田块只有一侧有树
            const qx0 = (fx + side) * fsx + (side ? -2.5 : 2.5);
            // r2：林带不规整——成组（3–8 株）出现、组间断开；株距不等；带线随噪声左右摆动、偶有双行
            let grp = 0;
            // 不少田埂干脆没有树（r3：0.35→0.6，离园越远越稀——北望镜头 2、3 里 1–3 km 外不再是满眼散树）
            {
              const mq = (fz + 0.5) * fsz, mx = (fx + side) * fsx;
              const g = HF.gardenSD(ca * mx - sa * mq, sa * mx + ca * mq);
              // r6：田埂林带再稀一些（0.6 → 0.75），线状林木改由下面的路旁/渠旁树带承担（镜头 11 平原不再是均布斑点）
              if (R.chance(0.75 + 0.2 * smoothstep(500, 2200, g))) continue;
            }
            for (let qz = fz * fsz + R.range(0, stepB * 2); qz < (fz + 1) * fsz; qz += stepB * (grp > 0 ? R.range(0.35, 0.75) : R.range(2.5, 6))) {
              if (grp <= 0) { grp = R.int(4, 14); if (R.chance(0.25 + 0.35 * Math.max(0, noiseC.noise2(qx0 / 60, qz / 60)))) { grp = 0; continue; } }
              grp--;
              // r3：带线摆动加大（长波 6 m + 短波 2.5 m），偶有离队 3–8 m 的树，远看不成直线
              const qx = qx0 + 6 * noiseB.noise2(qx0 / 90 + 1.3, qz / 90) + 2.5 * noiseC.noise2(qx0 / 23, qz / 23 + 4.1) + (R.chance(0.22) ? R.sign() * R.range(3, 8) : 0);
              const x = ca * qx - sa * qz + R.range(-1.4, 1.4), z = sa * qx + ca * qz + R.range(-1.4, 1.4);
              if (Math.floor(x / 900) !== rx || Math.floor(z / 900) !== rz) continue;
              if (farWood(x, z, HF.gardenSD(x, z)) > 0.25) continue;   // r4：林地里由下面的林地散布负责
              const r = R.random();
              const sp = r < 0.4 ? 'willow' : r < 0.72 ? 'elm' : r < 0.94 ? 'huai' : 'bai';
              if (farPlant(sp, x, z, R.range(0.6, 1.25))) tag.belt++;
            }
          }
        }
      }
    }
  }
  // r2：田野里的小片杂木林（噪声斑块）与零星孤树，打破林带的规整网格感
  {
    const stepW = 26 / Math.sqrt(D);
    for (let x = C0[0] - RMAX; x < C0[0] + RMAX; x += stepW) {
      for (let z = C0[1] - RMAX; z < C0[1] + RMAX; z += stepW) {
        const jx = x + R.random() * stepW, jz = z + R.random() * stepW;
        const wood = noiseA.fbm2(jx / 210 + 4.4, jz / 210 - 1.9, 3);
        if (wood > 0.4 + 0.12 * smoothstep(500, 2200, HF.gardenSD(jx, jz))) {
          // r3：林地斑块核心更密（替代一部分田埂林带）
          const n = R.int(5, 11) + (wood > 0.52 ? R.int(2, 6) : 0);
          for (let k = 0; k < n; k++) {
            const [dx, dz] = R.disk();
            const r = R.random();
            const sp = r < 0.35 ? 'huai' : r < 0.65 ? 'elm' : r < 0.85 ? 'willow' : 'bai';
            if (farPlant(sp, jx + dx * 12, jz + dz * 12, R.range(0.75, 1.25))) tag.belt++;
          }
        } else if (R.chance(0.05)) {
          if (farPlant(R.chance(0.6) ? 'huai' : 'elm', jx, jz, R.range(0.9, 1.3))) tag.belt++;
        }
      }
    }
  }
  // r4：园外林地（地形着色画出树冠底色，这里种出立体的树）：林缘密、林内稍疏；成熟杂木林，树大
  {
    const stepF = 16 / Math.sqrt(D);
    let nWood = 0;
    for (let x = C0[0] - RMAX; x < C0[0] + RMAX; x += stepF) {
      for (let z = C0[1] - RMAX; z < C0[1] + RMAX; z += stepF) {
        const jx = x + R.random() * stepF, jz = z + R.random() * stepF;
        const gs = HF.gardenSD(jx, jz);
        if (gs < 20) continue;
        const w = farWood(jx, jz, gs);
        if (w < 0.25) continue;
        // 林缘（w 刚过阈值）几乎全种，林内 0.6
        const p = w < 0.8 ? 0.95 : 0.55;
        if (!R.chance(p)) continue;
        const r = R.random();
        const sp = r < 0.34 ? 'huai' : r < 0.62 ? 'elm' : r < 0.78 ? 'willow' : r < 0.9 ? 'pine' : 'bai';
        if (farPlant(sp, jx, jz, R.range(0.95, 1.4))) { tag.wood = (tag.wood || 0) + 1; nWood++; }
      }
    }
  }
  // 村落树团（Voronoi 站点，与 material.js 的 village 一致：id ≥ 0.45 的格子中心附近 ~60 m）
  const VS = 520;
  for (let i = Math.floor((C0[0] - RMAX) / VS); i <= Math.floor((C0[0] + RMAX) / VS); i++) {
    for (let j = Math.floor((C0[1] - RMAX) / VS); j <= Math.floor((C0[1] + RMAX) / VS); j++) {
      if (hash12(i, j) < 0.45) continue;
      const o = hash22(i, j);
      const sx = (i + o[0]) * VS, sz = (j + o[1]) * VS;
      if (!farOK(sx, sz)) continue;
      const n = Math.round(R.range(45, 90) * D);
      for (let k = 0; k < n; k++) {
        const [dx, dz] = R.disk();
        const x = sx + dx * 68, z = sz + dz * 68;
        const r = R.random();
        const sp = r < 0.4 ? 'huai' : r < 0.65 ? 'elm' : r < 0.85 ? 'willow' : r < 0.93 ? 'peach' : 'bai';
        if (farPlant(sp, x, z, R.range(0.8, 1.2))) tag.village++;
      }
    }
  }
  // r6（director r6 §8 镜头 11）：路旁、渠旁树带——与 material.js 的路渠网格同一公式（斜网格 + 低频扭曲 + 逐线取舍），
  // 沿线两侧成行种树，按断续噪声留缺口。独立随机流，放在园外散布的最后，不打乱前面的序列
  {
    const RR = engine.rng('ymy-veg-roadbelt-r6');
    const warp = (x, z) => [45 * vfbm2(x * 0.0013, z * 0.0013, 2), 45 * vfbm2(x * 0.0013 + 7, z * 0.0013 + 7, 2)];
    const toRq = (x, z) => { const w = warp(x, z); return [0.94 * x + 0.34 * z + w[0], -0.34 * x + 0.94 * z + w[1]]; };
    // rq → xz：先去掉扭曲再逆旋转，迭代两次（扭曲是低频的，收敛很快）
    const fromRq = (qx, qz) => {
      let x = 0.94 * qx - 0.34 * qz, z = 0.34 * qx + 0.94 * qz;
      for (let it = 0; it < 3; it++) { const w = warp(x, z); const ax = qx - w[0], az = qz - w[1]; x = 0.94 * ax - 0.34 * az; z = 0.34 * ax + 0.94 * az; }
      return [x, z];
    };
    const CX = 820, CZ = 1240, step = 9 / Math.sqrt(D);
    let nBelt = 0;
    const lineTrees = (axis, k, off, sp) => {
      for (let t = -RMAX * 1.5; t < RMAX * 1.5; t += step * RR.range(0.7, 1.3)) {
        const q = axis === 0 ? [k * CX + off, t] : [t, k * CZ + off];
        if (vnoise2(q[0] * 0.018 + 4, q[1] * 0.018 + 4) < 0.33) continue;   // 断续（与地形着色同一噪声）
        const [x, z] = fromRq(q[0] + RR.range(-1.2, 1.2), q[1]);
        if (Math.hypot(x - C0[0], z - C0[1]) > RMAX) continue;
        if (farWood(x, z, HF.gardenSD(x, z)) > 0.25) continue;
        const r = RR.random();
        const s2 = sp(r);
        const set = lib[s2];
        if (!farOK(x, z)) continue;
        const v = set[Math.floor(RR.random() * set.length)];
        if (shotBlocked(x, z, v.R)) continue;
        sys.add(v, x, heightAt(x, z), z, RR.random() * Math.PI * 2, RR.range(0.8, 1.2), { tint: (TINT[s2] || TINT.def)(), width: RR.range(0.9, 1.1) });
        st[s2]++; nBelt++;
      }
    };
    const roadSp = (r) => (r < 0.45 ? 'huai' : r < 0.8 ? 'elm' : 'willow');
    const canalSp = (r) => (r < 0.7 ? 'willow' : r < 0.9 ? 'elm' : 'huai');
    const qr = RMAX * 1.6;
    for (let k = Math.floor(-qr / CX); k <= Math.ceil(qr / CX); k++) {
      const kk = k + Math.round((0.94 * C0[0] + 0.34 * C0[1]) / CX);
      if (hash12(kk, 3.1) < 0.35) continue;
      for (const sd of [-7.5, 7.5]) lineTrees(0, kk, sd, roadSp);
    }
    for (let k = Math.floor(-qr / CZ); k <= Math.ceil(qr / CZ); k++) {
      const kk = k + Math.round((-0.34 * C0[0] + 0.94 * C0[1]) / CZ);
      if (hash12(kk, 9.7) < 0.45) continue;
      for (const sd of [-7, 7]) lineTrees(1, kk, sd, canalSp);
    }
    tag.roadBelt = nBelt;
  }
  // 转弯外侧补矮丛。用独立随机流，保留前景与村落已经确定的散布。
  bankStats.verge = 0;
  for (const {name,points,width} of engine.registry.approaches || []) {
    withRng(new RNG('verge:'+name),()=>{
      for (let i=1;i<points.length-1;i++) {
        const [x,z]=points[i], [a,b]=points[i-1], [c,d]=points[i+1];
        const turn=(x-a)*(d-z)-(z-b)*(c-x);
        if (Math.abs(turn)<.1 || R.chance(.38)) continue;
        const scale=Math.sign(turn)/(Math.hypot(c-a,d-b)||1);
        for (let j=0;j<6;j++) {
          const offset=width/2+R.range(1.8,3.6);
          const u=x+(d-b)*scale*offset+R.range(-1.5,1.5);
          const v=z-(c-a)*scale*offset+R.range(-1.5,1.5);
          if (plant('shrub',u,v,R.range(.48,.9),{occK:.7})) bankStats.verge++;
        }
      }
    });
  }
  const tFar = performance.now();
  console.log(`[vegetation] scatter: slots ${Math.round(tSlots - t0)} ms, shore ${Math.round(tShore - tSlots)} ms, garden ${Math.round(tGarden - tShore)} ms, under ${Math.round(tUnder - tGarden)} ms, far ${Math.round(tFar - tUnder)} ms; ` +
    `placed ${Object.entries(tag).map(([k, v]) => `${k} ${v}`).join(', ')}; rejected ${Object.entries(rej).map(([k, v]) => `${k} ${v}`).join(', ')}, hero ${rej2.hero} (shrunk ${rej2.heroShrunk}); arch ${archPresent ? 'yes' : 'no'}`);
  if (DBG) console.log('[vegetation] vegDbg fp tags', JSON.stringify(dbgTags));
  return st;
}
