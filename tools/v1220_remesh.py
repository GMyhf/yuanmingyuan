"""Rebuild meshes only, from independent copies of already-solved A data."""
import bpy,numpy as np,json,sys,time,shutil,hashlib
from pathlib import Path
case=sys.argv[sys.argv.index('--')+1]
config={'patch-base':(1.5,1,1),'radius-12':(1.2,1,1),'radius-10':(1.0,1,1)}
assert case in config and bpy.app.version[:3]==(4,5,18)
root=Path('out/v1220').resolve();folder=root/'meshes'/case
assert not folder.exists(),'Use a fresh reconstruction folder'
folder.mkdir(parents=True);cache=folder/'cache';cache.mkdir();(folder/'geo').mkdir()
bpy.ops.wm.open_mainfile(filepath=str(root/'input/reader.blend'))
scene=bpy.context.scene;scene.render.threads_mode='FIXED';scene.render.threads=10
ob=bpy.data.objects['Hound local FLIP'];bpy.context.view_layer.objects.active=ob;ob.select_set(True)
d=next(m.domain_settings for m in ob.modifiers if m.type=='FLUID')
assert d.cache_type=='MODULAR' and d.use_mesh
# All settings with invalidation callbacks are changed while the new cache is empty.
d.cache_directory=str(cache)
d.cache_frame_start=32;d.cache_frame_end=64
radius,pos,neg=config[case]
d.mesh_particle_radius=radius;d.mesh_smoothen_pos=pos;d.mesh_smoothen_neg=neg
bpy.context.view_layer.update()
# Copy independent read-only data/config; never call bake_data or mutate source cache.
for name in ('data','config'):
    shutil.copytree(root/'input/cache'/name,cache/name,dirs_exist_ok=True)
source_hashes={str(p.relative_to(cache)):hashlib.sha256(p.read_bytes()).hexdigest() for p in cache.rglob('*') if p.is_file()}
start=time.monotonic();result=bpy.ops.fluid.bake_mesh()
assert 'FINISHED' in result
rows=[]
for frame in (32,48,64):
    scene.frame_set(frame)
    obj=ob.evaluated_get(bpy.context.evaluated_depsgraph_get());me=obj.to_mesh();me.calc_loop_triangles()
    v=np.empty((len(me.vertices),3),'f');me.vertices.foreach_get('co',v.ravel())
    mat=np.array(obj.matrix_world);v=np.einsum('ij,kj->ik',v,mat[:3,:3])+mat[:3,3]
    tri=np.empty((len(me.loop_triangles),3),'i');me.loop_triangles.foreach_get('vertices',tri.ravel())
    assert len(v)>1000 and np.isfinite(v).all()
    np.savez_compressed(folder/'geo'/f'{frame:04}.npz',v=v.astype('f'),tri=tri)
    rows.append({'frame':frame,'vertices':len(v),'triangles':len(tri)})
    obj.to_mesh_clear()
for name,digest in source_hashes.items():assert hashlib.sha256((cache/name).read_bytes()).hexdigest()==digest,name
meta=json.loads(Path('out/v1219/a/simulation.json').read_text());meta['remesh']={'blender':'4.5.18','radius':radius,'smooth_positive':pos,'smooth_negative':neg}
(folder/'simulation.json').write_text(json.dumps(meta,indent=2)+'\n')
report={'case':case,**meta['remesh'],'frames':rows,'seconds':time.monotonic()-start,'data_cache_unchanged':True,'base_cache':'V12.19 A'}
(folder/'report.json').write_text(json.dumps(report,indent=2)+'\n');(folder/'rebuilt.done').touch()
print('REBUILT',json.dumps(report),flush=True)
