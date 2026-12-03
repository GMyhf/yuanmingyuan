// Bake heavy procedural geometry to generated/*.bin (see src/core/cache.js).
//   node tools/bake.mjs <name>   → imports src/bake/<name>.js, calls its bake(), writes every geometry
//                                  that went through loadOrBuild() during that call.
//   node tools/bake.mjs all      → 烘焙 src/bake/ 下的全部条目（每项一个子进程、并行；喷泉雕塑再拆成
//                                  几组），最后列出 generated/ 里本次写出的文件和"本次没有产出"的旧文件。
//     --jobs N      并行进程数（默认 = CPU 核数的一半，最多 6）
//     --skip a,b    跳过某些条目        --prune    删除本次没有产出的旧版本文件（默认只列出）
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
    const p = spawn(process.execPath, ['--max-old-space-size=12288', fileURLToPath(import.meta.url), job.name], { cwd: ROOT, env: { ...process.env, ...job.env } });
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
  const stale = all.filter((f) => !written.has(f));
  if (stale.length) {
    console.log(`[bake] 本次没有产出的旧文件 ${stale.length} 个${opt('prune', false) ? '（--prune：已删除）' : '（加 --prune 删除）'}：`);
    for (const f of stale) { console.log('  ' + f); if (opt('prune', false)) fs.rmSync(path.join(GEN, f)); }
  }
  console.log(`[bake] all done in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${(total / 1e6).toFixed(0)} MB${failed.length ? '; FAILED: ' + failed.join(', ') : ''}`);
  if (failed.length) process.exit(1);
}
