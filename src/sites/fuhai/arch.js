// arch-cn 适配层：把福海的建筑 spec（hall.js 的参数风格）映射到 arch-cn 的 buildHall / buildPavilion / buildCorridor。
// 两层楼阁用 arch-cn 的 storeys:2（第 2 轮起，替换第 1 轮的"盝顶 + 殿堂"叠放拼法）。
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
    // 两层楼阁：arch-cn 的 storeys:2（下层 + 腰檐 + 平坐挑台栏杆 + 上层）
    const f2 = DOORS[spec.front2 ?? 'lattice'] ?? 'doors';
    const g = ARCH.buildHall({
      ...base, roof: ROOF[spec.roof] || 'xieshan', storeys: 2,
      upperHeight: spec.colH2 ?? (spec.colH ?? 3.4) * 0.86,
      porch: spec.porch ? Math.min(2.0, Math.max(1.2, spec.d * 0.14)) : 0,
      platform: { height: plinth, material, steps, balustrade: !!spec.balustrade },
      doors, doors2: { front: f2 === 'mixed' ? 'windows' : f2, back: 'windows', sides: spec.side === 'wall' ? 'windows' : 'windows' },
      plaque: spec.plaque !== false,
    });
    return { group: g };
  }
  const g = ARCH.buildHall({ ...base, roof: ROOF[spec.roof] || 'xieshan', porch: spec.porch ? undefined : 0, tiers: spec.double ? 2 : 1, platform: { height: plinth, material, steps }, doors, plaque: spec.plaque !== false });
  return { group: g };
}

/** 游廊（世界坐标折线，y 为地坪） */
export function archCorridor(ptsWorld3, spec, ctx) {
  return ARCH.buildCorridor(ptsWorld3, {
    width: spec.d ?? 2.6, height: spec.colH ?? 2.7, bay: 3.0, tiles: tilesOf(spec), painting: 'suzhi',
    columnColor: spec.columnColor ?? 'red', seats: 'both', floorH: spec.plinth ?? 0.35, rng: ctx.rng, detail: ctx.detail, lod: ctx.lod,
    // 爬山廊：坡陡的段用 arch-cn 跌落廊（每间水平、逐间跌落，柱脚落到低侧），否则沿坡斜置
    ...(spec.stepped ? { climb: 'step', foundation: 0.6 } : {}),
  });
}

export { ARCH };
