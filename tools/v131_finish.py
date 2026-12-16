"""V13.1结构、分期、图集和近景切换的实际场景校验及对照页。"""
from pathlib import Path
from collections import Counter
import json,hashlib,csv,html,zipfile
from PIL import Image,ImageDraw,ImageFont
root=Path('out/v131');assert (root/'collected').exists()
views=json.loads((root/'views.json').read_text());records={j['id']:json.loads((root/f'frames/{j["id"]}.json').read_text()) for j in views}
for r in records.values():
 assert len(r['modules'])==12
 assert not any('[uncaught]' in s or '构建出错' in s or 'threw during build' in s for s in r['logs'])
r=records['15'];buildings=r['buildings']
def named(name):return next(b for b in buildings if b['name']==name and b['reconstruction']['spec'] and (name!='含经堂' or b['reconstruction']['nearCandidate']))
def cx(b):return (b['min'][0]+b['max'][0])/2
def cz(b):return (b['min'][2]+b['max'][2])/2
hall=named('含经堂');san=named('三友轩');dai=named('待月楼');wen=named('文殊亭')
assert hall['reconstruction']['spec']['tiers']==2 and len(hall['reconstruction']['spec']['bays'])==4
assert cx(dai)<cx(san)<cx(hall) and cz(named('静莲斋'))<cz(san)
assert len(san['reconstruction']['spec']['bays'])==2 and len(dai['reconstruction']['spec']['bays'])==2
assert dai['reconstruction']['heading']==90 and dai['reconstruction']['spec']['storeys']==2
assert wen['reconstruction']['spec']['shape']=='oct' and wen['reconstruction']['spec']['tiers']==2
assert cz(named('最上楼'))<cz(wen)<cz(named('三圣殿'))
assert not any(b['site'] in ('绮春园宫门','涵秋馆') for b in buildings)
phase=r['phase'];assert phase['year']==1790 and all(x['included']==(x['from']<=1790) for x in phase['decisions'])
assert records['01']['near']['active']==0
for key in ('04','09','14','15'):assert records[key]['near']['active']>=1
slots=r['plaqueSlots'];assign=r['plaqueAtlas']['assignments'];assert len(slots)==len(assign)==len(r['plaqueTexts'])
cell_keys={}
for i,a in enumerate(assign):
 assert a['slot']==i and a['text']==r['plaqueTexts'][i]
 if slots[i].get('text') and len(slots[i]['text'])<=5:assert a['text']==slots[i]['text']
 key=(a['page'],a['cell']);value=(a['text'],a['style'])
 assert key not in cell_keys or cell_keys[key]==value
 cell_keys[key]=value
 assert 0<=a['cell']<48
sea_file='src/sites/changchun/special.js';old=json.loads(Path('out/v130/source-manifest.json').read_text())['original']
assert hashlib.sha256(Path(sea_file).read_bytes()).hexdigest()==old[sea_file]
owners=json.loads((root/'owners.json').read_text());assert set(owners)=={j['id'] for j in views}
rows=[];seen=set();font=ImageFont.truetype('/System/Library/Fonts/STHeiti Medium.ttc',23)
sheet=Image.new('RGB',(1920,1975),(24,28,31));d=ImageDraw.Draw(sheet)
for k,j in enumerate(views):
 p=root/f'frames/{j["id"]}.png';digest=hashlib.sha256(p.read_bytes()).hexdigest();assert digest not in seen;seen.add(digest)
 with Image.open(p) as im:
  im.load();assert im.size==(1920,1080)
  x=k%3*640;y=k//3*395;sheet.paste(im.resize((640,360)),(x,y+35))
 name='三友轩近景' if j['id']=='15' else j['name'];d.text((x+10,y+4),j['id']+' '+name,font=font,fill='white')
 rows.append({'id':j['id'],'sha256':digest})
 if int(j['id'])<=13:
  pair=Image.new('RGB',(1920,585),(24,28,31));pd=ImageDraw.Draw(pair)
  for n,version in enumerate(('v130','v131')):
   with Image.open(f'out/{version}/frames/{j["id"]}.png') as im:pair.paste(im.resize((960,540)),(n*960,45))
   pd.text((n*960+15,8),('V13.0 审查前' if n==0 else 'V13.1 修正后')+' · '+j['name'],font=font,fill='white')
  pair.save(root/f'compare-{j["id"]}.jpg',quality=96)
sheet.save(root/'overview.jpg',quality=95)
# 覆盖表逐项保留未知分期，而不是从模型存在反推历史存在。
coverage=json.loads(Path('out/v130/coverage.json').read_text());phase_rows=[]
for c in coverage:
 name=c['site'];status='年代／现形尚待核；作为待考证背景保留';date='未知';source='待补'
 if name in ('绮春园宫门','涵秋馆'):status='本期排除；不虚构早期替代建筑';date='1809';source='公园官方／内务府档案'
 elif name=='正觉寺':status='本期纳入；文殊亭尺寸装修仍属推演';date='1773';source='故宫学刊2021'
 elif name=='含经堂':status='已修关键形制与相对布局；其余逐栋待核';date='乾隆时期';source='王文涛研究第8页'
 elif name=='海岳开襟':status='仅补资料，未改原几何；须分开乾隆和咸丰图样';date='分期核对中';source='圆明园研究80期'
 phase_rows.append({'garden':c['garden'],'site':name,'date':date,'status':status,'source':source})
(root/'phase-register.json').write_text(json.dumps(phase_rows,ensure_ascii=False,indent=2)+'\n')
with (root/'phase-register.csv').open('w') as f:
 w=csv.writer(f);w.writerow(['园','景区','年代','本轮状态','依据'])
 for x in phase_rows:w.writerow(x.values())
validation={'frames':rows,'owners':owners,'machine_frames':dict(Counter('sulab' if v.startswith('GPU-') else v for v in owners.values())),'phase':phase,'objects':len(buildings),'plaque_slots':len(slots),'atlas_pages':r['plaqueAtlas']['pages'],'wrong_atlas_aliases':0,'near_active':{i:records[i]['near']['active'] for i in records},'haiyue_geometry_source_unchanged':True,'structure_checks':'七间重檐、三友西路三间、待月东向三间双层、文殊亭八角重檐及轴线次序全部通过','limitations':['各院坐标、进深、台基及装饰未完成测绘标定','非全园逐建筑年代验收','原天空条纹尚待定位']}
(root/'validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n')
esc=html.escape
page='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V13.1 分期与结构修正</title><style>body{max-width:1560px;margin:28px auto;padding:0 24px;background:#182024;color:#edf0e5;font:17px/1.7 system-ui}a{color:#9bd7f5}img{max-width:100%;height:auto}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(350px,1fr));gap:20px}figure{margin:0}table{border-collapse:collapse;width:100%;font-size:14px}td,th{padding:8px;border:1px solid #54646c}.scroll{overflow:auto}</style><h1>V13.1 · 分期、结构、匾额与近景</h1>'''
page+='<p>工作分期约1790年。已排除已证实后期宫门和涵秋馆，修正含经堂关键结构、补文殊亭，并修复图集容量。各院间距、进深和装饰仍含程序推演，其他建筑分期仍需逐项考证。</p><p><a href="../../docs/V131_CHANGES.md">完整变更说明</a> · <a href="../../refs/V131.md">原址资料与分期依据</a> · <a href="../../docs/PROJECT_PLAN.md">全园总计划</a> · <a href="phase-register.csv">逐景区分期表</a> · <a href="validation.json">校验清单</a> · <a href="V13.1-review.zip">对照包</a></p>'
page+=f'<p>15张1920×1080新图，13组同机位对照。{len(slots)}块匾额／{r["plaqueAtlas"]["pages"]}页，容量回退0；含经堂、三友轩、敷春堂、文殊亭近景激活检查通过。实际唯一图片归属：{esc(str(validation['machine_frames']))}。sulab释放空闲卡后补位，Studio未达到空闲阈值，三机持续检查。</p><img src="overview.jpg"><h2>同机位修正前后</h2><p>左V13.0，右V13.1。门区消失是分期过滤；原址早期入口仍未定位。近景图04/09同时包含结构、图集及细节切换，不是单一变量实验。</p>'
for i in ('03','04','09','10','13','06','01'):
 page+=f'<img loading="lazy" src="compare-{i}.jpg" alt="对照{i}">'
page+='<h2>新增近景</h2><div class="grid">'
for i,name in [('14','文殊亭：八角重檐与围护，未制作造像'),('15','三友轩近景；待月楼的相对位置由总图和几何数据核对')]:page+=f'<figure><a href="frames/{i}.png"><img src="frames/{i}.png"></a><figcaption>{name}</figcaption></figure>'
page+='</div><details><summary>全部原图与同机位对照</summary><div class="grid">'
for j in views:
 i=j['id'];name='三友轩近景' if i=='15' else j['name'];page+=f'<figure><a href="frames/{i}.png"><img loading="lazy" src="frames/{i}.png"></a><figcaption>{i} · {esc(name)}'+(f' · <a href="compare-{i}.jpg">同机位对照</a>' if int(i)<=13 else '')+'</figcaption></figure>'
page+='</div></details><div>'
page+='</div><h2>海岳开襟证据整理</h2><p>已补入公园刊载的天津大学复原研究，区分乾隆修缮档、咸丰图样、实测资料与作者推测。原几何保持不变；先取得原图清晰版本、校准分期轴网，再动亭廊。详见上方原址依据。</p><h2>逐景区分期状态</h2><div class="scroll"><table><tr><th>园</th><th>景区</th><th>年代</th><th>本轮状态</th><th>依据</th></tr>'
for x in phase_rows:page+='<tr>'+''.join('<td>'+esc(str(v))+'</td>' for v in x.values())+'</tr>'
page+='</table></div><p>原天空条纹尚未修复；这些图片用于结构评审，不是最终成片。</p></html>'
(root/'index.html').write_text(page)
print('V13.1 validated:',validation['objects'],'objects,',validation['plaque_slots'],'plaques, 15 views')
