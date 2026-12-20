"""One local review page, plus a 20-second silent comparison reel."""
from pathlib import Path
import cv2 as cv,numpy as np,subprocess as sp,json
from PIL import Image,ImageDraw,ImageFont
r=Path('out/v1352-review')
items=[
('13-detail','穿廊 · 袍摆','第 150–197 帧。迈步带动袍摆与饰带，限制裤腿越出。四只脚的支撑状态和鞋底中心逐帧与旧版一致。','13-156.png'),
('4-detail','蓬岛瑶台 · 树下铺地','第 60–107 帧。移除同一导出网格的十个树下平面实例。局部可见树影和铺地，需在整镜确认其他位置。','4-84.png'),
('look13','穿廊 · 近树','第 20–67 帧。根部加宽、树干略弯。细枝仍偏稀，局部改善有限。','look13.png'),
('look8','海晏堂 · 草地','第 96–143 帧。草丛高度与密度分区变化，露出较多底层草色。','look8.png'),
('look17','十二辰 · 蛇口','第 102–149 帧。水柱收细，增加透射与截面变化。仍为连续水柱。','look17.png'),
('look16','舟行福海 · 重心','第 144–191 帧。撑篙时增加腰背前倾与下压，沿用原握点和竹篙路径。','look16.png'),
('title92','案上春秋 · 标题','原片源图试排。标题移到左上方墙面，改用深色字，避开卷轴和印章。','title92.jpg'),
('title16','舟行福海 · 标题','原片源图试排。标题移到右下水面，避开船夫和竹篙。','title16.jpg'),
('cut1806','蓬岛 → 方壶 · 色调','切点 75.25 秒。仅比较原片调色，未合入铺地修复。','c1.jpg'),
('cut2016','方壶 → 万园 · 色调','切点 84 秒。调色不能消除连续俯拍的重复感，建议保留原剪辑。','c2.jpg')]
font='/System/Library/Fonts/Supplemental/Songti.ttc'
def reel():
 for k,(name,title,note,pic) in enumerate(items):
    src=cv.VideoCapture(str(r/(name+'.mp4')),cv.CAP_FFMPEG,[cv.CAP_PROP_HW_ACCELERATION,cv.VIDEO_ACCELERATION_NONE])
    plate=Image.new('RGB',(1920,1080),'#10201e');d=ImageDraw.Draw(plate)
    for pos,label,size in [((52,25),f'{k+1:02}   {title}',40),((52,106),'原版  V13.51',26),((1012,106),'候选  V13.52',26),((52,987),note,25)]:
        d.text(pos,label,font=ImageFont.truetype(font,size),fill='#f3e9d4')
    bg=np.asarray(plate)[:,:,::-1].copy()
    for j in range(48):
        ok,im=src.read();assert ok
        a,b=np.hsplit(im,2);h,w=a.shape[:2];scale=min(952/w,790/h)
        for i,part in enumerate((a,b)):
            view=cv.resize(part,None,fx=scale,fy=scale,interpolation=cv.INTER_AREA if scale<1 else cv.INTER_CUBIC)
            hh,ww=view.shape[:2];x=i*960+(960-ww)//2;y=560-hh//2
            bg[y:y+hh,x:x+ww]=view
        yield bg
    assert not src.read()[0];src.release()
dest=r/'V13.52-review.mp4'
with sp.Popen(['ffmpeg','-nostdin','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s','1920x1080','-r','24','-i','-','-an','-c:v','libx264','-preset','veryfast','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],stdin=sp.PIPE) as p:
    for im in reel():p.stdin.write(im.tobytes())
assert p.returncode==0
sp.run(['ffmpeg','-v','error','-xerror','-i',str(dest),'-f','null','-'],check=True)
v=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(dest)]))['streams'][0]
assert v['nb_frames']=='480' and float(v['duration'])==20 and v['avg_frame_rate']=='24/1'
html='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>圆明园 · V13.52 视觉审查</title><style>body{width:min(1120px,92%);margin:4vw auto;background:#10201e;color:#f5eedf;font:17px/1.75 system-ui}video{width:100%;max-height:76vh;background:#091110}a,small{color:#aecfc1}section{border-top:1px solid #455854;margin-top:2em}button{font:inherit;padding:6px 12px;margin:3px;background:#23413b;color:#fff;border:none;cursor:pointer}</style><small>水法遗影 / V13.52 / 局部审查</small><h1>左侧原版，右侧候选</h1><p>前六段为原生 4K 像素局部渲染，后四段为字幕和色调试排。每段 2 秒，24 fps，无声。局部结果不用于替换正式源帧。</p><video id="film" controls playsinline src="V13.52-review.mp4"></video>'''
for i,(_,title,_,_) in enumerate(items):html+=f'<button onclick="film.currentTime={i*2};film.play()">{i*2:02}s · {title}</button>'
for name,title,note,pic in items:
    assert (r/pic).is_file()
    html+=f'<section><h2>{title}</h2><p>{note}</p><video controls playsinline loop muted preload="none" poster="{pic}" src="{name}.mp4"></video><p><a href="{pic}">查看静帧</a>　<a href="{name}.mp4">打开原对照视频</a></p></section>'
(r/'index.html').write_text(html+'</html>')
