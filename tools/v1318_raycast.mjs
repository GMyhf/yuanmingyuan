// V13.18 灰瓦亮点诊断（二）：对亮点像素做射线拾取，定位命中的对象/材质；并尝试隐藏 ':close' 精模节点再渲一帧。
// 用法：node tools/v1318_raycast.mjs
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';

const ROOT = 'out/v1318/diag';
const PTS = [[716, 740], [716, 836], [786, 970], [668, 811], [723, 931], [735, 993], [784, 713], [696, 788], [724, 803], [670, 774], [737, 828]];
const CAM = { name: '灰瓦亮点A', close: true, pos: [-10, 18, 233], target: [0, 9, 218], fov: 37 };
const server = await startServer(0, path.resolve('out/v1317/after/project'));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 900000, args: [...gpuArgs(), '--no-sandbox', '--disable-gpu-watchdog', '--disable-background-timer-throttling', '--js-flags=--max-old-space-size=16384'], defaultViewport: { width: 1920, height: 1080 } });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack));
  await page.goto(`http://127.0.0.1:${server.port}/?mode=still&quality=high&w=1920&h=1080&shot=11&guide=0`, { waitUntil: 'load', timeout: 900000 });
  await page.waitForFunction('window.__READY || window.__RENDER_ERROR', { timeout: 900000 });
  const hits = await page.evaluate(async (cfg) => {
    const THREE = await import('three');
    const base = window.__SHOTS.find((s) => s.id === 11);
    const shot = { ...base, ...cfg.cam, id: 11 };
    window.engine.applyShot(shot);
    window.engine.camera.updateMatrixWorld(true);
    window.engine.scene.updateMatrixWorld(true);
    const rc = new THREE.Raycaster();
    const out = [];
    for (const [py, px] of cfg.pts) {
      const ndc = new THREE.Vector2((px + 0.5) / 1920 * 2 - 1, -((py + 0.5) / 1080 * 2 - 1));
      rc.setFromCamera(ndc, window.engine.camera);
      const hits = rc.intersectObjects(window.engine.scene.children, true).filter((h) => h.object.visible && (!h.object.parent || h.object.parent.visible));
      out.push(hits.slice(0, 4).map((h) => ({ d: +h.distance.toFixed(2), obj: h.object.name, mat: h.object.material?.name, inst: h.instanceId ?? null, pt: h.point.toArray().map((v) => +v.toFixed(2)) })));
    }
    return out;
  }, { cam: CAM, pts: PTS });
  console.log('raycast hits:');
  hits.forEach((h, i) => console.log(PTS[i], JSON.stringify(h)));
  fs.writeFileSync(`${ROOT}/raycast.json`, JSON.stringify({ pts: PTS, hits }, null, 2));
  // 隐藏 ':close' 精模节点后再渲一帧
  const b64 = await page.evaluate(async (cam) => {
    const base = window.__SHOTS.find((s) => s.id === 11);
    const shot = { ...base, ...cam, id: 11 };
    window.engine.applyShot(shot);
    const hidden = [];
    window.engine.scene.traverse((o) => { if (o.name && /:close$/.test(o.name) && o.visible) { o.visible = false; hidden.push(o); } });
    console.log('hidden :close nodes', hidden.length, hidden.slice(0, 5).map((o) => o.name));
    const img = await window.engine.renderStill(16);
    for (const o of hidden) o.visible = true;
    return img;
  }, CAM);
  fs.writeFileSync(`${ROOT}/A_no_close_nodes.png`, Buffer.from(b64.split(',')[1], 'base64'));
  // 列出所有可见的 tile-grey-close / tile-grey 网格（名称、顶点数、包围球）
  const info = await page.evaluate(async (cam) => {
    const base = window.__SHOTS.find((s) => s.id === 11);
    window.engine.applyShot({ ...base, ...cam, id: 11 });
    const out = [];
    window.engine.scene.traverse((o) => {
      if (o.isMesh && o.material && /^tile-grey/.test(o.material.name || '')) {
        const g = o.geometry; g.computeBoundingSphere?.();
        out.push({ obj: o.name, mat: o.material.name, verts: g.attributes.position?.count || 0, idx: g.index?.count || 0, r: g.boundingSphere ? +g.boundingSphere.radius.toFixed(1) : null, vis: o.visible });
      }
    });
    return out;
  }, CAM);
  fs.writeFileSync(`${ROOT}/tile_meshes.json`, JSON.stringify(info, null, 2));
  console.log('tile-grey meshes:', info.length);
  info.slice(0, 12).forEach((x) => console.log(JSON.stringify(x)));
} finally { await browser.close(); await server.close(); }
console.log('raycast diag done');
