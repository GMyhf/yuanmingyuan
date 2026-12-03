// arch-cn 适配层：把福海的建筑 spec（hall.js 的参数风格）映射到 arch-cn 的 buildHall / buildPavilion / buildCorridor。
// arch-cn 尚无"楼"（两层）参数：两层楼阁 = 下层盝顶（腰檐 + 平座面）+ 上层整座殿堂（外加红木平座栏杆）叠放。
import * as ARCH from '../../arch-cn/index.js';
import { bayLines } from './hall.js';
import { TILE } from './mats.js';

const TILE_NAME = { [TILE.yellow]: 'yellow', [TILE.green]: 'green', [TILE.blue]: 'blue', [TILE.gray]: 'grey', [TILE.purple]: 'purple' };
const ROOF = { xieshan: 'xieshan', juanpeng: 'juanpeng_xieshan', wudian: 'wudian', yingshan: 'juanpeng_yingshan', luding: 'luding' };
const DOORS = { lattice: 'doors', window: 'mixed', wall: 'wall', open: 'open' };

export function tilesOf(s) {
  const f = TILE_NAME[s.tile ?? TILE.gray] || 'grey';
  const e = TILE_NAME[s.trim ?? s.tile ?? TILE.gray] || f;
  return f === e ? f : { field: f, edge: e };
}

/** 开间半列表（明间、次间…） */
function halfBays(w, n) {
  const xs = bayLines(w, n);
  const ws = [];
  for (let i = 0; i < n; i++) ws.push(xs[i + 1] - xs[i]);
  return ws.slice((n - 1) / 2);
}

/**
 * 生成建筑 Group（局部坐标，未放置）。返回 { group, height }
 * @param spec  hall.js 风格的参数
 * @param ctx   { rng, detail, lod, marble }
 */
export function archBuilding(spec, ctx) {
  const tiles = tilesOf(spec);
  const det = ctx.detail, lod = ctx.lod;
  const plinth = spec.plinth ?? 0.6;
  const steps = spec.steps === false ? 'none' : 'front';
  const material = ctx.marble ? 'marble' : 'bluestone';
  if (spec.roof === 'cuanjian') {
    const n = spec.sides ?? 4;
    const g = ARCH.buildPavilion({
      shape: n === 6 ? 'hex' : n === 8 ? 'oct' : 'square', size: n === 4 ? spec.w : spec.w * 1.25,
      columnHeight: spec.colH, tiers: spec.double ? 2 : 1, tiles, painting: spec.dougong ? 'xuanzi' : 'suzhi',
      platform: { height: Math.max(0.05, plinth), material, steps: spec.steps === false ? 0 : 1, balustrade: false },
      seats: spec.rail !== false, finial: 'gold', rng: ctx.rng, detail: det, lod,
    });
    return { group: g };
  }
  const n = spec.bays % 2 ? spec.bays : spec.bays + 1;
  const base = {
    bays: halfBays(spec.w, n), depth: spec.d, columnHeight: spec.colH,
    tiles, dougong: spec.dougong ? (n >= 7 ? 'wucai' : 'sandou') : 'none',
    painting: spec.painting ?? (spec.dougong ? (n >= 7 && spec.tile === TILE.yellow ? 'hexi' : 'xuanzi') : 'suzhi'),
    beasts: spec.beasts, rng: ctx.rng, detail: det, lod,
    lattice: spec.lattice, columnColor: spec.columnColor,
  };
  const doors = { front: DOORS[spec.front ?? 'lattice'] ?? 'mixed', back: DOORS[spec.back ?? 'wall'] ?? 'wall', sides: DOORS[spec.side ?? 'wall'] ?? 'wall' };
  if (doors.back === 'mixed') doors.back = 'windows';
  if (doors.sides === 'mixed') doors.sides = 'windows';
  if ((spec.stories ?? 1) === 2) {
    // 下层：盝顶（腰檐），顶面作平座
    const lower = ARCH.buildHall({ ...base, roof: 'luding', porch: spec.porch ? undefined : 0, platform: { height: plinth, material, steps }, doors, plaque: false, beasts: Math.max(0, (spec.beasts ?? 3) - 2) });
    const yTop = lower.userData.ridgeY ?? lower.userData.eaveY + 1.5;
    const sb = (spec.setback ?? 0.8) + 1.2;
    const w2 = Math.max(3, spec.w - 2 * sb), d2 = Math.max(3, spec.d - 2 * sb - 0.6);
    const upper = ARCH.buildHall({
      ...base, bays: halfBays(w2, n), depth: d2, columnHeight: (spec.colH2 ?? (spec.colH ?? 3.4) * 0.85), roof: ROOF[spec.roof] || 'xieshan',
      porch: 0, platform: { height: 0.0 }, platformExtra: 0.2,
      doors: { front: DOORS[spec.front2 ?? 'lattice'] === 'mixed' ? 'windows' : DOORS[spec.front2 ?? 'lattice'], back: 'windows', sides: 'windows' },
      plaque: spec.plaque !== false,
    });
    upper.position.y = yTop - 0.02;
    const g = new ARCH_Group();
    g.add(lower); g.add(upper);
    g.userData = { ...lower.userData, height: yTop + (upper.userData.height ?? 6), slots: mergeSlots(lower.userData.slots, upper.userData.slots, yTop), upperY: yTop, upperSize: [w2, d2] };
    return { group: g, upperY: yTop, upperSize: [w2, d2] };
  }
  const g = ARCH.buildHall({ ...base, roof: ROOF[spec.roof] || 'xieshan', porch: spec.porch ? undefined : 0, tiers: spec.double ? 2 : 1, platform: { height: plinth, material, steps }, doors, plaque: spec.plaque !== false });
  return { group: g };
}

/** 游廊（世界坐标折线，y 为地坪） */
export function archCorridor(ptsWorld3, spec, ctx) {
  return ARCH.buildCorridor(ptsWorld3, {
    width: spec.d ?? 2.6, height: spec.colH ?? 2.7, bay: 3.0, tiles: tilesOf(spec), painting: 'suzhi',
    columnColor: spec.columnColor ?? 'red', seats: 'both', floorH: spec.plinth ?? 0.35, rng: ctx.rng, detail: ctx.detail, lod: ctx.lod,
  });
}

function mergeSlots(a = {}, b = {}, dy) {
  const out = { ...a };
  out.plaque = (b.plaque || []).map((s) => ({ ...s, pos: [s.pos[0], s.pos[1] + dy, s.pos[2]] }));
  return out;
}

import { Group as ARCH_Group } from 'three';
export { ARCH };
