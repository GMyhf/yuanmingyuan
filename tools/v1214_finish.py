from pathlib import Path
from PIL import Image
from v1213_grade import grade
root=Path('out/v1214')
assert (root/'collected').exists()
sheet=Image.new('RGB',(1920,1620))
for f in (300,346,347,395):
    pic=grade(Image.open(root/f'3840/9/{f:04}.png'),f)
    assert pic.size==(3840,2160)
    pic.save(root/f'{f}.png')
    if f==346:continue
    old=grade(Image.open(root.parent/f'v1213/3840/9/{f:04}.png'),f)
    pair=Image.new('RGB',(7680,2160))
    for j,im in enumerate((old,pic)):
        pair.paste(im,(3840*j,0))
        sheet.paste(im.resize((960,540)),(960*j,(300,347,395).index(f)*540))
    pair.save(root/f'compare-{f}.jpg',quality=96,subsampling=0)
sheet.save(root/'preview.jpg',quality=95)
