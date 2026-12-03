// 交互帧率基准（perf r3）：无头 Chrome（GPU）里加载世界，按交互模式的渲染路径（renderInteractive，
// 每帧移动相机 → 重算级联、无累积）绕镜头目标环绕若干帧，报告帧时间。
//   node tools/fps.mjs --shot 1,3,11 --quality preview [--w 1672 --h 941] [--frames 90] [--params "..."]
// 结果打印并写 out/<--out 目录，默认 out/perf>/fps.json。
import puppeteer from 'puppeteer-core';
import { CHROME, gpuArgs } from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i]; if (!k.startsWith('--')) continue;
  const n = process.argv[i + 1]; if (n === undefined || n.startsWith('--')) args[k.slice(2)] = true; else { args[k.slice(2)] = n; i++; }
}
const W = Number(args.w || 1672), H = Number(args.h || 941);
const shots = String(args.shot || '1,3,11').split(',');
const frames = Number(args.frames || 90);
const outDir = path.resolve(ROOT, args.out || 'out/perf');
fs.mkdirSync(outDir, { recursive: true });

// GPU 锁：与 render.mjs 同一套槽位（out/.gpu.lock.N）。帧率要独占 GPU 才准：默认占满全部槽位（等别人渲染完）
const SLOTS = Number(process.env.GPU_SLOTS || 4);
const held = [];
async function lockAll() {
  const t0 = Date.now(); let warned = false;
  while (held.length < SLOTS) {
    for (let s = 0; s < SLOTS; s++) {
      const p = path.join(ROOT, 'out', '.gpu.lock.' + s);
      if (held.includes(p)) continue;
      try { const fd = fs.openSync(p, 'wx'); fs.writeSync(fd, JSON.stringify({ pid: process.pid, time: Date.now(), args: 'fps' })); fs.closeSync(fd); held.push(p); }
      catch (e) {
        if (e.code !== 'EEXIST') throw e;
        try { const info = JSON.parse(fs.readFileSync(p, 'utf8')); process.kill(info.pid, 0); if (Date.now() - fs.statSync(p).mtimeMs > 20 * 60e3) fs.rmSync(p, { force: true }); } catch { fs.rmSync(p, { force: true }); }
      }
    }
    if (held.length < SLOTS) {
      if (!warned) { console.log('[fps] waiting for exclusive GPU...'); warned = true; }
      if (Date.now() - t0 > 30 * 60e3) throw new Error('GPU lock timeout');
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}
const unlockAll = () => { for (const p of held) { try { const i = JSON.parse(fs.readFileSync(p, 'utf8')); if (i.pid === process.pid) fs.rmSync(p, { force: true }); } catch {} } };
process.on('exit', unlockAll);
const server = await startServer(0);
if (!args.shared) await lockAll();
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true, protocolTimeout: 1800 * 1000,
  args: [...gpuArgs(), '--enable-webgl', '--disable-gpu-watchdog', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--js-flags=--max-old-space-size=16384', '--no-sandbox'],
  defaultViewport: { width: Math.min(W, 1920), height: Math.min(H, 1080) },
});
try {
  const page = await browser.newPage();
  page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warn' || /\[main\]|\[terrain\] shot/.test(t)) console.log(`[page:${m.type()}] ${t}`); });
  page.on('pageerror', (e) => console.log('[page:error]', e.message));
  page.on('response', (r) => { if (r.status() === 404 && !/\/src\/modules\/\w+\.js$/.test(r.url())) console.log('[fps] 404', r.url()); });
  const qs = new URLSearchParams(args.params || '');
  qs.set('quality', args.quality || 'preview'); qs.set('w', String(W)); qs.set('h', String(H));
  qs.set('mode', args.interactive ? 'interactive' : 'bench'); qs.set('shot', shots[0]);
  if (args.interactive) { qs.delete('w'); qs.delete('h'); }
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${server.port}/index.html?${qs}`, { waitUntil: 'load', timeout: 1800 * 1000 });
  await page.waitForFunction('window.__READY === true || !!window.__RENDER_ERROR', { timeout: 1800 * 1000, polling: 250 });
  const err = await page.evaluate(() => window.__RENDER_ERROR || null);
  if (err) throw new Error(err);
  console.log(`[fps] world ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const res = [];
  if (args.interactive) {
    // 冒烟测试：真正的交互模式（OrbitControls + rAF 循环），用鼠标拖动环绕几秒，读 HUD
    await page.mouse.move(600, 400); await page.mouse.down();
    for (let k = 0; k < 60; k++) { await page.mouse.move(600 + k * 6, 400 + Math.sin(k / 6) * 30); await new Promise((r) => setTimeout(r, 30)); }
    const hudMoving = await page.evaluate(() => document.getElementById('hud')?.textContent);
    await page.mouse.up();
    await new Promise((r) => setTimeout(r, 3000));
    const hudStill = await page.evaluate(() => document.getElementById('hud')?.textContent);
    console.log('[fps] interactive HUD while orbiting:\n' + hudMoving + '\n[fps] after stop:\n' + hudStill);
    shots.length = 0;
  }
  for (const id of shots) {
    // 默认按交互模式的运动降级测（与 main.js startInteractive 一致）；--full 测不降级
    const r = await page.evaluate(async (id, n, d) => await window.__benchOrbit(id, n, 1.5, { degrade: d }), id, frames, !args.full);
    console.log(`[fps] shot ${id} ${r.quality} ${r.w}x${r.h}: ${r.fps} fps${r.cloudsOff ? ' (运动中关云)' : ''} (avg ${r.avgMs} ms, cpu ${r.cpuMs} ms, p50 ${r.p50}, p95 ${r.p95}), calls ${r.calls}, ${r.mTris} M tris`);
    res.push(r);
    if (args.breakdown) {
      // 拆分：冻结阴影；逐模块隐藏
      const variants = [{ label: 'noShadow', noShadow: true }, { label: 'refl/3', reflEvery: 3 }, { label: 'refl/3+noSh', reflEvery: 3, noShadow: true }];
      if (args.breakdown === 'short') variants.length = 3;
      if (args.breakdown === 'empty') {
        const mods = await page.evaluate(() => Object.keys(window.engine.moduleRoots || {}));
        variants.length = 0;
        variants.push({ label: 'empty', hide: mods, noShadow: true });
        variants.push({ label: 'empty+sh', hide: mods });
        variants.push({ label: 'empty-cloud', hide: mods, noShadow: true, noClouds: true });
        variants.push({ label: 'noClouds', noClouds: true });
        variants.push({ label: 'only water', hide: mods.filter((m) => m !== 'water'), noShadow: true });
        variants.push({ label: 'water+terr', hide: mods.filter((m) => m !== 'water' && m !== 'terrain'), noShadow: true });
        variants.push({ label: 'no water,veg', hide: ['water', 'vegetation'], noShadow: true });
        variants.push({ label: 'no water', hide: ['water'], noShadow: true });
      }
      const mods = await page.evaluate(() => Object.keys(window.engine.moduleRoots || {}));
      if (!['short', 'empty'].includes(args.breakdown)) for (const m of mods) variants.push({ label: '-' + m, hide: [m] });
      for (const v of variants) {
        const q = await page.evaluate(async (id, n, v) => await window.__benchOrbit(id, n, 1.5, v), id, Math.min(frames, 40), { degrade: !args.full, ...v });
        console.log(`[fps]   ${v.label.padEnd(12)} ${q.avgMs} ms (saves ${(r.avgMs - q.avgMs).toFixed(1)}), cpu ${q.cpuMs}`);
      }
    }
  }
  fs.writeFileSync(path.join(outDir, 'fps.json'), JSON.stringify(res, null, 1));
} finally {
  await Promise.race([browser.close().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  try { browser.process()?.kill('SIGKILL'); } catch {}
  await server.close();
}
