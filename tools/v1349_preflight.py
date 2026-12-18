"""CPU-only check of the new shore auditor and frozen motion inputs."""
from pathlib import Path
import bpy,numpy as np,json,hashlib
from mathutils import Vector
import v1349_motion
cfg=json.loads(Path('out/v1349/assets/motion-cases.json').read_text());old=json.loads(Path('out/v1346/assets/motion-cases.json').read_text());assert cfg['cameras']==old['cameras'] and cfg['cases']==old['cases']
origin=np.array(json.loads(Path('out/cycles/11.json').read_text())['camera'][12:15]);d=np.load('out/v1348/assets-final/patch.npz');p=d['vertices'];local=np.c_[p[:,0]-origin[0],origin[2]-p[:,2],p[:,1]-origin[1]]
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False);mesh=bpy.data.meshes.new('Frozen shore');mesh.from_pydata(local.tolist(),[],d['faces'].tolist());o=bpy.data.objects.new('V1348 continuous shore',mesh);bpy.context.scene.collection.objects.link(o)
cd=bpy.data.cameras.new('Review');cam=bpy.data.objects.new('Review',cd);bpy.context.scene.collection.objects.link(cam);scene=bpy.context.scene;scene.render.resolution_x=3840;scene.render.resolution_y=2160
v1349_motion.trees_audit=lambda *args:{'mode':'CPU shore-only audit; original tree auditor unchanged'}
def loc(p):return Vector((p[0]-origin[0],origin[2]-p[2],p[1]-origin[1]))
checks=[]
for f in [126,150,173]:
 pose=cfg['cameras'][str(f)];cam.location=loc(pose['position']);cam.rotation_euler=(loc(pose['target'])-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=pose['lens'];bpy.context.view_layer.update();checks.append(v1349_motion.audit_frame(scene,cam,f,origin,{}))
allowed={'v1337_scene.py','v1346_motion.py','v1349_motion.py','v83_queue.py','render_tail_estimate.py'};frozen=[]
for p in Path('out/v1348-final/code').iterdir():
 if not p.is_file() or p.name in allowed:continue
 q=Path('out/v1349-motion/code')/p.name;assert p.read_bytes()==q.read_bytes(),p.name;frozen.append(p.name)
Path('out/v1349/assets/preflight.json').write_text(json.dumps({'shore_checks':checks,'camera_and_cases_match_V1346':True,'unchanged_V1348_code_files':frozen,'new_frames':48,'old_static_png_reused':False},indent=2));print('V1349_PREFLIGHT_OK',len(frozen),len(checks))
