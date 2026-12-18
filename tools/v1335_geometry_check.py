"""Check the actual re-exported top surfaces, not just the generator code."""
from pathlib import Path
import json,numpy as np
r=Path('out/v1335-export');report=json.loads((r/'source-validation.json').read_text());results={}
def rectangles(root,index):
 m=json.loads((root/'11.json').read_text());b=np.memmap(root/'11.bin',mode='r',dtype='u1');v,f,ins,_,_=m['meshes'][index]
 p=np.frombuffer(b,'f4',v[1],v[0]).reshape(-1,6)[:,:3];faces=np.frombuffer(b,'i4',f[1],f[0]).reshape(-1,3);out=[]
 for row in np.frombuffer(b,'f4',ins[1],ins[0]).reshape(-1,19):
  M=row[:16].reshape(4,4);t=(p@M[:3,:3]+M[3,:3])[faces];top=t[np.ptp(t[:,:,1],axis=1)<1e-5];assert len(top)%2==0
  for pair in top.reshape(-1,6,3):
   a=pair[:,[0,2]];out.append([*a.min(0).astype(float),*a.max(0).astype(float),float(pair[:,1].mean())])
 return out
def union(rs):
 total=0
 for h in set(round(a[4],5) for a in rs):
  a=[q for q in rs if round(q[4],5)==h];xs=sorted(set(q[k] for q in a for k in (0,2)))
  for lo,hi in zip(xs,xs[1:]):
   mid=(lo+hi)/2;ys=sorted((q[1],q[3]) for q in a if q[0]<mid<q[2]);length=0;end=-1e99
   for y0,y1 in ys:length+=max(0,y1-max(y0,end));end=max(end,y1)
   total+=(hi-lo)*length
 return total
def overlap(rs):
 pairs=[]
 for i,a in enumerate(rs):
  for j,b in enumerate(rs[:i]):
   if abs(a[4]-b[4])>1e-5:continue
   area=max(0,min(a[2],b[2])-max(a[0],b[0]))*max(0,min(a[3],b[3])-max(a[1],b[1]))
   if area>1e-5:pairs.append({'rectangles':[j,i],'area':area})
 return pairs
for k in report['regenerated_path_meshes']:
 i=int(k);old=rectangles(Path('out/cycles'),i);new=rectangles(r/'geometry',i);a,b=union(old),union(new);assert abs(a-b)<.01,(i,a,b);oldover=overlap(old);newover=overlap(new);assert not newover,(i,newover)
 results[k]={'old_rectangles':len(old),'new_rectangles':len(new),'old_union_area':a,'new_union_area':b,'old_overlaps':oldover,'new_overlaps':newover}
# Previously observed point now belongs to one top surface.
probe=(1800.4,-435.9);old=rectangles(Path('out/cycles'),613);new=rectangles(r/'geometry',613)
count=lambda rs:int(sum(q[0]<probe[0]<q[2] and q[1]<probe[1]<q[3] for q in rs))
assert count(old)==2 and count(new)==1
(r/'geometry-validation.json').write_text(json.dumps({'passed':True,'meshes':results,'zelan_probe':{'world_xz':probe,'old_surface_count':count(old),'new_surface_count':count(new)}},indent=2));print('EXPORTED_GEOMETRY_PASS',results)
