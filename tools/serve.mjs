// Minimal static file server (no caching) used by the render harness and for interactive viewing.
// Usage: node tools/serve.mjs [port]   → http://localhost:8080/?shot=3
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.glsl': 'text/plain',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
  '.md': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

// 单段 Range（视频拖动进度需要）。返回 null = 忽略并回整个文件；false = 越界（416）
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!m || (!m[1] && !m[2])) return null;
  if (m[1] && m[2] && Number(m[1]) > Number(m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start < size ? { start, end } : false;
}

export function startServer(port = 0, root = ROOT) {
  const server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      let p = decodeURIComponent(url.pathname);
      if (p === '/') p = '/index.html';
      if (p === '/favicon.ico') { res.writeHead(204); res.end(); return; } // 浏览器自动请求，避免 404 噪声
      const file = path.join(root, p);
      // 比较时带上分隔符：否则 ../<根目录名>-xxx 这样的同级目录也能通过
      if (!file.startsWith(path.resolve(root) + path.sep)) { res.writeHead(403); res.end(); return; }
      fs.stat(file, (err, st) => {
        if (err || !st.isFile()) { res.writeHead(404); res.end('not found: ' + p); return; }
        const headers = {
          'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store',
          'Accept-Ranges': 'bytes',
        };
        const range = parseRange(req.headers.range, st.size);
        if (range === false) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); res.end(); return; }
        if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${st.size}`;
        headers['Content-Length'] = range ? range.end - range.start + 1 : st.size;
        res.writeHead(range ? 206 : 200, headers);
        if (req.method === 'HEAD') { res.end(); return; }
        // pipeline：读取出错或客户端中断时关闭文件句柄，不让进程崩溃
        pipeline(fs.createReadStream(file, range || {}), res, () => {});
      });
    } catch (e) {
      res.writeHead(400); res.end(String(e));
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject); // 端口被占用等
    server.listen(port, '127.0.0.1', () => {
      resolve({ port: server.address().port, close: () => new Promise((r) => { server.close(r); server.closeAllConnections?.(); }) });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] || 8080);
  startServer(port).then(({ port }) => {
    console.log(`Serving ${ROOT} at http://localhost:${port}/`);
    console.log(`  交互浏览：http://localhost:${port}/?shot=3   （鼠标环绕；1-9 切镜头；P 复制机位；?quality=high、?scale=1 满分辨率、?degrade=0 关运动降级）`);
  }, (e) => {
    console.error(e.code === 'EADDRINUSE' ? `端口 ${port} 已被占用，换一个：node tools/serve.mjs ${port + 1}` : e);
    process.exitCode = 1;
  });
}
