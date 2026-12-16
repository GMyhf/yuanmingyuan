"""Local metres. Keep FLIP contact geometry; control the free surface and high jets."""
import numpy as np

def smooth(t):
    u=np.clip(t,0,1)
    return u*u*(3-2*u)

def level(p):
    z=p[:,2]
    w=smooth((np.hypot(*p[:,:2].T)-.86)/.65)*smooth((z-.07)/.19)*(1-smooth((z-.7)/.63))
    z-=.90*w*(z-.36)

def beads(p,foam,controlled):
    if controlled:level(p)
    p=p[(np.hypot(*p[:,:2].T)<1.96)&(p[:,2]>.33)]
    cell=(.083 if controlled else .044) if foam else .034
    ix=np.floor(p/cell).astype('i')
    _,keep=np.unique(ix@np.array([65536,256,1]),return_index=True)
    p=p[keep]
    return p[p[:,2]<(.52 if controlled else .64)] if foam else p

def jets(frame):
    u=np.linspace(0,1,129)
    for i in range(9):
        a=i*2.4
        h=7.42-.17*i+.085*np.sin(frame*.17+a)
        v=np.sqrt(19.62*h)
        duration=(v+np.sqrt(v*v+19.62*.08))/9.81
        t=u*duration
        phase=(frame/24-t)*17+a
        spread=np.sin(np.pi*u)*(.017+.095*u)
        x=.13*np.cos(a)*(1-u)+(-1)**i*(.68+i*.104)*u
        y=.57+(.14+.42*u)*np.sin(a)
        z=.44+t*(v-4.905*t)
        for strand in range(2):
            b=phase+strand*2.7
            xyz=np.stack([x+spread*np.sin(b),y+spread*np.cos(1.3*b),z],1)
            r=(.041-.031*smooth(u*1.68))*(1+.19*np.sin(2*b))
            r*=1-smooth((u-.36)/.28)*smooth((np.sin(3*b)-.1)/.47)
            yield xyz,r*(.63 if strand else 1)
