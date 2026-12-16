from pathlib import Path
import json,re,html,hashlib,csv,shutil
from PIL import Image
from urllib.parse import quote
root=Path('out/heritage')
scenes='正大光明 勤政亲贤 九州清晏 镂月开云 天然图画 碧桐书院 慈云普护 上下天光 杏花春馆 坦坦荡荡 茹古涵今 长春仙馆 万方安和 武陵春色 山高水长 月地云居 鸿慈永祜 汇芳书院 日天琳宇 澹泊宁静 映水兰香 水木明瑟 濂溪乐处 多稼如云 鱼跃鸢飞 北远山村 西峰秀色 四宜书屋 方壶胜境 澡身浴德 平湖秋月 蓬岛瑶台 接秀山房 别有洞天 夹镜鸣琴 涵虚朗鉴 廓然大公 坐石临流 曲院风荷 洞天深处'.split()
west='谐奇趣南面 谐奇趣北面 蓄水楼东面 黄花阵北门 黄花阵全景 养雀笼西面 养雀笼东面 方外观正面 五竹亭北面 海晏堂西面 海晏堂北面 海晏堂东面 海晏堂南面 远瀛观正面 大水法正面 观水法 线法山门 线法山正面 线法山东门 线法画与湖面'.split()
notes={1002:'38 秒 · 核对游廊转折、开间和柱间通透度；画上人物只作尺度线索。',1003:'56 秒 · 看院落与水岸距离。不能据此确定书房窗外的实际视线。',1006:'56 秒 · 书院周围的树冠高度、院墙与留白。',1008:'56 秒 · 借景、临水栏杆与水面倒影。',1029:'82 秒 · 先核台基岸线、院落进深，再调屋顶比例与树群。',1032:'60 秒 · 比较岛岸、台阶和临水建筑的尺度。',2010:'28 秒 · 对齐中轴、双梯、水池和两排兽首的位置。',2015:'11 秒 · 校对石龛、拱券、鹿犬群与水柱起点；不要以线刻代替表面粗糙度。',2016:'11 秒 · 对照观水位置与喷泉轴线，勿当作大水法立面。'}
rows=json.loads((root/'mit.json').read_text())
if (root/'commons.json').exists():rows+=json.loads((root/'commons.json').read_text())
if (root/'extra.json').exists():rows+=json.loads((root/'extra.json').read_text())
if (root/'chrome.json').exists():rows+=json.loads((root/'chrome.json').read_text())
source=Path('refs/SOURCES.md').read_text()
for p in [*sorted(Path('refs/orig').glob('*.jpg')),Path('refs/plans/xiyanglou-plan.jpg')]:
 n=int(re.search(r'ref(\d+)',p.name)[1]) if p.name.startswith('ref') else 0
 page=next(l for l in source.splitlines() if l.startswith(f'| {n} |') or (not n and 'File:Gartenplan' in l))
 url=re.search(r'https://commons.wikimedia.org/[^ ）]+',page)[0]
 shutil.copyfile(p,root/p.name)
 with Image.open(p) as im:
  w,h=im.size;im.thumbnail((480,360));im.convert('RGB').save(root/(p.name+'.thumb.jpg'),quality=88)
 rows.append(dict(file=p.name,title=page.split('|')[2].strip() if n else '西洋楼比例平面图 · 现代绘制',group='原有底图',width=w,height=h,url=url,page=url,sha256=hashlib.sha256(p.read_bytes()).hexdigest()))
seen=set();cards=[];data=[]
for r in rows:
 f=r['file'];g=r['group']
 if r['sha256'] in seen:continue
 path=root/f
 assert hashlib.sha256(path.read_bytes()).hexdigest()==r['sha256'],f
 if not (root/(f+'.thumb.jpg')).exists():
  with Image.open(path) as im:
   im.draft('RGB',(960,720));im.thumbnail((480,360));im.convert('RGB').save(root/(f+'.thumb.jpg'),quality=88)
 seen.add(r['sha256'])
 num=int(f[3:7]) if f.startswith('ymy') else 0
 title=r.get('title',Path(f).stem).replace('_',' ')
 if 1001<=num<=1040:cat='四十景';title=scenes[num-1001];note='园景构图 · 水陆关系、院落层次、建筑与植被比例。非测绘图。'
 elif 2001<=num<=2020:cat='西洋楼铜版画';title=west[num-2001];note='建筑形制 · 对照立面、雕饰和水系。黑白版画不作色卡。'
 elif f.startswith('ohlmer'):cat='早期摄影';title='奥尔末 · 1873 · '+f.split('_')[2];note='石作接缝、残存构件和尺度；已是毁后状态。'
 elif g.startswith('MIT'):cat='人物与陈设';note='背景参照 · 先核人物身份、年代与地点，不直接移作园内实景。'
 elif g.startswith('Maps') or '平面图' in title:cat='地图';note='核对比例尺、绘制年代和朝向。后绘地图不能替代样式雷原档。'
 elif g=='原有底图' or g.endswith('in_art') or 'Forty' in g:cat='图绘其他版本';note='同一作品的不同图源，适合放大核查，不作独立证据。'
 else:cat='遗址与实物';note='核查石材、接缝、器物纹理。风化及现代修补不等于清代原貌。'
 if cat=='遗址与实物':
  cat={'Dashuifa_and_Yuanyingguan':'大水法与远瀛观','Old_Summer_Palace_bronze_heads':'兽首实物与展陈','Xieqiqu':'谐奇趣','Fangwaiguan':'方外观','Haiyantang':'海晏堂','Huanghuazhen':'黄花阵','Lakes_in_Old_Summer_Palace':'水岸与植物','Yangquelong':'养雀笼','Xianfashan':'线法山','History_of_the_Xiyang_Lou':'西洋楼历史'}.get(g,cat)
  if cat=='水岸与植物':note='60 秒 · 观察水岸高差、倒影和树群疏密；现状植物不作清代树种证据。'
  if cat=='兽首实物与展陈':note='28 秒 · 核查兽首造型和表面。原件与复制品需逐件核对。'
 note=notes.get(num,note)
 r.update(category=cat,label=title,usage=note,rights='研究参考；使用前按原页核对权利与署名')
 data.append(r)
 title=html.escape(title)
 cards.append(f'<article data-c="{cat}"><a target="_blank" href="{quote(f)}"><img loading="lazy" src="{quote(f)}.thumb.jpg" alt="{title}"></a><small>{cat}　{r["width"]} × {r["height"]}</small><h3>{title}</h3><p>{note}</p><a href="{html.escape(r["page"])}" target="_blank">{g} ↗</a></article>')
with (root/'catalog.csv').open('w',encoding='utf-8-sig') as fp:
 w=csv.DictWriter(fp,fieldnames=list(dict.fromkeys(k for row in data for k in row)));w.writeheader();w.writerows(data)
(root/'catalog.json').write_text(json.dumps(data,ensure_ascii=False,indent=2))
print(len(data))
from collections import Counter
counts=Counter(r['category'] for r in data)
options=''.join(f'<option value="{c}">{c} · {v}</option>' for c,v in counts.items())
(root/'index.html').write_text("""<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>圆明园 · 图像考证室</title><style>
body{background:#f4f0e6;color:#243e37;margin:4%;font:16px/1.6 system-ui}h1,h3{font-family:Songti SC,serif}h3{margin:5px 0;overflow-wrap:anywhere}small{color:#986337}nav{position:sticky;top:0;padding:12px 0;background:#f4f0e6}input,select{padding:10px;border:1px solid #bcae91;max-width:45%;background:white;font-size:16px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:28px 18px}article{min-width:0;background:#fffdf7;padding:13px}img{width:100%;height:230px;object-fit:contain;background:#e5dfd1}a{color:#316754}p{font-size:14px}article a{overflow-wrap:anywhere}</style>
<h1>圆明园 · 图像考证室</h1>点击图片查看本地原图，点击来源查阅著录。研究参考，不随影片分发。　<a href="catalog.csv">下载索引</a>　<a href="guide.html">镜头考证表</a>
<nav><select id="c"><option value="">全部分类</option>"""+options+"""</select> <input id="q" type="search" placeholder="搜索景名、镜头秒数或来源"> <b id="total"></b></nav><main>"""+''.join(cards)+"""</main><script>
const c=document.querySelector('select'),q=document.querySelector('input');
function show(){let n=0;for(const a of document.querySelectorAll('article')){a.hidden=!!((c.value&&c.value!==a.dataset.c)||!a.textContent.toLowerCase().includes(q.value.trim().toLowerCase()));if(!a.hidden)n++}document.querySelector('#total').textContent=n+' 张'}q.oninput=c.onchange=show;show()</script></html>""")
print(counts)
from PIL import ImageDraw,ImageFont
guide=['''<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>六景对勘</title><style>body{margin:4%;color:#263e39;background:#f8f4eb;font:17px/1.65 system-ui}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:18px}img{width:100%;height:245px;object-fit:contain;background:#172a28}a{color:#86542d}h2{border-top:1px solid #ccb08f;padding-top:1em}p{max-width:70em}</style><a href="index.html">← 完整图录</a><h1>六景对勘 · 从画稿到镜头</h1>点击图像放大。左起第一张为当前渲染，其余为图像证据或类比参考。''']
sheet=Image.new('RGB',(1800,2400),'#f8f4eb')
draw=ImageDraw.Draw(sheet)
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',29)
lines=[l.split('|')[1:6] for l in Path('refs/V92-GUIDE.md').read_text().splitlines() if re.match(r'^\| \d',l)]
for i,((s,f,ids),line) in enumerate(zip([(9,264,[2015,2014,2016]),(17,126,[2010,2011,8026]),(13,156,[1002,7007,7008]),(92,168,[1003,1006,3009]),(16,54,[1032,1031,1008]),(5,162,[1029,1032,1034])],lines)):
 version='v91' if i<2 else 'v92'
 frame=f'../{version}/3840/{s}/{f:04}.png'
 guide.append(f'<h2>{line[0]}</h2><p>{line[2]}　{line[3]}</p><section>')
 draw.text((20,i*400+10),line[0],font=font,fill='#173e36')
 pics=[(frame,'V9.1' if i<2 else 'V9.2')]
 for k in ids:
  r=next(x for x in data if x['file'].startswith(f'ymy{k}_'))
  pics.append((r['file'],r['label']))
 for j,(path,title) in enumerate(pics):
  guide.append(f'<a href="{path}"><img src="{path}"><br>{title}</a>')
  with Image.open(root/path) as im:
   im.thumbnail((433,292));sheet.paste(im,(j*450+(450-im.width)//2,i*400+51+(292-im.height)//2))
  draw.text((j*450+15,i*400+348),title[:22],fill='#735439',font=font)
 guide.append(f'</section><p>待核：{line[4]}</p>')
(root/'guide.html').write_text(''.join(guide)+'</html>')
sheet.save(root/'six-scenes.jpg',quality=94)
