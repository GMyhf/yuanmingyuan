"""Consolidated review entry for the six user-reported film issues."""
from pathlib import Path
import json,html
r=Path('out/film-visual-review');r.mkdir(exist_ok=True)
items=[
 ('海晏堂','道路闪、蛇喷水方向、草地模型感','道路已有原生4K对照；普通纹理变化仍在。蛇口方向和草地整体仍需专项确认。',[('道路/方壶4K对照','../v1332-review/index.html')]),
 ('穿廊','大树模型感、两个人物粗糙','树根/树池和人物已有候选；人物自然度与原像素树形仍待视觉选择。',[('树木与空间修订','../v1331-repair-review/index.html'),('人物候选','../v1333-review/index.html')]),
 ('长春书屋','窗未打开、椅子挡画','四窗扇与移椅已有短动态；实际可见动作、挂画遮挡及窗外景观待确认。',[('书屋候选','../v1331-repair-review/index.html')]),
 ('舟行福海','人物粗糙','握杆与人物已有候选；衣褶、脸部、身体重心和舟行构图仍待视觉选择。',[('握杆与构图','../v1331-repair-review/index.html'),('人物候选','../v1333-review/index.html')]),
 ('方壶胜境','画面闪点','部分孤立亮点显著减少，仍有残余。需原速判断，不等于全画面无闪。',[('原生4K闪点对照','../v1332-review/index.html')]),
 ('万园之园','俯瞰模型感、粗糙','本轮检查整体石岸与前景林缘；V13.49仅验证此前岸坡，不包含本轮新增石岸和植被。',[('V13.50全图对照','../v1350-review/index.html'),('此前岸坡动态','../v1349-review/index.html')]),
]
rows=[];records=[]
selection_path=r/'candidate-selection.json'
latest={x['name']:x for x in json.loads(selection_path.read_text())['issues']} if selection_path.exists() else {}
for name,problem,state,links in items:
 if name in latest:state=latest[name]['assessment']+'；'+'；'.join(latest[name]['open'])
 for _,link in links:assert (r/link).resolve().exists(),link
 anchors=' · '.join(f'<a href="{link}">{html.escape(label)}</a>' for label,link in links)
 rows.append(f'<tr><th>{name}</th><td>{problem}</td><td>{state}<br>{anchors}</td><td>未记录人工通过</td></tr>');records.append({'shot':name,'user_problem':problem,'evidence_status':state,'links':[link for _,link in links],'human_acceptance':'not_recorded'})
(r/'review-status.json').write_text(json.dumps({'final_goal':'改善整体观感并解决六组用户问题后交付完整正片','candidate_full_film_render_started':False,'issues':records},ensure_ascii=False,indent=2)+'\n')
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>圆明园正片视觉收尾</title><style>body{max-width:1400px;margin:24px auto;padding:20px;background:#172125;color:#eee;font:17px/1.8 system-ui}a{color:#9bd4ff}table{border-collapse:collapse;width:100%}th,td{border:1px solid #526267;padding:12px;vertical-align:top;text-align:left}img{max-width:100%}</style><h1>最终交付：改善后的完整正片</h1><p>样片用于选择，不替代正片。以下六组来自对V13.30的反馈；技术检查和视觉验收分开，目前不把任何未记录的人工选择算作通过。</p><p><a href="../../docs/FILM_VISUAL_ACCEPTANCE.md">收尾清单与交付条件</a> · <a href="../v1330-film/yuanmingyuan-v1330-4k.mp4">原反馈正片V13.30</a> · <a href="../v1350-review/index.html">本轮整体景观对照</a></p><h2>统一收尾，不再追加片尾小样</h2><p><a href="closeout.html">进入六项统一复核：12秒汇编、逐项结论和剩余工作</a> · <a href="candidate-selection.json">候选选择表</a></p><p>生产替换清单尚未冻结。六项视觉通过后，才进入必要重渲、合成与全片验收。</p><video controls playsinline preload="metadata" width="1280" src="six-issue-review-12s.mp4"></video><h2>六组问题的收尾入口</h2><table><thead><tr><th>镜头</th><th>用户问题</th><th>已有证据与剩余问题</th><th>视觉状态</th></tr></thead><tbody>'''+''.join(rows)+'''</tbody></table><h2>接下来如何进入正片</h2><p>先选择本轮全图方向，再回到六组问题的同一清单。对拟采用的最终镜头确认静帧和短动态，统一跨镜头观感后冻结替换清单，渲染必要段落并合成完整审看版。全片原速审看通过后，再完成帧数、解码、音轨等技术校验及经授权的发布。</p></html>''');print('FILM_VISUAL_REVIEW_READY',len(records))
