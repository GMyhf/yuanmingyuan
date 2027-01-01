"""A foraging worker and a white composite inflorescence, built in metres."""
from math import sin, cos, exp, sqrt, tau, pi
from random import Random
from mathutils.bvhtree import BVHTree
from .mesh import (V, X, Y, Z, Matrix, Mesh, ORIGIN, GOLD, az, frame, rgb,
                   catmull, clamp, smooth, empty, bez, collection, instance, asset)
from .insects import mm, keys, MM
from . import surface as S, studio as st


GOLDEN=rgb('de9a22')
OCHRE=rgb('a26621')
IVORY=rgb('ecd290')
DARK=rgb('2e1c0e')
COAL=rgb('19120d')
CUTICLE=rgb('432e1b')
YELLOW=rgb('ffb41e')


def wildflower(lib):
    from .herbs import blade
    rng=Random(617)
    c=collection(lib,'野菊 · 白英',3)
    stem,pets,heart,stamens,dew=Mesh(),Mesh(),Mesh(),Mesh(),Mesh()
    tip=V((-.022,-.015,.431))
    axis=V((-.306,-.256,1.)).normalized()
    rot=axis.to_track_quat('Z','Y').to_matrix()
    c['origin']=tuple(tip)
    c['axis']=tuple(axis)
    leaf=rgb('465b1f')
    spine=[bez(mm(0,0,-34),mm(42,9,238),tip-rot@mm(0,0,5),i/31) for i in range(32)]
    stem.tube(spine,[.0017-.0005*i/31 for i in range(32)],leaf,10)
    for i in range(4,27,2):
        blade(stem,spine[i],az(GOLD*i),.03,.079-.0011*i,.0079,.011,leaf*rng.uniform(.85,1.35),rng,10)
    core=empty(c,'花盘 · 仰角',tip,size=.012)
    core.rotation_euler=rot.to_euler()
    stalk=Mesh()
    stalk.ellipsoid(mm(0,0,-4.7),(.00683,.00687,.0039),rgb('71822b'),13,36)
    for j in range(28):
        u=az(GOLD*j)
        v=Z.cross(u)
        def bract(t,x):
            p=mm(0,0,-7.49)+u*((2.+t*6.37)*MM)+Z*((t*5.79-1.4*sin(t*pi))*MM)
            return p+v*((x-.5)*(.00015+.0028*sin(t*pi))),leaf*(.67+.66*t)
        stalk.patch(9,5,bract)
    for i in range(26):
        u=az(tau*(i+rng.uniform(-.135,.166))/26.)
        v=Z.cross(u)
        reach=rng.uniform(.01421,.02167)
        lean=rng.uniform(-.0061,.0031)
        roll=rng.uniform(-.0013,.00128)
        width=rng.uniform(.00176,.0031)
        color=rgb('faf4e9')*rng.uniform(.82,1.07)
        def spatula(t,q):
            cross=q*2.-1.
            a=.0053+(reach-.00037*cos(5*pi*q)*t**16)*t
            w=(.00021+width*max(0.,sin(pi*t**1.39))**.45)
            z=-.00417+.00341*sin(t*2.43)+lean*t**1.62+roll*cross*t
            z+=(.00041*cross*cross+.000053*cos(27.4*q+sin(7*t)))*sin(t*pi)
            vtx=u*a+v*(w*cross+.00081*sin(i+4*t)*t)+Z*z
            tint=rgb('cb9a31').lerp(color,smooth(t*3.48))
            return vtx,tint*(.96+.038*sin(24*q)+.042*t)
        pets.patch(25,17,spatula,flip=True)
        if i in (3,8,13,16,22):
            for k in range(4):
                r=rng.uniform(.000083,.00039)
                a=spatula(rng.uniform(.42,.78),rng.uniform(.27,.72))[0]
                dew.ellipsoid(a+Z*r*.59,(r,r,r*.92),rgb('f2f8fe'),7,12)
    heart.ellipsoid(mm(0,0,-3.49),(.00829,.00829,.00296),rgb('975613'),18,68)
    for i in range(336):
        u=az(GOLD*i)
        r=sqrt((i+.08)/336)
        dr=mm(0,0,-.276-2.196*r*r)+u*(.00818*r)
        n=(Z+u*(r*.519)).normalized()
        w=Z.cross(u)
        f=w.cross(n)
        tone=rgb('a45d0d').lerp(YELLOW,.12+.84*smooth((r-.17)*2.3))*rng.uniform(.57,1.08)
        def tube(t,q):
            a=q*tau
            width=.000251+.000042*t+.000142*t**4
            h=.00163*(t-1.)+.000093*cos(5*a)*t**9
            return dr+n*h+(w*sin(a)+f*cos(a))*width,tone*(.49+.72*t)
        heart.patch(5,15,tube,wrap=True)
        if i<35:
            stamens.ellipsoid(dr,(.000195,.000188,.000139),OCHRE,5,8)
        else:
            tip0=dr+n*rng.uniform(.00015,.00033)
            stamens.tube([dr-n*.00024,tip0],[.000092,.000049],YELLOW,5)
            for sign in (-1.,1.):
                q=tip0+w*.000125*sign+n*.000075
                stamens.tube([tip0,q],[.000041,.000057],IVORY,5)
                stamens.ellipsoid(q,(.000088,.000081,.000108),YELLOW*rng.uniform(.82,1.18),4,7)
    # Solve tarsal contact against the actual floret mesh in the flower's local frame.
    surface=BVHTree.FromPolygons(heart.v,heart.faces)
    def height(x,y):
        p,_,_,_=surface.ray_cast(V((x,y,.013)),-Z,.03)
        if p is None:
            raise ValueError('采粉足缺少支承')
        return p.z
    stem.finish(c,'菊 · 叶与花梗',S.leaf())
    stalk.finish(c,'总苞和萼片',S.stem(),core)
    pets.finish(c,'菊 · 舌状花',S.petal(),core)
    heart.finish(c,'菊 · 管状花',S.layer('菊 · 花托',trans=.17,rough=.61,noise=7200.,bump=.00003),core)
    stamens.finish(c,'二裂柱头与花粉',S.pollen(),core)
    dew.finish(c,'菊 · 凝露',S.dew(),core)
    return asset(c,'白菊近景，舌状花、管状小花、二裂柱头与不等宽花瓣。',['草花','花卉']),height


def wing_pair_part(c,side,small):
    """Fore and hind wings, partially folded and independently hinged."""
    name=('后翅' if small else '前翅')+('左' if side>0 else '右')+' · 蜂'
    pivot=empty(c,name+'翅根',mm(-.69 if small else .19,1.44*side,4.98),size=.0015)
    pivot.rotation_euler.y=.18 if small else .244
    pivot.rotation_euler.z=(-.25 if small else -.594)*side
    length=.00651 if small else .00984
    def pt(t,q):
        width=(.00232 if small else .00342)*(.066+sin(pi*t**1.63)**.456)
        return V((-length*t,side*(width*(.61-q)+.000362*sin(t*pi)),
                  width*(.049*sin(q*8.2)+.11*q-.135*q*q)+.000223*cos(5.3*t)))
    sheet,lines=Mesh(),Mesh()
    sheet.patch(39,20,lambda t,q:(pt(t,q),rgb('dfd6b7').lerp(rgb('887755'),.39*t)),flip=side<0)
    ribs=[[(0,.01),(.37,.026),(.66,.026),(.95,.05),(1,.22)],
          [(.02,.19),(.41,.27),(.63,.215),(.84,.189),(.94,.058)],
          [(.02,.44),(.34,.479),(.52,.424),(.61,.511),(.743,.417),(.83,.494),(.959,.35)],
          [(.21,.986),(.41,.672),(.59,.72),(.694,.621),(.831,.719),(.967,.87)],
          [(0,.98),(.39,.985),(.72,.983),(.97,.956)],
          [(.29,.471),(.337,.274),(.294,.024)],[(.41,.667),(.52,.421),(.51,.253)],
          [(.595,.72),(.609,.507),(.633,.22)],[(.743,.417),(.767,.197)],
          [(.694,.621),(.743,.417)],[(.83,.494),(.853,.189)],[(.831,.719),(.831,.493)],
          [(.356,.981),(.528,.697)],[(.663,.978),(.694,.621)],[(.821,.985),(.83,.719)]]
    for j,row in enumerate(ribs):
        pts=[]
        for (x,y),(a,b) in zip(row,row[1:]):
            for k in range(5):
                w=k/5
                pts.append(pt(x*(1-w)+a*w,y*(1-w)+b*w+.009*sin(pi*w)))
        pts.append(pt(*row[-1]))
        lines.tube(pts,(.000039 if j==0 else .000015 if j==4 else .000021),CUTICLE,5,False)
    sheet.finish(c,name+' · 透光膜',S.layer('蜂 · 翅膜',veil=.836,rough=.226,metal=.21,coat=.22),pivot)
    lines.finish(c,name+' · 翅脉',S.layer('蜂 · 翅脉',rough=.39,veil=.09),pivot)
    keys(pivot,'rotation_euler',1,[(0,0.),(28,-.033),(30,.077),(34,.018),(52,0.),
         (69,-.018),(72,0.),(88,.02),(91,.124),(94,-.017),(99,.044),(112,.0),(143,0.)])


def honeybee(lib,height):
    rng=Random(149)
    c=collection(lib,'蜜蜂 · 采粉',2)
    thorax,abdomen,legs,hairs,pellets,eyes=Mesh(),Mesh(),Mesh(),Mesh(),Mesh(),Mesh()
    coat=S.layer('蜂 · 刚毛',rough=.71,trans=.16,fibre=.059,noise=8500.,bump=.000034)
    shell=S.layer('蜂 · 几丁质',rough=.332,coat=.21,noise=9200.,bump=.000013,variance=.55)
    def fur(p,radii,count,shade,length):
        for j in range(count):
            z=2*(j+rng.random())/count-1
            v=az(j*GOLD+rng.uniform(-.062,.062))*sqrt(1.-z*z)+Z*z
            normal=V([v[i]/radii[i] for i in range(3)]).normalized()
            start=p+V([v[i]*radii[i] for i in range(3)])-normal*.000038
            h=length*rng.uniform(.34,1.27)
            rear=X*rng.uniform(.31,.82)
            q=start+(normal-rear*.57)*h*.59
            end=start+(normal*.84-rear+az(j)*.16)*h
            hue=shade.lerp(IVORY,rng.uniform(.016,.41))*(rng.uniform(.55,1.33)*(.36+.71*smooth(v.z+.61)))
            hairs.tube([start,q,end],[.000019,.000011,.000002],hue,3,False)
    thorax.ellipsoid(mm(0,0,3.68),(.00231,.001935,.00204),CUTICLE,22,42)
    thorax.ellipsoid(mm(-1.63,0,4.24),(.00103,.00154,.00118),DARK,14,29)
    fur(mm(0,0,3.68),(.00231,.001935,.00204),3500,rgb('ab6d25'),.000589)
    fur(mm(-1.63,0,4.24),(.00103,.00154,.00118),818,rgb('ab6d25'),.00053)
    def back(t,a):
        taper=sin(pi*t**.89)**.592
        r=.00012+.002061*taper
        center=mm(-1.298-7.97*t,0.,3.24+2.43*t-.18*sin(3*pi*t))
        radial=Y*cos(a)+Z*sin(a)
        return center+radial*r,radial
    limits=[.0,.189,.353,.521,.689,.831,.947,1.]
    for j,(lo,hi) in enumerate(zip(limits,limits[1:])):
        color=rgb(['794421','905722','693819','573c20','4c331a','382b1f','251f1c'][j])
        def scale(t,q):
            p,radial=back(min(.99999,lo+(hi-lo)*t),q*tau)
            p+=radial*(.00008*sin(t*pi)**.398)
            shade=color.lerp(COAL,smooth((t-.312-.051*sin(q*tau*4))/.388))
            shade=shade.lerp(IVORY,smooth((t-.934)/.061)*.32)
            return p,shade*(.88+.17*sin(tau*q)+.08*cos(8*tau*q))
        abdomen.patch(20,56,scale,wrap=True)
        for i in range(407):
            q=rng.random()
            t=rng.uniform(.69,1.0) if i<264 else rng.random()
            p,hue=scale(t,q)
            radial=Y*cos(q*tau)+Z*sin(q*tau)
            v=-X*.00027+radial*rng.uniform(.000069,.000223)+Z*.000067
            hairs.tube([p-radial*.000013,p+v*.47+radial*.000051,p+v],
                       [.000016,.000008,.000002],hue.lerp(IVORY,.59 if t>.79 else .15),3,False)
    # Head, dark compound eyes, three ocelli and a short proboscis reaching the florets.
    head=mm(2.79,0,2.94)
    thorax.ellipsoid(head,(.00156,.001819,.00168),COAL,24,40)
    fur(head,(.00155,.001783,.00165),1517,OCHRE,.000283)
    for j in range(3):
        eyes.ellipsoid(head+mm(.41 if j==1 else .137,(j-1)*.349,1.629),
                       (.000148,.000162,.000118),COAL,8,11)
    mouth=mm(3.87,.0,.0)
    mouth.z=height(mouth.x,mouth.y)+.000027
    thorax.tube([head+mm(.69,0,-.78),mm(3.81,.0,.79),mouth],
                [.00046,.000238,.000082],rgb('5e3417'),10)
    c['lip']=tuple(mouth)
    for side in (-1,1):
        eye=head+mm(.45,side*1.322,.081)
        n=V((.271,side*.945,-.132)).normalized()
        up=V((-.257,.089*side,1.)).normalized()
        u=n.cross(up).normalized()
        up=u.cross(n).normalized()
        axes=(u,up,n)
        eyes.ellipsoid(eye,(.000944,.001408,.000679),rgb('201c18'),25,42,axes)
        for i in range(890):
            a=i*GOLD
            r=sqrt(i/890)*.992
            p=eye+MM*(u*(.942*r*cos(a))+up*(1.41*r*sin(a))+n*(.679*sqrt(1.-r*r)))
            eyes.ellipsoid(p,(.000034,.000039,.000018),rgb('2d251e')*rng.uniform(.62,1.18),3,5,axes)
        pivot=empty(c,'蜂 · 触角根',head+mm(1.37,side*.49,.21),size=.00055)
        elbow=mm(1.09,side*1.17,.348)
        antenna=Mesh()
        antenna.tube([ORIGIN,elbow],[.000103,.000077],COAL,9)
        for i in range(11):
            def flag(t):
                return elbow+mm(1.67*t,side*(.66*t-.418*t*t),-.839*t-.41*t*t)
            antenna.tube([flag(i/11),flag((i+.41)/11.),flag((i+1)/11)],
                         [.000072,.000098,.000074],CUTICLE.lerp(COAL,.28),7)
        antenna.finish(c,'触角 · 柄和鞭节',shell,pivot)
        keys(pivot,'rotation_euler',2,[(0,0.),(17,.184*side),(39,-.21),(51,.094),(64,.133*side),
             (72,0.),(81,-.32*side),(110,.14),(128,-.07),(143,0.)])
        # Fore, middle and hind legs. Contact is measured against individual tubular florets.
        for j,(x,y,hx,hy,hz,dx,dy,dz) in enumerate([
              (1.28,1.02,2.54,1.85,2.55,4.21,2.15,0),
              (.18,1.11,-.51,2.65,2.33,.31,4.26,0),
              (-1.11,.95,-3.51,2.61,2.84,-4.74,3.21,0)]):
            hip=mm(x,side*y,2.78)
            knee=mm(hx,side*hy,hz)
            target=mm(dx+side*.19,dy*side,dz)
            target.z=height(target.x,target.y)+.000038
            heel=target+mm(-.82,side*.11,.81)
            if j==2:
                heel=target+mm(-.708,side*.51,1.024)
            c['foot_%d_%d'%(side,j)]=tuple(target)
            legs.tube([hip,hip.lerp(knee,.16)-Z*.00032,hip.lerp(knee,.81),knee,
                    knee.lerp(heel,.22),knee.lerp(heel,.74),heel,heel.lerp(target,.56),target],
                    [.00029,.00023,.000275,.000153,.00018,.000281 if j==2 else .000189,
                     .000191,.000111,.000064],DARK,9)
            for pt,radius in [(knee,.000177),(heel,.000168)]:
                legs.ellipsoid(pt,(radius,radius*.87,radius),CUTICLE,7,13)
            for k in range(78):
                b=knee.lerp(heel,rng.random())
                d=az(k*GOLD)
                hairs.tube([b+d*.000119,b+d*rng.uniform(.00033,.00046)-Z*.00023],[.000021,.000003],OCHRE,3,False)
            if j==2:
                sac=knee.lerp(heel,.577)+Y*side*.00027
                axes=frame(knee-heel)
                pellets.ellipsoid(sac,(.000432,.000368,.000801),GOLDEN,15,23,axes)
                for j0 in range(316):
                    z=2.*(j0+.4)/316.-1.
                    u,v,w=axes
                    p=sac+(cos(j0*GOLD)*.000429*u+sin(j0*GOLD)*.000367*v)*sqrt(1-z*z)+w*(.000793*z)
                    pellets.ellipsoid(p,(.000064,.000053,.000054),YELLOW*rng.uniform(.42,.98),4,6)
        for small in (True,False):
            wing_pair_part(c,side,small)
    thorax.finish(c,'蜂 · 头胸与口器',shell)
    abdomen.finish(c,'蜂 · 覆叠腹节',shell)
    legs.finish(c,'蜂 · 三对步足',shell)
    eyes.finish(c,'蜂 · 复眼与单眼',S.layer('蜂 · 复眼',rough=.231,coat=.42,noise=28600.,bump=.000004))
    pellets.finish(c,'蜂 · 后足花粉团',S.pollen())
    hairs.finish(c,'蜂 · 胸背和足部细毛',coat)
    return asset(c,'访花中的工蜂。单眼和复眼、触角、后足花粉团、两对薄翅和胸背毛。',['昆虫','蜜蜂'])


def install(s,lib,cameras,stage=False):
    c=collection(s,'12  白菊与访花蜂',3)
    if stage:
        p=ORIGIN
    else:
        from .shore import height
        p=V((2.83,-2.264,height(2.83,-2.264)))
    flower,support=wildflower(lib)
    insect=honeybee(lib,support)
    stalk=instance(c,flower,'野菊 · 蜂访',p)
    rot=V(flower['axis']).to_track_quat('Z','Y').to_matrix()
    pos=V(flower['origin'])
    ob=instance(c,insect,'蜜蜂 · 管状花上',pos,parent=stalk)
    ob.rotation_euler=rot.to_euler()
    for j in range(3):
        if j==0:
            st.camera(cameras,'13 · 采粉',p+pos+rot@mm(23.8,-55.,29.4),p+pos+rot@mm(-1.56,0,3.01),
                      84,30,p+pos+rot@mm(1.67,-.97,3.31),.0006)
        elif stage:
            aim=p+pos+rot@mm(-1.63,0.,2.86)
            st.camera(cameras,str(13+j),p+pos+rot@mm(7. if j==1 else 42.,-56.,37. if j==1 else 41.),
                      aim,90,19,p+pos+rot@mm(2.35,-1.36,3.56),.0006)
    st.bounce(c,'瓣面返光',p+pos+rot@mm(71.,-45.,56.),p+pos,.081,.021)
    for f,v in [(0,.54),(24,-.08),(39,.32),(52,-.64),(72,0.),(86,.53),(105,-.24),(129,-.57),(143,.54)]:
        stalk.rotation_euler=(.00123*v,.0026*v,0.)
        stalk.keyframe_insert('rotation_euler',frame=f,group='白菊迎风')
