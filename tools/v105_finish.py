"""Export matched V10.3/V10.5 views, both at 24 fps, and verify both encodes."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import subprocess as sp
from zipfile import ZipFile
import json
root=Path('out/v105')
assert (root/'collected').exists() and Path('out/v105-motion/collected').exists()
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',35)
sheet=Image.new('RGB',(2560,4*780),'#161a1b')
draw=ImageDraw.Draw(sheet)
for j,(folder,title) in enumerate([('v103','V10.3'),('v105','V10.5')]):
    for i,(f,label) in enumerate([(108,'正面全景'),(180,'斜俯视'),(264,'铜鹿喷泉'),(264,'中央局部')]):
        im=Image.open(Path('out')/folder/'3840/9'/f'{f:04}.png').convert('RGB')
        assert im.size==(3840,2160)
        if i==3:im=im.crop((1220,690,2620,1770))
        im.thumbnail((1276,716),Image.Resampling.LANCZOS)
        sheet.paste(im,(1280*j+(1280-im.width)//2,780*i+60))
        draw.text((1280*j+18,780*i+10),title+'   '+label,font=font,fill='#e3d4b6')
sheet.save(root/'comparison.jpg',quality=95)
for compare in (False,True):
    movie=root/('V10.3-vs-V10.5.mp4' if compare else 'Dashuifa-V10.5.mp4')
    p=sp.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pixel_format','rgb24','-video_size',
        '1600x720' if compare else '1280x720','-framerate','24','-i','-','-c:v','libx264',
        '-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],stdin=sp.PIPE)
    for f in range(300,348):
        im=Image.open(f'out/v105-motion/1280/9/{f:04}.png').convert('RGB')
        assert im.size==(1280,720)
        if compare:
            pair=Image.new('RGB',(1600,720))
            for j,src in enumerate([Image.open(f'out/v103-motion/1280/9/{f:04}.png'),im]):
                pair.paste(src.crop((240,0,1040,720)),(800*j,0))
            pen=ImageDraw.Draw(pair)
            for j,label in enumerate(['V10.3','V10.5  Mantaflow']):
                pen.text((j*800+20,14),label,font=font,fill='white',stroke_width=2,stroke_fill='#222')
            im=pair
        p.stdin.write(im.tobytes())
    p.stdin.close()
    assert p.wait()==0
    info=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(movie)]))['streams'][0]
    assert info['nb_read_frames']=='48' and info['avg_frame_rate']=='24/1' and float(info['duration'])==2
with ZipFile(root/'V10.5.zip','w') as z:
    for file in [*sorted((root/'3840/9').glob('*.png')),root/'comparison.jpg',root/'metrics.csv',root/'Dashuifa-V10.5.mp4',root/'V10.3-vs-V10.5.mp4']:
        z.write(file,file.name)
with ZipFile(root/'V10.5.zip') as z:assert z.testzip() is None
