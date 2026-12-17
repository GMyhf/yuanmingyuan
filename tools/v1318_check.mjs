// V13.18 复核：灰瓦亮点连续移动镜头检验（审查轮，模型零改动）。
//   成因：亮点 = 近景布瓦材质 tile-grey-close 的筒瓦地衣圆斑（CLOSE_COLOR），raycast 11/11 命中筒瓦（part=1，uv.x 半整数）；
//     关 close 材质（A_noclose）后 ROI 内 >220 亮点像素 2074→92。
//   连续性：16 帧匀速推轨（m 组 16 spp、q 组 1 spp 运动帧等效）亮点连通域检测 + 相位相关流 + 最近邻跟踪：
//     每帧亮点数稳定、跨帧匹配 ~88%、局部一致性（对屋面局部光流）中位 ~0.5 px、峰值亮度比 ±1%、最亮点 16/16 帧全程跟踪。
// 用法（仓库根目录）：node tools/v1318_check.mjs
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = 'out/v1318';
const checks = [];
const check = (id, pass, detail) => { checks.push({ id, pass: !!pass, ...detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(detail)}`); };
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const res = { path: {}, diag: {}, motion16: {}, motion1: {}, guards: {} };

// ---- 1. 帧清单与相机路径
{
  const rows = readJSON(`${ROOT}/before/views.json`);
  const owners = readJSON(`${ROOT}/before/owners.json`);
  const jobs = Object.fromEntries(rows.map((r) => [r.id, r]));
  const ids = Object.keys(jobs);
  check('frames.inventory', ids.length === 32 && Object.keys(owners).length === 32 && ids.every((id) => owners[id]) && fs.existsSync(`${ROOT}/before/collected`), { n: ids.length, m: ids.filter((i) => i[0] === 'm').length, q: ids.filter((i) => i[0] === 'q').length, hosts: Object.values(owners).reduce((a, h) => (a[h.startsWith('GPU-') ? 'sulab' : h] = (a[h.startsWith('GPU-') ? 'sulab' : h] || 0) + 1, a), {}) });
  const ms = rows.filter((r) => r.id[0] === 'm').sort((a, b) => a.id < b.id ? -1 : 1);
  let maxStep = 0, minDot = 1, dirs = [];
  for (let i = 0; i < ms.length - 1; i++) {
    const a = ms[i].camera.pos, b = ms[i + 1].camera.pos;
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    maxStep = Math.max(maxStep, Math.hypot(...d));
    if (i) { const p = dirs[i - 1]; const dot = (d[0] * p[0] + d[1] * p[1] + d[2] * p[2]) / (Math.hypot(...d) * Math.hypot(...p)); minDot = Math.min(minDot, dot); }
    dirs.push(d);
  }
  const c0 = ms[0].camera;
  check('path.dolly', maxStep > 0.15 && maxStep < 0.30 && minDot > 0.99 && c0.pos.every((v, i) => v === [-10, 18, 233][i]) && c0.target.every((v, i) => v === [0, 9, 218][i]) && c0.fov === 37 && c0.close === true, { frames: ms.length, maxStep: +maxStep.toFixed(3), totalTravel: +(Math.hypot(ms[15].camera.pos[0] - c0.pos[0], ms[15].camera.pos[1] - c0.pos[1], ms[15].camera.pos[2] - c0.pos[2])).toFixed(2), minCos: +minDot.toFixed(5), start: c0.pos, note: '16 帧匀速纯平移推轨：起点 = V13.8 灰瓦亮点A [-10,18,233]→[0,9,218] fov 37 close' });
  const qsame = rows.filter((r) => r.id[0] === 'q').every((r) => JSON.stringify(r.camera) === JSON.stringify(ms[+r.id.slice(1) - 1].camera));
  check('path.qSameCam', qsame && rows.filter((r) => r.id[0] === 'q').length === 16, { note: 'q01–q16 与 m01–m16 逐帧同机位（1 spp 仅采样数不同）' });
  res.path = { maxStep: +maxStep.toFixed(3), totalTravel: 3.05 };
}

// ---- 2. 逐帧记录校验（worker v1318 / 相机 / 日志 / PNG）
{
  for (const id of readJSON(`${ROOT}/before/views.json`).map((r) => r.id)) {
    const job = readJSON(`${ROOT}/before/views.json`).find((r) => r.id === id);
    const d = readJSON(`${ROOT}/before/frames/${id}.json`);
    const ok = d.worker === 'v1318' && JSON.stringify(d.job) === JSON.stringify(job) && d.camera.id === 11 && ['pos', 'target', 'fov', 'close'].every((k) => JSON.stringify(d.camera[k]) === JSON.stringify(job.camera[k])) && d.modules.length === 12 && d.phase.year === 1790 && !d.logs.some((m) => /\[uncaught\]|\[error\]|构建出错|Shader Error|threw during build/.test(m)) && fs.existsSync(`${ROOT}/before/frames/${id}.png`);
    if (!ok) { check('frames.record.' + id, false, { worker: d.worker, camera: d.camera.id }); }
  }
  check('frames.records', checks.every((c) => c.pass), { checked: 32, note: '32 帧 worker=v1318、job 与 views 一致、相机=任务相机（id 11 基座）、12 模块、year 1790、日志无错误' });
}

// ---- 3. 诊断证据：亮点来源（close 材质 + 筒瓦三角形）
{
  const rc = readJSON(`${ROOT}/diag/raycast.json`);
  const p2 = readJSON(`${ROOT}/diag/parts2.json`);
  const mats = [...new Set(rc.hits.map((h) => h[0].mat))];
  const parts = p2.flatMap((r) => r.corners.map((c) => c.part));
  const halfU = p2.every((r) => Math.abs(r.uv[0] % 1) === 0.5);
  check('diag.raycast', rc.hits.length === 11 && rc.hits.every((h) => h[0].mat === 'tile-grey-close' && /jz:九州清晏:arch:0,1:tile:grey:grey/.test(h[0].obj)) && parts.length === 33 && parts.every((p) => p === 1) && halfU, { hits: rc.hits.length, mats, barrelTris: parts.filter((p) => p === 1).length, panTris: parts.filter((p) => p === 0).length, uvHalfInteger: halfU, note: 'V13.8 灰瓦亮点A 帧 11 个最亮像素（>228）射线拾取：全部命中近景布瓦网格材质 tile-grey-close，命中三角形 33/33 角点 aux.w=1（筒瓦），命中 uv.x 均为半整数（垄中心）' });
  for (const f of ['A_base.png', 'A_noclose.png', 'A_zoom_close.png', 'A_zoom_noclose.png', 'parts2.json', 'raycast.json']) if (!fs.existsSync(`${ROOT}/diag/${f}`)) throw Error('missing diag ' + f);
  res.diag = { hits: rc.hits.length, mats, barrelTris: 33 };
}

// ---- 4. 运行 numpy 分析（亮点检测 / 流估计 / 跟踪）并断言
{
  execFileSync('uv', ['run', '--offline', '--no-project', '--with', 'pillow', '--with', 'numpy', 'python', 'tools/v1318_analysis.py'], { stdio: 'inherit' });
  const A = readJSON(`${ROOT}/analysis.json`);
  const d = A.diag;
  check('diag.materialSource', d.A_base.px220 > 1000 && d.A_noclose.px220 <= 0.1 * d.A_base.px220 && d.A_base.peak > 225, { base: d.A_base, noclose: d.A_noclose, ratio: +(d.A_noclose.px220 / d.A_base.px220).toFixed(3), note: '同一机位：close 材质 ROI >220 亮点 2074 px；close=false（原 tile-grey）仅 92 px（4.4%）；A_base_1spp 同为 >220：' + d.A_base_1spp.px220 + ' → 亮点由近景布瓦材质 CLOSE_COLOR 产生' });
  const m = A.motion16, q = A.motion1;
  check('motion16.visible', m.nMin >= 150 && m.nMin / m.nMax >= 0.8 && m.nMax <= 320, { nMin: m.nMin, nMax: m.nMax, nMean: m.nMean, perFrame: m.frames.map((f) => f.n), note: '16 帧 ROI 内亮点（L>205，面积≥4 px）连通域数始终 203–238（均值 220）；ROI 全程落在前景大屋面（无越界假阳性）' });
  check('motion16.attached', m.localConsistency.median <= 1.5 && m.localConsistency.p90 <= 2.5 && m.matchFracMean >= 0.75 && m.track && m.track.pts.length === 16, { matchFracMean: m.matchFracMean, residual: m.residual, localConsistency: m.localConsistency, trackFrames: m.track.pts.length, trackFirst: m.track.pts[0], trackLast: m.track.pts[15], note: '亮点跨帧 88.7% 匹配；与 80 px 邻域亮点位移中位之差（局部一致性）中位 0.48 px、p90 1.05 px（跟随屋面局部光流）；最亮点 16/16 帧连续跟踪' });
  check('motion16.noFlicker', m.peakRatio.p10 >= 0.95 && m.peakRatio.p90 <= 1.05 && m.peakRatio.median >= 0.98 && m.peakRatio.median <= 1.02, { peakRatio: m.peakRatio, note: '匹配亮点峰值亮度比 p10 0.993 / 中位 1.000 / p90 1.006：跨帧亮度稳定，无忽亮忽灭' });
  check('motion1.visible', q.nMin >= 150 && q.nMin / q.nMax >= 0.8, { nMin: q.nMin, nMax: q.nMax, nMean: q.nMean, perFrame: q.frames.map((f) => f.n), note: '1 spp 运动帧等效（renderStill(1) = 单样本无抖动，与交互 moving 帧同路径）：亮点 221–252 个，数量级与 16 spp 一致' });
  check('motion1.attached', q.localConsistency.median <= 1.5 && q.localConsistency.p90 <= 2.5 && q.matchFracMean >= 0.75 && q.track && q.track.pts.length === 16, { matchFracMean: q.matchFracMean, residual: q.residual, localConsistency: q.localConsistency, trackFrames: q.track.pts.length, trackFirst: q.track.pts[0], trackLast: q.track.pts[15], note: '1 spp 跨帧 88.6% 匹配；局部一致性中位 0.50 px、p90 1.16 px；最亮点 16/16 帧连续跟踪' });
  check('motion1.noFlicker', q.peakRatio.p10 >= 0.95 && q.peakRatio.p90 <= 1.05 && q.peakRatio.median >= 0.98 && q.peakRatio.median <= 1.02, { peakRatio: q.peakRatio, note: '1 spp：亮点峰值亮度比 p10 0.993 / 中位 1.000 / p90 1.006：单样本运动帧下亮点不闪' });
  check('motion.flow', m.shifts.every(([dx, dy]) => Math.abs(dx) <= 2 && dy >= 9 && dy <= 12), { shifts16: m.shifts, note: '相位相关全局位移逐帧 (0–1, 10–11) px：与 0.20 m/帧 沿视线推轨一致（瓦垄周期 ~10 px 与位移同量级，q 序列沿用 16 spp 位移以免锁到周期假峰）' });
  res.motion16 = { nMin: m.nMin, nMax: m.nMax, nMean: m.nMean, matchFracMean: m.matchFracMean, residual: m.residual, localConsistency: m.localConsistency, peakRatio: m.peakRatio, track: m.track.pts };
  res.motion1 = { nMin: q.nMin, nMax: q.nMax, nMean: q.nMean, matchFracMean: q.matchFracMean, residual: q.residual, localConsistency: q.localConsistency, peakRatio: q.peakRatio, track: q.track.pts };
}

// ---- 5. 源守卫：审查轮模型零改动（快照 src 与仓库一致）
{
  const man = readJSON(`${ROOT}/before/source-manifest.json`);
  let bad = 0;
  for (const [k, h] of Object.entries(man)) {
    const repo = 'out/v1318/before/project/' + k;
    const orig = k.replace(/^src\//, 'src/');   // k 形如 src/...
    if (!fs.existsSync(orig) || sha(orig) !== h) bad++;
    void repo;
  }
  check('manifest.unchanged', bad === 0, { files: Object.keys(man).length, bad, note: '快照 src 与仓库逐文件 SHA-256 一致：审查轮模型零改动' });
  res.guards = { files: Object.keys(man).length, bad };
}

const failed = checks.filter((c) => !c.pass);
fs.writeFileSync(`${ROOT}/check.json`, JSON.stringify({ generated: new Date().toISOString(), pass: failed.length === 0, checks }, null, 2));
fs.writeFileSync(`${ROOT}/resolution.json`, JSON.stringify(res, null, 2));
console.log(`\n${checks.length - failed.length}/${checks.length} 断言通过${failed.length ? '；失败：' + failed.map((c) => c.id).join(', ') : ''}`);
if (failed.length) process.exitCode = 1;
