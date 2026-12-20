"""Generate matched 4K stills and optional two-second native crop comparisons."""
from pathlib import Path
from PIL import Image
import json,subprocess as sp
import numpy as np

out=Path('out/v1358-review')
out.mkdir(exist_ok=True)
src=json.loads(Path('out/v1355-film/assembly-source-map.json').read_text())
still=Path('out/v1358-refit')
motion=Path('out/v1358-motion')
plan=json.loads((still/'plan.json').read_text())['plan']
page="""<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>穿廊与舟行 · V13.58</title>
<style>body{max-width:1480px;margin:3vw auto;padding:0 2vw;background:#112223;color:#f4ecdc;font:17px/1.7 system-ui}img,video{width:100%;display:block;margin:1em auto}summary,a{color:#c9dac8;cursor:pointer}</style>
<h1>左 V13.55 正片源帧　/　右 V13.58 试样</h1><p>同机位，同帧号。点击局部查看原尺寸，展开查看全幅。扫描树只用于比较枝干形态，不作为树种考证。</p>"""
for s,name,rect in [('13','穿廊 · 树冠与匾额',(2496,0,3840,1550)),('16','舟行福海 · 头颈、衣袖与握篙',(230,1070,1030,1650))]:
    page+=f'<h2>{name}</h2>'
    if (out/f'{s}.txt').exists():
        page+='<p>'+(out/f'{s}.txt').read_text()+'</p>'
    if (motion/'collected').exists():
        cfg=json.loads((motion/'plan.json').read_text())
        if s in cfg['plan']:
            x,y,w,h=cfg['boxes'][s]
            dest=out/f'{s}.mp4'
            checks=[]
            with sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{2*w}x{h}','-r','24','-i','-','-c:v','libx264','-crf','14','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],stdin=sp.PIPE) as enc:
                board=Image.new('RGB',(4*360,3*320))
                for i,f in enumerate(cfg['plan'][s]):
                    pair=Image.new('RGB',(2*w,h))
                    with Image.open(Path(src[s])/f'{f:04}.png') as a,Image.open(motion/f'3840/{s}/{f:04}.png') as b:
                        assert a.size==(3840,2160) and b.size==(w,h)
                        pair.paste(a.crop((x,y,x+w,y+h)));pair.paste(b,(w,0))
                        if s=='13':
                            # Blue sign within the doorway, tracked on the source only.
                            region=(375,875,555,1000)
                            old=np.asarray(pair.crop(region),float)
                            new=np.asarray(b.crop(region),float)
                            mask=(old[:,:,2]>old[:,:,0]+12)&(old[:,:,2]>old[:,:,1]+5)
                            assert mask.sum()>80,(f,mask.sum())
                            checks.append(dict(frame=f,blue_pixels=int(mask.sum()),mean_delta=float(np.abs(old[mask]-new[mask]).mean())))
                        if f in plan[s]:
                            pair.save(out/f'{s}-{f}-motion.png')
                        if i%4==0:
                            b.thumbnail((360,320))
                            board.paste(b,(i//4%4*360,i//16*320))
                    enc.stdin.write(pair.tobytes())
            assert enc.returncode==0
            stream=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(dest)]))['streams'][0]
            assert stream['nb_read_frames']=='48' and stream['avg_frame_rate']=='24/1' and float(stream['duration'])==2
            board.save(out/f'{s}-motion.jpg',quality=95)
            (out/f'{s}-check.json').write_text(json.dumps(dict(stream=stream,plaque=checks),indent=2))
            page+=f'<video controls muted loop playsinline src="{s}.mp4"></video>'
            if s=='13':page+='<p>动态版已下移树根并调整分叉。下方全幅静帧为调整前，接地以动态为准。</p>'
            for f in plan[s]:
                if f in cfg['plan'][s]:page+=f'<a href="{s}-{f}-motion.png">动态版第 {f} 帧原图</a>　'
    for f in plan[s]:
        p=still/f'3840/{s}/{f:04}.png'
        if not p.exists():continue
        key=f'{s}-{f}'
        with Image.open(Path(src[s])/p.name) as a,Image.open(p) as b:
            assert a.size==b.size==(3840,2160)
            full=Image.new('RGB',(1920,540))
            w,h=rect[2]-rect[0],rect[3]-rect[1]
            detail=Image.new('RGB',(2*w,h))
            for j,im in enumerate((a,b)):
                full.paste(im.resize((960,540),Image.Resampling.LANCZOS),(960*j,0))
                detail.paste(im.crop(rect),(w*j,0))
            full.save(out/f'{key}-full.jpg',quality=96)
            detail.save(out/f'{key}.png')
            detail.thumbnail((1260,740))
            detail.save(out/f'{key}.jpg',quality=96)
        page+=f'<h3>第 {f} 帧</h3><a href="{key}.png"><img src="{key}.jpg"></a><details><summary>全幅构图</summary><img src="{key}-full.jpg"></details>'
(out/'index.html').write_text(page+'</html>')
