"""V13.8 校验实景、生成离线对照和校验清单。"""
from pathlib import Path
from PIL import Image,ImageStat
from collections import Counter
import hashlib, json, math, zipfile
r=Path('out/v138')
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
g=read('check.json');assert g['pass'],[c['id'] for c in g['checks'] if not c['pass']]
jobs={};frames={};files=[];seen=Counter()
EXEMPT={'04','05','tour18'}   # 第18景机位变更正是本轮交付物
for stage,n in [('before',19),('after',26)]:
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
        assert d['worker']=='v138'
        assert job==d['job'] and len(d['modules'])==12 and d['phase']['year']==1790
        assert not any(any(s in m for s in ('[uncaught]','[error]','构建出错','Shader Error','threw during build')) for m in d['logs'])
        if 'tour' in job:assert d['camera']['id']==job['tour']
        elif 'shotId' in job:assert d['camera']['id']==job['shotId']
        else:assert all(d['camera'][k]==v for k,v in job['camera'].items())
        if i in jobs['before'] and stage=='after' and i not in EXEMPT:assert d['camera']==frames['before/'+i]['camera']
        if i=='05':assert d['hiddenMaterials']>0
        im=Image.open(f).convert('RGB');assert im.size==(1920,1080) and ImageStat.Stat(im.convert('L')).stddev[0]>6
        host='sulab' if owners[i].startswith('GPU-') else owners[i];seen[host]+=1
        frames[stage+'/'+i]=dict(camera=d['camera'],host=host,near=d['near'],gpu=d['gpu'],sha256=sha(f))
        files.append(f)
assert len(frames)==45
# 待核项反向断言：B 闸零改动
b=read('before/frames/01.json');a=read('after/frames/01.json')
for k in ('runs','gates','waterGates'):assert len(a['gardenWall'][k])==len(b['gardenWall'][k]),k
assert not any(s.get('building')=='蓬岛正殿' for s in a['plaqueSlots'])
assert a['zhengjue']==b['zhengjue']
shot18=dict(before=frames['before/04']['camera'],after=frames['after/04']['camera'],tour18=frames['after/tour18']['camera'])
save('validation.json',dict(hosts=dict(seen),frames=frames,shot18Camera=shot18,
    pending=dict(gardenWall={k:len(a['gardenWall'][k]) for k in ('runs','gates','waterGates')},zhengjue=a['zhengjue'],pengdaoPlaqueSlots=[s['building'] for s in a['plaqueSlots'] if '蓬岛' in str(s.get('building'))]),
    check=dict(passed=sum(c['pass'] for c in g['checks']),total=len(g['checks']))))
(r/'sources.md').write_bytes(Path('refs/V138.md').read_bytes())
files.extend([r/'sources.md',r/'validation.json',r/'check.json',r/'junction.json',r/'occlusion.json'])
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
focus={'01':(0,6.8,138.7),'02':(5.8,6.8,138.7),'03':(0,6.8,138.7),'04':(1712,6.9,-606),'05':(1712,6.9,-606),
       '13':(798,1.0,-21),'14':(798,1.0,-21),'15':(1322,5,1158),'16':(1322,5,1158),'17':(0,9,218),'18':(0.6,9,218)}
detail=Image.new('RGB',(1440,320*len(focus)))
for row,(i,p) in enumerate(focus.items()):
    cam=frames['after/'+i]['camera'];x,y=project(cam,p)
    x0=min(max(0,round(x-360)),1920-720);y0=min(max(0,round(y-160)),1080-320)
    for col,stage in enumerate(['before','after']):
        im=Image.open(r/stage/'frames'/(i+'.png'))
        detail.paste(im.crop((x0,y0,x0+720,y0+320)),(720*col,320*row))
detail.save(r/'details.jpg',quality=96,subsampling=0);files.append(r/'details.jpg')
sheet('compare.jpg',[(s,i) for i in jobs['before'] for s in ['before','after']],640,2)
sheet('checks.jpg',[('after',i) for i in jobs['after'] if i.startswith('tour')],400,3)
page=Path('tools/v138_page.html').read_text().replace('__JOBS__',json.dumps([v for k,v in jobs['before'].items() if not k.startswith('tour')],ensure_ascii=False))

(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.8-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.8-review.zip') as z:
    assert z.testzip() is None
    for f,h in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==h
print(len(frames),dict(seen),len(files),'verified')
