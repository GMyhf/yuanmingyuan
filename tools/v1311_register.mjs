// V13.11 分期与资料台账：校验并生成逐项对应表。
//   - 校验 docs/period-register.json：字段齐全、period/grade 枚举、与 src 的锚点/名称/includeDated 决定一致；
//   - 生成 docs/V1311_PERIOD_REGISTER.md、out/v1311/{register.json,register.csv,index.html,validation.json}；
//   - 导览 20 机位逐条登记参考标签（1–10 有 refs/refN.png，11–20 无逐机位参考标签）。
// 用法（仓库根目录）：node tools/v1311_register.mjs
import fs from 'node:fs';
import path from 'node:path';
import * as L from '../src/world/layout.js';
import { ALL_SHOTS } from '../src/world/shots.js';

const SRC = fs.readFileSync('src/world/index.js', 'utf8');
const R = JSON.parse(fs.readFileSync('docs/period-register.json', 'utf8'));
const checks = [];
const check = (id, pass, detail) => { checks.push({ id, pass: !!pass, ...detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(detail)}`); };
const SITES = R.sites;
const byLayout = new Map(SITES.filter((s) => s.layout).map((s) => [s.layout, s]));

// ---- 1. 字段与枚举
{
  const PERIOD = ['included', 'hidden', 'undated'];
  const bad = [];
  const keys = new Set();
  for (const s of SITES) {
    if (keys.has(s.key)) bad.push('dup:' + s.key); keys.add(s.key);
    if (!s.key || !s.module || !s.kind || !s.name) bad.push('id:' + s.key);
    if (!PERIOD.includes(s.period)) bad.push('period:' + s.key);
    if (!s.dateBasis || !s.inference) bad.push('text:' + s.key);
    if (!R.grades.includes(s.grade)) bad.push('grade:' + s.key);
  }
  const cnt = { included: 0, hidden: 0, undated: 0 };
  for (const s of SITES) cnt[s.period]++;
  check('register.fields', bad.length === 0 && SITES.length >= 50, { rows: SITES.length, period: cnt, bad });
}

// ---- 2. 与 layout 锚点 / 名称的一致性
{
  const miss = [], mis = [];
  for (const [k, v] of Object.entries(L.CHANGCHUN_SITES)) {
    const r = byLayout.get('CHANGCHUN_SITES.' + k);
    if (!r) miss.push('CHANGCHUN_SITES.' + k); else if (r.name !== v.name) mis.push([r.name, v.name]);
  }
  for (const [k, v] of Object.entries(L.QICHUN_SITES)) {
    const r = byLayout.get('QICHUN_SITES.' + k);
    if (!r) miss.push('QICHUN_SITES.' + k); else if (r.name !== v.name) mis.push([r.name, v.name]);
  }
  for (const k of ['xieqiqu', 'huanghuazhen', 'yangquelong', 'fangwaiguan', 'haiyantang', 'yuanyingguan', 'dashuifa', 'guanshuifa', 'xianfashan', 'fanghe', 'xianfahua']) {
    const r = byLayout.get('XIYANGLOU.' + k);
    if (!r) miss.push('XIYANGLOU.' + k); else if (L.XIYANGLOU[k].name && r.name !== L.XIYANGLOU[k].name) mis.push([r.name, L.XIYANGLOU[k].name]);
  }
  for (const [ref, name] of [['ZHENGDA_GUANGMING', L.ZHENGDA_GUANGMING.name], ['JIUZHOU_QINGYAN', null], ['SHANGXIA_TIANGUANG', L.SHANGXIA_TIANGUANG.name], ['PENGDAO_YAOTAI', L.PENGDAO_YAOTAI.name], ['FANGHU_SHENGJING', L.FANGHU_SHENGJING.name]]) {
    const r = SITES.find((s) => s.layoutRef === ref);
    if (!r) miss.push(ref); else if (name && r.name !== name) mis.push([r.name, name]);
  }
  const isl = SITES.filter((s) => s.module === 'jiuzhou' && s.kind === '岛');
  const nine = L.NINE_ISLANDS.filter((i) => i.id !== 1).map((i) => i.name);
  const islandNames = isl.map((s) => s.name);
  const allNames = SITES.map((s) => s.name);
  const islandOk = nine.every((n) => allNames.includes(n)) && isl.length === 7;
  check('register.layoutCoverage', miss.length === 0 && mis.length === 0 && islandOk, { changchun: Object.keys(L.CHANGCHUN_SITES).length, qichun: Object.keys(L.QICHUN_SITES).length, xiyang: 11, islandRows: isl.length, islandNamesCovered: nine.filter((n) => allNames.includes(n)).length, miss, mis, note: '九岛中 上下天光 为独立主景区行（layoutRef SHANGXIA_TIANGUANG），其余 7 岛为「岛」行；九州清晏为「主景区」行' });
}

// ---- 3. 绮春条件补充景点（qichun.js EXTRA）与 includeDated 决定
{
  const qs = fs.readFileSync('src/sites/changchun/qichun.js', 'utf8');
  const blk = qs.match(/const EXTRA = \{([\s\S]*?)\n\};/)[1];
  const extras = {};
  for (const m of blk.matchAll(/^\s*(\w+):\s*\{\s*name:\s*'([^']+)',\s*center:\s*\[([\d.]+),\s*([\d.]+)\]/gm)) extras[m[1]] = { name: m[2], center: [+m[3], +m[4]] };
  const exBad = [];
  for (const [k, v] of Object.entries(extras)) {
    const r = SITES.find((s) => s.key === 'qichun.extra.' + k);
    if (!r || r.name !== v.name || !r.anchor || Math.abs(r.anchor[0] - v.center[0]) > 1e-6 || Math.abs(r.anchor[1] - v.center[1]) > 1e-6) exBad.push(k);
  }
  check('register.qichunExtra', Object.keys(extras).length === 8 && exBad.length === 0, { extras: Object.keys(extras).length, bad: exBad });

  // includeDated 静态扫描：字面量 + 嘉庆方案数组 + 宫门外门
  const dec = [];
  for (const m of qs.matchAll(/includeDated\(engine,\s*'([^']+)',\s*(\d+),\s*'([^']+)'\)/g)) dec.push({ key: m[1], from: +m[2], source: m[3] });
  const arrM = qs.match(/\[((?:'[a-z]+'(?:,\s*)?)+)\]\.includes\(key\)\s*&&\s*!includeDated\(engine,\s*def\.name\+'（嘉庆方案）',\s*(\d+),\s*'([^']+)'\)/);
  if (arrM) for (const k of arrM[1].matchAll(/'([a-z]+)'/g)) dec.push({ key: L.QICHUN_SITES[k[1]].name + '（嘉庆方案）', from: +arrM[2], source: arrM[3] });
  const gw = fs.readFileSync('src/sites/changchun/gardenwall.js', 'utf8');
  const gwM = gw.match(/G\.name === '绮春园宫门外门' && !includeDated\(engine, G\.name, (\d+), '([^']+)'\)/);
  if (gwM) dec.push({ key: '绮春园宫门外门', from: +gwM[1], source: gwM[2] });
  const norm = (d) => [d.key, d.from, d.source].join('|');
  const a = dec.map(norm).sort(), b = R.decisions.map(norm).sort();
  const eq = JSON.stringify(a) === JSON.stringify(b);
  check('register.includeDated', eq && dec.length === 9, { scanned: a.length, register: b.length, missing: a.filter((x) => !b.includes(x)), extra: b.filter((x) => !a.includes(x)), expect: 'src 中 9 条 includeDated 决定与 register.decisions 逐条一致（宫门外门 1809、绮春新宫门区 1809、涵秋馆 1809、5 组嘉庆方案 1796、正觉寺 1773）' });
  const hidden = SITES.filter((s) => s.period === 'hidden');
  const hiddenOk = hidden.length === 7 && hidden.every((s) => /1809|1796/.test(s.dateBasis));
  const incZJ = SITES.find((s) => s.key === 'qichun.zhengjuesi');
  check('register.periodMatchesDecisions', hiddenOk && incZJ && incZJ.period === 'included' && /1773/.test(incZJ.dateBasis), { hidden: hidden.map((s) => s.name), note: 'hidden 7 处（宫门 1809、涵秋馆 1809、5 组嘉庆方案 1796）；正觉寺 1773 纳入' });
}

// ---- 4. 导览 20 机位参考标签
const shotRows = [];
{
  const bad = [];
  const shots = ALL_SHOTS.filter((s) => s.id <= 20);
  for (const s of shots) {
    const hasRef = !!s.ref;
    const refFile = `refs/ref${s.id}.png`;
    const fileOk = fs.existsSync(refFile);
    if (hasRef && !fileOk) bad.push(s.id);
    if (s.id <= 10 && !hasRef) bad.push(s.id);
    if (s.id >= 11 && hasRef) bad.push(s.id);
    shotRows.push({ id: s.id, name: s.name, ref: s.ref || null, refFile: hasRef ? refFile : null, close: !!s.close });
  }
  check('shots.labels', shots.length === 20 && bad.length === 0 && shotRows.filter((r) => r.ref).length === 10, { total: shots.length, labelled: shotRows.filter((r) => r.ref).length, unlabelled: shotRows.filter((r) => !r.ref).map((r) => r.id), bad, note: '机位 1–10 有逐机位参考标签与 refs/refN.png；11–20 登记为「无逐机位参考标签」（构图为项目推演，见 docs/COMPOSITION.md）' });
}

const failed = checks.filter((c) => !c.pass);
const outDir = 'out/v1311'; fs.mkdirSync(outDir, { recursive: true });

// ---- 5. 输出：JSON / CSV / MD / HTML
const anchorOf = (s) => {
  if (s.layout) { const [group, k] = s.layout.split('.'); return L[group][k].center; }
  if (s.layoutRef) { const v = L[s.layoutRef]; return v.center || null; }
  if (s.anchor) return s.anchor;
  return null;
};
const rowsOut = SITES.map((s) => ({ ...s, anchor: anchorOf(s) }));
fs.writeFileSync(`${outDir}/register.json`, JSON.stringify({ version: R.version, workingPhase: R.workingPhase, grades: R.grades, decisions: R.decisions, shots: shotRows, sites: rowsOut }, null, 2) + '\n');
const esc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
const csv = ['module,kind,name,key,period,grade,dateBasis,inference,anchorX,anchorZ'];
for (const s of rowsOut) csv.push([s.module, s.kind, s.name, s.key, s.period, s.grade, s.dateBasis, s.inference, s.anchor ? s.anchor[0] : '', s.anchor ? s.anchor[1] : ''].map(esc).join(','));
fs.writeFileSync(`${outDir}/register.csv`, '\ufeff' + csv.join('\n') + '\n');

const PERIOD_LABEL = { included: '纳入 1790 视图', hidden: '默认隐藏（有据晚于 1790）', undated: '年代待核' };
const MOD = { changchun: '长春园', qichun: '绮春园', jiuzhou: '九州', fuhai: '福海', xiyanglou: '西洋楼' };
let md = `# 分期与资料台账（V13.11）\n\n由 \`node tools/v1311_register.mjs\` 从 \`docs/period-register.json\` 校验并生成；机读版 \`out/v1311/register.json\`、\`out/v1311/register.csv\`。\n\n工作分期：${R.workingPhase.label}（\`period.js\` id=${R.workingPhase.id}, year=${R.workingPhase.year}）。**年代依据（dateBasis）与证据等级（grade）分列**：grade 描述当前模型体量／形制的证据层级（${R.grades.join('、')}），不代替年代考证；未知年代（年代待核）不因登记而获得“1790 已证实”身份。\n\n## 分期决定（registry.phase，默认 1790 视图）\n\n| includeDated key | from | 依据 | 说明 |\n|---|---|---|---|\n`;
for (const d of R.decisions) md += `| ${d.key} | ${d.from} | ${d.source} | ${d.note} |\n`;
md += `\n## 逐景区／建筑登记（${rowsOut.length} 项）\n`;
for (const m of ['changchun', 'qichun', 'jiuzhou', 'fuhai', 'xiyanglou']) {
  const list = rowsOut.filter((s) => s.module === m);
  md += `\n### ${MOD[m]}（${list.length}）\n\n| 名称 | 类别 | 分期 | 年代依据 | 证据等级 | 推演点 |\n|---|---|---|---|---|---|\n`;
  for (const s of list) md += `| ${s.name} | ${s.kind} | ${PERIOD_LABEL[s.period]} | ${s.dateBasis} | ${s.grade} | ${s.inference} |\n`;
}
md += `\n## 导览 20 机位参考标签\n\n| 机位 | 景名 | 参考标签 | 参考图 | 备注 |\n|---|---|---|---|---|\n`;
for (const s of shotRows) md += `| ${s.id} | ${s.name} | ${s.ref || '无逐机位参考标签'} | ${s.refFile || '—'} | ${s.ref ? '构图/形制参照，不作测绘依据' : '构图为项目推演（docs/COMPOSITION.md）'} |\n`;
md += `\n## 校验（${checks.length - failed.length}/${checks.length}）\n\n`;
for (const c of checks) md += `- ${c.pass ? 'PASS' : 'FAIL'} \`${c.id}\`\n`;
fs.writeFileSync('docs/V1311_PERIOD_REGISTER.md', md);

const page = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>分期与资料台账 · V13.11</title>
<style>body{background:#f4f0e4;color:#183e38;font:15px/1.6 system-ui;margin:3vw auto;width:96%;max-width:1500px}h1{font:600 clamp(24px,3.4vw,40px) serif}a{color:#176271}table{border-collapse:collapse;width:100%;margin:1em 0}td,th{border:1px solid #9ab5ac;padding:.35em .5em;vertical-align:top;font-size:14px}th{background:#dde8e1}.hidden{background:#f3e6d8}.undated{background:#eef0ee}.tag{white-space:nowrap}</style>
<h1>分期与资料台账 · V13.11</h1><p>工作分期：${R.workingPhase.label}（${R.workingPhase.year}）。校验 ${checks.length - failed.length}/${checks.length} 通过；源数据 docs/period-register.json；机读版 <a href="register.json">register.json</a> · <a href="register.csv">register.csv</a>。</p>
<h2>分期决定</h2><table><tr><th>key</th><th>from</th><th>依据</th><th>说明</th></tr>${R.decisions.map((d) => `<tr><td>${d.key}</td><td>${d.from}</td><td>${d.source}</td><td>${d.note}</td></tr>`).join('')}</table>
<h2>景区／建筑（${rowsOut.length}）</h2><table><tr><th>模块</th><th>名称</th><th>类别</th><th>分期</th><th>年代依据</th><th>证据等级</th><th>推演点</th></tr>${rowsOut.map((s) => `<tr class="${s.period}"><td>${MOD[s.module]}</td><td>${s.name}</td><td>${s.kind}</td><td class="tag">${PERIOD_LABEL[s.period]}</td><td>${s.dateBasis}</td><td class="tag">${s.grade}</td><td>${s.inference}</td></tr>`).join('')}</table>
<h2>导览 20 机位</h2><table><tr><th>#</th><th>景名</th><th>参考标签</th><th>参考图</th></tr>${shotRows.map((s) => `<tr><td>${s.id}</td><td>${s.name}</td><td>${s.ref || '无逐机位参考标签'}</td><td>${s.refFile || '—'}</td></tr>`).join('')}</table></html>`;
fs.writeFileSync(`${outDir}/index.html`, page);
fs.writeFileSync(`${outDir}/validation.json`, JSON.stringify({ generated: new Date().toISOString(), pass: failed.length === 0, checks, counts: { sites: rowsOut.length, byModule: Object.fromEntries(Object.keys(MOD).map((m) => [m, rowsOut.filter((s) => s.module === m).length])), period: rowsOut.reduce((a, s) => { a[s.period] = (a[s.period] || 0) + 1; return a; }, {}), decisions: R.decisions.length, shotsLabelled: shotRows.filter((s) => s.ref).length } }, null, 2) + '\n');

console.log(`\n${checks.length - failed.length}/${checks.length} 断言通过${failed.length ? '；失败：' + failed.map((c) => c.id).join(', ') : ''}`);
if (failed.length) process.exitCode = 1;
