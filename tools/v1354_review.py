"""Review native still crops and synchronized full-frame and close motion."""
from pathlib import Path
import json,sys
import cv2 as cv
import numpy as np
from v1352_asset_review import encode
from v1352_compare import audit
current='v1355' if '--v1355' in sys.argv else 'v1354'
previous='v1354' if current=='v1355' else 'v1353'
motion=Path('out')/(current+'-motion')
def source(version):return Path('out')/{'v1353':'v1353-still','v1354':'v1354-refined','v1355':'v1355-final'}[version]
still=source(current)
old=source(previous)

out=Path('out')/(current+'-review')
out.mkdir(exist_ok=True)
def read(root,f,width):
    im=cv.imread(str(root/str(width)/'16'/f'{f:04}.png'))
    assert im.shape==(width*9//16,width,3)
    return im

def images():
    for f in (94,154,185):
        pair=[read(r,f,3840) for r in (old,still)]
        sheet=np.hstack([a[1100:1612,260:1028] for a in pair])
        assert cv.imwrite(str(out/f'{f}.png'),sheet)

def finish():
    assert (motion/'snapshot.json').read_bytes()==(still/'snapshot.json').read_bytes()
    counts={r.name:audit(r) for r in (still,motion)}
    def pairs():
        for f in range(144,192):
            a,b=[read(r,f,1280) for r in (Path('out')/(previous+'-motion'),motion)]
            yield np.vstack([np.hstack([cv.resize(v,(640,360),interpolation=cv.INTER_AREA) for v in (a,b)]),
                             cv.resize(np.hstack([v[329:545,28:412] for v in (a,b)]),(1280,360),interpolation=cv.INTER_CUBIC)])
    encode(out/'boat-AB.mp4','1280x720',pairs(),48)
    encode(out/'boat.mp4','1280x720',(read(motion,f,1280) for f in range(144,192)),48)
    html="""<!doctype html><meta charset="utf-8"><title>舟行福海 · V13.54</title>
    <style>body{max-width:1536px;margin:3% auto;padding:0 3%;background:#182523;color:#eee6d7;font:18px/1.6 system-ui}a{color:#8edbc6}video,img{width:100%;display:block;margin:1em auto}video{max-width:1280px}</style>
    <h1>舟行福海 · 船夫</h1>左 V13.53，右 V13.54。上排全景，下排放大。两秒无声循环，动态为 720p，静帧为 4K 原图裁切。
    <video controls autoplay muted loop playsinline src="boat-AB.mp4"></video><a href="boat.mp4">只看新版全景</a>"""
    if current=='v1355':html=html.replace('V13.54','V13.55').replace('V13.53','V13.54')
    for f in (94,154,185):
        html+=f'<h2>第 {f} 帧</h2><a href="../{old.name}/3840/16/{f:04}.png">原版 4K</a>　<a href="../{still.name}/3840/16/{f:04}.png">候选 4K</a><img src="{f}.png">'
    (out/'index.html').write_text(html)
    (out/'checks.json').write_text(json.dumps(dict(counts=counts,production=False,frames=[144,191],fps=24),indent=2))
    print(counts)
if __name__=='__main__':
    images()
    if '--stills' not in sys.argv:finish()
