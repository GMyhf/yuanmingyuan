"""Cycles animation. Worker CLI: YMY_V4=1 CYCLES_DEVICE=GPU python tools/cycles-render.py 8 960 6 0 105 209."""
import math
import os
import sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector
from opening import surface


def fountain(heads):
    assert len(heads)==12
    from opening_v2 import material
    water=material('Water clock',(.62,.81,.88),.095)
    bs=water.node_tree.nodes.get('Principled BSDF')
    bs.inputs['IOR'].default_value=1.333
    bs.inputs['Transmission Weight'].default_value=.66
    # Camera-local Blender coordinates. Transform mouth anchors to Blender axes.
    starts=np.array([[x,-z,y] for x,y,z in heads])
    starts=starts[np.lexsort((-starts[:,0],starts[:,1]<0))]
    ends=starts.copy()
    ends[:,0]-=1.7
    ends[:,1]*=.44
    ends[:,2]=-15.29
    count=96
    angle=np.arange(8)*math.tau/8
    idx=np.arange(12*count*8).reshape(12,count,8)[:,:-1]
    nxt=np.roll(idx,-1,axis=2)
    faces=np.stack([idx,nxt,nxt+8,idx+8],axis=-1).reshape(-1,4)
    mesh=bpy.data.meshes.new('Twelve spouts')
    mesh.from_pydata([(0,0,0)]*(12*count*8),[],faces.tolist())
    mesh.materials.append(water)
    obj=bpy.data.objects.new('Water clock',mesh)
    bpy.context.collection.objects.link(obj)
    mesh.polygons.foreach_set('use_smooth',np.ones(len(faces),dtype=bool))
    u=np.linspace(0,1,count)[None,:,None]
    if os.getenv('YMY_V6')=='1':
        from look_v6 import splash
        spray=splash(ends)
    else:
        spray=None
    def update(f):
        if spray:
            spray(f)
        flow=np.clip((f-np.where(np.arange(12)==9,14,86))/20,0,1)[:,None,None]
        t=u*flow
        p=starts[:,None,:]+t*(ends-starts)[:,None,:]
        p[:,:,2:]+=5*t*(1-t)
        if os.getenv('YMY_V81'):
            # Third head on the +Y bank: keep the jet below the snake's eyes.
            if os.getenv('YMY_V1331'):
                from v1331_water import snake_coefficient
                p[2,:,2:]+=(snake_coefficient(starts[2],ends[2])-5)*t[2]*(1-t[2])
            else:p[2,:,2:]-=3.9*t[2]*(1-t[2])
        phase=t*49-f*.86+np.arange(12)[:,None,None]
        p[:,:,0:1]+=.026*t*np.sin(phase)
        tangent=np.gradient(p,axis=1)
        def unit(v):
            return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
        a=unit(np.cross(tangent,[0,0,1]))
        b=unit(np.cross(a,tangent))
        ring=a[:,:,None,:]*np.cos(angle)[:,None]+b[:,:,None,:]*np.sin(angle)[:,None]
        radius=.033*(1-.48*t)*(1+.19*np.cos(phase))*np.minimum(1,flow*8)
        if os.getenv('YMY_V81'):
            radius[2]*=.48+.52*np.minimum(1,t[2]*5)
        if os.getenv('YMY_V91'):
            # Fine surface turbulence below the mouths, with a narrowing jet.
            radius*=1-.21*t+.09*t*np.sin(phase*3.7)
            p[:,:,1:2]+=.015*t*t*np.sin(phase*2.3)
            ring*=1+.095*t[:,:,None,:]*np.sin(3*angle[:,None]+phase[:,:,None,:])
        verts=p[:,:,None,:]+radius[:,:,None,:]*ring
        mesh.vertices.foreach_set('co',verts.astype('f').ravel())
        mesh.update()
    return update


def study(scene):
    prefs=bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type='METAL' if sys.platform=='darwin' else 'OPTIX'
    prefs.refresh_devices()
    for d in prefs.devices:
        d.use=d.type==prefs.compute_device_type
    assert any(d.use for d in prefs.devices)
    scene.cycles.device='GPU'
    scene.render.threads=16
    for name in ('Rosewood','Paper','Plaster'):
        mat=bpy.data.materials[name]
        tree=mat.node_tree
        bs=tree.nodes.get('Principled BSDF')
        n=tree.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value=12 if name=='Rosewood' else 95
        mapping=tree.nodes.new('ShaderNodeVectorMath')
        mapping.operation='MULTIPLY'
        mapping.inputs[1].default_value=(.18,3,4) if name=='Rosewood' else (1,1,1)
        tree.links.new(tree.nodes.new('ShaderNodeNewGeometry').outputs['Position'],mapping.inputs[0])
        tree.links.new(mapping.outputs[0],n.inputs[0])
        mix=tree.nodes.new('ShaderNodeMixRGB')
        mix.blend_type='MULTIPLY'
        mix.inputs[0].default_value=.72 if name=='Rosewood' else .18
        mix.inputs[1].default_value=bs.inputs[0].default_value
        tree.links.new(n.outputs[0],mix.inputs[2])
        tree.links.new(mix.outputs[0],bs.inputs[0])
    bpy.ops.object.light_add(type='SUN')
    lamp=bpy.context.object
    lamp.rotation_euler=Vector((1,.25,-.48)).to_track_quat('-Z','Y').to_euler()
    lamp.data.energy=2.4
    lamp.data.angle=.04
    lamp.data.color=(1,.79,.53)


def render(scene,cam,shot,heads,sun):
    width,samples=map(int,sys.argv[2:4])
    scene.render.resolution_x=width
    scene.render.resolution_y=width*9//16
    scene.cycles.samples=samples
    scene.render.fps=24
    scene.render.use_persistent_data=True
    scene.render.image_settings.color_mode='RGB'
    scene.render.image_settings.compression=12
    v5=os.getenv('YMY_V5')=='1'
    v6=v5 and os.getenv('YMY_V6')=='1'
    root=Path('out/v6-film' if os.getenv('YMY_V6_FILM')=='1' else 'out/v6-test' if v6 else 'out/v5-film' if v5 else 'out/v4')/str(width)/str(shot)
    if os.getenv("YMY_V61") == "1":
        root = Path("out/v61") / str(width) / str(shot)
    if os.getenv("YMY_V7_SAMPLE") == "1":
        root = Path("out/v7-preview") / str(width) / str(shot)
    if os.getenv("YMY_FIXES"):
        root = Path("out/v7-fixes") / str(width) / str(shot)
    if os.getenv("YMY_V7_FILM") == "1":
        root = Path("out/v7-film") / str(width) / str(shot)
    if os.getenv("YMY_V8"):
        root=Path("out/v8")/str(width)/str(shot)
    if os.getenv('YMY_V81'):
        root=Path('out/v82' if os.getenv('YMY_V82') else 'out/v81')/str(width)/str(shot)
    if os.getenv('YMY_V83'):
        root=Path(os.environ['YMY_V83'])/str(width)/str(shot)
    root.mkdir(parents=True,exist_ok=True)
    spray_haiyan=None
    fuhai_update=None
    if sun is None:
        study(scene)
    else:
        sky=scene.world.node_tree
        env=sky.nodes.new('ShaderNodeTexEnvironment')
        env.image=bpy.data.images.load(str(Path('out/sky.hdr').absolute()))
        sky.links.new(env.outputs[0],sky.nodes['Background'].inputs[0])
        sky.nodes['Background'].inputs[1].default_value=.54
        sun.rotation_euler=(.92,-.84,.12)
        sun.data.energy=2.1 if shot in (16,4,5,11) else 3.5
        for obj in scene.objects:
            if obj.type=='MESH':
                mat=obj.data.materials[0]
                bs=mat.node_tree.nodes.get('Principled BSDF')
                wet=bs.inputs['Metallic'].default_value>.4
                if wet or (heads and not v5):
                    surface(mat,wet)
        if v5:
            from look_v5 import light
            light(scene,sun,shot)
            if v6:
                from look_v6 import refine
                refine(scene,sun,shot)
                if os.getenv("YMY_V7_SAMPLE") == "1":
                    from v7_sample import bronze
                    bronze(scene)
        if heads:
            jets=fountain(heads)
            if os.getenv('YMY_HAIYAN')=='1' and shot in (8,17):
                from haiyan_v1 import setup as haiyan_setup
                spray_haiyan=haiyan_setup(heads,shot)
    if os.getenv("YMY_V8") and shot!=16:
        from look_v8 import refine as v8
        v8(scene,17 if shot==8 else shot,sun)
    if os.getenv('YMY_V81') and shot in (13,16):
        from v81_people import people
        people(shot)
        if os.getenv('YMY_V83'):
            from v83_motion import rig
            move=rig(shot)
    if os.getenv('YMY_V9'):
        from look_v9 import refine as v9
        v9(scene,17 if shot==8 else shot,sun)
    if os.getenv('YMY_V92'):
        from v92_models import grove
        grove(scene,shot)
    if os.getenv('YMY_V10') and shot==8:
        from v10_history import clock as clock_detail
        clock_detail()
    if os.getenv('YMY_FUHAI')=='1' and shot in (4,5,11,13,16):
        from fuhai_v1 import water as fuhai_water, setup as fuhai_setup
        fuhai_water(scene, wide=shot in (4,5,11,13))
        if shot==16:
            fuhai_update=fuhai_setup(scene,shot)
    review_update=None
    if os.getenv('YMY_REVIEW'):
        from v1327_scene import setup as review_setup
        review_update=review_setup(scene,cam,shot,sun)
        if os.getenv('YMY_REVIEW_1328'):
            from v1328_scene import refine
            refine(scene,cam,shot,sun)
    repair_update=None
    if os.getenv('YMY_V1331'):
        from v1331_scene import setup as repair_setup
        repair_update=repair_setup(scene,cam,shot,sun)
    if os.getenv('YMY_FLICKER_MODE') and os.getenv('YMY_FLICKER_MODE')!='probe':
        from v1332_flicker import setup as flicker_setup
        flicker_setup(scene,shot)
    if os.getenv('YMY_V1334'):
        from v1334_landscape import setup as landscape_setup
        landscape_setup(scene,cam,shot)
    if os.getenv('YMY_V1335_MATERIALS'):
        from v1335_materials import setup as source_material_setup
        source_material_setup(scene,shot)
    composition_update=None
    if os.getenv('YMY_V1337_CASES'):
        from v1337_scene import setup as composition_setup
        composition_update=composition_setup(scene,cam,shot)
    bpy.context.view_layer.update()
    if shot==11:
        cam.data.lens*=1.22
    rotation=cam.rotation_euler.to_quaternion()
    for arg in (sys.stdin if sys.argv[4:]==['--queue'] else sys.argv[4:]):
        f=int(arg)
        scene.frame_set(f)
        if os.getenv('YMY_V83') and shot in (13,16):move(f)
        if fuhai_update: fuhai_update(f)
        t=f/(203 if shot==11 else 209)
        u=t*t*(3-2*t)
        if heads:
            jets(f+210*(shot==17))
            if spray_haiyan: spray_haiyan(f+210*(shot==17))
            if os.getenv("YMY_V8") and shot==17:
                from look_v8 import spindrift
                if os.getenv('YMY_V83'):
                    mist=bpy.data.objects.get('Mist beads')
                    if mist:
                        old=mist.data
                        mat=old.materials[0]
                        bpy.data.objects.remove(mist,do_unlink=True)
                        bpy.data.meshes.remove(old)
                        if not mat.users:bpy.data.materials.remove(mat)
                spindrift()
        if shot in (8,17,91,92):
            pos,goal,lens={
              8:((3+13*u,1.6-3*u,-1-5*u),(55,0,-8.2),28),
              17:((37+6*u,-3-2*u,-11.7),(46+4*u,10,-12.85),43),
              91:((1.45-1.2*u,-4.25+1.95*u,1.76-.19*u),(0,.64,1.39),32),
              92:((-.81+1.42*u,-1.38+.37*u,1.92-.16*u),(.02+.2*u,.14,1.03),43)
            }[shot]
            if shot==92 and os.getenv('YMY_FIXES'):
                k=np.clip((f-64)/112,0,1)
                k=k*k*(3-2*k)
                pos=Vector(pos).lerp(Vector((.85,-.48,1.88)),k)
                goal=Vector(goal).lerp(Vector((-3.2,.12,1.85)),k)
                lens=48-14*k
            cam.location=pos
            cam.rotation_euler=(Vector(goal)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
            cam.data.lens=lens
        else:
            dx,dy,dz={13:(0,0,-8),16:(1,.25,-4),4:(14,4,-24),5:(-25,4,-27),11:(35,18,65)}[shot]
            cam.location=rotation @ Vector((dx*u,dy*u+(.035*math.sin(t*13) if shot==16 else 0),dz*u))

        if os.getenv('YMY_V10') and shot==5:
            cam.location=Vector((24-8*u,-125+12*u,-26+3*u))
            cam.rotation_euler=(Vector((-15,178,-129))-cam.location).to_track_quat('-Z','Y').to_euler()
            cam.data.lens=48
        if review_update:review_update(f)
        if repair_update:repair_update(f)
        if composition_update:composition_update(f)
        if os.getenv('YMY_V1334') and shot==11:
            from v1334_landscape import frame_audit
            frame_audit(scene,cam,f)
        if os.getenv('YMY_FLICKER_MODE')=='probe':
            from v1332_probe import inspect
            inspect(scene,cam,shot,f)
            continue
        path=root/f'{f:04}.png'
        temp=root/f'.{f:04}.png'
        scene.render.filepath=str(temp.absolute())
        bpy.ops.render.render(write_still=True)
        temp.replace(path)
        print('FRAME_DONE',f,flush=True)
