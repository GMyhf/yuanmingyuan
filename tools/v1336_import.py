"""Replace only verified hero triangles and one court slab; preserve every other index."""
from pathlib import Path
import numpy as np,json,hashlib,shutil,itertools,collections
from scipy.spatial import cKDTree
base=Path('out/v1335-export/materials');assets=Path('out/v1336/assets-v2');dest=Path('out/v1336-export');dest.mkdir(exist_ok=True);assert not (dest/'11.json').exists()
m=json.loads((base/'11.json').read_text());a=json.loads((assets/'hero.json').read_text());bb=np.memmap(base/'11.bin',mode='r',dtype='u1');ab=np.memmap(assets/'hero.bin',mode='r',dtype='u1')
def read(buf,spec,width,typ='f4'):return np.frombuffer(buf,typ,spec[1],spec[0]).reshape(-1,width)
targets=collections.defaultdict(list);roles=collections.defaultdict(list)
for e in a['meshes']:
 v,f,ins,name,_=e;role=a['attributes'][str(v[0])]['role']
 if not role.startswith('old_'):continue
 p=read(ab,v,6)[:,:3];tri=p[read(ab,f,3,'i4')];targets[name].append(tri);roles[name].extend([role]*len(tri))
targets={n:np.concatenate(ts).astype('f8') for n,ts in targets.items()};trees={n:cKDTree(t.mean(1)) for n,t in targets.items()};used={n:np.zeros(len(t),bool) for n,t in targets.items()};perms=np.array(list(itertools.permutations(range(3))));removed={};errors=[]
alltarget=np.concatenate(list(targets.values()));low=alltarget.min((0,1))-.002;high=alltarget.max((0,1))+.002
for index,e in enumerate(m['meshes']):
 vs,fs,ins,name,_=e
 if name not in targets:continue
 p=read(bb,vs,6)[:,:3];f=read(bb,fs,3,'i4');rows=read(bb,ins,19);hit=[]
 for ri,row in enumerate(rows):
  M=row[:16].reshape(4,4);q=p@M[:3,:3]+M[3,:3]
  if np.any(q.max(0)<low) or np.any(q.min(0)>high):continue
  center=q[f].mean(1);ids=np.where(((center>=low)&(center<=high)).all(1))[0]
  if not len(ids):continue
  dist,near=trees[name].query(center[ids],k=min(16,len(targets[name])),distance_upper_bound=.002)
  for pos,fi in enumerate(ids):
   options=np.atleast_1d(near[pos]);options=[int(k) for k in options if k<len(targets[name]) and not used[name][k]]
   if not options:continue
   tri=q[f[fi]];best=None
   for k in options:
    err=float(np.linalg.norm(targets[name][k][perms]-tri[None],axis=2).max(1).min())
    if err<.001 and (best is None or err<best[0]):best=(err,k)
   if best is not None:
    err,k=best;used[name][k]=True;hit.append((ri,int(fi)));errors.append(err)
 if hit:
  assert len(rows)==1,('Target removal requires a per-instance split',index,len(rows));removed[index]=[fi for _,fi in hit]
missing={n:int((~v).sum()) for n,v in used.items() if not v.all()};assert not missing,missing
shutil.copyfile(base/'11.bin',dest/'11.bin');result=json.loads(json.dumps(m))
with (dest/'11.bin').open('ab') as out:
 def pack(arr):
  arr=np.asarray(arr);start=out.tell();out.write(arr.tobytes());return[start,arr.size]
 for index,ids in removed.items():
  e=result['meshes'][index];f=read(bb,e[1],3,'i4');keep=np.ones(len(f),bool);keep[ids]=False;e[1]=pack(f[keep])
 for e in a['meshes']:
  meta=a['attributes'][str(e[0][0])]
  if not meta['role'].startswith('new_'):continue
  row=[pack(read(ab,e[0],6)),pack(read(ab,e[1],3,'u4')),pack(read(ab,e[2],19)),e[3],e[4]];result['meshes'].append(row);newmeta=json.loads(json.dumps(meta))
  for key in ('aux','uv','normals'):
   if key in newmeta:newmeta[key]['spec']=pack(read(ab,meta[key]['spec'],meta[key]['width']))
  result['attributes'][str(row[0][0])]=newmeta
(dest/'11.json').write_text(json.dumps(result))
audit=a['audit'];assert audit['footprint_before']==audit['footprint_after'];assert audit['eave_before']==audit['eave_after'] and audit['ridge_before']==audit['ridge_after']
report={'removed_triangles':sum(len(v) for v in removed.values()),'target_triangles':sum(len(t) for t in targets.values()),'removed_by_original_mesh':{k:len(v) for k,v in removed.items()},'max_matching_vertex_error_m':max(errors),'untouched_meshes':len(m['meshes'])-len(removed),'old_mesh_count':len(m['meshes']),'new_mesh_count':len(result['meshes']),'camera_unchanged':result['camera']==m['camera'],'non_target_indices_preserved':True,'audit':audit,'source_normals':'Only newly inserted hero/court meshes have custom normal records; all other old meshes preserve their original behavior.'}
(dest/'replacement-validation.json').write_text(json.dumps(report,indent=2));print(json.dumps({k:v for k,v in report.items() if k!='audit'},indent=2))
