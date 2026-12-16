from pathlib import Path
import csv,json,hashlib,subprocess
from html import escape as e
from PIL import Image
from v12_fetch import root,groups
read=lambda p:json.loads(p.read_bytes())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
meshes=read(root/'meshes.json')
rows=[]
cards=[]
def card(group,title,img,url,note):
    cards.append(f'<article><a href="{e(url)}"><img loading="lazy" src="{e(img)}">{e(title)}</a><div>{e(group)} · {e(note)}</div></article>')
for group,keys in groups.items():
 for k in keys.split():
    p=root/'library'/k
    if not (p/'verified.json').exists(): print('未收录',k);continue
    row=read(p/'verified.json')
    meta=read(p/'info.json')
    for f in row['files']:
        path=root/f['path']
        assert sha(path)==f['sha256'],path
        if k not in meshes:
            with Image.open(path) as im:
                f['size']=im.size
                assert max(im.size)>=4096
                im.verify()
    m=meshes.get(k)
    if m:assert m['faces'] and not m['missing']
    note=f"{m['faces']:,} 面（整包）" if m else '4K · 四通道 JPG'
    if m and m['faces']>500000:note+=' · 先选 LOD'
    method='项目有摄影测量记录' if 'namaqualand' in meta.get('collections',[]) else ('署名含扫描' if 'scanning' in meta['authors'].values() else '采集方式未逐件确认')
    row.update(authors=meta['authors'],source='https://polyhaven.com/a/'+k,license='CC0',mesh=m,method=method)
    rows.append(row)
    target=row['files'][0]['path']
    preview=p/'preview.webp'
    if not preview.exists():preview=next(p.rglob('*.jpg'))
    card(group,k,str(preview.relative_to(root)),target,note+' · '+method+' · 类比素材')
with open('refs/V12-assets.csv','w',encoding='utf-8-sig') as fp:
 w=csv.writer(fp);w.writerow('group key license source method file bytes sha256 download'.split())
 for r in rows:
    for f in r['files']:w.writerow([r[x] for x in 'group key license source method'.split()]+[f[x] for x in 'path bytes sha256 url'.split()])
refs=[]
for name,page,label in [('tiles',5,'明清正吻辨别'),('tiles',7,'纹样与瓦件'),('tiles',9,'当沟与宝顶底座'),('ridge',4,'油瓶子嘴'),('ridge',5,'鱼壳瓦与撞肩板瓦'),('ridge',6,'抓泥板瓦'),('ridge',7,'墙帽与瓦垄'),('ridge',8,'墙帽、勾头与滴子'),('ridge',9,'抓泥勾头瓦'),('film',31,'2006 年《圆明园》· 图 3.7')]:
 pdf='research/v12'+name+'.pdf'
 thumb='research/'+name+str(page)
 subprocess.run(['pdftoppm','-singlefile','-f',str(page),'-scale-to','600','-jpeg',root/pdf,root/thumb],check=True,stderr=subprocess.DEVNULL)
 card('影像参考' if name=='film' else '故宫构件',label,thumb+'.jpg',pdf+'#page='+str(page),'PDF 第 %s 页 · 研究限定'%page)
 refs.append(dict(label=label,file=pdf,page=page,sha256=sha(root/pdf)))
seen=set()
for r in csv.DictReader(open('refs/V92-catalog.csv',encoding='utf-8-sig')):
 p=root.parent/'heritage'/r['file']
 if not p.exists() or sha(p)!=r['sha256']:print('异常',p);continue
 if r['sha256'] in seen:continue
 seen.add(r['sha256']);refs.append(r)
 url='../heritage/'+r['file']
 card(r['category'],r['label'],url+'.thumb.jpg' if Path(str(p)+'.thumb.jpg').exists() else url,url,'既有资料 · '+r['usage'])
(root/'catalog.json').write_text(json.dumps(dict(assets=rows,research=refs),ensure_ascii=False,indent=2))
(root/'index.html').write_text(f'''<!doctype html><meta charset=utf-8><title>圆明园 · V12</title>
<style>body{{margin:4%;background:#f5f1e8;color:#213e35;font:16px/1.6 system-ui}}main{{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:20px}}img{{width:100%;height:175px;object-fit:contain;background:#e8e4da;display:block}}a{{color:#14604d}}div{{font-size:13px}}input{{position:sticky;top:0;padding:12px;width:85%;margin:18px 0}}</style>
<h1>圆明园 / 数字资产库 12.0</h1>{len(rows)} 组 CC0 素材 · {len(seen)} 张既有研究图 · 9 页构件资料 · 1 页影片参考<br>
点击打开模型、底色图或文献。预览图与文献仅供查阅。<a href="catalog.json">完整索引</a> · <a href="../../refs/V12.md">取材说明</a><br>
<input placeholder="筛选：故宫构件、铜版画、摄影测量、林下、marble…" oninput="for(const a of document.querySelectorAll('article'))a.hidden=!a.textContent.toLowerCase().includes(this.value.trim().toLowerCase())">
<main>{''.join(cards)}</main>''')
print(len(rows),len(seen),sum(len(r['files']) for r in rows),sum(f['bytes'] for r in rows for f in r['files']))
subprocess.run(['pdftoppm','-singlefile','-f','31','-scale-to','2100','-x','162','-y','202','-W','846','-H','372','-png',root/'research/v12film.pdf',root/'research/film-detail'],check=True)
(root/'study.html').write_text('''<!doctype html><meta charset=utf-8><title>从倒影到喷雾</title>
<style>body{max-width:1150px;margin:4% auto;background:#222521;color:#efe6d5;font:18px/1.7 system-ui}img{width:100%;display:block}main{display:grid;grid-template-columns:1fr 1fr;gap:18px}a{color:#dac99d}button{padding:10px}</style>
<h1>从倒影到喷雾 · 不同景别的明暗对读</h1>
<a href="research/v12film.pdf#page=31">2006 金铁木《圆明园》｜清华大学出版社样章 图 3.7，局部，仅研究</a>
<img src="research/film-detail.png">看屋脊层次、水中倒影、远景亮度。不是大水法同机位。<p>
<button onclick="document.querySelector('main').style.filter=this.dataset.on?'':'grayscale(1)';this.dataset.on=this.dataset.on?'':'yes'">切换灰度 / 彩色</button>
<main><section><img src="../v112-motion/1280/9/0300.png">V11.2 推进起点 · 铺地和树影</section><section><img src="../v112-motion/1280/9/0347.png">推进终点 · 喷雾与建筑轮廓</section><section><img src="../../refs/orig/ref9-dashuifa.jpg">历史版画 · 轴线与树位</section><section><img src="../v112/3840/9/0108.png">V11.2 正面 · 池沿和立面</section></main>''')
