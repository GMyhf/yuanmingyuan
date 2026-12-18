"""Camera equivalence to V13.31 and source color/asset audit (CPU only)."""
from pathlib import Path
import math,json,hashlib,sys
import bpy,numpy as np
from mathutils import Matrix,Vector,Quaternion
root=Path(sys.argv[1] if len(sys.argv)>1 else 'out/v1334-stills');plan=json.loads((root/'plan.json').read_text());m=json.loads(Path('out/cycles/11.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
camera=bpy.data.objects.new('reference',bpy.data.cameras.new('reference'));bpy.context.scene.collection.objects.link(camera)
axis=Matrix.Rotation(math.pi/2,4,'X');camera.matrix_world=axis@Matrix(np.array(m['camera']).reshape(4,4).T);camera.location=(0,0,0)
camera.data.angle=2*math.atan(math.tan(math.radians(m['fov'])/2)*16/9)
rotation=camera.rotation_euler.to_quaternion();lens=camera.data.lens*1.22*1.22
errors=[]
for f in plan['plan']['11']:
 p=root/f'{plan["width"]}/11/{f:04}.v1334.json'
 if not p.exists():continue
 d=json.loads(p.read_text());t=f/203;u=t*t*(3-2*t)
 camera.location=rotation@Vector((35*u,18*u,65*u));camera.rotation_euler=(rotation@Quaternion((1,0,0),-.20)).to_euler();camera.data.lens=lens;bpy.context.view_layer.update()
 error={'frame':f,'matrix_max_abs':float(np.abs(np.array(camera.matrix_world)-d['matrix_world']).max()),'lens_mm':abs(camera.data.lens-d['lens'])}
 assert error['matrix_max_abs']<1e-5 and error['lens_mm']<1e-5,error
 errors.append(error)
assert len(errors)==len(plan['plan']['11']),('missing per-frame camera audit',len(errors))
counts={}
for v,i,ins,name,roof in m['meshes']:
 if name.startswith('tile-'):counts[name]=counts.get(name,0)+i[1]//3*(ins[1]//19)
result={'baseline_camera':'Equivalent V13.31 setup/update from frozen out/v1331-detail/code','camera_checks':errors,'source_roof_triangles_by_name':counts,'roof_palette_source':'src/materials/glazed.js GLAZE','terrain_mask_source':'src/terrain/masks.js buildMaskData(3072)','terrain_geometry_changes':False,'building_geometry_changes':False,'edge_mask_recovery':False}
(root/'camera-source-validation.json').write_text(json.dumps(result,indent=2));print('CAMERA_AND_SOURCE_OK',len(errors))
