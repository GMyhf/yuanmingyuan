"""Tree sparrow study. Dimensions are expressed in millimetres at creation.
+X points toward the bill, +Z is up. Object origins allow head and tail poses.
"""
from random import Random
from math import sin, cos, tau, pi, sqrt, asin, atan2, exp
from .mesh import (Mesh, V, X, Y, Z, GOLD, rgb, frame, clamp, smooth, az,
                   catmull, bez, cubic, empty, collection, asset)
from .insects import mm, MM, keys
from . import surface as S

RUSSET = rgb('854423')
COCOA = rgb('67422c')
SOOT = rgb('211c19')
INK = rgb('100f0e')
IVORY = rgb('e4dccc')
BISCUIT = rgb('ae885c')
ASH = rgb('96826d')
PALE = rgb('d2bea4')


def down():
    return S.layer('雀 · 绒羽',rough=.81,noise=3117.,bump=.000123,variance=.89,
                   fibre=.026,trans=.051,stretch=(.43,1.21,1.26))


def vane():
    return S.layer('雀 · 翮与羽片',rough=.64,noise=3400.,bump=.000106,variance=.72,
                   fibre=.028,trans=.067,stretch=(.29,1.34,1.56))


def fine():
    return S.layer('雀 · 羽枝',rough=.82,trans=.24,fibre=.088)


def mask(n):
    """Distinct chestnut cap, narrow collar, black ear coverts and throat patch."""
    x,y,z=n
    # Break the boundary by less than one contour feather.
    t = .023*sin(26*x+14*y+sin(42*z)) + .019*sin(48*y+31*x)+.014*cos(87*x+61*z)
    base = IVORY.lerp(PALE,clamp(.21-.46*z))
    cap = z+.065+.137*x + .031*abs(y)+.096*max(0.,x)-.069*x*x+t
    capcolor=RUSSET.lerp(COCOA,.37-.21*x)*(.78+.41*smooth(z))
    color = base.lerp(capcolor,smooth((cap-.149)*15))
    ear = ((x+.194)/.216)**2+((z+.223+x*.061)/.221)**2
    color = color.lerp(SOOT,smooth((1.03-ear+.91*t)*5.1)*smooth((abs(y)-.53)*3.5))
    brow = (z-.12+x*.062+t*.68)
    lore = smooth((.127-abs(brow))*21)*smooth((x+.07)*11)
    color = color.lerp(INK,clamp(lore+.71*smooth((x-.79)*5.)*smooth((.28-z)*7)))
    bib = smooth((x-.557-.32*abs(y)-.28*z+t)*13.)*smooth((.141-z)*3.9)
    bib = max(bib,smooth((-z-.69+t)*11.)*smooth((x-.26)*6.))
    color = color.lerp(SOOT,bib)
    return color


def eyelids(c,pivot,at,n,side):
    """Slide a thin nictitating membrane across each cornea on its own ovoid."""
    fore=(X-n*n.x).normalized()
    up=(Z-n*n.z-fore*fore.z).normalized()
    # End keys are tucked into the anterior canthus. Intermediate keys wrap the eye.
    def position(t,q,f):
        v=.996*(2*q-1)
        a=(.012+f*1.005)*pi*t
        r=sqrt(1.-v*v)
        return at+.001085*n+.002875*r*cos(a)*fore+.002683*v*up+.001887*r*sin(a)*n
    cover=Mesh()
    cover.patch(22,25,lambda t,q:(position(t,q,0),rgb('64584d')*(.69+.18*t+.17*q)),flip=side>0)
    ob=cover.finish(c,('左' if side>0 else '右')+'眼 · 瞬膜',
                    S.layer('雀 · 瞬膜',rough=.43,coat=.2,trans=.13),pivot)
    ob.shape_key_add(name='收起')
    for index in range(1,5):
        key=ob.shape_key_add(name='覆盖 %d%%'%(index*25))
        for j in range(23):
            for k in range(26):
                key.data[j*26+k].co=position(j/22,k/25,index*.25)
        for first in (30,92,131):
            for step in range(9):
                key.value=1. if index==4-abs(step-4) else 0.
                key.keyframe_insert('value',frame=first+step*.5,group='瞬目')


def portrait(c,rng,turn):
    # All face parts share a pivot at the base of the skull.
    pivot=empty(c,'头颈 · 倾听',mm(22.67,0,66.31),size=.011)
    pivot.rotation_euler=(.031, -.039, turn)
    keys(pivot,'rotation_euler',2,[(0,-.09),(17,-.09),(21,.19),(26,.166),(41,.166),
         (45,.066),(50,.079),(66,.084),(70,-.02),(72,0),(83,.012),(87,-.31),(95,-.29),(124,-.265),(129,-.09),(143,-.09)])
    keys(pivot,'rotation_euler',1,[(0,-.03),(22,.052),(34,.031),(54,.026),
         (61,-.09),(69,.025),(72,0),(88,.021),(97,.146),(100,.12),(124,.1),(143,-.03)])
    center=mm(2.73,0,5.17)
    def point(n):
        x,y,z=n
        collar = smooth((.19-z)/1.12)
        v=mm(x*(19.27+.77*z)+1.52*z-collar*4.31,
             y*(17.04-.97*z+.44*x+1.52*collar),
             z*(17.43-2.11*z)-collar*(7.84-1.7*x)+.36*x+.21*sin(3.5*x+1.3*z))
        return center+v
    skin,hairs,feathers=Mesh(),Mesh(),Mesh()
    skin.ellipsoid(center,(1,1,1),lambda x,y,z:mask(V((x,y,z))),56,96,
                   point=lambda x,y,z:point(V((x,y,z))))
    # Tiled, overlapping contours laid along the cap and swept back on the cheeks.
    for j in range(5300):
        z=1.-2*((j+.38)/5300)
        phase=GOLD*j+rng.uniform(-.012,.012)
        n=az(phase)*sqrt(1.-z*z)+Z*z
        if (n.z<-.79 and n.x<.52) or (n.x<-.96 and n.z<0):
            continue
        if ((n.x-.475)/.189)**2+((n.z-.096)/.194)**2<1:
            continue
        axis=(-X*.94-Z*(.61-.53*z))
        axis=(axis-n*axis.dot(n)).normalized()
        tran=n.cross(axis)
        size=rng.uniform(.083,.187)
        wide=rng.uniform(.021,.053)
        color=mask(n)*rng.uniform(.71,1.13)
        lift=rng.uniform(.12,.438)
        if n.z<-.48:
            lift+=.078
        def surface(t,x):
            bend=(x-.5)*2*wide*max(.026,sin(t*pi)**.74)
            normal=(n+axis*((t-.49)*size)+tran*bend).normalized()
            height=(.076+lift*t-.058*abs(2*x-1))*MM
            pt=point(normal)+normal*height
            return pt,color*(.89+.1*t+.06*x)
        feathers.patch(4,2,surface)
        for k in range(3 if j%4==0 else 2):
            f=rng.random()
            a=surface(.41,f)[0]
            b=surface(.96,.51)[0]+axis*(rng.uniform(.17,1.16)*MM)+n*(.000274+.00013*cos(j))
            hairs.tube([a,b],[.00004,.0000051],color*rng.uniform(.59,1.33),3,False)
    # The lower cheek is fringed with narrow feathers over the breast.
    for j in range(590):
        a=rng.uniform(-2.43,2.43)
        z=rng.uniform(-.548,-.323)
        normal=az(a)*sqrt(1.-z*z)+Z*z
        tint=mask(normal)
        if normal.x<.15 or (tint.length<.1 and normal.x<.61):
            tint=IVORY*.87
        axis=az(a)
        span=Z.cross(axis)
        start=point(normal)+normal*.00026
        reach=rng.uniform(.0038,.0102)
        end=start+axis*rng.uniform(-.00091,.00054)-Z*reach-X*reach*.392
        control=start.lerp(end,.42)+axis*.0012
        def throat(t,s):
            cross=span*((2*s-1)*.000743*max(.02,sin(t*pi)**.66))
            return bez(start,control,end,t)+cross,tint.lerp(PALE,.34*t**1.8)*(.87+.104*s)
        feathers.patch(4,2,throat,flip=True)
        hairs.tube([control,end-Z*.00078],[.000038,.000005],tint,3,False)
    skin.finish(c,'头部 · 颊斑与黑喉',down(),pivot)
    feathers.finish(c,'颊羽 · 覆羽',down(),pivot)
    hairs.finish(c,'头部 · 细羽',fine(),pivot)
    # A convex, dark cornea. The catchlight comes from the set lighting.
    sockets,eyes,iris,skinrim=Mesh(),Mesh(),Mesh(),Mesh()
    for side in (-1,1):
        n=V((.461,side*.881,.099)).normalized()
        at=point(n)-n*.00131
        u,v,a=frame(n)
        axes=(u,v,n)
        eyelids(c,pivot,at,n,side)
        sockets.ellipsoid(at+n*.00038,(.00361,.00313,.00164),SOOT*.46,12,22,axes)
        eyes.ellipsoid(at+n*.00108,(.00278,.00262,.00181),rgb('130d09'),19,32,axes)
        for layer,(dx,dy,off,hue,rad) in enumerate([
                (3.10,2.81,1.37,'382b21',.173),(2.97,2.68,1.58,'776352',.071),
                (2.29,2.14,2.042,'482914',.13)]):
            ring=[]
            for j in range(49):
                t=j*tau/48
                ring.append(at+MM*(u*cos(t)*dx+v*sin(t)*dy+n*(off+.13*sin(t))))
            (skinrim if layer<2 else iris).tube(ring,rad*MM,rgb(hue),5,False)
        eyes.ellipsoid(at+n*.00212,(.00174,.00169,.00072),rgb('070504'),12,24,axes)
        for j in range(34):
            theta=j*tau/34.
            hue=SOOT.lerp(ASH,rng.uniform(0.,.21))
            q=(u*cos(theta)*3.22+v*sin(theta)*2.81)*MM
            skinrim.tube([at+q+n*.00121,at+q*rng.uniform(1.13,1.35)+n*.00136],
                         [.000063,.000013],hue,3,False)
    sockets.finish(c,'眶周',down(),pivot)
    eyes.finish(c,'亮角膜与瞳孔',S.cornea(),pivot)
    iris.finish(c,'栗褐虹膜',S.cornea(),pivot)
    skinrim.finish(c,'细眼缘',fine(),pivot)
    bill(c,pivot,rng)
    return pivot


def bill(c,parent,rng):
    upper,lower,trim=Mesh(),Mesh(),Mesh()
    black=rgb('242326')
    horn=rgb('6a5141')
    at=mm(14.8,0,3.11)
    for sign,target in [(1,upper),(-1,lower)]:
        def form(t,s):
            a=s*pi
            radius=(5.31 if sign>0 else 4.81)*(.026+(1.-t)**.777)
            span=17.76 if sign>0 else 17.21
            z=.08-2.14*t**2.6 + sign*.107*(1.-t)
            curve=(5.83 if sign>0 else 3.79)*(1.-t)**.76+.054
            q=at+mm(t*span,cos(a)*radius,z+sign*sin(a)*curve)
            tint=black.lerp(horn,(.13 if sign>0 else .47)*(1-t))
            return q,tint*(.66+.41*sin(a))
        target.patch(20,25,form,flip=sign>0)
        for side in (0.,1.):
            pts=[form(i/19.,side)[0] for i in range(20)]
            if sign==1:
                trim.tube(pts,[.00041*(1.-j/20)+.000046 for j in range(20)],
                          [rgb('9d784b').lerp(SOOT,smooth(t/9.)) for t in range(20)],7)
        if sign==1:
            for a in (.188,.812):
                loc=form(.398,a)[0]
                trim.ellipsoid(loc,(.00153,.00063,.00038),INK,8,15)
        for i in range(20):
            a=i/20.
            target.faces.append((i*26,i*26+25,(i+1)*26+25,(i+1)*26))
    mat=S.layer('雀 · 角质喙',rough=.31,noise=1327.,strength=.24,bump=.000046,
                variance=.26,stretch=(.17,1.,1.))
    upper.finish(c,'上喙 · 喙脊',mat,parent)
    lower.finish(c,'下喙 · 咬合',mat,parent)
    trim.finish(c,'口角和鼻孔',S.layer('雀 · 口缘',rough=.52),parent)


# Transverse sections from the pygostyle toward the front of the breast.
SECTIONS = [(-43,38,.39,.62),(-39,38,5.4,5.9),(-31,38.1,11.4,11.4),
            (-19,39.2,16.8,17.8),(-7,41.8,20.1,21.53),(4,44.5,20.82,24.2),
            (13,46.4,19.38,24.11),(22,49.5,15.72,22.41),(29,52.6,11.86,17.22),
            (34,54.9,7.91,11.11),(37,54.2,4.23,5.97),(38,54.,.14,.21)]


def section(t):
    t=clamp(t,.0,.999999)*(len(SECTIONS)-1)
    i=int(t)
    a,b,c,d=(SECTIONS[max(0,min(k,len(SECTIONS)-1))] for k in range(i-1,i+3))
    t-=i
    return [v+.5*t*(w-u+t*(2*u-5*v+4*w-z+t*(3*(v-w)+z-u))) for u,v,w,z in zip(a,b,c,d)]


def plumage(t,a,offset=0.):
    x,z,y,h=section(t)
    cs=cos(a)
    pt=mm(x,y*sin(a),z+h*cs)
    belly=rgb('c9b8a0').lerp(IVORY,smooth(.83+cs*-.88))
    chest=belly.lerp(ASH,.76*smooth(.14+sin(a)**2*1.17-t*.58))
    back=COCOA.lerp(BISCUIT,.34*cos(14*a+11*t)**2)
    mantle=chest.lerp(back,smooth((cs-.18)*2.41))
    collar=smooth((t-.482)*9.)*smooth((.71-t)*12.)*smooth((cs+.06)*4.42)
    mantle=mantle.lerp(IVORY,.66*collar)
    bib=smooth((t-.821-.23*abs(sin(a)))*12)*smooth((cs+.037)*2.41)
    tint=mantle.lerp(SOOT,bib)
    if offset:
        normal=V((.83*(2*t-1)**3,sin(a),cos(a))).normalized()
        pt+=normal*(offset*MM)
    return pt,tint


def trunk(c,rng):
    body,fuzz,contours=Mesh(),Mesh(),Mesh()
    body.patch(75,70,lambda t,q:plumage(t,q*tau),flip=True,wrap=True)
    for i in range(4230):
        q=rng.uniform(.12,.953)
        a=i*GOLD+rng.uniform(-.19,.19)
        if q<.573 and abs(sin(a))>.84:
            continue
        long=rng.uniform(.027,.069)
        wide=rng.uniform(.023,.081)
        lift=rng.uniform(.12,.58)
        off=rng.uniform(-.043,.039)
        tone=plumage(q,a)[1]*rng.uniform(.77,1.18)
        def point(t,s):
            along=q+(.32-t)*long
            theta=a+(2*s-1)*wide*max(.018,sin(pi*t)**.61)+off*t
            pt=plumage(along,theta,lift*t+.022)[0]
            return pt, tone*(.91+.08*t+.09*s)
        contours.patch(4,2,point,wrap=False)
        for g in range(3):
            p=point(.34,rng.random())[0]
            d=point(.94,.5)[0]+mm(-rng.uniform(.31,1.46),sin(a)*.29,cos(a)*.33)
            fuzz.tube([p,d],[.000057,.0000037],tone*rng.uniform(.58,1.41),3,False)
    base=mm(-9,0,50)
    chest=empty(c,'胸廓 · 呼吸',base,size=.008)
    for mesh,label,material in [(body,'胸腹 · 躯干',down()),(contours,'躯干 · 等高羽列',down()),
                                (fuzz,'轮廓 · 细绒',fine())]:
        mesh.finish(c,label,material,chest,pos=-base)
    for t,value in [(0,0),(7,.87),(16,-.57),(24,.51),(31,-.82),(39,1.),(47,-.54),(54,.43),
                    (60,-.36),(66,.87),(72,0.),(78,-.57),(84,.61),(91,-.8),(99,.91),
                    (106,-.54),(114,.64),(121,-.59),(129,.73),(136,-.46),(143,0)]:
        chest.scale=(1.+.006*value,1.+.019*value,1.+.016*value)
        chest.keyframe_insert('scale',frame=t,group='呼吸')


def feather(blades,quills,fibres,base,control,end,wide,roll,shade,trim,rng,band=0.,detail=15):
    """Curved rachis, asymmetric pennaceous vane, pale fringe and displaced barbs."""
    n=rng.uniform(.52,.82)
    shift=rng.uniform(-.31,.21)
    right=wide.normalized()
    def pos(t,u):
        s=u*2.-1
        phase=max(.016,sin(pi*t**(1.2+shift)))**(.611-.27*shift)
        width=wide.length*phase*(n if s>0 else 1.)
        # Offset a few notches by a fraction of a millimetre.
        width*=1.-.228*(.5+.5*cos(63*t+shift*24))**8*abs(s)**4
        pt=bez(base,control,end,t)
        pt+=right*(width*s)+roll*(width*(.081-.139*s*s+shift*s*.61+.038*cos(22*t+2*s)))
        edge=smooth((abs(s)-.61)*3.4)*.59
        edge=max(edge, smooth((t-(.97-band))*(8.-band*15.))*.88)
        tint=shade*(.87+.1*sin(19*t+s*2.51)**2+.04*s)
        return pt,tint.lerp(trim,edge)
    blades.patch(detail,8,pos)
    q=[pos(i/detail,.5)[0]+roll*.000065 for i in range(detail+1)]
    quills.tube(q,[.000154*(1-i/detail)**.89+.000013 for i in range(detail+1)],
                shade.lerp(trim,.19),4,False)
    for j in range(3*detail):
        t=rng.uniform(.21,.91)
        sign=rng.choice([-1,1])
        points=[pos(t+i*.021,.5+sign*i*.122)[0]+roll*.000086 for i in range(5)]
        fibres.tube(points,[.000038,.000023,.000023,.000019,.000004],
                    shade.lerp(trim,rng.uniform(.12,.48)),3,False)


def flight_feathers(c,rng):
    tail=empty(c,'尾羽 · 平衡',mm(-29.,0,42.3),size=.011)
    tail.rotation_euler.y=-.268
    keys(tail,'rotation_euler',1,[(0,.041),(21,-.046),(28,.026),(42,0),(72,0),
         (83,-.056),(89,.074),(94,-.003),(128,.017),(143,.041)])
    blades,quills,fibres=Mesh(),Mesh(),Mesh()
    for j in range(12):
        f=(j-5.5)/5.5
        base=mm(4.,f*4.3,0.)
        control=mm(-23.,f*7.66,1.35-abs(f)*2.2)
        tip=mm(-56.6+abs(f)*4.,f*12.6,-abs(f)*4.9+.45*f)
        feather(blades,quills,fibres,base,control,tip,Y*.00384,Z,SOOT.lerp(COCOA,.29),
                ASH*.83,rng,detail=19)
    blades.finish(c,'尾羽 · 十二枚',vane(),tail)
    quills.finish(c,'尾羽 · 羽轴',vane(),tail)
    fibres.finish(c,'尾羽 · 羽枝',fine(),tail)
    # Reverse layer order from primaries up to creamy median covert tips.
    for side in (-1,1):
        label='左' if side>0 else '右'
        pivot=empty(c,label+'翼 · 肩',mm(9,side*12,56),size=.011)
        def wing(x,y,z):
            return mm(x-9,side*(y-12),z-56)
        for k in range(10):
            f=k/9.
            start=wing(3.-f*6.,16.-4*f,51.+10*f)
            ctrl=wing(-24+6*f,24.6-4.2*f,32.+23*f)
            end=wing(-55.+8.2*f,5.1+3.6*f,27.1+10.1*f)
            w=V((-.24,side*.062,1.)).normalized()*.00436
            feather(blades,quills,fibres,start,ctrl,end,w,V((0,side,.61)).normalized(),
                    SOOT.lerp(COCOA,.19)*rng.uniform(.7,1.16),BISCUIT*.71,rng,detail=18)
        for k in range(8):
            f=k/7
            start=wing(6.-7*f,17.-6*f,54.+8*f)
            ctrl=wing(-19.+2*f,23.9-f*4.,37.+26*f)
            end=wing(-43.+13*f,10.8+f*1.7,35.+16*f)
            w=V((.31,-side*.19,1.)).normalized()*.00512
            feather(blades,quills,fibres,start,ctrl,end,w,V((0,side,.34)).normalized(),
                    SOOT.lerp(COCOA,.34)*rng.uniform(.63,1.19),BISCUIT,rng,detail=18)
        for tier in range(6):
            for k in range(13):
                f=k/12.
                start=wing(8.1+2.51*tier-6*f,15.-9*f,44.+18*f)
                ctrl=wing(-6.+tier*4,25.57-12*f*f+.17*tier,42.+24.5*f)
                end=wing(-27.1+5.86*tier+7.6*(f-.46)**2+rng.uniform(-1.85,1.85),
                         17.22-7.62*f*f+1.22*min(tier,3)-.3*max(0,tier-4),34.+21*f+1.92*tier)
                side_axis=V((-.109,-side*.75*f,1.-.53*f)).normalized()*.00323
                tone=SOOT.lerp(COCOA,.37) if tier<2 else COCOA.lerp(RUSSET,.43)
                shade=IVORY*.82 if tier in (0,2) else BISCUIT*.68
                feather(blades,quills,fibres,start,ctrl,end,side_axis,V((0,side,.73*f)).normalized(),
                        tone*rng.uniform(.63,1.04),shade,rng,band=.147 if tier in (0,2) else .008)
        for j in range(19):
            f=j/18.
            start=wing(3.,8*f,63.-1.2*f)
            ctrl=wing(-12.,3.+10*f,66.-6*f)
            end=wing(-28.+rng.uniform(-7,4),1.32+10*f,49.1-1.76*f)
            feather(blades,quills,fibres,start,ctrl,end,V((-.15,side,-.16))*.00399,Z,
                    COCOA.lerp(SOOT,rng.uniform(.15,.84)),BISCUIT*.86,rng,detail=11)
        blades.finish(c,label+'翼 · 飞羽与覆羽',vane(),pivot)
        quills.finish(c,label+'翼 · 羽轴',vane(),pivot)
        fibres.finish(c,label+'翼 · 羽枝',fine(),pivot)


def legs(c,rng,seat):
    skin,plates,claws,fluff=Mesh(),Mesh(),Mesh(),Mesh()
    brown=rgb('81534a')
    warm=rgb('a67364')
    nail=rgb('523832')
    for sign in (-1,1):
        side=Y*sign
        step=2.94 if sign==1 else -.63
        knee=mm(8.32+step,sign*8.6,30.4)
        heel=mm(-1.36+step,sign*10.34,16.1)
        ankle=mm(5.65+step,sign*10.76,1.28)
        fluff.ellipsoid(knee.lerp(heel,.25),(.00384,.00426,.00851),PALE*.83,14,18,frame(knee-heel))
        for j in range(227):
            theta=j*GOLD
            a=knee.lerp(heel,.23)+az(theta)*rng.uniform(.0034,.00511)
            b=heel.lerp(knee,rng.uniform(.121,.364))+az(theta)*rng.uniform(.00167,.00408)
            q=a.lerp(b,.57)+az(theta)*.00086-X*.00047
            fluff.tube([a,q,b],[.00055,.00039,.000016],PALE*rng.uniform(.57,1.08),3,False)
        skin.tube([knee,knee.lerp(heel,.72),heel,heel.lerp(ankle,.14),
                   heel.lerp(ankle,.88),ankle],[.00238,.00139,.00167,.00103,.00098,.00124],brown,12)
        for i in range(12):
            a=heel.lerp(ankle,(i+.5)/12)
            plates.ellipsoid(a+X*.00066,(.00061,.000816,.000633),warm*rng.uniform(.59,1.),7,10,
                             frame(heel-ankle))
        for j,(dx,dy,n) in enumerate([(9.7,-6.6,3),(13.4,.4,4),(9.29,7.87,5),(-9.77,-1.54,3)]):
            v=mm(dx,dy*sign,0)
            ray=v.normalized()
            points=[]
            def tangent(t,above):
                pt=ankle+v*t
                pt.z=above*MM+(seat(pt.x,pt.y) if seat else 0.)
                return pt
            for i in range(n):
                points.append(tangent(i/n,1.21-.58*(i/n)+.15*(i%2)))
            points.append(tangent(1.,.59))
            for p in points:
                skin.ellipsoid(p,(.00091,.00078,.00068),brown,6,9)
            for i,(a,b) in enumerate(zip(points,points[1:])):
                r=.00084-i*.00006
                skin.tube([a,a.lerp(b,.42),b],[r,r*.81,r*.888],brown,9)
                for k in range(3):
                    center=a.lerp(b,(k+.41)/3.)
                    plates.ellipsoid(center+Z*r*.6,(r*.89,r*.57,r*.49),warm*.86,5,7,frame(ray))
            foot=points[-1]
            d=tangent(1.,.17)+ray*.00326
            arch=(foot+d)*.5+Z*.00174
            claws.tube([bez(foot,arch,d,t/7.) for t in range(8)],
                       [.000648*(1-t/7.)+.000022 for t in range(8)],nail,7)
            c[f'claw_{sign}_{j}']=tuple(d)
    skin.finish(c,'跗跖与四趾',S.layer('雀 · 足',rough=.61,noise=3180,bump=.000081))
    plates.finish(c,'足部鳞片',S.layer('雀 · 鳞板',rough=.47))
    claws.finish(c,'爪尖 · 前三后一',S.layer('雀 · 角质爪',rough=.36))
    fluff.finish(c,'胫羽',down())


def sparrow(lib,name,*,seed=133,turn=-.117,seat=None):
    c=collection(lib,name,2)
    rng=Random(seed)
    trunk(c,rng)
    portrait(c,rng,turn)
    flight_feathers(c,rng)
    legs(c,rng,seat)
    asset(c,'树麻雀造型习作。原点在双足间，头和尾可调，喙朝局部 +X。',['鸟','麻雀'])
    return c
