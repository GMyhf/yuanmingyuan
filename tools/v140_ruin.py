"""V14 遗址补模：用雕刻石件替换第 90 镜的圆管线脚、悬空花饰和光滑断柱，另补基座条石、残块和枯草。
python v140_ruin.py <雕刻目录> <材质目录>   读 out/v140-test/scenes/90.blend，写 90-ruin2.blend，原场景不改。
石件轮廓与风化出自 tools/ruins90（万同学），石色着色器出自 tools/film9；残块散布和枯草是示意，不是现状测绘。"""
import math, sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
sys.path.insert(0, str(Path(__file__).resolve().parent))
import finish9

SCENES = Path('out/v140-test/scenes')
FLOOR = -8.72


def strip(scene):
    """拆掉旧件：整件删除线脚、柱、碎石；合并网格里只删立面范围内的分量。"""
    for o in list(scene.objects):
        if o.name.startswith(('Limestone mouldings', 'Icosphere', 'Cylinder')):
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.view_layer.update()
    removed = 0
    for o in [o for o in scene.objects if o.name.startswith('Garden')]:
        me = o.data
        v = np.empty(len(me.vertices) * 3, 'f')
        me.vertices.foreach_get('co', v)
        m = np.array(o.matrix_world)
        w = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        loops = np.empty(len(me.loops), 'i4')
        me.loops.foreach_get('vertex_index', loops)
        face = loops.reshape(-1, 3)
        c = w[face].mean(1)
        near = np.flatnonzero((abs(c[:, 0]) < 30) & (c[:, 1] > 4) & (c[:, 1] < 58.5) & (c[:, 2] > -8.9))
        if not len(near):
            continue
        ids, inv = np.unique(w[face[near]].reshape(-1, 3).round(3), axis=0, return_inverse=True)
        inv = inv.reshape(-1, 3)
        p = np.arange(len(ids))
        while True:
            q, low = p.copy(), p[inv].min(1)
            for j in range(3):
                np.minimum.at(q, inv[:, j], low)
            q = q[q]
            if (q == p).all():
                break
            p = q
        label = p[inv[:, 0]]
        order = np.argsort(label, kind='stable')
        drop = []
        for part in np.split(order, np.flatnonzero(np.diff(label[order])) + 1):
            t = w[face[near[part]]].reshape(-1, 3)
            lo, hi = t.min(0), t.max(0)
            facade = lo[1] > 50 and hi[1] < 58 and lo[2] > -8.75 and abs(t[:, 0]).max() < 13 and not (len(part) == 273 or hi[2] < -7.45)
            rockery = lo[1] > 37 and hi[1] < 45.5 and (len(part) in (404, 463, 524, 560, 1925) or abs(t[:, 0]).max() < 5)
            size = hi - lo
            kerb = hi[1] < 34 and size[2] < .7 and size[:2].max() > 5 and len(part) < 60   # 花坛边的细长黑条
            if facade or rockery or kerb:
                drop.append(near[part])
        if not drop:
            continue
        drop = np.concatenate(drop)
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in drop], context='FACES')
        bm.to_mesh(me)
        bm.free()
        removed += len(drop)
    print('RUIN_STRIP', removed, flush=True)
    assert removed > 1000


def relief(name, path, mat):
    a = np.load(path)
    v, q, b, d = a['v'], a['q'], a['b'], a['d']
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v))
    me.vertices.foreach_set('co', v.ravel())
    me.loops.add(q.size + b.size)
    me.loops.foreach_set('vertex_index', np.concatenate([q.ravel(), b]))
    me.polygons.add(len(q) + 1)
    me.polygons.foreach_set('loop_start', np.arange(len(q) + 1, dtype='i') * 4)
    smooth = np.ones(len(q) + 1, bool)
    smooth[-1] = False
    me.polygons.foreach_set('use_smooth', smooth)
    me.update(calc_edges=True)
    me.attributes.new('Raking', 'FLOAT', 'POINT').data.foreach_set('value', d)
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def block(name, dims, seed, mat, cuts=22, chips=5, rough=.018, sharp=9):
    """一块条石：棱角磨圆、缺角、表面起伏；尺寸单位为米。"""
    import bmesh
    rng = np.random.default_rng(seed)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    p = np.array([v.co for v in bm.verts])
    k = sharp + 7 * rng.random()
    p /= (np.abs(p) ** k).sum(1, keepdims=True) ** (1 / k)
    half = np.array(dims) / 2
    p *= half
    for _ in range(chips):                       # 从棱角处劈掉小块
        n = rng.choice([-1, 1], 3) * rng.uniform(.25, 1, 3)
        if rng.random() < .55:
            n[rng.integers(3)] = 0
        n /= np.linalg.norm(n)
        reach = np.abs(n * half).sum()
        over = p @ n - reach * rng.uniform(.70, .93)
        p -= np.where(over > 0, over, 0)[:, None] * n
    shift = rng.uniform(-50, 50, 3)
    out = p / np.maximum(np.linalg.norm(p / half, axis=1, keepdims=True), .2) / half
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    for v, q, n in zip(bm.verts, p, out):
        s = Vector(q * 1.7 + shift)
        h = noise.fractal(s, 1, 2.1, 4) * .035 + noise.fractal(s * 7, 1, 2.1, 3) * rough
        v.co = q + n * h
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    me.materials.append(mat)
    return me


def put(scene, me, at, turn=(0, 0, 0), scale=1, name='V14 ruin block'):
    o = bpy.data.objects.new(name, me)
    o.location, o.rotation_euler, o.scale = at, turn, (scale,) * 3 if isinstance(scale, (int, float)) else scale
    scene.collection.objects.link(o)
    return o


def base(scene, mat):
    """石件底面在 -6.7 m，下面补三层条石；两端缺石，露出台阶状断口。"""
    rng = np.random.default_rng(90)
    for j, (z0, z1) in enumerate(((FLOOR - .05, -8.02), (-8.02, -7.34), (-7.34, -6.66))):
        for y, depth, reach in ((53.62, 1.95, 8.6), (52.45, 1.9, 12.7)):
            for side in (-1, 1):
                x = 0 if y > 53 else 8.15
                while x < reach - .3:
                    w = min(rng.uniform(1.05, 1.9), reach - x)
                    outer = x + w > reach - (1.4 - j * .5) and y > 53
                    if not (j == 2 and outer and rng.random() < .5):
                        me = block('V14 ruin ashlar', (w - .018, depth, z1 - z0 - .012), int(rng.integers(1 << 30)), mat, 18, 4, .010, 20)
                        put(scene, me, (side * (x + w / 2), y + rng.uniform(-.025, .025), (z0 + z1) / 2), (0, 0, rng.normal(0, .004)))
                    x += w


def clear(x, y):
    """给三个机位留出通道。"""
    for ex, ey, wide in ((-5.2, 37.2, 2.0), (-4.0, 39.5, 1.5), (-9.2, 21.5, 2.6), (4.6, 37.6, 2.3), (2.6, 40.4, 1.6), (0, 13.7, 3)):
        if (x - ex) ** 2 + (y - ey) ** 2 < wide ** 2:
            return False
    return not (abs(x) < 6.2 and y > 49.9)


def fallen(scene, mats, carved):
    rng = np.random.default_rng(1860)
    kinds = [block('V14 fallen', dims, 700 + i, mats[i % len(mats)], 24, 6) for i, dims in enumerate(
        [(1.6, .8, .62), (1.25, .85, .7), (1.0, .7, .5), (.9, .62, .66), (1.9, .7, .55), (.75, .7, .42), (1.35, 1.0, .5), (.8, .5, .4), (1.1, .95, .8), (.62, .45, .4)])]
    chips = [block('V14 chip', dims, 900 + i, mats[i % len(mats)], 9, 5, .03) for i, dims in enumerate([(.34, .25, .18), (.26, .22, .2), (.42, .28, .16), (.2, .16, .13)])]
    placed = []
    heaps = [(-10.2, 48.2, 2.6), (10.4, 47.6, 2.8), (-6.6, 47.2, 2.0), (6.9, 46.6, 2.2), (2.6, 43.6, 2.4), (-2.9, 42.2, 2.1), (-12.8, 41.5, 2.4), (12.6, 40.5, 2.6),
             (7.4, 36.6, 2.0), (-.8, 34.6, 1.8), (-12.2, 30.5, 2.2), (4.2, 25.6, 1.7), (-14.4, 24.6, 2.0), (12.2, 27.6, 2.4)]
    for cx, cy, spread in heaps:
        for _ in range(int(rng.integers(8, 14))):
            for _try in range(30):
                x, y = rng.normal(cx, spread * .62), rng.normal(cy, spread * .5)
                me = kinds[rng.integers(len(kinds))]
                size = rng.uniform(.62, 1.12)
                r = .42 * size * max(me.vertices[0].co.length, .9)
                if clear(x, y) and all((x - a) ** 2 + (y - b) ** 2 > (.72 * (r + c)) ** 2 for a, b, c in placed):
                    break
            else:
                continue
            placed.append((x, y, r))
            tilt = rng.normal(0, .16, 2)
            put(scene, me, (x, y, FLOOR + .20 * size), (*tilt, rng.uniform(0, math.tau)), size, 'V14 fallen')
    for _ in range(460):
        cx, cy, spread = heaps[rng.integers(len(heaps))]
        x, y = rng.normal(cx, spread * 1.15), rng.normal(cy, spread)
        if clear(x, y):
            put(scene, chips[rng.integers(4)], (x, y, FLOOR + .03), rng.uniform(0, 6.3, 3), rng.uniform(.5, 1.5), 'V14 chip')
    # 雕花残件倒在石堆旁：正面朝上或斜靠
    spots = [('remnant_-1', (-8.6, 45.0), (1.32, .10, .5), .74), ('fluted_-1', (8.3, 44.2), (1.25, -.16, -.9), .72), ('remnant_1', (1.4, 40.8), (1.1, .2, 2.2), .62),
             ('shoulder_1', (-4.4, 44.6), (1.38, .05, -.35), .66), ('fluted_-1', (-3.7, 37.4), (1.40, .06, .8), .60), ('shell_1', (11.6, 44.4), (1.12, .22, .3), .60)]
    # 雕面朝镜头斜靠：前倾角、侧倾角、朝向、大小
    spots = [(k, p, (.62 + .13 * (i % 3), t[1], (-.35, .45, -.12, .30, -.5, .22)[i]), z) for i, (k, p, t, z) in enumerate(spots)]
    for key, (x, y), turn, size in spots:
        src = carved[key]
        q = np.empty(len(src.data.vertices) * 3, 'f')
        src.data.vertices.foreach_get('co', q)
        centre = (q.reshape(-1, 3).min(0) + q.reshape(-1, 3).max(0)) / 2
        o = src.copy()
        o.name = 'V14 fallen carving'
        rot = Matrix.Rotation(turn[2], 4, 'Z') @ Matrix.Rotation(turn[1], 4, 'Y') @ Matrix.Rotation(-turn[0], 4, 'X')
        o.matrix_world = Matrix.Translation((x, y, 0)) @ rot @ Matrix.Diagonal((size, size * .42, size, 1)) @ Matrix.Translation(-Vector(centre))
        m = np.array(o.matrix_world)
        z = q.reshape(-1, 3) @ m[2, :3] + m[2, 3]
        o.matrix_world = Matrix.Translation((0, 0, FLOOR - .14 - float(z.min()))) @ o.matrix_world
        scene.collection.objects.link(o)
    print('RUIN_FALLEN', len(placed), flush=True)
    return heaps


def grass(scene, heaps):
    rng = np.random.default_rng(1111)
    verts, faces = [], []
    for _ in range(330):
        cx, cy, spread = heaps[rng.integers(len(heaps))]
        x, y = rng.normal(cx, spread * 1.5), rng.normal(cy, spread * 1.4)
        if not clear(x, y):
            continue
        for _b in range(int(rng.integers(10, 22))):
            a, h, w = rng.uniform(0, math.tau), rng.uniform(.14, .52), rng.uniform(.0022, .0048)
            root = Vector((x + rng.normal(0, .07), y + rng.normal(0, .07), FLOOR))
            bend, side = Vector((math.cos(a), math.sin(a), 0)) * h * rng.uniform(.1, .8), Vector((-math.sin(a), math.cos(a), 0)) * w
            for k in range(5):
                u = k / 4
                c = root + bend * u * u + Vector((0, 0, h * (u - .22 * u * u)))
                verts += [c - side * (1 - u * u), c + side * (1 - u * u)]
                if k:
                    i = len(verts)
                    faces.append((i - 4, i - 3, i - 1, i - 2))
    me = bpy.data.meshes.new('V14 dry grass')
    me.from_pydata([tuple(v) for v in verts], [], faces)
    m = bpy.data.materials.new('V140 dry grass')
    m.use_nodes = True
    s = m.node_tree.nodes['Principled BSDF']
    s.inputs['Base Color'].default_value, s.inputs['Roughness'].default_value = (.30, .21, .10, 1), .8
    me.materials.append(m)
    scene.collection.objects.link(bpy.data.objects.new('V14 dry grass', me))


def bare_trees(scene):
    """枯树原枝条过粗、没有梢：收细枝干，并从末端长出细梢。"""
    o = scene.objects['Grove']
    curve = o.data
    ends, starts = [], set()
    for sp in curve.splines:
        for p in sp.points:
            p.radius *= .40 + .34 * min(1, p.radius / .22)
        starts.add(tuple(round(c, 3) for c in sp.points[0].co[:3]))
        ends.append((tuple(sp.points[-1].co[:3]), tuple(sp.points[-2].co[:3]), sp.points[-1].radius))
    tips = [(np.array(a), np.array(a) - np.array(b), r) for a, b, r in ends if tuple(round(c, 3) for c in a) not in starts]
    rng = np.random.default_rng(1207)
    lines = []
    for at, way, r in tips:
        way /= max(np.linalg.norm(way), 1e-6)
        for _ in range(3):
            stack = [(at, way + rng.normal(0, .42, 3) + (0, 0, .10), rng.uniform(.30, .75), min(r, .0065), 0)]
            while stack:
                a, g, length, thick, level = stack.pop()
                g = g / np.linalg.norm(g)
                pts = [a]
                for _k in range(3):
                    g = g + rng.normal(0, .16, 3) + (0, 0, .05)
                    g /= np.linalg.norm(g)
                    pts.append(pts[-1] + g * length / 3)
                lines.append((np.array(pts), thick, thick * .30))
                if level < 1:
                    for k in (1, 2):
                        stack.append((pts[k], g + rng.normal(0, .65, 3), length * rng.uniform(.4, .65), thick * .55, 1))
    p = np.array([x[0] for x in lines])                                  # 条 × 4 点 × 3
    t = np.gradient(p, axis=1)
    t /= np.linalg.norm(t, axis=2, keepdims=True)
    a = np.cross(t, (.31, .17, .93))
    a /= np.maximum(np.linalg.norm(a, axis=2, keepdims=True), 1e-6)
    b = np.cross(t, a)
    rad = np.array([np.linspace(x[1], x[2], 4) for x in lines])[:, :, None, None]
    turn = np.arange(3) * math.tau / 3
    v = p[:, :, None] + rad * (a[:, :, None] * np.cos(turn)[None, None, :, None] + b[:, :, None] * np.sin(turn)[None, None, :, None])
    n = len(lines)
    quad = np.array([(i * 3 + j, i * 3 + (j + 1) % 3, i * 3 + 3 + (j + 1) % 3, i * 3 + 3 + j) for i in range(3) for j in range(3)])
    faces = (quad[None] + 12 * np.arange(n)[:, None, None]).reshape(-1, 4)
    me = bpy.data.meshes.new('V14 twigs')
    me.vertices.add(n * 12)
    me.vertices.foreach_set('co', v.astype('f').ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set('vertex_index', faces.astype('i').ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set('loop_start', np.arange(len(faces), dtype='i') * 4)
    me.update(calc_edges=True)
    bark = curve.materials[0]
    bark.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.088, .070, .056, 1)
    me.materials.append(bark)
    scene.collection.objects.link(bpy.data.objects.new('V14 twigs', me))
    print('RUIN_TWIGS', len(tips), n, flush=True)


def main():
    carving, finish9.MATS = Path(sys.argv[1]), Path(sys.argv[2]).resolve()
    bpy.ops.wm.open_mainfile(filepath=str((SCENES / '90.blend').absolute()))
    scene = bpy.context.scene
    strip(scene)
    stones = [finish9.stone(f'Ruin limestone {i}', level) for i, level in enumerate((1.04, .90, .78))]
    carved = {p.stem: relief('V14 ruin ' + p.stem, p, stones[0]) for p in sorted(carving.glob('*.npz'))}
    assert len(carved) == 16
    carved['fluted_-1'].location.z = -.24    # 左侧残柱原与承托脱开，落实到石面上
    for m in stones:                         # 近照里石料为灰白，压掉晨景配色里的黄褐
        t, bs = m.node_tree, next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        link = bs.inputs['Base Color'].links[0]
        h = t.nodes.new('ShaderNodeHueSaturation')
        h.inputs['Saturation'].default_value, h.inputs['Value'].default_value = .52, 1.22
        t.links.new(link.from_socket, h.inputs['Color'])
        t.links.new(h.outputs[0], bs.inputs['Base Color'])
        bs.name = 'Principled BSDF'
    for o in scene.objects:                  # 池沿、平台原是褐色旧材质，换成同一石料
        if o.name in ('Garden.008', 'Garden.009'):
            o.data.materials[0] = stones[2]
    base(scene, stones[1])
    heaps = fallen(scene, stones, carved)
    grass(scene, heaps)
    bare_trees(scene)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str((SCENES / '90-ruin2.blend').absolute()), compress=False)
    print('RUIN_SAVED', len(scene.objects), sum(len(o.data.vertices) for o in scene.objects if o.type == 'MESH'), flush=True)


if __name__ == '__main__':
    main()
