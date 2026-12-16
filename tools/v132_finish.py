"""校验实际场景几何与寺墙连接，生成有明确证据边界的对照页。"""
from pathlib import Path
from collections import Counter
import json,hashlib,math,html,zipfile
from PIL import Image,ImageDraw,ImageFont
root=Path('out/v132');assert (root/'collected').exists()
views=json.loads((root/'views.json').read_text());records={v['id']:json.loads((root/f'frames/{v["id"]}.json').read_text()) for v in views}
assert len(views)==12
for r in records.values():
 assert len(r['modules'])==12
 assert not any('构建出错' in x or 'threw during build' in x or '[uncaught]' in x for x in r['logs'])
r=records['18'];sea=r['haiyue'];temple=r['zhengjue'];bs=r['buildings']
assert sea['lowerRadius']==39 and sea['upperRadius']==31.3
assert sea['counts']=={'main':1,'annexes':2,'pavilions':4,'corridors':4,'paifang':4}
main=next(b for b in bs if b['name']=='海岳开襟正楼')
assert main['reconstruction']['spec']['storeys']==3 and main['reconstruction']['spec']['roof']=='十字脊'
assert abs(main['min'][1]-sea['levels'][1])<1e-5
assert sum(b['name']=='海岳重檐方亭' for b in bs)==4 and sum(b['name']=='海岳码头牌楼' for b in bs)==4
annexes=[b for b in bs if b['name'] in ('海岳北穿堂','海岳南穿堂')]
clearances={}
for b in annexes:
 assert b['reconstruction']['spec']['tiers']==2 and len(b['reconstruction']['spec']['bays'])==2
 dz=max(b['min'][2]-main['max'][2],main['min'][2]-b['max'][2]);assert dz>2
 clearances[b['name']]=dz
lengths=[]
for pts in sea['corridors']:
 assert len(pts)==10
 ds=[math.dist(a,b) for a,b in zip(pts,pts[1:])];assert all(1.9<d<2.2 for d in ds);lengths.append(sum(ds))
assert len(sea['corridors'])==4
assert temple['centerZ']>temple['gardenSouth'] and abs(temple['templeRearZ']-temple['northWallZ'])<1e-9
selected=[b for b in bs if b['site']=='正觉寺'];assert selected and all(b['min'][2]>temple['northWallZ'] for b in selected)
gates=[g for g in r['gardenWall']['gates'] if '正觉寺北通园门' in g.get('name','')];assert len(gates)==2

def segment_distance(p,a,b):
 dx,dz=b[0]-a[0],b[1]-a[1];den=dx*dx+dz*dz
 t=max(0,min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/den)) if den else 0
 return math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz)
gap=[]
for i,g in enumerate(gates):
 p=g['pos'];assert abs(p[2]-temple['northWallZ'])<1e-5
 assert min(abs(p[0]-temple['x']-dx) for dx in temple['northGateOffsets'])<1e-5
 d=min(segment_distance([p[0],p[2]],a,b) for run in r['gardenWall']['runs'] for a,b in zip(run,run[1:]));assert d>1.0,d
 gap.append({'gate':g['name'],'position':p,'distance_to_wall_run_m':d})
assert records['06']['near']['active']>=1 and records['01']['near']['active']==0
assert records['20']['job']['diagnosticHide']==['vegetation','flora']
owners=json.loads((root/'owners.json').read_text());assert set(owners)=={v['id'] for v in views}
rows=[];hashes=set();font=ImageFont.truetype('/System/Library/Fonts/STHeiti Medium.ttc',22)
sheet=Image.new('RGB',(1920,1580),(22,28,31));draw=ImageDraw.Draw(sheet)
for k,j in enumerate(views):
 p=root/f'frames/{j["id"]}.png';h=hashlib.sha256(p.read_bytes()).hexdigest();assert h not in hashes;hashes.add(h)
 with Image.open(p) as im:
  im.load();assert im.size==(1920,1080);x=k%3*640;y=k//3*395;sheet.paste(im.resize((640,360)),(x,y+35))
 draw.text((x+10,y+5),j['id']+' '+j['name'],font=font,fill='white');rows.append({'id':j['id'],'sha256':h,'diagnostic':bool(j.get('diagnosticHide'))})
 if j.get('baseline'):
  pair=Image.new('RGB',(1920,585),(22,28,31));d=ImageDraw.Draw(pair)
  for i,src in enumerate((Path(j['baseline']),p)):
   with Image.open(src) as im:pair.paste(im.resize((960,540)),(i*960,45))
  d.text((12,8),'V13.1 基线',font=font,fill='white')
  d.text((972,8),'V13.2 '+('相对机位（随寺院平移）' if j['id'] in ('10','14') else '同世界机位'),font=font,fill='white')
  pair.save(root/f'compare-{j["id"]}.jpg',quality=95)
sheet.save(root/'overview.jpg',quality=95)
validation={'scope':'结构工作模型和相对拓扑校准；非原址实测复原','frames':rows,'machine_frames':dict(Counter('sulab' if v.startswith('GPU-') else v for v in owners.values())),'owners':owners,'sea':sea,'main_bottom_error_m':abs(main['min'][1]-sea['levels'][1]),'main_annex_gaps_m':clearances,'corridor_lengths_m':lengths,'temple':temple,'temple_min_building_z':min(b['min'][2] for b in selected),'gate_checks':gap,'all_modules_built':12,'near_active':{i:records[i]['near']['active'] for i in records},'comparison_modes':{j['id']:j.get('comparison','new viewpoint') for j in views},'limitations':['台高、柱高、细部及亭廊位置含推演','绝对坐标尚未与总图测绘配准','两个连接口的数量与造型尚未核原图','天空条纹尚未解决']}
(root/'validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n')
evidence=[
 {'item':'主楼与建筑种类','basis':'乾隆修缮资料的研究转引','implementation':'三层四出轩／十字脊，两穿堂、四方亭、四廊、四牌楼','limit':'档案原件尚未逐页核对，装饰未定稿'},
 {'item':'二层圆台','basis':'研究结合后期图样与1933实测','implementation':'直径62.6米工作参考','limit':'不是1790实测尺度'},
 {'item':'亭廊位置','basis':'作者总体假设方案','implementation':'北南围合、东西留开口，四段各九间','limit':'平面坐标与亭尺度是工作假设'},
 {'item':'正觉寺墙外','basis':'故宫研究（墙外）；本轮工程方案（连接）','implementation':'主体在近似园墙外，北向连接','limit':'绝对坐标未配准'},
 {'item':'北侧连接口','basis':'本轮工程方案','implementation':'两处小门与共墙接合','limit':'数量、间距、造型不是已核史实'},
]
(root/'evidence.json').write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n')
esc=html.escape
page='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V13.2 海岳平面与寺墙关系</title><style>body{max-width:1600px;margin:28px auto;padding:0 24px;background:#182125;color:#ecf1e9;font:17px/1.75 system-ui}a{color:#9ed9f2}img{max-width:100%;height:auto}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:22px}figure{margin:0}table{width:100%;border-collapse:collapse}td,th{border:1px solid #53666e;padding:10px;text-align:left}.scroll{overflow:auto}h1{font-size:29px}.note{border-left:4px solid #d6af70;padding:12px 18px;background:#263039}</style><h1>V13.2 · 海岳工作平面、结构与正觉寺园墙关系</h1>'''
page+='<p class="note">这是有证据分层的结构工作方案。海岳主楼尚非最终古建精模；正觉寺的绝对坐标、共墙方式及两个连接口仍待原图核证。不要把模型坐标修正理解为实测迁移。</p><p><a href="../../docs/V132_CHANGES.md">变更记录</a> · <a href="../../refs/V132.md">证据边界</a> · <a href="../../docs/PROJECT_PLAN.md">全园总计划</a> · <a href="validation.json">几何与文件校验</a> · <a href="V13.2-review.zip">下载对照包</a></p><div class="grid">'
for i,label in [('16','海岳西向轴线：工作结构'),('18','正觉寺主体移至近似园墙外')]:page+=f'<figure><a href="frames/{i}.png"><img src="frames/{i}.png"></a><figcaption>{label}</figcaption></figure>'
page+='</div><h2>证据标注平面</h2><img src="haiyue-plan.svg"><img src="temple-wall-plan.svg" style="max-height:950px"><div class="scroll"><table><tr><th>对象</th><th>依据</th><th>本轮实现</th><th>限制</th></tr>'
for e in evidence:page+='<tr>'+''.join('<td>'+esc(v)+'</td>' for v in e.values())+'</tr>'
page+='</table></div><h2>修正前后</h2><p>海岳及全园对照保持世界机位；寺院10/14随位置平移，相机只保持相对关系。多项结构和近景设置共同变化，非单变量试验。</p>'
for i in ('05','06','10','14','01'):page+=f'<img loading="lazy" src="compare-{i}.jpg">'
page+='<h2>全部最终图</h2><div class="grid">'
for j in views:page+=f'<figure><a href="frames/{j["id"]}.png"><img loading="lazy" src="frames/{j["id"]}.png"></a><figcaption>{j["id"]} · {esc(j["name"])}</figcaption></figure>'
page+='</div><h2>北门接合诊断</h2><p>图19保留真实遮挡，图20仅隐藏植被以查看门洞和墙体；诊断图不作为历史景观或最终美术效果。门扇为关闭状态，几何检查针对墙段是否封堵门洞。</p><div class="grid"><img src="frames/19.png"><img src="frames/20.png"></div>'
page+=f'<p>最终12张唯一图已汇集校验，归属{esc(str(validation["machine_frames"]))}。首轮11张保留在out/v132-first（sulab4、M4 Max7），不与最终图混算。复查按20/60秒执行；最终小批次根据已测启动成本选M4，没有重复派发。</p><p>主楼台面承托、主楼／配殿间距、九间弧廊、寺体墙外、门洞接合和源图校验通过。原天空条纹仍待处理。下一主线是三园总图坐标与园墙折线配准。</p></html>'
(root/'index.html').write_text(page)
print('V13.2 validated',len(rows),'frames; gate clearances',gap,'annex gaps',clearances)
