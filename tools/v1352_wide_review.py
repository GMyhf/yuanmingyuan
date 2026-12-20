"""Review complete shots and timed titles. Keep all comparison media outside film roots."""
import json,sys
from pathlib import Path
from functools import lru_cache
import numpy as np
import cv2 as cv
from PIL import Image,ImageDraw,ImageFont
from v1352_titles import title,labels,base,font
from v1352_wide import still,motion,keys,starts
from v1352_asset_review import encode,audit

repairs='--repairs' in sys.argv
previous=Path('out/v1352-wide-review')
out=Path('out/v1352-repair-review') if repairs else previous
fixed=(Path('out/v1352-repair'),Path('out/v1352-repair-motion'))
def source(s,w):
    return (fixed if repairs and s in (13,16) else (still,motion))[int(w!=3840)]

out.mkdir(exist_ok=True)
original=json.loads((base/'assembly-source-map.json').read_text())
keys={**keys,92:[45,90,124]}
starts={**starts,92:65}
cv.setNumThreads(3)

@lru_cache(None)
def overlay(s,new,w):
    im,x,y=title(s,new)
    # The left jamb slides across the first layout just before fade-out.
    if new and s==92:x,y=935,90
    scale=w/3840
    box=im.getbbox()
    assert x+box[2]<=3840 and y+box[3]<=2160
    im=im.crop((0,0,box[2]+2,box[3]+2))
    if w!=3840:im=im.resize(tuple(round(v*scale) for v in im.size),Image.Resampling.LANCZOS)
    a=np.asarray(im)
    return a[:,:,2::-1].astype('f'),a[:,:,3:4].astype('f')/255,round(x*scale),round(y*scale)

def frame(s,f,new,w):
    src=Path(original[str(s)]) if not new or s==92 else source(s,w)/str(w)/str(s)
    im=cv.imread(str(src/f'{f:04}.png'))
    want=w if new and s!=92 else 3840
    assert im is not None and im.shape==(want*9//16,want,3),(src,f)
    if w!=want:im=cv.resize(im,(w,w*9//16),interpolation=cv.INTER_AREA)
    alpha=max(0,min(1,(f-30)/15,(145-f)/20))
    if alpha:
        ink,mask,x,y=overlay(s,new,w)
        region=im[y:y+len(mask),x:x+mask.shape[1]]
        region[:]=region*(1-mask*alpha)+ink*mask*alpha
    return im

def images():
    for s in labels:
        for f in keys[s]:
            for k,new in [('a',False),('b',True)]:
                dst=out/f'{s}-{f}-{k}.png'
                if dst.exists() and not (s==92 and new):continue
                if new and s!=92 and not (source(s,3840)/'3840'/str(s)/f'{f:04}.png').exists():continue
                im=frame(s,f,new,3840)
                assert cv.imwrite(str(dst),im,[cv.IMWRITE_PNG_COMPRESSION,2])
                assert cv.imwrite(str(dst.with_suffix('.jpg')),cv.resize(im,(1280,720),interpolation=cv.INTER_AREA),[1,96])

def title_test():
    ink,mask,x,y=overlay(92,True,3840)
    rows=[]
    for f in range(31,145):
        im=cv.imread(str(Path(original['92'])/f'{f:04}.png'))
        rect=im[y:y+len(mask),x:x+mask.shape[1]]
        pixels=rect[(mask[:,:,0]>.9)&(ink[:,:,2]<100)]
        lum=cv.cvtColor(pixels.reshape(1,-1,3),cv.COLOR_BGR2GRAY)
        rows.append([f,int(lum.min()),int(np.median(lum))])
    (out/'title-background.json').write_text(json.dumps(rows))
    print('Darkest wall behind opaque title strokes',min(rows,key=lambda a:a[1]))

def board():
    for s in labels:
        for f in keys[s]:
            for k in 'ab':assert (out/f'{s}-{f}-{k}.png').is_file()
    html="""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>圆明园 · 全画幅审片</title>
<style>body{margin:4vw auto;width:min(1280px,94%);background:#10201e;color:#f3e9d4;font:17px/1.7 system-ui}h1,h2{font-family:Songti SC,serif}button,a,small{color:#bae0d1}button{background:#23413b;cursor:pointer;border:0;font:inherit;padding:.35em .7em;margin:3px}video,img{width:100%;display:block}section{border-top:1px solid #476861;margin:2em 0}figure{margin:0}article{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:1em 0} @media(max-width:700px){article{grid-template-columns:1fr}}</style>
<small>水法遗影　 /　 V13.52　 /　 综合审片</small><h1>完整画面与标题</h1>
<p>六段各两秒，24 帧/秒，无声。先看新版，再切换同帧对照。动态为 720p 预览，点击下方静帧查看 4K 原图。</p>
<video controls playsinline loop id="film" src="V13.52-wide.mp4"></video>
<button onclick="swap('V13.52-wide.mp4')">只看新版</button><button onclick="swap('V13.52-AB.mp4')">左旧右新</button>
<script>const v=document.querySelector('video');function swap(url){const t=v.currentTime;v.src=url;v.onloadedmetadata=()=>{v.currentTime=t;v.play();v.onloadedmetadata=null}}</script><p>"""
    for i,s in enumerate(labels):
        html+=f'<button onclick="v.currentTime={2*i};v.play()">{2*i:02}秒 · {labels[s][0]}</button>'
    if repairs:
        html+='</p><h2>两处修订 · 待视觉确认</h2><p>下方两张局部图左为上轮，右为本轮。<a href="V13.52-repairs.mp4">查看同帧放大动态（4 秒）</a>。上方综合视频与下方全图仍以 V13.51 为基准。</p>'
    else:html+='</p><h2>暂缓正片补渲 · 两处遗留问题</h2><p>左侧 V13.51，右侧 V13.52。点击图片查看对应全图。</p>'
    for s,f,x,y,w,h,caption in [(13,32,0,1320,540,390,'穿廊 · 第 32 帧 / 左侧草地白片'),(16,94,1510,830,540,390,'舟行福海 · 第 94 帧 / 门上空白匾额')]:
        parts=[cv.imread(str(out/f'{s}-{f}-{k}.png'))[y:y+h,x:x+w] for k in 'ab']
        if repairs:
            parts[0]=cv.imread(str(previous/f'{s}-{f}-b.png'))[y:y+h,x:x+w]
            caption=caption.replace('左侧草地白片','左侧地表').replace('门上空白匾额','门楼「鏡中閣」')
        assert cv.imwrite(str(out/f'issue{s}.png'),np.hstack(parts))
        html+=f'<figure><figcaption>{caption}</figcaption><a href="{s}-{f}-b.png"><img src="issue{s}.png" alt="{caption}"></a></figure>'
    for s in labels:
        html+=f'<section><h2>{labels[s][0]}</h2><p>动态取第 {starts[s]}–{starts[s]+47} 帧。静帧按正式时间线叠加标题。</p>'
        for f in keys[s]:
            html+='<article>'
            for k,version in [('a','V13.51'),('b','V13.52')]:
                name=f'{s}-{f}-{k}'
                html+=f'<figure><a href="{name}.png"><img loading="lazy" src="{name}.jpg" alt="{version} 第{f}帧">{version} · 第 {f} 帧</a></figure>'
            html+='</article>'
        html+='</section>'
    (out/'index.html').write_text(html+'</html>')

def repair_clips():
    rows=[]
    def frames():
        for s,x,y in [(13,0,440),(16,510,280)]:
            for f in range(starts[s],starts[s]+48):
                pair=[]
                counts=[]
                for root in (motion,fixed[1]):
                    im=cv.imread(str(root/'1280'/str(s)/f'{f:04}.png'))
                    assert im.shape==(720,1280,3)
                    pair.append(im[y:y+130,x:x+180])
                    # Bright neutral remnants in the lawn / inside the moving gate frame.
                    region=im[450:556,:110] if s==13 else im[356:366,580:621]
                    counts.append(int((region.min(2)>180).sum()))
                rows.append([s,f,*counts])
                yield cv.resize(np.hstack(pair),(1440,520),interpolation=cv.INTER_CUBIC)
    encode(out/'V13.52-repairs.mp4','1440x520',frames(),96)
    (out/'repair-check.json').write_text(json.dumps(dict(columns=['shot','frame','old_bright','new_bright'],rows=rows)))

def assemble():
    counts={d.name:audit(d) for d in (still,motion)}
    if repairs:
        counts.update({d.name:audit(d) for d in fixed})
        assert (fixed[0]/'snapshot.json').read_bytes()==(fixed[1]/'snapshot.json').read_bytes()
    images()
    assert (still/'snapshot.json').read_bytes()==(motion/'snapshot.json').read_bytes()
    fontface=ImageFont.truetype(font,36)
    def frames(compare):
        for s,(text,_) in labels.items():
            plate=Image.new('RGB',(1920,720),'#10201e')
            draw=ImageDraw.Draw(plate)
            for x,tag in [(32,'V13.51'),(992,'V13.52')]:
                draw.text((x,20),tag+'   /   '+text,font=fontface,fill='#f3e9d4')
            bg=np.asarray(plate)[:,:,::-1].copy()
            for f in range(starts[s],starts[s]+48):
                b=frame(s,f,True,1280)
                if not compare:yield b;continue
                a=frame(s,f,False,1280)
                bg[90:630]=cv.resize(np.hstack([a,b]),(1920,540),interpolation=cv.INTER_AREA)
                yield bg
    encode(out/'V13.52-wide.mp4','1280x720',frames(False),288)
    encode(out/'V13.52-AB.mp4','1920x720',frames(True),288)
    if repairs:repair_clips()
    board()
    (out/'validation.json').write_text(json.dumps(dict(hosts=counts,still_frames=keys,
        motion_starts=starts,frames_per_shot=48,preview_frames=288,visual_approval=False,
        title92_xy=[935,90],title16_xy=[3210,1730],reuse=[92]),indent=2))
    print(counts)

if __name__=='__main__':
    if '--stills' in sys.argv:images();title_test()
    else:assemble()
