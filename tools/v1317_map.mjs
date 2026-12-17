// V13.17 导览与影片映射表：从 shots.js / cycles-film.py / cycles-render.py / v83_queue.py 源码抽取并校验
// （WebGL 导览 20 机位 ↔ Cycles v4+ 正片 10 段镜头与资产路径），写 out/v1317/guide-film-map.json。
// 用法（仓库根目录）：node tools/v1317_map.mjs
import fs from 'node:fs';

const ROOT = 'out/v1317';
const checks = [];
const check = (id, pass, detail) => { checks.push({ id, pass: !!pass, ...detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(detail)}`); };
const read = (p) => fs.readFileSync(p, 'utf8');

const { ALL_SHOTS } = await import('../out/v1317/before/project/src/world/shots.js');
const film = read('tools/cycles-film.py');
const render = read('tools/cycles-render.py');
const queue = read('tools/v83_queue.py');

const shots = ALL_SHOTS.map(({ id, name, ref, pos, target, fov, close }) => ({ id, name, ref: ref ?? null, pos, target, fov, close: !!close }));
check('guide.twenty', shots.length === 20 && shots.every((s, i) => s.id === i + 1), { n: shots.length });

// cycles-film.py：动画（v4+）路线 = [(9,..),(8,..), *原 route[4:]]，第 2 项标题改写；段长 [336]+[210]*8+[204]
const baseRoute = [...film.matchAll(/\((\d+),\s*"([^"]+)",\s*"([^"]+)"\)/g)].map((m) => ({ shot: +m[1], title: m[2], caption: m[3] }));
const animatedRoute = [{ shot: 9, title: '大水法', caption: '遗址与复原意象' }, { shot: 8, title: '海晏堂', caption: '十二生肖 · 喷水报时演绎' }, ...baseRoute.slice(4)];
const lengths = [336, ...Array(8).fill(210), 204];
const total = lengths.reduce((a, b) => a + b, 0);
check('film.route', JSON.stringify(baseRoute.map((r) => r.shot)) === JSON.stringify([90, 9, 18, 8, 17, 13, 91, 92, 16, 4, 5, 11]) && JSON.stringify(animatedRoute.map((r) => r.shot)) === JSON.stringify([9, 8, 17, 13, 91, 92, 16, 4, 5, 11]) && animatedRoute.length === lengths.length && total === 2220, { base: baseRoute.map((r) => `${r.shot} ${r.title}`), animated: animatedRoute.map((r) => r.shot), lengths, total, note: '基础路线 12 项（v3 静帧幻灯含 90、18）；v4+ 动画路线 10 段共 2220 帧：首段 9 号 336 帧（0–143 取目录 90 残迹意象，108–143 叠化进 9）' });

// cycles-render.py：17→8.json、90→9.json（v4+），v6 开关下 9 走 dashuifa_v6
const baseLine = render.match(/^base = .*$/m)?.[0] || '';
check('film.manifestAlias', /str\(8 if v4 and shot == 17 else 9 if shot == 90 else shot\)/.test(baseLine), { line: baseLine, note: 'v4+ 起：镜头 17 十二辰读 out/cycles/8.json；镜头 90 水法遗影读 out/cycles/9.json' });
const manifests = [4, 5, 8, 9, 11, 13, 16].filter((n) => fs.existsSync(`out/cycles/${n}.json`));
check('film.exports', manifests.length === 7 && !fs.existsSync('out/cycles/17.json') && !fs.existsSync('out/cycles/18.json'), { present: manifests, note: 'out/cycles 导出清单：4/5/8/9/11/13/16（17 复用 8；18 仅 v3 静帧用过）' });
check('film.queueFlags', queue.includes("YMY_V6={int(s in (8,9,13,17))}") && queue.includes("YMY_V7_SAMPLE={int(s in (8,17))}") && queue.includes("script='v104' if v104 else 'study' if s==92 else 'render'"), { note: 'v83_queue.py：8/9/13/17 带 YMY_V6；8/17 带 YMY_V7_SAMPLE；92 走 cycles-study.py，其余走 cycles-render.py' });

// 映射行
const byId = new Map(shots.map((s) => [s.id, s]));
const filmRows = animatedRoute.map((r, i) => {
  const s = byId.get(r.shot) || null;
  const special = r.shot === 91 || r.shot === 92 ? 'study' : 'render';
  const manifest = r.shot === 17 ? 8 : r.shot === 90 ? 9 : r.shot;
  return {
    segment: i + 1, shot: r.shot, title: r.title, caption: r.caption, frames: lengths[i],
    webgl: s ? { id: s.id, name: s.name, ref: s.ref, pos: s.pos, target: s.target, fov: s.fov } : null,
    export: special === 'study' ? null : `out/cycles/${manifest}.json`,
    script: special === 'study' ? 'tools/cycles-study.py' : 'tools/cycles-render.py',
  };
});
const mapped = filmRows.filter((r) => r.webgl).map((r) => r.shot);
check('film.webglMatch', JSON.stringify(mapped) === JSON.stringify([9, 8, 17, 13, 16, 4, 5, 11]), { mapped, note: '8 个 Cycles 镜头有同名 WebGL 导览机位（4/5/8/9/11/13/16/17）；91、92 为 Blender 室内/案头陈设，无对应导览机位' });
const unmapped = shots.filter((s) => !mapped.includes(s.id)).map((s) => s.id);
const specials = [
  { shot: 90, title: '水法遗影', caption: '残迹意象 · 非现状实测', frames: 144, webgl: { id: 9, name: byId.get(9).name }, export: 'out/cycles/9.json', script: 'tools/cycles-render.py + tools/opening_v2.py', note: '首段 0–143 帧（同属 9 号段，108–143 与 9 叠化）' },
  { shot: 91, title: '长春书屋', caption: '九州清晏 · 室内陈设为艺术推演', frames: 210, webgl: null, export: null, script: 'tools/cycles-study.py', note: 'Blender 程序化室内陈设' },
  { shot: 92, title: '案上春秋', caption: '书卷与笔墨 · 陈设示意', frames: 210, webgl: null, export: null, script: 'tools/cycles-study.py', note: 'Blender 程序化案头静物' },
];
const out = {
  generated: new Date().toISOString(),
  webglShots: shots,
  film: { route: filmRows, specials, totalFrames: total, fps: 24, seconds: total / 24, unmappedWebglIds: unmapped },
  paths: {
    webgl: 'src/world/shots.js（实时渲染，无帧文件）',
    export: 'node tools/cycles-export.mjs <id…> → out/cycles/<id>.json/.bin',
    render: 'tools/cycles-render.py <shot> <width> <samples> --queue（env YMY_V4/V5/V6/V7_*/V81/V82/V83，见 tools/v83_queue.py launch）',
    frames: 'out/v83-film/3840/<shot>/%04d.png（v83 正片）；out/cycles/<shot>-3840.png（v3 静帧）',
    assemble: '.venv/bin/python -u tools/cycles-film.py --v83 → out/v83-picture.mp4 + tools/v83_finish.sh 合成音轨成片',
  },
  checks,
};
fs.mkdirSync(ROOT, { recursive: true });
fs.writeFileSync(`${ROOT}/guide-film-map.json`, JSON.stringify(out, null, 2) + '\n');
const failed = checks.filter((c) => !c.pass);
console.log(`\n${checks.length - failed.length}/${checks.length} 断言通过${failed.length ? '；失败：' + failed.map((c) => c.id).join(', ') : ''}`);
if (failed.length) process.exitCode = 1;
