"""Select a small, separated foreground broadleaf group in the frozen B camera."""
from pathlib import Path
import numpy as np,json
m=json.loads(Path('out/v1339-source/11.json').read_text());b=np.memmap('out/v1339-source/11.bin',dtype='u1',mode='r');c=json.loads(Path('out/v1339-stills/3840/11/0153.v1337.json').read_text());origin=np.array(m['camera'][12:15]);iv=np.linalg.inv(np.array(c['matrix_world']));fp=1600*c['lens']/36;sites={}
for vs,fs,ins,name,_ in m['meshes']:
 if not name.startswith(('bark','foliage')):continue
 verts=np.frombuffer(b,'f4',vs[1],vs[0]).reshape(-1,6)[:,:3]
 for row in np.frombuffer(b,'f4',ins[1],ins[0]).reshape(-1,19):
  pos=row[12:15];key=tuple(np.round(pos-origin,3));species=name.split('-')[1] if '-' in name else name
  if species in ('pine','bai','shrub','thicket','bamboo'):continue
  x,y,z=pos
  if not (1750<x<1920 and -300<z< -90):continue
  M=row[:16].reshape(4,4);q=verts@M[:3,:3]+M[3,:3]
  if key not in sites:sites[key]={'root':(np.array(key)+origin).tolist(),'min':q.min(0),'max':q.max(0)}
  else:sites[key]['min']=np.minimum(sites[key]['min'],q.min(0));sites[key]['max']=np.maximum(sites[key]['max'],q.max(0))
def project(p):
 p=np.asarray(p);local=np.c_[p[:,0]-origin[0],origin[2]-p[:,2],p[:,1]-origin[1]];q=np.c_[local,np.ones(len(p))]@iv.T;return np.c_[800+fp*q[:,0]/-q[:,2],450-fp*q[:,1]/-q[:,2]]
candidates=[]
for k,d in sites.items():
 p=np.array(d['root']);height=min(28,d['max'][1]-p[1]);uv=project([p])[0]
 if 7<height<22 and 730<uv[0]<1210 and 725<uv[1]<790:
  d.update(height=float(height),screen_root=uv.tolist(),local_root=list(k));d['min']=d['min'].tolist();d['max']=d['max'].tolist();candidates.append(d)
chosen=[]
# Even spatial coverage, not a dense new hedge.
for aim in ([800,750],[875,755],[1030,755],[1120,745],[840,725],[1050,725],[970,770],[1160,720]):
 for d in sorted(candidates,key=lambda d:np.linalg.norm(np.array(d['screen_root'])-aim)):
  if d in chosen or any(np.linalg.norm(np.array(d['root'])[[0,2]]-np.array(x['root'])[[0,2]])<12 for x in chosen):continue
  chosen.append(d);break
assert 6<=len(chosen)<=8,len(chosen)
r=Path('out/v1342/assets');r.mkdir(parents=True,exist_ok=True);assert not (r/'selection.json').exists();(r/'selection.json').write_text(json.dumps({'trees':chosen,'camera_reference':'out/v1339-stills/3840/11/0153.v1337.json','preview_size':[1600,900],'selection_scope':str(len(chosen))+' existing broadleaf roots in foreground; no new planting'},indent=2));print([(x['root'],x['screen_root']) for x in chosen])
