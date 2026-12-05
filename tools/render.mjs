// Headless GPU render harness.
//
// Examples:
//   node tools/render.mjs --shot 3                       → out/shot3.png (+ out/shot3_cmp.png side-by-side with refs/ref3.png)
//   node tools/render.mjs --shot 1,2,3,4,5,6,7,8,9 --quality high --spp 16
//   node tools/render.mjs --test temple --view 0 --out out/test_temple.png
//   node tools/render.mjs --shot 5 --params "debug=normals&sunEl=25"
//
// Options:
//   --shot <ids>      comma list of shot ids (see src/world/shots.js), or "all"（鸟瞰 1–11）、
//                     "close"（近景 12–20，CLOSE_SHOTS）、"every"（1–20，ALL_SHOTS）
//   --test <module>   render a module in isolation (src/modules/<module>.js) inside the neutral test scene
//   --view <n>        which test view (module's export testViews[n])
//   --quality <q>     preview | high | ultra   (default: preview)
//   --spp <n>         accumulated samples per pixel (default from quality)
//   --w --h           output size (default 1672x941 = reference size)
//   --out <file>      output png path (single shot/test only)
//   --params <qs>     extra URL query params passed to the page
//   --nocompare       skip writing the side-by-side comparison image
//   --timeout <sec>   page timeout (default 900)
//   --profile         每个镜头渲染后按模块剖析三角形 / draw call（主通道与阴影分开），写 perfN.json；
//                     --profile light 只给总数和 CPU 估算的重网格，不逐模块隐藏重渲；--time-spp <n> 计时用的样本数（默认 4）
//   --cache-used [文件]  导出本页用到的烘焙名（generated/*.bin），默认 out/cache-used.json
//   --ab <开关,...>   页内 A/B：正常出图后关掉这些开关（src/test/perf.js AB_TOGGLES）再出 shotN_A.png
//
// A GPU lock (out/.gpu.lock) serialises renders across concurrent processes/agents.
import puppeteer from 'puppeteer-core';
import { CHROME, gpuArgs } from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'out');
fs.mkdirSync(OUT, { recursive: true });

function parseArgs(argv) {
  const a = {};
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (!k.startsWith('--')) continue;
    const key = k.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) a[key] = true;
    else { a[key] = next; i++; }
  }
  return a;
}
const args = parseArgs(process.argv);
const quality = args.quality || 'preview';
const W = Number(args.w || 1672), H = Number(args.h || 941);
const timeoutMs = Number(args.timeout || 900) * 1000;



// ---------------------------------------------------------------- GPU lock
const LOCK_SLOTS = Number(process.env.GPU_SLOTS || 4);
let LOCK = path.join(OUT, '.gpu.lock.0');
const LOCK_STALE_MS = 20 * 60 * 1000;
async function acquireLock() {
  const t0 = Date.now();
  let warned = false;
  for (;;) {
    let gotIt = false;
    for (let s = 0; s < LOCK_SLOTS && !gotIt; s++) {
      const p = path.join(OUT, '.gpu.lock.' + s);
      try {
        const fd = fs.openSync(p, 'wx');
        fs.writeSync(fd, JSON.stringify({ pid: process.pid, time: Date.now(), args: process.argv.slice(2).join(' ') }));
        fs.closeSync(fd);
        LOCK = p; gotIt = true;
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        try {
          const st = fs.statSync(p);
          let pidAlive = true;
          try { const info = JSON.parse(fs.readFileSync(p, 'utf8')); process.kill(info.pid, 0); } catch { pidAlive = false; }
          if (!pidAlive || Date.now() - st.mtimeMs > LOCK_STALE_MS) fs.rmSync(p, { force: true });
        } catch { /* raced */ }
      }
    }
    if (gotIt) return;
    {
      if (!warned) { console.log('[render] waiting for GPU lock...'); warned = true; }
      if (Date.now() - t0 > 60 * 60 * 1000) throw new Error('GPU lock wait timeout');
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}
function releaseLock() {
  try {
    const info = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
    if (info.pid === process.pid) fs.rmSync(LOCK, { force: true });
  } catch { /* ignore */ }
}
process.on('exit', releaseLock);
process.on('SIGINT', () => { releaseLock(); process.exit(130); });

// ---------------------------------------------------------------- compare image
// macOS 的图形会话 / launchd 里 PATH 可能没有 Homebrew
const FFMPEG = process.env.FFMPEG || ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'].find((p) => fs.existsSync(p)) || 'ffmpeg';
function writeCompare(refPng, renderPng, outPng) {
  if (!fs.existsSync(refPng)) return;
  try {
    execFileSync(FFMPEG, ['-loglevel', 'error', '-y', '-i', refPng, '-i', renderPng, '-filter_complex',
      '[0]scale=-2:540[a];[1]scale=-2:540[b];[a][b]hstack', outPng]);
  } catch (e) { console.log('[render] compare failed', e.message); }
}

// ---------------------------------------------------------------- main
async function main() {
  const server = await startServer(0);
  await acquireLock();
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    protocolTimeout: timeoutMs,
    args: [
      ...gpuArgs(), '--enable-webgl',
      '--disable-gpu-watchdog', '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--js-flags=--max-old-space-size=16384', '--no-sandbox',
      `--window-size=${Math.min(W, 1920)},${Math.min(H, 1080)}`,
    ],
    defaultViewport: { width: Math.min(W, 1920), height: Math.min(H, 1080) },
  });
  const t0 = Date.now();
  try {
    const page = await browser.newPage();
    page.on('console', (m) => {
      const t = m.text();
      if (t.includes('[vite]')) return;
      // 尚未实现的模块（MODULE_ORDER 中的占位）会 404：不打印
      if (t.includes('Failed to load resource: the server responded with a status of 404') || / module \w+: not present/.test(t)) return;
      console.log(`[page:${m.type()}] ${t}`);
    });
    page.on('pageerror', (e) => console.log('[page:error]', e.message, e.stack || ''));
    page.on('requestfailed', (r) => { if (!/\/src\/modules\/\w+\.js$/.test(r.url())) console.log('[page:reqfail]', r.url(), r.failure()?.errorText); });

    const qs = new URLSearchParams(args.params || '');
    qs.set('quality', quality);
    qs.set('w', String(W)); qs.set('h', String(H));
    qs.set('mode', 'still');
    if (args.spp) qs.set('spp', String(args.spp));

    let jobs = [];
    if (args.test) {
      qs.set('test', args.test);
      if (args.view !== undefined) qs.set('view', String(args.view));
      const out = args.out ? path.resolve(args.out) : path.join(OUT, `test_${args.test}${args.view !== undefined ? '_v' + args.view : ''}.png`);
      jobs.push({ kind: 'test', out });
    } else {
      let ids = String(args.shot || '1');
      // perf r8：all = 鸟瞰 1–11（SHOTS），close = 近景 12 起（CLOSE_SHOTS，r9 起含 20），every = 全部（ALL_SHOTS）
      const SET = { all: 'SHOTS', close: 'CLOSE_SHOTS', every: 'ALL_SHOTS' }[ids];
      if (SET) ids = (await import('../src/world/shots.js'))[SET].map((s) => s.id).join(',');
      // 多个镜头时 --out 视为目录（如 --out out/director → out/director/shot3.png），避免多个代理互相覆盖
      const multi = ids.includes(',') || (typeof args.out === 'string' && !/\.png$/i.test(args.out)); // --out 不以 .png 结尾也按目录
      const outDir = args.out && multi ? path.resolve(args.out.endsWith('.png') ? path.dirname(args.out) : args.out) : OUT;
      if (multi) fs.mkdirSync(outDir, { recursive: true });
      for (const id of ids.split(',')) {
        const out = args.out && !multi ? path.resolve(args.out) : path.join(outDir, `shot${id}.png`);
        jobs.push({ kind: 'shot', id, out });
      }
      qs.set('shot', jobs[0].id);
    }

    const url = `http://127.0.0.1:${server.port}/index.html?${qs.toString()}`;
    console.log('[render] loading', url);
    await page.goto(url, { waitUntil: 'load', timeout: timeoutMs });
    await page.waitForFunction('window.__READY === true || !!window.__RENDER_ERROR', { timeout: timeoutMs, polling: 250 });
    const err0 = await page.evaluate(() => window.__RENDER_ERROR || null);
    if (err0) throw new Error('page error: ' + err0);
    const gpu = await page.evaluate(() => window.__GPU_INFO || '?');
    console.log('[render] GPU:', gpu, `| build ${((Date.now() - t0) / 1000).toFixed(1)}s`);

    for (const job of jobs) {
      const t1 = Date.now();
      const dataUrl = await page.evaluate(async (job) => {
        if (job.kind === 'shot') return await window.__renderShot(job.id);
        return await window.__renderTest();
      }, job);
      if (!dataUrl || !dataUrl.startsWith('data:image/png')) throw new Error('no image returned for ' + JSON.stringify(job));
      fs.mkdirSync(path.dirname(job.out), { recursive: true });
      fs.writeFileSync(job.out, Buffer.from(dataUrl.split(',')[1], 'base64'));
      console.log(`[render] wrote ${path.relative(ROOT, job.out)} in ${((Date.now() - t1) / 1000).toFixed(1)}s`);
      if (job.kind === 'shot' && args.ab) {
        // 页内 A/B：关掉开关再渲一张 shotN_A.png（见 src/test/perf.js AB_TOGGLES），然后恢复
        const urlA = await page.evaluate(async (id, n) => { window.__abSet(n, false); try { return await window.__renderShot(id); } finally { window.__abSet(n, true); } }, job.id, String(args.ab));
        const outA = job.out.replace(/\.png$/i, '_A.png');
        fs.writeFileSync(outA, Buffer.from(urlA.split(',')[1], 'base64'));
        console.log(`[render] A/B: wrote ${path.relative(ROOT, outA)} (${args.ab} off)`);
        await page.evaluate(async (id) => await window.__renderShot(id), job.id);
      }
      if (job.kind === 'shot' && args.profile) {
        // 按模块剖析三角形 / draw call（src/test/perf.js），写 perfN.json 到输出目录
        const prof = await page.evaluate(async (id, pm, ts) => await window.__perf(id, { perModule: pm, timeSpp: ts }), job.id, args.profile !== 'light', Number(args['time-spp'] || 4));
        const pf = path.join(path.dirname(job.out), `perf${job.id}.json`);
        fs.writeFileSync(pf, JSON.stringify(prof, null, 1));
        console.log(`[perf] shot ${job.id} ${prof.quality}: ${prof.msPerSample} ms/sample, calls ${prof.calls} (main ${prof.mainCalls}), ` +
          `${prof.mTris} M tris (main ${prof.mainMTris} M, shadow ${prof.shadowMTris} M = ${prof.cascadeMTris?.join(' + ')} by cascade, widths ${prof.cascadeWidths?.join('/')} m` +
          `; occlusion skipped ${prof.occSkippedMTris ?? 0} M in ${prof.occ?.skipped ?? 0} draws (first sample ${prof.firstMTris} M)` +
          `, reflection ${prof.reflMTris} M ×${prof.reflPasses} pass (skipped ${prof.reflSkipped ?? 0}, area ${prof.reflArea ?? '?'}), ${prof.reflCalls} calls)`);
        for (const m of prof.modules) console.log(`[perf]   ${m.module.padEnd(11)} ${String(m.mTris).padStart(7)} M (main ${String(m.mainMTris).padStart(6)} M, refl ${String(m.reflMTris ?? 0).padStart(6)} M)  calls ${m.calls} (main ${m.mainCalls})`);
        for (const t of prof.top.slice(0, 15)) console.log(`[perf]   top ${t.module.padEnd(11)} ${String(t.mTris).padStart(7)} M  ×${t.calls}  ${t.key}`);
        if (prof.shadowByModule) console.log('[perf]   shadow by module ' + Object.entries(prof.shadowByModule).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
        if (prof.shadowVegLod) console.log('[perf]   shadow veg by LOD×cascade ' + Object.entries(prof.shadowVegLod).sort().map(([k, v]) => `${k} [${v.join(' ')}]`).join(', '));
        if (prof.reflByModule && prof.reflMTris > 0) console.log('[perf]   reflection by module ' + Object.entries(prof.reflByModule).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
        for (const t of (prof.reflTop || []).slice(0, 10)) console.log(`[perf]   refl ${String(t.mTris).padStart(7)} M ×${t.objs}  ${t.key}`);
        for (const t of (prof.shadowTop || []).slice(0, 15)) console.log(`[perf]   shadow ${String(t.mTris).padStart(7)} M  [${t.byCascade.join(' ')}] ×${t.objs}  ${t.key}`);
      }
      if (job.kind === 'shot' && !args.nocompare) {
        const cmp = job.out.replace(/\.png$/i, '_cmp.png');
        writeCompare(path.join(ROOT, 'refs', `ref${job.id}.png`), job.out, cmp);
        if (fs.existsSync(cmp)) console.log(`[render] compare ${path.relative(ROOT, cmp)}`);
      }
    }
    if (args['cache-used']) {
      // 本页通过 loadOrBuild 请求过的烘焙文件名（清理 generated/ 前核对"当前在用"）
      const used = await page.evaluate(() => [...new Set(window.__CACHE_USED || [])].sort());
      const f = path.resolve(typeof args['cache-used'] === 'string' ? args['cache-used'] : path.join(OUT, 'cache-used.json'));
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, JSON.stringify(used, null, 1));
      console.log(`[render] cache used: ${used.length} names → ${path.relative(ROOT, f)}`);
    }
    const stats = await page.evaluate(() => window.__STATS || null);
    if (stats) console.log('[render] stats', JSON.stringify(stats));
  } finally {
    const tc = Date.now();
    await Promise.race([browser.close().catch(() => {}), new Promise((res) => setTimeout(res, 1500))]);
    try { browser.process()?.kill('SIGKILL'); } catch {}
    console.log('[render] browser closed in', ((Date.now() - tc) / 1000).toFixed(1) + 's');
    await server.close();
    releaseLock();
    console.log(`[render] total ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  }
}

main().catch((e) => { console.error('[render] FAILED:', e.message); releaseLock(); process.exit(1); });
