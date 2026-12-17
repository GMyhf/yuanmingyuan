"""V13.21 校验 16 舟行福海贴水水面样片，与 V8.3 正片同帧对照并打包。"""
from pathlib import Path
from PIL import Image, ImageStat
import hashlib, json, zipfile
import numpy as np
r=Path('out/v1321'); base=r/'3840'
PAIRS=[('16','0054'),('16','0084'),('16','0105')]
BOX={'0054':(0,1300,1920,2160),'0084':(0,1300,1920,2160),'0105':(0,1250,1920,2160)}
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(name,data):(r/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
assert (r/'collected').exists(),'queue not collected'
log=(r/'render.log').read_text(); assert 'COLLECTED' in log
err=(r/'render.err').read_text() if (r/'render.err').exists() else ''
assert 'Traceback' not in err
metrics={};files=[]
for shot,fr in PAIRS:
    new=base/shot/f'{fr}.png'; old=Path(f'out/v83-film/3840/{shot}/{fr}.png')
    assert new.exists(),new
    A=Image.open(old).convert('RGB'); B=Image.open(new)
    assert B.size==(3840,2160) and ImageStat.Stat(B.convert('L')).stddev[0]>8
    a=np.asarray(A).astype(np.int16); b=np.asarray(B).astype(np.int16)
    d=np.abs(a-b).max(2)
    metrics[f'{shot}/{fr}']=dict(mean=round(float(d.mean()),3),over8=int((d>8).sum()),over16=int((d>16).sum()),max=int(d.max()),share8=round(float((d>8).mean()),4))
    files.append(new)
print('metrics',json.dumps(metrics))
# compare.jpg：三对上下 960×540
sw,sh=960,540
sheet=Image.new('RGB',(2*sw,3*2*sh),'#183529')
for k,(shot,fr) in enumerate(PAIRS):
    for col,src in enumerate([Path(f'out/v83-film/3840/{shot}/{fr}.png'),base/shot/f'{fr}.png']):
        for row in (0,1):
            im=Image.open(src).convert('RGB').resize((sw,sh),Image.Resampling.LANCZOS)
            sheet.paste(im,(col*sw,(k*2+row)*sh))
sheet.save(r/'compare.jpg',quality=90);files.append(r/'compare.jpg')
# details.jpg：每帧水面局部（4K 裁切）上排基线 / 下排水效，左右并排
det=Image.new('RGB',(1440,985),'#183529'); y=0
for shot,fr in PAIRS:
    box=BOX[fr]; ch=round(720*(box[3]-box[1])/(box[2]-box[0]))
    for col,src in enumerate([Path(f'out/v83-film/3840/{shot}/{fr}.png'),base/shot/f'{fr}.png']):
        im=Image.open(src).convert('RGB').crop(box).resize((720,ch),Image.Resampling.LANCZOS)
        det.paste(im,(col*720,y))
    y+=ch
det.save(r/'details.jpg',quality=93,subsampling=0);files.append(r/'details.jpg')
save('validation.json',dict(frames=[f'{s}/{f}' for s,f in PAIRS],metrics=metrics,files={str(f.relative_to(r)):sha(f) for f in files},log_tail=[l for l in log.splitlines() if 'start ' in l or 'done ' in l][-14:]))
(r/'sources.md').write_bytes(Path('refs/V1321.md').read_bytes());files.append(r/'sources.md')
files.extend([r/'validation.json',r/'render.log'])
page=Path('tools/v1321_page.html').read_text().replace('__PAIRS__',json.dumps([[s,f] for s,f in PAIRS])).replace('__METRICS__',json.dumps(metrics,ensure_ascii=False))
(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.21-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.21-review.zip') as z:
    assert z.testzip() is None
    for f,h in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==h
print(len(files),'files verified')
