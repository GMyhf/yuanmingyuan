from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from zipfile import ZipFile
import json,subprocess as sp
root=Path('out/v111')
motion=Path('out/v111-motion')
assert all((d/'collected').exists() for d in (root,motion))
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',34)
sheet=Image.new('RGB',(2560,2340),'#152421')
detail=Image.new('RGB',(2560,1120),'#152421')
for j,(version,title) in enumerate([('v11','V11'),('v111','V11.1')]):
    for i,(frame,label) in enumerate([(108,'正面全景'),(180,'斜俯视'),(264,'铜鹿近景')]):
        im=Image.open(f'out/{version}/3840/9/{frame:04}.png').convert('RGB')
        assert im.size==(3840,2160)
        x=j*1280
        sheet.paste(im.resize((1280,720),Image.Resampling.LANCZOS),(x,i*780+60))
        ImageDraw.Draw(sheet).text((x+20,i*780+10),title+'    '+label,font=font,fill='#efe2ca')
        if i==0:
            detail.paste(im.crop((560,760,1840,1820)),(x,60))
            ImageDraw.Draw(detail).text((x+20,10),title+'    前景花坛',font=font,fill='#efe2ca')
sheet.save(root/'comparison.jpg',quality=95)
detail.save(root/'garden.png')
lawn=Path('out/v111-lawn/3840/9/0108.png')
strip=Image.new('RGB',(2400,510),'#152421')
for j,(path,title) in enumerate([(Path('out/v11/3840/9/0108.png'),'V11'),(root/'3840/9/0108.png','V11.1'),(lawn,'V11.1   草坪密植调色')]):
    im=Image.open(path).convert('RGB')
    assert im.size==(3840,2160)
    strip.paste(im.crop((680,1370,1880,2045)).resize((800,450),Image.Resampling.LANCZOS),(j*800,60))
    ImageDraw.Draw(strip).text((800*j+16,10),title,font=font,fill='#efe2ca')
strip.save(root/'lawn.png')
movie=root/'Garden-V11.1.mp4'
sp.run(['ffmpeg','-y','-v','error','-framerate','24','-start_number','300','-i',str(motion/'1280/9/%04d.png'),'-frames:v','48','-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],check=True)
s=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(movie)]))['streams'][0]
assert (s['width'],s['height'],s['nb_read_frames'],s['avg_frame_rate'],float(s['duration']))==(1280,720,'48','24/1',2)
with ZipFile(root/'V11.1.zip','w') as z:
    z.write(lawn,'lawn-0108.png')
    z.write(root/'lawn.png','lawn.png')
    for p in [*sorted((root/'3840/9').glob('*.png')),movie,root/'comparison.jpg',root/'garden.png',root/'assets/sources.json',Path('refs/V111.md')]:
        z.write(p,p.name)
with ZipFile(root/'V11.1.zip') as z:assert z.testzip() is None
