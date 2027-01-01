"""Ground layer, sedge, seed heads, white-flowered hostas and little daisies."""
from math import cos, sin, tau, pi, sqrt
from random import Random
from .mesh import (V, X, Y, Z, GOLD, Mesh, clamp, smooth, rgb, az, frame,
                   bez, cubic, collection, asset)
from . import surface as S
from .willow import flex


def blade(mesh, root, direction, height, spread, width, tip, tone, rng, sections=8, drying=.0):
    """An arcing leaf with a folded rib, edge waviness and a fading terminal point."""
    side = Z.cross(direction)
    side.normalize()
    bend = rng.uniform(-.27,.25)*height
    p=root+direction*(spread*.08)+Z*(height*.71)
    q=root+direction*(spread*.41)+Z*height+side*bend*.58
    end=root+direction*spread+Z*tip+side*bend
    twist=rng.uniform(-.81,.67)
    burn=rgb('ba9b58')
    for j in range(sections+1):
        t=j/sections
        pos=cubic(root,p,q,end,t)
        rad=width*(.013+(1-t)**.64)*(.65+.47*sin(t*pi))
        normal=(direction*(-1.+t)+Z*t).normalized()
        w=side+normal*(twist*t)
        shade = tone*(.46+.68*smooth(1.41*t))
        shade = shade.lerp(burn,drying*(.11+.89*t**3))
        i=len(mesh.v)
        mesh.point(pos-w*rad,shade*.86)
        mesh.point(pos+normal*(rad*.74),shade*1.31)
        mesh.point(pos+w*rad,shade)
        if j:
            mesh.bridge(i-3,3,False)


def grass(lib,name,*,seed,mode='sward',fine=True):
    c=collection(lib,name,4)
    rng=Random(seed)
    leaf,stalk,bloom,awns=Mesh(),Mesh(),Mesh(),Mesh()
    num,h,w,foot,stems={
        'sward': (46,.16,.0035,.086,0), 'sedge':(54,.54,.0063,.095,0),
        'reed': (22,1.24,.011,.15,6), 'foxtail': (34,.24,.0046,.076,5),
        'fine':(49,.31,.0022,.084,7),'iris':(19,.47,.014,.055,0)
    }[mode]
    tone = rgb(rng.choice(['52652a','616e33','526929','7e8b37','829545','6d8533']))
    pale=rgb('b7aa56')
    for j in range(num):
        theta=j*GOLD+rng.uniform(-.41,.43)
        direction=az(theta)
        r=sqrt(rng.random())
        base=direction*r*foot-Z*.024
        bend=smooth(r)
        a=h*rng.uniform(.68,1.25)*(1.15-.28*bend)
        tip=a*(rng.uniform(.49,.89)-.33*bend)
        if mode in ('reed','iris'):
            tip+=.31*a
        spread=a*(.089+rng.uniform(.26,.77)*bend)
        tint=tone.lerp(pale,rng.uniform(.0,.41))*rng.uniform(.57,1.23)
        dry = rng.uniform(.09,.76) if r>.74 and rng.random()<.52 else .04
        blade(leaf,base,direction,a,spread,w*rng.uniform(.66,1.33),tip,tint,rng,
              9 if fine else 5,dry)
    for j in range(stems):
        theta=GOLD*j
        u=az(theta)
        base=u*foot*rng.random()-Z*.012
        a=rng.uniform(.96,1.62)*h
        tip = base+Z*a+u*rng.uniform(.011,.49)*h
        ctrl = base+Z*.72*a+u*rng.uniform(-.14,.24)*h
        pts=[bez(base,ctrl,tip,i/10.) for i in range(11)]
        radius=.0049 if mode=='reed' else (.0011 if mode=='foxtail' else .00057)
        stalk.tube(pts,[radius*(1.0-.48*i/10.) for i in range(11)],tone.lerp(pale,.47),5)
        for i in range(2,8,2):
            blade(leaf,pts[i],u*(-1 if i==4 else 1),h*.32,h*.35,w*.87,
                  h*rng.uniform(.03,.31),tone,rng,7)
        direction=(tip-ctrl).normalized()
        nx,ny,axis=frame(direction)
        grain=rgb('b79853').lerp(rgb('c8c460'),rng.random())
        if mode=='foxtail':
            # Cylindrical spike with individual spikelets and soft outer awns.
            for i in range(73 if fine else 32):
                t=i/(73 if fine else 32)
                ray=nx*cos(i*GOLD)+ny*sin(i*GOLD)
                start=tip+axis*t*.054 + u*.014*t*t
                end=start+ray*(.0015+.0036*sin(pi*t)**.46)+axis*.003
                bloom.tube([start,end],[.00148,.00041],grain*rng.uniform(.63,1.07),4)
                if fine:
                    awns.tube([end,end+ray*rng.uniform(.002,.006)+axis*rng.uniform(.001,.004)],
                              [.000115,.000015],pale,3,False)
            bloom.tube([tip,tip+.026*axis+u*.003,tip+axis*.054+u*.014],[.0023,.0024,.00029],grain,6)
        else:
            count=23 if mode=='reed' else 9
            span=.225 if mode=='reed' else .095
            end=tip+direction*span
            stalk.tube([tip,end],[radius*.62,radius*.12],grain*.88,5)
            for i in range(count):
                ray=nx*cos(i*GOLD)+ny*sin(i*GOLD)
                t=(i+.34)/count
                start=tip+direction*t*span
                b=start+(direction*.33+ray*(1.-t)**.59*.35)*span
                if mode=='reed':
                    for k in range(5):
                        origin=start.lerp(b,.19+k*.15)
                        d=origin+ray*span*.16+direction*span*rng.uniform(.12,.23)
                        bloom.tube([origin,origin.lerp(d,.76),d],[.0013,.0022,.00008],
                                   grain*rng.uniform(.52,1.26),4,False)
                else:
                    bloom.ellipsoid(b,(.00085,.00085,.0034),grain,4,5,frame(b-start))
                stalk.tube([start,b],[radius*.27,radius*.073],grain,4,False)
    parts=[leaf.finish(c,name+' · 叶丛',S.leaf()),stalk.finish(c,name+' · 穗轴',S.stem()),
           bloom.finish(c,name+' · 小穗',S.pollen()),awns.finish(c,name+' · 芒',S.petal())]
    if fine and mode in ('reed','foxtail','fine'):
        for ob in parts:
            if ob:
                flex(ob,[max(0.,v.co.z/h)**1.36 for v in ob.data.vertices],seed,strong=.037*h)
    asset(c,'弧形茎叶与细穗，原点在根颈。',['草本',mode])
    return c


def daisy(lib,name,*,seed=5,white=False):
    rng=Random(seed)
    c=collection(lib,name,3)
    pet,herb,head=Mesh(),Mesh(),Mesh()
    tone=rgb('5a6c29')
    tip=rgb('fff6da' if white else 'ffce31')
    for i in range(6):
        u=az(i*GOLD)
        base=V((0.,0.,-.029))+u*.033
        end=u*rng.uniform(.051,.172)+Z*rng.uniform(.149,.369)
        mid=end.lerp(base,.38)+Z*.028+Z.cross(u)*.036
        pts=[bez(base,mid,end,j/12.) for j in range(13)]
        herb.tube(pts,[.0017-.00071*j/12. for j in range(13)],tone,6)
        for j in range(2,10):
            a=az(j*GOLD+i)
            blade(herb,pts[j],a,.04,.073,.0085,.028,tone*rng.uniform(.74,1.15),rng,6)
        axis=(Z+u*.53).normalized()
        p,q,z=frame(axis)
        scale=rng.uniform(.62,1.03)
        c['cap_'+str(i)]=tuple(end+axis*(.00478*scale))
        c['normal_'+str(i)]=tuple(axis)
        head.ellipsoid(end,(.0061*scale,.0061*scale,.0041*scale),rgb('a46319'),6,14,(p,q,z))
        for j in range(47):
            a=GOLD*j
            v=sqrt(j/47.)
            pos=end+((p*cos(a)+q*sin(a))*.0054*v+axis*(.0043-.0018*v*v))*scale
            head.ellipsoid(pos,(.00062,.00062,.0012),rgb('ffb40d')*rng.uniform(.62,1.13),4,5,(p,q,z))
        n=rng.randint(11,18)
        for j in range(n):
            a=tau*j/n
            v=p*cos(a)+q*sin(a)
            side=z.cross(v)
            reach=rng.uniform(.014,.019)*scale
            stop=rng.uniform(-.004,.004)
            def ray(t,s):
                w=(.00047+.00289*sin(pi*t**1.48)**.51)*scale
                center=end+v*(.004+t*reach)+z*(.0033*sin(t*pi)+stop*t)
                center+=side*(s*2-1)*w + z*(abs(s*2-1)**2*.0008)
                return center,rgb('dea32e').lerp(tip,smooth(3*t))
            pet.patch(7,4,ray,flip=True)
    herb.finish(c,name+' · 茎叶',S.leaf())
    pet.finish(c,name+' · 舌状花',S.petal())
    head.finish(c,name+' · 管状花',S.pollen())
    asset(c,'散生小型菊科花序，双色花盘与不等长花瓣。',['草花','花卉'])
    return c


def hosta(lib,name,*,seed=12,white=True,flowering=True):
    """Cordate leaves with parallel recessed veins and staggered inflorescences."""
    c=collection(lib,name,4)
    rng=Random(seed)
    leaves,stems,corolla,pollen,filaments=Mesh(),Mesh(),Mesh(),Mesh(),Mesh()
    deep=rgb('2e4d26')
    green=rgb('769037')
    pale=rgb('a5bb62')
    for j in range(21):
        # Lower and wider outside, shorter more upright inner leaves.
        alpha=j*GOLD+rng.uniform(-.17,.21)
        u=az(alpha)
        v=Z.cross(u)
        age=j/21.
        spread=(.14+.205*age)*rng.uniform(.79,1.19)
        begin=u*rng.uniform(.018,.061)-Z*.032
        p=u*(spread*.32)+Z*(.21-.104*age)
        end=u*spread+Z*(.331-.218*age)*rng.uniform(.76,1.13)
        mid=p.lerp(end,.42)+Z*.121+v*rng.uniform(-.038,.039)
        w=rng.uniform(.052,.091)
        roll=rng.uniform(-.36,.32)
        tint=deep.lerp(green,rng.uniform(.04,.52))
        stems.tube([begin,begin.lerp(p,.63)-u*.022,p],[.0047,.0034,.0038],green*.86,6)
        def sample(t,s):
            midrib=bez(p,mid,end,t)
            width=w*(.032+.96*max(0,sin(pi*(t**.764)))**.71)
            x=2*s-1
            fold=sin(12*x*pi+t*.64)**2
            crease=.566*abs(x)**1.21-.79*x*x+.073*fold
            pi0=midrib+v*(x*width)+Z*(width*(crease+roll*x))
            pi0-=u*width*abs(x)**1.76*(.76-t)
            col=tint.lerp(pale,.39*max(0,1-abs(x)*16)+.09*fold)
            col=col.lerp(green,.53*x**12)
            return pi0,col*(.71+.34*smooth(t*3.3))
        leaves.patch(19,38,sample,flip=True)
        stems.tube([sample(i/16.,.5)[0] for i in range(17)],
                   [.0026*(1-i/16.)**1.26+.00012 for i in range(17)],green,6)
    petal_white=rgb('fffcec') if white else rgb('c7addd')
    throat=rgb('e1dfad') if white else rgb('a582b6')
    line=rgb('cbd197') if white else rgb('94678b')
    if flowering:
        for stalk in range(2):
            a0=stalk*pi+rng.random()*.42
            radial=az(a0)
            p=radial*.051-Z*.024
            q=radial*.112+Z*.429
            top=radial*rng.uniform(.123,.212)+Z*(.697-.122*stalk)
            pts=[bez(p,q,top,t/20.) for t in range(21)]
            stems.tube(pts,[.0041-.0027*i/20. for i in range(21)],green,8)
            for i in range(10):
                t=.72+i*.0308
                foot=bez(p,q,top,t)
                u=az(i*GOLD+a0)
                tilt=i/10. * 1.69 - .52
                axis=(u+Z*tilt).normalized()
                nx,ny,n=frame(axis)
                ht=.107*rng.uniform(.82,1.09)
                pos=foot+u*.021+Z*.016
                stems.tube([foot,foot+u*.012+Z*.015,pos],[.0022,.0016,.00188],green,6)
                blade(stems,foot,u,.042,.029,.006,.023,pale,rng,5)
                if i>5 or (i==5 and stalk):
                    h=.098-i*.006
                    end=pos+axis*h
                    corolla.ellipsoid(pos.lerp(end,.46),(.007,.007,h*.56),
                                      lambda x,y,z:pale.lerp(petal_white,smooth(z*.65+.49)),
                                      11,13,frame(axis))
                    continue
                # A fused corolla, opening into six slightly reflexed tips.
                def trumpet(t,s):
                    theta=tau*s
                    groove=.5+.5*cos(theta*6)
                    length=ht*(t-.094*t**5*groove)
                    r=.00258 + .0065*t + .0281*t**4*(1.-.15*groove)
                    delta=(nx*cos(theta)+ny*sin(theta))*r
                    point=pos+axis*length+delta+Z*(t*(1-t)*.042)
                    coat=throat.lerp(petal_white,smooth(1.58*t))
                    return point,coat.lerp(line,groove**9*.39*(1.-t*.71))
                corolla.patch(22,54,trumpet,wrap=True)
                for j in range(7):
                    angle=tau*j/6.+.23
                    ray=(nx*cos(angle)+ny*sin(angle)) if j<6 else V((0,0,0))
                    at=pos+axis*(ht*rng.uniform(.98,1.05))+ray*.010-Z*.004
                    a=pos+axis*.034+ray*.002+Z*.008
                    b=a.lerp(at,.76)+Z*.006
                    seq=[bez(a,b,at,k/6) for k in range(7)]
                    filaments.tube(seq,.00039 if j<6 else .00059,rgb('fff2c4'),6)
                    pollen.ellipsoid(at,(.00067,.00056,.00279 if j<6 else .00094),
                                     rgb('e1ab21' if j<6 else 'b6b763'),6,7,frame(nx))
    leaves.finish(c,name+' · 心叶',S.leaf())
    stems.finish(c,name+' · 叶柄与花葶',S.stem())
    corolla.finish(c,name+' · 筒状花被',S.petal())
    pollen.finish(c,name+' · 花药',S.pollen())
    filaments.finish(c,name+' · 花丝',S.petal())
    asset(c,'玉簪属形态习作，具叶丛、筒状花被、花丝与花药。',['玉簪','花卉'])
    return c
