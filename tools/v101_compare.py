from pathlib import Path
from zipfile import ZipFile
from PIL import Image, ImageDraw, ImageFont

root=Path('out/v101-final')
files=[root/'3840/9'/f'{f:04}.png' for f in (108,180,264)]
plate=Path('refs/orig/ref9-dashuifa.jpg')
prior=Path('out/v10/3840/9/0264.png')
sheet=Image.new('RGB',(2880,2650),'#181b1b')
draw=ImageDraw.Draw(sheet)
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',38)
rows=[(plate,'西洋楼铜版画 · 大水法正面'),(files[0],'V10.1 · 正面全景'),
      (prior,'V10 · 11 秒'),(files[2],'V10.1 · 11 秒同机位'),
      (files[1],'V10.1 · 斜俯视'),(Path('out/v101/3840/9/0108.png'),'首轮全景 · 修订前')]
for i,(p,title) in enumerate(rows):
    im=Image.open(p).convert('RGB')
    if p!=plate:assert im.size==(3840,2160)
    im.thumbnail((1420,800),Image.Resampling.LANCZOS)
    x,y=i%2*1440,i//2*882
    draw.text((x+14,y+9),title,font=font,fill='#eeddb9')
    sheet.paste(im,(x+(1440-im.width)//2,y+65))
sheet.save(root/'comparison.jpg',quality=94)
with ZipFile(root/'V10.1-4K.zip','w') as archive:
    for p,name in zip(files,['front','layout','close']):
        archive.write(p,name+'.png')
with ZipFile(root/'V10.1-4K.zip') as archive:
    assert archive.testzip() is None
