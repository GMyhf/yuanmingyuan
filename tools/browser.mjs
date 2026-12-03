// 浏览器与 GPU 后端的平台适配（athenaion 原版只支持 Windows）。
//   macOS：Chrome + ANGLE metal（渲染节点：M4 Max）
//   Linux：Chrome + ANGLE vulkan（本机 AMD 核显，备用）
//   Windows：Chrome/Edge + ANGLE d3d11
// 可用环境变量 CHROME / ANGLE 覆盖。
import fs from 'node:fs';

const CANDIDATES = {
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'],
  win32: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'],
};
const DEFAULT_ANGLE = { darwin: 'metal', linux: 'vulkan', win32: 'd3d11' };

export const CHROME = process.env.CHROME || (CANDIDATES[process.platform] || []).find((p) => fs.existsSync(p));
export const ANGLE = process.env.ANGLE || DEFAULT_ANGLE[process.platform] || 'default';

// 各平台通用的 GPU 启动参数
export function gpuArgs() {
  const a = ['--use-angle=' + ANGLE, '--enable-gpu', '--ignore-gpu-blocklist'];
  if (process.platform === 'linux') a.push('--enable-features=Vulkan', '--use-vulkan', '--ozone-platform=headless');
  return a;
}
