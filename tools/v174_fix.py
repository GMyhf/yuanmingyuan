"""V17.4：按 docs/V173_REVIEW.md 修第 5、6、11、12、15、19 镜。套在 v173_fix 外，用法相同；V174_OFF=oar,lotus,willow,view,jets,shelf,isle 可逐项关闭。
第 5 镜：收桨时桨叶真正提出水面，水从湿桨叶上滴下；原来桨尖一直在水下三四十厘米，滴水却照落。第 6 镜：荷叶不再是整齐的放射折面，柳冠加叶。
第 11 镜：换到看得清兽首的机位。第 12 镜：落水碎成水团，水圈走样、波峰时断时续。第 15 镜：书架补上层板和侧板，书有处放。第 19 镜：右侧小岛长草、岸线打散。
桨的提起高度、荷叶和柳树的形态、书架做法、岸草均为示意，机位为艺术处理。自检：python tools/v174_fix.py check"""
import json, math, os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

OFF = os.environ.get('V174_OFF', '').split(',')
G, TAU = 9.8, math.tau
LIFT = (-.10, 0, -.25)                           # 第 5 镜收桨时柄端再向怀里、向下压多少（米）；手在画面外
START = 2.05                                     # 第 5 镜从推桨动作的第几秒接起：第 4 镜切走时正推到末端，接着提桨
VIEW = dict(eye=(41.7, 8.2, -14.3), aim=(47.7, 9.75, -12.35), focus=(46.9, 10.2, -12.05), lens=45)     # 第 11 镜新机位，按 12 道水弧和兽首的投影挑出：每个兽首都离别家的水束两个头以上
VIEW.update({k: tuple(v) if isinstance(v, list) else v for k, v in json.loads(os.environ.get('V174_VIEW', '{}')).items()})
JETS = (12, 1.2, .62, .21, .8, 17000, 16000, .86, .985, .92, .40, .32)      # 第 12 镜，各项含义见 v172_fix.LOOK


# ---- 第 5 镜
def lifted(plain, up=LIFT, rest=0.):
    import v140_rower as base, v152_rower as rower

    def oar(f):
        top, axis, go, lift = plain(f)
        top = top + np.array(up) * rower.EASE(lift) - (0, 0, rest)
        return top, (base.THOLE - top) / np.linalg.norm(base.THOLE - top), go, lift
    return oar


def tip(base, oar, f, along=2.34):
    """叶尖最低的那个角在船坐标里的位置（向前，向左，离水高）；叶面的翻转同 v140_rower。"""
    top, axis, _, lift = oar(f)
    flat = np.cross(axis, (0, 1, 0))
    flat /= np.linalg.norm(flat)
    across = math.cos(1.25 * lift) * flat + math.sin(1.25 * lift) * np.cross(axis, flat)
    across *= -np.sign(across[2]) if abs(across[2]) > 1e-6 else 1
    return (top + axis * along + across * .045) @ base.turn('z', base.YAW - math.pi / 2).T + base.SEAT


def water(name, clear):
    """清水珠：大半透明，只在边缘折出一点亮。原来的水珠里掺白，暗处看像火星。"""
    import bpy
    m = bpy.data.materials.new('V174 ' + name)
    m.use_nodes = True
    t = m.node_tree
    bs, out = t.nodes['Principled BSDF'], t.nodes['Material Output']
    bs.inputs['Base Color'].default_value, bs.inputs['Roughness'].default_value = (.93, .95, .94, 1), .03
    bs.inputs['IOR'].default_value, bs.inputs['Transmission Weight'].default_value = 1.333, 1
    thin, mix = t.nodes.new('ShaderNodeBsdfTransparent'), t.nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value = clear
    t.links.new(bs.outputs[0], mix.inputs[1]); t.links.new(thin.outputs[0], mix.inputs[2]); t.links.new(mix.outputs[0], out.inputs[0])
    return m


def spill(scene, beats, cut, spot_of, way, side, v, level, big, shot=5, boat='V14 rower boat', sheet='V14 pole rings', fat=1.):
    """第 5 镜的桨花（V17.6 起第 4、19 镜也用，水珠按远近放大 fat 倍）。入水、出水的时刻取叶尖真正过水面的时刻；滴水从叶尖当时的位置落下，落到水面激起小圈。"""
    from v140_haiyan import solid, ball
    import v172_fix, v152_rower as rower
    base, lead, rng = rower.use(), v172_fix.CRUISE[shot][1], np.random.default_rng(1741)
    lift = level - float(scene.objects[boat].matrix_world.translation[2])      # 水面在船坐标里的高度
    S = np.arange(-3, 8.5, 1 / 240)
    T = np.array([tip(base, rower.oar, (s + lead) * 24) for s in S])
    high = T[:, 2] - lift
    ahead, bob = np.array([rower.surge(s + lead) for s in S]).T      # 船随每桨一冲一缓，叶尖跟着
    high += bob
    world = np.array([spot_of(s, p[:2]) for s, p in zip(S, T)]) + way * ahead[:, None]
    path = np.column_stack((world, level + high))
    speed = np.gradient(path, S, axis=0)
    out = [i for i in range(1, len(S)) if high[i - 1] <= 0 < high[i]]
    into = [i for i in range(1, len(S)) if high[i - 1] > 0 >= high[i]]
    print('LIFT', '最高 %.3f 最低 %.3f' % (high.max(), high.min()), '出水', S[out].round(2), '入水', S[into].round(2), flush=True)
    assert high.max() > .04, '桨叶没有离水'
    rows, marks = [], []                         # 出生时刻、位置、速度、半径；水圈：时刻、位置、大小

    def add(i, n, wide, up, back, r0, r1, late=0.):
        for h, g in zip(rng.random((n, 5)), rng.normal(size=(n, 3))):
            e = S[i] + late * h[0]
            j = min(len(S) - 1, i + int(late * h[0] * 240))
            p = path[j] * (1, 1, 0) + (*(g[:2] * wide), level + .004)
            a = TAU * h[1]
            u = np.array((math.cos(a), math.sin(a), 0)) * (.06 + .34 * h[2]) + speed[j] * (1, 1, 0) * back
            rows.append((e, *p, *(u + (0, 0, up[0] + up[1] * h[3] ** 2.2)), r0 + r1 * h[4] ** 3.5))
    for i in into:                               # 叶尖切进水面：一小圈水花，向前溅一点
        add(i, 300, .032, (.30, 1.15), .25, .0009, .0036, .10)
        marks.append((S[i], path[i, :2], 1.))
    for i in out:                                # 提出水面：带起一片水，顺桨叶甩出去的少
        add(i, 240, .040, (.12, .70), .45, .0009, .0036, .14)
        marks.append((S[i], path[i, :2], .8))
        for h in rng.random((420, 5)):           # 先成线、后成滴，越滴越慢
            e = S[i] + .02 - .30 * math.log(1 - .97 * h[0])
            j = int((e + 3) * 240)
            if j >= len(S) or high[j] < .012:
                continue
            q = path[j] + (rng.normal(0, .028), rng.normal(0, .010), .010 + .05 * h[1] ** 2)
            u = speed[j] * .75 + (0, 0, -.05)
            r = .0016 + .0026 * h[2] ** 1.6
            rows.append((e, *q, *u, r))
            fall = (u[2] + math.sqrt(u[2] ** 2 + 2 * G * max(0, q[2] - level))) / G
            if h[3] < .30:
                marks.append((e + fall, (q + u * fall)[:2], .10 + .22 * h[4]))
    R = np.array([r for r in rows if -3 < r[0] < 8.5], float)
    pearl, tri = ball()
    o = solid(scene, 'V174 oar splash', np.zeros((len(R) * 12, 3)), (tri[None] + (np.arange(len(R)) * 12)[:, None, None]).reshape(-1, 3), water('drops', .10))
    o.data.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT')
    e, p, u, r = R[:, 0], R[:, 1:4], R[:, 4:7], R[:, 7] * fat
    disc = scene.objects[sheet].data

    def update(t):
        age = np.clip(t - e, 0, None)
        c = p + u * age[:, None]
        c[:, 2] -= G / 2 * age ** 2
        w = u - np.outer(G * age, (0, 0, 1))
        size = r * ((t > e) & (c[:, 2] > level))
        o.data.vertices.foreach_set('co', (c[:, None] + pearl[None] * size[:, None, None]).astype('f').ravel())
        o.data.attributes['velocity'].data.foreach_set('vector', np.repeat(w * .5, 12, 0).astype('f').ravel())
        o.data.update()
        q = np.empty(len(disc.vertices) * 3, 'f')
        disc.vertices.foreach_get('co', q)
        q = q.reshape(-1, 3)
        z = np.zeros(len(q))
        for s, at, k in marks:                   # 水圈：入水出水的大，水滴的小而短
            a = t - s
            if 0 < a < (3 if k > .5 else .9):
                d = np.hypot(q[:, 0] - at[0], q[:, 1] - at[1])
                front, wide = (.05 + .32 * a, .05 + .07 * a) if k > .5 else (.01 + .20 * a, .016 + .03 * a)
                near = np.abs(d - front) < 3 * wide
                x = (d[near] - front) / wide
                z[near] += .0095 * k * math.exp(-a / (1.1 if k > .5 else .30)) * min(1, a / .06) * np.exp(-x * x) * np.cos(2.6 * x)
        q[:, 2] += z
        disc.vertices.foreach_set('co', q.astype('f').ravel())
        disc.update()
    return update


def soak(scene):
    """桨叶刚出水：水淹过的一截更深、更亮，挂着水膜。"""
    from v150_real import Skin
    for o in scene.objects:                      # 旧场景贴船边的平面泡沫圈藏在水面下半厘米，波谷经过会露出一道白线
        if o.name.startswith('Fuhai hull'):
            o.hide_render = True
    for m in {m for o in scene.objects if o.name.startswith('V160 oar') for m in o.data.materials if m}:
        s = Skin(m)
        x, y, z = s.split(s.node('Attribute', attribute_name='rest').outputs['Vector'])
        wet = s.span(s.math('ADD', x, s.math('MULTIPLY', s.math('SUBTRACT', s.noise((11, 11, 11), 4, .6, at=s.node('Attribute', attribute_name='rest').outputs['Vector']), .5), .20)), 1.66, 1.80)
        s.color = s.mix(s.math('MULTIPLY', wet, .62), s.color, (.026, .017, .010))
        s.put(s.bs.inputs['Coat Weight'], s.math('MULTIPLY', wet, .22))
        s.bs.inputs['Coat Roughness'].default_value = .16


# ---- 第 6、19 镜：荷叶
def leaf(rng, floating):
    """叶形分几路：漏斗、平展起波、一侧耷拉、半卷的新叶。叶脉只是细线，主脉过半分叉；叶缘起伏、偶有裂口和枯边。"""
    from v160_lotus import Heap, stalk
    heap = Heap()
    R, h = (rng.uniform(.17, .30), .012) if floating else (rng.uniform(.20, .44), rng.uniform(.26, 1.10))
    ribs = 20
    A, P = np.meshgrid(np.linspace(0, TAU, ribs * 8 + 1), np.r_[0, .04, np.linspace(.10, 1, 20)])
    f = rng.uniform(0, TAU, 9)
    near = lambda c, w: np.exp(-((np.angle(np.exp(1j * (A - c)))) / w) ** 2)
    edge = 1 + .050 * np.cos(2 * A + f[0]) + .030 * np.cos(5 * A + f[1]) + .018 * np.cos(9 * A + f[2])
    for _ in range(rng.integers(0, 3)):          # 裂口
        edge = edge - rng.uniform(.08, .26) * near(rng.uniform(0, TAU), rng.uniform(.03, .08)) * np.clip((P - .6) / .4, 0, 1)
    main = np.abs(np.cos(A * ribs / 2)) ** 60 * np.clip(P * 5, 0, 1) * np.clip((1.05 - P) * 2.4, 0, 1)
    fork = np.clip((P - .52) * 6, 0, 1) * sum(np.abs(np.cos(A * ribs / 2 + s * (P - .5) * 1.5)) ** 70 for s in (-1, 1))
    vein = np.clip(main + .55 * fork, 0, 1)
    wave = lambda k, i, p: P ** p * np.cos(k * A + f[i])
    kind = rng.choice(4, p=(.36, .30, .26, .08))
    q = np.stack((P * edge * np.cos(A), P * edge * np.sin(A), 0 * P), -1)
    if floating:
        z = .010 * wave(3, 3, 3) + .008 * wave(7, 4, 5) + .05 * np.clip(P - .92, 0, 1)
    else:
        rough = rng.uniform(.05, .13) * wave(int(rng.integers(2, 4)), 3, 2.4) + rng.uniform(.025, .07) * wave(int(rng.integers(5, 8)), 4, 4) + .014 * wave(13, 5, 7)
        if kind == 0:                            # 漏斗
            z = rng.uniform(.16, .42) * P ** 1.5 + rough
        elif kind == 1:                          # 平展，边上起波、略下翻
            z = .10 * P + 1.5 * rough - rng.uniform(.05, .24) * np.clip((P - .62) / .38, 0, 1) ** 1.6
        elif kind == 2:                          # 老叶，一侧耷拉
            z = .16 * P + rough - rng.uniform(.45, .85) * P ** 2.4 * near(f[6], .95) - .16 * P ** 3
            q[..., :2] *= (1 - .30 * P ** 2 * near(f[6], .95))[..., None]
        else:                                    # 新叶两边内卷
            across = q[..., 1].copy()
            q[..., 1] = .20 * np.sin(across * 2.6)
            z = .50 * np.abs(across) ** 1.3 + .10 * q[..., 0] + .4 * rough
        z = z - .007 * vein
    q[..., 2] = z
    q *= R
    if not floating:
        tilt, way = abs(rng.normal(0, .30)) + .04, rng.uniform(0, TAU)
        c, s, cw, sw = math.cos(tilt), math.sin(tilt), math.cos(way), math.sin(way)
        x, y = q[..., 0] * cw + q[..., 1] * sw, q[..., 1] * cw - q[..., 0] * sw
        x, z = x * c + q[..., 2] * s, q[..., 2] * c - x * s
        q = np.stack((x * cw - y * sw, x * sw + y * cw, z), -1)
    top = np.zeros(2) if floating else rng.normal(0, .07, 2)
    age = rng.random()
    base = np.array((.105, .140, .046) if kind == 3 or age < .10 else (.105, .108, .042) if age > .93 else (.064, .112, .052)) * rng.uniform(.78, 1.25)
    blot = 1 + .13 * np.sin(3 * A + 5 * P + f[7]) * np.sin(7 * P + f[8]) + .06 * np.cos(11 * A + f[5]) * P
    col = base * blot[..., None] * (1 + .34 * vein[..., None]) * (1 + .30 * (1 - np.clip(P * 6, 0, 1)))[..., None]
    dry = np.clip((P - .965 + .05 * rng.uniform(-.6, 1.4) * (1 + np.cos(3 * A + f[1]))) / .05, 0, 1)[..., None] * rng.uniform(0, .75)
    heap.add(q + (*top, h), col * (1 - dry) + np.array((.135, .095, .036)) * dry)
    if not floating:
        heap.tube(*stalk(h, top, rng, (.085, .115, .045)))
    return heap


def waxy(plain):
    """叶面覆蜡粉，发灰、半哑光，正面深、背面浅；透光少一点、不那么黄。"""
    def material(bpy):
        m = plain(bpy)
        t = m.node_tree
        N = {k.type: k for k in t.nodes}
        bs, mx = N['BSDF_PRINCIPLED'], N['MIX_SHADER']
        gain = next(k for k in t.nodes if k.type == 'MIX')
        gain.inputs[7].default_value, mx.inputs[0].default_value = (1.25, 1.35, .75, 1), .27
        tint = next(k for k in t.nodes if k.type == 'VERTEX_COLOR')
        geo, side, noise, rough, bump = (t.nodes.new('ShaderNode' + k) for k in ('NewGeometry', 'Mix', 'TexNoise', 'MapRange', 'Bump'))
        side.data_type = 'RGBA'
        pale = t.nodes.new('ShaderNodeMix')
        pale.data_type, pale.blend_type, pale.inputs[0].default_value, pale.inputs[7].default_value = 'RGBA', 'MULTIPLY', 1, (1.45, 1.35, 1.25, 1)
        t.links.new(tint.outputs[0], pale.inputs[6])
        t.links.new(geo.outputs['Backfacing'], side.inputs[0])      # 网格法线朝下：背向的一面是叶面
        t.links.new(pale.outputs[2], side.inputs[6]); t.links.new(tint.outputs[0], side.inputs[7])
        t.links.new(side.outputs[2], bs.inputs['Base Color'])
        co = t.nodes.new('ShaderNodeTexCoord')
        t.links.new(co.outputs['Object'], noise.inputs['Vector'])
        noise.inputs['Scale'].default_value, noise.inputs['Detail'].default_value = 26, 5
        rough.inputs['To Min'].default_value, rough.inputs['To Max'].default_value = .40, .66
        t.links.new(noise.outputs[0], rough.inputs[0]); t.links.new(rough.outputs[0], bs.inputs['Roughness'])
        bump.inputs['Distance'].default_value = .004
        bump.inputs['Strength'].default_value = .5
        t.links.new(noise.outputs[0], bump.inputs['Height']); t.links.new(bump.outputs[0], bs.inputs['Normal'])
        return m
    return material


def fuller(plain):
    """柳冠原来只有一根根垂枝，枝头光着，隔湖看像挂面。垂枝加密，冠上部再添一层蓬松的短叶。"""
    def grow(seed):
        wood, twig, (v, f) = plain(seed, strands=1900)
        rng, q = np.random.default_rng(seed + 9), v.reshape(-1, 4, 3)
        z = q[:, 0, 2]
        up = np.flatnonzero(rng.random(len(q)) < np.clip((z - .45) / .30, 0, 1) * .9)
        more = q[np.repeat(up, 2)]
        more = more + rng.normal(0, 1, (len(more), 1, 3)) * (.019, .019, .012)
        mid = more.mean(1, keepdims=True)
        more = mid + (more - mid) * rng.uniform(1.0, 1.5, (len(more), 1, 1))
        q = np.concatenate((q, more)).reshape(-1, 3)
        return wood, twig, (q, np.arange(len(q)).reshape(-1, 4))
    return grow


# ---- 第 12 镜
def uneven(scene, pour, each=JETS[6]):
    """两处落水的水花一样高、一直不变，看着像同一个模子。各自随时间高低起伏。"""
    o = scene.objects['V172 splash']
    from v140_haiyan import LEVEL
    who = np.repeat(np.arange(12), each * 12)

    def update(t):
        pour(t)
        q = np.empty(len(o.data.vertices) * 3, 'f')
        o.data.vertices.foreach_get('co', q)
        q = q.reshape(-1, 3)
        i = np.arange(12)
        k = .80 + .30 * np.sin(t * 5.3 + 2.1 * i) * np.sin(t * 2.2 + 1.3 * i) + .12 * np.sin(t * 9.1 + 4 * i) + .10 * np.sin(5.1 * i)
        q[:, 2] = LEVEL + (q[:, 2] - LEVEL) * k[who]
        o.data.vertices.foreach_set('co', q.ravel())
        o.data.update()
    return update


# ---- 第 15 镜
def shelf(scene):
    """书架原来是几块凸出的实心板，书摞半截陷在板里、半截悬在外面。拆掉凸板，补层板、侧板和底柜，书往里收、稳稳放在层板上。"""
    import bpy
    bpy.context.view_layer.update()
    boxed = lambda o: np.array([o.matrix_world @ c for c in map(__import__('mathutils').Vector, o.bound_box)])
    wood, tiers = bpy.data.materials['Rosewood'], []
    for o in list(scene.objects):
        if o.type != 'MESH' or not o.name.startswith('Cube.') or o.hide_render:
            continue
        b = boxed(o)
        lo, hi = b.min(0), b.max(0)
        if abs(lo[0] + 2.829) < .02 and abs(hi[0] + 1.450) < .02 and abs(lo[1] - 2.16) < .02 and .4 < hi[2] - lo[2] < .5:
            tiers.append(float(lo[2]))
            o.hide_render = o.hide_viewport = True
    tiers.sort()
    assert len(tiers) >= 4, tiers
    front, back, left, right = 1.915, 2.302, -2.925, -1.345

    def board(name, lo, hi, axis):
        lo, hi = np.array(lo), np.array(hi)
        v = [tuple(np.where(k, hi, lo)) for k in ((0, 0, 0), (0, 0, 1), (0, 1, 0), (0, 1, 1), (1, 0, 0), (1, 0, 1), (1, 1, 0), (1, 1, 1))]
        d = bpy.data.meshes.new('V174 ' + name)
        c = (lo + hi) / 2
        d.from_pydata([tuple(np.array(p) - c) for p in v], [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
        d.materials.append(wood)
        o = bpy.data.objects.new('V174 ' + name, d)
        o.location, o['v170_axis'] = c, float(axis)
        m = o.modifiers.new('round', 'BEVEL')
        m.width, m.segments = .004, 2
        scene.collection.objects.link(o)
    pitch = float(np.median(np.diff(tiers)))
    for z in (*tiers, tiers[-1] + pitch):
        board('shelf', (left + .035, front + .012, z - .034), (right - .035, back, z), 0)
    for x in (left, right - .035):
        board('side', (x, front, 0), (x + .035, back, tiers[-1] + pitch + .05), 2)
    board('base', (left + .035, front + .02, .06), (right - .035, back, tiers[0] - .034), 0)
    rng, books = np.random.default_rng(1574), {}
    for o in scene.objects:
        if o.type == 'MESH' and o.name.startswith(('Review hand-bound', 'Review cloth', 'Review page')):
            b = boxed(o)
            lo, hi = b.min(0), b.max(0)
            if lo[0] > -3 and hi[0] < -1.3 and 1.9 < lo[1] < 2.4:
                tier = max(range(len(tiers)), key=lambda i: (tiers[i] <= lo[2] + .02, tiers[i]) if tiers[i] <= lo[2] + .02 else (False, -tiers[i]))
                books.setdefault((tier, round((lo[0] + hi[0]) / 2 / .43 + 5.5)), []).append((lo, hi, o))
    gone = 0
    for (tier, col), rows in sorted(books.items()):
        drop = min(r[0][2] for r in rows) - tiers[tier]
        push = back - .012 - max(r[1][1] for r in rows)
        high = max(r[1][2] for r in rows)
        cut = high - rng.choice((0, 0, .06, .11))       # 几摞矮一两册，不再一般高
        for lo, hi, o in rows:
            o.location.z -= drop
            o.location.y += push + float(rng.uniform(-.004, 0))
            if hi[2] > cut + .012 and lo[2] - tiers[tier] > .05:
                o.hide_render = True
                gone += 1
    print('SHELF', '层', np.round(tiers, 3), '书摞', len(books), '撤去部件', gone, flush=True)


# ---- 第 19 镜
def isle(scene):
    """右侧小岛是一块光坡，岸线笔直、收成尖角：坡上长草，水边补疏密不等的高草和矮丛伸进水里。更远处两棵平顶的非洲树形换成柳。"""
    import bpy
    import v160_fix, v160_summer
    v160_summer.bank(scene, (-32, 166, 22, 199), -73.5, 34000, 1919)
    v160_summer.bank(scene, (5, 95, 70, 150), -73.5, 45000, 1923)        # 亭前坡脚几处露着光坡，补密
    rng, spots = np.random.default_rng(1920), []
    line = np.array(((23.5, 170.5), (21.5, 174), (20.5, 177.5), (19.6, 181), (19.2, 184.5), (18, 188), (16.4, 191.2), (13.5, 194)))      # 朝镜头一侧的水边
    at = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
    for s in (1.2, 3.1, 4.0, 7.2, 8.1, 8.9, 12.4, 15.2, 16.0, 19.3, 20.6, 21.4, 23.2):
        s = s + rng.normal(0, .3)
        x, y = (np.interp(s, at, line[:, k]) for k in (0, 1))
        spots.append((x + rng.uniform(-.5, .9), y + rng.uniform(-.4, .4), rng.uniform(.28, .75), int(rng.integers(35, 120))))
    v160_fix.fringe(scene, spots, 1921)
    low = [o for o in scene.objects if o.name.startswith('V160 bush') and not o.hide_render]
    for i, s in enumerate((2.4, 5.8, 9.6, 10.4, 14.1, 17.6, 18.1, 22.3, 23.6)):
        x, y = (np.interp(s, at, line[:, k]) for k in (0, 1))
        a = low[(i * 37) % len(low)]
        o = bpy.data.objects.new('V174 bush', a.data)
        o.rotation_mode, o.rotation_euler = 'XYZ', (a.rotation_euler.x, a.rotation_euler.y, rng.uniform(0, TAU))
        o.scale, o.location = np.array(a.scale) * rng.uniform(.7, 1.25), (x - rng.uniform(.5, 1.8), y, -72.75)
        scene.collection.objects.link(o)
    v160_fix.willows(scene, lambda b: -330 < b[:, 0].mean() < -170 and 330 < b[:, 1].mean() < 440, (11, 16), 1922)
    print('ISLE', len(spots), flush=True)


def check():
    import v152_rower as rower
    base = rower.use()
    oar = lifted(rower.oar)
    f = np.arange(0, 120, .5)
    z = np.array([tip(base, oar, k)[2] for k in f])
    old = np.array([tip(base, rower.oar, k)[2] for k in f])
    print('叶尖离水：原 %.3f–%.3f，新 %.3f–%.3f，出水占比 %.2f' % (old.min(), old.max(), z.min(), z.max(), (z > 0).mean()))
    top = np.array([oar(k)[0] for k in f])
    print('柄端最低 %.3f，逐半帧最大位移 %.4f' % (top[:, 2].min(), np.linalg.norm(np.diff(top, axis=0), axis=1).max()))


def main():
    if sys.argv[1] == 'check':
        return check()
    n = int(sys.argv[4])
    import v170_look as look, v172_fix, v173_fix
    if n == 5 and 'oar' not in OFF:
        import v140_previs as previs, v152_rower as rower
        rower.oar = lifted(rower.oar)
        v172_fix.splash, v172_fix.CRUISE[5] = spill, (v172_fix.CRUISE[5][0], START)
        aboard = previs.aboard
        previs.aboard = lambda n, scene, slide=0., second=.5: aboard(n, scene, slide, START)
    if n == 19:
        v172_fix.DRIP = False                    # 桨叶不离水，没有水可滴
    if n in (6, 19) and 'lotus' not in OFF:
        import v160_lotus
        v160_lotus.LEAVES, v160_lotus.leaf, v160_lotus.material = 34, leaf, waxy(v160_lotus.material)
    if n == 6 and 'willow' not in OFF:
        import v160_fix, v160_willow
        v160_willow.grow = fuller(v160_willow.grow)
        plain = v160_fix.willows
        v160_fix.willows = lambda scene, want, heights, seed, keep=1.: plain(scene, want, (6.5, 13.5), seed, keep)
    if n == 11 and 'view' not in OFF:
        import v140_test as still
        still.SHOTS[11][1].update({k: v if k == 'lens' else still.b(*v) for k, v in VIEW.items()})
    if n == 12 and 'jets' not in OFF:
        import v150_real
        v172_fix.LOOK[12] = JETS
        v150_real.RINGS = .46, .85
        torrent = v172_fix.torrent
        v172_fix.torrent = lambda scene, plain, k: uneven(scene, torrent(scene, plain, k))
    act = {5: ('oar', soak), 15: ('shelf', shelf), 19: ('isle', isle)}.get(n)
    if act and act[0] not in OFF:
        dress = look.dress

        def more(k, scene):
            r = dress(k, scene)
            act[1](scene)
            return r
        look.dress = more
    v173_fix.main()


if __name__ == '__main__':
    main()
