"""CPU-only actual source38 matching/removal/root check; no full scene or rendering."""
from pathlib import Path
import bpy,numpy as np,json,sys,types
from mathutils import Matrix
m=json.loads(Path('out/v1339-source/11.json').read_text());buf=np.memmap('out/v1339-source/11.bin',mode='r',dtype='u1');origin=np.array(m['camera'][12:15]);e=m['meshes'][38]
def read(s,w,t='f4'):return np.frombuffer(buf,t,s[1],s[0]).reshape(-1,w)
p=read(e[0],6)[:,:3];row=read(e[2],19)[0];M=row[:16].reshape(4,4);p=p@M[:3,:3]+M[3,:3];f=read(e[1],3,'i4')
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
mesh=bpy.data.meshes.new('Source38');mesh.from_pydata((p-origin).astype('f4').tolist(),[],f.tolist());mesh.validate();mesh.update();o=bpy.data.objects.new('Source38',mesh);bpy.context.scene.collection.objects.link(o);o.matrix_world=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))
mat=bpy.data.materials.new('CPU ground');mat.use_nodes=True;mat['family']='ground';rgb=mat.node_tree.nodes.new('ShaderNodeRGB');mat.node_tree.links.new(rgb.outputs[0],mat.node_tree.nodes['Principled BSDF'].inputs['Base Color']);mesh.materials.append(mat)
a=json.loads(Path('out/v1345-stills/3840/11/0153.v1337.json').read_text())['enhancement_audit']
mod=types.ModuleType('v1345_integration');mod.apply=lambda scene,origin:a;sys.modules['v1345_integration']=mod
from v1348_bank import apply
result=apply(bpy.context.scene,origin)['v1348_bank'];result['mode']='CPU source38 topology/material/root checks only; full scene invariants checked separately during rendering.';Path('out/v1348/assets-final/runtime-preflight.json').write_text(json.dumps(result,indent=2)+'\n');print('CPU_PATCH_PREFLIGHT_OK',result['matched_source_faces'],result['replacement_faces'])
