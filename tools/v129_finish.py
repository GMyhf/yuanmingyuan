"""Validate the two shots separately at the edit and decode the UHD master."""
import hashlib,json,subprocess as sp
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np

root=Path('out/v129')
frames=root/'3840/9'
assert (root/'collected').exists()
files=[frames/f'{n:04}.png' for n in range(300,444)]
assert set(files)==set(frames.glob('[0-9]*.png'))
movie=root/'Dashuifa-V12.9-4K.mp4'
sheet=Image.new('RGB',(1920,720))
selected=[300,336,371,372,408,443]
stats=[]
for f,p in enumerate(files,300):
    with Image.open(p) as src:
        assert src.size==(3840,2160) and src.format=='PNG'
        im=src.convert('RGB')
    thumb=im.resize((640,360),Image.Resampling.LANCZOS)
    if f in selected:
        j=selected.index(f)
        sheet.paste(thumb,(j%3*640,j//3*360))
    lum=np.asarray(thumb.convert('L'),float)
    row=dict(frame=f,cache=29+(f-300)%72,sha256=hashlib.sha256(im.tobytes()).hexdigest(),mean=lum.mean())
    if f not in (300,372):row['mad']=abs(lum-prev).mean()
    stats.append(row)
    prev=lum
assert len({r['sha256'] for r in stats})==144
sheet.save(root/'sequence.jpg',quality=95)
panel=Image.new('RGB',(1920,1728),'#18211f')
for col,(version,f) in enumerate([('v128',300),('v129',300)]):
    im=Image.open(f'out/{version}/3840/9/{f:04}.png').convert('RGB')
    for j,(x,y,label) in enumerate([(610,1470,'Rockwork'),(1180,290,'Plume'),(1380,660,'Jet core')]):
        panel.paste(im.crop((x,y,x+960,y+540)),(col*960,j*576+36))
        ImageDraw.Draw(panel).text((col*960+12,j*576+6),f'V12.{8+col}  /  {label}  /  {20 if col else 128} spp',fill='white',font_size=18)
panel.save(root/'details.jpg',quality=97,subsampling=0)
sp.run(['ffmpeg','-v','error','-y','-framerate','24','-start_number','300','-i',str(frames/'%04d.png'),'-frames:v','144','-c:v','libx264','-preset','medium','-crf','14','-threads','10','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],check=True)
probe=json.loads(sp.check_output(['ffprobe','-v','error','-show_entries','stream=width,height,duration,r_frame_rate:frame=best_effort_timestamp_time','-of','json',str(movie)]))
stream=probe['streams'][0]
assert (stream['width'],stream['height'],stream['r_frame_rate'],float(stream['duration']))==(3840,2160,'24/1',6)
assert len(probe['frames'])==144 and all(abs(float(x['best_effort_timestamp_time'])-i/24)<1e-6 for i,x in enumerate(probe['frames']))
sp.run(['ffmpeg','-v','error','-xerror','-i',str(movie),'-f','null','-'],check=True)
(root/'checks.json').write_text(json.dumps(dict(stream=stream,frames=stats),indent=2))
print(stream, 'max within-shot MAD', max((r.get('mad',0),r['frame']) for r in stats))
