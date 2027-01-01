"""A limestone ledge with a moss cushion and a banded garden snail."""
from math import sin, cos, pi, tau, sqrt, exp
from random import Random
from .mesh import (V,X,Y,Z,GOLD,Mesh,az,rgb,clamp,smooth,frame,bez,catmull,
                   collection,instance,asset,empty)
from .insects import keys, mm, MM
from . import surface as S, studio as st


def snail(lib):
    c=collection(lib,'蜗牛 · 雨后',2)
    rng=Random(197)
    shell,edge,flesh,eyes,grains=Mesh(),Mesh(),Mesh(),Mesh(),Mesh()
    # The last whorl expands while dropping toward the mouth.
    center=mm(-2.05,.23,12.79)
    axis=V((-.041,-1.,.441)).normalized()
    h=X.cross(axis).normalized()
    ex=axis.cross(h).normalized()
    amber=rgb('b67435')
    cream=rgb('ddb978')
    russet=rgb('432415')
    def whorl(t,v):
        angle=3.67*tau*(t-1.)+.793
        growth=exp((t-1.)*3.44)
        forward=ex*cos(angle)+h*sin(angle)
        normal=axis*cos(tau*v)+forward*sin(tau*v)
        # Broad blotches and hairline transverse ridges grow along the aperture.
        a=tau*v
        ridge=543*t+2.11*sin(32.4*t+2.*cos(a))+.87*cos(a*3+57*t)
        field=192*t+2.17*cos(a+.76)+1.14*sin(4*a+28.6*t)+.56*sin(82*t)
        speck=.46*cos(4*field+a*6)+.29*sin(7*field+a*17.2)+.22*cos(a*38+84*t)
        band=.55+.31*sin(5*a+.82*sin(2*a)+.16*sin(24*t+a)+.17*speck)+.21*sin(12*a-.51)
        rough=.000024*sin(2.*ridge)+.000012*cos(ridge+a)+.000027*sin(9*a+.32*field)
        radius=(.00651+rough+.00038*cos(2*a+.94))*growth**.854
        p=center+forward*(.00879*growth)+axis*(.01046*(1.-growth)**1.1)+normal*radius
        p.x+=.00133*cos(angle)*growth+.00203*smooth((t-.963)*29)*(.79-.31*cos(a))
        p.z+=.00065*sin(2*angle+.34)*growth
        hue=amber.lerp(cream,.39+.23*sin(2*a+1.36*sin(19*t))+.19*sin(field+2.*a))
        pigment=smooth((band+.21*sin(field+cos(2*a))+.13*speck-.43)*2.5)
        hue=hue.lerp(russet*(.82+.23*sin(2.*field)),pigment*.928)
        hue=hue.lerp(cream,.68*smooth((t-.991)*118))
        hue*=.94+.12*sin(2*ridge)+.093*sin(ridge+.9*a)+.069*speck
        return p,hue
    shell.patch(891,108,whorl,wrap=True)
    lip=[whorl(1.,i/68.)[0] for i in range(69)]
    edge.tube(lip,.00031,cream*.84,10,False)
    a=whorl(.01,.5)[0]
    edge.ellipsoid(a,(.00057,.00055,.00056),amber,7,12)
    shell.finish(c,'壳 · 螺层和色带',S.layer('蜗牛壳 · 生长线',rough=.284,coat=.47,noise=1956.,
                               bump=.000022,variance=.55,stretch=(1.,1.,1.18)))
    edge.finish(c,'壳 · 口缘',S.layer('螺壳 · 厚唇',rough=.39,coat=.26))
    amber=rgb('635141')
    sand=rgb('9b8966')
    def skin(t,s):
        a=tau*s
        w=.00006+.00682*max(.00002,sin(pi*t**1.427))**.619
        w*=.76+.218*smooth(4*t)
        w+=.00185*exp(-((t-.891)/.087)**2)
        x=.047*t-.0232
        y=w*cos(a)*(.92+.05*sin(11*t)-.091*sin(a))-.0013*sin(t*8.)-.0018*smooth((t-.796)*5.)
        zbase=.00002+.0023*smooth((t-.87)*8.1)
        high=.00126+.00483*sin(2.87*t)**1.16+.00295*smooth((t-.61)*5.3)
        high+=.00125*exp(-((t-.909)/.068)**2)
        high*=.19+.81*smooth(9.4*t)
        z=zbase+high*(.67+.72*sin(a))+.00026*cos(8*a+.52*sin(42*t))*(.4+.6*t)
        if z<.00008:
            z=.00008
        tinge=amber.lerp(sand,.075+.68*(1.-sin(a))*.5)
        band=exp(-((sin(a)-.53)/.10)**2)
        return V((x,y,z)),tinge*(.78+.083*cos(141*t+2*sin(28*s))-.39*band+.18*cos(9*a+.47*cos(22*t)))
    flesh.patch(132,69,skin,wrap=True)
    # A mantle closes the aperture. The lower lip of the shell rests on it.
    def mantle(t,s):
        a=tau*s
        f=pi*(t-.5)
        d=cos(f)*(.98+.041*sin(9*a+4*f)+.031*cos(18*a-5*f))
        pt=mm(2.81+9.2*d*cos(a),-.28+6.46*d*sin(a),6.88+5.91*sin(f))
        return pt,amber*(.696+.18*sin(f)+.24*cos(21*a+7*f)**2)
    flesh.patch(35,92,mantle,wrap=True)
    detail=Random(272)
    for j in range(14):
        for i in range(57):
            t=.19+j*.039+detail.uniform(-.012,.012)
            s=.48+i*.0089+detail.uniform(-.002,.004)
            p,hue=mantle(t,s)
            r=detail.uniform(.00016,.00037)
            grains.ellipsoid(p,(r*1.31,r*.83,r*.97),hue*detail.uniform(.92,1.53),4,6)
    for sign in (-1,1):
        path=[]
        for j in range(91):
            t=j/90
            pt=skin(t,.5 if sign<0 else 0.)[0]
            pt.z=.000357+.000096*(sin(137*t)**2)+.00021*smooth(t-.78)
            pt.y=skin(t,.58 if sign<0 else .92)[0].y+sign*.000347
            path.append(pt)
        flesh.tube(path,[.000075+.00041*sin(pi*(i/90))**.4 for i in range(91)],sand*.88,7)
    for j in range(34):
        for i in range(54):
            t=.037+.0176*(i+rng.uniform(-.181,.16)+.5*(j%2))
            s=-.102+.0207*(j+rng.uniform(-.32,.37))+.029*cos(14*t+j*.14)
            p,tint=skin(t,s)
            radius=rng.uniform(.00023,.000431)*(.47+.46*smooth(t*5))
            grains.ellipsoid(p,(radius*1.57,radius*.87,radius*.84),tint*rng.uniform(.93,1.68),5,7)
    head=empty(c,'蜗牛 · 触角根',mm(19.24,-2.13,6.84),size=.004)
    arms=Mesh()
    for sign in (-1,1):
        root=mm(.33,sign*1.54,.98)
        p=root+mm(2.26,sign*4.87,4.7)
        d=root+mm(5.31-sign*.63,sign*6.53,8.74+sign*1.21)
        path=[bez(root,p,d,i/16.) for i in range(17)]
        arms.tube(path,[.00039+.00079*(1.-i/16.)**3 for i in range(17)],
                  [amber.lerp(rgb('634833'),i/16.) for i in range(17)],10)
        arms.ellipsoid(d,(.00079,.00075,.00093),rgb('53351e'),10,13)
        eyes.ellipsoid(d+mm(.34,sign*.11,.42),(.00047,.00045,.00053),rgb('1e1711'),10,14)
        root=mm(1.29,sign*1.25,-1.63)
        tip=mm(8.27,sign*4.68,-3.44+sign*.42)
        arms.tube([root,root.lerp(tip,.48)+Z*.00073,tip],[.00071,.0005,.00029],amber,9)
        arms.ellipsoid(tip,(.00039,.00039,.00045),amber,8,11)
    wet=S.layer('蜗牛 · 湿润软体',rough=.311,ior=1.379,trans=.24,noise=3223,bump=.000111,variance=.91,coat=.55)
    flesh.finish(c,'腹足与外套膜',wet)
    grains.finish(c,'背部 · 软粒',wet)
    arms.finish(c,'两对触角',wet,head)
    eyes.finish(c,'感光眼点',S.cornea(),head)
    keys(head,'rotation_euler',2,[(0,.15),(16,.021),(43,-.139),(72,0),(106,.203),(143,.15)])
    keys(head,'rotation_euler',1,[(0,-.053),(39,.22),(72,0),(93,-.081),(143,-.053)])
    return asset(c,'林下蜗牛形态习作。腹足贴地，眼柄、下触角、壳口和螺层可单独检查。',['小动物','蜗牛'])


def cushion(lib,seed=67):
    c=collection(lib,'苔藓 · 蒴柄',4)
    rng=Random(seed)
    stem,leaves,spore=Mesh(),Mesh(),Mesh()
    deep=rgb('354a0d')
    pale=rgb('a7b434')
    for i in range(275):
        u=az(GOLD*i)
        root=u*.039*sqrt(i/275)-Z*.0014
        h=rng.uniform(.0032,.0113)*(1.18-.56*i/275)
        color=deep.lerp(pale,rng.uniform(.09,.84))
        top=root+Z*h+u*.0013
        stem.tube([root,top],[.00027,.000156],deep,4,False)
        for j in range(14):
            a=az(j*GOLD+i*.54)
            w=Z.cross(a)
            p=root.lerp(top,.11+.058*j)
            d=p+Z*.0021+a*.00171
            q=p.lerp(d,.5)+a*.00023
            b=len(leaves.v)
            for pt,k in [(p,.32),(q-w*.00041,.88),(q+Z*.00015,1.2),(q+w*.00047,.86),(d,1.069)]:
                leaves.point(pt,color*k)
            leaves.faces.extend([(b,b+1,b+2),(b,b+2,b+3),(b+1,b+4,b+2),(b+2,b+4,b+3)])
        if rng.random()<.109:
            end=top+Z*rng.uniform(.009,.019)+u*.0016
            apex=end+Z*.0016+u*.0019
            spore.tube([top,top.lerp(end,.52)+X*.0013,end,apex],
                       [.000087,.000082,.000067,.000116],rgb('873d12'),5)
            spore.ellipsoid(apex,(.00052,.00051,.00123),rgb('ce8934'),7,11,frame(apex-end))
    stem.finish(c,'苔 · 茎',S.stem())
    leaves.finish(c,'苔 · 叶丛',S.leaf())
    spore.finish(c,'苔 · 蒴柄和孢蒴',S.pollen())
    return asset(c,'苔面微景，包含叶丛和抬起的孢蒴。原点在基面。',['苔藓','草本'])


def install(s,lib,cameras):
    c=collection(s,'10  微观 · 苔石',4)
    rng=Random(541)
    center=V((.976,-3.83,.073))
    pt=center+Z*.218
    stone,dew,litter=Mesh(),Mesh(),Mesh()
    def surface(x,y,z):
        r2=x*x+y*y
        delta=smooth((r2-.108)*3.1)
        wav=.026*cos(9*x+3*y)+.018*sin(14*y+1.4*x)
        hz=min(.218,.369*z)+delta*wav
        return center+V((.346*x+.01*sin(4*y),.304*y,hz))
    def tone(x,y,z):
        return rgb('6a6450').lerp(rgb('38432c'),.54+.31*sin(8*x+9.*sin(7*y)))
    stone.ellipsoid(center,(1.,1.,1.),tone,56,156,point=surface)
    stone.finish(c,'湿石 · 苔面',S.layer('湿石',rough=.51,noise=129.,detail=6.,bump=.0016,
                                        strength=.53,variance=1.,coat=.16))
    animal=snail(lib)
    moss=cushion(lib)
    instance(c,animal,'水岸蜗牛',pt)
    for i in range(18):
        a=i*GOLD+.32
        pos=pt+az(a)*rng.uniform(.052,.102)
        if pos.y<pt.y-.03:
            continue
        instance(c,moss,'湿苔',pos,rng.uniform(.49,.989),rng.uniform(0,tau))
    for x,y,r in [(-.048,-.004,.47),(-.023,.024,.36),(.051,.017,.307),
                  (.051,-.006,.18),(-.037,-.014,.30),(.008,.018,.34)]:
        instance(c,moss,'朔苔',pt+V((x,y,0)),r,rng.uniform(0,tau))
    # Keep the two eyestalks clear of seed capsules in the foreground.
    import numpy as np
    caps=next(o for o in moss.objects if o.name.startswith('苔 · 蒴柄'))
    verts=np.empty((len(caps.data.vertices),3),dtype='f')
    caps.data.vertices.foreach_get('co',verts.ravel())
    for ob in c.objects:
        if ob.instance_collection!=moss:
            continue
        mat=np.array(ob.matrix_basis)
        pts=verts@mat[:3,:3].T+mat[:3,3]-np.asarray(pt)
        x,y,z=pts.T
        focus=(y<-.002)&(z>.002)&(x+.43*y>.010)&(x+.43*y<.036)
        if focus.any():
            ob.location.x+=.038-float(np.min((x+.43*y)[focus]))
    for i in range(223):
        x,y=rng.uniform(-.046,.046),rng.uniform(-.029,.039)
        p=pt+V((x,y,0))
        if abs(x)<.021 and abs(y)<.007:
            continue
        if i%6:
            r=.00004+.000486*rng.random()**2.4
            litter.ellipsoid(p,(r*1.16,r*.79,r*.58),rgb('673e1c').lerp(rgb('b78d57'),rng.random()),5,7)
        else:
            r=rng.uniform(.00021,.00125)
            dew.ellipsoid(p+Z*.15*r,(r,r*.96,r*.77),rgb('f6fcff'),7,13)
    dew.finish(c,'水珠 · 雨后',S.dew())
    litter.finish(c,'沙砾 · 细壤',S.layer('苔面 · 砂',rough=.78))
    st.camera(cameras,'12 · 苔上',pt+V((.083,-.167,.054)),pt+V((.003,0,.0109)),
              87,22,pt+V((.012,-.009,.0091)))
    st.bounce(c,'微距 · 返光',pt+V((.073,-.106,.138)),pt,.149,.136)
