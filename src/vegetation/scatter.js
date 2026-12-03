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

// 挂点树种别名 → 库中的树种
const ALIAS = {
  pine: 'pine', yousong: 'pine', '油松': 'pine', cypress: 'bai', juniper: 'bai', bai: 'bai', cebai: 'bai', kuaibai: 'bai', '侧柏': 'bai', '桧柏': 'bai',
  locust: 'huai', huai: 'huai', sophora: 'huai', '国槐': 'huai', willow: 'willow', '垂柳': 'willow', peach: 'peach', apricot: 'peach', plum: 'peach', '桃': 'peach',
  ginkgo: 'ginkgo', '银杏': 'ginkgo', wutong: 'wutong', parasol: 'wutong', '梧桐': 'wutong', baipi: 'baipi', lacebark: 'baipi', whitepine: 'baipi', '白皮松': 'baipi',
  elm: 'elm', '榆': 'elm', bamboo: 'bamboo', '竹': 'bamboo', shrub: 'shrub', thicket: 'thicket',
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
  const R = new RNG('ymy-veg-scatter-v1');
  const st = Object.fromEntries(Object.keys(lib).map((k) => [k, 0]));
  const tag = { slot: 0, shore: 0, hill: 0, rim: 0, court: 0, grove: 0, under: 0, belt: 0, village: 0 };
  const rej = { water: 0, fp: 0, occ: 0, shot: 0, pad: 0 };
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

  // ------------------------------------------------------------ 放置
  const vary = (lo, hi, c) => { const v = R.range(lo, hi); return [v * R.range(c[0], c[1]), v * R.range(c[2], c[3]), v * R.range(c[4], c[5])]; };
  const TINT = {
    pine: () => vary(0.85, 1.08, [0.95, 1.04, 0.96, 1.03, 0.92, 1.04]),
    baipi: () => vary(0.9, 1.08, [0.95, 1.04, 0.96, 1.03, 0.92, 1.04]),
    bai: () => vary(0.82, 1.08, [0.95, 1.03, 0.96, 1.03, 0.94, 1.06]),
    willow: () => vary(0.9, 1.12, [0.95, 1.08, 0.97, 1.05, 0.85, 1.0]),
    peach: () => vary(0.92, 1.08, [0.96, 1.05, 0.96, 1.04, 0.92, 1.04]),
    def: () => vary(0.84, 1.12, [0.94, 1.06, 0.95, 1.04, 0.86, 1.02]),
  };
  const fpSkip = (it) => it.tag === 'trail';
  /** 占地检查：树干离路 ≥ 1 m，树冠离建筑（墙廊桥殿）≥ 冠幅的一部分 */
  const fpFree = (x, z, crownR) => {
    const hits = fp.query(x, z, Math.max(1.2, crownR));
    for (const it of hits) {
      if (fpSkip(it)) { if (fp._hit(it, x, z, 1.0)) return false; continue; }
      return false;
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
      if (!fpFree(x, z, v.R * s * (o.crownK ?? 0.7))) { rej.fp++; return false; }
    }
    const y = o.y ?? heightAt(x, z);
    sys.add(v, x, y, z, o.yaw ?? R.random() * Math.PI * 2, s, { tint: (TINT[sp] || TINT.def)(), width: R.range(0.9, 1.1), tilt: o.tilt });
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
  for (const s of slotList) {
    const key = String(s.species ?? s.tag ?? 'huai').toLowerCase();
    const sp = ALIAS[key] || ALIAS[s.species] || (lib[key] ? key : 'huai');
    const set = lib[sp];
    const v = set[hashString(`${s.pos[0].toFixed(1)},${s.pos[2].toFixed(1)}`) % set.length];
    const sc = s.size ? clamp(s.size / v.H, 0.35, 2.2) : R.range(0.9, 1.1);
    plant(sp, s.pos[0], s.pos[2], sc, { y: s.pos[1], force: true, variant: v });
    tag.slot++;
  }
  const tSlots = performance.now();

  // ------------------------------------------------------------ 2. 岸线垂柳
  const shores = engine.registry.terrain?.shores;
  const gradW = (x, z) => {
    const e = 1.5;
    const gx = waterSDF(x + e, z) - waterSDF(x - e, z), gz = waterSDF(x, z + e) - waterSDF(x, z - e);
    const l = Math.hypot(gx, gz) || 1;
    return [gx / l, gz / l]; // 指向陆地
  };
  const shoreTree = (x, z) => {
    if (HF.gardenSD(x, z) > 0) return;
    const [nx, nz] = gradW(x, z);
    const off = R.range(2.2, 5.0);
    const px = x + nx * off, pz = z + nz * off;
    const yaw = Math.atan2(nz, -nx); // 局部 +X（倾斜方向）朝向水面
    const r = R.random();
    const sp = r < 0.78 ? 'willow' : r < 0.88 ? 'peach' : 'huai';
    if (plant(sp, px, pz, sizeOf(sp), { yaw: sp === 'willow' ? yaw + R.range(-0.5, 0.5) : undefined, crownK: 0.55, occK: 0.85 })) tag.shore++;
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
          if (grp > -0.35 && R.chance(0.85)) shoreTree(x, z);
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
  const W = {
    hill: { pine: 42, bai: 22, huai: 9, elm: 7, baipi: 4, peach: 6, ginkgo: 1 },
    rim: { pine: 22, huai: 22, elm: 12, willow: 10, bai: 12, baipi: 5, peach: 7, ginkgo: 3, wutong: 4, bamboo: 3 },
    court: { pine: 26, baipi: 14, bai: 18, huai: 16, ginkgo: 6, wutong: 6, peach: 10, bamboo: 4 },
    wet: { willow: 46, huai: 14, elm: 10, peach: 10, pine: 8, bai: 4, wutong: 3 },
    grove: { huai: 24, elm: 20, pine: 20, willow: 12, bai: 9, peach: 6, ginkgo: 3, wutong: 3, baipi: 3 },
  };
  for (let gx = -650; gx < 2150; gx += cell) {
    for (let gz = -700; gz < 1050; gz += cell) {
      const x = gx + R.random() * cell, z = gz + R.random() * cell;
      if (HF.gardenSD(x, z) > -4) continue;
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
        dens = inXiyang(x, z) ? 0.3 : 0.42; zone = 'court';
      } else if (hill > 0.15) {
        dens = 0.5 + 0.45 * hill + 0.25 * clump; zone = 'hill';
        if (grove < -0.4) dens *= 0.5; // 山上也有疏林草坡
      } else if (pd < 38) {
        dens = 0.85 - 0.008 * pd + 0.25 * clump; zone = 'rim';  // 建筑群被浓密树丛环抱
      } else if (w < 14) {
        dens = 0.3 + 0.5 * smoothstep(-0.1, 0.3, clump + 0.3 * grove); zone = 'wet';
      } else {
        dens = 0.03 + 0.95 * smoothstep(-0.05, 0.3, grove + 0.45 * clump) + 0.05 * fine; zone = 'grove';
      }
      if (!R.chance(clamp(dens, 0, 1))) continue;
      const wz = zone === 'hill' ? W.hill : zone === 'rim' ? (w < 14 ? W.wet : W.rim) : zone === 'court' ? W.court : zone === 'wet' ? W.wet : W.grove;
      let sp = pickW(wz);
      // 竹丛只在院墙/建筑旁
      if (sp === 'bamboo' && !(pd < 25 && pd > -30)) sp = 'huai';
      const s = sizeOf(sp) * (zone === 'hill' ? R.range(0.85, 1.05) : 1);
      if (plant(sp, x, z, s * (zone === 'court' ? R.range(0.75, 1.0) : 1), { crownK: zone === 'court' ? (inXiyang(x, z) ? 1.0 : 0.62) : 0.6 })) tag[zone === 'wet' ? 'grove' : zone]++;
    }
  }
  const tGarden = performance.now();
  // 林下层：灌木、灌丛（林缘、山脚、台地外缘）
  const cellU = 9 / Math.sqrt(D);
  for (let gx = -650; gx < 2150; gx += cellU) {
    for (let gz = -700; gz < 1050; gz += cellU) {
      const x = gx + R.random() * cellU, z = gz + R.random() * cellU;
      if (HF.gardenSD(x, z) > -4 || waterSDF(x, z) < 2.5) continue;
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
    const g = HF.gardenSD(x, z);
    if (g < 110) return false;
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
            const qx = (fx + side) * fsx + (side ? -2.5 : 2.5);
            for (let qz = fz * fsz + R.range(0, stepB); qz < (fz + 1) * fsz; qz += stepB * R.range(0.7, 1.3)) {
              if (R.chance(0.3 + 0.4 * Math.max(0, noiseC.noise2(qx / 60, qz / 60)))) continue; // 缺株、断带
              const x = ca * qx - sa * qz + R.range(-0.8, 0.8), z = sa * qx + ca * qz + R.range(-0.8, 0.8);
              if (Math.floor(x / 900) !== rx || Math.floor(z / 900) !== rz) continue;
              const r = R.random();
              const sp = r < 0.45 ? 'willow' : r < 0.8 ? 'elm' : 'huai';
              if (farPlant(sp, x, z, R.range(0.7, 1.15))) tag.belt++;
            }
          }
        }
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
  const tFar = performance.now();
  console.log(`[vegetation] scatter: slots ${Math.round(tSlots - t0)} ms, shore ${Math.round(tShore - tSlots)} ms, garden ${Math.round(tGarden - tShore)} ms, under ${Math.round(tUnder - tGarden)} ms, far ${Math.round(tFar - tUnder)} ms; ` +
    `placed ${Object.entries(tag).map(([k, v]) => `${k} ${v}`).join(', ')}; rejected ${Object.entries(rej).map(([k, v]) => `${k} ${v}`).join(', ')}; arch ${archPresent ? 'yes' : 'no'}`);
  return st;
}
