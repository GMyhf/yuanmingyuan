"""Encode a single pass and verify all decoded frame timestamps."""
from pathlib import Path
import json,subprocess as sp,hashlib
from PIL import Image
import numpy as np
root=Path('out/v124')
frames=root/'1280/9'
assert (root/'collected').exists()
movie=root/'Dashuifa-V12.4.mp4'
files=[frames/f'{i:04}.png' for i in range(300,396)]
assert set(files)==set(frames.glob('[0-9]*.png'))
sheet=Image.new('RGB',(1280,1080))
stats=[]
seen=set()
for i,path in enumerate(files):
    with Image.open(path) as im:
        assert im.size==(1280,720)
        pic=im.convert('RGB')
        digest=hashlib.sha256(pic.tobytes()).hexdigest()
        assert digest not in seen
        seen.add(digest)
        if i%19==0:sheet.paste(pic.resize((640,360),Image.Resampling.LANCZOS),(640*((i//19)%2),360*(i//38)))
        luma=np.asarray(pic.convert('L'),dtype=float)
        row={'frame':300+i,'sha256':digest,'mean':luma.mean(),'white_fraction':float((luma>=250).mean())}
        if i:
            delta=abs(luma-prev)
            row.update(mad=delta.mean(),spray_mad=delta[90:570,490:790].mean(),luma_step=abs(luma.mean()-prev.mean()))
        stats.append(row)
        prev=luma
sheet.save(root/'sequence.jpg',quality=94)
sp.run(['ffmpeg','-v','error','-y','-framerate','24','-start_number','300','-i',str(frames/'%04d.png'),'-frames:v','96','-c:v','libx264','-preset','slow','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],check=True)
probe=json.loads(sp.check_output(['ffprobe','-v','error','-show_entries','stream=width,height,duration,r_frame_rate:frame=best_effort_timestamp_time','-of','json',str(movie)]))
stream=probe['streams'][0]
assert (stream['width'],stream['height'],stream['r_frame_rate'],float(stream['duration']))==(1280,720,'24/1',4)
assert len(probe['frames'])==96 and all(abs(float(x['best_effort_timestamp_time'])-i/24)<1e-6 for i,x in enumerate(probe['frames']))
sp.run(['ffmpeg','-v','error','-xerror','-i',str(movie),'-f','null','-'],check=True)
for key in ('mad','spray_mad','luma_step','white_fraction'):
    vals=[x[key] for x in stats[1:]]
    print(key,np.median(vals),max(vals),301+int(np.argmax(vals)))
(root/'checks.json').write_text(json.dumps(dict(stream=stream,frames=stats),indent=2))
print(stream)
