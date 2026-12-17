// V13.15 复核：三园总图与水路配准（before-only 审查轮，模型零改动）。
//   园界（SOUTHWEST 斜段 300–320 m、墙内偏 2.5 m、沿墙 waterSDF ≥ 1.5、分区互斥、正觉寺/前庭在园界外）；
//   轴线（南北中轴 x=0；西洋楼三轴 x=1712；长春园含经堂区 x=1690）；桥与接坡（8 桥 16 端在岸且桥中跨水，18 接坡级差 ≤0.14 m）；
//   可游览路线（大宫门→正大光明殿前陆段全在台地、无水、地形 1.2 m；九岛与蓬岛锚点陆地、后湖心/前湖水面）；
//   源清单守卫（快照 src 与仓库一致：审查未改模型）。
// 用法（仓库根目录）：node tools/v1315_check.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = 'out/v1315';
const checks = [];
const check = (id, pass, detail) => { checks.push({ id, pass: !!pass, ...detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(detail)}`); };
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

const B = await import(`../${ROOT}/before/project/src/world/boundary.js`);
const H = await import(`../${ROOT}/before/project/src/world/heightfield.js`);
const L = await import(`../${ROOT}/before/project/src/world/layout.js`);
const views = readJSON(`${ROOT}/before/views.json`);
const fr = readJSON(`${ROOT}/before/frames/01.json`);
const p = fr.probe;
const globe = { boundary: {}, axis: {}, bridges: {}, routes: {}, probes: {} };

check('worker.v1315', fr.worker === 'v1315' && views.length === 7, { worker: fr.worker, views: views.length, note: '6 个总图审查机位 + tour11' });

// ---- 1. 园界与墙（同 V13.8 断言口径）
{
  const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const leg = len(B.SOUTHWEST[0], B.SOUTHWEST[1]);
  check('boundary.southwestLeg', leg > 300 && leg < 320, { leg: +leg.toFixed(3), expect: '(300,320)' });
  let insetErr = 0;
  for (const [i, a] of B.WALL_CORNERS.entries()) {
    const b = B.WALL_CORNERS[(i + 1) % B.WALL_CORNERS.length], u = B.OUTLINE[i], v = B.OUTLINE[(i + 1) % B.OUTLINE.length];
    for (const c of [a, b]) insetErr = Math.max(insetErr, Math.abs(((v[0] - u[0]) * (c[1] - u[1]) - (v[1] - u[1]) * (c[0] - u[0])) / len(u, v) - B.WALL_INSET));
  }
  check('boundary.wallInset', insetErr < 1e-6, { inset: B.WALL_INSET, maxErr: insetErr, corners: B.WALL_CORNERS.length });
  let samples = 0, wet = 0;
  for (const [i, a] of B.WALL_CORNERS.entries()) {
    const b = B.WALL_CORNERS[(i + 1) % B.WALL_CORNERS.length], n = Math.ceil(len(a, b));
    for (let j = 0; j <= n; j++) { const k = j / n; samples++; if (H.waterSDF(a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])) < 1.5) wet++; }
  }
  check('boundary.wallDry', wet === 0, { samples, wetSamples: wet, step: '≈1 m，全部墙段' });
  let zoneSamples = 0, zoneBad = 0;
  for (let z = -850.25; z <= 1230; z += 3) for (let x = -725.25; x <= 2250; x += 3) {
    const zone = Object.values(B.GARDENS).filter((g) => H.sdPolygon(x, z, g.poly) < 0);
    if (!(zone.length <= 1 && (H.gardenSD(x, z) < 0) === (zone.length === 1))) zoneBad++;
    zoneSamples++;
  }
  check('boundary.zonesExclusive', zoneBad === 0, { zoneSamples, zoneBad });
  const sdz = H.gardenSD(1322, 1105.5), sdf = H.gardenSD(1322, 1170);
  check('boundary.outsidePoints', sdz > 0 && sdf > 0, { zhengjue: sdz, forecourt: sdf, expect: '正觉寺中心与前庭在园界外（gardenSD > 0；负值为园内）' });
  globe.boundary = { southwestLeg: +leg.toFixed(3), wallInset: B.WALL_INSET, wallSamples: samples, wetSamples: wet, zoneSamples, zoneBad, gardenSDZhengjue: sdz, gardenSDForcourt: sdf };
}

// ---- 2. 轴线
{
  const cx = [L.DAGONGMEN.center[0], L.ZHENGDA_GUANGMING.center[0], L.JIUZHOU_QINGYAN.center[0], L.SHANGXIA_TIANGUANG.center[0], L.HOUHU.center[0]];
  check('axis.central', cx.every((x) => Math.abs(x) < 1e-9), { x: cx, order: ['大宫门', '正大光明', '九州清晏', '上下天光', '后湖'] });
  const xy = ['guanshuifa', 'dashuifa', 'yuanyingguan'].map((k) => L.XIYANGLOU[k].center[0]);
  check('axis.xiyang', xy.every((x) => Math.abs(x - 1712) < 1e-9), { x: xy, order: ['观水法', '大水法', '远瀛观'] });
  const cc = [L.CHANGCHUN_SITES.danhuaitang.center[0], L.CHANGCHUN_SITES.hanjingtang.center[0]];
  check('axis.changchun', Math.abs(cc[0] - 1690) < 1e-9 && Math.abs(cc[1] - 1690) < 1e-9, { x: cc, order: ['澹怀堂', '含经堂'] });
  globe.axis = { central: cx, xiyang: xy, changchun: cc };
}

// ---- 3. 桥岸接续（帧探针 + heightfield）
{
  let wmin = 1e9, hmin = 1e9, hmax = -1e9, midWet = 0;
  for (const b of p.ringCrossings) {
    for (const e of b.ends) { const w = H.waterSDF(e[0], e[1]), h = H.heightAt(e[0], e[1]); wmin = Math.min(wmin, w); hmin = Math.min(hmin, h); hmax = Math.max(hmax, h); }
    if (H.waterSDF((b.ends[0][0] + b.ends[1][0]) / 2, (b.ends[0][1] + b.ends[1][1]) / 2) < 0) midWet++;
  }
  check('bridges.ring', p.ringCrossings.length === 8 && wmin >= 1.5 && hmin >= 1.0 && hmax <= 1.5 && midWet === 8, { n: p.ringCrossings.length, endsWaterMin: +wmin.toFixed(2), endsHeight: [+hmin.toFixed(2), +hmax.toFixed(2)], midpointsOverWater: midWet, expect: '8 座桥：两端在岸（waterSDF ≥ 1.5）且桥中点在水面上方（跨水）' });
  let smax = 0, swmin = 1e9;
  for (const a of p.approaches) { smax = Math.max(smax, a.step); swmin = Math.min(swmin, H.waterSDF(a.start[0], a.start[1])); }
  const anames = p.approaches.map((a) => a.name);
  const noJB = !anames.includes('鉴碧亭北堍') && !anames.includes('鉴碧亭南堍');
  check('approaches', p.approaches.length === 16 && smax <= 0.14 && swmin >= 1.5 && noJB, { n: p.approaches.length, maxStep: +smax.toFixed(4), startWaterMin: +swmin.toFixed(2), note: 'V13.14 隐藏鉴碧亭后其两处接坡（亭 builder 内）一并消失：10 岛际 + 西汊 2 + 前湖 4 = 16' });
  globe.bridges = { n: p.ringCrossings.length, midpointsOverWater: midWet, endsWaterMin: +wmin.toFixed(2) };
  globe.probes = { trails: p.trails, trailPts: p.trailPts, gardenWall: p.gardenWall, sites: p.sites, decisions: p.decisions, nVeg: p.nVeg };
  check('inventory.globe', p.trails > 0 && p.gardenWall && p.gardenWall.runs === 7 && p.gardenWall.gates === 6 && p.decisions === 18 && p.sites.changchun === 15, { trails: p.trails, trailPts: p.trailPts, gardenWall: p.gardenWall, sites: p.sites, decisions: p.decisions, nVeg: p.nVeg, note: '土路 ' + p.trails + ' 条（' + p.trailPts + ' 点）；园墙 7 段 6 门 0 水关；18 条分期决定；长春已建 15 站（V13.14 后）' });
}

// ---- 4. 可游览路线与陆岛
{
  const seg = (a, b, step = 2) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step); const out = []; for (let i = 0; i <= n; i++) out.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); return out; };
  let ns = 0, wet = 0, outPad = 0, hmax = 0;
  for (const pt of seg([0, 540], [0, 470])) { const w = H.waterSDF(pt[0], pt[1]), pd = H.padSD(pt[0], pt[1]), h = Math.abs(H.heightAt(pt[0], pt[1]) - 1.2); ns++; if (w < 1.5) wet++; if (pd > 0) outPad++; hmax = Math.max(hmax, h); }
  const wRiver = H.waterSDF(0, 560);
  check('routes.central', wet === 0 && outPad === 0 && hmax < 1e-6 && wRiver < 0, { samples: ns, wet, outsidePad: outPad, heightDev: +hmax.toFixed(3), jinshuiRiver: +wRiver.toFixed(1), expect: '正大光明殿前陆段（z 540→470）无水、全在台地、地形恒定 1.2 m；金水河横断中轴（(0,560) waterSDF<0，z≈556–566 为水面；殿后 z<440 为寿山，不采样）' });
  const land = [...L.NINE_ISLANDS.map((s) => [s.name, s.center[0], s.center[1]]), ['蓬岛大岛', 820, -60], ['方壶半岛', 900, -430]];
  let lmin = 1e9; for (const [, x, z] of land) lmin = Math.min(lmin, H.waterSDF(x, z));
  const waterPts = [[0, 0], [0, 300], [820, -190], [900, -365]]; let wmax = -1e9; for (const [x, z] of waterPts) wmax = Math.max(wmax, H.waterSDF(x, z));
  check('routes.waterLand', lmin >= 10 && wmax < 0, { minLandSDF: +lmin.toFixed(1), maxWaterSDF: +wmax.toFixed(1), note: '九岛+蓬岛+方壶锚点在陆地；后湖心、前湖、福海北、方壶水湾为水面' });
  globe.routes = { centralSamples: ns, landSDFMin: +lmin.toFixed(1), waterSDFMax: +wmax.toFixed(1) };
}

// ---- 5. 源清单守卫：快照 src 与当前仓库一致（审查轮未改模型）
{
  const man = readJSON(`${ROOT}/before/source-manifest.json`);
  let bad = 0, n = 0;
  for (const [k, h] of Object.entries(man)) { n++; if (!fs.existsSync(k) || sha(k) !== h) bad++; }
  const cur = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (f.endsWith('.js')) cur.push(f); } }; walk('src');
  const extra = cur.filter((f) => !(f in man));
  check('manifest.snapshotIsCurrent', bad === 0 && extra.length === 0 && n === cur.length, { files: n, bad, extra, note: 'before 快照 src 与仓库逐文件 SHA-256 一致：审查未改模型' });
}

const failed = checks.filter((c) => !c.pass);
fs.writeFileSync(`${ROOT}/check.json`, JSON.stringify({ generated: new Date().toISOString(), pass: failed.length === 0, checks }, null, 2));
fs.writeFileSync(`${ROOT}/globe.json`, JSON.stringify(globe, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} 断言通过${failed.length ? '；失败：' + failed.map((c) => c.id).join(', ') : ''}`);
if (failed.length) process.exitCode = 1;
