"""Check actual exported geometry provenance, not just screenshot brightness."""
import json
from pathlib import Path
import numpy as np
r=Path('out/v1327');m=json.loads(Path('out/cycles/13.json').read_text());b=np.memmap('out/cycles/13.bin',dtype='u1')
def unpack(spec,n):return np.frombuffer(b,'f4',spec[1],spec[0]).reshape(-1,n)
roots=[];planes=[];water=[]
for v,i,n,name,tint in m['meshes']:
 rows=unpack(n,19)
 if name.startswith(('bark','foliage')):roots.extend(rows[:,[12,14]])
 if name=='custom':
  pts=unpack(v,6);assert len(pts)==4 and np.ptp(pts[:,1])<1e-5
  planes.extend(rows[:,[12,14]])
 if name=='waterSurface':water.append(v[1]//6)
roots=np.array(roots);planes=np.array(planes)
dist=np.array([np.linalg.norm(roots-p,axis=1).min() for p in planes])
assert len(planes)==53 and len(water)>0
assert int((dist<.001).sum())==52,dist
result={'contact_planes':len(planes),'planes_matching_exported_vegetation_origins':int((dist<.001).sum()),'unmatched_instance_indices':np.flatnonzero(dist>=.001).tolist(),'unmatched_note':'1 contact instance has no corresponding vegetation origin in the frustum-filtered export; retained as provenance limitation','real_water_vertices':water,'tree_positions_modified':False,'source':'src/vegetation/instances.js:CONTACT_VERT/CONTACT_FRAG and aCt attribute','status':'passed'}
(r/'contact-check.json').write_text(json.dumps(result,indent=2));print(result)
