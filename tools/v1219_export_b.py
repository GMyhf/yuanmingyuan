import bpy,numpy as np,json
from pathlib import Path
root=Path('out/v1219/b').resolve()
assert not (root/'baked.done').exists()
(root/'geo').mkdir(exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(root/'resumed-solved.blend'))
scene=bpy.context.scene
domain=bpy.data.objects['Hound local FLIP']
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
