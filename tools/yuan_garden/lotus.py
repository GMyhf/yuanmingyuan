"""Summer lotus: unrolled corolla, cone, stamens, peltate leaves and pods."""
from random import Random
from math import sin, cos, tau, pi, sqrt, exp
from .mesh import (V, X, Y, Z, GOLD, Mesh, rgb, az, frame, bez, cubic,
                   clamp, smooth, collection, empty, asset)
from . import surface as S


def peduncle(mesh, height, lean, radius, tint, rng, spikes=True):
    tip = Z * height + lean
    bend = az(rng.random() * tau) * (.035 * height)
    low = -Z * .185 - lean * .17
    a, b = low + (tip - low) * .45 + bend, tip - Z * height * .26
    pts = [cubic(low, a, b, tip, i/21.) for i in range(22)]
    mesh.tube(pts, [radius*(1.19 - .32*i/21 + .19*(i/21)**18) for i in range(22)],
              [tint * (.54 + .46*i/21.) for i in range(22)], 13)
    if spikes:
        for i in range(int(height * 176)):
            t = rng.uniform(.24, .99)
            p = cubic(low, a, b, tip, t)
            n = az(i*GOLD + rng.uniform(-.5,.5))
            root = p + n*(radius*(1.17 - .32*t))
            mesh.tube([root, root + n*rng.uniform(.0003,.00115) - .00046*Z],
                      [.00049, .000055], tint*.43, 4, False)
    return tip


def flower(parent, name, *, seed, h=.66, lean=(.04,.01,0.), tilt=(.14,-.215,1.),
           stage='bloom', white=False, featured=True):
    """The root stays on the waterline. The flower head and petals have local origins."""
    rng = Random(seed)
    c = collection(parent, name, 2)
    stalk, petals, lines, drops = Mesh(), Mesh(), Mesh(), Mesh()
    stem_tint = rgb('839141')
    tip = peduncle(stalk, h, V(lean), .0046, stem_tint, rng, featured)
    stalk.finish(c, '荷梗 · 倒刺', S.stem())
    head = empty(c, name + ' · 花托', tip, size=.018)
    head.rotation_euler = V(tilt).normalized().to_track_quat('Z','Y').to_euler()
    ivory = rgb('fff3ca')
    rosé = rgb('fff0eb') if not white else rgb('fffce8')
    fuchsia = rgb('bf1d50') if not white else rgb('edd2ba')
    warm = rgb('fa92b7') if not white else rgb('ffeddb')
    olive, base = rgb('849244'), rgb('e4d371')
    bud = stage == 'bud'
    young = stage == 'cup'
    # count, extension, height, half width, base radius, touchdown, pigment
    if bud:
        tiers = [(5,.004,.077,.024,.006,-.003,1.), (5,.003,.083,.022,.005,.000,.7),
                 (5,.001,.084,.019,.004,.002,.4)]
    elif young:
        tiers = [(5,.060,.042,.031,.007,-.004,1.),(7,.055,.072,.032,.009,-.002,.72),
                 (7,.047,.083,.030,.010,.001,.64),(6,.032,.082,.029,.012,.004,.61),
                 (5,.018,.076,.026,.016,.006,.55)]
    else:
        tiers = [(4,.072,-.006,.021,.006,-.004,1.), (6,.094,.024,.030,.008,-.002,.94),
                 (6,.086,.051,.032,.010,.001,.69), (5,.06,.065,.029,.012,.004,.69),
                 (4,.038,.062,.024,.015,.008,.59)]
    if stage == 'pod':
        tiers = []
    for k, (count, reach, rise, width, root, foot, color) in enumerate(tiers):
        for j in range(count):
            u = az(j*tau/count + k*2.74 + seed*.137 + rng.uniform(-.088,.088))
            v = Z.cross(u)
            r = reach * rng.uniform(.91,1.07)
            z = rise + rng.uniform(-.003,.002) * (1 if bud else 3.2)
            w = width*rng.uniform(.91,1.13)
            sweep = rng.uniform(-.003,.004) * (1. if bud else 3.)
            curl = rng.uniform(.001,.0035) if bud else rng.uniform(-.005,.011)
            roll = rng.uniform(.002,.004) if bud else rng.uniform(.002,.006)
            red = rng.uniform(.45,1.) * color
            # Profile follows a flared cup. The outer petals turn down at the tip.
            p = V((root,0,foot))
            q = V((root + (.030 if bud else .018-k*.001),sweep*.18,foot+(.011 if bud else .001+k*.004)))
            mid = (.020 if bud else r*.63)+root + (.011 if k>1 else 0.)
            end = .001*rng.uniform(.25,1.25) if bud else root + r
            b = V((mid,sweep*.71,z*.80 + (.002 if bud else .005+curl*.65)))
            d = V((end,sweep*(.2 if bud else 1),z))
            if bud:
                b.x = .019 - k*.003
                q.x -= k*.003
            def surf(t, x):
                s = x*2.-1.
                m = cubic(p,q,b,d,t)
                tangent = (q-p)*((1-t)**2)+(b-q)*(2*(1-t)*t)+(d-b)*(t*t)
                tangent.normalize()
                bell = max(.004, sin(pi*t)) ** (.77-.19*t)
                span = w*bell*(.72+.53*t)
                edge = span * (.25 + .07*t) * s*s
                edge += (s*roll + s**4*.0010*sin(3.2*pi*t+2*s+j))*bell
                edge += .000112*sin(38*s+3*t+j)*bell
                if k==0:
                    edge -= .002*s*s * bell
                cross = span*s
                if not bud:
                    # Follow an annulus, twisting the advancing edge above its neighbouring petal.
                    max_angle = 1.16*pi/count
                    ang = clamp(cross/max(m.x,.001),-max_angle,max_angle)
                    ang = ang*(.96+.04*abs(s))
                    rnd = (m.x-tangent.z*edge*.66)
                    pt = (u * (rnd*cos(ang)) + v * (m.y + rnd*sin(ang)) +
                          Z * (m.z+tangent.x*edge*.83))
                else:
                    # Every bract follows a common, closed spindle. A small radial
                    # overlap lets the bracts shingle without coplanar intersections.
                    height = (foot + (z-foot)*t)
                    n = clamp((height+.004)/.093)
                    r0 = .0229*max(.0001,sin(pi*n))**.79*(1.33-.76*n)
                    angle = s * (.83+.04*sin(pi*t))*(1.-.94*t**7) + .16*t
                    skin = r0*(1.19-.099*k+.054*s+.026*cos(2.83*s))
                    skin += bell*.000089*sin(19*s+2*t+j)
                    pt = u*(skin*cos(angle))+v*(skin*sin(angle))+Z*height
                return pt
            def pigment(t,x):
                s = 2*x-1
                lower = olive if k==0 else base
                tint = lower.lerp(ivory, smooth((t-.01)*2.23))
                tint = tint.lerp(rosé, smooth((t-.14)*2.4))
                stripe = sin(75*x + 2*t + j) * .026 + .021*sin(93*x - 2*t - 5*j)
                blush = clamp(t**(3.05 if k else 2.4) + stripe + .14*s**6)
                tint = tint.lerp(warm,clamp(blush * (1.68 if bud else 1.11)))
                tint = tint.lerp(fuchsia,clamp((t**5+.07*s**4+stripe)*red*1.31))
                if k==0:
                    tint = tint.lerp(olive, .6*(1-t)**1.32 + .21*abs(s)**5*(1-t))
                return tint*(.95+.04*cos(10*s+2*t))
            petals.patch((65 if bud else 32) if featured else 16, 32 if featured else 12,
                         lambda t,x:(surf(t,x),pigment(t,x)), flip=True)
            if not featured:
                continue
            for m in range(11):
                x = .062 + m*.0875 + rng.uniform(-.012,.012)
                end = rng.uniform(.66,.992)
                seq = [.09 + (end-.09)*i/11. for i in range(12)]
                tones = [pigment(t,x).lerp(fuchsia,.10+t*.19)*.95 for t in seq]
                pts = [surf(t,x+.006*sin(8*t+m)) for t in seq]
                lines.tube(pts,[.000105*(1.-t*.63) for t in seq],tones,3,False)
            if k in (1,2,3) and rng.random()<.42 and not bud:
                for _ in range(rng.randint(1,4)):
                    x,t = rng.uniform(.12,.83), rng.uniform(.48,.89)
                    pt = surf(t,x)
                    n = (surf(t+.01,x)-pt).cross(surf(t,x+.01)-pt).normalized()
                    a = rng.uniform(.00042,.00155)
                    drops.ellipsoid(pt+n*a*.26,(a,a,.87*a),rgb('f5fdff'),7,12,frame(n))
    if bud:
        def core(t,x):
            n = .0002 + t*.9996
            rad = .0229*max(.0001,sin(pi*n))**.79*(1.33-.76*n)
            return az(x*tau)*(.934*rad) + Z*(n*.093-.004), ivory.lerp(warm,n**1.2).lerp(fuchsia,n**5*.62)
        petals.patch(62,56,core,wrap=True)
    petals.finish(c, '荷瓣 · 分层舒卷', S.petal(), head)
    lines.finish(c, '荷瓣 · 纵脉', S.petal(), head)
    drops.finish(c, '花瓣凝露', S.dew(), head)
    if not bud:
        receptacle(c, head, rng, stage=='pod', featured)
    asset(c, '莲属观赏荷的艺术模型，可单独选择梗、花托、花瓣及花丝。原点位于水面。',
          ['荷花',stage])
    return c


def receptacle(c, head, rng, mature, fine):
    disk, filaments, pollen = Mesh(), Mesh(), Mesh()
    size = 1.86 if mature else 1.
    pale, gold = (rgb('a5ad56'),rgb('727532')) if mature else (rgb('ffda47'),rgb('e4991b'))
    rim = .0145*size
    h = .031*size
    disk.tube([Z*t*h for t in (-.03,.13,.41,.81,.972,1.,1.016)],
              [v*size for v in (.0046,.006,.0084,.0128,.0147,.0145,.0115)],
              [rgb('a2a233'),gold*.8,gold*.95,pale*.9,pale,pale,pale],38)
    for i in range(19):
        scale = size*rng.uniform(.82,1.14)
        p = az(GOLD*i)*(.81*rim*sqrt(i/19.)) + Z*h*1.018
        disk.ellipsoid(p,(.002*scale,.00195*scale,.00056*scale),gold*.69,5,9)
        disk.ellipsoid(p+Z*.00043*scale,(.0014*scale,.0013*scale,.0007*scale),
                       rgb('90972d') if not mature else rgb('485329'),5,9)
        disk.ellipsoid(p+Z*.0011*scale,(.00072*scale,.0007*scale,.0002*scale),
                       rgb('ffe64e') if not mature else rgb('473320'),4,8)
    n = 26 if mature else (174 if fine else 89)
    for i in range(n):
        u = az(i*GOLD)
        v = Z.cross(u)
        b = rng.random()
        p = u*(.0066+.004*b)*size + .0045*Z
        d = u*(.016+.012*b) + Z*(.033-.014*b+rng.uniform(-.003,.003))
        d += v*rng.uniform(-.0025,.003)
        q = u*(.007+.013*b)+Z*(.021-.006*b)
        if mature:
            d = p+u*rng.uniform(.004,.015)-Z*rng.uniform(.008,.024)
            q = p+u*.016
        pts = [bez(p,q,d,t/4.) for t in range(5)]
        filaments.tube(pts,[.0004,.00032,.00022,.00019,.00022],
                       rgb('836431') if mature else rgb('ffe488')*rng.uniform(.76,1.2),5)
        if mature:
            continue
        nrm = (d-q).normalized()
        pollen.ellipsoid(d,(.00065,.00047,.00245),rgb('ffb219')*rng.uniform(.74,1.15),
                         6,7,frame(nrm))
        pollen.ellipsoid(d+nrm*.00235,(.00063,.00058,.00095),rgb('ffefbe'),5,7)
    disk.finish(c,'莲房 · 柱头与种实',S.stem(),head)
    filaments.finish(c,'雄蕊 · 花丝', S.petal(), head)
    pollen.finish(c,'花药 · 着粉', S.pollen(), head)


def pad(parent, name, *, seed, floating=False, fine=True, pale=False):
    """Peltate blade, radial architecture with secondary veins, rolled margin."""
    rng = Random(seed)
    c = collection(parent, name, 4)
    stalk, blade, ribs, drops = Mesh(), Mesh(), Mesh(), Mesh()
    h = .015 if floating else .394
    peduncle(stalk, h, V((0,0,0)), .0041, rgb('667138'), rng, fine and not floating)
    stalk.finish(c, '叶梗', S.stem())
    head = empty(c, name + ' · 叶心', Z*h, size=.018)
    a0 = rng.uniform(0,tau)
    if not floating:
        head.rotation_euler = (rng.uniform(-.29,.25),rng.uniform(-.21,.29),a0)
    count = rng.randint(18,23)
    radius = .205 + rng.uniform(-.028,.018)
    tip = rng.uniform(.7,1.18)
    off = rng.random() * tau
    deep = rgb('325740') if not pale else rgb('5f7e42')
    edge = rgb('658649') if not pale else rgb('9d9f46')
    vein = rgb('93ac56')
    # All veins travel on the same parametric surface as the lamina.
    def form(t,a):
        w = a+off
        u = az(a)
        r = radius*t*(1+.081*cos(2*w)+.061*sin(5*a+off)+.025*cos(8*a+off)
                       +.013*sin(13*w)+t**8*.005*sin(49*a+off))
        line = a*count+.23*sin(5*t+a*2)*t
        fold = .82*cos(3*w)+.53*sin(6*w)+.33*sin(8*a+off)
        if floating:
            z = -.011*smooth(t*4)+.011*t**3
            z += .006*fold*t**2 + .0015*t*t*cos(line)
        else:
            z = .082*t**1.55-.024*t**5+.026*fold*t**2
            z += .0042*t*t*cos(line) + .006*t**5*sin(12*w+off)
        z += t**6*(.0025*sin(36*w)+.0014*sin(51*w))
        p = u*r + Z*(z*tip)
        return p
    def tint(t,a):
        w = a + off
        line = a*count+.23*sin(5*t+a*2)*t
        col = deep.lerp(edge,clamp(.12+.72*t + .12*cos(5*w)+.07*sin(13*a)))
        col = col.lerp(vein, .22*max(0,cos(line))**8+.65*exp(-120*t*t))
        col = col.lerp(rgb('b78f3e'),.39*t**28*(.6+.4*sin(8*w)))
        return col*(1+.07*cos(2*line)+.065*sin(5*t+6*a))
    def sample(t,x):
        t = .002+.998*t
        return form(t,x*tau),tint(t,x*tau)
    blade.patch(28 if fine else 14, count*(12 if fine else 5), sample, flip=True, wrap=True)
    blade.ellipsoid(Z*.001,(.009,.009,.0027),rgb('afbf55'),6,20)
    # Raised pale midribs, more pronounced on the underside.
    for j in range(count):
        a = j * tau/count
        def mid(t):
            return a - .23*sin(5*t+2*a)*t/count
        seq = [.016+.961*i/22 for i in range(23)]
        ribs.tube([form(t,mid(t))-Z*.00029 for t in seq],
                  [.00127*(1-t)**1.49+.00021 for t in seq],
                  [vein.lerp(tint(t,mid(t)),.31+.5*t) for t in seq], 5, False)
        if not fine:
            continue
        for i in range(9):
            t = .15+i*.079+rng.uniform(-.02,.02)
            for sign in [-1,1]:
                q = t+sign*.013
                end = min(.991,q+.14)
                path = [form(q+(end-q)*k/7, mid(q)+sign*pi/count*(k/7)**1.36)
                        for k in range(8)]
                ribs.tube(path, [.000287*(1-k/9) for k in range(8)],
                          vein.lerp(tint(t,a),.66),3,False)
    if fine:
        for j in range(22):
            t = rng.uniform(.1,.85)
            a = rng.uniform(0,tau)
            p = form(t,a)
            n = (form(t+.01,a)-p).cross(form(t,a+.01)-p).normalized()
            r = rng.uniform(.00075,.0035) * (1.+1.8*(j==0))
            drops.ellipsoid(p+n*r*.69,(r,r,r*.97),rgb('f4fcff'),8,13,frame(n))
    blade.finish(c,'荷叶 · 盾状褶边', S.leaf(),head)
    ribs.finish(c,'放射主脉与分叉', S.stem(),head)
    drops.finish(c,'叶面滚珠', S.dew(),head)
    asset(c, '随光转动的盾状莲叶，含叶脉和叶梗。原点位于水面。', ['荷叶'])
    return c
