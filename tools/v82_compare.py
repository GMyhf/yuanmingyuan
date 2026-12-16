from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from zipfile import ZipFile
root=Path('out/v82')
shots=[('38 秒 · 游廊','13/0156.png',(1490,820,2354,1306)),('56 秒 · 窗景','92/0168.png',(680,400,2824,1606)),('60 秒 · 福海','16/0060.png',(0,1030,1488,1867))]
sheet=Image.new('RGB',(1940,1850),'#101815')
draw=ImageDraw.Draw(sheet)
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',31)
html="""<!doctype html><meta charset=utf-8><title>圆明园 · V8.2</title>
<style>body{background:#101815;color:#ebdfc9;max-width:1500px;margin:auto;padding:2vw;font:18px serif}div{position:relative;aspect-ratio:16/9}img{width:100%;position:absolute}img+img{clip-path:inset(0 0 0 50%)}input{width:100%;accent-color:#caa160}a{color:#d1b781}</style>
<h1>圆明园 · 三镜对照</h1>拖动滑块，左为 V8.1，右为 V8.2。点击版本查看原生 4K。</p>"""
with ZipFile(root/'V82-4K.zip','w') as archive:
    for i,(label,f,rect) in enumerate(shots):
        for j,v in enumerate(['v81','v82']):
            p=Path('out')/v/'3840'/f
            im=Image.open(p)
            assert im.size==(3840,2160)
            draw.text((10+j*966,i*614+11),label+'   /   V8.'+str(j+1),font=font,fill='#ebdfc9')
            sheet.paste(im.crop(rect).resize((960,540),Image.Resampling.LANCZOS),(6+j*966,62+i*614))
            archive.write(p,v+'/'+f)
        html+=f'<h2>{label}　<a href="v81/{f}">V8.1</a>　<a href="v82/{f}">V8.2</a></h2><div><img src="v81/{f}"><img src="v82/{f}"></div>'
        html+='<input aria-label="对比" type=range oninput="this.previousElementSibling.lastChild.style.clipPath=\'inset(0 0 0 \'+this.value+\'%)\'">'
    archive.writestr('index.html',html)
    (root/'compare.html').write_text(html.replace('v81/','../v81/3840/').replace('v82/','3840/'))
sheet.save(root/'三镜对比.jpg',quality=96)
