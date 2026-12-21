// 仓库静态检查：不需要 GPU、浏览器或 node_modules。
// 用法：npm run check
//   语法（JS / Python / Shell）、src 与页面的相对导入、Markdown 站内链接（out/ 不入库，跳过）、serve.mjs 行为。
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);

const run = (cmd, args, input) => new Promise((resolve) => {
  const child = execFile(cmd, args, { maxBuffer: 1 << 26 }, (err, stdout, stderr) => resolve({ err, stdout, stderr }));
  child.stdin.on('error', () => {}); // 命令不存在时由 err 报告
  child.stdin.end(input ?? '');
});
const git = await run('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
if (git.err) throw git.err;
const files = [...new Set(git.stdout.split('\0'))].filter((f) => f && fs.existsSync(f));
const ext = (...e) => files.filter((f) => e.includes(path.extname(f)));
const errors = [];

async function each(list, fn) {
  const queue = [...list];
  await Promise.all(Array.from({ length: Math.min(8, os.availableParallelism()) }, async () => {
    while (queue.length) await fn(queue.pop());
  }));
}

async function js() {
  const list = ext('.js', '.mjs');
  await each(list, async (f) => {
    const { err, stderr } = await run(process.execPath, ['--check', f]);
    if (err) errors.push(`${f}: ${stderr || err.message}`);
  });
  return `${list.length} JS`;
}

async function python() {
  const list = ext('.py');
  const code = `import sys,ast
bad=0
for f in sys.stdin.read().split('\\0'):
    try:
        with open(f,'rb') as h: ast.parse(h.read(),f)
    except SyntaxError as e: print(f"{f}:{e.lineno}: {e.msg}"); bad=1
sys.exit(bad)`;
  const { err, stdout, stderr } = await run('python3', ['-W', 'ignore', '-c', code], list.join('\0'));
  if (err) errors.push(stdout.trim() || stderr || err.message);
  return `${list.length} Python`;
}

async function shell() {
  const list = ext('.sh');
  await each(list, async (f) => {
    const { err, stderr } = await run('bash', ['-n', f]);
    if (err) errors.push(stderr || `${f}: ${err.message}`);
  });
  return `${list.length} Shell`;
}

// tools/ 里不少脚本在浏览器页面内导入，或引用 out/ 的冻结快照，静态路径无法判断，只查 src 与两个页面。
function imports() {
  const list = files.filter((f) => /^src\/.*\.m?js$/.test(f) || f === 'index.html' || f === 'gallery.html');
  let n = 0;
  for (const f of list) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\bsrc=)(["'])([./][^"'\n]*)\1/g)) {
      const spec = m[2].split('?')[0];
      const target = spec.startsWith('/') ? spec.slice(1) : path.join(path.dirname(f), spec);
      n++;
      if (!fs.existsSync(target)) errors.push(`${f}: 导入不存在 ${m[2]}`);
    }
  }
  return `${n} 处导入`;
}

function links() {
  let n = 0;
  for (const f of ext('.md')) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/\]\(<?([^)>\s]+)/g)) {
      const raw = m[1].split('#')[0];
      if (!raw || /^\w+:/.test(raw)) continue;
      let target;
      try { target = path.join(path.dirname(f), decodeURIComponent(raw)); } catch { errors.push(`${f}: 链接编码有误 ${raw}`); continue; }
      if (target.split(path.sep)[0] === 'out') continue;
      n++;
      if (!fs.existsSync(target)) errors.push(`${f}: 链接失效 ${raw}`);
    }
  }
  return `${n} 个站内链接`;
}

async function server() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ymy-check-'));
  const root = path.join(dir, 'site');
  fs.mkdirSync(root); fs.mkdirSync(root + '-other');
  fs.writeFileSync(path.join(root, 'a.mp4'), '012345');
  fs.writeFileSync(path.join(root + '-other', 'x.txt'), 'x');
  const s = await startServer(0, root);
  const get = (url, headers = {}) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: s.port, path: url, headers }, (r) => {
      let body = ''; r.on('data', (d) => { body += d; }); r.on('end', () => resolve(`${r.statusCode} ${body}`));
    }).on('error', reject);
  });
  const cases = [
    ['/a.mp4', undefined, '200 012345'],
    ['/a.mp4', 'bytes=1-2', '206 12'],
    ['/a.mp4', 'bytes=-2', '206 45'],
    ['/a.mp4', 'bytes=9-', '416 '],
    ['/..%2fsite-other/x.txt', undefined, '403 '], // 同前缀的同级目录
  ];
  try {
    for (const [url, range, want] of cases) {
      const got = await get(url, range ? { range } : {});
      if (got !== want) errors.push(`serve.mjs ${url} ${range ?? ''}: 期望 ${want}，得到 ${got}`);
    }
  } finally {
    await s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return `${cases.length} 项服务器用例`;
}

const summary = await Promise.all([js(), python(), shell(), imports(), links(), server()]);
if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`检查未通过：${errors.length} 处`);
  process.exitCode = 1;
} else console.log(`检查通过：${summary.join('、')}`);
