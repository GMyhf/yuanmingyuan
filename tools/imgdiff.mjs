// 两张图的差异（perf r4，A/B 验证用）：打印 PSNR / MSE，可选写放大 8 倍的差异图。
//   node tools/imgdiff.mjs out/perf/a/shot1.png out/perf/b/shot1.png [out/perf/diff1.png]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const [a, b, out] = process.argv.slice(2);
if (!a || !b) { console.log('用法: node tools/imgdiff.mjs A.png B.png [diff.png]'); process.exit(2); }
const FFMPEG = process.env.FFMPEG || ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'].find((p) => fs.existsSync(p)) || 'ffmpeg';
const r = spawnSync(FFMPEG, ['-hide_banner', '-i', a, '-i', b, '-lavfi', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' });
const line = (r.stderr || '').split('\n').find((l) => l.includes('PSNR')) || r.stderr;
console.log(`[imgdiff] ${a} vs ${b}: ${line.trim()}`);
if (out) {
  spawnSync(FFMPEG, ['-loglevel', 'error', '-y', '-i', a, '-i', b, '-filter_complex', 'blend=all_mode=difference,lutrgb=r=val*8:g=val*8:b=val*8', out]);
  console.log(`[imgdiff] wrote ${out}`);
}
