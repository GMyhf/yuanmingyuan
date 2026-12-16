"""Run on Studio: uv run --with pillow --with numpy python tools/v6_compare.py"""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import numpy as np
import subprocess as sp
import sys

root=Path('out/v6-test')
shots=[(8,126,'海晏堂','水柱落点与石雕明暗'),(13,88,'穿廊','梁枋纹饰与廊下光影'),(4,88,'福海 · 蓬岛瑶台','树冠色差与远岸雾气')]
font='/System/Library/Fonts/STHeiti Light.ttc'
from functools import lru_cache
@lru_cache(None)
def face(size):
    return ImageFont.truetype(font,size)

def label(draw,pos,text,size,color):
    draw.text(pos,text,font=face(size),fill=color,anchor='lm')

def frame(s,i):
    im=Image.open(root/f'1280/{s}/{i:04}.png').convert('RGB')
    if s==4:
        # A soft graduated black point keeps the haze without washing out the shore.
        y=np.linspace(0,1,720)[:,None,None]
        black=30+76*np.exp(-y*4.1)
        rgb=np.asarray(im,dtype='f')
        rgb=(rgb-black)*235/(235-black)
        im=Image.fromarray(np.clip(rgb,0,255).astype('uint8'))
    return im

def pair(s,i,title,detail):
    im=Image.new('RGB',(2560,816),'#101e22')
    d=ImageDraw.Draw(im)
    for x,version,pic in [(0,'V5',Image.open(f'out/v6-ref/{s}/{i:04}.png')),(1280,'V6',frame(s,i))]:
        assert pic.size==(1280,720)
        im.paste(pic,(x,96))
        label(d,(x+36,48),version,36,'#e7bd78' if x else '#abbfc0')
        label(d,(x+140,48),title,34,'#fffbed')
        label(d,(x+665,48),detail,27,'#b6c8c8')
        label(d,(x+1130,48),f'F {i:03}',24,'#e7bd78')
    return im

def encoder(name,size):
    return sp.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-s',size,'-pix_fmt','rgb24','-r','24','-i','-','-c:v','libx264','-threads','5','-preset','fast','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(root/name)],stdin=sp.PIPE)

if __name__=='__main__' and '--dashuifa' in sys.argv:
    args=('大水法','中央石龛与鹿犬群雕')
    pair(9,240,*args).save(root/'dashuifa-comparison.jpg',quality=96,subsampling=0)
    a=encoder('dashuifa-V5-V6.mp4','2560x816')
    b=encoder('dashuifa-V6.mp4','1280x720')
    for i in range(222,258):
        im=pair(9,i,*args)
        pixels=im.tobytes()
        for _ in range(25 if i in (222,257) else 1):
            a.stdin.write(pixels)
        b.stdin.write(im.crop((1280,96,2560,816)).tobytes())
    for p in (a,b):
        p.stdin.close()
        if p.wait(): raise RuntimeError('encode failed')
    sys.exit()

if __name__=='__main__':
    sheet=Image.new('RGB',(2560,2448))
    for k,(s,i,t,d) in enumerate(shots):
        sheet.paste(pair(s,i,t,d),(0,816*k))
    sheet.save(root/'comparison.jpg',quality=96,subsampling=0)
    if '--still' in sys.argv: sys.exit()
    a=encoder('V5-V6.mp4','2560x816')
    b=encoder('V6.mp4','1280x720')
    for s,i,t,d in shots:
        print('Encoding',t,flush=True)
        for f in range(i,i+36):
            if '--follow' in sys.argv:
                import time
                for _ in range(90):
                    if (root/f'1280/{s}/{f:04}.png').exists(): break
                    time.sleep(2)
            pic=pair(s,f,t,d)
            pixels=pic.tobytes()
            if f==i:
                for _ in range(24): a.stdin.write(pixels)
            a.stdin.write(pixels)
            b.stdin.write(pic.crop((1280,96,2560,816)).tobytes())
            if f==i+35:
                for _ in range(24): a.stdin.write(pixels)
    for proc in (a,b):
        proc.stdin.close()
        if proc.wait(): raise RuntimeError('encode failed')
