import os
"""Plate ref9, layout in src/xiyang/dashuifa.js. Model units, not a survey."""
import bpy
import numpy as np
from opening_v2 import material,curves
from dashuifa_v6 import mesh,lathe,block

def court():
    stone=material('Relief tower',(.56,.49,.39))
    trim=material('Relief cornice',(.72,.63,.51))
    patina=material('Bronze pipe',(.112,.102,.063))
    leaf=material('Myrtle clipped',(.044,.099,.021))
    grass=material('Parterre',(.135,.18,.047))
    water=bpy.data.materials['Basin']
    jet=bpy.data.materials['Aerated water']
    rng=np.random.default_rng(101)
    a=np.linspace(0,2*np.pi,129)
    t=np.linspace(0,1,49)
    lines=[];spray=[];hedges=[]
    def line(group,x,y,z,r):
        p=np.stack(np.broadcast_arrays(x,y,z),1)
        group.append((p,np.broadcast_to(r,len(p))))
    def plume(x,y,z,angle,reach,height,fall,r):
        for k in range(3):
            b=angle+rng.normal(0,.06)
            q=t*reach+rng.normal(0,.024,len(t))*t
            line(spray,x+q*np.cos(b),y+q*np.sin(b),z+2*np.sqrt(height)*(np.sqrt(height)+np.sqrt(height+fall))*t*(1-t)-fall*t*t,
                 r*(1-.57*t)*rng.uniform(.6,1.3,len(t)))
    block(0,45,-9.32,1200,1200,1.18,grass)
    block(0,30,-9.05,74,63,.66,stone)
    # Staggered stone joints in the approach, kept below planting and water.
    joint=material('Paving joints',(.23,.19,.14))
    joints=[]
    for i in range(47):
        y=2+i*1.25
        line(joints,[-37,37],y,-8.691,.012)
        for x in np.arange(-36,36,2.5):
            line(joints,x+1.25*(i%2),[y,y+1.25],-8.691,.009)
    curves('Paving',joint,joints)
    block(0,3,-8.94,100,12,.45,stone)
    for s in (-1,1):
        x=s*25
        y=36
        # Four-lobed pools, with a stepped coping and a continuous stone skirt.
        r=7.6*(1-.105*np.cos(4*a))
        def ring(offset,z):
            return list(zip(x+(r+offset)*np.cos(a),y+(r+offset)*np.sin(a),np.full(len(a),z)))
        mesh('Side pool',ring(0,-8.26)[:-1],[tuple(range(128))],water)
        profile=[(-.22,-8.68),(-.22,-8.04),(.36,-8.04),(.36,-8.7)]
        verts=sum([ring(d,h) for d,h in profile],[])
        mesh('Lobed rim',verts,[(j,j+1,j+130,j+129) for i in range(3) for j in range(i*129,i*129+128)],stone)
        for d,h,w in [(.34,-8.05,.094),(-.2,-8.05,.08),(.39,-8.49,.055),(.93,-8.66,.085)]:
            line(lines,x+(r+d)*np.cos(a),y+(r+d)*np.sin(a),h,w)
        for z,w,h in [(-8.65,5.6,.85),(-7.8,5.2,.24),(-7.56,4.7,2.32),(-5.24,5,.23),(-5.01,5.4,.23),(-4.78,4.5,.15)]:
            block(x,y,z+h/2,w,w,h,stone if h>.4 else trim)
        z=-4.63
        for k in range(13):
            w=3.5*.905**k
            h=.98-.035*k
            block(x,y,z+.4*h,w,w,.8*h,stone)
            block(x,y,z+.9*h,w*1.14,w*1.14,.2*h,trim)
            for b in np.arange(4)*np.pi/2:
                u,v=np.cos(b),np.sin(b)
                for d,l,H,Z in [(w/2,.39*w,.31*h,z+.4*h),(2.35,1.94,.94,-6.4)][:1 if k else 2]:
                    p=l*np.array([-1,1,1,-1,-1])
                    line(lines,x+d*u-p*v,y+d*v+p*u,Z+H*np.array([-1,-1,1,1,-1]),H*.104)
                    R=H*(.52+.2*np.cos(8*a))
                    line(lines,x+d*u-v*R*np.cos(a),y+d*v+u*R*np.cos(a),Z+R*np.sin(a),H*.09)
            z+=h
        lathe(x,y,[(z,.51),(z+.27,.33),(z+.47,.68),(z+.56,.64),(z+.58,.04)],trim)
        for b in np.arange(24)*np.pi/12:
            plume(x,y,z+.58,b,rng.uniform(3.25,3.92),rng.uniform(.78,2.32),z+.58+8.26,.024)
        for k in range(36):
            b=k*np.pi/18
            d=5.63-.53*np.cos(4*b)
            X,Y=x+d*np.cos(b),y+d*np.sin(b)
            Z=-6.9+.55*(k%4)
            lathe(X,Y,[(-8.36,.14),(-8,.09),(Z-.28,.077),(Z-.18,.15),(Z,.09)],patina,12)
            plume(X,Y,Z,b,.55,3.25,Z+8.26,.032)
        for b in np.arange(4)*np.pi/2+np.pi/4:
            X,Y=x+2.35*np.cos(b)*2**.5,y+2.35*np.sin(b)*2**.5
            lathe(X,Y,[(-7.8,.29),(-7.2,.19),(-7.1,.31),(-6.98,.16)],patina)
            plume(X,Y,-6.98,b,2.2,1.28,1.29,.041)
        # Clipped umbrella trees, separated from the tower waterworks.
        X=s*8.6
        if not os.getenv("YMY_V111"):block(s*9,22.9,-8.65,15,9,.15,grass)
        for j in (-1,1):
            line(hedges,X+5.8*np.cos(a),23+j*(1.55+.81*np.sin(3*a))*np.sin(a),-8.46,.18)
            for q in (-1,1):
                line(hedges,X+q*(3.8+1.22*np.cos(a)),23+j*(2.3+.87*np.sin(a)),-8.48,.14)
        if not os.getenv("YMY_V111"):
            lathe(X,23,[(-8.62,.24),(-5,.14),(9.25,.055)],patina)
            for k in range(10):
                Z=-6.3+k*1.69
                R=2.08 if not k else 1.32-.087*k
                lathe(X,23,[(Z-.1,.03),(Z,R),(Z+.36*R,.86*R),(Z+.62*R,.54*R),(Z+.77*R,.01)],leaf)
            lathe(X,23,[(8.89,.01),(9.25,.43),(9.83,.36),(10.15,.01)],leaf)
        # Return walls and bordered approaches.
        block(s*37,39,-6.85,.86,47,3.7,stone)
        block(s*37,39,-4.92,1.18,47,.22,trim)
        block(s*30.5,61,-6.85,13,1,3.7,stone)
        block(s*30.5,61,-4.92,13,1.24,.22,trim)
        for j in range(12):
            block(s*37,17+4*j,-6.77,1.34,1.35,4.04,stone)
            block(s*37,17+4*j,-4.69,1.62,1.62,.23,trim)
        for j in range(6):
            X=s*(16.8+j%2*2.25)
            Y=42+j//2*4.1
            lathe(X,Y,[(-8.7,.79),(-8.43,.64),(-8.11,.38),(-7.25,.82),(-7.1,.88)],trim)
            if not os.getenv("YMY_V11"):lathe(X,Y,[(-7.11,.16),(-6.93,.89),(-6.28,.72),(-4.51,.02)],leaf)
    for b in np.arange(18)*np.pi/9:
        plume(.16*np.cos(b),42.72+.16*np.sin(b),-7.28,b,rng.uniform(.71,1.51),rng.uniform(3.4,5.8),.97,.015)
    curves('Tower mouldings',trim,lines)
    if os.getenv('YMY_V111'):
        from v111_garden import garden
        garden(hedges)
    else:
        # Scatter tiny leaf planes over the actual trimmed crowns and parterre edges.
        clusters=[]
        for o in list(bpy.context.scene.objects):
            if o.type!='MESH' or not o.data.materials or o.data.materials[0]!=leaf:continue
            pts=np.array([tuple(v.co) for v in o.data.vertices])
            for lo in range(0,len(pts)-32,32):
                A,B=pts[lo:lo+32],pts[lo+32:lo+64]
                n=1400
                j=rng.integers(0,32,n)
                clusters.append(A[j]+(B[j]-A[j])*rng.random((n,1))+(A[(j+1)%32]-A[j])*rng.random((n,1)))
        for pts,_ in hedges:
            clusters.append(np.repeat(pts,18,axis=0)+rng.normal(0,.105,(len(pts)*18,3)))
        P=np.concatenate(clusters)
        P+=rng.normal(0,.033,P.shape)
        for i,c in enumerate([(.052,.106,.019),(.114,.163,.032),(.028,.072,.014)]):
            Q=P[i::3]
            D=rng.normal(0,.046,Q.shape)
            E=rng.normal(0,.032,Q.shape)
            mesh('Clipped leaves',np.stack([Q+D,Q+E,Q-D,Q-E],1).reshape(-1,3).tolist(),
                 np.arange(len(Q)*4).reshape(-1,4).tolist(),material('Leaf tips',c))
        curves('Parterre scrolls',leaf,hedges)
    curves('Tower spray and stag plume',jet,spray)
