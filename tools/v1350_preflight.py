"""Use the production mesh builder/validate path for actual bank-source matching."""
from pathlib import Path
import bpy,numpy as np,json
from mathutils import Matrix
from v1350_landscape import remove_stones
m=json.loads(Path('out/v1339-source/11.json').read_text());buf=np.memmap('out/v1339-source/11.bin',mode='r',dtype='u1');origin=np.array(m['camera'][12:15]);pall=[];fall=[];count=0
for vs,fs,ins,name,_ in m['meshes']:
 if not name.startswith('stoneQingshi'):continue
 p=np.frombuffer(buf,'f4',vs[1],vs[0]).reshape(-1,6)[:,:3];f=np.frombuffer(buf,'i4',fs[1],fs[0]).reshape(-1,3)
 for row in np.frombuffer(buf,'f4',ins[1],ins[0]).reshape(-1,19):
  x,h,z=row[12:15]
  if not (1400<x<1970 and -340<z<240):continue
  M=row[:16].reshape(4,4);q=p@M[:3,:3]+M[3,:3];pall.append(q);fall.append(f+count);count+=len(q)
p=np.concatenate(pall);f=np.concatenate(fall);bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False);mesh=bpy.data.meshes.new('Production bank');mesh.vertices.add(len(p));mesh.vertices.foreach_set('co',(p-origin).astype('f4').ravel());mesh.loops.add(f.size);mesh.loops.foreach_set('vertex_index',f.ravel());mesh.polygons.add(len(f));mesh.polygons.foreach_set('loop_start',np.arange(0,f.size,3,dtype='i4'));mesh.validate();mesh.update();mat=bpy.data.materials.new('bank');mat['family']='stone';mesh.materials.append(mat);o=bpy.data.objects.new('Production bank',mesh);bpy.context.scene.collection.objects.link(o);o.matrix_world=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)));bpy.context.view_layer.update();result=remove_stones(bpy.context.scene,origin);Path('out/v1350/assets/stone-preflight.json').write_text(json.dumps(result,indent=2));print('STONE_PREFLIGHT_OK',result['matched_faces'],result['max_error_m'])
