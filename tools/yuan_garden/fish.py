"""Small pond carp. Individual scales, soft fins and a tail-driven swimming wave."""
from math import sin, cos, pi, tau, exp, sqrt
from random import Random
import numpy as np
from mathutils import noise
from .mesh import (X,Y,Z,V,Mesh,clamp,smooth,rgb,frame,az,catmull,collection,asset,instance)
from . import surface as S

# x, centreline height, half breadth, dorsal and ventral radii in mm.
RINGS=[(132.,-9.4,.34,.31,.26),(129.,-8.,7.81,6.,5.62),(117.,-4.9,16.8,15.7,12.8),
       (97.,-.52,23.4,25.9,21.),(76.,.03,27.6,31.6,27.4),(47.,.38,31.,37.7,32.3),
       (12.,1.,30.88,39.8,33.31),(-21.,1.25,27.14,35.7,29.),(-49.,1.9,21.47,28.5,21.94),
       (-73.,1.34,13.8,19.31,15.9),(-94.,1.25,9.9,14.,12.36),
       (-116.,1.71,7.8,13.3,11.86),(-127.,1.97,2.12,12.04,11.45)]


def profile(t):
    q=clamp(t,0.,.99999)*(len(RINGS)-1)
    j=int(q)
    v=q-j
    a,b,c,d=(RINGS[min(len(RINGS)-1,max(0,k))] for k in range(j-1,j+3))
    return [f+.5*v*(g-e+v*(2.*e-5.*f+4.*g-h+v*(3.*(f-g)+h-e)))
            for e,f,g,h in zip(a,b,c,d)]


def shape(t,a,lift=0.):
    x,z,w,r,d=profile(t)
    u=sin(a)
    v=cos(a)
    return V((x,u*(w+lift),z+v*((r if v>0 else d)+lift)))*.001


def pattern(pt,gold,offset):
    p=pt*V((13.1,18.8,15.4))+offset
    v = noise.fractal(p,.79,2.19,3)
    variant=noise.noise(p*1.57+V((3.2,1.8,-2.9)))
    ventral=smooth((pt.z+.023)*48.)
    ivory=rgb('e2d4b5').lerp(rgb('ffedd2'),smooth(.53+pt.z*16.))
    if gold:
        shade=rgb('cc6c18').lerp(rgb('ffbf37'),smooth(.79-pt.z*13.+.28*variant))
        return ivory.lerp(shade,clamp(.14+ventral))
    red=rgb('dd3611').lerp(rgb('f77624'),smooth(.15-.58*variant))
    spot=clamp(.3+.42*ventral+v*2.6-.1)
    pigment=ivory.lerp(red,smooth(spot*1.83-.55))
    return pigment.lerp(rgb('2c2522'),smooth((variant-.42)*12.)*ventral)


def fins(c,rng,gold):
    sheets,spines=Mesh(),Mesh()
    light=rgb('dfcb9f') if not gold else rgb('ff9f22')
    dark=rgb('aa7447') if not gold else rgb('c76119')
    def sail(sample,nrays,reso,red=.13):
        def point(t,v):
            pos=sample(t,v)
            ridge=cos(tau*nrays*v)
            color=dark.lerp(light,clamp(.27+.54*t+.142*ridge))
            return pos,color.lerp(rgb('ed611c'),.77*smooth((red-t)*3.))
        sheets.patch(reso,nrays*4,point)
        for i in range(nrays+1):
            v=i/nrays
            path=[sample(j/9.,v) for j in range(10)]
            spines.tube(path,[.00046*(1-j/9.)+.000067 for j in range(10)],
                        light*rng.uniform(.67,.94),4,False)
    def caudal(t,v):
        # Forked, with upper and lower lobes slightly unequal.
        s=2*v-1
        l=44.+18.*sin(pi*min(.97,abs(s)*.68))**2+3.8*s
        z=s*(11.6+29.3*t)+t*3.*sin(s*pi)
        return V((-117.1-t*l,2.*sin(t*pi+v*1.73)+1.34*cos(29*v)*t,1.22+z))*.001
    sail(caudal,19,18,.27)
    def dorsal(t,v):
        base=shape(.361+.376*v,0.,-3.1)
        h=.0043+.026*(1.-v)**.63+.0051*cos(pi*v*1.93)
        h*=.37+.63*smooth(v*10)
        return base+V((-.021*t,.00112*t*cos(tau*17*v),h*t))
    sail(dorsal,17,12,.48)
    def anal(t,v):
        return shape(.611+.113*v,pi,-3.)+V((-.034*t,0,-(.015+.011*sin(v*pi))*t))
    sail(anal,8,9,.23)
    for sign in (-1,1):
        def pectoral(t,v):
            base=shape(.304+.055*v,sign*(1.69+.43*v),-1.33)
            x=t*(.021+.0176*sin(pi*(v+.13)))
            return base+V((-x,sign*t*(.029+.012*sin(v*pi))*cos(v*.94),-.021*v*t+.0048*sin(pi*t)))
        sail(pectoral,12,14,.31)
        def pelvic(t,v):
            base=shape(.483+.063*v,sign*(2.62+.31*v),-1.56)
            return base+V((-t*(.017+.011*sin(v*pi)),sign*.017*t*(1.-.37*v),-t*(.0128+.005*sin(pi*v))))
        sail(pelvic,9,8,.45)
    sheets.finish(c,'鲤 · 透明软鳍与尾叶',S.layer('鱼鳍 · 透光',rough=.31,trans=.39,veil=.35,noise=532.,bump=.000041))
    spines.finish(c,'鲤 · 鳍条',S.layer('鳍条',rough=.39,trans=.27))


def swim(c,seed):
    # The same analytic deformation on every part prevents fin detachment.
    phase=seed*.721
    for ob in c.objects:
        if ob.type!='MESH':
            continue
        xyz=np.empty((len(ob.data.vertices),3),'f')
        ob.data.vertices.foreach_get('co',xyz.ravel())
        ob.shape_key_add(name='静水',from_mix=False)
        for n in range(2):
            key=ob.shape_key_add(name='尾波 '+str(n+1),from_mix=False)
            arr=xyz.copy()
            x,y,z=xyz.T
            u=np.clip((.132-x)/.315,.0,1.05)
            th=5.45*u+n*pi/2
            gain=.0031+.031*u**2.61
            slope=(.031*2.61*u**1.61*np.cos(th)-5.45*gain*np.sin(th))/(-.315)
            arr[:,0]=x-slope*y
            arr[:,1]=y+gain*np.cos(th)
            key.data.foreach_set('co',arr.ravel())
            key.slider_min=-1.
            for f in [*range(0,143,4),143]:
                t=phase+tau*6*f/143.+.28*sin(4*pi*f/143.)
                key.value=.92*(cos(t) if n==0 else sin(t))
                key.keyframe_insert(data_path='value',frame=f,group='摆尾')
        ob.data.shape_keys.name=ob.name+' · 游动'


def carp(lib,name='红白鲤',*,seed=38,gold=False):
    rng=Random(seed)
    c=collection(lib,name,1 if not gold else 3)
    body,scales,gills,face,iris,eye=Mesh(),Mesh(),Mesh(),Mesh(),Mesh(),Mesh()
    offset=V((rng.random()*4.2,rng.random()*5,rng.random()*2.4))
    def pigment(p):
        return pattern(p,gold,offset)
    def point(t,v):
        p=shape(t,v*tau)
        return p,pigment(p)
    body.patch(120,77,point,wrap=True)
    for i in range(32):
        t=.328+i*.01998
        for j in range(30):
            a=tau*((j+.5*(i%2))/30.)
            size=rng.uniform(.87,1.14)
            center=shape(t,a)
            color=pigment(center)*rng.uniform(.84,1.07)
            def scale(x,y):
                q=t+(x-.31)*.026*size
                theta=a+(2*y-1)*.137*max(.01,sin(pi*x**1.22))**.43
                lift=.046+x*.43-.14*(y*2-1)**2
                p=shape(q,theta,lift)
                dye=color.lerp(pigment(p),.19)
                return p,dye*(.84+.28*x+.27*smooth((x-.81)*6.))
            scales.patch(5,5,scale)
    for side in (-1,1):
        arc=[shape(.285+.017*sin(i*pi/21),side*(.43+i*.101),.68) for i in range(22)]
        gills.tube(arc,.00073,pigment(arc[9])*.57,6)
        gills.tube([p+X*.0016 for p in arc],.00085,pigment(arc[9])*1.04,7)
        n=V((.381,.872*side,.39)).normalized()
        u,v,a=frame(n)
        pos=shape(.201,1.16*side,.24)
        iris.ellipsoid(pos,(.00523,.00503,.00211),rgb('c68825'),10,19,(u,v,a))
        eye.ellipsoid(pos+n*.00146,(.00342,.00344,.00209),rgb('130f0a'),12,20,(u,v,a))
        nose=shape(.133,side*.684,.35)
        face.ellipsoid(nose,(.00131,.0018,.00126),rgb('965031'),7,11)
        for dy in (.68,1.):
            pts=catmull([V((.127,side*.010*dy,-.008)),V((.123,side*.014*dy,-.012)),
                         V((.117,side*.019*dy,-.016)),V((.112,side*.023*dy,-.015))],4)
            face.tube(pts,[.000832*(1.-j/13.)+.000093 for j in range(13)],rgb('deb082'),6)
    face.ellipsoid(V((.1308,0,-.0102)),(.00133,.00813,.0035),rgb('603429'),8,17)
    path=[V((.132-.00238*abs(cos(a)),.00836*cos(a),-.010+.00357*sin(a))) for a in (tau*j/32 for j in range(33))]
    face.tube(path,.00139,rgb('e1a473'),7)
    body.finish(c,'鲤 · 胴体与体色',S.layer('鲤 · 皮肤',rough=.28,coat=.31,ior=1.37,noise=261.,bump=.000097))
    scales.finish(c,'鲤 · 覆鳞',S.layer('鲤 · 鳞片',rough=.24,coat=.48,metal=.09,noise=546.,bump=.000063))
    gills.finish(c,'鲤 · 鳃盖',S.porcelain())
    face.finish(c,'鲤 · 口鼻与须',S.layer('鲤 · 软唇',rough=.434,coat=.21))
    iris.finish(c,'鲤 · 虹膜',S.porcelain())
    eye.finish(c,'鲤 · 瞳孔',S.cornea())
    fins(c,rng,gold)
    swim(c,seed)
    asset(c,'池鲤形态习作。置于水平面下，+X 为前方，双形态键驱动摆尾。',['鱼','池鲤'])
    return c
