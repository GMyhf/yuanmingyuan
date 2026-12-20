"""Compare title placement and the two actual aerial edits using existing images only."""
from PIL import Image,ImageDraw,ImageFont
import cv2 as c,numpy as np
from pathlib import Path
base=Path('out/v1351-film')
font='/System/Library/Fonts/Supplemental/Songti.ttc'
labels={8:('海晏堂','十二生肖 · 喷水报时演绎'),17:('十二辰','兽首喷泉 · 造型推演'),
        13:('穿廊','勤政亲贤'),92:('案上春秋','书卷与笔墨 · 陈设示意'),
        16:('舟行福海','隔水望蓬岛'),4:('蓬岛瑶台','湖中三岛')}

def title(s,new):
    new=new and s in (92,16)
    label,note=labels[s]
    dark=s==92 and new
    ink='#392719' if dark else '#fff2d5'
    im=Image.new('RGBA',(840,300));d=ImageDraw.Draw(im)
    d.rectangle((0,48,12,231),fill='#b64729')
    for pos,t,size in [((54,6),label,102),((60,168),note,48)]:
        d.text(pos,t,font=ImageFont.truetype(font,size),fill=ink,stroke_width=1 if dark else 2,stroke_fill=ink if dark else '#34281e')
    x,y=((182,110) if dark else (3210,1730)) if new else (182,1730)
    return im,x,y

def pairs(s):
    overlays=[title(s,k) for k in (False,True)]
    for f in range(65,113):
        with Image.open(base/'3840'/str(s)/f'{f:04}.png') as src:
            row=[]
            for im,x,y in overlays:
                b=src.convert('RGB');b.paste(im,(x,y),im)
                row.append(np.asarray(b.resize((960,540),Image.Resampling.LANCZOS))[:,:,::-1])
            pair=np.hstack(row)
            if f==90:c.imwrite(str(out/f'title{s}.jpg'),pair,[1,97])
            yield pair


def transitions(start):
    cap=c.VideoCapture(str(base/'yuanmingyuan-v1351-4k.mp4'),c.CAP_FFMPEG,[c.CAP_PROP_HW_ACCELERATION,c.VIDEO_ACCELERATION_NONE]);cap.set(1,start-24)
    for i in range(48):
        ok,a=cap.read();assert ok
        a=c.resize(a,(960,540),interpolation=c.INTER_AREA)
        b=a.astype('f')
        # Preserve original cuts and cadence. Test continuity of glaze and water colours.
        shot=(4 if i<24 else 5) if start==1806 else (5 if i<24 else 11)
        if shot==5:
            b=(b-125)*1.065+119
            b*=np.array([1.04,1,.982],'f')
        elif shot==11:
            b*=np.array([1.025,1.055,1.08],'f')
        yield np.hstack([a,np.clip(b,0,255).astype('uint8')])
    cap.release()
if __name__=='__main__':
    from v1352_finish import movie,out
    for s in [16,92]:movie(f'title{s}',1920,540,pairs(s))
    for i in (1806,2016):movie('cut'+str(i),1920,540,transitions(i))
