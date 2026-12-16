from pathlib import Path
from PIL import Image
from v1210_grade import grade

root=Path('out/v1212')
assert (root/'collected').exists()
sheet=Image.new('RGB',(1920,1620))
for i,f in enumerate((300,348,395)):
    pair=Image.new('RGB',(7680,2160))
    old=Image.open(f'out/v1211/{f}.png')
    new=grade(Image.open(root/f'3840/9/{f:04}.png'))
    assert old.size==new.size==(3840,2160)
    new.save(root/f'{f}.png')
    for j,pic in enumerate((old,new)):
        pair.paste(pic,(3840*j,0))
        sheet.paste(pic.resize((960,540)),(960*j,540*i))
    pair.save(root/f'compare-{f}.jpg',quality=96,subsampling=0)
    if f==395:
        for key,x,y in [('stone',1100,1040),('hound',2570,560)]:
            detail=Image.new('RGB',(2100,820))
            for j,pic in enumerate((old,new)):
                detail.paste(pic.crop((x,y,x+1050,y+820)),(1050*j,0))
            detail.save(root/f'{key}.jpg',quality=97,subsampling=0)
sheet.save(root/'preview.jpg',quality=95)
