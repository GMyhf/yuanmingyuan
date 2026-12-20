"""Review only: decode the delivered master and match candidate title timing."""
from pathlib import Path
import hashlib,json
import cv2 as cv,numpy as np
from PIL import Image,ImageDraw,ImageFont
from v1352_titles import title, font
from v1352_asset_review import encode
out=Path('out/v1355-gate')
out.mkdir(exist_ok=True)
film=Path('out/v1352-film')
movie=film/'yuanmingyuan-v1352-4k.mp4'
spec={13:(756,70,'v1353-still','v1353-motion',(32,94,168)),91:(966,6,'v1353-window','v1353-motion',(6,32,64)),16:(1386,144,'v1355-final','v1355-motion',(94,154,185))}
def sha(p):
    h=hashlib.sha256()
    with p.open('rb') as f:
        for block in iter(lambda:f.read(2**20),b''):h.update(block)
    return h.hexdigest()
def overlay(s):
    if s!=91:return title(s,True)
    im=Image.new('RGBA',(1400,300))
    d=ImageDraw.Draw(im);d.rectangle((0,48,12,231),fill='#b64729')
    for pos,t,size in [((54,6),'长春书屋',102),((60,168),'九州清晏 · 室内陈设为艺术推演',48)]:
        d.text(pos,t,font=ImageFont.truetype(font,size),fill='#fff2d5',stroke_width=2,stroke_fill='#34281e')
    return im,182,1730
def titles(a,s,f):
    alpha=max(0,min(1,(f-30)/15,(145-f)/20))
    if alpha:
        im,x,y=overlays[s];scale=a.shape[1]/3840
        img=np.array(im);mask=img[:,:,3:4].astype('f')*(alpha/255)
        rgba=np.dstack([img[:,:,2::-1]*mask,mask])
        rgba=cv.resize(rgba,None,fx=scale,fy=scale,interpolation=cv.INTER_AREA)
        x,y=round(x*scale),round(y*scale)
        roi=a[y:y+rgba.shape[0],x:x+rgba.shape[1]]
        rgba=rgba[:,:roi.shape[1]]
        roi[:]=roi*(1-rgba[:,:,3:])+rgba[:,:,:3]
    return a
overlays={s:overlay(s) for s in spec}
def small(a,w):return cv.resize(a,(w,w*9//16),interpolation=cv.INTER_AREA)
def review():
    assert sha(movie)==json.loads((film/'validation.json').read_text())['movie_sha256']
    cap=cv.VideoCapture(str(movie),cv.CAP_FFMPEG,[cv.CAP_PROP_HW_ACCELERATION,cv.VIDEO_ACCELERATION_NONE])
    assert cap.get(7)==2220 and cap.get(5)==24
    results={}
    for s,(offset,start,still,motion,keys) in spec.items():
        r,m=[Path('out')/v for v in (still,motion)]
        hashes=json.loads((m/'snapshot.json').read_text())
        matches={k:h for k,h in json.loads((r/'snapshot.json').read_text()).items() if k.startswith(f'code/{s}/') or k=='camera.json'}
        assert matches and all(sha(r/k)==sha(m/k)==hashes[k]==h for k,h in matches.items())
        stills={};changes=[];last=None
        for f in sorted(set(keys)|set(range(start,start+48))):
            if cap.get(1)!=offset+f:assert cap.set(1,offset+f)
            ok,a=cap.read();assert ok and cap.get(1)==offset+f+1
            if f in keys:
                p=r/'3840'/str(s)/f'{f:04}.png'
                b=cv.imread(str(p));assert b.shape==a.shape==(2160,3840,3)
                stills[str(p)]=sha(p)
                src=Path(json.loads((film/'assembly-source-map.json').read_text())[str(s)])/p.name
                x,y,w,h={13:(2490,585,1300,730),91:(0,210,1850,1040),16:(260,1100,768,512)}[s]
                crop=np.hstack([v[y:y+h,x:x+w] for v in (cv.imread(str(src)),b)])
                cv.imwrite(str(out/f'{s}-{f}.png'),crop)
                cv.imwrite(str(out/f'{s}-{f}.jpg'),np.hstack([small(v,960) for v in (a,titles(b,s,f))]),[1,96])
            if start<=f<start+48:
                b=cv.imread(str(m/'1280'/str(s)/f'{f:04}.png'))
                assert b.shape==(720,1280,3)
                if last is not None:changes.append(float(cv.absdiff(last,b).mean()))
                last=b.copy()
                yield np.hstack([small(v,960) for v in (a,titles(b,s,f))])
        results[s]=dict(stills=stills,frames=48,peak_frame=start+1+int(np.argmax(changes)),mad=[min(changes),float(np.median(changes)),max(changes)])
        print(s,results[s]['mad'],flush=True)
    cap.release()
    (out/'checks.json').write_text(json.dumps(results,indent=2))
if __name__=='__main__':encode(out/'review.mp4','1920x540',review(),144)
