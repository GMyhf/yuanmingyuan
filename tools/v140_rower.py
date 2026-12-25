"""V14.1 园中当差人推桨，替换斗笠艄公、竹篙和乌篷。船壳沿用；小布棚、立姿推桨和衣着为示意，形制待核。
依据：圆明园研究会《圆明三园中的御舟》记园中有看园、更船、膳船、小棚子船等工作船，船以“棹”计；未记驾船人衣着。
臂长、腿长固定，手由桨决定、肘由骨长反求，不会被拉长。人物局部坐标：+x 右、+y 船头方向、z=0 为甲板。
素材：python v140_rower.py asset <figure.blend>；布料：python v140_rower.py bake <缓存.npz>；自检：python v140_rower.py check"""
import math, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))

BEAT = 2.9                                       # 一桨的秒数：推 1.2，收 1.7
SEAT = np.array((-2.15, .24, .264))              # 站位，船坐标（x 朝船头，z=0 水面）
YAW = -.078                                      # 船壳中线相对 x 轴
THOLE = np.array((.58, .36, .42))                # 桨桩顶，人物坐标
UPPER, FORE, PALM = .275, .245, .085             # 上臂、前臂、腕到桨心
THIGH, SHIN = .405, .40
HIP, NECK = .865, 1.30
FEET = {-1: np.array((-.105, .20, .055)), 1: np.array((.105, -.21, .055))}      # 左脚在前
COUNT, PRE = 210, 46
OUT = 'out/v141/rower.npz'
ASSET = 'out/v141/figure.blend'


def turn(axis, a):
    c, s = math.cos(a), math.sin(a)
    return np.array({'x': ((1, 0, 0), (0, c, -s), (0, s, c)), 'y': ((c, 0, s), (0, 1, 0), (-s, 0, c)), 'z': ((c, -s, 0), (s, c, 0), (0, 0, 1))}[axis])


def swing(a, b):
    """把方向 a 转到 b 的最小旋转。"""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), a @ b
    k = np.array(((0, -v[2], v[1]), (v[2], 0, -v[0]), (-v[1], v[0], 0)))
    return np.eye(3) + k + k @ k / (1 + c)


def joint(a, b, la, lb, pole):
    """两段骨求中间关节；够不着时返回伸直的比例供自检。"""
    d = b - a
    n = np.linalg.norm(d)
    reach = n / (la + lb)
    n = min(n, (la + lb) * .9995)
    d = d / np.linalg.norm(d)
    x = (la * la - lb * lb + n * n) / (2 * n)
    side = pole - d * (pole @ d)
    return a + d * x + side / np.linalg.norm(side) * math.sqrt(max(0, la * la - x * x)), reach


def beat(f):
    """返回 (推进量 -1…1, 抬桨 0…1)。推时手向前、桨叶入水向后；收时压柄、桨叶放平贴水划回。"""
    u = (f / 24 / BEAT) % 1
    s = 1.2 / BEAT
    ease = lambda x: x * x * (3 - 2 * x)
    go = -1 + 2 * ease(u / s) if u < s else 1 - 2 * ease((u - s) / (1 - s))
    x = (u - s + .03) / (1 - s + .01)
    return go, math.sin(math.pi * min(1, max(0, x))) ** .8 if 0 < x < 1 else 0


def oar(f):
    go, lift = beat(f)
    top = np.array((.035, .330 + .125 * go, .985 - .11 * lift - .025 * go * go))
    axis = (THOLE - top) / np.linalg.norm(THOLE - top)
    return top, axis, go, lift


def pose(f):
    top, axis, go, lift = oar(f)
    lag = beat(f - 1.5)[0]
    lean = .15 + .105 * lag + .05 * lift
    pelvis = np.array((.010 + .012 * lag, -.010 + .060 * lag, HIP - .025 - .018 * abs(lag) - .012 * lift))
    spine = turn('z', .06 * lag - .05) @ turn('x', -lean)
    chest = turn('z', .13 * lag - .10) @ turn('x', -lean * 1.12) @ turn('y', .045)
    r = dict(f=f, top=top, axis=axis, go=go, lift=lift, pelvis=pelvis, spine=spine, chest=chest, reach=[])
    r['neck'] = pelvis + spine @ np.array((0, 0, NECK - HIP - .02)) + chest @ np.array((0, 0, .02))
    for side, at in ((-1, .045), (1, .200)):       # 左手握柄端，右手在下
        grip = top + axis * at
        sh = pelvis + spine @ np.array((0, 0, .25)) + chest @ np.array((side * .150, .012, NECK - HIP - .25 - .012))
        out = sh + np.array((side * .10, -.30, -.42)) - grip
        out -= axis * (axis @ out)
        wrist = grip + out / np.linalg.norm(out) * PALM
        elbow, k = joint(sh, wrist, UPPER, FORE, np.array((side * .55, -.35, -.75)))
        r['reach'].append(k)
        r[side] = (sh, elbow, wrist, grip)
        ankle = FEET[side].copy()
        heel = .5 + .5 * lag if side > 0 else 0        # 推到底时后脚跟离板
        tip = -.42 * heel * heel
        base = ankle + (0, .13, -.055)
        ankle = base + turn('x', tip) @ (ankle - base)
        hip = pelvis + (side * .082, 0, -.03)
        knee, k = joint(hip, ankle, THIGH, SHIN, np.array((side * .12, 1, .1)))
        r['reach'].append(k)
        r['leg', side] = (hip, knee, ankle, tip, base)
    return r


REST = pose(BEAT * 24 * .22)
REST.update(spine=np.eye(3), chest=np.eye(3))


def rest_arm(side):
    """静止袖形：直身，手臂取推桨中段的姿势。"""
    p = REST
    s = np.array((side * .150, .024, 1.275))
    d = p[side][0] - s
    return s, p[side][1] - d, p[side][2] - d


def skin_weights(v, body):
    """躯干、上臂、前臂的权重。"""
    import v140_robe as robe
    w = [1 / (np.maximum(body(v), 0) + .010) ** 3]
    for side in (-1, 1):
        s, e, h = rest_arm(side)
        for a, b, r in ((s, e, .062), (e, h, .056)):
            w.append(1 / (np.maximum(robe.capsule(v, a, b, r, r), 0) + .010) ** 3)
    w = np.stack(w, 1)
    return w / w.sum(1, keepdims=True)


def torso(v, p):
    """躯干随骨盆、脊柱、胸转动，下摆只跟骨盆走。"""
    q = v - (0, 0, HIP)
    k = np.clip((v[:, 2] - .74) / .28, 0, 1)[:, None]
    k = k * k * (3 - 2 * k)
    m = np.clip((v[:, 2] - 1.02) / .20, 0, 1)[:, None]
    low = q @ turn('z', .5 * math.atan2(p['spine'][1, 0], p['spine'][0, 0])).T
    mid = q @ p['spine'].T
    piv = np.array((0, 0, .25))
    up = (q - piv) @ p['chest'].T + p['spine'] @ piv
    return p['pelvis'] + low * (1 - k) + (mid * (1 - m) + up * m) * k


def skin(v, w, p):
    q = torso(v, p) * w[:, :1]
    for i, side in enumerate((-1, 1)):
        s, e, h = rest_arm(side)
        S, E, H, _ = p[side]
        A = swing(p['chest'] @ (e - s), E - S) @ p['chest']
        B = swing(A @ (h - e), H - E) @ A
        q += ((v - s) @ A.T + S) * w[:, 1 + 2 * i:2 + 2 * i] + ((v - e) @ B.T + E) * w[:, 2 + 2 * i:3 + 2 * i]
    return q


def legs(p, scale=1.):
    """裤管：髋、膝、踝平滑曲线，膝处略鼓，踝口收紧。点数固定。"""
    out, n, m = [], 34, 28
    for side in (-1, 1):
        hip, knee, ankle, _, _ = p['leg', side]
        t = np.linspace(0, 1, n)[:, None]
        cut = THIGH / (THIGH + SHIN)
        c = np.where(t < cut, hip + (knee - hip) * t / cut, knee + (ankle + (0, 0, .02) - knee) * (t - cut) / (1 - cut))
        for _ in range(5):
            c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4
        r = np.interp(t[:, 0], (0, .3, .55, .8, .95, 1), (.092, .084, .074, .068, .054, .050)) * scale
        r = r * (1 + .020 * np.sin(t[:, 0] * 41 + side) * np.clip(t[:, 0] * 3 - 1, 0, 1))
        d = np.gradient(c, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        x = np.cross(d, (0, 1, 0))
        x /= np.linalg.norm(x, axis=1, keepdims=True)
        y = np.cross(x, d)
        a = np.arange(m) * math.tau / m
        out.append((c[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * x[:, None] + np.sin(a)[None, :, None] * y[:, None])).reshape(-1, 3))
    face = [(k * n * m + i * m + j, k * n * m + i * m + (j + 1) % m, k * n * m + (i + 1) * m + (j + 1) % m, k * n * m + (i + 1) * m + j) for k in (0, 1) for i in range(n - 1) for j in range(m)]
    return np.concatenate(out), face


def shell(step, grow, ripple, radii, hem):
    """袍身表面，袖口在腕处剪开。"""
    import v140_robe as robe
    old = robe.arm
    robe.arm = lambda side: (lambda s, e, h: [s, e, e + (h - e) * .6, h + (h - e) * .12])(*rest_arm(side))
    try:
        v, f, row = robe.surface(step, grow, ripple, radii)
    finally:
        robe.arm = old
    mid = v[f].mean(1)
    keep = (row[f].min(1) >= hem) & (mid[:, 2] < 1.418)
    for side in (-1, 1):
        s, e, h = rest_arm(side)
        d = (h - e) / np.linalg.norm(h - e)
        near = np.linalg.norm(mid - h, axis=1) < .13
        keep &= ~(near & ((mid - h) @ d > -.022))
    f = f[keep]
    used = np.unique(f)
    remap = np.zeros(len(v), int)
    remap[used] = np.arange(len(used))
    return v[used], remap[f]


def bake(path):
    import bpy
    import v140_robe as robe
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 24
    trunk = lambda v: robe.body_sdf(v, .008)
    v, faces = shell(.0115, .008, .008, (.066, .066, .062, .064), .50)
    w = skin_weights(v, trunk)
    coat = robe.make(scene, 'coat', v, faces)
    z = v[:, 2]
    shoulder = np.clip((z - 1.25) / .10, 0, 1) * np.clip((.22 - abs(v[:, 0])) / .06, 0, 1)
    waist = np.clip(1.4 - abs(z - robe.WAIST) / .020, 0, 1) * (trunk(v) < .02)
    cuff = np.max([np.clip(1 - np.linalg.norm(v - rest_arm(s)[2], axis=1) / .10, 0, 1) for s in (-1, 1)], 0) * 1.3
    pin = np.clip(np.maximum.reduce((shoulder, waist, cuff)), 0, 1)
    group = coat.vertex_groups.new(name='pin')
    for i in np.flatnonzero(pin > .01):
        group.add([int(i)], float(pin[i]), 'REPLACE')

    def animate(o, shape):
        o.shape_key_add(name='Basis')
        for i in range(PRE + COUNT):
            k = o.shape_key_add(name=str(i))
            k.data.foreach_set('co', np.asarray(shape(pose(i - PRE)), 'f').ravel())
        keys = o.data.shape_keys
        keys.use_relative = False
        for frame, block in ((1, 1), (PRE + COUNT, -1)):
            keys.eval_time = keys.key_blocks[block].frame
            keys.keyframe_insert('eval_time', frame=frame)
        action = keys.animation_data.action
        curves = action.fcurves if hasattr(action, 'fcurves') else action.layers[0].strips[0].channelbag(keys.animation_data.action_slot).fcurves
        for point in curves[0].keyframe_points:
            point.interpolation = 'LINEAR'
    animate(coat, lambda p: skin(v, w, p))
    cloth = coat.modifiers.new('cloth', 'CLOTH')
    s, c = cloth.settings, cloth.collision_settings
    s.quality, s.mass, s.air_damping = 9, .28, 1.5
    s.tension_stiffness = s.compression_stiffness = 22
    s.shear_stiffness, s.bending_stiffness, s.bending_damping = 7, .5, .6
    s.tension_damping = s.compression_damping = s.shear_damping = 8
    s.vertex_group_mass, s.pin_stiffness = 'pin', 1
    c.collision_quality, c.distance_min, c.use_self_collision = 4, .005, False
    cloth.point_cache.frame_start, cloth.point_cache.frame_end = 1, PRE + COUNT
    bv, bf = shell(.022, -.016, 0, (.044, .042, .038, .034), .30)
    bw = skin_weights(bv, trunk)
    body = robe.make(scene, 'body', bv, bf)
    animate(body, lambda p: skin(bv, bw, p))
    lv, lf = legs(REST, 1.03)
    under = robe.make(scene, 'legs', lv, lf)
    animate(under, lambda p: legs(p, 1.03)[0])
    for o in (body, under):
        o.modifiers.new('hit', 'COLLISION')
        o.collision.thickness_outer, o.collision.cloth_friction, o.collision.damping = .006, 5, .4
    cache = np.empty((COUNT, len(v), 3), 'f')
    for f in range(1, PRE + COUNT + 1):
        scene.frame_set(f)
        if f > PRE:
            coat.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices.foreach_get('co', cache[f - PRE - 1].ravel())
    move = np.linalg.norm(np.diff(cache, axis=0), axis=2)
    assert np.isfinite(cache).all() and abs(cache).max() < 2.2
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    np.savez(path, points=cache, faces=faces, rest=v)
    print('COAT_DONE', len(v), 'step max', move.max().round(3), 'mean', move.mean().round(4), flush=True)


def asset(path):
    """头、鞋取自 13.blend 的矮个行人（静止姿态），手取自 16.blend，换算到以桨轴为准的坐标。"""
    import bpy
    keep = []
    bpy.ops.wm.open_mainfile(filepath='out/v140-test/scenes/16.blend')
    import types
    sys.modules.setdefault('dashuifa_v6', types.SimpleNamespace(mesh=None))
    from v1331_grip import AXIS, POLE_A, pole_transform
    hands = sorted((o for o in bpy.context.scene.objects if o.name.startswith('Detailed hand pole grip')), key=lambda o: o.name)
    store = {}
    for i, o in enumerate(hands):
        now = np.empty((len(o.data.vertices), 3), 'f')
        o.data.vertices.foreach_get('co', now.ravel())
        p = now.copy()
        for _ in range(25):
            p += now - pole_transform(p, 154)
        along = (p - POLE_A) @ AXIS
        off = p - POLE_A - along[:, None] * AXIS
        far = np.linalg.norm(off, axis=1)
        radial = off[far > np.quantile(far, .97)].mean(0)
        radial /= np.linalg.norm(radial)
        c = np.median(along[far < .05])
        store[f'hand{i}'] = np.stack((along - c, off @ radial, off @ np.cross(AXIS, radial)), 1)
        o.parent, o.name = None, f'V14 rower hand {i}'
        o.matrix_world.identity()
        o.data.vertices.foreach_set('co', store[f'hand{i}'].astype('f').ravel())
        keep.append(o)
        print('HAND', i, len(p), 'span', store[f'hand{i}'].min(0).round(3), store[f'hand{i}'].max(0).round(3))
    temp = str(Path(path).with_suffix('.hands.blend'))
    bpy.data.libraries.write(temp, set(keep), compress=True)
    bpy.ops.wm.open_mainfile(filepath='out/v140-test/scenes/13.blend')
    root = min((o for o in bpy.context.scene.objects if o.get('actor_root')), key=lambda o: o.scale.x)
    keep = []
    for o in root.children:
        if o.type != 'MESH' or not any(k in o.name for k in ('anatomical head', 'scalp', 'eye', 'iris', 'brow', 'neck', 'shoe', 'sole')):
            continue
        p = np.empty(len(o.data.vertices) * 3, 'f')
        o.data.attributes['actor_rest'].data.foreach_get('vector', p)
        o.data.vertices.foreach_set('co', p)
        o.name = 'V14 rower ' + o.name
        p = p.reshape(-1, 3)
        print('PART', o.name, p.min(0).round(3), p.max(0).round(3), o.get('side'), list(o.get('ankle', [])))
        keep.append(o)
    for o in keep:
        o.parent = None
        o.matrix_world.identity()
    with bpy.data.libraries.load(temp) as (src, dst):
        dst.objects = src.objects
    bpy.data.libraries.write(str(path), {*keep, *dst.objects}, compress=True)
    Path(temp).unlink()
    print('ASSET', len(keep), len(dst.objects), flush=True)


def plain(name, color, rough=.6, grain=0.):
    import bpy
    m = bpy.data.materials.new('V14 ' + name)
    m.use_nodes = True
    t = m.node_tree
    bs = t.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value, bs.inputs['Roughness'].default_value = (*color, 1), rough
    if grain:
        co, st, no, ramp = (t.nodes.new('ShaderNode' + k) for k in ('TexCoord', 'Mapping', 'TexNoise', 'ValToRGB'))
        st.inputs['Scale'].default_value = (3, 45, 45)
        no.inputs['Detail'].default_value = 5
        for e, k in zip(ramp.color_ramp.elements, (1 - grain, 1 + grain)):
            e.color = (*(np.array(color) * k), 1)
        for a, b in ((co.outputs['Object'], st.inputs[0]), (st.outputs[0], no.inputs[0]), (no.outputs[0], ramp.inputs[0]), (ramp.outputs[0], bs.inputs['Base Color'])):
            t.links.new(a, b)
    return m


def lining(o, place, add):
    """贴船板内侧的衬板，两端封口：源模型船头板缝透光、船尾没有封板。断面取自船体本身，封板样式为示意。"""
    me = o.data
    v = np.empty(len(me.vertices) * 3, 'f')
    me.vertices.foreach_get('co', v)
    v = place(v.reshape(-1, 3))
    f = np.array([p.vertices[:] for p in me.polygons])
    t = v[f]
    area = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1)
    rng = np.random.default_rng(419)
    q = (t[rng.choice(len(t), 500000, p=area / area.sum())] * rng.dirichlet((1, 1, 1), 500000)[:, :, None]).sum(1)
    xs, rows = np.linspace(-3.06, 2.80, 60), []
    level = np.array((0, .08, .2, .36, .54, .72, .88, 1))
    for x in xs:
        s = q[abs(q[:, 0] - x) < .035]
        low, high = s[:, 2].min() + .07, s[:, 2].max() - .015
        side = []
        for z in low + (high - low) * level:
            y = s[abs(s[:, 2] - z) < .045][:, 1]
            side.append((y.min(), y.max(), z))
        rows.append(side)
    rows = np.array(rows)
    pad = np.pad(rows, ((2, 2), (0, 0), (0, 0)), 'edge')
    near = np.stack([pad[i:i + len(xs)] for i in range(5)])
    left, right, z = near[..., 0].max(0), near[..., 1].min(0), near[..., 2].mean(0)      # 取相邻断面里最窄的，衬板才不会顶穿外板
    inset = np.minimum(.040, (right - left) * .2)
    left, right = left + inset, right - inset
    x = np.repeat(xs[:, None], len(level) * 2, 1)
    ring = np.stack((x, np.concatenate((left[:, ::-1], right), 1), np.concatenate((z[:, ::-1], z), 1)), -1)
    n = ring.shape[1]
    faces = [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j) for i in range(len(xs) - 1) for j in range(n - 1)]
    faces += [tuple(range(n)), tuple(range((len(xs) - 1) * n, len(xs) * n))[::-1]]
    return add('V14 rower hull lining', ring.reshape(-1, 3), faces)


def strip_boat(o, place):
    """从船体网格里拆掉乌篷、斗笠、搁着的竹篙、尾橹和垂在船头水里的缆绳；place 把物体局部点换到船坐标。"""
    import bmesh
    me = o.data
    v = np.empty(len(me.vertices) * 3, 'f')
    me.vertices.foreach_get('co', v)
    v = place(v.reshape(-1, 3))
    f = np.empty(len(me.loops), 'i4')
    me.loops.foreach_get('vertex_index', f)
    f = f.reshape(-1, 3)
    key = np.unique(v.round(3), axis=0, return_inverse=True)[1].ravel()
    g, p = key[f], np.arange(key.max() + 1)
    while True:
        m, q = p[g].min(1), p.copy()
        np.minimum.at(q, g.ravel(), np.repeat(m, 3))
        q = q[q]
        if (q == p).all():
            break
        p = q
    part, drop, seen = p[g[:, 0]], np.zeros(len(f), bool), {}
    a, b = np.array((-2.554, .5815, .439)), np.array((2.72, .3855, .5975))
    d = (b - a) / np.linalg.norm(b - a)
    for c in np.unique(part):
        w = v[np.unique(f[part == c])]
        lo, hi = w.min(0), w.max(0)
        off = np.linalg.norm(w - a - ((w - a) @ d)[:, None] * d, axis=1).max()
        kind = ('篷' if hi[2] > .76 and lo[0] > -1.55 and hi[0] < .58 else '笠' if lo[0] > .74 and hi[0] < 1.42 and lo[1] > -.14 and hi[1] < .54 and hi[2] < .46 and hi[2] > .36 and hi[0] - lo[0] > .4 else
                '篙' if off < .05 else '橹' if lo[0] < -3.2 or (lo[0] < -2.85 and hi[0] < -2.75 and lo[1] > .34 and hi[1] < .5 and hi[2] > .3) else
                '缆' if lo[0] > 2.3 and hi[0] > 3 and lo[2] < 0 else None)
        if kind:
            drop |= part == c
            seen[kind] = seen.get(kind, 0) + int((part == c).sum())
    print('STRIP', seen, flush=True)
    assert set(seen) == {'篷', '笠', '篙', '橹', '缆'}
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.flatnonzero(drop)], context='FACES')
    bm.to_mesh(me)
    bm.free()


def tube(core, radius, k=8):
    """沿折线的圆管，两端不封口。"""
    n, d = len(core), np.gradient(core, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    e = np.cross(d, (0, 0, 1))
    e /= np.linalg.norm(e, axis=1, keepdims=True)
    g, q = np.cross(d, e), np.arange(k) * math.tau / k
    v = (core[:, None] + radius * (np.cos(q)[None, :, None] * e[:, None] + np.sin(q)[None, :, None] * g[:, None])).reshape(-1, 3)
    return v, [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n - 1) for j in range(k)]


def stowed(add):
    """行船时缆绳收在船上：由船头缆桩落到甲板，松松接到原有的绳盘。"""
    knots = np.array(((2.392, -.060, .350), (2.345, -.050, .322), (2.285, -.070, .284), (2.215, -.130, .275), (2.130, -.150, .275), (2.050, -.105, .275), (1.975, -.110, .277), (1.930, -.170, .283)))
    at, t = np.arange(len(knots)), np.linspace(0, len(knots) - 1, 80)
    core = np.stack([np.interp(t, at, knots[:, i]) for i in range(3)], 1)
    for _ in range(12):
        core[1:-1] = (core[:-2] + 2 * core[1:-1] + core[2:]) / 4
    add('mooring rope', *tube(core, .0105), plain('mooring rope', (.13, .10, .062), .9))


def shed(add):
    """小布棚：四柱、横杆、微拱布顶和垂边。"""
    wood, linen = plain('shed wood', (.085, .040, .024), .55, .35), plain('shed cloth', (.060, .085, .110), .85)
    linen.node_tree.nodes['Principled BSDF'].inputs['Sheen Weight'].default_value = .2
    c, s = math.cos(YAW), math.sin(YAW)
    mid = np.array((-.42, .073 + .078 * .42, 0))
    at = lambda p: np.asarray(p) @ np.array(((c, s, 0), (-s, c, 0), (0, 0, 1))) + mid
    X, Y, low, top = .92, .50, .27, 1.62

    def bar(a, b, r):
        a, b = np.array(a, float), np.array(b, float)
        d = (b - a) / np.linalg.norm(b - a)
        x = np.cross(d, (.3, .5, .81))
        x /= np.linalg.norm(x)
        y, t = np.cross(d, x), np.arange(16) * math.tau / 16
        pts = np.concatenate([e + r * (np.cos(t)[:, None] * x + np.sin(t)[:, None] * y) for e in (a, b)])
        add('shed bar', at(pts), [(j, (j + 1) % 16, 16 + (j + 1) % 16, 16 + j) for j in range(16)] + [tuple(range(16))[::-1], tuple(range(16, 32))], wood)
    for x in (-X, X):
        for y in (-Y, Y):
            bar((x, y, low), (x, y, top), .021)
        bar((x, -Y - .05, top), (x, Y + .05, top), .017)
        bar((x, 0, top), (x, 0, top + .13), .015)
    for y, z in ((-Y, top), (Y, top), (0, top + .13), (-Y, .86), (Y, .86)):
        bar((-X - .06, y, z), (X + .06, y, z), .015)
    nx, ny = 97, 61
    u, v = np.meshgrid(np.linspace(-1, 1, nx), np.linspace(-1, 1, ny), indexing='ij')
    sag = .018 * np.cos(u * math.pi) * (1 - v ** 2)
    roof = np.stack((u * (X + .10), v * (Y + .09), top + .022 + .13 * (1 - abs(v) ** 1.5) - sag), -1)
    quad = [(i * ny + j, (i + 1) * ny + j, (i + 1) * ny + j + 1, i * ny + j + 1) for i in range(nx - 1) for j in range(ny - 1)]
    add('shed roof', at(roof.reshape(-1, 3)), quad, linen)
    edge = np.concatenate((roof[:, 0], roof[-1, 1:], roof[-2::-1, -1], roof[0, -2:0:-1]))
    n = len(edge)
    walk = np.r_[0, np.cumsum(np.linalg.norm(np.diff(edge, axis=0), axis=1))]
    out = edge - (0, 0, top)
    out = out * (1, 1, 0) / np.linalg.norm(out[:, :2], axis=1)[:, None]
    base = np.concatenate([edge + out * .006 * math.sin(k / 5 * 1.5) + out * (.010 * np.sin(walk * 34) * k / 5)[:, None] - (0, 0, .15 * k / 5) for k in range(6)])
    skirt = add('shed skirt', at(base), [(k * n + j, k * n + (j + 1) % n, (k + 1) * n + (j + 1) % n, (k + 1) * n + j) for k in range(5) for j in range(n)], linen)
    rest = at(base)
    fall = np.repeat(np.arange(6) / 5, n)
    phase = np.tile(walk, 6)

    def flutter(t):
        q = rest.copy()
        q[:, 0] += .010 * fall ** 2 * np.sin(t * 2.1 + phase * 5)
        q[:, 1] += .014 * fall ** 2 * np.sin(t * 1.7 + phase * 3.1 + 1)
        skirt.data.vertices.foreach_set('co', q.astype('f').ravel())
        skirt.data.update()
    return flutter


def install(scene, link, ripple=False):
    """放进场景。link(物体) 负责挂到船上；所有网格都在船坐标里。返回按秒更新的函数。"""
    import bpy
    import v140_robe as robe
    seat = turn('z', YAW - math.pi / 2)          # 人物 +y 对准船头
    deck = lambda p: np.asarray(p) @ seat.T + SEAT

    def add(name, v, faces, mat):
        o = robe.make(scene, 'V14 rower ' + name, np.asarray(v), faces)
        o.data.materials.append(mat)
        link(o)
        return o

    def put(o, p):
        o.data.vertices.foreach_set('co', deck(p).astype('f').ravel())
        o.data.update()
    flutter = shed(add)
    stowed(add)
    data = np.load(OUT)
    coat = add('coat', data['rest'], data['faces'], robe.fabric((.034, .050, .072), 21))
    coat.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', data['rest'].ravel())
    coat.modifiers.new('fine', 'SUBSURF').render_levels = 1
    solid = coat.modifiers.new('thick', 'SOLIDIFY')
    solid.thickness, solid.offset = .004, -1
    dark = robe.fabric((.020, .023, .028), 22)
    lv, lf = legs(REST)
    trousers = add('trousers', lv, lf, dark)
    trousers.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', lv.astype('f').ravel())

    def band(name, zs, extra, mat):
        a = np.arange(96) * math.tau / 96
        w, d, y = (np.interp(zs, robe.BODY[:, 0], robe.BODY[:, i]) for i in (1, 2, 3))
        p = np.stack(((w + extra)[:, None] * np.cos(a), y[:, None] + (d + extra)[:, None] * np.sin(a), np.broadcast_to(zs[:, None], (len(zs), 96))), -1).reshape(-1, 3)
        return add(name, p, [(i * 96 + j, i * 96 + (j + 1) % 96, (i + 1) * 96 + (j + 1) % 96, (i + 1) * 96 + j) for i in range(len(zs) - 1) for j in range(96)], mat), p
    cloths = [band('sash', np.linspace(robe.WAIST - .02, robe.WAIST + .02, 9), .011 + .003 * np.sin(np.linspace(0, math.pi, 9)), dark), band('collar', np.linspace(1.395, 1.435, 5), np.full(5, .007), dark)]
    with bpy.data.libraries.load(ASSET) as (src, dst):
        dst.objects = src.objects
    head, shoes, hands = [], [], []
    for o in dst.objects:
        scene.collection.objects.link(o)
        link(o)
        p = np.empty(len(o.data.vertices) * 3, 'f')
        o.data.vertices.foreach_get('co', p)
        p = p.reshape(-1, 3)
        if 'hand' in o.name:
            hands.append((o, p, -1 if o.name.endswith('0') else 1))
        elif 'side' in o:
            shoes.append((o, p - np.array(o['ankle'], 'f'), int(o['side'])))
        else:
            head.append((o, p))
    assert len(hands) == 2 and len(shoes) == 4 and head
    # 瓜皮帽，与行人同式
    a, h = np.meshgrid(np.arange(96) * math.tau / 96, np.linspace(0, 1, 26))
    r = np.where(h < .22, .985, .96) * np.cos(np.clip((h - .16) / .84, 0, 1) * math.pi / 2) ** .72 * (1 - .02 * np.exp(-((((a / math.tau * 6) % 1) - .5) / .06) ** 2) * np.clip(h * 5 - 1, 0, 1))
    cap = np.stack((.103 * r * np.cos(a), .068 + .113 * r * np.sin(a), 1.592 + .105 * h + .012 * np.sin(a)), -1).reshape(-1, 3)
    o = add('cap', cap, [(i * 96 + j, i * 96 + (j + 1) % 96, (i + 1) * 96 + (j + 1) % 96, (i + 1) * 96 + j) for i in range(25) for j in range(96)], robe.fabric((.012, .012, .014), 23))
    o.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', cap.astype('f').ravel())
    head.append((o, cap))
    hair = next(o for o, _ in head if 'scalp' in o.name).data.materials[0]
    m = 80
    braid = add('braid', np.zeros((3 * m * 8, 3)), [(b * m * 8 + i * 8 + j, b * m * 8 + i * 8 + (j + 1) % 8, b * m * 8 + (i + 1) * 8 + (j + 1) % 8, b * m * 8 + (i + 1) * 8 + j) for b in range(3) for i in range(m - 1) for j in range(8)], hair)
    # 长桨：圆杆、柄端、绑绳、桨叶
    wood = plain('oar wood', (.150, .092, .048), .5, .35)
    L, k = np.linspace(-.06, 1.70, 40), 16
    t = np.arange(k) * math.tau / k
    rad = np.interp(L, (-.06, -.045, .5, 1.46, 1.70), (.014, .0195, .021, .022, .009))
    loom = np.stack((np.broadcast_to(L[:, None], (40, k)), rad[:, None] * np.cos(t), rad[:, None] * np.sin(t)), -1).reshape(-1, 3)
    pole = add('oar', loom, [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(39) for j in range(k)] + [tuple(range(k))[::-1], tuple(range(39 * k, 40 * k))], wood)
    B = np.linspace(1.50, 2.36, 26)
    wide = np.interp(B, (1.50, 1.66, 1.86, 2.29, 2.36), (.020, .045, .066, .072, .058))
    slab = np.interp(B, (1.50, 1.68, 2.36), (.018, .013, .007))
    blade = np.stack([np.stack((B, sx * wide, sy * slab), 1) for sx, sy in ((-1, -.35), (-.4, -1), (.4, -1), (1, -.35), (1, .35), (.4, 1), (-.4, 1), (-1, .35))], 1).reshape(-1, 3)
    paddle = add('blade', blade, [(i * 8 + j, i * 8 + (j + 1) % 8, (i + 1) * 8 + (j + 1) % 8, (i + 1) * 8 + j) for i in range(25) for j in range(8)] + [tuple(range(8))[::-1], tuple(range(200, 208))], wood)
    # 桨桩与绳扣固定在舷上
    pin = np.array([(THOLE[0] + .017 * math.cos(x), THOLE[1] + .045 + .017 * math.sin(x), z) for z in (.10, THOLE[2] + .10) for x in t])
    add('thole', deck(pin), [(j, (j + 1) % k, k + (j + 1) % k, k + j) for j in range(k)] + [tuple(range(k, 2 * k))], wood)
    u = np.linspace(0, math.tau * 3, 150)
    core = np.stack((THOLE[0] + .034 * np.cos(u), THOLE[1] + .022 + .050 * np.sin(u), THOLE[2] - .02 + .012 * u / math.tau), 1)
    d = np.gradient(core, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    e = np.cross(d, (0, 0, 1))
    e /= np.linalg.norm(e, axis=1, keepdims=True)
    g = np.cross(d, e)
    q = np.arange(8) * math.tau / 8
    rope = (core[:, None] + .006 * (np.cos(q)[None, :, None] * e[:, None] + np.sin(q)[None, :, None] * g[:, None])).reshape(-1, 3)
    add('rope', deck(rope), [(i * 8 + j, i * 8 + (j + 1) % 8, (i + 1) * 8 + (j + 1) % 8, (i + 1) * 8 + j) for i in range(149) for j in range(8)], plain('rope', (.20, .155, .095), .9))
    for x in scene.objects:
        if x.name.startswith('V14 rower') and x.type == 'MESH':
            x.data.shade_smooth()

    def update(t):
        f = t * 24
        assert 0 <= f <= COUNT - 1.01, f
        p = pose(f)
        i = int(f)
        cloth = data['points'][i] if f == i else cached(i) * (1 - f + i) + cached(i + 1) * (f - i)
        put(coat, cloth)
        put(trousers, legs(p)[0])
        for o, v in cloths:
            put(o, torso(v, p))
        # 头：颈随胸，视线大致朝前，略跟着桨
        look = p['look'] if 'look' in p else turn('z', .10 * p['go'] - .10) @ turn('x', -.06 - .03 * p['go'])
        for o, v in head:
            z = np.clip((v[:, 2] - 1.33) / .09, 0, 1)[:, None]
            z = np.ones_like(z) if 'cap' in o.name else z * z * (3 - 2 * z)
            b = np.array((0, .035, 1.40))
            axis = torso(b[None], p)[0]
            put(o, torso(v, p) * (1 - z) + ((v - b) @ look.T + axis) * z)
        for o, v, side in shoes:
            _, _, ankle, tip, _ = p['leg', side]
            put(o, v @ turn('x', tip).T + ankle)
        for o, v, side in hands:
            _, elbow, wrist, grip = p[side]
            r = (wrist - grip) / np.linalg.norm(wrist - grip)
            axis = p['axis'] * -1                    # 虎口朝柄端
            put(o, grip + v[:, :1] * axis + v[:, 1:2] * r + v[:, 2:] * np.cross(axis, r))
        # 桨：叶面推水时竖着吃水，收桨时放平
        x = p['axis']
        flat = np.cross(x, (0, 1, 0))
        flat /= np.linalg.norm(flat)
        up = np.cross(x, flat)
        c, s = math.cos(1.25 * p['lift']), math.sin(1.25 * p['lift'])
        for o, v in ((pole, loom), (paddle, blade)):
            put(o, p['top'] + v[:, :1] * x + v[:, 1:2] * (c * flat + s * up) + v[:, 2:] * (c * up - s * flat))
        # 辫子贴背
        w = np.linspace(0, 1, m)
        z = 1.545 - .60 * w
        back = data['rest'][(data['rest'][:, 1] < .02) & (abs(data['rest'][:, 0]) < .05) & (data['rest'][:, 2] > .85)]
        y = np.array([back[np.argmin(abs(back[:, 2] - k)), 1] for k in z]) - .024
        y = np.where(z > 1.40, np.interp(z, (1.40, 1.46, 1.55), (y[np.argmin(abs(z - 1.39))], -.022, -.030)), y)
        y = np.convolve(np.pad(y, 5, 'edge'), np.ones(11) / 11, 'valid')
        sway = w ** 1.5 * (p['braid'] if 'braid' in p else .018 * math.sin(math.tau * t / BEAT - 1))
        thick = np.interp(w, (0, .1, .8, .93, 1), (.012, .0125, .0085, .006, .002))
        b = np.arange(3)[:, None] * math.tau / 3 + w * 54
        core = np.stack((sway + thick * np.sin(b), y + thick * .55 * np.sin(2 * b), np.broadcast_to(z, b.shape)), -1)
        a = np.arange(8) * math.tau / 8
        tube = (core[:, :, None] + (thick[None, :, None] * .72)[..., None] * np.stack((np.cos(a), np.sin(a), np.zeros(8)), -1)).reshape(-1, 3)
        put(braid, torso(tube, p))
        flutter(t)
    points = data['points']
    cached = lambda i: points[i]
    data = dict(points=points, rest=data['rest'], faces=data['faces'])
    return update


def dip():
    """桨叶入水处的平均位置（船坐标），供涟漪和特写机位对位。"""
    top, axis, _, _ = oar(BEAT * 24 * .2)
    water = -SEAT[2]
    p = top + axis * (water - top[2]) / axis[2]
    return p @ turn('z', YAW - math.pi / 2).T + SEAT


def check():
    rows = [pose(f) for f in np.arange(0, BEAT * 24, .5)]
    reach = np.array([r['reach'] for r in rows])
    print('伸展比 左臂 左腿 右臂 右腿 最大', reach.max(0).round(3), '最小', reach.min(0).round(3))
    for side in (-1, 1):
        a = np.array([[np.linalg.norm(r[side][1] - r[side][0]), np.linalg.norm(r[side][2] - r[side][1])] for r in rows])
        print('臂长', side, a.min(0).round(4), a.max(0).round(4))
    tips = np.array([r['top'] + r['axis'] * 2.36 for r in rows])
    print('叶尖 z（相对水面）', (tips[:, 2] + SEAT[2]).min().round(3), (tips[:, 2] + SEAT[2]).max().round(3), '前后', np.ptp(tips[:, 1]).round(3), '入水点', dip().round(3))
    wet = [(r['go'], (r['top'] + r['axis'] * 2.36)[2] + SEAT[2]) for r in rows]
    print('推桨时叶尖', np.round([z for (g, z), r in zip(wet, rows) if r['lift'] < .02][::6], 3))
    h = [min(p[side][1][2] for side in (-1, 1)) for p in rows]
    print('肘高', round(min(h), 3), round(max(h), 3), '跳变', max(np.abs(np.diff([np.r_[r[-1][1], r[1][1], r['pelvis']] for r in rows], axis=0)).max(0)).round(4))


if __name__ == '__main__':
    dict(asset=lambda: asset(sys.argv[2]), bake=lambda: bake(sys.argv[2]), check=check)[sys.argv[1]]()
