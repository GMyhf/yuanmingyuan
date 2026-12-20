"""Matched source-frame comparisons; the left column always comes from V13.55."""
from pathlib import Path
from PIL import Image, ImageDraw
import json,subprocess as sp
out=Path('out/v1356-review')
out.mkdir(exist_ok=True)
src=json.loads(Path('out/v1355-film/assembly-source-map.json').read_text())
still=Path('out/v1356-still')
motion=Path('out/v1356-motion')
def pair(s,f,root,box):
    x,y,w,h=box
    rect=(x,y,x+w,y+h)
    with Image.open(Path(src[str(s)])/f'{f:04}.png') as im:
        a=im.crop(rect)
    with Image.open(root/f'3840/{s}/{f:04}.png') as im:
        b=im.crop(rect) if root==still else im.copy()
        assert im.size==((3840,2160) if root==still else (w,h))
    canvas=Image.new('RGB',(2*w,h))
    canvas.paste(a);canvas.paste(b,(w,0))
    return canvas
page='''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.56 人物复审</title><style>body{max-width:1440px;margin:3vw auto;background:#112223;color:#f4ecdc;font:17px/1.7 system-ui}img,video{max-width:100%;display:block;margin:1em auto}</style><h1>左 V13.55 正片源帧　/　右 V13.56 人物试样</h1><p>相同机位、相同帧号，原生 4K 局部，未合成标题。仅供审查。</p>'''
for s,name,box in [(13,'穿廊 · 肩背与步态',(1664,928,512,368)),(16,'舟行福海 · 后领与握篙',(230,1070,800,580))]:
    page+=f'<h2>{name}</h2>'
    frames=json.loads((still/'plan.json').read_text())['plan'][str(s)]
    x,y,w,h=box
    board=Image.new('RGB',(2*w,3*(h+24)),'#112223')
    for i,f in enumerate(frames):
        if not (still/f'3840/{s}/{f:04}.png').exists():continue
        row=pair(s,f,still,box)
        board.paste(row,(0,i*(h+24)+24))
        for j,v in enumerate(['13.55','13.56']):
            ImageDraw.Draw(board).text((j*w+10,i*(h+24)+4),f'V{v}   /   {f:04}')
    board.save(out/f'{s}.png')
    page+=f'<details><summary>首轮静帧（已退回修订）</summary><img src="{s}.png"></details>'
    if (motion/'plan.json').exists():
        cfg=json.loads((motion/'plan.json').read_text())
        roi=cfg['boxes'][str(s)]
        dx,dy=x-roi[0],y-roi[1]
        keys=[156,182,203] if s==13 else [144,154,185]
        rows=[]
        for f in keys:
            if not (motion/f'3840/{s}/{f:04}.png').exists():continue
            full=pair(s,f,motion,roi)
            row=Image.new('RGB',(2*w,h+24),'#112223')
            for i,v in enumerate(['13.55','13.56']):
                left=dx+i*roi[2]
                row.paste(full.crop((left,dy,left+w,dy+h)),(i*w,24))
                ImageDraw.Draw(row).text((i*w+10,4),f'V{v}   /   {f:04}')
            rows.append(row)
        if rows:
            sheet=Image.new('RGB',(2*w,len(rows)*(h+24)))
            for i,row in enumerate(rows):sheet.paste(row,(0,i*(h+24)))
            sheet.save(out/f'{s}-revised.png')
            page+=f'<p>修订动态抽帧</p><img src="{s}-revised.png">'
    if (motion/'collected').exists():
        cfg=json.loads((motion/'plan.json').read_text())
        box=cfg['boxes'][str(s)]
        w,h=box[2:]
        dest=out/f'{s}.mp4'
        with sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{2*w}x{h}','-r','24','-i','-','-c:v','libx264','-crf','13','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],stdin=sp.PIPE) as p:
            for f in cfg['plan'][str(s)]:p.stdin.write(pair(s,f,motion,box).tobytes())
        assert p.returncode==0
        assert sp.check_output(['ffprobe','-v','error','-count_frames','-show_entries','stream=nb_read_frames','-of','csv=p=0',str(dest)]).strip()==b'48'
        page+=f'<video controls loop muted playsinline src="{s}.mp4"></video>'
        # A still at normal viewing size keeps a large close-up from biasing selection.
        f=keys[1]
        with Image.open(Path(src[str(s)])/f'{f:04}.png') as orig:
            original=orig.convert('RGB')
        preview=original.copy()
        with Image.open(motion/f'3840/{s}/{f:04}.png') as region:
            preview.paste(region,tuple(box[:2]))
        wide=Image.new('RGB',(1920,540))
        for i,im in enumerate((original,preview)):
            wide.paste(im.resize((960,540),Image.Resampling.LANCZOS),(960*i,0))
        wide.save(out/f'{s}-context.jpg',quality=96)
        page+=f'<p>全景尺度参考 · 第 {f} 帧，右图将修订局部置回旧源帧，仅供判断画面占比。</p><img src="{s}-context.jpg">'
if (motion/'collected').exists():
    checks=[]
    seeds={v['frame']:Path(v['source']).with_suffix('.actor.json')
           for v in json.loads(Path('out/v1355-film/seed-reuse.json').read_text()) if v['shot']==13}
    for f in cfg['plan']['13']:
        name=f'{f:04}.actor.json'
        base=json.loads(seeds.get(f,Path(src['13'])/name).read_text())
        candidate=json.loads((motion/'3840/13'/name).read_text())
        assert base['frame']==candidate['frame']==f
        assert len(base['feet'])==len(candidate['feet'])==4
        for a,b in zip(base['feet'],candidate['feet']):
            assert all(a[k]==b[k] for k in ('actor','side','stance'))
            checks.append(max(abs(x-y) for x,y in zip(a['sole_center_local'],b['sole_center_local'])))
    assert max(checks)<1e-6
    grip=json.loads((motion/'grip.json').read_text())
    assert [v[0] for v in grip]==cfg['plan']['16']
    summary=dict(frames_per_clip=48,sole_checks=len(checks),max_sole_delta_m=max(checks),
                 min_grip_clearance_m=min(v[1] for v in grip),max_pole_delta_m=max(v[3] for v in grip))
    (out/'checks.json').write_text(json.dumps(summary,indent=2))
    page+='<p><a style="color:#cfdfde" href="checks.json">足部与握篙轨迹核对记录</a></p>'
(out/'index.html').write_text(page+'</html>')
