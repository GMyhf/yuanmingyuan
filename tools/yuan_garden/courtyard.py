"""Reversible additions for the west front of Haiyantang.
The planting and wildlife are visual studies, not survey observations.
"""
from math import cos, sin, pi, tau, sqrt
from random import Random
import bpy
from .mesh import (V, X, Y, Z, Mesh, az, rgb, clamp, asset, collection, instance)
from . import surface as S, studio as st


def library():
    root = bpy.data.collections.get('夏庭 · 模型原件')
    if not root:
        root = bpy.data.collections.new('夏庭 · 模型原件')
        root.use_fake_user = True
    return root


def group(s,label,shade):
    c = s.collection.children.get('10  夏庭 · 只用于本镜')
    if not c:
        c = collection(s,'10  夏庭 · 只用于本镜',4)
        c['性质'] = '夏日植栽与自然物候的美术推演，非测绘或史证。'
    if label in c.children:
        raise ValueError('项目已安装 '+label)
    return collection(c,label,shade)


def top(s,name,x,y,expect,tol=.025):
    """Intersect the untouched supporting mesh. Stop on version drift."""
    obj=s.objects[name]
    inv=obj.matrix_world.inverted()
    hit,p,n,_=obj.ray_cast(inv@V((x,y,expect+.92)),inv.to_3x3()@(-Z),distance=50.)
    z=(obj.matrix_world@p).z
    normal=(inv.to_3x3().transposed()@n).normalized()
    if not hit or abs(z-expect)>tol or normal.z < .99:
        raise ValueError(('请核对原台面',name,x,y,z,normal.z))
    return V((x,y,z))


def bed(lib):
    """A shallow planted insert on top of an existing 1.2 m square plinth."""
    c=collection(lib,'花台 · 栽植内胆',3)
    rim,earth=Mesh(),Mesh()
    tone=rgb('a0927b')
    def square(u):
        a=tau*u
        x,y=cos(a),sin(a)
        return V((x,y,0))/((abs(x)**18+abs(y)**18)**(1/18))
    profiles=[(.52,-.011),(.552,-.002),(.559,.013),(.554,.024),(.549,.027),(.549,.089),
              (.557,.092),(.563,.099),(.563,.111),(.556,.118),(.513,.118),(.501,.104),
              (.498,.082),(.498,-.003),(.52,-.011)]
    def sample(t,u):
        idx=round(t*(len(profiles)-1))
        r,z=profiles[idx]
        return square(u)*r+Z*z,tone*(.61 if idx in (4,5,11,12) else .86+.14*sin(u*37))
    rim.patch(len(profiles)-1,112,sample,wrap=True)
    rim.finish(c,'花台 · 薄石压边',S.layer('花台 · 石条',rough=.63,noise=38.,bump=.0029,variance=.72))
    def soil(t,u):
        p=square(u)*(.504*t)
        p.z=.091+.004*cos(t*24+u*tau*27)
        return p,rgb('3b2c21')*(.82+.27*cos(26*t+8*sin(17*u*tau)))
    earth.patch(16,84,soil,wrap=True,flip=True)
    earth.finish(c,'花土',S.layer('花土',rough=.93,noise=173.,bump=.0041,variance=1.))
    return c


def planting(s):
    from . import herbs
    root=library()
    c=group(s,'01 · 花台和草花',4)
    liner=bed(root)
    white=herbs.hosta(root,'庭 · 玉簪',white=True)
    lilac=herbs.hosta(root,'庭 · 淡紫玉簪',seed=67,white=False)
    grasses=[herbs.grass(root,'庭 · 麦冬状草丛',seed=221,mode='sward'),
             herbs.grass(root,'庭 · 细叶',seed=23,mode='sward')]
    daisies=herbs.daisy(root,'庭 · 白色小菊',seed=15,white=True)
    rng=Random(369)
    for j,(x,y) in enumerate([(33,13.2),(33,-13.2),(36,16.),(36,-16.)]):
        base=top(s,'Garden.050',x,y,-15.08)
        box=collection(c,'花台 '+str(j+1),4)
        instance(box,liner,'压边和种植床',base)
        for i,(dx,dy) in enumerate([(-1,-1),(-1,1),(1,1),(1,-1)]):
            pos=base+V((.411*dx,.398*dy,.09))
            size=rng.uniform(.54,.89)
            inst=white if (j+i)%3!=2 else lilac
            rot=rng.uniform(0,tau)
            if i==0 and j==0:
                size,rot=.86,3.51
            if i==2 and j%2:
                inst=daisies
            instance(box,inst,inst.name,pos,size,rot)
            for k in range(4):
                p=base+V((.461*dx,dy*k*.109,.081))
                instance(box,rng.choice(grasses),'外沿 · 绿叶',p,rng.uniform(.47,.99),rng.random()*tau)
                p=base+V((k*.109*dx,dy*.467,.081))
                instance(box,rng.choice(grasses),'外沿 · 沿阶草',p,rng.uniform(.51,1.06),rng.random()*tau)
            pos=base+V((.286*dx,.46*dy,.085))
            instance(box,daisies,'小菊',pos,rng.uniform(.52,.86),rng.random()*tau)
    p=V((32.438,12.742,-14.519))
    st.camera(c,'07 · 花台玉簪',p+V((-.875,-.64,.163)),p,43,7.1,p+V((.026,.017,.009)))
    print('COURT 4 × measured planters',flush=True)


def bird(s):
    from .birds import sparrow
    c=group(s,'02 · 池边栖雀',2)
    p=top(s,'Garden.050',42.137,12.938,-14.33)
    angle=-2.593
    bird=sparrow(library(),'庭 · 麻雀',seed=13,turn=-.187)
    # Check contact under the actual eight toe tips, allowing for the keratin radius.
    for k in bird.keys():
        if not k.startswith('claw_'):
            continue
        x,y,z=bird[k]
        test=top(s,'Garden.050',p.x+x*cos(angle)-y*sin(angle),p.y+x*sin(angle)+y*cos(angle),p.z)
        if abs(test.z-p.z)>.0005:
            raise ValueError(('趾下石面不平',k,test.z-p.z))
    ob=instance(c,bird,'树麻雀 · 池沿',p,1.,angle)
    ob['接触面'] = 'Garden.050 · 池沿'
    st.camera(c,'06 · 石沿栖雀',p+V((-.423,.469,.184)),p+V((-.002,-.004,.045)),83,12,
              p+V((-.034,-.001,.073)))
    print('COURT bird support',tuple(p),flush=True)


def damselfly(s):
    from .insects import dragon
    c=group(s,'03 · 青蜓',5)
    p=top(s,'Garden.050',41.385,-12.162,-15.13)
    blue=dragon(library(),'庭 · 青蜓',cool=True,pose='stone')
    angle=1.244
    for k in blue.keys():
        if not k.startswith('foot_'):
            continue
        x,y,z=blue[k]
        foot=top(s,'Garden.050',p.x+x*cos(angle)-y*sin(angle),p.y+x*sin(angle)+y*cos(angle),p.z)
        if abs(foot.z-p.z)>.0001:
            raise ValueError(('蜓足不平',k))
    instance(c,blue,'青蜓 · 近水',p,1.,angle)
    st.camera(c,'08 · 翅影',p+V((-.217,-.101,.117)),p+V((-.004,-.013,.007)),92,21,
              p+V((.001,.002,.007)))
    print('COURT dragonfly support',tuple(p),flush=True)


def wet_grain(s):
    """Sparse three-dimensional droplets, grains and local inclusions on the coping."""
    c=group(s,'04 · 池缘细节',6)
    rng=Random(1928)
    droplets, grit=Mesh(),Mesh()
    for x,y,z,reach,guard in [(42.137,12.938,-14.33,.17,.041),
                                (41.385,-12.162,-15.13,.084,.009)]:
        n=0
        for j in range(278):
            p=az(rng.uniform(0,tau))*rng.uniform(guard,reach)
            sx,sy=x+p.x,y+p.y
            if j%4!=0 and y>0 and -.018<p.y<.037:
                continue
            try:
                pt=top(s,'Garden.050',sx,sy,z,.001)
            except ValueError:
                continue
            if j%7==0:
                r=rng.uniform(.00025,.00137)
                droplets.ellipsoid(pt+Z*r*.074,(r,r*.98,r*.86),rgb('ecf8ff'),7,13)
            else:
                r=.000073+.00066*rng.random()**3.34
                hue=rgb('706051').lerp(rgb('c4b498'),rng.random())*rng.uniform(.39,1.07)
                grit.ellipsoid(pt,(r,r*rng.uniform(.52,1.),r*rng.uniform(.21,.82)),hue,4,6)
            n+=1
        print('COURT fine deposits',round(x,3),n,flush=True)
    droplets.finish(c,'水花停留 · 细珠',S.dew())
    grit.finish(c,'细砂与石屑',S.layer('石屑',rough=.83,noise=643.,bump=.00018))
