"""V13.15 校验实景、生成离线图集和校验清单（三园总图，before-only）。"""
from pathlib import Path
from PIL import Image,ImageStat
from collections import Counter
import hashlib, json, math, zipfile
r=Path('out/v1315')
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
g=read('check.json');assert g['pass'],[c['id'] for c in g['checks'] if not c['pass']]
jobs={};frames={};files=[];seen=Counter()
base=r/'before'
assert (base/'collected').exists()
rows=read('before/views.json');owners=read('before/owners.json')
jobs={a['id']:a for a in rows}
assert len(jobs)==len(owners)==7
assert set(owners)=={p.stem for p in (base/'frames').glob('*.png')}
assert (r/'atlas.png').exists() and (r/'atlas.svg').exists()
files.extend(base/f for f in ['views.json','source-manifest.json','owners.json'])
for i,job in jobs.items():
    f=base/'frames'/(i+'.png')
    d=read('before/frames/'+i+'.json')
    assert d['worker']=='v1315'
    assert job==d['job'] and len(d['modules'])==12 and d['phase']['year']==1790
    assert not any(any(s in m for s in ('[uncaught]','[error]','构建出错','Shader Error','threw during build')) for m in d['logs'])
    if 'tour' in job:assert d['camera']['id']==job['tour']
    else:assert all(d['camera'][k]==v for k,v in job['camera'].items())
    pr=d['probe'];assert len(pr['ringCrossings'])==8 and len(pr['approaches'])==16
    im=Image.open(f).convert('RGB');assert im.size==(1920,1080) and ImageStat.Stat(im.convert('L')).stddev[0]>6
    host='sulab' if owners[i].startswith('GPU-') else owners[i];seen[host]+=1
    frames['before/'+i]=dict(camera=d['camera'],host=host,gpu=d['gpu'],sha256=sha(f))
    files.append(f)
assert len(frames)==7
p=read('before/frames/01.json')['probe']
save('validation.json',dict(hosts=dict(seen),frames=frames,
    probe=dict(bridges=len(p['ringCrossings']),approaches=len(p['approaches']),trails=p['trails'],gardenWall=p['gardenWall'],sites=p['sites'],decisions=p['decisions'],nVeg=p['nVeg']),
    atlas=dict(svg=sha(r/'atlas.svg'),png=sha(r/'atlas.png')),
    check=dict(passed=sum(c['pass'] for c in g['checks']),total=len(g['checks']))))
(r/'sources.md').write_bytes(Path('refs/V1315.md').read_bytes())
files.extend([r/'sources.md',r/'validation.json',r/'check.json',r/'globe.json',r/'atlas.svg',r/'atlas.png'])
# 机位总览（其余 6 张）
ids=[i for i in jobs if not i.startswith('tour')]
sw,sh,cols=640,360,2
ov=Image.new('RGB',(cols*sw,sh*math.ceil(len(ids)/cols)),'#183529')
for k,i in enumerate(ids):
    im=Image.open(base/'frames'/(i+'.png')).convert('RGB')
    ov.paste(im.resize((sw,sh),Image.Resampling.LANCZOS),(k%cols*sw,k//cols*sh))
ov.save(r/'views.jpg',quality=92);files.append(r/'views.jpg')
page=Path('tools/v1315_page.html').read_text().replace('__JOBS__',json.dumps([jobs[i] for i in ids],ensure_ascii=False))
(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.15-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.15-review.zip') as z:
    assert z.testzip() is None
    for f,hh in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==hh
print(len(frames),dict(seen),len(files),'verified')
