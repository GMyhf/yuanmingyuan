"""V13.26 校验全段重渲帧（8/17/13/16/5/4/11/91/92 共 1884 帧 3840×2160 48 spp，其余 9/90 复用 V8.3），写 validation.json。"""
from pathlib import Path
from PIL import Image, ImageStat
import hashlib, json, re
import numpy as np
r=Path('out/v1326'); base=r/'3840'
PLAN={8:range(210),17:range(210),13:range(210),16:range(210),5:range(210),4:range(210),11:range(204),91:range(210),92:range(210)}
def read(f):return json.loads((r/f).read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
assert (r/'collected').exists(),'queue not collected'
log=(r/'render.log').read_text(); assert 'COLLECTED' in log
err=(r/'render.err').read_text() if (r/'render.err').exists() else ''
# 唯一允许的 Traceback：16:30 sulab 失联导致旧队列 lost worker 抛错（见 docs/V1326_CHANGES.md 事故记录）
tb=[i for i,l in enumerate(err.splitlines()) if l.startswith('Traceback')]
assert len(tb)<=1 and (not tb or tb[0]<12), tb
files=[];counts={};checks=0
for s,frs in PLAN.items():
    d=base/str(s); assert d.exists(),d
    have=sorted(int(p.stem) for p in d.glob('*.png'))
    assert have==list(frs),(s,len(have))
    counts[str(s)]=len(have)
    for f in frs:
        p=d/f'{f:04}.png'
        if f%30==0:
            im=Image.open(p); assert im.size==(3840,2160) and ImageStat.Stat(im.convert('L')).stddev[0]>8,(s,f)
            checks+=1
        files.append(p)
print('frames',sum(counts.values()),'sampled-checks',checks)
val=dict(frames=counts,total=sum(counts.values()),reused={'90':'out/v83-film/3840/90 (144)','9':'out/v83-film/3840/9 (228, 108–335)'},
         film_frames_total=2220,spp=48,width=3840,height=2160,
         log_tail=[l for l in log.splitlines() if 'start ' in l or 'done ' in l][-12:],
         film=sha(r/'yuanmingyuan-v1326-4k.mp4') if (r/'yuanmingyuan-v1326-4k.mp4').exists() else None)
(r/'validation.json').write_text(json.dumps(val,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(val['frames']), 'validated')
