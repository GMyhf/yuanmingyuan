"""Check design-field selection against actual exported terrain without rendering."""
from pathlib import Path
import json,sys,numpy as np
from v1347_bank import weights
root=Path('out/v1339-source');meta=json.loads((root/'11.json').read_text());binary=np.memmap(root/'11.bin',mode='r',dtype='u1');rows=[]
for idx,(vs,fs,ins,name,_) in enumerate(meta['meshes']):
 if name!='terrainGround':continue
 p=np.frombuffer(binary,'f4',vs[1],vs[0]).reshape(-1,6)[:,:3];f=np.frombuffer(binary,'i4',fs[1],fs[0]).reshape(-1,3)
 for inst in np.frombuffer(binary,'f4',ins[1],ins[0]).reshape(-1,19):
  M=inst[:16].reshape(4,4);q=p@M[:3,:3]+M[3,:3];band,dz=weights(q[:,0],q[:,2],q[:,1]);wet=np.unique(f[q[f,1].min(1)<=.05]);dz[wet]=0
  assert np.all(dz>=0),"Unexpected downward displacement"
  ids=np.where(dz>1e-7)[0]
  if len(ids):rows.append({'mesh':idx,'potential_vertices':len(ids),'max_raise_m':float(dz.max()),'wet_affected':int(np.count_nonzero(dz[wet]))})
assert rows and not any(r['wet_affected'] for r in rows)
Path(sys.argv[1] if len(sys.argv)>1 else 'out/v1347/assets/terrain-preflight.json').write_text(json.dumps({'phase':'before runtime6m root protection','ground':rows,'potential_vertices':sum(r['potential_vertices'] for r in rows),'max_raise_m':max(r['max_raise_m'] for r in rows)},indent=2));print('TERRAIN_PREFLIGHT',len(rows),sum(r['potential_vertices'] for r in rows),max(r['max_raise_m'] for r in rows))
