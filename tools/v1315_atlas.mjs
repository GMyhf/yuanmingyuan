// V13.15 带标注三园总图：由 layout/boundary/heightfield + 帧探针（桥、接坡）+ shots 生成 out/v1315/atlas.svg，并用无头浏览器截成 atlas.png。
// 用法：node tools/v1315_atlas.mjs
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME } from './browser.mjs';
const ROOT = 'out/v1315';
const L = await import(`../${ROOT}/before/project/src/world/layout.js`);
const B = await import(`../${ROOT}/before/project/src/world/boundary.js`);
const H = await import(`../${ROOT}/before/project/src/world/heightfield.js`);
const { ALL_SHOTS } = await import(`../${ROOT}/before/project/src/world/shots.js`);
const probe = JSON.parse(fs.readFileSync(`${ROOT}/before/frames/01.json`, 'utf8')).probe;

const VW = 2600, VH = 1900;
const X0 = -760, X1 = 2280, Z0 = -900, Z1 = 1290;
const sx = (x) => ((x - X0) / (X1 - X0) * VW).toFixed(1), sz = (z) => ((z - Z0) / (Z1 - Z0) * VH).toFixed(1);
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${VW}" height="${VH}" viewBox="0 0 ${VW} ${VH}" font-family="PingFang SC, system-ui" style="background:#16242a">`;
svg += `<text x="40" y="58" fill="#e8f1ee" font-size="40" font-weight="600">圆明园三园工作总图 · V13.15（1 单位 = 1 m，−Z 北 / +X 东，原点后湖心）</text>`;
svg += `<text x="40" y="98" fill="#9fb7b0" font-size="22">园界 OUTLINE／墙 WALL_CORNERS／景群锚点／桥 ${probe.ringCrossings.length}／接坡 ${probe.approaches.length}／导览机位 20　（代码坐标示意，非实测地图）</text>`;
// 园界与墙
for (const g of Object.values(B.GARDENS)) svg += `<polygon points="${g.poly.map(([x, z]) => `${sx(x)},${sz(z)}`).join(' ')}" fill="#1f332f" stroke="#6f9a8c" stroke-width="3"/>`;
svg += `<polyline points="${[...B.OUTLINE, B.OUTLINE[0]].map(([x, z]) => `${sx(x)},${sz(z)}`).join(' ')}" fill="none" stroke="#c9d8d2" stroke-width="4" stroke-dasharray="14 8"/>`;
svg += `<polyline points="${[...B.WALL_CORNERS, B.WALL_CORNERS[0]].map(([x, z]) => `${sx(x)},${sz(z)}`).join(' ')}" fill="none" stroke="#e2c06a" stroke-width="5"/>`;
svg += `<text x="${sx(1700)}" y="${sz(-772)}" fill="#e2c06a" font-size="20">园墙 WALL_CORNERS 内偏 2.5 m</text>`;
// 河水/福海/后湖采样标注
for (const [n, x, z] of [['后湖', 0, 0], ['前湖', 0, 300], ['福海', 820, -60], ['方河', 2015, -581]]) svg += `<text x="${sx(x)}" y="${sz(z)}" fill="#7fc4e6" font-size="22" text-anchor="middle">${n}</text>`;
// 景群锚点
const sites = [];
for (const [k, v] of Object.entries(L.CHANGCHUN_SITES)) sites.push([v.name, v.center[0], v.center[1], '#8fd0a8']);
for (const [k, v] of Object.entries(L.QICHUN_SITES)) sites.push([v.name, v.center[0], v.center[1], '#e0a8b8']);
for (const s of L.NINE_ISLANDS) sites.push([s.name, s.center[0], s.center[1], '#a8c8f0']);
sites.push(['蓬岛瑶台', L.PENGDAO_YAOTAI.center[0], L.PENGDAO_YAOTAI.center[1], '#a8c8f0']);
sites.push(['方壶胜境', L.FANGHU_SHENGJING.center[0], L.FANGHU_SHENGJING.center[1], '#a8c8f0']);
for (const k of ['xieqiqu', 'huanghuazhen', 'yangquelong', 'fangwaiguan', 'haiyantang', 'yuanyingguan', 'dashuifa', 'guanshuifa', 'xianfashan', 'fanghe', 'xianfahua']) { const v = L.XIYANGLOU[k]; sites.push([v.name || k, v.center[0], v.center[1], '#f0d090']); }
for (const [n, x, z, col] of sites) {
  svg += `<circle cx="${sx(x)}" cy="${sz(z)}" r="7" fill="${col}" stroke="#0d171b" stroke-width="1.5"/><text x="${(+sx(x) + 10).toFixed(1)}" y="${(+sz(z) - 6).toFixed(1)}" fill="${col}" font-size="18">${n}</text>`;
}
// 桥与接坡
for (const b of probe.ringCrossings) svg += `<line x1="${sx(b.ends[0][0])}" y1="${sz(b.ends[0][1])}" x2="${sx(b.ends[1][0])}" y2="${sz(b.ends[1][1])}" stroke="#ffe08a" stroke-width="8" stroke-linecap="round"/>`;
for (const a of probe.approaches) svg += `<circle cx="${sx(a.start[0])}" cy="${sz(a.start[1])}" r="4" fill="none" stroke="#ffe08a" stroke-width="2"/>`;
// 导览机位
for (const s of ALL_SHOTS) {
  svg += `<line x1="${sx(s.pos[0])}" y1="${sz(s.pos[2])}" x2="${sx(s.target[0])}" y2="${sz(s.target[2])}" stroke="#e8edf0" stroke-width="2" opacity=".55"/>`;
  svg += `<circle cx="${sx(s.pos[0])}" cy="${sz(s.pos[2])}" r="6" fill="#80c5e7"/><text x="${(+sx(s.target[0]) + 8).toFixed(1)}" y="${(+sz(s.target[2]) - 6).toFixed(1)}" fill="#e8edf0" font-size="20" font-weight="600">${s.id}</text>`;
}
// 图例与比例尺
svg += `<g transform="translate(40,${VH - 190})"><rect width="640" height="160" fill="#0e1a1f" opacity=".82" rx="8"/><text x="18" y="34" fill="#e2c06a" font-size="20">— 园墙（WALL_CORNERS，内偏 2.5 m）</text><text x="18" y="64" fill="#6f9a8c" font-size="20">— 分园界（GARDENS.poly）　┄ 园界 OUTLINE</text><text x="18" y="94" fill="#ffe08a" font-size="20">━ 桥（${probe.ringCrossings.length}）　○ 接坡（${probe.approaches.length}）</text><text x="18" y="124" fill="#80c5e7" font-size="20">● 机位（20）　● 景群锚点（绿=长春 粉=绮春 蓝=九州/福海 黄=西洋楼）</text><text x="18" y="152" fill="#9fb7b0" font-size="18">比例尺：</text><line x1="120" y1="146" x2="${120 + 500 * VW / (X1 - X0)}" y2="146" stroke="#e8f1ee" stroke-width="4"/><text x="${130 + 500 * VW / (X1 - X0)}" y="152" fill="#e8f1ee" font-size="18">500 m</text></g>`;
svg += `</svg>`;
fs.mkdirSync(ROOT, { recursive: true });
fs.writeFileSync(`${ROOT}/atlas.svg`, svg);
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: VW, height: VH });
  await page.goto('file://' + path.resolve(`${ROOT}/atlas.svg`), { waitUntil: 'load' });
  await page.screenshot({ path: `${ROOT}/atlas.png` });
} finally { await browser.close(); }
console.log('atlas.svg', Buffer.byteLength(svg), 'atlas.png ok');
