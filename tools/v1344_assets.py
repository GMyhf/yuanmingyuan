"""Pack unmodified author LOD1 geometry/materials for a controlled local review."""
from pathlib import Path
import bpy,numpy as np,json,hashlib
r=Path('out/v1344/assets');r.mkdir(parents=True,exist_ok=True);manifest=json.loads(Path('out/v1344/downloads/manifest.json').read_text());reports=[]
for name in ('island_tree_01','island_tree_02','jacaranda_tree'):
 out=r/f'{name}.blend';assert not out.exists();bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.use_scripts_auto_execute=False;folder=Path('out/v1344/downloads')/name
 with bpy.data.libraries.load(str(folder/'source.blend'),link=False) as (_,d):d.objects=[name+'_LOD1']
 o=d.objects[0];assert o.type=='MESH' and not o.modifiers;o.name='V1344 '+name
 images=[]
 for im in bpy.data.images:
  if not im.filepath or im.source in ('GENERATED','VIEWER'):continue
  candidate=folder/'textures'/Path(im.filepath).name
  if not candidate.is_file():
   hits=list(folder.rglob(Path(im.filepath).name));assert len(hits)==1,(name,im.name,im.filepath,hits);candidate=hits[0]
  im.filepath=str(candidate.resolve());im.pack();images.append({'name':im.name,'file':str(candidate),'sha256':hashlib.sha256(candidate.read_bytes()).hexdigest()})
 p=np.empty((len(o.data.vertices),3),'f4');o.data.vertices.foreach_get('co',p.ravel());M=np.array(o.matrix_world);q=np.c_[p,np.ones(len(p))]@M.T
 report={'name':name,'object':o.name,'LOD':1,'vertices':len(p),'faces':len(o.data.polygons),'local_min':p.min(0).tolist(),'local_max':p.max(0).tolist(),'world_min':q[:,:3].min(0).tolist(),'world_max':q[:,:3].max(0).tolist(),'matrix':[list(row) for row in o.matrix_world],'materials':[m.name for m in o.data.materials],'images':images,'source_mesh_sha256':hashlib.sha256(p.tobytes()).hexdigest(),'source_metadata':manifest[name]['metadata'],'original_geometry_unmodified':True}
 assert images;assert np.isfinite(p).all();bpy.data.libraries.write(str(out),{o},fake_user=True);reports.append(report);print('PACKED',name,len(p),len(o.data.polygons),len(images),flush=True)
(r/'models.json').write_text(json.dumps({'models':reports,'texture_resolution':'1k for initial review','license_record':'out/v1344/catalog/license-text.txt','modeling_changes':'none; source LOD1 and materials preserved','species_or_site_adoption':'none; independent visual candidates only'},ensure_ascii=False,indent=2))
