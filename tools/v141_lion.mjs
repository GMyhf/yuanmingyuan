// V14.1 大水法石龛狮首：取 src/props/lion.js 的雄狮头部，导出顶点和三角面。node tools/v141_lion.mjs out/v141/lion
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { lionSdf } from '../src/props/lion.js';
import { meshSDF } from '../src/sculpt/mesher.js';

const { sdf } = lionSdf('m');
const head = (x, y, z) => Math.max(sdf(x, y, z), 0.765 - y + 0.25 * Math.max(0, z - 0.2), 0.02 - z);
const geo = meshSDF(head, { min: [-0.4, 0.7, -0.03], max: [0.4, 1.34, 0.56], cell: 0.0062, smooth: 1, smoothFactor: 0.4, project: 1, bandScale: 1.6 });
const out = process.argv[2];
mkdirSync(dirname(out), { recursive: true });
writeFileSync(`${out}-v.f32`, Buffer.from(new Float32Array(geo.attributes.position.array).buffer));
writeFileSync(`${out}-f.u32`, Buffer.from(new Uint32Array(geo.index.array).buffer));
console.log('LION', geo.attributes.position.count, geo.index.count / 3);
