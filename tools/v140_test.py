"""V14 试镜：分镜表里尚无样片的 18 镜，各一张静帧。直接打开 v140_dump.py 转存的 .blend。
python v140_test.py <输出目录> <宽> <采样> <分镜号...>     python v140_test.py boat   （从舟行场景取出独立小船）
只改机位、灯光、大气，另加雪、芦苇、归鸟、灯火和远景小船，都是艺术处理；建筑几何不动。"""
import math, os, sys, time
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector
sys.path.insert(0, str(Path(__file__).resolve().parent))
from v140_cine import CASES, ORIGIN, direct, place

SCENES = Path(os.getenv('V140_SCENES', 'out/v140-test/scenes'))


def b(x, y, z):
    """本地 Blender 坐标 → place() 的写法。"""
    return x, z, -y


DAWN = dict(sun=(120, 6), power=7.5, color=(1, .62, .38), size=.03, sky=.17, air=.0045, mist=(3.2, .055), ev=.55, floor=-9.6)
MORNING = dict(floor=-15.6, mist=None, sky=.13, size=.012)
SHOTS = {
    1: (90, dict(DAWN, eye=b(-5.2, 37.2, 0), above=.62, aim=b(.1, 52.5, -3.9), lens=18.5, focus=b(-1, 51, -4), fstop=4)),
    2: (90, dict(DAWN, eye=b(4.8, 37.2, 0), above=.9, aim=b(-7.9, 52, -4.5), lens=80, focus=b(-8.6, 51.9, -4.6), fstop=2.2,
                 sun=(124, 9), power=7, sky=.15, air=.004, ev=.35)),
    3: (90, dict(DAWN, eye=b(0, 13.7, -5.75), aim=b(0, 51, -2.87), lens=34.58, focus=b(0, 51, -3), fstop=5.6, ev=.7)),
    5: (16, dict(CASES[16, 155], eye=(806.2, .45, -3.9), aim=(803.6, .28, -7.3), lens=80, focus=(803.65, .1, -7.2), fstop=2.2,
                 mist=(2.5, .02), sky=.7, ev=1.05)),
    6: (4, dict(eye=(915, 1.3, 62), aim=(832, 8.5, -50), lens=56, focus=(840, 6, -35), fstop=4, sun=(62, 6), power=11,
                color=(1, .64, .38), size=.03, sky=.16, air=.0026, mist=(5, .016), ev=.35)),
    10: (8, dict(MORNING, eye=b(32.5, -6.5, -14.6), aim=b(57, 1.5, -7.6), lens=26, focus=b(56, 0, -8), fstop=5.6,
                 sun=(218, 36), power=6.5, color=(1, .87, .70), sky=.07, air=.0012, ev=0)),
    11: (17, dict(MORNING, eye=b(37.2, 5.0, -14.2), aim=b(48.4, 10.6, -11.7), lens=70, focus=b(47.1, 10.5, -12.1), fstop=2.8,
                  sun=(218, 36), power=6.5, color=(1, .87, .70), sky=.06, air=.001, ev=0)),
    12: (17, dict(MORNING, eye=b(43.2, 1.6, -14.55), aim=b(46.5, 4.5, -15.2), lens=58, focus=b(45.4, 4.6, -15.2), fstop=2.2,
                  sun=(218, 36), power=6.5, color=(1, .87, .70), sky=.06, air=.0006, ev=0)),
    14: (13, dict(CASES[13, 150], eye=(101.7, 1.95, 475.95), aim=(98.4, 3.35, 476.75), lens=58, focus=(98.6, 3.45, 476.85), fstop=1.6, sky=.06, ev=.35,
                  lamps=[(99.5, 1.2, 476.6)], lamp_power=500, lamp_color=(1, .62, .36))),
    15: (91, dict(eye=b(2.35, -1.95, 1.5), aim=b(-1.7, .55, 1.32), lens=30, focus=b(-.4, 0, 1.05), fstop=2.8, floor=0,
                  sun=(262, 25), power=16, color=(1, .74, .46), size=.012, sky=.10, air=.022, air_half=4.4, air_centre=(0, 0), air_top=3.9,
                  mist=None, ev=.45)),
    16: (92, dict(eye=b(-.62, -.62, 1.23), aim=b(.12, .22, 1.03), lens=80, focus=b(-.02, .06, 1.04), fstop=2.4, floor=0,
                  sun=(262, 25), power=14, color=(1, .74, .46), size=.012, sky=.12, air=.02, air_half=4.4, air_centre=(0, 0), air_top=3.9,
                  mist=None, ev=.1)),
    18: (5, dict(CASES[5, 100], eye=(936, 1.6, -317), aim=(904.2, 11.2, -335.8), lens=120, focus=(906, 9.5, -334.6), fstop=4, air=.0005, sky=.07, ev=-.65)),
    19: (4, dict(eye=(985, 4.8, -5), aim=(843, 1.5, -68), boat=(946, 0, -20), lens=80, focus=(946, 1.5, -20), fstop=4, sun=(292, 6), power=7,
                 color=(1, .54, .25), size=.02, sky=.07, air=.0007, mist=(3, .004), ev=-.6)),
    20: (5, dict(CASES[5, 101], lamps=[(900, 6.2, -341), (850.5, 5.7, -352.5)], lamp_power=800, lamp_color=(1, .56, .27), ev=.95)),
    21: (13, dict(CASES[13, 151], sun=(285, -2), power=.05, sky=.34, air=.006, ev=.75)),
    23: (11, dict(eye=(1885, 72, -325), aim=(1690, 0, -158), lens=30, focus=(1640, 5, -110), fstop=8, sun=(205, 30), power=.42,
                  color=(.62, .76, 1), size=.01, sky=.012, air=.0011, air_half=2500, air_top=45, mist=(7, .006), ev=2.1)),
    22: (16, dict(eye=(790.5, 3.2, -1.5), aim=(840, .9, 5), lens=48, focus=(828, 1, 4), fstop=4, sun=(104, 24), power=.35,
                  color=(.62, .76, 1), size=.01, sky=.014, air=.0016, mist=(3, .008), ev=1.3)),
    24: (90, dict(DAWN, eye=b(-9.2, 21.5, 0), above=.9, aim=b(.6, 52, -4), lens=30, focus=b(0, 50, -5), fstop=5.6)),
}
HEAD22 = .5                                      # 第 22 镜船头朝向（弧度）；V17.2 改近侧面，见 v172_fix
SKY_COLOR = {22: (.10, .17, .34), 23: (.10, .17, .34)}


def emissive(name, color, strength):
    m = bpy.data.materials.new('V140 ' + name)
    m.use_nodes = True
    s = m.node_tree.nodes['Principled BSDF']
    s.inputs['Base Color'].default_value = (*color, 1)
    s.inputs['Emission Color'].default_value = (*color, 1)
    s.inputs['Emission Strength'].default_value = strength
    return m


def dark(name, color, rough=.8):
    m = emissive(name, color, 0)
    m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = rough
    return m


def snow(scene):
    """薄雪：只积在朝上的面，用噪声打散边界。"""
    for m in {m for o in scene.objects if o.type == 'MESH' for m in o.data.materials if m and m.node_tree}:
        t = m.node_tree
        bs = t.nodes.get('Principled BSDF')
        if not bs or m.name.startswith('V140') or bs.inputs['Metallic'].default_value > .4:
            continue
        new, link = t.nodes.new, t.links.new
        geo = new('ShaderNodeNewGeometry')
        up = new('ShaderNodeSeparateXYZ')
        link(geo.outputs['Normal'], up.inputs[0])
        n = new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = .9
        n.inputs['Detail'].default_value = 7
        link(geo.outputs['Position'], n.inputs['Vector'])
        a = new('ShaderNodeMath')
        a.operation = 'MULTIPLY_ADD'
        link(n.outputs[0], a.inputs[0])
        a.inputs[1].default_value = .9
        link(up.outputs['Z'], a.inputs[2])
        r = new('ShaderNodeMapRange')
        r.inputs['From Min'].default_value = 1.13
        r.inputs['From Max'].default_value = 1.30
        link(a.outputs[0], r.inputs[0])
        mix = new('ShaderNodeMixRGB')
        base = bs.inputs['Base Color']
        if base.is_linked:
            link(base.links[0].from_socket, mix.inputs[1])
        else:
            mix.inputs[1].default_value = base.default_value
        mix.inputs[2].default_value = (.70, .74, .80, 1)
        link(r.outputs[0], mix.inputs[0])
        link(mix.outputs[0], base)


def mesh(scene, name, verts, faces, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o


def reeds(scene, eye, aim):
    """镜头前虚化的芦苇，只占画面下缘两侧。"""
    rng = np.random.default_rng(1744)
    fwd = Vector((aim - eye)[:2]).normalized()
    side = Vector((fwd.y, -fwd.x))
    verts, faces = [], []
    for _ in range(170):
        d = rng.uniform(3.2, 7.5)
        s = rng.choice([-1, 1], p=[.68, .32]) * rng.uniform(.13, .42) * d
        root = Vector((eye.x + fwd.x * d + side.x * s, eye.y + fwd.y * d + side.y * s, place(4, (0, 0, 0)).z - .1))
        h, lean, w = rng.uniform(.8, 1.9), rng.normal(0, .28), rng.uniform(.006, .013)
        turn = rng.uniform(0, math.tau)
        for k in range(7):
            u = k / 6
            c = root + Vector((math.cos(turn), math.sin(turn), 0)) * lean * h * u * u + Vector((0, 0, h * (u - .12 * u * u)))
            q = Vector((side.x, side.y, 0)) * w * (1 - u ** 3)
            verts += [c - q, c + q]
            if k:
                i = len(verts)
                faces.append((i - 4, i - 3, i - 1, i - 2))
    mesh(scene, 'V14 reeds', verts, faces, dark('reed', (.045, .055, .02)))


def birds(scene, eye, aim):   # 静帧用；动态见 v140_previs.flock
    rng = np.random.default_rng(18)
    q = (aim - eye).to_track_quat('-Z', 'Y')
    verts, faces = [], []
    for i in range(11):
        c = eye + q @ Vector((-25 + 1.7 * i + rng.normal(0, .8), 9.2 - abs(i - 4) * .7 + rng.normal(0, .7), -180))
        flap, s = rng.uniform(.15, .7), rng.uniform(.75, .95)
        n = len(verts)
        for x, y, z in ((0, .08, .5), (0, -.10, -.5), (.5, flap * .8 + .05, .1), (1.05, flap * .7, -.2), (-.5, flap * .8 + .05, .1), (-1.05, flap * .7, -.2)):
            verts.append(c + q @ (Vector((x, y, z * .6)) * s))
        faces += [(n, n + 1, n + 2), (n + 1, n + 3, n + 2), (n, n + 4, n + 1), (n + 1, n + 4, n + 5)]
    mesh(scene, 'V14 birds', verts, faces, dark('bird', (.02, .02, .022)))


def boat(scene, at, heading, lantern=False):
    with bpy.data.libraries.load(str(SCENES.absolute() / 'boat.blend')) as (src, dst):
        dst.objects = src.objects
    root = bpy.data.objects.new('V14 far boat', None)
    scene.collection.objects.link(root)
    for o in dst.objects:
        scene.collection.objects.link(o)
        o.parent = root
        o.hide_render = False
    root.location, root.rotation_euler = at, (0, 0, heading)
    if lantern:
        p = Vector(at) + Vector((math.cos(heading), math.sin(heading), 0)) * -2.6 + Vector((0, 0, .95))
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.10, location=p)
        o = bpy.context.object
        o.name = 'V14 boat lantern'
        o.scale.z = 1.35
        o.data.materials.append(emissive('boat lantern', (1, .42, .12), 14))
        o.visible_shadow = False
        bpy.ops.mesh.primitive_cylinder_add(radius=.018, depth=1.0, location=p - Vector((0, 0, .5)))
        bpy.context.object.name = 'V14 boat post'
        bpy.context.object.data.materials.append(dark('lantern post', (.05, .03, .015)))
        lamp = bpy.data.lights.new('V14 boat light', 'POINT')
        lamp.energy, lamp.color, lamp.shadow_soft_size = 60, (1, .50, .20), .13
        o = bpy.data.objects.new('V14 boat light', lamp)
        o.location = p
        o.visible_glossy = False
        scene.collection.objects.link(o)


def lanterns(scene, nearest=-20):
    """静帧里远处三对已点亮，近处两对未点；动态时全部布灯，由 v140_previs 逐对点亮。"""
    lit = bpy.data.materials['Silk lantern'].copy()
    lit.name = 'V140 lit lantern'
    lit.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 1.1
    lit.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (1, .30, .06, 1)
    bpy.data.materials['Silk lantern'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = .01
    for o in list(scene.objects):
        if o.type != 'MESH' or [m.name for m in o.data.materials] != ['Silk lantern']:
            continue
        c = sum((o.matrix_world @ Vector(q) for q in o.bound_box), Vector()) / 8
        if c.x > nearest:
            continue
        o.data.materials[0] = lit
        lamp = bpy.data.lights.new('V14 lantern', 'POINT')
        lamp.energy, lamp.color, lamp.shadow_soft_size = 26, (1, .47, .17), .16
        x = bpy.data.objects.new('V14 lantern', lamp)
        x['pair'] = o['pair'] = round(c.x)
        x.location = c - Vector((0, 0, .32))
        x.visible_glossy = x.visible_volume_scatter = False
        scene.collection.objects.link(x)


def water_detail(scene):
    """近看时水珠是八面体：细分成圆珠；落点的体积雾块在特写里是黑团，去掉。"""
    scene.render.use_simplify = False        # 场景的简化设置会关掉细分
    for o in scene.objects:
        if o.name.startswith(('Breaking water', 'Mist beads')) or (o.name.startswith('Zodiac splash') and len(o.data.vertices) == 88800):
            v = np.empty(len(o.data.vertices) * 3, 'f')
            o.data.vertices.foreach_get('co', v)
            v = v.reshape(-1, 6, 3)              # 每 6 点一颗，缩小到原来的六成
            v = v.mean(1, keepdims=True) + (v - v.mean(1, keepdims=True)) * .6
            o.data.vertices.foreach_set('co', v.ravel())
            o.data.update()
            o.modifiers.new('round', 'SUBSURF').render_levels = 2
            for p in o.data.polygons:
                p.use_smooth = True
        elif o.name.startswith('Zodiac haze'):
            o.hide_render = True


def ripples(scene):
    """篙尖处的同心细浪，替换原来描线式的涟漪。"""
    water = max((o for o in scene.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0].get('family') == 'water'),
                key=lambda o: o.dimensions.x * o.dimensions.y)
    for o in scene.objects:
        if o.name.startswith('Fuhai pole ripple'):
            o.hide_render = True
    tint = np.empty(len(water.data.color_attributes['Tint'].data) * 4, 'f') if 'Tint' in water.data.color_attributes else None
    c, rings, seg = Vector((-2.36, 8.22, -1.088)), 330, 160
    verts, faces = [], []
    for i in range(rings):
        q = 2.6 * i / (rings - 1)
        fade = math.exp(-((q - .45) / .42) ** 2) * min(1, q / .08) * max(0, 1 - q / 1.65)
        for j in range(seg):
            a = math.tau * j / seg
            z = .0075 * fade * math.sin(q * 46 + .5 * math.sin(2 * a + .8))
            verts.append((c.x + q * math.cos(a), c.y + q * math.sin(a), c.z + z - .03 * max(0, (q - 1.7) / .9) ** 2))
            if i:
                k, n = i * seg + j, i * seg + (j + 1) % seg
                faces.append((k - seg, k, n, n - seg))
    o = mesh(scene, 'V14 pole rings', verts, faces, water.data.materials[0])
    if tint is not None:                       # 水色存在顶点色里，缺了会成黑水
        water.data.color_attributes['Tint'].data.foreach_get('color', tint)
        tint = tint.reshape(-1, 4)             # 近看偏青绿，压灰压暗
        tint[:, :3] = .42 * (tint[:, :3] * .35 + tint[:, :3].mean(1, keepdims=True) * .65)
        water.data.color_attributes['Tint'].data.foreach_set('color', tint.ravel())
        own = o.data.color_attributes.new('Tint', 'FLOAT_COLOR', 'POINT')
        own.data.foreach_set('color', np.tile(np.median(tint.reshape(-1, 4), 0), len(verts)).astype('f'))
    print('RING_WATER', water.name, tint is not None, [(a.name, a.domain) for a in water.data.attributes], [n.attribute_name for n in water.data.materials[0].node_tree.nodes if n.type == 'ATTRIBUTE'], flush=True)
    for p in o.data.polygons:
        p.use_smooth = True


def grain(name, low, high, stretch, rough, coat=0, bump=.15):
    """顺着 rest 坐标（沿轴、横向、横向）拉长的纤维纹。"""
    m = dark(name, low, rough)
    t = m.node_tree
    bs = t.nodes['Principled BSDF']
    at, size, no, ramp, bp = (t.nodes.new('ShaderNode' + x) for x in ('Attribute', 'VectorMath', 'TexNoise', 'ValToRGB', 'Bump'))
    at.attribute_name, size.operation, size.inputs[1].default_value = 'rest', 'MULTIPLY', stretch
    no.inputs['Scale'].default_value, no.inputs['Detail'].default_value = 1, 5
    for e, q, c in zip(ramp.color_ramp.elements, (.32, .70), (low, high)):
        e.position, e.color = q, (*c, 1)
    bp.inputs['Strength'].default_value, bp.inputs['Distance'].default_value = bump, .0003
    for a, c in ((at.outputs['Vector'], size.inputs[0]), (size.outputs[0], no.inputs['Vector']), (no.outputs[0], ramp.inputs[0]),
                 (ramp.outputs[0], bs.inputs['Base Color']), (no.outputs[0], bp.inputs['Height']), (bp.outputs[0], bs.inputs['Normal'])):
        t.links.new(a, c)
    bs.inputs['Coat Weight'].default_value, bs.inputs['Coat Roughness'].default_value = coat, .22
    return m


def brush(scene):
    """重做的毛笔：竹管带节、牛角笔斗和笔顶、丝绳挂圈，笔头逐根成毫，后半留毫色、前半蘸墨收尖。
    搁在山形笔搁上，横陈于镜头前，看得见笔头侧面。尺寸按常见中楷（管长二十厘米、出锋四厘米）估，样式为示意，不是某件文物。"""
    rng = np.random.default_rng(1744)
    paper = next(o for o in scene.objects if o.data and o.type == 'MESH' and o.data.materials and o.data.materials[0].name.startswith('Verse'))
    top = max((paper.matrix_world @ v.co).z for v in paper.data.vertices)
    LONG, HAIR, R, saddle = .205, .040, .0046, .024
    flat = np.array((-.973, .231))                           # 笔锋朝画面左侧，略向镜头
    seat = LONG - .030                                       # 笔斗后方架在凹口
    rise = (saddle + R - .0050) / seat
    way = np.array((*(flat * math.sqrt(1 - rise ** 2)), rise))
    tail = np.array((.195, .140, top + .0050))
    n1 = np.array((-flat[1], flat[0], 0))
    n2 = np.cross(way, n1)
    world = lambda s, x, y: tail + np.asarray(s)[..., None] * way + np.asarray(x)[..., None] * n1 + np.asarray(y)[..., None] * n2

    def lathe(name, s, r, mat, sides=72, color=None):
        a = np.arange(sides) * math.tau / sides
        s, r = np.asarray(s, float), np.asarray(r, float)
        S, X, Y = np.repeat(s[:, None], sides, 1), r[:, None] * np.cos(a), r[:, None] * np.sin(a)
        faces = [(i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j) for i in range(len(s) - 1) for j in range(sides)]
        faces += [tuple(range(sides))[::-1], tuple(range((len(s) - 1) * sides, len(s) * sides))]
        o = mesh(scene, name, world(S, X, Y).reshape(-1, 3), faces, mat)
        o.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.stack((S, X, Y), -1).astype('f').ravel())
        if color is not None:
            o.data.attributes.new('tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.repeat(color(s), sides, 0).astype('f').ravel())
        o.data.shade_smooth()
        return o
    bamboo = grain('bamboo', (.36, .20, .075), (.62, .40, .175), (22, 1500, 1500), .38, .35)
    horn = grain('horn', (.012, .008, .006), (.050, .028, .016), (60, 500, 500), .24, .5, .05)
    s = np.unique(np.concatenate((np.linspace(0, LONG - .013, 90), .118 + np.linspace(-.004, .004, 33))))
    d = s - .118                                             # 竹节：一道细棱，旁边浅槽
    lathe('V14 brush shaft', s, R * (1.03 - .06 * s / LONG) + .00042 * np.exp(-(d / .0006) ** 2) - .00022 * np.exp(-((d - .0016) / .0008) ** 2), bamboo)
    lathe('V14 brush ferrule', LONG - .013 + .0145 * np.array((0, .02, .06, .5, .90, .97, 1)), R * np.array((.97, 1.08, 1.13, 1.12, 1.17, 1.15, 1.04)), horn)
    k = np.linspace(0, 1, 16)
    lathe('V14 brush end', .001 - .0075 * k, R * (1.10 * np.sqrt(np.clip(1 - k ** 3, 0, 1)) + .001), horn)
    # 丝绳挂圈，松松落在纸上
    u = np.linspace(0, 1, 90)
    loop = np.stack((tail[0] - way[0] * .0065 - flat[0] * .046 * np.sin(math.pi * u) - flat[1] * .015 * np.sin(math.tau * u),
                     tail[1] - way[1] * .0065 - flat[1] * .046 * np.sin(math.pi * u) + flat[0] * .015 * np.sin(math.tau * u),
                     top + .0008 + .0042 * np.exp(-np.minimum(u, 1 - u) * 16)), -1)
    for turn in (0, math.pi):
        c = bpy.data.curves.new('V14 brush cord', 'CURVE')
        c.dimensions, c.bevel_depth, c.bevel_resolution = '3D', .00048, 3
        sp = c.splines.new('POLY')
        sp.points.add(len(u) - 1)
        for q, p, w in zip(sp.points, loop, u * 190 + turn):
            q.co = (p[0] + .0004 * math.cos(w), p[1] + .0004 * math.sin(w), p[2] + .0004 * math.sin(w), 1)
        c.materials.append(dark('brush silk', (.20, .022, .016), .55))
        scene.collection.objects.link(bpy.data.objects.new('V14 brush cord', c))
    # 笔头：外形像笋尖，根部略收、中段微鼓、末端聚锋
    def shape(h):
        return .0043 * (1 + .36 * np.sin(math.pi * np.clip(h / .62, 0, 1)) ** 1.3) * np.clip(1 - h ** 2.1, 0, 1) ** .92

    def tint(h, shift=0.):
        w = np.clip((h - .34 - shift) / .16, 0, 1)[..., None]
        w = w * w * (3 - 2 * w)
        root = np.array((.50, .31, .145)) * (1 - .25 * np.clip(h, 0, 1)[..., None])
        return np.concatenate((root * (1 - w) + np.array((.010, .009, .010)) * w, np.ones_like(w)), -1)
    m = dark('brush hair', (.4, .25, .12), .40)
    t = m.node_tree
    at = t.nodes.new('ShaderNodeAttribute')
    at.attribute_name = 'tint'
    t.links.new(at.outputs['Color'], t.nodes['Principled BSDF'].inputs['Base Color'])
    bend = lambda h: -.0016 * np.clip(h, 0, 2) ** 2.4            # 锋尖略垂
    h = np.linspace(-.05, .985, 60)
    core = lathe('V14 brush core', LONG + HAIR * h, np.maximum(shape(np.clip(h, 0, 1)) * .90, 5e-5), m, 48, lambda q: tint((q - LONG) / HAIR))
    N, K, J = 5200, 30, 4
    ang, deep = rng.uniform(0, math.tau, N)[:, None], rng.uniform(.90, 1.02, N)[:, None]
    end = np.where(rng.random(N) < .72, rng.uniform(.93, 1.0, N), rng.uniform(.70, .93, N))[:, None]
    g = np.linspace(-.04, 1, K)[None] * end
    stray = (rng.random(N) < .035)[:, None] * rng.uniform(.0002, .0009, (N, 1)) * np.clip(g, 0, 1) ** 2
    tuft = ang + .05 * np.sin(ang * 23) * np.clip(g, 0, 1) + rng.normal(0, .05, (N, 1)) * g       # 相邻的毫聚成细缕
    r = shape(np.clip(g, 0, 1)) * deep * (1 + .035 * np.sin(ang * 23 + 1) * np.clip(g * 2, 0, 1)) + stray
    fat = (rng.uniform(.000045, .000085, (N, 1)) * np.clip((end - g) / end * 5, .25, 1))[..., None]
    q = np.arange(J) * math.tau / J
    X = (r * np.cos(tuft))[..., None] + fat * np.cos(q)
    Y = (r * np.sin(tuft) + bend(g))[..., None] + fat * np.sin(q)
    v = world(np.repeat((LONG + HAIR * g)[..., None], J, 2), X, Y).reshape(-1, 3)
    i, a = np.meshgrid(np.arange(K - 1), np.arange(J), indexing='ij')
    one = np.stack((i * J + a, i * J + (a + 1) % J, (i + 1) * J + (a + 1) % J, (i + 1) * J + a), -1).reshape(-1, 4)
    hairs = mesh(scene, 'V14 brush hairs', v.tolist(), (one + K * J * np.arange(N)[:, None, None]).reshape(-1, 4).tolist(), m)
    c = np.repeat(tint(g, rng.normal(0, .045, (N, 1))) * np.append(np.full(3, 1.), 1), J, 1).reshape(N, K * J, 4) * np.concatenate((np.repeat(rng.uniform(.6, 1.35, (N, 1, 1)), 3, 2), np.ones((N, 1, 1))), 2)
    hairs.data.attributes.new('tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c.astype('f').ravel())
    hairs.data.shade_smooth()
    me = core.data                                           # 笔芯跟着锋尖一起垂
    for vert in me.vertices:
        along = (np.array(vert.co) - tail) @ way
        vert.co += Vector(n2 * float(bend((along - LONG) / HAIR)))
    scene['v14_tip'] = tuple(float(x) for x in world(np.array(LONG + HAIR * .45), np.array(0.), np.array(0.)))
    # 笔搁：五峰山形，中间凹口托笔；前后面略鼓，底边外撇
    n, m_ = 121, 25
    x = np.linspace(-1, 1, n)
    ridge = saddle + .016 * (1 - np.exp(-(x / .20) ** 2)) * (.72 + .28 * np.cos(x * 9.2)) - .020 * abs(x) ** 3.2
    ridge *= np.sqrt(np.clip(1 - abs(x) ** 9, 0, 1))
    ring = np.linspace(0, math.tau, m_, endpoint=False)
    verts, faces, rest_ = [], [], []
    c = tail + way * seat
    for i in range(n):
        for a in ring:
            hh = (1 + math.sin(a)) / 2                       # 0 为底，1 为脊
            half = .0105 * (1 - .52 * hh ** 1.5) * math.sqrt(max(0, 1 - abs(x[i]) ** 6)) + .0004
            w = half * math.copysign(abs(math.cos(a)) ** .55, math.cos(a))
            z = max(.0006, ridge[i]) * hh
            verts.append((c[0] + n1[0] * x[i] * .046 + flat[0] * w, c[1] + n1[1] * x[i] * .046 + flat[1] * w, top + .0002 + z))
            rest_.append((x[i] * .046, w, z))
    for i in range(n - 1):
        faces += [(i * m_ + j, i * m_ + (j + 1) % m_, (i + 1) * m_ + (j + 1) % m_, (i + 1) * m_ + j) for j in range(m_)]
    faces += [tuple(range(m_))[::-1], tuple(range((n - 1) * m_, n * m_))]
    o = mesh(scene, 'V14 brush rest', verts, faces, grain('brush rest', (.016, .006, .004), (.060, .022, .012), (45, 420, 420), .42, .25, .2))      # 紫檀色
    o.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.array(rest_, 'f').ravel())
    o.data.shade_smooth()
    print('BRUSH', 'tip', [round(q, 3) for q in scene['v14_tip']], 'paper', round(top, 4), 'hairs', N, flush=True)


def town_lights(scene):
    """夜景：从九洲清晏一带的木构顶点里抽样，在檐下高度布灯，远处渐稀。"""
    rng = np.random.default_rng(23)
    ox, oy, oz = ORIGIN[11]
    found = []
    for o in scene.objects:
        if o.type == 'MESH' and o.name.startswith('Garden') and o.data.materials[0].get('family') == 'wood':
            v = np.empty(len(o.data.vertices) * 3, 'f')
            o.data.vertices.foreach_get('co', v)
            m = np.array(o.matrix_world)
            v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
            w = np.stack([v[:, 0] + ox, v[:, 2] + oy, oz - v[:, 1]], 1)
            found.append(w[(w[:, 0] > 1300) & (w[:, 0] < 2010) & (w[:, 2] > -320) & (w[:, 2] < 280) & (w[:, 1] > 3) & (w[:, 1] < 4.6)])
    w = np.concatenate(found)
    picks = []
    for i in rng.permutation(len(w)):
        if len(picks) == 170:
            break
        if all(np.linalg.norm(w[i, [0, 2]] - q[[0, 2]]) > 7 for q in picks):
            picks.append(w[i])
    bpy.ops.mesh.primitive_ico_sphere_add(radius=.38, subdivisions=2, location=(0, 0, -900))
    ball = bpy.context.object.data            # 逐个用 ops 添加会反复刷新四万个物体
    ball.materials.append(emissive('window glow', (1, .46, .15), 16))
    for i, p in enumerate(picks):
        at = place(11, (p[0], p[1] - .6, p[2]))
        o = bpy.data.objects.new('V14 window glow', ball)
        o.location, o.visible_shadow = at, False
        scene.collection.objects.link(o)
        if i < 90:
            lamp = bpy.data.lights.new('V14 window', 'POINT')
            lamp.energy, lamp.color, lamp.shadow_soft_size = 45, (1, .48, .18), .5
            x = bpy.data.objects.new('V14 window', lamp)
            x.location = at + Vector((0, 0, -.7))
            x.visible_glossy = False
            scene.collection.objects.link(x)
    print('TOWN_LIGHTS', len(picks), flush=True)


def shoot(n):
    shot, case = SHOTS[n]
    case = dict(case)
    # 遗址用补过石件的场景（v140_ruin.py）
    bpy.ops.wm.open_mainfile(filepath=str(SCENES.absolute() / ('90-ruin2.blend' if shot == 90 else f'{shot}.blend')))
    scene = bpy.context.scene
    cam, sun = scene.camera, next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
    bpy.context.view_layer.update()
    if 'above' in case:
        eye = place(shot, case['eye'])
        ok, hit, *_ = scene.ray_cast(bpy.context.evaluated_depsgraph_get(), Vector((eye.x, eye.y, 3)), Vector((0, 0, -1)))
        assert ok, n
        case['eye'] = b(eye.x, eye.y, hit.z + case['above'])
        print('GROUND', n, round(hit.z, 2), flush=True)
    if shot == 16:
        from v140_motion import setup_boat
        boats = setup_boat(scene)
    if n == 22:
        for o in [o for o, _ in boats] + [o for o in scene.objects if o.name.startswith('Fuhai ') or o.get('actor_root') or (o.parent and o.parent.get('actor_root'))]:
            o.hide_render = True
    CASES[shot, n] = case
    direct(scene, cam, sun, shot, n)
    eye, aim = place(shot, case['eye']), place(shot, case['aim'])
    if shot == 90:
        snow(scene)
    if shot in (91, 92):
        for o in scene.objects:
            if o.name.startswith(('Wooded ridge', 'V1331 window surround')) and o.bound_box and o.dimensions.y > 20:
                o.visible_shadow = False
    if n in (10, 11, 12):
        water_detail(scene)
    if n == 5:
        ripples(scene)
    if n == 16:
        brush(scene)
    if n == 20:
        glow = emissive('pavilion lantern', (1, .38, .09), 3.5)
        for p in case['lamps']:
            bpy.ops.mesh.primitive_uv_sphere_add(radius=.26, location=place(5, p))
            o = bpy.context.object
            o.name, o.scale.z, o.visible_shadow = 'V14 pavilion lantern', 1.25, False
            o.data.materials.append(glow)
    if n == 6:
        reeds(scene, eye, aim)
    if n == 18:
        birds(scene, eye, aim)
    if n == 19:
        d = aim - eye
        boat(scene, place(4, case.get('boat', (944, 0, -23))), math.atan2(d.x, -d.y) + math.pi)
    if n == 21:
        lanterns(scene)
    if n == 23:
        town_lights(scene)
    if n in SKY_COLOR:
        t = scene.world.node_tree
        t.nodes['Background'].inputs[1].default_value = case['sky']
        for link in list(t.nodes['Background'].inputs[0].links):
            t.links.remove(link)
        t.nodes['Background'].inputs[0].default_value = (*SKY_COLOR[n], 1)
    if n == 22:
        boat(scene, place(16, (828, 0, 4)), HEAD22, lantern=True)
    return scene


def extract_boat():
    """船体、船夫和竹篙平移到水线原点，另存为小文件。"""
    bpy.ops.wm.open_mainfile(filepath=str(SCENES.absolute() / '16.blend'))
    scene = bpy.context.scene
    from v140_motion import setup_boat
    keep = [o for o, _ in setup_boat(scene)] + [o for o in scene.objects if o.type == 'MESH' and o.parent and o.parent.get('actor_root')]
    bpy.context.view_layer.update()
    # 船身约 7 m 长，转到沿 x 轴
    angle = math.atan2(10.4 - 6.8, -.9 + 6.3)
    c, s = math.cos(-angle), math.sin(-angle)
    turn = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    for o in keep:
        me = o.data = o.data.copy()
        v = np.empty(len(me.vertices) * 3, 'f')
        me.vertices.foreach_get('co', v)
        m = np.array(o.matrix_world)
        v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3] - np.array((-3.6, 8.6, -1.1))
        me.vertices.foreach_set('co', (v @ turn.T).astype('f').ravel())
        me.update()
        o.parent = None
        o.matrix_world.identity()
        o.name = 'V14 far ' + o.name
    bpy.data.libraries.write(str(SCENES.absolute() / 'boat.blend'), set(keep), compress=True)
    print('BOAT', len(keep), flush=True)


def main():
    if sys.argv[1] == 'boat':
        return extract_boat()
    out, width, spp = Path(sys.argv[1]).absolute(), int(sys.argv[2]), int(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    prefs = bpy.context.preferences.addons['cycles'].preferences
    kind = 'METAL' if sys.platform == 'darwin' else 'OPTIX'
    for n in map(int, sys.argv[4:]):
        start = time.time()
        scene = shoot(n)
        prefs.compute_device_type = kind
        prefs.refresh_devices()
        for d in prefs.devices:
            d.use = d.type == kind
        assert any(d.use for d in prefs.devices)
        scene.cycles.device = 'GPU'
        scene.cycles.samples, scene.cycles.use_denoising = spp, True
        scene.render.use_motion_blur = False
        scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = width, width * 9 // 16, 100
        scene.render.image_settings.file_format, scene.render.image_settings.color_mode = 'PNG', 'RGB'
        temp = out / f'.{n:02}.png'
        scene.render.filepath = str(temp)
        t = time.time()
        bpy.ops.render.render(write_still=True)
        temp.replace(out / f'{n:02}.png')
        print('SHOT_DONE', n, 'load', round(t - start, 1), 'render', round(time.time() - t, 1), flush=True)


if __name__ == '__main__':
    main()
