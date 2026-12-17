// V13.14 复核：嘉庆 9 处 qichun 景群加入 includeDated（默认 1790 隐藏）的分期决定。
//   - 登记录（frames JSON probe）：before 9 条 includeDated 决定／after 18 条（新增 9，全部 included=false）；绮春已建站名 after 不再含这 9 处，正觉寺两侧均在；
//   - 源清单白名单：仅 src/sites/changchun/qichun.js；
//   - 冻结同机重渲：绮春园审查机位 01/11/12 应可见变化（隐藏前后差异），并记录导览镜头 1–5、11 的像素差（不设断言：藏景会改变散布随机流）。
// 用法（仓库根目录）：node tools/v1314_check.mjs
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';

const ROOT = 'out/v1314';
const STAGES = ['before', 'after'];
const WHITELIST = ['src/sites/changchun/qichun.js'];
const HIDDEN9 = ['清夏斋', '蔚藻堂', '含晖楼', '鉴碧亭', '澄心堂', '湛清轩', '畅和堂', '招凉榭', '展诗应律'];
const NEWDEC = ['清夏斋（嘉庆方案）', '蔚藻堂（嘉庆方案）', '含晖楼（嘉庆方案）', '澄心堂（嘉庆方案）', '湛清轩（嘉庆方案）', '畅和堂（嘉庆方案）', '招凉榭（嘉庆方案）', '鉴碧亭', '展诗应律'];

const checks = [];
const check = (id, pass, detail) => { checks.push({ id, pass: !!pass, ...detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(detail)}`); };
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const res = { decisions: {}, qichun: {}, frozen: {}, guards: {} };

const pb = readJSON(`${ROOT}/before/frames/01.json`).probe;
const pa = readJSON(`${ROOT}/after/frames/01.json`).probe;
{
  const b = pb.decisions.map((d) => d.key).sort(), a = pa.decisions.map((d) => d.key).sort();
  const added = pa.decisions.filter((d) => !b.includes(d.key));
  const addedOk = added.length === 9 && NEWDEC.every((k) => added.some((d) => d.key === k)) && added.every((d) => d.included === false);
  const incZ = pa.decisions.find((d) => d.key === '正觉寺');
  check('decisions.diff', pb.decisions.length === 9 && pa.decisions.length === 18 && addedOk && incZ && incZ.included === true, { before: pb.decisions.length, after: pa.decisions.length, added: added.map((d) => `${d.key}@${d.from}:${d.included ? 'in' : 'hidden'}`), expect: '新增 9 条 includeDated 全部 included=false@1790（1796×7、1801 展诗应律、1811 鉴碧亭）；正觉寺 1773 仍 included' });
  res.decisions = { added: added.map((d) => ({ key: d.key, from: d.from, included: d.included })) };
  const inb = (n) => pb.qichunSites.includes(n), ina = (n) => pa.qichunSites.includes(n);
  const hidB = HIDDEN9.filter(inb), hidA = HIDDEN9.filter(ina);
  check('qichun.hiddenSites', hidA.length === 0 && hidB.length >= 6 && inb('正觉寺') && ina('正觉寺'), { beforeBuilt: hidB, afterBuilt: hidA, zhengjue: [inb('正觉寺'), ina('正觉寺')], beforeN: pb.qichunSites.length, afterN: pa.qichunSites.length, note: 'before 至少 6 处已建（条件景点招凉榭等或本就未建）；after 这 9 处全不建；正觉寺两阶段都在' });
  res.qichun = { beforeN: pb.qichunSites.length, afterN: pa.qichunSites.length, hidBefore: hidB };
}

// 源清单守卫 + 源码守卫
{
  const mb = readJSON(`${ROOT}/before/source-manifest.json`), ma = readJSON(`${ROOT}/after/source-manifest.json`);
  const changed = [...new Set([...Object.keys(mb), ...Object.keys(ma)])].filter((k) => mb[k] !== ma[k]).sort();
  const extra = changed.filter((k) => !WHITELIST.includes(k));
  check('manifest.whitelist', extra.length === 0 && changed.length === 1, { changed, whitelist: WHITELIST, extra });
  const a = fs.readFileSync(`${ROOT}/after/project/src/sites/changchun/qichun.js`, 'utf8');
  const b = fs.readFileSync(`${ROOT}/before/project/src/sites/changchun/qichun.js`, 'utf8');
  const g = {
    'q.hiddenList': a.includes("['qingxiazhai','weizaotang','hanhuilou'].includes(key)"),
    'q.hiddenExtra': a.includes("['chengxintang','zhanqingxuan','changhetang','zhaoliangxie'].includes(key)"),
    'q.jianbiting': a.includes("key === 'jianbiting' && !includeDated(engine, '鉴碧亭', 1811, 'refs/V1313.md#判读')"),
    'q.zhanshi': a.includes("key === 'zhanshi' && !includeDated(engine, def.name, 1801, 'refs/V1313.md#判读')"),
    'q.beforeClean': !b.includes('V13.14'),
  };
  res.guards = g;
  check('guards.source', Object.values(g).every(Boolean), g);
}

// 冻结同机重渲：view01（湛清轩）、view11（绮春园中北俯瞰）、view12（绮春园东部俯瞰）应变化；记录导览 1–5、11 像素差
{
  const keys = [{ key: 'view01', view: '01' }, { key: 'view11', view: '11' }, { key: 'view12', view: '12' }, ...[1, 2, 3, 4, 5, 11].map((k) => ({ key: 'shot' + k, shot: k }))];
  const fdir = `${ROOT}/frozen`; fs.mkdirSync(fdir, { recursive: true });
  for (const stage of STAGES) {
    if (stage === 'after') { const dst = `${ROOT}/after/project/frozen`; fs.mkdirSync(dst, { recursive: true }); for (const f of fs.readdirSync(fdir)) fs.copyFileSync(`${fdir}/${f}`, `${dst}/${f}`); }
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
        window.__pxUrl = async (url) => { const bmp = await createImageBitmap(await (await fetch(url)).blob()); const c = new OffscreenCanvas(1920, 1080); const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); return g.getImageData(0, 0, 1920, 1080).data; };
        window.__cmp = (A, B) => { let over = 0; for (let i = 0; i < A.length; i += 4) { const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); if (d > 12) over++; } return over; };
      });
      for (const k of keys) {
        const shot = k.shot ? null : readJSON(`${ROOT}/after/frames/${k.view}.json`).camera;
        if (stage === 'before') {
          const b64 = await page.evaluate(async (cfg) => { const s = cfg.shot ? window.__SHOTS.find((x) => x.id === cfg.shot) : cfg.cam; return await window.__renderShotObj(s, 16); }, { shot: k.shot || null, cam: shot });
          fs.writeFileSync(`${fdir}/${k.key}.png`, Buffer.from(b64.split(',')[1], 'base64'));
        } else {
          const r = await page.evaluate(async (cfg) => { const s = cfg.shot ? window.__SHOTS.find((x) => x.id === cfg.shot) : cfg.cam; const A = await window.__pxUrl('/frozen/' + cfg.key + '.png'); const B = await window.__pxUrl(await window.__renderShotObj(s, 16)); return window.__cmp(A, B); }, { shot: k.shot || null, cam: shot, key: k.key });
          res.frozen[k.key] = r;
          if (k.view) check(`fix.${k.key}`, r > 1000, { changedPx: r, note: '冻结调色同机重渲（16 spp）；绮春园审查机位应见 9 处景群隐藏' });
          else check(`regression.shot${k.shot}.recorded`, true, { changedPx: r, note: '仅记录：藏景改变植被散布随机流，导览镜头可能变化' });
          console.log('[after] frozen', k.key, r);
        }
      }
    } finally { await browser.close(); await server.close(); }
  }
}

const failed = checks.filter((c) => !c.pass);
fs.writeFileSync(`${ROOT}/check.json`, JSON.stringify({ generated: new Date().toISOString(), pass: failed.length === 0, checks }, null, 2));
fs.writeFileSync(`${ROOT}/resolution.json`, JSON.stringify(res, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} 断言通过${failed.length ? '；失败：' + failed.map((c) => c.id).join(', ') : ''}`);
if (failed.length) process.exitCode = 1;
