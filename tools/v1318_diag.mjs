// V13.18 灰瓦亮点诊断：同一机位（V13.8 灰瓦亮点A）不同开关下重渲，定位亮点的来源。
//   base       close:true（近景材质，setTiles 换 tile-grey-close）16 spp
//   noclose    close:false（原 tile-grey 材质）
//   notile     隐藏全部 tile-* 网格（看亮点后面是什么）
//   nosky      仅关天空（SKY 可见性），看是否透到天空
// 输出 out/v1318/diag/*.png 与 stats.json（逐图亮点统计：区域 luma 分位与 >190 像素数）。
// 用法：node tools/v1318_diag.mjs
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';

const ROOT = 'out/v1318/diag'; fs.mkdirSync(ROOT, { recursive: true });
const CAMS = {
  'A': { name: '灰瓦亮点A', close: true, pos: [-10, 18, 233], target: [0, 9, 218], fov: 37 },
  'B': { name: '灰瓦亮点B', close: true, pos: [-9.4, 18, 233], target: [0.6, 9, 218], fov: 37 },
};
const server = await startServer(0, path.resolve('out/v1317/after/project'));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 900000, args: [...gpuArgs(), '--no-sandbox', '--disable-gpu-watchdog', '--disable-background-timer-throttling', '--js-flags=--max-old-space-size=16384'], defaultViewport: { width: 1920, height: 1080 } });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack));
  await page.goto(`http://127.0.0.1:${server.port}/?mode=still&quality=high&w=1920&h=1080&shot=11&guide=0`, { waitUntil: 'load', timeout: 900000 });
  await page.waitForFunction('window.__READY || window.__RENDER_ERROR', { timeout: 900000 });
  await page.evaluate(async () => {
    const THREE = await import('three');
    window.__THREE = THREE;
    window.__render = async (cam, spp) => {
      const base = window.__SHOTS.find((s) => s.id === 11);
      const shot = { ...base, ...cam, id: 11 };
      return await window.__renderShotObj(shot, spp);
    };
    // 视觉切换：按材质名停用某组网格，重渲前再恢复
    window.__withHidden = async (pred, fn) => {
      const e = window.engine, hidden = [];
      e.scene.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.material && pred(o.material.name || '', o.name || '')) { if (o.visible) { o.visible = false; hidden.push(o); } } });
      try { return await fn(); } finally { for (const o of hidden) o.visible = true; }
    };
    window.__matScan = () => {
      const e = window.engine, m = {};
      e.scene.traverse((o) => { if (o.isMesh && o.material) { const n = o.material.name || '?'; m[n] = (m[n] || 0) + 1; } });
      return m;
    };
  });
  const mats = await page.evaluate(() => window.__matScan());
  const tileKeys = Object.keys(mats).filter((k) => /tile/.test(k));
  console.log('tile materials in scene:', tileKeys.map((k) => `${k}×${mats[k]}`).join(', '));
  fs.writeFileSync(`${ROOT}/materials.json`, JSON.stringify(mats, null, 2));
  const save = (name, b64) => fs.writeFileSync(`${ROOT}/${name}.png`, Buffer.from(b64.split(',')[1], 'base64'));
  // 1) base（close:true）
  let b64 = await page.evaluate(async (cam) => window.__render(cam, 16), CAMS.A);
  save('A_base', b64);
  // 2) close:false（原材质）
  b64 = await page.evaluate(async (cam) => window.__render({ ...cam, close: false }, 16), CAMS.A);
  save('A_noclose', b64);
  // 3) close:true + 隐藏全部 tile 网格
  b64 = await page.evaluate(async (cam) => window.__withHidden((mn) => /^tile/.test(mn), async () => window.__render(cam, 16)), CAMS.A);
  save('A_notile', b64);
  // 4) close:true + 隐藏 tile-grey-close（只藏近景布瓦材质）
  b64 = await page.evaluate(async (cam) => window.__withHidden((mn) => /^tile-grey/.test(mn), async () => window.__render(cam, 16)), CAMS.A);
  save('A_notilegrey', b64);
  // 5) 同机位 1 spp（运动单帧近似）与 16 spp 对比，检验亮点是否随采样数变化
  b64 = await page.evaluate(async (cam) => window.__render(cam, 1), CAMS.A);
  save('A_base_1spp', b64);
  // 6) 近距特写（同一屋顶，推近）：看清亮点形状
  const zoom = { name: '灰瓦近看', close: true, pos: [-3.5, 12.5, 226.5], target: [0.5, 10.2, 219.5], fov: 30 };
  b64 = await page.evaluate(async (cam) => window.__render(cam, 16), zoom);
  save('A_zoom_close', b64);
  b64 = await page.evaluate(async (cam) => window.__render({ ...cam, close: false }, 16), zoom);
  save('A_zoom_noclose', b64);
} finally { await browser.close(); await server.close(); }
console.log('diag done');
