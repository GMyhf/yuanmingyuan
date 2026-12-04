// Render the 1-minute showcase video (src/video/sequence.js) frame by frame, then encode.
//
//   node tools/render-video.mjs --w 3840 --h 2160 --spp 16 --quality high               整片（可断点续渲）
//   node tools/render-video.mjs --w 640 --h 360 --spp 2 --out out/video_preview         快速运动预览
//   node tools/render-video.mjs --segments 3,4 ...                                      只渲染某些段（分段渲染）
//   node tools/render-video.mjs --range 7.5-9.5 --w 960 --h 540 --spp 2 --out out/perf/clip   只渲染并编码时间线上的一段
//   node tools/render-video.mjs --shard 0/2 ...                                         把待渲染帧按序号分成 n 份、只做第 k 份
//   node tools/render-video.mjs --encode-only [--audio music.m4a] [--codec h265]          用已有帧重新编码
//   node tools/render-video.mjs --frames 1:0,6:90 --w 960 --h 540 --spp 4               只渲染指定帧（段号从 1 起）验证，不编码
//
// 编码（perf r4 定稿）：
//   --codec h264|h265（默认 h264）  --crf <n>（默认 h264 16 / h265 18；4K 下肉眼无损的量级）  --preset slow
//   像素格式 yuv420p、BT.709 标记、30 fps、+faststart；h265 带 hvc1 标签（QuickTime / Safari 可播）。
//   段与段之间按 sequence.js 的 XFADE 交叉溶解（--transition fadeblack 则经黑场淡出淡入），片头淡入、片尾淡出。
//   --audio <file>（同 --music）混入配乐：--music-start 取段、首尾淡入淡出、响度归一到 −14 LUFS、截到画面长度。
//   4K 母版之外另出一个 1080p 分享版（--no-1080p 关闭）。
//
// macOS（渲染节点）：ffmpeg 自动在 /opt/homebrew/bin、/usr/local/bin 里找（或设 FFMPEG=...）；标题字体按平台
// 自动选（macOS 宋体 Songti.ttc / 黑体，Linux Noto CJK，Windows 宋体），也可 --font <路径> 指定。
// Frames: <out>/seg<NN>/f<NNNN>.png（已有的帧跳过 → 随时可停、可续）。
import puppeteer from 'puppeteer-core';
import { CHROME, gpuArgs } from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startServer } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i]; if (!k.startsWith('--')) continue;
  const n = process.argv[i + 1]; if (n === undefined || n.startsWith('--')) args[k.slice(2)] = true; else { args[k.slice(2)] = n; i++; }
}
const W = Number(args.w || 1920), H = Number(args.h || 1080), SPP = Number(args.spp || 12);
const QUALITY = args.quality || 'high';
const REST_MS = Number(args.rest ?? 1500);
const FRAME_TIMEOUT_MS = Number(args['frame-timeout'] ?? 240) * 1000;
const FRAME_FAILS = new Map();   // "seg:frame" → number of GPU hangs/crashes while rendering it
// --prefail "7:83,7:84" marks frames (1-based segment) that already hung once in an earlier run
for (const s of String(args.prefail || '').split(',').filter(Boolean)) { const [sg, fr] = s.split(':').map(Number); FRAME_FAILS.set(`${sg - 1}:${fr}`, 1); }
let CURRENT_FRAME = null;
const OUT = path.resolve(ROOT, args.out || 'out/video');
fs.mkdirSync(OUT, { recursive: true });
const { FPS, XFADE, SEQUENCE } = await import(pathToFileURL(path.join(ROOT, 'src/video/sequence.js')).href);
const segFilter = args.segments ? String(args.segments).split(',').map(Number) : null; // 1-based
// --frames "1:0,6:90"：只渲染这些帧（段号 1 起、帧号 0 起），用于验证；此时不编码
const frameFilter = args.frames ? new Set(String(args.frames).split(',').map((t) => { const [sg, fr] = t.split(':').map(Number); return `${sg - 1}:${fr}`; })) : null;
// --range "t0-t1"（秒，成片时间线，不含片头字幕卡）：只渲染 / 编码这段画面
const RANGE = args.range ? String(args.range).split('-').map(Number) : null;
// 时间线：第 i 段从 segStart(i) 开始（前一段的最后 XFADE 秒与它交叉溶解）
const segFrames = (i) => Math.round(SEQUENCE[i].dur * FPS);
const segStart = (i) => { let t = 0; for (let j = 0; j < i; j++) t += segFrames(j) / FPS - XFADE; return t; };
/** 第 i 段在 RANGE 内的帧 [f0, f1]（含）；不在范围内返回 null */
function segRange(i) {
  const n = segFrames(i);
  if (!RANGE) return [0, n - 1];
  const t0 = segStart(i);
  const f0 = Math.max(0, Math.ceil((RANGE[0] - t0) * FPS - 1e-6)), f1 = Math.min(n - 1, Math.floor((RANGE[1] - t0) * FPS - 1e-6));
  return f1 >= f0 ? [f0, f1] : null;
}
const SHARD = args.shard ? String(args.shard).split('/').map(Number) : null; // [k, n]

// ffmpeg：PATH 里没有时（macOS 图形会话、launchd）找 Homebrew 的位置
const FFMPEG = process.env.FFMPEG || ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'].find((p) => fs.existsSync(p)) || 'ffmpeg';
// 标题字体：中文标题需要 CJK 字体
function pickFont() {
  if (args.font) return args.font;
  const c = os.platform() === 'darwin'
    ? ['/System/Library/Fonts/Supplemental/Songti.ttc', '/System/Library/Fonts/STHeiti Medium.ttc', '/System/Library/Fonts/PingFang.ttc', '/Library/Fonts/Arial Unicode.ttf', '/System/Library/Fonts/Supplemental/Arial Unicode.ttf']
    : os.platform() === 'win32'
      ? ['C:/Windows/Fonts/simsun.ttc', 'C:/Windows/Fonts/msyh.ttc', 'C:/Windows/Fonts/pala.ttf']
      : ['/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'];
  return c.find((p) => fs.existsSync(p)) || null;
}
/** 结束整棵 Chrome 进程树（含 GPU 进程） */
function killTree(pid) {
  if (!pid) return;
  if (os.platform() === 'win32') { try { execFileSync('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore' }); } catch {} return; }
  try { execFileSync('pkill', ['-9', '-P', String(pid)], { stdio: 'ignore' }); } catch {}
  try { process.kill(pid, 'SIGKILL'); } catch {}
}


const segDir = (i) => path.join(OUT, `seg${String(i + 1).padStart(2, '0')}`);
const framePath = (i, f) => path.join(segDir(i), `f${String(f).padStart(4, '0')}.png`);

// ------------------------------------------------------------------ GPU lock (same scheme as render.mjs)
const LOCKDIR = path.join(ROOT, 'out');
const SLOTS = Number(process.env.GPU_SLOTS || 4);
let lockPath = null;
async function acquire() {
  for (;;) {
    for (let s = 0; s < SLOTS; s++) {
      const p = path.join(LOCKDIR, '.gpu.lock.' + s);
      try { const fd = fs.openSync(p, 'wx'); fs.writeSync(fd, JSON.stringify({ pid: process.pid, time: Date.now(), args: 'render-video' })); fs.closeSync(fd); lockPath = p; return; }
      catch (e) { if (e.code !== 'EEXIST') throw e; try { const info = JSON.parse(fs.readFileSync(p, 'utf8')); process.kill(info.pid, 0); } catch { try { fs.rmSync(p, { force: true }); } catch {} } }
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}
const release = () => { try { if (lockPath) { const i = JSON.parse(fs.readFileSync(lockPath, 'utf8')); if (i.pid === process.pid) fs.rmSync(lockPath, { force: true }); } } catch {} };
process.on('exit', release);
process.on('SIGINT', () => { release(); process.exit(130); });

async function renderFrames() {
  const server = await startServer(0);
  await acquire();
  let browser = null;
  const killBrowser = async () => {
    if (!browser) return;
    const pid = browser.process()?.pid;
    await Promise.race([browser.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
    // kill the whole Chrome process tree (GPU process included) so no GPU memory stays allocated
    killTree(pid);
    browser = null;
  };
  process.on('exit', () => killTree(browser?.process()?.pid));
  for (let attempt = 1; ; attempt++) {
    try {
      const left = await renderAttempt(server, (b) => { browser = b; });
      await killBrowser();
      if (left === 0) break;
    } catch (e) {
      if (CURRENT_FRAME) FRAME_FAILS.set(CURRENT_FRAME, (FRAME_FAILS.get(CURRENT_FRAME) || 0) + 1);
      CURRENT_FRAME = null;
      console.log(`[video] attempt ${attempt} failed: ${e.message} — restarting the browser in 20 s`);
      await killBrowser();
      if (attempt >= 40) throw e;
      await new Promise((r) => setTimeout(r, 20000));
    }
  }
  await server.close();
  release();
}

async function renderAttempt(server, setBrowser) {
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: true, protocolTimeout: 24 * 3600 * 1000,
    args: [...gpuArgs(), '--disable-gpu-watchdog',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--js-flags=--max-old-space-size=16384', '--no-sandbox'],
    defaultViewport: { width: 1280, height: 720 },
  });
  setBrowser(browser);
  const page = await browser.newPage();
  page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !t.includes('Failed to load resource')) console.log('[page:error]', t); else if (t.startsWith('[lod]')) console.log(t); });
  page.on('pageerror', (e) => console.log('[page:error]', e.message));
  const qs = new URLSearchParams({ quality: QUALITY, w: String(W), h: String(H), mode: 'still', shot: '1' });
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${server.port}/index.html?${qs}`, { waitUntil: 'load', timeout: 3600 * 1000 });
  await page.waitForFunction('window.__READY === true || !!window.__RENDER_ERROR', { timeout: 3600 * 1000, polling: 500 });
  const err = await page.evaluate(() => window.__RENDER_ERROR || null);
  if (err) throw new Error(err);
  const info = await page.evaluate(() => window.__videoInfo());
  console.log(`[video] world ready in ${((Date.now() - t0) / 1000).toFixed(0)} s — ${info.segments.length} segments, ${W}x${H}, ${SPP} spp`);
  const jobs = [];
  info.segments.forEach((s, i) => {
    if (segFilter && !segFilter.includes(i + 1)) return;
    const r = segRange(i);
    if (!r) return;
    for (let f = r[0]; f <= r[1]; f++) if (!frameFilter || frameFilter.has(`${i}:${f}`)) jobs.push([i, f]);
  });
  let todo = jobs.filter(([i, f]) => !fs.existsSync(framePath(i, f)));
  if (SHARD) todo = todo.filter((_, k) => k % SHARD[1] === SHARD[0]);
  console.log(`[video] ${jobs.length} frames, ${jobs.length - todo.length} already done, ${todo.length} to render`);
  let n = 0; const tStart = Date.now();
  for (const [i, f] of todo) {
    fs.mkdirSync(segDir(i), { recursive: true });
    const key = `${i}:${f}`;
    const fails = FRAME_FAILS.get(key) || 0;
    if (fails >= 2) {
      // this frame hung the GPU twice: hold the previous frame (1/30 s) instead of losing the deadline
      const src = f > 0 ? framePath(i, f - 1) : framePath(i, f + 1);
      if (fs.existsSync(src)) { fs.copyFileSync(src, framePath(i, f)); console.log(`[video] seg${i + 1} f${f}: held neighbour frame after 2 GPU hangs`); n++; continue; }
    }
    CURRENT_FRAME = key;
    // watchdog: a hung GPU (no driver watchdog in this browser config) would stall forever → restart instead
    let timer;
    const url = await Promise.race([
      // 2nd try of a frame that hung: shift the animation clock slightly (hangs so far were time-specific)
      page.evaluate(async (i, f, spp, ts) => await window.__renderVideoFrame(i, f, spp, ts), i, f, SPP, fails ? 0.37 : 0),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`frame seg${i + 1} f${f} timed out`)), FRAME_TIMEOUT_MS); }),
    ]).finally(() => clearTimeout(timer));
    CURRENT_FRAME = null;
    fs.writeFileSync(framePath(i, f), Buffer.from(url.split(',')[1], 'base64'));
    n++;
    // GPU care: short idle after every frame (thermals on the integrated GPU, keeps the desktop responsive)
    if (REST_MS > 0) await new Promise((r) => setTimeout(r, REST_MS));
    if (n % 10 === 0 || n === todo.length) {
      const per = (Date.now() - tStart) / n / 1000;
      const eta = (todo.length - n) * per;
      console.log(`[video] ${n}/${todo.length} frames  ${per.toFixed(1)} s/frame  ETA ${(eta / 3600).toFixed(2)} h  (seg ${i + 1} f${f})`);
    }
  }
  return 0;
}

function encode() {
  const ff = (a) => execFileSync(FFMPEG, ['-loglevel', 'error', '-y', ...a], { stdio: 'inherit' });
  const CODEC = String(args.codec || 'h264').toLowerCase() === 'h265' || String(args.codec).toLowerCase() === 'hevc' ? 'h265' : 'h264';
  const CRF = Number(args.crf ?? (CODEC === 'h265' ? 18 : 16));
  const PRESET = args.preset || 'slow';
  // 1) 每段（在 RANGE 内、帧齐全的部分）→ 高质量中间文件
  const parts = [];
  for (let i = 0; i < SEQUENCE.length; i++) {
    if (segFilter && !segFilter.includes(i + 1)) continue;
    const r = segRange(i);
    if (!r) continue;
    let f1 = r[0] - 1;
    while (f1 + 1 <= r[1] && fs.existsSync(framePath(i, f1 + 1))) f1++;  // 从 r[0] 起连续存在的帧
    if (f1 < r[1]) { console.log(`[video] seg${i + 1}: 帧不全（${f1 - r[0] + 1}/${r[1] - r[0] + 1}），${RANGE ? '跳过' : '整段跳过'}`); continue; }
    const tag = RANGE ? `_${r[0]}-${r[1]}` : '';
    const p = path.join(OUT, `part${String(i + 1).padStart(2, '0')}${tag}.mp4`);
    // 中间文件比最后一帧新就复用（例如只是换配乐、换编码器）
    const fresh = fs.existsSync(p) && fs.statSync(p).mtimeMs > fs.statSync(framePath(i, r[1])).mtimeMs;
    // 低分辨率渲染的段按输出尺寸放大（Lanczos）
    if (!fresh) ff(['-framerate', String(FPS), '-start_number', String(r[0]), '-i', path.join(segDir(i), 'f%04d.png'), '-frames:v', String(r[1] - r[0] + 1),
      '-vf', `scale=${W}:${H}:flags=lanczos`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '8', '-pix_fmt', 'yuv444p', p]);
    parts.push({ p, i, t0: segStart(i) + r[0] / FPS, dur: (r[1] - r[0] + 1) / FPS });
  }
  if (!parts.length) { console.log('[video] no complete segments to encode'); return; }
  // 2) 段间交叉溶解（时间线上相邻两段的重叠部分；--transition fadeblack 为经黑场）
  const TRANS = args.transition || 'fade';
  const inputs = parts.flatMap((p) => ['-i', p.p]);
  let filter = '', last = '[0:v]', acc = parts[0].dur;
  for (let k = 1; k < parts.length; k++) {
    const ov = +(parts[k - 1].t0 + parts[k - 1].dur - parts[k].t0).toFixed(4);
    if (ov > 1 / FPS) {
      const off = (acc - ov).toFixed(3);
      filter += `${last}[${k}:v]xfade=transition=${TRANS}:duration=${ov.toFixed(3)}:offset=${off}[v${k}];`;
      acc += parts[k].dur - ov;
    } else {
      filter += `${last}[${k}:v]concat=n=2:v=1:a=0[v${k}];`;
      acc += parts[k].dur;
    }
    last = `[v${k}]`;
  }
  const pictureDur = acc;
  const musicArg = args.audio || args.music;
  if (musicArg && !fs.existsSync(musicArg)) console.log(`[video] 找不到配乐 ${musicArg}，不混音`);
  const music = musicArg && fs.existsSync(musicArg) ? musicArg : null;
  // 片头字幕卡（--title [--subtitle]）与片尾（--endtitle，配乐署名 --credit）：黑底；--range 片段不加
  const fontPath = pickFont();
  const titles = !RANGE;
  if (titles && (args.title || args.endtitle) && !fontPath) console.log('[video] 找不到标题字体（--font 指定）；标题将用 ffmpeg 默认字体');
  // drawtext 的 fontfile：冒号要转义（Windows 盘符），整体加单引号（macOS 路径里有空格）
  const FONT = fontPath ? `'${fontPath.replace(/\\/g, '/').replace(/:/g, '\\:')}'` : "''";
  const fadeA = (t0, t1, f) => `'if(lt(t,${t0.toFixed(3)}),0,if(lt(t,${(t0 + f).toFixed(3)}),(t-${t0.toFixed(3)})/${f},if(lt(t,${(t1 - f).toFixed(3)}),1,if(lt(t,${t1.toFixed(3)}),(${t1.toFixed(3)}-t)/${f},0))))'`;
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, '’').replace(/:/g, '\\:');
  const spaced = (s) => String(s).split('').join(' ');
  const PRE = titles && args.title ? 3.6 : 0;
  const POST = titles && (args.endtitle || (music && args.credit)) ? 4.0 : 0;
  const total = PRE + pictureDur + POST;
  const big = Math.round(H * 0.058), small = Math.round(H * 0.021), tiny = Math.round(H * 0.016);
  let text = '';
  if (PRE) {
    text += `,drawtext=fontfile=${FONT}:text='${esc(spaced(args.title))}':fontcolor=0xEDE3CF:fontsize=${big}:x=(w-text_w)/2:y=(h-text_h)/2-${Math.round(H * 0.02)}:alpha=${fadeA(0.5, PRE - 0.25, 0.9)}`;
    if (args.subtitle) text += `,drawtext=fontfile=${FONT}:text='${esc(args.subtitle)}':fontcolor=0xC9B48A:fontsize=${small}:x=(w-text_w)/2:y=(h/2)+${Math.round(H * 0.045)}:alpha=${fadeA(1.0, PRE - 0.25, 0.9)}`;
  }
  if (POST) {
    const t0 = PRE + pictureDur + 0.3, t1 = total - 0.2;
    if (args.endtitle) text += `,drawtext=fontfile=${FONT}:text='${esc(spaced(args.endtitle))}':fontcolor=0xEDE3CF:fontsize=${Math.round(big * 0.75)}:x=(w-text_w)/2:y=(h-text_h)/2-${Math.round(H * 0.03)}:alpha=${fadeA(t0, t1, 0.8)}`;
    if (music && args.credit) text += `,drawtext=fontfile=${FONT}:text='${esc(args.credit)}':fontcolor=0xB9AD98:fontsize=${tiny}:x=(w-text_w)/2:y=(h/2)+${Math.round(H * 0.05)}:alpha=${fadeA(t0 + 0.4, t1, 0.8)}`;
  }
  // 一个 tpad 管两头（两个串联的 tpad 在 xfade 之后会丢掉尾部填充）
  const pad = PRE || POST ? `tpad=start_duration=${PRE}:stop_duration=${POST}:start_mode=add:stop_mode=add:color=black,` : '';
  // 片头淡入（没有字幕卡时很短：开头几帧就是钩子）、片尾淡出；--range 片段也做短淡入淡出
  const fin = RANGE ? 0.25 : PRE ? 1.2 : 0.35, fout = RANGE ? 0.25 : 1.6;
  filter += `${last}${pad}fade=t=in:st=${PRE.toFixed(3)}:d=${fin},fade=t=out:st=${(PRE + pictureDur - fout).toFixed(3)}:d=${fout}${text},format=yuv420p[vout]`;
  const rtag = RANGE ? `_t${RANGE[0]}-${RANGE[1]}` : '';
  const outFile = path.join(OUT, args.name || `yuanmingyuan_${W}x${H}_${CODEC}${rtag}.mp4`);
  const a = [...inputs];
  if (music) a.push('-i', music);
  // 配乐：--music-start <s> 选段（0 = 曲子自己的前奏，只需极短淡入）；响度归一到 −14 LUFS、真峰 −1.5 dB，随画面淡出
  const mStart = Number(args['music-start'] || 0) + (RANGE ? RANGE[0] : 0);
  const fadeIn = mStart > 0 ? 1.5 : 0.2, fadeOut = Math.min(3.5, total * 0.4);
  const audio = music ? `;[${parts.length}:a]atrim=${mStart}:${(mStart + total).toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=${Math.min(fadeIn, total * 0.3).toFixed(2)},afade=t=out:st=${(total - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(2)},loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]` : '';
  a.push('-filter_complex', filter + audio);
  a.push('-map', '[vout]');
  if (music) a.push('-map', '[aout]', '-c:a', 'aac', '-b:a', '256k', '-shortest');
  const venc = CODEC === 'h265'
    ? ['-c:v', 'libx265', '-preset', PRESET, '-crf', String(CRF), '-tag:v', 'hvc1', '-x265-params', 'log-level=error:aq-mode=3:colorprim=bt709:transfer=bt709:colormatrix=bt709']
    : ['-c:v', 'libx264', '-preset', PRESET, '-crf', String(CRF), '-profile:v', 'high', '-tune', 'film'];
  const tags = ['-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-movflags', '+faststart'];
  a.push(...venc, '-r', String(FPS), ...tags, outFile);
  ff(a);
  if (H > 1080 && !args['no-1080p']) {
    // 4K 母版旁边再出一个 1080p 分享版
    const hd = outFile.replace(/\.mp4$/, '_1080p.mp4');
    ff(['-i', outFile, '-vf', 'scale=1920:1080:flags=lanczos', '-c:v', 'libx264', '-preset', PRESET, '-crf', '17', '-profile:v', 'high', ...tags, '-c:a', 'copy', hd]);
    console.log(`[video] wrote ${path.relative(ROOT, hd)}`);
  }
  const mb = (fs.statSync(outFile).size / 1048576).toFixed(1);
  console.log(`[video] wrote ${path.relative(ROOT, outFile)} (${total.toFixed(2)} s, ${CODEC} crf ${CRF}, ${mb} MB${music ? ', with music' : ''})`);
}

if (!args['encode-only']) await renderFrames();
if (frameFilter) console.log('[video] --frames：只渲染了指定帧，跳过编码');
else encode();
