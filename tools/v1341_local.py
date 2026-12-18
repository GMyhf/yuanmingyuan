"""Queue-compatible isolated near-view; same geometry/material as full-scene candidate.
This is a structure review, not a production-camera acceptance image.
"""
from pathlib import Path
import os,sys,json,math,bpy
from mathutils import Vector
from v1341_structure import make_backing
from v1339_shore import apply as shade_stones
bpy.ops.wm.read_factory_settings(use_empty=True);scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='GPU';prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='METAL' if sys.platform=='darwin' else 'OPTIX';prefs.refresh_devices()
for d in prefs.devices:d.use=d.type==prefs.compute_device_type
assert any(d.use for d in prefs.devices)
print('V83_PID',os.getpid(),flush=True)
scene.cycles.samples=int(sys.argv[3]);scene.cycles.use_denoising=True;scene.render.threads_mode='AUTO';scene.render.resolution_x=int(sys.argv[2]);scene.render.resolution_y=scene.render.resolution_x*9//16;scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=.18
scene.world=bpy.data.worlds.new('Sky');scene.world.use_nodes=True;tr=scene.world.node_tree;env=tr.nodes.new('ShaderNodeTexEnvironment');env.image=bpy.data.images.load(str(Path('out/sky.hdr').absolute()));tr.links.new(env.outputs[0],tr.nodes['Background'].inputs[0]);tr.nodes['Background'].inputs[1].default_value=.65
sun=bpy.data.objects.new('Sun',bpy.data.lights.new('Sun','SUN'));scene.collection.objects.link(sun);sun.rotation_euler=(.92,-.84,.12);sun.data.energy=2.1;sun.data.angle=.06
origin=[1895,0,-103];data=json.loads(Path('out/v1341/assets-v3/structure.json').read_text())
def build(part,label):
 mesh=bpy.data.meshes.new(label);mesh.from_pydata([(x-origin[0],origin[2]-z,y) for x,y,z in part['v']],[],part['f']);mesh.update();o=bpy.data.objects.new(label,mesh);scene.collection.objects.link(o);mat=bpy.data.materials.new(label);mat.use_nodes=True;bs=mat.node_tree.nodes.get('Principled BSDF')
 if part['role']=='stone':mat['family']='shore-v1339'
 else:bs.inputs['Base Color'].default_value=(.065,.082,.035,1);bs.inputs['Roughness'].default_value=.95
 mesh.materials.append(mat);return o
old=[build(p,'baseline stone') for p in data['old']];new=[build(p,'new course stone') for p in data['new']];ground=[build(p,'source terrain') for p in data['terrain']];shade_stones(scene,origin);back=make_backing(scene,origin)
bpy.ops.mesh.primitive_plane_add(size=120,location=(0,0,0));water=bpy.context.object;mat=bpy.data.materials.new('Water');mat.use_nodes=True;bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(.022,.065,.065,1);bs.inputs['Roughness'].default_value=.16;bs.inputs['Metallic'].default_value=.35;water.data.materials.append(mat)
cam=bpy.data.objects.new('Camera',bpy.data.cameras.new('Camera'));scene.collection.objects.link(cam);scene.camera=cam
# Water-side oblique view across the two courses; all 22m and end junctions visible.
def local(p):return Vector((p[0]-origin[0],origin[2]-p[2],p[1]))
cam.location=local([1918,10,-114]);cam.rotation_euler=(local([1895,.4,-103])-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=35
root=Path(os.environ['YMY_V83'])/str(scene.render.resolution_x)/'11';root.mkdir(parents=True,exist_ok=True)
for line in sys.stdin:
 f=int(line.strip());assert f in (1,2)
 for o in old:o.hide_render=f!=1
 for o in new:o.hide_render=f!=2
 back.hide_render=f!=2
 path=root/f'{f:04}.png';temp=root/f'.{f:04}.png';scene.render.filepath=str(temp.absolute());bpy.ops.render.render(write_still=True);temp.replace(path)
 (root/f'{f:04}.local.json').write_text(json.dumps({'case':'baseline' if f==1 else 'candidate','isolated_review':True,'camera':[list(row) for row in cam.matrix_world],'geometry_source':'out/v1341/assets-v3/structure.json','production_camera':False},indent=2));print('FRAME_DONE',f,flush=True)
