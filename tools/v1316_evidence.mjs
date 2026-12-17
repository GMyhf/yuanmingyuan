// V13.16 生冬室口径复核后的台账校验与再生成（基于 v1314_evidence.mjs）。
//   - 沿用 v1311 的登记校验（字段/枚举、layout 覆盖、绮春 EXTRA、includeDated 静态扫描、20 机位标签）；
//   - 新增取证校验：docs/period-register.json 的 evidence 每条 quote 必须逐字出现在 refs/V1312.md；
//     verdict=pre-1790 的 key 必须 period==included 且 dateBasis 提到 refs/V1312；verdict=post-1790 的 key 必须仍 undated 且 dateBasis 含「待 B 闸」；
//   - 重新生成 docs/V1311_PERIOD_REGISTER.md（文首注明 V13.12 更新）与 out/v1312/{register.json,register.csv,index.html,validation.json}。
// 用法（仓库根目录）：node tools/v1312_evidence.mjs
import fs from 'node:fs';
import * as L from '../src/world/layout.js';
import { ALL_SHOTS } from '../src/world/shots.js';

const R = JSON.parse(fs.readFileSync('docs/period-register.json', 'utf8'));
const REFS = fs.readFileSync('refs/V1312.md', 'utf8') + fs.readFileSync('refs/V1313.md', 'utf8') + fs.readFileSync('refs/V1316.md', 'utf8');
const checks = [];
const check = (id, pass, detail) => { checks.push({ id, pass: !!pass, ...detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${JSON.stringify(detail)}`); };
const SITES = R.sites; const EV = R.evidence || [];
const byKey = new Map(SITES.map((s) => [s.key, s]));
const byLayout = new Map(SITES.filter((s) => s.layout).map((s) => [s.layout, s]));

// ---- 1. 登记字段与枚举
{
  const PERIOD = ['included', 'hidden', 'undated'];
  const bad = []; const keys = new Set();
  for (const s of SITES) {
    if (keys.has(s.key)) bad.push('dup:' + s.key); keys.add(s.key);
    if (!s.key || !s.module || !s.kind || !s.name) bad.push('id:' + s.key);
    if (!PERIOD.includes(s.period)) bad.push('period:' + s.key);
    if (!s.dateBasis || !s.inference) bad.push('text:' + s.key);
    if (!R.grades.includes(s.grade)) bad.push('grade:' + s.key);
  }
  const cnt = { included: 0, hidden: 0, undated: 0 };
  for (const s of SITES) cnt[s.period]++;
  check('register.fields', bad.length === 0 && SITES.length === 58 && cnt.included === 37 && cnt.hidden === 16 && cnt.undated === 5, { rows: SITES.length, period: cnt, bad });
}

// ---- 2. layout 覆盖
{
  const miss = [], mis = [];
  for (const [k, v] of Object.entries(L.CHANGCHUN_SITES)) { const r = byLayout.get('CHANGCHUN_SITES.' + k); if (!r) miss.push('C.' + k); else if (r.name !== v.name) mis.push([r.name, v.name]); }
  for (const [k, v] of Object.entries(L.QICHUN_SITES)) { const r = byLayout.get('QICHUN_SITES.' + k); if (!r) miss.push('Q.' + k); else if (r.name !== v.name) mis.push([r.name, v.name]); }
  for (const k of ['xieqiqu', 'huanghuazhen', 'yangquelong', 'fangwaiguan', 'haiyantang', 'yuanyingguan', 'dashuifa', 'guanshuifa', 'xianfashan', 'fanghe', 'xianfahua']) {
    const r = byLayout.get('XIYANGLOU.' + k); if (!r) miss.push('X.' + k); else if (L.XIYANGLOU[k].name && r.name !== L.XIYANGLOU[k].name) mis.push([r.name, L.XIYANGLOU[k].name]);
  }
  const isl = SITES.filter((s) => s.module === 'jiuzhou' && s.kind === '岛');
  const nine = L.NINE_ISLANDS.filter((i) => i.id !== 1).map((i) => i.name);
  const allNames = SITES.map((s) => s.name);
  check('register.layoutCoverage', miss.length === 0 && mis.length === 0 && isl.length === 7 && nine.every((n) => allNames.includes(n)), { miss, mis, islandRows: isl.length });

  const qs = fs.readFileSync('src/sites/changchun/qichun.js', 'utf8');
  const blk = qs.match(/const EXTRA = \{([\s\S]*?)\n\};/)[1];
  const extras = {};
  for (const m of blk.matchAll(/^\s*(\w+):\s*\{\s*name:\s*'([^']+)',\s*center:\s*\[([\d.]+),\s*([\d.]+)\]/gm)) extras[m[1]] = { name: m[2], center: [+m[3], +m[4]] };
  const exBad = [];
  for (const [k, v] of Object.entries(extras)) { const r = SITES.find((s) => s.key === 'qichun.extra.' + k); if (!r || r.name !== v.name || !r.anchor || Math.abs(r.anchor[0] - v.center[0]) > 1e-6 || Math.abs(r.anchor[1] - v.center[1]) > 1e-6) exBad.push(k); }
  check('register.qichunExtra', Object.keys(extras).length === 8 && exBad.length === 0, { extras: Object.keys(extras).length, bad: exBad });

  // includeDated 决定（与 v1311 同法静态扫描）
  const dec = [];
  for (const m of qs.matchAll(/includeDated\(engine,\s*'([^']+)',\s*(\d+),\s*'([^']+)'\)/g)) dec.push({ key: m[1], from: +m[2], source: m[3] });
  const EXTRA_NAMES = { chengxintang: '澄心堂', zhanqingxuan: '湛清轩', changhetang: '畅和堂', lvmanxuan: '绿满轩', zhaoliangxie: '招凉榭', jinglvting: '镜绿亭', zhanshi: '展诗应律', yanshousi: '延寿寺' };
  for (const arrM of qs.matchAll(/\[((?:'[a-z]+'(?:,\s*)?)+)\]\.includes\(key\)\s*&&\s*!includeDated\(engine,\s*def\.name\+'（嘉庆方案）',\s*(\d+),\s*'([^']+)'\)/g)) for (const k of arrM[1].matchAll(/'([a-z]+)'/g)) dec.push({ key: (L.QICHUN_SITES[k[1]] || { name: EXTRA_NAMES[k[1]] }).name + '（嘉庆方案）', from: +arrM[2], source: arrM[3] });
  for (const m of qs.matchAll(/if \(key === '(\w+)' && !includeDated\(engine, def\.name,\s*(\d+),\s*'([^']+)'\)\)/g)) dec.push({ key: (L.QICHUN_SITES[m[1]] || { name: EXTRA_NAMES[m[1]] }).name, from: +m[2], source: m[3] });
  const gw = fs.readFileSync('src/sites/changchun/gardenwall.js', 'utf8');
  const gwM = gw.match(/G\.name === '绮春园宫门外门' && !includeDated\(engine, G\.name, (\d+), '([^']+)'\)/);
  if (gwM) dec.push({ key: '绮春园宫门外门', from: +gwM[1], source: gwM[2] });
  const norm = (d) => [d.key, d.from, d.source].join('|');
  const a = dec.map(norm).sort(), b = R.decisions.map(norm).sort();
  check('register.includeDated', JSON.stringify(a) === JSON.stringify(b) && dec.length === 18, { scanned: a.length, register: b.length, note: 'V13.14 新增 9 条 includeDated（嘉庆 9 处，from 1796×7／1801／1811），与 src 静态扫描 18 条逐条一致' });
  const hidden = SITES.filter((s) => s.period === 'hidden');
  check('register.periodMatchesDecisions', hidden.length === 16 && hidden.every((s) => /refs\/V13/.test(s.dateBasis)), { hidden: hidden.map((s) => s.name) });
}

// ---- 3. 取证（V13.12）
{
  const PRE = EV.filter((e) => e.verdict === 'pre-1790'), POST = EV.filter((e) => e.verdict === 'post-1790');
  const badEv = [];
  for (const e of EV) {
    if (!byKey.has(e.key)) badEv.push('key:' + e.key);
    if (!['pre-1790', 'post-1790'].includes(e.verdict)) badEv.push('verdict:' + e.key);
    if (!e.ref || !e.quote || !REFS.includes(e.quote)) badEv.push('quote:' + e.key + ':' + e.ref);
  }
  check('evidence.quotes', EV.length === 41 && badEv.length === 0, { entries: EV.length, pre: PRE.length, post: POST.length, bad: badEv, note: '每条 quote 逐字出现在 refs/V1312.md 或 refs/V1313.md' });

  const preKeys = new Set(PRE.map((e) => e.key)), postKeys = new Set(POST.map((e) => e.key));
  const badPre = [];
  for (const k of preKeys) { const s = byKey.get(k); if (!s || s.period !== 'included' || !s.dateBasis.includes('refs/V1312.md')) badPre.push(k); }
  const badPost = [];
  for (const k of postKeys) { const s = byKey.get(k); if (!s || s.period !== 'hidden' || !s.dateBasis.includes('includeDated')) badPost.push(k); }
  // 反向：dateBasis 提到 refs/V1312 的行必须有一条 evidence；pre-1790 evidence 不允许指向仍 undated 的行
  const cited = SITES.filter((s) => s.dateBasis.includes('refs/V1312.md')).map((s) => s.key);
  const noEv = cited.filter((k) => !preKeys.has(k) && !postKeys.has(k));
  const preOnUndated = PRE.filter((e) => byKey.get(e.key).period !== 'included').map((e) => e.key);
  check('evidence.verdictMatchesPeriod', badPre.length === 0 && badPost.length === 0 && noEv.length === 0 && preOnUndated.length === 0 && preKeys.size === 28 && postKeys.size === 10, { preKeys: preKeys.size, postKeys: postKeys.size, badPre, badPost, citedWithoutEvidence: noEv, preOnUndated, note: 'pre-1790 → included 且 dateBasis 引 refs/V1312；post-1790 → V13.14 起 period=hidden 且 dateBasis 含 includeDated（7 项嘉庆方案 1796＋展诗应律 1801＋鉴碧亭 1811）' });

  // 剩余 undated（无正文证据）清单记录
  const still = SITES.filter((s) => s.period === 'undated' && !postKeys.has(s.key)).map((s) => s.name);
  check('evidence.remainingUndated', still.length === 5 && still.includes('绿满轩') && still.includes('镜绿亭') && still.includes('延寿寺'), { remaining: still, note: '仍无年代正文证据 5 项（绿满轩、镜绿亭、延寿寺、福海沿岸与三岛、谐奇趣南湖）：保持 undated（V13.14 不改）' });
  const zb = byKey.get('qichun.extra.zhanshi').dateBasis.includes('1801') && byKey.get('qichun.jianbiting').dateBasis.includes('1811');
  check('evidence.explicitDating', zb, { zhanShi: byKey.get('qichun.extra.zhanshi').dateBasis.slice(0, 40), jianBiTing: byKey.get('qichun.jianbiting').dateBasis.slice(0, 40), note: 'V13.13：展诗应律 嘉庆六年 1801、鉴碧亭 嘉庆十六年 1811 两处确年' });
}

// ---- 4. 导览 20 机位标签（同 v1311）
const shotRows = [];
{
  const bad = []; const shots = ALL_SHOTS.filter((s) => s.id <= 20);
  for (const s of shots) {
    const hasRef = !!s.ref; const fileOk = fs.existsSync(`refs/ref${s.id}.png`);
    if (s.id <= 10 && (!hasRef || !fileOk)) bad.push(s.id);
    if (s.id >= 11 && hasRef) bad.push(s.id);
    shotRows.push({ id: s.id, name: s.name, ref: s.ref || null, refFile: hasRef ? `refs/ref${s.id}.png` : null });
  }
  check('shots.labels', shots.length === 20 && bad.length === 0 && shotRows.filter((r) => r.ref).length === 10, { total: shots.length, labelled: shotRows.filter((r) => r.ref).length, bad });
}

const failed = checks.filter((c) => !c.pass);
const outDir = 'out/v1316'; fs.mkdirSync(outDir, { recursive: true });
const anchorOf = (s) => { if (s.layout) { const [g, k] = s.layout.split('.'); return L[g][k].center; } if (s.layoutRef) return L[s.layoutRef].center || null; return s.anchor || null; };
const rowsOut = SITES.map((s) => ({ ...s, anchor: anchorOf(s) }));
const evOf = Object.fromEntries([...new Set(EV.map((e) => e.key))].map((k) => [k, EV.filter((e) => e.key === k).map((e) => e.ref + (e.verdict === 'post-1790' ? '(post)' : ''))]));
fs.writeFileSync(`${outDir}/register.json`, JSON.stringify({ version: 'V13.12', workingPhase: R.workingPhase, grades: R.grades, decisions: R.decisions, evidence: EV, shots: shotRows, sites: rowsOut }, null, 2) + '\n');
const esc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
const csv = ['module,kind,name,key,period,grade,dateBasis,inference,anchorX,anchorZ,V1312evidence'];
for (const s of rowsOut) csv.push([s.module, s.kind, s.name, s.key, s.period, s.grade, s.dateBasis, s.inference, s.anchor ? s.anchor[0] : '', s.anchor ? s.anchor[1] : '', (evOf[s.key] || []).join(' ')].map(esc).join(','));
fs.writeFileSync(`${outDir}/register.csv`, '\ufeff' + csv.join('\n') + '\n');

const PERIOD_LABEL = { included: '纳入 1790 视图', hidden: '默认隐藏（有据晚于 1790）', undated: '年代待核' };
const MOD = { changchun: '长春园', qichun: '绮春园', jiuzhou: '九州', fuhai: '福海', xiyanglou: '西洋楼' };
let md = `# 分期与资料台账（V13.11 建立；V13.12–V13.16 取证与分期更新）\n\n由 \`node tools/v1316_evidence.mjs\` 从 \`docs/period-register.json\` 校验并生成；机读版 \`out/v1316/register.json\`、\`out/v1316/register.csv\`；取证来源与逐字引文见 \`refs/V1312.md\`、\`refs/V1313.md\`（V13.11 初版校验工具仍为 \`tools/v1311_register.mjs\`）。\n\n工作分期：${R.workingPhase.label}（\`period.js\` id=${R.workingPhase.id}, year=${R.workingPhase.year}）。**年代依据（dateBasis）与证据等级（grade）分列**：grade 描述当前模型体量／形制的证据层级（${R.grades.join('、')}），不代替年代考证；未知年代（年代待核）不因登记而获得“1790 已证实”身份。\n\n## 分期决定（registry.phase，默认 1790 视图）\n\n| includeDated key | from | 依据 | 说明 |\n|---|---|---|---|\n`;
for (const d of R.decisions) md += `| ${d.key} | ${d.from} | ${d.source} | ${d.note} |\n`;
md += `\n## 逐景区／建筑登记（${rowsOut.length} 项）\n`;
for (const m of ['changchun', 'qichun', 'jiuzhou', 'fuhai', 'xiyanglou']) {
  const list = rowsOut.filter((s) => s.module === m);
  md += `\n### ${MOD[m]}（${list.length}）\n\n| 名称 | 类别 | 分期 | 年代依据 | 证据等级 | 推演点 | V13.12 取证 |\n|---|---|---|---|---|---|---|\n`;
  for (const s of list) md += `| ${s.name} | ${s.kind} | ${PERIOD_LABEL[s.period]} | ${s.dateBasis} | ${s.grade} | ${s.inference} | ${(evOf[s.key] || []).join(' ') || '—'} |\n`;
}
md += `\n## 取证结论（refs/V1312.md、refs/V1313.md、refs/V1316.md）\n\n- pre-1790 → included：28 项（九州 7 岛、长春园 11、西洋楼 10），dateBasis 改为引文出处；grade 不变。\n- post-1790 指向 → 仍 undated、dateBasis 注「待 B 闸」：9 项（绮春园 清夏斋、蔚藻堂、含晖楼、鉴碧亭 1811；补充景点 澄心堂、湛清轩、畅和堂、招凉榭、展诗应律 1801）。\n- 仍无正文证据（未取得）：5 项（绿满轩、镜绿亭、延寿寺、福海沿岸与三岛、谐奇趣南湖）。\n`;
md += `\n## 导览 20 机位参考标签\n\n| 机位 | 景名 | 参考标签 | 参考图 | 备注 |\n|---|---|---|---|---|\n`;
for (const s of shotRows) md += `| ${s.id} | ${s.name} | ${s.ref || '无逐机位参考标签'} | ${s.refFile || '—'} | ${s.ref ? '构图/形制参照，不作测绘依据' : '构图为项目推演（docs/COMPOSITION.md）'} |\n`;
md += `\n## 校验（${checks.length - failed.length}/${checks.length}）\n\n`;
for (const c of checks) md += `- ${c.pass ? 'PASS' : 'FAIL'} \`${c.id}\`\n`;
fs.writeFileSync('docs/V1311_PERIOD_REGISTER.md', md);

const page = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>分期与资料台账 · V13.16</title>
<style>body{background:#f4f0e4;color:#183e38;font:15px/1.6 system-ui;margin:3vw auto;width:96%;max-width:1500px}h1{font:600 clamp(24px,3.4vw,40px) serif}a{color:#176271}table{border-collapse:collapse;width:100%;margin:1em 0}td,th{border:1px solid #9ab5ac;padding:.35em .5em;vertical-align:top;font-size:14px}th{background:#dde8e1}.hidden{background:#f3e6d8}.undated{background:#eef0ee}.tag{white-space:nowrap}</style>
<h1>分期与资料台账 · V13.16 分期决定更新</h1><p>工作分期：${R.workingPhase.label}（${R.workingPhase.year}）。校验 ${checks.length - failed.length}/${checks.length} 通过；源数据 docs/period-register.json；取证 refs/V1312.md、refs/V1313.md、refs/V1316.md；机读版 <a href="register.json">register.json</a> · <a href="register.csv">register.csv</a>。V13.12/V13.13 取证：pre-1790 28 项改 included；V13.14：post-1790 指向 9 项按 B 闸加入 includeDated（hidden，1796×7／1801 展诗应律／1811 鉴碧亭）；未取得 5 项保持 undated。</p>
<h2>景区／建筑（${rowsOut.length}）</h2><table><tr><th>模块</th><th>名称</th><th>分期</th><th>年代依据</th><th>证据等级</th><th>推演点</th><th>取证</th></tr>${rowsOut.map((s) => `<tr class="${s.period}"><td>${MOD[s.module]}</td><td>${s.name}</td><td class="tag">${PERIOD_LABEL[s.period]}</td><td>${s.dateBasis}</td><td class="tag">${s.grade}</td><td>${s.inference}</td><td>${(evOf[s.key] || []).join(' ') || '—'}</td></tr>`).join('')}</table>
<h2>取证条目</h2><table><tr><th>key</th><th>ref</th><th>verdict</th><th>quote</th></tr>${EV.map((e) => `<tr><td>${e.key}</td><td>${e.ref}</td><td>${e.verdict}</td><td>${e.quote}</td></tr>`).join('')}</table></html>`;
fs.writeFileSync(`${outDir}/index.html`, page);
fs.writeFileSync(`${outDir}/validation.json`, JSON.stringify({ generated: new Date().toISOString(), pass: failed.length === 0, checks, counts: { sites: rowsOut.length, period: rowsOut.reduce((a, s) => { a[s.period] = (a[s.period] || 0) + 1; return a; }, {}), evidence: EV.length, pre: EV.filter((e) => e.verdict === 'pre-1790').length, post: EV.filter((e) => e.verdict === 'post-1790').length } }, null, 2) + '\n');

console.log(`\n${checks.length - failed.length}/${checks.length} 断言通过${failed.length ? '；失败：' + failed.map((c) => c.id).join(', ') : ''}`);
if (failed.length) process.exitCode = 1;
