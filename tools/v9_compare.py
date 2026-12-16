from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageChops
import sys
models='--v92' in sys.argv
refined=models or '--v91' in sys.argv
root=Path('out/v92' if models else 'out/v91' if refined else 'out/v9')
baseline='v9' if refined else 'v83-film'
before,after=('V9','V9.1') if refined else ('V8.3','V9')
if models:baseline,before,after='v91','V9.1','V9.2'
centers={9:(1370,950),17:(3020,1050),13:(1910,1110),92:(2090,850),16:(559,1485),5:(610,650)}
sheet=Image.new('RGB',(1944,2420 if models else 3630),'#121c20')
draw=ImageDraw.Draw(sheet)
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',32)
html="""<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>圆明园 · V9 对照</title><style>body{margin:3%;background:#121c20;color:#f6eacf;font:16px system-ui}a{color:#98d5c7}section{position:relative}img{width:100%;display:block}img+img{position:absolute;inset:0;clip-path:inset(0 0 0 50%)}input{width:100%;accent-color:#efcc86}p{margin-top:2em}</style>
<h1>圆明园 · 六景</h1>左 V8.3　/　右 V9　·　拖动滑块比较，点击版本打开原生 4K。</html>""".replace('</html>','')
if refined:
    html=html.replace('V9',after).replace('V8.3',before)
    if models:html=html.replace('六景','四景')
    details=sheet.copy()
    label=ImageDraw.Draw(details)
for i,(sec,name,s,f) in enumerate([(11,'大水法',9,264),(28,'十二生肖',17,126),(38,'游廊宫人',13,156),(56,'御书房',92,168),(60,'福海船夫',16,54),(82,'方壶胜境',5,162)]):
    if models and i<2:continue
    if models:i-=2
    path=f'3840/{s}/{f:04}.png'
    old=f'../{baseline}/'+path
    y=i*605
    draw.text((12,y+10),f'{sec:02} s    {name}     /     {before}',font=font,fill='#ece3cf')
    draw.text((980,y+10),after,font=font,fill='#a3d5bd')
    pair=[]
    for j,p in enumerate([old,path]):
        with Image.open(root/p) as im:
            assert im.size==(3840,2160)
            im.load()
            pair.append(im.convert('RGB'))
            sheet.paste(im.resize((960,540),Image.Resampling.LANCZOS),(8+j*968,y+55))
    assert ImageChops.difference(*pair).getbbox()
    if refined:
        cx,cy=centers[s]
        for j,im in enumerate(pair):
            x=8+j*968
            label.text((x,y+10),f'{sec} s   {name}    /    {(before,after)[j]}',font=font,fill='#ece3cf')
            details.paste(im.crop((cx-480,cy-270,cx+480,cy+270)),(x,y+55))
    html+=f"""<p>{sec} 秒　{name}　<a href="{old}">{before}</a>　<a href="{path}">{after}</a></p>
<section><img src="{old}" alt="{before}"><img src="{path}" alt="{after}"></section>
<input aria-label="{name} 对比" type="range" value="50" oninput="this.previousElementSibling.lastElementChild.style.clipPath='inset(0 0 0 '+this.value+'%)'">"""
if refined:details.save(root/'details.jpg',quality=97,subsampling=0)
sheet.save(root/'comparison.jpg',quality=94)
(root/'index.html').write_text(html+'</html>')
from zipfile import ZipFile
with ZipFile(root/f'{after}-4K.zip','w') as archive:
    if refined:archive.write(root/'details.jpg','details.jpg')
    archive.write(root/'comparison.jpg','comparison.jpg')
    archive.writestr('index.html',(root/'index.html').read_text().replace(f'../{baseline}/',before+'/'))
    for p in sorted((root/'3840').glob('*/[0-9][0-9][0-9][0-9].png')):
        rel=p.relative_to(root)
        archive.write(p,str(rel))
        archive.write(root.parent/baseline/rel,before+'/'+str(rel))
