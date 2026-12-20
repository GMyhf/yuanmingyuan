"""Independent delivery review. Decode the actual MP4, including all cut boundaries."""
from pathlib import Path
import json, subprocess as sp, sys, time
import cv2 as cv
import numpy as np

root=Path('out/v1362-full')
out=Path('out/v1362-review')
movie=root/'yuanmingyuan-v1362-4k.mp4'
old=Path('out/v1355-film/yuanmingyuan-v1355-4k.mp4')
shots={90:0,9:144,8:336,17:546,13:756,91:966,92:1176,16:1386,4:1596,5:1806,11:2016}
cuts=list(shots.values())[1:]
regions={13:(2496,0,1344,1792),16:(128,896,1152,1024)}
anchors={13:[12,32,59,105,156,195],16:[18,94,144,154,185,191]}

def save(name,a):
    assert cv.imwrite(str(out/name),a,[cv.IMWRITE_JPEG_QUALITY,95])

def resize(a,w):
    return cv.resize(a,(w,round(a.shape[0]*w/a.shape[1])),interpolation=cv.INTER_AREA)

def sheet(rows,name,w):
    save(name,np.vstack([np.hstack([resize(a,w) for a in row]) for row in rows]))

def review():
    assert (root/'finish.done').exists()
    out.mkdir(exist_ok=True)
    indices={t+f for t in shots.values() for f in [18,68,120] if t+f<2220}
    indices.update(i for c in cuts for i in (c-1,c))
    indices.update([0,107,143,2183,2200,2219])
    indices.update(shots[s]+f for s in anchors for f in anchors[s])
    cap=cv.VideoCapture(str(movie))
    small={}; changes=[]; prev=None
    for i in range(2220):
        ok,a=cap.read()
        assert ok and a.shape==(2160,3840,3),i
        if i in indices:
            small[i]=resize(a,480)
            save(f'{i}.jpg',resize(a,1440))
        gray=cv.cvtColor(resize(a,320),cv.COLOR_BGR2GRAY)
        if prev is not None:changes.append([i,round(float(cv.absdiff(gray,prev).mean()),3)])
        prev=gray
    assert not cap.read()[0]
    cap.release()
    for j in [0,6]:
        sheet([[small[t+f] for f in [18,68,120]] for t in list(shots.values())[j:j+6]],f'board{j}.jpg',384)
    sheet([[small[i] for i in [c-1,c]] for c in cuts], 'cuts.jpg',320)
    sheet([[small[i] for i in [0,107,143]],[small[i] for i in [2183,2200,2219]]],'ends.jpg',384)
    (out/'delta.json').write_text(json.dumps(changes))
    for s,t in [(13,756),(16,1386)]:
        x,y,w,h=regions[s]
        rows=[]
        for f in anchors[s]:
            pair=[]
            for path in (old,movie):
                cmd=['ffmpeg','-v','error','-ss',str((t+f)/24),'-i',str(path),'-frames:v','1','-vf',f'crop={w}:{h}:{x}:{y}','-pix_fmt','bgr24','-f','rawvideo','-']
                pair.append(np.frombuffer(sp.check_output(cmd),np.uint8).reshape(h,w,3))
            if f in (32,154,195):save(f'pair-{s}-{f}.jpg',np.hstack(pair))
            rows.append(pair)
        sheet(rows,f'{s}.jpg',300)
        dest=out/f'{s}.mp4'
        sp.run(['ffmpeg','-y','-v','error','-ss',str(t/24),'-i',str(old),'-ss',str(t/24),'-i',str(movie),
                '-filter_complex','[0:v]scale=1280:720[a];[1:v]scale=1280:720[b];[a][b]vstack[v]',
                '-map','[v]','-frames:v','210','-an','-c:v','libx264','-preset','fast','-crf','15','-movflags','+faststart',str(dest)],check=True)
        count=sp.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=nb_read_frames','-of','csv=p=0',str(dest)])
        assert int(count)==210
    html="""<!doctype html><meta charset="utf-8"><title>V13.62 · 全片复审</title>
    <style>body{background:#132525;color:#f6efdc;font:18px/1.7 system-ui;margin:4vw auto;max-width:1120px}img,video{width:100%}a{color:#b3dec7}</style>
    <h1>水法遗影 · V13.62</h1>
    <video controls preload="metadata" src="../v1362-full/yuanmingyuan-v1362-4k.mp4"></video>
    <p><a href="../v1362-full/validation.json">技术验收记录</a>　<a href="delta.json">相邻帧亮度差</a></p>"""
    for s,n in [(13,'穿廊'),(16,'舟行福海')]:
        html+=f'<h2>{n}</h2><p>上 V13.55 · 下 V13.62　全镜头同步对照，8.75 秒</p><video controls loop muted preload="none" src="{s}.mp4"></video><p>左旧右新 · 同帧局部</p><img src="{s}.jpg">'
    for name,title in [('board0','全片抽帧 · 上'),('board6','全片抽帧 · 下'),('cuts','各镜切换前后'),('ends','开场与淡出')]:
        html+=f'<h2>{title}</h2><img src="{name}.jpg">'
    (out/'index.html').write_text(html)
    (out/'ready').touch()

if __name__=='__main__':
    if '--wait' in sys.argv:
        while not (root/'finish.done').exists():
            if '执行异常' in (root/'status.html').read_text():sys.exit('Production interrupted')
            time.sleep(10)
    review()
