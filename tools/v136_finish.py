"""V13.6 校验实景、生成离线对照和校验清单。"""
from pathlib import Path
from PIL import Image,ImageStat
from collections import Counter
import hashlib, json, math, zipfile
r=Path('out/v136')
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
g=read('geometry.json')
jobs={};frames={};files=[];seen=Counter()
for stage,n in [('before',10),('final',19)]:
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
        assert job==d['job'] and len(d['modules'])==12 and d['phase']['year']==1790
        assert not any(any(s in m for s in ('[uncaught]','[error]','构建出错','Shader Error','threw during build')) for m in d['logs'])
        if 'tour' in job:assert d['camera']['id']==job['tour']
        else:assert all(d['camera'][k]==v for k,v in job['camera'].items())
        if i in jobs['before'] and stage=='final':assert d['camera']==frames['before/'+i]['camera']
        im=Image.open(f).convert('RGB');assert im.size==(1920,1080) and ImageStat.Stat(im.convert('L')).stddev[0]>6
        host='sulab' if owners[i].startswith('GPU-') else owners[i];seen[host]+=1
        frames[stage+'/'+i]=dict(camera=d['camera'],host=host,gpu=d['gpu'],sha256=sha(f))
        files.append(f)
assert len(frames)==29
assert g['banks']==read('final/frames/01.json')['banks']
save('validation.json',dict(hosts=dict(seen),frames=frames))
(r/'sources.md').write_bytes(Path('refs/V136.md').read_bytes())
files.extend([r/'sources.md',r/'validation.json',r/'geometry.json'])
def sheet(name,items,w,cols):
    h=round(w*9/16)
    out=Image.new('RGB',(cols*w,h*math.ceil(len(items)/cols)),'#183529')
    for k,(stage,i) in enumerate(items):
        im=Image.open(r/stage/'frames'/(i+'.png')).convert('RGB')
        out.paste(im.resize((w,h),Image.Resampling.LANCZOS),(k%cols*w,k//cols*h))
    out.save(r/name,quality=93);files.append(r/name)

sheet('compare.jpg',[(s,i) for i in jobs['before'] for s in ['before','final']],640,2)
sheet('checks.jpg',[('final',i) for i in jobs['final'] if i.startswith('tour')],400,3)
page=Path('tools/v136_page.html').read_text().replace('__JOBS__',json.dumps(list(jobs['before'].values()),ensure_ascii=False))
page=page.replace('__BRIDGES__',str(len(g['bridgeChecks'])))
(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.6-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.6-review.zip') as z:
    assert z.testzip() is None
    for f,h in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==h
print(len(frames),dict(seen),len(files),'verified')
