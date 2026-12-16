"""V13.3 离线总图、配准残差及同机位检查。"""
from pathlib import Path
from PIL import Image,ImageStat,ImageChops
import numpy as np
import json,math,hashlib,zipfile,csv
from collections import Counter
r=Path('out/v133')
def read(file):return json.loads((r/file).read_text())
def save(file,data):(r/file).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
def sha(file):return hashlib.sha256(file.read_bytes()).hexdigest()
geo=read('geometry.json')
sites={s['name']:s['center'] for s in geo['sites']}
def fit(label,points,n):
    # x + iz = (a + ib)(u + iv) + c + id
    p=np.array([complex(u,v) for name,u,v in points])
    q=np.array([complex(*sites[name]) for name,u,v in points])
    k,t=np.linalg.lstsq(np.stack([p[:n],np.ones(n)],axis=1),q[:n],rcond=None)[0]
    e=k*p+t-q
    rows=[dict(name=name,uv=[u,v],xz=sites[name],role='控制' if i<n else '独立检查',dx=round(a.real,1),dz=round(a.imag,1),distance=round(abs(a),1)) for i,((name,u,v),a) in enumerate(zip(points,e))]
    return dict(label=label,matrix=[k.real,k.imag,-k.imag,k.real,t.real,t.imag],scale=abs(k),angle=math.degrees(np.angle(k)),rmse=[round(float(np.mean(abs(v)**2)**.5),1) for v in (e[:n],e[n:])],rows=rows)
layers=[
 fit('MIT 四十景方位图',[('后湖',229,322),('福海',496,211),('正大光明殿',234,443),('九州清晏',233,375),('上下天光',228,277),('前湖',234,409),('方壶胜境',485,73)],3),
 fit('公园 2023 导览图',[('后湖',323,415),('福海',544,295),('海岳开襟',705,264),('黄花阵（万花阵）',650,152),('谐奇趣',657,195),('含经堂',792,303),('大水法',768,163),('正觉寺',678,596),('大宫门',334,553),('九州清晏',328,456),('正大光明殿',332,513)],4)]
save('registration.json',layers)
with (r/'anchors.csv').open('w',encoding='utf-8-sig') as f:
    w=csv.writer(f);w.writerow(['图源','景名','用途','图u','图v','模型X','模型Z','投影减模型X','投影减模型Z','距离（模型米）'])
    for layer in layers:
        for a in layer['rows']:w.writerow([layer['label'],a['name'],a['role'],*a['uv'],*a['xz'],a['dx'],a['dz'],a['distance']])
print([(l['label'],l['rmse']) for l in layers])
for src,dst,width in [('park.jpg','park.png',1400),('map.gif','map.png',622),('gardens.gif','gardens.png',622)]:
    im=Image.open(r/'research'/src).convert('RGBA')
    im.resize((width,round(im.height*width/im.width)),Image.Resampling.LANCZOS).save(r/'research'/dst)
checks={}; pairs=read('before/views.json'); assert len(pairs)==12
overview=Image.new('RGB',(1200,900));tour=Image.new('RGB',(1200,845))
for stage,n in [('before',12),('after',32)]:
    base=r/stage
    assert (base/'collected').exists()
    jobs=read(stage+'/views.json');owners=read(stage+'/owners.json')
    assert len(jobs)==len(owners)==n and jobs[:12]==pairs
    assert {p.stem for p in (base/'frames').glob('*.png')}==set(owners)
    checks[stage]=dict(owners=dict(Counter(owners.values())),frames={})
    for j,job in enumerate(jobs):
        i=job['id'];f=base/'frames'/(i+'.png');d=read(stage+'/frames/'+i+'.json')
        assert d['job']==job and i in owners and len(d['modules'])==12
        assert not any(any(k in s for k in ['[uncaught]','构建出错','threw during build','Shader Error','[error]']) for s in d['logs'])
        assert d['phase']['year']==1790 and all(a['included']==(a['from']<=1790) for a in d['phase']['decisions'])
        assert abs(d['zhengjue']['northWallZ']-d['zhengjue']['templeRearZ'])<1e-6
        main=next(b for b in d['buildings'] if b['name']=='海岳开襟正楼')
        assert abs(main['min'][1]-d['haiyue']['levels'][1])<1e-5
        im=Image.open(f).convert('RGB');assert im.size==(1920,1080)
        assert ImageStat.Stat(im.convert('L')).stddev[0]>5
        row=dict(sha256=sha(f),camera=d['camera'],owner=owners[i])
        checks[stage]['frames'][i]=row
        if j<12:
            assert all(d['camera'][k]==v for k,v in job['camera'].items())
            if stage=='after':
                assert d['camera']==checks['before']['frames'][i]['camera']
                prev=Image.open(r/'before/frames'/f.name).convert('RGB')
                row['mean_absolute_rgb_difference']=sum(ImageStat.Stat(ImageChops.difference(prev,im)).mean)/3
                overview.paste(im.resize((400,225)),(j%3*400,j//3*225))
                im.resize((640,360)).save(r/(i+'.jpg'),quality=90)
        else:
            assert d['camera']['id']==job['tour']==j-11
            tour.paste(im.resize((300,169)),((j-12)%4*300,(j-12)//4*169))
overview.save(r/'overview.jpg',quality=92);tour.save(r/'tour.jpg',quality=92)
save('validation.json',checks)
print('validated',[(s,c['owners']) for s,c in checks.items()])
if not Path('tools/v133_page.html').exists():raise SystemExit
page=Path('tools/v133_page.html').read_text()
for key,obj in [('MAP',geo),('FITS',layers),('PAIRS',pairs)]:
    page=page.replace('__'+key+'__',json.dumps(obj,ensure_ascii=False,separators=(',',':')))
(r/'index.html').write_text(page.replace('__URLS__',"['research/map.png','research/park.png']"))
offline=page.replace('__URLS__','[null,null]').encode()
(r/'sources.md').write_bytes(Path('refs/V133.md').read_bytes())
files=[r/p for p in ['index.html','overview.jpg','tour.jpg','anchors.csv','validation.json','registration.json','geometry.json','ground.png','sources.md']]
files.extend(r/(j['id']+'.jpg') for j in pairs)
for s in checks:
    files.extend(r/s/f for f in ['views.json','source-manifest.json','owners.json'])
    files.extend(r/s/'frames'/(j['id']+'.png') for j in pairs)
manifest={str(f.relative_to(r)):sha(f) for f in files}
save('manifest.json',manifest)
manifest['index.html']=hashlib.sha256(offline).hexdigest()
with zipfile.ZipFile(r/'V13.3-review.zip','w',zipfile.ZIP_STORED) as z:
    z.writestr('index.html',offline)
    z.writestr('manifest.json',json.dumps(manifest,indent=2))
    for f in files[1:]:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.3-review.zip') as z:
    assert z.testzip() is None
    for name,h in json.loads(z.read('manifest.json')).items():assert hashlib.sha256(z.read(name)).hexdigest()==h
print('verified',len(files),'files')
