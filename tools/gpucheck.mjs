// 检查无头 Chrome 的 WebGL2 是否走硬件 GPU（而非 SwiftShader 软件渲染）。
//   node tools/gpucheck.mjs        （渲染节点上：tools/remote.sh node tools/gpucheck.mjs）
import puppeteer from 'puppeteer-core';
import { CHROME, ANGLE, gpuArgs } from './browser.mjs';

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: [...gpuArgs(), '--no-sandbox'] });
try {
  const page = await browser.newPage();
  const info = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { webgl2: false };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      webgl2: true,
      vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      floatRT: !!gl.getExtension('EXT_color_buffer_float'),
    };
  });
  const soft = /swiftshader|llvmpipe|software/i.test(info.renderer || '');
  console.log(JSON.stringify({ chrome: CHROME, angle: ANGLE, ...info, hardware: info.webgl2 && !soft }, null, 2));
  if (!info.webgl2 || soft) process.exitCode = 1;
} finally { await browser.close(); }
