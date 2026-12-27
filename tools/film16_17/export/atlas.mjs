// Rasterize the repository's own painters offline, in a disposable browser profile.
import puppeteer from 'puppeteer-core';
import {readFile, writeFile, mkdtemp} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {dirname, join} from 'node:path';

const [executablePath, dest] = process.argv.slice(2);
const source = file => readFile(new URL('../../../src/' + file, import.meta.url), 'utf8');
const rng = (await source('core/rng.js')).replace(/export /g, '');
const paint = await source('materials/painted.js');
const leaf = await source('vegetation/atlas.js');
const strip = text => text.replace(/^import .*$/gm, '').replace(/^export /gm, '');
const end = paint.indexOf('const HEAD =');
if (end < 0) throw Error('Atlas builder changed');
// Some Edge builds exit without printing the endpoint on stderr. Read the port from
// the private profile instead. Never attach to the user's existing browser.
const profile = await mkdtemp(join(dirname(dest), 'canvas-'));
const child = spawn(executablePath, [
  '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-component-update',
  '--disable-background-networking', '--disable-extensions', '--disable-sync', '--disable-gpu',
  '--mute-audio', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
  '--user-data-dir=' + profile, 'about:blank',
], {windowsHide:true, stdio:'ignore'});
const exited = new Promise(resolve => child.once('exit', resolve));
let browser;
try {
  // On Windows the Edge launcher may exit successfully before its browser is ready.
  for (let i = 0; i < 300 && !child.exitCode; i++) {
    const data = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
    const [port, endpoint] = data.split(/\r?\n/);
    if (/^\d+$/.test(port) && /^\/devtools\/browser\/[0-9a-f-]+$/i.test(endpoint)) {
      browser = await puppeteer.connect({browserWSEndpoint:'ws://127.0.0.1:' + port + endpoint});
      break;
    }
    await delay(100);
  }
  if (!browser) throw Error('Could not start the offline canvas browser');
  const page = await browser.newPage();
  await page.setOfflineMode(true);
  // Narrow stand-ins expose just the Canvas used to construct each Three texture.
  await page.evaluate(s => {
    window.painted = Function(s)();
  }, 'const THREE={CanvasTexture:class{constructor(o){this.image=o}}};\n' + rng + '\n' +
     strip(paint.slice(0, end)) + '\nreturn buildAtlas(false);');
  await page.evaluate(s => {
    window.leaves = Function(s)();
  }, 'const THREE={DataTexture:class{}};\n' + rng + '\n' + strip(leaf) + '\nreturn debugAtlasCanvas;');

  for (const key of ['map', 'mask', 'conifer', 'leaf', 'willow']) {
    const data = await page.evaluate(k => {
      let canvas = window.painted[k]?.image;
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = canvas.height = 2048;
        canvas.getContext('2d').drawImage(window.leaves(k), 0, 0);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, key);
    const file = (['map', 'mask'].includes(key) ? 'paint-' : 'leaves-') + key + '.png';
    await writeFile(join(dest, file), Buffer.from(data, 'base64'), {flag: 'wx'});
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  if (child.exitCode === null) await Promise.race([exited, delay(2000)]);
  if (child.exitCode === null) child.kill();
}
