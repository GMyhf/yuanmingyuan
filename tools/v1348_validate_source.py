"""Replicate production Blender mesh.validate and record its surviving topology."""
from pathlib import Path
import bpy,numpy as np,json,collections
root=Path('out/v1348/assets-final');root.mkdir(exist_ok=True)
m=json.loads(Path('out/v1339-source/11.json').read_text());buf=np.memmap('out/v1339-source/11.bin',mode='r',dtype='u1');origin=np.array(m['camera'][12:15]);e=m['meshes'][38]
def read(s,w,t='f4'):return np.frombuffer(buf,t,s[1],s[0]).reshape(-1,w)
p=read(e[0],6)[:,:3];M=read(e[2],19)[0,:16].reshape(4,4);p=p@M[:3,:3]+M[3,:3];f=read(e[1],3,'i4');mesh=bpy.data.meshes.new('Production validation');mesh.vertices.add(len(p));mesh.vertices.foreach_set('co',(p-origin).astype('f4').ravel());mesh.loops.add(f.size);mesh.loops.foreach_set('vertex_index',f.ravel());mesh.polygons.add(len(f));mesh.polygons.foreach_set('loop_start',np.arange(0,f.size,3,dtype='i4'));mesh.validate();mesh.update();ids=np.empty(len(mesh.loops),'i4');mesh.loops.foreach_get('vertex_index',ids);actual=ids.reshape(-1,3);np.save(root/'source38-validated-faces.npy',actual)
counts=collections.Counter(tuple(sorted(row)) for row in actual);missing=[]
for row in f:
 key=tuple(sorted(row))
 if counts[key]:counts[key]-=1
 else:missing.append(row)
missing=np.asarray(missing);norm=np.linalg.norm(np.cross(p[missing[:,1]]-p[missing[:,0]],p[missing[:,2]]-p[missing[:,0]]),axis=1)
report={'source_faces':len(f),'production_surviving_faces':len(actual),'removed_faces':len(missing),'removed_zero_area_faces':int((norm<1e-9).sum()),'removed_repeated_index_faces':int(np.any(np.diff(np.sort(missing,axis=1),axis=1)==0,axis=1).sum()),'production_method':'foreach vertices/loops/polygons then mesh.validate exactly as cycles-render.build','vertices_after':len(mesh.vertices),'vertices_before':len(p)};(root/'source-validation.json').write_text(json.dumps(report,indent=2));print(report)
