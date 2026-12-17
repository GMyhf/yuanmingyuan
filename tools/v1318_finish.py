"""V13.18 校验实景、生成离线图集和校验清单（灰瓦亮点连续移动镜头检验，before-only）。"""
from pathlib import Path
from PIL import Image, ImageStat
from collections import Counter
import hashlib, json, math, zipfile
r=Path('out/v1318')
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
g=read('check.json');assert g['pass'],[c['id'] for c in g['checks'] if not c['pass']]
A=read('analysis.json');res=read('resolution.json')
base=r/'before'
assert (base/'collected').exists()
rows=read('before/views.json');owners=read('before/owners.json')
jobs={a['id']:a for a in rows}
assert len(jobs)==len(owners)==32
assert set(owners)=={p.stem for p in (base/'frames').glob('*.png')}
files=list(base/f for f in ['views.json','source-manifest.json','owners.json'])
frames={};seen=Counter()
for i,job in jobs.items():
    f=base/'frames'/(i+'.png')
    d=read('before/frames/'+i+'.json')
    assert d['worker']=='v1318'
    assert job==d['job'] and len(d['modules'])==12 and d['phase']['year']==1790
    assert not any(any(s in m for s in ('[uncaught]','[error]','构建出错','Shader Error','threw during build')) for m in d['logs'])
    assert d['camera']['id']==11 and all(d['camera'][k]==v for k,v in job['camera'].items())
    im=Image.open(f).convert('RGB');assert im.size==(1920,1080) and ImageStat.Stat(im.convert('L')).stddev[0]>6
    host='sulab' if owners[i].startswith('GPU-') else owners[i];seen[host]+=1
    frames[i]=dict(camera=d['camera'],spp=job.get('spp',16),host=host,gpu=d['gpu'],sha256=sha(f))
    files.append(f)
assert len(frames)==32
# 诊断图（本地）
diagfiles=['A_base.png','A_noclose.png','A_zoom_close.png','A_zoom_noclose.png','A_base_1spp.png','raycast.json','parts2.json']
for f in diagfiles:assert (r/'diag'/f).exists(),f
save('validation.json',dict(hosts=dict(seen),frames=frames,diag=res['diag'],
    motion16=res['motion16'],motion1=res['motion1'],analysis=dict(params=A['params'],diag=A['diag']),
    check=dict(passed=sum(c['pass'] for c in g['checks']),total=len(g['checks']))))
(r/'sources.md').write_bytes(Path('refs/V1318.md').read_bytes())
files.extend([r/'sources.md',r/'validation.json',r/'check.json',r/'resolution.json',r/'analysis.json']+[r/'diag'/f for f in diagfiles])

def fr(i):return Image.open(base/'frames'/(i+'.png')).convert('RGB')
# 1) 16spp 运动接触表 4×4
sw,sh=480,270
ov=Image.new('RGB',(4*sw,4*sh))
for k in range(16):ov.paste(fr(f'm{k+1:02}').resize((sw,sh),Image.Resampling.LANCZOS),(k%4*sw,k//4*sh))
ov.save(r/'motion.jpg',quality=92);files.append(r/'motion.jpg')
# 2) GIF 动图（16 帧 480×270）
frames_gif=[fr(f'm{k+1:02}').resize((sw,sh),Image.Resampling.LANCZOS) for k in range(16)]
frames_gif[0].save(r/'motion.gif',save_all=True,append_images=frames_gif[1:],duration=140,loop=0);files.append(r/'motion.gif')
# 3) 最亮亮点 16 帧跟踪条带（m 序列 16spp；每格 120→160）
tr=res['motion16']['track'];assert len(tr)==16
strip=Image.new('RGB',(8*160,2*160),'#183529')
for k,(cx,cy,pk,ar) in enumerate(tr):
    c=fr(f'm{k+1:02}').crop((int(cx)-60,int(cy)-60,int(cx)+60,int(cy)+60)).resize((160,160),Image.Resampling.LANCZOS)
    strip.paste(c,(k%8*160,k//8*160))
strip.save(r/'track.jpg',quality=94);files.append(r/'track.jpg')
# 4) 局部对照：上排 诊断 zoom close|noclose；下排 m01|m16 最亮点 190×100×2 裁切
det=Image.new('RGB',(1440,760),'#183529')
box=(320,540,1040,920)
det.paste(Image.open(r/'diag/A_zoom_close.png').convert('RGB').crop(box),(0,0))
det.paste(Image.open(r/'diag/A_zoom_noclose.png').convert('RGB').crop(box),(720,0))
for col,(k,i) in enumerate([(0,'m01'),(15,'m16')]):
    cx,cy=tr[k][0],tr[k][1]
    c=fr(i).crop((int(cx)-220,int(cy)-100,int(cx)+220,int(cy)+100)).resize((720,380),Image.Resampling.LANCZOS)
    det.paste(c,(720*col,380))
det.save(r/'details.jpg',quality=95,subsampling=0);files.append(r/'details.jpg')
page=Path('tools/v1318_page.html').read_text().replace('__JOBS__',json.dumps([jobs[i] for i in jobs],ensure_ascii=False)).replace('__SUMMARY__',json.dumps(dict(diag=A['diag'],m=res['motion16'],q=res['motion1']),ensure_ascii=False))
(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.18-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.18-review.zip') as z:
    assert z.testzip() is None
    for f,hh in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==hh
print(len(frames),dict(seen),len(files),'verified')
