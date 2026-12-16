"""V13.4 校验实景、生成离线对照和校验清单。"""
from pathlib import Path
from PIL import Image,ImageStat
from collections import Counter
import hashlib, json, math, zipfile, itertools
r=Path('out/v134')
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
g=read('geometry.json')
jobs={};frames={};files=[];seen=Counter()
for stage,n in [('before',12),('after',20),('detail',3)]:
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
        if stage=='detail':assert job['diagnosticHide']==['vegetation','flora']
        if stage!='before':
            assert [a['spec'].get('n',a['spec'].get('bays')) for a in d['halls']][:6]==[5,7,7,3,3,7]
            assert d['halls'][3]['face']=='N'
            assert len(d['flights'])==3 and all(abs(x)+w/2+.4<7 for x,w in d['flights'])
            assert all(item['included']==(item['from']<=1790) for item in d['phase']['decisions'])
            assert len([a for a in d['phase']['decisions'] if a['from']==1796 and not a['included']])==5
            assert any(b['name']=='联辉楼' for b in d['buildings'])
        if stage=='after' and i=='02':actual=d
        if i in jobs['before'] and stage=='after':assert d['camera']==frames['before/'+i]['camera']
        if stage=='detail':assert d['camera']==frames['after/'+i]['camera']
        im=Image.open(f).convert('RGB');assert im.size==(1920,1080) and ImageStat.Stat(im.convert('L')).stddev[0]>6
        host='sulab' if owners[i].startswith('GPU-') else owners[i];seen[host]+=1
        frames[stage+'/'+i]=dict(camera=d['camera'],host=host,gpu=d['gpu'],sha256=sha(f))
        files.append(f)
assert len(frames)==35
temple=[b for b in actual['buildings'] if b['site']=='正觉寺']
assert len(temple)==11
for b in temple:
    if b['name'].endswith('配殿'):assert len(b['bays'])==3
    if b['name']=='最上楼':assert len(b['bays'])==5
    assert b['min'][2]>actual['zhengjue']['northWallZ']
for a,b in itertools.combinations(temple,2):
    assert any(a['max'][k]<b['min'][k] or b['max'][k]<a['min'][k] for k in (0,2)),(a['name'],b['name'])
assert abs(actual['zhengjue']['templeRearZ']-actual['zhengjue']['northWallZ'])<.01
assert len([g for g in actual['gardenWall']['gates'] if '正觉寺' in g['name']])==2
save('validation.json',dict(hosts=dict(seen),frames=frames,temple=temple,halls=actual['halls'],stairs=actual['flights'],phase=actual['phase'],wall=actual['gardenWall']))
(r/'sources.md').write_bytes(Path('refs/V134.md').read_bytes())
files.extend([r/'sources.md',r/'validation.json',r/'geometry.json'])
def sheet(name,items,w,cols):
    h=round(w*9/16)
    out=Image.new('RGB',(cols*w,h*math.ceil(len(items)/cols)),'#183529')
    for k,(stage,i) in enumerate(items):
        im=Image.open(r/stage/'frames'/(i+'.png')).convert('RGB')
        out.paste(im.resize((w,h),Image.Resampling.LANCZOS),(k%cols*w,k//cols*h))
    out.save(r/name,quality=93);files.append(r/name)
sheet('overview.jpg',[('after',i) for i in ['13','02','14','04','05','06','07','08','09','10','11','12']],560,3)
sheet('compare.jpg',[(s,i) for i in ['02','06','08','11'] for s in ['before','after']],640,2)
sheet('checks.jpg',[('detail',i) for i in jobs['detail']]+[('after',i) for i in jobs['after'] if i.startswith('tour')],400,3)
page=Path('tools/v134_page.html').read_text().replace('__JOBS__',json.dumps(list(jobs['after'].values())[:14],ensure_ascii=False))
page=page.replace('__PATH__',' '.join(f'{x},{z}' for x,z in g['corners'][5:]))
(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.4-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.4-review.zip') as z:
    assert z.testzip() is None
    for f,h in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==h
print(len(frames),dict(seen),len(files),'verified')
