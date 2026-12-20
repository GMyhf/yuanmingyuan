"""CPU-only six-item gate against decoded delivery and matched native crops."""
from pathlib import Path
import json,subprocess as sp,hashlib
import numpy as np
from PIL import Image
out=Path('out/v1361-review')
out.mkdir(exist_ok=True)
root=Path('out/v1355-film')
def film(v):return f'out/v{v}-film/yuanmingyuan-v{v}-4k.mp4'
shots={8:336,17:546,13:756,91:966,16:1386,5:1806,11:2016}
regions={8:{'front':(850,1920,1950,200),'right':(3500,1300,320,300)},5:{'roof':(1400,1000,1000,450),'trees':(350,450,900,650),'shore':(2300,1400,900,350)}}
def scan():
    assert hashlib.sha256(Path(film(1355)).read_bytes()).hexdigest()==json.loads((root/'validation.json').read_text())['movie_sha256']
    results={}
    for s,boxes in regions.items():
        for v in [1330,1355]:
            stats={k:[] for k in boxes}
            cmd=['ffmpeg','-v','error','-ss',str(shots[s]/24),'-i',film(v),'-an','-frames:v','210','-vf','extractplanes=y','-pix_fmt','gray','-f','rawvideo','-']
            with sp.Popen(cmd,stdout=sp.PIPE) as p:
                prev=[]
                for f in range(210):
                    a=np.frombuffer(p.stdout.read(3840*2160),np.uint8).reshape(2160,3840)
                    prev.append(a)
                    if len(prev)<3:continue
                    for k,(x,y,w,h) in boxes.items():
                        l,m,r=[z[y:y+h,x:x+w] for z in prev]
                        delta=m.astype('i2')-np.maximum(l,r)
                        j,i=np.unravel_index(delta.argmax(),delta.shape)
                        stats[k].append([f-1,int((delta>=48).sum()),int(delta[j,i]),int(x+i),int(y+j)])
                    prev.pop(0)
            assert p.returncode==0
            for k,rows in stats.items():
                a=np.array(rows)
                report=dict(mean=round(a[:,1].mean(),2),peak=max(rows,key=lambda z:z[1]),brightest=max(rows,key=lambda z:z[2]),rows=rows)
                print(v,k,report['mean'],report['peak'],report['brightest'],flush=True)
                results[f'{v}-{k}']=report
    (out/'transients.json').write_text(json.dumps(results))

def isolate():
    results={}
    for s,boxes in regions.items():
        for v in [1330,1355]:
            stats={k:[] for k in boxes}
            peaks={}
            cmd=['ffmpeg','-v','error','-ss',str(shots[s]/24),'-i',film(v),'-an','-frames:v','210','-vf','extractplanes=y','-pix_fmt','gray','-f','rawvideo','-']
            with sp.Popen(cmd,stdout=sp.PIPE) as p:
                prev=[]
                for f in range(210):
                    a=np.frombuffer(p.stdout.read(3840*2160),np.uint8).reshape(2160,3840)
                    prev.append(a)
                    if len(prev)<3:continue
                    for k,(x,y,w,h) in boxes.items():
                        l,m,r=[z[y:y+h,x:x+w] for z in prev]
                        near=np.maximum(l,r)
                        for axis in [0,1]:
                            for d in [1,2,3]:
                                near=np.maximum.reduce([near,np.roll(near,d,axis),np.roll(near,-d,axis)])
                        delta=m.astype('i2')-near
                        delta[:6]=delta[-6:]=0
                        delta[:,:6]=delta[:,-6:]=0
                        j,i=np.unravel_index(delta.argmax(),delta.shape)
                        row=[f-1,int((delta>=48).sum()),int(delta[j,i]),int(x+i),int(y+j)]
                        stats[k].append(row)
                        if k not in peaks or row[2]>peaks[k][0]:
                            xx,yy=max(0,min(3840-256,x+i-128)),max(0,min(2160-160,y+j-80))
                            peaks[k]=(row[2],np.hstack([z[yy:yy+160,xx:xx+256] for z in prev]))
                    prev.pop(0)
            assert p.returncode==0
            for k,rows in stats.items():
                a=np.array(rows)
                rep=dict(count=int(a[:,1].sum()),frames=int((a[:,1]>0).sum()),brightest=max(rows,key=lambda z:z[2]),rows=rows)
                print(v,k,rep['count'],rep['frames'],rep['brightest'],flush=True)
                results[f'{v}-{k}']=rep
                Image.fromarray(peaks[k][1]).save(out/f'{v}-{k}.png')
    (out/'isolated.json').write_text(json.dumps(results))

sources=json.loads((root/'assembly-source-map.json').read_text())
def original(s,f):
    with Image.open(Path(sources[str(s)])/f'{f:04}.png') as a:
        assert a.size==(3840,2160)
        return a.convert('RGB')

def compare(s,version,start,keys):
    r=Path('out')/version
    plan=json.loads((r/'plan.json').read_text())
    assert (r/'collected').exists()
    x,y,w,h=plan['boxes'][str(s)]
    frames=plan['plan'][str(s)]
    assert frames==list(range(start,start+48))
    dest=out/f'{s}.mp4'
    cmd=['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{2*w}x{h}','-r','24','-i','-','-an','-c:v','libx264','-crf','14','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)]
    with sp.Popen(cmd,stdin=sp.PIPE) as p:
        for f in frames:
            a=original(s,f)
            with Image.open(r/f'3840/{s}/{f:04}.png') as b:
                assert b.size==(w,h)
                pair=Image.new('RGB',(2*w,h))
                pair.paste(a.crop((x,y,x+w,y+h)))
                pair.paste(b,(w,0))
                p.stdin.write(pair.tobytes())
                if f in keys:
                    pair.resize((1200,round(600*h/w))).save(out/f'{s}-{f}.jpg',quality=95)
                    a.paste(b,(x,y))
                    a.resize((1280,720)).save(out/f'context-{s}-{f}.jpg',quality=94)
    assert p.returncode==0
    info=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(dest)]))['streams']
    assert len(info)==1 and info[0]['nb_read_frames']=='48'
    assert info[0]['avg_frame_rate']=='24/1' and float(info[0]['duration'])==2
    print(dest,'48 frames OK',flush=True)

def pairs():
    compare(13,'v1359-flare',12,[13,32,55])
    compare(16,'v1360-final',144,[144,154,191])

items=[
    (8,'海晏堂','保留','蛇口水流先略抬再落，弧度仍浅。草地边缘有灌木，远处仍平整。最明显的瞬时亮点在落水和树缘，未定位到足以重渲的路面闪烁。',[441,651]),
    (13,'穿廊','建议补渲','新树的分叉、树冠和根部比直杆自然，匾额仍可辨。树皮略平，远处两人姿态仍僵，本次只采纳树木改动。',[938]),
    (91,'长春书屋','通过，保留','窗扇打开后，画面右侧的椅子没有遮挡墙画。',[984,1071,1148]),
    (16,'舟行福海','建议补渲','船夫的帽纹、发辫、衣摆和握篙细节改善，抽查未见明显腿部穿插。手和前臂仍显僵硬。',[1568]),
    (5,'方壶胜境','保留','屋顶窗口的单帧亮点减少，树丛和岸边窗口均未检出。不能据此排除其他位置或持续多帧的闪烁。',[1911]),
    (11,'万园之园','保留，仍有不足','俯瞰时树群重复、院落规整，仍有沙盘感。按约定结束片尾试样。',[2121])]

def page():
    for s,f,box in [(8,120,(2850,880,3840,1880)),(17,126,(1540,380,2820,1400)),(13,195,(1500,790,2340,1330))]:
        original(s,f).crop(box).save(out/f'detail-{s}.jpg',quality=96)
    stats=json.loads((out/'isolated.json').read_text())
    decision=dict(base=film(1355),proposed={'13':'v1359-flare','16':'v1360-final'},
                  inclusive_local_range=[0,209],new_full_frames=420,reusable_crop_frames=0,
                  render_started=False,release_approved=False,
                  review=[dict(shot=s,name=n,status=t,reason=d) for s,n,t,d,_ in items])
    (out/'decision.json').write_text(json.dumps(decision,ensure_ascii=False,indent=2))
    html="""<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>圆明园 · 六项复审</title><style>
    body{margin:auto;max-width:1080px;padding:4vw;background:#10201f;color:#eee8da;font:17px/1.7 system-ui}
    section{border-top:1px solid #45605a;margin-top:2em} a,small{color:#acd8c5}
    video,img{width:100%;display:block;margin:10px auto}button{background:#294840;color:inherit;border:0;padding:10px;margin:4px;cursor:pointer}
    .row{display:flex;gap:6px;align-items:center}.row a{flex:1}strong{color:#ebc483}
    </style><body><small>圆明园　/　V13.61　视觉复审</small><h1>六项复审 · 建议补渲两镜</h1>
    <p>穿廊、舟行各 210 帧，共 420 张完整 4K 帧。96 张局部样片不能抵扣。尚未启动补渲。</p>
    <video id="film" controls preload="metadata" src="../v1355-film/yuanmingyuan-v1355-4k.mp4"></video>
    <small>V13.55 正片 · 跳转至镜头起点</small><br>"""
    for s,n in [(8,'海晏堂'),(17,'兽首'),(13,'穿廊'),(91,'书屋'),(16,'舟行'),(5,'方壶'),(11,'片尾')]:
        html+=f'<button onclick="const v=document.querySelector(\'video\');v.currentTime={shots[s]/24};v.play()">{n}</button>'
    for s,n,t,d,frames in items:
        html+=f'<section><h2>{n}　<small>{t}</small></h2><p>{d}</p>'
        if s in (13,16):
            v,keys=('V13.59',[13,32,55]) if s==13 else ('V13.60',[144,154,191])
            html+=f'<strong>左：V13.55 源帧　右：{v} 局部渲染</strong> · 24 fps / 2 秒 / 无声<video controls muted loop preload="none" poster="{s}-{keys[1]}.jpg" src="{s}.mp4"></video>'
            html+=' '.join(f'<a href="{s}-{f}.jpg">第 {f} 帧</a> · <a href="context-{s}-{f}.jpg">贴回示意</a>　' for f in keys)
            html+='<p>贴回仅供构图参考，未重算整幅光影。</p>'
        html+='<small>V13.55 正片抽帧 · 点击放大</small><div class="row">'
        for f in frames:
            url=f'../v1355-final-review/1355-{f}.jpg'
            html+=f'<a href="{url}"><img src="{url}" alt="正片帧 {f}"></a>'
        html+='</div>'
        for k,label in {8:[(8,'草地'),(17,'蛇口喷水')],13:[(13,'远处人物')]}.get(s,[]):
            html+=f'<a href="detail-{k}.jpg">{label} · 源帧局部</a>　'
        html+='</section>'
    html+='<section><h2>单帧亮点复核</h2><p>两版每镜解码 210 帧，比较中间 208 帧。像素亮度比前后帧各自半径 6 像素的方形邻域最大值均高至少 48 级才计入。数字为累计像素帧，非闪烁次数。点击查看最强峰值前、中、后三帧。</p>'
    for k,n in [('front','海晏堂前景'),('right','海晏堂右侧'),('roof','方壶屋顶'),('trees','方壶树丛'),('shore','方壶岸边')]:
        html+=n+'　'+' → '.join(f'<a href="{v}-{k}.png">{label}：{stats[f"{v}-{k}"]["count"]}</a>' for v,label in [(1330,'V13.30'),(1355,'V13.55')])+'<br>'
    html+='<p>此筛查不覆盖暗闪、持续闪动或窗口外区域。</p><a href="isolated.json">逐帧数据</a>　<a href="decision.json">范围记录</a></section></body></html>'
    (out/'index.html').write_text(html)

if __name__=='__main__':
    import sys
    if '--scan' in sys.argv or not (out/'isolated.json').exists():
        scan()
        isolate()
    if '--page-only' not in sys.argv:
        pairs()
    page()
