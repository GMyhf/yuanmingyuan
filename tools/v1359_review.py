"""Compare both motion snapshots without recompressing the inputs."""
from pathlib import Path
import json,subprocess as sp
import numpy as np
from PIL import Image
old=Path('out/v1358-motion')
new=Path('out/v1359-motion')
out=Path('out/v1359-review')
out.mkdir(exist_ok=True)
cfg=json.loads((new/'plan.json').read_text())
assert (new/'collected').exists() and (new/'camera.json').read_bytes()==(old/'camera.json').read_bytes()
page="""<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>V13.59 穿廊与舟行</title>
<style>body{margin:auto;padding:3vw;max-width:1440px;background:#112223;color:#f4ecdc;font:17px/1.7 system-ui}video,img{width:100%;display:block;margin:1em auto}a,summary{color:#c9dac8;cursor:pointer}</style>
<h1>左 V13.58　/　右 V13.59</h1><p>同机位原生 4K 局部 · 每段 2 秒 · 点击静帧放大</p>"""
checks={}
for s,title,keys in [('13','穿廊 · 树皮和树池',[13,32,55]),('16','舟行 · 袖口、肘部和下摆',[146,154,185])]:
    _,_,w,h=cfg['boxes'][s]
    source=Path('out/v1359-flare') if s=='13' else new
    assert (source/'collected').exists() and (source/'camera.json').read_bytes()==(old/'camera.json').read_bytes()
    dest=out/f'{s}.mp4'
    diffs=[]
    frames=cfg['plan'][s]
    assert frames==list(range(frames[0],frames[0]+48))
    page+=f'<h2>{title}</h2><video controls playsinline muted loop src="{dest.name}"></video>'
    with sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{2*w}x{h}','-r','24','-i','-','-c:v','libx264','-crf','14','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],stdin=sp.PIPE) as enc:
        for f in frames:
            p=f'3840/{s}/{f:04}.png'
            with Image.open(old/p) as a,Image.open(source/p) as b:
                assert a.size==b.size==(w,h)
                pair=Image.new('RGB',(2*w,h))
                pair.paste(a);pair.paste(b,(w,0))
                enc.stdin.write(pair.tobytes())
                if s=='13':
                    roi=(375,875,555,1000)
                    x,y=[np.array(im.crop(roi).convert('RGB'),float) for im in (a,b)]
                    mask=(x[:,:,2]>x[:,:,0]+12)&(x[:,:,2]>x[:,:,1]+5)
                    assert mask.sum()>80
                    diffs.append(float(abs(x[mask]-y[mask]).mean()))
                if f in keys:
                    name=f'{s}-{f}.png'
                    pair.save(out/name)
                    page+=f'<details><summary>第 {f} 帧</summary><a href="{name}"><img loading="lazy" src="{name}"></a></details>'
    assert enc.returncode==0
    data=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(dest)]))['streams'][0]
    assert data['nb_read_frames']=='48' and data['avg_frame_rate']=='24/1' and float(data['duration'])==2
    checks[s]=dict(source=str(source),stream=data,plaque_mae=diffs)
(out/'validation.json').write_text(json.dumps(checks,indent=2))
(out/'index.html').write_text(page+'</html>')
