// Bake heavy procedural geometry to generated/*.bin (see src/core/cache.js).
//   node tools/bake.mjs <name>   → imports src/bake/<name>.js, calls its bake(), writes every geometry
//                                  that went through loadOrBuild() during that call.
//   node tools/bake.mjs all      → 烘焙 src/bake/ 下的全部条目（每项一个子进程、并行；喷泉雕塑再拆成
//                                  几组），最后列出 generated/ 里本次写出的文件和"本次没有产出"的旧文件。
//     --jobs N      并行进程数（默认 = CPU 核数的一半，最多 6）
//     --skip a,b    跳过某些条目        --prune    删除本次没有产出的旧版本文件（默认只列出）
//     --dry         只生成、不写文件：列出"当前生成器会产出的文件名"与 generated/ 里的旧文件（清理前核对用）
//                   --dry --prune：不重写文件，只删除旧文件（perf r5；有任务失败时不删）
//     --keep f.json 另外保留这些名字（render.mjs --cache-used 导出的页面实际用到的烘焙名）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GEN = path.join(ROOT, 'generated');
const name = process.argv[2];
if (!name) { console.log('usage: node tools/bake.mjs <name> | all [--jobs N] [--skip a,b] [--prune]'); process.exit(1); }
const argv = process.argv.slice(3);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };

if (name === 'all') await bakeAll();
else await bakeOne(name);

async function bakeOne(name) {
  const { serializeGeometry, bakeRegistry } = await import(pathToFileURL(path.join(ROOT, 'src/core/cache.js')).href);
  const mod = await import(pathToFileURL(path.join(ROOT, 'src/bake', `${name}.js`)).href);
  const t0 = Date.now();
  const results = await mod.bake();
  fs.mkdirSync(GEN, { recursive: true });
  // bake() may return { name: geometry } or rely on loadOrBuild registrations
  const entries = results && typeof results === 'object' ? Object.entries(results) : [];
  for (const [key, geo] of bakeRegistry) {
    if (!entries.find(([k]) => k === key)) entries.push([key, geo]);
  }
  for (const [key, geo] of entries) {
    if (process.env.BAKE_DRY) { console.log(`[bake] ${key}: 0.0 MB (dry), ${geo.attributes.position.count} verts`); continue; }
    const buf = Buffer.from(serializeGeometry(geo));
    fs.writeFileSync(path.join(GEN, `${key}.bin`), buf);
    console.log(`[bake] ${key}: ${(buf.length / 1e6).toFixed(1)} MB, ${geo.attributes.position.count} verts`);
  }
  console.log(`[bake] done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

async function bakeAll() {
  const t0 = Date.now();
  const skip = String(opt('skip', '') || '').split(',').filter(Boolean);
  const names = fs.readdirSync(path.join(ROOT, 'src/bake')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).filter((n) => !skip.includes(n));
  // 任务列表：喷泉雕塑（十二生肖 + 鹿犬，三档 LOD）最慢，拆成四组并行
  const jobs = [];
  for (const n of names) {
    if (n === 'fountains') {
      for (const only of ['rat,ox,tiger,rabbit', 'dragon,snake,horse,goat', 'monkey,rooster,dog,pig', 'deer,hound']) jobs.push({ name: n, env: { FOUNTAINS_ONLY: only }, label: `fountains[${only}]` });
    } else jobs.push({ name: n, env: {}, label: n });
  }
  const J = Math.max(1, Number(opt('jobs', 0)) || Math.min(6, Math.max(2, Math.floor(os.cpus().length / 2))));
  console.log(`[bake] all: ${jobs.length} jobs (${names.join(', ')}), ${J} parallel`);
  const written = new Set();
  const failed = [];
  let next = 0;
  const runJob = (job) => new Promise((resolve) => {
    const t1 = Date.now();
    const p = spawn(process.execPath, ['--max-old-space-size=12288', fileURLToPath(import.meta.url), job.name], { cwd: ROOT, env: { ...process.env, ...job.env, ...(opt('dry', false) ? { BAKE_DRY: '1' } : {}) } });
    let buf = '';
    const onData = (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        const m = /^\[bake\] ([^:\s]+): [\d.]+ MB/.exec(line);
        if (m) written.add(m[1] + '.bin');
        if (/error|Error|warn/i.test(line) || m) console.log(`  [${job.label}] ${line}`);
      }
    };
    p.stdout.on('data', onData); p.stderr.on('data', onData);
    p.on('close', (code) => {
      console.log(`[bake] ${job.label}: ${code === 0 ? 'ok' : 'FAILED (' + code + ')'} in ${((Date.now() - t1) / 1000).toFixed(1)} s`);
      if (code !== 0) failed.push(job.label);
      resolve();
    });
  });
  const worker = async () => { while (next < jobs.length) await runJob(jobs[next++]); };
  await Promise.all(Array.from({ length: Math.min(J, jobs.length) }, worker));

  // 清单
  const all = fs.existsSync(GEN) ? fs.readdirSync(GEN).filter((f) => f.endsWith('.bin')).sort() : [];
  let total = 0;
  console.log(`\n[bake] generated/ — 本次写出 ${written.size} 个文件：`);
  for (const f of all) if (written.has(f)) { const s = fs.statSync(path.join(GEN, f)).size; total += s; console.log(`  ${f}  ${(s / 1e6).toFixed(1)} MB`); }
  const keepF = opt('keep', null);
  const keep = new Set(keepF && fs.existsSync(keepF) ? JSON.parse(fs.readFileSync(keepF, 'utf8')).map((n) => n + '.bin') : []);
  for (const f of all) if (keep.has(f) && !written.has(f)) console.log(`  ${f}  （--keep：页面在用、本次未产出）`);
  if (opt('dry', false)) console.log(`[bake] --dry：当前生成器产出 ${written.size} 个名字，其中 generated/ 里已有 ${all.filter((f) => written.has(f)).length} 个`);
  const stale = all.filter((f) => !written.has(f) && !keep.has(f));
  // perf r5：--dry --prune = 只按"当前生成器会产出的名字"清理旧文件，不重写在用的文件。
  // 任何一个烘焙任务失败时不删除（失败任务的产物不在 written 里，会被误判为旧文件）。
  const prune = opt('prune', false) && !failed.length;
  if (opt('prune', false) && failed.length) console.log('[bake] 有任务失败：本次不执行 --prune');
  const sizeOf = (list) => list.reduce((s, f) => s + fs.statSync(path.join(GEN, f)).size, 0);
  console.log(`[bake] generated/ 清理前：${all.length} 个文件，${(sizeOf(all) / 1e6).toFixed(0)} MB`);
  if (stale.length) {
    console.log(`[bake] 本次没有产出的旧文件 ${stale.length} 个，${(sizeOf(stale) / 1e6).toFixed(0)} MB${prune ? '（--prune：已删除）' : '（加 --prune 删除）'}：`);
    for (const f of stale) { console.log('  ' + f); if (prune) fs.rmSync(path.join(GEN, f)); }
  }
  if (prune) { const left = fs.readdirSync(GEN).filter((f) => f.endsWith('.bin')); console.log(`[bake] generated/ 清理后：${left.length} 个文件，${(sizeOf(left) / 1e6).toFixed(0)} MB`); }
  console.log(`[bake] all done in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${(total / 1e6).toFixed(0)} MB${failed.length ? '; FAILED: ' + failed.join(', ') : ''}`);
  if (failed.length) process.exit(1);
}
