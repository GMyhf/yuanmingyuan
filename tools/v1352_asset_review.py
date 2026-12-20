"""Compare the two V13.52 passes at matched times; keep V13.51 available as a third reference."""
from pathlib import Path
import json, subprocess as sp, sys
from concurrent.futures import ThreadPoolExecutor
import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from v1352_compare import audit

root=Path('out/v1352-assets')
cfg=json.loads((root/'plan.json').read_text())
dest=Path('out/v1352-assets-review')
dest.mkdir(exist_ok=True)
shots={
    '13':('穿廊 · 近树',(380,0,900,840),'树干上部增加分叉与针叶，观察枝条与廊檐的前后关系。'),
    '8':('海晏堂 · 草床',(560,530,464,280),'保留原草丛，补低层折叶，压暗叶间露出的土色。'),
    '17':('十二辰 · 蛇口',(250,292,870,732),'保持起点、上扬弧度和落点，调整水柱中下段和飞滴。'),
    '16':('舟行福海 · 船夫',(350,320,552,720),'调整后腰、臂弯、膝盖的衣褶和斗笠边缘，沿用原握点。')}
def source(s):
    return Path('out/v1352-refit') if s=='16' else root

def pair(s,f):
    name=f'{f:04}.png'
    a,b=[cv.imread(str(r/'3840'/s/name)) for r in (Path('out/v1352-detail'),source(s))]
    x,y,w,h=cfg['boxes'][s]
    assert a.shape==b.shape==(h,w,3) and b.std()>10
    return a,b

def crop(s,a):
    x,y,w,h=shots[s][1]
    return a[y:y+h,x:x+w]

def preview():
    for s in shots:
        frames=[f for f in cfg['plan'][s] if (source(s)/'3840'/s/f'{f:04}.png').is_file()]
        if not frames:continue
        f=frames[len(frames)//2]
        a,b=pair(s,f)
        p=np.hstack([crop(s,a),crop(s,b)])
        cv.imwrite(str(dest/f'preview{s}.jpg'),cv.resize(p,(960,round(960*len(p)/p.shape[1])),interpolation=cv.INTER_AREA),[1,96])
        print(s,len(frames),f,round(cv.absdiff(a,b).mean(),3))

def encode(path,size,frames,count):
    cmd=['ffmpeg','-nostdin','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',size,'-r','24','-i','-','-an','-c:v','libx264','-preset','fast','-crf','14','-pix_fmt','yuv420p','-movflags','+faststart',str(path)]
    with sp.Popen(cmd,stdin=sp.PIPE) as proc:
        for image in frames:proc.stdin.write(image.tobytes())
    assert proc.returncode==0
    v=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(path)]))['streams'][0]
    assert int(v['nb_read_frames'])==count and v['avg_frame_rate']=='24/1' and float(v['duration'])==count/24

def compare(s):
    x,y,w,h=cfg['boxes'][s]
    checks=[]
    def frames():
        for j,f in enumerate(cfg['plan'][s]):
            a,b=pair(s,f)
            # Verify all crops against a patch of unmoving architecture.
            ref=a[:220,:360]
            _,score,_,peak=cv.minMaxLoc(cv.matchTemplate(ref,b[4:216,4:356],cv.TM_CCOEFF_NORMED))
            assert score>.94 and peak==(4,4),(s,f,score,peak)
            checks.append([f,round(score,5),round(cv.absdiff(crop(s,a),crop(s,b)).mean(),4)])
            if j==24:
                old=cv.imread(f'out/v1351-film/3840/{s}/{f:04}.png')[y:y+h,x:x+w]
                cv.imwrite(str(dest/f'{s}.png'),np.hstack([old,a,b]))
            yield np.hstack([a,b])
    encode(dest/f'{s}.mp4',f'{2*w}x{h}',frames(),48)
    return checks

def reel():
    font='/System/Library/Fonts/Supplemental/Songti.ttc'
    for n,(s,(title,_,note)) in enumerate(shots.items(),1):
        bg=Image.new('RGB',(1920,1080),'#10201e')
        draw=ImageDraw.Draw(bg)
        for pos,label,size in [((42,28),f'{n:02}   {title}',40),((42,104),'V13.52  第一轮',28),((1000,104),'V13.52  资产修订',28),((42,993),note,28)]:
            draw.text(pos,label,font=ImageFont.truetype(font,size),fill='#f3e9d4')
        page=np.asarray(bg)[:,:,::-1].copy()
        for f in cfg['plan'][s]:
            for k,a in enumerate(pair(s,f)):
                im=crop(s,a)
                scale=min(952/im.shape[1],808/im.shape[0])
                im=cv.resize(im,None,fx=scale,fy=scale,interpolation=cv.INTER_CUBIC if scale>1 else cv.INTER_AREA)
                h,w=im.shape[:2]; x=k*960+(960-w)//2;y=562-h//2
                page[y:y+h,x:x+w]=im
            yield page

def finish():
    counts={root.name:audit(root)}
    if '--during-refit' in sys.argv:
        import time
        assert (source('16')/'started').is_file()
        while not (source('16')/'collected').exists():
            if Path('out/v1352-refit-watch/done').exists():
                raise RuntimeError('Refit stopped without collecting all frames')
            time.sleep(2)
    counts[source('16').name]=audit(source('16'))
    with ThreadPoolExecutor(2) as ex:
        scores=dict(zip(shots,ex.map(compare,shots)))
    encode(dest/'V13.52-assets.mp4','1920x1080',reel(),192)
    (dest/'checks.json').write_text(json.dumps(dict(hosts=counts,frames=scores),indent=2))
    html="""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>圆明园 · V13.52 资产复核</title>
<style>body{width:min(1150px,94%);margin:3vw auto;background:#10201e;color:#f3e9d4;font:17px/1.7 system-ui}video,img{width:100%;max-height:76vh;object-fit:contain;background:#0b1513}a,small{color:#aecfc1}section{border-top:1px solid #455854;margin-top:2em}button{font:inherit;padding:6px 12px;margin:3px;background:#23413b;color:#fff;border:none;cursor:pointer}</style>
<small>水法遗影 / V13.52 / 资产复核</small><h1>左：第一轮　右：资产修订</h1>
<p>每项 2 秒，24 帧/秒。上方汇编放大重点区域，下方各段保留完整的局部渲染窗口。点击三联图可查看原尺寸。</p>
<video id="film" controls playsinline loop src="V13.52-assets.mp4"></video>"""
    for i,(s,(title,_,note)) in enumerate(shots.items()):
        html+=f'<button onclick="film.currentTime={2*i};film.play()">{2*i:02}s · {title}</button>'
    for s,(title,_,note) in shots.items():
        fs=cfg['plan'][s]
        html+=f'<section><h2>{title}</h2><p>{fs[0]}–{fs[-1]} 帧。{note}</p><video controls playsinline loop muted preload="none" src="{s}.mp4"></video><p>第 {fs[24]} 帧：V13.51 正片源帧　/　V13.52 第一轮　/　资产修订</p><a href="{s}.png"><img src="{s}.png" alt="{title}三版同帧"></a></section>'
    (dest/'index.html').write_text(html+'</html>')
    print(counts)

if __name__=='__main__':
    if '--preview' in sys.argv:preview()
    else:finish()
