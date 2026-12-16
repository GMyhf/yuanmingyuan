from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
base=Path('out/v81')
sheet=Image.new('RGB',(1940,4*546+72),'#151818')
draw=ImageDraw.Draw(sheet)
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',32)
for x,label in [(14,'原画面'),(978,'V8.1 修订样片')]:
    draw.text((x,13),label,font=font,fill='#e4d5ba')
for i,(f,rect) in enumerate([('17/0126.png',(1800,568,2600,1018)),('13/0156.png',(1200,650,2640,1460)),('92/0168.png',(600,240,3000,1590)),('16/0060.png',(0,540,2880,2160))]):
    old=Path('out/v8/3840')/f if i!=3 else base/'fuhai-before.png'
    for j,p in enumerate([old,base/'3840'/f]):
        im=Image.open(p)
        assert im.size==(3840,2160)
        im.load()
        sheet.paste(im.crop(rect).resize((960,540),Image.Resampling.LANCZOS),(6+j*966,68+i*546))
sheet.save(base/'四镜对比.jpg',quality=95)
