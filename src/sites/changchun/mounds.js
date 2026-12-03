// 含经堂"假山环抱"（第 4 轮，arch 代理兼管长春园）：地形在长春园一带是平地（地坪 1.2 m），史料里含经堂四周、
// 澹怀堂两侧有环抱院落的土阜与叠石。这里不改 heightfield（landscape 归属），而是在空地上生成独立的土阜网格
// （用地形材质，与地面无缝），再在土阜上推送叠石挂点（rock：黄石堆 / 太湖峰石）与松柏挂点（specimen_tree，y 为坡面高）。
// 土阜登记占地 'changchun-mound'，随机植被不会种进土阜里（否则树干埋在土里）；树团挂点若落在土阜上则抬到坡面高。
import * as THREE from 'three';
import { heightAt, waterSDF } from '../../world/heightfield.js';
import { viewDistance } from './site.js';

/** 土阜高度场：椭圆、顶部略偏、边缘平滑入地，叠加低频起伏 */
function moundH(m, x, z) {
  const dx = x - m.x, dz = z - m.z;
  const c = Math.cos(m.rot), s = Math.sin(m.rot);
  const u = (dx * c + dz * s) / m.rx, v = (-dx * s + dz * c) / m.rz;
  const r = Math.hypot(u - m.ox * (1 - Math.min(1, Math.hypot(u, v))), v);
  if (r >= 1) return 0;
  const t = 1 - r;
  const lump = 1 + 0.18 * Math.sin(u * 5.1 + m.ph) * Math.sin(v * 4.3 - m.ph * 0.7);
  return m.H * t * t * (3 - 2 * t) * lump;
}

export function buildMounds(engine, o = {}) {
  const t0 = performance.now();
  const rng = engine.rng('changchun-mounds');
  const F = engine.footprints;
  const mat = engine.registry.terrain?.material;
  if (!F || !mat) { console.log('[changchun] 土阜：无地形材质或占地表，跳过'); return 0; }
  // 候选区：含经堂大岛（CHANGCHUN.islands[0]）与澹怀堂东西两侧
  const zones = [
    { x0: 1490, x1: 1890, z0: -226, z1: 66, max: 9 },
    { x0: 1540, x1: 1620, z0: 200, z1: 290, max: 2 },
    { x0: 1760, x1: 1850, z0: 200, z1: 290, max: 2 },
  ];
  const isBlocked = (x, z, r) => F.query(x, z, r).some((it) => !/grove|tree/.test(it.tag || ''));
  const mounds = [];
  for (const Z of zones) {
    const cands = [];
    for (let x = Z.x0; x <= Z.x1; x += 9) for (let z = Z.z0; z <= Z.z1; z += 9) cands.push([x + rng.range(-3, 3), z + rng.range(-3, 3)]);
    // 打乱（确定性）
    for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(rng.random() * (i + 1)); [cands[i], cands[j]] = [cands[j], cands[i]]; }
    let placed = 0;
    for (const [x, z] of cands) {
      if (placed >= Z.max) break;
      // 能放下的最大半径（12–30 m）
      let R = 0;
      for (const r of [30, 24, 19, 15, 12]) { if (waterSDF(x, z) > r * 0.7 + 3 && !isBlocked(x, z, r * 0.85)) { R = r; break; } }
      if (!R) continue;
      if (mounds.some((m) => Math.hypot(m.x - x, m.z - z) < (m.rx + R) * 0.75)) continue;
      const H = Math.min(9, Math.max(4.5, R * rng.range(0.28, 0.36)));
      mounds.push({ x, z, rx: R * rng.range(1.0, 1.25), rz: R * rng.range(0.75, 0.95), rot: rng.range(0, Math.PI), H, ox: rng.range(-0.25, 0.25), ph: rng.range(0, 6.28), y0: heightAt(x, z) });
      placed++;
    }
  }
  // 网格：极坐标网格，外圈压到地下 0.25 m 与地面融合
  const pos = [], nor = [], idx = [];
  let tris = 0;
  for (const m of mounds) {
    const vd = viewDistance(m.x, m.z, m.rx);
    const NA = vd < 400 ? 40 : 24, NR = vd < 400 ? 12 : 7;
    const R = Math.max(m.rx, m.rz) * 1.05;
    const surf = (x, z) => heightAt(x, z) + moundH(m, x, z);
    const b = pos.length / 3;
    pos.push(m.x, surf(m.x, m.z), m.z); nor.push(0, 1, 0);
    for (let i = 1; i <= NR; i++) {
      const rr = R * Math.pow(i / NR, 0.85);
      for (let k = 0; k < NA; k++) {
        const a = (k / NA) * Math.PI * 2;
        const x = m.x + Math.cos(a) * rr, z = m.z + Math.sin(a) * rr;
        const y = surf(x, z) - (i === NR ? 0.25 : 0);
        const e = 0.8;
        const nx = surf(x - e, z) - surf(x + e, z), nz = surf(x, z - e) - surf(x, z + e);
        const l = Math.hypot(nx, 2 * e, nz);
        pos.push(x, y, z); nor.push(nx / l, (2 * e) / l, nz / l);
      }
    }
    for (let k = 0; k < NA; k++) { idx.push(b, b + 1 + ((k + 1) % NA), b + 1 + k); tris++; }
    for (let i = 1; i < NR; i++) for (let k = 0; k < NA; k++) {
      const a0 = b + 1 + (i - 1) * NA + k, a1 = b + 1 + (i - 1) * NA + ((k + 1) % NA), c0 = a0 + NA, c1 = a1 + NA;
      idx.push(a0, a1, c1, a0, c1, c0); tris += 2;
    }
    // 占地：随机林木不进土阜
    F.addCircle(m.x, m.z, Math.max(m.rx, m.rz) * 0.8, 'changchun-mound');
    // 叠石：土阜朝院落一侧的坡脚 / 山腰（黄石堆与太湖峰石）
    const nRock = 1 + Math.floor(rng.random() * 2);
    for (let k = 0; k < nRock; k++) {
      const a = rng.range(0, Math.PI * 2), f = rng.range(0.35, 0.6);
      const x = m.x + Math.cos(a) * m.rx * f, z = m.z + Math.sin(a) * m.rz * f;
      const yellow = rng.random() < 0.6;
      (engine.slots.rock ||= []).push({ pos: [x, surf(x, z), z], size: yellow ? rng.range(2.2, 3.4) : rng.range(2.6, 4.2), kind: yellow ? 'yellow' : 'group', tag: 'rock', site: '含经堂' });
    }
    // 松柏：坡上 5–9 株（y = 坡面高）
    const nT = 5 + Math.floor(rng.random() * 5);
    for (let k = 0; k < nT; k++) {
      const a = rng.range(0, Math.PI * 2), f = Math.sqrt(rng.random()) * 0.75;
      const x = m.x + Math.cos(a) * m.rx * f, z = m.z + Math.sin(a) * m.rz * f;
      const sp = rng.random() < 0.55 ? 'pine' : rng.random() < 0.5 ? 'bai' : 'huai';
      (engine.slots.specimen_tree ||= []).push({ pos: [x, surf(x, z) - 0.1, z], facing: 0, size: rng.range(8, 13), tag: sp, species: sp });
    }
  }
  // 已推送的树团挂点若落在土阜上：抬到坡面高
  for (const s of engine.slots.specimen_tree || []) {
    for (const m of mounds) { const h = moundH(m, s.pos[0], s.pos[2]); if (h > 0.05) { s.pos[1] = Math.max(s.pos[1], heightAt(s.pos[0], s.pos[2]) + h - 0.1); } }
  }
  if (!mounds.length) return 0;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'changchun-mounds';
  mesh.userData.shadowCascades = 3;
  engine.add(mesh, { castShadow: true, receiveShadow: true });
  engine.registry.changchunMounds = mounds.map((m) => ({ center: [m.x, m.z], radius: [m.rx, m.rz], height: m.H }));
  console.log(`[changchun] 土阜: ${mounds.length} 座（高 ${mounds.map((m) => m.H.toFixed(1)).join('/')} m）, ${(tris / 1e3).toFixed(1)} k tris, ${Math.round(performance.now() - t0)} ms`);
  return tris;
}
