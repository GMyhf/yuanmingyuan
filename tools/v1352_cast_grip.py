"""CPU-only geometric check of both new grips against the old pole path."""
from pathlib import Path
import sys,json
import numpy as np
import bpy
root=Path('out/v1352-cast-final' if '--final' in sys.argv else 'out/v1352-cast')
if '--v1354' in sys.argv:root=Path(sys.argv[sys.argv.index('--v1354')+1])
sys.path.insert(0,str(root/'code/16'))
from v1333_people import figure
from v1333_motion import rig
from v1331_grip import pole_transform,POLE_A,POLE_B

def xyz(o):
    a=np.empty((len(o.data.vertices),3),'f')
    o.data.vertices.foreach_get('co',a.ravel())
    return a.astype(float)

def distances(p,axis_points):
    a,b=axis_points
    d=b-a;d/=np.linalg.norm(d)
    q=p-a
    return np.linalg.norm(q-np.outer(q@d,d),axis=1)

bpy.ops.wm.read_factory_settings(use_empty=True)
figure((0,0,0),0,(.04,.08,.13),1,True)
grips=[o for o in bpy.context.scene.objects if o.get('actor_role')=='grip']
pole=next(o for o in bpy.context.scene.objects if o.get('actor_role')=='pole')
assert len(grips)==2
base=np.stack([POLE_A,POLE_B])
rest=xyz(pole)
before=[distances(xyz(o),base) for o in grips]
update=rig(16)
if '--v1354' in sys.argv:
    update(144)
    before=[distances(xyz(o),pole_transform(base,144)) for o in grips]
    assert all(abs(r.min()-.019)<.0005 for r in before)
checks=[]
for f in range(144,192):
    update(f)
    axis=pole_transform(base,f)
    current=[distances(xyz(o),axis) for o in grips]
    checks.append([f,float(np.min(current)-.019),float(np.max(np.abs(np.subtract(before,current)))),float(np.max(abs(xyz(pole)-pole_transform(rest,f))))])
assert min(x[1] for x in checks)>-.0005
assert max(max(x[2:]) for x in checks)<1e-6
(root/'grip.json').write_text(json.dumps(checks))
print('Minimum vertex clearance, maximum radial and pole errors (m):',min(x[1] for x in checks),max(x[2] for x in checks),max(x[3] for x in checks))
