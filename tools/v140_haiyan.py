"""V14 第 11、12 镜近景：十二生肖坐像换近景级网格，喷泉水柱与水滴重做。造型出自 src/sculpt/zodiac.js；水滴形态为艺术处理。
V14.1 把兽首抬起、转正，使口部朝向水柱（原来羊低头 17 度、偏 11 度，水却向上喷）。原像俯仰无从核对，属推定。
打包石像（在有 generated/ 的机器上）：python v140_haiyan.py pack <场景旧顶点.npz> <generated 目录> <输出.npz>
渲染时由 v140_previs 调用 statues(scene)、water(scene)。"""
import json, struct, sys
from pathlib import Path
import numpy as np

G = 9.8
LEVEL = -15.29                                   # 池面，与 haiyan_v1 的落点一致
HEAD, NECK, SCALE = np.array((0, .8, .075)), np.array((0, .625, -.03)), 1.3      # zodiac.js 的颅中心、颈根和兽首放大
KIND = ('rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake', 'horse', 'goat', 'monkey', 'rooster', 'dog', 'pig')
NOD = -.16                                       # 抬头约 9 度；水柱出口约 26 度，嘴不必完全对齐
# 各首原俯仰、原偏转、颈顶（局部）、颈半径，抄自 zodiac.js
POSE = {'rat': (.1, .15, (-.045, -.07), .06), 'ox': (.15, -.1, (-.07, -.1), .075), 'tiger': (.08, 0, (-.06, -.07), .07), 'rabbit': (.12, .2, (-.045, -.07), .06),
        'dragon': (0, .1, (-.05, -.09), .065), 'snake': (-.05, -.15, (-.03, -.075), .05), 'horse': (.4, .25, (-.055, -.12), .068), 'goat': (.3, -.2, (-.05, -.085), .06),
        'monkey': (0, .1, (-.055, -.05), .06), 'rooster': (0, -.1, (-.065, -.035), .052), 'dog': (.1, -.25, (-.045, -.085), .06), 'pig': (.15, .12, (-.06, -.085), .08)}
SHUTTER = .5                                     # 水滴拖影占 180° 快门位移的比例；全长近景里会细得看不见


def geo(path):
    """读 src/core/cache.js 的 GEO1 烘焙文件。"""
    b = Path(path).read_bytes()
    magic, h = struct.unpack('>II', b[:8])
    assert magic == 0x47454f31, path
    head, base = json.loads(b[8:8 + h]), (8 + h + 3) // 4 * 4
    kind = dict(Float32Array='<f4', Uint32Array='<u4', Uint16Array='<u2', Int8Array='i1', Uint8Array='u1')
    r = {a['name']: np.frombuffer(b, kind[a['type']], a['count'], base + a['offset']).reshape(-1, a['itemSize']) for a in head['attrs']}
    i = head['index']
    r['index'] = np.frombuffer(b, kind[i['type']], i['count'], base + i['offset']).reshape(-1, 3)
    return r


def fit(a, b):
    """相似变换 b = s·R·a + t，返回最大误差。"""
    ca, cb = a.mean(0), b.mean(0)
    u, s, v = np.linalg.svd((b - cb).T @ (a - ca))
    d = np.diag([1, 1, np.sign(np.linalg.det(u @ v))])
    r = u @ d @ v
    k = np.trace(np.diag(s) @ d) / ((a - ca) ** 2).sum()
    t = cb - k * r @ ca
    return k, r, t, abs(k * a @ r.T + t - b).max()


def pack(old, folder, out):
    """场景里的旧网格就是远景级烘焙，逐点对应；用它求出每尊的摆放，再把近景级网格放到同一位置。"""
    old, store = np.load(old), {}
    far = {p.stem: geo(p) for p in Path(folder).glob('zodiac-*-l2-*.bin')}
    for name in old.files:
        if name == 'line':
            continue
        v = old[name]
        key, k, r, t, e = min(((n, *fit(g['position'].astype(float), v)) for n, g in far.items() if len(g['position']) == len(v)), key=lambda x: x[-1])
        assert e < .001, (name, key, e)
        _, kind, _, _, part = key.split('-')
        near = geo(next(Path(folder).glob(f'zodiac-{kind}-l0-*-{part}.bin')))
        store |= {f'{name}/co': (k * near['position'].astype(float) @ r.T + t).astype('f4'), f'{name}/tri': near['index'].astype('i4'), f'{name}/aux': near['aux'],
                  f'{name}/frame': np.column_stack((k * r, t)), f'{name}/kind': np.array([kind, part])}
        print(name, kind, part, len(v), '->', len(near['position']), round(e * 1000, 3), 'mm', flush=True)
    np.savez(out, **store)


def raised(kind, p):
    """兽首抬起转正：p 为 zodiac.js 的名义坐标（+y 上、+z 前）。绕颈顶转，颈部自领口起渐变，领口不动。"""
    pitch, yaw, neck, radius = POSE[kind]
    turn = lambda y, x: np.array(((np.cos(y), 0, np.sin(y)), (0, 1, 0), (-np.sin(y), 0, np.cos(y)))) @ np.array(((1, 0, 0), (0, np.cos(x), -np.sin(x)), (0, np.sin(x), np.cos(x))))
    top = HEAD + turn(yaw, pitch) @ np.array((0, *neck)) * SCALE
    axis = top - NECK
    s = np.clip((p - NECK) @ axis / (axis @ axis), 0, 1)
    away = np.linalg.norm(p - NECK - s[:, None] * axis, axis=1) / radius
    w = np.maximum(s, np.clip((away - 1.25) / .6, 0, 1))
    w = (w * w * (3 - 2 * w))[:, None]
    # 分四小步插值旋转，避免大角度线性混合把颈部压扁
    q = p.astype(float)
    now = turn(yaw, pitch)
    for i in range(1, 5):
        to = turn(yaw * (1 - i / 4), pitch + (NOD - pitch) * i / 4)
        q = q * (1 - w) + ((q - top) @ (to @ now.T).T + top) * w
        now = to
    return q


def solid(scene, name, co, tri, mat):
    import bpy
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(co))
    me.vertices.foreach_set('co', np.asarray(co, 'f').ravel())
    me.loops.add(tri.size)
    me.loops.foreach_set('vertex_index', np.asarray(tri, 'i4').ravel())
    me.polygons.add(len(tri))
    me.polygons.foreach_set('loop_start', np.arange(0, tri.size, tri.shape[1], dtype='i4'))
    me.update(calc_edges=True)
    me.shade_smooth()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o


PACK = 'out/v141/zodiac.npz'


def statues(scene, pack=PACK):
    import bpy
    data = np.load(pack)
    for name in sorted({k.split('/')[0] for k in data.files}):
        old = scene.objects[name]
        mat = old.data.materials[0].copy()
        bronze = mat.get('family') == 'zodiac-bronze'
        co, aux = data[f'{name}/co'], data[f'{name}/aux'].astype('f') / 255
        kind, part = data[f'{name}/kind']
        if part == 'head':
            m = data[f'{name}/frame']
            local = np.linalg.solve(m[:, :3], (co - m[:, 3]).T).T
            co = (raised(str(kind), local) @ m[:, :3].T + m[:, 3]).astype('f')
        o = solid(scene, 'V14 ' + name, co, data[f'{name}/tri'], mat)
        src = np.empty(len(old.data.vertices) * 4, 'f')
        old.data.color_attributes['Tint'].data.foreach_get('color', src)
        o.data.color_attributes.new('Tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.tile(np.median(src.reshape(-1, 4), 0), len(co)).astype('f'))
        # 凹处积暗、棱上磨亮：衣褶和毛绺在散射光里才读得出
        shade = (1 if bronze else 1.22) - (.72 if bronze else .62) * np.clip(aux[:, 0] * 1.25, 0, 1) + (.55 if bronze else .28) * aux[:, 1]
        o.data.attributes.new('Relief', 'FLOAT', 'POINT').data.foreach_set('value', shade.astype('f'))
        t = mat.node_tree
        bs = t.nodes['Principled BSDF']
        at, mul = t.nodes.new('ShaderNodeAttribute'), t.nodes.new('ShaderNodeVectorMath')
        at.attribute_name, mul.operation = 'Relief', 'SCALE'
        base = bs.inputs['Base Color'].links[0].from_socket
        t.links.new(base, mul.inputs[0])
        t.links.new(at.outputs['Fac'], mul.inputs['Scale'])
        t.links.new(mul.outputs[0], bs.inputs['Base Color'])
        if bronze:
            bs.inputs['Roughness'].default_value = .38
        bpy.data.objects.remove(old)
    print('STATUES', len({k.split('/')[0] for k in data.files}), flush=True)


def rim(scene, n):
    """逆光补一盏暖灯，艺术处理：晨光被楼身挡住，石像衣褶和水线都读不出来。"""
    import bpy
    from mathutils import Vector
    at, to, size, power = {11: ((45.6, 14.4, -8.2), (47.0, 10.6, -12.6), .7, 900), 12: ((49.6, 6.6, -12.4), (45.4, 4.7, -15.1), .8, 210)}[n]
    lamp = bpy.data.lights.new('V14 rim', 'AREA')
    lamp.size, lamp.energy, lamp.color = size, power, (1, .80, .58)
    o = bpy.data.objects.new('V14 rim', lamp)
    o.location, o.rotation_euler = at, (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = o.visible_volume_scatter = False
    scene.collection.objects.link(o)


def rings(scene, feet, reach=1.5):
    """落点周围的同心细浪：借池水材质，边缘沉到水面以下。返回逐帧函数。"""
    import bpy
    from mathutils import Vector
    R, S = 230, 120
    q, a = np.meshgrid(np.linspace(.004, reach, R), np.arange(S) * 2 * np.pi / S, indexing='ij')
    flat = np.stack((q * np.cos(a), q * np.sin(a), 0 * q), -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(R - 1), np.arange(S), indexing='ij')
    quad = np.stack((i * S + j, (i + 1) * S + j, (i + 1) * S + (j + 1) % S, i * S + (j + 1) % S), -1).reshape(-1, 4)
    q, a = q.ravel(), a.ravel()
    fade = np.exp(-q / .42) * np.clip(q / .06, 0, 1) * np.clip((reach - q) / .5, 0, 1)
    sink = .02 * np.clip((q - reach + .25) / .25, 0, 1) ** 2
    rows, graph = [], bpy.context.evaluated_depsgraph_get()
    for n, foot in enumerate(feet):
        ok, hit, _, _, pool, _ = scene.ray_cast(graph, Vector((foot[0] - .55, foot[1], LEVEL + .5)), Vector((0, 0, -1)))
        mat = pool.data.materials[0] if ok else None
        if not ok or mat.get('family') != 'water' or abs(hit.z - LEVEL) > .3:
            continue
        o = solid(scene, 'V14 rings', flat + (foot[0], foot[1], hit.z), quad, mat)
        if 'Tint' in pool.data.color_attributes:
            c = np.empty(len(pool.data.color_attributes['Tint'].data) * 4, 'f')
            pool.data.color_attributes['Tint'].data.foreach_get('color', c)
            o.data.color_attributes.new('Tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.tile(np.median(c.reshape(-1, 4), 0), len(flat)).astype('f'))
        rows.append((o, foot, hit.z, n))
    print('RINGS', len(rows), [round(r[2], 3) for r in rows][:3], flush=True)

    def update(t):
        for o, foot, z, n in rows:
            wave = np.sin(q * 41 - t * 15 + .9 * np.sin(2 * a + n) + .6 * np.sin(t * 5 + 3 * a)) + .6 * np.sin(q * 67 - t * 23 + 1.3 * np.sin(3 * a + 2 * n + t * 2))
            co = flat + (foot[0], foot[1], z + .0015)
            co[:, 2] += .0075 * fade * wave - sink
            o.data.vertices.foreach_set('co', co.astype('f').ravel())
            o.data.update()
    return update


def ball():
    """二十面体，12 点，平滑着色。"""
    p = (1 + 5 ** .5) / 2
    v = np.array([(-1, p, 0), (1, p, 0), (-1, -p, 0), (1, -p, 0), (0, -1, p), (0, 1, p), (0, -1, -p), (0, 1, -p), (p, 0, -1), (p, 0, 1), (-p, 0, -1), (-p, 0, 1)], 'f')
    f = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
    return v / np.linalg.norm(v[0]), f


def liquid(name, froth):
    """水与白沫的混合：froth 为数值或属性名。去掉原来的自发光。"""
    import bpy
    m = bpy.data.materials.new('V14 ' + name)
    m.use_nodes = True
    t = m.node_tree
    bs = t.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (.95, .98, 1, 1)
    bs.inputs['Roughness'].default_value, bs.inputs['IOR'].default_value, bs.inputs['Transmission Weight'].default_value = .07, 1.333, 1
    out = t.nodes['Material Output']
    mix, add, diff, thru = (t.nodes.new('ShaderNode' + k) for k in ('MixShader', 'MixShader', 'BsdfDiffuse', 'BsdfTranslucent'))
    for n in (diff, thru):
        n.inputs['Color'].default_value = (.86, .91, .95, 1)
    add.inputs[0].default_value = .55                                       # 逆光时白沫主要靠透光
    t.links.new(diff.outputs[0], add.inputs[1])
    t.links.new(thru.outputs[0], add.inputs[2])
    t.links.new(bs.outputs[0], mix.inputs[1])
    t.links.new(add.outputs[0], mix.inputs[2])
    if isinstance(froth, str):
        a = t.nodes.new('ShaderNodeAttribute')
        a.attribute_name = froth
        t.links.new(a.outputs['Fac'], mix.inputs[0])
    else:
        mix.inputs[0].default_value = froth
    t.links.new(mix.outputs[0], out.inputs['Surface'])
    return m


def water(scene, seed=1411, wide=False):
    """水柱、脱离的水滴、落点溅珠和浮沫。每帧只由时间决定；速度写进网格的 velocity 属性，供 Cycles 取运动模糊。
    wide：第 10 镜全景用，下游断成水团，拖影缩短，落水水花加大；第 11、12 镜近景不用。"""
    import bpy
    blur = SHUTTER * (.5 if wide else 1)
    ring = np.array([v.co[:] for v in scene.objects['Water clock'].data.vertices]).reshape(12, 96, 8, 3)
    line = ring.mean(2)
    thick = np.linalg.norm(ring - line[:, :, None], axis=3).mean(2)
    for o in [o for o in scene.objects if o.name.startswith(('Zodiac ', 'Water clock', 'Breaking water', 'Mist beads'))]:
        bpy.data.objects.remove(o)
    # 每条水弧拟合成抛物线：p(u) = p0 + u·a + u²·b，按重力换算飞行时间
    u = np.linspace(0, 1, 96)
    fitted = np.stack([np.polynomial.polynomial.polyfit(u, line[i], 2) for i in range(12)])
    p0, a, bb = fitted[:, 0], fitted[:, 1], fitted[:, 2]
    time = np.sqrt(-2 * bb[:, 2] / G)
    path = lambda i, x: p0[i] + a[i] * x[:, None] + bb[i] * (x * x)[:, None]
    speed = lambda i, x: (a[i] + 2 * bb[i] * x[:, None]) / time[i][:, None]
    miss = max(abs(path(np.full(96, i), u) - line[i]).max() for i in range(12))
    print('JETS', time.round(2), 'fit', round(float(miss), 4), 'thick', thick.min().round(4), thick.max().round(4), flush=True)
    assert miss < .03
    # 兽首转正后口部移了位：水柱起点跟着移，落点不变
    data, spouts, moved = np.load(PACK), json.loads((Path(__file__).parent / 'zodiac-spouts.json').read_text()), set()
    for name in {k.split('/')[0] for k in data.files}:
        kind, part = map(str, data[f'{name}/kind'])
        if part != 'head':
            continue
        m, mouth = data[f'{name}/frame'], np.array([spouts[KIND.index(kind)]])
        old, new = (mouth @ m[:, :3].T + m[:, 3])[0], (raised(kind, mouth) @ m[:, :3].T + m[:, 3])[0]
        i = int(np.linalg.norm(p0 - old, axis=1).argmin())
        d = new - old
        print('MOUTH', kind, i, '原口距水柱', np.linalg.norm(p0[i] - old).round(3), '移动', d.round(3), flush=True)
        assert i not in moved and np.linalg.norm(p0[i] - old) < .25
        moved.add(i)
        p0[i], a[i], bb[i] = p0[i] + d, a[i] - 2 * d, bb[i] + d
    time = np.sqrt(-2 * bb[:, 2] / G)
    foot = path(np.arange(12), np.ones(12))
    rng = np.random.default_rng(seed)
    pearl, tri = ball()

    # 水柱：半径起伏随水流走，越往下游越碎
    R, S = 420, 14
    x = np.linspace(0, 1, R)
    waves = [(rng.uniform(9, 62) * 2 * np.pi, m, rng.uniform(0, 6.3, 12), rng.uniform(.5, 1)) for m in (0, 0, 0, 0, 1, 1, 1, 2, 2, 3) for _ in range(2)]
    ang = np.arange(S) * 2 * np.pi / S
    who = np.repeat(np.arange(12), R)
    xs = np.tile(x, 12)
    centre, flow = path(who, xs), speed(who, xs)
    along = flow / np.linalg.norm(flow, axis=1, keepdims=True)
    side = np.cross(along, (0, 0, 1))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    up = np.cross(side, along)
    girth = np.stack([np.interp(x, u, thick[i]) for i in range(12)]).ravel()
    k, s = np.meshgrid(np.arange(R - 1), np.arange(S), indexing='ij')
    quad = np.stack((k * S + s, k * S + (s + 1) % S, (k + 1) * S + (s + 1) % S, (k + 1) * S + s), -1).reshape(-1, 4)
    jet = solid(scene, 'V14 jets', np.zeros((12 * R * S, 3)), (quad[None] + (np.arange(12) * R * S)[:, None, None]).reshape(-1, 4), liquid('jet', 'Froth'))
    jet.data.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.repeat(flow * blur, S, 0).astype('f').ravel())
    foam = jet.data.attributes.new('Froth', 'FLOAT', 'POINT')
    rough = .05 + .50 * np.clip((xs - .12) / .8, 0, 1) ** 1.3

    tone = np.random.default_rng(10).uniform(0, 6.3, 12)

    def stream(t):
        born = t - xs * time[who]                                           # 这一截水离开兽口的时刻
        wob = sum(w * np.sin(f * born[:, None] + q[who][:, None] + m * ang + 1.7 * m * xs[:, None]) for f, m, q, w in waves) / 3.4
        r = girth[:, None] * np.clip(1 + rough[:, None] * wob, .22, 1.9) * (1 - .22 * xs[:, None])
        axis = centre
        if wide:                                                            # 断续：波峰聚成水团，波谷越往下越空；水团略偏离中线
            late = born + .075 * np.sin(5.3 * born + tone[who]) + .035 * np.sin(12.1 * born + 2 * tone[who])        # 水团疏密不匀
            beat = np.sin(23 * late + tone[who]) + .7 * np.sin(41 * late + 2 * tone[who]) + .5 * np.sin(67 * late + 3 * tone[who])
            gap = np.clip((xs - .45) / .55, 0, 1)
            body = np.clip(1 + .45 * gap * beat - .42 * gap, 0, 1.7)
            r = np.where(r * body[:, None] < .0025, 0, r * body[:, None])
            sway = .026 * xs ** 2
            axis = centre + side * (sway * np.sin(17 * born + tone[who]))[:, None] + up * (sway * np.sin(13 * born + 2 * tone[who]))[:, None]
        co = axis[:, None] + r[..., None] * (np.cos(ang)[None, :, None] * side[:, None] + np.sin(ang)[None, :, None] * up[:, None])
        jet.data.vertices.foreach_set('co', co.astype('f').ravel())
        foam.data.foreach_set('value', np.clip(.04 + (.95 if wide else .62) * xs[:, None] ** 1.4 * (.62 + .5 * wob), .02, .9).astype('f').ravel())
        jet.data.update()

    def cloud(name, n, froth):
        o = solid(scene, 'V14 ' + name, np.zeros((n * 12, 3)), (tri[None] + (np.arange(n) * 12)[:, None, None]).reshape(-1, 3), liquid(name, froth))
        o.data.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT')
        return o

    def place(o, c, v, r, stretch):
        """水珠沿速度方向略拉长；半径为零的收成一点。"""
        z = v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6)
        e = np.cross(z, (.31, .87, .38))
        e /= np.maximum(np.linalg.norm(e, axis=1, keepdims=True), 1e-6)
        g = np.cross(z, e)
        co = c[:, None] + r[:, None, None] * (pearl[None, :, :1] * e[:, None] + pearl[None, :, 1:2] * g[:, None] + pearl[None, :, 2:] * (z * stretch[:, None])[:, None])
        o.data.vertices.foreach_set('co', co.astype('f').ravel())
        o.data.attributes['velocity'].data.foreach_set('vector', np.repeat(v * blur, 12, 0).astype('f').ravel())
        o.data.update()

    # 随机数表：每滴每个周期换一行，避免一秒一循环
    table = rng.random((65536, 7))
    normal = rng.normal(size=(65536, 3))

    def cycle(n, phase, period, t):
        q = phase + t / period
        turn = np.floor(q)
        return q - turn, (np.arange(n) * 7 + (turn * 7919).astype(int)) % 65536

    N = 12 * 6500
    arc, phase = np.repeat(np.arange(12), N // 12), rng.random(N)
    spray = cloud('spray', N, .45)

    def shed(t):
        q, row = cycle(N, phase, time[arc], t)
        h, g = table[row], normal[row]
        start = .10 + .88 * h[:, 0] ** .75                                  # 脱离位置，下游多
        fly = np.clip(q - start, 0, 1) * time[arc]
        drift = g * (.05 + (.42 if wide else .20) * h[:, 1:2] ** 3)
        rim = np.stack([np.interp(start, u, thick[i]) for i in range(12)])[arc, np.arange(N)] * .9
        out = side_of(arc, start, h[:, 2] * 6.283)
        c = path(arc, q) + out * rim[:, None] + (drift + out * .10) * fly[:, None]
        big = h[:, 3] > .87
        r = np.where(big, .0036 + .0034 * h[:, 4], .0009 + .0024 * h[:, 4] ** 2.2)
        r = r * (q > start) * np.clip((c[:, 2] - LEVEL) / .01, 0, 1)
        place(spray, c, speed(arc, q) + drift, r, np.where(big, 1.3 + 1.6 * h[:, 5], 1.1))

    def side_of(i, x, angle):
        v = speed(i, x)
        v /= np.linalg.norm(v, axis=1, keepdims=True)
        e = np.cross(v, (0, 0, 1))
        e /= np.linalg.norm(e, axis=1, keepdims=True)
        return np.cos(angle)[:, None] * e + np.sin(angle)[:, None] * np.cross(e, v)

    M = 12 * 3000
    arc2, phase2 = np.repeat(np.arange(12), M // 12), rng.random(M)
    push = speed(np.arange(12), np.ones(12)) * (1, 1, 0) * .22               # 溅珠顺着水流方向偏
    splash = cloud('splash', M, .5)

    def burst(t):
        period = .74
        q, row = cycle(M, phase2, period, t)
        h, g = table[row], normal[row]
        rise = .35 + (3.6 if wide else 2.7) * h[:, 0] ** (1.9 if wide else 2.6)
        out = h[:, 1] * 6.283
        v0 = np.stack((np.cos(out), np.sin(out), 0 * out), 1) * (.10 + .75 * h[:, 2] ** 1.4)[:, None] * (.5 + .35 * rise)[:, None] + push[arc2] * h[:, 5:6]
        age = q * period
        c = foot[arc2] * (1, 1, 0) + g * (.030, .030, 0) + v0 * age[:, None]
        c[:, 2] = LEVEL + rise * age - .5 * G * age * age
        v = v0.copy()
        v[:, 2] = rise - G * age
        r = np.where(h[:, 3] > .95, .0028 + .0024 * h[:, 4], .0006 + .0019 * h[:, 4] ** 2.2)
        r = r * (1.9 if wide else 1)
        place(splash, c, v, r * (c[:, 2] > LEVEL + .001), np.full(M, 1.15))

    B = 12 * 6500
    arc3, phase3 = np.repeat(np.arange(12), B // 12), rng.random(B)
    froth = cloud('froth', B, .72)

    def drift(t):
        period = 1.5
        q, row = cycle(B, phase3, period, t)
        h, g = table[row], normal[row]
        out = h[:, 1] * 6.283
        far = .01 + (.03 + .30 * h[:, 2] ** 2.6) * q ** .6
        way = np.stack((np.cos(out), np.sin(out), 0 * out), 1)
        c = foot[arc3] * (1, 1, 0) + way * far[:, None] + push[arc3] * .16 * q[:, None]
        c[:, 2] = LEVEL + .012 * np.exp(-(far / .07) ** 2) * (1 + .6 * np.sin(t * 31 + out))
        r = (.0005 + .0019 * h[:, 4] ** 3) * np.clip(q / .08, 0, 1) * np.clip((1 - q) / .5, 0, 1)
        place(froth, c, way * .05 + 1e-4, r, np.ones(B))

    wave = rings(scene, foot)
    return lambda t: (wave(t + 4), stream(t + 4), shed(t + 4), burst(t + 4), drift(t + 4))


if __name__ == '__main__':
    assert sys.argv[1] == 'pack'
    pack(*sys.argv[2:5])
