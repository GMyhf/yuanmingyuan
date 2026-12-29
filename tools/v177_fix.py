"""V17.7：第 21 镜灯笼改成暖黄绢面、两人背上接到灯光，第 19 镜船夫侧脸受光，第 20 镜亭后石栏不再闪。套在 v176_fix 外，用法相同；V177_OFF=silk,back,face,quiet 可逐项关闭。
灯笼颜色、侧脸受光的想法取自 PR #19（@xuantong375149 的二维精修），这里在三维场景里重做。灯色、灯光强弱均为艺术处理。"""
import math, os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))

OFF = os.environ.get('V177_OFF', '').split(',')
CORE, RIM = float(os.environ.get('V177_CORE', .62)), float(os.environ.get('V177_RIM', .17))      # 绢面正中、边缘的亮度，乘在原来的点灯曲线上
BACK = float(os.environ.get('V177_BACK', .85))     # 两人背上灯光的倍率
GILT = float(os.environ.get('V177_GILT', 1.2))  # 灯穗、铜圈的小灯，瓦
FACE = float(os.environ.get('V177_FACE', 42))    # 第 19 镜侧脸补光，瓦


def after(work):
    """在本镜原有的 setup 之后再做一件事；work 可返回逐秒更新函数。"""
    import v140_previs as previs
    old = previs.setup

    def setup(n, scene):
        updates = old(n, scene)
        more = work(scene)
        return [*updates, more] if more else updates
    previs.setup = setup


def only(lamp, objects, exclude=False):
    """灯光只照（或只不照）这些物体。"""
    import bpy
    group = bpy.data.collections.new(lamp.name + ' link')
    for o in objects:
        group.objects.link(o)
    lamp.light_linking.receiver_collection = group
    if exclude:
        for k in group.collection_objects:
            k.light_linking.link_state = 'EXCLUDE'


# ---- 第 20 镜
def quiet(scene):
    """四百来个景物的材质里都有一个发光节点（远处的空气色），渲染器把它们全当光源抽样，两盏真灯反倒很少抽中，亭后石栏每帧忽亮忽暗。它们照常显色，只是不再当光源。"""
    import bpy
    k = 0
    for m in bpy.data.materials:
        if m.users and m.node_tree and any(q.type == 'EMISSION' for q in m.node_tree.nodes) and 'lantern' not in m.name:
            m.cycles.emission_sampling = 'NONE'
            k += 1
    print('QUIET', k, flush=True)


# ---- 第 21 镜
def silk(scene):
    """点亮的绢灯：正中透出烛火，亮而偏黄；往边缘和上下口收暗、转橙。原来整个灯罩一样亮，过曝后发粉。"""
    import bpy, numpy as np
    m = bpy.data.materials['V140 lit lantern']
    t = m.node_tree
    bs = t.nodes['Principled BSDF']
    for o in scene.objects:
        if o.type == 'MESH' and m.name in [q.name for q in o.data.materials if q]:
            v = np.empty(len(o.data.vertices) * 3, 'f')
            o.data.vertices.foreach_get('co', v)
            v = v.reshape(-1, 3)
            lo, hi = v.min(0), v.max(0)
            a = o.data.attributes.new('silk', 'FLOAT_VECTOR', 'POINT')
            a.data.foreach_set('vector', ((v - (lo + hi) / 2) / ((hi - lo) / 2)).astype('f').ravel())

    def node(kind, **k):
        q = t.nodes.new('ShaderNode' + kind)
        for a, b in k.items():
            setattr(q, a, b)
        return q

    def math_(op, a, b=None, c=None):
        q = node('Math', operation=op)
        for i, x in enumerate((a, b, c)):
            if x is None:
                continue
            if hasattr(x, 'is_output'):
                t.links.new(x, q.inputs[i])
            else:
                q.inputs[i].default_value = x
        return q.outputs[0]
    at = node('Attribute', attribute_name='silk')
    z = node('SeparateXYZ')
    t.links.new(at.outputs['Vector'], z.inputs[0])
    face = node('LayerWeight')
    face.inputs[0].default_value = .5
    across = math_('POWER', math_('SUBTRACT', 1, face.outputs['Facing']), .75)            # 正对镜头处最厚的光
    high = math_('ADD', z.outputs[2], .10)                                                # 烛火略低于灯腰
    along = math_('EXPONENT', math_('MULTIPLY', math_('MULTIPLY', high, high), -1.35))
    weave = node('TexNoise')
    weave.inputs['Scale'].default_value, weave.inputs['Detail'].default_value = 5., 4.
    t.links.new(at.outputs['Vector'], weave.inputs['Vector'])
    core = math_('MULTIPLY', math_('MULTIPLY', across, along), math_('MULTIPLY_ADD', weave.outputs[0], .24, .88))
    core = math_('MINIMUM', core, 1)
    tint = node('ValToRGB')
    ramp = tint.color_ramp.elements
    ramp[0].position, ramp[0].color = 0, (.78, .17, .020, 1)
    ramp[1].position, ramp[1].color = 1, (1, .60, .20, 1)
    mid = tint.color_ramp.elements.new(.5)
    mid.color = (1, .36, .065, 1)
    t.links.new(core, tint.inputs[0])
    gain = node('VectorMath', operation='SCALE')
    t.links.new(tint.outputs[0], gain.inputs[0])
    t.links.new(math_('MULTIPLY_ADD', core, CORE - RIM, RIM), gain.inputs[3])
    t.links.new(gain.outputs[0], bs.inputs['Emission Color'])


def tassels(scene):
    """灯下的点光正好在穗子里，把穗子照得比灯还白：这几盏不照穗子和灯口铜圈，它们只接灯罩透出的光。"""
    import bpy
    from mathutils import Vector
    from v140_previs import flicker
    lamps = [o for o in scene.objects if o.type == 'LIGHT' and o.name.startswith('V14 lantern')]
    dg = bpy.context.evaluated_depsgraph_get()
    near = {}
    for l in lamps:
        for i in range(48):
            a, k = i * 2.4, (i % 6 - 2.5) / 3
            way = Vector((math.cos(a), math.sin(a), k)).normalized()
            p = l.matrix_world.translation + Vector((0, 0, .02 * (i % 5)))
            ok, _, _, _, o, _ = scene.ray_cast(dg, p + way * .4, -way, distance=.5)
            if ok and not (o.data.materials and o.data.materials[0] and 'lit lantern' in o.data.materials[0].name):
                near[o.name] = near.get(o.name, 0) + 1
    parts = [o for o in map(scene.objects.get, near) if o.data.materials and o.data.materials[0].name == 'Aged gilt']
    parts += [o for o in scene.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and 'lit lantern' in o.data.materials[0].name]      # 灯罩外侧也不接，否则底部发粉
    print('TASSEL', len(parts), flush=True)
    for l in lamps:
        only(l, parts, exclude=True)
    gilt = [o for o in parts if o.data.materials[0].name == 'Aged gilt']
    rows = []
    for l in lamps:                              # 穗子、铜圈另给一点灯底漏下的光，随各自的灯罩亮起
        if l['pair'] > -13:
            continue
        data = bpy.data.lights.new('V177 gilt', 'POINT')
        data.color, data.shadow_soft_size = (1, .55, .20), .05
        o = bpy.data.objects.new('V177 gilt', data)
        o.location = l.location + Vector((.35, 0, .02))
        o.visible_glossy = o.visible_camera = o.visible_volume_scatter = False
        scene.collection.objects.link(o)
        only(o, gilt)
        rows.append((data, -9 if l['pair'] < -35 else .35 + .72 * [-36, -29, -23, -16].index(l['pair']), l.location.y))

    def light(t):
        for data, on, seed in rows:
            data.energy = GILT * flicker(t, on, seed)
    return light


def back(scene):
    """近处两对灯原来只亮灯罩、不投光（一投光，近柱就红成一片），两人背上于是全黑。补上它们该照到人身上的那份光，只照人，随各自那对灯点亮。"""
    import bpy
    from v140_previs import flicker
    people = [q for o in scene.objects if o.get('actor_root') for q in o.children_recursive if q.type in ('MESH', 'CURVE', 'CURVES')]
    rows = []
    for x, y, power, on in ((-22.56, -.86, 70, 1.79), (-22.56, .86, 24, 1.79), (-15.84, -.86, 50, 2.51), (-15.84, .86, 0, 2.51)):
        data = bpy.data.lights.new('V177 back', 'POINT')
        data.color, data.shadow_soft_size = (1, .42, .13), .16
        o = bpy.data.objects.new('V177 back', data)
        o.location = x, y, .25
        o.visible_glossy = o.visible_camera = o.visible_volume_scatter = False
        scene.collection.objects.link(o)
        only(o, people)
        rows.append((data, power * BACK, on, y))
    print('BACK', len(people), flush=True)

    def light(t):
        for data, power, on, seed in rows:
            data.energy = power * flicker(t, on, seed)
    return light


# ---- 第 19 镜
def face(scene):
    """船夫脸朝着右前方那片亮水，本该接到一点水面返上来的夕光；原来整张脸平着暗。只照头、颈、手和领口，灯随船走。"""
    import bpy
    from mathutils import Vector
    skin = [o for o in scene.objects if o.type == 'MESH' and o.name.startswith('V14 rower') and any(k in o.name for k in ('Actor', 'hand', 'collar', 'cap')) and not any(k in o.name for k in ('sole', 'shoe'))]
    head = next(o for o in skin if 'anatomical head' in o.name)
    bpy.context.view_layer.update()
    c = sum((head.matrix_world @ Vector(q) for q in head.bound_box), Vector()) / 8
    root = scene.objects['V14 far boat']
    way = Vector((.10, .97, -.12)).normalized()  # 从脸的前方略靠镜头、略低处来
    data = bpy.data.lights.new('V177 face', 'AREA')
    data.shape, data.size, data.energy, data.color = 'DISK', .7, FACE, (1, .60, .28)
    o = bpy.data.objects.new('V177 face', data)
    scene.collection.objects.link(o)
    o.matrix_world = (-way).to_track_quat('-Z', 'Y').to_matrix().to_4x4()
    o.location = c + way * 1.9
    bpy.context.view_layer.update()
    w = o.matrix_world.copy()
    o.parent = root
    o.matrix_parent_inverse = root.matrix_world.inverted()
    o.visible_camera = o.visible_glossy = o.visible_volume_scatter = False
    only(o, skin)
    crew = bpy.data.collections.new('V177 face block')      # 船篷挡在中间，只让人自己挡光
    for q in scene.objects:
        if q.type == 'MESH' and q.name.startswith('V14 rower') and 'shed' not in q.name:
            crew.objects.link(q)
    o.light_linking.blocker_collection = crew
    print('FACE', [round(x, 2) for x in c], [round(x, 2) for x in w.translation], len(skin), flush=True)


def main():
    n = int(sys.argv[4])
    if n == 20 and 'quiet' not in OFF:
        after(quiet)
        import v176_fix
        v176_fix.LAMP['power'] *= .5             # 真灯抽得准了，比原来亮，收回一点
    if n == 19 and 'face' not in OFF:
        after(face)
    if n == 21:
        import v140_test as still
        if 'silk' not in OFF:
            lit = still.lanterns

            def lanterns(scene, *a):
                lit(scene, *a)
                silk(scene)
            still.lanterns = lanterns
            after(tassels)
        if 'back' not in OFF:
            after(back)
    import v176_fix
    v176_fix.main()


if __name__ == '__main__':
    main()
