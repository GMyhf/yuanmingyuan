"""Dashuifa studies: shared scalloped profile, relief and moving spray."""
import numpy as np
import bpy
import os
from opening_v2 import curves,material
from dashuifa_v6 import mesh

def edge(a,d=0):
    # Smoothed cusp of src/xiyang/site.js, widened to clear the existing rock islands.
    r=.928+.072*((np.sin(10*a)**2+.002)/1.002)**.25
    return (15.22*r+d)*np.sin(a),43.4-(9.9*r+d)*np.cos(a)

def basin(water):
    n=960
    a=np.linspace(0,2*np.pi,n,endpoint=False)
    x,y=edge(a)
    mesh('Pool',list(zip(x,y,[-8.26]*n))+[(0,43.4,-8.26)],
         [(n,i,(i+1)%n) for i in range(n)],water)
    ivory=material('Relief chrysanthemum',(.595,.506,.393))
    pale=material('Relief raised petals',(.69,.603,.487))
    damp=material('Relief splash zone',(.263,.233,.184))
    profile=[(-.1,-8.74),(-.1,-7.97),(-.17,-7.93),(-.17,-7.83),(-.11,-7.78),
             (.56,-7.78),(.62,-7.83),(.62,-7.94),(.52,-7.98),(.49,-8.05),
             (.49,-8.46),(.56,-8.51),(.61,-8.56),(.61,-8.74)]
    for k in range(80):
        angles=np.linspace(k*2*np.pi/80+.0004,(k+1)*2*np.pi/80-.0004,13)
        pts=[]
        for d,z in profile:
            X,Y=edge(angles,d)
            pts.extend(zip(X,Y,[z]*13))
        faces=[(i,i+13,i+14,i+1) for j in range(len(profile)-1) for i in range(j*13,j*13+12)]
        o=mesh('Rebated coping',pts,faces,ivory)
        o.data.materials.append(damp)
        for p in o.data.polygons:
            if p.index>=120 or p.index<12:p.material_index=1
    paths=[]
    b=np.linspace(0,np.pi*2,55)
    for u in (np.arange(80)+.5)*np.pi/40:
        x,y=edge(u,.49)
        dx,dy=np.subtract(edge(u+.0001,.49),edge(u-.0001,.49))
        L=np.hypot(dx,dy)
        for j in range(10):
            phi=j*np.pi/5
            r=.094+.068*np.cos(b)
            q=r*np.cos(phi)-.024*np.sin(b)*np.sin(phi)
            z=r*np.sin(phi)+.024*np.sin(b)*np.cos(phi)
            paths.append((np.stack([x+dx/L*q,y+dy/L*q,-8.245+z],1),.015+.009*np.sin(b)**2))
        for sign in (-1,1):
            t=b/(2*np.pi)
            X,Y=edge(u+sign*(.016+.016*t),.5)
            paths.append((np.stack([X,Y,-8.245+.084*np.sin(b)],1),.016+.012*np.sin(b)**2))
    curves('Petal relief',pale,paths)

def details(scene):
    from v92_models import tree_site,grove
    rng=np.random.default_rng(102)
    for s in (-1,1):
        for i in range(18):
            tree_site((s*rng.uniform(38.7,47),rng.uniform(11,72),-8.76),rng.uniform(5,13))
        for i in range(16):
            tree_site((s*rng.uniform(5,38),rng.uniform(64,76),-8.76),rng.uniform(5,12))
        for x,y,h in [(16.9,48,6.2),(20,51,7.5),(22,47,4.5),(28,55,8.2)]:
            tree_site((s*x,y,-8.76),h*rng.uniform(.86,1.12))
    grove(scene,9)
    # Preserve the nozzle anchor; advect breakup along the falling part of the jet.
    splines=bpy.data.objects['Tower spray and stag plume'].data.splines
    original=np.empty((len(splines),49,4),dtype='f')
    for sp,row in zip(splines,original):sp.points.foreach_get('co',row.ravel())
    t=np.linspace(0,1,49)
    phase=rng.random((len(splines),1))*6.28
    n=16500
    ids=rng.integers(len(splines),size=n)
    if os.getenv('YMY_V105'):
        ids=rng.choice(np.flatnonzero(abs(original[:,0,0])>4),size=n)
    angle=rng.uniform(0,2*np.pi,n)
    vec=np.stack([np.cos(angle),np.sin(angle),np.zeros(n)],1)
    height=rng.uniform(.21,.87,n)**2
    radius=rng.uniform(.007,.029,n)
    start=rng.random(n)
    spread=rng.uniform(.12,.92,n)
    unit=np.array([(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1.55),(0,0,-1.55)])
    faces=np.array([(0,2,4),(2,1,4),(1,3,4),(3,0,4),(2,0,5),(1,2,5),(3,1,5),(0,3,5)])
    m=mesh('Impact droplets',[(0,0,0)]*(6*n),(faces+6*np.arange(n)[:,None,None]).reshape(-1,3).tolist(),
           material('Broken foam',(.68,.78,.8),.17),True).data
    def animate(f):
        wave=phase+25*t-f*.81
        p=original.copy()
        p[:,:,0]+=.054*t*t*np.sin(wave)
        p[:,:,1]+=.065*t*t*np.cos(.79*wave)
        for sp,row in zip(splines,p):sp.points.foreach_set('co',row.ravel())
        u=(start+f/(24*np.sqrt(8*height/9.81)))%1
        pos=original[ids,-1,:3]+vec*(spread*u)[:,None]
        pos[:,2]+=4*height*u*(1-u)
        pts=pos[:,None,:]+unit*(radius*np.sin(np.pi*u)**.45)[:,None,None]
        m.vertices.foreach_set('co',pts.astype('f').ravel())
        m.update()
    return animate
