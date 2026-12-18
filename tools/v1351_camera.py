"""Extend the reviewed V13.49 B move to shot length on CPU. No image generation."""
import json,math
from pathlib import Path
r=Path('out/v1351-review')
cfg=json.loads(Path('out/v1349/assets/motion-cases.json').read_text())
def ease(f):
    t=f/203
    return t*t*(3-2*t)
anchor=cfg['cameras']['150']
ref=cfg['cameras']['126']
velocity=[(a-b)/(ease(126)-ease(150)) for a,b in zip(ref['position'],anchor['position'])]
assert abs(math.dist(velocity,[0]*3)-math.sqrt(35**2+18**2+65**2))<.001
errors=[]
for frame in range(204):
    key=str(frame)
    pose=anchor.copy()
    for field in ('position','target'):
        pose[field]=[c+v*(ease(frame)-ease(150)) for c,v in zip(anchor[field],velocity)]
    case=dict(camera=key,landscape=True,scene_time=frame)
    if key in cfg['cases']:
        assert cfg['cases'][key]==case
        errors.append(max(math.dist(pose[k],cfg['cameras'][key][k]) for k in ('position','target')))
        assert pose['lens']==cfg['cameras'][key]['lens']
    else:
        cfg['cases'][key]=case
        cfg['cameras'][key]=pose
assert len(errors)==48 and max(errors)<1e-7
cfg['note']='Proposed complete V13.49 camera path, awaiting visual selection. No V13.50 assets.'
cfg['motion_review'].update(frames=list(range(204)),source_time='0–203',foliage='Static, no wind')
(r/'proposed-camera.json').write_text(json.dumps(cfg,indent=2))
print('Matched original poses:',len(errors),'max error in metres:',max(errors))
