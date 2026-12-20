"""Time-matched review. Old PNGs and new renders are shown without titles."""
from pathlib import Path
import json,sys
import numpy as np,cv2 as cv
from v1353 import frames,starts,still,motion,window,selected_hashes
from v1352_asset_review import encode
from v1352_compare import audit
out=Path('out/v1353-review')
out.mkdir(exist_ok=True)
src=json.loads(Path('out/v1352-film/assembly-source-map.json').read_text())
names={13:'穿廊 · 勤政親賢',91:'长春书屋 · 窗扇',16:'舟行福海 · 船夫',11:'万园之园 · 地表与灌木'}
boxes={13:(2670,640,1080,608),91:(0,340,1600,900),16:(300,1120,720,405),11:(1050,980,1920,1080)}
def base(s):return window if s==91 else still
def pair(s,f,animated=False):
    a=cv.imread(str(Path(src[str(s)])/f'{f:04}.png'))
    b=cv.imread(str((motion/'1280' if animated else base(s)/'3840')/str(s)/f'{f:04}.png'))
    assert a.shape==(2160,3840,3)
    assert b.shape==((720,1280,3) if animated else a.shape)
    return a,b
def scale(im,w):return cv.resize(im,(w,w*9//16),interpolation=cv.INTER_AREA)
def images():
    for s,fs in frames.items():
        for f in fs:
            if not (base(s)/'3840'/str(s)/f'{f:04}.png').exists():continue
            path=out/f'{s}-{f}.jpg'
            a,b=pair(s,f)
            x,y,w,h=boxes[s]
            roi=np.hstack([scale(im[y:y+h,x:x+w],720) for im in (a,b)])
            full=np.hstack([scale(im,720) for im in (a,b)])
            assert cv.imwrite(str(path),np.vstack([full,roi]),[1,97])
def video(dual):
    for s,start in starts.items():
        for f in range(start,start+48):
            if dual:
                a,b=pair(s,f,True)
                yield np.hstack([scale(a,960),scale(b,960)])
            else:yield cv.imread(str(motion/'1280'/str(s)/f'{f:04}.png'))
def continuity():
    root=motion/'1280'
    angles=[]
    for f in range(starts[91],starts[91]+48):
        data=json.loads((root/'91'/f'{f:04}.v1331.json').read_text())
        assert data['frame']==f and data['chair_offset']==[1.72,1.35,0]
        angles.append(data['window_angle_degrees'])
    assert angles[0]==0 and angles[-1]==51 and min(np.diff(angles))>=0
    errors=[]
    seeds={row['frame']:Path(row['source']) for row in json.loads(Path('out/v1351-film/seed-reuse.json').read_text()) if row['shot']==11}
    for f in range(starts[11],starts[11]+48):
        name=f'{f:04}.v1337.json'
        original=Path(src['11'])/f'{f:04}.png'
        seed=seeds.get(f,original)
        assert seed.read_bytes()==original.read_bytes()
        a,b=[json.loads((p/name).read_text()) for p in (seed.parent,root/'11')]
        assert a['pose']==b['pose'] and a['scene_time']==b['scene_time']==f
        errors.append(float(np.max(np.abs(np.array(a['matrix_world'])-b['matrix_world']))))
    assert max(errors)<.001
    return dict(window_degrees=angles,aerial_matrix_max_error=max(errors))
def finish():
    assert json.loads((motion/'snapshot.json').read_text())==selected_hashes()
    counts={p.name:audit(p) for p in (still,window,motion)}
    checks=continuity()
    encode(out/'V13.53-AB.mp4','1920x540',video(True),192)
    encode(out/'V13.53.mp4','1280x720',video(False),192)
    html="""<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V13.53 · 四镜复核</title><style>body{max-width:1440px;margin:3% auto;background:#142623;color:#f7eacb;font:18px/1.7 system-ui;padding:0 3%}a,button{color:#b8dfcf}img,video{display:block;width:100%;margin:1em 0}button{background:transparent;padding:.6em;margin:.25em;border:1px solid #777;cursor:pointer}</style><h1>V13.53 · 四镜复核</h1><p>左 V13.52，右候选。各两秒，24 fps，无声、无字幕。旧版由 4K 源帧缩小，新版动态为 720p，精细材质请看下方 4K 静帧。</p><video id="v" src="V13.53-AB.mp4" controls loop playsinline></video><a href="V13.53.mp4">只看新版</a>　"""
    for i,s in enumerate(frames):
        html+=f'<button onclick="v.currentTime={i*2};v.play()">{i*2} 秒 · {names[s]}</button>'
    for s,fs in frames.items():
        html+=f'<h2>{names[s]}</h2>'
        for f in fs:
            html+=f'<p>第 {f} 帧 · <a href="../../{src[str(s)]}/{f:04}.png">原图</a>　<a href="../{base(s).name}/3840/{s}/{f:04}.png">候选原图</a></p><img loading="lazy" src="{s}-{f}.jpg">'
    (out/'index.html').write_text(html)
    (out/'checks.json').write_text(json.dumps(dict(counts=counts,frames=frames,starts=starts,production=False,**checks),indent=2))
    print(counts)
if __name__=='__main__':
    images()
    if '--stills' not in sys.argv:finish()
