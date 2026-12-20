"""Review the five decoded PNG pairs; no master, queue, or release changes."""
from pathlib import Path
from PIL import Image,ImageDraw
import json,hashlib,subprocess as sp
r=Path('out/v1357-still')
out=Path('out/v1357-review')
out.mkdir(exist_ok=True)
source=json.loads(Path('out/v1355-film/assembly-source-map.json').read_text())
plan=json.loads((r/'plan.json').read_text())['plan']
labels={'13':'穿廊','8':'海晏堂','11':'万园之园'}
page='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>水法遗影 · 景观审片</title>
<style>body{margin:3vw auto;padding:0 20px;max-width:1500px;background:#10201f;color:#f1eddf;font:17px/1.7 system-ui}section{border-top:1px solid #526863;margin:2em 0}a,small{color:#abd9cb}img{width:100%;display:block}button{font:inherit;color:inherit;background:#29433d;border:1px solid #59746c;padding:4px 12px;cursor:pointer}button[aria-pressed=true]{background:#ecd4a6;color:#172624}summary{cursor:pointer}nav{margin-bottom:10px}</style>
<small>水法遗影　/　景观　/　4K 源帧</small><h1>V13.55 与 V13.57</h1><p>先看全幅，再展开局部。对照图左旧右新。片尾保留机位与方向，焦距 38 → 42 mm，画面不能逐像素叠合。静帧不能验证动态闪烁。</p>
<script>function view(b){const s=b.closest('section');s.querySelector('img').src=b.dataset.img;for(const x of s.querySelectorAll('button'))x.setAttribute('aria-pressed',x===b)}</script>'''
checks=[]
if (r/'collected').exists() and Path('out/v1357-motion/collected').exists():
    page+='<section><h2>复审建议 · 保留 V13.55 正片</h2><p>穿廊：松枝改善了轮廓，抽帧中未遮住题字，但左侧枝根有暗缝，暂不采用。海晏堂：近草层次增加，远侧草地仍平，全幅差异有限。万园之园：院落更突出，远景发白，规则布局更显眼，保留原片尾。三项均不进入正式补渲。</p></section>'
motion=Path('out/v1357-motion')
if (motion/'collected').exists():
    dest=out/'corridor.mp4'
    board=Image.new('RGB',(4*448,3*448))
    with sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','2688x1344','-r','24','-i','-','-c:v','libx264','-crf','14','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],stdin=sp.PIPE) as proc:
        for i,f in enumerate(range(12,60)):
            with Image.open(Path(source['13'])/f'{f:04}.png') as original:
                old=original.convert('RGB')
            with Image.open(motion/f'3840/13/{f:04}.png') as im:
                assert im.size==(1344,1344)
                new=im.convert('RGB')
            frame=Image.new('RGB',(2688,1344))
            frame.paste(old.crop((2496,0,3840,1344)));frame.paste(new,(1344,0))
            proc.stdin.write(frame.tobytes())
            if i%4==0:
                board.paste(new.resize((448,448),Image.Resampling.LANCZOS),(i//4%4*448,i//16*448))
            if f==32:
                frame.crop((0,220,2688,1120)).save(out/'branch.png')
                old.paste(new,(2496,0))
                old.resize((1920,1080),Image.Resampling.LANCZOS).save(out/'context.jpg',quality=96)
    assert proc.returncode==0
    board.save(out/'sequence.jpg',quality=95)
    stream=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(dest)]))['streams'][0]
    assert stream['nb_read_frames']=='48' and stream['avg_frame_rate']=='24/1' and float(stream['duration'])==2
    checks.append(dict(shot=13,variant='revised',first=12,last=59,frames=48,sha256=hashlib.sha256(dest.read_bytes()).hexdigest()))
    page+='<section><h2>穿廊 · 枝根修订版</h2><p>左为正片源帧，右为修订后原生 4K 局部，第 12–59 帧。下面两张穿廊全图为首轮试验。</p><video style="width:100%" controls muted loop playsinline src="corridor.mp4"></video><a href="branch.png">第 32 帧局部</a>　<a href="context.jpg">修订局部放回旧帧的全景参考</a>　<a href="sequence.jpg">每四帧抽查</a></section>'
for s,label in labels.items():
    for f in plan[s]:
        paths=[Path(source[s])/f'{f:04}.png',r/f'3840/{s}/{f:04}.png']
        if not paths[1].exists():continue
        pair=[Image.open(p).convert('RGB') for p in paths]
        assert all(im.size==(3840,2160) for im in pair)
        key=f'{s}-{f}'
        board=Image.new('RGB',(1920,540))
        x,y={'13':(2630,400),'8':(2752,1080),'11':(1344,744)}[s]
        crop=Image.new('RGB',(2048,768))
        for i,im in enumerate(pair):
            board.paste(im.resize((960,540),Image.Resampling.LANCZOS),(i*960,0))
            crop.paste(im.crop((x,y,x+1024,y+768)),(i*1024,0))
            im.resize((1920,1080),Image.Resampling.LANCZOS).save(out/f'{key}-{i}.jpg',quality=95)
        board.save(out/f'{key}.jpg',quality=96)
        crop.save(out/f'{key}-detail.png')
        checks.append(dict(shot=s,frame=f,source=[str(p) for p in paths],sha256=[hashlib.sha256(p.read_bytes()).hexdigest() for p in paths]))
        page+=f'<section><h2>{label} · {f:04}</h2><nav>'
        for tag,title in [('', '并排'),('-0','V13.55'),('-1','V13.57')]:
            page+=f'<button onclick="view(this)" data-img="{key}{tag}.jpg" aria-pressed="{str(not tag).lower()}">{title}</button> '
        page+=f'<a href="../../{paths[0]}">原 4K</a>　<a href="../../{paths[1]}">新 4K</a></nav><img src="{key}.jpg"><details><summary>局部对照</summary><img loading="lazy" src="{key}-detail.png"></details></section>'
if (r/'collected').exists():
    assert len(checks)==5+int((motion/'collected').exists())
    audit=json.loads((r/'3840/11/0126.v1337.json').read_text())
    assert audit['lens']==42 and audit['motion']['shore']['matches_V1348_final_asset']
    assert max(t['root_error_m'] for t in audit['motion']['trees'])<.0002
    (out/'checks.json').write_text(json.dumps(checks,indent=2))
(out/'index.html').write_text(page+'</html>')
print(len(checks),'pairs')
