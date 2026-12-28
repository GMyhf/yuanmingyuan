"""V16.0 荷花：近水几丛，点明盛夏。立叶、浮叶、初开与半开的粉花、花苞、莲蓬，均为程序生成。
圆明园多处种荷有记载，但本片这两处水面的位置、疏密和品种未考，属示意。"""
import math
import numpy as np

LEAVES = 12                                      # 立叶的叶形数


def sheet(p):
    """网格点阵 (行, 列, 3) → 面。"""
    a, b = p.shape[:2]
    i, j = np.meshgrid(np.arange(a - 1), np.arange(b - 1), indexing='ij')
    return p.reshape(-1, 3), np.stack((i * b + j, i * b + j + 1, (i + 1) * b + j + 1, (i + 1) * b + j), -1).reshape(-1, 4)


class Heap:
    def __init__(self):
        self.v, self.f, self.c, self.n = [], [], [], 0

    def add(self, grid, color):
        v, f = sheet(grid)
        self.v.append(v); self.f.append(f + self.n); self.c.append(np.broadcast_to(color, (*grid.shape[:2], 3)).reshape(-1, 3))
        self.n += len(v)

    def tube(self, core, r, color, k=8):
        d = np.gradient(core, axis=0)
        e = np.cross(d, (0, 1., .03)); e /= np.linalg.norm(e, axis=1, keepdims=True)
        g = np.cross(d, e); g /= np.linalg.norm(g, axis=1, keepdims=True)
        a = np.linspace(0, math.tau, k + 1)
        self.add(core[:, None] + np.asarray(r)[:, None, None] * (np.cos(a)[None, :, None] * e[:, None] + np.sin(a)[None, :, None] * g[:, None]), np.array(color))

    def mesh(self, bpy, name, mat):
        me = bpy.data.meshes.new(name)
        v, f, c = np.concatenate(self.v), np.concatenate(self.f), np.concatenate(self.c)
        me.from_pydata(v.tolist(), [], f.tolist())
        me.color_attributes.new('Tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[c, np.ones(len(c))].astype('f').ravel())
        me.materials.append(mat)
        me.shade_smooth()
        return me


def stalk(h, top, rng, color=(.10, .16, .045)):
    t = np.linspace(0, 1, 9)
    bend = rng.normal(0, .07, 2)
    core = np.c_[top[0] * t + bend[0] * np.sin(np.pi * t), top[1] * t + bend[1] * np.sin(np.pi * t), -.35 + (h + .35) * t]
    return core, np.linspace(.0075, .0055, 9), color


def leaf(rng, floating):
    heap = Heap()
    R = rng.uniform(.19, .30) if floating else rng.uniform(.25, .44)
    h = .012 if floating else rng.uniform(.28, 1.05)
    ribs = 21
    a, r = np.linspace(0, math.tau, ribs * 6 + 1), np.r_[.0, .05, np.linspace(.13, 1, 13)]
    A, P = np.meshgrid(a, r)
    k1, k2 = rng.integers(2, 4), rng.integers(5, 8)
    f1, f2, f3 = rng.uniform(0, math.tau, 3)
    edge = 1 + .035 * np.cos(3 * A + f3) + .02 * np.cos(7 * A + f1)
    vein = np.abs(np.cos(A * ribs / 2)) ** 14 * np.clip(P * 6, 0, 1)
    if floating:
        z = .006 * P ** 3 * np.sin(k2 * A + f2) + .010 * np.clip(P - .9, 0, 1) * 10
    else:
        cup = rng.uniform(.10, .34)
        z = cup * P ** 1.6 + .10 * P ** 2.5 * np.sin(k1 * A + f1) + .045 * P ** 4 * np.sin(k2 * A + f2) - .22 * rng.uniform(0, 1) * np.clip(P - .75, 0, 1) - .012 * vein
    q = np.stack((R * P * edge * np.cos(A), R * P * edge * np.sin(A), R * z), -1)
    if not floating:
        tilt, way = rng.uniform(.05, .55), rng.uniform(0, math.tau)
        c, s = math.cos(tilt), math.sin(tilt)
        x, y = q[..., 0] * math.cos(way) + q[..., 1] * math.sin(way), -q[..., 0] * math.sin(way) + q[..., 1] * math.cos(way)
        x, zz = x * c + q[..., 2] * s, -x * s + q[..., 2] * c
        q = np.stack((x * math.cos(way) - y * math.sin(way), x * math.sin(way) + y * math.cos(way), zz), -1)
    top = rng.normal(0, .07, 2) if not floating else np.zeros(2)
    base = np.array((.055, .150, .045)) * rng.uniform(.8, 1.3) + np.array((.03, .02, 0)) * rng.uniform(0, 1)
    col = base * (1 + .9 * vein[..., None]) * (1 + .25 * (1 - np.clip(P * 5, 0, 1)))[..., None]
    old = np.clip((P - .93) / .07, 0, 1)[..., None] * rng.uniform(0, .5)          # 叶缘微黄
    heap.add(q + (*top, h), col * (1 - old) + np.array((.22, .17, .04)) * old)
    if not floating:
        heap.tube(*stalk(h, top, rng))
    return heap


def petal(L, W, open_, turn, curl):
    """一瓣：舟形，基白尖粉。open_ 0 竖直合拢，π/2 平展。"""
    u, w = np.meshgrid(np.linspace(0, 1, 11), np.linspace(-1, 1, 9), indexing='ij')
    half = W * np.sin(np.pi * np.clip(u, 0, 1) ** .72) ** .75 * (1 - .15 * u) + .006 * (1 - u)
    ang = open_ + curl * (u - .35)                                                      # 沿瓣长的弯曲
    step = L / 10
    r = np.cumsum(np.sin(ang), 0) * step
    z = np.cumsum(np.cos(ang), 0) * step
    hollow = .42 * half * (w ** 2)                                                      # 两侧内抱
    x = r - hollow * np.cos(ang)
    y = half * w
    z = z + hollow * np.sin(ang)
    c, s = math.cos(turn), math.sin(turn)
    tint = (np.clip((u - .10) / .85, 0, 1) ** 1.3)[..., None]
    stripe = 1 - .10 * np.abs(np.sin(w * 11))[..., None] * tint
    col = (np.array((.86, .74, .70)) * (1 - tint) + np.array((.80, .150, .270)) * tint) * stripe
    return np.stack((x * c - y * s, x * s + y * c, z), -1), col


def flower(rng, kind):
    heap = Heap()
    h, top = rng.uniform(.75, 1.30), rng.normal(0, .08, 2)
    at = np.array((*top, h))
    heap.tube(*stalk(h, top, rng))
    if kind == 'pod':
        a = np.linspace(0, math.tau, 25)
        for r0, z0, r1, z1, c in ((.012, 0, .048, .062, (.16, .22, .06)), (.048, .062, .046, .070, (.20, .25, .08)), (.046, .070, 0, .066, (.22, .27, .09))):
            heap.add(np.stack([np.stack((r * np.cos(a), r * np.sin(a), np.full_like(a, z)), -1) for r, z in ((r0, z0), (r1, z1))]) + at, np.array(c))
        return heap
    rings = {'open': ((5, .135, .046, 1.28, -.5), (6, .135, .047, .95, -.55), (6, .125, .043, .62, -.6), (5, .11, .038, .34, -.5)),
             'half': ((4, .13, .046, .82, -.8), (6, .13, .046, .45, -.7), (6, .12, .042, .22, -.55)),
             'bud': ((4, .125, .040, .26, -.75), (5, .12, .038, .15, -.45))}[kind]
    for i, (n, L, W, o, curl) in enumerate(rings):
        for j in range(n):
            p, c = petal(L * rng.uniform(.93, 1.07), W, o + rng.normal(0, .06), (j + .5 * i) * math.tau / n + rng.normal(0, .06), curl)
            heap.add(p * 1.12 + at, c)
    if kind == 'open':
        a = np.linspace(0, math.tau, 19)
        heap.add(np.stack([np.stack((r * np.cos(a), r * np.sin(a), np.full_like(a, z)), -1) for r, z in ((.008, 0), (.026, .040), (0, .041))]) + at, np.array((.45, .42, .08)))
        for b in rng.uniform(0, math.tau, 46):
            s = rng.uniform(.030, .050)
            d = np.array((math.cos(b), math.sin(b), 0))
            q = np.array([d * .012, d * (s * .7) + (0, 0, .026), d * s + (0, 0, rng.uniform(.030, .044))]) + at
            side = np.array((-d[1], d[0], 0)) * .0016
            heap.add(np.stack((q - side, q + side), 1), np.array((.75, .52, .10)))
    return heap


def material(bpy):
    m = bpy.data.materials.new('V160 lotus')
    m.use_nodes = True
    t = m.node_tree
    bs, out = t.nodes['Principled BSDF'], t.nodes['Material Output']
    c = t.nodes.new('ShaderNodeVertexColor'); c.layer_name = 'Tint'
    bs.inputs['Roughness'].default_value = .42
    t.links.new(c.outputs[0], bs.inputs['Base Color'])
    tr, mx, gain = t.nodes.new('ShaderNodeBsdfTranslucent'), t.nodes.new('ShaderNodeMixShader'), t.nodes.new('ShaderNodeMix')
    gain.data_type, gain.blend_type, gain.inputs[0].default_value, gain.inputs[7].default_value = 'RGBA', 'MULTIPLY', 1, (1.5, 1.6, .9, 1)
    t.links.new(c.outputs[0], gain.inputs[6]); t.links.new(gain.outputs[2], tr.inputs[0])
    mx.inputs[0].default_value = .38
    t.links.new(bs.outputs[0], mx.inputs[1]); t.links.new(tr.outputs[0], mx.inputs[2]); t.links.new(mx.outputs[0], out.inputs[0])
    return m


def pond(bpy, scene, water, want, count, seed, blooms=.10):
    """want(rng) → 候选 (x, y) 或 None。返回逐秒更新：立叶随风轻摆。"""
    from mathutils import Vector
    rng, mat = np.random.default_rng(seed), material(bpy)
    pool = {'leaf': [leaf(rng, False).mesh(bpy, 'V160 lotus leaf', mat) for _ in range(LEAVES)], 'pad': [leaf(rng, True).mesh(bpy, 'V160 lotus pad', mat) for _ in range(5)],
            'bloom': [flower(rng, k).mesh(bpy, 'V160 lotus ' + k, mat) for k in ('open', 'open', 'open', 'half', 'half', 'bud', 'bud', 'pod')]}
    rows, spots, tries = [], [], 0
    while len(rows) < count and tries < count * 60:
        tries += 1
        q = want(rng)
        if q is None:
            continue
        x, y, thick = q                         # thick 0 丛边 … 1 丛心
        u = rng.random()
        kind = 'bloom' if u < blooms else 'pad' if u < blooms + .12 + .5 * (1 - thick) else 'leaf'
        gap = {'bloom': .16, 'pad': .42, 'leaf': .30}[kind]
        if any((x - a) ** 2 + (y - b) ** 2 < gap * gap for a, b in spots[-1500:]):
            continue
        spots.append((x, y))
        o = bpy.data.objects.new('V160 lotus', pool[kind][int(rng.integers(len(pool[kind])))])
        k = rng.uniform(.85, 1.15) * (.72 + .28 * thick if kind == 'leaf' else 1)
        o.location, o.scale, o.rotation_euler[2] = Vector((x, y, water)), (k, k, k), rng.uniform(0, math.tau)
        scene.collection.objects.link(o)
        rows.append((o, kind != 'pad', rng.uniform(0, math.tau), rng.uniform(.8, 1.25)))
    print('LOTUS', len(rows), flush=True)

    def sway(t):
        for o, stands, phase, rate in rows:
            if stands:
                gust = .012 + .010 * math.sin(t * .7 + o.location.x * .35)
                o.rotation_euler[0] = gust * math.sin(t * 1.9 * rate + phase)
                o.rotation_euler[1] = gust * (.6 + math.sin(t * 1.5 * rate + phase * 1.7))
    return sway
