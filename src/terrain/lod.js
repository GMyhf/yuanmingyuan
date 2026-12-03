// 地形 LOD 规划：以四叉树覆盖全世界，叶子是 64×64 格的地块。每块的格距由已知镜头（src/world/shots.js）
// 决定：对能看到它的最近镜头，约 K 个屏幕像素一格；平坦处放宽（着色承担细节）。
// 移植自 athenaion src/terrain/lod.js（MIT，见 NOTICE），改写：去掉悬崖/岩柱判断，加入岸线细化与水下放宽。
import { heightAt, waterSDF, detailZones } from '../world/heightfield.js';

export const CELLS = 64;

function camInfo(shot, W = 1672, Hpx = 941) {
  const p = shot.pos, t = shot.target;
  let fx = t[0] - p[0], fy = t[1] - p[1], fz = t[2] - p[2];
  const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
  const vf = ((shot.fov ?? 40) * Math.PI) / 180;
  const tanV = Math.tan(vf / 2), tanH = (tanV * W) / Hpx;
  let rx = -fz, rz = fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  return { p, f: [fx, fy, fz], r: [rx, 0, rz], u: [ux, uy, uz], tanV, tanH, pxAng: (2 * tanV) / Hpx };
}

/** 球 (c, rad) 是否在镜头（略放宽的）视锥内 */
function inFrustum(C, cx, cy, cz, rad, widen = 1.1) {
  const dx = cx - C.p[0], dy = cy - C.p[1], dz = cz - C.p[2];
  const zf = dx * C.f[0] + dy * C.f[1] + dz * C.f[2];
  if (zf < -rad) return false;
  const xr = dx * C.r[0] + dz * C.r[2];
  const yu = dx * C.u[0] + dy * C.u[1] + dz * C.u[2];
  const zz = Math.max(zf, 0);
  const tH = C.tanH * widen, tV = C.tanV * widen;
  if (Math.abs(xr) - zz * tH > rad * Math.sqrt(1 + tH * tH)) return false;
  if (Math.abs(yu) - zz * tV > rad * Math.sqrt(1 + tV * tV)) return false;
  return true;
}

/**
 * @param {object[]} shots 镜头列表（pos/target/fov）
 * @param {object} o { rootSize, center:[x,z], K, minCell, maxCell, coarseFactor, focus:[x,z] }
 * @returns {{x0,z0,size,cell,n}[]} 叶子地块
 */
export function planChunks(shots, o = {}) {
  const rootSize = o.rootSize ?? 131072;
  const cx = o.center?.[0] ?? 0, cz = o.center?.[1] ?? -8000;
  const K = o.K ?? 2.5;
  const minCell = o.minCell ?? 1, maxCell = o.maxCell ?? 2048;
  const factor = o.coarseFactor ?? 1;
  const focus = o.focus ?? [700, 100];
  const cams = shots.map((s) => camInfo(s));
  // 需要加密的小区域（金鱼池、叠山陡坎）：与之相交的地块至少细到 0.5 m（只在有镜头看得见时）
  const zones = typeof detailZones === 'function' ? detailZones() : [];
  const inZone = (x0, z0, size) => zones.some((b) => x0 < b[2] && x0 + size > b[0] && z0 < b[3] && z0 + size > b[1]);
  const leaves = [];
  const HS = new Float32Array(81);

  const reqCell = (x0, z0, size) => {
    // 9×9 粗采样：高度范围 + 平坦度
    let hmin = Infinity, hmax = -Infinity, shore = false, allWater = true;
    for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) {
      const x = x0 + (size * i) / 8, z = z0 + (size * j) / 8;
      const h = heightAt(x, z);
      HS[j * 9 + i] = h;
      if (h < hmin) hmin = h; if (h > hmax) hmax = h;
      if (size <= 1024) {
        const s = waterSDF(x, z);
        if (Math.abs(s) < size / 8 + 4) shore = true;
        if (s > -6) allWater = false;
      } else allWater = false;
    }
    hmax = Math.max(hmax, hmin + 1);
    const mx = x0 + size / 2, mz = z0 + size / 2, my = (hmin + hmax) / 2;
    const rad = Math.hypot(size / 2, size / 2, (hmax - hmin) / 2 + 30);
    let best = maxCell;
    for (const C of cams) {
      if (!inFrustum(C, mx, my, mz, rad)) continue;
      const dx = Math.max(x0 - C.p[0], 0, C.p[0] - (x0 + size));
      const dz = Math.max(z0 - C.p[2], 0, C.p[2] - (z0 + size));
      const dy = Math.max(hmin - C.p[1], 0, C.p[1] - hmax);
      const d = Math.hypot(dx, dy, dz);
      // 远处的山：约 4 px 一格仍能保住轮廓
      const kk = d > 3000 ? Math.min(K * 2.2, 3 + (d - 3000) * 0.0002) : K;
      best = Math.min(best, d * C.pxAng * kk);
    }
    // 交互浏览的兜底：园区附近不至于太粗
    const dc = Math.max(Math.abs(mx - focus[0]) - size / 2, Math.abs(mz - focus[1]) - size / 2, 0);
    best = Math.min(best, Math.max(6, dc * 0.012));
    // 水底：透过水面只隐约可见
    if (allWater) best *= 3;
    // 平坦度：用曲率估计弦误差，平地可放宽到 4 倍（岸线处不放宽：驳岸与湿岸带要精细）
    let flat = 1;
    if (size <= 2048 && !shore) {
      const step = size / 8;
      let curv = 0;
      for (let j = 1; j < 8; j++) for (let i = 1; i < 8; i++) {
        const h = HS[j * 9 + i];
        curv = Math.max(curv, Math.abs(HS[j * 9 + i - 1] + HS[j * 9 + i + 1] + HS[(j - 1) * 9 + i] + HS[(j + 1) * 9 + i] - 4 * h));
      }
      const cmax = step * Math.sqrt(0.25 / Math.max(curv, 1e-4));
      flat = Math.min(4, Math.max(1, cmax / Math.max(minCell, best)));
    }
    // 岸线近镜头处再细一级（驳岸陡面、湿岸带）
    const lim = shore && best < 0.6 ? minCell * 0.5 : minCell;
    if (size <= 256 && best < 6 && inZone(x0, z0, size)) return Math.max(minCell * 0.5, Math.min(best, 0.5)) * factor;
    return Math.max(lim, best * flat) * factor;
  };

  const visit = (x0, z0, size, req) => {
    const cell = size / CELLS;
    if (req === undefined) req = reqCell(x0, z0, size);
    if (cell <= req || cell <= minCell * 0.5 * factor) { leaves.push({ x0, z0, size, cell, n: CELLS }); return; }
    const h = size / 2;
    const kids = [[x0, z0], [x0 + h, z0], [x0, z0 + h], [x0 + h, z0 + h]].map(([x, z]) => [x, z, reqCell(x, z, h)]);
    const kr = Math.min(...kids.map((k) => k[2]));
    if (cell <= kr) { leaves.push({ x0, z0, size, cell, n: CELLS }); return; }
    for (const [x, z, r] of kids) visit(x, z, h, r);
  };
  visit(cx - rootSize / 2, cz - rootSize / 2, rootSize);
  return leaves;
}

/**
 * 每个叶子四条边（北、南、西、东）外侧邻块相对本块的粗细倍数（≥1）。
 * 邻块更粗时，本块边上的顶点要贴合到粗块的边上（缝合 T 形接缝，地形完全不漏缝）。
 */
export function neighborFactors(leaves, rootSize = 131072, center = [0, -8000]) {
  const rx0 = center[0] - rootSize / 2, rz0 = center[1] - rootSize / 2;
  const map = new Map();
  const sizes = new Set();
  for (const l of leaves) { map.set(`${l.x0},${l.z0},${l.size}`, l); sizes.add(l.size); }
  const sz = [...sizes].sort((a, b) => a - b);
  const find = (px, pz) => {
    for (const s of sz) {
      const x0 = rx0 + Math.floor((px - rx0) / s) * s, z0 = rz0 + Math.floor((pz - rz0) / s) * s;
      const l = map.get(`${x0},${z0},${s}`);
      if (l) return l;
    }
    return null;
  };
  return leaves.map((l) => {
    const e = 1e-3, cx = l.x0 + l.size / 2, cz = l.z0 + l.size / 2;
    const pts = [[cx, l.z0 - e], [cx, l.z0 + l.size + e], [l.x0 - e, cz], [l.x0 + l.size + e, cz]];
    return pts.map(([x, z]) => { const nb = find(x, z); return nb && nb.size > l.size ? Math.round(nb.size / l.size) : 1; });
  });
}
