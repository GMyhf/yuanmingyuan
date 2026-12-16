// V13.9 复核：西洋楼整体一致性（轴线 / 间距 / 台地 / 园路联系）+ 线法山门楼与盘山道树干剔除（before→after）+ 冻结渲染回归。
// 用法（仓库根目录）：node tools/v139_check.mjs
// 产出：out/v139/check.json（断言）、out/v139/xyang.json（几何与修复记录）；任一断言失败时最后以非零码退出。
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';

const ROOT = 'out/v139';
const STAGES = ['before', 'after'];
const WHITELIST = ['src/modules/xiyanglou.js', 'src/modules/vegetation.js'];
const GATE_RECTS = [[1792, -579, 4.1, 9.7], [1906, -579, 4.1, 9.7]]; // 线法山东西门楼占地（与 xiyanglou.js 的 xiangVegCull 一致）

const checks = [];
const check = (id, pass, detail) => { checks.push({ id, pass: !!pass, ...detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(detail)}`); };
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

// ---------------------------------------------------------------- 1. 登记几何（frames JSON 的 probe，来自引擎实际构建）
const fr = Object.fromEntries(STAGES.map((s) => [s, readJSON(`${ROOT}/${s}/frames/01.json`)]));
const pb = fr.before.probe, pa = fr.after.probe;
const xy = { anchors: {}, axis: {}, strip: {}, links: {}, veg: {}, guards: {} };
{
  check('worker.v139', fr.before.worker === 'v139' && fr.after.worker === 'v139', { worker: [fr.before.worker, fr.after.worker] });
  const expect = {
    '谐奇趣': [1330, -513], '谐奇趣南湖': [1330, -513], '黄花阵': [1326, -672], '海晏堂': [1547, -575], '大水法': [1712, -606],
    '观水法': [1712, -547], '远瀛观': [1712, -645], '养雀笼': [1363.5, -585], '方外观': [1450, -598], '线法山': [1854, -579], '方河': [2015, -581], '线法画': [2107, -580],
  };
  const names = Object.keys(pa.buildings);
  const bad = names.filter((n) => !expect[n] || Math.abs(pa.buildings[n].center[0] - expect[n][0]) > 1e-6 || Math.abs(pa.buildings[n].center[1] - expect[n][1]) > 1e-6);
  check('anchors.buildings', names.length === 12 && bad.length === 0 && Object.keys(expect).every((n) => names.includes(n)), { count: names.length, bad, note: '12 个登记建筑的放置锚点：谐奇趣中心南移 7 m；海晏堂西立面（中心西移 9 m）；方外观南移 5 m；线法画西移 8 m；养雀笼西移 4.5 m' });
  for (const n of names) xy.anchors[n] = { center: pa.buildings[n].center, heading: pa.buildings[n].heading, min: pa.buildings[n].min, max: pa.buildings[n].max };
  check('registry.unchanged', JSON.stringify([pb.buildings, pb.pools, pb.levels]) === JSON.stringify([pa.buildings, pa.pools, pa.levels]), { note: 'before/after 的建筑包围盒、水池、台地标高登记完全一致：修复只动植被实例，不动建筑几何' });

  // 轴线
  const bx = (n) => (pa.buildings[n].min[0] + pa.buildings[n].max[0]) / 2;
  const ax = { dashuifa: bx('大水法'), yuanyingguan: bx('远瀛观'), guanshuifa: bx('观水法') };
  check('axis.three', Object.values(ax).every((v) => Math.abs(v - 1712) < 1e-6), { bboxCenterX: ax, expect: '大水法 / 远瀛观 / 观水法同轴 x=1712' });
  const hy = pa.buildings['海晏堂'];
  const hyZ = (hy.min[2] + hy.max[2]) / 2;
  check('axis.haiyantang', Math.abs(hyZ + 575) < 1e-6 && Math.abs(hy.min[0] - 1501) < 1e-6, { centerZ: hyZ, westEdgeX: hy.min[0], expect: '海晏堂中轴 z=−575（生肖池同轴），场地西缘 x=1501（主楼西立面 1547 以西 46 m）' });
  const xq = pa.buildings['谐奇趣'], hz = pa.buildings['黄花阵'];
  const dx = (xq.min[0] + xq.max[0]) / 2 - (hz.min[0] + hz.max[0]) / 2;
  xy.axis.xieqiquMazeOffset = dx;
  check('axis.xieqiqu', Math.abs((xq.min[0] + xq.max[0]) / 2 - 1330) < 1e-6 && Math.abs(dx - 4) < 1e-6, { xieqiquCenterX: (xq.min[0] + xq.max[0]) / 2, mazeCenterX: (hz.min[0] + hz.max[0]) / 2, offset: dx, note: '谐奇趣轴 x=1330、黄花阵轴 x=1326，相差 4 m：两锚点均按平面图量取，本轮只记录不改（移动锚点属 B 闸落位）' });
  const dw = pa.buildings['大水法'], yyg = pa.buildings['远瀛观'];
  check('strip.abut', Math.abs(dw.min[2] - yyg.max[2]) < 1e-6 && Math.abs(dw.min[2] + 612) < 1e-6, { dashuifaNorth: dw.min[2], yuanyingguanSouth: yyg.max[2], expect: '远瀛观高台南沿与大水法场地北缘同线 z=−612（石龛背线）' });

  // 包围盒重叠与间距（xz 平面）
  const ov = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const a = pa.buildings[names[i]], b = pa.buildings[names[j]];
    const ox = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0]), oz = Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]);
    if (ox > 0 && oz > 0) ov.push([names[i], names[j], +ox.toFixed(2), +oz.toFixed(2)]);
  }
  const ovKey = ov.map((r) => r[0] + '×' + r[1]).sort();
  const ovWant = ['谐奇趣×谐奇趣南湖', '大水法×观水法'].sort();
  check('strip.overlaps', JSON.stringify(ovKey) === JSON.stringify(ovWant), { overlaps: ov, expect: '仅两处：谐奇趣场院前沿与南湖（码头伸入水面 1.8 m，刻意）；大水法场地与会观水法台基（包围盒 5 m；实际花坛南端 z=−554 与观水法石板北缘 z=−555 重叠 1 m，草坪顶仅高 4 cm，无露缝/穿插，记录待改）' });
  const chain = [['谐奇趣', '养雀笼'], ['养雀笼', '方外观'], ['方外观', '海晏堂'], ['海晏堂', '大水法'], ['大水法', '线法山'], ['线法山', '方河'], ['方河', '线法画'], ['谐奇趣', '黄花阵']];
  const gaps = chain.map(([a, b]) => {
    const p = pa.buildings[a], q = pa.buildings[b];
    const gx = Math.max(p.min[0] - q.max[0], q.min[0] - p.max[0]), gz = Math.max(p.min[2] - q.max[2], q.min[2] - p.max[2]);
    return [a + '→' + b, Math.max(gx, gz)];
  });
  xy.strip.gaps = gaps;
  check('strip.gaps', gaps.every(([, g]) => g > 0), { gaps: gaps.map(([k, g]) => `${k} ${+g.toFixed(1)}`), expect: '相邻建筑包围盒最小间距 > 0（互不接触，交界由空地与植被衔接）' });
}

// ---------------------------------------------------------------- 2. 园界 / 台地 / 台高 / 园路联系（after 快照的 layout + heightfield，纯 JS）
{
  const H = await import(`../${ROOT}/after/project/src/world/heightfield.js`);
  let gmax = -1e9;
  for (const n of Object.keys(pa.buildings)) { const b = pa.buildings[n]; for (const x of [b.min[0], b.max[0]]) for (const z of [b.min[2], b.max[2]]) gmax = Math.max(gmax, H.gardenSD(x, z)); }
  xy.strip.gardenSDMax = +gmax.toFixed(2);
  check('inside.garden', gmax < 0, { maxCornerGardenSD: +gmax.toFixed(2), expect: '< 0（全部建筑在园界内；最靠边的是线法画东缘 x=2135，距园界 15 m）' });
  const pads = {};
  for (const n of Object.keys(pa.buildings)) { const b = pa.buildings[n]; let mx = -1e9; for (const x of [b.min[0], b.max[0]]) for (const z of [b.min[2], b.max[2]]) mx = Math.max(mx, H.padSD(x, z)); pads[n] = +mx.toFixed(1); }
  xy.strip.pads = pads;
  const exempt = ['谐奇趣', '谐奇趣南湖'];
  check('pads.covered', Object.entries(pads).every(([n, v]) => exempt.includes(n) || v <= 0), { padMaxCorner: pads, note: '除谐奇趣（南侧场院伸出台地 21.5 m，自带铺装与裙墙、台面高 2.91 m）与谐奇趣南湖（湖面与岸坡）外，各建筑包围盒四角均在平整台地内' });
  const hD = H.heightAt(1712, -606);
  check('levels', Math.abs(pa.levels.dashuifa - (hD + 0.12)) < 1e-6 && pa.levels.yuanyingguan >= pa.levels.dashuifa + 3.4 - 1e-9 && Math.abs(pa.levels.yuanyingguan - 4.72) < 1e-6, { dashuifa: pa.levels.dashuifa, yuanyingguan: pa.levels.yuanyingguan, ground: hD, expect: '大水法场地标高 = 地形 + 0.12；远瀛观高台 ≥ 大水法 + 3.4 m（实测 4.72）' });
  // 园路联系：建筑锚点链采样（每 ~2 m）：干地、台地内、地形平整（1.2）
  const chainPts = [[1330, -513], [1363.5, -585], [1450, -598], [1547, -575], [1712, -606], [1792, -579]];
  let ns = 0, wet = 0, outPad = 0, hmax = 0, wmin = 1e9, pmax = -1e9;
  for (let i = 0; i < chainPts.length - 1; i++) {
    const [ax, az] = chainPts[i], [bxn, bzn] = chainPts[i + 1]; const L = Math.hypot(bxn - ax, bzn - az); const n = Math.ceil(L / 2);
    for (let k = 0; k <= n; k++) {
      const x = ax + (bxn - ax) * k / n, z = az + (bzn - az) * k / n; ns++;
      const w = H.waterSDF(x, z), p = H.padSD(x, z), h = H.heightAt(x, z);
      wmin = Math.min(wmin, w); pmax = Math.max(pmax, p); hmax = Math.max(hmax, Math.abs(h - 1.2));
      if (w < 1.5) wet++; if (p > 0) outPad++;
    }
  }
  xy.links.west = { samples: ns, wet, outsidePad: outPad, waterMin: +wmin.toFixed(1), padMax: +pmax.toFixed(1), heightDev: +hmax.toFixed(3) };
  check('links.westChain', wet === 0 && outPad === 0 && hmax < 1e-6, { ...xy.links.west, expect: '谐奇趣→养雀笼→方外观→海晏堂→大水法→线法山西门 沿线无水、全在台地内、地形等高 1.2 m（台地连续可通行）' });
  // 东段：线法山东门→方河→线法画（方河为水面，无桥）
  {
    const [ax, az] = [1906, -579], [bxn, bzn] = [2115, -580]; const n = 105; let wetE = 0;
    for (let k = 0; k <= n; k++) { if (H.waterSDF(ax + (bxn - ax) * k / n, az + (bzn - az) * k / n) < 1.5) wetE++; }
    xy.links.east = { samples: n + 1, wet: wetE };
    check('links.fanghe', wetE > 0, { ...xy.links.east, note: '线法山东门→线法画直线经过方河（143×50 m 水面），模型无跨河桥；地图上仍可绕行南北岸（台地连续），园内无甬路把各院相连（terrain trails 在西洋楼主带内为 0），本轮只记录' });
  }
}

// ---------------------------------------------------------------- 3. 修复量化（before / after 的 probe）
{
  const bg = pb.gateVeg, ag = pa.gateVeg;
  check('gates.veg', bg.west > 0 && bg.east > 0 && ag.west === 0 && ag.east === 0, { gateRect: GATE_RECTS, before: bg, after: ag, note: '线法山西门 / 东门楼矩形内的树干数：before 西门 1（松，检出于门楼中）、东门 2（桃在中央拱洞、灌木在拱间实墙）；after 0' });
  check('path.veg', pb.pathVeg > 0 && pa.pathVeg === 0, { before: pb.pathVeg, after: pa.pathVeg, note: '线法山盘山道中线 1.05 m 内的树干数（半径 33 m 内）' });
  check('veg.total', pa.nVeg < pb.nVeg && (pb.nVeg - pa.nVeg) >= bg.west + bg.east + pb.pathVeg, { before: pb.nVeg, after: pa.nVeg, removed: pb.nVeg - pa.nVeg, gateBefore: bg.west + bg.east, pathBefore: pb.pathVeg, note: '总实例数减少 = 剔除数（scatter 之后按位置过滤，不进入散布随机流；其余树的位置与随机流不变）' });
  xy.veg = { gateBefore: bg, gateAfter: ag, pathBefore: pb.pathVeg, pathAfter: pa.pathVeg, nBefore: pb.nVeg, nAfter: pa.nVeg };
}

// ---------------------------------------------------------------- 4. 冻结渲染回归（两阶段同机重渲：8 张导览镜头 + tour11 + 3 张修复机位）
const TOUR_SAME = [6, 7, 8, 9, 10, 17, 18, 19]; // 期望不变（修复不涉及这些画面）
const FIX_VIEWS = ['16', '17', '18']; // 线法山东门 / 西门 / 盘山道（应可见变化）
const frozenDir = `${ROOT}/frozen`; fs.mkdirSync(frozenDir, { recursive: true });
let firstShot = null;
for (const stage of STAGES) {
  const server = await startServer(0, path.resolve(ROOT, stage, 'project'));
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 900000, args: [...gpuArgs(), '--no-sandbox', '--disable-gpu-watchdog', '--disable-background-timer-throttling'], defaultViewport: { width: 1920, height: 1080 } });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.stack));
    await page.goto(`http://127.0.0.1:${server.port}/?mode=still&quality=high&w=1920&h=1080&shot=11&guide=0`, { waitUntil: 'load', timeout: 900000 });
    await page.waitForFunction('window.__READY || window.__RENDER_ERROR', { timeout: 900000 });
    await page.evaluate(async () => {
      const { GRADE } = await import('/src/core/pipeline.js');
      const e = window.engine, p = e.pipeline, orig = p.resolve.bind(p);
      p.resolve = (t, f) => { GRADE.uAutoExpo.value = 0; GRADE.uAutoLevels.value = 0; return orig(t, f); };
      window.__pixels = async (url) => { const bmp = await createImageBitmap(await (await fetch(url)).blob()); const c = new OffscreenCanvas(1920, 1080); const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); return g.getImageData(0, 0, 1920, 1080).data; };
      window.__pixelsB64 = async (b64) => { const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); const bmp = await createImageBitmap(new Blob([u8], { type: 'image/png' })); const c = new OffscreenCanvas(1920, 1080); const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); return g.getImageData(0, 0, 1920, 1080).data; };
      window.__cmp = (A, B) => { let max = 0, over = 0, x0 = 1920, y0 = 1080, x1 = -1, y1 = -1; for (let y = 0; y < 1080; y++) for (let x = 0; x < 1920; x++) { const i = (y * 1920 + x) * 4; const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); if (d > max) max = d; if (d > 12) { over++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } } return { maxDiff: max, over12: over, bbox: over ? [x0, y0, x1, y1] : null }; };
    });
    const keys = [...TOUR_SAME.map((k) => ({ key: 'tour' + k, tour: k })), { key: 'tour11', tour: 11 }, ...FIX_VIEWS.map((id) => ({ key: 'view' + id, view: id }))];
    // 逐键调用（before 返回 dataURL 存盘；after 读入 before PNG 并对比）
    for (const k of keys) {
      const shot = k.tour ? null : readJSON(`${ROOT}/after/frames/${k.view}.json`).camera;
      if (stage === 'before') {
        const b64 = await page.evaluate(async (cfg) => {
          const shot = cfg.tour ? window.__SHOTS.find((s) => s.id === cfg.tour) : cfg.shot;
          return await window.__renderShotObj(shot, 16);
        }, { tour: k.tour || null, shot });
        fs.writeFileSync(`${frozenDir}/${k.key}.png`, Buffer.from(b64.split(',')[1], 'base64'));
        console.log('[before] frozen', k.key);
      } else {
        const prev = fs.readFileSync(`${frozenDir}/${k.key}.png`).toString('base64');
        const r = await page.evaluate(async (cfg) => {
          const shot = cfg.tour ? window.__SHOTS.find((s) => s.id === cfg.tour) : cfg.shot;
          const A = await window.__pixelsB64(cfg.b64);
          const B = await window.__pixels(await window.__renderShotObj(shot, 16));
          return window.__cmp(A, B);
        }, { tour: k.tour || null, shot, b64: prev });
        xy.veg['cmp_' + k.key] = r;
        if (k.tour && TOUR_SAME.includes(k.tour)) check(`regression.tour${k.tour}`, r.maxDiff <= 12 && r.over12 === 0, r);
        else if (k.key === 'tour11') check('tour11.recorded', true, r);
        else check(`fix.${k.key}`, r.over12 > 0, { ...r, note: '冻结调色同机重渲（16 spp）；修复机位应可见变化' });
        console.log('[after] frozen', k.key, JSON.stringify(r));
      }
    }
  } finally { await browser.close(); await server.close(); }
}

// ---------------------------------------------------------------- 5. 源清单守卫 + 源码守卫
{
  const mb = readJSON(`${ROOT}/before/source-manifest.json`), ma = readJSON(`${ROOT}/after/source-manifest.json`);
  const changed = [...new Set([...Object.keys(mb), ...Object.keys(ma)])].filter((k) => mb[k] !== ma[k]).sort();
  const extra = changed.filter((k) => !WHITELIST.includes(k));
  check('manifest.whitelist', extra.length === 0 && changed.length > 0, { changed, whitelist: WHITELIST, extra });
  const aSrc = fs.readFileSync(`${ROOT}/after/project/src/modules/xiyanglou.js`, 'utf8'), vSrc = fs.readFileSync(`${ROOT}/after/project/src/modules/vegetation.js`, 'utf8');
  const bSrc = fs.readFileSync(`${ROOT}/before/project/src/modules/xiyanglou.js`, 'utf8'), bvSrc = fs.readFileSync(`${ROOT}/before/project/src/modules/vegetation.js`, 'utf8');
  const guards = {
    'xy.cull': /\(engine\.registry\.xiyangVegCull \|\|= \{\}\)\.xianfashan = \{ rects, path, pathR: 1\.05 \}/.test(aSrc),
    'xy.rects': aSrc.includes('const rects = [-62, 52].map((gx) => [c[0] + gx, c[1], 4.1, 9.7]);'),
    'xy.path': aSrc.includes('a = t * 3.2 * Math.PI * 2 + Math.PI, r = 30 + (4.6 - 30) * t'),
    'veg.cull': vSrc.includes('const cull = engine.registry.xiyangVegCull?.xianfashan;'),
    'veg.filter': vSrc.includes('v.inst = v.inst.filter((it) => { if (hitRect(it.x, it.z) || hitPath(it.x, it.z)) { removed++; return false; } return true; });'),
    'before.noCull': !bSrc.includes('xiyangVegCull') && !bvSrc.includes('xiyangVegCull'),
  };
  xy.guards = guards;
  check('guards.source', Object.values(guards).every(Boolean), guards);
}

const failed = checks.filter((c) => !c.pass);
fs.writeFileSync(`${ROOT}/check.json`, JSON.stringify({ generated: new Date().toISOString(), pass: failed.length === 0, checks }, null, 2));
fs.writeFileSync(`${ROOT}/xyang.json`, JSON.stringify(xy, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} 断言通过${failed.length ? '；失败：' + failed.map((c) => c.id).join(', ') : ''}`);
if (failed.length) process.exitCode = 1;
