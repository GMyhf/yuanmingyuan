"""Second study: carved returns, parterres and ballistic spray."""
import os
import numpy as np
from opening_v2 import material,curves


def enrich(block,lathe,mesh):
    rng=np.random.default_rng(1616)
    lime=material('Relief edge',(.54,.45,.34))
    trim=material('Relief carving',(.71,.625,.49))
    leaf=material('Myrtle',(.042,.093,.018))
    paths=[]
    def line(x,y,z,r):
        points=np.stack(np.broadcast_arrays(x,y,z),axis=1)
        paths.append((points,np.broadcast_to(r,len(points))))
    a=np.linspace(0,2*np.pi,73)
    t=np.linspace(0,1,38)
    for s in (-1,1):
        block(s*5.66,53.3,-7.49,2.39,1.84,1.45,lime)
        for k in range(2):
            x=np.array([6.55,23])
            y=56.34-k*.86
            z=.14-(x-6.8)*.28-1.94*k
            block(s*14.775,y+.44,(z[0]+z[1])/2-.36,17.14,1.02,.74,lime,s*np.arctan(.28))
            for h,r in [(0,.17),(-.28,.085),(-.53,.144)]:
                line(s*x,y,z+h,r)
            for i in range(16):
                u=6.95+i*1.04
                v=.14-(u-6.8)*.28-1.94*k
                if i%4==0:
                    block(s*u,y+.19,v-.48,.48,1.38,2.2,lime)
                    block(s*u,y,v+.63,.65,.77,.18,trim)
                    lathe(s*u,y,[(v+.71,.18),(v+.91,.26),(v+1.22,0)],trim)
                else:
                    line(s*u+.13*np.cos(a),y-.11,v-.40+.13*np.sin(a),.033)
            # Irregular leaf clusters on continuous planters.
            n=17500
            u=rng.uniform(6.7,22.9,n)
            p=np.stack([s*u,y+rng.uniform(-.18,.18,n),.36-(u-6.8)*.28-1.94*k+.061*np.sin(u*6)+rng.normal(0,.084,n)],axis=1)
            d=rng.normal(0,.066,(n,3))
            e=rng.normal(0,.047,(n,3))
            mesh('Hedge',np.stack([p+d,p+e,p-d,p-e],axis=1).reshape(-1,3).tolist(),np.arange(4*n).reshape(-1,4).tolist(),leaf)
        for x,z,r in [(5.66,2.43,.38),(3.88,-5.88,.48),(6.97,-3.34,.41),(2.86,1.52,.38)]:
            y=52.55 if x==5.66 else 52.98
            for j in range(12):
                phi=j*np.pi/6
                dx=r*(.54+.39*np.cos(a))
                dz=r*.104*np.sin(a)
                line(s*x+dx*np.cos(phi)-dz*np.sin(phi),y,z+dz*np.cos(phi)+dx*np.sin(phi),.023)
        for j in range(10):
            z=-5.5+j*.68
            for sign in (-1,1):
                line(s*5.66+sign*(.31+.12*np.sin(np.pi*t)),52.55,z+.61*t,.025+.031*np.sin(t*np.pi))
        for j in range(20):
            x=6.54+j*.305
            u=(x-6.44)/6.24
            z=-2.56-4.42*(3*u*u-2*u**3)
            line(s*x+.093*np.cos(a),53.19,z-.32+.098*np.sin(a),.033)
        for j in range(7):
            line(s*(2.58+.38*j+.26*np.sin(np.pi*t)),52.98,-7.15+1.08*t+.21*np.sin(t*np.pi*2),.036+.081*np.sin(np.pi*t))
    for h,r in [(-7.73,.077),(-8.48,.093),(-8.6,.052)]:
        u=np.linspace(-1.4,1.4,180)
        if not os.getenv('YMY_V102'):line(15.44*np.sin(u),47-13.44*np.cos(u),h,r)
    curves('Carved roses and coping',trim,paths)


def mist(mesh):
    rng=np.random.default_rng(67)
    n=8400
    angle=rng.uniform(0,2*np.pi,n)
    direction=np.stack([np.cos(angle),np.sin(angle),np.zeros(n)],axis=1)
    p=np.array([0,42.72,-8.24])+direction*rng.uniform(1.4,2.13,(n,1))
    p[:2200]=[0,41.65,-6.23]+direction[:2200]*.48
    h=rng.uniform(.1,.95,n)**2
    length=rng.uniform(.13,1.12,n)
    phase=rng.random(n)
    size=rng.uniform(.006,.028,n)
    unit=np.array([(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1.4),(0,0,-1.4)])
    faces=np.array([(i,j,k) for i in (0,1) for j in (2,3) for k in (4,5)])
    m=mesh('Spindrift',[(0,0,0)]*(6*n),(faces+6*np.arange(n)[:,None,None]).reshape(-1,3).tolist(),material('Plume',(.69,.81,.84),.19),True).data
    def update(f):
        t=(phase+f/(24*np.sqrt(8*h/9.81)))%1
        v=p+direction*(length*t)[:,None]
        v[:,2]+=4*h*t*(1-t)
        pts=v[:,None,:]+unit*(size*np.sin(np.pi*t)**.4)[:,None,None]
        m.vertices.foreach_set('co',pts.astype('f').ravel())
        m.update()
    return update
