"""V13.14 校验实景、生成离线图集和校验清单（分期决定 before/after）。"""
from pathlib import Path
from PIL import Image,ImageStat
from collections import Counter
import hashlib, json, math, zipfile
r=Path('out/v1314')
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
g=read('check.json');assert g['pass'],[c['id'] for c in g['checks'] if not c['pass']]
jobs={};frames={};files=[];seen=Counter()
for stage,n in [('before',13),('after',13)]:
    base=r/stage
    assert (base/'collected').exists()
    rows=read(stage+'/views.json');owners=read(stage+'/owners.json')
    jobs[stage]={a['id']:a for a in rows}
    assert len(jobs[stage])==len(owners)==n
    assert set(owners)=={p.stem for p in (base/'frames').glob('*.png')}
    files.extend(base/f for f in ['views.json','source-manifest.json','owners.json'])
    for i,job in jobs[stage].items():
        f=base/'frames'/(i+'.png')
        d=read(stage+'/frames/'+i+'.json')
        assert d['worker']=='v1314'
        assert job==d['job'] and len(d['modules'])==12 and d['phase']['year']==1790
        assert not any(any(s in m for s in ('[uncaught]','[error]','构建出错','Shader Error','threw during build')) for m in d['logs'])
        if 'tour' in job:assert d['camera']['id']==job['tour']
        else:assert all(d['camera'][k]==v for k,v in job['camera'].items())
        if stage=='after' and i in jobs['before']:assert d['camera']==frames['before/'+i]['camera']
        pr=d['probe'];assert len(pr['decisions'])==(9 if stage=='before' else 18)
        im=Image.open(f).convert('RGB');assert im.size==(1920,1080) and ImageStat.Stat(im.convert('L')).stddev[0]>6
        host='sulab' if owners[i].startswith('GPU-') else owners[i];seen[host]+=1
        frames[stage+'/'+i]=dict(camera=d['camera'],host=host,gpu=d['gpu'],sha256=sha(f))
        files.append(f)
assert len(frames)==26
b=read('before/frames/01.json')['probe'];a=read('after/frames/01.json')['probe']
assert len(b['decisions'])==9 and len(a['decisions'])==18
save('validation.json',dict(hosts=dict(seen),frames=frames,
    decisions=dict(before=len(b['decisions']),after=len(a['decisions']),added=[d['key'] for d in a['decisions'] if d['key'] not in [x['key'] for x in b['decisions']]]),
    qichunSites=dict(before=len(b['qichunSites']),after=len(a['qichunSites'])),
    check=dict(passed=sum(c['pass'] for c in g['checks']),total=len(g['checks']))))
(r/'sources.md').write_bytes(Path('refs/V1314.md').read_bytes())
files.extend([r/'sources.md',r/'validation.json',r/'check.json',r/'resolution.json'])
def sheet(name,items,w,cols):
    h=round(w*9/16)
    out=Image.new('RGB',(cols*w,h*math.ceil(len(items)/cols)),'#183529')
    for k,(stage,i) in enumerate(items):
        im=Image.open(r/stage/'frames'/(i+'.png')).convert('RGB')
        out.paste(im.resize((w,h),Image.Resampling.LANCZOS),(k%cols*w,k//cols*h))
    out.save(r/name,quality=93);files.append(r/name)
sheet('compare.jpg',[(s,i) for i in jobs['before'] if not i.startswith('tour') for s in ['before','after']],640,2)
# details: 2x2 对 01/08/09 与 11 的中心裁切
detail=Image.new('RGB',(1440,320*4))
for row,i in enumerate(['01','08','09','11']):
    for col,stage in enumerate(['before','after']):
        im=Image.open(r/stage/'frames'/(i+'.png'))
        detail.paste(im.crop((480,380,480+720,380+320)),(720*col,320*row))
detail.save(r/'details.jpg',quality=96,subsampling=0);files.append(r/'details.jpg')
page=Path('tools/v1314_page.html').read_text().replace('__JOBS__',json.dumps([v for k,v in jobs['before'].items() if not k.startswith('tour')],ensure_ascii=False))
(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.14-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.14-review.zip') as z:
    assert z.testzip() is None
    for f,hh in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==hh
print(len(frames),dict(seen),len(files),'verified')
