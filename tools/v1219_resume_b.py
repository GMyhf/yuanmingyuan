"""Resume the released B checkpoint on Studio; preserve all completed data hashes."""
import bpy,numpy as np,json,time,hashlib
from pathlib import Path
root=Path('out/v1219/b').resolve()
assert not (root/'baked.done').exists()
(root/'resume.started').open('x').close()
info=json.loads((root/'released.json').read_text());resume=info['resume_frame']
before={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (root/'cache/data').glob('*.vdb')}
assert len(before)==resume-1
B=bpy.ops
B.wm.open_mainfile(filepath=str(root/'local.blend'))
scene=bpy.context.scene;scene.render.threads_mode='FIXED';scene.render.threads=10
scene.frame_end=72
(domain,)=tuple(o for o in scene.objects if o.name=='Hound local FLIP')
bpy.context.view_layer.objects.active=domain;domain.select_set(True)
d=next(m.domain_settings for m in domain.modifiers if m.type=='FLUID')
d.cache_directory=str(root/'cache');d.cache_type='MODULAR';d.cache_resumable=True
d.cache_frame_pause_data=resume;d.cache_frame_pause_mesh=0;d.cache_frame_pause_particles=0
print('RESUME',resume,'retaining',len(before),'completed data frames',flush=True)
for name,bake in [('data',B.fluid.bake_data),('mesh',B.fluid.bake_mesh),('particles',B.fluid.bake_particles)]:
    start=time.monotonic();print('BEGIN',name,time.strftime('%F %T'),flush=True)
    result=bake();print('END',name,result,'seconds',time.monotonic()-start,flush=True)
    assert 'FINISHED' in result
    if name=='data':
        for file,digest in before.items():assert hashlib.sha256((root/'cache/data'/file).read_bytes()).hexdigest()==digest,file
        print('CHECKPOINT_HASHES_UNCHANGED',flush=True)
B.wm.save_as_mainfile(filepath=str(root/'resumed-solved.blend'))
(root/'geo').mkdir(exist_ok=True)
rows=[]
for frame in range(1,73):
    scene.frame_set(frame)
    ob=domain.evaluated_get(bpy.context.evaluated_depsgraph_get());me=ob.to_mesh();me.calc_loop_triangles()
    p=np.empty((len(me.vertices),3),'f');me.vertices.foreach_get('co',p.ravel())
    mat=np.array(ob.matrix_world);p=p@mat[:3,:3].T+mat[:3,3]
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

(root/'synced.done').write_text('resumed locally from frame '+str(resume)+'\n')
