"""Low-cost identical-camera specimen board, before/after; not production lighting acceptance."""
from pathlib import Path
import os,sys,json,bpy
from mathutils import Vector
from v1343_trees import load_models,use_original_materials
bpy.ops.wm.read_factory_settings(use_empty=True);scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='GPU';prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='METAL' if sys.platform=='darwin' else 'OPTIX';prefs.refresh_devices()
for d in prefs.devices:d.use=d.type==prefs.compute_device_type
assert any(d.use for d in prefs.devices);print('V83_PID',os.getpid(),flush=True)
scene.cycles.samples=int(sys.argv[3]);scene.cycles.use_denoising=True;scene.render.threads_mode='AUTO';scene.render.resolution_x=int(sys.argv[2]);scene.render.resolution_y=scene.render.resolution_x*9//16;scene.render.resolution_percentage=100;scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=.18
scene.world=bpy.data.worlds.new('Sky');scene.world.use_nodes=True;tr=scene.world.node_tree;env=tr.nodes.new('ShaderNodeTexEnvironment');env.image=bpy.data.images.load(str(Path('out/sky.hdr').absolute()));tr.links.new(env.outputs[0],tr.nodes['Background'].inputs[0]);tr.nodes['Background'].inputs[1].default_value=.65
sun=bpy.data.objects.new('Sun',bpy.data.lights.new('Sun','SUN'));scene.collection.objects.link(sun);sun.rotation_euler=(.92,-.84,.12);sun.data.energy=2.1;sun.data.angle=.06
with bpy.data.libraries.load('out/v1331/assets/vegetation.blend',link=False) as (_,d):d.objects=['broad_mid']
source=d.objects[0];models,report=load_models();old=[];new=[]
for i in range(3):
 a=bpy.data.objects.new(f'baseline {i}',source.data);scene.collection.objects.link(a);a.location=((i-1)*4.8,0,0);a.rotation_euler.z=[.4,-.6,.8][i];old.append(a)
 mesh=models[i].data.copy();use_original_materials(mesh,source.data.materials);b=bpy.data.objects.new(f'candidate {i}',mesh);scene.collection.objects.link(b);b.location=a.location;b.rotation_euler=a.rotation_euler;new.append(b)
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.02546));ground=bpy.context.object;mat=bpy.data.materials.new('neutral ground');mat.use_nodes=True;bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(.12,.14,.105,1);bs.inputs['Roughness'].default_value=.98;ground.data.materials.append(mat)
cam=bpy.data.objects.new('Camera',bpy.data.cameras.new('Camera'));scene.collection.objects.link(cam);scene.camera=cam;cam.location=(6,-19,8);cam.rotation_euler=(Vector((0,0,2))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=42
root=Path(os.environ['YMY_V83'])/str(scene.render.resolution_x)/'11';root.mkdir(parents=True,exist_ok=True)
for line in sys.stdin:
 f=int(line.strip());assert f in (1,2)
 for o in old:o.hide_render=f!=1
 for o in new:o.hide_render=f!=2
 p=root/f'{f:04}.png';tmp=root/f'.{f:04}.png';scene.render.filepath=str(tmp.absolute());bpy.ops.render.render(write_still=True);tmp.replace(p);(root/f'{f:04}.local.json').write_text(json.dumps({'case':'baseline' if f==1 else 'candidate','camera':[list(row) for row in cam.matrix_world],'specimen_board':True,'production_camera':False,'profiles':[x['profile'] for x in report['models']]},indent=2));print('FRAME_DONE',f,flush=True)
