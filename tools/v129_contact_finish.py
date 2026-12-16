from pathlib import Path
from PIL import Image,ImageDraw
root=Path('out/v129-water')
assert (root/'collected').exists()
for label,scale in [('compare',True),('contact',False)]:
    sheet=Image.new('RGB',(1920,1152),'#192127')
    for j,(frame,x,y) in enumerate([(348,1330,1570),(395,1390,1620)]):
        for k,version in enumerate(('v128','v129-water')):
            with Image.open(f'out/{version}/3840/9/{frame:04}.png') as pic:
                assert pic.size==(3840,2160)
                rgb=pic.convert('RGB')
            tile=rgb.resize((960,540),Image.Resampling.LANCZOS) if scale else rgb.crop((x,y,x+960,y+540))
            sheet.paste(tile,(k*960,j*576+36))
            name=('V12.8','Contact revision')[k]
            ImageDraw.Draw(sheet).text((k*960+12,j*576+6),f'{name}   /   {frame}   /   128 spp',fill='white',font_size=18)
    sheet.save(root/(label+'.jpg'),quality=97,subsampling=0)
