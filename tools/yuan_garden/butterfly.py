"""Swallowtail-inspired study for the wildflower bank. Four articulated wings."""
from math import sin, cos, pi, tau, sqrt, exp
from random import Random
from .mesh import V, X, Y, Z, Mesh, rgb, az, GOLD, frame, clamp, smooth, bez, catmull, collection, empty, asset
from .insects import mm, MM, keys
from . import surface as S

VELVET=rgb('211e1c')
BLACK=rgb('100f0e')
CITRON=rgb('ffe38a')
YELLOW=rgb('edcb61')
BLUE=rgb('4791a3')
RUST=rgb('db5b17')


def panel(c,parent,sign,hind,rng):
    name=('后' if hind else '前')+('左' if sign>0 else '右')
    hinge=empty(c,name+'翅根',mm(-1.63 if hind else .21,sign*.98,1.15 if hind else 1.76),
                size=.002,parent=parent)
    hinge.rotation_euler.x=sign*(.371 if hind else .446)
    hinge.rotation_euler.y=.039 if not hind else -.068
    contour=([(-.9,4.),(-2.1,19.),(-6.,30.),(-11.1,35.),(-18.5,34.4),
              (-23.6,30.7),(-25.4,26.5),(-24.8,21.3),(-24.9,16.2),
              (-22.7,11.6),(-19.3,7.6),(-14.4,4.8),(-8.4,2.1),(-3.6,1.4)]
             if hind else [(2.1,1.7),(8.1,7.1),(13.24,14.28),(17.3,24.2),(20.,36.),
                            (20.31,41.89),(19.,42.93),(15.36,42.21),(10.78,40.83),
                            (6.1,39.4),(1.36,37.26),(-2.41,34.9),(-5.1,31.47),
                            (-6.5,26.3),(-7.42,20.4),(-6.7,14.2),(-4.2,6.31),(-1.81,2.1)])
    path=catmull([V((a,b,0.)) for a,b in contour],10)
    rays=([.075,.169,.222,.286,.343,.398,.467,.539,.602,.677,.764,.875,.956]
          if hind else [.047,.139,.214,.277,.361,.43,.489,.55,.604,.661,.72,.786,.884,.95])
    def shape(t,v):
        j=clamp(v,.0,.999999)*(len(path)-1)
        ix=int(j)
        p=path[ix].lerp(path[ix+1],j-ix)
        chord=1.
        if hind:
            # Scalloped edge. A separate narrow, spatulate projection near vein M3.
            chord+=.047*cos(v*15*tau)*smooth((v-.23)*13.)*smooth((.817-v)*11.)
        else:
            chord+=.012*cos(v*16.*tau)*smooth((v-.39)*16.)*smooth((.824-v)*14.)
        p*=chord
        p*=t
        p.x+=.45*sin(pi*t)*sin(4.7*v)
        p.y*=sign
        p.z=.53*sin(t*pi)+.14*sin(t*3.46+v*14.)+.063*sin(v*71+t*2.)*t
        p.z+=.59*(t**3)*sin(v*pi*2.-.37)
        return p*MM
    def coat(t,v):
        # Pale block between each pair of dark veins; hand-sized details shrink with the mesh.
        j=max(0,min(len(rays)-2,next((i-1 for i,a in enumerate(rays) if a>v),len(rays)-2)))
        u=clamp((v-rays[j])/(rays[j+1]-rays[j]))
        r=sin(pi*u)**.52
        dust=.014*sin(v*534+t*32)+.012*cos(257*t+48*v)
        m=t+dust
        dark=VELVET*(.84+.17*cos(v*42))
        light=CITRON.lerp(YELLOW,.25+.18*sin(t*19+v*16))
        if hind:
            # Cream basal fan, blue lunules, submarginal crescents and anal ocellus.
            max_t=.63+.058*sin(v*7*pi)+.079*r
            yellow=smooth((m-.12)*12.)*smooth((max_t-m)*38.)*smooth((r-.24)*8.)
            yellow*=smooth((v-.112)*22.)*smooth((.796-v)*27.)
            col=dark.lerp(light,yellow)
            spot=((m-.758-.062*r)/.047)**2+((u-.5)/.436)**2
            azure=smooth((1.23-spot)*1.87)*smooth((v-.246)*19.)*smooth((.754-v)*14.)
            col=col.lerp(BLUE*(.78+.24*sin(u*7)),azure)
            arc=1-smooth((abs(m-.92-.024*r)-.012)*36)
            col=col.lerp(light,arc*smooth((r-.57)*8.)*smooth((v-.18)*17)*smooth((.81-v)*17))
            eye=((t-.858)/.101)**2+((v-.720)/.044)**2
            col=col.lerp(BLACK,smooth((1.5-eye)*4.))
            col=col.lerp(RUST,smooth((1.01-eye)*8.))
            col=col.lerp(BLACK,smooth((.28-eye)*8.))
            return col
        maximum=.777-.054*cos(v*tau)+.047*r
        main=smooth((m-.183)*10.)*smooth((maximum-m)*33.)*smooth((r-.227)*10.)
        main*=smooth((v-.104)*8.)*smooth((.922-v)*17.)
        # Three tapering, dark costal bands.
        for index,center in enumerate([.216,.351,.494]):
            limit=.463+.072*index+.062*cos(m*17)
            main*=1.-smooth((limit-v)*16.)*smooth((.067-abs(m-center-.126*v))*51.)
        col=dark.lerp(light,main)
        bow=smooth((.066-abs(m-.894-.023*r))*37.)*smooth((r-.55)*7.)
        col=col.lerp(CITRON,bow*smooth((v-.333)*26)*smooth((.815-v)*22))
        if v<.328:
            col=col.lerp(BLACK,smooth((v-.202)*3)*.66)
        return col
    film,veins,tips=Mesh(),Mesh(),Mesh()
    def face(t,u):
        t=.028+t*.972
        return shape(t,u),coat(t,u)
    film.patch(83,184,face,flip=sign>0)
    for j,v in enumerate(rays):
        base=.084 if j%3==1 else .29
        ts=[base+(1.-base)*k/16. for k in range(17)]
        veins.tube([shape(t,v)+Z*.000024 for t in ts],
                   [(.068-.036*t)*MM for t in ts],BLACK,5,False)
    edge=[shape(1.,i/150) for i in range(151)]
    veins.tube(edge,.000069,VELVET,4,False)
    for i in range(117):
        t=.21+.61*rng.random()
        edge0=shape(.996,t)
        delta=(shape(1.,t)-shape(.97,t)).normalized()
        tips.tube([edge0,edge0+delta*rng.uniform(.00017,.00047)], [.000038,.000006],
                  YELLOW if i%6==0 else VELVET,3,False)
    if hind:
        p=shape(.954,.517)
        q=p+mm(-5.4,2.1*sign,-.56)
        end=p+mm(-10.,3.24*sign,.056)
        def tail(t,v):
            w=(.51+.47*sin(pi*t)+.52*cos(2*pi*t))*max(.03,(1.-t)**.24)
            return bez(p,q,end,t) + mm(.24,sign,0.)*((2*v-1)*w),BLACK.lerp(YELLOW,.56*abs(2*v-1)**7)
        film.patch(23,8,tail)
    film.finish(c,name+'翅 · 鳞粉',S.layer('凤蝶 · 鳞片',rough=.66,trans=.24,fibre=.046,
                                         noise=14900.,variance=.6,bump=.000024),hinge)
    veins.finish(c,name+'翅 · 脉',S.porcelain(),hinge)
    tips.finish(c,name+'翅 · 缘毛',S.layer('凤蝶 · 缘毛',rough=.8,fibre=.16),hinge)
    keys(hinge,'rotation_euler',0,[(0,.36*sign),(13,.17*sign),(23,.19*sign),
           (32,.79*sign),(36,.84*sign),(51,.045*sign),(72,0),(85,.066*sign),
           (94,.14*sign),(105,.09*sign),(122,.59*sign),(130,.58*sign),(143,.36*sign)])


def butterfly(parent,name,*,seed=63):
    c=collection(parent,name,3)
    rng=Random(seed)
    body=empty(c,'蝶 · 胸节',mm(0,0,4.86),size=.003)
    shell,hairs,eyes,limbs=Mesh(),Mesh(),Mesh(),Mesh()
    def tiger(x,y,z):
        return VELVET.lerp(CITRON,smooth((.22-abs(z-.35))*11.)*smooth((abs(y)-.16)*4.))
    shell.ellipsoid(mm(-.33,0,.26),(.0045,.0024,.00232),tiger,16,26)
    shell.ellipsoid(mm(3.9,0,.38),(.0023,.00246,.00202),VELVET,13,23)
    for i in range(9):
        p=mm(-4.23-1.55*i,0,.04+.021*i*i)
        d=.00203-.000107*i
        shell.ellipsoid(p,(.00166,d,d*.91),tiger,9,16)
    for i in range(795):
        a=i*GOLD
        z=rng.uniform(-.93,.99)
        n=az(a)*sqrt(1-z*z)+Z*z
        p=mm(-.33+4.5*n.x,2.4*n.y,.26+2.32*n.z)
        q=p+(n-X*.75)*rng.uniform(.083,.7)*MM
        hairs.tube([p,q],[.000032,.000004],tiger(n.x,n.y,n.z)*1.49,3,False)
    for sign in (-1,1):
        eyes.ellipsoid(mm(4.36,sign*1.81,.451),(.00156,.00127,.00153),rgb('221c17'),15,21)
        path=catmull([mm(4.34,sign*.75,1.61),mm(8.7,sign*2.39,4.56),
                      mm(13.2,sign*5.69,6.4),mm(15.5,sign*6.88,7.48)],7)
        limbs.tube(path,[.000152*(1-.33*i/21) for i in range(22)],VELVET,7)
        shell.ellipsoid(path[-1],(.00028,.00028,.00133),BLACK,9,10,frame(path[-1]-path[-2]))
        for i in range(3):
            root=mm(1.74-i*1.69,sign*1.04,-.37)
            knee=mm(3.76-2.92*i,sign*(2.78+i*.74),.29)
            toe=mm(5.93-4.81*i,sign*(2.6+i*.77),-4.82)
            ankle=mm(3.6-3.84*i,sign*(3.2+i*.89),-3.18)
            limbs.tube([root,knee,ankle,toe,toe+mm(.65,-sign*.054,.05)],
                       [.00027,.00021,.000126,.000092,.000035],VELVET,7)
        for hind in (True,False):
            panel(c,body,sign,hind,rng)
    tongue=[bez(mm(4.8,0,-.4),mm(10.64,0,-.6),mm(7.6,0,-5.),t/18.) for t in range(19)]
    limbs.tube(tongue,.00012,rgb('413028'),6)
    shell.finish(c,'蝶 · 头胸腹',S.porcelain(),body)
    eyes.finish(c,'蝶 · 复眼',S.layer('凤蝶 · 眼',rough=.29,noise=31000.,bump=.00002),body)
    hairs.finish(c,'蝶 · 胸毛',S.layer('凤蝶 · 绒毛',rough=.84,trans=.22),body)
    limbs.finish(c,'蝶 · 棒状触角、口器与足',S.porcelain(),body)
    asset(c,'黄黑凤蝶造型习作，前后翅分设转轴、尾突和缘毛。',['凤蝶','昆虫'])
    return c
