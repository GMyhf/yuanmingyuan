"""V16.0 审片修改：方壶亭角梁、碎叶，第 6、19 镜垂柳与岸面，第 22 镜远岸与船灯，第 23 镜新机位，小船船壳，诗卷，石像。
用法同 v140_previs：python v160_fix.py <输出目录> <宽> <采样> <镜> <帧号...|--queue>。画面其余部分沿用 v152_motion / v140_previs / v150_real。
船壳、垂柳、灯火、诗卷字迹均为示意；园中小船的船型未见记载，待核。"""
import json, math, os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
from mathutils import Vector
import v140_previs as previs
import v140_test as still

OFF = set(os.environ.get('V160_OFF', '').split(','))


def points(o):
    v = np.empty(len(o.data.vertices) * 3, 'f')
    o.data.vertices.foreach_get('co', v)
    m = np.array(o.matrix_world)
    return v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]


def family(scene, *names):
    return [o for o in scene.objects if o.type == 'MESH' and o.name.startswith('Garden') and o.data.materials and o.data.materials[0].get('family') in names]


def cut(o, gone):
    import v141_fanghu
    v141_fanghu.cut(o, gone)


# ---- 第 17、18、20 镜：方壶三亭
def beams(scene):
    """老角梁原是两根交叉的方料，外端每 1.3 米坠下 0.6 米，像断木戳出檐外。换成一根顺着椽底、端头带卷杀的角梁。"""
    import v141_fanghu as fh
    for centre, crown, k0, _, _, wood in fh.PAVILIONS:
        o = scene.objects[wood]
        v, comps = fh.parts(o, centre, crown - 7.2)
        found, lost = {}, np.zeros(len(v), bool)
        for c in comps:
            p = v[c]
            m = p.mean(0)
            if len(c) != 24 or abs(abs(m[0]) - abs(m[1])) > .20:
                continue
            sx, sy = np.sign(m[:2])
            d, t = (p[:, 0] * sx + p[:, 1] * sy) / 2 ** .5, (p[:, 0] * sy - p[:, 1] * sx) / 2 ** .5
            near, far = d < d.min() + .3 * np.ptp(d), d > d.max() - .3 * np.ptp(d)
            drop = p[near, 2].mean() - p[far, 2].mean()
            if np.ptp(d) > .8 * k0 and drop > .30 * np.ptp(d) and d.min() > 3 * k0:
                found.setdefault((sx, sy, round(float(p[:, 2].mean() / k0))), []).append((d.min(), d.max(), p[near, 2].mean(), p[:, 2].max()))
                lost[c] = True
        V, F = [], []
        if found:
            tint = np.empty(len(v) * 4, 'f')
            o.data.attributes['Tint'].data.foreach_get('color', tint)
            tint = np.median(tint.reshape(-1, 4)[lost], 0)
        for (sx, sy, _), rows in found.items():
            d0, d1, z0, top = np.array(rows).mean(0)
            h, w = .20 * k0, .105 * k0
            d1 -= .10 * k0
            rise = lambda d: z0 - .165 * (d - d0)                         # 与两旁椽子同坡
            cross = [(d0, rise(d0) + h / 2)] + [(d1 + a * k0, rise(d1) + h / 2 - q * h) for a, q in ((0, 0), (.025, .16), (-.005, .30), (-.035, .38), (-.030, .55), (-.085, .72), (-.150, .82), (-.170, 1.))] + [(d0, rise(d0) - h / 2)]
            out, side = np.array((sx, sy, 0)) / 2 ** .5, np.array((sy, -sx, 0)) / 2 ** .5
            n, base = len(cross), sum(map(len, V))
            V.append(np.array([out * d + side * s * w + (0, 0, z) for s in (-1, 1) for d, z in cross]) + [*centre, 0])
            F += [tuple(base + i for i in range(n)), tuple(base + n + i for i in reversed(range(n)))] + [(base + i, base + n + i, base + n + (i + 1) % n, base + (i + 1) % n) for i in range(n)]
        print('BEAMS', wood, centre, '拆', int(lost.sum()) // 24, '新', len(V), flush=True)
        if not V:                                    # 两侧亭是中距模型，本来没有这两根
            continue
        assert len(V) == 8 and lost.sum() == 24 * 16, (len(V), lost.sum())
        cut(o, lost)
        fh.build(bpy, scene, 'V160 corner beam', np.concatenate(V), F, o.data.materials[0], tint)


def litter(scene, names):
    """远树的树干没有载入，只剩碎叶浮在亭后：整株收掉。"""
    for k in names:
        scene.objects[k].hide_render = scene.objects[k].hide_viewport = True


# ---- 地面与岸石
def ground(scene, box, seed, count):
    """岸面两种底色收成一种，铺短草；浅色点景石压暗。box 为场景坐标里的矩形。"""
    x0, y0, x1, y1 = box
    for o in family(scene, 'ground'):
        a = o.data.color_attributes.get('Tint')
        if not a:
            continue
        c = np.empty(len(a.data) * 4, 'f')
        a.data.foreach_get('color', c)
        c = c.reshape(-1, 4)
        c[:, :3] = np.where(c[:, :3].min(1, keepdims=True) > .95, (.60, .68, .46), c[:, :3])
        a.data.foreach_set('color', c.ravel())
    for o in family(scene, 'rock'):
        a = o.data.color_attributes.get('Tint')
        c = np.empty(len(a.data) * 4, 'f')
        a.data.foreach_get('color', c)
        c = c.reshape(-1, 4)
        c[:, :3] *= (.42, .44, .44)
        a.data.foreach_set('color', c.ravel())
    turf(scene, box, seed, count)


def turf(scene, box, seed, count):
    rng = np.random.default_rng(seed)
    x0, y0, x1, y1 = box
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    hide = [o for o in scene.objects if o.type == 'MESH' and not o.hide_viewport and not o.hide_render and not (o.data.materials and o.data.materials[0] and o.data.materials[0].get('family') in ('ground', 'water', 'stone'))]
    for o in hide:
        o.hide_viewport = True
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    spots = []
    for x, y in rng.uniform((x0, y0), (x1, y1), (count, 2)):
        ok, hit, n, _, o, _ = scene.ray_cast(dg, Vector((x, y, box_top)), Vector((0, 0, -1)))
        if ok and o.data.materials[0].get('family') == 'ground' and n.z > .3:
            spots.append(hit)
    for o in hide:
        o.hide_viewport = False
    # 一丛二十来根的弯叶，三种丛形
    mats = []
    for name, color in (('sedge', (.060, .085, .028)), ('dry sedge', (.150, .125, .055))):
        m = still.dark(name, color, .75)
        mats.append(m)
    tufts = []
    for k in range(4):
        n = 46
        a, lean, h = rng.uniform(0, math.tau, n), rng.uniform(.05, .32, n), rng.uniform(.16, .46, n)
        root = rng.normal(0, .10, (n, 2))
        u = np.linspace(0, 1, 5)
        verts, faces = [], []
        for i in range(n):
            d, s = np.array((math.cos(a[i]), math.sin(a[i]))), np.array((-math.sin(a[i]), math.cos(a[i])))
            for j, q in enumerate(u):
                p = root[i] + d * lean[i] * q ** 1.7
                w = .0060 * (1 - q ** 2) + .0004
                verts += [(*(p - s * w), h[i] * q), (*(p + s * w), h[i] * q)]
                if j:
                    b = len(verts)
                    faces.append((b - 4, b - 3, b - 1, b - 2))
        me = bpy.data.meshes.new(f'V160 tuft {k}')
        me.from_pydata(verts, [], faces)
        me.materials.append(mats[k == 3])
        tufts.append(me)
    for p in spots:
        o = bpy.data.objects.new('V160 tuft', tufts[int(rng.choice(4, p=(.3, .3, .28, .12)))])
        k = rng.uniform(.7, 1.7)
        o.location, o.scale, o.rotation_euler[2] = p, (k, k, k * rng.uniform(.8, 1.2)), rng.uniform(0, math.tau)
        scene.collection.objects.link(o)
    print('TURF', len(spots), '/', count, flush=True)


def fringe(scene, centres, seed):
    """水边几丛高草、菖蒲：打散笔直的岸线，也盖住两片地形相接处的一道斜痕。"""
    rng = np.random.default_rng(seed)
    bpy.context.view_layer.update()
    dg, n = bpy.context.evaluated_depsgraph_get(), 0
    base = bpy.data.meshes['V160 tuft 0'], bpy.data.meshes['V160 tuft 1']
    for x0, y0, r, count in centres:
        for x, y in rng.normal((x0, y0), r, (count, 2)):
            at, found = Vector((x, y, box_top)), None
            for _ in range(12):                  # 穿过树和灌木，找到地面或水面
                ok, hit, _, _, o, _ = scene.ray_cast(dg, at, Vector((0, 0, -1)))
                if not ok:
                    break
                if o.data.materials[0] and o.data.materials[0].get('family') in ('ground', 'water'):
                    found = hit
                    break
                at = hit - Vector((0, 0, .02))
            if not found:
                continue
            o = bpy.data.objects.new('V160 fringe', base[n % 2])
            k = rng.uniform(1.0, 1.7)
            o.location, o.scale, o.rotation_euler[2] = found, (k * .9, k * .9, k * rng.uniform(1.5, 2.6)), rng.uniform(0, math.tau)
            scene.collection.objects.link(o)
            n += 1
    print('FRINGE', n, flush=True)


box_top = -60.


def willows(scene, want, heights, seed, keep=1.):
    import v160_willow
    old = [o for o in scene.objects if o.type == 'MESH' and o.name.startswith(('V1331 broad_high', 'V1331 broad_mid')) and not o.hide_render]
    bpy.context.view_layer.update()
    old = [o for o in old if want(np.array([o.matrix_world @ Vector(c) for c in o.bound_box]))]
    return v160_willow.replace(bpy, scene, old, heights, seed, keep)


def shot6(scene):
    willows(scene, lambda b: b[:, 0].max() > -60 and b[:, 1].max() < 215, (8.5, 12), 6)
    ground(scene, (-45, 95, 45, 150), 61, 9000)


def shot19(scene):
    willows(scene, lambda b: b[:, 0].max() > -70 and b[:, 1].max() < 230, (7.5, 11.5), 19, .5)
    ground(scene, (18, 108, 82, 160), 191, 26000)
    fringe(scene, ((59.5, 141.6, 1.5, 230), (56.6, 142.6, 1.2, 160), (49, 128.5, 1.6, 90), (66, 145, 1.0, 40), (41, 121, 1.5, 60)), 192)
    scene.view_settings.exposure += .30


# ---- 第 22 镜
def far_shore(scene, seed, tries, xs, ys):
    """福海对岸山坡上疏密相间的一线柳树。"""
    import v160_willow
    rng, pool = np.random.default_rng(seed), v160_willow.kinds(bpy, 3)
    bpy.context.view_layer.update()
    dg, n = bpy.context.evaluated_depsgraph_get(), 0
    for i in range(tries):
        x, y = rng.uniform(*xs), rng.uniform(*ys)
        ok, hit, _, _, o, _ = scene.ray_cast(dg, Vector((x, y, 60)), Vector((0, 0, -1)))
        if not ok or o.type != 'MESH' or not o.data.materials or o.data.materials[0].get('family') != 'ground' or math.sin(y * .043 + 1) + rng.normal(0, .5) < -.1:
            continue
        me, tall = pool[int(rng.integers(3))]
        t = bpy.data.objects.new('V160 willow', me)
        k = rng.uniform(7, 13) / tall
        t.location, t.scale, t.rotation_euler[2] = hit, (k, k, k), rng.uniform(0, math.tau)
        scene.collection.objects.link(t)
        n += 1
    return n


def shot22(scene):
    """远岸：主体没有载入的那座殿只剩石台和栏杆，像一堵黑墙，拆掉；换成岸边一线柳树，两三点灯火。船灯改纸灯。"""
    gone = 0
    for o in list(scene.objects):
        if o.type != 'MESH' or o.hide_render or not o.name.startswith('Garden') or o.data.materials[0].get('family') in ('water', 'ground', 'leaf'):
            continue
        v = points(o)
        pick = (v[:, 0] > 200) & (v[:, 1] > -260) & (v[:, 1] < 120) & (v[:, 2] > -1.6)
        if pick.any():
            cut(o, pick)
            gone += int(pick.sum())
    n = far_shore(scene, 22, 260, (222, 330), (-150, 175))
    print('SHORE', '拆', gone, '柳', n, flush=True)
    lamp = scene.objects['V14 boat lantern']
    bs = lamp.data.materials[0].node_tree.nodes['Principled BSDF']
    bs.inputs['Emission Color'].default_value, bs.inputs['Emission Strength'].default_value = (1, .36, .085, 1), 3.2


# ---- 第 23 镜
CAM23 = dict(eye=(1890, 21, -334), aim=(1694, 2, -166), lens=54, focus=(1720, 5, -190), ev=1.85, sky=.010) | json.loads(os.environ.get('V160_CAM', '{}'))


def shot23(scene):
    """低机位长焦：屋顶层层退进夜雾；近岸换柳，沿岸布一路矮灯笼，灯影落水。随后与窗灯一起逐盏熄灭。灯火为艺术处理。"""
    for o in family(scene, 'rock'):
        a = o.data.color_attributes.get('Tint')
        a.data.foreach_set('color', np.tile(np.array((.34, .37, .38, 1), 'f'), len(a.data)))
    water = -420.
    eye = np.array(previs.place(11, still.SHOTS[23][1]['eye']))
    aim = np.array(previs.place(11, still.SHOTS[23][1]['aim']))
    way = (aim - eye)[:2] / np.linalg.norm((aim - eye)[:2])

    def seen(p, far, wide):
        d = np.asarray(p)[:2] - eye[:2]
        return 25 < d @ way < far and abs(d @ (-way[1], way[0])) < wide * (d @ way)
    willows(scene, lambda b: b[:, 2].min() < water + 3.2 and seen(b.mean(0), 260, .42), (7, 11), 23, .75)
    for o in scene.objects:                      # 射线只问地面和水面
        o.hide_viewport = not (o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].get('family') in ('ground', 'water')) or o.hide_render
    bpy.context.view_layer.update()
    dg, rng, spots = bpy.context.evaluated_depsgraph_get(), np.random.default_rng(230), []

    def top(x, y):
        ok, hit, _, _, o, _ = scene.ray_cast(dg, Vector((x, y, water + 60)), Vector((0, 0, -1)))
        return (hit.z, o.data.materials[0].get('family')) if ok else (0, None)
    for _ in range(30000):
        if len(spots) == 16:
            break
        d, side = rng.uniform(60, 330), rng.uniform(-.36, .36)
        x, y = eye[:2] + way * d + np.array((-way[1], way[0])) * side * d
        z, kind = top(x, y)
        if kind != 'ground' or not water + .25 < z < water + 1.3 or any(np.hypot(x - p[0], y - p[1]) < 13 for p in spots):
            continue
        if any(top(x + 3.0 * math.cos(a), y + 3.0 * math.sin(a))[1] == 'water' for a in np.arange(8) * math.pi / 4):
            spots.append((x, y, z))
    # 镜头后退时会从左下角闯进画面的灯不要
    spots = [p for p in spots if (np.array(p[:2]) - eye[:2]) @ way > 92 and abs((np.array(p[:2]) - eye[:2]) @ (-way[1], way[0])) < .33 * ((np.array(p[:2]) - eye[:2]) @ way)]
    for o in scene.objects:
        o.hide_viewport = False
    ball, post = bpy.data.objects.new('t', None), still.dark('shore post', (.05, .03, .015))
    bpy.data.objects.remove(ball)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.21, segments=24, ring_count=14, location=(0, 0, -900))
    globe = bpy.context.object.data
    globe.materials.append(still.emissive('shore lantern', (1, .36, .085), 3.0))
    bpy.ops.mesh.primitive_cylinder_add(radius=.035, depth=1.5, location=(0, 0, -900))
    stick = bpy.context.object.data
    stick.materials.append(post)
    for x, y, z in spots:                        # 名字沿用 V14 window，由 v140_previs 的熄灯逻辑一并管理
        o = bpy.data.objects.new('V14 window glow shore', globe)
        o.location, o.scale, o.visible_shadow = (x, y, z + 1.62), (1, 1, 1.3), False
        q = bpy.data.objects.new('V160 shore post', stick)
        q.location = (x, y, z + .75)
        lamp = bpy.data.lights.new('V14 window shore', 'POINT')
        lamp.energy, lamp.color, lamp.shadow_soft_size = 60, (1, .50, .20), .2
        w = bpy.data.objects.new('V14 window shore', lamp)
        w.location, w.visible_glossy = (x, y, z + 1.62), False
        for k in (o, q, w):
            scene.collection.objects.link(k)
    print('SHORE_LAMPS', len(spots), [tuple(round(float(v), 1) for v in p) for p in spots[:4]], flush=True)


def boats(scene, n):
    if (Path(__file__).parent / 'v160_boat.py').exists() and 'boat' not in OFF:
        import v160_boat
        v160_boat.refit(scene, n)


def shot16(scene):
    image = bpy.data.images.load(str(Path('out/v160/asset/verse.png').absolute()))
    for m in bpy.data.materials:
        if m.name.startswith('Verse'):
            for k in m.node_tree.nodes:
                if k.type == 'TEX_IMAGE':
                    k.image, k.interpolation = image, 'Cubic'


def shot11(scene):
    import v160_statue
    v160_statue.dress(scene)


shot10 = shot12 = shot11


def shot4(scene):
    print('SHORE', '柳', far_shore(scene, 4, 900, (170, 420), (-60, 330)), flush=True)      # 雾散后对岸是光坡，补一线树


def fix(n, scene):
    if n in (17, 18, 20) and 'beam' not in OFF:
        beams(scene)
    if n in (17, 20):
        litter(scene, ('Garden.344', 'Garden.345') if n == 17 else ('Garden.264', 'Garden.344', 'Garden.345'))
    if n in (4, 6, 10, 11, 12, 16, 19, 22):
        globals()[f'shot{n}'](scene)
    if n in (4, 5, 19, 22):
        boats(scene, n)


def main():
    n = int(sys.argv[4])
    if n in (4, 5, 19, 22):
        import v152_motion as entry
        previs_main, previs.main = previs.main, lambda: None
        entry.main()                             # 只装上新推桨，不渲
        previs.main = previs_main
    if n in (10, 11, 12):
        import v150_real as entry
        previs_main, previs.main = previs.main, lambda: None
        entry.main()                             # 只装上写实石材、池水和树
        previs.main = previs_main
    if n == 23:
        still.SHOTS[23][1].update({k: tuple(v) if isinstance(v, list) else v for k, v in CAM23.items() if k != 'move'})
        previs.MOVE[23] = CAM23.get('move', ((6, 1.0, 4), (2, 0, 1)))
    import v160_summer as summer                 # 园中一日为盛夏晴天
    if 'summer' not in OFF:
        summer.patch(n)
    old = previs.setup

    def setup(k, scene):
        if k == 23:                              # 岸灯先建好，v140_previs 的熄灯表才收得进去
            shot23(scene)
        updates = old(k, scene)
        fix(k, scene)
        if k in (4, 5, 19, 22) and 'oar' not in OFF:
            import v160_oar
            updates = [*updates, v160_oar.refit(scene)]
        if 'summer' not in OFF and k in summer.CASE:
            updates = [*updates, *summer.light(scene, k)]
            if k in (6, 19):
                summer.shore(scene, k)
                updates.append(summer.lotus(scene, k))
        return updates
    previs.setup = setup
    previs.main()


if __name__ == '__main__':
    main()
