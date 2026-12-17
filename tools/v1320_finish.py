"""V13.20 校验海晏堂 12 生肖喷流水效 720p 动态样段（镜头 17 帧 63–110，48 帧）并合成对照视频。"""
from pathlib import Path
from PIL import Image, ImageStat
import hashlib, json, subprocess, shutil, zipfile
import numpy as np
r=Path('out/v1320'); base=r/'1280'/'17'
FRS=list(range(63,111))
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
assert (r/'collected').exists(),'queue not collected'
log=(r/'render.log').read_text(); assert 'COLLECTED' in log
err=(r/'render.err').read_text() if (r/'render.err').exists() else ''
assert 'Traceback' not in err
# 基线与新帧
hi={}; bs={}
for f in FRS:
    im=Image.open(base/f'{f:04}.png').convert('RGB'); assert im.size==(1280,720) and ImageStat.Stat(im.convert('L')).stddev[0]>8
    hi[f]=np.asarray(im).astype(np.int16)
    bs[f]=np.asarray(Image.open(f'out/v83-film/3840/17/{f:04}.png').convert('RGB').resize((1280,720),Image.Resampling.LANCZOS)).astype(np.int16)
# 逐对差异（同帧 vs V8.3）与相邻帧差异（时间稳定性）
pairs={}; dt_h=[]; dt_b=[]
for f in FRS:
    d=np.abs(hi[f]-bs[f]).max(2); pairs[f]=dict(over8=int((d>8).sum()),share8=round(float((d>8).mean()),4))
for a,b in zip(FRS[:-1],FRS[1:]):
    dt_h.append(round(float(np.abs(hi[b]-hi[a]).mean()),3))
    dt_b.append(round(float(np.abs(bs[b]-bs[a]).mean()),3))
import statistics as st
m=dict(
  dt_hi=dict(mean=round(st.mean(dt_h),3),median=round(st.median(dt_h),3),max=max(dt_h),min=min(dt_h),stdev=round(st.pstdev(dt_h),3)),
  dt_base=dict(mean=round(st.mean(dt_b),3),median=round(st.median(dt_b),3),max=max(dt_b),min=min(dt_b),stdev=round(st.pstdev(dt_b),3)),
  spike_hi=round(max(dt_h)/st.median(dt_h),3), spike_base=round(max(dt_b)/st.median(dt_b),3),
  pair_over8=dict(mean=int(st.mean([v['over8'] for v in pairs.values()])),min=min(v['over8'] for v in pairs.values()),max=max(v['over8'] for v in pairs.values())),
  pairs=pairs)
print(json.dumps({k:v for k,v in m.items() if k!='pairs'},ensure_ascii=False))
assert m['spike_hi']<=1.35 and m['spike_base']<=1.35 and m['dt_hi']['max']<=m['dt_base']['max']*1.6, 'temporal spike'
# 对照视频：左 V8.3 基线 / 右 V13.19 水效
tmp=r/'base720'; tmp.mkdir(exist_ok=True)
for f in FRS: Image.open(f'out/v83-film/3840/17/{f:04}.png').convert('RGB').resize((1280,720),Image.Resampling.LANCZOS).save(tmp/f'{f:04}.png')
def enc(src,dst):
    subprocess.run(['ffmpeg','-y','-loglevel','error','-framerate','24','-start_number','63','-i',str(src/'%04d.png'),'-frames:v','48','-vf','format=yuv420p','-c:v','libx264','-crf','16','-movflags','+faststart',str(dst)],check=True)
enc(base,r/'flight_haiyan.mp4'); enc(tmp,r/'flight_base.mp4')
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',str(r/'flight_base.mp4'),'-i',str(r/'flight_haiyan.mp4'),'-filter_complex','[0:v][1:v]hstack=inputs=2[v]','-map','[v]','-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(r/'flight_compare.mp4')],check=True)
shutil.rmtree(tmp)
# 细节图：帧 86–89 连续四帧，喷流局部（1280×720 坐标 347–680 × 280–667）
box=(347,280,680,667); cw,ch=333,387
det=Image.new('RGB',(4*cw,2*ch),'#183529')
for col,f in enumerate(range(86,90)):
    b=Image.open(f'out/v83-film/3840/17/{f:04}.png').convert('RGB').resize((1280,720),Image.Resampling.LANCZOS).crop(box)
    h=Image.open(base/f'{f:04}.png').convert('RGB').crop(box)
    det.paste(b,(col*cw,0)); det.paste(h,(col*cw,ch))
det.save(r/'details.jpg',quality=93,subsampling=0)
# 接触表（每 4 帧取 1，12 帧 3×4）
sw,sh=640,360
ov=Image.new('RGB',(3*sw,4*sh))
for k,f in enumerate(FRS[::4][:12]): ov.paste(Image.open(base/f'{f:04}.png').convert('RGB').resize((sw,sh),Image.Resampling.LANCZOS),(k%3*sw,k//3*sh))
ov.save(r/'contact.jpg',quality=90)
files=[r/'flight_haiyan.mp4',r/'flight_base.mp4',r/'flight_compare.mp4',r/'details.jpg',r/'contact.jpg']
save('validation.json',dict(frames=FRS,spp=20,width=1280,metrics={k:v for k,v in m.items() if k!='pairs'},pairs=pairs,media={f.name:dict(bytes=f.stat().st_size,sha256=sha(f)) for f in files}))
(r/'sources.md').write_bytes(Path('refs/V1320.md').read_bytes());files.append(r/'sources.md')
files.extend([r/'validation.json',r/'render.log'])
page=Path('tools/v1320_page.html').read_text().replace('__METRICS__',json.dumps({k:v for k,v in m.items() if k!='pairs'},ensure_ascii=False))
(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.20-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.20-review.zip') as z:
    assert z.testzip() is None
    for f,h in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==h
print(len(files),'files verified')
