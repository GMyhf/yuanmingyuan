from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from zipfile import ZipFile
import json,subprocess as sp
root=Path('out/v112')
motion=Path('out/v112-motion')
assert all((d/'collected').exists() for d in (root,motion))
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',34)
sheet=Image.new('RGB',(2560,2340),'#152421')
detail=Image.new('RGB',(2560,1120),'#152421')
for j,(version,title) in enumerate([('v111','V11.1'),('v112','V11.2')]):
    for i,(frame,label) in enumerate([(108,'正面全景'),(180,'斜俯视'),(264,'铜鹿近景')]):
        im=Image.open(f'out/{version}/3840/9/{frame:04}.png').convert('RGB')
        assert im.size==(3840,2160)
        x=j*1280
        sheet.paste(im.resize((1280,720),Image.Resampling.LANCZOS),(x,i*780+60))
        ImageDraw.Draw(sheet).text((x+20,i*780+10),title+'    '+label,font=font,fill='#efe2ca')
        if i==0:
            detail.paste(im.crop((380,760,1660,1820)),(x,60))
            ImageDraw.Draw(detail).text((x+20,10),title+'    前景花坛',font=font,fill='#efe2ca')
sheet.save(root/'comparison.jpg',quality=95)
detail.save(root/'garden.png')
movie=root/'Garden-V11.2.mp4'
sp.run(['ffmpeg','-y','-v','error','-framerate','24','-start_number','300','-i',str(motion/'1280/9/%04d.png'),'-frames:v','48','-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],check=True)
s=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(movie)]))['streams'][0]
assert (s['width'],s['height'],s['nb_read_frames'],s['avg_frame_rate'],float(s['duration']))==(1280,720,'48','24/1',2)
pair=root/'V11.1-vs-V11.2.mp4'
enc=sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pixel_format','rgb24','-video_size','2560x720','-framerate','24','-i','-','-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(pair)],stdin=sp.PIPE)
timeline=Image.new('RGB',(1920,720))
for f in range(300,348):
    row=Image.new('RGB',(2560,720))
    for j,(folder,title) in enumerate([('v111-motion','V11.1'),('v112-motion','V11.2')]):
        im=Image.open(f'out/{folder}/1280/9/{f:04}.png').convert('RGB')
        assert im.size==(1280,720)
        ImageDraw.Draw(im).text((16,10),title,font=font,fill='white',stroke_width=2,stroke_fill='#18221b')
        row.paste(im,(1280*j,0))
        if f in (300,324,347):
            timeline.paste(im.resize((640,360),Image.Resampling.LANCZOS),((300,324,347).index(f)*640,j*360))
    enc.stdin.write(row.tobytes())
enc.stdin.close()
assert enc.wait()==0
timeline.save(root/'sightlines.jpg',quality=95)
s=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(pair)]))['streams'][0]
assert (s['width'],s['height'],s['nb_read_frames'],s['avg_frame_rate'],float(s['duration']))==(2560,720,'48','24/1',2)
with ZipFile(root/'V11.2.zip','w') as z:
    for p in [*sorted((root/'3840/9').glob('*.png')),movie,pair,root/'sightlines.jpg',root/'comparison.jpg',root/'garden.png',Path('refs/V112.md')]:
        z.write(p,p.name)
with ZipFile(root/'V11.2.zip') as z:assert z.testzip() is None
