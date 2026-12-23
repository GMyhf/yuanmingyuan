// V14.1 方壶中亭脊兽：仙人、前五只走兽和垂兽，按近景细网格导出；高为 1，朝 +Z。node tools/v141_beasts.mjs out/v141/beast/set
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { BEAST_ORDER, beastSDF } from '../src/arch-cn/beasts.js';
import { meshSDF } from '../src/sculpt/mesher.js';

const out = process.argv[2];
mkdirSync(dirname(out), { recursive: true });
const save = (kind, position, index) => {
  writeFileSync(`${out}-${kind}-v.f32`, Buffer.from(new Float32Array(position).buffer));
  writeFileSync(`${out}-${kind}-f.u32`, Buffer.from(new Uint32Array(index).buffer));
  console.log('BEAST', kind, position.length / 3, index.length / 3);
};
const E = (c, r) => (x, y, z) => {                    // 椭球近似距离
  const p = [(x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]], k = Math.hypot(...p);
  return k < 1e-6 ? -Math.min(...r) : (k * (k - 1)) / Math.hypot(p[0] / r[0], p[1] / r[1], p[2] / r[2]);
};
const C = (a, b, ra, rb) => (x, y, z) => {
  const d = b.map((q, i) => q - a[i]), p = [x - a[0], y - a[1], z - a[2]];
  const t = Math.max(0, Math.min(1, (p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)));
  return Math.hypot(p[0] - t * d[0], p[1] - t * d[1], p[2] - t * d[2]) - ra - (rb - ra) * t;
};
const smin = (a, b, k) => { const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (b - a) / k)); return b + (a - b) * h - k * h * (1 - h); };
const join = (list, k) => (x, y, z) => list.reduce((d, f) => smin(d, f(x, y, z), k), 9);
const both = (f) => [f(-1), f(1)];
// 近景补形：琉璃件脚下是实心的，不靠细脚立着；马身的翼、鳍加宽成片
const EXTRA = {
  xianren: [E([0, 0.06, 0.0], [0.085, 0.16, 0.15])],
  feng: [E([0, 0.12, 0.02], [0.085, 0.2, 0.13]), C([0, 0.34, -0.14], [0, 0.66, -0.35], 0.055, 0.035)],
  tianma: both((s) => E([s * 0.15, 0.6, -0.1], [0.03, 0.2, 0.1])),
  haima: [E([0, 0.52, -0.14], [0.03, 0.17, 0.09])],
};
// 垂兽：兽座、鼓胸、昂首张口，双角后掠，颈后鬃卷。样式示意
const dragon = () => {
  const solid = join([
    E([0, 0.26, -0.05], [0.17, 0.30, 0.23]), E([0, 0.57, -0.02], [0.155, 0.21, 0.21]),
    C([0, 0.64, 0.10], [0, 0.61, 0.33], 0.105, 0.075), E([0, 0.665, 0.37], [0.07, 0.05, 0.05]),
    C([0, 0.46, 0.08], [0, 0.42, 0.28], 0.075, 0.05), C([0, 0.42, 0.28], [0, 0.45, 0.33], 0.045, 0.03),
    ...both((s) => E([s * 0.085, 0.72, 0.15], [0.045, 0.045, 0.055])),
    ...[0, 1, 2, 3].map((i) => E([0, 0.72 - i * 0.13, -0.18 - i * 0.03], [0.10, 0.075, 0.075])),
  ], 0.035);
  const horns = join(both((s) => join([C([s * 0.07, 0.74, 0.02], [s * 0.11, 0.90, -0.14], 0.046, 0.036), C([s * 0.11, 0.90, -0.14], [s * 0.12, 1.0, -0.13], 0.036, 0.014)], 0.02)), 0.01);
  const mouth = C([0, 0.535, 0.17], [0, 0.53, 0.45], 0.03, 0.045);
  const seat = (x, y, z) => { const q = [Math.abs(x) - 0.18, Math.abs(y - 0.02) - 0.13, Math.abs(z + 0.01) - 0.27].map((v) => v + 0.03); return Math.hypot(...q.map((v) => Math.max(v, 0))) + Math.min(Math.max(...q), 0) - 0.03; };
  return (x, y, z) => Math.min(Math.max(smin(solid(x, y, z), horns(x, y, z), 0.02), -mouth(x, y, z)), seat(x, y, z));
};
const mesh = (kind, sdf, box) => {
  const geo = meshSDF(sdf, { min: box[0], max: box[1], cell: 1 / 56, smooth: 2, project: 1, bandScale: 1.6 });
  save(kind, geo.attributes.position.array, geo.index.array);
};
for (const kind of ['xianren', ...BEAST_ORDER.slice(0, 5)]) {
  const { sdf, box } = beastSDF(kind);
  const more = EXTRA[kind];
  mesh(kind, more ? (x, y, z) => smin(sdf(x, y, z), join(more, 0.02)(x, y, z), 0.025) : sdf, [[box[0][0], -0.14, box[0][2]], box[1]]);
}
mesh('chuishou', dragon(), [[-0.3, -0.16, -0.42], [0.3, 1.08, 0.5]]);
