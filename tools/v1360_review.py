"""Frame-aligned A/B review with full-size details from the native crops."""
import json,subprocess as sp
from pathlib import Path
from PIL import Image
import numpy as np

old,new=Path('out/v1359-motion'),Path('out/v1360-final')
out=Path('out/v1360-review')
out.mkdir(exist_ok=True)
assert (new/'collected').exists()
assert (old/'camera.json').read_bytes()==(new/'camera.json').read_bytes()
for root in (old,new):
    cfg=json.loads((root/'plan.json').read_text())
    assert cfg['boxes']['16']==[128,896,1152,1024]
    assert cfg['plan']['16']==list(range(144,192))
dest=out/'16.mp4'
keys=[144,154,168,180,191]
page="""<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>舟行福海 · 船夫复审</title>
<style>body{margin:auto;padding:3vw;max-width:1440px;background:#112223;color:#f4ecdc;font:17px/1.7 system-ui}video,img{width:100%;display:block;margin:1em auto}a{color:#c9dac8}</style>
<h1>舟行福海　左 V13.59 / 右 V13.60</h1><p>4K 源帧局部 · 同步 24 fps · 144–191 帧 · 点击静帧查看原图</p>
<video controls loop muted playsinline src="16.mp4"></video>"""
motion=[]
prev=None
src=Path(json.loads(Path('out/v1355-film/assembly-source-map.json').read_text())['16'])
with Image.open(src/'0154.png') as im,Image.open(new/'3840/16/0154.png') as patch:
    assert im.size==(3840,2160) and patch.size==(1152,1024)
    frame=im.convert('RGB')
    frame.paste(patch,(128,896))
    frame.resize((1920,1080),Image.Resampling.LANCZOS).save(out/'context.jpg',quality=96)
page+='<h2>全幅构图参考 · 第 154 帧</h2><p>V13.60 局部放回 V13.55 正片源帧，仅供判断人物比例和观看效果。</p><img src="context.jpg">'
with sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','2304x1024','-r','24','-i','-','-c:v','libx264','-crf','14','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],stdin=sp.PIPE) as enc:
    for f in cfg['plan']['16']:
        pair=Image.new('RGB',(2304,1024))
        for i,r in enumerate((old,new)):
            with Image.open(r/f'3840/16/{f:04}.png') as im:
                assert im.size==(1152,1024)
                pair.paste(im,(i*1152,0))
        enc.stdin.write(pair.tobytes())
        a=np.asarray(pair.convert('L'),dtype='f').reshape(1024,2,1152)[300:875,:,245:790]
        if prev is not None:motion.append([f,*np.abs(a-prev).mean(axis=(0,2)).tolist()])
        prev=a
        if f in keys:
            pair.save(out/f'{f}.png')
            page+=f'<h2>第 {f} 帧</h2><a href="{f}.png"><img loading="lazy" src="{f}.png"></a>'
assert enc.returncode==0
stream=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(dest)]))['streams'][0]
assert stream['nb_read_frames']=='48' and stream['avg_frame_rate']=='24/1' and float(stream['duration'])==2
(out/'validation.json').write_text(json.dumps(dict(stream=stream,mean_absolute_frame_changes=motion),indent=2))
(out/'index.html').write_text(page+'</html>')
print('Largest luma step:',max(motion,key=lambda m:m[2]))
