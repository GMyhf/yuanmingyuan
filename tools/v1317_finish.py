"""V13.17 校验实景、生成离线图集和校验清单（大水法花坛×观水法 1 m 重叠 A 闸小修 before/after）。"""
from pathlib import Path
from PIL import Image,ImageStat
from collections import Counter
import hashlib, json, math, zipfile
r=Path('out/v1317')
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
g=read('check.json');assert g['pass'],[c['id'] for c in g['checks'] if not c['pass']]
mp=read('guide-film-map.json');assert all(c['pass'] for c in mp['checks'])
jobs={};frames={};files=[];seen=Counter()
for stage,n in [('before',8),('after',8)]:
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
        assert d['worker']=='v1317'
        assert job==d['job'] and len(d['modules'])==12 and d['phase']['year']==1790
        assert not any(any(s in m for s in ('[uncaught]','[error]','构建出错','Shader Error','threw during build')) for m in d['logs'])
        if 'tour' in job:assert d['camera']['id']==job['tour']
        else:assert all(d['camera'][k]==v for k,v in job['camera'].items())
        if stage=='after' and i in jobs['before']:assert d['camera']==frames['before/'+i]['camera']
        pr=d['probe'];assert len(pr['decisions'])==18
        im=Image.open(f).convert('RGB');assert im.size==(1920,1080) and ImageStat.Stat(im.convert('L')).stddev[0]>6
        host='sulab' if owners[i].startswith('GPU-') else owners[i];seen[host]+=1
        frames[stage+'/'+i]=dict(camera=d['camera'],host=host,gpu=d['gpu'],sha256=sha(f))
        files.append(f)
assert len(frames)==16 and set(jobs['before'])==set(jobs['after'])
res=read('resolution.json')
save('validation.json',dict(hosts=dict(seen),frames=frames,
    geometry=res['geometry'],frozen=res['frozen'],
    filmMap=dict(shots=len(mp['webglShots']),segments=len(mp['film']['route']),totalFrames=mp['film']['totalFrames'],mapped=mp['film']['route']),
    check=dict(passed=sum(c['pass'] for c in g['checks']),total=len(g['checks']))))
(r/'sources.md').write_bytes(Path('refs/V1317.md').read_bytes())
files.extend([r/'sources.md',r/'validation.json',r/'check.json',r/'resolution.json',r/'guide-film-map.json'])
def sheet(name,ids,w,cols):
    h=round(w*9/16)
    out=Image.new('RGB',(cols*w,h*math.ceil(len(ids)*2/cols)),'#183529')
    for k,i in enumerate(ids):
        for jj,stage in enumerate(['before','after']):
            im=Image.open(r/stage/'frames'/(i+'.png')).convert('RGB')
            pos=(k*2+jj)
            out.paste(im.resize((w,h),Image.Resampling.LANCZOS),(pos%cols*w,pos//cols*h))
    out.save(r/name,quality=93);files.append(r/name)
sheet('compare.jpg',['01','02','03'],640,2)
sheet('tours.jpg',['tour09','tour18','tour08','tour10','tour17'],480,2)
detail=Image.new('RGB',(1440,440*2))
for row,(i,box) in enumerate([('02',(560,340,1280,780)),('03',(480,360,1200,800))]):
    for col,stage in enumerate(['before','after']):
        im=Image.open(r/stage/'frames'/(i+'.png'))
        detail.paste(im.crop(box),(720*col,440*row))
detail.save(r/'details.jpg',quality=96,subsampling=0);files.append(r/'details.jpg')
page=Path('tools/v1317_page.html').read_text().replace('__JOBS__',json.dumps([v for k,v in jobs['before'].items()],ensure_ascii=False))
(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.17-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.17-review.zip') as z:
    assert z.testzip() is None
    for f,hh in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==hh
print(len(frames),dict(seen),len(files),'verified')
