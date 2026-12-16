"""Render a local Mantaflow cutaway. Only exported solver data drives liquid."""
import sys,bpy,numpy as np
from pathlib import Path
from mathutils import Vector
from opening_v2 import material
from dashuifa_v6 import mesh,block
from look_v8 import grain
root=Path('out/v104')
width=int(sys.argv[2])
folder=root/str(width)/'9'
folder.mkdir(exist_ok=True,parents=True)
B=bpy.ops
B.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.render.engine='CYCLES'
prefs=bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type='METAL' if sys.platform=='darwin' else 'OPTIX'
prefs.refresh_devices()
for device in prefs.devices:
    device.use=device.type==prefs.compute_device_type
assert any(d.use for d in prefs.devices)
s.cycles.device='GPU'
s.cycles.samples=int(sys.argv[3])
s.cycles.use_denoising=True
s.cycles.max_bounces=7
s.render.resolution_x=width
s.render.resolution_y=width*9//16
s.render.resolution_percentage=100
s.render.use_persistent_data=True
s.world=bpy.data.worlds.new('Sky')
s.world.use_nodes=True
tr=s.world.node_tree
env=tr.nodes.new('ShaderNodeTexEnvironment')
env.image=bpy.data.images.load(str(Path('out/sky.hdr').resolve()))
bg=tr.nodes.get('Background')
tr.links.new(env.outputs[0],bg.inputs[0])
bg.inputs[1].default_value=.72
B.object.light_add(type='SUN')
sun=bpy.context.object
sun.rotation_euler=(.6,-.64,-.31)
sun.data.energy=3.5
sun.data.angle=.09
B.object.camera_add(location=(1.58,-4.7,2.26))
cam=s.camera=bpy.context.object
cam.rotation_euler=(Vector((-.06,0,.76))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.lens=61
stone=material('Wet limestone',(.22,.19,.14),.29)
grain(stone,4,((.058,.054,.043),(.36,.31,.22)),.9,.009,(1,1,4),True)
B.mesh.primitive_uv_sphere_add(location=(-.19,0,.32))
rock=bpy.context.object
rock.dimensions=(.93,.83,.91)
B.object.transform_apply(location=False,rotation=False,scale=True)
rock.rotation_euler.y=.4
rock.data.materials.append(stone)
B.object.shade_smooth()
base=material('Lining',(.048,.139,.127),.38)
block(0,0,.02,3.3,2.5,.08,base)
for sign in (-1,1):
    block(1.62*sign,0,.27,.112,2.6,.54,stone)
    block(0,1.22*sign,.27,3.35,.11,.54,stone)
for i in range(-4,5):
    block(i*.55,1.47,.93,.546,.27,1.94,stone)
bronze=material('Cast nozzle',(.16,.091,.04),.28)
bronze.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value=.83
axis=Vector((2.45,0,-.65)).normalized()
B.mesh.primitive_cylinder_add(vertices=48,radius=.118,depth=.85,location=Vector((-1.05,0,1.51))-axis*.366)
pipe=bpy.context.object
pipe.rotation_euler=axis.to_track_quat('Z','Y').to_euler()
pipe.data.materials.append(bronze)
water=material('FLIP',(.68,.92,.95),.072)
bs=water.node_tree.nodes['Principled BSDF']
bs.inputs['Transmission Weight'].default_value=.94
bs.inputs['IOR'].default_value=1.333
foam=material('Foam',(.89,.94,.96),.31)
spray=material('Spray',(.67,.83,.89),.15)
objects=[]
for arg in sys.stdin:
    f=int(arg)
    for o in objects:
        data=o.data
        bpy.data.objects.remove(o,do_unlink=True)
        bpy.data.meshes.remove(data)
    objects=[]
    with np.load(root/'geo'/f'{f:04}.npz') as g:
        objects.append(mesh('Liquid',g['v'].tolist(),g['tri'].tolist(),water,True))
        for key,mat,r in [('SPRAY',spray,.004),('FOAM',foam,.006)]:
            p=g[key]
            if not len(p):continue
            unit=np.vstack([np.eye(3),-np.eye(3)])
            faces=np.array([(0,1,2),(1,3,2),(3,4,2),(4,0,2),(1,0,5),(3,1,5),(4,3,5),(0,4,5)])
            objects.append(mesh(key,(p[:,None,:]+r*unit).reshape(-1,3).tolist(),
                (faces+6*np.arange(len(p))[:,None,None]).reshape(-1,3).tolist(),mat,True))
    tmp=folder/f'.{f:04}.png'
    s.render.filepath=str(tmp.resolve())
    B.render.render(write_still=True)
    tmp.replace(folder/f'{f:04}.png')
    print('FRAME_DONE',f,flush=True)
