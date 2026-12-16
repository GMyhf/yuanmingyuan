"""Test connected FLIP surface within front-left/right corridors, excluding the pond."""
from pathlib import Path
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import numpy as np
root=Path('out/v1213')
with (root/'flow.csv').open('w') as out:
    print('frame,cache,left_span_m,right_span_m',file=out)
    for frame in range(348,396):
        cache=frame-287
        with np.load(f'out/v1211/geo/{cache:04}.npz') as data:
            v,t=data['v'],data['tri']
        x,y,z=v.T
        spans=[]
        for lo,hi in [(-1.22,-.26),(.12,1.08)]:
            keep=(x>lo)&(x<hi)&(y>-1.96)&(y<-.87)&(z>.43)&(z<1.07)
            tri=t[keep[t].all(1)]
            idx,inv=np.unique(tri.ravel(),return_inverse=True)
            if not len(idx):
                spans.append(0);continue
            edges=inv.reshape(-1,3)
            adj=coo_matrix((np.ones(inv.size,'b'),(inv,np.roll(edges,1,1).ravel())),shape=(len(idx),)*2)
            n,l=connected_components(adj,directed=False)
            bottom=np.full(n,np.inf);top=np.zeros(n)
            np.minimum.at(bottom,l,z[idx]);np.maximum.at(top,l,z[idx])
            spans.append(round(float(max(top-bottom)),4))
        print(frame,cache,*spans,sep=',',file=out)
