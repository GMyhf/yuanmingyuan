// V13.17 复核：大水法花坛×观水法 1 m 重叠 A 闸小修（花坛南端局部 z 52→51，世界 z −554→−555）。
//   几何（直接 import 快照 src 的 builder 在 node 内构建）：before 草坪/石裙/花带南端与观水法石板北缘（−555）重叠 1.0 m，
//   after 齐平贴合（重叠 0、缝 0）；花坛区以外几何与观水法逐字节不变；源清单仅 src/xiyang/dashuifa.js 变。
//   冻结同机重渲（16 spp）：审查机位 01–03 与导览 9/18 可见变化；导览 8/10/17 回归像素一致（maxDiff ≤ 12，0 px 超 12）。
// 用法（仓库根目录）：node tools/v1317_check.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import puppeteer from 'puppeteer-core';
import { CHROME, gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';

const ROOT = 'out/v1317';
const STAGES = ['before', 'after'];
const WHITELIST = ['src/xiyang/dashuifa.js'];
const checks = [];
const check = (id, pass, detail) => { checks.push({ id, pass: !!pass, ...detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(detail)}`); };
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const res = { geometry: {}, frozen: {}, guards: {} };

// ---- 1. 几何：parterre 与观水法石板的空间关系（快照 src 在 node 中构建）
{
  const L = await import(`../${ROOT}/before/project/src/world/layout.js`);
  const Db = await import(`../${ROOT}/before/project/src/xiyang/dashuifa.js`);
  const Da = await import(`../${ROOT}/after/project/src/xiyang/dashuifa.js`);
  const c = L.XIYANGLOU.dashuifa.center, g = L.XIYANGLOU.guanshuifa.center;
  const rot = L.headingToRotY(L.XIYANGLOU.dashuifa.heading), grot = L.headingToRotY(L.XIYANGLOU.guanshuifa.heading);
  if (Math.abs(rot) > 1e-9) throw Error('dashuifa rotY 假设为 0（局部=世界偏移）不再成立');
  const build = (M) => {
    const r = M.buildDashuifa({ detail: 0.25 }), B = r.B;
    const ext = (k) => { const P = B.mbs[k].P.array; let zmax = -1e9; for (let i = 0; i < P.length; i += 3) { const x = P[i], z = P[i + 2]; if (Math.abs(x) >= 2.4 && Math.abs(x) <= 22.6 && z >= 25 && z <= 53.5) zmax = Math.max(zmax, z); } return zmax; };
    const edgeHedges = (B.inst.get('boxhedge')?.matrices || []).map((m) => +m.elements[14].toFixed(3)).filter((z) => z > 40).sort();
    return { r, B, lawn: ext('lawn'), skirt: ext('stone'), flower: ext('flower'), wlawn: c[1] + ext('lawn'), wskirt: c[1] + ext('stone'), wflower: c[1] + ext('flower'), edgeHedges };
  };
  const b = build(Db), a = build(Da);
  // 观水法石板（stone，局部 x ±16、z −12..8、y ≤ 0.01；heading 0 → rotY π → 世界 z = g[1] − z_local）
  const slab = (() => {
    const P = Db.buildGuanshuifa({ detail: 0.25 }).B.mbs.stone.P.array; let wz = 1e9;
    for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; if (Math.abs(x) <= 16.05 && z >= -12.05 && z <= 8.05 && y <= 0.05) wz = Math.min(wz, g[1] - z); }
    return { north: wz, z0: g[1] - 8, z1: g[1] + 12, x0: g[0] - 16, x1: g[0] + 16 };
  })();
  const blocks = [[c[0] - 22, c[0] - 3], [c[0] + 3, c[0] + 22]];
  const overlapArea = (zmax) => blocks.reduce((s, [x0, x1]) => s + Math.max(0, Math.min(x1, slab.x1) - Math.max(x0, slab.x0)) * Math.max(0, Math.min(zmax, slab.z1) - slab.z0), 0);
  const ovB = overlapArea(b.wlawn), ovA = overlapArea(a.wlawn);
  check('parterre.beforeOverlap', Math.abs(b.wlawn + 554) < 1e-6 && Math.abs(slab.north + 555) < 1e-6 && Math.abs(ovB - 26) < 1e-6, { beforeLawnSouth: +b.wlawn.toFixed(2), beforeSkirtSouth: +b.wskirt.toFixed(2), beforeFlowerSouth: +b.wflower.toFixed(2), slabNorth: slab.north, overlapDepth: +(b.wlawn - slab.north).toFixed(2), overlapAreaM2: ovB, note: 'before：草坪南端 −554 伸入观水法石板（北缘 −555）1 m，两花坛与石板 x 向各重 13 m → 26 m²' });
  check('parterre.afterAbut', Math.abs(a.wlawn + 555) < 1e-6 && Math.abs(a.wskirt + 555) < 1e-6 && Math.abs(a.wflower + 555.4) < 0.05 && ovA === 0 && Math.abs(slab.north - a.wlawn) < 1e-6, { afterLawnSouth: +a.wlawn.toFixed(2), afterSkirtSouth: +a.wskirt.toFixed(2), afterFlowerSouth: +a.wflower.toFixed(2), slabNorth: slab.north, overlapDepth: +(a.wlawn - slab.north).toFixed(2), overlapAreaM2: ovA, note: 'after：草坪与石裙南端 −555 与观水法石板北缘同线贴合（重叠 0、缝 0）；花带 −555.4 退到界线以北 0.4 m' });
  check('parterre.hedgeEdge', JSON.stringify(b.edgeHedges) === JSON.stringify([52, 52]) && JSON.stringify(a.edgeHedges) === JSON.stringify([51, 51]), { before: b.edgeHedges, after: a.edgeHedges, note: '两个花坛临观水法的黄杨边篱中心从局部 z=52 移到 51（厚 0.45：半厚 0.225 压在草坪、半厚探上石板台面，属边篱收口）' });
  res.geometry = { slab, before: { lawn: b.wlawn, skirt: b.wskirt, flower: +b.wflower.toFixed(2), overlapArea: ovB }, after: { lawn: a.wlawn, skirt: a.wskirt, flower: +a.wflower.toFixed(2), overlapArea: ovA }, edgeHedges: { before: b.edgeHedges, after: a.edgeHedges } };

  // ---- 2. 几何不变性：花坛区以外逐字节一致；观水法 builder 完全一致
  const bufEq = (x, y) => { const P = x.P.array, Q = y.P.array; if (P.length !== Q.length) return { len: [P.length, Q.length], diff: -1, out: true }; let diff = 0, out = 0; for (let i = 0; i < P.length; i += 3) { const d = P[i] !== Q[i] || P[i + 1] !== Q[i + 1] || P[i + 2] !== Q[i + 2]; if (d) { diff++; const lx = P[i], lz = P[i + 2]; if (!(Math.abs(lx) >= 2.4 && Math.abs(lx) <= 22.6 && lz >= 25 && lz <= 53.5)) out++; } } return { len: [P.length, Q.length], diff, out }; };
  const per = {};
  let okB = true, okO = true;
  const bKeys = Object.keys(b.B.mbs).sort(), aKeys = Object.keys(a.B.mbs).sort();
  if (JSON.stringify(bKeys) !== JSON.stringify(aKeys)) okB = false;
  for (const k of bKeys) { const r = bufEq(b.B.mbs[k], a.B.mbs[k]); per[k] = r; if (r.out) okO = false; if (k === 'marble' || k === 'carved' || k === 'rock' || k === 'bronze') { if (r.diff !== 0) okB = false; } }
  const instsEq = (X, Y) => { const ka = [...X.inst.keys()].sort(), kb = [...Y.inst.keys()].sort(); if (JSON.stringify(ka) !== JSON.stringify(kb)) return false; for (const k of ka) { const A = X.inst.get(k).matrices, B = Y.inst.get(k).matrices; if (A.length !== B.length) return false; if (k === 'boxhedge') continue; for (let i = 0; i < A.length; i++) if (JSON.stringify(A[i].elements) !== JSON.stringify(B[i].elements)) return false; } return true; };
  const restEq = JSON.stringify([b.r.jets, b.r.pools, b.r.deer, b.r.hound, b.r.bbox]) === JSON.stringify([a.r.jets, a.r.pools, a.r.deer, a.r.hound, a.r.bbox]);
  check('geometry.scope', okB && okO && instsEq(b.B, a.B) && restEq && per.lawn.diff > 0 && per.stone.diff > 0 && per.flower.diff > 0, { perMaterial: per, instOtherEqual: instsEq(b.B, a.B), jetsPoolsDeerEqual: restEq, note: 'dashuifa：marble/carved/rock/bronze 缓冲零差异；lawn/stone/flower 差异顶点全部落在两花坛区（|x| 2.4–22.6、z 25–53.5）；非 boxhedge 实例与 jets/pools/deer/hound/bbox 全等' });
  check('guanshuifa.unchanged', shaSync(Db.buildGuanshuifa({ detail: 0.25 })) === shaSync(Da.buildGuanshuifa({ detail: 0.25 })), { note: '观水法 builder 在 before/after 两快照中构建结果逐字节一致（本轮未动观水法）' });
}

function shaSync(r) { const h = crypto.createHash('sha256'); for (const k of Object.keys(r.B.mbs).sort()) h.update(Buffer.from(r.B.mbs[k].P.array.buffer, r.B.mbs[k].P.array.byteOffset, r.B.mbs[k].P.array.byteLength)); for (const [k, e] of [...r.B.inst.entries()].sort((x, y) => x[0] < y[0] ? -1 : 1)) for (const m of e.matrices) h.update(Buffer.from(new Float32Array(m.elements).buffer)); return h.digest('hex'); }

// ---- 3. 源清单守卫 + 源码守卫
{
  const mb = readJSON(`${ROOT}/before/source-manifest.json`), ma = readJSON(`${ROOT}/after/source-manifest.json`);
  const changed = [...new Set([...Object.keys(mb), ...Object.keys(ma)])].filter((k) => mb[k] !== ma[k]).sort();
  const extra = changed.filter((k) => !WHITELIST.includes(k));
  check('manifest.whitelist', extra.length === 0 && changed.length === 1, { changed, whitelist: WHITELIST, extra });
  const a = fs.readFileSync(`${ROOT}/after/project/src/xiyang/dashuifa.js`, 'utf8');
  const b = fs.readFileSync(`${ROOT}/before/project/src/xiyang/dashuifa.js`, 'utf8');
  const g = {
    'before52': b.includes(', 26, s > 0 ? 22 : -3.0, 52, 0, d, s);') || b.includes('26, s > 0 ? 22 : -3.0, 52, 0, d, s);'),
    'after51': a.includes('26, s > 0 ? 22 : -3.0, 51, 0, d, s);'),
    'comment': a.includes('V13.17'),
    'beforeClean': !b.includes('V13.17'),
  };
  res.guards = g;
  check('guards.source', Object.values(g).every(Boolean), g);
}

// ---- 4. 冻结同机重渲（两阶段各起浏览器，固定调色 16 spp）：审查机位 01–03 + 导览 9/18（应变化）；导览 8/10/17（回归一致）
{
  const VIEWS = ['01', '02', '03'], CHANGED_TOURS = [9, 18], SAME_TOURS = [8, 10, 17];
  const keys = [
    ...VIEWS.map((v) => ({ key: 'view' + v, view: v })),
    ...CHANGED_TOURS.map((t) => ({ key: 'tour' + t, tour: t, changed: true })),
    ...SAME_TOURS.map((t) => ({ key: 'tour' + t, tour: t })),
  ];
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
        window.__cmp = (A, B) => { let max = 0, over = 0; for (let i = 0; i < A.length; i += 4) { const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); if (d > max) max = d; if (d > 12) over++; } return { maxDiff: max, over12: over }; };
      });
      for (const k of keys) {
        const cam = k.tour ? null : readJSON(`${ROOT}/after/frames/${k.view}.json`).camera;
        if (stage === 'before') {
          const b64 = await page.evaluate(async (cfg) => { const s = cfg.tour ? window.__SHOTS.find((x) => x.id === cfg.tour) : cfg.cam; return await window.__renderShotObj(s, 16); }, { tour: k.tour || null, cam });
          fs.writeFileSync(`${fdir}/${k.key}.png`, Buffer.from(b64.split(',')[1], 'base64'));
          console.log('[before] frozen', k.key);
        } else {
          const r = await page.evaluate(async (cfg) => { const s = cfg.tour ? window.__SHOTS.find((x) => x.id === cfg.tour) : cfg.cam; const A = await window.__pxUrl('/frozen/' + cfg.key + '.png'); const B = await window.__pxUrl(await window.__renderShotObj(s, 16)); return window.__cmp(A, B); }, { tour: k.tour || null, cam, key: k.key });
          res.frozen[k.key] = r;
          if (k.view) check(`fix.${k.key}`, r.over12 > 1000, { ...r, note: '冻结调色同机重渲；花坛裁 1 m 后应可见变化（花带纹样随比例重排）' });
          else if (k.changed) check(`changed.tour${k.tour}`, r.over12 > 0, { ...r, note: '记录：大水法正面/石作近景可见花坛南缘变化' });
          else check(`regression.tour${k.tour}`, r.maxDiff <= 12 && r.over12 === 0, { ...r, note: '回归：不涉及花坛的导览机位应像素一致' });
          console.log('[after] frozen', k.key, JSON.stringify(r));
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
