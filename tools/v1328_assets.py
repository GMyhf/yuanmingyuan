"""CPU-only preparation of a shared, reduced tree mesh from the existing CC0 asset."""
from pathlib import Path
import bpy,json,hashlib
r=Path('out/v1328/assets');r.mkdir(parents=True,exist_ok=True)
p=r/'tree-review.blend'
assert not p.exists(),'never overwrite a prepared asset'
with bpy.data.libraries.load('out/v92/assets/tree.blend',link=False) as (_,dst):dst.objects=['tree_small_02_LOD1']
o=dst.objects[0];bpy.context.collection.objects.link(o)
bpy.context.view_layer.objects.active=o;o.select_set(True)
before=len(o.data.polygons)
mod=o.modifiers.new('Review aerial reduction','DECIMATE');mod.ratio=.12
bpy.ops.object.modifier_apply(modifier=mod.name)
o.name='Review broadleaf tree'
for im in bpy.data.images:
 if im.filepath and 'tree_small_02' in im.filepath:
  im.filepath=str((Path('out/v92/assets/textures')/Path(im.filepath).name).resolve())
  assert Path(im.filepath).exists();im.pack()
bpy.data.libraries.write(str(p),{o},fake_user=True)
(r/'tree-provenance.json').write_text(json.dumps({'source':'out/v92/assets/tree.blend','object':'tree_small_02_LOD1','license_record':'refs/V92-GUIDE.md','source_faces':before,'review_faces':len(o.data.polygons),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'note':'Visual furnishing/landscape asset; no species-survey claim'},indent=2))
print('TREE_PREPARED',before,len(o.data.polygons),flush=True)
