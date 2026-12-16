"""Neighbour-distance sensitivity and mesh reconstruction diagnostics; no new solve."""
from pathlib import Path
import json
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.ndimage import binary_dilation
from PIL import Image,ImageDraw
root=Path('out/v1220');dx=.9/224
frames=(32,48,64)

def mesh_metrics(v,tri):
    edges=np.vstack((tri[:,:2],tri[:,1:],tri[:,[2,0]]))
    graph=coo_matrix((np.ones(len(edges),'u1'),(edges[:,0],edges[:,1])),shape=(len(v),len(v))).tocsr()
    n,lab=connected_components(graph,directed=False)
    count=np.bincount(lab);signed=np.bincount(lab[tri[:,0]],weights=np.einsum('ij,ij->i',v[tri[:,0]],np.cross(v[tri[:,1]],v[tri[:,2]]))/6,minlength=n)
    vol=abs(signed)
    inlet=(v[:,0]>.015)&(v[:,0]<.075)&(abs(v[:,1])<.035)&(v[:,2]>-.025)&(v[:,2]<.045)
    src=np.unique(lab[inlet]);main=src[np.argmax(vol[src])]
    low=np.full((n,3),np.inf);high=np.full((n,3),-np.inf)
    for a in range(3):np.minimum.at(low[:,a],lab,v[:,a]);np.maximum.at(high[:,a],lab,v[:,a])
    diam=(6*vol/np.pi)**(1/3)
    detached=(~np.isin(np.arange(n),src))&(low[:,0]>.217)&(count>=12)&(signed*signed[main]>0)&(diam>=2*dx)
    return {'vertices':len(v),'triangles':len(tri),'components':int(n),'volume_m3':float(vol.sum()),'source_max_x':float(high[main,0]),'spans_domain':bool(high[main,0]>.84),'resolved_detached_meshes':int(detached.sum())}

rows=[]
for frame in frames:
    with np.load(root/f'read-4.5.18/{frame:04}.npz') as data:
        p=data['p'].astype(float);oldv=data['v'].astype(float);oldtri=data['tri']
    tree=cKDTree(p);nearest=tree.query(p,k=2,workers=2)[0][:,1]
    pairs=tree.query_pairs(1.25*dx,output_type='ndarray')
    distance=np.linalg.norm(p[pairs[:,0]]-p[pairs[:,1]],axis=1)
    inlet=(p[:,0]>.015)&(p[:,0]<.075)&(abs(p[:,1])<.035)&(p[:,2]>-.025)&(p[:,2]<.045)
    graphs=[]
    for factor in (.75,1.,1.25):
        edges=pairs[distance<=factor*dx]
        graph=coo_matrix((np.ones(len(edges),'u1'),(edges[:,0],edges[:,1])),shape=(len(p),len(p))).tocsr()
        n,lab=connected_components(graph,directed=False);count=np.bincount(lab)
        src=np.unique(lab[inlet]);main=src[np.argmax(count[src])]
        span=float(p[lab==main,0].max())
        graphs.append({'distance_m':factor*dx,'voxel_factor':factor,'components':int(n),'source_component_particles':int(count[main]),'source_max_x':span,'spans_domain':span>.84})
    meshes={'cached-453':mesh_metrics(oldv,oldtri)};vectors={'cached-453':oldv}
    for case in ('patch-base','radius-12','radius-10'):
        path=root/f'meshes/{case}/geo/{frame:04}.npz'
        if not path.exists():continue
        with np.load(path) as g:v=g['v'].astype(float);tri=g['tri']
        row=mesh_metrics(v,tri)
        row['volume_ratio_to_cached']=row['volume_m3']/meshes['cached-453']['volume_m3']
        if case=='patch-base':
            row['symmetric_vertex_distance_max']=float(max(cKDTree(oldv).query(v,workers=2)[0].max(),cKDTree(v).query(oldv,workers=2)[0].max()))
            row['same_vertices_in_order']=bool(np.array_equal(v,oldv));row['same_triangles_in_order']=bool(np.array_equal(tri,oldtri))
        meshes[case]=row;vectors[case]=v
    rows.append({'cache_frame':frame,'particle_count':len(p),'nearest_neighbour_m':{q:float(np.quantile(nearest,prob)) for q,prob in [('p05',.05),('median',.5),('p95',.95)]},'particle_graphs':graphs,'meshes':meshes})
    sheet=Image.new('RGB',(2400,1000),(22,26,30))
    entries=[('Primary particles',p),('Cached mesh: radius 1.5',oldv),('Rebuilt mesh: radius 1.2',vectors.get('radius-12',np.empty((0,3)))),('Rebuilt mesh: radius 1.0',vectors.get('radius-10',np.empty((0,3))))]
    for k,(name,points) in enumerate(entries):
        a=np.full((500,1200,3),(22,26,30),'u1')
        x=((points[:,0]+.02)/.9*1160+20).astype(int);y=((.20-points[:,2])/.6*430+50).astype(int)
        keep=(x>=0)&(x<1200)&(y>=40)&(y<490)
        mask=np.zeros((500,1200),bool);mask[y[keep],x[keep]]=True
        a[binary_dilation(mask,iterations=1)]=(120,202,242) if k else (242,192,100)
        x0=k%2*1200;y0=k//2*500;sheet.paste(Image.fromarray(a),(x0,y0))
        ImageDraw.Draw(sheet).text((x0+20,y0+12),f'{name} | cache {frame} | X/Z projection',fill='white')
    sheet.save(root/f'particle-mesh-{frame}.jpg',quality=95)
report={'voxel_size_m':dx,'frames':rows,'caveat':'Particles are discrete markers. Neighbour-graph connectivity depends on distance and is not a unique liquid topology. The stored Particle.size display value is not treated as a physical droplet radius.'}
(root/'diagnosis.json').write_text(json.dumps(report,indent=2)+'\n')
for row in rows:
    print(row['cache_frame'],'particle connections',[g['spans_domain'] for g in row['particle_graphs']],'meshes',{k:(v['spans_domain'],round(v.get('volume_ratio_to_cached',1),3)) for k,v in row['meshes'].items()},flush=True)
