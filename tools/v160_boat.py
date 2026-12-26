"""V16.0 小船船壳：原来是搭接板、带铆钉的西式尖头小艇，换成中国内河平底小船的通行做法。
平底微弧，方头方尾、两端起翘，船板平接、缝里填油灰，舷上压一道粗木（大㯋），舱内有两道隔舱板，首尾铺舱面板；桐油本色。
记载只见园中大型御舟与“小棚子船”等船名，未见小船的船型、板缝和油色：本船为示意，**待核**。
坐标：x 朝船头，z=0 为水面；站位、桨桩和布棚的位置照旧（v140_rower 的 SEAT、THOLE、shed）。"""
import math
import numpy as np

YAW, TAIL, NOSE = -.078, -3.10, 2.92             # 中线略斜，与原船一致，布棚和站位不必动
MID = lambda x: .073 - .078 * (np.asarray(x, float) + .0)
DECK = .262                                      # 船尾舱面，等于船夫脚下


def lines(x):
    """各站的半宽（底、舷）与高（底、舷）。"""
    u = np.clip((np.asarray(x, float) - TAIL) / (NOSE - TAIL), 0, 1)
    top = np.interp(u, (0, .12, .32, .55, .78, .92, 1), (.50, .60, .675, .69, .61, .48, .39))
    low = top * np.interp(u, (0, .2, .5, .8, 1), (.86, .84, .83, .82, .84))
    keel = -.17 + .47 * np.clip((.20 - u) / .20, 0, 1) ** 1.9 + .56 * np.clip((u - .72) / .28, 0, 1) ** 1.8
    rail = .335 + .17 * np.clip((.30 - u) / .30, 0, 1) ** 1.8 + .27 * np.clip((u - .55) / .45, 0, 1) ** 1.9
    k = np.ones(7) / 7
    return top, low, keel, rail


def fair(v, n=9):
    """沿船长抹顺折线插值留下的硬弯。"""
    p = np.pad(v, n, mode='reflect', reflect_type='odd')
    for _ in range(3):
        p = np.convolve(p, np.ones(n) / n, 'same')
    return p[n:-n]


def section(xs):
    top, low, keel, rail = (fair(v) for v in lines(xs))
    return top, low, keel, rail


class Mesh:
    def __init__(self):
        self.v, self.f, self.rest, self.n = [], [], [], 0

    def add(self, v, f, rest):
        self.v.append(np.asarray(v, float).reshape(-1, 3))
        self.f += [tuple(int(i) + self.n for i in q) for q in f]
        self.rest.append(np.asarray(rest, float).reshape(-1, 3))
        self.n += len(self.v[-1])

    def strip(self, a, b, normal, thick, seam=.0022, seed=0.):
        """一块长板：a、b 为上下两条边线 (n,3)，normal 朝外，四棱微倒圆，板与板之间留一道浅缝。"""
        a, b, normal = np.asarray(a, float), np.asarray(b, float), np.asarray(normal, float)
        w = b - a
        L = np.linalg.norm(w, axis=1, keepdims=True)
        w = w / np.maximum(L, 1e-6)
        r = .0035
        prof = [(0, -thick), (0, -r), (seam * .4 + r * .3, -r * .3), (seam * .4 + r, 0)]
        ring = [a + w * p + normal * q for p, q in prof] + [b - w * p + normal * q for p, q in prof[::-1]]
        n, m = len(a), len(ring)
        v = np.stack(ring, 1)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(a, axis=0), axis=1))]
        across = np.stack([np.zeros(n)] * 4 + [L[:, 0]] * 4, 1)
        rest = np.stack((np.broadcast_to(s[:, None], (n, m)) + seed * 7.3, across + seed * 1.7, np.full((n, m), seed * 3.1)), -1)
        f = [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for i in range(n - 1) for j in range(m)]
        f += [tuple(range(m))[::-1], tuple(range((n - 1) * m, n * m))]
        self.add(v, f, rest)


def build():
    """→ 船板、压舷木、油灰三份 Mesh。"""
    rng = np.random.default_rng(1744)
    hull, wale, putty = Mesh(), Mesh(), Mesh()
    xs = np.linspace(TAIL, NOSE, 90)
    top, low, keel, rail = section(xs)
    mid = MID(xs)
    side = {}
    for s in (-1, 1):
        A, B = np.stack((xs, mid + s * top, rail), 1), np.stack((xs, mid + s * low, keel), 1)
        bulge = lambda q: A * (1 - q) + B * q + np.stack((0 * xs, s * .030 * 4 * q * (1 - q) * np.ones_like(xs), 0 * xs), 1)       # 舷板略鼓
        across, along = B - A, np.gradient(A, axis=0)
        nor = np.cross(along, across) * s
        nor /= np.linalg.norm(nor, axis=1, keepdims=True)
        nor *= np.sign((nor[:, 1] * s).mean())
        q = np.array((0, .24, .47, .72, 1))
        for i in range(4):
            hull.strip(bulge(q[i]), bulge(q[i + 1]), nor, .026, seed=rng.uniform(0, 9))
        putty.strip(bulge(.01) - nor * .0032, bulge(.99) - nor * .0032 + 0, nor, .012, seed=3)
        # 大㯋：半圆粗木贴在舷外，上口再压一条平木
        a = np.linspace(-1.5, 1.5, 11)
        r = .030
        ends = np.clip(np.minimum(np.arange(90), 89 - np.arange(90)) / 2, .55, 1)[:, None, None]
        core = A * .93 + B * .07
        up = -across / np.linalg.norm(across, axis=1, keepdims=True)
        v = core[:, None] + r * ends * (np.cos(a)[None, :, None] * nor[:, None] * 1.15 + np.sin(a)[None, :, None] * up[:, None] * 1.5)
        m = len(a)
        f = [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(89) for j in range(m - 1)] + [tuple(range(m)), tuple(range(89 * m, 90 * m))[::-1]]
        rest = np.stack((np.broadcast_to(xs[:, None], (90, m)), np.broadcast_to(a * r, (90, m)), np.full((90, m), s * 5.)), -1)
        wale.add(v, f, rest)
        inw = np.stack((0 * xs, -s * np.ones_like(xs), 0 * xs), 1)
        wale.strip(A - inw * .022 + (0, 0, .020), A + inw * .062 + (0, 0, .020), np.tile((0, 0, 1.), (90, 1)), .022, seed=11 + s)
        side[s] = A, B
    # 船底：五道长板，纵向平接
    e = np.linspace(-1, 1, 6)
    for i in range(5):
        a = np.stack((xs, mid + e[i] * low, keel), 1)
        b = np.stack((xs, mid + e[i + 1] * low, keel), 1)
        hull.strip(a, b, np.tile((0, 0, -1.), (90, 1)), .030, seed=rng.uniform(0, 9))
    # 方头、方尾：横板封头，上沿一道横木
    for end, x, k in ((-1, TAIL, 0), (1, NOSE, 89)):
        q = np.linspace(0, 1, 4)
        c = [np.stack((np.full(9, x + end * .012), mid[k] + np.linspace(-1, 1, 9) * ((top[k] + .012) * (1 - p) + (low[k] + .006) * p), np.full(9, rail[k] * (1 - p) + (keel[k] - .012) * p)), 1) for p in q]
        for i in range(3):
            hull.strip(c[i], c[i + 1], np.tile((float(end), 0, 0), (9, 1)), .034, seed=rng.uniform(0, 9))
        y = np.linspace(-1, 1, 9) * (top[k] + .055)
        a = np.stack((np.full(9, x - .055), mid[k] + y, np.full(9, rail[k] + .040)), 1)
        b = np.stack((np.full(9, x + .055), mid[k] + y, np.full(9, rail[k] + .040)), 1)
        wale.strip(a, b, np.tile((0, 0, 1.), (9, 1)), .062, seed=21 + end)

    def at(x, z):
        """该处舱内半宽。"""
        t, l, k, r = (np.interp(x, xs, v) for v in (top, low, keel, rail))
        q = np.clip((r - z) / (r - k), 0, 1)
        return t * (1 - q) + l * q + .030 * 4 * q * (1 - q) - .030
    # 舱面：船尾站人处与船头各铺横板，中舱铺低一层的底板
    for a, b, z in ((TAIL + .05, -1.42, DECK), (1.12, NOSE - .06, None), (-1.40, 1.10, .045)):
        x = a
        while x < b - .06:
            w = min(rng.uniform(.13, .19), b - x)
            h = z if z is not None else float(np.interp(x + w / 2, xs, rail)) - .085
            y = np.linspace(-1, 1, 7)
            p = [np.stack((np.full(7, q), MID(q) + y * min(at(x, h), at(x + w, h)), np.full(7, h)), 1) for q in (x, x + w - .004)]
            hull.strip(p[0], p[1], np.tile((0, 0, 1.), (7, 1)), .024, seed=rng.uniform(0, 9))
            x += w
    # 隔舱板（舱面以下），也是舱面的前后沿
    for x, z in ((-1.41, DECK - .004), (1.11, float(np.interp(1.11, xs, rail)) - .09)):
        zs = np.linspace(z, float(np.interp(x, xs, keel)) + .02, 4)
        for i in range(3):
            y = np.linspace(-1, 1, 7)
            p = [np.stack((np.full(7, x), MID(x) + y * at(x, h), np.full(7, h)), 1) for h in zs[i:i + 2]]
            for face in (-1., 1.):
                hull.strip(p[0], p[1], np.tile((face, 0, 0), (7, 1)), .013, seed=rng.uniform(0, 9))
    return hull, wale, putty


def timber(name, low, high, rough, coat):
    """桐油木：沿板长的木纹，逐板深浅，吃水线附近发黑。"""
    import bpy
    import v140_test as still
    m = still.grain(name, low, high, (3.2, 46, 46), rough, coat, .30)
    t = m.node_tree
    bs = t.nodes['Principled BSDF']
    src = bs.inputs['Base Color'].links[0].from_socket
    geo, xyz, span, ran, var, mul, wet = (t.nodes.new('ShaderNode' + k) for k in ('NewGeometry', 'Attribute', 'MapRange', 'MapRange', 'VectorMath', 'VectorMath', 'MapRange'))
    xyz.attribute_name = 'line'
    span.inputs['From Min'].default_value, span.inputs['From Max'].default_value = .015, .085
    span.inputs['To Min'].default_value, span.inputs['To Max'].default_value = .36, 1
    ran.inputs['To Min'].default_value, ran.inputs['To Max'].default_value = .74, 1.22
    var.operation = mul.operation = 'SCALE'
    t.links.new(geo.outputs['Random Per Island'], ran.inputs[0])
    t.links.new(xyz.outputs['Fac'], span.inputs[0])
    t.links.new(src, var.inputs[0])
    t.links.new(ran.outputs[0], var.inputs['Scale'])
    t.links.new(var.outputs[0], mul.inputs[0])
    t.links.new(span.outputs[0], mul.inputs['Scale'])
    t.links.new(mul.outputs[0], bs.inputs['Base Color'])
    wet.inputs['From Min'].default_value, wet.inputs['From Max'].default_value = .01, .07
    wet.inputs['To Min'].default_value, wet.inputs['To Max'].default_value = .18, rough
    t.links.new(xyz.outputs['Fac'], wet.inputs[0])
    t.links.new(wet.outputs[0], bs.inputs['Roughness'])
    return m


def refit(scene, n):
    """拿掉旧船壳、旧衬板和按旧船头摆的缆绳，换新船；挂在同一个船根物体上，随船动。"""
    import bpy
    import v140_test as still
    root = scene.objects.get('V14 rower boat') if n in (4, 5) else scene.objects['V14 far boat']
    old = [o for o in scene.objects if o.type == 'MESH' and (o.name.startswith(('V14 boat', 'V14 far V14 boat', 'V14 rower hull lining', 'V14 rower mooring rope'))) and 'lantern' not in o.name and 'post' not in o.name]
    assert root and old
    for o in old:
        o.hide_render = o.hide_viewport = True
    rng = np.random.default_rng(7)
    mats = timber('boat planks', (.105, .058, .026), (.215, .130, .064), .42, .25), timber('boat wale', (.060, .032, .016), (.120, .068, .034), .38, .3), still.dark('boat putty', (.155, .140, .115), .85)
    for name, part, mat in zip(('planks', 'wale', 'putty'), build(), mats):
        v = np.concatenate(part.v)
        o = still.mesh(scene, 'V160 boat ' + name, v, part.f, mat)
        me = o.data
        me.attributes.new('rest', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.concatenate(part.rest).astype('f').ravel())
        me.attributes.new('line', 'FLOAT', 'POINT').data.foreach_set('value', (v[:, 2] + .012 * np.sin(v[:, 0] * 9 + 1) * np.sin(v[:, 0] * 3.1)).astype('f'))
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
        me.set_sharp_from_angle(angle=math.radians(40))
        o.parent = root
    # 船头缆绳盘在舱面上
    a = np.linspace(0, math.tau * 4.2, 260)
    r = .085 + .012 * a / math.tau + .004 * np.sin(a * 2.3)
    x = 2.15
    xs = np.linspace(TAIL, NOSE, 90)
    z = float(np.interp(x, xs, section(xs)[3])) - .085 + .012
    core = np.stack((x + r * np.cos(a), MID(x) - .10 + r * np.sin(a), z + .004 * np.sin(a * 1.7) + .006 * (a > math.tau * 3)), 1)
    import v140_rower as rower
    v, f = rower.tube(core, .0095)
    o = still.mesh(scene, 'V160 boat rope', v, f, rower.plain('boat rope', (.17, .13, .075), .9))
    o.data.shade_smooth()
    o.parent = root
    print('HULL', [x.name for x in old], flush=True)


if __name__ == '__main__':                       # 自检：站位、桨桩、布棚柱脚都落在船上
    import v140_rower as r
    xs = np.linspace(TAIL, NOSE, 90)
    top, low, keel, rail = section(xs)
    for name, p in (('站位', r.SEAT), ('桨桩', np.array((r.THOLE[0], r.THOLE[1], 0)) @ r.turn('z', r.YAW - math.pi / 2).T + r.SEAT)):
        i = abs(xs - p[0]).argmin()
        print(name, p.round(3), '中线', MID(p[0]).round(3), '半宽', top[i].round(3), '偏', round(float(p[1] - MID(p[0])), 3), '舷高', rail[i].round(3))
    c, s = math.cos(r.YAW), math.sin(r.YAW)
    for x in (-.92, .92):
        for y in (-.5, .5):
            p = np.array((x, y)) @ np.array(((c, s), (-s, c))) + (-.42, .073 + .078 * .42)
            i = abs(xs - p[0]).argmin()
            print('棚柱', p.round(2), '距舷内', round(float(top[i] - abs(p[1] - MID(p[0]))), 3), '舷高', rail[i].round(3))
    print([len(np.concatenate(m.v)) for m in build()], '两端舷高', rail[[0, -1]].round(2), '底', keel[[0, 45, -1]].round(2))
