from pathlib import Path
import bpy,numpy as np,collections,json
with bpy.data.libraries.load('out/v1331/assets/vegetation.blend',link=False) as (_,d):d.objects=['broad_high']
o=d.objects[0];mesh=o.data;p=np.empty((len(mesh.vertices),3),'f4');mesh.vertices.foreach_get('co',p.ravel());parent=np.arange(len(p),dtype='i4')
def root(i):
 while parent[i]!=i:parent[i]=parent[parent[i]];i=parent[i]
 return int(i)
polys=[f for f in mesh.polygons if f.material_index==1]
for f in polys:
 vs=list(f.vertices);a=root(vs[0])
 for v in vs[1:]:parent[root(v)]=a
parts=collections.defaultdict(list)
for f in polys:parts[root(f.vertices[0])].append(f)
counts=collections.Counter(len(v) for v in parts.values());print('COMPONENTS',len(parts),'FACE_COUNTS',counts.most_common(15))
r=Path('out/v1343/assets');r.mkdir(parents=True,exist_ok=True);leaves=[]
for fs in parts.values():
 if not 4<=len(fs)<=40:continue
 ids=sorted({i for f in fs for i in f.vertices});q=p[ids].astype('f8');q-=q.mean(0);_,_,basis=np.linalg.svd(q,full_matrices=False);v=q@basis.T;length=np.ptp(v[:,0]);width=np.ptp(v[:,1])
 if not (.025<length<.22 and .012<width<length*.9):continue
 # Point the narrower proximal end toward the twig; preserve UVs per loop.
 lo=v[:,0].min();hi=v[:,0].max();a=v[v[:,0]<lo+.25*length,1];b=v[v[:,0]>hi-.25*length,1]
 if len(a)>1 and len(b)>1 and np.ptp(a)>np.ptp(b):v[:,0]*=-1;v[:,2]*=-1
 v[:,0]-=v[:,0].min();lookup={x:i for i,x in enumerate(ids)};uv=mesh.uv_layers.active.data
 leaves.append({'vertices':v.tolist(),'faces':[[lookup[i] for i in f.vertices] for f in fs],'uv':[[list(uv[j].uv) for j in f.loop_indices] for f in fs],'length':float(length),'width':float(width)})
 if len(leaves)==12:break
assert len(leaves)>=6,len(leaves);(r/'leaf-samples.json').write_text(json.dumps(leaves));print('LEAVES',[(len(x['vertices']),len(x['faces']),round(x['length'],3)) for x in leaves])
