"""V13.9 校验实景、生成离线对照和校验清单。"""
from pathlib import Path
from PIL import Image,ImageStat
from collections import Counter
import hashlib, json, math, zipfile
r=Path('out/v139')
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
g=read('check.json');assert g['pass'],[c['id'] for c in g['checks'] if not c['pass']]
jobs={};frames={};files=[];seen=Counter()
for stage,n in [('before',21),('after',29)]:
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
        assert d['worker']=='v139'
        assert job==d['job'] and len(d['modules'])==12 and d['phase']['year']==1790
        assert not any(any(s in m for s in ('[uncaught]','[error]','构建出错','Shader Error','threw during build')) for m in d['logs'])
        if 'tour' in job:assert d['camera']['id']==job['tour']
        else:assert all(d['camera'][k]==v for k,v in job['camera'].items())
        if i in jobs['before'] and stage=='after':assert d['camera']==frames['before/'+i]['camera']
        pr=d['probe'];assert len(pr['buildings'])==12
        im=Image.open(f).convert('RGB');assert im.size==(1920,1080) and ImageStat.Stat(im.convert('L')).stddev[0]>6
        host='sulab' if owners[i].startswith('GPU-') else owners[i];seen[host]+=1
        frames[stage+'/'+i]=dict(camera=d['camera'],host=host,gpu=d['gpu'],sha256=sha(f))
        files.append(f)
assert len(frames)==50
# 修复前后对照（probe 来自引擎实际构建；所有帧的 probe 一致）
b=read('before/frames/01.json')['probe'];a=read('after/frames/01.json')['probe']
for st,n in [('before',21),('after',29)]:
    for i in jobs[st]:
        pr=read(st+'/frames/'+i+'.json')['probe']
        assert pr['gateVeg']==(b['gateVeg'] if st=='before' else a['gateVeg']) and pr['pathVeg']==(b['pathVeg'] if st=='before' else a['pathVeg']),i
assert b['gateVeg']['west']>0 and b['gateVeg']['east']>0 and b['pathVeg']>0
assert a['gateVeg']=={'west':0,'east':0} and a['pathVeg']==0
assert a['buildings']==b['buildings'] and a['pools']==b['pools'] and a['levels']==b['levels']
save('validation.json',dict(hosts=dict(seen),frames=frames,
    probe=dict(before=dict(gateVeg=b['gateVeg'],pathVeg=b['pathVeg'],nVeg=b['nVeg']),after=dict(gateVeg=a['gateVeg'],pathVeg=a['pathVeg'],nVeg=a['nVeg'])),
    check=dict(passed=sum(c['pass'] for c in g['checks']),total=len(g['checks']))))
(r/'sources.md').write_bytes(Path('refs/V139.md').read_bytes())
files.extend([r/'sources.md',r/'validation.json',r/'check.json',r/'xyang.json'])
def sheet(name,items,w,cols):
    h=round(w*9/16)
    out=Image.new('RGB',(cols*w,h*math.ceil(len(items)/cols)),'#183529')
    for k,(stage,i) in enumerate(items):
        im=Image.open(r/stage/'frames'/(i+'.png')).convert('RGB')
        out.paste(im.resize((w,h),Image.Resampling.LANCZOS),(k%cols*w,k//cols*h))
    out.save(r/name,quality=93);files.append(r/name)

# 局部对照：按各帧机位把关注点投影到屏幕后居中裁切，左右两列使用完全相同的裁切框。
def project(cam,p):
    f=[cam['target'][k]-cam['pos'][k] for k in range(3)];l=math.sqrt(sum(v*v for v in f));f=[v/l for v in f]
    rt=[f[1]*0-f[2]*1,f[2]*0-f[0]*0,f[0]*1-f[1]*0];l=math.sqrt(sum(v*v for v in rt));rt=[v/l for v in rt]
    up=[rt[1]*f[2]-rt[2]*f[1],rt[2]*f[0]-rt[0]*f[2],rt[0]*f[1]-rt[1]*f[0]]
    v=[p[k]-cam['pos'][k] for k in range(3)]
    z=sum(v[k]*f[k] for k in range(3));th=math.tan(math.radians(cam['fov'])/2);tw=th*1920/1080
    x=sum(v[k]*rt[k] for k in range(3))/(z*tw);y=sum(v[k]*up[k] for k in range(3))/(z*th)
    return (x*0.5+0.5)*1920,(0.5-y*0.5)*1080
focus={'01':(1330,10,-505),'03':(1330,9,-520),'05':(1545,8,-575),'09':(1712,10,-635),'12':(1712,5,-585),
       '16':(1903,4,-579),'17':(1792,5,-579),'18':(1854,8,-579),'19':(2115,4,-580),'20':(1697,2,-585)}
detail=Image.new('RGB',(1440,320*len(focus)))
for row,(i,p) in enumerate(focus.items()):
    cam=frames['after/'+i]['camera'];x,y=project(cam,p)
    x0=min(max(0,round(x-360)),1920-720);y0=min(max(0,round(y-160)),1080-320)
    for col,stage in enumerate(['before','after']):
        im=Image.open(r/stage/'frames'/(i+'.png'))
        detail.paste(im.crop((x0,y0,x0+720,y0+320)),(720*col,320*row))
detail.save(r/'details.jpg',quality=96,subsampling=0);files.append(r/'details.jpg')
sheet('compare.jpg',[(s,i) for i in jobs['before'] if not i.startswith('tour') for s in ['before','after']],640,2)
sheet('checks.jpg',[('after',i) for i in jobs['after'] if i.startswith('tour')],400,3)
page=Path('tools/v139_page.html').read_text().replace('__JOBS__',json.dumps([v for k,v in jobs['before'].items() if not k.startswith('tour')],ensure_ascii=False))

(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.9-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.9-review.zip') as z:
    assert z.testzip() is None
    for f,h in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==h
print(len(frames),dict(seen),len(files),'verified')
