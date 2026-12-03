// 把九州景区的建筑规格（sites.js 里的简写）转换为 arch-cn 的参数并生成 Group。
// 规格字段（与 arch.js 临时版一致）：n 开间、mb 明间宽、dec 递减、d 进深、colH、platH、porch、backPorch、
// front/back 门窗、sideWalls、roof、juan、tile、glazed、dougong、balustrade、steps、colColor、panelColor、beasts。
// 归属：jiuzhou。
import * as ARCH from '../../arch-cn/index.js';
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
  return ARCH.buildHall({
    name: s.name || 'hall',
    bays: half,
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
    columnColor: same(s.colColor, C.green) ? 'green' : 'red',
    plaque: s.plaque !== false,
    beasts: s.beasts ?? (s.dougong ? 3 : 0),
    rng, detail, lod,
  });
}

/** 楼阁上层（落在 tower 下层的平座上；无台基） */
export function upperCN(s, { rng, detail, lod }) {
  return hallCN({ ...s, platH: 0.01, steps: 'none', balustrade: false }, { rng, detail, lod });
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
