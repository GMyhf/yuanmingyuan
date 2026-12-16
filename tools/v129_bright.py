"""Lift shadows and midtones directly from the 4K PNGs. Protect speculars."""
from pathlib import Path
import subprocess as sp,json
from PIL import Image,ImageStat
root=Path('out/v129')
frames=root/'3840/9'
assert (root/'collected').exists()
lut=[round(v+3*(1-v/255)+.00091*v*(255-v)) for v in range(256)]
assert max(lut)==255 and sorted(lut)==lut
sheet=Image.new('RGB',(1600,1350))
for i,f in enumerate((300,371,408)):
    src=Image.open(frames/f'{f:04}.png').convert('RGB')
    for j,im in enumerate((src,src.point(lut*3))):
        sheet.paste(im.resize((800,450),Image.Resampling.LANCZOS),(800*j,450*i))
        print(f,j,ImageStat.Stat(im.convert('L')).mean)
sheet.save(root/'brightness.jpg',quality=96)
movie=root/'Dashuifa-V12.9-Bright-4K.mp4'
eq='floor(val+3*(1-val/255)+0.00091*val*(255-val)+0.5)'
grade='format=rgb24,lutrgb='+':'.join(c+'='+eq for c in 'rgb')
sp.run(['ffmpeg','-v','error','-y','-framerate','24','-start_number','300','-i',str(frames/'%04d.png'),'-vf',grade,'-frames:v','144','-c:v','libx264','-preset','medium','-crf','14','-threads','10','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],check=True)
probe=json.loads(sp.check_output(['ffprobe','-v','error','-show_entries','stream=width,height,duration,r_frame_rate:frame=best_effort_timestamp_time','-of','json',str(movie)]))
stream=probe['streams'][0]
assert (stream['width'],stream['height'],stream['r_frame_rate'],float(stream['duration']))==(3840,2160,'24/1',6)
assert len(probe['frames'])==144 and all(abs(float(x['best_effort_timestamp_time'])-i/24)<1e-6 for i,x in enumerate(probe['frames']))
sp.run(['ffmpeg','-v','error','-xerror','-i',str(movie),'-f','null','-'],check=True)
(root/'bright-checks.json').write_text(json.dumps(dict(stream=stream,lut=lut),indent=2))
print(stream)
