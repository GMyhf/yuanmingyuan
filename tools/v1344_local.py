"""Independent author assets, equal maximum display dimension, fixed specimen camera."""
from pathlib import Path
import bpy,os,sys,json,numpy as np,math
from mathutils import Vector,Matrix
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.use_scripts_auto_execute=False;scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='GPU';prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='METAL' if sys.platform=='darwin' else 'OPTIX';prefs.refresh_devices()
for d in prefs.devices:d.use=d.type==prefs.compute_device_type
assert any(d.use for d in prefs.devices);print('V83_PID',os.getpid(),flush=True)
scene.cycles.samples=int(sys.argv[3]);scene.cycles.use_denoising=True;scene.render.threads_mode='AUTO';scene.render.resolution_x=int(sys.argv[2]);scene.render.resolution_y=scene.render.resolution_x*9//16;scene.render.resolution_percentage=100;scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=.18
scene.world=bpy.data.worlds.new('Sky');scene.world.use_nodes=True;tr=scene.world.node_tree;env=tr.nodes.new('ShaderNodeTexEnvironment');env.image=bpy.data.images.load(str(Path('out/sky.hdr').absolute()));tr.links.new(env.outputs[0],tr.nodes['Background'].inputs[0]);tr.nodes['Background'].inputs[1].default_value=.65
sun=bpy.data.objects.new('Sun',bpy.data.lights.new('Sun','SUN'));scene.collection.objects.link(sun);sun.rotation_euler=(.92,-.84,.12);sun.data.energy=2.1;sun.data.angle=.06
with bpy.data.libraries.load('out/v1331/assets/vegetation.blend',link=False) as (_,d):d.objects=['broad_mid']
source=d.objects[0];report=json.loads(Path('out/v1344/assets-clean/models.json').read_text());old=[];new=[];rows=[]
def place(o,i):
 scene.collection.objects.link(o);p=np.empty((len(o.data.vertices),3),'f4');o.data.vertices.foreach_get('co',p.ravel());M=np.array(o.matrix_world);q=np.c_[p,np.ones(len(p))]@M.T;lo=q[:,:3].min(0);hi=q[:,:3].max(0);scale=4.8/float(max(hi-lo));R=Matrix.Rotation([.4,-.6,.8][i],4,'Z');o.matrix_world=Matrix.Translation(((i-1)*6.2,0,-.02546))@R@Matrix.Scale(scale,4)@Matrix.Translation((0,0,-float(lo[2])))@o.matrix_world
 return {'display_scale':scale,'source_dimensions':(hi-lo).tolist(),'height_after_scale':float((hi[2]-lo[2])*scale),'aspect_ratio_preserved':True}
for i,r in enumerate(report['models']):
 a=source.copy();a.data=source.data;a.name=f'baseline {i}';place(a,i);old.append(a)
 with bpy.data.libraries.load(str(Path('out/v1344/assets-clean')/(r['name']+'.blend')),link=False) as (_,d):d.objects=[r['object']]
 b=d.objects[0];rows.append({'asset':r['name'],**place(b,i)});new.append(b)
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.02546));ground=bpy.context.object;mat=bpy.data.materials.new('neutral ground');mat.use_nodes=True;bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(.12,.14,.105,1);bs.inputs['Roughness'].default_value=.98;ground.data.materials.append(mat)
cam=bpy.data.objects.new('Camera',bpy.data.cameras.new('Camera'));scene.collection.objects.link(cam);scene.camera=cam;cam.location=(7,-24,9);cam.rotation_euler=(Vector((0,0,2))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=42
root=Path(os.environ['YMY_V83'])/str(scene.render.resolution_x)/'11';root.mkdir(parents=True,exist_ok=True)
for line in sys.stdin:
 f=int(line.strip());assert f in (1,2)
 for o in old:o.hide_render=f!=1
 for o in new:o.hide_render=f!=2
 p=root/f'{f:04}.png';temp=root/f'.{f:04}.png';scene.render.filepath=str(temp.absolute());bpy.ops.render.render(write_still=True);temp.replace(p);(root/f'{f:04}.local.json').write_text(json.dumps({'case':'baseline' if f==1 else 'new independent assets','camera':[list(row) for row in cam.matrix_world],'specimen_board':True,'production_camera':False,'assets':rows,'native_materials':True},indent=2));print('FRAME_DONE',f,flush=True)
