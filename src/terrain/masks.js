// 地面掩膜与岸线数据（纯 JS）：
//  - shores：waterSDF = 0 的岸线折线（每点带驳岸权重），供 rockery（驳岸石）、water（岸边泡沫）、vegetation（芦苇柳树）使用；
//  - revetments：需要青石驳岸的区段（三维点，y = 岸顶地坪高）；
//  - trails：湖滨土路（自然缓坡岸后退约 7 m 的等值线，避开台地、土山与驳岸）；
//  - 掩膜纹理数据（园区范围，约 1.5 m/像素）：R = 水体 SDF，G = 驳岸，B = 到土路的距离，A = 台地。
import { waterGrid, waterSDF, revetAt, padSD, hillsAt, groundAt, gardenSD, revetTop } from '../world/heightfield.js';
import { Simplex, smoothstep } from '../core/noise.js';
import { marchingSquares, simplify, polyLength } from './contours.js';

const nTrail = new Simplex(3301);
/** 土路离岸距离（米） */
export function trailOffset(x, z) { return 7.5 + 2.5 * nTrail.fbm2(x / 70, z / 70, 2); }
/** 此处能否走土路：自然岸、离台地有距离、不在土山上、在园内 */
export function trailOK(x, z) {
  return revetAt(x, z) < 0.35 && padSD(x, z, 30) > 10 && hillsAt(x, z) < 2.0 && gardenSD(x, z) < -15;
}

/** 岸线与驳岸 */
export function buildShores() {
  const G = waterGrid();
  const f = (i, j) => G.data[j * G.nx + i];
  const raw = marchingSquares(f, G.nx, G.nz, G.x0, G.z0, G.cell);
  const shores = [], revetments = [];
  for (const l of raw) {
    if (polyLength(l.pts) < 12) continue;
    const pts = simplify(l.pts, 0.35);
    const revet = pts.map(([x, z]) => +revetAt(x, z).toFixed(3));
    shores.push({ pts: pts.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]), closed: l.closed, revet });
    // 驳岸区段：revet > 0.5 的连续段
    let run = [];
    const flush = () => {
      if (run.length >= 2 && polyLength(run.map((p) => [p[0], p[2]])) > 3) revetments.push({ pts: run });
      run = [];
    };
    for (let i = 0; i < pts.length; i++) {
      if (revet[i] > 0.5) {
        const [x, z] = pts[i];
        run.push([+x.toFixed(2), +revetTop(groundAt(x, z)).toFixed(3), +z.toFixed(2)]); // r3：岸顶限高
      } else flush();
    }
    flush();
  }
  return { shores, revetments };
}

/** 湖滨土路折线 */
export function buildTrails() {
  const G = waterGrid();
  const off = new Float32Array(G.nx * G.nz);
  for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) {
    const s = G.data[j * G.nx + i];
    off[j * G.nx + i] = s > 40 || s < -5 ? s : s - trailOffset(G.x0 + i * G.cell, G.z0 + j * G.cell);
  }
  const raw = marchingSquares((i, j) => off[j * G.nx + i], G.nx, G.nz, G.x0, G.z0, G.cell);
  const trails = [];
  for (const l of raw) {
    let run = [];
    const flush = () => {
      if (run.length > 4 && polyLength(run) > 40) trails.push(simplify(run, 0.5).map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]));
      run = [];
    };
    for (const p of l.pts) { if (trailOK(p[0], p[1])) run.push(p); else flush(); }
    flush();
  }
  return trails;
}

export const MASK_BOX = (() => { const G = { x0: -800, z0: -820, x1: 2240, z1: 1120 }; return [G.x0, G.z0, G.x1, G.z1]; })();

/** 掩膜纹理数据 RGBA8，宽 w（高按比例） */
export function buildMaskData(w = 2048) {
  const [x0, z0, x1, z1] = MASK_BOX;
  const h = Math.round((w * (z1 - z0)) / (x1 - x0));
  const cx = (x1 - x0) / w, cz = (z1 - z0) / h;
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const z = z0 + (j + 0.5) * cz;
    for (let i = 0; i < w; i++) {
      const x = x0 + (i + 0.5) * cx;
      const s = waterSDF(x, z);
      const o = (j * w + i) * 4;
      data[o] = Math.round(255 * Math.min(1, Math.max(0, (s + 16) / 64)));
      let rv = 0, tr = 255;
      if (s < 25) {
        rv = revetAt(x, z);
        if (s > 0 && s < 18) {
          const d = Math.abs(s - trailOffset(x, z));
          if (d < 8 && trailOK(x, z)) tr = Math.round((d / 8) * 255);
        }
      }
      data[o + 1] = Math.round(rv * 255);
      data[o + 2] = tr;
      const pd = padSD(x, z, 40);
      data[o + 3] = Math.round(255 * (1 - smoothstep(-4, 12, pd)));
    }
  }
  return { data, width: w, height: h, box: MASK_BOX };
}
