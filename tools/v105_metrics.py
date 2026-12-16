"""Measure exported geometry before any rendering or surface edge blending."""
from pathlib import Path
import numpy as np,csv
root=Path('out/v105')
rows=[]
for f in range(1,101):
    with np.load(root/'geo'/f'{f:04}.npz') as g:
        v=g['v']
        assert np.isfinite(v).all() and g['tri'].max()<len(v)
        x,y,z=v.T
        # Two strips away from the nozzles, rocks, and the outflow boxes.
        sample=z[(abs(x)>1.53)&(abs(x)<1.92)&(abs(y)<.78)&(z>.17)&(z<.7)]
        assert len(sample)>10
        foam=g['FOAM']
        visible=(np.hypot(foam[:,0],foam[:,1])<1.96)&(foam[:,2]>.33)
        # Signed sum of tetrahedra, before trimming the render mesh.
        tri=g['tri']
        volume=0.
        for i in range(0,len(tri),100000):
            a,b,c=v[tri[i:i+100000]].astype(float).transpose(1,0,2)
            volume+=np.einsum('ij,ij->',a,np.cross(b,c))/6
        rows.append([f,len(v),*np.percentile(sample,[10,50,90]),z.max(),len(g['SPRAY']),len(foam),visible.sum(),abs(volume)])
with (root/'metrics.csv').open('w') as file:
    out=csv.writer(file)
    out.writerow(['simulation_frame','vertices','strip_z10','strip_z50','strip_z90','jet_top','spray','foam','foam_in_crop','mesh_m3'])
    out.writerows(rows)
a=np.array(rows[52:])
print('min, median, max / frames 53-100')
print(np.round(np.percentile(a,[0,50,100],axis=0),4))
print('first/last volumes',np.median(a[:8,-1]),np.median(a[-8:,-1]))
print('first/last 8 median levels',np.median(a[:8,3]),np.median(a[-8:,3]))
