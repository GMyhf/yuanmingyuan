"""V13.19 校验海晏堂 8/17 十二生肖喷流水效样片，与 V8.3 正片同帧对照并打包。"""
from pathlib import Path
from PIL import Image, ImageStat
import hashlib, json, zipfile
import numpy as np
r=Path('out/v1319'); base=r/'3840'
PAIRS=[('8','0118'),('8','0168'),('17','0063'),('17','0126'),('17','0189')]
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
    A=np.asarray(Image.open(old).convert('RGB')).astype(np.int16)
    B=np.asarray(Image.open(new).convert('RGB')).astype(np.int16)
    assert B.shape==(2160,3840,3)
    im=Image.open(new); assert im.size==(3840,2160) and ImageStat.Stat(im.convert('L')).stddev[0]>10
    d=np.abs(A-B).max(2)
    metrics[f'{shot}/{fr}']=dict(mean=round(float(d.mean()),3),over8=int((d>8).sum()),over16=int((d>16).sum()),max=int(d.max()),share8=round(float((d>8).mean()),4))
    files.append(new)
print('metrics',json.dumps(metrics))
# 对照图：每对上下 960×540
sw,sh=960,540
sheet=Image.new('RGB',(2*sw,3*sh*2),'#183529')
order=[('17','0126'),('17','0063'),('8','0118')]
for k,(shot,fr) in enumerate(order):
    for col,src in enumerate([Path(f'out/v83-film/3840/{shot}/{fr}.png'),base/shot/f'{fr}.png']):
        im=Image.open(src).convert('RGB').resize((sw,sh),Image.Resampling.LANCZOS)
        sheet.paste(im,(col*sw,k*2*sh))
        im2=Image.open(Path(f'out/v83-film/3840/{shot}/{fr}.png') if col==0 else base/shot/f'{fr}.png').convert('RGB').resize((sw,sh),Image.Resampling.LANCZOS)
        sheet.paste(im2,(col*sw,(k*2+1)*sh))
sheet.save(r/'compare.jpg',quality=90);files.append(r/'compare.jpg')
# 细节图：17/0126 喷流局部（4K 坐标 x 1040–2040, y 840–2000）；8/0118 池面局部（x 1040–2800, y 1120–2160）
det=Image.new('RGB',(1440,840+426),'#183529')
def crop_pair(shot,fr,box,outw,dst_y):
    for col,src in enumerate([Path(f'out/v83-film/3840/{shot}/{fr}.png'),base/shot/f'{fr}.png']):
        im=Image.open(src).convert('RGB').crop(box)
        h=round(outw*im.height/im.width)
        det.paste(im.resize((outw,h),Image.Resampling.LANCZOS),(col*outw,dst_y))
crop_pair('17','0126',(1040,840,2040,2000),720,0)
crop_pair('8','0118',(1040,1120,2800,2160),720,840)
det.save(r/'details.jpg',quality=93,subsampling=0);files.append(r/'details.jpg')
# 汇总记录
save('validation.json',dict(frames=[f'{s}/{f}' for s,f in PAIRS],metrics=metrics,files={str(f.relative_to(r)):sha(f) for f in files},log_tail=[l for l in log.splitlines() if 'start ' in l or 'done ' in l][-14:]))
(r/'sources.md').write_bytes(Path('refs/V1319.md').read_bytes());files.append(r/'sources.md')
files.extend([r/'validation.json',r/'render.log'])
page=Path('tools/v1319_page.html').read_text().replace('__PAIRS__',json.dumps([[s,f] for s,f in PAIRS])).replace('__METRICS__',json.dumps(metrics,ensure_ascii=False))
(r/'index.html').write_text(page);files.append(r/'index.html')
save('manifest.json',{str(p.relative_to(r)):sha(p) for p in files})
with zipfile.ZipFile(r/'V13.19-review.zip','w') as z:
    for f in files+[r/'manifest.json']:z.write(f,f.relative_to(r))
with zipfile.ZipFile(r/'V13.19-review.zip') as z:
    assert z.testzip() is None
    for f,h in read('manifest.json').items():assert hashlib.sha256(z.read(f)).hexdigest()==h
print(len(files),'files verified')
