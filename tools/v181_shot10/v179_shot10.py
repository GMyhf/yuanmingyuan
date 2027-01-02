"""第 10 镜的建筑、水法和摄影调整。由 v180_courtyard.py 调用。
SHOT10_CPU=2 可用于双线程试帧，默认保留上游渲染队列。
"""
import os
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import v179_fix

OFF = set(filter(None, os.environ.get('SHOT10_OFF', '').split(',')))


def camera(previs):
    # 本地 Blender 坐标；保留原版 aim_camera 的首尾缓动及快门插值。
    still = previs.still
    still.SHOTS[10][1].update(
        eye=still.b(2.45, 0, -6.97), aim=still.b(53, 0, -6.82),
        focus=still.b(52, 0, -10), lens=25.2, fstop=5.6)
    # 机身升高时俯拍补偿，最后一帧仍保留池前花瓶底座。
    previs.MOVE[10] = ((.85, 0, 1.05), (0, 0, -.21))


def light(scene):
    """以 Noon-10 为参照，侧光把两边石阶拉开，真实 HDR 照明与相机所见天空分开。"""
    from mathutils import Vector
    sun = next(o for o in scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
    sun.rotation_euler = Vector((-.57, .78, .70)).to_track_quat('Z', 'Y').to_euler()
    sun.data.angle, sun.data.energy, sun.data.color = .026, 8., (1., .845, .68)
    scene.view_settings.exposure = -.25
    t = scene.world.node_tree
    node, link = t.nodes.new, t.links.new
    sky = next(n for n in t.nodes if n.type == 'BACKGROUND')
    sky.inputs['Strength'].default_value *= .97
    c = sky.inputs['Color']
    if not c.is_linked:
        return
    source = c.links[0].from_socket
    tc = node('ShaderNodeTexCoord')
    xyz = node('ShaderNodeSeparateXYZ')
    link(tc.outputs['Generated'], xyz.inputs[0])
    ramp = node('ShaderNodeValToRGB')
    lo, hi = ramp.color_ramp.elements
    lo.position, lo.color = .01, (1.64, 1.58, 1.50, 1.)
    hi.position, hi.color = .32, (.74, .89, 1.16, 1.)
    link(xyz.outputs['Z'], ramp.inputs['Fac'])
    mix = node('ShaderNodeMixRGB')
    mix.inputs[0].default_value = .82
    link(source, mix.inputs[1])
    link(ramp.outputs[0], mix.inputs[2])
    ray = node('ShaderNodeLightPath')
    view = node('ShaderNodeMixRGB')
    link(ray.outputs['Is Camera Ray'], view.inputs[0])
    link(source, view.inputs[1])
    link(mix.outputs[0], view.inputs[2])
    link(view.outputs[0], c)


def joinery(scene):
    """只往西面已有门洞上加木线、分缝和环扣。形制为美术推演，不动门洞和墙体。"""
    import bpy
    import math
    from v150_real import Skin

    def finish(label, dark, light, metal):
        m = bpy.data.materials.new('HY10 ' + label)
        if m.node_tree is None:
            m.use_nodes = True
        s = Skin(m)
        grain = s.noise((15, 14, 2.8) if not metal else (27, 27, 27), 3)
        s.put(s.bs.inputs['Base Color'], s.mix(s.span(grain, .28, .72), dark, light))
        s.put(s.bs.inputs['Roughness'], s.span(grain, .24, .76, .32, .57))
        s.bs.inputs['Metallic'].default_value = metal
        s.bump(grain, .0016, .26)
        return m

    oak = finish('dark lacquer', (.041, .010, .006), (.17, .041, .019), 0.)
    brass = finish('aged brass', (.067, .041, .019), (.34, .185, .057), .83)

    def moulding(name, mat, radius, paths):
        curve = bpy.data.curves.new('HY10 ' + name, 'CURVE')
        curve.dimensions, curve.bevel_depth, curve.bevel_resolution = '3D', radius, 2
        curve.use_fill_caps = True
        curve.materials.append(mat)
        for path in paths:
            line = curve.splines.new('POLY')
            line.points.add(len(path) - 1)
            for pt, xyz in zip(line.points, path):
                pt.co = (*xyz, 1)
        scene.collection.objects.link(bpy.data.objects.new(curve.name, curve))

    # 8.blend 的 Garden.052 西门平面在 X=58.28，宽 2.60 m，起拱处 Z=-5.68。
    def arc(x, y, z, r, steps=32, half=False):
        a = math.pi * (1 if half else 2) / steps
        return [(x, y + r * math.cos(i * a), z + r * math.sin(i * a)) for i in range(steps + 1)]

    rails, beads, pulls = [], [], []
    for sign in (-1, 1):
        for edge in (.046, 1.207):
            rails.append([(58.262, sign * edge, -9.34), (58.262, sign * edge, -5.68)])
        for z in (-9.23, -8.07, -5.68):
            rails.append([(58.26, sign * .08, z), (58.26, sign * 1.22, z)])
        for lo, hi in ((-9.12, -8.19), (-7.95, -5.80)):
            beads.append([(58.25, sign * y, z) for y, z in
                          ((.16, lo), (1.09, lo), (1.09, hi), (.16, hi), (.16, lo))])
        pulls.extend([arc(58.21, sign * .205, -7.61, .085), arc(58.17, sign * .205, -7.76, .115)])
        pulls.append([(58.27, sign * .205, -7.61), (58.15, sign * .205, -7.61)])
    for i in range(1, 8):
        a = i * math.pi / 8
        beads.append([(58.25, r * math.cos(a), -5.68 + r * math.sin(a)) for r in (.24, 1.16)])
    rails.append(arc(58.262, 0, -5.68, 1.207, half=True))
    beads.append(arc(58.25, 0, -5.68, .24, half=True))
    moulding('stiles', oak, .048, rails)
    moulding('beads', oak, .026, beads)
    moulding('rings', brass, .024, pulls)

    # 取已有西窗棂的中线，不动原玻璃，细分现有格心。
    mullions = []
    for spline in scene.objects['West window tracery'].data.splines:
        if len(spline.points) != 2:
            continue
        a, b = (v.co for v in spline.points)
        if abs(a.z + 7.65) < .02 and abs(a.y - b.y) > 1.5:
            mid = (a.y + b.y) / 2
            for dz in (-.52, .37, .73, 1.47, 1.83):
                mullions.append([(58.23, u, a.z + dz) for u in (a.y, b.y)])
            for dy in (-.625, -.208, .208, .625):
                mullions.append([(58.23, mid+dy, z) for z in (-8.61, -5.35)])
    if mullions:
        moulding('sash', brass, .016, mullions)


def stone(scene):
    """三镜统一。压低石材的土黄色，保留 V17.8 的雨痕、咬边和原始粗糙度。"""
    from v150_real import Skin
    stones = {m for o in scene.objects if o.type == 'MESH' and not o.hide_render
              for m in o.data.materials if m and m.get('family') == 'stone'}
    for m in stones:
        s = Skin(m)
        tone = s.node('HueSaturation')
        s.put(tone.inputs['Color'], s.color)
        tone.inputs['Saturation'].default_value = .54
        s.color = s.mix(1., tone.outputs['Color'], (.99, 1.025, 1.08), 'MULTIPLY')
    print('HY stone', len(stones), flush=True)


def pool(scene):
    """三镜共用的生肖池。保留 V150 菲涅耳和动态涟漪，只收暗池底漫射和水下光。"""
    mat = scene.objects['Garden.296'].data.materials[0]
    if mat.get('family') != 'water':
        raise ValueError('请核对海晏堂池水材质')
    from v150_real import Skin
    s = Skin(mat)
    # 只处理 V150 的折射分支，不碰喷泉和 V179 的补光可见性。
    branch = next(n for n in s.t.nodes if n.type == 'BSDF_REFRACTION' and n.outputs[0].is_linked)
    c = branch.inputs['Color']
    s.put(c, s.mix(1., c.links[0].from_socket, (.73, .78, .87), 'MULTIPLY'))
    print('HY pool', mat.name, flush=True)


def vertex_array(mesh):
    import numpy as np
    co = np.empty((len(mesh.vertices), 3), dtype='f')
    mesh.vertices.foreach_get('co', co.ravel())
    return co


def court(scene):
    """前场四盆橘树移到两翼。只移本地实例中的四组独立顶点。"""
    import numpy as np
    pots = scene.objects['Garden.295']
    co = vertex_array(pots.data)
    world = np.asarray(pots.matrix_world)
    x, y, _ = (co @ world[:3, :3].T + world[:3, 3]).T
    pick = (x > 22) & (x < 33) & (abs(abs(y) - 5) < 1.0)
    edges = np.empty((len(pots.data.edges), 2), 'i')
    pots.data.edges.foreach_get('vertices', edges.ravel())
    if not pick.any() or np.any(pick[edges[:, 0]] != pick[edges[:, 1]]):
        raise ValueError('盆栽选区跨越构件')
    co[pick] += np.sign(y[pick, None]) * np.linalg.inv(world)[:3, 1] * 19.
    pots.data = pots.data.copy()
    pots.data.vertices.foreach_set('co', co.ravel())
    pots.data.update()
    print('HY planters', int(pick.sum()), flush=True)


def canopy(scene):
    """同一份扫描树网格在两翼分层，沿用原有 breeze 的逐帧更新。"""
    import numpy as np
    from v150_real import plant
    trees = [o for o in scene.objects if o.name.startswith('V150 tree')]
    if not trees:  # V150_OFF=plants
        return
    src = min(trees, key=lambda o: len(o.data.vertices))
    co = vertex_array(src.data)
    row = src.data, co.min(0), co.max(0), src.name
    branches = []
    # 实例独立压暗叶色。树干和原树共用网格，既不复制高模也不替换近景的树材质。
    for slot in src.material_slots:
        mat = slot.material
        if not mat or not mat.get('v150'):
            branches.append(None)
            continue
        shade = mat.copy()
        shade.name = 'HY10 shaded foliage'
        tree = shade.node_tree
        leaf = next(k for k in tree.nodes if k.type == 'BSDF_PRINCIPLED')
        color = leaf.inputs['Base Color']
        if color.is_linked:
            source = color.links[0].from_socket
            ends = [link.to_socket for link in source.links]
            tone = tree.nodes.new('ShaderNodeHueSaturation')
            tone.inputs['Saturation'].default_value = .83
            tone.inputs['Value'].default_value = .61
            tree.links.new(source, tone.inputs['Color'])
            for end in ends:
                tree.links.new(tone.outputs[0], end)
        branches.append(shade)
    for x, y, h, turn in [
            (32.8, 16.1, 16.6, 1.32), (38.8, -18.8, 16.8, 4.58),
            (28.7, -16.3, 13.6, .26), (26.3, 16.5, 13.4, 3.82),
            (49.8, -24.8, 14.5, 2.36), (42.6, 22.1, 14., .84),
            (82., 34., 27., 3.12), (85., -29., 29., 2.96),
            (89., 19., 25., 1.24), (94., -15., 26., .64)]:
        ob = plant(scene, row, (x, y, -15.98), h / float(row[2][2] - row[1][2]), turn, 'HY10 canopy')
        for slot, mat in zip(ob.material_slots, branches):
            if mat:
                slot.link, slot.material = 'OBJECT', mat

    # 四座花池里原来是同形圆锥，缩为贴地叶丛，补用场景已经载入的扫描灌木。
    shrubs = [o for o in scene.objects if o.name.startswith('V150 shrub')]
    if not shrubs:
        return
    for name in ('Garden.061', 'Garden.064'):
        obj = scene.objects[name]
        v = vertex_array(obj.data)
        m = np.asarray(obj.matrix_world)
        at = v @ m[:3, :3].T + m[:3, 3]
        rows = ((33, -13.2), (36, 16.)) if name.endswith('061') else ((33, 13.2), (36, -16.))
        for x, y in rows:
            pick = (abs(at[:, 0]-x) < 1.1) & (abs(at[:, 1]-y) < 1.1)
            if not pick.any():
                continue
            base = at[pick, 2].min()
            v[pick] -= np.outer(.86*(at[pick, 2]-base), np.linalg.inv(m)[:3, 2])
        obj.data = obj.data.copy()
        obj.data.vertices.foreach_set('co', v.ravel())
        obj.data.update()
    for i, (x, y, h, turn) in enumerate([(33, -13.2, 1.49, .85), (33, 13.2, 1.27, 3.22),
                                         (36, -16., 1.92, 2.1), (36, 16., 1.66, 4.7)]):
        me = shrubs[i % len(shrubs)].data
        co = vertex_array(me)
        lo, hi = co.min(0), co.max(0)
        plant(scene, (me, lo, hi, me.name), (x, y, -15.34), h/float(hi[2]-lo[2]), turn, 'HY10 boxwood')



def surface(label):
    import bpy
    from v150_real import Skin
    mat = bpy.data.materials.new('HY10 ' + label)
    if mat.node_tree is None:
        mat.use_nodes = True
    return mat, Skin(mat)


def paving(scene):
    """池边的湿板石。瓦垄和铺地使用独立材质，不改整个园子的 paving。"""
    import bpy
    import numpy as np
    mat, s = surface('paving')
    rain = s.span(s.noise((.78, .54, .8), 5), .34, .64)
    shade = s.span(s.noise((2., 2., 2.), 5), .2, .76)
    dry = s.mix(shade, (.070, .066, .060), (.196, .175, .156))
    s.color = s.mix(rain, dry, (.042, .043, .046))
    s.rough(s.mix(rain, (.59, .59, .59), (.115, .115, .115)))
    s.bump(s.noise((27, 25, 32), 4), .0028, .48)
    rng = np.random.default_rng(1009)
    points, faces = [], []
    for i in range(33):
        for j in range(-18, 19):
            x = 22. + i * .74
            y = (j + (i % 2) * .5) * 1.42
            # 最后一排向池沿下埋入少许，避免亮缝。高程低于池水，远端不延伸至池心。
            if abs(y) < 15 and x > 40.42 + max(0, abs(y)-7)*.29:
                continue
            top = -15.655 + rng.uniform(-.003, .003)
            start = len(points)
            points.extend((x + u, y + v, z) for z in (-15.72, top)
                          for u, v in [(-.365,-.705), (.365,-.705), (.365,.705), (-.365,.705)])
            faces.append(tuple(start + k for k in (4, 5, 6, 7)))
            for a in range(4):
                b = (a + 1) % 4
                faces.append((start+a, start+b, start+b+4, start+a+4))
    me = bpy.data.meshes.new('HY10 west apron')
    me.from_pydata(points, [], faces)
    me.materials.append(mat)
    ob = bpy.data.objects.new(me.name, me)
    scene.collection.objects.link(ob)
    bevel = ob.modifiers.new('eased edges', 'BEVEL')
    bevel.width, bevel.segments = .006, 2


def roof(scene):
    """从原屋面向下求交。屋脊和金边保留，在西面可见坡面叠筒瓦。"""
    import bpy
    import numpy as np
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    from geometry9 import tube, batch
    ob = scene.objects['Garden.057']
    roof_mesh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())
    world = ob.matrix_world
    inv = world.inverted()
    down = inv.to_3x3() @ Vector((0, 0, -1))
    caps = []
    for y in np.arange(-26.3, 26.31, .258):
        if abs(y) < 7.1:
            continue
        run = []
        for x in np.arange(56.45, 66.8, .126):
            pt, normal, _, _ = roof_mesh.ray_cast(inv @ Vector((x, y, 10)), down)
            if pt is None:
                continue
            p = world @ pt
            if p.z < -1.69:
                continue
            if run and abs(run[-1].z - p.z) > .31:
                break
            run.append(p)
        if len(run) > 5:
            t = np.arange(len(run))
            caps.append(tube(np.array(run), np.where(t % 3 == 0, .084, .071), 8))
    glaze, s = surface('peacock glaze')
    patches = s.span(s.noise((1.1, 2.7, 1.2), 4), .24, .74)
    s.color = s.mix(patches, (.022, .068, .091), (.047, .144, .184))
    s.rough(s.span(patches, .12, .83, .30, .48))
    s.bump(s.noise((31, 29, 21), 3), .0017, .32)
    s.bs.inputs['Coat Weight'].default_value = .12
    batch('HY10 barrel tiles', caps, glaze)
    print('HY tiles', len(caps), flush=True)


def relief(scene):
    """参考 Noon-10 的团花、卷草和瓶口。装饰均为推演，不当作实测尺寸。"""
    import numpy as np
    from geometry9 import tube, batch, grid
    mat, s = surface('cut limestone')
    s.color = s.mix(s.span(s.noise((2, 2, 2), 5), .27, .72),
                    (.34, .31, .268), (.61, .54, .45))
    s.rough(.61)
    s.bump(s.noise((26, 26, 26), 4), .0038)
    parts = []

    def strand(x, y, z, r):
        parts.append(tube(np.stack(np.broadcast_arrays(x, y, z), 1), r))

    a = np.linspace(0, 2*np.pi, 57)

    def flower(x, y, z, radius, petals=8):
        for mul in (1., .85, .24):
            strand(x, y + radius*mul*np.cos(a), z + radius*mul*np.sin(a), .061*radius+.009)
        for b in np.arange(petals) * 2*np.pi/petals:
            u, v = radius*(.52+.30*np.cos(a)), radius*.122*np.sin(a)
            strand(x-.031-.016*np.cos(a), y+u*np.cos(b)-v*np.sin(b),
                   z+u*np.sin(b)+v*np.cos(b), .045*radius+.012)

    flower(57.385, 0, 4.96, .73, 12)
    flower(57.778, 0, 2.05, .68)
    for sign in (-1, 1):
        flower(57.56, sign*5.92, .86, .48)
        for x, y, z, r in [(53.78, 2.14, -11.04, .99), (57.76, .9, 2.05, .51),
                           (57.36, 2.37, 4.55, .47)]:
            for e in (-1, 1):
                t = np.linspace(0, 1, 64)
                q = t * 8.78
                strand(x-.019*np.cos(q), sign*(y+r*(1-t*.87)*np.sin(q)),
                       z+e*r*(1.04-(1-.87*t)*np.cos(q)), r*(.036+.06*np.sin(t*2.87)))
    for y in np.linspace(-4.2, 4.2, 15):
        flower(53.697, y, -8.92, .25, 6)
    batch('HY10 relief', parts, mat)

    # 接原有大水盘，中间小瓶纵向刻槽。留出十二道水弧的落点。
    a = np.arange(128) * (2*np.pi/128)
    rings = []
    for z, rad in [(-13.92, .71), (-13.59, .58), (-13.54, .62), (-13.49, .54),
                   (-13.39, .48), (-13.35, .52), (-13.30, .46), (-12.99, .35),
                   (-12.70, .31), (-12.61, .34), (-12.46, .48), (-12.37, .65),
                   (-12.30, .67), (-12.29, .54), (-12.34, .48), (-12.46, .002)]:
        r = rad * (1+.026*np.cos(32*a))
        rings.append(np.stack((40.1 + r*np.cos(a), r*np.sin(a), np.full_like(a, z)), 1))
    batch('HY10 vase', [(np.concatenate(rings), grid(len(rings), len(a), True))], mat)


def glint(scene):
    """背光只落在飞溅和水束，不让补光板在池塘里映成矩形。"""
    import bpy
    from mathutils import Vector
    from v177_fix import only
    targets = [scene.objects.get('V172 ' + k) for k in ('torrent', 'spray', 'splash')]
    if not all(targets):
        return
    data = bpy.data.lights.new('HY10 spray rim', 'AREA')
    data.shape, data.size, data.energy, data.color = 'DISK', 5.5, 4200, (.88, .94, 1.)
    lamp = bpy.data.objects.new(data.name, data)
    lamp.location = (52.5, 1.5, -7.25)
    lamp.rotation_euler = (Vector((46, 0, -13)) - lamp.location).to_track_quat('-Z', 'Y').to_euler()
    lamp.visible_camera = lamp.visible_volume_scatter = False
    scene.collection.objects.link(lamp)
    only(lamp, targets)


def cpu_preview(p, threads, n):
    """仅给 CPU 单机试帧。复用 v140_previs 的加载、完整 setup 链、逐帧函数和命名。"""
    import bpy
    out, width, spp = Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
    frames = [int(k) for k in sys.argv[5:]]
    if not (threads > 0 and width > 0 and spp > 0 and frames and
            all(0 <= f < p.FRAMES[n] for f in frames)):
        raise ValueError(f'需要正线程数、宽度、采样数和 0–{p.FRAMES[n]-1} 的帧号')
    directory = out / f'{n:02}'
    directory.mkdir(exist_ok=True, parents=True)
    scene = p.still.shoot(n)
    shot = p.still.SHOTS[n][0]
    base = tuple(p.place(shot, p.CASES[shot, n][key]) for key in ('eye', 'aim'))
    updates = p.setup(n, scene)
    r = scene.render
    r.threads_mode, r.threads = 'FIXED', threads
    scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = 'CPU', spp, True
    r.use_motion_blur = os.getenv('V140_BLUR') == '1'
    r.motion_blur_shutter, r.motion_blur_position = .5, 'CENTER'
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    r.resolution_x, r.resolution_y, r.resolution_percentage = width, width * 9 // 16, 100
    r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGB'
    r.use_persistent_data = False
    if os.getenv('V140_CROP') == '1':
        # 同 v140_previs，只算成片窗口及光晕余量。仍输出完整尺寸，以便按原流程裁切。
        height = r.resolution_y
        keep = round(width / 2.39 / 2) * 2
        top = int((height-keep) * {10: .45, 11: .7, 12: .85}[n])
        r.use_border, r.use_crop_to_border = True, False
        r.border_min_x, r.border_max_x = 0, 1
        r.border_min_y = max(0, 1-(top+keep)/height-.03)
        r.border_max_y = min(1, 1-top/height+.03)
    print('READY', n, 'CPU', threads, flush=True)
    for f in frames:
        target = directory / f'{f:04}.png'
        if target.exists():
            raise FileExistsError(target)
        start = time.monotonic()
        (p.blurred if r.use_motion_blur else p.pose)(n, scene, updates, f, base)
        temp = directory / f'.{f:04}.png'
        r.filepath = str(temp.absolute())
        bpy.ops.render.render(write_still=True)
        temp.replace(target)
        print('FRAME_DONE', f, round(time.monotonic() - start, 1), flush=True)


def main():
    n = int(sys.argv[4])
    if n != 10:
        raise ValueError('内部模块只支持第 10 镜，请使用 v180_courtyard.py')
    import v140_previs as p
    if sys.platform == 'win32':
        import v140_rower
        v140_rower.ASSET = str(Path(v140_rower.ASSET).resolve())
    if os.getenv('SHOT10_CPU'):
        p.main = lambda: cpu_preview(p, int(os.environ['SHOT10_CPU']), n)
    if 'all' not in OFF:
        edits = [('stone', stone), ('pool', pool)]
        if 'camera' not in OFF:
            camera(p)
        if 'light' not in OFF:
            p.still.SHOTS[10][1]['air'] = .00048
        if 'spray' not in OFF:
            # 远景的水束和飞珠要跨过像素，沿用 V172 的初速、重力、落点和运动模糊。
            import v172_fix
            v172_fix.LOOK[10] = (8, 1.79, .85, 1.19, .70, 2600, 1500, .37, .81, .86, .79, .10)
            edits.append(('spray', glint))
        sys.path.append(str(Path(__file__).resolve().parents[1] / 'film9'))
        edits.extend([('light', light), ('joinery', joinery), ('court', court),
                      ('canopy', canopy), ('paving', paving), ('roof', roof), ('relief', relief)])
        active = [('shot10_' + key, fn) for key, fn in edits if key not in OFF]
        if active:
            v179_fix.ACTS[n] = (*v179_fix.ACTS.get(n, ()), *active)
    v179_fix.main()
