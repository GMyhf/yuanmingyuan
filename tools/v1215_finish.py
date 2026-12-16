"""Matched V12.14 views above the two new portraits."""
from pathlib import Path
from PIL import Image
from v1213_grade import grade

root=Path('out/v1215')
assert (root/'collected').exists()
sheet=Image.new('RGB',(2400,2025))
for f in (300,346,344,345):
    source=root.parent/'v1215-muzzle' if f==345 else root
    assert (source/'collected').exists()
    with Image.open(source/f'3840/9/{f:04}.png') as raw:
        assert raw.size==(3840,2160)
        pic=grade(raw,f)
    pic.save(root/f'{f}.png')
    if f in (344,345):
        sheet.paste(pic.resize((1200,675)),((f-344)*1200,1350))
        continue
    pair=Image.new('RGB',(7680,2160))
    with Image.open(root.parent/f'v1214/{f}.png') as old:
        for j,im in enumerate((old,pic)):
            pair.paste(im,(3840*j,0))
            sheet.paste(im.resize((1200,675)),(1200*j,675*int(f==346)))
    pair.save(root/f'compare-{f}.jpg',quality=96,subsampling=0)
sheet.save(root/'preview.jpg',quality=95)
