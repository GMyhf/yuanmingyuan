"""A low wave train and expanding capillary ripples with floating duckweed."""
from math import pi, tau, sin, cos, exp, sqrt
import numpy as np


def level(x,y):
    z=.0012*sin(13*x+18*y+sin(3*x))+.0022*cos(5*y+sin(4*x+2*y))
    r2=(x+2.62)**2+(y+2.594)**2
    ripple=exp(-r2*2.85)
    z+=ripple*(.00164*sin(49*x+24*y+1.2*cos(16*y))+.00075*sin(57*y-18*x))
    return z


def animate(ob):
    """Preserve tangential positions. Reuse the same attachment field for the duckweed."""
    xyz=np.empty((len(ob.data.vertices),3),dtype='f')
    ob.data.vertices.foreach_get('co',xyz.ravel())
    x,y,z=xyz.T
    r=np.sqrt((x+2.507)**2+(y+2.454)**2)
    mask=.00104*np.exp(-((r-.137)/.087)**2)
    angle=169.*r
    broad=.00135*np.sin(.78*x+.17*y)
    path=9.6*x+14.71*y+.82*np.sin(2.*x)
    ob.shape_key_add(name='水面基准',from_mix=False)
    for label,amp,phase,cycles in [('泛波',broad,path,3.),('细纹',mask,angle,7.)]:
        for i in range(2):
            key=ob.shape_key_add(name=label+(' · 起' if i==0 else ' · 落'),from_mix=False)
            pos=xyz.copy()
            pos[:,2]+=amp*np.cos(phase+i*pi*.5)
            key.data.foreach_set('co',pos.ravel())
            key.slider_min=-1.
            for f in [*range(0,143,4),143]:
                t=(f-72)/143.
                key.value=.95*cos(t*tau*cycles+i*pi*.5)
                key.keyframe_insert(data_path='value',frame=f,group=label)
    ob.data.shape_keys.name=ob.name+' · 风纹'
