"""V18.2：按审片意见改六镜。第 7 镜近景水重做，第 11 镜羊首石像换成拢手坐姿，第 15 镜书换成线装册与函套，第 20 镜台基转角补齐，第 21 镜两人补轮廓光，第 23 镜岸灯换成六角绢灯。
第 10–12 镜套在 v181_west 外，第 7 镜套在 v171_fix 外，其余套在 v180_fix 外，用法相同；V182_OFF=water,goat,books,corner,rim,lamp 可逐项关闭。
石像坐身无实物，姿势为示意；书的装帧颜色、岸灯样式、灯光强弱均为艺术处理，**待核**。"""
import json, math, os, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))

OFF = os.environ.get('V182_OFF', '').split(',')
G, TAU = 9.81, math.tau


def solid(name, v, faces, mats, slot=None, smooth=True):
    """faces 可为等边数组或不等边列表；slot 为每面的材质号。"""
    import bpy
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.asarray(v, float).tolist(), [], [list(map(int, f)) for f in faces])
    for m in mats if isinstance(mats, (list, tuple)) else [mats]:
        me.materials.append(m)
    if slot is not None:
        me.polygons.foreach_set('material_index', np.asarray(slot, 'i'))
    me.polygons.foreach_set('use_smooth', np.full(len(me.polygons), smooth))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


# ---- 第 7 镜
def fountain(scene):
    """近景的水原来是管子绕着正弦曲线扭，合焦后像弯钩和玻璃丝。改成每一小段水各按自己的初速飞：出口抖动带到下游就是水束的起伏，
    粗细不匀沿程放大、缩断成团，再甩出大小不一的水珠。出口、落点、飞行时间不变。"""
    import bpy
    out, hit = (np.array(json.loads(scene[k])) for k in ('outlets', 'impacts'))
    rng = np.random.default_rng(5020)            # 与 hydraulic.ribbons 同一串随机数，还原飞行时间
    h = .218 + .081 * abs(out[:, 0]) + rng.uniform(-.09, .16, 10)
    aim = np.array([0.] * 10)
    life = np.sqrt(8 * h / G) * (hit[:, 0] - out[:, 0]) / (aim - out[:, 0])
    a = np.arange(14) * 2.399963
    uv, base = np.stack((np.cos(a), np.sin(a)), 1), np.array((0, 41.77, -7.52))
    p = base + np.column_stack((uv * .79, np.zeros(14)))
    q = base + np.column_stack((uv * rng.uniform(1.69, 2.55, (14, 1)), np.full(14, -8.104 - base[2])))
    start, end = np.vstack((out, p)), np.vstack((hit, q))
    life = np.r_[life, np.sqrt(8 * rng.uniform(.68, 1.64, 14) / G)]
    vel = (end - start) / life[:, None] + np.array((0, 0, G / 2)) * life[:, None]
    for n in ('喷泉 · 十犬射水与鹿座回流', '喷泉 · 飞沫'):
        scene.objects[n].hide_render = True
    print('FOUNTAIN 飞行', life[:10].round(2), '初速', np.linalg.norm(vel[:10], axis=1).round(1), flush=True)
    rng = np.random.default_rng(1820)
    J, WISPS = len(start), 6
    ids = np.r_[np.arange(J), np.repeat(np.arange(10), WISPS)]
    m, N, sides = len(ids), 1000, 12
    wisp = np.r_[np.zeros(J), np.ones(10 * WISPS)][:, None]
    fat = np.r_[rng.uniform(.0125, .0165, 10), rng.uniform(.008, .013, 14), rng.uniform(.0025, .0055, 10 * WISPS)][:, None]
    leave = np.r_[np.zeros(J), rng.uniform(.15, .70, 10 * WISPS)][:, None]       # 散丝从哪里离开主流
    T0, age = life[ids, None], None
    u = np.linspace(0, 1, N)[None]
    age = u * T0

    def waves(count, lo, hi, n):
        return rng.uniform(lo, hi, (n, count)), rng.uniform(0, TAU, (n, count)), rng.normal(0, 1, (n, count)) / math.sqrt(count / 2)
    sway = [waves(5, .8, 4.5, J) for _ in range(3)]          # 出口的抖动：同一股主流与散丝、水珠共用
    own = [waves(5, 1.2, 6., m) for _ in range(3)]
    lump, fine, bend, chop = waves(9, 20, 58, m), waves(6, 60, 130, m), waves(4, 5, 24, m), waves(7, 14, 62, m)

    def noise(w, which, t):
        """t：(行, 点) 的离口时刻 → 同形状的随机起伏，均方根约 1。"""
        f, ph, am = (x[which] for x in w)
        r = np.zeros_like(t)
        for k in range(f.shape[1]):
            r += am[:, k:k + 1] * np.sin(TAU * f[:, k:k + 1] * t + ph[:, k:k + 1])
        return r

    def centre(T):
        born = T - age
        kick = np.stack([noise(w, ids, born) for w in sway], 2) * (.060, .060, .045)
        mine = np.stack([noise(w, np.arange(m), born) for w in own], 2) * (.11, .11, .09) * wisp[..., None]
        late = np.maximum(age - leave * T0, 0)
        c = start[ids, None] + (vel[ids, None] + kick) * age[..., None] + mine * late[..., None]
        c[..., 2] -= G / 2 * age ** 2
        v = vel[ids, None] + kick + mine
        v = v - np.stack((0 * age, 0 * age, G * age), 2)
        return c, v, born
    ring = np.arange(sides) * TAU / sides

    def shape(T):
        c, v, born = centre(T)
        speed = np.linalg.norm(v, axis=2, keepdims=True)
        d = v / speed
        s = np.cross(d, (0, 0, 1.))
        s /= np.linalg.norm(s, axis=2, keepdims=True)
        up = np.cross(s, d)
        grow = np.where(wisp > 0, .55 + 1.5 * np.clip((u - leave) / .5, 0, 1), .10 + 1.25 * np.clip((u - .12) / .75, 0, 1) ** 1.4)
        row = np.arange(m)
        body = 1 + grow * (.62 * noise(lump, row, born) + .24 * noise(fine, row, born)) - .30 * np.clip(u - .55, 0, 1) * (1 - wisp)
        keep = np.clip((u - leave) / .03, 0, 1) * np.clip((1 - u) / .015, 0, 1)
        r = fat * np.sqrt(np.clip(body, 0, 2.6)) * np.sqrt(speed[:, :1, 0] / speed[..., 0]) * keep
        torn = noise(chop, row, born) + 1.8 - 2.6 * np.clip((u - .30) / .6, 0, 1) * (1 - .25 * wisp) - .9 * wisp       # 下游断开：主流成团，散丝成短段
        r = r * np.clip(torn * 2.5, 0, 1) ** .5
        r = np.where(r < fat * .16, 0, r)
        oval = (.10 + .22 * np.clip(u * 1.6, 0, 1)) * noise(bend, row, born)
        prof = 1 + np.clip(oval, -.45, .45)[..., None] * np.cos(2 * ring) + .07 * np.sin(3 * ring + 9 * u[..., None])
        co = c[:, :, None] + (s[:, :, None] * np.cos(ring)[:, None] + up[:, :, None] * np.sin(ring)[:, None]) * (r[..., None] * prof)[..., None]
        return co, v
    k, j = np.meshgrid(np.arange(N - 1), np.arange(sides), indexing='ij')
    quad = np.stack((k * sides + j, k * sides + (j + 1) % sides, (k + 1) * sides + (j + 1) % sides, (k + 1) * sides + j), -1).reshape(-1, 4)
    faces = (quad[None] + (np.arange(m) * N * sides)[:, None, None]).reshape(-1, 4)
    stream, mist = clear('V182 水束', .05, .035), clear('V182 水珠', .10, .03)
    jet = solid('V182 水束', shape(7.)[0].reshape(-1, 3), faces, stream)
    jet.data.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT')

    # 水珠
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1, location=(0, 0, -900))
    o = bpy.context.object
    pearl = np.array([x.co[:] for x in o.data.vertices])
    tri = np.array([p.vertices[:] for p in o.data.polygons])
    bpy.data.objects.remove(o)
    each = 5200
    who = np.r_[np.repeat(np.arange(10), each), np.repeat(np.arange(10, J), 420)]
    D, first = len(who), rng.random(len(who))
    table, gauss = rng.random((65536, 4)), rng.normal(size=(65536, 3))
    land = np.repeat(np.arange(J), 300)
    S, second = len(land), rng.random(J * 300)
    q = D + S
    drops = solid('V182 水珠', np.zeros((q * len(pearl), 3)), (tri[None] + (np.arange(q) * len(pearl))[:, None, None]).reshape(-1, 3), mist)
    drops.data.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT')

    def draw(n, offset, period, T):
        x = offset + T / period
        turn = np.floor(x)
        row = (np.arange(n) * 7 + (turn * 7919).astype(int)) % 65536
        return (x - turn) * period, table[row], gauss[row]
    size = lambda z: np.clip(.0019 * np.exp(.55 * z), .0007, .0075)

    def fly(T):
        old, x, g = draw(D, first, life[who], T)
        born, off = T - old, (.06 + .80 * x[:, 0]) * life[who]
        kick = np.stack([noise(w, who, born[:, None])[:, 0] for w in sway], 1) * (.060, .060, .045)
        far = .07 + .42 * x[:, 1:2] ** 3
        v = vel[who] + kick
        late = np.maximum(old - off, 0)
        c = start[who] + v * old[:, None] + g * far * late[:, None] + .010 * np.roll(g, 1, 1)
        c[:, 2] -= G / 2 * old ** 2
        v = v + g * far * (1, 1, .7)
        v[:, 2] -= G * old
        r = size(np.sqrt(-2 * np.log(np.maximum(x[:, 2], 1e-6))) * np.cos(TAU * x[:, 3])) * (1.15 - .5 * x[:, 1])
        r *= np.clip((old - off) * 40, 0, 1) * np.clip((life[who] - old) * 40, 0, 1)
        t2, y, e = draw(S, second, .55, T)       # 落处反弹
        w = np.column_stack((e[:, :2] * .62, .5 + 1.9 * y[:, 0] ** 1.7))
        c2 = end[land] + e * .035 + w * t2[:, None]
        c2[:, 2] -= G / 2 * t2 ** 2
        w[:, 2] -= G * t2
        r2 = size(1.1 * e[:, 2]) * np.clip(t2 * 40, 0, 1) * np.clip((.55 - t2) * 20, 0, 1) * (c2[:, 2] > -8.12)
        return np.vstack((c, c2)), np.vstack((v, w)), np.r_[r, r2]

    def update(T):
        co, v = shape(T)
        jet.data.vertices.foreach_set('co', co.astype('f').ravel())
        jet.data.attributes['velocity'].data.foreach_set('vector', np.repeat(v * SMEAR, sides, 1).reshape(-1, 3).astype('f').ravel())
        jet.data.update()
        c, v, r = fly(T)
        d = v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6)
        ball = pearl[None] + d[:, None] * (d @ pearl.T)[..., None] * .22
        drops.data.vertices.foreach_set('co', (c[:, None] + ball * r[:, None, None]).astype('f').ravel())
        drops.data.attributes['velocity'].data.foreach_set('vector', np.repeat(v * SMEAR, len(pearl), 0).astype('f').ravel())
        drops.data.update()
    return update


SMEAR = float(os.environ.get('V182_SMEAR', .22))             # 拖影只取水速的两成：按整个 180 度快门会抹成丝絮


def clear(name, milk, rough):
    """清水：略带气泡的白，投影按透明算。"""
    import bpy
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    bs, end = t.nodes['Principled BSDF'], next(k for k in t.nodes if k.type == 'OUTPUT_MATERIAL')
    for k, v in {'Base Color': (.95, .965, .96, 1), 'Roughness': rough, 'IOR': 1.333, 'Transmission Weight': 1 - milk}.items():
        bs.inputs[k].default_value = v
    path, thin, mix = (t.nodes.new('ShaderNode' + k) for k in ('LightPath', 'BsdfTransparent', 'MixShader'))
    thin.inputs[0].default_value = .84, .86, .865, 1
    t.links.new(path.outputs['Is Shadow Ray'], mix.inputs[0])
    t.links.new(bs.outputs[0], mix.inputs[1])
    t.links.new(thin.outputs[0], mix.inputs[2])
    t.links.new(mix.outputs[0], end.inputs['Surface'])
    return m


# ---- 第 11 镜
def goat(scene):
    """羊首这尊的右手从胸口直伸出来，左袖口是个空洞，里面又露出一只手。借老虎那尊拢手的袍子，左右翻过来；接缝处的细缝用原袍身垫实。"""
    import bpy
    import v160_statue as st
    data = np.load('out/v141/zodiac.npz')
    name = {str(data[k][0]): k.split('/')[0] for k in data.files if k.endswith('/kind') and str(data[k][1]) == 'body'}
    old, frame = scene.objects['V160 robe goat'], data[name['goat'] + '/frame']
    world = lambda p: p @ frame[:, :3].T + frame[:, 3]
    new, flip = np.load(Path(st.FOLDER) / 'tiger.npz'), np.array((-1, 1, 1))
    mat = old.data.materials[0]
    tint = np.array(old.data.color_attributes['Tint'].data[0].color[:])
    dip = new['relief'] / .0055
    p, tri, lab = st.load(data, name['tiger'])
    ids, count = np.unique(lab, return_counts=True)
    tri = tri[lab[tri[:, 0]] == ids[count.argmax()]]
    used, back = np.unique(tri), np.zeros(len(p), int)
    back[used] = np.arange(len(used))
    p, tri = p[used], back[tri]
    nor = np.zeros_like(p)                       # 原袍身往里收一厘米半，只在缝里看得见
    f = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])
    for i in range(3):
        np.add.at(nor, tri[:, i], f)
    nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
    if ((p - p.mean(0)) * nor).sum() < 0:
        nor = -nor
    p = p - nor * .010
    for o in scene.objects:
        if o.name.startswith('V160') and o.name.split()[2:3] == ['goat']:
            o.hide_render = o.hide_viewport = True
    for label, v, face, shade in (('V182 robe goat', new['co'].astype(float), new['face'], 1.14 - .58 * np.clip(dip, 0, 1) + .16 * np.clip(-dip, 0, 1)), ('V182 lining goat', p, tri, np.full(len(p), .70))):
        o = solid(label, world(v * flip), np.asarray(face)[:, ::-1], mat)
        o.data.color_attributes.new('Tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.tile(tint, len(v)).astype('f'))
        o.data.attributes.new('Relief', 'FLOAT', 'POINT').data.foreach_set('value', np.asarray(shade, 'f'))
        if 'robe' in label:
            o.modifiers.new('fine', 'SUBSURF').render_levels = 1
    print('GOAT', len(new['co']), len(p), flush=True)


# ---- 第 15 镜
def stuff(name, color, rough=.85, grain=None):
    """布、纸：grain=(尺度三向, 深浅) 时加细纹。"""
    import bpy
    m = bpy.data.materials.new('V182 ' + name)
    m.use_nodes = True
    t = m.node_tree
    bs = t.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value, bs.inputs['Roughness'].default_value, bs.inputs['Specular IOR Level'].default_value = (*color, 1), rough, .25
    if grain:
        geo, size, no, ramp = (t.nodes.new('ShaderNode' + k) for k in ('TexCoord', 'VectorMath', 'TexNoise', 'ValToRGB'))
        size.operation, size.inputs[1].default_value = 'MULTIPLY', grain[0]
        no.inputs['Scale'].default_value, no.inputs['Detail'].default_value = 1, 3
        lo, hi = (tuple(min(1, c * k) for c in color) + (1,) for k in (1 - grain[1], 1 + grain[1]))
        e = ramp.color_ramp.elements
        e[0].position, e[0].color, e[1].position, e[1].color = .32, lo, .68, hi
        for a, b in ((geo.outputs['Object'], size.inputs[0]), (size.outputs[0], no.inputs['Vector']), (no.outputs[0], ramp.inputs[0]), (ramp.outputs[0], bs.inputs['Base Color'])):
            t.links.new(a, b)
        bump = t.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = .5, .0008
        t.links.new(no.outputs[0], bump.inputs['Height'])
        t.links.new(bump.outputs[0], bs.inputs['Normal'])
    return m


def grid(n):
    """中空方盒的点（-1…1）与面。"""
    x, y, z = (np.linspace(-1, 1, k) for k in n)
    pts, faces, look = [], [], {}

    def at(i, j, k):
        if (i, j, k) not in look:
            look[i, j, k] = len(pts)
            pts.append((x[i], y[j], z[k]))
        return look[i, j, k]
    a, b, c = n
    for i in range(a - 1):
        for j in range(b - 1):
            faces += [(at(i, j, c - 1), at(i + 1, j, c - 1), at(i + 1, j + 1, c - 1), at(i, j + 1, c - 1)), (at(i, j + 1, 0), at(i + 1, j + 1, 0), at(i + 1, j, 0), at(i, j, 0))]
    for k in range(c - 1):
        for i in range(a - 1):
            faces += [(at(i, 0, k), at(i + 1, 0, k), at(i + 1, 0, k + 1), at(i, 0, k + 1)), (at(i + 1, b - 1, k), at(i, b - 1, k), at(i, b - 1, k + 1), at(i + 1, b - 1, k + 1))]
        for j in range(b - 1):
            faces += [(at(0, j + 1, k), at(0, j, k), at(0, j, k + 1), at(0, j + 1, k + 1)), (at(a - 1, j, k), at(a - 1, j + 1, k), at(a - 1, j + 1, k + 1), at(a - 1, j, k + 1))]
    return np.array(pts), faces


def slab(w, d, h, rng, bow=.0012, n=(9, 13, 3)):
    """软书芯：四边略参差、中间略鼓的薄块，底在 z=0。返回点与面。"""
    p, faces = grid(n)
    s, t, ph = rng.normal(0, 1, 2), rng.normal(0, 1, 2), rng.uniform(0, TAU, 2)
    top = (p[:, 2] + 1) / 2
    lift = bow * (s[0] * np.sin(p[:, 0] * 2.1 + ph[0]) + s[1] * np.sin(p[:, 1] * 2.7 + ph[1]))
    edge = 1 - .003 * (1 - np.cos(top * TAU)) * rng.uniform(.3, 1)
    q = np.stack((p[:, 0] * w / 2 * edge + .0006 * t[0] * top, p[:, 1] * d / 2 * edge + .0006 * t[1] * top, top * h + lift * top * .7 + .3 * lift), 1)
    return q, faces


def wrap(core, thick, n=(9, 13, 3)):
    """贴着书芯顶面的一张皮：点的次序与 slab 相同。"""
    p, faces = grid(n)
    key = np.unique(p[:, :2].round(6), axis=0, return_inverse=True)[1].ravel()
    top = np.zeros(key.max() + 1)
    at = p[:, 2] > .99
    top[key[at]] = core[at, 2]
    return np.column_stack((core[:, :2] * 1.002, top[key] + (p[:, 2] + 1) / 2 * thick)), faces


def pile(mats, rng, cover, kind, count, w=.172, d=.272):
    """一摞书：kind 为 '册'（一册册线装）或 '函'（布套裹着，两头露书口）。书脊在 +x 侧。返回点、面、材质号、总高。"""
    V, F, M, z = [], [], [], 0.

    def add(p, f, m):
        b = sum(len(v) for v in V)
        V.append(p)
        F.extend(tuple(i + b for i in q) for q in f)
        M.extend([m] * len(f))
    turn = lambda p, a, dx, dy, up: np.stack((p[:, 0] * math.cos(a) - p[:, 1] * math.sin(a) + dx, p[:, 0] * math.sin(a) + p[:, 1] * math.cos(a) + dy, p[:, 2] + up), 1)
    for i in range(count):
        a, dx, dy = rng.normal(0, .028), *rng.normal(0, .0035, 2)
        if kind == '函':
            h = rng.uniform(.040, .052)
            put = lambda p: turn(p, a * .5, dx, dy, z)
            deep, inner = .0028, int(rng.integers(4, 7))
            for k in range(inner):               # 函内若干册，书根处看得见分册
                t = (h - .0056) / inner
                core, f = slab(w - rng.uniform(.001, .004), d * rng.uniform(.975, .99), t - .0009, rng, .0002)
                shift = np.array((rng.normal(0, .0006), rng.normal(0, .001), deep))
                add(put(core + shift), f, 0)
                leaf, f = wrap(core, .0004)
                add(put(leaf + shift), f, 4)
                deep += t
            for x0, x1, z0, z1 in ((-w / 2 - .003, w / 2 + .003, 0, .0026), (-w / 2 - .003, w / 2 + .003, h - .0026, h), (-w / 2 - .003, -w / 2 - .0004, .002, h - .002), (w / 2 + .0004, w / 2 + .003, .002, h - .002)):
                p, f = slab(x1 - x0, d * .996, z1 - z0, rng, 0, (2, 2, 2))
                add(put(p + ((x0 + x1) / 2, 0, z0)), f, cover)
            p, f = slab(.030, d * .58, .0006, rng, 0, (2, 2, 2))       # 题签
            add(put(p + (-w * .33, d * .12, h)), f, 1)
            for y in (-.28, .28):                # 骨签
                p, f = slab(.030, .0052, .0032, rng, 0, (2, 2, 2))
                add(put(np.stack((-w / 2 - .0044 + p[:, 2], p[:, 1] + y * d, p[:, 0] + h * .55), 1)), f, 1)
        else:
            h = rng.uniform(.0075, .0125)
            put = lambda p: turn(p, a, dx, dy, z)
            core, f = slab(w, d, h, rng)
            add(put(core), f, 0)
            leaf, f = wrap(core, .0009)          # 书皮贴着书芯，薄薄一张，不出沿
            add(put(leaf), f, cover)
            add(put(leaf - (0, 0, h)), f, cover)
            p, f = slab(.026, d * .60, .0005, rng, 0, (2, 2, 2))
            add(put(p + (-w * .36, d * .13, h + .0016)), f, 1)
            x = w / 2 - .011                     # 四眼订线
            holes = np.array((-.44, -.17, .17, .44)) * d
            for y0, y1 in zip(holes[:-1], holes[1:]):
                p, f = slab(.0012, y1 - y0, .0008, rng, 0, (2, 2, 2))
                add(put(p + (x, (y0 + y1) / 2, h + .0014)), f, 2)
            for y in holes:
                p, f = slab(.011, .0012, .0008, rng, 0, (2, 2, 2))
                add(put(p + (x + .0055, y, h + .0014)), f, 2)
                p, f = slab(.0008, .0012, h, rng, 0, (2, 2, 2))
                add(put(p + (w / 2 + .0004, y, 0)), f, 2)
        z += h + .0006
    return np.vstack(V), F, M, z


def books(scene):
    """书原是厚纸芯夹两块挑出来的硬板，像西式精装。案头换成一摞线装薄册、两函布套；架上平放成摞，书根朝外，厚薄、颜色错开。"""
    import bpy
    from mathutils import Vector
    mats = [stuff('书口', (.60, .50, .335), .9, ((3, 3, 1500), .22)), stuff('题签', (.66, .57, .41), .9), stuff('订线', (.62, .58, .50), .8),
            stuff('石青布', (.030, .052, .098), .92, ((900, 900, 900), .25)), stuff('磁青纸', (.045, .060, .085), .8, ((60, 60, 60), .18)),
            stuff('栗壳纸', (.155, .088, .042), .8, ((60, 60, 60), .2)), stuff('古色纸', (.37, .285, .165), .85, ((60, 60, 60), .16)), stuff('秋香绫', (.19, .155, .070), .9, ((700, 700, 700), .2))]
    bpy.context.view_layer.update()
    span = lambda o: np.array([o.matrix_world @ Vector(c) for c in o.bound_box])
    rng = np.random.default_rng(1582)

    def put(x, y, z, turn, *what):
        v, f, m, h = pile(mats, rng, *what)
        o = solid('V182 books', v, f, mats, m, False)
        o.location, o.rotation_euler = (x, y, z), (0, 0, turn)
        return h
    desk = [o for o in scene.objects if o.type == 'MESH' and not o.hide_render and o.data.materials and o.data.materials[0] and o.data.materials[0].name in ('Paper', 'Indigo', 'V170 sheet')
            and (span(o).min(0) > (-1.30, .05, .95)).all() and (span(o).max(0) < (-.70, .60, 1.28)).all()]
    level = min(span(o)[:, 2].min() for o in desk)
    for o in desk:
        o.hide_render = True
    a = -1.50                                    # 书脊朝左后，书口、书根对着镜头
    h = put(-1.085, .335, level, a, 3, '函', 2)
    put(-1.080, .330, level + h, a + .07, 5, '册', 3)
    put(-.855, .325, level, a - .05, 4, '册', 5)
    shelf = {}
    for o in scene.objects:
        if o.type in ('MESH', 'CURVE') and o.name.startswith('Review '):
            b = span(o)
            lo, hi = b.min(0), b.max(0)
            if lo[0] > -3 and hi[0] < -1.2 and 1.8 < lo[1] < 2.4:
                if not o.hide_render and 'pages' in o.name:
                    shelf.setdefault((round((lo[0] + hi[0]) / 2 / .43), round(lo[2] / .46 - .1)), []).append((lo, hi))
                o.hide_render = True
    for (col, tier), rows in sorted(shelf.items()):
        lo, hi = np.min([r[0] for r in rows], 0), np.max([r[1] for r in rows], 0)
        z = lo[2] - .004
        for x in (lo[0] + .095, lo[0] + .285):
            kind = '函' if rng.random() < .45 else '册'
            count = int(rng.integers(1, 4)) if kind == '函' else int(rng.integers(4, 12))
            if rng.random() < .1:
                continue
            put(x + rng.normal(0, .006), 2.085 + rng.normal(0, .008), z, rng.normal(0, .03), int(rng.choice((3, 3, 4, 7)) if kind == '函' else rng.choice((4, 5, 6, 6))), kind, count)
    print('BOOKS 案头撤', len(desk), '架上', len(shelf), {k: round(float(min(r[0][2] for r in v)), 3) for k, v in shelf.items()}, flush=True)


# ---- 第 20 镜
def corner(scene):
    """台基转角处相邻两面各按自己的线脚进出，没有对接，留下一条通高的缺口，看着是黑缝。把两面的端点都移到斜接的交点。"""
    o = scene.objects['Garden.004']
    me, W = o.data, np.array(o.matrix_world)
    co = np.empty(len(me.vertices) * 3, 'f')
    me.vertices.foreach_get('co', co)
    v = co.reshape(-1, 3).astype(float) @ W[:3, :3].T + W[:3, 3]
    me.calc_loop_triangles()
    tri = np.empty(len(me.loop_triangles) * 3, 'i')
    me.loop_triangles.foreach_get('vertices', tri)
    tri = tri.reshape(-1, 3)
    g = np.unique(v.round(3), axis=0, return_inverse=True)[1].ravel()
    lab, t = np.arange(g.max() + 1), g[tri]
    while True:
        was, low = lab.copy(), lab[t].min(1)
        for i in range(3):
            np.minimum.at(lab, t[:, i], low)
        lab = lab[lab]
        if (lab == was).all():
            break
    lab, n = lab[g], 0
    for k, size in zip(*np.unique(lab, return_counts=True)):
        if size not in (112, 224, 336):
            continue
        ids = np.flatnonzero(lab == k)
        p = v[ids]
        top = p[:, 2].max()
        ends = np.unique(p[abs(p[:, 2] - top + .95) < .011][:, :2].round(3), axis=0)          # 线脚收放为零的一圈，即轮廓转角
        for z in np.unique(p[:, 2].round(3)):
            row = ids[abs(p[:, 2] - z) < .002]
            for c in ends:
                d = v[row][:, :2] - c
                x, y = row[(abs(d[:, 1]) < .002) & (abs(d[:, 0]) > .01) & (abs(d[:, 0]) < .14)], row[(abs(d[:, 0]) < .002) & (abs(d[:, 1]) > .01) & (abs(d[:, 1]) < .14)]
                if len(x) and len(y):
                    at = v[x[0], 0], v[y[0], 1]
                    v[x, :2] = v[y, :2] = at
                    n += 1
    me.vertices.foreach_set('co', ((v - W[:3, 3]) @ np.linalg.inv(W[:3, :3]).T).astype('f').ravel())
    me.update()
    print('CORNER', n, flush=True)


# ---- 第 23 镜
def lamps(scene):
    """岸灯原是细杆顶一个白球，像现代庭院灯。换成六角绢灯：木架、翘檐小顶、垂座，绢面中间亮、上下收暗；各盏明暗略有差别。"""
    import bpy
    import v140_test as still
    balls = [o for o in scene.objects if o.name.startswith('V14 window glow shore')]
    wood = still.dark('lamp frame', (.055, .018, .010))
    silk = bpy.data.materials.new('V182 绢灯')
    silk.use_nodes = True
    t = silk.node_tree
    bs = t.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value, bs.inputs['Roughness'].default_value = (.55, .36, .17, 1), .9
    geo, cut, ramp, info, vary = (t.nodes.new('ShaderNode' + k) for k in ('TexCoord', 'SeparateXYZ', 'ValToRGB', 'ObjectInfo', 'MapRange'))
    e = ramp.color_ramp.elements
    e[0].position, e[0].color, e[1].position, e[1].color = .0, (.50, .12, .020, 1), 1., (.34, .075, .012, 1)
    mid = e.new(.42)
    mid.color = 1, .47, .145, 1
    vary.inputs['To Min'].default_value, vary.inputs['To Max'].default_value = .85 * GLOW, 1.25 * GLOW
    for a, b in ((geo.outputs['Generated'], cut.inputs[0]), (cut.outputs[2], ramp.inputs[0]), (ramp.outputs[0], bs.inputs['Emission Color']), (info.outputs['Random'], vary.inputs[0]), (vary.outputs[0], bs.inputs['Emission Strength'])):
        t.links.new(a, b)
    ang = np.arange(6) * TAU / 6 + .3
    ring = lambda r, z: np.column_stack((r * np.cos(ang), r * np.sin(ang), np.full(6, z)))
    band = lambda k: [(k * 6 + i, k * 6 + (i + 1) % 6, (k + 1) * 6 + (i + 1) % 6, (k + 1) * 6 + i) for i in range(6)]
    body = np.vstack((ring(.150, -.20), ring(.190, -.02), ring(.178, .18)))
    me = bpy.data.meshes.new('V182 silk')
    me.from_pydata(body.tolist(), [], band(0) + band(1))
    me.materials.append(silk)
    V, F = [], []

    def add(p, f):
        b = sum(map(len, V))
        V.append(np.asarray(p))
        F.extend(tuple(i + b for i in q) for q in f)
    rows = [(.05, .44), (.06, .36), (.15, .29), (.275, .215), (.285, .195), (.19, .18)]       # 小顶：宝珠座、坡面、檐口
    add(np.vstack([ring(r, z) for r, z in rows]), sum((band(k) for k in range(len(rows) - 1)), []) + [tuple(range(6))])
    rows = [(.155, -.19), (.175, -.205), (.165, -.235), (.07, -.275), (.035, -.33), (.035, -1.45)]
    add(np.vstack([ring(r, z) for r, z in rows]), sum((band(k) for k in range(len(rows) - 1)), []))
    for i in range(6):                           # 六根立柱，沿灯身折线
        for lo, hi in ((0, 1), (1, 2)):
            a, b = body[lo * 6 + i] * (1.015, 1.015, 1), body[hi * 6 + i] * (1.015, 1.015, 1)
            s, w = np.array((-math.sin(ang[i]), math.cos(ang[i]), 0)) * .011, np.array((math.cos(ang[i]), math.sin(ang[i]), 0)) * .011
            add([a - s - w, a + s - w, a + s + w, a - s + w, b - s - w, b + s - w, b + s + w, b - s + w], [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    for k, z in ((0, -.19), (1, -.02), (2, .17)):            # 上中下三道横枋
        r = (.150, .190, .178)[k]
        add(np.vstack((ring(r * 1.03, z - .010), ring(r * 1.03, z + .010))), band(0))
    hood = bpy.data.meshes.new('V182 lamp frame')
    hood.from_pydata(np.vstack(V).tolist(), [], F)
    hood.materials.append(wood)
    for o in scene.objects:
        if o.name.startswith('V160 shore post'):
            o.hide_render = True
    for o in balls:
        o.data, o.scale = me, (1, 1, 1)
        q = bpy.data.objects.new('V182 lamp frame', hood)
        q.location, q.visible_shadow = o.location, False     # 灯架太细，投影只添噪点
        scene.collection.objects.link(q)
    print('LAMPS', len(balls), flush=True)


GLOW = float(os.environ.get('V182_GLOW', 2.6))
RIM = json.loads(os.environ.get('V182_RIM', '{"dusk": 6.0, "back": 2.6, "ev": 0.55}'))         # 第 21 镜：廊外暮色、近灯照背、整体提亮（档）
ACTS = {11: (('goat', goat),), 15: (('books', books),), 20: (('corner', corner),), 23: (('lamp', lamps),)}


def main():
    n = int(sys.argv[4])
    if n in (7, 8, 9):
        import v141_dashuifa as film9, v171_fix
        plain = film9.install

        def install(bpy, scene, shot=9):
            move = plain(bpy, scene, shot)
            if shot != 7 or 'water' in OFF:
                return move
            pour = fountain(scene)

            def update(frame):
                move(frame)
                pour(frame / 24)
            return update
        film9.install = install
        return v171_fix.main()
    if n in (10, 11, 12):
        import v181_west as entry
    else:
        import v180_fix as entry
    import v140_previs as previs
    if n == 21 and 'rim' not in OFF:
        import v177_fix, v179_fix
        v179_fix.DUSK['power'] *= RIM['dusk']
        v177_fix.BACK *= RIM['back']
        previs.still.SHOTS[21][1]['ev'] += RIM['ev']
    run = previs.main

    def go():                                    # 等各层都装好，再套在最外面
        old = previs.setup

        def setup(k, scene):
            updates = old(k, scene)
            for key, act in ACTS.get(k, ()):
                if key not in OFF:
                    act(scene)
            return updates
        previs.setup = setup
        run()
    previs.main = go
    entry.main()


if __name__ == '__main__':
    main()
