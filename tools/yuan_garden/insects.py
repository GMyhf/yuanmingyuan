"""Millimetre-scale pollinator and dragonfly models with independently posed wings."""
from math import cos, sin, pi, tau, exp, sqrt
from random import Random

from .mesh import (V, X, Y, Z, ORIGIN, GOLD, Matrix, Mesh, clamp, smooth, rgb, az,
                   frame, bez, cubic, catmull, collection, empty, asset)
from . import surface as S

MM = .001


def mm(x,y,z):
    return V((x*MM,y*MM,z*MM))


def keys(obj, channel, index, pairs):
    """Local rotations in radians, never drivers or scripts."""
    arr = getattr(obj,channel)
    v = arr[index]
    for f,delta in pairs:
        arr[index] = v + delta
        obj.keyframe_insert(data_path=channel,index=index,frame=f,group='停歇')
    arr[index] = v


def membrane(c, body, side, hind, cool, seed, pose):
    """Wing in its own local hinge frame: a costal ridge, areoles, veins and stigma."""
    rng = Random(seed)
    label = ('后翅' if hind else '前翅') + ('L' if side>0 else 'R')
    hinge = empty(c,label+' · 翅基', mm(-1.53 if hind else .25,side*1.43,1.61),
                  size=.002,parent=body)
    hinge.rotation_euler.x = side*((.093 if hind else .137) + rng.uniform(-.03,.026))
    length = 30.85 if hind else 32.72
    if pose=='hover':
        hinge.rotation_euler.x += side*(.25 if hind else .38)
    hinge.rotation_euler.y = -.034 + rng.uniform(-.03,.03)
    hinge.rotation_euler.z = -side*(.018 if hind else .054)
    # u runs from the wing root to the apex, v from leading to trailing edge.
    def surface(u,v):
        base = (sin(pi*u))**.48
        tip = (1.-u)**.36
        if hind:
            front = -1.3*u-6.3*u**1.48
            width = .38+7.42*base+1.87*tip+2.39*exp(-((u-.16)/.163)**2)-1.23*u
            front += .73*sin(pi*u)
            width = max(.093, width*(.93-.092*u))
        else:
            front = .126+5.45*u-.62*u*u + 1.07*base
            width = .27+6.13*base+.45*tip
        span = length*u
        if hind:
            span -= v*(1-u)**2*1.8
        edge = front - width*v
        # Thin corrugations catch the narrow glints of the environment.
        z = .37*sin(4.2*u)*(.9-.21*v) - .24*v
        z += .084*base*(sin(6*pi*v+.2*u)+.32*sin(13*pi*v+1.7*u))
        z += .38*base*sin(v*pi)
        return mm(edge,side*span,z)
    def pigment(u,v):
        root = rgb('a34a10') if not cool else rgb('71613b')
        clear = rgb('c2d7d3')
        return root.lerp(clear,smooth((u-.035-.12*v)*5.5))*(.90+.14*sin(18*u+v))
    film,lines,cells,spots = Mesh(),Mesh(),Mesh(),Mesh()
    film.patch(50,18,lambda u,v:(surface(u,v),pigment(u,v)), flip=side>0)
    brown, amber, dark = rgb('64401b'),rgb('d0802e'),rgb('281a14')
    for v in (0.,.075,.169,.292,.47,.728,1.):
        def path(u):
            return v + (.093*sin(pi*u*1.5)*v*(1.-v) if v>.1 else 0)
        pts = [surface(i/39,path(i/39)) for i in range(40)]
        t = .062 if v==0 else (.036 if v==1 else .032)
        lines.tube(pts,[(t*(1.23-.51*i/39)+.026*(1.-i/39)**7)*MM for i in range(40)],
                   [dark.lerp(amber,.05+.94*(1-i/39)**5) for i in range(40)],5,False)
    for u in (.04,.21,.49,.735,.916):
        v0 = 0. if u==.49 else .075
        pts = [surface(min(.999,u+i*.0045),v0+(1.-v0)*i/20) for i in range(21)]
        lines.tube(pts,.027*MM,brown,4,False)
    # Nonuniform cross-veins. Shared junctions form a narrow lattice, not alpha cards.
    rows = [0.,.075,.169,.292,.405,.545,.694,.849,1.]
    net=[]
    for j,v in enumerate(rows):
        row=[]
        for i in range(34):
            u = (i+(.32*(j%2)+rng.uniform(-.18,.18) if 0<i<33 else 0))/33
            vv = v + (.025*rng.uniform(-1,1) if j>2 and j<8 else 0.)
            row.append(surface(u**.934,vv))
        net.append(row)
    for j in range(len(rows)-1):
        for i in range(1,33):
            if (i<5 and j<2) or (i>30 and j>4 and i%2):
                continue
            p, q = net[j][i],net[j+1][i]
            cells.tube([p,q],.0251*MM,dark,3,False)
            if j>2:
                cells.tube([p, net[j][i-1]],.0246*MM,dark,3,False)
    for u,hue in [(.48,amber),(.833,dark)]:
        span = .077 if u>.5 else .022
        spots.patch(9,3,lambda t,x:(surface(u+t*span,.004+.078*x)+Z*.000028,hue))
    # An amber basal patch crosses the first few cells at a shallow angle.
    spots.patch(9,6,lambda u,t:(surface(.002+u*(.048+.041*t),.21+t*.786)+Z*.000012,
                                  amber.lerp(dark,.63*u)))
    glass = S.layer('蜻翼 · 几丁薄膜',rough=.158,ior=1.39,metal=.16,coat=.31,veil=.918)
    film.finish(c,label+' · 膜',glass,hinge)
    lines.finish(c,label+' · 纵脉',S.porcelain(),hinge)
    cells.finish(c,label+' · 小室',S.layer('蜻翼 · 横脉',rough=.37, veil=.16),hinge)
    spots.finish(c,label+' · 翅痣',S.layer('蜻翼 · 翅痣',rough=.37,trans=.21),hinge)
    # Separated micro-adjustments at rest. No fake strobing at a cinema frame rate.
    if pose != 'hover':
        keys(hinge,'rotation_euler',0,[(0,0),(23,.014*side),(26,.094*side),(31,0),
              (72,0),(103,0),(106,.075*side),(110,.009*side),(143,0)])
    else:
        # The distant blue dragonfly hovers above the water. Sample the moving
        # hinges at subframes, so a short shutter can integrate the wing motion.
        lead = .52 if hind else 0.
        angles = [(i/6.,side*.571*sin(tau*31.*(i/6.-72)/24.+lead)) for i in range(859)]
        keys(hinge,'rotation_euler',0,angles)
    return hinge


def dragon(parent, name, *, cool=False, pose='bud', support=None):
    """Dragonfly facing local +X. Leg tips can be seated on a measured target."""
    c = collection(parent,name,5 if cool else 1)
    rng = Random(42 if cool else 44)
    orange = rgb('51858c' if cool else 'a82f14')
    ochre = rgb('a7c6b7' if cool else 'ca5622')
    wine = rgb('142c32' if cool else '5f2418')
    dark = rgb('281f1b')
    body = empty(c,'胸节 · 俯仰',mm(0,0,5.79 if pose!='hover' else 0.),size=.004)
    shell, stripe, fuzz = Mesh(),Mesh(),Mesh()
    def torso(x,y,z):
        k = .5+.5*z
        band = sin(x*9.7+z*2.6)
        color = wine.lerp(orange,k*.79).lerp(ochre,.35*(band*.5+.5))
        return color.lerp(dark,.64*smooth((band-.51)*2.)*y*y)
    shell.ellipsoid(mm(.16,0,0),(3.64*MM,2.28*MM,2.66*MM),torso,20,32)
    shell.ellipsoid(mm(-1.74,0,.05),(1.92*MM,2.02*MM,2.23*MM),torso,16,24)
    for s in (-1,1):
        for x0, pz in [(1.86,.1),(.33,.55),(-.84,.19)]:
            path=[mm(x0-.83*t, s*(2.05+.243*sin(pi*t)), 1.01-2.29*t+pz*.24)
                  for t in [i/9 for i in range(10)]]
            stripe.tube(path,.092*MM,ochre.lerp(dark,.53),6)
        for h in (1.12,-.62):
            shell.ellipsoid(mm(h,s*1.27,1.86),(.72*MM,.61*MM,.52*MM),ochre,7,10)
        for i in range(330):
            a,t=rng.uniform(.2,pi-.2),rng.uniform(.14,pi-.05)
            u = V((cos(a)*sin(t),s*sin(a)*sin(t),cos(t)))
            p = mm(.16+u.x*3.63,u.y*2.28,u.z*2.659)
            fuzz.tube([p,p+(u-.37*X)*rng.uniform(.068,.343)*MM],
                      [.016*MM,.001*MM],ochre,3,False)
    # Fine neck, paired eyes, frons, antennae and mouthparts.
    shell.tube([mm(2.28,0,.0),mm(3.32,0,.0),mm(4.16,0,.16)],[.001,.00147,.00116],dark,13)
    head = empty(c,'头部 · 复眼',mm(4.31,0,.16),size=.002,parent=body)
    face,eyes=Mesh(),Mesh()
    face.ellipsoid(mm(.23,0,-.33),(.00172,.00266,.00189),torso,17,26)
    face.ellipsoid(mm(1.56,0,-.57),(.00073,.00141,.00082),ochre,12,19)
    for s in (-1,1):
        def eye(x,y,z):
            bottom=rgb('8bafa0' if cool else 'aa6839')
            top=rgb('183031' if cool else '47201a')
            pigment=bottom.lerp(top,smooth((z+.255)*1.67))
            pigment*=.96+.094*cos(33*x+27*z)+.052*sin(81*y+27*x)
            # The dark pseudopupil is small and off axis.
            fade=exp(-((x-.68)**2+(abs(y)-.57)**2+(z-.45)**2)/.136)
            return pigment.lerp(rgb('130d11'),.94*fade)
        base=mm(-.12,s*1.69,.36)
        eyes.ellipsoid(base,(.00217,.00184,.00213),eye,54,85)
        # Shallow curved facets on the exposed half of the compound eye.
        facets=Random(785+s)
        for i in range(1370):
            z=2.*(i+.5)/1370.-1.
            u=az(i*GOLD)*sqrt(1.-z*z)+Z*z
            if u.y*s<-.29 or u.z<-.69:
                continue
            at=base+mm(2.17*u.x,1.84*u.y,2.13*u.z)
            eyes.ellipsoid(at,(.000072,.000067,.000018),eye(*u)*facets.uniform(.73,1.13),3,6,frame(u))
        face.ellipsoid(mm(1.68,s*.52,-1.17),(.00033,.00059,.00037),wine,9,12)
        face.tube([mm(1.58,s*.68,.38),mm(2.,s*.83,.9),mm(2.68,s*1.04,1.63)],
                  [.000088,.000059,.000012],dark,6)
        face.ellipsoid(mm(1.48,s*.49,.7),(.00021,.000215,.00023),dark,7,10)
    face.finish(c,'额唇与触角',S.porcelain(),head)
    eyes.finish(c,'左右复眼',S.layer('蜻蜓 · 复眼',rough=.299,coat=.263,noise=34400.,
                                    bump=.000009,strength=.27,variance=.57),head)
    keys(head,'rotation_euler',2,[(0,.095),(18,.117),(22,-.174),(29,-.136),
         (55,-.092),(61,0),(72,0),(93,.041),(101,.19),(118,.188),(143,.095)])
    tail = empty(c,'腹节 · 根',mm(-2.61,0,.06),size=.003,parent=body)
    tail.rotation_euler.y = .22 if pose!='hover' else -.078
    plates,bands = Mesh(),Mesh()
    lengths=[1.72,2.75,3.76,3.89,3.71,3.52,3.19,2.72,1.85,1.05]
    diam=[1.52,1.52,1.09,1.19,1.22,1.16,1.02,.93,.87,.67,.48]
    x=0.
    def center(x):
        return mm(-x,.14*sin(x*.153),-.0031*x*x)
    for i,l in enumerate(lengths):
        r1,r2=diam[i],diam[i+1]
        def section(t,u):
            ang = u*tau
            rad = ((r1*(1.-t)+r2*t)*(.969+.064*sin(t*pi)))*MM
            q = center(x+t*l) + Y*(sin(ang)*rad) + Z*(cos(ang)*rad*.906)
            shade = orange.lerp(ochre,.59*(.5+.5*cos(ang)))
            mask = smooth((t-.716)*4.)*(.66+.34*cos(ang*3.))
            shade = shade.lerp(wine,.33*abs(sin(2*ang)))
            # Segment spots flank a thin mid-dorsal keel.
            spot=exp(-((t-.654)/.202)**2-((abs(sin(ang))-.87)/.183)**2)
            keel=max(cos(ang),0.)**125
            pigment=.78*mask+.11*(1-cos(ang))*.5+.87*spot+.25*keel
            shade = shade.lerp(dark,clamp(pigment))
            shade*=.957+.096*sin(7.9*ang+12.6*t+i)+.065*sin(3.6*t+3.91*i)
            if i>7:
                shade = shade.lerp(dark,.42 if i==8 else .82)
            return q,shade
        plates.patch(17,42,section,flip=True,wrap=True)
        x+=l
        bands.tube([center(x-.082),center(x-.02),center(x+.046)],
                   [r2*.00098,r2*.001,r2*.000931],wine.lerp(dark,.59),17)
    for s in (-1,1):
        plates.tube([center(x-.37)+mm(0,s*.21,0),center(x+.28)+mm(0,s*.36,.085),
                     center(x+1.09)+mm(0,s*.19,.32)],[.0002,.000154,.000041],dark,7)
    plates.finish(c,'腹部 · 十节',S.porcelain(),tail)
    bands.finish(c,'节间膜',S.porcelain(),tail)
    keys(tail,'rotation_euler',1,[(0,-.03),(29,.011),(42,-.017),(72,0),(98,.037),(143,-.03)])
    shell.finish(c,'合胸与翅基',S.porcelain(),body)
    stripe.finish(c,'侧缝',S.porcelain(),body)
    fuzz.finish(c,'短毛',S.layer('浅色短毛',rough=.68,fibre=.1,trans=.14),body)
    feet=Mesh()
    for side in (-1,1):
        for i in range(3):
            a = mm(1.57-i*1.28,side*1.02,-1.37)
            b = mm(3.7-i*3.11,side*(2.64+i*.59),-2.37-i*.16)
            x0 = 1.76-i*1.88
            y0 = side*(1.21+i*.44)
            if pose=='hover':
                b = mm(2.7-i,side*(2.23+i*.38),-2.03)
                d = mm(3.15-i*.69,side*1.63,-3.13-i*.39)
            else:
                height = support(x0*MM,y0*MM) if support else 0.
                d = mm(x0,y0,0.)+Z*(height+.000048-body.location.z)
            k = d + (b-d)*.25 + mm(-.53,side*.57,-.03)
            e = d + mm(.33,-side*.24,.135)
            feet.tube([a,a.lerp(b,.91),b,b.lerp(k,.14),k,d,e],
                      [.00023,.000163,.000198,.000113,.000092,.000057,.000015],dark,7)
            for q in range(7):
                pt=b.lerp(k,(1+q)/9)
                feet.tube([pt,pt+mm(.09,-side*.23,-.17)],[.000029,.000003],dark,4,False)
            c[f'foot_{side}_{i}']=tuple(body.location+d)
        for hind in (False,True):
            membrane(c,body,side,hind,cool,12+side+9*hind,pose)
    feet.finish(c,'六足 · 胫节刺与跗爪',S.porcelain(),body)
    asset(c,'蜻蜓形态习作，原点为着足面中心。可分别转动翅基、复眼头部和腹节。',
          ['蜻蜓','昆虫',pose])
    return c


def perch(c, object_name, pos, rotation=0., scale=1., heading=0.):
    """Conform six individual tarsi to a mesh, using local coordinates before instancing."""
    from mathutils.bvhtree import BVHTree
    ob = next(o for o in c.all_objects if o.name.startswith(object_name))
    transform = Matrix.Translation(V(pos)) @ Matrix.Rotation(rotation,4,'Z') @ Matrix.Scale(scale,4)
    path = [ob]
    while path[-1].parent:
        path.append(path[-1].parent)
    for p in reversed(path):
        transform = transform @ p.matrix_basis
    verts = [transform @ v.co for v in ob.data.vertices]
    faces = [p.vertices[:] for p in ob.data.polygons]
    peak = max(verts,key=lambda v:v.z)
    bvh = BVHTree.FromPolygons(verts,faces)
    def seat(x,y):
        p = peak + Matrix.Rotation(heading,3,'Z') @ V((x,y,.023))
        contact,_,_,_ = bvh.ray_cast(p, -Z, .095)
        if contact is None:
            raise ValueError('The planned grip missed the surface')
        return contact.z-peak.z
    return peak,seat
