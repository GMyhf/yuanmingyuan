"""Low waterline, shelves of garden stone, organic margin and distant banks."""
from math import sin, cos, tau, pi, sqrt, exp, atan2, hypot
from random import Random
from mathutils import noise
from .mesh import V, Z, Mesh, rgb, az, clamp, smooth, collection, instance
from . import surface as S


def waterline(a):
    return 5.92 + .38*cos(a*3.+.35)+.47*sin(a*6.-.97)+.19*sin(a*13.+.49)+.08*sin(27*a)


def coast(a, offset):
    r = waterline(a) + offset
    return V((-3.6+cos(a)*r,sin(a)*r*1.19,0.))


def measure(x,y):
    x += 3.6
    y = y/1.19
    return hypot(x,y) - waterline(atan2(y,x))


def height(x,y):
    d = measure(x,y)
    rough = .019*sin(11*x+3*y)+.015*cos(9*y)+.007*sin(24*y-14*x)
    mound = .14*sin(1.57*x+.87*y)+.09*cos(1.9*y-.37*x)
    z = .17*smooth(d*2.8)+.22*smooth(.41*d) + rough + mound*smooth(d*.56)
    z -= .26*smooth(-d*2.4)
    z += smooth((d-1.7)*.12)*(2.2+1.52*sin(x*.3+y*.087)+.72*sin(y*.52))
    return z


def soil(c):
    mesh=Mesh()
    moss,earth,bare = rgb('617136'),rgb('584735'),rgb('28241c')
    def ground(t,s):
        offset = -.66+3.2*t+19.5*t**5
        p=coast(s*tau,offset)
        p.z = height(p.x,p.y)
        tint = bare.lerp(earth,smooth(p.z*6.)).lerp(moss,clamp(.26+1.54*p.z+sin(4*p.x+6*p.y)*.13))
        return p,tint
    mesh.patch(104,590,ground,wrap=True,flip=True)
    mesh.finish(c,'坡岸 · 起伏',S.layer('湿土和苔地',rough=.84,noise=19.,detail=6.,
                     variance=1.,bump=.031, strength=.53,stretch=(1.,1.,2.)))


def stone(mesh, foot, radii, turn, rng, detail=18, tinge=.5, wetline=True):
    """Uneven weathered stone. Each clip plane leaves a broken convex edge."""
    u=az(turn)
    v=Z.cross(u)
    rx,ry,rz=radii
    base = foot + Z*.056*rz
    grain = V((rng.random()*14,rng.random()*14,rng.random()*14))
    layers = rng.uniform(.056,.154)
    band = rng.uniform(-.2,.22)
    tone=rgb('69675c').lerp(rgb('939082'),tinge)*rng.uniform(.65,1.21)
    tint=rgb('695140')
    cap=rng.uniform(.56,.88)
    planes=[(az(tau*(j+rng.uniform(-.21,.21))/6)+Z*rng.uniform(-.49,.72),rng.uniform(.64,.97))
            for j in range(6)]
    def form(x,y,z):
        q=V((x,y,z))
        for n,t in planes:
            d=q.dot(n)
            if d>t:
                q -= n*((d-t)/n.length_squared)
        q.z=min(q.z,cap+band*q.x)
        return q
    def point(x,y,z):
        q=form(x,y,z)
        wob = 1.+layers*noise.fractal(q*2.3+grain,.85,2.11,3)
        h = q.z+q.y*.18+q.x*band
        wob += .019*sin(26*h+2.5*sin(q.y*5+q.x))
        return base + u*(q.x*rx*wob)+v*(q.y*ry*wob)+Z*(q.z*rz*wob)
    def color(x,y,z):
        q=form(x,y,z)
        f=noise.noise(q*2.7+grain)
        h=q.z+.18*q.y+q.x*band
        color=tone.lerp(tint,smooth(.23-f*.75))
        lich=smooth((noise.noise(q*5.6-grain)-.17)*4.6)*max(0.,z)
        color=color.lerp(rgb('839155'),.58*lich)
        if wetline:
            factor=smooth((base.z+rz*q.z-.007)*14.)
            color *= .36+.64*factor
        return color*(.95+.12*sin(h*27+2.5*sin(q.y*5+q.x))+.31*f)
    mesh.ellipsoid(base,radii,color,detail,detail*2,point=point)


def rocks(c):
    rng=Random(4524)
    mesh=Mesh()
    for i in range(149):
        a=i*tau/149+rng.uniform(-.016,.016)
        if .54*sin(a*8)+.47*sin(3*a+.54)+rng.uniform(-.44,.44)<.02 and abs(a)>.41:
            continue
        r=rng.uniform(.15,.63)
        p=coast(a,rng.uniform(-.07,.26))
        p.z=height(p.x,p.y)-r*.23
        stone(mesh,p,(r*rng.uniform(.89,1.69),r*.81,r*rng.uniform(.49,1.46)),a+pi/2,rng,
              detail=17 if a<.6 or a>5.72 else 11)
        for j in range(rng.randint(3,8)):
            q=coast(a+rng.uniform(-.18,.16),rng.uniform(-.19,.32))
            q.z=height(q.x,q.y)+rng.uniform(-.023,.006)
            rad=rng.uniform(.026,.205)
            stone(mesh,q,(rad*1.42,rad*.77,rad*.94),rng.uniform(0,pi),rng,detail=6)
    mesh.finish(c,'湖石 · 错落与水线',S.layer('湖石 · 夹层',rough=.626,noise=33,detail=6.,
                variance=.782,bump=.012,strength=.48,stretch=(1.,1.,2.41)))


def plant_tree(c, tree, x, y, scale, turn):
    return instance(c,tree,tree.name,(x,y,height(x,y)-.046),scale,turn)


def grove(lib,c):
    from .willow import shade_tree
    rng=Random(5273)
    trees=[shade_tree(lib,'乔木 · 高枝',seed=615,high=True),shade_tree(lib,'乔木 · 横枝',seed=61)]
    for i in range(68):
        a=i*2.39996323
        dist=rng.uniform(3.,10.3) if i<43 else rng.uniform(10.3,15.4)
        p=coast(a,dist)
        if (p.y< -5.7 and abs(p.x+5)<7.6 and dist<7.5) or (p.x<3.2 and p.y<-6.1):
            continue
        plant_tree(c, rng.choice(trees), p.x,p.y,rng.uniform(.62,1.63),rng.uniform(0.,tau))
    for i in range(24):
        p=coast(rng.uniform(-1.36,3.46),rng.uniform(2.97,6.54))
        plant_tree(c,rng.choice(trees),p.x,p.y,rng.uniform(.17,.39),rng.uniform(0.,tau))
    for x,y,r,a in [(5.91,6.8,.53,.33),(6.82,3.89,.52,1.74),(-2.26,9.7,.49,2.03)]:
        plant_tree(c,trees[1],x,y,r,a)


def greens(lib,c):
    from .herbs import grass
    rng=Random(74)
    grasses=[grass(lib,'茵草 · 石缝',seed=11,fine=False),
             grass(lib,'茵草 · 绿',seed=612,fine=False),
             grass(lib,'茵草 · 伏地',seed=1121,fine=False)]
    sedge=grass(lib,'莎草 · 涧边',seed=44,mode='sedge')
    flag=grass(lib,'菖蒲状叶丛',seed=315,mode='iris')
    reed=grass(lib,'芦苇 · 褐穗',seed=59,mode='reed')
    millet=grass(lib,'狗尾草 · 夏穗',seed=10,mode='foxtail')
    stems=grass(lib,'细穗 · 斜生',seed=5,mode='fine')
    def scatter(src,a,d,scale):
        p=coast(a,d)
        if p.y< -5.8 and d>1.74:
            return
        p.z=height(p.x,p.y)-.008
        turn = rng.random()*tau
        if 1.1<p.x<3.47 and -3.56<p.y<-.38:
            # Lower growth around the flat basking ledge and between the two clumps.
            if p.x<2.36 and -.76>p.y>-2.04:
                return
            if src in (reed,sedge,flag):
                scale *= .26
            elif src in (millet,stems):
                scale *= .54
        instance(c,src,src.name,p,scale,turn)
    for i in range(859):
        a=rng.uniform(-pi,pi)
        d=rng.uniform(.16,2.69)
        typ=rng.choice(grasses+[stems,millet] if i%4==0 else grasses)
        scatter(typ,a,d,rng.uniform(.66,1.99))
    for j in range(53):
        a=rng.uniform(-pi,pi)
        d=rng.uniform(.13,.88)
        typ=rng.choice([sedge,flag,flag,millet])
        for i in range(rng.randrange(3,14)):
            scatter(typ,a+rng.gauss(0,.043),d+rng.uniform(-.19,.39),rng.uniform(.48,1.28))
    for j in range(46):
        a=rng.uniform(-1.12,3.36)
        d=rng.uniform(-.29,.29)
        typ=rng.choice([sedge,flag,reed,reed])
        if abs(a)<.28:
            typ=flag
        for i in range(rng.randrange(4,13)):
            scatter(typ,a+rng.gauss(0,.066),d+rng.uniform(-.09,.13),rng.uniform(.57,1.23))
    return [grasses[0],millet,stems,sedge,flag]
