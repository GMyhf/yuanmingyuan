"""CPU ray attribution for existing native-frame defects; no rendering."""
from pathlib import Path
import json
import bpy,numpy as np
from mathutils import Vector

def inspect(scene,cam,shot,f):
    bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get()
    cfg=json.loads(Path('out/v1332-audit/probe-pixels.json').read_text())[str(shot)]
    corners=cam.data.view_frame(scene=scene);xs=[v.x/-v.z for v in corners];ys=[v.y/-v.z for v in corners]
    rows=[]
    for item in cfg:
        x,y=item['pixel'];u=(x+.5)/scene.render.resolution_x;v=1-(y+.5)/scene.render.resolution_y
        d=cam.matrix_world.to_quaternion() @ Vector((min(xs)+u*(max(xs)-min(xs)),min(ys)+v*(max(ys)-min(ys)),-1));d.normalize();o=cam.matrix_world.translation.copy();hits=[]
        for k in range(3):
            ok,loc,normal,face,obj,matrix=scene.ray_cast(deps,o,d)
            if not ok:break
            mat=obj.data.materials[obj.data.polygons[face].material_index] if obj.type=='MESH' and face>=0 else None
            hits.append({'object':obj.name,'family':mat.get('family') if mat else None,'material':mat.name if mat else None,'face':face,'position':list(loc),'distance':float((loc-cam.matrix_world.translation).length),'object_source_names':obj.get('source_names')})
            o=loc+d*.0002
        rows.append({**item,'hits':hits})
    p=Path('out/v1332-audit')/f'probe-{shot}-{f}.json';p.write_text(json.dumps(rows,indent=2));print('CPU_PROBE_DONE',p,flush=True)
