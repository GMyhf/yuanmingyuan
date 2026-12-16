"""Read identical primary particles and cached mesh through two Blender patches."""
import bpy,numpy as np,json,sys,hashlib,time
from pathlib import Path
root=Path('out/v1220').resolve()
version=bpy.app.version_string.split()[0]
assert version in ('4.5.3','4.5.18')
folder=root/('read-'+version);folder.mkdir(exist_ok=True)
reader=root/'input/reader.blend'
if version=='4.5.3' and not reader.exists():
    bpy.ops.wm.open_mainfile(filepath=str(Path('out/v1219/a/solved.blend').resolve()))
    domain=bpy.data.objects['Hound local FLIP']
    d=next(m.domain_settings for m in domain.modifiers if m.type=='FLUID')
    d.cache_directory=str(root/'input/cache')
    bpy.ops.wm.save_as_mainfile(filepath=str(reader))
else:bpy.ops.wm.open_mainfile(filepath=str(reader))
scene=bpy.context.scene;domain=bpy.data.objects['Hound local FLIP']
d=next(m.domain_settings for m in domain.modifiers if m.type=='FLUID')
assert d.cache_type=='MODULAR'
if Path(d.cache_directory)!=root/'input/cache':d.cache_directory=str(root/'input/cache')
rows=[]
for f in (32,48,64):
    start=time.monotonic();scene.frame_set(f)
    obj=domain.evaluated_get(bpy.context.evaluated_depsgraph_get())
    ps=next(p for p in obj.particle_systems if p.settings.type=='FLIP')
    points=np.empty((len(ps.particles),3),'f');ps.particles.foreach_get('location',points.ravel())
    velocity=np.empty_like(points);ps.particles.foreach_get('velocity',velocity.ravel())
    size=np.empty(len(points),'f');ps.particles.foreach_get('size',size)
    assert len(points)>1000 and np.isfinite(points).all() and np.isfinite(velocity).all()
    me=obj.to_mesh();me.calc_loop_triangles()
    v=np.empty((len(me.vertices),3),'f');me.vertices.foreach_get('co',v.ravel())
    matrix=np.array(obj.matrix_world);v=np.einsum('ij,kj->ik',v,matrix[:3,:3])+matrix[:3,3]
    faces=np.empty((len(me.loop_triangles),3),'i');me.loop_triangles.foreach_get('vertices',faces.ravel())
    assert len(v)>1000 and np.isfinite(v).all()
    np.savez_compressed(folder/f'{f:04}.npz',p=points,velocity=velocity,size=size,v=v.astype('f'),tri=faces)
    row={'frame':f,'particles':len(points),'vertices':len(v),'triangles':len(faces),'particle_bounds':[points.min(0).tolist(),points.max(0).tolist()],'particle_size_range':[float(size.min()),float(size.max())],'seconds':time.monotonic()-start}
    rows.append(row);obj.to_mesh_clear();print(version,json.dumps(row),flush=True)
report={'blender_version':bpy.app.version_string,'build_hash':bpy.app.build_hash.decode(),'settings':{'resolution':d.resolution_max,'mesh_scale':d.mesh_scale,'mesh_particle_radius':d.mesh_particle_radius,'particle_radius':d.particle_radius,'particle_number':d.particle_number,'mesh_smoothen_pos':d.mesh_smoothen_pos,'mesh_smoothen_neg':d.mesh_smoothen_neg},'frames':rows}
(folder/'report.json').write_text(json.dumps(report,indent=2)+'\n')
(folder/'read.done').touch()
