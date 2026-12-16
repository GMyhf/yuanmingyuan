"""Encode a single pass and verify all decoded frame timestamps."""
from pathlib import Path
import json,subprocess as sp,hashlib
from PIL import Image
import numpy as np
root=Path('out/v125')
frames=root/'3840/9'
assert (root/'collected').exists()
movie=root/'Dashuifa-V12.5-4K.mp4'
files=[frames/f'{i:04}.png' for i in range(300,396)]
assert set(files)==set(frames.glob('[0-9]*.png'))
sheet=Image.new('RGB',(1280,1080))
stats=[]
seen=set()
for i,path in enumerate(files):
    with Image.open(path) as im:
        assert im.size==(3840,2160)
        pic=im.convert('RGB')
        digest=hashlib.sha256(pic.tobytes()).hexdigest()
        assert digest not in seen
        seen.add(digest)
        if i%19==0:sheet.paste(pic.resize((640,360),Image.Resampling.LANCZOS),(640*((i//19)%2),360*(i//38)))
        luma=np.asarray(pic.resize((1280,720),Image.Resampling.LANCZOS).convert('L'),dtype=float)
        row={'frame':300+i,'sha256':digest,'mean':luma.mean(),'white_fraction':float((luma>=250).mean())}
        with Image.open(f'out/v124/1280/9/{300+i:04}.png') as old:
            baseline=np.asarray(old.convert('L'),dtype=float)
        for label,arr in [('old',baseline),('new',luma)]:
            area=arr[:320,520:715]
            row[label+'_p99']=float(np.percentile(area,99))
            row[label+'_bright']=float((area>200).mean())
        if i:
            delta=abs(luma-prev)
            row.update(mad=delta.mean(),spray_mad=delta[90:570,490:790].mean(),luma_step=abs(luma.mean()-prev.mean()))
        stats.append(row)
        prev=luma
sheet.save(root/'sequence.jpg',quality=94)
sp.run(['ffmpeg','-v','error','-y','-framerate','24','-start_number','300','-i',str(frames/'%04d.png'),'-frames:v','96','-c:v','libx264','-preset','medium','-crf','14','-threads','10','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],check=True)
probe=json.loads(sp.check_output(['ffprobe','-v','error','-show_entries','stream=width,height,duration,r_frame_rate:frame=best_effort_timestamp_time','-of','json',str(movie)]))
stream=probe['streams'][0]
assert (stream['width'],stream['height'],stream['r_frame_rate'],float(stream['duration']))==(3840,2160,'24/1',4)
assert len(probe['frames'])==96 and all(abs(float(x['best_effort_timestamp_time'])-i/24)<1e-6 for i,x in enumerate(probe['frames']))
sp.run(['ffmpeg','-v','error','-xerror','-i',str(movie),'-f','null','-'],check=True)
for key in ('mad','spray_mad','luma_step','white_fraction'):
    vals=[x[key] for x in stats[1:]]
    print(key,np.median(vals),max(vals),301+int(np.argmax(vals)))
(root/'checks.json').write_text(json.dumps(dict(stream=stream,frames=stats),indent=2))
print(stream)
for label in ['old','new']:
    print(label,'upper spray p99 and fraction >200',np.mean([x[label+'_p99'] for x in stats]),np.mean([x[label+'_bright'] for x in stats]))
pair=root/'V12.4-vs-V12.5.mp4'
sp.run(['ffmpeg','-v','error','-y','-i','out/v124/Dashuifa-V12.4.mp4','-i',str(movie),
        '-filter_complex','[0:v]scale=960:540:flags=lanczos[a];[1:v]scale=960:540:flags=lanczos[b];[a][b]hstack',
        '-c:v','libx264','-threads','8','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(pair)],check=True)
sp.run(['ffmpeg','-v','error','-xerror','-i',str(pair),'-f','null','-'],check=True)
