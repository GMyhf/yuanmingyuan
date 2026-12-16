"""Two seconds of local FLIP, synchronized V12.17 comparison, and verification."""
from pathlib import Path
import hashlib,json,subprocess as sp,zipfile,re,sys
import numpy as np
from PIL import Image,ImageDraw
from v1210_grade import grade
root=Path('out/v1218');assert (root/'collected').exists()
frames=root/'1280/9';graded=root/'graded';graded.mkdir(exist_ok=True)
expected=[frames/f'{f:04}.png' for f in range(300,348)]
assert set(frames.glob('[0-9]*.png'))==set(expected)
selected=(300,309,319,328,338,347)
sheet=Image.new('RGB',(1920,760),(24,27,31))
rows=[];prev=None;seen=set()
for frame,path in zip(range(300,348),expected):
    with Image.open(path) as im:
        im.load();assert im.size==(1280,720);pic=grade(im)
    pic.save(graded/path.name)
    digest=hashlib.sha256(path.read_bytes()).hexdigest();assert digest not in seen;seen.add(digest)
    a=np.asarray(pic,dtype=float);luma=a@np.array([.2126,.7152,.0722])
    row={'frame':frame,'sha256':digest,'mean_luma':float(luma.mean())}
    if prev is not None:
        delta=abs(luma-prev)
        row.update(luma_step=float(abs(luma.mean()-prev.mean())),background_mad=float(delta[30:135,450:930].mean()),mouth_mad=float(delta[330:455,590:1000].mean()))
    rows.append(row);prev=luma
    if frame in selected:
        i=selected.index(frame);x=(i%3)*640;y=(i//3)*380
        sheet.paste(pic.resize((640,360),Image.Resampling.LANCZOS),(x,y+20))
        ImageDraw.Draw(sheet).text((x+12,y+3),f'{frame} | {(frame-300)/24:.3f}s',fill='white')
sheet.save(root/'sequence.jpg',quality=95)
movie=root/'Hound-V12.18-FLIP-720p.mp4'
sp.run(['ffmpeg','-v','error','-y','-framerate','24','-start_number','300','-i',str(graded/'%04d.png'),'-frames:v','48','-c:v','libx264','-preset','slow','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],check=True)
comparison=root/'V12.17-vs-V12.18.mp4'
sp.run(['ffmpeg','-v','error','-y','-i','out/v1217-final/Hound-V12.17-720p.mp4','-i',str(movie),'-filter_complex','[0:v][1:v]hstack=inputs=2[v]','-map','[v]','-frames:v','48','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',str(comparison)],check=True)
streams={}
for file,width in ((movie,1280),(comparison,2560)):
    probe=json.loads(sp.check_output(['ffprobe','-v','error','-show_entries','stream=width,height,duration,r_frame_rate:frame=best_effort_timestamp_time','-of','json',str(file)]))
    stream=probe['streams'][0]
    assert (stream['width'],stream['height'],stream['r_frame_rate'],float(stream['duration']))==(width,720,'24/1',2)
    assert len(probe['frames'])==48 and all(abs(float(f['best_effort_timestamp_time'])-i/24)<1e-6 for i,f in enumerate(probe['frames']))
    sp.run(['ffmpeg','-v','error','-xerror','-i',str(file),'-f','null','-'],check=True)
    streams[file.name]={'stream':stream,'sha256':hashlib.sha256(file.read_bytes()).hexdigest()}
with Image.open('out/v1217-final/graded/0345.png') as old,Image.open(graded/'0345.png') as new:
    pair=Image.new('RGB',(2560,760),(24,27,31));pair.paste(old,(0,40));pair.paste(new,(1280,40))
    draw=ImageDraw.Draw(pair);draw.text((16,12),'V12.17 procedural | 345',fill='white');draw.text((1296,12),'V12.18 local FLIP | 345',fill='white')
    pair.save(root/'compare-345.jpg',quality=96,subsampling=0)
owners={}
for line in (root/'render.log').read_text().splitlines():
    m=re.search(r' done (\S+) 9 (\d+) ',line)
    if m:
        f=int(m[2]);assert f not in owners;owners[f]='sulab' if m[1].startswith('GPU-') else m[1]
assert set(owners)==set(range(300,348))
report={'streams':streams,'machine_frames':{h:list(owners.values()).count(h) for h in ('sulab','max','studio')},'frames':rows,'flow_checks':json.loads((root/'flow-checks.json').read_text()),'simulation':json.loads((root/'simulation.json').read_text())}
(root/'validation.json').write_text(json.dumps(report,indent=2)+'\n')
(root/'index.html').write_text('''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V12.18 猎犬口部局部流体</title><style>body{max-width:1600px;margin:24px auto;padding:0 20px;background:#191c20;color:#eee;font:17px/1.7 system-ui}video,img{width:100%;height:auto}a{color:#9bd9ff}h1{font-size:28px}</style><h1>V12.18 · 猎犬口部局部流体试验</h1><p>固定猎犬特写机位，2 秒、24fps、1280×720。选中猎犬的口部水流改为独立 FLIP 求解，实际上下颌、唇缘和牙齿参与碰撞。其余猎犬及中央喷泉沿用原有水效。</p><video controls loop playsinline src="Hound-V12.18-FLIP-720p.mp4"></video><p><a href="Hound-V12.18-FLIP-720p.mp4">下载动态</a> · <a href="V12.18-review.zip">下载整包</a> · <a href="validation.json">校验与求解参数</a></p><p>同步并排：左 V12.17 程序水流，右 V12.18 局部 FLIP。</p><video controls loop playsinline src="V12.17-vs-V12.18.mp4"></video><img src="compare-345.jpg"><p>六帧时间顺序预览</p><img src="sequence.jpg"><p>试验观察：当前喷流仍偏粗、光滑且连续，出口方向比前版更平。求解器的独立喷雾与气泡粒子均为零。碰撞与流出检查通过，但视觉水感尚未作为最终版本接受。</p><p>独立 224 格求解，24 帧预热后取 48 帧。喷口速度、黏性和表面张力为本轮试验参数，未作历史喷口参数或真实流量标定；体积与接触统计不等于质量守恒证明。未启动全片。</p>''',encoding='utf8')
if '--still' in sys.argv:
    still=Path('out/v1218-still');assert (still/'collected').exists()
    raw=still/'3840/9/0345.png'
    with Image.open(raw) as im:
        im.load();assert im.size==(3840,2160);pic=grade(im)
    pic.save(root/'345-4K.png')
    with Image.open('out/v1217-final/345-4K.png') as old:
        pair=Image.new('RGB',(7680,2200),(24,27,31));pair.paste(old,(0,40));pair.paste(pic,(3840,40))
        draw=ImageDraw.Draw(pair);draw.text((16,12),'V12.17 procedural',fill='white');draw.text((3856,12),'V12.18 local FLIP',fill='white')
        pair.save(root/'compare-4K.jpg',quality=96,subsampling=0)
    report['still']={'frame':345,'dimensions':[3840,2160],'raw_sha256':hashlib.sha256(raw.read_bytes()).hexdigest(),'graded_sha256':hashlib.sha256((root/'345-4K.png').read_bytes()).hexdigest()}
    (root/'validation.json').write_text(json.dumps(report,indent=2)+'\n')
    with (root/'index.html').open('a') as page:page.write('<p><a href="345-4K.png">4K 特写 PNG</a> · <a href="compare-4K.jpg">4K 同机位对照</a></p><img src="compare-4K.jpg">')
with zipfile.ZipFile(root/'V12.18-review.zip','w',zipfile.ZIP_DEFLATED) as z:
    for p in (movie,comparison,root/'index.html',root/'validation.json',root/'sequence.jpg',root/'compare-345.jpg'):
        z.write(p,p.name)
    if '--still' in sys.argv:
        for name in ('345-4K.png','compare-4K.jpg'):z.write(root/name,name)
print('Verified two 2s/24fps videos, 48 unique source frames, FLIP export checks and ZIP',flush=True)
