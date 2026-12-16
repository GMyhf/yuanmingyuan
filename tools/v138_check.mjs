// V13.8 复核：园界与墙 / 抱厦屋面交接 / 第18景与压顶石遮挡 / 源清单守卫。
// 用法（仓库根目录）：node tools/v138_check.mjs
// 产出：out/v138/{check,occlusion,junction}.json；任一断言失败时最后以非零码退出。
// 遮挡量说明：交付帧的像素差被 pipeline 自动曝光/自动色阶污染（去遮挡后整幅变亮），
// 因此门控用「冻结自动调色后重渲」的像素差与 xyTopiary 射线掩膜，交付帧原始比值只记录。
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, gpuArgs } from './browser.mjs';
import { startServer } from './serve.mjs';

const ROOT = 'out/v138';
const STAGES = ['before', 'after'];
const WHITELIST = ['src/arch-cn/roof.js', 'src/arch-cn/hall.js', 'src/vegetation/overhang.js', 'src/vegetation/instances.js', 'src/world/shots.js'];
const NICHE = { x0: 1706, x1: 1718, h: 11.2, z: -606 }; // 大水法石龛世界盒（y0 取 registry.xiyanglou.levels.dashuifa）
const COPING = { x0: 796.5, x1: 799.5, y0: 0.4, y1: 1.6, z0: -22.5, z1: -19.5 }; // 压顶石区（views.json 视图 13 的 target [798,1,-21] 周围 3×3 m）
const XS = [-4.4, 0, 4.4], Z0 = 138, Z1 = 142, DZ = 0.05;

const checks = [];
const check = (id, pass, detail) => { checks.push({ id, pass: !!pass, ...detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(detail)}`); };
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const pngB64 = (p) => fs.readFileSync(p).toString('base64');

// ---------------------------------------------------------------- 1. 园界与墙
const B = await import(`../${ROOT}/after/project/src/world/boundary.js`);
const H = await import(`../${ROOT}/after/project/src/world/heightfield.js`);
const P = await import(`../${ROOT}/after/project/src/world/period.js`);
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const boundary = {};
{
  const leg = len(B.SOUTHWEST[0], B.SOUTHWEST[1]);
  boundary.southwestLeg = +leg.toFixed(3);
  check('boundary.southwestLeg', leg > 300 && leg < 320, { leg: +leg.toFixed(3), expect: '(300,320)' });
  const [p, q, t] = B.SOUTHWEST;
  check('boundary.southwestShape', p[0] > q[0] && p[1] < q[1] && q[0] > t[0] && q[1] === t[1], { southwest: B.SOUTHWEST });
  let insetErr = 0;
  for (const [i, a] of B.WALL_CORNERS.entries()) {
    const b = B.WALL_CORNERS[(i + 1) % B.OUTLINE.length], u = B.OUTLINE[i], v = B.OUTLINE[(i + 1) % B.OUTLINE.length];
    for (const c of [a, b]) insetErr = Math.max(insetErr, Math.abs(((v[0] - u[0]) * (c[1] - u[1]) - (v[1] - u[1]) * (c[0] - u[0])) / len(u, v) - B.WALL_INSET));
  }
  boundary.inset = B.WALL_INSET; boundary.insetMaxErr = insetErr;
  check('boundary.wallInset', insetErr < 1e-6, { inset: B.WALL_INSET, maxErr: insetErr, corners: B.WALL_CORNERS.length });
  let samples = 0, wet = 0;
  for (const [i, a] of B.WALL_CORNERS.entries()) {
    const b = B.WALL_CORNERS[(i + 1) % B.WALL_CORNERS.length], n = Math.ceil(len(a, b));
    for (let j = 0; j <= n; j++) { const k = j / n; samples++; if (H.waterSDF(a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])) < 1.5) wet++; }
  }
  boundary.wallSamples = samples; boundary.wetSamples = wet;
  check('boundary.wallDry', wet === 0, { samples, wetSamples: wet, step: '≈1 m，全部墙段' });
  const sd = H.gardenSD(1322, 1105.5);
  boundary.gardenSDZhengjue = sd;
  // 约定：gardenSD 负值 = 园内、正值 = 园外（zonesExclusive 断言同一约定）。计划给的是 > 0，即正觉寺中心在园界外。
  check('boundary.zhengjueOutsideGarden', sd > 0, { gardenSD: sd, at: [1322, 1105.5], note: 'gardenSD 负值为园内；正觉寺中心在园界外 55.5 m，寺北墙贴绮春园南墙（工作假设，绝对位置待校测）' });
  const sdFore = H.gardenSD(1322, 1170);
  boundary.gardenSDForecourt = sdFore;
  check('residual.forecourtOutside', sdFore > 0, { gardenSD: sdFore, at: [1322, 1170], note: 'V13.7「山门前草地条带」成因：15/16 机位所摄草地位于园界外，地形着色器走 src/terrain/material.js:194-301 的园外麦田棋盘分支（隐藏 flora／vegetation、关阴影、4K 重渲均不变）；修正属园界／落位（B 闸待核），本轮不改' });
  let zoneSamples = 0, zoneBad = 0;
  for (let z = -850.25; z <= 1230; z += 3) for (let x = -725.25; x <= 2250; x += 3) {
    const zone = Object.values(B.GARDENS).filter((g) => H.sdPolygon(x, z, g.poly) < 0);
    if (!(zone.length <= 1 && (H.gardenSD(x, z) < 0) === (zone.length === 1))) zoneBad++;
    zoneSamples++;
  }
  boundary.zoneSamples = zoneSamples; boundary.zoneBad = zoneBad;
  check('boundary.zonesExclusive', zoneBad === 0, { zoneSamples, zoneBad });
  boundary.periodYear = P.WORKING_PHASE.year;
  check('period.year1790', P.WORKING_PHASE.year === 1790, { year: P.WORKING_PHASE.year });
}

// ---------------------------------------------------------------- 2. 抱厦屋面交接
const srcDir = path.resolve(ROOT, 'after', 'project', 'src');
const sitesSrc = fs.readFileSync(path.join(srcDir, 'sites/jiuzhou/sites.js'), 'utf8');
const hallSrc = fs.readFileSync(path.join(srcDir, 'arch-cn/hall.js'), 'utf8');
const roofSrc = fs.readFileSync(path.join(srcDir, 'arch-cn/roof.js'), 'utf8');
const guards = {
  'sites.NEAR_CAMS': sitesSrc.includes('SHOTS.filter((s) => s.id <= 3)'),
  'sites.cone18': sitesSrc.includes('18 * Math.PI / 180'),
  'sites.aspect': sitesSrc.includes('1672 / 941'),
  'sites.d320': sitesSrc.includes('if (d > 320) continue;'),
  'sites.d45': sitesSrc.includes('d < 45'),
  'sites.site': /new Site\(engine, M, '九州清晏'/.test(sitesSrc),
  'sites.annex': sitesSrc.includes("name:'九州清晏后抱厦'") || /name:\s*'九州清晏后抱厦'/.test(sitesSrc),
  'hall.gableX': hallSrc.includes('gableX: W / 2 - clamp(D * 0.1, 0.35, 1.4)'),
  'hall.gableSoffit': hallSrc.includes('gableSoffit: !!o.attachedRear'),
  'roof.bargeOut': roofSrc.includes('R.bargeOut ?? 0.3'),
  'roof.strip': roofSrc.includes('if (R.gableSoffit && type === \'xieshan\')'),
  'hall.ridgeClipZ': hallSrc.includes('ridgeClipZ: o.attachedRear ? -D / 2 + o.attachedRear : undefined'),
  'roof.ridgeClipZ': roofSrc.includes('const clipZ = R.ridgeClipZ'),
};
check('junction.sourceGuards', Object.values(guards).every(Boolean), guards);

const junction = {};
{
  const server = await startServer(0, path.resolve(ROOT, 'after', 'project'));
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--disable-gpu', '--no-sandbox'] });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.stack));
    await page.goto(`http://127.0.0.1:${server.port}/package.json`);
    const r = await page.evaluate(async () => {
      const map = document.createElement('script'); map.type = 'importmap';
      map.textContent = JSON.stringify({ imports: { three: '/node_modules/three/build/three.module.js' } });
      document.head.append(map);
      await import('three');
      const { hallCN } = await import('/src/sites/jiuzhou/archcn.js');
      const { RNG } = await import('/src/core/rng.js');
      const { SHOTS } = await import('/src/world/shots.js');
      const L = await import('/src/world/layout.js');
      const { Geo } = await import('/src/sites/jiuzhou/geo.js');
      const { getQuality } = await import('/src/core/quality.js');
      const HF = await import('/src/world/heightfield.js');
      const src = await (await fetch('/src/sites/jiuzhou/sites.js')).text();
      const normLiteral = (t) => t.replace(/\s+/g, '').replace(/'([^']*)'/g, '"$1"').replace(/([{,])([A-Za-z_$][\w$]*):/g, '$1"$2":').replace(/([:\[,])\.(\d)/g, '$10.$2');
      const J = L.JIUZHOU_QINGYAN;
      const sm = src.match(/new Site\(engine, M, '九州清晏', \[J\.center\[0\], J\.center\[1\] \+ ([\d.]+)\], J\.heading \?\? ([\d.]+), (\[[^\]]*\])\)/);
      const origin = [J.center[0], J.center[1] + Number(sm[1])];
      const heading = Number(sm[2]);
      const extent = JSON.parse(normLiteral(sm[3]));
      const rotY = L.headingToRotY(heading);
      const hs = [];
      const c = Math.cos(rotY), s = Math.sin(rotY);
      for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
        const lx = -extent[0] + (2 * extent[0] * i) / 8, lz = -extent[1] + (2 * extent[1] * j) / 8;
        const wx = origin[0] + lx * c + lz * s, wz = origin[1] - lx * s + lz * c;
        if (HF.waterSDF(wx, wz) > 1) hs.push(HF.heightAt(wx, wz));
      }
      hs.sort((a, b) => a - b);
      const level = (hs.length ? hs[Math.floor(hs.length * 0.6)] : L.GROUND) + 0.04;
      // lodFor 复刻（常量由 source guard 核对）
      const NEAR_CAMS = SHOTS.filter((s) => s.id <= 3).map((s) => {
        const dx = s.target[0] - s.pos[0], dz = s.target[2] - s.pos[2], l = Math.hypot(dx, dz) || 1;
        const half = Math.atan(Math.tan(((s.fov || 45) * Math.PI) / 360) * (1672 / 941)) + 18 * Math.PI / 180;
        return { p: s.pos, d: [dx / l, dz / l], cos: Math.cos(half) };
      });
      const lodFor = (wx, wz, det) => {
        for (const cam of NEAR_CAMS) {
          const ex = wx - cam.p[0], ez = wz - cam.p[2], d = Math.hypot(ex, ez);
          if (d > 320) continue;
          if (d < 45 || (ex * cam.d[0] + ez * cam.d[1]) / d > cam.cos) return { lod: 'near', detail: det };
        }
        return { lod: 'far', detail: Math.min(det, 0.4) };
      };
      const ROT = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };
      const G = new Geo(); G.frame(origin[0], level, origin[1], rotY);
      const specs = [];
      for (const m of src.matchAll(/const\s+(\w+)\s*=\s*S\.bld\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*'([NSEW])'\s*,\s*(\{[\s\S]*?\})\s*\);/g)) {
        const nm = m[5].match(/name:\s*'([^']+)'/);
        if (!nm || !['九州清晏', '九州清晏后抱厦'].includes(nm[1])) continue;
        specs.push({ var: m[1], x: Number(m[2]), z: Number(m[3]), face: m[4], spec: JSON.parse(normLiteral(m[5])) });
      }
      const q = getQuality('high');
      const isSoffit = (A, i) => !!A && Math.abs(A[i * 4] - 0.4) < 1e-5 && Math.abs(A[i * 4 + 1]) < 1e-5 && Math.abs(A[i * 4 + 2]) < 1e-5 && Math.abs(A[i * 4 + 3]) < 1e-5;
      const halls = [];
      for (const { var: v, x, z, face, spec } of specs) {
        const [wx, , wz] = G.W([x, 0, z]);
        const L0 = lodFor(wx, wz, q.detail);
        const g = hallCN(spec, { rng: new RNG(`jz:九州清晏:${spec.name}:${x}:${z}`), ...L0 });
        G.push(); G.sub(x, 0, z, ROT[face]);
        const tileTris = [], soffitTris = [], soffitLocal = [];
        let tris = 0, verts = 0, nonFinite = 0, badNormal = 0;
        g.traverse((o) => {
          if (!o.isMesh) return;
          const geo = o.geometry, PA = geo.attributes.position.array, NA = geo.attributes.normal.array, A = geo.attributes.aux?.array, I = geo.index?.array;
          const key = o.userData.matKey || '';
          const nv = geo.attributes.position.count;
          verts += nv; tris += (I ? I.length : nv) / 3;
          for (let i = 0; i < nv; i++) {
            const n = [NA[i * 3], NA[i * 3 + 1], NA[i * 3 + 2]];
            if (![PA[i * 3], PA[i * 3 + 1], PA[i * 3 + 2], ...n].every(Number.isFinite)) nonFinite++;
            if (Math.abs(Math.hypot(...n) - 1) > 1e-4) badNormal++;
          }
          if (!key.startsWith('tile') && key !== 'red') return;
          const nt = I ? I.length / 3 : nv / 3;
          for (let t = 0; t < nt; t++) {
            const ia = I ? I[t * 3] : t * 3, ib = I ? I[t * 3 + 1] : t * 3 + 1, ic = I ? I[t * 3 + 2] : t * 3 + 2;
            if (key === 'red' && !(isSoffit(A, ia) && isSoffit(A, ib) && isSoffit(A, ic))) continue;
            const a = G.W([PA[ia * 3], PA[ia * 3 + 1], PA[ia * 3 + 2]]), b = G.W([PA[ib * 3], PA[ib * 3 + 1], PA[ib * 3 + 2]]), c2 = G.W([PA[ic * 3], PA[ic * 3 + 1], PA[ic * 3 + 2]]);
            (key === 'red' ? soffitTris : tileTris).push([a[0], a[1], a[2], b[0], b[1], b[2], c2[0], c2[1], c2[2]]);
          }
          if (key === 'red') for (let i = 0; i < nv; i++) if (isSoffit(A, i)) soffitLocal.push([PA[i * 3], PA[i * 3 + 1], PA[i * 3 + 2]]);
        });
        G.pop();
        halls.push({ var: v, name: spec.name, x, z, face, world: [wx, wz], lod: L0, tris, verts, nonFinite, badNormal, eaveY: g.userData.eaveY, ridgeY: g.userData.ridgeY, W: g.userData.footprint?.w, D: g.userData.footprint?.d, tileTris, soffitTris, soffitLocal });
      }
      const sampleY = (tris, x, z, pick) => {
        let best = pick > 0 ? -Infinity : Infinity;
        for (const t of tris) {
          const d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]);
          if (Math.abs(d) < 1e-12) continue;
          const u = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d;
          const w = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d;
          if (u < -1e-9 || w < -1e-9 || u + w > 1 + 1e-9) continue;
          const y = u * t[1] + w * t[4] + (1 - u - w) * t[7];
          if (pick > 0 ? y > best : y < best) best = y;
        }
        return Number.isFinite(best) ? best : null;
      };
      const annex = halls.find((h) => h.name.includes('抱厦')), main = halls.find((h) => h.name === '九州清晏');
      const cols = [];
      for (const x of [-4.4, 0, 4.4]) {
        const rows = [];
        for (let z = 138; z <= 142 + 1e-9; z += 0.05) {
          const zr = +z.toFixed(3);
          rows.push({ z: zr, annexTop: sampleY(annex.tileTris, x, zr, +1), mainTop: sampleY(main.tileTris, x, zr, +1), mainUnder: sampleY(main.soffitTris, x, zr, -1), annexUnder: sampleY(annex.soffitTris, x, zr, -1) });
        }
        cols.push({ x, rows });
      }
      // 交接带全宽扫描（|x| ≤ 6.6，含抱厦出际）：最小净高与两屋面上下关系
      const scan = [];
      for (let x = -6.6; x <= 6.6 + 1e-9; x += 0.2) {
        let gapMin = Infinity, gapAt = null, overMax = -Infinity, overAt = null, annexEdgeZ = null, mainEdgeZ = null, aT0 = null, aT8 = null;
        for (let z = 138; z <= 142 + 1e-9; z += 0.05) {
          const zr = +z.toFixed(3);
          const aT = sampleY(annex.tileTris, x, zr, +1), mT = sampleY(main.tileTris, x, zr, +1), mU = sampleY(main.soffitTris, x, zr, -1);
          if (zr === 138) aT0 = aT === null ? null : +aT.toFixed(3);
          if (zr === 138.8) aT8 = aT === null ? null : +aT.toFixed(3);
          if (aT !== null) annexEdgeZ = zr;
          if (mT !== null && mainEdgeZ === null) mainEdgeZ = zr;
          if (aT !== null && mU !== null && mU - aT < gapMin) { gapMin = mU - aT; gapAt = zr; }
          if (aT !== null && mT !== null && aT - mT > overMax) { overMax = aT - mT; overAt = zr; }
        }
        scan.push({ x: +x.toFixed(1), gapMin: Number.isFinite(gapMin) ? +gapMin.toFixed(4) : null, gapAt, overMax: Number.isFinite(overMax) ? +overMax.toFixed(4) : null, overAt, annexEdgeZ, mainEdgeZ, aT0, aT8 });
      }
      // 出际望板带（annex 局部坐标）：gx = W/2 - clamp(D*0.1, 0.35, 1.4)，博风板外挑 bo = 0.3
      const gx = annex.W / 2 - Math.min(1.4, Math.max(0.35, annex.D * 0.1)), bo = 0.3;
      const band = annex.soffitLocal.filter((p) => Math.abs(p[0]) >= gx - 0.05 && Math.abs(p[0]) <= gx + bo + 0.05 && p[1] > annex.eaveY + 0.5);
      const strip = { gx: +gx.toFixed(3), bo, count: band.length, minAbsX: band.length ? +Math.min(...band.map((p) => Math.abs(p[0]))).toFixed(3) : null, maxAbsX: band.length ? +Math.max(...band.map((p) => Math.abs(p[0]))).toFixed(3) : null, zMin: band.length ? +Math.min(...band.map((p) => p[2])).toFixed(3) : null, zMax: band.length ? +Math.max(...band.map((p) => p[2])).toFixed(3) : null };
      const tileXMax = Math.max(...annex.tileTris.flatMap((t) => [Math.abs(t[0]), Math.abs(t[3]), Math.abs(t[6])]));
      for (const h of halls) { delete h.tileTris; delete h.soffitTris; delete h.soffitLocal; }
      return { origin, heading, extent, level, quality: q.name, detail: q.detail, halls, cols, scan, strip, tileXMax };
    });
    const annex = r.halls.find((h) => h.name.includes('抱厦')), main = r.halls.find((h) => h.name === '九州清晏');
    junction.origin = r.origin; junction.level = +r.level.toFixed(4); junction.quality = r.quality; junction.detail = r.detail;
    junction.halls = r.halls.map((h) => ({ var: h.var, name: h.name, world: h.world.map((v) => +v.toFixed(3)), lod: h.lod, tris: h.tris, verts: h.verts, nonFinite: h.nonFinite, badNormal: h.badNormal, eaveY: +h.eaveY.toFixed(3), ridgeY: +h.ridgeY.toFixed(3), eaveWorldY: +(r.level + h.eaveY).toFixed(3), ridgeWorldY: +(r.level + h.ridgeY).toFixed(3), W: +h.W.toFixed(3), D: +h.D.toFixed(3) }));
    check('junction.finite', r.halls.every((h) => h.nonFinite === 0), { nonFinite: r.halls.map((h) => [h.name, h.nonFinite]) });
    check('junction.unitNormals', r.halls.every((h) => h.badNormal === 0), { badNormal: r.halls.map((h) => [h.name, h.badNormal]), tol: 1e-4 });
    check('junction.lodFar', r.halls.every((h) => h.lod.lod === 'far' && h.lod.detail === 0.4), { lod: r.halls.map((h) => [h.name, h.lod]) });
    check('junction.stripPresent', r.strip.count > 0 && r.strip.maxAbsX - r.strip.minAbsX >= 0.2 && r.strip.zMax - r.strip.zMin >= 2, { strip: r.strip, note: '出际望板带（局部 |x|∈[gx-0.05, gx+bo+0.05] 且高于檐口 0.5 m）' });
    junction.strip = r.strip;
    junction.annexRidgeWorldY = +(r.level + annex.ridgeY).toFixed(3);
    junction.mainEaveWorldY = +(r.level + main.eaveY).toFixed(3);
    // 交接带剖面（计划指定的 x ∈ {-4.4, 0, 4.4} 三列）
    const perX = [];
    for (const col of r.cols) {
      const rows = col.rows;
      const edge = rows.find((q) => q.mainTop !== null);
      const inside = rows.filter((q) => q.z >= 140 - 1e-9 && q.annexTop !== null && q.mainTop !== null);
      const tuckMin = inside.length ? +Math.min(...inside.map((q) => q.mainTop - q.annexTop)).toFixed(4) : null;
      const lit = rows.filter((q) => q.annexTop !== null && q.mainUnder !== null).map((q) => q.mainUnder - q.annexTop);
      perX.push({ x: col.x, zMainEaveEdge: edge ? edge.z : null, tuckMin, literalClearanceMin: lit.length ? +Math.min(...lit).toFixed(4) : null, literalClearanceMax: lit.length ? +Math.max(...lit).toFixed(4) : null, samples: rows.filter((q, i) => i % 4 === 0).map((q) => ({ z: q.z, annexTop: q.annexTop === null ? null : +q.annexTop.toFixed(3), mainTop: q.mainTop === null ? null : +q.mainTop.toFixed(3), mainUnder: q.mainUnder === null ? null : +q.mainUnder.toFixed(3) })) });
    }
    junction.band = perX.map(({ samples, ...rest }) => rest);
    junction.bandSamples = perX[1].samples;
    junction.scan = r.scan;
    const gaps = r.scan.filter((c) => c.gapMin !== null), overs = r.scan.filter((c) => c.overMax !== null);
    const gapMin = Math.min(...gaps.map((c) => c.gapMin)), gapAt = gaps.find((c) => c.gapMin === gapMin);
    const overMax = Math.max(...overs.map((c) => c.overMax)), overAt = overs.find((c) => c.overMax === overMax);
    check('junction.noPenetration', gaps.length > 0 && gapMin > 0, { gapMin, at: gapAt ? [gapAt.x, gapAt.gapAt] : null, columns: gaps.length, expect: '> 0', note: '交接带全宽（|x|≤6.6、z∈[138,142]）主殿后檐望板底面 − 抱厦瓦面顶 的最小净高：>0 即主殿檐口不穿入抱厦屋面' });
    check('junction.annexBelowMain', overs.length > 0 && overMax < 0, { overMax, at: overAt ? [overAt.x, overAt.overAt] : null, expect: '< 0', note: '交接带内抱厦瓦面顶始终低于主殿瓦面顶（抱厦屋面不穿出主殿屋面）' });
    check('junction.annexUnderEave', r.scan.every((c) => c.annexEdgeZ !== null && c.annexEdgeZ >= 140), { annexEdgeZ: [Math.min(...r.scan.map((c) => c.annexEdgeZ)), Math.max(...r.scan.map((c) => c.annexEdgeZ))], expect: '>= 140（共享后檐墙平面）', note: '抱厦屋面后檐口越过共享后墙平面，主殿后檐与抱厦屋面之间不露洞' });
    // 垂脊在主殿檐口前收头：|x|=5.8（垂脊中线）相对 |x|=5.6（正坡瓦面）的抬高量，檐口前 ≥0.2 m、檐下 ≈0
    const col58 = r.scan.filter((c) => Math.abs(Math.abs(c.x) - 5.8) < 1e-9), col56 = r.scan.filter((c) => Math.abs(Math.abs(c.x) - 5.6) < 1e-9);
    const ridgeAbove = (k) => col58.map((c, i) => (c[k] === null || col56[i][k] === null ? null : +(c[k] - col56[i][k]).toFixed(3)));
    const aboveFront = ridgeAbove('aT0'), aboveUnder = ridgeAbove('aT8');
    check('junction.ridgeClipped', col58.length === 2 && aboveFront.every((v) => v !== null && v >= 0.2) && aboveUnder.every((v) => v !== null && Math.abs(v) <= 0.05), { aboveFront, aboveUnder, expect: 'z=138 抬高 ≥0.2 m（垂脊仍在），z=138.8 抬高 ≈0（檐下已截断）', note: '抱厦后坡垂脊在台明接缝处收头，不穿入主殿后檐' });
    check('junction.tuck', perX.every((c) => c.tuckMin !== null && c.tuckMin >= 0.05), { tuckMin: perX.map((c) => [c.x, c.tuckMin]), expect: '>=0.05', note: '共享后墙平面 z=140 以内抱厦屋面低于主殿瓦面 ≥5 cm' });
    junction.literal = {
      ridgeBelowMainEave: { annexRidgeWorldY: junction.annexRidgeWorldY, mainEaveUnderWorldY: perX[1].samples.length ? perX[1].samples[0].mainUnder : null, pass: null },
      clearance: { min: perX.map((c) => c.literalClearanceMin), max: perX.map((c) => c.literalClearanceMax), pass: perX.every((c) => c.literalClearanceMin >= 0.05 && c.literalClearanceMax <= 0.80) },
      note: '计划字面口径（clearance = 主殿望板底 − 抱厦瓦面顶，全程 0.05–0.80；抱厦屋脊顶不高于主殿后檐底面）按「抱厦屋面整体压在主殿后檐之下、净高均匀」的设想。模型实际是 tuck-under：抱厦后坡自北向南下降，在主殿后檐口线（z≈138.7）处从望板底面下方 1.4 cm 钻入，随后净高随两坡夹角增大到约 1.58 m（望板内端）；抱厦屋脊（世界 7.787）比主殿后檐底面（6.729）高 1.058 m。字面区间两端都不成立，要满足须改抱厦屋面坡度/柱高或主殿出檐，均属计划禁止的「进深、柱高、屋面形制」。实测值与偏差说明见 docs/V138_CHANGES.md。',
    };
    const mu = perX[1].samples.find((q) => q.mainUnder !== null);
    junction.literal.ridgeBelowMainEave.mainEaveUnderWorldY = mu ? mu.mainUnder : null;
    junction.literal.ridgeBelowMainEave.pass = mu ? junction.annexRidgeWorldY <= mu.mainUnder : null;
    junction.literal.ridgeBelowMainEave.delta = mu ? +(junction.annexRidgeWorldY - mu.mainUnder).toFixed(3) : null;
  } finally { await browser.close(); await server.close(); }
}

// ---------------------------------------------------------------- 3. 遮挡（第18景 / 压顶石 / 镜头16 回归）
const occlusion = { shot18: {}, coping: {}, tour16: null };
let tour16BeforeURL = null;
for (const stage of STAGES) {
  const server = await startServer(0, path.resolve(ROOT, stage, 'project'));
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 900000, args: [...gpuArgs(), '--no-sandbox', '--disable-gpu-watchdog', '--disable-background-timer-throttling'], defaultViewport: { width: 1920, height: 1080 } });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.stack));
    await page.goto(`http://127.0.0.1:${server.port}/?mode=still&quality=high&w=1920&h=1080&shot=11&guide=0`, { waitUntil: 'load', timeout: 900000 });
    await page.waitForFunction('window.__READY || window.__RENDER_ERROR', { timeout: 900000 });
    const f04 = readJSON(`${ROOT}/${stage}/frames/04.json`), f13 = readJSON(`${ROOT}/${stage}/frames/13.json`);
    const pairs = { shot18: [pngB64(`${ROOT}/${stage}/frames/04.png`), pngB64(`${ROOT}/${stage}/frames/05.png`)], coping: [pngB64(`${ROOT}/${stage}/frames/13.png`), pngB64(`${ROOT}/${stage}/frames/14.png`)] };
    const r = await page.evaluate(async (cfg) => {
      const THREE = await import('three');
      const { GRADE } = await import('/src/core/pipeline.js');
      const e = window.engine, p = e.pipeline, orig = p.resolve.bind(p);
      let frozen = false, hideFn = null;
      p.resolve = (t, f) => { if (frozen) { GRADE.uAutoExpo.value = 0; GRADE.uAutoLevels.value = 0; } return orig(t, f); };
      const origApply = e.applyShot.bind(e);
      e.applyShot = (s) => { const out = origApply(s); if (hideFn) hideFn(); return out; };
      const pixels = async (url) => { const bmp = await createImageBitmap(await (await fetch(url)).blob()); const c = new OffscreenCanvas(1920, 1080); const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); return g.getImageData(0, 0, 1920, 1080).data; };
      const pixelsB64 = async (b64) => { const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); const bmp = await createImageBitmap(new Blob([u8], { type: 'image/png' })); const c = new OffscreenCanvas(1920, 1080); const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); return g.getImageData(0, 0, 1920, 1080).data; };
      const render = async (shot, spp, hide) => { hideFn = hide; try { return await pixels(await window.__renderShotObj(shot, spp)); } finally { hideFn = null; } };
      const ratio = (A, B, R) => {
        let n = 0, tot = 0, outN = 0, outTot = 0;
        for (let y = 0; y < 1080; y++) for (let x = 0; x < 1920; x++) {
          const i = (y * 1920 + x) * 4;
          const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
          if (x >= R[0] && x < R[2] && y >= R[1] && y < R[3]) { tot++; if (d > 12) n++; } else { outTot++; if (d > 12) outN++; }
        }
        return { inside: +(n / tot).toFixed(5), outside: +(outN / outTot).toFixed(5), insidePx: n, areaPx: tot };
      };
      const rectOf = (box, cam) => {
        const pts = [];
        for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) for (const z of [box.z0, box.z1]) pts.push(new THREE.Vector3(x, y, z).project(cam));
        const xs = pts.map((v) => (v.x + 1) / 2 * 1920), ys = pts.map((v) => (1 - v.y) / 2 * 1080);
        return [Math.round(Math.min(...xs)), Math.round(Math.min(...ys)), Math.round(Math.max(...xs)), Math.round(Math.max(...ys))];
      };
      const camInfo = () => { const c = e.camera; return { pos: c.position.toArray().map((v) => +v.toFixed(3)), fov: +c.fov.toFixed(3) }; };
      const out = {};
      // ---- 第18景：xyTopiary（frames/04.json 的 camera 就是 worker 实际使用的 shot 对象，含 id/close 与 looks）
      {
        const shot = { ...cfg.f04 };
        const tops = [];
        for (const name of Object.keys(e.moduleRoots || {})) for (const o of e.moduleRoots[name] || []) o.traverse((m) => { if (m.isMesh && m.material?.name === 'xyTopiary') tops.push(m); });
        const vis = (m) => { for (let o = m; o; o = o.parent) if (!o.visible) return false; return true; };
        const hideTops = () => { for (const m of tops) m.visible = false; };
        frozen = true;
        const A = await render(shot, 16, null), B = await render(shot, 16, hideTops);
        const cam = e.camera; cam.updateMatrixWorld(true);
        const yD = e.registry.xiyanglou?.levels?.dashuifa ?? 1.32;
        const R = rectOf({ x0: cfg.niche.x0, x1: cfg.niche.x1, y0: yD, y1: yD + cfg.niche.h, z0: cfg.niche.z, z1: cfg.niche.z }, cam);
        const rc = new THREE.Raycaster(), visTops = tops.filter(vis);
        let hit = 0, tot = 0;
        for (let y = R[1]; y < R[3]; y += 4) for (let x = R[0]; x < R[2]; x += 4) { rc.setFromCamera(new THREE.Vector2((x + 0.5) / 1920 * 2 - 1, 1 - (y + 0.5) / 1080 * 2), cam); if (rc.intersectObjects(visTops, false).length) hit++; tot++; }
        const raw = ratio(await pixelsB64(cfg.pairs.shot18[0]), await pixelsB64(cfg.pairs.shot18[1]), R);
        out.shot18 = { R, yD, tops: tops.length, visTops: visTops.length, frozen: ratio(A, B, R), mask: +(hit / tot).toFixed(5), maskHit: hit, maskTot: tot, raw, cam: camInfo() };
      }
      // ---- 压顶石区：压顶柳（veg:willow-overhang-16:*）与全部植被
      {
        const shot = { ...cfg.f13 };
        const vegRoots = e.moduleRoots.vegetation || [];
        const hideVeg = () => { for (const o of vegRoots) o.visible = false; };
        frozen = true;
        const A = await render(shot, 16, null);
        // 压顶柳的实例页在首次绘制时才创建（instances.js:519），必须先渲一遍该机位才能枚举到网格
        const willow = [];
        for (const o of vegRoots) o.traverse((m) => { if (m.isMesh && /^veg:willow-overhang-16:/.test(m.name || '')) willow.push(m); });
        const hideWillow = () => { for (const m of willow) m.visible = false; };
        const B = await render(shot, 16, hideWillow), C = await render(shot, 16, hideVeg);
        const cam = e.camera; cam.updateMatrixWorld(true);
        const R = rectOf(cfg.coping, cam);
        const raw = ratio(await pixelsB64(cfg.pairs.coping[0]), await pixelsB64(cfg.pairs.coping[1]), R);
        out.coping = { R, willowMeshes: willow.length, willow: ratio(A, B, R), veg: ratio(A, C, R), raw, cam: camInfo() };
      }
      // ---- 镜头 16 回归：两阶段同机同法重渲（交付的 tour 帧是 1 spp 且分属不同机器，像素不可比）
      {
        frozen = true;
        const url = await window.__renderShotObj(window.__SHOTS.find((s) => s.id === 16), 16);
        if (cfg.tour16Before) {
          const A = await pixels(cfg.tour16Before), B = await pixels(url);
          let max = 0, over = 0;
          for (let i = 0; i < A.length; i += 4) { const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); if (d > max) max = d; if (d > 12) over++; }
          out.tour16 = { maxDiff: max, over12: over, method: '两阶段同机重渲（冻结自动调色，16 spp）' };
        } else out.tour16 = { url };
      }
      return out;
    }, { f04: f04.camera, f13: f13.camera, niche: NICHE, coping: COPING, pairs, tour16Before: tour16BeforeURL });
    occlusion.shot18[stage] = r.shot18; occlusion.coping[stage] = r.coping;
    if (stage === 'before') tour16BeforeURL = r.tour16.url; else occlusion.tour16 = r.tour16;
    console.log(`[${stage}] shot18`, JSON.stringify(r.shot18));
    console.log(`[${stage}] coping`, JSON.stringify(r.coping));
  } finally { await browser.close(); await server.close(); }
}
{
  const a = occlusion.shot18.after, b = occlusion.shot18.before;
  const want = readJSON(`${ROOT}/after/frames/04.json`).camera;
  check('occlusion.shot18.camera', Math.abs(a.cam.fov - want.fov) < 1e-6 && a.cam.pos.every((v, i) => Math.abs(v - want.pos[i]) < 1e-3) && Math.abs(want.fov - 58) < 1e-6 && Math.abs(want.pos[0] - 1712) < 1e-3 && Math.abs(want.pos[2] + 573) < 1e-3, { after: a.cam, before: b.cam, frames04: { pos: want.pos, fov: want.fov }, expect: 'after 渲染机位 = frames/04.json = shots.js:37 的 pos [1712,2.6,-573] fov 58' });
  check('occlusion.shot18.frozen', a.frozen.inside <= 0.10, { after: a.frozen.inside, before: b.frozen.inside, expect: 'after ≤ 0.10', note: '冻结自动调色后重渲的 R 内像素差（|Δ|>12）' });
  check('occlusion.shot18.beforeOccluded', b.frozen.inside > 0.10, { before: b.frozen.inside, expect: '> 0.10（证明该指标对遮挡敏感）' });
  check('occlusion.shot18.mask', a.mask <= 0.10, { after: a.mask, before: b.mask, expect: 'after ≤ 0.10', note: 'R 内可见 xyTopiary 射线命中率（上界）' });
  const c = occlusion.coping.after, d = occlusion.coping.before;
  check('occlusion.coping.willow', c.willow.inside === 0, { after: c.willow.inside, before: d.willow.inside, willowMeshes: [d.willowMeshes, c.willowMeshes], note: '压顶石区 R 内压顶柳遮挡（冻结调色重渲）' });
  check('occlusion.coping.willowBefore', d.willow.inside > 0, { before: d.willow.inside, expect: '> 0（before 阶段压顶柳确实遮住压顶石区）' });
  check('occlusion.tour16.unchanged', occlusion.tour16 && occlusion.tour16.maxDiff <= 12 && occlusion.tour16.over12 === 0, { ...occlusion.tour16, expect: 'maxDiff ≤ 12 且 >12 像素为 0' });
}

// ---------------------------------------------------------------- 4. 源清单守卫
const manifest = {};
{
  const mb = readJSON(`${ROOT}/before/source-manifest.json`), ma = readJSON(`${ROOT}/after/source-manifest.json`);
  const changed = [...new Set([...Object.keys(mb), ...Object.keys(ma)])].filter((k) => mb[k] !== ma[k]).sort();
  const extra = changed.filter((k) => !WHITELIST.includes(k));
  manifest.changed = changed; manifest.whitelist = WHITELIST; manifest.extra = extra;
  check('manifest.whitelist', extra.length === 0 && changed.length > 0, { changed, extra });
}

const failed = checks.filter((c) => !c.pass);
fs.writeFileSync(`${ROOT}/check.json`, JSON.stringify({ generated: new Date().toISOString(), pass: failed.length === 0, checks, boundary, junction, manifest }, null, 2));
fs.writeFileSync(`${ROOT}/occlusion.json`, JSON.stringify(occlusion, null, 2));
fs.writeFileSync(`${ROOT}/junction.json`, JSON.stringify(junction, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} 断言通过${failed.length ? '；失败：' + failed.map((c) => c.id).join(', ') : ''}`);
if (failed.length) process.exitCode = 1;
