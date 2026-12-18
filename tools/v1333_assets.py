"""Build three frozen character prototypes on CPU; keep prior assets untouched."""
from pathlib import Path
import bpy,json,numpy as np,hashlib,sys
from v1333_people import build_prototype
root=Path(sys.argv[1] if len(sys.argv)>1 else 'out/v1333/assets');root.mkdir(parents=True,exist_ok=True);dest=root/'actors.blend';assert not dest.exists()
bpy.ops.wm.read_factory_settings(use_empty=True);collections=[];report=[]
for name,boat,color,stride in [('Boatman',True,(.043,.085,.13),1),('Attendant green',False,(.085,.195,.15),1),('Attendant rust',False,(.30,.135,.085),-1)]:
 before=set(bpy.data.objects);actor=build_prototype(boat,color,stride);coll=bpy.data.collections.new(name);bpy.context.scene.collection.children.link(coll)
 for obj in set(bpy.data.objects)-before:
  for owner in list(obj.users_collection):owner.objects.unlink(obj)
  coll.objects.link(obj)
 collections.append(coll);counts={o.name:len(o.data.polygons) for o in coll.objects if o.type=='MESH'};report.append({'actor':name,'objects':len(coll.objects),'faces':sum(counts.values()),'meshes':counts});print('ACTOR_BUILT',name,sum(counts.values()),flush=True)
bpy.data.libraries.write(str(dest),set(collections),fake_user=True)
(root/'manifest.json').write_text(json.dumps({'source':'out/v1331/assets/human-base.obj','human_source_sha256':hashlib.sha256(Path('out/v1331/assets/human-base.obj').read_bytes()).hexdigest(),'historical_scope':'Visual refinement of existing project figures; no new clothing-history attribution.','prototypes':report,'blend_sha256':hashlib.sha256(dest.read_bytes()).hexdigest()},indent=2))
print('ACTORS_READY',flush=True)
