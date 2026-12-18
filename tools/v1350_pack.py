from pathlib import Path
import bpy,json,numpy as np
root=Path('out/v1350/assets');models=[]
for key in ['rock_07','rock_09','namaqualand_boulder_05']:
 file=Path('out/v12/library')/key/(key+'.blend')
 with bpy.data.libraries.load(str(file),link=False) as (src,dst):
  names=[n for n in src.objects if n.endswith('LOD1')];print(key,src.objects,flush=True);dst.objects=[names[0] if names else key+'_LOD0']
 obj=dst.objects[0];mesh=obj.data;p=np.empty((len(mesh.vertices),3),'f4');mesh.vertices.foreach_get('co',p.ravel());obj.name='V1350 '+key
 for mat in mesh.materials:
  if mat and mat.node_tree:
   for node in mat.node_tree.nodes:
    if node.type=='TEX_IMAGE' and node.image:
     img=node.image
     if not img.packed_file:img.filepath=bpy.path.abspath(img.filepath,library=img.library)
     if not img.packed_file and not Path(img.filepath).exists():
      found=list((file.parent/'textures').rglob(Path(img.filepath).name));assert len(found)==1,(img.filepath,found);img.filepath=str(found[0].resolve())
     if not img.packed_file:img.pack()
 bpy.data.libraries.write(str(root/(key+'.blend')),{obj},path_remap='RELATIVE_ALL',fake_user=True,compress=True)
 models.append({'asset':key,'object':obj.name,'vertices':len(p),'faces':len(mesh.polygons),'min':p.min(0).tolist(),'max':p.max(0).tolist(),'matrix_world':[list(row) for row in obj.matrix_world]})
(root/'rocks.json').write_text(json.dumps(models,indent=2));print(models)
