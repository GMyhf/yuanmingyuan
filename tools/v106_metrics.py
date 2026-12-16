from pathlib import Path
import numpy as np
from v106_water import jets,level,beads
rows=[]
for f in range(53,101):
    with np.load(f'out/v105/geo/{f:04}.npz') as g:
        v=g['v']
        x,y,z=v.T
        band=(abs(x)>1.53)&(abs(x)<1.92)&(abs(y)<.78)&(z>.17)&(z<.7)
        core=np.hypot(x,y)<.86
        w=v.copy()
        level(w)
        assert np.array_equal(v[core],w[core])
        foam=g['FOAM']
        rows.append([f,np.median(z[band]),np.median(w[band,2]),z.max()-.36,
            max(p[:,2].max() for p,r in jets(f))-.36,
            len(beads(foam,True,False)),len(beads(foam,True,True))])
a=np.array(rows)
assert np.isfinite(a).all()
np.savetxt('out/v106/metrics.csv',a,delimiter=',',fmt='%.6f',comments='',
    header='cache_frame,raw_band_z,controlled_band_z,raw_height_m,hybrid_height_m,old_foam_beads,new_foam_beads')
print(a[:8].mean(0),a[-8:].mean(0),a.mean(0),a.min(0),a.max(0))
