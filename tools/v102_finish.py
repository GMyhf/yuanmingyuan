from pathlib import Path
from zipfile import ZipFile
from PIL import Image,ImageDraw,ImageFont
import subprocess as sp
import sys
v103='--v103' in sys.argv
version='V10.3' if v103 else 'V10.2'
root=Path('out/v103' if v103 else 'out/v102')
motion=root.with_name(root.name+'-motion')
assert all((d/'collected').exists() for d in (root,motion))
movie=root/f'Dashuifa-{version}.mp4'
sp.run(['ffmpeg','-v','error','-y','-framerate','24','-start_number','300','-i',str(motion/'1280/9/%04d.png'),'-frames:v','48','-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],check=True)
sheet=Image.new('RGB',(2560,3*790),'#181c1c')
draw=ImageDraw.Draw(sheet)
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',36)
with ZipFile(root/f'{version}.zip','w') as z:
    for i,(f,label) in enumerate([(108,'正面全景'),(180,'池形与林带'),(264,'池沿石雕与喷泉')]):
        for j,d in enumerate(['v102' if v103 else 'v101-final',root.name]):
            p=Path('out')/d/'3840/9'/f'{f:04}.png'
            im=Image.open(p).convert('RGB')
            assert im.size==(3840,2160)
            draw.text((1280*j+22,790*i+10),(['V10.2' if v103 else 'V10.1',version][j])+'   '+label,font=font,fill='#f1dcc2')
            sheet.paste(im.resize((1278,719),Image.Resampling.LANCZOS),(1280*j,790*i+64))
            if j:z.write(p,p.name)
    if v103:
        detail=Image.new('RGB',(2480,1470),'#181c1c')
        pen=ImageDraw.Draw(detail)
        for j,d in enumerate(('v102','v103')):
            im=Image.open(Path('out')/d/'3840/9/0264.png')
            pen.text((1240*j+15,7),('V10.2','V10.3')[j],font=font,fill='#f1dcc2')
            detail.paste(im.crop((1300,790,2536,1740)),(1240*j,60))
            detail.paste(im.crop((405,1310,1641,1760)),(1240*j,1016))
        detail.save(root/'detail.jpg',quality=96)
        z.write(root/'detail.jpg','detail.jpg')
    sheet.save(root/'comparison.jpg',quality=94)
    for p in [movie,root/'comparison.jpg']:z.write(p,p.name)
with ZipFile(root/f'{version}.zip') as z:assert z.testzip() is None
