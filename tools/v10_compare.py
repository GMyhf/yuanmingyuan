"""Make the local V10 study sheet and an archive of renders only."""
from pathlib import Path
from zipfile import ZipFile
from PIL import Image, ImageDraw, ImageFont, ImageChops

root=Path('out/v10')
sheet=Image.new('RGB',(2700,4*594),'#171919')
draw=ImageDraw.Draw(sheet)
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',31)
html=['''<!doctype html><meta charset=utf-8><title>圆明园 · V10 史料对读</title>
<style>body{background:#171919;color:#eee4cc;margin:4%;font:18px/1.6 serif}
section{display:grid;grid-template-columns:repeat(3,1fr);gap:1%}img{width:100%;aspect-ratio:16/9;object-fit:contain;background:#101111}
a{color:#dfbf88}h2{margin-top:2em}@media(max-width:760px){section{display:block}}</style>
<h1>圆明园 · V10 史料对读</h1>点图查看原件。四幅为分时期的推演，画面比例与颜色不作实测依据。
<a href="../../refs/SOURCES.md">原图出处及许可</a>''']
rows=[
(9,264,9,'v91','大水法 · 11 秒','西洋楼铜版画','比较中央冠饰和两侧柱顶。纹饰细部为推演。'),
(8,144,8,'v83-film','海晏堂西面 · 20 秒','西洋楼铜版画','观察双梯之间的水路及前池中心喷泉。水压和喷流为示意。'),
(92,168,2,'v92','书房 · 56 秒','四十景 · 九州清晏','借鉴林岸与水面的层次，未确定书房位置、窗向或可见山峰。'),
(5,162,5,'v92','方壶胜境 · 82 秒','四十景 · 方壶胜境','拉开机位观察水中三亭和后方殿群。瓦色沿用模型分组，非逐殿定色。')]
with ZipFile(root/'V10-4K.zip','w') as bundle:
    for i,(s,f,n,old,title,plate,note) in enumerate(rows):
        rel=Path('3840')/str(s)/f'{f:04}.png'
        ref=next(Path('refs/orig').glob(f'ref{n}-*.jpg'))
        html.append(f'<h2>{title}</h2>{note}<section>')
        for j,(src,label) in enumerate([(ref,plate),(Path('out')/old/rel,{'v91':'V9.1','v92':'V9.2','v83-film':'V8.3'}[old]),(root/rel,'V10')]):
            im=Image.open(src).convert('RGB')
            if j:assert im.size==(3840,2160)
            if j==1:prev=im.copy()
            if j==2:
                assert ImageChops.difference(prev,im).getbbox()
                bundle.write(src,f'{s}-{f:04}.png')
            im.thumbnail((888,500),Image.Resampling.LANCZOS)
            x,y=j*900,i*594
            draw.text((x+12,y+12),title+'   '+label if not j else label,font=font,fill='#eee4cc')
            sheet.paste(im,(x+(900-im.width)//2,y+62+(500-im.height)//2))
            html.append(f'<a href="../../{src}"><img src="../../{src}" alt="{label}">{label}</a>')
        html.append('</section>')
sheet.save(root/'comparison.jpg',quality=94)
(root/'index.html').write_text(''.join(html))
