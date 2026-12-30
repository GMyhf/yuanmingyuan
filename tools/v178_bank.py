"""V17.8 第 23 镜：月夜俯瞰的岸坡原是一整块光滑的浅色面，灯一照像沙滩。换成修短的草坪和水边湿泥，沿岸铺一条石板甬路，两条岔路通向院落；
路边沿阶草收边，花和灌木成段靠着路内侧种，苇草只在水边留几段。第一版是满坡随机撒草撒花，看着乱，也没有路可走，已换掉。
甬路走向、铺法和草种、花种（白玉簪、萱草一类）均为示意，**待核**。"""
import math
import numpy as np
import bpy
from mathutils import Quaternion, Vector

WATER = -420.                                    # 第 23 镜场景的水面高程
FAR = 330.                                       # 种到离镜头多远；再远隔着雾，看不出单丛
# 甬路中线（世界坐标，米）与半宽：按岸坡俯视图选线，离水五米上下，走在岸灯和岸柳内侧，绕开树干
WALK = [
    (1.2, [(-618.1, -322.3), (-625.5, -319.1), (-633.3, -317.4), (-641.3, -317.2), (-649.2, -318.6), (-657.3, -318.9), (-665.1, -320.5), (-672.2, -324.2), (-679.3, -328.0), (-686.4, -331.6),
           (-694.2, -333.6), (-702.2, -333.3), (-710.2, -332.9), (-718.2, -333.6), (-726.2, -334.5), (-734.2, -335.3), (-742.2, -336.0), (-750.2, -335.8), (-758.2, -335.0), (-766.2, -336.0),
           (-774.2, -335.9), (-782.0, -334.1), (-790.0, -333.9), (-798.0, -334.9), (-806.0, -335.2), (-814.0, -336.1), (-821.9, -337.3), (-830.0, -337.8), (-837.4, -340.6)]),
    (.75, [(-697.9, -333.7), (-695.2, -336.7), (-693.8, -340.4), (-695.1, -344.2), (-700.7, -349.9), (-706.1, -355.8), (-707.2, -359.7)]),
    (.75, [(-658.1, -318.6), (-662.4, -325.6), (-665.7, -333.1), (-667.9, -341.1), (-672.0, -348.1), (-678.1, -353.6), (-684.3, -359.0), (-690.1, -364.8), (-693.1, -372.4), (-694.1, -380.6),
           (-694.9, -388.8), (-696.5, -396.8)]),
    (.75, [(-779.1, -334.9), (-780.7, -339.0), (-780.1, -343.5), (-777.8, -347.4), (-774.6, -355.7), (-775.3, -360.1)])]


def soil(mat):
    """草皮：深浅只差一点，像修过的草坪；近水一条湿泥，明暗都压低，不再反白。"""
    from v150_real import Skin
    s = Skin(mat)
    turf = s.mix(s.span(s.noise((.09, .09, .09), 5, .6), .36, .64), (.050, .078, .029), (.072, .108, .040))
    turf = s.mix(s.span(s.noise((.55, .55, .55), 5, .7), .52, .74, 0, .22), turf, (.088, .080, .042))
    wob = s.math('MULTIPLY', s.math('SUBTRACT', s.noise((.35, .35, .35), 4), .5), 1.2)
    wet = s.span(s.math('ADD', s.split(s.pos)[2], wob), WATER + .10, WATER + .75, 1, 0)
    s.color = s.mix(wet, turf, (.040, .034, .022))
    s.bs.inputs['Specular IOR Level'].default_value = .08
    s.rough(.95)
    s.bump(s.noise((1.3, 1.3, 1.3), 5, .7), .16)


def clump(name, rng, leaf, petal, tall, heads, wide):
    """一丛花：基部一圈阔叶，抽出几枝花梗，梗上几朵小花（每朵六瓣）。"""
    v, f, k = [], [], []

    def quad(a, b, c, d, m):
        i = len(v)
        v.extend((a, b, c, d)), f.append((i, i + 1, i + 2, i + 3)), k.append(m)
    for _ in range(26):
        a, r, h, w = rng.uniform(0, math.tau), rng.uniform(.10, .34), rng.uniform(.12, .30), rng.uniform(.018, .045) * wide
        d, s = np.array((math.cos(a), math.sin(a), 0)), np.array((-math.sin(a), math.cos(a), 0)) * w
        p = [d * r * q ** .8 + np.array((0, 0, h * math.sin(2.2 * q))) for q in (.05, .45, 1.)]
        quad(p[0] - s * .3, p[0] + s * .3, p[1] + s, p[1] - s, 0)
        quad(p[1] - s, p[1] + s, p[2] + s * .1, p[2] - s * .1, 0)
    for _ in range(heads):
        a, lean, h = rng.uniform(0, math.tau), rng.uniform(.03, .22), tall * rng.uniform(.7, 1.1)
        d = np.array((math.cos(a), math.sin(a), 0))
        root, top = d * rng.uniform(0, .10), d * lean + np.array((0, 0, h))
        s = np.array((-d[1], d[0], 0)) * .004
        quad(root - s, root + s, top + s, top - s, 0)
        for _ in range(int(rng.integers(3, 6))):
            c, r = top - np.array((0, 0, rng.uniform(0, .30) * tall)) + rng.normal(0, .045, 3), rng.uniform(.034, .052)
            n = rng.normal(0, 1, 3) + np.array((0, 0, .8))
            n /= np.linalg.norm(n)
            u = np.cross(n, (1, .3, .1)); u /= np.linalg.norm(u)
            w = np.cross(n, u)
            for j in range(6):
                q = j * math.tau / 6
                e, g = u * math.cos(q) + w * math.sin(q), -u * math.sin(q) + w * math.cos(q)
                quad(c, c + e * r * .6 - g * r * .32 + n * r * .25, c + e * r + n * r * .35, c + e * r * .6 + g * r * .32 + n * r * .25, 1)
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in v], [], f)
    me.materials.append(leaf), me.materials.append(petal)
    me.polygons.foreach_set('material_index', k)
    return me


def lawn():
    """草叶材质：深浅只随大片地势缓慢变化；法线大半朝上，整片受光像一张毯子，不会一叶一个亮点。"""
    import v140_test as still
    from v150_real import Skin
    m = still.dark('V178 lawn', (.06, .1, .035), .9)
    s = Skin(m)
    c = s.mix(s.span(s.noise((.09, .09, .09), 3, .5), .34, .66), (.074, .118, .044), (.118, .176, .066))
    s.put(s.bs.inputs['Base Color'], c)
    s.bs.inputs['Specular IOR Level'].default_value = .05
    s.put(s.bs.inputs['Normal'], s.vec('NORMALIZE', s.vec('ADD', s.vec('MULTIPLY', s.geo.outputs['Normal'], (.3, .3, .3)), (0, 0, .7))))
    back, both = s.node('BsdfTranslucent'), s.node('MixShader')      # 月亮在草叶背面，叶子要透光，否则整片发黑；月夜里颜色压灰一些
    s.put(back.inputs[0], s.vec('MULTIPLY', c, (1.55, 1.30, 1.90)))
    out = next(x for x in s.t.nodes if x.type == 'OUTPUT_MATERIAL')
    both.inputs[0].default_value = .55
    s.t.links.new(s.bs.outputs[0], both.inputs[1])
    s.t.links.new(back.outputs[0], both.inputs[2])
    s.t.links.new(both.outputs[0], out.inputs[0])
    return m


def turf(name, rng, mat, wide, blades):
    """一小片圆形短草，中间密、边上疏，相邻几片叠起来就连成一整张。"""
    a, q = rng.uniform(0, math.tau, blades), wide * rng.uniform(0, 1, blades) ** .62
    root = np.c_[q * np.cos(a), q * np.sin(a), np.full(blades, -.02)]
    a, h, w = rng.uniform(0, math.tau, blades), rng.uniform(.07, .12, blades), rng.uniform(.008, .014, blades)
    d, e = np.c_[np.cos(a), np.sin(a), 0 * a], np.c_[-np.sin(a), np.cos(a), 0 * a] * w[:, None]
    up, lean = np.c_[0 * h, 0 * h, h], d * (h * rng.uniform(.2, .8, blades))[:, None]
    v = np.stack((root - e, root + e, root + up * .6 + lean * .35 + e * .8, root + up * .6 + lean * .35 - e * .8, root + up + lean), 1).reshape(-1, 3)
    f = [x for i in range(0, blades * 5, 5) for x in ((i, i + 1, i + 2, i + 3), (i + 3, i + 2, i + 4))]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v.tolist(), [], f)
    me.materials.append(mat)
    return me


def curve(pts, step):
    """过点的平滑曲线，按弧长等距取点；返回点和法向（朝左）。"""
    p = np.array(pts, float)
    e = np.vstack((2 * p[0] - p[1], p, 2 * p[-1] - p[-2]))
    t = np.linspace(0, 1, 24, endpoint=False)[:, None]
    q = [.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(e, e[1:], e[2:], e[3:])]
    q = np.vstack((*q, p[-1:]))
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
    n = max(3, int(s[-1] / step) + 1)
    q = np.c_[np.interp(np.linspace(0, s[-1], n), s, q[:, 0]), np.interp(np.linspace(0, s[-1], n), s, q[:, 1])]
    g = np.gradient(q, axis=0)
    g /= np.linalg.norm(g, axis=1)[:, None]
    return q, np.c_[-g[:, 1], g[:, 0]]


def stone():
    """旧石板：每块深浅不同（存在顶点色里），缝边略带苔色。"""
    import v140_test as still
    from v150_real import Skin
    m = still.dark('V178 walk stone', (.2, .19, .17), .85)
    s = Skin(m)
    tone = s.node('Attribute', attribute_name='V178 tone').outputs[0]
    c = s.vec('MULTIPLY', tone, (.235, .222, .196))
    c = s.mix(s.span(s.noise((.7, .7, .7), 5, .65), .50, .72, 0, .5), c, (.075, .088, .048))
    s.put(s.bs.inputs['Base Color'], s.mix(s.span(s.noise((5, 5, 5), 4, .6), .35, .7, 0, .28), c, (.10, .095, .080)))
    s.bs.inputs['Specular IOR Level'].default_value = .3
    s.bump(s.noise((9, 9, 9), 4, .6), .012)
    return m


def pave(scene, floor, rng):
    """甬路：三块（岔路两块）一排错缝石板，两侧立路缘石，下面垫一层深色灰土。"""
    v, f, tone = [], [], []

    def block(c, x, y, a, b, top, deep, k, lift=(0, 0)):
        """中心 c、半长 a 半宽 b 的一块石头，x、y 是路的纵横方向。"""
        i = len(v)
        for z in (top, top - deep):
            for p, q in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                w = c + x * a * p + y * b * q
                v.append((w[0], w[1], z + (lift[0] * p + lift[1] * q if z == top else 0)))
        f.extend([(i, i + 1, i + 2, i + 3), *((i + j, i + 4 + j, i + 4 + (j + 1) % 4, i + (j + 1) % 4) for j in range(4))])
        tone.extend([k] * 5)
    line = []
    for half, pts in WALK:
        q, n = curve(pts, .62)
        z = np.array([max(floor(*(p + m * o))[0] for o in (-half, 0, half)) for p, m in zip(q, n)])
        z = np.convolve(np.pad(z, 6, 'edge'), np.ones(13) / 13, 'valid') + .05
        line.append((half, q, n, z))
        cols, inner = 3 if half > 1 else 2, half - .13
        for i, (p, m, h) in enumerate(zip(q, n, z)):
            t = np.array((m[1], -m[0]))
            edge = np.r_[-inner, np.linspace(-inner, inner, cols + 1)[1:-1], inner]
            for c, (a, b) in enumerate(zip(edge, edge[1:])):       # 相邻两列前后错半块，横缝不贯通，免得远看像木栈道
                block(p + m * (a + b) / 2 + t * (.31 if c % 2 else 0), t, m, .302, (b - a) / 2 - .009, h + rng.normal(0, .003), .10, rng.uniform(.70, 1.12), rng.normal(0, .003, 2))
            for o in (-1, 1):
                block(p + m * o * (half - .06), t, m, .306, .055, h + .045 + rng.normal(0, .004), .35, rng.uniform(.80, 1.05))
            block(p, t, m, .34, inner, h - .010, .3, .52)
    me = bpy.data.meshes.new('V178 walk')
    me.from_pydata([tuple(map(float, p)) for p in v], [], f)
    me.materials.append(stone())
    c = me.color_attributes.new('V178 tone', 'FLOAT_COLOR', 'CORNER')
    c.data.foreach_set('color', np.repeat([(k, k, k, 1) for k in tone], 4, 0).ravel())
    scene.collection.objects.link(bpy.data.objects.new('V178 walk', me))
    return line


def ground(scene, kind, eye):
    """把会压住地面的硬质构件并成一棵查找树，竖直往下问：逐个物体问要几分钟，这样几秒。树冠、苇子不算。"""
    from mathutils.bvhtree import BVHTree
    dg, vs, ts, what, base = bpy.context.evaluated_depsgraph_get(), [], [], [], 0
    for o in scene.objects:
        if o.hide_render or kind(o) not in ('ground', 'water', 'stone', 'paving', 'wood', 'glaze', 'plaster', 'rock'):
            continue
        me, w = o.evaluated_get(dg).data, np.array(o.matrix_world)
        v = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', v)
        v = v.reshape(-1, 3) @ w[:3, :3].T + w[:3, 3]
        me.calc_loop_triangles()
        t = np.empty(len(me.loop_triangles) * 3, 'i')
        me.loop_triangles.foreach_get('vertices', t)
        t = t.reshape(-1, 3)
        far = np.hypot(*np.moveaxis(v[t][:, :, :2] - eye, 2, 0))
        t = t[(far.min(1) < FAR + 40) | (np.ptp(v[t][:, :, 0], axis=1) > 40) | (np.ptp(v[t][:, :, 1], axis=1) > 40)]
        vs.append(v), ts.append(t + base)
        what += [kind(o)] * len(t)
        base += len(v)
    tree = BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(ts).tolist(), all_triangles=True)

    def ask(x, y):
        at, n, i, _ = tree.ray_cast(Vector((x, y, WATER + 60)), Vector((0, 0, -1)))
        return (at.z, abs(n.z), what[i]) if at else (WATER - 9, 0, None)
    return ask


def dress(scene):
    import v140_test as still
    import v150_real as real
    kind = lambda o: o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].get('family')
    for m in {o.data.materials[0] for o in scene.objects if kind(o) == 'ground'}:
        soil(m)
    cam = scene.camera.matrix_world
    eye, way = np.array(cam.translation)[:2], np.array(cam.to_3x3() @ Vector((0, 0, -1)))[:2]
    way /= np.linalg.norm(way)
    side = np.array((-way[1], way[0]))
    rng = np.random.default_rng(1782)
    grass = real.asset('grass_medium_01', '01_(mid|large)_._LOD1')
    bush = real.asset('searsia_burchellii', 'LOD0')
    for m in {m for row in (*grass, *bush) for m in row[0].materials if m}:       # 月色下草叶太沉，提亮；只有本镜用这份材质
        for s in [x for x in m.node_tree.nodes if x.type in ('BSDF_PRINCIPLED', 'BSDF_TRANSLUCENT')]:
            k = s.inputs[0]
            if k.is_linked:
                h = m.node_tree.nodes.new('ShaderNodeHueSaturation')
                h.inputs['Value'].default_value = 5.2
                m.node_tree.links.new(k.links[0].from_socket, h.inputs['Color'])
                m.node_tree.links.new(h.outputs[0], k)
    leaf = still.dark('V178 leaf', (.060, .100, .040), 1.)
    leaf.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0      # 宽叶面迎着月光会反出一地碎白点，改成哑光
    white, gold = still.dark('V178 white petal', (.60, .60, .54), .6), still.dark('V178 orange petal', (.46, .21, .045), .6)
    lily = [clump(f'V178 hosta {i}', rng, leaf, white, .58, 4, 1.6) for i in range(3)]
    day = [clump(f'V178 daylily {i}', rng, leaf, gold, .76, 5, .7) for i in range(3)]
    dim = still.dark('V178 dim petal', (.20, .22, .19), 1.)      # 月光下的花片：花瓣压暗、花梗减半，叶子连成片，免得远看是一把碎白点
    dim.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0
    drift = [clump(f'V178 hosta bed {i}', rng, leaf, dim, .46, 2, 2.4) for i in range(3)]
    trim = [clump(f'V178 border {i}', rng, leaf, leaf, .1, 0, .55) for i in range(3)]
    lamps = np.array([o.location[:2] for o in scene.objects if o.name.startswith('V160 shore post')])
    bpy.context.view_layer.update()
    ask, count = ground(scene, kind, eye), dict.fromkeys(('草', '灌木', '花', '苇', '沿阶草'), 0)
    walk = pave(scene, ask, rng)
    road, half = np.concatenate([q for _, q, _, _ in walk]), np.concatenate([np.full(len(q), h) for h, q, _, _ in walk])
    off = lambda x, y: float((np.hypot(road[:, 0] - x, road[:, 1] - y) - half).min())      # 离路缘多远，负数在路上
    lit = lambda x, y: float(np.hypot(*(lamps - (x, y)).T).min())      # 离最近一盏岸灯多远：高草、灌木让开，免得挡光

    def put(me, name, x, y, z, k, flat=1.):
        o = bpy.data.objects.new(name, me)
        o.location, o.scale, o.rotation_euler[2] = (x, y, z - .03), (k, k, k * flat), rng.uniform(0, math.tau)
        scene.collection.objects.link(o)

    def shrub(x, y, tall):
        z, up, what = ask(x, y)
        if what != 'ground' or z < WATER + .6 or off(x, y) < tall * .45 or lit(x, y) < 3.5:
            return
        row = bush[int(rng.integers(len(bush)))]
        real.plant(scene, row, Vector((x, y, z - .04)), tall / float(row[2][2] - row[1][2]), rng.uniform(0, math.tau), 'V178 bush')
        count['灌木'] += 1

    def bed(p, along, across, long, deep, plant, size=1.):
        """一片花：长条椭圆，里面按三角格子挤满，边上稍疏。"""
        for i, a in enumerate(np.arange(-long, long + .01, .34)):
            for b in np.arange(-deep, deep + .01, .34) + (.17 if i % 2 else 0):
                if (a / long) ** 2 + (b / deep) ** 2 > 1 + rng.normal(0, .08):
                    continue
                x, y = p + along * (a + rng.normal(0, .05)) + across * (b + rng.normal(0, .05))
                z, up, what = ask(x, y)
                if what == 'ground' and z > WATER + .3 and off(x, y) > .28:
                    put(plant[int(rng.integers(3))], 'V178 flower', x, y, z, size * rng.uniform(.85, 1.15))
                    count['花'] += 1
    for h, q, n, z in walk:                      # 路两边各一行沿阶草收边
        for i in range(0, len(q)):
            for o in (-1, 1):
                for k in (-.16, .16):
                    x, y = q[i] + n[i] * o * (h + .17 + rng.normal(0, .02)) + np.array((n[i][1], -n[i][0])) * k
                    if (np.hypot(road[:, 0] - x, road[:, 1] - y) - half).min() > .02:
                        put(trim[int(rng.integers(3))], 'V178 border', x, y, ask(x, y)[0], rng.uniform(.75, .95), .8)
                        count['沿阶草'] += 1
    h, q, n, _ = walk[0]
    inland = np.array([1. if off(*(p + m * 3)) and ask(*(p + m * 9))[0] >= ask(*(p - m * 9))[0] else -1. for p, m in zip(q, n)])
    inland = 1. if np.median(inland) > 0 else -1.
    for j, i in enumerate(range(9, len(q) - 6, 15)):                   # 主路每九米一段：两片花、一组灌木轮着来，只在内侧
        m, t = n[i] * inland, np.array((n[i][1], -n[i][0]))
        if j % 3 < 2:
            bed(q[i] + m * (h + 1.15), t, m, 3.1, .85, drift if j % 6 != 1 else day)
        else:
            for a, b, k in ((-1.5, 2.0, .85), (0, 2.5, 1.25), (1.4, 1.9, .95)):
                shrub(*(q[i] + m * (h + b) + t * a), k)
    for p in lamps:                              # 灯脚下只种一小撮矮白花：橙花在暖灯下像火，种高了又挡灯
        bed(p, np.array((1., 0)), np.array((0, 1.)), .80, .80, lily, .66)
    for a, b, big, turn, tone in rng.uniform(size=(200000, 5)):
        d = 45 * (FAR / 45) ** a                 # 近密远疏，在画面上大致均匀
        x, y = eye + way * d + side * (b - .5) * .84 * d
        z, up, what = ask(x, y)
        if what != 'ground' or up < .3 or not WATER - .15 < z < WATER + 14:
            continue
        row = grass[int(turn * 9973) % len(grass)]
        tall = float(row[2][2] - row[1][2])
        if z < WATER + .45:                      # 苇草只留几段，其余水边露出来
            if math.sin(x * .16 + 1.1) + .5 * math.sin(x * .41) > .55 and lit(x, y) > 6 and z < WATER + .22 and tone < .5:
                real.plant(scene, row, Vector((x, y, z - .04)), (.8 + .7 * big) / tall, turn * math.tau, 'V178 sedge')
                count['苇'] += 1
    mat = lawn()                                 # 草坪：短草按六角格一片挨一片铺满。原先隔着缝撒草丛，远看是一地麻点
    big, small = [turf(f'V178 turf {i}', rng, mat, .62, 620) for i in range(5)], [turf(f'V178 turf edge {i}', rng, mat, .30, 170) for i in range(5)]
    for kit, step, lo, hi in ((big, .72, .60, 1e9), (small, .34, .24, .95)):      # 路边用小片贴着路缘补齐
        for i, d in enumerate(np.arange(45, FAR, step * .866)):
            for b in np.arange(-.43 * d, .43 * d, step) + (step / 2 if i % 2 else 0):
                x, y = eye + way * (d + rng.normal(0, .05)) + side * (b + rng.normal(0, .05))
                gap = off(x, y)
                if not lo < gap < hi:
                    continue
                z, up, what = ask(x, y)
                if what == 'ground' and up > .3 and WATER + .30 < z < WATER + 14:
                    o = bpy.data.objects.new('V178 turf', kit[int(rng.integers(5))])
                    tilt = Vector((z - ask(x + .4, y)[0], z - ask(x, y + .4)[0], .4)) if up < .995 else Vector((0, 0, 1))      # 坡上顺着坡面贴
                    turn = Quaternion((0, 0, 1), rng.uniform(0, math.tau))
                    o.location, o.rotation_euler = (x, y, z), (tilt.to_track_quat('Z', 'Y') @ turn).to_euler()
                    o.visible_shadow = False     # 草叶互相遮挡会把月光吃光，草坪黑成一片；树影照样落在草上
                    scene.collection.objects.link(o)
                    count['草'] += 1
    for o in scene.objects:                      # 长在路面上的原有矮灌木收起来；大树和垂柳枝不动
        if o.type == 'MESH' and not o.hide_render and not o.name.startswith('V178') and kind(o) not in ('ground', 'water'):
            w = np.array(o.matrix_world)
            c = np.array([w[:3, :3] @ np.array(k) + w[:3, 3] for k in o.bound_box])
            if c[:, 2].min() > WATER + 5 or np.hypot(*(np.clip(road, c[:, :2].min(0), c[:, :2].max(0)) - road).T).min() > .8:
                continue
            v = np.empty(len(o.data.vertices) * 3)
            o.data.vertices.foreach_get('co', v)
            v = v.reshape(-1, 3) @ w[:3, :3].T + w[:3, 3]
            v = v[(v[:, 2] > WATER + 1.) & (v[:, 2] < WATER + 3.2) & (v[:, 0] > road[:, 0].min() - 2) & (v[:, 0] < road[:, 0].max() + 2)][:400000:7]
            hit = [(round(float(x), 1), round(float(y), 1)) for x, y, _ in v if off(x, y) < -.25]
            if hit and o.name.startswith(('V1334 understory', 'V1337 shrubs')):
                o.hide_render = True
            if hit and 'willow' not in o.name:
                print('ONWALK', o.name, kind(o), len(hit), tuple(round(k, 1) for k in o.dimensions), hit[0], hit[-1], flush=True)
    print('BANK', count, '灯', len(lamps), '路', [round(len(q) * .62) for _, q, _, _ in walk], '内侧', inland, flush=True)
    glow = [o.data for o in scene.objects if o.name.startswith('V14 window shore') and o.type == 'LIGHT']

    def warm(t):                                 # 草皮比原来的白坡吃光，岸灯加亮补回一圈暖光；熄灯动画每帧先重写亮度，这里接着乘
        for a in glow:
            a.energy *= 1.9
    return warm
