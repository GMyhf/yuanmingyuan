"""Shared moving clearance envelope for the robe, trim and trouser meshes."""
import numpy as np

def smooth(x):
    t=np.clip(x,0,1)
    return t*t*(3-2*t)

def envelope(x,z,phase):
    # Same 55% stance and cubic swing as foot_pose, with no ankle offset.
    u=(phase/(2*np.pi)+np.array([.5,0.]))%1
    back,front=.69*(.275-u+smooth((u-.55)/.45))
    low=smooth((.76-z)/.57)
    shift=low*((front+back)*.5+(front-back)*.36*np.tanh(x*17))
    depth=1+low*(.12+.48*abs(front-back)/.38)
    return shift,depth

def follow(q,phase):
    mask=q[:,2]<.76
    x,y,z=q[mask].T
    shift,depth=envelope(x,z,phase)
    q[mask,1]=y*depth+shift

def fit_trousers(q,phase):
    # Keep the moving shin inside a conservative inscribed oval above the hem.
    # The shoe and contact poses stay untouched.
    x,y,z=q.T
    shift,depth=envelope(x,z,phase)
    w=np.interp(z,[.17,.36,.65,.82],[.211,.201,.177,.151])
    d=np.interp(z,[.17,.36,.65,.82],[.149,.139,.122,.11])*depth
    norm=np.hypot(x/w,(y-shift)/d)
    scale=1-smooth((z-.118)/.05)*np.maximum(0,1-1/np.maximum(norm,1e-6))
    q[:,0]=x*scale
    shift2,_=envelope(q[:,0],z,phase)
    q[:,1]=shift2+(y-shift)*scale
