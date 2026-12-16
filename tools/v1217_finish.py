"""Fixed-camera temporal checks, decoded video validation and offline comparison."""
from pathlib import Path
import hashlib,json,subprocess as sp,zipfile,sys,re
import numpy as np
from PIL import Image,ImageDraw
from v1210_grade import grade
root=Path('out/v1217-final' if '--final' in sys.argv else 'out/v1217')
assert (root/'collected').exists()
frames=root/'1280/9';graded=root/'graded'
graded.mkdir(exist_ok=True)
files=[frames/f'{f:04}.png' for f in range(300,348)]
assert set(frames.glob('[0-9]*.png'))==set(files)
rows=[];seen=set();prev=None;previous_tracks=None
sheet=Image.new('RGB',(1920,760),(24,27,31))
selected=(300,309,319,328,338,347)
# Fixed regions: moving free water, steady face/stone, and mouth water.
regions={'water':(1010,35,1270,370),'face':(480,270,830,335),'background':(450,30,930,135),'mouth':(610,350,930,440)}
for f,path in zip(range(300,348),files):
    with Image.open(path) as im:
        im.load();assert im.size==(1280,720)
        pic=grade(im)
    pic.save(graded/path.name)
    digest=hashlib.sha256(path.read_bytes()).hexdigest()
    assert digest not in seen;seen.add(digest)
    a=np.asarray(pic,dtype=float);luma=a@np.array([.2126,.7152,.0722])
    row={'frame':f,'sha256':digest,'mean_luma':float(luma.mean()),'white_fraction':float((luma>=250).mean())}
    if prev is not None:
        delta=np.abs(luma-prev)
        row['mean_luma_step']=float(abs(luma.mean()-prev.mean()))
        for name,(x1,y1,x2,y2) in regions.items():row[name+'_mad']=float(delta[y1:y2,x1:x2].mean())
    metrics=json.loads((frames/f'{f:04}.metrics.json').read_text())
    tracks=metrics['tracks']
    row['particles']=metrics['counts']
    if previous_tracks:
        common=tracks.keys()&previous_tracks.keys()
        advances=[tracks[k][0]-previous_tracks[k][0] for k in common]
        assert len(advances)>10
        assert all(2.39/24<v<2.91/24 for v in advances)
        row['matched_tracks']=len(advances)
        row['advance_range']=[min(advances),max(advances)]
    previous_tracks=tracks
    rows.append(row);prev=luma
    if f in selected:
        k=selected.index(f);x=(k%3)*640;y=(k//3)*380
        sheet.paste(pic.resize((640,360),Image.Resampling.LANCZOS),(x,y+20))
        ImageDraw.Draw(sheet).text((x+12,y+3),f'{f} | {(f-300)/24:.3f}s',fill='white')
sheet.save(root/'sequence.jpg',quality=95)
movie=root/'Hound-V12.17-720p.mp4'
sp.run(['ffmpeg','-v','error','-y','-framerate','24','-start_number','300','-i',str(graded/'%04d.png'),'-frames:v','48','-c:v','libx264','-preset','slow','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],check=True)
probe=json.loads(sp.check_output(['ffprobe','-v','error','-show_entries','stream=width,height,duration,r_frame_rate:frame=best_effort_timestamp_time','-of','json',str(movie)]))
stream=probe['streams'][0]
assert (stream['width'],stream['height'],stream['r_frame_rate'],float(stream['duration']))==(1280,720,'24/1',2)
assert len(probe['frames'])==48
assert all(abs(float(x['best_effort_timestamp_time'])-i/24)<1e-6 for i,x in enumerate(probe['frames']))
sp.run(['ffmpeg','-v','error','-xerror','-i',str(movie),'-f','null','-'],check=True)
summary={}
for key in ('water_mad','face_mad','background_mad','mean_luma_step'):
    values=np.array([row[key] for row in rows[1:]])
    summary[key]={'median':float(np.median(values)),'max':float(values.max()),'max_frame':301+int(np.argmax(values))}
owners={}
for line in (root/'render.log').read_text().splitlines():
    match=re.search(r' done (\S+) 9 (\d+) ',line)
    if match:
        host='sulab' if match[1].startswith('GPU-') else match[1]
        frame=int(match[2]);assert frame not in owners
        owners[frame]=host
assert set(owners)==set(range(300,348))
contributions={host:sum(owner==host for owner in owners.values()) for host in ('sulab','max','studio')}
report={'video_sha256':hashlib.sha256(movie.read_bytes()).hexdigest(),'machine_frames':contributions,'stream':stream,'summary':summary,'regions':regions,'frames':rows,'notes':'Image differences include motion and render noise, not a proof of zero flicker. Persistent particle IDs verify forward advection. Procedural water, central V12.11 cache unchanged.'}
(root/'validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
with Image.open('out/v1216-final/345.png') as old:
    old=old.resize((1280,720),Image.Resampling.LANCZOS)
with Image.open(graded/'0345.png') as new:
    pair=Image.new('RGB',(2560,760),(24,27,31))
    pair.paste(old,(0,40));pair.paste(new,(1280,40))
    draw=ImageDraw.Draw(pair);draw.text((16,12),'V12.16 final | reference still',fill='white');draw.text((1296,12),'V12.17 | frame 345',fill='white')
    pair.save(root/'compare-345.jpg',quality=96,subsampling=0)
(root/'index.html').write_text('''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V12.17 猎犬动态水流</title><style>body{max-width:1500px;margin:24px auto;padding:0 20px;background:#191c20;color:#eee;font:17px/1.7 system-ui}video,img{width:100%;height:auto}a{color:#9bd9ff}h1{font-size:28px}</style><h1>V12.17 · 猎犬喷流动态验证</h1><p>固定 V12.16 猎犬口鼻机位，2 秒、24 fps、1280×720。细流、圆头短水丝、飞滴与气泡按固定出生记录连续推进。雕塑沿用 V12.16 修订版。</p><video controls loop playsinline src="Hound-V12.17-720p.mp4"></video><p><a href="Hound-V12.17-720p.mp4">下载 MP4</a> · <a href="V12.17-review.zip">下载整包</a> · <a href="validation.json">逐帧检查</a></p><p>以下左侧为 V12.16 静帧，右侧为 V12.17 的同机位、同帧号画面。</p><a href="compare-345.jpg"><img src="compare-345.jpg"></a><p>六帧时间顺序预览</p><img src="sequence.jpg"><p>本轮为程序水流动态样片，未重新求解中央流体，也未制作全片。逐帧亮度差同时包含运动和采样噪声，需结合播放复核。</p>''',encoding='utf8')
if '--still' in sys.argv:
    still=Path('out/v1217-still');assert (still/'collected').exists()
    with Image.open(still/'3840/9/0345.png') as im:
        im.load();assert im.size==(3840,2160);pic=grade(im)
    pic.save(root/'345-4K.png')
    report['still']={'frame':345,'dimensions':[3840,2160],'raw_sha256':hashlib.sha256((still/'3840/9/0345.png').read_bytes()).hexdigest(),'graded_sha256':hashlib.sha256((root/'345-4K.png').read_bytes()).hexdigest()}
    (root/'validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    with Image.open('out/v1216-final/345.png') as old:
        pair=Image.new('RGB',(7680,2200),(24,27,31));pair.paste(old,(0,40));pair.paste(pic,(3840,40))
        draw=ImageDraw.Draw(pair);draw.text((16,12),'V12.16 final',fill='white');draw.text((3856,12),'V12.17',fill='white')
        pair.save(root/'compare-4K.jpg',quality=96,subsampling=0)
    with (root/'index.html').open('a') as out:out.write('<p><a href="345-4K.png">4K 猎犬特写 PNG</a> · <a href="compare-4K.jpg">4K 同机位对照</a></p><img src="compare-4K.jpg">')
with zipfile.ZipFile(root/'V12.17-review.zip','w',zipfile.ZIP_DEFLATED) as z:
    for path in (movie,root/'index.html',root/'sequence.jpg',root/'compare-345.jpg',root/'validation.json'):
        z.write(path,path.name)
    if '--still' in sys.argv:
        for name in ('345-4K.png','compare-4K.jpg'):z.write(root/name,name)
print(json.dumps(summary,indent=2),flush=True)
print('Verified 48 distinct frames, 2s/24fps video, monotonic particle advection and full video decode',flush=True)
