"""Run with out/studio-env/bin/python, no rendering."""
import bpy,json
from pathlib import Path
root=Path('out/v12').resolve()
report={}
for f in sorted(root.glob('library/*/*.blend')):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(str(f)) as (src,dst):
        dst.objects=src.objects
    meshes=[o for o in dst.objects if o and o.type=='MESH']
    missing=[i.filepath for i in bpy.data.images if i.source=='FILE' and not i.packed_file and not Path(bpy.path.abspath(i.filepath)).is_file()]
    report[f.stem]=dict(objects=len(meshes),faces=sum(len(o.data.polygons) for o in meshes),missing=missing)
    print(f.stem,report[f.stem],flush=True)
(root/'meshes.json').write_text(json.dumps(report,indent=2))
