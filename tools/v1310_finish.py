"""V13.10 校验实景、生成离线图集和校验清单（审查轮，before-only）。"""
from pathlib import Path
from PIL import Image,ImageStat
from collections import Counter
import hashlib, json, math, zipfile
r=Path('out/v1310')
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
g=read('check.json');assert g['pass'],[c['id'] for c in g['checks'] if not c['pass']]
jobs={};frames={};files=[];seen=Counter()
base=r/'before'
assert (base/'collected').exists()
rows=read('before/views.json');owners=read('before/owners.json')
jobs={a['id']:a for a in rows}
assert len(jobs)==len(owners)==28
assert set(owners)=={p.stem for p in (base/'frames').glob('*.png')}
files.extend(base/f for f in ['views.json','source-manifest.json','owners.json'])
for i,job in jobs.items():
    f=base/'frames'/(i+'.png')
    d=read('before/frames/'+i+'.json')
    assert d['worker']=='v1310'
    assert job==d['job'] and len(d['modules'])==12 and d['phase']['year']==1790
    assert not any(any(s in m for s in ('[uncaught]','[error]','构建出错','Shader Error','threw during build')) for m in d['logs'])
    if 'tour' in job:assert d['camera']['id']==job['tour']
    else:assert all(d['camera'][k]==v for k,v in job['camera'].items())
    pr=d['probe'];assert pr['axis']['hallBays']==7 and len(pr['ringCrossings'])==8 and len(pr['approaches'])==18
    im=Image.open(f).convert('RGB');assert im.size==(1920,1080) and ImageStat.Stat(im.convert('L')).stddev[0]>6
    host='sulab' if owners[i].startswith('GPU-') else owners[i];seen[host]+=1
    frames['before/'+i]=dict(camera=d['camera'],host=host,gpu=d['gpu'],sha256=sha(f))
    files.append(f)
assert len(frames)==28
p=read('before/frames/01.json')['probe']
save('validation.json',dict(hosts=dict(seen),frames=frames,
    probe=dict(axis=p['axis'],flights=p['flights'],ponds=p['ponds'],bridges=len(p['ringCrossings']),approaches=len(p['approaches']),nVeg=p['nVeg']),
    check=dict(passed=sum(c['pass'] for c in g['checks']),total=len(g['checks']))))
(r/'sources.md').write_bytes(Path('refs/V1310.md').read_bytes())
files.extend([r/'sources.md',r/'validation.json',r/'check.json',r/'jf.json'])

# 逐景局部：按机位把关注点投影到屏幕后居中裁切 720×320，两列排布
def project(cam,p):
    f=[cam['target'][k]-cam['pos'][k] for k in range(3)];l=math.sqrt(sum(v*v for v in f));f=[v/l for v in f]
    rt=[f[1]*0-f[2]*1,f[2]*0-f[0]*0,f[0]*1-f[1]*0];l=math.sqrt(sum(v*v for v in rt));rt=[v/l for v in rt]
    up=[rt[1]*f[2]-rt[2]*f[1],rt[2]*f[0]-rt[0]*f[2],rt[0]*f[1]-rt[1]*f[0]]
    v=[p[k]-cam['pos'][k] for k in range(3)]
    z=sum(v[k]*f[k] for k in range(3));th=math.tan(math.radians(cam['fov'])/2);tw=th*1920/1080
    x=sum(v[k]*rt[k] for k in range(3))/(z*tw);y=sum(v[k]*up[k] for k in range(3))/(z*th)
    return (x*0.5+0.5)*1920,(0.5-y*0.5)*1080
focus=[('01',(0,12,480)),('04',(0,10,175)),('05',(0,6,141)),('08',(0,10,-175)),('06',(0,6,170)),
       ('18',(820,8,-58)),('21',(900,12,-420)),('22',(900,6,-380)),('25',(820,0,-60)),('10',(185,8,0))]
w,h=720,320
detail=Image.new('RGB',(w*2,h*math.ceil(len(focus)/2)))
for k,(i,pt) in enumerate(focus):
    cam=frames['before/'+i]['camera'];x,y=project(cam,pt)
    x0=min(max(0,round(x-w/2)),1920-w);y0=min(max(0,round(y-h/2)),1080-h)
    im=Image.open(base/'frames'/(i+'.png'))
    detail.paste(im.crop((x0,y0,x0+w,y0+h)),(k%2*w,k//2*h))
detail.save(r/'details.jpg',quality=96,subsampling=0);files.append(r/'details.jpg')

# 总览：27 个审查机位 480×270，3 列
ids=[i for i in jobs if not i.startswith('tour')]
sw,sh,cols=480,270,3
ov=Image.new('RGB',(cols*sw,sh*math.ceil(len(ids)/cols)),'#183529')
for k,i in enumerate(ids):
    im=Image.open(base/'frames'/(i+'.png')).convert('RGB')
    ov.paste(im.resize((sw,sh),Image.Resampling.LANCZOS),(k%cols*sw,k//cols*sh))
ov.save(r/'overview.jpg',quality=92);files.append(r/'overview.jpg')

page=Path('tools/v1310_page.html').read_text().replace('__JOBS__',json.dumps([jobs[i] for i in ids],ensure_ascii=False))
(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.10-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.10-review.zip') as z:
    assert z.testzip() is None
    for f,hh in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==hh
print(len(frames),dict(seen),len(files),'verified')
