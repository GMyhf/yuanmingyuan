"""Compare identical frame numbers; show normal speed first, then half speed."""
from pathlib import Path
import json
import cv2 as cv
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from v1352_asset_review import encode,audit
from v1352_cast import sources

root=Path('out/v1352-cast-final')
dest=Path('out/v1352-cast-review')
dest.mkdir(exist_ok=True)
shots={'13':('穿廊 · 肩线与袍摆',218,214,336,264,156),
       '16':('舟行福海 · 侧脸与握篙',304,288,660,766,168)}
cfg=json.loads((root/'plan.json').read_text())

def pair(s,f):
    _,x,y,w,h,_=shots[s]
    a,b=[cv.imread(str(d/'3840'/s/f'{f:04}.png')) for d in (sources[s],root)]
    assert a.shape==b.shape and b.std()>10
    _,score,_,peak=cv.minMaxLoc(cv.matchTemplate(a[:180,:320],b[4:176,4:316],cv.TM_CCOEFF_NORMED))
    assert peak==(4,4) and score>.97,(s,f,score,peak)
    return np.hstack([im[y:y+h,x:x+w] for im in (a,b)])

def feet():
    for f in cfg['plan']['13']:
        a,b=[json.loads((d/'3840/13'/f'{f:04}.actor.json').read_text())['feet'] for d in (sources['13'],root)]
        assert len(a)==len(b)==4
        for u,v in zip(a,b):
            assert all(u[k]==v[k] for k in ('actor','side','stance'))
            assert np.allclose(u['sole_center_local'],v['sole_center_local'],rtol=0,atol=1e-6)

def reel():
    font='/System/Library/Fonts/Supplemental/Songti.ttc'
    for speed in (1,2):
        for s,(label,x,y,w,h,rep) in shots.items():
            plate=Image.new('RGB',(1920,1080),'#10201e')
            draw=ImageDraw.Draw(plate)
            for loc,txt,size in [((48,25),label,42),((48,105),'上一轮',30),((1008,105),'人物修订',30),
                                ((1650,35),'原速' if speed==1 else '半速回看',32),
                                ((48,995),f'V13.52   /   镜头 {s}   /   原生 4K 局部放大',26)]:
                draw.text(loc,txt,font=ImageFont.truetype(font,size),fill='#f3e9d4')
            page=np.asarray(plate)[:,:,::-1].copy()
            scale=min(944/w,800/h)
            for f in cfg['plan'][s]:
                ab=pair(s,f)
                if speed==1 and f==rep:cv.imwrite(str(dest/f'{s}.png'),ab)
                for i,a in enumerate(np.hsplit(ab,2)):
                    v=cv.resize(a,None,fx=scale,fy=scale,interpolation=cv.INTER_CUBIC)
                    top=562-len(v)//2;left=960*i+(960-v.shape[1])//2
                    page[top:top+v.shape[0],left:left+v.shape[1]]=v
                for _ in range(speed):yield page

if __name__=='__main__':
    counts={p.name:audit(p) for p in (Path('out/v1352-cast'),root)}
    feet()
    grip=json.loads((root/'grip.json').read_text())
    assert [r[0] for r in grip]==cfg['plan']['16']
    encode(dest/'V13.52-people.mp4','1920x1080',reel(),288)
    (dest/'checks.json').write_text(json.dumps(dict(counts=counts,feet_matched=48,
        grip_frames=len(grip),min_vertex_clearance_m=min(r[1] for r in grip),
        max_radius_change_m=max(r[2] for r in grip),max_pole_error_m=max(r[3] for r in grip),
        sources={k:str(v) for k,v in sources.items()},candidate=str(root),visual_approval=False),indent=2))
    print(counts)
