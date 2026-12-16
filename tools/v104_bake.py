"""Serial FLIP solve; export frame geometry for independent Cycles workers."""
import bpy,numpy as np
from pathlib import Path
B=bpy.ops
B.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.fps=24
scene.frame_end=64
scene.render.threads_mode='FIXED'
scene.render.threads=10
root=Path('out/v104').resolve()
(root/'geo').mkdir(exist_ok=True,parents=True)
def box(name,pos,size,kind,sphere=False):
    if sphere:B.mesh.primitive_uv_sphere_add(location=pos)
    else:B.mesh.primitive_cube_add(location=pos)
    o=bpy.context.object
    o.name=name
    o.dimensions=size
    B.object.transform_apply(location=False,rotation=False,scale=True)
    m=o.modifiers.new('Mantaflow','FLUID')
    m.fluid_type=kind
    bpy.context.view_layer.update()
    return o,m
pool,m=box('Pool',(0,0,.18),(3.18,2.38,.36),'FLOW')
m.flow_settings.flow_type='LIQUID'
m.flow_settings.flow_behavior='GEOMETRY'
jet,m=box('Spout',(-1.05,0,1.51),(.21,.21,.21),'FLOW',True)
f=m.flow_settings
f.flow_type='LIQUID'
f.flow_behavior='INFLOW'
f.use_initial_velocity=True
f.velocity_coord=(2.45,0,-.65)
f.surface_distance=0
for frame,val in [(1,True),(21,False),(25,True),(40,False),(44,True)]:
    f.use_inflow=val
    f.keyframe_insert(data_path='use_inflow',frame=frame)
scene.frame_set(1)
rock,m=box('Sill',(-.19,0,.32),(.93,.83,.91),'EFFECTOR',True)
rock.rotation_euler.y=.4
m.effector_settings.surface_distance=.001
domain,m=box('Domain',(0,0,1.05),(3.2,2.4,2.1),'DOMAIN')
d=m.domain_settings
d.domain_type='LIQUID'
d.resolution_max=80
d.cache_directory=str(root/'cache3')
d.cache_type='MODULAR'
d.cache_frame_start=1
d.cache_frame_end=64
d.cache_resumable=True
d.use_mesh=True
d.mesh_scale=2
d.use_spray_particles=True
d.use_foam_particles=True
d.sndparticle_potential_min_wavecrest=.1
d.sndparticle_potential_min_trappedair=.1
d.sndparticle_potential_min_energy=.001
d.sndparticle_potential_max_energy=.4
d.sndparticle_potential_max_trappedair=2
d.sndparticle_potential_max_wavecrest=1
d.sndparticle_sampling_trappedair=8
d.sndparticle_sampling_wavecrest=8
d.sndparticle_life_min=2
d.sndparticle_life_max=8
d.timesteps_max=8
B.wm.save_as_mainfile(filepath=str(root/'local.blend'))
for bake in (B.fluid.bake_data,B.fluid.bake_mesh,B.fluid.bake_particles):
    print(bake(),flush=True)
B.wm.save_as_mainfile(filepath=str(root/'solved.blend'))
for frame in range(1,65):
    scene.frame_set(frame)
    ob=domain.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me=ob.to_mesh()
    me.calc_loop_triangles()
    v=np.empty((len(me.vertices),3),'f')
    me.vertices.foreach_get('co',v.ravel())
    v[:,2]+=1.05
    tri=np.empty((len(me.loop_triangles),3),'i')
    me.loop_triangles.foreach_get('vertices',tri.ravel())
    parts={}
    for ps in ob.particle_systems:
        key=ps.settings.type
        if key not in ('FOAM','SPRAY'):continue
        p=np.empty((len(ps.particles),3),'f')
        ps.particles.foreach_get('location',p.ravel())
        parts[key]=p
    print('MESH',frame,len(v),v.min(0),v.max(0),{k:len(p) for k,p in parts.items()},flush=True)
    np.savez_compressed(root/'geo'/f'{frame:04}.npz',v=v,tri=tri,**parts)
    ob.to_mesh_clear()
