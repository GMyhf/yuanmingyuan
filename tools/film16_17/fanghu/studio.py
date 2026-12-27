"""Shared Blender primitives for Fanghu at dusk. Metres, Z up, +Y north."""

from math import radians, pi
import bpy
import numpy as np
from common import inputs

INPUT = inputs(17)


def col(name):
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


def obj(name, dat, layer):
    ob = bpy.data.objects.new(name, dat)
    col(layer).objects.link(ob)
    return ob


def mesh(name, p, f, mats=(), smooth=False, sharp=None):
    p = np.ascontiguousarray(p, dtype='f')
    f = np.ascontiguousarray(f, dtype='i')
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(p))
    me.vertices.foreach_set('co', p.ravel())
    me.loops.add(f.size)
    me.loops.foreach_set('vertex_index', f.ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set('loop_start', np.arange(0, f.size, f.shape[1], dtype='i'))
    me.update(calc_edges=True)
    for m in mats:
        me.materials.append(m)
    if smooth:
        me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
        if sharp is not None:
            me.set_sharp_from_angle(angle=radians(sharp))
    return me


def key(o, prop, t, v):
    setattr(o, prop, v)
    o.keyframe_insert(data_path=prop, frame=t)


def arrange(tree, end):
    levels = {}

    def visit(n, i):
        if n in levels and i <= levels[n]:
            return
        levels[n] = i
        for a in n.inputs:
            for link in a.links:
                visit(link.from_node, i + 1)

    visit(end, 0)
    y = {}
    for n, k in sorted(levels.items(), key=lambda v: v[1]):
        h = y.get(k, 360)
        n.location = (490 - 276 * k, h)
        y[k] = h - (
            595
            if n.type == 'BSDF_PRINCIPLED'
            else 380
            if n.type in ('TEX_NOISE', 'TEX_IMAGE', 'VALTORGB', 'TEX_ENVIRONMENT')
            else 244
        )


class Graph:
    def __init__(self, data):
        data.use_nodes = True
        self.tree = data.node_tree
        self.tree.nodes.clear()
        self.nodes = self.tree.nodes

    def node(self, kind, name=''):
        n = self.nodes.new('ShaderNode' + kind)
        if name:
            n.label = n.name = name
        return n

    def feed(self, s, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.tree.links.new(v, s)
        elif isinstance(v, (tuple, list, np.ndarray)) and s.type == 'RGBA' and len(v) == 3:
            s.default_value = (*v, 1)
        elif v is not None:
            s.default_value = v

    def add(self, n, *args):
        for i, v in enumerate(args):
            self.feed(n.inputs[i], v)
        return n.outputs[0]

    def m(self, op, a, b=None, c=None, clamp=False):
        n = self.node('Math')
        n.operation = op
        n.use_clamp = clamp
        return self.add(n, a, b, c)

    def vec(self, op, a, b=None, factor=None):
        n = self.node('VectorMath')
        n.operation = op
        self.feed(n.inputs[0], a)
        if b is not None:
            self.feed(n.inputs[1], b)
        if factor is not None:
            self.feed(n.inputs['Scale'], factor)
        return n.outputs[1 if op in ('DOT_PRODUCT', 'DISTANCE', 'LENGTH') else 0]

    def mul(self, a, b):
        return self.m('MULTIPLY', a, b)

    def plus(self, a, b):
        return self.m('ADD', a, b)

    def vscale(self, a, f):
        return self.vec('SCALE', a, factor=f)

    def tint(self, a, b):
        return self.vec('MULTIPLY', a, b)

    def part(self, a, k):
        n = self.node('SeparateXYZ')
        self.feed(n.inputs[0], a)
        return n.outputs[k]

    def mix(self, a, b, k):
        n = self.node('MixRGB')
        n.blend_type = 'MIX'
        return self.add(n, k, a, b)

    def noise(self, p, scale, detail=3, rough=0.56, dist=0, label=''):
        n = self.node('TexNoise', label)
        for k, v in [
            ('Vector', p),
            ('Scale', scale),
            ('Detail', detail),
            ('Roughness', rough),
            ('Distortion', dist),
        ]:
            self.feed(n.inputs[k], v)
        return n.outputs[0]

    def image(self, name, p=None, env=False, box=False, linear=False):
        n = self.node('TexEnvironment' if env else 'TexImage', name.rsplit('.', 1)[0])
        im = bpy.data.images.load(str(INPUT / name), check_existing=True)
        im.colorspace_settings.name = 'Non-Color' if linear else 'sRGB' if not env else 'Linear Rec.709'
        n.image = im
        if p is not None:
            self.feed(n.inputs['Vector'], p)
        if box:
            n.projection = 'BOX'
            n.projection_blend = 0.19
        return n.outputs['Color']

    def ramp(self, x, stops, name=''):
        n = self.node('ValToRGB', name)
        n.width = 241
        self.feed(n.inputs[0], x)
        r = n.color_ramp
        r.interpolation = 'EASE'
        for i, (pos, c) in enumerate(stops):
            e = r.elements[i] if i < 2 else r.elements.new(pos)
            e.position = pos
            e.color = (*c, 1)
        return n.outputs[0]

    def bump(self, h, strength, dist, normal=None):
        n = self.node('Bump')
        for k, v in [('Height', h), ('Strength', strength), ('Distance', dist), ('Normal', normal)]:
            self.feed(n.inputs[k], v)
        return n.outputs[0]

    def princ(self, c, rough, metal=0, normal=None, coat=0):
        n = self.node('BsdfPrincipled')
        for k, v in [
            ('Base Color', c),
            ('Roughness', rough),
            ('Metallic', metal),
            ('Normal', normal),
            ('Coat Weight', coat),
            ('Coat Roughness', 0.28),
        ]:
            self.feed(n.inputs[k], v)
        return n

    def end(self, socket, world=False):
        n = self.node('OutputWorld' if world else 'OutputMaterial')
        self.feed(n.inputs[0], socket)
        arrange(self.tree, n)


def mat(name, color=None):
    m = bpy.data.materials.new(name)
    if color:
        m.diffuse_color = (*color, 1)
    m.cycles.emission_sampling = 'NONE'
    return m, Graph(m)


def lathe(profile, steps=32):
    t = np.arange(steps) * (2 * pi / steps)
    p = np.vstack(
        [
            np.stack((max(0.00001, r) * np.cos(t), max(0.00001, r) * np.sin(t), np.full_like(t, z)), 1)
            for z, r in profile
        ]
    )
    j = (np.arange(len(profile) - 1) * steps)[:, None]
    a = j + np.arange(steps)
    b = j + (np.arange(steps) + 1) % steps
    return p, np.stack((a, b, b + steps, a + steps), -1).reshape(-1, 4)


def mix1(a, b, u):
    return np.array(a) * (1 - u) + np.array(b) * u
