"""Audit actual dispatch, collected files, and the first returned frame of each shot."""
from pathlib import Path
from PIL import Image,ImageDraw
from collections import Counter
import json,re
r=Path('out/v1351-film')
plan=json.loads((r/'plan.json').read_text())
seeds={(s['shot'],s['frame']) for s in json.loads((r/'seed-reuse.json').read_text())}
expected={(int(s),f) for s,fs in plan['plan'].items() for f in fs}-seeds
seen={};first={};returned=Counter()
for worker,s,f in re.findall(r' done (\S+) (\d+) (\d+) ',(r/'render.log').read_text()):
    key=int(s),int(f)
    assert key in expected and key not in seen,key
    seen[key]=worker
    p=r/'3840'/s/f'{int(f):04}.png'
    if not p.is_file():continue
    returned[worker]+=1
    first.setdefault(s,p)
sheet=Image.new('RGB',(960,4*298),'#15201e')
for i,s in enumerate(plan['plan']):
    x,y=i%2*480,i//2*298
    if s not in first:continue
    p=first[s]
    with Image.open(p) as im:
        assert im.size==(3840,2160)
        im.load()
        sheet.paste(im.convert('RGB').resize((480,270),Image.Resampling.LANCZOS),(x,y))
    ImageDraw.Draw(sheet).text((x+10,y+275),f'Shot {s} / {p.stem} / {plan["shot_samples"][s]} spp',fill='white')
sheet.save(r/'first-frames.jpg',quality=92)
print('unique',len(seen),'returned',sum(returned.values()),'remaining',len(expected)-len(seen),'shots',list(first),'returned by worker',dict(returned))
