// V13.10 复核：九州与福海同标准核验（模型零改动审查轮，before-only）。
//   - 登记量（frames JSON 的 probe）：中轴抱厦开间、方壶三跑出阶、8 座桥、18 处接坡、九州水池；
//   - 地形（layout + heightfield，纯 JS）：后湖／前湖／福海为水面，九岛／蓬岛三岛／方壶为陆地，方壶水湾为水面；
//   - 源清单守卫：快照 src 与当前仓库 src 逐文件 SHA-256 一致（审查未改模型）。
// 用法（仓库根目录）：node tools/v1310_check.mjs
// 产出：out/v1310/check.json、out/v1310/jf.json；任一断言失败时最后以非零码退出。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = 'out/v1310';
const checks = [];
const check = (id, pass, detail) => { checks.push({ id, pass: !!pass, ...detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(detail)}`); };
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

const views = readJSON(`${ROOT}/before/views.json`);
const fr = readJSON(`${ROOT}/before/frames/01.json`);
const p = fr.probe;
const jf = { axis: p.axis, flights: p.flights, ponds: p.ponds, nVeg: p.nVeg, bridges: { n: p.ringCrossings.length }, approaches: { n: p.approaches.length, maxStep: null }, water: {}, land: {}, guards: {} };

check('worker.v1310', fr.worker === 'v1310' && views.length === 28, { worker: fr.worker, views: views.length, note: '27 个审查机位 + tour11（全园鸟瞰）' });

// ---- 1. 登记量
check('axis.jiuzhou', p.axis && p.axis.hallBays === 7 && p.axis.rearBays === 3 && Number.isFinite(p.axis.backEdge), { axis: p.axis, note: '九州清晏殿七间 + 三间后抱厦（V13.4/V13.8 形制）；backEdge 为抱厦后缘（相对景区局部原点 z）' });
const fl = p.flights || [];
check('flights.fanghu', fl.length === 3 && Math.abs(fl[1][0]) < 1e-9 && Math.abs(fl[0][0] + fl[2][0]) < 1e-9 && Math.abs(fl[0][1] - fl[2][1]) < 1e-9 && fl.every(([, w]) => w > 0), { flights: fl, note: '方壶中亭南面三跑出阶（[x, 宽]：侧—中—侧，对称）' });
check('ponds.jiuzhou', p.ponds === 1, { ponds: p.ponds, note: '九州清晏院内水池数' });

// ---- 2. 桥与接坡（几何对照 heightfield）
const { heightAt, waterSDF } = await import(`../${ROOT}/before/project/src/world/heightfield.js`);
const L = await import(`../${ROOT}/before/project/src/world/layout.js`);
{
  let wmin = 1e9, hmin = 1e9, hmax = -1e9, dmin = 1e9, dmax = -1e9;
  for (const b of p.ringCrossings) for (const e of b.ends) { const w = waterSDF(e[0], e[1]), h = heightAt(e[0], e[1]); wmin = Math.min(wmin, w); hmin = Math.min(hmin, h); hmax = Math.max(hmax, h); }
  for (const b of p.ringCrossings) { dmin = Math.min(dmin, b.deck); dmax = Math.max(dmax, b.deck); }
  jf.bridges = { n: p.ringCrossings.length, endsWaterMin: +wmin.toFixed(2), endsHeight: [+hmin.toFixed(2), +hmax.toFixed(2)], deck: [+dmin.toFixed(2), +dmax.toFixed(2)] };
  check('bridges.ring', p.ringCrossings.length === 8 && wmin >= 1.5 && hmin >= 1.0 && hmax <= 1.5 && dmin >= 0.9 && dmax <= 1.7, { ...jf.bridges, expect: '8 座桥（5 岛际 + 西汊 + 前湖东西桥）；16 个桥端均在岸上（waterSDF ≥ 1.5，高 1.0–1.5 m），桥面 0.9–1.7 m' });
  let smax = 0, swmin = 1e9, shmin = 1e9;
  for (const a of p.approaches) { smax = Math.max(smax, a.step); swmin = Math.min(swmin, waterSDF(a.start[0], a.start[1])); shmin = Math.min(shmin, heightAt(a.start[0], a.start[1])); }
  jf.approaches = { n: p.approaches.length, maxStep: +smax.toFixed(4), startWaterMin: +swmin.toFixed(2), startHeightMin: +shmin.toFixed(2), names: p.approaches.map((a) => a.name) };
  check('approaches', p.approaches.length === 18 && smax <= 0.14 && swmin >= 1.5 && shmin >= 0.3, { n: jf.approaches.n, maxStep: jf.approaches.maxStep, startWaterMin: jf.approaches.startWaterMin, startHeightMin: jf.approaches.startHeightMin, expect: '18 处接坡（10 岛际 + 西汊 2 + 前湖 4 + 鉴碧亭 2）；相邻级差 ≤ 0.14 m；起点在岸上（waterSDF ≥ 1.5）' });
}

// ---- 3. 水系与陆岛（layout 锚点 + heightfield）
{
  const water = [['后湖心', 0, 0], ['前湖', 0, 300], ['方壶水湾', 900, -365], ['福海心', 700, -60], ['福海东', 940, -60], ['福海北', 820, -190], ['福海南', 820, 70]];
  const land = [...L.NINE_ISLANDS.map((s) => [s.name, s.center[0], s.center[1]]), ['蓬岛大岛', 820, -60], ['蓬岛西岛', 762, -126], ['蓬岛东岛', 890, -44], ['方壶半岛', 900, -430]];
  let wmax = -1e9, lmin = 1e9;
  for (const [n, x, z] of water) { const w = waterSDF(x, z); wmax = Math.max(wmax, w); jf.water[n] = +w.toFixed(1); }
  for (const [n, x, z] of land) { const w = waterSDF(x, z); lmin = Math.min(lmin, w); jf.land[n] = +w.toFixed(1); }
  check('water.bodies', wmax < 0, { maxWaterSDF: +wmax.toFixed(1), points: jf.water, expect: '后湖心、前湖、方壶水湾、福海四向采样点均为水面（waterSDF < 0）' });
  check('land.islands', lmin >= 10, { minLandSDF: +lmin.toFixed(1), points: jf.land, expect: '九岛 + 蓬岛三岛 + 方壶半岛锚点均在陆地上（waterSDF ≥ 10）' });
  const zx = [L.DAGONGMEN.center, L.ZHENGDA_GUANGMING.center, L.JIUZHOU_QINGYAN.center, L.SHANGXIA_TIANGUANG.center, L.HOUHU.center].map((c) => c[0]);
  check('axis.central', zx.every((x) => Math.abs(x) < 1e-9), { x: zx, order: ['大宫门', '正大光明', '九州清晏', '上下天光', '后湖'], note: '南北中轴各锚点 x=0（前湖另见 layout (0,300) 水面采样）' });
}

// ---- 4. 源清单守卫：快照 src 与当前仓库 src 一致（审查轮未改模型）
{
  const man = readJSON(`${ROOT}/before/source-manifest.json`);
  let bad = 0, n = 0;
  for (const [k, h] of Object.entries(man)) { n++; if (!fs.existsSync(k) || sha(k) !== h) bad++; }
  const cur = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (f.endsWith('.js')) cur.push(f); } }; walk('src');
  const extra = cur.filter((f) => !(f in man));
  jf.guards = { files: n, bad, extra };
  check('manifest.snapshotIsCurrent', bad === 0 && extra.length === 0 && n === cur.length, { ...jf.guards, note: 'before 快照的 src 与当前仓库 src 逐文件 SHA-256 一致：本轮审查未改模型（无 A 闸修正，不跑 after）' });
}

const failed = checks.filter((c) => !c.pass);
fs.writeFileSync(`${ROOT}/check.json`, JSON.stringify({ generated: new Date().toISOString(), pass: failed.length === 0, checks }, null, 2));
fs.writeFileSync(`${ROOT}/jf.json`, JSON.stringify(jf, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} 断言通过${failed.length ? '；失败：' + failed.map((c) => c.id).join(', ') : ''}`);
if (failed.length) process.exitCode = 1;
