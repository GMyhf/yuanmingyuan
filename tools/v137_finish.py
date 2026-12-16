"""V13.7 校验实景、生成离线对照和校验清单。"""
from pathlib import Path
from PIL import Image,ImageStat
from collections import Counter
import hashlib, json, math, zipfile
r=Path('out/v137')
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
g=read('geometry.json')
jobs={};frames={};files=[];seen=Counter()
for stage,n in [('before',12),('after',23)]:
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
        if i in jobs['before'] and stage=='after':assert d['camera']==frames['before/'+i]['camera']
        im=Image.open(f).convert('RGB');assert im.size==(1920,1080) and ImageStat.Stat(im.convert('L')).stddev[0]>6
        host='sulab' if owners[i].startswith('GPU-') else owners[i];seen[host]+=1
        frames[stage+'/'+i]=dict(camera=d['camera'],host=host,near=d["near"],gpu=d["gpu"],sha256=sha(f))
        files.append(f)
assert len(frames)==35
assert g['cheekFaces']==2 and len(g['banks'])==2
save('validation.json',dict(hosts=dict(seen),frames=frames))
(r/'sources.md').write_bytes(Path('refs/V137.md').read_bytes())
files.extend([r/'sources.md',r/'validation.json',r/'geometry.json'])
def sheet(name,items,w,cols):
    h=round(w*9/16)
    out=Image.new('RGB',(cols*w,h*math.ceil(len(items)/cols)),'#183529')
    for k,(stage,i) in enumerate(items):
        im=Image.open(r/stage/'frames'/(i+'.png')).convert('RGB')
        out.paste(im.resize((w,h),Image.Resampling.LANCZOS),(k%cols*w,k//cols*h))
    out.save(r/name,quality=93);files.append(r/name)

# 保留原始像素，左右两列使用完全相同的裁切框。
crops={'01':(430,335),'03':(700,620),'06':(570,660),'07':(8,500),'10':(675,210),'11':(540,200)}
detail=Image.new('RGB',(1440,320*len(crops)))
for row,(i,(x,y)) in enumerate(crops.items()):
    for col,stage in enumerate(['before','after']):
        im=Image.open(r/stage/'frames'/(i+'.png'))
        detail.paste(im.crop((x,y,x+720,y+320)),(720*col,320*row))
detail.save(r/'details.jpg',quality=96,subsampling=0);files.append(r/'details.jpg')
sheet('compare.jpg',[(s,i) for i in jobs['before'] for s in ['before','after']],640,2)
sheet('checks.jpg',[('after',i) for i in jobs['after'] if i.startswith('tour')],400,3)
page=Path('tools/v137_page.html').read_text().replace('__JOBS__',json.dumps(list(jobs['before'].values()),ensure_ascii=False))

(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.7-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.7-review.zip') as z:
    assert z.testzip() is None
    for f,h in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==h
print(len(frames),dict(seen),len(files),'verified')
