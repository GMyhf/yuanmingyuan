"""Build the offline wipe viewer and 1:1 details from lossless Cycles PNGs."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import base64,io,json,zipfile
root=Path('out/v8')
rows=[(11,9,264,'大水法','池沿浮雕 · 铜像与石材', (1920,1470)),
      (28,17,126,'十二生肖','铜绿与水珠 · 口部喷流',(3330,777)),
      (38,13,156,'穿廊','彩绘金线 · 双排宫灯',(1160,590)),
      (56,92,168,'半窗山色','近柳远山 · 水岸倒影',(1300,1020)),
      (82,5,162,'方壶胜境','细叶树冠 · 远景空气透视',(1320,620))]
font=lambda s:ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',s,index=1)
data=[]
sheet=Image.new('RGB',(1960,3180),'#142522')
d=ImageDraw.Draw(sheet)
for i,(text,x) in enumerate([('V7   /   原始帧',34),('V8   /   写实样片',996)]):
    d.text((x,24),text,fill='#f1d09b',font=font(38))
with zipfile.ZipFile(root/'V8-4K.zip','w') as archive:
    for j,(sec,shot,f,title,desc,(x,y)) in enumerate(rows):
        pair=[root/f'v7/{f:04}.png',root/f'3840/{shot}/{f:04}.png']
        label=f'{sec//60:02}:{sec%60:02}   {title}'
        d.text((34,96+j*616),label+'     /     '+desc,fill='#f1e7d6',font=font(30))
        detail=Image.new('RGB',(2400,864),'#142522')
        dd=ImageDraw.Draw(detail)
        pictures=[]
        for i,p in enumerate(pair):
            im=Image.open(p)
            im.load()
            assert im.size==(3840,2160) and im.mode=='RGB'
            if i: archive.write(p,f'V8-{sec:02}s-{title}.png')
            sheet.paste(im.resize((936,527),Image.Resampling.LANCZOS),(34+i*962,154+j*616))
            left=min(2640,max(0,x-600))
            detail.paste(im.crop((left,y-400,left+1200,y+400)),(i*1200,64))
            dd.text((26+i*1200,10),f'V{7+i}     /     '+label+'     ·     1:1',fill='#f1d09b',font=font(30))
            buf=io.BytesIO()
            im.save(buf,format='JPEG',subsampling=0,quality=94)
            pictures.append('data:image/jpeg;base64,'+base64.b64encode(buf.getvalue()).decode())
        detail.save(root/f'detail-{sec}.jpg',quality=96,subsampling=0)
        data.append([label,desc,*pictures])
sheet.save(root/'overview.jpg',quality=94,subsampling=0)
html="""<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>圆明园 · V8 同帧对比</title>
<style>*{box-sizing:border-box}body{margin:0 auto;width:94%;background:#10211f;color:#eae4d7;font-family:system-ui}header,nav,footer{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}header{margin:22px 0 16px}h1{font:normal 26px serif;margin:0}small,footer{color:#c8b798}button{color:inherit;background:none;border:1px solid #55716a;padding:9px 16px;cursor:pointer;border-radius:4px}button.on{background:#e6c48b;color:#142522}main{position:relative;margin:16px auto;width:min(100%,calc(137vh - 180px));aspect-ratio:16/9;touch-action:none;cursor:ew-resize}img{width:100%;position:absolute;inset:0;pointer-events:none}#after{clip-path:inset(0 0 0 var(--s))}i{position:absolute;left:var(--s);height:100%;border-left:2px solid white}b{position:absolute;top:10px;background:#10211fd9;padding:5px 10px;left:10px}b:last-child{left:auto;right:10px}input{width:100%;accent-color:#e6c48b}footer{margin:10px 0 20px}</style>
<header><h1>圆明园 · 水法遗影</h1><small>V7 / V8　同机位对比　3840 × 2160</small></header><nav></nav>
<main style="--s:50%"><img id="before" alt="V7"><img id="after" alt="V8"><i></i><b>V7</b><b>V8</b></main><input type="range" aria-label="分屏位置" value="50"><footer><span></span><small>拖动画面比较　·　左右方向键切换镜头</small></footer>
<script>const rows=DATA,nav=document.querySelector('nav'),stage=document.querySelector('main'),slider=document.querySelector('input');let index=0;
function show(j){index=(j+rows.length)%rows.length;const [name,desc,a,b]=rows[index];document.getElementById('before').src=a;document.getElementById('after').src=b;document.querySelector('span').textContent=desc;[...nav.children].forEach((el,i)=>el.classList.toggle('on',i===index))}
rows.forEach(([name],i)=>{let btn=document.createElement('button');btn.textContent=name;btn.onclick=()=>show(i);nav.append(btn)});slider.oninput=()=>stage.style.setProperty('--s',slider.value+'%');function drag(e){let r=stage.getBoundingClientRect();slider.value=(e.clientX-r.left)*100/r.width;slider.oninput()}stage.onpointerdown=e=>{stage.setPointerCapture(e.pointerId);drag(e)};stage.onpointermove=e=>{if(stage.hasPointerCapture(e.pointerId))drag(e)};document.onkeydown=e=>{if(e.target!==slider&&['ArrowLeft','ArrowRight'].includes(e.key))show(index+(e.key==='ArrowRight'?1:-1))};show(0)</script></html>"""
(root/'compare.html').write_text(html.replace('DATA',json.dumps(data,ensure_ascii=False)))
