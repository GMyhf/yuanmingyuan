// 竹丛生成器（北京园林常见的早园竹/刚竹一类：秆高 4–7 m、径 2–4 cm，丛植于院角、粉墙前、山石旁）。
//   buildBamboo(seed) → { H, R, lods: [{bark, blob, card}, ...] }
// 一丛 = 若干根微弯外倾的竹秆（树皮材质 'bamboo'，带竹节）+ 上部 55% 的竹叶小枝卡片（向外下垂）。
//   LOD0：全部竹秆 + 每秆 8–14 张叶卡（r9：无叶团）    LOD1：一半竹秆 + 每秆 4–6 张大卡 + 一个细长叶团
//   LOD2：几根秆 + 竖长凹凸叶团 + 少量卡  LOD3：竖长叶团（更远由 library 换成 billboard）
import { GeoBuilder, v3, perp, rotAxis, clamp, lerp, smoothstep, cellRect, addBlob, addCard, addTube } from './util.js';
import { LEAF, GRID } from './atlas.js';
import { Simplex } from '../core/noise.js';
import { RNG, hashString } from '../core/rng.js';

export function buildBamboo(seed) {
  const rng = new RNG(`bamboo:${seed}`);
  const nz = new Simplex(hashString(`bambooN:${seed}`));
  const clumpR = rng.range(0.8, 2.0);
  const n = Math.round(clumpR * rng.range(14, 20));
  const culms = [];
  let H = 0, R = 0;
  for (let i = 0; i < n; i++) {
    const [dx, dz] = rng.disk();
    const bx = dx * clumpR, bz = dz * clumpR;
    const q = Math.hypot(dx, dz);
    const h = rng.range(4.0, 7.0) * (1.05 - 0.3 * q);
    const lean = 0.08 + 0.25 * q + rng.range(0, 0.1);
    const la = Math.atan2(dz, dx) + rng.range(-0.4, 0.4);
    const r = rng.range(0.012, 0.022) * (h / 6);
    const pts = [], rad = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      // 秆基直立，上部外倾并在梢头弯垂
      const off = lean * h * (t * t * 0.7 + 0.15 * t);
      pts.push([bx + Math.cos(la) * off, -0.2 + h * t * (1 - 0.06 * t * t), bz + Math.sin(la) * off]);
      rad.push(r * (1 - 0.65 * t));
    }
    culms.push({ pts, rad, la, h, rnd: rng.random() });
    H = Math.max(H, h);
    R = Math.max(R, Math.hypot(pts[8][0], pts[8][2]) + 1.0);
  }
  const cc = [0, H * 0.62, 0];
  const bentAt = (p) => v3.norm([(p[0] - cc[0]) / R, (p[1] - cc[1]) / (H * 0.5) + 0.2, (p[2] - cc[2]) / R]);
  const ao = (p) => clamp(0.35 + 0.65 * smoothstep(0.1, 1.0, Math.hypot(p[0] - cc[0], p[2] - cc[2]) / R) * (0.6 + 0.4 * p[1] / H), 0.15, 1);
  const patch = cellRect(LEAF.bambooPatch, GRID, 0.08);
  const sway = (p) => clamp(p[1] / H, 0, 1) * 1.2;

  function emitCulms(gb, keep, radial, rS) {
    for (const c of culms) {
      if (keep < 1 && !rS.chance(keep)) continue;
      addTube(gb, c.pts, c.rad, { radial, cap: true, fol: (t, p) => [ao(p) * 0.8 + 0.2, 0, c.rnd, sway(p)] });
    }
  }
  function emitLeaves(gb, per, sizeK, keep, rS) {
    for (const c of culms) {
      if (keep < 1 && !rS.chance(keep)) continue;
      const m = Math.max(1, Math.round(per * (c.h / 6)));
      for (let i = 0; i < m; i++) {
        const t = lerp(0.3, 0.98, (i + rS.random()) / m);
        const k = t * 8, k0 = Math.min(7, Math.floor(k));
        const p = v3.lerp(c.pts[k0], c.pts[k0 + 1], k - k0);
        const az = c.la + rS.range(-1.8, 1.8);
        // 叶枝自秆向外斜出并下垂：卡片“上”方向 = 外 + 略向下
        const out = [Math.cos(az), 0, Math.sin(az)];
        const up = v3.norm([out[0], rS.range(-0.5, 0.35), out[2]]);
        const side = rotAxis(perp(up), up, rS.random() * Math.PI * 2);
        const sz = rS.range(1.0, 1.5) * sizeK;
        const rect = cellRect(LEAF.bamboo[Math.floor(rS.random() * LEAF.bamboo.length)], GRID, 0.03); // r8：uv 内缩，卡边不越界采到邻格
        const rnd = rS.random();
        addCard(gb, v3.mad(p, up, -0.05), up, side, sz * 0.9, sz, rect,
          (q) => v3.norm(v3.add(v3.mul(bentAt(q), 0.75), v3.mul(up, 0.25))),
          (q, s) => [clamp(ao(q) * (0.65 + 0.35 * s), 0.08, 1), s * 0.7, rnd, sway(q) + 0.3 * s],
          (rS.range(0.05, 0.2), 0), rS.chance(0.5)); // r8：平面卡（弯折卡掠射淡出时只溶掉一段，留下直边碎片）；随机数照取，丛形不变
      }
    }
  }
  function emitMass(gb, seg, k, rS) {
    // 竖长叶团：沿丛的上部 2–3 个
    const cnt = clumpR > 1.4 ? 3 : 2;
    for (let i = 0; i < cnt; i++) {
      const a = (i / cnt) * Math.PI * 2 + rS.range(-0.5, 0.5);
      const c = [Math.cos(a) * R * 0.25, H * rS.range(0.55, 0.68), Math.sin(a) * R * 0.25];
      const rr = R * 0.55 * k;
      addBlob(gb, c, [0, 1, 0], [1, 0, 0], [0, 0, 1], H * 0.3 * k, rr, rr, {
        lon: seg[0], lat: seg[1], rect: patch, lump: 0.35, noise: nz, seed: i * 5.3, pointy: 0.3,
        normalFn: (p, nl) => v3.norm(v3.add(v3.mul(nl, 0.6), v3.mul(bentAt(p), 0.5))),
        fol: (p, nl, ph) => [clamp(ao(p) * (0.5 + 0.5 * ph), 0.08, 1), smoothstep(0.5, 1, ph) * 0.6, rS.random(), sway(p)],
      });
    }
  }

  const lods = [];
  { const bark = new GeoBuilder(), card = new GeoBuilder(); const rS = new RNG('b0' + seed);
    // r9：LOD0 不要叶团——近看（仰视）时是丛顶一只只暗色多面球。仍照原样生成一遍（丢弃），随机流不变、叶卡逐位不变
    emitCulms(bark, 1, 6, rS); emitMass(new GeoBuilder(), [6, 5], 0.5, rS); emitLeaves(card, 22, 1, 1, rS);
    lods.push({ bark: bark.build(), blob: null, card: card.build(), tris: bark.triangles + card.triangles }); }
  { const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder(); const rS = new RNG('b1' + seed);
    emitCulms(bark, 0.55, 3, rS); emitMass(blob, [6, 5], 0.75, rS); emitLeaves(card, 9, 1.4, 1, rS);
    lods.push({ bark: bark.build(), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles }); }
  { const bark = new GeoBuilder(), blob = new GeoBuilder(), card = new GeoBuilder(); const rS = new RNG('b2' + seed);
    emitCulms(bark, 0.25, 3, rS); emitMass(blob, [6, 4], 0.95, rS); emitLeaves(card, 3, 2.0, 0.8, rS);
    lods.push({ bark: bark.build(), blob: blob.build(), card: card.build(), tris: bark.triangles + blob.triangles + card.triangles }); }
  { const blob = new GeoBuilder(); emitMass(blob, [5, 4], 1.05, new RNG('b3' + seed));
    lods.push({ bark: null, blob: blob.build(), tris: blob.triangles }); }
  return { H, R, lods };
}
