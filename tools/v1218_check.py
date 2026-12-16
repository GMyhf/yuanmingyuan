"""Read-only checks of exported flow, open-boundary throughput and cast contact."""
from pathlib import Path
import json
import bpy,numpy as np
from mathutils.bvhtree import BVHTree
root=Path('out/v1218')
assert (root/'baked.done').exists()
meta=json.loads((root/'simulation.json').read_text());basis=np.array(meta['sim_basis'])
with np.load(root/'collision.npz') as g:
    trees=[BVHTree.FromPolygons((g[k]@basis.T).tolist(),g['t'+k[1:]].tolist(),all_triangles=True) for k in g.files if k.startswith('v')]
rows=[];volume=[]
for frame in range(25,73):
    with np.load(root/'geo'/f'{frame:04}.npz') as g:
        v=g['v'];tri=g['tri']
        assert len(v)>100 and np.isfinite(v).all() and tri.max()<len(v)
        assert ((v>=np.array([-.05,-.12,-.39]))&(v<=np.array([.87,.12,.25]))).all(),(frame,v.min(0),v.max(0))
        outlet=v[v[:,0]>.23]
        assert len(outlet)>30,(frame,'no liquid beyond lips')
        vol=float(abs(np.einsum('ij,ij->i',v[tri[:,0]],np.cross(v[tri[:,1]],v[tri[:,2]])).sum()/6))
        volume.append(vol)
        near=v[(v[:,0]>.01)&(v[:,0]<.24)]
        contacts=[]
        for p in near[::max(1,len(near)//450)]:
            hits=[t.find_nearest(p) for t in trees]
            hit=min(hits,key=lambda a:a[3])
            contacts.append(float(np.dot(p-hit[0],hit[1])))
        row={'cache_frame':frame,'volume_m3':vol,'outlet_vertices':len(outlet),'max_x':float(v[:,0].max()),'minimum_contact_distance':min(contacts),'mesh_vertices':len(v),'particles':{k:len(g[k]) for k in ('SPRAY','BUBBLE') if k in g}}
        rows.append(row)
assert min(volume)>0
report={'frames':rows,'volume_range_m3':[min(volume),max(volume)],'median_volume_m3':float(np.median(volume)),'voxel_size_m':.9/224,'note':'Surface/voxel contact and open-boundary volume statistics; not a proof of mass conservation or historical nozzle parameters.'}
(root/'flow-checks.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({k:v for k,v in report.items() if k!='frames'},indent=2),flush=True)
print('48 frames: finite geometry, in-domain bounds, and liquid beyond lips',flush=True)
(root/'checked.done').touch()
