from pathlib import Path
import json,hashlib,re,csv,html,zipfile
from collections import Counter
from PIL import Image,ImageDraw,ImageFont
root=Path('out/v130');assert (root/'collected').exists()
views=json.loads((root/'views.json').read_text());records={j['id']:json.loads((root/f'frames/{j["id"]}.json').read_text()) for j in views};runtime=records['13'];original=json.loads((root/'source-manifest.json').read_text())['original']
assert all(hashlib.sha256(Path(p).read_bytes()).hexdigest()==h for p,h in original.items())
assert all(len(r['modules'])==12 and not any('threw during build' in s or '[uncaught]' in s for s in r['logs']) for r in records.values())
assert all(r['buildings']==records['03']['buildings'] or [dict(b,in_frustum=False) for b in r['buildings']]==[dict(b,in_frustum=False) for b in records['03']['buildings']] for r in records.values())
frames=[]
for j in views:
 p=root/f'frames/{j["id"]}.png'
 with Image.open(p) as im:im.load();assert im.size==(1920,1080)
 frames.append({'id':j['id'],'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'gpu':records[j['id']]['gpu']})
assert len({f['sha256'] for f in frames})==13
sources=[
 {'id':'S1','title':'项目美术设定：目标1760—1790年','url':'../../docs/ART_BIBLE.md','fact':'本地项目目标，不是历史史料。'},
 {'id':'S2','title':'海淀区政府资料库：圆明园遗址','url':'https://zyk.bjhd.gov.cn/kjhd/whhd/hdww/wwcl/202208/t20220801_4545999_hd.shtml','fact':'资料描述正觉寺中轴含文殊亭，并指出绮春园在嘉庆时期大加修葺。'},
 {'id':'S3','title':'王文涛：紫禁城宁寿宫区与长春园含经堂区建筑关系探讨（故宫博物院）','url':'https://img.dpm.org.cn/Uploads/File/2020/03/27/u5e7db6f5d6c90.pdf','fact':'含经堂本体七间重檐；三友轩属西路；神心妙达殿在嘉庆中期改为带抱厦的看戏殿。','pages':'PDF第8页：含经堂形制、东西路及分期。本文不用于证明海岳开襟布局。'},
 {'id':'S4','title':'圆明园遗址公园：园区C6海岳开襟','url':'https://www.yuanmingyuanpark.cn/ts/tjj/202005/t20200514_4404320.html','fact':'官方现场照片与讲解入口；本次未取得足以校准亭廊平面的资料，不证明某种亭形。'}]

issues=[
 {'id':'A01','priority':'P0','title':'目标年代与建筑分期缺少逐项对应','evidence':'项目目标为1760—1790，但没有逐建筑分期表。资料记载绮春园在嘉庆时期大修、含经堂看戏殿经历嘉庆改建；现模型未区分这些阶段。宫门具体年份本轮降为待核实，不据此前期检索判断直接删改。','code':'src/sites/changchun/qichun.js:10；src/sites/changchun/changchun.js:84','views':['03','11','13'],'sources':['S1','S2','S3'],'action':'先锁定一个重建时点，给后期增建设分期可见性；保存现状作为对照。'},
 {'id':'A02','priority':'P0','title':'含经堂东西院落与主殿形制需校正','evidence':'运行几何将三友轩、静莲斋和待月楼放在主轴东侧（x=1767，主轴x=1690）；研究将三友轩列于西路。主殿现为单檐歇山，研究为七间重檐；现有七间数量本身吻合。','code':'src/sites/changchun/changchun.js:63,84—95','views':['03','04'],'sources':['S3'],'action':'按有依据的分期平面重排东西路，再校准主殿及邻院轮廓；不能只镜像整片院落代替逐项复核。'},
 {'id':'A03','priority':'P1','title':'海岳开襟的通用亭楼组合尚缺原址依据','evidence':'当前是矩形三层楼＋四座六角亭。已找到官方现场照片和讲解入口，但本轮未取得同分期平面图；四角亭及廊道对应仍未确认，不能把“应改为方亭”当作已证实结论。','code':'src/sites/changchun/special.js:59—94','views':['05','06'],'sources':['S4'],'action':'取得同分期平面与形制依据后，逐项核对台地、四角亭及廊道；暂不凭通用构件直接重建。'},
 {'id':'A04','priority':'P1','title':'正觉寺缺少中轴关键建筑文殊亭','evidence':'运行记录只有6个殿楼放置对象，代码没有文殊亭；当前院落以通用主殿和后楼代替了更完整的历史序列。','code':'src/sites/changchun/qichun.js:48—61','views':['10'],'sources':['S2'],'action':'列全山门、天王殿、三圣殿、文殊亭、最上楼及配殿的证据与位置，优先补中轴序列。'},
 {'id':'A05','priority':'P1','title':'文字图集溢出导致跨园匾额错名','evidence':'本场景109块匾，48格图集；59个挂点超出可用文字／样式格而回退第0格“正大光明”。含经堂、青瑶榭、敷春堂和绮春园宫门均受影响。','code':'src/props/plaque.js:28,223—237','views':['04','06','09','13'],'sources':[],'action':'扩展为多图集或分页材质，禁止用另一块匾名兜底；用超过48种文字的实际场景验证。'},
 {'id':'A06','priority':'P1','title':'全部建筑固定远景细节，缺少独立近景等级','evidence':'218个放置对象均为far，detail仅0.3/0.4/0.55；筒瓦、勾头滴水、椽子、部分雀替与脊兽几何被省略或简化。','code':'src/sites/changchun/site.js:81；src/arch-cn/roof.js:208,337,452；src/arch-cn/hall.js:329','views':['04','06','09','13'],'sources':[],'action':'为通过分期和形制检查的代表建筑增加近景LOD；先做含经堂、海岳开襟、敷春堂各一处，不全园盲目增面。'},
 {'id':'A07','priority':'P1','title':'独立机位与条件构建覆盖不足','evidence':'原二十景没有这些院落的专门近景。本轮补13个审查机位；宫门11被柳树遮挡，13斜俯视已补证。另有3个补充景点因既有机位可见性条件未构建，并非没有源代码。','code':'src/world/shots.js；src/sites/changchun/qichun.js:167—169','views':['07','11','13'],'sources':[],'action':'正式导览添加新视点前，重新核查条件构建与LOD，区别视锥覆盖、遮挡和真实缺模。'},
 {'id':'A08','priority':'P2','title':'近景天空条纹属于待定位渲染问题','evidence':'多张低机位图出现明显天空条纹；尚未定位原因，不能据此判定建筑模型有误，也不能作为最终美术交付。','code':'诊断图04/06/09/11；渲染管线待定位','views':['04','06','09','11'],'sources':[],'action':'模型问题完成后做固定机位的渲染管线复核；本次保留原图，不通过调色掩盖。'}]
(root/'sources.json').write_text(json.dumps(sources,ensure_ascii=False,indent=2)+'\n');(root/'issues.json').write_text(json.dumps(issues,ensure_ascii=False,indent=2)+'\n')
inv=json.loads(Path('out/project-plan/inventory.json').read_text())
defs=[]
for group,key in [('长春园','changchun'),('绮春园','qichun')]:
 for d in inv['site_groups'][key]:defs.append((group,d['name'],d['center'],'主景区'))
s=Path('src/sites/changchun/qichun.js').read_text().split('const EXTRA = {')[1].split('\n};')[0]
for n,x,z in re.findall(r"name: '([^']+)', center: \[([\d.-]+), ([\d.-]+)\]",s):defs.append(('绮春园',n,[float(x),float(z)],'条件补充景点'))
active={d['name'] for d in runtime['sites']['sites']};counts=Counter(b['site'] for b in runtime['buildings'])
dedicated={'含经堂':['03','04'],'海岳开襟':['05','06'],'敷春堂':['08','09'],'正觉寺':['10'],'绮春园宫门':['11','13'],'法慧寺':['12'],'宝相寺':['12']}
coverage=[]
for group,name,center,kind in defs:
 coverage.append({'garden':group,'site':name,'center':center,'kind':kind,'built':name in active,'placed_objects':counts[name],'dedicated_views':dedicated.get(name,[]),'frustum_views':[i for i,r in records.items() if any(b['site']==name and b['in_frustum'] for b in r['buildings'])],'historical_status':'优先核查，问题见清单' if name in dedicated else '未完成逐建筑史料复核'})
(root/'coverage.json').write_text(json.dumps(coverage,ensure_ascii=False,indent=2)+'\n')
with (root/'coverage.csv').open('w') as f:
 w=csv.writer(f);w.writerow(['园','景区','登记类型','已构建','放置对象','独立审查图','视锥相交图（不等于无遮挡）'])
 for d in coverage:w.writerow([d['garden'],d['site'],d['kind'],d['built'],d['placed_objects'],','.join(d['dedicated_views']),','.join(d['frustum_views'])])
missing=[d['site'] for d in coverage if not d['built']]
assert len(coverage)==33 and len(active)==30 and len(missing)==3
owners=json.loads((root/'owners.json').read_text());assert set(owners)=={j['id'] for j in views}
machine=Counter('sulab' if v.startswith('GPU-') else v for v in owners.values())
validation={'scope':'只读建筑与空间审查，非考古验收或修正后成片','resolution':[1920,1080],'samples':16,'frames':frames,'owners':owners,'machine_frames':dict(machine),'original_source_unchanged':True,'modules_built':12,'active_sites':30,'registered_sites':33,'conditional_sites_not_built':missing,'placed_architecture_objects':218,'all_far_lod':True,'atlas_overflow_slots':59,'notes':['建筑对象计数不含墙、廊、台地，不是历史建筑总数。','相机视锥与包围盒相交不表示无遮挡。','固定原有世界构建与光照，未改正式二十景机位或模型。','源代码只有快照统计钩子，正式src逐文件SHA-256不变。']}
(root/'validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n')
font=ImageFont.truetype('/System/Library/Fonts/STHeiti Medium.ttc',22);sheet=Image.new('RGB',(1920,1975),(24,28,31));draw=ImageDraw.Draw(sheet)
for k,j in enumerate(views):
 x=k%3*640;y=k//3*395
 with Image.open(root/f'frames/{j["id"]}.png') as im:sheet.paste(im.resize((640,360)),(x,y+35))
 draw.text((x+12,y+5),j['id']+' '+j['name'],font=font,fill='white')
sheet.save(root/'overview.jpg',quality=95)
# 双图保留被树遮挡的首轮机位与可读的复核机位。
pair=Image.new('RGB',(1920,585),(24,28,31));d=ImageDraw.Draw(pair)
for k,(i,label) in enumerate([('11','11 原近景：柳树遮挡'),('13','13 斜俯视复核：不移动植被')]):
 with Image.open(root/f'frames/{i}.png') as im:pair.paste(im.resize((960,540)),(k*960,45))
 d.text((k*960+15,9),label,font=font,fill='white')
pair.save(root/'gate-review.jpg',quality=95)
# 标注当前模型水系和主景区位置。
bounds=json.loads((root/'map-bounds.json').read_text())['bounds'];base=Image.open(root/'water-layout.png').convert('RGB').resize((808,1472));d=ImageDraw.Draw(base);small=ImageFont.truetype('/System/Library/Fonts/STHeiti Medium.ttc',16)
for c in coverage:
 x=(c['center'][0]-bounds[0])/(bounds[2]-bounds[0])*808;y=(c['center'][1]-bounds[1])/(bounds[3]-bounds[1])*1472
 color='#edbf71' if c['built'] else '#ec7777';d.ellipse((x-5,y-5,x+5,y+5),fill=color);d.text((x+8,y-10),c['site'],font=small,fill=color)
base.save(root/'annotated-layout.png')
esc=html.escape
page='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V13.0 三园空间与建筑审查</title><style>body{max-width:1560px;margin:28px auto;padding:0 22px;background:#171d20;color:#eef0e8;font:17px/1.7 system-ui}a{color:#a6d9f0}h1{font-size:30px}img{max-width:100%;height:auto}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:20px}figure{margin:0}article{padding:16px;border:1px solid #52616a;margin:16px 0}.p0{border-left:5px solid #eeac80}table{border-collapse:collapse;width:100%;font-size:14px}td,th{padding:8px;border:1px solid #56616b;text-align:left}.scroll{overflow:auto}.muted{color:#b8c2c8}</style><h1>V13.0 · 回到圆明园三园重建</h1>'''
page+='<p>本轮优先审查长春、绮春，新增13张1920×1080原模型诊断图。正式模型和原二十景未改；这不是修正后的效果图，也不是全园史料验收。</p><p><a href="../../docs/PROJECT_PLAN.md">总计划</a> · <a href="../../docs/V130_AUDIT.md">审查报告</a> · <a href="coverage.csv">覆盖表</a> · <a href="validation.json">运行及文件校验</a> · <a href="V13.0-audit.zip">下载审查包</a></p>'
page+=f'<p>33个登记景区中本次构建30个；218个建筑放置对象均为远景等级。{esc("、".join(missing))}有源代码，但被原机位条件跳过。图集容量问题影响59个匾额挂点。三机唯一图片：{esc(str(dict(machine)))}。</p><img src="overview.jpg" alt="13张独立审查图总览"><h2>按优先级处理的问题</h2>'
for issue in issues:
 page+=f'<article class="{issue["priority"].lower()}"><h3>{issue["priority"]} · {issue["title"]}</h3><p>{esc(issue["evidence"])}</p><p>下一步：{esc(issue["action"])}</p><p class="muted">代码：{esc(issue["code"])}　图：'+', '.join(f'<a href="frames/{i}.png">{i}</a>' for i in issue['views'])+'　依据：'+', '.join(f'<a href="#source-{i}">{i}</a>' for i in issue['sources'])+'</p></article>'
page+='<h2>独立机位</h2><p>机位专为审查设置；缺少原址尺度依据的部分保留待核验状态。天空条纹为待定位渲染异常，原样保留。</p><div class="grid">'
for j in views:page+=f'<figure><a href="frames/{j["id"]}.png"><img loading="lazy" src="frames/{j["id"]}.png" alt="{esc(j["name"])}"></a><figcaption>{j["id"]} · {esc(j["name"])}</figcaption></figure>'
page+='</div><h2>宫门遮挡复核</h2><img src="gate-review.jpg"><h2>当前模型空间与覆盖</h2><p>下图由现有水体距离场生成，不是历史实测图。黄色为本次生成景区，红色为条件跳过的补充景区。视锥相交不等于实际可见。</p><details><summary>展开模型水系与景区位置</summary><img src="annotated-layout.png"></details><div class="scroll"><table><tr><th>园</th><th>景区</th><th>类别</th><th>构建</th><th>放置对象</th><th>独立图</th><th>史料验收</th></tr>'
for c in coverage:page+='<tr>'+''.join('<td>'+esc(str(v))+'</td>' for v in [c['garden'],c['site'],c['kind'],'有' if c['built'] else '条件跳过',c['placed_objects'],','.join(c['dedicated_views']) or '仅总览',c['historical_status']])+'</tr>'
page+='</table></div><h2>史料来源与边界</h2>'
for source in sources:page+=f'<p id="source-{source["id"]}">{source["id"]} · <a href="{source["url"]}">{esc(source["title"])}</a>：{esc(source["fact"])} {esc(source.get("pages",""))}</p>'
page+='<p>查核日期：2026-12-16。研究中的建筑时期和平面仍需逐项映射到模型；没有把示意图当测绘。研究PDF不随审查包再分发。下一步先锁定分期，修正证据明确的含经堂布局和正觉寺缺项，修复匾额容量，再增加近景LOD；海岳开襟先补依据。</p></html>'
(root/'index.html').write_text(page)
print('Validated',len(views),'views;',dict(machine),'missing conditional',missing)
