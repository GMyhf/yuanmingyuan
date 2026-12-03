// 福海沿岸景点（镜头 4/5/11 的中远景）：体量适中、样式各异，多为灰瓦卷棚 + 白粉墙的园居。
// 每处景点以岸线为原点：局部 +z 朝湖，临水做石台/码头，建筑向岸内展开；高度按地形逐座取。
import { Site } from './ctx.js';
import { terrace, balustrade, stairs, flatBridge, revetment, fillPoly, offsetPoly } from './masonry.js';
import { whiteWall } from './pengdao.js';
import { TILE, WALL } from './mats.js';
import { waterSDF, heightAt } from '../../world/heightfield.js';
import * as L from '../../world/layout.js';
import { SHOTS } from '../../world/shots.js';

/** 景点到福海两镜头（4、5）机位的最近距离 → 近者用近景细节 */
function nearShots(p) {
  let d = 1e9;
  for (const s of SHOTS) if (s.id === 4 || s.id === 5) d = Math.min(d, Math.hypot(s.pos[0] - p[0], s.pos[2] - p[1]));
  return d;
}

const GRAY = { tile: TILE.gray };
const GG = { tile: TILE.gray, trim: TILE.green };
const GRN = { tile: TILE.green, trim: TILE.yellow };

/** 沿 heading（朝湖）方向找岸线点：从 anchor 向岸内退 40 m，再朝湖走到第一个水点 */
function findShore(anchor, heading) {
  const a = (heading * Math.PI) / 180, dx = Math.sin(a), dz = -Math.cos(a);
  let x = anchor[0] - dx * 40, z = anchor[1] - dz * 40;
  for (let i = 0; i < 200; i++) {
    if (waterSDF(x, z) < 0) return [x - dx * 0.5, z - dz * 0.5];
    x += dx * 0.5; z += dz * 0.5;
  }
  return anchor;
}

/** 景点表：anchor 为大致岸线点，heading 为朝湖方向 */
export const SPOTS = [
  {
    name: '平湖秋月', anchor: [655, -290], heading: 180,
    items: [
      { t: 'deck', x0: -12, x1: 12, z0: -2, z1: 7 },
      { t: 'hall', x: 0, z: -6, h: 180, s: { w: 15, d: 8, bays: 5, roof: 'juanpeng', ...GG, front: 'lattice', back: 'window', side: 'wall', wall: WALL.white, colH: 3.3 } },
      { t: 'hall', x: 0, z: 3.8, h: 180, s: { w: 5, d: 5, bays: 1, roof: 'cuanjian', sides: 4, ...GRAY, front: 'open', back: 'open', side: 'open', rail: true, colH: 3, plinth: 0.3, steps: false, plaque: false }, on: 'deck' },
      { t: 'hall', x: -22, z: -14, h: 180, s: { w: 10, d: 7, bays: 3, roof: 'juanpeng', ...GRAY, front: 'window', back: 'wall', side: 'wall', wall: WALL.white, colH: 3.0 } },
      { t: 'gallery', a: [-8.5, -6], b: [-17, -12] },
      { t: 'hall', x: 20, z: -2, h: 180, s: { w: 4.4, d: 4.4, bays: 1, roof: 'cuanjian', sides: 6, ...GRAY, front: 'open', back: 'open', side: 'open', rail: true, colH: 2.9, plinth: 0.5, plaque: false } },
      { t: 'tree', x: -14, z: -1, k: 'willow', size: 10 }, { t: 'tree', x: 13, z: -9, k: 'willow', size: 11 }, { t: 'tree', x: -4, z: -16, k: 'pine', size: 10 },
      { t: 'rock', x: 8, z: 1, size: 1.8 },
    ],
  },
  {
    name: '接秀山房', anchor: [1062, -175], heading: 270,
    items: [
      { t: 'deck', x0: -9, x1: 9, z0: -2, z1: 5 },
      { t: 'hall', x: 0, z: 0, h: 180, s: { w: 12, d: 6, bays: 5, roof: 'juanpeng', ...GG, front: 'open', back: 'lattice', side: 'open', rail: true, colH: 3.1, plinth: 0.4, plaque: false }, on: 'deck' },
      { t: 'hall', x: 0, z: -18, h: 180, s: { w: 17, d: 9, bays: 5, roof: 'xieshan', ...GG, front: 'lattice', back: 'wall', side: 'wall', wall: WALL.white, colH: 3.5 } },
      { t: 'hall', x: -13, z: -9, h: 90, s: { w: 9, d: 6, bays: 3, roof: 'juanpeng', ...GRAY, front: 'window', back: 'wall', side: 'wall', wall: WALL.white, colH: 3.0, plaque: false } },
      { t: 'hall', x: 13, z: -9, h: 270, s: { w: 9, d: 6, bays: 3, roof: 'juanpeng', ...GRAY, front: 'window', back: 'wall', side: 'wall', wall: WALL.white, colH: 3.0, plaque: false } },
      { t: 'wall', pts: [[-17, -4], [-17, -25], [17, -25], [17, -4]] },
      { t: 'tree', x: -6, z: -9, k: 'locust', size: 9 }, { t: 'tree', x: 7, z: -10, k: 'peach', size: 5 },
      { t: 'tree', x: -14, z: 3, k: 'willow', size: 10 }, { t: 'tree', x: 13, z: 2, k: 'willow', size: 11 },
      { t: 'rock', x: 5, z: -7, size: 2.4, kind: 'peak' },
    ],
  },
  {
    name: '涵虚朗鉴', anchor: [1060, 50], heading: 270,
    items: [
      { t: 'deck', x0: -16, x1: 16, z0: -2, z1: 6 },
      { t: 'hall', x: 0, z: -7, h: 180, s: { w: 22, d: 8, bays: 7, roof: 'juanpeng', ...GG, porch: true, front: 'lattice', back: 'window', side: 'wall', wall: WALL.white, colH: 3.4 } },
      { t: 'hall', x: -11, z: 3, h: 180, s: { w: 4.2, d: 4.2, bays: 1, roof: 'cuanjian', sides: 4, ...GRN, front: 'open', back: 'open', side: 'open', rail: true, colH: 2.9, plinth: 0.3, steps: false, plaque: false }, on: 'deck' },
      { t: 'hall', x: 11, z: 3, h: 180, s: { w: 4.2, d: 4.2, bays: 1, roof: 'cuanjian', sides: 4, ...GRN, front: 'open', back: 'open', side: 'open', rail: true, colH: 2.9, plinth: 0.3, steps: false, plaque: false }, on: 'deck' },
      { t: 'hall', x: 0, z: -22, h: 180, s: { w: 14, d: 9, bays: 5, stories: 2, roof: 'xieshan', ...GG, front: 'lattice', back: 'window', side: 'wall', wall: WALL.white, colH: 3.2, setback: 0.5 } },
      { t: 'jetty', x: 0, z0: 6, z1: 16, w: 3 },
      { t: 'tree', x: -20, z: -2, k: 'willow', size: 11 }, { t: 'tree', x: 20, z: -3, k: 'willow', size: 10 }, { t: 'tree', x: -13, z: -18, k: 'pine', size: 10 },
      { t: 'boat', x: 4, z: 15, facing: 0, size: 7 },
    ],
  },
  {
    name: '湖山在望', anchor: [968, 170], heading: 0,
    items: [
      { t: 'deck', x0: -10, x1: 10, z0: -2, z1: 4 },
      { t: 'hall', x: 0, z: -7, h: 180, s: { w: 17, d: 9, bays: 5, roof: 'xieshan', ...GG, porch: true, front: 'lattice', back: 'wall', side: 'wall', wall: WALL.white, colH: 3.5 } },
      { t: 'gallery', a: [9.5, -7], b: [24, -7] },
      { t: 'hall', x: 28, z: -7, h: 180, s: { w: 4.6, d: 4.6, bays: 1, roof: 'cuanjian', sides: 8, ...GRAY, front: 'open', back: 'open', side: 'open', rail: true, colH: 3.0, plinth: 0.5, plaque: false } },
      { t: 'tree', x: -14, z: -1, k: 'willow', size: 10 }, { t: 'tree', x: 14, z: 0, k: 'willow', size: 9 }, { t: 'tree', x: -6, z: -18, k: 'locust', size: 10 },
    ],
  },
  {
    name: '雷峰夕照', anchor: [690, 170], heading: 0,
    items: [
      { t: 'deck', x0: -8, x1: 8, z0: -2, z1: 5 },
      { t: 'hall', x: 0, z: 1.5, h: 180, s: { w: 9, d: 6, bays: 3, roof: 'juanpeng', ...GG, front: 'open', back: 'open', side: 'open', rail: true, colH: 3.0, plinth: 0.35, steps: false, plaque: false }, on: 'deck' },
      { t: 'hall', x: 0, z: -14, h: 180, s: { w: 16, d: 9, bays: 5, roof: 'juanpeng', ...GRAY, front: 'lattice', back: 'wall', side: 'wall', wall: WALL.white, colH: 3.3 } },
      { t: 'hall', x: -19, z: -10, h: 180, s: { w: 8, d: 8, bays: 3, stories: 2, roof: 'cuanjian', sides: 4, ...GG, front: 'lattice', back: 'window', side: 'window', colH: 3.0, setback: 0.4, plaque: false } },
      { t: 'wall', pts: [[-9, -4], [-9, -21], [9, -21], [9, -4]] },
      { t: 'tree', x: 12, z: -2, k: 'willow', size: 11 }, { t: 'tree', x: -12, z: 1, k: 'willow', size: 10 }, { t: 'tree', x: 13, z: -16, k: 'pine', size: 9 },
      { t: 'rock', x: -6, z: 3.5, size: 1.6 },
    ],
  },
  {
    name: '望瀛洲', anchor: [584, -165], heading: 90,
    items: [
      { t: 'jetty', x: 0, z0: -1, z1: 14, w: 3.2 },
      { t: 'hall', x: 0, z: 17, h: 180, s: { w: 5, d: 5, bays: 1, roof: 'cuanjian', sides: 4, double: true, ...GRN, front: 'open', back: 'open', side: 'open', rail: true, colH: 3.0, plinth: 0.4, steps: false, plaque: false }, pier: true },
      { t: 'hall', x: 0, z: -8, h: 180, s: { w: 15, d: 8, bays: 5, roof: 'juanpeng', ...GG, front: 'lattice', back: 'window', side: 'wall', wall: WALL.white, colH: 3.3 } },
      { t: 'hall', x: 15, z: -12, h: 270, s: { w: 8, d: 6, bays: 3, roof: 'juanpeng', ...GRAY, front: 'window', back: 'wall', side: 'wall', wall: WALL.white, colH: 3.0, plaque: false } },
      { t: 'tree', x: -10, z: 0, k: 'willow', size: 11 }, { t: 'tree', x: 10, z: 1, k: 'willow', size: 10 }, { t: 'tree', x: -6, z: -18, k: 'pine', size: 11 },
    ],
  },
  {
    name: '澡身浴德', anchor: [584, 70], heading: 90,
    items: [
      { t: 'deck', x0: -11, x1: 11, z0: -2, z1: 5 },
      { t: 'hall', x: 0, z: -6, h: 180, s: { w: 19, d: 8, bays: 7, roof: 'juanpeng', ...GRAY, porch: true, front: 'lattice', back: 'window', side: 'wall', wall: WALL.white, colH: 3.3 } },
      { t: 'hall', x: 0, z: -21, h: 180, s: { w: 15, d: 8, bays: 5, roof: 'juanpeng', ...GRAY, front: 'lattice', back: 'wall', side: 'wall', wall: WALL.white, colH: 3.2 } },
      { t: 'gallery', a: [-9.8, -9], b: [-9.8, -18] }, { t: 'gallery', a: [9.8, -9], b: [9.8, -18] },
      { t: 'tree', x: -15, z: 1, k: 'willow', size: 10 }, { t: 'tree', x: 15, z: 0, k: 'willow', size: 11 }, { t: 'tree', x: 0, z: -14, k: 'pine', size: 9 },
    ],
  },
];

/** 夹镜鸣琴：福海南出水口上的亭桥 + 东岸小轩 */
function buildJiajing(engine, kit) {
  const c = L.CANALS.find((k) => k.name === '福海南出');
  const p = c ? c.points[0] : [820, 175];
  const S = new Site(engine, kit, [p[0], p[1] + 14], 0, '夹镜鸣琴');
  S.seg *= 0.8; S.lod = 'far'; S.marble = false;
  const half = (c ? c.width : 20) / 2 + 5;
  const yA = Math.max(S.hAt(-half, 0), S.hAt(half, 0), 1.3);
  flatBridge(kit, S.w(-half, 0), S.w(half, 0), yA, 5, { span: 5 });
  engine.footprints.addPath([S.w(-half, 0), S.w(half, 0)], 3, 'fuhai-bridge');
  S.hall(0, yA, 0, 180, { name: '夹镜鸣琴', w: 6, d: 4.6, bays: 3, roof: 'xieshan', double: true, ...GRN, front: 'open', back: 'open', side: 'open', rail: false, colH: 3.2, plinth: 0.1, steps: false });
  for (const sx of [-1, 1]) {
    const x = sx * (half + 7);
    const g = Math.max(S.hAt(x - 5, -4), S.hAt(x + 5, -4), S.hAt(x, 4)) + 0.1;
    S.hall(x, g, 1, 180, { w: 9, d: 6, bays: 3, roof: 'juanpeng', ...GRAY, front: 'window', back: 'wall', side: 'wall', wall: WALL.white, colH: 3.0, plinthDepth: 2, plaque: false });
    S.slot('specimen_tree', sx * (half + 1.5), g, 5, { tag: 'willow', species: 'willow', size: 10 });
  }
  return S;
}

export function buildShore(engine, kit) {
  const sites = [];
  for (const sp of SPOTS) {
    const sh = findShore(sp.anchor, sp.heading);
    const S = new Site(engine, kit, sh, Math.PI - (sp.heading * Math.PI) / 180, sp.name);
    // 中景：离镜头 4/5 机位 600 m 内用近景构件（筒瓦、椽子、走兽），其余远景 LOD
    S.seg *= 0.8; S.lod = nearShots(sh) < 600 ? 'near' : 'far'; S.marble = false;
    let deckY = null;
    // 先算景点整体地坪：岸内 20 m 范围的地形最大值（略高于地形，建筑台明向下延伸埋入）
    const deck = sp.items.find((i) => i.t === 'deck');
    if (deck) {
      const g = Math.max(S.hAt(deck.x0, deck.z0 - 1), S.hAt(deck.x1, deck.z0 - 1), S.hAt(0, deck.z0 - 2), 1.2);
      deckY = g + 0.25;
      const P = [[deck.x0, deck.z0 - 3], [deck.x1, deck.z0 - 3], [deck.x1, deck.z1], [deck.x0, deck.z1]];
      // 临水石台：青石驳岸围合 + 条石铺面
      const PW = S.wp(P);
      revetment(kit, PW, deckY, { style: 0, step: 2.5 });
      fillPoly(kit, offsetPoly(PW, -0.55), deckY, 2);
      S.surface(P, deckY);
      S.fpPoly(P, 'fuhai-terrace', 3);
      const edge = S.wp([[deck.x0 + 0.3, deck.z0 - 2], [deck.x0 + 0.3, deck.z1 - 0.3], [deck.x1 - 0.3, deck.z1 - 0.3], [deck.x1 - 0.3, deck.z0 - 2]]);
      balustrade(kit, edge, deckY, { h: 0.85 });
      // 两侧驳岸短段（台的左右接岸处）
      for (const sx of [-1, 1]) {
        const x = sx > 0 ? deck.x1 : deck.x0;
        const run = S.wp([[x, deck.z0 - 3], [x + sx * 10, deck.z0 - 3]]);
        revetment(kit, run, deckY - 0.1, { open: true, center: S.w(x + sx * 5, -20), step: 2.5 });
      }
    }
    for (const it of sp.items) {
      if (it.t === 'hall') {
        const hw = it.s.w / 2 + 1.5, hd = it.s.d / 2 + 1.5;
        let y;
        if (it.on === 'deck') y = deckY;
        else if (it.pier) y = jettyY(sp, S);
        else y = Math.max(S.hAt(it.x - hw, it.z - hd), S.hAt(it.x + hw, it.z - hd), S.hAt(it.x + hw, it.z + hd), S.hAt(it.x - hw, it.z + hd), S.hAt(it.x, it.z)) + 0.05;
        S.hall(it.x, y, it.z, it.h, { plinthDepth: 2.5, ...it.s, steps: it.s.steps ?? true });
      } else if (it.t === 'gallery') {
        const y = Math.max(S.hAt(...it.a), S.hAt(...it.b), S.hAt((it.a[0] + it.b[0]) / 2, (it.a[1] + it.b[1]) / 2)) + 0.05;
        S.gallery(it.a, it.b, y, { ...GRAY, plinth: 0.45 });
      } else if (it.t === 'wall') {
        const y = Math.min(...it.pts.map(([x, z]) => S.hAt(x, z))) - 0.3;
        whiteWall(S, it.pts, y, 3.0);
      } else if (it.t === 'jetty') {
        const y = jettyY(sp, S);
        flatBridge(kit, S.w(it.x, it.z0), S.w(it.x, it.z1), y, it.w, { span: 4 });
        engine.footprints.addPath([S.w(it.x, it.z0), S.w(it.x, it.z1)], it.w / 2 + 0.5, 'fuhai-bridge');
        S.surface([[it.x - it.w / 2, it.z0], [it.x + it.w / 2, it.z0], [it.x + it.w / 2, it.z1], [it.x - it.w / 2, it.z1]], y);
      } else if (it.t === 'tree') {
        S.slot('specimen_tree', it.x, S.hAt(it.x, it.z), it.z, { tag: it.k, species: it.k, size: it.size });
      } else if (it.t === 'rock') {
        S.slot('rock', it.x, S.hAt(it.x, it.z), it.z, { kind: it.kind ?? 'group', size: it.size });
      } else if (it.t === 'boat') {
        S.slot('boat', it.x, 0, it.z, { facing: it.facing, size: it.size, kind: 'skiff' });
      }
    }
    // 码头亭：若有 pier 亭，在其下加方台
    const pier = sp.items.find((i) => i.pier);
    if (pier) {
      const y = jettyY(sp, S);
      const P = [[pier.x - 4, pier.z - 4], [pier.x + 4, pier.z - 4], [pier.x + 4, pier.z + 4], [pier.x - 4, pier.z + 4]];
      const PW = S.wp(P);
      revetment(kit, PW, y, { style: 0, step: 2.5 });
      fillPoly(kit, offsetPoly(PW, -0.55), y, 0);
      S.surface(P, y); S.fpPoly(P, 'fuhai-terrace', 3);
      balustrade(kit, S.wp([[pier.x - 3.7, pier.z - 3.7], [pier.x - 3.7, pier.z + 3.7], [pier.x + 3.7, pier.z + 3.7], [pier.x + 3.7, pier.z - 3.7]]), y, { h: 0.85 });
    }
    sites.push(S);
  }
  sites.push(buildJiajing(engine, kit));
  return sites;
}

function jettyY(sp, S) { return Math.max(S.hAt(0, -2), 1.2) + 0.1; }
void heightAt; void stairs;
