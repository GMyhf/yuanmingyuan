"""海晏堂第 10 镜。把水法运动保存在 .blend 内，不需要运行文件内脚本。

每个截面或水珠只保存两个控制点，一点是世界中心，另一点表示截面半径或带尺度的速度方向。
相机、原网格和水材质独立保留。原 V172 水束的微观截面以第 72 帧为样本。
"""
from pathlib import Path

import bpy
import numpy as np

from v179_shot10 import vertex_array

F = 144
MID = 72
N = 460
SOURCES = ('torrent', 'spray', 'splash')


def measure(ob, sides):
    xyz = vertex_array(ob.data).reshape(-1, sides, 3)
    centers = xyz.mean(1)
    offset = xyz - centers[:, None]
    radius = np.sqrt(np.mean(np.sum(offset ** 2, axis=2), axis=1))
    vel = np.empty_like(xyz)
    ob.data.attributes['velocity'].data.foreach_get('vector', vel.ravel())
    return np.column_stack((centers, radius, vel.mean(1))).astype('f')


def animation_data(streams, update, cache, paths, fix, depth=0.):
    from v179_haiyan import displacement
    initial = [measure(ob, sides) for ob, sides in zip(streams, (9, 12, 12))]
    n = [len(x) for x in initial]
    if cache:
        if n != [108 * N, 31200, 18000]:
            raise ValueError('水束规格与旧缓存不同，请省略 --water-cache 从场景直接采样')
        slices = np.cumsum(n)[:-1]

        def read(f):
            p = Path(cache) / f'water{f:03}.bin'
            a = np.fromfile(p, '<f4')
            if len(a) != 7 * sum(n) or not np.isfinite(a).all():
                raise ValueError(f'水法帧损坏 {p}')
            return np.split(a.reshape(-1, 7), slices)
    else:
        def read(f):
            update(f / 24)
            return [measure(ob, sides) for ob, sides in zip(streams, (9, 12, 12))]

    dz = displacement(paths, initial[0][:, :3], True, depth) if fix else 0.

    def load(f):
        parts = read(f)
        if fix:
            parts[0][:, 2] -= dz
            parts[1][:, 2] -= displacement(paths, parts[1][:, :3], False, depth)
        return parts

    # Reject a cache from a different camera study or version of LOOK.
    check = load(MID)
    for a, b in zip(check, initial):
        if np.max(np.abs(a[:, :4] - b[:, :4])) > .00012:
            raise ValueError('第 72 帧水法缓存和场景不符，请省略 --water-cache')
    return load, initial


class Geometry:
    def __init__(self, obj, name):
        self.mod = obj.modifiers.new(name, 'NODES')
        nt = self.nt = bpy.data.node_groups.new(name, 'GeometryNodeTree')
        self.mod.node_group = nt
        nt.interface.new_socket(name='Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
        nt.interface.new_socket(name='Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
        self.src = self.new('NodeGroupInput', 0, 450).outputs['Geometry']

    def new(self, kind, x, y, label=''):
        n = self.nt.nodes.new(kind)
        n.location = (x, y)
        n.label = label
        return n

    def link(self, src, socket):
        if isinstance(src, bpy.types.NodeSocket):
            self.nt.links.new(src, socket)
        else:
            socket.default_value = src

    def vec(self, op, a, b, x, y, label=''):
        n = self.new('ShaderNodeVectorMath', x, y, label)
        n.operation = op
        self.link(a, n.inputs[0])
        if b is not None:
            self.link(b, n.inputs['Scale'] if op == 'SCALE' else n.inputs[1])
        return n.outputs[1 if op in ('LENGTH', 'DOT_PRODUCT') else 0]

    def num(self, op, a, b, x, y, label=''):
        n = self.new('ShaderNodeMath', x, y, label)
        n.operation = op
        self.link(a, n.inputs[0])
        if b is not None:
            self.link(b, n.inputs[1])
        return n.outputs[0]

    def attr(self, name, kind, x, y):
        node = self.new('GeometryNodeInputNamedAttribute', x, y)
        node.data_type = kind
        node.inputs['Name'].default_value = name
        return node.outputs['Attribute']

    def sample(self, geometry, position, index, x, y, label):
        node = self.new('GeometryNodeSampleIndex', x, y, label)
        node.data_type, node.domain = 'FLOAT_VECTOR', 'POINT'
        for field, name in ((geometry, 'Geometry'), (position, 'Value'), (index, 'Index')):
            self.link(field, node.inputs[name])
        return node.outputs['Value']

    def finish(self, x, pos, relative=False):
        node = self.new('GeometryNodeSetPosition', x, 450)
        self.link(self.src, node.inputs['Geometry'])
        self.link(pos, node.inputs['Offset' if relative else 'Position'])
        self.link(node.outputs['Geometry'], self.new('NodeGroupOutput', x+210, 450).inputs['Geometry'])


def named(o, name, kind, a):
    attr = o.data.attributes.new(name, kind, 'POINT')
    attr.data.foreach_set('value' if kind == 'INT' else 'vector', a.ravel())


def controls(collection, count, label):
    mesh = bpy.data.meshes.new('水法轨迹 · ' + label)
    mesh.vertices.add(count * 2)
    mesh.update()
    obj = bpy.data.objects.new(mesh.name, mesh)
    collection.objects.link(obj)
    obj.hide_render = True
    obj.hide_select = True
    obj.display_type = 'WIRE'
    return obj


def put(ob, f, rows, stream):
    k = ob.shape_key_add(name='轨迹 %03d' % f, from_mix=False)
    keys = ob.data.shape_keys
    if f == 0:
        keys.use_relative = False
    k.interpolation = 'KEY_LINEAR'
    centers, rms, vel = rows[:, :3], rows[:, 3:4], rows[:, 4:]
    if stream:
        scale = np.repeat(rms, 3, axis=1)
    else:
        # V172.scatter: a unit icosahedron stretched by 1.4 along the velocity.
        normal = vel / np.maximum(np.linalg.norm(vel, axis=1, keepdims=True), .000001)
        scale = normal * (rms / np.sqrt(np.float32(1.32)))
    pts = np.concatenate((centers, scale)).astype('f', copy=False)
    k.data.foreach_set('co', pts.ravel())
    if f == 0:
        ob.data.vertices.foreach_set('co', pts.ravel())
    # Preserve the exact per-key time. Blender stores the key positions as float32.
    keys.eval_time = k.frame
    keys.keyframe_insert('eval_time', frame=f, group='实秒 · 24 fps')
    if f == F-1:
        make_linear(keys)


def make_linear(data):
    for layer in data.animation_data.action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    for key in curve.keyframe_points:
                        key.interpolation = 'LINEAR'
                    curve.update()


def drive(ob, helper, rows, is_stream, title):
    from v140_haiyan import ball
    count = len(rows)
    n = len(ob.data.vertices) // count
    if is_stream:
        co = vertex_array(ob.data).reshape(count, n, 3)
        template = (co - rows[:, None, :3]) / np.maximum(rows[:, None, 3:4], .000001)
    else:
        template = np.tile(ball()[0], (count, 1))
    named(ob, 'hy_i', 'INT', np.repeat(np.arange(count, dtype='i'), n))
    named(ob, 'hy_axis', 'FLOAT_VECTOR', template.astype('f'))
    old = ob.data.attributes.get('velocity')
    if old:
        ob.data.attributes.remove(old)  # The exported deformation now moves in the depsgraph.
    g = Geometry(ob, '海晏堂 · ' + title)
    source = g.new('GeometryNodeObjectInfo', -940, 340, '三维轨迹')
    source.inputs['Object'].default_value = helper
    geo = source.outputs['Geometry']
    pos = g.new('GeometryNodeInputPosition', -940, -50).outputs['Position']
    idx = g.attr('hy_i', 'INT', -940, -225)
    nxt = g.num('ADD', idx, count, -718, -260)
    center = g.sample(geo, pos, idx, -470, 315, '中心')
    r = g.sample(geo, pos, nxt, -470, -70, '半径 · 朝向')
    axis = g.attr('hy_axis', 'FLOAT_VECTOR', -214, -320)
    if is_stream:
        off = g.vec('MULTIPLY', r, axis, 18, -40, '水束截面')
        end = 235
    else:
        z = g.vec('NORMALIZE', r, None, -230, -94)
        radius = g.vec('LENGTH', r, None, -230, 137)
        s = g.vec('DOT_PRODUCT', z, axis, 0, -235)
        k = g.num('MULTIPLY', s, .40, 196, -224)
        axis = g.vec('ADD', axis, g.vec('SCALE', z, k, 400, -128), 598, -194, '沿水流伸展')
        off = g.vec('SCALE', axis, radius, 794, -60)
        end = 1010
    g.finish(end+230, g.vec('ADD', center, off, end, 236, '回写三维网格'))
    helper.hide_set(True)
    ob['HY10_motion'] = helper.name


def bake_water(s, updates, home, cache, fix):
    from v179_haiyan import nozzle_paths
    streams = [s.objects['V172 ' + k] for k in SOURCES]
    tick = next(f for f in updates if f.__module__ == 'v172_fix' and 'torrent' in f.__qualname__)
    # V172 computes the outlet and the foot from the original V14 jet at t=0.
    # The fitted landing is stored by the shot wrapper before the first pose.
    paths = np.array(s['HY10_nozzles']).reshape(12, 2, 3) if 'HY10_nozzles' in s else nozzle_paths(s)
    get, ref = animation_data(streams, tick, cache, paths, fix, s.get('HY10_depth', 0.))
    titles = ['十二水弧', '散珠', '溅水']
    helpers = [controls(home, len(row), title) for row, title in zip(ref, titles)]
    for f in range(F):
        for i, (ob, a) in enumerate(zip(helpers, get(f))):
            put(ob, f, a, i == 0)
        if f % 24 == 0:
            print('HY water keys', f, flush=True)
    if not cache:
        tick(MID/24)
        if fix:
            next(f for f in updates if 'landing.<locals>' in f.__qualname__)(MID/24)
    bpy.context.view_layer.update()
    for i, (ob, guide, row, label) in enumerate(zip(streams, helpers, ref, titles)):
        drive(ob, guide, row, i == 0, label)
    s.frame_set(MID)
    dg = bpy.context.evaluated_depsgraph_get()
    for ob, a in zip(streams, ref):
        q = vertex_array(ob.evaluated_get(dg).data)
        center = q.reshape(len(a), -1, 3).mean(1)
        err = np.abs(a[:, :3]-center).max()
        print('HY72', ob.name, 'max point error', err, flush=True)
        if err > .0001:
            raise ValueError('水法驱动误差过大 ' + ob.name)
