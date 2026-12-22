"""V14.0 五秒动态：在选定静帧的光线上加运镜，并让水面、雾、枝叶和船随时间变化。
帧号 90–209，每帧姿态只由帧号决定，可任意拆分到不同机器。"""
import math
import bpy
import numpy as np
from mathutils import Vector
from v140_cine import CASES, ORIGIN, direct, place

FIRST, LAST = 90, 209
LOOK = {5: 100, 13: 150, 16: 155}
# 匀速运镜（起、止机位；起、止目标点），剪辑点落在运动中
MOVE = {
    5: ((971.5, 1.7, -284.5), (965, 1.85, -290.5), (898.8, 11, -372), (897, 11, -372)),
    13: ((95.3, 2.2, 476.7), (93.3, 2.2, 476.7), (74.7, 2.62, 475.95), (72.7, 2.62, 475.95)),
    16: ((789.8, .8, -3.9), (791.0, .8, -4.9), (805.2, 1.55, -9.9), (805.9, 1.55, -9.9)),
}
GLIDE = .24                                 # 船速 m/s，沿船头方向（东）
HULL = ((798.0, -.6, -9.75), (806.3, 2.4, -5.5))
state = {}


def lerp(a, b, u):
    return tuple(x + (y - x) * u for x, y in zip(a, b))


def drift_noise(tree, noise, velocity, rate):
    """给噪声加平移与演化；返回按秒更新的函数。4D 噪声的 W 会乘 Scale，这里先除掉。"""
    socket = noise.inputs['Vector']
    add = tree.nodes.new('ShaderNodeVectorMath')
    add.operation = 'ADD'
    if socket.is_linked:
        tree.links.new(socket.links[0].from_socket, add.inputs[0])
    tree.links.new(add.outputs[0], socket)
    noise.noise_dimensions = '4D'
    scale = max(abs(noise.inputs['Scale'].default_value), 1e-3)

    def update(t):
        add.inputs[1].default_value = tuple(-v * t for v in velocity)
        noise.inputs['W'].default_value = rate * t / scale
    return update


def setup_water():
    updates = []
    for m in bpy.data.materials:
        if m.get('family') != 'water' or not m.node_tree:
            continue
        for n in [n for n in m.node_tree.nodes if n.type == 'TEX_NOISE']:
            s = n.inputs['Scale'].default_value
            # 大波慢、细波快；风向西南，速度随波长的平方根变化
            c = min(.55, .30 / math.sqrt(max(s, .15)))
            updates.append(drift_noise(m.node_tree, n, (.8 * c, .6 * c, 0), .22 * math.sqrt(max(s, .15))))
    assert updates, '没有找到水面噪声'
    return updates


# 尾橹橹板（网格坐标，y 向上）：源模型倾角符号写反，外端翘出水面，看着像一块脱开的小三角
BLADE = np.array(((-7.150, -1.407, -7.027), (-6.690, -1.033, -6.758)))
OAR_END, OAR_AXIS = np.array((-7.024, -1.219, -6.833)), np.array((-.724, -.487, .487))
WATER_Z = -1.10


def sink_blade(me):
    """把橹板转到顺着橹柄并接在柄端，整块没入水中。返回改动的顶点数。"""
    v = np.empty(len(me.vertices) * 3, 'f')
    me.vertices.foreach_get('co', v)
    v = v.reshape(-1, 3)
    # 橹柄末端也在包围盒里，所以只取长方体的八个角
    c = BLADE.mean(0)
    axis = np.array((-.4015, .2820, .2250))
    axis /= np.linalg.norm(axis)
    inside = ((v > BLADE[0] - .002) & (v < BLADE[1] + .002)).all(1)
    corner = inside & (abs((v - c) @ axis) > .262) & (np.linalg.norm(v - c, axis=1) > .26)
    pick = np.flatnonzero(corner)
    if not len(pick):
        return 0
    q = v[pick] - c
    assert len(np.unique(q.round(3), axis=0)) == 8, ('橹板角点', len(np.unique(q.round(3), axis=0)))
    a = OAR_AXIS / np.linalg.norm(OAR_AXIS)
    turn = np.array(Vector(axis).rotation_difference(Vector(a)).to_matrix())
    v[pick] = OAR_END + a * .20 + q @ turn.T
    assert v[pick][:, 1].max() < WATER_Z - .015, '橹板仍露出水面'
    me.vertices.foreach_set('co', v.ravel())
    me.update()
    return len(pick)


def setup_boat(scene):
    """船体和岸上道具同在合并网格里：按包围盒拆出船的面，单独平移。"""
    lo, hi = np.array(HULL)
    lo, hi = lo - ORIGIN[16], hi - ORIGIN[16]
    boats, blades = [], 0
    for o in list(scene.objects):
        if o.type != 'MESH' or not o.name.startswith('Garden') or o.data.materials[0].get('family') in ('water', 'ground'):
            continue
        me = o.data
        v = np.empty(len(me.vertices) * 3, 'f')
        me.vertices.foreach_get('co', v)
        inside = ((v.reshape(-1, 3) > lo) & (v.reshape(-1, 3) < hi)).all(1)
        if not inside.any():
            continue
        loops = np.empty(len(me.loops), 'i4')
        me.loops.foreach_get('vertex_index', loops)
        assert len(loops) == 3 * len(me.polygons)
        face = inside[loops.reshape(-1, 3)].all(1)
        if not face.any():
            continue
        import bmesh
        copy = o.copy()
        copy.data = me.copy()
        copy.name = 'V14 boat'
        scene.collection.objects.link(copy)
        for data, drop in ((me, face), (copy.data, ~face)):
            bm = bmesh.new()
            bm.from_mesh(data)
            bm.faces.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.flatnonzero(drop)], context='FACES')
            bm.to_mesh(data)
            bm.free()
        boats.append((copy, copy.location.copy()))
        fixed = sink_blade(copy.data)
        blades += fixed
        print('V14_BOAT', o.name, int(face.sum()), 'blade', fixed, flush=True)
    assert boats and blades, '没有找到船体或橹板'
    return boats


def setup_foliage(scene, shot):
    """近处枝叶轻摆：只处理 70 m 内的叶片与整树网格，根部不动。"""
    eye = place(shot, MOVE[shot][0])
    chosen, total = {}, 0
    rows = []
    for o in scene.objects:
        if o.type != 'MESH' or not o.data.materials or o.hide_render:
            continue
        leaf = o.name.startswith('Garden') and o.data.materials[0].get('family') == 'leaf'
        tree = o.name.startswith(('V1331 broad', 'V1331 conifer', 'V1331 shrub', 'V1344'))
        if not (leaf or tree):
            continue
        box = np.array([o.matrix_world @ Vector(c) for c in o.bound_box])
        near = np.linalg.norm(np.clip(np.array(eye), box.min(0), box.max(0)) - np.array(eye))
        if near < 70:
            rows.append((near, o.name, o, leaf))
    for near, _, o, leaf in sorted(rows, key=lambda r: r[:2]):
        me = o.data
        if me.name in chosen or total + len(me.vertices) > 1_600_000:
            continue
        p = np.empty(len(me.vertices) * 3, 'f')
        me.vertices.foreach_get('co', p)
        p = p.reshape(-1, 3)
        up = 1 if leaf else 2               # Garden 网格 y 向上，外部树木 z 向上
        side = [i for i in range(3) if i != up]
        base = np.percentile(p[:, up], 1)
        size = max(float(abs(o.matrix_world.to_scale()[0])), 1e-3)
        h = np.clip((p[:, up] - base) * size, 0, 12)
        amp = (.022 * np.clip(h / 3, 0, 1) if leaf else .030 * np.clip(h / 7, 0, 1) ** 2) / size
        chosen[me.name] = (me, p, side, up, amp.astype('f'), size)
        total += len(p)
    print('V14_FOLIAGE', len(chosen), total, flush=True)

    def update(t):
        for me, p, side, up, amp, size in chosen.values():
            q = p.copy()
            a, b = p[:, side[0]] * size, p[:, side[1]] * size
            gust = .65 + .35 * math.sin(t * .55)
            q[:, side[0]] += amp * gust * (np.sin(t * 1.7 + a * .5 + b * .31) + .45 * np.sin(t * 4.1 + a * 2.3 + p[:, up] * size * 1.7))
            q[:, side[1]] += amp * gust * .6 * np.sin(t * 2.1 + b * .6 + a * .27)
            me.vertices.foreach_set('co', q.ravel())
            me.update()
    return update


def setup(scene, cam, sun, shot):
    direct(scene, cam, sun, shot, LOOK[shot])
    updates = setup_water()
    mist = bpy.data.materials.get('V140 mist')
    if mist:
        for n in [n for n in mist.node_tree.nodes if n.type == 'TEX_NOISE']:
            updates.append(drift_noise(mist.node_tree, n, (.45, .2, .02), .05))
    if shot != 5:                           # 方壶的树在百米外，摆动不足一个像素
        updates.append(setup_foliage(scene, shot))
    state.update(updates=updates, boats=setup_boat(scene) if shot == 16 else [],
                 roots=[(o, o.location.copy()) for o in scene.objects if shot == 16 and o.get('actor_root')])
    if shot == 16:
        assert len(state['roots']) == 1
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = .5   # 180° 快门


def animate(scene, cam, sun, shot, f):
    assert FIRST <= f <= LAST
    if not state:
        setup(scene, cam, sun, shot)
    t = f / 24
    for update in state['updates']:
        update(t)
    shift = Vector((GLIDE * (f - FIRST) / 24, 0, .010 * math.sin(t * 1.9)))
    for o, base in state['boats'] + state['roots']:
        o.location = base + shift
    if shot == 16:
        for o in scene.objects:
            if o.name.startswith('Fuhai '):  # 每帧重建的水线泡沫与涟漪
                o.location = (shift.x, 0, 0)
    e0, e1, a0, a1 = MOVE[shot]
    cam.animation_data_clear()
    # 相机写相邻三帧关键帧，运动模糊才取得到快门内的位移
    for g in (f - 1, f + 1, f):
        u = (g - FIRST) / (LAST - FIRST)
        eye, aim = place(shot, lerp(e0, e1, u)), place(shot, lerp(a0, a1, u))
        cam.location = eye
        cam.rotation_mode = 'QUATERNION'
        cam.rotation_quaternion = (aim - eye).to_track_quat('-Z', 'Y')
        cam.keyframe_insert('location', frame=g)
        cam.keyframe_insert('rotation_quaternion', frame=g)
    focus = CASES[shot, LOOK[shot]]['focus']
    if shot == 13:
        focus = (74.2 - (t - 6.25) * .5227, 2.4, 476)
    if shot == 16:
        focus = (focus[0] + shift.x, focus[1], focus[2])
    cam.data.dof.focus_distance = (place(shot, focus) - eye).dot((aim - eye).normalized())
    scene.cycles.seed = f                   # 噪点逐帧变化，不粘在屏幕上
    bpy.context.view_layer.update()


def restore():
    """渲染后把人物放回原位：下一帧的入水涟漪按未平移的竹篙计算。"""
    for o, base in state.get('roots', ()):
        o.location = base
    bpy.context.view_layer.update()
