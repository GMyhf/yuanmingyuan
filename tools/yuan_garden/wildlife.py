"""Assemble natural-scale wildlife and contextual camera positions on the bank."""
from math import sin, cos, pi, tau, sqrt
from random import Random
from mathutils import Matrix
from .mesh import (V, X, Y, Z, Mesh, rgb, az, frame, clamp, smooth, collection, instance)
from . import ripples, birds, butterfly, fish, herbs, shore, surface as S, studio as st


def basking_stone(c):
    """A sedimentary slab. The exposed top has a level shelf below the bird's toes."""
    mesh=Mesh()
    center=V((1.814,-1.334,.128))
    def point(x,y,z):
        u=1.+.084*sin(6.*x+5*y)+.043*cos(16.*y+4*x)+.033*sin(18*z-3*x)
        r=x*x+y*y
        h=min(.735,z)
        h+=smooth((r-.042)*6.)*(.061*cos(10*x+1.34*y)+.034*cos(y*9)+.017*sin(y*44+x*7))
        return center+V((x*.431*u,y*.37*u,.381*h))
    def tint(x,y,z):
        f=.5+.31*sin(x*28.+sin(y*9.1))+.15*cos(33*y+x*4.)
        col=rgb('676151').lerp(rgb('94846e'),f)
        moss=smooth((cos(6.*x+3*y+cos(31*y))+.45*cos(12*y)-.54)*2.4)
        return col.lerp(rgb('5c7031'),.68*moss)*(.8+.18*z)
    mesh.ellipsoid(center,(1.,1.,1.),tint,58,148,point=point)
    mesh.finish(c,'片石 · 小憩',S.layer('岸石 · 斑驳',rough=.71,noise=39.,
                variance=.92,bump=.0079,strength=.64,detail=6.8,stretch=(1.,1.,2.7)))
    return center+Z*(.381*.735)


def bank(s,cameras,lib):
    c=collection(s,'09  岸花与生灵',2)
    bird=birds.sparrow(lib,'树麻雀 · 回首',seed=8443,turn=-.21)
    pt=basking_stone(c)
    instance(c,bird,'树麻雀 · 栖石',pt,1.,.29)
    st.camera(cameras,'05 · 栖石',pt+V((.421,-.538,.146)),pt+V((-.001,.001,.044)),106,11.,
              pt+V((.032,-.004,.071)))
    st.bounce(c,'池面返光 · 石上',pt+V((.35,-.36,.267)),pt+Z*.062,.282,.83)
    daisy=herbs.daisy(lib,'金菊 · 夏',seed=789)
    tiny=herbs.daisy(lib,'小白菊 · 野径',seed=407,white=True)
    hosta=herbs.hosta(lib,'玉簪 · 白',seed=643)
    lilac=herbs.hosta(lib,'玉簪 · 浅紫',seed=623,white=False)
    base=V((2.638,-2.575,shore.height(2.638,-2.575)))
    instance(c,daisy,'迎蝶 · 金菊',base)
    focus=max(range(6),key=lambda i:daisy['cap_'+str(i)][2])
    where=base+V(daisy['cap_'+str(focus)])
    normal=V(daisy['normal_'+str(focus)])
    papilio=butterfly.butterfly(lib,'凤蝶 · 采蜜')
    obj=instance(c,papilio,'蝶 · 停花',where)
    rot=normal.to_track_quat('Z','Y').to_matrix() @ Matrix.Rotation(1.22,3,'Z')
    obj.rotation_euler=rot.to_euler()
    st.camera(cameras,'06 · 访花',where+rot @ V((.201,-.035,.27)),where+rot@V((-.006,0,.008)),
              70,16,where+rot@V((.004,0,.011)))
    rng=Random(440)
    for j in range(21):
        a=rng.uniform(-.33,.39)
        elev=rng.uniform(.1,.98)
        for k in range(3):
            p=shore.coast(a+.04*k,elev)
            p.z=shore.height(p.x,p.y)-.006
            if (p-base).length>.23 and (p.x-pt.x)**2+(p.y-pt.y)**2>.265:
                instance(c,daisy if j%4 else tiny,'野菊',p,rng.uniform(.49,.86),tau*rng.random())
    for j in range(16):
        p=shore.coast(rng.uniform(.18,1.01),rng.uniform(.54,1.41))
        p.z=shore.height(p.x,p.y)-.004
        instance(c,hosta if j%3 else lilac,'林下玉簪',p,rng.uniform(.65,1.28),tau*rng.random())
    p=V((2.693,-1.801,shore.height(2.693,-1.801)))
    instance(c,hosta,'玉簪 · 岸边',p)
    st.camera(cameras,'07 · 玉簪',p+V((.459,-1.619,.981)),p+V((.05,0,.433)),51,5.6,p+V((.11,0,.568)))


def school(s,cameras,lib):
    pool=collection(s,'11  游鱼',5)
    red=fish.carp(lib,'鲤 · 丹白',gold=False,seed=53)
    gold=fish.carp(lib,'鲤 · 朱金',gold=True,seed=12)
    center=V((-2.62,-2.594,0.))
    rows=[(red,'白底',.082,.128,-.129,.12,1.06,.94),
          (gold,'朱金',-.18,-.052,-.153,.265,.81,.86),
          (red,'小鲤',.148,-.201,-.182,3.266,.64,.67)]
    for item,label,x,y,z,ang,scale,travel in rows:
        start=center+V((x,y,z))
        ob=instance(pool,item,'水下 · '+label,start,scale,ang)
        for f in [0,24,48,72,96,120,143]:
            t=(f-72)/144.
            side=az(ang+pi/2)
            ob.location=start+az(ang)*(t*travel)+side*(t*t*.104+.012*sin(t*tau))+Z*(.018*sin(5*t))
            ob.rotation_euler.z=ang+.21*t+.061*cos(t*tau)
            ob.keyframe_insert(data_path='location',frame=f,group='逐波')
            ob.keyframe_insert(data_path='rotation_euler',index=2,frame=f,group='逐波')
    st.camera(cameras,'08 · 水下游鱼',center+V((.343,-.707,1.194)),center+V((-.007,-.023,-.105)),
              46,11.,center+V((.036,0.,-.113)))
    st.camera(cameras,'11 · 逐波',center+V((.523,.551,1.32)),center+V((-.015,-.024,-.091)),
              45.5,11,center+V((.066,.028,-.115)))
    shallows(pool,center)
    low=lib.children['浮叶 · 初生']
    for x,y,r in [(-.469,.236,1.05),(-.33,.336,.92),(.428,-.297,.86),(.509,-.124,.64)]:
        instance(pool,low,'浮叶 · 鱼塘',center+V((x,y,.0)),r,x*22.)


def shallows(c,center):
    """A shallow patch with silt, stones and submerged grass below the fish."""
    rng=Random(726)
    sand,pebbles,eelgrass,duck=Mesh(),Mesh(),Mesh(),Mesh()
    stone_tones=[rgb(k) for k in ('676455','797153','473e2f','554934','595136','544737','6c6253')]
    def ground(x,y):
        z=-.333+.013*cos(x*11+y*7.1)+.014*sin(y*17.4+x*6.8)
        z-=.178*smooth((abs(x)-.79)*2.)+.169*smooth((abs(y)-.72)*2.)
        z+=.008*sin(x*77+y*17)*sin(y*41-x*51)
        return center+V((x,y,z))
    def point(t,u):
        x,y=(t-.5)*2.57,(u-.5)*2.54
        p=ground(x,y)
        tint=rgb('5e5542').lerp(rgb('3a412f'),.47+.43*cos(11*x+3.*sin(4.31*y)))
        return p,tint
    sand.patch(98,99,point,flip=True)
    sand.finish(c,'鱼塘 · 浅滩',S.layer('潮湿浅砂',rough=.81,noise=83.,bump=.0023,variance=.76))
    for i in range(835):
        x,y=rng.uniform(-.85,.85),rng.uniform(-.73,.73)
        p=ground(x,y)
        width=.0031+rng.random()**2.61*.021
        pebbles.ellipsoid(p,(width,rng.uniform(.41,.93)*width,width*.54),
                          rng.choice(stone_tones)*rng.uniform(.49,1.4),5,8)
    pebbles.finish(c,'水底 · 卵石',S.layer('水中砂砾',rough=.55,noise=95.,bump=.0025,variance=.91))
    for i in range(19):
        x,y=rng.choice([(-.361,-.195),(.47,.298),(-.514,-.019),(.632,-.351),(-.27,.39)])
        p=ground(x+rng.uniform(-.089,.079),y+rng.uniform(-.11,.088))
        for j in range(13):
            direction=az(j*2.39996+rng.uniform(-.38,.24))
            herbs.blade(eelgrass,p,direction,rng.uniform(.063,.179),rng.uniform(.048,.145),
                       rng.uniform(.002,.0048),rng.uniform(.032,.11),rgb('5c6729')*rng.uniform(.51,1.37),rng)
    eelgrass.finish(c,'水下 · 茨藻状叶',S.leaf())
    for x,y in [(-.38,.129),(-.286,.301),(.342,-.285),(.49,-.163)]:
        for i in range(34):
            at=center+V((x+rng.gauss(0,.038),y+rng.gauss(0,.022),.0035))
            at.z=ripples.level(at.x,at.y)+.00045
            w=rng.uniform(.0025,.006)
            u=az(i*2.4)
            duck.ellipsoid(at,(w,.69*w,.00051),rgb('889b47')*rng.uniform(.55,1.09),4,8,(u,Z.cross(u),Z))
    ripples.animate(duck.finish(c,'水面 · 零星浮萍',S.leaf()))
