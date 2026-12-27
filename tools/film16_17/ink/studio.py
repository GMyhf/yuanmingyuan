"""Blender 5.2+ scene construction. Coordinates in mm, Blender units in metres."""

import bpy
import math
import numpy as np
from mathutils import Vector
from math import sin, cos, tau
from common import inputs

INPUT = inputs(16)


def vv(p):
    return Vector(p) * 0.001


def item(name, geom):
    obj = bpy.data.objects.new(name, geom)
    GROUP.objects.link(obj)
    return obj


def group(name):
    global GROUP
    GROUP = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(GROUP)


def mesh(name, v, f, mat, smooth=True, uv=None):
    m = bpy.data.meshes.new(name)
    if isinstance(v, np.ndarray):
        v = v.tolist()
    m.from_pydata([tuple(0.001 * a for a in p) for p in v], [], f)
    if mat:
        m.materials.append(mat.mat if hasattr(mat, 'mat') else mat)
    m.update()
    if smooth:
        m.shade_smooth()
    if uv is not None:
        idx = np.empty(len(m.loops), 'i')
        m.loops.foreach_get('vertex_index', idx)
        m.uv_layers.new(name='Film').data.foreach_set('uv', np.asarray(uv, dtype='f')[idx].ravel())
    return item(name, m)


def box(name, c, size, mat, bevel=0, rot=0):
    x, y, z = (q * 0.5 for q in size)
    v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    f = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    o = mesh(name, v, f, mat, False)
    o.location = vv(c)
    o.rotation_euler.z = rot
    if bevel:
        m = o.modifiers.new('手磨边', 'BEVEL')
        m.width = 0.001 * bevel
        m.segments = 4
        m.harden_normals = True
    return o


def gridfaces(m, n, wrap=True):
    return [
        (i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)
        for i in range(m - 1)
        for j in range(n if wrap else n - 1)
    ]


def align(obj, p, d):
    obj.location = vv(p)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = Vector(d).to_track_quat('Z', 'Y')
    return obj


def turn(name, p, rings, mat, d=(0, 0, 1), n=80, caps=True):
    v = [(cos(a * tau / n) * r, sin(a * tau / n) * r, h) for h, r in rings for a in range(n)]
    f = gridfaces(len(rings), n)
    if caps:
        f.extend([tuple(reversed(range(n))), tuple(range(len(v) - n, len(v)))])
    uv = [(j / n, i / (len(rings) - 1)) for i in range(len(rings)) for j in range(n)]
    obj = mesh(name, v, f, mat, True, uv)
    if caps:
        obj.data.polygons[-2].use_smooth = False
        obj.data.polygons[-1].use_smooth = False
    return align(obj, p, d)


def line(name, pts, r, mat, cyclic=False, widths=None, res=2):
    c = bpy.data.curves.new(name, 'CURVE')
    c.dimensions = '3D'
    c.bevel_depth = 0.001 * r
    c.bevel_resolution = res
    c.materials.append(mat.mat)
    sp = c.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    sp.use_cyclic_u = cyclic
    for i, (q, p) in enumerate(zip(sp.points, pts)):
        q.co = (*vv(p), 1)
        if widths is not None:
            q.radius = widths[i]
    return item(name, c)


def rgba(c):
    if isinstance(c, (tuple, list)) and len(c) == 3:
        return (*c, 1)
    return c


class M:
    def __init__(self, name, c, rough=0.5, metal=0, coat=0):
        self.mat = bpy.data.materials.new(name)
        self.mat.diffuse_color = rgba(c)
        self.mat.use_nodes = True
        self.t = self.mat.node_tree
        self.bs = self.t.nodes.get('Principled BSDF')
        self.bs.location = (60, 300)
        self.t.nodes['Material Output'].location = (490, 255)
        self.apply(Base_Color=c, Roughness=rough, Metallic=metal, Coat_Weight=coat, Coat_Roughness=0.25)
        self.locs = {}

    def plug(self, sock, v):
        if hasattr(v, 'is_output'):
            self.t.links.new(v, sock)
        else:
            sock.default_value = rgba(v) if sock.type == 'RGBA' else v

    def apply(self, **kw):
        for k, v in kw.items():
            self.plug(self.bs.inputs[k.replace('_', ' ')], v)
        return self

    def n(self, kind, level=2, inputs=None):
        nd = self.t.nodes.new('ShaderNode' + kind)
        nd.location = (-300 * level, self.locs.get(level, 560))
        self.locs[level] = nd.location.y - 330
        for k, v in (inputs or {}).items():
            self.plug(nd.inputs[k], v)
        return nd

    def attr(self, k):
        return self.n('TexCoord', 10).outputs[k]

    def math(self, op, x, y, j=5):
        a = self.n('Math', j, {0: x, 1: y})
        a.operation = op
        return a.outputs[0]

    def vec(self, op, x, y, j=8):
        a = self.n('VectorMath', j, {0: x, 1: y})
        a.operation = op
        return a.outputs[0]

    def scale(self, x, k):
        return self.vec('MULTIPLY', x, (k, k, k) if isinstance(k, (float, int)) else k)

    def noise(self, s, v=None, de=3, dist=0, dim=7):
        if v is None:
            v = self.attr('Object')
        a = self.n(
            'TexNoise', dim, {'Vector': v, 'Scale': s, 'Detail': de, 'Roughness': 0.59, 'Distortion': dist}
        )
        return a.outputs[0]

    def ramp(self, x, a, b, lo=0, hi=1, j=4):
        m = self.n('MapRange', j, {0: x, 1: lo, 2: hi, 3: a, 4: b})
        m.clamp = True
        return m.outputs[0]

    def mix(self, t, a, b, op='MIX', j=3):
        m = self.n('MixRGB', j, {0: t, 1: a, 2: b})
        m.blend_type = op
        return m.outputs[0]

    def bump(self, x, dist, strength, normal=None, j=2):
        n = self.n('Bump', j, {'Height': x, 'Distance': dist * 0.001, 'Strength': strength})
        if normal is not None:
            self.plug(n.inputs['Normal'], normal)
        return n.outputs[0]

    def tex(self, file, coord, extend='REPEAT'):
        im = bpy.data.images.load(str(INPUT / file), check_existing=True)
        im.colorspace_settings.name = 'Non-Color'
        nd = self.n('TexImage', 6, {0: coord})
        nd.image = im
        nd.extension = extend
        return nd.outputs[0]


def grain(name, lo, hi, scale, rough=0.42, coat=0.1, bump=0.022, metal=0):
    a = M(name, hi, rough, metal, coat)
    v = a.scale(a.attr('Object'), scale)
    big = a.noise(1, v, 4, 0.34)
    fine = a.noise(6, v, 2, 0.11)
    tone = a.math('ADD', a.math('MULTIPLY', big, 0.62), a.math('MULTIPLY', fine, 0.38))
    u = a.ramp(tone, 0, 1, 0.27, 0.73)
    return a.apply(
        Base_Color=a.mix(u, lo, hi),
        Roughness=a.ramp(big, rough + 0.12, rough - 0.075, 0.2, 0.85),
        Normal=a.bump(fine, bump, 0.55),
    )


def xuan():
    p = M('熟宣 · 金屑与墨的浓淡', (0.63, 0.50, 0.325))
    uv = p.attr('UV')
    # Printed area and laid fibers are independent. A negative red chop is registered separately.
    pos = p.attr('Object')
    inks = p.tex('ink.png', uv, 'CLIP')
    stamp_uv = p.vec('ADD', p.scale(pos, (1 / 0.035, 1 / 0.035, 1)), (0.5 + 44 / 35, 0.5 + 39 / 35, 0), 7)
    seal = p.tex('garden.png', stamp_uv, 'CLIP')
    rgb = p.tex('fiber.png', p.scale(pos, (12.1, 12.1, 12.1)))
    fiber, h, leaf = p.n('SeparateColor', 5, {0: rgb}).outputs[:3]
    slow = p.noise(30, pos, 5, 0.33)
    tint = p.mix(p.ramp(slow, 0, 1, 0.19, 0.83), (0.445, 0.345, 0.219), (0.772, 0.686, 0.547), j=5)
    laid = p.noise(610, p.scale(pos, (1.15, 2.2, 0.65)), 4, 0.528)
    stain = p.ramp(laid, 0.559, 1.134, 0.16, 0.713)
    tone = p.mix(1, tint, p.math('MULTIPLY', stain, p.ramp(fiber, 0.29, 1.442, 0, 0.973)), 'MULTIPLY', 4)
    speck = p.math('MULTIPLY', p.ramp(leaf, 0.0, 1.0, 0.155, 0.54), p.ramp(slow, 0, 1, 0.28, 0.62))
    tone = p.mix(speck, tone, (0.84, 0.478, 0.129), j=3)
    dry = p.noise(380, pos, 3, 0.48)
    uneven = p.math('ADD', dry, p.math('MULTIPLY', fiber, 0.47))
    tonal = p.noise(108, p.scale(pos, (1.1, 0.8, 1)), 5, 0.39)
    contour = p.noise(1114, p.scale(pos, (2.7, 0.68, 1)), 2, 0.31)
    streak = p.math('ADD', p.math('MULTIPLY', 0.40, contour), p.math('MULTIPLY', 0.60, tonal))
    stipple = p.ramp(streak, 0, 1, 0.45, 0.72)
    soot = p.mix(p.ramp(uneven, 0.0, 1.0, 0.26, 1.15), (0.0012, 0.0011, 0.001), (0.032, 0.026, 0.018))
    soot = p.mix(p.math('MULTIPLY', stipple, 0.114), soot, tone)
    dark = p.ramp(inks, 0, 1, 0.0, 0.989)
    varnish = p.mix(dark, tone, soot, j=2)
    vermilion = p.mix(fiber, (0.229, 0.007, 0.005), (0.69, 0.045, 0.011))
    color = p.mix(p.math('MULTIPLY', seal, p.ramp(streak, 1.0, 0.36, 0.52, 0.77)), varnish, vermilion, j=1)
    metallic = p.math('MULTIPLY', speck, p.ramp(inks, 0.90, 0, 0, 0.45))
    normal = p.bump(h, 0.103, 0.8, p.bump(laid, 0.079, 0.59, None, 4), 3)
    normal = p.bump(inks, 0.023, 0.4, normal, 2)
    normal = p.bump(seal, 0.016, 0.42, normal, 1)
    p.apply(
        Base_Color=color,
        Normal=normal,
        Metallic=metallic,
        Roughness=p.math('SUBTRACT', p.ramp(inks, 0.716, 0.569), p.math('MULTIPLY', metallic, 0.40)),
        Sheen_Weight=0.065,
        Specular_IOR_Level=p.ramp(inks, 0.135, 0.041),
    )
    return p


def surface(x, y):
    return (
        0.34 * sin(x * 0.042 + y * 0.019)
        + 0.145 * sin(x * 0.079 - y * 0.031) * sin(y * 0.07)
        + 0.05 * sin(x * 0.221 + y * 0.034) * cos(y * 0.19)
        + 0.82 * math.exp(-max(0, (y + 109)) * 0.114) * sin(0.03 * x + 1.2)
    )


def paper():
    n, m = 361, 193
    xy = [(u / (n - 1), v / (m - 1)) for v in range(m) for u in range(n)]
    v = []
    for u, w in xy:
        x, y = -124 + 548 * u, -109 + 278 * w
        y += 0.085 * sin(x * 22) + 0.2 * cos(x * 0.554) + 0.09 * sin(x * 4.3)
        z = surface(x, y)
        v.append((x, y, z))
    obj = mesh('诗心 · 八行五十六字', v, gridfaces(m, n, False), xuan(), True, xy)
    mod = obj.modifiers.new('宣纸厚度', 'SOLIDIFY')
    mod.thickness = 0.00028
    mod.offset = -1
    return obj
