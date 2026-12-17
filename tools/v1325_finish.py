"""V13.25 校验 91/92 室内案头水面样片，与 V5 正片同帧对照并打包。"""
from pathlib import Path
from PIL import Image, ImageStat
import hashlib, json, zipfile
import numpy as np
r=Path('out/v1325'); base=r/'3840'
PAIRS=[('91','0054'),('91','0105'),('91','0168'),('92','0036'),('92','0105'),('92','0168')]
BASE={'91':Path('out/v5-film/3840/91'),'92':Path('out/v5-film/3840/92')}
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
assert (r/'collected').exists(),'queue not collected'
log=(r/'render.log').read_text(); assert 'COLLECTED' in log
err=(r/'render.err').read_text() if (r/'render.err').exists() else ''
assert 'Traceback' not in err
metrics={};files=[]
for shot,fr in PAIRS:
    new=base/shot/f'{fr}.png'; old=BASE[shot]/f'{fr}.png'
    assert new.exists(),new
    A=Image.open(old).convert('RGB'); B=Image.open(new)
    assert B.size==(3840,2160) and ImageStat.Stat(B.convert('L')).stddev[0]>8
    a=np.asarray(A).astype(np.int16); b=np.asarray(B).astype(np.int16)
    d=np.abs(a-b).max(2)
    metrics[f'{shot}/{fr}']=dict(mean=round(float(d.mean()),3),over8=int((d>8).sum()),over16=int((d>16).sum()),max=int(d.max()),share8=round(float((d>8).mean()),4))
    files.append(new)
print('metrics',json.dumps(metrics))
sw,sh=560,315
sheet=Image.new('RGB',(2*sw,len(PAIRS)*2*sh),'#183529')
for k,(shot,fr) in enumerate(PAIRS):
    for col,src in enumerate([BASE[shot]/f'{fr}.png',base/shot/f'{fr}.png']):
        for row in (0,1):
            sheet.paste(Image.open(src).convert('RGB').resize((sw,sh),Image.Resampling.LANCZOS),(col*sw,(k*2+row)*sh))
sheet.save(r/'compare.jpg',quality=90);files.append(r/'compare.jpg')
det=Image.new('RGB',(1440,176+650+650),'#183529')
def block(y,shot,fr,box,outw,outh):
    for col,src in enumerate([BASE[shot]/f'{fr}.png',base/shot/f'{fr}.png']):
        im=Image.open(src).convert('RGB').crop(box)
        det.paste(im.resize((outw,outh),Image.Resampling.LANCZOS),(col*outw,y))
block(0,'91','0105',(480,1240,3260,1920),720,176)
block(176,'92','0036',(2400,0,3840,1300),720,650)
block(176+650,'92','0105',(2400,0,3840,1300),720,650)
det.save(r/'details.jpg',quality=93,subsampling=0);files.append(r/'details.jpg')
save('validation.json',dict(frames=[f'{s}/{f}' for s,f in PAIRS],baseline={k:str(v) for k,v in BASE.items()},metrics=metrics,files={str(f.relative_to(r)):sha(f) for f in files},log_tail=[l for l in log.splitlines() if 'start ' in l or 'done ' in l][-16:]))
(r/'sources.md').write_bytes(Path('refs/V1325.md').read_bytes());files.append(r/'sources.md')
files.extend([r/'validation.json',r/'render.log'])
page=Path('tools/v1325_page.html').read_text().replace('__PAIRS__',json.dumps([[s,f] for s,f in PAIRS])).replace('__METRICS__',json.dumps(metrics,ensure_ascii=False))
(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.25-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.25-review.zip') as z:
    assert z.testzip() is None
    for f,h in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==h
print(len(files),'files verified')
