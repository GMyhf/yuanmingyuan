"""Garden willow grown in local metres. Trunk, branches, whips and leaves are
separate meshes. A small relative shape key deforms the two flexible parts
with the same field, keeping the bases at rest."""
from math import cos, sin, pi, tau, exp, sqrt
from random import Random
import numpy as np
from .mesh import (V, X, Y, Z, ORIGIN, GOLD, Mesh, rgb, az, frame, bez, cubic,
                   catmull, clamp, smooth, collection, empty, asset)
from . import surface as S


def flex(ob, weights, seed, *, strong=1., label='过水微风'):
    """weights are dimensionless attachment-distance factors, one per vertex."""
    count = len(ob.data.vertices)
    if count != len(weights):
        raise ValueError((ob.name,count,len(weights)))
    w = np.asarray(weights,dtype='f')*strong
    if not np.any(w):
        return
    xyz = np.empty((count,3),dtype='f')
    ob.data.vertices.foreach_get('co',xyz.ravel())
    ob.shape_key_add(name='原形',from_mix=False)
    for shift in (0,1):
        key = ob.shape_key_add(name=label+(' · 横' if not shift else ' · 回'),from_mix=False)
        x,y,z = xyz.T
        phase = seed*.119 + shift*1.32
        p = .69*x+.91*y+.36*z+phase
        q = .74*x-.39*y+.83*z+phase*1.12
        offset = xyz.copy()
        offset[:,0] += w*(.83+.34*np.cos(p)+.13*np.sin(3*q))
        offset[:,1] += w*(.19+.34*np.sin(q)-.17*np.cos(2*p))
        offset[:,2] += w*(.15+.16*np.sin(1.5*p))
        key.data.foreach_set('co',offset.ravel())
        key.slider_min = -1.
        for f in [0,16,26,39,51,66,72,77,89,105,122,133,143]:
            k = f*pi/143.
            key.value = .35*sin(k*4.0+phase) + .136*sin(k*8.-phase*2) + .123*cos(k*6+phase)
            key.keyframe_insert(data_path='value',frame=f,group=label)
    ob.data.shape_keys.name = ob.name+' · 风'


def whip(wood, leaves, ww, lw, origin, direction, length, rng, color, thick=1., count=1.):
    angle = rng.uniform(-1.3,1.3)
    side = Z.cross(direction)
    swing = side*angle*.19
    down = length
    end = origin + direction*rng.uniform(.09,.48) + (swing + X*.13)*length - Z*down
    p = origin + direction*rng.uniform(.13,.38) + side*.048 + Z*length*rng.uniform(.02,.26)
    q = end + Z*length*rng.uniform(.18,.58)-swing - X*.14
    phase = rng.uniform(0,tau)
    def center(t):
        return cubic(origin,p,q,end,t)+side*(.021*sin(t*10+phase)*t)
    seg = max(7,int(length*6.3))
    tint = rgb('8e9042').lerp(rgb('68583a'),rng.random()*.74)
    pts = [center(i/seg) for i in range(seg+1)]
    wood.tube(pts,[thick*(.0035*(1.-i/seg)**1.6+.00075) for i in range(seg+1)],
              tint,4,False)
    scale = min(length,2.86)*.073
    for i in range(seg+1):
        ww.extend([scale*(i/seg)**1.65]*4)
    n = max(6,int(length*rng.uniform(19.,28.)*count))
    for j in range(n):
        t = min(.997,(j+rng.uniform(.66,1.19))/n)
        pt = center(t)
        length_leaf = rng.uniform(.105,.174)*(1.19-.34*t)
        width = length_leaf*rng.uniform(.085,.131)
        rad = az(phase+GOLD*j+rng.uniform(-.33,.33))
        d = (rad*rng.uniform(.31,1.15)+X*.18-Z*rng.uniform(.29,1.04)).normalized()
        right = Z.cross(d).normalized()
        normal = d.cross(right)
        twist = rng.uniform(-.76,.64)
        wide = right*cos(twist)+normal*sin(twist)
        tip = pt+d*length_leaf
        ctrl = pt + d*(length_leaf*.57) + Z*rng.uniform(.007,.041) + wide*rng.uniform(-.013,.017)
        leaf = color.lerp(rgb('a6b152'),smooth(t-.35)*rng.uniform(.21,.85))
        leaf *= rng.uniform(.58,1.26)
        if rng.random() < .05:
            leaf = leaf.lerp(rgb('9f882f'),.57)
        first = len(leaves.v)
        # Folded lanceolate cross section and a fine point. One part per branch for editing.
        for k,s in enumerate((0.,.29,.63,1.)):
            span = width*(.024,.94,.72,.007)[k]
            pos = bez(pt,ctrl,tip,s)
            v = wide+normal*((s-.5)*.63)
            center_id = len(leaves.v)
            leaves.point(pos-v*span,leaf*.86)
            leaves.point(pos+normal*span*.32,leaf*1.24)
            leaves.point(pos+v*span,leaf*.93)
            if k:
                leaves.bridge(center_id-3,3,False)
        lw.extend([scale*t**1.65]*(len(leaves.v)-first))


def willow(lib, name, *, seed=142, young=False, animated=True):
    rng=Random(seed)
    c=collection(lib,name,4)
    trunk, branches, twigs = Mesh(), Mesh(), Mesh()
    old = rgb('453525')
    tree = rgb('594839') if not young else rgb('726248')
    def bark(i,j,t,a):
        # Longitudinal bands twisted together, deep fissures and raised irregular scales.
        b = a+.12*sin(5*t+seed)+.028*sin(18*t+2*a)
        big = .082*sin(5*b+3*t)+.063*cos(8*b-2*t)+.044*cos(13*b+sin(4*t))
        v = .5+.5*sin(23*b-.34*sin(4*b+8*t)+.8*t)
        furrow = v**6
        cambium = .008*sin(65*b+6*t)+.013*sin(36*a+13*t)
        return (1+big+cambium-.058*furrow,
                .99-.49*furrow+.15*cos(13*b)+.13*sin(16*b+3*t))
    pts = [V(p) for p in [(.035,.035,-.22),(0,0,.12),(.19,.062,.76),(.31,.032,1.54),
                          (.25,-.089,2.15),(.47,-.136,2.73),(.51,.06,3.42),(.35,.26,3.83)]]
    if young:
        pts = [V((p.x*.41,p.y*.49,p.z)) for p in pts]
    trunk_path = catmull(pts,8)
    base = .195 if young else .374
    trunk.tube(trunk_path,[base*(.98-.62*(i/56)**1.3+.43*exp(-i/7.)) for i in range(57)],
               [tree*(.74+.29*(i/56)**.45) for i in range(57)],95,True,groove=bark)
    for j in range(9):
        u = az(GOLD*j+rng.uniform(-.15,.15))
        reach = rng.uniform(.67,1.67)*(.51 if young else 1.)
        radius = base*rng.uniform(.27,.52)
        root = [trunk_path[rng.randrange(9,16)]*.94 + u*(base*.6),
                u*base*1.31 + Z*rng.uniform(.095,.29),
                u*(reach*.81) + Z*rng.uniform(-.028,.077)+Z.cross(u)*rng.uniform(-.25,.22),
                u*reach-Z*.18]
        trunk.tube(catmull(root,5),[radius*(1.19-.95*i/15.) for i in range(16)],
                   old*rng.uniform(.71,1.12),25,groove=bark)
    base_count = 5 if young else 7
    branch_tips = []
    for j in range(base_count):
        b = j/(base_count-1)
        axis = j*GOLD+.43+rng.uniform(-.31,.21)
        u,side = az(axis),az(axis+pi*.5)
        pos = trunk_path[round(22+b*34)]
        stretch = (1.83+rng.uniform(-.24,.68))*(1.-.32*b)
        height = rng.uniform(2.06,3.33) + b*1.40
        turn = rng.uniform(-1.,1.)
        elbow = (pos+u*(stretch*.32)+side*.13+Z*height*.27)
        shoulder = pos+u*stretch*.66+side*turn*.27+Z*height*.58
        wrist = pos+u*stretch+side*turn*.63+Z*height*.94
        end = pos+u*stretch*1.3+side*turn+Z*height
        main = catmull([pos,elbow,shoulder,wrist,end],6)
        r = base*rng.uniform(.36,.56)*(1.-b*.34)
        branches.tube(main,[r*(1-i/25.)**1.02+.006 for i in range(25)],tree*rng.uniform(.76,1.23),
                      32,True,groove=bark)
        if not young:
            split=main[rng.randint(4,11)]
            stub=split+side*rng.choice([-1,1])*.29+Z*.35
            branches.tube([split,split.lerp(stub,.7)+u*.065,stub],
                          [r*.77,r*.42,r*.32],old,17,True,groove=bark)
        # Each limb fans out and bears several sub-branches at staggered heights.
        for k in range(7 if not young else 5):
            count = 7 if not young else 5
            frac = k/count
            root_index=min(23,round(6+frac*18+rng.uniform(-1.5,1.5)))
            root=main[root_index]
            yaw = (-1)**k*rng.uniform(.49,1.53)*(1.-.45*frac)
            direction = az(axis+yaw)
            lateral = Z.cross(direction)
            length = rng.uniform(.98,1.92)*(.84 if young else 1.)
            dz = rng.uniform(.47,1.69)*(1.21-.4*frac)
            tip = root+direction*length+Z*dz
            knot = root + direction*.31*length+Z*.65*dz+lateral*rng.uniform(-.28,.23)
            bend = root.lerp(tip,.68)+Z*.31 + lateral*rng.uniform(-.19,.29)
            path=catmull([root,knot,bend,tip],4)
            start = radius2 = r*rng.uniform(.264,.441)*(1.-.65*frac)
            branches.tube(path,[radius2*(1-i/13)**1.17+.0033 for i in range(13)],tree,13)
            for m in range(5):
                orig=path[min(12,4+m*2)]
                direct=az(axis+yaw+rng.uniform(-1.22,1.22))
                dist=rng.uniform(.39,.96)
                bot=orig+direct*dist+Z*rng.uniform(-.15,.35)
                curl=orig+direct*.42*dist+Z*rng.uniform(.15,.49)
                short = [bez(orig,curl,bot,i/6.) for i in range(7)]
                twigs.tube(short,[.012,.010,.0073,.0068,.0049,.0039,.0021],tree,6)
                branch_tips.append((short,direct))
    trunk.finish(c,'柳 · 老干与盘根',S.bark())
    branches.finish(c,'柳 · 主杈与断枝',S.bark())
    twigs.finish(c,'柳 · 小枝',S.bark())
    wood, leaves, ww, lw = Mesh(),Mesh(),[],[]
    twigmat = S.layer('柳条 · 青皮',rough=.61,trans=.17)
    leafmat = S.layer('柳叶 · 银背',rough=.53,trans=.37,ior=1.34)
    for i,(path,axis) in enumerate(branch_tips):
        tone = rgb('3b572c').lerp(rgb('748135'),rng.uniform(.05,.91))
        tone *= rng.uniform(.63,1.13)
        if i%6==2:
            tone=tone.lerp(rgb('93a36c'),.46)
        for j in range(11 if not young else 8):
            f = (j+.45)/(11 if not young else 8)
            sample = (f*5.65+.26)
            index = min(5,int(sample))
            p = path[index].lerp(path[index+1],sample-index)
            direction=(axis+Z.cross(axis)*rng.uniform(-.99,1.08)).normalized()
            limit = min(4.1,max(p.z*.76,1.03))
            length = rng.uniform(.76,limit)*(.38+.77*f)
            if j>=6 and rng.random()<.27:
                length = min(p.z-.46,length*1.62)
            length = min(p.z-.3,length)
            whip(wood,leaves,ww,lw,p,direction,length,rng,tone,count=.85 if young else 1.)
        if i%42==41 or i+1==len(branch_tips):
            part = i//42+1
            stems=wood.finish(c,f'柳 · 细条 {part:02d}',twigmat)
            blades=leaves.finish(c,f'柳 · 披针叶 {part:02d}',leafmat)
            if animated:
                flex(stems,ww,seed)
                flex(blades,lw,seed)
            ww.clear()
            lw.clear()
    asset(c,'自然分叉的水岸垂柳。按主枝分组，风只作用于末梢，原点在根颈。',['垂柳','乔木'])
    return c


def shade_tree(lib, name, *, seed=190, high=False):
    """A broadleaf deciduous tree for backlighting and the far bank."""
    c=collection(lib,name,4)
    rng=Random(seed)
    bark,wood,leaves=Mesh(),Mesh(),Mesh()
    base=rgb('574435').lerp(rgb('645541'),rng.random())
    tone=rgb('405921') if high else rgb('465932')
    light=rgb('a0a546') if high else rgb('719043')
    def grooves(i,j,t,a):
        v=.5+.5*sin(22*a+.72*sin(t*6+a*4))
        return 1.+.063*cos(5*a+t*2.)-.041*v**6,.83+.3*v-.13*sin(7*a)
    def limb(p,q,r,d,e,n=9,sides=8):
        path=[bez(p,q,r,i/n) for i in range(n+1)]
        wood.tube(path,[d*(1-i/n)+e*i/n for i in range(n+1)],base*rng.uniform(.72,1.11),
                  sides,False,groove=grooves if sides>20 else None)
        return path
    foot=V((0,0,-.21))
    direction=az(rng.uniform(0,tau))
    top = direction*.48+Z*(5.94 if high else 4.74)
    trunk=limb(foot,Z*1.47-direction*.29,top,.286,.078,18,47)
    for j in range(7):
        u=az(j*GOLD+rng.uniform(-.23,.27))
        limb(trunk[rng.randint(1,4)],u*.29+Z*.14,u*rng.uniform(.47,1.23)-Z*.09,.164,.044,6,11)
    def spray(start,way,d,leaf_color):
        side=Z.cross(way).normalized()
        end=start+way*d+Z*rng.uniform(-.05,.105)
        ctrl=start+way*d*.57+Z*.079
        limb(start,ctrl,end,.0057,.0011,3,4)
        count=10 if high else 13
        for j in range(count):
            t=(j+.73)/count
            root=bez(start,ctrl,end,t)
            axis=(way*rng.uniform(.16,.88)+side*((-1)**j)*rng.uniform(.26,1.29)+Z*rng.uniform(-1.19,.36)).normalized()
            w=axis.cross(way).normalized()
            normal=w.cross(axis)
            length=rng.uniform(.106,.228)
            width=rng.uniform(.21,.39)*length
            color=leaf_color*rng.uniform(.57,1.43)
            p=root+axis*(.48*length)+Z*.014
            i=leaves.point(root,color*.46)
            leaves.point(p-w*width,color*.9)
            leaves.point(p+normal*width*.29,color*1.21)
            leaves.point(p+w*width,color)
            leaves.point(root+axis*length-Z*rng.uniform(.018,.067),color*.84)
            leaves.faces.extend([(i,i+1,i+2),(i,i+2,i+3),(i+1,i+4,i+2),(i+2,i+4,i+3)])
    span=.91 if high else 1.28
    for j in range(9):
        a=GOLD*j + rng.uniform(-.26,.24)
        u=az(a)
        side=Z.cross(u)
        p=trunk[7+int(j*1.38)]
        rise=rng.uniform(1.36,3.49) if high else rng.uniform(.86,2.2)
        reach=rng.uniform(.94,2.26)*(1.17-j*.068)*span
        q=p+u*reach+Z*rise+side*rng.uniform(-.62,.62)
        path=limb(p,p.lerp(q,.41)+side*rng.uniform(-.44,.44)-u*.34,q,
                  rng.uniform(.11,.169),.018,8,18)
        for k in range(6):
            u2=az(a+(-1)**k*rng.uniform(.35,1.67))
            p2=path[3+k]
            q2=p2+u2*rng.uniform(.47,1.39)*span+Z*rng.uniform(.31,1.52)
            b=limb(p2,p2.lerp(q2,.57)+side*rng.uniform(-.26,.25),q2,.047,.008,6,8)
            for m in range(5):
                p3=b[m+2]
                u3=az(m*GOLD+a+k*.18)
                q3=p3+u3*rng.uniform(.31,.86)+Z*rng.uniform(-.47,.97)
                d=limb(p3,p3.lerp(q3,.47)+Z*.16,q3,.015,.0037,5,6)
                color=tone.lerp(light,clamp(.12+.61*rng.random()+.29*(q3.z/7.-.7)))
                for ix in range(4):
                    u4=(az(ix*GOLD+k-m+j)+Z*rng.uniform(-.67,1.17)).normalized()
                    t=d[2+ix]
                    pt=t+u4*rng.uniform(.27,.66)
                    limb(t,t.lerp(pt,.5)+Z*.088,pt,.0074,.0033,3,4)
                    for h in (-1,1):
                        way=(u4+Z.cross(u4)*h*rng.uniform(.79,1.26)+Z*rng.uniform(-.71,.73)).normalized()
                        spray(pt,way,rng.uniform(.28,.89),color)
    wood.finish(c,'乔木 · 分杈',S.bark())
    leaves.finish(c,'乔木 · 簇生叶',S.layer('阔叶 · 林缘',rough=.55,trans=.25))
    asset(c,'远岸乔木，使用分杈小枝和独立折叶构成树冠。',['乔木','阔叶'])
    return c
