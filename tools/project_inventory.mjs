// 全园覆盖清单：记录源代码与既有预览，不把文件存在当成历史或视觉验收。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ALL_SHOTS } from '../src/world/shots.js';
import * as L from '../src/world/layout.js';
const destination = 'out/project-plan';
fs.mkdirSync(destination, { recursive: true });
const source = fs.readFileSync('src/world/index.js', 'utf8');
const block = source.match(/export const MODULE_ORDER = \[([\s\S]*?)\];/)[1];
const modules = [...block.matchAll(/^\s*'([^']+)'/gm)].map(m => ({ name: m[1], file: `src/modules/${m[1]}.js`, present: fs.existsSync(`src/modules/${m[1]}.js`) }));
function record(file) {
  if (!fs.existsSync(file)) return { file, present: false };
  const data = fs.readFileSync(file);
  return { file, present: true, bytes: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') };
}
const shots = ALL_SHOTS.map(s => ({ id: s.id, name: s.name, reference_label: s.ref, reference: s.ref ? record(`refs/ref${s.id}.png`) : null, preview: record(`views/${s.id}.jpg`), camera: { pos: s.pos, target: s.target, fov: s.fov }, verification: '现有代码与旧预览登记；V13.3 单采样回归另存，历史准确度待核' }));
const report = { generated_at: new Date().toISOString(), scope: 'WebGL二十景，不是Cycles离线镜头编号或全园完工比例', modules, shots, counts: { module_entries: modules.length, module_files: modules.filter(m => m.present).length, shots: shots.length, existing_previews: shots.filter(s => s.preview.present).length, named_references: shots.filter(s => s.reference_label).length } };
fs.writeFileSync(path.join(destination, 'inventory.json'), JSON.stringify(report, null, 2) + '\n');
const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const siteGroups = {
  jiuzhou: [L.DAGONGMEN, L.ZHENGDA_GUANGMING, L.JIUZHOU_QINGYAN, L.SHANGXIA_TIANGUANG, ...L.NINE_ISLANDS.filter(s => ![1, 6].includes(s.id))],
  fuhai: [L.PENGDAO_YAOTAI, L.FANGHU_SHENGJING],
  xiyang: Object.values(L.XIYANGLOU).filter(s => s?.center),
  changchun: Object.values(L.CHANGCHUN_SITES), qichun: Object.values(L.QICHUN_SITES),
};
let map = '<h2>当前模型布局与机位分布</h2><p>这是代码坐标示意，不是实测地图；绮春园西南段按墙基调查走向推演，登记点跨期显示。黄色点为已登记主景区锚点，蓝线为部分河道中心线，白色编号为机位目标点。射线仅表示相机朝向，不代表可见范围。悬停或聚焦标记可读景名。</p><p><label><input type="checkbox" checked onchange="document.getElementById(\'map-sites\').style.display=this.checked?\'\':\'none\'">景区锚点</label>　<label><input type="checkbox" checked onchange="document.getElementById(\'map-shots\').style.display=this.checked?\'\':\'none\'">二十景机位</label></p><svg role="img" aria-label="当前模型三园布局与二十景机位分布" viewBox="-750 -900 3400 2100" style="width:100%;background:#152027;border:1px solid #53626b">';
for (const garden of Object.values(L.GARDENS)) {
  map += `<polygon points="${garden.poly.map(p => p.join(',')).join(' ')}" fill="#27372f" stroke="#8ba796" stroke-width="3"/><text x="${garden.poly[0][0]+40}" y="${garden.poly[0][1]+80}" fill="#adc8b5" font-size="45">${escape(garden.name)}</text>`;
}
for (const canal of L.CANALS) map += `<polyline points="${canal.points.map(p => p.join(',')).join(' ')}" fill="none" stroke="#4590aa" stroke-width="${Math.max(7,canal.width)}"><title>${escape(canal.name)}（中心线）</title></polyline>`;
map += '<g id="map-sites">';
for (const sites of Object.values(siteGroups)) for (const site of sites) map += `<circle tabindex="0" aria-label="${escape(site.name)}" cx="${site.center[0]}" cy="${site.center[1]}" r="11" fill="#e9b65d"><title>${escape(site.name)} · 模型锚点，未验收</title></circle>`;
map += '</g><g id="map-shots">';
for (const shot of ALL_SHOTS) map += `<g><title>${shot.id}. ${escape(shot.name)}</title><line x1="${shot.pos[0]}" y1="${shot.pos[2]}" x2="${shot.target[0]}" y2="${shot.target[2]}" stroke="#e8edf0" stroke-width="2" opacity=".55"/><circle cx="${shot.pos[0]}" cy="${shot.pos[2]}" r="7" fill="#80c5e7"/><text x="${shot.target[0]+12}" y="${shot.target[2]-9}" fill="white" font-size="28" paint-order="stroke" stroke="#152027" stroke-width="7">${shot.id}</text></g>`;
map += '</g><text x="-700" y="-800" fill="white" font-size="35">↑ 北（−Z）</text></svg><p>长春园和绮春园主景区已有代码锚点，但二十景中缺少以这些院落为主体的独立机位；V13.0已补独立审查视点；原二十景未改，不能据此直接宣称模型缺失。</p>';
fs.writeFileSync(path.join(destination, 'layout.svg'), map.slice(map.indexOf('<svg'), map.indexOf('</svg>')+6).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
report.site_groups = siteGroups;
fs.writeFileSync(path.join(destination, 'inventory.json'), JSON.stringify(report, null, 2) + '\n');
let page = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>圆明园全园覆盖清单</title><style>body{max-width:1600px;margin:32px auto;padding:0 24px;background:#191e21;color:#eee;font:17px/1.7 system-ui}a{color:#a5d5ec}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:22px}figure{margin:0}img{width:100%;height:auto}small{color:#bbb}</style><h1>圆明园重建 · 全园覆盖清单</h1><p>2026-12-18 盘点：${modules.length} 个模块入口、${shots.length} 个 WebGL 机位。下列图像来自既有 views 预览；<a href="../v133/index.html">V13.3 总图与独立回归图</a>另存，不能当作最新 Cycles 效果或历史准确度的验收。二十个机位也不等于二十个独立景区。</p><p><a href="../../docs/PROJECT_PLAN.md">项目总计划</a> · <a href="../v1326/index.html">V13.26 新正片</a> · <a href="../v1325/index.html">V13.25 案头水面</a> · <a href="../v1324/index.html">V13.24 穿廊水池</a> · <a href="../v1321/index.html">V13.21 舟行贴水</a> · <a href="../v1319/index.html">V13.19 海晏堂喷流</a> · <a href="../v1316/index.html">V13.16 取证三</a> · <a href="../v1315/index.html">V13.15 三园总图</a> · <a href="../v1314/index.html">V13.14 嘉庆分期决定</a> · <a href="../v1313/index.html">V13.13 年代待核续查</a> · <a href="../v1312/index.html">V13.12 年代待核取证</a> · <a href="../v1311/index.html">V13.11 分期与资料台账</a> · <a href="../v1310/index.html">V13.10 九州与福海核验</a> · <a href="../v139/index.html">V13.9 西洋楼整体一致性</a> · <a href="../v138/index.html">V13.8 抱厦屋面与第18景机位</a> · <a href="../v137/index.html">V13.7 建筑近景</a> · <a href="../v136/index.html">V13.6 岸石与桥路</a> · <a href="../v135/index.html">V13.5 水系与岸线</a> · <a href="../v134/index.html">V13.4 三区考证</a> · <a href="inventory.json">逐项清单及 SHA-256</a> · <a href="../v132/index.html">V13.2 海岳与寺墙工作方案</a> · <a href="../v131/index.html">V13.1分期修正</a> · <a href="../v130/index.html">V13.0审查基线</a></p>${map}<div class="grid">`;
for (const s of shots) page += `<figure><a href="../../${s.preview.file}"><img loading="lazy" src="../../${s.preview.file}" alt="${escape(s.name)}既有预览"></a><figcaption>${s.id}. ${escape(s.name)}<br><small>${escape(s.reference_label || '无逐机位直接参考标签；需另查证据与推演边界')}<br>状态：待全园复核</small></figcaption></figure>`;
page += '</div><p>V13.0已完成长春／绮春首轮审查；其余景区继续复核空间、形制与细节等级。先记录证据和缺口，再决定增建范围。</p></html>';
fs.writeFileSync(path.join(destination, 'index.html'), page);
let md = '# 全园覆盖清单\n\n2026-12-18；由 `node tools/project_inventory.mjs` 生成。[V13.19–V13.25 大水法经验推广](V13_GENERALIZE_SUMMARY.md)六轮样片（8/17 生肖喷流、16 贴水、5/4 大水面、11 鸟瞰、13 穿廊水池含 `custom→wet` 修复、91/92 案头水面）已完成；[V13.26 按段重渲并合成新正片](V1326_CHANGES.md)：1884 帧 3840×2160 48 spp 重渲 + 90/9 复用，成片 `out/v1326/yuanmingyuan-v1326-4k.mp4`（2220 帧、92.5 s、双音轨），音画同步与首尾帧已校验。[V13.12 年代待核取证](V1312_CHANGES.md)把台账 included 由9增至37（新增28项，post-1790指向7项待B闸，未取得7项；模型零改动）。[V13.13 续查](V1313_CHANGES.md)展诗应律1801、鉴碧亭1811记为post确年（post指向9项、未取得5项）。[V13.14 分期决定](V1314_CHANGES.md)将嘉庆 9 处绮春园景群加入 includeDated（1790 默认隐藏，hidden 16／undated 5）。[V13.15 三园总图](V1315_CHANGES.md)出带标注总图并完成园界／轴线／桥岸接续／可游览路线核对（15/15 断言，模型零改动）。[V13.16 取证三](V1316_CHANGES.md)复核生冬室口径（乾隆明善堂→嘉庆生冬室，hidden 维持）；剩余 5 项未取得。[V13.11 分期与资料台账](V1311_PERIOD_REGISTER.md)有58行逐项对应表与20机位参考标签（模型零改动）。[V13.10 九州与福海核验](V1310_CHANGES.md)有27个审查机位与全园鸟瞰（模型零改动，10/10断言）。[V13.9 西洋楼整体一致性](V139_CHANGES.md)有20组审查对照与9张导览回归，线法山门楼与盘山道侵入树干剔除（10株，导览回归8镜头像素差0）。[V13.8 抱厦屋面与第18景机位](V138_CHANGES.md)有19+26张图，第18景遮挡比由0.6079降至0.00046。[V13.7 建筑近景](V137_CHANGES.md)有12组对照和11个导览机位。[V13.6 桥岸精修](V136_CHANGES.md)有10组对照及9个导览机位。[V13.5 水系与岸线](V135_CHANGES.md)有8组对照和9个导览机位。[V13.4 三区复核](V134_CHANGES.md)另有6个原机位回归。本表登记旧二十景及其校验值，[V13.3 另有二十景回归图](../out/v133/tour.jpg)，不计算完工百分比。V13.0另有13个新审查视点，见[首轮报告](V130_AUDIT.md)。\n\n[既有二十景总览](../out/project-plan/index.html) · [逐文件清单](../out/project-plan/inventory.json) · [项目总计划](PROJECT_PLAN.md)\n\n| WebGL 机位 | 景名 | 对应参考标签 | 既有预览 | 当前验收 |\n|---|---|---|---|---|\n';
for (const s of shots) md += `| ${s.id} | ${s.name} | ${s.reference_label || '未在机位表中指定'} | ${s.preview.present ? '有' : '缺'} | ${s.id===18?'V13.8 改机位，前景遮挡已消除（0.6079→0.00046）':'回归出图，史料待核'} |\n`;
md += '\n模块入口：' + modules.map(m => `\`${m.name}\`${m.present ? '' : '（缺文件）'}`).join('、') + '。\n\nWebGL 编号与 Cycles 正片中的 90、91、92 等编号分开登记，不能混算。近景和全景可能重复覆盖同一景区。长春、绮春已有模块，不应直接称为空白；其空间和建筑完整性尚待逐项核对。\n';
fs.writeFileSync('docs/PROJECT_COVERAGE.md', md);
console.log(report.counts);
