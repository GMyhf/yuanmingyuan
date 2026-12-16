"""Compare the two V6 studies without changing frame timing."""
from pathlib import Path
from PIL import Image,ImageDraw
import v6_compare as vc

root=Path('out/v6-r2-final')
vc.root=root
a=vc.encoder('comparison.mp4','2560x816')
b=vc.encoder('dashuifa.mp4','1280x720')
for i in range(222,258):
    sheet=Image.new('RGB',(2560,816),'#101e22')
    d=ImageDraw.Draw(sheet)
    for j,(folder,version) in enumerate([(Path('out/v6-test'),'第一轮'),(root,'第二轮')]):
        pic=Image.open(folder/f'1280/9/{i:04}.png').convert('RGB')
        assert pic.size==(1280,720)
        x=j*1280
        sheet.paste(pic,(x,96))
        vc.label(d,(x+40,48),'大水法   /   V6   '+version,34,'#edc989' if j else '#d5dfda')
        vc.label(d,(x+1100,48),f'F {i:03}',26,'#b6c8c8')
    if i==240:
        sheet.save(root/'comparison.jpg',quality=96,subsampling=0)
    pixels=sheet.tobytes()
    for _ in range(25 if i in (222,257) else 1):
        a.stdin.write(pixels)
    b.stdin.write(pic.tobytes())
for p in (a,b):
    p.stdin.close()
    if p.wait(): raise RuntimeError('Encode failed')
