"""Independent 224-cell local FLIP cache; 24 pre-roll + 48 displayed frames."""
import bpy,numpy as np,json,math,sys,time
from pathlib import Path
B=bpy.ops
B.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
case=sys.argv[sys.argv.index('--')+1]
assert case in ('control','combo')
root=Path('out/v1221')/case
cfg=json.loads((root/'params.json').read_text())
assert bpy.app.version[:3]==(4,5,18),bpy.app.version
if (root/'baked.done').exists():
    print('Already baked; exiting without modification',flush=True);sys.exit(0)
scene.render.fps=24;scene.frame_end=72
scene.render.threads_mode='FIXED';scene.render.threads=cfg['threads']
root=root.resolve()
assert not (root/'cache').exists(),'Never overwrite an existing FLIP cache'
(root/'geo').mkdir(exist_ok=True)
meta=json.loads((root/'mouth.json').read_text())
forward=np.array(meta['forward']);forward[2]=0;forward/=np.linalg.norm(forward)
basis=np.array([forward,[-forward[1],forward[0],0],[0,0,1]])
meta['sim_basis']=basis.tolist()
meta['cache_frames']=[25,72];meta['resolution']=cfg['resolution']
meta['trial']=cfg
meta['nozzle_center']=(np.array(meta['tip'])*.20@basis.T).tolist()
meta['nozzle_diameter']=cfg['diameter']
(root/'simulation.json').write_text(json.dumps(meta,indent=2)+'\n')
def box(name,pos,size,kind,sphere=False):
    if sphere:B.mesh.primitive_uv_sphere_add(segments=32,ring_count=20,location=pos)
    else:B.mesh.primitive_cube_add(location=pos)
    o=bpy.context.object;o.name=name;o.dimensions=size
    B.object.transform_apply(location=False,rotation=False,scale=True)
    m=o.modifiers.new('Mantaflow','FLUID');m.fluid_type=kind
    bpy.context.view_layer.update()
    return o,m
with np.load(root/'collision.npz') as g:
    for k in g.files:
        if not k.startswith('v'):continue
        p=np.einsum('ij,kj->ik',g[k],basis)
        me=bpy.data.meshes.new('Cast mouth '+k)
        me.from_pydata(p.tolist(),[],g['t'+k[1:]].tolist());me.update()
        o=bpy.data.objects.new('Cast mouth '+k,me);scene.collection.objects.link(o)
        m=o.modifiers.new('Mouth collision','FLUID');m.fluid_type='EFFECTOR'
        bpy.context.view_layer.update()
        m.effector_settings.surface_distance=.001
        m.effector_settings.use_plane_init=False
nozzle,m=box('Hidden mouth inflow',meta['nozzle_center'],(.028,cfg['diameter'],cfg['diameter']),'FLOW',True)
f=m.flow_settings
f.flow_type='LIQUID';f.flow_behavior='INFLOW';f.use_initial_velocity=True;f.surface_distance=0
for frame in range(1,73):
    if cfg['perturbation']=='strong':
        pressure=1+.30*math.sin(frame*1.05)+.12*math.sin(frame*2.30)
        velocity=(3.60*pressure,.20*math.sin(frame*1.31),1.20*pressure+.25*math.sin(frame*.73))
    else:
        pressure=1+.045*math.sin(frame*.37)+.022*math.sin(frame*.91)
        velocity=(3.60*pressure,.025*math.sin(frame*.43),1.20*pressure)
    f.velocity_coord=tuple(v*cfg['velocity_scale'] for v in velocity)
    f.keyframe_insert('velocity_coord',frame=frame)
# All six boundaries are open. Outflow is outside the visible mouth region.
low=np.array([-.04,-.11,-.38]);high=np.array([.86,.11,.24])
domain,m=box('Hound local FLIP',(low+high)/2,high-low,'DOMAIN')
d=m.domain_settings;d.domain_type='LIQUID'
d.resolution_max=cfg['resolution'];d.cache_directory=str(root/'cache');d.cache_type='MODULAR'
d.cache_frame_start=1;d.cache_frame_end=72;d.cache_resumable=True
for side in ('front','back','left','right','top','bottom'):setattr(d,'use_collision_border_'+side,False)
d.use_mesh=True;d.mesh_scale=2;d.mesh_particle_radius=1.5
# Modest diffusion and low surface tension; numerical tuning, not measured water calibration.
d.flip_ratio=.93;d.use_diffusion=True;d.viscosity_base=1;d.viscosity_exponent=6;d.surface_tension=.15
d.use_spray_particles=True;d.use_bubble_particles=True;d.use_foam_particles=False
d.sndparticle_potential_min_wavecrest=.05;d.sndparticle_potential_min_trappedair=.05
d.sndparticle_potential_min_energy=.001;d.sndparticle_potential_max_energy=.65
d.sndparticle_potential_max_trappedair=2;d.sndparticle_potential_max_wavecrest=1
d.sndparticle_sampling_trappedair=4;d.sndparticle_sampling_wavecrest=4
d.sndparticle_life_min=1;d.sndparticle_life_max=2
d.cfl_condition=3;d.timesteps_min=2;d.timesteps_max=cfg['max_steps']
scene.frame_set(1)
B.wm.save_as_mainfile(filepath=str(root/'local.blend'))
for name,bake in [('data',B.fluid.bake_data),('mesh',B.fluid.bake_mesh),('particles',B.fluid.bake_particles)]:
    started=time.monotonic()
    print('BEGIN',name,time.strftime('%F %T'),flush=True);result=bake();print('END',name,result,'seconds',time.monotonic()-started,flush=True)
    assert 'FINISHED' in result
B.wm.save_as_mainfile(filepath=str(root/'solved.blend'))
rows=[]
for frame in range(1,73):
    scene.frame_set(frame)
    ob=domain.evaluated_get(bpy.context.evaluated_depsgraph_get());me=ob.to_mesh();me.calc_loop_triangles()
    p=np.empty((len(me.vertices),3),'f');me.vertices.foreach_get('co',p.ravel())
    mat=np.array(ob.matrix_world);p=np.einsum('ij,kj->ik',p,mat[:3,:3])+mat[:3,3]
    tri=np.empty((len(me.loop_triangles),3),'i');me.loop_triangles.foreach_get('vertices',tri.ravel())
    parts={}
    for ps in ob.particle_systems:
        name=ps.settings.type
        if name not in ('SPRAY','BUBBLE'):continue
        parts[name]=np.array([tuple(q.location) for q in ps.particles if q.alive_state=='ALIVE'],dtype='f').reshape(-1,3)
    assert len(p)>10 and np.isfinite(p).all()
    volume=abs(np.einsum('ij,ij->i',p[tri[:,0]],np.cross(p[tri[:,1]],p[tri[:,2]])).sum()/6)
    row={'frame':frame,'vertices':len(p),'volume_m3':float(volume),'bounds':[p.min(0).tolist(),p.max(0).tolist()],'particles':{k:len(v) for k,v in parts.items()}}
    print('MESH',json.dumps(row),flush=True);rows.append(row)
    np.savez_compressed(root/'geo'/f'{frame:04}.npz',v=p.astype('f'),tri=tri,**parts)
    ob.to_mesh_clear()
(root/'bake-metrics.json').write_text(json.dumps(rows,indent=2)+'\n')
(root/'baked.done').touch()
